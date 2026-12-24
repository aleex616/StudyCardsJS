/**
 * APP.JS - logica dell'interfaccia di StudyCards.
 *
 * Divide il lavoro in quattro aree:
 *  1. libreria dei mazzi (caricamento, generazione, eliminazione);
 *  2. studio (motore SessioneStudio + flip 3D + valutazione + riepilogo);
 *  3. editor delle carte (pannello laterale + dialogo domanda/risposta);
 *  4. dialoghi e scorciatoie da tastiera.
 *
 * Tutto il testo che arriva dal server viene inserito con textContent:
 * niente innerHTML con dati esterni (difesa da XSS).
 */

import { api } from './api.js';
import { SessioneStudio } from './sessione.js';

// ---------------------------------------------------------------------------
//  RIFERIMENTI AL DOM
// ---------------------------------------------------------------------------

const $ = (id) => document.getElementById(id);

const el = {
  // testata e viste
  marchio: $('marchio'),
  statoLlm: $('stato-llm'),
  vistaMazzi: $('vista-mazzi'),
  vistaStudio: $('vista-studio'),
  titoloPagina: $('titolo-pagina'),

  // libreria / generazione
  formGenera: $('form-genera'),
  argomento: $('argomento'),
  numeroCarte: $('numero-carte'),
  allegatiGenera: $('allegati-genera'),
  elencoAllegatiGenera: $('elenco-allegati-genera'),
  statoAllegati: $('stato-allegati'),
  rimuoviAllegati: $('rimuovi-allegati'),
  bottoneGenera: $('bottone-genera'),
  messaggioGenera: $('messaggio-genera'),
  avvisoConfigurazione: $('avviso-configurazione'),
  apriNuovoMazzo: $('apri-nuovo-mazzo'),
  conteggioMazzi: $('conteggio-mazzi'),
  messaggioLibreria: $('messaggio-libreria'),
  elencoMazzi: $('elenco-mazzi'),

  // studio
  bottoneTorna: $('bottone-torna'),
  origineMazzo: $('origine-mazzo'),
  titoloMazzo: $('titolo-mazzo'),
  avanzamento: $('avanzamento'),
  etichettaContatore: $('etichetta-contatore'),
  barraProgresso: $('barra-progresso'),
  barraProgressoRiempimento: $('barra-progresso-riempimento'),
  annuncioStudio: $('annuncio-studio'),
  palcoStudio: $('palco-studio'),
  carta: $('carta'),
  facciaFronte: $('faccia-fronte'),
  facciaRetro: $('faccia-retro'),
  testoFronte: $('testo-fronte'),
  testoRetro: $('testo-retro'),
  riferimentoFronte: $('riferimento-fronte'),
  riferimentoRetro: $('riferimento-retro'),
  riepilogo: $('riepilogo'),
  riepilogoFrase: $('riepilogo-frase'),
  riepilogoCarte: $('riepilogo-carte'),
  riepilogoGiri: $('riepilogo-giri'),
  riepilogoGiuste: $('riepilogo-giuste'),
  riepilogoErrori: $('riepilogo-errori'),
  riepilogoNota: $('riepilogo-nota'),
  bottoneRiprova: $('bottone-riprova'),
  bottoneTornaRiepilogo: $('bottone-torna-riepilogo'),
  azioniStudio: $('azioni-studio'),
  bottoneSbagliata: $('bottone-sbagliata'),
  bottoneGiusta: $('bottone-giusta'),
  studioVuoto: $('studio-vuoto'),
  bottoneAggiungiDaVuoto: $('bottone-aggiungi-da-vuoto'),

  // editor carte
  pannelloCarte: $('pannello-carte'),
  chiudiPannelloCarte: $('chiudi-pannello-carte'),
  sottotitoloPannelloCarte: $('sottotitolo-pannello-carte'),
  messaggioEditor: $('messaggio-editor'),
  elencoCarteEditor: $('elenco-carte-editor'),
  aggiungiCarta: $('aggiungi-carta'),

  // dialogo carta
  dialogCarta: $('dialog-carta'),
  formCarta: $('form-carta'),
  occhielloDialogCarta: $('occhiello-dialog-carta'),
  titoloDialogCarta: $('titolo-dialog-carta'),
  cartaDomanda: $('carta-domanda'),
  cartaRisposta: $('carta-risposta'),
  cartaSuggerimento: $('carta-suggerimento'),
  messaggioCarta: $('messaggio-carta'),
  annullaCarta: $('annulla-carta'),
  salvaCarta: $('salva-carta'),

  // dialogo nuovo mazzo manuale
  dialogNuovoMazzo: $('dialog-nuovo-mazzo'),
  formNuovoMazzo: $('form-nuovo-mazzo'),
  nuovoTitolo: $('nuovo-titolo'),
  nuovoArgomento: $('nuovo-argomento'),
  messaggioNuovoMazzo: $('messaggio-nuovo-mazzo'),
  annullaNuovoMazzo: $('annulla-nuovo-mazzo'),
  creaMazzo: $('crea-mazzo'),
};

// ---------------------------------------------------------------------------
//  STATO DELL'APPLICAZIONE
// ---------------------------------------------------------------------------

const FONTI = { esempio: 'Esempio', gemini: 'Gemini', manuale: 'Manuale' };
const TIPI_ALLEGATO_ACCETTATI = ['image/png', 'image/jpeg', 'image/webp', 'application/pdf'];
const LIMITE_ALLEGATO_BYTE = 8 * 1024 * 1024;
const LIMITE_ALLEGATI_TOTALE_BYTE = 12 * 1024 * 1024;
const MAX_ALLEGATI = 3;

const stato = {
  configurazione: null,
  mazzi: [],
  vista: 'mazzi',
  richiestaMazzi: 0,
  generazioneInCorso: false,
  caricamentoMazzo: false,
  mazzoAttivo: null,
  sessione: null,
  allegati: [], // { nome, tipo, dimensione, dataUrl } per la generazione
  editor: {
    mazzo: null,
    cartaInModifica: null,
    salvataggioInCorso: false,
  },
  creazioneMazzoInCorso: false,
};

// ---------------------------------------------------------------------------
//  PICCOLI AIUTANTI
// ---------------------------------------------------------------------------

