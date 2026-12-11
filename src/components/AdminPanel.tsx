import { useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { resetLeaderboard, subscribeLeaderboard, todayTop, type LeaderEntry } from '../lib/leaderboard';
import { audio } from '../lib/audio';
import { DEFAULT_STAGES } from '../lib/defaults';
import { ledgerClock, ledgerNow } from '../lib/clock';
import { acknowledgeStorageFault, clearLogs, dismissSettingsNotice, getSettingsNotice, downloadFullBackup, exportCSV, exportJSON, getStorageError, getStorageFault, hasPendingWrite, isPrizeAvailable, parseFullBackup, recoverPendingWrite, restoreFullBackup, startOfToday, storageUsage, subscribeStorage, winsSince } from '../lib/store';
import type { PlayLog, Settings, StageConfig } from '../lib/types';
import { MAX_INPUT_OFFSET } from '../game/engine';
import { quality, resetGuard, useCinematic } from '../three/quality';
import { championMin, dayOf, daysWithPlays, downloadReport, hourly, hourRange, summarize } from '../lib/report';
import { EconomyTab } from './EconomyTab';
import { LatencyCalibration } from './LatencyCalibration';
import { PrizeIcon } from './PrizeIcon';
import { UpdateCard } from './UpdateCard';

interface Props {
  settings: Settings;
  logs: PlayLog[];
  credits: number;
  onChange: (s: Settings) => void;
  onLogsCleared: () => void;
  onResetAll: () => void;
  onGrantCredit: (n: number) => void;
  onClose: () => void;
  /** PIN zaten doğrulandı → doğrudan çıkış onayı */
  onExitKiosk: () => void;
}

type Tab = 'general' | 'stages' | 'economy' | 'stats' | 'system';

const Field = ({ label, children, hint }: { label: string; children: ReactNode; hint?: string }) => (
  <label className="block">
    <div className="text-[15px] font-bold text-white/60 mb-1">{label}</div>
    {children}
    {hint && <div className="text-[13px] text-white/40 mt-1">{hint}</div>}
  </label>
);

const inputCls = 'w-full rounded-lg bg-space-900 border border-white/15 focus:border-neon-orange outline-none px-3 py-2 text-[17px] text-white';
const btn = 'rounded-lg px-4 py-2 font-bold text-[16px] border transition-colors';

function Toggle({ value, onChange, labels }: { value: boolean; onChange: (v: boolean) => void; labels: [string, string] }) {
  return (
    <div className="flex rounded-lg overflow-hidden border border-white/15">
      {[true, false].map((v) => (
        <button key={String(v)} onClick={() => onChange(v)} className={`flex-1 px-3 py-2 text-[15px] font-bold ${value === v ? 'bg-neon-orange/30 text-white' : 'text-white/50 hover:bg-white/5'}`}>
          {v ? labels[0] : labels[1]}
        </button>
      ))}
    </div>
  );
}

function resizeImage(file: File, max = 192): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const s = Math.min(1, max / Math.max(img.width, img.height));
        const cv = document.createElement('canvas');
        cv.width = Math.round(img.width * s);
        cv.height = Math.round(img.height * s);
        cv.getContext('2d')!.drawImage(img, 0, 0, cv.width, cv.height);
        resolve(cv.toDataURL('image/png'));
      };
      img.onerror = reject;
      img.src = reader.result as string;
    };
    reader.onerror = reject;
    reader.readAsDataURL(file);
  });
}

