// Fogli dal basso per inserire/modificare un'assenza e per impostare lo spettante annuo. Nessun calcolo qui.
import { html, useState } from '../vendor/preact-htm.js';
import { TIPOLOGIE, STATI, unitaDi, puoGiornataIntera, voceDaModulo, formatFerie, FERIE, FAMILIARI, FERIE_PRECEDENTE, leggiScadenza } from '../core/assenze.js';
import { formatDurata, leggiDurata } from '../core/orario.js';
import { Interruttore } from './componenti.js';

export function Velo({ titolo, onChiudi, children }) {
  return html`
    <div class="velo" onClick=${(e) => e.target === e.currentTarget && onChiudi()}>
      <div class="foglio foglio-lungo" role="dialog" aria-label=${titolo}>
        <div class="maniglia"></div>
        <h2>${titolo}</h2>
        ${children}
      </div>
    </div>`;
}

export function Segmenti({ valori, valore, onScegli, etichetta = (v) => v }) {
  return html`<div class="segmenti" role="radiogroup">
    ${valori.map((v) => html`<button key=${String(v)} role="radio" aria-checked=${v === valore ? 'true' : 'false'} onClick=${() => onScegli(v)}>${etichetta(v)}</button>`)}
  </div>`;
}

/** Campo durata h:mm con ±15 e ±1 minuti (si può anche scrivere: 0:45, 0.45, 0,45). */
export function CampoDurata({ minuti, onCambia }) {
  const [testo, setTesto] = useState(minuti ? formatDurata(minuti) : '');
  const imposta = (m) => { const v = Math.max(0, m); onCambia(v); setTesto(formatDurata(v)); };
  return html`
    <div class="campo-durata">
      <input class="campo grande tnum" inputmode="decimal" placeholder="0:00" value=${testo} aria-label="Ore (h:mm)"
        onInput=${(e) => { setTesto(e.currentTarget.value); const m = leggiDurata(e.currentTarget.value); onCambia(m); }} />
      <div class="regola-ora">
        <button class="btn secondario" onClick=${() => imposta((minuti || 0) - 15)}>−15</button>
        <button class="btn secondario" onClick=${() => imposta((minuti || 0) - 1)}>−1</button>
        <button class="btn secondario" onClick=${() => imposta((minuti || 0) + 1)}>+1</button>
        <button class="btn secondario" onClick=${() => imposta((minuti || 0) + 15)}>+15</button>
      </div>
    </div>`;
}

/**
 * Inserimento o modifica di un'assenza.
 * iniziale: voce esistente (con id) oppure { date }. onSalva(voce) restituisce true se salvata.
 */
export function FoglioAssenza({ iniziale, regole, onSalva, onElimina, onChiudi }) {
  const [m, setM] = useState({
    tipo: FERIE, intera: !iniziale.id, giorni: 1, stato: 'da inserire', nota: '', ...iniziale,
    ore: iniziale.ore ?? null,
  });
  const [errore, setErrore] = useState(null);
  const [confermaElimina, setConfermaElimina] = useState(false);
  const cambia = (campi) => { setM((x) => ({ ...x, ...campi })); setErrore(null); };
  const unita = unitaDi(m.tipo);
  const intera = puoGiornataIntera(m.tipo) && m.intera;

  const salva = async () => {
    try {
      const voce = voceDaModulo({ ...m, intera }, regole);
      if (await onSalva(voce)) onChiudi();
    } catch (e) { setErrore(e.message); }
  };

  return html`
    <${Velo} titolo=${iniziale.id ? 'Modifica assenza' : 'Nuova assenza'} onChiudi=${onChiudi}>
      <label class="campo-etichettato"><span class="lbl">Data</span>
        <input class="campo" type="date" value=${m.date} onInput=${(e) => cambia({ date: e.currentTarget.value })} /></label>
      <label class="campo-etichettato"><span class="lbl">Tipologia</span>
        <select class="campo" value=${m.tipo} onChange=${(e) => cambia({ tipo: e.currentTarget.value })}>
          ${TIPOLOGIE.map((t) => html`<option key=${t.tipo} value=${t.tipo}>${t.tipo.replace(/\s*\[(h|gg)\]$/, '')}</option>`)}
        </select></label>

      ${unita === 'giorni' && html`
        <${Segmenti} valori=${[1, 0.5]} valore=${m.giorni} onScegli=${(g) => cambia({ giorni: g })}
          etichetta=${(g) => (g === 1 ? 'Giornata intera' : 'Mezza giornata')} />`}
      ${puoGiornataIntera(m.tipo) && html`
        <div class="card" style="padding:2px 16px">
          <${Interruttore} acceso=${m.intera} etichetta="Giornata intera"
            dettaglio=${m.tipo === FAMILIARI ? 'copre il giorno, scala 6:00 dal monte ore' : 'copre il giorno con le ore dovute'}
            onCambia=${(v) => cambia({ intera: v })} />
        </div>`}
      ${unita === 'ore' && !intera && html`<${CampoDurata} minuti=${m.ore} onCambia=${(o) => cambia({ ore: o })} />`}

      <div class="campo-etichettato"><span class="lbl">Stato</span>
        <${Segmenti} valori=${STATI} valore=${m.stato} onScegli=${(st) => cambia({ stato: st })} /></div>
      <label class="campo-etichettato"><span class="lbl">Nota</span>
        <textarea class="campo" rows="2" value=${m.nota} onInput=${(e) => cambia({ nota: e.currentTarget.value })}></textarea></label>

      ${errore && html`<p class="errore-foglio" role="alert">${errore}</p>`}
      <div class="azioni">
        ${onElimina && (confermaElimina
          ? html`<button class="btn pericolo" onClick=${async () => { if (await onElimina()) onChiudi(); }}>Conferma elimina</button>`
          : html`<button class="btn pericolo" onClick=${() => setConfermaElimina(true)}>Elimina</button>`)}
        <button class="btn primario" onClick=${salva}>Salva</button>
      </div>
      <button class="btn secondario largo" onClick=${onChiudi}>Annulla</button>
    <//>`;
}

