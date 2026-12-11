#!/usr/bin/env node
// Makes the small cover image (the opening frame) for every video in videos.json.
//
//   node scripts/make-posters.mjs            make covers that are missing or out of date
//   node scripts/make-posters.mjs --force    remake every cover
//   node scripts/make-posters.mjs --check    change nothing; exit 1 if a cover is missing
//
// It also writes each cover's path into videos.json and, when videos.json has
// changed, bumps its ?v= in index.html and records the new pair in the test.
// See AGENTS.md, "Adding or changing a video".

import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const at = (...parts) => join(root, ...parts);
const force = process.argv.includes('--force');
const checkOnly = process.argv.includes('--check');

// Longest side in pixels and JPEG quality, tried in order until a cover is
// under MAX_BYTES. Most covers land at 20-70 KB on the first step.
const ENCODE_STEPS = [[1440, 50], [1280, 45], [1080, 40], [960, 35]];
const MAX_BYTES = 100 * 1024;
const POSTER_DIR = 'assets/posters';
const MANIFEST = `${POSTER_DIR}/posters.json`;

// Same mapping as R2_MEDIA_ORIGINS in index.html: offices block *.r2.dev.
const MEDIA_ORIGINS = { 'pub-a6a75e45309c4da7bb1fb6c3aea78409.r2.dev': 'video.vibhoresinghal.com' };
function fetchUrl(src) {
    const url = new URL(src);
    if (MEDIA_ORIGINS[url.host]) url.host = MEDIA_ORIGINS[url.host];
    return url.toString();
}

// One cover per video file, named after the file: "Delhi in a lapse.mp4" -> delhi-in-a-lapse.jpg
function slugFor(src) {
    const name = decodeURIComponent(new URL(src).pathname.split('/').pop()).replace(/\.[a-z0-9]+$/i, '');
    return name.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'video';
}

function has(command) {
    try { execFileSync('which', [command], { stdio: 'ignore' }); return true; } catch { return false; }
}

async function etagOf(url) {
    try {
        const response = await fetch(url, { method: 'HEAD' });
        return response.ok ? (response.headers.get('etag') || response.headers.get('content-length') || '') : '';
    } catch { return ''; }
}

function makeCover(url, outFile) {
    const work = mkdtempSync(join(tmpdir(), 'poster-'));
    const frame = join(work, 'frame.png');
    const useFfmpeg = has('ffmpeg');
    try {
        if (useFfmpeg) {
            execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', url, '-frames:v', '1', frame], { stdio: ['ignore', 'ignore', 'inherit'] });
        } else if (process.platform === 'darwin' && has('swift') && has('sips')) {
            execFileSync('swift', [at('scripts/poster-frame.swift'), url, frame], { stdio: ['ignore', 'ignore', 'ignore'] });
        } else {
            throw new Error('Needs ffmpeg, or macOS with the Xcode command line tools (swift and sips).');
        }
        // Detailed footage compresses badly, so step down until the cover is small enough.
        for (const [side, quality] of ENCODE_STEPS) {
            if (!useFfmpeg || has('sips')) {
                execFileSync('sips', ['-Z', String(side), '-s', 'format', 'jpeg', '-s', 'formatOptions', String(quality),
                    frame, '--out', outFile], { stdio: 'ignore' });
            } else {
                // ffmpeg's JPEG scale runs 2 (best) to 31; this maps 50 -> 9, 40 -> 12.
                const q = String(Math.round(2 + (100 - quality) * 0.17));
                execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', frame,
                    '-vf', `scale=w=${side}:h=${side}:force_original_aspect_ratio=decrease`, '-q:v', q, outFile], { stdio: ['ignore', 'ignore', 'inherit'] });
            }
            if (statSync(outFile).size <= MAX_BYTES) break;
        }
    } finally {
        rmSync(work, { recursive: true, force: true });
    }
}

// videos.json is hand-formatted, so the cover line is inserted as text rather
// than re-serialising the whole file.
function writePosterField(text, key, src, posterKey, posterPath) {
    const escaped = src.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const line = new RegExp(`^([ \\t]*)"${key}": "${escaped}",?[ \\t]*\\n(?:[ \\t]*"${posterKey}": "[^"]*",?[ \\t]*\\n)?`, 'gm');
    return text.replace(line, (match, indent) => `${indent}"${key}": "${src}",\n${indent}"${posterKey}": "${posterPath}",\n`);
}

