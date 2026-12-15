// StructuRad Sketch — interfaccia: accesso, note, copia e incolla con Claude, bozze.

import { APP, METODICHE, TIPI, CLAUDE_URL, MAX_TESTO, MAX_NOTE_BOZZA } from './config.js';
import { sb, messaggioErrore, suTelefono, impostaTelefono } from './sb.js';
import * as auth from './auth.js';
import * as archivio from './archivio.js';
import * as claude from './claude.js';
import { vistaJournal, ridisegnaSeAperto } from './diario.js';
import { metodica, nomeDistretto, nomeTipo, nomeStato, datiSospetti } from './dati.js';
import { esc, inserisciLogo, avviso, copiaTesto, leggiAppunti, quando, ICONE, sfalsa } from './ui.js';

const vista = document.getElementById('vista');
const schede = document.getElementById('schede');
const menuBtn = document.getElementById('menuBtn');
const menu = document.getElementById('menu');
const statoRete = document.getElementById('statoRete');

const stato = {
  utente: null,          // { id, email }
  filtro: { metodica: '', distretto: '', q: '' },
  scelta: new Set(),     // note scelte per una bozza
  modoScelta: false,
  letta: null,           // bozza letta dalla risposta di Claude, prima di salvarla
};

const PREF = 'sketch.ultimaScelta';
const preferenze = () => { try { return JSON.parse(localStorage.getItem(PREF)) || {}; } catch (_) { return {}; } };
const salvaPreferenze = (p) => { try { localStorage.setItem(PREF, JSON.stringify(p)); } catch (_) { /* niente */ } };

// ─────────────────────────── avvio ───────────────────────────

inserisciLogo(document.querySelector('.testata [data-logo]'));
document.getElementById('menuVersione').textContent = `${APP.nome} · v${APP.versione}`;

if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
  navigator.serviceWorker.register('sw.js').catch(() => { /* l'app funziona anche senza */ });
}

window.addEventListener('hashchange', () => instrada());
window.addEventListener('online', () => { aggiornaRete(); sincronizzaInSilenzio(); });
window.addEventListener('offline', aggiornaRete);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') sincronizzaInSilenzio(); });

menuBtn.addEventListener('click', (e) => { e.stopPropagation(); menu.hidden = !menu.hidden; });
document.addEventListener('click', (e) => { if (!menu.hidden && !menu.contains(e.target)) menu.hidden = true; });
menu.addEventListener('click', async (e) => {
  const azione = e.target.closest('button')?.dataset.azione;
  if (!azione) return;
  menu.hidden = true;
  if (azione === 'sincronizza') await sincronizzaConAvviso();
  if (azione === 'esci') await esci();
});

sb.auth.onAuthStateChange((evento) => {
  if (evento === 'SIGNED_OUT') { stato.utente = null; instrada(); }
});

instrada();

// ─────────────────────────── inattività (solo se non è il telefono personale) ───────────────────────────

const LIMITE_INATTIVITA = 60 * 60 * 1000;
const CHIAVE_ATTIVITA = 'sketch.ultimaAttivita';
let ultimoSegno = 0;
function segnaAttivita() {
  const t = Date.now();
  if (t - ultimoSegno < 5000) return;
  ultimoSegno = t;
  sessionStorage.setItem(CHIAVE_ATTIVITA, String(t));
}
['pointerdown', 'keydown', 'touchstart', 'scroll'].forEach((ev) => window.addEventListener(ev, segnaAttivita, { passive: true, capture: true }));
setInterval(async () => {
  if (!stato.utente || suTelefono()) return;
  const u = Number(sessionStorage.getItem(CHIAVE_ATTIVITA)) || Date.now();
  if (Date.now() - u > LIMITE_INATTIVITA) {
    await esci();
    avviso('Sei uscito dopo un\'ora di inattività.');
  }
}, 30000);

// ─────────────────────────── accesso ───────────────────────────

/** Restituisce true se si può entrare; altrimenti mostra la schermata giusta. */
async function controllaAccesso() {
  let sessione = null;
  try { sessione = await auth.sessioneCorrente(); } catch (_) { sessione = null; }
  if (!sessione) { vistaAccesso(); return false; }

  // per entrare bastano email e password (il codice dell'authenticator serve solo per le
  // impostazioni avanzate di MRInsight). Il database lo conferma con accesso_forte().
  if (!stato.utente || stato.utente.id !== sessione.user.id) {
    if (navigator.onLine && !(await auth.accessoForte())) {
      // database ancora senza la migrazione 0008: chiede il codice come prima
      let liv = null;
      try { liv = await auth.livello(); } catch (_) { liv = null; }
      if (liv && liv.currentLevel !== 'aal2') {
        try {
          const f = await auth.fattoreTotp();
          if (f) { vistaCodice(f.id); return false; }
        } catch (e) { vistaAccesso(messaggioErrore(e)); return false; }
      }
      // es. telefono chiave revocato in MRInsight
      await esci();
      vistaAccesso('Accesso non più valido: entra di nuovo.');
      return false;
    }
    stato.utente = { id: sessione.user.id, email: sessione.user.email };
    await archivio.controllaUtente(stato.utente.id);
    sincronizzaInSilenzio();
  }
  document.getElementById('menuUtente').textContent = stato.utente.email || '';
  return true;
}

