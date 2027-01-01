const CACHE_NAME = "doom-v7-cobalt";
const SHELL_URLS = ["/", "/manifest.json", "/icon.svg"];

self.addEventListener("install", (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(SHELL_URLS)).catch(() => {})
  );
  self.skipWaiting();
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    )
  );
  self.clients.claim();
});

self.addEventListener("fetch", (event) => {
  if (event.request.method !== "GET") return;
  const url = new URL(event.request.url);
  if (url.pathname.startsWith("/api/")) return;
  event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
});

// A reminder that came due while Leander was closed. Same tag as the one shown while open, so it never doubles.
self.addEventListener("push", (event) => {
  let data = {};
  try { data = event.data.json(); } catch {}
  const job = data.kind === "job" || data.kind === "job-stopped";
  event.waitUntil(
    self.registration.showNotification(job ? (data.kind === "job" ? "Your job is done" : "Your job has stopped") : "Leander reminder", {
      body: String(data.title || "Something is due.").slice(0, 200),
      icon: "/icon.svg",
      tag: `${job ? "job" : "orbit"}-${data.id || "due"}`,
      data: { job: job ? String(data.id) : "" },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const job = event.notification.data?.job;
  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((list) => {
      if (!list.length) return self.clients.openWindow(job ? `/?job=${encodeURIComponent(job)}` : "/");
      if (job) list[0].postMessage({ openJob: job });
      return list[0].focus();
    })
  );
});
