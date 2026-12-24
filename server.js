#!/usr/bin/env node
/**
 * SERVER.JS - punto di ingresso del backend Node.js di StudyCards.
 *
 * Il server ha tre compiti:
 *  1. servire l'interfaccia presente in public/ (HTML, CSS, JS, SVG);
 *  2. esporre le API REST usate dal browser (/api/...);
 *  3. salvare i mazzi in data/ tramite lib/archivio.js.
 *
 * Usa solo moduli integrati in Node (http, fs, path, crypto): nessuna
 * dipendenza da installare. Avvio:  npm start  (oppure  node server.js)
 */

import http from 'node:http';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

import { Archivio } from './lib/archivio.js';
import { caricaConfigurazione } from './lib/configurazione.js';
import { MAZZO_ESEMPIO, copiaMazzoEsempio } from './lib/esempio.js';
import { ErroreLLM, ServizioLLM } from './lib/servizioLLM.js';
import {
  ErroreValidazione,
  LIMITE_ALLEGATO_BYTE,
  LIMITE_ALLEGATI_TOTALE_BYTE,
  LIMITE_JSON_BYTE,
  MAX_ALLEGATI,
  pulisciRiga,
  validaAllegati,
  validaNuovoMazzo,
} from './lib/validazione.js';

const RADICE = path.dirname(fileURLToPath(import.meta.url));
const CARTELLA_PUBBLICA = path.join(RADICE, 'public');
const CARTELLA_DATI = path.join(RADICE, 'data');
const PERCORSO_CONFIG = path.join(RADICE, 'config.properties');
const ID_ESEMPIO = MAZZO_ESEMPIO.id;
const VERSIONE = '2.0.0';

/** Tipi MIME dei file che il server può mandare al browser. */
const TIPI_FILE = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml; charset=utf-8',
  '.ico': 'image/x-icon',
  '.txt': 'text/plain; charset=utf-8',
};

/**
 * Content Security Policy per l'HTML: niente script o stili inline estranei.
 * L'interfaccia non carica immagini o risorse esterne: solo file del server.
 */
const CSP_PAGINA = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self'",
  "img-src 'self' data:",
  "connect-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'none'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join('; ');

// ---------------------------------------------------------------------------
//  RISPOSTE HTTP
// ---------------------------------------------------------------------------

function inviaJson(res, stato, dati, intestazioniExtra = {}) {
  const corpo = JSON.stringify(dati);
  res.writeHead(stato, {
    'Content-Type': 'application/json; charset=utf-8',
    'Content-Length': Buffer.byteLength(corpo),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...intestazioniExtra,
  });
  res.end(corpo);
}

function inviaTesto(res, stato, testo, intestazioniExtra = {}) {
  res.writeHead(stato, {
    'Content-Type': 'text/plain; charset=utf-8',
    'Content-Length': Buffer.byteLength(testo),
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff',
    ...intestazioniExtra,
  });
  res.end(testo);
}

// ---------------------------------------------------------------------------
//  LETTURA DEL CORPO DELLE RICHIESTE
// ---------------------------------------------------------------------------

/** Verifica che le richieste con un corpo siano dichiarate come JSON. */
function richiediJson(req) {
  const tipo = String(req.headers['content-type'] || '').toLowerCase();
  if (!tipo.startsWith('application/json')) {
    throw new ErroreValidazione(
      'Content-Type non supportato: invia application/json.',
      415,
      'CONTENT_TYPE',
    );
  }
}

/** Legge il corpo (entro un limite) e lo interpreta come oggetto JSON. */
async function leggiCorpoJson(req, limite = LIMITE_JSON_BYTE) {
  const parti = [];
  let totale = 0;

  try {
    for await (const parte of req) {
      totale += parte.length;
      if (totale > limite) {
        throw new ErroreValidazione(
          'La richiesta è troppo grande.',
          413,
          'TROPPO_GRANDE',
        );
      }
      parti.push(parte);
    }
  } catch (errore) {
    if (errore instanceof ErroreValidazione) {
      throw errore;
    }
    throw new ErroreValidazione('Impossibile leggere il corpo della richiesta.');
  }

  if (totale === 0) {
    return {};
  }

  let dati;
  try {
    dati = JSON.parse(Buffer.concat(parti).toString('utf8'));
  } catch {
    throw new ErroreValidazione('Il corpo della richiesta non è un JSON valido.');
  }
  if (dati === null || typeof dati !== 'object' || Array.isArray(dati)) {
    throw new ErroreValidazione('Il corpo della richiesta deve essere un oggetto JSON.');
  }
  return dati;
}

