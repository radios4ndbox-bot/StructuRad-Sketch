// Nomi di metodiche, distretti e tipi + controllo dei dati dei pazienti.

import { METODICHE, TIPI } from './config.js';

export const metodica = (id) => METODICHE.find((m) => m.id === id) || null;

export function nomeDistretto(idMetodica, idDistretto) {
  const m = metodica(idMetodica);
  const d = m && m.distretti.find(([id]) => id === idDistretto);
  return d ? d[1] : idDistretto;
}

export function nomeTipo(id) {
  const t = TIPI.find(([x]) => x === id);
  return t ? t[1] : '';
}

export const nomeStato = {
  nota: 'Nota',
  in_bozza: 'In bozza',
  pubblicata: 'Pubblicata',
  archiviata: 'Archiviata',
};

// ─────────────── dati dei pazienti ───────────────
// Rete di sicurezza, non garanzia: la regola resta non scriverli.
// Lo stesso controllo c'è nell'Edge Function sketch-bozza.
const SOSPETTI = [
  [/\b\d{1,2}[\/.\-]\d{1,2}[\/.\-](\d{4}|\d{2})\b/, 'una data completa'],
  [/\d{6,}/, 'un numero lungo (numero d\'accesso o identificativo)'],
  [/\b[A-Z]{6}\d{2}[A-Z]\d{2}[A-Z]\d{3}[A-Z]\b/i, 'un codice fiscale'],
  [/\b([Pp]aziente|[Pp]z\.?|[Ss]ig\.?(ra)?|[Ss]ignor[ae]?)\s+[A-ZÀ-Ý][a-zà-ÿ]+/, 'un nome dopo «paziente» o «sig.»'],
];

/** Elenco dei motivi di sospetto (vuoto se il testo sembra pulito). */
export function datiSospetti(testo) {
  return SOSPETTI.filter(([re]) => re.test(testo)).map(([, nome]) => nome);
}
