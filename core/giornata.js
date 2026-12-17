// Strato tra archivio e motore: prepara i dati per engine.js e descrive lo stato di un giorno
// per l'interfaccia. Tutti i calcoli stanno qui o nel motore, mai nei componenti.
import { punchesToColumns, uscitaPerPareggio, isoWeekday } from '../engine.js';
import { calcolaGiornoConMissione, uscitaPerPareggioConMissione } from './missione.js';
import { regoleDel, calcolaMese } from './regole.js';
import { nomeFestivita } from './festivita.js';
import { unitaDi, nomeBreve } from './assenze.js';

const has = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Converte un giorno dell'archivio nel formato del motore.
 * La nota NON viene passata: a coprire la giornata sono solo le assenze del registro (decisione 4/12/2026).
 */
export function perMotore(g) {
  return {
    date: g.date,
    punches: punchesToColumns(g.timbrature ?? []),
    note: null,
    pausaForzata: g.pausaForzata === true,
    consolidato: g.consolidato === true,
    festivo: nomeFestivita(g.date) !== null,
    missione: g.missione ?? null, // il motore la ignora: la somma core/missione.js (SPEC §13)
  };
}

/** regole: storico dei periodi (o un oggetto semplice): il giorno usa le regole in vigore nella sua data. */
export const calcolaGiorno = (g, registro, regole) => calcolaGiornoConMissione(perMotore(g), registro, regoleDel(regole, g.date));

/** Saldo progressivo del mese (giorni consolidati) a partire dai giorni dell'archivio. */
export function progressivoMese(giorni, registro, regole) {
  const ord = [...giorni].sort((a, b) => (a.date < b.date ? -1 : 1));
  const res = calcolaMese(ord.map(perMotore), registro, regole);
  return res.reduce((p, r) => (r.progressivo === null ? p : r.progressivo), 0);
}

/** Ruolo di ogni timbratura, nell'ordine di tempo (come punchesToColumns). */
export function etichetteTimbrature(n) {
  if (n === 0) return [];
  if (n === 1) return ['Entrata'];
  if (n === 2) return ['Entrata', 'Uscita'];
  if (n === 3) return ['Entrata', 'Uscita pausa', 'Rientro'];
  return ['Entrata', 'Uscita pausa', 'Rientro', ...Array(n - 4).fill('Non considerata'), 'Uscita'];
}

const senzaUnita = (tipo) => tipo.replace(/\s*\[(h|gg)\]$/, '');

/** Avvisi del motore come elenco di frasi. */
export const elencoAvvisi = (testo) => (testo || '').split(/\.(?:\s+|$)/).map((s) => s.trim()).filter(Boolean);

function suggerimentoDaNota(nota, assenzeGiorno) {
  if (assenzeGiorno.length > 0) return null;
  const n = (nota || '').toLowerCase();
  if (n.includes('ferie')) {
    return { tipo: 'Ferie anno corrente [h]', testo: 'La nota parla di ferie ma nel registro non c\'è un\'assenza per questo giorno.' };
  }
  if (n.includes('malattia')) {
    return { tipo: 'Malattia [gg]', testo: 'La nota parla di malattia ma nel registro non c\'è un\'assenza per questo giorno.' };
  }
  return null;
}

/**
 * Stato completo di un giorno per l'interfaccia.
 * orologio = { oggi: 'YYYY-MM-DD', adesso: minuti } (letto dall'interfaccia, mai usato altrove).
 * Se il giorno è oggi ed è a metà (1 o 3 timbrature), saldo e ore sono "se uscissi adesso".
 */
