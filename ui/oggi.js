// Schermata OGGI. Mostra lo stato calcolato da core/giornata.js; non fa calcoli.
import { html, useState, useEffect, useCallback } from '../vendor/preact-htm.js';
import { statoGiorno, progressivoMese } from '../core/giornata.js';
import { assenzaGiornataIntera, avvisoFerieDi } from '../core/assenze.js';
import { formatSaldo, formatOra, formatDurata, dataEstesa, nomeMese } from '../core/orario.js';
import { BarraGiornata, Interruttore } from './componenti.js';
import { Icona } from './icone.js';
import { NOTA_SPESE_CONSEGNATA } from '../core/missione.js';
import { ElencoTimbrature, useFoglioTimbrature, eseguiAzione } from './timbrature.js';

function chipDi(s) {
  if (s.festivita) return ['festivo', 'info'];
  if (s.copertura) return ['coperta', 'info'];
  if (!s.lavorativo) return ['non lavorativo', ''];
  if (s.timbrature.length === 0) return ['da iniziare', ''];
  if (s.inCorso) return s.inPari ? ['in pari', 'pos'] : ['in corso', ''];
  return s.inPari ? ['in pari', 'pos'] : ['sotto', 'neg'];
}

function CardUscita({ s }) {
  const lato = html`<div class="lato">fatte<b class="tnum">${formatDurata(s.fatte)}</b>di ${formatDurata(s.dovute)}</div>`;
  if (s.copertura) {
    return html`<div class="card uscita ok"><div><div class="lbl">Giornata coperta</div><div class="titolo-grande">${s.copertura}</div><div class="sec">saldo del giorno 0:00</div></div></div>`;
  }
  if (!s.lavorativo) {
    return html`<div class="card uscita"><div><div class="lbl">Oggi</div><div class="titolo-grande">${s.festivita ?? 'Giornata non lavorativa'}</div><div class="sec">0 ore dovute</div></div></div>`;
  }
  if (s.timbrature.length === 0) {
    return html`<div class="card uscita"><div><div class="lbl">Da fare oggi</div><div class="num tnum">${formatDurata(s.dovute)}</div><div class="sec">timbra l'entrata per vedere l'ora d'uscita</div></div></div>`;
  }
  if (s.pareggio === null) {
    return html`<div class="card uscita"><div><div class="lbl">Esci alle</div><div class="num tnum">–</div><div class="sec">controlla le timbrature</div></div>${lato}</div>`;
  }
  const titolo = s.inPari ? 'In pari dalle' : s.inCorso ? 'Esci alle' : 'Pareggio alle';
  const sotto = s.inPari ? (s.saldo > 0 ? `sei sopra di ${formatDurata(s.saldo)}` : 'sei in pari')
    : s.inCorso ? 'per chiudere in pari' : `giornata chiusa sotto di ${formatDurata(s.saldo)}`;
  return html`
    <div class=${`card uscita ${s.inPari ? 'ok' : ''}`}>
      <div><div class="lbl">${titolo}</div><div class="num tnum">${formatOra(s.pareggio)}</div><div class="sec">${sotto}</div></div>
      ${lato}
    </div>`;
}

