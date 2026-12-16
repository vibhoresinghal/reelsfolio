const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

// The comment routes against a real SQLite database (Node's own), through a small stand-in for D1.
process.removeAllListeners('warning');
const {DatabaseSync} = require('node:sqlite');

function d1() {
    const db = new DatabaseSync(':memory:');
    const statement = sql => ({
        sql, args: [],
        bind(...args) { this.args = args; return this; },
        async all() { return {results: db.prepare(sql).all(...this.args)}; },
        async first() { return db.prepare(sql).get(...this.args) || null; },
        async run() { const {changes} = db.prepare(sql).run(...this.args); return {success: true, meta: {changes: Number(changes)}}; },
    });
    return {db, prepare: statement, async batch(list) { return Promise.all(list.map(s => s.run())); }};
}

function worker(env = {}) {
    const database = d1();
    const context = vm.createContext({URL, URLSearchParams, Response, Request, Headers, Date, Math, console,
        crypto, TextEncoder, env: {ANALYTICS: database, ANALYTICS_TOKEN: 'secret', ...env}});
    vm.runInContext(fs.readFileSync(require.resolve('../cloudflare-worker.js'), 'utf8').replace('export default', 'var worker ='), context);
    const call = async (method, path, body, headers = {}, cf) => {
        context.request = new Request('https://worker.test' + path, {method, headers: {'CF-Connecting-IP': '1.2.3.4', ...headers},
            body: body === undefined ? undefined : JSON.stringify(body)});
        // Cloudflare's own reading of the visitor's address, which a plain Request lacks.
        if (cf) Object.defineProperty(context.request, 'cf', {value: cf});
        const response = await vm.runInContext('worker.fetch(request, env)', context);
        return {status: response.status, body: await response.json(), cache: response.headers.get('Cache-Control'),
            at: Number(response.headers.get('X-Comments-At')), exposed: response.headers.get('Access-Control-Expose-Headers')};
    };
    return {call, database};
}
const post = (w, fields, ip) => w.call('POST', '/comments', {videoId: 't1v1', visitorId: 'visitor-123456', ...fields},
    ip ? {'CF-Connecting-IP': ip} : {});

test('a posted comment is live at once, cleaned, and grouped by reel', async () => {
    const w = worker();
    const posted = await post(w, {text: '  Love   how\ncalm this​ feels.  ', name: ' Riya '});
    assert.equal(posted.status, 200);
    assert.equal(posted.body.comment.text, 'Love how calm this feels.');
    assert.equal(posted.body.comment.name, 'Riya');
    assert.match(posted.body.comment.seed, /^[0-9a-f]{12}$/);
    const all = await w.call('GET', '/comments/all');
    assert.equal(all.cache, 'public, max-age=15');
    assert.deepEqual(Object.keys(all.body), ['t1v1']);
    assert.equal(all.body.t1v1[0].text, 'Love how calm this feels.');
    assert.equal(all.body.t1v1[0].visitorId, undefined, 'the visitor id and address stay private');
    assert.equal(all.body.t1v1[0].ip_hash, undefined);
});

test('the same visitor always gets the same avatar seed, and text and names are capped', async () => {
    const w = worker();
    const a = await post(w, {text: 'x'.repeat(400), name: 'n'.repeat(80)});
    const b = await post(w, {text: 'second'});
    assert.equal(a.body.comment.text.length, 160);
    assert.equal(a.body.comment.name.length, 24);
    assert.equal(a.body.comment.seed, b.body.comment.seed);
});

test('empty text, links, bad reels and repeats are refused', async () => {
    const w = worker();
    assert.equal((await post(w, {text: '   '})).status, 400);
    assert.equal((await post(w, {text: 'see https://spam.example'})).body.error, 'links');
    assert.equal((await post(w, {text: 'visit cheap-stuff.com now'})).body.error, 'links');
    assert.equal((await post(w, {text: 'hi', name: 'www.me'})).body.error, 'links');
    assert.equal((await post(w, {text: 'hi', videoId: '../../etc'})).status, 400);
    assert.equal((await post(w, {text: 'Nice work'})).status, 200);
    assert.equal((await post(w, {text: 'Nice  work'})).body.error, 'repeat');
    assert.equal((await post(w, {text: 'Nice work', videoId: 't1v2'})).status, 200, 'the same words on another reel are fine');
});

