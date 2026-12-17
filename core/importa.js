// Import dal file Excel (SPEC §9): lettura della cartella e regole di pulizia dei dati.
// La libreria SheetJS viene passata come parametro: il core resta puro e testabile in Node.
import { DEFAULT_RULES } from '../engine.js';
import { TIPOLOGIE, STATI, unitaDi, FERIE, FAMILIARI, FERIE_PRECEDENTE, SCADENZA_FERIE_PREDEFINITA, leggiScadenza } from './assenze.js';
import { DATA_INIZIO_REGOLE } from './regole.js';
import { formatDurata, leggiOra, dataCorta } from './orario.js';
import { isoDaSeriale, minutiDaFrazione } from './excel-date.js';
import { VERSIONE } from '../versione.js';

const SOLO_FESTA = /^\s*fest(a|ivo|ività)\s*\.?\s*$/i;
const PAROLE_ASSENZA = /^\s*(ferie|permess|malattia|festivit|visit|concors)/i;

/**
 * Nota del giorno da portare nell'app, oppure '' se non serve:
 * - "Festa" (il calendario festivo lo sa già);
 * - una nota che ripete un'assenza registrata nello stesso giorno (il registro è la fonte giusta).
 */
export function notaDaImportare(nota, date, registro) {
  const n = (nota || '').trim();
  if (!n || SOLO_FESTA.test(n)) return '';
  if (PAROLE_ASSENZA.test(n) && registro.some((a) => a.date === date)) return '';
  return n;
}

/** Stato dell'assenza scritto nella nota del registro: "da inserire", "inserita" o "autorizzata". */
export function statoDaNota(nota) {
  const n = (nota || '').toLowerCase();
  if (n.includes('da inserire')) return 'da inserire';
  if (/\binserit[aeio]\b/.test(n)) return 'inserita';
  if (/\bautorizzat[aeio]\b/.test(n)) return 'autorizzata';
  return 'da inserire';
}

// Parole che una nota "di ripetizione" può contenere: tipologia, stato, quantità, collegamenti.
const PAROLE_RIPETIZIONE = new RegExp('^(' + [
  'ferie', 'anno', 'corrente', 'permess[oi]', 'brev[ei]', 'motivi', 'familiari', 'festivit[aà]', 'soppress[ae]',
  'visit[ae]', 'terapi[ae]', 'esami', 'concorsi', 'malattia', 'aggiornament[oi]',
  'da', 'ed?', 'inserire', 'inserit[aeio]', 'autorizzare', 'autorizzat[aeio]', 'gg', 'h', 'min', 'giorn[oi]', 'ore',
  '\\d+([:.,]\\d+)?',
].join('|') + ')$', 'i');

/** true se la nota ripete soltanto tipologia, stato e quantità (nessun testo libero). */
export function soloRipetizione(nota) {
  const parole = nota.toLowerCase().split(/[^\p{L}\d:.,]+/u).map((w) => w.replace(/[.,]+$/, '')).filter(Boolean);
  return parole.length > 0 && parole.every((w) => PAROLE_RIPETIZIONE.test(w));
}

const QUANTITA_NOTA = [
  [/(\d+)\s*min\b/i, (r) => Number(r[1])],
  [/(\d{1,3})[:.](\d{2})\s*h\b/i, (r) => Number(r[1]) * 60 + Number(r[2])],
];

/**
 * Nota del registro da portare nell'app.
 * - Una nota che ripete solo tipologia e stato non si importa ("Ferie da inserire ed autorizzare").
 * - Se la nota indica una quantità diversa da quella registrata, si importa e si segnala.
 * - Una nota con testo libero (es. "visita oculistica dott. Rossi") resta.
 * Restituisce { nota, segnalazione }.
 */
export function notaRegistroDaImportare(nota, voce) {
  const n = (nota || '').trim();
  if (!n) return { nota: '', segnalazione: null };
  if (!soloRipetizione(n)) return { nota: n, segnalazione: null };
  if (voce.ore !== null && voce.ore !== undefined) {
    for (const [re, conv] of QUANTITA_NOTA) {
      const r = re.exec(n);
      if (r && conv(r) !== voce.ore) {
        return {
          nota: n,
          segnalazione: `${dataCorta(voce.date)}: la nota dice ${formatDurata(conv(r))} ("${n}"), il registro ${formatDurata(voce.ore)}.`,
        };
      }
    }
  }
  return { nota: '', segnalazione: null };
}

