/* Event-driven placement and volume UI; no permanent animation loop. */
(() => {
    'use strict';
    const control = document.getElementById('volumeControl');
    const rail = document.getElementById('fixedNavArrows');
    const button = document.getElementById('soundBtn');
    const slider = document.getElementById('videoVolume');
    const scroller = document.getElementById('mainScrollContainer');
    if (!control || !rail || !button || !slider) return;

    let scheduled = 0;
    let dragging = false;
    let closeTimer = 0;
    let observedFrame = null;
    const hover = matchMedia('(hover: hover) and (pointer: fine)');
    const expandable = matchMedia('(min-width: 601px) and (hover: hover) and (pointer: fine)');
    const MIN_LENGTH = 150, MAX_LENGTH = 196; // the downward control, open, button included

    function syncVolume() {
        const value = isMuted ? 0 : Math.round(playbackVolume * 100);
        slider.value = String(value);
        slider.style.setProperty('--volume-fill', value + '%');
        slider.setAttribute('aria-valuetext', isMuted ? 'Muted' : value + '%');
        // The icon's waves follow the level: one up to half volume, two above it.
        control.dataset.level = value > 50 ? 'high' : 'low';
        button.setAttribute('aria-pressed', String(isMuted));
    }

    function expanded(open) {
        open = Boolean(open && expandable.matches && !control.hasAttribute('data-below'));
        clearTimeout(closeTimer);
        if (!open && document.activeElement === slider) button.focus();
        clearTimeout(closeTimer);
        control.classList.toggle('is-expanded', open);
        slider.tabIndex = open ? 0 : -1;
        if (open) armCollapse(2000);
    }

    function armCollapse(delay) {
        clearTimeout(closeTimer);
        closeTimer = setTimeout(() => {
            if (!dragging && !(hover.matches && control.matches(':hover'))) expanded(false);
        }, delay);
    }

    function deferClose() {
        armCollapse(600);
    }

    function keepMobileControls() {
        if (typeof showMobilePlaybackControls === 'function') showMobilePlaybackControls();
    }

    control.addEventListener('pointerenter', () => { if (hover.matches) expanded(true); });
    control.addEventListener('pointerleave', deferClose);
    control.addEventListener('pointermove', () => {
        if (control.classList.contains('is-expanded') && !dragging) armCollapse(2000);
    }, { passive: true });
    control.addEventListener('focusin', () => expanded(true));
    control.addEventListener('focusout', deferClose);
    control.addEventListener('pointerdown', event => {
        event.stopPropagation();
        keepMobileControls();
        if (event.pointerType !== 'mouse') expanded(true);
        else if (control.classList.contains('is-expanded')) armCollapse(2000);
    });
    control.addEventListener('click', event => event.stopPropagation());
    control.addEventListener('keydown', event => {
        event.stopPropagation();
        if (control.classList.contains('is-expanded')) armCollapse(2000);
        if (event.key === 'Escape') {
            button.focus();
            expanded(false);
        }
    });
    document.addEventListener('pointerdown', event => {
        if (!control.contains(event.target)) expanded(false);
    }, { passive: true });

    slider.addEventListener('pointerdown', event => {
        if (!expandable.matches) return;
        dragging = true;
        slider.setPointerCapture(event.pointerId);
        keepMobileControls();
        clearTimeout(mobileControlsTimer);
    });
    const endDrag = () => {
        dragging = false;
        keepMobileControls();
        deferClose();
    };
    slider.addEventListener('pointerup', endDrag);
    slider.addEventListener('pointercancel', endDrag);
    slider.addEventListener('lostpointercapture', endDrag);
    slider.addEventListener('input', () => {
        setPlaybackVolume(Number(slider.value) / 100);
        armCollapse(2000);
        keepMobileControls();
        if (dragging) clearTimeout(mobileControlsTimer);
    });
    window.addEventListener('reelsfolio:volumechange', syncVolume);
    // Over the open control the wheel sets the volume (up is louder), instead of moving to the next reel.
    const WHEEL_STEP = 100;  // about one notch of a mouse wheel: 5%
    let wheelRest = 0;
    control.addEventListener('wheel', event => {
        if (!control.classList.contains('is-expanded')) return;
        event.preventDefault();
        event.stopPropagation();
        wheelRest += event.deltaMode === 1 ? event.deltaY * 16 : event.deltaY;
        const steps = Math.trunc(wheelRest / WHEEL_STEP);
        if (!steps) return;
        wheelRest -= steps * WHEEL_STEP;
        const level = isMuted ? 0 : Math.round(playbackVolume * 100);
        setPlaybackVolume(Math.max(0, Math.min(100, level - steps * 5)) / 100);
        armCollapse(2000);
    }, { passive: false });

    function place() {
        scheduled = 0;
        if (document.hidden) return;
        const section = document.querySelector('.video-section.active, .landing-section.active');
        const frame = section?.querySelector('.video-frame, .landing-video-frame');
        if (!frame) return;
        if (frame !== observedFrame) {
            if (observedFrame) resizeObserver?.unobserve(observedFrame);
            observedFrame = frame;
            resizeObserver?.observe(frame);
            expanded(false);
        }
        // The settled frame is centred in its section. Ignore its scroll/entry
        // transform so the sound control does not bounce between reel entrances.
        let safeTop = window.innerWidth <= 600 ? 16 : 12;
        // On a narrow screen the Background button sits in the same top-right corner: start below it.
        const launcher = document.querySelector('.background-launcher');
        const launcherBox = launcher?.getBoundingClientRect();
        const railBox = rail.getBoundingClientRect();
        const crowded = Boolean(launcherBox?.width && launcherBox.left < railBox.left + 48 && launcherBox.right > railBox.left);
        if (crowded) safeTop = Math.max(safeTop, Math.round(launcherBox.bottom) + 10);
        const frameTop = Math.max(safeTop, (section.clientHeight - frame.offsetHeight) / 2);
        // The rail is vertically centred with translateY(-50%). Use layout
        // coordinates rather than its animated rectangle: intro transforms
        // must not be baked into the sound control's permanent offset.
        const railTop = rail.offsetTop - rail.offsetHeight / 2;
        const top = Math.min(frameTop, railTop - 48 - 24);
        let offset = Math.max(safeTop, top) - railTop, shift = 0;
        // A short screen may leave no room above the rail once the Background button is cleared. Then the
        // control goes just below the rail's last button or, failing that, beside the Background button.
        const squeezed = offset > -48 - 10;
        const below = squeezed && railTop + rail.offsetHeight + 10 + 48 <= window.innerHeight - 8;
        if (below) offset = rail.offsetHeight + 10;
        else if (squeezed && crowded) {
            offset = Math.round(launcherBox.top + launcherBox.height / 2 - 24) - railTop;
            shift = Math.round(launcherBox.left - 10 - 48 - railBox.left);
        }
        control.style.setProperty('--volume-shift', shift + 'px');
        control.toggleAttribute('data-below', squeezed);
        control.style.setProperty('--volume-offset', offset + 'px');
        // The control opens downward, into the gap above the rail's first button: opening sideways it would run
        // over the comments column beside the rail, or off the screen beside a landscape video.
        const vertical = !below;
        control.toggleAttribute('data-vertical', vertical);
        if (vertical) {
            const room = -offset - 14;  // from the control's top down to the rail's first button, less a gap
            control.style.setProperty('--volume-length', Math.round(Math.max(MIN_LENGTH, Math.min(MAX_LENGTH, room))) + 'px');
        }
        if (!control.hasAttribute('data-positioned')) {
            // The first placing is not an entrance of its own: the button simply joins the others, which have
            // their own reveal.
            control.style.transition = 'none';
            control.setAttribute('data-positioned', '');
            void control.offsetWidth;
            control.style.transition = '';
        }
    }

    function schedule() {
        if (!scheduled) scheduled = requestAnimationFrame(place);
    }
    const resizeObserver = 'ResizeObserver' in window ? new ResizeObserver(schedule) : null;
    resizeObserver?.observe(rail);
    new MutationObserver(records => {
        if (records.some(record => record.target === document.body && record.attributeName === 'class')) {
            const body = document.body.classList;
            const immersive = body.contains('desktop-immersive-mode') ||
                body.contains('fullscreen-cursor-hidden') ||
                (body.contains('mobile-immersive-mode') && !body.contains('mobile-controls-visible'));
            if (immersive && control.classList.contains('is-expanded')) expanded(false);
        }
        if (records.some(record => record.type === 'childList' ||
            record.target === document.body || record.target === rail ||
            record.target.matches?.('.video-section, .landing-section, .video-frame, .landing-video-frame'))) schedule();
    }).observe(document.body, { subtree: true, childList: true, attributes: true, attributeFilter: ['class'] });
    // Newly inserted videos inherit the chosen level before playback starts.
    document.addEventListener('play', event => {
        if (event.target instanceof HTMLVideoElement) event.target.volume = playbackVolume;
    }, true);
    scroller?.addEventListener('scroll', schedule, { passive: true });
    window.addEventListener('resize', schedule, { passive: true });
    expandable.addEventListener('change', () => {
        dragging = false;
        expanded(false);
        schedule();
    });
    document.addEventListener('visibilitychange', schedule);
    rail.addEventListener('transitionend', schedule);
    syncVolume();
    schedule();
})();
