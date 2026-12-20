const CACHE_NAME = "novachat-web-v16";
const STATIC_ASSETS = [
  "./",
  "./index.html",
  "./styles.css",
  "./app.js",
  "./modals.js",
  "./parity-modals.js",
  "./composer-extras.js",
  "./productivity-modals.js",
  "./photo-studio.js",
  "./audio-studio.js",
  "./sticker-maker.js",
  "./media-extras.js",
  "./settings-screen.js",
  "./ui-helpers.js",
  "./chat-themes.js",
  "./firebase-service.js",
  "./firebase-config.js",
  "./crypto.js",
  "./qr.js",
  "./i18n.js",
  "./manifest.json",
  "./icon-512.png"
];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME)
      .then((cache) => cache.addAll(STATIC_ASSETS))
      .then(() => self.skipWaiting())
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

// Network-First strategy so users never get stuck with mismatched cached HTML and JS.
self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) return;

  event.respondWith(
    fetch(event.request, { cache: "no-cache" })
      .then((response) => {
        if (response && response.ok) {
          const copy = response.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy));
        }
        return response;
      })
      .catch(() => caches.match(event.request))
  );
});
