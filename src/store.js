// Bu dosya index.html'den Faz 1'de ayrildi. Icerik birebir tasindi.
// localStorage katmani: anahtarlar, yukleme, kayit, seed kapisi.
// ═══════════════════════════════════════
// DATA LAYER
// ═══════════════════════════════════════
var LS_TX    = 'portfolio_tx_v1';
var LS_KUR   = 'portfolio_kur_v1';
var LS_TAX   = 'portfolio_tax_v1';
var LS_PRICE = 'portfolio_prices_v1';
var LS_NOTES = 'portfolio_notes_v1';
var LS_DAYCHANGE = 'portfolio_daychange_v1';
var LS_SEED_VER = 'portfolio_seed_ver';
// Faz 8 oncesi mekanizmanin biraktigi emniyet kopyasi. Artik yazilmiyor
// (tohum mevcut islemlerin uzerine yazmadigi icin gerek kalmadi), ama eski
// kopyasi olan cihazlar ayarlardan geri yukleyebilsin diye okunuyor.
var LS_TX_PREV  = 'portfolio_tx_prev_v1';
// Tohum surumu. Artik yalnizca tanilama ve Faz 8 gecisi icin; veri
// uzerine yazmaz. Yeni islemler eklerken bumplamaya gerek yok: ekleme,
// kaydin kimligi daha once uygulanmadiysa kendiliginden olur.
var CURRENT_SEED_VER = '20261212-stmt';
var LS_VERGI_OVERRIDE = 'portfolio_vergi_override_v1';

// Transactions: [{id, ticker, sector, side:'buy'|'sell', qty, price, komisyon, date, note}]
var txData = [];
try { var _t=localStorage.getItem(LS_TX); if(_t) txData=JSON.parse(_t); } catch(e){}
// Geçmiş işlemlere owner alanı ekle (varsayılan: eda)
txData.forEach(function(tx){ if(!tx.owner) tx.owner='eda'; });

// Kur database
var kurData = {};
try { var _k=localStorage.getItem(LS_KUR); if(_k) kurData=JSON.parse(_k); } catch(e){}
// Pre-load TCMB rates for any dates not already manually entered
(function(){
  var changed = false;
  Object.keys(TCMB_KUR).forEach(function(d){
    if(!kurData[d]){ kurData[d]=TCMB_KUR[d]; changed=true; }
  });
  if(changed) try{localStorage.setItem(LS_KUR,JSON.stringify(kurData));}catch(e){}
})();

// Tax extra data (komisyon overrides etc)
var taxExtra = {};
try { var _tx=localStorage.getItem(LS_TAX); if(_tx) taxExtra=JSON.parse(_tx); } catch(e){}

// Current prices (manually entered)
var prices = {};
try { var _p=localStorage.getItem(LS_PRICE); if(_p) prices=JSON.parse(_p); } catch(e){}

// Day change data: { TICKER: { change, changePct, previousClose } }
var dayChange = {};
try { var _dc=localStorage.getItem(LS_DAYCHANGE); if(_dc) dayChange=JSON.parse(_dc); } catch(e){}

// Ticker notes
// Gecmis gunluk kapanis fiyatlari: { TICKER: {'YYYY-MM-DD': kapanis} }
// Performans grafigi icin. Bir kez cekilir, localStorage'da kalir; ucak
// modunda da grafik calisir. Yedek dosyasina DAHIL EDILMEZ: hacimli ve
// her an yeniden cekilebilir, kullanicinin kendi verisi degil.
var LS_PRICEHIST = 'portfolio_pricehist_v1';
var priceHist = {};
var priceHistMeta = {};
try { var _ph=localStorage.getItem(LS_PRICEHIST); if(_ph){ var _o=JSON.parse(_ph);
  priceHist=_o.gun||{}; priceHistMeta=_o.meta||{}; } } catch(e){}
function savePriceHist(){
  try{ localStorage.setItem(LS_PRICEHIST, JSON.stringify({gun:priceHist, meta:priceHistMeta})); }
  catch(e){ /* kota dolabilir; grafik olmadan da uygulama calisir */ }
}

