// Controlli sui dati prima di salvarli o ripristinarli. Messaggi in italiano, pensati per l'utente.
import { DEFAULT_RULES } from '../engine.js';
import { TIPOLOGIE, STATI, unitaDi, FERIE_PRECEDENTE, leggiScadenza } from '../core/assenze.js';
import { storicoDa } from '../core/regole.js';
import { TIPI_APPUNTO, STATI_APPUNTO } from '../core/appunti.js';

export class ErroreDati extends Error {}

const DATA = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const intero = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;

export function controllaData(d) {
  if (typeof d !== 'string' || !DATA.test(d)) throw new ErroreDati(`Data non valida: ${d}`);
  const [y, m, g] = d.split('-').map(Number);
  const giorniMese = [31, (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
  if (g > giorniMese[m - 1]) throw new ErroreDati(`Data inesistente: ${d}`);
  return d;
}

/** Scelte del tema (SPEC §12). La prima è quella predefinita. */
export const TEMI = ['auto', 'nero', 'chiaro'];
export function normalizzaTema(t) {
  if (!TEMI.includes(t)) throw new ErroreDati(`Tema sconosciuto: ${t}`);
  return t;
}

export function controllaOrario(m) {
  if (!intero(m, 0, 1439)) throw new ErroreDati(`Orario non valido: ${m}`);
  return m;
}

/** Giorno salvato: { date, timbrature:[minuti in ordine], pausaForzata, consolidato, nota }. */
export function normalizzaGiorno(g) {
  if (!g || typeof g !== 'object') throw new ErroreDati('Giorno mancante');
  const timbrature = (g.timbrature ?? []).map(controllaOrario).sort((a, b) => a - b);
  if (timbrature.length > 8) throw new ErroreDati(`${g.date}: troppe timbrature (${timbrature.length})`);
  const out = {
    date: controllaData(g.date),
    timbrature,
    pausaForzata: g.pausaForzata === true,
    consolidato: g.consolidato === true,
    nota: typeof g.nota === 'string' ? g.nota : '',
  };
  // La chiave c'è solo se il giorno ha una missione (i giorni di prima restano identici).
  if (g.missione) out.missione = normalizzaMissione(g.missione);
  return out;
}

/** Missione del giorno (SPEC §13): { inizio, fine, viaggio (minuti), sedeRL }. Stesso giorno, fine dopo inizio. */
export function normalizzaMissione(m) {
  if (!m || typeof m !== 'object') throw new ErroreDati('Missione mancante');
  const { inizio, fine } = m;
  const viaggio = m.viaggio ?? 0;
  if (!intero(inizio, 0, 1439)) throw new ErroreDati(`Missione: ora di inizio non valida (${inizio})`);
  if (!intero(fine, 0, 1439)) throw new ErroreDati(`Missione: ora di fine non valida (${fine})`);
  if (fine <= inizio) throw new ErroreDati('Missione: la fine deve essere dopo l\'inizio (stesso giorno)');
  if (!intero(viaggio, 0, fine - inizio)) throw new ErroreDati('Missione: le ore di viaggio non possono superare la durata della missione');
  // notaSpese (nota spese consegnata) c'è solo se attiva: le missioni di prima restano identiche.
  return { inizio, fine, viaggio, sedeRL: m.sedeRL === true, ...(m.notaSpese === true ? { notaSpese: true } : {}) };
}

/** Assenza: { id, date, tipo, ore (minuti) | giorni, intera, nota, stato }. */
export function normalizzaAssenza(a) {
  if (!a || typeof a !== 'object') throw new ErroreDati('Assenza mancante');
  const unita = unitaDi(a.tipo);
  if (!unita) throw new ErroreDati(`Tipologia sconosciuta: ${a.tipo}`);
  const date = controllaData(a.date);
  let ore = null, giorni = null;
  if (unita === 'ore') {
    if (!intero(a.ore, 1, 24 * 60)) throw new ErroreDati(`${date} ${a.tipo}: indicare le ore (h:mm)`);
    ore = a.ore;
  } else {
    if (!(a.giorni === 1 || a.giorni === 0.5)) throw new ErroreDati(`${date} ${a.tipo}: indicare 1 oppure 0,5 giorni`);
    giorni = a.giorni;
  }
  const stato = a.stato ?? 'da inserire';
  if (!STATI.includes(stato)) throw new ErroreDati(`Stato non valido: ${stato}`);
  if (typeof a.id !== 'string' || !a.id) throw new ErroreDati('Assenza senza identificativo');
  return { id: a.id, date, tipo: a.tipo, ore, giorni, intera: a.intera === true, nota: typeof a.nota === 'string' ? a.nota : '', stato };
}

/** Appunto (SPEC §11): { id, n (numero progressivo), tipo, testo, data, ora (minuti o null), versione, stato }. */
export function normalizzaAppunto(a) {
  if (!a || typeof a !== 'object') throw new ErroreDati('Appunto mancante');
  if (!TIPI_APPUNTO.some((t) => t.tipo === a.tipo)) throw new ErroreDati(`Tipo di appunto sconosciuto: ${a.tipo}`);
  const testo = typeof a.testo === 'string' ? a.testo.trim() : '';
  if (!testo) throw new ErroreDati("Scrivi il testo dell'appunto");
  if (testo.length > 5000) throw new ErroreDati('Appunto troppo lungo (massimo 5000 caratteri)');
  const stato = a.stato ?? 'aperto';
  if (!STATI_APPUNTO.includes(stato)) throw new ErroreDati(`Stato dell'appunto non valido: ${stato}`);
  if (typeof a.id !== 'string' || !a.id) throw new ErroreDati('Appunto senza identificativo');
  if (typeof a.versione !== 'string' || !a.versione) throw new ErroreDati("Appunto senza versione dell'app");
  const ora = a.ora ?? null;
  if (ora !== null) controllaOrario(ora);
  const n = a.n ?? 0;
  if (!intero(n, 0, 1e9)) throw new ErroreDati(`Numero dell'appunto non valido: ${n}`);
  return { id: a.id, n, tipo: a.tipo, testo, data: controllaData(a.data), ora, versione: a.versione, stato };
}

/** Regole: solo i parametri conosciuti, minuti interi (o sì/no per il permesso breve). */
export function normalizzaRegole(r = {}) {
  const out = { ...DEFAULT_RULES };
  for (const [k, v] of Object.entries(r)) {
    if (!(k in DEFAULT_RULES)) continue;
    if (typeof DEFAULT_RULES[k] === 'boolean') {
      if (typeof v !== 'boolean') throw new ErroreDati(`Parametro ${k}: atteso sì/no`);
    } else if (!intero(v, 0, 1439)) throw new ErroreDati(`Parametro ${k}: valore non valido (${v})`);
    out[k] = v;
  }
  return out;
}

/** Spettanti: { anno: { tipo: valore } } (minuti per le voci [h], giorni per le voci [gg]). */
export function normalizzaSpettanti(s = {}) {
  const out = {};
  for (const [anno, voci] of Object.entries(s)) {
    if (!/^\d{4}$/.test(anno)) throw new ErroreDati(`Anno non valido: ${anno}`);
    out[anno] = {};
    for (const [tipo, v] of Object.entries(voci || {})) {
      if (tipo !== FERIE_PRECEDENTE && !TIPOLOGIE.some((t) => t.tipo === tipo)) throw new ErroreDati(`Tipologia sconosciuta: ${tipo}`);
      if (typeof v !== 'number' || !(v >= 0) || !Number.isFinite(v)) throw new ErroreDati(`Spettante non valido per ${tipo}`);
      out[anno][tipo] = v;
    }
  }
  return out;
}

/** Storico delle regole: { periodi: [{ dal, valori }] } in ordine di data. Accetta anche il vecchio oggetto unico. */
export function normalizzaStorico(x) {
  const st = storicoDa(x && typeof x === 'object' && Object.keys(x).length ? x : undefined);
  if (!Array.isArray(st.periodi) || st.periodi.length === 0) throw new ErroreDati('Le regole devono avere almeno un periodo');
  const periodi = st.periodi.map((p) => ({ dal: controllaData(p?.dal), valori: normalizzaRegole(p?.valori) }))
    .sort((a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0));
  for (let i = 1; i < periodi.length; i++) {
    if (periodi[i].dal === periodi[i - 1].dal) throw new ErroreDati(`Due periodi di regole iniziano il ${periodi[i].dal}`);
  }
  return { periodi };
}

/** Scadenza delle ferie dell'anno precedente: 'MM-DD'. */
export function normalizzaScadenza(v) {
  const ok = typeof v === 'string' && /^\d{2}-\d{2}$/.test(v) && leggiScadenza(`${v.slice(3)}/${v.slice(0, 2)}`) === v;
  if (!ok) throw new ErroreDati(`Scadenza delle ferie non valida: ${v}`);
  return v;
}
