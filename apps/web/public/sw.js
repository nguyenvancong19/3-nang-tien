const cache = "seafood-v4";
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
      caches.delete("seafood-v3"),
    ]),
  ),
);
self.addEventListener("fetch", (event) => {
  const req = event.request,
    url = new URL(req.url);
  if (req.method !== "GET" || url.origin !== location.origin) return;
  if (
    req.mode === "navigate" &&
    ["/", "/admin/settings", "/admin/settings/"].includes(url.pathname)
  ) {
    // Render can return its own HTML with HTTP 200 while the free service wakes.
    const first = fetch(req)
      .then(async (response) => {
        if (
          !response.ok ||
          !(response.headers.get("content-type") || "").includes("text/html")
        )
          return null;
        return (await response.clone().text()).includes('href="/manifest.json"')
          ? response
          : null;
      })
      .catch(() => null);
    event.waitUntil(first.then(() => {}));
    event.respondWith(
      (async () => {
        const page = await Promise.race([
          first,
          new Promise((resolve) => setTimeout(() => resolve(null), 3500)),
        ]);
        return (
          page ||
          (await caches.match("/offline.html")) ||
          (await first) ||
          Response.error()
        );
      })(),
    );
  } else if (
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
