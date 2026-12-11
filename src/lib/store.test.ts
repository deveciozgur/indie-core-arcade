import { describe, expect, it } from 'vitest';
import { storage } from '../test/setup';
import { fairSettings, makeLog } from '../test/fixtures';
import { BRANDING_VERSION, DEFAULT_SETTINGS } from './defaults';
import {
  acknowledgeStorageFault,
  appendLog,
  clearLogs,
  commitGame,
  getStorageError,
  getStorageFault,
  hasPendingWrite,
  loadLogs,
  loadSettings,
  mergeJournal,
  resolvePrize,
  setJournal,
  getSettingsNotice,
  dismissSettingsNotice,
  parseFullBackup,
  recoverPendingWrite,
  restoreFullBackup,
  saveSettings,
  type FullBackup,
} from './store';

const SETTINGS_KEY = 'ic-launchpad-settings-v1';
const LOGS_KEY = 'ic-launchpad-logs-v1';
const PENDING_KEY = 'ic-launchpad-pending-v1';

describe('ayarlar: yükleme ve birleştirme', () => {
  it('kayıt yoksa varsayılanlar döner', () => {
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
  });

  it('eksik durak alanları varsayılanlarla tamamlanır', () => {
    storage.setItem(SETTINGS_KEY, JSON.stringify({ brandingV: BRANDING_VERSION, stages: [{ stock: 7 }] }));
    const s = loadSettings();
    expect(s.stages).toHaveLength(8);
    expect(s.stages[0]).toEqual({ ...DEFAULT_SETTINGS.stages[0], stock: 7 });
    expect(s.stages[7]).toEqual(DEFAULT_SETTINGS.stages[7]);
    expect(s.backupPrize).toEqual(DEFAULT_SETTINGS.backupPrize);
  });

  it('eski kayıttaki pin alanı atılır ve kayıt hemen düzeltilir', () => {
    storage.setItem(SETTINGS_KEY, JSON.stringify({ brandingV: BRANDING_VERSION, pin: 'x' }));
    expect('pin' in loadSettings()).toBe(false);
    expect('pin' in JSON.parse(storage.getItem(SETTINGS_KEY)!)).toBe(false);
  });

  it('eski markalama sürümü bir kez yeni varsayılan metinlere taşınır', () => {
    storage.setItem(SETTINGS_KEY, JSON.stringify({ brandingV: 1, title: 'ESKİ', volume: 0.3 }));
    const s = loadSettings();
    expect(s.title).toBe(DEFAULT_SETTINGS.title);
    expect(s.brandingV).toBe(BRANDING_VERSION);
    expect(s.volume).toBe(0.3); // diğer ayarlar korunur
    // taşıma sonrası Admin'den yapılan değişiklik korunur
    saveSettings({ ...s, title: 'YENİ' });
    expect(loadSettings().title).toBe('YENİ');
  });
});

describe('güvenli yazım (.bak)', () => {
  it('her yazımda önceki değer .bak anahtarına kopyalanır', () => {
    saveSettings(fairSettings({ volume: 0.1 }));
    saveSettings(fairSettings({ volume: 0.2 }));
    expect(JSON.parse(storage.getItem(SETTINGS_KEY + '.bak')!).volume).toBe(0.1);
    expect(loadSettings().volume).toBe(0.2);
  });

  it('ana kayıt bozuksa .bak kopyasından okunur', () => {
    saveSettings(fairSettings({ volume: 0.4 }));
    saveSettings(fairSettings({ volume: 0.5 }));
    storage.setItem(SETTINGS_KEY, '{bozuk');
    expect(loadSettings().volume).toBe(0.4);

    // loglarda .bak yok (masaüstünde ana süreçteki oyun günlüğünden kurtarılır): bozuk kayıt boş liste döner, çökmez
    appendLog(makeLog({ id: 'a' }));
    storage.setItem(LOGS_KEY, '[bozuk');
    expect(loadLogs()).toEqual([]);
  });

  it('depolama tamamen doluysa hata Admin için kaydedilir', () => {
    storage.failWrites = true;
    saveSettings(fairSettings());
    expect(getStorageError()).toMatch(/DEPOLAMA DOLU/);
    storage.failWrites = false;
    saveSettings(fairSettings());
    expect(getStorageError()).toBeNull();
  });
});

