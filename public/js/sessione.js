/**
 * SESSIONE - motore del ciclo di studio (equivalente della logica di FinestraApp).
 *
 * Anche questo file è un modulo puro: niente DOM, niente rete. Così può
 * girare nel browser e essere testato direttamente con Node.
 *
 * Regole (le stesse del progetto Java):
 *  - si parte dal primo giro con tutte le carte come FlashcardBase;
 *  - l'utente gira la carta e la valuta "giusta" o "sbagliata";
 *  - se una carta è sbagliata, alla fine del giro si crea un nuovo giro con
 *    SOLO quelle carte, stavolta come FlashcardRipasso;
 *  - si va avanti finché un giro finisce senza errori.
 */

import { Flashcard, FlashcardBase, FlashcardRipasso } from './flashcard.js';

/** Suggerimento usato quando la carta non ne ha uno proprio. */
export const NOTA_PREDEFINITA = 'Rileggi la risposta e prova a spiegarla con parole tue.';

export class SessioneStudio {
  /**
   * @param {Array<object|Flashcard>} carte carte del mazzo ({ id, domanda, risposta, suggerimento })
   * @param {{notaPredefinita?: string}} [opzioni]
   */
  constructor(carte, { notaPredefinita = NOTA_PREDEFINITA } = {}) {
    if (!Array.isArray(carte) || carte.length === 0) {
      throw new Error('Una sessione di studio richiede almeno una carta.');
    }

    this._notaPredefinita = notaPredefinita;
    this._totaleCarteIniziali = carte.length;
    this._carteDelGiro = carte.map((carta) => this._creaCartaIniziale(carta));
    this._sbagliateNelGiro = [];
    this._indiceCarta = 0;
    this._numeroGiro = 1;
    this._giriCompletati = 0;
    this._completata = false;

    // Statistiche per il riepilogo finale.
    this._giustePrimoTentativo = 0;
    this._erroriTotali = 0;
    this._valutazioniTotali = 0;
  }

  /** Dal dato salvato (o da una Flashcard già pronta) alla carta del primo giro. */
  _creaCartaIniziale(carta) {
    if (carta instanceof Flashcard) {
      return carta;
    }
    const dati = carta && typeof carta === 'object' ? carta : {};
    return new FlashcardBase(dati.domanda ?? '', dati.risposta ?? '', {
      idCarta: dati.id ?? dati.idCarta ?? null,
      suggerimento: dati.suggerimento ?? '',
    });
  }

  // ------------------------------ LETTURA ------------------------------

  get numeroGiro() {
    return this._numeroGiro;
  }

  get totaleCarte() {
    return this._totaleCarteIniziali;
  }

  get indiceCarta() {
    return this._indiceCarta;
  }

  get numeroCarteGiro() {
    return this._carteDelGiro.length;
  }

  get completata() {
    return this._completata;
  }

  get giriCompletati() {
    return this._giriCompletati;
  }

  get erroriNelGiroCorrente() {
    return this._sbagliateNelGiro.length;
  }

  /** La carta che lo studente sta guardando, oppure null a sessione conclusa. */
  get cartaCorrente() {
    if (this._completata) {
      return null;
    }
    return this._carteDelGiro[this._indiceCarta] ?? null;
  }

  /** Dati per la schermata finale. */
  get riepilogo() {
    return {
      totaleCarte: this._totaleCarteIniziali,
      giriTotali: this._giriCompletati,
      giustePrimoTentativo: this._giustePrimoTentativo,
      erroriTotali: this._erroriTotali,
      valutazioniTotali: this._valutazioniTotali,
      precisionePrimoColpo:
        this._totaleCarteIniziali === 0
          ? 0
          : Math.round((this._giustePrimoTentativo / this._totaleCarteIniziali) * 100),
      completata: this._completata,
    };
  }

  // ------------------------------ AZIONI -------------------------------

  /**
   * Gira la carta corrente (domanda <-> risposta).
   * @returns {boolean} true se ora è visibile la risposta
   */
  giraCartaCorrente() {
    const carta = this.cartaCorrente;
    if (!carta) {
      return false;
    }
    carta.gira();
    return carta.isMostrareRisposta();
  }

  /**
   * Valuta la carta corrente.
   *
   * @param {boolean} esito true = Giusta, false = Sbagliata
   * @returns {null | {
   *   esito: boolean,
   *   fineGiro: boolean,
   *   avviaRipasso: boolean,
   *   completata: boolean,
   *   numeroGiro: number,
   *   carteDaRipassare: number,
   * }} riepilogo dell'operazione (null se la sessione è già conclusa)
   */
  valutaCartaCorrente(esito) {
    const carta = this.cartaCorrente;
    if (!carta) {
      return null;
    }

    const giudizio = Boolean(esito);
    carta.valuta(giudizio);

    this._valutazioniTotali++;
    if (giudizio) {
      if (this._numeroGiro === 1) {
        this._giustePrimoTentativo++;
      }
    } else {
      this._erroriTotali++;
      this._sbagliateNelGiro.push(carta);
    }

    this._indiceCarta++;

    let fineGiro = false;
    let avviaRipasso = false;
    if (this._indiceCarta >= this._carteDelGiro.length) {
      fineGiro = true;
      avviaRipasso = this._chiudiGiro();
    }

    return {
      esito: giudizio,
      fineGiro,
      avviaRipasso,
      completata: this._completata,
      numeroGiro: this._numeroGiro,
      carteDaRipassare: this._completata
        ? 0
        : avviaRipasso
          ? this._carteDelGiro.length
          : this._sbagliateNelGiro.length,
    };
  }

  /**
   * Chiamato quando finisce un giro.
   * @returns {boolean} true se è stato creato un nuovo giro di ripasso
   */
  _chiudiGiro() {
    this._giriCompletati = this._numeroGiro;

    if (this._sbagliateNelGiro.length === 0) {
      // Nessun errore: la sessione è completata.
      this._completata = true;
      this._carteDelGiro = [];
      this._indiceCarta = 0;
      return false;
    }

    // Nuovo giro con le sole carte sbagliate, ricreate come FlashcardRipasso.
    const nuovoGiro = this._sbagliateNelGiro.map((carta) => {
      const erroriGiaFatti = carta instanceof FlashcardRipasso ? carta.getErroriPrecedenti() : 0;
      const suggerimento = (carta.getSuggerimento() || '').trim();
      const notaAiuto = suggerimento !== '' ? suggerimento : this._notaPredefinita;

      return new FlashcardRipasso(
        carta.getDomanda(),
        carta.getRisposta(),
        erroriGiaFatti + 1,
        notaAiuto,
        { idCarta: carta.getIdCarta(), suggerimento },
      );
    });

    this._sbagliateNelGiro = [];
    this._carteDelGiro = nuovoGiro;
    this._indiceCarta = 0;
    this._numeroGiro++;
    return true;
  }
}
