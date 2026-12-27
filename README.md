# Portföy

Hisse senedi portföyü ve Türk vergi matrahı takibi için çerçevesiz (vanilla JS)
bir PWA. Derleme adımı yok, `package.json` yok: dosyalar olduğu gibi yayınlanır.

## Ekranlar

Alt gezinmede üç hedef var:

- **Portföy** — toplam değer, günlük ve dönemsel getiri, performans grafiği,
  pozisyonlar, dağılım (sektör ve hisse kırılımı) ve açılır kapanır analiz
  bölümü (zaman ağırlıklı getiri, risk, en iyi/en kötü, covered call).
- **İşlemler** — arama, filtre, sıralama, ekleme, düzenleme, silme.
- **Vergi** — işlem bazlı matrah tablosu, USD/TRY kuru ve Yİ-ÜFE endeksi girişi.

Fiyat güncelleme, görünüm (açık/koyu/sistem), kişi filtresi, veri denetimi,
yedek alma/yükleme ve sıfırlama üst bardaki `⋯` düğmesindeki ayarlar
sayfasındadır.

## Dosya düzeni

| Dosya | İçerik |
|---|---|
| `index.html` | İskelet. Satır içi `<script>`/`<style>` yok. |
| `assets/app.css` | Tasarım jetonları, açık/koyu tema, tüm bileşen stilleri. |
| `assets/chart.umd.js` | Chart.js 4.4.0 UMD, npm'den paketlenmiş. |
| `src/theme.js` | Tema motoru. CSS'ten **önce** yüklenir, ilk boyamadan önce `data-theme` konsun diye. |
| `src/boot.js` | `APP_VERSION` ve servis çalışanı kaydı. |
| `src/store.js` | localStorage katmanı: anahtarlar, yükleme, kayıt, tohum birleştirme, işlem yazma. |
| `src/calc.js` | Saf hesap. DOM'a dokunmaz, bu yüzden test edilebilir. |
| `src/ui.js` | Sunum: ekranlar, render fonksiyonları, olay bağlantıları. |
| `data/market-data.js` | TCMB kurları ve TÜİK Yİ-ÜFE endeksleri. |
| `data/seed.js` | IBKR ekstrelerinden üretilmiş işlemler ve fiyatlar. |
| `data/cashflow.js` | Hesaba giren/çıkan para hareketleri. |
| `api/quote.js` | Yahoo Finance vekili. Yalnızca Vercel'de çalışır. |
| `sw.js` | Servis çalışanı. Uçak modunda uygulamanın tamamı açılır. |

Betikler klasik `<script>` olarak yüklenir ve tek bir küresel kapsamı paylaşır;
`index.html` içindeki **yükleme sırası önemlidir**.

## Vergi hesabı

Matrah motoru `src/calc.js` içindeki `computeVergiRows` fonksiyonudur ve
donmuş kabul edilir — sunum değişiklikleri ona dokunmaz.

- **FIFO**, tüm geçmiş işlemler üzerinden. Her lot kendi alış tarihindeki
  TCMB USD döviz alış kuruyla TRY'ye çevrilir.
- **Elle lot seçimi** (`lotMatch`): brokerda FIFO yerine belirli lot seçildiyse
  o eşleşme kullanılır. Tabloda `LOT` rozetiyle gösterilir.
- **GVK 81/3 endeksleme**: alım ayının bir önceki ayı ile satış ayının bir
  önceki ayı arasındaki Yİ-ÜFE artışı **%10'u aşarsa** alış maliyeti
  endekslenir. `YE ×oran` rozetiyle gösterilir.
- **Opsiyon ataması** (`assigned`): maliyet ve hasılat strike fiyatı kabul
  edilir; opsiyon primi bu uygulamada vergilendirilmez. `OPS` rozetiyle
  gösterilir. Bu konvansiyon tohum yeniden üretilirse korunmalıdır.
- **Elle matrah girişi**: hesaplanan değerin yerine elle bir tutar yazılabilir
  (`M` rozeti). Hesaplanan değer ipucunda durur, tek dokunuşla geri alınır.

Getiri hesabı hisse kolu üzerinden yürür; uygulama nakit bakiyesi tutmadığı
için hesap düzeyinde para akışlarıyla birleştirilmez. Başlıkta ve grafikte
**zincirlenmiş zaman ağırlıklı getiri (TWR)** vardır (`computePerformans`):
günlük getiriler, alım/satımlar sermaye girişi/çıkışı sayılarak çarpılır.
Grafik kümülatif TWR'yi çizer, etiket onun son noktasıdır. Ortalama sermayeye
göre getiri (Modified Dietz, `computeTradeDietz`) yalnızca karşılaştırma için,
kendi adıyla gösterilir. Performans `performansIslemleri` listesini kullanır:
alış kaydı olmayan satışlar hariç, opsiyon atamaları o günkü kapanıştan, spinoff
para girişi değil. Vergi ve maliyet ham kayıtlarla (strike) hesaplanır. Yahoo serisi işlem fiyatlarıyla uyuşmayan semboller (ör. PBK)
kendi işlem fiyatınızla değerlenir ve grafik notunda belirtilir. Ayrıntı ve
bulgular: `docs/performans-bulgulari.md`. Seri yoksa yüzde üretilmez, `—` yazılır.

## Veri

Her şey `localStorage`'da, cihazda durur. Sunucuya gitmez.

`data/seed.js` **asla mevcut işlemlerin üzerine yazmaz.** Uygulanan tohum
kimlikleri `portfolio_seed_applied_v1`'de tutulur; bir kayıt bir kez
uygulandıktan sonra kullanıcı silerse geri gelmez. Kimliğe ek olarak içerik
imzası (kişi, sembol, yön, tarih, adet, fiyat) ile de tekrar kontrolü yapılır.
`CURRENT_SEED_VER` artık veri silmez ve yeni işlem eklemek için
değiştirilmesi gerekmez.

Yedek alma ayarlar sayfasındadır ve JSON üretir. Geçmiş fiyat serisi yedeğe
dahil edilmez: hacimlidir ve her an yeniden çekilebilir.

## Test

Bağımlılık yok; Node'un kendi test koşucusu kullanılır.

```
node --test "test/*.test.mjs"
```

`test/harness.mjs` uygulama dosyalarını bir `vm` kumbarasında, sahte bir DOM ve
`localStorage` ile çalıştırır. `test/golden/baseline.json` dört kişi-yıl için
matrah toplamlarını dondurur; bu sayılar bilerek değiştirilmedikçe sabit
kalmalıdır.

## Yayın

`main` dalına her birleştirmede iki yere birden gider:

- **Vercel** — `api/quote` yalnızca burada çalışır, dolayısıyla fiyat çekme
  her iki ortamda da Vercel'e gider (`PROXY_BASE`).
- **GitHub Pages** — statik dosyalar.

Sürüm `src/boot.js` içindeki `APP_VERSION`, önbellek adı `sw.js` içindeki
`CACHE`. Her yayında ikisi de artırılır, aksi halde servis çalışanı eski
dosyaları servis etmeye devam eder.

Uygulama hiçbir dış kaynağa bağlı değildir: yazı tipi sistemden gelir
(iOS'ta SF Pro), Chart.js uygulamayla birlikte paketlenir. Bu yüzden uçak
modunda görünüm ve işlevsellik birebir aynı kalır.
