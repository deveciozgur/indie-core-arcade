/**
 * Kiosk girdi kilidi: oyuncuların tarayıcıyı yanlışlıkla bozmasını engeller.
 * Not: Bazı kısayollar (Ctrl+W, Alt+F4, Alt+Tab, Win tuşu) tarayıcı/işletim sistemi tarafından ayrılmıştır ve
 * sayfa içinden engellenemez; bunlar için başlatma betiği tarayıcıyı otomatik yeniden açar.
 */

const isTextField = (t: EventTarget | null) => {
  const el = t as HTMLElement | null;
  if (!el) return false;
  return el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement || el.isContentEditable;
};

/** Engellenen tarayıcı kısayolları (Ctrl/Cmd ile) */
const BLOCK_CTRL = new Set(['r', 'w', 'p', 's', 'o', 'n', 't', 'u', 'f', 'g', 'h', 'j', 'd', 'l', 'e', 'k', '+', '-', '=', '0']);

export function installKioskGuards() {
  // sağ tık, metin seçimi, sürükleme
  window.addEventListener('contextmenu', (e) => e.preventDefault());
  window.addEventListener('selectstart', (e) => {
    if (!isTextField(e.target)) e.preventDefault();
  });
  window.addEventListener('dragstart', (e) => e.preventDefault());
  window.addEventListener('drop', (e) => e.preventDefault());
  window.addEventListener('dragover', (e) => e.preventDefault());
  // ctrl+tekerlek zoom, pinch zoom
  window.addEventListener('wheel', (e) => e.ctrlKey && e.preventDefault(), { passive: false });
  window.addEventListener('gesturestart', (e) => e.preventDefault());
  // fare yan tuşları (geri / ileri)
  window.addEventListener('mouseup', (e) => {
    if (e.button === 3 || e.button === 4) e.preventDefault();
  });

  // klavye: yakalama fazında, uygulamadan ÖNCE çalışır (yalnızca varsayılan davranışı engeller, olayı durdurmaz)
  window.addEventListener(
    'keydown',
    (e) => {
      const k = e.key.toLowerCase();
      const mod = e.ctrlKey || e.metaKey;
      // yenileme / geliştirici araçları / yazdır / kaydet / kapat / yeni pencere / adres çubuğu / bul / zoom
      if (e.key === 'F5' || e.key === 'F12' || e.key === 'F3' || e.key === 'F6' || e.key === 'F7' || e.key === 'F11' || e.key === 'BrowserBack' || e.key === 'BrowserForward' || e.key === 'BrowserRefresh') {
        e.preventDefault();
        return;
      }
      if (mod && (BLOCK_CTRL.has(k) || (e.shiftKey && (k === 'i' || k === 'j' || k === 'c' || k === 'delete' || k === 'r')))) {
        // Ctrl+Shift+A / T / Enter yönetici kısayollarıdır: varsayılanı engelle ama olayı uygulamaya geçir
        e.preventDefault();
        return;
      }
      // Alt+Sol/Sağ (geri / ileri), Alt+Home
      if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight' || e.key === 'Home')) {
        e.preventDefault();
        return;
      }
      if (isTextField(e.target)) return;
      // Backspace geri gitmesin; Space / ok tuşları kaydırma ya da odaklı butonu tetiklemesin
      if (e.key === 'Backspace' || e.code === 'Space' || e.key === 'Enter' || e.key.startsWith('Arrow') || e.key === 'PageUp' || e.key === 'PageDown' || e.key === 'Home' || e.key === 'End' || e.key === 'Tab') {
        e.preventDefault();
      }
    },
    { capture: true },
  );
  // Space bırakıldığında da odaklı buton "click" üretmesin
  window.addEventListener(
    'keyup',
    (e) => {
      if (!isTextField(e.target) && (e.code === 'Space' || e.key === 'Enter')) e.preventDefault();
    },
    { capture: true },
  );
  // fareyle tıklanan butonlar odakta kalmasın (Space ile yeniden tetiklenmesin)
  window.addEventListener('pointerup', () => {
    const a = document.activeElement as HTMLElement | null;
    if (a && a !== document.body && !isTextField(a)) a.blur();
  });

  // geri tuşuyla sayfadan çıkışı engelle (history kilidi)
  history.pushState(null, '', location.href);
  window.addEventListener('popstate', () => history.pushState(null, '', location.href));
}

/** Ekranın uykuya geçmesini engelle (Screen Wake Lock API); sekme geri gelince yeniden al */
export function keepScreenAwake() {
  type WL = { release(): Promise<void>; addEventListener(t: 'release', cb: () => void): void };
  const nav = navigator as Navigator & { wakeLock?: { request(type: 'screen'): Promise<WL> } };
  if (!nav.wakeLock) return;
  let lock: WL | null = null;
  const acquire = async () => {
    try {
      if (document.visibilityState !== 'visible' || lock) return;
      lock = await nav.wakeLock!.request('screen');
      lock.addEventListener('release', () => {
        lock = null;
      });
    } catch {
      /* kullanıcı etkileşimi gerekebilir; bir sonraki tuşta tekrar denenir */
    }
  };
  void acquire();
  document.addEventListener('visibilitychange', () => void acquire());
  window.addEventListener('keydown', () => void acquire(), { passive: true });
  window.addEventListener('pointerdown', () => void acquire(), { passive: true });
}
