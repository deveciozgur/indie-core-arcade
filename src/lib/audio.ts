/**
 * Prosedürel (tamamen sentezlenmiş) arcade ses motoru — Web Audio API.
 * Harici ses dosyası YOK: osilatörler, BiquadFilter'lar, beyaz/pembe gürültü ve dinamik işlemcilerle üretilir.
 *
 * Sinyal zinciri:
 *   kaynaklar ─┬─ sfxBus ───────────────┐
 *              ├─ engineBus ────────────┤→ preGain → glue compressor → brickwall limiter → mute → master volume → hoparlör
 *              └─ ambientBus (+ yankı) ─┘
 */

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Hz
// Durak başına pentatonik tırmanış: C4 D4 E4 G4 A4 C5 D5 | zirve: C6 akoru
const HIT_SCALE = [60, 62, 64, 67, 69, 72, 74];
const SUMMIT_CHORD = [84, 88, 91, 96]; // C6 E6 G6 C7

type Listener = () => void;

class AudioEngine {
  private ctx: AudioContext | null = null;
  private masterVol: GainNode | null = null;
  private muteGain: GainNode | null = null;
  private sfx: GainNode | null = null;
  private engineBus: GainNode | null = null;
  private ambient: GainNode | null = null;
  private echoIn: GainNode | null = null;
  private white: AudioBuffer | null = null;
  private pink: AudioBuffer | null = null;
  private engine: {
    noise: AudioBufferSourceNode;
    lp: BiquadFilterNode;
    gain: GainNode;
    osc: OscillatorNode;
    osc2: OscillatorNode;
    oscGain: GainNode;
    hiss: BiquadFilterNode;
    hissGain: GainNode;
    drone: OscillatorNode;
    drone2: OscillatorNode;
    droneF: BiquadFilterNode;
    droneGain: GainNode;
    /** Durak 7–8 "riser": hedefe yaklaştıkça perdesi tırmanan gerilim tonu + hava süpürmesi */
    riser: OscillatorNode;
    riser2: OscillatorNode;
    riserF: BiquadFilterNode;
    riserGain: GainNode;
    riserAir: BiquadFilterNode;
    riserAirGain: GainNode;
  } | null = null;
  private volume = 0.8;
  private muted = false;
  private attractOn = false;
  private attractTimer: number | null = null;
  private nextLockTick = 0;
  private listeners = new Set<Listener>();

  constructor() {
    try {
      this.muted = localStorage.getItem('ic-launchpad-muted') === '1';
    } catch {
      /* yoksay */
    }
  }

  // ------------------------------------------------------------------ kurulum
  /** Kullanıcının ilk tuş/tık etkileşiminde çağrılır (tarayıcı autoplay koruması) */
  unlock() {
    if (!this.ctx) this.build();
    if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume();
  }

  get ready() {
    return !!this.ctx && this.ctx.state === 'running';
  }

