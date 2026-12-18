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
    const sent = [];
    const context = vm.createContext({URL, URLSearchParams, Response, Request, Headers, Date, Math, console,
        crypto, TextEncoder, btoa, atob, env: {ANALYTICS: database, ANALYTICS_TOKEN: 'secret', ...env},
        // The outside world: push services record what they are sent; the site's video list gives project names.
        fetch: async (url, init = {}) => {
            if (String(url).endsWith('videos.json')) return new Response(JSON.stringify({tabs: [{videos: [{id: 't1v1', title: 'HueRex'}]}]}));
            sent.push({url: String(url), headers: init.headers, body: init.body});
            return new Response('', {status: String(url).includes('gone') ? 410 : 201});
        }});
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
    const run = code => vm.runInContext(code, context);
    return {call, database, sent, run, context};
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
    assert.equal(blocks[0].label, 'Guest', 'no visit, so no number');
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

// ---- Notifications ----
const {webcrypto: wc} = require('node:crypto');
const b64u = bytes => Buffer.from(bytes).toString('base64url');
async function device(endpoint = 'https://push.example/send/abc') {
    const pair = await wc.subtle.generateKey({name: 'ECDH', namedCurve: 'P-256'}, true, ['deriveBits']);
    const publicRaw = new Uint8Array(await wc.subtle.exportKey('raw', pair.publicKey));
    const auth = wc.getRandomValues(new Uint8Array(16));
    return {pair, publicRaw, auth, subscription: {endpoint, keys: {p256dh: b64u(publicRaw), auth: b64u(auth)}}};
}
async function hkdfNode(salt, ikm, info, length) {
    const key = await wc.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await wc.subtle.deriveBits({name: 'HKDF', hash: 'SHA-256', salt, info}, key, length * 8));
}
// What a browser does with a push: undo the RFC 8291 encryption with its own private key.
async function open(dev, body) {
    const bytes = new Uint8Array(body);
    const salt = bytes.slice(0, 16), idlen = bytes[20], serverPublic = bytes.slice(21, 21 + idlen), sealed = bytes.slice(21 + idlen);
    const serverKey = await wc.subtle.importKey('raw', serverPublic, {name: 'ECDH', namedCurve: 'P-256'}, false, []);
    const shared = new Uint8Array(await wc.subtle.deriveBits({name: 'ECDH', public: serverKey}, dev.pair.privateKey, 256));
    const enc = t => new TextEncoder().encode(t);
    const ikm = await hkdfNode(dev.auth, shared, Buffer.concat([enc('WebPush: info\0'), dev.publicRaw, serverPublic]), 32);
    const cek = await wc.subtle.importKey('raw', await hkdfNode(salt, ikm, enc('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['decrypt']);
    const nonce = await hkdfNode(salt, ikm, enc('Content-Encoding: nonce\0'), 12);
    const plain = new Uint8Array(await wc.subtle.decrypt({name: 'AES-GCM', iv: nonce}, cek, sealed));
    assert.equal(plain[plain.length - 1], 2, 'last-record padding marker');
    return JSON.parse(new TextDecoder().decode(plain.slice(0, -1)));
}
// The push service's check: the VAPID token is signed by the key the dashboard subscribed with.
async function vapidOk(authorization, publicKey, endpoint) {
    const [, token, k] = authorization.match(/^vapid t=([^,]+), k=(.+)$/);
    assert.equal(k, publicKey);
    const [h, c, sig] = token.split('.');
    const claims = JSON.parse(Buffer.from(c, 'base64url'));
    assert.equal(claims.aud, new URL(endpoint).origin);
    assert.ok(claims.exp > Date.now() / 1000);
    const key = await wc.subtle.importKey('raw', Buffer.from(k, 'base64url'), {name: 'ECDSA', namedCurve: 'P-256'}, false, ['verify']);
    return wc.subtle.verify({name: 'ECDSA', hash: 'SHA-256'}, key, Buffer.from(sig, 'base64url'), new TextEncoder().encode(`${h}.${c}`));
}
const auth = {Authorization: 'Bearer secret'};

test('the dashboard switches a device on, and a visitor comment reaches it encrypted and signed', async () => {
    const w = worker(), dev = await device();
    assert.equal((await w.call('POST', '/analytics/push/subscribe', {subscription: dev.subscription})).status, 401, 'token needed');
    const status = (await w.call('GET', '/analytics/push', undefined, auth)).body;
    assert.match(status.publicKey, /^[A-Za-z0-9_-]{87}$/);
    assert.equal(status.device, null);
    assert.equal((await w.call('GET', '/analytics/push', undefined, auth)).body.publicKey, status.publicKey, 'the keys are kept');
    assert.equal((await w.call('POST', '/analytics/push/subscribe', {subscription: {endpoint: 'http://push.example/x', keys: dev.subscription.keys}}, auth)).status, 400, 'https only');
    assert.deepEqual((await w.call('POST', '/analytics/push/subscribe', {subscription: dev.subscription, likes: false}, auth)).body, {device: {comments: true, likes: false}});
    assert.deepEqual((await w.call('GET', '/analytics/push?endpoint=' + encodeURIComponent(dev.subscription.endpoint), undefined, auth)).body.device, {comments: true, likes: false});

    await w.call('POST', '/analytics/labels', {visitorId: 'visitor-123456', label: 'Priya'}, auth);
    await post(w, {text: 'Love how calm this feels.', name: 'Kabir'});
    assert.equal(w.sent.length, 1);
    const push = w.sent[0];
    assert.equal(push.url, dev.subscription.endpoint);
    assert.equal(push.headers['Content-Encoding'], 'aes128gcm');
    assert.ok(await vapidOk(push.headers.Authorization, status.publicKey, push.url), 'signature verifies');
    assert.deepEqual(await open(dev, push.body), {title: 'Priya · HueRex', body: 'Love how calm this feels.', url: './analytics.html#comments', tag: push.body && (await open(dev, push.body)).tag});
    assert.match((await open(dev, push.body)).tag, /^comment-\d+$/);

    const test = await w.call('POST', '/analytics/push/test', {endpoint: dev.subscription.endpoint}, auth);
    assert.deepEqual(test.body, {status: 201, ok: true});
    assert.equal((await open(dev, w.sent[1].body)).title, 'Notifications are on');

    await w.call('POST', '/analytics/push/unsubscribe', {endpoint: dev.subscription.endpoint}, auth);
    await post(w, {text: 'Another one'});
    assert.equal(w.sent.length, 2, 'switched off: nothing sent');
});

test('a blocked visitor, the hidden bot field and a gone device send nothing more', async () => {
    const w = worker(), dev = await device('https://push.example/gone/1');
    await w.call('POST', '/analytics/push/subscribe', {subscription: dev.subscription}, auth);
    await post(w, {text: 'bot', website: 'spam.example'});
    assert.equal(w.sent.length, 0);
    await post(w, {text: 'hello'});
    assert.equal(w.sent.length, 1);
    assert.equal(w.database.db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions').get().n, 0, 'a 410 forgets the device');
});

test('likes are gathered into one notification, the owner\'s local visits left out', async () => {
    const w = worker(), dev = await device();
    await w.call('POST', '/analytics/push/subscribe', {subscription: dev.subscription, comments: false}, auth);
    const db = w.database.db;
    // As if the device was switched on a minute ago.
    const start = Date.now() - 60000;
    db.prepare("UPDATE push_state SET value = ? WHERE key = 'likes_at'").run(String(start));
    const t = start + 1000;
    db.prepare("INSERT INTO sessions (id, started_at, landing_path) VALUES ('s-visitor-1', ?, 'https://vibhoresinghal.com/reelsfolio/')").run(t);
    db.prepare("INSERT INTO sessions (id, started_at, landing_path) VALUES ('s-local-123', ?, 'http://127.0.0.1:8765/')").run(t);
    const ev = db.prepare("INSERT INTO events (session_id, ts, action, payload) VALUES (?, ?, 'like_toggle', ?)");
    ev.run('s-visitor-1', t, '{"videoId":"t1v1","liked":true}');
    ev.run('s-visitor-1', t, '{"videoId":"t1v1","liked":false}');
    ev.run('s-visitor-1', t, '{"videoId":"t1v1","liked":true}');
    ev.run('s-visitor-1', t, '{"videoId":"t9v9","liked":true}');
    ev.run('s-local-123', t, '{"videoId":"t1v1","liked":true}');
    await post(w, {text: 'nice'});
    assert.equal(w.sent.length, 0, 'comments switched off on this device');
    const {id} = db.prepare('SELECT id FROM comments').get();
    await like(w, id, 'visitor-abcdef');

    await w.run('worker.scheduled({}, env, {waitUntil: p => { globalThis.waiting = p; }})');
    await w.context.waiting;
    assert.equal(w.sent.length, 1);
    const message = await open(dev, w.sent[0].body);
    assert.equal(message.title, '4 new likes');
    assert.equal(message.body, 'HueRex: 2 · A reel: 1 · Comments: 1');

    await w.run('worker.scheduled({}, env, {waitUntil: p => { globalThis.waiting = p; }})');
    await w.context.waiting;
    assert.equal(w.sent.length, 1, 'nothing new, nothing sent');
});

test('a burst of actions writes the visit once; its end moves on in ten-second steps, never backwards', async () => {
    const w = worker(), db = w.database.db, t0 = Date.now() - 120000;
    const event = (action, ts) => w.call('POST', '/events', {sessionId: 'session-burst1', action, ts, visitorId: 'visitor-123456', payload: {videoId: 't1v1'}}, {}, {country: 'IN'});
    await event('session_start', t0);
    const changes = () => db.prepare('SELECT total_changes() AS n').get().n;
    let before = changes();
    await event('video_view', t0 + 2000);
    assert.equal(changes() - before, 1, 'only the event row; the visit is not rewritten');
    assert.equal(db.prepare('SELECT ended_at FROM sessions').get().ended_at, t0);
    before = changes();
    await event('video_heartbeat', t0 + 15000);
    assert.equal(changes() - before, 2, 'the event and the visit');
    assert.equal(db.prepare('SELECT ended_at FROM sessions').get().ended_at, t0 + 15000);
    await event('video_heartbeat', t0 - 30000);
    assert.equal(db.prepare('SELECT ended_at FROM sessions').get().ended_at, t0 + 15000, 'a late, older event does not pull the end back');
    const indexes = db.prepare("SELECT name FROM sqlite_master WHERE type = 'index' AND tbl_name = 'events'").all().map(r => r.name).sort();
    assert.deepEqual(indexes, ['idx_events_action_ts', 'idx_events_session']);
});

test('guests are numbered in the order they first came, on the site and in the dashboard, and local visits are left out', async () => {
    const w = worker();
    const auth = {Authorization: 'Bearer secret'};
    await w.call('GET', '/analytics/comments', undefined, auth);   // sets up the tables
    // Two visitors from before the numbering began, the later one stored first.
    const old = w.database.db.prepare('INSERT INTO sessions (id, started_at, visitor_id, landing_path) VALUES (?, ?, ?, ?)');
    old.run('session-old222', Date.now() - 80000, 'visitor-second', 'https://vibhoresinghal.com/reelsfolio/');
    old.run('session-old111', Date.now() - 90000, 'visitor-first1', 'https://vibhoresinghal.com/reelsfolio/');
    let at = Date.now() - 60000;
    const visit = (sessionId, visitorId, landingPath = 'https://vibhoresinghal.com/reelsfolio/') =>
        w.call('POST', '/events', {sessionId, action: 'session_start', visitorId, ts: at += 1000, session: {landingPath}});
    await visit('session-new333', 'visitor-third1');
    await visit('session-local1', 'visitor-local1', 'http://localhost:8765/');
    await visit('session-new334', 'visitor-third1');   // a second visit changes nothing
    await visit('session-new444', 'visitor-fourth');
    const numbers = Object.fromEntries(w.database.db.prepare('SELECT visitor_id, number FROM visitors').all().map(r => [r.visitor_id, r.number]));
    assert.deepEqual(numbers, {'visitor-first1': 1, 'visitor-second': 2, 'visitor-third1': 3, 'visitor-fourth': 4});

    const sessions = (await w.call('GET', '/analytics/sessions?range=7d', undefined, auth)).body.sessions;
    const shown = Object.fromEntries(sessions.map(s => [s.visitor_id, s.guest_number]));
    assert.deepEqual(shown, {'visitor-first1': 1, 'visitor-second': 2, 'visitor-third1': 3, 'visitor-fourth': 4, 'visitor-local1': null});
    assert.deepEqual(sessions.filter(s => s.is_local).map(s => s.visitor_id), ['visitor-local1']);

    const posted = await post(w, {text: 'No name here', visitorId: 'visitor-fourth'});
    assert.equal(posted.body.comment.guest, 4, 'their own comment comes back numbered');
    await post(w, {text: 'Never visited', visitorId: 'visitor-nobody'}, '5.5.5.5');
    w.run('commentsMemo = { value: null, at: 0 }');
    const site = (await w.call('GET', '/comments/all')).body.t1v1;
    assert.deepEqual(site.map(c => [c.text, c.guest]), [['No name here', 4], ['Never visited', undefined]]);
    const list = (await w.call('GET', '/analytics/comments', undefined, auth)).body.comments;
    assert.deepEqual(list.map(c => [c.text, c.guest]).sort(), [['Never visited', null], ['No name here', 4]]);
});

test('a visitor numbered late by the dashboard takes the next number, never an earlier one', async () => {
    const w = worker();
    const auth = {Authorization: 'Bearer secret'};
    const visit = (sessionId, visitorId) => w.call('POST', '/events', {sessionId, action: 'session_start', visitorId,
        session: {landingPath: 'https://vibhoresinghal.com/reelsfolio/'}});
    await visit('session-aaaaaa', 'visitor-aaaaaa');
    await visit('session-bbbbbb', undefined);           // a visit with no visitor id
    await visit('session-cccccc', 'visitor-cccccc');
    const sessions = (await w.call('GET', '/analytics/sessions?range=7d', undefined, auth)).body.sessions;
    assert.deepEqual(Object.fromEntries(sessions.map(s => [s.id, s.guest_number])), {'session-aaaaaa': 1, 'session-cccccc': 2, 'session-bbbbbb': 3});
});

test("a visit keeps what the visitor's machine reports, cleaned", async () => {
    const w = worker();
    const auth = {Authorization: 'Bearer secret'};
    const start = (sessionId, visitorId, hardware) => w.call('POST', '/events', {sessionId, action: 'session_start', visitorId,
        session: {landingPath: 'https://vibhoresinghal.com/reelsfolio/', ...(hardware ? {hardware} : {})}});
    // The visit arrives first, its machine a moment later; a later start without one does not wipe it.
    await start('session-aaaaaa', 'visitor-aaaaaa');
    await start('session-aaaaaa', 'visitor-aaaaaa', {gpu: 'Apple GPU', cores: 8, memory: 8, screen: '1512x982', dpr: 2.004, hz: 120,
        model: '', secret: 'dropped', extra: {nested: true}});
    await start('session-aaaaaa', 'visitor-aaaaaa');
    await start('session-bbbbbb', 'visitor-aaaaaa', {gpu: 'Apple GPU', cores: 'eight', screen: '<script>', hz: 9000});
    await start('session-cccccc', 'visitor-cccccc', {gpu: 'Adreno (TM) 740', model: 'Pixel 8'});
    await start('session-dddddd', 'visitor-dddddd', 'not an object');
    const kept = Object.fromEntries(w.database.db.prepare('SELECT id, hardware FROM sessions').all().map(r => [r.id, r.hardware && JSON.parse(r.hardware)]));
    assert.deepEqual(kept, {
        'session-aaaaaa': {gpu: 'Apple GPU', cores: 8, memory: 8, screen: '1512x982', dpr: 2, hz: 120},
        'session-bbbbbb': {gpu: 'Apple GPU'},
        'session-cccccc': {gpu: 'Adreno (TM) 740', model: 'Pixel 8'},
        'session-dddddd': null,
    });
    assert.equal(w.database.db.prepare("SELECT COUNT(*) AS n FROM events WHERE session_id = 'session-aaaaaa'").get().n, 1, 'the follow-up adds no event');
    const sessions = (await w.call('GET', '/analytics/sessions?range=7d', undefined, auth)).body.sessions;
    assert.deepEqual(sessions.find(s => s.id === 'session-cccccc').hardware, {gpu: 'Adreno (TM) 740', model: 'Pixel 8'});
});

test('a visit keeps how long it took to show and to have a video ready, first report only, and each wait is an event', async () => {
    const w = worker();
    const start = (session) => w.call('POST', '/events', {sessionId: 'session-aaaaaa', action: 'session_start', visitorId: 'visitor-aaaaaa',
        session: {landingPath: 'https://vibhoresinghal.com/reelsfolio/', ...session}});
    await start({});
    await start({readyMs: 1834.6});                        // the video never became ready: nothing, not zero
    await start({readyMs: 900, videoMs: 2400});            // a later report does not replace the first
    const row = () => ({...w.database.db.prepare('SELECT ready_ms, video_ms FROM sessions').get()});
    assert.deepEqual(row(), {ready_ms: 1835, video_ms: 2400});
    await start({readyMs: -5, videoMs: 'soon'});
    assert.deepEqual(row(), {ready_ms: 1835, video_ms: 2400});
    const wait = await w.call('POST', '/events', {sessionId: 'session-aaaaaa', action: 'video_wait', visitorId: 'visitor-aaaaaa', videoId: 't1v1', waitMs: 2300.4});
    assert.equal(wait.status, 200);
    await w.call('POST', '/events', {sessionId: 'session-aaaaaa', action: 'video_wait', visitorId: 'visitor-aaaaaa', videoId: 't1v1', waitMs: 99e9});
    const waits = w.database.db.prepare("SELECT payload FROM events WHERE action = 'video_wait'").all().map(r => JSON.parse(r.payload));
    assert.deepEqual(waits, [{videoId: 't1v1', waitMs: 2300}, {videoId: 't1v1', waitMs: 600000}]);
    const detail = (await w.call('GET', '/analytics/sessions/session-aaaaaa', undefined, {Authorization: 'Bearer secret'})).body;
    assert.equal(detail.session.ready_ms, 1835);
    assert.equal(detail.events.filter(e => e.action === 'video_wait').length, 2);
});
