import { Component, type ReactNode } from 'react';

interface State {
  error: Error | null;
}

/**
 * Son savunma hattı: beklenmeyen bir arayüz hatasında kiosk boş ekranda kalmaz;
 * kısa bir mesajdan sonra sayfa kendini yeniden yükler (veriler localStorage'da güvende).
 */
export class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };
  private timer: number | null = null;

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error) {
    console.error('Kiosk hata yakaladı, yeniden başlatılıyor:', error);
    // 3 sn içinde sahne güvenle yeniden kurulur (veriler localStorage'da)
    this.timer = window.setTimeout(() => location.reload(), 3000);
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
          <div style={{ fontSize: 28, opacity: 0.8, marginTop: 12 }}>3 saniye içinde yeniden başlıyoruz.</div>
        </div>
      </div>
    );
  }
}
