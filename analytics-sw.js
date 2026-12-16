// The dashboard's service worker: it only shows notifications the worker sends (new comments, likes) and opens the
// dashboard where they point. It handles no page requests, and its scope is analytics.html alone, so the public
// site is untouched.
self.addEventListener('install', () => self.skipWaiting());
self.addEventListener('activate', event => event.waitUntil(self.clients.claim()));

self.addEventListener('push', event => {
    let message = {};
    try { message = event.data ? event.data.json() : {}; } catch (_) { message = {body: event.data ? event.data.text() : ''}; }
    event.waitUntil(self.registration.showNotification(message.title || 'ReelsFolio', {
        body: message.body || '',
        tag: message.tag || undefined,
        icon: 'assets/analytics-192.png?v=2',
        badge: 'assets/analytics-badge.png?v=1',
        data: {url: message.url || './analytics.html'},
    }));
});

self.addEventListener('notificationclick', event => {
    event.notification.close();
    const url = new URL(event.notification.data?.url || './analytics.html', self.registration.scope).href;
    event.waitUntil((async () => {
        const windows = await self.clients.matchAll({type: 'window', includeUncontrolled: true});
        const open = windows.find(client => new URL(client.url).pathname.endsWith('/analytics.html'));
        if (!open) return self.clients.openWindow(url);
        await open.focus();
        open.postMessage({open: url});
    })());
});
