/**
 * ARCHIVIO - salvataggio dei mazzi su file JSON.
 *
 * Struttura su disco (creata al primo avvio):
 *   data/mazzi.json        elenco dei mazzi creati dall'utente
 *
 * Il file JSON viene riscritto in modo atomico (file temporaneo + rename) e
 * le modifiche passano da una coda: due richieste insieme non si sovrascrivono.
 * Il mazzo di esempio non è qui: vive in lib/esempio.js ed è di sola lettura.
 */

import fs from 'node:fs/promises';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import {
  ErroreValidazione,
  MAX_CARTE_PER_MAZZO,
  pulisciRiga,
  validaCarta,
  validaTitolo,
} from './validazione.js';

const NOME_FILE_MAZZI = 'mazzi.json';
const FONTI_AMMESSE = new Set(['gemini', 'manuale']);

export class Archivio {
  constructor({ cartellaDati = path.resolve('data') } = {}) {
    this.cartellaDati = path.resolve(cartellaDati);
    this.fileMazzi = path.join(this.cartellaDati, NOME_FILE_MAZZI);
    this._coda = Promise.resolve();
  }

  /** Prepara il file dati; segnala subito un JSON illeggibile. */
  async inizializza() {
    let esiste = true;
    try {
      await fs.access(this.fileMazzi);
    } catch {
      esiste = false;
    }
    if (!esiste) {
      await this._scriviMazzi([]);
    }

    await this._leggiMazzi(); // verifica che il contenuto sia un array JSON
  }

  // ------------------------------------------------------------------
  //  LETTURA / SCRITTURA DI BASE
  // ------------------------------------------------------------------

  async _leggiMazzi() {
    let contenuto;
    try {
      contenuto = await fs.readFile(this.fileMazzi, 'utf8');
    } catch (errore) {
      throw new Error(`Impossibile leggere ${NOME_FILE_MAZZI}: ${errore.message}`);
    }

    let dati;
    try {
      dati = JSON.parse(contenuto);
    } catch {
      throw new Error(
        `Il file data/${NOME_FILE_MAZZI} non contiene JSON valido. ` +
          'Correggilo o spostalo per ripartire da un archivio vuoto.',
      );
    }
    if (!Array.isArray(dati)) {
      throw new Error(`Il file data/${NOME_FILE_MAZZI} deve contenere un array di mazzi.`);
    }

    // Le versioni precedenti potevano salvare un campo "immagine" sulle carte:
    // ora le flashcard sono solo testo, quindi lo togliamo già in lettura.
    for (const mazzo of dati) {
      if (mazzo && Array.isArray(mazzo.carte)) {
        for (const carta of mazzo.carte) {
          if (carta && typeof carta === 'object') {
            delete carta.immagine;
          }
        }
      }
    }
    return dati;
  }

  /** Scrittura atomica: prima su un file temporaneo, poi rename. */
  async _scriviMazzi(mazzi) {
    await fs.mkdir(this.cartellaDati, { recursive: true });
    const temporaneo = `${this.fileMazzi}.tmp-${process.pid}-${Date.now()}-${Math.random()
      .toString(36)
      .slice(2, 8)}`;
    try {
      await fs.writeFile(temporaneo, `${JSON.stringify(mazzi, null, 2)}\n`, 'utf8');
      await fs.rename(temporaneo, this.fileMazzi);
    } catch (errore) {
      await fs.rm(temporaneo, { force: true }).catch(() => {});
      throw errore;
    }
  }

  /** Esegue una modifica in coda, una alla volta. */
  _conCoda(operazione) {
    const esito = this._coda.then(operazione, operazione);
    this._coda = esito.then(
      () => undefined,
      () => undefined,
    );
    return esito;
  }

  // ------------------------------------------------------------------
  //  CONSULTAZIONE
  // ------------------------------------------------------------------

  /** Tutti i mazzi dell'utente, dal più recente al più vecchio. */
  async elenca() {
    const mazzi = await this._leggiMazzi();
    return mazzi
      .slice()
      .sort((a, b) => String(b.creatoIl ?? '').localeCompare(String(a.creatoIl ?? '')));
  }

  /** Un mazzo per id, oppure null se non esiste. */
  async leggi(id) {
    if (typeof id !== 'string' || id === '') {
      return null;
    }
    const mazzi = await this._leggiMazzi();
    return mazzi.find((mazzo) => mazzo.id === id) ?? null;
  }

  // ------------------------------------------------------------------
  //  CREAZIONE E MODIFICA DEI MAZZI
  // ------------------------------------------------------------------

