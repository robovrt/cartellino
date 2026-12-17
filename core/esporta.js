// Export in Excel con la stessa struttura del file Excel originale (fogli dei mesi, Registro assenze,
// Situazione personale, Regole Regione). Valori calcolati dall'app (non formule). Calendario 1904 come il file
// originale, così i saldi negativi si vedono in Excel. La libreria SheetJS viene passata come parametro.
import { perMotore, calcolaGiorno } from './giornata.js';
import { giorniDelMese, meseVicino } from './mese.js';
import { residui, FERIE_PRECEDENTE, SCADENZA_FERIE_PREDEFINITA } from './assenze.js';
import { calcolaMese, storicoDa } from './regole.js';
import { NOMI_REGOLE } from './importa.js';
import { PARAMETRI } from './parametri.js';
import { nomeMese, formatDurata } from './orario.js';
import { serialeDaIso, frazioneDaMinuti } from './excel-date.js';

const ORA = 'h:mm';
const DURATA = '[h]:mm;-[h]:mm';
const DATA = 'ddd dd/mm/yyyy';

const n = (v, z) => ({ t: 'n', v, ...(z ? { z } : {}) });
const s = (v) => ({ t: 's', v: String(v) });
const b = (v) => ({ t: 'b', v: v === true });
const ora = (m) => (m === null || m === undefined ? null : n(frazioneDaMinuti(m), ORA));
const durata = (m) => n(frazioneDaMinuti(m), DURATA);

function foglio(XLSX, celle, colonne) {
  const ws = {};
  let maxR = 0, maxC = 0;
  for (const [ref, cella] of Object.entries(celle)) {
    if (!cella) continue;
    ws[ref] = cella;
    const { r, c } = XLSX.utils.decode_cell(ref);
    maxR = Math.max(maxR, r); maxC = Math.max(maxC, c);
  }
  ws['!ref'] = XLSX.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: maxR, c: maxC } });
  if (colonne) ws['!cols'] = colonne.map((wch) => ({ wch }));
  return ws;
}

const titoloMese = (mese) => { const m = nomeMese(Number(mese.slice(5))); return `${m[0].toUpperCase()}${m.slice(1)} ${mese.slice(0, 4)}`; };

/** Mesi da esportare: dal primo all'ultimo mese con giorni o assenze, più il mese corrente. */
export function mesiDaEsportare(giorni, registro, oggi) {
  const tutti = [...giorni.map((g) => g.date), ...registro.map((a) => a.date), oggi].map((d) => d.slice(0, 7)).sort();
  const out = [];
  for (let m = tutti[0]; m <= tutti.at(-1); m = meseVicino(m, 1)) out.push(m);
  return out;
}

/**
 * Crea la cartella Excel. dati = { giorni, registro, regole (storico dei periodi), spettanti, scadenzaFerie, oggi }.
 * Restituisce il workbook di SheetJS (da scrivere con XLSX.write).
 */
