// Bozze con copia e incolla (fase 1, senza API):
//   1. preparaTesto() → testo da incollare in una chat dell'app Claude
//   2. leggiRisposta() → legge il JSON che Claude risponde (anche dentro un blocco di codice)
//   3. salvaBozza()   → converte nei blocchi di MRInsight e salva in sketch_bozze (modello 'manuale')
// Le istruzioni sono le stesse dell'Edge Function sketch-bozza (fase 2, con l'API).

import { sb } from './sb.js';
import { metodica as trovaMetodica, nomeDistretto, nomeTipo } from './dati.js';

const TIPI_BLOCCO = ['titolo', 'sottotitolo', 'testo', 'puntato', 'nota', 'pitfall', 'tabella', 'check'];

const ISTRUZIONI = `Sei l'assistente di un medico radiologo che usa StructuRad, una raccolta personale di appunti di refertazione divisi per metodica e distretto.
Ricevi una o più note scritte di fretta in reparto e le trasformi in una bozza di pagina di appunti, che il medico rivedrà e pubblicherà.

Come scrivere:
- Italiano, registro tecnico da radiologo, frasi brevi. Stile da appunti di refertazione, non da libro di testo.
- Usa SOLO il contenuto delle note. Puoi riordinarlo, raggrupparlo, dare titoli e completare la terminologia, ma non aggiungere fatti, valori numerici, cut-off, classificazioni o riferimenti bibliografici che nelle note non ci sono.
- Se una nota è ambigua o incompleta, o se un'informazione andrebbe verificata, aggiungi un blocco "nota" che inizia con "Da verificare:" e dice cosa controllare.
- Le insidie diagnostiche vanno in blocchi "pitfall"; i punti da controllare durante la lettura in blocchi "check"; i confronti in un blocco "tabella" (prima riga = intestazioni, al massimo 8 colonne).
- Non scrivere mai dati di pazienti. Se nelle note ce ne fossero, omettili.

Formato della risposta: rispondi SOLO con un oggetto JSON valido, senza testo prima o dopo, con questa forma:
{
  "titolo": "titolo breve, senza il nome del distretto se è ovvio",
  "kind": "appunti" oppure "protocollo" (protocollo se le note parlano soprattutto di tecnica, sequenze o parametri di acquisizione),
  "blocchi": [
    { "type": "titolo", "testo": "…", "righe": [] },
    { "type": "puntato", "testo": "…", "righe": [] },
    { "type": "tabella", "testo": "", "righe": [["Intestazione 1", "Intestazione 2"], ["…", "…"]] }
  ]
}
Tipi di blocco ammessi: "titolo" e "sottotitolo" (dividono la pagina in sezioni), "testo" (paragrafo), "puntato" (voce di elenco), "nota", "pitfall", "check", "tabella".
Nei campi "testo" scrivi testo semplice: niente HTML, niente Markdown.`;

/** Testo completo da incollare nell'app Claude. */
export function preparaTesto(note) {
  const m = trovaMetodica(note[0].metodica);
  const elenco = note.map((n, i) => `Nota ${i + 1}${n.tipo ? ` (tipo: ${nomeTipo(n.tipo).toLowerCase()})` : ''}:\n${n.testo.trim()}`).join('\n\n');
  return `${ISTRUZIONI}

---
Metodica: ${m ? m.nome : note[0].metodica}
Distretto: ${nomeDistretto(note[0].metodica, note[0].distretto)}

${elenco}`;
}

/** Estrae e valida il JSON della risposta di Claude. Lancia un Error con un messaggio in italiano. */
export function leggiRisposta(testo) {
  const t = String(testo || '').trim();
  if (!t) throw new Error('Incolla prima la risposta di Claude.');
  let candidato = t;
  const blocco = t.match(/```(?:json)?\s*([\s\S]*?)```/i);
  if (blocco) candidato = blocco[1];
  const inizio = candidato.indexOf('{');
  const fine = candidato.lastIndexOf('}');
  if (inizio < 0 || fine <= inizio) throw new Error('Nella risposta non trovo la bozza: copia tutta la risposta di Claude.');
  let dati;
  try {
    dati = JSON.parse(candidato.slice(inizio, fine + 1));
  } catch (_) {
    throw new Error('La risposta non è completa o è stata modificata: copiala di nuovo per intero.');
  }
  if (!dati || typeof dati !== 'object' || !Array.isArray(dati.blocchi)) {
    throw new Error('La risposta non ha il formato atteso: chiedi a Claude di rispondere solo con il JSON richiesto.');
  }
  const blocchi = blocchiMRInsight(dati.blocchi);
  if (!blocchi.length) throw new Error('La bozza è vuota.');
  return {
    titolo: pulito(dati.titolo, 160) || 'Bozza senza titolo',
    kind: dati.kind === 'protocollo' ? 'protocollo' : 'appunti',
    content: { v: 1, blocks: blocchi },
  };
}

const escapeHtml = (s) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const pulito = (s, max) => String(s ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const nuovoId = () => crypto.randomUUID().replace(/-/g, '').slice(0, 10);

/** Converte i blocchi di Claude nei blocchi delle pagine di MRInsight (stesso formato dell'editor). */
export function blocchiMRInsight(lista) {
  const out = [];
  for (const b of lista.slice(0, 120)) {
    if (!b || typeof b !== 'object' || !TIPI_BLOCCO.includes(b.type)) continue;
    if (b.type === 'tabella') {
      const righe = (Array.isArray(b.righe) ? b.righe : []).slice(0, 60).filter(Array.isArray);
      if (!righe.length) continue;
      const colonne = Math.min(8, Math.max(1, ...righe.map((r) => r.length)));
      out.push({
        id: nuovoId(), type: 'tabella',
        righe: righe.map((r) => Array.from({ length: colonne }, (_, i) => escapeHtml(pulito(r[i], 500)))),
      });
      continue;
    }
    const testo = pulito(b.testo ?? b.html, 2000);
    if (!testo) continue;
    const blocco = { id: nuovoId(), type: b.type, html: escapeHtml(testo) };
    if (b.type === 'check') blocco.fatto = false;
    out.push(blocco);
  }
  return out;
}

/** Salva la bozza su Supabase (le bozze manuali le può creare l'app, vedi migrazione 0007). */
export async function salvaBozza(note, bozza) {
  const { data, error } = await sb.from('sketch_bozze')
    .insert({
      note_ids: note.map((n) => n.id),
      metodica: note[0].metodica,
      distretto: note[0].distretto,
      kind: bozza.kind,
      titolo: bozza.titolo,
      content: bozza.content,
      modello: 'manuale',
    })
    .select('id')
    .single();
  if (error) throw error;
  return data.id;
}

export async function bozze() {
  const { data, error } = await sb.from('sketch_bozze')
    .select('id, note_ids, metodica, distretto, kind, titolo, modello, stato, created_at')
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return data;
}

export async function bozza(id) {
  const { data, error } = await sb.from('sketch_bozze')
    .select('id, note_ids, metodica, distretto, kind, titolo, content, modello, stato, page_id, created_at')
    .eq('id', id)
    .maybeSingle();
  if (error) throw error;
  return data;
}

export async function scartaBozza(id) {
  const { error } = await sb.from('sketch_bozze').update({ stato: 'scartata' }).eq('id', id);
  if (error) throw error;
}
