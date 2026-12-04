// Elenco delle timbrature e foglio per aggiungerle/correggerle: condivisi da Oggi e dalla modifica di un giorno.
import { html, useState } from '../vendor/preact-htm.js';
import { formatOra } from '../core/orario.js';
import { FoglioOrario } from './componenti.js';

export function ElencoTimbrature({ timbrature, vuoto = 'Nessuna timbratura.', onTocca }) {
  return html`
    <section class="card elenco tnum" aria-label="Timbrature">
      ${timbrature.length === 0 && html`<p class="vuoto">${vuoto}</p>`}
      ${timbrature.map((t, i) => html`
        <button key=${i} class="riga" onClick=${() => onTocca(i, t)}>
          <span class="chiave">${t.etichetta}</span>
          <span><span class="valore">${formatOra(t.minuti)}</span><span class="freccia">›</span></span>
        </button>`)}
    </section>`;
}

/** Esegue un'azione sull'archivio, ricarica e mostra l'esito. Restituisce true se è andata a buon fine. */
export async function eseguiAzione(azione, messaggio, ricarica, avvisa) {
  try {
    await azione();
    await ricarica();
    if (messaggio) avvisa(messaggio);
    return true;
  } catch (e) {
    avvisa(e.message, true);
    return false;
  }
}

/**
 * Gestione del foglio orario per un giorno.
 * esegui(azione, messaggio) → true/false (vedi eseguiAzione); proposta = orario proposto per una nuova timbratura.
 * In caso di errore il foglio resta aperto.
 */
export function useFoglioTimbrature({ archivio, date, proposta, esegui, notaNuova }) {
  const [foglio, setFoglio] = useState(null);
  const chiudi = () => setFoglio(null);
  const fatto = async (azione, msg) => { if (await esegui(azione, msg)) chiudi(); };
  const elemento = foglio && html`
    <${FoglioOrario}
      key=${foglio.nuova ? 'nuova' : `t${foglio.indice}`}
      titolo=${foglio.nuova ? 'Nuova timbratura' : `Modifica: ${foglio.t.etichetta}`}
      iniziale=${foglio.nuova ? proposta : foglio.t.minuti}
      nota=${foglio.nuova ? notaNuova : null}
      conferma=${foglio.nuova ? 'Timbra' : 'Salva'}
      onConferma=${(m) => (foglio.nuova
        ? fatto(() => archivio.aggiungiTimbratura(date, m), `Timbratura ${formatOra(m)} salvata`)
        : fatto(() => archivio.modificaTimbratura(date, foglio.indice, m), `Corretta in ${formatOra(m)}`))}
      onElimina=${foglio.nuova ? null : () => fatto(() => archivio.eliminaTimbratura(date, foglio.indice), 'Timbratura eliminata')}
      onChiudi=${chiudi} />`;
  return {
    apriNuova: () => setFoglio({ nuova: true }),
    apriModifica: (indice, t) => setFoglio({ indice, t }),
    foglio: elemento,
  };
}
