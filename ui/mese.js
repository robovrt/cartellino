// Schermata MESE: elenco dei giorni con timbrature, saldo, ticket, avvisi e spunta "consolidato".
import { html, useState, useEffect, useCallback, useRef } from '../vendor/preact-htm.js';
import { statoMese, meseVicino } from '../core/mese.js';
import { formatSaldo, formatDurata } from '../core/orario.js';
import { eseguiAzione } from './timbrature.js';
import { EditorGiorno } from './giorno.js';
import { EtichettaStato } from './componenti.js';
import { Icona } from './icone.js';

const classeSaldo = (m) => (m < 0 ? 'neg' : m > 0 ? 'pos' : 'neutro');

function descrizione(g) {
  if (g.riassunto) return g.riassunto;
  if (g.festivita) return g.festivita;
  if (g.copertura) return g.copertura;
  if (g.missione) return `Missione ${formatDurata(g.missione.contate)}`;
  if (!g.lavorativo || g.futuro) return '';
  return g.oggi ? 'da iniziare' : 'nessuna timbratura';
}

function RigaGiorno({ g, onApri, onConsolida }) {
  const daConsolidare = !g.futuro && !g.consolidato && g.mostraSaldo;
  const cls = ['giorno', g.oggi && 'oggi', !g.lavorativo && 'riposo', g.futuro && 'futuro', daConsolidare && 'da-consolidare'].filter(Boolean).join(' ');
  const coperta = g.assenze.find((a) => a.intera || a.giorni > 0);
  const orarie = g.assenze.filter((a) => a !== coperta);
  return html`
    <li class=${cls}>
      <button class="apri" onClick=${onApri} aria-label=${`Apri ${g.numero} ${g.sigla}`}>
        <span class="data"><b class="tnum">${g.numero}</b><small>${g.sigla}</small></span>
        <span class="corpo">
          <span class="riassunto tnum">${descrizione(g)}</span>
          <span class="segni">
            ${g.ticket === 1 && !g.futuro && Icona.ticket()}
            ${g.avvisi.length > 0 && html`<span class="avv">⚠ ${g.avvisi.length}</span>`}
            ${g.nota && !g.festivita && Icona.nota()}
            ${coperta && html`<${EtichettaStato} stato=${coperta.stato} />`}
            ${orarie.map((a) => html`<span key=${a.id} class="assenza">${a.breve}${a.unita === 'ore' ? ` ${formatDurata(a.ore)}` : ''} <${EtichettaStato} stato=${a.stato} /></span>`)}
            ${g.missione && g.riassunto && html`<span class="assenza">Missione ${formatDurata(g.missione.contate)}</span>`}
            ${g.suggerimento && html`<span class="avv">registro?</span>`}
          </span>
        </span>
        <span class=${`saldo tnum ${classeSaldo(g.saldo)}`}>${g.mostraSaldo ? formatSaldo(g.saldo) : ''}</span>
      </button>
      ${g.consolidato || daConsolidare
        ? html`<button class="spunta" aria-pressed=${g.consolidato ? 'true' : 'false'}
            aria-label=${g.consolidato ? `Togli il consolidamento del ${g.numero}` : `Consolida il ${g.numero}`} onClick=${onConsolida}>
            <span>${g.consolidato && Icona.spunta()}</span></button>`
        : html`<span class="spunta-vuota"></span>`}
    </li>`;
}

function RigaSettimana({ r, onApri }) {
  return html`
    <li class="settimana">
      <span class="we">${r.weekend.map((g) => html`<button key=${g.date} onClick=${() => onApri(g.date)}>${g.sigla} ${g.numero}</button>`)}</span>
      <span class="linea"></span>
      ${r.saldo !== null && html`<span class="saldo-sett tnum">settimana <b class=${classeSaldo(r.saldo)}>${formatSaldo(r.saldo)}</b></span>`}
    </li>`;
}

