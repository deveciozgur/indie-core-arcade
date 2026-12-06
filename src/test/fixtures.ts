import { DEFAULT_SETTINGS } from '../lib/defaults';
import type { PlayLog, Settings, StageConfig } from '../lib/types';

/** Varsayılan ayarların derin kopyası; durak alanları `stages` ile (durak no → alanlar) değiştirilebilir */
export function makeSettings(over: Partial<Settings> = {}, stages: Record<number, Partial<StageConfig>> = {}): Settings {
  const s: Settings = JSON.parse(JSON.stringify(DEFAULT_SETTINGS));
  Object.assign(s, over);
  for (const [no, patch] of Object.entries(stages)) Object.assign(s.stages[Number(no) - 1], patch);
  return s;
}

/** Tüm duraklarda hile yok (winChance 100), limit yok, zaman kilidi yok */
export function fairSettings(over: Partial<Settings> = {}, stages: Record<number, Partial<StageConfig>> = {}): Settings {
  const s = makeSettings({ bigCooldownMin: 0, ...over });
  s.stages.forEach((st) => Object.assign(st, { winChance: 100, maxPerDay: 0, maxPerHour: 0 }));
  for (const [no, patch] of Object.entries(stages)) Object.assign(s.stages[Number(no) - 1], patch);
  return s;
}

let n = 0;
export function makeLog(over: Partial<PlayLog> = {}): PlayLog {
  n++;
  return {
    id: `t${n}`,
    ts: Date.now(),
    player: '',
    stamps: 0,
    passed: 0,
    failedAt: 1,
    cashedOut: false,
    summit: false,
    prizeStage: null,
    prizeName: null,
    mode: 'safe',
    ...over,
  };
}
