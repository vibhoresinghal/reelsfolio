'use strict';

// On this machine only, localStorage 'reelfolio.worker' can point at a worker running locally.
const WORKER = (['localhost','127.0.0.1','[::1]','::1'].includes(location.hostname) && (()=>{try{return localStorage.getItem('reelfolio.worker');}catch(_){return null;}})())
    || 'https://reelsfolio-likes.vibhoresinghal.workers.dev';
const TOKEN_KEY = 'rf_analytics_token';
const PAGE = 20;
// Shared 24px icons keep navigation, actions and activity visually consistent.
const ICONS = {
    "chip": "<rect x=\"7\" y=\"7\" width=\"10\" height=\"10\" rx=\"1.5\"/><path d=\"M10 3v4M14 3v4M10 17v4M14 17v4M3 10h4M3 14h4M17 10h4M17 14h4\"/>",
    "restore": "<path d=\"M3 12a9 9 0 1 0 3-6.7L3 8\"/><path d=\"M3 3v5h5\"/>",
    "block": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"m5.6 5.6 12.8 12.8\"/>",
    "trash": "<path d=\"M4 7h16M10 11v6m4-6v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3\"/>",
    "comment": "<path d=\"M21 12a8 8 0 0 1-11.6 7.1L4 20l1-4.6A8 8 0 1 1 21 12Z\"/>",
    "eye-off": "<path d=\"M3 3l18 18M10.6 5.1A10 10 0 0 1 12 5c5 0 9 4.5 10 7a13 13 0 0 1-2.6 3.6M6.6 6.6A13 13 0 0 0 2 12c1 2.5 5 7 10 7a9.7 9.7 0 0 0 4.4-1M9.9 9.9a3 3 0 0 0 4.2 4.2\"/>",
    "mail": "<rect x=\"3\" y=\"5\" width=\"18\" height=\"14\" rx=\"2\"/><path d=\"m3 6 9 7 9-7\"/>",
    "document": "<path d=\"M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8Zm0 0v6h6M8 13h8m-8 4h5\"/>",
    "link-unknown": "<path d=\"m4 4 16 16M10 7l2-2a5 5 0 0 1 7 7l-2 2M7 10l-2 2a5 5 0 0 0 7 7l2-2\"/>",
    "browser": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"M3 9h18M7 6.5h.01m3 0h.01\"/>",

    "arrow-right": "<path d=\"M5 12h14m-6-6 6 6-6 6\"/>",
    "arrow-left": "<path d=\"M19 12H5m6-6-6 6 6 6\"/>",
    "arrow-up-right": "<path d=\"M7 17 17 7M7 7h10v10\"/>",
    "arrow-up": "<path d=\"M12 19V5m-6 6 6-6 6 6\"/>",
    "arrow-down": "<path d=\"M12 5v14m-6-6 6 6 6-6\"/>",
    "chevron-right": "<path d=\"m9 5 7 7-7 7\"/>",
    "close": "<path d=\"m6 6 12 12M6 18 18 6\"/>",
    "overview": "<rect x=\"3\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"3\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"3\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/><rect x=\"14\" y=\"14\" width=\"7\" height=\"7\" rx=\"1.5\"/>",
    "projects": "<rect x=\"3\" y=\"4\" width=\"18\" height=\"16\" rx=\"3\"/><path d=\"m10 8 6 4-6 4Z\"/>",
    "visitors": "<path d=\"M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2m20 0v-2a4 4 0 0 0-3-3.87M16 3.13a4 4 0 0 1 0 7.75\"/><circle cx=\"9\" cy=\"7\" r=\"4\"/>",
    "traffic": "<path d=\"M12 21V3m-5 5 5-5 5 5M5 21v-4a7 7 0 0 1 7-7m7 11v-4a7 7 0 0 0-7-7\"/>",
    "refresh": "<path d=\"M3 11a9 9 0 0 1 15.5-6L21 8M21 3v5h-5M21 13A9 9 0 0 1 5.5 19L3 16m0 5v-5h5\"/>",
    "lock": "<rect x=\"5\" y=\"10\" width=\"14\" height=\"11\" rx=\"2\"/><path d=\"M8 10V6a4 4 0 0 1 8 0v4\"/>",
    "search": "<circle cx=\"10.5\" cy=\"10.5\" r=\"7.5\"/><path d=\"m16 16 5 5\"/>",
    "desktop": "<rect x=\"3\" y=\"3\" width=\"18\" height=\"13\" rx=\"2\"/><path d=\"M12 16v5m-4 0h8\"/>",
    "phone": "<rect x=\"6\" y=\"2\" width=\"12\" height=\"20\" rx=\"3\"/><path d=\"M11 18h2\"/>",
    "globe": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M3 12h18M12 3a19 19 0 0 1 0 18 19 19 0 0 1 0-18\"/>",
    "eye": "<path d=\"M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z\"/><circle cx=\"12\" cy=\"12\" r=\"3\"/>",
    "timer": "<circle cx=\"12\" cy=\"13\" r=\"8\"/><path d=\"M12 9v4l2.5 1.5M10 2h4\"/>",
    "pointer": "<path d=\"M9 9l11 4-5 2-2 5Z\"/><path d=\"M5 3v2M3 5h2M9 3.5 8 5M3.5 9 5 8\"/>",
    "repeat": "<path d=\"m17 2 4 4-4 4\"/><path d=\"M3 11v-1a4 4 0 0 1 4-4h14\"/><path d=\"m7 22-4-4 4-4\"/><path d=\"M21 13v1a4 4 0 0 1-4 4H3\"/>",
    "clock": "<circle cx=\"12\" cy=\"12\" r=\"9\"/><path d=\"M12 7v5l3 2\"/>",
    "play": "<path d=\"m8 4 12 8-12 8Z\"/>",
    "pencil": "<path d=\"M4 20h4L19 9a2.8 2.8 0 0 0-4-4L4 16Z\"/><path d=\"m13.5 6.5 4 4\"/>",
    "check": "<path d=\"m5 12.5 4.5 4.5L19 7\"/>",
    "heart": "<path d=\"M20.8 4.6a5.5 5.5 0 0 0-7.8 0l-1 1-1-1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.6a5.5 5.5 0 0 0 0-7.8Z\"/>",
    "enter": "<path d=\"M15 3h4a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2h-4M3 12h12m-5-5 5 5-5 5\"/>"
};
const icon = name => '<svg class="ui-icon" viewBox="0 0 24 24" aria-hidden="true">' + (ICONS[name] || ICONS['arrow-right']) + '</svg>';

const $ = id => document.getElementById(id);
const number = value => new Intl.NumberFormat().format(Number(value) || 0);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const present = value => value !== null && value !== undefined && value !== '' && Number.isFinite(Number(value));
const metricNumber = value => present(value) ? number(value) : '&mdash;';
const CLIPS = { landing: 'Introduction', 'landing-video': 'Introduction', t1v1: 'Acquisition on PayZapp', t1v2: 'Growth & Retention on PayZapp', t1v3: 'Unicorn Design System', t1v4: 'Neo', t2v1: 'HueRex', t3v1: 'Veronica', t4v1: 'A Weekend in Sakleshpur', t4v2: 'Delhi in a lapse', t4v3: 'Ladakh 2018' };
const CATEGORIES = { landing: 'Introduction', zeta: 'Zeta', personal: 'Personal projects', films: 'Films', life: 'Life' };
const clipName = id => CLIPS[id] || id || 'Unknown project';
let token = '';
try {
    const saved = localStorage.getItem(TOKEN_KEY);
    token = saved || sessionStorage.getItem(TOKEN_KEY) || '';
    if (token) $('remember').checked = !!saved;
} catch (_) {}
// Two periods: today, and everything since tracking began (the default). Older links asking for 7 or 30 days open all time.
let range = 'all', overview = null, sessions = [], totalVisits = 0, totalLikes = null;
let sessionsLoading = false, sessionsError = '';
let boardController, detailController, selectedId = '', lastUpdated = 0;
let chartDays = [], returnFocus = null, previousDaily = null;
let loadedRange = 'all', excludeLocal = true, loadedExcludeLocal = true;
let guestVisible = PAGE, selectedSessionId = '';
let currentView = 'overview', projectFilter = '', sourceFilter = '', placeFilter = '', drawerKeys = [];
const viewMeta = {
    overview: ['Overview', 'The story behind your portfolio.'],
    projects: ['Projects', 'Understand which work earns attention, and how much.'],
    visits: ['Visitors', 'Go beyond the numbers. Explore each visitor’s journey.'],
    traffic: ['Sources', 'See what brings people in and where they go next.'],
    comments: ['Comments', 'What visitors wrote beside each reel.']
};

// Browser artwork is bundled locally; unknown names never create asset URLs.
function browserInfo(browser) {
    const value = String(browser || '').trim();
    const match = [
        ['edge','Edge',/^(?:microsoft\s+)?(?:edge|edg)(?:\b|\/)/i],
        ['opera','Opera',/^(?:opera|opr)(?:\b|\/)/i],
        ['firefox','Firefox',/^(?:mozilla\s+)?(?:firefox|fxios)(?:\b|\/)/i],
        ['chrome','Chrome',/^(?:google\s+)?(?:chrome|crios)(?:\b|\/)/i],
        ['safari','Safari',/^(?:mobile\s+)?safari(?:\b|\/)/i]
    ].find(([, , pattern]) => pattern.test(value));
    return match ? {key:match[0],name:match[1]} : {key:'unknown',name:!value || /^(other|unknown)$/i.test(value) ? 'Browser not reported' : value};
}
const OS_MARKS = {
    macos: '<rect x="2" y="2" width="20" height="20" rx="4" fill="#c8e2ed"/><path d="M6 2h6v7l-2 4h3v9H6a4 4 0 0 1-4-4V6a4 4 0 0 1 4-4Z" fill="#72b3df"/><path d="M12 3v6l-2 4h3v8M7 8v2m10-2v2M6 15c3 3 9 3 12 0" fill="none" stroke="#23465c" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/>',
    windows: '<path d="M3 3h8v8H3zm10 0h8v8h-8zM3 13h8v8H3zm10 0h8v8h-8z"/>',
    apple: '<path d="M16.6 1.3c.1 1.4-.5 2.8-1.3 3.7-.9 1-2.2 1.6-3.5 1.5-.2-1.4.5-2.7 1.3-3.6.9-1 2.4-1.6 3.5-1.6ZM20.9 17.2c-.5 1.2-.8 1.7-1.4 2.7-.9 1.3-2.1 2.9-3.6 2.9-1.3 0-1.7-.9-3.5-.9-1.7 0-2.2.9-3.5.9-1.5.1-2.7-1.5-3.6-2.8C2.8 16.4 2.3 11.2 4 8.5c1.2-1.9 3.1-3 5-2.8 1.4.1 2.5 1 3.4 1 .9 0 2.3-1.2 4-1 1.5.1 2.9.8 3.8 2-3.3 1.8-2.8 6.5.7 8.1v1.4Z"/>',
    android: '<path fill-rule="evenodd" d="M5 9a7 7 0 0 1 14 0H5Zm2.5-3a1 1 0 1 0 2 0 1 1 0 0 0-2 0Zm7 0a1 1 0 1 0 2 0 1 1 0 0 0-2 0Z"/><path d="M7.5 4 6 1.5M16.5 4 18 1.5" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/><rect x="5" y="10" width="14" height="9" rx="1.5"/><rect x="1" y="10" width="3" height="8" rx="1.5"/><rect x="20" y="10" width="3" height="8" rx="1.5"/><rect x="7" y="17" width="3" height="6" rx="1.5"/><rect x="14" y="17" width="3" height="6" rx="1.5"/>'
};
function osInfo(os) {
    const value = String(os || '').trim();
    if (/^windows(?:\b|$)/i.test(value)) return {key:'windows',name:'Windows',mark:'windows'};
    if (/^(?:ios|ipados|iphone|ipad)(?:\b|$)/i.test(value)) return {key:'ios',name:'iOS',mark:'apple'};
    if (/^(?:macos|mac os(?: x)?|macintosh|os x)(?:\b|$)/i.test(value)) return {key:'macos',name:'macOS',mark:'macos'};
    if (/^android(?:\b|$)/i.test(value)) return {key:'android',name:'Android',mark:'android'};
    return null;
}
function platformIcon(os) {
    const info = osInfo(os);
    return info ? '<svg class="platform-icon platform-' + info.key + '" viewBox="0 0 24 24" aria-hidden="true">' + OS_MARKS[info.mark] + '</svg>' : '';
}
function browserBadge(browser, os) {
    const info = browserInfo(browser), platform = osInfo(os);
    const label = info.name + (platform ? ' on ' + platform.name : '');
    const browserMark = info.key === 'unknown' ? icon('browser') : '<img src="assets/analytics/browsers/' + info.key + '.png" width="24" height="24" alt="" decoding="async">';
    return '<span class="browser-badge" role="img" aria-label="' + esc(label) + '" title="' + esc(label) + '">' + (platform ? platformIcon(os) + '<span class="browser-corner" aria-hidden="true">' + browserMark + '</span>' : browserMark) + '</span>';
}
const BRAND_MARKS = {
    // The letters alone in LinkedIn's blue, on the same tile as every other source (lighter blue in dark mode).
    linkedin: '<path class="brand-linkedin" transform="translate(12 12) scale(1.38) translate(-12.6 -11.85)" d="M6 10h3v8H6zm1.5-4.3a1.6 1.6 0 1 0 0 3.2 1.6 1.6 0 0 0 0-3.2M11 10h2.8v1.1c.5-.8 1.3-1.3 2.5-1.3 2.4 0 3.2 1.5 3.2 3.7V18h-3v-4c0-1.1-.2-1.8-1.3-1.8-1.1 0-1.3.8-1.3 1.8v4H11z"/>',
    // Figma's five shapes in its own colours, sized to sit like LinkedIn's letters.
    figma: '<g transform="translate(12 12.5) scale(0.96) translate(-12 -12.5)"><path fill="#f24e1e" d="M8.5 2H12v7H8.5a3.5 3.5 0 0 1 0-7"/><path fill="#ff7262" d="M12 2h3.5a3.5 3.5 0 0 1 0 7H12"/><path fill="#a259ff" d="M8.5 9H12v7H8.5a3.5 3.5 0 0 1 0-7"/><circle cx="15.5" cy="12.5" r="3.5" fill="#1abcfe"/><path fill="#0acf83" d="M8.5 16H12v3.5A3.5 3.5 0 1 1 8.5 16"/></g>',
    // X's mark in ink (its brand colour is black), the same size.
    x: '<path class="brand-x" transform="translate(12 12) scale(0.8) translate(-12 -12)" d="M18.9 2H22l-6.8 7.8L23.2 22h-6.3L12 14.6 5.5 22H2.3l8.2-9.4L.8 2h6.4l5.5 7.3L18.9 2Zm-1.1 18h1.7L6.3 3.9H4.5Z"/>'
};
const SOCIAL_SOURCES = [
    ['LinkedIn','linkedin',['linkedin.com','lnkd.in']],
    ['X','x',['x.com','twitter.com','t.co']],
    ['Instagram','instagram',['instagram.com']],
    ['Facebook','facebook',['facebook.com','fb.com','fb.me']],
    ['WhatsApp','whatsapp',['whatsapp.com','wa.me']],
    ['YouTube','youtube',['youtube.com','youtu.be']],
    ['Reddit','reddit',['reddit.com','redd.it']],
    ['Telegram','telegram',['telegram.org','t.me']],
    ['TikTok','tiktok',['tiktok.com']],
    ['Threads','threads',['threads.net','threads.com']],
    ['Pinterest','pinterest',['pinterest.com','pin.it']],
    ['Email','mail',['mail.google.com','outlook.live.com','outlook.office.com','outlook.office365.com','mail.yahoo.com']],
    ['Figma Community','figma',['figma.com']]
];
function socialSource(value) {
    const raw=String(value||'').trim().toLowerCase();
    let host=raw;
    try { host=new URL(raw.includes('://')?raw:'https://'+raw).hostname.toLowerCase().replace(/\.$/,''); } catch { return null; }
    return SOCIAL_SOURCES.find(([name,key,domains])=>raw===name.toLowerCase() || raw===key || (key==='x'&&raw==='twitter') || domains.some(domain=>host===domain||host.endsWith('.'+domain))) || null;
}
function groupedSources(rows) {
    const totals=new Map();
    for(const row of rows) {const label=trafficLabel(row.label);totals.set(label,(totals.get(label)||0)+(Number(row.n)||0));}
    return [...totals].map(([label,n])=>({label,n})).sort((a,b)=>b.n-a.n);
}
Object.assign(BRAND_MARKS,{
    instagram:'<g fill="none" stroke="currentColor" stroke-width="2"><rect x="3" y="3" width="18" height="18" rx="5"/><circle cx="12" cy="12" r="4"/></g><circle cx="17.5" cy="6.5" r="1" fill="currentColor"/>',
    facebook:'<path fill="currentColor" d="M14 22v-9h3l.5-4H14V7c0-1 .3-2 2-2h2V1h-3c-4 0-5 2.5-5 6v2H7v4h3v9z"/>',
    whatsapp:'<g fill="none" stroke="currentColor" stroke-width="1.8"><path d="M4 17a9 9 0 1 1 4 3L2 22z"/><path d="M8 7c-3 3 3 9 6 9l2-2-3-2-1 1-2-2 1-1z"/></g>',
    youtube:'<rect x="2" y="5" width="20" height="14" rx="4" fill="currentColor"/><path d="m10 9 6 3-6 3z" fill="#17191a"/>',
    telegram:'<path fill="currentColor" d="m2 10 19-7-4 19-6-5-3 3 1-6 9-8-11 7z"/>',
    reddit:'<g fill="none" stroke="currentColor" stroke-width="1.5"><ellipse cx="12" cy="15" rx="9" ry="6"/><path d="m12 9 2-6 5 1M8 17q4 3 8 0"/><circle cx="20" cy="4" r="2"/></g><circle cx="8" cy="13" r="1.5" fill="currentColor"/><circle cx="16" cy="13" r="1.5" fill="currentColor"/>',
    tiktok:'<path fill="currentColor" d="M14 2h4c0 3 2 5 5 5v4a10 10 0 0 1-5-2v7a7 7 0 1 1-7-7v4a3 3 0 1 0 3 3z"/>',
    threads:'<g fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20 7C18-1 3 0 3 12s17 13 18 3c1-7-14-8-14-1 0 6 13 3 9-6-1-3-6-3-8-1"/></g>',
    pinterest:'<path fill="none" stroke="currentColor" stroke-width="2.5" d="m9 22 4-16M11 15c12 7 14-17 0-13C-1 5 4 15 6 15"/>'
});
function channelKind(label) {
    const value = String(label || '').trim().toLowerCase();
    if (value === 'source not shared' || /^(direct(?:\s*\/\s*unknown)?|unknown(?: source)?|)$/.test(value)) return 'unknown';
    const social=socialSource(value);
    if(social)return social[1];
    if (/figma/.test(value)) return 'figma';
    if (['x','twitter','x.com','t.co','twitter.com'].includes(value)) return 'x';
    if (['email','mail','mailto'].includes(value)) return 'mail';
    if (/^(?:resume|résumé|cv)$|\.pdf(?:$|\?)/.test(value)) return 'document';
    if (['local','localhost','127.0.0.1'].includes(value)) return 'local';
    return 'website';
}
function channelIcon(label) {
    const kind = channelKind(label);
    const mark = BRAND_MARKS[kind];
    return '<span class="channel-icon channel-' + kind + '" aria-hidden="true">' + (mark ? '<svg class="brand-icon" viewBox="0 0 24 24">' + mark + '</svg>' : icon(({unknown:'link-unknown',mail:'mail',document:'document',local:'desktop',website:'globe'})[kind])) + '</span>';
}

