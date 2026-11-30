# Indie Core Launchpad — Fuaye Ödül Roketi

[English README](README.md)

Tek tuşla (`SPACE`) oynanan, 8 duraklı dikey roket zamanlama oyunu. Kiosk modunda 1920×1080 tam ekran çalışır, internet gerektirmez.

Bu depo hem oyunun kaynak kodunu hem de Windows kurulum paketlerini ve otomatik güncelleme dosyalarını ([Releases](../../releases)) barındırır. Kurulu kiosklar yeni sürümleri buradan indirir.

## MASAÜSTÜ UYGULAMASI (Windows Setup.exe) — önerilen kurulum

1. [Releases](../../releases/latest) sayfasından `IndieCore-Launchpad-Setup-<sürüm>.exe` dosyasını indirin (ya da `npm run build:win` ile `release\` klasöründe üretin), kiosk bilgisayarına kopyalayın ve çalıştırın (SmartScreen uyarısında *Ek bilgi → Yine de çalıştır*). Node.js, terminal veya tarayıcı gerekmez.
2. Kurulum sihirbazı: klasör seçilebilir, masaüstü + Başlat menüsü kısayolu (**Indie Core Launchpad**) oluşturulur, bitişte **"Indie Core Launchpad'i Şimdi Çalıştır"** işaretli gelir.
3. Masaüstü ikonuna çift tık → oyun doğrudan tam ekran açılır (çerçevesiz, ekran uyumaz). Görevliler **Alt+Tab** veya **Win** tuşuyla diğer pencerelere geçebilir; oyuna dönünce tam ekran ve tuşlar kendiliğinden geri gelir.
4. **Çıkış:** `Ctrl + Shift + Q` → yönetici PIN'i → "Evet, Kapat" veya Admin → Sistem → **"Uygulamadan Çık (Masaüstüne Dön)"**. Alt+F4, Ctrl+W, F5, F11, F12 çalışmaz.
5. **Veriler** (stok, ayarlar, loglar): `%APPDATA%\Indie Core Launchpad` — yeniden başlatma, güncelleme ve kaldırma verileri silmez. Chrome kiosk sürümünden geçerken: eski sürümde Admin → Sistem → **Yedek İndir**, masaüstü uygulamasında **Yedekten Geri Yükle**.
6. Kaldırma: Ayarlar → Uygulamalar → Indie Core Launchpad → Kaldır.
7. Servis testi: `"C:\...\Indie Core Launchpad\IndieCoreLaunchpad.exe" --selftest=C:	emp` → gizli açılır, `selftest.json` + `selftest.png` yazar (WebGL/GPU, fontlar, çıkış köprüsü, kalıcı veri) ve kendini kapatır.

### Otomatik güncelleme (OTA, GitHub Releases)
- Uygulama açılıştan 3 sn sonra ve 4 saatte bir yeni sürümü denetler, **arka planda sessizce indirir** (yalnızca değişen bloklar, `.blockmap` ile). İnternet yoksa hiçbir uyarı çıkmaz, oyun etkilenmez (ayrıntı: `%APPDATA%\Indie Core Launchpad\update.log`).
- **Asla kendiliğinden yeniden başlamaz.** İndirilen sürüm şu durumlarda kurulur: Admin → Sistem → *Yazılım Güncelleme* → **"Güncellemeyi Kur ve Yeniden Başlat"**; ya da *"Bekleme Ekranında otomatik kur"* açıksa kiosk boştayken (bekleme ekranı ≥15 sn, son 15 sn'de tuşa basılmamış); ya da uygulamadan PIN ile çıkıldığında.
- Stok, ayar ve loglar güncellemede korunur (`%APPDATA%\Indie Core Launchpad`).
- **Yayınlama (tek komut):** `npm run ship` → sürümü otomatik +1 (patch) yapar, `npm run build:win` ile derler, dosyaları doğrular, `chore(release): vX.Y.Z` commit + etiket atar, push eder ve `gh release create` ile bu depoya (`deveciozgur/indie-core-arcade`) **Latest** olarak yükler. Seçenekler: `npm run ship -- --minor`, `-- --major`, `-- 1.3.0`, `-- --dry-run` (yalnızca planı gösterir). Gerekenler: `gh auth login` yapılmış GitHub CLI ve temiz `main` dalı. Betik, yönetici PIN'inin değişmediğini (SHA-256 özeti) hem kodda hem derlenen pakette doğrular; değilse yayın yapmaz. (Eski yol: `$env:GH_TOKEN` + `npm run release:win`.) Setup.exe + `latest.yml` GitHub Releases'e yüklenir; kurulu kiosklar bir sonraki denetimde bulur. Repo **public** olmalıdır (private repo, uygulamanın içine token gömmeyi gerektirir).
- Servis testi: `ICLP_UPDATE_URL` ortam değişkeni güncelleme kaynağını geçici olarak bir HTTP klasörüne (`latest.yml` + Setup.exe) yönlendirir.

Geliştirici: `npm run electron:dev` (Vite + pencereli Electron, DevTools açık) · `npm run electron:preview` (derlenmiş sürüm) · `npm run build:win` (Setup.exe → `release/`). Simge: `build/icon.ico` (`build/make_icon.py` ile üretilir).

## SAHA OPERASYON REHBERİ (Etkinlik Günü)

### Kurulum (bir kez, internet varken)
1. Kiosk bilgisayarına **Node.js LTS** ve **Google Chrome** (yoksa Edge kullanılır) kurun.
2. Proje klasörünü kopyalayın.
3. Ekran ayarı: 1920×1080, Windows uyku/ekran kapanma: **Asla** (oyun ekranı da uyanık tutar).

### Etkinlik sabahı
1. **Windows:** `START_KIOSK_WINDOWS.bat` dosyasına çift tıklayın · **macOS:** `START_KIOSK_MAC.command` (ilk sefer: `chmod +x START_KIOSK_MAC.command`).
2. Betik: bağımlılık kontrolü → üretim derlemesi → yerel sunucu (`http://127.0.0.1:4317`) → Chrome tam ekran kiosk.
3. İlk tuş/tıklamada ses açılır. Admin → Genel & Kurallar → Ses → **Test** butonlarıyla hoparlörü deneyin.
4. Admin → **Ekonomi & Denge**: senaryoyu seçin (sabah Mod 2 Dengeli, kapanışa yakın Mod 3 Happy Hour), stokları kontrol edin.
5. Admin → Sistem → **Yedekle** ile başlangıç yedeği alın.

### Gün içinde
- Tarayıcı kapanır/çökerse 3 sn'de **kendiliğinden yeniden açılır**; veriler kaybolmaz.
- Oyuncu ekranı terk ederse 20 sn sonra bekleme ekranına döner. Yönetici paneli 2 dk boş kalırsa kapanır.
- Birkaç saatte bir Admin → Sistem → **Yedekle** (USB'ye kopyalayın).

### Kapanış / bilgisayar değişimi
- Tamamen kapatmak: oyunda `Ctrl + Shift + X` → yönetici PIN'i → "Evet, Kapat" (veya Admin → Sistem → "Uygulamadan Çık"). Tarayıcı kapanır, başlatıcı yeniden açmaz, yerel sunucu durur. Yedek yol: `STOP_KIOSK_WINDOWS.bat` (Mac: Terminal'de Ctrl+C).
- Yedek bilgisayara geçiş: eski → Admin → Sistem → **Yedekle** → yeni bilgisayarda betiği çalıştır → Admin → Sistem → **Yedekten Geri Yükle**.

### Klavye kısayolları
| Tuş | İşlev |
|---|---|
| `SPACE` | Başlat / ateşle / (Mod B) devam · sonuç ekranını geç (2 sn sonra) |
| `← →` / `1` `2` | Stamp seçimi (Standart / Turbo) |
| `M` | Sesi anında kapat / aç (sol altta ikon) |
| `Ctrl + Shift + A` | Gizli yönetici paneli → yönetici PIN'i (sağ üst köşeye 2 sn'de 5 tık da açar) |
| `Ctrl + Shift + Q` (veya X) | Uygulamadan / kiosk'tan çıkış → yönetici PIN'i + onay |
| `Ctrl + Shift + Enter` | Görevli onayı: +1 oyun hakkı ("Görevli onayı" açıksa) |
| `Ctrl + Shift + T` | Görevli: sonraki oyun Turbo Boost (stamp modu "Görevli verir") |
| `Esc` | **Duraklatma menüsü** (her ekranda, demo uçuşu dahil): Oyuna Dön · Ses Aç/Kapat · Ayarlar (PIN) · Oyundan Çık (PIN). Menü açıkken oyun/demo donar; tekrar Esc ile devam. Yönetici panelinde Esc paneli kapatıp menüye döner. |

