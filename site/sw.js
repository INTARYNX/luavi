/* Offline shell. Network first, so a deployed fix is seen at once; the cache
   only answers when the network does not. Airspace and weather answers are
   never cached: a stale scan must not pass for a current one. */
'use strict';
const VERSION = 'dev'; // replaced by scripts/build.mjs
const SHELL = []; // replaced by scripts/build.mjs
const CACHE = 'luavi-' + VERSION;

self.addEventListener('install', (e) => {
  e.waitUntil(
    caches
      .open(CACHE)
      .then((c) => {
        return c.addAll(SHELL);
      })
      .then(() => {
        return self.skipWaiting();
      })
  );
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches
      .keys()
      .then((keys) => {
        return Promise.all(
          keys
            .filter((k) => {
              return k.indexOf('luavi-') === 0 && k !== CACHE;
            })
            .map((k) => {
              return caches.delete(k);
            })
        );
      })
      .then(() => {
        return self.clients.claim();
      })
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => {
            c.put(req, copy);
          });
        }
        return res;
      })
      .catch(() => {
        return caches.match(req, { ignoreSearch: true }).then((hit) => {
          return hit || Response.error();
        });
      })
  );
});