const canonicalClip = id => id === 'landing-video' ? 'landing' : id;
const projectCategory = id => id === 'landing' ? 'Introduction' : id.startsWith('t1') ? 'Zeta' : id.startsWith('t2') ? 'Personal projects' : id.startsWith('t3') ? 'Life' : id.startsWith('t4') ? 'Films' : 'Portfolio';
// A visitor who signed a comment goes by that name (their latest, from any of their visits); others by number.
const commenterName = group => (group.visits || [group.latest]).map(s => s.guest_name).find(Boolean);
// Names you give visitors in the dashboard (visitor id → name), kept by the worker. Yours beats theirs.
let labels = {};
// Unnamed visitors go by their number in order of arrival. Visits made on this machine (localhost) have none and read "Local".
const localGuest = group => (group.visits || [group.latest]).some(s => s.is_local);
const autoName = group => commenterName(group) || (group.latest.guest_number ? 'Guest ' + number(group.latest.guest_number) : localGuest(group) ? 'Local' : 'Guest');
const guestName = group => labels[group.key] || autoName(group);
const returningGuest = group => group.visits.some(s => Number(s.visit_number) > 1 && !s.is_tab);

function watchLabel(value) {
    if (!present(value)) return '\u2014';
    const n = Math.max(0, Math.round(Number(value)));
    if (n < 60) return `${n}s`;
    if (n < 3600) return `${Math.floor(n / 60)}m ${n % 60}s`;
    return `${Math.floor(n / 3600)}h ${Math.floor(n % 3600 / 60)}m`;
}
const milliseconds = value => present(value) ? `${(Number(value) / 1000).toFixed(2)}s` : '\u2014';
const stamp = value => value ? new Date(value).toLocaleString('en-US', {month:'short', day:'numeric', hour:'numeric', minute:'2-digit', hour12:true}) : 'Time unavailable';
const SOURCE_HELP = 'No referring site was shared. This can happen with a typed address, bookmark, private message, or browser privacy settings.';
const trafficLabel = label => /^(source not shared|direct(?:\s*\/\s*unknown)?|unknown(?: source)?|)$/i.test(String(label || '').trim()) ? 'Direct' : (socialSource(label)?.[0] || String(label));
const dateKey = date => `${date.getFullYear()}-${String(date.getMonth()+1).padStart(2,'0')}-${String(date.getDate()).padStart(2,'0')}`;
const shortDate = date => date.toLocaleDateString(undefined, {month:'short', day:'numeric'});
function sourceLabel(referrer, path) {
    const hostOf = value => { try { return new URL(value).hostname.replace(/^www\./,''); } catch (_) { return ''; } };
    let campaign = '';
    try { const params = new URL(path || location.href, location.href).searchParams; campaign = (params.get('utm_source') || params.get('src') || params.get('from') || '').toLowerCase(); } catch (_) {}
    if (campaign.includes('linkedin')) return 'LinkedIn';
    if (campaign.includes('twitter') || campaign === 'x') return 'X';
    if (campaign) return socialSource(campaign)?.[0] || campaign;
    const host = hostOf(referrer);
    const social=socialSource(host);
    if (social) return social[0];
    if (['localhost','127.0.0.1'].includes(host)) return 'Local';
    if (host) return host;
    return ['localhost','127.0.0.1'].includes(hostOf(path)) ? 'Local' : 'Direct';
}
function visitStatus(s) {
    if (s.is_tab) return '<span class="badge tab">Another tab</span>';
    if (Number(s.visit_number) > 1) return '<span class="badge returning">Returning</span>';
    return '<span class="badge">New visit</span>';
}
function sessionDuration(s) { return watchLabel(Math.max(0, ((s.ended_at || s.started_at) - s.started_at) / 1000)); }
const PREVIOUS_PERIOD = {today:'yesterday', '7d':'the 7 days before', '30d':'the 30 days before'};
const PREVIOUS_SPAN = {'7d':7, '30d':30};
function comparedWith() { return PREVIOUS_PERIOD[range] || ''; }
function delta(value) {
    if (range === 'all' || !present(value)) return '';
    const n = Number(value);
    return `<span title="Compared with ${esc(comparedWith())}" class="delta ${n > 0 ? 'up' : n < 0 ? 'down' : ''}">${n > 0 ? icon('arrow-up') : n < 0 ? icon('arrow-down') : ''} ${Math.abs(n).toLocaleString(undefined,{maximumFractionDigits:1})}%<span class="delta-context"> vs ${esc(comparedWith())}</span></span>`;
}
function relativeUpdate(time) {
    const minutes = Math.floor((Date.now() - time) / 60000);
    if (minutes < 1) return 'Updated just now';
    if (minutes < 60) return `Updated ${minutes} min ago`;
    return `Updated ${new Date(time).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'})}`;
}
const PERIOD_PHRASE = {today:'today', '7d':'in the last 7 days', '30d':'in the last 30 days', all:'since tracking began'};
function overviewStory(o, sources, projects) {
    const people = Number(o.visitors) || 0, period = PERIOD_PHRASE[range] || 'in this period';
    if (!people) return `No one has visited ${period} yet.`;
    let text = `<strong class="story-number">${number(people)} ${people === 1 ? 'person' : 'people'}</strong> visited ${period}`;
    const change = Number(o.deltas?.visitors);
    if (range !== 'all' && present(o.deltas?.visitors) && Number.isFinite(change) && change !== 0) {
        text += `, <span class="${change < 0 ? 'down' : 'up'}">${Math.abs(change).toLocaleString(undefined,{maximumFractionDigits:0})}% ${change < 0 ? 'fewer' : 'more'}</span> than ${esc(comparedWith())}`;
    }
    text += '.';
    const source = sources[0], project = projects[0];
    if (source) {
        const label = trafficLabel(source.label);
        text += label === 'Direct' ? ` Most came <button class="story-link" data-source="Direct">directly</button>` : ` Most came from <button class="story-link" data-source="${esc(label)}">${esc(label)}</button>`;
        text += project ? ` and watched <button class="story-link" data-project="${esc(project.id)}">${esc(clipName(project.id))}</button> the longest.` : '.';
    } else if (project) {
        text += ` They watched <button class="story-link" data-project="${esc(project.id)}">${esc(clipName(project.id))}</button> the longest.`;
    }
    return text;
}
// Shared two-line row: name and count on top; the bar and its share in a
// fixed column below, so every bar ends at the same point.
// One visitor row, shared by the Overview's latest visitors and the Visitors tab.
// Comments a visitor left, newest first (the author's own are never a visitor's).
function commentsBy(visitorId) { return visitorId ? (comments || []).filter(c => !c.author && c.visitorId === visitorId) : []; }
function commentBadge(visitorId) {
    const n = commentsBy(visitorId).length;
    return n ? `<span class="visitor-comments" title="${n === 1 ? 'Left a comment' : `Left ${n} comments`}">${icon('comment')}${number(n)}<span class="sr-only"> ${n === 1 ? 'comment' : 'comments'}</span></span>` : '';
}
function visitorRow(group, visits) {
        const s=visits[0] || group.latest, count=group.visits.length;
        const visitPlace=countryOf(s) ? s : guestPlace(group.visits) || {}, place=placeLabel(visitPlace);
        const source=sourceLabel(s.referrer,s.landing_path), device=[s.os||s.device,s.browser].filter(Boolean).join(' / ')||'Device not reported';
        return `<button class="visit-card visit-line" data-session="${esc(group.key)}" aria-haspopup="dialog">${browserBadge(s.browser,s.os)}<span class="visit-line-main"><span class="visit-top"><span class="visit-line-title"><strong>${esc(guestName(group))}</strong>${place ? `<span class="visit-place-short" title="${esc(place)}">${esc(visitPlace.city || countryName(countryOf(visitPlace)))}</span>` : ''}<span class="visit-meta">${place ? `<span class="visit-place" title="${esc(place)}${visitPlace.country ? '' : ' (from the time zone)'}">${esc(place)}</span> · ` : ''}${esc(source)} · ${esc(device)}</span>${activeGuestBadge(group)}</span><time class="visit-when numeric" title="${esc(stamp(s.started_at))}">${esc(shortWhen(s.started_at))}</time></span><span class="visit-bottom"><span class="visit-line-watched"><span class="visit-line-text">${esc(watchedList(visits))}</span>${visitorLikes(visits)}${commentBadge(group.key)}</span>${count>1?`<span class="visit-count numeric" title="${number(count)} visits">${icon('repeat')}${number(count)}<span class="sr-only"> visits</span></span>`:''}</span></span><span class="arrow">${icon('chevron-right')}</span></button>`;
}
// Compact time for list rows: the time today, the weekday this week, else the date.
function shortWhen(ts) {
    const d=new Date(Number(ts)), now=new Date(), days=(new Date(now).setHours(0,0,0,0)-new Date(d).setHours(0,0,0,0))/864e5;
    if(days<=0)return d.toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit'});
    if(days===1)return 'Yesterday';
    if(days<7)return d.toLocaleDateString('en-US',{weekday:'short'});
    return d.toLocaleDateString('en-US',{month:'short',day:'numeric',...(d.getFullYear()!==now.getFullYear()?{year:'numeric'}:{})});
}
function shareRow({tag='div', attrs='', mark, label, count, unit, unitIcon, share, drill=false}) {
    const pct = Math.max(0,Math.min(100,share||0));
    return `<${tag} class="bar-row share-row${drill?'':' is-static'}" ${attrs}><span class="source-row-icon">${mark}</span><span class="share-main"><span class="share-top"><span class="share-name">${esc(label)}</span><span class="share-count numeric" title="${esc(count+' '+unit)}">${icon(unitIcon)}${count}<span class="sr-only"> ${esc(unit)}</span></span></span><span class="share-bottom"><span class="bar-track"><span class="bar-fill" style="--share:${pct}%"></span></span><span class="share-pct numeric">${Math.round(pct)}%</span></span></span>${drill?`<span class="source-drill">${icon('chevron-right')}</span>`:'<span aria-hidden="true"></span>'}</${tag}>`;
}
function sourceRows(sources, limit = Infinity) {
    const total = sources.reduce((sum,r)=>sum+(Number(r.n)||0),0);
    return sources.slice(0, limit).map(r=>{const label=trafficLabel(r.label);return shareRow({tag:'button',attrs:`data-source="${esc(label)}" aria-label="View visitors from ${esc(label)}"`,mark:channelIcon(label),label,count:number(r.n),unit:Number(r.n)===1?'visit':'visits',unitIcon:'enter',share:total?r.n/total*100:0,drill:true});}).join('');
}
function watchedList(visits) {
    const ids = [...new Set(visits.flatMap(visit=>visit.path||[]).map(canonicalClip))];
    if (!ids.length) return 'Didn\u2019t open a project';
    const names = ids.slice(0,2).map(id => PROJECT_SHORT[id] || clipName(id));
    return 'Watched ' + names.join(', ') + (ids.length > 2 ? ` +${ids.length - 2}` : '');
}
function syncTrafficScope() {
    $('excludeLocal').setAttribute('aria-checked',String(excludeLocal));

}
function setPeriod() {
    syncTrafficScope();
    const labels = {today:'Today', '7d':'Last 7 days', '30d':'Last 30 days', all:'All recorded time'};
    const end = new Date(), start = new Date(end);
    if (range === 'today') start.setHours(0,0,0,0);
    else start.setDate(start.getDate() - (range === '30d' ? 30 : 7));
    $('periodContext').textContent = range === 'all' ? '' : range === 'today' ? shortDate(end) : `${shortDate(start)} – ${shortDate(end)}`;
    for (const button of $('ranges').children) button.setAttribute('aria-pressed', String(button.dataset.range === range));
}
async function api(path, signal) {
    const response = await fetch(WORKER + path, {headers:{Authorization:`Bearer ${token}`}, signal});
    const data = await response.json().catch(() => ({}));
    if (!response.ok) {
        const error = new Error(response.status === 401 || response.status === 403 ? 'Please unlock the dashboard again.' : data.error || `Request failed (${response.status}).`);
        error.auth = response.status === 401 || response.status === 403;
        throw error;
    }
    return data;
}
function reportError(error) {
    if (error.name === 'AbortError') return;
    if (error.auth) { lockRoom(); $('gateError').textContent = error.message; return; }
    $('errorMessage').textContent = navigator.onLine ? `Couldn't update the dashboard. ${error.message}` : 'You are offline. Your last loaded data is still here.';
    $('errorBanner').hidden = false;
    $('freshness').textContent = lastUpdated ? `Showing data from ${stamp(lastUpdated)}` : 'Data unavailable';
}
const PROJECT_ORDER = ['landing','t1v1','t1v2','t1v3','t1v4','t2v1','t4v1','t4v2','t4v3','t3v1'];
function projectsData() {
    const map = new Map();
    const get = id => { const key = id === 'landing-video' ? 'landing' : id; if (!map.has(key)) map.set(key,{id:key, views:null, seconds:null, average:null, likes:0}); return map.get(key); };
    for (const row of overview?.clips || []) { const p = get(row.videoId); p.views = (p.views || 0) + (Number(row.n) || 0); }
    for (const row of overview?.watch || []) { const p = get(row.videoId); p.seconds = (p.seconds || 0) + (Number(row.seconds) || 0); }
    if (range === 'all') {
        for (const project of map.values()) project.likes = totalLikes === null ? null : Number(totalLikes[project.id]) || 0;
    } else if (Array.isArray(overview?.newLikes)) {
        for (const row of overview.newLikes) get(row.videoId).likes += Number(row.n) || 0;
    } else {
        for (const project of map.values()) project.likes = null;
    }
    if (comments) for (const c of siteComments()) if (c.videoId) get(canonicalClip(c.videoId));
    return [...map.values()].map(p => ({...p, average:p.views > 0 && present(p.seconds) ? p.seconds / p.views : null, comments: comments ? siteComments(periodStart(), Infinity, p.id).length : null}));
}
// How far visits got, as steps: each bar is its share of all visits in the period.
function funnelSteps(funnel) {
    const visits = Number(funnel?.visits) || 0;
    return [
        {label:'Visited', icon:'enter', n:visits},
        {label:'Watched a project', icon:'play', n:Number(funnel?.watched) || 0},
        {label:'Liked a project', icon:'heart', n:Number(funnel?.liked) || 0},
        {label:'Left a comment', icon:'comment', n:Number(funnel?.commented) || 0},
        {label:'Opened a case study', icon:'document', n:Number(funnel?.read) || 0},
        {label:'Clicked resume or contact', icon:'pointer', n:Number(funnel?.reached) || 0}
    ].map(step => ({...step, share: visits ? Math.min(100, step.n / visits * 100) : 0}));
}
// Visits by country: Cloudflare's country where it was kept, else the one the time zone names. The rest are unknown.
function placeRows(places) {
    const byCountry = new Map(); let unknown = 0;
    for (const row of places || []) {
        const code = row.country || TZ_COUNTRY[row.timezone] || '', n = Number(row.visits) || 0;
        if (code) byCountry.set(code, (byCountry.get(code) || 0) + n); else unknown += n;
    }
    const rows = [...byCountry].map(([code, n]) => ({code, name: countryName(code), n})).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    return {rows, unknown, total: rows.reduce((sum, r) => sum + r.n, 0) + unknown};
}
function renderPlaces(places) {
    const card = $('placesCard'); if (!card) return;
    const {rows, unknown, total} = placeRows(places);
    card.hidden = !Array.isArray(places);
    const shown = rows.slice(0, 8), more = rows.slice(8).reduce((sum, r) => sum + r.n, 0);
    const row = r => shareRow({tag:'button', attrs:`data-place="${esc(r.name)}" aria-label="View visitors from ${esc(r.name)}"`, mark:`<span class="place-flag" aria-hidden="true">${flag(r.code)}</span>`, label:r.name, count:number(r.n), unit:r.n===1?'visit':'visits', unitIcon:'enter', share:total?r.n/total*100:0, drill:true});
    const rest = [[more, `${number(rows.length - 8)} more ${rows.length - 8 === 1 ? 'country' : 'countries'}`], [unknown, 'Unknown']].filter(([n]) => n)
        .map(([n, label]) => shareRow({mark:icon('globe'), label, count:number(n), unit:n===1?'visit':'visits', unitIcon:'enter', share:total?n/total*100:0}));
    $('places').innerHTML = total ? shown.map(row).join('') + rest.join('') : '<p class="empty">No visits in this period</p>';
}
// A graphics card's plain name from what the browser reports:
// "ANGLE (Apple, ANGLE Metal Renderer: Apple M1 Pro, Unspecified Version)" reads "Apple M1 Pro".
function gpuName(raw) {
    let name = String(raw || '').replace(/, or similar$/i, '').trim();
    const angle = name.match(/^ANGLE \((.*)\)$/);
    if (angle) { const parts = angle[1].split(', '); name = parts.length > 2 ? parts.slice(1, -1).join(', ') : parts[parts.length - 1]; }
    if (/swiftshader|llvmpipe|software/i.test(name)) return 'Software rendering';
    return name.replace(/^ANGLE Metal Renderer: /, '').replace(/\s*\(0x[0-9a-f]+\).*$/i, '').replace(/\s+(Direct3D|OpenGL|Vulkan|D3D).*$/i, '')
        .replace(/\/PCIe.*$/i, '').replace(/\((R|TM|C)\)/gi, '').replace(/\s+/g, ' ').trim();
}
const hardwareOf = s => { const h = s && s.hardware; if (typeof h !== 'string') return h || {}; try { return JSON.parse(h) || {}; } catch (_) { return {}; } };
// What a visit's machine reported, as label and value pairs; nothing for what its browser left out.
function hardwareFacts(s) {
    const h = hardwareOf(s), facts = [];
    if (h.gpu) facts.push(['chip', 'Graphics', gpuName(h.gpu)]);
    // Memory is rounded by the browser to a few steps and capped (at 8 GB in older Chrome, 32 in newer), so it reads as "about".
    const power = [h.cores ? `${number(h.cores)} ${h.cores === 1 ? 'core' : 'cores'}` : '', h.memory ? `about ${h.memory} GB` : ''].filter(Boolean);
    if (power.length) facts.push(['chip', 'Processor and memory', power.join(' · ')]);
    const screen = [h.screen ? h.screen.replace('x', ' × ') + (h.dpr && h.dpr !== 1 ? ` @${h.dpr}x` : '') : '', h.hz ? `${h.hz} Hz` : ''].filter(Boolean);
    if (screen.length) facts.push(['desktop', 'Screen', screen.join(' · ')]);
    if (h.model) facts.push(['desktop', 'Model', h.model]);
    return facts;
}
// Visitors by graphics card, the same card under one name however each browser spells it.
function graphicsRows(graphics) {
    const byName = new Map();
    for (const row of graphics || []) { const name = gpuName(row.gpu); if (name) byName.set(name, (byName.get(name) || 0) + (Number(row.visitors) || 0)); }
    const rows = [...byName].map(([name, n]) => ({name, n})).sort((a, b) => b.n - a.n || a.name.localeCompare(b.name));
    return {rows, total: rows.reduce((sum, r) => sum + r.n, 0)};
}
function renderGraphics(graphics) {
    const card = $('graphicsCard'); if (!card) return;
    const {rows, total} = graphicsRows(graphics);
    card.hidden = !total;
    const line = (label, n) => shareRow({mark:icon('chip'), label, count:number(n), unit:n===1?'visitor':'visitors', unitIcon:'visits', share:total?n/total*100:0});
    const more = rows.slice(8).reduce((sum, r) => sum + r.n, 0);
    $('graphics').innerHTML = rows.slice(0, 8).map(r => line(r.name, r.n)).join('') + (more ? line(`${number(rows.length - 8)} more`, more) : '');
}
function renderFunnel(funnel) {
    const steps = funnelSteps(funnel);
    $('funnelCard').hidden = !funnel;
    $('funnel').innerHTML = steps[0].n ? steps.map(s=>shareRow({mark:icon(s.icon),label:s.label,count:metricNumber(s.n),unit:s.n===1?'visit':'visits',unitIcon:'enter',share:s.share})).join('') : '<p class="empty">No visits in this period</p>';
}
// Case studies opened from a reel. The card stays out of the way until there is one to show.
function caseNote(row) {
    const parts = [];
    if (present(row.seconds)) parts.push(`Open for ${watchLabel(row.seconds)} on average`);
    if (row.visits > 0 && row.readOn > 0) parts.push(`${row.readOn} of ${row.visits} ${row.visits === 1 ? 'visit' : 'visits'} read past the first chapter`);
    return parts.join(' · ');
}
function renderCases(rows) {
    const total = rows.reduce((sum,r)=>sum+(Number(r.opens)||0),0);
    $('casesCard').hidden = !rows.length;
    $('cases').innerHTML = rows.map(r=>{
        const note = caseNote(r);
        return shareRow({mark:icon('document'),label:r.label||clipName(r.videoId),count:metricNumber(r.opens),unit:Number(r.opens)===1?'open':'opens',unitIcon:'pointer',share:total?r.opens/total*100:0}) + (note ? `<p class="case-note">${esc(note)}</p>` : '');
    }).join('');
}
// How watch time per person changed, from the changes in watch time and in people.
function perPersonChange(d) {
    if (!present(d.watch) || !present(d.visitors) || Number(d.visitors) <= -100) return null;
    return Math.round(((1 + Number(d.watch) / 100) / (1 + Number(d.visitors) / 100) - 1) * 1000) / 10;
}
// The three newest comments on the site, each opening that person's comments.
function renderLatestComments() {
    const card = $('latestCommentsCard'); if (!card) return;
    const latest = (comments || []).filter(c => !c.author && c.status !== 'hidden').slice(0, 3);
    card.hidden = !latest.length;
    $('latestComments').innerHTML = latest.map(c => `<button class="preview-row latest-comment" data-open-person="${esc(commenterKey(c))}">${commenterMark(c)}<span class="latest-comment-main"><span class="comment-head"><strong>${esc(commenterLabel(c))}</strong><span class="comment-dot" aria-hidden="true">·</span>${esc(PROJECT_SHORT[canonicalClip(c.videoId)] || clipName(c.videoId))}<span class="comment-dot" aria-hidden="true">·</span><time title="${esc(stamp(c.time))}">${esc(shortWhen(c.time))}</time>${commentLikes(c)}</span><span class="latest-comment-text">${esc(c.text)}</span></span><span class="arrow">${icon('chevron-right')}</span></button>`).join('');
}
function openCommentsFor(key) {
    commentPerson = key; commentTab = 'visible'; resetCommentPaging();
    if (currentView !== 'comments') setView('comments'); else renderComments();
}
function likesInPeriod() {
    if (range === 'all') return totalLikes === null ? null : Object.values(totalLikes).reduce((sum, n) => sum + (Number(n) || 0), 0);
    return Array.isArray(overview?.newLikes) ? overview.newLikes.reduce((sum, row) => sum + (Number(row.n) || 0), 0) : null;
}
// Beside the Comments figure: how many likes visitors gave those comments, small and quiet.
function commentLikesAside() {
    const n = comments ? siteComments().reduce((sum, c) => sum + (Number(c.likes) || 0), 0) : 0;
    return n ? `<span class="metric-aside" title="${n === 1 ? '1 like' : `${number(n)} likes`} on these comments">${icon('heart')}${number(n)}<span class="sr-only"> ${n === 1 ? 'like' : 'likes'} on them</span></span>` : '';
}
function commentLikesCaption() {
    const n = comments ? siteComments().reduce((sum, c) => sum + (Number(c.likes) || 0), 0) : 0;
    return n ? `Visitors’ comments · ${number(n)} ${n === 1 ? 'like' : 'likes'} on them` : 'Visitors’ comments on the site';
}
function commentsChange() {
    const before = previousStart();
    if (!comments || before === null) return null;
    const previous = siteComments(before, periodStart()).length;
    return previous ? Math.round((siteComments().length - previous) / previous * 100) : null;
}
// Likes or comments beside a watched project, in a fixed slot so every bar still ends at the same point.
function watchExtra(symbol, n, what) {
    return `<span class="watch-extra numeric" title="${n ? `${number(n)} ${what}` : `No ${what}`}">${Number(n) > 0 ? icon(symbol) + number(n) : ''}</span>`;
}
function renderOverview() {
    const o = overview, d = o.deltas || {};
    const metrics = [
        ['People', metricNumber(o.visitors), d.visitors, `${number(o.visits)} recorded visits`, 'visits'],
        ['Watch time', esc(watchLabel(o.watchSeconds)), d.watch, 'Across reported projects', 'projects'],
        ['Watch per person', esc(watchLabel(o.visitors > 0 && present(o.watchSeconds) ? o.watchSeconds / o.visitors : null)), perPersonChange(d), 'Watch time divided by the people who visited', 'projects'],
        ['Likes', metricNumber(likesInPeriod()), d.likes, range === 'all' ? 'Likes on every project' : 'New likes on projects', 'projects:likes'],
        ['Comments', comments ? number(siteComments().length) + commentLikesAside() : '…', commentsChange(), commentLikesCaption(), 'comments'],
        ['Link clicks', metricNumber(o.outboundTotal), d.outbound, 'Resume, socials & project links', 'traffic']
    ];
    $('kpis').innerHTML = metrics.map(([label,value,change,caption,view]) => `<button class="metric" data-go="${view.split(':')[0]}"${view.includes(':') ? ` data-sort="${view.split(':')[1]}"` : ''} title="${esc(caption)}"><p class="metric-label">${label}</p><span class="metric-action">${icon('arrow-up-right')}</span><strong class="metric-value numeric">${value}</strong>${delta(change)}</button>`).join('');
    $('overviewSubtitle').textContent = o.visitors > 0 ? `${number(o.visitors)} recognized browsers visited your portfolio in this period.` : 'No visitors recorded in this period yet.';
    renderChart();
    const outbound = new Map((o.outbound || []).map(r=>[String(r.label).toLowerCase(),r]));
    const outboundRows = ['resume','linkedin','email','x'].map(key => {
        const item = outbound.get(key); outbound.delete(key);
        return {label:({resume:'Resume',linkedin:'LinkedIn',email:'Email',x:'X'})[key], n:item?.n ?? null};
    }).concat([...outbound.values()]).filter(r=>present(r.n));
    const clickTotal = outboundRows.reduce((sum,r)=>sum+(Number(r.n)||0),0);
    // Same row as a source, without the drill-in chevron: clicks have no visitor filter.
    $('outbound').innerHTML = outboundRows.length ? outboundRows.sort((a,b)=>(Number(b.n)||0)-(Number(a.n)||0)).map(r=>shareRow({mark:channelIcon(r.label),label:r.label,count:metricNumber(r.n),unit:Number(r.n)===1?'click':'clicks',unitIcon:'pointer',share:clickTotal?r.n/clickTotal*100:0})).join('') : '<p class="empty">No link clicks in this period</p>';
    renderFunnel(o.funnel);
    renderPlaces(o.places); renderGraphics(o.graphics);
    renderCases(o.cases || []);
    const sources = groupedSources(o.sources || []).sort((a,b)=>(Number(b.n)||0)-(Number(a.n)||0));
    $('sources').innerHTML = sources.length ? sourceRows(sources) : '<p class="empty">No sources</p>';
    $('topSources').innerHTML = sources.length ? sourceRows(sources, 5) : '<p class="empty">No sources yet</p>';
    const watched = projectsData().filter(p=>p.seconds>0).sort((a,b)=>b.seconds-a.seconds);
    $('overviewStory').innerHTML = overviewStory(o, sources, watched.filter(p=>p.id!=='landing').concat(watched.filter(p=>p.id==='landing')));
    const top = watched.slice(0,5);
    $('topProjects').innerHTML = top.length ? top.map(p=>`<button class="preview-row watch-row" data-project="${esc(p.id)}" aria-label="${esc(clipName(p.id))}: ${esc(watchLabel(p.seconds))} watched, ${metricNumber(p.views)} ${Number(p.views)===1?'view':'views'}">${projectMark(p.id)}<span class="watch-main"><span class="watch-top"><span class="watch-name">${esc(clipName(p.id))}</span><span class="watch-time numeric">${esc(watchLabel(p.seconds))}</span></span><span class="watch-bottom"><span class="bar-track"><span class="bar-fill" style="--share:${p.seconds/top[0].seconds*100}%"></span></span><span class="watch-views numeric" title="Views">${icon('eye')}${metricNumber(p.views)}</span>${watchExtra('heart', p.likes, 'likes')}${watchExtra('comment', p.comments, 'comments')}</span></span></button>`).join('') : '<p class="empty">No project activity</p>';
    renderLatestComments();
    $('recentVisitors').innerHTML = guestGroups().slice(0,4).map(group=>visitorRow(group, group.visits)).join('') || '<p class="empty">No visitors</p>';
    if (sessionsLoading || sessionsError) $('recentVisitors').innerHTML = `<p class="empty is-reserved" role="status">${sessionsLoading ? 'Loading visitors…' : esc(sessionsError)}</p>`;

}
function fillDays(daily) {
    const map = new Map(daily.map(r=>[r.day,Number(r.n)||0]));
    const end = new Date(); end.setHours(0,0,0,0);
    let start = new Date(end);
    if (range === 'all' && daily.length) start = new Date([...map.keys()].sort()[0]+'T00:00:00');
    // The service uses rolling 7/30-day windows, including a partial first day.
    else start.setDate(start.getDate()-(range==='30d'?30:range==='7d'?7:0));
    const days = [];
    for (const date = new Date(start); date <= end; date.setDate(date.getDate()+1)) days.push({day:dateKey(date), label:shortDate(date), n:map.get(dateKey(date))||0});
    return days.length ? days : [{day:dateKey(end), label:shortDate(end), n:0}];
}
// Today is drawn by the hour, from midnight to the hour now, so the chart has a shape before the day is out.
const hourLabel = h => new Date(2000,0,1,h).toLocaleTimeString('en-US',{hour:'numeric',hour12:true});
function fillHours(hourly) {
    const map = new Map(hourly.map(r=>[Number(r.hour),Number(r.n)||0])), now = new Date().getHours();
    return Array.from({length:24},(_,h)=>({day:String(h), label:hourLabel(h), span:`from ${hourLabel(h)} to ${hourLabel((h+1)%24)}`, n:h>now?0:map.get(h)||0, future:h>now}));
}
// How busy an hour or day was, from 0 (none) to 4 (the busiest), for the strip's shading.
const heatLevel = (n, max) => n > 0 ? Math.min(4, Math.ceil(n / Math.max(1, max) * 4)) : 0;
const WEEKDAY_LETTER = 'SMTWTFS';
// Visits by hour: a column of square dots per hour over a heat strip, in four six-hour parts.
// Visits by day: a solid block per day with its count on top, over dated heat tiles and weekday letters,
// with a little space before each Monday.
function chartMarkup(days, byHour) {
    const max = Math.max(1, ...days.map(d=>d.n)), rows = 12;
    // Quiet periods stay short: up to twelve visits, each is the same number of dots (at most three), and
    // a block is measured against at least four, so one visit never fills the chart.
    const dotsFor = n => !n ? 0 : max <= rows ? n * Math.min(3, Math.floor(rows / max)) : Math.max(1, Math.round(n / max * rows));
    const scale = Math.max(max, 4);
    const peak = days.findIndex(d=>d.n === max && d.n > 0);
    const breakBefore = (d, i) => i > 0 && (byHour ? i % 6 === 0 : new Date(d.day+'T00:00:00').getDay() === 1);
    const mark = (d, i) => `${d.n ? '' : ' is-zero'}${d.future ? ' is-future' : ''}${breakBefore(d,i) ? ' is-break' : ''}`;
    const cols = days.map((d,i) => {
        const body = byHour
            ? `${i === peak ? `<span class="vchart-num">${number(d.n)}</span>` : ''}<span class="vchart-dots">${'<i></i>'.repeat(dotsFor(d.n))}</span>`
            : `<span class="vchart-num">${number(d.n)}</span><span class="vchart-bar" style="--p:${(d.n / scale).toFixed(3)}"></span>`;
        return `<div class="vchart-col${mark(d,i)}" data-i="${i}">${body}</div>`;
    }).join('');
    const tiles = days.map((d,i) => `<span class="vchart-tile${mark(d,i)}" data-i="${i}" data-heat="${heatLevel(d.n,max)}">${byHour ? '' : new Date(d.day+'T00:00:00').getDate()}</span>`).join('');
    const labels = days.map((d,i) => {
        if (byHour) return `<span class="${mark(d,i)}">${i % 6 === 0 ? esc(d.label) : ''}</span>`;
        const day = new Date(d.day+'T00:00:00').getDay();
        return `<span class="${mark(d,i)}${day === 0 || day === 6 ? ' is-weekend' : ''}"><b>${WEEKDAY_LETTER[day]}</b>${day === 1 ? `<em>${esc(d.label)}</em>` : ''}</span>`;
    }).join('');
    return `<div class="vchart ${byHour ? 'is-hours' : 'is-days'}" id="vchart"><div class="vchart-plot" id="chartPlot">${cols}</div><div class="vchart-strip">${tiles}</div><div class="vchart-labels" aria-hidden="true">${labels}</div></div>`;
}
function renderChart() {
    const byHour = range === 'today' && Array.isArray(overview.hourly);
    chartDays = byHour ? fillHours(overview.hourly) : fillDays(overview.daily || []);
    $('chartTitle').textContent = byHour ? 'Visits by hour' : 'Visits by day';
    const last = byHour ? chartDays.findLastIndex(d=>!d.future) : chartDays.length - 1;
    $('chart').innerHTML = `<div class="chart-readout" id="chartReadout" aria-live="polite"></div>${chartMarkup(chartDays, byHour)}<label class="sr-only" for="chartSlider">${byHour ? 'Choose an hour' : 'Choose a day'}</label><input class="chart-slider" id="chartSlider" type="range" min="0" max="${last}" value="${last}" step="1" ${last === 0 ? 'disabled' : ''}>`;
    const chart = $('vchart'), marks = [...chart.querySelectorAll('[data-i]')];
    // Many days make narrow columns: then only the picked day keeps its count, and the tiles their colour.
    // Measured whenever the chart's width changes, from the room each day has (its column and the gap after it,
    // about 22px when roomy): a chart drawn while its tab was hidden has no width yet and is left as it is.
    const fit = () => {
        const width = chart.getBoundingClientRect().width;
        if (!width) return;
        chart.classList.toggle('is-dense', !byHour && width / chartDays.length < 22);
        chart.classList.toggle('is-tight', !byHour && width / chartDays.length < 6);
        if (chart.classList.contains('is-dense')) {
            // About four Monday dates, none so near the end that it would run off the card.
            const mondays = [...chart.querySelectorAll('.vchart-labels em')], every = Math.ceil(mondays.length / 4);
            mondays.forEach((em, k) => { const left = chartDays.length - Array.prototype.indexOf.call(em.parentNode.parentNode.children, em.parentNode); em.hidden = k % every !== 0 || left < 6; });
        }
    };
    fit();
    if (typeof ResizeObserver === 'function') { renderChart.watch?.disconnect(); (renderChart.watch = new ResizeObserver(fit)).observe(chart); }
    function select(index) {
        const i = Math.max(0, Math.min(last, index)), d = chartDays[i];
        marks.forEach(el => el.classList.toggle('is-on', Number(el.dataset.i) === i));
        $('chartReadout').innerHTML = `<strong class="numeric">${number(d.n)}</strong><span>${d.n===1?'visit':'visits'} ${d.span ? esc(d.span) : 'on '+esc(d.label)}</span>`;
        $('chartSlider').value = i; $('chartSlider').setAttribute('aria-valuetext',`${d.span||d.label}: ${d.n} visitors`);
    }
    const pick = e => { const el = e.target.closest?.('[data-i]'); if (el && !el.classList.contains('is-future')) select(Number(el.dataset.i)); };
    chart.onpointerover = chart.onpointerdown = pick;
    $('chartSlider').oninput = e => select(Number(e.target.value));
    select(last);
}
// Visitor comments on a project in the chosen period, linking to them in Comments.
function projectComments(id) {
    if (!comments) return '<span class="cell-muted">…</span>';
    const n = siteComments(periodStart(), Infinity, id).length;
    return n ? `<button class="cell-link" data-project-comments="${esc(id)}" aria-label="${number(n)} ${n === 1 ? 'comment' : 'comments'} on ${esc(clipName(id))}"><span class="cell-icon">${icon('comment')}</span>${number(n)}</button>` : `<span class="cell-muted"><span class="cell-icon">${icon('comment')}</span>0</span>`;
}
function renderProjects() {
    const likesLabel = range === 'all' ? 'Total likes' : 'New likes';
    $('projectLikesHeading').textContent = likesLabel;
    const likesOption = $('projectSort').querySelector?.('option[value="likes"]');
    if (likesOption) likesOption.textContent = likesLabel;
    window.AnalyticsSelect?.sync();
    const key = $('projectSort').value, rows = projectsData().sort((a,b)=>key === 'website' ? (PROJECT_ORDER.includes(a.id)?PROJECT_ORDER.indexOf(a.id):999)-(PROJECT_ORDER.includes(b.id)?PROJECT_ORDER.indexOf(b.id):999) : (b[key]??-1)-(a[key]??-1));
    const secondsTotal = rows.reduce((sum,p)=>sum+(p.seconds||0),0);
    const headings = document.querySelectorAll('.project-table thead th');
    headings.forEach((th,i)=> { if (i === {views:1,likes:2,seconds:3,average:4,comments:5}[key]) th.setAttribute('aria-sort','descending'); else th.removeAttribute('aria-sort'); });
    $('projects').innerHTML = rows.length ? rows.map((p,i)=>`<tr data-project="${esc(p.id)}"><th scope="row"><button class="project-name" data-project="${esc(p.id)}"><span class="rank">${String(i+1).padStart(2,'0')}</span>${projectMark(p.id)}<span><strong>${esc(clipName(p.id))}</strong>${projectCategory(p.id)!==clipName(p.id)?`<small>${esc(projectCategory(p.id))}</small>`:''}</span></button></th><td data-label="Views" title="Views"><span class="cell-icon">${icon('eye')}</span>${metricNumber(p.views)}</td><td data-label="${likesLabel}" title="${range === 'all' ? 'Lifetime total shown on the website' : 'Recorded like actions in this period, before subtracting unlikes'}"><span class="project-likes${p.likes ? ' has-likes' : ''}">${icon('heart')}${metricNumber(p.likes)}</span></td><td data-label="Watch time">${esc(watchLabel(p.seconds))}</td><td data-label="Watch / view" title="Watch time per view"><span class="cell-icon">${icon('timer')}</span>${esc(watchLabel(p.average))}</td><td data-label="Comments" title="Comments on the site in this period">${projectComments(p.id)}</td><td class="share-cell" data-label="Watch share">${present(p.seconds) && secondsTotal ? Math.round(p.seconds/secondsTotal*100)+'%' : '—'}<div class="bar-track"><div class="bar-fill" style="--share:${secondsTotal?(p.seconds||0)/secondsTotal*100:0}%"></div></div></td></tr>`).join('') : '<tr><td colspan="6"><div class="empty">No project activity</div></td></tr>';
}
const ACTIVE_WINDOW_MS = 2 * 60 * 1000;
function guestIsActive(group, now = Date.now()) {
    return group.visits.some(session => {
        const last = Math.max(Number(session.started_at)||0, Number(session.ended_at)||0);
        return last > 0 && now >= last && now - last < ACTIVE_WINDOW_MS;
    });
}
function activeGuestBadge(group) {
    return '<span class="active-guest" data-active-guest="'+esc(group.key)+'" '+(guestIsActive(group)?'':'hidden')+' title="Activity recorded in the last 2 minutes; not confirmed live" aria-label="Active: activity recorded in the last 2 minutes, not confirmed live"><span aria-hidden="true"></span>Active</span>';
}
function syncActiveGuests() {
    const groups = new Map(guestGroups().map(group=>[group.key,group]));
    const now = Date.now();
    for (const badge of document.querySelectorAll('[data-active-guest]')) {
        const group = groups.get(badge.dataset.activeGuest);
        badge.hidden = !group || !guestIsActive(group,now);
    }
}
function guestGroups() {
    const groups = new Map();
    for (const session of sessions) {
        const key = session.visitor_id || session.id;
        if (!groups.has(key)) groups.set(key, {key, visits: []});
        groups.get(key).visits.push(session);
    }
    return [...groups.values()].map(group => {
        group.visits.sort((a,b)=>b.started_at-a.started_at);
        group.latest = group.visits[0];
        return group;
    }).sort((a,b)=>b.latest.started_at-a.latest.started_at);
}
function matchingVisits(group) {
    return group.visits.filter(s => (!$('deviceFilter').value || s.device === $('deviceFilter').value)
        && (!projectFilter || (s.path || []).some(id => canonicalClip(id) === projectFilter))
        && (!sourceFilter || sourceLabel(s.referrer,s.landing_path) === sourceFilter)
        && (!placeFilter || countryName(countryOf(s)) === placeFilter));
}
function filteredGuests() {
    const type = $('visitType').value, query = $('visitorSearch').value.trim().toLowerCase();
    return guestGroups().filter(group => {
        // Device, project and source must describe the same visit, not unrelated
        // visits from one browser. The drawer still preserves the full history.
        const matching = matchingVisits(group);
        if (!matching.length || (type==='returning' && !returningGuest(group)) || (type==='active' && !guestIsActive(group))
            || (type==='watched' && !matching.some(s=>(s.path||[]).length)) || (type==='liked' && !likedProjects(matching).length)
            || (type==='commented' && !commentsBy(group.key).length)) return false;
        const text = [guestName(group), ...matching.flatMap(s=>[s.device,s.os,s.browser,sourceLabel(s.referrer,s.landing_path),placeLabel(s),s.region,...(s.path||[]).map(clipName)])].join(' ').toLowerCase();
        return !query || text.includes(query);
    });
}

