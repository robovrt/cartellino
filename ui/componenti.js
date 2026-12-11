// Componenti riutilizzabili dell'interfaccia. Solo visualizzazione: nessun calcolo del cartellino.
import { html, useState, useEffect } from '../vendor/preact-htm.js';
import { formatOraCampo, leggiOra } from '../core/orario.js';
import { Icona } from './icone.js';

/** Posizione in % sull'asse della giornata (geometria del disegno, non un calcolo orario). */
const pos = (m, inizio, fine) => `${(Math.min(Math.max(m, inizio), fine) - inizio) / (fine - inizio) * 100}%`;

export function BarraGiornata({ barra, ok }) {
  const { inizio, fine } = barra;
  const tratto = ([a, b], cls, k) => html`<div key=${k} class=${cls} style=${{ left: pos(a, inizio, fine), width: `calc(${pos(b, inizio, fine)} - ${pos(a, inizio, fine)})` }}></div>`;
  const ore = [];
  for (let h = Math.ceil(inizio / 60); h * 60 <= fine; h += 2) ore.push(h);
  if (ore.at(-1) * 60 !== fine) ore.push(fine / 60);
  return html`
    <div class=${`giornata ${ok ? 'ok' : ''}`} aria-hidden="true">
      <div class="traccia">
        ${barra.fasce.map((f, i) => tratto(f, 'fascia', `f${i}`))}
        ${barra.fineConteggio < fine && html`<div class="oltre" style=${{ left: pos(barra.fineConteggio, inizio, fine) }}></div>`}
        ${barra.lavoro.map((l, i) => tratto(l, 'lavoro', `l${i}`))}
        ${barra.pareggio !== null && html`<div class="meta" style=${{ left: pos(barra.pareggio, inizio, fine) }}></div>`}
        ${barra.adesso !== null && barra.adesso >= inizio && barra.adesso <= fine && html`<div class="ora" style=${{ left: pos(barra.adesso, inizio, fine) }}></div>`}
      </div>
      <div class="tacche tnum">${ore.map((h) => html`<span key=${h} style=${{ left: pos(h * 60, inizio, fine) }}>${h}</span>`)}</div>
      <div class="legenda">
        <span><i style="background:var(--fascia-1)"></i>obbligatoria</span>
        <span><i style=${{ background: ok ? 'var(--pos)' : 'var(--blu-chiaro)' }}></i>lavorato</span>
        ${barra.adesso !== null && html`<span><i style="background:var(--adesso);border-radius:50%"></i>adesso</span>`}
      </div>
    </div>`;
}

export function Interruttore({ acceso, etichetta, dettaglio, onCambia }) {
  return html`
    <button class="interruttore" role="switch" aria-checked=${acceso ? 'true' : 'false'} onClick=${() => onCambia(!acceso)}>
      <span>${etichetta}${dettaglio && html`<br /><span class="sec">${dettaglio}</span>`}</span>
      <span class="pista"></span>
    </button>`;
}

/**
 * Foglio dal basso per scegliere un orario al minuto.
 * Propone `iniziale`; ±1 e ±10 minuti, oppure si scrive l'ora direttamente.
 */
export function FoglioOrario({ titolo, iniziale, nota, conferma = 'Salva', onConferma, onElimina, onPredefinito, etichettaPredefinito, onChiudi }) {
  const [m, setM] = useState(iniziale);
  const [testo, setTesto] = useState(formatOraCampo(iniziale));
  useEffect(() => { setTesto(formatOraCampo(m)); }, [m]);
  const sposta = (d) => setM((x) => (x + d + 1440) % 1440);
  const scritto = (v) => { setTesto(v); const r = leggiOra(v); if (r !== null) setM(r); };
  const [confermaElimina, setConfermaElimina] = useState(false);
  return html`
    <div class="velo" onClick=${(e) => e.target === e.currentTarget && onChiudi()}>
      <div class="foglio" role="dialog" aria-label=${titolo}>
        <div class="maniglia"></div>
        <h2>${titolo}</h2>
        <input class="campo-ora" type="time" value=${testo} aria-label="Orario"
          onInput=${(e) => scritto(e.currentTarget.value)} />
        ${nota && html`<p class="nota-foglio">${nota}</p>`}
        <div class="regola-ora">
          <button class="btn secondario tnum" onClick=${() => sposta(-10)}>−10</button>
          <button class="btn secondario tnum" onClick=${() => sposta(-1)}>−1</button>
          <button class="btn secondario tnum" onClick=${() => sposta(1)}>+1</button>
          <button class="btn secondario tnum" onClick=${() => sposta(10)}>+10</button>
        </div>
        <div class="azioni">
          ${onElimina && (confermaElimina
            ? html`<button class="btn pericolo" onClick=${onElimina}>Conferma elimina</button>`
            : html`<button class="btn pericolo" onClick=${() => setConfermaElimina(true)}>Elimina</button>`)}
          <button class="btn primario" onClick=${() => onConferma(m)}>${conferma}</button>
        </div>
        ${onPredefinito && html`<button class="btn secondario largo" onClick=${onPredefinito}>${etichettaPredefinito}</button>`}
        <button class="btn secondario largo" onClick=${onChiudi}>Annulla</button>
      </div>
    </div>`;
}

export function Messaggio({ messaggio }) {
  if (!messaggio) return null;
  return html`<div class=${`messaggio ${messaggio.errore ? 'errore' : ''}`} role="status">${messaggio.testo}</div>`;
}

/** Avviso fisso in alto quando è pronta una versione nuova dell'app. */
export function NuovaVersione({ aggiorna }) {
  if (!aggiorna) return null;
  return html`
    <div class="nuova-versione" role="status">
      <span>Nuova versione dell'app pronta</span>
      <button class="btn primario" onClick=${aggiorna}>Aggiorna</button>
    </div>`;
}

export function Schede({ attiva, onScegli }) {
  const voci = [['oggi', 'Oggi'], ['mese', 'Mese'], ['assenze', 'Assenze'], ['impostazioni', 'Impostazioni']];
  return html`
    <nav class="schede"><div>
      ${voci.map(([id, nome]) => html`
        <button key=${id} aria-current=${attiva === id ? 'page' : undefined} onClick=${() => onScegli(id)}>${Icona[id]()}${nome}</button>`)}
    </div></nav>`;
}

/** Stato di un'assenza come etichetta colorata. */
export function EtichettaStato({ stato }) {
  return html`<span class=${`stato stato-${stato.replace(' ', '-')}`}>${stato}</span>`;
}
