// Stato di un mese per la schermata Mese. Usa il motore e core/giornata.js; nessun calcolo nell'interfaccia.
import { calcolaMese } from './regole.js';
import { statoGiorno, perMotore } from './giornata.js';
import { formatOra, nomeMese } from './orario.js';

const due = (n) => String(n).padStart(2, '0');
const SIGLE = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];

/** Tutte le date di un mese 'YYYY-MM'. */
export function giorniDelMese(mese) {
  const [y, m] = mese.split('-').map(Number);
  const bisestile = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0;
  const n = [31, bisestile ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][m - 1];
  return Array.from({ length: n }, (_, i) => `${mese}-${due(i + 1)}`);
}

/** Mese spostato di `delta` mesi: ('2026-12', 1) → '2027-01'. */
export function meseVicino(mese, delta) {
  const [y, m] = mese.split('-').map(Number);
  const t = y * 12 + (m - 1) + delta;
  return `${Math.floor(t / 12)}-${due((t % 12) + 1)}`;
}

/** Timbrature in una riga: "8:11–12:45 · 13:20–16:46"; la freccia indica un'uscita che manca. */
export function riassuntoTimbrature(t) {
  const o = [...t].sort((a, b) => a - b).map(formatOra);
  if (o.length === 0) return '';
  if (o.length === 1) return `${o[0]} →`;
  if (o.length === 2) return `${o[0]}–${o[1]}`;
  if (o.length === 3) return `${o[0]}–${o[1]} · ${o[2]} →`;
  return `${o[0]}–${o[1]} · ${o[2]}–${o.at(-1)}`;
}

/**
 * Stato del mese. giorniArchivio: i giorni salvati (anche di altri mesi: vengono filtrati).
 * Ogni giorno ha i campi di statoGiorno più: numero, sigla, oggi, futuro, vuoto, riassunto,
 * mostraSaldo, progressivo (dei consolidati, null se il giorno non è consolidato).
 */
export function statoMese(mese, giorniArchivio, registro, regole, orologio) {
  const salvati = new Map(giorniArchivio.filter((g) => g.date.startsWith(`${mese}-`)).map((g) => [g.date, g]));
  const tutti = giorniDelMese(mese).map((date) => salvati.get(date) ?? { date, timbrature: [], pausaForzata: false, consolidato: false, nota: '' });
  const mensile = calcolaMese(tutti.map(perMotore), registro, regole);

  const giorni = tutti.map((g, i) => {
    const s = statoGiorno(g, registro, regole, orologio);
    const futuro = g.date > orologio.oggi;
    const mostraSaldo = !futuro && !s.daIniziare && (s.lavorativo || s.timbrature.length > 0 || s.missione !== null);
    return {
      ...s,
      numero: i + 1,
      sigla: SIGLE[s.giornoSettimana - 1],
      oggi: g.date === orologio.oggi,
      futuro,
      vuoto: !salvati.has(g.date),
      riassunto: riassuntoTimbrature(g.timbrature ?? []),
      mostraSaldo,
      progressivo: mensile[i].progressivo,
    };
  });

  // Righe dell'elenco: i giorni feriali (e i weekend lavorati); sabato e domenica diventano
  // una riga-settimana con il saldo della settimana (solo i giorni di questo mese).
  const righe = [];
  let settimana = [];
  giorni.forEach((g, i) => {
    const weekend = g.giornoSettimana > 5;
    const lavoratoNelWeekend = weekend && (g.timbrature.length > 0 || g.assenze.length > 0 || g.missione !== null);
    if (!weekend || lavoratoNelWeekend) righe.push({ tipo: 'giorno', g });
    settimana.push({ g, comeRiga: !weekend || lavoratoNelWeekend });
    if (g.giornoSettimana === 7 || i === giorni.length - 1) {
      const conSaldo = settimana.filter((x) => x.g.mostraSaldo);
      righe.push({
        tipo: 'settimana',
        weekend: settimana.filter((x) => !x.comeRiga).map((x) => x.g),
        saldo: conSaldo.length ? conSaldo.reduce((t, x) => t + x.g.saldo, 0) : null,
      });
      settimana = [];
    }
  });

  const passati = giorni.filter((g) => !g.futuro);
  const daConsolidare = passati.filter((g) => !g.consolidato && g.mostraSaldo);
  const [y, m] = mese.split('-').map(Number);
  const nome = nomeMese(m);
  return {
    mese,
    titolo: `${nome[0].toUpperCase()}${nome.slice(1)} ${y}`,
    corrente: orologio.oggi.startsWith(`${mese}-`),
    giorni,
    righe,
    progressivo: mensile.reduce((p, r) => (r.progressivo === null ? p : r.progressivo), 0),
    daConsolidare: { giorni: daConsolidare.length, saldo: daConsolidare.reduce((t, g) => t + g.saldo, 0) },
    // giorni chiusi (fino a ieri) non ancora consolidati: per "Consolida fino a ieri"
    consolidabili: daConsolidare.filter((g) => g.date < orologio.oggi).map((g) => g.date),
    ticket: passati.reduce((t, g) => t + g.ticket, 0),
    lavorati: passati.filter((g) => g.timbrature.length > 0 || g.missione !== null).length,
  };
}
