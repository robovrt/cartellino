// Modifica di un giorno (aperta dalla schermata Mese): timbrature, flag, nota, assenze. Nessun calcolo qui.
import { html, useState, useEffect, useCallback } from '../vendor/preact-htm.js';
import { statoGiorno, orarioProposto } from '../core/giornata.js';
import { assenzaGiornataIntera } from '../core/assenze.js';
import { formatSaldo, formatDurata, formatOra, dataEstesa } from '../core/orario.js';
import { FoglioMissione } from './fogli-missione.js';
import { NOTA_SPESE_CONSEGNATA } from '../core/missione.js';
import { BarraGiornata, Interruttore, EtichettaStato } from './componenti.js';
import { Icona } from './icone.js';
import { ElencoTimbrature, useFoglioTimbrature, eseguiAzione } from './timbrature.js';
import { FoglioAssenza } from './fogli-assenze.js';

const quantita = (a) => (a.unita === 'ore' ? formatDurata(a.ore) : `${String(a.giorni).replace('.', ',')} gg`);

export function EditorGiorno({ archivio, date, orologio, avvisa, onChiudi, onCambiato }) {
  const [dati, setDati] = useState(null);
  const [nota, setNota] = useState(null); // testo in modifica (null = invariato)
  const [assenza, setAssenza] = useState(null); // voce da modificare o { date } per una nuova
  const [missione, setMissione] = useState(false); // foglio della missione aperto

  const carica = useCallback(async () => {
    const [giorno, registro, regole] = await Promise.all([archivio.giorno(date), archivio.assenze(), archivio.regole()]);
    setDati({ giorno, registro, regole });
  }, [archivio, date]);
  useEffect(() => { carica(); }, [carica]);

  const ricarica = async () => { await carica(); onCambiato(); };
  const esegui = (azione, ok) => eseguiAzione(azione, ok, ricarica, avvisa);
  const fogli = useFoglioTimbrature({
    archivio, date, esegui,
    proposta: dati ? orarioProposto(dati.giorno.timbrature, date, orologio, dati.regole) : 480,
    notaNuova: date === orologio.oggi ? "Vale l'ora del timbratore: correggila se serve." : 'Inserisci l\'orario del timbratore.',
  });
  if (!dati) return html`<div class="pannello"></div>`;

  const s = statoGiorno(dati.giorno, dati.registro, dati.regole, orologio);
  const futuro = date > orologio.oggi;
  const salvaNota = () => {
    if (nota !== null && nota !== s.nota) esegui(() => archivio.salvaGiorno({ ...dati.giorno, nota }), 'Nota salvata');
    setNota(null);
  };

  return html`
    <div class="pannello" role="dialog" aria-label=${`Giorno ${date}`}>
      <header class="testata-pannello">
        <button class="indietro" onClick=${onChiudi} aria-label="Torna al mese">‹ Mese</button>
        <span class="chip ${s.consolidato ? 'pos' : ''}">${s.consolidato ? 'consolidato' : 'da consolidare'}</span>
      </header>
      <div class="schermata">
        <header class="testata"><h1>${dataEstesa(date, s.giornoSettimana)}</h1>
          ${(s.festivita || s.copertura) && html`<span class="chip info">${s.festivita ?? s.copertura}</span>`}</header>

        <div class="hero">
          <div class="card"><div class="lbl">Saldo</div>
            ${futuro || s.daIniziare
              ? html`<div class="num neutro">–</div>`
              : html`<div class=${`num ${s.saldo < 0 ? 'neg' : s.saldo > 0 ? 'pos' : 'neutro'}`}>${formatSaldo(s.saldo)}</div>`}</div>
          <div class="card"><div class="lbl">Fatte / dovute</div>
            <div class="num neutro" style="font-size:30px;padding-top:8px">${formatDurata(s.fatte)}<span class="sec"> / ${formatDurata(s.dovute)}</span></div>
            <div class="sec riga-ticket">${s.ticket ? html`${Icona.ticket('pos')} ticket` : 'niente ticket'}</div></div>
        </div>

        ${s.lavorativo && !s.copertura && s.timbrature.length > 0 && html`<${BarraGiornata} barra=${s.barra} ok=${s.inPari} />`}

        <${ElencoTimbrature} timbrature=${s.timbrature} onTocca=${fogli.apriModifica} />
        <button class="btn secondario largo" onClick=${fogli.apriNuova}>+ Aggiungi timbratura</button>

        <section class="card" style="padding:4px 18px">
          ${s.venerdi && html`<${Interruttore} acceso=${s.pausaForzata} etichetta="Pausa forzata" dettaglio="richiesta sull'applicativo"
            onCambia=${(v) => esegui(() => archivio.salvaGiorno({ ...dati.giorno, pausaForzata: v }))} />`}
          <${Interruttore} acceso=${s.consolidato} etichetta="Consolidato" dettaglio="il saldo entra nel progressivo del mese"
            onCambia=${(v) => esegui(() => archivio.salvaGiorno({ ...dati.giorno, consolidato: v }), v ? 'Giorno consolidato' : 'Consolidamento tolto')} />
        </section>

        ${s.assenze.length > 0 && html`
          <section class="card elenco" aria-label="Assenze del giorno">
            ${s.assenze.map((a) => html`
              <button key=${a.id} class="riga" onClick=${() => setAssenza(a)}><span><span>${a.nome}</span>${a.intera ? html`<span class="sec"> · giornata intera</span>` : ''}<br /><${EtichettaStato} stato=${a.stato} />${a.nota && html`<span class="sec"> ${a.nota}</span>`}</span>
                <span class="valore">${quantita(a)}<span class="freccia">›</span></span></button>`)}
          </section>`}

        <button class="btn secondario largo" onClick=${() => setAssenza({ date })}>+ Registra assenza</button>

        ${s.missione
          ? html`
            <section class="card elenco" aria-label="Missione del giorno">
              <button class="riga" onClick=${() => setMissione(true)}>
                <span><span>Missione ${formatOra(s.missione.inizio)}–${formatOra(s.missione.fine)}</span><br />
                  <span class="sec tnum">attività ${formatDurata(s.missione.attivita)} · viaggio ${formatDurata(s.missione.viaggio)}
                    ${s.missione.viaggioNonContato > 0 ? ` (non contato ${formatDurata(s.missione.viaggioNonContato)})` : ''}</span>
                  ${s.missione.notaSpese && html`<br /><span class="sec">${NOTA_SPESE_CONSEGNATA}</span>`}</span>
                <span class="valore tnum">${formatDurata(s.missione.contate)}<span class="freccia">›</span></span></button>
            </section>
            <ul class="avvisi"><li>${s.missione.notaPasto}</li></ul>`
          : html`<button class="btn secondario largo" onClick=${() => setMissione(true)}>+ Registra missione</button>`}

        ${s.suggerimento && html`
          <section class="card suggerimento">
            <p>${s.suggerimento.testo}</p>
            <button class="btn avviso largo" onClick=${() => esegui(
              () => archivio.salvaAssenza(assenzaGiornataIntera(date, s.suggerimento.tipo, dati.regole)), 'Assenza registrata (giornata intera)')}>
              Registra ${s.suggerimento.tipo.startsWith('Ferie') ? 'ferie' : 'malattia'} per tutto il giorno</button>
          </section>`}

        <label class="card campo-nota">
          <span class="lbl">Nota</span>
          <textarea rows="2" placeholder="Testo libero (non cambia il calcolo)" value=${nota ?? s.nota}
            onInput=${(e) => setNota(e.currentTarget.value)} onBlur=${salvaNota}></textarea>
        </label>

        ${s.avvisi.length > 0 && html`<ul class="avvisi">${s.avvisi.map((a) => html`<li key=${a}>${a}</li>`)}</ul>`}
      </div>
      ${fogli.foglio}
      ${missione && html`
        <${FoglioMissione} iniziale=${dati.giorno.missione ?? null}
          onSalva=${(m) => esegui(() => archivio.salvaMissione(date, m, { data: orologio.oggi, ora: orologio.adesso }),
            'Missione salvata (promemoria spese negli Appunti)')}
          onElimina=${dati.giorno.missione ? () => esegui(() => archivio.salvaMissione(date, null), 'Missione eliminata') : null}
          onChiudi=${() => setMissione(false)} />`}
      ${assenza && html`
        <${FoglioAssenza} key=${assenza.id ?? 'nuova'} iniziale=${assenza} regole=${dati.regole}
          onSalva=${(voce) => esegui(() => archivio.salvaAssenza(voce), 'Assenza salvata')}
          onElimina=${assenza.id ? () => esegui(() => archivio.eliminaAssenza(assenza.id), 'Assenza eliminata') : null}
          onChiudi=${() => setAssenza(null)} />`}
    </div>`;
}