describe('loglar ve çökme-güvenli kayıt', () => {
  it('aynı log ikinci kez eklenmez', () => {
    const l = makeLog({ id: 'x' });
    appendLog(l);
    appendLog(l);
    expect(loadLogs()).toHaveLength(1);
  });

  it('commitGame log ve stoğu yazar, bekleyen kaydı siler', () => {
    const s = fairSettings({}, { 1: { stock: 41 } });
    commitGame(makeLog({ id: 'g1', prizeStage: 1 }), s);
    expect(loadLogs().map((l) => l.id)).toEqual(['g1']);
    expect(loadSettings().stages[0].stock).toBe(41);
    expect(storage.getItem(PENDING_KEY)).toBeNull();
  });

  it('yarım kalan kayıt açılışta tamamlanır (log + stok)', () => {
    const s = fairSettings({}, { 2: { stock: 9 } });
    storage.setItem(PENDING_KEY, JSON.stringify({ log: makeLog({ id: 'p1', prizeStage: 2 }), settings: s }));
    expect(recoverPendingWrite()).toBe(true);
    expect(loadLogs().map((l) => l.id)).toEqual(['p1']);
    expect(loadSettings().stages[1].stock).toBe(9);
    expect(storage.getItem(PENDING_KEY)).toBeNull();
  });

  it('log zaten yazılmışsa kurtarma onu ikinci kez eklemez', () => {
    const log = makeLog({ id: 'p2' });
    appendLog(log);
    storage.setItem(PENDING_KEY, JSON.stringify({ log, settings: fairSettings() }));
    recoverPendingWrite();
    expect(loadLogs()).toHaveLength(1);
  });

  it('bekleyen kayıt yoksa kurtarma bir şey yapmaz', () => {
    expect(recoverPendingWrite()).toBe(false);
  });
});