  private build() {
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx({ latencyHint: 'interactive' });
    this.ctx = ctx;

    // master: yapıştırıcı kompresör → tuğla duvar limiter → mute → ses seviyesi
    const pre = ctx.createGain();
    pre.gain.value = 0.9;
    const glue = ctx.createDynamicsCompressor();
    glue.threshold.value = -18;
    glue.knee.value = 8;
    glue.ratio.value = 3.5;
    glue.attack.value = 0.006;
    glue.release.value = 0.2;
    const limiter = ctx.createDynamicsCompressor();
    limiter.threshold.value = -3;
    limiter.knee.value = 0;
    limiter.ratio.value = 20;
    limiter.attack.value = 0.001;
    limiter.release.value = 0.08;
    this.muteGain = ctx.createGain();
    this.muteGain.gain.value = this.muted || this.paused ? 0 : 1;
    this.masterVol = ctx.createGain();
    this.masterVol.gain.value = this.volume;
    pre.connect(glue).connect(limiter).connect(this.muteGain).connect(this.masterVol).connect(ctx.destination);

    this.sfx = ctx.createGain();
    this.sfx.connect(pre);
    this.engineBus = ctx.createGain();
    this.engineBus.gain.value = 0.9;
    this.engineBus.connect(pre);
    this.ambient = ctx.createGain();
    this.ambient.gain.value = 0.55;
    this.ambient.connect(pre);

    // kristal yankı (feedback delay + yüksek geçiren) — sonar ping ve zil kuyrukları için
    this.echoIn = ctx.createGain();
    const delay = ctx.createDelay(1.5);
    delay.delayTime.value = 0.32;
    const fb = ctx.createGain();
    fb.gain.value = 0.38;
    const tone = ctx.createBiquadFilter();
    tone.type = 'highpass';
    tone.frequency.value = 600;
    this.echoIn.connect(delay);
    delay.connect(tone).connect(fb).connect(delay);
    tone.connect(this.ambient);

    // gürültü tamponları: beyaz + pembe (Paul Kellet filtresi)
    const len = ctx.sampleRate * 2;
    this.white = ctx.createBuffer(1, len, ctx.sampleRate);
    this.pink = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = this.white.getChannelData(0);
    const p = this.pink.getChannelData(0);
    let b0 = 0,
      b1 = 0,
      b2 = 0,
      b3 = 0,
      b4 = 0,
      b5 = 0,
      b6 = 0;
    for (let i = 0; i < len; i++) {
      const x = Math.random() * 2 - 1;
      w[i] = x;
      b0 = 0.99886 * b0 + x * 0.0555179;
      b1 = 0.99332 * b1 + x * 0.0750759;
      b2 = 0.969 * b2 + x * 0.153852;
      b3 = 0.8665 * b3 + x * 0.3104856;
      b4 = 0.55 * b4 + x * 0.5329522;
      b5 = -0.7616 * b5 - x * 0.016898;
      p[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + x * 0.5362) * 0.11;
      b6 = x * 0.115926;
    }
    if (this.attractOn) this.startAttractTimer();
  }

