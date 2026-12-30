@echo off
if "%~1"=="" (
    echo Trascina un file .xxl sopra questo file VERIFICA_XXL.bat per compilarlo in .pgm e verificarlo!
    pause
    exit /b 1
)
powershell -ExecutionPolicy Bypass -File "%~dp0verifica_xxl.ps1" -XxlPath "%~1"
pause
