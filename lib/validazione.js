/**
 * VALIDAZIONE - controlli sui dati che arrivano dal browser.
 *
 * Tutto ciò che entra nel server passa da qui: testi, numero di carte, file
 * allegati per la generazione (immagini o PDF). In caso di problema viene
 * lanciato un ErroreValidazione, che il server trasforma in una risposta HTTP
 * con lo stato adatto (400, 413...).
 */

/** Errore "colpa dei dati inviati": il server risponde con stato 400 (o altro). */
export class ErroreValidazione extends Error {
  constructor(messaggio, stato = 400, codice = 'INPUT') {
    super(messaggio);
    this.name = 'ErroreValidazione';
    this.stato = stato;
    this.codice = codice;
  }
}

export const MIN_CARTE = 5;
export const MAX_CARTE = 40;
export const MAX_CARTE_PER_MAZZO = 100;

/** Limiti per gli allegati (immagini o PDF) usati per generare le flashcard. */
export const MAX_ALLEGATI = 3;
export const LIMITE_ALLEGATO_BYTE = 8 * 1024 * 1024; // 8 MB per file
export const LIMITE_ALLEGATI_TOTALE_BYTE = 12 * 1024 * 1024; // 12 MB in tutto

/** Corpo JSON: base64 di 12 MB (≈16 MB) più un margine per il resto. */
export const LIMITE_JSON_BYTE = 18 * 1024 * 1024;

/** Tipi di allegato accettati, con la firma binaria da verificare. */
export const TIPI_ALLEGATO = {
  'application/pdf': {
    estensione: 'pdf',
    etichetta: 'PDF',
    firmaValida: (b) => b.length > 5 && b.subarray(0, 5).toString('latin1') === '%PDF-',
  },
  'image/png': {
    estensione: 'png',
    etichetta: 'Immagine PNG',
    firmaValida: (b) =>
      b.length > 8 &&
      b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 &&
      b[4] === 0x0d && b[5] === 0x0a && b[6] === 0x1a && b[7] === 0x0a,
  },
  'image/jpeg': {
    estensione: 'jpg',
    etichetta: 'Immagine JPG',
    firmaValida: (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff,
  },
  'image/webp': {
    estensione: 'webp',
    etichetta: 'Immagine WebP',
    firmaValida: (b) =>
      b.length > 12 &&
      b.subarray(0, 4).toString('ascii') === 'RIFF' &&
      b.subarray(8, 12).toString('ascii') === 'WEBP',
  },
};

/** Trasforma un valore in testo pulito (solo stringhe, a capo uniformati). */
export function pulisciTesto(valore) {
  if (typeof valore !== 'string') {
    return '';
  }
  return valore.replace(/\r\n?/g, '\n').trim();
}

/** Come pulisciTesto, ma per testi su una sola riga (titoli, argomenti, nomi). */
export function pulisciRiga(valore) {
  return pulisciTesto(valore).replace(/\s+/g, ' ');
}

/**
 * Argomento del mazzo: 2-120 caratteri.
 * Con { facoltativo: true } la stringa vuota è ammessa (quando si allega un
 * documento e Gemini ricava l'argomento dal contenuto).
 */
export function validaArgomento(valore, { facoltativo = false } = {}) {
  const argomento = pulisciRiga(valore);
  if (argomento === '') {
    if (facoltativo) {
      return '';
    }
    throw new ErroreValidazione(
      "Scrivi un argomento di almeno 2 caratteri oppure allega un'immagine o un PDF.",
    );
  }
  if (argomento.length < 2) {
    throw new ErroreValidazione("Scrivi un argomento di almeno 2 caratteri.");
  }
  if (argomento.length > 120) {
    throw new ErroreValidazione("L'argomento non può superare 120 caratteri.");
  }
  return argomento;
}

/** Numero di carte da generare: intero tra 5 e 40. */
export function validaNumeroCarte(valore) {
  const numero = typeof valore === 'string' && valore.trim() !== '' ? Number(valore) : valore;
  if (!Number.isInteger(numero) || numero < MIN_CARTE || numero > MAX_CARTE) {
    throw new ErroreValidazione(
      `Il numero di carte deve essere un intero tra ${MIN_CARTE} e ${MAX_CARTE}.`,
    );
  }
  return numero;
}

/** Titolo di un mazzo manuale: 2-80 caratteri. */
export function validaTitolo(valore) {
  const titolo = pulisciRiga(valore);
  if (titolo.length < 2) {
    throw new ErroreValidazione("Il titolo del mazzo deve avere almeno 2 caratteri.");
  }
  if (titolo.length > 80) {
    throw new ErroreValidazione("Il titolo del mazzo non può superare 80 caratteri.");
  }
  return titolo;
}

/** Dati per creare un mazzo manuale (vuoto). */
export function validaNuovoMazzo(dati) {
  const oggetto = dati && typeof dati === 'object' ? dati : {};
  const titolo = validaTitolo(oggetto.titolo);

  let argomento = '';
  if (oggetto.argomento !== undefined && oggetto.argomento !== null) {
    argomento = pulisciRiga(oggetto.argomento);
    if (argomento.length > 120) {
      throw new ErroreValidazione("L'argomento non può superare 120 caratteri.");
    }
  }
  return { titolo, argomento };
}

/** Carta completa: domanda, risposta e suggerimento facoltativo. */
export function validaCarta(valore) {
  if (!valore || typeof valore !== 'object' || Array.isArray(valore)) {
    throw new ErroreValidazione("Dati della carta non validi.");
  }

  const domanda = pulisciTesto(valore.domanda);
  if (domanda === '') {
    throw new ErroreValidazione("La domanda non può essere vuota.");
  }
  if (domanda.length > 500) {
    throw new ErroreValidazione("La domanda non può superare 500 caratteri.");
  }

  const risposta = pulisciTesto(valore.risposta);
  if (risposta === '') {
    throw new ErroreValidazione("La risposta non può essere vuota.");
  }
  if (risposta.length > 1000) {
    throw new ErroreValidazione("La risposta non può superare 1000 caratteri.");
  }

  const suggerimento = pulisciRiga(valore.suggerimento).slice(0, 240);

  return { domanda, risposta, suggerimento };
}

/**
 * Nome leggibile di un allegato: solo il nome del file, senza cartelle né
 * caratteri di controllo, al massimo 120 caratteri.
 */
export function pulisciNomeAllegato(valore) {
  const grezzo = typeof valore === 'string' ? valore : '';
  const base = grezzo.split(/[\\/]/).pop() ?? '';
  const pulito = base
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 120);
  return pulito;
}

