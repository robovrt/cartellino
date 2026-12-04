// Assenze: tipologie, giornata intera, residui (SPEC.md §5 e §6).
import { computeDay, isoWeekday } from '../engine.js';
import { isFestivo } from './festivita.js';
import { regoleDel } from './regole.js';
import { giorniDaCivile } from './excel-date.js';
import { formatDurata, nomeMese } from './orario.js';

/** Le 7 tipologie del file Excel (nomi identici, servono per import ed export). */
export const TIPOLOGIE = [
  { tipo: 'Ferie anno corrente [h]', unita: 'ore', breve: 'Ferie' },
  { tipo: 'Festività soppresse [gg]', unita: 'giorni', breve: 'Fest. soppresse' },
  { tipo: 'Permessi motivi familiari [h]', unita: 'ore', breve: 'Familiari' },
  { tipo: 'Permesso breve [h]', unita: 'ore', breve: 'P. breve' },
  { tipo: 'Permesso concorsi / esami / aggiornamenti [gg]', unita: 'giorni', breve: 'Concorsi/esami' },
  { tipo: 'Visite terapie ed esami [h]', unita: 'ore', breve: 'Visita' },
  { tipo: 'Malattia [gg]', unita: 'giorni', breve: 'Malattia' },
];

/** Nome breve per gli elenchi compatti. */
export const nomeBreve = (tipo) => (tipo === FERIE_PRECEDENTE ? 'Ferie anno prec.' : TIPOLOGIE.find((t) => t.tipo === tipo)?.breve ?? tipo);

export const STATI = ['da inserire', 'inserita', 'autorizzata'];

export const FERIE = 'Ferie anno corrente [h]';
/** Voce degli spettanti (non una tipologia del registro): residuo ferie dell'anno prima, con scadenza (SPEC §5). */
export const FERIE_PRECEDENTE = 'Ferie anno precedente [h]';
/** Scadenza iniziale delle ferie dell'anno precedente, 'MM-DD' (da verificare con l'ufficio: SPEC §7). */
export const SCADENZA_FERIE_PREDEFINITA = '06-30';
/** Giorni prima della scadenza da cui compare l'avviso. */
export const ANTICIPO_AVVISO_FERIE = 60;
export const FAMILIARI = 'Permessi motivi familiari [h]';

/** Ore scalate dal monte per un permesso familiare a giornata intera (convenzione "1 gg = 6:00 h"). */
export const ORE_FAMILIARI_GIORNATA = 360;

export const unitaDi = (tipo) => TIPOLOGIE.find((t) => t.tipo === tipo)?.unita ?? null;

/**
 * Crea la voce di registro per un'assenza a giornata intera.
 * Ferie: ore = ore dovute del giorno. Permesso familiare: 6 h. Voci a giorni: 1 gg.
 */
export function assenzaGiornataIntera(date, tipo, rules, oreFamiliari = ORE_FAMILIARI_GIORNATA) {
  const unita = unitaDi(tipo);
  if (!unita) throw new Error(`Tipologia sconosciuta: ${tipo}`);
  const festivo = isFestivo(date);
  const { dovute } = computeDay({ date, punches: [null, null, null, null], festivo }, [], regoleDel(rules, date));
  if (dovute === 0) throw new Error('Giornata non lavorativa: nessuna assenza da registrare');
  if (unita === 'giorni') return { date, tipo, ore: null, giorni: 1, intera: true };
  const ore = tipo === FAMILIARI ? oreFamiliari : dovute;
  return { date, tipo, ore, giorni: null, intera: true };
}

const due = (n) => String(n).padStart(2, '0');
const GIORNI_MESE = [31, 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]; // febbraio: 28, la scadenza vale tutti gli anni

/** "30/6" o "30/06" → '06-30'; null se non è un giorno valido in tutti gli anni. */
export function leggiScadenza(testo) {
  const r = /^\s*(\d{1,2})\s*[/.-]\s*(\d{1,2})\s*$/.exec(testo ?? '');
  if (!r) return null;
  const g = Number(r[1]), m = Number(r[2]);
  if (m < 1 || m > 12 || g < 1 || g > GIORNI_MESE[m - 1]) return null;
  return `${due(m)}-${due(g)}`;
}

/** 'YYYY-MM-DD' → '30/06/2027' */
const dataPiena = (iso) => `${iso.slice(8)}/${iso.slice(5, 7)}/${iso.slice(0, 4)}`;
const numeroGiorno = (iso) => { const [y, m, d] = iso.split('-').map(Number); return giorniDaCivile(y, m, d); };
const vociAnno = (spettanti, anno) => spettanti?.[anno] ?? spettanti?.[String(anno)] ?? {};

/**
 * Conto delle ferie di un anno (SPEC §5): le ferie registrate consumano prima il residuo dell'anno
 * precedente (entro la scadenza), poi l'anno corrente.
 * spettanti: tutti gli anni { 'YYYY': { tipo: valore } }. scadenza: 'MM-DD'. oggi (facoltativo): per "scaduto".
 * Restituisce { anno, precedente: { spettante, manuale, goduto, residuo, scadenza, scaduto },
 *               corrente: { spettante, goduto, residuo }, quote: [{ id, date, daPrecedente, daCorrente }] }.
 */
