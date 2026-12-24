/**
 * SERVIZIO LLM - parla con Google AI Studio (Gemini).
 *
 * E' il corrispettivo JavaScript di ServizioLLM.java. Il suo compito è
 * trasformare un argomento e, facoltativamente, una o più immagini o
 * documenti PDF in un elenco di carte { domanda, risposta }.
 *
 * Gemini è multimodale: le immagini e i PDF vengono inviati come parti
 * "inline_data" (base64) insieme al prompt testuale. Il PDF viene letto
 * direttamente dal modello, senza librerie di estrazione testo.
 *
 * Differenze rispetto alla versione Java:
 *  - usa fetch (integrato in Node 18+) invece di HttpClient;
 *  - legge il JSON con JSON.parse invece del parser manuale;
 *  - la chiave viaggia nell'header x-goog-api-key, non nell'URL;
 *  - restituisce dati semplici: il browser creerà poi gli oggetti Flashcard.
 */

import { MODELLO_PREDEFINITO, SEGNAPOSTO_CHIAVE } from './configurazione.js';
import {
  ErroreValidazione,
  TIPI_ALLEGATO,
  validaArgomento,
  validaNumeroCarte,
} from './validazione.js';

export const INDIRIZZO_BASE = 'https://generativelanguage.googleapis.com/v1beta/models/';
export const TEMPO_MASSIMO_MS = 90_000;

/** Errore "parlato" del servizio LLM, con stato HTTP e codice leggibili. */
export class ErroreLLM extends Error {
  constructor(messaggio, { stato = 502, codice = 'LLM', causa } = {}) {
    super(messaggio, causa ? { cause: causa } : undefined);
    this.name = 'ErroreLLM';
    this.stato = stato;
    this.codice = codice;
  }
}

/** Taglia i testi lunghi: nei messaggi di errore non serve tutto il corpo. */
export function accorcia(testo, massimo = 400) {
  const stringa = typeof testo === 'string' ? testo : String(testo ?? '');
  return stringa.length <= massimo ? stringa : `${stringa.slice(0, massimo)}...`;
}

/**
 * Prompt inviato a Gemini: stesso formato "domanda | risposta" della versione
 * Java, con una richiesta esplicita di non usare markdown.
 *
 * Se ci sono allegati (immagini o PDF), il prompt chiede di leggere il
 * materiale e di ricavarne le flashcard; se è indicato anche un argomento,
 * le domande si concentrano su quello.
 */
export function costruisciPrompt(argomento, numeroCarte, { haAllegati = false } = {}) {
  const regole =
    'Una flashcard per riga, nel formato esatto: domanda | risposta\n' +
    'Domande brevi e chiare, risposte di massimo 2 righe, in italiano.\n' +
    'Rispondi SOLO con le righe richieste: nessuna introduzione, ' +
    'nessuna numerazione, nessun markdown.';

  if (!haAllegati) {
    return `Crea esattamente ${numeroCarte} flashcard sull'argomento: "${argomento}".\n${regole}`;
  }

  if (argomento !== '') {
    return (
      `Crea esattamente ${numeroCarte} flashcard basate sul materiale allegato ` +
      `(immagini e/o documenti PDF), concentrandoti sull'argomento: "${argomento}".\n` +
      'Leggi attentamente il contenuto del materiale allegato e usa solo le informazioni ' +
      'che contiene.\n' +
      regole
    );
  }

  return (
    `Crea esattamente ${numeroCarte} flashcard basate sul materiale allegato ` +
    '(immagini e/o documenti PDF).\n' +
    'Leggi attentamente il contenuto del materiale allegato, individua i concetti ' +
    'più importanti e usa solo le informazioni che contiene.\n' +
    regole
  );
}

/**
 * Estrae il testo dalle parti della risposta JSON di Gemini.
 * Struttura attesa: { candidates: [ { content: { parts: [ { text: "..." } ] } } ] }
 */