describe('kısmi kota dolumu: oyun kaydı eksik yazılırsa', () => {
  it('log yazılamaz, stok yazılırsa: arıza kalıcıdır, bekleyen kayıtta yalnızca log kalır', () => {
    storage.failKeys.add(LOGS_KEY);
    const s = fairSettings({}, { 4: { stock: 9 } });
    expect(commitGame(makeLog({ id: 'k1', prizeStage: 4 }), s)).toBe(false);
    expect(loadSettings().stages[3].stock).toBe(9); // fiziksel stok düşüşü kayıtlı
    expect(loadLogs()).toHaveLength(0);
    expect(getStorageFault()).toMatch(/OYUN KAYDI YAZILAMADI/);
    const pending = JSON.parse(storage.getItem(PENDING_KEY)!);
    expect(pending.log.id).toBe('k1');
    expect(pending.settings).toBeNull();
    // sonraki başarılı ayar yazımı arızayı SİLMEZ (eski davranış: uyarı sessizce kayboluyordu)
    saveSettings(s);
    expect(getStorageFault()).not.toBeNull();
    expect(acknowledgeStorageFault()).toBe(false); // bekleyen kayıt varken kapatılamaz
  });

  it('yer açılınca kurtarma logu tamamlar ve arızayı kaldırır', () => {
    storage.failKeys.add(LOGS_KEY);
    commitGame(makeLog({ id: 'k2', prizeStage: 7 }), fairSettings());
    storage.failKeys.clear();
    expect(recoverPendingWrite()).toBe(true);
    expect(loadLogs().map((l) => l.id)).toEqual(['k2']);
    expect(getStorageFault()).toBeNull();
    expect(hasPendingWrite()).toBe(false);
  });

  it('kurtarma yine yazamazsa arıza sürer ve bekleyen kayıt korunur', () => {
    storage.failKeys.add(LOGS_KEY);
    commitGame(makeLog({ id: 'k3' }), fairSettings());
    expect(recoverPendingWrite()).toBe(false);
    expect(getStorageFault()).not.toBeNull();
    expect(hasPendingWrite()).toBe(true);
  });

  it('loglar temizlenince bekleyen oyun kaydı yeni loga eklenir', () => {
    appendLog(makeLog({ id: 'eski' }));
    storage.failKeys.add(LOGS_KEY);
    commitGame(makeLog({ id: 'k4', prizeStage: 2 }), fairSettings());
    storage.failKeys.clear();
    expect(clearLogs()).toBe(true);
    expect(loadLogs().map((l) => l.id)).toEqual(['k4']);
    expect(getStorageFault()).toBeNull();
  });

  it('stok yazılamaz, log yazılırsa: görevlinin sonraki ayar kaydı eski kopyayı bekleyen kayıttan atar', () => {
    storage.failKeys.add(SETTINGS_KEY);
    expect(commitGame(makeLog({ id: 'k5', prizeStage: 1 }), fairSettings({}, { 1: { stock: 40 } }))).toBe(false);
    expect(loadLogs().map((l) => l.id)).toEqual(['k5']);
    expect(JSON.parse(storage.getItem(PENDING_KEY)!).log).toBeNull();
    storage.failKeys.clear();
    // görevli stoğu elle düzeltir: bu kayıt, bekleyen eski ayar kopyasından daha güncel
    saveSettings(fairSettings({}, { 1: { stock: 25 } }));
    expect(hasPendingWrite()).toBe(false);
    expect(getStorageFault()).toBeNull();
    recoverPendingWrite();
    expect(loadSettings().stages[0].stock).toBe(25);
  });

  it('bekleyen kayıt kalmadıysa görevli uyarıyı kapatabilir', () => {
    storage.failWrites = true; // bekleyen kayıt bile yazılamaz
    commitGame(makeLog({ id: 'k6' }), fairSettings());
    expect(getStorageFault()).not.toBeNull();
    storage.failWrites = false;
    expect(hasPendingWrite()).toBe(false);
    expect(acknowledgeStorageFault()).toBe(true);
    expect(getStorageFault()).toBeNull();
  });
});

