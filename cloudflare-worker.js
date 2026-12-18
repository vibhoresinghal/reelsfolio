/**
 * Cloudflare Worker for ReelsFolio likes, visitor comments and first-party analytics
 *
 * Likes, comments and visit stories all live in D1. KV is only read once to copy old counts.
 * Comments go live as soon as they are posted; the dashboard can hide one afterwards.
 *
 * One-time Cloudflare setup:
 * 1. Workers & Pages → D1 → Create database `reelfolio-analytics`
 * 2. Open the database → Console → paste schema.sql → Execute
 * 3. Open this worker → Settings → Bindings → Add D1
 *    Variable name: ANALYTICS
 *    Database: reelfolio-analytics
 * 4. Settings → Variables → Add secret
 *    Name: ANALYTICS_TOKEN
 *    Value: a long random string you keep private
 * 5. Deploy this file
 */

const CORS_HEADERS = {
    'Access-Control-Allow-Origin': '*',
    'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Analytics-Token',
};

const ALLOWED_ACTIONS = new Set([
    'session_start',
    'video_view',
    'video_heartbeat',
    'like_toggle',
    'tab_visit',
    'grid_open',
    'outbound_click',
    'case_open',
    'case_chapter',
    'case_close',
    'video_wait',
]);

const LIKES_DOC = '__counts';
const LIKE_ID_RE = /^[a-zA-Z0-9._-]{1,64}$/;
let likesMemo = { value: null, at: 0 };
let kvImportDone = false;

const PAYLOAD_KEYS = new Set([
    'chapter',
    'videoId',
    'category',
    'liked',
    'via',
    'seconds',
    'playing',
    'muted',
    'label',
    'href',
    'waitMs',
]);