function mostraNavigazione(si) {
  schede.hidden = !si;
  menuBtn.hidden = !si;
  aggiornaRete();
  if (!si) { menu.hidden = true; statoRete.hidden = true; }
}

function vistaAccesso(errore = '') {
  mostraNavigazione(false);
  const telefono = suTelefono() || window.matchMedia('(pointer: coarse)').matches;
  vista.innerHTML = `
    <section class="accesso">
      <div class="accesso-eroe">
        <div class="accesso-logo" data-logo-eroe></div>
        <h1>Structu<b>Rad</b><span class="mano">Sketch</span></h1>
        <p>Appunti di reparto, una nota alla volta.<br>Entra con l'account di MRInsight.</p>
      </div>
      <form class="foglio" id="formAccesso" novalidate>
        <div class="campo">
          <label for="email">Email</label>
          <input class="input" id="email" type="email" autocomplete="username" inputmode="email" required>
        </div>
        <div class="campo">
          <label for="password">Password</label>
          <input class="input" id="password" type="password" autocomplete="current-password" required>
        </div>
        <label class="spunta-campo campo">
          <input type="checkbox" id="telefono" ${telefono ? 'checked' : ''}>
          <span>È il mio telefono: resta collegato. Lascialo spento su PC o dispositivi condivisi.</span>
        </label>
        <button class="btn primario pieno" type="submit">Entra</button>
        ${errore ? `<p class="errore">${esc(errore)}</p>` : ''}
      </form>
    </section>`;
  inserisciLogo(vista.querySelector('[data-logo-eroe]'), { disegna: true });
  const form = document.getElementById('formAccesso');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const email = form.email.value.trim();
    const password = form.password.value;
    if (!email || !password) { mostraErrore(form, 'Inserisci email e password.'); return; }
    const btn = form.querySelector('button');
    btn.disabled = true; btn.textContent = 'Accesso…';
    try {
      impostaTelefono(form.telefono.checked);
      await auth.accedi(email, password);
      instrada();
    } catch (err) {
      btn.disabled = false; btn.textContent = 'Entra';
      mostraErrore(form, messaggioErrore(err));
    }
  });
}

function vistaCodice(factorId, errore = '') {
  mostraNavigazione(false);
  vista.innerHTML = `
    <section class="accesso">
      <div class="accesso-eroe">
        <h1>Secondo <b>fattore</b></h1>
        <p>Inserisci il codice a 6 cifre dell'app authenticator (lo stesso di MRInsight).</p>
      </div>
      <form class="foglio" id="formCodice" novalidate>
        <div class="campo">
          <label for="codice">Codice</label>
          <input class="input" id="codice" inputmode="numeric" autocomplete="one-time-code" pattern="[0-9]*" maxlength="6" required>
        </div>
        <button class="btn primario pieno" type="submit">Conferma</button>
        <div class="azioni"><button class="link-btn" type="button" id="annulla">Annulla ed esci</button></div>
        ${errore ? `<p class="errore">${esc(errore)}</p>` : ''}
      </form>
    </section>`;
  const form = document.getElementById('formCodice');
  form.codice.focus();
  document.getElementById('annulla').addEventListener('click', esci);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const codice = form.codice.value.replace(/\D/g, '');
    if (codice.length !== 6) { mostraErrore(form, 'Il codice ha 6 cifre.'); return; }
    const btn = form.querySelector('button[type=submit]');
    btn.disabled = true;
    try {
      await auth.verificaCodice(factorId, codice);
      location.hash = '#/note';
      instrada();
    } catch (err) {
      btn.disabled = false;
      mostraErrore(form, messaggioErrore(err));
    }
  });
}

function mostraErrore(contenitore, testo) {
  let p = contenitore.querySelector('.errore');
  if (!p) { p = document.createElement('p'); p.className = 'errore'; contenitore.appendChild(p); }
  p.textContent = testo;
}

async function esci() {
  try { await archivio.svuota(); } catch (_) { /* niente */ }
  await auth.esci();
  stato.utente = null;
  stato.scelta.clear();
  location.hash = '';
  instrada();
}

// ─────────────────────────── rete e sincronizzazione ───────────────────────────

async function aggiornaRete() {
  if (!stato.utente) { statoRete.hidden = true; return; }
  const inAttesa = (await archivio.quanteDaInviare().catch(() => 0)) + (await archivio.vociDaInviare().catch(() => 0));
  const offline = !navigator.onLine;
  statoRete.hidden = !offline && !inAttesa;
  statoRete.classList.toggle('offline', offline);
  statoRete.textContent = offline
    ? (inAttesa ? `offline · ${inAttesa} da inviare` : 'offline')
    : `${inAttesa} da inviare`;
}

