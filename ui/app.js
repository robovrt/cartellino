// Avvio dell'app: apre l'archivio sul telefono e mostra le schermate.
import { html, render, useState, useEffect, useRef } from '../vendor/preact-htm.js';
import { apriIdb } from '../data/idb.js';
import { creaArchivio } from '../data/archivio.js';
import { leggiOrologio } from './orologio.js';
import { Oggi } from './oggi.js';
import { Mese } from './mese.js';
import { Assenze } from './assenze.js';
import { Impostazioni } from './impostazioni.js';
import { Schede, Messaggio, NuovaVersione } from './componenti.js';
import { registraServiceWorker } from './aggiornamento.js';

function useOrologio() {
  const [o, setO] = useState(leggiOrologio());
  useEffect(() => {
    const agg = () => setO((prima) => { const n = leggiOrologio(); return n.oggi === prima.oggi && n.adesso === prima.adesso ? prima : n; });
    const t = setInterval(agg, 10_000);
    document.addEventListener('visibilitychange', agg);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', agg); };
  }, []);
  return o;
}

function App({ archivio, schedaIniziale = 'oggi', suNuovaVersione }) {
  const [scheda, setScheda] = useState(schedaIniziale);
  const [messaggio, setMessaggio] = useState(null);
  const [aggiorna, setAggiorna] = useState(null);
  useEffect(() => { suNuovaVersione?.((fn) => setAggiorna(() => fn)); }, []);
  const timer = useRef(null);
  const orologio = useOrologio();
  const avvisa = (testo, errore = false) => {
    setMessaggio({ testo, errore });
    clearTimeout(timer.current);
    timer.current = setTimeout(() => setMessaggio(null), errore ? 5000 : 2500);
  };
  return html`
    <div class="app">
      ${scheda === 'oggi' && html`<${Oggi} archivio=${archivio} orologio=${orologio} avvisa=${avvisa} />`}
      ${scheda === 'mese' && html`<${Mese} archivio=${archivio} orologio=${orologio} avvisa=${avvisa} />`}
      ${scheda === 'assenze' && html`<${Assenze} archivio=${archivio} orologio=${orologio} avvisa=${avvisa} />`}
      ${scheda === 'impostazioni' && html`<${Impostazioni} archivio=${archivio} orologio=${orologio} avvisa=${avvisa} />`}
      <${Messaggio} messaggio=${messaggio} />
      <${NuovaVersione} aggiorna=${aggiorna} />
      <${Schede} attiva=${scheda} onScegli=${setScheda} />
    </div>`;
}

/** Monta l'app su un elemento con un archivio già aperto (riusato dalle pagine di prova e, in futuro, dall'APK). */
export function montaApp(radice, archivio, { scheda, suNuovaVersione } = {}) {
  // Il tema è già a video (tema-avvio.js); qui si allinea a quello salvato nell'archivio.
  archivio.tema().then((t) => globalThis.temaApp?.applica(t)).catch(() => {});
  render(html`<${App} archivio=${archivio} schedaIniziale=${scheda} suNuovaVersione=${suNuovaVersione} />`, radice);
}

async function avvia() {
  const radice = document.getElementById('app');
  try {
    const archivio = creaArchivio(await apriIdb());
    // Chiede al browser di non cancellare i dati quando lo spazio scarseggia.
    navigator.storage?.persist?.().catch(() => {});
    // Copia dell'app sul telefono (avvio senza rete) e avviso quando c'è una versione nuova.
    montaApp(radice, archivio, { suNuovaVersione: registraServiceWorker });
  } catch (e) {
    radice.innerHTML = '';
    render(html`<main class="schermata"><div class="in-arrivo"><h1>Archivio non disponibile</h1><p>${e.message}</p></div></main>`, radice);
  }
}

if (document.getElementById('app')?.dataset.avvio === 'auto') avvia();
