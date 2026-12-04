// Adattatore in memoria: stesso contratto di idb.js. Usato nei test (e come riserva).
const CHIAVI = { giorni: 'date', assenze: 'id', impostazioni: 'chiave', appunti: 'id' };

export function creaMemoria() {
  const db = Object.fromEntries(Object.keys(CHIAVI).map((s) => [s, new Map()]));
  const copia = (v) => structuredClone(v);
  return {
    async get(store, key) { return db[store].has(key) ? copia(db[store].get(key)) : undefined; },
    async getAll(store) { return [...db[store].values()].map(copia); },
    async put(store, value) { db[store].set(value[CHIAVI[store]], copia(value)); },
    async delete(store, key) { db[store].delete(key); },
    /** Sostituisce tutto il contenuto in un colpo solo (ripristino backup). */
    async replaceAll(dati) {
      for (const store of Object.keys(CHIAVI)) {
        db[store] = new Map((dati[store] || []).map((v) => [v[CHIAVI[store]], copia(v)]));
      }
    },
  };
}
