// APPUNTI (SPEC §11): pannello a tutto schermo aperto da Impostazioni. Nessun calcolo qui: la logica è in core/appunti.js.
import { html, useState, useEffect, useCallback } from '../vendor/preact-htm.js';
import { TIPI_APPUNTO, STATI_APPUNTO, statoAppunti, testoPerClaude, etichettaAppunto } from '../core/appunti.js';
import { VERSIONE } from '../versione.js';
import { Velo, Segmenti } from './fogli-assenze.js';
import { eseguiAzione } from './timbrature.js';
import { Icona } from './icone.js';

const NOMI_CORTI = { 'non-funziona': 'Non funziona', idea: 'Idea', ufficio: 'Ufficio', promemoria: 'Promemoria' };
const FILTRI = [['aperto', 'Aperti'], ['risolto', 'Risolti'], ['tutti', 'Tutti']];

/** Nuovo appunto (iniziale = { tipo }) o modifica di uno esistente (con id). onSalva/onElimina → true se riuscito. */
function FoglioAppunto({ iniziale, onSalva, onElimina, onChiudi }) {
  const [m, setM] = useState({ stato: 'aperto', testo: '', ...iniziale });
  const [errore, setErrore] = useState(null);
  const [confermaElimina, setConfermaElimina] = useState(false);
  const cambia = (campi) => { setM((x) => ({ ...x, ...campi })); setErrore(null); };
  const salva = async () => {
    if (!m.testo.trim()) { setErrore("Scrivi il testo dell'appunto"); return; }
    if (await onSalva(m)) onChiudi();
  };
  return html`
    <${Velo} titolo=${iniziale.id ? 'Modifica appunto' : 'Nuovo appunto'} onChiudi=${onChiudi}>
      <${Segmenti} valori=${TIPI_APPUNTO.map((t) => t.tipo)} valore=${m.tipo} onScegli=${(tipo) => cambia({ tipo })}
        etichetta=${(t) => NOMI_CORTI[t]} />
      <textarea class="campo" rows="5" value=${m.testo} aria-label="Testo dell'appunto"
        placeholder=${m.tipo === 'non-funziona' ? 'Cosa non va? Cosa stavi facendo?' : m.tipo === 'idea' ? "Cosa vorresti nell'app?" : m.tipo === 'promemoria' ? 'Cosa devi ricordarti di fare?' : "Cosa chiedere all'ufficio del personale?"}
        onInput=${(e) => cambia({ testo: e.currentTarget.value })}></textarea>
      ${iniziale.id
        ? html`
          <${Segmenti} valori=${STATI_APPUNTO} valore=${m.stato} onScegli=${(stato) => cambia({ stato })} />
          <p class="nota-foglio">Scritto il ${etichettaAppunto(iniziale)}</p>`
        : html`<p class="nota-foglio">Data, ora e versione dell'app (${VERSIONE}) si salvano da sole.</p>`}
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

/** Se il telefono non permette la copia automatica: il testo da selezionare a mano. */
function FoglioTesto({ testo, onChiudi }) {
  return html`
    <${Velo} titolo="Copia per Claude Code" onChiudi=${onChiudi}>
      <p class="nota-foglio">Copia automatica non riuscita: tieni premuto sul testo, "Seleziona tutto", poi "Copia".</p>
      <textarea class="campo testo-copia" rows="12" readonly value=${testo} onFocus=${(e) => e.currentTarget.select()}></textarea>
      <button class="btn secondario largo" onClick=${onChiudi}>Chiudi</button>
    <//>`;
}

export function PannelloAppunti({ archivio, orologio, avvisa, onChiudi, onCambiato }) {
  const [lista, setLista] = useState(null);
  const [filtro, setFiltro] = useState('aperto');
  const [foglio, setFoglio] = useState(null); // { tipo } per un nuovo appunto, oppure l'appunto da modificare
  const [daCopiare, setDaCopiare] = useState(null);
  const quando = { data: orologio.oggi, ora: orologio.adesso };

  const carica = useCallback(async () => {
    await archivio.precaricaAppunti(quando);
    setLista(await archivio.appunti());
  }, [archivio]);
  useEffect(() => { carica(); }, [carica]);
  const ricarica = async () => { await carica(); onCambiato?.(); };
  const esegui = (azione, ok) => eseguiAzione(azione, ok, ricarica, avvisa);
  if (!lista) return html`<div class="pannello"></div>`;

  const s = statoAppunti(lista, filtro);
  const copia = async () => {
    const testo = testoPerClaude(lista, { oggi: orologio.oggi, versione: VERSIONE });
    try {
      await navigator.clipboard.writeText(testo);
      avvisa(`Copiati ${s.conteggi.aperto} appunti: incollali in Claude Code`);
    } catch { setDaCopiare(testo); }
  };
  const cambiaStato = (a) => esegui(() => archivio.salvaAppunto({ id: a.id, stato: a.stato === 'aperto' ? 'risolto' : 'aperto' }),
    a.stato === 'aperto' ? 'Segnato come risolto' : 'Riaperto');

  return html`
    <div class="pannello" role="dialog" aria-label="Appunti">
      <header class="testata-pannello">
        <button class="indietro" onClick=${onChiudi} aria-label="Torna alle impostazioni">‹ Impostazioni</button>
        <span class=${`chip ${s.conteggi.aperto ? 'info' : 'pos'}`}>${s.conteggi.aperto} ${s.conteggi.aperto === 1 ? 'aperto' : 'aperti'}</span>
      </header>
      <div class="schermata">
        <header class="testata"><h1>Appunti</h1></header>
        <p class="sec" style="padding:0 6px">Cosa non funziona, idee, domande per l'ufficio. Restano su questo telefono e entrano nel backup.</p>
        <button class="btn primario largo" onClick=${() => setFoglio({ tipo: 'non-funziona' })}>+ Nuovo appunto</button>
        <button class="btn secondario largo" disabled=${s.conteggi.aperto === 0} onClick=${copia}>Copia per Claude Code</button>

        <div class="filtri" role="tablist" aria-label="Filtro appunti">
          ${FILTRI.map(([id, nome]) => html`
            <button key=${id} role="tab" aria-selected=${filtro === id ? 'true' : 'false'} onClick=${() => setFiltro(id)}>
              ${nome}<span>${s.conteggi[id]}</span></button>`)}
        </div>

        ${s.gruppi.length === 0 && html`<p class="vuoto" style="text-align:center">${filtro === 'risolto' ? 'Nessun appunto risolto.' : 'Nessun appunto aperto.'}</p>`}
        ${s.gruppi.map((g) => html`
          <section key=${g.tipo} class="card sezione">
            <h2 class="lbl">${g.nome} · ${g.appunti.length}</h2>
            <div class="elenco-appunti">
              ${g.appunti.map((a) => html`
                <div key=${a.id} class=${`appunto ${a.stato}`}>
                  <button class="appunto-testo" onClick=${() => setFoglio(a)}>
                    <span class="testo">${a.testo}</span>
                    <span class="sec tnum">${etichettaAppunto(a)}</span>
                  </button>
                  <button class="appunto-spunta" aria-pressed=${a.stato === 'risolto' ? 'true' : 'false'}
                    aria-label=${a.stato === 'aperto' ? 'Segna come risolto' : 'Riapri'} onClick=${() => cambiaStato(a)}>${Icona.spunta()}</button>
                </div>`)}
            </div>
          </section>`)}
      </div>
      ${foglio && html`
        <${FoglioAppunto} key=${foglio.id ?? 'nuovo'} iniziale=${foglio} onChiudi=${() => setFoglio(null)}
          onSalva=${(m) => esegui(() => archivio.salvaAppunto(m.id ? { id: m.id, tipo: m.tipo, testo: m.testo, stato: m.stato } : m, quando),
            m.id ? 'Appunto salvato' : 'Appunto aggiunto')}
          onElimina=${foglio.id ? () => esegui(() => archivio.eliminaAppunto(foglio.id), 'Appunto eliminato') : null} />`}
      ${daCopiare && html`<${FoglioTesto} testo=${daCopiare} onChiudi=${() => setDaCopiare(null)} />`}
    </div>`;
}