export function Oggi({ archivio, orologio, avvisa }) {
  const [dati, setDati] = useState(null);

  const carica = useCallback(async () => {
    const mese = orologio.oggi.slice(0, 7);
    const [giorno, registro, regole, giorniMese, spettanti, scadenza] = await Promise.all([
      archivio.giorno(orologio.oggi), archivio.assenze(), archivio.regole(), archivio.giorniMese(mese),
      archivio.spettanti(), archivio.scadenzaFerie(),
    ]);
    setDati({
      giorno, registro, regole, progressivo: progressivoMese(giorniMese, registro, regole),
      avvisoFerie: avvisoFerieDi(registro, spettanti, scadenza, orologio.oggi),
    });
  }, [archivio, orologio.oggi]);

  useEffect(() => { carica(); }, [carica]);

  const esegui = (azione, ok) => eseguiAzione(azione, ok, carica, avvisa);
  const fogli = useFoglioTimbrature({
    archivio, date: orologio.oggi, proposta: orologio.adesso, esegui,
    notaNuova: "Vale l'ora del timbratore: correggila se serve.",
  });
  if (!dati) return html`<main class="schermata"></main>`;

  const s = statoGiorno(dati.giorno, dati.registro, dati.regole, orologio);
  const [chip, tipoChip] = chipDi(s);
  const mese = nomeMese(Number(orologio.oggi.slice(5, 7)));


  return html`
    <main class="schermata">
      <header class="testata">
        <h1>${dataEstesa(s.date, s.giornoSettimana)}</h1>
        <span class=${`chip ${tipoChip}`}>${chip}</span>
      </header>

      <div class="hero">
        <div class="card"><div class="lbl">Oggi</div>
          ${s.daIniziare
            ? html`<div class="num neutro">–</div>`
            : html`<div class=${`num ${s.saldo < 0 ? 'neg' : s.saldo > 0 ? 'pos' : 'neutro'}`}>${formatSaldo(s.saldo)}</div>`}</div>
        <div class="card"><div class="lbl">${mese}</div>
          <div class=${`num ${dati.progressivo < 0 ? 'neg' : dati.progressivo > 0 ? 'pos' : 'neutro'}`}>${formatSaldo(dati.progressivo)}</div></div>
      </div>

      <${CardUscita} s=${s} />
      ${s.lavorativo && !s.copertura && html`<${BarraGiornata} barra=${s.barra} ok=${s.inPari && s.timbrature.length > 0} />`}

      <${ElencoTimbrature} timbrature=${s.timbrature} vuoto="Nessuna timbratura oggi." onTocca=${fogli.apriModifica} />

      ${s.venerdi && html`
        <section class="card" style="padding:4px 18px">
          <${Interruttore} acceso=${s.pausaForzata} etichetta="Pausa forzata" dettaglio="richiesta sull'applicativo (ticket del venerdì)"
            onCambia=${(v) => esegui(() => archivio.salvaGiorno({ ...dati.giorno, pausaForzata: v }))} />
        </section>`}

      ${s.missione && html`
        <p class="sec tnum">Missione ${formatOra(s.missione.inizio)}–${formatOra(s.missione.fine)}: contate ${formatDurata(s.missione.contate)}${s.missione.notaSpese ? ` · ${NOTA_SPESE_CONSEGNATA}` : ''}</p>
        <ul class="avvisi"><li>${s.missione.notaPasto}</li></ul>`}
      ${s.ticket === 1 && html`<p class="sec riga-ticket">${Icona.ticket('pos')} Ticket maturato</p>`}

      ${s.suggerimento && html`
        <section class="card suggerimento">
          <p>${s.suggerimento.testo}</p>
          <button class="btn avviso largo" onClick=${() => esegui(
            () => archivio.salvaAssenza(assenzaGiornataIntera(s.date, s.suggerimento.tipo, dati.regole)),
            'Assenza registrata (giornata intera)')}>
            Registra ${s.suggerimento.tipo.startsWith('Ferie') ? 'ferie' : 'malattia'} per tutto il giorno</button>
        </section>`}

      ${s.avvisi.length > 0 && html`<ul class="avvisi">${s.avvisi.map((a) => html`<li key=${a}>${a}</li>`)}</ul>`}
      ${dati.avvisoFerie && html`<ul class="avvisi"><li>${dati.avvisoFerie}</li></ul>`}

      <div class="azione">
        <button class="btn primario" onClick=${fogli.apriNuova}>
          <span class="punto"></span> Timbra <span class="tnum">${formatOra(orologio.adesso)}</span></button>
      </div>

      ${fogli.foglio}
    </main>`;
}
