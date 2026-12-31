/* Glory Headquarters – l'app del telefono per Listone, Contabilità e Annunci.
 * Sito statico (GitHub Pages) che parla con le due porte dati di Apps Script:
 *   Listone     → <link /exec>?p=api&k=<chiave App telefono>   (TelefonoApi.gs)
 *   Contabilità → <link /exec>?p=dati&k=<chiave Analitiche>     (Dati.gs), link e chiave chiesti al Listone
 * Letture in GET, scritture in POST text/plain (niente CORS). Contratto completo: PORTA_DATI.txt nel pacchetto.
 * Tutto ciò che decide (regole del Listone, soglie, Registro) resta negli script: l'app mostra e chiede conferma. */
'use strict';

var VERSIONE_APP = '2027-01-03.14';
// versione minima delle porte dati che questa app usa (dalla 2026-12-23.1). Se una porta risponde con una versione più vecchia, il suo
// deployment non è stato aggiornato dopo un push (Gestisci deployment → Nuova versione): l'app lo dice in cima a Oggi e in Sistema.
var PORTA_MIN = { api: '2027-01-03.12', dati: '2027-01-03.14' };   // dati 27-01-03.14: dubbio, nuova · api 27-01-03.12: rari · 27-01-03.9: portarePrato, inCollezione, pezzi in oggi, dove nello storico · 27-01-03.8: viaggio con tempo e mini, viaggioTitolo, viaggioCerca · 27-01-03.3: op, occupato, fid · 26.4: idOp (scritture mandate due volte) · api 23.1: listoneTutto; 23.2: correggi; 23.7: venditeEbay, storico con q; 23.8: fotoVendite, storico con pz; 23.9: annunci (link della porta di Annunci); 23.10: ripara, ricontrolla; 24.1: collega* (C3) · dati 23.2: Conti (categorie, riga, registro…)
var NOME = 'Ruben';
// notifiche push (dalla 2026-12-22.5): progetto Firebase "glory-hq". Sono dati pubblici (identificano il progetto, non danno accesso):
// la chiave che manda le push sta solo nel Listone (Push.gs).
var FIREBASE = {
  config: { apiKey: 'AIzaSyDrKEPmwLL-2ZeY7Z4RC5hSWBqN0eM9ugY', authDomain: 'glory-hq.firebaseapp.com', projectId: 'glory-hq',
    storageBucket: 'glory-hq.firebasestorage.app', messagingSenderId: '245654130584', appId: '1:245654130584:web:f561c0f792fc12645ea5ed' },
  vapid: 'BLJ-F1lMsID1-mFAjEXRhNuf2tKQrBT5tP8uXyQSbRkiA9QvjSLi7-97Xh0J98Bk-iRES4fVe8IUI1TrAeQxy6o',
  sdk: 'https://www.gstatic.com/firebasejs/10.12.2/'
};
var MARKETPLACE = ['Vinted', 'Vinted 2', 'Subito', 'Wallapop', 'Mercatino'];
var POPOLI = [   // colore del riquadro quando non c'è la foto
  [/terra/i, '#7c4a1e'], [/mare|acqua/i, '#1d4ed8'], [/aria/i, '#475569'], [/forest|bosc/i, '#15803d'], [/vulcan|fuoco/i, '#b91c1c'],
  [/luce/i, '#a16207'], [/oscur|tenebr/i, '#4c1d95'], [/metall/i, '#52525b'], [/ghiacc/i, '#0e7490'], [/natur/i, '#4d7c0f']
];

// ======================= STATO =======================
var CFG = leggiCfg();
var S = {
  vista: 'oggi', sotto: '', dati: {}, quando: {}, carica: {}, inCorso: 0,
  num: null, cerca: '', cercaRis: null, apertoPezzo: 0, tuttiControlli: false, armato: null,
  prop: null, registra: null, prev: null, feedbackScelta: {}, spediti: {},
  notif: { lista: [], quando: 0, carica: false },
  superata: {},   // letture in corso da non usare: paccoSpedito()
  via: {}, fuori: {}, entra: null,   // pacchi appena spediti: pacchiMossi()
  punti: {},   // schermata → scorrimento, per ritrovarlo tornando
  vPorta: {}   // versione con cui ha risposto ogni porta ('api', 'dati')
};
var ICO = {
  ok: '<svg class="i" viewBox="0 0 24 24"><path d="m5 12.5 4.5 4.5L19 7.5"/></svg>',
  x: '<svg class="i" viewBox="0 0 24 24"><path d="M6 6l12 12M18 6 6 18"/></svg>',
  chev: '<svg class="i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  sx: '<svg class="i" viewBox="0 0 24 24"><path d="m15 6-6 6 6 6"/></svg>',
  dx: '<svg class="i" viewBox="0 0 24 24"><path d="m9 6 6 6-6 6"/></svg>',
  piu: '<svg class="i" viewBox="0 0 24 24"><path d="M12 6v12M6 12h12"/></svg>',
  meno: '<svg class="i" viewBox="0 0 24 24"><path d="M6 12h12"/></svg>',
  pers: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="9" r="3.5"/><path d="M5.5 19.5a6.5 6.5 0 0 1 13 0"/></svg>',
  att: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4 2.5 20h19L12 4Z"/><path d="M12 10v4.5M12 17.2v.1"/></svg>',
  imp: '<svg class="i" viewBox="0 0 24 24"><path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/></svg>',
  agg: '<svg class="i" viewBox="0 0 24 24"><path d="M20 12a8 8 0 1 1-2.3-5.7"/><path d="M20 4v5h-5"/></svg>',
  cerca: '<svg class="i" viewBox="0 0 24 24"><circle cx="11" cy="11" r="6.5"/><path d="m16 16 4 4"/></svg>',
  mic: '<svg class="i" viewBox="0 0 24 24"><rect x="9" y="3.5" width="6" height="11" rx="3"/><path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v2.5"/></svg>',
  posta: '<svg class="i" viewBox="0 0 24 24"><path d="M3.5 6h17v12.5h-17zM4 6.5l8 6.5 8-6.5"/></svg>',
  pacco: '<svg class="i" viewBox="0 0 24 24"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9zM4 7.5l8 4.5 8-4.5M12 12v9"/></svg>',
  Vendita: '<svg class="i" viewBox="0 0 24 24"><path d="M4 4h8l8.5 8.5-8 8L4 12zM8 8v.1"/></svg>',   // i tre tipi del Registro, per le righe senza foto
  Acquisto: '<svg class="i" viewBox="0 0 24 24"><path d="M5 8h14l1 12H4zM8.5 10.5V7a3.5 3.5 0 0 1 7 0v3.5"/></svg>',
  Rimborso: '<svg class="i" viewBox="0 0 24 24"><path d="M9 5 4 10l5 5M4 10h10a5.5 5.5 0 0 1 0 11H9"/></svg>',
  foto: '<svg class="i" viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 16l5-5 4 4 3-3 4 4"/></svg>',
  stella: '<svg class="i" viewBox="0 0 24 24"><path d="m12 4 2.4 5.1 5.6.7-4.1 3.8 1.1 5.5-5-2.8-5 2.8 1.1-5.5L4 9.8l5.6-.7z"/></svg>',
  banco: '<svg class="i" viewBox="0 0 24 24"><path d="M4 10l1.5-5h13L20 10M4 10a2.7 2.7 0 0 0 5.3 0 2.7 2.7 0 0 0 5.4 0 2.7 2.7 0 0 0 5.3 0M6 13.5V20h12v-6.5"/></svg>',
  giu: '<svg class="i" viewBox="0 0 24 24"><path d="M12 4v11M7.5 10.5 12 15l4.5-4.5M4.5 19.5h15"/></svg>',
  su: '<svg class="i" viewBox="0 0 24 24"><path d="M12 15.5v-11M7.5 9 12 4.5 16.5 9M4.5 19.5h15"/></svg>',
  ora: '<svg class="i" viewBox="0 0 24 24"><circle cx="12" cy="12" r="8"/><path d="M12 7.5V12l3 2"/></svg>',
  griglia: '<svg class="i" viewBox="0 0 24 24"><path d="M4 5h16v14H4zM4 10h16M4 14.5h16M10 5v14"/></svg>',
  camp: '<svg class="i" viewBox="0 0 24 24"><path d="M6 16V11a6 6 0 0 1 12 0v5l1.5 2h-15L6 16Z"/><path d="M10 20.5a2 2 0 0 0 4 0"/></svg>'
};

function leggiCfg() { try { return JSON.parse(localStorage.getItem('gloryCfg') || '{}'); } catch (e) { return {}; } }
function salvaCfg() { localStorage.setItem('gloryCfg', JSON.stringify(CFG)); }

// ======================= PORTE DATI =======================
/** azione sulla porta del Listone ('api') o della Contabilità ('dati'); scritture in POST. Le scritture passano dalla coda (codaMetti), una alla volta;
 *  dirette solo quelle qui sotto: lavori lunghi, chiavi, cose di questo dispositivo (una prova di minuti fermerebbe tutta la coda) */
var DIRETTE = /^(nuovaChiave|contabilita|push\w+|ripara|ricontrolla|postaChiediProva|preventivoSalva|genera|crea|erroriVisti|oraSera)$/;
function porta(quale, azione, d, scrive) {
  if (!scrive || SENZA_ATTESA.test(azione)) return manda(quale, azione, d, scrive);
  var fa = DIRETTE.test(azione) || azione === 'nuovo' && d.genera ? diretta : codaMetti;
  return tocco && !cambiaSubito(azione, d) ? finche(tocco, '', function () { return fa(quale, azione, d); }) : fa(quale, azione, d);
}
/** la porta di Annunci può aver cambiato link o chiave: li richiede al Listone e riprova una volta */
function manda(quale, azione, d, scrive, op) {
  if (quale !== 'ann' || azione === 'nuovaChiave') return chiama(quale, azione, d, scrive, op);
  var giro = function (forza) { return collegaAnn(forza).then(function () { return chiama(quale, azione, d, scrive, op); }); };
  return giro(false).catch(function (e) { if (e.chiave || e.vecchioLink) { delete CFG.ann; salvaCfg(); return giro(true); } throw e; });
}
/** scrittura fuori dalla coda: se lo script è occupato riprova quattro volte, con lo stesso id */
function diretta(quale, azione, d) {
  var op = azione === 'nuovaChiave' ? '' : nuovoId(), giro = 0;   // la risposta di nuovaChiave non deve restare nella memoria dello script
  return (function va() { return manda(quale, azione, d, true, op).catch(function (e) {
    if (!e.occupato || giro >= 4) throw e;
    return new Promise(function (si) { setTimeout(si, CODA_ATTESE[giro++] * 1000); }).then(va);
  }); })();
}
/** op: id della scrittura; la porta non la rifà se le arriva due volte */
function chiama(quale, azione, d, scrive, op) {
  var base = quale === 'dati' ? (CFG.conta && CFG.conta.url) : quale === 'ann' ? (CFG.ann && CFG.ann.url) : CFG.base, k = quale === 'dati' ? (CFG.conta && CFG.conta.k) : quale === 'ann' ? (CFG.ann && CFG.ann.k) : CFG.k;
  var nomePorta = quale === 'dati' ? 'La porta della Contabilità' : quale === 'ann' ? 'La porta di Annunci e Planner' : 'La porta del Listone';   // 'ann' dalla 2026-12-23.9 (C2)
  if (!base) return Promise.reject(new Error(quale === 'dati' ? 'Contabilità non collegata: apri Impostazioni' : quale === 'ann' ? 'Annunci e Planner non collegato' : 'App non collegata al Listone'));
  attesa(1);
  var t0 = Date.now();
  var corpo = { k: k, a: azione, d: d || {} }, stop = scrive && window.AbortController ? new AbortController() : null; if (op) corpo.op = op;
  var tMax = stop && !DIRETTE.test(azione) && setTimeout(function () { stop.abort(); }, 120000);   // una risposta che non arriva mai non deve fermare la coda
  var r = scrive
    ? fetch(base, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(corpo), redirect: 'follow', signal: stop ? stop.signal : undefined })
    : fetch(base + '?p=' + (quale === 'dati' ? 'dati' : quale === 'ann' ? 'annunci' : 'api') + '&k=' + encodeURIComponent(k) + '&a=' + encodeURIComponent(azione) +
        (d ? '&d=' + encodeURIComponent(JSON.stringify(d)) : ''), { redirect: 'follow' });
  return r.then(function (res) { return res.text(); }).catch(function () {
    var er = new Error(navigator.onLine === false ? 'Sei offline: ti mostro i dati dell\'ultima volta' : 'Google non risponde: riprova tra poco');
    er.rete = true; throw er;   // D3: chi scrive può mettere in coda
  }).then(function (t) {
    clearTimeout(tMax); attesa(-1); tempoSegna(quale, azione, t0);
    if (!CFG.base) throw new Error('App scollegata');   // uscito mentre la risposta era in viaggio: non si salva niente
    var j = null;
    try { j = JSON.parse(t); } catch (e) {}
    if (!j) { var ev = new Error(quale === 'dati'
      ? 'La porta della Contabilità non risponde: serve la Nuova versione del deployment di Feedback'
      : quale === 'ann' ? 'La porta di Annunci e Planner non risponde: serve la Nuova versione del deployment di Annunci'
      : 'La porta del Listone non risponde: serve la Nuova versione del deployment del Listone'); ev.vecchioLink = quale === 'ann'; ev.illeggibile = true; throw ev; }
    if (j.chiave && quale === 'api' && k === CFG.k && !S.provaLink && !S.chiaviInCorso) chiaveSpenta();
    if (j.chiave) { var e = new Error('Chiave non valida: ricollega l\'app da Impostazioni'); e.chiave = true; throw e; }
    if (j.v && S.vPorta[quale] !== j.v) {
      S.vPorta[quale] = String(j.v);
      if (confrontaVersioni(j.v, PORTA_MIN[quale]) < 0) setTimeout(disegna, 0);   // ridisegna solo per mostrare l'avviso
    }
    if (!j.ok && /^Azione sconosciuta/.test(j.errore || '')) throw new Error(nomePorta +
      ' non conosce ancora questa funzione: serve la Nuova versione del deployment' + (quale === 'dati' ? ' di Feedback' : quale === 'ann' ? ' di Annunci' : ' del Listone'));
    if (!j.ok) { var eo = new Error(j.errore || 'Errore'); eo.occupato = !!j.occupato; eo.dubbio = j.dubbio; throw eo; }
    return j.dati;
  }, function (e) { clearTimeout(tMax); attesa(-1); throw e; });
}
var api = function (a, d) { return porta('api', a, d, false); };
var apiScrivi = function (a, d) { return porta('api', a, d, true); };
var conta = function (a, d) { return porta('dati', a, d, false); };
var contaScrivi = function (a, d) { return porta('dati', a, d, true); };

// ---------- tempi delle chiamate (dalla 2026-12-24.6, al posto di D4): restano su questo dispositivo, si vedono e si copiano da Sistema ----------
/* Una riga = [porta azione, quando, millisecondi, apertura]. apertura = quando si è aperta (o ripresa) l'app, solo per le chiamate partite nei primi
 * 3 secondi. Niente argomenti né chiavi. Una chiamata finita con l'app in secondo piano non conta: il telefono la rallenta. */
var TEMPI_MAX = 200, tempiApertura = Date.now(), tempiNascosta = 0;
document.addEventListener('visibilitychange', function () { if (document.hidden) tempiNascosta = Date.now(); else tempiApertura = Date.now(); });
function tempiLeggi() { try { return JSON.parse(localStorage.getItem('gloryTempi') || '[]'); } catch (e) { return []; } }
function tempoSegna(quale, azione, t0) {
  if (document.hidden || tempiNascosta >= t0 || /^(foto(Indice|Pacco)|registroFoto(Salva)?)$/.test(azione)) return;
  try { localStorage.setItem('gloryTempi', JSON.stringify(tempiLeggi().concat([[(quale === 'dati' ? 'Contabilità ' : quale === 'ann' ? 'Annunci ' : 'Listone ') + azione, t0, Date.now() - t0,
    t0 - tempiApertura < 3000 ? tempiApertura : 0]]).slice(-TEMPI_MAX))); } catch (e) {}
}
/** { chiamate: [{ nome, n, ultimo, meta, max }] dalla più lenta, aperture: [{ t, ms, lenta }] dalla più recente } (meta = tempo mediano) */
function tempiRiassunto() {
  var per = {}, ap = {};
  tempiLeggi().forEach(function (x) {
    (per[x[0]] = per[x[0]] || []).push(x[2]);
    if (x[3]) { var a = ap[x[3]] = ap[x[3]] || { t: x[3], ms: 0, lenta: '' }, fine = x[1] + x[2] - x[3]; if (fine > a.ms) { a.ms = fine; a.lenta = x[0]; } }
  });
  return { chiamate: Object.keys(per).map(function (k) { var v = per[k].slice().sort(function (a, b) { return a - b; }); return { nome: k, n: v.length, ultimo: per[k][v.length - 1], meta: v[Math.floor((v.length - 1) / 2)], max: v[v.length - 1] }; })
      .sort(function (a, b) { return b.meta - a.meta; }),
    aperture: Object.keys(ap).map(function (k) { return ap[k]; }).sort(function (a, b) { return b.t - a.t; }).slice(0, 10) };
}
function sec(ms) { return (ms / 1000).toFixed(1).replace('.', ',') + ' s'; }

/** dato da mostrare subito (ultima copia sul telefono) e da aggiornare in sottofondo.
 *  Dopo un errore riprova da solo aspettando ATTESE secondi, poi si ferma (dalla 2026-12-26.2): il conto riparte con «Riprova», cambiando schermata, tornando nell'app o quando torna la rete */
var ATTESE = [5, 15, 45, 120];
function dato(chiave, prendi, forza) {
  if (!S.dati[chiave]) {
    try { var c = JSON.parse(localStorage.getItem('gd:' + chiave) || 'null'); if (c) { S.dati[chiave] = c.v; S.quando[chiave] = c.t; ritocca(chiave); } } catch (e) {}
  }
  var err = S.carica[chiave + ':err'], fresco = err ? Date.now() < err.dopo : S.quando[chiave] && Date.now() - S.quando[chiave] < 45000;
  if ((forza || !fresco) && !S.carica[chiave]) {
    var io = S.carica[chiave] = prendi().then(function (v) {
      if (S.superata[chiave] === io) { delete S.superata[chiave]; if (io.basta) S.quando[chiave] = Date.now(); else delete S.quando[chiave]; return; }   // chiesta prima di una scrittura: resta quella che c'è e si rilegge (dopo un «Annulla» no: basta)
      S.dati[chiave] = v; S.quando[chiave] = Date.now(); delete S.carica[chiave + ':err'];
      try { localStorage.setItem('gd:' + chiave, JSON.stringify({ v: v, t: Date.now() })); } catch (e) {}
      ritocca(chiave);   // la copia sul telefono resta quella del server
    }, function (e) {
      var prima = S.carica[chiave + ':err'], att = e.chiave ? 0 : ATTESE[prima ? prima.volte : 0];
      e.volte = prima ? prima.volte + 1 : 1; e.dopo = att ? Date.now() + att * 1000 : Infinity; S.carica[chiave + ':err'] = e;
      if (att) setTimeout(function () { if (S.carica[chiave + ':err'] === e) disegna(); }, att * 1000 + 50);
      if (e.chiave) toast(e.message, true);
    })
      .then(function () { delete S.carica[chiave]; badge(); disegna(); });
  }
  return S.dati[chiave];
}
function erroreDi(chiave) { return S.carica[chiave + ':err']; }
function dimentica(chiave) { delete S.quando[chiave]; delete S.carica[chiave + ':err']; if (S.carica[chiave]) S.superata[chiave] = S.carica[chiave]; }   // una lettura partita prima ha i dati vecchi: si rilegge
function scordaErrori() { Object.keys(S.carica).forEach(function (k) { if (/:err$/.test(k)) delete S.carica[k]; }); }

function attesa(d) {
  S.inCorso = Math.max(0, S.inCorso + d);
  document.getElementById('barra').className = 'barra-car' + (S.inCorso ? ' on' : '');
  var a = document.getElementById('aggiorna'); if (a) a.className = 'icona dx' + (S.inCorso ? ' gira' : '');
}

// ======================= UTILITÀ =======================
/** confronto di versioni AAAA-MM-GG.N (anche con N di due cifre): negativo se a è più vecchia di b */
function confrontaVersioni(a, b) {
  var x = String(a || '').split(/[-.]/).map(Number), y = String(b || '').split(/[-.]/).map(Number);
  for (var i = 0; i < Math.max(x.length, y.length); i++) { var d = (x[i] || 0) - (y[i] || 0); if (d) return d; }
  return 0;
}
/** riquadro in cima a Oggi e Sistema quando una porta risponde con una versione più vecchia di quella che serve all'app */
function avvisoPorte() {
  return ['api', 'dati'].filter(function (q) { return S.vPorta[q] && confrontaVersioni(S.vPorta[q], PORTA_MIN[q]) < 0; }).map(function (q) {
    var chi = q === 'dati' ? 'della Contabilità' : 'del Listone', dove = q === 'dati' ? 'Contabilità → Estensioni → Apps Script' : 'Listone → Estensioni → Apps Script';
    return '<div class="errore-box avviso-porta">La porta ' + chi + ' risponde con la versione ' + esc(S.vPorta[q]) + ', l\'app ha bisogno almeno della ' + esc(PORTA_MIN[q]) +
      '. Va aggiornato il deployment: ' + dove + ' → Esegui il deployment → Gestisci deployment → matita → Versione: Nuova versione.</div>';
  }).join('');
}
function esc(s) { return String(s == null ? '' : s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/'/g, '&#39;'); }
/** testo tra apici dentro un onclick: prima per JavaScript, poi per l'HTML (con il solo esc un apostrofo rompe il bottone) */
function escJs(s) { return esc(String(s == null ? '' : s).replace(/[\\']/g, '\\$&').replace(/\r/g, '\\r').replace(/\n/g, '\\n')); }
function euro(n, dec) {
  if (n == null || n === '' || isNaN(n)) return '–';
  var d = dec === 0 ? 0 : 2, t = Math.abs(Number(n)).toFixed(d).split('.');
  return (Number(n) < 0 ? '−' : '') + t[0].replace(/\B(?=(\d{3})+(?!\d))/g, '.') + (d ? ',' + t[1] : '') + ' €';
}
function euroTondo(n) { return Math.abs(n) >= 100 ? euro(Math.round(n), 0) : euro(n); }
function norm(s) { return String(s).toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
/** annulla: funzione che torna indietro (solo dove il server lo sa fare): aggiunge il bottone «Annulla» */
function toast(m, err, annulla) {
  if (err) { clearTimeout(tVibra); if (toccoQuando && performance.now() - toccoQuando < 30000) vibra(VIBRA.errore); }   // solo se l'ha chiesto un dito, non per un dato in sottofondo
  var t = document.getElementById('toast'); t.textContent = m; t.className = 'toast su' + (err ? ' err' : '');
  if (annulla) {
    var b = document.createElement('button'); b.id = 'toastAnnulla'; b.type = 'button'; b.textContent = 'Annulla'; b.onclick = function () { annulla(); glory('annulla'); }; t.appendChild(b); t.className += ' con';
  }
  clearTimeout(t._h); t._h = setTimeout(function () { t.className = 'toast' + (err ? ' err' : ''); }, err || annulla ? 6000 : 3500);
}
/* Glory (dalla 2026-12-26.7): motore glory.js, scene in scene.js. Si carica dopo il primo disegno con i dati, solo sul telefono; se manca o va in errore non cambia niente. Qui non si aspetta mai */
function glory(che, x) { try { if (window.gloryScena) gloryScena(che, x); } catch (e) {} }
function gloryCarica() {
  if (S.glory || suPC()) return; S.glory = 1;
  (window.requestIdleCallback || setTimeout)(function () {
    var a = document.createElement('script'); a.src = 'glory.js'; a.onload = function () { var b = document.createElement('script'); b.src = 'scene.js'; document.head.appendChild(b); }; document.head.appendChild(a);
  });
}
/** e.inCoda: la scrittura è al sicuro nella coda; la finestra da cui è partita si chiude, così non si rimanda a mano. e.fermata: l'ha già detto quella da cui dipendeva */
function errore(e) {
  if (e && e.fermata) return;
  if (!e || !e.inCoda) { toast((e && e.message) || String(e), true); return; }
  if (e.foglio && fogloAperto() && S.foglio === e.foglio.t) chiudiFoglio();
  if (e.dubbio) { disegna(); toast(e.message + ' Rispondi in Oggi', true); return; }
  disegna(); toast((!e.rete ? e.message : navigator.onLine === false ? 'Senza rete' : 'Google non risponde') + ': la scrittura è in attesa e parte da sola', !e.rete);
}
var GIORNI = ['domenica', 'lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato'];
var MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
function parti(d) {   // data in ora di Roma
  var f = new Intl.DateTimeFormat('it-IT', { timeZone: 'Europe/Rome', year: 'numeric', month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit', weekday: 'short', hour12: false });
  var o = {}; f.formatToParts(d).forEach(function (p) { o[p.type] = p.value; });
  return { a: +o.year, m: +o.month, g: +o.day, ora: o.hour + ':' + o.minute, dow: new Date(Date.UTC(+o.year, +o.month - 1, +o.day)).getUTCDay() };
}
function giornoDiff(d) {
  var a = parti(d), b = parti(new Date());
  return Math.round((Date.UTC(a.a, a.m - 1, a.g) - Date.UTC(b.a, b.m - 1, b.g)) / 86400000);
}
/** "oggi", "domani", "mercoledì 16", "lunedì 22/12" */
function quandoGiorno(d) {
  if (!d) return '';
  d = new Date(d); var g = giornoDiff(d), p = parti(d);
  if (g === 0) return 'oggi'; if (g === 1) return 'domani'; if (g === -1) return 'ieri';
  if (g > 1 && g < 7) return GIORNI[p.dow] + ' ' + p.g;
  return GIORNI[p.dow] + ' ' + p.g + '/' + p.m;
}
function oraDi(t) {
  var d = new Date(t), g = giornoDiff(d), p = parti(d);
  return g === 0 ? p.ora : g === -1 ? 'ieri' : p.g + '/' + p.m;
}
function iniziali(s) {
  var w = String(s || '').replace(/^(gormiti|ben 10|bakugan|skylanders)\s+/i, '').trim();
  var m = w.match(/[A-Za-zÀ-ÿ0-9]/); return m ? m[0].toUpperCase() : '?';
}
function coloreDi(p) { for (var i = 0; i < POPOLI.length; i++) if (POPOLI[i][0].test(p || '')) return POPOLI[i][1]; return '#57534e'; }
/** la foto non si apre: si prova quella dell'archivio, se no resta l'iniziale */
function fotoKo(i) {
  var a = i.getAttribute('data-arch'), s = i.parentNode;
  if (!s) return;   // la riga è già stata ridisegnata
  if (!s._ko) s._ko = i.getAttribute('src');   // aggiornaUno non rimette una foto che non si apre
  if (a) { i.removeAttribute('data-arch'); s.classList.add('arch'); i.src = a; } else { s.classList.remove('arch'); i.remove(); }
}
function mini(nome, foto, popolo, cls, riserva) {
  var arch = /^foto\//.test(foto) ? foto : riserva || '';
  return '<span class="mini' + (cls ? ' ' + cls : '') + (foto && foto === arch ? ' arch' : '') + '" style="--c:' + coloreDi(popolo) + '">' +
    (foto ? '<img src="' + esc(foto) + '"' + (arch && arch !== foto ? ' data-arch="' + esc(arch) + '"' : '') + ' alt="" loading="lazy" referrerpolicy="no-referrer" onerror="fotoKo(this)">' : '') + esc(iniziali(nome)) + '</span>';
}
/** Una o più miniature, uguali in tutta l'app (dalla 2027-01-03.9). È l'unica che può metterne insieme più di una (.claude/rules/app.md, run_app lo controlla).
 * l: miniature già pronte. o: { n: quanti articoli sono, anche se le foto sono meno; aperta: scheda aperta, fino a 3 foto e poi «+N», se no la prima con «+N»;
 * nomi: degli articoli; tutte: [[foto, nome]] per la galleria, se si sa quale foto è di chi; titolo: della galleria } */
function fotine(l, o) {
  o = o || {}; var nomi = o.nomi || [], n = Math.max(o.n || 1, l.length), v = l.slice(0, o.aperta ? 3 : 1), via = n - v.length;
  if (n < 2) return l[0] || '';
  var src = function (h) { var m = h.match(/<img src="([^"]*)"/); return m ? m[1] : ''; }, uno = l.length >= nomi.length;   // meno foto che nomi: prima le foto, poi i nomi
  var g = o.tutte && o.tutte.some(function (x) { return x[0]; }) ? o.tutte.map(function (x) { return [esc(x[0]), esc(x[1])]; }) :
    l.map(function (h, i) { return [src(h), uno ? esc(nomi[i]) : '']; }).concat(uno ? [] : nomi.map(function (t) { return ['', esc(t)]; }));
  return '<span class="fotine' + (v.length > 2 ? ' f3' : v.length > 1 ? ' f2' : '') + '" data-nome="' + esc(o.titolo || n + ' articoli') + '" data-foti="' + esc(JSON.stringify(g)) + '">' + v.join('') +
    (via ? '<b class="altre" role="img" aria-label="e ' + (via === 1 ? 'un altro articolo' : 'altri ' + via + ' articoli') + '">+' + via + '</b>' : '') + '</span>';
}
// toccando la foto di più articoli si vedono tutte, anche se la riga apre altro; con una foto sola il tocco resta della riga
document.addEventListener('click', function (e) {
  var f = e.target.closest && e.target.closest('.fotine'); if (!f || f.closest('.zoom')) return;
  e.preventDefault(); e.stopPropagation(); ingrandisci(f);
}, true);
/** «Set di 8 articoli», «Lotto da 5 pezzi»: il numero, solo se è scritto */
function numeroScritto(t) { var m = String(t || '').replace(/\bben 10\b/gi, 'ben').match(/\b(?:lotto|set)\b(?:.*?\s)?(?<!serie )(\d{1,2}) (?:articoli|pezzi|personaggi|gormiti)\b/i); return m ? Number(m[1]) : 0; }
// ---------- Foto dei pezzi (dalla 2026-12-23.8) ----------
// Archivio (G1/H7, dalla 2026-12-24.24): le foto stanno sul Drive di Ruben, le dà il Listone con la chiave (fotoIndice, fotoPacco) e
// restano nella memoria "foto" del dispositivo (fotoPrepara). Vale come riserva: prima eBay o l'email.
// fotoChiave e fotoTrova sono uguali a quelle di Foto.gs (Listone): se cambi una cambia l'altra (run_foto lo controlla).
function fotoChiave(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ''); }
/** file della foto ('' se non c'è o se c'è un dubbio). Con la scheda: nome della riga, sez = sezione della scheda (se si sa). Senza scheda: titolo libero */
function fotoTrova(I, scheda, nome, sez) {
  var F = I.f[scheda], n = fotoChiave(nome), una = function (l) { return l.length && l.every(function (x) { return x === l[0]; }) ? l[0] : ''; };
  var z = fotoChiave(sez) + '|'; if (F && z !== '|' && !F[z + n] && Object.keys(F).some(function (c) { return c.indexOf(z) === 0; })) return '';   // sezione certa ma senza quella foto: mai quella di un'altra
  if (F) return F[z + n] || F[n] || una(Object.keys(F).filter(function (c) { return c.split('|')[1] === n; }).map(function (c) { return F[c]; }));
  if (scheda) return '';
  var t = ' ' + String(nome || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim() + ' ';
  if (!/ gormit/.test(t) || / (lotto|lotti|set|stock|blocco|carta|carte|card|cards|mini|magnetic\w*|2018|new era) /.test(t)) return '';
  var og = Object.keys(I.o).filter(function (p) { return t.indexOf(' ' + p + ' ') >= 0; }); if (og.length) return una(og.map(function (p) { return I.o[p]; }));
  var serie = ''; Object.keys(I.s).forEach(function (a) { if (t.indexOf(' ' + a + ' ') >= 0) { serie = serie && serie !== I.s[a] ? '?' : I.s[a]; t = t.replace(' ' + a + ' ', '  '); } });
  if (serie === '?' || / (oro|argento|gold|silver) /.test(t)) return '';
  var p = t.trim().split(/ +/), trovati = [], nomi = {};   // nome → foto nelle schede ammesse
  Object.keys(I.f).forEach(function (s) { if (s === 'ORO/ARGENTO' || s === 'MINIgormiti' || (serie && s !== serie)) return; Object.keys(I.f[s]).forEach(function (c) { var x = c.split('|').pop(); (nomi[x] = nomi[x] || []).push(I.f[s][c]); }); });
  for (var i = 0; i < p.length; i++) for (var j = Math.min(p.length, i + 6); j > i; j--) { var x = p.slice(i, j).join(''); if (x.length >= 4 && Object.prototype.hasOwnProperty.call(nomi, x)) { trovati.push(x); i = j - 1; break; } }
  return trovati.length && una(trovati) ? una(nomi[trovati[0]]) : '';
}
/** carta del pezzo (fronte), dalla 2026-12-24.25: serve la scheda. bw = errore di stampa in bianco e nero (se non c'è la foto, niente: mai quella a colori) */
function fotoCarta(I, scheda, nome, sez, bw) {
  if (!I || !I.c || !scheda) return '';
  return fotoTrova({ f: I.c, o: {}, s: {} }, scheda, nome + (bw ? ' bw' : ''), sez);
}
/** «Black & White», «B/W», «errore di stampa»: la carta Mimeticus I serie stampata male, che nel Listone non ha una riga sua */
function fotoBw(s) { return /black\s*(&|and|e)\s*white|\bb\s*\/\s*w\b|errore di stampa/i.test(String(s || '')); }
/** un posto solo per i siti (dalla 2026-12-26.7): dal nome, etichetta, logo quadrato, logo esteso e numero dell'account. Sito non previsto: null */
var SITI = { ebay: ['eBay', 'ebay-lungo', 'ebay-lungo'], vinted: ['Vinted', 'vinted', 'vinted-lungo', '1'], 'vinted 2': ['Vinted 2', 'vinted', 'vinted-lungo', '2'],
  subito: ['Subito', 'subito', 'subito-lungo'], wallapop: ['Wallapop', 'wallapop', 'wallapop-lungo'], mercatino: ['Mercatino'] };
function sito(nome) { var k = String(nome || '').trim().toLowerCase(); return SITI.hasOwnProperty(k) ? SITI[k] : null; }
/** quadratino col logo: il nome del sito va sempre anche scritto. conto: il numero dell'account, serve dove i due Vinted sono vicini */
function sitoQ(nome, cls, conto) {
  var x = sito(nome); if (!x) return '';
  return '<span class="sito-q' + (cls ? ' ' + cls : '') + '" aria-hidden="true">' + (x[1] ? '<img src="loghi/' + x[1] + '.png" alt="">' : ICO.banco) + (conto && x[3] ? '<b class="conto">' + x[3] + '</b>' : '') + '</span>';
}
/** bottone di scelta del sito, col logo esteso; il nome resta per lo screen reader */
function sitoB(nome, on, fn) {
  var x = sito(nome), l = x && x[2];
  return '<button class="sito-b' + (on ? ' on' : '') + '" aria-pressed="' + !!on + '" onclick="' + fn + '">' + (l ? '<img class="' + x[1].replace('-lungo', '') + '" src="loghi/' + l + '.png" alt="">' + (x[3] ? '<b class="conto" aria-hidden="true">' + x[3] + '</b>' : '') : x ? ICO.banco : '') +
    '<span' + (l ? ' class="nascosto"' : '') + '>' + esc(nome) + '</span></button>';
}
/** telefono: filtri e ricerca in basso, sopra la barra (Magazzino, Registro). filtri: [testo, acceso, onclick] */
/** telefono: ricerca e filtri in alto, restano in vista scorrendo (fino alla 2027-01-03.11 stavano in basso) */
function dock(id, ph, val, fn, filtri) {
  return '<div class="dock"><label class="cerca">' + ICO.cerca + '<input id="' + id + '" type="search" enterkeyhint="search" autocomplete="off" placeholder="' + ph + '" aria-label="' + ph + '" value="' + esc(val) + '" oninput="' + fn + '"><button type="button" class="icona via" aria-label="Cancella la ricerca" onclick="var q=document.getElementById(\'' + id + '\');q.value=\'\';q.dispatchEvent(new Event(\'input\'));q.focus()">' + ICO.x + '</button></label>' +
    '<div class="filtri" role="group">' + filtri.map(function (x) { return '<button class="' + (x[1] ? 'on' : '') + '" aria-pressed="' + !!x[1] + '" onclick="' + x[2] + '">' + esc(x[0]) + '</button>'; }).join('') + '</div></div>';
}
/** numero accanto a un titolo o a una scheda: ambra (fare) = c'è qualcosa da fare ed è contato nella barra in basso, grigio = solo quanti sono */
function nr(n, fare) { return n ? '<b class="nr' + (fare ? ' fare' : '') + '">' + n + '</b>' : ''; }
function sez(t, n, fare) { return '<h2 class="sez">' + t + nr(n, fare) + '</h2>'; }
/* tastiera aperta (index.html: la pagina si accorcia): la barra in basso si toglie finché si cerca */
(function () { var alta = innerHeight, larga = innerWidth; addEventListener('resize', function () { if (innerWidth !== larga) { larga = innerWidth; alta = innerHeight; } alta = Math.max(alta, innerHeight); document.documentElement.classList.toggle('tastiera', colDito() && innerHeight < alta * .8); }); })();
/** foto col quadratino del sito sull'angolo */
function conSito(foto, nome) { var q = sitoQ(nome); return q ? '<span class="con-sito">' + foto + q + '</span>' : foto; }
var fotoViste = {}, FOTO_HO = {}, FOTO_ORE = 12;   // FOTO_HO: impronte già sul dispositivo
/** all'avvio: prima le foto già sul dispositivo, poi (al massimo ogni 12 ore) chiede l'elenco e scarica solo i pacchetti che mancano, in sottofondo */
function fotoPrepara(forza) {
  if (!window.caches || !CFG.base || S.fotoGiro) return Promise.resolve();
  var chi = CFG.k, ancora = function () { return CFG.k === chi; }, nota = null; S.fotoGiro = true;
  return caches.open('foto').then(function (c) {
    var leggi = function () { return c.keys().then(function (l) { FOTO_HO = {}; fotoViste = {}; l.forEach(function (r) { var m = r.url.match(/\/foto\/([0-9a-f]+)\.webp$/); if (m) FOTO_HO[m[1]] = 1; }); }); };
    return leggi().then(function () { return c.match('foto/indice.json'); }).then(function (r) { return r ? r.json() : null; }).then(function (I) {
      if (I) { window.FOTO_INDICE = I; disegna(); }
      try { nota = JSON.parse(localStorage.getItem('gloryFoto') || 'null'); } catch (e) {}
      if (!forza && nota && nota.ok && nota.v === VERSIONE_APP && Date.now() - nota.t < FOTO_ORE * 3600e3) return;
      return api('fotoIndice').then(function (N) {
        var ids = Object.keys(N.p || {}); if (!ids.length || !ancora()) return;
        var servono = {}; ids.forEach(function (i) { N.p[i].forEach(function (h) { servono[h] = 1; }); });
        var giro = ids.filter(function (i) { return N.p[i].some(function (h) { return !FOTO_HO[h]; }); }).reduce(function (p, id) {
          return p.then(function () { return ancora() ? api('fotoPacco', { id: id }) : {}; }).then(function (P) {
            if (!ancora()) return;
            return Promise.all(Object.keys(P).map(function (h) {
              var b = atob(P[h]), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
              return c.put('foto/' + h + '.webp', new Response(a, { headers: { 'Content-Type': 'image/webp' } }));
            }));
          });
        }, c.put('foto/indice.json', new Response(JSON.stringify(N), { headers: { 'Content-Type': 'application/json' } })));
        return giro.then(function () { return Promise.all(Object.keys(FOTO_HO).filter(function (h) { return !servono[h]; }).map(function (h) { return c.delete('foto/' + h + '.webp'); })); })
          .then(leggi).then(function () { if (!ancora()) return; window.FOTO_INDICE = N; localStorage.setItem('gloryFoto', JSON.stringify({ t: Date.now(), ok: 1, v: VERSIONE_APP })); disegna(); });
      });
    });
  }).catch(function () {}).then(function () { S.fotoGiro = false; if (!ancora()) return CFG.base ? null : caches.delete('foto'); });   // senza foto l'app va avanti con le iniziali
}
/** miniatura dell'archivio (carta: fronte della carta, bw = errore di stampa). Senza scheda il nome è un titolo: solo se il pezzo è certo */
function fotoArchivio(scheda, nome, carta, sez, bw) {
  if (!nome || !window.FOTO_INDICE) return '';
  var k = (carta ? bw ? 'bw|' : 'c|' : '') + scheda + '|' + (sez || '') + '|' + nome, h = fotoViste[k];
  if (h === undefined) h = fotoViste[k] = carta ? fotoCarta(window.FOTO_INDICE, scheda || '', nome, sez || '', bw) : fotoTrova(window.FOTO_INDICE, scheda || '', nome, sez || '');
  return h && FOTO_HO[h] ? 'foto/' + h + '.webp' : '';
}
/** miniatura per le righe delle tabelle: solo se la foto c'è (niente iniziale) */
function fotoRiga(scheda, nome, carta, popolo) {
  var f = fotoArchivio(scheda, nome, carta, popolo), p = f && !popolo ? pezzoListone(scheda, nome) : null;
  return f ? '<span class="mini pic arch" style="--c:' + coloreDi(popolo || (p && p.popolo)) + '"><img src="' + f + '" alt="" loading="lazy" onerror="this.parentNode.remove()"></span>' : '';
}
/** lotto scritto a mano («Buconero, Solaris e irpido roccioso 3S»): le foto dei pezzi, solo se la serie è una ed è scritta */
function fotoLotto(testo) {
  var I = window.FOTO_INDICE, t = ' ' + norm(testo) + ' ', s = {}, out = []; if (!I || / (oro|argento|carta|carte|cards?|mini) /.test(t)) return [];
  Object.keys(I.s).forEach(function (a) { if (t.indexOf(' ' + a + ' ') >= 0) { s[I.s[a]] = 1; t = t.split(' ' + a + ' ').join('  '); } });
  var S1 = Object.keys(s); if (S1.length !== 1 || / (en|fe|ca|ef|es|tt|ng|mg|lx|nu|lg|at|my) /.test(t)) return [];   // sigle di altre serie nel testo: non si sa quale pezzo è di quale
  var p = t.trim().split(/ +/), F = I.f[S1[0]] || {};
  for (var i = 0; i < p.length; i++) for (var j = Math.min(p.length, i + 6); j > i; j--) { var x = p.slice(i, j).join(''); if (x.length >= 4 && F[x] && FOTO_HO[F[x]]) { var f = 'foto/' + F[x] + '.webp'; if (out.indexOf(f) < 0) out.push(f); i = j - 1; break; } }
  return out;
}
/** il pezzo del Listone in memoria (per il colore del popolo), cercato per scheda + nome, poi per nome solo */
function pezzoListone(scheda, nome) {
  var L = S.listone; if (!L || !nome) return null;
  if (!L.idx) { L.idx = {}; L.pezzi.forEach(function (p) { var n = norm(p.nome); L.idx[p.scheda + '|' + n] = p; if (!L.idx['|' + n]) L.idx['|' + n] = p; }); }
  var n = norm(nome); return L.idx[(scheda || '') + '|' + n] || L.idx['|' + n] || null;
}
/** miniatura di un pezzo: foto di eBay o dell'email (o.foto), altrimenti quella dell'archivio (scheda + nome, o il titolo o.titolo), altrimenti il riquadro col colore del popolo e l'iniziale */
function miniPezzo(scheda, nome, o) {
  o = o || {};
  var p = pezzoListone(scheda, nome), arch = fotoArchivio(scheda, nome, o.carta, o.popolo, o.bw) || (o.titolo ? fotoArchivio('', o.titolo, o.carta) : '');
  var h = mini(nome, o.foto || arch, o.popolo || (p && p.popolo) || '', o.cls, arch);
  return o.carta ? '<span class="con-carta">' + h + '<i class="bollo-carta" title="Carta">C</i>' + (o.bw ? '<i class="bollo-tipo">B/W</i>' : /metallic/i.test(nome) ? '<i class="bollo-tipo">*metal</i>' : '') + '</span>' : h;
}
/** carta del pezzo nella scheda: fronte, e retro toccandola (r: quello della carta, se no quello della serie). Magazine: due nomi doppi, conta l'ordine */
function cartaPezzo(p) {
  var R = (window.FOTO_INDICE || {}).r || {}, S1 = R[p.scheda] || {}, n = fotoChiave(p.nome), sz = fotoChiave(p.popolo) + '|' + n;
  var una = function (f, et) {
    var d = S1[sz] || S1[n] || S1['*'], b = d && FOTO_HO[d] ? 'foto/' + d + '.webp' : '';
    return '<button type="button" class="carta-gira"' + (b ? ' onclick="this.classList.toggle(\'girata\')" aria-label="Gira la carta"' : ' disabled') + '><span><img src="' + f + '" alt="Carta di ' + esc(p.nome) + '">' + (b ? '<img class="dietro" src="' + b + '" alt="Retro">' : '') + '</span>' + (et ? '<i class="bollo-tipo">' + et + '</i>' : '') + '</button>';
  };
  var f = fotoArchivio(p.scheda, p.nome, true, p.popolo) || (p.occ ? fotoArchivio(p.scheda, p.nome + ' n' + p.occ, true, p.popolo) : ''), w = fotoArchivio(p.scheda, p.nome, true, p.popolo, true);
  if (!f && !w) return '';
  return '<div class="carte-pz">' + (f ? una(f, /metallic/i.test(p.nome) ? '*metal' : '') : '') + (w ? una(w, 'B/W, errore di stampa') : '') + '</div>';
}
/** pezzo del Listone di una riga del preventivo, solo se è uno: quello scelto (se non è stato cambiato) o l'unico con quel nome e quella serie */
function pezzoPreventivo(r) {
  var L = listoneLocale(), n = norm(r.nome.replace(/\s*\((carta|carta \+ personaggio|b\/w, errore di stampa|errore di stampa)\)|\s*×\s*\d+\s*$/gi, ''));
  var l = L ? L.pezzi.filter(function (p) { return p.serie === r.serie && norm(p.nome) === n; }) : [], s = l.filter(function (p) { return p.scheda === r.scheda && p.row === r.row; });
  return l.length === 1 ? l[0] : s[0] || null;
}
/** riga di un preventivo: personaggio, carta o tutti e due. Il nome è come lo scrive Preventivi.gs: «Noctis (carta) ×2» */
function miniPreventivo(r) { return fotine(fotoPreventivo(r), { nomi: ['Personaggio', 'Carta'], titolo: r.nome }); }
function fotoPreventivo(r) {
  var carta = /\(carta\b/i.test(r.nome), tutti = /\(carta \+ personaggio\)/i.test(r.nome), p = pezzoPreventivo(r);
  var pers = function () { return p ? miniPezzo(p.scheda, p.nome, { popolo: p.popolo }) : miniPezzo('', r.nome, { titolo: 'gormiti ' + r.nome + ' ' + r.serie }); };
  if (!carta) return [pers()];
  var c = p && fotoArchivio(p.scheda, p.nome, true, p.popolo, fotoBw(r.nome)) ? miniPezzo(p.scheda, p.nome, { popolo: p.popolo, carta: true, bw: fotoBw(r.nome) }) : '<span class="mini" style="font-size:10px;background:#44403c">CARTA</span>';
  return tutti && p ? [pers(), c] : [c];
}
/** foto eBay delle righe d'ordine (Vendite eBay, Da spedire): ricordate sul dispositivo, chieste alla porta 20 per volta e in sottofondo */
var FOTO_EBAY = null;
function fotoEbay(linea) {
  if (!FOTO_EBAY) { try { FOTO_EBAY = JSON.parse(localStorage.getItem('gd:fotoEbay') || '{}'); } catch (e) { FOTO_EBAY = {}; } }
  var f = FOTO_EBAY[linea]; return f && f.u || '';
}
var fotoEbayCoda = [], fotoEbayChieste = {}, fotoEbayInCorso = false;
function chiediFotoEbay(righe) {   // righe: [[linea, variante, pezzo, scheda, item?]]
  fotoEbay('');
  var ora = Date.now();
  righe.forEach(function (r) {
    var f = FOTO_EBAY[r[0]];
    if (!r[0] || fotoEbayChieste[r[0]] || (f && (f.u || ora - f.t < 6 * 3600e3))) return;   // senza foto: si riprova dopo 6 ore
    fotoEbayChieste[r[0]] = 1; fotoEbayCoda.push(r);
  });
  if (!fotoEbayInCorso && fotoEbayCoda.length) setTimeout(giroFotoEbay, 50);
}
function giroFotoEbay() {
  var lotto = fotoEbayCoda.splice(0, 20);
  if (!lotto.length) { fotoEbayInCorso = false; return; }
  fotoEbayInCorso = true;
  api('fotoVendite', { righe: lotto }).then(function (v) {
    var ora = Date.now();
    lotto.forEach(function (r, i) { FOTO_EBAY[r[0]] = { u: (v.foto || [])[i] || '', t: ora }; });
    var k = Object.keys(FOTO_EBAY); if (k.length > 1500) k.sort(function (a, b) { return FOTO_EBAY[a].t - FOTO_EBAY[b].t; }).slice(0, k.length - 1500).forEach(function (x) { delete FOTO_EBAY[x]; });
    try { localStorage.setItem('gd:fotoEbay', JSON.stringify(FOTO_EBAY)); } catch (e) {}
    if (lotto.some(function (r) { return FOTO_EBAY[r[0]].u; }) && !fogloAperto()) disegna();
  }, function () { lotto.forEach(function (r) { delete fotoEbayChieste[r[0]]; }); fotoEbayCoda = []; })
    .then(function () { fotoEbayInCorso = false; if (fotoEbayCoda.length) setTimeout(giroFotoEbay, 300); });
}
function plur(n, uno, tanti) { return n + ' ' + (n === 1 ? uno : tanti); }
function vecchio(chiave) {
  var t = S.quando[chiave], e = erroreDi(chiave);
  if (e && S.dati[chiave]) return '<div class="vecchio">' + esc(e.message) + ' · ' + (t ? 'dati delle ' + parti(new Date(t)).ora : 'dati di prima') + (e.chiave ? '' : '. ' + riprovo(e) + ' <button class="btn-testo" style="padding:0" onclick="riprova()">Riprova</button>') + '</div>';
  return '';
}
function erroreBox(chiave, testo) {
  var e = erroreDi(chiave);
  if (!e) return '<div class="caricamento">' + (testo || 'Un momento…') + '</div>';
  return '<div class="errore-box">' + esc(e.message) + (e.chiave ? '<br><a class="btn2" href="#impostazioni">Impostazioni</a>' : '<br>' + riprovo(e) + '<br><button class="btn2" onclick="riprova()">Riprova</button>') + '</div>';
}
function riprovo(e) { return e.dopo === Infinity ? 'Ho provato ' + e.volte + ' volte e mi sono fermato.' : 'Riprovo da solo tra poco.'; }
function riprova() { scordaErrori(); disegna(); }

// ======================= RIDISEGNO (dalla 2026-12-26.5) =======================
/* disegna() non butta più via la schermata: confronta l'HTML nuovo con quello che c'è e tocca solo ciò che cambia. Così un dato che arriva in
 * sottofondo non ferma le animazioni, non riaccende un bottone che sta scrivendo e non sposta né il testo né il cursore.
 * Gli elementi di una lista si riconoscono dalla chiave (id, data-…, onclick dei bottoni), gli altri dal tipo e dalla posizione. */
function chiaveNodo(n) {
  if (n.nodeType !== 1) return '';
  var a = n.id || n.getAttribute('data-pacco') || n.getAttribute('data-ordine') || n.getAttribute('data-viaggio') || n.getAttribute('data-annullata') || n.getAttribute('data-soldi') || n.getAttribute('data-posta') || n.getAttribute('data-k');
  return a ? n.nodeName + '#' + a : n.nodeName === 'BUTTON' && n.getAttribute('onclick') ? 'B#' + n.getAttribute('onclick') : '';
}
function aggiornaVista(el, html) { var t = document.createElement('template'); t.innerHTML = html; aggiornaFigli(el, t.content); }   // nel template le foto non si scaricano
function aggiornaFigli(el, nuovo) {
  var conChiave = {}, liberi = [], uso = new Set(), n, k;
  for (n = el.firstChild; n; n = n.nextSibling) { k = chiaveNodo(n); if (!k) liberi.push(n); else if (!conChiave[k]) conChiave[k] = n; }
  var coppie = Array.prototype.map.call(nuovo.childNodes, function (f) {
    var c = chiaveNodo(f), v = null, i;
    if (c) { v = conChiave[c]; delete conChiave[c]; }
    else for (i = 0; i < liberi.length; i++) if (liberi[i].nodeName === f.nodeName) { v = liberi.splice(0, i + 1)[i]; break; }
    if (v) uso.add(v);
    return [v, f];
  });
  // prima si toglie, poi si mette: un campo che resta al suo posto non viene spostato, se no perde il cursore
  Array.prototype.slice.call(el.childNodes).forEach(function (x) { if (!uso.has(x)) el.removeChild(x); });
  var punto = el.firstChild;
  coppie.forEach(function (x) {
    if (x[0]) aggiornaUno(x[0], x[1]);
    if (x[0] && x[0] === punto) punto = punto.nextSibling; else el.insertBefore(x[0] || document.importNode(x[1], true), punto);
  });
}
function aggiornaUno(v, f) {
  if (v.nodeType !== 1) { if (v.data !== f.data) v.data = f.data; return; }
  if (v._spinta) return;   // la carta è in mano a Glory: spinta()
  if (v.hasAttribute('data-err')) return;   // numero non valido ancora da correggere: resta scritto, con il suo errore
  if (v.getAttribute('data-invio') === 'ok' && v.matches('.interr, .stella')) { f.setAttribute('data-invio', 'ok'); f.setAttribute('disabled', ''); }   // l'esito si vede subito, senza spunta
  else if (v.hasAttribute('data-invio') || v.hasAttribute('data-presa') || v._arma && v._arma === S.armato) { v._poi = f; return; }   // sta scrivendo, è sotto il dito o aspetta il secondo tocco: si aggiorna dopo
  var im = v._ko && f.querySelector('img');
  if (im && im.getAttribute('src') === v._ko) {   // fotoKo ha già messo la riserva, o l'iniziale: resta quella
    var mia = v.querySelector('img'); f.className = v.className;
    if (mia) im.parentNode.replaceChild(mia.cloneNode(), im); else im.remove();
  } else if (v._ko) v._ko = null;
  Array.prototype.slice.call(v.attributes).forEach(function (a) { if (!f.hasAttribute(a.name) && !(a.name === 'open' && v.nodeName === 'DETAILS')) v.removeAttribute(a.name); });
  Array.prototype.slice.call(f.attributes).forEach(function (a) { if (v.getAttribute(a.name) !== a.value) v.setAttribute(a.name, a.value); });
  if (v.nodeName === 'SELECT') aggiornaFigli(v, f);
  if (/^(INPUT|TEXTAREA|SELECT)$/.test(v.nodeName)) { if (v !== document.activeElement && v.value !== f.value) v.value = f.value; return; }   // dove si sta scrivendo il testo non si tocca
  if (v._rulli) { if (v._rulli.t === f.textContent) return; fermaRulli(v); }   // il numero sta ancora scattando
  aggiornaFigli(v, f);
}

// ======================= NUMERI A SCATTO (dalla 2026-12-26.6) =======================
/* Un elemento con data-cifre="nome" scatta quando il suo valore è diverso dall'ultimo visto con quel nome. Il testo è già quello nuovo: solo durante lo scatto
 * ogni cifra cambiata diventa una finestrella con sopra la colonna 0-9 (app.css, .ru). Finito, torna testo normale: a riposo non cambia niente. */
var CIFRE = {};
function scatta() {
  document.querySelectorAll('[data-cifre]').forEach(function (el) {
    var k = el.getAttribute('data-cifre'), t = el.textContent, da = CIFRE[k]; if (el._rulli) return;
    CIFRE[k] = t; if (da === undefined || da === t || !/\d/.test(t) || fermo()) return;
    var vecchie = da.replace(/\D/g, ''), i = t.replace(/\D/g, '').length, ultima = 0, r = document.createElement('span'), dentro = document.createElement('span'), moti = [];
    r.setAttribute('role', 'img'); r.setAttribute('aria-label', t); dentro.setAttribute('aria-hidden', 'true'); r.appendChild(dentro);
    t.split('').forEach(function (c) {
      if (!/\d/.test(c)) { dentro.appendChild(document.createTextNode(c)); return; }
      var pos = --i, era = Number(vecchie[vecchie.length - 1 - pos] || 0), x = document.createElement('span'); x.textContent = c; dentro.appendChild(x);
      if (era === Number(c)) return;
      x.className = 'ru'; ultima = Math.max(ultima, pos); moti.push([x, era, Number(c), pos]);
    });
    if (!moti.length) return;
    el.textContent = ''; el.appendChild(r);
    var y = function (n) { return { transform: 'translateY(-' + n * 10 + '%)' }; };
    moti.forEach(function (m) { m[0].animate([y(m[1]), y(m[2])], { pseudoElement: '::before', duration: 520, delay: m[3] * 45, easing: 'cubic-bezier(.34, 1.35, .5, 1)', fill: 'both' }); });
    var q = el._rulli = { t: t }; setTimeout(function () { if (el._rulli === q) fermaRulli(el); }, 540 + ultima * 45);
  });
}
function fermaRulli(el) { el.textContent = el._rulli.t; el._rulli = null; }

// ======================= BOTTONI CHE SCRIVONO (dalla 2026-12-26.5) =======================
/* Un modo solo: blocca(bottone) lo spegne con la rotellina e ridà la funzione da chiamare alla fine, con true (spunta per 0,9 s) o false (torna com'era).
 * Il blocco è legato al bottone per id e onclick, non al nodo: se la schermata si ricrea, quello nuovo nasce già spento.
 * Chi scrive in un passaggio solo non deve fare niente: porta() blocca da sola il bottone appena toccato. Chi scrive in più passaggi chiama blocca() all'inizio. */
var INVII = {}, tocco = null, toccoQuando = 0, tVibra = null;
var SENZA_ATTESA = /^(anteprima|inArrivo|ping|notificaLetta)$/;   // POST che non sono una scrittura chiesta col dito
var PICCOLI = '.arr button, .interr, .stella, .spunta, .passo .btn2, .passo-mini button';
/* Vibrazione (dalla 2026-12-26.6): i valori stanno solo qui. forze: nome, al tocco, alla conferma del server; quale lo sceglie Ruben in Sistema (CFG.vibra).
 * Al tocco vibrano da soli i bottoni che scrivono (blocca) e quelli in IMPORTANTI. Menu, sezioni e scorrimento: niente */
var VIBRA = { forze: [['Leggera', 20, 35], ['Media', 30, 50], ['Forte', 45, 80], ['Molto forte', 70, 120]], errore: [60, 80, 60], passo: 12 };
var IMPORTANTI = '.interr, .stella, [onclick^="leggiRegistra"], [onclick^="faiPreventivo"], [onclick^="aggiornaPacchi"], [onclick^="listoneLocale(true)"], [onclick^="riprova"]', vibrato = false;
function forza() { return VIBRA.forze[CFG.vibra] || VIBRA.forze[1]; }
function vibraTocco() { vibrato = true; vibra(forza()[1]); }
function vibra(come) { try { if (navigator.vibrate) navigator.vibrate(come); } catch (e) {} }
document.addEventListener('click', function (ev) {
  var b = ev.target.closest && ev.target.closest('button'); if (!b) return;
  if (!confermato(b, ev) || appenaFatto && Math.abs(ev.clientX - appenaFatto.x) < 24 && Math.abs(ev.clientY - appenaFatto.y) < 24) { ev.stopImmediatePropagation(); ev.preventDefault(); return; }   // doppio tocco su una carta appena sparita: sotto il dito ce n'è già un'altra
  tocco = b; toccoDove = { x: ev.clientX, y: ev.clientY }; toccoQuando = performance.now(); setTimeout(function () { if (tocco === b) tocco = null; }, 0);
  vibrato = !!b._ok;   // scorri e tieni premuto hanno già vibrato arrivando in fondo
  if (b.matches(IMPORTANTI)) vibraTocco(); else if (b.matches(PICCOLI)) vibra(VIBRA.passo);
}, true);
function chiaveInvio(b) { return b.id + '|' + b.getAttribute('onclick'); }
var appenaFatto = null, toccoDove = null, bottoneOra = '';   // bottoneOra: chiave del bottone da cui parte la scrittura, per la coda
function spegni(b, x) { b._era = { spento: b.disabled, html: null }; b.disabled = true; b.setAttribute('aria-busy', 'true'); veste(b, x); }
/** x.fila: aspetta il suo turno nella coda */
function veste(b, x) {
  var t = x.fila ? 'In coda…' : x.testo;
  if (t && b._era.html == null) b._era.html = b.innerHTML; else if (!t && b._era.html != null) { b.innerHTML = b._era.html; b._era.html = null; }
  b.setAttribute('data-invio', t ? 'testo' : ''); if (t) b.textContent = t;
}
function inFila(k, si) {
  var x = k && INVII[k]; if (!x || !!x.fila === si) return; x.fila = si;
  document.querySelectorAll('[data-invio]:not([data-invio="ok"])').forEach(function (b) { if (b._era && chiaveInvio(b) === k) veste(b, x); });
}
function accendi(b) {
  b.removeAttribute('data-invio'); b.disabled = b._era.spento;
  if (b._poi) { aggiornaUno(b, b._poi); b._poi = null; }   // i ridisegni arrivati intanto
}
/** b: il bottone o il suo id. testo: cosa scrivere mentre lavora, per le attese lunghe */
function blocca(b, testo) {
  if (typeof b === 'string') b = document.getElementById(b);
  if (b && b === tocco) { tocco = null; if (!vibrato) vibraTocco(); }
  var k = b && chiaveInvio(b); if (!b || INVII[k]) return function () {};
  INVII[k] = { testo: testo }; spegni(b, INVII[k]);
  var fine = function (ok) {
    if (!INVII[k]) return; delete INVII[k];
    var tutti = Array.prototype.filter.call(document.querySelectorAll('[data-invio]'), function (x) { return x !== b && chiaveInvio(x) === k; }).concat(b);
    tutti.forEach(function (x) { x.removeAttribute('aria-busy'); if (x._era.html != null) x.innerHTML = x._era.html; if (ok) x.setAttribute('data-invio', 'ok'); else accendi(x); });
    if (!ok) return;   // l'errore lo dice toast(), che fa anche vibrare
    clearTimeout(tVibra); tVibra = setTimeout(function () { vibra(forza()[2]); }, 40);   // se subito dopo arriva un errore vince quello
    var giri = 0;
    setTimeout(function fine() { if (S.inCorso && giri++ < 50) setTimeout(fine, 200); else tutti.forEach(accendi); }, 900);   // e finché non sono arrivati i dati nuovi: sotto c'è ancora la lista vecchia
  };
  fine.k = k; return fine;
}
/** dopo un ridisegno: i bottoni appena nati di una scrittura ancora in corso */
function riblocca() {
  scatta();
  var attende = {}; codaLeggi().forEach(function (x) { if (x.k && !x.errore && !VIVE[x.id]) attende[x.k] = 1; });   // bottoni in attesa della rete, anche dopo aver riaperto l'app
  Object.keys(INVII).forEach(function (k) { if (INVII[k].orfano && !attende[k]) { delete INVII[k]; document.querySelectorAll('[data-invio]').forEach(function (b) { if (b._era && chiaveInvio(b) === k) { b.removeAttribute('aria-busy'); if (b._era.html != null) b.innerHTML = b._era.html; accendi(b); } }); } });
  Object.keys(attende).forEach(function (k) { if (!INVII[k]) INVII[k] = { fila: true, orfano: true }; });
  Object.keys(ERR).forEach(function (id) { segnaErrore(id); });
  if (Object.keys(INVII).length) document.querySelectorAll('#vista button:not([data-invio]), #foglio button:not([data-invio])').forEach(function (b) { var x = INVII[chiaveInvio(b)]; if (x) spegni(b, x); });
}
// ---------- errori nei campi ----------
/* sbagliato(id, frase, giusto): il campo trema, si borda di rosso e la frase va sotto; sparisce appena giusto() dice sì. Resta anche se la schermata si ridisegna. */
var ERR = {};
function sbagliato(id, msg, giusto, fermoLi) {
  var el = document.getElementById(id); if (!el) { toast(msg, true); return; }
  ERR[id] = { msg: msg, giusto: giusto }; segnaErrore(id); vibra(VIBRA.errore);
  el.classList.remove('trema'); void el.offsetWidth; el.classList.add('trema');
  if (fermoLi) return;
  (el.matches('input, textarea, select') ? el : el.querySelector('button') || el).focus({ preventScroll: true });
  el.scrollIntoView({ block: 'center', behavior: fermo() ? 'auto' : 'smooth' });
}
function pieno(el) { return !!el.value.trim(); }
function segnaErrore(id) {
  var el = document.getElementById(id), x = ERR[id], f = document.getElementById('err-' + id);
  if (!el || x.giusto(el)) {
    delete ERR[id]; if (f) f.remove();
    if (el) { el.removeAttribute('aria-invalid'); el.removeAttribute('aria-describedby'); }
    return;
  }
  el.setAttribute('aria-invalid', 'true'); el.setAttribute('aria-describedby', 'err-' + id);
  if (!f) {
    f = document.createElement('p'); f.id = 'err-' + id; f.className = 'msg-err'; f.setAttribute('role', 'alert');
    var riga = el.parentNode; (getComputedStyle(riga).display === 'flex' ? riga : el).insertAdjacentElement('afterend', f);   // campo con un bottone accanto: la frase va sotto a tutti e due
  }
  f.textContent = x.msg;
}
document.addEventListener('input', function () { Object.keys(ERR).forEach(segnaErrore); });   // tutti: alcuni dipendono da un altro campo
document.addEventListener('focusout', function (e) {   // campi controllati mentre si scrive (preventivo): la frase arriva solo uscendo
  var el = e.target, msg = el.getAttribute && el.getAttribute('data-err'), v = el.value;
  if (msg && el.getAttribute('aria-invalid') === 'true') setTimeout(function () { if (el.isConnected && el.value === v) sbagliato(el.id, msg, function (c) { return !c.hasAttribute('data-err'); }, true); }, 200);   // dopo il tocco che ha fatto uscire: niente si sposta sotto il dito
});
/** blocca il bottone per tutta la durata di una scrittura in più passaggi */
function finche(b, testo, fa) {
  var fine = blocca(b, testo);
  return conBottone(fine.k, fa).then(function (x) { fine(!(x && x.ok === false)); return x; }, function (e) { fine(false); throw e; });
}
function conBottone(k, fa) { var era = bottoneOra; bottoneOra = k || ''; try { return fa(); } finally { bottoneOra = era; } }
// ---------- scorri per confermare, tieni premuto per cancellare ----------
/* Solo col dito. Il bottone tiene il suo onclick: qui si decide quando il clic vale. Mouse, tastiera e lettore dello schermo: scorri = clic normale,
 * tieni premuto = «Tocca di nuovo» (data-tieni è la stessa chiave di S.armato, così le funzioni non cambiano). Tutti e due partono quando si alza il dito.
 * Vanno solo dove dice la tabella in .claude/rules/app.md. */
var TIENI_MS = 900;
function colDito() { return !window.matchMedia('(hover: hover) and (pointer: fine)').matches; }
function scorri(id, testo, testoDito, fn, spento) {
  return '<button class="btn largo scorri" id="' + id + '" aria-label="' + testo + '"' + (spento ? ' disabled' : '') + ' onclick="' + fn + '"><span class="sc-pieno"></span><span class="sc-testo">' + (colDito() ? testoDito : testo) + '</span><span class="sc-cursore">' + ICO.chev + '</span></button>';
}
/** un clic su questi bottoni vale se il gesto è finito, o se non arriva da un dito */
function confermato(b, ev) {
  if (!b.matches('.scorri, [data-tieni]') || b._ok) return true;
  if (!b._dito || !/touch|pen/.test(ev.pointerType) && performance.now() - b._dito > 700) return true;   // il clic del dito non vale mai, anche se arriva tardi: su un telefono lento due tocchi brevi cancellavano (fino alla 2027-01-03.7)
  b._dito = 0;
  if (b.dataset.tieni) toast('Tieni premuto finché si riempie'); else { b.classList.remove('invito'); void b.offsetWidth; b.classList.add('invito'); }   // il cursore fa vedere dove andare
  return false;
}
(function () {
  var b = null, x0, largo, t, fatto;
  function molla() {
    if (!b) return; clearTimeout(t);
    b._dito = performance.now(); b.removeAttribute('data-presa'); b.classList.remove('preso', 'pieno'); b.style.removeProperty('--x');
    if (b._poi) { aggiornaUno(b, b._poi); b._poi = null; }
    b = null;
  }
  document.addEventListener('pointerdown', function (e) {
    var q = e.target.closest && e.target.closest('.scorri, [data-tieni]');
    if (b) { molla(); return; }   // un secondo dito annulla
    if (!q || q.disabled || e.pointerType === 'mouse' || !colDito()) return;
    q._dito = Infinity; fatto = false; x0 = e.clientX;
    if (!q.dataset.tieni) {
      var c = q.querySelector('.sc-cursore').getBoundingClientRect(); largo = q.offsetWidth - c.width - 12;
      if (x0 > c.right + 16) { q._dito = performance.now() + 5000; return; }   // si parte dal cursore: altrove è solo un tocco
    }
    b = q; b.setAttribute('data-presa', ''); b.classList.add('preso'); b.classList.remove('invito');
    if (b.dataset.tieni) t = setTimeout(function () { fatto = true; b.classList.add('pieno'); vibraTocco(); }, TIENI_MS);
    try { b.setPointerCapture(e.pointerId); } catch (x) {}
  });
  document.addEventListener('pointermove', function (e) {
    if (!b) return;
    var r = b.getBoundingClientRect();
    if (e.clientY < r.top - 48 || e.clientY > r.bottom + 48 || b.dataset.tieni && (e.clientX < r.left - 16 || e.clientX > r.right + 16)) { molla(); return; }   // il dito è uscito: ci ha ripensato
    if (b.dataset.tieni) return;
    var dx = Math.max(0, Math.min(largo, e.clientX - x0)), ora = dx > largo * .95; b.style.setProperty('--x', dx + 'px');
    if (ora !== fatto) { fatto = ora; b.classList.toggle('pieno', ora); if (ora) vibraTocco(); }
  });
  document.addEventListener('pointerup', function () {
    if (!b) return;
    var q = b, prima = q.textContent, si = fatto; molla();
    if (!si || !q.isConnected || q.disabled || q.textContent !== prima) return;   // intanto è cambiato quello che si stava confermando
    if (q.dataset.tieni) S.armato = q.dataset.tieni;
    q._ok = true; q.click(); q._ok = false; q._dito = performance.now();   // il clic del browser che segue non conta
  });
  document.addEventListener('pointercancel', molla);
  document.addEventListener('contextmenu', function (e) { if (colDito() && e.target.closest && e.target.closest('.scorri, [data-tieni]')) e.preventDefault(); });
})();
function inPiede() { return !!document.querySelector('#foglio .f-piede [data-invio]'); }   // una conferma dei pezzi è in corso

// ======================= NAVIGAZIONE =======================
var TAB = ['oggi', 'vendite', 'magazzino', 'annunci', 'numeri'];
function leggiHash() {
  var h = (location.hash || '#oggi').slice(1).split('/');
  return { vista: h[0] || 'oggi', sotto: h.slice(1).join('/') };
}
/** Indietro di Android: chiude il foglio, poi torna alla schermata prima, poi a Oggi */
function vai(dove, sotto) {
  var h = '#' + dove + (sotto ? '/' + sotto : '');
  if (tTorna) { poi = h; return; }   // sta tornando indietro: ci va appena arriva, vale l'ultimo tocco
  if (h === location.hash) { window.scrollTo(0, 0); return; }
  var da = leggiHash(), st = history.state || {}, liv = st.v || 0, trA = TAB.indexOf(dove) >= 0 && TAB.indexOf(da.vista) >= 0 && da.vista !== 'oggi';
  if (dove === 'oggi' && liv) { poi = h; torna(liv); return; }
  if (trA && !da.sotto && sotto && dove === da.vista && !CON_SCHEDE.test(dove)) history.pushState({ v: liv + 1, dentro: 1 }, '', h);   // da Magazzino a una sua pagina: Indietro torna a Magazzino
  else if (trA && st.dentro && !st.foglio) { poi = h; torna(); return; }   // prima si esce, così Indietro porta a Oggi come dalle altre sezioni
  else if (trA) history.replaceState({ v: liv || 1 }, '', h); else history.pushState({ v: liv + 1 }, '', h);
  instrada();
}
/* history.state.v = quante voci ci sono sopra Oggi. Tornare indietro è asincrono: finché non arriva popstate un altro vai() aspetta in «poi» */
var tTorna = null, poi = null, CON_SCHEDE = /^(vendite|annunci|numeri)$/;
history.scrollRestoration = 'manual';   // il punto in cui si era lo rimette instrada()
function torna(n) {
  if (tTorna) return;
  tTorna = setTimeout(function () { var h = poi; tTorna = poi = null; if (h) { history.replaceState(history.state, '', h); instrada(); } }, 700);   // non c'era niente dietro
  history.go(-(n || 1));
}
function instrada() {
  var h = leggiHash();
  if (h.vista === 'oggi' && h.sotto === 'registra') {   // scorciatoia "Registra" dell'icona
    history.replaceState(history.state, '', '#oggi'); h.sotto = '';
    setTimeout(function () { if (CFG.base) apriRegistra(); }, 0);
  }
  if (h.vista === 'oggi' && h.sotto === 'condiviso') {   // D2: aperta da Condividi di un'altra app
    history.replaceState(history.state, '', '#oggi'); h.sotto = '';
    setTimeout(leggiCondiviso, 0);
  }
  var ven = h.vista === 'vendite' && h.sotto.match(/^spedire\/([\w-]+)(?:\/([\w-]+))?$/);   // da una notifica: quella vendita (dalla 2026-12-25.11)
  if (ven) { history.replaceState(history.state, '', '#vendite/spedire'); h.sotto = 'spedire'; setTimeout(function () { apriVendita(ven[1], ven[2]); }, 0); }
  if (S.vista !== h.vista || S.sotto !== h.sotto) S.armato = S.fotoDopo = null;   // fotoDopo: la riga «Registrato: …» vale solo finché si resta lì
  var qui = h.vista + '/' + h.sotto, cambia = S.schermata && S.schermata !== qui && !(S.vista === h.vista && CON_SCHEDE.test(h.vista));
  if (cambia) S.punti[S.schermata] = window.scrollY;
  if (cambia && !S.torna) { S.riga = S.vaiRiga = S.rigaNuova || null; S.rigaNuova = null; }   // riga evidenziata: apriMovimento()
  S.vista = h.vista; S.sotto = h.sotto; scordaErrori();
  disegna();
  if (cambia) window.scrollTo(0, S.torna && S.punti[qui] || 0);   // tornando si ritrova il punto in cui si era
}
/* Da un pezzo al Magazzino, o una finestra sopra un'altra (dalla 2027-01-03.9): dov'eri (punto, ricerca, finestra aperta così com'è) resta in DIETRO, col numero scritto
 * nella voce della cronologia che si lascia; «Indietro» ci torna e lo rimette. Dopo una ricarica della pagina non c'è più: si torna solo alla schermata */
var DIETRO = {}, nDietro = 0, DI_FINESTRA = ['foglio', 'prop', 'postaPezzi', 'regAnt', 'registra', 'reg', 'rigaConti', 'vebAperta', 'cg'], DI_MAG = ['cerca', 'filtroMag', 'cercaRis', 'apertoPezzo', 'magQ', 'magMax', 'riga'];
function prendiS(l) { var x = {}; l.forEach(function (c) { x[c] = S[c]; }); return x; }
function metteDaParte() {
  var f = document.getElementById('foglio'), c = f.querySelector('.f-corpo'), x = { y: window.scrollY, mag: prendiS(DI_MAG) };
  if (fogloAperto()) { x.finestra = prendiS(DI_FINESTRA); x.su = [f.scrollTop, c ? c.scrollTop : 0]; x.fuoco = document.activeElement; x.nodi = Array.prototype.slice.call(f.childNodes); f.replaceChildren(); chiudiFoglio(true); }
  DIETRO[++nDietro] = x; history.replaceState(Object.assign({}, history.state, { dietro: nDietro }), '');
}
function riprendi(x) {
  Object.assign(S, x.mag); S.torna = true; instrada(); S.torna = false; window.scrollTo(0, x.y);
  if (!x.nodi) return;
  var f = document.getElementById('foglio'), c; f.replaceChildren.apply(f, x.nodi); Object.assign(S, x.finestra);
  document.getElementById('velo').className = 'velo aperto'; f.className = 'foglio aperto'; document.body.style.overflow = 'hidden'; riblocca();
  f.scrollTop = x.su[0]; if ((c = f.querySelector('.f-corpo'))) c.scrollTop = x.su[1]; if (x.fuoco && x.fuoco.isConnected) x.fuoco.focus({ preventScroll: true });
  if (S.prop && tRic) ricalcola();   // era a metà del conto
}
/** il Magazzino con la ricerca su un pezzo (nome e serie) o su tutta la serie: la stessa S.cerca di quando si scrive */
function alMagazzino(scheda, serie, nome) {
  if (tTorna) return;
  metteDaParte();
  S.cerca = (nome ? nome + ' ' : '') + serieIntera(scheda, serie); S.filtroMag = 'tutti'; S.cercaRis = null; S.apertoPezzo = 0;
  history.pushState({ v: (history.state.v || 0) + 1 }, '', '#magazzino'); instrada(); window.scrollTo(0, 0);
}
window.addEventListener('popstate', function () {
  var p = poi; clearTimeout(tTorna); tTorna = poi = null;
  var era = fogloAperto(), h = leggiHash(), nd = (history.state || {}).dietro, d = DIETRO[nd]; if (era) chiudiFoglio(true);
  if (p && p !== location.hash) { p = p.slice(1).split('/'); vai(p[0], p.slice(1).join('/')); return; }
  if (d) { delete DIETRO[nd]; riprendi(d); return; }
  if (era && h.vista === S.vista && h.sotto === S.sotto) return;   // indirizzo diverso: è il tocco su una notifica
  S.torna = true; instrada(); S.torna = false;
});
document.addEventListener('click', function (ev) {
  var a = ev.target.closest && ev.target.closest('a[href^="#"]');
  if (!a) return;
  ev.preventDefault();
  var p = a.getAttribute('href').slice(1).split('/');
  if (a.parentNode.id === 'tabbar' && p[0] === S.vista) {   // secondo tocco sulla voce aperta: la ricerca in Magazzino, in cima altrove (già in cima: la prima pagina della sezione)
    if (S.vista === 'magazzino') { vaiACerca(); return; }
    if (window.scrollY > 0) { window.scrollTo({ top: 0, behavior: fermo() ? 'auto' : 'smooth' }); return; }
  }
  vai(p[0], p.slice(1).join('/'));
});

/** cosa c'è da fare in ogni scheda di Vendite: il numero sulla barra in basso è la loro somma, sempre */
function daFareVendite() {
  var o = S.dati.oggi, co = S.dati.contaOggi;
  return { spedire: quantiPacchi(S.dati.daSpedire, co) + nAnnullati(co), pacchi: nPacchi(co), conferma: o ? o.daConfermare || 0 : 0, posta: co ? co.posta || 0 : 0, feedback: co ? co.feedback || 0 : 0 };
}
/** annunci programmati con la foto provvisoria: la lista se è già qui, se no il numero di Oggi */
function fotoDaCambiare() { var p = S.dati.programmati, o = S.dati.oggi; return p && p.lista ? p.lista.filter(function (x) { return x.provvisoria; }).length : o && o.fotoProvvisoria || 0; }
function badge() {
  var v = daFareVendite(), n = Object.keys(v).reduce(function (s, k) { return s + v[k]; }, 0);
  var b = document.getElementById('bVendite'); b.textContent = n > 99 ? '99+' : n; b.className = 'badge' + (n ? ' su' : '');
  var f = fotoDaCambiare(), ba = document.getElementById('bAnnunci');
  ba.textContent = f; ba.className = 'badge spia' + (f ? ' su' : '');
  var nn = S.notif.lista.length, bn = document.getElementById('bNotifiche');
  if (bn) { bn.textContent = nn > 99 ? '99+' : nn; bn.className = 'badge' + (nn ? ' su' : ''); }
  try { if (navigator.setAppBadge) { if (nn) navigator.setAppBadge(nn); else navigator.clearAppBadge(); } } catch (e) {}
}

function disegna() {
  var v = document.getElementById('vista');
  if (!CFG.base) {
    document.body.className = 'senza-barra non-collegato';
    if (v.className !== 'v-benvenuto') { v.className = 'v-benvenuto'; v.innerHTML = vBenvenuto(); S.schermata = ''; }   // è fissa: il link già incollato resta
    return;
  }
  var viste = { oggi: vOggi, vendite: vVendite, magazzino: vMagazzino, annunci: vAnnunci, numeri: vNumeri, sistema: vSistema, impostazioni: vImpostazioni, preventivo: vPreventivo };
  var f = viste[S.vista] || vOggi;
  v.className = 'v-' + (viste[S.vista] ? S.vista : 'oggi');   // su PC il CSS usa la vista (es. Oggi su due colonne)
  document.body.className = TAB.indexOf(S.vista) >= 0 ? '' : 'senza-barra';
  Array.prototype.forEach.call(document.querySelectorAll('.tabbar a'), function (a) { a.className = a.getAttribute('data-tab') === S.vista ? 'on' : ''; });
  var foc = document.activeElement && document.activeElement.id, pos = foc && document.activeElement.selectionStart;
  var qui = S.vista + '/' + (S.sotto || ''), html = f();
  var sc = v.querySelector('.schede'), x0 = sc && (S.schermata || '').split('/')[0] === S.vista ? sc.scrollLeft : 0, prima = sc && sc.querySelector('.on');
  var da, era = prima && { i: Array.prototype.indexOf.call(sc.children, prima), x: prima.offsetLeft, l: prima.offsetWidth, vista: S.schermata.split('/')[0] };
  if (S.schermata === qui) aggiornaVista(v, html); else { da = S.schermata; S.schermata = qui; v.innerHTML = html; passaggio(v, da, qui); if (x0) v.querySelector('.schede').scrollLeft = x0; }
  if ((sc = v.querySelector('.schede .on')) && sc !== prima) schedaInVista(sc);
  if (sc && era && era.vista === S.vista) cambiaScheda(sc, era);
  if (da !== undefined) S.entra = null;   // cambiata schermata
  pacchiMossi(); riblocca(); glory('disegno', da !== undefined); if (S.vista !== 'oggi' || S.dati.oggi) gloryCarica();
  if (/^(vendite|preventivo)$/.test(S.vista)) prevSalva();
  if (foc && document.activeElement.id !== foc && document.getElementById(foc) && /^(q|qGr|testoPrev|prevCliente|pm-.+|qConti|gr-.+)$/.test(foc)) { var el = document.getElementById(foc); el.focus(); try { el.setSelectionRange(pos, pos); } catch (e) {} }
}
/* Movimenti (dalla 2026-12-26.6, docs/audit/design-nuovo/movimenti/MOVIMENTI.md): partono solo quando cambia la schermata, mai da un ridisegno */
var CURVA = 'cubic-bezier(.2, .8, .3, 1)';
/** el entra di 34 px: verso 1 da destra, -1 da sinistra */
function entra(el, verso, ms) { if (!fermo()) el.animate([{ opacity: 0, transform: 'translateX(' + 34 * verso + 'px)' }, { opacity: 1, transform: 'none' }], { duration: ms, easing: CURVA }); }
/** tra le voci della barra conta il loro ordine; dentro e fuori: da destra entrando, da sinistra tornando */
function passaggio(v, da, a) {
  if (!da || fermo()) return;
  da = da.split('/'); a = a.split('/'); if (da[0] === a[0] && CON_SCHEDE.test(a[0])) return;   // tra le schede si muove solo il corpo: cambiaScheda()
  var d = TAB.indexOf(a[0]) - TAB.indexOf(da[0]), barra = da[0] !== a[0] && TAB.indexOf(da[0]) >= 0 && TAB.indexOf(a[0]) >= 0;
  if (v.querySelector('.barra-roma')) { v.animate([{ opacity: 0 }, { opacity: 1 }], 220); return; }   // spostando la schermata si sposterebbe anche la barra fissa
  entra(v, barra ? d > 0 ? 1 : -1 : S.torna || !a[1] && da[0] === a[0] ? -1 : 1, 220);
}
/** la linea ambra (il ::before) scivola dalla scheda di prima (era) a quella nuova e il contenuto entra dallo stesso verso */
function cambiaScheda(on, era) {
  var d = Array.prototype.indexOf.call(on.parentNode.children, on) - era.i, t = { duration: 260, easing: CURVA };
  if (!d || fermo()) return;
  on.animate([{ transform: 'translateX(' + (era.x - on.offsetLeft) + 'px) scaleX(' + era.l / on.offsetWidth + ')' }, { transform: 'none' }], Object.assign({ pseudoElement: '::before' }, t));
  var c = document.getElementById('corpo'); if (c) entra(c, d > 0 ? 1 : -1, 260);   // la Griglia del PC non ce l'ha: è una tabella con la testa fissa
}
function fermo() { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; }
/** la scheda aperta scorre in vista, con un pezzo di quella accanto */
function schedaInVista(on) {
  var s = on.parentNode, a = on.offsetLeft - 60, z = on.offsetLeft + on.offsetWidth + 60 - s.clientWidth, x = s.scrollLeft > a ? a : s.scrollLeft < z ? z : null;
  if (x !== null) s.scrollTo({ left: x, behavior: fermo() ? 'auto' : 'smooth' });
}
function testa(titolo, extra, conIndietro) {
  return '<header class="testa">' +
    (conIndietro ? '<div class="indietro"><button class="icona" onclick="torna()" aria-label="Indietro">' + ICO.sx + '</button><h1>' + titolo + '</h1></div>' : '<h1>' + titolo + '</h1>') +
    (extra || '') + '</header>';
}

// ======================= PRIMO AVVIO =======================
function vBenvenuto() {
  return '<div class="benvenuto"><header class="testa"><div class="riga-su"><span class="logo"><span>G</span><i></i></span></div>' +
    '<h1 style="font-size:44px">Glory<br>Headquarters</h1></header><div class="dentro">' +
    '<p>Per collegare l\'app al Listone serve il link dell\'App telefono:</p>' +
    '<ol><li>Sul computer apri il Listone.</li><li>Menu <b>App telefono → Mostra il link dell\'app</b>.</li><li>Copialo e incollalo qui (o mandalo a te stesso per email e copialo dal telefono).</li></ol>' +
    '<label class="lab" for="link">Link dell\'App telefono</label><textarea class="campo" id="link" rows="3" placeholder="https://script.google.com/macros/s/…/exec?p=app&k=…"></textarea>' +
    '<p class="aiuto">Il link resta solo su questo telefono. Chi lo ha può scalare il magazzino: se perdi il telefono cambia la chiave dal Listone.</p>' +
    '<button class="btn largo" style="margin-top:16px" onclick="collega()">Collega</button></div></div>';
}
/** legge il link (incollato o da #collega=) e chiede conferma: qui non cambia niente e non parte nessuna chiamata */
function collega(testoLink) {
  var t = String(testoLink || (document.getElementById('link') || {}).value || '').trim();
  var m = t.match(/^(https:\/\/script\.google\.com\/(?:a\/[^\/\s]+\/)?macros\/s\/[\w-]+\/exec)\?(?:[^\s#]*&)?k=([^&\s#]+)/), k = '';
  try { k = m ? decodeURIComponent(m[2]) : ''; } catch (e) {}
  if (!k) {
    var no = 'Link rifiutato: quello dell\'App telefono inizia con https://script.google.com e contiene /exec e k=';
    if (testoLink) toast(no, true); else sbagliato('link', no, function (el) { return el.value.trim() !== t; });
    return;
  }
  S.linkNuovo = { base: m[1], k: k };
  var ind = function (nome, u) { return '<div class="imp"><span class="corpo"><span class="t1">' + nome + '</span><span class="t2">' + esc(u) + '</span></span></div>'; };
  apriFoglio('<p style="margin-top:0">' + (!CFG.base ? 'Vuoi collegare l\'app a questo indirizzo?' : CFG.base === m[1] ? 'È lo stesso indirizzo di adesso: si rinnova solo il collegamento.' : '<b>L\'indirizzo è diverso da quello di adesso.</b> Se confermi, l\'app userà quello nuovo.') +
    ' Conferma solo se il link l\'hai preso tu dal Listone (menu App telefono).</p>' +
    ind('Indirizzo nuovo', m[1]) + ind('Indirizzo attuale', CFG.base || 'Nessuno') +
    '<button class="btn largo" style="margin-top:16px" onclick="collegaSi()">' + (CFG.base ? 'Sostituisci il collegamento' : 'Collega') + '</button>' +
    '<button class="btn2 largo-n" style="margin-top:10px" onclick="indietro()">Annulla</button>', CFG.base ? 'Cambiare collegamento?' : 'Collegare l\'app?');
}
/** il bottone di conferma: l'unico punto che cambia il collegamento al Listone */
function collegaSi() {
  var vecchioCfg = CFG; S.provaLink = true;
  chiudiFoglio();
  CFG = { base: S.linkNuovo.base, k: S.linkNuovo.k, tema: vecchioCfg.tema, segui: vecchioCfg.segui };
  api('ping').then(function () {
    salvaCfg(); S.dati = {}; S.quando = {}; scordaErrori();
    Object.keys(localStorage).forEach(function (k) { if (/^gd:/.test(k)) localStorage.removeItem(k); });
    S.provaLink = false; toast('Collegata al Listone'); setTimeout(fotoPrepara, 3000);
    return collegaConta();
  }).then(function () { history.replaceState({}, '', '#oggi'); instrada(); }).catch(function (e) { S.provaLink = false; CFG = vecchioCfg; salvaCfg(); errore(e); });
}
/** link e chiave della Contabilità: li dà il Listone (dalle Analitiche collegate nell'App telefono) */
function collegaConta(urlAnalitiche) {
  return api('contabilita', urlAnalitiche ? { url: urlAnalitiche } : null).then(function (c) {
    if (c.url) { CFG.conta = { url: c.url, k: c.k }; salvaCfg(); }
    else { CFG.conta = null; salvaCfg(); }
    return c;
  });
}

// ======================= OGGI =======================
function saluto() { var h = parti(new Date()).ora.slice(0, 2) * 1; return h < 13 ? 'Buongiorno' : h < 18 ? 'Buon pomeriggio' : 'Buonasera'; }
/* Dalla 2026-12-26.7 sul telefono Oggi ha la testata bassa e i pacchi da spedire subito sotto; sul PC resta la disposizione di prima (due colonne) */
function vOggi() {
  caricaNotifiche(); var tel = !suPC(), RIGA = tel ? rigaOggi : riga;
  var o = dato('oggi', function () { return api('oggi'); });
  var sp = dato('daSpedire', function () { return api('daSpedire'); });
  var co = CFG.conta ? dato('contaOggi', function () { return conta('oggi'); }) : null;
  var pk = tel ? leggiPacchi() : null;
  var si = o && o.sistema, male = si && (si.errore || si.critici || si.minuti > 180);
  var sis = !si ? 'Controllo il sistema…' : si.errore ? si.errore : si.minuti > 180 ? 'Il Cervello non controlla da ' + Math.round(si.minuti / 60) + ' ore' :
    si.critici ? plur(si.critici, 'problema da sistemare', 'problemi da sistemare') : si.avvisi ? 'Il sistema gira, ' + plur(si.avvisi, 'avviso', 'avvisi') : 'Il sistema non segnala problemi';
  var stato = '<a class="stato-sis' + (male ? ' male' : '') + '" href="#sistema">' + (male ? ICO.att : ICO.ok) + esc(sis) + '</a>', nSis = si && !si.errore ? (si.critici || 0) + (si.avvisi || 0) : 0, ora = parti(new Date());
  var h = '<header class="testa"><div class="riga-su">' + (tel ? '<h1 class="saluto">Oggi</h1><span class="data">' + GIORNI[ora.dow] + ' ' + ora.g + ' ' + MESI[ora.m - 1] + '</span>' : '<span class="logo"><span>G</span><i></i></span>' + stato) +
    '<button class="icona dx campana" type="button" onclick="apriNotifiche()" aria-label="Notifiche">' + ICO.camp + '<span class="badge' + (S.notif.lista.length ? ' su' : '') + '" id="bNotifiche">' + (S.notif.lista.length > 99 ? '99+' : S.notif.lista.length || '') + '</span></button>' +
    '<a class="icona campana" href="#impostazioni" aria-label="Impostazioni' + (tel && nSis ? ', ' + plur(nSis, 'avviso', 'avvisi') + ' di Sistema' : '') + '">' + ICO.imp + (tel && nSis ? '<span class="badge su">' + nSis + '</span>' : '') + '</a></div>' +
    (tel ? male ? stato : '' : '<h1 class="saluto">' + saluto() + ', ' + NOME + '</h1>');
  if (tel) {} else if (co) {
    h += '<div class="incassi"><div><div class="grande">' + euroTondo((co.incassi || 0) + (co.rimborsi || 0)) + '</div><div class="di">incassati a ' + esc(String(co.meseNome).toLowerCase()) + (co.finoAl ? ', fino al ' + Number(co.finoAl.split('/')[0]) : '') + '</div></div>' +
      '<div class="lato">' + plur(co.vendite, 'vendita', 'vendite') + '<br>' + euroTondo(co.netto != null ? co.netto : co.nettoVendite) + ' di netto</div></div>';   // dalla 2026-12-23.3: NETTO del Registro (prima vendite − commissioni, senza acquisti)
  } else if (!CFG.conta) h += '<div class="sotto">Incassi del mese: collega la Contabilità da Impostazioni</div>';
  h += '</header>';
  if (!o) return h + codaBox() + erroreBox('oggi', 'Leggo il Listone…') + (tel ? daSpedireOggi(sp, co, pk) : '');
  var rotto = ['oggi', 'daSpedire', 'contaOggi'].concat(tel ? 'pacchi' : []).filter(erroreDi)[0];   // uno solo: «Riprova» li richiede tutti
  h += codaBox() + avvisoPorte() + (rotto ? S.dati[rotto] ? vecchio(rotto) : erroreBox(rotto) : '');
  S.contati = !!sp && (!!co || !CFG.conta);   // finché manca una parte i conteggi sono a metà: non devono scattare
  var righe = '', nAn = nAnnullati(co);
  if (nAn && !pk) { var an = co.pacchi.annullati.primo; righe += RIGA('#vendite/spedire', nAn, 'rosso', nAn > 1 ? 'Vendite annullate' : an.dopo ? 'Annullata dopo la spedizione' : 'Annullata, non spedire', lotto(an).titolo.slice(0, 40) + ' (' + an.conto + ')', true, 'annullate'); }
  var altro = co && co.pacchi && co.pacchi.n ? pacchettoTempi(co.pacchi.primo) : null, nPac = quantiPacchi(sp, co);
  if (nPac && !tel) {
    var p = sp && sp.lista.length ? sp.lista[0] : null;
    if (altro && (!p || prima(altro, p))) p = { articoli: [{ titolo: altro.titolo }], urgente: altro.urgente, inRitardo: altro.inRitardo, entroTesto: altro.entroTesto };
    var urg = p.urgente || p.inRitardo;
    righe += riga('#vendite/spedire', nPac, urg ? 'rosso' : 'ambra', 'Pacchi da spedire',
      (p.articoli[0] ? p.articoli[0].titolo.slice(0, 40) : 'Il primo') + (p.inRitardo ? ': in ritardo' : p.entroTesto ? ' va spedito entro ' + p.entroTesto : ''), urg);
  }
  var vg = co && co.viaggio;
  if (vg && vg.ritiri) { var gr = vg.primo.entro ? giornoDiff(new Date(vg.primo.entro)) : null, vicino = gr !== null && gr <= 2;
    righe += RIGA('#vendite/pacchi', vg.ritiri, vicino ? 'rosso' : 'ambra', vg.ritiri > 1 ? 'Pacchi da ritirare' : 'Pacco da ritirare', lotto(vg.primo).titolo.slice(0, 40) + ' (' + vg.primo.corriere + ')' + (vg.primo.entro ? ', entro ' + (vg.primo.stima ? 'circa ' : '') + quandoGiorno(vg.primo.entro) : ''), vicino); }
  if (o.daConfermare) {
    var mk = {}; o.registro.forEach(function (x) { var k = x.tipo === 'arrivo' ? 'acquisti' : (x.marketplace || 'altro'); mk[k] = (mk[k] || 0) + 1; });
    righe += RIGA('#vendite/conferma', o.daConfermare, 'ambra', tel && o.daConfermare === 1 ? 'Vendita o acquisto da confermare' : 'Vendite e acquisti da confermare',
      Object.keys(mk).map(function (k) { return k === 'acquisti' ? plur(mk[k], 'acquisto', 'acquisti') : mk[k] + ' da ' + k; }).join(', '));
  }
  if (o.fotoProvvisoria) {
    var pp = o.primaProvvisoria;
    righe += RIGA('#annunci', o.fotoProvvisoria, 'ambra', o.fotoProvvisoria === 1 ? 'Foto provvisoria da cambiare' : 'Foto provvisorie da cambiare',
      pp ? 'L\'annuncio ' + pp.titolo.split(' ').slice(0, 3).join(' ') + ' esce ' + quandoGiorno(pp.inizio) + ' alle ' + parti(new Date(pp.inizio)).ora : '');
  }
  if (co && co.posta) righe += RIGA('#vendite/posta', co.posta, 'ambra', tel && co.posta === 1 ? 'Proposta dalle email' : 'Proposte dalle email', 'Vendite e acquisti da confermare o da guardare');
  if (co && co.feedback) righe += RIGA('#vendite/feedback', co.feedback, '', 'Feedback da ricambiare', 'Li lasci con un tocco ciascuno');
  if (o.erroreRegistro) righe += '<div class="errore-box">Registro: ' + esc(o.erroreRegistro) + '</div>';
  if (tel) return h + daSpedireOggi(sp, co, pk) + '<div class="altro-oggi">' + righe + '</div>' + soldiOggi(co) + (o.eventi && o.eventi.length ? '<section><h2 class="blocco-t">Ultimi movimenti</h2>' + o.eventi.map(movimentoOggi).join('') + '</section>' : '') + (male ? '' : stato);
  var nFare = (righe.match(/class="voce"/g) || []).length;
  h += blocco('Da fare adesso', nFare ? '<span class="conta"' + (S.contati ? ' data-cifre="fare"' : '') + '>' + nFare + '</span>' : '', '',
    righe || '<div class="tutto-ok">Niente che aspetti te. ' + (sp && !nPac ? 'Nessun pacco da spedire.' : '') + '</div>');
  if (o.eventi && o.eventi.length) {
    h += blocco('Successo da poco', '', 'calmo', o.eventi.map(movimentoOggi).join(''));
  }
  return h;
}
/** Oggi sul telefono: un pacco aperto, all'inizio il più urgente; gli altri sono righe che si aprono con un tocco. Gli annullati sempre in cima */
var OGGI_PACCHI = 6;
function daSpedireOggi(sp, co, pk) {
  var tutti = tuttiPacchi(sp, pk, true), l = tutti.length > OGGI_PACCHI + 1 ? tutti.slice(0, OGGI_PACCHI) : tutti, via = function (x) { return S.via[x.id] && S.via[x.id] === S.dati.pacchi; }, n = quantiPacchi(sp, co);
  var vivi = l.filter(function (x) { return !via(x); }), aperto = vivi.filter(function (x) { return x.id === S.pacco; })[0] || vivi[0];
  var corpo = (pk && pk.annullati || []).map(cartaAnnullata).join('') + l.map(function (x) {
    return '<div class="pk"' + (x === l[0] ? ' data-suolo="150-250" data-vicinoruba="1"' : '') + ' data-k="pk-' + esc(x.id) + '">' + (x === aperto || via(x) ? x.html.replace('>Da spedire entro ', '>Entro ') : rigaPacco(x)) + '</div>'; }).join('');
  if (tutti.length > l.length) corpo += '<a class="voce" href="#vendite/spedire"><span class="corpo"><span class="t1">Altri ' + (tutti.length - l.length) + ' pacchi</span></span><span class="chev">' + ICO.chev + '</span></a>';
  if (!vivi.length && sp && (pk || !CFG.conta)) corpo += '<p class="tutto-ok">Hai spedito tutto. Il prossimo ordine compare qui.</p>';
  return '<section class="da-spedire"><div class="tit-riga"><h2 class="blocco-t">Da spedire <span class="conta" data-ruba="1"' + (S.contati ? ' data-cifre="#vendite/spedire"' : '') + '>' + (n || '') + '</span></h2><button class="btn-testo" type="button" onclick="vai(\'vendite\',\'spedire\')">Vedi tutti</button></div>' + corpo +
    (sp || erroreDi('daSpedire') ? '' : '<div class="nota">Chiedo gli ordini a eBay…</div>') + (pk || !CFG.conta || erroreDi('pacchi') ? '' : '<div class="nota">Leggo i pacchi delle altre piattaforme…</div>') + '</section>';   // gli errori li dice già vOggi, una volta sola
}
function rigaPacco(x) {
  return '<button class="voce" type="button" aria-expanded="false" onclick="apriPacco(this,\'' + escJs(x.id) + '\')">' + conSito(x.foto, x.sito) + '<span class="corpo"><span class="t1">' + esc(x.nome) + '</span><span class="t2">' + esc(x.sito) + (x.prezzo != null ? ', ' + euro(x.prezzo) : '') + '</span></span>' +
    '<span class="breve ' + x.col + '">' + esc(x.breve) + '</span></button>';
}
/** apre un pacco e chiude l'altro: la foto cresce da dov'era */
function apriPacco(b, id) {
  var c = b.parentNode, m = b.querySelector('.mini'), r = m.getBoundingClientRect(); S.pacco = id; disegna();
  var n = c.querySelector('.card .mini'), a = c.querySelector('.card a, .card button:not(.zoom)'); if (a) a.focus({ preventScroll: true });
  if (!n) return;
  c.scrollIntoView({ block: 'nearest' }); var q = n.getBoundingClientRect(); if (fermo() || !n.querySelector('img')) return;
  n.animate([{ transformOrigin: '0 0', transform: 'translate(' + (r.left - q.left) + 'px,' + (r.top - q.top) + 'px) scale(' + r.width / q.width + ')' }, { transformOrigin: '0 0', transform: 'none' }], { duration: 260, easing: CURVA });
}
/** una riga delle altre cose da fare: gli stessi conti di riga(), col numero dentro la frase */
var ICO_OGGI = { '#vendite/spedire': 'att', '#vendite/pacchi': 'pacco', '#vendite/conferma': 'ok', '#annunci': 'foto', '#vendite/posta': 'posta', '#vendite/feedback': 'stella' };
function rigaOggi(href, n, col, t1, t2, rosso, nome) {
  return '<a class="voce" href="' + href + '"><span class="segno-r' + (col === 'rosso' ? ' rosso' : '') + '">' + ICO[ICO_OGGI[href]] + '</span><span class="corpo"><span class="t1"><span class="num"' + (S.contati ? ' data-cifre="' + (nome || href) + '"' : '') + '>' + n + '</span> ' + esc(t1.charAt(0).toLowerCase() + t1.slice(1)) + '</span>' +
    (t2 ? '<span class="t2' + (rosso ? ' rosso' : '') + '">' + esc(t2) + '</span>' : '') + '</span><span class="chev">' + ICO.chev + '</span></a>';
}
function soldiOggi(co) {
  if (!co) return CFG.conta ? '' : '<div class="nota">Incassi del mese: collega la Contabilità da Impostazioni</div>';
  var v = function (n, t) { return '<div><b>' + n + '</b><span>' + t + '</span></div>'; };
  return '<section class="soldi-oggi">' + v(euroTondo((co.incassi || 0) + (co.rimborsi || 0)), 'incassati a ' + esc(String(co.meseNome).toLowerCase()) + (co.finoAl ? ', fino al ' + Number(co.finoAl.split('/')[0]) : '')) + v(euroTondo(co.netto != null ? co.netto : co.nettoVendite), 'netto') + v(co.vendite, co.vendite === 1 ? 'vendita' : 'vendite') + '</section>';
}
/** Ultimi movimenti, telefono e PC: le miniature dei pezzi con sopra + (entrato) o − (uscito). La riga apre lo Storico su quel movimento; le vendite eBay, che lì non ci sono, Vendite eBay */
function movimentoOggi(e) {
  var s = e.tipo === 'ebay' ? -1 : e.segno === undefined ? (e.tipo === 'arrivo' ? 1 : -1) : e.segno, pz = e.pz || [], vai = e.id || e.ordine;   // 0: portati a Roma, correzioni
  var foto = pz.length ? fotine(pz.map(function (y) { return miniPezzo(y[0], y[1], { carta: y[2] === 'carta', cls: 'm' }); }), { n: e.n, nomi: pz.map(function (y) { return y[1] + (y[2] ? ' (carta)' : ''); }), titolo: e.testo }) : miniEvento(e);
  var h = '<span class="con-segno">' + foto + (s ? '<span class="segno ' + (s > 0 ? 'piu' : 'meno') + '" role="img" aria-label="' + (s > 0 ? 'Entrati' : 'Usciti') + '">' + (s > 0 ? ICO.piu : ICO.meno) + '</span>' : '') + '</span><span class="t">' + esc(e.testo) + '</span><span class="ora">' + oraDi(e.t) + '</span>';
  return vai ? '<button type="button" class="evento" onclick="apriMovimento(\'' + escJs(vai) + '\',' + !e.id + ')">' + h + '</button>' : '<div class="evento">' + h + '</div>';
}
/** apre Storico (o Vendite eBay) su quella riga, evidenziata: ci porta segnaRiga() appena è nella lista */
function apriMovimento(id, ebay) {
  S.rigaNuova = id;
  if (ebay) { S.veb = { q: '', mese: '', solo: false }; vebCambiate(); } else { S.stor = { q: '' }; dimentica('storico'); }
  vai('magazzino', ebay ? 'ebay' : 'storico');
}
function segnaRiga() {
  if (S.vaiRiga) setTimeout(function () { var e = S.vaiRiga && document.querySelector('#vista .trovata[data-riga]'); if (e) { S.vaiRiga = null; e.scrollIntoView({ block: 'center' }); } }, 0);
}
/** la riga da evidenziare: attributi e classe */
function diRiga(id, cls) { var si = S.riga && S.riga === id; return ' data-riga="' + esc(id) + '"' + (cls || si ? ' class="' + [cls, si ? 'trovata' : ''].filter(Boolean).join(' ') + '"' : '') + (si ? ' aria-current="true"' : ''); }
/** sotto-sezione di Oggi: titolo ben visibile + riquadro */
function blocco(titolo, extra, cls, corpo) {
  return '<section class="blocco' + (cls ? ' ' + cls : '') + '"><h2 class="blocco-t">' + esc(titolo) + (extra || '') + '</h2><div class="blocco-c">' + corpo + '</div></section>';
}
/** vendita eBay: foto del personaggio (quella che la Contabilità ha preso da eBay), mai una lettera */
function miniEvento(e) {
  var arch = e.scheda ? fotoArchivio(e.scheda, e.nome) : fotoArchivio('', e.titolo), foto = e.foto || arch;
  return '<span class="mini m pers' + (foto && foto === arch ? ' arch' : '') + '" role="img" aria-label="' + esc(e.nome || 'Personaggio') + '">' + ICO.pers +
    (foto ? '<img src="' + esc(foto) + '"' + (arch && arch !== foto ? ' data-arch="' + esc(arch) + '"' : '') + ' alt="" loading="lazy" referrerpolicy="no-referrer" onerror="fotoKo(this)">' : '') + '</span>';
}
function riga(href, n, col, t1, t2, rosso, nome) {   // nome: per i numeri a scatto, se la pagina è la stessa di un'altra riga
  return '<a class="voce" href="' + href + '"><span class="num ' + col + '"' + (S.contati ? ' data-cifre="' + (nome || href) + '"' : '') + '>' + n + '</span><span class="corpo"><span class="t1">' + esc(t1) + '</span>' +
    (t2 ? '<span class="t2' + (rosso ? ' rosso' : '') + '">' + esc(t2) + '</span>' : '') + '</span><span class="chev">' + ICO.chev + '</span></a>';
}

// ======================= VENDITE =======================
function vVendite() {
  var sotto = S.sotto || 'spedire';
  if (CFG.conta && !S.quando.contaOggi) dato('contaOggi', function () { return conta('oggi'); });   // dopo una scrittura i numeri delle schede si rileggono anche da qui
  if (!S.quando.oggi) dato('oggi', function () { return api('oggi'); });
  var sp = S.dati.daSpedire, co = S.dati.contaOggi, n = daFareVendite(), tot = 0;
  if (sp && (co || !CFG.conta)) CIFRE['#vendite/spedire'] = String(quantiPacchi(sp, co));   // visto qui, in Oggi non scatta più (lì le annullate sono una riga a parte)
  var sc = [['spedire', 'Da spedire', 'da spedire'], ['pacchi', 'Pacchi', 'in Pacchi'], ['conferma', 'Da confermare', 'da confermare'], ['posta', 'Dalle email', 'dalle email'], ['preventivi', 'Preventivi'], ['feedback', 'Feedback', 'feedback']];
  var parti = sc.filter(function (s) { return n[s[0]]; }).map(function (s) { tot += n[s[0]]; return n[s[0]] + ' ' + s[2]; });
  var h = testa('Vendite', '<div class="sotto da-fare">' + (tot ? '<b>' + plur(tot, 'cosa', 'cose') + ' da fare:</b> ' + parti.join(', ') : sp || co ? 'Niente da fare' : 'Controllo cosa c\'è da fare…') + '</div><div class="schede">' + sc.map(function (s) {
    return '<button class="' + (s[0] === sotto ? 'on' : '') + '" onclick="vai(\'vendite\',\'' + s[0] + '\')">' + s[1] + (n[s[0]] ? '<b class="nr fare"' + (s[0] === 'spedire' && sp && (co || !CFG.conta) ? ' data-cifre="vendite-spedire"' : '') + '>' + n[s[0]] + '</b>' : '') + '</button>';
  }).join('') + '</div>');
  return h + '<div id="corpo">' + ({ spedire: vSpedire, pacchi: vPacchi, conferma: vConferma, posta: vPosta, preventivi: vPreventivi, feedback: vFeedback }[sotto] || vSpedire)() + '</div>';   // corpo: la parte che si muove cambiando scheda
}

// ---------- Da spedire ----------
/* Una lista sola (dalla 2026-12-24.13): gli ordini eBay li dà il Listone come sempre, gli altri pacchi la Contabilità (azione pacchi, preparati da glory-posta).
 * Le due parti sono indipendenti: se una non risponde, l'altra si vede lo stesso. */
function nAnnullati(co) { return co && co.pacchi && co.pacchi.annullati ? co.pacchi.annullati.n : 0; }
function quantiPacchi(sp, co) { return (sp ? sp.lista.length : 0) + (co && co.pacchi ? co.pacchi.n : 0); }
function prima(a, b) { return (a.entro ? new Date(a.entro).getTime() : 9e15) < (b.entro ? new Date(b.entro).getTime() : 9e15); }
/** scadenza di un pacco non eBay con le stesse parole di quelli eBay */
function pacchettoTempi(p) {
  var g = p.entro ? giornoDiff(new Date(p.entro)) : null, passato = p.entro && new Date(p.entro).getTime() < Date.now();
  return Object.assign({}, p, { entroTesto: p.entro ? quandoGiorno(p.entro) : '', inRitardo: !!passato, urgente: g !== null && g <= 0 });
}
function leggiPacchi() { return CFG.conta ? dato('pacchi', function () { return conta('pacchi'); }) : null; }
/** ordini eBay e altri pacchi in un elenco solo, il più urgente prima (l'ordine di quelli eBay non cambia): [{ id, entro, html, foto, nome, sito, prezzo, breve, col }] */
function tuttiPacchi(sp, pk, oggi) {
  var tutte = sp ? cartePacchiEbay(sp, oggi) : [];
  (pk ? pk.lista : []).forEach(function (p) {
    var x = pacchettoTempi(p), c = { id: p.id, entro: p.entro, html: cartaPacco(p), foto: fotoPacco(p, 'm'), nome: lotto(p).titolo, sito: p.conto, prezzo: p.prezzo, breve: x.inRitardo ? 'in ritardo' : x.entroTesto, col: x.inRitardo || x.urgente ? 'rosso' : x.entroTesto === 'domani' ? 'ambra' : '' }, i = 0;
    while (i < tutte.length && !prima(c, tutte[i])) i++; tutte.splice(i, 0, c);
  });
  return tutte;
}
function vSpedire() {
  var sp = dato('daSpedire', function () { return api('daSpedire'); });
  var pk = leggiPacchi();
  var ann = pk && pk.annullati || [];
  if (!sp && !(pk && (pk.lista.length || ann.length))) return erroreBox('daSpedire', 'Chiedo gli ordini a eBay…');
  var h = (ann.length ? sez('Vendite annullate', ann.length, true) + ann.map(cartaAnnullata).join('') + sez('Da spedire', quantiPacchi(sp, { pacchi: { n: pk.lista.length } }), true) : '') + (sp ? vecchio('daSpedire') : erroreBox('daSpedire', 'Chiedo gli ordini a eBay…')) + (pk ? vecchio('pacchi') : CFG.conta ? erroreBox('pacchi', 'Leggo i pacchi delle altre piattaforme…') : '') +
    '<div class="nota">Pacchi da spedire, il più urgente in cima. ' + '<button class="btn-testo" style="padding:0" onclick="aggiornaPacchi()">Aggiorna da eBay</button></div>';
  if (S.dati.contaOggi && S.dati.contaOggi.viaggio && S.dati.contaOggi.viaggio.chiedi) h += '<a class="voce" href="#vendite/pacchi"><span class="corpo"><span class="t1">Un corriere ha un pacco che non so di chi è</span><span class="t2">Dimmi di quale ordine è</span></span><span class="chev">' + ICO.chev + '</span></a>';
  if (pk && pk.errore) h += '<div class="errore-box">La lettura delle email si è fermata: ' + esc(pk.errore) + '</div>';
  if (sp) setTimeout(function () { chiediFotoEbay([].concat.apply([], sp.lista.map(function (x) { return x.articoli.map(function (a) { return [a.linea, a.variante, a.riga, a.scheda, a.item]; }); }))); }, 0);
  var tutte = tuttiPacchi(sp, pk);
  h += tutte.length ? tutte.map(function (c) { return c.html; }).join('') : sp && (pk || !CFG.conta) ? '<div class="vuoto"><b>Nessun pacco da spedire</b>Quando arriva un ordine pagato lo trovi qui.</div>' : '';
  if (pk && pk.spediti.length) h += '<h2 class="sez">Segnati spediti</h2>' + pk.spediti.map(function (p) {
    return '<div class="card" id="sp-' + esc(p.id) + '" data-pacco="' + esc(p.id) + '">' + conFotoPacco(p, lotto(p).html + '<div class="det">' + esc(p.conto) + ', spedito ' + (giornoDiff(new Date(p.spedito)) === 0 ? 'oggi alle ' + parti(new Date(p.spedito)).ora : quandoGiorno(p.spedito)) + '</div>') +
      '<div class="azioni"><button class="btn2" onclick="paccoSpedito(\'' + escJs(p.id) + '\',this,true)">Rimetti da spedire</button></div></div>';
  }).join('');
  return h;
}
/** testa di una scheda con la miniatura a sinistra, come per gli ordini eBay */
/** riga del Registro: il pezzo se è uno, fino a tre foto se è un lotto con i nomi scritti, se no l'iniziale */
function miniRegistro(d, cls, aperta) {
  var l = fotoLotto(d); return fotine(l.length < 2 ? [miniPezzo('', d, { titolo: 'gormiti ' + d, cls: cls })] : l.map(function (f) { return mini(d, f, '', cls); }), { n: numeroScritto(d), aperta: aperta, titolo: d });
}
/** ordine con più articoli (dalla 2027-01-03.5): titolo, elenco dei nomi e numero, uguali in tutte le schede. x: { nArticoli, articoli }; t: il titolo se l'articolo è uno solo */
function lotto(x, t) {
  var n = x.nArticoli > 1 ? x.nArticoli : 0, nomi = n ? (x.articoli || []).map(function (a) { return a.nome; }).filter(Boolean) : [], titolo = n ? 'Lotto di ' + n + ' articoli' : t || x.titolo || '';
  return { n: n, titolo: titolo, nomi: nomi, html: '<div class="tit">' + esc(titolo) + '</div>' + (!n ? '' : nomi.length ? '<ul class="nomi">' + nomi.map(function (s) { return '<li>' + esc(s) + '</li>'; }).join('') + '</ul>' : '<div class="det">L\'email non dice quali sono</div>') };
}
/** vendita dalle email: un articolo solo come sempre, un lotto con le foto dei pacchi */
function conFotoVendita(x, html) { return conFoto(lotto(x).n ? fotoPacco(Object.assign({}, x, { fid: ['P-' + x.id, x.id] }), 'g', true) : miniPezzo('', x.titolo, { foto: x.foto, cls: 'g' }), html, x.conto, lotto(x).titolo); }
function conFoto(foto, html, dove, nome) { return '<div class="riga">' + conSito(conZoom(nome, foto), dove) + '<div style="flex:1;min-width:0">' + html + '</div></div>'; }
// ---------- Foto dei pacchi (dalla 2027-01-03.1): foto dell'email, se manca quella dell'archivio, se no il riquadro della piattaforma. Un tocco la ingrandisce ----------
/** riquadro con il nome del sito; sopra, la foto se c'è. Se la foto non si apre fotoKo la toglie e resta il nome */
function miniSito(conto, nome, foto, cls) {
  var s = sito(conto), arch = fotoArchivio('', nome), f = foto || arch;
  return '<span class="mini sito' + (/^blob:/.test(f) ? ' mia' : '') + (cls ? ' ' + cls : '') + (f && f === arch ? ' arch' : '') + '">' +
    (f ? '<img src="' + esc(f) + '"' + (arch && arch !== f ? ' data-arch="' + esc(arch) + '"' : '') + ' alt="" loading="lazy" referrerpolicy="no-referrer" onerror="fotoKo(this)">' : '') + (s ? s[0].replace(/ 2$/, '') : 'Pacco') + '</span>';
}
/** bottone che ingrandisce la miniatura che contiene, o apre tutte quelle di fotine() */
function conZoom(nome, h) {
  return h.indexOf('<img') < 0 ? h : '<button type="button" class="zoom" data-nome="' + esc(nome) + '" onclick="ingrandisci(this)" aria-label="Ingrandisci la foto">' + h + '</button>';
}
// ---------- Foto aggiunte da Ruben agli acquisti (dalla 2027-01-03.2): le tiene il Listone su Drive, qui restano nella memoria "foto" del dispositivo come m-<impronta> ----------
var FOTO_MIE = {}, fotoMieCoda = [], fotoMieGiro = false, fotoMieProva = 0;   // FOTO_MIE: impronta → indirizzo blob, '' se non si riesce a leggere
/** chiede l'elenco al massimo ogni 10 minuti, dopo che la schermata è già disegnata */
function fotoMieChiedi() {
  if (!CFG.base || Date.now() - fotoMieProva < 600000) return; fotoMieProva = Date.now();
  setTimeout(function () { dato('fotoAcquisti', function () { return api('fotoAcquisti'); }, true); }, 0);
}
/** foto di un acquisto: '' se non c'è o non è ancora arrivata (la chiede in sottofondo, una alla volta) */
function fotoMia(ordine) {
  var l = S.dati.fotoAcquisti, h = l && Object.prototype.hasOwnProperty.call(l, ordine) ? l[ordine] : ''; if (!/^[0-9a-f]{10}$/.test(h)) return '';
  if (FOTO_MIE[h] === undefined && !fotoMieCoda.some(function (x) { return x[1] === h; })) { fotoMieCoda.push([ordine, h]); setTimeout(fotoMieScarica, 0); }
  return FOTO_MIE[h] || '';
}
function fotoMieScarica() {
  if (fotoMieGiro || !fotoMieCoda.length) return; fotoMieGiro = true;
  var x = fotoMieCoda[0], chi = CFG.k, nome = 'foto/m-' + x[1] + '.webp', c = null;
  (window.caches ? caches.open('foto') : Promise.resolve(null)).then(function (k) { c = k; return c ? c.match(nome) : null; }).then(function (r) {
    if (r) return r.blob();
    return api('fotoAcquisto', { id: x[0] }).then(function (d) {
      if (CFG.k !== chi) throw new Error('scollegato');
      var b = atob(d.foto), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i);
      var B = new Blob([a], { type: d.tipo === 'image/jpeg' ? 'image/jpeg' : 'image/webp' });
      return (c ? c.put(nome, new Response(B)) : Promise.resolve()).catch(function () {}).then(function () { return B; });
    });
  }).then(function (B) { FOTO_MIE[x[1]] = URL.createObjectURL(B); fotoPerCella(x[0], x[1], B); }, function () { FOTO_MIE[x[1]] = ''; }).then(function () {   // non riuscita: resta il riquadro, si riprova alla prossima apertura
    fotoMieCoda.shift(); fotoMieGiro = false; if (fotoMieCoda.length) fotoMieScarica(); else if (!fogloAperto()) disegna();
  });
}
/** copia in JPEG per la cella FOTO del Registro (dalla 2027-01-03.7): la Contabilità la mette da sola nel giro orario. Una alla volta, una volta per dispositivo; se non riesce si riprova quando la foto si rivede */
var fotoCelle = Promise.resolve();
function fotoCelleFatte(l) { if (l) localStorage.setItem('gloryFotoCelle', JSON.stringify(l.slice(-300))); try { return JSON.parse(localStorage.getItem('gloryFotoCelle')) || []; } catch (e) { return []; } }
function fotoPerCella(id, h, B) {
  var chi = CFG.k, k = id + ':' + h, serve = function () { return CFG.k === chi && CFG.conta && (S.dati.fotoAcquisti || {})[id] === h && fotoCelleFatte().indexOf(k) < 0; };   // tolta o cambiata nel frattempo: non si manda
  fotoCelle = fotoCelle.then(function () {
    return serve() ? fotoRiduci(B, true).then(inB64).then(function (t) { return serve() ? diretta('dati', 'registroFotoMia', { id: id, h: h, foto: t }).then(function () { if (CFG.k === chi) fotoCelleFatte(fotoCelleFatte().concat(k)); }) : null; }) : null;
  }).catch(function () {});
}
function inB64(B) { return new Promise(function (ok, no) { var r = new FileReader(); r.onload = function () { ok(String(r.result).split(',')[1]); }; r.onerror = function () { no(new Error('Non riesco a leggere la foto')); }; r.readAsDataURL(B); }); }
/** foto scelta → WebP piccolo (JPEG dove WebP non c'è), senza i dati nascosti dello scatto. jpeg: solo JPEG, massimo 100 KB, sfondo bianco */
function fotoRiduci(file, jpeg) {
  return new Promise(function (ok, no) {
    var u = URL.createObjectURL(file), i = new Image();
    i.onerror = function () { URL.revokeObjectURL(u); no(new Error('Questo file non è una foto che so aprire')); };
    i.onload = function () {
      URL.revokeObjectURL(u);
      var prova = function (lato, q) {
        var k = Math.min(1, lato / Math.max(i.naturalWidth, i.naturalHeight)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(i.naturalWidth * k)); c.height = Math.max(1, Math.round(i.naturalHeight * k));
        var g = c.getContext('2d'); if (jpeg) { g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); } g.drawImage(i, 0, 0, c.width, c.height);
        var fine = function (b) { if (!b || jpeg && b.size > 102400 && lato <= 300) return no(new Error('Non riesco a rimpicciolire la foto')); if (b.size > (jpeg ? 102400 : 150000) && lato > (jpeg ? 300 : 400)) return prova(lato - 200, 0.6); ok(b); };
        if (jpeg) c.toBlob(fine, 'image/jpeg', q); else c.toBlob(function (b) { if (b && b.type === 'image/webp') fine(b); else c.toBlob(fine, 'image/jpeg', q); }, 'image/webp', q);
      };
      prova(900, 0.72);
    };
    i.src = u;
  });
}
/** pk: il pacco (Vendite, Pacchi). Lì si può scrivere anche il titolo, da solo o con la foto (dalla 2027-01-03.8) */
function apriFotoMia(id, titolo, pk) {
  var ho = fotoMia(id), mio = /^Pacco (senza ordine|eBay|senza titolo)$/.test(titolo) ? '' : titolo; S.fotoNuova = null; S.titoloPrima = mio;
  apriFoglio('<p class="aiuto">Scegli una schermata o una foto dell\'annuncio: ti aiuta a riconoscere il pacco. Resta privata sul tuo Drive e va nel cestino 60 giorni dopo l\'arrivo.</p>' +
    '<div id="fotoAnte" class="foto-grandi">' + (ho ? '<img src="' + ho + '" alt="">' : '') + '</div><label class="btn2 largo-foto">' + (ho ? 'Scegli un\'altra foto' : 'Scegli la foto') + '<input type="file" id="fotoFile" accept="image/*" onchange="fotoScelta(this)"></label>' +
    (pk ? '<label class="lab" for="fotoTitolo">Titolo</label><input class="campo" id="fotoTitolo" maxlength="120" autocomplete="off" placeholder="Cosa c\'è nel pacco" value="' + esc(mio) + '" oninput="document.getElementById(\'fotoSalva\').disabled=!S.fotoNuova&&this.value.trim()===S.titoloPrima">' : '') +
    '<button class="btn largo" id="fotoSalva" style="margin-top:14px" disabled onclick="fotoMiaSalva(\'' + escJs(id) + '\',\'' + escJs(pk || '') + '\')">' + (pk ? 'Salva' : 'Salva la foto') + '</button>' +
    (ho ? '<button class="btn2 pericolo largo-n" style="margin-top:10px" data-tieni="foto' + esc(id) + '" onclick="fotoMiaTogli(\'' + escJs(id) + '\',this)">Togli la foto</button>' : ''), 'Foto di «' + esc(String(titolo).slice(0, 60)) + '»');
}
function fotoScelta(i) {
  var f = i.files && i.files[0]; if (!f) return;
  fotoRiduci(f).then(function (b) {
    var a = document.getElementById('fotoAnte'); if (!a) return;
    S.fotoNuova = b; a.innerHTML = '<img src="' + URL.createObjectURL(b) + '" alt="La foto scelta">'; document.getElementById('fotoSalva').disabled = false;
  }).catch(errore);
}
function fotoMiaFatta(testo) { fotoMieProva = Date.now(); try { localStorage.setItem('gd:fotoAcquisti', JSON.stringify({ v: S.dati.fotoAcquisti, t: Date.now() })); } catch (e) {} S.fotoNuova = null; if (fogloAperto()) chiudiFoglio(); disegna(); toast(testo); }
function fotoMiaSalva(id, pk) {
  var B = S.fotoNuova, c = document.getElementById('fotoTitolo'), t = c ? c.value.trim() : S.titoloPrima;
  if (pk && t !== S.titoloPrima) {
    finche('fotoSalva', 'Salvo…', function () { return viaggioManda('viaggioTitolo', { id: pk, titolo: t }); }).then(function () { S.titoloPrima = t; if (B) fotoMiaSalva(id); else { if (fogloAperto()) chiudiFoglio(); toast(t ? 'Titolo salvato' : 'Titolo tolto'); } }).catch(function (e) { if (e.inCoda && B) { S.titoloPrima = t; fotoMiaSalva(id); } else errore(e); }); return;   // senza rete il titolo è in coda: ci va anche la foto
  }
  if (!B) return;
  finche('fotoSalva', 'Salvo…', function () { return inB64(B)
    .then(function (t) { return apiScrivi('fotoAcquistoSalva', { id: id, foto: t }); }); }).then(function (r) {
      FOTO_MIE[r.h] = URL.createObjectURL(B); if (window.caches) caches.open('foto').then(function (c) { return c.put('foto/m-' + r.h + '.webp', new Response(B)); }).catch(function () {});
      S.dati.fotoAcquisti = Object.assign({}, S.dati.fotoAcquisti); S.dati.fotoAcquisti[id] = r.h; fotoMiaFatta('Foto salvata'); fotoPerCella(id, r.h, B);
    }).catch(errore);
}
function fotoMiaTogli(id, b) {
  if (!armaPosta(b, 'foto' + id, 'Tocca di nuovo per togliere')) return;
  apiScrivi('fotoAcquistoTogli', { id: id }).then(function () { S.dati.fotoAcquisti = Object.assign({}, S.dati.fotoAcquisti); delete S.dati.fotoAcquisti[id]; fotoMiaFatta('Foto tolta: è nel cestino di Drive');
    fotoCelleFatte(fotoCelleFatte().filter(function (x) { return x.indexOf(id + ':') !== 0; })); return CFG.conta ? contaScrivi('registroFotoMia', { id: id, h: '', foto: '' }) : null; }).catch(errore);   // se la cella è ancora vuota non ci va più
}
/** titolo che da solo non dice cosa c'è nel pacco: solo parole come lotto, set, Gormiti, misti e numeri. Un nome, una serie o un'altra parola bastano a riconoscerlo */
function titoloGenerico(t) {
  return !String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').split(/[^a-z0-9]+/).some(function (w) {
    return w.length > 1 && !/^(x?\d+(x|pz)?|lott[oi]|set|stock|bundle|blocco|gormit[io]|personagg[io]+|giocattol[io]|gioc(o|hi)|action|figures?|articol[io]|pezz[io]|pz|collezion[ei]|mist[oi]|vari[eo]?|assortit[io]|usat[io]|original[ei]|vintage|di|da|del|dei|con|per|in|ed|un)$/.test(w);
  });
}
/** acquisto appena registrato: una riga in Dalle email, sopra gli altri acquisti, finché non si cambia schermata. Non apre niente e non è una cosa da fare */
function rigaFotoNuova() {
  var x = S.fotoDopo; if (!x || S.dati.fotoAcquisti && S.dati.fotoAcquisti[x.id]) return '';
  return '<div class="nota foto-dopo">Registrato: ' + esc(x.titolo) + ' ' + bottoneFoto(x.id, x.titolo, '') + '</div>';
}
/** bottone «Aggiungi foto» di un acquisto in Dalle email, facoltativo: dove l'email non la dà, o per cambiare quella aggiunta. In evidenza solo con un titolo generico, se no piccolo */
function bottoneFoto(id, titolo, foto) {
  var ho = S.dati.fotoAcquisti && S.dati.fotoAcquisti[id]; if (foto && !ho) return '';
  return btFoto(id, titolo, !ho && titoloGenerico(titolo), ho);
}
function btFoto(id, titolo, grande, ho, pk) { return '<button class="' + (grande ? 'btn2 foto-si' : 'btn-testo') + '" data-id="' + esc(id) + '" data-titolo="' + esc(titolo) + '"' + (pk ? ' data-pk="' + esc(pk) + '"' : '') + ' onclick="apriFotoMia(this.dataset.id,this.dataset.titolo,this.dataset.pk)">' + (ho ? 'Cambia foto' : 'Aggiungi foto') + '</button>'; }
/** pacchi (dalla 2027-01-03.3): x.fid = ID sotto cui può stare la foto di Ruben (ordine, pacco, traccia); così segue il pacco quando si collega a un ordine */
function fotoIds(x) { return x.fid && x.fid.length ? x.fid : [x.ordine || x.id]; }
function fotoDove(x) { var l = S.dati.fotoAcquisti || {}; return fotoIds(x).filter(function (i) { return Object.prototype.hasOwnProperty.call(l, i); })[0] || ''; }
/** ben visibile su ogni pacco senza foto: in arrivo, in partenza, già spedito, senza ordine. Piccolo se c'è già quella aggiunta o una d'archivio */
function bottoneFotoPacco(x) {
  var ho = fotoDove(x); if (x.foto && !ho) return '';
  return btFoto(ho || fotoIds(x)[0], x.titolo, !ho && !x.mini && !fotoArchivio('', x.titolo), ho, x.verso && !(x.nArticoli > 1) ? x.id : '');   // verso: solo i pacchi in viaggio
}
/** foto di un pacco, uguale in riga e in scheda. x: { titolo, conto, foto, foti, mini, ordine o fid, nArticoli, articoli } */
function fotoPacco(x, cls, aperta) {
  var ho = fotoDove(x), mia = ho && fotoMia(ho), L = lotto(x), l = !mia && x.foti && x.foti.length > 1 ? x.foti : null;
  return fotine(l ? l.map(function (f) { return miniSito(x.conto, '', f, cls); }) : [!mia && x.mini && !x.foto ? frPacco(x, cls) : miniSito(x.conto, L.n ? '' : x.titolo, mia || x.foto, cls)],
    { n: L.n, aperta: aperta, nomi: L.nomi, titolo: L.titolo, tutte: mia || !L.n ? null : (x.articoli || []).map(function (a) { return [a.foto || '', a.nome || '']; }) });
}
function conFotoPacco(x, html) { return conFoto(fotoPacco(x, 'g', true), html, x.conto, lotto(x).titolo); }
/** foto del Registro su un pacco (dalla 2027-01-03.8): la porta dice la riga solo se è certa, la miniatura è quella di «Registro e conti» */
function frPacco(x, cls) {
  var m = x.mini; FR.righe[m.k] = { scheda: m.scheda, riga: m.riga, k: m.k, data: m.data, ha: true, g: 1, pacco: { conto: x.conto, titolo: lotto(x).n ? '' : x.titolo } }; frGuarda(0);
  return '<span class="fr" data-fr="' + esc(m.k) + '" data-cls="' + cls + '">' + frDentro(FR.righe[m.k], cls) + '</span>';
}
/** tutte le foto di una miniatura o di fotine(): [[foto, nome]], già pronte per l'HTML */
function fotoTutte(b) {
  var f = b.matches('.fotine') ? b : b.querySelector('.fotine'), l = f ? JSON.parse(f.getAttribute('data-foti')) : [], qui = [].map.call(b.querySelectorAll('img'), function (i) { return esc(i.getAttribute('src')); });
  if (!l.some(function (x) { return x[0]; })) qui.forEach(function (u, i) { if (l[i] && !l[i][1]) l[i][0] = u; else l.unshift([u, '']); });   // foto arrivata dopo il disegno
  return l.filter(function (x) { return x[0] || x[1]; });
}
function fotoGrandi(l) {
  return l.map(function (x) { return '<figure>' + (x[0] ? '<img src="' + x[0].replace('pictureSize=W320', 'pictureSize=W640').replace(/\/s-l\d+\./, '/s-l500.') + '" alt="' + x[1] + '" referrerpolicy="no-referrer" onerror="fotoGrandeKo(this)">' : '') + (x[1] ? '<figcaption>' + x[1] + (x[0] ? '' : ' (senza foto)') + '</figcaption>' : '') + '</figure>'; }).join('');
}
function ingrandisci(b) {
  var l = fotoTutte(b), nome = (b.matches('.fotine') ? b : b.querySelector('.fotine') || b).getAttribute('data-nome'); if (!l.length) return;   // nessuna si è aperta: c'è solo il riquadro
  if (fogloAperto()) metteDaParte();
  apriFoglio('<div class="foto-grandi">' + fotoGrandi(l) + '</div>', esc(nome || 'Foto'));
}
function fotoGrandeKo(i) { var d = document.createElement('div'); d.className = 'nota'; d.textContent = 'Questa foto non si apre più.'; i.replaceWith(d); }
/** vendita annullata quando il pacco era da spedire: in cima, finché non si tocca «Visto» (dalla 2026-12-24.16) */
function cartaAnnullata(p) {
  return '<div class="card urgente annullata" data-annullata="' + esc(p.id) + '">' + conFotoPacco(p, '<div class="quando rosso">' + (p.dopo ? 'Annullata dopo la spedizione' : 'Annullata, non spedire') + '</div>' +
    lotto(p, p.titolo.length > 120 ? p.titolo.slice(0, 118) + '…' : p.titolo).html +
    '<div class="det">' + esc(p.conto) + ', annullata ' + quandoGiorno(p.quando) + (p.codice ? '. Codice ' + esc(p.codice) : '') + '</div>' +
    '<div class="det"><b>' + (p.dopo ? 'Il pacco è già partito: controlla su ' + esc(p.conto.replace(/ 2$/, '')) + ' cosa succede e se torna indietro.' : p.etichetta ? 'Tra i pacchi c\'è un\'etichetta Subito da collegare: controlla che non sia di questa vendita.' : 'Se il pacco è pronto, non consegnarlo.') + '</b></div>') +
    '<div class="azioni"><button class="btn2 pieno" onclick="annullataVista(\'' + escJs(p.id) + '\',this)">Visto</button></div></div>';
}
function annullataVista(id) { contaScrivi('pacchiVisto', { id: id }).catch(errore); }   // sparisce subito: RITOCCO
function cartaPacco(p) {
  fotoMieChiedi();
  var x = pacchettoTempi(p), cosa = p.reso ? 'Reso da spedire' : 'Da spedire', circa = p.stima ? 'circa ' : '';
  var quando = x.inRitardo ? 'In ritardo: andava spedito ' + x.entroTesto : x.entroTesto ? cosa + ' entro ' + circa + x.entroTesto + (x.urgente || x.entroTesto === 'domani' ? ' alle ' + parti(new Date(p.entro)).ora : '') : cosa;
  if (p.stima) quando = quando.replace(/ alle \d\d:\d\d$/, '');
  return '<div class="card' + (x.urgente || x.inRitardo ? ' urgente' : '') + (S.trovata === p.id ? ' trovata' : '') + '" data-pacco="' + esc(p.id) + '">' + conFotoPacco(p, '<div class="quando ' + (x.inRitardo || x.urgente ? 'rosso' : x.entroTesto === 'domani' ? 'ambra' : '') + '">' + esc(quando) + '</div>' +
    lotto(p, p.titolo.length > 120 ? p.titolo.slice(0, 118) + '…' : p.titolo).html +
    '<div class="det">' + esc(p.conto) + (p.prezzo != null ? ', ' + euro(p.prezzo) : '') + (p.codice ? '. Codice ' + esc(p.codice) : p.conto === 'Wallapop' ? '. Le istruzioni per spedire sono nell\'app di Wallapop' : '. Etichetta non ancora arrivata') + '</div>' +
    (p.nota ? '<div class="det"><b>Attenzione:</b> ' + esc(p.nota) + '</div>' : '') +
    (p.conto === 'Wallapop' ? '<div class="det"><b>Prima di spedire guarda nell\'app Wallapop:</b> se la vendita viene annullata, qui non lo vedi.</div>' : '')) +
    '<div class="azioni"><button class="btn2 pieno" onclick="paccoSpedito(\'' + escJs(p.id) + '\',this)">Spedito</button>' +
    (p.registra ? '<a class="btn2" href="#vendite/posta">Registra la vendita</a>' : '') +
    (p.mail ? '<a class="btn2" href="' + (p.et ? 'https://drive.google.com/file/d/' + encodeURIComponent(p.et) + '/view' : linkEmail(p.mail)) + '" target="_blank" rel="noopener">Apri etichetta</a>' : '') + bottoneFotoPacco(p) + '</div></div>';
}
function paccoSpedito(id, b, annulla) {
  var scrive = contaScrivi('pacchiSpedito', { id: id, annulla: !!annulla }), c = !annulla && b && b.closest('[data-pacco]'); if (c) S.pacco = id;   // in Oggi resta aperto, anche se intanto arriva una lista nuova
  var esce = spinta(c);
  scrive.then(function (r) { esce(!annulla && r.stato !== 'annullato', function () {
    var co = S.dati.contaOggi, l = S.dati.pacchi, era = l && l.lista.some(function (p) { return p.id === id; });
    if (annulla && r.stato === 'daSpedire' && era && S.via[id]) { ['pacchi', 'contaOggi'].forEach(function (k) { if (S.carica[k]) { S.superata[k] = S.carica[k]; S.carica[k].basta = true; } }); era = false; }   // le letture partite dopo «Spedito» non hanno il pacco
    if (co && co.pacchi && l && era !== !!annulla) co.pacchi.n = Math.max(0, co.pacchi.n + (annulla ? (r.stato === 'daSpedire' ? 1 : 0) : -1));   // il numero cambia subito
    if (annulla) { if (r.stato === 'daSpedire') { delete S.via[id]; S.entra = S.pacco = id; } } else if (r.stato !== 'annullato') S.via[id] = l;   // si muove in pacchiMossi()
    dimentica('viaggio'); dimentica('pacchi'); dimentica('contaOggi'); disegna(); badge();
    toast(annulla ? (r.spedito ? 'Il corriere l\'ha già preso: resta spedito' : r.stato === 'annullato' ? 'La vendita è stata annullata' : 'Rimesso da spedire') : r.stato === 'annullato' ? 'Questa vendita è stata annullata: non spedirla' : 'Segnato spedito', !annulla && r.stato === 'annullato',
      annulla || r.stato === 'annullato' ? null : function () { paccoSpedito(id, null, true); });
  }); }).catch(function (e) { esce(false, disegna); errore(e); });
}
/** La carta la porta fuori Glory (dalla 2026-12-27.1): parte al tocco e aspetta la conferma puntellato lì. Ridà esce(confermato, fa): se Glory è in posizione fa() parte
 * quando la carta è fuori, al massimo dopo un secondo; se no subito, con l'uscita di pacchiMossi(). Finché dura, la carta la muove solo lui */
function spinta(c) {
  if (!c || suPC() || fermo()) return function (ok, fa) { fa(); };
  var dire, fine = null, t, x = { carta: c, esito: new Promise(function (r) { dire = r; }) };
  function poi() { if (c._spinta === x) c._spinta = null; clearTimeout(t); var f = fine; fine = null; if (f) { f(); x.vuoto = !quantiPacchi(S.dati.daSpedire, S.dati.contaOggi); } }   // vuoto: era l'ultimo
  x.fuori = function () { if (c._spinta !== x) return; c._x = new DOMMatrix(getComputedStyle(c).transform).m41; Promise.resolve().then(poi); };   // _x: dove l'ha lasciata
  c._spinta = x; glory('spedizione', x);
  return function (ok, fa) {
    fine = fa; dire(ok);
    if (ok && x.tiene && x.tiene()) t = setTimeout(function () { glory('via'); poi(); }, 1000); else poi();
  };
}
/* Pacco spedito (dalla 2026-12-26.6): dopo la conferma del server la carta esce a destra e la lista si richiude, senza aspettare la lista nuova; con «Annulla» rientra.
 * S.via: id → lista in cui c'era ancora. Finché la lista è quella la carta resta nascosta; S.entra: id da far rientrare appena ricompare. Lo chiama disegna() */
function pacchiMossi() {
  document.querySelectorAll('#vista [data-pacco]:not([id])').forEach(function (c) {
    var id = c.getAttribute('data-pacco'), t = { duration: fermo() ? 0 : 260, fill: 'both' }, da = c._x || 0, esce; c._x = 0;
    if (S.via[id] && S.via[id] !== S.dati.pacchi) delete S.via[id];   // lista nuova e il pacco c'è ancora: si deve vedere
    if (S.via[id] && !c._via) {
      if (S.fuori[id]) t.duration = 0; S.fuori[id] = 1;   // schermata riaperta prima della lista nuova: è già uscito
      esce = !da ? t.duration : da < innerWidth ? Math.min(t.duration, 140) : 0;   // spinta da Glory: è già fuori, o finisce il giro da dov'è
      var h = c.offsetHeight + 'px';
      c._via = [c.animate([{ transform: da ? 'translateX(' + da + 'px)' : 'none', opacity: 1, visibility: 'visible' }, { transform: 'translateX(110%)', opacity: 0, visibility: 'hidden' }], Object.assign({ easing: 'ease-in' }, t, { duration: esce })),
        c.animate([{ height: h }, { height: 0, minHeight: 0, marginTop: 0, marginBottom: 0, paddingTop: 0, paddingBottom: 0, borderTopWidth: 0, borderBottomWidth: 0 }], Object.assign({ easing: 'ease-out', delay: esce * .9 }, t))];
    } else if (!S.via[id]) {
      delete S.fuori[id];
      if (c._via) { c._via.forEach(function (a) { a.cancel(); }); c._via = null; }
      if (S.entra === id) { S.entra = null; c.animate([{ transform: 'translateX(110%)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: t.duration, easing: CURVA }); }
    }
  });
}
/** le carte degli ordini eBay, nell'ordine del Listone: vedi tuttiPacchi(). oggi: con un articolo solo «Spedito da casa» sta accanto a «Compra etichetta» */
function cartePacchiEbay(sp, oggi) {
  var casa1 = '';
  return sp.lista.map(function (x) {
    var cls = x.inRitardo || x.urgente ? 'rosso' : x.entroTesto === 'domani' ? 'ambra' : '';
    var quando = x.inRitardo ? 'In ritardo: andava spedito ' + x.entroTesto : x.entroTesto ? 'Da spedire entro ' + x.entroTesto : 'Da spedire';
    var art = x.articoli, titolo = art.length === 1 ? art[0].titolo : plur(art.length, 'articolo', 'articoli');
    var nomi = art.map(function (a) { return a.riga || a.variante || a.titolo; }), mini1 = function (a, cls) { var h = miniPezzo(a.scheda, a.riga || a.variante || a.titolo, { foto: fotoEbay(a.linea), carta: a.tipo === 'carta', bw: a.tipo === 'carta' && fotoBw(a.variante), cls: cls }); return h.indexOf('<img') < 0 ? miniSito('eBay', '', '', cls) : h; };
    var foto = function (cls, aperta) { return art.length ? fotine(art.map(function (a) { return mini1(a, cls); }), { aperta: aperta, nomi: nomi, titolo: titolo }) : miniPezzo('', titolo, { cls: cls }); };
    var dett = esc(x.acquirente) + (x.paeseNome ? ' da ' + esc(x.paeseNome) : '') + (x.servizio ? ', ' + esc(x.servizio) : '') + '. Pagato ' + euro(x.pagato);
    casa1 = ''; var righeArt = art.map(function (a) {
      var fatto = a.casa || S.spediti[a.linea];
      var btn = a.riga && a.tipo !== 'carta' ? (fatto ? '<span class="btn2 fatto">' + ICO.ok + 'Da casa</span>' :
        '<button class="btn2" onclick="spedito(\'' + escJs(a.linea) + '\', this)">Spedito da casa</button>') : '';
      if (oggi && art.length === 1) { casa1 = btn; dett = (a.variante ? esc(a.variante) + (a.qta > 1 ? ' ×' + a.qta : '') + '. ' : a.qta > 1 ? a.qta + ' copie. ' : '') + dett; return ''; }
      return art.length > 1 || btn ? '<div class="art"><span style="flex:1">' + esc(a.titolo) + (a.variante ? ' · ' + esc(a.variante) : '') + (a.qta > 1 ? ' ×' + a.qta : '') + (art.length > 1 ? nomiPz([pezzoCerto(a.scheda, a.riga)]) : '') + '</span>' + btn + '</div>' : '';
    }).join('');
    return { id: 'e-' + x.ordine, entro: x.entro, foto: foto('m'), nome: art.length === 1 ? art[0].riga || art[0].titolo : titolo, sito: 'eBay', prezzo: x.pagato, breve: x.inRitardo ? 'in ritardo' : x.entroTesto || '', col: cls, html: '<div class="card' + (x.urgente || x.inRitardo ? ' urgente' : '') + (S.trovata === x.ordine ? ' trovata' : '') + '" data-ordine="' + esc(x.ordine) + '">' + conFoto(foto('g', true), '<div class="quando ' + cls + '">' + esc(quando) + '</div>' +
      '<div class="tit">' + esc(titolo) + '</div>' + (art.length === 1 ? nomePz(pezzoCerto(art[0].scheda, art[0].riga)) : '') + '<div class="det">' + dett + '</div>', 'eBay', titolo) + righeArt +
      '<div class="azioni"><a class="btn2 pieno" href="https://www.ebay.it/sh/ord/details?orderid=' + encodeURIComponent(x.ordine) + '" target="_blank" rel="noopener">Compra etichetta</a>' + casa1 + '</div></div>' };
  });
}
/** porta in vista la vendita di una notifica: ordine eBay o pacco «P-…». Se non è nella lista la rilegge una volta. linea: chiede la conferma di «Spedito da casa» */
function apriVendita(id, linea, riletta) {
  if (!CFG.base || S.vista !== 'vendite' || S.sotto !== 'spedire') return;
  var pacco = /^P-/.test(id), c = document.querySelector('#vista [data-' + (pacco ? 'pacco' : 'ordine') + '="' + id + '"]');
  if (c) {
    S.trovata = id; c.classList.add('trovata'); c.scrollIntoView({ block: 'center' });
    var art = linea && [].concat.apply([], S.dati.daSpedire.lista.map(function (x) { return x.articoli; })).filter(function (a) { return a.linea === linea; })[0];
    if (!art) return;
    if (art.casa || S.spediti[linea]) { toast('Già segnato «Spedito da casa»'); return; }
    S.vebAperta = { linea: linea };   // spedito() chiude questo foglio
    apriFoglio('<p class="aiuto" style="margin-top:0">Hai spedito <b>' + esc(art.titolo) + (art.variante ? ' · ' + esc(art.variante) : '') + (art.qta > 1 ? ' ×' + art.qta : '') + '</b> da casa? Rimetto la copia su ROMA nel Listone.</p>' +
      '<button class="btn largo" id="okCasa" style="margin-top:14px" onclick="spedito(\'' + escJs(linea) + '\', this)">Sì, spedito da casa</button>', 'Spedito da casa');
    return;
  }
  if (riletta) { toast('Questa vendita non è tra i pacchi da spedire'); return; }
  toast('Cerco la vendita…');
  (pacco ? conta('pacchi') : api('daSpedire', { aggiorna: true })).then(function (v) {
    var k = pacco ? 'pacchi' : 'daSpedire'; S.dati[k] = v; S.quando[k] = Date.now(); ritocca(k);
    if (S.vista === 'vendite' && S.sotto === 'spedire') { if (!fogloAperto()) disegna(); badge(); apriVendita(id, linea, true); }
  }).catch(errore);
}
function aggiornaPacchi() {
  api('daSpedire', { aggiorna: true }).then(function (v) { S.dati.daSpedire = v; S.quando.daSpedire = Date.now(); disegna(); badge(); toast('Ordini letti da eBay'); }).catch(errore);
}
function spedito(linea) {
  apiScrivi('spedito', { linea: linea }).then(function (r) {
    if (r.ok) { S.spediti[linea] = 1; vebCambiate(); if (S.vebAperta && S.vebAperta.linea === linea) chiudiFoglio(); toast(r.messaggio); disegna(); } else toast(r.messaggio, true);
  }).catch(function (e) {
    if (e.inCoda) S.spediti[linea] = 1;
    errore(e);
  });
}

// ---------- Da confermare ----------
// ---------- Pacchi (versione C, dalla 2026-12-24.20) ----------
/* In arrivo e Spediti (nei dati: arrivo e partenza), uno alla volta: dove sono i pacchi, dalle email dei corrieri (azione viaggio della Contabilità). Il link apre il sito del corriere, il PIN resta nell'email. */
var LINK_CORRIERE = {
  Poste: 'https://www.poste.it/cerca/index.html#/risultati-spedizioni/', InPost: 'https://inpost.it/trova-il-tuo-pacco?number=', FedEx: 'https://www.fedex.com/fedextrack/?trknbr='
};
function nPacchi(co) { var v = co && co.viaggio; return v ? v.n != null ? v.n : v.ritiri + v.chiedi : 0; }   // n: dalla 2027-01-03.12, un pacco da ritirare e da riconoscere conta una volta
/** da ritirare o da riconoscere: la stessa regola di dt_daFarePacco_ (Dati.js), così il numero della scheda è quello che si vede */
function daFarePacco(x) { return !x.nascosto && !x.vecchio && x.stato !== 'consegnato' && (x.stato === 'ritiro' && (x.verso === 'in' || !!x.torna) || x.cand.length > 0 && !x.tempo); }
function linkEmail(id) { return 'https://mail.google.com/mail/#all/' + encodeURIComponent(id); }
/** L'app Gmail rifiuta i link a un'email precisa: su Android il bottone copia cosa cercare e apre l'app sulla posta. Altrove il sito */
function bottoniEmail(x, testo) {
  var sito = function (t) { return '<a class="btn2" href="' + linkEmail(x.mail) + '" target="_blank" rel="noopener">' + t + '</a>'; };
  if (!/Android/.test(navigator.userAgent)) return [sito(testo)];
  return ['<button class="btn2" data-cerca="' + esc(x.codice || x.titolo || '') + '" onclick="apriGmail(this,\'' + escJs(x.mail) + '\',\'' + (x.codice ? 'Codice' : 'Titolo') + '\')">' + testo + '</button>', sito('Apri nel browser')];
}
/** avvia l'app come dalla sua icona: è il modo provato sul telefono di Ruben il 29/12/2026 (con un indirizzo dentro si apre sempre il sito). Se l'app non si può aprire Chrome va da solo all'email sul sito, non a una pagina bianca */
function linkGmail(id) { return 'intent:#Intent;action=android.intent.action.MAIN;category=android.intent.category.LAUNCHER;package=com.google.android.gm;S.browser_fallback_url=' + encodeURIComponent(linkEmail(id)) + ';end'; }
var apriLink = function (u) { location.href = u; };
function apriGmail(b, id, che) {
  var t = b.getAttribute('data-cerca'), va = function (m) { toast(m); apriLink(linkGmail(id)); };
  (t && navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { va(che + ' copiato: incollalo nella ricerca di Gmail e apri l\'email più recente'); }, function () { va(t ? 'Non riesco a copiare. Cerca in Gmail: ' + t : 'Cerca l\'email in Gmail'); });
}
/** Su Android prova l'app di eBay sull'elenco dei programmati (un annuncio preciso non lo apre); se manca o rifiuta, Chrome apre la modifica sul sito. Altrove il sito */
function linkProgrammato(id) {
  var sito = 'https://www.ebay.it/sl/list?mode=ReviseItem&itemId=' + encodeURIComponent(id);
  return /Android/.test(navigator.userAgent) ? 'intent://www.ebay.it/mys/scheduled#Intent;scheme=https;package=com.ebay.mobile;S.browser_fallback_url=' + encodeURIComponent(sito) + ';end' : sito;
}
/** { t: cosa succede, col: colore, det: spiegazione } */
function statoPacco(x) {
  var out = x.verso === 'out', oggi = giornoDiff(new Date(x.quando)) === 0, g = x.entro ? giornoDiff(new Date(x.entro)) : null, scaduto = x.entro && new Date(x.entro).getTime() < Date.now();
  var entro = x.entro ? (scaduto ? 'scaduto ' : 'entro ' + (x.stima ? 'circa ' : '')) + quandoGiorno(x.entro) : '', col = scaduto || (g !== null && g <= 2) ? 'rosso' : 'ambra';
  if (x.stato === 'consegnato') return { t: x.arrivato ? 'Arrivato' : 'Consegnato ' + quandoGiorno(x.quando), col: '' };
  if (x.stato === 'ritiro') return { t: (x.torna ? 'Tornato indietro, da ritirare ' : out ? 'Al punto di ritiro ' : 'Da ritirare ') + entro, col: out && !x.torna ? '' : col };
  if (x.stato === 'attesa') return { t: 'Non ancora ritirato', col: col, det: scaduto ? 'Il tempo per il ritiro è finito: dovrebbe tornare indietro' : x.entro ? 'L\'acquirente ha tempo fino a ' + quandoGiorno(x.entro) : '' };
  if (x.stato === 'torna') return { t: 'Sta tornando indietro', col: 'rosso', det: 'Non è stato ritirato in tempo' };
  if (x.fermo) return { t: 'Fermo da ' + x.fermo + ' giorni', col: 'ambra', det: 'Nessuna novità dal corriere' };
  if (x.stato === 'consegna') return { t: oggi ? 'In consegna oggi' : 'Era in consegna ' + quandoGiorno(x.quando), col: oggi ? 'ambra' : '' };
  if (x.stato === 'ritardo') return { t: 'In ritardo', col: 'ambra' };
  if (x.stato === 'affidato') return { t: 'Affidato a ' + (x.corriere || 'un corriere') + ' ' + quandoGiorno(x.quando), col: '' };
  if (x.stato === 'viaggio') return { t: 'In viaggio', col: '' };
  return { t: out ? 'Spedito ' + quandoGiorno(x.quando) : 'Comprato ' + quandoGiorno(x.quando), col: '', det: out ? '' : 'Ancora nessuna email dal corriere' };
}
function cartaViaggio(x) {
  var s = statoPacco(x), id = '\'' + escJs(x.id) + '\'', bt = function (t, f, cls) { return '<button class="btn2 ' + (cls || '') + '" onclick="' + f + '">' + t + '</button>'; }, az = [];
  if (x.nascosto) az.push(bt('Rimetti in lista', 'viaggioSegna(' + id + ',\'nascosto\',this,true)'));
  else if (x.arrivato) az.push(bt('Non è arrivato', 'viaggioSegna(' + id + ',\'arrivato\',this,true)'), bottoneFotoPacco(x));
  else {
    if (x.verso === 'in' && x.ordine) { if (!x.categoria || /gormit/i.test(x.categoria)) az.push(bt('Arrivo: carica i pezzi', 'viaggioArrivo(' + id + ',this)', 'pieno')); az.push(bt('Arrivato', 'viaggioSegna(' + id + ',\'arrivato\',this)')); }
    else if (x.stato === 'ritiro' && !x.vecchio) az.push(bt('Ritirato', 'viaggioSegna(' + id + ',\'arrivato\',this)'));
    else if (!x.ordine && (x.vecchio || x.verso === 'in')) az.push(bt(x.verso === 'in' ? 'Arrivato' : 'Consegnato', 'viaggioSegna(' + id + ',\'arrivato\',this)'));
    az.push(bottoneFotoPacco(x));
    if (x.codice && LINK_CORRIERE[x.corriere]) az.push('<a class="btn2" href="' + LINK_CORRIERE[x.corriere] + encodeURIComponent(x.codice) + '" target="_blank" rel="noopener">Segui su ' + esc(x.corriere) + '</a>');
    if (x.mail) az = az.concat(bottoniEmail(x, x.stato === 'ritiro' && (x.verso === 'in' || x.torna) ? 'Apri l\'email con il PIN' : 'Apri l\'email'));
    if (x.aMano) az.push(bt(x.auto ? 'Non è questo' : 'Cambia ordine', 'viaggioDi(' + id + ',null,this)'));
    az.push(bt('Nascondi', 'viaggioSegna(' + id + ',\'nascosto\',this)'));
  }
  if (x.no) az.unshift(bt('Cerca di nuovo quale pacco è', 'viaggioDi(' + id + ',null,this)'));
  var chi = [x.reso ? 'Reso' : '', x.conto, x.prezzo == null ? '' : euro(x.prezzo), x.corriere, x.codice].filter(String).map(esc).join(' · ');
  var html = '<div class="quando ' + s.col + '">' + esc(s.t) + '</div>' + lotto(x).html + (chi ? '<div class="det">' + chi + '</div>' : '') + (s.det ? '<div class="det">' + esc(s.det) + '</div>' : '') + (x.nota ? '<div class="det">' + esc(x.nota) + '</div>' : '') + (x.auto ? '<div class="det"><b>Collegato da solo</b></div>' : '') + (x.daEbay ? '<div class="det">Lo dice eBay</div>' : '') + (x.no ? '<div class="det">Hai detto che non è nessuno di quelli proposti</div>' : '');
  return '<div class="card viaggio" data-suolo="285-336" data-viaggio="' + esc(x.id) + '"><button data-k="stella" class="stella' + (x.stella ? ' on' : '') + '" aria-label="' + (x.stella ? 'Togli dai preferiti' : 'Metti nei preferiti') + '" aria-pressed="' + !!x.stella + '" onclick="viaggioSegna(' + id + ',\'stella\',this,' + !!x.stella + ')">' + (x.stella ? '★' : '☆') + '</button>' +
    conFotoPacco(x, html) + (x.nascosto ? '' : domandaPacco(x)) + '<div class="azioni">' + az.join('') + '</div></div>';
}
/** il codice non è di nessun ordine: decide Ruben */
function domandaPacco(x) {
  if (!x.cand.length) return '';
  var va = function (v) { return ' onclick="viaggioDi(\'' + escJs(x.id) + '\',\'' + escJs(v) + '\',this)"'; };
  return '<div class="domanda"><b>Quale pacco è?</b>' + x.cand.map(function (c) {   // foto, titolo, prezzo e data di ogni ordine possibile
    var L = lotto(c);
    return '<button class="scelta"' + va(c.id) + '>' + conSito(fotoPacco(c, 'm'), c.conto) + '<span><b>' + esc(L.titolo) + '</b>' + (L.n ? '<small>' + esc(L.nomi.join(', ') || 'L\'email non dice quali sono') + '</small>' : '') + '<small>' + [esc(c.conto), c.importo == null ? 'prezzo non indicato' : euro(c.importo), giornoPosta(c.data)].filter(String).join(' · ') + '</small></span></button>';
  }).join('') + '<div class="azioni"><button class="btn2"' + va('') + '>Nessuno di questi</button></div></div>';
}
function vPacchi() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b>Collegala da Impostazioni per vedere dove sono i pacchi.</div>';
  var v = dato('viaggio', function () { return conta('viaggio'); });
  if (!v) return erroreBox('viaggio', 'Cerco i pacchi…');
  fotoMieChiedi();
  var q = S.pacchiQ || '', cerca = '<label class="cerca">' + ICO.cerca + '<input id="qPacchi" type="search" enterkeyhint="search" autocomplete="off" placeholder="Cerca, anche i consegnati" aria-label="Cerca un pacco per codice o titolo" value="' + esc(q) + '" oninput="cercaPacchi(this.value)"></label>';
  if (q.length > 2) {
    var kq = 'viaggioQ:' + q.toLowerCase(), r = dato(kq, function () { return conta('viaggioCerca', { q: q }); });
    var gruppo = function (t, in_) { var l = r.lista.filter(function (x) { return (x.verso === 'in') === in_; }); return l.length ? sez(t, l.length) + l.map(cartaViaggio).join('') : ''; };
    return cerca + (!r ? erroreBox(kq, 'Cerco…') : '<div class="nota">' + plur(r.n, 'pacco trovato', 'pacchi trovati') + '</div>' + gruppo('In arrivo', true) + gruppo('Spediti', false) + (r.lista.length ? '' : '<div class="nota">Nessun pacco con questo codice o titolo.</div>') + (r.n > r.lista.length ? '<div class="nota">Sono i ' + r.lista.length + ' più recenti: scrivi qualcosa in più.</div>' : ''));
  }
  var in_ = v.arrivo.filter(daFarePacco).length, out = v.partenza.filter(daFarePacco).length;
  if (!S.pacchiLato) S.pacchiLato = out && !in_ ? 'out' : 'in';
  var arr = S.pacchiLato === 'in', mio = function (x) { return (x.verso === 'in') === arr; }, l = arr ? v.arrivo : v.partenza;
  var fare = l.filter(daFarePacco), fatti = l.filter(function (x) { return x.stato === 'consegnato'; }), via = l.filter(function (x) { return fare.indexOf(x) < 0 && fatti.indexOf(x) < 0; });
  var tp = arr ? [] : v.tempo || [], vc = (v.vecchi || []).filter(mio), pochi = S.viaggioVecchi ? vc : vc.slice(0, 5), nas = v.nascosti.filter(mio);
  var carte = function (t, c, f) { return c.length ? sez(t, c.length, f) + c.map(cartaViaggio).join('') : ''; };
  var lato = function (k, ico, t, c, f) { return '<button class="' + (S.pacchiLato === k ? 'on' : '') + '" aria-pressed="' + (S.pacchiLato === k) + '" onclick="S.pacchiLato=\'' + k + '\';disegna()">' + ICO[ico] + '<span><b>' + t + '</b><small>' + (f ? f + ' da fare su ' + c : plur(c, 'pacco', 'pacchi')) + '</small></span></button>'; };
  return cerca + vecchio('viaggio') + (v.errore ? '<div class="errore-box">La lettura delle email si è fermata: ' + esc(v.errore) + '</div>' : '') +
    (v.attiva ? '' : '<div class="nota">La lettura delle email dei pacchi è spenta.</div>') +
    '<div class="lati" role="group" aria-label="Quali pacchi">' + lato('in', 'giu', 'In arrivo', v.arrivo.length, in_) + lato('out', 'su', 'Spediti', v.partenza.length, out) + '</div>' +
    '<div data-k="lato-' + S.pacchiLato + '">' + (l.length ? '' : '<div class="vuoto"><b>' + (arr ? 'Nessun pacco in arrivo' : 'Nessun pacco spedito in viaggio') + '</b>' + (arr ? 'Gli acquisti compaiono qui dalle email.' : 'Quelli che spedisci compaiono qui finché non sono consegnati.') + '</div>') +
    carte(arr ? 'Da ritirare o riconoscere' : 'Da guardare', fare, true) + carte('In viaggio', via) + carte(arr ? 'Arrivati da poco' : 'Consegnati da poco', fatti) +
    (tp.length ? '<div class="riga-btn"><button class="btn2 largo-n" aria-expanded="' + !!S.viaggioTempo + '" onclick="S.viaggioTempo=!S.viaggioTempo;disegna()">' + (S.viaggioTempo ? 'Chiudi quelli spediti da tempo' : 'Spediti da tempo (' + tp.length + ')') + '</button></div>' + (S.viaggioTempo ? '<div class="nota">Partiti da più di due settimane, senza altre notizie dal corriere.</div>' + tp.map(cartaViaggio).join('') : '') : '') +
    (vc.length ? sez('Senza ordine, da chiudere', vc.length) + '<div class="nota">Pacchi finiti o fermi da tempo. Restano qui finché non dici di chi sono, li segni arrivati o li nascondi.</div>' + pochi.map(cartaViaggio).join('') +
      (vc.length > pochi.length ? '<button class="btn-testo" onclick="S.viaggioVecchi=true;disegna()">Mostra tutti (' + vc.length + ')</button>' : '') : '') +
    (nas.length ? '<button class="btn-testo" onclick="S.viaggioNascosti=!S.viaggioNascosti;disegna()">' + (S.viaggioNascosti ? 'Chiudi i nascosti' : 'Mostra i nascosti (' + nas.length + ')') + '</button>' + (S.viaggioNascosti ? nas.map(cartaViaggio).join('') : '') : '') + '</div>';
}
var tCercaPk = null;
function cercaPacchi(v) { clearTimeout(tCercaPk); tCercaPk = setTimeout(function () { S.pacchiQ = v.trim(); disegna(); }, 450); }
var VIAGGIO_LISTE = ['partenza', 'arrivo', 'tempo', 'nascosti', 'vecchi'];   // tempo: dalla 2027-01-03.8
function viaggioTutti() { var v = S.dati.viaggio || {}, r = S.pacchiQ && S.dati['viaggioQ:' + S.pacchiQ.toLowerCase()]; return [].concat.apply([], VIAGGIO_LISTE.map(function (k) { return v[k] || []; }).concat(r ? [r.lista] : [])); }
function viaggioTrova(id) { return viaggioTutti().filter(function (x) { return x.id === id; })[0] || null; }
/** la ricerca aperta si rifà dopo una scelta: i suoi pacchi possono non stare nelle altre liste */
function cercaRifai() { if (S.pacchiQ) { dimentica('viaggioQ:' + S.pacchiQ.toLowerCase()); disegna(); } }
function viaggioManda(azione, d) {
  return contaScrivi(azione, d).then(function (r) { ['viaggio', 'pacchi', 'contaOggi'].forEach(dimentica); cercaRifai(); disegna(); return r; });
}
function viaggioSegna(id, cosa, b, togli) {   // cambia subito: RITOCCO
  contaScrivi('viaggioSegna', { id: id, cosa: cosa, togli: !!togli }).then(cercaRifai).catch(errore);
  if (cosa === 'stella') return;
  if (togli) toast(cosa === 'nascosto' ? 'Rimesso in lista' : 'Rimesso tra quelli non arrivati');
  else toast(cosa === 'nascosto' ? 'Nascosto: lo ritrovi in fondo alla pagina' : 'Segnato arrivato: resta qui tre giorni', false, function () { viaggioSegna(id, cosa, null, true); });
}
function viaggioDi(id, ordine, b) {
  viaggioManda('viaggioDi', ordine === null ? { id: id, annulla: true } : { id: id, ordine: ordine }).then(function (r) { toast(r.collegato ? 'Collegato' : ordine === null ? 'Te lo chiedo di nuovo' : 'Va bene, non te lo chiedo più', false, ordine === '' ? function () { viaggioDi(id, null); } : null); }).catch(errore);
}
/** il pacco è arrivato: si segna e si apre Registra, Arrivo. I pezzi li scrive Ruben; nel Registro non cambia niente */
function viaggioArrivo(id, b) {
  var x = viaggioTrova(id); if (!x) return;
  contaScrivi('viaggioSegna', { id: id, cosa: 'arrivato', togli: false }).catch(errore);
  apriRegistra('arrivo', ''); toast('Scrivi i pezzi di «' + x.titolo.slice(0, 60) + '»');
}

function vConferma() {
  var st = dato('stato', function () { return api('stato'); });
  if (!st) return erroreBox('stato', 'Leggo il Registro…');
  var m = st.mov;
  if (!m.contaCollegata) return '<div class="vuoto"><b>Contabilità non collegata</b>Collegala una volta dalla pagina Movimenti sul computer.</div>';
  if (m.erroreRegistro) return '<div class="errore-box">Non riesco a leggere il Registro: ' + esc(m.erroreRegistro) + '</div>';
  if (!m.registro.length) return vecchio('stato') + '<div class="vuoto"><b>Niente da confermare</b>Le vendite fuori eBay e gli acquisti al mercatino scritti nel Registro compaiono qui.</div>';
  return vecchio('stato') + '<div class="nota">Righe del Registro ancora da scalare o da caricare nel Listone. Tocca per vedere i pezzi.</div>' +
    m.registro.map(function (o, i) {
      return voceRegistro(o, 'apriRegistro(' + i + ')');
    }).join('');
}
function voceRegistro(o, js) {
  return '<button class="voce" onclick="' + js + '">' + miniRegistro(o.descrizione, 'm') + '<span class="corpo"><span class="t1">' + esc(o.descrizione) + '</span>' +
    '<span class="t2">' + (o.tipo === 'arrivo' ? 'Acquisto · ' : '') + esc(o.data) + (o.marketplace ? ' · ' + esc(o.marketplace) : '') + (o.giaConfermata ? ' · modificata dopo la conferma' : '') + '</span></span>' +
    '<span class="chev">' + ICO.chev + '</span></button>';
}
function apriRegistro(i) {
  var o = S.dati.stato.mov.registro[i];
  if (o.tipo !== 'arrivo' && listoneLocale() && o.descrizione === arrTesto(arrRighe('ven'))) { venUsa(o); return; }   // scritta dal Magazzino e rimasta a metà: gli stessi pezzi, che escono anche dalla selezione
  S.registra = null;
  apriFoglio('<div class="caricamento">Leggo i pezzi…</div>');
  api('leggi', { tipo: o.tipo === 'arrivo' ? 'arrivo' : 'vendita', testo: o.descrizione, origine: o }).then(mostraProp).catch(function (e) { chiudiFoglio(); errore(e); });
}

// ---------- Dalle email (D1, dalla 2026-12-24.12) ----------
/* Proposte preparate da glory-posta leggendo le email di Vinted, Subito e Wallapop (azione posta della Contabilità). Niente va nel Registro senza un tocco qui.
 * Vendita: scrive la riga e poi apre la stessa conferma dei pezzi di "Da confermare". Acquisto: solo la riga (i pezzi si caricano con Arrivo). */
function vPosta() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b><a href="#impostazioni">Collegala da Impostazioni</a></div>';
  var x = dato('posta', function () { return conta('posta'); });
  if (!x) return erroreBox('posta', 'Leggo le proposte…');
  var h = vecchio('posta'); if (x.lista.some(function (p) { return p.cosa === 'acquisto'; })) fotoMieChiedi();
  if (x.errore) h += '<div class="errore-box">La lettura delle email si è fermata: ' + esc(x.errore) + '</div>';
  var auto = (x.auto || []).length ? '<h2 class="sez">Scritte da sole nel Registro</h2><p class="nota">Vendite degli ultimi 7 giorni che non sono Gormiti. Per correggerle: Numeri, Registro.</p>' + x.auto.map(function (a) {
    return '<div class="card auto" data-auto="' + esc(a.id) + '">' + conFotoVendita(a, '<div class="quando">' + esc(a.conto) + ' · ' + giornoPosta(a.data) + '</div>' + lotto(a).html + '<div class="det">Incasso ' + euro(a.importo) + ' · ' + esc(a.categoria) + '</div>') + '</div>';
  }).join('') : '';
  if (!x.lista.length) return h + rigaFotoNuova() + '<div class="vuoto"><b>Niente da decidere</b>' + (x.attiva ? 'Vendite e acquisti compaiono qui dalle email.' : 'La lettura delle email non è attiva.') + '</div>' + auto;
  var parte = function (titolo, cose) {
    var c = x.lista.map(function (p) { return cose.indexOf(p.cosa) >= 0 ? cartaPosta(p) : ''; }).join('');
    return c ? '<h2 class="sez">' + titolo + '</h2>' + c : '';
  };
  return h + parte('Vendite', ['vendita', 'annullata', 'problema', 'accredito']) + rigaFotoNuova() + parte('Acquisti', ['acquisto', 'rimborso']) + parte('Da guardare', ['guarda']) + auto;
}
function problemaPosta(p) { return p.conto === 'Subito' ? 'Il pacco non è stato consegnato e torna indietro.' : 'L\'acquirente ha aperto un problema.'; }
function giornoPosta(d) { return d ? d.slice(8, 10) + '/' + d.slice(5, 7) : ''; }
/** cosa dice il titolo di un lotto di Gormiti */
function indizioPosta(x) { var l = []; if (x.pezzi) l.push(plur(x.pezzi, 'pezzo', 'pezzi')); if (x.serie) l.push(x.serie + 'ª serie'); return l.length ? 'il titolo dice ' + l.join(', ') + '.' : 'il titolo non dice quanti sono.'; }
/** pezzi scritti: separati da virgola o a capo, "x2" o "2x" vale due */
function contaScritti(t) { return t.split(/[,;\n]+/).filter(function (s) { return s.trim(); }).reduce(function (n, s) { var q = s.match(/(?:^|\s)x\s?(\d{1,2})(?:\s|$)/i) || s.match(/(?:^|\s)(\d{1,2})\s?x(?:\s|$)/i); return n + (q ? Number(q[1]) : 1); }, 0); }
/** la lista cambia mentre altre scelte sono in coda: i bottoni portano la chiave della proposta, non la posizione */
function chiavePosta(p) { return [p.id, p.cosa, p.rimborso || ''].join('|'); }
function postaDi(k) {
  var p = ((S.dati.posta || {}).lista || []).filter(function (x) { return chiavePosta(x) === k; })[0];
  if (!p) { toast('Questa proposta non c\'è più'); disegna(); }
  return p;
}
function cartaPosta(p) {
  var i = '\'' + escJs(chiavePosta(p)) + '\'';
  var bt = function (testo, js, cls, tieni) { return '<button class="btn2' + (cls ? ' ' + cls : '') + '"' + (tieni ? ' data-tieni="' + esc(tieni) + '"' : '') + ' onclick="' + js + '">' + testo + '</button>'; };
  var testa_ = function (html) { return p.cosa === 'guarda' ? html : p.cosa === 'acquisto' ? conFotoPacco(Object.assign({}, p, { titolo: p.titolo || p.descrizione, ordine: p.id }), html) : conFotoVendita(Object.assign({}, p, { titolo: p.titolo || p.descrizione }), html); };   // da guardare: non c'è un articolo sicuro
  var carta = function (su, colore, titolo, det, azioni) {
    return '<div class="card posta" data-posta="' + esc(p.id) + '">' + testa_('<div class="quando ' + (colore || '') + '">' + esc(su) + '</div>' + lotto(p.cosa === 'guarda' || p.passo === 'pezzi' ? {} : p, titolo).html +
      det.filter(Boolean).map(function (t) { return '<div class="det">' + t + '</div>'; }).join('')) + '<div class="azioni">' + azioni.filter(Boolean).join('') + '</div></div>';
  };
  var testa = p.conto + ' · ' + giornoPosta(p.data), scarta = bt('Scarta', 'postaScarta(' + i + ',this)', 'pericolo', 'scarta' + p.id);
  if (p.cosa === 'guarda') {
    var e = p.evs[p.evs.length - 1] || {}, soldi = e.rimborso || e.totale || e.prezzo;
    return carta(testa, 'ambra', p.oggetto, [esc(p.motivo), soldi ? euro(soldi) + (e.trans ? ', transazione ' + esc(e.trans) : '') : ''],
      p.cand.map(function (c, j) { return bt('È di: ' + esc(lotto(c).titolo) + ', ' + giornoPosta(c.data) + (c.importo != null ? ', ' + euro(c.importo) : ''), 'postaOrdine(' + i + ',' + j + ')'); })
        .concat([(e.tipo === 'ricevuta' || e.tipo === 'rimborso') && soldi ? bt('Scrivi la riga…', 'postaAMano(' + i + ')') : '', bt('Visto', 'postaSegna(' + i + ',\'visto\')', 'pieno')]));
  }
  if (p.cosa === 'problema') return carta(testa + ' · in sospeso', 'rosso', p.titolo, [problemaPosta(p) + ' È già nel Registro (' + euro(p.importo) + '): per ora non cambia niente.'], [bt('Visto', 'postaSegna(' + i + ',\'problema\')', 'pieno')]);
  if (p.cosa === 'accredito') return carta(testa, 'rosso', p.titolo, ['Accreditati ' + euro(p.accredito) + ' invece di ' + euro(p.importo) + '. Nel Registro c\'è ' + euro(p.importo) + ': se serve correggila in Conti.'], [bt('Visto', 'postaSegna(' + i + ',\'accredito\')', 'pieno')]);
  if (p.cosa === 'annullata') {
    if (p.passo === 'pezzi') return carta(testa + ' · annullata', 'rosso', p.registro.descrizione, ['Riga cancellata dal Registro. Se avevi scalato i pezzi, ora rimettili nel Listone.'],
      [bt('Rimetti i pezzi', 'postaRimetti(' + i + ')', 'pieno'), bt('Niente da rimettere', 'postaSegna(' + i + ',\'pezzi\')')]);
    return carta(testa + ' · annullata', 'rosso', p.titolo, [p.uguali > 1 ? 'Nel Registro ci sono ' + p.uguali + ' righe uguali «' + esc(p.registro.descrizione) + '»: cancella quella giusta in Conti, poi tocca qui.' : p.dove ? 'È nel Registro: "' + esc(p.dove.descrizione) + '", ' + euro(p.importo) + '.' : 'Non trovo più la riga "' + esc(p.registro.descrizione) + '" nel Registro.'],
      p.dove ? [bt('Cancella la riga', 'postaTogli(' + i + ',this)', 'pericolo', 'togli' + p.id)] : [bt('L\'ho già tolta io', 'postaTogli(' + i + ',this,true)')]);
  }
  var righe = [], su = testa, col = '';
  if (p.cosa === 'vendita') {
    righe.push('Incasso ' + euro(p.importo));
    if (p.accredito != null) righe.push('<b>Attenzione:</b> ' + esc(p.conto.replace(/ 2$/, '')) + ' ha accreditato ' + euro(p.accredito));
    if (p.sospesa) { su += ' · in sospeso'; col = 'rosso'; righe.push(problemaPosta(p) + ' Aspetta che si chiuda.'); }
  } else if (p.cosa === 'acquisto') {
    righe.push(p.daScrivere ? 'Quanto hai pagato lo scrivi tu: l\'email di ' + esc(p.conto) + ' non lo dice' : 'Costo ' + euro(p.importo) + ' + spese ' + euro(p.spese) + ' = ' + euro(p.totale) + ' · ' + (p.categoria ? esc(p.categoria) : 'categoria da scegliere'));
    p.rimborsi.forEach(function (r) { righe.push('Rimborsati ' + euro(r.importo) + ' il ' + giornoPosta(r.data) + ': la riga del rimborso arriva dopo la conferma'); });
  } else {
    righe.push('Rimborso ricevuto di ' + euro(p.importo) + ' su ' + euro(p.totale));
    if (p.secondo) righe.push('<b>Attenzione:</b> è il secondo rimborso di questo ordine, controlla che non sia lo stesso.');
  }
  if (p.daSola) righe.push(p.daSola === 'ora' ? 'Si scrive da sola nel Registro entro un\'ora.' : 'Si scrive da sola nel Registro quando arriva l\'etichetta.');
  if (p.indizio) righe.push('<b>Mancano i pezzi:</b> ' + indizioPosta(p.indizio));
  if (p.nota) righe.push(esc(p.nota.charAt(0).toUpperCase() + p.nota.slice(1)));
  if (p.forse) return carta(su, 'ambra', p.descrizione, righe.concat(['<b>' + (p.conto === 'Wallapop' ? 'Stesso acquirente e stesso articolo' : 'Stesso articolo') + ' di una vendita del ' + giornoPosta(p.forse.data) + ' (' + euro(p.forse.importo) + '). Questa la sostituisce?</b>']),
    [bt('Sì, vale solo questa', 'postaSostituisce(' + i + ',this)', 'pieno'), bt('No, sono due vendite', 'postaSegna(' + i + ',\'altra\')')]);
  var s = (p.simili || []);
  if (s.length) return carta(su, 'ambra', p.descrizione, righe.concat(['<b>Nel Registro c\'è già una riga simile. È la stessa?</b>']),
    s.map(function (r, j) { return bt('Sì: ' + esc(r.descrizione) + ', ' + giornoPosta(r.data) + ', ' + euro(r.importo), 'postaCollega(' + i + ',' + j + ')'); })
      .concat([bt('No, è un\'altra', 'postaConferma(' + i + ',true)'), scarta]));
  return carta(su, col, p.descrizione, righe, [bt(p.sospesa ? 'Registra lo stesso' : p.daSola ? 'Scrivi adesso' : p.indizio ? 'Scrivi i pezzi' : 'Conferma', 'postaConferma(' + i + ')', p.sospesa || p.daSola ? '' : 'pieno'), p.cosa === 'vendita' ? '' : bt('Modifica', 'apriPosta(' + i + ')'), p.cosa === 'acquisto' ? bottoneFoto(p.id, p.titolo || p.descrizione, p.foto) : '', scarta]);
}
/** dopo ogni scelta si rileggono le proposte */
function postaManda(azione, d) { return contaScrivi(azione, d).then(function (r) { dimentica('posta'); dimentica('contaOggi'); return r; }, function (e) { dimentica('posta'); throw e; }); }
/** ridà true se è riuscita. «Visto» sparisce subito: RITOCCO */
function postaSegna(k, cosa, altro) {
  var p = postaDi(k); if (!p) return Promise.resolve(false);
  var d = Object.assign({ id: p.id, cosa: cosa, rimborso: p.rimborso }, altro || {});
  return (cambiaSubito('postaSegna', d) ? contaScrivi : postaManda)('postaSegna', d).then(function () { disegna(); return true; }, function (e) { disegna(); errore(e); return false; });
}
function postaOrdine(k, j) {
  var p = postaDi(k); if (!p) return;
  postaSegna(k, 'ordine', { ordine: p.cand[j].id }).then(function (si) { if (si) toast('Collegata: l\'ordine si aggiorna alla prossima lettura delle email, entro un\'ora'); });
}
function armaPosta(b, chiave, testo) {   // secondo tocco per le scelte che non si annullano
  if (S.armato === chiave) { S.armato = null; if (b._disarma) b._disarma(); return true; }
  var prima = b.textContent, cls = b.className;
  S.armato = b._arma = chiave; b.className = cls.replace(/pieno|pericolo/, '') + ' armato'; b.textContent = testo;
  b._disarma = function () { b._disarma = b._arma = null; b.className = cls; b.textContent = prima; if (b._poi) { aggiornaUno(b, b._poi); b._poi = null; } };
  setTimeout(function () { if (S.armato === chiave) S.armato = null; if (b._disarma && S.armato !== chiave) b._disarma(); }, 4000);
  return false;
}
function postaSostituisce(i, b) {
  var p = postaDi(i); if (!p) return;
  if (!armaPosta(b, 'sost' + p.id, 'Tocca di nuovo per sostituirla')) return;
  postaManda('postaSegna', { id: p.id, cosa: 'sostituisce' }).then(function (r) {
    dimentica('pacchi'); disegna();
    toast(r.avviso ? 'Nel Registro c\'è ancora ' + euro(r.avviso.prima) + ' invece di ' + euro(r.avviso.adesso) + ': correggila in Conti' : r.scritta ? 'Fatto: vale la riga che c\'è già nel Registro' : 'Fatto: resta solo questa', !!r.avviso);
  }).catch(errore);
}
function postaScarta(i, b) { if (armaPosta(b, 'scarta' + i.split('|')[0], 'Tocca di nuovo per scartare')) postaSegna(i, 'scarta'); }
function postaCollega(i, j) {
  var p = postaDi(i); if (!p) return;
  var r = p.simili[j];
  postaManda('postaCollega', { id: p.id, rimborso: p.rimborso, scheda: r.scheda, riga: r.riga, descrizione: r.descrizione }).then(function () { disegna(); toast('Collegata alla riga che avevi già scritto'); }).catch(errore);
}
function postaConferma(i, nuova) {
  var p = postaDi(i); if (!p) return;
  if (p.cosa === 'vendita' || p.daScrivere || !p.categoria) apriPosta(i, nuova); else postaInvia(p, { nuova: nuova });
}
function apriPosta(i, nuova) {
  var p = postaDi(i); if (!p) return;
  var sc = p.scelte || {};
  S.postaMod = { p: p, nuova: !!nuova, descrizione: p.indizio ? '' : sc.descrizione || p.descrizione, categoria: sc.categoria || p.categoria || '', importo: sc.importo || '', spese: sc.spese || '' };
  disegnaPosta();
}
function disegnaPosta() {
  var m = S.postaMod, p = m.p, ca = dato('categorie', function () { return conta('categorie'); });
  var cats = (ca ? ca.categorie.map(function (x) { return x[0]; }) : ['Gormiti', 'Ben 10', 'Bakugan', 'Skylanders']).slice(0, 10); if (m.categoria && cats.indexOf(m.categoria) < 0) cats.push(m.categoria);
  var h = (p.indizio ? '<p class="nota" style="margin:0 0 6px"><b>' + esc(p.descrizione) + '</b><br>' + indizioPosta(p.indizio).replace(/^il/, 'Il') + ' Scrivi personaggi e serie.</p>' : '') +
    '<label class="lab" for="poDesc">' + (p.indizio ? 'Pezzi venduti' : 'Descrizione') + '</label><textarea class="campo" id="poDesc" placeholder="' + (p.indizio ? 'gheos 1s, noctis 3s, magor carta' : '') + '">' + esc(m.descrizione) + '</textarea>' +
    (p.daScrivere ? '<label class="lab" for="poImp">Costo dell\'articolo (€)</label><input class="campo" id="poImp" inputmode="decimal" value="' + esc(m.importo) + '">' +
      '<label class="lab" for="poSpese">Spedizione e commissioni (€)</label><input class="campo" id="poSpese" inputmode="decimal" value="' + esc(m.spese) + '">' : '') +
    '<label class="lab">Categoria</label><div class="chips" id="poCat">' + cats.map(function (c, j) { return '<button class="chip' + (c === m.categoria ? ' on' : '') + '" onclick="catPosta(this.textContent)">' + esc(c) + '</button>'; }).join('') + '</div>' +
    '<p class="aiuto">' + esc(p.conto) + ', ' + giornoPosta(p.data) + '. ' + (p.cosa === 'acquisto' ? (p.daScrivere ? '' : 'Costo ' + euro(p.importo) + ', spese ' + euro(p.spese) + '. ') + 'I pezzi si caricano dopo, con Arrivo, quando il pacco c\'è.' :
      p.cosa === 'rimborso' ? 'Rimborso di ' + euro(p.importo) + '.' : 'Incasso ' + euro(p.importo) + '. Se sono Gormiti scrivi i pezzi come fai di solito (es. gheos 1s, noctis carta): dopo controlli cosa si scala.') + '</p>' +
    '<button class="btn largo" id="poSalva" style="margin-top:16px" onclick="salvaPosta()">Scrivi nel Registro</button>' +
    (p.indizio ? '<button class="btn-testo" id="poTitolo" onclick="salvaPosta(true)">Scrivi l\'incasso adesso, i pezzi dopo</button>' : '');
  apriFoglio(h, { vendita: 'Vendita', acquisto: 'Acquisto', rimborso: 'Rimborso' }[p.cosa] + ' ' + esc(p.conto));
}
function campiPosta() { ['poImp', 'poSpese'].forEach(function (id) { var e = document.getElementById(id); if (e) S.postaMod[id === 'poImp' ? 'importo' : 'spese'] = e.value.trim(); }); }
function catPosta(c) { campiPosta(); S.postaMod.descrizione = document.getElementById('poDesc').value; S.postaMod.categoria = c; disegnaPosta(); }
function salvaPosta(dopo) {   // dopo: riga col titolo dell'annuncio, i pezzi restano in Da confermare
  var m = S.postaMod, d = dopo ? m.p.descrizione : document.getElementById('poDesc').value.trim(), ind = m.p.indizio;
  if (codaLeggi().some(function (x) { return x.a === 'postaScrivi' && x.d.id === m.p.id && (x.d.rimborso || '') === (m.p.rimborso || ''); })) { toast('È già in coda'); return; }
  if (!d) { sbagliato('poDesc', ind ? 'Scrivi i pezzi, oppure tocca «i pezzi dopo»' : 'Scrivi la descrizione', pieno); return; }
  if (!dopo && ind && ind.pezzi && /gormit/i.test(m.categoria) && contaScritti(d) !== ind.pezzi && !armaPosta(document.getElementById('poSalva'), 'pz' + m.p.id, 'Il titolo dice ' + ind.pezzi + ', ne hai scritti ' + contaScritti(d) + ': tocca di nuovo')) return;
  campiPosta();
  if (m.p.daScrivere && !m.importo) { sbagliato('poImp', 'Scrivi quanto hai pagato', pieno); return; }
  if (!m.categoria) { sbagliato('poCat', 'Scegli la categoria', function () { return S.postaMod.categoria; }); return; }
  if (m.p.daScrivere) { m.p.scelte = { descrizione: d, categoria: m.categoria, importo: m.importo, spese: m.spese }; }
  postaInvia(m.p, { descrizione: d, categoria: m.categoria, nuova: m.nuova, dopo: !!dopo });
}
function postaInvia(p, d) {
  var sc = p.daScrivere && p.scelte || {};
  postaManda('postaScrivi', { id: p.id, rimborso: p.rimborso, descrizione: d.descrizione || p.descrizione, categoria: d.categoria || p.categoria, nuova: !!d.nuova, forza: !!p.sospesa, importo: sc.importo, spese: sc.spese }).then(function (r) {
    if (r.simili) { p.simili = r.simili; if (fogloAperto()) chiudiFoglio(); disegna(); toast('Nel Registro c\'è già una riga simile: dimmi se è la stessa', true); return; }
    contiCambiati(); dimentica('stato');
    var scritta = 'scritt' + (p.cosa === 'rimborso' ? 'o' : p.cosa === 'acquisto' ? 'o' : 'a') + ' nel Registro (' + r.scheda + ', riga ' + r.riga + ')';
    if (d.dopo || p.cosa !== 'vendita' || !/gormit/i.test(r.categoria)) {
      if (p.cosa === 'acquisto' && !p.foto && !(S.dati.fotoAcquisti && S.dati.fotoAcquisti[p.id])) S.fotoDopo = { id: p.id, titolo: p.titolo || p.descrizione };   // la foto è facoltativa: solo una riga in Dalle email
      if (fogloAperto()) chiudiFoglio(); disegna();
      toast({ vendita: 'Vendita ', acquisto: 'Acquisto ', rimborso: 'Rimborso ' }[p.cosa] + scritta + (d.dopo ? '. I pezzi li confermi da Da confermare' : '')); return;
    }
    // Gormiti: subito la conferma dei pezzi. Se si chiude senza confermare, la riga resta in Da confermare
    S.registra = null; apriFoglio('<div class="caricamento">Leggo i pezzi…</div>');
    return api('registroRiga', { scheda: r.scheda, riga: r.riga }).then(function (o) {
      if (!o) { chiudiFoglio(); disegna(); toast('Vendita ' + scritta); return; }
      return api('leggi', { tipo: 'vendita', testo: o.descrizione, origine: o }).then(mostraProp);
    }).catch(function () { chiudiFoglio(); disegna(); toast('Vendita ' + scritta + ': i pezzi li confermi da Da confermare', true); });
  }).catch(function (e) { disegna(); errore(e); });
}
/** vendita annullata già nel Registro: 1) cancella la riga, 2) rimette i pezzi. Se la riga era ancora in Da confermare i pezzi non erano stati scalati */
function postaTogli(i, b, gia) {
  var p = postaDi(i); if (!p) return;
  if (!gia && !armaPosta(b, 'togli' + p.id, 'Tocca di nuovo per cancellare')) return;
  finche(b, '', function () {
    return (p.dove && /gormit/i.test(p.registro.categoria) ? api('registroRiga', { scheda: p.dove.scheda, riga: p.dove.riga }) : Promise.resolve(null)).then(function (o) {
      var d = { id: p.id, giaTolta: !!gia }; if (o) d.pezzi = false;
      return postaManda('postaTogli', d);
    });
  }).then(function (r) {
    contiCambiati(); dimentica('stato'); disegna();
    toast((gia ? 'Segnata.' : 'Riga cancellata.') + (r.pezzi ? ' Ora i pezzi: rimettili nel Listone' : ''));
  }).catch(errore);
}
function postaRimetti(i) {
  var p = postaDi(i); if (!p) return;
  S.registra = null; apriFoglio('<div class="caricamento">Leggo i pezzi…</div>');
  api('leggi', { tipo: 'arrivo', testo: p.registro.descrizione }).then(function (x) { S.postaPezzi = p.id; mostraProp(x); }).catch(function (e) { chiudiFoglio(); errore(e); });
}
function postaAMano(i) {
  var p = postaDi(i); if (!p) return;
  var e = p.evs[p.evs.length - 1], it = function (n) { return n ? String(Math.round(n * 100) / 100).replace('.', ',') : ''; };
  apriNuovaRiga(e.tipo === 'rimborso' ? { tipo: 'Rimborso', marketplace: p.conto, importo: it(e.rimborso), descrizione: 'Rimborso: ' + e.titoli.join(', '), data: p.data }
    : { tipo: 'Acquisto', marketplace: p.conto, importo: it(e.prezzo), spese: it(e.totale - e.prezzo), descrizione: e.titoli.join(', '), data: p.data });
}

// ---------- foglio dal basso ----------
function fogloAperto() { return document.getElementById('foglio').className.indexOf('aperto') >= 0; }
function apriFoglio(html, titolo) {
  var f = document.getElementById('foglio');
  var tutto = '<div class="maniglia"><span></span></div><div class="f-testa"><div class="tit"><h2>' + (titolo || 'Un momento') + '</h2></div><button class="icona" onclick="indietro()" aria-label="Chiudi">' + ICO.x + '</button></div><div class="f-corpo">' + html + '</div>';
  if (fogloAperto() && S.foglio === titolo) aggiornaVista(f, tutto); else f.innerHTML = tutto;   // stessa finestra ridisegnata: restano il cursore e il punto in cui si era
  if (!fogloAperto() || S.foglio !== titolo) glory('foglio', titolo || ' ');
  S.foglio = titolo; riblocca(); document.getElementById('registra').setAttribute('aria-expanded', titolo === 'Registra');   // il «+» ruota in ×
  if (!fogloAperto()) {
    history.pushState({ v: (history.state && history.state.v || 0) + 1, foglio: 1 }, '', location.hash);
    document.getElementById('velo').className = 'velo aperto'; f.className = 'foglio aperto'; document.body.style.overflow = 'hidden';
    S.fotoDa = S.toccata && { riga: S.toccata, titolo: titolo }; volaFoto(true);
  }
}
function indietro() { if (fogloAperto()) torna(); }
function chiudiFoglio(daIndietro) {
  if (!daIndietro && fogloAperto() && history.state && history.state.foglio) { torna(); return; }
  document.getElementById('registra').setAttribute('aria-expanded', false);
  glory('foglio', ''); volaFoto(false); S.prop = null; S.postaPezzi = null; S.regAnt = null;
  document.getElementById('velo').className = 'velo'; document.getElementById('foglio').className = 'foglio'; document.body.style.overflow = '';
}

/** la finestra segue il dito dalla testata: oltre il 30% o con un gesto veloce si chiude, per la stessa strada della X e di Indietro */
(function () {
  var f = document.getElementById('foglio'), v = document.getElementById('velo'), chi = null, y0, t0, dy;
  function lascia() { f.style.transition = f.style.transform = v.style.transition = v.style.opacity = ''; }
  f.addEventListener('pointerdown', function (e) {
    if (chi !== null || e.pointerType === 'mouse' || suPC() || !e.target.closest('.maniglia, .f-testa') || e.target.closest('button, a')) return;
    chi = e.pointerId; y0 = e.clientY; t0 = performance.now(); dy = 0; try { f.setPointerCapture(chi); } catch (x) {}
  });
  f.addEventListener('pointermove', function (e) {
    if (e.pointerId !== chi) return;
    dy = Math.max(0, e.clientY - y0); f.style.transition = v.style.transition = 'none';
    f.style.transform = 'translateY(' + dy + 'px)'; v.style.opacity = Math.max(0, 1 - dy / f.offsetHeight);
  });
  var fine = function (e) {
    if (e.pointerId !== chi) return;
    chi = null; f.style.transition = v.style.transition = '';
    if (e.type === 'pointerup' && fogloAperto() && (dy > f.offsetHeight * .3 || dy > 40 && dy / (performance.now() - t0) > .6)) { window.addEventListener('popstate', lascia, { once: true }); indietro(); }
    else lascia();
  };
  f.addEventListener('pointerup', fine); f.addEventListener('pointercancel', fine);
})();

// ---------- tirare giù per aggiornare: Oggi, Da spedire, Magazzino, solo dalla cima ----------
function aggiornaQui() {
  scordaErrori();
  if (S.vista === 'oggi') { ['oggi', 'daSpedire', 'contaOggi', 'pacchi'].forEach(dimentica); S.notif.quando = 0; disegna(); }
  else if (S.vista === 'vendite') { ['pacchi', 'contaOggi'].forEach(dimentica); aggiornaPacchi(); disegna(); }
  else { dimentica('stato'); listoneLocale(true); disegna(); }
}
(function () {
  var t = document.createElement('div'), y0 = null, x0, dy = 0; t.id = 'tira'; t.setAttribute('aria-hidden', 'true'); t.innerHTML = '<span></span>'; document.body.appendChild(t);
  function via() { y0 = null; dy = 0; t.className = ''; t.style.transform = ''; }
  document.addEventListener('touchstart', function (e) {
    y0 = null; if (e.touches.length > 1 || window.scrollY > 0 || fogloAperto() || !CFG.base || t.className === 'gira' || e.target.closest('input, textarea, .scorri, [data-tieni], .tabbar')) return;
    if (!(S.vista === 'oggi' || S.vista === 'magazzino' && !S.sotto || S.vista === 'vendite' && /^(spedire)?$/.test(S.sotto || ''))) return;
    y0 = e.touches[0].clientY; x0 = e.touches[0].clientX; dy = 0;
  }, { passive: true });
  document.addEventListener('touchmove', function (e) {
    if (y0 === null) return;
    var d = e.touches[0].clientY - y0;
    if (window.scrollY > 0 || e.touches.length > 1 || !dy && (d < 0 || Math.abs(e.touches[0].clientX - x0) > d)) { via(); return; }   // sta scorrendo la pagina o le schede
    dy = Math.max(1, d); t.className = dy > 110 ? 'su pronto' : 'su'; t.style.transform = 'translateY(' + Math.min(80, dy * .6) + 'px)';
  }, { passive: true });
  document.addEventListener('touchend', function () {
    if (y0 === null) return;
    if (dy <= 110) { via(); return; }
    y0 = null; dy = 0; t.className = 'gira'; t.style.transform = ''; vibraTocco(); aggiornaQui();
    var giri = 0; setTimeout(function fine() { if (S.inCorso && giri++ < 100) setTimeout(fine, 200); else via(); }, 500);
  });
  document.addEventListener('touchcancel', function () { if (y0 !== null) via(); });
})();

// ---------- anteprima dei pezzi (stesse regole della pagina Movimenti) ----------
function mostraProp(p) {
  S.prop = p;
  var arr = p.tipo === 'arrivo', o = p.origine, R = S.registra, f = document.getElementById('foglio');
  var titolo = R ? 'Vendita ' + esc(R.marketplace) : o ? (arr ? 'Acquisto del ' : 'Vendita ' + esc(o.marketplace || '') + ' del ') + esc(o.data) : (arr ? 'Arrivo' : 'Vendita');
  var sottot = p.griglia && arr ? 'Scelti nel Magazzino. Ecco dove vanno' : R ? (p.griglia ? 'Scelti nel Magazzino' : 'Hai scritto "' + esc(R.testo) + '"') + ', incasso ' + euro(R.incasso) : o ? 'Nel Registro hai scritto "' + esc(o.descrizione) + '"' : 'Hai scritto "' + esc(p.testo) + '"';
  var h = '<div class="maniglia"><span></span></div><div class="f-testa"><div class="tit"><h2>' + titolo + '</h2><div class="orig">' + sottot + '</div></div>' +
    '<button class="icona" onclick="indietro()" aria-label="Chiudi">' + ICO.x + '</button></div><div class="f-corpo" id="fcorpo">';
  if (p.cambiato) h += '<div class="banner">' + esc(p.cambiato) + '</div>';
  (p.avvisi || []).forEach(function (a, i) {
    if (!a.attivo) return;
    if (a.errore) h += '<div class="avv errore">' + esc(a.testo) + '</div>';
    else if (!a.blocca) h += '<div class="avv info">' + esc(a.testo) + '</div>';
    else h += '<button class="avv" onclick="setAvv(' + i + ')"><span class="spunta' + (a.visto ? ' on' : '') + '">' + ICO.ok + '</span><span>' + esc(a.testo) + '</span></button>';
  });
  if (p.ignorate && p.ignorate.length) h += '<div class="avv info">Parole non usate: ' + p.ignorate.map(esc).join(', ') + '</div>';
  h += p.righe.map(function (x, i) { return pezzo(x, i, arr); }).join('');
  h += '<p class="aiuto">Tocca la spunta per togliere un pezzo. Dopo la conferma eBay si aggiorna da solo entro 15 minuti.</p></div>';
  var nPezzi = p.righe.filter(function (x) { return x.includi && x.dopo; }).reduce(function (s, x) { return s + (x.qta || 1); }, 0);
  var motivo = p.bloccanti ? (p.bloccanti === 1 ? 'Resta 1 punto da sistemare' : 'Restano ' + p.bloccanti + ' punti da sistemare') : (!p.nMov ? 'Nessun pezzo del Listone' : '');
  var quanti = plur(nPezzi, 'pezzo', 'pezzi');
  h += '<div class="f-piede">' + (motivo ? '<div class="riassunto blocco">' + esc(motivo) + '</div>' : R ? '<div class="riassunto">Scrive anche la riga nel Registro</div>' : p.griglia ? '<div class="riassunto">' + (arr ? arrDove(p) : 'Usa la riga già nel Registro, senza scriverne un\'altra') + '</div>' : '') +
    scorri('applica', (arr ? 'Carica ' : 'Scala ') + quanti, 'Scorri per ' + (arr ? 'caricare ' : 'scalare ') + quanti, 'applica()', !p.pronta) +
    (o && !p.griglia ? '<button class="btn-testo" id="ignora" onclick="ignora()">' + (arr ? 'Niente da caricare' : 'Niente da scalare') + '</button>' : '') +
    (R && !p.griglia ? '<button class="btn-testo" id="soloReg" onclick="soloRegistro()">Solo nel Registro, niente da scalare</button>' : '') + '</div>';
  if (!fogloAperto()) apriFoglio('');
  aggiornaVista(f, h); S.foglio = null; riblocca();
}
function pezzo(x, i, arr) {
  var pers = x.cosa === 'pers', tel = !suPC(), sp = '<button data-k="includi" class="spunta' + (x.includi ? ' on' : '') + '" aria-label="Includi" onclick="setRiga(' + i + ',\'includi\',' + !x.includi + ')">' + ICO.ok + '</button>', certo = x.stato !== 'scegli' && x.stato !== 'errore';
  var foto = function (cls) { return miniPezzo(x.scheda || x.sh || '', x.nome, { popolo: c && c.popolo, carta: !pers, cls: cls, bw: !pers && fotoBw(x.scritto) }); };   // telefono: foto grande a sinistra, spunta sotto la quantità
  var c = x.stato === 'ok' || x.ok ? pezzoCerto(x.scheda, x.nome, x.serie) : null;
  var h = '<div class="pz' + (tel ? ' tel' : '') + (x.includi ? '' : ' escluso') + '">' + (tel ? certo ? foto('g') : '' : sp) + '<div class="p-corpo">';
  if (x.stato === 'scegli') {
    h += '<div class="nome">' + esc(x.scritto) + '</div><div class="serie">' + esc(x.msg || 'Quale?') + '</div><div class="opzioni">' +
      x.opzioni.map(function (op, j) {
        return '<button class="opz' + (String(x.scelta) === String(j) ? ' on' : '') + '" onclick="setRiga(' + i + ',\'scelta\',\'' + j + '\')">' + esc(op.nome) + ' <span class="s">· ' + esc(op.serie) + '</span></button>';
      }).join('') + '</div>';
  } else if (x.stato === 'errore') {
    h += '<div class="nome">' + esc(x.scritto) + '</div>';
  } else {
    h += '<div class="pz-testa">' + (tel ? '' : foto('pic')) + '<div class="nome">' + dueNomi(c, x.nome, x.serie, (!pers && fotoBw(x.scritto) ? '<span class="eb">B/W, errore di stampa</span>' : '') + (x.signore && pers ? '<span class="signore">Signore</span>' : '')) + '</div></div>' +
      '<div class="serie">' + (pers ? 'Personaggio' : 'Solo la carta') + (x.rotto ? ', rotto' : x.sigillato ? ', sigillato' : '') + '</div>' +
      (x.scritto && norm(x.scritto) !== norm(x.nome) ? '<div class="scritto">hai scritto "' + esc(x.scritto) + '"</div>' : '');
  }
  if (tel && x.prima && x.dopo) {
    var da = function (t, k) { return t + ' da ' + x.prima[k] + ' a <b>' + x.dopo[k] + '</b>'; };
    h += '<div class="freccia">' + (pers ? da('In tutto', 'tot') + ', ' + da('Roma', 'roma') : da('Carte', 'carta')) + '</div>';
  }
  if (x.err && x.includi) h += '<div class="msg-err">' + esc(x.err) + '</div>';
  if (x.info && x.includi) h += '<div class="msg-info">' + esc(x.info) + '</div>';
  var d = x.dest || {}, seg = arr ? '+' : '−', chips = '';
  var tasti = !arr && pers && !x.rotto && !x.sigillato && x.stato !== 'errore' && x.stato !== 'scegli';
  if (d.roma && !tasti) chips += '<span class="tag-d">Roma ' + seg + d.roma + '</span>';
  if (d.prato && !tasti) chips += '<span class="tag-d">Prato ' + seg + d.prato + '</span>';
  if (d.cesto) chips += '<span class="tag-d">Cesto +' + d.cesto + '</span>';
  if (d.note) chips += '<span class="tag-d">Note +' + d.note + '</span>';
  if (tasti) {
    chips += '<button class="pill-b' + (!x.daPrato ? ' on' : '') + '" onclick="setRiga(' + i + ',\'daPrato\',false)">Da Roma</button>' +
      '<button class="pill-b' + (x.daPrato ? ' on' : '') + '" onclick="setRiga(' + i + ',\'daPrato\',true)">Da Prato</button>';
  }
  if (arr && x.puoRoma) {   // la prima copia va in collezione (dalla 2027-01-03.9): qui si cambia
    chips += '<button class="pill-b' + (!x.aRoma ? ' on' : '') + '" aria-pressed="' + !x.aRoma + '" onclick="setRiga(' + i + ',\'aRoma\',false)">In collezione</button>' +
      '<button class="pill-b' + (x.aRoma ? ' on' : '') + '" aria-pressed="' + !!x.aRoma + '" onclick="setRiga(' + i + ',\'aRoma\',true)">Metti a Roma</button>';
  }
  if (chips && x.includi) h += '<div class="dove">' + chips + '</div>';
  var tog = '';
  if (x.stato === 'controlla') tog += '<button class="pill-b' + (x.ok ? ' on' : '') + '" onclick="setRiga(' + i + ',\'ok\',' + !x.ok + ')">È giusto</button>';
  if (!arr && (x.rotto || x.sigillato)) tog += '<button class="pill-b' + (x.forza ? ' on' : '') + '" onclick="setRiga(' + i + ',\'forza\',' + !x.forza + ')">Scala comunque</button>';
  if (tog && x.includi) h += '<div class="interruttori">' + tog + '</div>';
  h += '</div><div class="p-num"><div class="qta ' + (arr ? 'piu' : 'meno') + '">' + (arr ? '+' : '−') + (x.qta || 1) + '</div>' + (tel ? sp : '');
  if (!tel && x.prima && x.dopo) {
    h += pers ? '<div class="freccia">TOT ' + x.prima.tot + ' → <b>' + x.dopo.tot + '</b></div><div class="freccia">Roma ' + x.prima.roma + ' → <b>' + x.dopo.roma + '</b></div>'
      : '<div class="freccia">Carta ' + x.prima.carta + ' → <b>' + x.dopo.carta + '</b></div>';
  }
  return h + '</div></div>';
}
var tRic = null;
function ricalcola() {
  clearTimeout(tRic); var p = S.prop, io;
  io = tRic = setTimeout(function () {
    var mia = function () { if (tRic !== io || S.prop !== p) return false; tRic = null; return true; };   // un tocco dopo, o un'altra finestra: questa risposta è vecchia e cancellerebbe il tocco
    (p.griglia || p.preventivo ? apiScrivi : api)('anteprima', { prop: p }).then(function (r) { if (mia()) mostraProp(r); }).catch(function (e) { if (mia()) errore(e); });
  }, 150);
}
function setRiga(i, k, v) { if (inPiede()) return; S.prop.righe[i][k] = v; S.prop.cambiato = ''; mostraProp(S.prop); ricalcola(); }
function setAvv(i) { if (inPiede()) return; S.prop.avvisi[i].visto = !S.prop.avvisi[i].visto; mostraProp(S.prop); ricalcola(); }

/** Registra → Vendita: prima la riga nel Registro (porta della Contabilità), poi la stessa conferma di "Da confermare" */
function mettiVendita(R) { return contaScrivi('vendita', { descrizione: R.testo, marketplace: R.marketplace, incasso: R.incasso, data: R.data, idOp: R.idOp }); }
function scriviRegistro(R) {
  return mettiVendita(R).then(function (v) {
    R.scritta = true; bozzaFatta();
    return api('registroRiga', { scheda: v.scheda, riga: v.riga }).then(function (o) { return { v: v, o: o }; });
  });
}
function applica() {
  if (inPiede()) return;
  var libera = blocca('applica'), p = S.prop, R = S.registra, B = S.regAnt; p.idOp = p.idOp || (B ? B.idPezzi = B.idPezzi || nuovoId() : nuovoId());   // un secondo tentativo dopo una risposta persa non si ripete
  if (R && p.griglia) R.testo = arrTesto(p.righe);   // un pezzo senza spunta resta in Magazzino e non va nella descrizione
  var prima = R ? conBottone(libera.k, function () { return scriviRegistro(R); }).then(function (x) {
    if (!x.o) throw new Error('Riga scritta nel Registro (' + x.v.scheda + ', riga ' + x.v.riga + ') ma non la ritrovo: confermala da Da confermare');
    p.origine = x.o; S.registra = null; R.fatto = x.v;
  }) : Promise.resolve();
  prima.then(function () { return conBottone(libera.k, function () { return apiScrivi('applica', { prop: p }); }); }).then(function (r) {
    libera(r.ok);
    if (!r.ok) { mostraProp(r.proposta); if (R && R.fatto) toast('Riga scritta nel Registro: controlla i pezzi e conferma', true); return; }
    var n = p.righe.filter(function (x) { return x.includi && x.dopo; }).reduce(function (s, x) { return s + (x.qta || 1); }, 0);
    if (r.stato) { S.dati.stato = r.stato; S.quando.stato = Date.now(); }
    bozzaFatta(); dimentica('oggi'); dimentica('contaOggi'); listoneCambiato(); if (p.griglia) grArriviFatti();
    (R && R.prev || p.preventivo && S.prev || {}).venduto = true; prevSalva();   // il preventivo aperto non si scala due volte
    if (S.postaPezzi) postaManda('postaSegna', { id: S.postaPezzi, cosa: 'pezzi' }).then(disegna).catch(function () { toast('Pezzi rimessi. Nella proposta tocca «Niente da rimettere», non rimetterli di nuovo', true); });   // vendita annullata: finita
    chiudiFoglio(); disegna(); glory('mosso', p.tipo === 'arrivo');
    if (r.gia) return toast(r.messaggio);
    toast((p.tipo === 'arrivo' ? 'Caricat' : 'Scalat') + (n === 1 ? 'o 1 pezzo' : 'i ' + n + ' pezzi') + (R ? ' e scritta la riga nel Registro' : '') + '. eBay si aggiorna entro 15 minuti');
  }).catch(function (e) {
    libera(false);
    if (!e.inCoda) return errore(e);
    if (R && !R.scritta) { codaVendita(R, e); return; }   // in coda c'è solo la riga: i pezzi si leggono dopo
    bozzaFatta(); if (p.griglia) grArriviFatti(); (R && R.prev || p.preventivo && S.prev || {}).venduto = true; prevSalva();
    errore(e); if (S.postaPezzi) toast('I pezzi sono in attesa e partono da soli. Poi in Dalle email tocca «Niente da rimettere»', true);
  });
}
function ignora() {
  var o = S.prop && S.prop.origine; if (!o || inPiede()) return;
  finche('ignora', 'Salvo…', function () { return apiScrivi('ignora', { origine: o }); }).then(function (st) {
    S.dati.stato = st; S.quando.stato = Date.now(); dimentica('oggi'); chiudiFoglio(); disegna(); toast('Segnata come niente da scalare: la ritrovi nello Storico');
  }).catch(errore);
}
function soloRegistro() {
  var R = S.registra; if (!R || inPiede()) return;
  finche('soloReg', 'Salvo…', function () {
    return scriviRegistro(R).then(function (x) {
      S.registra = null; if (R.prev) R.prev.venduto = true;
      return x.o ? apiScrivi('ignora', { origine: x.o }) : null;
    });
  }).then(function (st) {
    if (st) { S.dati.stato = st; S.quando.stato = Date.now(); }
    dimentica('oggi'); dimentica('contaOggi'); chiudiFoglio(); disegna(); toast('Riga scritta nel Registro, niente scalato');
  }).catch(function (e) { if (e.inCoda && !R.scritta) codaVendita(R, e); else errore(e); });
}

// ---------- Preventivi ----------
/* Nome e piattaforma sono obbligatori (dalla 2026-12-25.12): finiscono nel nome del file. «Prova veloce» li salta, ma non si salva né si manda. */
/* Il preventivo aperto e quello che stai scrivendo restano sul dispositivo (dalla 2026-12-25.15): a schermo spento Android può chiudere la pagina. Uno solo, finché non ne fai un altro o lo scarti */
function prevSalva() {
  var b = { p: S.prev, mod: S.prevMod, filigrana: S.prevFiligrana, testo: S.prevTesto, cliente: S.prevCliente, mk: S.prevMk };
  try { if (b.p || b.testo || b.cliente || b.mk) localStorage.setItem('gloryPrev', JSON.stringify(b)); else localStorage.removeItem('gloryPrev'); } catch (e) {}
}
function prevRiprendi() {
  try { var b = JSON.parse(localStorage.getItem('gloryPrev') || 'null'); if (!b) return;
    if (b.p && b.p.righe && b.p.sconto) { S.prev = b.p; S.prevMod = b.mod; S.prevFiligrana = b.filigrana; }
    S.prevTesto = b.testo; S.prevCliente = b.cliente; S.prevMk = b.mk; } catch (e) {}
}
function prevScarta() { if (!armato('prevScarta')) return; S.prev = null; S.prevMod = false; S.prevTesto = S.prevCliente = S.prevMk = ''; disegna(); }
function vPreventivi() {
  var p = S.prev;
  return (p && !p.venduto ? '<div class="card"><b>' + (p.cliente ? esc(p.cliente + ' · ' + p.piattaforma) : 'Prova veloce') + '</b><p class="aiuto" style="margin:4px 0 12px">' + esc(p.righe.map(function (r) { return r.nome; }).join(', ').slice(0, 120)) + ' · ' + euro(p.totale) + '</p>' +
    '<div style="display:flex;gap:10px"><button class="btn" style="flex:1" onclick="vai(\'preventivo\')">Riprendi</button><button class="btn2' + (S.armato === 'prevScarta' ? ' armato' : '') + '" data-tieni="prevScarta" onclick="prevScarta()">' + (S.armato === 'prevScarta' ? 'Tocca ancora' : 'Scarta') + '</button></div></div>' : '') +
    '<div style="padding:16px"><label class="lab" for="prevCliente" style="margin-top:0">Nome del cliente</label>' +
    '<input class="campo" id="prevCliente" maxlength="60" autocomplete="off" placeholder="es. Mario" value="' + esc(S.prevCliente || '') + '" oninput="S.prevCliente=this.value">' +
    '<label class="lab">Piattaforma</label><div class="siti-g" id="prevMk">' + MARKETPLACE.concat('eBay').map(function (m) { return sitoB(m, S.prevMk === m, 'S.prevMk=\'' + escJs(m) + '\';disegna()'); }).join('') + '</div>' +
    '<label class="lab" for="testoPrev">Cosa chiede il cliente, scritto o dettato</label>' +
    '<textarea class="campo" id="testoPrev" placeholder="es. gheos, poivrons, noctis 1s carta + personaggio" oninput="S.prevTesto=this.value">' + esc(S.prevTesto || '') + '</textarea>' +
    '<p class="aiuto">Uso le stesse regole della scheda PREVENTIVI: prezzi, copie che tieni da parte e nomi da chiarire.</p>' +
    '<button class="btn largo" style="margin-top:14px" onclick="faiPreventivo()">Fai il preventivo</button>' +
    '<button class="btn2 largo-n" style="margin-top:10px" onclick="faiPreventivo(false, true)">Prova veloce</button>' +
    '<p class="aiuto">La prova veloce non chiede nome e piattaforma: vedi i prezzi, ma non si salva e non si manda.</p></div>';
}
function faiPreventivo(forza, prova) {
  var P = S.prev || {}, t = (forza ? P.testo : S.prevTesto || '').trim(), chi = forza ? P.cliente : prova ? '' : (S.prevCliente || '').replace(/\s+/g, ' ').trim(), mk = forza ? P.piattaforma : prova ? '' : S.prevMk || '';
  var manca = !forza && !prova && (!chi ? ['prevCliente', 'Scrivi il nome del cliente, o usa «Prova veloce»'] : !mk ? ['prevMk', 'Scegli la piattaforma, o usa «Prova veloce»'] : null) || !t && ['testoPrev', 'Scrivi prima cosa chiede'];
  if (manca) { sbagliato(manca[0], manca[1], manca[0] === 'prevMk' ? function () { return S.prevMk; } : pieno); return; }
  if (!forza && P.toccato && !P.venduto && (!P.mandato || chi === P.cliente)) {   // modificato e non ancora chiuso: non si rifà da capo
    if (P.testo === t) { P.cliente = chi; P.piattaforma = mk; vai('preventivo'); return; }
    if (!P.mandato && !armato('prevNuovo')) { toast('Il preventivo aperto ha delle modifiche: tocca ancora per farne uno nuovo', true); return; }
  }
  api('preventivo', { testo: t, forza: !!forza }).then(function (p) { p.cliente = chi; p.piattaforma = mk; S.prevMod = false; S.prev = prevApri(p); S.prevFiligrana = p.filigrana; if (S.vista === 'preventivo') disegna(); else vai('preventivo'); }).catch(errore);
}
function vPreventivo() {
  var p = S.prev;
  if (!p) return testa('Preventivo', '', true) + '<div class="vuoto"><b>Nessun preventivo aperto</b><a href="#vendite/preventivi">Fanne uno</a></div>';
  var h = testa('Preventivo', '<div class="sotto">' + (p.cliente ? '<b>' + esc(suPC() ? p.cliente + ' · ' + p.piattaforma : 'Per ' + p.cliente + ', su ' + p.piattaforma) + '</b><br>' : '') + esc(p.testo) + '</div>', true);
  if (S.prevMod) h += vPrevModifica(p);
  else h += '<div class="prev-testa"><span>Il cliente vede nome, serie e prezzo</span><span>Copie tue</span></div>';
  if (!S.prevMod) h += p.righe.map(function (r) {
    return '<div class="prev-riga">' + miniPreventivo(r) +
      '<span class="c">' + dueNomi(pezzoPreventivo(r), r.nome, r.serie) + (r.livello !== 'ok' && r.disp ? '<span class="disp ' + r.livello + '">' + esc(r.disp) + '</span>' : '') + '</span>' +
      '<span class="euro">' + (r.prezzo == null ? 'senza prezzo' : euro(r.prezzo)) + '</span>' +
      '<span class="copie ' + (r.livello === 'rosso' || r.qta > Number(copieDi(r.disp)) ? 'rosso' : r.livello === 'ambra' ? 'ambra' : '') + '">' + esc(copieDi(r.disp)) + '</span></div>';
  }).join('');
  if (p.nonDisp && p.nonDisp.length) h += '<div class="avv info" style="margin:10px 16px;width:auto">Non disponibili: ' + p.nonDisp.map(function (x) { return esc(x.nome + ' (' + x.serie + '): ' + x.motivo); }).join(' · ') +
    (p.toccato ? ' Se li vuoi, aggiungili da Modifica.' : ' <button class="btn-testo" onclick="faiPreventivo(true)">Mettili lo stesso</button>') + '</div>';
  if (p.daChiarire && p.daChiarire.length) h += '<div class="avv" style="margin:10px 16px;width:auto">Da chiarire: ' + p.daChiarire.map(esc).join(' · ') + '</div>';
  h += '<div id="prevConti">' + prevTotale(p) + '</div>';
  var tel = !suPC(), modif = p.venduto ? '' : '<button class="btn2 largo-n" onclick="S.prevMod=!S.prevMod;disegna()">' + (S.prevMod ? 'Fine modifiche' : tel ? 'Modifica' : 'Modifica righe e sconto') + '</button>',
    vend = '<button class="btn2' + (tel ? ' largo-n' : '') + '" style="min-height:48px" onclick="vendutoDaPreventivo()"' + (p.venduto || !p.righe.length ? ' disabled' : '') + '>' + (p.venduto ? 'Già registrato' : 'Venduto, scala') + '</button>';
  if (modif && !tel) h += '<div style="padding:0 16px 14px">' + modif + '</div>';
  h += '<div class="imp"><span class="corpo"><span class="t1">Filigrana Rubenglory sull\'immagine</span></span><button class="interr" role="switch" aria-checked="' + !!S.prevFiligrana + '" onclick="S.prevFiligrana=!S.prevFiligrana;disegna()"></button></div>';
  if (!p.cliente) h += '<div class="avv info" style="margin:10px 16px;width:auto">Prova veloce: non si salva e non si manda. Per mandarlo servono nome e piattaforma.</div>';
  if (tel) h += '<div style="padding:14px 16px">' + vend + '</div>';
  h += '<div class="prev-azioni' + (tel ? ' prev-piede" data-suolo="50-338" data-base="1' : '') + '">' + (tel ? '<div class="due-b">' + modif + '<button class="btn2 pericolo' + (S.armato === 'prevScarta' ? ' armato' : '') + '" data-tieni="prevScarta" onclick="prevScarta();if(!S.prev)torna()">' + (S.armato === 'prevScarta' ? 'Tocca ancora' : colDito() ? 'Tieni per scartare' : 'Scarta') + '</button></div>' : '') + (p.cliente ? scorri('mandaPrev', 'Manda al cliente', 'Scorri per mandarlo', 'mandaPreventivo(this)', !p.righe.length) : '<button class="btn" style="flex:1" onclick="torna()">Metti nome e piattaforma</button>') + (tel ? '' : vend) + '</div>';
  return h;
}
function copieDi(disp) { var m = String(disp || '').match(/vendibil\w*\s*(\d+)/i) || String(disp || '').match(/^\s*(\d+)\s*$/); return m ? m[1] : '–'; }
/* Modifica del preventivo (E, dalla 2026-12-25.13): vale solo per quello aperto. Schermata, immagine e «Venduto, scala» usano le stesse righe:
 * base = nome senza quantità, uno = prezzo di una copia (null = senza prezzo); nome, prezzo e totali li ricalcola prevConti. */
function prevCent(n) { return Math.round(n * 100) / 100; }
function prevNumero(t) { t = String(t).replace(/[€%\s]/g, '').replace(',', '.'); return /^\d+(\.\d+)?$/.test(t) ? prevCent(Number(t)) : null; }
function prevApri(p) {
  p.sconto = { v: 0, perc: false };
  p.righe.forEach(function (r) {
    var m = r.nome.match(/^(.*?)\s*×\s*(\d+)$/);
    r.base = r.base0 = m ? m[1] : r.nome; r.qta = m ? Number(m[2]) : 1; r.serie0 = r.serie; r.uno = r.prezzo == null ? null : r.prezzo / r.qta;
  });
  return prevConti(p);
}
function prevConti(p) {
  p.parziale = 0; p.mancaPrezzo = false;
  p.righe.forEach(function (r) {
    r.nome = r.base + (r.qta > 1 ? ' ×' + r.qta : ''); r.prezzo = r.uno == null ? null : prevCent(r.uno * r.qta);
    if (r.prezzo == null) p.mancaPrezzo = true; else p.parziale += r.prezzo;
  });
  p.parziale = prevCent(p.parziale);
  p.tolto = Math.min(p.parziale, prevCent(p.sconto.perc ? p.parziale * Math.min(100, p.sconto.v) / 100 : p.sconto.v));
  p.totale = prevCent(p.parziale - p.tolto);
  return p;
}
function prevScontoNome(p) { return 'Sconto' + (p.sconto.perc ? ' ' + String(Math.min(100, p.sconto.v)).replace('.', ',') + '%' : ''); }
function prevTotale(p) {
  return (p.tolto ? '<div class="prev-tot" style="padding-bottom:0"><span>Parziale</span><span>' + euro(p.parziale) + '</span></div><div class="prev-tot" style="padding-bottom:0"><span>' + prevScontoNome(p) + '</span><span>' + euro(-p.tolto) + '</span></div>' : '') +
    '<div class="prev-tot"><span>Totale per il cliente' + (p.mancaPrezzo ? ' (manca qualche prezzo)' : '') + '</span><b>' + euro(p.totale) + '</b></div>';
}
function prevIn(n) { return n == null ? '' : String(prevCent(n)).replace('.', ','); }
function vPrevModifica(p) {
  return p.righe.map(function (r, i) {
    var c = function (k, v, et, extra) { return '<label>' + et + '<input class="campo' + (extra || '') + '" id="pm-' + k + '-' + i + '" value="' + esc(v) + '" oninput="prevCampo(' + i + ',\'' + k + '\',this)"' + (extra ? ' inputmode="decimal"' : '') + '></label>'; };
    return '<div class="pm"><div class="largo-3"><input class="campo" id="pm-base-' + i + '" aria-label="Nome" maxlength="80" value="' + esc(r.base) + '" oninput="prevCampo(' + i + ',\'base\',this)">' +
      '<button class="icona" onclick="prevTogli(' + i + ')" aria-label="Togli ' + esc(r.base) + '">' + ICO.x + '</button></div>' +
      c('serie', r.serie, 'Serie') + c('qta', r.qta, 'Quantità', ' num') + c('uno', prevIn(r.uno), 'Prezzo l\'uno', ' num') + '</div>';
  }).join('') +
    '<div style="padding:14px 16px"><label class="lab" for="pm-cerca" style="margin-top:0">Aggiungi un pezzo</label><input class="campo" id="pm-cerca" autocomplete="off" placeholder="es. gheos 1s" value="' + esc(S.prevCerca || '') + '" oninput="S.prevCerca=this.value;document.getElementById(\'pmTrovati\').innerHTML=prevTrovati()">' +
    '<div id="pmTrovati">' + prevTrovati() + '</div>' +
    '<label class="lab" for="pm-sconto">Sconto</label><div style="display:flex;gap:8px"><input class="campo num" style="flex:1;min-width:0" id="pm-sconto" inputmode="decimal" placeholder="0" value="' + (p.sconto.v ? prevIn(p.sconto.v) : '') + '" oninput="prevSconto(this)">' +
    [[false, '€', 'Sconto in euro'], [true, '%', 'Sconto in percentuale']].map(function (x) { return '<button class="chip' + (p.sconto.perc === x[0] ? ' on' : '') + '" aria-label="' + x[2] + '" aria-pressed="' + (p.sconto.perc === x[0]) + '" onclick="S.prev.sconto.perc=' + x[0] + ';prevConti(S.prev);disegna()">' + x[1] + '</button>'; }).join('') + '</div></div>';
}
/** quello che si scrive aggiorna solo i totali: la schermata non si ridisegna sotto le dita. Un numero non valido resta com'era e il campo lo segnala */
function prevCampo(i, k, el) {
  var p = S.prev, r = p.righe[i], v = el.value, ok = true, n;
  if (k === 'qta') { n = /^\s*\d{1,2}\s*$/.test(v) ? Number(v) : 0; if (ok = n > 0) r.qta = n; }
  else if (k === 'uno') { n = prevNumero(v); ok = !v.trim() || n != null; if (ok) r.uno = v.trim() ? n : null;
    if (r.uno != null && /^PREZZO DA INSERIRE/.test(r.disp)) { r.disp = r.disp.replace(/^PREZZO DA INSERIRE nel Listone( · )?/, ''); r.livello = /NON DISPONIBILE/.test(r.disp) ? 'rosso' : 'ok'; } }
  else if (k === 'base') { if (ok = !!v.trim()) r.base = v.trim(); }
  else r[k] = v.trim();
  el.setAttribute('aria-invalid', !ok); if (ok) el.removeAttribute('data-err'); else el.setAttribute('data-err', k === 'qta' ? 'Scrivi un numero da 1 a 99' : k === 'base' ? 'Scrivi il nome' : 'Prezzo non valido, es. 7,50');
  prevAggiorna();
}
function prevAggiorna() { S.prev.toccato = true; prevConti(S.prev); prevSalva(); var c = document.getElementById('prevConti'); if (c) c.innerHTML = prevTotale(S.prev); }
function prevSconto(el) { var n = prevNumero(el.value), ok = !el.value.trim() || n != null; el.setAttribute('aria-invalid', !ok); if (ok) el.removeAttribute('data-err'); else el.setAttribute('data-err', 'Sconto non valido, es. 5 o 7,50'); if (ok) S.prev.sconto.v = n || 0; prevAggiorna(); }
function prevTogli(i) { document.querySelectorAll('[data-err]').forEach(function (x) { x.removeAttribute('data-err'); }); S.prev.righe.splice(i, 1); prevAggiorna(); disegna(); }
function prevTrovati() {
  var q = (S.prevCerca || '').trim(), L = listoneLocale(); if (!q) return '';
  var l = L ? cercaLocale(q, L) : [], gn = L ? nomeGruppo(q, L) : '', tanti = gn ? 60 : 6;
  return suggeriti('pm-cerca', q) + (gn ? '<p class="nota conta-mag"><b>' + esc(gn) + '</b>, ' + plur(l.length, 'pezzo', 'pezzi') + (l.length > tanti ? ', i primi ' + tanti : '') + '</p>' : '') + l.slice(0, tanti).map(function (x) {
    return '<div class="pm-piu">' + dueNomi(x, x.nome, x.serie) + ['pers', 'carta'].map(function (c) {
      if (x.vendibili[c] == null) return '';
      return '<button class="btn2" onclick="prevAggiungi(\'' + escJs(x.scheda) + '\',' + x.row + ',\'' + c + '\')">' + (c === 'carta' ? 'Carta' : 'Pers.') + (x.prezzo[c] ? ' ' + euro(x.prezzo[c]) : '') + '</button>'; }).join('') + '</div>';
  }).join('') + '<button class="btn-testo" onclick="prevAggiungi()">Aggiungi «' + esc(q) + '» come riga scritta a mano</button>';
}
function prevAggiungi(scheda, row, cosa) {
  var x = scheda && S.listone.pezzi.filter(function (p) { return p.scheda === scheda && p.row === row; })[0], r;
  if (x) { var n = x.vendibili[cosa] || 0; r = { base: x.nome + (cosa === 'carta' ? ' (carta)' : ''), serie: x.serie, uno: x.prezzo[cosa] ? Number(x.prezzo[cosa]) : null, disp: 'vendibili ' + n, livello: n > 0 ? 'ok' : 'rosso', scheda: scheda, row: row, cosa: cosa }; }
  else r = { base: S.prevCerca.trim().slice(0, 80), serie: '', uno: null, disp: '', livello: 'ok' };
  r.qta = 1; r.base0 = r.base; r.serie0 = r.serie; S.prev.righe.push(r); S.prevCerca = ''; prevAggiorna(); disegna();
}
/** righe per l'anteprima della vendita. La riga del Listone vale solo se nome e serie non sono stati cambiati; se no si sceglie il pezzo, mai da solo */
function prevPezzi(p) {
  var L = listoneLocale(), righe = [];
  p.righe.forEach(function (r) {
    var certo = r.scheda && r.base === r.base0 && r.serie === r.serie0, nudo = r.base.replace(/\([^)]*\)/g, ' ').trim();
    var cosa = certo ? r.cosa : /\(carta \+ personaggio\)/i.test(r.base) ? 'both' : /\bcarta\b/i.test(r.base) ? 'carta' : 'pers';
    var opz = certo || !L ? [] : cercaLocale(nudo.replace(/\bcarta\b/gi, ' '), L, true).sort(function (a, b) { return (b.serie === r.serie) - (a.serie === r.serie); }).slice(0, 5);
    (cosa === 'both' ? ['pers', 'carta'] : [cosa]).forEach(function (c) {
      var x = { k: 'r' + righe.length, cosa: c, qta: r.qta, includi: true, scritto: certo && !fotoBw(r.base) ? '' : r.base };
      if (certo) { x.stato = 'ok'; x.scheda = r.scheda; x.row = r.row; x.nome = r.base.replace(/ \(B\/W, errore di stampa\)$/, '').replace(/ \((carta \+ personaggio|carta)\)$/, ''); x.serie = r.serie; }   // il nome esatto del Listone: tolte solo le aggiunte del preventivo, non «(versione oro)»
      else if (opz.length) { x.stato = 'scegli'; x.msg = 'Da scegliere: quale pezzo è?'; x.opzioni = opz.map(function (o) { return { scheda: o.scheda, row: o.row, nome: o.nome, serie: o.serie }; }); }
      else { x.stato = 'errore'; x.msg = 'Non è nel Listone: togli la spunta, non c\'è niente da scalare'; }
      righe.push(x);
    });
  });
  return righe;
}
function vendutoDaPreventivo() {
  var p = S.prev;
  if (p.piattaforma === 'eBay') { toast('Le vendite eBay entrano da sole nel Registro e nel Listone: qui non serve', true); return; }
  apriRegistra('vendita', p.righe.map(function (r) { return r.base + (r.serie ? ' ' + r.serie : '') + (r.qta > 1 ? ' x' + r.qta : ''); }).join(', '), p.totale || null);
  S.reg.prev = p; S.reg.testo0 = S.reg.testo; if (p.piattaforma) S.reg.mk = p.piattaforma;
  disegnaRegistra();
}
/** immagine del preventivo (stessa idea del menu Preventivi): JPG condiviso col tasto di Android, copia su Drive e nel telefono */
function mandaPreventivo(b) {
  var p = S.prev; if (!p.cliente) return;
  finche(b, '', function () { return disegnoPreventivo(p).then(function (x) {
    var c = x.c, url = x.url, pp = x.pp, nome = pp.a + '-' + ('0' + pp.m).slice(-2) + '-' + ('0' + pp.g).slice(-2) + ' ' + (p.cliente + ' ' + p.piattaforma).replace(/[\\\/:*?"<>|]/g, ' ').replace(/\s+/g, ' ') + '.jpg';
    S.prevCliente = S.prevMk = ''; p.mandato = true; prevSalva();   // il prossimo cliente non eredita il nome
    var salva = apiScrivi('preventivoSalva', { jpg: url, cliente: p.cliente, piattaforma: p.piattaforma }).then(function (r) { toast('Salvato anche su Drive: ' + r.nome); }, function (e) { errore(e); return { ok: false }; });
    return new Promise(function (ok) { c.toBlob(ok, 'image/jpeg', 0.9); }).then(function (blob) {
      var file = new File([blob], nome, { type: 'image/jpeg' });
      var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = nome; document.body.appendChild(a); a.click(); a.remove();
      if (navigator.canShare && navigator.canShare({ files: [file] })) return navigator.share({ files: [file], title: 'Preventivo' }).catch(function () {});
    }).then(function () { return salva; });   // un secondo tocco prima farebbe un secondo file su Drive
  }); }).catch(errore);
}
/** foto delle righe per l'immagine del cliente (H7, dalla 2026-12-24.26): le stesse della schermata, dalla memoria del dispositivo. Una che manca non ferma niente */
function fotoRighe(righe) {
  if (!window.caches) return Promise.resolve(righe.map(function () { return []; }));
  return caches.open('foto').then(function (k) {
    return Promise.all(righe.map(function (r) {
      return Promise.all((fotoPreventivo(r).join('').match(/foto\/[0-9a-f]+\.webp/g) || []).filter(function (u, i, l) { return l.indexOf(u) === i; }).slice(0, 2).map(function (u) {
        return k.match(u).then(function (x) { return x ? x.blob() : null; }).then(function (b) { return b ? createImageBitmap(b) : null; }).catch(function () { return null; });
      })).then(function (l) { return l.filter(Boolean); });
    }));
  }).catch(function () { return righe.map(function () { return []; }); });
}
/** nome e riga sotto: «Mimeticus (carta) (B/W, errore di stampa) ×2» → «Mimeticus ×2» e «I serie · carta · B/W, errore di stampa», così non si taglia niente */
function nomeCliente(r) {
  var et = [], n = String(r.nome).replace(/\s*\((carta|carta \+ personaggio|b\/w, errore di stampa|errore di stampa)\)/gi, function (t, x) { et.push(x); return ''; });
  return [n, [r.serie].concat(et).join(' · ')];
}
/** il disegno del preventivo (JPG 1080 px di larghezza), per Manda al cliente */
function disegnoPreventivo(p) {
  var logo = S.filigranaImg || (S.prevFiligrana ? api('logo').then(function (l) { return new Promise(function (ok) { if (!l.logo) return ok(null); var im = new Image(); im.onload = function () { S.filigranaImg = im; ok(im); }; im.onerror = function () { ok(null); }; im.src = l.logo; }); }) : null);
  return Promise.all([logo, fotoRighe(p.righe)]).then(function (z) {
    var im = z[0], ff = z[1], lato = 80, xt = 60 + Math.max.apply(null, [0].concat(ff.map(function (l) { return l.length; }))) * (lato + 10); if (xt > 60) xt += 12;   // senza foto: come prima
    var W = 1080, rh = 96, top = 250, n = p.righe.length, sc = p.tolto ? 96 : 0, H = top + n * rh + 230 + sc;
    var c = document.createElement('canvas'); c.width = W; c.height = H; var g = c.getContext('2d');
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, W, H);
    g.fillStyle = '#1c1917'; g.fillRect(0, 0, W, 190);
    g.fillStyle = '#b45309'; g.save(); g.beginPath(); g.rect(0, 0, W, 190); g.clip(); g.translate(W - 120, -40); g.rotate(32 * Math.PI / 180); g.fillRect(0, 0, 110, 400); g.fillStyle = '#f59e0b'; g.fillRect(150, 0, 18, 400); g.restore();
    g.fillStyle = '#ffffff'; g.font = '750 expanded 4px Archivo, sans-serif'; g.fillText('PREVENTIVO', 60, 128);
    g.font = '30px Archivo, sans-serif'; g.fillStyle = '#d6d3d1'; var pp = parti(new Date()); g.fillText(pp.g + ' ' + MESI[pp.m - 1] + ' ' + pp.a, 64, 172);
    p.righe.forEach(function (r, i) {
      var y = top + i * rh;
      g.fillStyle = '#1c1917'; g.font = '600 38px Archivo, sans-serif'; var nq = nomeCliente(r)[0].match(/^(.*?)(\s*×\s*\d+)?$/), q = nq[2] || ''; g.fillText(taglia(g, nq[1], 790 - xt - g.measureText(q).width) + q, xt, y + 40);
      ff[i].forEach(function (f, j) { var s = lato / Math.max(f.width, f.height), w = f.width * s, h = f.height * s; g.drawImage(f, 60 + j * (lato + 10) + (lato - w) / 2, y + 2 + (lato - h) / 2, w, h); });
      g.fillStyle = '#78716c'; g.font = '28px Archivo, sans-serif'; g.fillText(taglia(g, nomeCliente(r)[1], 790 - xt), xt, y + 76);
      g.fillStyle = '#1c1917'; g.font = '600 40px Archivo, sans-serif'; g.textAlign = 'right'; g.fillText(r.prezzo == null ? '–' : euro(r.prezzo), W - 60, y + 54); g.textAlign = 'left';
      g.fillStyle = '#e7e5e4'; g.fillRect(60, y + rh - 4, W - 120, 2);
    });
    var yt = top + n * rh + 90 + sc;
    if (sc) [['Parziale', p.parziale], [prevScontoNome(p), -p.tolto]].forEach(function (x, i) { var y = top + n * rh + 52 + i * 46; g.fillStyle = '#57534e'; g.font = '32px Archivo, sans-serif'; g.fillText(x[0], 60, y); g.textAlign = 'right'; g.fillText(euro(x[1]), W - 60, y); g.textAlign = 'left'; });
    g.fillStyle = '#1c1917'; g.font = '36px Archivo, sans-serif'; g.fillText('Totale', 60, yt);
    g.font = '750 expanded 0px Archivo, sans-serif'; g.textAlign = 'right'; g.fillText(euro(p.totale), W - 60, yt + 14); g.textAlign = 'left';
    g.fillStyle = '#78716c'; g.font = '26px Archivo, sans-serif'; if (S.prevFiligrana) g.fillText('Rubenglory', 60, H - 40);   // senza filigrana niente firma (dalla 2026-12-25.13)
    if (im && S.prevFiligrana) { var s = Math.min(W * 0.7 / im.width, (H - 200) * 0.7 / im.height); g.globalAlpha = 0.12; g.drawImage(im, (W - im.width * s) / 2, 200 + (H - 200 - im.height * s) / 2, im.width * s, im.height * s); g.globalAlpha = 1; }
    return { c: c, url: c.toDataURL('image/jpeg', 0.9), pp: pp };
  });
}
function taglia(g, t, w) { t = String(t); while (g.measureText(t).width > w && t.length > 4) t = t.slice(0, -2) + '…'; return t; }

// ---------- Feedback ----------
function vFeedback() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b><a href="#impostazioni">Collegala da Impostazioni</a></div>';
  var fb = dato('feedback', function () { return conta('feedback'); });
  if (!fb) return erroreBox('feedback', 'Leggo i feedback…');
  if (!fb.lista.length) return vecchio('feedback') + '<div class="vuoto"><b>Nessun feedback da ricambiare</b>Hai ricambiato tutti.</div>';
  return vecchio('feedback') + '<div class="nota">Scegli la frase e lascia il feedback positivo, uno alla volta.</div>' + fb.lista.map(function (x) {
    var sc = S.feedbackScelta[x.id] || { altra: false, i: 0 }, frasi = (sc.altra ? x.frasiAltra : x.frasi).slice(0, 3);
    var testo = sc.testo != null ? sc.testo : frasi[sc.i] || '';
    var foto = x.oggetti && x.oggetti[0] && x.oggetti[0].foto;
    return '<div class="card"><div class="riga">' + miniPezzo('', x.oggetto, { foto: foto }) + '<div style="flex:1;min-width:0"><div class="quando">' + esc(x.cliente) + ' · ' + esc(x.data) + '</div>' +
      '<div class="tit">' + esc(x.acquirente) + (x.paese ? ' <span class="det" style="display:inline">da ' + esc(x.paese) + '</span>' : '') + '</div>' +
      '<div class="det">' + esc(x.oggetto) + '</div>' + (x.ricevuto ? '<div class="det" style="color:var(--medio)">Ti ha scritto: "' + esc(x.ricevuto) + '"</div>' : '') + '</div></div>' +
      frasi.map(function (f, j) { return '<button class="frase' + (sc.testo == null && j === sc.i ? ' on' : '') + '" onclick="sceltaFb(\'' + escJs(x.id) + '\',' + j + ')">' + esc(f) + '</button>'; }).join('') +
      '<div class="azioni"><button class="btn2 pieno" onclick="lasciaFb(\'' + escJs(x.id) + '\',this)"' + (testo ? '' : ' disabled') + '>Lascia feedback</button>' +
      '<button class="btn2" onclick="altraLingua(\'' + escJs(x.id) + '\')">' + (sc.altra ? (x.lingua === 'IT' ? 'In italiano' : 'In inglese') : (x.lingua === 'IT' ? 'In inglese' : 'In italiano')) + '</button>' +
      (x.ebay ? '<a class="btn2" href="' + esc(x.ebay) + '" target="_blank" rel="noopener">Ordine</a>' : '') + '</div></div>';
  }).join('');
}
function sceltaFb(id, j) { var s = S.feedbackScelta[id] || { altra: false }; s.i = j; s.testo = null; S.feedbackScelta[id] = s; disegna(); }
function altraLingua(id) { var s = S.feedbackScelta[id] || { altra: false }; s.altra = !s.altra; s.i = 0; s.testo = null; S.feedbackScelta[id] = s; disegna(); }
function lasciaFb(id) {
  var x = S.dati.feedback.lista.filter(function (y) { return y.id === id; })[0]; if (!x) return;
  var sc = S.feedbackScelta[x.id] || { altra: false, i: 0 };
  var testo = (sc.altra ? x.frasiAltra : x.frasi)[sc.i || 0];
  contaScrivi('lascia', { id: x.id, testo: testo }).then(function (r) {
    if (r && r.ok === false) { toast(r.msg || 'Non riuscito', true); return; }
    S.dati.feedback.lista = S.dati.feedback.lista.filter(function (y) { return y.id !== id; });
    if (S.dati.contaOggi) S.dati.contaOggi.feedback = Math.max(0, S.dati.contaOggi.feedback - 1);
    badge(); disegna(); toast('Feedback lasciato a ' + x.acquirente);
  }).catch(errore);
}

// ======================= MAGAZZINO =======================
var tCerca = null;
function vMagazzino() {
  if (S.sotto === 'storico') return vStorico();
  if (S.sotto === 'ebay') return vVenditeEbay();   // B3 (dalla 2026-12-23.7)
  if (S.sotto === 'roma') return vPortare();
  if (S.sotto === 'prato') return vPrato();   // dalla 2027-01-03.9
  if (S.sotto === 'ricomprare') return vRicomprare();
  if (S.sotto === 'griglia') return vGriglia();   // F2 (dalla 2026-12-24.2)
  var tel = !suPC(), h = tel ? '<header class="testa"><div class="riga-su"><h1>Magazzino</h1><button class="btn-testo agg" onclick="listoneLocale(true);disegna()" aria-label="Aggiorna il Listone">' + (S.listoneCarica || !S.listone ? 'Aggiorno…' : 'Aggiornato alle ' + parti(new Date(S.listone.t || Date.now())).ora) + '</button></div></header>' + dock('q', 'Cerca un pezzo o una serie', S.cerca, 'scriviCerca(this.value)', FILTRI_MAG.map(function (x) { return [x[1], (S.filtroMag || 'tutti') === x[0], 'S.filtroMag=\'' + x[0] + '\';disegna();scrollTo(0,0)']; })) :
    '<header class="testa"><h1 style="margin-bottom:14px">Magazzino</h1>' +
    '<label class="cerca">' + ICO.cerca + '<input id="q" type="search" enterkeyhint="search" autocomplete="off" placeholder="Cerca nel Listone" value="' + esc(S.cerca) + '" oninput="scriviCerca(this.value)" aria-label="Cerca nel Listone"></label></header>';
  var L = listoneLocale();
  if (L) h += '<div id="risMag">' + risultatiLocali() + '</div>';   // dalla 2026-12-23.1: ricerca istantanea sul Listone in memoria
  var r = S.cercaRis;
  if (!L && S.cerca.trim().length >= 2) {
    if (!r || r.q !== S.cerca.trim()) h += '<div class="caricamento">Cerco…</div>';
    else if (!r.risultati.length) h += '<div class="vuoto"><b>Niente nel Listone</b>Prova con meno lettere o con la serie (es. "noctis 1s").</div>';
    else {
      var p = r.risultati[S.apertoPezzo] || r.risultati[0];
      h += schedaPezzo(p);
      var altri = r.risultati.filter(function (x) { return x !== p; });
      if (altri.length) h += '<h2 class="sez">Trovati anche' + (r.totale > r.risultati.length ? '<span class="dx">' + r.totale + ' in tutto</span>' : '') + '</h2>' +
        altri.map(function (x) {
          var i = r.risultati.indexOf(x);
          return '<button class="voce" onclick="S.apertoPezzo=' + i + ';disegna();window.scrollTo(0,0)">' + miniPezzo(x.scheda, x.nome, { foto: x.foto, popolo: x.popolo }) + '<span class="corpo"><span class="t1">' + esc(x.nome) + '</span>' +
            '<span class="t2">' + esc(x.serie) + ' · TOT ' + (x.tot == null ? '–' : x.tot) + ' · Roma ' + (x.roma == null ? '–' : x.roma) + (x.carta != null ? ' · Carte ' + x.carta : '') + '</span></span></button>';
        }).join('');
    }
  }
  var st = dato('stato', function () { return api('stato'); });
  var va = function (dove, ico, t1, t2) { return '<a class="voce" href="#magazzino/' + dove + '"><span class="segno-r">' + ICO[ico] + '</span><span class="corpo"><span class="t1">' + t1 + '</span><span class="t2">' + t2 + '</span></span><span class="chev">' + ICO.chev + '</span></a>'; };
  var nPr = L ? L.pezzi.filter(function (p) { return p.daPrato; }).length : 0, nGr = suPC() ? Object.keys(gr().mod).length + Object.keys(gr().arr).length : 0;
  h += sez('Da fare') + va('roma', 'pacco', 'Da portare a Roma', 'Personaggi con poche copie a Roma e altre a Prato') +
    va('prato', 'stella', 'Da portare a Prato', nPr ? plur(nPr, 'pezzo', 'pezzi') + ' per la collezione' : 'La prima copia dei pezzi che non avevi in collezione') +
    va('ricomprare', 'Acquisto', 'Da ricomprare', 'Pezzi con 0, 1 o 2 copie a Roma, in una lista sola') +
    (suPC() ? va('griglia', 'griglia', 'Griglia', nGr ? plur(nGr, 'pezzo ancora da salvare', 'pezzi ancora da salvare') : 'Quantità, prezzi e arrivi di tanti pezzi insieme, come nel foglio') : '') +   // F2 (dalla 2026-12-24.2)
    '<div class="gruppo-2">' + sez('Archivio') + va('ebay', 'Vendita', 'Vendite eBay', 'Il registro delle vendite scalate dal Listone' + (suPC() ? ', in tabella' : '')) +
    va('storico', 'ora', 'Storico dei movimenti', 'L\'ultimo si annulla ' + (colDito() ? 'tenendo premuto' : 'con due tocchi'));
  if (st) h += '<div class="voce"><span class="segno-r">' + ICO.banco + '</span><span class="corpo"><span class="t1">Cesto Mystery Box</span><span class="t2">' + (st.mov.cestoContato ? 'Pezzi nel cesto' : 'Conta i pezzi già nel cesto e scrivi il numero') + '</span></span>' +
    '<span class="num" style="width:auto" data-cifre="cesto">' + st.mov.cesto + '</span><button class="btn2" onclick="correggiCesto()">Correggi</button></div>';
  h += '</div>';
  h += '<div id="arrBarra" class="barra-portati">' + arrBarra() + '</div>';
  return h;
}
function scriviCerca(v) {
  S.cerca = v; S.apertoPezzo = 0;
  clearTimeout(tCerca);
  var box = document.getElementById('risMag');
  if (S.listone && box) { aggiornaVista(box, risultatiLocali()); return; }   // Listone in memoria: risultati subito, senza chiedere a Google
  var q = v.trim();
  if (q.length < 2) { S.cercaRis = null; disegna(); return; }
  tCerca = setTimeout(function () {
    api('cerca', { q: q }).then(function (r) { if (S.cerca.trim() === q) { S.cercaRis = r; disegna(); } }).catch(errore);
  }, 450);
}
// ======================= LISTONE IN MEMORIA (ricerca istantanea, dalla 2026-12-23.1) =======================
/* L'app scarica tutto il Listone una volta (azione listoneTutto, ~1.100 pezzi) e lo tiene sul telefono/PC: la ricerca è immediata a ogni
 * lettera, con le stesse regole della ricerca del Listone (tel_cerca_: parole dell'indice, sigle delle serie, una lettera sbagliata),
 * senza limite di risultati e con i filtri. Si rilegge in sottofondo dopo LISTONE_MIN minuti o dopo una scrittura dell'app.
 * Se la porta è vecchia (senza listoneTutto) resta la ricerca di prima, chiesta a Google. */
var LISTONE_MIN = 10, LISTONE_MAX_RIGHE = 200;
var FILTRI_MAG = [['tutti', 'Tutti'], ['disp', 'Disponibili'], ['roma', 'Roma sotto 5'], ['noebay', 'Non su eBay'], ['carte', 'Con carte']];
function preparaListone(v) {
  var c = {}; v.colonne.forEach(function (n, i) { c[n] = i; });
  var volte = {}, rari = {}; (v.rari || []).forEach(function (k) { rari[k] = true; });
  var L = { quando: v.quando, stop: v.stop || [], serie: v.serie || [], gruppi: v.gruppi || [], altri: v.altri || [], pezzi: v.righe.map(function (r) {
    var vk = r[c.scheda] + '|' + r[c.popolo] + '|' + r[c.nome]; volte[vk] = (volte[vk] || 0) + 1;
    return { occ: volte[vk], scheda: r[c.scheda], row: r[c.row], nome: r[c.nome], serie: r[c.serie], popolo: r[c.popolo], signore: !!r[c.signore],
      tot: r[c.tot], roma: r[c.roma], prato: r[c.prato], carta: r[c.carta], note: r[c.note] || '',
      prezzo: { pers: r[c.prezzoPers], carta: r[c.prezzoCarta] }, vendibili: { pers: r[c.vendPers], carta: r[c.vendCarta] },
      soglia: { pers: r[c.sogliaPers] || '', carta: r[c.sogliaCarta] || '' }, ebay: { pers: r[c.ebayPers], carta: r[c.ebayCarta], annunci: r[c.annunci] || 0 },
      daPrato: r[c.daPrato] || '', raro: !!rari[[r[c.scheda], r[c.nome], r[c.serie]].join('|')], foto: '', w: String(r[c.w] || '').split(' ').filter(Boolean), ordine: r[c.ordine], g: String(r[c.gruppi] || '').split(' ').filter(Boolean) };
  }) };
  rcPrepara(L, L.pezzi); return L;   // indice della ricerca, una volta sola
}
/** il Listone in memoria (o null finché non arriva); lo rilegge in sottofondo se è vecchio */
function listoneLocale(forza) {
  if (!S.listone) {
    try { var c = JSON.parse(localStorage.getItem('gd:listone') || 'null'); if (c && c.v && c.v.righe) { S.listone = preparaListone(c.v); S.listone.t = c.v.gruppi ? c.t : 0; } } catch (e) {}
  }
  var primo = !S.listone, vecchio = primo || Date.now() - S.listone.t > LISTONE_MIN * 60000;
  if ((forza || vecchio) && !S.listoneCarica && !(S.listoneErr && !forza && Date.now() - S.listoneErr.t < 60000)) {
    var giro = S.listoneGiro;
    S.listoneCarica = api('listoneTutto').then(function (v) {
      S.listone = preparaListone(v); S.listone.t = giro === S.listoneGiro ? Date.now() : 0;   // partita prima di una scrittura: numeri vecchi, si rilegge S.listoneErr = null;
      try { localStorage.setItem('gd:listone', JSON.stringify({ v: v, t: S.listone.t })); } catch (e) {}
    }, function (e) { S.listoneErr = { e: e, t: Date.now() }; })
      .then(function () { S.listoneCarica = null; if ((primo && S.listone || /^(magazzino|preventivo|impostazioni)$/.test(S.vista)) && !fogloAperto()) disegna(); });
  }
  return S.listone;
}
/** dopo una scrittura dell'app (movimento, annulla, cesto): alla prossima apertura il Listone si rilegge */
function listoneCambiato() { S.listoneGiro = (S.listoneGiro || 0) + 1; if (S.listone) S.listone.t = 0; dimentica('portare'); dimentica('portarePrato'); }
function normParole(s, stop) {
  return String(s).toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').split(' ').filter(function (w) { return w && !stop[w]; });
}
/** distanza tra parole con le lettere scambiate contate come un errore (come prev_lev_ dei Preventivi) */
function distanza(a, b, max) {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  var pp = null, prev = [], cur, minPrec = 0, j, i, k;
  for (j = 0; j <= b.length; j++) prev[j] = j;
  for (i = 1; i <= a.length; i++) {
    cur = [i]; var minRiga = i;
    for (k = 1; k <= b.length; k++) {
      var v = Math.min(prev[k] + 1, cur[k - 1] + 1, prev[k - 1] + (a[i - 1] === b[k - 1] ? 0 : 1));
      if (pp && i > 1 && k > 1 && a[i - 1] === b[k - 2] && a[i - 2] === b[k - 1]) v = Math.min(v, pp[k - 2] + 1);
      cur[k] = v; if (v < minRiga) minRiga = v;
    }
    if (minRiga > max && minPrec > max) return max + 1;
    minPrec = minRiga; pp = prev; prev = cur;
  }
  return prev[b.length];
}
// ---------- pezzi certi: nome e serie toccabili (dalla 2027-01-03.9) ----------
/** la serie scritta per intero, come la capisce la ricerca */
function serieIntera(scheda, serie) { return (scheda === 'ORO/ARGENTO' ? 'Oro/Argento ' : '') + String(serie || '').trim(); }
function listoneQui() { return S.listone || listoneLocale(); }   // senza rileggerlo: basta quello che c'è
/** il pezzo del Listone solo se è certo: stessa scheda, stesso nome, una serie sola (o quella detta). Se no null, e il nome resta testo */
function pezzoCerto(scheda, nome, serie) {
  var L = listoneQui(); if (!L || !scheda || !nome) return null;
  if (!L.certi) { L.certi = {}; L.pezzi.forEach(function (p) { var k = p.scheda + '|' + norm(p.nome); (L.certi[k] = L.certi[k] || []).push(p); }); }
  var l = (L.certi[scheda + '|' + norm(nome)] || []).filter(function (p) { return !serie || norm(p.serie) === norm(serie); });
  return l.length && l.every(function (p) { return p.serie === l[0].serie; }) ? l[0] : null;
}
/** pezzi certi scritti in una riga del Registro («Gheos I serie x2, Noctis (carta) 2s»): nome intero e una serie sola. Gli altri niente */
function pezziScritti(t) {
  var L = listoneQui(), visti = {}; if (!L) return [];
  return String(t || '').split(/[,;\n]+/).map(function (x) {
    var q = x.replace(/\((carta|b\/w[^)]*|errore di stampa)\)|\bcarta\b|(^|\s)(x\s?\d{1,2}|\d{1,2}\s?x)(?=\s|$)/gi, ' '), w = capisci(q, L, 0, true).w.join(' ');
    var l = w ? cercaLocale(q, L, true).filter(function (p) { return p.w.join(' ') === w; }) : [], p = l[0], k = p && p.scheda + '|' + p.serie + '|' + p.nome;
    if (!p || visti[k] || !l.every(function (y) { return y.scheda === p.scheda && y.serie === p.serie; })) return null;
    visti[k] = 1; return p;
  }).filter(Boolean);
}
/** nome (o serie) di un pezzo: bottone verso il Magazzino se p c'è, se no solo il testo */
function vaiPz(p, nome, testo) {
  testo = testo === undefined ? nome ? p.nome : p.serie : testo; if (!p || !testo) return esc(testo);
  return '<button type="button" class="vai-pz" onclick="event.stopPropagation();alMagazzino(\'' + escJs(p.scheda) + '\',\'' + escJs(p.serie) + '\'' + (nome ? ',\'' + escJs(p.nome) + '\'' : '') + ')" aria-label="' + esc(testo) + (nome ? ', cerca nel Magazzino' : ', tutta la serie nel Magazzino') + '">' + esc(testo) + '</button>';
}
/** «Gheos  I serie» affiancati, toccabili se p c'è. dopo: testo in mezzo */
function dueNomi(p, nome, serie, dopo) {
  var b = function (n, t) { return p ? vaiPz(p, n, t) : '<span' + (n ? '' : ' class="s"') + '>' + esc(t) + '</span>'; };
  return '<span class="nome-pz">' + b(true, nome) + (dopo ? '<span class="dopo">' + dopo + '</span>' : '') + (serie ? b(false, serie) : '') + '</span>';
}
/** la stessa coppia per un pezzo certo; '' se non lo è */
function nomePz(p, dopo) { return p ? dueNomi(p, p.nome, serieIntera(p.scheda, p.serie), typeof dopo === 'string' ? esc(dopo) : '') : ''; }
/** più pezzi certi, sotto un titolo: una riga loro, staccati fra loro. Quelli non certi non si vedono */
function nomiPz(l) { l = l.filter(Boolean); return l.length ? '<span class="nomi-pz">' + l.map(function (p) { return nomePz(p); }).join('') + '</span>' : ''; }
// ---------- la ricerca di un pezzo: nome, serie, sezioni e gruppi (dalla 2027-01-03.9). Gli elenchi arrivano dal Listone (TEL_GRUPPI in TelefonoAPI.gs) ----------
function rcN(s) { return String(s || '').toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, ' ').trim(); }
function rcParole(q) { return rcN(q).split(' ').filter(Boolean); }
/* Da qui a rcTrova lo stesso codice di tel_prepara_, tel_capisci_, tel_sigla_ e tel_trova_ (TelefonoAPI.gs): se cambia uno, cambia l'altro. Lo controlla run_ricerca. */
function rcPrepara(K, pezzi) {
  K.a = {}; K.b = {}; K.s = {}; K.nomi = {}; K.intere = {}; K.eq = {}; K.st = {};
  K.stop.forEach(function (x) { K.st[x] = 1; });
  K.gruppi.forEach(function (g, i) { g.alias.forEach(function (a) { if (K.a[a] === undefined) K.a[a] = i; }); g.brevi.forEach(function (a) { if (K.b[a] === undefined) K.b[a] = i; }); });
  K.serie.forEach(function (s, i) { s.alias.forEach(function (a) { a = rcN(a).replace(/ /g, ''); if (K.s[a] === undefined) K.s[a] = i; }); });
  K.altri.forEach(function (l) { l.forEach(function (a) { K.eq[a] = l; }); });
  pezzi.forEach(function (p) { p.gs = {}; p.g.forEach(function (x) { p.gs[x] = 1; }); K.nomi[p.w.join(' ')] = 1; K.intere[rcN((p.scheda === 'ORO/ARGENTO' ? 'Oro/Argento ' : '') + p.serie)] = p; });
}
/** { g: gruppi, s: serie, solo: serie scritta per intero, w: parole del nome }. corte: anche le sigle corte («es») e i popoli senza «popolo» («vulcano») */
function capisci(q, K, corte, semplice) {
  var t = rcParole(q), tutto = t.join(''), out = { g: [], s: null, solo: null, w: [] };
  if (!semplice && K.a[tutto] !== undefined) { out.g.push(K.a[tutto]); return out; }
  var parole = function (l) { return l.filter(function (x) { return !K.st[x]; }); };
  if (!semplice && K.nomi[parole(t).join(' ')]) { out.w = parole(t); return out; }   // «Cartina Mythos» è un pezzo, non la serie
  for (var i = 0; i < t.length && !out.solo; i++) if (K.intere[t.slice(i).join(' ')]) { out.solo = K.intere[t.slice(i).join(' ')]; t = t.slice(0, i); }
  if (!semplice && K.nomi[parole(t).join(' ')]) { out.w = parole(t); return out; }   // un nome esatto resta un nome, anche se dentro c'è «oro» o una serie
  if (semplice) {
    parole(t).forEach(function (x) { var s = !out.solo && out.s === null ? rcSigla(x, K, false) : null; if (s !== null) out.s = s; else out.w.push(x); }); return out;
  }
  for (var a = 0; a < t.length;) {
    var preso = 0;
    for (var n = Math.min(6, t.length - a); n > 0 && !preso; n--) {
      var x = t.slice(a, a + n).join(''), k = K.a[x], s = null;
      if (k !== undefined) { if (out.g.indexOf(k) < 0) out.g.push(k); preso = n; }
      else if (!out.solo && out.s === null && (s = n > 1 ? (x.length > 3 && K.s[x] !== undefined ? K.s[x] : null) : rcSigla(x, K, corte)) !== null) { out.s = s; preso = n; }
      else if (corte > 1 && n === 1 && K.b[x] !== undefined) { out.g.push(K.b[x]); preso = 1; }
    }
    if (!preso) { if (!K.st[t[a]]) out.w.push(t[a]); preso = 1; }
    a += preso;
  }
  return out.g.length && !corte ? capisci(q, K, 1) : out;   // con un gruppo la sigla corta è una serie: «magic egg fe»
}
function rcSigla(x, K, corte) { return K.s[x] !== undefined && (corte || /^(\d+s|[ivx]+s)$/.test(x) || x.length > 3) ? K.s[x] : null; }   // «1s» o un nome di serie intero: le sigle corte sono anche pezzi di nomi
/** { l: pezzi trovati in ordine, g: gruppi riconosciuti }. Gruppi e serie solo con parole esatte; una lettera sbagliata vale solo per i nomi */
function rcTrova(q, K, pezzi, semplice) {
  var fatto = null, prova = function (corte, largo) {
    var c = capisci(q, K, corte, semplice), out = []; if (!fatto) fatto = c;
    if (!c.w.length && !c.g.length && c.s === null && !c.solo) return out;
    var S = c.s === null ? null : K.serie[c.s], schede = S && (S.multi || [S.sh]);
    if (c.solo && c.g.length) for (var j = 0; j < K.serie.length && !S; j++) if (K.serie[j].sh === c.solo.scheda) { S = K.serie[j]; schede = [S.sh]; }   // «mini energheia»: la serie, non la scheda
    largo = largo || c.g.some(function (k) { return K.gruppi[k].largo; });
    pezzi.forEach(function (p) {
      if (S ? schede.indexOf(p.scheda) < 0 && !(largo && p.gs['s' + K.serie.indexOf(S)]) : c.solo && (p.scheda !== c.solo.scheda || p.serie !== c.solo.serie)) return;
      if (!c.g.every(function (k) { return p.gs[k]; })) return;
      var punti = 0;
      for (var i = 0; i < c.w.length; i++) {
        var eq = !semplice && K.eq[c.w[i]] || [c.w[i]], x = c.w[i], ok = false, j;
        for (j = 0; j < p.w.length && !ok; j++) { if (eq.indexOf(p.w[j]) >= 0) { ok = true; punti += 3; } else if (p.w[j].indexOf(x) === 0) { ok = true; punti += 2; } }
        if (!ok && x.length >= 4) for (j = 0; j < p.w.length && !ok; j++) if (p.w[j].length >= 4 && distanza(x, p.w[j], 1) <= 1) { ok = true; punti += 1; }
        if (!ok) return;
      }
      if (p.w.length === c.w.length) punti += 1;
      out.push({ p: p, punti: punti });
    });
    if (out.length) fatto = c;
    return out;
  };
  var l = prova(0); if (!l.length && !semplice) l = prova(2); if (!l.length && !semplice) l = prova(2, true);
  l.sort(function (a, b) { return b.punti - a.punti || a.p.ordine - b.p.ordine || a.p.row - b.p.row; });
  return { l: l.map(function (x) { return x.p; }), g: fatto.g };
}
/** ricerca sul Listone in memoria, a ogni lettera e senza Google. semplice: solo nomi e serie, per i pezzi scritti a mano (Registro, preventivi) */
function cercaLocale(q, L, semplice) { return rcTrova(q, L, L.pezzi, semplice).l; }
/** «Snap-X + Signori» se la ricerca è un gruppo, se no '' */
function nomeGruppo(q, L) { return rcTrova(q, L, L.pezzi).g.map(function (k) { return L.gruppi[k].nome; }).join(' + '); }
/** true se la ricerca è un gruppo, per chi cerca sul server */
function gruppoQui(q) { var L = listoneQui(); return !!(q && L && nomeGruppo(q, L)); }
/** al massimo 4 gruppi che cominciano come le ultime parole scritte: [[testo da cercare, quanti]] */
function suggerimenti(q, L) {
  var t = rcParole(q), out = [], visti = {};
  for (var i = 0; i < t.length && !out.length; i++) {
    var fine = t.slice(i).join(''), prima = t.slice(0, i).join(' '); if (fine.length < 2) break;
    L.gruppi.forEach(function (g, k) {
      if (out.length > 3 || !g.n || visti[k] || g.alias.indexOf(fine) >= 0 || !g.alias.concat(g.brevi).some(function (a) { return a.indexOf(fine) === 0; })) return;
      var testo = (prima ? prima + ' ' : '') + g.nome, n = cercaLocale(testo, L).length; visti[k] = 1; if (n) out.push([testo, n]);
    });
  }
  return out;
}
/** i suggerimenti sotto una casella (id): toccandone uno si scrive lì e la ricerca parte come se l'avessi scritto tu */
function suggeriti(id, q) {
  var L = listoneQui(), l = L && String(q || '').trim() ? suggerimenti(q, L) : [];
  return l.length ? '<div class="chips suggeriti" role="group" aria-label="Gruppi">' + l.map(function (x) { return '<button type="button" class="chip" onclick="usaSuggerito(\'' + id + '\',\'' + escJs(x[0]) + '\')">' + esc(x[0]) + ', ' + x[1] + '</button>'; }).join('') + '</div>' : '';
}
function usaSuggerito(id, t) { var e = document.getElementById(id); if (!e) return; e.value = t; e.dispatchEvent(new Event('input', { bubbles: true })); }
function filtraMag(p, f) {
  if (f === 'disp') return (p.tot || 0) > 0 || (p.carta || 0) > 0;
  if (f === 'roma') return p.roma != null && p.roma < 5 && (p.tot || 0) > 0;
  if (f === 'noebay') return ((p.vendibili.pers || 0) > 0 && !p.ebay.pers) || ((p.vendibili.carta || 0) > 0 && !p.ebay.carta);
  if (f === 'carte') return (p.carta || 0) > 0;
  return true;
}
/** risultati della ricerca locale, raggruppati per serie come le schede del foglio */
function risultatiLocali() {
  var L = S.listone, q = S.cerca.trim(), f = S.filtroMag || 'tutti', tel = !suPC();
  var info = tel ? '' : '<div class="mag-info">' + L.pezzi.length.toLocaleString('it-IT') + ' pezzi · Listone delle ' + parti(new Date(L.t || Date.now())).ora +
    (S.listoneCarica ? ' · aggiorno…' : '') + '<button class="btn-testo" onclick="listoneLocale(true);disegna()">Aggiorna</button></div>';
  var chips = tel ? '' : '<div class="chips filtri-mag">' + FILTRI_MAG.map(function (x) {
    return '<button class="chip' + (f === x[0] ? ' on' : '') + '" onclick="S.filtroMag=\'' + x[0] + '\';aggiornaVista(document.getElementById(\'risMag\'),risultatiLocali())">' + x[1] + '</button>';
  }).join('') + '</div>';
  if (q.length < 2) return info + chips + '<p class="nota">' + (tel ? L.pezzi.length.toLocaleString('it-IT') + ' pezzi. ' : '') + 'Scrivi un nome (es. "noctis"), una serie ("1s", "mythos") o tutti e due ("gheos 1s").</p>';
  var sg = suggeriti('q', q); info += sg;
  var tutti = cercaLocale(q, L), gruppo = nomeGruppo(q, L), ris = tutti.filter(function (p) { return filtraMag(p, f); });
  if (!ris.length) return info + chips + '<div class="vuoto"><b>' + (tutti.length ? 'Nessun pezzo con questo filtro' : sg ? 'Nessun nome così' : 'Niente nel Listone') + '</b>' +
    (tutti.length ? plur(tutti.length, 'risultato', 'risultati') + ' senza filtro.' : sg ? 'Tocca il gruppo qui sopra o continua a scrivere.' : 'Prova con meno lettere o con la serie (es. "noctis 1s").') + '</div>';
  if (S.magQ !== q + f) { S.magQ = q + f; S.magMax = LISTONE_MAX_RIGHE; }
  S.risMag = ris.slice(0, S.magMax);
  var perSerie = {}, titoli = !tel; ris.forEach(function (p) { if ((perSerie[p.serie] = (perSerie[p.serie] || 0) + 1) > 1) titoli = true; });   // telefono: il titolo della serie solo se raggruppa, tanto è scritta in ogni riga
  var h = info + chips + '<p class="nota conta-mag">' + (gruppo ? '<b>' + esc(gruppo) + '</b>, ' + plur(ris.length, 'pezzo', 'pezzi') : plur(ris.length, 'risultato', 'risultati')) + (f !== 'tutti' ? ' (su ' + tutti.length + ')' : '') + (tel && !gruppo ? ' per ' + esc(q) : '') + '</p>' + arrScelta(), serie = null;
  S.risMag.forEach(function (p, i) {
    if (titoli && p.serie !== serie) {
      serie = p.serie;
      h += '<h2 class="sez">' + esc(serie) + '<span class="dx">' + perSerie[serie] + '</span></h2>';
    }
    var n = function (x) { return x == null ? '–' : x; }, apre = '" data-k="' + esc(grK(p)) + '"><button class="pz-apri" onclick="apriPezzo(' + i + ')">', arr = '</button>' + arrPasso(p, S.arrCosa || 'pers') + '</div>';   // un bottone non può contenerne altri: la riga è un div
    if (tel) {
      h += '<div class="voce pz-riga tel' + apre + miniPezzo(p.scheda, p.nome, { popolo: p.popolo, cls: 'l' }) + '<span class="corpo"><span class="cima"><span class="t1">' + esc(p.nome) + (p.signore ? ' <span class="signore">S</span>' : '') + '</span></span><span class="t2">' +
        (p.ebay.pers || p.ebay.carta ? '<span class="eb si">Su eBay</span>' : p.ebay.annunci ? '<span class="eb">Su eBay, 0 copie</span>' : '<span class="eb">Non su eBay</span>') + ' · ' + [p.serie, p.popolo].filter(Boolean).map(esc).join(', ') + (p.note ? ' · ' + esc(p.note) : '') + '</span>' +
        '<span class="n4t"><span><b>' + n(p.tot) + '</b> in tutto</span><span><b>' + n(p.roma) + '</b> Roma</span><span><b>' + n(p.prato) + '</b> Prato</span><span><b>' + n(p.carta) + '</b> carte</span></span></span>' + arr; return;
    }
    var eb = p.ebay.pers || p.ebay.carta ? '<span class="eb si">eBay</span>' : p.ebay.annunci ? '<span class="eb">eBay 0</span>' : '';
    h += '<div class="voce pz-riga' + apre + miniPezzo(p.scheda, p.nome, { popolo: p.popolo, cls: 'm' }) + '<span class="corpo"><span class="t1">' + esc(p.nome) +
      (p.signore ? ' <span class="signore">S</span>' : '') + '</span><span class="t2">' + esc(p.popolo || '') + (p.note ? ' · ' + esc(p.note) : '') + '</span></span>' + eb +
      '<span class="n4"><span><b>' + n(p.tot) + '</b>TOT</span><span><b>' + n(p.roma) + '</b>Roma</span><span><b>' + n(p.prato) + '</b>Prato</span><span><b>' + n(p.carta) + '</b>Carte</span></span>' + arr;
  });
  if (ris.length > S.risMag.length) h += '<button class="voce" onclick="S.magMax=1e4;aggiornaVista(document.getElementById(\'risMag\'),risultatiLocali())"><span class="corpo"><span class="t1">Mostra gli altri ' + (ris.length - S.risMag.length) + '</span><span class="t2">Oppure aggiungi una parola o la serie per restringere</span></span></button>';
  return h;
}
function apriPezzo(i) {
  var p = S.risMag && S.risMag[i]; if (!p) return;
  var k = p.scheda + '|' + p.row + '|', num = function (x) { return parseInt(CIFRE[k + x], 10); }, d = p.tot - num('tot'), zero = !p.roma && num('roma') > 0 ? 'Roma' : !p.prato && num('prato') > 0 ? 'Prato' : '';
  apriFoglio(schedaPezzo(p), suPC() ? p.nome : 'Magazzino'); if (d) glory('pezzo', { d: d, zero: zero, k: k + 'tot' });   // numero cambiato dall'ultima volta che l'hai guardato
}
// la miniatura della riga appena toccata: se apre una finestra con la foto grande, è quella che cresce. Vale per ogni riga con una foto vera, senza altro codice
document.addEventListener('click', function (e) {
  var r = e.target.closest && e.target.closest('#vista .voce, #vista tr[onclick], #vista .card'), m = r && r.querySelector('.mini'), i = m && m.querySelector('img');
  S.toccata = i && i.complete && i.naturalWidth ? m : null; setTimeout(function () { S.toccata = null; }, 0);
}, true);
/** la miniatura della riga cresce fino alla foto della scheda, e tornando rifà la strada. Vola una copia: la scheda sotto è già quella vera */
function volaFoto(apre) {
  var x = S.fotoDa, f = document.getElementById('foglio'), g = f.querySelector('.mini.xl'); if (!apre) S.fotoDa = null; if (g && !g.querySelector('img')) return;
  if (!x || !g || !x.riga.isConnected || S.foglio !== x.titolo || fermo() || !g.animate) return;
  var r = x.riga.getBoundingClientRect(), b = g.getBoundingClientRect(), q = f.getBoundingClientRect(); if (!r.width || r.bottom < 0 || r.top > window.innerHeight) return;
  var sx = apre ? b.left - q.left + f.offsetLeft : b.left, su = apre ? b.top - q.top + f.offsetTop : b.top;   // aprendo la finestra sta ancora salendo: conta dove arriva
  var c = g.cloneNode(true); c.removeAttribute('onclick'); c.setAttribute('aria-hidden', 'true');
  c.style.cssText += ';position:fixed;margin:0;z-index:40;pointer-events:none;transform-origin:0 0;left:' + sx + 'px;top:' + su + 'px;width:' + b.width + 'px;height:' + b.height + 'px';
  document.body.appendChild(c); g.style.visibility = 'hidden';
  var piccola = { transform: 'translate(' + (r.left - sx) + 'px,' + (r.top - su) + 'px) scale(' + r.width / b.width + ')' }, grande = { transform: 'none' };
  var via = function () { c.remove(); g.style.visibility = ''; };
  c.animate(apre ? [piccola, grande] : [grande, piccola], { duration: 260, easing: CURVA }).finished.then(via, via);
}
/** telefono: scheda come una pagina, foto grande, numeri, carta, stato su eBay e i tre comandi in fondo */
function schedaTel(p) {
  var n = function (x) { return x == null ? '–' : x; }, carte = cartaPezzo(p);
  var righe = [['pers', 'Personaggio'], ['carta', 'Carta']].filter(function (x) { return p.vendibili[x[0]] != null || p.prezzo[x[0]]; }).map(function (x) {
    var k = x[0], v = p.vendibili[k] == null ? '' : p.ebay[k] ? '<span class="si">' + p.ebay[k] + ' in vendita</span>' : '<span>non in vendita</span>';
    return '<div class="sch-eb"><b>' + x[1] + '</b>' + v + (p.prezzo[k] ? '<span class="st">stima ' + euro(p.prezzo[k], 0) + '</span>' : '') + (p.vendibili[k] != null && !p.ebay[k] && p.soglia[k] ? '<div class="det">' + esc(p.soglia[k].charAt(0).toUpperCase() + p.soglia[k].slice(1)) + '</div>' : '') + '</div>'; }).join('');
  return '<div class="card sch-pz"><div class="cima">' + miniPezzo(p.scheda, p.nome, { foto: p.foto, popolo: p.popolo, cls: 'xl' }) + '<div style="min-width:0"><h2' + (p.nome.length > 24 ? ' class="lungo"' : '') + '>' + vaiPz(p, true) + '</h2><div class="det">' + vaiPz(p, false) + (p.popolo ? '<br>' + esc(p.popolo) : '') + '</div>' + (p.signore ? '<span class="signore">Signore</span>' : '') + '</div></div>' + daPratoTag(p) +
    (p.note ? '<p class="nota">Nota: ' + esc(p.note) + '</p>' : '') +
    '<div class="stat">' + [['tot', 'In tutto'], ['roma', 'Roma'], ['prato', 'Prato'], ['carta', 'Carte']].map(function (x) {
      return '<div><div class="n"' + (p.row ? ' data-cifre="' + esc(p.scheda + '|' + p.row + '|' + x[0]) + '"' : '') + '>' + n(p[x[0]]) + '</div><div class="l">' + x[1] + '</div></div>'; }).join('') + '</div>' + carte +
    '<h3>Su eBay</h3>' + righe + (p.ebay.annunci ? '' : '<div class="sch-eb"><span>Nessun annuncio eBay collegato</span></div>') +
    '<div class="sch-piede"><button class="btn2" onclick="apriCorreggi(\'' + escJs(registraPezzo(p)) + '\')">Correggi</button><button class="btn2" onclick="apriRegistra(\'arrivo\',\'' + escJs(p.nome + ' ' + p.serie) + '\')">Arrivato</button><button class="btn" onclick="apriRegistra(\'vendita\',\'' + escJs(p.nome + ' ' + p.serie) + '\')">Venduto</button></div></div>';
}
/** finché la prima copia (o la prima carta) è da portare a Prato, la scheda lo dice */
function daPratoTag(p) {
  return !p.daPrato ? '' : '<span class="a-prato">' + (/pers/.test(p.daPrato) ? '1 in collezione, da portare a Prato' : '') + (/carta/.test(p.daPrato) ? (/pers/.test(p.daPrato) ? ' · carta' : 'Prima carta') + ' da portare a Prato' : '') + '</span>';
}
function schedaPezzo(p) {
  if (!suPC()) return schedaTel(p);
  var n = function (x) { return x == null ? '–' : x; };
  var h = '<div class="card"><div class="riga">' + miniPezzo(p.scheda, p.nome, { foto: p.foto, popolo: p.popolo, cls: 'xl' }) + '<div style="flex:1;min-width:0"><div class="tit" style="font-size:20px">' + vaiPz(p, true) + '</div>' +
    '<div class="det">' + vaiPz(p, false) + (p.popolo ? ', ' + esc(p.popolo) : '') + '</div>' + (p.signore ? '<span class="signore">Signore</span>' : '') + daPratoTag(p) +
    (p.note ? '<div class="det" style="color:var(--medio)">Nota: ' + esc(p.note) + '</div>' : '') + '</div></div>' +
    '<div class="stat">' + [['tot', 'TOT'], ['roma', 'Roma'], ['prato', 'Prato'], ['carta', 'Carte']].map(function (x) {
      return '<div><div class="n"' + (p.row ? ' data-cifre="' + esc(p.scheda + '|' + p.row + '|' + x[0]) + '"' : '') + '>' + n(p[x[0]]) + '</div><div class="l">' + x[1] + '</div></div>'; }).join('') + '</div>' + cartaPezzo(p);
  var t = [];
  if (p.vendibili.pers != null) t.push(p.ebay.pers ? 'Su eBay il personaggio è in vendita, ' + plur(p.ebay.pers, 'copia', 'copie') + '.' :
    'Su eBay il personaggio non è in vendita' + (p.soglia.pers ? ': ' + p.soglia.pers : '') + '.');
  if (p.vendibili.carta != null) t.push(p.ebay.carta ? 'La carta è in vendita, ' + plur(p.ebay.carta, 'copia', 'copie') + '.' : 'La carta non è in vendita' + (p.soglia.carta ? ': ' + p.soglia.carta : '') + '.');
  var pr = [];
  if (p.prezzo.pers) pr.push(euro(p.prezzo.pers, 0) + ' il personaggio'); if (p.prezzo.carta) pr.push(euro(p.prezzo.carta, 0) + ' la carta');
  if (pr.length) t.push('Stima ' + pr.join(', ') + '.');
  if (!p.ebay.annunci) t.push('Nessun annuncio eBay collegato.');
  return h + (t.length ? '<p class="pezzo-txt">' + esc(t.join(' ')) + '</p>' : '') +
    '<div class="azioni"><button class="btn2" onclick="apriCorreggi(\'' + escJs(registraPezzo(p)) + '\')">Correggi</button><button class="btn2" onclick="apriRegistra(\'vendita\',\'' + escJs(p.nome + ' ' + p.serie) + '\')">Venduto</button><button class="btn2" onclick="apriRegistra(\'arrivo\',\'' + escJs(p.nome + ' ' + p.serie) + '\')">Arrivato</button></div></div>';
}
// ======================= C1 · CORREGGI UN PEZZO (dalla 2026-12-23.2) =======================
/* TOT, ROMA, Carte e Note di un pezzo, per le cose che non sono una vendita o un arrivo (conteggio sbagliato, carta ritrovata…).
 * Ogni campo cambiato è una "Correzione" nello Storico e si annulla da lì. Se il Listone è cambiato nel frattempo, la porta rifiuta. */
var PEZZI = {};
function registraPezzo(p) { var k = p.scheda + '|' + p.row; PEZZI[k] = p; return k; }
function apriCorreggi(k) {
  var p = PEZZI[k]; if (!p) return;
  var num = function (id, lab, v, c) {
    if (v == null) return '';
    return '<label class="lab" for="' + id + '">' + lab + '</label><div class="passo"><button class="btn2" onclick="passo(\'' + id + '\',-1)">−</button>' +
      '<input class="campo" id="' + id + '" type="number" inputmode="numeric" min="0" step="1" value="' + v + '" data-da="' + v + '"><button class="btn2" onclick="passo(\'' + id + '\',1)">+</button></div>';
  };
  var h = '<p class="aiuto" style="margin-top:0">' + esc(p.nome) + ' · ' + esc(p.serie) + '. Per una vendita o un arrivo usa Registra: qui si corregge un conteggio.</p>' +
    num('cTot', 'TOT', p.tot) + num('cRoma', 'Roma', p.roma) + num('cCarta', 'Carte', p.carta) +
    '<label class="lab" for="cNote">Note</label><input class="campo" id="cNote" value="' + esc(p.note || '') + '" data-da="' + esc(p.note || '') + '">' +
    '<label class="lab" for="cMotivo">Perché (facoltativo, va nello Storico)</label><input class="campo" id="cMotivo" placeholder="es. ricontati, carta ritrovata">' +
    '<button class="btn largo" style="margin-top:16px" id="cSalva" onclick="salvaCorreggi(\'' + escJs(k) + '\')">Salva</button>';
  apriFoglio(h, 'Correggi');
}
function passo(id, d) { var el = document.getElementById(id); el.value = Math.max(0, (Number(el.value) || 0) + d); if (ERR[id]) segnaErrore(id); }
function salvaCorreggi(k) {
  var p = PEZZI[k], motivo = document.getElementById('cMotivo').value, campi = [];
  [['tot', 'cTot'], ['roma', 'cRoma'], ['carta', 'cCarta'], ['note', 'cNote']].forEach(function (x) {
    var el = document.getElementById(x[1]); if (!el) return;
    var da = el.getAttribute('data-da'), a = el.value;
    if (x[0] === 'note' ? a.trim() !== da.trim() : Number(a) !== Number(da)) campi.push({ campo: x[0], da: x[0] === 'note' ? da : Number(da), a: x[0] === 'note' ? a : Number(a) });
  });
  if (!campi.length) { toast('Niente da cambiare', true); return; }
  var intero = function (el) { return el.value.trim() !== '' && Number(el.value) >= 0 && Number(el.value) % 1 === 0; }, no = ['cTot', 'cRoma', 'cCarta'].filter(function (id) { var el = document.getElementById(id); return el && el.value !== el.getAttribute('data-da') && !intero(el); })[0];
  if (no) { sbagliato(no, 'Scrivi un numero intero da 0 in su', intero); return; }
  var msg = [], attesa_ = null, catena = Promise.resolve();
  campi.forEach(function (c) {
    catena = catena.then(function () { return apiScrivi('correggi', { scheda: p.scheda, riga: p.row, nome: p.nome, serie: p.serie, campo: c.campo, da: c.da, a: c.a, motivo: motivo }); })
      .then(function (r) { msg.push(r.messaggio); if (r.stato) { S.dati.stato = r.stato; S.quando.stato = Date.now(); } p[c.campo] = c.a; }, function (e) { if (!e.inCoda) throw e; attesa_ = e; });   // in coda: va accodato anche il campo dopo
  });
  finche('cSalva', '', function () { return catena; }).then(function () {
    if (attesa_) return errore(attesa_);
    listoneCambiato(); dimenticaStorico(); chiudiFoglio(); S.cercaRis = null; disegna(); toast(msg.join(' · '));
  }).catch(function (e) { listoneCambiato(); if (msg.length) toast(msg.join(' · ') + ' — poi: ' + e.message, true); else errore(e); });
}

// ======================= F2 (dalla 2026-12-24.2): GRIGLIA DEL MAGAZZINO, SU PC =======================
/* Magazzino → Griglia: una serie come nel foglio, da cambiare con tastiera e mouse. Due modalità:
 *  - Correggi: il numero scritto è quello che va nel Listone (TOT, Roma, Carte, prezzi, note); −1 Roma toglie da TOT e Roma, −1 Prato solo dal TOT;
 *  - Arrivi: quante copie sono arrivate; dove vanno (Roma, Prato, cesto) lo decide il Listone con le regole di Registra → Arrivo.
 * Le modifiche non salvate restano sul PC (localStorage). "da" è il valore visto al primo tocco: se intanto cambia, il pezzo non si salva. */
var GR_CAMPI = [['tot', 'TOT'], ['roma', 'Roma'], ['carta', 'Carte'], ['prezzoPers', '€ pers.'], ['prezzoCarta', '€ carta'], ['note', 'Note']];
var GR_NOMI = { tot: 'TOT', roma: 'Roma', carta: 'Carte', prezzoPers: 'Prezzo', prezzoCarta: 'Prezzo carta', note: 'Note' };
function gr() {
  if (!S.gr) {
    var c = null; try { c = JSON.parse(localStorage.getItem('gloryGriglia') || 'null'); } catch (e) {}
    S.gr = { modo: (c && c.modo) || 'correggi', serie: c ? c.serie : null, q: '', mod: (c && c.mod) || {}, arr: (c && c.arr) || {}, ven: (c && c.ven) || {} }; S.arrDi = null;
  }
  if (S.listone && S.arrDi !== S.listone) { S.arrDi = S.listone; arrAlPosto(); }
  return S.gr;
}
function grRicorda() { try { salvaSicuro('gloryGriglia', JSON.stringify({ modo: S.gr.modo, serie: S.gr.serie, mod: S.gr.mod, arr: S.gr.arr, ven: S.gr.ven })); } catch (e) {} }
/** memoria piena: prima si buttano le copie dei dati, che si rileggono */
function salvaSicuro(k, t) {
  try { localStorage.setItem(k, t); } catch (e) { Object.keys(localStorage).forEach(function (x) { if (/^gd:/.test(x)) localStorage.removeItem(x); }); localStorage.setItem(k, t); }
}
function grK(p) { return p.scheda + '|' + p.row; }
function grVal(p, c) { var v = c === 'prezzoPers' ? p.prezzo.pers : c === 'prezzoCarta' ? p.prezzo.carta : p[c]; return v === undefined ? null : v; }
function grC(p, c) {   // la colonna c'è per questo pezzo?
  return c === 'note' || (c === 'prezzoPers' ? p.vendibili.pers != null : c === 'prezzoCarta' ? p.vendibili.carta != null : p[c] != null);
}
function grMostra(c, v) { return v == null ? '' : /^prezzo/.test(c) ? String(v).replace('.', ',') : String(v); }
/** quello che c'è scritto nella cella (testo) */
function grTesto(p, c) { var m = gr().mod[grK(p)]; m = m && m.c[c]; return m ? m.a : grMostra(c, grVal(p, c)); }
/** testo → valore; undefined se non è valido */
function grLeggi(c, t) {
  t = String(t).trim();
  if (c === 'note') return t;
  if (/^prezzo/.test(c)) return /^\d{1,5}([.,]\d{1,2})?$/.test(t) ? Number(t.replace(',', '.')) : undefined;
  return /^\d{1,4}$/.test(t) ? Number(t) : undefined;
}
function grMetti(p, c, t) {
  var g = gr(), k = grK(p), m = g.mod[k] || (g.mod[k] = { nome: p.nome, serie: p.serie, c: {} }), da = m.c[c] ? m.c[c].da : grVal(p, c);
  var v = grLeggi(c, t);
  if (v === (c === 'note' ? String(da || '').trim() : da) || (da == null && String(t).trim() === '')) delete m.c[c]; else m.c[c] = { da: da, a: String(t) };
  if (!Object.keys(m.c).length) delete g.mod[k];
  grRicorda();
}
/** cosa non va in un pezzo modificato ('' se è tutto a posto) */
function grProblema(p, m) {
  if (!p || p.nome !== m.nome) return 'nel foglio questa riga è cambiata';
  var out = '';
  Object.keys(m.c).forEach(function (c) {
    var x = m.c[c], ora = grVal(p, c);
    if (out) return;
    if ((c === 'note' ? String(ora || '').trim() !== String(x.da || '').trim() : ora !== x.da)) out = c === 'note' ? 'le note sono cambiate nel foglio' : GR_NOMI[c] + ' è cambiato: era ' + (x.da == null ? 'vuoto' : grMostra(c, x.da)) + ', ora è ' + (ora == null ? 'vuoto' : grMostra(c, ora));
    else if (grLeggi(c, x.a) === undefined) out = GR_NOMI[c] + ': ' + (/^prezzo/.test(c) ? 'scrivi un prezzo (es. 4,50)' : 'scrivi un numero intero');
  });
  return out;
}
function grPezzo(k) { if (S.grDi !== S.listone) { S.grDi = S.listone; S.grMappa = {}; S.listone.pezzi.forEach(function (p) { S.grMappa[grK(p)] = p; }); } return S.grMappa[k]; }

function vGriglia() {
  var g = gr(), L = listoneLocale(), h = testa('Griglia', '<div class="schede"><button class="' + (g.modo === 'correggi' ? 'on' : '') + '" onclick="grModo(\'correggi\')">Correggi</button>' +
    '<button class="' + (g.modo === 'arrivi' ? 'on' : '') + '" onclick="grModo(\'arrivi\')">Arrivi</button></div>', true);
  if (!suPC()) return h + '<div class="vuoto"><b>La griglia è per il PC</b>Sul telefono cerca il pezzo in Magazzino: + per gli arrivi, Correggi nella sua scheda.</div>';
  if (!L) return h + (S.listoneErr ? '<div class="vuoto"><b>Listone non letto</b>' + esc(S.listoneErr.e.message) + '<br><button class="btn2" onclick="listoneLocale(true);disegna()">Riprova</button></div>' : '<div class="caricamento">Leggo il Listone…</div>');
  var schede = [], visti = {};
  L.pezzi.forEach(function (p) { if (!visti[p.scheda]) { visti[p.scheda] = 1; schede.push(p.scheda); } });
  if (g.serie === null || (g.serie && !visti[g.serie])) g.serie = schede[0];
  h += '<div class="gr-su"><div class="chips">' + schede.concat(['']).map(function (s) {
    return '<button class="chip' + (g.serie === s && !g.q ? ' on' : '') + '" data-serie="' + esc(s) + '" onclick="grSerie(this.getAttribute(\'data-serie\'))">' + esc(s || 'Tutte') + '</button>';
  }).join('') + '</div><label class="cerca">' + ICO.cerca + '<input id="qGr" type="search" autocomplete="off" placeholder="Cerca in tutte le serie" value="' + esc(g.q) + '" oninput="grCerca(this.value)" aria-label="Cerca nella griglia"></label>' +
    '<p class="nota">' + (g.modo === 'arrivi' ? 'Scrivi quante copie sono arrivate: Roma, Prato o cesto li sceglie il Listone, come in Registra. '
      : 'Il numero scritto è quello che va nel Listone. Prato si calcola da solo. ') + 'Invio scende, Tab va avanti, + e − cambiano di 1, Esc rimette com\'era. ' +
    'Listone delle ' + parti(new Date(L.t || Date.now())).ora + (S.listoneCarica ? ' · aggiorno…' : '') + ' <button class="btn-testo" onclick="listoneLocale(true);disegna()">Aggiorna</button></p></div>';
  return h + '<div id="grTab">' + grTabella() + '</div><div id="grBarra" class="barra-portati">' + grBarra() + '</div>';
}
function grTabella() {
  var g = gr(), L = S.listone, arr = g.modo === 'arrivi', q = g.q.trim(), sez = null;
  var l = q.length >= 2 ? cercaLocale(q, L) : L.pezzi.filter(function (p) { return !g.serie || p.scheda === g.serie; });
  var su = q.length >= 2 ? suggeriti('qGr', q) : '', gn = q.length >= 2 ? nomeGruppo(q, L) : ''; if (gn) su += '<p class="nota conta-mag"><b>' + esc(gn) + '</b>, ' + plur(l.length, 'pezzo', 'pezzi') + '</p>';
  if (!l.length) return su + '<div class="vuoto"><b>Niente nel Listone</b>Prova con meno lettere.</div>';
  var h = su + '<table class="gr-tab"><thead><tr><th>Nome</th>' + (arr ? '<th>TOT</th><th>Roma</th><th>Prato</th><th>Carte</th><th>Arrivati</th><th>Carte arrivate</th>'
    : '<th>TOT</th><th>Roma</th><th>Prato</th><th>Carte</th><th>Venduto</th><th>€ pers.</th><th>€ carta</th><th>Note</th>') +
    '</tr></thead><tbody onkeydown="grTasto(event)" oninput="grScrive(event)" onclick="grClic(event)" onfocusin="if(event.target.select)event.target.select()">';
  l.forEach(function (p) {
    var s = (g.serie && !q ? '' : p.serie + ' · ') + (p.popolo || '');
    if (s !== sez) { sez = s; if (s) h += '<tr class="gr-sez"><td colspan="' + (arr ? 7 : 9) + '">' + esc(s) + '</td></tr>'; }
    h += grRiga(p, arr);
  });
  return h + '</tbody></table>';
}
function grRiga(p, arr) {
  var k = grK(p), id = 'gr-' + p.ordine + '-' + p.row + '-', st = grStato(p), n = function (x) { return x == null ? '–' : x; };
  var cella = function (c, cls) {
    if (!grC(p, c)) return '<td class="n">–</td>';
    return '<td class="' + cls + '"><input id="' + id + c + '" data-c="' + c + '" class="' + (st.c[c] || '') + '" autocomplete="off"' + (c === 'note' ? '' : ' inputmode="decimal"') + ' value="' + esc(grTesto(p, c)) + '" aria-label="' + esc(GR_NOMI[c] + ' di ' + p.nome) + '"></td>';
  };
  var h = '<tr data-k="' + esc(k) + '" class="' + st.cls + '"><td class="gr-nome">' + fotoRiga(p.scheda, p.nome, false, p.popolo) + vaiPz(p, true).replace('<button', '<button tabindex="-1"') + (p.signore ? ' <span class="signore">S</span>' : '') + '<span class="gr-err">' + st.err + '</span></td>';
  if (arr) {
    var a = gr().arr[k] || {}, ar = function (c, lab) {
      return '<td class="n gr-arr"><input id="' + id + c + '" data-c="' + c + '" inputmode="numeric" autocomplete="off" class="' + (a[c] ? 'mod' : '') + '" value="' + esc(a[c] || '') + '" aria-label="' + esc(lab + ' di ' + p.nome) + '"><button tabindex="-1" class="gr-b" data-az="piu-' + c + '" aria-label="Una in più">+1</button></td>';
    };
    return h + '<td class="n">' + n(p.tot) + '</td><td class="n">' + n(p.roma) + '</td><td class="n">' + n(p.prato) + '</td><td class="n">' + n(p.carta) + '</td>' +
      (p.tot == null ? '<td class="n">–</td>' : ar('pers', 'Copie arrivate')) + (p.carta == null ? '<td class="n">–</td>' : ar('carta', 'Carte arrivate')) + '</tr>';
  }
  var b = function (az, t, ok, tit) { return '<button tabindex="-1" class="gr-b" data-az="' + az + '"' + (ok ? '' : ' disabled') + ' title="' + tit + '">' + t + '</button>'; };
  return h + cella('tot', 'n') + cella('roma', 'n') + '<td class="n gr-prato">' + n(st.prato) + '</td>' + cella('carta', 'n') +
    '<td class="gr-azioni">' + b('roma', '−1 Roma', st.puoRoma, 'Venduto da Roma: TOT −1 e Roma −1') + b('prato', '−1 Prato', st.puoPrato, 'Venduto da Prato: TOT −1') + b('carta', '−1 Carta', st.puoCarta, 'Venduta la carta: Carte −1') + '</td>' +
    cella('prezzoPers', 'n') + cella('prezzoCarta', 'n') + cella('note', 'gr-note') + '</tr>';
}
/** classi, avviso, Prato e bottoni di una riga, con le modifiche in corso */
function grStato(p) {
  var g = gr(), m = g.modo === 'correggi' && g.mod[grK(p)], out = { c: {}, cls: '', err: '' };
  if (m) {
    var pr = grProblema(p, m);
    Object.keys(m.c).forEach(function (c) { out.c[c] = grLeggi(c, m.c[c].a) === undefined ? 'mod male' : 'mod'; });
    out.cls = pr ? 'gr-no' : 'gr-si';
    if (pr) out.err = esc(pr) + ' <button tabindex="-1" class="btn-testo" data-az="rifai">Togli la modifica</button>';
  }
  var t = grLeggi('tot', grTesto(p, 'tot')), r = grLeggi('roma', grTesto(p, 'roma')), c = grLeggi('carta', grTesto(p, 'carta'));
  out.prato = t === undefined || r === undefined ? null : Math.max(0, t - r - 1);   // una copia è della collezione, come nel resto dell'app
  out.puoRoma = t > 0 && r > 0; out.puoPrato = t > 0 && t > (r || 0); out.puoCarta = c > 0;
  return out;
}
/** aggiorna la riga senza ridisegnare la tabella (il cursore resta dov'è) */
function grAggiorna(p, tr) {
  if (tr) {
    var st = grStato(p), arr = gr().modo === 'arrivi', a = gr().arr[grK(p)] || {};
    tr.className = st.cls; tr.querySelector('.gr-err').innerHTML = st.err;
    Array.prototype.forEach.call(tr.querySelectorAll('input'), function (i) {
      var c = i.getAttribute('data-c'), v = arr ? String(a[c] || '') : grTesto(p, c);
      i.className = arr ? (a[c] ? 'mod' : '') : st.c[c] || ''; if (i.value !== v) i.value = v;
    });
    if (!arr) {
      tr.querySelector('.gr-prato').textContent = st.prato == null ? '–' : st.prato;
      [['roma', st.puoRoma], ['prato', st.puoPrato], ['carta', st.puoCarta]].forEach(function (x) { tr.querySelector('[data-az="' + x[0] + '"]').disabled = !x[1]; });
    }
  }
  S.armato = null;
  var b = document.getElementById('grBarra'); if (b) b.innerHTML = grBarra();
}
function grMettiArr(p, c, t, dove) {
  var g = gr()[dove || 'arr'], k = grK(p), a = g[k] || (g[k] = {}), n = Math.min(99, Number(String(t).replace(/\D/g, '')) || 0);
  if (n) a[c] = n; else delete a[c];
  a.nome = p.nome; a.serie = p.serie;   // se il foglio si sposta si ritrova da qui
  if (!a.pers && !a.carta) delete g[k];
  grRicorda();
}
function grScrive(e) {
  var tr = e.target.closest('tr[data-k]'), c = e.target.getAttribute('data-c'), p = tr && grPezzo(tr.getAttribute('data-k')); if (!p || !c) return;
  if (gr().modo === 'arrivi') grMettiArr(p, c, e.target.value); else grMetti(p, c, e.target.value);
  grAggiorna(p, tr);
}
function grTasto(e) {
  var i = e.target, c = i.getAttribute('data-c'), tr = i.closest('tr[data-k]'); if (!c || !tr || e.ctrlKey || e.metaKey || e.altKey) return;
  var p = grPezzo(tr.getAttribute('data-k')), arr = gr().modo === 'arrivi';
  if (e.key === 'Enter' || e.key === 'ArrowDown' || e.key === 'ArrowUp') {
    e.preventDefault();
    var su = e.key === 'ArrowUp' || (e.key === 'Enter' && e.shiftKey), t = tr, el = null;
    while (!el && (t = su ? t.previousElementSibling : t.nextElementSibling)) el = t.querySelector('input[data-c="' + c + '"]');
    if (el) el.focus();
  } else if ((e.key === '+' || e.key === '-') && c !== 'note') {
    e.preventDefault();
    var v = arr ? Number(i.value) || 0 : grLeggi(c, i.value || '0'); if (v === undefined) return;
    v = Math.max(0, v + (e.key === '+' ? 1 : -1));
    if (arr) grMettiArr(p, c, v); else grMetti(p, c, grMostra(c, Math.round(v * 100) / 100));
    grAggiorna(p, tr);
  } else if (e.key === 'Escape') {
    e.preventDefault(); e.stopPropagation();
    if (arr) grMettiArr(p, c, 0); else { var m = gr().mod[grK(p)]; if (m) { delete m.c[c]; if (!Object.keys(m.c).length) delete gr().mod[grK(p)]; grRicorda(); } }
    grAggiorna(p, tr); i.select();
  }
}
function grClic(e) {
  var b = e.target.closest('[data-az]'), tr = b && b.closest('tr[data-k]'), p = tr && grPezzo(tr.getAttribute('data-k')); if (!p || b.disabled) return;
  var az = b.getAttribute('data-az'), k = grK(p), meno = function (c) { grMetti(p, c, String(grLeggi(c, grTesto(p, c)) - 1)); };
  if (az === 'rifai') { delete gr().mod[k]; grRicorda(); }
  else if (az === 'piu-pers' || az === 'piu-carta') { var c = az.slice(4); grMettiArr(p, c, ((gr().arr[k] || {})[c] || 0) + 1); }
  else if (az === 'roma') { meno('tot'); meno('roma'); }
  else if (az === 'prato') meno('tot');
  else if (az === 'carta') meno('carta');
  grAggiorna(p, tr);
}
function grModo(m) { gr().modo = m; grRicorda(); S.armato = null; disegna(); }
function grSerie(s) { gr().serie = s; gr().q = ''; grRicorda(); disegna(); }
var tGr = null;
function grCerca(v) { gr().q = v; clearTimeout(tGr); tGr = setTimeout(function () { var t = document.getElementById('grTab'); if (t) t.innerHTML = grTabella(); }, 150); }
/** modifiche pronte e ferme (tutte le serie, non solo quella aperta) */
function grConta(dove) {
  var g = gr(), sc = g[dove || 'arr'], out = { pronte: [], ferme: [], copie: 0, arrivi: [], arrFermi: [] };
  Object.keys(g.mod).forEach(function (k) { var p = grPezzo(k), m = g.mod[k], e = grProblema(p, m); (e ? out.ferme : out.pronte).push({ k: k, p: p, m: m, err: e }); });
  Object.keys(sc).forEach(function (k) { var p = grPezzo(k); if (!p) out.arrFermi.push({ k: k, a: sc[k] }); else { out.arrivi.push({ k: k, p: p, a: sc[k] }); out.copie += (sc[k].pers || 0) + (sc[k].carta || 0); } });
  return out;
}
function grBarra() {
  var c = grConta(), arr = gr().modo === 'arrivi', n = arr ? c.arrivi.length + c.arrFermi.length : c.pronte.length + c.ferme.length;
  if (!n) return '';
  return '<div class="gr-barra"><button class="btn2" onclick="grSvuota()">' + (S.armato === 'griglia' ? 'Tocca di nuovo per svuotare' : 'Svuota') + '</button>' +
    (!arr && c.ferme.length ? '<span class="gr-ferme">' + plur(c.ferme.length, 'pezzo da rivedere', 'pezzi da rivedere') + ': ' + esc(c.ferme.slice(0, 3).map(function (x) { return x.m.nome + ' (' + x.m.serie + ')'; }).join(', ')) + (c.ferme.length > 3 ? '…' : '') + '</span>' : '') +
    (arr && c.arrFermi.length ? '<span class="gr-ferme">Da rivedere in Magazzino: ' + esc(c.arrFermi.slice(0, 3).map(function (x) { return x.a.nome || 'pezzo'; }).join(', ')) + '</span>' : '') +
    '<button class="btn" id="grSalva" onclick="' + (arr ? 'grConfermaArrivi()' : 'grConferma()') + '"' + ((arr ? c.arrivi : c.pronte).length ? '' : ' disabled') + '>' +
    (arr ? 'Controlla ' + plur(c.copie, 'arrivo', 'arrivi') : 'Salva ' + plur(c.pronte.length, 'pezzo', 'pezzi')) + '</button></div>';
}
function grSvuota() {
  if (S.armato !== 'griglia') { S.armato = 'griglia'; document.getElementById('grBarra').innerHTML = grBarra(); return; }
  S.armato = null; if (gr().modo === 'arrivi') S.gr.arr = {}; else S.gr.mod = {}; grRicorda(); disegna();
}
function grConferma() {
  var l = grConta().pronte; if (!l.length) return;
  if (l.length > 300) { toast('Sono più di 300 pezzi: salvane 300 alla volta', true); return; }
  apriFoglio('<p class="aiuto" style="margin-top:0">Cambio nel Listone:</p><div class="card" style="margin:8px 0 0">' + l.map(function (x) {
    var v = function (c) { return grLeggi(c, grTesto(x.p, c)); }, t = v('tot'), r = v('roma');
    return '<div class="gr-cambio"><b>' + esc(x.p.nome) + '</b> <span class="det">· ' + esc(x.p.serie) + '</span><br>' + GR_CAMPI.filter(function (c) { return x.m.c[c[0]]; }).map(function (c) {
      var m = x.m.c[c[0]];
      return c[0] === 'note' ? 'Note: ' + esc(m.a.trim() || 'vuote') : GR_NOMI[c[0]] + ' ' + (m.da == null ? 'vuoto' : grMostra(c[0], m.da)) + ' → <b>' + esc(m.a) + '</b>';
    }).join(', ') + (t !== undefined && r !== undefined && r > t ? '<div class="msg-err">Roma è più del TOT: controlla</div>' : '') + '</div>';
  }).join('') + '</div><label class="lab" for="grMotivo">Perché (facoltativo, va nello Storico)</label><input class="campo" id="grMotivo" placeholder="es. inventario di dicembre">' +
    '<p class="aiuto">È un movimento solo: se ti sei sbagliato, lo annulli dallo Storico. Le vendite scritte nel Registro confermale da Vendite, non da qui, altrimenti si scalano due volte.</p>' +
    '<button class="btn largo" style="margin-top:14px" id="grOk" onclick="grInvia()">Salva ' + plur(l.length, 'pezzo', 'pezzi') + '</button>', 'Controlla e salva');
}
function grInvia() {
  var l = grConta().pronte; if (!l.length) return;
  apiScrivi('correggiGruppo', { motivo: document.getElementById('grMotivo').value, pezzi: l.map(function (x) {
    return { scheda: x.p.scheda, riga: x.p.row, nome: x.p.nome, serie: x.p.serie, campi: Object.keys(x.m.c).map(function (c) { return { campo: c, da: x.m.c[c].da, a: grLeggi(c, x.m.c[c].a) }; }) };
  }) }).then(function (r) {
    r.fatti.forEach(function (f) {   // subito anche nel Listone in memoria, poi si rilegge
      var k = f.scheda + '|' + f.riga, p = grPezzo(k), m = S.gr.mod[k]; if (!p || !m) return;
      Object.keys(m.c).forEach(function (c) { var v = grLeggi(c, m.c[c].a); if (c === 'prezzoPers') p.prezzo.pers = v; else if (c === 'prezzoCarta') p.prezzo.carta = v; else p[c] = v; });
      if (p.tot != null && p.roma != null) p.prato = Math.max(0, p.tot - p.roma - 1);
      delete S.gr.mod[k];
    });
    grRicorda();
    if (r.stato) { S.dati.stato = r.stato; S.quando.stato = Date.now(); }
    dimenticaStorico(); dimentica('oggi'); dimentica('portare'); chiudiFoglio(); listoneLocale(true); disegna();
    toast(r.messaggio + (r.fermati.length ? '. Fermi: ' + r.fermati.slice(0, 3).map(function (f) { return f.nome + ' (' + f.errore + ')'; }).join(', ') + (r.fermati.length > 3 ? ' e altri ' + (r.fermati.length - 3) : '') : ''), !!r.fermati.length);
  }).catch(function (e) { listoneLocale(true); errore(e); });
}
/** righe esatte per l'anteprima, dagli arrivi o dalle vendite scelte */
function arrRighe(dove) {
  var righe = [];
  grConta(dove).arrivi.forEach(function (x) { ['pers', 'carta'].forEach(function (c) {
    if (x.a[c]) righe.push({ chi: { k: x.k, nome: x.p.nome, serie: x.p.serie }, scheda: x.p.scheda, row: x.p.row, nome: x.p.nome, serie: x.p.serie, scritto: '', cosa: c, qta: x.a[c], includi: true, stato: 'ok' });
  }); });
  return righe;
}
/** Arrivi: la stessa anteprima e conferma di Registra → Arrivo (regole del Listone, valori ricontrollati al momento di scrivere) */
function grConfermaArrivi() {
  var righe = arrRighe('arr'), lista = fogloAperto(), libera; if (!righe.length) return;
  S.registra = null;
  if (lista) libera = blocca('arrOk', 'Calcolo dove vanno…'); else apriFoglio('<div class="caricamento">Calcolo dove vanno…</div>', 'Arrivo');   // dall'elenco: resta lì finché non c'è la risposta
  apiScrivi('anteprima', { prop: { tipo: 'arrivo', testo: 'scelti nel Magazzino dell\'app', origine: null, avvisi: [], righe: righe, griglia: true } }).then(function (p) {
    if (libera) libera(false); if (fogloAperto() && S.foglio === (lista ? 'Arrivi' : 'Arrivo')) mostraProp(p);
  }).catch(function (e) { if (libera) libera(false); else chiudiFoglio(); errore(e); });
}
function grArriviFatti() {
  dimenticaStorico(); dimentica('portare'); listoneLocale(true);
}

// ---------- arrivi e vendite veloci: − numero + nelle righe della ricerca (dalla 2027-01-03.4, vendite dalla 2027-01-03.7) ----------
/* Gli arrivi sono quelli della Griglia (gr().arr, in gloryGriglia): { 'scheda|riga': { pers, carta, nome, serie } }. Le vendite stanno a parte, fatte uguali, in gr().ven: la Griglia non le vede. Un tocco cambia solo la riga e il totale, senza ridisegni.
 * Un pezzo sta o nella selezione o nella coda, mai in tutte e due: arrDaCoda() lo toglie quando la scrittura entra in coda e lo rimette se il Listone la rifiuta, anche dopo aver riaperto l'app. */
/** Listone riletto: se le righe del foglio si sono spostate il pezzo si ritrova da nome e serie; se non è certo si ferma (chiave '?…') e lo decide Ruben */
function arrAlPosto() { arrSegue('arr'); arrSegue('ven'); }
function arrSegue(dove) {
  var vecchi = S.gr[dove], nuovi = {}, spostati = [];
  Object.keys(vecchi).forEach(function (k) { var p = grPezzo(k), a = vecchi[k]; if (p && (!a.nome || a.nome === p.nome && a.serie === p.serie)) nuovi[k] = a; else spostati.push(k); });
  if (!spostati.length) return;
  spostati.forEach(function (k) {
    var a = vecchi[k], q = k.replace(/^\?/, ''), sc = q.slice(0, q.lastIndexOf('|')), l = S.listone.pezzi.filter(function (p) { return p.scheda === sc && p.nome === a.nome && p.serie === a.serie; });
    arrSomma(nuovi, l.length === 1 ? grK(l[0]) : '?' + q, a);
  });
  S.gr[dove] = nuovi; grRicorda();
}
function arrSomma(dove, k, a) {
  var x = dove[k] || (dove[k] = { nome: a.nome, serie: a.serie }); ['pers', 'carta'].forEach(function (c) { if (a[c]) x[c] = (x[c] || 0) + a[c]; });
}
/** x: voce della coda. torna: il Listone l'ha rifiutata */
function arrDaCoda(x, torna) {
  var p = x.a === 'applica' && x.d.prop; if (!p || !p.griglia) return false;
  var arr = gr()[p.tipo === 'vendita' ? 'ven' : 'arr'];
  p.righe.forEach(function (r) {
    if (!r.includi || !r.chi) return;
    var a = arr[r.chi.k];
    if (torna) { var b = { nome: r.chi.nome, serie: r.chi.serie }; b[r.cosa] = r.qta; arrSomma(arr, r.chi.k, b); }
    else if (a) { a[r.cosa] = (a[r.cosa] || 0) - r.qta; if (a[r.cosa] <= 0) delete a[r.cosa]; if (!a.pers && !a.carta) delete arr[r.chi.k]; }
  });
  if (torna) S.arrDi = null;   // intanto il foglio può essersi spostato
  grRicorda(); return true;
}
function arrCampi(p, cosa) { return ['pers', 'carta'].filter(function (c) { return (cosa === c || cosa === 'tutti') && (c === 'pers' ? p.tot : p.carta) != null; }); }
function arrN(dove, p, c) { return (gr()[dove][grK(p)] || {})[c] || 0; }
/** + arrivi, − vendite. solo: 'arr' o 'ven' negli elenchi, che non passano lo zero */
function arrVal(p, c, solo) { return (solo === 'ven' ? 0 : arrN('arr', p, c)) - (solo === 'arr' ? 0 : arrN('ven', p, c)); }
function conSegno(n) { return (n > 0 ? '+' : n < 0 ? '−' : '') + Math.abs(n); }
/** copie già in una vendita che aspetta nella coda: il Listone in memoria non lo sa ancora */
var venCoda = { t: '', c: {} };
function venInCoda(k, c) {
  var t = codaRam ? codaRam.map(function (x) { return x.id; }).join() : localStorage.getItem('gloryCoda') || '';
  if (venCoda.t !== t) { venCoda = { t: t, c: {} }; codaLeggi().forEach(function (x) { if (x.a === 'applica' && x.d.prop && x.d.prop.tipo === 'vendita') x.d.prop.righe.forEach(function (r) { var q = r.scheda + '|' + r.row + '|' + r.cosa; if (r.includi && r.scheda) venCoda.c[q] = (venCoda.c[q] || 0) + r.qta; }); }); }
  return venCoda.c[k + '|' + c] || 0;
}
/** perché − o + non può andare avanti ('' se può). Con Entrambi si ferma se si ferma uno dei due: mai venderne uno solo senza dirlo */
function arrFermo(p, cosa, d, solo) {
  return arrCampi(p, cosa).map(function (c) {
    var a = arrVal(p, c, 'arr'), v = -arrVal(p, c, 'ven'), che = c === 'pers' ? ['copia', 'copie'] : ['carta', 'carte'], m, q;
    if (solo && (solo === 'arr' ? d < 0 && !a : d > 0 && !v)) return 'È già a zero';
    if (d > 0) return solo !== 'ven' && (solo || !v) && a >= 99 ? 'Più di 99 insieme no' : '';
    if (solo !== 'ven' && a) return '';
    m = Math.max(0, p[c === 'pers' ? 'tot' : 'carta']); q = venInCoda(grK(p), c);
    return v + q < m ? '' : !m ? 'Di ' + p.nome + ' non hai ' + che[1] + ' da vendere' : 'Di ' + p.nome + ' hai ' + plur(m, che[0], che[1]) + (q ? ', ' + q + ' già in una vendita in attesa' : '') + ': di più non puoi venderne';
  }).filter(Boolean)[0] || '';
}
/** numero grande col segno, scritta sotto (solo se il numero non dice tutto) */
function arrStato(p, cosa, solo) {
  var l = arrCampi(p, cosa), P = arrVal(p, 'pers', solo), C = arrVal(p, 'carta', solo), n = l.map(function (c) { return c === 'pers' ? P : C; }).reduce(function (m, x) { return Math.abs(x) > Math.abs(m) ? x : m; }, 0);
  var det = P && cosa !== 'pers' || C && cosa !== 'carta' ? [P ? conSegno(P) + ' pers.' : '', C ? conSegno(C) + (Math.abs(C) === 1 ? ' carta' : ' carte') : ''].filter(Boolean).join(', ') : '';
  return { n: l.length ? conSegno(n) : '–', cls: n > 0 ? 'arr on' : n < 0 ? 'arr giu' : 'arr', det: det, meno: l.length && !arrFermo(p, cosa, -1, solo), piu: l.length && !arrFermo(p, cosa, 1, solo) };
}
function arrPasso(p, cosa, solo) {
  var s = arrStato(p, cosa, solo), che = { pers: 'personaggio', carta: 'carta', tutti: 'personaggio e carta' }[cosa];
  return '<span class="' + s.cls + '" data-cosa="' + cosa + '"' + (solo ? ' data-solo="' + solo + '"' : '') + '><button aria-label="Una in meno, ' + esc(p.nome) + ', ' + che + '" onclick="arrTocca(this,-1)" aria-disabled="' + !s.meno + '">−</button><b>' + s.n + '</b>' +
    '<button aria-label="Una in più, ' + esc(p.nome) + ', ' + che + '" onclick="arrTocca(this,1)" aria-disabled="' + !s.piu + '">+</button><small>' + s.det + '</small></span>';
}
function arrTocca(b, d) {
  var k = b.closest('[data-k]').getAttribute('data-k'), p = S.listone && grPezzo(k); if (!p) return;
  var cosa = b.parentNode.getAttribute('data-cosa'), solo = b.parentNode.getAttribute('data-solo') || '', no = arrFermo(p, cosa, d, solo);
  if (no) { toast(no, true); return; }
  arrCampi(p, cosa).forEach(function (c) {
    var a = arrN('arr', p, c), v = arrN('ven', p, c);
    if (solo ? solo === 'arr' : d < 0 ? a : !v) grMettiArr(p, c, a + d); else grMettiArr(p, c, v - d, 'ven');
  });
  document.querySelectorAll('.arr').forEach(function (e) {   // la stessa riga può stare anche nella finestra; i nodi restano: un tocco a metà non si perde
    if (e.closest('[data-k]').getAttribute('data-k') !== k) return;
    var s = arrStato(p, e.getAttribute('data-cosa'), e.getAttribute('data-solo') || ''), t = e.querySelectorAll('button'); e.className = s.cls;
    e.querySelector('b').textContent = s.n; e.querySelector('small').textContent = s.det; t[0].setAttribute('aria-disabled', !s.meno); t[1].setAttribute('aria-disabled', !s.piu);
  });
  arrTotale();
}
function arrTotale() {
  var b = document.getElementById('arrBarra'), t = document.getElementById('arrTot'), c;
  if (b) aggiornaVista(b, arrBarra()); if (!t) return;
  c = arrConta(t.getAttribute('data-dove')); t.textContent = arrFrase(c);
}
function arrConta(dove) { var a = gr()[dove || 'arr']; return Object.keys(a).reduce(function (t, k) { t.pers += a[k].pers || 0; t.carta += a[k].carta || 0; return t; }, { pers: 0, carta: 0 }); }
function arrFrase(c) { return [c.pers ? plur(c.pers, 'personaggio', 'personaggi') : '', c.carta ? plur(c.carta, 'carta', 'carte') : ''].filter(Boolean).join(' e ') || 'Nessun pezzo scelto'; }
function arrBarra() {
  var l = [['arr', 'arrivo', 'arrivi', 'pezzo arrivato', 'pezzi arrivati'], ['ven', 'vendita', 'vendite', 'pezzo venduto', 'pezzi venduti']].map(function (x) { var c = arrConta(x[0]); return { x: x, c: c, n: c.pers + c.carta }; }).filter(function (y) { return y.n; }), due = l.length > 1;
  var h = l.map(function (y) { return '<button class="arr-barra" onclick="apriArrivi(\'' + y.x[0] + '\')"><span><b>' + plur(y.n, y.x[due ? 1 : 3], y.x[due ? 2 : 4]) + '</b><small>' + (due ? [y.c.pers ? y.c.pers + ' pers.' : '', y.c.carta ? plur(y.c.carta, 'carta', 'carte') : ''].filter(Boolean).join(', ') : arrFrase(y.c)) + '</small></span>' + (due ? ICO.chev : '<span class="va">Controlla</span>') + '</button>'; }).join('');
  return due ? '<div class="arr-due">' + h + '</div>' : h;
}
/** in cima ai risultati: cosa cambiano − e +. A ogni apertura dell'app riparte da Personaggio */
function arrScelta() {
  return '<div class="arr-scelta" role="group" aria-label="Cosa cambiano meno e più"><span>− e +</span>' + [['pers', 'Personaggio'], ['carta', 'Carta'], ['tutti', 'Entrambi']].map(function (x) {
    var on = (S.arrCosa || 'pers') === x[0]; return '<button class="' + (on ? 'on' : '') + '" aria-pressed="' + on + '" onclick="S.arrCosa=\'' + x[0] + '\';aggiornaVista(document.getElementById(\'risMag\'),risultatiLocali())">' + x[1] + '</button>'; }).join('') + '</div>';
}
function apriArrivi(dove) {
  var ven = dove === 'ven'; dove = ven ? 'ven' : 'arr';
  if (!listoneLocale()) { toast('Sto ancora leggendo il Listone', true); return; }
  var c = grConta(dove), h = c.arrFermi.map(function (x) {
    return '<div class="arr-riga"><div class="tit">' + esc(x.a.nome || 'Pezzo') + '</div><div class="det">' + esc(x.a.serie || '') + '</div><div class="msg-err">Nel Listone questa riga è cambiata e non so più quale pezzo sia. Toglilo e sceglilo di nuovo (' + arrFrase({ pers: x.a.pers, carta: x.a.carta }) + ')</div>' +
      '<div class="azioni"><button class="btn2" onclick="arrTogli(\'' + escJs(x.k) + '\',\'' + dove + '\')">Togli</button></div></div>';
  }).join('') + c.arrivi.map(function (x) {
    return '<div class="arr-riga" data-k="' + esc(x.k) + '"><div class="riga">' + miniPezzo(x.p.scheda, x.p.nome, { popolo: x.p.popolo, cls: 'm' }) + '<div style="flex:1;min-width:0"><div class="tit">' + dueNomi(x.p, x.p.nome, x.p.serie) + '</div></div></div>' +
      [['pers', 'Personaggio'], ['carta', 'Carta']].filter(function (y) { return x.a[y[0]]; }).map(function (y) { return '<div class="arr-cosa"><span>' + y[1] + '</span>' + arrPasso(x.p, y[0], dove) + '</div>'; }).join('') + '</div>';
  }).join('');
  apriFoglio('<p class="aiuto" style="margin-top:0" id="arrTot" data-dove="' + dove + '">' + arrFrase(arrConta(dove)) + '</p>' + (h || '<div class="vuoto"><b>Nessun pezzo scelto</b>Cerca un pezzo in Magazzino e tocca ' + (ven ? '−' : '+') + '.</div>') +
    (h ? '<div class="arr-piede"><button class="btn2 pericolo" data-tieni="arrSvuota" onclick="arrSvuota(this,\'' + dove + '\')">Svuota</button><button class="btn" id="arrOk" onclick="' + (ven ? 'venConferma()">Conferma vendita' : 'grConfermaArrivi()">Conferma arrivi') + '</button></div>' : ''), ven ? 'Vendite' : 'Arrivi');
}
function arrTogli(k, dove) { delete gr()[dove][k]; grRicorda(); apriArrivi(dove); arrTotale(); }
function arrSvuota(b, dove) { if (!armaPosta(b, 'arrSvuota', 'Tocca di nuovo')) return; gr()[dove] = {}; grRicorda(); chiudiFoglio(); disegna(); }
/** dove vanno in tutto, prima di confermare */
function arrDove(p) {
  var t = { roma: 0, prato: 0, cesto: 0, carta: 0, coll: 0 }; p.righe.forEach(function (x) { if (x.includi && x.dopo) Object.keys(t).forEach(function (k) { t[k] += (x.dest || {})[k] || 0; }); });
  return [['In collezione', t.coll], ['Roma', t.roma], ['Prato', t.prato], ['Cesto', t.cesto], ['Carte', t.carta]].filter(function (x) { return x[1]; }).map(function (x) { return x[0] + ' ' + x[1]; }).join(' · ');
}

/** descrizione per il Registro, che ne accetta 300 caratteri. Con chi: il nome scelto, anche se la porta ha spostato la riga */
function arrTesto(righe) {
  var l = righe.filter(function (r) { return r.includi; }).map(function (r) { return { t: r.chi.nome + (r.cosa === 'carta' ? ' (carta)' : '') + ' ' + r.chi.serie + (r.qta > 1 ? ' x' + r.qta : ''), n: r.qta }; }), i = l.length, t;
  do { t = l.slice(0, i).map(function (x) { return x.t; }).join(', ') + (i < l.length ? ' e altri ' + l.slice(i).reduce(function (s, x) { return s + x.n; }, 0) + ' pezzi' : ''); } while (t.length > 290 && --i > 0);
  return t.replace(/\s+/g, ' ').trim();
}
/** Conferma vendita: prima le vendite che aspettano già in Da confermare, poi Registra con questi pezzi */
function venConferma() {
  if (!arrRighe('ven').length) return;
  var libera = blocca('arrOk', 'Guardo Da confermare…'), dubbio = '';
  api('stato').then(function (st) { S.dati.stato = st; S.quando.stato = Date.now(); if (st.mov.erroreRegistro) dubbio = 'Non riesco a leggere il Registro: ' + st.mov.erroreRegistro; return st; }, function (e) {
    if (!e.rete) throw e; dubbio = 'Sei senza rete: questo elenco può essere vecchio.'; return S.dati.stato;
  }).then(function (st) {
    libera(false); if (!fogloAperto() || S.foglio !== 'Vendite') return;
    var l = S.venReg = (st && st.mov.registro || []).filter(function (o) { return o.tipo !== 'arrivo'; }), attesa = codaLeggi().filter(function (x) { return x.a === 'vendita'; });
    if (!l.length && !attesa.length && !dubbio) { venNuova(); return; }
    apriFoglio((dubbio ? '<div class="avv info">' + esc(dubbio) + '</div>' : '') + (l.length ? '<p class="nota">Queste vendite sono già nel Registro. Se è una di queste toccala: uso quella riga con i pezzi scelti, senza scriverne un\'altra.</p>' + l.map(function (o, i) { return voceRegistro(o, 'venUsa(S.venReg[' + i + '])'); }).join('') : '') +
      attesa.map(function (x) { return '<div class="avv info">In attesa della rete: ' + esc(x.testo) + '. Se è questa aspetta che parta, poi la trovi qui.</div>'; }).join('') +
      '<button class="btn largo" style="margin-top:14px" id="venNuova" onclick="venNuova()">' + (l.length || attesa.length ? 'No, è una vendita nuova' : 'È una vendita nuova') + '</button>', 'È già nel Registro?');
  }).catch(function (e) { libera(false); errore(e); });
}
/** la riga c'è già: i pezzi scelti al posto di quelli letti dal testo */
function venUsa(o) {
  S.registra = S.regAnt = null; apriFoglio('<div class="caricamento">Calcolo da dove escono…</div>', 'Vendita');
  (o.ebayFuori ? api('leggi', { tipo: 'vendita', testo: o.descrizione, origine: o }).then(function (p) { return p.origine || o; }, function () { return o; }) : Promise.resolve(o)).then(function (x) {   // eBay non collegata: la porta sa quanti pezzi aveva il lotto
    var av = o.giaConfermata ? [{ id: 'gia', blocca: true, testo: 'Questa riga era già stata ' + o.giaConfermata.stato + ' come "' + o.giaConfermata.descrizione + '": l\'hai modificata dopo. Se era già scalata annulla prima quel movimento.' }] : [];
    return apiScrivi('anteprima', { prop: { tipo: 'vendita', testo: o.descrizione, origine: x, avvisi: av, righe: arrRighe('ven'), griglia: true } });
  }).then(function (p) { if (fogloAperto() && S.foglio === 'Vendita') mostraProp(p); }).catch(function (e) { chiudiFoglio(); errore(e); });
}
/** Registra con i pezzi esatti: mancano totale e sito. Chiusa e riaperta con gli stessi pezzi ritrova quello che avevi scritto (e lo stesso idOp) */
function venNuova() {
  var t = arrTesto(arrRighe('ven')); if (!t) return;
  apriRegistra('vendita', t);
  if (S.venB && S.venB.testo === t) S.reg = S.venB; else { S.reg.griglia = true; S.reg.mk = ''; S.venB = S.reg; }
  disegnaRegistra();
}

// ======================= CODA DELLE SCRITTURE (D3, dalla 2026-12-24.3; per tutta l'app dalla 2027-01-03.3) =======================
/* Ogni scrittura (porta()) si salva qui prima di partire e resta finché la porta non risponde: chiudendo l'app non si perde niente. Partono una alla volta, in ordine.
 *  - script occupato: quella porta aspetta e riprova da sola con lo stesso id (op): la porta non la rifà. Soldi e pezzi hanno anche il loro idOp;
 *  - rete assente o risposta illeggibile: resta in lista; chi l'aveva chiesta riceve e.inCoda e chiude la finestra;
 *  - errore vero: esce dalla coda, lo schermo torna com'era e lo dice; si fermano solo quelle sullo stesso soggetto. Se chi l'aveva chiesta non c'è più
 *    (app riaperta) resta in lista con il motivo. I pezzi di una vendita partita da qui si scalano poi da Vendite → Da confermare.
 * Voce: { id, quale, a, d, testo, quando, k: chiave del bottone, errore } */
var VIVE = {}, DISFA = {}, CODA_FERMA = {}, CODA_GIRI = {}, CODA_ATTESE = [5, 10, 20, 30, 60], codaRam = null, codaOrfane = null, codaLibera = null;   // VIVE: voci con qualcuno che aspetta la risposta
var CODA_PRIMA = { vendita: ['dati', 'vendita'], riga: ['dati', 'riga'], nota: ['dati', 'registroNota'], spedito: ['api', 'spedito'] };   // voci salvate da una versione precedente
function codaLeggi() {
  if (codaRam) return codaRam.slice();
  try { return JSON.parse(localStorage.getItem('gloryCoda') || '[]').map(function (x) { var p = CODA_PRIMA[x.tipo]; return p ? { id: x.id, quale: p[0], a: p[1], d: x.dati, testo: x.testo, quando: x.quando, errore: x.errore } : x; }); } catch (e) { return []; }
}
function codaScrivi(l) {
  try { salvaSicuro('gloryCoda', JSON.stringify(l)); codaRam = null; } catch (e) { codaRam = l; }
}
function nuovoId() { return 'op-' + Date.now().toString(36) + '-' + chiaveACaso().slice(0, 12); }   // le porte riconoscono la scrittura da qui: mai due uguali
/** id di una scrittura che si somma: resta lo stesso finché la porta non risponde di sì, così un nuovo tentativo non si somma due volte.
 * Dopo la risposta va tolto (delete S.idOp[k]): la volta dopo è una scrittura nuova, anche se uguale */
function idOpDi(k) { S.idOp = S.idOp || {}; return S.idOp[k] = S.idOp[k] || nuovoId(); }
/** di cosa parla una scrittura: due che hanno un soggetto in comune dipendono una dall'altra. P-V-… è il pacco della vendita V-… */
function soggetti(x) {
  var d = x.d || {}, o = d.origine || d.prop && d.prop.origine || d;
  return ['id', 'ordine', 'linea', 'sku', 'item'].map(function (c) { return d[c] && c + ':' + String(d[c]).replace(/^P-(?=V-)/, ''); })
    .concat(o.scheda && o.riga ? 'riga:' + o.scheda + '|' + o.riga : '').filter(Boolean).map(function (t) { return t.replace(/^(id|ordine):/, ''); });
}
/** le voci che adesso non possono partire: in errore, con la porta ferma (ferme), o dopo una di queste sullo stesso soggetto */
function codaFerme(l, ferme) {
  var no = [];
  l.forEach(function (x) { var s = soggetti(x); if (x.errore || ferme && (ferme[x.quale] || ferme.tutte) || no.some(function (y) { return soggetti(y).some(function (t) { return s.indexOf(t) >= 0; }); })) no.push(x); });
  return no;
}
function nomeDi(id) {
  var l = [].concat.apply([], [(S.dati.pacchi || {}).lista, (S.dati.pacchi || {}).annullati, (S.dati.posta || {}).lista, viaggioTutti()].map(function (x) { return x || []; }));
  var x = l.filter(function (y) { return y.id === id; })[0], t = x && (x.titolo || x.descrizione || x.oggetto); return t ? ': ' + t.slice(0, 60) : '';
}
function testoVoce(a, d) {
  var n = nomeDi(d.id), t = {
    vendita: function () { return 'Vendita ' + d.marketplace + ': ' + d.descrizione + ', ' + euro(d.incasso); }, riga: function () { return d.tipo + ' ' + d.marketplace + ': ' + String(d.descrizione).trim() + ', ' + euro(d.importo); },
    registroNota: function () { return (d.rimborso ? 'Rimborso ' + euro(d.rimborso) : 'Nota') + ': ' + d.descrizione; }, registroCorreggi: function () { return 'Correzione: ' + d.descrizione; }, registroElimina: function () { return 'Cancella la riga: ' + d.descrizione; },
    spedito: function () { return 'Spedito da casa (riga d\'ordine ' + d.linea + ')'; }, pacchiSpedito: function () { return (d.annulla ? 'Rimetti da spedire' : 'Spedito') + n; }, pacchiVisto: function () { return 'Visto' + n; },
    viaggioSegna: function () { return (d.togli ? 'Togli ' : '') + { stella: 'Preferito', nascosto: 'Nascosto', arrivato: 'Arrivato' }[d.cosa] + n; }, viaggioDi: function () { return 'Collega il pacco' + n; }, viaggioTitolo: function () { return 'Titolo del pacco: ' + (d.titolo || 'tolto'); },
    postaSegna: function () { return (d.cosa === 'scarta' ? 'Scarta' : 'Visto') + n; }, postaScrivi: function () { return 'Registra: ' + d.descrizione; }, postaCollega: function () { return 'Collega alla riga: ' + d.descrizione; }, postaTogli: function () { return 'Cancella la vendita annullata' + n; },
    applica: function () { return (d.prop.tipo === 'arrivo' ? 'Arrivo: ' : 'Pezzi: ') + (d.prop.testo || ''); }, ignora: function () { return 'Niente da scalare: ' + (d.origine.descrizione || ''); }, annulla: function () { return 'Annulla un movimento'; }, ripristina: function () { return 'Rimetti da confermare'; },
    rari: function () { return 'Pezzi rari: ' + plur(d.metti.length + d.togli.length, 'cambio', 'cambi'); }, correggi: function () { return 'Correggi ' + d.campo + ' di un pezzo'; }, inCollezione: function () { return d.daRoma ? 'Sposta in collezione ' + plur(d.pezzi.length, 'pezzo', 'pezzi') : 'Messi in collezione'; }, correggiGruppo: function () { return 'Correggi ' + plur(d.pezzi.length, 'pezzo', 'pezzi'); }, portati: function () { return 'Portati a Roma'; }, cesto: function () { return 'Cesto: ' + d.n; },
    soldiRicevuti: function () { return d.annulla ? 'Soldi rimessi in attesa' : 'Soldi ricevuti'; }, lascia: function () { return 'Feedback'; }, fotoAcquistoSalva: function () { return 'Foto' + n; }, fotoAcquistoTogli: function () { return 'Togli la foto' + n; }, registroFotoMia: function () { return 'Togli la foto dal Registro in attesa' + n; },
    collegaAnnuncio: function () { return 'Collega un annuncio'; }, collegaAnnulla: function () { return 'Scollega un annuncio'; }, nuovo: function () { return 'Annuncio: ' + d.appunti; }, salva: function () { return 'Testi di ' + d.sku; }, sposta: function () { return 'Sposta ' + d.sku; } }[a];
  try { return t().slice(0, 200); } catch (e) { return 'Scrittura (' + a + ')'; }
}
/** mette in coda e ridà la promessa della risposta. La stessa scrittura già in attesa e senza altre dopo sullo stesso soggetto si riusa: non parte due volte */
function codaMetti(quale, a, d) {
  d = d || {}; var l = codaLeggi(), t = JSON.stringify(d), nuova = { id: nuovoId(), quale: quale, a: a, d: JSON.parse(t), testo: testoVoce(a, d), quando: Date.now(), k: /\('/.test(bottoneOra) ? bottoneOra : '' }, s = soggetti(nuova);
  var x = l.filter(function (y) { return soggetti(y).some(function (z) { return s.indexOf(z) >= 0; }); }).pop();
  if (x && x.quale === quale && x.a === a && JSON.stringify(x.d) === t) { if (VIVE[x.id]) return VIVE[x.id].p.catch(function (e) { throw Object.assign(new Error(e.message), e, { fermata: true }); }); delete x.errore; }   // doppio tocco: l'errore lo dice il primo
  else { x = nuova; l.push(x); }
  codaScrivi(l); if (x === nuova && arrDaCoda(x)) arrTotale();
  var b = bottoneOra, p = new Promise(function (si, no) { VIVE[x.id] = { si: si, no: no, k: b, foglio: fogloAperto() ? { t: S.foglio } : null }; });
  VIVE[x.id].p = p;
  if (cambiaSubito(a, d)) {
    if (tocco) { tocco = null; if (!vibrato) vibraTocco(); appenaFatto = toccoDove; setTimeout(function () { appenaFatto = null; }, 400); }
    if (!DISFA[x.id]) Object.keys(RITOCCO).forEach(function (c) { ritoccaUna(c, x); });
    disegna(); badge();
  }
  codaAvanti(); if (S.codaInvio !== x.id) inFila(b, true);
  return p;
}
function codaTogli(id) { codaScrivi(codaLeggi().filter(function (x) { return x.id !== id; })); }
/** chiamata da fuori: avvio, ritorno in primo piano, rete tornata, ogni minuto. tutte: anche quelle in errore («Invia ora») */
function codaInvia(tutte) {
  CODA_FERMA = {}; CODA_GIRI = {};
  if (tutte) {
    var l = codaLeggi(), rotte = l.filter(function (x) { return x.errore && !x.dubbio; }); rotte.forEach(function (x) { delete x.errore; }); codaScrivi(l);
    rotte.forEach(function (x) { Object.keys(RITOCCO).forEach(function (c) { ritoccaUna(c, x); }); });
    if (tocco) codaLibera = blocca(tocco);
  }
  codaAvanti();
}
function codaAvanti() {
  if (S.codaInvio || !CFG.base) return;
  var l = codaLeggi(), no = codaFerme(l, CODA_FERMA), x = l.filter(function (y) { return no.indexOf(y) < 0; })[0];
  if (!x) return codaFinita();
  S.codaInvio = x.id; if (VIVE[x.id]) inFila(VIVE[x.id].k, false);
  manda(x.quale, x.a, x.d, true, x.id).then(function (r) {
    if (!VIVE[x.id] && r && (r.ok === false || r.simili)) throw new Error(r.messaggio || r.msg || (r.simili ? 'Nel Registro c\'è già una riga simile: decidi in Vendite, Dalle email' : 'Il Listone nel frattempo è cambiato: rifalla dall\'inizio'));
    return r;
  }).then(function (r) { S.codaInvio = ''; codaRiuscita(x, r); }, function (e) { S.codaInvio = ''; codaNonRiuscita(x, e); }).then(codaAvanti);
}
/** la porta (o tutte) aspetta sempre un po' di più, poi riprova da sola */
function codaAspetta(quale) {
  var n = CODA_GIRI[quale] || 0, io = CODA_FERMA[quale] = {}; CODA_GIRI[quale] = n + 1;
  setTimeout(function () { if (CODA_FERMA[quale] === io) { delete CODA_FERMA[quale]; codaAvanti(); } }, CODA_ATTESE[Math.min(n, CODA_ATTESE.length - 1)] * 1000);
  return n;
}
function codaRiuscita(x, r) {
  var v = VIVE[x.id]; delete VIVE[x.id]; delete DISFA[x.id]; CODA_GIRI = {}; codaTogli(x.id); if (r && r.ok === false) arrDaCoda(x, true);
  if (cambiaSubito(x.a, x.d)) {   // le letture partite prima non ce l'hanno; si rilegge quando sono finiti tutti i tocchi
    Object.keys(RITOCCO).forEach(function (c) { if (S.carica[c]) { S.superata[c] = S.carica[c]; S.carica[c].basta = false; } });
    if (!codaLeggi().some(function (y) { return !y.errore && cambiaSubito(y.a, y.d); })) { Object.keys(RITOCCO).forEach(dimentica); setTimeout(disegna, 0); }
  }
  if (v) v.si(r); else { codaOrfane = codaOrfane || { n: 0, vendite: 0 }; codaOrfane.n++; if (x.a === 'vendita') codaOrfane.vendite++; }
}
function codaNonRiuscita(x, e) {
  if (e.occupato) {
    var v = VIVE[x.id]; if (!codaAspetta(x.quale) && v && !cambiaSubito(x.a, x.d)) toast('Google sta finendo un altro lavoro: riprovo da sola');
    if (v) inFila(v.k, true); return;
  }
  if (e.rete || e.chiave || e.illeggibile) {
    codaAspetta(e.rete ? 'tutte' : x.quale);
    codaLeggi().forEach(function (y) { if (e.rete || y.quale === x.quale) codaRispondi(y.id, { inCoda: true, rete: !!e.rete, message: e.message }); });
    return;
  }
  if (e.dubbio) {   // A3 (dalla 2027-01-03.14): forse è già nel Registro. Resta in lista finché non si risponde
    codaScrivi(codaLeggi().map(function (y) { if (y.id === x.id) { y.errore = e.message; y.dubbio = e.dubbio; } return y; }));
    if (VIVE[x.id]) codaRispondi(x.id, { inCoda: true, dubbio: e.dubbio, message: e.message }); else errore({ inCoda: true, dubbio: e.dubbio, message: e.message });
    if (document.hidden && pushAttiva()) navigator.serviceWorker.ready.then(function (r) { return r.showNotification('Vendita da controllare', { body: x.testo + '. ' + e.message, icon: 'icona-192.png', badge: 'icona-notifica.png', tag: 'dubbio', data: { dove: '#oggi' } }); }).catch(function () {});
    return;
  }
  // errore vero: tornano com'erano questa e quelle dopo sullo stesso soggetto
  var viva = VIVE[x.id], l = codaLeggi().map(function (y) { if (y.id === x.id) y.errore = e.message; return y; }), prima = codaLeggi(), gia = codaFerme(prima).map(function (y) { return y.id; });
  var dopo = codaFerme(l).filter(function (y) { return y.id !== x.id && gia.indexOf(y.id) < 0; }), via = dopo.filter(function (y) { return VIVE[y.id]; });
  if (dopo.length) dopo.slice().reverse().forEach(disfa);
  disfa(x); var torna = arrDaCoda(x, true);   // gli arrivi tornano nella selezione, non restano in lista
  if (!viva) { codaScrivi(torna ? l.filter(function (y) { return y.id !== x.id; }) : l); toast('Non riuscita, ' + x.testo + ': ' + e.message + (torna ? '. I pezzi sono di nuovo in Magazzino, da confermare' : ''), true); disegna(); return; }
  var tolte = via.concat(x).map(function (y) { return y.id; });
  codaScrivi(l.filter(function (y) { return tolte.indexOf(y.id) < 0; }).map(function (y) { if (dopo.some(function (z) { return z.id === y.id; })) y.errore = 'Ferma: prima non è riuscita «' + x.testo + '»'; return y; }));
  via.forEach(function (y) { codaRispondi(y.id, { fermata: true, message: 'Fermata' }); });
  if (dopo.length) e.message += '. Ho fermato anche: ' + dopo.map(function (y) { return y.testo; }).join('; ');
  disegna(); delete VIVE[x.id]; viva.no(e);
}
function codaRispondi(id, cosa) { var v = VIVE[id]; if (!v) return; delete VIVE[id]; v.no(Object.assign(new Error(cosa.message), cosa, cosa.inCoda ? { foglio: v.foglio } : {})); }
function codaFinita() {
  var o = codaOrfane, b = codaLibera; codaOrfane = codaLibera = null; if (b) b(!!o);
  if (o) {
    var ko = codaLeggi().filter(function (x) { return x.errore; }).length;
    ['oggi', 'contaOggi', 'stato', 'daSpedire', 'pacchi', 'viaggio', 'posta', 'soldi', 'feedback', 'portare', 'annMaster'].forEach(dimentica); dimenticaStorico(); contiCambiati(); listoneCambiato();
    toast((o.n === 1 ? 'Inviata la scrittura' : 'Inviate ' + o.n + ' scritture') + ' in attesa' + (o.vendite ? '. Conferma i pezzi da Vendite, Da confermare' : '') + (ko ? '. ' + (ko === 1 ? 'Una non è riuscita' : ko + ' non sono riuscite') + ': guarda in Oggi' : ''), !!ko);
  }
  if ((o || b) && !fogloAperto()) disegna();
}
/** solo quelle che aspettano la rete o hanno un errore: le altre finiscono in un momento e le dice il loro bottone */
function codaBox() {
  var l = codaLeggi(), no = codaFerme(l); l = l.filter(function (x) { return x.errore || !VIVE[x.id]; }); if (!l.length) return '';
  var chiede = l.every(function (x) { return x.dubbio; });
  return '<div class="card coda"><div class="tit">' + (chiede ? plur(l.length, 'scrittura da controllare', 'scritture da controllare') : plur(l.length, 'scrittura da inviare', 'scritture da inviare') + '</div><div class="det">Restano su questo dispositivo e partono da sole appena si può.') + '</div>' + l.map(function (x) {
    if (x.dubbio) return dubbioBox(x);
    var m = x.errore || (no.some(function (y) { return y.id === x.id; }) ? 'Aspetta quella sopra' : '');
    return '<div class="art"><span style="flex:1">' + esc(x.testo) + (m ? '<span class="msg-err" style="display:block">' + esc(m) + '</span>' : '') + '</span><button class="btn2' + (S.armato === x.id ? ' armato' : '') + '" data-tieni="' + esc(x.id) + '" onclick="codaElimina(\'' + escJs(x.id) + '\')">' +
      (S.armato === x.id ? 'Tocca di nuovo' : 'Elimina') + '</button></div>';
  }).join('') + (chiede ? '' : '<div class="azioni"><button class="btn2 pieno" onclick="codaInvia(true)">Invia ora</button></div>') + '</div>';
}
function dubbioBox(x) {
  return '<div class="dubbio"><b>' + esc(x.testo) + '</b><span class="msg-err">' + esc(x.errore) + '</span>' + x.dubbio.righe.map(function (r) {
    return '<div class="det">' + esc(r.descrizione) + ', ' + giornoPosta(r.data) + ', ' + euro(r.importo || 0) + ', ' + ({ email: 'dall\'email', mano: 'scritta a mano' }[r.origine] || 'da eBay') + ' (' + esc(r.scheda) + ', riga ' + r.riga + ')</div>';
  }).join('') + '<div class="azioni"><button class="btn2" onclick="dubbioRisposta(\'' + escJs(x.id) + '\',false)">' + (x.dubbio.perche === 'simile' ? 'È la stessa' : 'È già scritta') + '</button><button class="btn2" onclick="dubbioRisposta(\'' + escJs(x.id) + '\',true)">' + (x.dubbio.perche === 'simile' ? 'È un\'altra' : 'No, scrivila') + '</button></div></div>';
}
/** altra: parte come operazione nuova, con un codice suo, e la porta non richiede più. Se no esce dalla lista: la riga c'è già */
function dubbioRisposta(id, altra) {
  if (altra) codaScrivi(codaLeggi().map(function (x) { if (x.id !== id) return x; x.d.idOp = nuovoId(); x.d.nuova = true; x.id = nuovoId(); delete x.errore; delete x.dubbio; return x; }));
  else { codaTogli(id); toast('Tolta: nel Registro resta quella che c\'era. Se mancano i pezzi, sono in Vendite, Da confermare'); }
  disegna(); codaAvanti();
}
function codaElimina(id) {
  if (!armato(id)) return;
  var x = codaLeggi().filter(function (y) { return y.id === id; })[0]; codaTogli(id); if (x) disfa(x); disegna(); codaAvanti();
}
/** Registra senza rete: la vendita è già in coda, i pezzi si leggono dopo */
function codaVendita(R, e) {
  S.registra = null; if (R.prev) R.prev.venduto = true; bozzaFatta();
  chiudiFoglio(); disegna(); if (e.dubbio) return errore(e);
  toast('Sei senza rete: la vendita è in attesa e parte da sola' + (R.griglia ? '. I pezzi restano scelti in Magazzino: dopo tocca di nuovo «Conferma vendita»' : ''));
}
// ---------- cambi che si vedono subito ----------
/* «Visto», «Arrivato», «Nascondi» e stella: lo schermo cambia al tocco. Ogni ritocco cambia la copia in memoria e ridà la funzione che la rimette com'era;
 * si rifà su ogni lettura finché la voce è in coda. Soldi e pezzi mai: aspettano la porta. */
function cambiaSubito(a, d) { return a === 'viaggioSegna' || a === 'pacchiVisto' || a === 'postaSegna' && /^(visto|problema|accredito)$/.test(d.cosa); }
function leva(l, quale) {
  var i = l ? l.findIndex(quale) : -1; if (i < 0) return null; var x = l.splice(i, 1)[0];
  return { x: x, rimetti: function () { l.splice(Math.min(i, l.length), 0, x); } };
}
var RITOCCO = {   // contaOggi per primo: guarda il pacco prima che «viaggio» lo cambi
  contaOggi: function (v, x) {
    if (x.a === 'viaggioSegna') {   // Arrivato e Nascondi: il numero di Pacchi scende insieme alla carta
      var y = !x.d.togli && x.d.cosa !== 'stella' && v.viaggio && v.viaggio.n > 0 && viaggioTrova(x.d.id); if (!y || !daFarePacco(y)) return null;
      v.viaggio.n--; return function () { v.viaggio.n++; };
    }
    var o = x.a === 'pacchiVisto' ? v.pacchi && v.pacchi.annullati : x.a === 'postaSegna' && cambiaSubito(x.a, x.d) ? v : null, k = o === v ? 'posta' : 'n'; if (!o || !(o[k] > 0)) return null;
    o[k]--; return function () { o[k]++; };
  },
  viaggio: function (v, x) {
    var d = x.d, su = !d.togli; if (x.a !== 'viaggioSegna') return null;
    var l = VIAGGIO_LISTE.map(function (k) { return v[k] || []; }).filter(function (q) { return q.some(function (y) { return y.id === d.id; }); })[0]; if (!l) return null;
    var p = l.filter(function (y) { return y.id === d.id; })[0], era = Object.assign({}, p), com = function () { p.stella = era.stella; p.arrivato = era.arrivato; p.stato = era.stato; p.nascosto = era.nascosto; };
    p[d.cosa] = su; if (d.cosa === 'arrivato') p.stato = su ? 'consegnato' : p.stato;
    if (d.cosa !== 'nascosto') return com;
    var q = leva(l, function (y) { return y === p; }), a = su ? v.nascosti : p.verso === 'in' ? v.arrivo : v.partenza; a.unshift(p);
    return function () { com(); leva(a, function (y) { return y === p; }); q.rimetti(); };
  },
  pacchi: function (v, x) { var q = x.a === 'pacchiVisto' && leva(v.annullati, function (y) { return y.id === x.d.id; }); return q ? q.rimetti : null; },
  posta: function (v, x) { var q = x.a === 'postaSegna' && cambiaSubito(x.a, x.d) && leva(v.lista, function (y) { return y.id === x.d.id && y.cosa === (x.d.cosa === 'visto' ? 'guarda' : x.d.cosa); }); return q ? q.rimetti : null; }
};
function ritoccaUna(chiave, x) { var v = S.dati[chiave], u = v && RITOCCO[chiave](v, x); if (u) (DISFA[x.id] = DISFA[x.id] || []).push({ c: chiave, v: v, fa: u }); }
function ritocca(chiave) { if (!RITOCCO[chiave]) return; var l = codaLeggi(), no = codaFerme(l); l.forEach(function (x) { if (no.indexOf(x) < 0) ritoccaUna(chiave, x); }); }
function disfa(x) { (DISFA[x.id] || []).forEach(function (u) { if (S.dati[u.c] === u.v) u.fa(); }); delete DISFA[x.id]; }
function oggiIso() { var d = new Date(); return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
window.addEventListener('online', function () { scordaErrori(); disegna(); codaInvia(); });
setInterval(function () { if (!document.hidden && !S.codaInvio && codaLeggi().length) codaInvia(); }, 60000);

// ======================= CONTI (dalla 2026-12-23.2): righe del Registro di ogni tipo, note, rimborsi, correzioni =======================
/* Numeri → Registro. Le righe le dà la porta della Contabilità (azione registro): le ultime 50, una ricerca, o un mese intero
 * (su PC in tabella). Tocco su una riga → nota, rimborso dato (in SPESE come somma, come fa Ruben), rimborso ricevuto (riga Rimborso),
 * correggi, cancella. Le righe di eBay (ContabilitaSync) si correggono solo nelle note. */
var TIPI_RIGA = ['Vendita', 'Acquisto', 'Rimborso'];
function contiChiave() { var c = S.conti || {}; return 'registro:' + (c.mese || '') + ':' + (c.q || ''); }
function vConti() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b><a href="#impostazioni">Collegala da Impostazioni</a></div>';
  S.conti = S.conti || { q: '', mese: '' };
  var c = S.conti, k = contiChiave();
  var x = dato(k, function () { return conta('registro', { q: c.q, mese: c.mese, n: c.mese ? 500 : 50 }); });
  var oggi = parti(new Date()), meseOra = oggi.a + '-' + String(oggi.m).padStart(2, '0');
  var tel = !suPC(), h = '';
  var m = c.mese, nomeMese = function (ym) { var d = new Date(ym + '-15T12:00:00'); return d.toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); };
  if (tel) h = dock('qConti', 'Cerca nel Registro', c.q, 'cercaConti(this.value)', [['Ultime', !m, 'S.conti.mese=\'\';disegna();scrollTo(0,0)'], ['Mese', m, 'S.conti.mese=S.conti.mese||\'' + meseOra + '\';disegna();scrollTo(0,0)']]);
  else h = '<div class="riga-btn"><label class="cerca">' + ICO.cerca + '<input id="qConti" type="search" autocomplete="off" placeholder="Cerca nel Registro (es. rimborso, vinted 2, altare)" value="' + esc(c.q) + '" oninput="cercaConti(this.value)"></label><button class="btn2" id="frPrepara" onclick="frStorico()"' + (FR.st ? ' disabled' : '') + '>Prepara le foto</button></div><div id="frStorico">' + frStoricoHtml() + '</div>';
  if (tel) h += m ? '<div class="mese-conti"><button class="icona" onclick="spostaMeseConti(-1)" aria-label="Mese prima">' + ICO.sx + '</button><b>' + esc(nomeMese(m).charAt(0).toUpperCase() + nomeMese(m).slice(1)) + '</b><button class="icona" onclick="spostaMeseConti(1)" aria-label="Mese dopo">' + ICO.dx + '</button></div>' : '';
  else h += '<div class="chips filtri-mag"><button class="chip' + (!m ? ' on' : '') + '" onclick="S.conti.mese=\'\';disegna()">Ultime</button>' +
    '<button class="chip' + (m ? ' on' : '') + '" onclick="S.conti.mese=S.conti.mese||\'' + meseOra + '\';disegna()">Mese</button>' +
    (m ? '<span class="periodo-mini"><button onclick="spostaMeseConti(-1)" aria-label="Mese prima">' + ICO.sx + '</button><b>' + esc(nomeMese(m)) + '</b><button onclick="spostaMeseConti(1)" aria-label="Mese dopo">' + ICO.dx + '</button></span>' : '') + '</div>';
  if (!x) return h + erroreBox(k, 'Leggo il Registro…');
  S.righeConti = x.righe; FR.righe = {}; x.righe.forEach(function (r) { if (r.k) FR.righe[r.k] = r; }); frGuarda(0);
  if (!x.righe.length) return h + '<div class="vuoto"><b>Nessuna riga</b>' + (c.q ? 'Prova con altre parole.' : 'Il Registro di questo periodo è vuoto.') + '</div>';
  var tot = { inc: 0, rim: 0, cos: 0, sp: 0 }; x.righe.forEach(function (r) { tot[r.tipo === 'Rimborso' ? 'rim' : 'inc'] += r.incassi || 0; tot.cos += r.costi || 0; tot.sp += r.spese || 0; });
  if (tel && m) h += '<div class="somme">' + [['+', tot.inc, 'vendite', 'verde'], ['+', tot.rim, 'rimborsi', 'blu'], ['−', tot.cos, 'acquisti', 'rosso'], ['−', tot.sp, 'spese', '']].map(function (z) { return '<div><b class="' + z[3] + '">' + (z[1] > 0 ? z[0] : '') + euroTondo(z[1]) + '</b><span>' + z[2] + '</span></div>'; }).join('') + '</div>';
  h += '<p class="nota conta-mag">' + plur(x.totale, 'riga', 'righe') + (x.totale > x.righe.length ? ', le ultime ' + x.righe.length + (tel && m ? ': le somme sono solo di queste' : '') : '') +
    (m && !tel ? ' · vendite ' + euro(tot.inc) + ' · rimborsi ' + euro(tot.rim) + ' · acquisti ' + euro(tot.cos) + ' · spese ' + euro(tot.sp) : '') + '</p>';
  if (window.matchMedia && window.matchMedia('(min-width: 900px)').matches) {   // PC: tabella (B3)
    h += '<div class="tab-wrap"><table class="reg-tab"><thead><tr><th>Data</th><th>Tipo</th><th>Descrizione</th><th>Dove</th><th>Categoria</th><th class="n">Incassi</th><th class="n">Costi</th><th class="n">Spese</th><th class="n">Netto</th><th>Note</th></tr></thead><tbody>' +
      x.righe.map(function (r, i) {
        var e = function (v) { return v == null || v === 0 ? '' : euro(v); };
        return '<tr class="t-' + esc(r.tipo.toLowerCase()) + '" onclick="apriRigaConti(' + i + ')"><td>' + esc(r.data.slice(8, 10) + '/' + r.data.slice(5, 7)) + '</td><td class="tipo">' + miniConti(r, 'pic') + '<span class="' + segnoConti(r).col + '">' + esc(r.tipo) + '</span>' + (r.ebay ? ' <span class="eb si">eBay</span>' : '') + '</td><td>' + esc(r.descrizione) + '</td><td>' + esc(r.marketplace) + '</td><td>' + esc(r.categoria) +
          '</td><td class="n ' + segnoConti(r).col + '">' + (r.incassi > 0 ? '+' : '') + e(r.incassi) + '</td><td class="n rosso">' + (r.costi > 0 ? '−' : '') + e(r.costi) + '</td><td class="n">' + e(r.spese) + (r.speseFormula ? '<sup title="' + esc(r.speseFormula) + '">∑</sup>' : '') + '</td><td class="n">' + e(r.netto) + '</td><td class="nt">' + esc(r.note) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  } else {
    var giorno = '';
    h += x.righe.map(function (r, i) {
      var g = segnoConti(r), t = r.data !== giorno ? '<h2 class="giorno">' + esc(titoloGiorno(giorno = r.data)) + '</h2>' : '', cat = norm(r.descrizione).indexOf(norm(r.categoria)) < 0 ? r.categoria : '';   // la categoria solo se non si capisce dal nome
      return t + '<button class="voce riga-conti t-' + esc(r.tipo.toLowerCase()) + '" aria-label="' + esc([r.tipo, r.descrizione, r.marketplace, g.dice, cat, r.note].filter(String).join(', ')) + '" onclick="apriRigaConti(' + i + ')">' + conSito(miniConti(r, 'm'), r.marketplace) +
        '<span class="corpo"><span class="t1">' + esc(r.descrizione) + '</span><span class="t2">' + [r.marketplace, cat, r.ebay && !/ebay/i.test(r.marketplace) ? 'eBay' : '', r.note].filter(Boolean).map(esc).join(', ').replace(/ · /g, ', ') + '</span></span>' +
        '<span class="imp ' + g.col + '"><b>' + g.t + '</b><span>' + esc(r.tipo) + '</span></span></button>';
    }).join('');
  }
  return h + vecchio(k);
}
/** riga del Registro: importo col segno, colore e come si legge. Rimborso = ricevuto, quindi entra */
function segnoConti(r) {
  var acq = r.tipo === 'Acquisto', v = acq ? -(r.costi || r.spese || 0) : r.incassi || (r.tipo === 'Vendita' || r.tipo === 'Rimborso' ? 0 : -(r.costi || r.spese || 0)), n = euro(Math.abs(v));
  return { t: (v > 0 ? '+' : v < 0 ? '−' : '') + n, dice: (v > 0 ? 'più ' : v < 0 ? 'meno ' : '') + n.replace('€', 'euro'), col: { Vendita: 'verde', Acquisto: 'rosso', Rimborso: 'blu' }[r.tipo] || '' };
}
/** foto di una riga: cella del Registro, ordine in Posta, eBay, archivio dei Gormiti, se no l'icona del tipo. Mai una foto di un'altra riga */
function miniConti(r, cls) { return r.k ? '<span class="fr" data-fr="' + esc(r.k) + '" data-cls="' + cls + '">' + frDentro(r, cls) + '</span>' : frDentro(r, cls); }
function frIcona(r) { return ICO[ICO[r.tipo] && TIPI_RIGA.indexOf(r.tipo) >= 0 ? r.tipo : 'pacco']; }
function frDentro(r, cls) {
  if (r.pacco) return miniSito(r.pacco.conto, r.pacco.titolo, frFoto(r, frVale(r))[0] || '', cls);
  var v = frVale(r), l = frFoto(r, v), ic = 'mini scatola tipo-' + esc(r.tipo.toLowerCase()) + ' ' + cls;
  var aperta = /\baperta\b/.test(cls), o = { n: Math.max(numeroScritto(r.descrizione), v && v.p && v.p.nArticoli || 0, v && v.e ? v.e.length : 0), aperta: aperta, titolo: r.descrizione };
  if (l.length) return fotine(l.map(function (u) { return '<span class="' + ic + '"><img src="' + esc(u) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="fotoKo(this)">' + frIcona(r) + '</span>'; }), o);
  var h = !(v && v.s === 'gemelle') && /^gormiti$/i.test(r.categoria) ? miniRegistro(r.descrizione, cls, aperta) : '';
  return h.indexOf('<img') < 0 ? fotine(['<span class="' + ic + '">' + frIcona(r) + '</span>'], o) : h;
}

// ---------- Foto delle righe del Registro (dalla 2027-01-03.6) ----------
/* La riga ha k (chiave del contenuto), ha (c'è un'immagine nella cella) e g (quante righe uguali): li dà la porta. Le miniature stanno in "_Foto registro" della Contabilità
 * e in una memoria a parte del dispositivo ("fotoRegistro"): c-<k>.webp e indice.json. Si chiedono solo per le righe sullo schermo, una cosa alla volta.
 * FR.v[k] = { s, h, ha, g, t, p: posta, o: ordine eBay, e: righe d'ordine }; s come in PORTA_DATI (registroMiniature) */
var FR = frNuovo(), FR_GIORNI = 60, FR_NUOVE = 5;   // foto intere da preparare da soli: solo righe recenti e poche per apertura (pesano 1,4 MB l'una); le altre con «Prepara le foto»
function frNuovo() { return { v: null, url: {}, righe: {}, catena: Promise.resolve(), dopo: 0, ko: 0, nuove: 0, provate: {}, st: null }; }
function frPulisci() { if (FR.st) FR.st.va = false; Object.keys(FR.url).forEach(function (k) { if (FR.url[k]) URL.revokeObjectURL(FR.url[k]); }); FR = frNuovo(); }
/** quello che si sa della riga, solo se la cella è ancora nello stesso stato */
function frVale(r) { var v = FR.v && r.k && FR.v[r.k]; return v && v.ha === !!r.ha && v.g === (r.g || 1) ? v : null; }
function frFoto(r, v) {
  if (!v || v.s === 'gemelle') return [];
  if (v.s === 'ok') return FR.url[r.k] ? [FR.url[r.k]] : [];
  if (v.p) { var d = fotoDove(v.p), mia = d && fotoMia(d); return mia ? [mia] : v.p.foti.length > 1 ? v.p.foti : v.p.foto ? [v.p.foto] : []; }
  return (v.e || []).map(function (e) { return fotoEbay(e[0]); }).filter(function (u, i, l) { return u && l.indexOf(u) === i; });
}
function frCache() { return window.caches && CFG.conta ? caches.open('fotoRegistro') : Promise.resolve(null); }
/** un lavoro alla volta; un errore non ferma i successivi. Se nel frattempo si esce, non si salva niente */
function frFila(fa) { var io = FR, x = FR.catena.then(function () { if (io !== FR || !CFG.conta) throw new Error('scollegato'); return fa(); }); FR.catena = x.catch(function () {}); return x; }
function frApri() {
  if (FR.v) return Promise.resolve();
  var io = FR; return frCache().then(function (c) { return c && c.match('foto-registro/indice.json'); }).then(function (r) { return r ? r.json() : {}; }).catch(function () { return {}; }).then(function (v) { io.v = io.v || v; });
}
var tFrSalva = null, tFr = null;
function frSalva() {
  var io = FR; clearTimeout(tFrSalva);
  tFrSalva = setTimeout(function () { frCache().then(function (c) {
    if (!c || io !== FR) return; var k = Object.keys(FR.v).sort(function (a, b) { return FR.v[b].t - FR.v[a].t; });
    k.slice(1500).forEach(function (x) { delete FR.v[x]; c.delete('foto-registro/c-' + x + '.webp'); });
    return c.put('foto-registro/indice.json', new Response(JSON.stringify(FR.v)));
  }).catch(function () {}); }, 800);
}
function daB64(t, tipo) { var b = atob(t), a = new Uint8Array(b.length); for (var i = 0; i < b.length; i++) a[i] = b.charCodeAt(i); return new Blob([a], { type: tipo }); }
function frMostra(k) { var r = FR.righe[k]; if (r) Array.prototype.forEach.call(document.querySelectorAll('[data-fr="' + k + '"]'), function (e) { aggiornaVista(e, frDentro(r, e.getAttribute('data-cls'))); }); }
function frMetti(k, v, B) {
  var io = FR; v.t = Date.now(); FR.v[k] = v; frSalva(); if (!B) { frMostra(k); return; }
  if (FR.url[k]) { URL.revokeObjectURL(FR.url[k]); FR.url[k] = ''; }
  if (FR.righe[k]) FR.url[k] = URL.createObjectURL(B); frMostra(k);
  return frCache().then(function (c) { if (c && io === FR) return c.put('foto-registro/c-' + k + '.webp', new Response(B)); }).catch(function () {});
}
/** righe sullo schermo (o quasi) a cui manca qualcosa. Si chiama dopo ogni disegno e scorrendo */
function frGuarda(ms) { clearTimeout(tFr); tFr = setTimeout(function () { frApri().then(frVisibili); }, ms); }
document.addEventListener('scroll', function () { if (S.vista === 'numeri' || S.vista === 'vendite') frGuarda(200); }, { passive: true, capture: true });
var FR_VALE = { ok: 7 * 864e5, dafare: 3e5 };   // le altre 12 ore: l'email o la foto possono arrivare dopo
function frVisibili() {
  var visti = {}, righe = [], alto = window.innerHeight;
  Array.prototype.forEach.call(document.querySelectorAll('[data-fr]'), function (e) {
    var k = e.getAttribute('data-fr'), q = (e.closest('tr, button.voce, .card') || e).getBoundingClientRect();
    if (!visti[k] && FR.righe[k] && q.height && q.bottom > -100 && q.top < alto + 200) { visti[k] = 1; righe.push(FR.righe[k]); }
  });
  if (!righe.length) return;
  if (righe.some(function (r) { var v = frVale(r); return v && v.p; })) fotoMieChiedi();
  var chiedi = righe.filter(function (r) { var v = frVale(r); return !v || Date.now() - v.t > (FR_VALE[v.s] || 432e5); });
  righe.forEach(function (r) { var v = frVale(r); if (v && v.s === 'ok' && FR.url[r.k] === undefined) frCarica(r); });
  if (chiedi.length && Date.now() > FR.dopo && !FR.chiede) {
    FR.chiede = true; frFila(function () { return frChiedi(chiedi.slice(0, 20)); }).then(function () { FR.chiede = false; FR.ko = 0; frGuarda(0); }, function () { FR.chiede = false; FR.dopo = Date.now() + (ATTESE[Math.min(FR.ko++, 3)]) * 1000; });
  } else if (!chiedi.length) { frOrdini(righe); frRecenti(righe); }
}
/** dalla memoria del dispositivo; se non c'è più si richiede */
function frCarica(r) {
  FR.url[r.k] = ''; var io = FR;
  frCache().then(function (c) { return c && c.match('foto-registro/c-' + r.k + '.webp'); }).then(function (x) { return x && x.blob(); }).catch(function () {}).then(function (B) {
    if (io !== FR || FR.url[r.k]) return; if (!B) { delete FR.url[r.k]; delete FR.v[r.k]; frGuarda(200); return; }
    FR.url[r.k] = URL.createObjectURL(B); frMostra(r.k);
  });
}
function frChiedi(righe) {
  return conta('registroMiniature', { righe: righe.map(function (r) { var v = frVale(r); return [r.scheda, r.riga, r.k, v && v.s === 'ok' && v.h || '']; }) }).then(function (d) {
    var vecchia = false;
    d.foto.forEach(function (x, i) {
      var r = righe[i], prima = frVale(r); if (x.s === 'cambiata') vecchia = true;
      frMetti(r.k, { s: x.s, h: x.h || '', ha: !!r.ha, g: r.g || 1, p: x.posta, o: x.ordine, e: prima && prima.e }, x.m ? daB64(x.m, 'image/webp') : null);
    });
    if (vecchia && Date.now() - (FR.riletto || 0) > 60000) { FR.riletto = Date.now(); contiCambiati(); if (!fogloAperto()) disegna(); }   // il Registro è cambiato: si rilegge l'elenco
  });
}
/** righe eBay senza foto nella cella (più prodotti): le righe d'ordine le sa il Listone, le foto si chiedono come in Vendite eBay */
function frOrdini(righe) {
  var chiedi = function (v) { chiediFotoEbay(v.e); };
  righe.forEach(function (r) {
    var v = frVale(r); if (!v || !v.o || v.s === 'dafare') return;
    if (v.e) { chiedi(v); return; } if (FR.provate[v.o]) return; FR.provate[v.o] = 1;
    frFila(function () { return api('venditeEbay', { q: v.o, n: 20 }).then(function (x) {
      var c = function (n) { return x.colonne.indexOf(n); };
      v.e = x.righe.filter(function (y) { return y[c('ordine')] === v.o; }).map(function (y) { return [y[c('linea')], y[c('variante')], y[c('riga')], y[c('scheda')]]; }); frSalva(); frMostra(r.k); chiedi(v);
    }); }).catch(function () { delete FR.provate[v.o]; });
  });
}
/** foto nuove, una o due al giorno: le prepara il primo dispositivo che le vede */
function frRecenti(righe) {
  righe.forEach(function (r) {
    var v = frVale(r); if (!v || v.s !== 'dafare' || FR.provate[r.k] || FR.nuove >= FR_NUOVE || FR.st || !(Date.now() - new Date(r.data + 'T12:00:00').getTime() < FR_GIORNI * 864e5)) return;
    FR.provate[r.k] = 1; FR.nuove++; frFila(function () { return frPrepara(r); }).catch(function () {});
  });
}
function frEntro(p, ms) { return new Promise(function (ok, no) { var t = setTimeout(function () { no(new Error('Google non risponde: riprova tra poco')); }, ms); p.then(function (x) { clearTimeout(t); ok(x); }, function (e) { clearTimeout(t); no(e); }); }); }
/** immagine → miniatura: lato corto 112 px, pochi KB. Un file che non è un'immagine leggibile è un errore */
function frRiduci(B) {
  return new Promise(function (ok, no) {
    var u = URL.createObjectURL(B), i = new Image(), fine = function (f, x) { URL.revokeObjectURL(u); i.src = ''; f(x); };
    i.onerror = function () { fine(no, new Error('immagine illeggibile')); };
    i.onload = function () {
      var w = i.naturalWidth, a = i.naturalHeight, k = Math.min(1, 112 / Math.min(w, a), 336 / Math.max(w, a)), c = document.createElement('canvas'); c.width = Math.max(1, Math.round(w * k)); c.height = Math.max(1, Math.round(a * k));
      var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.imageSmoothingQuality = 'high'; g.drawImage(i, 0, 0, c.width, c.height);
      var t = c.toDataURL('image/webp', 0.75); if (!/^data:image\/webp/.test(t) || t.length > 40000) t = c.toDataURL('image/jpeg', 0.6);
      c.width = c.height = 0; fine(ok, t.split(',')[1]);
    };
    i.src = u;
  });
}
/** legge la foto intera di una riga, la rimpicciolisce e la conserva. x: { scheda, riga, k } → { s } */
function frPrepara(x) {
  var io = FR;
  return frEntro(conta('registroFoto', { scheda: x.scheda, riga: x.riga, k: x.k }), 120000).then(function (d) {
    if (d.s === 'vuota') return d;
    return (d.s === 'ok' ? frRiduci(daB64(d.foto, d.tipo)).catch(function () { d.s = 'illeggibile'; return ''; }) : Promise.resolve('')).then(function (m) {
      delete d.foto; if (io !== FR) throw new Error('scollegato');
      return diretta('dati', 'registroFotoSalva', { scheda: x.scheda, riga: d.riga, k: x.k, n: d.n, s: d.s, h: d.h, foto: m }).then(function () {
        if (io !== FR) throw new Error('scollegato'); var r = FR.righe[x.k], v = FR.v[x.k] || {}; if (r) { r.ha = 1; r.g = d.n; }
        return Promise.resolve(frMetti(x.k, { s: d.s, h: d.h, ha: true, g: d.n, p: v.p, o: v.o, e: v.e }, m ? daB64(m, 'image/webp') : null)).then(function () { return d; });
      });
    });
  });
}
var FR_DICE = { barra: 'Nel foglio c\'è la barra rossa: nessuna foto', pesante: 'La foto pesa troppo: resta l\'icona', illeggibile: 'Questa foto non si riesce a leggere', gemelle: 'Ci sono righe uguali con foto diverse: guardala nel foglio', vuota: 'Nel foglio questa riga non ha una foto' };
/** scheda della riga: la foto è cambiata nel foglio */
function frAggiorna() {
  var r = S.rigaConti; FR.righe[r.k] = r;
  finche('frAggiorna', 'Leggo…', function () { return frApri().then(function () { return frFila(function () { return frPrepara(r); }); }); }).then(function (d) {
    if (d.s === 'vuota') { r.ha = 0; delete FR.v[r.k]; frMostra(r.k); frGuarda(0); }
    var g = document.getElementById('frGrande'); if (g && S.rigaConti === r) g.innerHTML = '';
    toast(FR_DICE[d.s] || 'Foto aggiornata');
  }).catch(errore);
}
/** scheda della riga: foto grande, un altro tocco la chiude. Quella della cella si rilegge intera, senza conservarla */
function frGrande() {
  var r = S.rigaConti, g = document.getElementById('frGrande'), v = frVale(r); if (!g) return; if (g.firstChild) { g.innerHTML = ''; return; }
  var metti = function (l) { g.innerHTML = fotoGrandi(l); }, altre = fotoTutte(document.getElementById('frZoom'));
  if (!r.ha || v && v.s === 'barra') { if (altre.length) metti(altre); else toast(FR_DICE.vuota); return; }
  if (v && FR_DICE[v.s]) { toast(FR_DICE[v.s]); return; }
  g.innerHTML = '<div class="det">Carico la foto…</div>';
  frEntro(conta('registroFoto', { scheda: r.scheda, riga: r.riga, k: r.k }), 120000).then(function (d) {
    if (!g.isConnected || !g.firstChild || S.rigaConti !== r) return; if (d.s !== 'ok') { g.innerHTML = ''; toast(FR_DICE[d.s]); return; }
    var u = URL.createObjectURL(daB64(d.foto, d.tipo)); metti([[u, '']]); g.querySelector('img').onload = function () { URL.revokeObjectURL(u); };
  }).catch(function (e) { if (g.isConnected) g.innerHTML = ''; errore(e); });
}
/** «Prepara le foto», solo su PC: tutto lo storico, una foto alla volta. Quelle già fatte sono nella Contabilità: se si ferma, riparte da quelle che mancano */
function frStorico() {
  if (FR.st) return; var st = FR.st = { va: true, conto: true, i: 0, fatte: 0, senza: 0, saltate: 0, male: 0, giro: 0, fare: [], ripetute: null, err: '' }; frStMostra();
  frApri().then(function () { return conta('registroMiniature', { storico: true }); }).then(function (d) { if (FR.st !== st) return; st.conto = false; st.fare = d.fare; st.pronte = d.pronte; if (!d.fare.length) { st.va = false; st.ripetute = d.ripetute; } frStMostra(); frGiro(); })
    .catch(function (e) { if (FR.st === st) { FR.st = null; frStMostra(); errore(e); } });
}
function frGiro() {
  var st = FR.st; if (!st || !st.va || st.corre) return;
  var x = st.fare[st.i]; if (!x) { frFine(st); return; }
  st.corre = true;
  frFila(function () { return frPrepara({ scheda: x[0], riga: x[1], k: x[2] }); }).then(function (d) { st.i++; st.giro = st.male = 0; st[d.s === 'ok' ? 'fatte' : 'senza']++; }, function (e) {
    var ferma = e.rete || e.chiave || ++st.male >= 6;   // un intoppo: si riprova una volta, poi si passa alla prossima. Tanti di fila: pausa
    if (ferma) { st.va = false; st.male = 0; st.err = e.message; } else if (/è cambiata/.test(e.message) || ++st.giro >= 2) { st.i++; st.saltate++; st.giro = 0; }
  }).then(function () { st.corre = false; if (FR.st !== st) return; frStMostra(); setTimeout(frGiro, st.giro ? 5000 : 200); });
}
function frFine(st) {
  st.conto = true; st.va = false; frStMostra();
  conta('registroMiniature', { storico: true }).then(function (d) { if (FR.st !== st) return; st.conto = false; st.ripetute = d.ripetute; st.restano = d.fare; frStMostra(); }).catch(function (e) { if (FR.st !== st) return; st.conto = false; st.err = e.message; frStMostra(); });
}
function frPausa() { var st = FR.st; if (!st) return; st.va = !st.va; st.err = ''; frStMostra(); frGiro(); }
function frChiudi() { if (FR.st) FR.st.va = false; FR.st = null; disegna(); }
function frStMostra() { var e = document.getElementById('frStorico'), b = document.getElementById('frPrepara'); if (e) aggiornaVista(e, frStoricoHtml()); if (b) b.disabled = !!FR.st; }
function frStoricoHtml() {
  var st = FR.st, n = st && st.fare.length; if (!st) return '';
  var h = '<div class="card"><div class="tit">Foto del Registro</div>', bt = function (t, f) { return '<button class="btn2" onclick="' + f + '">' + t + '</button>'; }, chiudi = bt('Chiudi', 'frChiudi()');
  if (st.conto) return h + '<div class="det">Conto le foto…</div></div>';
  if (st.ripetute) {
    h += '<div class="det">' + (n ? plur(st.fatte, 'foto preparata', 'foto preparate') + (st.senza ? ', ' + st.senza + ' senza foto da mostrare (barra, troppo pesanti, illeggibili o righe gemelle)' : '') : 'Le foto erano già tutte pronte') + '.' + (st.restano && st.restano.length ? (st.restano.length === 1 ? ' Ne resta 1' : ' Ne restano ' + st.restano.length) + ': tocca di nuovo «Prepara le foto».' : '') + '</div>';
    if (st.ripetute.length) h += '<div class="det" style="margin-top:12px"><b>Immagini ripetute su più righe.</b> Se una è una barra o un segno e non una foto, di\' a Claude il suo codice.</div><div class="fr-ripetute">' + st.ripetute.map(function (x) {
      return '<div><span class="mini g"><img src="data:image/webp;base64,' + esc(x.m) + '" alt=""></span><span><b>' + x.n + ' righe, codice ' + esc(x.h.slice(0, 8)) + '</b><small>' + x.righe.map(esc).join('<br>') + '</small></span></div>'; }).join('') + '</div>';
    return h + '<div class="azioni">' + chiudi + '</div></div>';
  }
  return h + '<div class="det">' + st.i + ' di ' + n + (st.saltate ? ', ' + st.saltate + ' da riprovare' : '') + (st.va ? '. Lascia aperta questa scheda.' : st.corre ? '. Finisco questa e mi fermo.' : '. In pausa: puoi riprendere anche un altro giorno.') + '</div><div class="barra-prog" role="progressbar" aria-valuemin="0" aria-valuemax="' + n + '" aria-valuenow="' + st.i + '" aria-label="Foto preparate"><div style="width:' + Math.round(st.i / n * 100) + '%"></div></div>' +
    (st.err ? '<div class="msg-err">' + esc(st.err) + '</div>' : '') + '<div class="azioni">' + bt(st.va ? 'Pausa' : 'Riprendi', 'frPausa()') + (st.va ? '' : chiudi) + '</div></div>';
}
function titoloGiorno(d) { var x = new Date(d + 'T12:00:00'), p = parti(x), t = GIORNI[p.dow] + ' ' + p.g + ' ' + MESI[p.m - 1] + (p.a !== parti(new Date()).a ? ' ' + p.a : ''); return t.charAt(0).toUpperCase() + t.slice(1); }
var tConti = null;
function cercaConti(v) {
  clearTimeout(tConti);
  tConti = setTimeout(function () { S.conti.q = v.trim(); if (S.conti.q) S.conti.mese = ''; disegna(); }, 450);
}
function spostaMeseConti(d) {
  var p = S.conti.mese.split('-').map(Number), x = new Date(p[0], p[1] - 1 + d, 15);
  S.conti.mese = x.getFullYear() + '-' + String(x.getMonth() + 1).padStart(2, '0'); disegna();
}
function contiCambiati() { Object.keys(S.quando).forEach(function (k) { if (/^registro:/.test(k)) dimentica(k); }); dimentica('numeri'); dimentica('oggi'); dimentica('categorie'); }
/** scheda di una riga del Registro, con le azioni */
function apriRigaConti(i) {
  var r = S.righeConti[i]; if (!r) return;
  S.rigaConti = r; S.armato = null;
  var e = function (v) { return v == null ? '–' : euro(v); };
  var g = segnoConti(r), h = '<div class="card"><div class="riga riga-conti">' + conSito('<button type="button" class="zoom" id="frZoom" onclick="frGrande()" aria-label="Ingrandisci la foto">' + miniConti(r, 'm aperta') + '</button>', r.marketplace) + '<span class="corpo"></span><span class="imp ' + g.col + '"><b>' + g.t + '</b><span>' + esc(r.tipo) + '</span></span></div><div id="frGrande" class="foto-grandi"></div><div class="tit" style="margin-top:12px">' + esc(r.descrizione) + '</div>' + nomiPz(pezziScritti(r.descrizione)) + '<div class="det">' + [r.data.split('-').reverse().join('/'), r.tipo, r.marketplace, r.categoria].filter(Boolean).map(esc).join(', ') + (r.ebay ? ', <b>riga di eBay</b>' : '') + '</div>' +
    '<div class="stat stat-conti">' + [['Incassi', r.incassi], ['Costi', r.costi], ['Spese' + (r.speseFormula ? ' ' + r.speseFormula : ''), r.spese], ['Netto', r.netto]].map(function (x) { return '<div><div class="n">' + e(x[1]) + '</div><div class="l">' + esc(x[0]) + '</div></div>'; }).join('') + '</div>' +
    (r.note ? '<div class="det" style="margin-top:8px">Note: ' + esc(r.note) + '</div>' : '') + '</div>';
  h += '<label class="lab" for="rcNota">Nota da aggiungere</label><input class="campo" id="rcNota" placeholder="es. rimborsati 5,25 € dell\'altare">';
  if (r.tipo === 'Vendita' && !r.ebay) h += '<label class="lab" for="rcRimb">Rimborso dato al compratore (si somma in SPESE)</label><input class="campo" id="rcRimb" inputmode="decimal" placeholder="5,25" oninput="anteprimaRimborso()"><p class="aiuto" id="rcAnte"></p>';
  h += '<div class="azioni"><button class="btn2 pieno" id="rcSalva" onclick="salvaNotaConti()">Salva nota' + (r.tipo === 'Vendita' && !r.ebay ? ' / rimborso' : '') + '</button>' +
    (r.tipo === 'Acquisto' ? '<button class="btn2" onclick="rimborsoRicevuto()">Rimborso ricevuto…</button>' : '') +
    '<button class="btn2" onclick="apriCorreggiRiga()">Correggi</button>' +
    (r.k ? '<button class="btn2" id="frAggiorna" onclick="frAggiorna()">Aggiorna foto</button>' : '') +
    (r.ebay ? '' : '<button class="btn2 pericolo" id="rcElimina" data-tieni="riga" onclick="eliminaRigaConti()">Cancella la riga</button>') + '</div>' +
    (r.ebay ? '<p class="aiuto">Riga scritta da eBay (ContabilitaSync): dall\'app si cambiano solo le note.</p>' : '');
  apriFoglio(h, r.scheda + ', riga ' + r.riga); frGuarda(0);
}
function numIt(s) { return Math.round(Number(String(s || '').replace('€', '').replace(/\s/g, '').replace(',', '.')) * 100) / 100; }
function anteprimaRimborso() {
  var r = S.rigaConti, v = numIt(document.getElementById('rcRimb').value), el = document.getElementById('rcAnte');
  el.textContent = v > 0 ? 'SPESE: ' + euro(r.spese || 0) + ' → ' + euro((r.spese || 0) + v) : '';
}
function salvaNotaConti() {
  var r = S.rigaConti, nota = document.getElementById('rcNota').value.trim(), ri = document.getElementById('rcRimb'), rimborso = ri ? numIt(ri.value) : 0;
  if (ri && ri.value.trim() && !(rimborso > 0)) { sbagliato('rcRimb', 'Importo non valido, es. 5,25', function (el) { return !el.value.trim() || numIt(el.value) > 0; }); return; }
  if (!nota && !rimborso) { sbagliato('rcNota', ri ? 'Scrivi la nota o l\'importo' : 'Scrivi la nota', function (el) { return pieno(el) || ri && pieno(ri); }); return; }
  var k = 'nota|' + r.scheda + '|' + r.riga + '|' + r.descrizione;
  var d = { scheda: r.scheda, riga: r.riga, descrizione: r.descrizione, nota: nota, rimborso: rimborso || '', idOp: idOpDi(k) };
  finche('rcSalva', 'Salvo…', function () { return contaScrivi('registroNota', d); }).then(function (x) {
    delete S.idOp[k]; contiCambiati(); chiudiFoglio(); disegna();
    toast(x.giaScritta ? 'Era già salvato: non l\'ho aggiunto due volte' : rimborso ? 'Rimborso aggiunto: SPESE ' + euro(x.prima.spese || 0) + ' → ' + euro(x.dopo.spese || 0) : 'Nota aggiunta');
  }).catch(function (e) {
    if (e.inCoda) delete S.idOp[k];   // è in coda con il suo idOp: il prossimo è un altro
    errore(e);
  });
}
function rimborsoRicevuto() {
  var r = S.rigaConti;
  apriNuovaRiga({ tipo: 'Rimborso', categoria: r.categoria, marketplace: r.marketplace, importo: r.costi || '', descrizione: 'Rimborso: ' + r.descrizione + ' (' + r.data.slice(8, 10) + '/' + r.data.slice(5, 7) + ')' });
}
function apriCorreggiRiga() {
  var r = S.rigaConti, imp = r.tipo === 'Acquisto' ? r.costi : r.incassi, it = function (v) { return v == null ? '' : String(v).replace('.', ','); };
  var h = r.ebay ? '<label class="lab" for="rkNote">Note</label><input class="campo" id="rkNote" value="' + esc(r.note) + '">' :
    '<label class="lab" for="rkDesc">Descrizione</label><input class="campo" id="rkDesc" value="' + esc(r.descrizione) + '">' +
    '<label class="lab" for="rkMk">Dove</label><input class="campo" id="rkMk" value="' + esc(r.marketplace) + '">' +
    '<label class="lab" for="rkCat">Categoria</label><input class="campo" id="rkCat" value="' + esc(r.categoria) + '">' +
    '<label class="lab" for="rkImp">' + (r.tipo === 'Acquisto' ? 'Costo' : 'Incasso') + '</label><input class="campo" id="rkImp" inputmode="decimal" value="' + it(imp) + '">' +
    (r.speseFormula ? '<p class="aiuto">SPESE è una somma (' + esc(r.speseFormula) + '): si cambia dal foglio o con un rimborso.</p>' : '<label class="lab" for="rkSp">Spese</label><input class="campo" id="rkSp" inputmode="decimal" value="' + it(r.spese) + '">') +
    '<label class="lab" for="rkNote">Note</label><input class="campo" id="rkNote" value="' + esc(r.note) + '">';
  apriFoglio(h + '<button class="btn largo" style="margin-top:16px" onclick="salvaCorreggiRiga()">Salva</button>', 'Correggi la riga');
}
function salvaCorreggiRiga() {
  var r = S.rigaConti, campi = {}, val = function (id) { var el = document.getElementById(id); return el ? el.value : null; };
  var cambia = function (k, id, prima) { var v = val(id); if (v !== null && v.trim() !== String(prima == null ? '' : prima).trim()) campi[k] = v; };
  cambia('note', 'rkNote', r.note);
  if (!r.ebay) {
    cambia('descrizione', 'rkDesc', r.descrizione); cambia('marketplace', 'rkMk', r.marketplace); cambia('categoria', 'rkCat', r.categoria);
    var imp = r.tipo === 'Acquisto' ? r.costi : r.incassi, vi = val('rkImp'); if (vi !== null && numIt(vi) !== (imp || 0)) campi.importo = vi;
    var vs = val('rkSp'); if (vs !== null && numIt(vs) !== (r.spese || 0)) campi.spese = vs.trim();
  }
  if (!Object.keys(campi).length) { toast('Niente da cambiare', true); return; }
  contaScrivi('registroCorreggi', { scheda: r.scheda, riga: r.riga, descrizione: r.descrizione, campi: campi }).then(function () {
    contiCambiati(); chiudiFoglio(); disegna(); toast('Riga corretta');
  }).catch(errore);
}
function eliminaRigaConti() {
  var r = S.rigaConti, b = document.getElementById('rcElimina');
  if (!armaPosta(b, 'riga', 'Tocca di nuovo per cancellare')) return;
  var k = 'elimina|' + r.scheda + '|' + r.riga + '|' + r.descrizione + '|' + r.data;
  finche(b, 'Cancello…', function () { return contaScrivi('registroElimina', { scheda: r.scheda, riga: r.riga, descrizione: r.descrizione, data: r.data, idOp: idOpDi(k) }); }).then(function () {
    delete S.idOp[k]; contiCambiati(); chiudiFoglio(); disegna();
    toast('Riga cancellata.' + (/gormit/i.test(r.categoria) && r.tipo === 'Vendita' ? ' Se aveva già scalato dei pezzi, rimettili con Annulla nello Storico o con Arrivato.' : ''));
  }).catch(errore);
}
/** nuova riga del Registro di qualsiasi tipo e categoria (F4) */
function apriNuovaRiga(pref) {
  if (!CFG.conta) { toast('Collega prima la Contabilità da Impostazioni', true); return; }
  var oggi = parti(new Date());
  oggi = oggi.a + '-' + String(oggi.m).padStart(2, '0') + '-' + String(oggi.g).padStart(2, '0');
  if (!pref && S.nrB) { S.nr = S.nrB; if (S.nr.data === S.nr.aperta) S.nr.data = S.nr.aperta = oggi; }   // la bozza di prima; la data segue il giorno, se non l'hai cambiata
  else {
    S.nr = Object.assign({ tipo: 'Vendita', categoria: 'Gormiti', marketplace: '', importo: '', spese: '', descrizione: '', note: '', data: oggi, aperta: oggi }, pref || {});
    if (!pref) S.nrB = S.nr;
  }
  disegnaNuovaRiga();
}
function leggiNuovaRiga() {
  ['importo', 'spese', 'descrizione', 'note', 'data', 'categoria', 'marketplace'].forEach(function (k) { var el = document.getElementById('nr_' + k); if (el && el.matches('input')) S.nr[k] = el.value; });
}
function sceltaNr(campo, v) { leggiNuovaRiga(); S.nr[campo] = v; if (S.nr.altro) S.nr.altro[campo] = false; disegnaNuovaRiga(); }
/** «Altro…»: un campo sotto i bottoni; quello che si scrive è già la scelta */
function altroNr(campo) { leggiNuovaRiga(); (S.nr.altro = S.nr.altro || {})[campo] = true; S.nr[campo] = ''; disegnaNuovaRiga(); document.getElementById('nr_' + campo).focus(); }
function disegnaNuovaRiga() {
  var n = S.nr, ca = dato('categorie', function () { return conta('categorie'); });
  var cats = (ca ? ca.categorie.map(function (x) { return x[0]; }) : ['Gormiti']).slice(0, 10), mks = (ca ? ca.marketplace.map(function (x) { return x[0]; }) : MARKETPLACE).slice(0, 9);
  var al = n.altro || {};
  if (!al.categoria && cats.indexOf(n.categoria) < 0) cats.push(n.categoria); if (!al.marketplace && n.marketplace && mks.indexOf(n.marketplace) < 0) mks.push(n.marketplace);
  var chips = function (campo, lista, domanda) {
    var siti = campo === 'marketplace';
    return '<div class="' + (siti ? 'siti-g' : 'chips') + '" id="ch_' + campo + '">' + lista.map(function (x) { if (siti) return sitoB(x, !al[campo] && n[campo] === x, 'sceltaNr(\'' + campo + '\',\'' + escJs(x) + '\')'); return '<button class="chip' + (!al[campo] && n[campo] === x ? ' on' : '') + '" onclick="sceltaNr(\'' + campo + '\',\'' + escJs(x) + '\')">' + esc(x) + '</button>'; }).join('') +
      (siti ? sitoB('Altro…', al[campo], 'altroNr(\'' + campo + '\')') : '<button class="chip' + (al[campo] ? ' on' : '') + '" onclick="altroNr(\'' + campo + '\')">Altro…</button>') + '</div>' +
      (al[campo] ? '<input class="campo" style="margin-top:10px" id="nr_' + campo + '" aria-label="' + domanda + '" placeholder="' + domanda + '" value="' + esc(n[campo]) + '">' : '');
  };
  var acq = n.tipo === 'Acquisto';
  var h = '<div class="seg">' + TIPI_RIGA.map(function (t) { return '<button class="' + (n.tipo === t ? 'on' : '') + '" onclick="sceltaNr(\'tipo\',\'' + t + '\')">' + t + '</button>'; }).join('') + '</div>' +
    '<label class="lab">Categoria</label>' + chips('categoria', cats, 'Categoria nuova') +
    '<label class="lab">Dove</label>' + chips('marketplace', mks, 'Scrivi dove') +
    '<label class="lab" for="nr_descrizione">Descrizione</label><input class="campo" id="nr_descrizione" value="' + esc(n.descrizione) + '" placeholder="' + (acq ? 'es. lotto Ben 10' : n.tipo === 'Rimborso' ? 'es. Rimborso: lotto Bakugan (16/08)' : 'es. Omnitrix Ben 10') + '">' +
    '<div class="due"><div><label class="lab" for="nr_importo">' + (acq ? 'Costo' : n.tipo === 'Rimborso' ? 'Rimborsato' : 'Incasso') + '</label><input class="campo" id="nr_importo" inputmode="decimal" placeholder="0,00" value="' + esc(n.importo) + '"></div>' +
    '<div><label class="lab" for="nr_spese">Spese (fee, spedizione)</label><input class="campo" id="nr_spese" inputmode="decimal" placeholder="facoltative" value="' + esc(n.spese) + '"></div></div>' +
    '<label class="lab" for="nr_data">Data</label><input class="campo" id="nr_data" type="date" value="' + esc(n.data) + '">' +
    '<label class="lab" for="nr_note">Note</label><input class="campo" id="nr_note" value="' + esc(n.note) + '">';
  if (/^gormiti$/i.test(n.categoria) && n.tipo === 'Vendita') h += '<p class="aiuto">Vendita di Gormiti: se vuoi scalare anche il Listone usa <a href="#" onclick="chiudiFoglio();setTimeout(function(){apriRegistra(\'vendita\')},50);return false">Registra → Vendita</a>. Da qui scrivi solo la riga (la ritrovi in Vendite, Da confermare).</p>';
  else if (!/^gormiti$/i.test(n.categoria)) h += '<p class="aiuto">Solo la riga del Registro: il Listone non cambia.</p>';
  h += '<button class="btn largo" style="margin-top:16px" id="nrSalva" onclick="salvaNuovaRiga()">Scrivi nel Registro</button>';
  apriFoglio(h, 'Nuova riga del Registro');
}
function salvaNuovaRiga() {
  leggiNuovaRiga();
  var n = S.nr, imp = numIt(n.importo), sp = n.spese.trim() ? numIt(n.spese) : 0;
  n.categoria = n.categoria.trim(); n.marketplace = n.marketplace.trim();
  if (!n.categoria) { sbagliato('nr_categoria', 'Scrivi la categoria', pieno); return; }
  if (!n.marketplace) { if (n.altro && n.altro.marketplace) sbagliato('nr_marketplace', 'Scrivi dove', pieno); else sbagliato('ch_marketplace', 'Scegli dove', function () { return S.nr.marketplace || S.nr.altro && S.nr.altro.marketplace; }); return; }
  if (!n.descrizione.trim()) { sbagliato('nr_descrizione', 'Scrivi la descrizione', pieno); return; }
  if (!(imp > 0)) { sbagliato('nr_importo', 'Scrivi l\'importo, es. 7,50', function (el) { return numIt(el.value) > 0; }); return; }
  if (!(sp >= 0)) { sbagliato('nr_spese', 'Spese non valide, es. 2,90', function (el) { return !el.value.trim() || numIt(el.value) >= 0; }); return; }
  n.idOp = n.idOp || nuovoId();
  var riga = { tipo: n.tipo, categoria: n.categoria, marketplace: n.marketplace, descrizione: n.descrizione, importo: imp, spese: sp || '', data: n.data || oggiIso(), note: n.note, idOp: n.idOp };
  contaScrivi('riga', riga).then(function (x) {
    if (S.nrB === n) S.nrB = null;
    contiCambiati(); chiudiFoglio(); disegna();
    toast(x.tipo + ' scritta nel Registro (' + x.scheda + ', riga ' + x.riga + ')');
  }).catch(function (e) {
    if (e.inCoda && S.nrB === n) S.nrB = null;
    errore(e);
  });
}

function correggiCesto() {
  apriFoglio('<label class="lab" for="nCesto">Pezzi contati nel cesto</label><input class="campo" id="nCesto" type="number" inputmode="numeric" min="0" step="1">' +
    '<button class="btn largo" style="margin-top:14px" onclick="salvaCesto()">Salva</button>', 'Cesto Mystery Box');
}
function salvaCesto() {
  apiScrivi('cesto', { n: document.getElementById('nCesto').value }).then(function (st) { listoneCambiato(); S.dati.stato = st; S.quando.stato = Date.now(); chiudiFoglio(); disegna(); toast('Cesto aggiornato'); }).catch(errore);
}
// ======================= B3 (dalla 2026-12-23.7): Vendite eBay e Storico in tabella su PC =======================
function suPC() { return !!(window.matchMedia && window.matchMedia('(min-width: 900px)').matches); }
function giornoOra(t) { return t ? t.slice(8, 10) + '/' + t.slice(5, 7) + ' ' + t.slice(11, 16) : ''; }
function nomeMeseIt(ym) { return new Date(ym + '-15T12:00:00').toLocaleDateString('it-IT', { month: 'long', year: 'numeric' }); }
var tCercaB3 = null;
function cercaB3(stato, v) {   // ricerca con un attimo di pausa (la porta cerca in tutto il foglio)
  clearTimeout(tCercaB3);
  tCercaB3 = setTimeout(function () { S[stato].q = v.trim(); if (stato === 'veb' && S.veb.q) S.veb.mese = ''; disegna(); }, 450);
}
function dimenticaStorico() { Object.keys(S.quando).forEach(function (k) { if (k === 'storico' || /^storico:/.test(k)) dimentica(k); }); }

// ---------- Vendite eBay (registro "Vendite eBay" del Listone) ----------
/** note che vogliono un'occhiata: pezzo non trovato o da scalare a mano, celle con formula, già a 0, lotti da controllare */
function vebDaControllare(o) { return !o.riga || /a mano|non trovat|formula|già a 0|controlla|non collegat/i.test(o.note); }
function vVenditeEbay() {
  S.veb = S.veb || { q: '', mese: '', solo: false };
  var c = S.veb, k = 'veb:' + c.mese + ':' + c.q;
  var x = dato(k, function () { return api('venditeEbay', { mese: c.mese, q: c.q, gruppo: gruppoQui(c.q), n: c.mese ? 1000 : 150 }); });
  var h = testa('Vendite eBay', '<label class="cerca" style="margin-top:12px">' + ICO.cerca + '<input id="qVeb" type="search" autocomplete="off" placeholder="' + (suPC() ? 'Cerca (pezzo, annuncio, ordine, note)' : 'Pezzo, annuncio, ordine, note') + '" value="' +
    esc(c.q) + '" oninput="cercaB3(\'veb\', this.value)" aria-label="Cerca nelle vendite eBay"></label>' + suggeriti('qVeb', c.q), true);
  var mesi = x && x.mesi || [], m = c.mese, i = mesi.map(function (y) { return y.m; }).indexOf(m);
  h += '<div class="chips filtri-mag"><button class="chip' + (!m ? ' on' : '') + '" onclick="S.veb.mese=\'\';disegna()">Ultime</button>' +
    '<button class="chip' + (m ? ' on' : '') + '" onclick="S.veb.mese=S.veb.mese||\'' + escJs(mesi.length ? mesi[0].m : '') + '\';S.veb.q=\'\';disegna()"' + (mesi.length ? '' : ' disabled') + '>Mese</button>' +
    (m ? '<span class="periodo-mini"><button onclick="spostaMeseVeb(1)" aria-label="Mese prima"' + (i < mesi.length - 1 ? '' : ' disabled') + '>' + ICO.sx + '</button><b>' + esc(nomeMeseIt(m)) +
      '</b><button onclick="spostaMeseVeb(-1)" aria-label="Mese dopo"' + (i > 0 ? '' : ' disabled') + '>' + ICO.dx + '</button></span>' : '') +
    '<button class="chip' + (c.solo ? ' on' : '') + '" onclick="S.veb.solo=!S.veb.solo;disegna()">Da controllare</button></div>';
  if (!x) return h + erroreBox(k, 'Leggo il registro Vendite eBay…');
  var tutte = x.righe.map(function (r) { var o = {}; x.colonne.forEach(function (col, j) { o[col] = r[j]; }); return o; });
  var righe = c.solo ? tutte.filter(vebDaControllare) : tutte;
  S.righeVeb = righe;
  var pezzi = righe.reduce(function (s, o) { return s + (Number(o.qta) || 1); }, 0), casa = righe.filter(function (o) { return o.spedito === 'Casa'; }).length;
  h += '<p class="nota conta-mag">' + plur(x.totale, 'vendita', 'vendite') + (x.totale > x.righe.length ? ', le ultime ' + x.righe.length : '') +
    (c.solo ? ' · ' + plur(righe.length, 'da controllare', 'da controllare') : ' · ' + plur(pezzi, 'pezzo', 'pezzi') + (casa ? ' · ' + casa + ' spediti da casa' : '')) + '</p>';
  if (!righe.length) return h + vecchio(k) + '<div class="vuoto"><b>Nessuna vendita</b>' + (c.q ? 'Prova con altre parole.' : c.solo ? 'Niente da controllare in queste vendite.' : 'Il registro è vuoto in questo periodo.') + '</div>';
  var fotoV = function (o, cls) { return miniPezzo(o.scheda, o.riga || o.variante || o.titolo, { foto: fotoEbay(o.linea), carta: o.tipo === 'carta', bw: o.tipo === 'carta' && fotoBw(o.variante), cls: cls }); };
  segnaRiga(); setTimeout(function () { chiediFotoEbay(righe.slice(0, 200).map(function (o) { return [o.linea, o.variante, o.riga, o.scheda]; })); }, 0);
  var pezzo = function (o) { return esc(o.riga || o.variante || 'Pezzo') + (o.tipo === 'carta' ? ' <span class="eb">carta' + (fotoBw(o.variante) ? ' B/W, errore di stampa' : '') + '</span>' : o.tipo === 'lotto' ? ' <span class="eb">lotto</span>' : ''); };
  if (suPC()) {
    h += '<div class="tab-wrap"><table class="reg-tab veb-tab"><thead><tr><th>Data</th><th>Pezzo</th><th>Scheda</th><th>Annuncio</th><th>Ordine</th><th class="n">Q.tà</th><th>TOT</th><th>Roma</th><th>Spedito</th><th>Applicato</th><th>Note</th></tr></thead><tbody>' +
      righe.map(function (o, j) {
        return '<tr' + diRiga(o.ordine, vebDaControllare(o) ? 't-controlla' : '') + ' onclick="apriVeb(' + j + ')" tabindex="0" onkeydown="if(event.key===\'Enter\')apriVeb(' + j + ')"><td class="nw">' + esc(giornoOra(o.data)) + '</td><td><span class="cella-pz">' + fotoV(o, 'pic') + '<span>' + pezzo(o) + '</span></span></td><td>' + esc(o.scheda) +
          '</td><td class="nt">' + esc(o.titolo) + (o.variante && o.variante !== o.riga ? '<br><span class="det">' + esc(o.variante) + '</span>' : '') + '</td><td class="nw">' + esc(o.ordine) +
          '</td><td class="n">' + esc(o.qta) + '</td><td class="nw">' + esc(o.tot) + '</td><td class="nw">' + esc(o.roma) + '</td><td>' + esc(o.spedito) + '</td><td>' + esc(o.applicato) + '</td><td class="nt">' + esc(o.note) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  } else {
    h += righe.map(function (o, j) {
      return '<button' + diRiga(o.ordine, 'voce' + (vebDaControllare(o) ? ' riga-controlla' : '')) + ' onclick="apriVeb(' + j + ')">' + fotoV(o) + '<span class="corpo"><span class="t1">' + pezzo(o) + (o.qta > 1 ? ' ×' + esc(o.qta) : '') + '</span>' +
        '<span class="t2">' + esc(giornoOra(o.data)) + ' · ' + esc(o.scheda || o.titolo) + (o.roma ? ' · Roma ' + esc(o.roma) : '') + (o.spedito ? ' · ' + esc(o.spedito) : '') + '</span>' +
        (o.note ? '<span class="t2' + (vebDaControllare(o) ? ' rosso' : '') + '">' + esc(o.note) + '</span>' : '') + '</span></button>';
    }).join('');
  }
  return h + vecchio(k);
}
function spostaMeseVeb(d) {
  var mesi = (S.dati['veb:' + S.veb.mese + ':' + S.veb.q] || {}).mesi || [], i = mesi.map(function (y) { return y.m; }).indexOf(S.veb.mese) + d;
  if (mesi[i]) { S.veb.mese = mesi[i].m; disegna(); }
}
function apriVeb(i) {
  var o = S.righeVeb && S.righeVeb[i]; if (!o) return;
  S.vebAperta = o;
  var det = [['Data', giornoOra(o.data)], ['Ordine', o.ordine], ['Annuncio', o.titolo], ['Variante', o.variante], ['Pezzo', [o.riga, o.scheda].filter(String).join(' · ')], ['Tipo', o.tipo],
    ['Quantità', o.qta], ['TOT', o.tot], ['Roma', o.roma], ['Spedito da', o.spedito], ['Applicato', o.applicato], ['Note', o.note]].filter(function (d) { return d[1] !== '' && d[1] != null; });
  var certo = pezzoCerto(o.scheda, o.riga), h = '<div class="card"><div class="riga">' + miniPezzo(o.scheda, o.riga || o.variante || o.titolo, { foto: fotoEbay(o.linea), carta: o.tipo === 'carta', bw: o.tipo === 'carta' && fotoBw(o.variante), cls: 'xl' }) +
    '<div class="tit" style="align-self:center">' + (nomePz(certo) || esc(o.riga || o.variante || o.titolo)) + '</div></div>' +
    det.map(function (d) { return '<div class="det"><b>' + esc(d[0]) + '</b>: ' + esc(d[1]) + '</div>'; }).join('') + '</div><div class="azioni">';
  if (o.spedito === 'Roma' && o.linea && o.tipo !== 'carta' && o.tipo !== 'lotto') h += '<button class="btn2 pieno" onclick="spedito(S.vebAperta.linea, this)">Spedito da casa (+1 su Roma)</button>';
  if (o.ordine) h += '<a class="btn2" href="https://www.ebay.it/sh/ord/details?orderid=' + encodeURIComponent(o.ordine) + '" target="_blank" rel="noopener">Apri l\'ordine su eBay</a>';
  h += '</div>' + (o.spedito === 'Roma' && o.tipo !== 'carta' && o.tipo !== 'lotto' ? '<p class="aiuto">«Spedito da casa» rimette +1 su ROMA, come il bottone dell\'email.</p>' : '');
  apriFoglio(h, 'Vendita eBay · riga ' + o.r);
}
function vebCambiate() { Object.keys(S.quando).forEach(function (k) { if (/^veb:/.test(k)) dimentica(k); }); }

// ---------- Storico (con la ricerca; su PC in tabella) ----------
function vStorico() {
  S.stor = S.stor || { q: '' };
  var q = S.stor.q, k = q ? 'storico:' + q : 'storico', pc = suPC();
  var l = dato(k, function () { return api('storico', q ? { q: q, n: 300, gruppo: gruppoQui(q) } : { n: pc ? 200 : 60 }); });
  var h = testa('Storico', '<label class="cerca" style="margin-top:12px">' + ICO.cerca + '<input id="qStor" type="search" autocomplete="off" placeholder="' + (suPC() ? 'Cerca (pezzo, tipo, Registro, data 14/12)' : 'Pezzo, tipo o data (14/12)') + '" value="' +
    esc(q) + '" oninput="cercaB3(\'stor\', this.value)" aria-label="Cerca nello Storico"></label>' + suggeriti('qStor', q), true);
  if (!l) return h + erroreBox(k, q ? 'Cerco in tutto lo Storico…' : 'Leggo i movimenti…');
  if (!l.length) return h + (q ? '<div class="vuoto"><b>Niente nello Storico</b>Prova con altre parole.</div>' : '<div class="vuoto"><b>Ancora nessun movimento</b>Vendite, arrivi e righe segnate come niente da scalare finiscono qui.</div>');
  var azione = function (x) {
    if (S.annullo === x.id) return '<button class="btn2" disabled>Annullo…</button>';
    if (x.annullabile) return '<button class="btn2 ' + (S.armato === x.id ? 'armato' : 'pericolo') + '" data-tieni="' + esc(x.id) + '" onclick="event.stopPropagation();annulla(\'' + escJs(x.id) + '\')">' + (S.armato === x.id ? 'Tocca di nuovo per annullare' : 'Annulla') + '</button>';
    if (x.ignorata && x.ripristinabile) return '<button class="btn2" onclick="event.stopPropagation();ripristina(\'' + escJs(x.id) + '\')">Rimetti da confermare</button>';
    return '';
  };
  var quanti = function (x) { return x.ignorata ? 'niente scalato' : x.celle ? 'incolla nel foglio' : plur(x.righe.length, 'pezzo', 'pezzi'); };
  var pz = function (x) { return x.pz || []; };
  var foto = function (x) { var p = pz(x); return p.length ? fotine(p.map(function (y) { return miniPezzo(y[0], y[1], { carta: y[2] === 'carta', cls: 'm' }); }), { aperta: true, nomi: p.map(function (y) { return y[1] + (y[2] ? ' (carta)' : ''); }), titolo: x.tipo + ' ' + x.quando }) : ''; };
  // ogni riga con la sua miniatura, nome e serie toccabili se il pezzo è certo, e dov'è andato (stesso ordine di righe, pz e dove; dove: dalla 2027-01-03.9). quale: 'pezzi' o 'dove', le due colonne del PC
  var righePz = function (x, max, quale) {
    if (S.riga === x.id) max = 1e4;   // quello aperto da Ultimi movimenti: tutti i pezzi
    return x.righe.slice(0, max).map(function (t, i) {
      var y = pz(x)[i], p = y && pezzoCerto(y[0], y[1], y[3]), m = p && t.indexOf(y[1]) === 0 ? t.slice(y[1].length).replace(/ · [^·]*$/, '').trim() : '', d = String((x.dove || [])[i] || '');
      var dove = d ? '<span class="dove-pz">' + d.split(', ').map(function (z) { return '<span class="' + (z.charAt(0) === '+' ? 'verde' : z.charAt(0) === '−' ? 'rosso' : '') + '">' + esc(z) + '</span>'; }).join(' ') + '</span>' : '';
      return quale === 'dove' ? '<span class="cella-pz">' + dove + '</span>' : '<span class="cella-pz">' + (y ? miniPezzo(y[0], y[1], { carta: y[2] === 'carta', cls: 'pic' }) : '') + (nomePz(p, m) || '<span class="nome-pz">' + esc(t) + '</span>') + (quale ? '' : dove) + '</span>'; }).join('') +
      (x.righe.length > max && quale !== 'dove' ? '<span class="det">e altri ' + (x.righe.length - max) + '</span>' : '');
  };
  var origine = function (x) { return String(x.origine).replace(/^Registro Registro /, 'Registro ').replace(/^Scritto: /, ''); };
  segnaRiga();
  h += '<p class="nota conta-mag">' + plur(l.length, 'movimento', 'movimenti') + (q ? ' trovati in tutto lo Storico' : ', i più recenti') + '</p>';
  if (pc) {
    return h + vecchio(k) + '<div class="tab-wrap"><table class="reg-tab stor-tab"><thead><tr><th>Quando</th><th>Tipo</th><th>Origine</th><th>Pezzi</th><th>Dove</th><th>Stato</th><th></th></tr></thead><tbody>' +
      l.map(function (x) {
        return '<tr' + diRiga(x.id, x.annullato ? 't-annullato' : '') + '><td class="nw">' + esc(x.quando) + '</td><td class="nw">' + esc(x.tipo) + '</td><td class="nt">' + esc(origine(x)) + '</td><td>' +
          (x.righe.length ? righePz(x, 8, 'pezzi') : '<span class="det">' + quanti(x) + '</span>') + '</td><td class="nw">' + righePz(x, 8, 'dove') +
          '</td><td class="nt">' + (x.annullato ? esc(x.annullato) : quanti(x)) + '</td><td class="nw">' + azione(x) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  return h + vecchio(k) + l.map(function (x) {
    var az = azione(x);
    return '<div' + diRiga(x.id, 'card') + (x.annullato ? ' style="opacity:.5"' : '') + '><div class="riga">' + foto(x) + '<div style="flex:1;min-width:0"><div class="quando">' + esc(x.tipo) + ' · ' + quanti(x) + ' · ' + esc(x.quando) + '</div>' +
      '<div class="det">' + esc(origine(x)) + '</div></div></div>' +
      (x.righe.length ? '<div class="righe-pz">' + righePz(x, 6) + '</div>' : '') +
      (x.annullato ? '<div class="det">' + esc(x.annullato) + '</div>' : '') + (az ? '<div class="azioni">' + az + '</div>' : '') + '</div>';
  }).join('');
}
function annulla(id) {
  if (S.annullo) return;
  if (S.armato !== id) { S.armato = id; disegna(); setTimeout(function () { if (S.armato === id) { S.armato = null; disegna(); } }, 4000); return; }
  S.armato = null; S.annullo = id; disegna(); glory('annulla');
  apiScrivi('annulla', { id: id }).then(function (r) { S.annullo = null; dimenticaStorico(); dimentica('oggi'); listoneCambiato(); S.dati.stato = r.stato; disegna(); toast(r.messaggio); })
    .catch(function (e) { S.annullo = null; dimenticaStorico(); disegna(); errore(e); });
}
function ripristina(id) { apiScrivi('ripristina', { id: id }).then(function (r) { dimenticaStorico(); S.dati.stato = r.stato; disegna(); toast(r.messaggio); }).catch(errore); }
/** una riga delle liste da portare, uguale per Roma e Prato: la spunta (o un tocco sulla riga), la foto, nome e serie verso il Magazzino */
function rigaPorta(x, on, js, cosa, det, destra) {
  var p = pezzoCerto(x.scheda, x.nome, x.serie);
  return '<div class="voce portare' + (on ? ' on' : '') + '" data-k="' + esc([x.scheda, x.row, x.cosa || ''].join('|')) + '"><button class="spunta' + (on ? ' on' : '') + '" role="checkbox" aria-checked="' + !!on + '" aria-label="' + cosa + ' ' + esc(x.nome) + '" onclick="' + js + '">' + ICO.ok + '</button>' +
    miniPezzo(x.scheda, x.nome, { popolo: p && p.popolo, carta: x.cosa === 'carta' }) + '<span class="corpo" onclick="' + js + '">' + (nomePz(p, x.cosa === 'carta' ? '(carta)' : '') || dueNomi(null, x.nome, x.serie)) + '<span class="t2">' + det + '</span></span>' + (destra || '') + '</div>';
}
// ---------- Da portare a Prato (dalla 2027-01-03.9) ----------
/* La prima copia di un pezzo che a Prato non c'era. La lista la dà il registro dei movimenti (movDaPrato_); «Messi in collezione» non cambia i numeri.
 * prima: pezzi arrivati prima di questa regola e tutti a Roma, da scegliere una volta sola. S.inColl e S.daRoma: chiavi spuntate */
function pratoK(x) { return [x.scheda, x.nome, x.serie, x.cosa, S.dati.portarePrato && S.dati.portarePrato.prima.indexOf(x) >= 0 ? x.row : ''].join('|'); }
function pratoScelti(quali, l) { return (l || []).filter(function (x) { return (S[quali] || {})[pratoK(x)]; }); }
function spuntaPrato(quali, k) { S[quali] = S[quali] || {}; S[quali][k] = !S[quali][k]; disegna(); }
function vPrato() {
  var x = dato('portarePrato', function () { return api('portarePrato'); }), h = testa('Da portare a Prato', '', true);
  if (!x) return h + erroreBox('portarePrato', 'Leggo la lista…');
  var righe = function (quali, l, cosa, det) { return l.map(function (y) { var k = pratoK(y); return rigaPorta(y, (S[quali] || {})[k], 'spuntaPrato(\'' + quali + '\',\'' + escJs(k) + '\')', cosa, det(y)); }).join(''); }, giorno = function (y) { return y.quando ? 'arrivato ' + quandoGiorno(y.quando) : ''; };
  var nR = pratoScelti('daRoma', x.prima).length, n = pratoScelti('inColl', x.lista).length; h += vecchio('portarePrato');
  if (x.prima.length) h += '<section class="prato-prima"><h2 class="sez">Già arrivati, tutti a Roma<span class="dx">' + x.prima.length + '</span></h2><p class="nota">Arrivati dal 23 dicembre, prima di questa regola: in collezione non ne è rimasta nessuna copia. Spunta quelli da spostare: Roma −1, in tutto uguale. Te lo chiedo una volta sola.</p>' +
    righe('daRoma', x.prima, 'Sposta in collezione', function (y) { return 'a Roma <b>' + y.roma + '</b>, in tutto <b>' + y.tot + '</b>'; }) +
    '<div class="azioni">' + (nR ? '<button class="btn2 pieno" onclick="confermaPrato(true)">Sposta in collezione (' + nR + ')</button>' : '<button class="btn2" data-tieni="pratoNessuno" onclick="pratoNessuno(this)">Nessuno, restano a Roma</button>') + '</div></section>';
  if (!x.lista.length) return h + (x.prima.length ? '' : '<div class="vuoto"><b>Niente da portare</b>Quando arriva un pezzo che a Prato non hai, la prima copia compare qui.</div>');
  h += (x.prima.length ? '<h2 class="sez">Da portare<span class="dx">' + x.lista.length + '</span></h2>' : '') + '<p class="nota">La prima copia dei pezzi che non avevi in collezione. eBay non la conta. Spunta quelle che hai portato a Prato, poi «Messi in collezione».</p>' +
    '<p class="nota conta-mag">' + plur(x.lista.length, 'pezzo', 'pezzi') + ' da portare.</p>' + righe('inColl', x.lista, 'Portato', giorno);
  if (n) h += '<div class="barra-roma"><button class="btn largo" onclick="confermaPrato()">Messi in collezione <small>' + plur(n, 'pezzo', 'pezzi') + '</small></button></div>';
  return h;
}
function confermaPrato(daRoma) {
  var x = S.dati.portarePrato, sel = pratoScelti(daRoma ? 'daRoma' : 'inColl', daRoma ? x.prima : x.lista), quanti = plur(sel.length, 'pezzo', 'pezzi'), resto = daRoma ? x.prima.length - sel.length : 0; if (!sel.length) return;
  apriFoglio('<p class="aiuto" style="margin-top:0">' + (daRoma ? 'Una copia passa da Roma alla collezione:' : 'Sono a Prato, in collezione:') + '</p><div class="card" style="margin:8px 0 0">' + sel.map(function (y) {
    return '<div class="art">' + esc(y.nome) + (y.cosa === 'carta' ? ' (carta)' : '') + '&nbsp;<span class="det">· ' + esc(y.serie) + (daRoma ? ' · Roma ' + y.roma + ' → ' + (y.roma - 1) : '') + '</span></div>'; }).join('') + '</div><p class="aiuto">' +
    (daRoma ? (resto ? (resto === 1 ? 'L\'altro resta' : 'Gli altri ' + resto + ' restano') + ' a Roma e non te lo chiedo più. ' : '') + 'Poi li trovi qui, da portare a Prato.' : 'I numeri del Listone non cambiano.') + ' Se ti sei sbagliato lo annulli dallo Storico.</p>' +
    '<div style="margin-top:14px">' + scorri('okPrato', daRoma ? 'Sposta ' + quanti : 'Sì, ' + quanti + ' in collezione', 'Scorri: ' + quanti + ' in collezione', 'salvaPrato(' + !!daRoma + ')') + '</div>', daRoma ? 'Sposta in collezione' : 'Messi in collezione');
}
function pratoNessuno(b) { if (armaPosta(b, 'pratoNessuno', 'Tocca di nuovo')) mandaPrato({ daRoma: true, pezzi: [] }); }
function salvaPrato(daRoma) {
  var x = S.dati.portarePrato;
  mandaPrato(daRoma ? { daRoma: true, pezzi: pratoScelti('daRoma', x.prima).map(function (y) { return { scheda: y.scheda, riga: y.row, nome: y.nome, serie: y.serie, roma: y.roma }; }) } :
    { pezzi: pratoScelti('inColl', x.lista).map(function (y) { return { scheda: y.scheda, nome: y.nome, serie: y.serie, cosa: y.cosa }; }) });
}
function mandaPrato(d) {
  apiScrivi('inCollezione', d).then(function (r) {
    S[d.daRoma ? 'daRoma' : 'inColl'] = {}; if (r.stato) { S.dati.stato = r.stato; S.quando.stato = Date.now(); }
    dimenticaStorico(); dimentica('oggi'); listoneCambiato(); chiudiFoglio(); disegna(); toast(r.messaggio);
  }).catch(function (e) { if (e.inCoda) { S[d.daRoma ? 'daRoma' : 'inColl'] = {}; disegna(); } errore(e); });   // in coda: le spunte tolte, se no si rimandano
}
function vPortare() {
  var l = dato('portare', function () { return api('portare'); });
  var h = testa('Da portare a Roma', '', true);
  if (!l) return h + erroreBox('portare', 'Calcolo la lista…');
  if (!l.length) return h + '<div class="vuoto"><b>Niente da portare</b>A Roma ci sono già le copie che servono.</div>';
  // H4 (dalla 2026-12-23.4): numeri spiegati e caselle da spuntare. "Portati a Roma" (con conferma) aggiunge le copie a ROMA, nello Storico
  S.portati = S.portati || {};
  var tot = l.reduce(function (s, x) { return s + x.porta; }, 0), sel = portatiScelti(l), nSel = sel.reduce(function (s, x) { return s + x.n; }, 0);
  h += '<p class="nota">Un personaggio va portato quando a Roma ne hai meno di 5 (6 per i Signori) e a Prato, oltre alla copia della collezione, ne resta almeno una. ' +
    '<b>Da portare</b> = le copie che servono a Roma, senza toccare quella della collezione.</p>' +
    '<p class="nota conta-mag">' + plur(l.length, 'personaggio', 'personaggi') + ', ' + plur(tot, 'copia', 'copie') + ' da portare. Spunta quelli che porti davvero, poi «Portati a Roma».</p>';
  h += l.map(function (x) {
    var k = x.scheda + '|' + x.row, n = S.portati[k], on = n > 0, max = Math.max(1, x.tot - x.roma);
    return rigaPorta(x, on, 'spuntaPortato(\'' + escJs(k) + '\',' + x.porta + ')', 'Portato', 'a Roma <b>' + x.roma + '</b> di ' + x.cap + (x.signore ? ' (Signore)' : '') + ' · in tutto <b>' + x.tot + '</b>, 1 in collezione',
      (on ? '<span class="passo-mini"><button onclick="passoPortato(\'' + escJs(k) + '\',-1,' + max + ')" aria-label="Una in meno">−</button><b>' + n + '</b><button onclick="passoPortato(\'' + escJs(k) + '\',1,' + max + ')" aria-label="Una in più">+</button></span>'
        : '<span class="da-portare"><b>' + x.porta + '</b>da portare</span>'));
  }).join('');
  if (nSel) h += '<div class="barra-roma"><button class="btn largo" onclick="confermaPortati()">Portati a Roma <small>' + plur(nSel, 'copia', 'copie') + '</small></button></div>';
  return h;
}
// ---------- Da ricomprare (dalla 2026-12-25.10) ----------
/* Dal Listone in memoria, sola lettura: funziona anche senza rete. Una lista sola per serie (dalla 2027-01-03.12): a destra le copie a Roma e la targhetta
 * di quanto serve; i filtri restringono. I pezzi rari (Impostazioni → Pezzi rari) non ci sono: Ruben li ricompra sempre. */
var RIC_PRIO = ['Subito', 'Da ricomprare', 'Solo a poco'];   // con 0, 1 o 2 copie a Roma
var RIC_TIPI = [['serie', 'Serie'], ['ORO/ARGENTO', 'Oro/Argento'], ['MINIgormiti', 'Mini'], ['MAGAZINE & CO', 'Esclusivi'], ['zero', 'Nessuna copia']];
function ricTipo(p) { return !p.tot ? 'zero' : RIC_TIPI.some(function (t) { return t[0] === p.scheda; }) ? p.scheda : 'serie'; }
function ricSerie(p) { return (p.scheda === 'MINIgormiti' ? 'Mini, ' : '') + serieIntera(p.scheda, p.serie); }
function poche(p) { return p.roma != null && p.tot != null && p.roma <= 2; }
function senzaListone() { return S.listoneErr ? '<div class="vuoto"><b>Listone non letto</b><button class="btn2" onclick="listoneLocale(true);disegna()">Riprova</button></div>' : '<div class="caricamento">Leggo il Listone…</div>'; }
/** per serie, nell'ordine del Listone; per: come ordinare dentro la serie */
function inSerie(l, per) {
  var posto = {}, n = 0; l = l.slice().sort(function (a, b) { return a.ordine - b.ordine || a.row - b.row; });
  l.forEach(function (p) { var k = p.scheda + '|' + p.serie; if (!(k in posto)) posto[k] = n++; });
  return l.sort(function (a, b) { return posto[a.scheda + '|' + a.serie] - posto[b.scheda + '|' + b.serie] || (per ? per(a) - per(b) : 0) || a.row - b.row; });
}
/** pezzi in viaggio, per riga del Listone: { 'scheda|riga': ['Vinted'] }. Solo acquisti il cui titolo nomina pezzo e serie (cg_inArrivo_ del Listone); se manca qualcosa la lista esce senza */
function ricInArrivo() {
  if (!CFG.conta || erroreDi('viaggio') || erroreDi('inArrivo')) return {};
  var v = dato('viaggio', function () { return conta('viaggio'); }), out = {};
  var l = ((v && v.arrivo) || []).filter(function (x) { return x.ordine && x.categoria === 'Gormiti' && x.stato !== 'consegnato' && !x.reso && !x.torna; });
  if (!l.length) return out;
  var titoli = l.map(function (x) { return x.titolo; }), chiave = titoli.join('\n');
  if (S.dati.inArrivo && S.dati.inArrivo.chiave !== chiave) dimentica('inArrivo');
  var r = dato('inArrivo', function () { return apiScrivi('inArrivo', { titoli: titoli }).then(function (p) { return { chiave: chiave, pezzi: p }; }); });
  if (r && r.chiave === chiave) r.pezzi.forEach(function (p, i) { if (p) { var k = p.scheda + '|' + p.row; (out[k] = out[k] || []).push(l[i].conto); } });
  return out;
}
function vRicomprare() {
  var L = listoneLocale(), tipo = S.ricTipo || 'tutto', t = testa('Da ricomprare', '', true);
  if (!L) return t + senzaListone();
  var l = inSerie(L.pezzi.filter(function (p) { return poche(p) && !p.raro && (tipo === 'tutto' || ricTipo(p) === tipo); }), function (p) { return p.roma; });
  var h = t + '<div id="corpo"><div class="chips filtri-mag">' + [['tutto', 'Tutto']].concat(RIC_TIPI).map(function (t) { return '<button class="chip' + (t[0] === tipo ? ' on' : '') + '" aria-pressed="' + (t[0] === tipo) + '" onclick="S.ricTipo=\'' + t[0] + '\';disegna();scrollTo(0,0)">' + t[1] + '</button>'; }).join('') + '</div>';
  if (!l.length) return h + '<div class="vuoto"><b>Niente da ricomprare</b>Guarda gli altri filtri.</div></div>';
  h += '<p class="nota conta-mag">' + plur(l.length, 'pezzo', 'pezzi') + ': ' + RIC_PRIO.map(function (x, i) { return '<b>' + l.filter(function (p) { return p.roma === i; }).length + '</b> ' + x.toLowerCase(); }).join(', ') + '. A destra le copie a Roma.</p>';
  S.risMag = l; var serie = null, arr = ricInArrivo();
  l.forEach(function (p, i) {
    var via = arr[p.scheda + '|' + p.row], s = ricSerie(p);
    if (s !== serie) { serie = s; h += sez(esc(s), l.filter(function (x) { return ricSerie(x) === s; }).length); }
    h += '<button class="voce ricomprare" onclick="apriPezzo(' + i + ')">' + miniPezzo(p.scheda, p.nome, { popolo: p.popolo }) + '<span class="corpo"><span class="t1">' + esc(p.nome) + (p.signore ? ' <span class="signore">S</span>' : '') + '</span>' +
      '<span class="t2">' + (p.popolo ? esc(p.popolo) + ' · ' : '') + 'in tutto ' + p.tot + '</span>' + (via ? '<span class="in-arrivo">' + (via.length > 1 ? via.length + ' ' : '') + 'in arrivo · ' + esc(via.filter(function (c, j) { return via.indexOf(c) === j; }).join(', ')) + '</span>' : '') + (p.prato > 0 ? '<span class="a-prato">' + p.prato + ' a Prato</span>' : '') + '</span>' +
      '<span class="da-portare"><b>' + p.roma + '</b><span class="nascosto"> a Roma, </span><span class="targa p' + p.roma + '">' + RIC_PRIO[p.roma] + '</span></span></button>';
  });
  return h + '</div>';
}
// ---------- Pezzi rari (dalla 2027-01-03.12) ----------
/* Impostazioni → Pezzi rari, apposta lontano dal Magazzino: si scelgono una volta. S.rariB = scelte non ancora salvate { chiave: true|false }.
 * Senza ricerca: i pezzi che starebbero in «Da ricomprare» più quelli già rari; con la ricerca tutto il Listone. */
var RARI_RIGHE = 60;
function raroK(p) { return [p.scheda, p.nome, p.serie].join('|'); }
function eRaro(p) { var b = S.rariB || {}, k = raroK(p); return k in b ? b[k] : p.raro; }
function rariCambi(L) { return L.pezzi.filter(function (p) { return eRaro(p) !== p.raro; }); }
function vRari() {
  var L = listoneLocale(), q = S.rariQ || '';
  var h = testa('Pezzi rari', '<div class="cerca">' + ICO.cerca + '<input id="qRari" type="search" autocomplete="off" placeholder="Cerca un pezzo o una serie" aria-label="Cerca un pezzo o una serie" value="' + esc(q) + '" oninput="S.rariQ=this.value;S.rariMax=0;disegna()"></div>', true);
  if (!L) return h + senzaListone();
  var n = L.pezzi.filter(eRaro).length, cambi = rariCambi(L), max = S.rariMax || RARI_RIGHE, serie = null;
  var l = S.rariSolo ? L.pezzi.filter(function (p) { return p.raro || eRaro(p); }) : L.pezzi.filter(function (p) { return poche(p) || p.raro; });
  if (q.trim().length >= 2) { var tr = cercaLocale(q, L); l = S.rariSolo ? tr.filter(function (p) { return p.raro || eRaro(p); }) : tr; }
  l = inSerie(l);
  h += '<div class="chips filtri-mag">' + [['Tutti', false], ['Scelti ' + n, true]].map(function (x) { var on = !!S.rariSolo === x[1]; return '<button class="chip' + (on ? ' on' : '') + '" aria-pressed="' + on + '" onclick="S.rariSolo=' + x[1] + ';S.rariMax=0;disegna()">' + x[0] + '</button>'; }).join('') + '</div>' +
    '<p class="nota">Spunta quelli che ricompri sempre: spariscono da «Da ricomprare».</p>';
  if (!l.length) h += '<div class="vuoto"><b>' + (S.rariSolo ? 'Nessun pezzo raro' : 'Niente nel Listone') + '</b>' + (S.rariSolo ? 'Sceglili da «Tutti».' : 'Prova con meno lettere o con la serie.') + '</div>';
  l.slice(0, max).forEach(function (p) {
    var s = ricSerie(p); if (s !== serie) { serie = s; h += sez(esc(s)); }
    h += rigaPorta(p, eRaro(p), 'raroTocca(\'' + escJs(raroK(p)) + '\')', 'Raro', p.roma == null ? '' : 'a Roma ' + p.roma + (p.tot == null ? '' : ', in tutto ' + p.tot));
  });
  if (l.length > max) h += '<button class="voce" onclick="S.rariMax=' + (max + 200) + ';disegna()"><span class="corpo"><span class="t1">Mostra altri ' + Math.min(200, l.length - max) + '</span><span class="t2">Oppure cerca il nome o la serie</span></span></button>';
  if (cambi.length) h += '<div class="barra-roma"><button class="btn largo" onclick="rariSalva()">Salva <small>' + plur(cambi.length, 'cambio', 'cambi') + ', ' + plur(n, 'raro', 'rari') + ' in tutto</small></button></div>';
  return h;
}
function raroTocca(k) { var p = S.listone.pezzi.filter(function (x) { return raroK(x) === k; })[0]; if (!p) return; S.rariB = S.rariB || {}; S.rariB[k] = !eRaro(p); disegna(); }
function rariSalva() {
  var c = rariCambi(S.listone), chiavi = function (su) { return c.filter(function (p) { return eRaro(p) === su; }).map(raroK); };
  apiScrivi('rari', { id: 'rari', metti: chiavi(true), togli: chiavi(false) }).then(function (r) {
    S.rariB = null; S.listone.pezzi.forEach(function (p) { p.raro = r.rari.indexOf(raroK(p)) >= 0; }); listoneCambiato(); disegna(); toast(r.messaggio);
  }).catch(function (e) { if (e.inCoda) { S.rariB = null; disegna(); } errore(e); });
}
function portatiScelti(l) {
  return (l || []).filter(function (x) { return S.portati[x.scheda + '|' + x.row] > 0; }).map(function (x) { return { x: x, n: S.portati[x.scheda + '|' + x.row] }; });
}
function spuntaPortato(k, porta) { S.portati[k] = S.portati[k] ? 0 : porta; disegna(); }
function passoPortato(k, d, max) { S.portati[k] = Math.max(0, Math.min(max, (S.portati[k] || 0) + d)); disegna(); }
function confermaPortati() {
  var sel = portatiScelti(S.dati.portare);
  if (!sel.length) return;
  var n = sel.reduce(function (s, x) { return s + x.n; }, 0);
  apriFoglio('<p class="aiuto" style="margin-top:0">Aggiungo a ROMA nel Listone:</p><div class="card" style="margin:8px 0 0">' + sel.map(function (s) {
    return '<div class="art"><b>+' + s.n + '</b>&nbsp;' + esc(s.x.nome) + ' <span class="det">· ' + esc(s.x.serie) + ' · Roma ' + s.x.roma + ' → ' + (s.x.roma + s.n) + '</span></div>';
  }).join('') + '</div><p class="aiuto">Va nello Storico come «A Roma»: se ti sei sbagliato, lo annulli da lì con un tocco. Ti arriva anche una notifica di riepilogo.</p>' +
    '<div style="margin-top:14px">' + scorri('okPortati', 'Sì, li ho portati (' + plur(n, 'copia', 'copie') + ')', 'Scorri: ' + plur(n, 'copia portata', 'copie portate'), 'salvaPortati()') + '</div>', 'Portati a Roma');
}
function salvaPortati() {
  var sel = portatiScelti(S.dati.portare);
  apiScrivi('portati', { pezzi: sel.map(function (s) { return { scheda: s.x.scheda, riga: s.x.row, nome: s.x.nome, serie: s.x.serie, n: s.n, roma: s.x.roma }; }) }).then(function (r) {
    S.portati = {}; if (r.stato) { S.dati.stato = r.stato; S.quando.stato = Date.now(); }
    dimentica('portare'); dimenticaStorico(); listoneCambiato(); chiudiFoglio(); disegna(); toast(r.messaggio);
  }).catch(errore);
}

// ======================= ANNUNCI =======================
function vAnnunci() {
  var sotto = S.sotto || 'programmati';
  var pr = dato('programmati', function () { return api('programmati'); });
  var h = testa('Annunci', '<div class="schede"><button class="' + (sotto === 'programmati' ? 'on' : '') + '" onclick="vai(\'annunci\',\'programmati\')">Programmati' + nr(fotoDaCambiare(), true) + '</button>' +
    '<button class="' + (sotto === 'nuovi' ? 'on' : '') + '" onclick="vai(\'annunci\',\'nuovi\')">Nuovi</button>' +
    '<button class="' + (sotto === 'singoli' ? 'on' : '') + '" onclick="vai(\'annunci\',\'singoli\')">Singoli Gormiti</button>' +
    '<button class="' + (sotto === 'collega' ? 'on' : '') + '" onclick="vai(\'annunci\',\'collega\')">Collega</button></div>');
  return h + '<div id="corpo">' + (sotto === 'singoli' ? vSingoli() : sotto === 'collega' ? vCollega() : sotto === 'nuovi' ? vNuoviAnnunci() : vProgrammati(pr)) + '</div>';   // Nuovi: C2 (dalla 2026-12-23.9)
}
// ======================= C3 (dalla 2026-12-24.1): COLLEGA UN ANNUNCIO eBay AL LISTONE =======================
/* Annunci Gormiti attivi che non sono in eBay_Mappa e varianti vendute senza un pezzo: il Listone propone (Collega.gs), qui si controlla,
 * si vede la quantità che andrà su eBay e si conferma con un secondo tocco. */
var CG_TIPI = [['pers', 'Personaggio'], ['carta', 'Carta'], ['pers+carta', 'Personaggio + carta']];
function vCollega() {
  var x = dato('collega', function () { return api('collegaProposte'); });
  var h = '<div class="nota">Annunci Gormiti su eBay non collegati al Listone: quando si vendono nessuno li scala da solo. Tocca, controlla il pezzo e collega.</div>';
  if (S.cgFatto) h += '<div class="card cg-scelto"><div class="tit">' + esc(S.cgFatto.messaggio) + '</div><div class="det">' + esc(S.cgFatto.nome) + '</div>' +
    '<div class="azioni"><button class="btn2" onclick="annullaCollega(this)">Annulla il collegamento</button></div></div>';
  if (!x) return h + erroreBox('collega', 'Leggo gli annunci da eBay (può volerci mezzo minuto)…');
  h += vecchio('collega');
  if (x.illeggibili) h += '<div class="nota">' + plur(x.illeggibili, 'annuncio', 'annunci') + ' con varianti che eBay non mi ha fatto leggere: riprova più tardi.</div>';
  if (!x.righe.length) return h + '<div class="vuoto"><b>Tutto collegato</b>Nessun annuncio Gormiti fuori dal Listone.</div>';
  S.cgRighe = x.righe;
  var gruppo = function (titolo, filtro) {
    var l = x.righe.map(function (o, i) { return { o: o, i: i }; }).filter(function (y) { return filtro(y.o); });
    if (!l.length) return '';
    return '<h2 class="sez">' + titolo + '<span class="dx">' + l.length + '</span></h2>' + l.map(function (y) {
      var o = y.o;
      return '<button class="voce" onclick="apriCollega(' + y.i + ')"><span class="corpo"><span class="t1">' + esc(o.variante || o.titolo) + '</span>' + (o.variante ? '<span class="t2">' + esc(o.titolo) + '</span>' : '') +
        '<span class="t2">' + (o.pezzo ? '→ ' + esc(o.pezzo.nome + ' (' + o.pezzo.serie + ')') + (o.tipo !== 'pers' ? ' · ' + esc(o.tipo) : '') : esc(o.perche)) + '</span></span><span class="chev">' + ICO.chev + '</span></button>';
    }).join('');
  };
  return h + gruppo('Vendute senza un pezzo', function (o) { return o.venduta; }) + gruppo('Riconosciuti', function (o) { return !o.venduta && o.stato === 'SICURO'; }) +
    gruppo('Da guardare', function (o) { return !o.venduta && o.stato !== 'SICURO'; });
}
function apriCollega(i) {
  var o = S.cgRighe && S.cgRighe[i]; if (!o) return;
  S.cg = { o: o, tipo: o.tipo || 'pers', pezzo: null, qta: null, q: '', giro: 0 };
  var tipi = CG_TIPI.some(function (t) { return t[0] === S.cg.tipo; }) ? CG_TIPI : CG_TIPI.concat([[S.cg.tipo, S.cg.tipo]]);
  var h = '<div class="cg-due"><div><div class="card"><div class="det">Annuncio eBay</div><div class="tit">' + esc(o.variante || o.titolo) + '</div>' + (o.variante ? '<div class="det">' + esc(o.titolo) + '</div>' : '') +
    '<div class="det">N. ' + esc(o.item) + (o.qEbay !== null ? ' · su eBay ora ' + o.qEbay : '') + '</div>' + (o.perche ? '<div class="det" style="color:var(--medio)">' + esc(o.perche) + '</div>' : '') +
    (o.venduta ? '<div class="det rosso">Già venduta il ' + esc(quandoGiorno(o.venduta)) + ': quel pezzo va scalato a mano, collegare vale per le prossime vendite.</div>' : '') +
    '<div class="azioni"><a class="btn2" href="https://www.ebay.it/itm/' + encodeURIComponent(o.item) + '" target="_blank" rel="noopener">Guarda su eBay</a></div></div>' +
    '<label class="lab">Cosa vendi</label><div class="chips" id="cgTipi">' + tipi.map(function (t) {
      return '<button class="chip' + (t[0] === S.cg.tipo ? ' on' : '') + '" data-t="' + esc(t[0]) + '" onclick="tipoCollega(this)">' + esc(t[1]) + '</button>'; }).join('') + '</div></div>' +
    '<div><div id="cgScelto"></div><label class="lab" for="cgQ">Cerca un altro pezzo nel Listone</label><input class="campo" id="cgQ" type="search" autocomplete="off" placeholder="es. gheos 1s" oninput="cercaCollega(this.value)">' +
    '<div class="cg-ris" id="cgRis"></div></div></div>';
  apriFoglio(h, 'Collega al Listone');
  listoneLocale(); cercaCollega('');
  if (o.pezzo) scegliCollega(o.pezzo); else disegnaScelto();
}
function cercaCollega(q) {
  var c = S.cg, el = document.getElementById('cgRis'); if (!c || !el) return;
  c.q = q.trim();
  var l = c.o.possibili || [], titolo = 'Possibili';
  if (c.q.length >= 2) {
    if (!S.listone) { el.innerHTML = '<div class="caricamento">Scarico il Listone…</div>'; clearTimeout(c.t); c.t = setTimeout(function () { if (S.cg === c && fogloAperto()) cercaCollega(c.q); }, 700); return; }
    var gn = nomeGruppo(c.q, S.listone); l = cercaLocale(c.q, S.listone); titolo = gn ? gn + ', ' + l.length : 'Risultati';
    l = l.slice(0, gn ? 60 : 15).map(function (p) { return { scheda: p.scheda, row: p.row, nome: p.nome, serie: p.serie }; });
  }
  c.lista = l;
  el.innerHTML = suggeriti('cgQ', c.q) + (l.length ? '<h2 class="sez">' + esc(titolo) + '</h2>' + l.map(function (p, i) {
    return '<button class="voce" onclick="scegliCollega(S.cg.lista[' + i + '])">' + miniPezzo(p.scheda, p.nome) + '<span class="corpo"><span class="t1">' + esc(p.nome) + '</span><span class="t2">' + esc(p.serie) + '</span></span></button>';
  }).join('') : c.q.length >= 2 ? '<p class="nota">Niente nel Listone con queste parole.</p>' : '');
}
function tipoCollega(b) {
  S.cg.tipo = b.getAttribute('data-t');
  Array.prototype.forEach.call(document.querySelectorAll('#cgTipi .chip'), function (x) { x.className = 'chip' + (x === b ? ' on' : ''); });
  if (S.cg.pezzo) scegliCollega(S.cg.pezzo);
}
function argCollega() {
  var c = S.cg, p = c.pezzo;
  return { item: c.o.item, variante: c.o.variante, tipo: c.tipo, scheda: p.scheda, nome: p.nome, sezione: p.sezione, occ: p.occ, row: p.row };
}
/** pezzo scelto: il Listone controlla la riga e dice la quantità che andrà su eBay (non scrive niente) */
function scegliCollega(p) {
  var c = S.cg, giro = ++c.giro;
  c.pezzo = p; c.qta = null; c.errore = ''; c.armato = false; disegnaScelto();
  api('collegaAnteprima', argCollega()).then(function (r) { if (S.cg !== c || c.giro !== giro) return; c.qta = r.qta; disegnaScelto(); },
    function (e) { if (S.cg !== c || c.giro !== giro) return; c.errore = e.message; disegnaScelto(); });
}
function disegnaScelto() {
  var c = S.cg, el = document.getElementById('cgScelto'); if (!c || !el) return;
  var p = c.pezzo;
  if (!p) { el.innerHTML = '<div class="card"><div class="tit">Scegli il pezzo</div><div class="det">Tra i possibili qui sotto o con la ricerca.</div></div>'; return; }
  var q = c.o.qEbay;
  aggiornaVista(el, '<div class="card' + (c.qta !== null ? ' cg-scelto' : '') + '"><div class="riga">' + miniPezzo(p.scheda, p.nome, { carta: c.tipo === 'carta', cls: 'g' }) + '<div style="flex:1;min-width:0"><div class="tit">' + esc(p.nome) + '</div><div class="det">' + esc(p.serie) + '</div>' +
    '<div class="det">' + (c.errore ? '<span class="rosso">' + esc(c.errore) + '</span>' : c.qta === null ? 'Calcolo la quantità…' : 'Su eBay: ' + (q !== null && q !== undefined ? q + ' → ' : '') + '<b>' + c.qta + '</b>' + (c.qta === 0 ? ' (fuori vendita: nel Listone non ce ne sono abbastanza)' : '')) + '</div></div></div>' +
    '<div class="azioni"><button class="btn2 ' + (c.armato ? 'armato' : 'pieno') + '" id="cgOk" onclick="confermaCollega()"' + (c.qta === null ? ' disabled' : '') + '>' + (c.armato ? 'Tocca di nuovo per collegare' : 'Collega') + '</button></div></div>'); riblocca();
}
function confermaCollega() {
  var c = S.cg; if (c.qta === null) return;
  if (!c.armato) { c.armato = true; disegnaScelto(); setTimeout(function () { if (S.cg === c && c.armato && !c.manda) { c.armato = false; disegnaScelto(); } }, 4000); return; }
  if (c.manda) return;
  c.manda = true;
  finche('cgOk', 'Collego…', function () { return apiScrivi('collegaAnnuncio', argCollega()); }).then(function (r) {
    S.cgFatto = { item: r.item, variante: r.variante, messaggio: r.messaggio, nome: (c.o.variante || c.o.titolo) + (c.o.qEbay !== null ? ' · prima su eBay: ' + c.o.qEbay : '') };
    if (S.dati.collega) S.dati.collega.righe = S.dati.collega.righe.filter(function (y) { return !(y.item === r.item && y.variante === r.variante); });
    listoneCambiato(); chiudiFoglio(); disegna(); toast('Collegato');
  }).catch(function (e) { c.manda = false; c.armato = false; disegnaScelto(); errore(e); });
}
function annullaCollega() {
  var f = S.cgFatto;
  apiScrivi('collegaAnnulla', { item: f.item, variante: f.variante }).then(function (r) {
    S.cgFatto = null; dimentica('collega'); listoneCambiato(); disegna(); toast(r.messaggio);
  }).catch(errore);
}
// ======================= C2 (dalla 2026-12-23.9): ANNUNCI DALL'APP =======================
/** porta di Annunci e Planner: link e chiave li dà il Listone (azione "annunci"), l'app li tiene in CFG.ann */
function collegaAnn(forza) {
  if (CFG.ann && CFG.ann.url && !forza) return Promise.resolve(CFG.ann);
  return api('annunci').then(function (x) {
    if (!x || x.errore) throw new Error((x && x.errore) || 'Porta di Annunci non trovata');
    CFG.ann = { url: x.url, k: x.k }; salvaCfg(); return CFG.ann;
  });
}
function annP(azione, d, scrive) { return porta('ann', azione, d, scrive); }
var ANN_STATO = function (o) {
  if (o.genera) return ['ambra', 'Genero i testi…'];
  if (o.crea) return ['ambra', 'Creo su eBay…'];
  if (/^❌|errore/i.test(o.esito)) return ['rosso', 'Da sistemare'];
  if (o.idEbay) return ['verde', o.statoEbay || 'Su eBay'];
  if (o.titoloE) return ['blu', 'Testi pronti'];
  return ['grigio', 'Da generare'];
};
/** prezzo del Master: numero, oppure testo come "€ 15,00" */
function prezzoAnn(v) { if (typeof v === 'number') return v; var t = String(v || '').replace(/[€\s]/g, ''); if (t.indexOf(',') >= 0) t = t.replace(/\./g, '').replace(',', '.'); var x = parseFloat(t); return isNaN(x) ? null : x; }
function annRighe(x) { return (x && x.righe || []).map(function (r) { var o = {}; x.colonne.forEach(function (c, j) { o[c] = r[j]; }); return o; }); }
function vNuoviAnnunci() {
  var x = dato('annMaster', function () { return annP('master'); });
  var h = '<div class="nota">Scrivi gli appunti e il prezzo: Annunci e Planner genera i testi (come la spunta «Genera» del Master), poi li controlli e crei l\'annuncio programmato su eBay.</div>' +
    '<div class="azioni" style="padding:0 16px 8px"><button class="btn largo" onclick="formNuovoAnnuncio()">' + ICO.piu + 'Nuovo annuncio</button></div>';
  if (!x) return h + erroreBox('annMaster', 'Leggo il Master di Annunci e Planner…');
  var l = annRighe(x);
  S.annRighe = l; S.annOpz = x.opzioni;
  h += vecchio('annMaster') + '<h2 class="sez">In lavorazione' + (l.length ? '<span class="dx">' + l.length + '</span>' : '') + '</h2>';
  if (!l.length) return h + '<div class="vuoto"><b>Nessun annuncio in lavorazione</b>Quelli nuovi compaiono qui fino a «Sposta in Pubblicati».</div>';
  if (!erroreDi('annMaster') && l.some(function (o) { return o.genera || o.crea; })) setTimeout(seguiAnnunci, 15000);
  if (suPC()) {
    return h + '<div class="tab-wrap"><table class="reg-tab ann-tab"><thead><tr><th>SKU</th><th>Titolo</th><th class="n">Prezzo</th><th>Stato</th><th>Esito</th></tr></thead><tbody>' +
      l.map(function (o, i) {
        var st = ANN_STATO(o);
        return '<tr onclick="apriAnnuncio(' + i + ')" tabindex="0" onkeydown="if(event.key===\'Enter\')apriAnnuncio(' + i + ')"><td class="nw">' + esc(o.sku) + '</td><td>' + esc(o.titoloE || o.titoloV) +
          '</td><td class="n">' + (o.prezzo !== '' ? euro(prezzoAnn(o.prezzo)) : '') + '</td><td class="nw"><span class="pastiglia ' + st[0] + '">' + esc(st[1]) + '</span></td><td class="nt">' + esc(o.esito) + '</td></tr>';
      }).join('') + '</tbody></table></div>';
  }
  return h + l.map(function (o, i) {
    var st = ANN_STATO(o);
    return '<button class="voce" onclick="apriAnnuncio(' + i + ')"><span class="corpo"><span class="t1">' + esc(o.titoloE || o.titoloV) + '</span>' +
      '<span class="t2">' + esc(o.sku) + (o.prezzo !== '' ? ' · ' + euro(prezzoAnn(o.prezzo)) : '') + ' · <span class="pastiglia ' + st[0] + '">' + esc(st[1]) + '</span></span>' +
      (o.esito ? '<span class="t2' + (st[0] === 'rosso' ? ' rosso' : '') + '">' + esc(o.esito) + '</span>' : '') + '</span></button>';
  }).join('');
}
/** finché una riga sta generando o creando, il Master si rilegge ogni 15 secondi (al massimo per 8 minuti) */
function seguiAnnunci() {
  S.annSegui = S.annSegui || Date.now();
  if (Date.now() - S.annSegui > 8 * 60000) { S.annSegui = 0; return; }
  if (S.vista !== 'annunci' || S.sotto !== 'nuovi') return;
  dimentica('annMaster'); disegna();
}
function opzioni(lista, scelto, vuoto) {
  return (vuoto ? '<option value="">' + esc(vuoto) + '</option>' : '') + (lista || []).map(function (x) { return '<option' + (x === scelto ? ' selected' : '') + '>' + esc(x) + '</option>'; }).join('');
}
function formNuovoAnnuncio() {
  S.naId = nuovoId();   // stesso modulo = stesso annuncio, anche se lo mandi due volte
  var op = S.annOpz || { categorie: [], condizioni: ['Usato', 'Nuovo', 'Nuovo altro'], spedizioni: [] };
  apriFoglio('<p class="aiuto">Come gli appunti nella colonna del titolo Vinted del Master: cosa è, serie, condizioni, cosa c\'è (es. «gormiti gheos prima serie con carta, ottime condizioni»).</p>' +
    '<label class="lab" for="naAppunti">Appunti</label><textarea class="campo" id="naAppunti" rows="4" placeholder="es. Ben 10 Quattrobraccia Bandai 2006 loose"></textarea>' +
    '<label class="lab" for="naPrezzo">Prezzo (€)</label><input class="campo" id="naPrezzo" inputmode="decimal" placeholder="es. 15">' +
    '<details class="piu-campi"><summary>Categoria, condizione, spedizione (di solito le sceglie Genera)</summary>' +
    '<label class="lab" for="naCat">Categoria</label><select class="campo" id="naCat">' + opzioni(op.categorie, '', 'La riconosce da sola') + '</select>' +
    '<label class="lab" for="naCond">Condizione</label><select class="campo" id="naCond">' + opzioni(op.condizioni, '', 'La sceglie da sola') + '</select>' +
    '<label class="lab" for="naSped">Spedizione</label><select class="campo" id="naSped">' + opzioni(op.spedizioni, '', 'La sceglie da sola') + '</select></details>' +
    '<label class="riga-spunta"><input type="checkbox" id="naGenera" checked> Genera subito i testi (fino a 1–2 minuti)</label>' +
    '<div class="azioni"><button class="btn largo" id="naSalva" onclick="salvaNuovoAnnuncio()">Scrivi nel Master</button></div>', 'Nuovo annuncio');
  setTimeout(function () { var t = document.getElementById('naAppunti'); if (t) t.focus(); }, 50);
}
function salvaNuovoAnnuncio() {
  var v = function (id) { var e = document.getElementById(id); return e ? e.value.trim() : ''; };
  var d = { appunti: v('naAppunti'), prezzo: v('naPrezzo'), categoria: v('naCat'), condizione: v('naCond'), spedizione: v('naSped'), genera: document.getElementById('naGenera').checked, idOp: S.naId };
  if (d.appunti.length < 3) return sbagliato('naAppunti', 'Scrivi gli appunti', function (el) { return el.value.trim().length >= 3; });
  if (!/^\d+([.,]\d{1,2})?$/.test(d.prezzo)) return sbagliato('naPrezzo', 'Scrivi il prezzo, es. 15 o 12,50', function (el) { return /^\d+([.,]\d{1,2})?$/.test(el.value.trim()); });
  finche('naSalva', d.genera ? 'Genero i testi…' : 'Scrivo…', function () { return annP('nuovo', d, true); }).then(function (o) {
    dimentica('annMaster'); S.annAperta = o;
    toast(o.sku + (o.giaScritta ? ': era già nel Master, non l\'ho scritto due volte' : d.genera ? (o.titoloE ? ': testi pronti' : ': genero i testi, ti avviso quando sono pronti') : ': scritto nel Master'));
    disegnaAnnuncio(o);
  }).catch(errore);
}
function apriAnnuncio(i) {
  var o = S.annRighe && S.annRighe[i]; if (!o) return;
  S.annAperta = o;
  apriFoglio('<div class="caricamento">Leggo i testi di ' + esc(o.sku) + '…</div>', o.sku);
  annP('riga', { r: o.r, sku: o.sku }).then(disegnaAnnuncio).catch(function (e) { if (annQui(o)) chiudiFoglio(); errore(e); });
}
/** la finestra aperta è quella di questo annuncio (o quella che lo sta creando)? Le risposte arrivano anche dopo minuti */
function annQui(o) { return fogloAperto() && (S.foglio === 'Nuovo annuncio' || String(S.foglio).split(' · ')[0] === o.sku); }
function disegnaAnnuncio(o) {
  if (fogloAperto() && !annQui(o)) return;   // nel frattempo è stata aperta un'altra finestra: non si copre
  S.annAperta = o;
  var op = S.annOpz || { categorie: [], condizioni: [], spedizioni: [] }, st = ANN_STATO(o), suEbay = !!o.idEbay, lavora = o.genera || o.crea;
  var dis = suEbay ? ' disabled' : '';
  var h = '<div class="card"><div class="riga" style="align-items:center"><span class="pastiglia ' + st[0] + '">' + esc(st[1]) + '</span><span class="det" style="margin-left:8px">' + esc(o.sku) +
    (o.partenza ? ' · parte ' + esc(o.partenza) : '') + '</span></div>' + (o.esito ? '<div class="det" style="margin-top:6px">' + esc(o.esito) + '</div>' : '') +
    (o.appunti ? '<div class="det" style="margin-top:6px"><b>Appunti</b>: ' + esc(o.appunti) + '</div>' : '') + '</div>';
  if (lavora) h += '<div class="caricamento">' + (o.genera ? 'Gemini sta scrivendo i testi' : 'Sto creando l\'annuncio su eBay') + ': rileggo da solo tra pochi secondi…</div>';
  h += '<h2 class="sez">Vinted, Subito, Wallapop</h2>' +
    '<label class="lab" for="aTitV">Titolo</label><input class="campo" id="aTitV" value="' + esc(o.titoloV) + '">' +
    '<label class="lab" for="aDescV">Descrizione</label><textarea class="campo" id="aDescV" rows="8">' + esc(o.descV || '') + '</textarea>' +
    (o.descV ? '<div class="azioni"><button class="btn2" onclick="copiaVinted()">Copia testo Vinted</button></div>' : '');
  h += '<h2 class="sez">eBay</h2>' +
    '<label class="lab" for="aTitE">Titolo <span id="aTitEn" class="det">' + String(o.titoloE || '').length + '/80</span></label><input class="campo" id="aTitE" maxlength="80" value="' + esc(o.titoloE) + '"' + dis +
    ' oninput="document.getElementById(\'aTitEn\').textContent=this.value.length+\'/80\'">' +
    '<div class="campi-2"><div><label class="lab" for="aPrezzo">Prezzo (€)</label><input class="campo" id="aPrezzo" inputmode="decimal" value="' + esc(o.prezzo === '' ? '' : String(o.prezzo).replace('.', ',')) + '"' + dis + '></div>' +
    '<div><label class="lab" for="aSped">Spedizione</label><select class="campo" id="aSped">' + opzioni(op.spedizioni, o.spedizione, 'Da scegliere') + '</select></div></div>' +
    '<div class="campi-2"><div><label class="lab" for="aCat">Categoria</label><select class="campo" id="aCat">' + opzioni(op.categorie.indexOf(o.categoria) < 0 && o.categoria ? op.categorie.concat([o.categoria]) : op.categorie, o.categoria, 'Da riconoscere') + '</select></div>' +
    '<div><label class="lab" for="aCond">Condizione</label><select class="campo" id="aCond">' + opzioni(op.condizioni, o.condizione, 'Da scegliere') + '</select></div></div>';
  if (o.descE) h += '<label class="lab">Descrizione (anteprima)</label><iframe class="anteprima-ebay" sandbox="" srcdoc="' + esc(String(o.descE).replace(/<script[\s\S]*?<\/script>/gi, '').replace(/\son\w+=("[^"]*"|'[^']*')/gi, '')) + '"></iframe>' +
    '<details class="piu-campi"><summary>Modifica l\'HTML della descrizione</summary><textarea class="campo mono" id="aDescE" rows="10"' + dis + '>' + esc(o.descE) + '</textarea></details>';
  h += '<div class="azioni">';
  if (!lavora) {
    h += '<button class="btn2 pieno" onclick="salvaAnnuncio()">Salva</button>';
    if (!suEbay) h += '<button class="btn2" onclick="spuntaAnnuncio(\'genera\')">' + (o.titoloE ? 'Rigenera i testi' : 'Genera i testi') + '</button>';
    if (!suEbay && o.titoloE) h += '<button class="btn2 pieno" onclick="spuntaAnnuncio(\'crea\')">Crea su eBay (programmato)</button>';
    if (suEbay) h += '<a class="btn2" href="https://www.ebay.it/sl/list?mode=ReviseItem&itemId=' + encodeURIComponent(o.idEbay) + '" target="_blank" rel="noopener">Apri su eBay</a>' +
      '<button class="btn2" onclick="spuntaAnnuncio(\'sposta\')">Sposta in Pubblicati</button>';
  }
  h += '</div>' + (suEbay ? '<p class="aiuto">Già su eBay: titolo, descrizione e prezzo si cambiano da eBay. «Sposta in Pubblicati» quando l\'hai caricato anche su Vinted.</p>' :
    o.titoloE ? '<p class="aiuto">«Crea su eBay» lo programma tra 7 giorni con la foto provvisoria, come la spunta del Master: le foto vere le metti poi da eBay.</p>' : '');
  apriFoglio(h, o.sku + ' · ' + (o.titoloE || o.titoloV || 'Annuncio').slice(0, 40));
  if (lavora) setTimeout(function () { if (annQui(o)) annP('riga', { r: o.r, sku: o.sku }).then(function (n) { dimentica('annMaster'); if (annQui(o)) disegnaAnnuncio(n); }).catch(errore); }, 12000);
}
function copiaVinted() {
  var t = document.getElementById('aTitV').value.trim() + '\n\n' + document.getElementById('aDescV').value.trim();
  var ok = function () { toast('Testo Vinted copiato: incollalo nell\'app di Vinted'); };
  if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(t).then(ok, function () { document.getElementById('aDescV').select(); toast('Seleziona e copia a mano', true); });
  else { document.getElementById('aDescV').select(); toast('Seleziona e copia a mano', true); }
}
function salvaAnnuncio() {
  var o = S.annAperta, v = function (id) { var e = document.getElementById(id); return e ? e.value : null; }, campi = {};
  var mappa = { aTitV: ['titoloV', o.titoloV], aDescV: ['descV', o.descV || ''], aTitE: ['titoloE', o.titoloE], aDescE: ['descE', o.descE || ''], aCat: ['categoria', o.categoria],
    aCond: ['condizione', o.condizione], aSped: ['spedizione', o.spedizione] };
  Object.keys(mappa).forEach(function (id) { var x = v(id), e = document.getElementById(id); if (x !== null && !(e && e.disabled) && x !== String(mappa[id][1])) campi[mappa[id][0]] = x; });
  var pz = v('aPrezzo');
  if (pz !== null && !document.getElementById('aPrezzo').disabled && pz.trim() !== (o.prezzo === '' ? '' : String(o.prezzo).replace('.', ','))) campi.prezzo = pz.trim();
  if (!Object.keys(campi).length) return toast('Niente da salvare');
  annP('salva', { r: o.r, sku: o.sku, campi: campi }, true).then(function (n) { dimentica('annMaster'); toast('Salvato nel Master'); disegnaAnnuncio(n); }).catch(errore);
}
function spuntaAnnuncio(cosa) {
  var o = S.annAperta;
  if (cosa === 'crea' && S.annConferma !== o.sku) { S.annConferma = o.sku; toast('Tocca di nuovo «Crea su eBay» per confermare: lo programmo tra 7 giorni'); return; }
  S.annConferma = null;
  var testi = { genera: 'Genero i testi (fino a 1–2 minuti)…', crea: 'Creo l\'annuncio su eBay…', sposta: 'Sposto in Pubblicati…' };
  toast(testi[cosa]);
  disegnaAnnuncio(Object.assign({}, o, cosa === 'genera' ? { genera: true } : cosa === 'crea' ? { crea: true } : {}));
  annP(cosa, { r: o.r, sku: o.sku }, true).then(function (n) {
    dimentica('annMaster'); dimentica('programmati');
    if (n && n.spostato) { if (annQui(o)) chiudiFoglio(); toast(o.sku + ' spostato in Pubblicati'); disegna(); return; }
    toast(n.esito ? n.esito.slice(0, 140) : 'Fatto'); disegnaAnnuncio(n);
  }).catch(function (e) { errore(e); disegnaAnnuncio(o); });
}
function vProgrammati(pr) {
  if (!pr) return erroreBox('programmati', 'Leggo Annunci e Planner…');
  if (pr.errore) return '<div class="errore-box">' + esc(pr.errore) + '</div>';
  var h = vecchio('programmati');
  if (pr.minuti > 130) h += '<div class="nota">Lista scritta da Annunci e Planner ' + Math.round(pr.minuti / 60) + ' ore fa: il controllo orario è fermo?</div>';
  if (!pr.lista.length) return h + '<div class="vuoto"><b>Nessun annuncio programmato</b>Quelli creati con la spunta "Crea su eBay" compaiono qui fino all\'uscita.</div>';
  var l = pr.lista.slice().sort(function (a, b) { return (b.provvisoria - a.provvisoria) || (new Date(a.inizio) - new Date(b.inizio)); });
  var nF = fotoDaCambiare();
  return h + l.map(function (x, i) {
    var tit = i === 0 && nF ? sez('Foto da cambiare', nF, true) : i === nF ? sez('Pronti a uscire', l.length - nF) : '';
    var esce = quandoGiorno(x.inizio) + ' alle ' + parti(new Date(x.inizio)).ora, rev = linkProgrammato(x.id);
    if (x.provvisoria) {
      return tit + '<div class="card" data-suolo="290-340" data-ann="' + esc(x.id) + '"><div class="riga"><span class="mini g foto-da-fare"><span>FOTO<br>DA FARE</span></span><div style="flex:1;min-width:0">' +
        '<div class="tit">' + esc(x.titolo) + '</div><div class="det">' + (x.prezzo ? euro(x.prezzo) + ', ' : '') + 'esce ' + esc(esce) + (x.rinviata ? ' (rinviato)' : '') + '</div>' +
        '<div class="det" style="color:var(--medio)">Ha ancora la foto provvisoria. Se resta così, tre ore prima lo rinvio di 3 giorni.</div></div></div>' +
        '<div class="azioni"><a class="btn2 pieno" href="' + rev + '" target="_blank" rel="noopener">Cambia foto</a><a class="btn2" href="https://www.ebay.it/sh/lst/scheduled" target="_blank" rel="noopener">Apri su eBay</a></div></div>';
    }
    return tit + '<a class="voce" data-suolo="290-340" href="' + rev + '" target="_blank" rel="noopener">' + miniPezzo('', x.titolo, { foto: x.foto }) + '<span class="corpo"><span class="t1">' + esc(x.titolo) + '</span>' +
      '<span class="t2">' + esc(esce.charAt(0).toUpperCase() + esce.slice(1)) + (x.prezzo ? ', ' + euro(x.prezzo) : '') + ', foto a posto</span></span></a>';
  }).join('');
}
function vSingoli() {
  var s = dato('singoli', function () { return api('singoli'); });
  if (!s) return erroreBox('singoli', 'Conto i singoli…');
  var pc = s.totale ? Math.round(s.online / s.totale * 100) : 0;
  var h = '<div class="card"><div style="display:flex;align-items:baseline;gap:8px"><span style="flex:1;font-weight:600">Singoli Gormiti online</span><span class="grande-num">' + s.online + '</span><span class="det">su ' + s.totale + '</span></div>' +
    '<div class="barra-prog"><div style="width:' + pc + '%"></div></div>' +
    (s.prossimo ? '<div class="det" style="margin-top:10px">Il ' + esc(s.prossimo.nome) + ' va caricato ' + quandoGiorno(s.prossimo.data + 'T12:00:00') + ' (' + esc(s.prossimo.nota || '') + ').</div>' : '') + '</div>';
  if (s.blocchi && s.blocchi.length) h += '<h2 class="sez">Blocchi da caricare</h2>' + s.blocchi.map(function (b) {
    var d = b.data.split('-');
    return '<div class="data-riga"><span>' + esc(b.nome.charAt(0).toUpperCase() + b.nome.slice(1)) + '<br><span class="det">' + esc(b.nota || '') + '</span></span><span class="g">' + d[2] + '/' + d[1] + '</span></div>';
  }).join('');
  return h;
}

// ======================= NUMERI =======================
// ---------- Soldi in attesa (versione D, dalla 2026-12-24.22) ----------
/* Vendite lette dalle email e non ancora accreditate. Vinted e Subito passano a ricevuti da sole con l'email, Wallapop con «Ricevuti». Il Registro non cambia. */
function voceAttesa() {
  var a = S.dati.contaOggi && S.dati.contaOggi.attesa;
  return '<a class="voce" href="#numeri/attesa"><span class="corpo"><span class="t1">Soldi in attesa' + (a && a.n ? ': ' + euro(a.totale) : '') + '</span><span class="t2">' + (a ? a.n ? plur(a.n, 'vendita', 'vendite') + ' ancora da incassare su Vinted, Wallapop e Subito' : 'Niente da incassare al momento' : 'Vendite Vinted, Wallapop e Subito ancora da incassare') + '</span></span><span class="chev">' + ICO.chev + '</span></a>';
}
function cartaSoldi(x) {
  var id = '\'' + escJs(x.id) + '\'', det = [], bt = function (t, annulla) { return '<div class="azioni"><button class="btn2' + (x.conto === 'Wallapop' && !annulla ? ' pieno' : '') + '" onclick="soldiRicevuti(' + id + ',this,' + !!annulla + ')">' + t + '</button></div>'; };
  if (x.ricevuto) det.push(x.aMano ? 'Segnati ricevuti ' + quandoGiorno(x.ricevuto) : 'Accreditati ' + quandoGiorno(x.ricevuto));
  else {
    if (x.problema) det.push('C\'è un problema aperto: potrebbero non arrivare');
    if (x.forse) det.push('Forse è una vendita ripetuta: rispondi in Dalle email');
    det.push(x.partito ? 'Spedito ' + quandoGiorno(x.partito) : 'Non ancora spedito');
    if (x.tardi) det.push('In attesa da ' + x.giorni + ' giorni: controlla su ' + x.conto.replace(/ 2$/, ''));
  }
  return '<div class="card soldi" data-soldi="' + esc(x.id) + '">' + conFotoVendita(x, '<div class="quando' + (!x.ricevuto && (x.tardi || x.problema) ? ' ambra' : '') + '">' + euro(x.importo) + '</div>' + lotto(x).html + '<div class="det">' + (x.ricevuto ? esc(x.conto) + ', venduto' : 'Venduto') + ' il ' + giornoPosta(x.data) + '</div>' +
    det.map(function (t) { return '<div class="det">' + esc(t) + '</div>'; }).join('')) + (x.ricevuto ? x.aMano ? bt('Non ancora ricevuti', true) : '' : bt('Ricevuti')) + '</div>';
}
function vAttesa() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b><a href="#impostazioni">Collegala da Impostazioni</a></div>';
  var x = dato('soldi', function () { return conta('soldi'); });
  if (!x) return erroreBox('soldi', 'Leggo le vendite…');
  var h = '<div class="riep"><div class="incassi"><div><div class="grande">' + euro(x.totale) + '</div><div class="di">' + (x.n ? 'in attesa da ' + plur(x.n, 'vendita', 'vendite') : 'niente da incassare') + '</div></div></div></div>' + vecchio('soldi') +
    '<div class="nota">Vendite dalle email, dal 24/12/2026; eBay non è compreso. Con l\'email dell\'accredito Vinted e Subito si aggiornano da sole. Wallapop non la manda: tocca «Ricevuti».</div>';
  h += x.conti.map(function (c) { return '<h2 class="sez">' + esc(c.conto) + ': ' + euro(c.totale) + '</h2>' + c.lista.map(cartaSoldi).join(''); }).join('');
  return h + (x.ricevuti.length ? '<h2 class="sez">Ricevuti negli ultimi 30 giorni</h2>' + x.ricevuti.map(cartaSoldi).join('') : '');
}
function soldiRicevuti(id, b, annulla) {
  contaScrivi('soldiRicevuti', { id: id, annulla: !!annulla }).then(function () { dimentica('soldi'); dimentica('contaOggi'); disegna(); toast(annulla ? 'Rimessi in attesa' : 'Segnati ricevuti', false, annulla ? null : function () { soldiRicevuti(id, null, true); }); }).catch(errore);
}

/** quattro schede (dalla 2027-01-03.12): prima Registro, Soldi in attesa e Analisi erano voci sotto i numeri del mese */
function vNumeri() {
  var sotto = S.sotto || 'riepilogo', a = S.dati.contaOggi && S.dati.contaOggi.attesa;
  return '<header class="testa"><div class="riga-su"><h1>Numeri</h1>' + (sotto === 'conti' && CFG.conta ? '<button class="btn2" style="margin-left:auto" onclick="apriNuovaRiga()">Nuova riga</button>' : '') + '</div><div class="schede">' +
    [['riepilogo', 'Riepilogo'], ['conti', 'Registro'], ['attesa', 'In attesa', a && a.n], ['analisi', 'Analisi']].map(function (s) { return '<button class="' + (s[0] === sotto ? 'on' : '') + '" onclick="vai(\'numeri\',\'' + (s[0] === 'riepilogo' ? '' : s[0]) + '\')">' + s[1] + nr(s[2]) + '</button>'; }).join('') +
    '</div></header><div id="corpo">' + ({ conti: vConti, attesa: vAttesa, analisi: vAnalisi }[sotto] || vRiepilogo)() + '</div>';
}
function vRiepilogo() {
  if (!CFG.conta) return '<div class="vuoto"><b>Contabilità non collegata</b><a href="#impostazioni">Collegala da Impostazioni</a></div>';
  var m = dato('numeri', function () { return conta('numeri'); });
  if (!m) return erroreBox('numeri', 'Leggo il Registro…');
  if (!S.num) S.num = { a: m.annoOggi, m: m.meseOggi };
  var a = S.num.a, me = S.num.m, per = m.periodi[a + '-' + me];
  if (!per) { S.num = { a: m.annoOggi, m: m.meseOggi }; a = S.num.a; me = S.num.m; per = m.periodi[a + '-' + me]; }
  // dalla 2026-12-23.3 gli stessi numeri del Registro (riga dei subtotali col mese filtrato): NETTO = INCASSI − COSTI − SPESE di tutte le righe,
  // acquisti compresi. Prima qui c'era «vendite − commissioni», che non toglieva gli acquisti e gonfiava il netto.
  var s = per.s, nettoV = s.prof || 0, incTot = (s.vend || 0) + (s.rimb || 0), nomeP = me ? m.mesiNomi[me - 1] : 'Tutto il ' + a;
  var h = '<div class="riep">' +
    '<div class="periodo"><button onclick="spostaNum(-1)" aria-label="Prima">' + ICO.sx + '</button><span class="lab">' + esc(nomeP.charAt(0).toUpperCase() + nomeP.slice(1)) + (me ? ' ' + a : '') + '</span>' +
    '<button onclick="spostaNum(1)" aria-label="Dopo">' + ICO.dx + '</button></div>' +
    '<div class="incassi"><div><div class="grande" data-cifre="netto">' + euroTondo(nettoV) + '</div><div class="di">di netto</div></div>' +
    '<div class="lato">' + euroTondo(incTot) + ' incassati<br>' + euroTondo(s.acq || 0) + ' di acquisti<br>' + euroTondo(s.spese || 0) + ' di spese<br>' + plur(s.nVend || 0, 'vendita', 'vendite') + '</div></div>' +
    '<div class="sotto">' + (a === m.annoOggi && (me === m.meseOggi || !me) && m.ultimaOp ? 'Registro fino al ' + esc(m.ultimaOp.slice(0, 5)) + '. ' : '') + (s.rimb ? 'Negli incassati anche ' + euro(s.rimb) + ' di rimborsi ricevuti.' : '') + '</div></div>';
  h += voceAttesa();
  var mesi = m.mesi[a] || [], val = mesi.map(function (x) { return x.prof || 0; }), max = Math.max.apply(null, val.map(Math.abs).concat([1]));
  var best = val.indexOf(Math.max.apply(null, val));
  h += '<h2 class="sez">Netto mese per mese</h2>' + (best >= 0 && val[best] > 0 ? '<div class="nota" style="padding-top:0">Il mese migliore del ' + a + ': ' + esc(String(m.mesiNomi[best]).toLowerCase()) + ', ' + euroTondo(val[best]) + '</div>' : '') +
    '<div class="mesi-bar">' + mesi.map(function (x, i) {
      return '<div class="' + (i + 1 === me ? 'on' : '') + (x.futuro ? ' futuro' : '') + '" onclick="meseNum(' + a + ',' + (i + 1) + ')"><span data-suolo="centro" class="' + (val[i] < 0 ? 'neg' : '') + '" style="height:' + Math.round(Math.abs(val[i]) / max * 100) + '%"></span></div>';
    }).join('') + '</div><div class="mesi-lab">' + (m.mesiBrevi || []).map(function (x, i) { return '<span' + (i + 1 === me ? ' style="color:var(--oro);font-weight:600"' : '') + '>' + esc(String(x).charAt(0)) + '</span>'; }).join('') + '</div>';
  var mks = per.mks.filter(function (x) { return x.s.vend; }), mmax = Math.max.apply(null, mks.map(function (x) { return x.s.vend - (x.s.feeV || 0); }).concat([1]));
  if (mks.length) h += '<h2 class="sez">Dove hai venduto' + (me ? (/^a/i.test(m.mesiNomi[me - 1]) ? ' ad ' : ' a ') + esc(String(m.mesiNomi[me - 1]).toLowerCase()) : ' nel ' + a) + '</h2><p class="nota" style="padding-top:0">Incassi meno commissioni</p>' + mks.map(function (x) {
    var v = x.s.vend - (x.s.feeV || 0);
    return '<div class="mk">' + (sitoQ(x.nome, '', true) || '<span></span>') + '<span class="nome">' + esc(x.nome) + '</span><span class="b"><span style="width:' + Math.max(2, Math.round(v / mmax * 100)) + '%"></span></span><span class="v">' + euroTondo(v) + '</span></div>';
  }).join('');
  var cats = per.cats.filter(function (x) { return x.s.vend; });
  if (cats.length) h += '<p class="nota">Netto per categoria (vendite − acquisti − spese): ' + cats.map(function (x) { return esc(x.nome) + ' ' + euroTondo(x.s.prof || 0); }).join(', ') + '.</p>';
  if (!per.n) h += '<div class="vuoto">Nessuna riga nel Registro per questo periodo.</div>';
  if (m.nAnomalie) h += '<p class="nota">' + plur(m.nAnomalie, 'riga del Registro da controllare', 'righe del Registro da controllare') + ' (dal computer, pagina Analitiche; correggile da Registro).</p>';
  return h + vecchio('numeri');
}
function spostaNum(d) {
  var m = S.dati.numeri, a = S.num.a, me = S.num.m + d;
  if (me < 0) { a--; me = 12; } if (me > 12) { a++; me = 0; }
  if (!m.periodi[a + '-' + me]) { if (m.periodi[a + '-0'] && me > 0) me = 0; else return; }
  meseNum(a, me);
}
/** cambia il periodo di Numeri: il nome entra dal verso giusto e il telefono fa un colpetto */
function meseNum(a, me) {
  var p = S.num, m = S.dati.numeri; if (!m.periodi[a + '-' + me] || p.a === a && p.m === me) return;
  vibra(VIBRA.passo); S.num = { a: a, m: me }; disegna();
  entra(document.querySelector('.periodo .lab'), a * 13 + me > p.a * 13 + p.m ? 1 : -1, 200); glory('mese');
}
/** il dito sul grafico sceglie il mese; se invece va su o giù la pagina scorre (touch-action: pan-y). Il tocco semplice è l'onclick della barra */
(function () {
  var g = null, x0;
  document.addEventListener('pointerdown', function (e) { g = e.isPrimary && e.button === 0 && e.target.closest && e.target.closest('.mesi-bar, .mesi-lab'); x0 = e.clientX; });
  document.addEventListener('pointermove', function (e) {
    if (!g || !e.isPrimary) return;
    if (!g.isConnected) { g = null; return; }
    if (x0 !== null && Math.abs(e.clientX - x0) < 6) return;
    if (x0 !== null) { x0 = null; try { g.setPointerCapture(e.pointerId); } catch (x) {} }
    var l = g.children, i = 0; while (i < l.length - 1 && e.clientX > l[i].getBoundingClientRect().right + 3) i++;   // 3: metà dello spazio tra due barre
    meseNum(S.num.a, i + 1);
  });
  ['pointerup', 'pointercancel'].forEach(function (t) { document.addEventListener(t, function (e) { if (e.isPrimary) g = null; }); });
})();

// ======================= B4 (dalla 2026-12-24.3): ANALISI =======================
/* Numeri → Analisi: anno su anno e marketplace (dal Registro), valore del magazzino (Listone × stima), più venduti e pezzi fermi
 * (copie vendute dal registro Vendite eBay e dai movimenti). Solo lettura. */
var FERMI_MESI = [3, 6, 12];
function tabella(teste, righe) {
  return '<div class="tab-wrap"><table class="reg-tab fissa"><thead><tr>' + teste.map(function (t, i) { return '<th' + (i ? ' class="n"' : '') + '>' + esc(t) + '</th>'; }).join('') + '</tr></thead><tbody>' + righe.map(function (r) {
    return '<tr' + (r.cls ? ' class="' + r.cls + '"' : '') + '>' + r.c.map(function (x, i) { return '<td' + (i ? ' class="n"' : '') + '>' + x + '</td>'; }).join('') + '</tr>';
  }).join('') + '</tbody></table></div>';
}
function valoreMagazzino(L) {
  var per = {}, ord = [], tot = { copie: 0, pers: 0, carte: 0, valCarte: 0, senza: 0 };
  L.pezzi.forEach(function (p) {
    var s = per[p.scheda]; if (!s) { s = per[p.scheda] = { nome: p.scheda, copie: 0, pers: 0, carte: 0, valCarte: 0, senza: 0 }; ord.push(s); }
    var t = p.tot || 0, c = p.carta || 0;
    [s, tot].forEach(function (x) {
      x.copie += t; x.pers += t * (p.prezzo.pers || 0); x.carte += c; x.valCarte += c * (p.prezzo.carta || 0);
      if (!p.prezzo.pers) x.senza += t; if (!p.prezzo.carta) x.senza += c;
    });
  });
  return { serie: ord.filter(function (s) { return s.copie || s.carte; }), tot: tot };
}
function vAnalisi() {
  var h = '', m = CFG.conta ? dato('numeri', function () { return conta('numeri'); }) : null, L = listoneLocale(), v = dato('vendutiPezzi', function () { return api('vendutiPezzi'); });
  var e0 = function (n) { return euro(Math.round(n), 0); };
  if (m) {
    var anni = m.anni.filter(function (a) { return m.totali[a] && (m.totali[a].vend || m.totali[a].acq); }).slice(-3), cel = function (s) { return s && !s.futuro ? e0(s.prof || 0) : '–'; };
    h += '<h2 class="sez">Netto, anno su anno</h2>' + (anni.length < 2 ? '<p class="nota">C\'è un anno solo nel Registro: il confronto parte da gennaio.</p>' : '');
    h += tabella(['Mese'].concat(anni), m.mesiNomi.map(function (n, i) { return { c: [esc(n)].concat(anni.map(function (a) { return cel(m.mesi[a][i]); })) }; })
      .concat([{ cls: 'tot', c: ['Totale'].concat(anni.map(function (a) { return e0(m.totali[a].prof || 0); })) }]));
    // a gennaio l'anno nuovo è ancora vuoto: si mostra l'ultimo con delle vendite (dalla 2026-12-24.7)
    var a = m.anni.filter(function (x) { return m.totali[x] && m.totali[x].vend; }).pop() || m.annoOggi, per = m.periodi[a + '-0'], mks = per ? per.mks.filter(function (x) { return x.s.vend; }) : [];
    if (mks.length) h += '<h2 class="sez">Dove conviene vendere, ' + a + '</h2><p class="nota">Quanto resta degli incassi dopo commissioni e spedizioni. Il costo dei pezzi non c\'è.</p>' +
      tabella(['Marketplace', 'Vendite', 'Incassi', 'Spese', 'Resta', 'Resta %', 'Media vendita'], mks.map(function (x) {
        var r = x.s.vend - (x.s.feeV || 0);
        return { c: [esc(x.nome), x.s.nVend, e0(x.s.vend), e0(x.s.feeV || 0), e0(r), Math.round(r / x.s.vend * 100) + '%', x.s.media == null ? '–' : euro(x.s.media)] };
      }));
  } else if (CFG.conta) h += erroreBox('numeri', 'Leggo il Registro…');
  if (!L) return h + '<div class="caricamento">Leggo il Listone…</div>';
  var val = valoreMagazzino(L), t = val.tot;
  h += '<h2 class="sez">Valore del magazzino<span class="dx">' + e0(t.pers + t.valCarte) + '</span></h2><p class="nota">Copie per la stima scritta nel Listone, comprese quelle della collezione.' + (t.senza ? ' ' + plur(t.senza, 'copia senza stima non è contata', 'copie senza stima non sono contate') + '.' : '') + '</p>' +
    tabella(['Serie', 'Copie', 'Valore', 'Carte', 'Valore carte', 'Totale'], val.serie.map(function (s) { return { c: [esc(s.nome), s.copie, e0(s.pers), s.carte, e0(s.valCarte), e0(s.pers + s.valCarte)] }; })
      .concat([{ cls: 'tot', c: ['Totale', t.copie, e0(t.pers), t.carte, e0(t.valCarte), e0(t.pers + t.valCarte)] }]));
  if (!v) return h + erroreBox('vendutiPezzi', 'Leggo le vendite…');
  var dalT = v.dal ? v.dal.split('-').reverse().join('/') : '', perK = {}, serie = {};
  v.righe.forEach(function (r) { perK[r[0] + '|' + norm(r[1]) + '|' + r[2]] = r; serie[r[0]] = (serie[r[0]] || 0) + r[3]; });
  h += '<h2 class="sez">I più venduti</h2><p class="nota">' + (dalT ? 'Vendite registrate dal ' + dalT + ', eBay e fuori eBay.' : 'Ancora nessuna vendita registrata.') + '</p>';
  if (v.righe.length) h += tabella(['Pezzo', 'Serie', 'Vendute', 'Ultima'], v.righe.slice().sort(function (a, b) { return b[3] - a[3] || (a[4] < b[4] ? 1 : -1); }).slice(0, 20).map(function (r) {
      return { c: ['<span class="cella-pz">' + fotoRiga(r[0], r[1], r[2] === 'carta') + vaiPz(pezzoCerto(r[0], r[1]), true, r[1] + (r[2] === 'carta' ? ' (carta)' : '')) + '</span>', vaiPz(pezzoCerto(r[0], r[1]), false, r[0]), r[3], r[4].split('-').reverse().join('/')] }; })) +
    tabella(['Serie', 'Vendute'], Object.keys(serie).sort(function (a, b) { return serie[b] - serie[a]; }).map(function (s) { return { c: [esc(s), serie[s]] }; }));
  var mesi = S.fermiMesi || 6, lim = new Date(); lim.setMonth(lim.getMonth() - mesi);
  var limIso = lim.getFullYear() + '-' + String(lim.getMonth() + 1).padStart(2, '0') + '-' + String(lim.getDate()).padStart(2, '0');
  var fermi = L.pezzi.filter(function (p) { var r = perK[p.scheda + '|' + norm(p.nome) + '|pers']; return p.vendibili.pers > 0 && (!r || r[4] < limIso); })
    .map(function (p) { var r = perK[p.scheda + '|' + norm(p.nome) + '|pers']; return { p: p, v: p.vendibili.pers * (p.prezzo.pers || 0), u: r ? r[4] : '' }; }).sort(function (a, b) { return b.v - a.v; });
  h += '<h2 class="sez">Pezzi fermi<span class="dx">' + fermi.length + '</span></h2><div class="chips filtri-mag">' + FERMI_MESI.map(function (n) { return '<button class="chip' + (n === mesi ? ' on' : '') + '" onclick="S.fermiMesi=' + n + ';disegna()">' + n + ' mesi</button>'; }).join('') + '</div>' +
    '<p class="nota">Personaggi con copie vendibili e nessuna vendita da ' + mesi + ' mesi, dal valore più alto.' + (v.dal && v.dal > limIso ? ' Attenzione: le vendite sono registrate solo dal ' + dalT + ', quindi qui ci sono anche pezzi venduti prima.' : '') + '</p>' +
    (fermi.length ? tabella(['Pezzo', 'Serie', 'Vendibili', 'Stima', 'Valore', 'Ultima vendita', 'Su eBay'], fermi.slice(0, 50).map(function (x) {
      return { c: ['<span class="cella-pz">' + fotoRiga(x.p.scheda, x.p.nome, false, x.p.popolo) + vaiPz(x.p, true) + '</span>', vaiPz(x.p, false), x.p.vendibili.pers, x.p.prezzo.pers ? euro(x.p.prezzo.pers) : '–', e0(x.v), x.u ? x.u.split('-').reverse().join('/') : '–', x.p.ebay.pers || 'no'] }; })) : '<div class="vuoto"><b>Nessun pezzo fermo</b></div>') +
    (fermi.length > 50 ? '<p class="nota">Ci sono altri ' + (fermi.length - 50) + ' pezzi.</p>' : '');
  return h;
}

// ======================= SISTEMA =======================
/** A6 (dalla 2026-12-24.3): ultimi errori degli script, dalle schede "_Errori" dei tre file */
function erroriBox() {
  var x = dato('errori', function () { return api('errori'); });
  var h = '<h2 class="sez">Ultimi errori</h2>';
  if (!x) return h + erroreBox('errori', 'Leggo gli errori…');
  if (x.nonLetti.length) h += '<p class="nota">Non riesco a leggere: ' + esc(x.nonLetti.join(', ')) + '.</p>';
  if (!x.lista.length) return h + '<p class="nota">Nessun errore registrato.</p>';
  var nuovi = x.lista.filter(function (e) { return e.ultimo > x.visti; }).length;
  h += x.lista.map(function (e) {
    return '<div class="ctrl errore-riga' + (e.ultimo > x.visti ? '' : ' visto') + '"><span class="pallino ' + (e.ultimo > x.visti ? 'avviso' : '') + '"></span><div><div class="n">' + esc(e.progetto) + ' · ' + esc(e.funzione) + (e.volte > 1 ? ' ×' + e.volte : '') + '</div>' +
      '<div class="r">' + esc(e.messaggio) + '</div><div class="r">' + esc(dataErrore(e.ultimo)) + '</div></div></div>';
  }).join('');
  return h + '<div class="azioni" style="padding:4px 16px 8px"><button class="btn2" onclick="copiaErrori()">Copia la lista</button>' + (nuovi ? '<button class="btn2" onclick="erroriVisti(this)">Segna come visti</button>' : '') + '</div>';
}
/** tempi delle chiamate dell'app (dalla 2026-12-24.6) */
/** quanto forte vibra questo telefono: toccando una scelta si sentono il tocco e poi la conferma */
function vibraBox() {
  if (!colDito()) return '';
  return '<h2 class="sez">Vibrazione</h2><p class="nota">Tocca per provarla: prima il tocco, poi la conferma di Google. Vale su questo telefono.</p><div class="seg vib">' + VIBRA.forze.map(function (x, i) {
    return '<button aria-pressed="' + (x === forza()) + '" class="' + (x === forza() ? 'on' : '') + '" onclick="scegliVibra(' + i + ')">' + x[0] + '</button>'; }).join('') + '</div>';
}
function scegliVibra(i) { CFG.vibra = i; salvaCfg(); disegna(); vibra([forza()[1], 400, forza()[2]]); }
function tempiBox() {
  var r = tempiRiassunto(), h = '<h2 class="sez">Tempi dell\'app</h2>';
  if (!r.chiamate.length) return h + '<p class="nota">Ancora nessuna misura.</p>';
  h += '<p class="nota">Quanto rispondono i fogli Google su questo dispositivo, dalla più lenta.' + (r.aperture.length ? ' Ultima apertura: ' + sec(r.aperture[0].ms) + ', per ultima ' + esc(r.aperture[0].lenta) + '.' : '') + '</p>';
  h += tabella(['Chiamata', 'Volte', 'Di solito', 'Massimo'], (S.tuttiTempi ? r.chiamate : r.chiamate.slice(0, 6)).map(function (x) { return { c: [esc(x.nome), x.n, sec(x.meta), sec(x.max)] }; }));
  if (!S.tuttiTempi && r.chiamate.length > 6) h += '<button class="btn-testo" style="margin:4px 8px" onclick="S.tuttiTempi=true;disegna()">Mostra tutte le ' + r.chiamate.length + ' chiamate</button>';
  return h + '<div class="azioni" style="padding:4px 16px 8px"><button class="btn2" onclick="copiaTempi()">Copia i tempi</button></div>';
}
function tempiTesto() {
  var r = tempiRiassunto();
  return ['Tempi app ' + VERSIONE_APP + (suPC() ? ', PC' : ', telefono'), 'Aperture (fino all\'ultima risposta):'].concat(r.aperture.map(function (a) { return dataErrore(new Date(a.t).toISOString()) + ' | ' + sec(a.ms) + ' | ultima ' + a.lenta; }),
    ['Chiamate: volte | ultima | di solito | massimo'], r.chiamate.map(function (x) { return x.nome + ' | ' + x.n + ' | ' + sec(x.ultimo) + ' | ' + sec(x.meta) + ' | ' + sec(x.max); })).join('\n');
}
function copiaTempi() {
  (navigator.clipboard ? navigator.clipboard.writeText(tempiTesto()) : Promise.reject()).then(function () { toast('Tempi copiati: incollali nella chat con Claude'); }, function () { toast('Non riesco a copiare da qui', true); });
}
function dataErrore(iso) { var d = new Date(iso); return isNaN(d) ? iso : d.toLocaleString('it-IT', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' }); }
function copiaErrori() {
  var t = S.dati.errori.lista.map(function (e) { return dataErrore(e.ultimo) + ' | ' + e.progetto + ' | ' + e.funzione + ' | x' + e.volte + ' (dal ' + dataErrore(e.primo) + ') | ' + e.messaggio + (e.dove ? ' | ' + e.dove : ''); }).join('\n');
  (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(function () { toast('Lista copiata: incollala nella chat con Claude'); }, function () { toast('Non riesco a copiare da qui', true); });
}
function erroriVisti() {
  apiScrivi('erroriVisti').then(function (x) { S.dati.errori = x; S.quando.errori = Date.now(); disegna(); toast('Segnati come visti'); }).catch(errore);
}

function vSistema() {
  var x = dato('sistema', function () { return api('sistema'); });
  if (!x) return testa('Sistema', '', true) + erroreBox('sistema', 'Leggo il Cervello…');
  if (x.errore) return testa('Sistema', '', true) + '<div class="errore-box">' + esc(x.errore) + '</div>';
  var fermo = x.minuti > 180;
  var titolo = fermo ? 'Il Cervello non controlla da ' + (x.minuti < 2880 ? Math.round(x.minuti / 60) + ' ore' : Math.round(x.minuti / 1440) + ' giorni') + '.' :
    x.critici ? plur(x.critici, 'problema da sistemare', 'problemi da sistemare') + '.' : 'Nessun problema nelle ' + x.controlli.length + ' verifiche del Cervello.' + (x.avvisi ? (x.avvisi === 1 ? ' C\'è un avviso da guardare.' : ' Ci sono ' + x.avvisi + ' avvisi da guardare.') : '');
  var h = testa('Sistema', '<div class="sotto" style="font-size:15px;color:var(--testo);margin-top:0">' + esc(titolo) + '</div><div class="sotto">Ultimo controllo ' + esc(x.quando) + '</div>', true);
  h += avvisoPorte();   // porta con un deployment vecchio (A7)
  h += '<div class="azioni" style="padding:4px 16px 8px"><button class="btn2" id="ricontrolla"' + (S.riparo ? ' disabled' : '') + ' onclick="ricontrolla(this)">Ricontrolla ora</button></div>';   // C4 (dalla 2026-12-23.10)
  var brutti = x.controlli.filter(function (c) { return c.stato !== 'ok'; }), buoni = x.controlli.filter(function (c) { return c.stato === 'ok'; });
  if (brutti.length) h += sez('Da guardare', problemiSis(x).length, true);
  h += brutti.map(function (c) {
    return '<div class="ctrl"><span class="pallino ' + esc(c.stato) + '"></span><div><div class="n">' + esc(c.nome) + '</div>' +
      (c.righe.length ? c.righe : [c.info]).map(function (r) { return '<div class="r' + (c.stato === 'critico' ? ' err' : '') + '">' + esc(r) + '</div>'; }).join('') +
      (c.azioni && c.azioni.length ? '<div class="azioni ripara">' + c.azioni.map(function (a) { return '<button class="btn2 pieno"' + (S.riparo ? ' disabled' : '') + ' onclick="ripara(\'' + escJs(a.az) + '\', this)">' + esc(a.testo) + '</button>'; }).join('') + '</div>' : '') + '</div></div>';
  }).join('');
  if (buoni.length) h += sez('A posto', buoni.length);
  var mostra = S.tuttiControlli ? buoni : buoni.slice(0, 4);
  h += mostra.map(function (c) { return '<div class="ctrl"><span class="pallino"></span><div><div class="n">' + esc(c.nome) + '</div>' + (c.info ? '<div class="r">' + esc(c.info) + '</div>' : '') + '</div></div>'; }).join('');
  if (!S.tuttiControlli && buoni.length > 4) h += '<button class="btn-testo" style="margin:4px 8px" onclick="S.tuttiControlli=true;disegna()">Mostra tutte le ' + x.controlli.length + ' verifiche</button>';
  var date = (x.prossimi || []).map(function (b) { return { nome: b.nome.charAt(0).toUpperCase() + b.nome.slice(1) + ' da caricare', data: b.data, giorni: b.giorni }; }).concat(x.scadenze || []);
  if (date.length) h += '<h2 class="sez">Date da ricordare</h2>' + date.map(function (s) {
    return '<div class="data-riga"><span>' + esc(s.nome) + '</span><span class="g' + (s.giorni <= 30 ? ' vicina' : '') + '">' + esc(s.data) + '</span></div>';
  }).join('');
  return h + vibraBox() + emailBox() + fotoPacchiBox() + erroriBox() + tempiBox() + vecchio('sistema');
}
/** Lettura delle email (dalla 2026-12-24.21): quello che prima si leggeva nel registro dell'editor */
var PROVE_EMAIL = { vinted: 'Vinted', pacchi: 'Pacchi', subito: 'Subito', wallapop: 'Wallapop' };
function emailBox() {
  if (!CFG.conta) return '';
  var h = '<h2 class="sez">Lettura delle email</h2>', x = dato('postaSistema', function () { return conta('postaSistema'); });
  if (!x) return h + erroreBox('postaSistema', 'Leggo lo stato…');
  var alle = function (t) { return quandoGiorno(t) + ' alle ' + parti(new Date(t)).ora; }, riga = function (t) { return '<div class="nota">' + t + '</div>'; }, ig = x.ignorate;
  h += riga(x.attiva ? 'Ultima lettura ' + (x.ultimo ? alle(x.ultimo) : 'non ancora fatta') + (x.restano ? ', ' + plur(x.restano, 'email ancora da leggere', 'email ancora da leggere') : '') : 'Spenta.');
  if (x.errore) h += '<div class="errore-box">' + esc(x.errore) + '</div>';
  if (x.recupero && x.recupero.restano) h += riga('Sto recuperando i pacchi degli ultimi 30 giorni: ' + (x.recupero.restano === 1 ? 'manca 1 email' : 'mancano ' + x.recupero.restano + ' email') + '.');
  if (ig && ig.tipi.length) h += '<details class="email-sis"><summary>Email Vinted ignorate dal ' + giornoPosta(ig.dal) + '</summary>' + ig.tipi.map(function (t) { return '<div class="data-riga"><span>' + esc(t.tipo) + '</span><span class="g">' + t.n + '</span></div>'; }).join('') + '</details>';
  if (x.prova) h += '<details class="email-sis"' + (S.provaAperta ? ' open' : '') + ' ontoggle="S.provaAperta=this.open"><summary>Prova ' + esc(PROVE_EMAIL[x.prova.quale] || x.prova.quale) + ', ' + alle(x.prova.quando) + (x.prova.meta ? ' (a metà)' : '') + '</summary><pre>' + esc(x.prova.testo) + '</pre></details>';
  return h + (!x.attiva ? '' : x.chiesta ? riga('Prova ' + esc(PROVE_EMAIL[x.chiesta.quale] || '') + ' chiesta: il risultato arriva qui entro un\'ora, tra le 7 e le 23.') :
    riga('Prova: cosa capisce dalle email degli ultimi 30 giorni, senza cambiare niente.') + '<div class="azioni" style="padding:0 16px 8px;display:flex;gap:8px;flex-wrap:wrap">' + Object.keys(PROVE_EMAIL).map(function (k) { return '<button class="btn2" onclick="chiediProva(\'' + k + '\',this)">Prova ' + PROVE_EMAIL[k] + '</button>'; }).join('') + '</div>');
}
/** Foto dei pacchi (dalla 2027-01-03.8): quanti ne hanno una, per sito, e perché mancano le altre. Conta quello che si vede in Vendite, Pacchi (i nascosti no) */
function fotoPacchiBox() {
  if (!CFG.conta) return '';
  var h = '<h2 class="sez">Foto dei pacchi</h2>', v = dato('viaggio', function () { return conta('viaggio'); }); if (!v) return h + erroreBox('viaggio', 'Conto i pacchi…');
  fotoMieChiedi();
  var l = v.partenza.concat(v.arrivo, v.tempo || [], v.vecchi || []), siti = {}, perche = {}, n = 0, senza = 0;
  l.forEach(function (x) {
    var ho = !!(x.foto || x.mini && x.mini.s === 'ok' || fotoDove(x) || fotoArchivio('', x.titolo)), k = x.conto ? (sito(x.conto) || [x.conto])[0] : 'Sito non indicato', s = siti[k] = siti[k] || [0, 0]; s[0]++;
    if (ho) { s[1]++; n++; } else { var p = x.no ? 'hai detto «Nessuno di questi»' : x.perche || 'non si sa'; perche[p] = (perche[p] || 0) + 1; }
    if (/^Pacco (senza ordine|eBay|senza titolo)$/.test(x.titolo)) senza++;
  });
  var riga = function (a, b) { return '<div class="data-riga"><span>' + esc(a) + '</span><span class="g">' + b + '</span></div>'; }, L = v.letture || {}, e = L.email;
  return h + riga('Pacchi in tutto', l.length) + riga('Con foto', n) + riga('Senza foto', l.length - n) + riga('Senza titolo', senza) + (l.length ? '<div class="nota">Con foto, per sito</div>' : '') +
    Object.keys(siti).sort(function (a, b) { return siti[b][0] - siti[a][0]; }).map(function (k) { return riga(k, siti[k][1] + ' su ' + siti[k][0]); }).join('') +
    (l.length > n ? '<div class="nota">Perché manca</div>' + Object.keys(perche).sort(function (a, b) { return perche[b] - perche[a]; }).map(function (k) { return riga(k.charAt(0).toUpperCase() + k.slice(1), perche[k]); }).join('') : '') +
    '<div class="nota">Ordini eBay degli ultimi 90 giorni: ' + (L.ebay === 'fatto' ? 'letti.' : L.ebay === 'in corso' ? 'lettura in corso.' : 'non ancora letti.') + ' Email degli ultimi 60 giorni: ' + (!e ? 'non ancora rilette.' : e.fatto ? 'rilette.' : 'rilette fino al ' + giornoPosta(new Date(e.fino).toISOString().slice(0, 10)) + ', continua da solo.') + '</div>';
}
function chiediProva(k) {
  contaScrivi('postaChiediProva', { quale: k }).then(function (r) { S.dati.postaSistema = r; S.quando.postaSistema = Date.now(); disegna(); toast('Prova chiesta'); }).catch(errore);
}

/** C4 (dalla 2026-12-23.10): bottoni di Sistema. La porta ripara solo quello che il Cervello propone, poi rifà il giro e ridà lo stato */
function ripara(az, b) {
  if (S.riparo) return;   // una riparazione alla volta: gli altri bottoni restano spenti
  S.riparo = true;
  var fatto = finche(b, 'Un momento…', function () { return apiScrivi('ripara', { az: az }); }); disegna();
  fatto.then(function (r) {
    S.riparo = false; S.dati.sistema = r.sistema; S.quando.sistema = Date.now(); toast(r.messaggio); disegna(); badge();
  }).catch(function (e) { S.riparo = false; errore(e); dimentica('sistema'); disegna(); });
}
function ricontrolla(b) {
  if (S.riparo) return;
  S.riparo = true;
  var fatto = finche(b, 'Il Cervello sta controllando…', function () { return apiScrivi('ricontrolla'); }); disegna();
  fatto.then(function (x) {
    S.riparo = false; S.dati.sistema = x; S.quando.sistema = Date.now(); toast(x.critici ? plur(x.critici, 'problema', 'problemi') + ' da sistemare' : 'Nessun problema'); disegna(); badge();
  }).catch(function (e) { S.riparo = false; disegna(); errore(e); });
}

// ======================= IMPOSTAZIONI =======================
/** ogni riga dei controlli non a posto: sono critici + avvisi, il numero sull'icona di Impostazioni */
function problemiSis(x) { return [].concat.apply([], (x && x.controlli || []).filter(function (c) { return c.stato !== 'ok'; }).map(function (c) { return (c.righe && c.righe.length ? c.righe : [c.info]).map(function (r) { return { nome: c.nome, stato: c.stato, testo: r || '' }; }); })); }
/** in cima a Impostazioni: cosa vuol dire il numero sull'icona (prima non era scritto da nessuna parte) */
function avvisiSistema() {
  var x = dato('sistema', function () { return api('sistema'); }), l = problemiSis(x);
  return sez('Sistema', l.length, true) + l.map(function (c) { return '<a class="voce avviso-sis" href="#sistema"><span class="segno-r' + (c.stato === 'critico' ? ' rosso' : '') + '">' + ICO.att + '</span><span class="corpo"><span class="t1">' + esc(c.nome) + '</span><span class="t2">' + esc(c.testo) + '</span></span><span class="chev">' + ICO.chev + '</span></a>'; }).join('') +
    '<a class="voce" href="#sistema"><span class="segno-r calmo">' + ICO.ok + '</span><span class="corpo"><span class="t1">' + (l.length ? 'Apri Sistema' : 'Controlli, email lette, vibrazione') + '</span><span class="t2">' + (!x ? 'Leggo i controlli…' : x.errore ? esc(x.errore) : l.length ? 'Tutti i controlli e i bottoni per riparare' : 'Nessun avviso') + '</span></span><span class="chev">' + ICO.chev + '</span></a>';
}
function vImpostazioni() {
  if (S.sotto === 'rari') return vRari();
  var im = dato('impostazioni', function () { return api('impostazioni'); });
  var cima = testa('Impostazioni', '<div class="cerca">' + ICO.cerca + '<input id="qImp" type="search" autocomplete="off" placeholder="Cerca un\'impostazione" aria-label="Cerca un\'impostazione" value="' + esc(S.cercaImp || '') + '" oninput="S.cercaImp=this.value;disegna()"></div>', true), h = '';
  if (!suPC()) h += interr('Modalità maremma maiala', 'Glory parla toscano, senza filtri', !!CFG.toscano, 'cambiaToscano()') + (frasiToscane() ? '<button class="btn-testo" style="margin:0 6px" onclick="apriFrasi()">Cambia le frasi</button>' : '');
  h += '<h2 class="sez">Aspetto</h2>' +
    interr('Tema scuro', 'Più riposante per gli occhi e per la batteria', CFG.tema !== 'chiaro' && !CFG.segui, 'cambiaTema()') +
    interr('Segui il telefono', 'Chiaro di giorno e scuro di sera, come imposti su Android', !!CFG.segui, 'cambiaSegui()');
  h += '<h2 class="sez">Email del Cervello</h2>';
  if (!im) h += erroreBox('impostazioni', 'Leggo le impostazioni…');
  else {
    var ore = ''; for (var o = 6; o <= 23; o++) ore += '<option value="' + o + '"' + (o === im.oraSera ? ' selected' : '') + '>' + (o < 10 ? '0' : '') + o + ':00</option>';
    h += '<div class="imp"><span class="corpo"><span class="t1">Email della sera</span><span class="t2">Ogni giorno alle ' + im.oraSera + ', pacchi da fare per primi</span></span>' +
      '<select class="sel" onchange="cambiaOra(this.value)" aria-label="Ora dell\'email della sera">' + ore + '</select></div>';
    h += vPush(im.push);
    h += '<h2 class="sez">Collegamenti</h2><div class="imp"><span class="corpo"><span class="t1">Account Google</span><span class="t2">' + esc(im.account) + ', proprietario di Listone e Contabilità</span></span></div>';
  }
  h += '<div class="imp"><span class="corpo"><span class="t1">Contabilità</span><span class="t2">' + (CFG.conta ? 'Collegata: incassi, Numeri, Feedback e Registra' : 'Non collegata. Incolla il link della Contabilità (dal file: menu Glory HQ → Manda il link)') + '</span></span>' +
    '<button class="btn2" onclick="apriCollegaConta()">' + (CFG.conta ? 'Ricollega' : 'Collega') + '</button></div>';
  h += '<div class="imp"><span class="corpo"><span class="t1">Listone</span><span class="t2">' + esc(CFG.base) + '</span></span></div>';
  h += '<h2 class="sez">Magazzino</h2><a class="voce" href="#impostazioni/rari"><span class="corpo"><span class="t1">Pezzi rari</span><span class="t2">Quelli che ricompri sempre, fuori da «Da ricomprare»</span></span><span class="chev">' + ICO.chev + '</span></a>';
  h += vSicurezza();
  h += '<p class="nota">Glory HQ versione ' + VERSIONE_APP + '</p>';
  return cima + (normCerca(S.cercaImp).length ? filtraImp(h, normCerca(S.cercaImp)) : avvisiSistema() + h);
}
/* Ricerca nelle impostazioni (dalla 2026-12-26.7): senza accenti né maiuscole, anche con parole vicine. SINONIMI: titolo della voce → altre parole con cui si può cercare */
var SINONIMI = [[/maremma/, 'glory toscano parolacce frasi personaggio'], [/tema scuro/, 'chiaro colori notte luce aspetto'], [/segui il telefono/, 'tema chiaro scuro automatico aspetto'], [/email della sera/, 'orario ora posta mail riepilogo cervello'],
  [/notifiche push/, 'avvisi campanella suono vendite'], [/^prova/, 'notifica push avviso test'], [/account google/, 'gmail utente profilo'], [/contabilita/, 'link registro collegare chiave'], [/listone/, 'link indirizzo magazzino collegare chiave'],
  [/perso o rubato/, 'password chiave chiavi sicurezza furto smarrito cellulare scollega dispositivi blocco'], [/^esci/, 'logout disconnetti scollega cancella password sicurezza'], [/^pezzi rari/, 'raro ricomprare introvabili magazzino'], [/^vibrazione/, 'vibra tocco intensita forte leggera'], [/^controlli/, 'cervello sistema errori problemi trigger lettura email']];
function normCerca(s) { return normParole(s || '', {}); }
function filtraImp(html, q) {
  var t = document.createElement('template'), out = [], tit = null; t.innerHTML = html + '<a class="voce" href="#sistema"><span class="corpo"><span class="t1">Vibrazione</span><span class="t2">Quanto forte: si sceglie in Sistema</span></span></a><a class="voce" href="#sistema"><span class="corpo"><span class="t1">Controlli e lettura delle email</span><span class="t2">Stanno in Sistema</span></span></a>';
  Array.prototype.forEach.call(t.content.children, function (n) {
    if (n.nodeName === 'H2') { tit = n; return; }
    var t1 = n.querySelector('.t1'); if (!t1) return;
    var k = normCerca(t1.textContent).join(' '), dentro = ' ' + normCerca(n.textContent + ' ' + (tit ? tit.textContent : '') + ' ' + SINONIMI.filter(function (x) { return x[0].test(k); }).map(function (x) { return x[1]; }).join(' ')).join(' ');
    if (!q.every(function (w) { return dentro.indexOf(' ' + w) >= 0; })) return;
    if (tit && !n.matches('a')) out.push(tit.outerHTML); if (!n.matches('a')) tit = null; out.push(n.outerHTML);
  });
  return out.length ? out.join('') : '<div class="vuoto"><b>Nessuna impostazione con questo nome</b>Prova con «email», «tema» o «password».</div>';
}
/* Modalità toscana: le frasi le incolla Ruben, restano solo su questo telefono (gloryFrasi) e «Esci» le cancella. Mai nel codice: il repo dell'app è pubblico */
function frasiToscane() { try { return JSON.parse(localStorage.getItem('gloryFrasi') || 'null'); } catch (e) { return null; } }
function leggiFrasiSalvate() { return frasiToscane(); }
/** { chiave: [testi] } scritto come JSON o come nel codice (apici singoli, chiavi senza virgolette, virgole in più, commenti). Mai eseguito: si legge un pezzo alla volta. Errore se non torna */
function leggiFrasi(testo) {
  var s = String(testo || '').replace(/^\s*```\w*|```\s*$/g, '').replace(/^\s*(?:(?:const|var|let)\s+)?[\w.]+\s*=\s*(?=\{)/, ''), j = '', m, re = /\/\/[^\n]*|\/\*[\s\S]*?\*\/|"((?:[^"\\]|\\[\s\S])*)"|'((?:[^'\\]|\\[\s\S])*)'|`((?:[^`\\]|\\[\s\S])*)`|([A-Za-z_]\w*)|([{}\[\],:])|\s+|([\s\S])/g;
  while ((m = re.exec(s))) {
    var t = m[1] !== undefined ? m[1] : m[2] !== undefined ? m[2] : m[3];
    if (t !== undefined) j += JSON.stringify(t.replace(/\\(u[0-9a-fA-F]{4}|[\s\S])/g, function (_, c) { return c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : c === 'n' ? ' ' : c; }));
    else if (m[4]) j += JSON.stringify(m[4]); else if (m[5]) j += m[5]; else if (m[6] && m[6] !== ';') throw new Error('C\'è un carattere che non mi aspetto: ' + m[6]);
  }
  var o; try { o = JSON.parse(j.replace(/,(?=[}\]])/g, '')); } catch (e) { throw new Error('Non riesco a leggerlo: serve { chiave: ["frase", "frase"] }'); }
  var out = {}, n = 0;
  if (!o || typeof o !== 'object' || Array.isArray(o)) throw new Error('Serve { chiave: ["frase", "frase"] }');
  Object.keys(o).forEach(function (k) {
    var l = Array.isArray(o[k]) ? o[k].map(function (x) { return Array.isArray(x) ? x[0] : x; }) : null;
    if (!l || !l.length || !l.every(function (x) { return typeof x === 'string' && x.trim() && x.length <= 300; })) throw new Error('In «' + k.slice(0, 30) + '» serve un elenco di frasi tra virgolette');
    out[k] = l; n++;
  });
  if (!n) throw new Error('Non c\'è nessuna frase');
  return out;
}
function apriFrasi() {
  apriFoglio('<p class="aiuto" style="margin-top:0">Incolla qui il testo del tuo file. Resta solo su questo telefono.</p><label class="lab" for="frasi">Incolla le frasi</label><textarea id="frasi" class="campo" rows="8" autocomplete="off" autocapitalize="off" spellcheck="false" placeholder="{ chiave: [&quot;frase&quot;, &quot;frase&quot;] }"></textarea>' +
    '<button class="btn largo" style="margin-top:16px" onclick="salvaFrasi()">Salva le frasi</button>', 'Frasi toscane');
}
function salvaFrasi() {
  var o; try { o = leggiFrasi(document.getElementById('frasi').value); localStorage.setItem('gloryFrasi', JSON.stringify(o)); } catch (e) { sbagliato('frasi', e.message, function (v) { try { return !!leggiFrasi(v); } catch (x) { return false; } }); return; }
  CFG.toscano = true; salvaCfg(); chiudiFoglio(); disegna(); toast('Frasi salvate su questo telefono'); setTimeout(function () { glory('patto', true); }, 500);
}
function cambiaToscano() {
  if (!CFG.toscano && !frasiToscane()) { apriFrasi(); return; }
  CFG.toscano = !CFG.toscano; salvaCfg(); disegna(); glory('patto', CFG.toscano);
}
function interr(t1, t2, on, fn) {
  return '<div class="imp"><span class="corpo"><span class="t1">' + esc(t1) + '</span><span class="t2">' + esc(t2) + '</span></span><button class="interr" role="switch" aria-checked="' + !!on + '" aria-label="' + esc(t1) + '" onclick="' + fn + '"></button></div>';
}
function applicaTema() {
  var chiaro = CFG.segui ? window.matchMedia('(prefers-color-scheme: light)').matches : CFG.tema === 'chiaro';
  document.documentElement.setAttribute('data-tema', chiaro ? 'chiaro' : 'scuro');
  document.querySelector('meta[name="theme-color"]').setAttribute('content', chiaro ? '#faf7f2' : '#12100e');
}
function cambiaTema() { CFG.segui = false; CFG.tema = CFG.tema === 'chiaro' ? 'scuro' : 'chiaro'; salvaCfg(); applicaTema(); disegna(); }
function cambiaSegui() { CFG.segui = !CFG.segui; salvaCfg(); applicaTema(); disegna(); }
window.matchMedia('(prefers-color-scheme: light)').addEventListener('change', function () { if (CFG.segui) applicaTema(); });
function cambiaOra(o) {
  apiScrivi('oraSera', { ora: Number(o) }).then(function (r) { S.dati.impostazioni.oraSera = r.oraSera; disegna(); toast('Email della sera alle ' + r.oraSera); }).catch(errore);
}
// ---------- Sicurezza (dalla 2026-12-24.24) ----------
/* Chi ha la chiave usa le tre porte. Qui si cambiano tutte e tre insieme (telefono perso) o si pulisce questo dispositivo. */
function vSicurezza() {
  var n = codaLeggi().length, b = function (az, fn, t, s) { return '<button id="sic-' + az + '" data-tieni="' + az + '" class="btn2 ' + (S.armato === az ? 'armato' : '') + '"' + (S.chiaviInCorso ? ' disabled' : '') + ' onclick="' + fn + '">' + (S.armato === az ? s : t) + '</button></div>'; };
  return '<h2 class="sez">Sicurezza</h2>' +
    '<div class="imp"><span class="corpo"><span class="t1">Telefono perso o rubato</span><span class="t2">Cambia le chiavi di Listone, Contabilità e Annunci e ferma le notifiche sugli altri dispositivi. Qui l\'app continua a funzionare, gli altri vanno ricollegati con il link nuovo</span></span>' +
      b('chiave', 'cambiaChiavi()', 'Scollega gli altri', 'Sicuro? Tocca ancora') +
    '<div class="imp"><span class="corpo"><span class="t1">Esci da questo dispositivo</span><span class="t2">Cancella da qui chiavi, dati e foto. Per rientrare serve il link del Listone' + (n ? '. Attenzione: ' + plur(n, 'scrittura non ancora inviata si perde', 'scritture non ancora inviate si perdono') : '') + '</span></span>' +
      b('esci', 'esci()', 'Esci', 'Sicuro? Tocca ancora') +
    '<p class="nota">Chi ha il telefono sbloccato può usare l\'app: tieni il blocco schermo. Attiva la verifica in due passaggi su Google e GitHub: sono gli account che contano davvero.</p>';
}
function armato(az) {
  if (S.armato === az) { S.armato = null; return true; }
  S.armato = az; disegna(); setTimeout(function () { if (S.armato === az) { S.armato = null; disegna(); } }, 4000); return false;
}
function chiaveACaso() { return Array.prototype.map.call(crypto.getRandomValues(new Uint8Array(32)), function (x) { return ('0' + x.toString(16)).slice(-2); }).join(''); }
/** cambia la chiave di una porta; se la risposta si perde prova con quella nuova: se risponde, il cambio era riuscito */
function cambiaUna(dove, quale, extra) {
  var nuova = chiaveACaso(), vecchia = dove.k;
  return porta(quale, 'nuovaChiave', Object.assign({ nuova: nuova }, extra || {}), true).then(function (r) { dove.k = r.k; salvaCfg(); }, function (e) {
    if (!e.rete) throw e;
    dove.k = nuova; S.provaLink = true;
    return porta(quale, 'ping').then(function () { S.provaLink = false; salvaCfg(); }, function () { S.provaLink = false; dove.k = vecchia; throw e; });
  });
}
/** prima Contabilità e Annunci (il Listone tiene i loro link), per ultimo il Listone. Se si ferma a metà si può ripetere */
function cambiaChiavi() {
  if (S.chiaviInCorso || !armato('chiave')) return;
  S.chiaviInCorso = true; disegna();
  var libera = blocca('sic-chiave', 'Cambio…'), fine = function (ok) { S.chiaviInCorso = false; libera(ok); disegna(); };
  (CFG.conta ? cambiaUna(CFG.conta, 'dati').then(function () { return apiScrivi('contabilita', { url: CFG.conta.url + '?p=analitiche&k=' + CFG.conta.k }); }) : Promise.resolve())
    .then(function () { return annP('ping').then(function () { return cambiaUna(CFG.ann, 'ann'); }); })
    .then(function () { return cambiaUna(CFG, 'api', { token: CFG.push && CFG.push.token || '' }); })
    .then(function () { fine(true); toast('Chiavi cambiate: gli altri dispositivi sono scollegati'); }, function (e) { fine(false); errore(new Error('Non ho finito, riprova: ' + e.message)); });
}
/** toglie da questo dispositivo tutto quello che l'app ha salvato (resta il tema) */
function pulisciDispositivo(tieniCoda) {
  if (CFG.push) pushSpegniQui();
  CFG = { tema: CFG.tema, segui: CFG.segui }; S.cercaImp = ''; glory('pulisci');
  Object.keys(VIVE).forEach(function (id) { codaRispondi(id, { fermata: true, message: 'App scollegata' }); }); if (!tieniCoda) codaRam = null; DISFA = {};
  Object.keys(localStorage).forEach(function (k) { if (/^(gd:|glory)/.test(k) && !(tieniCoda && k === 'gloryCoda')) localStorage.removeItem(k); });
  salvaCfg(); S.dati = {}; S.quando = {}; S.listone = null; S.gr = null; S.prev = S.prevTesto = S.prevCliente = S.prevMk = S.reg = S.regB = S.venB = S.nr = S.nrB = null; S.notif.lista = []; S.notif.quando = 0; FOTO_EBAY = null; FOTO_HO = {}; fotoViste = {}; window.FOTO_INDICE = null; frPulisci();
  if (window.caches) ['foto', 'condiviso', 'fotoRegistro'].forEach(function (c) { caches.delete(c); });
  history.replaceState({}, '', '#oggi'); instrada();
}
function esci() {
  if (!armato('esci')) return;
  var t = CFG.push && CFG.push.token, fine = function () { pulisciDispositivo(false); toast('Uscito: su questo dispositivo non resta niente'); };
  (t ? apiScrivi('pushTogli', { token: t }) : Promise.resolve()).then(fine, fine);
}
/** il Listone rifiuta la chiave: è stata cambiata da un altro dispositivo. I dati salvati qui spariscono; le scritture in attesa restano */
function chiaveSpenta() { if (CFG.base) setTimeout(function () { if (!CFG.base) return; pulisciDispositivo(true); toast('Questo dispositivo è stato scollegato: per rientrare serve il link nuovo', true); }, 0); }
function apriCollegaConta() {
  apriFoglio('<p class="aiuto" style="margin-top:0">Di solito basta toccare Collega: il Listone conosce già la Contabilità. Se non la conosce, incolla qui il link della Contabilità (dal file Contabilità: menu Glory HQ → Manda il link).</p>' +
    '<textarea class="campo" id="linkAn" rows="3" placeholder="https://script.google.com/…/exec?p=analitiche&k=…"></textarea>' +
    '<button class="btn largo" style="margin-top:14px" onclick="collegaContaDa()">Collega</button>', 'Contabilità');
}
function collegaContaDa() {
  var u = (document.getElementById('linkAn').value || '').trim();
  collegaConta(u || null).then(function (c) {
    if (!c.url) { toast(c.errore || 'Analitiche non collegate', true); return; }
    return conta('ping').then(function () { S.dati.contaOggi = null; dimentica('contaOggi'); chiudiFoglio(); disegna(); toast('Contabilità collegata'); });
  }).catch(errore);
}

// ======================= REGISTRA =======================
/** Chiusa la finestra il testo resta (S.regB) finché la vendita o l'arrivo non è salvato. Chi arriva con i pezzi già scelti («Venduto») apre i suoi e non tocca la bozza */
function apriRegistra(tipo, testo, incasso) {
  if (testo == null && incasso == null && S.regB && (!tipo || tipo === S.regB.tipo)) S.reg = S.regB;
  else {
    S.reg = { tipo: tipo || 'vendita', mk: S.reg && S.reg.mk || '', testo: testo || '', incasso: incasso != null ? String(incasso).replace('.', ',') : '' };
    if (!testo && !(S.regB && S.regB.testo.trim())) S.regB = S.reg;
  }
  S.registra = null;
  disegnaRegistra();
}
function disegnaRegistra() {
  var r = S.reg, v = r.tipo === 'vendita', dove = '';
  var h = r.griglia ? '<div class="avv info">Venduti su eBay? Non registrarli e non scalarli: la vendita entra da sola e i pezzi escono da soli.</div>' : '<div class="seg"><button class="' + (v ? 'on' : '') + '" onclick="S.reg.tipo=\'vendita\';disegnaRegistra()">Vendita</button><button class="' + (!v ? 'on' : '') + '" onclick="S.reg.tipo=\'arrivo\';disegnaRegistra()">Arrivo</button>' +
    '<button onclick="chiudiFoglio();setTimeout(function(){vai(\'vendite\',\'preventivi\')},50)">Preventivo</button><button onclick="apriNuovaRiga()">Altro</button></div>';
  if (v) {
    var mks = MARKETPLACE.slice(); if (!r.altro && r.mk && mks.indexOf(r.mk) < 0) mks.push(r.mk);
    dove = '<label class="lab">Dove</label><div class="siti-g" id="reg_mk">' + mks.map(function (m) {
      return sitoB(m, !r.altro && r.mk === m, 'leggiCampiReg();S.reg.altro=false;S.reg.mk=\'' + escJs(m) + '\';disegnaRegistra()');
    }).join('') + sitoB('Altro…', r.altro, 'altroMk()') + '</div>' +
      (r.altro ? '<input class="campo" style="margin-top:10px" id="regMk" aria-label="Dove l\'hai venduta" placeholder="Scrivi dove" value="' + esc(r.mk) + '">' : '');
  }
  var detta = !r.griglia && ('webkitSpeechRecognition' in window || 'SpeechRecognition' in window), cosa = '<label class="lab" for="regTesto">' + (r.griglia ? 'Pezzi scelti in Magazzino' : v ? 'Cosa hai venduto' : 'Cosa è arrivato') + (detta ? ', scritto o dettato' : '') + '</label>' +
    '<div class="con-mic"><textarea class="campo" id="regTesto"' + (r.griglia ? ' readonly' : '') + ' placeholder="' + (v ? 'es. gheos 1s, noctis carta' : 'es. Gheos, Trematerra x2, Noctis 1S + carta') + '">' + esc(r.testo) + '</textarea>' +
    (detta ? '<button class="icona mic" onclick="detta()" aria-label="Detta">' + ICO.mic + '</button>' : '') + '</div>';
  var leggi = '<button class="btn largo" onclick="leggiRegistra()">Leggi i pezzi</button>', inc = '<div><label class="lab" for="regIncasso">Incasso</label><div class="con-euro"><input class="campo" id="regIncasso" inputmode="decimal" placeholder="7,50" value="' + esc(r.incasso) + '"><span aria-hidden="true">€</span></div></div>',
    aiuto = '<p class="aiuto">L\'incasso va nella riga del Registro. Se preferisci scriverla tu nel Registro dal computer, va bene lo stesso: la ritrovi in Vendite, alla voce Da confermare.</p>';
  // sul telefono prima cosa, poi dove; sul PC l'ordine di sempre
  h += !v ? cosa + '<p class="aiuto">Oltre 13 copie vanno nel cesto; "rotto" accanto al nome va solo nelle Note.</p><div style="margin-top:16px">' + leggi + '</div>' : suPC() ? dove + cosa + inc + aiuto + '<div style="margin-top:16px">' + leggi + '</div>' : cosa + dove + '<div class="inc-leggi">' + inc + leggi + '</div>' + aiuto;
  apriFoglio(h, 'Registra');
}
function leggiCampiReg() {
  var t = document.getElementById('regTesto'), i = document.getElementById('regIncasso'), m = document.getElementById('regMk');
  if (m) S.reg.mk = m.value; if (t) S.reg.testo = t.value; if (i) S.reg.incasso = i.value;
}
function altroMk() { leggiCampiReg(); S.reg.altro = true; S.reg.mk = ''; disegnaRegistra(); document.getElementById('regMk').focus(); }
/** scritto nel Registro o caricato: la bozza da cui veniva non serve più */
function bozzaFatta() {
  var r = S.regAnt; if (!r) return;
  if (S.regB === r) S.regB = null; if (S.venB === r) S.venB = null;
  if (S.reg === r) S.reg = { tipo: r.tipo, mk: r.mk, testo: '', incasso: '' };
  S.regAnt = null;
}
document.addEventListener('input', function (e) {
  if (S.reg && /^reg/.test(e.target.id)) leggiCampiReg(); else if (S.nr && /^nr_/.test(e.target.id)) leggiNuovaRiga();
});
function detta() {
  var R = window.SpeechRecognition || window.webkitSpeechRecognition, rec = new R(), t = document.getElementById('regTesto');
  rec.lang = 'it-IT'; rec.interimResults = false;
  rec.onresult = function (e) { t.value = (t.value ? t.value.trim() + ', ' : '') + e.results[0][0].transcript; leggiCampiReg(); };
  rec.onerror = function (e) { toast('Dettatura non riuscita: ' + e.error, true); };
  rec.start(); toast('Parla pure…');
}
function leggiRegistra() {
  leggiCampiReg();
  var r = S.reg, testo = r.testo.trim();
  if (!testo) { sbagliato('regTesto', 'Scrivi prima i pezzi', pieno); return; }
  if (r.tipo === 'vendita') {
    var inc = Math.round(Number(String(r.incasso).replace('€', '').replace(/\s/g, '').replace(',', '.')) * 100) / 100;
    r.mk = r.mk.trim();
    if (!r.mk) { if (r.altro) sbagliato('regMk', 'Scrivi dove l\'hai venduta', pieno); else sbagliato('reg_mk', 'Scegli dove l\'hai venduta', function () { return S.reg.mk || S.reg.altro; }); return; }
    if (/^e-?bay\b/i.test(r.mk)) { sbagliato('regMk', 'Le vendite eBay entrano da sole nel Registro e nel Listone: non scriverla e non scalare', function (el) { return !/^\s*e-?bay\b/i.test(el.value); }); return; }
    if (!(inc > 0)) { sbagliato('regIncasso', 'Scrivi l\'incasso per la riga del Registro', function (el) { return numIt(el.value) > 0; }); return; }
    if (!CFG.conta) { toast('Per scrivere nel Registro collega la Contabilità da Impostazioni', true); return; }
    S.registra = { marketplace: r.mk, incasso: inc, testo: testo, idOp: r.idOp = r.idOp || nuovoId(), data: oggiIso(), prev: r.prev, griglia: r.griglia };   // stessa bozza = stesso idOp: riaperta dopo una risposta persa non si scrive due volte
  } else S.registra = null;
  var f = document.querySelector('#foglio .f-corpo'); if (f) f.innerHTML = '<div class="caricamento">Leggo i pezzi…</div>'; S.foglio = null;
  var daPrev = r.prev && r.tipo === 'vendita' && testo === r.testo0;   // testo del preventivo non toccato: i pezzi esatti, senza rileggere i nomi
  (daPrev || r.griglia ? apiScrivi('anteprima', { prop: Object.assign({ tipo: 'vendita', testo: testo, origine: null, avvisi: [] }, r.griglia ? { righe: arrRighe('ven'), griglia: true } : { righe: prevPezzi(r.prev), preventivo: true }) }) : api('leggi', { tipo: r.tipo, testo: testo })).then(function (p) { S.regAnt = r; mostraProp(p); }).catch(function (e) { if (e.rete && S.registra) { S.regAnt = r; mettiVendita(S.registra).then(function () { ['oggi', 'contaOggi', 'stato'].forEach(dimentica); contiCambiati(); disegna(); }, function (x) { if (x.inCoda && !x.dubbio) disegna(); else errore(x); }); codaVendita(S.registra, e); return; } disegnaRegistra(); errore(e); });
}

// ======================= D2 (dalla 2026-12-24.5): CONDIVIDI VERSO GLORY HQ =======================
/* Da WhatsApp, Vinted, Subito… → Condividi → Glory HQ. sw.js mette il testo nella cache "condiviso"; qui si legge una volta sola e si sceglie
 * cosa farne. Non si registra niente da solo. */
function leggiCondiviso() {
  if (!('caches' in window)) return;
  caches.open('condiviso').then(function (c) {
    return c.match('condiviso.json').then(function (r) { return r ? r.json().then(function (d) { return c.delete('condiviso.json').then(function () { return d; }); }) : null; });
  }).then(function (d) {
    if (!d) return;
    if (!CFG.base) { toast('Prima collega l\'app, poi condividi di nuovo', true); return; }
    apriCondiviso(d);
  }).catch(function () { toast('Non riesco a leggere il testo condiviso', true); });
}
/** testo senza link e senza «[24/12/26, 10:15] Nome:» di WhatsApp; mk solo se il sito lo dice (Vinted no: gli account sono due) */
function pulisciCondiviso(d) {
  var tutto = [d.titolo, d.testo, d.link].filter(String).join('\n'), testo = String(d.testo || '').trim() || String(d.titolo || '');
  testo = testo.split('\n').map(function (l) {
    return l.replace(/https?:\/\/\S+/gi, '').replace(/^\s*\[\d{1,2}[\/.]\d{1,2}([\/.]\d{2,4})?,? \d{1,2}[:.]\d{2}([:.]\d{2})?\] [^:]{1,40}: /, '').replace(/[ \t]+/g, ' ').trim();
  }).filter(String).join('\n');
  return { testo: testo, mk: /https?:\/\/([\w-]+\.)*subito\.it\b/i.test(tutto) ? 'Subito' : /https?:\/\/([\w-]+\.)*wallapop\.com\b/i.test(tutto) ? 'Wallapop' : '' };
}
function apriCondiviso(d) {
  var x = pulisciCondiviso(d); S.cond = x;
  apriFoglio((x.testo ? '' : '<p class="nota">In quello che hai condiviso non c\'è testo, solo un link. Scrivi tu i pezzi.</p>') +
    '<label class="lab" for="condTesto">Lascia solo i pezzi, poi scegli cosa farne</label><textarea class="campo" id="condTesto" rows="5">' + esc(x.testo) + '</textarea>' +
    '<button class="btn largo" style="margin-top:14px" onclick="usaCondiviso(\'preventivo\')">Fai un preventivo</button>' +
    '<div class="azioni cond"><button class="btn2" onclick="usaCondiviso(\'vendita\')">Registra una vendita</button><button class="btn2" onclick="usaCondiviso(\'arrivo\')">Registra un arrivo</button></div>', 'Testo condiviso');
}
function usaCondiviso(cosa) {
  var t = document.getElementById('condTesto').value.trim();
  if (cosa === 'preventivo') { S.prevTesto = t; S.prevCliente = ''; S.prevMk = S.cond.mk; chiudiFoglio(); setTimeout(function () { vai('vendite', 'preventivi'); }, 50); return; }
  apriRegistra(cosa, t);
  if (cosa === 'vendita' && S.cond.mk) { S.reg.mk = S.cond.mk; disegnaRegistra(); }
}

// ======================= TASTIERA (PC, dalla 2026-12-23.1) =======================
/* Ctrl+K o / = cerca nel Listone · N = Registra · 1–5 = Oggi, Vendite, Magazzino, Annunci, Numeri · Esc = chiude il pannello.
 * Le lettere e i numeri non fanno niente mentre scrivi in un campo. */
function tastiera(e) {
  if (!CFG.base) return;
  var t = e.target, scrive = t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable);
  if ((e.ctrlKey || e.metaKey) && !e.altKey && (e.key === 'k' || e.key === 'K')) { e.preventDefault(); vaiACerca(); return; }
  if (e.key === 'Escape') { if (fogloAperto()) { e.preventDefault(); indietro(); } else if (scrive) t.blur(); return; }
  if (scrive || e.ctrlKey || e.metaKey || e.altKey) return;
  if (e.key === '/') { e.preventDefault(); vaiACerca(); return; }
  if (fogloAperto()) return;
  if (e.key === 'n' || e.key === 'N') { e.preventDefault(); apriRegistra(); return; }
  var i = '12345'.indexOf(e.key);
  if (i >= 0) { e.preventDefault(); vai(TAB[i]); }
}
function vaiACerca() {
  if (fogloAperto()) chiudiFoglio();
  if (S.vista !== 'magazzino' || S.sotto) vai('magazzino');
  setTimeout(function metti() { var q = document.getElementById('q'); if (tTorna) setTimeout(metti, 30); else if (q) { q.focus(); q.select(); } }, 30);
}
document.addEventListener('keydown', tastiera);

// ======================= NOTIFICHE (dal 22/12/2026) =======================
/* Coda "_Notifiche" della Contabilità: il Listone dà quelle di Cervello e Annunci (recap, pacchi, foto provvisoria), la Contabilità
 * quelle di Feedback. Si leggono all'apertura (badge sulla campanella e sull'icona); toccarne una la segna letta e apre la schermata. */
var NOTIF_DOVE = { roma: ['magazzino', 'storico'], vendita: ['vendite', 'spedire'], 'vendita-carta': ['vendite', 'spedire'], 'vendita-mano': ['annunci', 'collega'], pacchi: ['vendite', 'spedire'], annullata: ['vendite', 'spedire'], pacco: ['vendite', 'pacchi'], venduto: ['vendite', 'spedire'], scadenza: ['vendite', 'spedire'], feedback: ['vendite', 'feedback'], foto: ['annunci', ''], recap: ['sistema', ''], sera: ['oggi', ''] };
// titolo come nella push (Push.gs, PUSH_CFG.TITOLI): nella lista sta sopra all'ora, al posto della fonte
var NOTIF_TITOLI = { roma: 'Portati a Roma', cervello: 'Lotto quasi completo', vendita: 'Venduto su eBay', 'vendita-carta': 'Venduta carta eBay', 'vendita-mano': 'Da scalare a mano', pacchi: 'Pacchi da fare', annullata: 'Vendita annullata', pacco: 'Pacco', venduto: 'Dalle email', scadenza: 'Da spedire',
  sera: 'Cervello', recap: 'Recap del lunedì', feedback: 'Feedback eBay', foto: 'Annunci' };
function caricaNotifiche(forza) {
  var N = S.notif;
  // dalla 2026-12-23.1: se l'ultima lettura è stata fatta prima di collegare la Contabilità, rilegge subito (prima aspettava 45 secondi)
  if (!CFG.base || N.carica || (!forza && Date.now() - N.quando < 45000 && (N.conDati || !CFG.conta))) return;
  N.carica = true; N.conDati = !!CFG.conta;
  var prendi = function (quale) {
    return porta(quale, 'notifiche').then(function (d) { return (d.lista || []).map(function (x) { x.porta = quale; return x; }); }, function () { return null; });
  };
  Promise.all([prendi('api'), CFG.conta ? prendi('dati') : Promise.resolve([])]).then(function (r) {
    var vecchie = function (quale) { return N.lista.filter(function (x) { return x.porta === quale; }); };
    var tutte = (r[0] || vecchie('api')).concat(r[1] || vecchie('dati')), visti = {};
    N.lista = tutte.filter(function (x) { var k = x.porta + x.ts; if (visti[k]) return false; visti[k] = 1; return true; })
      .sort(function (a, b) { return a.ts < b.ts ? 1 : a.ts > b.ts ? -1 : 0; });
    N.quando = Date.now(); N.carica = false;
    badge(); if (fogloAperto() && document.getElementById('listaNotifiche')) apriNotifiche(); else if (!fogloAperto()) disegna();
  });
}
var NOTIF_RIF = /^#(P-[\w-]+|\d[\d-]+)(?:\/([\w-]+))?$/;   // uguale a PUSH_RIF di Push.gs
/** in fondo possono esserci «#ordine» e la foto (come push_pezzi_ di Push.gs); venduto e scadenza: prima riga in evidenza */
function corpoNotifica(x) {
  var r = x.testo.split('\n'), f = r.length > 1 && /^(https:\/\/\S+|foto\/[0-9a-f]{10}\.webp)$/.test(r[r.length - 1]) ? r.pop() : '', rif = r.length > 1 && NOTIF_RIF.test(r[r.length - 1]) && r.pop(), due = /^(venduto|scadenza)$/.test(x.tipo), tit = due ? r[1] || r[0] : r.join(' ');
  if (/^foto/.test(f) && !FOTO_HO[f.slice(5, -5)]) f = '';   // non ancora su questo dispositivo
  var n = numeroScritto(tit), m = f || n || fotoArchivio('', tit) ? fotine([miniPezzo('', tit, { foto: f, cls: 'm' })], { n: n, titolo: tit }) : '';
  if (!due) return m + '<span class="corpo"><span class="t1">' + esc(r.join('\n')) + '</span>';
  return m + '<span class="corpo"><span class="t1"><b>' + esc(r[0]) + '</b></span>' + r.slice(1).map(function (t) { return '<span class="t1">' + esc(t) + '</span>'; }).join('');
}
function apriNotifiche() {
  var l = S.notif.lista;
  apriFoglio('<div id="listaNotifiche">' + (l.length ? l.map(function (x, i) {
    return '<button class="voce notifica" type="button" onclick="leggiNotifica(' + i + ')">' + corpoNotifica(x) +
      '<span class="t2">' + esc(x.tipo === 'venduto' && x.fonte === 'eBay' ? 'eBay' : NOTIF_TITOLI[x.tipo] || x.fonte) + ' · ' + quandoGiorno(x.ts) + ' alle ' + parti(new Date(x.ts)).ora + '</span></span><span class="chev">' + ICO.chev + '</span></button>';
  }).join('') + '<button class="btn2 largo-n" type="button" style="margin-top:14px" onclick="leggiTutte()">Segna tutte come lette</button>'
    : '<div class="vuoto"><b>Nessuna notifica</b>Qui arrivano vendite eBay, recap, pacchi da fare, feedback e foto provvisorie.</div>') + '</div>', 'Notifiche');
}
function segnaLetta(x) {
  S.notif.lista = S.notif.lista.filter(function (y) { return y !== x; }); badge();
  return porta(x.porta, 'notificaLetta', { ts: x.ts }, true).catch(function (e) { S.notif.lista.push(x); S.notif.quando = 0; badge(); throw e; });
}
function leggiNotifica(i) {
  var x = S.notif.lista[i]; if (!x) return;
  segnaLetta(x).catch(errore);
  var d = NOTIF_DOVE[x.tipo] || ['oggi', ''], rif = x.testo.split('\n').map(function (r) { return r.match(NOTIF_RIF); }).filter(Boolean).pop();
  if (rif) d = [d[0], d[1] + '/' + rif[1]];
  var foglio = history.state && history.state.foglio;
  chiudiFoglio(true);   // chiude senza history.back (asincrono): la voce del foglio diventa la schermata di arrivo
  if (foglio) { history.replaceState({ v: history.state.v }, '', '#' + d[0] + (d[1] ? '/' + d[1] : '')); instrada(); } else vai(d[0], d[1]);
}
function leggiTutte() {
  var l = S.notif.lista.slice();
  finche(tocco, '', function () { return Promise.all(l.map(function (x) { return segnaLetta(x).catch(function () { return null; }); })); }).then(function () { chiudiFoglio(); disegna(); });
}

// ======================= NOTIFICHE PUSH (dalla 2026-12-22.5) =======================
/* Firebase Cloud Messaging: l'app chiede il permesso ad Android, Firebase dà il codice di questo telefono (token) e l'app lo manda
 * al Listone (pushToken). Le push le manda il Listone (Push.gs: vendite eBay subito, il resto entro un'ora) e le mostra sw.js, anche ad app chiusa.
 * La libreria di Firebase si carica solo qui, quando serve. Il token è in CFG.push = { token, quando }. */
function pushSupportata() { return 'Notification' in window && 'serviceWorker' in navigator && 'PushManager' in window && location.protocol === 'https:'; }
function pushAttiva() { return !!(CFG.push && CFG.push.token) && pushSupportata() && Notification.permission === 'granted'; }
function vPush(st) {
  var h = '<h2 class="sez">Notifiche push</h2>';
  if (!pushSupportata()) return h + '<div class="imp"><span class="corpo"><span class="t1">Notifiche push</span><span class="t2">Questo browser non le supporta: apri Glory HQ da Chrome, installata sulla schermata Home</span></span></div>';
  if (Notification.permission === 'denied') return h + '<div class="imp"><span class="corpo"><span class="t1">Notifiche push</span><span class="t2">Bloccate per Glory HQ: Impostazioni di Android → App → Glory HQ (o Chrome) → Notifiche, poi torna qui</span></span></div>';
  var on = pushAttiva(), t2 = S.pushInCorso ? 'Un momento…'
    : on ? (st && !st.chiave ? 'Attive su questo telefono, ma nel Listone manca la chiave Firebase: App telefono → Notifiche push' : 'Arrivano anche ad app chiusa: vendite eBay, pacchi, feedback, recap, foto provvisorie')
    : 'Spente: le notifiche le vedi solo nella campanella quando apri l\'app';
  h += interr('Notifiche push', t2, on, 'cambiaPush()');
  if (on) h += '<div class="imp"><span class="corpo"><span class="t1">Prova</span><span class="t2">Il Listone manda subito una notifica a questo telefono</span></span><button class="btn2" onclick="provaPush()">Manda</button></div>';
  return h;
}
function firebaseToken() {
  return Promise.all([import(FIREBASE.sdk + 'firebase-app.js'), import(FIREBASE.sdk + 'firebase-messaging.js'), navigator.serviceWorker.ready]).then(function (m) {
    return m[1].isSupported().then(function (si) {
      if (!si) throw new Error('Questo browser non supporta le notifiche push');
      var app = m[0].getApps().length ? m[0].getApp() : m[0].initializeApp(FIREBASE.config);
      return m[1].getToken(m[1].getMessaging(app), { vapidKey: FIREBASE.vapid, serviceWorkerRegistration: m[2] });
    });
  }).then(function (t) { if (!t) throw new Error('Firebase non ha dato il codice del telefono: riprova'); return t; });
}
/** toglie l'iscrizione alle push da questo dispositivo: vale anche senza rete, quando il Listone non lo viene a sapere
 * (al primo invio Firebase gli risponde che il codice non esiste più e lui lo toglie) */
function pushSpegniQui() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.getRegistration().then(function (r) { return r && r.pushManager && r.pushManager.getSubscription(); }).then(function (s) { return s && s.unsubscribe(); }).catch(function () {});
}
function cambiaPush() {
  if (S.pushInCorso) return;
  if (pushAttiva()) {
    var vecchio = CFG.push.token; CFG.push = null; salvaCfg(); pushSpegniQui(); disegna();
    apiScrivi('pushTogli', { token: vecchio }).then(function () { toast('Notifiche push spente su questo telefono'); }).catch(errore);
    return;
  }
  S.pushInCorso = true; var fine = blocca(tocco); disegna();
  Notification.requestPermission().then(function (perm) {
    if (perm !== 'granted') throw new Error(perm === 'denied' ? 'Permesso negato: riattivalo dalle impostazioni di Android' : 'Permesso non dato');
    return firebaseToken();
  }).then(function (t) {
    return apiScrivi('pushToken', { token: t, nome: 'Telefono' }).then(function (st) {
      CFG.push = { token: t, quando: Date.now() }; salvaCfg();
      if (S.dati.impostazioni) S.dati.impostazioni.push = st;
      fine(true); toast(st.chiave ? 'Notifiche push attive' : 'Telefono collegato. Manca ancora la chiave Firebase nel Listone');
    });
  }).catch(errore).then(function () { fine(false); S.pushInCorso = false; disegna(); });
}
function provaPush() {
  apiScrivi('pushProva', { token: CFG.push.token }).then(function () { toast('Prova mandata: arriva tra qualche secondo'); }).catch(errore);
}
/** all'apertura, una volta a settimana: Firebase può cambiare il codice del telefono, il Listone deve avere quello giusto */
function rinnovaPush() {
  if (!pushAttiva() || !CFG.base || Date.now() - (CFG.push.quando || 0) < 7 * 86400e3) return;
  firebaseToken().then(function (t) {
    var vecchio = CFG.push.token;
    return apiScrivi('pushToken', { token: t, nome: 'Telefono' }).then(function () {
      CFG.push = { token: t, quando: Date.now() }; salvaCfg();
      if (vecchio !== t) return apiScrivi('pushTogli', { token: vecchio });
    });
  }).catch(function () {});
}

// ======================= AVVIO =======================
window.addEventListener('pagehide', function () { if (CFG.base) prevSalva(); });
document.addEventListener('visibilitychange', function () { if (document.hidden && CFG.base) prevSalva(); });
document.addEventListener('visibilitychange', function () {
  if (document.hidden || !CFG.base || fogloAperto()) return;
  Object.keys(S.quando).forEach(function (k) { if (Date.now() - S.quando[k] > 60000) dimentica(k); });
  S.notif.quando = 0; scordaErrori();
  disegna(); codaInvia();
});
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(function () {});
  // dalla 2026-12-23.3: l'app aperta (o tenuta in memoria dal telefono) si aggiorna da sola. Quando torna in primo piano chiede a Google
  // se c'è una versione nuova; se il service worker nuovo prende il controllo, la pagina si ricarica appena non stai scrivendo
  // e non c'è un pannello aperto.
  var c0 = !!navigator.serviceWorker.controller, ricaricata = false;
  document.addEventListener('visibilitychange', function () {
    if (document.visibilityState === 'visible') navigator.serviceWorker.getRegistration().then(function (r) { if (r) r.update(); }).catch(function () {});
  });
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!c0) { c0 = true; return; }   // primo avvio: niente da ricaricare
    (function prova() {
      if (ricaricata) return;
      var a = document.activeElement, scrive = a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
      if (fogloAperto() || scrive) { setTimeout(prova, 5000); return; }
      ricaricata = true; location.reload();
    })();
  });
  // è arrivata una push ad app aperta: la campanella si aggiorna subito
  navigator.serviceWorker.addEventListener('message', function (e) { if (e.data && e.data.tipo === 'push') { S.notif.quando = 0; caricaNotifiche(true); } });
}
(function avvio() {
  if (CFG.base) prevRiprendi();
  applicaTema();
  // link aperto dal Listone o dall'email: ...#collega=<link App telefono>
  var m = location.hash.match(/^#collega=(.+)$/);
  if (m) { history.replaceState({}, '', '#oggi'); try { m = decodeURIComponent(m[1]); } catch (e) { m = 'x'; } collega(m); }
  var h = leggiHash();
  if (h.vista !== 'oggi' && !history.state) { history.replaceState({}, '', '#oggi'); history.pushState({ v: 1 }, '', '#' + h.vista + (h.sotto ? '/' + h.sotto : '')); }
  instrada(); badge(); codaInvia();
  setTimeout(rinnovaPush, 4000); fotoPrepara();
})();
