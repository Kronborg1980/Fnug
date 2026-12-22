// Fnug service worker: hurtig opstart, offline-skal og push-beskeder
const CACHE = "fnug-v88";
const SHELL = ["./", "./index.html", "./manifest.webmanifest", "./favicon.svg", "./fig.js", "./lys.js", "./sider.js", "./saira.woff2", "./icon-192.png", "./icon-512.png", "./fnug3d/idle_base.webp"];

self.addEventListener("install", (e) => {
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(SHELL)).then(() => self.skipWaiting()));
});
self.addEventListener("activate", (e) => {
  e.waitUntil(caches.keys().then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k)))).then(() => self.clients.claim()));
});
self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (e.request.method !== "GET" || url.origin !== location.origin) return;
  // Netværk først, så du altid får nyeste version – cache som reserve offline
  // HTML hentes altid frisk (ingen browser-cache), så nye versioner vises med det samme
  const fresh = e.request.mode === "navigate" || url.pathname.endsWith("/") || url.pathname.endsWith(".html")
    ? fetch(e.request, { cache: "no-store" })
    : fetch(e.request);
  e.respondWith(
    fresh
      .then((res) => { const copy = res.clone(); caches.open(CACHE).then((c) => c.put(e.request, copy)); return res; })
      .catch(() => caches.match(e.request).then((r) => r || caches.match("./")))
  );
});

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data ? e.data.json() : {}; } catch { d = { body: e.data && e.data.text() }; }
  e.waitUntil(self.registration.showNotification(d.title || "Fnug 🐹", {
    body: d.body || "",
    tag: d.tag || undefined,
    renotify: !!d.tag,
    icon: "icon-192.png",
    badge: "badge-96.png",
    actions: Array.isArray(d.actions) ? d.actions.slice(0, 2) : [],
    data: { url: d.url || "./", replyUrl: d.replyUrl || d.url || "./" },
    vibrate: [80, 40, 80],
  }));
});
self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const d = e.notification.data || {};
  const target = new URL(e.action === "reply" ? d.replyUrl : d.url || "./", self.registration.scope).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
    for (const c of list) if (c.url.startsWith(self.registration.scope)) { c.navigate(target); return c.focus(); }
    return self.clients.openWindow(target);
  }));
});
