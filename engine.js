// Motore di calcolo del cartellino – regole dell'orario in vigore dal 1° ottobre 2026.
// Tutti gli orari e le durate sono in MINUTI interi (es. 8:11 = 491).
// Replica fedelmente le formule del file Excel originale del cartellino (colonne G–N).

export const DEFAULT_RULES = {
  inizioConteggio: 480,      // 08:00  RL_INIZIO
  fineLunGio: 1140,          // 19:00  RL_FINE_LG
  fineVen: 1020,             // 17:00  RL_FINE_VEN
  dovuteLunGio: 480,         // 8:00   RL_ORE_LG
  dovuteVen: 240,            // 4:00   RL_ORE_VEN
  pausaMin: 30,              // 0:30   RL_PAUSA_MIN
  sogliaPausa: 360,          // 6:00   RL_SOGLIA_PAUSA
  ingressoEntro: 570,        // 09:30  RL_INGRESSO
  fineObbMattina: 750,       // 12:30  RL_FINE_OBB_MATT
  fineCentrale: 870,         // 14:30  RL_FINE_CENTRALE
  fineObbPomeriggio: 990,    // 16:30  RL_FINE_OBB_POM
  ticketOreMin: 210,         // 3:30   RL_TICKET_ORE
  ticketUscitaMin: 811,      // 13:31  RL_TICKET_USCITA
  ticketDopoPausaVen: 31,    // 0:31   RL_TICKET_POST
  permessoBreveServizio: false, //     RL_PB_SERVIZIO
};

export const PERMESSO_BREVE = 'Permesso breve [h]';

/** Giorno ISO: 1 = lunedì … 7 = domenica (come WEEKDAY(x;2) di Excel). */
export function isoWeekday(dateStr) {
  const [y, m, d] = dateStr.split('-').map(Number);
  const wd = new Date(Date.UTC(y, m - 1, d)).getUTCDay();
  return wd === 0 ? 7 : wd;
}

const has = (v) => typeof v === 'number' && Number.isFinite(v);

/**
 * Timbrature in formato colonne: [entrataMattina, uscitaMattina, entrataPomeriggio, uscitaFinale]
 * (C, D, E, F). Celle vuote = null.
 */
export function validatePunches(p) {
  const [c, d, e, f] = p;
  const vals = p.filter(has);
  const inRange = vals.every((v) => v >= 0 && v < 1440);
  const notNum = p.some((v) => v !== null && v !== undefined && !has(v));
  const gt = (a, b) => !(has(a) && has(b)) || b > a;   // b dopo a
  const ge = (a, b) => !(has(a) && has(b)) || b >= a;
  const sequenza = gt(c, d) && gt(c, e) && gt(c, f) && ge(d, e) && gt(d, f) && gt(e, f);
  const completa = has(c) && (has(d) || has(f));
  return { formato: !notNum && inRange, sequenza, completa, valida: !notNum && inRange && sequenza && completa };
}

/** Converte una lista di timbrature in ordine cronologico nelle 4 colonne C–F. */
export function punchesToColumns(list) {
  const t = [...list].filter(has).sort((a, b) => a - b);
  if (t.length === 0) return [null, null, null, null];
  if (t.length === 1) return [t[0], null, null, null];
  if (t.length === 2) return [t[0], null, null, t[1]];
  if (t.length === 3) return [t[0], t[1], t[2], null];
  return [t[0], t[1], t[2], t[t.length - 1]];
}

function absencesOf(date, registro) {
  return registro.filter((a) => a.date === date);
}

/**
 * Calcola una giornata.
 * day = { date:'YYYY-MM-DD', punches:[C,D,E,F], note:string|null, pausaForzata:bool, festivo:bool }
 * registro = [{ date, tipo, ore (minuti|null), giorni (number|null), intera:bool }]
 * festivo: giorno festivo (SPEC §6) → 0 ore dovute. intera: assenza a giornata intera → giornata coperta.
 */
