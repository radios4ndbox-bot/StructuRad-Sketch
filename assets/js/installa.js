// Pagina di installazione di Sketch: mostra il pulsante del browser (Android, Chrome, Edge)
// oppure i passi per iPhone; se l'app è già installata porta dritti all'app.
(function () {
  'use strict';
  const $ = (id) => document.getElementById(id);
  const ua = navigator.userAgent || '';
  const iphone = /iPhone|iPad|iPod/.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const android = /Android/.test(ua);
  const installata = window.matchMedia('(display-mode: standalone)').matches || window.navigator.standalone === true;
  let richiesta = null;

  function mostra(quale) {
    ['giaInstallata', 'pulsanteInstalla', 'passiIphone', 'passiAndroid', 'passiPc'].forEach((id) => { $(id).hidden = !quale.includes(id); });
  }

  if (installata) { mostra(['giaInstallata']); return; }
  mostra([iphone ? 'passiIphone' : android ? 'passiAndroid' : 'passiPc']);

  // Chrome ed Edge: il browser offre l'installazione con un clic
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault();
    richiesta = e;
    mostra(['pulsanteInstalla']);
  });
  $('btnInstalla').addEventListener('click', async () => {
    if (!richiesta) return;
    richiesta.prompt();
    const { outcome } = await richiesta.userChoice;
    richiesta = null;
    if (outcome !== 'accepted') mostra([android ? 'passiAndroid' : 'passiPc']);
  });
  window.addEventListener('appinstalled', () => mostra(['giaInstallata']));

  if ('serviceWorker' in navigator && (location.protocol === 'https:' || location.hostname === 'localhost')) {
    navigator.serviceWorker.register('../sw.js').catch(() => { /* l'installazione funziona anche senza */ });
  }
})();
