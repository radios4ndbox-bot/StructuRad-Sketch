// StructuRad Sketch — Journal: un calendario del mese e, per ogni giorno, le cose segnate
// (fatto, da fare, da studiare, caso interessante, idea), il turno e le note di Sketch di quel giorno.
// Le voci stanno sul telefono (IndexedDB) e si sincronizzano con sketch_diario come le note.

import * as archivio from './archivio.js';
import { datiSospetti, nomeDistretto, metodica } from './dati.js';
import { esc, avviso, riduciMovimento, ICONE, sfalsa } from './ui.js';

export const TIPI_VOCE = [
  ['fatto', 'Fatto', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>'],
  ['da_fare', 'Da fare', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="4" y="4" width="16" height="16" rx="4"/></svg>'],
  ['studio', 'Da studiare', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5.5A2.5 2.5 0 0 1 6.5 3H20v15H6.5A2.5 2.5 0 0 0 4 20.5z"/><path d="M4 20.5A2.5 2.5 0 0 0 6.5 23H20v-5"/></svg>'],
  ['caso', 'Caso', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 3l2.6 5.6 6 .7-4.5 4.1 1.2 6L12 16.4 6.7 19.4l1.2-6L3.4 9.3l6-.7z"/></svg>'],
  ['idea', 'Idea', '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M9 18h6M10 21h4"/><path d="M12 3a6 6 0 0 0-3.5 10.9c.6.5 1 1.2 1 2.1h5c0-.9.4-1.6 1-2.1A6 6 0 0 0 12 3z"/></svg>'],
];
export const TURNI = [
  ['mattina', 'Mattina'], ['pomeriggio', 'Pomeriggio'], ['notte', 'Notte'],
  ['reperibilita', 'Reperibilità'], ['smonto', 'Smonto'], ['libero', 'Libero'],
];
const SEGNAPOSTO = {
  fatto: 'Cosa hai fatto? (es. 12 RM ginocchio refertate)',
  da_fare: 'Cosa resta da fare?',
  studio: 'Cosa vuoi ripassare?',
  caso: 'Cosa aveva di interessante? Niente dati del paziente',
  idea: 'Un\'idea da non perdere',
};
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const SETTIMANA = ['L', 'M', 'M', 'G', 'V', 'S', 'D'];

const due = (n) => String(n).padStart(2, '0');
export const chiaveGiorno = (d) => `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`;
const daChiave = (k) => { const [a, m, g] = k.split('-').map(Number); return new Date(a, m - 1, g); };
const oggi = () => chiaveGiorno(new Date());
const valido = (k) => /^\d{4}-\d{2}-\d{2}$/.test(k) && !Number.isNaN(daChiave(k).getTime());
const nomeGiorno = (k) => {
  const d = daChiave(k);
  const s = d.toLocaleDateString('it-IT', { weekday: 'long', day: 'numeric', month: 'long' });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
const relativo = (k) => {
  const diff = Math.round((daChiave(k) - daChiave(oggi())) / 86400000);
  return diff === 0 ? 'Oggi' : diff === -1 ? 'Ieri' : diff === 1 ? 'Domani' : '';
};

const st = { vista: null, giorno: oggi(), mese: null, tipo: 'fatto', tutte: [], note: [] };

// ─────────────────────────── ingresso ───────────────────────────

export async function vistaJournal(vista, param) {
  st.vista = vista;
  st.giorno = valido(param) ? param : oggi();
  const d = daChiave(st.giorno);
  st.mese = new Date(d.getFullYear(), d.getMonth(), 1);
  await carica();
  const soloLocale = await archivio.diarioSoloLocale();

  vista.innerHTML = `
    <div class="titolo-vista">
      <h1>Journal</h1>
      <button class="link-btn" type="button" id="vaiOggi">Oggi</button>
    </div>
    <section class="cal carta" id="cal" aria-label="Calendario">
      <span class="puntina" aria-hidden="true"></span>
      <div class="cal-testa">
        <button class="cal-freccia" type="button" data-mese="-1" aria-label="Mese precedente">${ICONE.indietro}</button>
        <h2 class="cal-mese" id="calMese" aria-live="polite"></h2>
        <button class="cal-freccia avanti" type="button" data-mese="1" aria-label="Mese successivo">${ICONE.indietro}</button>
      </div>
      <div class="cal-settimana" aria-hidden="true">${SETTIMANA.map((g) => `<span>${g}</span>`).join('')}</div>
      <div class="cal-finestra"><div class="cal-griglia" id="calGriglia" role="grid"></div></div>
      <div class="cal-legenda" aria-hidden="true"><span><i class="s-nota"></i>note</span><span><i class="s-voce"></i>segnato</span><span><i class="s-todo"></i>da fare</span></div>
    </section>
    ${soloLocale ? '<p class="info">Il Journal per ora resta su questo telefono: per sincronizzarlo serve la migrazione 0011 nel database.</p>' : ''}
    <section class="giorno" id="giorno"></section>`;

  vista.querySelectorAll('[data-mese]').forEach((b) => b.addEventListener('click', () => cambiaMese(Number(b.dataset.mese))));
  vista.querySelector('#vaiOggi').addEventListener('click', () => scegli(oggi()));
  scorrimento(vista.querySelector('.cal-finestra'));
  disegnaMese(0);
  disegnaGiorno(false);
}

async function carica() {
  [st.tutte, st.note] = await Promise.all([archivio.voci(), archivio.note()]);
}

// ─────────────────────────── calendario ───────────────────────────

function segniDelGiorno() {
  const m = new Map();
  const prendi = (k) => { if (!m.has(k)) m.set(k, { note: 0, voci: 0, todo: 0, turno: '' }); return m.get(k); };
  st.note.forEach((n) => { prendi(chiaveGiorno(new Date(n.created_at))).note++; });
  st.tutte.forEach((v) => {
    const s = prendi(v.giorno);
    if (v.tipo === 'turno') s.turno = v.testo;
    else if (v.tipo === 'da_fare' && !v.fatto) s.todo++;
    else s.voci++;
  });
  return m;
}

function disegnaMese(direzione) {
  const griglia = st.vista.querySelector('#calGriglia');
  if (!griglia) return;
  const a = st.mese.getFullYear(), m = st.mese.getMonth();
  st.vista.querySelector('#calMese').innerHTML = `${MESI[m]} <span>${a}</span>`;
  const segni = segniDelGiorno();
  const primo = (new Date(a, m, 1).getDay() + 6) % 7; // lunedì = 0
  const giorni = new Date(a, m + 1, 0).getDate();
  const celle = [];
  const inizio = new Date(a, m, 1 - primo);
  const totale = Math.ceil((primo + giorni) / 7) * 7;
  const k0 = oggi();
  for (let i = 0; i < totale; i++) {
    const d = new Date(inizio.getFullYear(), inizio.getMonth(), inizio.getDate() + i);
    const k = chiaveGiorno(d);
    const s = segni.get(k);
    const cl = ['cal-giorno'];
    if (d.getMonth() !== m) cl.push('fuori');
    if (k === k0) cl.push('oggi');
    if (k === st.giorno) cl.push('sel');
    if (s && s.turno) cl.push(`t-${s.turno}`);
    const etichetta = `${d.getDate()} ${MESI[d.getMonth()]}${s ? `: ${[s.note && `${s.note} note`, s.voci && `${s.voci} segnate`, s.todo && `${s.todo} da fare`].filter(Boolean).join(', ')}` : ''}`;
    celle.push(`<button type="button" class="${cl.join(' ')}" data-giorno="${k}" role="gridcell" aria-label="${esc(etichetta)}" aria-selected="${k === st.giorno}" data-i="${i}">
      <span class="cal-n">${d.getDate()}</span>
      <span class="cal-segni">${s && s.note ? '<i class="s-nota"></i>' : ''}${s && s.voci ? '<i class="s-voce"></i>' : ''}${s && s.todo ? '<i class="s-todo"></i>' : ''}</span>
    </button>`);
  }
  griglia.innerHTML = celle.join('');
  sfalsa(griglia);
  griglia.classList.remove('da-destra', 'da-sinistra', 'appare');
  void griglia.offsetWidth; // riparte l'animazione
  if (direzione !== null && !riduciMovimento()) griglia.classList.add(direzione > 0 ? 'da-destra' : direzione < 0 ? 'da-sinistra' : 'appare');
  griglia.querySelectorAll('[data-giorno]').forEach((b) => b.addEventListener('click', () => scegli(b.dataset.giorno)));
}

function cambiaMese(delta) {
  st.mese = new Date(st.mese.getFullYear(), st.mese.getMonth() + delta, 1);
  disegnaMese(delta);
}

/** Scorrere a destra o a sinistra sul calendario cambia mese. */
function scorrimento(el) {
  let x0 = null, y0 = null;
  el.addEventListener('touchstart', (e) => { x0 = e.touches[0].clientX; y0 = e.touches[0].clientY; }, { passive: true });
  el.addEventListener('touchend', (e) => {
    if (x0 === null) return;
    const dx = e.changedTouches[0].clientX - x0, dy = e.changedTouches[0].clientY - y0;
    x0 = null;
    if (Math.abs(dx) > 50 && Math.abs(dx) > Math.abs(dy) * 1.5) cambiaMese(dx < 0 ? 1 : -1);
  }, { passive: true });
}

function scegli(k) {
  const d = daChiave(k);
  const altroMese = d.getMonth() !== st.mese.getMonth() || d.getFullYear() !== st.mese.getFullYear();
  const dir = Math.sign(daChiave(k) - daChiave(st.giorno));
  st.giorno = k;
  history.replaceState(null, '', `#/journal/${k}`);
  if (altroMese) { st.mese = new Date(d.getFullYear(), d.getMonth(), 1); disegnaMese(dir); }
  else st.vista.querySelectorAll('.cal-giorno').forEach((b) => {
    const sel = b.dataset.giorno === k;
    b.classList.toggle('sel', sel);
    b.setAttribute('aria-selected', String(sel));
  });
  disegnaGiorno(true, dir);
}

// ─────────────────────────── giorno ───────────────────────────

function voceHtml(v, i, conData = false) {
  const t = TIPI_VOCE.find(([id]) => id === v.tipo) || TIPI_VOCE[0];
  const spunta = v.tipo === 'da_fare';
  return `<li class="voce v-${v.tipo} ${v.fatto ? 'chiusa' : ''}" data-id="${v.id}" data-i="${i}">
    ${spunta
    ? `<button type="button" class="voce-spunta" data-spunta aria-pressed="${v.fatto}" aria-label="${v.fatto ? 'Segna come da fare' : 'Segna come fatto'}">${ICONE.spunta}</button>`
    : `<span class="voce-ico" title="${esc(t[1])}">${t[2]}</span>`}
    <span class="voce-testo"><span class="voce-testo-riga">${esc(v.testo)}</span>${conData ? `<small>dal ${esc(daChiave(v.giorno).toLocaleDateString('it-IT', { day: 'numeric', month: 'short' }))}</small>` : ''}</span>
    <button type="button" class="voce-togli" data-togli aria-label="Togli">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"><path d="M6 6l12 12M18 6L6 18"/></svg>
    </button>
  </li>`;
}

function disegnaGiorno(anima = true, dir = 0) {
  const box = st.vista.querySelector('#giorno');
  const k = st.giorno;
  const delGiorno = st.tutte.filter((v) => v.giorno === k);
  const turno = (delGiorno.find((v) => v.tipo === 'turno') || {}).testo || '';
  const voci = delGiorno.filter((v) => v.tipo !== 'turno');
  const ordine = { da_fare: 0, fatto: 1, caso: 2, studio: 3, idea: 4 };
  voci.sort((a, b) => (a.fatto - b.fatto) || (ordine[a.tipo] - ordine[b.tipo]) || a.created_at.localeCompare(b.created_at));
  const arretrati = k === oggi() ? st.tutte.filter((v) => v.tipo === 'da_fare' && !v.fatto && v.giorno < k) : [];
  const note = st.note.filter((n) => chiaveGiorno(new Date(n.created_at)) === k);
  const rel = relativo(k);

  box.innerHTML = `
    <div class="giorno-testa">
      <div><span class="giorno-rel">${rel || '&nbsp;'}</span><h2>${esc(nomeGiorno(k))}</h2></div>
      <span class="giorno-conta">${voci.length ? `${voci.length} ${voci.length === 1 ? 'cosa' : 'cose'}` : ''}</span>
    </div>
    <div class="turni" role="group" aria-label="Turno">
      ${TURNI.map(([id, nome]) => `<button type="button" class="turno t-${id} ${turno === id ? 'sel' : ''}" data-turno="${id}" aria-pressed="${turno === id}">${nome}</button>`).join('')}
    </div>
    <form class="segna carta" id="formSegna" autocomplete="off">
      <div class="segna-tipi" role="radiogroup" aria-label="Cosa segni">
        ${TIPI_VOCE.map(([id, nome, ico]) => `<button type="button" role="radio" class="segna-tipo v-${id} ${st.tipo === id ? 'sel' : ''}" data-tipo="${id}" aria-checked="${st.tipo === id}">${ico}<span>${nome}</span></button>`).join('')}
      </div>
      <div class="segna-riga">
        <input class="segna-input" id="testoVoce" maxlength="1000" placeholder="${esc(SEGNAPOSTO[st.tipo])}" aria-label="Cosa segni">
        <button class="segna-btn" type="submit" aria-label="Aggiungi"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"><path d="M12 5v14M5 12h14"/></svg></button>
      </div>
      <div id="esitoVoce"></div>
    </form>
    ${arretrati.length ? `<div class="sezione">Ancora da fare</div><ul class="voci" id="arretrati">${arretrati.map((v, i) => voceHtml(v, i, true)).join('')}</ul>` : ''}
    <ul class="voci" id="voci">${voci.map((v, i) => voceHtml(v, i)).join('')}</ul>
    ${!voci.length ? `<p class="vuoto piccolo"><span class="mano">${k > oggi() ? 'Ancora tutto da scrivere' : 'Niente segnato'}</span>Scegli cosa segnare qui sopra.</p>` : ''}
    ${note.length ? `<div class="sezione">Note di Sketch</div><div class="lista">${note.map((n, i) => `
      <a class="nota mini" href="#/nota/${n.id}" data-i="${i}">
        <span class="nota-luogo">${esc(`${metodica(n.metodica)?.sigla ?? n.metodica.toUpperCase()} · ${nomeDistretto(n.metodica, n.distretto)}`)}</span>
        <p class="nota-testo">${esc(n.testo)}</p>
      </a>`).join('')}</div>` : ''}`;

  sfalsa(box);
  box.classList.remove('entra-destra', 'entra-sinistra', 'entra');
  if (anima && !riduciMovimento()) { void box.offsetWidth; box.classList.add(dir > 0 ? 'entra-destra' : dir < 0 ? 'entra-sinistra' : 'entra'); }

  box.querySelectorAll('[data-turno]').forEach((b) => b.addEventListener('click', async () => {
    const nuovo = b.dataset.turno === turno ? '' : b.dataset.turno;
    await archivio.impostaTurno(k, nuovo);
    await aggiorna(false);
    sincronizza();
  }));
  box.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
    st.tipo = b.dataset.tipo;
    box.querySelectorAll('[data-tipo]').forEach((x) => { const s = x === b; x.classList.toggle('sel', s); x.setAttribute('aria-checked', String(s)); });
    const inp = box.querySelector('#testoVoce');
    inp.placeholder = SEGNAPOSTO[st.tipo];
    b.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: riduciMovimento() ? 'auto' : 'smooth' });
    inp.focus({ preventScroll: true });
  }));
  box.querySelector('#formSegna').addEventListener('submit', (e) => { e.preventDefault(); aggiungi(false); });
  box.querySelectorAll('.voce').forEach((li) => {
    li.querySelector('[data-spunta]')?.addEventListener('click', async () => {
      const v = st.tutte.find((x) => x.id === li.dataset.id);
      li.classList.toggle('chiusa', !v.fatto);
      li.classList.add('appena');
      await archivio.cambiaVoce(v.id, { fatto: !v.fatto });
      setTimeout(() => aggiorna(false), riduciMovimento() ? 0 : 420);
      sincronizza();
    });
    li.querySelector('[data-togli]').addEventListener('click', async () => {
      li.classList.add('esce');
      await archivio.togliVoce(li.dataset.id);
      setTimeout(() => aggiorna(false), riduciMovimento() ? 0 : 280);
      sincronizza();
    });
  });
}

