// Archivio dei dati: unico punto da cui l'interfaccia legge e scrive.
// Non sa come i dati sono salvati: riceve un adattatore (idb.js nel telefono, memoria.js nei test).
import { VERSIONE } from '../versione.js';
import { SCADENZA_FERIE_PREDEFINITA } from '../core/assenze.js';
import {
  ErroreDati, controllaData, controllaOrario, normalizzaGiorno, normalizzaAssenza, normalizzaStorico, normalizzaSpettanti, normalizzaScadenza,
  normalizzaAppunto, normalizzaTema, TEMI,
} from './validazione.js';
import { appuntiIniziali, ordinaAppunti, prossimoNumero } from '../core/appunti.js';
import { testoPromemoriaSpese, DOMANDE_MISSIONE } from '../core/missione.js';

export { ErroreDati };

/**
 * Formato 3: con gli appunti (SPEC §11). Formato 2: regole a periodi e scadenza ferie.
 * I backup di formato 1 e 2 si ripristinano ancora (senza appunti: restano quelli già presenti).
 */
export const FORMATO_BACKUP = 3;
const FORMATI_LETTI = [1, 2, 3];
// Firma del backup: 'cartellino'; i backup fatti prima del 4/12/2026 hanno 'cartellino-rl' e si ripristinano ancora.
// La vecchia firma resta solo qui, per leggere quei backup.
export const APP_BACKUP = 'cartellino';
const APP_BACKUP_LETTE = [APP_BACKUP, 'cartellino-rl'];