### Kiosk korumaları
F5, Ctrl+R, Ctrl+P, Ctrl+S, F12, Ctrl+Shift+I, Alt+←/→, Backspace geri, sağ tık, metin seçimi, sürükleme, zoom engelli; ekran geçişlerinde 1.5 sn tuş kilidi; oyun sonucu tek işlemde (log + stok) çökme-güvenli yazılır ve son sağlam kopya `.bak` olarak tutulur.
**Engellenemeyenler:** Ctrl+W, Alt+F4, Alt+Tab, Windows tuşu tarayıcı/işletim sistemine aittir — tarayıcı kapanırsa betik yeniden açar. Tam kilit için Windows "Atanmış Erişim (Kiosk)" modu önerilir.
**Not:** `--incognito` bilerek kullanılmaz: gizli modda tarayıcı kapanınca stok ve loglar silinir. Kiosk, proje klasöründeki ayrı `.kiosk-profile` profilini kullanır (kişisel Chrome'a dokunmaz).

## Kurulum

```bash
npm install
npm run dev        # http://localhost:5173
```

Kalıcı kurulum için: `npm run build` → `npm run preview` (dist klasörünü sunar).

Gerçek kiosk için Chrome:

```bash
chrome --kiosk --autoplay-policy=no-user-gesture-required http://localhost:5173
```

## Görsel Katman: Gerçek Zamanlı 3D (Three.js / React Three Fiber)

- **Sahne:** `src/three/` — tam ekran R3F canvas HUD'un arkasında. Prosedürel roket (Lathe gövde, 3 delta kanat, clearcoat cam kokpit, titanyum nozül), kenetleme kollu fırlatma rampası, torus durak kapıları, InstancedMesh parçacıklar (alev, duman, kıvılcım, 3D konfeti), irtifaya göre değişen gökyüzü, 3D bulut/gezegen/asteroit/yıldız ve zirvede altın aurora.
- **Işık:** Key (sıcak, gölgeli) + Fill (mavi-mor) + Rim (kontur) ve çevrimdışı stüdyo ortamı (RoomEnvironment → PMREM). İnternet gerekmez.
- **Kamera:** Yaylı takip, hızla genişleyen FOV, kalkış/vuruş/yanmada mikro sarsıntı; bekleme ekranında yakın kahraman çekimi.
- **Ödüller:** 8 ödül prosedürel 3D model; sağ paneldeki ikonlar bu modellerin açılışta alınan render'larıdır. PS5 kartı ve zafer ekranında model kendi küçük canvas'ında döner.
- **Mantık ayrımı:** `src/game/engine.ts` sadece zamanlama/oyun mantığıdır; 3D sahne `sceneBus` üzerinden durumu okur.

## VFX & Performans (Technical Art)

- **Post-processing:** `src/three/Effects.tsx` — HDR (half-float) seçici Bloom (eşik 1.2: yalnızca HDR alev, plazma izi, kıvılcım, kapı enerji akımları, PS5 altın ışıkları), Khronos PBR Neutral tone mapping, renk düzeltme, sinematik vinyet.
- **Atmosfer:** `src/three/sky.ts` + `World.tsx` — irtifaya göre gökyüzü shader'ı ve sahne sisi (gündüz → gün batımı → uzay moru → zirvede altın ufuk parıltısı + aurora).
- **VFX:** `Fx.tsx` (havuzlu InstancedMesh: plazma egzozu, egzoz halkaları, duman, kıvılcım, metalik çift taraflı konfeti şeritleri), `Trail.tsx` (kameraya bakan plazma şeridi), `SpeedLines.tsx` (warp çizgileri), `Gates.tsx` (GLSL enerji akımı, elektrik kıvılcımları, şok dalgası diski).
- **Performans:** kare döngülerinde nesne üretimi yok (önbellekli vektör/renk, struct-of-arrays havuzlar, ölen partikül = ölçek 0), `dpr={[1, 1.5]}`, tek gölgeli ışık (1024²), açılışta shader ön-derleme, zafer ışığı sahnede sabit (ışık sayısı değişince tüm shader'lar yeniden derlenmesin diye).

## Ses Motoru (prosedürel, dosyasız)

`src/lib/audio.ts` — tüm sesler Web Audio API ile sentezlenir (osilatör, BiquadFilter, beyaz/pembe gürültü). Çıkış zinciri: glue kompresör → limiter (−3 dB) → mute → ana ses.

- Bekleme modu: 4 sn'de bir nefes alan sub-bass + kristal sonar ping (Admin'den açılıp kapatılır)
- Geri sayım 220/330/440 Hz darbeler; ATEŞLE: pembe gürültü kükremesi + sub-bass düşüşü
- Motor: itki ve irtifa ile açılan low-pass filtre; hedefe yaklaşırken hızlanan radar kilit tıkırtısı
- Vuruş: durak başına pentatonik tırmanış C4 D4 E4 G4 A4 C5 D5, zirvede C6 akoru
- Yanma: güç kesilme (pitch drop) + paraşüt açılışında hava "puf"u
- Ödül: 3 notalı kutlama; PS5 zirvesi: polifonik synth fanfarı + havai fişek çatırtıları
- Admin → Genel & Kurallar → Ses: ana ses %0–100, bekleme sesi aç/kapa, test butonları

## Game Feel & Juice

- **Hit-Stop:** isabette 35 ms hareket dondurma (yalnız parlama + halka dalgası sürer), ardından roket ileri fırlar. Motor zamanlaması etkilenmez.
- **İsabet kalitesi (yalnız geri bildirim):** iç %25 MÜKEMMEL (altın kıvılcım, güçlü kamera darbesi) · orta HARİKA (yeşil şok dalgası) · dış %10 KIL PAYI / SON ANDA (turuncu).
- **Geç basma toleransı:** Admin → Genel → "Geç basma toleransı" (varsayılan 18 ms, 0 = kapalı). Durak toleransının %25'ini asla aşmaz (PS5 ±12 ms → en fazla 3 ms); stok/limit engeli ve kazanma oranı müdahalesi olan duraklarda hiç uygulanmaz.
- **Çift basma kilidi:** kabul edilen basıştan sonraki 180 ms içindeki basışlar yok sayılır (Mod B'de "devam"ın ardından kazara ikinci basış durağı yakmaz).
- **Tempo:** Durak 4–6 odak vinyeti + sıkılaşan gerilim sesi · Durak 7–8 kalp atışı kamera nabzı + altın bloom parlamaları.
- **Arayüz:** ekran kenarı enerji darbesi (120 ms), sağda büyüyen kombo rozeti (x2 … x8 ZİRVE!), yaylı ekran geçişleri.

## Oyun Ekonomisi & Denge (Admin → Ekonomi & Denge)

- **Hazır senaryolar:** Mod 1 Kontrollü · Mod 2 Dengeli (önerilen, yeni kurulum varsayılanı) · Mod 3 Happy Hour. Yalnızca hız / tolerans / kazanma oranı / büyük ödül kilidini değiştirir; stok, ödül adları ve limitler korunur.
- **Tahmini başarı:** her durak için geçme ve kümülatif ulaşma olasılığı, 100 oyunda beklenen ödül, "stok ≈ kaç oyuna yeter" ve kayıtlardan ölçülen gerçek geçme oranı (`src/lib/economy.ts`).
  - Dengeli eğri tahmini ulaşma: D2 %93 · D5 %46 · D8 ≈ %1.2 (kalabalık modeli: %30 acemi / %50 ortalama / %20 usta).
- **Stok bitince:** TÜKENDİ (geçilemez) · A: alt durağın ödülü · B: yedek / sürpriz ödül havuzu (havuz bitince alt durak).
- **Büyük ödül zaman kilidi:** Durak 7/8 kazanıldıktan sonra X dk o durağın penceresi kapanır; kulede 🔒 süre görünür.
- **Turbo Boost (2+ stamp):** ilk 2 durakta +%20 hedef penceresi. Seçim: oyuncu ekranı (← →) veya görevli tuşu.

## Etkinlik Şovu: Attract Mode & Şampiyon Ekranı

**Attract Mode (otomatik demo uçuşu).** Bekleme ekranına geçildikten 3 sn sonra roket otopilotla 8 durağı tırmanır: isabet partikülleri, sinematik yan kamera açıları, zirve şovu; sonra rampaya döner ve döngü tekrarlar. Demo **sessizdir**, stok düşmez, log yazılmaz, hak tüketmez. Üstte nefes alan çağrı katmanı: *SPACE TUŞUNA BAS VE FIRLAT!* + *ZİRVEDE {8. durak ödülü} VAR • ŞANSINI DENE!*. Oyuncu SPACE'e bastığı anda demo sahneden silinir ve gerçek oyun Durak 1'den başlar. Yönetici paneli açıkken demo durur.

**Şampiyon Kutlama & Fotoğraf Ekranı.** Büyük ödül kazanılınca (varsayılan: Durak 7 ve 8) standart sonuç kartı yerine açılır: *👑 INDIE CORE ŞAMPİYONU!* + ödül + tarih/saat + ödül kodu; 3D sahnede altın hale, konfeti yağmuru ve havai fişekler, zafer fanfarı.
- **Otomatik sıfırlama yok**; SPACE/Enter da kapatmaz. Ekran görevli onayına kadar sabit kalır.
- Sağ alttaki **"GÖREVLİ ONAYI: YENİ OYUNCUYA GEÇ"** → yönetici PIN'i veya **3 sn basılı tutma** → bekleme ekranı.
- Ayar: Admin → Genel & Kurallar → *Şampiyon kutlama ekranı*: **Durak 7 ve 8 / Sadece Durak 8 / Kapalı**. Yedek/sürpriz havuz ödülleri şampiyon ekranı açmaz.

## HUD Düzeni (1920×1080)

- **Sol:** 3D kabartmalı logo butonu, 3 adımlı "Nasıl Oynanır", Son Kazananlar akışı.
- **Orta:** Durak hapı, geri sayım, zıplayan TAM İSABET/HARİKA/SÜPER yazıları, "ŞİMDİ BAS" göstergesi, dev SPACEBAR tuşu.
- **Sağ:** 8 ödül kartı, stok hapları, irtifa rayı, altın PS5 kartı.

Fontlar (Fredoka + Rubik) `@fontsource` ile yerel paketlenir; Türkçe karakterler (latin-ext) dahildir.

## Kısayollar

| Kısayol | İşlev |
|---|---|
| `SPACE` | Oyunu başlat / ateşle / (Mod B) devam et |
| `Ctrl + Shift + A` | Gizli yönetici paneli (PIN ister) |
| Sağ üst köşeye 2 sn içinde 5 tık | Yönetici paneli (dokunmatik/fare) |
| `Ctrl + Shift + Q` (veya X) | Uygulamadan / kiosk'tan çıkış (PIN + onay) |
| `Ctrl + Shift + Enter` | Görevli onayı: +1 oyun hakkı ("Görevli onayı" açıksa) |
| `Ctrl + Shift + T` | Görevli: sonraki oyun Turbo Boost (2+ stamp; stamp modu "Görevli verir") |
| `M` | Sesi anında kapat / aç (sol alt köşede durum ikonu) |
| `Esc` | **Duraklatma menüsü** (her ekranda, demo uçuşu dahil): Oyuna Dön · Ses Aç/Kapat · Ayarlar (PIN) · Oyundan Çık (PIN). Menü açıkken oyun/demo donar; tekrar Esc ile devam. Yönetici panelinde Esc paneli kapatıp menüye döner. |

Yönetici PIN'i **sabittir** ve görevlilere ayrıca bildirilir; düz metni bu repoda **yoktur** (repo herkese açık). Kodda yalnızca SHA-256 özeti tutulur (`src/lib/defaults.ts` → `ADMIN_PIN_SHA256`); girilen PIN özetlenip bununla karşılaştırılır (`src/lib/pin.ts`). Tüm PIN noktaları (Ayarlar / admin paneli, Oyundan Çık ve `Ctrl + Shift + Q`, şampiyon ekranı görevli onayı, kiosk çıkış uç noktası, Electron ana süreci) aynı özeti kullanır. PIN ekranında rakamlar gösterilmez (yalnızca ••••). Panelde PIN değiştirme seçeneği yoktur; JSON yedekten geri yükleme ve "Fabrika Ayarına Döndür" PIN'i etkilemez (ayarlarda PIN alanı yoktur). `npm run ship`, özet beklenen değerden farklıysa yayın yapmaz. Not: 4 haneli PIN'in özeti tahminle bulunabilir; bu yöntem PIN'i yalnızca kodu okuyanlardan gizler — asıl koruma kioskun fiziksel erişim denetimidir.

## Mekanik

- Roket her durak çizgisine `Hız (ms)` sürede ulaşır. Çizgiye tam ulaşma anından `± Tolerans (ms)` içinde SPACE'e basmak başarılı sayılır; ekrandaki hedef bölgesi tam olarak bu pencereye göre çizilir.
- **Kazanma %** < 100 ise, zar tutmadığında gerçek pencere görünen bölgenin içinde %20'ye daraltılıp bir kenara kaydırılır (micro-slip).
- **Stok 0** veya **günlük/saatlik limit dolu** ise: "TÜKENDİ · Geçilemez" modunda pencere tamamen kapanır; "Alt Ödüle Düş" modunda durak geçilebilir, ödül stokta olan bir alt durağa düşer.
- **Mod A (Güvenli):** Yanınca son geçilen durağın ödülü. **Mod B (Risk):** Her duraktan sonra SPACE = devam, beklerse ödülü alır; yanarsa yalnızca 1. durak teselli ödülü.

## Veri

Ayarlar, stoklar ve oyun geçmişi tarayıcının LocalStorage'ında tutulur (aynı bilgisayar + aynı tarayıcı profili). Panel → İstatistik & Log'dan CSV/JSON dışa aktarılabilir. Etkinlik sonunda yedek almayı unutmayın.

## Yapı

```
src/
  game/engine.ts      Canvas oyun döngüsü, zamanlama, partiküller
  game/rocket.ts      Vektör roket çizimi
  game/runtime.ts     Micro-slip/stok mantığı, ödül çözümleme
  lib/audio.ts        Web Audio sentez sesleri
  lib/store.ts        LocalStorage, limitler, CSV/JSON export
  lib/defaults.ts     Varsayılan 8 durak ve ayarlar
  components/         Attract, Oyun, Sonuç, Pilot kaydı, PIN, Admin paneli
```