async function sincronizzaInSilenzio() {
  if (!stato.utente || !navigator.onLine) return;
  try {
    await archivio.sincronizza();
  } catch (e) {
    if (e && (e.code === '42501' || String(e.message).includes('JWT'))) avviso(messaggioErrore(e), { errore: true });
  }
  await aggiornaRete();
  // aggiorna la vista se mostra delle note
  const rotta = location.hash.split('/')[1] || 'note';
  if (['note', 'nota'].includes(rotta) && !vista.querySelector('textarea, input.cerca:focus')) instrada({ silenziosa: true });
  if (rotta === 'journal') ridisegnaSeAperto();
}

async function sincronizzaConAvviso() {
  if (!navigator.onLine) { avviso('Sei offline: le note partiranno quando torna la rete.'); return; }
  try {
    await archivio.sincronizza();
    avviso('Note sincronizzate');
  } catch (e) {
    avviso(messaggioErrore(e), { errore: true });
  }
  await aggiornaRete();
  instrada({ silenziosa: true });
}

// ─────────────────────────── instradamento ───────────────────────────

async function instrada({ silenziosa = false } = {}) {
  if (!(await controllaAccesso())) return;
  mostraNavigazione(true);
  const [, rotta = 'note', param = ''] = location.hash.split('/');
  schede.querySelectorAll('[data-scheda]').forEach((a) => a.classList.toggle('attiva', a.dataset.scheda === (rotta === 'bozza' ? 'bozze' : rotta === 'nota' ? 'note' : rotta)));
  muoviPillola();
  if (!silenziosa) window.scrollTo(0, 0);
  if (rotta !== 'note') { stato.modoScelta = false; stato.scelta.clear(); }
  const n = ++giro;
  await disegnaRotta(rotta, param);
  if (!silenziosa && n === giro) entraVista();
}

let giro = 0;

/** La pillola gialla scivola sotto la scheda attiva. */
function muoviPillola() {
  const p = document.getElementById('schedePillola');
  const a = schede.querySelector('[data-scheda].attiva');
  p.classList.toggle('visibile', Boolean(a));
  if (!a) return;
  requestAnimationFrame(() => {
    p.style.width = `${a.offsetWidth}px`;
    p.style.transform = `translateX(${a.offsetLeft}px)`;
  });
}
window.addEventListener('resize', muoviPillola);
function disegnaRotta(rotta, param) {
  switch (rotta) {
    case 'nuova': return vistaModulo();
    case 'modifica': return vistaModulo(param);
    case 'nota': return vistaNota(param);
    case 'claude': return vistaClaude(param.split(',').filter(Boolean));
    case 'bozze': return vistaBozze();
    case 'bozza': return vistaBozza(param);
    case 'journal': return vistaJournal(vista, param);
    default: return vistaNote();
  }
}

/** Ogni schermata entra con una breve dissolvenza dal basso (niente se si chiede meno movimento). */
function entraVista() {
  vista.classList.remove('vista-entra');
  void vista.offsetWidth;
  vista.classList.add('vista-entra');
}

const tornaIndietro = (href, titolo) => `
  <div class="titolo-vista">
    <a class="indietro" href="${href}" aria-label="Indietro">${ICONE.indietro}</a>
    <h1>${esc(titolo)}</h1>
  </div>`;

const luogo = (n) => `${metodica(n.metodica)?.sigla ?? n.metodica.toUpperCase()} · ${nomeDistretto(n.metodica, n.distretto)}`;

// ─────────────────────────── elenco delle note ───────────────────────────