  // ------------------------------------------------------------------ kontroller
  setVolume(v: number) {
    this.volume = Math.max(0, Math.min(1, v));
    if (this.masterVol && this.ctx) this.masterVol.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.05);
  }

  isMuted() {
    return this.muted;
  }

  setMuted(m: boolean) {
    this.muted = m;
    try {
      localStorage.setItem('ic-launchpad-muted', m ? '1' : '0');
    } catch {
      /* yoksay */
    }
    this.applyGate();
    for (const l of this.listeners) l();
  }

  /** ESC menüsü: tüm sesler geçici olarak susar (kullanıcının ses ayarı değişmez) */
  private paused = false;
  setPaused(p: boolean) {
    this.paused = p;
    this.applyGate();
  }

  private applyGate() {
    if (this.muteGain && this.ctx) this.muteGain.gain.setTargetAtTime(this.muted || this.paused ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  toggleMute() {
    this.setMuted(!this.muted);
  }

  subscribe(l: Listener) {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  }

  // ------------------------------------------------------------------ yapı taşları
  private get t() {
    return this.ctx!.currentTime;
  }
  private get ok() {
    return !!this.ctx && !!this.sfx;
  }

  /** ADSR zarflı osilatör */
  private voice(o: { f: number; f2?: number; type?: OscillatorType; dur: number; vol: number; at?: number; attack?: number; detune?: number; dest?: AudioNode; lp?: number; lpTo?: number; echo?: number }) {
    if (!this.ok) return;
    const ctx = this.ctx!;
    const t0 = this.t + (o.at ?? 0);
    const osc = ctx.createOscillator();
    osc.type = o.type ?? 'sine';
    osc.frequency.setValueAtTime(o.f, t0);
    if (o.f2) osc.frequency.exponentialRampToValueAtTime(Math.max(1, o.f2), t0 + o.dur);
    if (o.detune) osc.detune.value = o.detune;
    const g = ctx.createGain();
    const atk = o.attack ?? 0.004;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    let node: AudioNode = osc;
    if (o.lp) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.setValueAtTime(o.lp, t0);
      if (o.lpTo) f.frequency.exponentialRampToValueAtTime(o.lpTo, t0 + o.dur);
      f.Q.value = 0.8;
      node.connect(f);
      node = f;
    }
    node.connect(g);
    g.connect(o.dest ?? this.sfx!);
    let send: GainNode | null = null;
    if (o.echo && this.echoIn) {
      send = ctx.createGain();
      send.gain.value = o.echo;
      g.connect(send).connect(this.echoIn);
    }
    // çalma bitince tüm düğümleri grafikten ayır (saatlerce çalışmada birikme olmasın)
    osc.onended = () => {
      osc.disconnect();
      if (node !== osc) node.disconnect();
      g.disconnect();
      send?.disconnect();
    };
    osc.start(t0);
    osc.stop(t0 + o.dur + 0.05);
  }

  /** Filtrelenmiş gürültü patlaması */
  private noise(o: { dur: number; vol: number; at?: number; pink?: boolean; type?: BiquadFilterType; f: number; f2?: number; q?: number; attack?: number; dest?: AudioNode }) {
    if (!this.ok) return;
    const ctx = this.ctx!;
    const t0 = this.t + (o.at ?? 0);
    const src = ctx.createBufferSource();
    src.buffer = o.pink ? this.pink : this.white;
    const f = ctx.createBiquadFilter();
    f.type = o.type ?? 'lowpass';
    f.frequency.setValueAtTime(o.f, t0);
    if (o.f2) f.frequency.exponentialRampToValueAtTime(o.f2, t0 + o.dur);
    f.Q.value = o.q ?? 0.7;
    const g = ctx.createGain();
    const atk = o.attack ?? 0.005;
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(o.vol, t0 + atk);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + o.dur);
    src.connect(f).connect(g).connect(o.dest ?? this.sfx!);
    src.onended = () => {
      src.disconnect();
      f.disconnect();
      g.disconnect();
    };
    src.start(t0, Math.random() * 1.2);
    src.stop(t0 + o.dur + 0.05);
  }

  /** Kristal arcade zili: temel + parlak kısmi tonlar + yankı */
  private chime(freq: number, vol: number, at = 0, long = 1) {
    this.voice({ f: freq, type: 'triangle', dur: 0.9 * long, vol: vol, at, echo: 0.25 });
    this.voice({ f: freq * 2, type: 'sine', dur: 0.6 * long, vol: vol * 0.5, at, echo: 0.2 });
    this.voice({ f: freq * 3.01, type: 'sine', dur: 0.35 * long, vol: vol * 0.22, at });
    this.voice({ f: freq * 4.2, type: 'sine', dur: 0.18, vol: vol * 0.12, at });
  }

  // ------------------------------------------------------------------ UI
  uiBlip() {
    this.voice({ f: 880, type: 'square', dur: 0.06, vol: 0.08, lp: 3000 });
    this.voice({ f: 1320, type: 'square', dur: 0.08, vol: 0.07, at: 0.05, lp: 3000 });
  }

  tick() {
    this.voice({ f: 1700, type: 'square', dur: 0.03, vol: 0.06, lp: 4000 });
  }

  // ------------------------------------------------------------------ geri sayım & ateşleme
  /** n: 3,2,1 → 220/330/440 Hz sinematik darbe · 0 → ATEŞLE vuruşu */
  countdown(n: number) {
    if (n > 0) {
      const f = n === 3 ? 220 : n === 2 ? 330 : 440;
      // tok gövde: sinüs + kare (filtreli) + kısa vuruş gürültüsü
      this.voice({ f, f2: f * 0.98, type: 'sine', dur: 0.45, vol: 0.38 });
      this.voice({ f: f / 2, type: 'square', dur: 0.3, vol: 0.12, lp: 900, lpTo: 200 });
      this.voice({ f: f * 2, type: 'triangle', dur: 0.2, vol: 0.1, echo: 0.15 });
      this.noise({ dur: 0.07, vol: 0.18, type: 'bandpass', f: 2400, q: 1.2 });
    } else {
      this.voice({ f: 880, type: 'sawtooth', dur: 0.25, vol: 0.12, lp: 3200, lpTo: 900 });
      this.voice({ f: 660, type: 'square', dur: 0.25, vol: 0.08, lp: 2000 });
    }
  }

  /** Kalkış kükremesi: pembe gürültü patlaması + derin bas düşüşü */
  launch() {
    this.noise({ dur: 1.6, vol: 0.7, pink: true, type: 'lowpass', f: 300, f2: 4200, attack: 0.02 });
    this.noise({ dur: 0.9, vol: 0.35, pink: true, type: 'bandpass', f: 900, f2: 180, q: 0.9 });
    this.voice({ f: 120, f2: 32, type: 'sine', dur: 1.3, vol: 0.65 }); // sub-bass drop
    this.voice({ f: 60, f2: 28, type: 'triangle', dur: 1.1, vol: 0.35 });
    this.noise({ dur: 0.12, vol: 0.4, type: 'highpass', f: 3000 });
  }

  // ------------------------------------------------------------------ sürekli motor
  engineStart() {
    if (!this.ok || this.engine) return;
    const ctx = this.ctx!;
    const t = this.t;
    const noise = ctx.createBufferSource();
    noise.buffer = this.pink;
    noise.loop = true;
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 260;
    lp.Q.value = 1.6;
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.5, t + 0.35);
    const osc = ctx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 42;
    const osc2 = ctx.createOscillator();
    osc2.type = 'sawtooth';
    osc2.frequency.value = 42.7; // hafif detune → dolgun uğultu
    const oscGain = ctx.createGain();
    oscGain.gain.value = 0.05;
    const oscLp = ctx.createBiquadFilter();
    oscLp.type = 'lowpass';
    oscLp.frequency.value = 400;
    // plazma tıslaması (üst bant)
    const hiss = ctx.createBiquadFilter();
    hiss.type = 'bandpass';
    hiss.frequency.value = 3500;
    hiss.Q.value = 0.6;
    const hissGain = ctx.createGain();
    hissGain.gain.value = 0.0001;
    noise.connect(lp).connect(gain).connect(this.engineBus!);
    noise.connect(hiss).connect(hissGain).connect(this.engineBus!);
    osc.connect(oscLp);
    osc2.connect(oscLp);
    oscLp.connect(oscGain).connect(this.engineBus!);
    // gerilim pedi: beşli aralıklı iki testere, dar bant geçiren (Durak 4+ ve yaklaşırken sıkılaşır)
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    drone.frequency.value = 110;
    const drone2 = ctx.createOscillator();
    drone2.type = 'sawtooth';
    drone2.frequency.value = 164.8;
    const droneF = ctx.createBiquadFilter();
    droneF.type = 'bandpass';
    droneF.frequency.value = 500;
    droneF.Q.value = 2;
    const droneGain = ctx.createGain();
    droneGain.gain.value = 0.0001;
    drone.connect(droneF);
    drone2.connect(droneF);
    droneF.connect(droneGain).connect(this.engineBus!);
    // kritik durak riser'ı: oktav aralıklı iki testere (dar bant) + yükselen bant geçirgen hava (motor gürültüsünden beslenir)
    const riser = ctx.createOscillator();
    riser.type = 'sawtooth';
    riser.frequency.value = 220;
    const riser2 = ctx.createOscillator();
    riser2.type = 'sawtooth';
    riser2.frequency.value = 441;
    const riserF = ctx.createBiquadFilter();
    riserF.type = 'bandpass';
    riserF.frequency.value = 700;
    riserF.Q.value = 4;
    const riserGain = ctx.createGain();
    riserGain.gain.value = 0.0001;
    riser.connect(riserF);
    riser2.connect(riserF);
    riserF.connect(riserGain).connect(this.engineBus!);
    const riserAir = ctx.createBiquadFilter();
    riserAir.type = 'bandpass';
    riserAir.frequency.value = 900;
    riserAir.Q.value = 3;
    const riserAirGain = ctx.createGain();
    riserAirGain.gain.value = 0.0001;
    noise.connect(riserAir).connect(riserAirGain).connect(this.engineBus!);
    noise.start();
    osc.start();
    osc2.start();
    drone.start();
    drone2.start();
    riser.start();
    riser2.start();
    this.engine = { noise, lp, gain, osc, osc2, oscGain, hiss, hissGain, drone, drone2, droneF, droneGain, riser, riser2, riserF, riserGain, riserAir, riserAirGain };
    this.nextLockTick = 0;
  }

  /**
   * Her karede: thrust 0..1.2, altitude 0..1, proximity 0..1 (sonraki kapıya zaman oranı),
   * critical 0..1 (Durak 7: 0.75 · Durak 8: 1 — yalnızca yaklaşırken; diğer anlarda 0).
   * Low-pass kesim frekansı hız + irtifa ile açılır; yaklaşırken radar kilit tıkırtısı hızlanır;
   * kritik duraklarda riser perdesi ~1,5 oktav tırmanır, vuruş / yanma anında keskin biçimde kesilir.
   */
  engineIntensity(thrust: number, altitude = 0, proximity = 0, critical = 0) {
    if (!this.ctx) return;
    const t = this.t;
    const e = this.engine;
    if (e) {
      const th = Math.min(1.2, thrust);
      e.lp.frequency.setTargetAtTime(220 + th * 900 + altitude * 1800, t, 0.08);
      e.gain.gain.setTargetAtTime(0.18 + th * 0.32, t, 0.08);
      e.osc.frequency.setTargetAtTime(38 + th * 30 + altitude * 25, t, 0.1);
      e.osc2.frequency.setTargetAtTime(38.7 + th * 30 + altitude * 25, t, 0.1);
      e.oscGain.gain.setTargetAtTime(0.035 + th * 0.04, t, 0.1);
      e.hissGain.gain.setTargetAtTime(0.0001 + th * 0.05 * (0.4 + altitude), t, 0.1);
      // gerilim: Durak 4'ten (irtifa ≈ 0.375) itibaren, hedefe yaklaşırken artar; filtre daralır, perde hafif yükselir
      const tension = Math.max(0, Math.min(1, (altitude - 0.3) / 0.55)) * (0.35 + 0.65 * Math.min(1, proximity));
      e.droneGain.gain.setTargetAtTime(0.0001 + tension * 0.07, t, 0.12);
      e.droneF.Q.setTargetAtTime(2 + tension * 9, t, 0.12);
      e.droneF.frequency.setTargetAtTime(420 + tension * 900, t, 0.12);
      e.drone.frequency.setTargetAtTime(110 * (1 + tension * 0.06), t, 0.2);
      e.drone2.frequency.setTargetAtTime(164.8 * (1 + tension * 0.06), t, 0.2);
      // riser: kritik durakta yaklaşma ilerledikçe perde ve parlaklık tırmanır; kritik değilse hızla susar
      const p = Math.max(0, Math.min(1, proximity));
      const rise = critical > 0 ? critical : 0;
      const pitch = 196 * Math.pow(2, p * 1.5);
      e.riser.frequency.setTargetAtTime(pitch, t, 0.06);
      e.riser2.frequency.setTargetAtTime(pitch * 2.004, t, 0.06);
      e.riserF.frequency.setTargetAtTime(600 + p * 3400, t, 0.06);
      e.riserGain.gain.setTargetAtTime(0.0001 + rise * (0.012 + 0.05 * p * p), t, rise > 0 ? 0.08 : 0.025);
      e.riserAir.frequency.setTargetAtTime(700 + p * 5200, t, 0.06);
      e.riserAirGain.gain.setTargetAtTime(0.0001 + rise * 0.09 * p * p, t, rise > 0 ? 0.08 : 0.025);
    }
    // radar kilitleme tıkırtısı
    if (proximity > 0.35 && proximity < 1.05) {
      const p = (proximity - 0.35) / 0.65;
      const interval = 0.3 - p * 0.24; // 300 ms → 60 ms
      if (t >= this.nextLockTick) {
        this.nextLockTick = t + interval;
        const f = 1800 + p * 1400;
        this.voice({ f, type: 'square', dur: 0.025, vol: 0.045 + p * 0.04, lp: 6000 });
        this.voice({ f: f * 1.5, type: 'sine', dur: 0.02, vol: 0.02 + p * 0.02 });
      }
    } else {
      this.nextLockTick = 0;
    }
  }

  engineStop(sputter = false) {
    if (!this.engine || !this.ctx) return;
    const e = this.engine;
    const t = this.t;
    if (sputter) {
      for (let i = 0; i < 7; i++) e.gain.gain.setValueAtTime(i % 2 ? 0.04 : 0.45, t + i * 0.06);
      e.gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.7);
      e.lp.frequency.setTargetAtTime(120, t + 0.1, 0.15);
    } else {
      e.gain.gain.setTargetAtTime(0.0001, t, 0.15);
    }
    e.oscGain.gain.setTargetAtTime(0.0001, t, 0.12);
    e.hissGain.gain.setTargetAtTime(0.0001, t, 0.05);
    e.droneGain.gain.setTargetAtTime(0.0001, t, 0.06);
    e.riserGain.gain.setTargetAtTime(0.0001, t, 0.03);
    e.riserAirGain.gain.setTargetAtTime(0.0001, t, 0.03);
    e.drone.stop(t + 1);
    e.drone2.stop(t + 1);
    e.riser.stop(t + 1);
    e.riser2.stop(t + 1);
    e.noise.stop(t + 1);
    e.osc.stop(t + 1);
    e.osc2.stop(t + 1);
    e.noise.onended = () => {
      for (const n of [e.noise, e.lp, e.gain, e.osc, e.osc2, e.oscGain, e.hiss, e.hissGain, e.drone, e.drone2, e.droneF, e.droneGain, e.riser, e.riser2, e.riserF, e.riserGain, e.riserAir, e.riserAirGain]) n.disconnect();
    };
    this.engine = null;
  }

  heartbeat() {
    this.voice({ f: 68, f2: 40, type: 'sine', dur: 0.14, vol: 0.5 });
    this.voice({ f: 62, f2: 38, type: 'sine', dur: 0.14, vol: 0.36, at: 0.18 });
  }

  // ------------------------------------------------------------------ vuruş / yanma
  /** Başarılı vuruş: her durakta pentatonik skalada bir üst nota; zirvede C6 akoru */
  hit(perfect: boolean, stageIdx: number) {
    const top = stageIdx >= HIT_SCALE.length;
    if (top) {
      SUMMIT_CHORD.forEach((n, i) => this.chime(NOTE(n), 0.16, i * 0.025, 1.6));
    } else {
      const f = NOTE(HIT_SCALE[stageIdx]);
      this.chime(f, 0.26);
      // power-up süpürmesi: oktav yukarı arpej
      this.voice({ f: f * 1.5, type: 'square', dur: 0.12, vol: 0.06, at: 0.05, lp: 4000 });
      this.voice({ f: f * 2, type: 'square', dur: 0.16, vol: 0.06, at: 0.1, lp: 4500, echo: 0.2 });
    }
    if (perfect) {
      this.chime(NOTE((top ? 96 : HIT_SCALE[stageIdx] + 24)), 0.08, 0.12, 0.8); // mükemmel parıltısı
      this.noise({ dur: 0.25, vol: 0.12, type: 'highpass', f: 7000, at: 0.02 });
    }
    this.noise({ dur: 0.35, vol: 0.18, type: 'bandpass', f: 600, f2: 3200, q: 0.8 }); // whoosh
  }

  /** Yanma: komik ama tok güç kesilmesi + paraşüt açılışında hava "puf"u */
  fail() {
    this.voice({ f: 330, f2: 55, type: 'sawtooth', dur: 0.75, vol: 0.22, lp: 2200, lpTo: 180 });
    this.voice({ f: 165, f2: 40, type: 'square', dur: 0.7, vol: 0.12, lp: 900, lpTo: 120 });
    this.voice({ f: 90, f2: 35, type: 'sine', dur: 0.6, vol: 0.35 });
    // paraşüt (~0.45 sn, görsel açılışla eş zamanlı): kumaş "puf" + hava süpürmesi
    this.noise({ dur: 0.32, vol: 0.45, pink: true, type: 'bandpass', f: 380, f2: 1400, q: 1.1, at: 0.45, attack: 0.01 });
    this.noise({ dur: 0.6, vol: 0.18, type: 'bandpass', f: 1800, f2: 500, q: 0.7, at: 0.5 });
    this.voice({ f: 200, f2: 120, type: 'sine', dur: 0.18, vol: 0.18, at: 0.45 });
  }

  // ------------------------------------------------------------------ ödül
  /** big=false: 3 notalı neşeli kutlama · big=true: PS5 zirvesi — polifonik synth fanfarı + havai fişek */
  fanfare(big = false) {
    if (!this.ok) return;
    if (!big) {
      [72, 76, 79].forEach((n, i) => {
        this.voice({ f: NOTE(n), type: 'square', dur: i === 2 ? 0.55 : 0.16, vol: 0.1, at: i * 0.12, lp: 3500 });
        this.chime(NOTE(n), 0.1, i * 0.12, i === 2 ? 1.2 : 0.5);
      });
      this.voice({ f: NOTE(48), type: 'triangle', dur: 0.6, vol: 0.18, at: 0.24 });
      return;
    }
    // akor ilerleyişi C – F – G – C (bakır benzeri detune saw + açılan filtre)
    const prog = [
      [60, 64, 67, 72],
      [65, 69, 72, 77],
      [67, 71, 74, 79],
      [72, 76, 79, 84, 88],
    ];
    prog.forEach((ch, k) => {
      const at = k * 0.42;
      const dur = k === 3 ? 2.2 : 0.5;
      ch.forEach((n) => {
        this.voice({ f: NOTE(n), type: 'sawtooth', dur, vol: 0.05, at, attack: 0.03, detune: -7, lp: 900, lpTo: 4200 });
        this.voice({ f: NOTE(n), type: 'sawtooth', dur, vol: 0.05, at, attack: 0.03, detune: 7, lp: 900, lpTo: 4200 });
      });
      this.voice({ f: NOTE(ch[0] - 24), type: 'triangle', dur: dur + 0.1, vol: 0.22, at });
      this.noise({ dur: 0.12, vol: 0.2, type: 'lowpass', f: 400, at }); // davul vuruşu
    });
    // tepe melodisi
    [79, 84, 88, 91, 96].forEach((n, i) => this.chime(NOTE(n), 0.11, 1.26 + i * 0.09, 1.4));
    // havai fişekler: ıslık + patlama + konfeti çatırtısı
    for (let k = 0; k < 6; k++) {
      const at = 1.0 + k * 0.38 + Math.random() * 0.15;
      this.voice({ f: 900 + Math.random() * 500, f2: 2600 + Math.random() * 900, type: 'sine', dur: 0.32, vol: 0.05, at });
      this.noise({ dur: 0.5, vol: 0.32, type: 'lowpass', f: 1800, f2: 200, at: at + 0.32 });
      for (let c = 0; c < 10; c++) this.noise({ dur: 0.03, vol: 0.12 + Math.random() * 0.1, type: 'highpass', f: 4000 + Math.random() * 4000, at: at + 0.38 + c * 0.03 + Math.random() * 0.05 });
    }
  }

  consolation() {
    [67, 64, 67, 72].forEach((n, i) => this.voice({ f: NOTE(n), type: 'triangle', dur: 0.24, vol: 0.16, at: i * 0.13, echo: 0.1 }));
  }

  // ------------------------------------------------------------------ bekleme modu
  /** Bekleme ekranı: 4 sn'de bir nefes alan sub-bass uzay uğultusu + kristal sonar "ping" */
  setAttract(on: boolean) {
    this.attractOn = on;
    if (on) this.startAttractTimer();
    else if (this.attractTimer !== null) {
      clearInterval(this.attractTimer);
      this.attractTimer = null;
    }
  }

  private startAttractTimer() {
    if (this.attractTimer !== null || !this.ctx) return;
    this.attractPulse();
    this.attractTimer = window.setInterval(() => this.attractPulse(), 4000);
  }

  private attractPulse() {
    if (!this.ok || !this.attractOn || this.ctx!.state !== 'running') return;
    const ctx = this.ctx!;
    const t0 = this.t;
    // sub-bass nefes: 3.6 sn yumuşak şişip sönen 46 Hz + 69 Hz
    for (const [f, v] of [
      [46, 0.22],
      [69, 0.08],
    ] as const) {
      const o = ctx.createOscillator();
      o.type = 'sine';
      o.frequency.value = f;
      const g = ctx.createGain();
      g.gain.setValueAtTime(0.0001, t0);
      g.gain.exponentialRampToValueAtTime(v, t0 + 1.6);
      g.gain.exponentialRampToValueAtTime(0.0001, t0 + 3.6);
      o.connect(g).connect(this.ambient!);
      o.onended = () => {
        o.disconnect();
        g.disconnect();
      };
      o.start(t0);
      o.stop(t0 + 3.7);
    }
    // uzay doku (çok kısık pembe gürültü süpürmesi)
    this.noise({ dur: 3.4, vol: 0.03, pink: true, type: 'bandpass', f: 300, f2: 900, q: 0.6, attack: 1.4, dest: this.ambient! });
    // kristal sonar ping + yankı
    this.voice({ f: NOTE(91), type: 'sine', dur: 1.1, vol: 0.07, at: 1.4, dest: this.ambient!, echo: 0.6 });
    this.voice({ f: NOTE(91) * 2.01, type: 'sine', dur: 0.5, vol: 0.02, at: 1.4, dest: this.ambient!, echo: 0.4 });
  }
}

export const audio = new AudioEngine();