test('one address gets three a minute', async () => {
    const w = worker();
    for (const n of [1, 2, 3]) assert.equal((await post(w, {text: `comment ${n}`})).status, 200);
    const fourth = await post(w, {text: 'comment 4'});
    assert.equal(fourth.status, 429);
    assert.equal(fourth.body.error, 'slow_down');
    assert.equal((await post(w, {text: 'comment 4'}, '5.6.7.8')).status, 200, 'another address is not held back');
});

test('one address gets twenty a day', async () => {
    const w = worker();
    const old = Date.now() - 3600000;
    await post(w, {text: 'first'});
    const insert = w.database.db.prepare('INSERT INTO comments (video_id, text, ip_hash, created_at) VALUES (?, ?, ?, ?)');
    const {ip_hash} = w.database.db.prepare('SELECT ip_hash FROM comments').get();
    for (let n = 0; n < 19; n++) insert.run('t1v1', `earlier ${n}`, ip_hash, old);
    assert.equal((await post(w, {text: 'one too many'})).status, 429);
});

test('a filled hidden field looks like success but keeps nothing', async () => {
    const w = worker();
    const bot = await post(w, {text: 'buy now', website: 'x'});
    assert.equal(bot.status, 200);
    assert.deepEqual((await w.call('GET', '/comments/all')).body, {});
});

test('the dashboard lists every comment and can hide and restore one, behind the token', async () => {
    const w = worker();
    const {body: {comment}} = await post(w, {text: 'Hide me'});
    await post(w, {text: 'Keep me'});
    assert.equal((await w.call('GET', '/analytics/comments')).status, 401);
    const auth = {Authorization: 'Bearer secret'};
    const list = await w.call('GET', '/analytics/comments', undefined, auth);
    assert.deepEqual(list.body.comments.map(c => c.text), ['Keep me', 'Hide me']);
    assert.equal(list.body.comments[0].visitorId, 'visitor-123456');
    assert.equal((await w.call('POST', `/analytics/comments/${comment.id}`, {status: 'gone'}, auth)).status, 400);
    assert.equal((await w.call('POST', `/analytics/comments/${comment.id}`, {status: 'hidden'}, auth)).body.status, 'hidden');
    assert.deepEqual((await w.call('GET', '/comments/all')).body.t1v1.map(c => c.text), ['Keep me']);
    assert.equal((await w.call('GET', '/analytics/comments', undefined, auth)).body.comments.length, 2, 'hidden ones stay listed');
    await w.call('POST', `/analytics/comments/${comment.id}`, {status: 'visible'}, auth);
    assert.equal((await w.call('GET', '/comments/all')).body.t1v1.length, 2);
    assert.equal((await w.call('POST', '/analytics/comments/999', {status: 'hidden'}, auth)).status, 404);
});