export function contoFerie(registro, spettanti, anno, scadenza = SCADENZA_FERIE_PREDEFINITA, oggi = null, profondita = 20) {
  const voci = vociAnno(spettanti, anno);
  const dataScadenza = `${anno}-${scadenza}`;
  const manuale = typeof voci[FERIE_PRECEDENTE] === 'number';
  let precSpettante = null;
  if (manuale) precSpettante = voci[FERIE_PRECEDENTE];
  else if (profondita > 0 && typeof vociAnno(spettanti, anno - 1)[FERIE] === 'number') {
    precSpettante = Math.max(0, contoFerie(registro, spettanti, anno - 1, scadenza, null, profondita - 1).corrente.residuo);
  }
  let resto = precSpettante ?? 0;
  let godPrec = 0, godCorr = 0;
  const quote = registro
    .filter((a) => a.tipo === FERIE && a.date.startsWith(`${anno}-`))
    .sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0))
    .map((a) => {
      const ore = a.ore || 0;
      const daPrecedente = a.date <= dataScadenza ? Math.min(resto, ore) : 0;
      resto -= daPrecedente; godPrec += daPrecedente; godCorr += ore - daPrecedente;
      return { id: a.id, date: a.date, daPrecedente, daCorrente: ore - daPrecedente };
    });
  const corrSpettante = typeof voci[FERIE] === 'number' ? voci[FERIE] : null;
  const precResiduo = precSpettante === null ? null : precSpettante - godPrec;
  return {
    anno,
    precedente: {
      spettante: precSpettante, manuale, goduto: godPrec, residuo: precResiduo, scadenza: dataScadenza,
      scaduto: oggi !== null && oggi > dataScadenza && precResiduo > 0,
    },
    corrente: { spettante: corrSpettante, goduto: godCorr, residuo: corrSpettante === null ? null : corrSpettante - godCorr },
    quote,
  };
}

/** Avviso se restano ferie dell'anno precedente e mancano al massimo 60 giorni alla scadenza; altrimenti null. */
export function avvisoFerie(conto, oggi, anticipo = ANTICIPO_AVVISO_FERIE) {
  const p = conto.precedente;
  if (!(p.residuo > 0) || oggi > p.scadenza) return null;
  const mancano = numeroGiorno(p.scadenza) - numeroGiorno(oggi);
  if (mancano > anticipo) return null;
  const quando = mancano === 0 ? "oggi è l'ultimo giorno" : mancano === 1 ? '1 giorno' : `${mancano} giorni`;
  return `Ferie anno precedente: restano ${formatDurata(p.residuo)} (${formatFerie(p.residuo)}) da usare entro il ${dataPiena(p.scadenza)} (${quando}).`;
}

/** Avviso ferie per la schermata Oggi (anno di oggi). */
export const avvisoFerieDi = (registro, spettanti, scadenza, oggi) =>
  avvisoFerie(contoFerie(registro, spettanti, Number(oggi.slice(0, 4)), scadenza, oggi), oggi);

/**
 * Residui per tipologia in un anno, con la voce "Ferie anno precedente" prima delle ferie.
 * spettanti: tutti gli anni { 'YYYY': { tipo: valore } } (minuti per [h], giorni per [gg]).
 * opzioni: { scadenza: 'MM-DD', oggi }.
 * Restituisce [{ tipo, unita, spettante, goduto, residuo, … }]; spettante null = non impostato.
 */
export function residui(registro, spettanti, anno, { scadenza = SCADENZA_FERIE_PREDEFINITA, oggi = null } = {}) {
  const prefisso = `${anno}-`;
  const voci = vociAnno(spettanti, anno);
  const conto = contoFerie(registro, spettanti, anno, scadenza, oggi);
  const out = [{ tipo: FERIE_PRECEDENTE, unita: 'ore', ...conto.precedente }];
  for (const { tipo, unita } of TIPOLOGIE) {
    if (tipo === FERIE) { out.push({ tipo, unita, ...conto.corrente }); continue; }
    const goduto = registro
      .filter((a) => a.tipo === tipo && a.date.startsWith(prefisso))
      .reduce((s, a) => s + ((unita === 'ore' ? a.ore : a.giorni) || 0), 0);
    const spettante = voci[tipo] ?? null;
    out.push({ tipo, unita, spettante, goduto, residuo: spettante === null ? null : spettante - goduto });
  }
  return out;
}

/** Minuti di ferie come "X gg e h:mm" (giornata = 8 h). */
export function formatFerie(minuti, giornata = 480) {
  const segno = minuti < 0 ? '−' : '';
  const a = Math.abs(minuti);
  const gg = Math.floor(a / giornata), resto = a % giornata;
  return `${segno}${gg} gg e ${Math.floor(resto / 60)}:${String(resto % 60).padStart(2, '0')}`;
}

