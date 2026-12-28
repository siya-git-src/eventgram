// Shows Eventgram's reminders, even when the site is closed.
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("push", (e) => {
  let d = {};
  try { d = e.data.json(); } catch {}
  e.waitUntil(self.registration.showNotification(d.title || "Eventgram", {
    body: d.body || "", icon: "/icon-192.png", badge: "/badge.png", tag: d.tag, data: { url: d.url || "/saved" },
  }));
});

self.addEventListener("notificationclick", (e) => {
  e.notification.close();
  const url = new URL(e.notification.data.url, self.location.origin).href;
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(async (tabs) => {
    const tab = tabs[0];
    if (tab) { try { await tab.focus(); return await tab.navigate(url); } catch {} }
    return self.clients.openWindow(url);
  }));
});