async function vistaNote() {
  const tutte = await archivio.note();
  const f = stato.filtro;
  const m = metodica(f.metodica);
  const q = f.q.trim().toLowerCase();
  const visibili = tutte.filter((n) =>
    (!f.metodica || n.metodica === f.metodica)
    && (!f.distretto || n.distretto === f.distretto)
    && (f.archiviate ? n.stato === 'archiviata' : n.stato !== 'archiviata')
    && (!q || n.testo.toLowerCase().includes(q)));

  vista.innerHTML = `
    <div class="titolo-vista">
      <h1>${f.archiviate ? 'Archiviate' : 'Note'}</h1>
      ${tutte.length ? `<button class="link-btn" type="button" id="scegli">${stato.modoScelta ? 'Annulla' : 'Crea bozza'}</button>` : ''}
    </div>
    <div class="chips scorre" role="group" aria-label="Metodica">
      <button class="chip ${!f.metodica ? 'sel' : ''}" data-metodica="">Tutte</button>
      ${METODICHE.map((x) => `<button class="chip sigla ${f.metodica === x.id ? 'sel' : ''}" data-metodica="${x.id}">${x.sigla}</button>`).join('')}
      <button class="chip ${f.archiviate ? 'sel' : ''}" data-archiviate>Archiviate</button>
    </div>
    ${m ? `<div class="chips scorre" role="group" aria-label="Distretto">
      <button class="chip ${!f.distretto ? 'sel' : ''}" data-distretto="">Tutti</button>
      ${m.distretti.map(([id, nome]) => `<button class="chip ${f.distretto === id ? 'sel' : ''}" data-distretto="${id}">${esc(nome)}</button>`).join('')}
    </div>` : ''}
    <input class="cerca" type="search" placeholder="Cerca nel testo" value="${esc(f.q)}" aria-label="Cerca nel testo">
    ${stato.modoScelta ? '<p class="info">Scegli le note da trasformare in una bozza: stessa metodica e stesso distretto, al massimo 10.</p>' : ''}
    <div class="lista" id="lista">
      ${visibili.length ? visibili.map((n, i) => schedaNota(n, i)).join('') : vuotoNote(tutte.length)}
    </div>
    <div class="barra-scelta" id="barraScelta" hidden>
      <span id="contaScelta"></span>
      <button class="btn primario" type="button" id="preparaScelta">Prepara per Claude</button>
    </div>`;

  sfalsa(vista);
  vista.querySelectorAll('[data-metodica]').forEach((b) => b.addEventListener('click', () => {
    f.metodica = b.dataset.metodica; f.distretto = ''; f.archiviate = false; vistaNote();
  }));
  vista.querySelector('[data-archiviate]')?.addEventListener('click', () => { f.archiviate = !f.archiviate; vistaNote(); });
  vista.querySelectorAll('[data-distretto]').forEach((b) => b.addEventListener('click', () => { f.distretto = b.dataset.distretto; vistaNote(); }));
  const cerca = vista.querySelector('.cerca');
  cerca.addEventListener('input', () => {
    f.q = cerca.value;
    const qq = f.q.trim().toLowerCase();
    vista.querySelectorAll('.nota').forEach((el) => { el.hidden = qq && !el.dataset.testo.includes(qq); });
  });
  vista.querySelector('#scegli')?.addEventListener('click', () => {
    stato.modoScelta = !stato.modoScelta; stato.scelta.clear(); vistaNote();
  });
  vista.querySelectorAll('.nota').forEach((el) => el.addEventListener('click', (e) => {
    if (!stato.modoScelta) return;
    e.preventDefault();
    sceltaNota(el, tutte);
  }));
  document.getElementById('preparaScelta').addEventListener('click', () => {
    if (stato.scelta.size) location.hash = `#/claude/${[...stato.scelta].join(',')}`;
  });
  aggiornaBarraScelta();
}

function schedaNota(n, i = 0) {
  const attesa = n.sync !== 'ok';
  return `
    <a class="nota ${stato.scelta.has(n.id) ? 'scelta' : ''}" href="#/nota/${n.id}" data-id="${n.id}" data-i="${i}" data-testo="${esc(n.testo.toLowerCase())}">
      ${stato.modoScelta ? `<span class="spunta" aria-hidden="true">${ICONE.spunta}</span>` : ''}
      <div class="nota-testa">
        <span class="nota-luogo">${esc(luogo(n))}</span>
        ${n.tipo ? `<span class="badge tipo">${esc(nomeTipo(n.tipo))}</span>` : ''}
        ${n.stato === 'in_bozza' ? '<span class="badge bozza">In bozza</span>' : ''}
        ${n.stato === 'pubblicata' ? '<span class="badge ok">Pubblicata</span>' : ''}
      </div>
      <p class="nota-testo">${esc(n.testo)}</p>
      <div class="nota-piede">
        <span>${esc(quando(n.created_at))}</span>
        ${attesa ? '<span class="badge attesa">Da inviare</span>' : ''}
      </div>
    </a>`;
}

function vuotoNote(totale) {
  if (totale) return '<p class="vuoto">Nessuna nota con questi filtri.</p>';
  return `<p class="vuoto"><span class="mano">Pagina bianca…</span>Scrivi la prima nota con il pulsante <b>+</b> in basso.</p>`;
}

function sceltaNota(el, tutte) {
  const n = tutte.find((x) => x.id === el.dataset.id);
  if (!n) return;
  if (stato.scelta.has(n.id)) {
    stato.scelta.delete(n.id);
  } else {
    const prima = tutte.find((x) => stato.scelta.has(x.id));
    if (prima && (prima.metodica !== n.metodica || prima.distretto !== n.distretto)) {
      avviso('Le note di una bozza devono essere dello stesso distretto.');
      return;
    }
    if (n.stato === 'pubblicata') { avviso('Questa nota è già pubblicata.'); return; }
    if (stato.scelta.size >= MAX_NOTE_BOZZA) { avviso(`Al massimo ${MAX_NOTE_BOZZA} note per bozza.`); return; }
    stato.scelta.add(n.id);
  }
  el.classList.toggle('scelta', stato.scelta.has(n.id));
  aggiornaBarraScelta();
}

function aggiornaBarraScelta() {
  const barra = document.getElementById('barraScelta');
  if (!barra) return;
  barra.hidden = !stato.modoScelta || !stato.scelta.size;
  const n = stato.scelta.size;
  document.getElementById('contaScelta').textContent = `${n} ${n === 1 ? 'nota scelta' : 'note scelte'}`;
}

