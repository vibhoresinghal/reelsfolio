/* Visitor comments: beside each reel on desktop, in the project sheet on phones.
   Comments live in the ReelsFolio worker (cloudflare-worker.js, table `comments`): every reel's comments come in
   one request, and a new one goes live as soon as it is posted. The dashboard can hide one afterwards.
   Styles are in comments.css. */
(() => {
    'use strict';
    // On this machine only, localStorage 'reelfolio.worker' can point at a worker running locally.
    const LOCAL = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
    const WORKER = (LOCAL && (() => { try { return localStorage.getItem('reelfolio.worker'); } catch (_) { return null; } })())
        || 'https://reelsfolio-likes.vibhoresinghal.workers.dev';
    // A trial: a comments button in the desktop button stack that shows and hides the comments, as on Instagram's
    // web reels. They start closed. Set to false to take the button away; the comments then always show.
    const COMMENTS_TOGGLE = true;
    const NAME_KEY = 'reelfolio.comments.name';
    const MINE_KEY = 'reelfolio.comments.mine';
    const LIKES_KEY = 'reelfolio.comments.likes';
    const MAX = 160, NAME_MAX = 24;

    // The analytics visitor id, so a comment joins that visitor's story in the dashboard and keeps one avatar.
    function visitorId() {
        try {
            let id = localStorage.getItem('rf_vid');
            if (!id) {
                id = (crypto.randomUUID && crypto.randomUUID()) || `v-${Date.now()}-${Math.random().toString(16).slice(2)}`;
                localStorage.setItem('rf_vid', id);
            }
            return id;
        } catch (_) { return ''; }
    }
    // Comments this browser posted in the last ten minutes: shown even if the list it fetched was cached from before.
    const mine = () => { try { return (JSON.parse(localStorage.getItem(MINE_KEY)) || []).filter(c => Date.now() - c.time < 600000); } catch (_) { return []; } };
    const remember = comment => { try { localStorage.setItem(MINE_KEY, JSON.stringify([...mine(), comment].slice(-20))); } catch (_) { /* optional */ } };

    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const sendIcon = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5 12l7-7 7 7"/></svg>';

    function ago(time) {
        const s = Math.max(0, (Date.now() - time) / 1000);
        if (s < 60) return 'just now';
        if (s < 3600) return Math.floor(s / 60) + 'm ago';
        if (s < 86400) return Math.floor(s / 3600) + 'h ago';
        return Math.floor(s / 86400) + 'd ago';
    }

    // Avatars: one of 22 shapes from coolshapes, filled with a two-colour gradient drawn in the page's own dither.
    // The visitor's name picks it (or, unnamed, a seed the worker makes from their visitor id), so the same person
    // keeps the same badge. Colours are the muted ones of the notes' icons.
    // Ten lively hues, a notch calmer than full brightness so they sit with the dark pills.
    const PALETTE = ['#d86263', '#d88b43', '#d8b35f', '#6eb57b', '#30a99f', '#48adce', '#547cda', '#886fda', '#b462da', '#d8629e'];
    const mixHex = (a, b, t) => {
        const parts = h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16));
        const A = parts(a), B = parts(b);
        return '#' + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, '0')).join('');
    };
    function hash(text) {
        let h = 2166136261;
        for (let i = 0; i < text.length; i++) { h ^= text.charCodeAt(i); h = Math.imul(h, 16777619); }
        return h >>> 0;
    }
    function rng(seed) {
        let a = seed || 1;
        return () => { a = Math.imul(a ^ (a >>> 15), a | 1); a ^= a + Math.imul(a ^ (a >>> 7), a | 61); return ((a ^ (a >>> 14)) >>> 0) / 4294967296; };
    }
    const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
    // Shape outlines from coolshapes (https://coolshap.es, MIT License, Copyright (c) 2024 Coolshapes), in their
    // 200 by 200 box. Only the outlines are used; the fill is ours.
    const COOLSHAPES = {"ellipse-1":[["M0 100C0 44.772 44.772 0 100 0s100 44.772 100 100-44.772 100-100 100S0 155.228 0 100z","evenodd"]],"ellipse-2":[["M100 72c-15.464 0-28 12.536-28 28s12.536 28 28 28 28-12.536 28-28-12.536-28-28-28zM0 100C0 44.772 44.772 0 100 0s100 44.772 100 100-44.772 100-100 100S0 155.228 0 100z","evenodd"]],"ellipse-4":[["M149.999 50c0 27.614-22.386 50-50 50s-50-22.386-50-50 22.386-50 50-50 50 22.386 50 50zM149.999 150c0 27.615-22.386 50-50 50s-50-22.385-50-50c0-27.614 22.386-50 50-50s50 22.386 50 50z","nonzero"],["M0 200.001a50 50 0 000-100v100zM200 200.001a49.997 49.997 0 01-50-50 49.997 49.997 0 0150-50v100zM0 100.001A50 50 0 000 0v100.001z","nonzero"],["M200 100.001A50 50 0 11200 0v100.001z","nonzero"]],"ellipse-8":[["M139 39c0 21.54-17.461 39-39 39-21.54 0-39-17.46-39-39S78.46 0 100 0c21.539 0 39 17.46 39 39zM139 161c0 21.539-17.461 39-39 39-21.54 0-39-17.461-39-39s17.46-39 39-39c21.539 0 39 17.461 39 39zM161 139c-21.539 0-39-17.461-39-39 0-21.54 17.461-39 39-39s39 17.46 39 39c0 21.539-17.461 39-39 39zM39 139c-21.54 0-39-17.461-39-39 0-21.54 17.46-39 39-39s39 17.46 39 39c0 21.539-17.46 39-39 39z","nonzero"]],"ellipse-9":[["M199.98 102H.02a100.017 100.017 0 003.393 24h193.174a100.028 100.028 0 003.393-24zM195.422 130H4.578a99.448 99.448 0 008.8 20h173.244a99.45 99.45 0 008.8-20zM184.181 154H15.819a100.474 100.474 0 0012.767 16h142.828a100.431 100.431 0 0012.767-16zM167.262 174H32.738a100.267 100.267 0 0019.724 14h95.076a100.289 100.289 0 0019.724-14zM139.257 192H60.743c12.052 5.15 25.322 8 39.257 8 13.935 0 27.205-2.85 39.257-8zM199.98 98H.02a99.753 99.753 0 015.553-31h188.854a99.723 99.723 0 015.553 31zM192.932 63C178.223 26.087 142.158 0 100 0S21.777 26.087 7.068 63h185.864z","nonzero"]],"ellipse-12":[["M100 150c27.614 0 50-22.386 50-50s-22.386-50-50-50-50 22.386-50 50 22.386 50 50 50zm0 50c55.228 0 100-44.772 100-100S155.228 0 100 0 0 44.772 0 100s44.772 100 100 100z","evenodd"]],"flower-3":[["M200 50c0-27.614-22.386-50-50-50s-50 22.386-50 50c0-27.614-22.386-50-50-50S0 22.386 0 50s22.386 50 50 50c-27.614 0-50 22.386-50 50s22.386 50 50 50 50-22.386 50-50c0 27.614 22.386 50 50 50s50-22.386 50-50c0-27.608-22.375-49.989-49.98-50C177.625 99.99 200 77.608 200 50z","nonzero"]],"flower-5":[["M140.395 59.605C175.502 64.644 200 77.28 200 100c0 22.72-24.498 35.356-59.605 40.395C135.356 175.502 122.72 200 100 200c-22.72 0-35.356-24.498-40.395-59.605C24.498 135.356 0 122.72 0 100c0-22.72 24.498-35.356 59.605-40.395C64.644 24.498 77.28 0 100 0c22.72 0 35.356 24.498 40.395 59.605z","nonzero"]],"flower-7":[["M100 0C86.193 0 75 11.193 75 25v14.29l-9.967-9.968c-9.763-9.763-25.592-9.763-35.355 0-9.763 9.763-9.763 25.593 0 35.356L40 75H25C11.193 75 0 86.193 0 100s11.193 25 25 25h14l-9.744 9.744c-9.763 9.763-9.763 25.592 0 35.355 9.763 9.763 25.593 9.763 35.356 0L75 159.711V175c0 13.807 11.193 25 25 25s25-11.193 25-25v-15l10.744 10.744c9.763 9.763 25.592 9.763 35.355 0 9.763-9.763 9.763-25.593 0-35.356L160.711 125H175c13.807 0 25-11.193 25-25s-11.193-25-25-25h-15.289l10.967-10.967c9.763-9.763 9.763-25.592 0-35.355-9.763-9.763-25.593-9.763-35.356 0L125 39V25c0-13.807-11.193-25-25-25z","nonzero"]],"flower-8":[["M180 40c0-22.091-35.817-40-80-40S20 17.909 20 40c0 11.947 10.475 22.67 27.084 30C30.474 77.33 20 88.053 20 100s10.475 22.671 27.084 30C30.474 137.329 20 148.053 20 160c0 22.091 35.817 40 80 40s80-17.909 80-40c0-11.947-10.475-22.671-27.084-30C169.525 122.671 180 111.947 180 100s-10.475-22.67-27.084-30C169.525 62.67 180 51.947 180 40z","nonzero"]],"flower-9":[["M50 0C22.386 0 0 22.386 0 50s22.386 50 50 50c-27.614 0-50 22.386-50 50s22.386 50 50 50h100c27.614 0 50-22.386 50-50s-22.386-50-50-50c27.614 0 50-22.386 50-50S177.614 0 150 0H50z","nonzero"]],"flower-12":[["M80.319 32.5C76.102 17.5 81.824 0 99.999 0c18.177 0 23.899 17.5 19.682 32.5-3.115 11.077-11.595 37.15-15.818 50.03-.483 1.474.471 3.022 1.902 3.618 1.431.596 3.155.152 3.855-1.23 6.122-12.094 18.562-36.53 24.193-46.564 7.625-13.589 24.045-21.917 36.897-9.065 12.853 12.853 4.525 29.273-9.064 36.898-10.035 5.63-34.47 18.071-46.563 24.193-1.383.7-1.827 2.424-1.231 3.855.596 1.431 2.144 2.385 3.617 1.902 12.881-4.223 38.954-12.704 50.031-15.818 15-4.217 32.5 1.505 32.5 19.68 0 18.177-17.5 23.899-32.5 19.682-11.077-3.115-37.15-11.595-50.031-15.818-1.473-.483-3.021.471-3.617 1.902-.596 1.431-.152 3.155 1.231 3.855 12.093 6.122 36.528 18.563 46.563 24.193 13.589 7.625 21.917 24.045 9.065 36.898-12.853 12.852-29.274 4.524-36.898-9.065-5.63-10.035-18.071-34.47-24.193-46.563-.7-1.383-2.424-1.827-3.855-1.231-1.431.596-2.385 2.144-1.902 3.617 4.223 12.881 12.704 38.954 15.818 50.031 4.217 15-1.505 32.5-19.681 32.5-18.176 0-23.898-17.5-19.681-32.5 3.114-11.077 11.595-37.15 15.818-50.031.483-1.473-.47-3.021-1.902-3.617-1.43-.596-3.155-.152-3.855 1.231-6.122 12.093-18.562 36.528-24.193 46.563-7.624 13.589-24.045 21.917-36.897 9.065-12.853-12.853-4.525-29.273 9.064-36.898 10.035-5.63 34.47-18.071 46.563-24.193 1.383-.7 1.827-2.424 1.23-3.855-.595-1.431-2.143-2.385-3.616-1.902-12.88 4.223-38.954 12.704-50.031 15.818C17.5 123.898 0 118.176 0 100c0-18.176 17.5-23.898 32.5-19.681 11.077 3.114 37.15 11.595 50.03 15.818 1.474.483 3.022-.47 3.618-1.902.596-1.43.153-3.155-1.23-3.855-12.094-6.122-36.53-18.563-46.564-24.193-13.589-7.625-21.917-24.045-9.065-36.898 12.853-12.852 29.274-4.524 36.898 9.065 5.63 10.035 18.071 34.47 24.193 46.563.7 1.383 2.424 1.827 3.855 1.23 1.431-.595 2.385-2.143 1.902-3.616C91.914 69.65 83.433 43.577 80.319 32.5z","nonzero"]],"misc-1":[["M50 100c27.614 0 50-22.386 50-50 0 27.608 22.375 49.99 49.98 50-27.605.011-49.98 22.392-49.98 50 0-27.614-22.386-50-50-50S0 122.386 0 150v50h50c27.614 0 50-22.386 50-50 0 27.614 22.386 50 50 50h50v-50c0-27.608-22.375-49.989-49.98-50C177.625 99.99 200 77.608 200 50V0h-50c-27.614 0-50 22.386-50 50 0-27.614-22.386-50-50-50H0v50c0 27.614 22.386 50 50 50z","nonzero"]],"moon-1":[["M65 3c0-1.657-1.344-3.007-2.999-2.93a65 65 0 000 129.861C63.656 130.007 65 128.657 65 127V3zM197 65c1.657 0 3.007-1.344 2.931-2.999a64.989 64.989 0 00-18.969-42.963 64.995 64.995 0 00-70.836-14.09 64.992 64.992 0 00-35.178 35.178A64.998 64.998 0 0070.069 62C69.993 63.656 71.343 65 73 65h124zM135 197c0 1.657 1.344 3.007 2.999 2.931a64.983 64.983 0 0021.875-4.879 64.983 64.983 0 0035.178-35.178 64.989 64.989 0 000-49.748 64.98 64.98 0 00-35.178-35.178 64.993 64.993 0 00-21.875-4.879C136.344 69.993 135 71.343 135 73v124zM3 135c-1.657 0-3.007 1.344-2.93 2.999a64.994 64.994 0 0018.968 42.963A64.987 64.987 0 0065 200a64.992 64.992 0 0045.962-19.038 64.983 64.983 0 0014.09-21.088 64.983 64.983 0 004.879-21.875c.076-1.655-1.274-2.999-2.931-2.999H3z","nonzero"]],"polygon-3":[["M130.537 0a26.002 26.002 0 0118.395 7.598l43.372 43.285a26.004 26.004 0 017.634 18.379l.062 61.275a26 26 0 01-7.598 18.395l-43.285 43.372a26.002 26.002 0 01-18.379 7.634L69.463 200a26.001 26.001 0 01-18.395-7.598L7.696 149.117a26 26 0 01-7.634-18.379L0 69.463a26.003 26.003 0 017.598-18.395L50.883 7.696A26.003 26.003 0 0169.262.062L130.537 0z","nonzero"]],"polygon-5":[["M83.997 8.23a27.096 27.096 0 0132.006 0l72.752 53.16c9.56 6.986 13.561 19.378 9.907 30.687l-27.777 85.977C167.235 189.352 156.776 197 144.976 197H55.024c-11.8 0-22.259-7.648-25.91-18.946L1.339 92.077c-3.654-11.31.347-23.701 9.907-30.687L83.996 8.23z","nonzero"]],"polygon-8":[["M100.397 0l87 50v100l-87 50-87-50V50l87-50z","nonzero"]],"rectangle-3":[["M100 0l100 100-100 100.001L0 100 100 0z","nonzero"]],"rectangle-6":[["M150 0v50H50V0h100zM50 150V50H0v100h50zM150 150V50h50v100h-50zM150 150H50v50h100v-50z","nonzero"]],"rectangle-8":[["M150 50H50v100h100V50zM0 0v200h200V0H0z","evenodd"]],"star-1":[["M200 100C200 44.772 155.228 0 100 0S0 44.772 0 100s44.772 100 100 100 100-44.772 100-100zm-85.203-14.798c8.22 8.22 20.701 9.967 45.664 13.462L170 100l-9.539 1.335c-24.963 3.495-37.444 5.242-45.664 13.462-8.219 8.22-9.967 20.701-13.462 45.664L100 170l-1.335-9.539c-3.495-24.963-5.243-37.444-13.462-45.664-8.22-8.22-20.701-9.967-45.664-13.462L30 100l9.539-1.336c24.963-3.495 37.444-5.242 45.664-13.462 8.22-8.22 9.967-20.7 13.462-45.663L100 30l1.335 9.538c3.495 24.963 5.243 37.445 13.462 45.664z","evenodd"]],"star-10":[["M91.317 6.8l.028-.098c2.483-8.71 14.826-8.71 17.31 0l.027.098.083.293a122 122 0 0084.142 84.142l.293.082.098.028c8.709 2.484 8.709 14.826 0 17.31a5.593 5.593 0 01-.098.028l-.293.082c-40.751 11.541-72.602 43.391-84.142 84.142l-.083.293-.027.098c-2.484 8.709-14.827 8.709-17.31 0a21.647 21.647 0 01-.028-.098l-.082-.293a122.002 122.002 0 00-84.143-84.142l-.292-.082-.098-.028c-8.71-2.484-8.71-14.826 0-17.31l.098-.028.292-.082A122 122 0 0091.235 7.093l.082-.293z","nonzero"]]};
    const shapeCache = {};
    // Each shape's size in the badge, set by eye rather than by its drawing box: measured so no shape reaches past
    // 78% of the circle and all carry about the same filled area, so a thin ring and a solid blob look as big.
    const SHAPE_SCALE = {"ellipse-1":0.714,"ellipse-2":0.743,"ellipse-4":0.556,"ellipse-8":0.784,"ellipse-9":0.754,"ellipse-12":0.78,
        "flower-3":0.648,"flower-5":0.785,"flower-7":0.778,"flower-8":0.739,"flower-9":0.648,"flower-12":0.785,"misc-1":0.556,
        "moon-1":0.682,"polygon-3":0.697,"polygon-5":0.71,"polygon-8":0.782,"rectangle-3":0.787,"rectangle-6":0.705,
        "rectangle-8":0.556,"star-1":0.75,"star-10":0.786};
    function shapeMask(name, N) {
        const key = name + N;
        if (shapeCache[key]) return shapeCache[key];
        const ctx = document.createElement('canvas').getContext('2d');
        const paths = COOLSHAPES[name].map(([d, rule]) => [new Path2D(d), rule]);
        const mask = [], M = SHAPE_SCALE[name] || 0.75, pad = 100 * (1 - M);
        for (let j = 0; j < N; j++) { mask[j] = []; for (let i = 0; i < N; i++) {
            const x = (((i + 0.5) / N) * 200 - pad) / M, y = (((j + 0.5) / N) * 200 - pad) / M;
            mask[j][i] = paths.some(([path, rule]) => ctx.isPointInPath(path, x, y, rule));
        } }
        return (shapeCache[key] = mask);
    }
    function ditherShape(name, A, B, gx, gy) {
        const N = 20, cell = 32 / N, mask = shapeMask(name, N);
        let a = '', b = '';
        for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
            if (!mask[j][i]) continue;
            const x = ((i + 0.5) / N) * 2 - 1, y = ((j + 0.5) / N) * 2 - 1;
            const t = Math.min(1, Math.max(0, 0.5 + 0.5 * (x * gx + y * gy)));
            const dot = `<rect x="${(i * cell + 0.15).toFixed(2)}" y="${(j * cell + 0.15).toFixed(2)}" width="${(cell - 0.3).toFixed(2)}" height="${(cell - 0.3).toFixed(2)}"/>`;
            if (t > (BAYER[(j % 4) * 4 + (i % 4)] + 0.5) / 16) b += dot; else a += dot;
        }
        return `<g fill="${A}">${a}</g><g fill="${B}">${b}</g>`;
    }
    // One hue per person, dithered from a deep shade up to a bright one as if lit from the top left, like the
    // site's buttons.
    function avatar(seedText) {
        const h = hash(seedText), r = rng(h);
        const colour = PALETTE[Math.floor(r() * PALETTE.length)];
        const names = Object.keys(COOLSHAPES);
        const deep = mixHex(colour, '#000000', 0.38), bright = mixHex(colour, '#ffffff', 0.12);
        return `<svg viewBox="0 0 32 32" aria-hidden="true" style="width:100%;height:100%;display:block;border-radius:50%"><rect width="32" height="32" fill="#1b1d22"/>${ditherShape(names[h % names.length], deep, bright, -Math.SQRT1_2, -Math.SQRT1_2)}</svg>`;
    }
    const seedFor = comment => comment.name ? comment.name.trim().toLowerCase() : `v-${comment.seed || comment.id}`;

    // The visitor's own avatar seed, worked out as the worker does (the start of a SHA-256 of their visitor id), so
    // the composer can show the very shape their comments will carry.
    let mySeed = 'me';
    const composerAvatars = new Set();
    const paintMine = () => composerAvatars.forEach(paint => { if (paint() === false) composerAvatars.delete(paint); });
    try {
        crypto.subtle.digest('SHA-256', new TextEncoder().encode(visitorId())).then(buffer => {
            mySeed = [...new Uint8Array(buffer)].map(b => b.toString(16).padStart(2, '0')).join('').slice(0, 12);
            paintMine();
        }).catch(() => {});
    } catch (_) { /* no Web Crypto: the placeholder seed stands */ }

    // Vibhore's own comments carry his VS mark (as in the contact capsule) with a gold seal on its edge, and say
    // "Author" in place of a time. The seal has eight round lobes, after X's gold badge, lit from the top left in X's gold;
    // its rounded check is cut out of it, and comments.css cuts a gap out of the mark around it, so both show the
    // pill behind them rather than a painted ring.
    const SEAL = (() => {
        let d = '';
        for (let k = 0; k <= 96; k++) {
            const t = k / 96 * Math.PI * 2, r = 8.6 + 2 * Math.pow(Math.abs(Math.cos(4 * t)), 0.55);
            d += (k ? 'L' : 'M') + (12 + r * Math.cos(t + Math.PI / 8)).toFixed(2) + ' ' + (12 + r * Math.sin(t + Math.PI / 8)).toFixed(2);
        }
        return d + 'Z';
    })();
    const GOLD = [['0', '#f6e45a'], ['0.45', '#e6b43a'], ['1', '#c47f0c']];   // bright yellow into amber
    let sealCount = 0;
    function authorTick() {
        const id = `vc-seal-${sealCount++}`;
        const stops = GOLD.map(([at, colour]) => `<stop offset="${at}" stop-color="${colour}"/>`).join('');
        return `<svg class="vc-author-tick" viewBox="0 0 24 24" aria-hidden="true"><defs>`
            + `<linearGradient id="${id}-g" x1="0.15" y1="0.1" x2="0.85" y2="0.95">${stops}</linearGradient>`
            + `<mask id="${id}-m"><path d="${SEAL}" fill="#fff"/><path d="M7.4 12.4l3.1 3.1 6-6.5" stroke="#000" stroke-width="2.1" fill="none" stroke-linecap="round" stroke-linejoin="round"/></mask>`
            + `</defs><rect width="24" height="24" fill="url(#${id}-g)" mask="url(#${id}-m)"/></svg>`;
    }
    function avatarInto(icon, comment) {
        if (comment.author) { icon.classList.add('vc-author-mark'); icon.textContent = 'VS'; icon.insertAdjacentHTML('beforeend', authorTick()); }
        else icon.innerHTML = avatar(seedFor(comment));
    }
    // An unnamed visitor is "Guest" and a number from their avatar seed, worked out as the worker does (guestNumber
    // in cloudflare-worker.js), so the dashboard knows them by the same number.
    const guestNumber = seed => {
        const text = String(seed || '');
        const n = /^[0-9a-f]{8}/i.test(text) ? parseInt(text.slice(0, 8), 16)
            : [...text].reduce((h, c) => (Math.imul(h, 31) + c.charCodeAt(0)) >>> 0, 7);
        return 100 + n % 900;
    };
    function metaFor(comment) {
        const meta = document.createElement('span');
        meta.className = 'vc-visitor-meta';
        const name = document.createElement('span');
        name.className = 'vc-meta-name';
        if (comment.author) {
            const label = document.createElement('span');
            label.className = 'vc-meta-soft';
            label.textContent = ' · Author';
            name.textContent = comment.name || 'Vibhore';
            meta.append(name, label);
            return meta;
        }
        meta.dataset.name = comment.name || `Guest ${guestNumber(comment.seed || String(comment.id))}`;
        meta.dataset.time = comment.time;
        const when = document.createElement('span');
        when.className = 'vc-meta-soft vc-meta-time';
        when.textContent = ` · ${ago(comment.time)}`;
        name.textContent = meta.dataset.name;
        meta.append(name, when);
        return meta;
    }

    // Likes on comments. A small heart ends the name line; pressing it sends a ripple of dither across the comment
    // from that corner, which leaves a faint warmth there. The worker keeps one like per visitor per comment; this
    // browser remembers its own in localStorage, since the list everyone shares cannot say who is asking.
    const HEART = 'M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z';
    const myLikes = (() => { try { return JSON.parse(localStorage.getItem(LIKES_KEY)) || {}; } catch (_) { return {}; } })();
    const keepLikes = () => { try { localStorage.setItem(LIKES_KEY, JSON.stringify(myLikes)); } catch (_) { /* optional */ } };
    const likeStates = new Map();   // comment id → { on, n, views, ... }, shared by every place the comment shows
    function likeState(comment) {
        let state = likeStates.get(comment.id);
        if (!state) {
            // mine: { on, at, was }. A list read before `at` still counts me as I `was`.
            const own = myLikes[comment.id] || {}, on = Boolean(own.on);
            let n = comment.likes || 0;
            if (own.at > fetchedAt) n += Number(on) - Number(Boolean(own.was));
            state = { id: comment.id, on, n: Math.max(n, Number(on)), known: on, views: new Set(), sending: false, timer: 0 };
            likeStates.set(comment.id, state);
        }
        return state;
    }
    function setLike(state, on, n, pressed) {
        state.on = on; state.n = Math.max(n, Number(on));
        for (const view of state.views) if (view.el.isConnected) view.show(pressed === view); else state.views.delete(view);
    }
    // Quick presses settle into one request with the last of them; a refused or lost one puts the heart back.
    async function sendLike(state) {
        if (state.sending || state.on === state.known) return;
        state.sending = true;
        const liked = state.on;
        try {
            const response = await fetch(`${WORKER}/comments/like`, { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ commentId: state.id, visitorId: visitorId(), liked }) });
            if (!response.ok) throw new Error(String(response.status));
            const result = await response.json();
            const before = myLikes[state.id] || {};
            myLikes[state.id] = { on: liked, at: result.at, was: before.at > fetchedAt ? before.was : state.known };
            keepLikes();
            state.known = liked;
            state.sending = false;
            if (state.on === liked) setLike(state, liked, result.likes); else sendLike(state);
        } catch (_) {
            state.sending = false;
            if (state.on !== state.known) setLike(state, state.known, state.n + (state.known ? 1 : -1));
        }
    }

    // The blush, drawn on a small canvas behind the words in 2px dots. `t` runs from 0 to 1 as the ripple travels; at 1
    // only the glow is left.
    const DOT = 2;
    function drawBlush(el, heart, canvas, t) {
        const width = canvas.clientWidth, height = canvas.clientHeight;
        if (!width || !height) return;
        const W = Math.ceil(width / DOT), H = Math.ceil(height / DOT);
        if (canvas.width !== W || canvas.height !== H) { canvas.width = W; canvas.height = H; }
        const box = canvas.getBoundingClientRect(), at = heart.getBoundingClientRect(), k = width / (box.width || width) / DOT;
        const cx = (at.left + at.width / 2 - box.left) * k, cy = (at.top + at.height / 2 - box.top) * k;
        const front = (1 - Math.pow(1 - t, 2.4)) * Math.hypot(W, H) * 0.95, fade = t < 1 ? 0.62 * Math.pow(1 - t, 0.8) : 0;
        // A pill holds the glow in; a row on the phone has no edges, so there it stays a halo round the heart.
        const wide = el.classList.contains('comment-pill') ? W * 0.4 : 40;
        const ctx = canvas.getContext('2d'), image = ctx.createImageData(W, H), data = image.data;
        for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
            const d = Math.hypot(x - cx, y - cy);
            const ring = fade && Math.max(0, 1 - Math.abs(d - front) / 26) * fade;
            const glow = Math.max(0, 1 - d / wide) * 0.6 * (t < 1 ? Math.min(1, Math.max(0, (front - d) / 12)) : 1);
            if (Math.max(ring, glow) <= (BAYER[(y % 4) * 4 + (x % 4)] + 0.5) / 16) continue;
            const i = (y * W + x) * 4, lit = ring > glow;
            data[i] = lit ? 255 : 240; data[i + 1] = lit ? 96 : 60; data[i + 2] = lit ? 140 : 104;
            data[i + 3] = 255 * (lit ? 0.3 : 0.07 + 0.2 * glow);
        }
        ctx.putImageData(image, 0, 0);
    }
    // A settled glow is drawn for one size, so it is drawn again when its comment changes size or first gets one.
    const blushSizes = window.ResizeObserver && new ResizeObserver(entries => entries.forEach(({ target }) => target.vcBlush?.()));

    // Adds the heart to a comment: `el` is the pill or the sheet's row, `meta` its name line.
    function likeable(el, meta, comment) {
        const line = document.createElement('div');
        line.className = 'vc-meta-line';
        line.append(meta);
        if (!comment.id) return line;   // not posted yet
        const state = likeState(comment);
        const button = document.createElement('button');
        button.type = 'button';
        button.className = 'vc-like';
        button.innerHTML = `<span class="vc-like-count" aria-hidden="true"></span><svg viewBox="0 0 24 24" aria-hidden="true"><path class="vc-like-line" d="${HEART}"/><path class="vc-like-fill" d="${HEART}" fill="url(#vcLikeFill)"/></svg>`;
        const heart = button.querySelector('svg'), count = button.querySelector('.vc-like-count');
        line.append(button);

        let canvas = null, frame = 0, shownN = 0;
        const blush = pressed => {
            cancelAnimationFrame(frame);
            frame = 0;
            el.vcBlush = null;
            if (!state.on) {
                const old = canvas;
                canvas = null;
                blushSizes?.unobserve(el);
                if (!old) return;
                if (calm.matches) { old.remove(); return; }
                old.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 280, easing: 'ease-out', fill: 'forwards' }).onfinish = () => old.remove();
                return;
            }
            if (!canvas) {
                canvas = document.createElement('canvas');
                canvas.className = 'vc-blush';
                canvas.setAttribute('aria-hidden', 'true');
                el.prepend(canvas);
            }
            const mine = canvas, settle = () => { el.vcBlush = () => drawBlush(el, heart, mine, 1); el.vcBlush(); blushSizes?.observe(el); };
            if (!pressed || calm.matches) { requestAnimationFrame(() => { if (canvas === mine && !frame) settle(); }); return; }
            let start = 0;
            const step = now => {
                start = start || now;
                const t = Math.min(1, (now - start) / 900);
                if (t === 1) { frame = 0; settle(); return; }
                drawBlush(el, heart, mine, t);
                frame = requestAnimationFrame(step);
            };
            frame = requestAnimationFrame(step);
        };
        const view = { el, show(pressed) {
            const changed = button.classList.contains('is-on') !== state.on;
            button.classList.toggle('is-on', state.on);
            button.setAttribute('aria-pressed', String(state.on));
            button.setAttribute('aria-label', `Like ${comment.author ? 'Vibhore' : meta.dataset.name || 'this'}’s comment${state.n ? ` (${state.n} ${state.n === 1 ? 'like' : 'likes'})` : ''}`);
            if (state.n !== shownN) {
                const up = state.n > shownN, old = document.createElement('b'), next = document.createElement('b');
                old.textContent = shownN || ''; next.textContent = state.n || '';
                count.replaceChildren(next);
                if (pressed && !calm.matches) {   // the number rolls over, up for a like and down for one taken back
                    count.append(old);
                    old.className = 'is-old';
                    const roll = { duration: 280, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'both' };
                    next.animate([{ transform: `translateY(${up ? 100 : -100}%)`, opacity: 0 }, { transform: 'none', opacity: 1 }], roll);
                    old.animate([{ transform: 'none', opacity: 1 }, { transform: `translateY(${up ? -100 : 100}%)`, opacity: 0 }], roll).onfinish = () => old.remove();
                }
                shownN = state.n;
            }
            if (changed) blush(pressed);
            if (!pressed || !changed || calm.matches) return;
            heart.animate(state.on
                ? [{ transform: 'scale(0.78)' }, { transform: 'scale(1.22)', offset: 0.42 }, { transform: 'scale(0.96)', offset: 0.7 }, { transform: 'none' }]
                : [{ transform: 'scale(0.78)' }, { transform: 'scale(1.04)', offset: 0.6 }, { transform: 'none' }],
                { duration: state.on ? 460 : 260, easing: 'cubic-bezier(0.2, 0.8, 0.3, 1)' });
            if (state.on) el.animate([{ scale: 1 }, { scale: 0.99, offset: 0.22 }, { scale: 1.003, offset: 0.6 }, { scale: 1 }], { duration: 460, easing: 'ease-out' });
        } };
        state.views.add(view);
        view.show(false);

        button.addEventListener('click', event => {
            event.stopPropagation();
            setLike(state, !state.on, state.n + (state.on ? -1 : 1), view);
            if (state.on) { try { navigator.vibrate?.(12); } catch (_) { /* optional */ } }
            clearTimeout(state.timer);
            state.timer = setTimeout(() => sendLike(state), 350);
        });
        // Space and Enter press the heart here; they do not also play or pause the reel.
        for (const type of ['keydown', 'keyup']) button.addEventListener(type, event => event.stopPropagation());
        return line;
    }
    // A page left within a moment of a press still sends it.
    addEventListener('pagehide', () => likeStates.forEach(state => { clearTimeout(state.timer); sendLike(state); }));
    document.body.insertAdjacentHTML('beforeend', '<svg width="0" height="0" style="position:absolute" aria-hidden="true"><linearGradient id="vcLikeFill" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#F2282B"/><stop offset="1" stop-color="#FF2C9D"/></linearGradient></svg>');

    function visitorPill(comment, fresh) {
        const pill = document.createElement('div');
        pill.className = 'comment-pill vc-visitor' + (comment.author ? ' vc-author' : '') + (fresh ? ' vc-new' : '');
        if (comment.id) pill.dataset.commentId = comment.id;
        const icon = document.createElement('div');
        icon.className = 'comment-icon';
        avatarInto(icon, comment);
        const body = document.createElement('div');
        body.className = 'vc-visitor-body';
        const text = document.createElement('span');
        text.textContent = comment.text;
        body.append(likeable(pill, metaFor(comment), comment), text);
        pill.append(icon, body);
        return pill;
    }

    // Pills at the top pile into a deck, the way notification stacks and toast libraries (Sonner, iOS) do it:
    // the front pill shows whole, at most two sit behind it, each a step smaller and a few pixels higher, cut to
    // the front pill's height with its words hidden, so only a clean sliver of each shows. Anything deeper fades.
    // Worked out from layout positions, not on-screen boxes, so the steps don't feed back.
    // A thread opens at the top, with the notes in view; the pile at the bottom shows there is more below.
    const STEP_UP = 9, STEP_SCALE = 0.06, BEHIND = 2, FADE_STEP = 0.3;
    function edgeEffect(column) {
        // Tall or centred: the centred column may be as tall as keeps its top level with the reel's top.
        const section = column.closest(REEL), frame = section?.querySelector('.video-frame, .landing-video-frame');
        if (frame && innerWidth >= 1025) {
            const cs0 = getComputedStyle(column);
            const content = column.scrollHeight - (parseFloat(cs0.paddingTop) || 0) - (parseFloat(cs0.paddingBottom) || 0);
            column.classList.toggle('vc-tall', content > frame.offsetHeight - section.clientHeight * 0.2 - 20);
        }
        const pills = [...column.querySelectorAll('.comment-pill')];
        const scrolls = column.scrollHeight > column.clientHeight + 1;
        const cs = getComputedStyle(column);
        const padTop = parseFloat(cs.paddingTop) || 0, padBottom = parseFloat(cs.paddingBottom) || 0;
        const stickAt = column.scrollTop + padTop;                                  // where the top pile sits
        const floor = column.scrollTop + column.clientHeight - padBottom;           // where the bottom pile sits
        // Natural positions from heights and the gap (offsetTop of a stuck pill reports where it is stuck).
        const gap = parseFloat(cs.rowGap) || 0;
        let y = padTop;
        const pos = pills.map(p => {
            const at = y, h = p.offsetHeight; y += h + gap;
            const atTop = at <= stickAt, atBottom = !atTop && at + h > floor;
            return { natural: at, height: h, atTop, atBottom,
                top: atTop ? stickAt : atBottom ? floor - h : at };
        });
        // How far its neighbour has slid over each pill (0 to 1): the next one over a pill in the top pile, the one
        // before over a pill in the bottom pile. A covered pill is cut towards its neighbour's height, so nothing of
        // it hangs out past the front pill, only a sliver at the outer edge.
        const n = pos.length;
        const coverTop = pos.map((me, i) => (i + 1 < n && me.atTop)
            ? Math.min(1, Math.max(0, (me.top + me.height - pos[i + 1].top) / me.height)) : 0);
        const coverBottom = pos.map((me, i) => (i > 0 && me.atBottom)
            ? Math.min(1, Math.max(0, (pos[i - 1].top + pos[i - 1].height - me.top) / me.height)) : 0);
        const shownTop = pos.map(me => me.height), shownBottom = pos.map(me => me.height);
        for (let i = n - 2; i >= 0; i--) shownTop[i] = pos[i].height + (shownTop[i + 1] - pos[i].height) * coverTop[i];
        for (let i = 1; i < n; i++) shownBottom[i] = pos[i].height + (shownBottom[i - 1] - pos[i].height) * coverBottom[i];
        // Paint order: the bottom pile's front pill sits over the ones behind it, and under a pill sliding onto it.
        const firstBottom = pos.findIndex(p => p.atBottom);

        pills.forEach((pill, i) => {
            const reset = () => { pill.style.scale = ''; pill.style.translate = ''; pill.style.opacity = '';
                pill.style.animation = ''; pill.style.pointerEvents = ''; pill.style.clipPath = '';
                pill.style.zIndex = ''; pill.style.removeProperty('--vc-content'); };
            if (!scrolls) return reset();
            const me = pos[i];
            pill.style.zIndex = String(firstBottom < 0 || i < firstBottom ? 100 + i : 100 + 2 * firstBottom - i - 2);
            let depth = 0, fromTop = true;
            for (let j = i; j < n - 1 && coverTop[j] > 0; j++) depth += coverTop[j];
            if (!depth) { fromTop = false; for (let j = i; j > 0 && coverBottom[j] > 0; j--) depth += coverBottom[j]; }
            if (!depth) {
                const z = pill.style.zIndex; reset(); pill.style.zIndex = z; return;
            }
            const k = Math.min(depth, BEHIND);
            const cut = Math.max(0, me.height - (fromTop ? shownTop[i] : shownBottom[i]));
            const radius = getComputedStyle(pill).borderTopLeftRadius;
            pill.style.transformOrigin = fromTop ? '50% 0%' : '50% 100%';
            pill.style.translate = `0 ${(fromTop ? -1 : 1) * k * STEP_UP}px`;
            pill.style.scale = String(1 - k * STEP_SCALE);
            pill.style.clipPath = fromTop ? `inset(0 0 ${cut}px 0 round ${radius})` : `inset(${cut}px 0 0 0 round ${radius})`;
            pill.style.setProperty('--vc-content', String(Math.max(0, 1 - depth * 1.5)));
            // Each step back is fainter: about 70% one behind, 40% two behind, then gone.
            pill.style.opacity = String(Math.max(0, (1 - k * FADE_STEP) * (1 - Math.max(0, depth - BEHIND))));
            pill.style.animation = 'none';
            pill.style.pointerEvents = 'none';
        });
    }

    // The intro counts as a reel here: it has the same column and box, under the video id 'landing'.
    const REEL = '.video-section, .landing-section';
    const activeReel = () => document.querySelector('.video-section.active, .landing-section.active');
    // Comments start closed on desktop, and come in when the visitor presses the comments button.
    const closed = () => document.body.classList.contains('vc-comments-off');
    const threads = new Map();   // video id → { list, sync, shown: Set of comment ids }
    let fetched = null, fetchedAt = 0, loading = null;
    // This browser's own recent comments fill the gap until the fetched list catches up with them. Once the list was
    // read after a comment was posted, the list decides: a comment it leaves out has been hidden, and stays out.
    const pending = () => mine().filter(c => !(fetchedAt && c.time <= fetchedAt));
    const commentsFor = id => {
        const seen = new Set(), all = [...((fetched && fetched[id]) || []), ...pending().filter(c => c.videoId === id)];
        // The author's comments open the thread, in the order he wrote them; visitors' follow, oldest first.
        return all.filter(c => !seen.has(c.id) && seen.add(c.id))
            .sort((a, b) => (Boolean(b.author) - Boolean(a.author)) || a.time - b.time);
    };

    // Pills enter one after another, rising into place: the whole column each time its reel comes on screen, and
    // any comment that arrives while the reel is already showing. Without this a comment fetched after the column
    // had faded in simply appeared. Pills in a pile (edgeEffect sets their animation to none) stay as they are.
    const ENTER_STEP = 0.07, ENTER_MAX = 8;
    function enter(pills, start) {
        if (calm.matches) return;
        pills.forEach((pill, i) => {
            pill.classList.remove('vc-enter');
            pill.style.setProperty('--vc-delay', `${(start + Math.min(i, ENTER_MAX) * ENTER_STEP).toFixed(2)}s`);
        });
        void pills[0]?.offsetWidth;   // restart the animation when the class goes back on
        pills.forEach(pill => pill.classList.add('vc-enter'));
    }
    // The column itself fades in 0.4s after its reel becomes active; the pills follow just behind that.
    // Until the comments have come in, a column that comes on screen holds all its pills back (the notes too), so
    // notes and comments then enter as one list instead of the comments trailing in after the notes.
    const WAIT_MAX = 2500;
    function enterColumn(column) {
        if (closed()) {
            // Nothing to bring in, but have the reel's count ready for its button. The intro leaves the connection to
            // its video and waits for the request made after the page has loaded.
            if (!column.closest('.landing-section')) startLoad();
            return;
        }
        if (fetched || calm.matches) return enter([...column.querySelectorAll('.comment-pill')], 0.35);
        column.classList.add('vc-waiting');
        const started = performance.now();
        startLoad();
        const go = () => {
            if (!column.classList.contains('vc-waiting')) return;
            const pills = [...column.querySelectorAll('.comment-pill')];
            pills.forEach(pill => pill.classList.remove('vc-enter'));
            column.classList.remove('vc-waiting');
            // Still within the column's own fade-in: keep its pace; later, start at once.
            enter(pills, Math.max(0, 0.35 - (performance.now() - started) / 1000));
        };
        loading.then(() => requestAnimationFrame(go));
        setTimeout(go, WAIT_MAX);
    }

    function fill(id) {
        const thread = threads.get(id);
        if (!thread || !fetched) return;
        const added = [];
        commentsFor(id).forEach(comment => {
            if (thread.shown.has(comment.id)) return;
            thread.shown.add(comment.id);
            const pill = visitorPill(comment, false);
            thread.list.appendChild(pill);
            added.push(pill);
        });
        const column = thread.list.closest('.content-info-right');
        if (added.length && !column?.classList.contains('vc-waiting') && thread.list.closest(REEL)?.classList.contains('active')) enter(added, 0);
        thread.sync();
        setTimeout(thread.sync, 400);
    }

    async function send(id, text, name, website) {
        const response = await fetch(`${WORKER}/comments`, { method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ videoId: id, text, name, visitorId: visitorId(), website }) });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || !result.comment) throw new Error(result.message || 'That did not go through. Try again.');
        const comment = result.comment;
        if (comment.id) {
            remember(comment);
            if (fetched) (fetched[id] = fetched[id] || []).push(comment);
            threads.get(id)?.shown.add(comment.id);
        }
        refreshCount();
        return comment;
    }

    // The composer: one line that opens to a name field and a send button. `show(draft)` puts the new comment on
    // screen at once and returns { settle(comment), fail() } for when the worker answers.
    function makeComposer(id, show, reveal = () => {}) {
        const composer = document.createElement('div');
        composer.className = 'comment-pill vc-composer';
        composer.innerHTML = `<div class="comment-icon vc-me" aria-hidden="true"></div>
            <div class="vc-composer-body">
                <textarea rows="1" maxlength="${MAX}" placeholder="Add a comment" aria-label="Add a comment"></textarea>
                <div class="vc-composer-reveal"><div class="vc-composer-extra">
                    <input type="text" maxlength="${NAME_MAX}" placeholder="Your name (optional)" aria-label="Your name" autocomplete="nickname">
                    <input class="vc-website" type="text" name="website" tabindex="-1" autocomplete="off" aria-hidden="true">
                    <span class="vc-composer-count" aria-live="polite"></span>
                    <button class="vc-composer-send" type="button" aria-label="Post comment" disabled>${sendIcon}</button>
                </div></div>
            </div>`;
        const field = composer.querySelector('textarea');
        const nameField = composer.querySelector('input[aria-label="Your name"]');
        const trap = composer.querySelector('.vc-website');
        const button = composer.querySelector('button');
        const count = composer.querySelector('.vc-composer-count');
        try { nameField.value = localStorage.getItem(NAME_KEY) || ''; } catch (_) { /* optional */ }
        // The box shows the visitor's own avatar, not a plus (which read as "attach"); it follows the name they type.
        const me = composer.querySelector('.vc-me');
        let painted = '';
        const paint = () => {
            if (painted && !me.isConnected) return false;   // a closed sheet's box
            const seed = seedFor({ name: nameField.value.trim(), seed: mySeed });
            if (seed !== painted) { painted = seed; me.innerHTML = avatar(seed); }
        };
        paint();
        composerAvatars.add(paint);
        nameField.addEventListener('input', paint);

        let noteTimer = 0;
        const grow = () => {
            field.style.height = 'auto';
            field.style.height = Math.min(field.scrollHeight, 87) + 'px';
            const left = MAX - field.value.length;
            if (!count.classList.contains('is-note')) count.textContent = left <= 30 ? String(left) : '';
            button.disabled = !field.value.trim();
            if (composer.classList.contains('is-open')) reveal(composer);
        };
        const note = message => {
            clearTimeout(noteTimer);
            count.textContent = message; count.classList.add('is-note');
            noteTimer = setTimeout(() => { count.classList.remove('is-note'); grow(); }, 4000);
        };
        const open = () => { composer.classList.add('is-open'); reveal(composer); };
        const close = () => { if (!field.value.trim()) composer.classList.remove('is-open'); };

        // The comment shows at once, faint, and settles when the worker has it; if it says no, the words go back.
        const post = async () => {
            const text = field.value.trim().replace(/\s+/g, ' ');
            if (!text) return;
            const name = nameField.value.trim().slice(0, NAME_MAX);
            try { localStorage.setItem(NAME_KEY, name); } catch (_) { /* optional */ }
            const shown = show({ text, name, time: Date.now(), seed: mySeed });
            field.value = '';
            grow();
            field.focus();
            try {
                shown.settle(await send(id, text, name, trap.value));
            } catch (error) {
                shown.fail();
                if (!field.value) { field.value = text; grow(); open(); }
                note(error.message && !/fetch|network/i.test(error.message) ? error.message : 'Could not post. Try again.');
            }
        };

        // A click anywhere on the pill opens it, but the name field and send button keep their own focus.
        composer.addEventListener('click', event => {
            open();
            if (!event.target.closest('input, button')) field.focus();
        });
        field.addEventListener('focus', open);
        field.addEventListener('input', grow);
        composer.addEventListener('focusout', () => setTimeout(() => { if (!composer.contains(document.activeElement)) close(); }, 0));
        field.addEventListener('keydown', event => {
            if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); post(); }
            if (event.key === 'Escape') { field.value = ''; grow(); field.blur(); composer.classList.remove('is-open'); }
        });
        nameField.addEventListener('keydown', event => { if (event.key === 'Enter') { event.preventDefault(); post(); } });
        button.addEventListener('click', event => { event.stopPropagation(); post(); });
        // Typing and touching here belong to the comments, not to the reel navigation or sheet dragging underneath.
        for (const type of ['keydown', 'keyup', 'pointerdown', 'click', 'touchstart']) composer.addEventListener(type, event => event.stopPropagation());
        return composer;
    }

    function attach(section) {
        const column = section.querySelector('.content-info-right');
        const id = section.dataset.videoId || section.querySelector('video')?.id;
        if (!column || !id || section.querySelector('.vc-composer')) return;

        const list = document.createElement('div');
        list.className = 'vc-visitors';

        column.classList.add('vc-scroll');
        let frame = 0;
        const sync = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(() => edgeEffect(column)); };
        threads.set(id, { list, sync, shown: new Set() });
        column.addEventListener('scroll', sync, { passive: true });
        let wasActive = section.classList.contains('active');
        new MutationObserver(() => {
            const active = section.classList.contains('active');
            if (active && !wasActive) { enterColumn(column); refreshCount(); }
            wasActive = active;
        }).observe(section, { attributes: true, attributeFilter: ['class'] });
        window.addEventListener('resize', sync);
        // The column also changes height without a window resize (the reel settling its size, the column turning
        // tall), and a pile worked out for the old height would leave a faded, empty-looking pill behind.
        if (window.ResizeObserver) { const ro = new ResizeObserver(sync); ro.observe(column); ro.observe(list); }
        // Scrolling the column is reading comments, not moving to the next reel, until it reaches an end.
        column.addEventListener('wheel', event => {
            const atTop = column.scrollTop <= 0, atEnd = column.scrollTop + column.clientHeight >= column.scrollHeight - 1;
            if (column.scrollHeight > column.clientHeight && !(event.deltaY < 0 && atTop) && !(event.deltaY > 0 && atEnd)) event.stopPropagation();
        }, { passive: true });

        const composer = makeComposer(id, draft => {
            const pill = visitorPill(draft, true);
            pill.classList.add('vc-sending');
            list.appendChild(pill);
            column.scrollTo({ top: column.scrollHeight, behavior: 'smooth' });
            sync();
            return {
                settle: comment => { pill.replaceWith(visitorPill(comment, false)); sync(); },
                fail: () => { pill.remove(); sync(); },
            };
        });
        const dock = document.createElement('div');
        dock.className = 'vc-dock';
        dock.appendChild(composer);
        column.append(list);
        section.appendChild(dock);
        if (wasActive) enterColumn(column);
        fill(id);
        setTimeout(sync, 700);
    }

    // Phones: in the project sheet (index.html, populateContent) visitors' comments carry on the highlights list, in
    // its own row style, oldest first, as they do in the desktop column; the composer follows them. (A composer
    // pinned to the sheet's foot would cover the highlights: the sheet runs below the screen until dragged up.)
    function sheetRow(comment) {
        const row = document.createElement('div');
        row.className = 'info-panel-comment vc-sheet-comment' + (comment.author ? ' vc-author' : '');
        const icon = document.createElement('div');
        icon.className = 'info-panel-comment-icon vc-sheet-avatar';
        icon.setAttribute('aria-hidden', 'true');
        avatarInto(icon, comment);
        const body = document.createElement('div');
        body.className = 'info-panel-comment-text';
        const text = document.createElement('span');
        text.className = 'vc-sheet-text';
        text.textContent = comment.text;
        body.append(likeable(row, metaFor(comment), comment), text);
        row.append(icon, body);
        return row;
    }
    let sheet = null;   // { container, id, list }
    function renderSheet() {
        if (!sheet) return;
        const comments = commentsFor(sheet.id);
        sheet.list.replaceChildren(...comments.map(sheetRow));
    }
    function mountSheet(container, id) {
        if (!container || !id) { sheet = null; return; }
        const section = document.createElement('section');
        section.className = 'vc-sheet';
        section.setAttribute('aria-label', 'Comments');
        section.innerHTML = '<div class="vc-sheet-list"></div>';
        const list = section.querySelector('.vc-sheet-list');
        // The box is the sheet content's last child, so it stays pinned to the foot however far the sheet scrolls.
        const compose = document.createElement('div');
        compose.className = 'vc-sheet-compose';
        compose.appendChild(makeComposer(id, draft => {
            const row = sheetRow(draft);
            row.classList.add('vc-sending');
            list.appendChild(row);
            return { settle: () => renderSheet(), fail: () => { row.remove(); renderSheet(); } };
        }, composer => window.revealInInfoPanel?.(composer)));
        container.append(section, compose);
        sheet = { container, id, list };
        renderSheet();
    }
    window.ReelComments = { mountSheet };

    if (COMMENTS_TOGGLE) document.body.classList.add('vc-comments-off');
    function attachAll() { document.querySelectorAll(REEL).forEach(attach); }
    attachAll();
    new MutationObserver(attachAll).observe(document.body, { childList: true, subtree: true });

    // One request for every reel's comments, once the page has loaded, so it never competes with the intro video.
    function startLoad() { return loading || (loading = load()); }
    const load = () => fetch(`${WORKER}/comments/all`)
        .then(r => {
            if (!r.ok) return {};
            fetchedAt = Number(r.headers.get('X-Comments-At')) || 0;
            return r.json();
        })
        .catch(() => ({}))
        .then(all => { fetched = all && typeof all === 'object' ? all : {}; threads.forEach((_, id) => fill(id)); renderSheet(); refreshCount(); });
    // A visitor who reaches a reel sooner asks for them then (enterColumn), so they are ready with its notes.
    if (document.readyState === 'complete') setTimeout(startLoad, 1500);
    else window.addEventListener('load', () => setTimeout(startLoad, 1500), { once: true });

    // The comments button (COMMENTS_TOGGLE): under the like button on desktop. Comments start closed; a press brings in
    // the column and the composer, on every reel until pressed again; phones keep their own button, which opens the project sheet.
    if (COMMENTS_TOGGLE) {
        const like = document.getElementById('likeBtn');
        if (like) {
            const button = document.createElement('button');
            button.className = 'nav-arrow-btn vc-comments-btn is-off';
            button.type = 'button';
            button.setAttribute('aria-label', 'Show comments');
            button.setAttribute('aria-pressed', 'false');
            // The bubble stops short of the slash: it is drawn through a mask with a wider line cut out along the slash,
            // leaving a 1.5px gap each side. The slash is softer than the bubble. Both the slash and the cut fade when
            // comments are hidden, so the bubble closes up whole.
            button.innerHTML = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
                + '<mask id="vcCommentsCut" maskUnits="userSpaceOnUse" x="0" y="0" width="24" height="24">'
                + '<rect width="24" height="24" fill="#fff" stroke="none"/>'
                + '<path class="vc-comments-cut" d="M4 4l16 16" stroke="#000" style="stroke: #000; stroke-width: 4.5px"/></mask>'
                + '<path mask="url(#vcCommentsCut)" d="M12 20.25c4.97 0 9-3.694 9-8.25s-4.03-8.25-9-8.25S3 7.444 3 12c0 2.104.859 4.023 2.273 5.48.432.447.74 1.04.586 1.641a4.483 4.483 0 0 1-.923 1.785A5.969 5.969 0 0 0 6 21c1.282 0 2.47-.402 3.445-1.087.81.22 1.668.337 2.555.337Z"/>'
                + '<path class="vc-comments-slash" d="M4 4l16 16"/></svg>';
            // Hiding: the pills lift away one after another from the top, the composer sinks, then the column is put
            // away. Showing: the pills rise into place one after another, as when a reel comes on screen, and the
            // composer follows. Done with the Web Animations API so pills in a pile (whose CSS animation is off)
            // move with the rest.
            const OUT = { duration: 280, easing: 'cubic-bezier(0.4, 0, 0.6, 1)', fill: 'forwards' };
            const IN = { duration: 520, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' };
            let running = [], token = 0;
            // Reading a computed value makes the browser apply the classes just set, so a transition switched back
            // on afterwards starts from where things now stand and has nothing to animate.
            const settle = section => section?.querySelectorAll('.content-info-right, .vc-dock').forEach(el => getComputedStyle(el).opacity);
            const stopRunning = () => { running.forEach(a => a.cancel()); running = []; };
            button.addEventListener('click', () => {
                const off = !closed();
                if (!off) startLoad();   // pressed before the comments were asked for
                const label = off ? 'Show comments' : 'Hide comments';
                button.setAttribute('aria-label', label); refreshCount();
                button.setAttribute('aria-pressed', String(!off));
                button.classList.toggle('is-off', off);

                const section = activeReel();
                const pills = section ? [...section.querySelectorAll('.content-info-right .comment-pill')] : [];
                const dock = section?.querySelector('.vc-dock .vc-composer');
                const mine = ++token;
                stopRunning();
                document.body.classList.add('vc-comments-switching');
                if (calm.matches || !section) {
                    document.body.classList.toggle('vc-comments-off', off);
                    document.body.classList.remove('vc-comments-switching');
                    return;
                }
                if (off) {
                    running = pills.map((pill, i) => pill.animate(
                        [{ opacity: 0, transform: 'translateY(-14px)' }],
                        { ...OUT, delay: Math.min(i, ENTER_MAX) * 35 }));
                    if (dock) running.push(dock.animate([{ opacity: 0, transform: 'translateY(10px) scale(0.98)' }], { ...OUT, duration: 300 }));
                    const total = Math.max(300, 280 + Math.max(0, Math.min(pills.length - 1, ENTER_MAX)) * 35); // the composer takes 300ms
                    setTimeout(() => {
                        if (mine !== token) return;
                        // Hide the column while its transition is still off, and let the browser take that in
                        // before the transition comes back. Otherwise the column runs its own slow fade (0.6s after
                        // 0.4s) from fully shown, and the pills, just let go, flash back for it.
                        document.body.classList.add('vc-comments-off');
                        settle(section);
                        stopRunning();
                        document.body.classList.remove('vc-comments-switching');
                    }, total + 20);
                } else {
                    document.body.classList.remove('vc-comments-off');
                    settle(section);
                    running = pills.map((pill, i) => pill.animate(
                        [{ opacity: 0, transform: 'translateY(12px) scale(0.96)', offset: 0 }],
                        { ...IN, delay: Math.min(i, ENTER_MAX) * 55 }));
                    if (dock) running.push(dock.animate([{ opacity: 0, transform: 'translateY(12px) scale(0.98)', offset: 0 }], { ...IN, delay: 120 }));
                    const total = 520 + Math.max(0, Math.min(pills.length - 1, ENTER_MAX)) * 55;
                    setTimeout(() => {
                        if (mine !== token) return;
                        settle(section);
                        document.body.classList.remove('vc-comments-switching');
                        running = [];
                    }, total + 20);
                }
            });
            const count = document.createElement('span');
            count.className = 'vc-comments-count';
            count.setAttribute('aria-hidden', 'true');
            button.appendChild(count);
            like.after(button);
            refreshCount();
        }
    }

    // How many comments the reel on screen has, under the comments button, as the like button shows its likes: with
    // comments hidden by default, the number is what invites a visitor to open them. The button grows to fit it.
    function refreshCount() {
        const button = document.querySelector('.vc-comments-btn');
        if (!button) return;
        const id = activeReel()?.dataset.videoId;
        const n = id && fetched ? commentsFor(id).length : 0;
        const label = n > 999 ? `${(n / 1000).toFixed(n < 10000 ? 1 : 0).replace(/\.0$/, '')}k` : String(n);
        if (n) button.querySelector('.vc-comments-count').textContent = label;
        button.classList.toggle('has-count', n > 0);
        const base = button.getAttribute('aria-label').replace(/ \(\d+.*\)$/, '');
        button.setAttribute('aria-label', n ? `${base} (${n} ${n === 1 ? 'comment' : 'comments'})` : base);
    }

    // Keep the "time ago" labels fresh.
    setInterval(() => {
        document.querySelectorAll('.vc-visitor-meta[data-time]').forEach(meta => {
            const when = meta.querySelector('.vc-meta-time');
            if (when) when.textContent = ` · ${ago(Number(meta.dataset.time))}`;
        });
    }, 30000);
})();
