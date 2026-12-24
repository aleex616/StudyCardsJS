/**
 * CONFIGURAZIONE - lettura della API key e del modello Gemini.
 *
 * Il formato del file e' lo stesso del progetto Java (config.properties):
 *   api.key=...
 *   api.model=...
 *
 * Le variabili d'ambiente GEMINI_API_KEY e GEMINI_MODEL hanno la precedenza,
 * cosi' la chiave puo' restare fuori dal progetto anche in fase di consegna.
 */

import fs from 'node:fs';

/** Valore segnaposto presente in config.properties.example. */
export const SEGNAPOSTO_CHIAVE = 'INSERISCI_QUI_LA_TUA_API_KEY';

/** Modello usato se config.properties non indica nulla. */
export const MODELLO_PREDEFINITO = 'gemini-2.5-flash';

/**
 * Legge un file .properties in modo semplice (righe "chiave=valore").
 * Non serve una libreria: bastano trim e split sul primo "=".
 *
 * @param {string} percorso file da leggere
 * @returns {Record<string, string>} coppie chiave/valore
 */
export function leggiProprieta(percorso) {
  const proprieta = {};
  if (!fs.existsSync(percorso)) {
    return proprieta;
  }

  const contenuto = fs.readFileSync(percorso, 'utf8');
  for (const rigaGrezza of contenuto.split(/\r?\n/)) {
    const riga = rigaGrezza.trim();
    if (riga === '' || riga.startsWith('#') || riga.startsWith('!')) {
      continue;
    }

    const separatore = riga.indexOf('=');
    if (separatore < 1) {
      continue;
    }

    const chiave = riga.slice(0, separatore).trim();
    const valore = riga.slice(separatore + 1).trim();
    proprieta[chiave] = valore;
  }
  return proprieta;
}

/**
 * Costruisce la configurazione effettiva dell'applicazione.
 *
 * @param {object} opzioni
 * @param {string} [opzioni.percorsoConfig] percorso di config.properties
 * @param {Record<string, string | undefined>} [opzioni.ambiente] variabili d'ambiente
 * @returns {{ apiKey: string, modello: string, configurato: boolean }}
 */
export function caricaConfigurazione({
  percorsoConfig,
  ambiente = process.env,
} = {}) {
  const proprieta = percorsoConfig ? leggiProprieta(percorsoConfig) : {};

  const apiKey = (ambiente.GEMINI_API_KEY || proprieta['api.key'] || '').trim();
  const modello =
    (ambiente.GEMINI_MODEL || proprieta['api.model'] || '').trim() ||
    MODELLO_PREDEFINITO;

  // La chiave e' utilizzabile solo se presente e diversa dal segnaposto.
  const configurato = apiKey !== '' && apiKey !== SEGNAPOSTO_CHIAVE;

  return { apiKey, modello, configurato };
}
