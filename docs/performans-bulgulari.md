# Performans grafiği ve getiri hesabı — bulgular

Bu belge, hesap katmanında değişiklik yapılmadan **önce** yazıldı. Vergi motoruna
(`computeVergiRows` ve bağlı her şey) dokunulmadı; aşağıdaki bulgular yalnızca
portföy performans katmanıyla ilgilidir.

Tüm rakamlar birleşik portföy, 20 Aralık 2026 itibarıyla, gerçek Yahoo kapanış
serileriyle (59 sembol) hesaplandı.

## B1 — Grafik piyasa değerini çiziyor, etiket getiriyi gösteriyor (asıl çelişki)

Grafik `adet × kapanış` (piyasa değeri) çiziyordu. Piyasa değeri **hisse
aldıkça artar**; bu getiri değildir. Etiket ise akış düzeltmeli getiriydi.
İkisi farklı büyüklükler olduğu için çelişebiliyordu.

| Dönem | Grafik (değer değişimi) | Etiket (getiri) |
|---|---|---|
| Tümü | 17.063 $ → 57.133 $ = **+%234,8** (yukarı) | **−%43,97** |
| 1A | +%44,8 | +%28,5 |
| YTD | −%33,2 | −%31,8 |

"Tümü" döneminde 81.945 $ net hisse alımı yapılmış; grafik bu alımı kazanç gibi
gösteriyordu.

**Çözüm:** grafik artık piyasa değeri değil, **kümülatif getiri endeksi** çiziyor
ve etiket aynı seriden okunuyor (etiket = grafiğin son noktası).

## B2 — PBK sembolü Yahoo'da farklı bir menkul kıymet; 78 gün çizilemiyordu

Yahoo'daki `PBK` serisi 17 Temmuz 2026'da başlıyor ve 5–10 $ arasında işlem
görüyor. Sizin PBK pozisyonunuz 3 Haziran'da 1,40 $'dan alınıp 21 Eylül'de
0,2885 $'dan satıldı. Seri başka bir enstrüman (sembol çakışması).

`seriTutarliMi` bunu doğru biçimde yakalayıp PBK'yı dışarıda bırakıyordu, ama
bu, PBK'nın elde tutulduğu **her günün** çizilememesi anlamına geliyordu
(3 Haziran – 21 Eylül, 78 iş günü). Sonuçları:

- **6A ve 3A birebir aynı dönemi gösteriyordu** (ikisi de 21 Eylül'de başlıyordu;
  6A aslında 3 aylık bir pencereydi).
- Zincirleme getiri bu boşluğu tek adımda atladığı için bozuluyordu: o adımda
  alım 100.759 $, satım 101.353 $ ve getiri −%23,1 çıkıyordu; payda 212 bin $
  iken gerçek ortalama sermaye ~110 bin $ idi.

**Çözüm:** güvenilmeyen veya eksik serili semboller, **kullanıcının kendi son
işlem fiyatıyla** (ileri taşınarak) değerlenir ve grafik notunda belirtilir.
PBK portföyün ~%4'ü; piyasa fiyatı uydurmak yerine bilinen gerçek fiyat kullanılır.
Atlanan gün 78 → 0, en büyük tek günlük hareket %11,6 (gerçek piyasa hareketi).

## B3 — "Zaman ağırlıklı getiri" etiketi yanlıştı

Analiz bölümü "Time Weighted Return" yazıyordu ama hesap, **tek dönemli
Modified Dietz** idi: sermaye ağırlıklı (money-weighted) bir yaklaşım. Gerçek TWR,
günlük getirilerin zincirlenmesiyle bulunur ve sermayenin büyüklüğünden bağımsızdır.

| Dönem | Modified Dietz | Zincirleme TWR | K/Z (USD) |
|---|---|---|---|
| 1H | +%10,05 | +%10,05 | +5.215 |
| 1A | +%13,36 | +%12,79 | +6.454 |
| 3A | −%16,80 | −%17,70 | −10.675 |
| 6A | −%38,88 | −%38,46 | −46.300 |
| YTD | −%31,82 | −%18,37 | −27.818 |
| 1Y | −%30,05 | −%17,52 | −26.060 |
| Tümü | −%44,07 | −%9,01 | −41.877 |

(Birleşik portföy, 18 Aralık 2026 kapanışı, gerçek Yahoo geçmişi; nihai
uygulamayla yeniden hesaplandı. B5'teki gün kayması düzeltildiği için ilk
prototip tablosundan küçük farklar var.)

"Tümü" TWR'si Dietz'den çok uzak çünkü ilk iki gün 17 bin $'lık küçük bir
pozisyonda +%24 kazanıldı (3 Ekim); TWR bu küçük sermayeli dönemi, sonradan
100 bin $'a çıkan sermayeyle **eşit ağırlıkta** sayar. Dolar kaybı (−41,9 bin $)
ise büyük sermayeli dönemlerden gelir. İkisi de doğru; farklı soruları yanıtlar.
Arayüz her yüzdenin yanında USD tutarını da gösterir.

