import { useState } from 'react';
import { desktop, useAppVersion, useUpdateStatus, type UpdateStatus } from '../lib/desktop';
import type { Settings } from '../lib/types';

const btn = 'rounded-lg border-2 px-4 py-2 font-bold transition-colors disabled:opacity-30';

function statusText(s: UpdateStatus | null): { text: string; color: string } {
  if (!s) return { text: 'Durum alınıyor…', color: 'text-white/60' };
  switch (s.state) {
    case 'idle':
      return { text: 'Henüz denetlenmedi (açılıştan 3 sn sonra ve 4 saatte bir otomatik denetlenir)', color: 'text-white/60' };
    case 'disabled':
      return { text: s.message ?? 'Güncelleme kapalı', color: 'text-white/60' };
    case 'checking':
      return { text: 'Güncellemeler denetleniyor...', color: 'text-neon-blue' };
    case 'available':
      return { text: `Yeni sürüm bulundu: v${s.version} · indirme başlıyor…`, color: 'text-neon-gold' };
    case 'downloading':
      return { text: `İndiriliyor: %${s.percent ?? 0}${s.version ? ` (v${s.version})` : ''}`, color: 'text-neon-gold' };
    case 'downloaded':
      return { text: `v${s.version} indirildi ve kuruluma hazır`, color: 'text-neon-green' };
    case 'not-available':
      return { text: 'Sistem güncel ✓ (en son sürüm kurulu)', color: 'text-neon-green' };
    case 'error':
      return { text: 'Çevrimdışı / Güncelleme sunucusuna ulaşılamadı — oyun etkilenmez, daha sonra tekrar denenir', color: 'text-neon-red' };
  }
}

/** Admin → Sistem: "Yazılım Güncelleme" (yalnızca masaüstü uygulamasında etkin) */
export function UpdateCard({ settings, onChange }: { settings: Settings; onChange: (s: Settings) => void }) {
  const version = useAppVersion();
  const status = useUpdateStatus();
  const [installing, setInstalling] = useState(false);
  const st = statusText(status);
  const pct = status?.state === 'downloading' ? (status.percent ?? 0) : status?.state === 'downloaded' ? 100 : null;

  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
      <div className="flex items-center justify-between">
        <div className="font-bold text-[20px]">Yazılım Güncelleme</div>
        <div className="rounded-full bg-white/10 px-3 py-1 font-mono text-[15px]">Mevcut Sürüm: v{version}</div>
      </div>

      {!desktop ? (
        <div className="text-white/50 text-[15px]">Otomatik güncelleme yalnızca masaüstü uygulamasında (Setup.exe ile kurulan) çalışır. Bu oturum tarayıcı/Chrome kiosk modunda.</div>
      ) : (
        <>
          <div className={`text-[16px] font-semibold ${st.color}`}>{st.text}</div>
          {pct !== null && (
            <div className="h-3 overflow-hidden rounded-full bg-white/10">
              <div className="h-full rounded-full bg-neon-green transition-[width] duration-300" style={{ width: `${pct}%` }} />
            </div>
          )}
          <div className="flex flex-wrap gap-3">
            <button
              disabled={status?.state === 'checking' || status?.state === 'downloading'}
              onClick={() => void desktop!.checkForUpdates()}
              className={`${btn} border-neon-blue text-neon-blue hover:bg-neon-blue/15`}
            >
              Güncellemeleri Denetle
            </button>
            {status?.state === 'downloaded' && (
              <button
                disabled={installing}
                onClick={() => {
                  if (!confirm(`v${status.version} şimdi kurulacak ve uygulama yeniden başlayacak (~10-20 sn). Stok, ayar ve loglar korunur. Devam?`)) return;
                  setInstalling(true);
                  void desktop!.installUpdate().then((ok) => !ok && setInstalling(false));
                }}
                className={`${btn} border-neon-green bg-neon-green/20 text-neon-green hover:bg-neon-green/30`}
              >
                {installing ? 'Kuruluyor…' : 'Güncellemeyi Kur ve Yeniden Başlat'}
              </button>
            )}
          </div>
          <label className="flex cursor-pointer items-center gap-3 pt-1 text-[15px]">
            <input type="checkbox" className="h-5 w-5 accent-[#2ed573]" checked={settings.autoApplyUpdate} onChange={(e) => onChange({ ...settings, autoApplyUpdate: e.target.checked })} />
            <span>
              Güncelleme indiğinde <b>Bekleme Ekranında</b> (oyun oynanmıyorken) otomatik kur
              <span className="block text-white/45 text-[13px]">Kapalıyken yalnızca yukarıdaki butonla veya uygulamadan PIN ile çıkıldığında kurulur. Oyun / Şampiyon ekranı sırasında asla yeniden başlamaz.</span>
            </span>
          </label>
          <label className="flex cursor-pointer items-center gap-3 pt-1 text-[15px]">
            <input type="checkbox" className="h-5 w-5 accent-[#2ed573]" checked={settings.autoStart} onChange={(e) => onChange({ ...settings, autoStart: e.target.checked })} />
            <span>
              <b>Windows açılışında</b> otomatik başlat
              <span className="block text-white/45 text-[13px]">Windows güncellemesi, yeniden başlatma veya elektrik kesintisinden sonra oyun kendiliğinden açılır. Kiosk bilgisayarı otomatik oturum açacak şekilde ayarlanmalıdır.</span>
            </span>
          </label>
        </>
      )}
    </div>
  );
}
