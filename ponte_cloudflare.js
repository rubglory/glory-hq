/**
 * PONTE DI RISERVA per i comandi di Glory (solo se "Attiva i comandi" dice che la web app risponde 302).
 * Cloudflare Workers, piano gratuito (100.000 richieste al giorno). Telegram consegna qui i tuoi messaggi; il ponte risponde
 * subito "ok" (così Telegram è contento) e li passa alla web app del Listone, che fa tutto il resto.
 * Non contiene il token del bot e non legge i messaggi: il segreto arriva da Telegram nell'indirizzo e passa così com'è.
 *
 * Come si mette (una volta):
 *  1. dash.cloudflare.com → crea un account gratuito → Workers e Pages → Crea → Worker → nome "glory-ponte" → Distribuisci.
 *  2. Modifica codice: cancella tutto, incolla questo file, scrivi qui sotto in WEBAPP il link /exec del Listone
 *     (Listone → App telefono → Mostra il link, la parte fino a /exec) → Distribuisci.
 *  3. Copia l'indirizzo del worker (https://glory-ponte.<nome>.workers.dev).
 *  4. Listone → Estensioni → Apps Script → Impostazioni progetto → Proprietà script → aggiungi GL_PONTE_URL = quell'indirizzo.
 *  5. Listone → menu Telegram → Attiva i comandi.
 */
const WEBAPP = 'https://script.google.com/macros/s/INCOLLA_QUI_IL_TUO/exec';

export default {
  async fetch(req, env, ctx) {
    if (req.method !== 'POST') return new Response('Glory: ponte attivo', { status: 200 });
    const s = new URL(req.url).searchParams.get('s') || '';
    const corpo = await req.text();
    ctx.waitUntil(fetch(WEBAPP + '?p=tg&s=' + encodeURIComponent(s), {
      method: 'POST', headers: { 'Content-Type': 'application/json' }, body: corpo, redirect: 'follow'
    }));
    return new Response('ok', { status: 200 });
  }
};