USD K/Z iki yöntemde **aynı** (aynı akışlar). Yüzdeler, dönem içinde sermaye çok
değiştiğinde (bu portföyde 39 bin $ – 112 bin $) ayrışır: TWR her günü eşit
tartar, Dietz dolar-gün tartar. İkisi de doğru, ama farklı soruları yanıtlar.

**Çözüm:** başlık ve grafik **TWR**'yi (zincirleme) kullanır; Dietz ayrıca
"ortalama sermayeye göre getiri" olarak, doğru adıyla, analiz bölümünde gösterilir.

**Bilinen özellik — yüzde ve tutarın işareti farklı olabilir.** Mustafa, "Tümü":
TWR −%52, kazanç +2.942 $. Sebep: ilk günlerde ~17 bin $'lık sermayede +%24
kazanıldı (+4,1 bin $); sonradan sermaye 1–5 bin $'a düşünce yüzde bazında büyük
kayıplar oldu. TWR bunları eşit ağırlıkla çarptığı için yüzde negatif, dolar
toplamı pozitif çıkar. Bu bir hata değil TWR'nin tanımıdır; ama kullanıcının
şikâyet ettiği türden bir çelişki gibi görünebileceği için arayüz bu durumda
grafiğin altına açık bir not yazar ve testle (`TWR: büyük sermayede kazanç…`)
belgelenmiştir. Grafik ile etiket her zaman aynı işaretlidir.

## B4 — Ana ekrandaki "Toplam getiri" aslında gerçekleşmemiş K/Z

Üst bölümdeki −%18,00 / −12.666 $, açık pozisyonların maliyete göre
**gerçekleşmemiş** K/Z'siydi; kapatılmış pozisyonların zararını içermiyordu.
"Toplam getiri" adı yanıltıcıydı. "YTD" kutusu da Dietz'di (B3).

**Çözüm:** terimler ayrıldı — Gerçekleşmemiş K/Z, Gerçekleşen K/Z, Günlük
değişim, Dönem getirisi (TWR), YTD (TWR), Toplam getiri (TWR, başından beri).

## B5 — Saat dilimi kayması: her gün bir gün geriden değerleniyordu

`isGunleri`, `new Date('YYYY-MM-DDT00:00:00')` (yerel) kurup `toISOString()`
(UTC) ile yazıyordu. Türkiye (UTC+3) gibi UTC'nin doğusundaki bir cihazda:

- `isGunleri('2026-12-14','2026-12-18')` → `12-13 … 12-17` (Pazar günü dahil),
- "yıl başı" `2025-12-31`'e düşüyordu (bu kez rastlantıyla doğru, ama
  `new Date(y,0,1)` mantığı yanlıştı) ve dönem sonu bir gün geri kayıyordu,
- sonuçta her grafik noktası **bir önceki günün kapanışıyla** değerleniyordu.

Mevcut 52 test UTC, İstanbul ve Los Angeles'ta geçiyordu çünkü hiçbiri bu yolu
kapsamıyordu. **Çözüm:** tüm tarih aritmetiği `T00:00:00Z` + `getUTC*` ile
(`gunEkle`, `gunFarki`, `oncekiIsGunu`, `isGunleri`); yalnızca "bugün" kullanıcının
yerel takviminden alınır (`yerelBugun`). Üç saat diliminde (İstanbul, Los Angeles,
Auckland) çalışan testler eklendi.

## Bağımsız doğrulama

FIFO motorunun gerçekleşen K/Z'si + açık pozisyonların gerçekleşmemiş K/Z'si,
seri tabanlı toplam K/Z ile işlem verisinden doğrudan hesaplanan K/Z'yi
karşılaştırır. Aynı fiyatlarla fark yalnızca komisyon işleme farkıdır
(Eda için 247 $ / 49.953 $). Seri K/Z'si ile ilk karşılaştırmada görünen
~4.9 bin $'lık sapma, test ortamındaki tohum fiyatları (11 Aralık ekstresi) ile
canlı kapanışlar arasındaki değerleme farkıydı (5.135 $), hesap hatası değil.
Bu karşılaştırma `test/calc.test.mjs` içinde otomatik testtir.

## Çözülmemiş

- PBK için piyasa fiyatı yok; değerleme son işlem fiyatıdır. PBK'nın 3 Haziran –
  21 Eylül arasındaki gerçek günlük değer dalgalanması bilinmiyor; kayıp,
  satış gününe yığılmış görünür (≈2,1 bin $).
- Hesap düzeyinde (nakit dahil) getiri için 2025 ekstreleri ve nakit bakiye
  takibi gerekir; bu uygulama hisse kolunu ölçer.
