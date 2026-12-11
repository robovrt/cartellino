// Schermata IMPOSTAZIONI: dati (backup/ripristino), spettanti annui, regole (SPEC §1), informazioni.
import { html, useState, useEffect, useCallback, useRef } from '../vendor/preact-htm.js';
import { statoParametri, controllaCoerenza, nomeFileBackup, statoPeriodi } from '../core/parametri.js';
import { regoleDel, aggiungiPeriodo, modificaPeriodo, eliminaPeriodo } from '../core/regole.js';
import { statoAssenze, FERIE_PRECEDENTE } from '../core/assenze.js';
import { dataCorta, formatDurata } from '../core/orario.js';
import { anteprimaBackup } from '../data/archivio.js';
import { leggiCartellaExcel } from '../core/importa.js';
import { creaCartellaExcel, nomeFileExcel } from '../core/esporta.js';
import { nomeBreve } from '../core/assenze.js';
import { VERSIONE } from '../versione.js';
import { FoglioOrario, Interruttore } from './componenti.js';
import { FoglioSpettante, FoglioScadenza, Segmenti } from './fogli-assenze.js';
import { TEMI } from '../data/validazione.js';
import { eseguiAzione } from './timbrature.js';
import { istante, dataOraLocale } from './orologio.js';
import { scaricaFile, puoCondividere, condividiFile } from './file.js';
import { disponibileSenzaRete } from './aggiornamento.js';
import { statoAppunti } from '../core/appunti.js';
import { PannelloAppunti } from './appunti.js';
import { Icona } from './icone.js';

const JSON_TIPO = 'application/json';
const XLSX_TIPO = 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet';

// SheetJS (≈1 MB) si carica solo quando serve: import o export Excel.
let sheetjs = null;
const caricaSheetJS = () => (sheetjs ??= import('../vendor/xlsx-0.20.3.mjs'));

