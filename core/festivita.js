// Calendario dei giorni festivi (SPEC.md §6.1). Date in formato 'YYYY-MM-DD', senza Date per i calcoli.

const p2 = (n) => String(n).padStart(2, '0');
const iso = (y, m, d) => `${y}-${p2(m)}-${p2(d)}`;

/** Pasqua (calendario gregoriano, algoritmo anonimo di Meeus/Jones/Butcher). */
export function pasqua(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100;
  const d = Math.floor(b / 4), e = b % 4, f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30;
  const i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7;
  const m = Math.floor((a + 11 * h + 22 * l) / 451);
  const mese = Math.floor((h + l - 7 * m + 114) / 31);
  const giorno = ((h + l - 7 * m + 114) % 31) + 1;
  return iso(y, mese, giorno);
}

/** Giorno successivo a una data ISO (basta per Pasquetta: Pasqua cade tra 22/3 e 25/4). */
function giornoDopo(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const fine = m === 3 ? 31 : 30;
  return d < fine ? iso(y, m, d + 1) : iso(y, m + 1, 1);
}

const FISSE = [
  [1, 1, 'Capodanno'], [1, 6, 'Epifania'], [4, 25, 'Festa della Liberazione'], [5, 1, 'Festa del Lavoro'],
  [6, 2, 'Festa della Repubblica'], [8, 15, 'Ferragosto'], [10, 4, 'San Francesco d\'Assisi', 2026],
  [11, 1, 'Ognissanti'], [12, 7, 'Sant\'Ambrogio'], [12, 8, 'Immacolata Concezione'],
  [12, 25, 'Natale'], [12, 26, 'Santo Stefano'],
];

/** Elenco ordinato delle festività di un anno: [{ date, nome }]. */
export function festivitaAnno(y) {
  const p = pasqua(y);
  const lista = FISSE.filter(([, , , dal]) => !dal || y >= dal).map(([m, d, nome]) => ({ date: iso(y, m, d), nome }));
  lista.push({ date: p, nome: 'Pasqua' }, { date: giornoDopo(p), nome: "Lunedì dell'Angelo" });
  return lista.sort((a, b) => (a.date < b.date ? -1 : 1));
}

const cache = new Map();
function mappaAnno(y) {
  if (!cache.has(y)) cache.set(y, new Map(festivitaAnno(y).map((f) => [f.date, f.nome])));
  return cache.get(y);
}

/** Nome della festività, oppure null. */
export function nomeFestivita(dateStr) {
  return mappaAnno(Number(dateStr.slice(0, 4))).get(dateStr) ?? null;
}

export const isFestivo = (dateStr) => nomeFestivita(dateStr) !== null;