// Where a visitor is. Visits since places were kept carry Cloudflare's country (two letters), region and city.
// Older ones carry only the browser's time zone, which names a country but not a city.
const TZ_COUNTRY = Object.fromEntries(Object.entries({
    IN: 'Asia/Kolkata Asia/Calcutta', US: 'America/New_York America/Chicago America/Denver America/Los_Angeles America/Phoenix America/Anchorage America/Detroit America/Indiana/Indianapolis Pacific/Honolulu',
    CA: 'America/Toronto America/Vancouver America/Edmonton America/Winnipeg America/Halifax America/Montreal America/Regina', GB: 'Europe/London', IE: 'Europe/Dublin',
    DE: 'Europe/Berlin', FR: 'Europe/Paris', NL: 'Europe/Amsterdam', BE: 'Europe/Brussels', ES: 'Europe/Madrid Atlantic/Canary', PT: 'Europe/Lisbon', IT: 'Europe/Rome', CH: 'Europe/Zurich',
    AT: 'Europe/Vienna', SE: 'Europe/Stockholm', NO: 'Europe/Oslo', DK: 'Europe/Copenhagen', FI: 'Europe/Helsinki', PL: 'Europe/Warsaw', CZ: 'Europe/Prague', HU: 'Europe/Budapest',
    RO: 'Europe/Bucharest', GR: 'Europe/Athens', TR: 'Europe/Istanbul', UA: 'Europe/Kyiv Europe/Kiev', RU: 'Europe/Moscow', IL: 'Asia/Jerusalem Asia/Tel_Aviv',
    AE: 'Asia/Dubai', SA: 'Asia/Riyadh', QA: 'Asia/Qatar', KW: 'Asia/Kuwait', BH: 'Asia/Bahrain', OM: 'Asia/Muscat', PK: 'Asia/Karachi', BD: 'Asia/Dhaka', LK: 'Asia/Colombo',
    NP: 'Asia/Kathmandu Asia/Katmandu', SG: 'Asia/Singapore', MY: 'Asia/Kuala_Lumpur', ID: 'Asia/Jakarta', TH: 'Asia/Bangkok', VN: 'Asia/Ho_Chi_Minh Asia/Saigon', PH: 'Asia/Manila',
    HK: 'Asia/Hong_Kong', CN: 'Asia/Shanghai', TW: 'Asia/Taipei', JP: 'Asia/Tokyo', KR: 'Asia/Seoul', AU: 'Australia/Sydney Australia/Melbourne Australia/Brisbane Australia/Perth Australia/Adelaide',
    NZ: 'Pacific/Auckland', ZA: 'Africa/Johannesburg', NG: 'Africa/Lagos', KE: 'Africa/Nairobi', EG: 'Africa/Cairo', MA: 'Africa/Casablanca',
    BR: 'America/Sao_Paulo', AR: 'America/Argentina/Buenos_Aires America/Buenos_Aires', MX: 'America/Mexico_City', CL: 'America/Santiago', CO: 'America/Bogota', PE: 'America/Lima'
}).flatMap(([code, zones]) => zones.split(' ').map(zone => [zone, code])));
const REGION_NAMES = typeof Intl.DisplayNames === 'function' ? new Intl.DisplayNames(['en'], {type: 'region'}) : null;
function countryName(code) { try { return (code && REGION_NAMES?.of(code)) || code || ''; } catch { return code || ''; } }
function countryOf(s) { return (s && (s.country || TZ_COUNTRY[s.timezone])) || ''; }
// "Bengaluru, India", or just the country when there is no city.
function placeLabel(s) {
    const country = countryName(countryOf(s));
    return s?.city && country ? `${s.city}, ${country}` : country;
}
function flag(code) {
    return /^[A-Z]{2}$/.test(code || '') ? String.fromCodePoint(...[...code].map(ch => 0x1F1A5 + ch.charCodeAt(0))) : '';
}
// The latest visit that knows where it was, for a visitor seen across several.
function guestPlace(visits) { return visits.find(v => countryOf(v)) || null; }

