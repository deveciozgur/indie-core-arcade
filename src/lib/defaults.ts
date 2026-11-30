import type { Settings, StageConfig } from './types';

/**
 * Yönetici PIN'i — KURAL: her zaman 7921, sabittir ve değiştirilmez.
 * Tüm PIN noktalarının TEK kaynağı: Ayarlar (admin paneli), Oyundan Çık / Ctrl+Shift+Q, şampiyon ekranı görevli onayı,
 * Chrome-kiosk çıkış uç noktası (kiosk-exit-plugin) ve Electron ana süreci (derlemede bu sabitten dist/admin-pin.json üretilir).
 * Panelde PIN değiştirme seçeneği yoktur; localStorage'daki, yedekten gelen ya da fabrika ayarına dönen değer
 * her yüklemede bu sabite eşitlenir (store.ts → mergeSettings / resetSettings).
 */
export const ADMIN_PIN = '7921';

/** Rozet metinleri değiştiğinde artırılır → eski kayıtlı başlık/alt başlık/alan adı/sağ yazı bir kez yeni varsayılanlarla değiştirilir */
export const BRANDING_VERSION = 2;

const stage = (
  prize: string,
  icon: string,
  stock: number,
  speedMs: number,
  toleranceMs: number,
  winChance: number,
  maxPerDay = 0,
  maxPerHour = 0,
): StageConfig => ({ prize, icon, stock, speedMs, toleranceMs, winChance, maxPerDay, maxPerHour });

export const DEFAULT_STAGES: StageConfig[] = [
  // "Dengeli Akış" eğrisi (bkz. lib/economy.ts): hız ve pencere durak başına ~%25–30 daralır
  stage('Indie Core Sticker Paketi', '🎟️', 300, 1900, 200, 100),
  stage('Enerji İçeceği / Kahve Kuponu', '☕', 200, 1750, 150, 100),
  stage('Özel Tasarım Anahtarlık / Rozet', '🔑', 120, 1580, 105, 100),
  stage('Gaming Mousepad', '🟦', 40, 1420, 75, 96, 15, 4),
  stage('Gaming Mouse', '🖱️', 20, 1270, 52, 90, 8, 2),
  stage('Mekanik Klavye / Kulaklık', '⌨️', 10, 1120, 40, 75, 4, 1),
  stage('Özel Koleksiyon Figürü / Sürpriz Kutu', '🎁', 6, 980, 30, 58, 3, 1),
  stage('PlayStation 5', '🎮', 1, 880, 16, 45, 1, 1),
];

export const DEFAULT_SETTINGS: Settings = {
  title: 'INDIE CORE',
  subtitle: 'LAUNCH ZONE',
  domain: 'indiecore.ist',
  tagline: 'READY FOR LIFTOFF',
  brandingV: BRANDING_VERSION,
  ruleMode: 'safe',
  riskConsolation: true,
  safeConsolationOnZero: false,
  outOfStock: 'block',
  backupPrize: { name: 'Sürpriz Indie Core Hediyesi', icon: '🎁', stock: 50 },
  bigCooldownMin: 30,
  stampMode: 'select',
  turboBonusPct: 20,
  decisionMs: 4000,
  askPlayerInfo: false,
  requireApproval: false,
  resultTimeoutSec: 8,
  championFrom: 7,
  autoApplyUpdate: false,
  volume: 0.8,
  attractSound: true,
  graceMs: 18,
  pin: ADMIN_PIN,
  stages: DEFAULT_STAGES,
};

export const STAGE_COUNT = 8;
