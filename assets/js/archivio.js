// Note salvate sul telefono (IndexedDB) e sincronizzate con Supabase.
//
// Ogni nota locale ha un campo «sync»:
//   'ok'          uguale a quella su Supabase
//   'da_inviare'  creata o modificata qui, ancora da mandare
//   'da_eliminare' eliminata qui, ancora da cancellare su Supabase
// L'id lo genera il telefono: reinviare la stessa nota non crea doppioni.

import { sb } from './sb.js';

const DB = 'structurad-sketch';
const VERSIONE = 2; // 2: archivio «diario» per il Journal
const CAMPI = ['id', 'metodica', 'distretto', 'tipo', 'testo', 'stato', 'created_at'];
const LIMITE_SCARICO = 1000;

let dbPromessa = null;

function apri() {
  if (!dbPromessa) {
    dbPromessa = new Promise((ok, ko) => {
      const r = indexedDB.open(DB, VERSIONE);
      r.onupgradeneeded = () => {
        const db = r.result;
        if (!db.objectStoreNames.contains('note')) db.createObjectStore('note', { keyPath: 'id' });
        if (!db.objectStoreNames.contains('meta')) db.createObjectStore('meta', { keyPath: 'k' });
        if (!db.objectStoreNames.contains('diario')) db.createObjectStore('diario', { keyPath: 'id' });
      };
      r.onsuccess = () => ok(r.result);
      r.onerror = () => ko(r.error);
    });
  }
  return dbPromessa;
}

async function tx(store, modo, lavoro) {
  const db = await apri();
  return new Promise((ok, ko) => {
    const t = db.transaction(store, modo);
    const s = t.objectStore(store);
    let risultato;
    Promise.resolve(lavoro(s, (v) => { risultato = v; })).catch(ko);
    t.oncomplete = () => ok(risultato);
    t.onerror = () => ko(t.error);
    t.onabort = () => ko(t.error);
  });
}

const richiesta = (r) => new Promise((ok, ko) => { r.onsuccess = () => ok(r.result); r.onerror = () => ko(r.error); });

async function tutteGrezze() {
  return tx('note', 'readonly', async (s, fine) => fine(await richiesta(s.getAll())));
}

async function metti(note) {
  return tx('note', 'readwrite', (s) => { note.forEach((n) => s.put(n)); });
}

async function togli(ids) {
  return tx('note', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });
}

// ─────────────── API per l'interfaccia ───────────────

/** Note visibili (non eliminate), dalla più recente. */
export async function note() {
  const tutte = await tutteGrezze();
  return tutte.filter((n) => n.sync !== 'da_eliminare')
    .sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)));
}

export async function nota(id) {
  const n = await tx('note', 'readonly', async (s, fine) => fine(await richiesta(s.get(id))));
  return n && n.sync !== 'da_eliminare' ? n : null;
}

export async function quanteDaInviare() {
  return (await tutteGrezze()).filter((n) => n.sync !== 'ok').length;
}

/** Crea una nota nuova (solo sul telefono, poi la sincronizzazione la manda). */
export async function crea({ metodica, distretto, tipo, testo }) {
  const ora = new Date().toISOString();
  const n = {
    id: crypto.randomUUID(), metodica, distretto, tipo: tipo || null, testo,
    stato: 'nota', created_at: ora, updated_at: ora, sync: 'da_inviare', inviata: false,
  };
  await metti([n]);
  return n;
}

export async function modifica(id, cambi) {
  const n = await nota(id);
  if (!n) throw new Error('nota non trovata');
  const nuova = { ...n, ...cambi, updated_at: new Date().toISOString(), sync: 'da_inviare' };
  await metti([nuova]);
  return nuova;
}

export async function modificaMolte(ids, cambi) {
  const tutte = await tutteGrezze();
  const ora = new Date().toISOString();
  const cambiate = tutte.filter((n) => ids.includes(n.id)).map((n) => ({ ...n, ...cambi, updated_at: ora, sync: 'da_inviare' }));
  await metti(cambiate);
}

export async function elimina(id) {
  const n = await nota(id);
  if (!n) return;
  if (!n.inviata) await togli([id]); // mai arrivata su Supabase: basta toglierla qui
  else await metti([{ ...n, sync: 'da_eliminare' }]);
}

