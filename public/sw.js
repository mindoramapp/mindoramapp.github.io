// Mindora service worker: makes the app open fast and load offline.
// - Hashed build assets (/assets/*) are immutable: cache-first.
// - The page itself (navigations) is network-first, so a new deploy shows up on the next visit,
//   with the cached copy as offline fallback.
// - Anything cross-origin (Supabase API, auth) is never cached or intercepted: user data always
//   comes from the server.
const CACHE = "mindora-shell-v1";
const SHELL = ["./", "./manifest.webmanifest", "./icon.svg", "./icon-192.png"];

self.addEventListener("install", (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) =>
        Promise.all(keys.filter((key) => key !== CACHE).map((key) => caches.delete(key))),
      )
      .then(() => self.clients.claim()),
  );
});

self.addEventListener("fetch", (event) => {
  const request = event.request;
  if (request.method !== "GET") return;
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return;

  if (request.mode === "navigate") {
    event.respondWith(
      fetch(request)
        .then((response) => {
          // Only the app shell is kept for offline use; other pages (like verificado.html)
          // must not replace it.
          const shell = new URL("./", self.location).pathname;
          if (response.ok && (url.pathname === shell || url.pathname === `${shell}index.html`)) {
            const copy = response.clone();
            caches.open(CACHE).then((cache) => cache.put("./", copy));
          }
          return response;
        })
        .catch(() => caches.match("./")),
    );
    return;
  }

  if (url.pathname.includes("/assets/")) {
    event.respondWith(
      caches.match(request).then(
        (cached) =>
          cached ||
          fetch(request).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return response;
          }),
      ),
    );
  }
});
