@echo off
setlocal
cd /d "%~dp0" || exit /b 1
where npm.cmd >nul 2>nul || (
  echo Install Node.js 22.12 or newer first.
  pause
  exit /b 1
)
if not exist node_modules\.bin\electron.cmd (
  call npm.cmd ci --no-audit --no-fund || goto failed
)
call npm.cmd start || goto failed
exit /b 0
:failed
pause
exit /b 1
