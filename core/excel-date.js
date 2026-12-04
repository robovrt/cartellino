// Date e orari nel formato di Excel, senza usare Date.
// Excel conta i giorni da un'origine: 1/1/1904 (file Mac, "calendario 1904") oppure 30/12/1899 (1900).
// Gli orari e le durate sono frazioni di giorno: 8:11 = 491/1440.

const due = (n) => String(n).padStart(2, '0');

/** Giorni dal 1/1/1970 di una data civile (algoritmo di H. Hinnant). */
export function giorniDaCivile(y, m, d) {
  const yy = y - (m <= 2 ? 1 : 0);
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

export function civileDaGiorni(z0) {
  const z = z0 + 719468;
  const era = Math.floor(z / 146097);
  const doe = z - era * 146097;
  const yoe = Math.floor((doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365);
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const d = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const m = mp + (mp < 10 ? 3 : -9);
  return [yoe + era * 400 + (m <= 2 ? 1 : 0), m, d];
}

const origine = (date1904) => (date1904 ? giorniDaCivile(1904, 1, 1) : giorniDaCivile(1899, 12, 30));

/** Numero di serie di Excel → 'YYYY-MM-DD'. */
export function isoDaSeriale(seriale, date1904) {
  const [y, m, d] = civileDaGiorni(origine(date1904) + Math.floor(seriale));
  return `${y}-${due(m)}-${due(d)}`;
}

/** 'YYYY-MM-DD' → numero di serie di Excel. */
export function serialeDaIso(iso, date1904) {
  const [y, m, d] = iso.split('-').map(Number);
  return giorniDaCivile(y, m, d) - origine(date1904);
}

/** Frazione di giorno → minuti interi (8:11 = 0.34097… → 491). */
export const minutiDaFrazione = (f) => Math.round(f * 1440);
export const frazioneDaMinuti = (m) => m / 1440;
