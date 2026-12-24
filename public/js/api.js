/**
 * API - unico punto di contatto tra il browser e il server Node.js.
 *
 * Tutte le chiamate passano da richiesta(): gestisce JSON, errori HTTP e
 * problemi di rete e lancia sempre un ErroreApi con un messaggio leggibile.
 */

export class ErroreApi extends Error {
  constructor(messaggio, stato = 0, codice = 'API') {
    super(messaggio);
    this.name = 'ErroreApi';
    this.stato = stato;
    this.codice = codice;
  }
}

async function richiesta(percorso, { metodo = 'GET', corpo } = {}) {
  const opzioni = {
    method: metodo,
    headers: { Accept: 'application/json' },
  };
  if (corpo !== undefined) {
    opzioni.headers['Content-Type'] = 'application/json';
    opzioni.body = JSON.stringify(corpo);
  }

  let risposta;
  try {
    risposta = await fetch(percorso, opzioni);
  } catch {
    throw new ErroreApi(
      'Impossibile contattare il server. Controlla che sia avviato (npm start) e riprova.',
      0,
      'RETE',
    );
  }

  const testo = await risposta.text();
  let dati = null;
  if (testo !== '') {
    try {
      dati = JSON.parse(testo);
    } catch {
      dati = null;
    }
  }

  if (!risposta.ok) {
    throw new ErroreApi(
      dati?.errore || `Errore del server (HTTP ${risposta.status}).`,
      risposta.status,
      dati?.codice || 'SERVER',
    );
  }
  return dati;
}

export const api = {
  /** Stato del server: versione, modello e se la chiave Gemini è configurata. */
  stato: () => richiesta('/api/stato'),

  /** Elenco leggero dei mazzi (esempio compreso). */
  elencaMazzi: () => richiesta('/api/mazzi'),

  /** Un mazzo completo, con tutte le carte. */
  leggiMazzo: (id) => richiesta(`/api/mazzi/${encodeURIComponent(id)}`),

  /**
   * Genera un mazzo con Gemini e lo salva.
   * allegati: [{ nome, dataUrl }] con immagini o PDF (facoltativo).
   */
  generaMazzo: (argomento, numeroCarte, allegati = []) =>
    richiesta('/api/mazzi/genera', {
      metodo: 'POST',
      corpo: { argomento, numeroCarte, allegati },
    }),

  /** Crea un mazzo manuale vuoto. */
  creaMazzo: (titolo, argomento = '') =>
    richiesta('/api/mazzi', { metodo: 'POST', corpo: { titolo, argomento } }),

  /** Elimina un mazzo dell'utente. */
  eliminaMazzo: (id) =>
    richiesta(`/api/mazzi/${encodeURIComponent(id)}`, { metodo: 'DELETE' }),

  /** Aggiunge una carta a un mazzo. */
  aggiungiCarta: (idMazzo, carta) =>
    richiesta(`/api/mazzi/${encodeURIComponent(idMazzo)}/carte`, {
      metodo: 'POST',
      corpo: carta,
    }),

  /** Aggiorna una carta esistente (anche solo alcune proprietà). */
  aggiornaCarta: (idMazzo, idCarta, modifiche) =>
    richiesta(
      `/api/mazzi/${encodeURIComponent(idMazzo)}/carte/${encodeURIComponent(idCarta)}`,
      { metodo: 'PUT', corpo: modifiche },
    ),

  /** Elimina una carta da un mazzo. */
  eliminaCarta: (idMazzo, idCarta) =>
    richiesta(
      `/api/mazzi/${encodeURIComponent(idMazzo)}/carte/${encodeURIComponent(idCarta)}`,
      { metodo: 'DELETE' },
    ),

};