const PROJECT_SHORT = {landing:'Introduction',t1v1:'PayZapp · Acquisition',t1v2:'PayZapp · Growth',t1v3:'Unicorn',t1v4:'Neo',t2v1:'HueRex',t3v1:'Veronica',t4v1:'Sakleshpur',t4v2:'Delhi',t4v3:'Ladakh'};
const PROJECT_TONES = {landing:'sage',t1v1:'blue',t1v2:'purple',t1v3:'amber',t1v4:'blue',t2v1:'purple',t3v1:'rose',t4v1:'sage',t4v2:'amber',t4v3:'blue'};
// One emoji per project on a soft tile whose colour echoes the reel's own
// background on the portfolio. [emoji, light tile, accent for the dark tile].
const PROJECT_MARKS = {
    landing:['👋','#F6E3C8','#c98a3c'], t1v1:['🚀','#DCE7F5','#4f7fb8'], t1v2:['🌱','#DDEEDB','#5f9a5a'],
    t1v3:['🦄','#ECE2F6','#9a76c4'], t1v4:['🏦','#E2E0F6','#6f63b8'], t2v1:['🦖','#F8DDD5','#c4644a'],
    t3v1:['🫶','#F6DEE6','#c06a8a'], t4v1:['☕','#DCEBD5','#5c8f4c'], t4v2:['⏳','#D6ECEA','#3f8f8a'], t4v3:['🏔️','#DCE6F4','#5a7fae']
};
function projectMark(id) {
    const key = canonicalClip(id), mark = PROJECT_MARKS[key];
    if (!mark) return '<span class="project-mark tone-' + (PROJECT_TONES[key] || 'sage') + '" aria-hidden="true">' + icon(key.startsWith('t4') ? 'play' : 'projects') + '</span>';
    return '<span class="project-mark is-emoji" style="--tile:' + mark[1] + ';--tint:' + mark[2] + '" aria-hidden="true">' + mark[0] + '</span>';
}
function projectChips(ids) {
    const unique = [...new Set(ids.map(canonicalClip))];
    if (!unique.length) return '<span class="no-projects">No projects opened</span>';
    return unique.slice(0,2).map(id => '<span class="project-chip chip-' + (PROJECT_TONES[id] || 'sage') + '" title="' + esc(clipName(id)) + '">' + projectMark(id) + '<span>' + esc(PROJECT_SHORT[id] || clipName(id)) + '</span></span>').join('') +
        (unique.length > 2 ? '<span class="project-more">+' + (unique.length-2) + ' more</span>' : '');
}

// Projects these visits left liked (their latest reaction to each).
function likedProjects(visits) {
    const latest=new Map();
    for(const reaction of visits.flatMap(visit=>visit.reactions||[]).sort((a,b)=>a.ts-b.ts || Number(a.eventId)-Number(b.eventId))) {
        latest.set(canonicalClip(reaction.videoId),reaction.liked);
    }
    return [...latest].filter(([,value])=>value).map(([id])=>id);
}
function visitorLikes(visits) {
    const liked=likedProjects(visits);
    if(!liked.length)return '';
    return `<span class="visitor-likes" title="${esc('Latest recorded reactions in matching visits: '+liked.map(clipName).join(', '))}">${icon('heart')}${number(liked.length)}<span class="sr-only"> ${liked.length===1?'like':'likes'}</span></span>`;
}

function renderVisits() {
    if (sessionsLoading || sessionsError) {
        $('visitorSummary').innerHTML = '';
        $('visitCount').textContent = '';
        $('visits').innerHTML = `<p class="empty" role="status">${sessionsLoading ? 'Loading visitors…' : esc(sessionsError)}</p>`;
        $('loadMore').hidden = true;
        return;
    }
    window.AnalyticsSelect?.sync();
    $('clearSearch').hidden = !$('visitorSearch').value;
    const all = guestGroups(), guests = filteredGuests(), visible = guests.slice(0,guestVisible);
    renderVisitorTabs();
    $('visitorColumnLabel').textContent = projectFilter || sourceFilter || placeFilter || $('deviceFilter').value ? 'Visitor / latest matching visit' : 'Visitor / last visit';
    $('visitCount').textContent = `${number(guests.length)} ${guests.length===1?'visitor':'visitors'}${guests.length!==all.length?' matched':''}`;
    $('filterChips').innerHTML = [[projectFilter,'project',clipName(projectFilter)],[sourceFilter,'source',sourceFilter],[placeFilter,'place',placeFilter]].filter(([value])=>value).map(([,key,label])=>`<button class="filter-chip" data-clear="${key}" aria-label="Remove ${key} filter: ${esc(label)}">${esc(label)} ${icon('close')}</button>`).join('');
    $('clearFilters').hidden = !projectFilter && !sourceFilter && !placeFilter && !$('deviceFilter').value && !$('visitType').value && !$('visitorSearch').value;
    let day = '';
    $('visits').innerHTML = visible.length ? visible.map(group=>{ const visits = matchingVisits(group), label = dayLabel((visits[0] || group.latest).started_at); const head = label !== day ? `<h3 class="visit-day">${esc(label)}</h3>` : ''; day = label; return head + visitorRow(group, visits); }).join('') : `<div class="empty"><strong>${all.length?'No visitors match these filters':'No visits recorded yet'}</strong>${all.length?'<br><button class="soft-button" data-clear="all">Clear filters</button>':''}</div>`;
    $('loadMore').hidden = guestVisible>=guests.length;

    $('visitScope').textContent = `Showing ${number(visible.length)} of ${number(guests.length)} visitors · newest first`;
}
// Visitor tabs: the same split as Comments, each counting under the current search, device, project and source.
const VISITOR_TABS = [['', 'Everyone'], ['watched', 'Watched something'], ['returning', 'Returning'], ['liked', 'Liked'], ['commented', 'Commented'], ['active', 'Active now']];
function renderVisitorTabs() {
    const type = $('visitType').value, counts = {};
    for (const [key] of VISITOR_TABS) { $('visitType').value = key; counts[key] = filteredGuests().length; }
    $('visitType').value = type;
    $('visitorTabs').innerHTML = VISITOR_TABS.filter(([key]) => key !== 'active' || counts.active || type === 'active')
        .map(([key, label]) => `<button role="tab" data-visitor-tab="${key}" aria-selected="${key === type}" tabindex="${key === type ? 0 : -1}">${key === 'active' ? '<span class="live-dot" aria-hidden="true"></span>' : ''}${label} <span class="tab-count numeric">${number(counts[key])}</span></button>`).join('');
}
function renderAll() { renderOverview(); renderProjects(); renderVisits(); renderComments(); }
function listParams(offset=0) { return new URLSearchParams({range,excludeLocal:excludeLocal?'1':'0',limit:String(PAGE),offset:String(offset),tz:String(new Date().getTimezoneOffset())}); }
// Group the complete filtered session set, not just the first API page.
function localScopeUnavailable() { return Object.assign(new Error('Local-traffic filtering needs the updated analytics server. Showing all traffic until it is deployed.'), {scopeUnavailable:true}); }
async function fetchGuestSessions(signal) {
    const params = listParams(0);
    params.set('limit','80');
    const scoped = excludeLocal;
    const fetchPage = async offset => {
        const query=new URLSearchParams(params);
        query.set('offset',String(offset));
        const page=await api('/analytics/sessions?'+query,signal);
        if(scoped && page.localExcluded!==true)throw localScopeUnavailable();
        return page;
    };
    const first=await fetchPage(0);
    const rows=[...(first.sessions||[])], total=Number(first.total)||0;
    const size=Number(first.limit)||80;
    // Three concurrent pages bound server load and avoid serial network delays.
    for(let offset=size;offset<total;offset+=size*3) {
        const offsets=[offset,offset+size,offset+size*2].filter(n=>n<total);
        const pages=await Promise.all(offsets.map(fetchPage));
        pages.forEach(page=>rows.push(...(page.sessions||[])));
    }
    return {sessions:[...new Map(rows.map(row=>[row.id,row])).values()],total};
}

