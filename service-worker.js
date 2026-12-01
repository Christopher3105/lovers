/*
 * LOVERS SERVICE WORKER
 * This file runs separately from the page.
 * It can display persistent notifications and react to push messages
 * even when the website tab is not currently open.
 *
 * A push server and a saved Push subscription are still required before
 * the browser can receive messages while the app is fully closed.
 */

self.addEventListener('install', (event) => {
  // Activate the new service worker as soon as it has installed.
  event.waitUntil(self.skipWaiting());
});

self.addEventListener('activate', (event) => {
  // Allow this worker to control the Lovers pages under its scope.
  event.waitUntil(self.clients.claim());
});

// Show a notification sent by a Web Push server.
self.addEventListener('push', (event) => {
  let payload = {};

  try {
    payload = event.data ? event.data.json() : {};
  } catch {
    payload = { body: event.data ? event.data.text() : '' };
  }

  const peerId = payload.peerId || payload.data?.peerId || null;
  const title = payload.title || 'lovers';
  const options = {
    body: payload.body || 'You have a new message.',
    icon: new URL('icons/icon-192.svg?v=20261201-tab-icon-clean1', self.registration.scope).href,
    badge: new URL('icons/icon-192.svg?v=20261201-tab-icon-clean1', self.registration.scope).href,
    tag: payload.tag || (peerId ? `lovers-chat-${peerId}` : 'lovers-notification'),
    renotify: Boolean(payload.renotify),
    data: {
      peerId,
      url: payload.url || './'
    }
  };

  event.waitUntil(self.registration.showNotification(title, options));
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
      includeUncontrolled: true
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