export function statoGiorno(g, registro, storico, orologio) {
  const regole = regoleDel(storico, g.date);
  const giorno = { ...g, timbrature: [...(g.timbrature ?? [])].sort((a, b) => a - b) };
  const t = giorno.timbrature;
  const n = t.length;
  const wd = isoWeekday(giorno.date);
  const venerdi = wd === 5;
  const md = perMotore(giorno);
  const base = calcolaGiornoConMissione(md, registro, regole);
  const eOggi = giorno.date === orologio.oggi;
  const ultima = n ? t[n - 1] : null;
  const inCorso = eOggi && (n === 1 || n === 3) && orologio.adesso > ultima;

  let calcolo = base;
  if (inCorso) {
    const [c, d, e] = md.punches;
    const punches = n === 3 ? [c, d, e, orologio.adesso] : [c, null, null, orologio.adesso];
    calcolo = calcolaGiornoConMissione({ ...md, punches }, registro, regole);
  }

  const assenzeGiorno = registro.filter((a) => a.date === giorno.date);
  const coperta = assenzeGiorno.find((a) => a.intera === true || (a.giorni || 0) > 0);
  const trovaPareggio = md.missione ? uscitaPerPareggioConMissione : uscitaPerPareggio;
  const pareggio = n > 0 && base.dovute > 0 && !coperta ? trovaPareggio(md, registro, regole) : null;

  // Barra della giornata (asse fisso 8–19)
  const [c, d, e, f] = md.punches;
  const fineAperta = has(f) ? f : inCorso ? orologio.adesso : null;
  const lavoro = [];
  if (has(c)) {
    if (has(d) && has(e)) {
      lavoro.push([c, d]);
      if (fineAperta !== null) lavoro.push([e, fineAperta]);
    } else if (has(f)) lavoro.push([c, f]);
    else if (has(d)) lavoro.push([c, d]);
    else if (inCorso) lavoro.push([c, orologio.adesso]);
  }
  const fasce = venerdi
    ? [[regole.ingressoEntro, regole.fineObbMattina]]
    : wd < 5 ? [[regole.ingressoEntro, regole.fineObbMattina], [regole.fineCentrale, regole.fineObbPomeriggio]] : [];

  return {
    date: giorno.date,
    giornoSettimana: wd,
    venerdi,
    festivita: nomeFestivita(giorno.date),
    lavorativo: base.dovute > 0,
    dovute: base.dovute,
    timbrature: t.map((m, i) => ({ minuti: m, etichetta: etichetteTimbrature(n)[i] })),
    pausaForzata: giorno.pausaForzata === true,
    consolidato: giorno.consolidato === true,
    nota: giorno.nota || '',
    inCorso,
    // oggi, giorno lavorativo, nessuna timbratura e nessuna assenza: il saldo non è ancora significativo
    daIniziare: eOggi && n === 0 && base.dovute > 0 && !coperta && !md.missione,
    missione: base.missione ?? null,
    saldo: calcolo.saldo,
    fatte: calcolo.conteggiate,
    ticket: calcolo.ticket,
    inPari: calcolo.saldo >= 0,
    pareggio,
    avvisi: elencoAvvisi(base.avvisi),
    copertura: coperta ? senzaUnita(coperta.tipo) : null,
    assenze: assenzeGiorno.map((a) => ({ ...a, nome: senzaUnita(a.tipo), breve: nomeBreve(a.tipo), unita: unitaDi(a.tipo) })),
    suggerimento: suggerimentoDaNota(giorno.nota, assenzeGiorno),
    barra: {
      inizio: regole.inizioConteggio,
      fine: regole.fineLunGio,
      fineConteggio: venerdi ? regole.fineVen : regole.fineLunGio,
      fasce,
      lavoro,
      adesso: eOggi ? orologio.adesso : null,
      pareggio,
    },
  };
}

/**
 * Orario proposto per una nuova timbratura: oggi l'ora attuale; per un altro giorno
 * l'ultima timbratura (da correggere) oppure l'inizio del conteggio (8:00).
 */
export function orarioProposto(timbrature, date, orologio, regole) {
  if (date === orologio.oggi) return orologio.adesso;
  return timbrature.length ? Math.max(...timbrature) : regoleDel(regole, date).inizioConteggio;
}
