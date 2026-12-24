// Tapping an alert that the open page sent itself brings the site up. OneSignal does the rest.
self.addEventListener("notificationclick", e => { if (!e.notification.data?.local) return; e.stopImmediatePropagation(); e.notification.close();
  e.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(l => { const w = l.find(x => x.url.startsWith(self.registration.scope)); return w ? w.focus() : self.clients.openWindow("./"); })); });
importScripts("https://cdn.onesignal.com/sdks/web/v16/OneSignalSDK.sw.js");
