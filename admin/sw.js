/* Ayegee Studio dashboard · service worker
   Lets the dashboard install as an app, open instantly, and show
   a notification for every new booking (Web Push).

   - Dashboard files: network first, so updates show straight away;
     the saved copy is only used when offline.
   - Booking data (Google Apps Script) is never cached or touched here:
     customer details are not stored on the device by this worker. */
const CACHE = "ayegee-studio-v2";
const SHELL = [
  "/admin",
  "/admin/admin.css",
  "/admin/admin.js",
  "/admin/manifest.webmanifest",
  "/js/config.js",
  "/images/nails-done-by-ayegee-logo-sm.png",
  "/images/admin-app-icon-192.png",
  "/favicon.ico"
];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});

self.addEventListener("activate", (e) => {
  e.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

/* ---------- Booking notifications ---------- */
self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch (_) { d = { body: e.data ? e.data.text() : "" }; }
  const title = d.title || "New booking";
  const url = d.url || "/admin?view=pending";
  e.waitUntil((async () => {
    await self.registration.showNotification(title, {
      body: d.body || "Open the dashboard to see it.",
      icon: "/images/admin-app-icon-192.png",
      badge: "/images/admin-app-badge-96.png",
      tag: d.tag || "booking",
      renotify: true,
      data: { url }
    });
    // If the dashboard is open, let it refresh its list right away
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    wins.forEach((w) => w.postMessage({ type: "booking", title, body: d.body || "", url }));
  })());
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const target = new URL((e.notification.data && e.notification.data.url) || "/admin", self.location.origin).href;
  e.waitUntil((async () => {
    const wins = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
    const open = wins.find((w) => new URL(w.url).pathname.startsWith("/admin"));
    if (open) {
      await open.focus();
      return open.navigate(target).catch(() => open.postMessage({ type: "open", url: target }));
    }
    return self.clients.openWindow(target);
  })());
});

self.addEventListener("fetch", (e) => {
  const req = e.request;
  const url = new URL(req.url);
  // Only same-site GETs. Everything else (including all booking data) goes straight to the network.
  if (req.method !== "GET" || url.origin !== self.location.origin) return;

  const isPage = req.mode === "navigate";
  e.respondWith(
    fetch(req)
      .then((res) => {
        if (res.ok && (isPage || SHELL.includes(url.pathname))) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(isPage ? "/admin" : req, copy));
        }
        return res;
      })
      .catch(() => caches.match(isPage ? "/admin" : req).then((hit) => hit || Response.error()))
  );
});
