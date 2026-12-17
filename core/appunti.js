// Appunti (SPEC §11): segnalazioni, idee e domande per l'ufficio. Logica pura, nessun accesso all'archivio.
import { dataCorta } from './orario.js';

/** Tipi di appunto, nell'ordine in cui si mostrano e si copiano. */
export const TIPI_APPUNTO = [
  { tipo: 'non-funziona', nome: 'Non funziona' },
  { tipo: 'idea', nome: 'Idea' },
  { tipo: 'ufficio', nome: "Da chiedere all'ufficio" },
  { tipo: 'promemoria', nome: 'Promemoria' }, // es. scheda spese missione (SPEC §13)
];
export const STATI_APPUNTO = ['aperto', 'risolto'];
export const nomeTipo = (tipo) => TIPI_APPUNTO.find((t) => t.tipo === tipo)?.nome ?? tipo;

/**
 * Punti aperti della SPEC §7, precaricati alla prima apertura.
 * Fanno parte dell'app pubblicata: niente dati personali (date, saldi, nomi).
 */
export const PUNTI_UFFICIO = [
  'Timbrature prima delle 8:00: davvero non sono conteggiate?',
  'Venerdì: la soglia delle 6 ore e la pausa valgono anche quando si esce alle 13:31?',
  'Permesso breve: va recuperato oppure conta come servizio?',
  'Saldo progressivo: si riporta al mese successivo o riparte da zero ogni mese? Con quali limiti?',
  'Permesso breve con nota e registro diversi (es. nota "172 min" = 2:52, registro 2:59): quale valore vale?',
  'Mezza giornata (0,5 gg): vale metà delle ore dovute del giorno (4:00 lun–gio, 2:00 ven) e il resto va lavorato?',
  "Ferie dell'anno precedente: in che data scadono (oggi impostato 30/06)? Sempre la stessa data o dipende dal motivo del rinvio?",
];

/** Appunti precaricati (senza id): data, ora e versione del momento in cui si creano. */
export function appuntiIniziali({ data, ora, versione }) {
  return PUNTI_UFFICIO.map((testo) => ({ tipo: 'ufficio', testo, data, ora, versione, stato: 'aperto' }));
}

/** Numero progressivo per un appunto nuovo: uno in più del più alto già usato. */
export function prossimoNumero(lista) {
  return lista.reduce((m, a) => Math.max(m, a.n ?? 0), 0) + 1;
}

const due = (n) => String(n).padStart(2, '0');
const quando = (a) => `${a.data} ${a.ora === null ? '' : String(a.ora).padStart(4, '0')} ${String(a.n ?? 0).padStart(6, '0')}`;

/** In ordine di scrittura, dal più vecchio (data, ora, poi numero progressivo n). */
export function ordinaAppunti(lista) {
  return [...lista].sort((a, b) => (quando(a) < quando(b) ? -1 : quando(a) > quando(b) ? 1 : 0));
}

/** Data e versione di un appunto, es. "4/12/2026 9:05 · v0.3.0". */
export function etichettaAppunto(a) {
  const ora = a.ora === null ? '' : ` ${Math.floor(a.ora / 60)}:${due(a.ora % 60)}`;
  return `${dataCorta(a.data)}${ora} · v${a.versione}`;
}

/** Stato della schermata: conteggi per filtro e appunti filtrati, raggruppati per tipo. */
export function statoAppunti(lista, filtro = 'aperto') {
  const conteggi = { aperto: 0, risolto: 0, tutti: lista.length };
  for (const a of lista) conteggi[a.stato]++;
  const scelti = filtro === 'tutti' ? lista : lista.filter((a) => a.stato === filtro);
  const gruppi = TIPI_APPUNTO
    .map(({ tipo, nome }) => ({ tipo, nome, appunti: ordinaAppunti(scelti.filter((a) => a.tipo === tipo)) }))
    .filter((g) => g.appunti.length > 0);
  return { conteggi, gruppi };
}

/**
 * Testo da incollare in Claude Code: solo gli appunti aperti, raggruppati per tipo, con data e versione.
 * oggi: 'YYYY-MM-DD', versione: versione attuale dell'app.
 */
export function testoPerClaude(lista, { oggi, versione }) {
  const { conteggi, gruppi } = statoAppunti(lista, 'aperto');
  const righe = [
    `Appunti dall'app Cartellino (versione ${versione}, copiati il ${dataCorta(oggi)})`,
    `${conteggi.aperto} ${conteggi.aperto === 1 ? 'appunto aperto' : 'appunti aperti'}.`,
  ];
  for (const g of gruppi) {
    righe.push('', `## ${g.nome} (${g.appunti.length})`);
    for (const a of g.appunti) {
      const [prima, ...altre] = a.testo.trim().split(/\r?\n/);
      righe.push(`- [${etichettaAppunto(a)}] ${prima}`, ...altre.map((r) => `  ${r}`));
    }
  }
  if (gruppi.length === 0) righe.push('', 'Nessun appunto aperto.');
  return `${righe.join('\n')}\n`;
}
