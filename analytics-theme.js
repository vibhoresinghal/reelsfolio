/* Light and dark follow vibhoresinghal.com: same button, same saved choice (vs-theme). */
(() => {
    const root = document.documentElement;
    const button = document.querySelector('.theme-toggle');
    const meta = document.querySelector('meta[name="theme-color"]');
    const sync = () => {
        const dark = root.classList.contains('is-dark');
        meta?.setAttribute('content', dark ? '#141311' : '#f4f1ea');
        button?.setAttribute('aria-pressed', String(dark));
        button?.setAttribute('aria-label', dark ? 'Switch to light mode' : 'Switch to dark mode');
    };
    button?.addEventListener('click', () => {
        const dark = !root.classList.contains('is-dark');
        root.classList.toggle('is-dark', dark);
        try { localStorage.setItem('vs-theme', dark ? 'dark' : 'light'); } catch {}
        sync();
    });
    sync();
    // In the dashboard the button sits in the header beside Refresh; on the lock screen, in its corner.
    const app = document.getElementById('app');
    const actions = document.querySelector('.header-actions');
    const place = () => {
        if (!button || !app || !actions) return;
        const inHeader = !app.hidden;
        if (inHeader && button.parentElement !== actions) actions.append(button);
        if (!inHeader && button.parentElement !== document.body) document.body.prepend(button);
        button.classList.toggle('in-header', inHeader);
    };
    if (app && typeof MutationObserver === 'function') new MutationObserver(place).observe(app, { attributes: true, attributeFilter: ['hidden'] });
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', place); else place();
})();
