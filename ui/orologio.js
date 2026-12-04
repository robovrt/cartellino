// Unico punto in cui l'app legge l'orologio del telefono e lo converte in data ISO + minuti.
// I calcoli del cartellino non usano mai Date (CLAUDE.md).
const due = (n) => String(n).padStart(2, '0');

export function leggiOrologio(d = new Date()) {
  return {
    oggi: `${d.getFullYear()}-${due(d.getMonth() + 1)}-${due(d.getDate())}`,
    adesso: d.getHours() * 60 + d.getMinutes(),
  };
}

/** Momento attuale per il nome e il contenuto dei backup. */
export const istante = () => new Date().toISOString();

/** Istante ISO → "4/12/2026 20:30" nell'ora del telefono (solo per mostrarlo). */
export function dataOraLocale(iso) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '–';
  return `${d.getDate()}/${d.getMonth() + 1}/${d.getFullYear()} ${d.getHours()}:${due(d.getMinutes())}`;
}
