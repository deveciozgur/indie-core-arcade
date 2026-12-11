import { useEffect, useState } from 'react';
import type { PlayLog } from './types';

/** Electron masaüstü uygulaması köprüsü (electron/preload.cjs). Tarayıcıda (Chrome kiosk) tanımsızdır. */
export type UpdateState = 'idle' | 'disabled' | 'checking' | 'available' | 'not-available' | 'downloading' | 'downloaded' | 'error';

export interface UpdateStatus {
  state: UpdateState;
  percent?: number;
  version?: string;
  message?: string;
  at: number;
}

interface KioskApp {
  isDesktop: true;
  quit: (pin: string) => Promise<boolean>;
  /** ana süreç sayfayı uygulama olarak tanımazsa '' */
  version: () => Promise<string>;
  /** ana süreç sayfayı uygulama olarak tanımazsa null */
  getUpdateStatus: () => Promise<UpdateStatus | null>;
  checkForUpdates: () => Promise<boolean>;
  installUpdate: () => Promise<boolean>;
  /** kurulu uygulamada uygulanan değer; geliştirme / servis testinde null */
  setAutoStart: (on: boolean) => Promise<boolean | null>;
  log: (msg: string) => Promise<boolean>;
  flush: () => Promise<boolean>;
  /** oyun günlüğüne (ana süreç, plays.jsonl) bir kayıt ekle */
  journalAppend: (log: PlayLog) => Promise<boolean>;
  /** günlüğü oku (eşzamanlı; yalnızca açılışta). exists=false: dosya henüz yok */
  journalRead: () => { exists: boolean; logs: PlayLog[] };
  /** günlüğü arşivleyip verilen kayıtlarla yeniden başlat (loglar temizlenince / yedek geri yüklenince) */
  journalReset: (logs: PlayLog[]) => Promise<boolean>;
  onUpdateStatus: (cb: (s: UpdateStatus) => void) => () => void;
}

declare global {
  interface Window {
    kioskApp?: KioskApp;
  }
}

export const desktop: KioskApp | null = typeof window !== 'undefined' ? (window.kioskApp ?? null) : null;

/** Canlı güncelleme durumu (masaüstü uygulaması dışında null) */
export function useUpdateStatus(): UpdateStatus | null {
  const [s, setS] = useState<UpdateStatus | null>(null);
  useEffect(() => {
    if (!desktop) return;
    let alive = true;
    void desktop.getUpdateStatus().then((v) => alive && setS(v));
    const off = desktop.onUpdateStatus(setS);
    return () => {
      alive = false;
      off();
    };
  }, []);
  return s;
}

/** Kurulu sürüm (masaüstü: app.getVersion; tarayıcı: derleme sürümü) */
export function useAppVersion(): string {
  const [v, setV] = useState<string>(__APP_VERSION__);
  useEffect(() => {
    if (desktop) void desktop.version().then((x) => x && setV(x));
  }, []);
  return v;
}