describe('tam yedek', () => {
  const valid = (): FullBackup => ({
    app: 'indie-core-launchpad',
    version: 1,
    exportedAt: new Date().toISOString(),
    settings: fairSettings(),
    logs: [makeLog({ id: 'ok' })],
    credits: 3,
    muted: true,
  });

  it('geçersiz JSON ve başka uygulamanın dosyası reddedilir', () => {
    expect(() => parseFullBackup('{')).toThrow(/JSON/);
    expect(() => parseFullBackup(JSON.stringify({ ...valid(), app: 'baska' }))).toThrow(/yedek dosyası değil/);
    expect(() => parseFullBackup(JSON.stringify({ ...valid(), logs: 'x' }))).toThrow();
  });

  it('bozuk log satırları atılır', () => {
    const b = { ...valid(), logs: [makeLog({ id: 'ok' }), null, { id: 5, ts: 1 }, { id: 'nan', ts: 'x' }] };
    expect(parseFullBackup(JSON.stringify(b)).logs.map((l) => l.id)).toEqual(['ok']);
  });

  it('geri yükleme loglar yazılamazsa hiçbir şeyi değiştirmez; bekleyen kayıt korunur', () => {
    const s0 = fairSettings({}, { 1: { stock: 7 } });
    saveSettings(s0);
    appendLog(makeLog({ id: 'mevcut' }));
    storage.setItem(PENDING_KEY, JSON.stringify({ log: makeLog({ id: 'eski' }), settings: s0 }));
    storage.failKeys.add(LOGS_KEY);
    const b = valid();
    b.settings.stages[0].stock = 123;
    expect(() => restoreFullBackup(b)).toThrow(/depolama dolu/);
    expect(hasPendingWrite()).toBe(true);
    expect(loadSettings().stages[0].stock).toBe(7);
  });

  it('geri yükleme ayarlar yazılamazsa eski logları geri koyar ve hata fırlatır', () => {
    appendLog(makeLog({ id: 'mevcut' }));
    storage.setItem(PENDING_KEY, JSON.stringify({ log: makeLog({ id: 'eski' }), settings: fairSettings() }));
    storage.failKeys.add(SETTINGS_KEY);
    expect(() => restoreFullBackup(valid())).toThrow(/depolama dolu/);
    expect(loadLogs().map((l) => l.id)).toEqual(['mevcut']);
    expect(hasPendingWrite()).toBe(true);
  });

  it('başarılı geri yükleme bekleyen eski kaydı atar; yedekteki etkinlik başlığını korur', () => {
    storage.setItem(PENDING_KEY, JSON.stringify({ log: makeLog({ id: 'eski' }), settings: fairSettings() }));
    const b = valid();
    (b.settings as unknown as Record<string, unknown>).brandingV = 1;
    b.settings.title = 'Etkinlik Başlığı';
    restoreFullBackup(b);
    expect(hasPendingWrite()).toBe(false);
    expect(loadSettings().title).toBe('Etkinlik Başlığı');
  });

  it('loglar için .bak kopyası tutulmaz (eskisi de silinir); ayarlar için tutulur', () => {
    storage.setItem(LOGS_KEY + '.bak', '[]');
    appendLog(makeLog());
    appendLog(makeLog());
    expect(storage.getItem(LOGS_KEY + '.bak')).toBeNull();
    saveSettings(fairSettings());
    saveSettings(fairSettings());
    expect(storage.getItem(SETTINGS_KEY + '.bak')).not.toBeNull();
  });

  it('geri yükleme ayarları, logları ve hak sayısını yazar; negatif hak 0 olur', () => {
    const b = { ...valid(), credits: -4 };
    b.settings.stages[0].stock = 123;
    restoreFullBackup(parseFullBackup(JSON.stringify(b)));
    expect(loadSettings().stages[0].stock).toBe(123);
    expect(loadLogs().map((l) => l.id)).toEqual(['ok']);
    expect(storage.getItem('ic-launchpad-credits')).toBe('0');
    expect(storage.getItem('ic-launchpad-muted')).toBe('1');
  });
});

describe('ayar doğrulama (bozuk / elle düzenlenmiş yedek)', () => {
  it('yanlış türler varsayılana döner, sayılar aralığa sıkışır, bilinmeyen seçenek reddedilir', () => {
    const bad = {
      ...DEFAULT_SETTINGS,
      ruleMode: 'x',
      outOfStock: 42,
      volume: 7,
      graceMs: -3,
      inputOffsetMs: 9999,
      decisionMs: 'hızlı',
      championFrom: 5,
      requireApproval: 'evet',
      stages: DEFAULT_SETTINGS.stages.map((s, i) => (i === 0 ? { ...s, stock: 'abc', toleranceMs: -5, winChance: 500, maxPerDay: 2.6 } : i === 1 ? null : s)),
      backupPrize: { ...DEFAULT_SETTINGS.backupPrize, stock: -10 },
    };
    storage.setItem(SETTINGS_KEY, JSON.stringify(bad));
    const s = loadSettings();
    expect(s.ruleMode).toBe(DEFAULT_SETTINGS.ruleMode);
    expect(s.outOfStock).toBe(DEFAULT_SETTINGS.outOfStock);
    expect(s.volume).toBe(1);
    expect(s.graceMs).toBe(0);
    expect(s.inputOffsetMs).toBe(150);
    expect(s.decisionMs).toBe(DEFAULT_SETTINGS.decisionMs);
    expect(s.championFrom).toBe(DEFAULT_SETTINGS.championFrom);
    expect(s.requireApproval).toBe(DEFAULT_SETTINGS.requireApproval);
    expect(s.stages[0].stock).toBe(DEFAULT_SETTINGS.stages[0].stock);
    expect(s.stages[0].toleranceMs).toBe(1);
    expect(s.stages[0].winChance).toBe(100);
    expect(s.stages[0].maxPerDay).toBe(3);
    expect(s.stages[1]).toEqual(DEFAULT_SETTINGS.stages[1]);
    expect(s.backupPrize.stock).toBe(0);
  });

  it('geçerli değerler ve isteğe bağlı görsel korunur', () => {
    const ok = { ...DEFAULT_SETTINGS, ruleMode: 'risk', volume: 0.4, stages: DEFAULT_SETTINGS.stages.map((st, i) => (i === 2 ? { ...st, stock: 7, image: 'data:image/png;base64,AA' } : st)) };
    storage.setItem(SETTINGS_KEY, JSON.stringify(ok));
    const s = loadSettings();
    expect(s.ruleMode).toBe('risk');
    expect(s.volume).toBe(0.4);
    expect(s.stages[2].stock).toBe(7);
    expect(s.stages[2].image).toBe('data:image/png;base64,AA');
  });
});

