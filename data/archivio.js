// Archivio dei dati: unico punto da cui l'interfaccia legge e scrive.
// Non sa come i dati sono salvati: riceve un adattatore (idb.js nel telefono, memoria.js nei test).
import { VERSIONE } from '../versione.js';
import { SCADENZA_FERIE_PREDEFINITA } from '../core/assenze.js';
import {
  ErroreDati, controllaData, controllaOrario, normalizzaGiorno, normalizzaAssenza, normalizzaStorico, normalizzaSpettanti, normalizzaScadenza,
} from './validazione.js';

export { ErroreDati };

/** Formato 2: regole a periodi e scadenza ferie. I backup di formato 1 si ripristinano ancora. */
export const FORMATO_BACKUP = 2;
const FORMATI_LETTI = [1, 2];
// Firma del backup: 'cartellino'; i backup fatti prima del 4/12/2026 hanno 'cartellino-rl' e si ripristinano ancora.
// (Il nome interno dell'archivio IndexedDB non cambia, per non perdere i dati già salvati.)
export const APP_BACKUP = 'cartellino';
const APP_BACKUP_LETTE = [APP_BACKUP, 'cartellino-rl'];

const giornoVuoto = (date) => ({ date, timbrature: [], pausaForzata: false, consolidato: false, nota: '' });
const eVuoto = (g) => g.timbrature.length === 0 && !g.pausaForzata && !g.consolidato && g.nota === '';

function nuovoId() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return `a-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`;
}

export function creaArchivio(db) {
  async function leggiImpostazione(chiave, predefinito) {
    const r = await db.get('impostazioni', chiave);
    return r ? r.valore : predefinito;
  }

  const archivio = {
    // ---------- Giorni ----------
    async giorno(date) {
      controllaData(date);
      return (await db.get('giorni', date)) ?? giornoVuoto(date);
    },

    /** Salva un giorno (le timbrature vengono ordinate). Un giorno vuoto viene eliminato. */
    async salvaGiorno(g) {
      const n = normalizzaGiorno(g);
      if (eVuoto(n)) await db.delete('giorni', n.date);
      else await db.put('giorni', n);
      return n;
    },

    /** Giorni salvati di un mese ('YYYY-MM'), in ordine di data. */
    async giorniMese(mese) {
      if (!/^\d{4}-\d{2}$/.test(mese)) throw new ErroreDati(`Mese non valido: ${mese}`);
      return (await db.getAll('giorni')).filter((g) => g.date.startsWith(`${mese}-`)).sort((a, b) => (a.date < b.date ? -1 : 1));
    },

    async aggiungiTimbratura(date, minuti) {
      const g = await archivio.giorno(date);
      return archivio.salvaGiorno({ ...g, timbrature: [...g.timbrature, controllaOrario(minuti)] });
    },

    /** Corregge la timbratura in posizione i (nell'ordine di tempo). */
    async modificaTimbratura(date, i, minuti) {
      const g = await archivio.giorno(date);
      if (!(i >= 0 && i < g.timbrature.length)) throw new ErroreDati(`Timbratura ${i + 1} inesistente`);
      const t = [...g.timbrature]; t[i] = controllaOrario(minuti);
      return archivio.salvaGiorno({ ...g, timbrature: t });
    },

    async eliminaTimbratura(date, i) {
      const g = await archivio.giorno(date);
      if (!(i >= 0 && i < g.timbrature.length)) throw new ErroreDati(`Timbratura ${i + 1} inesistente`);
      return archivio.salvaGiorno({ ...g, timbrature: g.timbrature.filter((_, k) => k !== i) });
    },

    // ---------- Assenze ----------
    async assenze() {
      return (await db.getAll('assenze')).sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0));
    },

    /** Inserisce (senza id) o aggiorna (con id) un'assenza. */
    async salvaAssenza(a) {
      const n = normalizzaAssenza({ ...a, id: a.id || nuovoId() });
      await db.put('assenze', n);
      return n;
    },

    async eliminaAssenza(id) { await db.delete('assenze', id); },

    // ---------- Impostazioni ----------
    /** Storico delle regole { periodi: [{ dal, valori }] }; le regole salvate col vecchio formato valgono dal 1/10/2026. */
    async regole() { return normalizzaStorico(await leggiImpostazione('regole', undefined)); },
    async salvaRegole(r) {
      const n = normalizzaStorico(r);
      await db.put('impostazioni', { chiave: 'regole', valore: n });
      return n;
    },
    async spettanti() { return normalizzaSpettanti(await leggiImpostazione('spettanti', {})); },
    async salvaSpettanti(anno, voci) {
      const tutti = await archivio.spettanti();
      const n = normalizzaSpettanti({ ...tutti, [String(anno)]: voci });
      await db.put('impostazioni', { chiave: 'spettanti', valore: n });
      return n;
    },

    async scadenzaFerie() { return normalizzaScadenza(await leggiImpostazione('scadenzaFerie', SCADENZA_FERIE_PREDEFINITA)); },
    async salvaScadenzaFerie(v) {
      await db.put('impostazioni', { chiave: 'scadenzaFerie', valore: normalizzaScadenza(v) });
    },

    // ---------- Backup ----------
    async ultimoBackup() { return leggiImpostazione('ultimoBackup', null); },
    async segnaBackup(istante) {
      if (typeof istante !== 'string' || !istante) throw new ErroreDati('Istante del backup non valido');
      await db.put('impostazioni', { chiave: 'ultimoBackup', valore: istante });
    },

    /** Backup completo, pronto per JSON.stringify. adesso: stringa ISO del momento del backup. */
    async backup(adesso) {
      return {
        app: APP_BACKUP,
        formato: FORMATO_BACKUP,
        versioneApp: VERSIONE,
        creato: adesso,
        giorni: (await db.getAll('giorni')).sort((a, b) => (a.date < b.date ? -1 : 1)),
        assenze: await archivio.assenze(),
        impostazioni: { regole: await archivio.regole(), spettanti: await archivio.spettanti(), scadenzaFerie: await archivio.scadenzaFerie() },
      };
    },

    /**
     * Ripristina un backup (oggetto o testo JSON). SOSTITUISCE tutti i dati attuali.
     * Prima controlla tutto: se qualcosa non va, non cambia niente e segnala l'errore.
     */
    async ripristina(backup) {
      const dati = verificaBackup(backup);
      await db.replaceAll(dati);
      return { giorni: dati.giorni.length, assenze: dati.assenze.length };
    },
  };
  return archivio;
}