export default {
    // Every ten minutes (wrangler.toml): tell the dashboard's phones about new likes, grouped.
    async scheduled(event, env, ctx) {
        if (env.ANALYTICS) ctx.waitUntil(notifyLikes(env).catch(error => console.error('Like notifications failed', error)));
    },

    async fetch(request, env, ctx) {
        if (request.method === 'OPTIONS') {
            return new Response(null, { headers: CORS_HEADERS });
        }

        const url = new URL(request.url);
        const headers = {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
        };

        try {
            if (request.method === 'GET' && url.pathname === '/likes') {
                const videoId = url.searchParams.get('videoId');
                if (!LIKE_ID_RE.test(videoId || '')) return json({ error: 'videoId required' }, 400, headers);
                const likes = await loadLikeCounts(env);
                return json({ videoId, count: Number(likes[videoId]) || 0 }, 200, cachedHeaders(headers));
            }

            if (request.method === 'POST' && url.pathname === '/likes') {
                const body = await readJson(request);
                const videoId = body && body.videoId;
                if (!LIKE_ID_RE.test(videoId || '')) return json({ error: 'videoId required' }, 400, headers);
                const count = await incrementLike(env, videoId, body.increment);
                return json({ videoId, count }, 200, headers);
            }

            if (request.method === 'GET' && url.pathname === '/likes/all') {
                const likes = await loadLikeCounts(env);
                return json(likes, 200, cachedHeaders(headers));
            }

            if (request.method === 'GET' && url.pathname === '/comments/all') {
                const all = await loadComments(env);
                // When this list was read: a browser holding its own recent comments can tell from it whether the
                // list already knew about one (and so dropped it as hidden) or was simply read before it existed.
                return json(all, 200, {
                    ...headers,
                    'Cache-Control': 'public, max-age=15',
                    'X-Comments-At': String(commentsMemo.at || Date.now()),
                    'Access-Control-Expose-Headers': 'X-Comments-At',
                });
            }

            if (request.method === 'POST' && url.pathname === '/comments') {
                return handleCommentPost(request, env, headers, ctx);
            }

            if (request.method === 'POST' && url.pathname === '/comments/like') {
                return handleCommentLike(request, env, headers);
            }

            if (request.method === 'POST' && url.pathname === '/events') {
                return handleEvent(request, env, headers);
            }

            if (url.pathname.startsWith('/analytics')) {
                const auth = authorize(request, url, env);
                if (auth) return auth;
                if (!env.ANALYTICS) {
                    return json({ error: 'D1 binding ANALYTICS is missing' }, 503, headers);
                }
                await ensureSchema(env.ANALYTICS);

                if (request.method === 'GET' && url.pathname === '/analytics/overview') {
                    return handleOverview(url, env, headers);
                }

                const visitorMatch = url.pathname.match(/^\/analytics\/visitors\/([^/]+)$/);
                if (request.method === 'GET' && visitorMatch) {
                    return handleVisitorDetail(decodeURIComponent(visitorMatch[1]), url, env, headers);
                }

                if (request.method === 'GET' && url.pathname === '/analytics/visitors') {
                    return handleVisitorList(url, env, headers);
                }

                const sessionMatch = url.pathname.match(/^\/analytics\/sessions\/([^/]+)$/);
                if (request.method === 'GET' && sessionMatch) {
                    return handleSessionDetail(decodeURIComponent(sessionMatch[1]), env, headers, url.searchParams.get('excludeLocal') === '1');
                }

                if (request.method === 'GET' && url.pathname === '/analytics/sessions') {
                    return handleSessionList(url, env, headers);
                }

                if (request.method === 'GET' && url.pathname === '/analytics/comments') {
                    return handleCommentList(url, env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/comments/bulk') {
                    return handleCommentBulk(request, env, headers);
                }

                if (request.method === 'GET' && url.pathname === '/analytics/push') {
                    return handlePushStatus(url, env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/push/subscribe') {
                    return handlePushSubscribe(request, env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/push/unsubscribe') {
                    return handlePushUnsubscribe(request, env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/push/test') {
                    return handlePushTest(request, env, headers);
                }

                if (request.method === 'GET' && url.pathname === '/analytics/labels') {
                    return handleLabelList(env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/labels') {
                    return handleLabelSet(request, env, headers);
                }

                if (request.method === 'GET' && url.pathname === '/analytics/blocks') {
                    return handleBlockList(env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/blocks') {
                    return handleBlockAdd(request, env, headers);
                }

                if (request.method === 'POST' && url.pathname === '/analytics/blocks/remove') {
                    return handleBlockRemove(request, env, headers);
                }

                const commentMatch = url.pathname.match(/^\/analytics\/comments\/(\d+)$/);
                if (request.method === 'POST' && commentMatch) {
                    return handleCommentStatus(Number(commentMatch[1]), request, env, headers);
                }
            }

            return json({ error: 'Not found' }, 404, headers);
        } catch (error) {
            return json({ error: error.message || 'Server error' }, 500, headers);
        }
    },
};

// ---- Visitor comments ----------------------------------------------------------------------------------------
// Public text, so: short, plain, no links, a few a minute and twenty a day from one address, no repeats, and a
// hidden field that only bots fill in. The address is kept only as a salted hash, for those limits.
const COMMENT_MAX = 160;
const COMMENT_NAME_MAX = 24;
const COMMENT_PER_MINUTE = 3;
const COMMENT_PER_DAY = 20;
const COMMENT_LINK_RE = /(https?:\/\/|www\.|\b[a-z0-9-]+\.(com|net|org|io|co|in|xyz|ru|top|info|biz|app|dev|me|ly|gg|site|online|link|click)\b)/i;
let commentsMemo = { value: null, at: 0 };
let commentsTableReady = false;

async function ensureCommentsTable(env) {
    if (commentsTableReady) return;
    await env.ANALYTICS.batch([
        env.ANALYTICS.prepare(`
            CREATE TABLE IF NOT EXISTS comments (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                video_id TEXT NOT NULL,
                text TEXT NOT NULL,
                name TEXT,
                visitor_id TEXT,
                avatar_seed TEXT,
                ip_hash TEXT,
                created_at INTEGER NOT NULL,
                status TEXT NOT NULL DEFAULT 'visible'
            )
        `),
        env.ANALYTICS.prepare('CREATE INDEX IF NOT EXISTS idx_comments_video ON comments(video_id, created_at)'),
        env.ANALYTICS.prepare('CREATE INDEX IF NOT EXISTS idx_comments_ip ON comments(ip_hash, created_at)'),
        env.ANALYTICS.prepare(`
            CREATE TABLE IF NOT EXISTS comment_blocks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                visitor_id TEXT,
                ip_hash TEXT,
                label TEXT,
                created_at INTEGER NOT NULL
            )
        `),
        env.ANALYTICS.prepare('CREATE INDEX IF NOT EXISTS idx_comment_blocks_ip ON comment_blocks(ip_hash)'),
        env.ANALYTICS.prepare('CREATE INDEX IF NOT EXISTS idx_comment_blocks_visitor ON comment_blocks(visitor_id)'),
        // One row per visitor per comment, so a visitor's like counts once however often it is sent.
        env.ANALYTICS.prepare(`
            CREATE TABLE IF NOT EXISTS comment_likes (
                comment_id INTEGER NOT NULL,
                visitor_id TEXT NOT NULL,
                ip_hash TEXT,
                created_at INTEGER NOT NULL,
                PRIMARY KEY (comment_id, visitor_id)
            )
        `),
        env.ANALYTICS.prepare('CREATE INDEX IF NOT EXISTS idx_comment_likes_ip ON comment_likes(ip_hash, created_at)'),
        env.ANALYTICS.prepare(VISITORS_TABLE),
    ]);
    commentsTableReady = true;
}

function cleanCommentText(value, max) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2066-\u2069]/g, ' ')
        .replace(/\s+/g, ' ').trim().slice(0, max).trim();
}

async function sha256(text) {
    const bytes = new TextEncoder().encode(text);
    const digest = await crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map(b => b.toString(16).padStart(2, '0')).join('');
}

// A visitor who leaves no name goes by "Guest" and their number: 1 for the first visitor the site ever had, 2 for
// the second, and so on without end, so the newest guest's number is how many have come. Table `visitors` keeps
// it, by analytics visitor id (or the visit's id, for the few visits that carry none). Visits made on this
// machine (localhost) are not numbered.
const VISITORS_TABLE = `
    CREATE TABLE IF NOT EXISTS visitors (
        number INTEGER PRIMARY KEY AUTOINCREMENT,
        visitor_id TEXT NOT NULL UNIQUE,
        first_seen INTEGER NOT NULL
    )
`;
const GUEST_NUMBER_SQL = '(SELECT v.number FROM visitors v WHERE v.visitor_id = comments.visitor_id)';
const guestLabel = number => number ? 'Guest ' + Number(number).toLocaleString('en-US') : 'Guest';
const LOCAL_HOSTS = ['localhost', '127.0.0.1', '[::1]'];
function isLocalUrl(value) {
    try { const url = new URL(String(value || '')); return /^https?:$/.test(url.protocol) && LOCAL_HOSTS.includes(url.hostname.toLowerCase()); }
    catch (_) { return false; }
}
async function guestNumberOf(db, visitorId) {
    if (!visitorId) return null;
    const row = await db.prepare('SELECT number FROM visitors WHERE visitor_id = ?').bind(visitorId).first().catch(() => null);
    return row ? row.number : null;
}
// Numbers every visitor who has none yet, in the order they first came. Visits from before the numbering began,
// and the few whose visitor id arrived late, get theirs here, when the dashboard next reads.
async function numberVisitors(db) {
    const key = visitorKeySql();
    await db.prepare(`
        INSERT INTO visitors (visitor_id, first_seen)
        SELECT vid, first FROM (
            SELECT ${key} AS vid, MIN(started_at) AS first FROM sessions WHERE NOT ${localSessionSql()} GROUP BY ${key}
        ) WHERE vid NOT IN (SELECT visitor_id FROM visitors)
        ORDER BY first ASC, vid ASC
    `).run();
}

function publicComment(row) {
    return { id: row.id, videoId: row.video_id, text: row.text, name: row.name || '', time: row.created_at,
        seed: row.avatar_seed || String(row.id), ...(row.guest ? { guest: Number(row.guest) } : {}),
        ...(row.author ? { author: true } : {}),
        ...(row.likes ? { likes: Number(row.likes) } : {}) };
}

async function loadComments(env) {
    if (!env.ANALYTICS) return {};
    await ensureCommentsTable(env);
    const now = Date.now();
    if (commentsMemo.value && now - commentsMemo.at < 5000) return commentsMemo.value;
    const result = await env.ANALYTICS.prepare(`
        SELECT id, video_id, text, name, avatar_seed, created_at, (ip_hash = 'author') AS author, l.n AS likes,
            ${GUEST_NUMBER_SQL} AS guest
        FROM comments LEFT JOIN (SELECT comment_id, COUNT(*) AS n FROM comment_likes GROUP BY comment_id) l ON l.comment_id = id
        WHERE status = 'visible' ORDER BY created_at ASC, id ASC LIMIT 5000
    `).all();
    const byVideo = {};
    for (const row of result.results || []) (byVideo[row.video_id] = byVideo[row.video_id] || []).push(publicComment(row));
    commentsMemo = { value: byVideo, at: now };
    return byVideo;
}

async function handleCommentPost(request, env, headers, ctx) {
    if (!env.ANALYTICS) return json({ error: 'unavailable', message: 'Comments are resting. Try again soon.' }, 503, headers);
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    if (!body || typeof body !== 'object') return json({ error: 'bad_request', message: 'That did not go through.' }, 400, headers);

    const videoId = body.videoId;
    if (!LIKE_ID_RE.test(videoId || '')) return json({ error: 'bad_request', message: 'That did not go through.' }, 400, headers);
    const text = cleanCommentText(body.text, COMMENT_MAX);
    const name = cleanCommentText(body.name, COMMENT_NAME_MAX);
    const visitorId = sessionIdOk(body.visitorId) ? body.visitorId : '';
    const now = Date.now();
    const seed = (await sha256(visitorId || `anon-${now}-${Math.random()}`)).slice(0, 12);

    // A bot filled in the hidden field: say yes, keep nothing.
    if (typeof body.website === 'string' && body.website.trim()) {
        return json({ comment: { id: 0, videoId, text, name, time: now, seed } }, 200, headers);
    }
    if (!text) return json({ error: 'empty', message: 'Write something first.' }, 400, headers);
    if (COMMENT_LINK_RE.test(text) || COMMENT_LINK_RE.test(name)) {
        return json({ error: 'links', message: 'Links are not allowed here.' }, 400, headers);
    }
    // Vibhore's own comments are added straight to the table, marked by an ip_hash of 'author' (a real one is 32 hex
    // characters, so a visitor's never matches). His name stays his: a visitor cannot sign with it.
    if (/vibhore/i.test(name)) return json({ error: 'name', message: 'Pick another name.' }, 400, headers);

    await ensureCommentsTable(env);
    const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
    const ipHash = (await sha256(`${env.COMMENT_SALT || 'reelsfolio-comments'}:${ip}`)).slice(0, 32);
    const recent = await env.ANALYTICS.prepare(`
        SELECT SUM(created_at > ?) AS minute, COUNT(*) AS day,
               SUM(video_id = ? AND text = ?) AS repeats
        FROM comments WHERE ip_hash = ? AND created_at > ?
    `).bind(now - 60000, videoId, text, ipHash, now - 86400000).first();
    if (Number(recent?.repeats) > 0) return json({ error: 'repeat', message: 'You already said that.' }, 409, headers);
    if (Number(recent?.minute) >= COMMENT_PER_MINUTE || Number(recent?.day) >= COMMENT_PER_DAY) {
        return json({ error: 'slow_down', message: 'That is a lot of comments. Try again in a bit.' }, 429, headers);
    }

    // A blocked person is not told: their comment is kept, hidden, and they get the usual answer.
    const blocked = await env.ANALYTICS.prepare(`
        SELECT 1 FROM comment_blocks WHERE ip_hash = ? OR (visitor_id IS NOT NULL AND visitor_id = ?) LIMIT 1
    `).bind(ipHash, visitorId || null).first();
    const row = await env.ANALYTICS.prepare(`
        INSERT INTO comments (video_id, text, name, visitor_id, avatar_seed, ip_hash, created_at, status)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?)
        RETURNING id, video_id, text, name, avatar_seed, created_at
    `).bind(videoId, text, name || null, visitorId || null, seed, ipHash, now, blocked ? 'hidden' : 'visible').first();
    commentsMemo = { value: null, at: 0 };
    // Tell the dashboard's phones, after answering: the visitor does not wait for it.
    if (!blocked) {
        const sending = notifyComment(env, { ...row, visitor_id: visitorId }).catch(error => console.error('Comment notification failed', error));
        if (ctx && ctx.waitUntil) ctx.waitUntil(sending); else await sending;
    }
    return json({ comment: publicComment({ ...row, guest: await guestNumberOf(env.ANALYTICS, visitorId) }) }, 200, headers);
}

// { commentId, visitorId, liked }: sets whether this visitor likes the comment, rather than adding one, so a repeat
// changes nothing. Answers with the comment's likes and the time, which comments.js compares with X-Comments-At to
// tell whether a list it holds already includes the change.
const COMMENT_LIKES_PER_MINUTE = 40;
const COMMENT_LIKES_PER_DAY = 400;
const COMMENT_LIKES_PER_ADDRESS = 10;   // on one comment: room for a shared office, not for a script making up visitors
async function handleCommentLike(request, env, headers) {
    if (!env.ANALYTICS) return json({ error: 'unavailable' }, 503, headers);
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    const id = body && body.commentId, visitorId = body && body.visitorId, liked = body && body.liked;
    if (!Number.isInteger(id) || id <= 0 || !sessionIdOk(visitorId) || typeof liked !== 'boolean') return json({ error: 'bad_request' }, 400, headers);
    await ensureCommentsTable(env);
    const db = env.ANALYTICS, now = Date.now();
    const comment = await db.prepare("SELECT id FROM comments WHERE id = ? AND status = 'visible'").bind(id).first();
    if (!comment) return json({ error: 'Not found' }, 404, headers);
    if (liked) {
        const ip = request.headers.get('CF-Connecting-IP') || request.headers.get('X-Forwarded-For') || 'unknown';
        const ipHash = (await sha256(`${env.COMMENT_SALT || 'reelsfolio-comments'}:${ip}`)).slice(0, 32);
        const recent = await db.prepare(`
            SELECT SUM(created_at > ?) AS minute, SUM(created_at > ?) AS day, SUM(comment_id = ? AND visitor_id != ?) AS here
            FROM comment_likes WHERE ip_hash = ?
        `).bind(now - 60000, now - 86400000, id, visitorId, ipHash).first();
        if (Number(recent?.minute) >= COMMENT_LIKES_PER_MINUTE || Number(recent?.day) >= COMMENT_LIKES_PER_DAY
            || Number(recent?.here) >= COMMENT_LIKES_PER_ADDRESS) return json({ error: 'slow_down' }, 429, headers);
        // As with comments, a blocked person is not told; their like is just not kept.
        const blocked = await db.prepare('SELECT 1 FROM comment_blocks WHERE ip_hash = ? OR visitor_id = ? LIMIT 1').bind(ipHash, visitorId).first();
        if (!blocked) await db.prepare('INSERT OR IGNORE INTO comment_likes (comment_id, visitor_id, ip_hash, created_at) VALUES (?, ?, ?, ?)')
            .bind(id, visitorId, ipHash, now).run();
    } else {
        await db.prepare('DELETE FROM comment_likes WHERE comment_id = ? AND visitor_id = ?').bind(id, visitorId).run();
    }
    const row = await db.prepare('SELECT COUNT(*) AS n FROM comment_likes WHERE comment_id = ?').bind(id).first();
    commentsMemo = { value: null, at: 0 };
    return json({ commentId: id, liked, likes: Number(row?.n) || 0, at: Date.now() }, 200, headers);
}

// Newest first, a page at a time: ?before=<time>:<id> continues after the last comment of the previous page.
async function handleCommentList(url, env, headers) {
    await ensureCommentsTable(env);
    const limit = Math.min(1000, Math.max(1, Number(url.searchParams.get('limit')) || 1000));
    const [beforeTime, beforeId] = String(url.searchParams.get('before') || '').split(':').map(Number);
    const after = Number.isFinite(beforeTime) && Number.isFinite(beforeId) && beforeTime > 0;
    const result = await env.ANALYTICS.prepare(`
        SELECT id, video_id AS videoId, text, name, visitor_id AS visitorId, avatar_seed, created_at AS time, status,
            (ip_hash = 'author') AS author, ${GUEST_NUMBER_SQL} AS guest,
            (SELECT COUNT(*) FROM comment_likes l WHERE l.comment_id = comments.id) AS likes,
            (SELECT b.id FROM comment_blocks b WHERE b.ip_hash = comments.ip_hash
                OR (b.visitor_id IS NOT NULL AND b.visitor_id = comments.visitor_id) LIMIT 1) AS blockId
        FROM comments ${after ? 'WHERE created_at < ?1 OR (created_at = ?1 AND id < ?2)' : ''}
        ORDER BY created_at DESC, id DESC LIMIT ${limit + 1}
    `).bind(...(after ? [beforeTime, beforeId] : [])).all();
    const rows = result.results || [];
    const comments = rows.slice(0, limit).map(({ avatar_seed: seed, author, blockId, likes, guest, ...row }) =>
        ({ ...row, likes: Number(likes) || 0, guest: Number(guest) || null, ...(author ? { author: true } : {}), ...(blockId && !author ? { blockId } : {}) }));
    const last = comments[comments.length - 1];
    return json({ comments, next: rows.length > limit && last ? `${last.time}:${last.id}` : null }, 200, headers);
}

// Hide or show many comments at once: { ids: [...], action: 'hide' | 'show' }. The dashboard calls hiding "delete";
// nothing is ever erased, so a deleted comment can always be restored. D1 takes at most 100 bound values a statement,
// so ids go in chunks.
async function handleCommentBulk(request, env, headers) {
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    const action = body && body.action;
    const ids = [...new Set(Array.isArray(body && body.ids) ? body.ids.map(Number).filter(id => Number.isInteger(id) && id > 0) : [])];
    if (action !== 'hide' && action !== 'show') return json({ error: 'action must be hide or show' }, 400, headers);
    if (!ids.length || ids.length > 5000) return json({ error: 'send between 1 and 5000 ids' }, 400, headers);
    await ensureCommentsTable(env);
    const statements = [];
    for (let i = 0; i < ids.length; i += 90) {
        const chunk = ids.slice(i, i + 90), marks = chunk.map(() => '?').join(',');
        statements.push(env.ANALYTICS.prepare(`UPDATE comments SET status = ? WHERE id IN (${marks})`).bind(action === 'hide' ? 'hidden' : 'visible', ...chunk));
    }
    const results = await env.ANALYTICS.batch(statements);
    const changed = results.reduce((sum, r) => sum + Number((r.meta && r.meta.changes) || 0), 0);
    commentsMemo = { value: null, at: 0 };
    return json({ action, changed }, 200, headers);
}

// Blocking: { commentId } blocks whoever wrote that comment, by their browser's visitor id and by their address
// (as the salted hash comments keep), and hides everything already posted from either. The author cannot be blocked.
async function handleBlockAdd(request, env, headers) {
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    const commentId = Number(body && body.commentId);
    if (!Number.isInteger(commentId) || commentId <= 0) return json({ error: 'commentId is needed' }, 400, headers);
    await ensureCommentsTable(env);
    const comment = await env.ANALYTICS.prepare('SELECT id, name, visitor_id, avatar_seed, ip_hash FROM comments WHERE id = ?').bind(commentId).first();
    if (!comment) return json({ error: 'Not found' }, 404, headers);
    if (comment.ip_hash === 'author') return json({ error: 'You cannot block yourself' }, 400, headers);
    const ipHash = comment.ip_hash && comment.ip_hash !== 'unknown' ? comment.ip_hash : null;
    const label = comment.name || guestLabel(await guestNumberOf(env.ANALYTICS, comment.visitor_id));
    const block = await env.ANALYTICS.prepare(`
        INSERT INTO comment_blocks (visitor_id, ip_hash, label, created_at) VALUES (?, ?, ?, ?)
        RETURNING id, label, created_at AS time
    `).bind(comment.visitor_id || null, ipHash, label, Date.now()).first();
    const hidden = await env.ANALYTICS.prepare(`
        UPDATE comments SET status = 'hidden'
        WHERE status = 'visible' AND ip_hash != 'author'
          AND ((? IS NOT NULL AND ip_hash = ?) OR (? IS NOT NULL AND visitor_id = ?))
        RETURNING id
    `).bind(ipHash, ipHash, comment.visitor_id || null, comment.visitor_id || null).all();
    commentsMemo = { value: null, at: 0 };
    return json({ block, hiddenIds: (hidden.results || []).map(r => r.id) }, 200, headers);
}

// ---- Notifications on the dashboard's phones (Web Push) ----
// The dashboard, installed as an app, registers each device it is switched on for (push_subscriptions). A visitor's
// comment is sent at once; likes, on reels and on comments, are gathered every ten minutes into one notification.
// The signing keys (VAPID) are made on first use and kept in push_state, so there is no secret to set up.
const PUSH_SUBJECT = 'https://vibhoresinghal.com/reelsfolio/';
const PUSH_DEVICES_MAX = 10;
const pushReady = new WeakSet();
async function ensurePushTables(db) {
    if (pushReady.has(db)) return;
    await db.batch([
        db.prepare(`
            CREATE TABLE IF NOT EXISTS push_subscriptions (
                endpoint TEXT PRIMARY KEY,
                p256dh TEXT NOT NULL,
                auth TEXT NOT NULL,
                comments INTEGER NOT NULL DEFAULT 1,
                likes INTEGER NOT NULL DEFAULT 1,
                created_at INTEGER NOT NULL
            )
        `),
        db.prepare('CREATE TABLE IF NOT EXISTS push_state (key TEXT PRIMARY KEY, value TEXT NOT NULL)'),
    ]);
    pushReady.add(db);
}

const b64url = bytes => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = text => Uint8Array.from(atob(String(text).replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((String(text).length + 3) % 4)), c => c.charCodeAt(0));
const utf8 = text => new TextEncoder().encode(text);
const joinBytes = (...parts) => {
    const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0; for (const p of parts) { out.set(p, at); at += p.length; }
    return out;
};

async function vapidKeys(env) {
    const db = env.ANALYTICS;
    const row = await db.prepare("SELECT value FROM push_state WHERE key = 'vapid'").first();
    if (row) return JSON.parse(row.value);
    const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
    const keys = {
        publicKey: b64url(await crypto.subtle.exportKey('raw', pair.publicKey)),
        privateJwk: await crypto.subtle.exportKey('jwk', pair.privateKey),
    };
    // Two first requests at once: the first one kept wins, and both use it.
    await db.prepare("INSERT OR IGNORE INTO push_state (key, value) VALUES ('vapid', ?)").bind(JSON.stringify(keys)).run();
    return JSON.parse((await db.prepare("SELECT value FROM push_state WHERE key = 'vapid'").first()).value);
}

async function vapidHeader(keys, endpoint) {
    const header = b64url(utf8(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
    const claims = b64url(utf8(JSON.stringify({ aud: new URL(endpoint).origin, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: PUSH_SUBJECT })));
    const key = await crypto.subtle.importKey('jwk', keys.privateJwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
    const signature = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, utf8(`${header}.${claims}`));
    return `vapid t=${header}.${claims}.${b64url(signature)}, k=${keys.publicKey}`;
}

async function hkdf(salt, ikm, info, length) {
    const key = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
    return new Uint8Array(await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, key, length * 8));
}

// The message, encrypted for one device as Web Push requires (RFC 8291, aes128gcm): only that browser can read it.
async function encryptPush(subscription, text) {
    const devicePublic = fromB64url(subscription.p256dh), authSecret = fromB64url(subscription.auth);
    const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
    const localPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
    const deviceKey = await crypto.subtle.importKey('raw', devicePublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
    const shared = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: deviceKey }, local.privateKey, 256));
    const ikm = await hkdf(authSecret, shared, joinBytes(utf8('WebPush: info\0'), devicePublic, localPublic), 32);
    const salt = crypto.getRandomValues(new Uint8Array(16));
    const cek = await crypto.subtle.importKey('raw', await hkdf(salt, ikm, utf8('Content-Encoding: aes128gcm\0'), 16), 'AES-GCM', false, ['encrypt']);
    const nonce = await hkdf(salt, ikm, utf8('Content-Encoding: nonce\0'), 12);
    const sealed = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, cek, joinBytes(utf8(text), new Uint8Array([2]))));
    const head = new Uint8Array(21);
    head.set(salt); new DataView(head.buffer).setUint32(16, 4096); head[20] = localPublic.length;
    return joinBytes(head, localPublic, sealed);
}

