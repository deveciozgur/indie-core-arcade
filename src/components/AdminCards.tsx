/**
 * Yönetici paneli kartları: canlı özet, saatlik grafik, günün pilotları, depolama / saat uyarısı ve yedekleme.
 * AdminPanel.tsx'ten ayrıldı (panel dosyası küçük kalsın); hepsi panelin içinde kullanılır.
 */
import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { resetLeaderboard, subscribeLeaderboard, todayTop, type LeaderEntry } from '../lib/leaderboard';
import { ledgerClock, ledgerNow } from '../lib/clock';
import { acknowledgeStorageFault, dismissSettingsNotice, downloadFullBackup, getSettingsNotice, getStorageError, getStorageFault, hasPendingWrite, parseFullBackup, recoverPendingWrite, restoreFullBackup, saveClockTrust, storageUsage, subscribeStorage } from '../lib/store';
import type { PlayLog, Settings } from '../lib/types';
import { championMin, dayOf, daysWithPlays, downloadReport, hourly, hourRange, summarize } from '../lib/report';

/** Panel düğmelerinin ortak sınıfları */
export const btn = 'rounded-lg px-4 py-2 font-bold text-[16px] border transition-colors';


/**
 * Canlı İstatistik: panelin en üstünde, her sekmede görünen 4 özet kart (tüm etkinlik + bugün)
 * ve tek tıkla gün sonu raporu. Değerler oyun kayıtlarından hesaplanır; yeni oyun bitince kendiliğinden güncellenir.
 */
export function LiveSummary({ settings, logs }: { settings: Settings; logs: PlayLog[] }) {
  const { all, today } = useMemo(() => {
    const day = dayOf(ledgerNow());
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
export function HourlyChart({ settings, logs }: { settings: Settings; logs: PlayLog[] }) {
  const days = useMemo(() => daysWithPlays(logs), [logs]);
  const [day, setDay] = useState<string | null>(null);
  const shown = day && days.includes(day) ? day : (days[0] ?? dayOf(ledgerNow()));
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
export function LeaderboardAdmin() {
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
export function StorageWarning() {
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
      {clock && (
        <div className="flex flex-wrap items-center gap-3">
          <span>🕒 {clock}</span>
          <button
            onClick={() => {
              if (confirm(`Windows saati şu an: ${new Date().toLocaleString('tr-TR')}\n\nBu saat DOĞRU mu? Onaylarsanız limitler ve büyük ödül kilidi bu saatle sayılır; ileri tarihli eski kayıtlar saati öne çekmez.`)) saveClockTrust(ledgerClock.trustWall());
            }}
            className="rounded-lg border-2 border-white px-3 py-1 hover:bg-white/15"
          >
            Bilgisayar Saati Doğru
          </button>
        </div>
      )}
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

/** Tam yedek (ayarlar + stok + loglar + haklar + liderlik tablosu; PIN yok) indir / geri yükle — yedek bilgisayara 5 sn'de geçiş */
// localStorage sınırı: Electron 45 / Chrome 156'da ölçülen ≈52 milyon karakter (tek değer); ~50 bin oyun logu ≈11 milyon
const STORAGE_LIMIT_CHARS = 50_000_000;
export function BackupCard() {
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const used = storageUsage();
  const pctUsed = Math.min(100, (used / STORAGE_LIMIT_CHARS) * 100);
  return (
    <div className="rounded-xl border border-neon-blue/40 bg-neon-blue/5 p-5 space-y-3">
      <div className="font-bold text-[20px]">Yedekleme & Geri Yükleme</div>
      <div className="text-white/60 text-[15px]">Yedek dosyası tüm ayarları (yönetici PIN'i hariç), 8 durağın stoklarını, yedek ödül havuzunu, oyun loglarını ve onaylı hak sayısını içerir. Başka bir bilgisayara geçerken: buradan indir → yeni bilgisayarda "Yedekten Geri Yükle".</div>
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
        <div className="mb-1 text-[14px] text-white/50">Tarayıcı depolama kullanımı: {(used / 1000).toFixed(0)} bin karakter (~%{pctUsed.toFixed(1)} / ≈50 milyon karakter sınır)</div>
        <div className="h-2 w-full overflow-hidden rounded bg-white/10">
          <div className={`h-full ${pctUsed > 70 ? 'bg-neon-red' : 'bg-neon-blue'}`} style={{ width: `${Math.max(1, pctUsed)}%` }} />
        </div>
      </div>
    </div>
  );
}
