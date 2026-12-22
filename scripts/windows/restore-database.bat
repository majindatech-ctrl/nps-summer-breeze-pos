@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\..\.."

set "BACKUP_FILE=%~1"
if "%BACKUP_FILE%"=="" (
  set /p "BACKUP_FILE=Enter full path to .dump backup file: "
)

if not exist "%BACKUP_FILE%" (
  echo [ERROR] Backup file not found: %BACKUP_FILE%
  exit /b 1
)

if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    set "LINE=%%a"
    if not "!LINE:~0,1!"=="#" (
      if not "%%a"=="" set "%%a=%%~b"
    )
  )
)

for /d %%d in ("C:\Program Files\PostgreSQL\*") do (
  if exist "%%d\bin\pg_restore.exe" set "PATH=%%d\bin;%PATH%"
)
for /d %%d in ("C:\Program Files (x86)\PostgreSQL\*") do (
  if exist "%%d\bin\pg_restore.exe" set "PATH=%%d\bin;%PATH%"
)
if not "%PG_DUMP_PATH%"=="" (
  for %%p in ("%PG_DUMP_PATH%") do set "PATH=%%~dpp;%PATH%"
)

if exist "%BACKUP_FILE%.sha256" (
  for /f "usebackq delims=" %%e in ("%BACKUP_FILE%.sha256") do set "EXPECTED_HASH=%%e"
  for /f "delims=" %%a in ('powershell -NoProfile -Command "(Get-FileHash -Algorithm SHA256 '%BACKUP_FILE%').Hash"') do set "ACTUAL_HASH=%%a"
  if /I not "!EXPECTED_HASH!"=="!ACTUAL_HASH!" (
    echo [ERROR] Backup checksum verification FAILED. Restore aborted for safety.
    exit /b 1
  )
  echo [OK] SHA-256 backup checksum verified.
)

echo Creating pre-restore safety backup first...
call "%~dp0backup-database.bat"

pg_restore --clean --if-exists --no-owner --no-privileges --dbname="%DATABASE_URL%" "%BACKUP_FILE%"
if errorlevel 1 (
  echo [ERROR] pg_restore reported errors. Check PostgreSQL connection and permissions.
  exit /b 1
)

echo [OK] Database successfully restored from %BACKUP_FILE%.
exit /b 0
