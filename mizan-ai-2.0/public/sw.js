/* Mizanak AI — Lightweight Web Push Service Worker (No API caching interference) */

self.addEventListener("install", (event) => {
  event.waitUntil(self.skipWaiting());
});

self.addEventListener("activate", (event) => {
  event.waitUntil(self.clients.claim());
});

self.addEventListener("push", (event) => {
  let payload = {
    title: "ميزانك | Mizanak",
    body: "لديك تحديث جديد في ميزانك.",
    url: "/",
    tag: "mizanak-notification",
    lang: "ar",
    dir: "rtl",
  };

  if (event.data) {
    try {
      const parsed = event.data.json();
      if (parsed && typeof parsed === "object") {
        payload = {
          title: typeof parsed.title === "string" ? parsed.title : payload.title,
          body: typeof parsed.body === "string" ? parsed.body : payload.body,
          url: typeof parsed.url === "string" && parsed.url.startsWith("/") ? parsed.url : "/",
          tag: typeof parsed.tag === "string" ? parsed.tag : payload.tag,
          lang: parsed.lang === "en" ? "en" : "ar",
          dir: parsed.dir === "ltr" ? "ltr" : "rtl",
        };
      }
    } catch {
      const text = event.data.text();
      if (text) payload.body = text.slice(0, 180);
    }
  }

  event.waitUntil(
    self.registration.showNotification(payload.title, {
      body: payload.body,
      icon: "/mizanak-logo.png",
      badge: "/icon.svg",
      tag: payload.tag,
      lang: payload.lang,
      dir: payload.dir,
      renotify: false,
      data: { url: payload.url },
    })
  );
});

self.addEventListener("notificationclick", (event) => {
  event.notification.close();
  const targetUrl =
    event.notification.data &&
    typeof event.notification.data.url === "string" &&
    event.notification.data.url.startsWith("/")
      ? event.notification.data.url
      : "/";

  event.waitUntil(
    self.clients.matchAll({ type: "window", includeUncontrolled: true }).then((windowClients) => {
      for (const client of windowClients) {
        if ("focus" in client) {
          client.navigate(targetUrl).catch(() => {});
          return client.focus();
        }
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(targetUrl);
      }
      return undefined;
    })
  );
});