/** Svuota tutto (all'uscita o se cambia utente). */
export async function svuota() {
  await tx('note', 'readwrite', (s) => { s.clear(); });
  await tx('diario', 'readwrite', (s) => { s.clear(); });
  await tx('meta', 'readwrite', (s) => { s.clear(); });
}

async function leggiMeta(k) {
  const r = await tx('meta', 'readonly', async (s, fine) => fine(await richiesta(s.get(k))));
  return r ? r.v : null;
}
async function scriviMeta(k, v) {
  return tx('meta', 'readwrite', (s) => { s.put({ k, v }); });
}

/** Se sul telefono ci sono note di un altro utente, si cancellano. */
export async function controllaUtente(uid) {
  const prima = await leggiMeta('utente');
  if (prima && prima !== uid) await svuota();
  await scriviMeta('utente', uid);
}

let inCorso = null;

/**
 * Manda le modifiche e scarica le note da Supabase.
 * Restituisce { inviate, eliminate, scaricate } oppure lancia un errore di rete o di permessi.
 */
export function sincronizza() {
  if (!inCorso) inCorso = eseguiSincronizzazione().finally(() => { inCorso = null; });
  return inCorso;
}

async function eseguiSincronizzazione() {
  if (!navigator.onLine) return { offline: true };
  const tutte = await tutteGrezze();

  // 1. invio di nuove e modificate
  const daInviare = tutte.filter((n) => n.sync === 'da_inviare');
  if (daInviare.length) {
    const righe = daInviare.map((n) => Object.fromEntries(CAMPI.map((c) => [c, n[c] ?? null])));
    const { error } = await sb.from('sketch_note').upsert(righe, { onConflict: 'id' });
    if (error) throw error;
    // segna come inviate solo se nel frattempo non sono cambiate di nuovo
    const adesso = await tutteGrezze();
    const inviate = adesso.filter((n) => daInviare.some((d) => d.id === n.id && d.updated_at === n.updated_at));
    await metti(inviate.map((n) => ({ ...n, sync: 'ok', inviata: true })));
  }

  // 2. eliminazioni
  const daEliminare = tutte.filter((n) => n.sync === 'da_eliminare').map((n) => n.id);
  if (daEliminare.length) {
    const { error } = await sb.from('sketch_note').delete().in('id', daEliminare);
    if (error) throw error;
    await togli(daEliminare);
  }

  // 3. scarico: Supabase vince sulle note già allineate, quelle in attesa restano quelle del telefono
  const { data, error } = await sb.from('sketch_note')
    .select('id, metodica, distretto, tipo, testo, stato, created_at, updated_at')
    .order('created_at', { ascending: false })
    .limit(LIMITE_SCARICO);
  if (error) throw error;
  const locali = new Map((await tutteGrezze()).map((n) => [n.id, n]));
  const daMettere = [];
  for (const r of data) {
    const l = locali.get(r.id);
    if (!l || l.sync === 'ok') daMettere.push({ ...r, sync: 'ok', inviata: true });
  }
  await metti(daMettere);
  // note eliminate da un altro dispositivo
  if (data.length < LIMITE_SCARICO) {
    const sulServer = new Set(data.map((r) => r.id));
    const sparite = [...locali.values()].filter((n) => n.sync === 'ok' && !sulServer.has(n.id)).map((n) => n.id);
    if (sparite.length) await togli(sparite);
  }
  await sincronizzaDiario();
  await scriviMeta('ultimaSincronizzazione', new Date().toISOString());
  return { inviate: daInviare.length, eliminate: daEliminare.length, scaricate: data.length };
}

export const ultimaSincronizzazione = () => leggiMeta('ultimaSincronizzazione');

// ─────────────── Journal (diario per giorno) ───────────────
// Stessa logica delle note: id dal telefono, campo «sync», Supabase vince sulle righe allineate.
// Se la tabella sketch_diario non c'è ancora (migrazione 0011 da eseguire), il Journal resta sul telefono.

const CAMPI_DIARIO = ['id', 'giorno', 'tipo', 'testo', 'fatto', 'created_at'];
const tutteDiario = () => tx('diario', 'readonly', async (s, fine) => fine(await richiesta(s.getAll())));
const mettiDiario = (righe) => tx('diario', 'readwrite', (s) => { righe.forEach((r) => s.put(r)); });
const togliDiario = (ids) => tx('diario', 'readwrite', (s) => { ids.forEach((id) => s.delete(id)); });

