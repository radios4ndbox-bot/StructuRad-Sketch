// Accesso: email + password (lo stesso account di MRInsight). Il codice TOTP serve solo se il
// database non ha ancora la migrazione 0008 (prima il secondo fattore era sempre obbligatorio).

import { sb, STORAGE_KEY, FLAG_TELEFONO } from './sb.js';

export async function sessioneCorrente() {
  const { data, error } = await sb.auth.getSession();
  if (error) throw error;
  return data.session;
}

export async function livello() {
  const { data, error } = await sb.auth.mfa.getAuthenticatorAssuranceLevel();
  if (error) throw error;
  return data; // { currentLevel, nextLevel }
}

export async function accedi(email, password) {
  const { data, error } = await sb.auth.signInWithPassword({ email, password });
  if (error) throw error;
  return data.session;
}

/** Primo fattore TOTP attivo dell'utente, oppure null. */
export async function fattoreTotp() {
  const { data, error } = await sb.auth.mfa.listFactors();
  if (error) throw error;
  return (data.all || []).find((f) => f.factor_type === 'totp' && f.status === 'verified') || null;
}

/** Codice a 6 cifre → sessione aal2. */
export async function verificaCodice(factorId, code) {
  const { error } = await sb.auth.mfa.challengeAndVerify({ factorId, code });
  if (error) throw error;
}

/** La sessione è abilitata a leggere e scrivere? (stessa regola delle policy: password o PC approvato, chiave non revocata) */
export async function accessoForte() {
  const { data, error } = await sb.rpc('accesso_forte');
  if (error) return false;
  return data === true;
}

export async function esci() {
  try {
    await sb.auth.signOut({ scope: 'local' });
  } finally {
    sessionStorage.clear();
    try { localStorage.removeItem(STORAGE_KEY); localStorage.removeItem(FLAG_TELEFONO); } catch (_) { /* niente */ }
  }
}