export function Mese({ archivio, orologio, avvisa }) {
  const [mese, setMese] = useState(orologio.oggi.slice(0, 7));
  const [dati, setDati] = useState(null);
  const [aperto, setAperto] = useState(null);
  const [confermaTutti, setConfermaTutti] = useState(false);
  const scorso = useRef(null);

  const carica = useCallback(async () => {
    const [giorni, registro, regole] = await Promise.all([archivio.giorniMese(mese), archivio.assenze(), archivio.regole()]);
    setDati({ mese, giorni, registro, regole });
  }, [archivio, mese]);
  useEffect(() => { carica(); setConfermaTutti(false); }, [carica]);

  // Il tasto "indietro" di Android chiude la modifica del giorno invece di uscire dall'app.
  useEffect(() => {
    const suIndietro = () => setAperto(null);
    addEventListener('popstate', suIndietro);
    return () => removeEventListener('popstate', suIndietro);
  }, []);
  const apri = (date) => { history.pushState({ giorno: date }, ''); setAperto(date); };
  const chiudi = () => { if (history.state?.giorno) history.back(); else setAperto(null); };

  const s = dati && dati.mese === mese ? statoMese(mese, dati.giorni, dati.registro, dati.regole, orologio) : null;

  // Apre il mese corrente con la riga di oggi in vista.
  useEffect(() => {
    if (s?.corrente && scorso.current !== mese) {
      scorso.current = mese;
      document.querySelector('.giorno.oggi')?.scrollIntoView({ block: 'center' });
    }
  });

  if (!s) return html`<main class="schermata"></main>`;
  const record = (date) => dati.giorni.find((g) => g.date === date) ?? { date, timbrature: [] };
  const esegui = (azione, ok) => eseguiAzione(azione, ok, carica, avvisa);
  const consolida = (g) => esegui(() => archivio.salvaGiorno({ ...record(g.date), consolidato: !g.consolidato }));
  const consolidaTutti = () => {
    setConfermaTutti(false);
    esegui(async () => { for (const d of s.consolidabili) await archivio.salvaGiorno({ ...record(d), consolidato: true }); },
      `${s.consolidabili.length} giorni consolidati`);
  };
  const dc = s.daConsolidare;

  return html`
    <main class="schermata">
      <header class="testata mese-testata">
        <button class="freccia-mese" onClick=${() => setMese(meseVicino(mese, -1))} aria-label="Mese precedente">‹</button>
        <h1><button onClick=${() => setMese(orologio.oggi.slice(0, 7))}>${s.titolo}</button></h1>
        <button class="freccia-mese" onClick=${() => setMese(meseVicino(mese, 1))} aria-label="Mese successivo">›</button>
      </header>

      <div class="hero">
        <div class="card"><div class="lbl">Progressivo</div>
          <div class=${`num ${classeSaldo(s.progressivo)}`}>${formatSaldo(s.progressivo)}</div>
          <div class="sec">giorni consolidati</div></div>
        <div class="card"><div class="lbl">Da consolidare</div>
          ${dc.giorni
            ? html`<div class=${`num ${classeSaldo(dc.saldo)}`}>${formatSaldo(dc.saldo)}</div>
                   <div class="sec">${dc.giorni} ${dc.giorni === 1 ? 'giorno' : 'giorni'}</div>`
            : html`<div class="tutto-ok">tutto consolidato ${Icona.spunta()}</div>`}</div>
      </div>
      <p class="sec riga-mese">${s.lavorati} ${s.lavorati === 1 ? 'giorno lavorato' : 'giorni lavorati'} · ${Icona.ticket()} ${s.ticket} ticket</p>

      ${s.consolidabili.length > 0 && (confermaTutti
        ? html`<button class="btn primario largo" onClick=${consolidaTutti}>Conferma: consolida ${s.consolidabili.length} giorni</button>`
        : html`<button class="btn secondario largo" onClick=${() => setConfermaTutti(true)}>Consolida i giorni fino a ieri (${s.consolidabili.length})</button>`)}

      <ul class="card lista-giorni">
        ${s.righe.map((r, i) => (r.tipo === 'giorno'
          ? html`<${RigaGiorno} key=${r.g.date} g=${r.g} onApri=${() => apri(r.g.date)} onConsolida=${() => consolida(r.g)} />`
          : html`<${RigaSettimana} key=${`s${i}`} r=${r} onApri=${apri} />`))}
      </ul>

      ${aperto && html`<${EditorGiorno} key=${aperto} archivio=${archivio} date=${aperto} orologio=${orologio} avvisa=${avvisa}
        onChiudi=${chiudi} onCambiato=${carica} />`}
    </main>`;
}
