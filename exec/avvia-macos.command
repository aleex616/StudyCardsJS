#!/bin/bash
# ---------------------------------------------------------------------------
#  StudyCards - avvio rapido su macOS
#  Doppio clic su questo file (Terminal) per avviare il server.
#  Indirizzo per collegarsi: http://localhost:3000
#  Porta diversa: PORT=3001 ./avvia-macos.command
# ---------------------------------------------------------------------------

cd "$(dirname "$0")/.." || {
  echo "Impossibile trovare la cartella del progetto."
  read -r -p "Premi Invio per chiudere..."
  exit 1
}

PORTA="${PORT:-3000}"
INDIRIZZO="http://localhost:${PORTA}"

echo ""
echo "=============================================="
echo "  StudyCards - avvio del server"
echo "=============================================="
echo ""

# Controllo Node.js
if ! command -v node >/dev/null 2>&1; then
  echo "Node.js non trovato."
  echo "Installa Node.js 18 o superiore da: https://nodejs.org"
  echo ""
  read -r -p "Premi Invio per chiudere..."
  exit 1
fi

if ! node -e 'process.exit(Number(process.versions.node.split(".")[0]) >= 18 ? 0 : 1)'; then
  echo "Versione di Node.js non supportata: $(node -v)"
  echo "Serve Node.js 18 o superiore: https://nodejs.org"
  echo ""
  read -r -p "Premi Invio per chiudere..."
  exit 1
fi

# Avviso se manca la configurazione della chiave API
if [ ! -f "config.properties" ] && [ -z "${GEMINI_API_KEY:-}" ]; then
  echo "Nota: config.properties non trovato e GEMINI_API_KEY non impostata."
  echo "La generazione con Gemini non sarà disponibile, ma funzionano il mazzo"
  echo "di esempio e i mazzi manuali. Vedi config.properties.example."
  echo ""
fi

echo "Indirizzo per collegarsi: ${INDIRIZZO}"
echo "(equivalente: http://127.0.0.1:${PORTA})"
echo "Per fermare il server: Ctrl+C in questa finestra."
echo ""

# Apre il browser solo quando il server risponde (disattivabile con NO_BROWSER=1).
if [ "${NO_BROWSER:-0}" != "1" ]; then
  (
    for _ in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do
      if curl -fsS "http://127.0.0.1:${PORTA}/api/stato" >/dev/null 2>&1; then
        open "${INDIRIZZO}/" >/dev/null 2>&1
        break
      fi
      sleep 0.5
    done
  ) &
fi

PORT="$PORTA" node server.js
ESITO=$?

echo ""
if [ "$ESITO" -ne 0 ]; then
  echo "Il server si è chiuso con errore (codice ${ESITO})."
  echo "Controlla il messaggio sopra; se la porta è occupata prova con:"
  echo "  PORT=$((PORTA + 1)) ./exec/avvia-macos.command"
  echo ""
  read -r -p "Premi Invio per chiudere..."
fi
