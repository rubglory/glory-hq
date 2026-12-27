// Glory. Un solo canvas sopra la pagina, nessuna libreria. Disegna solo mentre è in scena.
// new Glory({ tela, fumetto, mano, scena }): canvas, fumetto, pulsante invisibile che lo segue, contenitore.
// Dove può stare in piedi: elementi con data-suolo="xMin-xMax" (bordo superiore).
class Glory {
  constructor(o) {
    Object.assign(this, o); this.radice = o.radice || this.scena;
    this.c = this.tela.getContext('2d'); this.sp = document.createElement('canvas'); this.k = this.sp.getContext('2d');
    const S = (v, r, d) => ({ v, t: v, w: 0, r, d });
    // molle: valore, traguardo, velocità, rigidità, smorzamento
    this.m = { gira: S(0, 90, 14), alza: S(.2, 90, 13), piega: S(0, 110, 11), molla: S(1, 340, 15), vicino: S(1, 60, 11), ox: S(0, 120, 17), oy: S(0, 120, 17), riso: S(.7, 160, 20), bocca: S(0, 260, 22), alette: S(.2, 190, 9), testa: S(0, 90, 7), ciglia: S(0, 180, 18), siede: S(0, 120, 16), sx: S(8, 150, 15), sy: S(20, 150, 15), sz: S(2, 150, 15), dx: S(8, 150, 15), dy: S(20, 150, 15), dz: S(2, 150, 15) };
    this.p = { x: 200, y: 0, vx: 0, vy: 0 }; this.fase = 0; this.passo = 0; this.t = 0; this.gen = 0; this.att = []; this.pol = []; this.posa = 'riposo';
    this.batti = 2; this.chiusi = 0; this.vestito = ''; this.stato = 'fuori'; this.dietro = null; this.vol = false; this.suolo = null; this.mira = null; this.giro = 0; this.onde = [];
    this.fermo = matchMedia('(prefers-reduced-motion: reduce)'); this.giu = this.giu.bind(this); this.muovi = this.muovi.bind(this); this.su = this.su.bind(this); this.gira = this.gira.bind(this);
    this.mano.addEventListener('pointerdown', this.giu); this.radice.addEventListener('pointermove', this.muovi); this.radice.addEventListener('pointerup', this.su); this.radice.addEventListener('pointercancel', this.su);
    this.turno = {}; this.toscano = false; this.dita = this.occhi = ''; this.buio = 0; this.taglia = 1; this.v = this.ritmo = 1.25; this.oss = new IntersectionObserver((e) => { this.visto = e[0].isIntersecting; this.parti(); }); this.oss.observe(this.tela); this.visto = true;
  }
  chiudi() { this.gen++; cancelAnimationFrame(this.raf); this.raf = 0; this.oss.disconnect(); this.mano.removeEventListener('pointerdown', this.giu); this.radice.removeEventListener('pointermove', this.muovi); this.radice.removeEventListener('pointerup', this.su); this.radice.removeEventListener('pointercancel', this.su); }
  get W() { return this.scena.offsetWidth; }
  dentroX(x, m = 48) { return Math.max(m, Math.min(this.W - m - 4, x)); }
  vibra(v) { try { navigator.vibrate && navigator.vibrate(v); } catch (e) {} }
  // misure nella scena, anche se la pagina è ingrandita
  mis(e) { const a = this.scena.getBoundingClientRect(), b = e.getBoundingClientRect(), z = a.width / this.scena.offsetWidth || 1; return { x: (b.left - a.left) / z, y: (b.top - a.top) / z, w: b.width / z, h: b.height / z, z }; }
  punto(e) { const a = this.scena.getBoundingClientRect(), z = a.width / this.scena.offsetWidth || 1; return { x: (e.clientX - a.left) / z, y: (e.clientY - a.top) / z }; }
  // frase e gesto: a turno, così non ripete sempre la stessa
  frase(id, o = {}) { const l = Glory.FRASI[id], i = this.turno[id] = ((this.turno[id] === undefined ? -1 : this.turno[id]) + 1) % l.length, t = this.toscano && this.toscane && this.toscane[id]; return { s: String((t && t[i]) || l[i][0]).replace(/\{(\w+)\}/g, (_, k) => o[k]), g: l[i][1] }; }
  tempo(s) { return 1 + s.length * .045; }
  async recita(id, o) { const f = this.frase(id, o); this.dice(f.s); await this.gesto(f.g, this.tempo(f.s)); this.zitto(); }
  async gesto(g, n) {
    const m = this.m, L = (x) => this.leggi(x);
    if (g === 'vuote') { this.posa = 'vuote'; m.ciglia.t = .8; m.riso.t = -.4; m.alette.t = .1; for (let i = 0; i < 3; i++) { m.molla.w = -2; await L(n / 3); } }
    else if (g === 'spalle') { m.ciglia.t = .5; for (let i = 0; i < 2; i++) { this.posa = 'vuote'; m.molla.t = 1.07; await L(n * .3); this.posa = 'riposo'; m.molla.t = 1; await L(n * .2); } }
    else if (g === 'soffitto') { this.posa = 'conserte'; await L(n * .4); this.lidi = .35; this.mira = { x: this.p.x + 40, y: this.p.y - 400 }; m.alza.t = -.1; this.fischia = 1; await L(n * .6); this.fischia = 0; }
    else if (g === 'visiera') { this.posa = 'visiera'; this.guarda(-.8); m.ciglia.t = .4; await L(n / 2); this.guarda(.8); await L(n / 2); }
    else if (g === 'conta') { this.posa = 'indicagiu'; this.lidi = .4; m.ciglia.t = -.3; await L(n); }
    else if (g === 'orologio' || g === 'pollice' || g === 'fuori') { this.lidi = g === 'fuori' ? 0 : .5; this.batte = 1; this.posa = g === 'orologio' ? 'orologio' : 'pollice'; m.riso.t = g === 'fuori' ? 1 : -.25; m.piega.t = -.07; this.guarda(-.35); await L(n); }
    else if (g === 'pigna') { this.posa = 'pigna'; this.dita = 'pigna'; m.ciglia.t = -.7; m.riso.t = -.3; m.piega.t = .08; await L(n); }
    else if (g === 'due') { this.posa = 'due'; this.dita = 'due'; m.ciglia.t = -.4; m.riso.t = .3; for (let i = 0; i < 2; i++) { m.dz.t = 34; m.molla.w = -2; await L(n * .28); } this.posa = 'scaccia'; this.dita = ''; await L(n * .44); }
    else if (g === 'palmo') { m.riso.t = -.4; await L(n * .3); this.posa = 'palmo'; this.chiusi = 1; m.piega.t = .12; m.molla.w = -2; await L(n * .5); this.chiusi = 0; this.lidi = .4; await L(n * .2); }
    else if (g === 'scaccia') { this.posa = 'scaccia'; m.ciglia.t = -.8; m.riso.t = -.4; this.guarda(.4); await L(n); }
    else if (g === 'fragile') { this.guarda(-.95); this.posa = 'etichetta'; m.ciglia.t = -.7; m.riso.t = -.3; m.vicino.t = 1.7; await L(n); m.vicino.t = this.taglia; }
    else if (g === 'bevuto') { this.posa = 'bevuto'; this.dita = 'pollice'; m.ciglia.t = .3; this.guarda(-.3); for (let i = 0; i < 3; i++) { m.piega.t = -.22; await L(n * .17); m.piega.t = 0; await L(n * .1); } this.dita = ''; this.posa = 'tempia'; this.lidi = .4; await L(n * .19); }
    else if (g === 'euro') { this.occhi = 'euro'; this.posa = 'mani'; m.riso.t = 1; m.bocca.t = .5; for (let i = 0; i < 4; i++) { m.molla.w = -3; await L(n / 4); } }
    else if (g === 'occhiali') { this.occhialiSu(); await L(n); }
    else if (g === 'conserte') { this.posa = 'conserte'; m.ciglia.t = -.7; m.riso.t = -.1; m.piega.t = .09; await L(n * .7); m.riso.t = .8; await L(n * .3); }
    else if (g === 'applauso') { this.posa = 'applauso'; m.riso.t = 1; this.occhi = 'riso'; for (let i = 0; i < 5; i++) { m.molla.w = -2.5; await L(n / 5); } }
    else if (g === 'risata') { await L(n * .4); await this.risata(n * .6 / .16); }
    else await L(n);
    this.quieto();
  }
  quieto() { const m = this.m; this.posa = 'riposo'; this.lidi = this.batte = this.chiusi = this.occhiali = this.fischia = 0; this.dita = this.occhi = ''; this.mira = null; m.ciglia.t = m.bocca.t = m.piega.t = 0; m.riso.t = .7; m.alza.t = m.alette.t = .2; m.molla.t = 1; this.guarda(0); }
  async risata(n = 9) { const m = this.m; this.occhi = 'riso'; this.posa = 'pancia'; m.riso.t = 1; for (let i = 0; i < n; i++) { m.bocca.t = i % 2 ? 1 : .55; m.molla.w = -3.4; m.piega.t = i % 2 ? .13 : -.1; if (i % 2) this.pol.push({ x: this.p.x + (i % 4 > 1 ? 28 : -28) * m.vicino.v, y: this.p.y - 50 * m.vicino.v, vx: (i % 4 > 1 ? 70 : -70), vy: -70, g: 420, l: .55, t: 0, r: 3, c: '#8CC4FF' }); await this.leggi(.13); } }
  suoli() { const f = this.radice.querySelector('[data-pannello]'), k = this.W / 390, H = this.scena.offsetHeight; return [...(f ? [f] : this.radice.querySelectorAll('[data-suolo]'))].map((e) => { const r = this.mis(e), c = r.x + r.w / 2, [a, b] = e.dataset.suolo === 'centro' ? [c, c] : e.dataset.suolo.split('-').map((n) => n * k); return { e, y: r.y, a, b, h: r.h }; }).filter((s) => s.h > 0 && s.y > 90 && s.y < H && s.a <= this.W); }
  base() { return this.suoli().find((s) => s.e.dataset.base !== undefined); }

