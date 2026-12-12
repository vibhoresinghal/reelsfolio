// Case study popup. A project link marked with data-case-popup opens its case study in a rounded window over
// the reels instead of a new tab. One link can carry several chapters (case studies read one after another):
// they are stacked into one scroll, with tabs in the bar to jump between them.
(() => {
    const ARROW = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M7 17 17 7M8.5 7H17v8.5"/></svg>';
    const CHAIN = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 15l6-6M11 6l.463-.536a5 5 0 0 1 7.071 7.072l-.534.464M13 18l-.397.534a5.068 5.068 0 0 1-7.127 0a4.972 4.972 0 0 1 0-7.071l.524-.463"/></svg>';
    const CROSS = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.25" stroke-linecap="round" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18"/></svg>';
    const isLocal = ['localhost', '127.0.0.1'].includes(location.hostname);

    // The case studies live on the same site as the reels. On a local preview, read them from the local copy
    // so the popup can still tidy the page it shows.
    const resolve = url => {
        const u = new URL(url, location.href);
        if (isLocal && u.hostname === 'vibhoresinghal.com') { u.protocol = location.protocol; u.host = location.host; }
        return u;
    };
    const samePage = (a, b) => a.origin === b.origin && a.pathname.replace(/index\.html$/, '') === b.pathname.replace(/index\.html$/, '');

    let popup, stage, windowEl, scroller, chaptersEl, openLink, watcher, chapters = [], frames = [], current = 0, lastFocus = null, paused = [];

    function build() {
        popup = document.createElement('div');
        popup.className = 'case-popup';
        popup.setAttribute('role', 'dialog');
        popup.setAttribute('aria-modal', 'true');
        popup.setAttribute('aria-label', 'Case study');
        popup.innerHTML = `
            <div class="case-popup-backdrop"></div>
            <div class="case-popup-stage">
                <div class="case-popup-window" tabindex="-1"><div class="case-popup-scroll"></div><div class="case-popup-veil"><canvas class="case-popup-dither"></canvas><canvas class="case-popup-mat"></canvas></div></div>
                <div class="case-popup-rail">
                    <div class="case-popup-actions">
                        <button class="case-popup-btn case-popup-close" type="button" aria-label="Close" data-tip="Close">${CROSS}</button>
                        <a class="case-popup-btn case-popup-open" target="_blank" rel="noopener" aria-label="Open in a new tab" data-tip="New tab">${ARROW}</a>
                        <button class="case-popup-btn case-popup-copy" type="button" aria-label="Copy link" data-tip="Copy link">${CHAIN}</button>
                    </div>
                    <div class="case-popup-chapters" role="group" aria-label="Chapters"></div>
                </div>
            </div>`;
        document.body.append(popup);
        popup.addEventListener('dragstart', event => { if (event.target.closest?.('.case-popup-btn')) event.preventDefault(); });
        stage = popup.querySelector('.case-popup-stage');
        windowEl = popup.querySelector('.case-popup-window');
        scroller = popup.querySelector('.case-popup-scroll');
        window.addEventListener('resize', () => {
            fit();
            // Mid-wave, the screen has to be laid out again for the new size, or it would finish in the old shape.
            if (popup.classList.contains('is-open') && dither.cols && dither.turn < 1) { setDither(origin); paint(); }
        });
        chaptersEl = popup.querySelector('.case-popup-chapters');
        openLink = popup.querySelector('.case-popup-open');
        popup.querySelector('.case-popup-backdrop').addEventListener('click', () => close());
        popup.querySelector('.case-popup-close').addEventListener('click', () => close());
        window.addEventListener('popstate', () => { if (inHistory) close(true); });
        // A link to this case study: the reels' address with the case study's name after a #.
        const copy = popup.querySelector('.case-popup-copy');
        copy.hidden = true;
        copy.addEventListener('click', async () => {
            const address = location.origin + location.pathname + '#' + visit.slug;
            let done = false;
            try { await navigator.clipboard.writeText(address); done = true; } catch {}
            copy.dataset.tip = done ? 'Copied' : 'Not copied';
            copy.setAttribute('aria-label', done ? 'Link copied' : 'Copy link');
            copy.classList.add('is-told');
            setTimeout(() => { copy.dataset.tip = 'Copy link'; copy.setAttribute('aria-label', 'Copy link'); copy.classList.remove('is-told'); }, 2200);
        });
        chaptersEl.addEventListener('click', event => {
            const tab = event.target.closest('.case-popup-chapter');
            if (tab) go(Number(tab.dataset.index), true);
        });
        // The chapter that fills the window is the current one.
        watcher = new IntersectionObserver(entries => {
            for (const entry of entries) if (entry.isIntersecting) mark(frames.findIndex(frame => frame.parentElement === entry.target));
        }, {root: scroller, threshold: 0.6});
    }

    // The case studies are composed for a laptop screen. So the window keeps a laptop's proportions, as large as the
    // screen allows, and the page inside is laid out at a laptop's width and scaled to fill it. A MacBook and a 4K
    // monitor then show the same composition at different sizes, not a small page lost in a big frame.
    const DESIGN_WIDTH = 1320, SHAPE = 1.65, NARROW = 760;
    const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
    // The widest label a control can show, measured in the labels' own type.
    let tipMeasured = 0;
    function tipWidth() {
        if (tipMeasured) return tipMeasured;
        const ctx = document.createElement('canvas').getContext('2d');
        ctx.font = '500 12px Inter, system-ui, sans-serif';
        const labels = ['Close', 'New tab', 'Copy link', 'Copied', 'Not copied', ...(chapters.length > 1 ? chapters.map(c => c.title || '') : [])];
        tipMeasured = Math.ceil(Math.max(...labels.map(text => ctx.measureText(text).width))) + 22;
        return tipMeasured;
    }

    function fit() {
        const vw = window.innerWidth, vh = window.innerHeight;
        if (vw <= NARROW) {  // phones: the style sheet fills the screen, and the page is shown at its own size
            stage.style.width = stage.style.height = '';
            popup.classList.remove('tips-left');
            popup.style.setProperty('--case-zoom', 1);
            popup.style.setProperty('--case-ui', 1);
            return;
        }
        // The controls grow with the screen too, up to half as big again, so they do not look lost beside a large window.
        const height = vh - 2 * clamp(vh * 0.045, 16, 72);
        const ui = clamp(height * 1.65 / DESIGN_WIDTH, 1, 1.5);
        const rail = 48 * ui + 14;
        popup.style.setProperty('--case-ui', ui.toFixed(3));
        let width = Math.min(vw - 2 * clamp(vw * 0.03, 16, 64) - rail, height * SHAPE);
        // The controls' labels open to their right, so keep room for the longest one between the rail and the
        // screen's edge, narrowing the window (still centred) by as much as that takes, up to 8%. A screen too
        // narrow for that keeps the window's size and opens the labels to the left, over the window.
        const room = (vw - width - rail) / 2, needed = 12 + tipWidth() + 8;
        const short = Math.max(0, needed - room), right = 2 * short <= width * 0.08;
        if (right) width -= 2 * short;
        popup.classList.toggle('tips-left', !right);
        // Whole pixels, and centred on whole pixels, so the window's edges and the mat's lines stay sharp.
        const even = (size, room) => { const whole = Math.round(size); return (room - whole) % 2 ? whole - 1 : whole; };
        stage.style.width = `${even(width + rail, vw)}px`;
        stage.style.height = `${even(height, vh)}px`;
        popup.style.setProperty('--case-radius', `${Math.round(clamp(height * 0.036, 22, 44))}px`);
        // Never below 0.8, so text stays readable in a small window; the page just gets a narrower layout there.
        popup.style.setProperty('--case-zoom', Math.max(width / DESIGN_WIDTH, 0.8).toFixed(4));
    }

    function renderChapters() {
        chaptersEl.hidden = chapters.length < 2;
        chaptersEl.innerHTML = chapters.length < 2 ? '' : chapters.map((c, i) =>
            `<button class="case-popup-chapter" type="button" data-index="${i}" aria-label="${(c.title || '').replace(/"/g, '&quot;')}" data-tip="${(c.title || '').replace(/"/g, '&quot;')}">${i + 1}</button>`).join('');
    }

    function mark(index) {
        if (index < 0) return;
        current = index;
        chaptersEl.querySelectorAll('.case-popup-chapter').forEach((tab, i) => {
            if (i === index) tab.setAttribute('aria-current', 'true');
            else tab.removeAttribute('aria-current');
        });
        openLink.href = chapters[index].url;
        if (popup.classList.contains('is-open')) {
            // Have the next chapter waiting below, but not during the opening: starting it then would freeze the wave.
            if (!thrifty() && popup.classList.contains('is-paper')) load(index + 1);
            if (index > visit.furthest) {
                visit.furthest = index;
                report('case_chapter', {label: chapters[index].title || '', chapter: index + 1, videoId: visit.videoId});
            }
        }
    }

    // Chapters load one ahead of the reader, not all at once.
    function load(index) {
        const frame = frames[index];
        if (frame && !frame.dataset.loading) { frame.dataset.loading = '1'; frame.src = resolve(chapters[index].url).href; }
    }

    // Each chapter is its own page in its own frame, stacked in one scrolling column that snaps frame to frame.
    // A page scrolls inside its frame; at its end the browser hands the scroll to the column, which brings up
    // the next chapter. Scrolling back up at the top of a chapter returns to the end of the one before.
    function go(index, fromStart) {
        load(index);
        const frame = frames[index];
        if (fromStart) { try { frame.contentWindow.scrollTo(0, 0); } catch {} }
        scroller.scrollTo({top: frame.parentElement.offsetTop, behavior: 'smooth'});
    }

    // Browsers do not always pass a scroll from a framed page to the column around it, so the popup does it:
    // a wheel or a swipe that pushes past the top or the end of a chapter moves to the chapter before or after.
    // The end of a case study has a pull of its own (the page recentres its live prototype), so "at the end" means
    // near it and no longer moving, not only resting on the last pixel.
    let movedAt = 0;
    function handOff(win, index) {
        const left = () => win.document.documentElement.scrollHeight - win.innerHeight - win.scrollY;
        const near = direction => direction < 0 ? win.scrollY <= 1 : left() < win.innerHeight * 0.6;
        const move = direction => {
            const target = index + direction, now = performance.now();
            if (target < 0 || target >= chapters.length || now - movedAt < 900) return;
            movedAt = now;
            go(target, false);
        };
        // Arriving at the end mid-fling is not a request for the next chapter: the reader has to push again from rest.
        let restedAt = 0, restedDirection = 0, restedY = 0;
        win.addEventListener('wheel', event => {
            if (Math.abs(event.deltaY) <= Math.abs(event.deltaX) || Math.abs(event.deltaY) <= 4) return;
            const direction = Math.sign(event.deltaY), now = performance.now();
            if (!near(direction)) { restedAt = 0; return; }
            if (!restedAt || restedDirection !== direction) { restedAt = now; restedDirection = direction; restedY = win.scrollY; return; }
            if (now - restedAt < 350) return;
            if (direction < 0 || left() <= 2 || Math.abs(win.scrollY - restedY) < 8) { restedAt = 0; move(direction); }
            else { restedAt = now; restedY = win.scrollY; }
        }, {passive: true});
        win.addEventListener('scroll', () => { if (near(1)) load(index + 1); }, {passive: true});  // in good time, whatever the connection
        // Touch. A swipe counts as asking for the neighbouring chapter when it starts with the page already at (or
        // close to) that end, and the finger then travels well past whatever the page still had left to scroll.
        let startY = null, startScroll = 0, nearTop = false, nearEnd = false;
        win.addEventListener('touchstart', event => {
            if (event.touches.length !== 1) { startY = null; return; }
            startY = event.touches[0].clientY;
            startScroll = win.scrollY;
            nearTop = near(-1);
            nearEnd = near(1);
        }, {passive: true});
        win.addEventListener('touchmove', event => {
            if (startY === null) return;
            const pulled = startY - event.touches[0].clientY;  // positive: finger moved up, the page wants to go down
            const direction = Math.sign(pulled);
            if (!direction || !(direction < 0 ? nearTop : nearEnd)) return;
            const beyond = Math.abs(pulled) - Math.abs(win.scrollY - startScroll);  // finger travel the page did not follow
            if (beyond > 64) { startY = null; move(direction); }
        }, {passive: true});
        win.addEventListener('touchend', () => { startY = null; }, {passive: true});
    }

    // Runs each time a frame lands on a page, including when the reader follows a link inside it.
    // Runs as soon as a page is ready (and again on load, which does nothing the second time for the same page).
    function tidy(frame) {
        const index = frames.indexOf(frame);
        if (frame.src === 'about:blank' || index < 0) return;
        frame.classList.add('is-ready');
        let doc;
        try { doc = frame.contentDocument; } catch {}
        if (!doc || !doc.body || !frame.contentWindow.location.href.startsWith('http')) return;  // another site: leave it as it is
        if (tidied.has(doc)) return;
        tidied.add(doc);
        if (!samePage(resolve(chapters[index].url), new URL(frame.contentWindow.location.href))) return;
        if (index === 0) popup.classList.toggle('is-dark', doc.documentElement.classList.contains('is-dark'));
        const last = index === chapters.length - 1;
        // The popup has its own bar, so the page's own header goes: its links would lead away from the reels.
        // Between chapters the page's footer goes too, and the end of the page hands the scroll on to the column.
        const style = doc.createElement('style');
        style.textContent = '.top{visibility:hidden;pointer-events:none}html,body{overscroll-behavior:auto}html{scrollbar-width:none}html::-webkit-scrollbar{display:none}' + (last ? '' : '.foot{display:none}');
        doc.head.append(style);
        handOff(frame.contentWindow, index);
        const next = doc.querySelector('a.next');
        if (!next) return;
        if (last) {
            // The story ends by handing the reader on: back to the reels, with the resume beside the contact links.
            const set = (selector, text) => { const el = next.querySelector(selector); if (el) (el.firstChild?.nodeType === 3 ? el.firstChild : el).textContent = text; };
            set('.next-label', chapters.length > 1 ? 'End of the story' : 'End of the case study');
            set('.next-title', 'Back to the reels');
            set('.next-line', 'There is more work waiting there.');
            next.removeAttribute('href');
            next.setAttribute('role', 'button');
            next.tabIndex = 0;
            next.style.cursor = 'pointer';
            next.addEventListener('click', click => { click.preventDefault(); close(); });
            next.addEventListener('keydown', key => { if (key.key === 'Enter' || key.key === ' ') { key.preventDefault(); close(); } });
            const actions = doc.querySelector('.foot-actions');
            if (actions && !actions.querySelector('[data-resume]')) {
                const resume = doc.createElement('a');
                resume.href = 'https://vibhoresinghal.com/resume.html';
                resume.target = '_blank';
                resume.rel = 'noopener';
                resume.dataset.resume = '';
                resume.textContent = 'Resume';
                const arrow = actions.querySelector('svg.arrow');
                if (arrow) resume.append(arrow.cloneNode(true));
                resume.addEventListener('click', () => report('outbound_click', {label: 'resume', href: resume.href}));
                actions.prepend(resume);
            }
            return;
        }
        // The page's "next project" card becomes the seam between chapters.
        next.href = resolve(chapters[index + 1].url).href;
        const label = next.querySelector('.next-label');
        if (label) label.textContent = `Keep scrolling · ${index + 2} of ${chapters.length}`;
        next.addEventListener('click', click => {
            if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey) return;
            click.preventDefault();
            go(index + 1, true);
        });
    }

    // Opening and closing. The reels are a dark, dithered surface ruled like a cutting mat; a case study is plain
    // light paper. So the window does not pop in. It arrives as a piece of the reels' own material (the section's
    // dark colour, ruled with mat lines), and that material then turns to paper through a dither screen: cell by
    // cell, in a wave that spreads from the button that was pressed. Closing sends the wave back the other way.
    // The case study is set up ahead of time, while its reel is on screen, so none of this waits on loading.
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    let run = 0, preparedKey = '', origin = null;

    // What the visitor did with a case study goes to the site's own analytics: that it was opened, each further
    // chapter reached, and how long it was open. The page defines trackEvent; without it nothing is reported.
    const report = (action, data) => { try { window.trackEvent?.(action, data); } catch {} };
    const visit = {label: '', videoId: '', slug: '', since: 0, furthest: 0};
    // Opening adds a step to the browser's history, so that Back (the button on a phone, most of all) closes the
    // case study and does not leave the reels.
    let inHistory = false, arrived = false;
    // While the popup is up, everything else on the page is set aside for keyboards and screen readers.
    let setAside = [];
    function aside(on) {
        if (on) {
            setAside = [...document.body.children].filter(el => el !== popup && !el.inert && !['SCRIPT', 'STYLE', 'LINK'].includes(el.tagName));
            setAside.forEach(el => { el.inert = true; });
        } else {
            setAside.forEach(el => { el.inert = false; });
            setAside = [];
        }
    }

    // The screen is drawn the way the reels' background is, so the window reads as a piece of the same surface:
    //  - the same ordered (Bayer 8x8) dither on the same 2.5px dot grid;
    //  - light as a few dithered tonal steps of the section's own glow colour, worked out as the background does;
    //  - the cutting mat itself: the reels' real mat drawing, copied and kept in register with the one behind.
    const BAYER = [0, 32, 8, 40, 2, 34, 10, 42, 48, 16, 56, 24, 50, 18, 58, 26, 12, 44, 4, 36, 14, 46, 6, 38, 60, 28, 52, 20, 62, 30, 54, 22,
        3, 35, 11, 43, 1, 33, 9, 41, 51, 19, 59, 27, 49, 17, 57, 25, 15, 47, 7, 39, 13, 45, 5, 37, 63, 31, 55, 23, 61, 29, 53, 21];
    const DOT = 2.5;      // the reels' dither dot, in CSS pixels
    const STEPS = 3;      // tonal steps of the light, as in the reels
    const BAND = 0.5;     // width of the dithered edge where mat turns to paper, as a share of the whole distance
    const FORM = 0.34;    // width of the dithered edge where the mat itself forms, out ahead
    const GLOW = 0.5;     // reach of the light that runs ahead of the turning edge, in the same measure
    // Two movements, each 0 to 1: the mat forming out of nothing, and the mat turning to paper. They overlap when
    // the page is ready, and the second waits, with the mat whole, when it is not.
    const FORM_MS = 640, TURN_MS = 760, TURN_AFTER = 300;
    const dither = {form: 0, turn: 0, wait: 0, tweens: {}, canvas: null, ctx: null, image: null, far: null, bayer: null, tones: null,
        cols: 0, rows: 0, raf: 0, mat: null, matCtx: null, lines: null};
    const whole = {image: null, key: ''};  // the reels' mat drawing as a picture, for the whole screen

    function colourOf(value, fallback) {
        const probe = document.createElement('canvas').getContext('2d');
        probe.fillStyle = fallback;
        probe.fillStyle = value || fallback;
        probe.fillRect(0, 0, 1, 1);
        return probe.getImageData(0, 0, 1, 1).data;
    }

    // Copy the reels' cutting mat (its painted lines, ticks and labels) into a picture.
    function drawMat() {
        const source = document.querySelector('.bg-grid-cutting-mat');
        const key = `${innerWidth}x${innerHeight}`;
        if (!source || whole.key === key) return;
        whole.key = key;
        const copy = source.cloneNode(false);
        for (const group of source.children) {
            if (group.matches('g[stroke^="#"], g[fill^="#"]')) copy.append(group.cloneNode(true));
        }
        copy.removeAttribute('class');
        copy.setAttribute('xmlns', 'http://www.w3.org/2000/svg');
        copy.setAttribute('width', innerWidth);
        copy.setAttribute('height', innerHeight);
        const picture = new Image();
        picture.onload = () => { if (whole.key === key) { whole.image = picture; if (popup?.classList.contains('is-open')) cutMat(); } };
        picture.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(copy));
    }

    // Cut the window's piece out of that picture, in the section's mat colour and at the mat's own strength.
    function cutMat() {
        if (!whole.image || !dither.mat) return;
        const win = windowEl.getBoundingClientRect(), layer = document.getElementById('bgLayer');
        const style = layer ? getComputedStyle(layer) : null;
        const scale = dither.sharp;
        dither.lines ||= document.createElement('canvas');
        dither.lines.width = dither.mat.width;
        dither.lines.height = dither.mat.height;
        const ctx = dither.lines.getContext('2d');
        ctx.globalAlpha = parseFloat(style?.getPropertyValue('--mat-grid-opacity')) || 0.29;
        ctx.drawImage(whole.image, -win.left * scale, -win.top * scale, innerWidth * scale, innerHeight * scale);
        ctx.globalAlpha = 1;
        ctx.globalCompositeOperation = 'source-in';
        ctx.fillStyle = style?.getPropertyValue('--mat-line-color').trim() || '#f2dbcf';
        ctx.fillRect(0, 0, dither.lines.width, dither.lines.height);
    }

    // Lay the screen out for the window as it is now. Run once per opening or closing, not per frame.
    function setDither(trigger) {
        dither.canvas ||= popup.querySelector('.case-popup-dither');
        dither.mat ||= popup.querySelector('.case-popup-mat');
        const win = windowEl.getBoundingClientRect();
        // The reels' dot, snapped to whole device pixels so no dot or line is smeared across two (smearing is what
        // makes edges shimmer as they move). Coarser only if the window is vast.
        const ratio = devicePixelRatio || 1;
        const cell = Math.round(Math.max(DOT, Math.sqrt(win.width * win.height / 700000)) * ratio) / ratio;
        const cols = Math.max(1, Math.ceil(win.width / cell)), rows = Math.max(1, Math.ceil(win.height / cell));
        if (cols !== dither.cols || rows !== dither.rows) {
            dither.canvas.width = dither.cols = cols;
            dither.canvas.height = dither.rows = rows;
            dither.ctx = dither.canvas.getContext('2d');
            dither.image = dither.ctx.createImageData(cols, rows);
            dither.far = new Float32Array(cols * rows);
            dither.bayer = new Float32Array(cols * rows);
            for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) dither.bayer[i] = (BAYER[(y & 7) * 8 + (x & 7)] + 0.5) / 64;
        }
        dither.canvas.style.width = `${cols * cell}px`;
        dither.canvas.style.height = `${rows * cell}px`;
        const sharp = ratio * win.width * win.height > 6000000 / ratio ? 1 : ratio;  // device pixels, one for one
        dither.mat.width = Math.ceil(cols * cell * sharp);
        dither.mat.height = Math.ceil(rows * cell * sharp);
        dither.mat.style.width = `${dither.mat.width / sharp}px`;
        dither.mat.style.height = `${dither.mat.height / sharp}px`;
        dither.sharp = sharp;
        dither.matCtx = dither.mat.getContext('2d');
        drawMat();
        cutMat();

        const box = trigger?.isConnected ? trigger.getBoundingClientRect() : null;
        const seen = box && box.width && box.bottom > 0 && box.top < innerHeight;
        const ox = seen ? (box.left + box.width / 2 - win.left) / cell : cols / 2;
        const oy = seen ? (box.top + box.height / 2 - win.top) / cell : rows / 2;
        const reach = Math.max(Math.hypot(ox, oy), Math.hypot(cols - ox, oy), Math.hypot(ox, rows - oy), Math.hypot(cols - ox, rows - oy));
        dither.centre = [ox * cell, oy * cell];
        dither.reach = reach * cell;
        for (let y = 0, i = 0; y < rows; y++) for (let x = 0; x < cols; x++, i++) dither.far[i] = Math.hypot(x - ox, y - oy) / reach;

        // The mat's colour is the section colour. Its lit colour is the section's own hue pushed bright and
        // saturated, the recipe the reels' background uses for its glow; the tones run from one to the other.
        const [r, g, b] = [...colourOf(getComputedStyle(document.documentElement).getPropertyValue('--active-bg-color').trim(), '#111')].map(v => v / 255);
        const peak = Math.max(r, g, b, 0.035);
        let lit = [r, g, b].map(v => Math.pow(v / peak, 1.25) * 0.72);
        lit = lit.map((v, k) => v + ([0.83, 0.9, 0.94][k] - v) * 0.12);
        dither.tones = new Uint8ClampedArray(65 * 3);
        for (let level = 0; level <= 64; level++) {
            const amount = level / 64 * 0.34;  // a little over the background's own strength (0.29), so the wave still reads
            [r, g, b].forEach((v, k) => { dither.tones[level * 3 + k] = (v + (lit[k] - v) * amount) * 255; });
        }
    }

    // Paint the screen as it stands. Going out from the button a cell is, in turn: paper; mat turning to paper;
    // lit mat; mat still forming out of nothing; nothing.
    function paint() {
        const {image, far, bayer, tones, form, turn, wait} = dither, data = image.data;
        const formFront = form * (1 + FORM);                       // cells inside it have formed
        const turnFront = turn * (1 + BAND + GLOW) - GLOW;         // cells inside it have turned to paper
        for (let i = 0, o = 0; i < far.length; i++, o += 4) {
            const threshold = bayer[i];
            const p = (turnFront - far[i]) / BAND;
            if (p > threshold || (formFront - far[i]) / FORM <= threshold) { data[o + 3] = 0; continue; }
            // Light on the mat: strongest at the turning edge, falling away ahead of it, in dithered tonal steps.
            // While the page is still on its way, a faint light breathes out from the button instead.
            let light = Math.max(1 + p * BAND / GLOW, wait * (1 - far[i] / 0.7));
            light = light <= 0 ? 0 : light >= 1 ? 1 : light * light * (3 - 2 * light);
            const stepped = Math.floor(light * STEPS + threshold) / STEPS;
            const level = ((light + (stepped - light) * 0.88) * 64 + 0.5 | 0) * 3;
            data[o] = tones[level]; data[o + 1] = tones[level + 1]; data[o + 2] = tones[level + 2]; data[o + 3] = 255;
        }
        dither.ctx.putImageData(image, 0, 0);
        // The mat lines show only where there is mat.
        const ctx = dither.matCtx, {width, height} = dither.mat;
        ctx.globalCompositeOperation = 'source-over';
        ctx.clearRect(0, 0, width, height);
        if (dither.lines && form > 0 && turn < 1) {
            ctx.drawImage(dither.lines, 0, 0);
            ctx.globalCompositeOperation = 'destination-in';
            ctx.imageSmoothingEnabled = false;
            ctx.drawImage(dither.canvas, 0, 0, width, height);
        }
        // The page sits under the screen, so it is kept to the part where the mat is already whole: outside it there
        // is only the reel behind. Once everything is paper the limit goes.
        const whole = (formFront - FORM) * dither.reach;
        scroller.style.clipPath = turn >= 1 ? '' : `circle(${Math.max(0, whole).toFixed(1)}px at ${dither.centre[0].toFixed(1)}px ${dither.centre[1].toFixed(1)}px)`;
    }

    // Move form and/or turn towards new values: {form: [to, ms, delay], turn: [to, ms, delay]}. A movement already
    // under way for a value is replaced. `done` runs once every movement has finished.
    const ease = t => (1 - Math.cos(Math.PI * t)) / 2;  // eases in and out: no sudden start or stop
    function animate(spec, done) {
        const now = performance.now();
        for (const [key, [to, ms, delay = 0]] of Object.entries(spec)) {
            dither.tweens[key] = {from: dither[key], to, start: now + delay, ms: Math.max(1, ms)};
        }
        dither.done = done;
        if (!dither.raf) dither.raf = requestAnimationFrame(step);
    }
    function step(now) {
        dither.raf = 0;
        // A frame the browser could not draw in time is waited out, not skipped: the movements resume where they
        // were instead of jumping ahead to where the clock says they should be.
        const late = dither.last ? now - dither.last - 50 : 0;
        if (late > 0) for (const t of Object.values(dither.tweens)) t.start += late;
        dither.last = now;
        let busy = false;
        for (const [key, t] of Object.entries(dither.tweens)) {
            const k = Math.min(1, Math.max(0, (now - t.start) / t.ms));
            dither[key] = t.from + (t.to - t.from) * ease(k);
            if (k < 1) busy = true; else delete dither.tweens[key];
        }
        // Waiting for the page: the mat is whole and nothing turns, so let the light breathe.
        const waiting = popup.classList.contains('is-open') && !popup.classList.contains('is-closing') &&
            !popup.classList.contains('is-lit') && dither.form >= 1;
        dither.wait = waiting ? 0.32 * (0.5 - 0.5 * Math.cos(now / 520)) : 0;
        paint();
        if (busy || waiting) dither.raf = requestAnimationFrame(step);
        else { dither.last = 0; const done = dither.done; dither.done = null; done?.(); }
    }

    // Turn the mat to paper once the window is up and its page is ready. Until then the mat forms, and waits.
    function reveal(token) {
        if (token !== run || !popup.classList.contains('is-open') || popup.classList.contains('is-closing')) return;
        if (!popup.classList.contains('is-lit') || dither.tweens.turn || dither.turn >= 1) return;
        const formLeft = dither.tweens.form ? Math.max(0, dither.tweens.form.start + dither.tweens.form.ms - performance.now()) : 0;
        animate({turn: [1, TURN_MS, Math.max(0, formLeft - (FORM_MS - TURN_AFTER))]}, () => {
            if (token === run && dither.turn >= 1) { popup.classList.add('is-paper'); loadNextSoon(token); }
        });
    }

    // The first page counts as ready once it has finished starting up: loaded, its own load-time work done (the
    // page lays its scroll animations out again on load, a burst of work of its own), and the browser idle. Turning
    // to paper any earlier would put that work in the middle of the wave. A page whose pictures are slow to arrive
    // waits no more than a second and a half after its scripts have run (DOMContentLoaded).
    const tidied = new WeakSet();
    function watchReady(frame, onReady) {
        let fired = false, settling = false, startedAt = 0;
        // Drawing the page for the first time can hold the screen up for a moment, so ready means drawn: two frames
        // of the reels' own have gone by since.
        const drawn = () => requestAnimationFrame(() => requestAnimationFrame(done));
        const done = () => { if (fired) return; fired = true; clearInterval(poll); onReady(); };
        const settle = win => {
            if (settling) return;
            settling = true;
            if (win.requestIdleCallback) win.requestIdleCallback(drawn, {timeout: 300});
            else setTimeout(drawn, 50);
        };
        const poll = setInterval(() => {
            let win, doc;
            try { win = frame.contentWindow; doc = frame.contentDocument; } catch { done(); return; }  // another site: nothing to wait for
            if (!doc || !win.location.href.startsWith('http')) return;  // still the empty page a new frame starts with
            if (doc.readyState === 'complete') { settle(win); return; }
            const nav = win.performance.getEntriesByType('navigation')[0];
            if (nav && nav.domContentLoadedEventEnd > 0) {
                startedAt ||= performance.now();
                if (performance.now() - startedAt > 1500) done();
            }
        }, 30);
    }

    // Build the frames for a link and, unless told to hold, start its first page, without showing anything.
    function prepare(list, start = true) {
        if (!popup) build();
        const key = JSON.stringify(list);
        if (key === preparedKey) { if (start && !popup.classList.contains('is-open')) load(0); return; }
        if (popup.classList.contains('is-open')) return;
        preparedKey = key;
        chapters = list;
        tipMeasured = 0;
        renderChapters();
        fit();
        watcher.disconnect();
        scroller.textContent = '';
        popup.classList.remove('is-lit');
        frames = chapters.map((chapter, i) => {
            const frame = document.createElement('iframe');
            frame.className = 'case-popup-frame';
            frame.title = chapter.title || 'Case study';
            frame.addEventListener('load', () => tidy(frame));
            if (i === 0) watchReady(frame, () => {
                tidy(frame);
                if (key !== preparedKey) return;
                popup.classList.add('is-lit');
                rest(frame);
                reveal(run);
            });
            const slot = document.createElement('div');
            slot.className = 'case-popup-slot';
            slot.append(frame);
            scroller.append(slot);
            watcher.observe(slot);
            return frame;
        });
        scroller.scrollTop = 0;
        if (start) load(0);
        mark(0);
    }

    // A page starting up takes the whole of the browser's attention for a moment (on a laptop its scripts run for
    // about half a second in three bursts; longer on a phone), and the reels share that attention with it. Started
    // during the opening, those bursts freeze the wave. So a page is started well ahead of time, or, when it is
    // asked for before then, its files are only downloaded at first, which costs no attention, and the page is
    // started once the mat has formed: its bursts then fall while the mat only breathes.
    const warmed = new Set();
    function warm(list) {
        const url = resolve(list[0].url);
        if (warmed.has(url.href) || url.origin !== location.origin) return;
        warmed.add(url.href);
        fetch(url.href, {credentials: 'same-origin'}).then(response => response.ok ? response.text() : '').then(html => {
            if (!html) return;
            // Parsed only to read addresses: a parsed document fetches and runs nothing.
            const doc = new DOMParser().parseFromString(html, 'text/html');
            const wanted = doc.querySelectorAll('link[rel="stylesheet"][href], link[rel="preload"][href], script[src], img[src]:not([loading="lazy"])');
            for (const el of wanted) {
                const file = new URL(el.getAttribute('href') || el.getAttribute('src'), url);
                if (file.origin === location.origin) fetch(file.href, {credentials: 'same-origin'}).catch(() => {});
            }
        }).catch(() => {});
    }
    // Hold off the next chapter until the window is all paper, so it cannot interrupt the opening either.
    function loadNextSoon(token) {
        setTimeout(() => { if (token === run && !thrifty() && popup.classList.contains('is-open')) load(current + 1); }, 400);
    }

    // A page that is waiting out of sight should not be playing its recordings.
    const videosIn = frame => { try { return [...frame.contentDocument.querySelectorAll('video')]; } catch { return []; } };
    function rest(frame) { if (!popup.classList.contains('is-open')) videosIn(frame).forEach(video => video.pause()); }
    function wake(frame) {
        try { frame.contentDocument.querySelector('.story-stage video.is-on, .hero video')?.play().catch(() => {}); } catch {}
    }

    function open(list, trigger) {
        prepare(list, false);
        const token = ++run;
        const holding = !frames[current]?.dataset.loading;
        if (holding) {
            warm(list);
            setTimeout(() => { if (token === run) load(current); }, still.matches ? 0 : FORM_MS);
        }
        origin = trigger || null;
        lastFocus = trigger || document.activeElement;
        // Hold the reel while the case study is up, and pick it back up on close.
        paused = [...document.querySelectorAll('video')].filter(video => !video.paused);
        paused.forEach(video => video.pause());
        document.body.classList.add('case-popup-open');
        aside(true);
        popup.setAttribute('aria-label', `Case study: ${trigger?.dataset?.caseLabel || chapters[0].title || ''}`.replace(/: $/, ''));
        popup.classList.remove('is-closing', 'is-paper');
        popup.classList.add('is-open');
        Object.assign(visit, {label: trigger?.dataset?.caseLabel || chapters[0].title || '', videoId: trigger?.dataset?.caseVideo || '', slug: trigger?.dataset?.caseSlug || '', since: performance.now(), furthest: current});
        report('case_open', {label: visit.label, videoId: visit.videoId, chapter: current + 1});
        popup.querySelector('.case-popup-copy').hidden = !visit.slug;
        // While a case study is up the address carries its name, so the address bar is itself a link to it.
        const named = visit.slug ? '#' + visit.slug : '';
        if (arrived) { arrived = false; }  // came in by such a link: the address already says so, and Back should leave
        else if (!inHistory) { try { history.pushState({casePopup: true}, '', named || location.href); inHistory = true; } catch {} }
        if (frames[current]) wake(frames[current]);
        windowEl.focus({preventScroll: true});
        if (still.matches) { popup.classList.add('is-paper'); loadNextSoon(token); return; }
        setDither(origin);
        cancelAnimationFrame(dither.raf);
        dither.raf = 0; dither.last = 0;
        dither.tweens = {};
        dither.form = 0;
        dither.turn = 0;
        paint();  // nothing yet
        animate({form: [1, FORM_MS]});
        reveal(token);
    }

    function close(viaBack) {
        if (!popup || !popup.classList.contains('is-open') || popup.classList.contains('is-closing')) return;
        const token = ++run;
        report('case_close', {label: visit.label, videoId: visit.videoId, chapter: visit.furthest + 1, seconds: (performance.now() - visit.since) / 1000});
        // Closed some other way than Back: take the history step back out, so Back is not left pointing at nothing.
        if (inHistory) { inHistory = false; if (viaBack !== true) { try { history.back(); } catch {} } }
        else if (location.hash === '#' + visit.slug) { try { history.replaceState(null, '', location.pathname + location.search); } catch {} }
        const finish = () => {
            if (token !== run) return;
            popup.classList.remove('is-open', 'is-closing', 'is-paper');
            frames.forEach(frame => videosIn(frame).forEach(video => video.pause()));  // kept ready for next time, but quiet
        };
        popup.classList.add('is-closing');
        popup.classList.remove('is-paper');
        document.body.classList.remove('case-popup-open');
        aside(false);
        paused.forEach(video => video.play().catch(() => {}));
        paused = [];
        lastFocus?.focus?.({preventScroll: true, focusVisible: false});
        if (still.matches) { finish(); return; }
        // The paper turns back to mat and the mat unforms, both closing in on the button.
        setDither(origin);
        const turning = dither.turn > 0 ? 420 : 0;
        animate({turn: [0, turning || 1], form: [0, 420, turning ? 260 : 0]}, finish);
    }

    const listOf = link => {
        try { const list = JSON.parse(decodeURIComponent(link.dataset.casePopup)); return Array.isArray(list) && list.length ? list : null; } catch { return null; }
    };

    // The buttons carry the page's address in data-href, not href, so hovering one shows no address at the bottom
    // of the window. A plain click or Enter/Space opens the popup; Ctrl/Cmd/Shift-click or a middle click still
    // opens the page in a new tab, as a link would.
    const inNewTab = link => {
        const href = link.dataset.href || link.getAttribute('href');
        if (!href) return;
        window.open(href, '_blank', 'noopener');
        report('outbound_click', {label: link.dataset.caseLabel || (link.textContent || '').trim(), href});
    };
    document.addEventListener('click', event => {
        const link = event.target.closest('a[data-case-popup]');
        if (!link || event.defaultPrevented || event.button !== 0) return;
        event.preventDefault();
        if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) { inNewTab(link); return; }
        const list = listOf(link);
        if (list) open(list, link);
    });
    document.addEventListener('auxclick', event => {
        const link = event.target.closest('a[data-case-popup]');
        if (link && event.button === 1) { event.preventDefault(); inNewTab(link); }
    });
    document.addEventListener('keydown', event => {
        const link = event.target.closest?.('a[data-case-popup]');
        if (!link || (event.key !== 'Enter' && event.key !== ' ')) return;
        event.preventDefault();
        const list = listOf(link);
        if (list) open(list, link);
    });

    // Getting ready early, in two steps. A button that has been on screen for a moment only has its case study's
    // files downloaded into the browser's cache: network work, nothing that competes with the reels. Building the
    // hidden page itself (parsing it and running its scripts, on the same thread as the reels) waits for a sign
    // of intent: pointing at, touching or tabbing to the button.
    const idle = window.requestIdleCallback || (callback => setTimeout(callback, 200));
    // On a slow or metered connection nothing is fetched on the off-chance: a case study loads when its button is
    // pointed at or touched, and a following chapter when the reader nears the end of the one before.
    const thrifty = () => { const c = navigator.connection; return Boolean(c && (c.saveData || /(^|-)(2g|3g)$/.test(c.effectiveType || ''))); };
    // Pointing at or touching a button usually comes just before the click, so its files are downloaded at once,
    // and its page is started only if no click has followed.
    let intent = 0;
    const eager = event => {
        const link = event.target.closest?.('a[data-case-popup]');
        const list = link && listOf(link);
        if (!list) return;
        warm(list);
        clearTimeout(intent);
        intent = setTimeout(() => { if (!popup?.classList.contains('is-open')) prepare(list); }, 600);
    };
    document.addEventListener('pointerover', eager, {passive: true});
    document.addEventListener('touchstart', eager, {passive: true});
    document.addEventListener('focusin', eager);
    const dwell = new WeakMap();
    const inView = new IntersectionObserver(entries => {
        for (const entry of entries) {
            clearTimeout(dwell.get(entry.target));
            if (!entry.isIntersecting) continue;
            dwell.set(entry.target, setTimeout(() => idle(() => {
                const list = listOf(entry.target);
                if (list && !thrifty()) warm(list);
            }), 700));
        }
    }, {threshold: 0.9});
    // On a phone the button sits in a panel that is closed until asked for, so it is never seen ahead of time.
    // A reel settling on screen counts instead.
    const reelSettle = new WeakMap();
    const reelInView = new IntersectionObserver(entries => {
        for (const entry of entries) {
            clearTimeout(reelSettle.get(entry.target));
            if (!entry.isIntersecting) continue;
            reelSettle.set(entry.target, setTimeout(() => idle(() => {
                const link = entry.target.querySelector('a[data-case-popup]');
                const list = link && listOf(link);
                if (list && !thrifty()) warm(list);
            }), 600));
        }
    }, {threshold: 0.6});
    const seenLinks = new WeakSet();
    let scan = 0;
    const findLinks = () => {
        scan = 0;
        for (const link of document.querySelectorAll('a[data-case-popup]')) {
            if (!seenLinks.has(link)) {
                seenLinks.add(link);
                inView.observe(link);
                const reel = link.closest('.video-section');
                if (reel) reelInView.observe(reel);
            }
        }
    };
    // Arriving by a link to a case study (…/#growth): go to its reel and open it, once the reels are on the page.
    let wanted = decodeURIComponent(location.hash.slice(1));
    function arrive() {
        if (!wanted) return;
        const link = [...document.querySelectorAll('a.content-link[data-case-popup]')].find(a => a.dataset.caseSlug === wanted);
        const list = link && listOf(link);
        if (!list) return;
        wanted = '';
        const section = link.closest('.video-section');
        const index = [...document.querySelectorAll('.landing-section, .video-section')].indexOf(section);
        try { if (index > 0 && typeof window.scrollToVideo === 'function') window.scrollToVideo(index, false); else section?.scrollIntoView(); } catch {}
        arrived = true;
        setTimeout(() => open(list, link), 350);  // after the reel has taken its place
    }
    const baseFindLinks = findLinks;
    new MutationObserver(() => { if (!scan) scan = setTimeout(() => { baseFindLinks(); arrive(); }, 400); }).observe(document.documentElement, {childList: true, subtree: true});
    findLinks();
    arrive();
    // The same if the name is added to the address while the reels are already open.
    window.addEventListener('hashchange', () => {
        if (popup?.classList.contains('is-open')) return;
        wanted = decodeURIComponent(location.hash.slice(1));
        arrive();
    });

    // While the popup is up the keyboard belongs to it: Escape closes, Tab goes round its own controls and the
    // case study, and nothing reaches the reels behind.
    window.addEventListener('keydown', event => {
        if (!popup || !popup.classList.contains('is-open')) return;
        if (event.key === 'Escape') { event.preventDefault(); close(); }
        if (event.key === 'Tab') {
            const stops = [...popup.querySelectorAll('button, a[href]')].filter(el => el.offsetParent !== null);
            const first = frames[current] || stops[0], last = stops[stops.length - 1];
            const at = document.activeElement;
            if (event.shiftKey && (at === windowEl || at === first || at === stops[0] && !frames[current])) { event.preventDefault(); last?.focus(); }
            else if (!event.shiftKey && at === last) { event.preventDefault(); first?.focus(); }
            return;
        }
        event.stopImmediatePropagation();
    }, true);

    window.CasePopup = {open, close: () => close()};
})();