export function computeDay(day, registro = [], rules = DEFAULT_RULES) {
  const R = rules;
  const [c, d, e, f] = day.punches;
  const wd = isoWeekday(day.date);
  const venerdi = wd === 5;
  const lunGio = wd < 5;
  const note = (day.note || '').toLowerCase();
  const assenzaNote = note.includes('ferie') || note.includes('malattia');
  const abs = absencesOf(day.date, registro);
  const assenzaGiorni = abs.some((a) => (a.giorni || 0) > 0 || a.intera === true);
  const n = [c, d, e, f].filter(has).length;
  const v = validatePunches(day.punches);
  const uscita = has(f) ? f : d;
  const fine = venerdi ? R.fineVen : R.fineLunGio;

  // I – ore dovute
  const dovute = wd > 5 || day.festivo === true ? 0 : venerdi ? R.dovuteVen : R.dovuteLunGio;

  // G – ore effettuate (lordo, senza finestre né pause)
  let effettuate = 0;
  if (v.valida) effettuate = n === 4 ? (d - c) + (f - e) : uscita - c;

  // Finestra conteggiabile senza pausa timbrata
  const span = v.valida ? Math.max(0, Math.min(uscita, fine) - Math.max(c, R.inizioConteggio)) : 0;
  const pausaMensaTicket = lunGio && uscita >= R.ticketUscitaMin && span - R.pausaMin >= R.ticketOreMin;

  // H – ore conteggiate
  let conteggiate;
  if (assenzaNote || assenzaGiorni) {
    conteggiate = dovute;
  } else {
    let base = 0;
    if (v.valida) {
      if (n === 4) {
        base = Math.max(0, Math.min(d, fine) - Math.max(c, R.inizioConteggio))
             + Math.max(0, Math.min(f, fine) - Math.max(e, R.inizioConteggio))
             - Math.max(0, R.pausaMin - (e - d));
      } else {
        const scala = span > R.sogliaPausa || day.pausaForzata === true || pausaMensaTicket;
        base = span - (scala ? R.pausaMin : 0);
      }
      base = Math.max(0, base);
    }
    const oreAssenze = abs.filter((a) => a.tipo !== PERMESSO_BREVE).reduce((s, a) => s + (a.ore || 0), 0);
    const oreBrevi = R.permessoBreveServizio
      ? abs.filter((a) => a.tipo === PERMESSO_BREVE).reduce((s, a) => s + (a.ore || 0), 0) : 0;
    conteggiate = base + oreAssenze + oreBrevi;
  }

  // J – saldo del giorno
  const saldo = conteggiate - dovute;

  // L – ticket
  let ticket = 0;
  if (!assenzaNote && v.valida) {
    if (venerdi) {
      if (n === 4) ticket = f - Math.max(e, d + R.pausaMin) >= R.ticketDopoPausaVen ? 1 : 0;
      else ticket = day.pausaForzata === true && uscita >= R.ticketUscitaMin ? 1 : 0;
    } else {
      ticket = conteggiate >= R.ticketOreMin && uscita >= R.ticketUscitaMin ? 1 : 0;
    }
  }

  return { effettuate, conteggiate, dovute, saldo, ticket, avvisi: warnings(day, v, n, wd, span, pausaMensaTicket, assenzaNote, R) };
}