// ─────────────────────────── nuova nota / modifica ───────────────────────────

async function vistaModulo(id = '') {
  const esistente = id ? await archivio.nota(id) : null;
  if (id && !esistente) { location.hash = '#/note'; return; }
  const pref = preferenze();
  const val = {
    metodica: esistente?.metodica || stato.filtro.metodica || pref.metodica || 'rm',
    distretto: esistente?.distretto || stato.filtro.distretto || (pref.metodica === (stato.filtro.metodica || pref.metodica) ? pref.distretto : '') || '',
    tipo: esistente?.tipo || '',
    testo: esistente?.testo || sessionStorage.getItem('sketch.bozzaTesto') || '',
  };
  if (!metodica(val.metodica)?.distretti.some(([d]) => d === val.distretto)) val.distretto = '';

  const disegna = () => {
    const m = metodica(val.metodica);
    vista.innerHTML = `
      ${tornaIndietro(esistente ? `#/nota/${esistente.id}` : '#/note', esistente ? 'Modifica nota' : 'Nuova nota')}
      <div class="campo">
        <span class="etichetta">Metodica</span>
        <div class="chips" role="group" aria-label="Metodica">
          ${METODICHE.map((x) => `<button type="button" class="chip sigla ${val.metodica === x.id ? 'sel' : ''}" data-metodica="${x.id}">${x.sigla}</button>`).join('')}
        </div>
      </div>
      <div class="campo">
        <span class="etichetta">Distretto</span>
        <div class="chips" role="group" aria-label="Distretto">
          ${m.distretti.map(([d, nome]) => `<button type="button" class="chip ${val.distretto === d ? 'sel' : ''}" data-distretto="${d}">${esc(nome)}</button>`).join('')}
        </div>
      </div>
      <div class="campo">
        <span class="etichetta">Tipo (facoltativo)</span>
        <div class="chips" role="group" aria-label="Tipo">
          ${TIPI.map(([t, nome]) => `<button type="button" class="chip ${val.tipo === t ? 'sel' : ''}" data-tipo="${t}">${esc(nome)}</button>`).join('')}
        </div>
      </div>
      <div class="promemoria">${ICONE.avviso}<span>Niente dati dei pazienti: nomi, date di nascita, numeri d'accesso.</span></div>
      <div class="campo">
        <label for="testo">Nota</label>
        <textarea class="input mano" id="testo" maxlength="${MAX_TESTO}" placeholder="Cosa hai visto, cosa vuoi ricordare… (puoi dettare con il microfono della tastiera)">${esc(val.testo)}</textarea>
        <p class="contatore" id="contatore"></p>
      </div>
      <div id="esito"></div>
      <button class="btn primario pieno" type="button" id="salva">${esistente ? 'Salva le modifiche' : 'Salva la nota'}</button>`;

    vista.querySelectorAll('[data-metodica]').forEach((b) => b.addEventListener('click', () => {
      if (val.metodica !== b.dataset.metodica) { val.metodica = b.dataset.metodica; val.distretto = ''; }
      val.testo = document.getElementById('testo').value; disegna();
    }));
    vista.querySelectorAll('[data-distretto]').forEach((b) => b.addEventListener('click', () => {
      val.distretto = b.dataset.distretto; val.testo = document.getElementById('testo').value; disegna();
    }));
    vista.querySelectorAll('[data-tipo]').forEach((b) => b.addEventListener('click', () => {
      val.tipo = val.tipo === b.dataset.tipo ? '' : b.dataset.tipo; val.testo = document.getElementById('testo').value; disegna();
    }));
    const ta = document.getElementById('testo');
    const conta = () => {
      document.getElementById('contatore').textContent = `${ta.value.length} / ${MAX_TESTO}`;
      if (!esistente) sessionStorage.setItem('sketch.bozzaTesto', ta.value); // non perdere il testo se si cambia schermata
    };
    ta.addEventListener('input', conta);
    conta();
    document.getElementById('salva').addEventListener('click', () => salva(false));
  };

  async function salva(confermato) {
    const testo = document.getElementById('testo').value.trim();
    const esito = document.getElementById('esito');
    if (!val.distretto) { esito.innerHTML = '<p class="errore">Scegli il distretto.</p>'; return; }
    if (!testo) { esito.innerHTML = '<p class="errore">La nota è vuota.</p>'; return; }
    const sospetti = datiSospetti(testo);
    if (sospetti.length && !confermato) {
      esito.innerHTML = `<div class="errore">Il testo sembra contenere ${esc(sospetti.join(', '))}. Se sono dati di un paziente, toglili.
        <div class="azioni"><button class="btn" type="button" id="salvaComunque">Non sono dati di pazienti, salva</button></div></div>`;
      document.getElementById('salvaComunque').addEventListener('click', () => salva(true));
      return;
    }
    const dati = { metodica: val.metodica, distretto: val.distretto, tipo: val.tipo || null, testo };
    if (esistente) await archivio.modifica(esistente.id, dati);
    else await archivio.crea(dati);
    salvaPreferenze({ metodica: val.metodica, distretto: val.distretto });
    sessionStorage.removeItem('sketch.bozzaTesto');
    avviso(navigator.onLine ? 'Nota salvata' : 'Nota salvata sul telefono: partirà quando torna la rete');
    location.hash = esistente ? `#/nota/${esistente.id}` : '#/note';
    sincronizzaInSilenzio();
  }

  disegna();
}