async function loadBoard() {
    boardController?.abort();
    const controller = boardController = new AbortController();
    const timeout = setTimeout(()=>controller.abort(),60000);
    let backgroundStarted = false;
    window.AnalyticsSelect?.close();
    document.querySelectorAll('.view').forEach(view=>{view.inert=true;});
    $('errorBanner').hidden=true; $('refreshBtn').disabled=true;$('excludeLocal').disabled=true; $('deviceFilter').disabled=true;window.AnalyticsSelect?.sync();
    $('dashboardContent').setAttribute('aria-busy','true'); $('freshness').textContent='Updating dashboard...'; $('initialLoading').hidden=!!overview; setPeriod();
    try {
        // Start independent work together; authentication and the overview do not wait for visitor pagination.
        const visitorRequest = fetchGuestSessions(controller.signal).then(value=>({value}),error=>({error}));
        const likesRequest = range === 'all' ? fetch(WORKER+'/likes/all',{signal:controller.signal})
            .then(response=>{if(!response.ok)throw new Error('Likes unavailable');return response.json();}).catch(()=>null) : Promise.resolve(null);
        const o = await api(`/analytics/overview?range=${range}&tz=${new Date().getTimezoneOffset()}&excludeLocal=${excludeLocal?'1':'0'}`,controller.signal);
        if (controller!==boardController) return false;
        if(excludeLocal && o.localExcluded !== true) throw localScopeUnavailable();
        overview=o; previousDaily=null; sessions=[]; totalVisits=0; totalLikes=null; sessionsLoading=true; sessionsError='';
        backgroundStarted = true;
        Promise.all([
            visitorRequest.then(result=>{
                if(controller!==boardController)return;
                sessionsLoading=false;
                if(result.error){
                    sessionsError='Could not load visitors. Try refresh.';
                    if(result.error.name==='AbortError')result.error=new Error('Visitor loading timed out. Try refresh.');
                    reportError(result.error);
                } else { sessions=result.value.sessions||[];totalVisits=Number(result.value.total)||0; }
                if(overview){renderOverview();renderVisits();}
            }),
            likesRequest.then(likes=>{if(controller===boardController && overview){totalLikes=likes;renderProjects();if(range==='all')renderOverview();}}),
            // The worker has no prior-period daily series, so read a longer range
            // and keep only the earlier days. A failure simply hides the line.
            (PREVIOUS_SPAN[range] ? api(`/analytics/overview?range=${range==='7d'?'30d':'all'}&tz=${new Date().getTimezoneOffset()}&excludeLocal=${excludeLocal?'1':'0'}`,controller.signal)
                .then(wide=>{if(controller===boardController && overview){previousDaily=wide.daily||[];renderChart();}}).catch(()=>{}) : Promise.resolve())
        ]).catch(error=>{if(controller===boardController)reportError(error);}).finally(()=>clearTimeout(timeout));
        if(loadedRange!==range || loadedExcludeLocal!==excludeLocal)guestVisible=PAGE;loadedRange=range;loadedExcludeLocal=excludeLocal;syncTrafficScope();
        renderAll(); lastUpdated=Date.now(); $('freshness').textContent=relativeUpdate(lastUpdated);
        return true;
    } catch(e) {
        if(controller!==boardController) return false;
        // Older deployed workers ignore new query parameters. Recover shared
        // filtered links honestly instead of blocking the initial unlock.
        if (e.scopeUnavailable && !overview) {
            excludeLocal=false;writeRoute('replace');setPeriod();
            const restored=await loadBoard();
            if(restored){$('errorMessage').textContent=e.message;$('errorBanner').hidden=false;}
            return restored;
        }
        controller.abort();
        if (overview) {
            range=loadedRange;excludeLocal=loadedExcludeLocal;writeRoute('replace');
            for (const b of $('ranges').children) b.setAttribute('aria-pressed',String(b.dataset.range===range));
            setPeriod();
        }
        if(e.name==='AbortError') throw new Error('The request timed out. Please try again.');
        throw e;
    } finally {
        if(!backgroundStarted)clearTimeout(timeout);
        if(controller===boardController){document.querySelectorAll('.view').forEach(view=>{view.inert=false;});$('refreshBtn').disabled=false;$('excludeLocal').disabled=false;$('deviceFilter').disabled=false;window.AnalyticsSelect?.sync();$('dashboardContent').setAttribute('aria-busy','false');$('initialLoading').hidden=true;}
    }
}
function updateVisitorFilters() {
    guestVisible=PAGE; renderVisits(); writeRoute('replace');
}
function clearVisitorFilters() {
    projectFilter='';sourceFilter='';placeFilter='';$('deviceFilter').value='';$('visitType').value='';$('visitorSearch').value='';
}
function eventText(event) {
    const p=event.payload||{};
    switch(event.action) {
        case 'session_start': return 'Arrived at the portfolio';
        case 'video_view': return `Opened ${clipName(p.videoId)}`;
        case 'video_heartbeat': return `Watched ${clipName(p.videoId)} for ${watchLabel(p.seconds)}`;
        case 'like_toggle': return `${p.liked?'Liked':'Unliked'} ${clipName(p.videoId)}`;
        case 'outbound_click': return `Clicked ${p.label||'a link'}`;
        case 'case_open': return `Opened the ${p.label||'case study'} case study`;
        case 'case_chapter': return `Read on to ${p.label||'the next chapter'}`;
        case 'case_close': return `Closed the case study after ${watchLabel(p.seconds)}`;
        case 'tab_visit': return `Explored ${CATEGORIES[p.category]||p.category||'another category'}`;
        case 'grid_open': return 'Opened the former grid view';
        case 'video_wait': return `Waited ${loadingSeconds(Number(p.waitMs)||0)} for ${clipName(p.videoId)} to load`;
        default: return String(event.action||'Activity').replace(/_/g,' ');
    }
}
function activityIcon(action) {
    return icon(({session_start:'enter',video_view:'play',video_heartbeat:'clock',like_toggle:'heart',outbound_click:'arrow-up-right',case_open:'document',case_chapter:'document',case_close:'clock',tab_visit:'projects',grid_open:'overview'})[action] || 'clock');
}