export function creaCartellaExcel(XLSX, { giorni, registro, regole, spettanti, scadenzaFerie = SCADENZA_FERIE_PREDEFINITA, oggi }) {
  const storico = storicoDa(regole);
  const wb = XLSX.utils.book_new();
  const salvati = new Map(giorni.map((g) => [g.date, g]));

  // ---------- fogli dei mesi: A data, B consolidato, C–F timbrature, G–J ore, K note, L ticket, M progressivo, N avvisi, O pausa forzata
  for (const mese of mesiDaEsportare(giorni, registro, oggi)) {
    const date = giorniDelMese(mese);
    const lista = date.map((d) => salvati.get(d) ?? { date: d, timbrature: [], consolidato: false, pausaForzata: false, nota: '' });
    const motore = lista.map(perMotore);
    const calcolo = calcolaMese(motore, registro, storico);
    const c = {
      A1: s(titoloMese(mese)),
      A3: s('Giorno'), C3: s('Mattina'), E3: s('Pomeriggio'), G3: s('Ore effettuate '), H3: s('Ore conteggiate'),
      I3: s('Ore dovute'), J3: s('Saldo + / -'), K3: s('Note'), L3: s('Ticket'), M3: s('Saldo progressivo'),
      N3: s('Avvisi fasce / ticket'), O3: s('Pausa forzata (ven)'),
      C4: s('Ora di entrata'), D4: s('Ora di uscita'), E4: s('Ora di entrata'), F4: s('Ora di uscita'),
    };
    lista.forEach((g, i) => {
      const r = 6 + i;
      const [C, D, E, F] = motore[i].punches;
      const x = calcolo[i];
      const futuro = g.date > oggi;
      Object.assign(c, {
        [`A${r}`]: n(serialeDaIso(g.date, true), DATA), [`B${r}`]: b(g.consolidato),
        [`C${r}`]: ora(C), [`D${r}`]: ora(D), [`E${r}`]: ora(E), [`F${r}`]: ora(F),
        [`K${r}`]: g.nota ? s(g.nota) : null, [`O${r}`]: b(g.pausaForzata),
      });
      if (!futuro || g.timbrature.length || g.missione) {
        Object.assign(c, {
          [`G${r}`]: durata(x.effettuate), [`H${r}`]: durata(x.conteggiate), [`I${r}`]: durata(x.dovute),
          [`J${r}`]: durata(x.saldo), [`L${r}`]: n(x.ticket), [`N${r}`]: x.avvisi ? s(x.avvisi) : null,
          [`M${r}`]: x.progressivo === null ? null : durata(x.progressivo),
        });
      }
    });
    XLSX.utils.book_append_sheet(wb, foglio(XLSX, c, [16, 6, 8, 8, 8, 8, 9, 9, 9, 9, 34, 7, 10, 48, 10]), titoloMese(mese));
  }

  // ---------- Registro assenze: A data, B tipologia, C ore, D giorni, E note (+ F stato, G giornata intera)
  const reg = { A1: s('Data'), B1: s('Tipologia'), C1: s('Ore [h:mm]'), D1: s('Giorni'), E1: s('Note'), F1: s('Stato'), G1: s('Giornata intera') };
  [...registro].sort((a, z) => (a.date < z.date ? -1 : a.date > z.date ? 1 : 0)).forEach((a, i) => {
    const r = 2 + i;
    Object.assign(reg, {
      [`A${r}`]: n(serialeDaIso(a.date, true), 'dd/mm/yyyy'), [`B${r}`]: s(a.tipo),
      [`C${r}`]: a.ore ? durata(a.ore) : null, [`D${r}`]: a.giorni ? n(a.giorni) : null,
      [`E${r}`]: a.nota ? s(a.nota) : null, [`F${r}`]: s(a.stato), [`G${r}`]: s(a.intera ? 'Sì' : 'No'),
    });
  });
  XLSX.utils.book_append_sheet(wb, foglio(XLSX, reg, [12, 44, 10, 8, 44, 12, 14]), 'Registro assenze');

  // ---------- Missioni (SPEC §13): A data, B inizio, C fine, D di cui viaggio, E sede RL/PoliS/ispettive;
  // F–H calcolati (ore conteggiate, ticket, nota pasto), non letti all'import. Solo se ce ne sono.
  const conMiss = [...giorni].filter((g) => g.missione).sort((a, z) => (a.date < z.date ? -1 : a.date > z.date ? 1 : 0));
  if (conMiss.length) {
    const mis = { A1: s('Data'), B1: s('Inizio'), C1: s('Fine'), D1: s('Di cui viaggio'), E1: s('Sede RL / PoliS / funzioni ispettive'),
      F1: s('Ore conteggiate (missione)'), G1: s('Ticket'), H1: s('Nota pasto'), I1: s('Nota spese consegnata') };
    conMiss.forEach((g, i) => {
      const r = 2 + i;
      const x = calcolaGiorno(g, registro, storico).missione;
      Object.assign(mis, {
        [`A${r}`]: n(serialeDaIso(g.date, true), 'dd/mm/yyyy'), [`B${r}`]: ora(g.missione.inizio), [`C${r}`]: ora(g.missione.fine),
        [`D${r}`]: durata(g.missione.viaggio), [`E${r}`]: s(g.missione.sedeRL ? 'Sì' : 'No'),
        [`F${r}`]: durata(x.contate), [`G${r}`]: n(x.ticket), [`H${r}`]: x.notaPasto ? s(x.notaPasto) : null,
        [`I${r}`]: s(g.missione.notaSpese ? 'Sì' : 'No'),
      });
    });
    XLSX.utils.book_append_sheet(wb, foglio(XLSX, mis, [12, 8, 8, 14, 34, 16, 7, 38, 20]), 'Missioni');
  }

  // ---------- Situazione personale dell'anno corrente (righe 2–8 come il file; riga 9: ferie anno precedente)
  const anno = Number(oggi.slice(0, 4));
  const sit = {
    A1: s('Tipologia'), B1: s('Spettante'), C1: s('Goduto'), D1: s('Residuo'), F1: s('Anno'), G1: n(anno),
    F3: s('Scadenza ferie anno precedente'), G3: s(`${scadenzaFerie.slice(3)}/${scadenzaFerie.slice(0, 2)}`),
  };
  const righe = residui(registro, spettanti, anno, { scadenza: scadenzaFerie, oggi });
  [...righe.filter((x) => x.tipo !== FERIE_PRECEDENTE), righe.find((x) => x.tipo === FERIE_PRECEDENTE)].forEach((x, i) => {
    const r = 2 + i;
    const val = (v) => (v === null ? null : x.unita === 'ore' ? durata(v) : n(v));
    const prec = x.tipo === FERIE_PRECEDENTE;
    Object.assign(sit, {
      [`A${r}`]: s(x.tipo), [`B${r}`]: prec && !x.manuale ? null : val(x.spettante),
      [`C${r}`]: val(x.goduto), [`D${r}`]: val(x.residuo),
      [`E${r}`]: prec && x.spettante !== null
        ? s(`${x.manuale ? 'inserito a mano' : `dal residuo ${anno - 1}: ${formatDurata(x.spettante)}`}, ${x.scaduto ? 'scadute il' : 'entro il'} ${x.scadenza.slice(8)}/${x.scadenza.slice(5, 7)}/${anno}`)
        : null,
    });
  });
  XLSX.utils.book_append_sheet(wb, foglio(XLSX, sit, [44, 11, 11, 11, 44, 30, 8]), 'Situazione personale');

  // ---------- Regole Regione: come il file (B etichetta, C valore del primo periodo con le celle con nome, D nota);
  // i periodi successivi nelle colonne F, G, … con la data di inizio in riga 3.
  const cellaDi = { RL_INIZIO: 4, RL_FINE_LG: 5, RL_FINE_VEN: 6, RL_ORE_LG: 7, RL_ORE_VEN: 8, RL_PAUSA_MIN: 9,
    RL_SOGLIA_PAUSA: 10, RL_INGRESSO: 11, RL_FINE_OBB_MATT: 12, RL_FINE_CENTRALE: 13, RL_FINE_OBB_POM: 14,
    RL_TICKET_ORE: 15, RL_TICKET_USCITA: 16, RL_TICKET_POST: 17, RL_PB_SERVIZIO: 27 };
  const [primo, ...altri] = storico.periodi;
  const rr = {
    B1: s(`Regole dell'orario (dal${primo.dal.slice(8)}/${primo.dal.slice(5, 7)}/${primo.dal.slice(0, 4)})`),
    B3: s('Parametro'), C3: s('Valore'), D3: s('Nota'),
  };
  if (altri.length) rr.F2 = s('Valide dal');
  const nomi = [];
  const cella = (p, v) => (p.tipo === 'si-no' ? b(v) : n(frazioneDaMinuti(v), p.tipo === 'ora' ? ORA : DURATA));
  for (const [nome, riga] of Object.entries(cellaDi)) {
    const p = PARAMETRI.find((x) => x.chiave === NOMI_REGOLE[nome]);
    rr[`B${riga}`] = s(p.etichetta);
    rr[`C${riga}`] = cella(p, primo.valori[p.chiave]);
    if (p.nota) rr[`D${riga}`] = s(p.nota);
    altri.forEach((per, i) => { rr[`${XLSX.utils.encode_col(5 + i)}${riga}`] = cella(p, per.valori[p.chiave]); });
    nomi.push({ Name: nome, Ref: `'Regole Regione'!$C$${riga}` });
  }
  altri.forEach((per, i) => { rr[`${XLSX.utils.encode_col(5 + i)}3`] = n(serialeDaIso(per.dal, true), 'dd/mm/yyyy'); });
  XLSX.utils.book_append_sheet(wb, foglio(XLSX, rr, [2, 40, 10, 44, 2, ...altri.map(() => 11)]), 'Regole Regione');

  wb.Workbook = { WBProps: { date1904: true }, Names: nomi };
  return wb;
}

/** Nome del file: cartellino-2026-12-04.xlsx */
export const nomeFileExcel = (oggi) => `cartellino-${oggi}.xlsx`;


