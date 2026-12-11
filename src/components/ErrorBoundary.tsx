import { Component, type ReactNode } from 'react';
import { scheduleReload } from '../lib/recovery';

interface State {
  error: Error | null;
  delayMs: number;
}

/**
 * Son savunma hattı: beklenmeyen bir arayüz hatasında kiosk boş ekranda kalmaz;
 * kısa bir mesajdan sonra sayfa kendini yeniden yükler (veriler localStorage'da güvende).
 * Hata tekrarlarsa bekleme artar (3 → 6 → 12 … en fazla 60 sn): sürekli çöken bir kioskta
 * işlemci/disk boşa dönmez ve görevli mesajı okuyabilir.
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null, delayMs: 3000 };
  private timer: number | null = null;

  static getDerivedStateFromError(error: Error): State {
    return { error } as Partial<State> as State;
  }

  componentDidCatch(error: Error) {
    console.error('Kiosk hata yakaladı, yeniden başlatılıyor:', error);
    const { delay, timer } = scheduleReload(`arayüz hatası: ${error?.message ?? error}`);
    this.timer = timer;
    this.setState({ delayMs: delay });
  }

  componentWillUnmount() {
    if (this.timer) clearTimeout(this.timer);
  }

  render() {
    if (!this.state.error) return this.props.children;
    return (
      <div style={{ position: 'fixed', inset: 0, display: 'grid', placeItems: 'center', background: '#1e1b4b', color: '#fff', fontFamily: 'Fredoka, sans-serif', textAlign: 'center' }}>
        <div>
          <div style={{ fontSize: 64, fontWeight: 700 }}>🚀 Roket bakımda…</div>
          <div style={{ fontSize: 28, opacity: 0.8, marginTop: 12 }}>{Math.round(this.state.delayMs / 1000)} saniye içinde yeniden başlıyoruz.</div>
          {this.state.delayMs > 3000 && <div style={{ fontSize: 20, opacity: 0.55, marginTop: 24 }}>Sorun tekrarlıyor · Lütfen görevliyi çağırın</div>}
        </div>
      </div>
    );
  }
}
