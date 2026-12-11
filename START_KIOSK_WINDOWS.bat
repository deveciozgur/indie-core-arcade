@echo off
rem ============================================================
rem  INDIE CORE LAUNCHPAD - Kiosk baslatici (Windows)
rem  Cift tiklayin. Uretim derlemesi alinir, yerel sunucu acilir,
rem  Chrome (yoksa Edge) tam ekran kiosk modunda baslar.
rem  Tarayici kapanirsa / cokerse otomatik yeniden acilir.
rem ============================================================
setlocal EnableExtensions EnableDelayedExpansion
chcp 65001 >nul
title Indie Core Launchpad - Kiosk
cd /d "%~dp0"

set "PORT=4317"
set "URL=http://127.0.0.1:%PORT%"
set "PROFILE=%~dp0.kiosk-profile"

where node >nul 2>nul
if errorlevel 1 (
  echo [HATA] Node.js bulunamadi. https://nodejs.org adresinden LTS surumunu kurup tekrar deneyin.
  pause
  exit /b 1
)

if not exist "node_modules\" (
  echo [1/4] Bagimliliklar kuruluyor ^(ilk calistirma, internet gerekir^)...
  call npm install
  if errorlevel 1 (
    echo [HATA] npm install basarisiz.
    pause
    exit /b 1
  )
) else (
  echo [1/4] Bagimliliklar hazir.
)

echo [2/4] Uretim derlemesi aliniyor...
call npm run build
if errorlevel 1 (
  if exist "dist\index.html" (
    echo [UYARI] Derleme basarisiz; onceki derleme kullanilacak.
  ) else (
    echo [HATA] Derleme yok ve alinamadi.
    pause
    exit /b 1
  )
)

rem Port zaten doluysa (onceki oturum) yeniden sunucu acma
powershell -NoProfile -Command "try{ if((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%').Content -like '*Indie Core Launchpad*'){exit 0}else{exit 1} }catch{ exit 1 }"
if errorlevel 1 (
  echo [3/4] Sunucu baslatiliyor: %URL%
  start "Launchpad Sunucu" /min cmd /c "npm run start"
) else (
  echo [3/4] Sunucu zaten calisiyor: %URL%
)

rem Sunucu hazir olana kadar bekle (en fazla 60 sn)
powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){ try{ if((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%').Content -like '*Indie Core Launchpad*'){exit 0} }catch{}; Start-Sleep -Milliseconds 500 }; exit 1"
if errorlevel 1 (
  echo [HATA] Sunucu 60 sn icinde acilmadi veya %PORT% portunu baska bir uygulama kullaniyor. "Launchpad Sunucu" penceresini kontrol edin.
  pause
  exit /b 1
)

rem Tarayici: Chrome, yoksa Edge
set "BROWSER="
for %%P in ("%ProgramFiles%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Google\Chrome\Application\chrome.exe" "%LocalAppData%\Google\Chrome\Application\chrome.exe" "%ProgramFiles(x86)%\Microsoft\Edge\Application\msedge.exe" "%ProgramFiles%\Microsoft\Edge\Application\msedge.exe") do (
  if not defined BROWSER if exist "%%~P" set "BROWSER=%%~P"
)
if not defined BROWSER (
  echo [HATA] Google Chrome veya Microsoft Edge bulunamadi.
  pause
  exit /b 1
)

rem NOT: --incognito BILEREK kullanilmiyor. Gizli modda tarayici kapaninca localStorage silinir
rem (stoklar ve kazanan loglari kaybolur). Bunun yerine sadece kiosk'a ait ayri bir profil kullanilir.
set FLAGS=--kiosk "%URL%" --user-data-dir="%PROFILE%" --no-first-run --no-default-browser-check --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required --disable-features=Translate,TranslateUI,OverscrollHistoryNavigation --disable-session-crashed-bubble --noerrdialogs --disable-infobars --disable-background-timer-throttling --disable-renderer-backgrounding --disable-backgrounding-occluded-windows --password-store=basic --check-for-update-interval=31536000

echo [4/4] Kiosk aciliyor: %BROWSER%
echo.
echo   Tarayici kapanir veya cokerse 3 sn icinde otomatik yeniden acilir.
echo   TAMAMEN KAPATMAK: STOP_KIOSK_WINDOWS.bat dosyasini calistirin
echo   ^(veya once bu pencereyi, sonra "Launchpad Sunucu" penceresini kapatin^).
echo.

rem Onceki oturumdan kalmis cikis bayragini temizle
if exist "%~dp0.kiosk-exit" del /q "%~dp0.kiosk-exit" >nul 2>nul

:loop
rem Oyunda Ctrl+Shift+X + PIN ile cikis yapildiysa yeniden acma; sunucuyu kapat ve bitir
if exist "%~dp0.kiosk-exit" goto pinexit
rem Sunucu cokmusse yeniden baslat ve kiosk tarayicisini kapat (baglanti hatasi sayfasinda kalmasin; dongu yeniden acar)
powershell -NoProfile -Command "try{ if((Invoke-WebRequest -UseBasicParsing -TimeoutSec 3 '%URL%').Content -like '*Indie Core Launchpad*'){exit 0}else{exit 1} }catch{ exit 1 }"
if errorlevel 1 (
  echo [%time%] Sunucu yanit vermiyor, yeniden baslatiliyor...
  taskkill /FI "WINDOWTITLE eq Launchpad Sunucu*" /T /F >nul 2>nul
  start "Launchpad Sunucu" /min cmd /c "npm run start"
  powershell -NoProfile -Command "for($i=0;$i -lt 120;$i++){ try{ if((Invoke-WebRequest -UseBasicParsing -TimeoutSec 2 '%URL%').Content -like '*Indie Core Launchpad*'){exit 0} }catch{}; Start-Sleep -Milliseconds 500 }; exit 1"
  powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*.kiosk-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
)
rem Ayni profille zaten acik bir kiosk varsa ikinci pencere acma
powershell -NoProfile -Command "if (Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*.kiosk-profile*' }) { exit 0 } else { exit 1 }"
if errorlevel 1 (
  echo [%time%] Kiosk baslatildi.
  "%BROWSER%" %FLAGS%
)
if exist "%~dp0.kiosk-exit" goto pinexit
timeout /t 3 /nobreak >nul
goto loop

:pinexit
del /q "%~dp0.kiosk-exit" >nul 2>nul
echo [%time%] Kiosk yonetici PIN'i ile kapatildi. Sunucu durduruluyor...
taskkill /FI "WINDOWTITLE eq Launchpad Sunucu*" /T /F >nul 2>nul
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*vite*preview*--port 4317*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Tamam. Tekrar acmak icin START_KIOSK_WINDOWS.bat dosyasini calistirin.
timeout /t 5 >nul
exit /b 0