function SezioneDati({ archivio, orologio, avvisa, ultimo, protetto, ricarica }) {
  const [anteprima, setAnteprima] = useState(null); // { tipo: 'backup'|'excel', dati, info, nome }
  const [conferma, setConferma] = useState(false);
  const [attesa, setAttesa] = useState('');
  const scelta = useRef(null);
  const sceltaExcel = useRef(null);

  const preparaBackup = async () => {
    const quando = istante();
    const testo = JSON.stringify(await archivio.backup(quando), null, 1);
    return { quando, testo, nome: nomeFileBackup(orologio) };
  };
  const scarica = () => eseguiAzione(async () => {
    const b = await preparaBackup();
    scaricaFile(b.nome, b.testo, JSON_TIPO);
    await archivio.segnaBackup(b.quando);
  }, 'Backup salvato in Download', ricarica, avvisa);
  const condividi = () => eseguiAzione(async () => {
    const b = await preparaBackup();
    if (await condividiFile(b.nome, b.testo, JSON_TIPO, 'Backup Cartellino')) await archivio.segnaBackup(b.quando);
  }, null, ricarica, avvisa);

  const leggi = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    try {
      const testo = await file.text();
      setAnteprima({ tipo: 'backup', dati: testo, info: anteprimaBackup(testo), nome: file.name });
      setConferma(false);
    } catch (err) { avvisa(err.message, true); }
  };
  const leggiExcel = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = '';
    if (!file) return;
    setAttesa('Lettura del file Excel…');
    try {
      const XLSX = await caricaSheetJS();
      const { backup, rapporto } = leggiCartellaExcel(XLSX, await file.arrayBuffer());
      setAnteprima({ tipo: 'excel', dati: backup, info: rapporto, nome: file.name });
      setConferma(false);
    } catch (err) { avvisa(err.message, true); }
    finally { setAttesa(''); }
  };
  const ripristina = () => eseguiAzione(async () => { await archivio.ripristina(anteprima.dati); setAnteprima(null); },
    anteprima?.tipo === 'excel' ? 'Dati importati dal file Excel' : 'Dati ripristinati dal backup', ricarica, avvisa);
  const esportaExcel = () => {
    setAttesa('Preparazione del file Excel…');
    return eseguiAzione(async () => {
      const [XLSX, b] = await Promise.all([caricaSheetJS(), archivio.backup(istante())]);
      const wb = creaCartellaExcel(XLSX, { giorni: b.giorni, registro: b.assenze, regole: b.impostazioni.regole,
        spettanti: b.impostazioni.spettanti, scadenzaFerie: b.impostazioni.scadenzaFerie, oggi: orologio.oggi });
      scaricaFile(nomeFileExcel(orologio.oggi), XLSX.write(wb, { bookType: 'xlsx', type: 'array', compression: true }), XLSX_TIPO);
    }, 'File Excel salvato in Download', ricarica, avvisa).finally(() => setAttesa(''));
  };

  return html`
    <section class="card sezione">
      <h2 class="lbl">I tuoi dati</h2>
      <p class="sec">Restano solo su questo telefono: nessun server, nessun tracciamento.
        ${protetto === true && ' Archivio protetto dalla pulizia automatica.'}
        ${protetto === false && ' Il browser potrebbe cancellarli se lo spazio scarseggia: tieni un backup.'}</p>
      <p class=${`ultimo-backup ${ultimo ? '' : 'mai'}`}>Ultimo backup: <b>${ultimo ? dataOraLocale(ultimo) : 'mai'}</b></p>
      <button class="btn primario largo" onClick=${scarica}>Scarica backup (JSON)</button>
      ${puoCondividere() && html`<button class="btn secondario largo" onClick=${condividi}>Condividi backup…</button>`}
      <button class="btn secondario largo" onClick=${() => scelta.current.click()}>Ripristina da un backup…</button>
      <input ref=${scelta} type="file" accept=".json,application/json" hidden onChange=${leggi} />

      <div class="divisore"></div>
      <button class="btn secondario largo" onClick=${esportaExcel} disabled=${!!attesa}>Esporta in Excel (.xlsx)</button>
      <button class="btn secondario largo" onClick=${() => sceltaExcel.current.click()} disabled=${!!attesa}>Importa dal file Excel…</button>
      <input ref=${sceltaExcel} type="file" accept=".xlsx,${XLSX_TIPO}" hidden onChange=${leggiExcel} />
      ${attesa && html`<p class="sec attesa">${attesa}</p>`}

      ${anteprima && html`
        <div class="anteprima">
          <p><b>${anteprima.nome}</b></p>
          ${anteprima.tipo === 'backup'
            ? html`<p class="sec">Creato il ${anteprima.info.creato ? dataOraLocale(anteprima.info.creato) : '–'} (versione ${anteprima.info.versioneApp ?? '–'})</p>`
            : html`<p class="sec">File Excel: ${anteprima.info.mesi.join(', ')}</p>`}
          <p class="sec">${anteprima.info.giorni} giorni, ${anteprima.info.assenze} assenze${anteprima.info.dal ? `, dal ${dataCorta(anteprima.info.dal)} al ${dataCorta(anteprima.info.al)}` : ''}</p>
          <p class="sec">${typeof anteprima.info.appunti === 'number'
            ? `${anteprima.info.appunti} appunti (sostituiscono quelli attuali)`
            : 'Senza appunti: restano quelli che hai già'}</p>
          ${anteprima.tipo === 'excel' && html`<${RapportoExcel} r=${anteprima.info} />`}
          <p class="avviso-forte">${anteprima.tipo === 'excel' ? "L'import" : 'Il ripristino'} SOSTITUISCE tutti i dati attuali. Se non l'hai fatto, scarica prima un backup.</p>
          <div class="azioni">
            <button class="btn secondario" onClick=${() => setAnteprima(null)}>Annulla</button>
            ${conferma
              ? html`<button class="btn pericolo" onClick=${ripristina}>Conferma: sostituisci</button>`
              : html`<button class="btn pericolo" onClick=${() => setConferma(true)}>Sostituisci i dati</button>`}
          </div>
        </div>`}
    </section>`;
}

