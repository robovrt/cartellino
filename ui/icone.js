// Icone a linee, tutte nello stesso stile (tratto 1.8, estremità arrotondate).
import { html } from '../vendor/preact-htm.js';

const svg = (contenuto, cls = '') => html`<svg class=${`icona ${cls}`} viewBox="0 0 24 24" aria-hidden="true">${contenuto}</svg>`;

export const Icona = {
  oggi: () => svg(html`<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>`),
  mese: () => svg(html`<rect x="3.5" y="5" width="17" height="15" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4"/>`),
  assenze: () => svg(html`<path d="M5 20V6a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2v14l-7-4z"/>`),
  impostazioni: () => svg(html`<path d="M4 7h10M18 7h2M4 17h4M12 17h8"/><circle cx="16" cy="7" r="2"/><circle cx="10" cy="17" r="2"/>`),
  /** Ticket (buono pasto): forchetta e coltello. */
  ticket: (cls) => svg(html`<path d="M7 3v6a2 2 0 0 0 4 0V3M9 3v18M16.5 21V3c-1.8 1.2-2.7 3.4-2.7 6.2V13h2.7"/>`, cls),
  nota: (cls) => svg(html`<path d="M5 7h14M5 12h14M5 17h8"/>`, cls),
  spunta: (cls) => svg(html`<path d="M5 12.5l4.5 4.5L19 7.5"/>`, cls),
};