const giornoVuoto = (date) => ({ date, timbrature: [], pausaForzata: false, consolidato: false, nota: '' });
const eVuoto = (g) => g.timbrature.length === 0 && !g.pausaForzata && !g.consolidato && g.nota === '' && !g.missione;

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

    // ---------- Missione (SPEC §13) ----------
    /**
     * Registra (o toglie, con null) la missione di un giorno. Alla registrazione crea il promemoria dell'art. 15
     * e, alla prima missione, le domande per l'ufficio (ognuna una volta sola, riconosciuta dal testo).
     * quando: { data, ora } per gli appunti.
     */
    async salvaMissione(date, missione, quando) {
      const g = await archivio.giorno(date);
      const { missione: _vecchia, ...senza } = g;
      const salvato = await archivio.salvaGiorno(missione === null ? senza : { ...senza, missione });
      if (missione !== null) {
        const tutti = await db.getAll('appunti');
        const presenti = new Set(tutti.map((a) => a.testo));
        const promemoria = { tipo: 'promemoria', testo: testoPromemoriaSpese(date) };
        // Nota spese consegnata: il promemoria sparisce (e torna se si toglie la spunta).
        if (salvato.missione.notaSpese) {
          for (const a of tutti.filter((x) => x.tipo === 'promemoria' && x.testo === promemoria.testo)) await archivio.eliminaAppunto(a.id);
        }
        const nuovi = [
          ...(salvato.missione.notaSpese ? [] : [promemoria]),
          ...DOMANDE_MISSIONE.map((testo) => ({ tipo: 'ufficio', testo })),
        ];
        for (const a of nuovi) if (!presenti.has(a.testo)) await archivio.salvaAppunto(a, quando);
      }
      return salvato;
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

    // ---------- Tema (SPEC §12) ----------
    async tema() { return normalizzaTema(await leggiImpostazione('tema', TEMI[0])); },
    async salvaTema(t) {
      await db.put('impostazioni', { chiave: 'tema', valore: normalizzaTema(t) });
    },

    // ---------- Appunti (SPEC §11) ----------
    /** Tutti gli appunti, in ordine di scrittura (dal più vecchio). */
    async appunti() { return ordinaAppunti(await db.getAll('appunti')); },

    /**
     * Alla prima apertura carica i punti aperti della SPEC §7 come "Da chiedere all'ufficio".
     * Una volta sola: se poi vengono eliminati non tornano. quando: { data, ora }. Restituisce quanti ne ha aggiunti.
     */
    async precaricaAppunti(quando) {
      if (await leggiImpostazione('appuntiPrecaricati', false)) return 0;
      const primo = prossimoNumero(await db.getAll('appunti'));
      const nuovi = appuntiIniziali({ data: quando.data, ora: quando.ora ?? null, versione: VERSIONE })
        .map((a, i) => normalizzaAppunto({ ...a, id: nuovoId(), n: primo + i }));
      for (const a of nuovi) await db.put('appunti', a);
      await db.put('impostazioni', { chiave: 'appuntiPrecaricati', valore: true });
      return nuovi.length;
    },

    /**
     * Nuovo appunto (senza id): data, ora e versione dell'app si salvano in automatico (quando: { data, ora }).
     * Appunto esistente (con id): cambiano solo tipo, testo e stato; data, ora e versione restano quelle della creazione.
     */
    async salvaAppunto(a, quando) {
      let n;
      if (a.id) {
        const prima = await db.get('appunti', a.id);
        if (!prima) throw new ErroreDati('Appunto inesistente');
        n = normalizzaAppunto({ ...prima, tipo: a.tipo ?? prima.tipo, testo: a.testo ?? prima.testo, stato: a.stato ?? prima.stato });
      } else {
        n = normalizzaAppunto({ tipo: a.tipo, testo: a.testo, stato: a.stato ?? 'aperto', id: nuovoId(), n: prossimoNumero(await db.getAll('appunti')),
          data: quando?.data, ora: quando?.ora ?? null, versione: VERSIONE });
      }
      await db.put('appunti', n);
      return n;
    },

    async eliminaAppunto(id) { await db.delete('appunti', id); },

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
        impostazioni: {
          regole: await archivio.regole(), spettanti: await archivio.spettanti(), scadenzaFerie: await archivio.scadenzaFerie(),
          appuntiPrecaricati: await leggiImpostazione('appuntiPrecaricati', false),
          tema: await archivio.tema(),
        },
        appunti: await archivio.appunti(),
      };
    },

    /**
     * Ripristina un backup (oggetto o testo JSON). SOSTITUISCE tutti i dati attuali.
     * Prima controlla tutto: se qualcosa non va, non cambia niente e segnala l'errore.
     * Un backup senza appunti (formato 1 o 2, import da Excel) lascia gli appunti già presenti.
     */
    async ripristina(backup) {
      const dati = verificaBackup(backup);
      if (dati.appunti === null) {
        dati.appunti = await db.getAll('appunti');
        dati.impostazioni.push({ chiave: 'appuntiPrecaricati', valore: await leggiImpostazione('appuntiPrecaricati', false) });
      }
      // Backup senza tema (versioni vecchie, import da Excel): resta quello attuale.
      if (!dati.impostazioni.some((i) => i.chiave === 'tema')) dati.impostazioni.push({ chiave: 'tema', valore: await archivio.tema() });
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
    appunti: dati.appunti === null ? null : dati.appunti.length,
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
  if (imp.tema !== undefined) impostazioni.push({ chiave: 'tema', valore: normalizzaTema(imp.tema) });
  // Appunti: solo dal formato 3. null = il backup non li contiene (restano quelli già presenti).
  let appunti = null;
  if (b.formato >= 3) {
    if (!Array.isArray(b.appunti)) throw new ErroreDati('Backup incompleto (appunti mancanti)');
    appunti = b.appunti.map(normalizzaAppunto);
    const idAppunti = new Set();
    for (const a of appunti) {
      if (idAppunti.has(a.id)) throw new ErroreDati(`Appunto ripetuto nel backup: ${a.id}`);
      idAppunti.add(a.id);
    }
    impostazioni.push({ chiave: 'appuntiPrecaricati', valore: imp.appuntiPrecaricati === true });
  }
  return { giorni, assenze, impostazioni, appunti };
}