// Sembol -> sirket adi. Fiyat guncellemesinde Yahoo'dan gelir ve saklanir;
// cevrimdisiyken de pozisyon satirlarinda ad gorunsun diye.
var LS_NAMES = 'portfolio_names_v1';
var tickerNames = {};
try { var _tn=localStorage.getItem(LS_NAMES); if(_tn) tickerNames=JSON.parse(_tn); } catch(e){}
function saveNames(){ try{localStorage.setItem(LS_NAMES,JSON.stringify(tickerNames));}catch(e){} }

// Fiyatlarin en son ne zaman cekildigi. Verinin tazeligini ayarlar sayfasinda
// gostermek icin; yedege dahil edilmez (eski bir damga yaniltici olur).
var LS_PRICEAT = 'portfolio_price_updated_v1';
var priceUpdatedAt = null;
try { priceUpdatedAt = localStorage.getItem(LS_PRICEAT) || null; } catch(e){}
function savePriceUpdatedAt(iso){
  priceUpdatedAt = iso;
  try{ localStorage.setItem(LS_PRICEAT, iso); }catch(e){}
}

var tickerNotes = {};
try { var _n=localStorage.getItem(LS_NOTES); if(_n) tickerNotes=JSON.parse(_n); } catch(e){}

// YİÜFE aylık endeks verisi: { 'YYYY-MM': value }
var LS_YUFE = 'portfolio_yufe_v1';
// TÜİK Yİ-ÜFE (Yurt İçi ÜFE) aylık endeks değerleri — GVK 81/3 endeksleme için
var yufeData = {};
try { var _yf=localStorage.getItem(LS_YUFE); if(_yf) yufeData=JSON.parse(_yf); } catch(e){}
function saveYufe(){ try{localStorage.setItem(LS_YUFE,JSON.stringify(yufeData));}catch(e){} }
// Elle girilmemiş aylar için TÜİK değerlerini önyükle
(function(){
  var changed=false;
  Object.keys(TUIK_YUFE).forEach(function(m){
    if(!yufeData[m]){ yufeData[m]=TUIK_YUFE[m]; changed=true; }
  });
  if(changed) saveYufe();
})();

// Dış para hareketleri: [{id, owner, date, tryAmount, type, desc}]
// Tohum katmanı BİRLEŞTİRİCİDİR: yalnızca id'si bulunmayan satırları ekler,
// kullanıcının eklediğini veya düzelttiğini asla silmez/üzerine yazmaz.
// (txData'daki "seed sürümü değişince üzerine yaz" davranışı burada YOK.)
var LS_CASH = 'portfolio_cash_v1';
var cashData = [];
try { var _c=localStorage.getItem(LS_CASH); if(_c) cashData=JSON.parse(_c); } catch(e){}
function saveCash(){ try{localStorage.setItem(LS_CASH,JSON.stringify(cashData));}catch(e){} }
(function(){
  if (typeof IBKR_SEED_CASH === 'undefined') return;
  var mevcut = {};
  cashData.forEach(function(cf){ if(cf && cf.id) mevcut[cf.id]=true; });
  var eklendi = false;
  IBKR_SEED_CASH.forEach(function(cf){
    if(!mevcut[cf.id]){ cashData.push(JSON.parse(JSON.stringify(cf))); eklendi=true; }
  });
  if(eklendi){
    cashData.sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
    saveCash();
  }
})();

// Kisi filtresi tercihi: null = birlesik (varsayilan), 'eda' | 'mustafa' = tek kisi.
// Kullanicinin 2026-12-12'deki secimi: varsayilan birlesik, istege bagli ayri, hatirlansin.
var LS_OWNER_FILTER = 'portfolio_owner_filter_v1';
var curOwnerFilter = null;
try {
  var _of = localStorage.getItem(LS_OWNER_FILTER);
  if(_of === 'eda' || _of === 'mustafa') curOwnerFilter = _of;
} catch(e){}
function setOwnerFilter(o){
  curOwnerFilter = (o === 'eda' || o === 'mustafa') ? o : null;
  try {
    if(curOwnerFilter) localStorage.setItem(LS_OWNER_FILTER, curOwnerFilter);
    else localStorage.removeItem(LS_OWNER_FILTER);
  } catch(e){}
}