/** Spettante annuo di una tipologia (ore h:mm, anche oltre 24, oppure giorni). onSalva(valore|null) → true/false. */
export function FoglioSpettante({ residuo, anno, onSalva, onChiudi }) {
  const ore = residuo.unita === 'ore';
  const [testo, setTesto] = useState(residuo.spettante === null || (residuo.tipo === FERIE_PRECEDENTE && !residuo.manuale) ? '' : ore ? formatDurata(residuo.spettante) : String(residuo.spettante).replace('.', ','));
  const valore = testo.trim() === '' ? null : ore ? leggiDurata(testo) : (() => {
    const n = Number(testo.replace(',', '.')); return Number.isFinite(n) && n >= 0 && n * 2 === Math.round(n * 2) ? n : undefined;
  })();
  const valido = valore !== undefined && (valore === null || (ore ? valore !== null : true));
  return html`
    <${Velo} titolo=${`Spettante ${anno}: ${residuo.nome}`} onChiudi=${onChiudi}>
      <input class="campo grande tnum" inputmode="decimal" placeholder=${ore ? 'es. 232:00' : 'es. 4'} value=${testo}
        onInput=${(e) => setTesto(e.currentTarget.value)} aria-label="Spettante" />
      <p class="nota-foglio">${ore
        ? ((residuo.tipo === FERIE || residuo.tipo === FERIE_PRECEDENTE) && valore ? `= ${formatFerie(valore)} (giornata = 8 h)` : 'Ore e minuti, anche oltre 24 (es. 232:00 o 232,00)')
        : 'Giorni (anche 0,5)'}${testo.trim() === ''
          ? (residuo.tipo === FERIE_PRECEDENTE ? ' · vuoto = calcolato dal residuo dell\'anno prima' : ' · vuoto = non impostato') : ''}</p>
      ${residuo.tipo === FERIE_PRECEDENTE && html`<p class="nota-foglio">Di solito si calcola da solo dal residuo ferie dell'anno prima. Inseriscilo a mano solo se l'anno prima non è nell'app (es. il primo anno).</p>`}
      ${!valido && testo.trim() !== '' && html`<p class="errore-foglio" role="alert">Valore non valido</p>`}
      <button class="btn primario largo" disabled=${!valido} onClick=${async () => { if (await onSalva(valore)) onChiudi(); }}>Salva</button>
      <button class="btn secondario largo" onClick=${onChiudi}>Annulla</button>
    <//>`;
}

/** Scadenza delle ferie dell'anno precedente (giorno/mese, vale ogni anno). */
export function FoglioScadenza({ iniziale, onSalva, onChiudi }) {
  const [testo, setTesto] = useState(`${Number(iniziale.slice(3))}/${iniziale.slice(0, 2)}`);
  const valore = leggiScadenza(testo);
  return html`
    <${Velo} titolo="Scadenza ferie anno precedente" onChiudi=${onChiudi}>
      <input class="campo grande tnum" inputmode="numeric" placeholder="30/06" value=${testo}
        onInput=${(e) => setTesto(e.currentTarget.value)} aria-label="Giorno/mese" />
      <p class="nota-foglio">Giorno/mese dell'anno dopo, es. 30/06. Da verificare con l'ufficio del personale.</p>
      ${!valore && html`<p class="errore-foglio" role="alert">Data non valida (giorno/mese)</p>`}
      <button class="btn primario largo" disabled=${!valore} onClick=${async () => { if (await onSalva(valore)) onChiudi(); }}>Salva</button>
      <button class="btn secondario largo" onClick=${onChiudi}>Annulla</button>
    <//>`;
}
