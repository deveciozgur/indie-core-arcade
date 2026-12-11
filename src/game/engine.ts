import { audio } from '../lib/audio';
import { MAX_INPUT_OFFSET } from '../lib/defaults';

/**
 * Oyun mantığı (zamanlama, durak geçişi, sonuç). Görsel katman yoktur:
 * 3D sahne `view` üzerinden durumu okur, efektleri `onEvent` olaylarıyla tetikler.
 *
 * Birimler: "px dünya" — 0 = rampa, yukarı negatif. Duraklar arası GAP px.
 */
export const GAP = 560;

/** Demo uçuşu için ses çıkışı: her çağrı sessizce yok sayılır */
const noop = () => undefined;
const SILENT_AUDIO = new Proxy({}, { get: () => noop }) as typeof audio; // her çağrıda yeni fonksiyon üretilmez

/** Arka plan ve ödül kulesi için kare başına güncellenen ortak veri */
export const telemetry = { altitude: 0, active: false };

export interface StageRuntime {
  label: string;
  icon: string;
  speedMs: number;
  toleranceMs: number;
  /** Gerçek (efektif) hedef penceresi */
  effTol: number;
  shift: number;
  soldOut: boolean;
}

export interface GameResult {
  passed: number;
  failedAt: number | null;
  cashedOut: boolean;
  summit: boolean;
}

/** perfect: iç %25 · great: %25–%90 · close: dış %10 (veya geç-basma toleransı) — yalnızca geri bildirim */
export type HitGrade = 'perfect' | 'great' | 'close';

export type EngineEvent =
  | { type: 'countdown'; n: number }
  | { type: 'stage'; index: number }
  | { type: 'hit'; index: number; perfect: boolean; grade: HitGrade; diffMs: number; combo: number }
  | { type: 'decision'; index: number; deadline: number }
  | { type: 'fail'; index: number; reason: 'early' | 'late' | 'near'; diffMs: number }
  | { type: 'summit' }
  | { type: 'end'; result: GameResult };

export type Phase = 'countdown' | 'approach' | 'hit' | 'decision' | 'fail' | 'summit' | 'done';

/** 3D sahnenin her karede okuduğu anlık durum */
export interface EngineView {
  phase: Phase;
  phaseT: number;
  stageIdx: number;
  passed: number;
  combo: number;
  rocketY: number;
  rocketVy: number;
  inZone: boolean;
  thrust: number;
  countdownN: number;
  /** Aktif hedef bölgesi (px dünya): üst / alt sınır */
  zoneTop: number | null;
  zoneBot: number | null;
  failReason: 'early' | 'late' | 'near';
  decisionLeft: number;
  decisionMs: number;
}

/** Yaklaşma eğrisi (0→1 hedef çizgisi, sonrası doğrusal devam). Gecikme kalibrasyonu da aynı hareketi kullanır. */
export const ease = (u: number) => (u <= 1 ? 0.35 * u + 0.65 * u * u : 1 + 1.65 * (u - 1));

/** Ekran gecikmesi telafisinin üst sınırı (ms): lib/defaults.ts'de (store da kullanır) */
export { MAX_INPUT_OFFSET };
/** otomatik geç-kalma başarısızlığından önce beklenen ek süre (ms): kuyruktaki zamanında basışlar kaybolmasın */
export const AUTO_LATE_SLACK_MS = 50;

export const stopY = (i: number) => -(i + 1) * GAP;

export class GameEngine {
  private raf = 0;
  private phase: Phase = 'countdown';
  private phaseStart = 0;
  private stageIdx = 0;
  private passed = 0;
  private combo = 0;
  private y0 = 0;
  private rocketY = 0;
  private rocketVy = 0;
  private countdownN = 4;
  private lastBeat = 0;
  private failReason: 'early' | 'late' | 'near' = 'late';
  private decisionDeadline = 0;
  private lastTick = 0;
  private destroyed = false;
  private inZone = false;
  private thrust = 0;
  private now = 0;
  private last = 0;
  /** son kabul edilen basış (çift basma kilidi) */
  private lastPressAt = -1e9;

  constructor(
    private stages: StageRuntime[],
    private mode: 'safe' | 'risk',
    private decisionMs: number,
    private onEvent: (e: EngineEvent) => void,
    /** geç basma toleransı üst sınırı (ms) – Admin'den; durak toleransının %25'ini asla aşmaz */
    private graceMs = 18,
    /** Bekleme ekranı demo uçuşu: sessiz + otopilot (stok/log yok; olaylar yalnızca 3D sahneye gider).
     *  offsetMs: ekran gecikmesi telafisi (ms) — oyuncu görüntüyü bu kadar geç gördüğü için basışlar bu kadar geç gelir. */
    opts: { silent?: boolean; autopilot?: boolean; offsetMs?: number } = {},
  ) {
    this.a = opts.silent ? SILENT_AUDIO : audio;
    this.autopilot = !!opts.autopilot;
    // otopilot ekranı görmez: telafi yalnızca gerçek oyuncuya uygulanır
    this.offsetMs = this.autopilot ? 0 : Math.max(0, Math.min(MAX_INPUT_OFFSET, opts.offsetMs ?? 0));
  }

