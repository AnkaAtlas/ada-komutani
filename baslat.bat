@echo off
chcp 65001 >nul
title Ada Komutani sunucusu
cd /d "%~dp0"
where node >nul 2>nul || (echo Node.js bulunamadi. https://nodejs.org adresinden kurun. & pause & exit /b 1)
node tools/start.js
pause