test('the dashboard can hide and show many comments at once, behind the token, and never erase one', async () => {
    const w = worker(), auth = {Authorization: 'Bearer secret'};
    const ids = [];
    for (const [i, text] of ['one', 'two', 'three', 'four'].entries()) ids.push((await post(w, {text}, '10.0.0.' + i)).body.comment.id);
    assert.equal((await w.call('POST', '/analytics/comments/bulk', {ids, action: 'hide'})).status, 401);
    assert.equal((await w.call('POST', '/analytics/comments/bulk', {ids, action: 'burn'}, auth)).status, 400);
    assert.equal((await w.call('POST', '/analytics/comments/bulk', {ids: [], action: 'hide'}, auth)).status, 400);
    assert.equal((await w.call('POST', '/analytics/comments/bulk', {ids: ids.slice(0, 2), action: 'hide'}, auth)).body.changed, 2);
    assert.deepEqual((await w.call('GET', '/comments/all')).body.t1v1.map(c => c.text).sort(), ['four', 'three']);
    await w.call('POST', '/analytics/comments/bulk', {ids: [ids[0]], action: 'show'}, auth);
    const gone = await w.call('POST', '/analytics/comments/bulk', {ids: [ids[0], ids[2], 9999], action: 'hide'}, auth);
    assert.equal(gone.body.changed, 2, 'a missing id is skipped');
    assert.deepEqual((await w.call('GET', '/comments/all')).body.t1v1.map(c => c.text), ['four'], 'hidden ones leave the site at once');
    assert.equal((await w.call('POST', '/analytics/comments/bulk', {ids, action: 'delete'}, auth)).status, 400, 'there is no erasing');
    assert.equal((await w.call('GET', '/analytics/comments', undefined, auth)).body.comments.length, 4, 'every comment is still kept');
});

test('blocking someone hides what they posted and quietly hides what they post next, from either their browser or their address', async () => {
    const w = worker(), auth = {Authorization: 'Bearer secret'};
    const mean = (await post(w, {text: 'you are a fraud', visitorId: 'visitor-hater1'}, '9.9.9.9')).body.comment;
    await post(w, {text: 'still a fraud', visitorId: 'visitor-hater1', videoId: 't1v2'}, '9.9.9.9');
    await post(w, {text: 'lovely work', visitorId: 'visitor-friend'}, '1.1.1.1');
    assert.equal((await w.call('POST', '/analytics/blocks', {commentId: mean.id})).status, 401);
    const blocked = await w.call('POST', '/analytics/blocks', {commentId: mean.id}, auth);
    assert.equal(blocked.status, 200);
    assert.equal(blocked.body.hiddenIds.length, 2, 'both of their comments are hidden');
    const site = async () => Object.values((await w.call('GET', '/comments/all')).body).flat().map(c => c.text);
    assert.deepEqual(await site(), ['lovely work']);

    // A new post, from a cleared browser on the same address, or from their browser on another network.
    const again = await post(w, {text: 'new browser, same me', visitorId: 'visitor-hater2'}, '9.9.9.9');
    assert.equal(again.status, 200, 'they are not told');
    await post(w, {text: 'other network', visitorId: 'visitor-hater1'}, '7.7.7.7');
    assert.deepEqual(await site(), ['lovely work']);
    const list = (await w.call('GET', '/analytics/comments', undefined, auth)).body.comments;
    assert.deepEqual(list.filter(c => c.blockId).map(c => c.text).sort(), ['new browser, same me', 'other network', 'still a fraud', 'you are a fraud']);
    assert.ok(!list.find(c => c.text === 'lovely work').blockId);

    const blocks = (await w.call('GET', '/analytics/blocks', undefined, auth)).body.blocks;
    assert.equal(blocks.length, 1);
    assert.match(blocks[0].label, /^Guest \d{3}$/);
    assert.equal(blocks[0].comments, 4);

    assert.equal((await w.call('POST', '/analytics/blocks/remove', {id: blocks[0].id}, auth)).status, 200);
    assert.equal((await post(w, {text: 'sorry', visitorId: 'visitor-hater1', videoId: 't1v3'}, '6.6.6.6')).status, 200);
    assert.deepEqual((await site()).sort(), ['lovely work', 'sorry'], 'unblocked: new comments show; old ones stay hidden');
    assert.equal((await w.call('POST', '/analytics/blocks/remove', {id: blocks[0].id}, auth)).status, 404);
});

test('the author cannot be blocked', async () => {
    const w = worker(), auth = {Authorization: 'Bearer secret'};
    await w.call('GET', '/comments/all');
    const {lastInsertRowid} = w.database.db.prepare("INSERT INTO comments (video_id, text, ip_hash, created_at, status) VALUES ('t1v1', 'mine', 'author', 1, 'visible')").run();
    assert.equal((await w.call('POST', '/analytics/blocks', {commentId: Number(lastInsertRowid)}, auth)).status, 400);
    assert.equal((await w.call('POST', '/analytics/blocks', {commentId: 999}, auth)).status, 404);
});

