const CACHE_NAME = 'khelo-pwa-v3.0.0';

// Notification kinds from server/friends.js (see the push and notificationclick handlers).
const FRIEND_KINDS = ['invite', 'turn', 'friend', 'rematch', 'match', 'waiting'];
// Bingo's room screens: a Bingo alert only focuses a window already on one of them.
const BINGO_ROOM_PATHS = ['/game', '/board-setup'];

const PRECACHE_ASSETS = [
  '/',
  '/index.html',
  '/manifest-v5.json',
  '/admin-manifest-v5.json',
  '/version.json',
  '/favicon-v5.svg',
  '/icons/icon-v5-192.png',
  '/icons/icon-v5-512.png',
  '/icons/icon-v5-maskable-512.png',
  '/sounds/bgm-game.mp3',
  '/sounds/bgm-lobby%20and%20home.mp3'
];

// 1. Install event: Precache core assets in the background without interrupting active games
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => {
      const cachePromises = PRECACHE_ASSETS.map((url) => {
        return fetch(url, { cache: 'reload' })
          .then((res) => {
            if (res.ok) return cache.put(url, res);
          })
          .catch((err) => console.warn('[SW] Precache failed for:', url, err));
      });
      return Promise.all(cachePromises);
    })
  );
});

// 2. Activate event: Delete ALL older caches and claim clients immediately
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => {
          console.log('[SW] Deleting old cache version:', key);
          return caches.delete(key);
        })
      );
    }).then(() => self.clients.claim())
      .then(() => {
        // Broadcast to all active clients that the new service worker version is now active
        return self.clients.matchAll({ type: 'window' }).then((clients) => {
          clients.forEach((client) => {
            client.postMessage({ type: 'SW_ACTIVATED', version: CACHE_NAME });
          });
        });
      })
  );
});

// 3. Listen for skipWaiting and manual cache invalidation messages
self.addEventListener('message', (event) => {
  if (event.data === 'skipWaiting' || event.data?.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
  if (event.data === 'clearOldCaches' || event.data?.type === 'CLEAR_OLD_CACHES') {
    caches.keys().then((keys) => {
      return Promise.all(
        keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))
      );
    });
  }
});

// 4. Fetch event
self.addEventListener('fetch', (event) => {
  const url = new URL(event.request.url);

  // Bypass socket.io, non-http(s), and non-GET requests
  if (event.request.method !== 'GET' || url.pathname.startsWith('/socket.io/')) {
    return;
  }

  // Always fetch version.json and API endpoints fresh from the network (never stale)
  if (url.pathname === '/version.json' || url.pathname.startsWith('/api/')) {
    event.respondWith(
      fetch(event.request, { cache: 'no-store' }).catch(() => {
        return new Response(JSON.stringify({ offline: true, version: CACHE_NAME }), {
          headers: { 'Content-Type': 'application/json' }
        });
      })
    );
    return;
  }

  // Navigation requests: Network-First with automatic cache updating
  // When online: Fetches latest index.html and caches it.
  // When offline: Falls back to the latest cached index.html so the UI layout NEVER breaks or changes shape!
  // The plain HTML content pages (bingo-rules, play-bingo-online-with-friends) are left to the
  // browser, so they are never stored as the app shell below.
  if (event.request.mode === 'navigate' && /\.html$|^\/(bingo-rules|play-bingo-online-with-friends)\/?$/.test(url.pathname) && url.pathname !== '/index.html') {
    return;
  }
  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const copy = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, copy.clone());
              cache.put('/index.html', copy);
            });
          }
          return networkResponse;
        })
        .catch(() => {
          return caches.match(event.request)
            .then((matched) => matched || caches.match('/index.html'))
            .then((matched) => matched || caches.match('/'));
        })
    );
    return;
  }

  // Static Assets (Vite hashed JS/CSS, images, sounds, fonts)
  // Stale-While-Revalidate with active cache updating
  event.respondWith(
    caches.match(event.request).then((cachedResponse) => {
      const fetchPromise = fetch(event.request)
        .then((networkResponse) => {
          if (networkResponse && networkResponse.status === 200) {
            const responseClone = networkResponse.clone();
            caches.open(CACHE_NAME).then((cache) => {
              cache.put(event.request, responseClone);
            });
          }
          return networkResponse;
        })
        .catch(() => cachedResponse);

      return cachedResponse || fetchPromise;
    })
  );
});