/** Decodifica un segmento dell'URL lanciando un errore pulito se è malformato. */
function decodificaSegmento(valore) {
  try {
    return decodeURIComponent(valore);
  } catch {
    throw new ErroreValidazione('Indirizzo non valido.', 400, 'INDIRIZZO');
  }
}

// ---------------------------------------------------------------------------
//  FUNZIONI DI SUPPORTO PER I MAZZI
// ---------------------------------------------------------------------------

/** Versione leggera di un mazzo, usata negli elenchi. */
function riassumiMazzo(mazzo) {
  const carte = Array.isArray(mazzo.carte) ? mazzo.carte : [];
  return {
    id: mazzo.id,
    titolo: mazzo.titolo,
    argomento: mazzo.argomento ?? '',
    descrizione: mazzo.descrizione ?? '',
    fonte: mazzo.fonte ?? 'manuale',
    creatoIl: mazzo.creatoIl ?? null,
    solaLettura: Boolean(mazzo.solaLettura),
    numeroCarte: carte.length,
  };
}

/** Titolo leggibile per un mazzo generato: argomento con l'iniziale maiuscola. */
function creaTitolo(argomento) {
  const pulito = pulisciRiga(argomento);
  if (pulito === '') {
    return 'Mazzo senza titolo';
  }
  return `${pulito.charAt(0).toUpperCase()}${pulito.slice(1)}`.slice(0, 80).trim();
}