/** Cosa è stato letto dal file Excel, prima di confermare l'import. */
function RapportoExcel({ r }) {
  const spettanti = Object.entries(r.spettanti);
  const ignorate = r.noteGiorniIgnorate + r.noteRegistroIgnorate;
  return html`
    <div class="rapporto">
      ${spettanti.length > 0 && html`<p class="sec">Spettanti ${r.anno}: ${spettanti.map(([t, v]) =>
        `${nomeBreve(t)} ${typeof v === 'number' && t.endsWith('[h]') ? formatDurata(v) : v}`).join(' · ')}</p>`}
      <p class="sec">Regole: ${r.regoleDiverse.length ? `${r.regoleDiverse.length} diverse dai valori standard` : 'uguali ai valori standard'}${r.periodiRegole > 1 ? ` · ${r.periodiRegole} periodi` : ''}</p>
      ${ignorate > 0 && html`<p class="sec">Note non importate (solo "Festa" o ripetizioni del registro): ${ignorate}</p>`}
      ${r.segnalazioni.length > 0 && html`
        <p class="lbl-avviso">Da controllare</p>
        <ul class="avvisi">${r.segnalazioni.map((x) => html`<li key=${x}>${x}</li>`)}</ul>`}
    </div>`;
}

function SezioneSpettanti({ archivio, orologio, avvisa, registro, spettanti, scadenza, ricarica }) {
  const [anno, setAnno] = useState(Number(orologio.oggi.slice(0, 4)));
  const [foglio, setFoglio] = useState(null); // residuo | 'scadenza'
  const s = statoAssenze(registro, spettanti, anno, 'tutte', { scadenza, oggi: orologio.oggi });
  const salva = (r, valore) => {
    const voci = { ...(spettanti[anno] ?? {}) };
    if (valore === null) delete voci[r.tipo]; else voci[r.tipo] = valore;
    return eseguiAzione(() => archivio.salvaSpettanti(anno, voci), 'Spettante salvato', ricarica, avvisa);
  };
  const testoRiga = (r) => {
    if (r.tipo !== FERIE_PRECEDENTE) return r.testoSpettante ?? '–';
    if (r.spettante === null) return '–';
    return r.manuale ? `${r.testoSpettante} (a mano)` : `${r.testoSpettante} (calcolato)`;
  };
  return html`
    <section class="card sezione">
      <div class="riga-titolo">
        <h2 class="lbl">Spettanti annui</h2>
        <span class="anno">
          <button onClick=${() => setAnno(anno - 1)} aria-label="Anno precedente">‹</button>
          <b class="tnum">${anno}</b>
          <button onClick=${() => setAnno(anno + 1)} aria-label="Anno successivo">›</button>
        </span>
      </div>
      <div class="elenco-param">
        ${s.residui.map((r) => html`
          <button key=${r.tipo} class="riga" onClick=${() => setFoglio(r)}>
            <span><span>${r.nome}</span>${r.tipo === FERIE_PRECEDENTE && html`<br /><span class="sec">${r.testoScadenza}</span>`}</span>
            <span class="valore">${testoRiga(r)}<span class="freccia">›</span></span>
          </button>`)}
        <button class="riga" onClick=${() => setFoglio('scadenza')}>
          <span><span>Scadenza ferie anno precedente</span><br /><span class="sec">Ogni anno · da verificare con l'ufficio</span></span>
          <span class="valore">${Number(scadenza.slice(3))}/${scadenza.slice(0, 2)}<span class="freccia">›</span></span>
        </button>
      </div>
      ${foglio === 'scadenza'
        ? html`<${FoglioScadenza} iniziale=${scadenza} onChiudi=${() => setFoglio(null)}
            onSalva=${(v) => eseguiAzione(() => archivio.salvaScadenzaFerie(v), 'Scadenza salvata', ricarica, avvisa)} />`
        : foglio && html`<${FoglioSpettante} residuo=${foglio} anno=${anno} onSalva=${(v) => salva(foglio, v)} onChiudi=${() => setFoglio(null)} />`}
    </section>`;
}

