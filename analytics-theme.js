/* Light and dark follow vibhoresinghal.com: same button, same saved choice (vs-theme). */
(() => {
    const root = document.documentElement;
    const button = document.querySelector('.theme-toggle');
    const meta = document.querySelector('meta[name="theme-color"]');
    const sync = () => {
        const dark = root.classList.contains('is-dark');
        meta?.setAttribute('content', dark ? '#141311' : '#ece9e1');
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
})();
