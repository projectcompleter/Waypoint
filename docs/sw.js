// Lets the app open without a connection. Always prefers the newest version when online.
const CACHE = "waypoint-2";
const FILES = ["./", "fonts.css", "config.js", "sync.js", "cloud.js", "app.js", "manifest.webmanifest", "icons/icon-192.png",
  ...[400, 500, 600, 700, 800, 900].map(w => `fonts/overpass-latin-${w}-normal.woff2`)];
self.addEventListener("install", e => { self.skipWaiting(); e.waitUntil(caches.open(CACHE).then(c => c.addAll(FILES.map(f => new Request(f, { cache: "no-cache" }))))); });
self.addEventListener("activate", e => e.waitUntil(caches.keys()
  .then(all => Promise.all(all.filter(k => k.startsWith("waypoint-") && k !== CACHE).map(k => caches.delete(k)))).then(() => self.clients.claim())));
self.addEventListener("fetch", e => {
  const { request } = e;
  if (request.method !== "GET" || new URL(request.url).origin !== location.origin) return; // never touches Google traffic
  const home = new URL("./", self.registration.scope), page = new URL(request.url).pathname;
  const isApp = request.mode === "navigate" && (page === home.pathname || page === home.pathname + "index.html");
  const key = isApp ? home.href : request.url;
  e.respondWith((async () => {
    const cache = await caches.open(CACHE);
    const fresh = fetch(isApp ? key : request, { cache: "no-cache" }).then(async r => { if (r.ok) await cache.put(key, r.clone()); return r; });
    fresh.catch(() => {});
    const slow = new Promise(done => setTimeout(done, 4000)); // weak signal: use the saved copy
    const first = await Promise.race([fresh, slow]).catch(() => null);
    return first || (await cache.match(key)) || fresh;
  })());
});