// Merge only consecutive playback records for the same project. Other actions,
// another project, or a long gap remain separate steps in the visitor's journey.
function groupActivity(events) {
    const groups = [];
    for (const event of [...events].sort((a,b)=>a.ts-b.ts)) {
        const project = ['video_view','video_heartbeat'].includes(event.action) && event.payload?.videoId;
        if (!project) { groups.push({kind:'event',event,ts:event.ts,lastTs:event.ts}); continue; }
        const id = canonicalClip(event.payload.videoId), previous = groups.at(-1);
        const seconds = event.action === 'video_heartbeat' ? Math.max(0,Number(event.payload.seconds)||0) : 0;
        if (previous?.kind === 'project' && previous.id === id && event.ts-previous.lastTs <= 90000) {
            previous.lastTs=event.ts;previous.seconds+=seconds;previous.opens+=event.action==='video_view'?1:0;previous.records++;
        } else groups.push({kind:'project',id,ts:event.ts,lastTs:event.ts,seconds,opens:event.action==='video_view'?1:0,records:1});
    }
    return groups;
}
function activityTime(group) {
    if(Math.floor(group.lastTs/60000)===Math.floor(group.ts/60000))return stamp(group.ts);
    const end = dateKey(new Date(group.ts)) === dateKey(new Date(group.lastTs))
        ? new Date(group.lastTs).toLocaleTimeString('en-US',{hour:'numeric',minute:'2-digit',hour12:true}) : stamp(group.lastTs);
    return stamp(group.ts) + ' – ' + end;
}
function journeyLabel(event) {
    const p=event.payload||{}, project=esc(clipName(p.videoId));
    if(event.action==='video_view')return `<span class="event-verb">Opened</span> <strong>${project}</strong>`;
    if(event.action==='video_heartbeat')return `<span class="event-verb">Watched · ${esc(watchLabel(p.seconds))}</span> <strong>${project}</strong>`;
    if(event.action==='like_toggle')return `<span class="event-verb">${p.liked?'Liked':'Unliked'}</span> <strong>${project}</strong>`;
    return esc(eventText(event));
}
function renderActivity(events) {
    const groups=groupActivity(events), start=groups[0]?.ts;
    return groups.map(group => {
        const elapsed=Math.max(0,Math.floor((group.ts-start)/1000));
        const clock=`${Math.floor(elapsed/60)}:${String(elapsed%60).padStart(2,'0')}`;
        if(group.kind==='project') {
            const name=`<strong>${esc(clipName(group.id))}</strong>`;
            const label=group.seconds ? `<span class="event-verb">Watched</span> ${name} <span class="event-amount">${esc(watchLabel(group.seconds))}</span>` : `<span class="event-verb">Opened</span> ${name}`;
            return `<li class="journey-event is-watch"><span class="timeline-icon">${projectMark(group.id)}</span><div class="journey-step"><p>${label}</p><time title="${esc(activityTime(group))}" aria-label="${elapsed} seconds after first recorded activity">${clock}</time></div></li>`;
        }
        const event=group.event;
        const reaction=event.action==='like_toggle' ? (event.payload?.liked ? ' is-liked' : ' is-unliked') : '';
        return `<li class="journey-event${reaction}"><span class="timeline-icon">${event.action==='like_toggle'&&event.payload?.videoId ? projectMark(canonicalClip(event.payload.videoId)) : activityIcon(event.action)}</span><div class="journey-step"><p>${journeyLabel(event)}</p><time title="${esc(stamp(event.ts))}" aria-label="${elapsed} seconds after first recorded activity">${clock}</time></div></li>`;
    }).join('') || '<li><p>No events recorded.</p></li>';
}
// One plain sentence that tells the story of a single visit.
function visitSentence(s, events, seconds, arrival) {
    const watched=new Map();
    for(const g of groupActivity(events)) if(g.kind==='project') watched.set(g.id,(watched.get(g.id)||0)+g.seconds);
    const top=[...watched].sort((a,b)=>b[1]-a[1]).filter(([,v])=>v>0);
    const likes=events.filter(e=>e.action==='like_toggle'&&e.payload?.liked).length;
    const clicks=events.filter(e=>e.action==='outbound_click').length;
    const from=/^direct/i.test(arrival)?'came in directly':`came from <strong>${esc(arrival)}</strong>`;
    let text=`This visitor ${from}`;
    if(top.length) text+=` and watched <strong>${esc(clipName(top[0][0]))}</strong> the longest`+(top.length>1?` of ${top.length} projects`:'');
    else if(watched.size) text+=` and opened ${watched.size} project${watched.size>1?'s':''} without watching long`;
    else text+=' but did not open a project';
    const extras=[likes?`liked ${likes===1?'one':likes+' projects'}`:'',clicks?`clicked ${clicks} link${clicks>1?'s':''}`:''].filter(Boolean);
    return text+(extras.length?`, then ${extras.join(' and ')}`:'')+'.';
}
function renderDeviceDetails(s, snapshot) {
    const cards=[['traffic','Network',s.connection||snapshot.connection],['desktop','Browser size',s.viewport||snapshot.viewport],['globe','Timezone',s.timezone||snapshot.timezone],['globe','Language',s.language||snapshot.language],...hardwareFacts(s)];
    return `<section class="device-insights" aria-label="Visit environment"><dl class="device-grid">${cards.map(([symbol,label,value])=>`<div>${icon(symbol)}<dt>${label}</dt><dd>${esc(value||'Not reported')}</dd></div>`).join('')}</dl></section>`;
}
// How loading went, as two tiles beside the visit's numbers. Ready in: how soon the page showed itself, on a scale
// from fast to slow (Google's 2.5 s and 4 s), with when the first video could play under it. Waiting: how long the
// loading ring was on screen while they watched, with the visit drawn as a line and each wait marked where it fell.
const LOADING_SCALE = 6000;
const loadingSeconds = ms => `${(ms / 1000).toFixed(1).replace(/\.0$/, '')}s`;
const loadingClock = ms => { const t = Math.max(0, Math.round(ms / 1000)); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
function loadingFacts(s, events) {
    const ready = present(s.ready_ms) ? Number(s.ready_ms) : null, video = present(s.video_ms) ? Number(s.video_ms) : null;
    const waits = events.filter(e => e.action === 'video_wait' && Number(e.payload?.waitMs) > 0)
        .map(e => ({ms: Number(e.payload.waitMs), at: Number(e.ts) - Number(e.payload.waitMs)}));
    const waited = waits.reduce((sum, w) => sum + w.ms, 0);
    const recorded = ready !== null || waits.length > 0;
    return {
        ready, video, waits, waited, recorded,
        readyTone: ready === null ? '' : ready <= 2500 ? 'good' : ready <= 4000 ? 'some' : 'slow',
        waitTone: !recorded ? '' : !waits.length ? 'good' : waited <= 5000 && waits.length <= 2 ? 'some' : 'slow',
    };
}
function loadingTiles(s, events) {
    const f = loadingFacts(s, events);
    const dot = tone => tone ? `<span class="loading-dot ${tone}" aria-hidden="true"></span>` : '';
    const tile = (tone, label, value, extra, sub) => `<div class="loading-tile"><dt>${dot(tone)}${label}</dt><dd class="numeric${value ? '' : ' not-recorded'}">${value || 'Not recorded'}${extra}<span class="loading-sub">${sub}</span></dd></div>`;
    const ticks = marks => `<span class="loading-ticks" aria-hidden="true">${marks.map(([left, text]) => `<span style="left:${left}%">${text}</span>`).join('')}</span>`;
    const readyTile = f.ready === null
        ? tile('', 'Ready in', '', '', 'Measured from 18 Dec 2026')
        : tile(f.readyTone, 'Ready in', esc(loadingSeconds(f.ready)),
            `<span class="loading-scale" role="img" aria-label="${f.readyTone === 'good' ? 'Fast' : f.readyTone === 'some' ? 'Moderate' : 'Slow'}"><i style="left:${(Math.min(f.ready, LOADING_SCALE) / LOADING_SCALE * 100).toFixed(1)}%"></i></span>${ticks([[0, '0'], [41.67, '2.5'], [66.67, '4'], [100, '6s']])}`,
            f.video !== null ? `video ready at ${esc(loadingSeconds(f.video))}` : 'no video was ready yet');
    const start = Number(s.started_at), end = Math.max(Number(s.ended_at) || start, ...f.waits.map(w => w.at + w.ms));
    const span = Math.max(1, end - start), at = t => Math.min(100, Math.max(0, (t - start) / span * 100)).toFixed(2);
    const line = `<span class="loading-line" role="img" aria-label="${f.waits.length ? f.waits.map(w => `Waited ${loadingSeconds(w.ms)} at ${loadingClock(w.at - start)}`).join(', ') : 'No waiting'}">${f.waits.map(w => `<i style="left:${at(w.at)}%;width:${(w.ms / span * 100).toFixed(2)}%" title="${esc(`${loadingSeconds(w.ms)} at ${loadingClock(w.at - start)}`)}"></i>`).join('')}</span>${ticks([[0, '0:00'], [100, loadingClock(span)]])}`;
    const waitTile = !f.recorded
        ? tile('', 'Waiting', '', '', 'Measured from 18 Dec 2026')
        : tile(f.waitTone, 'Waiting', f.waits.length ? esc(loadingSeconds(f.waited)) : 'None', line,
            f.waits.length ? `the loader showed ${number(f.waits.length)} ${f.waits.length === 1 ? 'time' : 'times'}` : 'never saw the loader');
    return readyTile + waitTile;
}

function renderDetail(detail) {
    const s={...sessions.find(s=>s.id===selectedSessionId),...detail.session};
    const events=[...(detail.events||[])].sort((a,b)=>a.ts-b.ts);
    const snapshot=events.find(e=>e.action==='session_start')?.payload?.session||{};
    const seconds=events.filter(e=>e.action==='video_heartbeat').reduce((sum,e)=>sum+(Number(e.payload?.seconds)||0),0);
    const clicks=events.filter(e=>e.action==='outbound_click').length;
    const facts=[['Time on site',sessionDuration(s)],['Recorded watch',watchLabel(seconds)],['Projects opened',number(new Set(events.filter(e=>e.action==='video_view').map(e=>e.payload?.videoId === 'landing-video' ? 'landing' : e.payload?.videoId).filter(Boolean)).size)],['Link clicks',number(clicks)]];
    const markup=rows=>`<dl class="facts">${rows.map(([label,value])=>`<div><dt>${esc(label)}</dt><dd class="numeric">${esc(value)}</dd></div>`).join('')}</dl>`;
    const arrival = sourceLabel(s.referrer,s.landing_path);
    $('sessionDetail').innerHTML=`<section class="visit-summary" aria-label="Visit summary"><div class="dialog-hero"><div class="visit-browser-summary">${browserBadge(s.browser,s.os)}<span class="visit-platform"><strong>${esc(s.os||'Device not reported')}</strong><small>${esc(browserInfo(s.browser).name)}</small></span>${visitStatus(s)}</div><p class="arrival-time">${icon('clock')}${esc(stamp(s.started_at))}</p><p class="arrival-source">${channelIcon(arrival)}<span>${esc(arrival)}</span></p></div><p class="visit-sentence">${visitSentence(s,events,seconds,arrival)}</p>${markup(facts).replace('class="facts"','class="facts visit-metrics with-loading"').replace('</dl>',loadingTiles(s,events)+'</dl>')}${renderDeviceDetails(s,snapshot)}</section><div class="activity-heading"><div><h3>Visit journey</h3></div><span>${number(groupActivity(events).length)} steps · ${number(events.length)} records</span></div>${detail.eventsTruncated?'<p class="scope-note">Showing the first 400 events. These visit totals may be incomplete.</p>':''}<ol class="timeline journey-timeline">${renderActivity(events)}</ol>`;

}
async function fetchDetail(id) {
    detailController?.abort();
    selectedSessionId=id;
    const controller=detailController=new AbortController(), timeout=setTimeout(()=>controller.abort(),20000);
    $('sessionDetail').innerHTML='<p class="empty" role="status">Loading this visit...</p>';
    try {
        const detail=await api('/analytics/sessions/'+encodeURIComponent(id)+'?excludeLocal='+(excludeLocal?'1':'0'),controller.signal);
        if(selectedSessionId===id&&controller===detailController)renderDetail(detail);
    } catch(e) {
        if(controller!==detailController)return;
        if(e.auth){reportError(e);return;}
        $('sessionDetail').innerHTML='<div class="empty"><strong>Could not load this visit</strong><button class="soft-button" id="retryDetail">Retry</button></div>';
        $('retryDetail').onclick=()=>fetchDetail(id);
    } finally {clearTimeout(timeout);}
}
// The top of a visitor's panel: what they did across every visit, and what they wrote.
function guestOverview(group) {
    const visits = group.visits, first = visits[visits.length - 1];
    const projects = new Set(visits.flatMap(s => (s.path || []).map(canonicalClip)));
    const theirs = commentsBy(group.key);
    const liked = likedProjects(visits), place = guestPlace(visits);
    const facts = [['Visits', number(visits.length)], ['First came', shortWhen(first.started_at)], ['Projects', number(projects.size)], ['Likes', number(liked.length)], ['Comments', number(theirs.length)]];
    const list = theirs.slice(0, 3).map(c => `<li class="${c.status === 'hidden' ? 'is-deleted' : ''}"><p>${esc(c.text)}</p><span>${esc(PROJECT_SHORT[canonicalClip(c.videoId)] || clipName(c.videoId))} · ${esc(shortWhen(c.time))}${c.status === 'hidden' ? ' · Deleted' : ''}${commentLikes(c)}</span></li>`).join('');
    return `<section class="guest-overview" aria-label="Across all their visits"><p class="eyebrow">${visits.length > 1 ? `Across ${number(visits.length)} visits` : 'Their visit'}${place ? ` · <span class="guest-place" title="${esc(placeLabel(place))}${place.country ? '' : ' (from the time zone)'}">${esc(placeLabel(place))}</span>` : ''}</p><dl class="guest-facts">${facts.map(([k, v]) => `<div><dt>${esc(k)}</dt><dd class="numeric">${esc(v)}</dd></div>`).join('')}</dl>${projects.size ? `<p class="guest-projects">${[...projects].map(id => `<span class="project-chip">${projectMark(id)}<span>${esc(PROJECT_SHORT[id] || clipName(id))}</span></span>`).join('')}</p>` : ''}${theirs.length ? `<div class="guest-comments"><div class="guest-comments-head"><h3>What they wrote</h3><button class="text-button" data-open-person="${esc(group.key)}">${theirs.length > 3 ? `All ${number(theirs.length)} in Comments` : 'Open in Comments'}</button></div><ul>${list}</ul></div>` : ''}</section>`;
}
// The panel's heading: their name, and a pencil to give them your own. Renamed, the line above says who they were.
function showGuestName(group) {
    if (!group) return;
    stopRenaming(false);
    $('visitHeading').textContent = guestName(group);
    $('visitEyebrow').textContent = labels[group.key] ? `Was ${autoName(group)}` : 'Visitor journey';
    $('renameGuest').setAttribute('aria-label', labels[group.key] ? `Rename ${labels[group.key]}` : `Rename ${autoName(group)}`);
}
let renaming = null;
function startRenaming() {
    const group = guestGroups().find(g => g.key === selectedId); if (!group || renaming) return;
    renaming = group.key;
    const input = $('renameInput');
    input.value = labels[group.key] || '';
    input.placeholder = autoName(group);
    $('visitHeading').hidden = $('renameGuest').hidden = true;
    $('renameForm').hidden = false;
    $('visitDialog').classList.add('is-renaming');
    input.focus(); input.select();
}
// Ends renaming. With save, keeps what was typed (empty puts their own name back).
function stopRenaming(save) {
    if (!renaming) return;
    const key = renaming; renaming = null;
    $('renameForm').hidden = true;
    $('visitDialog').classList.remove('is-renaming');
    $('visitHeading').hidden = $('renameGuest').hidden = false;
    if (save) saveLabel(key, $('renameInput').value);
}
async function saveLabel(key, typed) {
    const label = typed.replace(/\s+/g, ' ').trim().slice(0, 40), before = labels[key];
    if ((label || undefined) === before) { refreshNames(); return; }
    if (label) labels[key] = label; else delete labels[key];
    refreshNames();
    try { await postAdmin('/analytics/labels', {visitorId: key, label}); }
    catch (error) { if (before) labels[key] = before; else delete labels[key]; refreshNames(); failed(error, 'save that name'); }
}
function openGuest(id, mode='push') {
    const group=guestGroups().find(guest=>guest.key===id);
    if(!group)return;
    if (!$('visitDialog').open) { returnFocus=document.activeElement; drawerKeys=(currentView==='visits'?filteredGuests():guestGroups()).map(g=>g.key); }
    selectedId=id;
    showGuestName(group);
    const index=drawerKeys.indexOf(id);
    $('previousGuest').disabled=index<=0; $('nextGuest').disabled=index<0||index>=drawerKeys.length-1;
    const count=group.visits.length, initial=(currentView==='visits' ? matchingVisits(group)[0] : null) || group.latest;
    $('visitDetail').innerHTML=guestOverview(group)+`<section class="guest-history" aria-label="Visitor history" ${count>1?'':'hidden'}>${count>1 && currentView==='visits' && (projectFilter||sourceFilter||$('deviceFilter').value) ? '' : ''}${activeGuestBadge(group)}${count>1?`<label class="session-label" for="guestSession">Visit history</label><select id="guestSession">${group.visits.map((s,i)=>`<option value="${esc(s.id)}" ${s.id===initial.id?'selected':''}>${esc(stamp(s.started_at))} · ${esc(sessionDuration(s))}${i===0?' · Latest':''}</option>`).join('')}</select>`:''}</section><div id="sessionDetail" aria-live="polite"></div>`;
    if (!$('visitDialog').open) $('visitDialog').showModal();
    window.AnalyticsSelect?.enhance($('visitDetail'));
    document.body.classList.add('detail-open'); $('visitDialog').scrollTop=0;
    if(mode!=='restore') history[mode==='replace'?'replaceState':'pushState']({rfVisit:id},'',location.href);
    if(mode==='push') $('closeVisit').focus({preventScroll:true});
    fetchDetail(initial.id);
}
function dismissDetail() {
    window.AnalyticsSelect?.close();
    detailController?.abort(); detailController=null; selectedId=''; selectedSessionId='';
    if ($('visitDialog').open) { $('visitDialog').close(); document.body.classList.remove('detail-open'); if(returnFocus?.isConnected)returnFocus.focus({preventScroll:true}); }
}
function closeGuest() {if(history.state?.rfVisit)history.back();else dismissDetail();}
function routeSnapshot() { return JSON.stringify([currentView,range,excludeLocal,projectFilter,sourceFilter,placeFilter,$('deviceFilter').value,$('visitType').value,$('visitorSearch').value,$('projectSort').value]); }
function syncNavLinks() { document.querySelectorAll('[data-view]').forEach(link=>{const url=new URL(location.href);url.hash=link.dataset.view;link.href=url.href;}); }
function writeRoute(mode='push') {
    const url=new URL(location.href);url.hash=currentView;
    for(const [key,value] of Object.entries({range,excludeLocal:excludeLocal?'1':'0',device:$('deviceFilter').value,type:$('visitType').value,q:$('visitorSearch').value,project:projectFilter,source:sourceFilter,place:placeFilter,sort:$('projectSort').value})) {
        if(value && !(key==='range'&&value==='all') && !(key==='sort'&&value==='seconds'))url.searchParams.set(key,value);else url.searchParams.delete(key);
    }
    if(url.href!==location.href)history[mode==='replace'?'replaceState':'pushState']({},'',url);
    // Native open-in-new-tab retains the date range and current filters too.
    syncNavLinks();
}
function readRoute() {
    const url=new URL(location.href), p=url.searchParams;
    excludeLocal=p.get('excludeLocal')!=='0';
    range=p.get('range')==='today'?'today':'all';
    $('deviceFilter').value=['phone','desktop','tablet'].includes(p.get('device'))?p.get('device'):'';
    $('visitType').value=['watched','returning','liked','commented','active'].includes(p.get('type'))?p.get('type'):'';
    $('visitorSearch').value=p.get('q')||'';projectFilter=p.get('project')||'';sourceFilter=p.get('source')?trafficLabel(p.get('source')):'';placeFilter=p.get('place')||'';
    $('projectSort').value=['website','seconds','views','average','likes','comments'].includes(p.get('sort'))?p.get('sort'):'seconds';
    window.AnalyticsSelect?.sync();
    setPeriod();setView(Object.hasOwn(viewMeta,url.hash.slice(1))?url.hash.slice(1):'overview',false,false);syncNavLinks();
}
// Each tab keeps its own scroll position when you come back to it from the tab bar.
const viewScroll = {};
// Comments: every one the worker has, newest first, read a page of 1,000 at a time. Loaded when the tab opens and on
// refresh. Tabs split them the way moderation needs: on the site, deleted, your own notes, and the people you blocked,
// each with its count under the current search, project and person. Rows show 50 at a time; more load as you scroll.
// Deleting takes a comment off the site and keeps it in Deleted, where it can be restored; nothing is erased for good.
// Each action happens at once with an Undo in a toast.
const COMMENT_PAGE = 50, UNDO_MS = 6000;  // the toast's time on screen
let comments = null, commentsError = '', commentPerson = '', commentLimit = COMMENT_PAGE, commentsLoading = 0;
let commentTab = 'visible', selecting = false, lastPicked = null, blocks = [];
const pickedComments = new Set();
async function loadBlocks() {
    try { blocks = (await api('/analytics/blocks')).blocks || []; renderComments(); } catch (_) {}
}
async function loadLabels() {
    try { labels = (await api('/analytics/labels')).labels || {}; refreshNames(); } catch (_) {}
}
// Everywhere a visitor's name shows: the lists, the comments and an open panel.
function refreshNames() {
    if (overview) { renderOverview(); renderVisits(); }
    renderComments();
    if ($('visitDialog').open && selectedId) showGuestName(guestGroups().find(g => g.key === selectedId));
}
async function loadComments() {
    const run = ++commentsLoading;
    loadBlocks();
    loadLabels();
    try {
        let all = [], next = '';
        for (let page = 0; page < 50; page++) {
            const body = await api('/analytics/comments' + (next ? '?before=' + encodeURIComponent(next) : ''));
            if (run !== commentsLoading) return;
            all = all.concat(body.comments || []);
            if (page === 0 || !body.next) { comments = all; commentsError = ''; renderComments(); }
            if (!body.next) break;
            next = body.next;
        }
        comments = all;
        if (overview) { renderOverview(); renderProjects(); renderVisits(); }
        const ids = new Set(comments.map(c => Number(c.id)));
        for (const id of pickedComments) if (!ids.has(id)) pickedComments.delete(id);
    } catch (error) { if (error.auth) return reportError(error); commentsError = error.message; }
    renderComments();
}
// Visitors' comments on the site between two times (the author's own and deleted ones left out).
function siteComments(from = periodStart(), to = Infinity, id = '') {
    return (comments || []).filter(c => !c.author && c.status !== 'hidden' && Number(c.time) >= from && Number(c.time) < to && (!id || canonicalClip(c.videoId) === id));
}
// The period before this one, for comparing: the same length, ending where this one starts.
function previousStart() {
    const start = periodStart(), span = range === 'today' ? 1 : PREVIOUS_SPAN[range];
    return span ? start - span * 86400000 : null;
}
function periodStart() {
    if (range === 'all') return 0;
    const start = new Date();
    if (range === 'today') start.setHours(0,0,0,0);
    else start.setDate(start.getDate() - (range === '30d' ? 30 : 7));
    return start.getTime();
}
const commenterLabel = c => c.author ? 'You' : ((c.visitorId && labels[c.visitorId]) || c.name || (c.guest ? 'Guest ' + number(c.guest) : c.visitorId && guestGroups().some(g => g.key === c.visitorId && localGuest(g)) ? 'Local' : 'Guest'));
const commenterKey = c => c.author ? 'author' : (c.visitorId || (c.name ? 'name:' + c.name.toLowerCase() : 'id:' + c.id));
const AVATAR_TONES = ['blue','purple','amber','sage','rose'];
function commenterMark(c, size = '') {
    if (c.author) return `<span class="comment-avatar is-author ${size}" aria-hidden="true">VS</span>`;
    const tone = AVATAR_TONES[(Number(c.guest) || [...commenterLabel(c)].reduce((h,ch)=>h+ch.charCodeAt(0),0)) % AVATAR_TONES.length];
    const letter = c.name ? c.name.trim()[0].toUpperCase() : 'G';
    return `<span class="comment-avatar tone-${tone} ${size}" aria-hidden="true">${esc(letter)}</span>`;
}
function dayLabel(ts) {
    const d = new Date(Number(ts)), now = new Date();
    const days = (new Date(now).setHours(0,0,0,0) - new Date(d).setHours(0,0,0,0)) / 864e5;
    if (days <= 0) return 'Today';
    if (days === 1) return 'Yesterday';
    return d.toLocaleDateString('en-US', {weekday: days < 7 ? 'long' : undefined, month: 'short', day: 'numeric', ...(d.getFullYear() !== now.getFullYear() ? {year: 'numeric'} : {})});
}
const tabOf = c => c.author ? 'mine' : c.status === 'hidden' ? 'deleted' : 'visible';
function commentFiltering() { return !!($('commentSearch').value.trim() || $('commentProject').value || commentPerson); }
// Everything in the period that passes search, project and person, before the tab is applied.
function matchingComments() {
    const from = periodStart(), query = $('commentSearch').value.trim().toLowerCase(), project = $('commentProject').value;
    return (comments || []).filter(c => Number(c.time) >= from && (!project || canonicalClip(c.videoId) === project)
        && (!commentPerson || commenterKey(c) === commentPerson)
        && (!query || [c.text, commenterLabel(c), clipName(c.videoId), PROJECT_SHORT[canonicalClip(c.videoId)] || ''].join(' ').toLowerCase().includes(query)));
}
// Newest first, or the most liked first (newest first among equals).
function orderComments(list) {
    return $('commentSort').value === 'liked' ? [...list].sort((a, b) => (Number(b.likes) || 0) - (Number(a.likes) || 0) || b.time - a.time || b.id - a.id) : list;
}
function filteredComments() { return orderComments(matchingComments().filter(c => tabOf(c) === commentTab)); }
function syncCommentProjects() {
    const select = $('commentProject'), chosen = select.value;
    const ids = [...new Set((comments || []).map(c => canonicalClip(c.videoId)))]
        .sort((a, b) => Object.keys(PROJECT_SHORT).indexOf(a) - Object.keys(PROJECT_SHORT).indexOf(b));
    const options = '<option value="">All projects</option>' + ids.map(id => `<option value="${esc(id)}">${esc(clipName(id))}</option>`).join('');
    if (select.dataset.options !== options) { select.innerHTML = options; select.dataset.options = options; select.value = ids.includes(chosen) ? chosen : ''; window.AnalyticsSelect?.rebuild(select); }
}
// A comment's likes from visitors: a heart and the count, only when there are some.
function commentLikes(c, dot = true) {
    const n = Number(c.likes) || 0;
    return n ? `${dot ? '<span class="comment-dot" aria-hidden="true">·</span>' : ''}<span class="comment-likes numeric" title="${n === 1 ? '1 like' : `${number(n)} likes`}">${icon('heart')}${number(n)}<span class="sr-only"> ${n === 1 ? 'like' : 'likes'}</span></span>` : '';
}
function commentRow(c) {
    const hidden = c.status === 'hidden', key = canonicalClip(c.videoId), id = Number(c.id), picked = pickedComments.has(id), who = commenterLabel(c);
    const time = new Date(Number(c.time));
    return `<article class="comment-row${picked ? ' is-picked' : ''}" data-row="${id}">
        <div class="comment-lead">${commenterMark(c)}<label class="comment-pick"><input type="checkbox" data-pick="${id}" ${picked ? 'checked' : ''}><span class="sr-only">Select the comment by ${esc(who)}</span></label></div>
        <div class="comment-main">
            <p class="comment-head"><button class="comment-who" data-person="${esc(commenterKey(c))}" title="All comments by ${esc(who)}">${esc(who)}</button>${c.blockId ? '<span class="comment-flag">Blocked</span>' : ''}<span class="comment-dot" aria-hidden="true">·</span><button class="comment-project" data-comment-project="${esc(key)}" title="Only comments on ${esc(clipName(c.videoId))}">${esc(PROJECT_SHORT[key] || clipName(c.videoId))}</button><span class="comment-dot" aria-hidden="true">·</span><time class="numeric" datetime="${time.toISOString()}" title="${esc(stamp(c.time))}">${esc(time.toLocaleTimeString('en-US', {hour: 'numeric', minute: '2-digit'}))}</time>${commentLikes(c)}</p>
            <p class="comment-text">${esc(c.text)}</p>
        </div>
        <div class="comment-actions">
            ${hidden ? `<button class="icon-button comment-act" data-act="show" data-id="${id}" aria-label="Restore the comment by ${esc(who)}" data-tip="Restore">${icon('restore')}</button>` : ''}
            ${hidden ? '' : `<button class="icon-button comment-act is-danger" data-act="hide" data-id="${id}" aria-label="Delete the comment by ${esc(who)}" data-tip="Delete">${icon('trash')}</button>`}
        </div>
    </article>`;
}
function renderTabs(matching) {
    const counts = {visible: 0, deleted: 0, mine: 0};
    for (const c of matching) counts[tabOf(c)]++;
    counts.blocked = blocks.length;
    for (const tab of $('commentTabs').querySelectorAll('[data-tab]')) {
        tab.setAttribute('aria-selected', String(tab.dataset.tab === commentTab));
        tab.tabIndex = tab.dataset.tab === commentTab ? 0 : -1;
        tab.querySelector('.tab-count').textContent = number(counts[tab.dataset.tab]);
    }
    return counts;
}
function renderPersonCard() {
    const card = $('commentPerson'), theirs = commentPerson ? (comments || []).filter(c => commenterKey(c) === commentPerson) : [];
    card.hidden = !theirs.length || commentTab === 'blocked';
    if (!theirs.length) { card.innerHTML = ''; return; }
    const c = theirs[0], hidden = theirs.filter(x => x.status === 'hidden').length, first = theirs[theirs.length - 1];
    const visits = !c.author && sessions.some(s => s.visitor_id === c.visitorId);
    card.innerHTML = `${commenterMark(c, 'is-large')}<div class="person-main"><strong>${esc(commenterLabel(c))}</strong><span>${number(theirs.length)} ${theirs.length === 1 ? 'comment' : 'comments'}${c.blockId ? ' · <em class="comment-flag">Blocked</em>' : ''}${hidden ? ` · ${number(hidden)} deleted` : ''} · first commented ${esc(/^[A-Z][a-z]+day$|^Today$|^Yesterday$/.test(dayLabel(first.time)) ? dayLabel(first.time).replace(/^(Today|Yesterday)$/, m => m.toLowerCase()) : 'on ' + dayLabel(first.time))}</span></div>
        <div class="person-actions">${visits ? `<button class="soft-button" data-guest="${esc(c.visitorId)}">${icon('visitors')}Visits</button>` : ''}${c.author ? '' : c.blockId ? `<button class="soft-button" data-person-act="unblock">${icon('block')}Unblock</button>` : `<button class="soft-button" data-person-act="block">${icon('block')}Block</button>`}${theirs.some(x => x.status === 'hidden') ? `<button class="soft-button" data-person-act="show">${icon('restore')}Restore all</button>` : ''}${theirs.some(x => x.status !== 'hidden') ? `<button class="soft-button is-danger" data-person-act="hide">${icon('trash')}Delete all</button>` : ''}<button class="icon-button" data-person-clear aria-label="Back to all comments">${icon('close')}</button></div>`;
}
function renderCommentBar(shown) {
    const bar = $('commentBar'), n = pickedComments.size;
    bar.hidden = !selecting && !n;
    $('commentList').classList.toggle('is-selecting', selecting || n > 0);
    $('selectComments').setAttribute('aria-pressed', String(selecting || n > 0));
    if (bar.hidden) return;
    const picked = (comments || []).filter(c => pickedComments.has(Number(c.id)));
    const allPicked = shown.length > 0 && shown.every(c => pickedComments.has(Number(c.id)));
    $('commentBarCount').textContent = n ? `${number(n)} selected` : 'Tap comments to select';
    $('pickAllComments').textContent = allPicked ? 'Select none' : `Select all ${number(shown.length)}`;
    $('pickAllComments').hidden = !shown.length;
    $('bulkShow').hidden = !picked.some(c => c.status === 'hidden');
    $('bulkDelete').hidden = !picked.some(c => c.status !== 'hidden');
}
// Ticking boxes updates rows in place, so focus and scroll stay put.
function syncPicks() {
    for (const box of $('commentList').querySelectorAll('[data-pick]')) {
        const on = pickedComments.has(Number(box.dataset.pick));
        box.checked = on; box.closest('.comment-row').classList.toggle('is-picked', on);
    }
    renderCommentBar(filteredComments());
}
const TAB_EMPTY = {visible: ['Nothing on the site', 'Comments visitors post show up here straight away.'], deleted: ['Nothing deleted', 'Comments you delete come off the site and wait here, in case you want one back.'], mine: ['No notes from you', 'Comments you post on the site as the author show up here.']};
const TAB_NAME = {visible: 'On the site', deleted: 'Deleted', mine: 'Your notes', blocked: 'Blocked'};
// The Blocked tab lists people, not comments: who, how many comments they have left, and Unblock.
function renderBlocks(list) {
    $('commentCount').textContent = blocks.length ? `${number(blocks.length)} ${blocks.length === 1 ? 'person' : 'people'} blocked` : '';
    if (!blocks.length) { list.innerHTML = '<div class="empty comment-empty"><strong>Nobody is blocked</strong>Block someone from their comment or their card. Their comments are deleted, and anything new they post goes straight to Deleted without telling them.</div>'; return; }
    list.innerHTML = '<div class="comment-group">' + blocks.map(b => `<article class="comment-row block-row">
        <div class="comment-lead"><span class="comment-avatar tone-rose" aria-hidden="true">${icon('block')}</span></div>
        <div class="comment-main"><p class="comment-head"><span class="comment-who">${esc(b.label || 'Someone')}</span></p>
            <p class="comment-text block-meta">${number(b.comments || 0)} ${Number(b.comments) === 1 ? 'comment' : 'comments'} · blocked ${esc(shortWhen(b.time))}${b.lastTime && b.lastTime > b.time ? ` · last tried ${esc(shortWhen(b.lastTime))}` : ''}</p></div>
        <div class="comment-actions is-shown"><button class="soft-button" data-unblock="${Number(b.id)}">Unblock</button></div>
    </article>`).join('') + '</div>';
}
function renderComments() {
    const list = $('commentList');
    if (!list) return;
    $('clearCommentSearch').hidden = !$('commentSearch').value;
    if (commentsError) { $('commentCount').textContent = ''; $('commentBar').hidden = true; $('moreComments').hidden = true; list.innerHTML = `<div class="empty"><strong>Could not load comments</strong>${esc(commentsError)}<br><button class="soft-button" id="retryComments">Try again</button></div>`; return; }
    if (!comments) { list.innerHTML = '<p class="empty" role="status">Loading comments…</p>'; return; }
    syncCommentProjects();
    $('commentTabs').closest('.comments-browser').classList.toggle('is-blocked-tab', commentTab === 'blocked');
    renderPersonCard();
    if (commentTab === 'blocked') { renderTabs(matchingComments()); $('commentBar').hidden = true; $('moreComments').hidden = true; return renderBlocks(list); }
    const matching = matchingComments(), counts = renderTabs(matching), shown = orderComments(matching.filter(c => tabOf(c) === commentTab)), filtering = commentFiltering();
    const people = new Set(shown.map(commenterKey)).size;
    $('commentCount').textContent = shown.length && !commentPerson ? `${number(shown.length)} ${shown.length === 1 ? 'comment' : 'comments'}${commentTab !== 'mine' ? ` from ${number(people)} ${people === 1 ? 'person' : 'people'}` : ''}` : '';
    $('clearCommentFilters').hidden = !($('commentSearch').value.trim() || $('commentProject').value);
    renderCommentBar(shown);
    $('moreComments').hidden = true;
    if (!shown.length) {
        const elsewhere = Object.keys(counts).filter(tab => tab !== commentTab && tab !== 'blocked' && counts[tab]);
        const hint = filtering && elsewhere.length ? `<br>${elsewhere.map(tab => `<button class="soft-button" data-tab-jump="${tab}">${number(counts[tab])} in ${TAB_NAME[tab]}</button>`).join(' ')}` : '';
        const [title, body] = filtering ? ['Nothing here matches', 'Try another tab, or clear the search.'] : periodStart() && (comments || []).some(c => tabOf(c) === commentTab) ? [TAB_EMPTY[commentTab][0] + ' in this period', 'Try a longer period above.'] : TAB_EMPTY[commentTab];
        list.innerHTML = `<div class="empty comment-empty"><strong>${esc(title)}</strong>${esc(body)}${hint}${filtering && !hint ? '<br><button class="soft-button" id="resetCommentFilters">Clear search</button>' : ''}</div>`;
        return;
    }
    let html = '', day = '';
    const byLikes = $('commentSort').value === 'liked';
    if (byLikes) html = '<div class="comment-group">', day = 'all';
    for (const c of shown.slice(0, commentLimit)) {
        const label = byLikes ? 'all' : dayLabel(c.time);
        if (label !== day) { html += `${day ? '</div>' : ''}<h3 class="comment-day">${esc(label)}</h3><div class="comment-group">`; day = label; }
        html += commentRow(c);
    }
    list.innerHTML = html + '</div>';
    const left = shown.length - commentLimit;
    $('moreComments').hidden = left <= 0;
    if (left > 0) $('moreComments').textContent = `Show ${number(Math.min(COMMENT_PAGE, left))} more`;
}

// The toast: what just happened, with Undo. One at a time; a new one replaces the old.
function toast(text, undo) {
    const box = $('commentToast');
    $('commentToastText').textContent = text;
    $('commentToastUndo').hidden = !undo;
    $('commentToastUndo').onclick = () => { hideToast(); undo(); };
    box.hidden = false; box.classList.remove('is-leaving');
    clearTimeout(toast.timer);
    toast.timer = setTimeout(hideToast, UNDO_MS);
}
function hideToast() { clearTimeout(toast.timer); const box = $('commentToast'); if (box.hidden) return; box.classList.add('is-leaving'); setTimeout(() => { if (box.classList.contains('is-leaving')) box.hidden = true; }, 180); }
function sendCommentAction(action, ids, keepalive = false) {
    return fetch(`${WORKER}/analytics/comments/bulk`, {method: 'POST', keepalive, headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify({ids: [...ids], action})})
        .then(response => { if (!response.ok) throw new Error(`The server answered ${response.status}.`); return response; });
}
function failed(error, what) { $('errorMessage').textContent = `Couldn't ${what}. ${error.message}`; $('errorBanner').hidden = false; }
const describe = n => n === 1 ? 'Comment' : `${number(n)} comments`;
function sortComments() { comments.sort((a, b) => b.time - a.time || b.id - a.id); }
async function commentAction(action, ids) {
    ids = [...new Set(ids.map(Number))];
    const set = new Set(ids), rows = comments.filter(c => set.has(Number(c.id)));
    if (!rows.length) return;
    ids.forEach(id => pickedComments.delete(id));
    if (!pickedComments.size) selecting = false;
    const before = new Map(rows.map(c => [Number(c.id), c.status])), status = action === 'hide' ? 'hidden' : 'visible';
    rows.forEach(c => { c.status = status; });
    renderComments();
    // The toast shows at once; the server catches up behind it. Undo waits for the first request before reversing it.
    const sent = sendCommentAction(action, ids);
    toast(action === 'hide' ? `${describe(rows.length)} deleted` : `${describe(rows.length)} restored`, async () => {
        rows.forEach(c => { c.status = before.get(Number(c.id)); }); renderComments();
        try { await sent; await sendCommentAction(action === 'hide' ? 'show' : 'hide', ids); }
        catch (error) { loadComments(); failed(error, 'undo that'); }
    });
    try { await sent; }
    catch (error) { hideToast(); rows.forEach(c => { c.status = before.get(Number(c.id)); }); renderComments(); failed(error, `${action === 'hide' ? 'delete' : 'restore'} ${rows.length === 1 ? 'that comment' : 'those comments'}`); }
}
async function postAdmin(path, body) {
    const response = await fetch(`${WORKER}${path}`, {method: 'POST', headers: {Authorization: `Bearer ${token}`, 'Content-Type': 'application/json'}, body: JSON.stringify(body)});
    if (!response.ok) throw new Error(`The server answered ${response.status}.`);
    return response.json();
}
// Block the person who wrote this comment. Their comments are deleted at once; Undo unblocks and restores them.
async function blockPerson(commentId) {
    const source = comments.find(c => Number(c.id) === Number(commentId));
    if (!source || source.author) return;
    const who = commenterLabel(source), key = commenterKey(source);
    toast(`Blocking ${who}…`);
    try {
        const {block, hiddenIds} = await postAdmin('/analytics/blocks', {commentId: Number(commentId)});
        const hidden = new Set(hiddenIds.map(Number));
        for (const c of comments) if (hidden.has(Number(c.id)) || commenterKey(c) === key) { c.blockId = block.id; if (hidden.has(Number(c.id))) c.status = 'hidden'; }
        blocks.unshift({...block, comments: comments.filter(c => c.blockId === block.id).length});
        renderComments();
        toast(`${who} is blocked${hidden.size ? ` and ${number(hidden.size)} ${hidden.size === 1 ? 'comment' : 'comments'} deleted` : ''}`, async () => {
            try {
                await postAdmin('/analytics/blocks/remove', {id: block.id});
                if (hidden.size) await sendCommentAction('show', hidden);
                for (const c of comments) if (c.blockId === block.id) { delete c.blockId; if (hidden.has(Number(c.id))) c.status = 'visible'; }
                blocks = blocks.filter(b => b.id !== block.id); renderComments();
                toast(`${who} is unblocked`);
            } catch (error) { failed(error, 'undo the block'); }
        });
    } catch (error) { hideToast(); failed(error, `block ${who}`); }
}
async function unblock(id) {
    id = Number(id);
    const label = blocks.find(b => b.id === id)?.label || comments.find(c => c.blockId === id) && commenterLabel(comments.find(c => c.blockId === id)) || 'They';
    try {
        await postAdmin('/analytics/blocks/remove', {id});
        for (const c of comments) if (c.blockId === id) delete c.blockId;
        blocks = blocks.filter(b => b.id !== id); renderComments();
        toast(`${label} is unblocked. Their deleted comments stay in Deleted`);
    } catch (error) { failed(error, `unblock ${label}`); }
}
function resetCommentPaging() { commentLimit = COMMENT_PAGE; }
function setCommentTab(tab, focus = false) { if (!TAB_NAME[tab]) return; commentTab = tab; if (tab === 'blocked') commentPerson = ''; resetCommentPaging(); pickedComments.clear(); renderComments(); if (focus) $('commentTabs').querySelector(`[data-tab="${tab}"]`).focus(); }
function clearCommentFilters() { $('commentSearch').value = ''; $('commentProject').value = ''; resetCommentPaging(); window.AnalyticsSelect?.sync(); renderComments(); }
function stopSelecting() { selecting = false; pickedComments.clear(); lastPicked = null; syncPicks(); }
let commentSearchTimer;
$('commentSearch').oninput = () => { clearTimeout(commentSearchTimer); commentSearchTimer = setTimeout(() => { resetCommentPaging(); renderComments(); }, 120); };
$('commentProject').onchange = () => { resetCommentPaging(); renderComments(); };
$('commentSort').onchange = () => { resetCommentPaging(); renderComments(); };
$('clearCommentSearch').onclick = () => { $('commentSearch').value = ''; resetCommentPaging(); renderComments(); $('commentSearch').focus(); };
$('clearCommentFilters').onclick = clearCommentFilters;
$('commentTabs').onclick = e => { const tab = e.target.closest('[data-tab]'); if (tab) setCommentTab(tab.dataset.tab); };
$('commentTabs').onkeydown = e => {
    const tabs = ['visible', 'deleted', 'mine', 'blocked'], i = tabs.indexOf(commentTab), step = {ArrowRight: 1, ArrowLeft: -1}[e.key];
    if (step) { e.preventDefault(); setCommentTab(tabs[(i + step + tabs.length) % tabs.length], true); }
};
$('selectComments').onclick = () => { if (selecting || pickedComments.size) stopSelecting(); else { selecting = true; syncPicks(); } };
$('moreComments').onclick = () => { commentLimit += COMMENT_PAGE; renderComments(); };
if (typeof IntersectionObserver === 'function') new IntersectionObserver(entries => { if (entries.some(e => e.isIntersecting) && !$('moreComments').hidden) $('moreComments').click(); }, {rootMargin: '600px'}).observe($('moreComments'));
$('pickAllComments').onclick = () => { const shown = filteredComments(), all = shown.every(c => pickedComments.has(Number(c.id))); shown.forEach(c => all ? pickedComments.delete(Number(c.id)) : pickedComments.add(Number(c.id))); syncPicks(); };
$('clearPicked').onclick = stopSelecting;
$('bulkShow').onclick = () => commentAction('show', [...pickedComments]);
$('bulkDelete').onclick = () => commentAction('hide', [...pickedComments]);
$('commentPerson').onclick = e => {
    if (e.target.closest('[data-person-clear]')) { commentPerson = ''; resetCommentPaging(); return renderComments(); }
    const guest = e.target.closest('[data-guest]'); if (guest) return openGuest(guest.dataset.guest);
    const act = e.target.closest('[data-person-act]');
    const theirs = act && comments.filter(c => commenterKey(c) === commentPerson);
    if (act && act.dataset.personAct === 'block') return blockPerson(theirs[0].id);
    if (act && act.dataset.personAct === 'unblock') return unblock(theirs.find(c => c.blockId).blockId);
    if (act) { commentAction(act.dataset.personAct, theirs.filter(c => (c.status === 'hidden') === (act.dataset.personAct === 'show')).map(c => c.id)); }
};
$('commentList').onclick = e => {
    const box = e.target.closest('[data-pick]');
    const row = !box && $('commentList').classList.contains('is-selecting') && !e.target.closest('button, a, label') && e.target.closest('[data-row]');
    if (box || row) {
        const id = Number(box ? box.dataset.pick : row.dataset.row), on = box ? box.checked : !pickedComments.has(id);
        // Shift-click picks every row between this one and the last one picked.
        if (e.shiftKey && lastPicked !== null) {
            const ids = filteredComments().slice(0, commentLimit).map(c => Number(c.id)), a = ids.indexOf(lastPicked), b = ids.indexOf(id);
            if (a > -1 && b > -1) ids.slice(Math.min(a, b), Math.max(a, b) + 1).forEach(x => on ? pickedComments.add(x) : pickedComments.delete(x));
        }
        on ? pickedComments.add(id) : pickedComments.delete(id);
        lastPicked = id;
        return syncPicks();
    }
    // Blocking is on the person's own view (their name opens it), not on each comment.
    const act = e.target.closest('[data-act]'); if (act) return commentAction(act.dataset.act, [act.dataset.id]);
    const off = e.target.closest('[data-unblock]'); if (off) return unblock(off.dataset.unblock);
    const person = e.target.closest('[data-person]'); if (person) { commentPerson = person.dataset.person; resetCommentPaging(); renderComments(); $('commentPerson').scrollIntoView?.({block: 'nearest', behavior: 'smooth'}); return; }
    const project = e.target.closest('[data-comment-project]'); if (project) { $('commentProject').value = project.dataset.commentProject; resetCommentPaging(); window.AnalyticsSelect?.sync(); renderComments(); return; }
    const jump = e.target.closest('[data-tab-jump]'); if (jump) return setCommentTab(jump.dataset.tabJump);
    if (e.target.closest('#resetCommentFilters')) return clearCommentFilters();
    if (e.target.closest('#retryComments')) { commentsError = ''; comments = null; renderComments(); loadComments(); }
};
document.addEventListener?.('keydown', e => { if (e.key === 'Escape' && currentView === 'comments' && (selecting || pickedComments.size) && !document.querySelector('dialog[open]')) stopSelecting(); });

function setView(next,focus=false,push=true,restore=false) {
    if(!Object.hasOwn(viewMeta,next))return;
    window.AnalyticsSelect?.close();
    const changed=currentView!==next;
    if(changed)viewScroll[currentView]=window.scrollY;
    currentView=next;
    for(const link of $('viewNav').querySelectorAll('[data-view]')) {const on=link.dataset.view===next;if(on)link.setAttribute('aria-current','page');else link.removeAttribute('aria-current');$('view-'+link.dataset.view).hidden=!on;}
    $('pageTitle').textContent=$('breadcrumb').textContent=$('mobileTitle').textContent=viewMeta[next][0];
    $('pageDescription').textContent=viewMeta[next][1];document.title=viewMeta[next][0]+' · ReelsFolio Analytics';
    if(push)writeRoute();
    if(next==='comments'&&token&&(changed||!comments))loadComments();
    if(changed)window.scrollTo({top:restore?viewScroll[next]||0:0,behavior:'instant'});
    if(focus)$('dashboardContent').focus({preventScroll:true});
}
async function unlock(secret) {
    token=secret.trim(); if(!token)throw new Error('Enter your dashboard password.');
    if(!await loadBoard())return;
    try {localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);($('remember').checked?localStorage:sessionStorage).setItem(TOKEN_KEY,token);} catch(_) {}
    $('gate').hidden=true; $('app').hidden=false; $('tokenInput').value='';
    loadComments();
    loadPush();
}
function lockRoom() {
    boardController?.abort();boardController=null;dismissDetail();
    if(history.state?.rfVisit)history.replaceState({},'',location.href);
    try {localStorage.removeItem(TOKEN_KEY);sessionStorage.removeItem(TOKEN_KEY);} catch(_) {}
    token='';overview=null;comments=null;sessions=[];totalVisits=0;lastUpdated=0;sessionsLoading=false;sessionsError='';totalLikes=null;
    $('gate').hidden=false;$('app').hidden=true;$('tokenInput').value='';$('gateError').textContent='';$('tokenInput').focus();
}
window.AnalyticsSelect?.enhance();
$('clearSearch').onclick=e=>{e.preventDefault();$('visitorSearch').value='';updateVisitorFilters();$('visitorSearch').focus();};
$('gateForm').onsubmit=async e=>{e.preventDefault();$('unlockBtn').disabled=true;$('unlockBtn').textContent='Opening...';$('gateError').textContent='';try{await unlock($('tokenInput').value);}catch(error){$('gateError').textContent=error.message;}finally{$('unlockBtn').disabled=false;$('unlockBtn').innerHTML='Open dashboard '+icon('arrow-right');}};
$('excludeLocal').onclick=()=>{excludeLocal=!excludeLocal;syncTrafficScope();writeRoute();loadBoard().catch(reportError);};
$('refreshBtn').onclick=$('retryBtn').onclick=()=>{loadBoard().catch(reportError);loadComments();};
$('lockBtn').onclick=$('lockMobile').onclick=lockRoom;
document.querySelector('.skip-link').onclick=e=>{e.preventDefault();$('dashboardContent').focus();};
$('ranges').onclick=e=>{const b=e.target.closest('[data-range]');if(!b||b.dataset.range===range)return;range=b.dataset.range;setPeriod();writeRoute();loadBoard().catch(reportError);};
$('viewNav').onclick=e=>{const link=e.target.closest('[data-view]');if(!link||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();
    // Tapping the tab you are on returns to its top, as in native apps.
    if(link.dataset.view===currentView){window.scrollTo({top:0,behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'instant':'smooth'});return;}
    setView(link.dataset.view,false,true,true);};
document.addEventListener('click',e=>{
    const toComments=e.target.closest('[data-project-comments],[data-open-person]');
    if(toComments){e.preventDefault();if(toComments.dataset.openPerson){if($('visitDialog').open)dismissDetail();openCommentsFor(toComments.dataset.openPerson);}else{commentPerson='';commentTab='visible';$('commentSearch').value='';$('commentProject').value=toComments.dataset.projectComments;resetCommentPaging();window.AnalyticsSelect?.sync();if(currentView==='comments')renderComments();else setView('comments');}return;}
    const go=e.target.closest('[data-go]'),project=e.target.closest('[data-project]'),source=e.target.closest('[data-source]'),place=e.target.closest('[data-place]'),session=e.target.closest('[data-session]'),clear=e.target.closest('[data-clear]');
    if(go){if(go.tagName==='A'&&(e.ctrlKey||e.metaKey||e.shiftKey||e.altKey))return;e.preventDefault();if(go.dataset.sort){$('projectSort').value=go.dataset.sort;window.AnalyticsSelect?.sync();renderProjects();}setView(go.dataset.go,true);}
    else if(project||source||place){clearVisitorFilters();projectFilter=project?.dataset.project||'';sourceFilter=source?.dataset.source||'';placeFilter=place?.dataset.place||'';guestVisible=PAGE;renderVisits();setView('visits',true);}
    else if(session)openGuest(session.dataset.session);
    else if(clear){if(clear.dataset.clear==='all')clearVisitorFilters();else if(clear.dataset.clear==='project')projectFilter='';else if(clear.dataset.clear==='place')placeFilter='';else sourceFilter='';updateVisitorFilters();$('visitorSearch').focus();}
});
$('projectSort').onchange=()=>{renderProjects();writeRoute('replace');};
$('deviceFilter').onchange=$('visitType').onchange=$('visitorSearch').oninput=updateVisitorFilters;
$('visitorTabs').onclick=e=>{const tab=e.target.closest('[data-visitor-tab]');if(!tab)return;$('visitType').value=tab.dataset.visitorTab;updateVisitorFilters();$('visitorTabs').querySelector(`[data-visitor-tab="${tab.dataset.visitorTab}"]`)?.focus();};
$('visitorTabs').onkeydown=e=>{const step={ArrowRight:1,ArrowLeft:-1}[e.key];if(!step)return;e.preventDefault();const tabs=[...$('visitorTabs').querySelectorAll('[data-visitor-tab]')],i=tabs.findIndex(t=>t.getAttribute('aria-selected')==='true');tabs[(i+step+tabs.length)%tabs.length].click();};
$('clearFilters').onclick=()=>{clearVisitorFilters();updateVisitorFilters();$('visitorSearch').focus();};
$('loadMore').onclick=()=>{const old=Math.min(guestVisible,filteredGuests().length);guestVisible+=PAGE;renderVisits();$('visits').querySelectorAll('[data-session]')[old]?.focus({preventScroll:true});};
$('visitDetail').onchange=e=>{if(e.target.id==='guestSession')fetchDetail(e.target.value);};
$('previousGuest').onclick=()=>openGuest(drawerKeys[drawerKeys.indexOf(selectedId)-1],'replace');
$('nextGuest').onclick=()=>openGuest(drawerKeys[drawerKeys.indexOf(selectedId)+1],'replace');
$('closeVisit').onclick=closeGuest;$('visitDialog').oncancel=e=>{e.preventDefault();if(renaming){stopRenaming(false);$('renameGuest').focus();return;}closeGuest();};
$('renameGuest').onclick=startRenaming;
$('renameForm').onsubmit=e=>{e.preventDefault();stopRenaming(true);$('renameGuest').focus();};
$('renameInput').onkeydown=e=>{if(e.key==='Escape'){e.preventDefault();e.stopPropagation();stopRenaming(false);$('renameGuest').focus();}};
$('renameInput').onblur=e=>{if(renaming&&!$('renameForm').contains(e.relatedTarget))stopRenaming(true);};
$('visitDialog').onclick=e=>{if(e.target!==$('visitDialog'))return;const r=e.target.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)closeGuest();};
window.addEventListener('popstate',async()=>{
    const oldRange=range, oldExcludeLocal=excludeLocal, oldRoute=routeSnapshot();dismissDetail();readRoute();
    if(!token||!overview)return;
    if(oldRange!==range || oldExcludeLocal!==excludeLocal){try{await loadBoard();}catch(e){reportError(e);}}
    else if(oldRoute!==routeSnapshot()){guestVisible=PAGE;renderAll();}
    if(history.state?.rfVisit)openGuest(history.state.rfVisit,'restore');
});
document.addEventListener('visibilitychange',()=>{if(!document.hidden&&lastUpdated)$('freshness').textContent=relativeUpdate(lastUpdated);});
readRoute();
const url=new URL(location.href), urlSecret=url.searchParams.get('token')||url.searchParams.get('password');
if(urlSecret){url.searchParams.delete('token');url.searchParams.delete('password');history.replaceState({},'',url.pathname+url.search+url.hash);}
readRoute();
if(urlSecret||token){$('unlockBtn').disabled=true;$('unlockBtn').textContent='Opening...';unlock(urlSecret||token).catch(error=>{$('gateError').textContent=error.message;}).finally(()=>{$('unlockBtn').disabled=false;$('unlockBtn').innerHTML='Open dashboard '+icon('arrow-right');});}