export function estraiTesto(risposta) {
  const candidato = risposta?.candidates?.[0];
  const parti = candidato?.content?.parts;

  if (!Array.isArray(parti)) {
    const motivo = risposta?.promptFeedback?.blockReason
      ? ` (blocco: ${risposta.promptFeedback.blockReason})`
      : '';
    throw new ErroreLLM(
      `La risposta di Gemini non contiene testo${motivo}.\n${accorcia(JSON.stringify(risposta))}`,
      { stato: 502, codice: 'FORMATO' },
    );
  }

  // Le parti "thought" (ragionamento interno) non fanno parte della risposta.
  const testo = parti
    .filter((parte) => parte && parte.thought !== true && typeof parte.text === 'string')
    .map((parte) => parte.text)
    .join('')
    .trim();

  if (testo === '') {
    throw new ErroreLLM(
      `La risposta di Gemini non contiene testo.\n${accorcia(JSON.stringify(risposta))}`,
      { stato: 502, codice: 'FORMATO' },
    );
  }
  return testo;
}

/**
 * Pulisce una voce (domanda o risposta): niente spazi esterni, numerazioni
 * iniziali tipo "1." o "2)" e trattini di elenco. Toglie anche un eventuale
 * grassetto markdown che circonda tutta la voce ("**testo**").
 */
export function pulisciVoce(testo) {
  let pulito = typeof testo === 'string' ? testo.trim() : '';
  pulito = pulito.replace(/^\d+[.)]\s*/, '');
  pulito = pulito.replace(/^[-*]\s+/, '');
  pulito = pulito.replace(/^\*\*([\s\S]+)\*\*$/, '$1');
  return pulito.trim();
}

/**
 * Trasforma il testo di Gemini in un elenco di carte.
 * Ogni riga deve avere la forma "domanda | risposta": le righe senza "|"
 * (titoli, introduzioni, recinti markdown) vengono ignorate.
 *
 * @param {string} testo risposta testuale del modello
 * @param {number} [limite] numero massimo di carte da tenere
 */
export function interpretaFlashcard(testo, limite = Number.POSITIVE_INFINITY) {
  const carte = [];

  for (const rigaGrezza of String(testo).split(/\r\n|\r|\n/)) {
    if (carte.length >= limite) {
      break;
    }
    const riga = rigaGrezza.trim();
    if (riga === '' || riga.startsWith('```')) {
      continue;
    }

    const separatore = riga.indexOf('|'); // primo "|" della riga
    if (separatore < 0) {
      continue; // riga senza separatore: la saltiamo
    }

    const domanda = pulisciVoce(riga.slice(0, separatore));
    const risposta = pulisciVoce(riga.slice(separatore + 1));

    if (domanda !== '' && risposta !== '') {
      carte.push({ domanda, risposta });
    }
  }

  if (carte.length === 0) {
    throw new ErroreLLM(
      `Gemini non ha restituito flashcard nel formato atteso (domanda | risposta).\n${accorcia(testo)}`,
      { stato: 502, codice: 'FORMATO' },
    );
  }
  return carte;
}

/** Client per l'API generateContent di Gemini. */
export class ServizioLLM {
  constructor({
    apiKey = '',
    modello = MODELLO_PREDEFINITO,
    indirizzoBase = INDIRIZZO_BASE,
    fetchFn = globalThis.fetch,
    tempoMassimoMs = TEMPO_MASSIMO_MS,
  } = {}) {
    this.apiKey = typeof apiKey === 'string' ? apiKey.trim() : '';
    this.modello = (typeof modello === 'string' ? modello.trim() : '') || MODELLO_PREDEFINITO;
    this.indirizzoBase = indirizzoBase;
    this.fetchFn = fetchFn;
    this.tempoMassimoMs = tempoMassimoMs;
  }

  /** Crea il servizio a partire dall'oggetto di configurazione. */
  static daConfigurazione(configurazione = {}, opzioni = {}) {
    return new ServizioLLM({
      apiKey: configurazione.apiKey,
      modello: configurazione.modello,
      ...opzioni,
    });
  }

  get configurato() {
    return this.apiKey !== '' && this.apiKey !== SEGNAPOSTO_CHIAVE;
  }

