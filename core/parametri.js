// Parametri delle regole (SPEC §1) per la schermata Impostazioni: descrizioni, testi, coerenza.
import { DEFAULT_RULES } from '../engine.js';
import { formatOra, formatDurata } from './orario.js';
import { storicoDa, periodoDel } from './regole.js';
import { giorniDaCivile, civileDaGiorni } from './excel-date.js';

/** Un parametro per ogni regola del motore, nell'ordine e coi nomi di SPEC §1. */
export const PARAMETRI = [
  { chiave: 'inizioConteggio', gruppo: 'Finestra di conteggio', etichetta: 'Inizio conteggio', tipo: 'ora', nota: 'Le timbrature prima non contano' },
  { chiave: 'fineLunGio', gruppo: 'Finestra di conteggio', etichetta: 'Fine conteggio lun–gio', tipo: 'ora' },
  { chiave: 'fineVen', gruppo: 'Finestra di conteggio', etichetta: 'Fine conteggio venerdì', tipo: 'ora' },
  { chiave: 'dovuteLunGio', gruppo: 'Ore dovute', etichetta: 'Lunedì–giovedì', tipo: 'durata' },
  { chiave: 'dovuteVen', gruppo: 'Ore dovute', etichetta: 'Venerdì', tipo: 'durata' },
  { chiave: 'pausaMin', gruppo: 'Pausa', etichetta: 'Pausa minima', tipo: 'durata' },
  { chiave: 'sogliaPausa', gruppo: 'Pausa', etichetta: 'Soglia lavoro continuativo', tipo: 'durata', nota: 'Oltre, senza pausa timbrata, si scala la pausa minima' },
  { chiave: 'ingressoEntro', gruppo: 'Fasce orarie', etichetta: 'Ingresso entro', tipo: 'ora', nota: 'Fine fascia flessibile del mattino' },
  { chiave: 'fineObbMattina', gruppo: 'Fasce orarie', etichetta: 'Fine fascia obbligatoria mattina', tipo: 'ora' },
  { chiave: 'fineCentrale', gruppo: 'Fasce orarie', etichetta: 'Rientro entro', tipo: 'ora', nota: 'Fine fascia centrale flessibile' },
  { chiave: 'fineObbPomeriggio', gruppo: 'Fasce orarie', etichetta: 'Fine fascia obbligatoria pomeriggio', tipo: 'ora', nota: 'Lunedì–giovedì' },
  { chiave: 'ticketOreMin', gruppo: 'Ticket', etichetta: 'Ore minime', tipo: 'durata' },
  { chiave: 'ticketUscitaMin', gruppo: 'Ticket', etichetta: 'Uscita non prima delle', tipo: 'ora' },
  { chiave: 'ticketDopoPausaVen', gruppo: 'Ticket', etichetta: 'Venerdì: lavoro minimo dopo la pausa', tipo: 'durata' },
  { chiave: 'permessoBreveServizio', gruppo: 'Permessi', etichetta: 'Permesso breve conteggiato come servizio', tipo: 'si-no', nota: 'No = va recuperato, resta negativo nel saldo' },
];

const testo = (p, v) => (p.tipo === 'si-no' ? (v ? 'Sì' : 'No') : p.tipo === 'ora' ? formatOra(v) : formatDurata(v));

/** Parametri raggruppati con valore in testo e confronto con il valore del file Excel. */
export function statoParametri(regole) {
  const gruppi = [];
  for (const p of PARAMETRI) {
    if (gruppi.at(-1)?.gruppo !== p.gruppo) gruppi.push({ gruppo: p.gruppo, voci: [] });
    const v = regole[p.chiave];
    gruppi.at(-1).voci.push({
      ...p, valore: v, testo: testo(p, v),
      predefinito: DEFAULT_RULES[p.chiave], testoPredefinito: testo(p, DEFAULT_RULES[p.chiave]),
      modificato: v !== DEFAULT_RULES[p.chiave],
    });
  }
  return gruppi;
}

/** Avvisi (non bloccanti) su parametri incoerenti tra loro. */
export function controllaCoerenza(r) {
  const nome = (k) => PARAMETRI.find((p) => p.chiave === k).etichetta;
  const avvisi = [];
  const inOrdine = ['inizioConteggio', 'ingressoEntro', 'fineObbMattina', 'fineCentrale', 'fineObbPomeriggio', 'fineLunGio'];
  for (let i = 1; i < inOrdine.length; i++) {
    if (r[inOrdine[i]] <= r[inOrdine[i - 1]]) avvisi.push(`${nome(inOrdine[i])} deve venire dopo "${nome(inOrdine[i - 1])}".`);
  }
  if (r.fineVen <= r.fineObbMattina) avvisi.push(`${nome('fineVen')} deve venire dopo "${nome('fineObbMattina')}".`);
  if (r.pausaMin >= r.sogliaPausa) avvisi.push(`Pausa minima deve essere più breve della soglia di lavoro continuativo.`);
  if (r.dovuteLunGio > r.fineLunGio - r.inizioConteggio) avvisi.push('Le ore dovute lun–gio non stanno nella finestra di conteggio.');
  if (r.dovuteVen > r.fineVen - r.inizioConteggio) avvisi.push('Le ore dovute del venerdì non stanno nella finestra di conteggio.');
  return avvisi;
}

const due = (n) => String(n).padStart(2, '0');

/** Nome del file di backup con data e ora locali: cartellino-rl-backup-2026-12-04-2030.json */
export const nomeFileBackup = ({ oggi, adesso }) =>
  `cartellino-backup-${oggi}-${due(Math.floor(adesso / 60))}${due(adesso % 60)}.json`;

/**
 * Periodi delle regole per la schermata Impostazioni:
 * [{ dal, al (null = senza fine), testo ("dal 1/10/2026 al 13/12/2026"), inVigore (contiene oggi), primo }].
 */
export function statoPeriodi(storico, oggi) {
  const { periodi } = storicoDa(storico);
  const corta = (iso) => `${Number(iso.slice(8))}/${Number(iso.slice(5, 7))}/${iso.slice(0, 4)}`;
  const vigente = periodoDel(storico, oggi).dal;
  return periodi.map((p, i) => {
    const succ = periodi[i + 1];
    const al = succ ? giornoPrima(succ.dal) : null;
    return { dal: p.dal, al, testo: al ? `dal ${corta(p.dal)} al ${corta(al)}` : `dal ${corta(p.dal)}`, inVigore: p.dal === vigente, primo: i === 0 };
  });
}

function giornoPrima(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  const [a, b, c] = civileDaGiorni(giorniDaCivile(y, m, d) - 1);
  return `${a}-${String(b).padStart(2, '0')}-${String(c).padStart(2, '0')}`;
}