// Manuel vergi matrah overrides: { txId: tryValue } (endeksleme için)
var vergiOverride = {};
try { var _vo=localStorage.getItem(LS_VERGI_OVERRIDE); if(_vo) vergiOverride=JSON.parse(_vo); } catch(e){}

function saveTx()    { try{localStorage.setItem(LS_TX,    JSON.stringify(txData));}catch(e){} }
function saveKur()   { try{localStorage.setItem(LS_KUR,   JSON.stringify(kurData));}catch(e){} }
function saveTax()   { try{localStorage.setItem(LS_TAX,   JSON.stringify(taxExtra));}catch(e){} }
function savePrices(){ try{localStorage.setItem(LS_PRICE, JSON.stringify(prices));}catch(e){} }
function saveNotes()     { try{localStorage.setItem(LS_NOTES,     JSON.stringify(tickerNotes));}catch(e){} }
function saveDayChange() { try{localStorage.setItem(LS_DAYCHANGE, JSON.stringify(dayChange));}catch(e){} }
function saveVergiOverride(){ try{localStorage.setItem(LS_VERGI_OVERRIDE,JSON.stringify(vergiOverride));}catch(e){} }

// IBKR Import — real trades with commissions
//
// MALIYET KONVANSIYONU — opsiyon atamasindan (assignment/exercise) gelen lotlar
// assigned:true ile isaretlidir. Bu lotlarda maliyet (satista hasilat) STRIKE
// fiyatidir, yani fiilen odenen/alinan tutar. IBKR kendi raporunda opsiyon
// primini hisse maliyetine mahsup eder (or. MU 257.50 -> 253.028,
// RCAT 10.50 -> 10.0305); burada bilerek mahsup edilmez, cunku prim
// OptionFlow uygulamasinda ayrica vergilendiriliyor — aksi halde ayni prim
// iki kez hesaba girer. Kullanici 2026-12-12'de bu yaklasimi onayladi.
// Seed yeniden uretilirse bu konvansiyon korunmalidir.
// ── TOHUM VERISI: ARTIK UZERINE YAZMAZ ──────────────────────────────
// Eskiden seed surumu degisince txData butunuyle degistiriliyordu; elle
// girilen islemler bu yuzden kayboluyordu. Artik yalnizca EKLEME yapilir:
// daha once bu cihaza uygulanmamis tohum kayitlari eklenir, mevcut hicbir
// kayit degistirilmez veya silinmez.
//
// Uygulanan tohum kimlikleri LS_SEED_APPLIED'de tutulur. Bir kayit bir kez
// uygulandiktan sonra kullanici onu silerse geri gelmez.
var LS_SEED_APPLIED = 'portfolio_seed_applied_v1';

// Ayni islemin iki kez girilmesini onlemek icin icerik imzasi. Tohum
// yeniden uretilirken kimlikler degisse bile ayni islem tekrar eklenmez.
function txImza(tx){
  return [(tx.owner||'eda'), String(tx.ticker||'').toUpperCase(), tx.side,
          tx.date, Number(tx.qty), Number(tx.price)].join('|');
}