// N – avvisi (stessi testi del file Excel)
function warnings(day, v, n, wd, span, pausaMensaTicket, assenzaNote, R) {
  const [c, d, e, f] = day.punches;
  const venerdi = wd === 5;
  if (assenzaNote || [c, d, e, f].every((x) => x === null || x === undefined || x === '')) return '';
  if (!v.formato) return 'Formato orario non valido: usare hh:mm. ';
  if (!has(c)) return "Manca l'ingresso. ";
  if (!v.sequenza) return 'Orari non in sequenza: controllare le timbrature. ';
  let s = '';
  if (c > R.ingressoEntro) s += 'Ingresso oltre fascia flessibile. ';
  if (c < R.inizioConteggio) s += 'Ingresso prima delle 8:00: minuti non conteggiati. ';
  const nDF = [d, e, f].filter(has).length;
  if (nDF === 0) return s;
  if (has(d) && has(e) && !has(f)) return s + "Manca l'uscita finale (giornata in corso?). ";
  if (!v.completa) return s + 'Timbrature incomplete. ';
  const uscita = has(f) ? f : d;
  if (nDF === 2 || (nDF === 1 && has(e))) s += 'Timbrature incomplete. ';
  if (n === 4) {
    if (d < R.fineObbMattina) s += 'Pausa iniziata in fascia obbligatoria. ';
    if (!venerdi && e > R.fineCentrale) s += 'Rientro dopo la fascia centrale. ';
    if (e - d < R.pausaMin) s += 'Pausa inferiore a 30 min: considerati 30 min. ';
  }
  if (uscita < (venerdi ? R.fineObbMattina : R.fineObbPomeriggio)) s += 'Uscita in fascia obbligatoria. ';
  if (uscita > (venerdi ? R.fineVen : R.fineLunGio)) s += 'Uscita oltre fine finestra: minuti non conteggiati. ';
  if (venerdi) {
    if (n === 4) {
      s += f - Math.max(e, d + R.pausaMin) >= R.ticketDopoPausaVen
        ? 'Pausa timbrata: ticket accreditato.' : 'Meno di 30 min di lavoro dopo la pausa: ticket non spettante. ';
    } else if (day.pausaForzata === true) {
      s += uscita >= R.ticketUscitaMin
        ? 'Pausa forzata: scalati 30 min, ticket accreditato.' : 'Pausa forzata con uscita prima delle 13:31: ticket non spettante. ';
    } else {
      if (span > R.sogliaPausa) s += 'Superate 6 h senza pausa: scalati 30 min. ';
      if (uscita >= R.ticketUscitaMin) s += 'Ticket venerdì: fare richiesta su applicativo (pausa forzata).';
    }
  } else if (n < 4 && span <= R.sogliaPausa && pausaMensaTicket) {
    s += 'Ticket: scalati 30 min di pausa mensa (uscita dopo le 13:30). ';
  }
  return s;
}

/** Saldo progressivo del mese: somma dei saldi dei soli giorni consolidati. */
export function computeMonth(days, registro = [], rules = DEFAULT_RULES) {
  let progressivo = 0;
  return days.map((day) => {
    const r = computeDay(day, registro, rules);
    if (day.consolidato) progressivo += r.saldo;
    return { ...r, progressivo: day.consolidato ? progressivo : null };
  });
}

/**
 * Ora di uscita minima per chiudere la giornata a saldo zero.
 * Senza pausa timbrata prova [C, -, -, U]; con uscita pausa e rientro prova [C, D, E, U].
 * null se manca l'entrata o se il giorno ha 0 ore dovute (weekend, festivo).
 */
export function uscitaPerPareggio(day, registro = [], rules = DEFAULT_RULES) {
  const [c, d, e] = day.punches;
  if (!has(c)) return null;
  const conPausa = has(d) && has(e) && e >= d && d > c;
  const ultima = conPausa ? e : c;
  for (let u = ultima + 1; u < 1440; u++) {
    const punches = conPausa ? [c, d, e, u] : [c, null, null, u];
    const r = computeDay({ ...day, punches }, registro, rules);
    if (r.dovute === 0) return null;
    if (r.saldo >= 0) return u;
  }
  return null;
}

export const fmt = (m) => {
  if (m === null || m === undefined) return '';
  const s = m < 0 ? '-' : '';
  const a = Math.abs(m);
  return `${s}${Math.floor(a / 60)}:${String(a % 60).padStart(2, '0')}`;
};
