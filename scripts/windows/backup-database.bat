@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\..\.."

if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    set "LINE=%%a"
    if not "!LINE:~0,1!"=="#" (
      if not "%%a"=="" set "%%a=%%~b"
    )
  )
)

if "%DATABASE_URL%"=="" (
  echo [ERROR] DATABASE_URL is not configured in .env. Run scripts\windows\install.bat first.
  exit /b 1
)

set "TARGET_DIR=%~1"
if "%TARGET_DIR%"=="" set "TARGET_DIR=%BACKUP_DIR%"
if "%TARGET_DIR%"=="" set "TARGET_DIR=C:\NPS\Backups"
if not exist "%TARGET_DIR%" mkdir "%TARGET_DIR%"

set "PG_DUMP_BIN=%PG_DUMP_PATH%"
if not "%PG_DUMP_BIN%"=="" (
  if exist "%PG_DUMP_BIN%" goto :found_pg_dump
)

for /d %%d in ("C:\Program Files\PostgreSQL\*") do (
  if exist "%%d\bin\pg_dump.exe" (
    set "PG_DUMP_BIN=%%d\bin\pg_dump.exe"
    goto :found_pg_dump
  )
)
for /d %%d in ("C:\Program Files (x86)\PostgreSQL\*") do (
  if exist "%%d\bin\pg_dump.exe" (
    set "PG_DUMP_BIN=%%d\bin\pg_dump.exe"
    goto :found_pg_dump
  )
)

where pg_dump >nul 2>&1
if not errorlevel 1 (
  set "PG_DUMP_BIN=pg_dump"
  goto :found_pg_dump
)

echo [ERROR] pg_dump.exe was not found automatically or via PG_DUMP_PATH.
echo Run scripts\windows\configure-server.bat to set PG_DUMP_PATH manually.
exit /b 1

:found_pg_dump
for /f %%t in ('powershell -NoProfile -Command "Get-Date -Format yyyyMMdd-HHmmss"') do set "STAMP=%%t"
set "OUT_FILE=%TARGET_DIR%\nps_summerbreeze_%STAMP%.dump"

"%PG_DUMP_BIN%" --format=custom --no-owner --no-privileges --file="%OUT_FILE%" "%DATABASE_URL%"
if errorlevel 1 (
  echo [ERROR] pg_dump failed. Verify PostgreSQL is running and DATABASE_URL is valid.
  exit /b 1
)

for %%f in ("%OUT_FILE%") do set "FILE_SIZE=%%~zf"
if "%FILE_SIZE%"=="0" (
  echo [ERROR] Backup file is 0 bytes.
  del "%OUT_FILE%"
  exit /b 1
)

powershell -NoProfile -Command "$h = (Get-FileHash -Algorithm SHA256 '%OUT_FILE%').Hash; Set-Content -Path '%OUT_FILE%.sha256' -Value $h"
echo [OK] Backup saved ^& checksummed: %OUT_FILE% (%FILE_SIZE% bytes)

REM Prune backups older than 30 days
forfiles /p "%TARGET_DIR%" /m "nps_summerbreeze_*.dump*" /d -30 /c "cmd /c del @path" >nul 2>&1
exit /b 0