// ═══════════════════════════════════════
// SEKTORLER
// ═══════════════════════════════════════
// Sembol → sektor. Eski etiketler ("Teknoloji" her seye, "Havacilik" dronlara)
// cok kabaydi. Adlandirma GICS'e yakin ama portfoyun gercek temalarini
// ayirir. Bilinmeyen / belirsiz semboller (PBK, SRXH, ETF'ler) mevcut
// etiketini korur; yalniz buradaki semboller degistirilir.
var SEKTOR_HARITA = {
  // Yari iletken ve donanim
  CRDO:'Yarı İletken', ALMU:'Yarı İletken', AMBA:'Yarı İletken', INTC:'Yarı İletken',
  MRVL:'Yarı İletken', MU:'Yarı İletken', MXL:'Yarı İletken', NVDA:'Yarı İletken',
  TSM:'Yarı İletken', SMH:'Yarı İletken',
  LITE:'Optik ve Ağ', LPTH:'Optik ve Ağ', POET:'Optik ve Ağ',
  VPG:'Elektronik Bileşen',
  // Yazilim ve yapay zeka
  ANT:'Yapay Zeka', SOUN:'Yapay Zeka', PATH:'Yazılım', IONQ:'Kuantum Bilişim',
  META:'Sosyal Medya', SHOP:'E-Ticaret',
  // Uzay, savunma, robotik
  LUNR:'Uzay ve Havacılık', RKLB:'Uzay ve Havacılık', SPCX:'Uzay ve Havacılık',
  ASTS:'Uzay ve Havacılık', FLY:'Uzay ve Havacılık',
  ONDS:'Savunma ve Dron', AIRO:'Savunma ve Dron', DPRO:'Savunma ve Dron', RCAT:'Savunma ve Dron',
  SERV:'Robotik',
  // Enerji ve altyapi
  VRT:'Veri Merkezi Altyapı', DGXX:'Veri Merkezi Altyapı', ETN:'Elektrikli Ekipman',
  MOD:'Termal Yönetim',          // Modexus (eski Modine): veri merkezi sogutma + HVAC
  PBK:'Yenilenebilir Enerji',    // gunes enerjisi (kullanici bilgisi)
  SRXH:'Holding ve Yatırım',     // SRx Global: yapay zeka destekli yatirim platformu
  AMPX:'Batarya ve Depolama', EOSE:'Batarya ve Depolama', TE:'Yenilenebilir Enerji',
  CEG:'Elektrik Üretimi', VST:'Elektrik Üretimi', CCJ:'Uranyum ve Nükleer',
  NEXA:'Madencilik',
  // Otomotiv
  TSLA:'Elektrikli Araç', THRM:'Otomotiv Parçaları',
  // Saglik
  LLY:'İlaç ve Biyoteknoloji', RXRX:'İlaç ve Biyoteknoloji', RZLT:'İlaç ve Biyoteknoloji',
  HIMS:'Dijital Sağlık',
  // Finans
  SOFI:'Fintech', SEZL:'Fintech'
};
function sektorGuncelle(ticker, mevcut){
  return SEKTOR_HARITA[String(ticker||'').toUpperCase()] || mevcut;
}
// Secim listelerinin ve grafik renklerinin tek kaynagi.
var SEKTOR_RENKLERI = {
  'Yarı İletken':'#0A84FF', 'Optik ve Ağ':'#64D2FF', 'Elektronik Bileşen':'#5AC8FA',
  'Yapay Zeka':'#5E5CE6', 'Yazılım':'#7D7AFF', 'Kuantum Bilişim':'#AF52DE',
  'Sosyal Medya':'#FF375F', 'E-Ticaret':'#BF5AF2',
  'Uzay ve Havacılık':'#32ADE6', 'Savunma ve Dron':'#6E7B8B', 'Robotik':'#00C7BE',
  'Veri Merkezi Altyapı':'#FF9F0A', 'Elektrikli Ekipman':'#C9A227', 'Termal Yönetim':'#A2845E', 'Holding ve Yatırım':'#8E8E93',
  'Batarya ve Depolama':'#FF6B35', 'Yenilenebilir Enerji':'#30D158',
  'Elektrik Üretimi':'#E0A100', 'Uranyum ve Nükleer':'#8DB600', 'Madencilik':'#8D6E63',
  'Elektrikli Araç':'#FF453A', 'Otomotiv Parçaları':'#D9534F',
  'İlaç ve Biyoteknoloji':'#34C759', 'Dijital Sağlık':'#4DB6AC',
  'Fintech':'#FFD60A'
};
var SEKTOR_LISTESI = Object.keys(SEKTOR_RENKLERI).concat(
  ['Hisse ETF','Tahvil ETF','Kripto ETF','Gayrimenkul ETF','Enerji','Sağlık','Finans','Sanayi','Diğer']);