/** Titolo ricavato dal nome dell'allegato quando manca l'argomento. */
function creaTitoloDaFile(nomeFile) {
  const senzaEstensione = pulisciRiga(nomeFile)
    .replace(/\.[A-Za-z0-9]{1,6}$/, '')
    .replace(/[_.-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (senzaEstensione.length < 2) {
    return 'Mazzo da documento';
  }
  return `${senzaEstensione.charAt(0).toUpperCase()}${senzaEstensione.slice(1)}`
    .slice(0, 80)
    .trim();
}

function mazzoNonTrovato() {
  return new ErroreValidazione('Mazzo non trovato.', 404, 'NON_TROVATO');
}

function cartaNonTrovata() {
  return new ErroreValidazione('Carta non trovata.', 404, 'NON_TROVATA');
}

/** Il mazzo di esempio è di sola lettura: ogni modifica viene rifiutata. */
function verificaModificabile(idMazzo) {
  if (idMazzo === ID_ESEMPIO) {
    throw new ErroreValidazione(
      'Il mazzo di esempio è di sola lettura: crea un tuo mazzo per modificarlo.',
      403,
      'SOLA_LETTURA',
    );
  }
}

function metodoNonConsentito(res, consentiti) {
  inviaJson(
    res,
    405,
    { errore: `Metodo non consentito. Metodi ammessi: ${consentiti.join(', ')}.`, codice: 'METODO' },
    { Allow: consentiti.join(', ') },
  );
}

// ---------------------------------------------------------------------------
//  SERVIZIO DI FILE STATICI
// ---------------------------------------------------------------------------

async function inviaFile(res, file, tipo, cache, csp = null) {
  const contenuto = await fsp.readFile(file);
  const intestazioni = {
    'Content-Type': tipo,
    'Content-Length': contenuto.length,
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control': cache,
  };
  if (csp) {
    intestazioni['Content-Security-Policy'] = csp;
  }
  res.writeHead(200, intestazioni);
  res.end(contenuto);
}

/**
 * Serve un file da una cartella, impedendo di uscire dalla cartella stessa
 * (path traversal) con richieste tipo /../config.properties.
 */
async function serviFileStatico(req, res, cartellaRadice, percorsoTutto) {
  if (req.method !== 'GET' && req.method !== 'HEAD') {
    inviaTesto(res, 405, 'Metodo non consentito.', { Allow: 'GET, HEAD' });
    return;
  }

  let percorso;
  try {
    percorso = decodeURIComponent(percorsoTutto);
  } catch {
    inviaTesto(res, 400, 'Indirizzo non valido.');
    return;
  }
  if (percorso.includes('\0')) {
    inviaTesto(res, 400, 'Indirizzo non valido.');
    return;
  }
  if (percorso === '/' || percorso === '') {
    percorso = '/index.html';
  }

  const radice = path.resolve(cartellaRadice);
  const file = path.resolve(radice, percorso.replace(/^\/+/, ''));
  if (file !== radice && !file.startsWith(radice + path.sep)) {
    inviaTesto(res, 403, 'Accesso negato.');
    return;
  }

  let informazioni;
  try {
    informazioni = await fsp.stat(file);
  } catch {
    inviaTesto(res, 404, 'File non trovato.');
    return;
  }
  if (!informazioni.isFile()) {
    inviaTesto(res, 404, 'File non trovato.');
    return;
  }

  const estensione = path.extname(file).toLowerCase();
  const tipo = TIPI_FILE[estensione] || 'application/octet-stream';
  const csp = estensione === '.html' ? CSP_PAGINA : null;

  if (req.method === 'HEAD') {
    res.writeHead(200, {
      'Content-Type': tipo,
      'Content-Length': informazioni.size,
      'X-Content-Type-Options': 'nosniff',
      'Cache-Control': 'no-cache',
      ...(csp ? { 'Content-Security-Policy': csp } : {}),
    });
    res.end();
    return;
  }

  await inviaFile(res, file, tipo, 'no-cache', csp);
}

// ---------------------------------------------------------------------------
//  GESTIONE DELLE RICHIESTE
// ---------------------------------------------------------------------------

async function gestisciRichiesta(req, res, contesto) {
  const { archivio, servizioLLM, configurazione, logger } = contesto;

  let indirizzo;
  try {
    indirizzo = new URL(req.url, 'http://localhost');
  } catch {
    inviaTesto(res, 400, 'Indirizzo non valido.');
    return;
  }
  const percorso = indirizzo.pathname;
  const metodo = req.method || 'GET';

  // --------------------------- API: stato e mazzi ---------------------------

  if (percorso === '/api/stato') {
    if (metodo !== 'GET') {
      metodoNonConsentito(res, ['GET']);
      return;
    }
    inviaJson(res, 200, {
      versione: VERSIONE,
      configurato: Boolean(configurazione.configurato),
      modello: configurazione.modello,
      maxAllegati: MAX_ALLEGATI,
      limiteAllegatoMb: Math.round(LIMITE_ALLEGATO_BYTE / (1024 * 1024)),
      limiteAllegatiTotaleMb: Math.round(LIMITE_ALLEGATI_TOTALE_BYTE / (1024 * 1024)),
      // La apiKey non viene mai mandata al browser.
    });
    return;
  }

  if (percorso === '/api/mazzi') {
    if (metodo === 'GET') {
      const tuoiMazzi = await archivio.elenca();
      inviaJson(res, 200, {
        mazzi: [riassumiMazzo(MAZZO_ESEMPIO), ...tuoiMazzi.map(riassumiMazzo)],
      });
      return;
    }
    if (metodo === 'POST') {
      richiediJson(req);
      const corpo = await leggiCorpoJson(req);
      const { titolo, argomento } = validaNuovoMazzo(corpo);
      const mazzo = await archivio.crea({
        titolo,
        argomento,
        descrizione: 'Mazzo creato a mano, carta per carta.',
        fonte: 'manuale',
        carte: [],
      });
      inviaJson(res, 201, { mazzo });
      return;
    }
    metodoNonConsentito(res, ['GET', 'POST']);
    return;
  }

  if (percorso === '/api/mazzi/genera') {
    if (metodo !== 'POST') {
      metodoNonConsentito(res, ['POST']);
      return;
    }
    richiediJson(req);
    const corpo = await leggiCorpoJson(req);

    // Decodifica e controlla gli allegati (immagini o PDF); poi il servizio
    // valida argomento e numero e chiama Gemini.
    const allegati = validaAllegati(corpo.allegati);
    const carte = await servizioLLM.generaFlashcard(corpo.argomento, corpo.numeroCarte, allegati);
    const argomentoPulito = pulisciRiga(corpo.argomento);

    const titolo =
      argomentoPulito === '' && allegati.length > 0
        ? creaTitoloDaFile(allegati[0].nome)
        : creaTitolo(argomentoPulito);
    const etichettaMateriale =
      allegati.length === 0
        ? ''
        : allegati.length === 1
          ? `Materiale: ${allegati[0].nome}`
          : `Materiale: ${allegati[0].nome} e altri ${allegati.length - 1}`;
    const descrizione =
      allegati.length === 0
        ? `Mazzo generato con Gemini (${carte.length} carte).`
        : `Mazzo generato con Gemini da ${
            allegati.length === 1 ? `«${allegati[0].nome}»` : `${allegati.length} allegati`
          } (${carte.length} carte).`;

    const mazzo = await archivio.crea({
      titolo,
      argomento: (argomentoPulito || etichettaMateriale).slice(0, 120),
      descrizione,
      fonte: 'gemini',
      carte,
    });
    inviaJson(res, 201, { mazzo });
    return;
  }

  if (percorso === '/api/mazzi/esempio') {
    if (metodo !== 'GET') {
      metodoNonConsentito(res, ['GET']);
      return;
    }
    inviaJson(res, 200, { mazzo: copiaMazzoEsempio() });
    return;
  }

  // --------------------------- API: /api/mazzi/:id ---------------------------

  const corrispondenzaMazzo = percorso.match(/^\/api\/mazzi\/([^/]+)$/);
  if (corrispondenzaMazzo) {
    const idMazzo = decodificaSegmento(corrispondenzaMazzo[1]);

    if (metodo === 'GET') {
      const mazzo =
        idMazzo === ID_ESEMPIO ? copiaMazzoEsempio() : await archivio.leggi(idMazzo);
      if (!mazzo) {
        throw mazzoNonTrovato();
      }
      inviaJson(res, 200, { mazzo });
      return;
    }

    if (metodo === 'DELETE') {
      verificaModificabile(idMazzo);
      const eliminato = await archivio.elimina(idMazzo);
      if (!eliminato) {
        throw mazzoNonTrovato();
      }
      inviaJson(res, 200, { ok: true });
      return;
    }

    metodoNonConsentito(res, ['GET', 'DELETE']);
    return;
  }

  // ----------------------- API: /api/mazzi/:id/carte ------------------------

  const corrispondenzaCarte = percorso.match(/^\/api\/mazzi\/([^/]+)\/carte$/);
  if (corrispondenzaCarte) {
    if (metodo !== 'POST') {
      metodoNonConsentito(res, ['POST']);
      return;
    }
    const idMazzo = decodificaSegmento(corrispondenzaCarte[1]);
    verificaModificabile(idMazzo);
    richiediJson(req);
    const corpo = await leggiCorpoJson(req);

    const risultato = await archivio.aggiungiCarta(idMazzo, corpo);
    if (!risultato) {
      throw mazzoNonTrovato();
    }
    inviaJson(res, 201, risultato);
    return;
  }

  // ------------------ API: /api/mazzi/:id/carte/:cartaId --------------------

  const corrispondenzaCarta = percorso.match(
    /^\/api\/mazzi\/([^/]+)\/carte\/([^/]+)$/,
  );
  if (corrispondenzaCarta) {
    const idMazzo = decodificaSegmento(corrispondenzaCarta[1]);
    const idCarta = decodificaSegmento(corrispondenzaCarta[2]);
    verificaModificabile(idMazzo);

    if (metodo === 'PUT') {
      richiediJson(req);
      const corpo = await leggiCorpoJson(req);
      const risultato = await archivio.aggiornaCarta(idMazzo, idCarta, corpo);
      if (!risultato) {
        throw cartaNonTrovata();
      }
      inviaJson(res, 200, risultato);
      return;
    }

    if (metodo === 'DELETE') {
      const risultato = await archivio.eliminaCarta(idMazzo, idCarta);
      if (!risultato) {
        throw cartaNonTrovata();
      }
      inviaJson(res, 200, risultato);
      return;
    }

    metodoNonConsentito(res, ['PUT', 'DELETE']);
    return;
  }

  if (percorso === '/api' || percorso.startsWith('/api/')) {
    inviaJson(res, 404, { errore: 'Risorsa API non trovata.', codice: 'NON_TROVATA' });
    return;
  }

  // ------------------------------- FILE PUBBLICI ----------------------------

  await serviFileStatico(req, res, contesto.cartellaPubblica, percorso);
}

function gestisciErrore(errore, res, logger) {
  if (res.headersSent) {
    res.destroy();
    return;
  }

  if (errore instanceof ErroreValidazione || errore instanceof ErroreLLM) {
    inviaJson(res, errore.stato || 400, {
      errore: errore.message,
      codice: errore.codice || 'ERRORE',
    });
    return;
  }

  // Errore imprevisto: i dettagli restano nel terminale, non nel browser.
  logger?.error?.('[StudyCards] Errore interno:', errore);
  inviaJson(res, 500, {
    errore: 'Errore interno del server. Controlla il terminale per i dettagli.',
    codice: 'INTERNO',
  });
}

/**
 * Crea (senza metterlo in ascolto) il server HTTP con le dipendenze indicate.
 * L'esportazione serve anche ai test di integrazione.
 */
export function creaServer({
  archivio,
  servizioLLM,
  configurazione,
  cartellaPubblica = CARTELLA_PUBBLICA,
  logger = console,
} = {}) {
  if (!archivio || !servizioLLM) {
    throw new Error('creaServer richiede archivio e servizioLLM.');
  }

  const contesto = {
    archivio,
    servizioLLM,
    configurazione: configurazione ?? {
      configurato: servizioLLM.configurato,
      modello: servizioLLM.modello,
    },
    cartellaPubblica,
    logger,
  };

  return http.createServer((req, res) => {
    gestisciRichiesta(req, res, contesto).catch((errore) => {
      gestisciErrore(errore, res, logger);
    });
  });
}

// ---------------------------------------------------------------------------
//  AVVIO DA RIGA DI COMANDO
// ---------------------------------------------------------------------------

async function avvia() {
  const configurazione = caricaConfigurazione({ percorsoConfig: PERCORSO_CONFIG });

  const archivio = new Archivio({ cartellaDati: CARTELLA_DATI });
  await archivio.inizializza();

  const servizioLLM = ServizioLLM.daConfigurazione(configurazione);
  const server = creaServer({ archivio, servizioLLM, configurazione, logger: console });

  const porta = Number.parseInt(process.env.PORT ?? '3000', 10);
  if (!Number.isInteger(porta) || porta < 0 || porta > 65535) {
    throw new Error('PORT non valido: usa un numero tra 0 e 65535.');
  }
  const host = process.env.HOST || '127.0.0.1';

  server.on('error', (errore) => {
    if (errore.code === 'EADDRINUSE') {
      console.error(
        `\nLa porta ${porta} è già in uso. Chiudi l'altro processo oppure avvia con:\n  PORT=${porta + 1} npm start\n`,
      );
    } else {
      console.error('\nErrore del server:', errore.message);
    }
    process.exitCode = 1;
  });

  server.listen(porta, host, () => {
    const indirizzo = server.address();
    const portaReale = typeof indirizzo === 'object' && indirizzo ? indirizzo.port : porta;
    console.log('');
    console.log('StudyCards - server avviato');
    console.log(`  Indirizzo : http://${host}:${portaReale}`);
    console.log(
      configurazione.configurato
        ? `  Gemini    : configurato (modello ${configurazione.modello})`
        : '  Gemini    : non configurato (mancano api.key o GEMINI_API_KEY)',
    );
    console.log(`  Dati      : ${CARTELLA_DATI}`);
    console.log('  Per fermare il server: Ctrl+C');
    console.log('');
  });
}

const eseguitoDirettamente =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (eseguitoDirettamente) {
  avvia().catch((errore) => {
    console.error('\nAvvio non riuscito:', errore.message);
    process.exitCode = 1;
  });
}

export { avvia, CARTELLA_PUBBLICA, CARTELLA_DATI, PERCORSO_CONFIG, VERSIONE };