  // ---- azioni: ognuna finisce quando il movimento è finito; una nuova sequenza ferma la vecchia
  aspetta(s) { return this.fin(() => (s -= this.dt) <= 0); }
  fin(f) { const g = this.gen; return new Promise((r) => this.att.push({ f, r, g })); }
  async fai(f) { this.lascia(true); this.gen++; this.att = []; this.posa = 'riposo'; this.passo = 0; this.chiusi = 0; this.m.siede.t = 0; this.m.piega.t = 0; this.m.vicino.t = this.taglia; this.m.molla.t = 1; this.v = this.ritmo; this.pacco = null; if (this.voluto !== undefined) this.toscano = this.voluto; this.dita = this.occhi = ''; this.cupo = this.fischia = this.ghigno = this.serio = this.lingua = this.lidi = this.batte = this.spunta = this.sotto = this.occhiali = 0; this.pende = null; this.talpe = 0; this.oggetto = ''; this.corona = false; this.schiaccia = this.stordito = this.trema = this.cam = this.avanti = this.sonno = 0; this.rendi(); this.m.alza.t = this.m.alette.t = .2; this.colpo = 0; this.m.bocca.t = 0; this.m.ciglia.t = 0; this.m.riso.t = .7; this.m.gira.t = Math.round(this.m.gira.t / 6.2832) * 6.2832; this.mira = null; this.zitto(); this.parti(); await f(); }
  leggi(s) { return this.aspetta(s * this.v); }
  dice(s) { this.fumetto.firstElementChild.textContent = s; this.fumetto.style.opacity = 1; this.fumetto.style.visibility = 'visible'; this.parla = Math.min(1.6, s.length * .045); }
  zitto() { this.fumetto.style.opacity = 0; this.fumetto.style.visibility = 'hidden'; this.parla = 0; }
  guarda(x) { this.m.gira.t = this.giro * 6.2832 + x; }
  async va(x, v = 92) {
    const d = Math.sign(x - this.p.x); if (!d || Math.abs(x - this.p.x) < 3) return;
    this.guarda(d * 1.02); this.passo = v * d; this.m.piega.t = d * v / 1500;
    await this.fin(() => (x - this.p.x) * d <= 0); this.p.x = x; this.passo = 0; this.m.piega.t = 0; this.guarda(0);
  }
  async salta(x, y, su = 46, suolo = null) {
    const dx = x - this.p.x; if (Math.abs(dx) > 20) this.guarda(Math.sign(dx) * .7);
    this.m.molla.t = .7; this.m.alette.t = 0; await this.aspetta(.15); this.m.molla.t = 1; this.m.molla.w = 5;
    const G = 1500, h = Math.max(su, this.p.y - y + su), a = Math.sqrt(2 * h / G), b = Math.sqrt(2 * Math.max(4, h - (this.p.y - y)) / G);
    this.p.vy = -G * a; this.p.vx = dx / (a + b); this.vol = true; this.posa = 'su'; this.arr = y; this.suolo = null; this.m.alette.t = .9;
    await this.fin(() => !this.vol); this.p.x = x; this.suolo = suolo; this.posa = 'riposo'; this.m.alette.t = .2; this.guarda(0); await this.aspetta(.12);
  }
  atterra(v) { this.vol = false; this.p.y = this.arr; this.p.vy = this.p.vx = 0; this.m.molla.w = -Math.min(9, 2.5 + v / 130); this.m.testa.w += 5; const e = this.suoli().find((q) => Math.abs(q.y - this.arr) < 3 && q.e.dataset.fisso === undefined); if (e && v > 200) { const o = e.e.dataset.base !== undefined ? [...e.e.querySelectorAll('svg')].sort((a, b) => Math.abs(this.mis(a).x + 11 - this.p.x) - Math.abs(this.mis(b).x + 11 - this.p.x))[0] : e.e; o && o.animate([{ translate: '0 0' }, { translate: o === e.e ? '0 3px' : '0 -7px' }, { translate: '0 0' }], { duration: 240, easing: 'ease-out' }); } for (let i = 0; i < 7; i++) this.pol.push({ x: this.p.x + (Math.random() - .5) * 30, y: this.p.y - 2, vx: (Math.random() - .5) * 130, vy: -Math.random() * 45, g: 90, l: .45, t: 0, r: 2 + Math.random() * 2.5, c: '#AFA698' }); }
  async gir() { this.m.molla.t = .8; await this.aspetta(.14); this.m.molla.t = 1; this.giro++; this.guarda(0); this.posa = 'su'; await this.aspetta(.75); this.posa = 'riposo'; }

  async arriva() {
    const b = this.base(); if (!b) return; this.stato = 'dentro'; this.vol = false; this.suolo = null;
    if (this.fermo.matches) { this.suolo = b; this.p.x = this.W - 70; this.p.y = b.y; this.dietro = null; return; }
    // prima due occhi che sbirciano dietro la barra, poi salta fuori
    this.p.x = this.W - 90; this.p.y = b.y + 112; this.dietro = b.y; this.m.alette.t = .8;
    for (const [f, t] of [[34, .32], [34, .3], [84, .16]]) { const y0 = this.p.y, y1 = b.y + f; let q = 0; await this.fin(() => { q = Math.min(1, q + this.dt * 6.5); this.p.y = y0 + (y1 - y0) * q * q * (3 - 2 * q); return q >= 1; }); this.guarda(f === 34 ? (t === .32 ? -.6 : .5) : 0); await this.aspetta(t); }
     const s = this.salta(this.W - 90, b.y, 74, b); await this.fin(() => this.p.vy > 0); this.dietro = null; await s;
  }
  async via() { if (this.stato === 'fuori') return; this.zitto(); const b = this.base(); if (Math.random() < .5) await this.linguaccia(.7); else await this.saluta(.7); if (this.p.y < b.y - 8) await this.salta(this.p.x, b.y, 20, b); const s = this.salta(this.p.x, b.y + 95, 52); await this.fin(() => this.vol && this.p.vy > 0); this.dietro = b.y; await s; this.stato = 'fuori'; }
  async saluta(n = 1.5) { this.posa = 'saluta'; this.m.riso.t = 1; this.m.piega.t = -.09; this.m.alette.t = .9; await this.aspetta(n); this.m.piega.t = 0; this.posa = 'riposo'; this.m.alette.t = .2; }

  async linguaccia(n = .9) { this.lingua = 1; this.posa = 'orecchie'; this.m.riso.t = 1; this.m.ciglia.t = -.5; this.m.piega.t = .14; this.m.alette.t = 1.1; await this.aspetta(n / 2); this.m.piega.t = -.14; await this.aspetta(n / 2); this.lingua = 0; this.m.piega.t = this.m.ciglia.t = 0; this.m.alette.t = .2; this.posa = 'riposo'; }
  // spunta da un punto e dall'altro con la lingua fuori; se lo tocchi in tempo l'hai preso
  async talpa(n = 4) {
    const b = this.base(); if (this.dietro === null || this.p.y < b.y + 60) { const q = this.salta(this.p.x, b.y + 105, 34); await this.fin(() => this.vol && this.p.vy > 0); this.dietro = b.y; await q; }
    this.suolo = null; this.talpe = 1; let x = this.p.x; const muovi = async (a, v) => { const y0 = this.p.y; let q = 0; await this.fin(() => { q = Math.min(1, q + this.dt * v); this.p.y = y0 + (a - y0) * (1 - (1 - q) * (1 - q)); return q >= 1; }); };
    for (let i = 0; i < n; i++) { let k; do k = 60 + Math.random() * (this.W - 120); while (Math.abs(k - x) < 80); x = this.p.x = k; this.dietro = b.y; this.lingua = 1; this.posa = 'orecchie'; this.m.riso.t = 1; this.m.piega.t = i % 2 ? .16 : -.16; await muovi(b.y + 14, 7); await this.aspetta(.5); await muovi(b.y + 112, 8); this.lingua = 0; await this.aspetta(.15); }
    this.talpe = 0; this.m.piega.t = 0; this.posa = 'riposo'; this.stato = 'fuori';
  }
  // si appende alla campanella e la fa suonare
  async campana(el, n) {
    const f = this.frase('avvisi', { n });
    const r = this.mis(el), x = r.x + r.w / 2, y = r.y + r.h + 58, b = this.base(); if (this.suolo !== b && this.p.y < b.y - 8) await this.cade(); await this.va(Math.max(60, x - 40), 230);
    await this.salta(x, y, 14); this.pende = { el, y }; this.posa = 'appeso'; this.vol = false; this.suolo = null; this.sotto = 1; this.dice(f.s); el.style.transformOrigin = '50% 15%';
    for (let i = 0; i < 7; i++) { this.m.piega.t = i % 2 ? .3 : -.3; this.vibra(10); el.animate([{ rotate: (i % 2 ? -18 : 18) + 'deg' }, { rotate: (i % 2 ? 18 : -18) + 'deg' }], { duration: 230, easing: 'ease-in-out' }); await this.aspetta(.29); }
    this.m.piega.t = 0; await this.leggi(1.2); this.pende = null; this.zitto(); await this.cade();
  }
  // giravolta e diventa una spunta verde, poi torna lui
  async spuntata() { this.m.molla.t = .6; await this.aspetta(.16); this.m.molla.t = 1; this.giro += 2; this.guarda(0); await this.aspetta(.3); this.soffio('#7FD6A0'); this.spunta = 1; this.m.molla.w = 6; this.vibra(20); await this.aspetta(.45); this.dice(this.frase('ok').s); await this.leggi(2.1); this.zitto(); this.giro += 1; this.guarda(0); await this.aspetta(.22); this.soffio('#F7A416'); this.spunta = 0; this.m.molla.w = 5; await this.aspetta(.3); if (this.toscano) { this.posa = 'sbadiglia'; this.m.bocca.t = .9; this.chiusi = 1; await this.aspetta(.8); this.quieto(); } }
  soffio(c) { for (let i = 0; i < 16; i++) { const a = i / 16 * 6.283; this.pol.push({ x: this.p.x + Math.cos(a) * 20, y: this.p.y - 38 + Math.sin(a) * 22, vx: Math.cos(a) * 130, vy: Math.sin(a) * 130, g: 0, l: .4, t: 0, r: 4.5, c }); } }
  // niente scherzi quando è serio
  async grave(el) { this.guarda(0); this.posa = 'mani_testa'; this.m.ciglia.t = 1; this.m.riso.t = -1; this.m.alette.t = 0; await this.aspetta(.45); this.serio = 1; this.vibra([60, 80, 60]); this.m.ciglia.t = 1; await this.aspetta(.25); this.rosso = this.toscano; await this.indica(el, this.frase('grave').s, 4); this.rosso = 0; this.m.riso.t = .7; this.m.ciglia.t = 0; this.serio = 0; await this.aspetta(.3); }
  occhialiSu() { this.occhiali = 1; this.cadeOcc = 1; this.posa = 'conserte'; this.m.riso.t = .9; }
  async spalle(n = 1.1) { this.giro += .5; this.guarda(0); this.posa = 'conserte'; await this.aspetta(n); this.guarda(-.5); this.m.ciglia.t = -.6; await this.aspetta(.4); this.giro += .5; this.guarda(0); this.m.ciglia.t = 0; this.posa = 'riposo'; await this.aspetta(.3); }
  // il pavimento sparisce (cambio pagina): cade sulla barra
  async cade() { const b = this.base(); this.pende = null; if (this.p.y > b.y + 10) return this.arriva(); this.dietro = null; if (this.p.y >= b.y - 3) { this.vol = false; this.p.y = b.y; this.suolo = b; return; } this.suolo = null; this.arr = b.y; this.p.x = this.dentroX(this.p.x); this.p.vx = 0; this.p.vy = -120; this.vol = true; this.posa = 'su'; this.m.ciglia.t = .8; this.m.bocca.t = .7; await this.fin(() => !this.vol); this.suolo = b; this.posa = 'riposo'; this.m.ciglia.t = this.m.bocca.t = 0; }
  // prende qualcosa dalla pagina, scappa, poi lo rende
  async ruba(el, x1) { const r = this.mis(el), s = this.suolo; await this.va(r.x + r.w + 24, 150); this.guarda(-1); this.posa = 'prende'; await this.aspetta(.22); this.preda = { el, x: r.x + r.w / 2, y: r.y + r.h / 2 }; this.vibra(12); this.posa = 'porta'; this.m.riso.t = 1; this.m.ciglia.t = -.5; await this.va(x1, 210); this.lingua = 1; await this.aspetta(1); this.lingua = 0; this.m.ciglia.t = 0; await this.va(r.x + r.w + 24, 170); this.rendi(); this.posa = 'mani'; await this.aspetta(.4); this.posa = 'riposo'; }
  rendi() { if (this.finta) { this.finta.style.backgroundImage = ''; this.finta.firstElementChild.style.opacity = ''; this.finta = null; } const q = this.preda; if (!q) return; this.preda = null; const da = q.el.style.translate; q.el.style.translate = ''; q.el.animate([{ translate: da }, { translate: '0 0' }], { duration: 220, easing: 'cubic-bezier(.3,1.5,.5,1)' }); }
  // un pacchetto che vola da un punto all'altro
  async lancia(a, b, t = .42) { this.pacco = { a, b, t: 0, d: t }; await this.fin(() => (this.pacco.t += this.dt) >= t); this.pacco = null; }
  async manda(el) { const b = this.base(), r = this.mis(el); if (this.suolo !== b && this.p.y < b.y - 5) await this.salta(this.p.x, b.y, 20, b); this.oggetto = 'pacco'; this.posa = 'regge'; this.guarda(-.5); this.m.molla.t = .85; await this.aspetta(.16); this.m.molla.t = 1; this.m.molla.w = 4; this.posa = 'su'; this.oggetto = ''; await this.lancia({ x: this.p.x, y: this.p.y - 85 }, { x: r.x + r.w / 2, y: r.y + r.h / 2 }); }
  async mangia(el) { const r = this.mis(el); this.m.alette.t = 1.7; this.m.bocca.t = .7; this.posa = 'su'; await this.lancia({ x: r.x + r.w / 2, y: r.y + r.h / 2 }, { x: this.p.x, y: this.p.y - 72 }); this.m.alette.t = .1; this.m.bocca.t = 0; this.m.molla.w = -6; this.posa = 'mani'; await this.aspetta(.55); this.posa = 'riposo'; }
  async scatta(el, o) { this.oggetto = 'foto'; this.posa = 'foto'; await this.aspetta(.45); this.lampo = 1; this.vibra([15, 40, 25]); this.oggetto = ''; this.lingua = 1; this.m.ciglia.t = -.4; this.guarda(0); this.posa = 'orecchie'; await this.aspetta(.12); if (el) { this.finta = el; this.ritratto(el); el.firstElementChild.style.opacity = 0; } await this.aspetta(.3); this.lingua = 0; this.m.ciglia.t = 0; this.posa = 'riposo'; await this.recita('foto', o); this.rendi(); }
  ritratto(el) { const q = document.createElement('canvas'); q.width = q.height = 144; const k = q.getContext('2d'); k.fillStyle = '#7FB8E8'; k.fillRect(0, 0, 144, 144); k.translate(72, 150); k.scale(1.75, 1.75); this.corpo(k); el.style.backgroundImage = `url(${q.toDataURL()})`; el.style.backgroundSize = 'cover'; }
  // salta sopra una riga e la fa tremare
  async sveglia(el, n) { const u = this.suoli().find((q) => q.e === el), x = Math.min(u.b, u.a + 30); await this.salta(x, u.y, 40, u); this.m.ciglia.t = -.6; for (let i = 0; i < 3; i++) { await this.salta(x, u.y, 26, u); this.m.ciglia.t = -.6; el.animate([{ translate: '0 7px', rotate: '.8deg' }, { translate: '0 -4px', rotate: '-.6deg' }, { translate: '0 2px' }, { translate: '0 0' }], { duration: 230 }); this.vibra(14); } this.m.ciglia.t = 0; await this.recita('fermo', { n }); }