// Sends { title, body, url, tag } to one device. A device that has gone (404, 410) is forgotten.
async function sendPush(env, subscription, message, keys) {
    const response = await fetch(subscription.endpoint, {
        method: 'POST',
        headers: {
            Authorization: await vapidHeader(keys, subscription.endpoint),
            'Content-Encoding': 'aes128gcm',
            'Content-Type': 'application/octet-stream',
            TTL: '86400',
            Urgency: 'normal',
        },
        body: await encryptPush(subscription, JSON.stringify(message)),
    });
    if (response.status === 404 || response.status === 410) {
        await env.ANALYTICS.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(subscription.endpoint).run();
    }
    return response.status;
}

async function pushToAll(env, kind, message) {
    await ensurePushTables(env.ANALYTICS);
    const devices = (await env.ANALYTICS.prepare(`SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE ${kind === 'likes' ? 'likes' : 'comments'} = 1`).all()).results || [];
    if (!devices.length) return 0;
    const keys = await vapidKeys(env);
    await Promise.all(devices.map(device => sendPush(env, device, message, keys).catch(error => console.error('Push failed', error))));
    return devices.length;
}

// Project names, from the site's own list, so a notification can say where. Kept for an hour.
let projectNamesMemo = { value: null, at: 0 };
async function projectNames() {
    if (projectNamesMemo.value && Date.now() - projectNamesMemo.at < 3600000) return projectNamesMemo.value;
    const names = { landing: 'the intro' };
    try {
        const response = await fetch(PUSH_SUBJECT + 'videos.json', { cf: { cacheTtl: 3600 } });
        const data = await response.json();
        (function walk(value) {
            if (Array.isArray(value)) { value.forEach(walk); return; }
            if (!value || typeof value !== 'object') return;
            if (typeof value.id === 'string' && typeof value.title === 'string' && !names[value.id]) names[value.id] = value.title;
            Object.values(value).forEach(walk);
        })(data);
    } catch (_) { /* a notification without the project's name is still useful */ }
    projectNamesMemo = { value: names, at: Date.now() };
    return names;
}

const clip = (text, max) => text.length > max ? text.slice(0, max - 1).trimEnd() + '…' : text;

async function notifyComment(env, row) {
    if (!row) return;
    const db = env.ANALYTICS;
    await ensurePushTables(db);
    const wanted = await db.prepare('SELECT 1 FROM push_subscriptions WHERE comments = 1 LIMIT 1').first();
    if (!wanted) return;
    // Your own name for them first, then the one they signed with.
    const label = row.visitor_id ? await db.prepare('SELECT label FROM visitor_labels WHERE visitor_id = ?').bind(row.visitor_id).first().catch(() => null) : null;
    const who = label?.label || row.name || guestLabel(await guestNumberOf(db, row.visitor_id));
    const where = (await projectNames())[row.video_id];
    await pushToAll(env, 'comments', {
        title: where ? `${who} · ${where}` : `${who} commented`,
        body: clip(row.text, 160),
        url: './analytics.html#comments',
        tag: `comment-${row.id}`,
    });
}