  /** Crea un mazzo (vuoto se non vengono passate carte). */
  async crea({
    titolo,
    argomento = '',
    descrizione = '',
    fonte = 'manuale',
    carte = [],
  } = {}) {
    const titoloPulito = validaTitolo(titolo);
    const argomentoPulito = pulisciRiga(argomento).slice(0, 120);
    const descrizionePulita = pulisciRiga(descrizione).slice(0, 300);
    const fontePulita = FONTI_AMMESSE.has(fonte) ? fonte : 'manuale';

    if (!Array.isArray(carte)) {
      throw new ErroreValidazione('Le carte del mazzo devono essere un elenco.');
    }
    if (carte.length > MAX_CARTE_PER_MAZZO) {
      throw new ErroreValidazione(
        `Un mazzo può contenere al massimo ${MAX_CARTE_PER_MAZZO} carte.`,
      );
    }

    const cartePronte = carte.map((carta) => this._preparaCarta(carta));

    const mazzo = {
      id: randomUUID(),
      titolo: titoloPulito,
      argomento: argomentoPulito,
      descrizione: descrizionePulita,
      fonte: fontePulita,
      creatoIl: new Date().toISOString(),
      solaLettura: false,
      carte: cartePronte,
    };

    return this._conCoda(async () => {
      const mazzi = await this._leggiMazzi();
      mazzi.push(mazzo);
      await this._scriviMazzi(mazzi);
      return mazzo;
    });
  }

  /** Elimina un mazzo. */
  async elimina(id) {
    if (typeof id !== 'string' || id === '') {
      return false;
    }
    return this._conCoda(async () => {
      const mazzi = await this._leggiMazzi();
      const indice = mazzi.findIndex((mazzo) => mazzo.id === id);
      if (indice < 0) {
        return false;
      }
      mazzi.splice(indice, 1);
      await this._scriviMazzi(mazzi);
      return true;
    });
  }

  // ------------------------------------------------------------------
  //  CARTE
  // ------------------------------------------------------------------

  _preparaCarta(datiCarta) {
    return { id: randomUUID(), ...validaCarta(datiCarta) };
  }

  /** Aggiunge una carta a un mazzo. Ritorna { mazzo, carta } oppure null. */
  async aggiungiCarta(mazzoId, datiCarta) {
    return this._conCoda(async () => {
      const mazzi = await this._leggiMazzi();
      const mazzo = mazzi.find((elemento) => elemento.id === mazzoId);
      if (!mazzo) {
        return null;
      }
      if (!Array.isArray(mazzo.carte)) {
        mazzo.carte = [];
      }
      if (mazzo.carte.length >= MAX_CARTE_PER_MAZZO) {
        throw new ErroreValidazione(
          `Un mazzo può contenere al massimo ${MAX_CARTE_PER_MAZZO} carte.`,
        );
      }

      const carta = this._preparaCarta(datiCarta);
      mazzo.carte.push(carta);
      await this._scriviMazzi(mazzi);
      return { mazzo, carta };
    });
  }

  /**
   * Aggiorna una carta esistente. Accetta anche solo alcune proprietà:
   * le altre restano come erano.
   * Ritorna { mazzo, carta } oppure null se mazzo/carta non esistono.
   */
  async aggiornaCarta(mazzoId, cartaId, modifiche) {
    return this._conCoda(async () => {
      const mazzi = await this._leggiMazzi();
      const mazzo = mazzi.find((elemento) => elemento.id === mazzoId);
      const carta = mazzo?.carte?.find((elemento) => elemento.id === cartaId);
      if (!mazzo || !carta) {
        return null;
      }

      const cambiamenti = modifiche && typeof modifiche === 'object' ? modifiche : {};
      const ha = (chiave) => Object.prototype.hasOwnProperty.call(cambiamenti, chiave);

      const aggiornata = validaCarta({
        domanda: ha('domanda') ? cambiamenti.domanda : carta.domanda,
        risposta: ha('risposta') ? cambiamenti.risposta : carta.risposta,
        suggerimento: ha('suggerimento') ? cambiamenti.suggerimento : carta.suggerimento,
      });

      Object.assign(carta, aggiornata);
      delete carta.immagine;
      await this._scriviMazzi(mazzi);
      return { mazzo, carta };
    });
  }

  /** Elimina una carta. Ritorna { mazzo } oppure null. */
  async eliminaCarta(mazzoId, cartaId) {
    return this._conCoda(async () => {
      const mazzi = await this._leggiMazzi();
      const mazzo = mazzi.find((elemento) => elemento.id === mazzoId);
      if (!mazzo || !Array.isArray(mazzo.carte)) {
        return null;
      }
      const indice = mazzo.carte.findIndex((carta) => carta.id === cartaId);
      if (indice < 0) {
        return null;
      }
      mazzo.carte.splice(indice, 1);
      await this._scriviMazzi(mazzi);
      return { mazzo };
    });
  }
}