const MESI = ['gennaio', 'febbraio', 'marzo', 'aprile', 'maggio', 'giugno', 'luglio', 'agosto', 'settembre', 'ottobre', 'novembre', 'dicembre'];
const FOGLIO_MESE = new RegExp(`^(${MESI.join('|')})\\s+(\\d{4})$`, 'i');

/** Nomi delle celle del foglio "Regole Regione" → parametri del motore. */
export const NOMI_REGOLE = {
  RL_INIZIO: 'inizioConteggio', RL_FINE_LG: 'fineLunGio', RL_FINE_VEN: 'fineVen', RL_ORE_LG: 'dovuteLunGio',
  RL_ORE_VEN: 'dovuteVen', RL_PAUSA_MIN: 'pausaMin', RL_SOGLIA_PAUSA: 'sogliaPausa', RL_INGRESSO: 'ingressoEntro',
  RL_FINE_OBB_MATT: 'fineObbMattina', RL_FINE_CENTRALE: 'fineCentrale', RL_FINE_OBB_POM: 'fineObbPomeriggio',
  RL_TICKET_ORE: 'ticketOreMin', RL_TICKET_USCITA: 'ticketUscitaMin', RL_TICKET_POST: 'ticketDopoPausaVen',
  RL_PB_SERVIZIO: 'permessoBreveServizio',
};

const valore = (foglio, ref) => foglio?.[ref]?.v;
const siNo = (v) => v === true || (typeof v === 'string' && /^(s[iì]|vero|true|x)$/i.test(v.trim()));

/** Orario di una cella: numero (frazione di giorno) o testo "h:mm". null se vuota; undefined se illeggibile. */
function orarioCella(c) {
  if (!c || c.v === '' || c.v === null || c.v === undefined) return null;
  if (typeof c.v === 'number') return minutiDaFrazione(c.v % 1);
  const m = leggiOra(String(c.v));
  return m === null ? undefined : m;
}

/**
 * Legge la cartella Excel del cartellino (stessa struttura del file Excel originale o dell'export dell'app).
 * dati: ArrayBuffer/Uint8Array/Buffer. Restituisce { backup, rapporto }:
 * backup è nel formato di archivio.backup() (da passare a archivio.ripristina), rapporto riassume cosa è stato letto.
 */