test('the dashboard reads comments a page at a time, newest first', async () => {
    const w = worker(), auth = {Authorization: 'Bearer secret'};
    await w.call('GET', '/comments/all');
    const insert = w.database.db.prepare("INSERT INTO comments (video_id, text, ip_hash, created_at, status) VALUES ('t1v1', ?, 'x', ?, 'visible')");
    for (let i = 1; i <= 5; i++) insert.run('c' + i, i < 3 ? 1000 : 1000 + i);   // two share a time
    const first = (await w.call('GET', '/analytics/comments?limit=2', undefined, auth)).body;
    assert.deepEqual(first.comments.map(c => c.text), ['c5', 'c4']);
    const second = (await w.call('GET', '/analytics/comments?limit=2&before=' + first.next, undefined, auth)).body;
    assert.deepEqual(second.comments.map(c => c.text), ['c3', 'c2']);
    const third = (await w.call('GET', '/analytics/comments?limit=2&before=' + second.next, undefined, auth)).body;
    assert.deepEqual(third.comments.map(c => c.text), ['c1']);
    assert.equal(third.next, null);
});

test('the dashboard calls a commenter by the name they last signed with, and others by number', async () => {
    const w = worker();
    const auth = {Authorization: 'Bearer secret'};
    await w.call('GET', '/analytics/comments', undefined, auth);   // sets up the analytics tables
    const now = Date.now();
    const visit = w.database.db.prepare('INSERT INTO sessions (id, started_at, visitor_id) VALUES (?, ?, ?)');
    visit.run('session-aaaaaa', now - 5000, 'visitor-123456');
    visit.run('session-bbbbbb', now - 4000, 'visitor-999999');
    await post(w, {text: 'First', name: 'Riya'});
    await post(w, {text: 'Second', name: 'Riya K'}, '5.6.7.8');
    await post(w, {text: 'Hidden one', name: 'Rude'}, '9.9.9.9');
    const hidden = w.database.db.prepare("SELECT id FROM comments WHERE name = 'Rude'").get();
    await w.call('POST', `/analytics/comments/${hidden.id}`, {status: 'hidden'}, auth);
    const {body} = await w.call('GET', '/analytics/sessions?range=7d', undefined, auth);
    const byVisitor = Object.fromEntries(body.sessions.map(s => [s.visitor_id, s.guest_name]));
    assert.equal(byVisitor['visitor-123456'], 'Riya K', 'the latest name, not one from a hidden comment');
    assert.equal(byVisitor['visitor-999999'], null);
    const detail = await w.call('GET', '/analytics/visitors/visitor-123456?range=7d', undefined, auth);
    assert.equal(detail.body.visitor.name, 'Riya K');
});

test('the comment list says when it was read, so a browser can tell a hidden comment from a not-yet-listed one', async () => {
    const w = worker();
    const posted = await post(w, {text: 'Hide me later'});
    const all = await w.call('GET', '/comments/all');
    assert.equal(all.exposed, 'X-Comments-At');
    assert.ok(all.at >= posted.body.comment.time, 'a list read after the post is stamped no earlier than the post');
});

test("Vibhore's own comments come marked as the author's, and visitors cannot sign with his name", async () => {
    const w = worker();
    await post(w, {text: 'From a visitor'});
    await w.call('GET', '/comments/all');   // set up the table
    w.database.db.prepare(`INSERT INTO comments (video_id, text, name, visitor_id, avatar_seed, ip_hash, created_at, status)
        VALUES ('t1v1', 'One shared design language.', 'Vibhore', '', 'author', 'author', 1, 'visible')`).run();
    await new Promise(resolve => setTimeout(resolve, 5100));   // past the five-second memo
    const list = (await w.call('GET', '/comments/all')).body.t1v1;
    const mine = list.find(c => c.text === 'One shared design language.');
    assert.equal(mine.author, true);
    assert.equal(list.find(c => c.text === 'From a visitor').author, undefined);
    const taken = await post(w, {text: 'Hello', name: 'vibhore s'}, '5.6.7.8');
    assert.equal(taken.status, 400);
});

