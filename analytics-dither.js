// The nav icons' dither, carried into the dashboard (behind the visits chart's solid bars, in bar tracks,
// initials and stat tiles): an ordered dither drawn as a small SVG for each element,
// at its exact size, so the dots stay square. Elements are redrawn when they change size, when the chart picks
// another day, and when the theme switches.
(function () {
    const BAYER = [[0, 8, 2, 10], [12, 4, 14, 6], [3, 11, 1, 9], [15, 7, 13, 5]];
    const pattern = level => `<pattern id="d${level}" width="4" height="4" patternUnits="userSpaceOnUse">${
        BAYER.flatMap((row, y) => row.map((b, x) => b < level ? `<rect x="${x}" y="${y}" width="1" height="1"/>` : '')).join('')}</pattern>`;

    // Dots from `lo` to `hi` (0–16 of 16) down the element, or across it with axis 'x'; `cap` keeps that many
    // pixels solid at the top (or the right end).
    function dither(width, height, {lo, hi, axis = 'y', cap = 0}, color = '#000') {
        const w = Math.max(1, Math.round(width)), h = Math.max(1, Math.round(height)), length = axis === 'y' ? h : w;
        const used = new Set(); let bands = '';
        for (let at = 0; at < length; at += 2) {
            const t = length <= 2 ? 1 : at / (length - 2);
            const level = Math.max(0, Math.min(16, Math.round(lo + t * (hi - lo))));
            if (!level) continue;
            used.add(level);
            bands += axis === 'y' ? `<rect y="${at}" width="${w}" height="2" fill="url(#d${level})"/>` : `<rect x="${at}" width="2" height="${h}" fill="url(#d${level})"/>`;
        }
        if (cap) bands += axis === 'y' ? `<rect width="${w}" height="${cap}"/>` : `<rect x="${w - cap}" width="${cap}" height="${h}"/>`;
        const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" fill="${color}" shape-rendering="crispEdges"><defs>${[...used].map(pattern).join('')}</defs>${bands}</svg>`;
        return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
    }

    // mask: the element's own colour shows through the dots. paint: dots in --dither-color, behind its text.
    const RULES = [
        {select: '.vchart.is-days .vchart-plot', lo: 0, hi: 7},
        {select: '.bar-track', lo: 4, hi: 4},
        {select: '.comment-avatar:not(.is-author)', lo: 1, hi: 10},
        {select: '.metric', lo: 0, hi: 5}
    ];
    const drawn = new Map();

    function colorOf(el) {
        const probe = document.createElement('i');
        probe.style.cssText = 'position:absolute;color:var(--dither-color,currentColor)';
        el.append(probe);
        const color = getComputedStyle(probe).color;
        probe.remove();
        return color;
    }
    function clear(el) {
        for (const key of ['mask-image', '-webkit-mask-image', 'mask-repeat', '-webkit-mask-repeat', 'background-image', 'background-repeat', 'background-position', 'background-size']) el.style.removeProperty(key);
        drawn.delete(el);
    }
    function draw(el, rule, theme) {
        const box = el.getBoundingClientRect();
        if (!box.width || !box.height) return;
        const key = `${Math.round(box.width)}x${Math.round(box.height)} ${theme}`;
        if (drawn.get(el) === key) return;
        const set = (name, value) => el.style.setProperty(name, value, 'important');
        if (rule.mask) {
            const image = dither(box.width, box.height, rule);
            set('mask-image', image); set('-webkit-mask-image', image);
            set('mask-repeat', 'no-repeat'); set('-webkit-mask-repeat', 'no-repeat');
        } else {
            set('background-image', dither(box.width, box.height, rule, colorOf(el)));
            set('background-repeat', 'no-repeat'); set('background-position', '0 0'); set('background-size', 'auto');
        }
        drawn.set(el, key);
    }

    let queued = false;
    function update() {
        queued = false;
        const theme = document.documentElement.classList.contains('is-dark') ? 'dark' : 'light';
        const seen = new Set();
        for (const rule of RULES) for (const el of document.querySelectorAll(rule.select)) { seen.add(el); draw(el, rule, theme); }
        for (const el of [...drawn.keys()]) if (!seen.has(el)) clear(el);
    }
    const schedule = () => { if (!queued) { queued = true; requestAnimationFrame(update); } };

    new MutationObserver(schedule).observe(document.body, {childList: true, subtree: true, attributes: true, attributeFilter: ['class']});
    new MutationObserver(schedule).observe(document.documentElement, {attributes: true, attributeFilter: ['class']});
    addEventListener('resize', schedule);
    schedule();
})();
