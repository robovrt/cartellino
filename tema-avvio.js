// Tema dell'app (SPEC §12). Script normale, caricato in cima alla pagina PRIMA di disegnarla:
// così all'apertura non compare per un attimo il tema sbagliato.
// La scelta vera sta nell'archivio (e nel backup); qui se ne tiene una copia leggibile subito.
(() => {
  const CHIAVE = 'cartellino-tema';
  const BARRA = { nero: '#000000', chiaro: '#f5efe3' }; // barra di stato del telefono: come lo sfondo
  const sistema = matchMedia('(prefers-color-scheme: dark)');
  const valida = (v) => (v === 'nero' || v === 'chiaro' ? v : 'auto');

  let scelta = 'auto';
  try { scelta = valida(localStorage.getItem(CHIAVE)); } catch { /* memoria non disponibile: automatico */ }

  function mostra() {
    const tema = scelta === 'auto' ? (sistema.matches ? 'nero' : 'chiaro') : scelta;
    document.documentElement.dataset.tema = tema;
    document.querySelector('meta[name="theme-color"]').content = BARRA[tema];
    document.querySelector('meta[name="color-scheme"]').content = tema === 'nero' ? 'dark' : 'light';
  }

  mostra();
  sistema.addEventListener('change', mostra);

  globalThis.temaApp = {
    /** scelta: 'auto' | 'nero' | 'chiaro'. */
    applica(v) {
      scelta = valida(v);
      try { localStorage.setItem(CHIAVE, scelta); } catch { /* vale fino alla chiusura */ }
      mostra();
    },
  };
})();
