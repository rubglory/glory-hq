/* Glory HQ: l'app si apre subito anche senza rete (i dati arrivano dalle porte di Apps Script, mai dalla cache del service worker) */
var CACHE = 'glory-2026-12-25.12';
var FILE = ['./', 'index.html', 'app.css', 'app.js', 'manifest.webmanifest', 'icona-192.png', 'icona-512.png', 'icona-maschera-512.png'];
self.addEventListener('install', function (e) { e.waitUntil(caches.open(CACHE).then(function (c) { return c.addAll(FILE); }).then(function () { return self.skipWaiting(); })); });
self.addEventListener('activate', function (e) {
  e.waitUntil(caches.keys().then(function (k) { return Promise.all(k.filter(function (x) { return x !== CACHE && x !== 'condiviso' && x !== 'foto'; }).map(function (x) { return caches.delete(x); })); }).then(function () { return self.clients.claim(); }));
});
self.addEventListener('fetch', function (e) {
  var u = new URL(e.request.url);
  // Condividi → Glory HQ (D2, dalla 2026-12-24.5): il testo resta sul telefono (cache "condiviso"), non va mai in rete. Lo legge e lo toglie app.js
  if (e.request.method === 'POST' && u.origin === location.origin && /\/condividi$/.test(u.pathname)) {
    e.respondWith(e.request.formData().then(function (f) {
      var d = {}; ['titolo', 'testo', 'link'].forEach(function (k) { d[k] = String(f.get(k) || '').slice(0, 5000); });
      return caches.open('condiviso').then(function (c) { return c.put('condiviso.json', new Response(JSON.stringify(d))); });
    }).catch(function () {}).then(function () { return Response.redirect(new URL('./#oggi/condiviso', self.registration.scope).href, 303); }));
    return;
  }
  if (e.request.method !== 'GET') return;
  // miniature dell'archivio (dalla 2026-12-24.24): non stanno sul sito, le mette app.js nella cache "foto" (gliele dà il Listone con la chiave)
  if (u.origin === location.origin && /\/foto\/[0-9a-f]+\.webp$/.test(u.pathname)) {
    e.respondWith(caches.open('foto').then(function (c) {
      return c.match(e.request).then(function (r) { return r || fetch(e.request).then(function (n) { if (n.ok) c.put(e.request, n.clone()); return n; }); });
    }));
    return;
  }
  if (u.origin === location.origin) {
    // file dell'app: prima la rete (così un aggiornamento arriva subito), la cache se sei offline
    // dalla 2026-12-23.3 senza la cache del browser (GitHub la tiene 10 minuti): chiede sempre a GitHub se il file è cambiato
    // (le navigazioni restano come prima: una risposta con redirect non si può dare a una navigazione)
    e.respondWith((e.request.mode === 'navigate' ? fetch(e.request) : fetch(e.request.url, { cache: 'no-cache', credentials: 'same-origin' })).then(function (r) {
      if (r.ok) { var c = r.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c); }); } return r;   // un errore del sito non sostituisce la copia buona
    }).catch(function () { return caches.match(e.request, { ignoreSearch: true }).then(function (r) { return r || caches.match('index.html'); }); }));
  } else if (/fonts\.(googleapis|gstatic)\.com$/.test(u.hostname)) {
    e.respondWith(caches.match(e.request).then(function (r) {
      return r || fetch(e.request).then(function (n) { if (n.ok || n.type === 'opaque') { var c = n.clone(); caches.open(CACHE).then(function (x) { x.put(e.request, c); }); } return n; });
    }));
  }
});
// notifiche push (dalla 2026-12-22.5): le manda il Listone (Push.gs) con Firebase Cloud Messaging, messaggi solo "data"
// { titolo, testo, dove, tag, tipo }: la notifica la disegna questo service worker, anche ad app chiusa. Se l'app è aperta,
// le dice di ricaricare la campanella.
self.addEventListener('push', function (e) {
  var j = {};
  try { j = e.data ? e.data.json() : {}; } catch (x) { j = { data: { testo: e.data ? e.data.text() : '' } }; }
  var d = j.data || {}, n = j.notification || {};
  var titolo = d.titolo || n.title || 'Glory HQ', opz = { body: d.testo || n.body || '', icon: 'icona-192.png', data: { dove: d.dove || '#oggi', casa: d.casa || '' } };
  if (d.casa) opz.actions = [{ action: 'casa', title: 'Spedito da casa' }];   // apre l'app, che chiede conferma
  var ic = /^foto\/[0-9a-f]+\.webp$/.test(d.foto || '') ? fotoDati(d.foto) : Promise.resolve(/^https:\/\//.test(d.foto || '') ? d.foto : '');   // foto dell'annuncio venduto (dalla 2026-12-24.23)
  opz.badge = 'icona-192.png';
  if (d.tag) { opz.tag = d.tag; opz.renotify = true; }
  e.waitUntil(Promise.all([
    ic.then(function (f) { if (f) opz.icon = f; return self.registration.showNotification(titolo, opz); }),
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) { l.forEach(function (c) { c.postMessage({ tipo: 'push' }); }); })
  ]));
});
/** foto dell'archivio per una notifica: dalla memoria del dispositivo ('' se non c'è) */
function fotoDati(u) {
  return caches.open('foto').then(function (c) { return c.match(u); }).then(function (r) { return r ? r.arrayBuffer() : null; }).then(function (b) {
    if (!b) return ''; var s = '', a = new Uint8Array(b); for (var i = 0; i < a.length; i++) s += String.fromCharCode(a[i]); return 'data:image/webp;base64,' + btoa(s);
  }).catch(function () { return ''; });
}
// tocco su una notifica di sistema: apre (o riporta davanti) l'app alla schermata indicata.
self.addEventListener('notificationclick', function (e) {
  e.notification.close();
  var dati = e.notification.data || {}, dove = (e.action === 'casa' && dati.casa) || dati.dove || '#oggi';
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then(function (l) {
    for (var i = 0; i < l.length; i++) if ('focus' in l[i]) { if (l[i].navigate) l[i].navigate('./' + dove); return l[i].focus(); }
    return self.clients.openWindow('./' + dove);
  }));
});
