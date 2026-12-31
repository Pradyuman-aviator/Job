@echo off
title Job
cd /d "%~dp0"
node -e "process.exit(process.versions.node.startsWith('22.')?0:1)" >nul 2>nul
if %errorlevel%==0 (
  node scripts\start.mjs
) else (
  where fnm >nul 2>nul || (
    echo This app needs Node 22. Get it from https://nodejs.org
    pause
    exit /b 1
  )
  fnm exec --using=22 node scripts\start.mjs
)
if errorlevel 1 pause
