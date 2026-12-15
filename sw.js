// StructuRad Sketch — service worker.
// Interfaccia: prima la rete (così gli aggiornamenti arrivano subito), poi la copia salvata se manca il campo.
// Font di Google: prima la copia salvata. Supabase: mai in cache (dati e accesso passano sempre dalla rete).

const VERSIONE = 'sketch-0.2.0';
const GUSCIO = [
  './',
  'index.html',
  'manifest.webmanifest',
  'assets/css/sketch.css',
  'assets/js/app.js',
  'assets/js/archivio.js',
  'assets/js/auth.js',
  'assets/js/claude.js',
  'assets/js/config.js',
  'assets/js/dati.js',
  'assets/js/diario.js',
  'assets/js/sb.js',
  'assets/js/ui.js',
  'assets/img/structurad-logo.svg',
  'assets/img/icona-192.png',
  'vendor/supabase-js-2.119.2.umd.js',
];

self.addEventListener('install', (e) => {
  e.waitUntil(caches.open(VERSIONE).then((c) => c.addAll(GUSCIO)).then(() => self.skipWaiting()));
});

self.addEventListener('activate', (e) => {
  e.waitUntil(
    caches.keys()
      .then((nomi) => Promise.all(nomi.filter((n) => n !== VERSIONE).map((n) => caches.delete(n))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);

  if (url.hostname === 'fonts.googleapis.com' || url.hostname === 'fonts.gstatic.com') {
    e.respondWith(caches.open(VERSIONE).then(async (c) => {
      const salvata = await c.match(req);
      if (salvata) return salvata;
      const r = await fetch(req);
      if (r.ok || r.type === 'opaque') await c.put(req, r.clone());
      return r;
    }));
    return;
  }

  if (url.origin !== self.location.origin) return; // Supabase e il resto: solo rete

  e.respondWith(
    fetch(req)
      .then((r) => {
        if (r.ok) {
          const copia = r.clone();
          caches.open(VERSIONE).then((c) => c.put(req, copia));
        }
        return r;
      })
      .catch(async () => (await caches.match(req, { ignoreSearch: true })) || caches.match('index.html')),
  );
});
