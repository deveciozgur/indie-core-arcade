import React from 'react';
import ReactDOM from 'react-dom/client';
import App from './App';
import { ErrorBoundary } from './components/ErrorBoundary';
import { installKioskGuards, keepScreenAwake } from './lib/kiosk';
import { recoverPendingWrite } from './lib/store';
import './index.css';

// Kiosk korumaları: tarayıcı kısayolları, sağ tık, seçim/sürükleme, zoom, geri gitme
installKioskGuards();
// Ekran uykuya geçmesin (uzun süreli fuaye çalışması)
keepScreenAwake();
// Yarım kalmış bir kayıt varsa (elektrik kesintisi / çökme) tamamla
recoverPendingWrite();

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </React.StrictMode>,
);