/**
 * Decodifica un allegato inviato come data URL base64 e ne verifica tipo,
 * dimensione e firma binaria.
 *
 * @param {string} dataUrl data URL (application/pdf o image/png|jpeg|webp)
 * @returns {{ tipo: string, estensione: string, base64: string, dimensione: number }}
 */
export function decodificaDataUrlAllegato(dataUrl) {
  if (typeof dataUrl !== 'string') {
    throw new ErroreValidazione('Allegato mancante o in formato non valido.');
  }

  const trovato = dataUrl.match(
    /^data:(application\/pdf|image\/(?:png|jpeg|webp));base64,([\s\S]+)$/,
  );
  if (!trovato) {
    throw new ErroreValidazione(
      'Formato allegato non supportato: usa un PDF o un\'immagine PNG, JPG o WebP.',
    );
  }

  const tipo = trovato[1];
  const base64 = trovato[2].replace(/\s+/g, '');
  if (base64.length === 0 || base64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(base64)) {
    throw new ErroreValidazione("Il contenuto dell'allegato non è un base64 valido.");
  }

  // Stima rapida prima di decodificare: 4 caratteri base64 = 3 byte.
  if ((base64.length / 4) * 3 > LIMITE_ALLEGATO_BYTE + 3) {
    throw new ErroreValidazione(
      "L'allegato supera il limite di 8 MB.",
      413,
      'FILE_TROPPO_GRANDE',
    );
  }

  const buffer = Buffer.from(base64, 'base64');
  if (buffer.length === 0) {
    throw new ErroreValidazione("L'allegato è vuoto.");
  }
  if (buffer.length > LIMITE_ALLEGATO_BYTE) {
    throw new ErroreValidazione(
      "L'allegato supera il limite di 8 MB.",
      413,
      'FILE_TROPPO_GRANDE',
    );
  }

  const info = TIPI_ALLEGATO[tipo];
  if (!info.firmaValida(buffer)) {
    throw new ErroreValidazione("Il file non sembra valido per il tipo dichiarato.");
  }

  return { tipo, estensione: info.estensione, base64, dimensione: buffer.length };
}

/**
 * Valida l'elenco degli allegati (immagini e/o PDF) inviati con la richiesta
 * di generazione. Restituisce oggetti pronti per il servizio LLM:
 *   { nome, tipo, base64, dimensione }
 * con al massimo 3 file, 8 MB ciascuno e 12 MB in totale.
 */
export function validaAllegati(valore) {
  if (valore === undefined || valore === null) {
    return [];
  }
  if (!Array.isArray(valore)) {
    throw new ErroreValidazione('Gli allegati devono essere un elenco.');
  }
  if (valore.length > MAX_ALLEGATI) {
    throw new ErroreValidazione(`Puoi allegare al massimo ${MAX_ALLEGATI} file.`);
  }

  const allegati = [];
  let totaleByte = 0;

  for (const elemento of valore) {
    if (!elemento || typeof elemento !== 'object' || Array.isArray(elemento)) {
      throw new ErroreValidazione('Allegato non valido.');
    }
    const decodificato = decodificaDataUrlAllegato(elemento.dataUrl);
    totaleByte += decodificato.dimensione;
    if (totaleByte > LIMITE_ALLEGATI_TOTALE_BYTE) {
      throw new ErroreValidazione(
        'Gli allegati insieme superano il limite di 12 MB.',
        413,
        'FILE_TROPPO_GRANDE',
      );
    }
    const nome = pulisciNomeAllegato(elemento.nome) || `allegato.${decodificato.estensione}`;
    allegati.push({
      nome,
      tipo: decodificato.tipo,
      base64: decodificato.base64,
      dimensione: decodificato.dimensione,
    });
  }

  return allegati;
}