// Expire badges locally; presence adds no network requests or tracking events.
setInterval(()=>{if(!document.hidden&&!$('app').hidden){syncActiveGuests();if(currentView==='visits'&&$('visitType').value==='active'&&!$('visitDialog').open&&overview)renderVisits();}},15000);
document.addEventListener('visibilitychange',()=>{if(!document.hidden)syncActiveGuests();});

// The date toolbar gets a backing only after it sticks, so it does not cut
// a rectangular hole through the foliage at the top of the page.
const filterObserver = new IntersectionObserver(([entry]) => {
    document.querySelector('.filter-bar').classList.toggle('is-stuck', !entry.isIntersecting && entry.boundingClientRect.top < 0);
});
filterObserver.observe($('filterAnchor'));

setInterval(()=>{ if (lastUpdated && !document.hidden && /^Updated/.test($('freshness').textContent)) $('freshness').textContent = relativeUpdate(lastUpdated); }, 30000);

// ---- Notifications on this device ----
// The bell in the header switches this device on for new comments and for likes (gathered every ten minutes by the
// worker). The service worker (analytics-sw.js, scoped to this page alone) shows them and opens the dashboard.
const pushable = 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const onIos = /iPhone|iPad|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
const installed = matchMedia('(display-mode: standalone)').matches || navigator.standalone === true;
const push = {device: null, publicKey: '', busy: false, note: ''};
const swReady = pushable ? navigator.serviceWorker.register('analytics-sw.js', {scope: './analytics.html', updateViaCache: 'none'})
    .catch(error => { console.warn('Service worker', error); return null; }) : Promise.resolve(null);