  /** ses çıkışı (demo modunda sessiz) */
  private readonly a: typeof audio;
  private readonly autopilot: boolean;
  /** ekran gecikmesi telafisi (ms) */
  private readonly offsetMs: number;
  /** otopilotun bu durakta basacağı an: hedef zamana göre ms sapma (çoğunlukla MÜKEMMEL/HARİKA) */
  private autoOffset = 0;

  /** Bu durakta uygulanabilecek geç-basma toleransı (ms).
   *  Yalnızca müdahalesiz duraklarda (stok/limit engeli veya micro-slip yoksa) geçerlidir. */
  private graceFor(st: StageRuntime) {
    const untouched = st.effTol === st.toleranceMs && st.shift === 0;
    return untouched ? Math.min(this.graceMs, st.toleranceMs * 0.25) : 0;
  }

  /** ESC duraklatma: döngü donar, SPACE yok sayılır, zaman çapaları beklemez */
  private pausedAt: number | null = null;
  pause() {
    if (this.pausedAt === null) this.pausedAt = performance.now();
  }
  /** kaldığı yerden devam: tüm zaman çapaları duraklatma süresi kadar ileri kaydırılır (zamanlama adil kalır) */
  resume() {
    if (this.pausedAt === null) return;
    const d = performance.now() - this.pausedAt;
    this.pausedAt = null;
    this.phaseStart += d;
    this.decisionDeadline += d;
    this.lastBeat += d;
    this.lastPressAt += d;
    this.last += d;
    // görünen "şimdi" de kaydırılır: yoksa devamdan sonraki ilk karede view.phaseT / decisionLeft
    // duraklatma süresi kadar geriye sıçrar (3D sahne ve karar sayacı bir kare yanlış değer okur)
    this.now += d;
  }
  get paused() {
    return this.pausedAt !== null;
  }

  private started = false;

  /**
   * Kare güncellemesi. Hem motorun kendi rAF döngüsü hem 3D sahnenin kare başı kancası (Scene3D → addEffect) çağırır;
   * aynı kare zaman damgasıyla ikinci çağrı yok sayılır. Böylece sahne her karede motorun O KAREDEKİ durumunu çizer
   * (önceden R3F döngüsü motordan önce çalıştığı için roket bir kare geriden çiziliyordu → basışlarda sabit geç kalma).
   */
  tick(now: number) {
    if (!this.started || this.destroyed || this.pausedAt !== null) return;
    if (now <= this.last) return;
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.update(now, dt);
  }

  start() {
    this.started = true;
    this.last = performance.now();
    this.now = this.last;
    this.phase = 'countdown';
    this.phaseStart = this.last;
    this.countdownN = 4;
    this.rocketY = 0;
    telemetry.active = true;
    telemetry.altitude = 0;
    const loop = (now: number) => {
      if (this.destroyed) return;
      this.tick(now);
      this.raf = requestAnimationFrame(loop);
    };
    this.raf = requestAnimationFrame(loop);
  }

  destroy() {
    this.destroyed = true;
    telemetry.active = false;
    cancelAnimationFrame(this.raf);
    this.a.engineStop();
  }

  /** tek nesne, her okumada yerinde güncellenir (kare döngüsünde tahsis yok) */
  private readonly _view: EngineView = {
    phase: 'countdown',
    phaseT: 0,
    stageIdx: 0,
    passed: 0,
    combo: 0,
    rocketY: 0,
    rocketVy: 0,
    inZone: false,
    thrust: 0,
    countdownN: 4,
    zoneTop: null,
    zoneBot: null,
    failReason: 'late',
    decisionLeft: 0,
    decisionMs: 0,
  };

  get view(): EngineView {
    const st = this.stages[this.stageIdx];
    const showZone = this.phase === 'approach' || this.phase === 'countdown' || this.phase === 'fail';
    const v = this._view;
    v.phase = this.phase;
    v.phaseT = this.now - this.phaseStart;
    v.stageIdx = this.stageIdx;
    v.passed = this.passed;
    v.combo = this.combo;
    v.rocketY = this.rocketY;
    v.rocketVy = this.rocketVy;
    v.inZone = this.inZone;
    v.thrust = this.thrust;
    v.countdownN = this.countdownN;
    v.zoneTop = showZone && st ? this.zoneAt(st.speedMs + st.toleranceMs) : null;
    v.zoneBot = showZone && st ? this.zoneAt(st.speedMs - st.toleranceMs) : null;
    v.failReason = this.failReason;
    v.decisionLeft = Math.max(0, this.decisionDeadline - this.now);
    v.decisionMs = this.decisionMs;
    return v;
  }

