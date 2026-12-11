export type RuleMode = 'safe' | 'risk';
/** block: durak geçilemez · fallback: stoklu bir alt durağın ödülü · backup: genel yedek/sürpriz ödül havuzu (yoksa alt durak) */
export type OutOfStockMode = 'block' | 'fallback' | 'backup';
/** off: avantaj yok · select: oyun başında 1 / 2+ stamp seçimi · staff: yalnızca görevli tuşuyla (Ctrl+Shift+T) */
export type StampMode = 'off' | 'select' | 'staff';

export interface BackupPrize {
  name: string;
  icon: string;
  stock: number;
}

export interface StageConfig {
  /** Ödül adı */
  prize: string;
  /** Emoji veya kısa metin ikon */
  icon: string;
  /** Opsiyonel görsel (dataURL, admin panelinden yüklenir) */
  image?: string;
  /** Kalan stok adedi */
  stock: number;
  /** Roketin durak çizgisine ulaşma süresi (ms) */
  speedMs: number;
  /** Başarılı sayılacak zaman penceresi (± ms) */
  toleranceMs: number;
  /** Hedef kazanma olasılığı (%) – 100 ise müdahale yok */
  winChance: number;
  /** Günlük maksimum kazanan (0 = limitsiz) */
  maxPerDay: number;
  /** Saatlik maksimum kazanan (0 = limitsiz) */
  maxPerHour: number;
}

export interface Settings {
  /** Rozet ana başlık (beyaz, büyük) */
  title: string;
  /** Rozet alt başlık (sarı satır) */
  subtitle: string;
  /** Rozet sol alt hap */
  domain: string;
  /** Rozet sağ alt yazı */
  tagline: string;
  /** Markalama sürümü: eski kayıtlı metinlerin yeni varsayılanlara tek seferlik taşınması için */
  brandingV?: number;
  ruleMode: RuleMode;
  /** Mod B: yandığında 1. durak teselli ödülü verilsin mi */
  riskConsolation: boolean;
  /** Mod A: hiç durak geçemeyen oyuncuya 1. durak teselli ödülü verilsin mi */
  safeConsolationOnZero: boolean;
  outOfStock: OutOfStockMode;
  /** "Teselli / Sürpriz Yedek Ödül" havuzu (outOfStock = backup iken) */
  backupPrize: BackupPrize;
  /** Büyük ödül zaman kilidi (dk, 0 = kapalı): Durak 7/8 kazanıldıktan sonra bu süre o durak geçilemez */
  bigCooldownMin: number;
  /** 2+ stamp "Turbo Boost": ilk 2 durakta hedef penceresi bonusu */
  stampMode: StampMode;
  turboBonusPct: number;
  /** Mod B'de "ödülü al" karar süresi (ms) */
  decisionMs: number;
  /** Oyun öncesi oyuncu adı / stamp sorulsun mu */
  askPlayerInfo: boolean;
  /** Oyun ancak stant görevlisi hak verdiğinde başlar */
  requireApproval: boolean;
  /** Sonuç ekranından otomatik dönüş (sn) */
  resultTimeoutSec: number;
  /** Şampiyon kutlama ekranı hangi duraktan itibaren açılır (0 = kapalı, 7 = Durak 7 ve 8, 8 = yalnızca Durak 8) */
  championFrom: 0 | 7 | 8;
  /** Masaüstü: indirilen güncelleme bekleme ekranında (oyun yokken) otomatik kurulsun mu (varsayılan: hayır, yönetici onaylı) */
  autoApplyUpdate: boolean;
  /** Masaüstü: Windows açılışında uygulama otomatik başlasın (yeniden başlatma / elektrik kesintisi sonrası) */
  autoStart: boolean;
  volume: number;
  /** Geç basma toleransı üst sınırı (ms, 0 = kapalı). Durak toleransının %25'ini aşmaz; stok/limit engeli ve micro-slip'te uygulanmaz */
  graceMs: number;
  /** Ekran gecikmesi telafisi (ms, 0 = kapalı): TV/monitörün görüntüyü geç göstermesi nedeniyle oyuncunun geç basmasını dengeler.
   *  Her basışın sapmasından düşülür. Admin → Genel → "Gecikme Kalibrasyonu" ile ölçülür. */
  inputOffsetMs: number;
  /** Grafik Modu: Sinematik (Ultra) · Standart (60 FPS). Sinematik'te FPS koruması gerektiğinde otomatik Standart'a düşer */
  graphicsMode: 'cinematic' | 'standard';
  /** Bekleme ekranında dikkat çekici uzay uğultusu + sonar ping */
  attractSound: boolean;
  stages: StageConfig[];
}

export interface PlayLog {
  id: string;
  ts: number;
  player: string;
  stamps: number;
  /** Başarıyla geçilen durak sayısı (0-8) */
  passed: number;
  /** Yanılan durak (1-8) – zirveye ulaştıysa veya ödülü aldıysa null */
  failedAt: number | null;
  cashedOut: boolean;
  summit: boolean;
  /** Verilen ödülün durak numarası (1-8), ödül yoksa null */
  prizeStage: number | null;
  prizeName: string | null;
  mode: RuleMode;
  /** 2+ stamp Turbo Boost uçuşu mu (eski kayıtlarda yok) */
  turbo?: boolean;
  /** Ödül yedek/sürpriz havuzdan mı verildi (prizeStage null, prizeName dolu) */
  backup?: boolean;
  /** Uçuş Skoru (liderlik tablosu; ödül/stok hesabına girmez; eski kayıtlarda yok) */
  score?: number;
}

export interface PlayerInfo {
  name: string;
  stamps: number;
}