/** Riassunto di un backup da mostrare prima del ripristino. Lancia ErroreDati se non è valido. */
export function anteprimaBackup(backup) {
  const b = typeof backup === 'string' ? (() => { try { return JSON.parse(backup); } catch { return null; } })() : backup;
  const dati = verificaBackup(backup);
  const date = [...dati.giorni.map((g) => g.date), ...dati.assenze.map((a) => a.date)].sort();
  return {
    giorni: dati.giorni.length, assenze: dati.assenze.length,
    dal: date[0] ?? null, al: date.at(-1) ?? null,
    creato: b?.creato ?? null, versioneApp: b?.versioneApp ?? null,
  };
}

/** Controlla un backup e lo converte nel formato dell'archivio. Lancia ErroreDati se non è valido. */
export function verificaBackup(backup) {
  let b = backup;
  if (typeof b === 'string') {
    try { b = JSON.parse(b); } catch { throw new ErroreDati('Il file non è un backup valido (JSON illeggibile)'); }
  }
  if (!b || !APP_BACKUP_LETTE.includes(b.app)) throw new ErroreDati('Il file non è un backup di Cartellino');
  if (!FORMATI_LETTI.includes(b.formato)) throw new ErroreDati(`Formato di backup non supportato (${b.formato})`);
  if (!Array.isArray(b.giorni) || !Array.isArray(b.assenze)) throw new ErroreDati('Backup incompleto');

  const giorni = b.giorni.map(normalizzaGiorno).filter((g) => !eVuoto(g));
  const date = new Set();
  for (const g of giorni) {
    if (date.has(g.date)) throw new ErroreDati(`Giorno ripetuto nel backup: ${g.date}`);
    date.add(g.date);
  }
  const assenze = b.assenze.map(normalizzaAssenza);
  const ids = new Set();
  for (const a of assenze) {
    if (ids.has(a.id)) throw new ErroreDati(`Assenza ripetuta nel backup: ${a.id}`);
    ids.add(a.id);
  }
  const imp = b.impostazioni ?? {};
  const impostazioni = [
    { chiave: 'regole', valore: normalizzaStorico(imp.regole) },
    { chiave: 'spettanti', valore: normalizzaSpettanti(imp.spettanti) },
    { chiave: 'scadenzaFerie', valore: normalizzaScadenza(imp.scadenzaFerie ?? SCADENZA_FERIE_PREDEFINITA) },
  ];
  return { giorni, assenze, impostazioni };
}
