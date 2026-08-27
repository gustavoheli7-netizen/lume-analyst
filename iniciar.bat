@echo off
chcp 65001 >nul
title Lume Analyst - Inicializador
cd /d "%~dp0"

echo ============================================
echo   Lume Analyst - iniciando os servidores...
echo ============================================
echo.
echo  Backend  : http://localhost:4000
echo  Frontend : http://localhost:3000
echo.
echo  Acesso por outro PC na mesma rede local:
echo    http://SEU-IP-LOCAL:3000
echo.
echo  (Se o Windows perguntar sobre o Firewall,
echo   clique em PERMITIR ACESSO / Redes privadas)
echo ============================================
echo.

start "Lume Backend"  cmd /k "cd /d "%~dp0" && npm run dev:backend"
start "Lume Frontend" cmd /k "cd /d "%~dp0" && npm run dev:frontend"

echo Aguardando os servidores subirem...
timeout /t 10 /nobreak >nul
start "" "http://localhost:3000"

echo.
echo Pronto! Duas janelas pretas abriram (Backend e Frontend).
echo Para DESLIGAR, basta fechar essas duas janelas.
echo.
pause
