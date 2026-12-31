/* Glory nell'app (dalla 2026-12-26.7): quando compare e cosa fa, secondo docs/audit/design-nuovo/glory/GLORY.md. Il motore è glory.js.
 * Si carica dopo il primo disegno con i dati, solo sul telefono. app.js lo chiama con glory(che, x) e non aspetta mai niente: se qui c'è un errore Glory sparisce e l'app va avanti.
 * Regole: legge solo dati già sul telefono, nessuna chiamata; al massimo due scene non richieste per apertura, e una conta solo da quando Glory si vede; un tocco fuori da lui lo manda sempre via. */
(function () {
  let g = null, sua = false, esce = false, giu = false, visita = '', fatta = '', conta = 0, provata = false, nascosta = 0, ultimo = -1e4, attesa = 0, tMese = 0, tLento = 0, tAvviso = 0, su = null, vera = false;
  const el = (t, x) => Object.assign(document.createElement(t), x), $ = (s) => document.querySelector(s), nudo = (n) => Math.round(n).toLocaleString('it-IT');
  const box = el('div', { id: 'glory' }), tela = el('canvas'), fumetto = el('div', { id: 'gloryDice' }), mano = el('button', { id: 'gloryMano', type: 'button', tabIndex: -1 }), terra = el('div', { className: 'terra' });
  tela.setAttribute('aria-hidden', 'true'); mano.setAttribute('aria-hidden', 'true'); fumetto.setAttribute('role', 'status'); fumetto.append(el('span'), el('i')); terra.dataset.suolo = '50-338'; terra.dataset.base = '1'; box.append(terra, tela, mano, fumetto);

  /** vestito del periodo; Pasqua vince su inverno e primavera */
  function vestito(a, m, d) {
    const n = m * 100 + d, p = pasqua(a), gg = Math.round((Date.UTC(a, m - 1, d) - p) / 864e5);
    if (n >= 1208 || n <= 106) return 'natale'; if (gg >= -7 && gg <= 1) return 'pasqua';
    return n <= 320 ? 'inverno' : n <= 531 ? 'primavera' : n <= 915 ? 'estate' : 'autunno';
  }
  function pasqua(a) {   // Meeus, calendario gregoriano
    const b = a % 19, c = Math.floor(a / 100), d = a % 100, h = (19 * b + c - Math.floor(c / 4) - Math.floor((c - Math.floor((c + 8) / 25) + 1) / 3) + 15) % 30, l = (32 + 2 * (c % 4) + 2 * Math.floor(d / 4) - h - d % 4) % 7, q = h + l - 7 * Math.floor((b + 11 * h + 22 * l) / 451) + 114;
    return Date.UTC(a, Math.floor(q / 31) - 1, q % 31 + 1);
  }
  /** una al giorno: vero solo la prima volta, ricordato sul telefono */
  const giorno = () => { const p = parti(new Date()); return p.a + '-' + p.m + '-' + p.g; };
  function leggi() { try { return JSON.parse(localStorage.getItem('gloryScene') || '{}'); } catch (e) { return {}; } }
  function oggiNo(k) { return leggi()[k] !== giorno(); }
  function segna(k) { const x = leggi(); x[k] = giorno(); try { localStorage.setItem('gloryScene', JSON.stringify(x)); } catch (e) {} }

  const tastiera = () => window.visualViewport && visualViewport.height * visualViewport.scale < innerHeight * .8;
  /** si può cominciare una scena che nessuno ha chiesto? */
  const calma = (foglio, serio) => (serio || conta < 2) && performance.now() - ultimo > 800 && S.inCorso === 0 && !giu && !document.hidden && fogloAperto() === !!foglio && !tastiera() && !/^(INPUT|TEXTAREA|SELECT)$/.test(document.activeElement.nodeName) && !$('.preso') && !(g && g.stato === 'dentro');
  /** Glory si è visto: ora la scena non richiesta conta, e quelle col nome k per oggi sono fatte. apre: era quella dell'apertura */
  function visto(k, apre) { conta++; if (k) segna(k); if (apre) provata = true; }
  /** aspetta un momento calmo, al massimo 20 secondi e solo finché si resta qui */
  function appena(f, serio) {
    clearTimeout(attesa); const qui = S.schermata; let n = 0;
    (function prova() { if (S.schermata !== qui || n++ > 66) return; if (calma(false, serio)) f(); else attesa = setTimeout(prova, 300); })();
  }
  /** guardia: un errore in una scena spegne Glory e basta */
  const cura = (p) => Promise.resolve(p).catch(spegni);
  function spegni() { try { g.chiudi(); } catch (e) {} g = null; box.remove(); window.gloryScena = null; }
  /** la scena: entra se è fuori, scende se il pavimento è sparito, fa, poi se ne va. chiesta: risponde a un gesto · k, apre: vedi visto() */
  function scena(f, o) {
    o = o || {}; if (!g || g.fermo.matches || !g.base()) return; let conto = sua = !o.chiesta; esce = false; const ora = () => { if (conto) { conto = false; visto(o.k, o.apre); } };
    cura(g.fai(async () => {
      if (!o.nudo) { if (g.stato === 'fuori') { const a = g.arriva(); g.fin(() => g.vol).then(ora); await a; } else if (g.vol || g.dietro !== null || !g.suolo || !g.suoli().some((s) => s.e === g.suolo.e)) await g.cade(); }
      ora();
      await f(); if (g.p.y < g.base().y - 8 && !g.suolo) await g.cade(); await g.dopo(); sua = false;
    }));
  }
  /** via subito, senza saluti: lo si chiama quando serve lo schermo */
  function via() {
    if (!g || g.stato === 'fuori' || esce) return; sua = false; esce = true;
    cura(g.fai(async () => {
      const b = g.base(); if (!b) { g.stato = 'fuori'; esce = false; return; }
      if (g.dietro === null) { g.v = 1.8; const s = g.salta(g.p.x, b.y + 95, 14); await g.fin(() => g.vol && g.p.vy > 0); g.dietro = b.y; await s; g.v = g.ritmo; }
      g.stato = 'fuori'; esce = false;
    }));
  }
  /** con «riduci movimento»: solo gli avvisi utili, come testo fermo */
  function avviso(id, x) {
    const b = g && g.base(); if (!b) return false; g.toscano = !!CFG.toscano; g.dice(g.frase(id, x).s); fumetto.style.transform = 'translate(16px,' + (b.y - fumetto.offsetHeight - 14) + 'px)'; fumetto.lastElementChild.style.cssText = 'display:none';
    clearTimeout(tAvviso); tAvviso = setTimeout(() => { if (g) g.zitto(); }, 5000); return true;
  }
  /** scena non richiesta con una frase utile: animata, o ferma con «riduci movimento» */
  function dillo(id, x, k, f, apre) { if (g.fermo.matches) { if (avviso(id, x)) visto(k, apre); } else scena(f || (() => g.recita(id, x)), { k: k, apre: apre }); }
  /** si mette su un elemento con data-suolo, se si vede e se c'è posto sopra; se no resta sulla barra */
  async function posa(e, alto) {
    const s = e && g.suoli().find((q) => q.e === e), b = g.base(); if (!s || s.y < (alto || 170) || s.y > b.y - 4) return false;
    await g.salta((s.a + s.b) / 2, s.y, 40, s); return true;
  }
  /** scende sulla barra, o sale sul messaggio appena comparso, sempre sul tratto vuoto */
  async function aTerra() { const b = g.base(), x = Math.max(b.a, Math.min(b.b, g.p.x)); if (Math.abs(x - g.p.x) < 3 && g.p.y <= b.y + 10) await g.cade(); else await g.salta(x, b.y, 30, b); }
  const visibile = (e) => { if (!e) return false; const r = e.getBoundingClientRect(), b = g.base(); return r.height > 0 && r.top > 60 && r.bottom < (b ? b.y : innerHeight) + 2; };

  // ---------- all'apertura, in Oggi: la prima condizione vera ----------
  function giorniFermi() {   // giorni senza vendite, dalle righe già lette: se manca un dato non si sa, e non si dice
    const co = S.dati.contaOggi, o = S.dati.oggi; if (!co || !co.finoAl || !o || o.daConfermare || co.posta) return 0;
    const p = co.finoAl.split('/').map(Number), q = parti(new Date()), d = Date.UTC(p[1] > q.m ? q.a - 1 : q.a, p[1] - 1, p[0]);
    const reg = Math.round((Date.UTC(q.a, q.m - 1, q.g) - d) / 864e5), ev = (o.eventi || []).filter((e) => e.tipo !== 'arrivo').map((e) => Math.floor((Date.now() - e.t) / 864e5));
    return Math.max(0, Math.min.apply(null, [reg].concat(ev)));
  }
  function apertura() {
    if (S.vista !== 'oggi' || provata) return;
    const n = S.notif.lista.length, fermi = giorniFermi(), libero = S.dati.daSpedire && (S.dati.pacchi || !CFG.conta) && !quantiPacchi(S.dati.daSpedire, S.dati.contaOggi) && !nAnnullati(S.dati.contaOggi) && !$('.altro-oggi a') && !$('.stato-sis.male');
    const davanti = (id, k, o) => dillo(id, o, k, async () => { mano.style.pointerEvents = 'none'; await (id === 'ferme' ? g.bussa('ferme', o) : g.bussa()); }, true), c = $('.campana');
    if (n >= 5 && oggiNo('campana')) dillo('avvisi', { n: n }, 'campana', c && c.getBoundingClientRect().top >= 0 ? () => g.campana(c, n) : null, true);
    else if (fermi >= 5 && oggiNo('ferme')) davanti('ferme', 'ferme', { n: fermi });
    else if (libero && oggiNo('bussa')) davanti('toc', 'bussa');
    else if (g.fermo.matches || Math.random() >= 2 / 3) provata = true;   // niente da dire: due volte su tre fa un giro
    else scena(() => Math.random() < .5 ? g.gag() : g.talpa(), { apre: true });
  }

  // ---------- entrando in una schermata, appena ci sono i dati ----------
  /* Vendite, Magazzino, Annunci e Numeri: la prima volta nella giornata, se c'è qualcosa da dire. Solo conti già sullo schermo o in memoria */
  const quante = (n) => n === 1 ? 'occhi1' : n === 2 ? 'occhio' : 'occhi';
  const vendite = () => S.dati.oggi && (S.dati.contaOggi || !CFG.conta) && (() => {
    const co = S.dati.contaOggi, n = (S.dati.oggi.daConfermare || 0) + nAnnullati(co) + (co ? (co.posta || 0) + (co.feedback || 0) : 0);   // gli stessi numeri delle schede, senza i pacchi
    if (n && oggiNo('vendite')) appena(() => dillo(quante(n), { n: n }, 'vendite'));
  });
  const SCHERMATE = {
    'oggi/': () => S.dati.oggi && S.dati.daSpedire && (S.dati.contaOggi || !CFG.conta) && (() => { if (!provata) appena(apertura); }),
    'vendite/': vendite, 'vendite/spedire': vendite, 'vendite/conferma': vendite, 'vendite/posta': vendite, 'vendite/preventivi': vendite, 'vendite/feedback': vendite,
    'vendite/pacchi': () => S.dati.viaggio && (() => {
      const x = (S.dati.viaggio.arrivo || []).concat(S.dati.viaggio.partenza || []).filter((q) => q.fermo > 20)[0]; if (!x || !oggiNo('fermo')) { const v = vendite(); if (v) v(); return; }
      appena(() => dillo('fermo', { n: x.fermo }, 'fermo', async () => { const c = [...document.querySelectorAll('[data-viaggio]')].find((q) => q.getAttribute('data-viaggio') === x.id), s = c && visibile(c.querySelector('.tit')) && g.suoli().find((q) => q.e === c); if (s && s.y > 170 && s.y < g.base().y - 20) await g.sveglia(c, x.fermo); else await g.recita('fermo', { n: x.fermo }); }));
    }),
    'magazzino/': () => S.listone && (() => {   // il numero della prima scheda di Da ricomprare
      const n = S.listone.pezzi.filter((p) => p.roma === 0 && p.tot != null && !p.raro && ricTipo(p) === 'serie').length; if (n && oggiNo('magazzino')) appena(() => dillo(n === 1 ? 'roma1' : 'roma', { n: n }, 'magazzino'));
    }),
    'annunci/': () => S.dati.programmati && (() => {
      const x = (S.dati.programmati.lista || []).filter((q) => q.provvisoria && new Date(q.inizio) - Date.now() < 7 * 864e5 && new Date(q.inizio) > Date.now()).sort((p, q) => new Date(p.inizio) - new Date(q.inizio))[0]; if (!x || !oggiNo('foto')) return;
      const o = { x: x.titolo.split(' ').slice(0, 3).join(' '), q: quandoGiorno(x.inizio) };
      appena(() => dillo('foto', o, 'foto', async () => { const c = [...document.querySelectorAll('[data-ann]')].find((q) => q.getAttribute('data-ann') === String(x.id)), f = c && c.querySelector('.foto-da-fare'); if (!f || !visibile(f)) return g.recita('foto', o); await posa(c.nextElementSibling && c.nextElementSibling.dataset.suolo ? c.nextElementSibling : null); await g.scatta(f, o); }));
    }),
    'numeri/': () => S.dati.numeri && S.num && (() => { if (oggiNo('numeri')) appena(() => { const x = delMese(); if (x) dillo(x.id, x.o, 'numeri', () => mese(x)); }); }),
    'sistema/': () => S.dati.sistema && !S.dati.sistema.errore && (() => {
      const x = S.dati.sistema, male = x.critici || x.minuti > 180;
      if (male) { appena(() => { const r = $('.ctrl .err'); if (g.fermo.matches) avviso('grave'); else scena(() => g.grave(r && visibile(r) ? r.parentNode : $('.testa .sotto'))); }, true); return; }   // sempre
      if (oggiNo('sistema')) appena(() => { if (!x.avvisi) dillo('ok', {}, 'sistema', async () => { await g.va(g.W / 2, 170); await g.spuntata(); }); else dillo(quante(x.avvisi), { n: x.avvisi }, 'sistema'); });
    }),
    'impostazioni/': () => () => { su = { y: scrollY, dir: 0, volte: 0 }; }
  };

  // ---------- Numeri: il mese aperto o scelto col tocco ----------
  /** cosa dire del mese aperto: { id, o }, o niente se non c'è un confronto */
  function delMese() {
    const m = S.dati.numeri, n = S.num; if (S.vista !== 'numeri' || S.sotto || !m || !n || !n.m || !$('.mesi-bar .on span')) return;
    const l = m.mesi[n.a] || [], x = l[n.m - 1]; if (!x || x.futuro) return;
    const v = x.prof || 0, inCorso = (a, i) => a === m.annoOggi && i + 1 === m.meseOggi, nome = (a, i) => String(m.mesiNomi[i]).toLowerCase() + (a !== n.a ? ' ' + a : ''), altri = [];
    Object.keys(m.mesi).forEach((a) => m.mesi[a].forEach((q, i) => { if (!q.futuro && (q.prof || 0) > 0 && !(+a === n.a && i === n.m - 1)) altri.push({ v: q.prof, n: nome(+a, i), a: +a, i: i }); }));
    const top = altri.slice().sort((p, q) => q.v - p.v)[0]; if (!top) return;
    const finiti = l.filter((q, i) => !q.futuro && !inCorso(n.a, i)).map((q) => q.prof || 0), media = finiti.reduce((p, q) => p + q, 0) / (finiti.length || 1), pa = n.m > 1 ? n.a : n.a - 1, pi = (n.m + 10) % 12, pr = m.mesi[pa] && m.mesi[pa][pi], d = pr ? v - (pr.prof || 0) : null, o = { v: nudo(v), m: pr ? nome(pa, pi) : '', d: d === null ? '' : nudo(Math.abs(d)) };
    let id; if (v > top.v) id = 'record'; else if (inCorso(n.a, n.m - 1)) { id = 'sfida'; o.d = nudo(top.v - v); o.m = top.n; } else if (v < media * .4) id = 'fiacco'; else if (d === null) return; else id = d > 0 ? 'bene' : v > media ? 'benino' : 'calo';
    if (id === 'bene' && Math.round(d) === 0) return; return { id: id, o: o };
  }
  async function mese(x) { await posa($('.mesi-bar .on span'), 150); if (!x || x.id === 'record') { g.corona = !!x; await g.gir(); } if (x) await g.recita(x.id, x.o); g.corona = false; }

  /** la finestra aperta diventa il pavimento, finché dura la scena */
  function sulFoglio(f, chiesta, k) {
    const d = ($('#foglio .sch-piede') || $('#foglio')).dataset; Object.assign(d, { pannello: '1', base: '1', fisso: '1', suolo: '50-338' });
    if (!g.base()) { sgombra(); return; }
    scena(async () => { await f(); }, { chiesta: chiesta, k: k });
  }
  function sgombra() { [$('#foglio'), $('#foglio .sch-piede')].forEach((f) => { if (f) ['pannello', 'base', 'fisso', 'suolo'].forEach((k) => { delete f.dataset[k]; }); }); }

  const EVENTI = {
    /** dopo ogni disegno: x = vero se la schermata è cambiata */
    disegno(x) {
      if (x) { if (g.fermo.matches) { clearTimeout(tAvviso); g.zitto(); } visita = S.schermata; fatta = ''; su = null; clearTimeout(attesa); g.taglia = S.vista === 'numeri' ? .62 : 1; if (g.stato === 'dentro' && !esce) { if (sua || g.puntato) via(); else scena(async () => {}, { chiesta: true }); } }
      const f = SCHERMATE[S.vista + '/' + (S.vista === 'annunci' && S.sotto === 'programmati' ? '' : S.sotto || '')]; if (!f || fatta === visita || fogloAperto()) return;
      const h = f(); if (h) { fatta = visita; h(); }
    },
    /** «Spedito» toccato. x = { carta, esito: promessa, fuori, vuoto } di spinta(): Glory arriva, aspetta puntellato e la porta fuori lui */
    spedizione(x) {
      let ok = false; x.esito.then((v) => { ok = v; }); x.tiene = () => !!g && g.puntato === x.carta;
      scena(async () => {
        vera = true; const p = g.spedizione(x.carta, x.esito, x.fuori); vera = false;   // il pavimento è la barra, anche col messaggio del pacco di prima ancora aperto
        if (!await p) { const n = g.gen; await x.esito; if (n !== g.gen) return new Promise(() => {}); g.parti(); if (g.stato === 'fuori') await g.arriva(); await g.gesto(ok ? 'applauso' : 'vuote', 1); }   // carta mezza fuori dallo schermo: esce da sola, lui compare lo stesso
        await aTerra(); if (ok && x.vuoto) await g.festa();
      }, { chiesta: true, nudo: true });
    },
    via() { via(); },
    /** arrivo caricato (vero) o vendita scalata: il pacco vola nel Magazzino, o ne esce */
    mosso(x) { setTimeout(() => { const t = $('.tabbar [data-tab="magazzino"]'); if (g) scena(async () => { if (!t || !t.offsetHeight) await g.gir(); else if (x) await g.manda(t); else await g.mangia(t); await g.gesto('applauso', .8); }, { chiesta: true }); }, 450); },
    annulla() { scena(() => g.recita('annulla'), { chiesta: true }); },
    mese() { clearTimeout(tMese); tMese = setTimeout(function fermo() { if (giu) { tMese = setTimeout(fermo, 200); return; } if (S.vista !== 'numeri' || S.sotto) return; const x = delMese(); scena(() => mese(x), { chiesta: true }); }, 350); },   // senza un confronto: solo una giravolta
    /** scheda di un pezzo riaperta con un numero diverso. x = { d, zero, k } */
    pezzo(x) {
      setTimeout(() => { const n = [...document.querySelectorAll('#foglio [data-cifre]')].find((q) => q.getAttribute('data-cifre') === x.k); if (!g || !n || !fogloAperto()) return;
        sulFoglio(async () => { if (x.d > 0) await g.manda(n); else await g.mangia(n); if (x.zero) await g.recita('finito', { l: x.zero }); }, true); }, 320);
    },
    /** finestra aperta (titolo) o chiusa (''): dopo 60 secondi in Registra senza scrivere né dettare */
    foglio(t) {
      clearTimeout(tLento); if (!t) { sgombra(); if (g.stato === 'dentro' && !esce) { if (sua) via(); else scena(async () => {}, { chiesta: true }); } return; }
      if (sua || g.stato === 'dentro') via();
      if (t === 'Registra' && oggiNo('lento')) tLento = setTimeout(() => { const c = $('#regTesto'); if (!c || c.value || conta > 1 || S.foglio !== 'Registra' || !calma(true) && document.activeElement !== c || tastiera() || S.inCorso) return; if (!g.fermo.matches) sulFoglio(() => g.recita('lento'), false, 'lento'); }, 60000);
    },
    scritto() { clearTimeout(tLento); },
    /** interruttore della modalità toscana */
    patto(si) { frasi(); g.voluto = si; if (g.fermo.matches) avviso(si ? 'patto' : 'educato'); else scena(async () => { mano.style.pointerEvents = 'none'; await g.patto(si); }, { chiesta: true }); },
    pulisci() { g.toscane = null; g.voluto = g.toscano = false; via(); }
  };
  function frasi() { g.toscane = leggiFrasiSalvate(); }

  // ---------- dito ----------
  addEventListener('pointerdown', () => { giu = true; }, { capture: true, passive: true });
  ['pointerup', 'pointercancel'].forEach((t) => addEventListener(t, () => { giu = false; }, { capture: true, passive: true }));
  /** un tocco lo manda sempre via; solo in Numeri, sui mesi, resta: la frase nuova prende il posto della vecchia */
  document.addEventListener('click', (e) => { if (!g || box.contains(e.target) || !e.target.closest) return; ultimo = performance.now(); su = null; if (g.fermo.matches) g.zitto(); if (!e.target.closest('.mesi-bar, .periodo')) via(); }, true);
  addEventListener('scroll', () => {
    if (!g) return; if (sua && giu) via();
    if (!su || S.vista !== 'impostazioni') return; const d = scrollY - su.y; if (Math.abs(d) < 120) return; su.y = scrollY; const q = Math.sign(d); if (q !== su.dir) { su.dir = q; su.volte++; }
    if (su.volte >= 4 && q < 0 && scrollY < 60 && oggiNo('cerca')) { su = null; appena(() => { const c = $('#qImp'); if (c && visibile(c)) dillo('cerca', {}, 'cerca', async () => { g.sotto = 0; await g.indica(c, g.frase('cerca').s); }); }); }
  }, { passive: true });
  document.addEventListener('visibilitychange', () => { if (document.hidden) nascosta = Date.now(); else if (nascosta && Date.now() - nascosta > 18e5) { conta = 0; provata = false; fatta = ''; } });   // tornarci dopo mezz'ora vale come riaprirla
  /** i tocchi passano alla pagina: se sotto Glory c'è un comando, vince il comando */
  function sottoGlory() {
    if (!g || g.stato !== 'dentro' || g.preso) return; const r = mano.getBoundingClientRect(); if (g.m.vicino.v > 1.3) { mano.style.pointerEvents = 'none'; return; }
    const c = [.02, .5, .98].flatMap((x) => [.02, .5, .98].map((y) => [x, y])).some((q) => document.elementsFromPoint(r.left + r.width * q[0], r.top + r.height * q[1]).some((e) => !box.contains(e) && e.closest('button, a, input, select, textarea, summary, label, [onclick]:not(.velo)')));
    mano.style.pointerEvents = c ? 'none' : '';
  }

  document.body.appendChild(box);
  Object.assign(Glory.FRASI, { roma1: [['A Roma manca un personaggio. Lo ricompriamo?', 'visiera']], roma: [['A Roma mancano {n} personaggi. Li ricompriamo?', 'visiera']] });
  Glory.FRASI.occhi1 = [['Una cosa da guardare. Con calma, ma guardala.', 'conta']];   // «1 cose» no
  g = new Glory({ tela: tela, fumetto: fumetto, mano: mano, scena: box, radice: document.body });
  const gira = g.gira; let passi = 0; g.gira = (n) => { try { if (passi++ % 8 === 0) sottoGlory(); gira(n); } catch (e) { spegni(); } };
  { const base = g.base.bind(g), t = $('#toast'); g.base = () => { if (!vera && !g.puntato && t.classList.contains('su') && !fogloAperto()) { const r = t.getBoundingClientRect(); if (r.height && r.top > 90) return { e: t, y: r.top, a: 50 * g.W / 390, b: 250 * g.W / 390, h: r.height }; } return base(); }; }   // col messaggio aperto sta in piedi lì sopra, non davanti
  { const v = g.vibra.bind(g), l = g.lascia.bind(g);
    g.vibra = (x) => { if (!g.puntato) v(x); };   // nella spinta vale la vibrazione della conferma: due insieme si tagliano
    g.lascia = (subito) => { const f = !g.uscita && g.fuori; l(subito); if (f) f(); }; }   // interrotto prima di spingere: l'app non aspetta il secondo di riserva
  const p = parti(new Date()); g.vestito = vestito(p.a, p.m, p.g); frasi(); g.voluto = g.toscano = !!CFG.toscano; if (S.vista === 'numeri') g.taglia = .62;
  window.gloryScena = (che, x) => { try { if (g) EVENTI[che](x); } catch (e) { spegni(); } };
  window.gloryProva = { vestito: vestito, motore: () => g, riapri: () => { conta = 0; provata = false; fatta = ''; }, zero: () => { gloryProva.riapri(); esce = false; ultimo = -1e4; localStorage.removeItem('gloryScene'); clearTimeout(attesa); if (g.stato !== 'fuori') { g.fai(async () => {}); g.vol = false; g.suolo = null; g.stato = 'fuori'; } } };   // per le prove
  visita = S.schermata; EVENTI.disegno(false);
})();
