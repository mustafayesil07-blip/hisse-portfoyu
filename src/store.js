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
var LS_TX_PREV  = 'portfolio_tx_prev_v1'; // seed guncellenmeden once eski islemlerin emniyet kopyasi
var CURRENT_SEED_VER = '20261212-stmt'; // bump this whenever seed data changes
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
if (!txData.length || localStorage.getItem(LS_SEED_VER) !== CURRENT_SEED_VER) {
  // Seed degisiminde mevcut islemler uzerine yazilir; once emniyet kopyasi al
  if (txData.length) {
    try { localStorage.setItem(LS_TX_PREV, JSON.stringify({
      savedAt: new Date().toISOString(),
      fromSeedVer: localStorage.getItem(LS_SEED_VER) || '(bilinmiyor)',
      tx: txData
    })); } catch(e) {}
  }
  txData  = JSON.parse(JSON.stringify(IBKR_SEED_TX));
  prices  = JSON.parse(JSON.stringify(IBKR_SEED_PRICES));
  saveTx(); savePrices();
  try { localStorage.setItem(LS_SEED_VER, CURRENT_SEED_VER); } catch(e) {}
}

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
