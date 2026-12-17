// Missione (SPEC §13): giustificativo secondo il regolamento trasferte (gli articoli citati sono quelli della SPEC).
// Il motore non cambia: la missione si somma al risultato del giorno.
// Orari e durate in minuti interi; niente Date (le date si calcolano con excel-date.js).
import { computeDay } from '../engine.js';
import { giorniDaCivile, civileDaGiorni } from './excel-date.js';

const has = (v) => typeof v === 'number' && Number.isFinite(v);
const due = (n) => String(n).padStart(2, '0');

/** Art. 6 c. 1: sotto le 8 ore ticket; da 8 a 12 ore (comprese) rimborso pasto; oltre 12 ore pasti + pernottamento. */
export const SOGLIA_TICKET = 480;
export const SOGLIA_PASTI = 720;
/** Avviso in evidenza da 8 ore in su (fino a 12); sotto le 8 ore il ticket resta come in un giorno normale. */
export const AVVISO_NIENTE_TICKET = 'Niente ticket oggi. Se mangi in zona di missione conserva lo scontrino parlante: rimborso fino a 22,26 €.';
export const AVVISO_TICKET_NORMALE = 'Ticket come in un giorno normale.';
export const NOTA_SPESE_CONSEGNATA = 'Nota spese consegnata';
export const NOTA_PASTI_PERNOTTAMENTO = 'Niente ticket oggi. Conserva gli scontrini parlanti: pasti fino a 44,26 € + pernottamento.';
/** Art. 15: scheda/nota spese entro 15 giorni dalla fine della missione. */
export const GIORNI_SCHEDA_SPESE = 15;

/** Domande per l'ufficio, aggiunte agli Appunti alla prima missione (senza dati personali). */
export const DOMANDE_MISSIONE = [
  'Missione: la pausa va scalata dalle ore di una missione? Oggi l\'app non la scala.',
  'Missione e timbrature nello stesso giorno: il ticket spetta una volta sola o anche per la missione? Oggi l\'app ne dà al massimo uno al giorno.',
];

/** Durate della missione e regola del pasto (art. 6 c. 1), senza il resto del giorno. */
export function riepilogoMissione(m) {
  const totale = m.fine - m.inizio;
  const viaggio = Math.min(Math.max(m.viaggio || 0, 0), totale);
  return {
    inizio: m.inizio, fine: m.fine, totale, viaggio, attivita: totale - viaggio,
    sedeRL: m.sedeRL === true,
    ticket: totale < SOGLIA_TICKET ? 1 : 0,
    notaSpese: m.notaSpese === true,
    notaPasto: totale < SOGLIA_TICKET ? AVVISO_TICKET_NORMALE : totale <= SOGLIA_PASTI ? AVVISO_NIENTE_TICKET : NOTA_PASTI_PERNOTTAMENTO,
  };
}

/**
 * Ore della missione che contano nel giorno (art. 4).
 * base: ore già conteggiate dal resto del giorno (timbrature e assenze); dovute: ore dovute del giorno.
 */
export function calcolaMissione(m, base, dovute) {
  const r = riepilogoMissione(m);
  const mancano = Math.max(0, dovute - (base + r.attivita));
  const viaggioContato = r.sedeRL ? r.viaggio : Math.min(r.viaggio, mancano);
  return { ...r, viaggioContato, viaggioNonContato: r.viaggio - viaggioContato, contate: r.attivita + viaggioContato };
}

/** Tratti di lavoro timbrati nella giornata (colonne C–F del motore), per vedere se la missione si sovrappone. */
function tratti([c, d, e, f]) {
  if (!has(c)) return [];
  if (has(d) && has(e) && has(f)) return [[c, d], [e, f]];
  if (has(f)) return [[c, f]];
  if (has(d)) return [[c, d]];
  return [];
}

export const siSovrappone = (m, punches) => tratti(punches).some(([a, b]) => a < m.fine && m.inizio < b);

/**
 * Aggiunge la missione al risultato del motore per quel giorno.
 * r: risultato di computeDay; day: giorno nel formato del motore, con `missione` se c'è.
 */
export function conMissione(r, day) {
  const m = day.missione;
  if (!m) return r;
  const x = calcolaMissione(m, r.conteggiate, r.dovute);
  const avvisi = siSovrappone(m, day.punches)
    ? `${r.avvisi}Missione e timbrature si sovrappongono: le ore sono contate due volte. ` : r.avvisi;
  return { ...r, conteggiate: r.conteggiate + x.contate, saldo: r.saldo + x.contate, ticket: Math.max(r.ticket, x.ticket), avvisi, missione: x };
}

/** Come computeDay del motore, ma con la missione del giorno. */
export const calcolaGiornoConMissione = (day, registro, regole) => conMissione(computeDay(day, registro, regole), day);

/**
 * Uscita minima per chiudere a saldo ≥ 0 quando il giorno ha una missione
 * (stessa ricerca di uscitaPerPareggio del motore, con la missione dentro il calcolo).
 */
export function uscitaPerPareggioConMissione(day, registro, regole) {
  const [c, d, e] = day.punches;
  if (!has(c)) return null;
  const conPausa = has(d) && has(e) && e >= d && d > c;
  for (let u = (conPausa ? e : c) + 1; u < 1440; u++) {
    const punches = conPausa ? [c, d, e, u] : [c, null, null, u];
    const r = calcolaGiornoConMissione({ ...day, punches }, registro, regole);
    if (r.dovute === 0) return null;
    if (r.saldo >= 0) return u;
  }
  return null;
}

/** 'YYYY-MM-DD' + n giorni. */
export function aggiungiGiorni(iso, n) {
  const [y, m, d] = iso.split('-').map(Number);
  const [yy, mm, dd] = civileDaGiorni(giorniDaCivile(y, m, d) + n);
  return `${yy}-${due(mm)}-${due(dd)}`;
}

const ggmm = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}`;

/** Art. 15: testo del promemoria, es. "Compilare scheda/nota spese missione del 17/12 entro il 01/01". */
export const testoPromemoriaSpese = (date) =>
  `Compilare scheda/nota spese missione del ${ggmm(date)} entro il ${ggmm(aggiungiGiorni(date, GIORNI_SCHEDA_SPESE))}`;
