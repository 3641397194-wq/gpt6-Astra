@echo off
setlocal
cd /d "%~dp0"
where node >nul 2>nul
if errorlevel 1 (
  echo [COLDCOFFEE] Node.js not found. Opening static cockpit directly...
  start "" "%~dp0cockpit.html"
  exit /b 0
)
node "%~dp0cockpit-server.cjs"