// Tek seferlik: mevcut kayitlarin yalniz "sector" alani yeni adlara cekilir.
// Baska hicbir alan (adet, fiyat, tarih, sahip...) degismez. Kullanici
// sonradan elle degistirirse bir daha ezilmez (bayrak).
var LS_SEKTOR_MIGR = 'portfolio_sector_migr_v1';
// Surum 1: ilk harita. Surum 2: MOD, PBK, SRXH eklendi. Eski surumde olan
// cihazlarda yalniz yeni eklenen semboller guncellenir (elle duzenlemeler ezilmez).
var SEKTOR_MIGR_SURUM = '2';
var SEKTOR_V2_YENI = ['MOD','PBK','SRXH'];

(function tohumuUygula(){
  var uygulanan = {};
  var kayitliVar = false;
  try {
    var _sa = localStorage.getItem(LS_SEED_APPLIED);
    if (_sa) { JSON.parse(_sa).forEach(function(id){ uygulanan[String(id)] = 1; }); kayitliVar = true; }
  } catch(e){}

  // Gecis: bu cihazda eski mekanizma calismissa, uygulanan listesi yoktur.
  if (!kayitliVar) {
    var damga = null;
    try { damga = localStorage.getItem(LS_SEED_VER); } catch(e){}
    if (damga === CURRENT_SEED_VER) {
      // Bu tohum surumu zaten butunuyle yazilmis. Hepsini uygulanmis say ki
      // kullanicinin sildigi kayitlar geri gelmesin.
      IBKR_SEED_TX.forEach(function(tx){ uygulanan[String(tx.id)] = 1; });
    } else if (txData.length) {
      // Daha eski bir tohum uygulanmis. Halihazirda duran kayitlari
      // uygulanmis say, yalnizca gercekten yeni olanlar eklensin.
      var mevcutId = {}, mevcutImza = {};
      txData.forEach(function(tx){ mevcutId[String(tx.id)] = 1; mevcutImza[txImza(tx)] = 1; });
      IBKR_SEED_TX.forEach(function(tx){
        if (mevcutId[String(tx.id)] || mevcutImza[txImza(tx)]) uygulanan[String(tx.id)] = 1;
      });
    }
  }

  var varId = {}, varImza = {};
  txData.forEach(function(tx){ varId[String(tx.id)] = 1; varImza[txImza(tx)] = 1; });

  var eklendi = 0;
  IBKR_SEED_TX.forEach(function(tx){
    var k = String(tx.id);
    if (uygulanan[k] || varId[k] || varImza[txImza(tx)]) return;
    var kopya = JSON.parse(JSON.stringify(tx));
    if (!kopya.owner) kopya.owner = 'eda';
    kopya.sector = sektorGuncelle(kopya.ticker, kopya.sector);
    txData.push(kopya);
    varId[k] = 1; varImza[txImza(kopya)] = 1;
    eklendi++;
  });

  // Her tohum kaydi bundan sonra "uygulanmis" sayilir: kullanici silerse
  // bir daha geri gelmez.
  IBKR_SEED_TX.forEach(function(tx){ uygulanan[String(tx.id)] = 1; });
  try {
    localStorage.setItem(LS_SEED_APPLIED, JSON.stringify(Object.keys(uygulanan)));
    localStorage.setItem(LS_SEED_VER, CURRENT_SEED_VER);
  } catch(e){}

  // Sektor gocu (surum basina bir kez).
  var sektorDegisti = 0, migrSurum = null;
  try { migrSurum = localStorage.getItem(LS_SEKTOR_MIGR); } catch(e){}
  if (migrSurum !== SEKTOR_MIGR_SURUM) {
    txData.forEach(function(tx){
      var tk = String(tx.ticker||'').toUpperCase();
      if (migrSurum === '1' && SEKTOR_V2_YENI.indexOf(tk) === -1) return;
      var yeni = sektorGuncelle(tx.ticker, tx.sector);
      if (yeni !== tx.sector) { tx.sector = yeni; sektorDegisti++; }
    });
    try { localStorage.setItem(LS_SEKTOR_MIGR, SEKTOR_MIGR_SURUM); } catch(e){}
  }

  if (eklendi || sektorDegisti) saveTx();

  // Fiyatlar yalnizca bos olanlar icin doldurulur; guncel fiyatin uzerine
  // asla yazilmaz.
  var fiyatDegisti = false;
  Object.keys(IBKR_SEED_PRICES).forEach(function(t){
    if (prices[t] === undefined) { prices[t] = IBKR_SEED_PRICES[t]; fiyatDegisti = true; }
  });
  if (fiyatDegisti) savePrices();
})();

