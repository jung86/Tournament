/* v325 installable app: network-first service worker.
   - Always asks the network first so every deploy shows up right away; the cache is only an offline fallback.
   - Only same-origin GET requests are handled. Firebase, CDN scripts and anything cross-origin go straight to the network.
   - The broadcast overlay (#view=overlay) never registers this worker (see src/core/pwa.js). */
const CACHE_NAME = "mtm-app-v325";

self.addEventListener("install", () => self.skipWaiting());

self.addEventListener("activate", event => {
  event.waitUntil((async () => {
    const keys = await caches.keys();
    await Promise.all(keys.filter(key => key.startsWith("mtm-app-") && key !== CACHE_NAME).map(key => caches.delete(key)));
    await self.clients.claim();
  })());
});

self.addEventListener("fetch", event => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;
  event.respondWith((async () => {
    try {
      const response = await fetch(request, { cache: "no-cache" });
      if (response && response.ok && response.type === "basic") {
        const copy = response.clone();
        caches.open(CACHE_NAME).then(cache => cache.put(request, copy)).catch(() => {});
      }
      return response;
    } catch (error) {
      const cached = await caches.match(request, { ignoreSearch: request.mode === "navigate" });
      if (cached) return cached;
      if (request.mode === "navigate") {
        const shell = await caches.match("./index.html", { ignoreSearch: true }) || await caches.match("./", { ignoreSearch: true });
        if (shell) return shell;
      }
      throw error;
    }
  })());
});