// Likes since the last run, on reels (the visits' like events, the owner's local visits left out) and on comments.
async function notifyLikes(env, now = Date.now()) {
    const db = env.ANALYTICS;
    await ensurePushTables(db);
    const last = Number((await db.prepare("SELECT value FROM push_state WHERE key = 'likes_at'").first())?.value) || 0;
    await db.prepare("INSERT INTO push_state (key, value) VALUES ('likes_at', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(String(now)).run();
    if (!last) return null;
    const wanted = await db.prepare('SELECT 1 FROM push_subscriptions WHERE likes = 1 LIMIT 1').first();
    if (!wanted) return null;
    const reels = (await db.prepare(`
        SELECT json_extract(e.payload, '$.videoId') AS video_id, COUNT(*) AS n
        FROM events e JOIN sessions s ON s.id = e.session_id
        WHERE e.ts > ? AND e.ts <= ? AND e.action = 'like_toggle' AND json_extract(e.payload, '$.liked') = 1 AND NOT ${localSessionSql('s')}
        GROUP BY video_id ORDER BY n DESC
    `).bind(last, now).all()).results || [];
    const onComments = Number((await db.prepare('SELECT COUNT(*) AS n FROM comment_likes WHERE created_at > ? AND created_at <= ?').bind(last, now).first())?.n) || 0;
    const total = reels.reduce((n, r) => n + Number(r.n), 0) + onComments;
    if (!total) return null;
    const names = await projectNames();
    const parts = reels.slice(0, 3).map(r => `${names[r.video_id] || 'A reel'}: ${r.n}`);
    if (reels.length > 3) parts.push(`Other reels: ${reels.slice(3).reduce((n, r) => n + Number(r.n), 0)}`);
    if (onComments) parts.push(`Comments: ${onComments}`);
    const message = { title: `${total} new like${total === 1 ? '' : 's'}`, body: parts.join(' · '), url: './analytics.html#projects', tag: `likes-${now}` };
    await pushToAll(env, 'likes', message);
    return message;
}

async function handlePushStatus(url, env, headers) {
    await ensurePushTables(env.ANALYTICS);
    const keys = await vapidKeys(env);
    const endpoint = url.searchParams.get('endpoint');
    const device = endpoint ? await env.ANALYTICS.prepare('SELECT comments, likes FROM push_subscriptions WHERE endpoint = ?').bind(endpoint).first() : null;
    return json({ publicKey: keys.publicKey, device: device ? { comments: !!device.comments, likes: !!device.likes } : null }, 200, headers);
}

// { subscription: { endpoint, keys: { p256dh, auth } }, comments, likes }: switches this device on, or changes what it gets.
async function handlePushSubscribe(request, env, headers) {
    const body = await readJson(request);
    const sub = body && body.subscription, endpoint = sub && String(sub.endpoint || '');
    const p256dh = sub && sub.keys && String(sub.keys.p256dh || ''), auth = sub && sub.keys && String(sub.keys.auth || '');
    let host = '';
    try { host = new URL(endpoint).protocol === 'https:' ? new URL(endpoint).host : ''; } catch (_) { /* not an address */ }
    if (!host || endpoint.length > 1000 || !/^[A-Za-z0-9_-]{80,100}$/.test(p256dh) || !/^[A-Za-z0-9_-]{16,30}$/.test(auth)) {
        return json({ error: 'Invalid subscription' }, 400, headers);
    }
    const db = env.ANALYTICS;
    await ensurePushTables(db);
    const count = Number((await db.prepare('SELECT COUNT(*) AS n FROM push_subscriptions WHERE endpoint != ?').bind(endpoint).first())?.n) || 0;
    if (count >= PUSH_DEVICES_MAX) return json({ error: `At most ${PUSH_DEVICES_MAX} devices` }, 409, headers);
    const comments = body.comments !== false ? 1 : 0, likes = body.likes !== false ? 1 : 0;
    await db.prepare(`
        INSERT INTO push_subscriptions (endpoint, p256dh, auth, comments, likes, created_at) VALUES (?, ?, ?, ?, ?, ?)
        ON CONFLICT(endpoint) DO UPDATE SET p256dh = excluded.p256dh, auth = excluded.auth, comments = excluded.comments, likes = excluded.likes
    `).bind(endpoint, p256dh, auth, comments, likes, Date.now()).run();
    // Likes are counted from now on, not from before the first device.
    await db.prepare("INSERT OR IGNORE INTO push_state (key, value) VALUES ('likes_at', ?)").bind(String(Date.now())).run();
    return json({ device: { comments: !!comments, likes: !!likes } }, 200, headers);
}

async function handlePushUnsubscribe(request, env, headers) {
    const body = await readJson(request);
    await ensurePushTables(env.ANALYTICS);
    await env.ANALYTICS.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').bind(String(body?.endpoint || '')).run();
    return json({ device: null }, 200, headers);
}

// { endpoint }: a test notification to that one device. Answers with the push service's status.
async function handlePushTest(request, env, headers) {
    const body = await readJson(request);
    await ensurePushTables(env.ANALYTICS);
    const device = await env.ANALYTICS.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE endpoint = ?').bind(String(body?.endpoint || '')).first();
    if (!device) return json({ error: 'This device is not switched on' }, 404, headers);
    const status = await sendPush(env, device, { title: 'Notifications are on', body: 'New comments and likes on ReelsFolio will show up here.', url: './analytics.html', tag: 'test' }, await vapidKeys(env));
    return json({ status, ok: status >= 200 && status < 300 }, 200, headers);
}

// Every name given to a visitor: { labels: { visitorId: 'Recruiter at Stripe', ... } }.
async function handleLabelList(env, headers) {
    const result = await env.ANALYTICS.prepare('SELECT visitor_id, label FROM visitor_labels').all();
    const labels = {};
    for (const row of result.results || []) labels[row.visitor_id] = row.label;
    return json({ labels }, 200, headers);
}

// { visitorId, label }: names a visitor, or clears the name when label is empty. The id is the analytics visitor
// id (or, for a visit without one, the visit's own id).
async function handleLabelSet(request, env, headers) {
    const body = await readJson(request);
    const visitorId = String(body.visitorId || '');
    if (!sessionIdOk(visitorId)) return json({ error: 'Invalid visitor' }, 400, headers);
    const label = cleanText(String(body.label ?? '').replace(/\s+/g, ' '), 40);
    if (!label) {
        await env.ANALYTICS.prepare('DELETE FROM visitor_labels WHERE visitor_id = ?').bind(visitorId).run();
        return json({ visitorId, label: null }, 200, headers);
    }
    await env.ANALYTICS.prepare(`
        INSERT INTO visitor_labels (visitor_id, label, updated_at) VALUES (?, ?, ?)
        ON CONFLICT(visitor_id) DO UPDATE SET label = excluded.label, updated_at = excluded.updated_at
    `).bind(visitorId, label, Date.now()).run();
    return json({ visitorId, label }, 200, headers);
}

async function handleBlockList(env, headers) {
    await ensureCommentsTable(env);
    const result = await env.ANALYTICS.prepare(`
        SELECT b.id, b.label, b.created_at AS time,
            (SELECT COUNT(*) FROM comments c WHERE c.ip_hash != 'author'
                AND (c.ip_hash = b.ip_hash OR (b.visitor_id IS NOT NULL AND c.visitor_id = b.visitor_id))) AS comments,
            (SELECT MAX(c.created_at) FROM comments c WHERE c.ip_hash != 'author'
                AND (c.ip_hash = b.ip_hash OR (b.visitor_id IS NOT NULL AND c.visitor_id = b.visitor_id))) AS lastTime
        FROM comment_blocks b ORDER BY b.created_at DESC LIMIT 500
    `).all();
    return json({ blocks: result.results || [] }, 200, headers);
}

// Unblocking lets new comments through again. Comments hidden while blocked stay hidden until put back.
async function handleBlockRemove(request, env, headers) {
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    const id = Number(body && body.id);
    if (!Number.isInteger(id) || id <= 0) return json({ error: 'id is needed' }, 400, headers);
    await ensureCommentsTable(env);
    const row = await env.ANALYTICS.prepare('DELETE FROM comment_blocks WHERE id = ? RETURNING id').bind(id).first();
    if (!row) return json({ error: 'Not found' }, 404, headers);
    return json({ removed: id }, 200, headers);
}

async function handleCommentStatus(id, request, env, headers) {
    let body;
    try { body = await readJson(request); } catch (_) { body = null; }
    const status = body && body.status;
    if (status !== 'visible' && status !== 'hidden') return json({ error: 'status must be visible or hidden' }, 400, headers);
    await ensureCommentsTable(env);
    const row = await env.ANALYTICS.prepare('UPDATE comments SET status = ? WHERE id = ? RETURNING id, status')
        .bind(status, id).first();
    if (!row) return json({ error: 'Not found' }, 404, headers);
    commentsMemo = { value: null, at: 0 };
    return json(row, 200, headers);
}

function json(data, status, headers) {
    return new Response(JSON.stringify(data), { status, headers });
}

function cachedHeaders(headers) {
    return { ...headers, 'Cache-Control': 'public, max-age=30' };
}

async function ensureLikesTable(env) {
    if (!env.ANALYTICS) throw new Error('D1 binding ANALYTICS is missing');
    await env.ANALYTICS.prepare(`
        CREATE TABLE IF NOT EXISTS likes (
            video_id TEXT PRIMARY KEY,
            count INTEGER NOT NULL DEFAULT 0
        )
    `).run();
    await importLikesFromKv(env);
}

async function kvSnapshot(env) {
    if (!env.LIKES) return {};
    try {
        const raw = await env.LIKES.get(LIKES_DOC);
        if (raw) {
            const parsed = JSON.parse(raw);
            if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) return parsed;
        }
        const listed = await env.LIKES.list({ limit: 1000 });
        const likes = {};
        for (const key of listed.keys || []) {
            if (key.name === LIKES_DOC) continue;
            likes[key.name] = parseInt(await env.LIKES.get(key.name), 10) || 0;
        }
        return likes;
    } catch {
        return {};
    }
}

async function importLikesFromKv(env) {
    if (kvImportDone) return;
    kvImportDone = true;
    const existing = await env.ANALYTICS.prepare('SELECT COUNT(*) AS n FROM likes').first();
    if (existing && Number(existing.n) > 0) return;

    const fromKv = await kvSnapshot(env);
    const rows = Object.entries(fromKv).filter(([id, count]) => LIKE_ID_RE.test(id) && Number(count) > 0);
    if (!rows.length) return;

    await env.ANALYTICS.batch(rows.map(([id, count]) => (
        env.ANALYTICS.prepare(`
            INSERT INTO likes (video_id, count) VALUES (?, ?)
            ON CONFLICT(video_id) DO UPDATE SET count = MAX(likes.count, excluded.count)
        `).bind(id, Math.max(0, Math.round(Number(count) || 0)))
    )));
}

async function loadLikeCounts(env) {
    await ensureLikesTable(env);
    const now = Date.now();
    if (likesMemo.value && now - likesMemo.at < 5000) return { ...likesMemo.value };

    const result = await env.ANALYTICS.prepare('SELECT video_id, count FROM likes').all();
    const likes = {};
    for (const row of result.results || []) {
        likes[row.video_id] = Number(row.count) || 0;
    }
    likesMemo = { value: likes, at: now };
    return { ...likes };
}

async function incrementLike(env, videoId, increment) {
    await ensureLikesTable(env);
    const delta = Math.trunc(Number(increment));
    if (!Number.isFinite(delta) || delta === 0) {
        const row = await env.ANALYTICS.prepare('SELECT count FROM likes WHERE video_id = ?').bind(videoId).first();
        return Number(row?.count) || 0;
    }

    await env.ANALYTICS.prepare(`
        INSERT INTO likes (video_id, count) VALUES (?, MAX(0, ?))
        ON CONFLICT(video_id) DO UPDATE SET count = MAX(0, likes.count + ?)
    `).bind(videoId, delta, delta).run();

    likesMemo = { value: null, at: 0 };
    const row = await env.ANALYTICS.prepare('SELECT count FROM likes WHERE video_id = ?').bind(videoId).first();
    return Number(row?.count) || 0;
}

