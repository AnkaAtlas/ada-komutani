@echo off
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Ada Komutani - Windows VDS Sunucusu
cd /d "%~dp0"

set "FORCE_BUILD=0"
set "NO_RESTART=0"
set "CHECK_ONLY=0"

:parse_args
if "%~1"=="" goto :args_done
if /i "%~1"=="--build" set "FORCE_BUILD=1"
if /i "%~1"=="-b" set "FORCE_BUILD=1"
if /i "%~1"=="--no-restart" set "NO_RESTART=1"
if /i "%~1"=="--check" set "CHECK_ONLY=1"
shift
goto :parse_args
:args_done

echo ============================================================
echo   ADA KOMUTANI - Windows VDS Baslatici
echo ============================================================

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi.
  echo https://nodejs.org adresinden Node.js 24 veya uzeri bir surum kurun.
  if "!CHECK_ONLY!"=="0" pause
  exit /b 1
)

set "NODE_MAJOR=0"
for /f "usebackq delims=" %%v in (`node -p "process.versions.node.split('.')[0]"`) do set "NODE_MAJOR=%%v"
if !NODE_MAJOR! LSS 24 (
  echo [HATA] Node.js 24 veya daha yeni bir surum gerekli.
  for /f "usebackq delims=" %%v in (`node -v`) do echo Yuklu surum: %%v
  if "!CHECK_ONLY!"=="0" pause
  exit /b 1
)

if not exist "node_modules\ws" (
  echo [VDS] Paketler kuruluyor ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    if "!CHECK_ONLY!"=="0" pause
    exit /b 1
  )
) else if not exist "node_modules\three" (
  echo [VDS] Paketler kuruluyor ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    if "!CHECK_ONLY!"=="0" pause
    exit /b 1
  )
) else if not exist "node_modules\vite" (
  echo [VDS] Paketler kuruluyor ^(npm install^)...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz oldu.
    if "!CHECK_ONLY!"=="0" pause
    exit /b 1
  )
)

if not exist ".env" (
  if exist ".env.example" (
    copy /y ".env.example" ".env" >nul
    echo [VDS] .env dosyasi .env.example sablonundan olusturuldu.
    echo [VDS] PORT, HOST, ADMIN_PASSWORD ve TRUST_PROXY icin .env dosyasini duzenleyebilirsiniz.
  )
)

set "DISP_HOST=0.0.0.0"
set "DISP_PORT=3000"
if exist ".env" (
  for /f "usebackq eol=# tokens=1,* delims==" %%a in (".env") do (
    if /i "%%a"=="HOST" if not "%%b"=="" set "DISP_HOST=%%b"
    if /i "%%a"=="PORT" if not "%%b"=="" set "DISP_PORT=%%b"
  )
)
if defined HOST set "DISP_HOST=%HOST%"
if defined PORT set "DISP_PORT=%PORT%"

if not exist "client\dist\index.html" set "FORCE_BUILD=1"
if "!FORCE_BUILD!"=="1" (
  echo [VDS] Oyun arayuzu derleniyor ^(npm run build^)...
  call npm run build
  if errorlevel 1 (
    echo [HATA] Derleme ^(npm run build^) basarisiz oldu.
    if "!CHECK_ONLY!"=="0" pause
    exit /b 1
  )
)

echo.
echo   Dinlenen adres   : http://!DISP_HOST!:!DISP_PORT!
echo   Saglik kontrolu  : http://127.0.0.1:!DISP_PORT!/health
echo   Guvenlik duvari  : Windows Defender Firewall'da TCP !DISP_PORT! portuna izin verin.
echo   Yeniden derleme  : vds-baslat.bat --build
echo   Durdurmak icin   : Ctrl+C
echo.

if "!CHECK_ONLY!"=="1" (
  echo [VDS] Kontrol tamamlandi ^(--check^). Sunucu baslatilmaya hazir.
  exit /b 0
)

set "NODE_ENV=production"

:run_loop
echo [%date% %time%] Sunucu baslatiliyor...
node server/index.js
set "EXIT_CODE=!ERRORLEVEL!"

if "!EXIT_CODE!"=="0" (
  echo [%date% %time%] Sunucu temiz sekilde durduruldu.
  goto :end_clean
)

if "!NO_RESTART!"=="1" (
  echo [%date% %time%] [HATA] Sunucu !EXIT_CODE! kodu ile kapandi.
  exit /b !EXIT_CODE!
)

echo [%date% %time%] [UYARI] Sunucu beklenmedik sekilde kapandi ^(kod: !EXIT_CODE!^). 5 saniye sonra yeniden baslatilacak...
timeout /t 5 /nobreak >nul
goto :run_loop

:end_clean
exit /b 0
