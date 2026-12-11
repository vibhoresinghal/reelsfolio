const {test} = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const crypto = require('node:crypto');
const vm = require('node:vm');

const read = name => fs.readFileSync(require.resolve('../' + name), 'utf8').replace(/\r\n/g, '\n');
const page = read('index.html');
const videos = JSON.parse(read('videos.json'));
const links = videos.tabs.flatMap(tab => tab.videos).filter(video => video.link?.popup);

test('every popup link names its chapters as case studies on the same site', () => {
    assert.ok(links.length >= 2);
    for (const video of links) {
        assert.equal(video.link.icon, 'zoom', `${video.id}: a popup link shows the zoom icon`);
        assert.ok(Array.isArray(video.link.chapters) && video.link.chapters.length, `${video.id}: chapters`);
        assert.equal(video.link.chapters[0].url, video.link.url, `${video.id}: the plain link is the first chapter`);
        for (const chapter of video.link.chapters) {
            assert.ok(chapter.title, `${video.id}: every chapter has a title`);
            // Same site as the reels, so the popup can tidy the page it shows.
            assert.match(chapter.url, /^https:\/\/vibhoresinghal\.com\/case-studies\/[a-z0-9-]+\/$/);
        }
    }
});

test('both the desktop button and the phone panel link carry what the popup needs', () => {
    for (const [cls, name] of [['content-link', 'video'], ['info-panel-link', 'videoData']]) {
        const start = page.indexOf(`<a class="${cls}" \${${name}.link.popup ? \`role="button" tabindex="0" data-href="\${${name}.link.url}"\``);
        assert.notEqual(start, -1, `${cls}: a popup link is a button with no href, so no address shows on hover`);
        const tag = page.slice(start, page.indexOf('target="_blank"', start));
        assert.match(tag, /data-case-popup="\$\{encodeURIComponent\(JSON\.stringify\(/);
        assert.match(tag, /data-case-label=/);
        assert.match(tag, /data-case-video=/);
    }
    assert.match(page, /<script defer src="case-popup\.js\?v=\d+"><\/script>/);
    assert.match(page, /<link rel="stylesheet" href="case-popup\.css\?v=\d+">/);
});

test('opening the popup is not counted as a click away from the site', () => {
    const start = page.indexOf("const link = event.target.closest('.landing-action, .content-link');");
    const handler = page.slice(start, page.indexOf("trackEvent('outbound_click'", start));
    assert.match(handler, /hasAttribute\('data-case-popup'\)[^\n]*return;/);
});

test('videos.json is loaded by version, and the version moves when the file does', () => {
    const preload = page.match(/<link rel="preload" href="videos\.json\?v=(\d+)" as="fetch"/);
    const fetched = page.match(/fetch\('videos\.json\?v=(\d+)'\)/);
    assert.ok(preload && fetched, 'both the preload and the fetch name a version');
    assert.equal(preload[1], fetched[1], 'the preload and the fetch must name the same version, or the file loads twice');
    // Changed videos.json? Bump ?v= in both places in index.html, then record the new pair here.
    const recorded = {version: '10', digest: '6d88f935825763aa'};
    const digest = crypto.createHash('sha256').update(read('videos.json')).digest('hex').slice(0, 16);
    if (digest !== recorded.digest) {
        assert.notEqual(fetched[1], recorded.version, 'videos.json changed but index.html still loads the old ?v=: visitors would keep stale data');
        assert.fail(`videos.json changed: record {version: '${fetched[1]}', digest: '${digest}'} in this test`);
    }
    assert.equal(fetched[1], recorded.version);
});

test('the popup script parses and only reports through the page\'s own tracker', () => {
    const source = read('case-popup.js');
    assert.doesNotThrow(() => new vm.Script(source));
    assert.match(source, /window\.trackEvent\?\.\(action, data\)/);
    for (const action of ['case_open', 'case_chapter', 'case_close']) assert.ok(source.includes(`report('${action}'`), action);
    assert.doesNotMatch(source, /sendBeacon|workers\.dev/);
});

test('a case study can be linked to by name, and the page has a share preview', () => {
    const slugs = links.map(video => video.link.slug);
    assert.ok(slugs.every(slug => /^[a-z][a-z0-9-]*$/.test(slug || '')), 'every popup link has a plain slug');
    assert.equal(new Set(slugs).size, slugs.length, 'slugs are unique');
    assert.match(page, /data-case-slug=/);
    for (const property of ['og:title', 'og:description', 'og:image', 'og:url']) assert.match(page, new RegExp(`<meta property="${property}" content="[^"]+">`));
    assert.match(page, /<meta name="twitter:card" content="summary_large_image">/);
    assert.ok(fs.existsSync(require.resolve('../assets/og.png')));
});
