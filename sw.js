const APP_VERSION = "2026-12-29.1";
const PREFIX = "fire-bros-";
const CACHE = PREFIX + APP_VERSION;
const ASSETS = [
  "./", "./index.html", "./stops.json", "./manifest.webmanifest",
  "./apple-touch-icon.png", "./icon-192.png", "./icon-512.png", "./icon-maskable-512.png",
  "./qr-zelle.png", "./qr-venmo.png"
];
self.addEventListener("install", event => {
  event.waitUntil(caches.open(CACHE).then(cache =>
    cache.addAll(ASSETS.map(url => new Request(url, {cache:"reload"})))
  ).then(() => self.skipWaiting()));
});
self.addEventListener("activate", event => {
  event.waitUntil(caches.keys().then(keys =>
    Promise.all(keys.filter(key => key.startsWith(PREFIX) && key !== CACHE).map(key => caches.delete(key)))
  ).then(() => self.clients.claim()));
});
self.addEventListener("fetch", event => {
  const req = event.request;
  if (req.method !== "GET") return;
  const url = new URL(req.url);
  const scope = new URL(self.registration.scope);
  if (url.origin === scope.origin && url.pathname.startsWith(scope.pathname)) {
    event.respondWith((async () => {
      const cache = await caches.open(CACHE);
      try {
        const response = await fetch(req, {cache:"no-cache"});
        if (response.ok) {
          const clean = new URL(url.pathname, url.origin).href;
          if (ASSETS.some(a => new URL(a, scope).href === clean)) {
            await cache.put(clean, response.clone());
          }
        }
        return response;
      } catch (error) {
        const cached = await cache.match(req, {ignoreSearch:true});
        if (cached) return cached;
        if (req.mode === "navigate") {
          const fallback = await cache.match(new URL("./index.html",scope).href);
          if (fallback) return fallback;
        }
        return Response.error();
      }
    })());
  } else if (url.hostname === "fonts.googleapis.com" || url.hostname === "fonts.gstatic.com") {
    event.respondWith(caches.open(CACHE).then(async cache => {
      const cached = await cache.match(req);
      const network = fetch(req).then(response => {
        if (response.ok || response.type === "opaque") cache.put(req,response.clone());
        return response;
      }).catch(() => cached || Response.error());
      return cached || network;
    }));
  }
});