  private zoneAt(t: number) {
    // geri sayımda y0 henüz rampadadır (0)
    const y0 = this.phase === 'countdown' ? 0 : this.y0;
    const D = y0 - stopY(this.stageIdx);
    return y0 - D * ease(t / this.stages[this.stageIdx].speedMs);
  }

  private posAt(t: number) {
    const st = this.stages[this.stageIdx];
    const D = this.y0 - stopY(this.stageIdx);
    return this.y0 - D * ease(t / st.speedMs);
  }

  private setPhase(p: Phase, now: number) {
    this.phase = p;
    this.phaseStart = now;
  }

  private beginApproach(now: number) {
    if (this.autopilot) {
      const st = this.stages[this.stageIdx];
      this.autoOffset = (Math.random() * 2 - 1) * st.toleranceMs * (Math.random() < 0.6 ? 0.22 : 0.7);
    }
    this.y0 = this.rocketY;
    this.setPhase('approach', now);
    this.onEvent({ type: 'stage', index: this.stageIdx });
  }

  /** Spacebar – event.timeStamp ile hassas zamanlama */
  press(ts: number = performance.now()) {
    if (this.pausedAt !== null) return;
    // çift basma kilidi: kabul edilen basıştan sonraki 180 ms içinde gelen basışlar yok sayılır
    if (ts - this.lastPressAt < 180) return;
    if (this.phase === 'decision') {
      // süre dolduktan sonra basılan tuş devam ettirmez (kuyrukta bekleyip geç işlense de zaman damgası belirler)
      if (ts > this.decisionDeadline) return;
      this.lastPressAt = ts;
      this.a.uiBlip();
      this.stageIdx++;
      this.beginApproach(performance.now());
      return;
    }
    if (this.phase !== 'approach') return;
    const st = this.stages[this.stageIdx];
    const t = ts - this.phaseStart;
    // <0 erken, >0 geç — ekranın görüntüyü geç göstermesi kadar (offsetMs) düzeltilmiş
    const diff = t - st.speedMs - this.offsetMs;
    const inEff = st.effTol >= 0 && Math.abs(diff - st.shift) <= st.effTol;
    // adil hissettiren geç-basma toleransı (coyote window): görsel sınırı az geçen refleks basışları
    const grace = this.graceFor(st);
    const inGrace = !inEff && grace > 0 && diff > st.toleranceMs && diff <= st.toleranceMs + grace;
    this.lastPressAt = ts;
    if (inEff || inGrace) {
      this.onHit(diff, performance.now());
    } else {
      const reason = Math.abs(diff) <= st.toleranceMs ? 'near' : diff < 0 ? 'early' : 'late';
      this.onFail(reason, diff, performance.now());
    }
  }

  private onHit(diff: number, now: number) {
    const st = this.stages[this.stageIdx];
    const acc = Math.abs(diff) / Math.max(1, st.toleranceMs);
    // isabet kalitesi (yalnızca görsel-işitsel ödül): iç %25 / orta / dış %10
    const grade: HitGrade = acc <= 0.25 ? 'perfect' : acc <= 0.9 ? 'great' : 'close';
    const perfect = grade === 'perfect';
    this.combo += 1; // ardışık geçilen durak serisi
    this.passed = this.stageIdx + 1;
    this.y0 = this.rocketY;
    this.a.hit(perfect, this.stageIdx);
    this.onEvent({ type: 'hit', index: this.stageIdx, perfect, grade, diffMs: diff, combo: this.combo });
    this.setPhase('hit', now);
  }

  private onFail(reason: 'early' | 'late' | 'near', diff: number, now: number) {
    this.failReason = reason;
    this.rocketVy = -120;
    this.combo = 0;
    this.a.engineStop(true);
    this.a.fail();
    this.onEvent({ type: 'fail', index: this.stageIdx, reason, diffMs: diff });
    this.setPhase('fail', now);
  }

  private finish(result: GameResult) {
    if (this.phase === 'done') return;
    this.phase = 'done';
    this.a.engineStop();
    this.onEvent({ type: 'end', result });
  }