export function AdminPanel({ settings, logs, credits, onChange, onLogsCleared, onResetAll, onGrantCredit, onClose, onExitKiosk }: Props) {
  const [tab, setTab] = useState<Tab>('stages');
  const [calib, setCalib] = useState(false);

  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const setStage = (i: number, patch: Partial<StageConfig>) => {
    const stages = settings.stages.map((s, j) => (j === i ? { ...s, ...patch } : s));
    onChange({ ...settings, stages });
  };
  const num = (v: string, min = 0, max = 1e9) => Math.max(min, Math.min(max, Math.round(Number(v) || 0)));

  const stats = useMemo(() => {
    const failAt = Array(8).fill(0) as number[];
    const prizes = Array(8).fill(0) as number[];
    let summit = 0;
    let cashed = 0;
    let none = 0;
    let backups = 0;
    let turbos = 0;
    let stamps = 0;
    for (const l of logs) {
      if (l.failedAt) failAt[l.failedAt - 1]++;
      if (l.prizeStage) prizes[l.prizeStage - 1]++;
      else if (l.backup) backups++;
      else none++;
      if (l.turbo) turbos++;
      if (l.summit) summit++;
      if (l.cashedOut) cashed++;
      stamps += l.stamps || 0;
    }
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    const todayCount = logs.filter((l) => l.ts >= today.getTime()).length;
    return { failAt, prizes, summit, cashed, none, stamps, todayCount, backups, turbos };
  }, [logs]);
  const maxFail = Math.max(1, ...stats.failAt);

  return (
    <div className="absolute inset-0 z-40 flex items-center justify-center bg-black/85 backdrop-blur-sm">
      <div className="w-[1800px] h-[1000px] rounded-3xl border border-neon-blue/40 bg-space-800 flex flex-col overflow-hidden shadow-[0_0_80px_rgba(0,240,255,.15)]">
        {/* başlık */}
        <div className="flex items-center gap-4 px-8 py-4 border-b border-white/10 bg-space-900/60">
          <div className="text-[28px] font-bold italic text-neon-blue">⚙ YÖNETİCİ PANELİ</div>
          <div className="flex gap-2 ml-6">
            {(
              [
                ['stages', 'Duraklar & Stok'],
                ['economy', 'Ekonomi & Denge'],
                ['general', 'Genel & Kurallar'],
                ['stats', 'İstatistik & Log'],
                ['system', 'Sistem'],
              ] as [Tab, string][]
            ).map(([k, l]) => (
              <button key={k} onClick={() => setTab(k)} className={`${btn} ${tab === k ? 'bg-neon-blue/25 border-neon-blue text-white' : 'border-white/10 text-white/60 hover:bg-white/5'}`}>
                {l}
              </button>
            ))}
          </div>
          <div className="ml-auto flex items-center gap-3">
            {settings.requireApproval && (
              <>
                <span className="text-white/60 text-[16px]">Onaylı hak: <b className="text-neon-green">{credits}</b></span>
                <button onClick={() => onGrantCredit(1)} className={`${btn} border-neon-green text-neon-green hover:bg-neon-green/15`}>
                  +1 Hak Ver
                </button>
              </>
            )}
            <span className="text-white/40 text-[14px]">Değişiklikler anında kaydedilir</span>
            <button onClick={onClose} className={`${btn} border-neon-orange bg-neon-orange/20 text-white hover:bg-neon-orange/40`}>
              Kapat (Esc)
            </button>
          </div>
        </div>

        <StorageWarning />
        <LiveSummary settings={settings} logs={logs} />
        <div className="flex-1 overflow-auto scrollbar-thin p-8">
          {tab === 'stages' && (
            <div>
              <div className="grid grid-cols-[50px_90px_1fr_100px_120px_120px_110px_100px_100px_140px] gap-3 px-2 pb-2 text-[13px] font-bold text-white/50 border-b border-white/10">
                <div>#</div>
                <div>İkon</div>
                <div>Ödül Adı</div>
                <div>Stok</div>
                <div>Hız (ms)</div>
                <div>Tolerans (±ms)</div>
                <div>Kazanma %</div>
                <div>Max/Gün</div>
                <div>Max/Saat</div>
                <div>Durum</div>
              </div>
              {settings.stages.map((st, i) => {
                const avail = isPrizeAvailable(settings, logs, i + 1);
                const wonToday = winsSince(logs, i + 1, startOfToday());
                const wonHour = winsSince(logs, i + 1, ledgerNow() - 3600_000);
                return (
                  <div key={i} className={`grid grid-cols-[50px_90px_1fr_100px_120px_120px_110px_100px_100px_140px] gap-3 items-center px-2 py-3 border-b border-white/5 ${i === 7 ? 'bg-neon-gold/5' : ''}`}>
                    <div className={`text-[26px] font-bold italic ${i === 7 ? 'text-neon-gold' : 'text-neon-blue'}`}>{i + 1}</div>
                    <div className="flex items-center gap-1">
                      <div className="relative group">
                        <PrizeIcon stage={st} index={i} size={40} />
                      </div>
                      <div className="flex flex-col gap-1">
                        <input value={st.icon} onChange={(e) => setStage(i, { icon: e.target.value })} className="w-[44px] rounded bg-space-900 border border-white/15 text-center text-[16px]" title="Emoji ikon" />
                        <label className="cursor-pointer text-[11px] text-neon-blue text-center hover:underline" title="Görsel yükle">
                          {st.image ? 'değiştir' : 'görsel'}
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={async (e) => {
                              const f = e.target.files?.[0];
                              if (f) setStage(i, { image: await resizeImage(f) });
                              e.target.value = '';
                            }}
                          />
                        </label>
                        {st.image && (
                          <button onClick={() => setStage(i, { image: undefined })} className="text-[11px] text-neon-red hover:underline">
                            sil
                          </button>
                        )}
                      </div>
                    </div>
                    <input value={st.prize} onChange={(e) => setStage(i, { prize: e.target.value })} className={inputCls} />
                    <div className="flex items-center gap-1">
                      <input type="number" value={st.stock} onChange={(e) => setStage(i, { stock: num(e.target.value) })} className={inputCls} />
                    </div>
                    <input type="number" step={50} value={st.speedMs} onChange={(e) => setStage(i, { speedMs: num(e.target.value, 300, 10000) })} className={inputCls} />
                    <input type="number" value={st.toleranceMs} onChange={(e) => setStage(i, { toleranceMs: num(e.target.value, 1, 2000) })} className={inputCls} />
                    <input type="number" value={st.winChance} onChange={(e) => setStage(i, { winChance: num(e.target.value, 0, 100) })} className={inputCls} />
                    <div>
                      <input type="number" value={st.maxPerDay} onChange={(e) => setStage(i, { maxPerDay: num(e.target.value) })} className={inputCls} />
                      <div className="text-[11px] text-white/40 mt-0.5">bugün: {wonToday}</div>
                    </div>
                    <div>
                      <input type="number" value={st.maxPerHour} onChange={(e) => setStage(i, { maxPerHour: num(e.target.value) })} className={inputCls} />
                      <div className="text-[11px] text-white/40 mt-0.5">son 1 sa: {wonHour}</div>
                    </div>
                    <div className="text-[14px] font-bold">
                      {st.stock <= 0 ? <span className="text-neon-red">TÜKENDİ</span> : avail ? <span className="text-neon-green">AKTİF</span> : <span className="text-neon-orange">LİMİT DOLU</span>}
                      <div className="flex gap-1 mt-1">
                        <button onClick={() => setStage(i, { stock: st.stock + 1 })} className="rounded bg-white/10 px-2 text-[13px] hover:bg-white/20">+1</button>
                        <button onClick={() => setStage(i, { stock: Math.max(0, st.stock - 1) })} className="rounded bg-white/10 px-2 text-[13px] hover:bg-white/20">−1</button>
                      </div>
                    </div>
                  </div>
                );
              })}
              <div className="mt-6 grid grid-cols-2 gap-6 text-[14px] text-white/55 leading-relaxed">
                <div>
                  <b className="text-white/80">Hız:</b> Roketin durak çizgisine ulaşma süresi. Düşük değer = daha hızlı roket.
                  <br />
                  <b className="text-white/80">Tolerans:</b> Hedef çizgisinden ± kaç ms sapmanın başarılı sayılacağı. Ekrandaki hedef bölgesi bu değere göre çizilir.
                  <br />
                  <b className="text-white/80">Kazanma %:</b> 100 = saf beceri. Daha düşük değerlerde, zar tutmadığında gerçek hedef penceresi görünen bölgenin içinde mikro düzeyde daraltılır/kaydırılır (micro-slip).
                </div>
                <div>
                  <b className="text-white/80">Max/Gün – Max/Saat:</b> 0 = limitsiz. Limit dolunca veya stok bitince, durak "Stok Bitince" ayarına göre ya geçilemez hale gelir (micro-slip) ya da bir alt ödüle düşer.
                  <br />
                  <b className="text-white/80">Görsel:</b> Yüklenen görsel otomatik küçültülür ve cihazda saklanır (çevrimdışı çalışır).
                </div>
              </div>
            </div>
          )}

          {tab === 'general' && (
            <div className="grid grid-cols-2 gap-10 max-w-[1500px]">
              <div className="space-y-5">
                <div className="text-[22px] font-bold text-neon-orange">Alan & Etkinlik Markalama</div>
                <Field label="Ana Başlık">
                  <input value={settings.title} onChange={(e) => set('title', e.target.value)} className={inputCls} />
                </Field>
                <Field label="Alt Başlık">
                  <input value={settings.subtitle} onChange={(e) => set('subtitle', e.target.value)} className={inputCls} />
                </Field>
                <Field label="Sol Alt Hap Rozet">
                  <input value={settings.domain} onChange={(e) => set('domain', e.target.value)} className={inputCls} />
                </Field>
                <Field label="Sağ Alt Yazı">
                  <input value={settings.tagline} onChange={(e) => set('tagline', e.target.value)} className={inputCls} />
                </Field>
                <div className="text-[22px] font-bold text-neon-orange pt-4">Oyun Akışı</div>
                <Field label="Oyuncu adı / stamp ekranı" hint="Açıkken SPACE sonrası rumuz ve harcanan stamp sorulur (ENTER ile geçilir).">
                  <Toggle value={settings.askPlayerInfo} onChange={(v) => set('askPlayerInfo', v)} labels={['Göster', 'Atla']} />
                </Field>
                <Field label="Şampiyon kutlama ekranı" hint="Büyük ödül kazanılınca otomatik kapanmayan fotoğraf ekranı açılır; yalnızca görevli (yönetici PIN'i veya 3 sn basılı tutma) yeni oyuncuya geçirir.">
                  <div className="flex rounded-lg overflow-hidden border border-white/15">
                    {([
                      [7, 'Durak 7 ve 8'],
                      [8, 'Sadece Durak 8'],
                      [0, 'Kapalı'],
                    ] as const).map(([v, l]) => (
                      <button key={v} onClick={() => set('championFrom', v)} className={`flex-1 px-3 py-2 text-[15px] font-bold ${settings.championFrom === v ? 'bg-neon-orange/30 text-white' : 'text-white/50 hover:bg-white/5'}`}>
                        {l}
                      </button>
                    ))}
                  </div>
                </Field>
                <Field label="Stant görevlisi onayı" hint="Açıkken oyun ancak görevli hak verdiğinde başlar: Ctrl+Shift+Enter veya paneldeki '+1 Hak Ver'.">
                  <Toggle value={settings.requireApproval} onChange={(v) => set('requireApproval', v)} labels={['Gerekli', 'Gerekmez']} />
                </Field>
                <Field label={`Geç basma toleransı: ${settings.graceMs} ms`} hint="Refleks gecikmesi için hedef çizgisini az geçen basışları da sayar. Durak toleransının %25'ini asla aşmaz; stok/limit engeli ve kazanma oranı müdahalesinde uygulanmaz. 0 = kapalı.">
                  <input type="range" min={0} max={30} step={1} value={settings.graceMs} onChange={(e) => set('graceMs', Number(e.target.value))} className="w-full accent-[#ff7a1a]" />
                </Field>
                <Field
                  label={`Ekran gecikmesi telafisi: ${settings.inputOffsetMs} ms`}
                  hint="TV / monitör görüntüyü geç gösterirse oyuncu geç basar; bu değer her basıştan düşülür. Kurulum günü kalibrasyon testiyle ölçün (önce TV'de Oyun Modu'nu açın). 0 = kapalı."
                >
                  <div className="flex items-center gap-3">
                    <input type="range" min={0} max={MAX_INPUT_OFFSET} step={1} value={settings.inputOffsetMs} onChange={(e) => set('inputOffsetMs', Number(e.target.value))} className="flex-1 accent-[#ff7a1a]" />
                    <button onClick={() => setCalib(true)} className={`${btn} shrink-0 border-neon-green text-neon-green hover:bg-neon-green/15`}>
                      Gecikme Kalibrasyonu
                    </button>
                  </div>
                </Field>
                <GraphicsModeField value={settings.graphicsMode} onChange={(v) => set('graphicsMode', v)} />
                <Field label="Sonuç ekranı süresi (sn)">
                  <input type="number" value={settings.resultTimeoutSec} onChange={(e) => set('resultTimeoutSec', num(e.target.value, 4, 120))} className={inputCls} />
                </Field>
                <div className="text-[22px] font-bold text-neon-orange pt-4">Ses</div>
                <Field label={`Ana ses seviyesi: %${Math.round(settings.volume * 100)}`} hint="Tüm sesler kompresör + limiter üzerinden çıkar (hoparlörde patlama olmaz). M tuşu: anında sustur / aç.">
                  <input type="range" min={0} max={1} step={0.01} value={settings.volume} onChange={(e) => set('volume', Number(e.target.value))} className="w-full accent-[#ff7a1a]" />
                </Field>
                <Field label="Bekleme modu dikkat çekici ses" hint="Kimse oynamıyorken 4 sn'de bir hafif uzay uğultusu + sonar ping.">
                  <Toggle value={settings.attractSound} onChange={(v) => set('attractSound', v)} labels={['Açık', 'Kapalı']} />
                </Field>
                <Field label="Ses testi">
                  <div className="flex flex-wrap gap-2">
                    <button onClick={() => { audio.unlock(); audio.hit(true, 0); }} className={`${btn} border-neon-green text-neon-green hover:bg-neon-green/15`}>Vuruş sesi</button>
                    <button onClick={() => { audio.unlock(); [0, 1, 2, 3, 4, 5, 6].forEach((k) => setTimeout(() => audio.hit(false, k), k * 380)); }} className={`${btn} border-neon-blue text-neon-blue hover:bg-neon-blue/15`}>Durak skalası (1→7)</button>
                    <button onClick={() => { audio.unlock(); audio.fanfare(true); }} className={`${btn} border-neon-gold text-neon-gold hover:bg-neon-gold/15`}>PS5 zirve fanfarı</button>
                    <button onClick={() => { audio.unlock(); audio.fail(); }} className={`${btn} border-neon-red text-neon-red hover:bg-neon-red/15`}>Yanma + paraşüt</button>
                  </div>
                </Field>
              </div>
              <div className="space-y-5">
                <div className="text-[22px] font-bold text-neon-orange">Oyun Kuralı</div>
                <div className="grid grid-cols-2 gap-3">
                  {(
                    [
                      ['safe', 'MOD A · Güvenli Tırmanış', 'Oyuncu yandığı anda en son geçtiği durağın ödülünü kazanır.'],
                      ['risk', 'MOD B · Ya Hep Ya Hiç', 'Her duraktan sonra SPACE = devam, beklerse ödülü alır. Yanarsa sadece teselli.'],
                    ] as const
                  ).map(([k, t, d]) => (
                    <button key={k} onClick={() => set('ruleMode', k)} className={`text-left rounded-xl border-2 p-4 ${settings.ruleMode === k ? 'border-neon-orange bg-neon-orange/15' : 'border-white/10 hover:bg-white/5'}`}>
                      <div className="font-bold text-[18px]">{t}</div>
                      <div className="text-[14px] text-white/60 mt-1">{d}</div>
                    </button>
                  ))}
                </div>
                {settings.ruleMode === 'safe' ? (
                  <Field label="Mod A: Hiç durak geçemeyen oyuncu">
                    <Toggle value={settings.safeConsolationOnZero} onChange={(v) => set('safeConsolationOnZero', v)} labels={['Teselli (Durak 1)', 'Ödül yok']} />
                  </Field>
                ) : (
                  <>
                    <Field label="Mod B: Yanan oyuncu">
                      <Toggle value={settings.riskConsolation} onChange={(v) => set('riskConsolation', v)} labels={['Teselli (Durak 1)', 'Ödül yok']} />
                    </Field>
                    <Field label="Mod B: Karar süresi (ms)" hint="Bu süre içinde SPACE'e basılmazsa oyuncu ödülü alır.">
                      <input type="number" step={500} value={settings.decisionMs} onChange={(e) => set('decisionMs', num(e.target.value, 1500, 15000))} className={inputCls} />
                    </Field>
                  </>
                )}
                <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[14px] text-white/60">Stok bitince davranışı, yedek ödül, büyük ödül kilidi ve Turbo Boost → <b className="text-white">Ekonomi & Denge</b> sekmesinde.</div>
                <div className="text-[22px] font-bold text-neon-orange pt-4">Güvenlik</div>
                <Field label="Yönetici PIN">
                  <div className="rounded-xl border border-white/10 bg-white/5 p-3 text-[15px] text-white/70">PIN sabittir ve değiştirilemez: panel, yedekten geri yükleme ve fabrika ayarına dönüş PIN'i etkilemez.</div>
                </Field>
              </div>
            </div>
          )}

          {tab === 'economy' && <EconomyTab settings={settings} logs={logs} onChange={onChange} />}

          {tab === 'stats' && (
            <div className="space-y-8">
              <div className="grid grid-cols-8 gap-3">
                {[
                  ['Toplam Oyun', logs.length, 'text-white'],
                  ['Bugün', stats.todayCount, 'text-neon-blue'],
                  ['Zirve (PS5)', stats.summit, 'text-neon-gold'],
                  ['Ödülü Aldı (Mod B)', stats.cashed, 'text-neon-green'],
                  ['Ödülsüz', stats.none, 'text-neon-red'],
                  ['Yedek Ödül', stats.backups, 'text-neon-blue'],
                  ['Turbo Uçuş', stats.turbos, 'text-neon-orange'],
                  ['Harcanan Stamp', stats.stamps, 'text-neon-orange'],
                ].map(([l, v, c]) => (
                  <div key={l as string} className="rounded-xl border border-white/10 bg-white/5 p-4">
                    <div className="text-[14px] text-white/50 font-bold">{l}</div>
                    <div className={`text-[44px] font-bold italic ${c}`}>{v}</div>
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-2 gap-8">
                <div className="rounded-xl border border-white/10 bg-white/5 p-5">
                  <div className="font-bold text-[18px] mb-4">Durak Bazında Yanma</div>
                  {stats.failAt.map((n, i) => (
                    <div key={i} className="flex items-center gap-3 mb-2">
                      <div className="w-[70px] text-[15px] text-white/60">Durak {i + 1}</div>
                      <div className="flex-1 h-6 rounded bg-white/5 overflow-hidden">
                        <div className="h-full bg-neon-red/70" style={{ width: `${(n / maxFail) * 100}%` }} />
                      </div>
                      <div className="w-[50px] text-right font-bold">{n}</div>
                    </div>
                  ))}
                </div>
                <div className="rounded-xl border border-white/10 bg-white/5 p-5">
                  <div className="font-bold text-[18px] mb-4">Dağıtılan Ödüller</div>
                  {settings.stages.map((st, i) => (
                    <div key={i} className="flex items-center gap-3 mb-2 text-[15px]">
                      <PrizeIcon stage={st} index={i} size={26} />
                      <div className="flex-1 truncate">{st.prize}</div>
                      <div className="w-[60px] text-right font-bold text-neon-green">{stats.prizes[i]}</div>
                      <div className="w-[90px] text-right text-white/50">stok {st.stock}</div>
                    </div>
                  ))}
                </div>
              </div>
              <HourlyChart settings={settings} logs={logs} />
              <LeaderboardAdmin />
              <div className="rounded-xl border border-white/10 bg-white/5 p-5">
                <div className="flex items-center gap-3 mb-4">
                  <div className="font-bold text-[18px]">Son Oyunlar</div>
                  <div className="ml-auto flex gap-2">
                    <button onClick={() => exportCSV(logs)} className={`${btn} border-neon-blue text-neon-blue hover:bg-neon-blue/15`}>CSV İndir</button>
                    <button onClick={() => exportJSON(logs, settings)} className={`${btn} border-neon-blue text-neon-blue hover:bg-neon-blue/15`}>JSON İndir</button>
                    <button
                      onClick={() => {
                        if (confirm('Tüm oyun geçmişi silinecek. Bu işlem geri alınamaz. Günlük/saatlik ödül limitleri ve büyük ödül zaman kilidi de sıfırlanır (bu sayaçlar loglardan hesaplanır). Önce CSV/JSON indirmeniz önerilir. Devam edilsin mi?')) {
                          clearLogs();
                          onLogsCleared();
                        }
                      }}
                      className={`${btn} border-neon-red text-neon-red hover:bg-neon-red/15`}
                    >
                      Logları Sıfırla
                    </button>
                  </div>
                </div>
                <table className="w-full text-[14px]">
                  <thead className="text-white/50 text-left">
                    <tr>
                      <th className="py-1">Zaman</th>
                      <th>Kod</th>
                      <th>Oyuncu</th>
                      <th>Stamp</th>
                      <th>Geçilen</th>
                      <th>Yandığı</th>
                      <th>Ödül</th>
                      <th>Mod</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs
                      .slice(-60)
                      .reverse()
                      .map((l) => (
                        <tr key={l.id} className="border-t border-white/5">
                          <td className="py-1">{new Date(l.ts).toLocaleString('tr-TR')}</td>
                          <td className="font-mono">{l.id.toUpperCase()}</td>
                          <td>{l.player || '—'}</td>
                          <td>{l.stamps}</td>
                          <td>{l.passed}</td>
                          <td>{l.summit ? <span className="text-neon-gold">ZİRVE</span> : l.cashedOut ? <span className="text-neon-green">aldı</span> : (l.failedAt ?? '—')}</td>
                          <td className={l.prizeName ? 'text-neon-green' : 'text-white/40'}>{l.prizeName ?? 'yok'}</td>
                          <td>{l.mode === 'safe' ? 'A' : 'B'}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          {tab === 'system' && (
            <div className="max-w-[900px] space-y-6 text-[17px]">
              <UpdateCard settings={settings} onChange={onChange} />
              <BackupCard />
              <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
                <div className="font-bold text-[20px]">Kiosk</div>
                <button
                  onClick={() => {
                    if (document.fullscreenElement) void document.exitFullscreen();
                    else void document.documentElement.requestFullscreen();
                  }}
                  className={`${btn} border-neon-blue text-neon-blue hover:bg-neon-blue/15`}
                >
                  Tam Ekranı Aç / Kapat
                </button>
                <button onClick={onExitKiosk} className={`${btn} ml-3 border-neon-red text-neon-red hover:bg-neon-red/15`}>
                  Uygulamadan Çık (Masaüstüne Dön)
                </button>
                <div className="text-white/50 text-[15px]">
                  Masaüstü uygulaması: <b className="text-white">IndieCore-Launchpad-Setup.exe</b> ile kurulur, masaüstü ikonundan tam ekran açılır. Alternatif: <code className="text-neon-gold">START_KIOSK_WINDOWS.bat</code> (Chrome kiosk).
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-5 space-y-3">
                <div className="font-bold text-[20px]">Varsayılanlar</div>
                <button
                  onClick={() => {
                    if (confirm('Sadece 8 durağın ödül/hız/tolerans/stok ayarları varsayılana dönecek. Devam?')) onChange({ ...settings, stages: JSON.parse(JSON.stringify(DEFAULT_STAGES)) });
                  }}
                  className={`${btn} border-neon-orange text-neon-orange hover:bg-neon-orange/15`}
                >
                  Durak Ayarlarını Varsayılana Döndür
                </button>
                <div>
                  <button
                    onClick={() => {
                      if (confirm('TÜM ayarlar (başlık, kurallar, duraklar, stoklar) fabrika ayarlarına dönecek. Loglar korunur, yönetici PIN\'i değişmez. Devam?')) onResetAll();
                    }}
                    className={`${btn} border-neon-red text-neon-red hover:bg-neon-red/15`}
                  >
                    Tüm Ayarları Fabrika Ayarına Döndür
                  </button>
                </div>
              </div>
              <div className="rounded-xl border border-white/10 bg-white/5 p-5 text-white/60 text-[15px] leading-relaxed">
                <b className="text-white">Kısayollar:</b>
                <br />Ctrl + Shift + A → Yönetici paneli (veya sağ üst köşeye 2 sn içinde 5 tık)
                <br />Ctrl + Shift + Q → Uygulamadan çıkış (PIN + onay)
                <br />Ctrl + Shift + Enter → Görevli onayı ile +1 oyun hakkı
                <br />Esc → Paneli kapat
                <br />
                <br />
                Tüm veriler bu bilgisayarın tarayıcısında (LocalStorage) saklanır; internet gerekmez.
              </div>
            </div>
          )}
        </div>
      </div>
      {calib && <LatencyCalibration current={settings.inputOffsetMs} onSave={(v) => set('inputOffsetMs', v)} onClose={() => setCalib(false)} />}
    </div>
  );
}

/** Grafik Modu: Sinematik (Ultra) / Standart (60 FPS) + FPS koruması durumu ve canlı kare hızı */
function GraphicsModeField({ value, onChange }: { value: Settings['graphicsMode']; onChange: (v: Settings['graphicsMode']) => void }) {
  const cinematicNow = useCinematic();
  const [fps, setFps] = useState(0);
  useEffect(() => {
    const iv = setInterval(() => setFps(Math.round(quality.fps)), 500);
    return () => clearInterval(iv);
  }, []);
  const tripped = value === 'cinematic' && !cinematicNow;
  return (
    <Field
      label="Grafik Modu"
      hint="Sinematik: alan derinliği, dinamik yansımalar, tam kalite bloom. Standart: ağır efektler kapalı, her bilgisayarda akıcı 60 FPS. Sinematik'te kare hızı 2 sn boyunca düşerse FPS koruması bu oturum için otomatik Standart'a geçer."
    >
      <div className="flex rounded-lg overflow-hidden border border-white/15">
        {(
          [
            ['cinematic', 'Sinematik (Ultra)'],
            ['standard', 'Standart (60 FPS)'],
          ] as const
        ).map(([k, l]) => (
          <button key={k} onClick={() => onChange(k)} className={`flex-1 px-3 py-2 text-[15px] font-bold ${value === k ? 'bg-neon-orange/30 text-white' : 'text-white/50 hover:bg-white/5'}`}>
            {l}
          </button>
        ))}
      </div>
      <div className="mt-1.5 flex items-center gap-3 text-[13px]">
        <span className="text-white/50">
          Şu an: <b className={cinematicNow ? 'text-neon-green' : 'text-white'}>{cinematicNow ? 'Sinematik' : 'Standart'}</b> · {fps > 0 ? `${fps} FPS` : 'ölçülüyor…'}
        </span>
        {tripped && (
          <>
            <span className="font-bold text-neon-orange">FPS koruması devrede (otomatik Standart)</span>
            <button onClick={() => resetGuard()} className="rounded border border-neon-orange/60 px-2 py-0.5 font-bold text-neon-orange hover:bg-neon-orange/15">
              Sinematiği yeniden dene
            </button>
          </>
        )}
      </div>
    </Field>
  );
}

/**
 * Canlı İstatistik: panelin en üstünde, her sekmede görünen 4 özet kart (tüm etkinlik + bugün)
 * ve tek tıkla gün sonu raporu. Değerler oyun kayıtlarından hesaplanır; yeni oyun bitince kendiliğinden güncellenir.
 */
function LiveSummary({ settings, logs }: { settings: Settings; logs: PlayLog[] }) {
  const { all, today } = useMemo(() => {
    const day = dayOf(Date.now());
    return { all: summarize(logs, settings), today: summarize(logs.filter((l) => dayOf(l.ts) === day), settings) };
  }, [logs, settings]);
  const min = championMin(settings);
  const avg = (n: number) => n.toLocaleString('tr-TR', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const cards: [string, string, string, string][] = [
    ['Toplam Oyun', all.plays.toLocaleString('tr-TR'), `bugün ${today.plays.toLocaleString('tr-TR')}`, 'text-white'],
    ['Kazanılan Toplam Ödül', all.prizes.toLocaleString('tr-TR'), `bugün ${today.prizes} · oran %${all.plays ? Math.round((all.prizes / all.plays) * 100) : 0}`, 'text-neon-green'],
    [`Büyük Ödül (Şampiyon · Durak ${min}${min < 8 ? '–8' : ''})`, all.champions.toLocaleString('tr-TR'), `bugün ${today.champions}`, 'text-neon-gold'],
    ['Ortalama Ulaşılan Durak', `${avg(all.avgStage)} / 8`, `bugün ${avg(today.avgStage)}`, 'text-neon-blue'],
  ];
  return (
    <div className="flex items-stretch gap-3 border-b border-white/10 bg-space-900/40 px-8 py-3">
      {cards.map(([label, value, sub, color]) => (
        <div key={label} className="flex-1 rounded-xl border border-white/10 bg-white/5 px-4 py-2">
          <div className="truncate text-[13px] font-bold text-white/50">{label}</div>
          <div className={`text-[34px] font-bold italic leading-tight ${color}`}>{value}</div>
          <div className="text-[13px] text-white/40">{sub}</div>
        </div>
      ))}
      <button
        onClick={() => downloadReport(logs, settings)}
        className={`${btn} w-[230px] shrink-0 border-neon-green bg-neon-green/15 text-neon-green hover:bg-neon-green/25 leading-tight`}
        title="Özet + saatlik dağılım + kalan stok + tüm oyun geçmişi (Excel için ; ayraçlı)"
      >
        ⬇ Etkinlik Raporunu İndir (CSV)
      </button>
    </div>
  );
}

/** Saatlik Yoğunluk: seçilen günün saat saat oyun / ödül sayıları */
function HourlyChart({ settings, logs }: { settings: Settings; logs: PlayLog[] }) {
  const days = useMemo(() => daysWithPlays(logs), [logs]);
  const [day, setDay] = useState<string | null>(null);
  const shown = day && days.includes(day) ? day : (days[0] ?? dayOf(Date.now()));
  const buckets = useMemo(() => hourly(logs, settings).filter((b) => b.day === shown), [logs, settings, shown]);
  // görünen saat aralığı: verinin olduğu ilk–son saat (en az 10:00–20:00 penceresi)
  const lo = Math.min(10, ...buckets.map((b) => b.hour));
  const hi = Math.max(19, ...buckets.map((b) => b.hour));
  const hours = Array.from({ length: hi - lo + 1 }, (_, i) => lo + i);
  const max = Math.max(1, ...buckets.map((b) => b.plays));
  const peak = buckets.reduce<(typeof buckets)[number] | null>((m, b) => (!m || b.plays > m.plays ? b : m), null);
  return (
    <div className="rounded-xl border border-white/10 bg-white/5 p-5">
      <div className="mb-4 flex items-center gap-3">
        <div className="font-bold text-[18px]">Saatlik Yoğunluk</div>
        {peak && (
          <div className="text-[14px] text-white/50">
            En yoğun: <b className="text-white">{hourRange(peak.hour)}</b> · {peak.plays} oyun
          </div>
        )}
        <select value={shown} onChange={(e) => setDay(e.target.value)} className="ml-auto rounded-lg border border-white/15 bg-space-900 px-3 py-1.5 text-[15px] text-white">
          {(days.length ? days : [shown]).map((d) => (
            <option key={d} value={d}>
              {new Date(`${d}T12:00:00`).toLocaleDateString('tr-TR', { day: '2-digit', month: 'long', weekday: 'short' })}
            </option>
          ))}
        </select>
        <div className="flex items-center gap-3 text-[13px] text-white/50">
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-neon-blue/70" /> oyun</span>
          <span className="inline-flex items-center gap-1"><span className="h-3 w-3 rounded-sm bg-neon-green" /> ödül</span>
        </div>
      </div>
      <div className="flex h-[170px] items-end gap-2">
        {hours.map((h) => {
          const b = buckets.find((x) => x.hour === h);
          const plays = b?.plays ?? 0;
          const prizes = b?.prizes ?? 0;
          return (
            <div key={h} className="flex h-full flex-1 flex-col items-center justify-end" title={`${hourRange(h)} · ${plays} oyun · ${prizes} ödül`}>
              <div className="mb-1 text-[13px] font-bold text-white/70">{plays || ''}</div>
              <div className="relative w-full overflow-hidden rounded-t bg-neon-blue/70" style={{ height: `${(plays / max) * 120}px` }}>
                <div className="absolute bottom-0 left-0 right-0 bg-neon-green" style={{ height: plays ? `${(prizes / plays) * 100}%` : 0 }} />
              </div>
              <div className="mt-1 text-[12px] text-white/45">{String(h).padStart(2, '0')}</div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Günün Pilotları: bugünkü ilk 5 + "Yeni Gün" sıfırlama (oyun logları, stok ve ödüller etkilenmez) */
function LeaderboardAdmin() {
  const [rows, setRows] = useState<LeaderEntry[]>(todayTop);
  useEffect(() => subscribeLeaderboard(() => setRows(todayTop())), []);
  return (
    <div className="rounded-xl border border-neon-gold/40 bg-neon-gold/5 p-5">
      <div className="mb-3 flex items-center gap-3">
        <div className="font-bold text-[18px]">🏆 Günün Pilotları (Liderlik Tablosu)</div>
        <div className="text-[14px] text-white/45">Gece yarısı kendiliğinden yeni güne geçer. Ödül, stok ve oyun loglarını etkilemez.</div>
        <button
          onClick={() => {
            if (confirm('Günün Pilotları tablosu boşaltılacak (yeni gün). Oyun logları, stoklar ve ödüller DEĞİŞMEZ. Devam edilsin mi?')) resetLeaderboard();
          }}
          className={`${btn} ml-auto border-neon-gold text-neon-gold hover:bg-neon-gold/15`}
        >
          Liderlik Tablosunu Sıfırla (Yeni Gün)
        </button>
      </div>
      {rows.length === 0 ? (
        <div className="text-[15px] text-white/50">Bugün henüz kayıt yok.</div>
      ) : (
        <div className="grid grid-cols-5 gap-3">
          {rows.map((r, i) => (
            <div key={r.id} className="rounded-lg border border-white/10 bg-white/5 px-3 py-2">
              <div className="text-[13px] font-bold text-white/50">
                {i + 1}. · {new Date(r.ts).toLocaleTimeString('tr-TR', { hour: '2-digit', minute: '2-digit' })} · {r.passed}/8
              </div>
              <div className="text-[22px] font-bold tracking-wider">{r.name}</div>
              <div className="text-[18px] font-bold text-neon-gold">{r.score.toLocaleString('tr-TR')}</div>
              <div className="font-mono text-[12px] text-white/40">{r.id.toUpperCase()}</div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Depolama sorunu varsa panelin en üstünde kırmızı uyarı; kalıcı kayıt arızasında Tekrar Dene / Uyarıyı Kapat */
function StorageWarning() {
  const err = useSyncExternalStore(subscribeStorage, getStorageError);
  const fault = useSyncExternalStore(subscribeStorage, getStorageFault);
  const clock = useSyncExternalStore(ledgerClock.subscribe, ledgerClock.getWarning);
  const lost = useSyncExternalStore(subscribeStorage, getSettingsNotice);
  const [note, setNote] = useState('');
  if (!err && !fault && !clock && !lost) return null;
  const pending = !!fault && hasPendingWrite();
  return (
    <div className="bg-neon-red px-8 py-2 text-[16px] font-bold text-white">
      {fault && (
        <div className="flex flex-wrap items-center gap-3">
          <span>⚠ {fault}</span>
          {pending ? (
            <button
              onClick={() => setNote(recoverPendingWrite() ? 'Kayıt tamamlandı, oyun yeniden açıldı.' : 'Hâlâ yazılamıyor: önce yedek alıp logları temizleyin.')}
              className="rounded-lg border-2 border-white px-3 py-1 hover:bg-white/15"
            >
              Kaydı Tekrar Dene
            </button>
          ) : (
            <button
              onClick={() => {
                if (confirm('Yarım kalan oyun kaydı kurtarılamadı (o oyun logda yok). Uyarı kapatılıp oyun yeniden açılsın mı?')) acknowledgeStorageFault();
              }}
              className="rounded-lg border-2 border-white px-3 py-1 hover:bg-white/15"
            >
              Uyarıyı Kapat
            </button>
          )}
          {note && <span className="font-normal">{note}</span>}
        </div>
      )}
      {err && <div>⚠ {err}</div>}
      {clock && <div>🕒 {clock}</div>}
      {lost && (
        <div className="flex flex-wrap items-center gap-3">
          <span>⚠ {lost}</span>
          <button onClick={dismissSettingsNotice} className="rounded-lg border-2 border-white px-3 py-1 hover:bg-white/15">
            Kontrol Ettim
          </button>
        </div>
      )}
    </div>
  );
}

/** Tam yedek (ayarlar + PIN + stok + loglar + haklar) indir / geri yükle — yedek bilgisayara 5 sn'de geçiş */
function BackupCard() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const used = storageUsage();
  const pctUsed = Math.min(100, (used / 5_000_000) * 100);
  return (
    <div className="rounded-xl border border-neon-blue/40 bg-neon-blue/5 p-5 space-y-3">
      <div className="font-bold text-[20px]">Yedekleme & Geri Yükleme</div>
      <div className="text-white/60 text-[15px]">Yedek dosyası tüm ayarları (PIN dahil), 8 durağın stoklarını, yedek ödül havuzunu, oyun loglarını ve onaylı hak sayısını içerir. Başka bir bilgisayara geçerken: buradan indir → yeni bilgisayarda "Yedekten Geri Yükle".</div>
      <div className="flex flex-wrap gap-3">
        <button onClick={() => downloadFullBackup()} className={`${btn} border-neon-green bg-neon-green/15 text-neon-green hover:bg-neon-green/25`}>
          ⬇ Tüm Ayarları ve Logları Yedekle (JSON İndir)
        </button>
        <label className={`${btn} cursor-pointer border-neon-orange text-neon-orange hover:bg-neon-orange/15`}>
          ⬆ Yedekten Geri Yükle (JSON Yükle)
          <input
            type="file"
            accept="application/json,.json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              e.target.value = '';
              if (!f) return;
              try {
                const b = parseFullBackup(await f.text());
                const when = new Date(b.exportedAt).toLocaleString('tr-TR');
                if (!confirm(`Yedek: ${when} · ${b.logs.length} oyun kaydı.

Bu bilgisayardaki TÜM ayarlar, stoklar ve loglar bu yedekle DEĞİŞTİRİLECEK. Devam edilsin mi?`)) return;
                restoreFullBackup(b);
                setMsg({ ok: true, text: 'Yedek yüklendi, kiosk yeniden başlatılıyor…' });
                setTimeout(() => location.reload(), 900);
              } catch (err) {
                setMsg({ ok: false, text: (err as Error).message });
              }
            }}
          />
        </label>
      </div>
      {msg && <div className={`text-[15px] font-bold ${msg.ok ? 'text-neon-green' : 'text-neon-red'}`}>{msg.text}</div>}
      <div>
        <div className="mb-1 text-[14px] text-white/50">Tarayıcı depolama kullanımı: {(used / 1000).toFixed(0)} bin karakter (~%{pctUsed.toFixed(1)} / ~5 MB sınır)</div>
        <div className="h-2 w-full overflow-hidden rounded bg-white/10">
          <div className={`h-full ${pctUsed > 70 ? 'bg-neon-red' : 'bg-neon-blue'}`} style={{ width: `${Math.max(1, pctUsed)}%` }} />
        </div>
      </div>
    </div>
  );
}