// 5. Web Push Notification Reception
self.addEventListener('push', (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch {
    data = { title: 'Khel Mandi', body: event.data ? event.data.text() : 'Something new in Khel Mandi.' };
  }

  // Support inbox notifications for the admin (sent by server/support.js)
  if (data.kind === 'support') {
    event.waitUntil(self.registration.showNotification(data.title || 'New support message', {
      body: data.body || 'A player sent a support message.',
      icon: data.icon || '/icons/icon-v5-192.png',
      badge: '/icons/icon-v5-monochrome-512.png',
      data: { url: data.url || '/sys-admin-panel-92f7', kind: 'support' },
      tag: `bingo-support-${data.supportId || Date.now()}`,
      renotify: true,
      vibrate: [200, 100, 200]
    }));
    return;
  }

  // Friends and game notifications (sent by server/friends.js): room invites, "your turn",
  // friend requests, rematch requests, quick match found, a room waiting for you. Every game.
  if (FRIEND_KINDS.includes(data.kind)) {
    const url = typeof data.url === 'string' && data.url.startsWith('/') ? data.url : '/';
    event.waitUntil(self.registration.showNotification(data.title || 'Khel Mandi', {
      body: data.body || '',
      icon: data.icon || '/icons/icon-v5-192.png',
      badge: '/icons/icon-v5-monochrome-512.png',
      data: { url, kind: data.kind, roomId: data.roomId || null },
      tag: data.tag || `bingo-${data.kind}-${Date.now()}`,
      renotify: true,
      requireInteraction: data.kind === 'invite' || data.kind === 'match',
      vibrate: data.kind === 'turn' ? [120, 60, 120] : [200, 100, 200]
    }));
    return;
  }

  const title = data.title || 'Khel Mandi';
  const pushId = data.pushId || data.id || null;
  const options = {
    body: data.body || 'Open Khel Mandi to play.',
    icon: data.icon || '/icons/icon-v5-192.png',
    badge: '/icons/icon-v5-monochrome-512.png',
    data: {
      url: data.url || '/',
      pushId: pushId
    },
    vibrate: [200, 100, 200],
    tag: `bingo-push-${pushId || Date.now()}`
  };

  event.waitUntil(self.registration.showNotification(title, options));
});

// 6. Handle notification click
self.addEventListener('notificationclick', (event) => {
  event.notification.close();

  // Support notifications open the admin panel: reuse an open admin window, never a game window.
  if (event.notification.data?.kind === 'support') {
    const adminUrl = event.notification.data.url || '/sys-admin-panel-92f7';
    const adminPath = adminUrl.split('#')[0];
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        for (const client of clientList) {
          try {
            if (new URL(client.url).pathname.startsWith(adminPath) && 'focus' in client) {
              client.postMessage({ type: 'SUPPORT_NOTIFICATION_CLICK' });
              return client.focus();
            }
          } catch {}
        }
        if (self.clients.openWindow) return self.clients.openWindow(adminUrl);
      })
    );
    return;
  }

  // Friends notifications: focus an open game window and move it to the room (an invite) or the
  // game (your turn; a window already on /game is only focused). Open a window when none is open.
  const friendKind = event.notification.data?.kind;
  if (FRIEND_KINDS.includes(friendKind)) {
    const url = event.notification.data.url || '/';
    const targetPath = url.split('?')[0];
    event.waitUntil(
      self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
        const appWindows = clientList.filter((c) => {
          try { return !new URL(c.url).pathname.startsWith('/sys-admin-panel'); } catch { return false; }
        });
        const client = appWindows.find(c => c.focused) || appWindows[0];
        if (client && 'focus' in client) {
          // Already on that room (or, for Bingo, on its card setup or game screen): only focus, so
          // the page keeps its seat and state. A quick match has already moved the open window.
          let samePage = false;
          try {
            const path = new URL(client.url).pathname;
            samePage = friendKind === 'match' ||
              ((friendKind === 'turn' || friendKind === 'rematch' || friendKind === 'waiting') &&
                (path === targetPath || (BINGO_ROOM_PATHS.includes(targetPath) && BINGO_ROOM_PATHS.includes(path))));
          } catch {}
          if (!samePage && 'navigate' in client) {
            client.navigate(url).catch(() => client.postMessage({ type: 'BINGO_NAVIGATE', url }));
          }
          return client.focus();
        }
        if (self.clients.openWindow) return self.clients.openWindow(url);
      })
    );
    return;
  }

  const pushId = event.notification.data?.pushId;
  const baseUrl = event.notification.data?.url || '/';

  let targetUrl = baseUrl;
  if (pushId) {
    const separator = targetUrl.includes('?') ? '&' : '?';
    targetUrl = `${targetUrl}${separator}push_ref=${encodeURIComponent(pushId)}`;

    // Immediate ping to backend to record push click
    fetch(`/api/analytics/push-click?id=${encodeURIComponent(pushId)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ timestamp: Date.now() })
    }).catch(() => {});
  }

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        if (client.url && 'focus' in client) {
          if ('navigate' in client && targetUrl) {
            client.navigate(targetUrl).catch(() => {});
          }
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
    })
  );
});
