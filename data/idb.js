// Adattatore IndexedDB: i dati restano nel browser del telefono. Stesso contratto di memoria.js.
// Nome dell'archivio nel browser, neutro dalla versione 0.2.1 (il nome precedente era usato solo nelle prove sul Mac).
export const NOME_DB = 'cartellino';
// Versione 2 (app 0.3.0): aggiunto l'archivio degli appunti. All'aggiornamento i dati esistenti restano.
const VERSIONE_DB = 2;
const CHIAVI = { giorni: 'date', assenze: 'id', impostazioni: 'chiave', appunti: 'id' };

const promessa = (req) => new Promise((ok, ko) => { req.onsuccess = () => ok(req.result); req.onerror = () => ko(req.error); });
const fine = (tx) => new Promise((ok, ko) => { tx.oncomplete = () => ok(); tx.onerror = () => ko(tx.error); tx.onabort = () => ko(tx.error); });

export async function apriIdb(idb = globalThis.indexedDB, nome = NOME_DB) {
  const req = idb.open(nome, VERSIONE_DB);
  req.onupgradeneeded = () => {
    const db = req.result;
    for (const [store, keyPath] of Object.entries(CHIAVI)) {
      if (!db.objectStoreNames.contains(store)) db.createObjectStore(store, { keyPath });
    }
  };
  const db = await promessa(req);
  // Se un'altra scheda aperta con una versione nuova dell'app aggiorna l'archivio, questa lo lascia libero.
  db.onversionchange = () => db.close();
  const tx = (stores, mode = 'readonly') => db.transaction(stores, mode);
  return {
    async get(store, key) { return promessa(tx(store).objectStore(store).get(key)); },
    async getAll(store) { return promessa(tx(store).objectStore(store).getAll()); },
    async put(store, value) { const t = tx(store, 'readwrite'); t.objectStore(store).put(value); return fine(t); },
    async delete(store, key) { const t = tx(store, 'readwrite'); t.objectStore(store).delete(key); return fine(t); },
    /** Ripristino: tutto in un'unica transazione, o tutto o niente. */
    async replaceAll(dati) {
      const stores = Object.keys(CHIAVI);
      const t = tx(stores, 'readwrite');
      for (const s of stores) {
        const os = t.objectStore(s);
        os.clear();
        for (const v of dati[s] || []) os.put(v);
      }
      return fine(t);
    },
    chiudi() { db.close(); },
  };
}