const like = (w, commentId, visitorId, liked = true, ip = '1.2.3.4') =>
    w.call('POST', '/comments/like', {commentId, visitorId, liked}, {'CF-Connecting-IP': ip});

test('a visitor likes a comment once, can take it back, and the list carries the count', async () => {
    const w = worker();
    const {id} = (await post(w, {text: 'Like me'})).body.comment;
    const plain = (await w.call('GET', '/comments/all')).body.t1v1[0];
    assert.equal(plain.likes, undefined, 'no likes, nothing sent');
    assert.equal((await like(w, id, 'visitor-aaaaaa')).body.likes, 1);
    assert.equal((await like(w, id, 'visitor-aaaaaa')).body.likes, 1, 'sent twice, counted once');
    assert.equal((await like(w, id, 'visitor-bbbbbb')).body.likes, 2);
    const all = await w.call('GET', '/comments/all');
    assert.equal(all.body.t1v1[0].likes, 2, 'a like shows in the next list at once');
    assert.doesNotMatch(JSON.stringify(all.body), /visitor-/, 'who liked it stays private');
    const back = await like(w, id, 'visitor-aaaaaa', false);
    assert.equal(back.body.likes, 1);
    assert.equal((await like(w, id, 'visitor-aaaaaa', false)).body.likes, 1, 'taking it back twice is harmless');
    assert.ok((await w.call('GET', '/comments/all')).at >= back.body.at, 'a list read after a like is stamped no earlier than it');
});

test('likes need a real visible comment and a visitor', async () => {
    const w = worker();
    const {id} = (await post(w, {text: 'Soon hidden'})).body.comment;
    for (const [commentId, visitorId, liked] of [[id, '', true], [id, 'x', true], ['1', 'visitor-aaaaaa', true], [0, 'visitor-aaaaaa', true], [id, 'visitor-aaaaaa', 'yes']])
        assert.equal((await like(w, commentId, visitorId, liked)).status, 400);
    assert.equal((await like(w, 999, 'visitor-aaaaaa')).status, 404);
    await w.call('POST', `/analytics/comments/${id}`, {status: 'hidden'}, {Authorization: 'Bearer secret'});
    assert.equal((await like(w, id, 'visitor-aaaaaa')).status, 404);
});

test('one address cannot pile likes onto a comment, and a blocked person is not told', async () => {
    const w = worker(), auth = {Authorization: 'Bearer secret'};
    const {id} = (await post(w, {text: 'Popular'})).body.comment;
    for (let i = 0; i < 10; i++) assert.equal((await like(w, id, `visitor-made-up-${i}`)).status, 200);
    assert.equal((await like(w, id, 'visitor-made-up-10')).status, 429);
    assert.equal((await like(w, id, 'visitor-made-up-3', false)).body.likes, 9, 'taking one back is always allowed');
    const mean = (await post(w, {text: 'boo', visitorId: 'visitor-hater1'}, '9.9.9.9')).body.comment;
    await w.call('POST', '/analytics/blocks', {commentId: mean.id}, auth);
    const quiet = await like(w, id, 'visitor-hater1', true, '8.8.8.8');
    assert.equal(quiet.status, 200);
    assert.equal(quiet.body.likes, 9, 'their like is not kept');
});

test('the dashboard list carries each comment\'s likes, and none is zero', async () => {
    const w = worker();
    const {id} = (await post(w, {text: 'Liked'})).body.comment;
    await post(w, {text: 'Not liked'});
    await like(w, id, 'visitor-aaaaaa');
    await like(w, id, 'visitor-bbbbbb');
    const list = (await w.call('GET', '/analytics/comments', undefined, {Authorization: 'Bearer secret'})).body.comments;
    assert.deepEqual(list.map(c => [c.text, c.likes]), [['Not liked', 0], ['Liked', 2]]);
});

