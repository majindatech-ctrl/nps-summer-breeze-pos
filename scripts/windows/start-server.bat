@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\..\.."

echo Starting NPS SUMMERBREEZE POS Central Server...

REM Load key=value pairs from .env
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    set "LINE=%%a"
    if not "!LINE:~0,1!"=="#" (
      if not "%%a"=="" set "%%a=%%~b"
    )
  )
)

if "%NODE_ENV%"=="" set "NODE_ENV=production"
if "%PORT%"=="" set "PORT=3000"

REM Ensure PostgreSQL service is started if installed locally
for /f "tokens=2 delims=:" %%s in ('sc query state^= all ^| findstr /I "SERVICE_NAME: postgresql"') do (
  set "PG_SVC=%%s"
  set "PG_SVC=!PG_SVC: =!"
  net start "!PG_SVC!" >nul 2>&1
)

call npx tsx server.ts
