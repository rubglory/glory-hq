/* Glory HQ: l'app si apre subito anche senza rete (i dati arrivano dalle porte di Apps Script, mai dalla cache del service worker) */
var CACHE = 'glory-2026-12-22.2';
var FILE = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icona-192.png', 'icona-512.png', 'icona-maschera-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILE); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== CACHE; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  if (e.request.method !== 'GET') return;
  if (u.origin === location.origin) {
    // file dell'app: prima la rete (così un aggiornamento arriva subito), la cache se sei offline
    e.respondWith(fetch(e.request).then(function (r) {
      var c = r.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c); }); return r;
    }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(function (r) {
      return r || fetch(e.request).then(function (n) { var c = n.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c); }); return n; });
    }));
  }
});
// tocco su una notifica di sistema: apre (o riporta davanti) l'app alla schermata indicata. Nessun listener 'push': niente VAPID,
// non c'è un server che manda; le notifiche arrivano nell'app all'apertura (campanella, dal 22/12/2026).
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var dove = (e.notification.data && e.notification.data.dove) || '#oggi';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) if ('focus' in l[i]) { if (l[i].navigate) l[i].navigate('./' + dove); return l[i].focus(); }
    return self.clients.openWindow('./' + dove);
  }));
});
