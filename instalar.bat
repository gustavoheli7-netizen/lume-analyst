@echo off
chcp 65001 >nul
title Lume Analyst - Instalacao (rodar 1 vez)
cd /d "%~dp0"

echo ==================================================
echo   Lume Analyst - instalacao (so na primeira vez)
echo ==================================================
echo.
echo  1) instala backend e frontend
echo  2) gera o dataset de demonstracao sintetico
echo.
echo  Isso pode levar alguns minutos...
echo ==================================================
echo.

call npm run setup

echo.
echo ==================================================
echo  Instalacao concluida!
echo  Agora use o "iniciar.bat" para ligar o sistema.
echo ==================================================
pause
