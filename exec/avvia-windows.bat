@echo off
rem ---------------------------------------------------------------------------
rem  StudyCards - avvio rapido su Windows
rem  Doppio clic su questo file per avviare il server.
rem  Indirizzo per collegarsi: http://localhost:3000
rem  Porta diversa: imposta la variabile PORT prima di avviare.
rem ---------------------------------------------------------------------------
chcp 65001 >nul
title StudyCards - server
cd /d "%~dp0.."

if "%PORT%"=="" set "PORT=3000"
set "INDIRIZZO=http://localhost:%PORT%"

echo.
echo ==============================================
echo   StudyCards - avvio del server
echo ==============================================
echo.

where node >nul 2>nul
if errorlevel 1 goto nonode

node -e "process.exit(Number(process.versions.node.split('.')[0]) >= 18 ? 0 : 1)"
if errorlevel 1 goto nodevecchio

if exist "config.properties" goto configok
if defined GEMINI_API_KEY goto configok
echo Nota: config.properties non trovato e GEMINI_API_KEY non impostata.
echo La generazione con Gemini non risulta disponibile, ma funzionano il mazzo
echo di esempio e i mazzi manuali. Vedi config.properties.example.
echo.
:configok

echo Indirizzo per collegarsi: %INDIRIZZO%
echo (equivalente: http://127.0.0.1:%PORT%)
echo Per fermare il server: chiudi questa finestra o premi Ctrl+C.
echo.

if not "%NO_BROWSER%"=="1" start "" /b powershell -NoProfile -WindowStyle Hidden -Command "Start-Sleep -Seconds 2; Start-Process '%INDIRIZZO%/' " >nul 2>nul

node server.js
if errorlevel 1 goto errore
goto fine

:nonode
echo Node.js non trovato.
echo Installa Node.js 18 o superiore da: https://nodejs.org
echo.
pause
exit /b 1

:nodevecchio
echo Versione di Node.js non supportata.
node -v
echo Serve Node.js 18 o superiore: https://nodejs.org
echo.
pause
exit /b 1

:errore
echo.
echo Il server ha smesso di funzionare. Controlla il messaggio sopra.
echo Se la porta %PORT% risulta occupata, chiudi l'altro programma e riprova.
echo.
pause
exit /b 1

:fine
endlocal
exit /b 0
