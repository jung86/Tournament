/* v414: 회원 사이트 알림 서비스 워커 (scope: join/).
   The "turn" Cloud Function (functions/index.js) sends FCM data messages: { title, body, url, tag }.
   Firebase is not loaded here: the push event's JSON is read directly and every push shows a notification. */
self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", event => event.waitUntil(self.clients.claim()));

self.addEventListener("push", event => {
  let payload = {};
  try { payload = event.data ? event.data.json() : {}; } catch (error) { payload = { data: { body: event.data ? event.data.text() : "" } }; }
  const data = Object.assign({}, payload.notification || {}, payload.data || {});
  const title = data.title || "MINI4WD 경기 알림";
  const options = {
    body: data.body || "",
    tag: data.tag || "mtm-turn",
    renotify: true,
    icon: "../icons/icon-192.png?v=341",
    badge: "../icons/favicon-32.png?v=341",
    vibrate: [300, 120, 300, 120, 300],
    data: { url: data.url || "./?go=live" }
  };
  event.waitUntil(self.registration.showNotification(title, options));
});

self.addEventListener("notificationclick", event => {
  event.notification.close();
  const target = new URL((event.notification.data && event.notification.data.url) || "./", self.registration.scope).href;
  event.waitUntil(self.clients.matchAll({ type: "window", includeUncontrolled: true }).then(list => {
    const open = list.find(client => client.url.startsWith(self.registration.scope));
    if (open) { open.postMessage({ type: "mtm-push-open" }); return open.focus(); }
    return self.clients.openWindow(target);
  }));
});
