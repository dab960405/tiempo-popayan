@echo off
setlocal
cd /d "%~dp0"
echo Tiempo Popayan - archivo historico del piloto
echo Abre http://127.0.0.1:8788 en el navegador
if exist "bin\tiempo-popayan.exe" (
  "bin\tiempo-popayan.exe" --replay
) else (
  if exist "..\tools\go\bin\go.exe" set "PATH=%~dp0..\tools\go\bin;%PATH%"
  go run . --replay
)
if errorlevel 1 pause