function syncVideosVersion() {
    const testFile = at('tests/case-popup.test.cjs');
    const test = readFileSync(testFile, 'utf8');
    const recorded = test.match(/const recorded = \{version: '(\d+)', digest: '([0-9a-f]+)'\};/);
    if (!recorded) throw new Error('Could not find the recorded videos.json version in tests/case-popup.test.cjs');
    const digest = createHash('sha256').update(readFileSync(at('videos.json'))).digest('hex').slice(0, 16);
    if (digest === recorded[2]) return null;
    const next = String(Number(recorded[1]) + 1);
    const page = readFileSync(at('index.html'), 'utf8');
    const bumped = page
        .replace(/(<link rel="preload" href="videos\.json\?v=)\d+(" as="fetch")/, `$1${next}$2`)
        .replace(/(fetch\('videos\.json\?v=)\d+('\))/, `$1${next}$2`);
    if (bumped === page) throw new Error('Could not find videos.json?v= in index.html');
    writeFileSync(at('index.html'), bumped);
    writeFileSync(testFile, test.replace(recorded[0], `const recorded = {version: '${next}', digest: '${digest}'};`));
    return next;
}

const data = JSON.parse(readFileSync(at('videos.json'), 'utf8'));
const entries = [];
if (data.landingSection?.profileVideo) {
    entries.push({ label: 'intro', key: 'profileVideo', posterKey: 'profilePoster', src: data.landingSection.profileVideo, current: data.landingSection.profilePoster });
}
for (const tab of data.tabs || []) {
    for (const video of tab.videos || []) {
        if (video.src) entries.push({ label: video.id, key: 'src', posterKey: 'poster', src: video.src, current: video.poster });
    }
}

mkdirSync(at(POSTER_DIR), { recursive: true });
const manifest = existsSync(at(MANIFEST)) ? JSON.parse(readFileSync(at(MANIFEST), 'utf8')) : {};
let videosText = readFileSync(at('videos.json'), 'utf8');
const done = new Map();
const missing = [];
let made = 0;

for (const entry of entries) {
    const slug = slugFor(entry.src);
    const posterPath = `${POSTER_DIR}/${slug}.jpg`;
    if (!done.has(entry.src)) {
        const url = fetchUrl(entry.src);
        const exists = existsSync(at(posterPath));
        if (checkOnly) {
            if (!exists || entry.current !== posterPath) missing.push(`${entry.label}: ${posterPath}`);
            done.set(entry.src, posterPath);
            continue;
        }
        const etag = await etagOf(url);
        const known = manifest[slug];
        const stale = !exists || !known || known.src !== entry.src || (etag && known.etag !== etag);
        if (force || stale) {
            process.stdout.write(`making ${posterPath} ... `);
            makeCover(url, at(posterPath));
            manifest[slug] = { src: entry.src, etag };
            made += 1;
            console.log(`${Math.round(statSync(at(posterPath)).size / 1024)} KB`);
        }
        done.set(entry.src, posterPath);
    } else if (checkOnly && entry.current !== posterPath) {
        missing.push(`${entry.label}: ${posterPath}`);
    }
    if (!checkOnly && entry.current !== posterPath) {
        videosText = writePosterField(videosText, entry.key, entry.src, entry.posterKey, posterPath);
    }
}

if (checkOnly) {
    if (missing.length) {
        console.error(`Covers missing or not recorded in videos.json:\n  ${missing.join('\n  ')}\nRun: node scripts/make-posters.mjs`);
        process.exit(1);
    }
    console.log(`All ${done.size} videos have a cover.`);
    process.exit(0);
}

// Forget covers for videos that are no longer listed.
const liveSlugs = new Set([...done.keys()].map(slugFor));
for (const slug of Object.keys(manifest)) if (!liveSlugs.has(slug)) delete manifest[slug];

writeFileSync(at(MANIFEST), JSON.stringify(manifest, null, 4) + '\n');
if (videosText !== readFileSync(at('videos.json'), 'utf8')) {
    JSON.parse(videosText);
    writeFileSync(at('videos.json'), videosText);
}
// The intro's cover is preloaded by name in the page head; keep that name current.
const introSrc = data.landingSection?.profileVideo;
if (introSrc) {
    const page = readFileSync(at('index.html'), 'utf8');
    const preload = /(<link rel="preload" href=")assets\/posters\/[^"]+(" as="image" type="image\/jpeg" fetchpriority="high">)/;
    if (!preload.test(page)) throw new Error('Could not find the intro cover preload in index.html');
    const next = page.replace(preload, `$1${done.get(introSrc)}$2`);
    if (next !== page) writeFileSync(at('index.html'), next);
}
const version = syncVideosVersion();
console.log(`${made} cover(s) made, ${done.size} video file(s) covered.` + (version ? ` videos.json is now v=${version}.` : ''));
