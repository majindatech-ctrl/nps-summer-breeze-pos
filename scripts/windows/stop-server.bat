@echo off
setlocal enabledelayedexpansion
echo Stopping NPS SUMMERBREEZE POS Central Server...
schtasks /End /TN "NPSSummerbreezePOS" >nul 2>&1

set "ROOT_DIR=%~dp0..\.."
set "POS_PORT=3000"
if exist "%ROOT_DIR%\.env" (
  for /f "usebackq tokens=1,* delims==" %%a in ("%ROOT_DIR%\.env") do (
    if /I "%%a"=="PORT" (
      set "POS_PORT=%%~b"
    )
  )
)

echo Checking for listener on TCP port %POS_PORT%...
for /f "tokens=5" %%p in ('netstat -ano ^| findstr ":%POS_PORT% " ^| findstr LISTENING') do (
  echo Terminating Node listener PID %%p...
  taskkill /PID %%p /F >nul 2>&1
)

echo [OK] Stop command completed.
exit /b 0
