/*
 * LOVERS SERVICE WORKER
 * Handles real Web Push even after the website tab has been closed.
 * The server sends encrypted push payloads to the browser subscription.
 */

self.addEventListener('install', (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  event.waitUntil(self.clients.claim());
});

// This event can wake the service worker even when no Lovers tab is open.
self.addEventListener('push', (event) => {
  event.waitUntil((async () => {
    let payload = {};

    try {
      payload = event.data ? event.data.json() : {};
    } catch {
      payload = { body: event.data ? event.data.text() : '' };
    }

    const peerId = payload.peerId || payload.data?.peerId || null;
    const title = payload.title || 'lovers';
    const icon = new URL('icons/icon-192.png?v=20261202-notification-icon1', self.registration.scope).href;

    const options = {
      body: payload.body || 'You have a new message.',
      icon,
      badge: icon,
      tag: payload.tag || (peerId ? `lovers-chat-${peerId}` : 'lovers-notification'),
      renotify: Boolean(payload.renotify),
      data: {
        peerId,
        url: payload.url || './',
      },
    };

    // Avoid duplicate alerts when the signed-in website is already visible.
    // When the tab is closed, clients is empty and the notification is shown.
    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });
    const visibleLoversWindow = windows.some((client) =>
      client.url.startsWith(self.registration.scope) &&
      client.visibilityState === 'visible'
    );

    if (!visibleLoversWindow) {
      await self.registration.showNotification(title, options);
    }
  })());
});

// Open the relevant conversation when a notification is tapped.
self.addEventListener('notificationclick', (event) => {
  const peerId = event.notification.data?.peerId || null;
  event.notification.close();

  event.waitUntil((async () => {
    const appUrl = new URL('./', self.registration.scope);
    if (peerId) appUrl.searchParams.set('openChat', peerId);

    const windows = await self.clients.matchAll({
      type: 'window',
      includeUncontrolled: true,
    });

    for (const client of windows) {
      if (client.url.startsWith(self.registration.scope)) {
        await client.focus();
        if (peerId) {
          client.postMessage({ type: 'LOVERS_OPEN_CHAT', peerId });
        }
        return;
      }
    }

    await self.clients.openWindow(appUrl.href);
  })());
});