if (pushable) navigator.serviceWorker.addEventListener('message', event => {
    const target = event.data && event.data.open;
    if (target && new URL(target).pathname === location.pathname) { location.hash = new URL(target).hash; }
});
const keyBytes = text => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)), c => c.charCodeAt(0));

function renderPush() {
    const on = push.device || {comments: false, likes: false};
    for (const row of $('notifyPanel').querySelectorAll('[data-push]')) {
        row.setAttribute('aria-checked', String(!!on[row.dataset.push]));
        row.setAttribute('aria-disabled', String(push.busy || !pushable));
    }
    $('notifyBtn').classList.toggle('is-on', !!push.device);
    $('notifyTest').hidden = !push.device;
    let note = push.note;
    if (!note && !pushable) note = onIos && !installed ? 'On iPhone, add the dashboard to your Home Screen, open it from there and switch this on.' : 'This browser can’t show notifications.';
    else if (!note && Notification.permission === 'denied') note = 'Notifications are blocked for this site. Allow them in the browser’s site settings.';
    $('notifyNote').textContent = note;
    $('notifyNote').hidden = !note;
}

async function currentSubscription() {
    const registration = await swReady;
    return registration ? registration.pushManager.getSubscription() : null;
}

async function loadPush() {
    push.note = '';
    renderPush();
    if (!pushable || !token) return;
    try {
        const subscription = await currentSubscription();
        const status = await api('/analytics/push' + (subscription ? '?endpoint=' + encodeURIComponent(subscription.endpoint) : ''));
        push.publicKey = status.publicKey;
        push.device = subscription ? status.device : null;
    } catch (error) { push.note = 'Couldn’t check notifications. ' + error.message; }
    renderPush();
}

async function setPush(kind, wanted) {
    if (push.busy || !pushable) return;
    const next = {...(push.device || {comments: false, likes: false}), [kind]: wanted};
    push.busy = true; push.note = ''; renderPush();
    try {
        let subscription = await currentSubscription();
        if (!next.comments && !next.likes) {
            if (subscription) { await postAdmin('/analytics/push/unsubscribe', {endpoint: subscription.endpoint}); await subscription.unsubscribe(); }
            push.device = null;
        } else {
            if (Notification.permission !== 'granted' && await Notification.requestPermission() !== 'granted') {
                push.note = Notification.permission === 'denied' ? '' : 'Allow notifications to switch this on.';
                return;
            }
            if (!push.publicKey) push.publicKey = (await api('/analytics/push')).publicKey;
            const registration = await swReady;
            if (!registration) throw new Error('The service worker did not start.');
            subscription = subscription || await registration.pushManager.subscribe({userVisibleOnly: true, applicationServerKey: keyBytes(push.publicKey)});
            push.device = (await postAdmin('/analytics/push/subscribe', {subscription: subscription.toJSON(), ...next})).device;
        }
    } catch (error) {
        push.note = 'Couldn’t change that. ' + error.message;
    } finally { push.busy = false; renderPush(); }
}

function placeNotifyPanel() {
    const button = $('notifyBtn').getBoundingClientRect(), panel = $('notifyPanel');
    const width = Math.min(300, innerWidth - 24);
    panel.style.width = width + 'px';
    panel.style.top = Math.round(button.bottom + 8) + 'px';
    panel.style.left = Math.round(Math.max(12, Math.min(button.right - width, innerWidth - width - 12))) + 'px';
}
$('notifyPanel').addEventListener('beforetoggle', event => {
    const opening = event.newState === 'open';
    $('notifyBtn').setAttribute('aria-expanded', String(opening));
    if (opening) { placeNotifyPanel(); loadPush(); }
});
$('notifyPanel').addEventListener('click', event => {
    const row = event.target.closest('[data-push]');
    if (row) setPush(row.dataset.push, row.getAttribute('aria-checked') !== 'true');
});
$('notifyTest').onclick = async () => {
    push.note = 'Sending…'; renderPush();
    try {
        const subscription = await currentSubscription();
        const result = await postAdmin('/analytics/push/test', {endpoint: subscription && subscription.endpoint});
        push.note = result.ok ? 'Sent. It should arrive in a few seconds.' : `The push service answered ${result.status}.`;
    } catch (error) { push.note = 'Couldn’t send it. ' + error.message; }
    renderPush();
};
addEventListener('resize', () => { if ($('notifyPanel').matches(':popover-open')) placeNotifyPanel(); });
renderPush();
