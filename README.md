# StructuRad Sketch

App per il telefono, parte di StructuRad: appunti di reparto divisi per **metodica → distretto**, da trasformare in bozze per le sezioni del sito (per la RM: MRInsight su `rm.structurad.it`).

- Indirizzo previsto: `https://sketch.structurad.it` (installabile sulla schermata Home, funziona anche senza rete).
- Pagina di installazione: `https://sketch.structurad.it/installa/`, collegata dal portale («Scarica l'app»). Su Android, Chrome ed Edge mostra il pulsante del browser; su iPhone i passi con Safari; se l'app è già installata porta dritti all'app.
- Sito statico (HTML, CSS, moduli JS, nessuna build), pubblicato con GitHub Pages.
- Stesso progetto Supabase e stesso account di MRInsight: si entra con email e password (il codice dell'app authenticator serve solo per le impostazioni avanzate di MRInsight).
- **Niente dati dei pazienti.** L'app avvisa se il testo sembra contenere date complete, numeri d'accesso, codici fiscali o nomi.

## Come si usa

1. **+** → metodica, distretto, tipo facoltativo, testo (anche dettato con il microfono della tastiera) → **Salva**.
   La nota resta sul telefono e parte da sola quando c'è rete.
2. **Crea bozza** nell'elenco → scegli una o più note dello stesso distretto → **Prepara per Claude**.
3. **Copia** → **Apri Claude** → incolla in una chat nuova → copia tutta la risposta.
4. Torna in Sketch → **Incolla** → **Leggi la bozza** → **Salva la bozza**.
5. La bozza si rivede e si pubblica dal PC, nella sezione «Da Sketch» dell'app della metodica (per la RM: MRInsight, `rm.structurad.it/#/sketch`).

Le bozze con copia e incolla usano l'abbonamento a Claude e non costano nulla in più.
In futuro si potranno attivare le bozze automatiche con l'API (Edge Function `sketch-bozza` nel repository MRInsight), a pagamento sulla Console di Anthropic.

## Struttura

```
index.html               guscio dell'app, CSP rigorosa (nessuno script inline)
installa/index.html      pagina di installazione (assets/js/installa.js, assets/css/installa.css)
manifest.webmanifest     installazione sulla schermata Home
sw.js                    funzionamento offline (interfaccia in cache, dati sempre dalla rete)
assets/css/sketch.css
assets/js/
  config.js              URL Supabase e chiave PUBLISHABLE, metodiche e distretti
  sb.js                  client Supabase (telefono: sessione persistente; altrove: si esce chiudendo la scheda)
  auth.js                accesso con password + TOTP
  archivio.js            note sul telefono (IndexedDB) e sincronizzazione con Supabase
  claude.js              testo per Claude, lettura della risposta, conversione nei blocchi di MRInsight
  dati.js                nomi, controllo dei dati dei pazienti
  ui.js, app.js          interfaccia
vendor/                  supabase-js (UMD)
```

## Database

Tabelle `sketch_note` e `sketch_bozze`, create dalle migrazioni `0006_sketch.sql` e `0007_sketch_bozze_manuali.sql` del repository MRInsight. Stesse protezioni delle altre tabelle: solo le proprie righe e solo con il secondo fattore.

## Nuova versione

A ogni pubblicazione aumentare `APP.versione` in `assets/js/config.js` e `VERSIONE` in `sw.js`: il service worker scarica la nuova interfaccia e cancella la vecchia cache.

## Prova in locale

```
python -m http.server 5520
```
poi `http://localhost:5520`. L'accesso funziona anche in locale (stesso progetto Supabase).

Il logo StructuRad appartiene all'autore. Font: IBM Plex e Kalam (SIL Open Font License), da Google Fonts.
