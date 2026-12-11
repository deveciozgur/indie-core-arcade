#!/bin/bash
# ============================================================
#  INDIE CORE LAUNCHPAD - Kiosk başlatıcı (macOS)
#  Çift tıklayın. İlk kez: Terminal'de  chmod +x START_KIOSK_MAC.command
#  Üretim derlemesi alınır, yerel sunucu açılır, Chrome (yoksa Edge) kiosk modunda başlar.
#  Tarayıcı kapanır/çökerse otomatik yeniden açılır. Kapatmak: bu Terminal penceresinde Ctrl+C.
# ============================================================
cd "$(dirname "$0")" || exit 1

PORT=4317
URL="http://127.0.0.1:$PORT"
PROFILE="$PWD/.kiosk-profile"

pause_exit() { echo "$1"; read -r -p "Kapatmak için Enter'a basın..."; exit 1; }

command -v node >/dev/null 2>&1 || pause_exit "[HATA] Node.js bulunamadı. https://nodejs.org adresinden LTS sürümünü kurun."

if [ ! -d node_modules ]; then
  echo "[1/4] Bağımlılıklar kuruluyor (ilk çalıştırma, internet gerekir)..."
  npm install || pause_exit "[HATA] npm install başarısız."
else
  echo "[1/4] Bağımlılıklar hazır."
fi

echo "[2/4] Üretim derlemesi alınıyor..."
if ! npm run build; then
  [ -f dist/index.html ] && echo "[UYARI] Derleme başarısız; önceki derleme kullanılacak." || pause_exit "[HATA] Derleme yok."
fi

SERVER_PID=""
if curl -sf "$URL" 2>/dev/null | grep -q "Indie Core Launchpad"; then
  echo "[3/4] Sunucu zaten çalışıyor: $URL"
else
  echo "[3/4] Sunucu başlatılıyor: $URL"
  npm run start > .kiosk-server.log 2>&1 &
  SERVER_PID=$!
fi

cleanup() {
  echo; echo "Kiosk kapatılıyor..."
  [ -n "$SERVER_PID" ] && kill "$SERVER_PID" 2>/dev/null
  pkill -f "kiosk-profile" 2>/dev/null
  pkill -f "vite preview --port $PORT" 2>/dev/null
  exit 0
}
trap cleanup INT TERM

for _ in $(seq 1 120); do curl -sf "$URL" 2>/dev/null | grep -q "Indie Core Launchpad" && break; sleep 0.5; done
curl -sf "$URL" 2>/dev/null | grep -q "Indie Core Launchpad" || pause_exit "[HATA] Sunucu 60 sn içinde açılmadı (.kiosk-server.log dosyasına bakın)."

BROWSER="/Applications/Google Chrome.app/Contents/MacOS/Google Chrome"
[ -x "$BROWSER" ] || BROWSER="/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge"
[ -x "$BROWSER" ] || pause_exit "[HATA] Google Chrome veya Microsoft Edge bulunamadı."

# NOT: --incognito BİLEREK kullanılmıyor: gizli modda tarayıcı kapanınca stok ve loglar silinir.
FLAGS=(--kiosk "$URL" --user-data-dir="$PROFILE" --no-first-run --no-default-browser-check
  --disable-pinch --overscroll-history-navigation=0 --autoplay-policy=no-user-gesture-required
  --disable-features=Translate,TranslateUI,OverscrollHistoryNavigation --disable-session-crashed-bubble
  --noerrdialogs --disable-infobars --disable-background-timer-throttling --disable-renderer-backgrounding
  --disable-backgrounding-occluded-windows --password-store=basic --check-for-update-interval=31536000)

echo "[4/4] Kiosk açılıyor. Kapatmak için bu pencerede Ctrl+C."
# ekran uykusunu engelle (oturum boyunca)
caffeinate -dimsu -w $$ &
rm -f .kiosk-exit
while true; do
  # Oyunda Ctrl+Shift+X + PIN ile çıkış yapıldıysa yeniden açma; sunucuyu kapat ve bitir
  if [ -f .kiosk-exit ]; then
    rm -f .kiosk-exit
    echo "[$(date +%H:%M:%S)] Kiosk yönetici PIN'i ile kapatıldı."
    cleanup
  fi
  # sunucu çöktüyse yeniden başlat ve kiosk tarayıcısını kapat (bağlantı hatası sayfasında kalmasın; döngü yeniden açar)
  if ! curl -sf --max-time 3 "$URL" 2>/dev/null | grep -q "Indie Core Launchpad"; then
    echo "[$(date +%H:%M:%S)] Sunucu yanıt vermiyor, yeniden başlatılıyor..."
    pkill -f "vite preview --port $PORT" 2>/dev/null
    npm run start > .kiosk-server.log 2>&1 &
    SERVER_PID=$!
    for _ in $(seq 1 120); do curl -sf "$URL" 2>/dev/null | grep -q "Indie Core Launchpad" && break; sleep 0.5; done
    pkill -f "kiosk-profile" 2>/dev/null
  fi
  if ! pgrep -f "kiosk-profile" >/dev/null 2>&1; then
    echo "[$(date +%H:%M:%S)] Kiosk başlatıldı."
    "$BROWSER" "${FLAGS[@]}" >/dev/null 2>&1
  fi
  sleep 3
done
