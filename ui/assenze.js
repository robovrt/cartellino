// Schermata ASSENZE: residui per tipologia e registro (data, tipologia, ore/giorni, nota, stato).
import { html, useState, useEffect, useCallback } from '../vendor/preact-htm.js';
import { statoAssenze, prossimoStato, STATI } from '../core/assenze.js';
import { eseguiAzione } from './timbrature.js';
import { EtichettaStato } from './componenti.js';
import { FoglioAssenza, FoglioSpettante } from './fogli-assenze.js';

const NOMI_FILTRO = { tutte: 'Tutte', 'da inserire': 'Da inserire', inserita: 'Inserite', autorizzata: 'Autorizzate' };

function CardResiduo({ r, onTocca }) {
  const impostato = r.spettante !== null;
  return html`
    <button class=${`card residuo ${r.tipo.startsWith('Ferie') ? 'largo' : ''} ${impostato ? '' : 'spento'}`} onClick=${onTocca}>
      <span class="lbl">${r.breve}</span>
      ${impostato
        ? html`<span class=${`num tnum ${r.residuo < 0 ? 'neg' : 'neutro'}`}>${r.testoResiduo}</span>
               ${r.ferieInGiorni && html`<span class="sec">${r.ferieInGiorni}</span>`}
               <span class="sec">usati ${r.testoGoduto} di ${r.testoSpettante}</span>
               ${r.testoScadenza && html`<span class=${`sec ${r.scaduto ? 'scaduto' : ''}`}>${r.testoScadenza}</span>`}`
        : html`<span class="num tnum neutro piccolo">${r.testoGoduto}</span>
               <span class="sec">usati</span>`}
    </button>`;
}

function RigaAssenza({ v, onApri, onAvanza }) {
  const prossimo = prossimoStato(v.stato);
  return html`
    <li class="voce-assenza">
      <button class="apri" onClick=${onApri}>
        <span class="data-breve tnum">${v.dataBreve}</span>
        <span class="corpo">
          <span><b>${v.breve}</b> <span class="tnum">${v.quantita}</span></span>
          ${(v.giornataIntera || v.nota) && html`<span class="sec nota-voce">${[v.giornataIntera && 'giornata intera', v.nota].filter(Boolean).join(' · ')}</span>`}
        </span>
      </button>
      ${prossimo
        ? html`<button class="avanza" onClick=${onAvanza} aria-label=${`Segna come ${prossimo}`}><${EtichettaStato} stato=${v.stato} /></button>`
        : html`<span class="avanza"><${EtichettaStato} stato=${v.stato} /></span>`}
    </li>`;
}

export function Assenze({ archivio, orologio, avvisa }) {
  const [anno, setAnno] = useState(Number(orologio.oggi.slice(0, 4)));
  const [filtro, setFiltro] = useState('tutte');
  const [dati, setDati] = useState(null);
  const [foglio, setFoglio] = useState(null); // { voce } | { spettante: residuo }

  const carica = useCallback(async () => {
    const [registro, spettanti, regole, scadenza] = await Promise.all([
      archivio.assenze(), archivio.spettanti(), archivio.regole(), archivio.scadenzaFerie()]);
    setDati({ registro, spettanti, regole, scadenza });
  }, [archivio]);
  useEffect(() => { carica(); }, [carica]);
  if (!dati) return html`<main class="schermata"></main>`;

  const s = statoAssenze(dati.registro, dati.spettanti, anno, filtro, { scadenza: dati.scadenza, oggi: orologio.oggi });
  const esegui = (azione, ok) => eseguiAzione(azione, ok, carica, avvisa);
  const avanza = (v) => {
    const st = prossimoStato(v.stato);
    const { unita, nome, breve, quantita, giornataIntera, dataBreve, ...voce } = v;
    esegui(() => archivio.salvaAssenza({ ...voce, stato: st }), `${breve} del ${dataBreve}: ${st}`);
  };
  const salvaSpettante = (r, valore) => {
    const voci = { ...(dati.spettanti[anno] ?? {}) };
    if (valore === null) delete voci[r.tipo]; else voci[r.tipo] = valore;
    return esegui(() => archivio.salvaSpettanti(anno, voci), 'Spettante salvato');
  };

  return html`
    <main class="schermata">
      <header class="testata mese-testata">
        <button class="freccia-mese" onClick=${() => setAnno(anno - 1)} aria-label="Anno precedente">‹</button>
        <h1><button onClick=${() => setAnno(Number(orologio.oggi.slice(0, 4)))}>Assenze ${anno}</button></h1>
        <button class="freccia-mese" onClick=${() => setAnno(anno + 1)} aria-label="Anno successivo">›</button>
      </header>

      ${s.avvisoFerie && html`<ul class="avvisi"><li>${s.avvisoFerie}</li></ul>`}
      <section class="griglia-residui" aria-label="Residui">
        ${s.residui.filter((r) => !r.nascosta).map((r) => html`<${CardResiduo} key=${r.tipo} r=${r} onTocca=${() => setFoglio({ spettante: r })} />`)}
      </section>

      <div class="filtri" role="tablist">
        ${['tutte', ...STATI].map((f) => html`
          <button key=${f} role="tab" aria-selected=${filtro === f ? 'true' : 'false'} onClick=${() => setFiltro(f)}>
            ${NOMI_FILTRO[f]} <span class="tnum">${s.conteggi[f]}</span></button>`)}
      </div>

      ${s.gruppi.length === 0 && html`<p class="vuoto" style="padding:0 6px">Nessuna assenza ${filtro === 'tutte' ? `nel ${anno}` : `"${NOMI_FILTRO[filtro].toLowerCase()}"`}.</p>`}
      ${s.gruppi.map((g) => html`
        <section key=${g.mese}>
          <h2 class="titolo-gruppo">${g.titolo}</h2>
          <ul class="card lista-assenze">
            ${g.voci.map((v) => html`<${RigaAssenza} key=${v.id} v=${v} onApri=${() => setFoglio({ voce: v })} onAvanza=${() => avanza(v)} />`)}
          </ul>
        </section>`)}

      <div class="azione">
        <button class="btn primario" onClick=${() => setFoglio({ voce: { date: orologio.oggi } })}>+ Nuova assenza</button>
      </div>

      ${foglio?.voce && html`
        <${FoglioAssenza} key=${foglio.voce.id ?? 'nuova'} iniziale=${foglio.voce} regole=${dati.regole}
          onSalva=${(voce) => esegui(() => archivio.salvaAssenza(voce), 'Assenza salvata')}
          onElimina=${foglio.voce.id ? () => esegui(() => archivio.eliminaAssenza(foglio.voce.id), 'Assenza eliminata') : null}
          onChiudi=${() => setFoglio(null)} />`}
      ${foglio?.spettante && html`
        <${FoglioSpettante} residuo=${foglio.spettante} anno=${anno}
          onSalva=${(v) => salvaSpettante(foglio.spettante, v)} onChiudi=${() => setFoglio(null)} />`}
    </main>`;
}
