// Formati di orari e durate (minuti interi ↔ testo). Nessun uso di Date.

const due = (n) => String(n).padStart(2, '0');

/** Ora del giorno: 491 → "8:11"; null → "–". */
export const formatOra = (m) => (m === null || m === undefined ? '–' : `${Math.floor(m / 60)}:${due(m % 60)}`);

/** Ora per i campi di inserimento: 491 → "08:11". */
export const formatOraCampo = (m) => `${due(Math.floor(m / 60))}:${due(m % 60)}`;

/** Durata senza segno: 376 → "6:16". */
export const formatDurata = (m) => `${Math.floor(Math.abs(m) / 60)}:${due(Math.abs(m) % 60)}`;

/** Saldo con segno: +0:25, −1:44 (meno tipografico), 0:00. */
export const formatSaldo = (m) => (m > 0 ? '+' : m < 0 ? '−' : '') + formatDurata(m);

/** "8:11", "08:11", "8.11" → 491; testo non valido → null. */
export function leggiOra(testo) {
  const r = /^\s*(\d{1,2})[:.](\d{2})\s*$/.exec(String(testo));
  if (!r) return null;
  const h = Number(r[1]), m = Number(r[2]);
  return h < 24 && m < 60 ? h * 60 + m : null;
}

const GIORNI = ['lunedì', 'martedì', 'mercoledì', 'giovedì', 'venerdì', 'sabato', 'domenica'];
const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];

export const nomeGiorno = (isoWd) => GIORNI[isoWd - 1];
export const nomeMese = (m) => MESI[m - 1];

/** "2026-12-03" + giorno ISO 4 → "Giovedì 3 dicembre". */
export function dataEstesa(dateStr, isoWd) {
  const [, m, d] = dateStr.split('-').map(Number);
  const g = nomeGiorno(isoWd);
  return `${g[0].toUpperCase()}${g.slice(1)} ${d} ${nomeMese(m)}`;
}

/** Durata anche oltre le 24 ore: "232:00" → 13920, "0,45" → 45, "8" → 480 (ore intere). Non valida → null. */
export function leggiDurata(testo) {
  const t = String(testo).trim();
  let r = /^(\d{1,4})$/.exec(t);
  if (r) return Number(r[1]) * 60;
  r = /^(\d{1,4})[:.,](\d{2})$/.exec(t);
  if (!r || Number(r[2]) > 59) return null;
  return Number(r[1]) * 60 + Number(r[2]);
}

/** "2026-10-01" → "1/10/2026". */
export const dataCorta = (iso) => { const [y, m, d] = iso.split('-').map(Number); return `${d}/${m}/${y}`; };