function SezioneRegole({ archivio, avvisa, regole, oggi, ricarica }) {
  const periodi = statoPeriodi(regole, oggi);
  const [scelto, setScelto] = useState(() => periodi.find((p) => p.inVigore).dal);
  const [foglio, setFoglio] = useState(null);
  const [nuovo, setNuovo] = useState(null); // data del nuovo periodo in preparazione
  const [elimina, setElimina] = useState(false);
  const info = periodi.find((p) => p.dal === scelto) ?? periodi.find((p) => p.inVigore);
  const valori = regoleDel(regole, info.dal);
  const gruppi = statoParametri(valori);
  const avvisi = controllaCoerenza(valori);
  const modificati = gruppi.flatMap((g) => g.voci).filter((v) => v.modificato).length;

  const salvaStorico = (st, msg) => eseguiAzione(() => archivio.salvaRegole(st), msg, ricarica, avvisa);
  const salva = (chiave, valore, msg = 'Parametro salvato') => salvaStorico(modificaPeriodo(regole, info.dal, { ...valori, [chiave]: valore }), msg);
  const fatto = async (chiave, valore, msg) => { if (await salva(chiave, valore, msg)) setFoglio(null); };
  const creaPeriodo = async () => {
    let st;
    try { st = aggiungiPeriodo(regole, nuovo, regoleDel(regole, nuovo)); } catch (e) { avvisa(e.message, true); return; }
    if (await salvaStorico(st, 'Nuovo periodo di regole creato')) { setScelto(nuovo); setNuovo(null); }
  };
  const eliminaPeriodoScelto = async () => {
    if (await salvaStorico(eliminaPeriodo(regole, info.dal), 'Periodo eliminato')) { setScelto(periodi[0].dal); setElimina(false); }
  };

  return html`
    <section class="card sezione">
      <h2 class="lbl">Regole dell'orario</h2>
      <p class="sec">Ogni giorno si calcola con le regole in vigore in quella data. Per una regola che cambia da una certa data,
        crea un nuovo periodo: i giorni precedenti non cambiano.</p>
      <div class="periodi" role="tablist" aria-label="Periodi delle regole">
        ${periodi.map((p) => html`
          <button key=${p.dal} role="tab" aria-selected=${p.dal === info.dal ? 'true' : 'false'} onClick=${() => { setScelto(p.dal); setElimina(false); }}>
            ${p.testo}${p.inVigore && html`<span class="in-vigore">in vigore</span>`}</button>`)}
      </div>
      ${nuovo === null
        ? html`<button class="btn secondario largo" onClick=${() => setNuovo(oggi)}>+ Nuove regole da una data…</button>`
        : html`
          <div class="nuovo-periodo">
            <label class="sec" for="dal-nuovo">Le nuove regole valgono dal</label>
            <input id="dal-nuovo" class="campo tnum" type="date" value=${nuovo} onInput=${(e) => setNuovo(e.currentTarget.value)} />
            <p class="sec">Si parte dai valori in vigore in quella data; poi modifica quelli che cambiano.</p>
            <div class="azioni">
              <button class="btn secondario" onClick=${() => setNuovo(null)}>Annulla</button>
              <button class="btn primario" disabled=${!nuovo} onClick=${creaPeriodo}>Crea</button>
            </div>
          </div>`}

      <p class="sec">Valori del periodo <b>${info.testo}</b>: una modifica cambia i giorni di questo periodo.
        ${modificati > 0 && html` <b class="modificati">${modificati} ${modificati === 1 ? 'diverso' : 'diversi'} dal file Excel</b>.`}</p>
      ${avvisi.length > 0 && html`<ul class="avvisi">${avvisi.map((a) => html`<li key=${a}>${a}</li>`)}</ul>`}
      ${gruppi.map((g) => html`
        <div key=${g.gruppo} class="gruppo-param">
          <h3>${g.gruppo}</h3>
          <div class="elenco-param">
            ${g.voci.map((v) => (v.tipo === 'si-no'
              ? html`<${Interruttore} key=${v.chiave} acceso=${v.valore} etichetta=${v.etichetta} dettaglio=${v.nota}
                  onCambia=${(x) => salva(v.chiave, x)} />`
              : html`
                <button key=${v.chiave} class="riga" onClick=${() => setFoglio(v)}>
                  <span><span>${v.etichetta}</span>${v.nota && html`<br /><span class="sec">${v.nota}</span>`}</span>
                  <span class="valore">${v.modificato && html`<i class="punto-mod" title="modificato"></i>`}${v.testo}<span class="freccia">›</span></span>
                </button>`))}
          </div>
        </div>`)}
      ${!info.primo && (elimina
        ? html`<div class="azioni"><button class="btn secondario" onClick=${() => setElimina(false)}>Annulla</button>
            <button class="btn pericolo" onClick=${eliminaPeriodoScelto}>Conferma eliminazione</button></div>`
        : html`<button class="btn pericolo largo" onClick=${() => setElimina(true)}>Elimina il periodo ${info.testo}</button>`)}
      ${foglio && html`
        <${FoglioOrario} key=${`${info.dal}-${foglio.chiave}`} titolo=${foglio.etichetta} iniziale=${foglio.valore}
          nota=${`${foglio.tipo === 'durata' ? 'Durata (ore:minuti)' : 'Orario'} · periodo ${info.testo} · valore del file ${foglio.testoPredefinito}`}
          onConferma=${(m) => fatto(foglio.chiave, m)}
          onPredefinito=${foglio.modificato ? () => fatto(foglio.chiave, foglio.predefinito, 'Valore del file ripristinato') : null}
          etichettaPredefinito=${`Ripristina ${foglio.testoPredefinito}`}
          onChiudi=${() => setFoglio(null)} />`}
    </section>`;
}

