import type { Settings } from '../lib/types';
import { sceneBus } from './bus';
import { GameEngine, type StageRuntime } from './engine';

/**
 * Bekleme ekranı şovu: otopilotlu, sessiz demo uçuşu.
 * - Gerçek oyun motorunu kullanır ama stok/log/hak tüketmez; olaylar yalnızca 3D sahneye (sceneBus) gider.
 * - Uçuş bitince kısa bir duraklama → roket rampaya döner → yeniden başlar (döngü).
 * - stop() senkron çalışır: oyuncu SPACE'e bastığı anda demo sahneden silinir (sıfır gecikmeli devralma).
 */
const START_DELAY = 3000; // bekleme ekranına geçtikten sonra
const HOLD_AFTER_END = 3500; // zirve / iniş sonrası sahnede kalma
const PAD_PAUSE = 2500; // rampada bekleme, sonra tekrar

let engine: GameEngine | null = null;
let timer: number | null = null;
let onChange: ((on: boolean) => void) | null = null;
// ESC menüsü: duraklatılmışken süresi dolan adım bekletilir, devam edilince çalışır
let paused = false;
let pending: (() => void) | null = null;

function clearTimer() {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  pending = null;
}

/** duraklatmaya duyarlı zamanlayıcı */
function later(fn: () => void, ms: number) {
  timer = window.setTimeout(() => {
    timer = null;
    if (paused) pending = fn;
    else fn();
  }, ms);
}

function detach() {
  if (engine) {
    engine.destroy();
    if (sceneBus.engine === engine) {
      sceneBus.engine = null;
      sceneBus.runtime = null;
    }
  }
  engine = null;
  sceneBus.demo = false;
}

function demoStages(s: Settings): StageRuntime[] {
  // gösterim amaçlı: görünen hedef = gerçek hedef (micro-slip / stok engeli yok)
  return s.stages.map((st) => ({
    label: st.prize,
    icon: st.icon,
    speedMs: st.speedMs,
    toleranceMs: st.toleranceMs,
    effTol: st.toleranceMs,
    shift: 0,
    soldOut: false,
  }));
}

function launch(s: Settings) {
  clearTimer();
  detach();
  // gerçek bir oyun sahneyi kullanıyorsa demo başlamaz
  if (sceneBus.engine) return;
  const stages = demoStages(s);
  const eng = new GameEngine(
    stages,
    'safe',
    s.decisionMs,
    (e) => {
      if (engine !== eng) return;
      sceneBus.emit(e);
      if (e.type === 'end') {
        later(() => {
          detach();
          onChange?.(false);
          later(() => launch(s), PAD_PAUSE);
        }, HOLD_AFTER_END);
      }
    },
    0,
    { silent: true, autopilot: true },
  );
  engine = eng;
  sceneBus.engine = eng;
  sceneBus.runtime = stages;
  sceneBus.demo = true;
  eng.start();
  if (paused) eng.pause();
  onChange?.(true);
  // klavye odağı kiosk penceresinde kalsın (SPACE / ESC kaybolmasın)
  window.focus();
}

export const demoFlight = {
  /** bekleme ekranı açıldı: START_DELAY sonra demo başlar */
  schedule(s: Settings, cb: (on: boolean) => void) {
    onChange = cb;
    clearTimer();
    if (!engine) later(() => launch(s), START_DELAY);
  },
  /** ESC menüsü: demo uçuşunu ve zamanlayıcılarını dondur */
  pause() {
    paused = true;
    engine?.pause();
  },
  /** kaldığı yerden devam */
  resume() {
    paused = false;
    engine?.resume();
    const fn = pending;
    pending = null;
    fn?.();
  },
  /** anında durdur (SPACE, ekran değişimi, yönetici paneli) */
  stop() {
    clearTimer();
    const was = !!engine;
    detach();
    if (was) onChange?.(false);
  },
  get active() {
    return !!engine;
  },
};