  /**
   * Chiede a Gemini le flashcard e restituisce [{ domanda, risposta }, ...].
   *
   * @param {string} argomento argomento del mazzo (può essere vuoto se ci sono allegati)
   * @param {number} numeroCarte quante carte generare (5-40)
   * @param {Array<{nome?: string, tipo: string, base64: string}>} [allegati]
   *        immagini o PDF già validati con validaAllegati()
   */
  async generaFlashcard(argomento, numeroCarte, allegati = []) {
    const elencoAllegati = Array.isArray(allegati) ? allegati : [];
    for (const allegato of elencoAllegati) {
      if (
        !allegato ||
        typeof allegato.base64 !== 'string' ||
        allegato.base64 === '' ||
        !Object.hasOwn(TIPI_ALLEGATO, allegato.tipo)
      ) {
        throw new ErroreValidazione("Allegato non valido: servono un tipo supportato e il contenuto base64.");
      }
    }

    const richiesta = {
      argomento: validaArgomento(argomento, { facoltativo: elencoAllegati.length > 0 }),
      numeroCarte: validaNumeroCarte(numeroCarte),
    };

    if (richiesta.argomento === '' && elencoAllegati.length === 0) {
      throw new ErroreValidazione("Scrivi un argomento oppure allega un'immagine o un PDF.");
    }

    if (!this.configurato) {
      throw new ErroreLLM(
        'Manca la API key di Google AI Studio.\n' +
          'Copia config.properties.example in config.properties e inserisci api.key, ' +
          "oppure imposta la variabile d'ambiente GEMINI_API_KEY.",
        { stato: 503, codice: 'CONFIGURAZIONE' },
      );
    }

    const parti = [
      {
        text: costruisciPrompt(richiesta.argomento, richiesta.numeroCarte, {
          haAllegati: elencoAllegati.length > 0,
        }),
      },
    ];
    for (const allegato of elencoAllegati) {
      parti.push({
        inline_data: {
          mime_type: allegato.tipo,
          data: allegato.base64,
        },
      });
    }

    const indirizzo =
      `${this.indirizzoBase}${encodeURIComponent(this.modello)}:generateContent`;

    let risposta;
    try {
      risposta = await this.fetchFn(indirizzo, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': this.apiKey,
        },
        body: JSON.stringify({
          contents: [{ parts: parti }],
        }),
        signal: AbortSignal.timeout(this.tempoMassimoMs),
      });
    } catch (errore) {
      const scaduto = errore?.name === 'TimeoutError' || errore?.name === 'AbortError';
      if (scaduto) {
        throw new ErroreLLM(
          `Google AI Studio non ha risposto entro ${Math.round(this.tempoMassimoMs / 1000)} secondi. Riprova tra poco.`,
          { stato: 504, codice: 'TIMEOUT', causa: errore },
        );
      }
      throw new ErroreLLM(
        'Impossibile contattare Google AI Studio.\nControlla la connessione internet e riprova.',
        { stato: 502, codice: 'RETE', causa: errore },
      );
    }

    let corpoTesto = '';
    try {
      corpoTesto = await risposta.text();
    } catch (errore) {
      throw new ErroreLLM('La risposta di Google AI Studio è stata interrotta.', {
        stato: 502,
        codice: 'RETE',
        causa: errore,
      });
    }

    if (!risposta.ok) {
      let dettaglio = corpoTesto;
      try {
        const erroreJson = JSON.parse(corpoTesto);
        dettaglio = erroreJson?.error?.message || corpoTesto;
      } catch {
        // il corpo non era JSON: resta il testo grezzo
      }
      throw new ErroreLLM(
        `Errore API Google AI Studio (codice ${risposta.status}).\n${accorcia(dettaglio || 'Nessun dettaglio fornito.')}`,
        { stato: 502, codice: 'API' },
      );
    }

    let dati;
    try {
      dati = JSON.parse(corpoTesto);
    } catch (errore) {
      throw new ErroreLLM(
        'Google AI Studio ha restituito una risposta non leggibile (JSON non valido).',
        { stato: 502, codice: 'FORMATO', causa: errore },
      );
    }

    const testo = estraiTesto(dati);
    return interpretaFlashcard(testo, richiesta.numeroCarte);
  }
}
