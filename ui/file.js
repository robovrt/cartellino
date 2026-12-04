// Scaricare, condividere e leggere file sul telefono (backup, export). Nessun server coinvolto.

/** Salva un file nella cartella Download del telefono. */
export function scaricaFile(nome, contenuto, tipo) {
  const url = URL.createObjectURL(new Blob([contenuto], { type: tipo }));
  const a = document.createElement('a');
  a.href = url; a.download = nome;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

/** true se il telefono permette di condividere un file (Drive, email, WhatsApp…). */
export const puoCondividere = () => typeof navigator.canShare === 'function'
  && navigator.canShare({ files: [new File(['x'], 'prova.json', { type: 'application/json' })] });

/** Apre il menu "Condividi" di Android con il file. Restituisce false se l'utente annulla. */
export async function condividiFile(nome, contenuto, tipo, titolo) {
  try {
    await navigator.share({ files: [new File([contenuto], nome, { type: tipo })], title: titolo });
    return true;
  } catch (e) {
    if (e.name === 'AbortError') return false;
    throw e;
  }
}