export function leggiCartellaExcel(XLSX, dati) {
  let wb;
  try { wb = XLSX.read(dati instanceof ArrayBuffer ? new Uint8Array(dati) : dati, { type: 'array' }); }
  catch { throw new Error('Il file non è un file Excel leggibile'); }
  const date1904 = wb.Workbook?.WBProps?.date1904 === true;
  const segnalazioni = [];
  const mesi = wb.SheetNames.filter((n) => FOGLIO_MESE.test(n.trim()));
  if (mesi.length === 0) throw new Error('Nel file non ci sono fogli dei mesi (es. "Dicembre 2026")');
  if (!wb.Sheets['Registro assenze']) throw new Error('Nel file manca il foglio "Registro assenze"');

  // --- giorni dai fogli dei mesi (righe dalla 6: A data, B consolidato, C–F timbrature, K nota, O pausa forzata)
  const righe = [];
  for (const nome of mesi) {
    const f = wb.Sheets[nome];
    for (let r = 6; r < 6 + 40; r++) {
      const a = valore(f, `A${r}`);
      if (typeof a !== 'number') continue;
      const date = isoDaSeriale(a, date1904);
      const timbrature = [];
      for (const col of ['C', 'D', 'E', 'F']) {
        const m = orarioCella(f[`${col}${r}`]);
        if (m === undefined) segnalazioni.push(`${dataCorta(date)}: timbratura in ${col} non leggibile ("${valore(f, `${col}${r}`)}"), ignorata.`);
        else if (m !== null) timbrature.push(m);
      }
      righe.push({ date, timbrature, consolidato: siNo(valore(f, `B${r}`)), pausaForzata: siNo(valore(f, `O${r}`)), notaOriginale: String(valore(f, `K${r}`) ?? '') });
    }
  }
  const perData = new Map(righe.map((g) => [g.date, g]));

  // --- registro assenze (A data, B tipologia, C ore, D giorni, E note; F stato e G giornata intera se presenti)
  const reg = wb.Sheets['Registro assenze'];
  const conStato = valore(reg, 'F1') === 'Stato';
  const conIntera = valore(reg, 'G1') === 'Giornata intera';
  const assenze = [];
  let noteRegistroIgnorate = 0;
  for (let r = 2; r < 2000; r++) {
    const a = valore(reg, `A${r}`);
    if (typeof a !== 'number') { if (valore(reg, `B${r}`) === undefined) break; continue; }
    const date = isoDaSeriale(a, date1904);
    const tipo = String(valore(reg, `B${r}`) ?? '').trim();
    const unita = unitaDi(tipo);
    if (!unita) { segnalazioni.push(`${dataCorta(date)}: tipologia sconosciuta "${tipo}", assenza ignorata.`); continue; }
    const c = valore(reg, `C${r}`), d = valore(reg, `D${r}`);
    const voce = { id: `imp-${date}-${r}`, date, tipo, ore: null, giorni: null };
    if (unita === 'ore') voce.ore = typeof c === 'number' ? minutiDaFrazione(c) : null;
    else voce.giorni = typeof d === 'number' ? d : 1;
    if (unita === 'ore' && !voce.ore) { segnalazioni.push(`${dataCorta(date)}: ${tipo} senza ore, assenza ignorata.`); continue; }
    const notaE = String(valore(reg, `E${r}`) ?? '');
    const statoF = conStato ? String(valore(reg, `F${r}`) ?? '') : null;
    voce.stato = STATI.includes(statoF) ? statoF : statoDaNota(notaE);
    const g = perData.get(date);
    voce.intera = conIntera ? siNo(valore(reg, `G${r}`))
      : [FERIE, FAMILIARI].includes(tipo) && (!g || g.timbrature.length === 0);
    if (conStato) voce.nota = notaE.trim();
    else {
      const { nota, segnalazione } = notaRegistroDaImportare(notaE, voce);
      voce.nota = nota;
      if (segnalazione) segnalazioni.push(segnalazione);
      if (notaE.trim() && !nota) noteRegistroIgnorate++;
    }
    assenze.push(voce);
  }

  // --- note dei giorni (dopo il registro: servono le sue date)
  let noteGiorniIgnorate = 0;
  const giorni = righe.map(({ notaOriginale, ...g }) => {
    const nota = notaDaImportare(notaOriginale, g.date, assenze);
    if (notaOriginale.trim() && !nota) noteGiorniIgnorate++;
    return { ...g, nota };
  }).filter((g) => g.timbrature.length || g.consolidato || g.pausaForzata || g.nota);

  // --- missioni (foglio "Missioni", presente solo nei file esportati dall'app; SPEC §13)
  let missioni = 0;
  const fm = wb.Sheets['Missioni'];
  for (let r = 2; fm && r < 2000; r++) {
    const a = valore(fm, `A${r}`);
    if (typeof a !== 'number') { if (valore(fm, `B${r}`) === undefined) break; continue; }
    const date = isoDaSeriale(a, date1904);
    const inizio = orarioCella(fm[`B${r}`]), fine = orarioCella(fm[`C${r}`]);
    const viaggio = orarioCella(fm[`D${r}`]) ?? 0; // vuoto = nessun viaggio
    if (typeof inizio !== 'number' || typeof fine !== 'number' || fine <= inizio || viaggio > fine - inizio) {
      segnalazioni.push(`${dataCorta(date)}: missione con orari non validi, ignorata.`);
      continue;
    }
    const missione = { inizio, fine, viaggio, sedeRL: siNo(valore(fm, `E${r}`)) };
    if (valore(fm, 'I1') === 'Nota spese consegnata' && siNo(valore(fm, `I${r}`))) missione.notaSpese = true;
    const g = giorni.find((x) => x.date === date);
    if (g) g.missione = missione;
    else giorni.push({ date, timbrature: [], consolidato: false, pausaForzata: false, nota: '', missione });
    missioni++;
  }
  giorni.sort((a, z) => (a.date < z.date ? -1 : a.date > z.date ? 1 : 0));

  // --- spettanti dal foglio "Situazione personale" (anno: cella G1 se presente, altrimenti l'anno dei mesi)
  const anni = mesi.map((n) => Number(FOGLIO_MESE.exec(n.trim())[2]));
  const sit = wb.Sheets['Situazione personale'];
  const anno = String(typeof valore(sit, 'G1') === 'number' ? valore(sit, 'G1') : Math.min(...anni));
  const voci = {};
  for (let r = 2; sit && r < 40; r++) {
    const nome = String(valore(sit, `A${r}`) ?? '').trim();
    const tipo = nome === FERIE_PRECEDENTE ? { tipo: nome, unita: 'ore' } : TIPOLOGIE.find((t) => t.tipo === nome);
    const b = valore(sit, `B${r}`);
    if (!tipo || typeof b !== 'number') continue;
    voci[tipo.tipo] = tipo.unita === 'ore' ? minutiDaFrazione(b) : b;
  }
  const scadenzaFerie = valore(sit, 'F3') === 'Scadenza ferie anno precedente'
    ? leggiScadenza(String(valore(sit, 'G3') ?? '')) ?? SCADENZA_FERIE_PREDEFINITA : SCADENZA_FERIE_PREDEFINITA;

  // --- regole: celle con nome del foglio "Regole Regione" (primo periodo, dal 1/10/2026);
  // periodi successivi (export dell'app) nelle colonne F, G, … con la data di inizio in riga 3.
  const regole = { ...DEFAULT_RULES };
  const diverse = [];
  const altri = [];
  const leggiValore = (chiave, v) => (typeof DEFAULT_RULES[chiave] === 'boolean' ? siNo(v) : minutiDaFrazione(v));
  for (const n of wb.Workbook?.Names ?? []) {
    const chiave = NOMI_REGOLE[n.Name];
    if (!chiave || n.Sheet !== undefined) continue;
    const [nomeFoglio, ref] = n.Ref.replace(/\$/g, '').split('!');
    const foglioR = wb.Sheets[nomeFoglio.replace(/^'|'$/g, '')];
    const v = valore(foglioR, ref);
    if (v === undefined) continue;
    regole[chiave] = leggiValore(chiave, v);
    if (regole[chiave] !== DEFAULT_RULES[chiave]) diverse.push(chiave);
    const riga = ref.replace(/^[A-Z]+/, '');
    for (let c = 5; c < 40; c++) {
      const col = XLSX.utils.encode_col(c);
      const inizio = valore(foglioR, `${col}3`);
      if (typeof inizio !== 'number') break;
      const dal = isoDaSeriale(inizio, date1904);
      let per = altri.find((p) => p.dal === dal);
      if (!per) altri.push(per = { dal, valori: { ...DEFAULT_RULES } });
      const w = valore(foglioR, `${col}${riga}`);
      if (w !== undefined) per.valori[chiave] = leggiValore(chiave, w);
    }
  }
  const storico = { periodi: [{ dal: DATA_INIZIO_REGOLE, valori: regole }, ...altri] };

  const date = [...giorni.map((g) => g.date), ...assenze.map((a) => a.date)].sort();
  return {
    backup: {
      app: 'cartellino', formato: 2, versioneApp: VERSIONE, creato: null,
      giorni, assenze, impostazioni: { regole: storico, spettanti: Object.keys(voci).length ? { [anno]: voci } : {}, scadenzaFerie },
    },
    rapporto: {
      mesi, giorni: giorni.length, assenze: assenze.length, missioni, dal: date[0] ?? null, al: date.at(-1) ?? null,
      anno, spettanti: voci, regoleDiverse: diverse, periodiRegole: storico.periodi.length, scadenzaFerie, noteGiorniIgnorate, noteRegistroIgnorate, segnalazioni,
      calendario1904: date1904,
    },
  };
}
