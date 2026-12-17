// Service worker: tiene una copia dell'app sul telefono, così si apre anche senza rete.
// Solo i file dell'app: i dati restano in IndexedDB e non passano mai di qui.
// - Pubblicata (HTTPS): prima la copia sul telefono, poi la rete. Una versione nuova (VERSIONE diversa)
//   si scarica da sola e diventa attiva quando si tocca "Aggiorna".
// - In locale (npm run dev): prima la rete, la copia solo se il server è spento (per provare l'offline).
// VERSIONE deve coincidere con src/versione.js e FILE con i file di src/ (verificato dai test).
const VERSIONE = '0.6.1';
const CACHE = `cartellino-${VERSIONE}`;
const FILE = [
  './',
  'index.html',
  'manifest.webmanifest',
  'versione.js',
  'tema-avvio.js',
  'engine.js',
  'icone/icona-192.png',
  'icone/icona-512.png',
  'icone/icona-apple-180.png',
  'icone/icona-maskable-512.png',
  'core/appunti.js',
  'core/assenze.js',
  'core/esporta.js',
  'core/excel-date.js',
  'core/festivita.js',
  'core/giornata.js',
  'core/importa.js',
  'core/mese.js',
  'core/missione.js',
  'core/orario.js',
  'core/parametri.js',
  'core/regole.js',
  'data/archivio.js',
  'data/idb.js',
  'data/memoria.js',
  'data/validazione.js',
  'ui/aggiornamento.js',
  'ui/app.js',
  'ui/appunti.js',
  'ui/assenze.js',
  'ui/componenti.js',
  'ui/file.js',
  'ui/fogli-assenze.js',
  'ui/fogli-missione.js',
  'ui/giorno.js',
  'ui/icone.js',
  'ui/impostazioni.js',
  'ui/mese.js',
  'ui/oggi.js',
  'ui/orologio.js',
  'ui/stile.css',
  'ui/timbrature.js',
  'vendor/LICENSE-htm.txt',
  'vendor/LICENSE-sheetjs.txt',
  'vendor/preact-htm.js',
  'vendor/xlsx-0.20.3.mjs',
];
const IN_LOCALE = ['localhost', '127.0.0.1'].includes(self.location.hostname);

self.addEventListener('install', (e) => {
  // cache: 'reload' evita di copiare file vecchi dalla cache del browser.
  e.waitUntil(caches.open(CACHE).then((c) => c.addAll(FILE.map((f) => new Request(f, { cache: 'reload' })))));
  if (IN_LOCALE) self.skipWaiting();
});

self.addEventListener('activate', (e) => {
  e.waitUntil((async () => {
    for (const nome of await caches.keys()) if (nome.startsWith('cartellino-') && nome !== CACHE) await caches.delete(nome);
    await self.clients.claim();
  })());
});

// Dall'app, tasto "Aggiorna": la versione nuova prende il posto di quella in uso.
self.addEventListener('message', (e) => { if (e.data === 'aggiorna') self.skipWaiting(); });

self.addEventListener('fetch', (e) => {
  const req = e.request;
  if (req.method !== 'GET' || new URL(req.url).origin !== self.location.origin) return;
  e.respondWith(IN_LOCALE ? primaRete(req) : primaCopia(req));
});

async function dallaCopia(req) {
  const cache = await caches.open(CACHE);
  if (req.mode === 'navigate') return (await cache.match(req, { ignoreSearch: true })) ?? cache.match('index.html');
  return cache.match(req);
}

async function primaCopia(req) {
  return (await dallaCopia(req)) ?? fetch(req);
}

async function primaRete(req) {
  try {
    return await fetch(req);
  } catch {
    return (await dallaCopia(req)) ?? Response.error();
  }
}
