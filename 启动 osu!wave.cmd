@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"

if not exist "node_modules\electron\dist\electron.exe" (
  echo [osu!wave] 未检测到 Electron 运行时，正在安装依赖...
  call npm.cmd install
  if errorlevel 1 (
    echo [osu!wave] 依赖安装失败，请检查网络或 npm 环境。
    pause
    exit /b 1
  )
)

set "NEED_PRESTART=0"
if not exist "dist\wave.png" set "NEED_PRESTART=1"
if not exist "dist\osu-wave.ico" set "NEED_PRESTART=1"
if not exist "dist\bar-metrics.exe" set "NEED_PRESTART=1"
if not exist "dist\cursor-session.exe" set "NEED_PRESTART=1"
if not exist "dist\stretch.mjs" set "NEED_PRESTART=1"

if "%NEED_PRESTART%"=="1" (
  echo [osu!wave] 正在准备图标与辅助组件...
  call npm.cmd run prestart
  if errorlevel 1 (
    echo [osu!wave] 预处理构建失败。
    pause
    exit /b 1
  )
)

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

start "" "%APP_DIR%\node_modules\electron\dist\electron.exe" "%APP_DIR%" %*
endlocal
