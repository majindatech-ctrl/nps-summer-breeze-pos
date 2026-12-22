@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\..\.."

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 20 LTS is required to run the configuration wizard.
  pause
  exit /b 1
)

call node "%~dp0setup-wizard.mjs" --config-only
if errorlevel 1 (
  echo [ERROR] Server configuration update failed.
  pause
  exit /b 1
)

echo.
echo [OK] Configuration updated. Restart the POS server if it is currently running.
pause
exit /b 0
