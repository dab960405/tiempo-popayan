@echo off
setlocal
cd /d "%~dp0"
echo Tiempo Popayan - modo en vivo
echo Abre http://127.0.0.1:8787 en el navegador
if exist "bin\tiempo-popayan.exe" (
  "bin\tiempo-popayan.exe"
) else (
  if exist "..\tools\go\bin\go.exe" set "PATH=%~dp0..\tools\go\bin;%PATH%"
  go run .
)
if errorlevel 1 pause
