@echo off
setlocal enabledelayedexpansion
set "ROOT_DIR=%~dp0..\.."
set "POS_PORT=%~1"
if "%POS_PORT%"=="" (
  if exist "%ROOT_DIR%\.env" (
    for /f "usebackq tokens=1,* delims==" %%a in ("%ROOT_DIR%\.env") do (
      if /I "%%a"=="PORT" (
        set "POS_PORT=%%~b"
      )
    )
  )
)
if "%POS_PORT%"=="" set "POS_PORT=3000"

echo ============================================================================
echo  NPS SUMMERBREEZE POS - Windows Firewall Configuration (Port %POS_PORT%)
echo ============================================================================
net session >nul 2>&1
if errorlevel 1 (
  echo [WARN] Administrator privileges are required to modify Windows Firewall.
  echo Right-click configure-firewall.bat and choose "Run as administrator".
  exit /b 1
)

netsh advfirewall firewall delete rule name="NPS Summerbreeze POS Local Server" >nul 2>&1
netsh advfirewall firewall add rule ^
  name="NPS Summerbreeze POS Local Server" ^
  dir=in ^
  action=allow ^
  protocol=TCP ^
  localport=%POS_PORT% ^
  profile=private,domain ^
  description="Allows restaurant tills, waiter tablets, kitchen screens and QR devices to reach NPS Summerbreeze POS on LAN"

if errorlevel 1 (
  echo [ERROR] Failed to add Windows Firewall rule for TCP port %POS_PORT%.
  exit /b 1
)

echo [OK] Inbound TCP port %POS_PORT% opened for Private & Domain networks.
exit /b 0