function creaElemento(tag, classe = '', testo = '') {
  const elemento = document.createElement(tag);
  if (classe !== '') {
    elemento.className = classe;
  }
  if (testo !== '') {
    elemento.textContent = testo;
  }
  return elemento;
}

function impostaMessaggio(elemento, testo, tipo = '') {
  elemento.textContent = testo;
  if (tipo === '') {
    delete elemento.dataset.tipo;
  } else {
    elemento.dataset.tipo = tipo;
  }
}

/** Disabilita un pulsante e ne cambia l'etichetta durante un'operazione. */
function impostaOccupato(bottone, occupato, testoOccupato = '') {
  if (occupato) {
    if (!bottone.dataset.testoOriginale) {
      bottone.dataset.testoOriginale = bottone.textContent.trim();
    }
    bottone.disabled = true;
    bottone.textContent = testoOccupato;
    bottone.setAttribute('aria-busy', 'true');
  } else {
    bottone.disabled = false;
    bottone.textContent = bottone.dataset.testoOriginale || bottone.textContent;
    bottone.removeAttribute('aria-busy');
  }
}

function formattaData(iso) {
  const data = new Date(iso);
  if (Number.isNaN(data.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('it-IT', { day: 'numeric', month: 'short', year: 'numeric' })
    .format(data)
    .replace('.', '');
}

function formattaPeso(byte) {
  if (byte < 1024) {
    return `${byte} B`;
  }
  if (byte < 1024 * 1024) {
    return `${Math.round(byte / 1024)} KB`;
  }
  return `${(byte / (1024 * 1024)).toFixed(1).replace('.', ',')} MB`;
}

function etichettaTipoAllegato(tipo) {
  if (tipo === 'application/pdf') return 'PDF';
  if (tipo === 'image/png') return 'PNG';
  if (tipo === 'image/jpeg') return 'JPG';
  if (tipo === 'image/webp') return 'WebP';
  return 'File';
}

function leggiFileComeDataUrl(file) {
  return new Promise((risolvi, rifiuta) => {
    const lettore = new FileReader();
    lettore.onload = () => risolvi(String(lettore.result));
    lettore.onerror = () => rifiuta(new Error('lettura non riuscita'));
    lettore.readAsDataURL(file);
  });
}

/** Ridisegna l'elenco degli allegati scelti per la generazione. */
function disegnaAllegati() {
  el.elencoAllegatiGenera.replaceChildren();
  const allegati = stato.allegati;

  for (const [indice, allegato] of allegati.entries()) {
    const voce = creaElemento('li', 'allegato');
    voce.append(
      creaElemento('span', 'allegato__tipo', etichettaTipoAllegato(allegato.tipo)),
      creaElemento('span', 'allegato__nome', allegato.nome),
      creaElemento('span', 'allegato__peso', formattaPeso(allegato.dimensione)),
    );
    voce.title = allegato.nome;

    const togli = creaElemento('button', 'bottone bottone--testo bottone--piccolo', 'Togli');
    togli.type = 'button';
    togli.setAttribute('aria-label', `Rimuovi l'allegato ${allegato.nome}`);
    togli.addEventListener('click', () => {
      stato.allegati = stato.allegati.filter((elemento) => elemento !== allegato);
      disegnaAllegati();
    });
    voce.append(togli);
    el.elencoAllegatiGenera.append(voce);
  }

  el.rimuoviAllegati.hidden = allegati.length === 0;
  el.statoAllegati.textContent =
    allegati.length === 0
      ? 'Nessun file selezionato'
      : `${allegati.length} ${allegati.length === 1 ? 'file selezionato' : 'file selezionati'}`;
}

/** Legge e controlla i file scelti per la generazione (immagini o PDF). */
async function scegliAllegati() {
  const scelti = Array.from(el.allegatiGenera.files ?? []);
  el.allegatiGenera.value = '';
  if (scelti.length === 0) {
    return;
  }

  impostaMessaggio(el.messaggioGenera, '', '');
  const errori = [];

  for (const file of scelti) {
    if (stato.allegati.length >= MAX_ALLEGATI) {
      errori.push(`Puoi allegare al massimo ${MAX_ALLEGATI} file.`);
      break;
    }
    if (!TIPI_ALLEGATO_ACCETTATI.includes(file.type)) {
      errori.push(`«${file.name}»: formato non supportato (usa PDF, PNG, JPG o WebP).`);
      continue;
    }
    if (file.size === 0) {
      errori.push(`«${file.name}»: il file è vuoto.`);
      continue;
    }
    if (file.size > LIMITE_ALLEGATO_BYTE) {
      errori.push(`«${file.name}»: supera il limite di 8 MB.`);
      continue;
    }
    const totaleAttuale = stato.allegati.reduce((somma, elemento) => somma + elemento.dimensione, 0);
    if (totaleAttuale + file.size > LIMITE_ALLEGATI_TOTALE_BYTE) {
      errori.push(`«${file.name}»: gli allegati insieme superano il limite di 12 MB.`);
      continue;
    }
    if (
      stato.allegati.some(
        (elemento) => elemento.nome === file.name && elemento.dimensione === file.size,
      )
    ) {
      errori.push(`«${file.name}»: è già tra gli allegati.`);
      continue;
    }

    try {
      const dataUrl = await leggiFileComeDataUrl(file);
      stato.allegati.push({ nome: file.name, tipo: file.type, dimensione: file.size, dataUrl });
    } catch {
      errori.push(`«${file.name}»: non riesco a leggere il file.`);
    }
  }

  disegnaAllegati();
  if (errori.length > 0) {
    impostaMessaggio(el.messaggioGenera, errori.join(' '), 'errore');
  }
}

function apriModale(dialogo) {
  if (!dialogo.open) {
    dialogo.showModal();
  }
  document.body.classList.add('modale-aperto');
}

function segnaCampoErrore(input) {
  input.closest('.campo')?.classList.add('campo--errore');
}

function pulisciErroriCampi(form) {
  for (const campo of form.querySelectorAll('.campo--errore')) {
    campo.classList.remove('campo--errore');
  }
}

// ---------------------------------------------------------------------------
//  STATO DEL SERVER (chiave Gemini configurata o no)
// ---------------------------------------------------------------------------

async function caricaStatoServer() {
  try {
    const dati = await api.stato();
    stato.configurazione = dati;
    if (dati.configurato) {
      el.statoLlm.dataset.stato = 'ok';
      el.statoLlm.textContent = `Gemini configurato · ${dati.modello}`;
      el.avvisoConfigurazione.hidden = true;
      el.avvisoConfigurazione.textContent = '';
    } else {
      el.statoLlm.dataset.stato = 'assente';
      el.statoLlm.textContent = 'Chiave API non configurata';
      el.avvisoConfigurazione.hidden = false;
      el.avvisoConfigurazione.textContent =
        'Per generare mazzi con Gemini manca la chiave API.\n' +
        'Copia config.properties.example in config.properties e inserisci api.key ' +
        "(oppure imposta la variabile d'ambiente GEMINI_API_KEY), poi riavvia il server.\n" +
        'Nel frattempo puoi studiare il mazzo di esempio o creare un mazzo manuale.';
    }
  } catch {
    stato.configurazione = null;
    el.statoLlm.dataset.stato = 'errore';
    el.statoLlm.textContent = 'Server non raggiungibile';
  }
}

// ---------------------------------------------------------------------------
//  LIBRERIA DEI MAZZI
// ---------------------------------------------------------------------------

async function caricaMazzi({ messaggio = '', tipoMessaggio = '' } = {}) {
  const idRichiesta = ++stato.richiestaMazzi;
  try {
    const dati = await api.elencaMazzi();
    if (idRichiesta !== stato.richiestaMazzi) {
      return; // nel frattempo è partita una richiesta più recente
    }
    stato.mazzi = Array.isArray(dati?.mazzi) ? dati.mazzi : [];
    disegnaLibreria();
    if (messaggio !== '') {
      impostaMessaggio(el.messaggioLibreria, messaggio, tipoMessaggio);
    }
  } catch (errore) {
    if (idRichiesta !== stato.richiestaMazzi) {
      return;
    }
    el.elencoMazzi.replaceChildren();
    el.elencoMazzi.append(
      creaElemento(
        'li',
        'voce-in-attesa',
        `Non riesco a caricare i mazzi: ${errore.message}`,
      ),
    );
    el.conteggioMazzi.textContent = '';
  }
}

function disegnaLibreria() {
  el.elencoMazzi.replaceChildren();
  const totale = stato.mazzi.length;
  el.conteggioMazzi.textContent = `${totale} ${totale === 1 ? 'mazzo' : 'mazzi'} in libreria`;

  if (totale === 0) {
    el.elencoMazzi.append(
      creaElemento('li', 'voce-in-attesa', 'Nessun mazzo disponibile. Creane uno qui accanto.'),
    );
    return;
  }
  for (const mazzo of stato.mazzi) {
    el.elencoMazzi.append(creaVoceMazzo(mazzo));
  }
}

function creaVoceMazzo(mazzo) {
  const voce = creaElemento('li', 'mazzo');
  const numeroCarte = Number(mazzo.numeroCarte) || 0;

  // Numero di carte, come un piccolo schedario.
  const numero = creaElemento('div', 'mazzo__numero');
  numero.setAttribute('aria-hidden', 'true');
  numero.append(
    creaElemento('strong', '', String(numeroCarte).padStart(2, '0')),
    creaElemento('span', '', numeroCarte === 1 ? 'carta' : 'carte'),
  );

  // Corpo: etichette, titolo, argomento.
  const corpo = creaElemento('div', 'mazzo__corpo');
  const metadati = creaElemento('p', 'mazzo__metadati');
  const etichettaFonte = creaElemento(
    'span',
    `etichetta${mazzo.fonte === 'esempio' ? ' etichetta--esempio' : ''}`,
    FONTI[mazzo.fonte] || 'Mazzo',
  );
  metadati.append(etichettaFonte);
  if (mazzo.solaLettura) {
    metadati.append(creaElemento('span', 'etichetta etichetta--sola-lettura', 'Sola lettura'));
  }
  const data = formattaData(mazzo.creatoIl);
  if (data !== '') {
    const tempo = document.createElement('time');
    tempo.dateTime = mazzo.creatoIl;
    tempo.textContent = data;
    metadati.append(tempo);
  }
  const argomento =
    mazzo.argomento || (mazzo.fonte === 'manuale' ? 'Carte scritte a mano' : '');
  corpo.append(
    metadati,
    creaElemento('h3', 'mazzo__titolo', mazzo.titolo || 'Senza titolo'),
    creaElemento('p', 'mazzo__argomento', argomento || 'Nessun argomento indicato'),
  );

  // Azioni.
  const azioni = creaElemento('div', 'mazzo__azioni');
  const titolo = mazzo.titolo || 'Senza titolo';

  const principale = creaElemento(
    'button',
    'bottone bottone--primario bottone--piccolo',
    numeroCarte === 0 ? 'Aggiungi carte' : 'Studia',
  );
  principale.type = 'button';
  principale.setAttribute(
    'aria-label',
    numeroCarte === 0 ? `Aggiungi carte al mazzo «${titolo}»` : `Studia il mazzo «${titolo}»`,
  );
  if (numeroCarte === 0) {
    principale.addEventListener('click', () => {
      void apriEditor(mazzo.id, { concentraAggiungi: true });
    });
  } else {
    principale.addEventListener('click', () => {
      void studiaMazzo(mazzo.id, principale);
    });
  }
  azioni.append(principale);

  if (!mazzo.solaLettura) {
    const bottoneCarte = creaElemento(
      'button',
      'bottone bottone--secondario bottone--piccolo',
      'Carte',
    );
    bottoneCarte.type = 'button';
    bottoneCarte.setAttribute('aria-label', `Gestisci le carte del mazzo «${titolo}»`);
    bottoneCarte.addEventListener('click', () => {
      void apriEditor(mazzo.id);
    });

    const bottoneElimina = creaElemento(
      'button',
      'bottone bottone--testo bottone--piccolo',
      'Elimina',
    );
    bottoneElimina.type = 'button';
    bottoneElimina.setAttribute('aria-label', `Elimina il mazzo «${titolo}»`);
    bottoneElimina.addEventListener('click', () => {
      void eliminaMazzo(mazzo, bottoneElimina);
    });

    azioni.append(bottoneCarte, bottoneElimina);
  }

  voce.append(numero, corpo, azioni);
  return voce;
}

async function eliminaMazzo(mazzo, bottone) {
  const conferma = window.confirm(
    `Eliminare il mazzo «${mazzo.titolo}» con ${mazzo.numeroCarte} ${
      mazzo.numeroCarte === 1 ? 'carta' : 'carte'
    }?`,
  );
  if (!conferma) {
    return;
  }

  bottone.disabled = true;
  impostaMessaggio(el.messaggioLibreria, '', '');
  try {
    await api.eliminaMazzo(mazzo.id);
    await caricaMazzi({ messaggio: `Mazzo «${mazzo.titolo}» eliminato.`, tipoMessaggio: 'ok' });
  } catch (errore) {
    impostaMessaggio(
      el.messaggioLibreria,
      `Non riesco a eliminare il mazzo: ${errore.message}`,
      'errore',
    );
    bottone.disabled = false;
  }
}

async function studiaMazzo(idMazzo, bottone) {
  if (stato.caricamentoMazzo) {
    return;
  }
  stato.caricamentoMazzo = true;
  const testoOriginale = bottone?.textContent ?? '';
  if (bottone) {
    bottone.disabled = true;
    bottone.textContent = 'Apro…';
  }
  impostaMessaggio(el.messaggioLibreria, '', '');

  try {
    const dati = await api.leggiMazzo(idMazzo);
    apriStudio(dati.mazzo);
  } catch (errore) {
    impostaMessaggio(
      el.messaggioLibreria,
      `Non riesco ad aprire il mazzo: ${errore.message}`,
      'errore',
    );
  } finally {
    stato.caricamentoMazzo = false;
    if (bottone) {
      bottone.disabled = false;
      bottone.textContent = testoOriginale;
    }
  }
}

// ---------------------------------------------------------------------------
//  GENERAZIONE CON GEMINI
// ---------------------------------------------------------------------------

async function generaMazzo() {
  if (stato.generazioneInCorso) {
    return;
  }

  pulisciErroriCampi(el.formGenera);
  impostaMessaggio(el.messaggioGenera, '', '');

  const argomento = el.argomento.value.trim().replace(/\s+/g, ' ');
  const testoNumero = el.numeroCarte.value.trim();
  const numeroCarte = testoNumero === '' ? Number.NaN : Number(testoNumero);

  if (argomento === '' && stato.allegati.length === 0) {
    segnaCampoErrore(el.argomento);
    impostaMessaggio(
      el.messaggioGenera,
      "Scrivi un argomento oppure allega un'immagine o un PDF.",
      'errore',
    );
    el.argomento.focus();
    return;
  }
  if (argomento !== '' && argomento.length < 2) {
    segnaCampoErrore(el.argomento);
    impostaMessaggio(el.messaggioGenera, 'Scrivi un argomento di almeno 2 caratteri.', 'errore');
    el.argomento.focus();
    return;
  }
  if (argomento.length > 120) {
    segnaCampoErrore(el.argomento);
    impostaMessaggio(el.messaggioGenera, "L'argomento non può superare 120 caratteri.", 'errore');
    el.argomento.focus();
    return;
  }
  if (!Number.isInteger(numeroCarte) || numeroCarte < 5 || numeroCarte > 40) {
    segnaCampoErrore(el.numeroCarte);
    impostaMessaggio(el.messaggioGenera, 'Il numero di carte deve essere un intero tra 5 e 40.', 'errore');
    el.numeroCarte.focus();
    return;
  }

  stato.generazioneInCorso = true;
  impostaOccupato(el.bottoneGenera, true, 'Generazione in corso…');
  el.argomento.disabled = true;
  el.numeroCarte.disabled = true;
  el.allegatiGenera.disabled = true;
  el.rimuoviAllegati.disabled = true;
  const provenienza =
    stato.allegati.length === 0
      ? `su «${argomento}»`
      : stato.allegati.length === 1
        ? `da «${stato.allegati[0].nome}»`
        : `da ${stato.allegati.length} file allegati`;
  impostaMessaggio(
    el.messaggioGenera,
    `Sto generando ${numeroCarte} flashcard ${provenienza}. Gemini di solito impiega qualche secondo.`,
    'attesa',
  );

  try {
    const allegati = stato.allegati.map(({ nome, dataUrl }) => ({ nome, dataUrl }));
    const dati = await api.generaMazzo(argomento, numeroCarte, allegati);
    const mazzo = dati.mazzo;
    const quante = Array.isArray(mazzo.carte) ? mazzo.carte.length : 0;
    el.argomento.value = '';
    stato.allegati = [];
    disegnaAllegati();
    impostaMessaggio(
      el.messaggioGenera,
      `Mazzo pronto: ${quante} ${quante === 1 ? 'carta' : 'carte'}. Lo trovi in libreria, pronto da studiare.`,
      'ok',
    );
    await caricaMazzi();
  } catch (errore) {
    impostaMessaggio(el.messaggioGenera, errore.message, 'errore');
  } finally {
    stato.generazioneInCorso = false;
    impostaOccupato(el.bottoneGenera, false);
    el.argomento.disabled = false;
    el.numeroCarte.disabled = false;
    el.allegatiGenera.disabled = false;
    el.rimuoviAllegati.disabled = false;
  }
}

// ---------------------------------------------------------------------------
//  VISTE
// ---------------------------------------------------------------------------

function mostraVista(nome) {
  stato.vista = nome;
  const inStudio = nome === 'studio';
  el.vistaMazzi.hidden = inStudio;
  el.vistaStudio.hidden = !inStudio;
  document.title = inStudio
    ? `${stato.mazzoAttivo?.titolo || 'Studio'} — StudyCards`
    : 'StudyCards — Flashcard di studio';
  window.scrollTo({ top: 0 });
}

function tornaAiMazzi() {
  stato.sessione = null;
  stato.mazzoAttivo = null;
  if (el.dialogCarta.open) el.dialogCarta.close();
  if (el.pannelloCarte.open) el.pannelloCarte.close();
  if (el.dialogNuovoMazzo.open) el.dialogNuovoMazzo.close();
  el.riepilogo.hidden = true;
  el.studioVuoto.hidden = true;
  el.palcoStudio.hidden = false;
  el.azioniStudio.hidden = false;
  el.avanzamento.hidden = false;
  el.annuncioStudio.textContent = '';
  el.etichettaContatore.textContent = '—';
  el.barraProgressoRiempimento.style.width = '0%';
  el.carta.classList.remove('carta--girata');
  mostraVista('mazzi');
  el.titoloPagina.focus({ preventScroll: true });
  void caricaMazzi();
}

// ---------------------------------------------------------------------------
//  STUDIO: AVVIO, CARTA 3D, VALUTAZIONE, RIEPILOGO
// ---------------------------------------------------------------------------

function apriStudio(mazzo) {
  stato.mazzoAttivo = mazzo;
  stato.sessione = null;

  mostraVista('studio');
  el.dialogCarta.close();
  el.pannelloCarte.close();

  const fonte = FONTI[mazzo.fonte] || 'Mazzo';
  const dettagli = [fonte];
  if (mazzo.solaLettura) dettagli.push('sola lettura');
  if (mazzo.argomento) dettagli.push(mazzo.argomento);
  el.origineMazzo.textContent = dettagli.join(' · ');
  el.titoloMazzo.textContent = mazzo.titolo || 'Senza titolo';

  el.riepilogo.hidden = true;
  el.studioVuoto.hidden = true;
  el.palcoStudio.hidden = true;
  el.azioniStudio.hidden = true;
  el.avanzamento.hidden = true;

  const carte = Array.isArray(mazzo.carte) ? mazzo.carte : [];
  if (carte.length === 0) {
    el.annuncioStudio.textContent = 'Il mazzo è vuoto: aggiungi una carta per iniziare.';
    el.studioVuoto.hidden = false;
    el.bottoneAggiungiDaVuoto.focus({ preventScroll: true });
    return;
  }

  try {
    stato.sessione = new SessioneStudio(carte);
  } catch (errore) {
    el.annuncioStudio.textContent = `Non riesco ad avviare la sessione: ${errore.message}`;
    return;
  }

  el.palcoStudio.hidden = false;
  el.azioniStudio.hidden = false;
  el.avanzamento.hidden = false;
  el.bottoneSbagliata.disabled = false;
  el.bottoneGiusta.disabled = false;

  const totale = stato.sessione.totaleCarte;
  el.annuncioStudio.textContent =
    `Mazzo pronto: ${totale} ${totale === 1 ? 'carta' : 'carte'}. ` +
    'Clicca la carta o premi Spazio per girarla, poi valuta con Giusta o Sbagliata.';

  preparaCartaCorrente();
}

function aggiornaContatore() {
  const sessione = stato.sessione;
  if (!sessione) {
    return;
  }
  const giro = sessione.numeroGiro;
  const etichettaGiro = giro > 1 ? `Giro ${giro} · ripasso` : `Giro ${giro}`;
  el.etichettaContatore.textContent =
    `Carta ${sessione.indiceCarta + 1} di ${sessione.numeroCarteGiro} · ${etichettaGiro}`;
  el.barraProgresso.setAttribute('aria-valuemax', String(sessione.numeroCarteGiro));
  el.barraProgresso.setAttribute('aria-valuenow', String(sessione.indiceCarta + 1));
  el.barraProgresso.setAttribute(
    'aria-valuetext',
    `Carta ${sessione.indiceCarta + 1} di ${sessione.numeroCarteGiro}, giro ${giro}`,
  );
  const percentuale = ((sessione.indiceCarta + 1) / sessione.numeroCarteGiro) * 100;
  el.barraProgressoRiempimento.style.width = `${percentuale}%`;
}

/**
 * Scrive il testo (ottenuto da getTestoVisibile, quindi polimorfico) dentro
 * la faccia della carta, con una resa tipografica per i casi speciali:
 *  - fronte di una carta da ripassare: la prima riga diventa un avviso;
 *  - retro: la parte "Suggerimento: ..." diventa un riquadro.
 */
function componiTesto(contenitore, testo, lato) {
  contenitore.replaceChildren();

  let corpo = testo;
  const nodiPrima = [];
  const nodiDopo = [];

  if (lato === 'fronte') {
    const separatore = testo.indexOf('\n\n');
    if (separatore > 0 && testo.startsWith('Carta da ripassare (')) {
      nodiPrima.push(creaElemento('p', 'carta__avviso', testo.slice(0, separatore)));
      corpo = testo.slice(separatore + 2);
    }
  } else {
    const marcatore = '\n\nSuggerimento: ';
    const posizione = testo.indexOf(marcatore);
    if (posizione >= 0) {
      corpo = testo.slice(0, posizione);
      const suggerimento = testo.slice(posizione + marcatore.length);
      const riquadro = creaElemento('aside', 'carta__suggerimento');
      riquadro.append(
        creaElemento('span', 'carta__suggerimento-etichetta', 'Suggerimento'),
        creaElemento('p', '', suggerimento),
      );
      nodiDopo.push(riquadro);
    }
  }

  contenitore.append(
    ...nodiPrima,
    creaElemento('p', 'carta__testo-principale', corpo),
    ...nodiDopo,
  );
  contenitore.scrollTop = 0;
}

/**
 * Prepara la carta corrente sul lato domanda. Azzera l'eventuale rotazione
 * senza animazione (così non si vede un flip "all'indietro" tra due carte).
 */
function preparaCartaCorrente() {
  const sessione = stato.sessione;
  if (!sessione || sessione.completata) {
    return;
  }
  const carta = sessione.cartaCorrente;
  if (!carta) {
    return;
  }

  el.carta.classList.add('carta--senza-transizione');
  el.carta.classList.remove('carta--girata');
  void el.carta.offsetWidth; // forza il ricalcolo: il reset è immediato
  el.carta.classList.remove('carta--senza-transizione');

  el.facciaFronte.setAttribute('aria-hidden', 'false');
  el.facciaRetro.setAttribute('aria-hidden', 'true');

  const giro = sessione.numeroGiro;
  const riferimento = `Giro ${giro}${giro > 1 ? ' · ripasso' : ''}`;
  el.riferimentoFronte.textContent = riferimento;
  el.riferimentoRetro.textContent = riferimento;

  el.testoRetro.replaceChildren();
  componiTesto(el.testoFronte, carta.getTestoVisibile(), 'fronte');

  el.carta.setAttribute(
    'aria-label',
    `Flashcard: carta ${sessione.indiceCarta + 1} di ${sessione.numeroCarteGiro}, giro ${giro}`,
  );

  aggiornaContatore();
  el.carta.focus({ preventScroll: true });
}

function giraCarta() {
  const sessione = stato.sessione;
  if (!sessione || sessione.completata || !sessione.cartaCorrente) {
    return;
  }

  const oraRisposta = sessione.giraCartaCorrente();
  const carta = sessione.cartaCorrente;

  if (oraRisposta) {
    componiTesto(el.testoRetro, carta.getTestoVisibile(), 'retro');
  }

  el.carta.classList.toggle('carta--girata', oraRisposta);
  el.facciaFronte.setAttribute('aria-hidden', oraRisposta ? 'true' : 'false');
  el.facciaRetro.setAttribute('aria-hidden', oraRisposta ? 'false' : 'true');
  el.annuncioStudio.textContent = oraRisposta
    ? 'Risposta visibile. Valuta con Giusta o Sbagliata.'
    : 'Domanda visibile.';
}

function valuta(esito) {
  const sessione = stato.sessione;
  if (!sessione || sessione.completata) {
    return;
  }

  const risultato = sessione.valutaCartaCorrente(esito);
  if (!risultato) {
    return;
  }

  if (sessione.completata) {
    mostraRiepilogo();
    return;
  }

  preparaCartaCorrente();

  if (risultato.avviaRipasso) {
    const quante = risultato.carteDaRipassare;
    el.annuncioStudio.textContent =
      `Giro ${risultato.numeroGiro - 1} concluso. Inizia il giro ${risultato.numeroGiro}: ` +
      `${quante} ${quante === 1 ? 'carta da ripassare' : 'carte da ripassare'}.`;
  } else {
    el.annuncioStudio.textContent =
      `${risultato.esito ? 'Giusta' : 'Sbagliata'}. ` +
      `Carta ${sessione.indiceCarta + 1} di ${sessione.numeroCarteGiro}, giro ${sessione.numeroGiro}.`;
  }
}

function mostraRiepilogo() {
  const sessione = stato.sessione;
  if (!sessione) {
    return;
  }
  const riepilogo = sessione.riepilogo;

  el.palcoStudio.hidden = true;
  el.azioniStudio.hidden = true;
  el.avanzamento.hidden = true;
  el.studioVuoto.hidden = true;
  el.riepilogo.hidden = false;
  el.etichettaContatore.textContent = 'Sessione completata';

  el.riepilogoCarte.textContent = String(riepilogo.totaleCarte);
  el.riepilogoGiri.textContent = String(riepilogo.giriTotali);
  el.riepilogoGiuste.textContent = `${riepilogo.giustePrimoTentativo} su ${riepilogo.totaleCarte}`;
  el.riepilogoErrori.textContent = String(riepilogo.erroriTotali);

  el.riepilogoFrase.textContent =
    riepilogo.giriTotali === 1
      ? 'Tutte le carte sono state riconosciute al primo giro: il mazzo è chiuso.'
      : 'Le carte sbagliate sono tornate nei giri di ripasso fino a diventare giuste.';
  el.riepilogoNota.textContent =
    `Precisione al primo colpo: ${riepilogo.precisionePrimoColpo}%. ` +
    `Valutazioni registrate in tutto: ${riepilogo.valutazioniTotali}.`;

  el.annuncioStudio.textContent =
    `Sessione completata. Carte studiate: ${riepilogo.totaleCarte}, ` +
    `giri totali: ${riepilogo.giriTotali}, errori totali: ${riepilogo.erroriTotali}.`;

  el.bottoneRiprova.focus({ preventScroll: true });
}

async function aggiungiCartaDaMazzoVuoto() {
  const idMazzo = stato.mazzoAttivo?.id;
  if (!idMazzo) {
    return;
  }
  tornaAiMazzi();
  await apriEditor(idMazzo, { concentraAggiungi: true });
}

// ---------------------------------------------------------------------------
//  EDITOR DELLE CARTE (pannello laterale)
// ---------------------------------------------------------------------------

async function apriEditor(idMazzo, { concentraAggiungi = false } = {}) {
  try {
    const dati = await api.leggiMazzo(idMazzo);
    if (dati.mazzo.solaLettura) {
      return;
    }
    stato.editor.mazzo = dati.mazzo;
    stato.editor.cartaInModifica = null;
    impostaMessaggio(el.messaggioEditor, '', '');
    disegnaEditor();
    apriModale(el.pannelloCarte);
    if (concentraAggiungi) {
      el.aggiungiCarta.focus();
    }
  } catch (errore) {
    impostaMessaggio(
      el.messaggioLibreria,
      `Non riesco ad aprire l'editor delle carte: ${errore.message}`,
      'errore',
    );
  }
}

function disegnaEditor() {
  const mazzo = stato.editor.mazzo;
  if (!mazzo) {
    return;
  }
  const carte = Array.isArray(mazzo.carte) ? mazzo.carte : [];
  el.sottotitoloPannelloCarte.textContent =
    `${mazzo.titolo} · ${carte.length} ${carte.length === 1 ? 'carta' : 'carte'}`;

  el.elencoCarteEditor.replaceChildren();
  if (carte.length === 0) {
    el.elencoCarteEditor.append(
      creaElemento(
        'li',
        'carta-editor--vuota',
        "Ancora nessuna carta. Usa «Aggiungi carta» per creare la prima: domanda, risposta e, se vuoi, un suggerimento.",
      ),
    );
    return;
  }

  carte.forEach((carta, indice) => {
    el.elencoCarteEditor.append(creaVoceEditor(carta, indice));
  });
}

function creaVoceEditor(carta, indice) {
  const voce = creaElemento('li', 'carta-editor');
  voce.append(creaElemento('span', 'carta-editor__numero', String(indice + 1).padStart(2, '0')));

  const corpo = creaElemento('div', 'carta-editor__corpo');
  corpo.append(
    creaElemento('h3', 'carta-editor__domanda', carta.domanda),
    creaElemento(
      'p',
      'carta-editor__meta',
      `${carta.risposta.length} caratteri di risposta`,
    ),
  );

  const azioni = creaElemento('div', 'carta-editor__azioni');

  const modifica = creaElemento('button', 'bottone bottone--secondario bottone--piccolo', 'Modifica');
  modifica.type = 'button';
  modifica.setAttribute('aria-label', `Modifica la carta ${indice + 1}`);
  modifica.addEventListener('click', () => apriDialogoCarta(carta));

  const elimina = creaElemento('button', 'bottone bottone--testo bottone--piccolo', 'Elimina');
  elimina.type = 'button';
  elimina.setAttribute('aria-label', `Elimina la carta ${indice + 1}`);
  elimina.addEventListener('click', () => {
    void eliminaCarta(carta, elimina);
  });

  azioni.append(modifica, elimina);
  corpo.append(azioni);
  voce.append(corpo);
  return voce;
}

async function eliminaCarta(carta, bottone) {
  const conferma = window.confirm('Eliminare questa carta?');
  if (!conferma || !stato.editor.mazzo) {
    return;
  }

  bottone.disabled = true;
  try {
    const dati = await api.eliminaCarta(stato.editor.mazzo.id, carta.id);
    stato.editor.mazzo = dati.mazzo;
    disegnaEditor();
    impostaMessaggio(el.messaggioEditor, 'Carta eliminata.', 'ok');
    void caricaMazzi();
  } catch (errore) {
    impostaMessaggio(
      el.messaggioEditor,
      `Non riesco a eliminare la carta: ${errore.message}`,
      'errore',
    );
    bottone.disabled = false;
  }
}

// ---------------------------------------------------------------------------
//  DIALOGO CARTA (domanda, risposta, suggerimento)
// ---------------------------------------------------------------------------

function apriDialogoCarta(carta = null) {
  if (!stato.editor.mazzo) {
    return;
  }

  stato.editor.cartaInModifica = carta;

  el.occhielloDialogCarta.textContent = `Carta del mazzo · ${stato.editor.mazzo.titolo}`;
  el.titoloDialogCarta.textContent = carta ? 'Modifica carta' : 'Nuova carta';
  el.cartaDomanda.value = carta?.domanda ?? '';
  el.cartaRisposta.value = carta?.risposta ?? '';
  el.cartaSuggerimento.value = carta?.suggerimento ?? '';

  pulisciErroriCampi(el.formCarta);
  impostaMessaggio(el.messaggioCarta, '', '');

  apriModale(el.dialogCarta);
  el.cartaDomanda.focus();
}

async function salvaCarta(evento) {
  evento.preventDefault();
  if (stato.editor.salvataggioInCorso || !stato.editor.mazzo) {
    return;
  }

  pulisciErroriCampi(el.formCarta);
  impostaMessaggio(el.messaggioCarta, '', '');

  const domanda = el.cartaDomanda.value.trim();
  const risposta = el.cartaRisposta.value.trim();
  const suggerimento = el.cartaSuggerimento.value.trim();

  let primoCampoErrato = null;
  if (domanda === '' || domanda.length > 500) {
    segnaCampoErrore(el.cartaDomanda);
    primoCampoErrato ??= el.cartaDomanda;
  }
  if (risposta === '' || risposta.length > 1000) {
    segnaCampoErrore(el.cartaRisposta);
    primoCampoErrato ??= el.cartaRisposta;
  }
  if (primoCampoErrato) {
    impostaMessaggio(el.messaggioCarta, 'Domanda e risposta sono obbligatorie.', 'errore');
    primoCampoErrato.focus();
    return;
  }

  stato.editor.salvataggioInCorso = true;
  impostaOccupato(el.salvaCarta, true, 'Salvo…');

  try {
    const datiCarta = { domanda, risposta, suggerimento };
    const mazzoId = stato.editor.mazzo.id;
    const inModifica = stato.editor.cartaInModifica;

    const dati = inModifica
      ? await api.aggiornaCarta(mazzoId, inModifica.id, datiCarta)
      : await api.aggiungiCarta(mazzoId, datiCarta);

    stato.editor.mazzo = dati.mazzo;
    stato.editor.cartaInModifica = null;
    el.dialogCarta.close();
    disegnaEditor();
    impostaMessaggio(
      el.messaggioEditor,
      inModifica ? 'Carta aggiornata.' : 'Carta aggiunta al mazzo.',
      'ok',
    );
    void caricaMazzi();
  } catch (errore) {
    impostaMessaggio(el.messaggioCarta, errore.message, 'errore');
  } finally {
    stato.editor.salvataggioInCorso = false;
    impostaOccupato(el.salvaCarta, false);
  }
}

// ---------------------------------------------------------------------------
//  NUOVO MAZZO MANUALE
// ---------------------------------------------------------------------------

function apriDialogoNuovoMazzo() {
  el.formNuovoMazzo.reset();
  pulisciErroriCampi(el.formNuovoMazzo);
  impostaMessaggio(el.messaggioNuovoMazzo, '', '');
  apriModale(el.dialogNuovoMazzo);
  el.nuovoTitolo.focus();
}

async function creaMazzoManuale(evento) {
  evento.preventDefault();
  if (stato.creazioneMazzoInCorso) {
    return;
  }

  pulisciErroriCampi(el.formNuovoMazzo);
  impostaMessaggio(el.messaggioNuovoMazzo, '', '');

  const titolo = el.nuovoTitolo.value.trim().replace(/\s+/g, ' ');
  const argomento = el.nuovoArgomento.value.trim().replace(/\s+/g, ' ');

  if (titolo.length < 2 || titolo.length > 80) {
    segnaCampoErrore(el.nuovoTitolo);
    impostaMessaggio(el.messaggioNuovoMazzo, 'Il titolo deve avere tra 2 e 80 caratteri.', 'errore');
    el.nuovoTitolo.focus();
    return;
  }
  if (argomento.length > 120) {
    segnaCampoErrore(el.nuovoArgomento);
    impostaMessaggio(el.messaggioNuovoMazzo, "L'argomento non può superare 120 caratteri.", 'errore');
    el.nuovoArgomento.focus();
    return;
  }

  stato.creazioneMazzoInCorso = true;
  impostaOccupato(el.creaMazzo, true, 'Creo…');

  try {
    const dati = await api.creaMazzo(titolo, argomento);
    el.dialogNuovoMazzo.close();
    await caricaMazzi();
    await apriEditor(dati.mazzo.id, { concentraAggiungi: true });
  } catch (errore) {
    impostaMessaggio(el.messaggioNuovoMazzo, errore.message, 'errore');
  } finally {
    stato.creazioneMazzoInCorso = false;
    impostaOccupato(el.creaMazzo, false);
  }
}

// ---------------------------------------------------------------------------
//  SCORCIATOIE DA TASTIERA
// ---------------------------------------------------------------------------

function gestisciTastiera(evento) {
  if (evento.defaultPrevented || evento.altKey || evento.ctrlKey || evento.metaKey) {
    return;
  }
  if (stato.vista !== 'studio' || !stato.sessione || stato.sessione.completata) {
    return;
  }
  if (document.querySelector('dialog[open]')) {
    return; // un dialogo aperto gestisce da solo i tasti
  }

  const bersaglio = evento.target instanceof Element ? evento.target : null;
  if (bersaglio?.closest('input, textarea, select, [contenteditable="true"]')) {
    return;
  }

  const chiave = evento.key;
  const sullaCarta = Boolean(bersaglio?.closest('#carta'));

  if (chiave === ' ' || chiave === 'Enter' || chiave === 'Spacebar') {
    // Su un pulsante o link lasciamo fare al browser (attiva quel controllo).
    const interattivo = bersaglio?.closest('button, a, summary, [role="button"]');
    if (sullaCarta || !interattivo) {
      evento.preventDefault();
      if (!evento.repeat) {
        giraCarta();
      }
    }
    return;
  }

  if (chiave === 'g' || chiave === 'G' || chiave === '2') {
    evento.preventDefault();
    if (!evento.repeat) {
      valuta(true);
    }
    return;
  }

  if (chiave === 's' || chiave === 'S' || chiave === '1') {
    evento.preventDefault();
    if (!evento.repeat) {
      valuta(false);
    }
  }
}

// ---------------------------------------------------------------------------
//  EVENTI E AVVIO
// ---------------------------------------------------------------------------

function collegaEventi() {
  // Navigazione
  el.marchio.addEventListener('click', (evento) => {
    evento.preventDefault();
    if (stato.vista === 'studio') {
      tornaAiMazzi();
    } else {
      window.scrollTo({ top: 0 });
    }
  });

  // Generazione
  el.formGenera.addEventListener('submit', (evento) => {
    evento.preventDefault();
    void generaMazzo();
  });

  // Allegati per la generazione (immagini o PDF)
  el.allegatiGenera.addEventListener('change', () => {
    void scegliAllegati();
  });
  el.rimuoviAllegati.addEventListener('click', () => {
    stato.allegati = [];
    el.allegatiGenera.value = '';
    disegnaAllegati();
  });

  // Nuovo mazzo manuale
  el.apriNuovoMazzo.addEventListener('click', apriDialogoNuovoMazzo);
  el.annullaNuovoMazzo.addEventListener('click', () => el.dialogNuovoMazzo.close());
  el.formNuovoMazzo.addEventListener('submit', (evento) => {
    void creaMazzoManuale(evento);
  });

  // Studio
  el.bottoneTorna.addEventListener('click', tornaAiMazzi);
  el.bottoneTornaRiepilogo.addEventListener('click', tornaAiMazzi);
  el.bottoneRiprova.addEventListener('click', () => {
    if (stato.mazzoAttivo) {
      apriStudio(stato.mazzoAttivo);
    }
  });
  el.bottoneSbagliata.addEventListener('click', () => valuta(false));
  el.bottoneGiusta.addEventListener('click', () => valuta(true));
  el.bottoneAggiungiDaVuoto.addEventListener('click', () => {
    void aggiungiCartaDaMazzoVuoto();
  });
  el.carta.addEventListener('click', (evento) => {
    if (evento.detail === 0) {
      return; // attivazione da tastiera: la gestisce gestisciTastiera
    }
    giraCarta();
  });

  // Editor
  el.chiudiPannelloCarte.addEventListener('click', () => el.pannelloCarte.close());
  el.aggiungiCarta.addEventListener('click', () => apriDialogoCarta(null));

  // Dialogo carta
  el.formCarta.addEventListener('submit', (evento) => {
    void salvaCarta(evento);
  });
  el.annullaCarta.addEventListener('click', () => el.dialogCarta.close());
  // I campi segnati come errati si "ripuliscono" appena l'utente corregge.
  for (const campo of document.querySelectorAll('.campo input, .campo textarea')) {
    campo.addEventListener('input', () => {
      campo.closest('.campo')?.classList.remove('campo--errore');
    });
  }

  // Tastiera
  document.addEventListener('keydown', gestisciTastiera);

  // Dialoghi: classe sul body, chiusura cliccando lo sfondo dei dialoghi centrati
  for (const dialogo of document.querySelectorAll('dialog')) {
    dialogo.addEventListener('close', () => {
      document.body.classList.toggle('modale-aperto', Boolean(document.querySelector('dialog[open]')));
    });
  }
  for (const dialogo of document.querySelectorAll('dialog.dialogo')) {
    dialogo.addEventListener('click', (evento) => {
      if (evento.target === dialogo) {
        dialogo.close();
      }
    });
  }
  el.pannelloCarte.addEventListener('close', () => {
    stato.editor.mazzo = null;
    stato.editor.cartaInModifica = null;
  });
}

function avvia() {
  el.titoloPagina.setAttribute('tabindex', '-1');
  el.titoloMazzo.setAttribute('tabindex', '-1');
  collegaEventi();
  disegnaAllegati();
  void caricaStatoServer();
  void caricaMazzi();
}

avvia();
