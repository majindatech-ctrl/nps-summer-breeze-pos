@echo off
setlocal enabledelayedexpansion
cd /d "%~dp0\..\.."

echo ============================================================================
echo  NPS SUMMERBREEZE POS - Windows 10 Local Server Installer
echo  Compatible with Windows 10 Home ^& Windows 10 Pro (No Docker/Linux needed)
echo ============================================================================
echo.

where node >nul 2>&1
if errorlevel 1 (
  echo [ERROR] Node.js 20 LTS is not installed or not in PATH.
  echo Download and install Node.js 20 LTS from https://nodejs.org/ and re-run install.bat.
  pause
  exit /b 1
)

for /f "delims=" %%v in ('node -v') do set "NODE_VER=%%v"
echo [OK] Detected Node.js %NODE_VER%

call node "%~dp0setup-wizard.mjs"
if errorlevel 1 (
  echo.
  echo [ERROR] Windows setup wizard did not complete cleanly.
  pause
  exit /b 1
)

set "POS_PORT=3000"
if exist ".env" (
  for /f "usebackq tokens=1,* delims==" %%a in (".env") do (
    if /I "%%a"=="PORT" (
      set "POS_PORT=%%~b"
    )
  )
)

echo.
echo [Final] Configuring Windows Firewall ^& Auto-Start Scheduled Task...
call "%~dp0configure-firewall.bat" %POS_PORT%

schtasks /Delete /TN "NPSSummerbreezePOS" /F >nul 2>&1
schtasks /Create ^
  /TN "NPSSummerbreezePOS" ^
  /SC ONSTART ^
  /RU SYSTEM ^
  /RL HIGHEST ^
  /TR "\"%~dp0start-server.bat\"" ^
  /F

if errorlevel 1 (
  echo [WARN] Run install.bat as Administrator to register automatic boot startup.
) else (
  echo [OK] Auto-start Windows Task 'NPSSummerbreezePOS' registered (Home ^& Pro compatible).
)

echo.
echo ============================================================================
echo  INSTALLATION COMPLETE
echo  Local Computer URL : http://localhost:%POS_PORT%
echo  LAN IPv4 Addresses :
for /f "tokens=2 delims=:" %%a in ('ipconfig ^| findstr /C:"IPv4"') do (
  set "IP=%%a"
  set "IP=!IP: =!"
  echo    -^> http://!IP!:%POS_PORT%
)
echo  Share the LAN URL above with Waiter Tablets, Tills, Kitchen/Bar ^& QR Menus.
echo ============================================================================
echo.
pause
exit /b 0