  private update(now: number, dt: number) {
    this.now = now;
    const t = now - this.phaseStart;
    const st = this.stages[this.stageIdx];
    let thrust = 0.3;
    this.inZone = false;

    switch (this.phase) {
      case 'countdown': {
        const n = 3 - Math.floor(t / 750);
        if (n !== this.countdownN && n >= 0) {
          this.countdownN = n;
          this.a.countdown(n);
          this.onEvent({ type: 'countdown', n });
          if (n === 0) {
            this.a.engineStart();
            this.a.launch();
          }
        }
        if (n < 0) this.beginApproach(now);
        thrust = n === 0 ? 1 : 0.1;
        break;
      }
      case 'approach': {
        this.rocketY = this.posAt(t);
        thrust = 0.45 + this.stageIdx * 0.08;
        this.inZone = Math.abs(t - st.speedMs) <= st.toleranceMs;
        if (this.autopilot && t >= st.speedMs + this.autoOffset) {
          this.press(this.phaseStart + st.speedMs + this.autoOffset);
          break;
        }
        // geç kalma: ekran gecikmesi telafisi kadar daha beklenir (oyuncu bölgeyi ekranda o kadar geç görür)
        const late = t - st.speedMs - this.offsetMs;
        // + AUTO_LATE_SLACK_MS: yoğun bir karenin arkasında kuyrukta bekleyen, zamanında basılmış bir tuş (e.timeStamp
        // sınırın içinde) otomatik "geç kaldın"dan önce işlensin. Basışın kendisi yine kendi zaman damgasıyla değerlendirilir;
        // bu yalnızca hiç basılmadığında başarısızlığın ~3 kare sonra gösterilmesi demektir.
        if (late > st.toleranceMs + this.graceFor(st) + AUTO_LATE_SLACK_MS) this.onFail('late', late, now);
        if (this.stageIdx >= 5) {
          const interval = this.stageIdx === 7 ? 520 : 720;
          if (now - this.lastBeat > interval) {
            this.lastBeat = now;
            this.a.heartbeat();
          }
        }
        break;
      }
      case 'hit': {
        const u = Math.min(1, t / 650);
        const target = stopY(this.stageIdx);
        this.rocketY = this.y0 + (target - this.y0) * (1 - Math.pow(1 - u, 3));
        thrust = 1;
        if (u >= 1) {
          if (this.stageIdx >= this.stages.length - 1) {
            this.setPhase('summit', now);
            this.y0 = this.rocketY;
            this.rocketVy = 0;
            this.a.fanfare(true);
            this.onEvent({ type: 'summit' });
          } else if (this.mode === 'risk') {
            this.decisionDeadline = now + this.decisionMs;
            this.setPhase('decision', now);
            this.onEvent({ type: 'decision', index: this.stageIdx, deadline: this.decisionDeadline });
          } else {
            this.stageIdx++;
            this.beginApproach(now);
          }
        }
        break;
      }
      case 'decision': {
        this.rocketY = stopY(this.stageIdx) + Math.sin(t / 180) * 6;
        thrust = 0.35;
        const remain = this.decisionDeadline - now;
        if (Math.ceil(remain / 1000) !== this.lastTick) {
          this.lastTick = Math.ceil(remain / 1000);
          this.a.tick();
        }
        // otomatik "ödülü al" da AUTO_LATE_SLACK_MS bekler: süre dolmadan basılmış ama geç işlenen tuş kaybolmasın
        if (remain <= -AUTO_LATE_SLACK_MS) this.finish({ passed: this.passed, failedAt: null, cashedOut: true, summit: false });
        break;
      }
      case 'fail': {
        // paraşüt: yavaşla ve süzül
        const chute = Math.max(0, Math.min(1, (t - 250) / 450));
        this.rocketVy += chute > 0 ? (60 - this.rocketVy) * Math.min(1, dt * 5) : 600 * dt;
        this.rocketY += this.rocketVy * dt;
        thrust = 0;
        if (t > 2000) this.finish({ passed: this.passed, failedAt: this.stageIdx + 1, cashedOut: false, summit: false });
        break;
      }
      case 'summit': {
        this.rocketVy -= 2400 * dt;
        this.rocketY += this.rocketVy * dt;
        thrust = 1.2;
        if (t > 3600) this.finish({ passed: this.passed, failedAt: null, cashedOut: false, summit: true });
        break;
      }
      default:
        thrust = 0;
        break;
    }

    this.thrust = thrust;
    telemetry.altitude = Math.max(0, Math.min(1, -this.rocketY / (GAP * this.stages.length)));
    // ses: itki + irtifa ile açılan motor filtresi; yaklaşırken radar kilit tıkırtısı (yalnızca ses, zamanlamaya etkisi yok)
    const proximity = this.phase === 'approach' && st ? t / st.speedMs : 0;
    // kritik duraklar (7 & 8): yükselen gerilim tonu (riser) — yalnızca yaklaşırken
    const critical = this.phase === 'approach' && this.stageIdx >= 6 ? (this.stageIdx >= 7 ? 1 : 0.75) : 0;
    this.a.engineIntensity(thrust, telemetry.altitude, proximity, critical);
  }
}