async function aggiungi(confermato) {
  const inp = st.vista.querySelector('#testoVoce');
  const esito = st.vista.querySelector('#esitoVoce');
  const testo = inp.value.trim().replace(/\s+/g, ' ');
  esito.innerHTML = '';
  if (!testo) { inp.focus(); return; }
  const sospetti = datiSospetti(testo);
  if (sospetti.length && !confermato) {
    esito.innerHTML = `<p class="errore">Sembra contenere ${esc(sospetti.join(', '))}. Se sono dati di un paziente, toglili.
      <button class="link-btn" type="button" id="aggiungiComunque">Non lo sono, aggiungi</button></p>`;
    esito.querySelector('#aggiungiComunque').addEventListener('click', () => aggiungi(true));
    return;
  }
  const v = await archivio.nuovaVoce({ giorno: st.giorno, tipo: st.tipo, testo });
  await aggiorna(false);
  const nuova = st.vista.querySelector(`.voce[data-id="${v.id}"]`);
  if (nuova && !riduciMovimento()) nuova.classList.add('nuova');
  st.vista.querySelector('#testoVoce').focus();
  sincronizza();
}

async function aggiorna(anima) {
  const fuoco = document.activeElement && document.activeElement.id === 'testoVoce';
  await carica();
  disegnaMese(null);
  disegnaGiorno(anima);
  if (fuoco) st.vista.querySelector('#testoVoce')?.focus();
}

let timerSync = null;
function sincronizza() {
  clearTimeout(timerSync);
  timerSync = setTimeout(() => {
    if (!navigator.onLine) return;
    archivio.sincronizza().catch((e) => avviso(e.message || 'Sincronizzazione non riuscita', { errore: true }));
  }, 1200);
}

/** Dopo una sincronizzazione: ridisegna se il Journal è aperto e non si sta scrivendo. */
export async function ridisegnaSeAperto() {
  if (!st.vista || !st.vista.querySelector('#cal')) return;
  if (document.activeElement && document.activeElement.id === 'testoVoce' && document.activeElement.value) return;
  await carica();
  disegnaMese(null);
  disegnaGiorno(false);
}
