import { useMemo, useState } from 'react';
import { applyPreset, estimate, matchPreset, observed, PRESETS } from '../lib/economy';
import { cooldownLeftMs, isPrizeAvailable } from '../lib/store';
import type { OutOfStockMode, PlayLog, Settings, StampMode } from '../lib/types';
import { PrizeIcon } from './PrizeIcon';

interface Props {
  settings: Settings;
  logs: PlayLog[];
  onChange: (s: Settings) => void;
}

const btn = 'rounded-lg px-4 py-2 font-bold text-[16px] border transition-colors';
const inputCls = 'w-full rounded-lg bg-space-900 border border-white/15 focus:border-neon-orange outline-none px-3 py-2 text-[17px] text-white';
const pct = (x: number) => (x >= 0.995 ? '%99+' : x < 0.001 && x > 0 ? '<%0.1' : `%${(x * 100).toFixed(x < 0.1 ? 1 : 0)}`);

/** Admin → Ekonomi & Denge: hazır senaryolar, tahmini başarı, stok koruma, Turbo Boost */
export function EconomyTab({ settings, logs, onChange }: Props) {
  const [turboView, setTurboView] = useState(false);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => onChange({ ...settings, [k]: v });
  const active = matchPreset(settings);

  const blockedStages = useMemo(
    () =>
      settings.stages.map((_st, i) => {
        const locked = cooldownLeftMs(settings, logs, i + 1) > 0;
        // stok bitti veya günlük/saatlik limit doldu → "block" modunda gerçekten geçilemez (buildRuntime ile aynı kural)
        return locked || (!isPrizeAvailable(settings, logs, i + 1) && settings.outOfStock === 'block');
      }),
    [settings, logs],
  );
  const est = useMemo(() => estimate(settings, { turbo: turboView, blockedStages }), [settings, turboView, blockedStages]);
  const obs = useMemo(() => observed(logs, settings.stages.length), [logs, settings.stages.length]);

  return (
    <div className="space-y-8">
      {/* 1) hazır senaryolar */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <div className="text-[22px] font-bold text-neon-orange">Tek Tıkla Denge Senaryoları</div>
            <div className="text-[14px] text-white/50">Yalnızca hız, tolerans, kazanma oranı ve büyük ödül kilidini değiştirir. Ödül adları, stoklar ve günlük/saatlik limitler korunur.</div>
          </div>
          <div className="text-[14px] text-white/50">Aktif: <b className="text-white">{active ? PRESETS.find((p) => p.id === active)!.name : 'Özel ayar'}</b></div>
        </div>
        <div className="grid grid-cols-3 gap-4">
          {PRESETS.map((p) => {
            const on = active === p.id;
            const e = estimate(applyPreset(settings, p));
            return (
              <div key={p.id} className={`rounded-xl border-2 p-4 ${on ? 'border-neon-orange bg-neon-orange/15' : 'border-white/10 bg-white/5'}`}>
                <div className="text-[18px] font-bold">{p.name}</div>
                <div className="mt-1 min-h-[40px] text-[14px] text-white/60">{p.desc}</div>
                <div className="mt-2 grid grid-cols-3 gap-2 text-center text-[13px]">
                  <div className="rounded-lg bg-black/25 py-1">
                    <div className="text-white/50">Durak 2</div>
                    <div className="font-bold text-neon-green">{pct(e[1].reach)}</div>
                  </div>
                  <div className="rounded-lg bg-black/25 py-1">
                    <div className="text-white/50">Durak 5</div>
                    <div className="font-bold text-neon-blue">{pct(e[4].reach)}</div>
                  </div>
                  <div className="rounded-lg bg-black/25 py-1">
                    <div className="text-white/50">Zirve</div>
                    <div className="font-bold text-neon-gold">{pct(e[7].reach)}</div>
                  </div>
                </div>
                <div className="mt-2 text-[13px] text-white/45">Büyük ödül kilidi: {p.bigCooldownMin > 0 ? `${p.bigCooldownMin} dk` : 'kapalı'}</div>
                <button
                  disabled={on}
                  onClick={() => {
                    if (confirm(`"${p.name}" uygulansın mı? 8 durağın hız / tolerans / kazanma oranı değişecek; stok ve ödüller korunur.`)) onChange(applyPreset(settings, p));
                  }}
                  className={`${btn} mt-3 w-full ${on ? 'border-white/10 text-white/40' : 'border-neon-orange text-neon-orange hover:bg-neon-orange/15'}`}
                >
                  {on ? 'Uygulanıyor' : 'Uygula'}
                </button>
              </div>
            );
          })}
        </div>
      </section>

      {/* 2) tahmini başarı */}
      <section>
        <div className="mb-3 flex items-end justify-between">
          <div>
            <div className="text-[22px] font-bold text-neon-orange">Canlı Kazanma Olasılığı Tahmini</div>
            <div className="text-[14px] text-white/50">
              Model: oyuncunun zamanlama hatası roket hızıyla artar (σ = 26 + 30·1000/hız ms); kalabalık %30 acemi / %50 ortalama / %20 usta, durak başına %3 dikkat kaybı. Kazanma oranı, stok kilidi ve geç-basma toleransı hesaba katılır. "Gerçek" sütunu kayıtlardan ölçülür.
            </div>
          </div>
          <label className="flex shrink-0 items-center gap-2 text-[15px] text-white/70">
            <input type="checkbox" checked={turboView} onChange={(e) => setTurboView(e.target.checked)} className="h-5 w-5 accent-[#ffa502]" />
            Turbo Boost ile göster
          </label>
        </div>
        <table className="w-full text-[15px]">
          <thead className="text-left text-[13px] text-white/50">
            <tr className="border-b border-white/10">
              <th className="py-2">Durak</th>
              <th>Hız</th>
              <th>Tolerans</th>
              <th>Kazanma %</th>
              <th>Durum</th>
              <th>Bu durağı geçme</th>
              <th>Bu durağa kadar çıkma (tüm oyunlar)</th>
              <th>100 oyunda bu ödül</th>
              <th>Stok yeter (≈ oyun)</th>
              <th>Gerçek geçme</th>
            </tr>
          </thead>
          <tbody>
            {settings.stages.map((st, i) => {
              const e = est[i];
              const o = obs[i];
              const lock = cooldownLeftMs(settings, logs, i + 1);
              const closed = !isPrizeAvailable(settings, logs, i + 1);
              const why = st.stock <= 0 ? 'TÜKENDİ' : 'LİMİT DOLU';
              const status = lock > 0 ? `🔒 ${Math.ceil(lock / 60000)} dk` : closed ? (settings.outOfStock === 'block' ? `${why} · kapalı` : `${why} · yedek`) : 'Aktif';
              return (
                <tr key={i} className={`border-b border-white/5 ${i === 7 ? 'bg-neon-gold/5' : ''}`}>
                  <td className="py-2">
                    <div className="flex items-center gap-2">
                      <span className="w-6 font-bold italic">{i + 1}</span>
                      <PrizeIcon stage={st} index={i} size={28} />
                      <span className="max-w-[220px] truncate">{st.prize}</span>
                    </div>
                  </td>
                  <td>{st.speedMs} ms</td>
                  <td>±{Math.round(st.toleranceMs * (turboView && i < 2 ? 1 + settings.turboBonusPct / 100 : 1))} ms</td>
                  <td>%{st.winChance}</td>
                  <td className={lock > 0 || closed ? 'text-neon-red' : 'text-neon-green'}>{status}</td>
                  <td className="font-bold">{pct(e.pass)}</td>
                  <td>
                    <div className="flex items-center gap-2">
                      <div className="h-2.5 w-[140px] overflow-hidden rounded bg-white/10">
                        <div className="h-full bg-neon-blue" style={{ width: `${Math.max(1, e.reach * 100)}%` }} />
                      </div>
                      <b>{pct(e.reach)}</b>
                    </div>
                  </td>
                  <td>{(e.prizeShare * 100).toFixed(e.prizeShare < 0.1 ? 1 : 0)}</td>
                  <td className={e.playsToDeplete !== null && e.playsToDeplete < 150 ? 'text-neon-orange font-bold' : ''}>{e.playsToDeplete === null ? '—' : e.playsToDeplete.toLocaleString('tr-TR')}</td>
                  <td className="text-white/70">{o.rate === null ? '—' : `${pct(o.rate)} (${o.attempts})`}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        <div className="mt-2 text-[13px] text-white/40">"100 oyunda bu ödül" Mod A (Güvenli Tırmanış) kuralına göredir: oyuncu yandığı yerin bir altındaki son geçtiği durağın ödülünü alır. Tahmin bir rehberdir; gerçek değerler kalabalığa göre değişir — "Gerçek geçme" sütununu izleyin.</div>
      </section>

      <div className="grid grid-cols-2 gap-8">
        {/* 3) stok koruma */}
        <section className="space-y-4">
          <div className="text-[22px] font-bold text-neon-orange">Stok Koruma & Yedek Ödül</div>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['block', 'TÜKENDİ · Geçilemez', 'Durak "TÜKENDİ" olur; hedef penceresi kapanır, kazanılamaz.'],
                ['fallback', 'A · Alt Ödüle Düş', 'Durak geçilebilir; stokta olan en yakın alt durağın ödülü verilir.'],
                ['backup', 'B · Yedek / Sürpriz Ödül', 'Durak geçilebilir; aşağıdaki yedek havuzdan ödül verilir (havuz bitince alt ödül).'],
              ] as [OutOfStockMode, string, string][]
            ).map(([k, t, d]) => (
              <button key={k} onClick={() => set('outOfStock', k)} className={`rounded-xl border-2 p-3 text-left ${settings.outOfStock === k ? 'border-neon-orange bg-neon-orange/15' : 'border-white/10 hover:bg-white/5'}`}>
                <div className="text-[16px] font-bold">{t}</div>
                <div className="mt-1 text-[13px] text-white/60">{d}</div>
              </button>
            ))}
          </div>
          <div className="grid grid-cols-[90px_1fr_120px] items-end gap-3">
            <label>
              <div className="mb-1 text-[14px] font-bold text-white/60">İkon</div>
              <input value={settings.backupPrize.icon} onChange={(e) => set('backupPrize', { ...settings.backupPrize, icon: e.target.value })} className={`${inputCls} text-center`} />
            </label>
            <label>
              <div className="mb-1 text-[14px] font-bold text-white/60">Yedek ödül adı</div>
              <input value={settings.backupPrize.name} onChange={(e) => set('backupPrize', { ...settings.backupPrize, name: e.target.value })} className={inputCls} />
            </label>
            <label>
              <div className="mb-1 text-[14px] font-bold text-white/60">Stok</div>
              <input type="number" value={settings.backupPrize.stock} onChange={(e) => set('backupPrize', { ...settings.backupPrize, stock: Math.max(0, Math.round(Number(e.target.value) || 0)) })} className={inputCls} />
            </label>
          </div>
          <div>
            <div className="mb-1 text-[14px] font-bold text-white/60">Büyük ödül zaman kilidi (Durak 7 & 8): {settings.bigCooldownMin > 0 ? `${settings.bigCooldownMin} dk` : 'kapalı'}</div>
            <input type="range" min={0} max={180} step={5} value={settings.bigCooldownMin} onChange={(e) => set('bigCooldownMin', Number(e.target.value))} className="w-full accent-[#ff7a1a]" />
            <div className="mt-1 text-[13px] text-white/40">Bu durakların ödülü kazanıldıktan sonra belirtilen süre boyunca o durağın hedef penceresi kapanır (arka arkaya iki kişiye çıkmaz). Ödül kulesinde 🔒 süre gösterilir.</div>
          </div>
        </section>

        {/* 4) stamp / turbo */}
        <section className="space-y-4">
          <div className="text-[22px] font-bold text-neon-orange">Stamp Çarpanı · Turbo Boost</div>
          <div className="grid grid-cols-3 gap-3">
            {(
              [
                ['off', 'Kapalı', 'Herkes standart uçuş.'],
                ['select', 'Oyuncu seçer', 'SPACE sonrası "1 stamp / 2+ stamp" ekranı (görevli stamp kartını kontrol eder).'],
                ['staff', 'Görevli verir', 'Turbo yalnızca görevli Ctrl+Shift+T ile hak verince (sonraki oyun).'],
              ] as [StampMode, string, string][]
            ).map(([k, t, d]) => (
              <button key={k} onClick={() => set('stampMode', k)} className={`rounded-xl border-2 p-3 text-left ${settings.stampMode === k ? 'border-neon-orange bg-neon-orange/15' : 'border-white/10 hover:bg-white/5'}`}>
                <div className="text-[16px] font-bold">{t}</div>
                <div className="mt-1 text-[13px] text-white/60">{d}</div>
              </button>
            ))}
          </div>
          <div>
            <div className="mb-1 text-[14px] font-bold text-white/60">Turbo bonusu (ilk 2 durakta daha geniş hedef): %{settings.turboBonusPct}</div>
            <input type="range" min={0} max={50} step={5} value={settings.turboBonusPct} onChange={(e) => set('turboBonusPct', Number(e.target.value))} className="w-full accent-[#ff7a1a]" />
            <div className="mt-1 text-[13px] text-white/40">Oyuncu bilgi ekranı açıksa ("Oyuncu adı / stamp ekranı") 2+ stamp seçimi otomatik Turbo sayılır. Bonus ekranda görünen hedef bölgesini de genişletir; stok/limit engelini aşmaz.</div>
          </div>
        </section>
      </div>
    </div>
  );
}