// ─────────────────────────── dettaglio della nota ───────────────────────────

async function vistaNota(id) {
  const n = await archivio.nota(id);
  if (!n) { location.hash = '#/note'; return; }
  const archiviata = n.stato === 'archiviata';
  vista.innerHTML = `
    ${tornaIndietro('#/note', 'Nota')}
    <article class="foglio">
      <div class="nota-testa">
        <span class="nota-luogo">${esc(luogo(n))}</span>
        ${n.tipo ? `<span class="badge tipo">${esc(nomeTipo(n.tipo))}</span>` : ''}
        <span class="badge ${n.stato === 'pubblicata' ? 'ok' : n.stato === 'in_bozza' ? 'bozza' : ''}">${esc(nomeStato[n.stato] || n.stato)}</span>
      </div>
      <p class="foglio-testo">${esc(n.testo)}</p>
      <dl class="dati">
        <dt>Scritta</dt><dd>${esc(quando(n.created_at))}</dd>
        ${n.updated_at && n.updated_at !== n.created_at ? `<dt>Modificata</dt><dd>${esc(quando(n.updated_at))}</dd>` : ''}
        <dt>Sincronizzata</dt><dd>${n.sync === 'ok' ? 'sì' : 'no, partirà quando c\'è rete'}</dd>
      </dl>
    </article>
    <div class="azioni">
      ${n.stato !== 'pubblicata' && !archiviata ? `<a class="btn primario" href="#/claude/${n.id}">${ICONE.stella} Prepara per Claude</a>` : ''}
      <a class="btn" href="#/modifica/${n.id}">${ICONE.matita} Modifica</a>
    </div>
    <div class="azioni">
      <button class="btn" type="button" id="archivia">${archiviata ? 'Ripristina' : 'Archivia'}</button>
      <button class="btn pericolo" type="button" id="elimina">Elimina</button>
    </div>
    <div id="conferma"></div>`;

  document.getElementById('archivia').addEventListener('click', async () => {
    await archivio.modifica(n.id, { stato: archiviata ? 'nota' : 'archiviata' });
    avviso(archiviata ? 'Nota ripristinata' : 'Nota archiviata');
    sincronizzaInSilenzio();
    location.hash = '#/note';
  });
  document.getElementById('elimina').addEventListener('click', () => {
    const box = document.getElementById('conferma');
    box.innerHTML = `<div class="errore">Eliminare la nota? Non si potrà recuperare.
      <div class="azioni"><button class="btn pericolo" type="button" id="eliminaSi">Sì, elimina</button>
      <button class="btn" type="button" id="eliminaNo">Annulla</button></div></div>`;
    document.getElementById('eliminaNo').addEventListener('click', () => { box.innerHTML = ''; });
    document.getElementById('eliminaSi').addEventListener('click', async () => {
      await archivio.elimina(n.id);
      avviso('Nota eliminata');
      sincronizzaInSilenzio();
      location.hash = '#/note';
    });
  });
}

// ─────────────────────────── copia e incolla con Claude ───────────────────────────

