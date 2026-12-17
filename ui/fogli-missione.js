// Foglio dal basso per registrare o modificare la missione di un giorno (SPEC §13). Nessun calcolo qui:
// durate, ticket e nota del pasto vengono da core/missione.js.
import { html, useState } from '../vendor/preact-htm.js';
import { riepilogoMissione } from '../core/missione.js';
import { formatDurata, formatOraCampo, leggiOra } from '../core/orario.js';
import { Interruttore } from './componenti.js';
import { Velo, CampoDurata } from './fogli-assenze.js';

/** Campo ora (hh:mm) con etichetta. */
function CampoOra({ etichetta, minuti, onCambia }) {
  return html`
    <label class="campo-etichettato"><span class="lbl">${etichetta}</span>
      <input class="campo tnum" type="time" value=${formatOraCampo(minuti)}
        onInput=${(e) => { const m = leggiOra(e.currentTarget.value); if (m !== null) onCambia(m); }} /></label>`;
}

/**
 * iniziale: missione esistente { inizio, fine, viaggio, sedeRL } oppure null per una nuova.
 * onSalva(missione) → true se salvata; onElimina() solo per una missione esistente.
 */
export function FoglioMissione({ iniziale, onSalva, onElimina, onChiudi }) {
  const [m, setM] = useState(iniziale ?? { inizio: 480, fine: 720, viaggio: 0, sedeRL: false });
  const [confermaElimina, setConfermaElimina] = useState(false);
  const cambia = (campi) => setM((x) => ({ ...x, ...campi }));
  const durata = m.fine - m.inizio;
  const valida = durata > 0 && m.viaggio <= durata;
  const r = valida ? riepilogoMissione(m) : null;

  return html`
    <${Velo} titolo=${iniziale ? 'Modifica missione' : 'Nuova missione'} onChiudi=${onChiudi}>
      <${CampoOra} etichetta="Inizio" minuti=${m.inizio} onCambia=${(v) => cambia({ inizio: v })} />
      <${CampoOra} etichetta="Fine" minuti=${m.fine} onCambia=${(v) => cambia({ fine: v })} />
      <div class="campo-etichettato"><span class="lbl">Di cui ore di viaggio</span>
        <${CampoDurata} minuti=${m.viaggio} onCambia=${(v) => cambia({ viaggio: v ?? 0 })} /></div>
      <div class="card" style="padding:2px 16px">
        <${Interruttore} acceso=${m.sedeRL} etichetta="Sede RL / PoliS / funzioni ispettive"
          dettaglio="il viaggio conta per intero" onCambia=${(v) => cambia({ sedeRL: v })} />
      </div>

      <div class="card" style="padding:2px 16px">
        <${Interruttore} acceso=${m.notaSpese === true} etichetta="Nota spese consegnata"
          dettaglio="toglie il promemoria negli Appunti" onCambia=${(v) => cambia({ notaSpese: v })} />
      </div>

      ${r
        ? html`<p class="nota-foglio tnum">Durata ${formatDurata(r.totale)} · attività ${formatDurata(r.attivita)} · viaggio ${formatDurata(r.viaggio)}</p>
            <ul class="avvisi"><li>${r.notaPasto}</li></ul>`
        : html`<p class="errore-foglio" role="alert">${durata <= 0 ? 'La fine deve essere dopo l\'inizio.' : 'Il viaggio non può superare la durata della missione.'}</p>`}

      <div class="azioni">
        ${onElimina && (confermaElimina
          ? html`<button class="btn pericolo" onClick=${async () => { if (await onElimina()) onChiudi(); }}>Conferma elimina</button>`
          : html`<button class="btn pericolo" onClick=${() => setConfermaElimina(true)}>Elimina</button>`)}
        <button class="btn primario" disabled=${!valida} onClick=${async () => { if (await onSalva(m)) onChiudi(); }}>Salva</button>
      </div>
      <button class="btn secondario largo" onClick=${onChiudi}>Annulla</button>
    <//>`;
}
