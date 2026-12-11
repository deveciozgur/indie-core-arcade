import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installKioskGuards, keepScreenAwake } from './lib/kiosk';
import { ledgerClock } from './lib/clock';
import { latestLogTs, recoverPendingWrite } from './lib/store';
import './index.css';

// Kiosk korumaları: tarayıcı kısayolları, sağ tık, seçim/sürükleme, zoom, geri gitme
installKioskGuards();
// Ekran uykuya geçmesin (uzun süreli fuaye çalışması)
keepScreenAwake();
// Yarım kalmış bir kayıt varsa (elektrik kesintisi / çökme) tamamla
recoverPendingWrite();
// Ödül defteri saati: bilgisayar saati son oyun kaydından geri olsa bile limitler kayıt zamanından devam eder
ledgerClock.init(latestLogTs());

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
