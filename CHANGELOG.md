# Değişiklik Günlüğü

Yayınlanan her sürüm GitHub Releases'te (`deveciozgur/indie-core-arcade`) yer alır ve kiosklara OTA ile ulaşır. Sürüm numarası `npm run ship` tarafından verilir. Yönetici PIN'i bu dosyada asla yazılmaz.

## [Yayınlanmamış]
- Dokümantasyon: `CHANGELOG.md` eklendi; `CLAUDE.md`'ye Stamp/Turbo Boost, stok `fallback`/`backup` modları, büyük ödül süre kilidi, `graceMs`, Ekonomi & Denge ve oyun içi görevli paneli dondurma kuralları işlendi.

## [1.1.16] - 2026-12-05
### Düzeltildi
- Oyun sırasında PIN ekranı veya yönetici paneli açıldığında oyun motoru, sayaçlar ve ses artık donuyor. Önceden oyun arkada akıyor ve oyuncu "geç kaldı" sayılıp kaybediyordu.
- ESC artık yönetici PIN'i, çıkış PIN'i ve çıkış onayı ekranlarını kapatıyor ve yarım girilen PIN'i temizliyor.
- Sonuç ekranının otomatik dönüş sayacı, yönetici paneli açıkken de duruyor.

## [1.1.15] - 2026-12-03
### Eklendi
- Rampada kafes servis kulesi, kırmızı işaret lambası ve geri sayımda ayrılan göbek kolu.
- Rampa kenarında sinyal lambaları (beklemede camgöbeği, geri sayımda amber, ateşte yeşil).
- Roket üzerinde itkiyle parlayan neon şeritler; PERFECT vuruşta ve zirvede altın rengine dönüyor.
- Yörüngede (Durak 6–8) dönen halkalı istasyon, uydular ve uzak dev gezegen silüeti.

## [1.1.14] - 2026-12-01
- Kod değişikliği yok (yeniden paketleme).

## [1.1.13] - 2026-12-01
### Eklendi
- Sinematik ses motoru: sub-bass motor, ateşleme darbesi, irtifa rüzgarı, kristal ödül sesleri.
- RTX tarzı aydınlatma: ACES ton eşleme, alan derinliği, dinamik PBR yansımalar, Grafik Modu ve otomatik FPS koruması.

## [1.1.12] - 2026-12-01
### Eklendi
- Etkinlik analitiği ve tek tıkla gün sonu raporu (CSV).
- Görsel cila: atmosferik yükseliş, neon alev, PERFECT şok dalgası, cam HUD, kutlama; kritik duraklarda gerilim efektleri.
### Düzeltildi
- ESC menüsünden dönüşte oyun süresi artık geriye sıçramıyor.

## [1.1.11] - 2026-12-01
### Eklendi
- "Günün Pilotları": günlük liderlik tablosu ve Uçuş Skoru.

## [1.1.10] - 2026-12-01
### Eklendi
- Ekran gecikmesi kalibrasyonu ve telafisi (Admin → Genel).
### Değişti
- `npm run ship`: sürüm notlarında PIN maskeleniyor.
- README yalnızca İngilizce; `CLAUDE.md` güncellendi.

## [1.1.9] - 2026-12-01
### Değişti
- Yönetici PIN'i kaynak kodda yalnızca SHA-256 özeti olarak tutuluyor; tek merkezi sabit, `.env` kaldırıldı.
- README İngilizceye çevrildi.
### Düzeltildi
- `npm run ship`: DEP0190 uyarısı giderildi.

## [1.1.8] - 2026-11-30
### Eklendi
- Tek komutluk yayın (`npm run ship`) ve daha hızlı güncelleme denetimi.

## [1.1.7] - 2026-11-30
### Eklendi
- Görevliler Alt+Tab / Win ile oyundan çıkıp geri dönebiliyor.
### Değişti
- Kaynak kod bu depoya taşındı (eski `indie-core-launchpad` deposu birleştirildi).

## [1.1.1] – [1.1.6] - 2026-11-30
- İlk yayınlar ve OTA güncelleme altyapısı denemeleri; bu depoda ayrı değişiklik kaydı yok.