async function vistaClaude(ids) {
  const tutte = await archivio.note();
  const note = ids.map((id) => tutte.find((n) => n.id === id)).filter(Boolean);
  if (!note.length) { location.hash = '#/note'; return; }
  if (note.length > MAX_NOTE_BOZZA || note.some((n) => n.metodica !== note[0].metodica || n.distretto !== note[0].distretto)) {
    avviso('Le note di una bozza devono essere dello stesso distretto (al massimo 10).', { errore: true });
    location.hash = '#/note';
    return;
  }
  stato.letta = null;
  const indietro = note.length === 1 ? `#/nota/${note[0].id}` : '#/note';

  vista.innerHTML = `
    ${tornaIndietro(indietro, 'Bozza con Claude')}
    <p class="info">${esc(luogo(note[0]))} · ${note.length} ${note.length === 1 ? 'nota' : 'note'}. Usa il tuo abbonamento: nessun costo in più.</p>
    <div class="passo" id="passo1">
      <span class="passo-num">1</span>
      <div class="passo-corpo">
        <h2>Copia il testo per Claude</h2>
        <p>Istruzioni e note, già pronte da incollare.</p>
        <button class="btn primario" type="button" id="copia">${ICONE.copia} Copia</button>
        <div id="esitoCopia"></div>
      </div>
    </div>
    <div class="passo" id="passo2">
      <span class="passo-num">2</span>
      <div class="passo-corpo">
        <h2>Incollalo in una chat nuova di Claude</h2>
        <p>Aspetta la risposta, poi tieni premuto e copiala tutta.</p>
        <a class="btn" href="${CLAUDE_URL}" target="_blank" rel="noopener noreferrer">${ICONE.esterno} Apri Claude</a>
      </div>
    </div>
    <div class="passo" id="passo3">
      <span class="passo-num">3</span>
      <div class="passo-corpo">
        <h2>Incolla qui la risposta</h2>
        <textarea class="input" id="risposta" placeholder="La risposta di Claude (inizia con { )"></textarea>
        <div class="azioni">
          <button class="btn" type="button" id="incolla">${ICONE.incolla} Incolla</button>
          <button class="btn primario" type="button" id="leggi">Leggi la bozza</button>
        </div>
        <div id="esitoLettura"></div>
      </div>
    </div>
    <div id="anteprima"></div>`;

  const copia = async (confermato) => {
    const esito = document.getElementById('esitoCopia');
    const sospetti = datiSospetti(note.map((n) => n.testo).join('\n'));
    if (sospetti.length && !confermato) {
      esito.innerHTML = `<div class="errore">Il testo sembra contenere ${esc(sospetti.join(', '))}. Correggi la nota se sono dati di un paziente.
        <div class="azioni"><button class="btn" type="button" id="copiaComunque">Non sono dati di pazienti, copia</button></div></div>`;
      document.getElementById('copiaComunque').addEventListener('click', () => copia(true));
      return;
    }
    try {
      await copiaTesto(claude.preparaTesto(note));
      esito.innerHTML = '';
      document.getElementById('passo1').classList.add('fatto');
      avviso('Testo copiato: incollalo in Claude');
    } catch (_) {
      // ripiego: il testo da selezionare a mano
      esito.innerHTML = `<p class="errore">Il telefono non ha permesso la copia automatica: tieni premuto nel riquadro, «Seleziona tutto» e «Copia».</p>
        <textarea class="input" readonly id="testoManuale"></textarea>`;
      const manuale = document.getElementById('testoManuale');
      manuale.value = claude.preparaTesto(note);
      manuale.focus();
      manuale.select();
    }
  };
  document.getElementById('copia').addEventListener('click', () => copia(false));
  document.getElementById('passo2').querySelector('a').addEventListener('click', () => document.getElementById('passo2').classList.add('fatto'));

  const ta = document.getElementById('risposta');
  document.getElementById('incolla').addEventListener('click', async () => {
    const t = await leggiAppunti();
    if (t == null) { avviso('Tieni premuto nel riquadro e scegli «Incolla».'); ta.focus(); return; }
    ta.value = t;
  });
  document.getElementById('leggi').addEventListener('click', () => {
    const esito = document.getElementById('esitoLettura');
    try {
      stato.letta = claude.leggiRisposta(ta.value);
    } catch (e) {
      stato.letta = null;
      esito.innerHTML = `<p class="errore">${esc(e.message)}</p>`;
      document.getElementById('anteprima').innerHTML = '';
      return;
    }
    esito.innerHTML = '';
    document.getElementById('passo3').classList.add('fatto');
    const box = document.getElementById('anteprima');
    box.innerHTML = `
      <p class="sezione">Anteprima</p>
      ${anteprimaBozza(stato.letta.titolo, stato.letta.kind, stato.letta.content)}
      <div class="azioni"><button class="btn primario pieno" type="button" id="salvaBozza">Salva la bozza</button></div>
      <div id="esitoSalva"></div>`;
    box.scrollIntoView({ behavior: 'smooth', block: 'start' });
    document.getElementById('salvaBozza').addEventListener('click', async (e) => {
      const btn = e.currentTarget;
      const esitoSalva = document.getElementById('esitoSalva');
      if (!navigator.onLine) { esitoSalva.innerHTML = '<p class="errore">Serve la rete per salvare la bozza.</p>'; return; }
      btn.disabled = true; btn.textContent = 'Salvataggio…';
      try {
        await archivio.sincronizza(); // le note devono esistere su Supabase
        const idBozza = await claude.salvaBozza(note, stato.letta);
        await archivio.modificaMolte(note.map((n) => n.id), { stato: 'in_bozza' });
        sincronizzaInSilenzio();
        avviso('Bozza salvata');
        location.hash = `#/bozza/${idBozza}`;
      } catch (err) {
        btn.disabled = false; btn.textContent = 'Salva la bozza';
        esitoSalva.innerHTML = `<p class="errore">${esc(messaggioErrore(err))}</p>`;
      }
    });
  });
}

// ─────────────────────────── bozze ───────────────────────────

const nomeStatoBozza = { da_rivedere: 'Da rivedere', pubblicata: 'Pubblicata', scartata: 'Scartata' };

