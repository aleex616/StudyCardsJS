/**
 * FLASHCARD - modello delle carte (versione JavaScript delle classi Java).
 *
 * Gerarchia:
 *   Flashcard                 superclasse: domanda, risposta, gira(), valuta()
 *   ├── FlashcardBase         carta del primo giro + conteggio errori
 *   └── FlashcardRipasso      carta dei giri di recupero + nota di aiuto
 *
 * Il file è un modulo ES: lo importa sia il browser (public/index.html) sia
 * Node.js. Qui non c'è nessun riferimento al DOM.
 *
 * Incapsulamento: le proprietà sono "private" per convenzione (prefisso _) e
 * si leggono solo con i metodi pubblici; chi usa le carte non le modifica a mano.
 */

function testo(valore) {
  return typeof valore === 'string' ? valore : String(valore ?? '');
}

/**
 * Superclasse: una carta con domanda, risposta e un suggerimento facoltativo.
 */
export class Flashcard {
  /**
   * @param {string} domanda testo del lato domanda
   * @param {string} risposta testo del lato risposta
   * @param {{idCarta?: string | null, suggerimento?: string}} [opzioni]
   */
  constructor(domanda, risposta, opzioni = {}) {
    this._domanda = testo(domanda);
    this._risposta = testo(risposta);
    this._idCarta = opzioni.idCarta ?? null;
    this._suggerimento = testo(opzioni.suggerimento).trim();
    this._mostrareRisposta = false; // una carta nuova parte dalla domanda
    this._corretta = false; // e non è ancora stata valutata
  }

  /** Gira la carta: domanda <-> risposta. */
  gira() {
    this._mostrareRisposta = !this._mostrareRisposta;
  }

  /**
   * Testo da mostrare in questo momento (risposta se girata, altrimenti domanda).
   * Le sottoclassi lo sovrascrivono: è il punto in cui si vede il polimorfismo.
   */
  getTestoVisibile() {
    return this._mostrareRisposta ? this._risposta : this._domanda;
  }

  /** Registra il giudizio dello studente. */
  valuta(esito) {
    this._corretta = Boolean(esito);
  }

  getDomanda() {
    return this._domanda;
  }

  getRisposta() {
    return this._risposta;
  }

  getIdCarta() {
    return this._idCarta;
  }

  getSuggerimento() {
    return this._suggerimento;
  }

  isMostrareRisposta() {
    return this._mostrareRisposta;
  }

  isCorretta() {
    return this._corretta;
  }
}

/**
 * Carta normale del primo giro: in più conta i tentativi errati.
 */
export class FlashcardBase extends Flashcard {
  constructor(domanda, risposta, opzioni = {}) {
    super(domanda, risposta, opzioni);
    this._tentativiErrati = 0;
  }

  /** Oltre a salvare l'esito (come la superclasse), conta gli errori. */
  valuta(esito) {
    super.valuta(esito);
    if (!esito) {
      this._tentativiErrati++;
    }
  }

  /** Visualizzazione standard: domanda o risposta, senza decorazioni. */
  getTestoVisibile() {
    return super.getTestoVisibile();
  }

  getTentativiErrati() {
    return this._tentativiErrati;
  }
}

/**
 * Carta dei giri di recupero: sa quanti errori sono già stati fatti e
 * mostra un suggerimento sul lato risposta.
 */
export class FlashcardRipasso extends Flashcard {
  constructor(domanda, risposta, erroriPrecedenti, notaAiuto, opzioni = {}) {
    super(domanda, risposta, opzioni);
    this._erroriPrecedenti = Number.isInteger(erroriPrecedenti) ? erroriPrecedenti : 0;
    this._notaAiuto = testo(notaAiuto).trim();
  }

  /**
   * Sovrascrive getTestoVisibile():
   *  - lato domanda: premette "Carta da ripassare (N errori)";
   *  - lato risposta: aggiunge "Suggerimento: ..." se c'è una nota.
   */
  getTestoVisibile() {
    const testoBase = super.getTestoVisibile();

    if (!this.isMostrareRisposta()) {
      const conteggio =
        this._erroriPrecedenti === 1 ? '1 errore' : `${this._erroriPrecedenti} errori`;
      return `Carta da ripassare (${conteggio})\n\n${testoBase}`;
    }

    if (this._notaAiuto !== '') {
      return `${testoBase}\n\nSuggerimento: ${this._notaAiuto}`;
    }
    return testoBase;
  }

  getErroriPrecedenti() {
    return this._erroriPrecedenti;
  }

  getNotaAiuto() {
    return this._notaAiuto;
  }
}