async function readJson(request) {
    const text = await request.text();
    if (!text) return {};
    return JSON.parse(text);
}

function authorize(request, url, env) {
    const expected = env.ANALYTICS_TOKEN;
    if (!expected) {
        return json({ error: 'ANALYTICS_TOKEN secret is not set' }, 503, {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
        });
    }

    const header = request.headers.get('Authorization') || '';
    const bearer = header.startsWith('Bearer ') ? header.slice(7) : '';
    const alt = request.headers.get('X-Analytics-Token') || '';
    const query = url.searchParams.get('token') || '';
    const given = bearer || alt || query;

    if (!given || given !== expected) {
        return json({ error: 'Unauthorized' }, 401, {
            ...CORS_HEADERS,
            'Content-Type': 'application/json',
        });
    }
    return null;
}

// Once per database per worker instance: these statements cost a round trip each, and the events route runs this.
const schemaReady = new WeakSet();
async function ensureSchema(db) {
    if (schemaReady.has(db)) return;
    await db.batch([
        db.prepare(`
            CREATE TABLE IF NOT EXISTS sessions (
                id TEXT PRIMARY KEY,
                started_at INTEGER NOT NULL,
                ended_at INTEGER,
                referrer TEXT,
                landing_path TEXT,
                device TEXT,
                os TEXT,
                browser TEXT,
                viewport TEXT,
                connection TEXT,
                language TEXT,
                timezone TEXT,
                reduced_motion INTEGER,
                ttfb_ms INTEGER,
                fcp_ms INTEGER,
                load_ms INTEGER,
                visitor_id TEXT
            )
        `),
        db.prepare(`
            CREATE TABLE IF NOT EXISTS events (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                session_id TEXT NOT NULL,
                ts INTEGER NOT NULL,
                action TEXT NOT NULL,
                payload TEXT
            )
        `),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id)'),
        // One index for the reports' "this action, since then" (each index costs a row written per event).
        db.prepare('CREATE INDEX IF NOT EXISTS idx_events_action_ts ON events(action, ts)'),
        db.prepare('DROP INDEX IF EXISTS idx_events_action'),
        db.prepare('DROP INDEX IF EXISTS idx_events_ts'),
        db.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_started ON sessions(started_at)'),
        db.prepare(`
            CREATE TABLE IF NOT EXISTS likes (
                video_id TEXT PRIMARY KEY,
                count INTEGER NOT NULL DEFAULT 0
            )
        `),
        // Names the site's owner gives visitors in the dashboard, to tell them apart. Only the dashboard sees them.
        db.prepare(`
            CREATE TABLE IF NOT EXISTS visitor_labels (
                visitor_id TEXT PRIMARY KEY,
                label TEXT NOT NULL,
                updated_at INTEGER NOT NULL
            )
        `),
        db.prepare(VISITORS_TABLE),
    ]);

    try {
        await db.prepare('ALTER TABLE sessions ADD COLUMN visitor_id TEXT').run();
    } catch (_) {
        /* column already exists */
    }
    // Where a visit came from, as Cloudflare places the visitor's address: country (two letters), region and city.
    // Only these names are kept, never the address itself.
    // ready_ms and video_ms: how long the page took to show itself and the first video to be able to play.
    for (const column of ['country TEXT', 'region TEXT', 'city TEXT', 'hardware TEXT', 'ready_ms INTEGER', 'video_ms INTEGER']) {
        try { await db.prepare(`ALTER TABLE sessions ADD COLUMN ${column}`).run(); } catch (_) { /* already there */ }
    }
    await db.prepare('CREATE INDEX IF NOT EXISTS idx_sessions_visitor ON sessions(visitor_id)').run();
    schemaReady.add(db);
}

