import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { AdminPanel } from './components/AdminPanel';
import { AttractScreen } from './components/AttractScreen';
import { GameScreen, type Progress } from './components/GameScreen';
import { LeftPanel } from './components/LeftPanel';
import { PinPad } from './components/PinPad';
import { ExitKiosk } from './components/ExitKiosk';
import { PauseMenu, type PauseAction } from './components/PauseMenu';
import { sceneBus } from './game/bus';
import { PlayerInfoScreen } from './components/PlayerInfoScreen';
import { PrizeTower } from './components/PrizeTower';
import { ResultScreen } from './components/ResultScreen';
import { ChampionScreen, isChampionLog } from './components/ChampionScreen';
import { demoFlight } from './game/demo';
import { desktop, useUpdateStatus } from './lib/desktop';
import { EdgeFlash } from './components/EdgeFlash';
import { curtain, HudWarmup } from './components/HudWarmup';
import { ScaledStage } from './components/ScaledStage';
import { StampSelect } from './components/StampSelect';
import { SoundBadge } from './components/SoundBadge';
import type { GameResult, StageRuntime } from './game/engine';
import { buildRuntime, rulesOf, settleResult, turboFor, type GameRules } from './game/runtime';
import { audio } from './lib/audio';
import { Scene3D } from './three/Scene3D';
import { setGraphicsMode, setGuardSuspended } from './three/quality';
import { commitGame, getStorageFault, loadLogs, loadSettings, resetSettings, saveSettings, subscribeStorage } from './lib/store';
import { addEntry, qualifyingRank } from './lib/leaderboard';
import { InitialsEntry } from './components/InitialsEntry';
import type { PlayLog, PlayerInfo, Settings } from './lib/types';

/** initials: günün ilk 5'ine giren oyuncunun rumuz girişi (sonuç ekranından önce) */
type Screen = 'attract' | 'info' | 'stamp' | 'game' | 'initials' | 'result';
/** exitpin → exit: kiosk çıkışı (PIN + onay) */
type AdminState = 'closed' | 'pin' | 'staffpin' | 'open' | 'exitpin' | 'exit' | 'exitnow';
type StaffAction = 'credit' | 'turbo';
/** Görevli kısayolları (Ctrl+Shift+Enter / T) son PIN girişinden sonra bu süre boyunca PIN sormaz (bir vardiya) */
const STAFF_UNLOCK_MS = 4 * 3600_000;

const CREDITS_KEY = 'ic-launchpad-credits';

/**
 * 1920x1080 Split-Stage yerleşimi:
 *  Sol %28 (538px) etkinlik & canlı akış · Orta %42 (806px) fırlatma tüneli · Sağ %30 (576px) ödül kulesi
 */