describe('oyun günlüğü (masaüstü, plays.jsonl)', () => {
  it('her oyun günlüğe de yazılır; loglar temizlenince ve yedek yüklenince günlük yeniden başlar', () => {
    const appended: string[] = [];
    const resets: number[] = [];
    setJournal({ append: (l) => appended.push(l.id), reset: (l) => resets.push(l.length) });
    try {
      commitGame(makeLog({ id: 'g1' }), fairSettings());
      expect(appended).toEqual(['g1']);
      clearLogs();
      expect(resets).toEqual([0]);
      restoreFullBackup({ app: 'indie-core-launchpad', version: 1, exportedAt: new Date().toISOString(), settings: fairSettings(), logs: [makeLog({ id: 'y1' }), makeLog({ id: 'y2' })], credits: 0, muted: false });
      expect(resets).toEqual([0, 2]);
    } finally {
      setJournal(null);
    }
  });

  it('depolama doluyken de oyun günlüğe yazılır', () => {
    const appended: string[] = [];
    setJournal({ append: (l) => appended.push(l.id), reset: () => {} });
    try {
      storage.failKeys.add(LOGS_KEY);
      commitGame(makeLog({ id: 'dolu' }), fairSettings());
      expect(appended).toEqual(['dolu']);
    } finally {
      setJournal(null);
    }
  });

  it('localStorage bozulmuşsa günlükteki kayıtlar zaman sırasıyla geri gelir; olanlar tekrarlanmaz', () => {
    appendLog(makeLog({ id: 'b', ts: 2000 }));
    const n = mergeJournal([makeLog({ id: 'a', ts: 1000 }), makeLog({ id: 'b', ts: 2000 }), makeLog({ id: 'c', ts: 3000 }), { id: 5 }, null, makeLog({ id: 'c', ts: 3000 })]);
    expect(n).toBe(2);
    expect(loadLogs().map((l) => l.id)).toEqual(['a', 'b', 'c']);
    expect(mergeJournal([makeLog({ id: 'a', ts: 1000 })])).toBe(0);
  });
});

describe('oyun sırasında değişen stok ve bozuk ayar kaydı', () => {
  it('block modunda oyun sırasında kapanan durak geçildiyse alttaki stoklu ödül verilir', () => {
    const s = fairSettings({ outOfStock: 'block' }, { 3: { stock: 0 } });
    expect(resolvePrize(s, [], 3).stage).toBeNull();
    expect(resolvePrize(s, [], 3, true).stage).toBe(2);
  });

  it('ana kayıt ve .bak bozuksa varsayılanlar yüklenir ve görevli uyarılır', () => {
    storage.setItem(SETTINGS_KEY, '{bozuk');
    storage.setItem(SETTINGS_KEY + '.bak', '{bozuk');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(getSettingsNotice()).toMatch(/OKUNAMADI/);
    dismissSettingsNotice();
    expect(getSettingsNotice()).toBeNull();
  });

  it('ilk açılışta (kayıt yok) uyarı verilmez', () => {
    loadSettings();
    expect(getSettingsNotice()).toBeNull();
  });
});