/** Giornata intera possibile solo per ferie e permessi familiari (le voci a giorni sono già "a giornata"). */
export const puoGiornataIntera = (tipo) => tipo === FERIE || tipo === FAMILIARI;

/** Stato successivo nel flusso normale; null se già autorizzata. */
export function prossimoStato(stato) {
  const i = STATI.indexOf(stato);
  return i >= 0 && i < STATI.length - 1 ? STATI[i + 1] : null;
}

/**
 * Converte il modulo di inserimento in una voce di registro.
 * modulo = { id?, date, tipo, intera?, ore? (minuti), giorni? (1 | 0.5), nota?, stato? }
 */
export function voceDaModulo(m, rules, oreFamiliari = ORE_FAMILIARI_GIORNATA) {
  const unita = unitaDi(m.tipo);
  if (!unita) throw new Error(`Tipologia sconosciuta: ${m.tipo}`);
  const comune = { nota: m.nota ?? '', stato: m.stato ?? 'da inserire' };
  const id = m.id ? { id: m.id } : {};
  if (unita === 'giorni') {
    return { ...id, date: m.date, tipo: m.tipo, ore: null, giorni: m.giorni ?? 1, intera: false, ...comune };
  }
  if (m.intera && puoGiornataIntera(m.tipo)) {
    const v = assenzaGiornataIntera(m.date, m.tipo, rules, oreFamiliari);
    return { ...id, ...v, ...comune };
  }
  if (!(Number.isInteger(m.ore) && m.ore > 0)) throw new Error('Indicare le ore (h:mm)');
  return { ...id, date: m.date, tipo: m.tipo, ore: m.ore, giorni: null, intera: false, ...comune };
}

const SIGLE_GIORNO = ['lun', 'mar', 'mer', 'gio', 'ven', 'sab', 'dom'];
const testoGiorni = (g) => `${String(g).replace('.', ',')} gg`;
const testoQuantita = (unita, v) => (unita === 'ore' ? (v < 0 ? '−' : '') + formatDurata(v) : testoGiorni(v));

/**
 * Stato della schermata Assenze per un anno.
 * filtro: 'tutte' oppure uno degli STATI. Restituisce residui (con testi pronti), gruppi per mese
 * (dal più recente) e conteggi per stato.
 */
export function statoAssenze(registro, spettanti, anno, filtro = 'tutte', { scadenza = SCADENZA_FERIE_PREDEFINITA, oggi = null } = {}) {
  const dellAnno = registro.filter((a) => a.date.startsWith(`${anno}-`));
  const conteggi = { tutte: dellAnno.length };
  for (const st of STATI) conteggi[st] = dellAnno.filter((a) => a.stato === st).length;

  const voci = dellAnno
    .filter((a) => filtro === 'tutte' || a.stato === filtro)
    .sort((a, b) => (a.date < b.date ? 1 : a.date > b.date ? -1 : 0))
    .map((a) => {
      const unita = unitaDi(a.tipo);
      const [, m, d] = a.date.split('-').map(Number);
      return {
        ...a,
        unita,
        nome: a.tipo.replace(/\s*\[(h|gg)\]$/, ''),
        breve: nomeBreve(a.tipo),
        quantita: testoQuantita(unita, unita === 'ore' ? a.ore : a.giorni),
        giornataIntera: a.intera === true,
        dataBreve: `${SIGLE_GIORNO[isoWeekday(a.date) - 1]} ${d} ${nomeMese(m).slice(0, 3)}`,
      };
    });
  const gruppi = [];
  for (const v of voci) {
    const mese = v.date.slice(0, 7);
    if (gruppi.at(-1)?.mese !== mese) {
      const n = nomeMese(Number(mese.slice(5)));
      gruppi.push({ mese, titolo: `${n[0].toUpperCase()}${n.slice(1)} ${anno}`, voci: [] });
    }
    gruppi.at(-1).voci.push(v);
  }

  const res = residui(registro, spettanti, anno, { scadenza, oggi }).map((r) => ({
    ...r,
    breve: nomeBreve(r.tipo),
    nome: r.tipo.replace(/\s*\[(h|gg)\]$/, ''),
    testoGoduto: testoQuantita(r.unita, r.goduto),
    testoSpettante: r.spettante === null ? null : testoQuantita(r.unita, r.spettante),
    testoResiduo: r.residuo === null ? null : testoQuantita(r.unita, r.residuo),
    ferieInGiorni: (r.tipo === FERIE || r.tipo === FERIE_PRECEDENTE) && r.residuo !== null ? formatFerie(r.residuo) : null,
    // anno precedente: card nascosta se non c'è niente da mostrare; testo della scadenza
    nascosta: r.tipo === FERIE_PRECEDENTE && r.spettante === null,
    testoScadenza: r.tipo === FERIE_PRECEDENTE ? `${r.scaduto ? 'scadute il' : 'entro il'} ${dataPiena(r.scadenza)}` : null,
  }));
  const avviso = oggi ? avvisoFerie(contoFerie(registro, spettanti, anno, scadenza, oggi), oggi) : null;

  return { anno, residui: res, gruppi, conteggi, filtro, avvisoFerie: avviso };
}
