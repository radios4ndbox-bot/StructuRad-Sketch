// Client Supabase unico (stesso progetto e stesso account di MRInsight).
// Telefono personale: sessione in localStorage, resta collegato (come il telefono chiave di MRInsight).
// Altri dispositivi: sessione in sessionStorage, sparisce chiudendo la scheda, e uscita dopo 1 ora di inattività.

import { SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY } from './config.js';

export const STORAGE_KEY = 'sketch-auth';
export const FLAG_TELEFONO = 'sketch.telefono';

export function suTelefono() {
  try { return localStorage.getItem(FLAG_TELEFONO) === '1'; } catch (_) { return false; }
}

/** Sceglie dove tenere la sessione. Va chiamata PRIMA dell'accesso. */
export function impostaTelefono(si) {
  try {
    if (si) localStorage.setItem(FLAG_TELEFONO, '1');
    else localStorage.removeItem(FLAG_TELEFONO);
  } catch (_) { /* niente */ }
}

// archivio che segue la scelta del momento, così non serve ricaricare la pagina
const archivio = {
  getItem: (k) => (suTelefono() ? localStorage : sessionStorage).getItem(k),
  setItem: (k, v) => (suTelefono() ? localStorage : sessionStorage).setItem(k, v),
  removeItem: (k) => { try { localStorage.removeItem(k); } catch (_) { /* niente */ } sessionStorage.removeItem(k); },
};

export const sb = window.supabase.createClient(SUPABASE_URL, SUPABASE_PUBLISHABLE_KEY, {
  auth: {
    storage: archivio,
    storageKey: STORAGE_KEY,
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
    flowType: 'pkce',
  },
});

/** Messaggi di errore in italiano per i casi più comuni. */
export function messaggioErrore(err) {
  if (!err) return '';
  const m = String(err.message || err).toLowerCase();
  const codice = err.code || '';
  if (codice === 'invalid_credentials' || m.includes('invalid login credentials')) return 'Email o password non corretti.';
  if (codice === 'mfa_verification_failed' || m.includes('invalid totp') || m.includes('invalid mfa')) return 'Codice non valido o scaduto. Controlla che l\'ora del telefono sia automatica.';
  if (codice === 'mfa_challenge_expired' || (m.includes('challenge') && m.includes('expired'))) return 'Richiesta scaduta: inserisci un nuovo codice.';
  if (err.status === 429 || codice === 'over_request_rate_limit' || m.includes('rate limit')) return 'Troppi tentativi: attendi qualche minuto.';
  if (codice === '42501' || codice === 'insufficient_aal' || m.includes('aal2') || m.includes('row-level security')) return 'Serve l\'accesso con il secondo fattore.';
  if (m.includes('failed to fetch') || m.includes('network') || m.includes('load failed')) return 'Rete non disponibile: riprova quando torna il campo.';
  return err.message || String(err);
}
