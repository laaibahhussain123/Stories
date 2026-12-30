/* Service worker: shows the daily reminder and opens the app when it is tapped.
   It deliberately has no fetch handler and caches nothing: reading always uses fresh content. */

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (event) => event.waitUntil(self.clients.claim()));

self.addEventListener("push", (event) => {
  let data = {};
  try {
    data = event.data ? event.data.json() : {};
  } catch (e) {
    data = { body: event.data ? event.data.text() : "" };
  }
  event.waitUntil(
    self.registration.showNotification(data.title || "Your Arabic story is ready", {
      body: data.body || "Tap to read today’s story.",
      icon: "/icons/icon-192.png",
      badge: "/icons/icon-192.png",
      tag: data.tag || "daily-story", // same tag replaces an earlier notification instead of stacking
      data: { url: data.url || "/" },
    }),
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "/", self.location.origin).href;
  event.waitUntil(
    (async () => {
      const windows = await self.clients.matchAll({ type: "window", includeUncontrolled: true });
      for (const w of windows) {
        if (new URL(w.url).origin === self.location.origin) {
          await w.focus();
          if ("navigate" in w) {
            try { await w.navigate(target); } catch (e) { /* focus is enough */ }
          }
          return;
        }
      }
      await self.clients.openWindow(target);
    })(),
  );
});

// Browsers occasionally rotate the push endpoint. Re-subscribe and tell the server.
self.addEventListener("pushsubscriptionchange", (event) => {
  event.waitUntil(
    (async () => {
      try {
        const key = event.oldSubscription && event.oldSubscription.options && event.oldSubscription.options.applicationServerKey;
        if (!key) return;
        const sub = await self.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: key });
        // Pass the old subscription along so the server carries over this device's chosen time and timezone.
        const old = event.oldSubscription && event.oldSubscription.toJSON ? event.oldSubscription.toJSON() : null;
        const replaces = old && old.endpoint && old.keys && old.keys.auth ? { endpoint: old.endpoint, auth: old.keys.auth } : undefined;
        await fetch("/api/push/subscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ subscription: sub.toJSON(), replaces }),
        });
      } catch (e) { /* the next opt-in will fix it */ }
    })(),
  );
});
