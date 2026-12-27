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

**Düzeltme (27 Aralık 2026):** Bu belgede daha önce Mustafa "Tümü" için
"TWR −%52, kazanç +2.942 $" sonucu TWR'nin doğal özelliği diye açıklanmıştı.
Yanlıştı: kaynağı alış kaydı olmayan satışlardı (bkz. B6). Yukarıdaki tablodaki
rakamlar ve "+%24 kazanıldı" açıklaması da B6–B8 öncesine aittir.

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

---

# İkinci denetim (27 Aralık 2026)

Formül ayrı bir kodla baştan yazılıp 7 dönem × 3 görünümde karşılaştırıldı;
formül doğruydu, sorunlar girdilerdeydi.

- **B6 — Alış kaydı olmayan satışlar:** Mustafa, 3 Ekim 2025, 30 SGOV ve 7 ETF
  (4.101 $ hasılat). Hasılatın tamamı kâr sayılıyordu; birleşik görünümde eksik
  30 SGOV Eda'nın adedinden de düşülüyordu. Artık kişi bazında, kayıtlı adetle
  sınırlanır (`performansIslemleri`) ve arayüzde bildirilir. Vergi motoruna
  dokunulmadı: Mustafa 2025 matrahı (125.411 ₺) aynı eksikten etkileniyor.
- **B7 — Geçmiş fiyat bir kez iniyordu:** artık fiyat güncellemesinden sonra
  eskiyen seriler yenilenir (`gecmisiYenilenecekler`). Seans ortasında gelen
  son gün atılır (New York 16:20). Grafik son gerçek kapanışta biter.
- **B8 — Opsiyon ataması:** performansta strike yerine o günün kapanışı; fark
  Analiz'de "Opsiyon atama etkisi". Vergi ve maliyet strike'ta kalır.
- **B9 — MOD/THRM ayrılması** para girişi sayılmaz (378,92 $ dönem kayması).
- **B10 — "Bugün"** piyasa değeriyle aynı fiyatı kullanır, gün içi alım/satımı
  hesaba katar; piyasa kapalıyken "Son seans (tarih)" yazar.

Özdeşlik (testli): gerçekleşen + gerçekleşmemiş K/Z = performans kazancı + atama
etkisi. 24 Aralık kapanışı, birleşik: −46.192 = −13.337 + (−32.855).

| Birleşik | Önce | Sonra |
|---|---|---|
| 1H | −%2,41 | −%2,41 |
| 1A | +%16,07 | +%16,07 |
| 3A | −%19,40 | −%18,94 |
| 6A | −%32,65 | −%33,11 |
| YTD | −%18,69 | −%12,43 |
| 1Y | −%20,71 | −%14,54 |
| Tümü | −%9,36 | −%2,51 |

Açık kalanlar: temettü, ileride olacak hisse bölünmeleri, endeks kıyası.
