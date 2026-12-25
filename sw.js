// Menyimpan tampilan aplikasi agar tetap terbuka saat sinyal hilang.
// Data tagihan dari server tidak pernah disimpan di sini.
const CACHE = "e-walid-v8";
const FILE = [
  "./", "index.html", "style.css", "config.js", "demo.js", "app.js", "manifest.webmanifest",
  "font.woff2", "icons/logo-kelas.webp", "icons/icon-192.png", "icons/icon-512.png", "icons/icon-maskable-512.png", "icons/apple-touch-icon.png"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((nama) => Promise.all(nama.filter((n) => n.startsWith("e-walid-") && n !== CACHE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim())
  );
});

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Jaringan dulu, supaya pembaruan langsung terlihat; simpanan dipakai saat offline.
  e.respondWith(
    fetch(e.request)
      .then((res) => {
        if (res.ok) {
          const salinan = res.clone();
          e.waitUntil(caches.open(CACHE).then((c) => c.put(e.request, salinan)));
        }
        return res;
      })
      .catch(() => caches.match(e.request, { ignoreSearch: true })
        .then((r) => r || (e.request.mode === "navigate" ? caches.match("index.html") : Response.error())))
  );
});