async function vistaBozze() {
  vista.innerHTML = `<div class="titolo-vista"><h1>Bozze</h1></div><p class="vuoto">Caricamento…</p>`;
  if (!navigator.onLine) {
    vista.innerHTML = `<div class="titolo-vista"><h1>Bozze</h1></div><p class="vuoto">Le bozze si vedono solo con la rete.</p>`;
    return;
  }
  let elenco;
  try { elenco = await claude.bozze(); } catch (e) {
    vista.innerHTML = `<div class="titolo-vista"><h1>Bozze</h1></div><p class="errore">${esc(messaggioErrore(e))}</p>`;
    return;
  }
  vista.innerHTML = `
    <div class="titolo-vista"><h1>Bozze</h1></div>
    <p class="info">Le bozze si rivedono e si pubblicano dal PC, nella sezione «Da Sketch» dell'app della metodica (per la RM: MRInsight, rm.structurad.it).</p>
    <div class="lista">
      ${elenco.length ? elenco.map((b) => `
        <a class="nota" href="#/bozza/${b.id}">
          <div class="nota-testa">
            <span class="nota-luogo">${esc(luogo(b))}</span>
            <span class="badge tipo">${b.kind === 'protocollo' ? 'Protocollo' : 'Appunti'}</span>
            <span class="badge ${b.stato === 'pubblicata' ? 'ok' : b.stato === 'da_rivedere' ? 'bozza' : ''}">${esc(nomeStatoBozza[b.stato] || b.stato)}</span>
          </div>
          <p class="nota-testo">${esc(b.titolo)}</p>
          <div class="nota-piede"><span>${esc(quando(b.created_at))}</span><span>${b.note_ids.length} ${b.note_ids.length === 1 ? 'nota' : 'note'}</span></div>
        </a>`).join('') : '<p class="vuoto"><span class="mano">Ancora niente</span>Scegli «Crea bozza» nelle note per prepararne una con Claude.</p>'}
    </div>`;
}

async function vistaBozza(id) {
  vista.innerHTML = `${tornaIndietro('#/bozze', 'Bozza')}<p class="vuoto">Caricamento…</p>`;
  let b;
  try { b = await claude.bozza(id); } catch (e) {
    vista.innerHTML = `${tornaIndietro('#/bozze', 'Bozza')}<p class="errore">${esc(messaggioErrore(e))}</p>`;
    return;
  }
  if (!b) { location.hash = '#/bozze'; return; }
  vista.innerHTML = `
    ${tornaIndietro('#/bozze', 'Bozza')}
    <p class="info">${esc(luogo(b))} · ${esc(nomeStatoBozza[b.stato] || b.stato)} · ${esc(quando(b.created_at))}</p>
    ${anteprimaBozza(b.titolo, b.kind, b.content)}
    ${b.stato === 'da_rivedere' ? `<div class="azioni"><button class="btn pericolo" type="button" id="scarta">Scarta la bozza</button></div><div id="conferma"></div>` : ''}`;
  document.getElementById('scarta')?.addEventListener('click', () => {
    const box = document.getElementById('conferma');
    box.innerHTML = `<div class="errore">Scartare la bozza? Le note tornano disponibili per un'altra bozza.
      <div class="azioni"><button class="btn pericolo" type="button" id="scartaSi">Sì, scarta</button>
      <button class="btn" type="button" id="scartaNo">Annulla</button></div></div>`;
    document.getElementById('scartaNo').addEventListener('click', () => { box.innerHTML = ''; });
    document.getElementById('scartaSi').addEventListener('click', async () => {
      try {
        await claude.scartaBozza(b.id);
        const locali = await archivio.note();
        const daRiaprire = b.note_ids.filter((nid) => locali.some((n) => n.id === nid && n.stato === 'in_bozza'));
        if (daRiaprire.length) await archivio.modificaMolte(daRiaprire, { stato: 'nota' });
        sincronizzaInSilenzio();
        avviso('Bozza scartata');
        location.hash = '#/bozze';
      } catch (e) {
        avviso(messaggioErrore(e), { errore: true });
      }
    });
  });
}

/** Anteprima di sola lettura: il testo dei blocchi viene mostrato come testo, mai come HTML. */
function anteprimaBozza(titolo, kind, content) {
  const testoDa = (html) => new DOMParser().parseFromString(`<!doctype html><body>${html ?? ''}`, 'text/html').body.textContent || '';
  const blocchi = (content?.blocks || []).map((b) => {
    if (b.type === 'tabella') {
      const righe = Array.isArray(b.righe) ? b.righe : [];
      return `<div class="bz-tabella"><table>${righe.map((r, i) => `<tr>${r.map((c) => i === 0 ? `<th>${esc(testoDa(c))}</th>` : `<td>${esc(testoDa(c))}</td>`).join('')}</tr>`).join('')}</table></div>`;
    }
    const classe = { titolo: 'bz-titolo', sottotitolo: 'bz-sottotitolo', puntato: 'bz-puntato', nota: 'bz-nota', pitfall: 'bz-pitfall', check: 'bz-check' }[b.type] || 'bz-testo';
    return `<p class="${classe}">${esc(testoDa(b.html))}</p>`;
  }).join('');
  return `<article class="bozza-anteprima"><span class="badge tipo">${kind === 'protocollo' ? 'Protocollo' : 'Appunti'}</span><h2>${esc(titolo)}</h2>${blocchi}</article>`;
}
