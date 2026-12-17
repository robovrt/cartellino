// Regole con data di validità (SPEC §1, passo 9).
// Le regole sono raccolte in periodi { dal: 'YYYY-MM-DD', valori: {…parametri del motore} }.
// Ogni giorno si calcola con il periodo in vigore in quella data. Il motore (engine.js) non cambia:
// riceve, per ogni giorno, le regole del suo periodo.
import { DEFAULT_RULES } from '../engine.js';
import { calcolaGiornoConMissione } from './missione.js';
import { giorniDaCivile } from './excel-date.js';

/** Le regole del file Excel valgono da questa data (primo periodo, non eliminabile). */
export const DATA_INIZIO_REGOLE = '2026-10-01';

export function dataValida(d) {
  if (typeof d !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
  const [y, m, g] = d.split('-').map(Number);
  if (m < 1 || m > 12 || g < 1) return false;
  return g <= giorniDaCivile(m === 12 ? y + 1 : y, m === 12 ? 1 : m + 1, 1) - giorniDaCivile(y, m, 1);
}

/** Storico delle regole da un oggetto semplice (vecchio formato) o da uno storico già fatto. */
export function storicoDa(x) {
  if (x && Array.isArray(x.periodi)) return x;
  return { periodi: [{ dal: DATA_INIZIO_REGOLE, valori: x ?? DEFAULT_RULES }] };
}

/** Periodo in vigore in una data: l'ultimo che inizia entro quella data; prima del primo, il primo. */
export function periodoDel(regole, date) {
  const { periodi } = storicoDa(regole);
  let scelto = periodi[0];
  for (const p of periodi) if (p.dal <= date) scelto = p;
  return scelto;
}

/** Parametri del motore per una data. Accetta anche un oggetto di regole semplice (vale per tutti i giorni). */
export function regoleDel(regole, date) {
  if (!regole) return DEFAULT_RULES;
  if (!Array.isArray(regole.periodi)) return regole;
  return periodoDel(regole, date).valori;
}

/** Come computeMonth del motore, ma ogni giorno con le regole del suo periodo. */
export function calcolaMese(days, registro, regole) {
  let progressivo = 0;
  return days.map((day) => {
    const r = calcolaGiornoConMissione(day, registro, regoleDel(regole, day.date));
    if (day.consolidato) progressivo += r.saldo;
    return { ...r, progressivo: day.consolidato ? progressivo : null };
  });
}

const ordina = (periodi) => [...periodi].sort((a, b) => (a.dal < b.dal ? -1 : a.dal > b.dal ? 1 : 0));

/** Nuovo periodo che inizia il giorno `dal`. Lancia un errore se la data non è valida o esiste già. */
export function aggiungiPeriodo(regole, dal, valori) {
  const { periodi } = storicoDa(regole);
  if (!dataValida(dal)) throw new Error(`Data non valida: ${dal}`);
  if (periodi.some((p) => p.dal === dal)) throw new Error(`Esiste già un periodo che inizia il ${dal}`);
  return { periodi: ordina([...periodi, { dal, valori: { ...valori } }]) };
}

export function modificaPeriodo(regole, dal, valori) {
  const { periodi } = storicoDa(regole);
  if (!periodi.some((p) => p.dal === dal)) throw new Error(`Nessun periodo inizia il ${dal}`);
  return { periodi: periodi.map((p) => (p.dal === dal ? { dal, valori: { ...valori } } : p)) };
}

export function eliminaPeriodo(regole, dal) {
  const { periodi } = storicoDa(regole);
  if (periodi[0].dal === dal) throw new Error('Il primo periodo non si può eliminare');
  return { periodi: periodi.filter((p) => p.dal !== dal) };
}
