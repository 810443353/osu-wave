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

if not exist "dist\osu-wave.ico" (
  echo [osu!wave] 正在生成应用图标...
  call npm.cmd run prestart
  if errorlevel 1 (
    echo [osu!wave] 图标生成失败。
    pause
    exit /b 1
  )
)

set "APP_DIR=%~dp0"
if "%APP_DIR:~-1%"=="\" set "APP_DIR=%APP_DIR:~0,-1%"

powershell -NoProfile -ExecutionPolicy Bypass -Command "$dir = $env:APP_DIR; $desktop = [Environment]::GetFolderPath('Desktop'); $lnkPath = Join-Path $desktop 'osu!wave.lnk'; $ws = New-Object -ComObject WScript.Shell; $sc = $ws.CreateShortcut($lnkPath); $sc.TargetPath = Join-Path $dir 'node_modules\electron\dist\electron.exe'; $sc.Arguments = '.'; $sc.WorkingDirectory = $dir; $sc.IconLocation = (Join-Path $dir 'dist\osu-wave.ico') + ',0'; $sc.Description = 'osu!wave (简体中文 + 在线搜谱版)'; $sc.Save(); Write-Host ('[osu!wave] 已创建桌面快捷方式: ' + $lnkPath)"
if errorlevel 1 (
  echo [osu!wave] 创建桌面快捷方式失败。
  pause
  exit /b 1
)

pause
endlocal
