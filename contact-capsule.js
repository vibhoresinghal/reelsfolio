/* Contact capsule: the first time a visitor reaches a reel in a visit, the capsule opens by itself for a moment,
   so they learn there is something inside it. After that it opens only on hover or keyboard focus. */
(() => {
    'use strict';
    const capsule = document.getElementById('contactCapsule');
    if (!capsule) return;
    const KEY = 'reelfolio.contact-hinted';
    const wide = matchMedia('(min-width: 1025px)');
    const still = matchMedia('(prefers-reduced-motion: reduce)');
    const seen = () => { try { return sessionStorage.getItem(KEY) === '1'; } catch { return false; } };
    const remember = () => { try { sessionStorage.setItem(KEY, '1'); } catch {} };

    let timer = 0, waiting = 0;
    function check() {
        waiting = 0;
        if (seen() || !wide.matches || still.matches) return;
        if (!document.querySelector('.video-section.active') || document.body.classList.contains('case-popup-open')) return;
        remember();
        watch.disconnect();
        // Let the reel settle in, then open briefly.
        timer = setTimeout(() => {
            capsule.classList.add('is-open');
            timer = setTimeout(() => capsule.classList.remove('is-open'), 2200);
        }, 900);
    }
    function schedule() {
        if (!waiting) waiting = setTimeout(check, 250);
    }
    // Moving away mid-hint closes it at once.
    capsule.addEventListener('pointerenter', () => { clearTimeout(timer); capsule.classList.remove('is-open'); });
    // The initials and name take you back to the intro, from any reel.
    capsule.querySelector('.contact-capsule-home')?.addEventListener('click', () => {
        capsule.classList.remove('is-open');
        if (typeof window.scrollToVideo === 'function') window.scrollToVideo(0, true);
        else document.querySelector('.landing-section')?.scrollIntoView({behavior: 'smooth'});
    });

    // The round links' names, shown below each one. The label lives outside the capsule, whose clip would cut it.
    const tip = document.createElement('span');
    tip.className = 'contact-capsule-tip';
    tip.setAttribute('aria-hidden', 'true');
    document.body.appendChild(tip);
    const showTip = link => {
        tip.textContent = link.dataset.tip;
        const box = link.getBoundingClientRect();
        tip.style.transform = 'translate(-50%, 0)';
        tip.style.left = `${Math.round(box.left + box.width / 2)}px`;
        tip.style.top = `${Math.round(capsule.getBoundingClientRect().bottom + 8)}px`;
        tip.classList.add('is-shown');
    };
    const hideTip = () => tip.classList.remove('is-shown');
    capsule.querySelectorAll('a[data-tip]').forEach(link => {
        link.addEventListener('pointerenter', () => showTip(link));
        link.addEventListener('pointerleave', hideTip);
        link.addEventListener('focus', () => { if (link.matches(':focus-visible')) showTip(link); });
        link.addEventListener('blur', hideTip);
    });
    capsule.addEventListener('pointerleave', hideTip);

    // Out of the intro's way: the intro shows the name and links at full size, so the capsule steps aside the
    // moment any of the intro is on screen, not only once it has become the active section. Scrolling back up,
    // that is before the intro's video and text can slide under it.
    const nearIntro = new IntersectionObserver(entries => {
        for (const entry of entries) capsule.classList.toggle('near-intro', entry.isIntersecting);
    }, {rootMargin: '-2px 0px 0px 0px'});  // resting on the first reel, the intro's edge only touches the top: not in view
    const findIntro = () => {
        const intro = document.querySelector('.landing-section');
        if (!intro) return false;
        nearIntro.observe(intro);
        return true;
    };
    if (!findIntro()) {
        const wait = new MutationObserver(() => { if (findIntro()) wait.disconnect(); });
        wait.observe(document.body, {childList: true, subtree: true});
    }

    // A reel counts as reached when it becomes the active section, however the visitor got there.
    const watch = new MutationObserver(schedule);
    // The reels are built after this script runs, so it watches the page as a whole until the hint has shown.
    if (!seen()) watch.observe(document.body, {subtree: true, attributes: true, attributeFilter: ['class']});
})();