export default function App() {
  const [settings, setSettings] = useState<Settings>(loadSettings);
  const [logs, setLogs] = useState<PlayLog[]>(loadLogs);
  const [screen, setScreen] = useState<Screen>('attract');
  const [admin, setAdmin] = useState<AdminState>('closed');
  const [runtime, setRuntime] = useState<StageRuntime[] | null>(null);
  const [player, setPlayer] = useState<PlayerInfo | null>(null);
  const [lastLog, setLastLog] = useState<PlayLog | null>(null);
  const lastLogRef = useRef<PlayLog | null>(null);
  lastLogRef.current = lastLog;
  const [progress, setProgress] = useState<Progress | null>(null);
  const [credits, setCredits] = useState<number>(() => Number(localStorage.getItem(CREDITS_KEY)) || 0);
  const [gameKey, setGameKey] = useState(0);
  // kalıcı kayıt arızası (oyun logu / stok yazılamadı): yeni oyun başlatılmaz, görevli uyarısı gösterilir
  const storageFault = useSyncExternalStore(subscribeStorage, getStorageFault);
  const faultRef = useRef(storageFault);
  faultRef.current = storageFault;
  // bekleme ekranı otomatik demo uçuşu sahnede mi
  const [demoOn, setDemoOn] = useState(false);
  // ESC duraklatma menüsü (tüm ekranlarda). Menüden açılan yönetici/çıkış akışları sürerken de duraklatma korunur.
  const [paused, setPaused] = useState(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;
  // menüden "Masaüstüne Dön": PIN doğruysa onay ekranı olmadan doğrudan çıkış
  const exitDirect = useRef(false);
  // çıkış akışında girilen (doğrulanmış) PIN — yalnızca bellekte, çıkış isteğine eklenmek için
  const exitPin = useRef('');
  // Turbo Boost: bu oyun için / görevli tarafından verilmiş bekleyen hak
  const [turbo, setTurbo] = useState(false);
  const [staffTurbo, setStaffTurbo] = useState(false);
  const turboRef = useRef(false);
  // oyun başındaki kurallar: oyun sırasında admin'den mod değişse de bu oyun bunlarla sonuçlanır
  const rulesRef = useRef<GameRules | null>(null);
  const cornerClicks = useRef<number[]>([]);
  // görevli kısayol kilidi: yalnızca bellekte (yeniden başlatınca ilk kullanımda yine PIN istenir)
  const staffUntil = useRef(0);
  const pendingStaff = useRef<StaffAction | null>(null);
  const runStaff = useCallback((a: StaffAction) => {
    if (a === 'credit') setCredits((c) => c + 1);
    else setStaffTurbo((v) => !v);
    audio.uiBlip();
  }, []);

  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const updateSettings = useCallback((s: Settings) => {
    setSettings(s);
    saveSettings(s);
  }, []);

  useEffect(() => audio.setVolume(settings.volume), [settings.volume]);
  // Windows açılışında otomatik başlatma (masaüstü uygulaması; ana süreç yalnızca kurulu uygulamada uygular)
  useEffect(() => {
    if (desktop) void desktop.setAutoStart(settings.autoStart).catch(() => {});
  }, [settings.autoStart]);
  // Grafik Modu (Sinematik / Standart) → 3D sahne kalite durumu
  useEffect(() => setGraphicsMode(settings.graphicsMode), [settings.graphicsMode]);
  // FPS koruması, tam ekran bulanık üst katmanlar (yönetici paneli / PIN / ESC menüsü) açıkken ölçüm yapmaz
  useEffect(() => setGuardSuspended(admin !== 'closed' || paused), [admin, paused]);
  // bekleme modu dikkat çekici ses: yalnızca bekleme ekranında ve ayar açıkken
  useEffect(() => audio.setAttract(screen === 'attract' && settings.attractSound), [screen, settings.attractSound]);
  useEffect(() => {
    try {
      localStorage.setItem(CREDITS_KEY, String(credits));
    } catch {
      /* depolama dolu: hak sayısı bellekte sürer (hata ekranı / yeniden yükleme döngüsü olmasın) */
    }
  }, [credits]);

  const startGame = useCallback((p: PlayerInfo | null, withTurbo = false) => {
    // kayıt arızası sürerken oyun yok: limitler ve büyük ödül kilidi loglardan hesaplanır, kayıtsız ödül verilmesin
    if (faultRef.current) return;
    const s = settingsRef.current;
    if (s.requireApproval) setCredits((c) => Math.max(0, c - 1));
    const t = s.stampMode !== 'off' && withTurbo;
    turboRef.current = t;
    rulesRef.current = rulesOf(s);
    setTurbo(t);
    if (t && s.stampMode === 'staff') setStaffTurbo(false); // görevli hakkı tüketildi
    setPlayer(p ?? { name: '', stamps: t ? 2 : 1 });
    setProgress(null);
    setRuntime(buildRuntime(s, loadLogs(), t));
    setGameKey((k) => k + 1);
    setScreen('game');
  }, []);

  // liderlik tablosu: rumuz girişi bekleyen sıra (1–5)
  const [leaderRank, setLeaderRank] = useState<number | null>(null);

  const onGameEnd = useCallback(
    (result: GameResult, score: number) => {
      const rules = rulesRef.current ?? rulesOf(settingsRef.current);
      const settled = settleResult(settingsRef.current, result, player, turboRef.current, rules);
      const log: PlayLog = { ...settled.log, score };
      const next = settled.settings;
      // çökme-güvenli tek işlem: log + stok birlikte yazılır
      commitGame(log, next);
      // masaüstü: kaydı beklemeden diske yaz (elektrik kesintisinde ödül kaydı kaybolmasın)
      if (desktop) void desktop.flush().catch(() => {});
      setLogs(loadLogs());
      setSettings(next);
      setLastLog(log);
      if (!log.summit) {
        if (isChampionLog(next, log)) audio.fanfare(true); // Şampiyon (Durak 7) zafer fanfarı
        else if (log.backup) audio.fanfare(false);
        else if (log.prizeStage) {
          if (log.passed === 0 || (!log.cashedOut && rules.ruleMode === 'risk')) audio.consolation();
          else audio.fanfare(false);
        } else audio.consolation();
      }
      // Günün Pilotları: ilk 5'e girdiyse önce rumuz sorulur (ödül/stok çoktan kaydedildi)
      const rank = qualifyingRank(score, log.ts);
      setLeaderRank(rank);
      setScreen(rank ? 'initials' : 'result');
    },
    [player],
  );

  const onInitialsDone = useCallback((name: string) => {
    const log = lastLogRef.current;
    if (log) addEntry({ id: log.id, name, score: log.score ?? 0, passed: log.passed, ts: log.ts });
    setLeaderRank(null);
    setScreen('result');
  }, []);

  // ekran geçiş kilidi: her ekran değişiminden sonra 1.5 sn boyunca başlatma tuşları yok sayılır (tuş ezme koruması)
  const screenAt = useRef(performance.now());
  useEffect(() => {
    screenAt.current = performance.now();
    window.focus();
  }, [screen]);

  // hareketsizlik bekçisi (watchdog)
  const lastActivity = useRef(performance.now());
  // Şampiyon ekranı görevli onayına kadar açık kalır (otomatik sıfırlama yok)
  const championRef = useRef(false);
  useEffect(() => {
    const touch = () => {
      lastActivity.current = performance.now();
    };
    window.addEventListener('keydown', touch, { capture: true });
    window.addEventListener('pointerdown', touch, { capture: true });
    return () => {
      window.removeEventListener('keydown', touch, { capture: true });
      window.removeEventListener('pointerdown', touch, { capture: true });
    };
  }, []);

  // Attract Mode şovu: bekleme ekranında (panel kapalıyken) 3 sn sonra otopilot demo uçuşu; başka her durumda anında durur
  useEffect(() => {
    if (screen === 'attract' && admin === 'closed') demoFlight.schedule(settingsRef.current, setDemoOn);
    else demoFlight.stop();
  }, [screen, admin]);
  useEffect(() => () => demoFlight.stop(), []);

  // ESC menüsü: oyun/demo motoru, 3D döngü, gösteri olayları ve sesler donar; kapanınca kaldığı yerden devam eder.
  // Oyun sırasında yönetici PIN'i / paneli / çıkış akışı doğrudan (Ctrl+Shift+A, köşe tıklaması, Ctrl+Shift+Q) açılırsa da
  // motor donar: oyuncu tuşa basamazken roket arkada akıp kendiliğinden "geç kaldın" diye yanmasın.
  const staffOverGame = admin !== 'closed' && screen === 'game';
  useEffect(() => {
    const freeze = paused || staffOverGame;
    sceneBus.paused = paused;
    // yönetici panelinde ses testleri duyulabilsin; ama donmuş oyunun motor uğultusu panel açıkken sürmesin
    audio.setPaused((paused && admin === 'closed') || staffOverGame);
    if (freeze) {
      demoFlight.pause();
      sceneBus.engine?.pause();
    } else {
      demoFlight.resume();
      sceneBus.engine?.resume();
    }
  }, [paused, admin, staffOverGame]);

  const onPauseAction = useCallback((a: PauseAction) => {
    if (a === 'resume') setPaused(false);
    else if (a === 'admin') setAdmin('pin');
    else {
      exitDirect.current = true;
      setAdmin('exitpin');
    }
  }, []);

  const backToAttract = useCallback(() => {
    setScreen('attract');
    setRuntime(null);
    setPlayer(null);
    setProgress(null);
  }, []);

  useEffect(() => {
    const down = (e: KeyboardEvent) => {
      audio.unlock();
      if (e.ctrlKey && e.shiftKey && (e.key === 'A' || e.key === 'a')) {
        e.preventDefault();
        setAdmin((a) => (a === 'closed' ? 'pin' : a));
        return;
      }
      // Uygulamadan / kiosk'tan çıkış: PIN + onay ekranı (Ctrl+Shift+Q; eski kısayol Ctrl+Shift+X de çalışır)
      if (e.ctrlKey && e.shiftKey && (e.code === 'KeyQ' || e.code === 'KeyX')) {
        e.preventDefault();
        if (admin === 'closed') exitDirect.current = false; // kısayolla: PIN + onay ekranı
        setAdmin((a) => (a === 'closed' ? 'exitpin' : a));
        return;
      }
      // görevli kısayolları: Ctrl+Shift+T (2+ stamp → sonraki oyun Turbo Boost, stamp modu "staff" iken) ve
      // Ctrl+Shift+Enter (+1 oyun hakkı). Oyuncu klavyeye ulaşırsa kendine hak/turbo veremesin: son PIN girişinden
      // 4 saat sonra (veya uygulama yeniden başlayınca) ilk kullanımda PIN istenir, sonra işlem uygulanır.
      const staff: StaffAction | null = e.ctrlKey && e.shiftKey ? (e.key === 'T' || e.key === 't' ? 'turbo' : e.key === 'Enter' ? 'credit' : null) : null;
      if (staff) {
        e.preventDefault();
        if (e.repeat) return;
        if (performance.now() < staffUntil.current) runStaff(staff);
        else if (admin === 'closed') {
          pendingStaff.current = staff;
          setAdmin('staffpin');
        }
        return;
      }
      // M: hızlı susturma (metin alanına yazarken devre dışı)
      const tgt = e.target as HTMLElement | null;
      const typing = !!tgt && (tgt.tagName === 'INPUT' || tgt.tagName === 'TEXTAREA' || tgt.isContentEditable);
      if (!typing && !e.ctrlKey && !e.altKey && !e.metaKey && (e.key === 'm' || e.key === 'M')) {
        audio.toggleMute();
        return;
      }
      // ESC: en yüksek öncelikli global tuş — hiçbir ekranda oyunu başlatmaz/sıfırlamaz, tam ekrandan çıkarmaz
      if (e.key === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation(); // seçim/oyun ekranlarının kendi ESC dinleyicilerine gitmesin
        if (admin === 'open') setAdmin('closed'); // panel kapanır → (duraklatılmışsa) menüye dönülür
        else if (admin === 'closed') setPaused((p) => !p);
        else if (admin === 'pin' || admin === 'staffpin' || admin === 'exitpin' || admin === 'exit') {
          pendingStaff.current = null;
          // PIN / çıkış onayı: ESC = vazgeç (menüden açıldıysa menüye, değilse oyuna/ekrana dönülür)
          exitDirect.current = false;
          exitPin.current = '';
          setAdmin('closed');
        }
        return;
      }
      // menü açıkken (veya menüden açılan akış sürerken) oyun tuşları çalışmaz
      if (pausedRef.current) return;
      if (admin !== 'closed') return;
      if (screen === 'attract' && e.code === 'Space') {
        e.preventDefault();
        if (e.repeat) return;
        if (performance.now() - screenAt.current < 1500) return; // geçiş kilidi
        if (curtain.up) return; // açılış perdesi: oyun arkada görünmeden başlamasın
        const s = settingsRef.current;
        if (s.requireApproval && credits <= 0) return;
        if (faultRef.current) return; // kayıt arızası: görevli müdahalesi gerekli (üstte uyarı bandı)
        // sıfır gecikmeli devralma: demo uçuşu bu tuş vuruşunda sahneden silinir, roket rampaya döner
        demoFlight.stop();
        audio.uiBlip();
        if (s.askPlayerInfo) setScreen('info');
        else if (s.stampMode === 'select') setScreen('stamp');
        else startGame(null, turboFor(s.stampMode, staffTurbo));
      }
    };
    window.addEventListener('keydown', down);
    const unlock = () => audio.unlock();
    window.addEventListener('pointerdown', unlock);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('pointerdown', unlock);
    };
  }, [admin, screen, credits, startGame, staffTurbo, runStaff]);

  // 20 sn hareketsizlikte giriş/seçim ekranlarından bekleme ekranına dön; yönetici paneli de terk edilirse kapanır
  useEffect(() => {
    const iv = setInterval(() => {
      const idle = performance.now() - lastActivity.current;
      if ((admin === 'pin' || admin === 'staffpin') && idle > 20_000) setAdmin('closed');
      if (admin === 'open' && idle > 120_000) setAdmin('closed');
      if ((admin === 'exitpin' || admin === 'exit' || admin === 'exitnow') && idle > 20_000) setAdmin('closed');
      if (admin !== 'closed') return;
      // ESC menüsü terk edilirse 30 sn sonra kapanır ve oyun/demo kaldığı yerden sürer (kiosk asılı kalmaz)
      if (pausedRef.current) {
        if (idle > 30_000) setPaused(false);
        return;
      }
      if ((screen === 'info' || screen === 'stamp') && idle > 20_000) backToAttract();
      // rumuz girişi kendi 10 sn sayacıyla kaydeder; bu yalnızca emniyet ağı (ödül kaydı zaten yazıldı)
      if (screen === 'initials' && idle > 30_000) onInitialsDone('');
      // sonuç ekranı kendi süresiyle döner; bu yalnızca emniyet ağı
      if (screen === 'result' && !championRef.current && idle > Math.max(20, settingsRef.current.resultTimeoutSec + 3) * 1000) backToAttract();
      // olağan dışı takılma emniyeti (en uzun Mod B oyunu ~2 dk)
      if (screen === 'game' && performance.now() - screenAt.current > 240_000 && idle > 180_000) backToAttract();
    }, 1000);
    return () => clearInterval(iv);
  }, [admin, screen, backToAttract, onInitialsDone]);

  // OTA: indirilen güncelleme yalnızca yönetici izin verdiyse ve kiosk gerçekten boştayken kurulur
  // (bekleme ekranı ≥15 sn açık, son 15 sn'de tuş/dokunuş yok, panel kapalı). Oyun/şampiyon ekranında ASLA.
  const update = useUpdateStatus();
  useEffect(() => {
    if (!desktop || !settings.autoApplyUpdate || update?.state !== 'downloaded') return;
    const iv = setInterval(() => {
      const now = performance.now();
      if (screen === 'attract' && admin === 'closed' && !pausedRef.current && now - screenAt.current > 15_000 && now - lastActivity.current > 15_000) {
        clearInterval(iv);
        demoFlight.stop();
        void desktop!.installUpdate();
      }
    }, 2000);
    return () => clearInterval(iv);
  }, [update?.state, settings.autoApplyUpdate, screen, admin]);

  const onCornerClick = () => {
    const now = Date.now();
    cornerClicks.current = [...cornerClicks.current.filter((t) => now - t < 2000), now];
    if (cornerClicks.current.length >= 5) {
      cornerClicks.current = [];
      setAdmin('pin');
    }
  };

  const playing = screen === 'game' || screen === 'initials' || screen === 'result';
  const champion = screen === 'result' && isChampionLog(settings, lastLog);
  championRef.current = champion;

  return (
    <ScaledStage>
      {/* tam ekran gerçek zamanlı 3D sahne (HUD arkasında) */}
      {/* yönetici / PIN katmanı açıkken sahne çizimi durur (arkada donmuş kare; bulanık arka plan GPU'yu yormaz) */}
      <Scene3D settings={settings} playing={playing || demoOn} paused={paused || admin !== 'closed'} />

      <LeftPanel settings={settings} logs={logs} inGame={playing} progress={progress} />

      {/* Orta sahne */}
      <div className="absolute left-[538px] top-0 h-[1080px] w-[806px]">
        <AnimatePresence mode="wait">
          <motion.div
            key={playing ? `game-${gameKey}` : 'attract'}
            className="absolute inset-0"
            // sinematik yaylı geçiş: yeni katman aşağıdan hafifçe büyüyerek oturur, eskisi yukarı süzülerek söner
            initial={{ opacity: 0, scale: 0.94, y: 40 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 1.04, y: -30 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24, opacity: { duration: 0.22 } }}
          >
            {playing && runtime ? (
              <GameScreen settings={settings} runtime={runtime} turbo={turbo} player={player} inputEnabled={admin === 'closed' && screen === 'game' && !paused} onProgress={setProgress} onEnd={onGameEnd} />
            ) : (
              <AttractScreen settings={settings} credits={credits} demo={demoOn} turboReady={settings.stampMode === 'staff' && staffTurbo} />
            )}
          </motion.div>
        </AnimatePresence>
      </div>

      <PrizeTower settings={settings} logs={logs} progress={progress} inGame={playing} />

      {/* açılışta bir kez: oyun içi efektlerin GPU programları önceden derlensin */}
      <HudWarmup />

      <AnimatePresence>
        {screen === 'info' && (
          <motion.div key="info" className="absolute inset-0 z-20" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
            <PlayerInfoScreen onStart={(p) => startGame(p, turboFor(settings.stampMode, staffTurbo, p.stamps))} onCancel={backToAttract} />
          </motion.div>
        )}
        {screen === 'stamp' && (
          <motion.div key="stamp" className="absolute inset-0 z-20" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0, scale: 0.95 }} transition={{ type: 'spring', stiffness: 320, damping: 24 }}>
            <StampSelect bonusPct={settings.turboBonusPct} onPick={(t) => startGame(null, t)} onCancel={backToAttract} />
          </motion.div>
        )}
        {screen === 'initials' && lastLog && leaderRank && (
          <motion.div key={`initials-${lastLog.id}`} className="absolute inset-0 z-20" initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0, scale: 0.92 }} transition={{ duration: 0.25 }}>
            <InitialsEntry score={lastLog.score ?? 0} rank={leaderRank} active={admin === 'closed' && !paused} onDone={onInitialsDone} />
          </motion.div>
        )}
        {screen === 'result' && lastLog && (
          <motion.div
            key={`result-${lastLog.id}`}
            className="absolute inset-0 z-20"
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            // bekleme ekranına dönüşte kart yaylı şekilde küçülüp aşağı düşer
            exit={{ opacity: 0, scale: 0.85, y: 120 }}
            transition={{ type: 'spring', stiffness: 240, damping: 22, opacity: { duration: 0.3 } }}
          >
            {champion ? <ChampionScreen settings={settings} log={lastLog} onDone={backToAttract} /> : <ResultScreen settings={settings} log={lastLog} onDone={backToAttract} paused={paused || admin !== 'closed'} />}
          </motion.div>
        )}
      </AnimatePresence>

      {/* ekran kenarı enerji darbesi */}
      <EdgeFlash />

      {/* kayıt arızası: oyun durdu, görevli çağrılır (Admin panelinde ayrıntı ve Tekrar Dene) */}
      {storageFault && admin !== 'open' && (
        <div className="absolute left-0 right-0 top-0 z-30 bg-neon-red px-10 py-4 text-center font-display text-[30px] font-bold text-white shadow-[0_8px_30px_rgba(0,0,0,0.5)]">
          ⚠ KAYIT HATASI · Oyun geçici olarak durduruldu · Lütfen görevliyi çağırın
        </div>
      )}

      {/* ses durumu (M ile aç/kapat) */}
      <SoundBadge />

      {/* gizli köşe: 2 sn içinde 5 tık */}
      <div className="absolute right-0 top-0 z-30 h-[120px] w-[120px]" onMouseDown={onCornerClick} />

      {admin === 'pin' && (
        <PinPad
          title="Ayarlar İçin PIN Girin"
          onSuccess={() => {
            staffUntil.current = performance.now() + STAFF_UNLOCK_MS;
            setAdmin('open');
          }}
          onCancel={() => setAdmin('closed')}
        />
      )}
      {admin === 'staffpin' && (
        <PinPad
          title={pendingStaff.current === 'turbo' ? 'Turbo Boost İçin PIN Girin' : 'Oyun Hakkı İçin PIN Girin'}
          onSuccess={() => {
            staffUntil.current = performance.now() + STAFF_UNLOCK_MS;
            const a = pendingStaff.current;
            pendingStaff.current = null;
            if (a) runStaff(a);
            setAdmin('closed');
          }}
          onCancel={() => {
            pendingStaff.current = null;
            setAdmin('closed');
          }}
        />
      )}
      {admin === 'open' && (
        <AdminPanel
          settings={settings}
          logs={logs}
          credits={credits}
          onChange={updateSettings}
          onLogsCleared={() => setLogs(loadLogs())}
          onResetAll={() => setSettings(resetSettings())}
          onGrantCredit={(n) => setCredits((c) => c + n)}
          onClose={() => setAdmin('closed')}
          onExitKiosk={() => setAdmin('exit')}
        />
      )}
      {admin === 'exitpin' && (
        <PinPad
          title="Oyundan Çıkmak İçin PIN Girin"
          onSuccess={(p) => {
            exitPin.current = p; // doğrulanmış PIN çıkış isteğine eklenir (Electron / kiosk sunucusu tekrar doğrular)
            setAdmin(exitDirect.current ? 'exitnow' : 'exit');
          }}
          onCancel={() => {
            exitDirect.current = false;
            setAdmin('closed');
          }}
        />
      )}
      {(admin === 'exit' || admin === 'exitnow') && (
        <ExitKiosk
          pin={exitPin.current}
          autoConfirm={admin === 'exitnow'}
          onCancel={() => {
            exitDirect.current = false;
            exitPin.current = '';
            setAdmin('closed');
          }}
        />
      )}
      {/* ESC duraklatma menüsü (yönetici / çıkış akışı açıkken gizlenir, kapanınca geri gelir) */}
      {paused && admin === 'closed' && (
        <PauseMenu
          context={screen === 'game' ? 'Oyun kaldığı yerden devam eder' : champion ? 'Şampiyon ekranına dön' : screen === 'attract' && demoOn ? 'Canlı demo uçuşu kaldığı yerden sürer' : 'Kaldığın yerden devam et'}
          onAction={onPauseAction}
        />
      )}
    </ScaledStage>
  );
}