const NOMI_TEMA = { auto: 'Automatico', nero: 'Nero', chiaro: 'Chiaro' };

function SezioneTema({ archivio, avvisa, tema, ricarica }) {
  const scegli = (t) => eseguiAzione(() => archivio.salvaTema(t), null, ricarica, avvisa);
  return html`
    <section class="card sezione">
      <h2 class="lbl">Tema</h2>
      <${Segmenti} valori=${TEMI} valore=${tema} onScegli=${scegli} etichetta=${(t) => NOMI_TEMA[t]} />
      <p class="sec">${tema === 'auto' ? 'Segue il telefono: chiaro di giorno o scuro, come lo hai impostato.'
        : tema === 'nero' ? 'Sempre nero.' : 'Sempre chiaro, color carta.'}</p>
    </section>`;
}

export function Impostazioni({ archivio, orologio, avvisa }) {
  const [dati, setDati] = useState(null);
  const [appunti, setAppunti] = useState(false); // pannello Appunti aperto
  const carica = useCallback(async () => {
    await archivio.precaricaAppunti({ data: orologio.oggi, ora: orologio.adesso });
    const [regole, spettanti, registro, ultimo, protetto, scadenza, note, tema] = await Promise.all([
      archivio.regole(), archivio.spettanti(), archivio.assenze(), archivio.ultimoBackup(),
      navigator.storage?.persisted?.().catch(() => null) ?? null, archivio.scadenzaFerie(), archivio.appunti(), archivio.tema(),
    ]);
    globalThis.temaApp?.applica(tema); // dopo una scelta o un ripristino
    setDati({ regole, spettanti, registro, ultimo, protetto, scadenza, tema, appuntiAperti: statoAppunti(note).conteggi.aperto });
  }, [archivio]);
  useEffect(() => { carica(); }, [carica]);
  if (!dati) return html`<main class="schermata"></main>`;
  const comuni = { archivio, orologio, avvisa, ricarica: carica };
  return html`
    <main class="schermata">
      <header class="testata"><h1>Impostazioni</h1></header>
      <section class="card sezione">
        <div class="elenco-param">
          <button class="riga" onClick=${() => setAppunti(true)}>
            <span><span>${Icona.nota()} Appunti</span><br /><span class="sec">Non funziona · idee · da chiedere all'ufficio</span></span>
            <span class="valore">${dati.appuntiAperti} ${dati.appuntiAperti === 1 ? 'aperto' : 'aperti'}<span class="freccia">›</span></span>
          </button>
        </div>
      </section>
      ${appunti && html`<${PannelloAppunti} archivio=${archivio} orologio=${orologio} avvisa=${avvisa}
        onChiudi=${() => setAppunti(false)} onCambiato=${carica} />`}
      <${SezioneTema} ...${comuni} tema=${dati.tema} />
      <${SezioneDati} ...${comuni} ultimo=${dati.ultimo} protetto=${dati.protetto} />
      <${SezioneSpettanti} ...${comuni} registro=${dati.registro} spettanti=${dati.spettanti} scadenza=${dati.scadenza} />
      <${SezioneRegole} ...${comuni} regole=${dati.regole} oggi=${orologio.oggi} />
      <section class="card sezione">
        <h2 class="lbl">Informazioni</h2>
        <div class="elenco-param">
          <div class="riga"><span class="chiave">Versione</span><span class="valore tnum">${VERSIONE}</span></div>
          <div class="riga"><span class="chiave">Uso senza rete</span>${disponibileSenzaRete()
            ? html`<span class="chip pos">attivo ✓</span>`
            : html`<span class="sec">non ancora: riapri l'app con la rete</span>`}</div>
        </div>
      </section>
    </main>`;
}
