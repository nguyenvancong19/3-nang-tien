const cache = "seafood-v3";
self.addEventListener("install", (event) =>
  event.waitUntil(
    caches
      .open(cache)
      .then((c) =>
        c.addAll(["/offline.html", "/192.png", "/512.png", "/180.png"]),
      )
      .then(() => self.skipWaiting()),
  ),
);
self.addEventListener("activate", (event) =>
  event.waitUntil(
    Promise.all([
      self.clients.claim(),
      caches.delete("seafood-v1"),
      caches.delete("seafood-v2"),
    ]),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (req.mode === "navigate")
    event.respondWith(fetch(req).catch(() => caches.match("/offline.html")));
  else if (
    url.pathname.startsWith("/_next/static/") ||
    /^\/(180|192|512)\.png$/.test(url.pathname)
  )
    event.respondWith(
      caches.match(req).then(
        (hit) =>
          hit ||
          fetch(req).then((response) => {
            if (response.ok) {
              const copy = response.clone();
              event.waitUntil(caches.open(cache).then((c) => c.put(req, copy)));
            }
            return response;
          }),
      ),
    );
});

self.addEventListener("push", (event) => {
  if (!event.data) return;
  const { kind, title, body } = event.data.json();
  if (!["order", "chat", "stock"].includes(kind)) return;
  event.waitUntil(
    self.registration.showNotification(title, {
      body,
      icon: "/192.png",
      badge: "/192.png",
      data: { kind },
    }),
  );
});
self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const kind = event.notification.data?.kind;
  const url = new URL("/", location.origin);
  if (["order", "chat", "stock"].includes(kind))
    url.searchParams.set("tab", kind);
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window" });
      const pages = windows.filter((w) => new URL(w.url).pathname === "/");
      const home = pages.find((w) => w.focused) ?? pages[0];
      if (home) {
        home.postMessage({ type: "open-tab", search: url.search });
        await home.focus().catch(() => {});
      } else await self.clients.openWindow(url.href);
    })(),
  );
});
