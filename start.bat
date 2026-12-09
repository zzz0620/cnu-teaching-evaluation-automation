@echo off
chcp 65001 >nul
setlocal
cd /d "%~dp0"
title CNU 评教助手

where node >nul 2>nul
if errorlevel 1 (
  echo 未检测到 Node.js（需要 22 及以上版本）。
  echo 请先安装 Node.js，或直接双击 release\cnu-teaching-evaluation-automation.exe 运行。
  pause
  exit /b 1
)

if not exist "node_modules" (
  echo 首次运行，正在安装依赖（npm ci）...
  call npm ci
  if errorlevel 1 (
    echo 依赖安装失败，请检查网络或 Node.js 版本。
    pause
    exit /b 1
  )
)

node "src\index.js" %*
set "EXIT_CODE=%ERRORLEVEL%"
if not "%EXIT_CODE%"=="0" (
  echo.
  echo 程序异常退出（错误码：%EXIT_CODE%）。
  pause
)
exit /b %EXIT_CODE%