function parseUserAgent(ua) {
    const value = ua || '';
    const device = /iPad|Tablet/i.test(value)
        ? 'tablet'
        : /Mobi|iPhone|Android/i.test(value)
            ? 'phone'
            : 'desktop';

    let os = 'unknown';
    if (/iPhone|iPad|iOS/i.test(value)) os = 'iOS';
    else if (/Android/i.test(value)) os = 'Android';
    else if (/CrOS/i.test(value)) os = 'ChromeOS';
    else if (/Mac OS X|Macintosh/i.test(value)) os = 'macOS';
    else if (/Windows/i.test(value)) os = 'Windows';
    else if (/Linux/i.test(value)) os = 'Linux';

    let browser = 'unknown';
    if (/Edg\//i.test(value)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(value)) browser = 'Opera';
    else if (/Firefox\//i.test(value)) browser = 'Firefox';
    else if (/Chrome\//i.test(value) && !/Edg\//i.test(value)) browser = 'Chrome';
    else if (/Safari\//i.test(value) && !/Chrome|Chromium/i.test(value)) browser = 'Safari';

    return { device, os, browser };
}

// The visitor's place as Cloudflare reports it. 'XX' means unknown and 'T1' means Tor, so neither is a country.
function placeOf(request) {
    const cf = request.cf || {};
    const country = /^[A-Z]{2}$/.test(String(cf.country || '')) && !['XX', 'T1'].includes(cf.country) ? cf.country : null;
    return { country, region: cleanText(cf.region, 80) || null, city: cleanText(cf.city, 80) || null };
}
function cleanText(value, max = 180) {
    if (typeof value !== 'string') return '';
    return value.replace(/[\u0000-\u001F\u007F]/g, '').trim().slice(0, max);
}

// The visitor's machine, as the page reports it: graphics card, processor cores, memory (GB), screen, pixel density,
// refresh rate and, from Chrome on Android, the phone's model. Kept as JSON in sessions.hardware; anything a browser
// leaves out, or that is not what it should be, is dropped.
function cleanHardware(value) {
    if (!value || typeof value !== 'object') return '';
    const within = (n, min, max) => typeof n === 'number' && Number.isFinite(n) && n >= min && n <= max;
    const out = {};
    const gpu = cleanText(value.gpu, 120); if (gpu) out.gpu = gpu;
    if (within(value.cores, 1, 512)) out.cores = Math.round(value.cores);
    if (within(value.memory, 0.25, 1024)) out.memory = value.memory;
    if (typeof value.screen === 'string' && /^\d{2,5}x\d{2,5}$/.test(value.screen)) out.screen = value.screen;
    if (within(value.dpr, 0.25, 10)) out.dpr = Math.round(value.dpr * 100) / 100;
    if (within(value.hz, 20, 500)) out.hz = Math.round(value.hz);
    const model = cleanText(value.model, 40); if (model) out.model = model;
    return Object.keys(out).length ? JSON.stringify(out) : '';
}

// A time in milliseconds, up to ten minutes; nothing when it was not sent (null is not zero).
const cleanMs = value => value == null || value === '' ? null : cleanInt(value, 0, 600000);

function cleanInt(value, min, max) {
    const n = Number(value);
    if (!Number.isFinite(n)) return null;
    const rounded = Math.round(n);
    if (rounded < min || rounded > max) return null;
    return rounded;
}

function sessionIdOk(id) {
    return typeof id === 'string' && id.length >= 8 && id.length <= 80 && /^[A-Za-z0-9._:-]+$/.test(id);
}

function buildPayload(body) {
    const payload = {};
    for (const key of PAYLOAD_KEYS) {
        if (!(key in body)) continue;
        const value = body[key];
        if (typeof value === 'string') payload[key] = cleanText(value, 240);
        else if (typeof value === 'boolean') payload[key] = value;
        else if (typeof value === 'number' && Number.isFinite(value)) {
            payload[key] = key === 'seconds' ? Math.max(0, Math.min(3600, Math.round(value)))
                : key === 'waitMs' ? Math.max(0, Math.min(600000, Math.round(value))) : value;
        }
    }
    return payload;
}

async function handleEvent(request, env, headers) {
    if (!env.ANALYTICS) {
        return json({ ok: false }, 204, headers);
    }

    const body = await readJson(request);
    const sessionId = body.sessionId;
    const action = typeof body.action === 'string' ? body.action : '';
    const ts = cleanInt(body.ts, 0, Date.now() + 60000) || Date.now();

    if (!sessionIdOk(sessionId) || !ALLOWED_ACTIONS.has(action)) {
        return json({ error: 'Invalid event' }, 400, headers);
    }

    await ensureSchema(env.ANALYTICS);

    const parsed = parseUserAgent(request.headers.get('User-Agent'));
    const sessionMeta = body.session && typeof body.session === 'object' ? body.session : {};
    const payload = buildPayload(body);
    const visitorId = sessionIdOk(body.visitorId) ? body.visitorId : '';
    const place = placeOf(request);
    const existing = await env.ANALYTICS
        .prepare('SELECT id FROM sessions WHERE id = ?')
        .bind(sessionId)
        .first();

    const statements = [];

    if (!existing) {
        statements.push(env.ANALYTICS.prepare(`
            INSERT INTO sessions (
                id, started_at, ended_at, referrer, landing_path, device, os, browser,
                viewport, connection, language, timezone, reduced_motion, ttfb_ms, fcp_ms, load_ms, visitor_id,
                country, region, city, hardware, ready_ms, video_ms
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
        `).bind(
            sessionId,
            ts,
            ts,
            cleanText(sessionMeta.referrer, 400),
            cleanText(sessionMeta.landingPath, 400) || '/',
            parsed.device,
            parsed.os,
            parsed.browser,
            cleanText(sessionMeta.viewport, 24),
            cleanText(sessionMeta.connection, 24),
            cleanText(sessionMeta.language, 24),
            cleanText(sessionMeta.timezone, 64),
            sessionMeta.reducedMotion ? 1 : 0,
            cleanInt(sessionMeta.ttfbMs, 0, 120000),
            cleanInt(sessionMeta.fcpMs, 0, 120000),
            cleanInt(sessionMeta.loadMs, 0, 180000),
            visitorId || null,
            place.country, place.region, place.city,
            cleanHardware(sessionMeta.hardware) || null,
            cleanMs(sessionMeta.readyMs), cleanMs(sessionMeta.videoMs)
        ));
        // A visitor's first visit gives them the next guest number; later visits change nothing.
        if (visitorId && !isLocalUrl(sessionMeta.landingPath) && !isLocalUrl(sessionMeta.referrer)) {
            // Before the first number is given, the visitors from before the numbering began take theirs, in order.
            if (!(await env.ANALYTICS.prepare('SELECT 1 FROM visitors LIMIT 1').first())) await numberVisitors(env.ANALYTICS);
            // (Not INSERT OR IGNORE: a refused row would still use up a number.)
            statements.push(env.ANALYTICS.prepare('INSERT INTO visitors (visitor_id, first_seen) SELECT ?1, ?2 WHERE NOT EXISTS (SELECT 1 FROM visitors WHERE visitor_id = ?1)').bind(visitorId, ts));
        }
    } else {
        if (action === 'session_start') {
            statements.push(env.ANALYTICS.prepare(`
                UPDATE sessions SET
                    ended_at = ?,
                    referrer = COALESCE(NULLIF(?, ''), referrer),
                    landing_path = COALESCE(NULLIF(?, ''), landing_path),
                    viewport = COALESCE(NULLIF(?, ''), viewport),
                    connection = COALESCE(NULLIF(?, ''), connection),
                    language = COALESCE(NULLIF(?, ''), language),
                    timezone = COALESCE(NULLIF(?, ''), timezone),
                    reduced_motion = ?,
                    ttfb_ms = COALESCE(?, ttfb_ms),
                    fcp_ms = COALESCE(?, fcp_ms),
                    load_ms = COALESCE(?, load_ms),
                    visitor_id = COALESCE(NULLIF(visitor_id, ''), ?),
                    country = COALESCE(country, ?), region = COALESCE(region, ?), city = COALESCE(city, ?),
                    hardware = COALESCE(NULLIF(?, ''), hardware),
                    ready_ms = COALESCE(ready_ms, ?), video_ms = COALESCE(video_ms, ?)
                WHERE id = ?
            `).bind(
                ts,
                cleanText(sessionMeta.referrer, 400),
                cleanText(sessionMeta.landingPath, 400),
                cleanText(sessionMeta.viewport, 24),
                cleanText(sessionMeta.connection, 24),
                cleanText(sessionMeta.language, 24),
                cleanText(sessionMeta.timezone, 64),
                sessionMeta.reducedMotion ? 1 : 0,
                cleanInt(sessionMeta.ttfbMs, 0, 120000),
                cleanInt(sessionMeta.fcpMs, 0, 120000),
                cleanInt(sessionMeta.loadMs, 0, 180000),
                visitorId || null,
                place.country, place.region, place.city,
                cleanHardware(sessionMeta.hardware),
                cleanMs(sessionMeta.readyMs), cleanMs(sessionMeta.videoMs),
                sessionId
            ));
        } else {
            // Only when the visit has moved on ten seconds or more, or gains its visitor id or place: actions come
            // in bursts, and a row written for each would spend the free plan's daily writes. A visit's end is so
            // kept to within ten seconds.
            statements.push(env.ANALYTICS.prepare(`
                UPDATE sessions SET
                    ended_at = MAX(COALESCE(ended_at, 0), ?),
                    visitor_id = COALESCE(NULLIF(visitor_id, ''), ?),
                    country = COALESCE(country, ?), region = COALESCE(region, ?), city = COALESCE(city, ?)
                WHERE id = ? AND (
                    COALESCE(ended_at, 0) <= ? - 10000
                    OR (COALESCE(visitor_id, '') = '' AND ? IS NOT NULL)
                    OR (country IS NULL AND ? IS NOT NULL)
                )
            `).bind(ts, visitorId || null, place.country, place.region, place.city, sessionId, ts, visitorId || null, place.country));
        }
    }

    if (!(existing && action === 'session_start')) {
        statements.push(env.ANALYTICS.prepare(
            'INSERT INTO events (session_id, ts, action, payload) VALUES (?, ?, ?, ?)'
        ).bind(sessionId, ts, action, JSON.stringify(payload)));
    }

    await env.ANALYTICS.batch(statements);
    return json({ ok: true }, 200, headers);
}

function timezoneOffset(url) {
    const value = Number(url.searchParams.get('tz'));
    return Number.isFinite(value) ? Math.max(-840, Math.min(840, Math.trunc(value))) : 0;
}

function sinceFromRange(range, tzOffset = 0) {
    const now = Date.now();
    if (range === 'today') {
        const day = 24 * 60 * 60 * 1000;
        const offsetMs = tzOffset * 60 * 1000;
        return Math.floor((now - offsetMs) / day) * day + offsetMs;
    }
    if (range === '30d') return now - 30 * 24 * 60 * 60 * 1000;
    if (range === 'all') return 0;
    return now - 7 * 24 * 60 * 60 * 1000;
}

function periodBounds(range, tzOffset = 0) {
    const now = Date.now();
    const since = sinceFromRange(range, tzOffset);
    const span = since === 0 ? 30 * 24 * 60 * 60 * 1000 : now - since;
    const prevUntil = since === 0 ? now - span : since;
    const prevSince = prevUntil - span;
    return { now, since, prevSince, prevUntil };
}

function changePct(current, previous) {
    if (!previous) return null;
    return Math.round(((current - previous) / previous) * 100);
}

function hostOf(value) {
    if (!value) return '';
    try { return new URL(value, 'https://reelsfolio.local').hostname.replace(/^www\./, '').toLowerCase(); }
    catch { return String(value).toLowerCase(); }
}

function campaignFromPath(path) {
    if (!path || !String(path).includes('?')) return '';
    try {
        const query = new URLSearchParams(String(path).split('?')[1]);
        return (query.get('utm_source') || query.get('src') || query.get('from') || '').trim();
    } catch {
        return '';
    }
}

function arrivalBucket(referrer, landingPath) {
    const campaign = campaignFromPath(landingPath).toLowerCase();
    if (campaign.includes('linkedin')) return 'LinkedIn';
    if (campaign.includes('twitter') || campaign === 'x') return 'Twitter';
    if (campaign) return campaign;
    const referrerHost = hostOf(referrer);
    if (referrerHost.includes('linkedin')) return 'LinkedIn';
    if (referrerHost.includes('twitter') || referrerHost === 'x.com' || referrerHost === 't.co') return 'Twitter';
    if (referrerHost === 'localhost' || referrerHost === '127.0.0.1') return 'Local';
    if (referrerHost) return referrerHost;
    const landHost = hostOf(landingPath);
    if (landHost === 'localhost' || landHost === '127.0.0.1') return 'Local';
    return 'Direct';
}


// Match URL authorities, not arbitrary occurrences of "localhost" in a URL.
// No schema change: historical sessions can be filtered from their saved URLs.
function localSessionSql(alias = '') {
    const prefix = alias ? alias + '.' : '';
    return '(' + ['landing_path','referrer'].map(column => {
        const value = "LOWER(COALESCE(" + prefix + column + ", ''))";
        return ['http://','https://'].flatMap(scheme => ['localhost','127.0.0.1','[::1]'].map(host => {
            const root = scheme + host;
            return "(SUBSTR(" + value + ", 1, " + root.length + ") = '" + root + "' AND SUBSTR(" + value + ", " + (root.length + 1) + ", 1) IN ('', '/', ':', '?', '#'))";
        })).join(' OR ');
    }).join(' OR ') + ')';
}
function analyticsPrepare(env, sql, excludeLocal) {
    if (!excludeLocal) return env.ANALYTICS.prepare(sql);
    const scoped = sql.replace(/FROM sessions\b/g,'FROM report_sessions').replace(/FROM events\b/g,'FROM report_events');
    return env.ANALYTICS.prepare(`WITH report_sessions AS (
        SELECT * FROM sessions WHERE NOT ${localSessionSql()}
    ), report_events AS (
        SELECT e.* FROM events e WHERE NOT EXISTS (
            SELECT 1 FROM sessions local WHERE local.id = e.session_id AND ${localSessionSql('local')}
        )
    ) ${scoped}`);
}

async function handleOverview(url, env, headers) {
    await ensureCommentsTable(env);
    const excludeLocal = url.searchParams.get('excludeLocal') === '1';
    const prepare = sql => analyticsPrepare(env,sql,excludeLocal);
    const range = url.searchParams.get('range') || '7d';
    const tzOffset = timezoneOffset(url);
    const tzModifier = `${-tzOffset} minutes`;
    const { since, prevSince, prevUntil } = periodBounds(range, tzOffset);
    const visitorKey = "COALESCE(NULLIF(visitor_id, ''), id)";

    const [
        visits,
        people,
        prevPeople,
        clips,
        watch,
        prevWatch,
        outbound,
        prevOutbound,
        avgSession,
        prevAvg,
        daily,
        referrers,
        load,
        localVisits,
        newLikes,
        cases,
        funnel,
        commented,
        prevLikes,
        places,
        graphics,
    ] = await env.ANALYTICS.batch([
        prepare('SELECT COUNT(*) AS n FROM sessions WHERE started_at >= ?').bind(since),
        prepare(`
            SELECT COUNT(*) AS n FROM (
                SELECT ${visitorKey} AS vid FROM sessions WHERE started_at >= ? GROUP BY vid
            )
        `).bind(since),
        prepare(`
            SELECT COUNT(*) AS n FROM (
                SELECT ${visitorKey} AS vid FROM sessions
                WHERE started_at >= ? AND started_at < ? GROUP BY vid
            )
        `).bind(prevSince, prevUntil),
        prepare(`
            SELECT json_extract(payload, '$.videoId') AS videoId, COUNT(*) AS n
            FROM events
            WHERE action = 'video_view' AND ts >= ? AND json_extract(payload, '$.videoId') IS NOT NULL
            GROUP BY videoId
            ORDER BY n DESC
            LIMIT 8
        `).bind(since),
        prepare(`
            SELECT json_extract(payload, '$.videoId') AS videoId,
                   SUM(json_extract(payload, '$.seconds')) AS seconds
            FROM events
            WHERE action = 'video_heartbeat' AND ts >= ? AND json_extract(payload, '$.videoId') IS NOT NULL
            GROUP BY videoId
            ORDER BY seconds DESC
            LIMIT 8
        `).bind(since),
        prepare(`
            SELECT SUM(json_extract(payload, '$.seconds')) AS seconds
            FROM events
            WHERE action = 'video_heartbeat' AND ts >= ? AND ts < ?
        `).bind(prevSince, prevUntil),
        prepare(`
            SELECT json_extract(payload, '$.label') AS label, COUNT(*) AS n
            FROM events
            WHERE action = 'outbound_click' AND ts >= ?
            GROUP BY label
            ORDER BY n DESC
            LIMIT 8
        `).bind(since),
        prepare(`
            SELECT json_extract(payload, '$.label') AS label, COUNT(*) AS n
            FROM events
            WHERE action = 'outbound_click' AND ts >= ? AND ts < ?
            GROUP BY label
        `).bind(prevSince, prevUntil),
        prepare(`
            SELECT AVG(
                CASE WHEN ended_at > started_at THEN ended_at ELSE started_at END - started_at
            ) AS ms
            FROM sessions WHERE started_at >= ?
        `).bind(since),
        prepare(`
            SELECT AVG(
                CASE WHEN ended_at > started_at THEN ended_at ELSE started_at END - started_at
            ) AS ms
            FROM sessions WHERE started_at >= ? AND started_at < ?
        `).bind(prevSince, prevUntil),
        prepare(`
            SELECT strftime('%Y-%m-%d', started_at / 1000, 'unixepoch', ?) AS day,
                   COUNT(DISTINCT ${visitorKey}) AS n
            FROM sessions
            WHERE started_at >= ?
            GROUP BY day
            ORDER BY day
        `).bind(tzModifier, since),
        prepare(`
            SELECT referrer, landing_path, COUNT(*) AS n
            FROM sessions
            WHERE started_at >= ?
            GROUP BY referrer, landing_path
        `).bind(since),
        prepare(`
            SELECT AVG(load_ms) AS load
            FROM sessions
            WHERE started_at >= ? AND load_ms IS NOT NULL
        `).bind(since),
        env.ANALYTICS.prepare(`SELECT COUNT(*) AS n FROM sessions WHERE started_at >= ? AND ${localSessionSql()}`).bind(since),
        prepare(`
            SELECT json_extract(payload, '$.videoId') AS videoId, COUNT(*) AS n
            FROM events WHERE ts >= ? AND action = 'like_toggle'
                AND json_extract(payload, '$.liked') = 1
                AND json_extract(payload, '$.videoId') IS NOT NULL
            GROUP BY videoId
        `).bind(since),
        // Case studies opened from a reel: how often, by how many visits, how many of those went on past the
        // first chapter, and how long one stayed open on average.
        prepare(`
            SELECT json_extract(payload, '$.videoId') AS videoId,
                   MAX(CASE WHEN action = 'case_open' THEN json_extract(payload, '$.label') END) AS label,
                   SUM(CASE WHEN action = 'case_open' THEN 1 ELSE 0 END) AS opens,
                   COUNT(DISTINCT CASE WHEN action = 'case_open' THEN session_id END) AS visits,
                   COUNT(DISTINCT CASE WHEN action = 'case_chapter' THEN session_id END) AS readOn,
                   AVG(CASE WHEN action = 'case_close' THEN json_extract(payload, '$.seconds') END) AS seconds
            FROM events
            WHERE action IN ('case_open', 'case_chapter', 'case_close') AND ts >= ?
            GROUP BY videoId
            HAVING opens > 0
            ORDER BY opens DESC
            LIMIT 8
        `).bind(since),
        // How far visits got: watched a project (not just the intro), opened a case study, then reached out
        // (the resume or a contact link).
        prepare(`
            SELECT COUNT(DISTINCT CASE WHEN action IN ('video_view', 'video_heartbeat')
                                        AND json_extract(payload, '$.videoId') NOT IN ('landing', 'landing-video')
                                       THEN session_id END) AS watched,
                   COUNT(DISTINCT CASE WHEN action = 'case_open' THEN session_id END) AS read,
                   COUNT(DISTINCT CASE WHEN action = 'like_toggle' AND json_extract(payload, '$.liked') = 1
                                       THEN session_id END) AS liked,
                   COUNT(DISTINCT CASE WHEN action = 'outbound_click'
                                        AND LOWER(json_extract(payload, '$.label')) IN ('resume', 'linkedin', 'email', 'x')
                                       THEN session_id END) AS reached
            FROM events
            WHERE ts >= ?
        `).bind(since),
        // Visits that left a comment. Comments carry the visitor id, not the visit, so each comment belongs to
        // that visitor's latest visit begun before it, if the comment came within half an hour of the visit's
        // last recorded moment. Two tabs open at once still count once.
        prepare(`
            SELECT COUNT(DISTINCT visit) AS n FROM (
                SELECT (SELECT s.id FROM sessions s
                        WHERE s.visitor_id = c.visitor_id AND s.started_at <= c.created_at
                          AND c.created_at <= COALESCE(s.ended_at, s.started_at) + 1800000
                        ORDER BY s.started_at DESC, s.id LIMIT 1) AS visit
                FROM comments c
                WHERE c.created_at >= ? AND c.ip_hash != 'author' AND COALESCE(c.visitor_id, '') != ''
            ) WHERE visit IS NOT NULL
        `).bind(since),
        prepare(`
            SELECT COUNT(*) AS n FROM events
            WHERE ts >= ? AND ts < ? AND action = 'like_toggle' AND json_extract(payload, '$.liked') = 1
                AND json_extract(payload, '$.videoId') IS NOT NULL
        `).bind(prevSince, prevUntil),
        // Where visits came from. Visits from before places were kept carry only their time zone; the dashboard
        // reads a country from that.
        prepare(`
            SELECT country, CASE WHEN COALESCE(country, '') = '' THEN timezone END AS timezone, COUNT(*) AS visits
            FROM sessions WHERE started_at >= ?
            GROUP BY 1, 2 ORDER BY visits DESC LIMIT 200
        `).bind(since),
        // Their graphics cards, as reported, by how many visitors have each. The dashboard tidies the names.
        prepare(`
            SELECT json_extract(hardware, '$.gpu') AS gpu, COUNT(DISTINCT COALESCE(NULLIF(visitor_id, ''), id)) AS visitors
            FROM sessions WHERE started_at >= ? AND hardware IS NOT NULL
            GROUP BY 1 ORDER BY visitors DESC LIMIT 200
        `).bind(since),
    ]);
    // Today's chart is drawn by the hour, in the reader's own time zone: distinct visitors in each hour.
    const hourly = range === 'today' ? await prepare(`
            SELECT CAST(strftime('%H', started_at / 1000, 'unixepoch', ?) AS INTEGER) AS hour,
                   COUNT(DISTINCT ${visitorKey}) AS n
            FROM sessions
            WHERE started_at >= ?
            GROUP BY hour
            ORDER BY hour
        `).bind(tzModifier, since).all() : null;

    const watchRows = watch.results || [];
    const watchSeconds = watchRows.reduce((sum, row) => sum + (Number(row.seconds) || 0), 0);
    const prevWatchSeconds = Number(prevWatch.results[0]?.seconds) || 0;
    const outboundRows = outbound.results || [];
    const outboundTotal = outboundRows.reduce((sum, row) => sum + (Number(row.n) || 0), 0);
    const prevOutboundTotal = (prevOutbound.results || []).reduce((sum, row) => sum + (Number(row.n) || 0), 0);
    const linkedin = outboundRows.find((row) => String(row.label || '').toLowerCase() === 'linkedin')?.n || 0;
    const avgMs = Number(avgSession.results[0]?.ms) || 0;
    const prevAvgMs = Number(prevAvg.results[0]?.ms) || 0;
    const visitorCount = people.results[0]?.n || 0;
    const prevVisitorCount = prevPeople.results[0]?.n || 0;

    const sources = {};
    for (const row of referrers.results || []) {
        const bucket = arrivalBucket(row.referrer, row.landing_path);
        sources[bucket] = (sources[bucket] || 0) + (row.n || 0);
    }

    return json({
        range,
        localExcluded: excludeLocal,
        localVisitCount: localVisits.results[0]?.n || 0,
        visits: visits.results[0]?.n || 0,
        visitors: visitorCount,
        watchSeconds,
        avgSessionMs: Math.round(avgMs),
        linkedin,
        outboundTotal,
        deltas: {
            visitors: changePct(visitorCount, prevVisitorCount),
            watch: changePct(watchSeconds, prevWatchSeconds),
            avgSession: changePct(avgMs, prevAvgMs),
            outbound: changePct(outboundTotal, prevOutboundTotal),
            likes: changePct((newLikes.results || []).reduce((sum, row) => sum + (Number(row.n) || 0), 0), Number(prevLikes.results[0]?.n) || 0),
            linkedin: changePct(linkedin, (prevOutbound.results || []).find((row) => String(row.label || '').toLowerCase() === 'linkedin')?.n || 0),
        },
        daily: daily.results || [],
        ...(hourly ? { hourly: hourly.results || [] } : {}),
        clips: clips.results || [],
        newLikes: newLikes.results || [],
        watch: watchRows,
        sources: Object.entries(sources)
            .map(([label, n]) => ({ label, n }))
            .sort((a, b) => b.n - a.n),
        outbound: outboundRows,
        graphics: (graphics.results || []).filter(row => row.gpu).map(row => ({ gpu: row.gpu, visitors: Number(row.visitors) || 0 })),
        places: (places.results || []).map(row => ({ country: row.country || null, timezone: row.timezone || null, visits: Number(row.visits) || 0 })),
        funnel: {
            visits: visits.results[0]?.n || 0,
            watched: Number(funnel.results[0]?.watched) || 0,
            read: Number(funnel.results[0]?.read) || 0,
            liked: Number(funnel.results[0]?.liked) || 0,
            commented: Number(commented.results[0]?.n) || 0,
            reached: Number(funnel.results[0]?.reached) || 0,
        },
        cases: (cases.results || []).map((row) => ({
            videoId: row.videoId || '',
            label: row.label || '',
            opens: Number(row.opens) || 0,
            visits: Number(row.visits) || 0,
            readOn: Number(row.readOn) || 0,
            seconds: row.seconds === null || row.seconds === undefined ? null : Math.round(Number(row.seconds)),
        })),
        load: {
            load: load.results[0]?.load ? Math.round(load.results[0].load) : null,
        },
    }, 200, headers);
}

function visitorKeySql() {
    return "COALESCE(NULLIF(visitor_id, ''), id)";
}

async function handleVisitorList(url, env, headers) {
    const since = sinceFromRange(url.searchParams.get('range') || '7d', timezoneOffset(url));
    const limit = Math.min(50, Math.max(10, parseInt(url.searchParams.get('limit') || '25', 10) || 25));
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);
    const device = cleanText(url.searchParams.get('device') || '', 16);
    const q = cleanText(url.searchParams.get('q') || '', 40);
    const clip = cleanText(url.searchParams.get('clip') || '', 40);
    const key = visitorKeySql();

    let where = 'started_at >= ?';
    const binds = [since];

    if (['phone', 'desktop', 'tablet'].includes(device)) {
        where += ' AND device = ?';
        binds.push(device);
    }
    if (q) {
        const like = `%${q}%`;
        where += ' AND (device LIKE ? OR os LIKE ? OR browser LIKE ?)';
        binds.push(like, like, like);
    }
    if (clip) {
        where += ` AND ${key} IN (
            SELECT COALESCE(NULLIF(s2.visitor_id, ''), s2.id)
            FROM events e
            JOIN sessions s2 ON s2.id = e.session_id
            WHERE e.action IN ('video_view', 'video_heartbeat')
              AND json_extract(e.payload, '$.videoId') = ?
        )`;
        binds.push(clip);
    }

    const count = await env.ANALYTICS.prepare(`
        SELECT COUNT(*) AS n FROM (
            SELECT ${key} AS vid FROM sessions WHERE ${where} GROUP BY vid
        )
    `).bind(...binds).first();

    const rows = await env.ANALYTICS.prepare(`
        SELECT
            ${key} AS visitor_id,
            MAX(started_at) AS last_seen,
            MIN(started_at) AS first_seen,
            COUNT(*) AS visit_count,
            MAX(device) AS device,
            MAX(os) AS os,
            MAX(browser) AS browser
        FROM sessions
        WHERE ${where}
        GROUP BY ${key}
        ORDER BY last_seen DESC
        LIMIT ? OFFSET ?
    `).bind(...binds, limit, offset).all();

    return json({
        visitors: rows.results || [],
        total: count?.n || 0,
        limit,
        offset,
    }, 200, headers);
}

async function handleVisitorDetail(visitorId, url, env, headers) {
    if (!sessionIdOk(visitorId)) {
        return json({ error: 'Invalid visitor' }, 400, headers);
    }

    const since = sinceFromRange(url.searchParams.get('range') || '7d', timezoneOffset(url));
    const key = visitorKeySql();
    const sessions = await env.ANALYTICS.prepare(`
        SELECT
            s.id,
            s.started_at,
            s.ended_at,
            s.device,
            s.os,
            s.browser,
            s.viewport,
            s.referrer,
            s.ttfb_ms,
            s.fcp_ms,
            s.load_ms,
            s.visitor_id,
            s.hardware,
            (SELECT COUNT(*) FROM events e WHERE e.session_id = s.id) AS event_count,
            (
                SELECT e.action FROM events e
                WHERE e.session_id = s.id AND e.action != 'session_start'
                ORDER BY e.ts DESC
                LIMIT 1
            ) AS last_action,
            (
                SELECT e.payload FROM events e
                WHERE e.session_id = s.id AND e.action != 'session_start'
                ORDER BY e.ts DESC
                LIMIT 1
            ) AS last_payload
        FROM sessions s
        WHERE s.started_at >= ? AND ${key} = ?
        ORDER BY s.started_at DESC
        LIMIT 40
    `).bind(since, visitorId).all();

    const list = (sessions.results || []).map((row) => ({
        ...row,
        last_payload: safeParse(row.last_payload),
    }));

    if (!list.length) return json({ error: 'Not found' }, 404, headers);
    const names = await commentNames(env.ANALYTICS, [visitorId]);

    return json({
        visitor: {
            id: visitorId,
            name: names.get(visitorId) || null,
            device: list[0].device,
            os: list[0].os,
            browser: list[0].browser,
            first_seen: list[list.length - 1].started_at,
            last_seen: list[0].started_at,
            visit_count: list.length,
        },
        sessions: list,
    }, 200, headers);
}

async function handleSessionList(url, env, headers) {
    const since = sinceFromRange(url.searchParams.get('range') || '7d', timezoneOffset(url));
    const limit = Math.min(80, Math.max(10, parseInt(url.searchParams.get('limit') || '40', 10) || 40));
    const offset = Math.max(0, parseInt(url.searchParams.get('offset') || '0', 10) || 0);
    const device = cleanText(url.searchParams.get('device') || '', 16);

    const excludeLocal = url.searchParams.get('excludeLocal') === '1';
    let where = 's.started_at >= ?' + (excludeLocal ? ' AND NOT ' + localSessionSql('s') : '');
    const binds = [since];
    if (['phone', 'desktop', 'tablet'].includes(device)) {
        where += ' AND s.device = ?';
        binds.push(device);
    }

    const count = await env.ANALYTICS.prepare(
        `SELECT COUNT(*) AS n FROM sessions s WHERE ${where}`
    ).bind(...binds).first();

    const rows = await env.ANALYTICS.prepare(`
        SELECT
            s.id,
            s.started_at,
            s.ended_at,
            s.device,
            s.os,
            s.browser,
            s.viewport,
            s.referrer,
            s.landing_path,
            s.visitor_id,
            s.hardware,
            s.timezone,
            s.country,
            s.region,
            s.city,
            s.ttfb_ms,
            s.fcp_ms,
            s.load_ms,
            (SELECT COUNT(*) FROM events e WHERE e.session_id = s.id) AS event_count,
            (
                SELECT e.action FROM events e
                WHERE e.session_id = s.id AND e.action != 'session_start'
                ORDER BY e.ts DESC
                LIMIT 1
            ) AS last_action,
            (
                SELECT e.payload FROM events e
                WHERE e.session_id = s.id AND e.action != 'session_start'
                ORDER BY e.ts DESC
                LIMIT 1
            ) AS last_payload
        FROM sessions s
        WHERE ${where}
        ORDER BY s.started_at DESC
        LIMIT ? OFFSET ?
    `).bind(...binds, limit, offset).all();

    const sessions = await decorateGuests(env.ANALYTICS, (rows.results || []).map((row) => ({
        ...row,
        last_payload: safeParse(row.last_payload),
    })), excludeLocal);

    return json({
        localExcluded: excludeLocal,
        sessions: await attachPaths(env.ANALYTICS, sessions),
        total: count?.n || 0,
        limit,
        offset,
    }, 200, headers);
}

async function attachPaths(db, sessions) {
    if (!sessions.length) return sessions;
    const ids = sessions.map((session) => session.id);
    const placeholders = ids.map(() => '?').join(',');
    const rows = await db.prepare(`
        SELECT session_id, json_extract(payload, '$.videoId') AS videoId, MIN(ts) AS first_ts
        FROM events
        WHERE session_id IN (${placeholders})
          AND action IN ('video_view', 'video_heartbeat')
          AND json_extract(payload, '$.videoId') IS NOT NULL
        GROUP BY session_id, videoId
        ORDER BY session_id, first_ts
    `).bind(...ids).all();

    const reactions = await db.prepare(`
        SELECT session_id, videoId, liked, ts, id AS eventId FROM (
            SELECT session_id, json_extract(payload, '$.videoId') AS videoId,
                json_extract(payload, '$.liked') AS liked, ts, id,
                ROW_NUMBER() OVER (PARTITION BY session_id, json_extract(payload, '$.videoId') ORDER BY ts DESC, id DESC) AS rank
            FROM events WHERE session_id IN (${placeholders}) AND action = 'like_toggle'
                AND json_extract(payload, '$.videoId') IS NOT NULL
        ) WHERE rank = 1
    `).bind(...ids).all();
    const reactionsBySession = new Map();
    for (const row of reactions.results || []) {
        if (!reactionsBySession.has(row.session_id)) reactionsBySession.set(row.session_id, []);
        reactionsBySession.get(row.session_id).push({videoId:row.videoId,liked:row.liked===1,ts:row.ts,eventId:row.eventId});
    }

    const byId = new Map();
    for (const row of rows.results || []) {
        if (!byId.has(row.session_id)) byId.set(row.session_id, []);
        byId.get(row.session_id).push(row.videoId);
    }

    return sessions.map((session) => ({
        ...session,
        path: byId.get(session.id) || [],
        reactions: reactionsBySession.get(session.id) || [],
    }));
}

// The name a visitor last signed a visible comment with, by analytics visitor id. Comments carry the same id the
// visits do, so the dashboard can call a commenter by the name they gave instead of "Guest 12".
async function commentNames(db, vids) {
    const names = new Map();
    const ids = vids.filter(Boolean);
    if (!ids.length) return names;
    try {
        const rows = await db.prepare(`
            SELECT visitor_id, name FROM (
                SELECT visitor_id, name,
                    ROW_NUMBER() OVER (PARTITION BY visitor_id ORDER BY created_at DESC, id DESC) AS rank
                FROM comments
                WHERE visitor_id IN (${ids.map(() => '?').join(',')}) AND name IS NOT NULL AND name != '' AND status = 'visible'
            ) WHERE rank = 1
        `).bind(...ids).all();
        for (const row of rows.results || []) names.set(row.visitor_id, row.name);
    } catch (_) {
        // No comments table yet: nobody has commented.
    }
    return names;
}

function visitorKeyOf(row) {
    return row.visitor_id || row.id;
}

function rangesOverlap(a, b) {
    return a.started_at < (b.ended_at || b.started_at)
        && b.started_at < (a.ended_at || a.started_at);
}

async function decorateGuests(db, sessions, excludeLocal = false) {
    if (!sessions.length) return sessions;

    const vids = [...new Set(sessions.map(visitorKeyOf))];
    const placeholders = vids.map(() => '?').join(',');
    // Their number by order of arrival, the same one their comments carry. Visits on this machine have none.
    const readNumbers = async () => new Map(((await db.prepare(`SELECT visitor_id, number FROM visitors WHERE visitor_id IN (${placeholders})`)
        .bind(...vids).all()).results || []).map(row => [row.visitor_id, row.number]));
    let guestByVid = await readNumbers();
    if (sessions.some(s => !guestByVid.has(visitorKeyOf(s)) && !isLocalUrl(s.landing_path) && !isLocalUrl(s.referrer))) {
        await numberVisitors(db);
        guestByVid = await readNumbers();
    }
    const family = await db.prepare(`
        SELECT id, started_at, ended_at, COALESCE(NULLIF(visitor_id, ''), id) AS vid
        FROM sessions
        WHERE COALESCE(NULLIF(visitor_id, ''), id) IN (${placeholders})
          ${excludeLocal ? 'AND NOT ' + localSessionSql() : ''}
        ORDER BY started_at ASC
    `).bind(...vids).all();

    const names = await commentNames(db, vids);
    const byVid = new Map();
    for (const row of family.results || []) {
        if (!byVid.has(row.vid)) byVid.set(row.vid, []);
        byVid.get(row.vid).push(row);
    }

    return sessions.map((session) => {
        const vid = visitorKeyOf(session);
        const kin = byVid.get(vid) || [session];
        const visitNumber = Math.max(1, kin.findIndex((row) => row.id === session.id) + 1);
        return {
            ...session,
            guest_number: guestByVid.get(vid) || null,
            is_local: isLocalUrl(session.landing_path) || isLocalUrl(session.referrer),
            hardware: typeof session.hardware === 'string' ? safeParse(session.hardware) : session.hardware || null,
            guest_name: names.get(vid) || null,
            visit_number: visitNumber,
            visit_count: kin.length,
            is_tab: kin.some((other) => other.id !== session.id && rangesOverlap(session, other)),
        };
    });
}

async function handleSessionDetail(sessionId, env, headers, excludeLocal = false) {
    if (!sessionIdOk(sessionId)) {
        return json({ error: 'Invalid session' }, 400, headers);
    }

    const session = await env.ANALYTICS.prepare(
        'SELECT * FROM sessions WHERE id = ?' + (excludeLocal ? ' AND NOT ' + localSessionSql() : '')
    ).bind(sessionId).first();

    if (!session) return json({ error: 'Not found' }, 404, headers);

    const events = await env.ANALYTICS.prepare(`
        SELECT id, ts, action, payload
        FROM events
        WHERE session_id = ?
        ORDER BY ts ASC
        LIMIT 401
    `).bind(sessionId).all();

    const [decorated] = await decorateGuests(env.ANALYTICS, [session], excludeLocal);

    return json({
        session: decorated || session,
        eventsTruncated: (events.results || []).length > 400,
        events: (events.results || []).slice(0,400).map((event) => ({
            ...event,
            payload: safeParse(event.payload),
        })),
    }, 200, headers);
}

function safeParse(value) {
    if (!value || typeof value !== 'string') return {};
    try {
        const parsed = JSON.parse(value);
        return parsed && typeof parsed === 'object' ? parsed : {};
    } catch {
        return {};
    }
}