  async avvicina(z = 2.75) {
    const b = this.base(); if (this.p.y < b.y - 5) await this.salta(this.p.x, b.y, 24, b); await this.va(this.W / 2, 220);
    this.suolo = null; let q = 0; this.avanti = 1; await this.fin(() => { q = Math.min(1, q + this.dt / .8); const e = q * q * (3 - 2 * q); this.m.vicino.t = this.m.vicino.v = this.taglia + e * (z - this.taglia); this.m.vicino.w = 0; this.p.y = b.y + e * 22; this.fase += this.dt * 10; this.cam = 1; return q >= 1; }); this.cam = 0; this.m.alza.t = .06;
  }
  async allontana() { const b = this.base(), z = this.m.vicino.v, y0 = this.p.y; this.m.alza.t = .2; let q = 0; await this.fin(() => { q = Math.min(1, q + this.dt / .5); const e = q * q * (3 - 2 * q); this.m.vicino.t = this.m.vicino.v = z - e * (z - this.taglia); this.m.vicino.w = 0; this.p.y = y0 + (b.y - y0) * e; this.fase -= this.dt * 12; this.cam = 1; return q >= 1; }); this.cam = 0; this.avanti = 0; this.suolo = b; this.p.y = b.y; }
  // viene verso il vetro, bussa, ci schiaccia la faccia
  async bussa(dopo, o) {
    await this.avvicina(); this.m.ciglia.t = .4; this.posa = 'bussa'; await this.aspetta(.25);
    for (let i = 0; i < 4; i++) { if (i === 2) { this.dice(this.frase('toc').s); await this.aspetta(.3); } this.m.dz.t = 40; this.colpo = 1; await this.aspetta(.075); this.vibra(18); this.onde.push({ x: this.p.x + 86, y: this.p.y - 160, t: 0 }); this.m.molla.w = -1.1; this.colpo = 0; await this.aspetta(.17); }
    await this.aspetta(.15); this.posa = 'vetro'; this.schiaccia = 1; this.m.molla.t = .93; this.mira = { x: 60, y: 300 }; await this.aspetta(.6); this.mira = { x: this.W - 50, y: 300 }; await this.aspetta(.6); this.mira = null; await this.aspetta(.2); this.schiaccia = 0;
    this.m.molla.t = 1; this.m.molla.w = 5; this.m.alette.t = 1.1; this.m.bocca.t = .9; this.dice(this.frase('eccoti').s); this.posa = 'su'; await this.leggi(.8); this.quieto();
    if (dopo) await this.recita(dopo, o); else await this.linguaccia(.6); this.zitto(); await this.allontana();
  }
  // interruttore della modalita' maremma maiala: si fa buio, si sfrega le mani e sghignazza
  async patto(si) {
    const m = this.m;
    if (!si) { this.toscano = true; await this.va(this.W / 2, 220); m.ciglia.t = .5; m.riso.t = -.5; await this.aspetta(.3); this.soffio('#F6F1E9'); this.toscano = false; this.chiusi = 1; m.riso.t = 1; this.posa = 'conserte'; m.piega.t = .25; this.dice(this.frase('educato').s); await this.leggi(1.8); this.zitto(); this.quieto(); return; }
    this.toscano = false; this.cupo = 1; await this.avvicina(2.5); this.mira = { x: 60, y: 760 }; this.lidi = .3; await this.aspetta(.35); this.mira = { x: this.W - 60, y: 760 }; await this.aspetta(.35); this.mira = null; this.lidi = 0;
    this.posa = 'sfrega'; m.ciglia.t = -1; m.riso.t = 1; this.ghigno = 1; m.alette.t = 1.1; for (let i = 0; i < 5; i++) { m.molla.w = -1.6; this.vibra(10); await this.aspetta(.16); }
    this.toscano = true; this.lampo = .55; this.vibra([20, 40, 20, 40, 60]); for (let i = 0; i < 26; i++) { const a = Math.random() * 6.283; this.pol.push({ x: this.p.x, y: this.p.y - 130, vx: Math.cos(a) * 330, vy: Math.sin(a) * 330 - 120, g: 500, l: 1.1, t: 0, r: 4.5, c: ['#F7A416', '#FF7B6B', '#FFDB99'][i % 3], q: a }); }
    this.dice(this.frase('patto').s); await this.leggi(1.6); this.ghigno = 0; m.ciglia.t = 0; await this.risata(7); this.zitto(); this.quieto(); this.cupo = 0; await this.allontana();
  }
  // Spedito. Al tocco arriva e si puntella; quando il server conferma, spinge. Scheda e Glory si muovono con lo stesso numero, nello stesso fotogramma.
  // esito: promessa, vera = confermato. fuori(): chiamata una volta sola, quando la scheda è uscita. Risponde false se non se ne occupa lui.
  async spedizione(el, esito, fuori) {
    const b = this.base(), r = this.mis(el), m = this.m; let ok = null; esito.then((v) => { ok = !!v; }, () => { ok = false; });
    if (!b || r.y + r.h < 110 || r.y > b.y - 40) return false;
    this.puntato = el; this.fuori = fuori; this.suolo = null; this.vol = false; this.dietro = null; this.stato = 'dentro'; this.v = 1.35; this.p.x = -32; m.gira.v = this.giro * 6.2832 + 1.15; m.ciglia.t = -.7; m.riso.t = .3; this.piano();
    await this.va(16, 300); this.guarda(1.15); this.posa = 'spinge'; m.molla.w = -2;
    // aspetta il server: la scheda resta ferma, si muove solo lui
    for (let k = 0; ok === null; k++) { m.piega.t = k % 2 ? .19 : .33; m.molla.t = k % 2 ? 1 : .92; m.gira.t = this.giro * 6.2832 + (k % 6 === 5 ? .45 : 1.15); if (k > 3 && k % 2) this.pol.push({ x: this.p.x - 14, y: this.p.y - 62, vx: -35, vy: -55, g: 320, l: .55, t: 0, r: 2.6, c: '#8CC4FF' }); let q = .3; await this.fin(() => { q -= this.dt; if (k % 6 !== 5) this.fase += this.dt * 7; return ok !== null || q <= 0; }); }
    if (!ok) { this.puntato = null; this.guarda(0); await this.gesto('vuote', 1.2); return true; }
    this.guarda(1.15); m.piega.t = .4; m.molla.t = .84; await this.aspetta(.09); m.molla.t = 1.06; this.vibra(12); this.uscita = el;
    let v = 170, d = 0; await this.fin(() => { v += 1350 * this.dt; d += v * this.dt; el.style.transform = `translateX(${d}px)`; this.p.x = Math.min(this.W - 58, 16 + d * .94); this.fase += this.dt * (8 + v / 22); if (Math.random() < .4) this.pol.push({ x: this.p.x - 14, y: this.p.y - 3, vx: -60 - Math.random() * 60, vy: -30 * Math.random(), g: 60, l: .4, t: 0, r: 2.5, c: '#AFA698' }); return d > this.W + 4; });
    this.lascia(); this.v = this.ritmo; m.molla.t = 1; m.ciglia.t = 0; m.riso.t = 1; m.piega.t = -.14; await this.spolvera(); return true;
  }
  // piedi sul bordo basso della scheda, o sulla barra se la scheda finisce più giù
  piano() { const r = this.mis(this.puntato), b = this.base(); this.p.y = b ? Math.min(b.y, r.y + r.h) : r.y + r.h; }
  // la scheda è fuori: lo dice all'app. Se lo interrompono a metà spinta, la scheda finisce il giro da sola
  lascia(subito) { const e = this.uscita, f = this.fuori; this.puntato = this.uscita = this.fuori = null; if (!e) return; const x = `translateX(${this.W + 90}px)`; if (subito) e.animate([{ transform: e.style.transform }, { transform: x }], { duration: 140, easing: 'ease-in' }); e.style.transform = x; if (f) f(); }
  async spolvera() { await this.aspetta(.12); this.m.piega.t = 0; this.guarda(0); this.posa = 'mani'; await this.aspetta(.4); this.posa = 'riposo'; }
  async festa() {
    const b = this.base(); if (this.p.y < b.y - 5) await this.salta(this.W / 2, b.y, 40, b); else await this.va(this.W / 2, 170); this.m.riso.t = 1; this.m.bocca.t = .8;
    for (let i = 0; i < 46; i++) this.pol.push({ x: this.W / 2, y: b.y - 60, vx: (Math.random() - .5) * 460, vy: -260 - Math.random() * 360, g: 620, l: 2.2, t: 0, r: 3 + Math.random() * 3, c: ['#F7A416', '#FFDB99', '#C98A3C', '#F6F1E9', '#7FD6A0'][i % 5], q: Math.random() * 6 });
    this.vibra([30, 60, 50]);     await this.salta(this.W / 2 + 40, b.y, 58, b); this.m.riso.t = 1; await this.gir();
    for (let i = 0; i < 3; i++) { this.posa = 'su'; this.m.piega.t = i % 2 ? .2 : -.2; this.m.molla.w = -2; await this.aspetta(.24); } this.quieto(); await this.recita('tutto');
  }
  async siedi(s = 3) { this.m.siede.t = 1; this.posa = 'seduto'; await this.aspetta(s); this.m.siede.t = 0; this.posa = 'riposo'; this.m.molla.w = 3; await this.aspetta(.3); }
  async dorme() { this.m.siede.t = 1; this.posa = 'seduto'; await this.aspetta(.7); this.m.bocca.t = .8; this.posa = 'sbadiglia'; await this.aspetta(1); this.m.bocca.t = 0; this.posa = 'seduto'; this.sonno = 1; this.chiusi = 1; this.m.piega.t = .13; this.m.alette.t = 0; this.m.riso.t = 0; await this.fin(() => false); }
  async indica(el, s, n = 3) { const r = this.mis(el); this.dice(s); this.mira = { x: r.x + r.w * .4, y: r.y + r.h / 2 }; this.guarda(this.mira.x < this.p.x ? -.55 : .55); this.posa = 'indica'; await this.leggi(n); this.zitto(); this.posa = 'riposo'; this.mira = null; this.guarda(0); }
  dopo() { return this.via(); }
  // una gag sola, mai la stessa di prima, poi va via
  async gag() {
    let a; do a = Math.floor(Math.random() * 6); while (a === this.ult); this.ult = a; const s = this.suolo || this.base();
    if (a === 0) { await this.va(s.a + 30 + Math.random() * 120, 130); await this.linguaccia(); }
    if (a === 1) { this.m.siede.t = 1; this.posa = 'seduto'; await this.aspetta(2.2); this.m.siede.t = 0; this.posa = 'riposo'; await this.aspetta(.3); }
    if (a === 2) { this.posa = 'gratta'; this.m.ciglia.t = .6; this.m.piega.t = .1; await this.aspetta(1.2); this.quieto(); await this.gir(); }
    if (a === 3) await this.spalle();
    if (a === 4) { await this.gesto('visiera', 1.6); await this.saluta(.8); }
    if (a === 5) { const e = this.radice.querySelector('[data-ruba]'), q = e && this.suoli().find((o) => o.e.dataset.vicinoruba !== undefined); if (q) { await this.salta(this.W * .59, q.y, 40, q); await this.ruba(e, this.W - 78); } else await this.gir(); }
    if (this.vestito === 'inverno') { this.posa = 'freddo'; this.trema = 1; await this.aspetta(1.1); this.trema = 0; this.posa = 'riposo'; }
    if (this.vestito === 'estate') { this.posa = 'sventola'; this.m.riso.t = -.3; this.m.bocca.t = .4; await this.aspetta(1.2); this.quieto(); }
  }
  // ---- dito: si tocca, si prende, si lancia
  giu(e) { if (this.occupato || this.stato !== 'dentro' || this.m.vicino.v > 1.3) return; e.preventDefault(); const q = this.punto(e); this.preso = { x0: q.x, y0: q.y, x: q.x, y: q.y, vx: 0, vy: 0, t: performance.now(), via: false }; try { this.mano.setPointerCapture(e.pointerId); } catch (x) {} }
  muovi(e) {
    const q = this.punto(e), a = this.preso; this.dito = { ...q, t: this.t }; if (!a) return; const n = performance.now(), dt = Math.max(8, n - a.t) / 1000;
    a.vx += ((q.x - a.x) / dt - a.vx) * .4; a.vy += ((q.y - a.y) / dt - a.vy) * .4; a.x = q.x; a.y = q.y; a.t = n;
    if (!a.via && !this.talpe && Math.hypot(q.x - a.x0, q.y - a.y0) > 8) { a.via = true; this.vibra(15); this.fai(async () => { this.posa = 'appeso'; this.m.alette.t = 1.2; this.m.ciglia.t = .8; this.m.bocca.t = .5; this.m.riso.t = 0; this.vol = false; this.suolo = null; }); }
  }
  su() {
    const a = this.preso; if (!a) return; this.preso = null; this.sonno = 0;
    if (!a.via) { this.toc = this.t - (this.tocT || -9) < 2.5 ? (this.toc || 0) + 1 : 1; this.tocT = this.t; }
    if (this.talpe && !a.via) { const b = this.base(); return this.fai(async () => { this.vibra([20, 40, 40]); this.dietro = null; this.m.ciglia.t = 1; this.m.bocca.t = .8; await this.salta(this.p.x, b.y, 46, b); await this.recita('preso'); await this.dopo(); }); }
    if (!a.via && this.toc >= 3) { this.toc = 0; return this.fai(async () => { this.vibra([15, 40, 15]); await this.recita('tocchi');  await this.dopo(); }); }
    if (!a.via) return this.fai(async () => { this.vibra(15); this.m.molla.w = -7; this.m.alette.w = 14; this.m.bocca.t = .7; this.m.riso.t = 1; await this.aspetta(.35); this.m.bocca.t = 0; if (Math.random() < .5) await this.salta(this.p.x, this.p.y, 40, this.suolo); else await this.saluta(1); await this.dopo(); });
    const fermo = performance.now() - a.t > 90; this.p.vx = fermo ? 0 : Math.max(-900, Math.min(900, a.vx)); this.p.vy = fermo ? 0 : Math.max(-900, Math.min(900, a.vy)); const forte = Math.hypot(this.p.vx, this.p.vy) > 480;
    this.fai(async () => { this.lancio = 1; this.vol = true; this.posa = 'su'; this.m.bocca.t = .8; this.m.ciglia.t = .8; this.arr = 1e4; await this.fin(() => !this.vol); this.lancio = 0; this.m.bocca.t = 0; this.posa = 'riposo'; if (forte) { this.stordito = 1; this.m.riso.t = -.3; for (let i = 0; i < 4; i++) { this.m.piega.t = i % 2 ? .13 : -.13; await this.aspetta(.32); } this.m.piega.t = 0; this.stordito = 0; } this.m.ciglia.t = 0; this.m.riso.t = .7; await this.aspetta(.4); await this.dopo(); });
  }

