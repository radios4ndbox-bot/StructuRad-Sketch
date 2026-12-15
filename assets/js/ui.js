// Piccole utilità di interfaccia.

const LOGO_URL = new URL('../img/structurad-logo.svg', import.meta.url);

export const riduciMovimento = () =>
  window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Testo sicuro da mettere in un template HTML. */
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

/** Inserisce il logo StructuRad (SVG inline, così si può animare il tracciato). */
export async function inserisciLogo(contenitore, { disegna = false } = {}) {
  if (!contenitore) return;
  try {
    const r = await fetch(LOGO_URL);
    if (!r.ok) throw new Error(r.status);
    const doc = new DOMParser().parseFromString(await r.text(), 'image/svg+xml');
    const svg = doc.documentElement;
    if (svg.nodeName.toLowerCase() !== 'svg') throw new Error('svg non valido');
    svg.setAttribute('aria-hidden', 'true');
    if (disegna && !riduciMovimento()) {
      svg.classList.add('logo-disegna');
      svg.querySelectorAll('path').forEach((p) => p.setAttribute('pathLength', '1'));
    }
    contenitore.replaceChildren(document.importNode(svg, true));
  } catch (_) {
    /* il logo è decorativo */
  }
}

/** Ritardo a scalare delle animazioni d'ingresso: la CSP non permette style="" nell'HTML, quindi si imposta da qui. */
export function sfalsa(radice) {
  radice.querySelectorAll('[data-i]').forEach((el) => el.style.setProperty('--i', el.dataset.i));
}

let timerAvviso = null;
/** Messaggio breve in basso. */
export function avviso(testo, { errore = false, durata = 2600 } = {}) {
  const el = document.getElementById('avviso');
  el.textContent = testo;
  el.classList.toggle('errore-avviso', errore);
  el.hidden = false;
  clearTimeout(timerAvviso);
  timerAvviso = setTimeout(() => { el.hidden = true; }, durata);
}

/** Copia negli appunti; prova la Clipboard API e ripiega su execCommand. */
export async function copiaTesto(testo) {
  if (navigator.clipboard && window.isSecureContext) {
    try { await navigator.clipboard.writeText(testo); return; } catch (_) { /* ripiego */ }
  }
  const ta = document.createElement('textarea');
  ta.value = testo;
  ta.setAttribute('readonly', '');
  ta.className = 'nascosta';
  document.body.appendChild(ta);
  ta.select();
  let riuscito = false;
  try { riuscito = document.execCommand('copy'); } catch (_) { riuscito = false; }
  ta.remove();
  if (!riuscito) throw new Error('copia non riuscita');
}

/** Legge dagli appunti, se il browser lo permette (altrimenti null: si incolla a mano). */
export async function leggiAppunti() {
  try {
    if (navigator.clipboard && navigator.clipboard.readText) return await navigator.clipboard.readText();
  } catch (_) { /* permesso negato */ }
  return null;
}

/** «oggi 14:32», «ieri 09:10», «3 dic 2026». */
export function quando(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const oggi = new Date();
  const ieri = new Date(Date.now() - 86400000);
  const ora = d.toLocaleTimeString('it-IT', { hour: '2-digit', minute: '2-digit' });
  if (d.toDateString() === oggi.toDateString()) return `oggi ${ora}`;
  if (d.toDateString() === ieri.toDateString()) return `ieri ${ora}`;
  return d.toLocaleDateString('it-IT', { day: 'numeric', month: 'short', year: 'numeric' });
}

export const ICONE = {
  indietro: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M15 18l-6-6 6-6"/></svg>',
  spunta: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  avviso: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l9.5 16.5h-19z"/><path d="M12 10v4M12 17.5v.01"/></svg>',
  copia: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/></svg>',
  incolla: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 4h6v3H9z"/><path d="M15 5h2a2 2 0 0 1 2 2v12a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h2"/></svg>',
  esterno: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M14 4h6v6"/><path d="M20 4l-9 9"/><path d="M19 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1h5"/></svg>',
  matita: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 20h9"/><path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4z"/></svg>',
  stella: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l1.9 5.6L19.5 10l-5.6 1.9L12 17.5l-1.9-5.6L4.5 10l5.6-1.4z"/></svg>',
};