test('a visit keeps the country, region and city Cloudflare reports, and nothing for unknown or Tor', async () => {
    const w = worker();
    const event = (sessionId, cf, action = 'session_start') => w.call('POST', '/events', {sessionId, action, visitorId: 'visitor-123456', session: {timezone: 'Asia/Kolkata'}}, {}, cf);
    await event('session-aaaaaa', {country: 'IN', region: 'Karnataka', city: 'Bengaluru'});
    await event('session-bbbbbb', {country: 'XX', city: ''});
    await event('session-cccccc', {country: 'T1'});
    await event('session-dddddd', undefined);
    // A visit that began before places were kept picks one up from its next event.
    await event('session-dddddd', {country: 'DE', region: 'Berlin', city: 'Berlin'}, 'video_view');
    const rows = w.database.db.prepare('SELECT id, country, region, city FROM sessions ORDER BY id').all().map(r => ({...r}));
    assert.deepEqual(rows, [
        {id: 'session-aaaaaa', country: 'IN', region: 'Karnataka', city: 'Bengaluru'},
        {id: 'session-bbbbbb', country: null, region: null, city: null},
        {id: 'session-cccccc', country: null, region: null, city: null},
        {id: 'session-dddddd', country: 'DE', region: 'Berlin', city: 'Berlin'},
    ]);
    const sessions = (await w.call('GET', '/analytics/sessions?range=all', undefined, {Authorization: 'Bearer secret'})).body.sessions;
    assert.deepEqual(sessions.find(x => x.id === 'session-aaaaaa') && ['country', 'region', 'city', 'timezone'].map(k => sessions.find(x => x.id === 'session-aaaaaa')[k]), ['IN', 'Karnataka', 'Bengaluru', 'Asia/Kolkata']);
});

test('the dashboard can name a visitor, rename them and clear the name, behind the token', async () => {
    const w = worker();
    const auth = {Authorization: 'Bearer secret'};
    assert.equal((await w.call('POST', '/analytics/labels', {visitorId: 'visitor-123456', label: 'Nope'})).status, 401);
    assert.equal((await w.call('GET', '/analytics/labels')).status, 401);
    assert.deepEqual((await w.call('POST', '/analytics/labels', {visitorId: 'visitor-123456', label: '  Recruiter   at\nStripe  '}, auth)).body,
        {visitorId: 'visitor-123456', label: 'Recruiter at Stripe'}, 'spaces folded, ends trimmed');
    await w.call('POST', '/analytics/labels', {visitorId: 'visitor-abcdef', label: 'x'.repeat(90)}, auth);
    let labels = (await w.call('GET', '/analytics/labels', undefined, auth)).body.labels;
    assert.equal(labels['visitor-123456'], 'Recruiter at Stripe');
    assert.equal(labels['visitor-abcdef'].length, 40, 'capped');
    await w.call('POST', '/analytics/labels', {visitorId: 'visitor-123456', label: 'Priya, Stripe'}, auth);
    assert.equal((await w.call('GET', '/analytics/labels', undefined, auth)).body.labels['visitor-123456'], 'Priya, Stripe', 'renaming replaces');
    assert.deepEqual((await w.call('POST', '/analytics/labels', {visitorId: 'visitor-123456', label: '   '}, auth)).body, {visitorId: 'visitor-123456', label: null});
    labels = (await w.call('GET', '/analytics/labels', undefined, auth)).body.labels;
    assert.equal('visitor-123456' in labels, false, 'an empty name clears it');
    assert.equal((await w.call('POST', '/analytics/labels', {visitorId: 'bad id!', label: 'x'}, auth)).status, 400);
    assert.doesNotMatch(JSON.stringify((await w.call('GET', '/comments/all')).body), /visitor-abcdef|xxxx/, 'names never reach the public site');
});