/** Voci visibili del Journal; con «giorno» solo quelle di quel giorno (YYYY-MM-DD). */
export async function voci(giorno = null) {
  return (await tutteDiario())
    .filter((v) => v.sync !== 'da_eliminare' && (!giorno || v.giorno === giorno))
    .sort((a, b) => String(a.created_at).localeCompare(String(b.created_at)));
}

export async function nuovaVoce({ giorno, tipo, testo }) {
  const ora = new Date().toISOString();
  const v = { id: crypto.randomUUID(), giorno, tipo, testo, fatto: false, created_at: ora, updated_at: ora, sync: 'da_inviare', inviata: false };
  await mettiDiario([v]);
  return v;
}

export async function cambiaVoce(id, cambi) {
  const v = (await tutteDiario()).find((x) => x.id === id);
  if (!v) return null;
  const nuova = { ...v, ...cambi, updated_at: new Date().toISOString(), sync: 'da_inviare' };
  await mettiDiario([nuova]);
  return nuova;
}

export async function togliVoce(id) {
  const v = (await tutteDiario()).find((x) => x.id === id);
  if (!v) return;
  if (!v.inviata) await togliDiario([id]);
  else await mettiDiario([{ ...v, sync: 'da_eliminare' }]);
}

/** Il turno è una voce di tipo «turno», una per giorno: la sostituisce o la toglie. */
export async function impostaTurno(giorno, turno) {
  const esistente = (await voci(giorno)).find((v) => v.tipo === 'turno');
  if (esistente && !turno) return togliVoce(esistente.id);
  if (esistente) return cambiaVoce(esistente.id, { testo: turno });
  if (turno) return nuovaVoce({ giorno, tipo: 'turno', testo: turno });
  return null;
}

export const diarioSoloLocale = () => leggiMeta('diarioSoloLocale');

const tabellaMancante = (e) => e && (e.code === '42P01' || e.code === 'PGRST205' || /sketch_diario/.test(e.message || ''));

async function sincronizzaDiario() {
  try {
    const tutte = await tutteDiario();
    const daInviare = tutte.filter((v) => v.sync === 'da_inviare');
    if (daInviare.length) {
      const righe = daInviare.map((v) => Object.fromEntries(CAMPI_DIARIO.map((c) => [c, v[c] ?? null])));
      const { error } = await sb.from('sketch_diario').upsert(righe, { onConflict: 'id' });
      if (error) throw error;
      const adesso = await tutteDiario();
      await mettiDiario(adesso.filter((v) => daInviare.some((d) => d.id === v.id && d.updated_at === v.updated_at))
        .map((v) => ({ ...v, sync: 'ok', inviata: true })));
    }
    const daEliminare = tutte.filter((v) => v.sync === 'da_eliminare').map((v) => v.id);
    if (daEliminare.length) {
      const { error } = await sb.from('sketch_diario').delete().in('id', daEliminare);
      if (error) throw error;
      await togliDiario(daEliminare);
    }
    const { data, error } = await sb.from('sketch_diario')
      .select('id, giorno, tipo, testo, fatto, created_at, updated_at')
      .order('giorno', { ascending: false })
      .limit(LIMITE_SCARICO * 3);
    if (error) throw error;
    const locali = new Map((await tutteDiario()).map((v) => [v.id, v]));
    await mettiDiario(data.filter((r) => { const l = locali.get(r.id); return !l || l.sync === 'ok'; })
      .map((r) => ({ ...r, sync: 'ok', inviata: true })));
    if (data.length < LIMITE_SCARICO * 3) {
      const sulServer = new Set(data.map((r) => r.id));
      const sparite = [...locali.values()].filter((v) => v.sync === 'ok' && !sulServer.has(v.id)).map((v) => v.id);
      if (sparite.length) await togliDiario(sparite);
    }
    await scriviMeta('diarioSoloLocale', false);
  } catch (e) {
    if (tabellaMancante(e)) { await scriviMeta('diarioSoloLocale', true); return; }
    throw e;
  }
}

/** Quante voci del Journal aspettano di partire (per l'indicatore in alto). */
export async function vociDaInviare() {
  if (await leggiMeta('diarioSoloLocale')) return 0;
  return (await tutteDiario()).filter((v) => v.sync !== 'ok').length;
}
