const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(root, file), 'utf8');
const data = JSON.parse(read('videos.json'));
const page = read('index.html');
const fix = 'Run: node scripts/make-posters.mjs';

const entries = [{id: 'intro', src: data.landingSection.profileVideo, poster: data.landingSection.profilePoster}];
for (const tab of data.tabs) for (const video of tab.videos) entries.push({id: video.id, src: video.src, poster: video.poster});

test('every video has a small cover image on disk', () => {
    for (const entry of entries) {
        assert.ok(entry.poster, `${entry.id} has no cover in videos.json. ${fix}`);
        const file = path.join(root, entry.poster);
        assert.ok(fs.existsSync(file), `${entry.poster} is missing. ${fix}`);
        const kb = fs.statSync(file).size / 1024;
        assert.ok(kb <= 120, `${entry.poster} is ${Math.round(kb)} KB; covers should stay under 120 KB. ${fix} --force`);
    }
});

test('each cover was made from the video it is listed against', () => {
    const manifest = JSON.parse(read('assets/posters/posters.json'));
    for (const entry of entries) {
        const slug = path.basename(entry.poster, '.jpg');
        assert.equal(manifest[slug] && manifest[slug].src, entry.src, `${entry.id}'s cover was made from a different video. ${fix}`);
    }
});

test('the page preloads the intro cover and draws a cover under every reel', () => {
    const preload = page.match(/<link rel="preload" href="(assets\/posters\/[^"]+)" as="image" type="image\/jpeg" fetchpriority="high">/);
    assert.ok(preload, 'the intro cover is preloaded in the page head');
    assert.equal(preload[1], data.landingSection.profilePoster, `the preload names a different cover from videos.json. ${fix}`);
    assert.match(page, /landing\.profilePoster \? `<img class="landing-poster"/);
    assert.match(page, /video\.poster \? `<img class="video-poster"/);
});
