import type { EngineEvent, GameEngine, StageRuntime } from './engine';

/** Motor olaylarına ek olarak yalnızca 3D sahneye giden gösteri olayları */
export type SceneEvent = EngineEvent | { type: 'firework'; x: number; y: number; z: number };

type Listener = (e: SceneEvent) => void;

/** HUD (React) ile 3D sahne arasında paylaşılan aktif oyun + efekt olay yolu */
export const sceneBus = {
  engine: null as GameEngine | null,
  runtime: null as StageRuntime[] | null,
  /** bekleme ekranı otomatik demo uçuşu aktif (kamera sinematik, HUD efektleri sessiz) */
  demo: false,
  /** Şampiyon kutlama ekranı açık (altın hale, konfeti yağmuru, havai fişek) */
  champion: false,
  /** ESC duraklatma menüsü açık (3D döngü ve gösteri olayları durur) */
  paused: false,
  listeners: new Set<Listener>(),
  emit(e: SceneEvent) {
    for (const l of this.listeners) l(e);
  },
  on(l: Listener) {
    this.listeners.add(l);
    return () => {
      this.listeners.delete(l);
    };
  },
};