// ═══════════════════════════════════════
// ISLEM YAZMA (Faz 4)
// ═══════════════════════════════════════
// Tek giris noktasi: her degisiklik buradan gecer ve kaydedilir.
// id'ler hem sayi hem metin olabilir (eski tohum kayitlari sayi,
// yeni kayitlar Date.now()), bu yuzden karsilastirma metin uzerinden.
function txBul(id){
  var ara = String(id);
  for(var i=0;i<txData.length;i++) if(String(txData[i].id) === ara) return txData[i];
  return null;
}

function txEkle(kayit){
  if(!kayit || !kayit.ticker) throw new Error('Sembol gerekli');
  if(!(kayit.qty > 0))        throw new Error('Adet sıfırdan büyük olmalı');
  if(!(kayit.price > 0))      throw new Error('Fiyat sıfırdan büyük olmalı');
  if(!kayit.date)             throw new Error('Tarih gerekli');
  var yeni = {
    id: kayit.id != null ? kayit.id : Date.now(),
    ticker: String(kayit.ticker).trim().toUpperCase(),
    sector: kayit.sector || 'Diğer',
    side: kayit.side === 'sell' ? 'sell' : 'buy',
    qty: Number(kayit.qty),
    price: Number(kayit.price),
    komisyon: Number(kayit.komisyon) || 0,
    date: kayit.date,
    owner: kayit.owner || 'eda'
  };
  if(kayit.note)     yeni.note = kayit.note;
  if(kayit.assigned) yeni.assigned = true;
  if(kayit.lotMatch) yeni.lotMatch = kayit.lotMatch;
  txData.push(yeni);
  saveTx();
  return yeni;
}

// Yalnizca verilen alanlari degistirir. lotMatch, assigned ve note gibi
// alanlara dokunulmaz — duzenleme ekraninda gosterilmeseler de korunurlar.
function txGuncelle(id, yama){
  var tx = txBul(id);
  if(!tx) throw new Error('İşlem bulunamadı');
  if(yama.qty   !== undefined && !(Number(yama.qty)   > 0)) throw new Error('Adet sıfırdan büyük olmalı');
  if(yama.price !== undefined && !(Number(yama.price) > 0)) throw new Error('Fiyat sıfırdan büyük olmalı');
  if(yama.ticker !== undefined){
    var t = String(yama.ticker).trim().toUpperCase();
    if(!t) throw new Error('Sembol gerekli');
    tx.ticker = t;
  }
  if(yama.sector   !== undefined) tx.sector   = yama.sector;
  if(yama.side     !== undefined) tx.side     = yama.side === 'sell' ? 'sell' : 'buy';
  if(yama.qty      !== undefined) tx.qty      = Number(yama.qty);
  if(yama.price    !== undefined) tx.price    = Number(yama.price);
  if(yama.komisyon !== undefined) tx.komisyon = Number(yama.komisyon) || 0;
  if(yama.date     !== undefined) tx.date     = yama.date;
  if(yama.owner    !== undefined) tx.owner    = yama.owner;
  saveTx();
  return tx;
}

function txSil(id){
  var ara = String(id);
  var once = txData.length;
  for(var i=txData.length-1;i>=0;i--) if(String(txData[i].id) === ara) txData.splice(i,1);
  if(txData.length === once) throw new Error('İşlem bulunamadı');
  // Silinen islemin elle girilmis vergi matrahi da anlamini yitirir
  if(typeof vergiOverride !== 'undefined' && vergiOverride[ara] !== undefined){
    delete vergiOverride[ara];
    if(typeof saveVergiOverride === 'function') saveVergiOverride();
  }
  saveTx();
  return once - txData.length;
}
