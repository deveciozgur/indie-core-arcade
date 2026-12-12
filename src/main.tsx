// kare hızı sınırı: diğer tüm modüllerden önce yüklenmeli (bkz. lib/frameCapInstall.ts)
import './lib/frameCapInstall';
import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installKioskGuards, keepScreenAwake } from './lib/kiosk';
import { ledgerClock } from './lib/clock';
import { desktop } from './lib/desktop';
import { logToApp } from './lib/recovery';
import { latestLogTs, loadClockTrust, loadLogs, mergeJournal, recoverPendingWrite, setJournal } from './lib/store';
import './index.css';

// Kiosk korumaları: tarayıcı kısayolları, sağ tık, seçim/sürükleme, zoom, geri gitme
installKioskGuards();
// Ekran uykuya geçmesin (uzun süreli fuaye çalışması)
keepScreenAwake();
// Yarım kalmış bir kayıt varsa (elektrik kesintisi / çökme) tamamla
recoverPendingWrite();
// Ödül defteri saati: bilgisayar saati son oyun kaydından geri olsa bile limitler kayıt zamanından devam eder
// masaüstü: oyun günlüğü (ana süreçte plays.jsonl). localStorage'daki loglar bozulmuş / silinmişse buradan geri gelir.
if (desktop) {
  const d = desktop;
  setJournal({
    append: (log) => void d.journalAppend(log).catch(() => {}),
    reset: (logs) => void d.journalReset(logs).catch(() => {}),
  });
  try {
    const j = d.journalRead();
    if (!j.exists) void d.journalReset(loadLogs()).catch(() => {}); // ilk açılış: mevcut loglar günlüğe alınır
    else {
      const n = mergeJournal(j.logs);
      if (n) logToApp(`oyun günlüğünden ${n} kayıt geri yüklendi`);
    }
  } catch {
    /* günlük okunamadı: localStorage ile devam */
  }
}
ledgerClock.init(latestLogTs(), loadClockTrust());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
