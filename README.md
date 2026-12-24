# StudyCards — Flashcard di studio con Google AI Studio

Applicazione web in **Node.js + HTML/CSS/JS vanilla** che genera flashcard di studio su
qualsiasi argomento usando **Gemini** (Google AI Studio). Porting web del progetto originale
in Java + Swing, senza dipendenze npm, senza database e senza account.

Scrivi un argomento — oppure allega un PDF o un'immagine — scegli quante carte vuoi e il
programma crea un set di domande/risposte. Rispondi alla domanda, giri la carta con un click
e la giudichi: quelle sbagliate tornano automaticamente in un nuovo giro, finché non le
completi tutte senza errori.

## ✨ Funzionalità

- Generazione automatica di flashcard (5–40) da un argomento dato in input
- Generazione anche da allegati: fino a 3 file PDF, PNG, JPG o WebP (max 8 MB ciascuno, 12 MB totali); l'argomento può restare vuoto
- Flashcard di solo testo: domanda, risposta e suggerimento facoltativo
- Carta cliccabile (flip 3D) per alternare domanda e risposta, anche con tap o tastiera
- Pulsanti **Giusta** / **Sbagliata** e contatore di avanzamento
- Giro di recupero automatico con le sole carte sbagliate, con conteggio degli errori e suggerimento
- Fine sessione quando un giro viene completato senza errori
- Riepilogo finale: carte studiate, giri, risposte giuste al primo colpo, errori e precisione
- Libreria ed editor dei mazzi: mazzo di esempio, mazzi generati e mazzi manuali; carte aggiunte, modificate o eliminate
- Salvataggio locale dei mazzi in `data/mazzi.json` (nessun database)
- Scorciatoie da tastiera: Spazio/Invio gira la carta, `G`/`2` Giusta, `S`/`1` Sbagliata
- Interfaccia responsive e accessibile (ARIA, dialoghi nativi, focus visibile)

## 📋 Requisiti

- un cervello
- Node.js 18 o superiore
- API key gratuita di [Google AI Studio](https://aistudio.google.com/app/apikey)
- un browser recente (Chrome, Edge, Firefox o Safari)

Non servono `npm install` né altre dipendenze: il progetto usa solo moduli nativi di Node.js e JavaScript vanilla.

## 🚀 Installazione

```bash
git clone <URL del nuovo repository>
cd studycards_html
cp config.properties.example config.properties
```

Apri poi `config.properties` e inserisci la tua API key in `api.key` (e, se vuoi, cambia
`api.model`). In alternativa puoi impostare la variabile d'ambiente `GEMINI_API_KEY`.
Senza chiave funzionano comunque il mazzo di esempio, l'editor, lo studio e il ripasso.

### Avvio

```bash
npm start          # oppure: node server.js
```

Poi apri nel browser:

**http://localhost:3000**

Per fermare il server: `Ctrl+C`. Per usare un'altra porta: `PORT=3001 npm start`.
Per lo sviluppo con riavvio automatico: `npm run dev`.

### Avvio con doppio clic (cartella `exec/`)

- **macOS**: doppio clic su `exec/avvia-macos.command`
- **Windows**: doppio clic su `exec/avvia-windows.bat`

Gli script controllano che Node.js 18+ sia installato, avviano il server e aprono il browser
appena è pronto. L'indirizzo è sempre `http://localhost:3000` (equivalente:
`http://127.0.0.1:3000`).

## 📁 Struttura dei file

```
studycards_html/
├── server.js                 # server HTTP, file statici e API REST
├── package.json              # type: module, script start/dev, Node ≥ 18
├── config.properties.example # modello di configurazione (senza chiave)
├── .gitignore                # esclude config.properties e data/mazzi.json
├── lib/
│   ├── archivio.js           # persistenza JSON con coda e scrittura atomica
│   ├── configurazione.js     # lettura di chiave/modello da file o ambiente
│   ├── esempio.js            # mazzo «La cellula» in sola lettura
│   ├── servizioLLM.js        # prompt, chiamata a Gemini e parsing della risposta
│   └── validazione.js        # controlli su argomento, carte e allegati
├── public/
│   ├── index.html            # pagina unica (viste e dialoghi)
│   ├── assets/favicon.svg
│   ├── css/style.css         # stile, flip 3D e responsive
│   └── js/
│       ├── api.js            # client REST verso il server
│       ├── app.js            # controller dell'interfaccia e gestione eventi
│       ├── flashcard.js      # classi Flashcard, FlashcardBase, FlashcardRipasso
│       └── sessione.js       # motore del ciclo di studio (senza DOM)
├── exec/
│   ├── avvia-macos.command   # avvio rapido con doppio clic su macOS
│   └── avvia-windows.bat     # avvio rapido con doppio clic su Windows
└── data/
    ├── .gitkeep
    └── mazzi.json            # mazzi salvati (generato a runtime, ignorato da Git)
```

## 🔒 Note su configurazione e sicurezza

- `config.properties` contiene la chiave API ed è escluso da Git: non condividerlo e non pubblicarlo.
- La chiave resta solo sul server e non viene mai inviata al browser.
- Se una chiave viene esposta, revocala su Google AI Studio e generane una nuova.
- Gli allegati inviati a Gemini non vengono salvati su disco: restano in memoria e vengono usati solo per la generazione.
- I dati salvati in locale sono soltanto i mazzi in `data/mazzi.json`.
