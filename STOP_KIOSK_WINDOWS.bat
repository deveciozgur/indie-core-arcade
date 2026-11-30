@echo off
rem INDIE CORE LAUNCHPAD - Kiosk'u tamamen kapatir (tarayici + yerel sunucu + baslatici dongusu)
chcp 65001 >nul
echo Kiosk kapatiliyor...
rem 1) baslatici dongusunu durdur (yeniden acmasin)
taskkill /FI "WINDOWTITLE eq Indie Core Launchpad - Kiosk*" /T /F >nul 2>nul
rem 2) yalnizca kiosk profiliyle acilmis tarayici pencerelerini kapat (kisisel Chrome'a dokunmaz)
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='chrome.exe' OR Name='msedge.exe'\" | Where-Object { $_.CommandLine -like '*.kiosk-profile*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
rem 3) yerel sunucuyu kapat
taskkill /FI "WINDOWTITLE eq Launchpad Sunucu*" /T /F >nul 2>nul
rem    (yalnizca bu projenin "vite preview --port 4317" sureci; ayni porttaki baska uygulamalara dokunmaz)
powershell -NoProfile -Command "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | Where-Object { $_.CommandLine -like '*vite*preview*--port 4317*' } | ForEach-Object { Stop-Process -Id $_.ProcessId -Force -ErrorAction SilentlyContinue }"
echo Tamam. Veriler (stok, loglar) tarayici profilinde saklidir; tekrar baslatinca kaldigi yerden devam eder.
timeout /t 3 >nul