  // ---- tempo
  parti() { if (!this.raf && this.visto) { this.ora = 0; this.raf = requestAnimationFrame(this.gira); } }
  gira(n) {
    this.raf = 0; let dt = this.ora ? Math.min(.034, (n - this.ora) / 1000) : .016; this.ora = n; dt *= this.v; this.dt = dt; this.t += dt; this.agg(dt); this.disegna();
    if (this.visto && (this.stato === 'dentro' || this.att.length || this.pol.length || this.onde.length || this.lampo > 0 || this.buio > .01)) this.raf = requestAnimationFrame(this.gira);
  }
  agg(dt) {
    const m = this.m, p = this.p, P = this.posa, d = Math.sin(this.t * 13);
    // mani: destra dello schermo d, sinistra s; z positivo = verso di te
    const R = { riposo: [8, 20, 3, 8, 20, 3], su: [15, -25, 4, 15, -25, 4], saluta: [8, 20, 3, 17 + d * 6, -24, 5], mani: [-10, 4 + d * 4, 20, -10, 4 - d * 4, 20], spinge: [2, -6, 27, 2, 6, 27], seduto: [9, 17, 4, 9, 17, 4], gratta: [8, 20, 3, -6 + d * 2, -25, 14], freddo: [-12, 6, 21, -12, 6, 21], sventola: [8, 20, 3, 0 + d * 4, -12, 22], bussa: [8, 18, 4, 4, -20, 22], vetro: [9, -18, 26, 9, -18, 26], appeso: [6 + d * 3, -20, 2, 6 - d * 3, -20, 2], sbadiglia: [8, 18, 3, -17, 2, 22], vuote: [18, 4, 16, 18, 4, 16], visiera: [8, 20, 3, -15, -16, 21], indicagiu: [-13, 7, 20, 10, 20 + d * 2, 14], pigna: [-13, 7, 20, 0, -4 + d * 4, 27], due: [8, 18, 4, 9, -17, 22], palmo: [8, 20, 3, -21, -11, 22], scaccia: [8, 18, 4, 12 + d * 8, -4 - d * 3, 18], etichetta: [-13, 7, 20, 5, 21, -2], bevuto: [8, 18, 4, -17, 1 + d, 24], tempia: [8, 18, 4, 1, -17 + d * 1.5, 12], applauso: [-20 - d * 5, 2, 23, -20 - d * 5, 2, 23], pancia: [-15, 13, 20, -15, 13, 20], sfrega: [-21 + Math.sin(this.t * 24) * 3, 7, 23, -21 - Math.sin(this.t * 24) * 3, 3, 24], pollice: [-13, 7, 20, 13 + d * 3, -7, 12], orologio: [-13, 3, 24, -15, -2 + Math.abs(d) * 4, 28], mani_testa: [-3, -24, 12, -3, -24, 12], orecchie: [4 + d * 2, -22, 8, 4 - d * 2, -22, 8], conserte: [-14, 6, 20, -14, 2, 22], prende: [2, -4, 28, 2, 2, 28], porta: [8, 20, 3, 21, -12, 6], regge: [-10, 6, 24, -10, 6, 24], foto: [-14, -8, 26, -14, -8, 26], giu: [8, 20, 3, 16 + d * 2, 18, 12], indica: [8, 20, 3, 8, 20, 3] }[P] || [8, 20, 3, 8, 20, 3];
    const o = this.passo ? Math.sin(this.fase) * 11 : 0, resp = Math.sin(this.t * 2.6) * .8;
    m.sx.t = R[0]; m.sy.t = R[1] + resp; m.sz.t = R[2] - (P === 'riposo' ? o : 0); m.dx.t = R[3]; m.dy.t = R[4] + resp; if (!this.colpo) m.dz.t = R[5] + (P === 'riposo' ? o : 0);
    if (P === 'indica' && this.mira) { const a = Math.atan2(this.mira.y - p.y + 45, this.mira.x - p.x), g = Math.cos(a) < 0 ? 's' : 'd'; m[g + 'x'].t = Math.abs(Math.cos(a)) * 27; m[g + 'y'].t = Math.sin(a) * 27 + d; m[g + 'z'].t = 10; }
    const f = this.mira || (this.dito && this.t - this.dito.t < 2.5 ? this.dito : null), lim = (v) => Math.max(-1, Math.min(1, v));
    m.ox.t = f ? lim((f.x - p.x) / 90) : Math.sin(this.t * .7) * .25; m.oy.t = f ? lim((f.y - p.y + 45) / 110) : 0;
    if (f && !this.passo && !this.mira && !this.vol && P !== 'spinge') m.gira.t = this.giro * 6.2832 + lim((f.x - p.x) / 160) * .55;
    if (this.preda) { const q = this.preda; q.el.style.translate = `${p.x + 47 - q.x}px ${p.y - 47 - q.y}px`; }
    this.buio += ((this.cupo ? 1 : 0) - this.buio) * Math.min(1, dt * 5);
    if (this.lampo > 0) this.lampo = Math.max(0, this.lampo - dt * 3.2);
    if (this.parla > 0) { this.parla -= dt; m.bocca.t = .35 + Math.sin(this.t * 27) * .35; if (this.parla <= 0) m.bocca.t = 0; }
    for (const q in m) { const s = m[q]; for (let i = 0; i < 4; i++) { s.w += ((s.t - s.v) * s.r - s.w * s.d) * dt / 4; s.v += s.w * dt / 4; } }
    if (this.passo && P !== 'spinge') { p.x += this.passo * dt; this.fase += Math.abs(this.passo) * dt / 8.5; }
    const vx0 = this.vxp || 0, vx = this.passo + p.vx; m.testa.w -= (vx - vx0) * .012; this.vxp = vx;
    if (this.preso && this.preso.via) { const nx = this.dentroX(this.preso.x), ny = Math.max(118, Math.min(this.scena.offsetHeight - 4, this.preso.y + 72)); p.vx = (nx - p.x) / dt * .3; p.x += (nx - p.x) * .45; p.y += (ny - p.y) * .45; m.piega.t = lim(-p.vx / 700) * .7; }
    else if (this.vol) {
      const y0 = p.y; p.vy += 1500 * dt; p.x += p.vx * dt; p.y += p.vy * dt; m.molla.t = 1 + Math.min(.16, Math.abs(p.vy) / 3500);
      if (this.lancio) { if (p.x < 48 || p.x > this.W - 52) { p.x = this.dentroX(p.x); p.vx *= -.55; m.molla.w = -4; this.vibra(12); } m.piega.t = lim(p.vx / 900) * .5; const s = p.vy > 0 && this.suoli().filter((q) => (y0 <= q.y + 2 && p.y >= q.y && p.x >= q.a - 25 && p.x <= q.b + 25) || (q.e.dataset.base !== undefined && p.y >= q.y)).sort((a, b) => a.y - b.y)[0]; if (s) { this.arr = s.y; this.suolo = s; } }
      if (p.vy > 0 && p.y >= this.arr) { m.molla.t = 1; if (this.lancio) m.piega.t = 0; this.atterra(p.vy); }
    } else if (this.suolo && !this.passo) { const s = this.suoli().find((q) => q.e === this.suolo.e); if (s) p.y = s.y; }
    if (this.puntato) this.piano();
    if (this.pende) { p.y = this.pende.y; p.vx = p.vy = 0; }
    if ((this.batti -= dt) < 0) this.batti = Math.random() < .2 ? .22 : 1.6 + Math.random() * 3;
    if (this.sonno && Math.random() < dt * .9) this.pol.push({ x: p.x + 22, y: p.y - 66, vx: 9, vy: -20, g: 0, l: 2, t: 0, r: 9, z: 1, c: '#F6F1E9' });
    if (this.vestito === 'inverno' && Math.random() < dt * 1.1) this.pol.push({ x: p.x + 8, y: p.y - 34, vx: 14, vy: -9, g: -6, l: 1.1, t: 0, r: 4, f: 1, c: '#F6F1E9' });
    if (this.vestito === 'estate' && Math.random() < dt * 1.6) this.pol.push({ x: p.x + (Math.random() < .5 ? -26 : 26), y: p.y - 58, vx: (Math.random() - .5) * 40, vy: -40, g: 300, l: .6, t: 0, r: 2.6, c: '#8CC4FF' });
    this.pol = this.pol.filter((q) => { q.t += dt; q.vy += q.g * dt; q.x += q.vx * dt; q.y += q.vy * dt; if (q.q !== undefined) { q.vx *= 1 - dt * 1.4; q.vy *= 1 - dt * 1.2; } return q.t < q.l; }); this.onde = this.onde.filter((q) => (q.t += dt) < .5);
    const v = this.att; this.att = []; for (const a of v) { if (a.g !== this.gen) continue; if (a.f()) a.r(); else this.att.push(a); }
    const z = m.vicino.v, l = Math.max(48, 66 * z); this.mano.style.transform = `translate(${p.x - l / 2}px,${p.y - 80 * z}px)`; this.mano.style.width = l + 'px'; this.mano.style.height = (this.dietro ? Math.max(0, Math.min(84, this.dietro - p.y + 80)) : 84 * z) + 'px'; this.mano.style.visibility = this.stato === 'dentro' && (!this.dietro || (this.talpe && p.y < this.dietro + 60)) ? 'visible' : 'hidden';
    if (this.fumetto.style.visibility === 'visible') { const w = this.fumetto.offsetWidth, h = this.fumetto.offsetHeight; let X = Math.max(10, Math.min(this.W - 10 - w, p.x - w / 2)); const y0 = p.y - (['natale', 'inverno', 'pasqua', 'estate', 'autunno'].includes(this.vestito) ? 106 : this.vestito ? 92 : 80) * z - 8 - h, Y = this.sotto ? p.y + 14 : Math.max(8, y0); const fr = this.fumetto.lastElementChild.style; fr.bottom = this.sotto ? 'auto' : '-8px'; fr.top = this.sotto ? '-8px' : 'auto'; fr.transform = this.sotto ? 'rotate(180deg)' : 'none'; if (y0 < 0 && !this.sotto) X = Math.max(10, p.x - 46 * z - w); this.fumetto.style.transform = `translate(${X}px,${Y}px)`; this.fumetto.lastElementChild.style.left = Math.max(12, Math.min(w - 26, p.x - X - 7)) + 'px'; }
  }

  // ---- disegno
  disegna() {
    const c = this.c, W = this.scena.offsetWidth, H = this.scena.offsetHeight, D = Math.min(2.5, (devicePixelRatio || 1) * Math.max(1, this.mis(this.tela).z)), p = this.p, m = this.m, z = m.vicino.v;
    if (this.tela.width !== Math.round(W * D)) { this.tela.width = Math.round(W * D); this.tela.height = Math.round(H * D); }
    c.setTransform(1, 0, 0, 1, 0, 0); c.clearRect(0, 0, this.tela.width, this.tela.height); c.setTransform(D, 0, 0, D, 0, 0); const vivo = this.stato === 'dentro' || this.pol.length || this.onde.length || this.lampo > 0 || this.buio > .01 || this.pacco; this.tela.style.visibility = vivo ? 'visible' : 'hidden'; if (!vivo) return; c.save(); c.beginPath(); c.rect(2, 2, W - 4, H - 4); c.clip(); if (this.buio > .01) { const g = c.createRadialGradient(p.x, p.y - 120, 40, p.x, p.y - 120, 520); g.addColorStop(0, `rgba(60,20,0,${.55 * this.buio})`); g.addColorStop(1, `rgba(5,2,0,${.9 * this.buio})`); c.fillStyle = g; c.fillRect(0, 0, W, H); }
    if (this.stato === 'dentro') {
      const w = 170 * z, h = 165 * z; if (this.sp.width !== Math.ceil(w * D) || this.sp.height !== Math.ceil(h * D)) { this.sp.width = Math.ceil(w * D); this.sp.height = Math.ceil(h * D); }
      const k = this.k; k.setTransform(1, 0, 0, 1, 0, 0); k.clearRect(0, 0, this.sp.width, this.sp.height); k.setTransform(D * z, 0, 0, D * z, 0, 0); k.save(); k.translate(85, 130); this.corpo(k); k.restore();
      c.save(); if (this.dietro) { c.beginPath(); c.rect(0, 0, W, this.dietro); c.clip(); }
      const S = this.vol || (this.preso && this.preso.via) ? this.suoli().filter((q) => q.y > p.y - 4 && p.x > q.a - 30 && p.x < q.b + 30).sort((a, b) => a.y - b.y)[0] : { y: p.y }, al = S ? Math.max(0, 1 - (S.y - p.y) / 150) : 0;
      if (al && !this.avanti && m.siede.v < .5) { c.save(); c.translate(p.x, S.y - 1); c.scale(1, .17); const g = c.createRadialGradient(0, 0, 2, 0, 0, 34 + (1 - al) * 16); g.addColorStop(0, `rgba(0,0,0,${.75 * al})`); g.addColorStop(1, 'rgba(0,0,0,0)'); c.fillStyle = g; c.fillRect(-60, -60, 120, 120); c.restore(); }
      // l'ombra sulla pagina: più è vicino al vetro, più è lontana e morbida
      const u = Math.max(0, z - 1) + (this.vol ? .25 : 0); c.shadowColor = `rgba(0,0,0,${.42 + Math.min(.2, u * .2)})`; c.shadowBlur = (6 + u * 24) * D; c.shadowOffsetX = (3 + u * 13) * D; c.shadowOffsetY = (4 + u * 22) * D;
      const tr = this.trema ? Math.sin(this.t * 75) * .8 : 0; c.drawImage(this.sp, p.x - 85 * z + tr, p.y - 130 * z, this.sp.width / D, this.sp.height / D); c.restore();
      if (this.schiaccia) { c.save(); c.translate(p.x, p.y - 54 * z); c.scale(1.5, 1); const g = c.createRadialGradient(0, 0, 8, 0, 0, 62); g.addColorStop(0, 'rgba(246,241,233,.0)'); g.addColorStop(.55, 'rgba(246,241,233,.13)'); g.addColorStop(1, 'rgba(246,241,233,0)'); c.fillStyle = g; c.fillRect(-70, -70, 140, 140); c.restore(); }
    }
    if (this.pacco) { const q = this.pacco, e = Math.min(1, q.t / q.d), x = q.a.x + (q.b.x - q.a.x) * e, y = q.a.y + (q.b.y - q.a.y) * e - Math.sin(e * Math.PI) * 90; c.save(); c.translate(x, y); c.rotate(e * 7); this.scatola(c, 0, 0, 1.15 - e * .3); c.restore(); }
    if (this.lampo > 0) { c.fillStyle = `rgba(255,255,255,${this.lampo * .85})`; c.fillRect(0, 0, W, H); }
    for (const q of this.onde) { const e = q.t / .5; c.strokeStyle = `rgba(246,241,233,${.75 * (1 - e)})`; for (const r of [10 + e * 44, 4 + e * 24]) { c.lineWidth = 2.5 * (1 - e); c.beginPath(); c.arc(q.x, q.y, r, 0, 7); c.stroke(); } }
    for (const q of this.pol) { const e = 1 - q.t / q.l; c.globalAlpha = Math.min(1, e * 1.6) * (q.f ? .4 : 1); c.fillStyle = q.c; if (q.z) { c.font = `750 ${q.r + 7 * (1 - e)}px Archivo, sans-serif`; c.fillText('z', q.x + Math.sin(q.t * 3) * 4, q.y); } else if (q.q !== undefined) { c.save(); c.translate(q.x, q.y); c.rotate(q.q + q.t * 5); c.scale(1, Math.cos(q.t * 9 + q.q)); c.fillRect(-q.r, -q.r * .7, q.r * 2, q.r * 1.4); c.restore(); } else { c.beginPath(); c.arc(q.x, q.y, q.f ? q.r + q.t * 6 : q.r * e, 0, 7); c.fill(); } } c.globalAlpha = 1; c.restore();
  }
  corpo(k) {
    const m = this.m, L = 29, A = 27, Z = 17, T = 13, V = this.serio ? '' : this.vestito, sq = Math.max(.55, Math.min(1.35, m.molla.v)), larg = 1 / Math.sqrt(sq), si = m.siede.v;
    const Y = m.gira.v, P = m.alza.v, cy = Math.cos(Y), sy = Math.sin(Y), cp = Math.cos(P), spp = Math.sin(P);
    const pr = (x, y, z) => { const X = x * cy + z * sy, Q = -x * sy + z * cy; return [X, y * cp + Q * spp, -y * spp + Q * cp]; };
    const bob = this.passo || this.cam ? Math.abs(Math.sin(this.fase)) * 3 : Math.sin(this.t * 2.6) * .7, gamba = 15 * (1 - si) * (.35 + .65 * Math.min(1, sq)), yc = -(gamba + A + bob * (1 - si)) + (1 - si) * 0;
    const LU = '#FFC55A', BA = '#F7A416', SC = '#7A4300', mix = (a, b, t) => { const h = (s) => [1, 3, 5].map((i) => parseInt(s.slice(i, i + 2), 16)), x = h(a), y = h(b); return `rgb(${x.map((q, i) => Math.round(q + (y[i] - q) * t))})`; };
    const luce = (nx, ny, nz) => { const n = pr(nx, ny, nz), l = -.42 * n[0] - .6 * n[1] + .68 * n[2]; return l > .55 ? mix(BA, LU, Math.min(1, (l - .55) * 1.5)) : mix(SC, BA, Math.max(0, .18 + l * 1.45)); };
    const tubo = (pt, r, a, b) => { k.lineCap = k.lineJoin = 'round'; for (const [s, w, o] of [[b, r, 0], [a, r * .62, -r * .13]]) { k.strokeStyle = s; k.lineWidth = w; k.beginPath(); k.moveTo(pt[0][0] + o, pt[0][1] + o); k.quadraticCurveTo(pt[1][0] + o, pt[1][1] + o, pt[2][0] + o, pt[2][1] + o); k.stroke(); } };
    const palla = (x, y, r, a, b) => { const g = k.createRadialGradient(x - r * .35, y - r * .4, r * .1, x, y, r); g.addColorStop(0, a); g.addColorStop(1, b); k.fillStyle = g; k.beginPath(); k.arc(x, y, r, 0, 7); k.fill(); };
    k.rotate(0);
    // gambe: i piedi restano a terra, le anche seguono il corpo
    const appeso = this.vol || this.pende || (this.preso && this.preso.via), piedi = [-1, 1].map((d) => {
      const f = this.fase + (d > 0 ? Math.PI : 0), an = pr(d * 12, 0, 0), av = this.passo || this.cam ? Math.cos(f) * 10 * (this.cam ? .5 : 1) : 0, su = this.passo || this.cam ? Math.max(0, Math.sin(f)) * 8 : 0;
      let x = an[0] * larg + sy * av, y = -3 - su - (this.batte && d > 0 ? Math.max(0, Math.sin(this.t * 15)) * 5 : 0); const hx = an[0] * larg, hy = yc + A - 5; if (appeso) { x = hx - this.p.vx * .012 + Math.sin(this.t * 14 + d) * 2; y = hy + 17 - Math.min(5, Math.max(-5, this.p.vy * .006)); } if (si > .02) { const o = Math.sin(this.t * 3.2 + d * 1.2) * 4; x = x + (hx + d * 2 + o * .4 - x) * si; y = y + (13 + o * .4 - y) * si; }
      return { hx, hy, x, y, d };
    });
    const pie = () => piedi.forEach((q) => { tubo([[q.hx, q.hy], [(q.hx + q.x) / 2 + sy * 4 + q.d, (q.hy + q.y) / 2], [q.x, q.y - 1]], 6.2, '#F6F1E9', '#B9AD9B'); k.save(); k.translate(q.x + sy * 4, q.y); k.fillStyle = V === 'estate' ? '#4F8FD6' : '#4A2413'; k.beginPath(); k.roundRect(-6 - Math.abs(sy) * 2.5, -1, 12 + Math.abs(sy) * 5, 4.4, 2.2); k.fill(); if (V !== 'estate') { const g = k.createLinearGradient(0, -7, 0, 2); g.addColorStop(0, '#B9683C'); g.addColorStop(1, '#7E3F20'); k.fillStyle = g; k.beginPath(); k.roundRect(-5.5 - Math.abs(sy) * 2, -6.5, 11 + Math.abs(sy) * 4, 7.5, [5, 5, 2, 2]); k.fill(); } k.restore(); });
    if (si < .5) pie();
    if (this.spunta) {
      k.save(); k.translate(0, yc + A); k.scale(larg * (Math.abs(cy) * .85 + .15), sq); k.translate(0, -A); k.lineCap = k.lineJoin = 'round'; const via = (o) => { k.beginPath(); k.moveTo(-21 + o, 2 + o * .3); k.lineTo(-6 + o, 17 + o * .3); k.lineTo(23 + o, -20 + o * .3); k.stroke(); };
      k.lineWidth = 19; for (let o = 7; o > 0; o--) { k.strokeStyle = o > 5 ? '#1F6B42' : '#2F8F5B'; via(o); } const g = k.createLinearGradient(-20, -26, 20, 24); g.addColorStop(0, '#A8EBC2'); g.addColorStop(1, '#5CC088'); k.strokeStyle = g; via(0); k.lineWidth = 2; k.strokeStyle = 'rgba(255,255,255,.5)'; k.beginPath(); k.moveTo(-25, -3); k.lineTo(-8, 8); k.lineTo(18, -25); k.stroke();
      k.fillStyle = '#12100E'; for (const x of [-10, 1]) { k.beginPath(); k.ellipse(x, 10, 2.8, 4 * (this.batti < .11 ? .1 : 1), 0, 0, 7); k.fill(); } k.strokeStyle = '#12100E'; k.lineWidth = 2; k.beginPath(); k.arc(-4.5, 15.5, 3.4, .3, 2.84); k.stroke(); k.restore(); if (si >= .5) pie(); return;
    }
    k.save(); k.translate(0, yc + A); k.rotate(m.piega.v); k.scale(larg * (this.schiaccia ? 1.05 : 1), sq); k.translate(0, -A);
    // braccia: z della spalla decide se stanno dietro o davanti
    const sp = [-1, 1].map((d) => { const g = d < 0 ? 's' : 'd', a = pr(d * (L - 1), 3, 0), b = pr(d * (L - 1 + m[g + 'x'].v), 3 + m[g + 'y'].v, m[g + 'z'].v), dx = b[0] - a[0], dy = b[1] - a[1], l = Math.hypot(dx, dy) || 1, h = Math.sqrt(Math.max(0, 256 - l * l / 4)), s = (d * (cy < 0 ? -1 : 1)); return { a, b, e: [(a[0] + b[0]) / 2 + dy / l * h * -s * .75, (a[1] + b[1]) / 2 + Math.abs(dx) / l * h * .75 + 1], z: a[2] + (m[g + 'z'].v > 12 ? 40 : 0) }; });
    const guan = { natale: ['#FF7365', '#B32A20'], inverno: ['#8CC4FF', '#336DB0'] }[V] || ['#FFFFFF', '#C9BDAB'];
    const braccio = (q, d) => { tubo([q.a, q.e, q.b], 6.4, '#F6F1E9', '#B9AD9B'); if (d > 0 && V === 'primavera' && this.posa === 'riposo') this.ombrello(k, q.b); if (d > 0 && V === 'estate' && this.posa !== 'su') this.gelato(k, q.b); if (d > 0 && V === 'pasqua' && this.posa === 'riposo') { palla(q.b[0], q.b[1] - 5, 8, '#CFE6FF', '#5B9BE0'); k.strokeStyle = '#F6F1E9'; k.lineWidth = 2; k.beginPath(); k.moveTo(q.b[0] - 7, q.b[1] - 4); for (let i = 0; i < 5; i++) k.lineTo(q.b[0] - 7 + i * 3.5, q.b[1] - (i % 2 ? 7 : 4)); k.stroke(); } palla(q.b[0], q.b[1], 5.4 + (this.posa === 'vetro' ? 2 : 0), ...guan); if (d > 0 && this.dita) { const x = q.b[0], y = q.b[1]; k.strokeStyle = guan[0]; k.lineCap = 'round'; k.lineWidth = 3.4; const seg = (...a) => { for (const [u, v, w, z] of a) { k.beginPath(); k.moveTo(x + u, y + v); k.lineTo(x + w, y + z); k.stroke(); } }; if (this.dita === 'due') seg([-1.5, -3, -4.5, -13], [2, -3, 5, -13]); if (this.dita === 'pigna') { seg([-4, -2, -.8, -10], [0, -3, 0, -11], [4, -2, .8, -10]); } if (this.dita === 'pollice') { k.lineWidth = 4.4; seg([-1, -1, -9, -4]); } }
      if (d > 0 && this.posa === 'pollice') { k.strokeStyle = guan[0]; k.lineWidth = 4.6; k.lineCap = 'round'; k.beginPath(); k.moveTo(q.b[0] + 1, q.b[1] - 2); k.lineTo(q.b[0] + 10, q.b[1] - 5); k.stroke(); } if (d < 0 && this.posa === 'orologio') { k.fillStyle = '#F6F1E9'; k.strokeStyle = '#4A2413'; k.lineWidth = 1.6; k.beginPath(); k.arc(q.b[0], q.b[1], 4.2, 0, 7); k.fill(); k.stroke(); k.beginPath(); k.moveTo(q.b[0], q.b[1] - 2.4); k.lineTo(q.b[0], q.b[1]); k.lineTo(q.b[0] + 1.8, q.b[1]); k.stroke(); } };
    sp.forEach((q, i) => { if (q.z <= 6) braccio(q, i ? 1 : -1); });
    // facce del corpo
    const faccia = (o, u, v, n, f) => { const N = pr(...n); if (N[2] <= .01) return; const O = pr(...o), U = pr(...u), Q = pr(...v); k.save(); k.transform(U[0], U[1], Q[0], Q[1], O[0], O[1]); f(luce(...n)); k.restore(); };
    const lato = (w) => (col) => { k.fillStyle = col; k.strokeStyle = col; k.lineWidth = 1.6; k.lineJoin = 'round'; k.fillRect(0, 0, w, 2 * A); k.strokeRect(0, 0, w, 2 * A); const g = k.createLinearGradient(0, 0, 0, 2 * A); g.addColorStop(0, 'rgba(255,255,255,.10)'); g.addColorStop(1, 'rgba(60,25,0,.30)'); k.fillStyle = g; k.fillRect(0, 0, w, 2 * A); };
    faccia([L, -A, -Z], [-1, 0, 0], [0, 1, 0], [0, 0, -1], (c) => { k.fillStyle = k.strokeStyle = c; k.lineWidth = 1.6; k.lineJoin = 'round'; k.beginPath(); k.moveTo(T, 0); k.lineTo(2 * L, 0); k.lineTo(2 * L, 2 * A); k.lineTo(0, 2 * A); k.lineTo(0, T); k.closePath(); k.fill(); k.stroke(); k.fillStyle = 'rgba(255,219,153,.85)'; k.fillRect(L - 5, 0, 10, 2 * A); });
    faccia([-L, -A, -Z], [0, 0, 1], [0, 1, 0], [-1, 0, 0], (c) => { lato(2 * Z)(c); this.fascia(k, 2 * Z); });
    faccia([L, -A, Z], [0, 0, -1], [0, 1, 0], [1, 0, 0], (c) => { k.beginPath(); k.rect(-1, T - 1, 2 * Z + 2, 2 * A); k.clip(); lato(2 * Z)(c); k.fillStyle = '#F6F1E9'; k.fillRect(3, 29, 12, 11); k.fillStyle = '#12100E'; for (let i = 0; i < 4; i++) k.fillRect(5 + i * 2.3, 31, i % 3 ? 1 : 1.5, 5); k.fillRect(5, 37.4, 6, 1.1); k.save(); k.translate(17, 21.5); k.rotate(-.06); k.strokeStyle = k.fillStyle = '#A3231A'; k.lineWidth = 1; k.strokeRect(-14.5, -5, 29, 8.5); k.font = '800 6.6px Archivo, sans-serif'; k.textAlign = 'center'; k.fillText('FRAGILE', 0, 1.7); k.restore(); this.fascia(k, 2 * Z); });
    const r2 = Math.SQRT1_2; faccia([L - T, -A, Z], [0, 0, -1], [r2, r2, 0], [r2, -r2, 0], () => { const g = k.createLinearGradient(0, 0, 0, T * 1.41); g.addColorStop(0, '#B86F00'); g.addColorStop(1, '#8A4E00'); k.fillStyle = k.strokeStyle = g; k.lineWidth = 1; k.fillRect(0, 0, 2 * Z, T * 1.414); k.strokeRect(0, 0, 2 * Z, T * 1.414); });
    const cap = ['natale', 'inverno', 'estate'].includes(V), al = cap ? 0 : Math.max(-.05, Math.min(1.9, m.alette.v));
    // sopra: interno scuro e due alette che si alzano con le emozioni
    faccia([-L, -A, -Z], [1, 0, 0], [0, 0, 1], [0, -1, 0], () => { k.fillStyle = '#5A3200'; k.fillRect(0, 0, 2 * L - T, 2 * Z); });
    const aletta = (x, d, w) => { const q = [[x, -A, -Z], [x + d * w * Math.cos(al), -A - w * Math.sin(al), -Z], [x + d * w * Math.cos(al), -A - w * Math.sin(al), Z], [x, -A, Z]].map((a) => pr(...a)); const n = luce(-d * Math.sin(al), -Math.cos(al), 0); k.fillStyle = k.strokeStyle = n; k.lineWidth = 1.2; k.lineJoin = 'round'; k.beginPath(); q.forEach((a, i) => k[i ? 'lineTo' : 'moveTo'](a[0], a[1])); k.closePath(); k.fill(); k.stroke(); };
    const largo = (2 * L - T) / 2; [[-L, 1], [L - T, -1]].sort((a, b) => pr(a[0], 0, 0)[2] - pr(b[0], 0, 0)[2]).forEach((a) => aletta(a[0], a[1], largo));
    // davanti
    faccia([0, 0, Z], [1, 0, 0], [0, 1, 0], [0, 0, 1], (col) => {
      const g = k.createLinearGradient(-L, -A, L * .5, A); g.addColorStop(0, mix('#FFCB69', '#F7A416', .15)); g.addColorStop(.45, '#F7A416'); g.addColorStop(1, '#D98206'); k.fillStyle = k.strokeStyle = g; k.lineWidth = 1.8; k.lineJoin = 'round'; k.beginPath(); k.moveTo(-L, -A); k.lineTo(L - T, -A); k.lineTo(L, -A + T); k.lineTo(L, A); k.lineTo(-L, A); k.closePath(); k.fill(); k.stroke();
      k.strokeStyle = 'rgba(255,240,205,.55)'; k.lineWidth = 1; k.beginPath(); k.moveTo(-L, A - 6); k.lineTo(-L, -A); k.lineTo(L - T, -A); k.stroke();
      k.fillStyle = '#FFDB99'; k.beginPath(); k.moveTo(-6, -A - .5); k.lineTo(4.500, -A - .5); k.lineTo(4.500, -A + 10); k.lineTo(-.75, -A + 7); k.lineTo(-6, -A + 10); k.fill();
      const os = Math.max(0, (Math.abs(cy) - .2) / .8); if (os <= 0) return this.fascia(k, 0, 1);
      const ex = m.ox.v * 3.2, ey = m.oy.v * 2.6 - 1, bl = this.chiusi ? 0 : this.batti < .11 ? .08 : 1, sor = m.ciglia.v, st = this.stordito;
      if (V === 'estate' || this.occhiali) { if (this.cadeOcc) this.cadeOcc = Math.max(0, this.cadeOcc - this.dt * 2.6); k.save(); k.translate(ex * .4, ey * .3 - (this.occhiali ? (this.cadeOcc || 0) * 46 : 0)); k.fillStyle = '#12100E'; k.beginPath(); k.roundRect(-20, -9, 18, 14, [3, 3, 7, 7]); k.roundRect(2, -9, 18, 14, [3, 3, 7, 7]); k.rect(-3, -8, 6, 3); k.fill(); k.strokeStyle = 'rgba(255,255,255,.55)'; k.lineWidth = 2; k.lineCap = 'round'; k.beginPath(); k.moveTo(-16, -5); k.lineTo(-12, -1); k.moveTo(6, -5); k.lineTo(10, -1); k.stroke(); k.restore(); }
      else for (const d of [-1, 1]) {
        k.save(); k.translate(d * 11 + ex, -2 + ey); k.strokeStyle = '#12100E'; k.lineCap = 'round';
        if (st) { k.lineWidth = 2.6; k.beginPath(); k.moveTo(-3.5, -3.5); k.lineTo(3.5, 3.5); k.moveTo(3.5, -3.5); k.lineTo(-3.5, 3.5); k.stroke(); }
        else if (this.occhi === 'riso') { k.lineWidth = 2.8; k.beginPath(); k.moveTo(-5, 2.5); k.quadraticCurveTo(0, -7, 5, 2.5); k.stroke(); }
        else if (this.occhi === 'euro') { k.fillStyle = '#12100E'; k.beginPath(); k.ellipse(0, 0, 6.6, 7.6, 0, 0, 7); k.fill(); k.fillStyle = '#7FD6A0'; k.font = '800 11px Archivo, sans-serif'; k.textAlign = 'center'; k.fillText('€', 0, 4); }
        else if (!bl) { k.lineWidth = 2.8; k.beginPath(); k.arc(0, -2, 5, .35, 2.8); k.stroke(); }
        else { const h = 6.6 * bl * (1 + Math.max(0, sor) * .16); k.fillStyle = '#12100E'; k.beginPath(); k.ellipse(0, 0, 4.9, h, 0, 0, 7); k.fill(); if (bl > .5) { k.fillStyle = '#fff'; k.beginPath(); k.arc(-1.5 + m.ox.v * .8, -2.4, 1.75, 0, 7); k.arc(1.7 + m.ox.v * .5, 2.2, .8, 0, 7); k.fill(); } }
        if (this.lidi && !this.chiusi) { k.fillStyle = '#F2A01A'; k.fillRect(-6, -8.5, 12, 8.5 * this.lidi * 1.7); k.lineWidth = 2.4; k.beginPath(); k.moveTo(-5.5, -8.5 + 14 * this.lidi); k.lineTo(5.5, -8.5 + 14 * this.lidi); k.stroke(); }
        if (Math.abs(sor) > .12) { k.lineWidth = 2.5; k.beginPath(); k.moveTo(-4.5, -10.5 - sor * 1.5 * (d > 0 ? 1.8 : .4) - Math.max(0, sor)); k.lineTo(4.5, -10.5 - sor * 1.5 * (d > 0 ? .4 : 1.8) - Math.max(0, sor)); k.stroke(); }
        k.restore();
      }
      k.fillStyle = this.rosso ? 'rgba(225,40,25,.6)' : 'rgba(232,84,40,.28)'; for (const d of [-1, 1]) { k.beginPath(); k.ellipse(d * 19 + ex * .6, 7 + ey * .5, 4.4, 2.8, 0, 0, 7); k.fill(); }
      const b = Math.max(0, m.bocca.v), s = m.riso.v; k.save(); k.translate(ex * .8, 9 + ey * .6); if (this.toscano) { k.save(); k.strokeStyle = '#8A6A2A'; k.lineWidth = 2.6; k.beginPath(); k.moveTo(5, 1.5); k.lineTo(19, 6 + Math.sin(this.t * 5) * 1.5); k.stroke(); k.strokeStyle = '#F2DDA4'; k.lineWidth = 1.5; k.stroke(); k.restore(); }
      if (this.lingua) { k.fillStyle = '#FF6B74'; k.strokeStyle = '#B53A44'; k.lineWidth = 1; k.beginPath(); k.roundRect(-3.4, 1, 7.4, 9.500, [1, 1, 4, 4]); k.fill(); k.beginPath(); k.moveTo(.3, 3); k.lineTo(.3, 7.5); k.stroke(); } if (this.ghigno && b < .3) { k.fillStyle = '#FFF'; k.strokeStyle = '#12100E'; k.lineWidth = 2; k.beginPath(); k.moveTo(-10, -4); k.quadraticCurveTo(0, 1, 10, -5); k.quadraticCurveTo(6, 8, 0, 7); k.quadraticCurveTo(-7, 7, -10, -4); k.fill(); k.stroke(); k.lineWidth = 1; k.beginPath(); for (const x of [-5, 0, 5]) { k.moveTo(x, -2); k.lineTo(x * .9, 6); } k.stroke(); } else if (this.fischia) { k.fillStyle = '#3A1206'; k.beginPath(); k.ellipse(0, 1, 2.6, 3, 0, 0, 7); k.fill(); } else if (b > .1) { k.beginPath(); k.moveTo(-6.5, -s * 1.5); k.quadraticCurveTo(0, -s * 1.5 - (1 - s) * 5 * b, 6.5, -s * 1.5); k.quadraticCurveTo(6, 4 + b * 9, 0, 4 + b * 9); k.quadraticCurveTo(-6, 4 + b * 9, -6.5, -s * 1.5); k.fillStyle = '#3A1206'; k.fill(); k.clip(); k.fillStyle = '#FF7B6B'; k.beginPath(); k.ellipse(0, 6 + b * 8, 5, 4.6, 0, 0, 7); k.fill(); } else { k.strokeStyle = '#12100E'; k.lineWidth = 2.7; k.lineCap = 'round'; k.beginPath(); if (this.trema) { k.moveTo(-6, 0); for (let i = 1; i < 6; i++) k.lineTo(-6 + i * 2.4, i % 2 ? 2 : 0); } else { k.moveTo(-6, -s * 1.8); k.quadraticCurveTo(0, s * 6, 6, -s * 1.8); } k.stroke(); } k.restore();
      this.fascia(k, 0, 1);
    });
    this.cappello(k, pr, palla);
    if (this.oggetto) { const x = (sp[0].b[0] + sp[1].b[0]) / 2, y = (sp[0].b[1] + sp[1].b[1]) / 2; if (this.oggetto === 'pacco') this.scatola(k, x, y - 4, 1); else { k.fillStyle = '#2B2620'; k.strokeStyle = '#6B6156'; k.lineWidth = 1.2; k.beginPath(); k.roundRect(x - 13, y - 9, 26, 18, 3); k.fill(); k.stroke(); k.fillRect(x - 5, y - 12, 10, 4); palla(x, y, 6.5, '#9CC9F5', '#16202B'); k.fillStyle = '#fff'; k.fillRect(x + 7, y - 6, 3.5, 2.5); } }
    sp.forEach((q, i) => { if (q.z > 6) braccio(q, i ? 1 : -1); }); k.restore(); if (si >= .5) pie();
  }
  fascia(k, w, f) {
    const C = { natale: ['#2F8F5B', '#7FD6A0'], inverno: ['#3E7CC2', '#8CC4FF'], autunno: ['#B5432E', '#E58A5A'], primavera: ['#E77F95', '#FFD0D9'] }[this.serio ? '' : this.vestito]; if (!C) return;
    const x = f ? -30 : -1, l = f ? 60 : w + 2, y = f ? 15.500 : 42.5; k.fillStyle = C[0]; k.fillRect(x, y, l, 9.500); k.fillStyle = C[1]; for (let i = 6; i < l; i += 15) k.fillRect(x + i, y, 5, 9.500); const g = k.createLinearGradient(0, y, 0, y + 9.500); g.addColorStop(0, 'rgba(255,255,255,.22)'); g.addColorStop(.5, 'rgba(255,255,255,0)'); g.addColorStop(1, 'rgba(0,0,0,.28)'); k.fillStyle = g; k.fillRect(x, y, l, 9.500);
    if (f && this.vestito !== 'primavera') { k.save(); k.translate(15, y + 5); k.rotate(this.m.testa.v * .5 - this.passo * .002); k.fillStyle = C[0]; k.fillRect(-5, 0, 10, 17); k.fillStyle = C[1]; k.fillRect(-5, 10, 10, 3.5); k.restore(); }
  }
  cappello(k, pr, palla) {
    const V = this.serio ? '' : this.vestito, o = pr(0, -27, 0), h = this.m.testa.v, sy = Math.sin(this.m.gira.v), gr = (a, b) => { const g = k.createLinearGradient(-26, -24, 24, 4); g.addColorStop(0, a); g.addColorStop(1, b); return g; }; k.save(); k.translate(o[0], o[1] - Math.max(0, this.m.alette.v - .9) * 26);
    const tesa = (r, a, b, y = 1) => { k.fillStyle = b; k.beginPath(); k.ellipse(0, y + 3, r, 9, 0, 0, 7); k.fill(); k.fillStyle = a; k.beginPath(); k.ellipse(0, y, r, 8.5, 0, 0, 7); k.fill(); };
    if (V === 'natale') { tesa(33, '#FFFFFF', '#C9BDAB'); const x = 30 + h * 14 - sy * 10, y = -14 + Math.abs(h) * 5; k.fillStyle = gr('#FF6A5B', '#A3231A'); k.beginPath(); k.moveTo(-27, -1); k.bezierCurveTo(-24, -34, 8 + h * 10, -46, x, y); k.bezierCurveTo(24, -20, 25, -10, 27, -1); k.bezierCurveTo(12, 6, -12, 6, -27, -1); k.fill(); palla(x, y + 2, 7, '#FFFFFF', '#C9BDAB'); }
    if (V === 'inverno') { tesa(32, '#A9D3FF', '#5B9BE0'); k.fillStyle = gr('#6DAEF2', '#285D9C'); k.beginPath(); k.moveTo(-27, -1); k.bezierCurveTo(-27, -36, 27, -36, 27, -1); k.bezierCurveTo(12, 6, -12, 6, -27, -1); k.fill(); k.strokeStyle = 'rgba(255,255,255,.18)'; k.lineWidth = 2; for (const x of [-14, 0, 14]) { k.beginPath(); k.moveTo(x, 2); k.quadraticCurveTo(x * .9, -16, x * .3, -26); k.stroke(); } palla(h * 9, -30, 7.5, '#FFFFFF', '#C9BDAB'); }
    if (V === 'estate') { tesa(45, '#F2DDA4', '#B8924A'); k.fillStyle = gr('#FBEBBE', '#C9A55A'); k.beginPath(); k.moveTo(-23, -1); k.bezierCurveTo(-23, -30, 23, -30, 23, -1); k.bezierCurveTo(10, 5, -10, 5, -23, -1); k.fill(); k.strokeStyle = '#D9483C'; k.lineWidth = 5; k.beginPath(); k.moveTo(-22.5, -5); k.quadraticCurveTo(0, 3, 22.5, -5); k.stroke(); }
    if (V === 'pasqua') for (const d of [-1, 1]) { const b = pr(d * 12, 0, -4); k.save(); k.translate(b[0], 3); k.rotate(d * .12 + h * (1 + d * .25)); k.fillStyle = gr('#FFFFFF', '#CFC3B2'); k.beginPath(); k.moveTo(-6, 0); k.bezierCurveTo(-13, -30, -5, -42, 0, -42); k.bezierCurveTo(5, -42, 13, -30, 6, 0); k.fill(); k.fillStyle = '#FF9DB0'; k.beginPath(); k.ellipse(0, -21, 3.2, 14, 0, 0, 7); k.fill(); k.restore(); }
    if (V === 'autunno') { k.rotate(h * .8 - .15); k.fillStyle = gr('#F08A3E', '#A63D1B'); k.beginPath(); k.moveTo(0, 4); k.bezierCurveTo(-18, 0, -24, -10, -24, -18); k.bezierCurveTo(-14, -16, -9, -12, -8, -10); k.bezierCurveTo(-10, -22, -4, -30, 2, -34); k.bezierCurveTo(9, -26, 10, -18, 7, -10); k.bezierCurveTo(13, -16, 19, -17, 25, -15); k.bezierCurveTo(22, -4, 14, 3, 0, 4); k.fill(); k.strokeStyle = '#7A2B10'; k.lineWidth = 1.6; k.beginPath(); k.moveTo(0, 7); k.lineTo(1, -26); k.moveTo(0, -3); k.lineTo(-15, -12); k.moveTo(0, -3); k.lineTo(15, -10); k.stroke(); }
    if (this.corona) { k.fillStyle = gr('#FFF0B8', '#D9A21C'); k.beginPath(); k.moveTo(-17, 3); k.lineTo(-20, -16); k.lineTo(-9, -8); k.lineTo(0, -20); k.lineTo(9, -8); k.lineTo(20, -16); k.lineTo(17, 3); k.quadraticCurveTo(0, 8, -17, 3); k.fill(); }
    k.restore();
  }
  scatola(k, x, y, s) { k.save(); k.translate(x, y); k.scale(s, s); k.fillStyle = '#A86200'; k.beginPath(); k.moveTo(8, -8); k.lineTo(13, -11); k.lineTo(13, 5); k.lineTo(8, 9); k.fill(); k.fillStyle = '#FFD27A'; k.beginPath(); k.moveTo(-9, -8); k.lineTo(-4, -11); k.lineTo(13, -11); k.lineTo(8, -8); k.fill(); k.fillStyle = '#E0951F'; k.fillRect(-9, -8, 17.5, 17); k.fillStyle = '#FFE3B0'; k.fillRect(-2.5, -8, 5, 7); k.restore(); }
  ombrello(k, b) { k.save(); k.translate(b[0], b[1]); k.rotate(.16 + this.m.testa.v * .4); k.strokeStyle = '#F6F1E9'; k.lineWidth = 2.4; k.beginPath(); k.moveTo(0, 6); k.lineTo(0, -58); k.stroke(); const g = k.createLinearGradient(-24, -76, 24, -50); g.addColorStop(0, '#A8EBC2'); g.addColorStop(1, '#2F8F5B'); k.fillStyle = g; k.beginPath(); k.moveTo(-27, -48); k.bezierCurveTo(-25, -82, 25, -82, 27, -48); k.quadraticCurveTo(18, -55, 9, -48); k.quadraticCurveTo(0, -55, -9, -48); k.quadraticCurveTo(-18, -55, -27, -48); k.fill(); k.strokeStyle = 'rgba(20,70,45,.45)'; k.lineWidth = 1.2; k.beginPath(); k.moveTo(-9, -49); k.quadraticCurveTo(-8, -66, 0, -73); k.quadraticCurveTo(8, -66, 9, -49); k.stroke(); k.restore(); }
  gelato(k, b) { k.save(); k.translate(b[0], b[1]); k.fillStyle = '#D29A4E'; k.beginPath(); k.moveTo(-5, -7); k.lineTo(5, -7); k.lineTo(0, 8); k.fill(); k.fillStyle = '#FF9DB0'; k.beginPath(); k.arc(0, -10, 6.5, 0, 7); k.fill(); k.fillStyle = 'rgba(255,255,255,.6)'; k.beginPath(); k.arc(-2, -12.500, 1.8, 0, 7); k.fill(); k.restore(); }
}
// [frase, gesto]. Le frasi della modalità toscana non stanno qui: arrivano da fuori in this.toscane, { chiave: [frasi] }, stesso ordine.
Glory.FRASI = {
  toc: [['Toc toc! C’è nessuno?']],
  ferme: [['{n} giorni senza vendite. Mettiamo online qualcosa?', 'vuote'], ['Allora, si mette online qualcosa o guardiamo il soffitto?', 'soffitto'], ['Che silenzio. Nemmeno uno che chiede lo sconto.', 'visiera']],
  avvisi: [['Sveglia! Ci sono {n} notifiche che ti aspettano.'], ['{n} notifiche! Ma dove eri finito?']],
  avvisiLi: [['{n}. E la più vecchia è di {q}.', 'conta']],
  lento: [['Allora? La facciamo oggi o domani?', 'orologio'], ['Dai qua, faccio prima io.', 'pollice'], ['Cosa scrivi, la Divina Commedia?', 'pigna']],
  fermo: [['Sveglia! Qua sotto dormono da {n} giorni.', 'risata'], ['Questo pacco si è perso, dammi retta.', 'spalle']],
  tutto: [['Finiti! E ora fuori di qui, tutti e due.', 'fuori'], ['Bravo, tutto spedito!', 'applauso']],
  bene: [['+{d} € su {m}. Così mi piaci!', 'euro']],
  benino: [['{v} €. Bravo, ma {m} era meglio.', 'pigna']],
  record: [['Record! {v} €. Modestamente, il merito è mio.', 'occhiali']],
  sfida: [['Mancano {d} € per battere {m}. Puoi fare di meglio.', 'conserte']],
  calo: [['−{d} € su {m}. Puoi fare di meglio.', 'palmo']],
  fiacco: [['{v} €. Ci compro giusto lo scotch.', 'risata']],
  finito: [['A {l} non ce n’è più. L’ultimo era buonissimo.', 'vuote']],
  foto: [['{x} esce {q} e la foto non c’è. Intanto metto la mia.', 'pigna']],
  cerca: [['Non sai da che parte rifarti? Scrivilo qui, faccio prima io.']],
  ok: [['Tutto a posto. Quasi mi annoio.']],
  occhio: [['Due cose da guardare. Con calma, ma guardale.', 'due']],
  occhi: [['{n} cose da guardare. Con calma, ma guardale.', 'conta']],
  grave: [['No, scusami. Qui c’è un problema serio: parti da questo.'], ['Fermo tutto: questo va sistemato subito.']],
  tocchi: [['Ehi, giù le mani!', 'scaccia'], ['Piano, sono fragile. C’è anche scritto.', 'fragile']],
  annulla: [['Ma che stai combinando? Tutto bene?', 'bevuto']],
  preso: [['Preso! Ok, ok, hai vinto tu.', 'spalle']],
  eccoti: [['Ah, eccoti!']],
  patto: [['Ora si fa sul serio!']],
  educato: [['Va bene, torno educato.']],
};
