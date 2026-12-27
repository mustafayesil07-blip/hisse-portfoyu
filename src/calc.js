// Bu dosya index.html'den Faz 1'de ayrildi. Icerik birebir tasindi.
// Saf hesaplama katmani: DOM'a dokunmaz.
// ─── SECTOR COLOR MAP ─────────────────
// Sektor renkleri. Tum sektorler burada yok; portfoye yeni bir sektor
// girdiginde hepsi griye dusmesin diye ada gore sabit bir renk atanir.
// Anahtarlar normallestirilerek aranir: 'Saglik' ile 'Sağlık' ayni renge gider.
var SECTOR_PALET = [
  '#0A84FF', '#30D158', '#BF5AF2', '#FF9F0A', '#FF375F', '#32ADE6',
  '#5E5CE6', '#FF6B35', '#00C7BE', '#C9A227', '#A2845E', '#AF52DE'
];
function sektorAnahtar(ad){
  return String(ad||'')
    .toLocaleLowerCase('tr')
    .replace(/ı/g,'i').replace(/ğ/g,'g').replace(/ü/g,'u')
    .replace(/ş/g,'s').replace(/ö/g,'o').replace(/ç/g,'c')
    .replace(/[^a-z]/g,'');
}
var _SEKTOR_RENK = {
  teknoloji:'#0A84FF', yazilim:'#5E5CE6', eticaret:'#BF5AF2',
  sosyalmedya:'#FF375F', finans:'#FF9F0A', fintech:'#C9A227',
  saglik:'#30D158', enerji:'#FF6B35', sanayi:'#A2845E',
  havacilik:'#32ADE6', otomotiv:'#AF52DE', madencilik:'#8D6E63',
  hisseetf:'#00C7BE', tahviletf:'#7D8491', kriptoetf:'#F7931A',
  gayrimenkuletf:'#4DB6AC', diger:'#8E8E93'
};
Object.keys(SEKTOR_RENKLERI).forEach(function(ad){ _SEKTOR_RENK[sektorAnahtar(ad)] = SEKTOR_RENKLERI[ad]; });
function sektorRengi(ad){
  var k = sektorAnahtar(ad);
  if(_SEKTOR_RENK[k]) return _SEKTOR_RENK[k];
  // Bilinmeyen sektor: adindan turetilen sabit bir renk. Her acilista ayni.
  var h = 0;
  for(var i=0;i<k.length;i++) h = (h*31 + k.charCodeAt(i)) % 100000;
  return SECTOR_PALET[h % SECTOR_PALET.length];
}
// Rozet icin renk + zemin. 1F = yaklasik %12 opaklik.
function sektorStil(ad){
  var c = sektorRengi(ad);
  return { color: c, bg: c + '1F' };
}

var TICKER_PALETTE = [
  '#059669','#0284C7','#7C3AED','#DB2777','#D97706',
  '#EA580C','#0D9488','#60A5FA','#E879F9','#D97706',
];
var _tickerColors = {};
function tickerColor(t){
  if(!_tickerColors[t]){
    var keys=Object.keys(_tickerColors);
    _tickerColors[t]=TICKER_PALETTE[keys.length%TICKER_PALETTE.length];
  }
  return _tickerColors[t];
}

// ─── HELPERS ─────────────────────────
function fmt$(v){return new Intl.NumberFormat('en-US',{style:'currency',currency:'USD',minimumFractionDigits:2,maximumFractionDigits:2}).format(v);}
function fmtTRY(v){return v.toLocaleString('tr-TR',{minimumFractionDigits:0,maximumFractionDigits:0})+' ₺';}
function fmtPct(v){return (v>=0?'+':'')+v.toFixed(2)+'%';}
// Adet gosterimi: kesirli lotlarda yuvarlama artiklarini temizler (1199.999999 -> 1.200)
function fmtQty(v){
  var n=+v||0, r=Math.round(n*1e6)/1e6;
  if(Math.abs(r-Math.round(r))<1e-4) return Math.round(r).toLocaleString('tr-TR');
  return r.toLocaleString('tr-TR',{minimumFractionDigits:2,maximumFractionDigits:2});
}
function getEffectivePriceForTicker(ticker, fallback){
  var regular = prices[ticker];
  var dc = dayChange[ticker];
  if(dc){
    var state = dc.marketState || 'CLOSED';
    if(state === 'PRE' && dc.preMarketPrice != null && Number(dc.preMarketPrice) > 0){
      return Number(dc.preMarketPrice);
    }
    if((state === 'POST' || state === 'CLOSED') && dc.postMarketPrice != null && Number(dc.postMarketPrice) > 0){
      return Number(dc.postMarketPrice);
    }
  }
  if(regular != null && Number(regular) > 0) return Number(regular);
  return fallback;
}
function escHtml(s){ return String(s).replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;'); }
function getKur(date){
  if(!date) return null;
  var d=date.substring(0,10);
  if(kurData[d]) return kurData[d];
  var keys=Object.keys(kurData).sort(); var best=null;
  for(var i=0;i<keys.length;i++){if(keys[i]<=d)best=kurData[keys[i]];else break;}
  return best;
}

// ─── LOT TÜKETİMİ (FIFO veya elle lot seçimi) ─────────────────────────
// Bir satış işlemi için kuyruktan hangi lotların tüketileceğini belirler.
// tx.lotMatch varsa (broker'da elle lot seçimi yapıldıysa) o sıra kullanılır,
// yoksa FIFO (en eski lot önce) uygulanır.
// queue elemanları: {qty, remaining, price, komisyon, date}
// Döner: [{qty, price, komisyon, date, lotQty}]  (tüketilen parçalar)
function consumeLots(queue, tx){
  var consumed=[];
  function take(lot, n){
    if(n<=0) return 0;
    var t=Math.min(lot.remaining, n);
    if(t<=0) return 0;
    consumed.push({qty:t, price:lot.price, komisyon:lot.komisyon, date:lot.date, lotQty:lot.qty, assigned:!!lot.assigned});
    lot.remaining-=t;
    return t;
  }
  var toSell=tx.qty;

  // 1) Elle lot seçimi — belirtilen tarihteki lotlardan sırayla tüket
  if(tx.lotMatch && tx.lotMatch.length){
    for(var m=0;m<tx.lotMatch.length&&toSell>0;m++){
      var want=tx.lotMatch[m].qty, d=tx.lotMatch[m].date;
      for(var i=0;i<queue.length&&want>0&&toSell>0;i++){
        if(queue[i].date!==d || queue[i].remaining<=0) continue;
        var got=take(queue[i], Math.min(want,toSell));
        want-=got; toSell-=got;
      }
    }
  }

  // 2) Kalan varsa (veya lotMatch yoksa) FIFO ile tamamla
  for(var j=0;j<queue.length&&toSell>0;j++){
    if(queue[j].remaining<=0) continue;
    toSell-=take(queue[j], toSell);
  }
  return consumed;
}

// ── PERFORMANS (zincirlenmis zaman agirlikli getiri) ────────────────
// Grafigin cizdigi sey ile etiketin yazdigi sey AYNI hesaptan gelir:
// grafik, kumulatif TWR endeksidir; etiket onun son noktasidir.
//
// Her adim (onceki nokta t-1 → nokta t):
//     r_t = (V_t + S_t) / (V_{t-1} + B_t) − 1
// B_t: (t-1, t] araliginda yapilan alimlar (adet×fiyat + komisyon)
// S_t: ayni aralikta satislar (adet×fiyat − komisyon)
// Alim/satis degeri tek tek hisseye bagli; parayi sonradan yatirmak ya da
// cekmek getiriyi sisirmez/kucultmez. Donem getirisi = Π(1+r_t) − 1.
// Kazanc (USD) = Σ (V_t + S_t − V_{t-1} − B_t).

// ── Performans icin islem listesi ──
// txData'ya DOKUNMAZ, kopya dondurur. Vergi ve maliyet hesabi ham kayitlari
// kullanmaya devam eder; asagidaki uc duzeltme yalniz performansa ozeldir:
//
// 1) Alis kaydi olmayan satis: kayitli adetten fazlasi disarida birakilir.
//    Yoksa hasilatin tamami kar sayilir; birlesik gorunumde de bir kisinin
//    eksigi digerinin adedinden dusulur. Bu yuzden KISI BAZINDA yapilir.
// 2) Opsiyon atamasi: strike yerine o gunun kapanisi. Aradaki fark hissenin
//    degil opsiyonun sonucudur; `atamalar` ile ayrica bildirilir.
// 3) Spinoff: yeni hisse para girisi degildir. Ayrilan maliyet ana hissenin
//    alisina geri eklenir, yeni hisse 0 maliyetle girer.
var SPINOFFLAR = [{ ticker:'THRM', ana:'MOD', tarih:'2026-10-01' }];

function _tarihSirasi(a, b){
  var d = (a.date||'').localeCompare(b.date||'');
  return d !== 0 ? d : (a.side === b.side ? 0 : (a.side === 'buy' ? -1 : 1));
}

// hamMaliyet: yalniz 1. duzeltme (K/Z hesabi IBKR lot maliyetiyle ayni kalsin).
function performansIslemleri(owner, gecmis, hamMaliyet){
  var liste = [], eslesmeyen = [], atamalar = [], elde = {};
  txData.filter(function(tx){ return !owner || (tx.owner||'eda') === owner; })
    .slice().sort(_tarihSirasi).forEach(function(ham){
      var tx = {}; Object.keys(ham).forEach(function(k){ tx[k] = ham[k]; });
      tx.owner = tx.owner || 'eda';
      tx.komisyon = tx.komisyon || 0;
      var an = tx.owner + '|' + tx.ticker;
      if(tx.side === 'buy'){ elde[an] = (elde[an]||0) + tx.qty; }
      else {
        var n = Math.min(tx.qty, elde[an]||0);
        var fazla = tx.qty - n;
        elde[an] = (elde[an]||0) - n;
        if(fazla * tx.price > 1)
          eslesmeyen.push({owner:tx.owner, ticker:tx.ticker, adet:fazla, tutar:fazla*tx.price, tarih:tx.date});
        if(n <= 0) return;
        tx.komisyon = tx.komisyon * (n / tx.qty);
        tx.qty = n;
      }
      liste.push(tx);
    });

  if(hamMaliyet) return { liste:liste, eslesmeyen:eslesmeyen, atamalar:atamalar };

  // Atamalar
  var guvenilir = {};
  liste.forEach(function(tx){
    if(!tx.assigned) return;
    var seri = gecmis && gecmis[tx.ticker];
    if(!seri) return;
    if(guvenilir[tx.ticker] === undefined){
      var g = Object.keys(seri).sort();
      guvenilir[tx.ticker] = seriTutarliMi(tx.ticker, seri, g).tamam ? g : null;
    }
    if(!guvenilir[tx.ticker]) return;
    var k = sonKapanis(seri, guvenilir[tx.ticker], tx.date);
    if(!k) return;                       // fiyat yoksa strike kalir
    atamalar.push({ticker:tx.ticker, tarih:tx.date,
      etki:(tx.side === 'buy' ? k - tx.price : tx.price - k) * tx.qty});
    tx.price = k;
  });

  // Spinoff
  SPINOFFLAR.forEach(function(sp){
    liste.forEach(function(yeni){
      if(yeni.ticker !== sp.ticker || yeni.side !== 'buy' || yeni.date !== sp.tarih) return;
      var ana = liste.filter(function(t){
        return t.ticker === sp.ana && t.side === 'buy' && t.owner === yeni.owner && t.date < sp.tarih;
      });
      var top = ana.reduce(function(t, x){ return t + x.qty*x.price; }, 0);
      if(top <= 0) return;
      var maliyet = yeni.qty*yeni.price + yeni.komisyon;
      ana.forEach(function(x){ x.price *= 1 + maliyet/top; });
      yeni.price = 0; yeni.komisyon = 0;
    });
  });
  return { liste:liste, eslesmeyen:eslesmeyen, atamalar:atamalar };
}

// ── Kapanis fiyatinin kesinlesmesi ──
// NYSE 16:00'da kapanir; 20 dk pay birakilir. Verilen anda KESINLESMIS son
// kapanisin gunu (hafta ici). Tatil bilinmez: seride o gun zaten yoktur.
function nyZamani(an){
  var p = {};
  new Intl.DateTimeFormat('en-US', {timeZone:'America/New_York', hourCycle:'h23',
    year:'numeric', month:'2-digit', day:'2-digit', hour:'2-digit', minute:'2-digit'})
    .formatToParts(an).forEach(function(x){ p[x.type] = x.value; });
  return { gun:p.year+'-'+p.month+'-'+p.day, dk:Number(p.hour)*60 + Number(p.minute) };
}
function sonTamamKapanis(an){
  var z = nyZamani(an);
  return isGunuyaYuvarla(z.dk >= 980 ? z.gun : gunEkle(z.gun, -1));
}

// Seans ortasinda inen seride son gun, kapanis degil o anki fiyattir: at.
function seansIciGunuAt(seri, cekildiAn){
  var sinir = sonTamamKapanis(cekildiAn), out = {};
  Object.keys(seri).forEach(function(g){ if(g <= sinir) out[g] = seri[g]; });
  return out;
}

// Hangi sembollerin gecmisi inmeli? Elde olanlar son kesin kapanisa kadar,
// kapanmis pozisyonlar yalnizca son islem gunune kadar gerekir.
function gecmisiYenilenecekler(simdi, gecmis, meta){
  var sonK = sonTamamKapanis(simdi);
  return tumSemboller(null).filter(function(tk){
    var m = meta && meta[tk], seri = gecmis && gecmis[tk];
    var var_ = !!(seri && Object.keys(seri).length);
    if(var_ && m && m.cekildi){
      var elde = false, sonIslem = '';
      ['eda','mustafa','ayse'].forEach(function(o){ if(qtyOnDate(tk, sonK, o) > 1e-4) elde = true; });
      txData.forEach(function(tx){ if(tx.ticker === tk && tx.date > sonIslem) sonIslem = tx.date; });
      var gereken = elde || sonIslem > sonK ? sonK : sonIslem;
      if(sonTamamKapanis(new Date(m.cekildi)) >= gereken) return false;
    }
    // Basarisiz denemeyi her aciliste tekrarlama.
    if(m && m.deneme && simdi - new Date(m.deneme) < 6*3600000) return false;
    return true;
  });
}

// Grafigin bitebilecegi son gun: elde olan sembollerin en yeni kapanisi.
// Seri eskiyse grafik orada biter; bugune kadar duz cizgi UYDURULMAZ.
function perfSonGunu(bugunStr, owner, gecmis){
  var enYeni = '';
  tumSemboller(owner).forEach(function(tk){
    var seri = gecmis && gecmis[tk];
    if(!seri || qtyOnDate(tk, bugunStr, owner) <= 1e-4) return;
    var g = Object.keys(seri).sort();
    if(g.length && seriTutarliMi(tk, seri, g).tamam && g[g.length-1] > enYeni) enYeni = g[g.length-1];
  });
  return enYeni && enYeni < bugunStr ? enYeni : bugunStr;
}

// ── Gunluk degisim ──
// Σ (simdiki deger + bugunku satislar − dunku deger − bugunku alimlar).
// Bugun alinan hisseye yalniz alis fiyatindan sonraki hareket yazilir.
// Fiyat, piyasa degeriyle ayni kaynaktan (seans disi dahil) gelir.
function gunlukDegisim(owner){
  var usd = 0, taban = 0, seans = null, varMi = false;
  var liste = performansIslemleri(owner, null).liste, gorulen = {};
  liste.forEach(function(t){ gorulen[t.ticker] = true; });
  Object.keys(gorulen).forEach(function(tk){
    var dc = dayChange[tk];
    if(!dc) return;
    var simdi = getEffectivePriceForTicker(tk, null);
    var on = dc.marketState === 'PRE' && Number(dc.preMarketPrice) > 0;
    // Acilis oncesinde "dun", son normal kapanistir.
    var onceki = on ? Number(prices[tk]) : Number(dc.previousClose);
    if(!simdi || !(onceki > 0)) return;
    var gun = on ? (dc.cekimGunu || null) : (dc.seansGunu || null);
    var adet = qtyOnDate(tk, '9999-12-31', owner, liste), B = 0, S = 0, net = 0;
    if(gun) liste.forEach(function(t){
      if(t.ticker !== tk || t.date !== gun) return;
      var f = t.assigned ? simdi : t.price;
      if(t.side === 'buy'){ B += t.qty*f + t.komisyon; net += t.qty; }
      else { S += t.qty*f - t.komisyon; net -= t.qty; }
    });
    if(adet <= 1e-4 && !S) return;
    var once = Math.max(0, adet - net);
    usd += adet*simdi + S - once*onceki - B;
    taban += once*onceki + B;
    varMi = true;
    if(gun && (!seans || gun > seans)) seans = gun;
  });
  return { usd: varMi ? usd : null, yuzde: taban > 0 ? usd/taban*100 : 0, seans: seans };
}

function _islemAkisi(owner, oncekiGun, gun, liste){
  var B = 0, S = 0;
  (liste || txData).forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    if(tx.date <= oncekiGun || tx.date > gun) return;
    if(tx.side === 'buy') B += tx.qty*tx.price + (tx.komisyon||0);
    else S += tx.qty*tx.price - (tx.komisyon||0);
  });
  return {B:B, S:S};
}

function ilkIslemTarihi(owner){
  var m = null;
  txData.forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    if(m === null || tx.date < m) m = tx.date;
  });
  return m;
}

var DONEM_GUN = {'1H':7, '1A':30, '3A':91, '6A':182, '1Y':365};

// Donemin taban gunu: o gunun KAPANISI baz alinir (getiri ondan sonraki
// gunlerde olusur). Hafta sonuna denk gelirse onceki is gunune yuvarlanir.
// YTD: onceki yilin son is gunu kapanisi.
function donemBaslangici(kod, bugunStr, owner){
  if(kod === 'YTD') return oncekiIsGunu(bugunStr.slice(0,4) + '-01-01');
  if(kod === 'ALL'){
    var ilk = ilkIslemTarihi(owner);
    return ilk ? oncekiIsGunu(ilk) : null;
  }
  var g = DONEM_GUN[kod];
  if(!g) return null;
  return isGunuyaYuvarla(gunEkle(bugunStr, -g));
}

// basStr: taban gunu (kapanisi baz), sonStr: son gun.
// ALL icin taban gunu ilk islemden onceki is gunudur (deger 0): ilk gunun
// kazanci da hesaba girer.
function computePerformans(basStr, sonStr, owner, gecmis){
  var gunler = isGunleri(basStr, sonStr);
  var pi = performansIslemleri(owner, gecmis);
  var sr = buildPortfolioSeries(gunler, gecmis, owner, {islemFiyatYedegi:true, islemler:pi.liste});
  var nok = [];
  var cevap = {
    noktalar: nok, twr: null, kazanc: null, dietz: null,
    ilkGun: null, sonGun: null, gun: 0,
    atlananGun: sr.atlananGun, yedek: sr.yedek, eksik: sr.eksik,
    uyumsuz: sr.uyumsuz, dogrulanmayan: sr.dogrulanmayan,
    eslesmeyen: pi.eslesmeyen.filter(function(x){ return x.tarih > basStr && x.tarih <= sonStr; }),
    atamaEtkisi: pi.atamalar.reduce(function(t, x){
      return t + (x.tarih > basStr && x.tarih <= sonStr ? x.etki : 0); }, 0)
  };
  if(sr.seri.length < 2){ cevap.sebep = 'Bu dönem için yeterli veri yok'; return cevap; }

  var endeks = 1, kazanc = 0;
  sr.seri.forEach(function(p, i){
    if(i === 0){
      nok.push({d:p.d, v:p.v, twr:0, kazanc:0});
      return;
    }
    var onc = sr.seri[i-1];
    var ak = _islemAkisi(owner, onc.d, p.d, pi.liste);
    var payda = onc.v + ak.B;
    var fark = p.v + ak.S - onc.v - ak.B;
    if(payda > 0) endeks *= (1 + fark/payda);
    kazanc += fark;
    nok.push({d:p.d, v:p.v, twr:(endeks-1)*100, kazanc:kazanc});
  });
  var son = nok[nok.length-1];
  cevap.twr = son.twr;
  cevap.kazanc = son.kazanc;
  cevap.ilkGun = nok[0].d;
  cevap.sonGun = son.d;
  cevap.gun = gunFarki(nok[0].d, son.d);
  // Karsilastirma: tek donemlik (ortalama sermayeye gore) getiri.
  var dz = computeTradeDietz(nok[0].d, owner, nok[0].v, son.v, son.d, pi.liste);
  cevap.dietz = (dz && dz.deger != null) ? dz.deger : null;
  return cevap;
}

// Gerceklesen K/Z (USD): kapanmis satislarin lot maliyetine gore kari; alis ve
// satis komisyonu dahil. Alis kaydi olmayan adet hesaba girmez (maliyeti
// bilinmiyor; sifir saymak hasilatin tamamini kar gosterirdi).
// Boylece: gerceklesen + gerceklesmemis = performans kazanci + atama etkisi.
// owner verilmezse butun kisiler toplanir. Vergi motoruna dokunmaz.
function gerceklesenKZ(owner){
  var kuyruk = {}, toplam = 0;
  performansIslemleri(owner, null, true).liste.forEach(function(tx){
    var q = kuyruk[tx.owner+'|'+tx.ticker] = kuyruk[tx.owner+'|'+tx.ticker] || [];
    if(tx.side === 'buy'){
      q.push({qty:tx.qty, remaining:tx.qty, price:tx.price, komisyon:tx.komisyon, date:tx.date});
      return;
    }
    toplam += tx.qty*tx.price - tx.komisyon;
    consumeLots(q, tx).forEach(function(l){
      toplam -= l.qty*l.price + (l.lotQty > 0 ? l.komisyon*(l.qty/l.lotQty) : 0);
    });
  });
  return toplam;
}

// ─── COMPUTE HOLDINGS ────────────────
// owner verilmezse tum kisiler birlestirilir (varsayilan gorunum).
// Verilirse yalnizca o kisinin islemleri; lot tuketimi de kisi icinde kalir,
// boylece bir kisinin satisi digerinin lotunu tuketemez.
function computeHoldings(owner){
  var kaynak = txData.filter(function(tx){ return !owner || (tx.owner||'eda') === owner; });
  var map={};
  kaynak.forEach(function(tx){
    if(!map[tx.ticker]) map[tx.ticker]={ticker:tx.ticker,sector:tx.sector||'Diğer',qty:0,totalCost:0,totalKomisyon:0,sells:[]};
    var h=map[tx.ticker];
    if(tx.side==='buy'){
      h.qty+=tx.qty;
      h.totalCost+=tx.qty*tx.price+tx.komisyon;
      h.totalKomisyon+=tx.komisyon;
    } else {
      h.qty-=tx.qty;
      h.sells.push(tx);
    }
  });
  // Filter out fully sold
  var result=[];
  Object.keys(map).forEach(function(t){
    var h=map[t];
    if(h.qty>0){
      // Satışları lotlardan tüket (elle lot seçimi varsa o, yoksa FIFO),
      // kalan lotların ağırlıklı ortalamasını maliyet olarak al
      var tickerTx=kaynak.filter(function(tx){return tx.ticker===t;}).slice().sort(function(a,b){
        var d=(a.date||'').localeCompare(b.date||'');
        return d!==0?d:(a.side==='buy'?-1:1); // aynı günde alım önce
      });
      var fifoQueue=[]; // {qty, remaining, price, komisyon, date}
      tickerTx.forEach(function(tx){
        if(tx.side==='buy'){
          fifoQueue.push({qty:tx.qty, remaining:tx.qty, price:tx.price, komisyon:tx.komisyon||0, date:tx.date});
        } else {
          consumeLots(fifoQueue, tx);
        }
      });
      var remainingCost=0, remainingQty=0;
      fifoQueue.forEach(function(lot){
        if(lot.remaining>0){
          var proratedKom=lot.qty>0?lot.komisyon*(lot.remaining/lot.qty):0;
          remainingCost+=lot.remaining*lot.price+proratedKom;
          remainingQty+=lot.remaining;
        }
      });
      h.avgCost=remainingQty>0?remainingCost/remainingQty:0;
      h.currentPrice=getEffectivePriceForTicker(t,h.avgCost);
      h.marketValue=h.qty*h.currentPrice;
      h.costBasis=h.qty*h.avgCost;
      h.unrealizedPnl=h.marketValue-h.costBasis;
      h.unrealizedPct=h.costBasis>0?(h.unrealizedPnl/h.costBasis)*100:0;
      result.push(h);
    }
  });
  return result;
}

// --- yufePrevMonthKey (index.html icinden tasindi) ---
function yufePrevMonthKey(dateStr){
  if(!dateStr) return null;
  var p=dateStr.split('-'); if(p.length<2) return null;
  var yr=parseInt(p[0]), mo=parseInt(p[1]);
  mo--; if(mo<1){mo=12;yr--;}
  return yr+'-'+(mo<10?'0':'')+mo;
}

// --- calcLotYufe (index.html icinden tasindi) ---
function calcLotYufe(buyDate, sellDate){
  var openKey=yufePrevMonthKey(buyDate);
  var closeKey=yufePrevMonthKey(sellDate);
  if(!openKey||!closeKey) return {eligible:false,reason:'tarih eksik'};
  var openIdx=yufeData[openKey];
  var closeIdx=yufeData[closeKey];
  if(!openIdx) return {eligible:false,reason:'alım öncesi ay endeksi eksik ('+openKey+')',openKey:openKey,closeKey:closeKey};
  if(!closeIdx) return {eligible:false,reason:'satış öncesi ay endeksi eksik ('+closeKey+')',openKey:openKey,closeKey:closeKey};
  var ratio=closeIdx/openIdx;
  var increase=(ratio-1)*100;
  if(increase<=10) return {eligible:false,reason:'artış %'+increase.toFixed(1)+' ≤ %10',ratio:ratio,increase:increase,openKey:openKey,closeKey:closeKey,openIdx:openIdx,closeIdx:closeIdx};
  return {eligible:true,ratio:ratio,increase:increase,openKey:openKey,closeKey:closeKey,openIdx:openIdx,closeIdx:closeIdx};
}

// --- veriDenetle (index.html icinden tasindi) ---
function veriDenetle(yil){
  yil = yil || '2026';
  var EPS=1e-4, out={yil:yil, neg:[], noCost:[], partial:[], noKur:[], noYufe:[], noPrice:[]};
  var g={};
  txData.forEach(function(t){
    var k=(t.owner||'eda')+'|'+t.ticker;
    (g[k]=g[k]||[]).push(t);
  });
  Object.keys(g).forEach(function(k){
    var own=k.split('|')[0], tk=k.split('|')[1];
    var list=g[k].slice().sort(function(a,b){
      var d=(a.date||'').localeCompare(b.date||'');
      return d!==0?d:(a.side==='buy'?-1:1);
    });
    var q=[], pos=0;
    list.forEach(function(t){
      if((getKur(t.date)||0)===0) out.noKur.push({own:own,tk:tk,date:t.date,side:t.side});
      if(t.side==='buy'){ q.push({qty:t.qty,price:t.price,komisyon:t.komisyon,date:t.date,remaining:t.qty}); pos+=t.qty; return; }
      pos-=t.qty;
      if(pos<-EPS) out.neg.push({own:own,tk:tk,date:t.date,qty:t.qty,eksik:Math.abs(pos)});
      var c=consumeLots(q,t);
      var got=c.reduce(function(s,l){return s+l.qty;},0);
      if(got<EPS) out.noCost.push({own:own,tk:tk,date:t.date,qty:t.qty});
      else if(got<t.qty-EPS) out.partial.push({own:own,tk:tk,date:t.date,qty:t.qty,maliyetli:got});
      if(t.date.indexOf(yil)===0){
        c.forEach(function(l){
          var y=calcLotYufe(l.date,t.date);
          if(y && y.reason && y.reason.indexOf('endeksi eksik')>-1)
            out.noYufe.push({own:own,tk:tk,lot:l.date,sell:t.date,reason:y.reason});
        });
      }
    });
  });
  computeHoldings().forEach(function(h){
    if(!h.currentPrice) out.noPrice.push({tk:h.ticker,qty:h.qty});
  });
  // Secili yili etkileyenler
  function inYil(a){ return a.filter(function(x){ return (x.date||x.sell||'').indexOf(yil)===0; }); }
  out.yilNeg=inYil(out.neg); out.yilNoCost=inYil(out.noCost); out.yilPartial=inYil(out.partial);
  out.toplamIslem=txData.length;
  out.hisseSayisi=Object.keys(g).reduce(function(a,k){ var t=k.split('|')[1]; if(a.indexOf(t)<0) a.push(t); return a; },[]).length;
  return out;
}

// ═══════════════════════════════════════
// DIS PARA AKISLARI
// ═══════════════════════════════════════
// Bir hareketin USD karsiligi: tutar TRY saklanir, cevrim o gunun TCMB
// doviz alis kuruyla yapilir. Kur yoksa null doner — tahmin uretilmez.
function cfUsd(cf){
  if(!cf) return null;
  var k = getKur(cf.date);
  if(!k) return null;
  return cf.tryAmount / k;
}

// owner verilmezse tum kisiler. Tarihe gore sirali kopya doner.
function getCashflows(owner){
  var list = (typeof cashData !== 'undefined' && cashData) ? cashData : [];
  return list
    .filter(function(cf){ return cf && (!owner || (cf.owner||'eda') === owner); })
    .slice()
    .sort(function(a,b){ return String(a.date).localeCompare(String(b.date)); });
}

// Donem icindeki net dis akis (USD). Kuru eksik satir varsa eksik:true.
function netCashflow(startStr, endStr, owner){
  var net = 0, eksik = 0, adet = 0;
  getCashflows(owner).forEach(function(cf){
    if(startStr && cf.date < startStr) return;
    if(endStr   && cf.date > endStr)   return;
    adet++;
    var u = cfUsd(cf);
    if(u === null){ eksik++; return; }
    net += u;
  });
  return { net: net, adet: adet, eksikKur: eksik };
}

// --- computeModifiedDietz (index.html icinden tasindi) ---
//
// ESKI SURUM YANLISTI VE KULLANILMIYOR. Iki kusuru vardi:
//   1) Alim/satimi "nakis akisi" sayiyordu. Alim portfoyun icinde para
//      kaydirir, disaridan para getirmez; bu yuzden getiriyi carpitiyordu.
//   2) Donem basi degeri olarak piyasa degeri yerine maliyet bedelini
//      kullaniyordu; gecerli bir zaman agirlikli getiri degildi.
// Dogrusu computeDietz: dis akis olarak yalnizca yatirma/cekme kullanir.
// Donem basi piyasa degeri gecmis fiyat gerektirdigi icin, bastan beri
// (ALL) disindaki donemler simdilik null doner — uydurma sayi uretmez.
function computeModifiedDietzLegacy(periodStart) {
  var today = new Date(); today.setHours(0,0,0,0);
  var ps = new Date(periodStart); ps.setHours(0,0,0,0);
  var startStr = ps.toISOString().split('T')[0];
  var periodDays = (today - ps) / 86400000;
  if (periodDays <= 0) return null;

  var tickerMap = {};
  txData.forEach(function(tx) {
    if (!tickerMap[tx.ticker]) tickerMap[tx.ticker] = { pre: [], during: [] };
    if (tx.date < startStr) tickerMap[tx.ticker].pre.push(tx);
    else                    tickerMap[tx.ticker].during.push(tx);
  });

  var bmv = 0, emv = 0, totalCF = 0, weightedCF = 0;

  Object.keys(tickerMap).forEach(function(ticker) {
    var d = tickerMap[ticker];

    // Portfolio value at start of period (cost-basis approximation)
    var qty = 0, cost = 0;
    d.pre.forEach(function(tx) {
      if (tx.side === 'buy') {
        cost += tx.qty * tx.price + (tx.komisyon || 0);
        qty  += tx.qty;
      } else if (qty > 0) {
        var ratio = Math.min(tx.qty / qty, 1);
        cost = cost * (1 - ratio);
        qty  = Math.max(0, qty - tx.qty);
      }
    });
    bmv += Math.max(0, qty) * (qty > 0 ? cost / qty : 0);

    // Cash flows during period
    d.during.forEach(function(tx) {
      var txDate = new Date(tx.date + 'T00:00:00'); txDate.setHours(0,0,0,0);
      var elapsed = (txDate - ps) / 86400000;
      var wi = Math.max(0, (periodDays - elapsed) / periodDays);
      var cf = tx.side === 'buy'
        ?  (tx.qty * tx.price + (tx.komisyon || 0))
        : -(tx.qty * tx.price - (tx.komisyon || 0));
      totalCF    += cf;
      weightedCF += wi * cf;
    });

    // Current market value
    var currentQty = 0;
    d.pre.concat(d.during).forEach(function(tx) {
      currentQty += tx.side === 'buy' ? tx.qty : -tx.qty;
    });
    emv += Math.max(0, currentQty) * getEffectivePriceForTicker(ticker, 0);
  });

  var denom = bmv + weightedCF;
  if (denom <= 0) return null;
  return (emv - bmv - totalCF) / denom * 100;
}

// Guncel piyasa degeri (USD). owner verilmezse tum kisiler.
// NOT: computeHoldings() kisileri birlestirir (kullanicinin sectigi varsayilan
// birlesik gorunum). Kisi bazli deger icin adetler dogrudan txData'dan
// cikarilir; maliyet gerekmedigi icin lot tuketimine gerek yok.
function marketValue(owner){
  var adet = {}, maliyet = {};
  txData.forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    var t = tx.ticker;
    if(adet[t] === undefined){ adet[t]=0; maliyet[t]={tutar:0,adet:0}; }
    if(tx.side === 'buy'){
      adet[t] += tx.qty;
      maliyet[t].tutar += tx.qty*tx.price + (tx.komisyon||0);
      maliyet[t].adet  += tx.qty;
    } else {
      adet[t] -= tx.qty;
    }
  });
  var mv = 0;
  Object.keys(adet).forEach(function(t){
    if(adet[t] <= 0) return;
    var ortMaliyet = maliyet[t].adet>0 ? maliyet[t].tutar/maliyet[t].adet : 0;
    mv += adet[t] * getEffectivePriceForTicker(t, ortMaliyet);
  });
  return mv;
}

// Modified Dietz — dis akis olarak YALNIZCA yatirma/cekme kullanir.
//
//            EMV - BMV - F
//   R = ───────────────────────── ,  F = toplam dis akis
//            BMV + Σ(wi × Fi)        wi = (T - ti) / T
//
// periodStart yoksa "bastan beri": BMV = 0 kabul edilir, cunku hesap
// sifirdan acilmistir ve tum dis akislar donem icindedir.
// periodStart verilirse donem basi piyasa degeri gerekir; gecmis fiyat
// serisi olmadan bu bilinemez, bu yuzden {deger:null, sebep:...} doner.
// bmvBilinen: donem basi piyasa degeri. Gecmis fiyat serisinden gelir.
// Verildiginde donem oncesi fonlama gecmisi gerekmez — baslangic degeri
// zaten elde oldugu icin oncesi hesabi etkilemez.
function computeDietz(periodStart, owner, bmvBilinen){
  var today = new Date(); today.setHours(0,0,0,0);
  var sonStr = today.toISOString().split('T')[0];
  var akislar = getCashflows(owner);

  if(!akislar.length) return {deger:null, sebep:'Para hareketi girilmemiş'};

  // Kisinin ilk islemi: bundan once para hareketi yoksa hesabin nasil
  // fonlandigi bilinmiyor demektir; BMV=0 varsayimi gecerli olmaz.
  var ilkIslem = null;
  txData.forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    if(ilkIslem === null || tx.date < ilkIslem) ilkIslem = tx.date;
  });

  var basStr = periodStart
    ? new Date(periodStart).toISOString().split('T')[0]
    : akislar[0].date;

  if(periodStart && basStr > akislar[0].date){
    return {deger:null, sebep:'Dönem başı piyasa değeri bilinmiyor (geçmiş fiyat serisi gerekir)'};
  }
  if(bmvBilinen == null){
    if(ilkIslem !== null && ilkIslem < akislar[0].date){
      return {deger:null, sebep:'İlk işlem ' + ilkIslem + ', ilk para hareketi ' + akislar[0].date +
        ' — o tarihten önceki para hareketleri eksik'};
    }
    if(ilkIslem !== null && basStr > ilkIslem){
      return {deger:null, sebep:'Dönem başı piyasa değeri bilinmiyor (geçmiş fiyat serisi gerekir)'};
    }
  }

  var T = (today - new Date(basStr + 'T00:00:00')) / 86400000;
  if(T <= 0) return {deger:null, sebep:'Dönem henüz başlamadı'};

  var bmv = (bmvBilinen != null) ? bmvBilinen : 0, F = 0, agirlikli = 0, eksikKur = 0;
  akislar.forEach(function(cf){
    if(cf.date < basStr || cf.date > sonStr) return;
    var u = cfUsd(cf);
    if(u === null){ eksikKur++; return; }
    var gecen = (new Date(cf.date + 'T00:00:00') - new Date(basStr + 'T00:00:00')) / 86400000;
    var wi = Math.max(0, Math.min(1, (T - gecen) / T));
    F += u;
    agirlikli += wi * u;
  });

  if(eksikKur) return {deger:null, sebep:eksikKur + ' para hareketinin kuru eksik'};

  var payda = bmv + agirlikli;
  if(payda <= 0) return {deger:null, sebep:'Ağırlıklı sermaye tabanı pozitif değil'};

  var emv = marketValue(owner);
  return {
    deger: (emv - bmv - F) / payda * 100,
    kazanc: emv - bmv - F,
    bmv: bmv, emv: emv, netAkis: F, agirlikliSermaye: payda,
    gun: Math.round(T), baslangic: basStr
  };
}

// --- Vergi motoru (Faz 1'de renderVergi icinden ayrildi) ---
// Turk mevzuatina gore kisi ve yil bazli matrah satirlarini uretir.
// Saf: DOM'a dokunmaz, yalnizca txData / kurData / yufeData okur.
function computeVergiRows(owner, yil){
  // Kişiye göre filtrele
  var allTx = ((txData && txData.length) ? txData : (typeof IBKR_SEED_TX!=='undefined' ? IBKR_SEED_TX : []))
    .filter(function(tx){ return (tx.owner||'eda') === owner; });

  // ── FIFO vergi hesabı (Türk mevzuatı) ──────────────────────────────
  // Her ticker için alış lotları eski→yeni sırayla tüketilir.
  // Her lot kendi alış tarihi kuruyla TRY'ye çevrilir.
  // Matrah = satış geliri (TRY) − FIFO alış maliyeti (TRY)
  var rows = [];
  var tickers = [];
  allTx.forEach(function(tx){ if(tickers.indexOf(tx.ticker)<0) tickers.push(tx.ticker); });

  tickers.forEach(function(ticker){
    var tickerTx = allTx
      .filter(function(tx){ return tx.ticker===ticker; })
      .sort(function(a,b){
        var d=a.date.localeCompare(b.date);
        return d!==0 ? d : (a.side==='buy'?-1:1); // aynı günde alım önce
      });

    var queue=[]; // Lot kuyruğu: {qty, price, komisyon, date, remaining}

    tickerTx.forEach(function(tx){
      if(tx.side==='buy'){
        queue.push({qty:tx.qty,price:tx.price,komisyon:tx.komisyon,date:tx.date,remaining:tx.qty,assigned:!!tx.assigned});
        return;
      }
      // SELL: lotları tüket — elle lot seçimi varsa o sıra, yoksa FIFO
      var consumed=consumeLots(queue, tx);
      var lotSecimi=!!(tx.lotMatch&&tx.lotMatch.length);

      // Yıl filtresi — lotlar her zaman tüketilir, tabloya sadece seçili yıl eklenir
      var inPeriod=(yil==='Tümü')||tx.date.startsWith(yil);
      if(!inPeriod) return;

      // Her tüketilen lotun TRY maliyeti kendi alış tarihinin kuru ile
      // YİÜFE endeksleme: artış >%10 ise o lotun maliyeti × (kapanış öncesi ay / alış öncesi ay)
      var yufeApplied=false; var yufeRatios=[];
      var totalBuyTRY=consumed.reduce(function(s,lot){
        var kur=getKur(lot.date)||0;
        if(kur===0) return s;
        var pk=lot.lotQty>0?lot.komisyon*(lot.qty/lot.lotQty):0;
        var baseCost=(lot.qty*lot.price+pk)*kur;
        // YİÜFE hesapla
        var yIdx=calcLotYufe(lot.date,tx.date);
        if(yIdx.eligible){
          baseCost=baseCost*yIdx.ratio;
          yufeApplied=true;
          yufeRatios.push(yIdx.ratio);
        }
        return s+baseCost;
      },0);
      var missingBuyKur=consumed.some(function(lot){return (getKur(lot.date)||0)===0;});
      // Ortalama endeksleme oranı (gösterim için)
      var yufeAvgRatio=yufeRatios.length>0?yufeRatios.reduce(function(a,b){return a+b;},0)/yufeRatios.length:null;

      var sellKur=getKur(tx.date)||0;
      var sellRevenueTRY=sellKur>0?(tx.qty*tx.price-tx.komisyon)*sellKur:null;
      var matrahTRY=(sellRevenueTRY!==null&&!missingBuyKur&&totalBuyTRY>0)
        ?sellRevenueTRY-totalBuyTRY:null;

      // Tablo icin: alis tarih araligi, agirlikli alis kuru, tutarlar
      var buyDates=[];
      consumed.forEach(function(l){ if(buyDates.indexOf(l.date)<0) buyDates.push(l.date); });
      buyDates.sort();
      var _w=0,_wk=0;
      consumed.forEach(function(l){
        var k=getKur(l.date)||0; var v=l.qty*l.price;
        if(k>0){ _w+=v; _wk+=v*k; }
      });
      var buyRate=_w>0?_wk/_w:0;
      var buyUSD=consumed.reduce(function(s,l){
        return s+l.qty*l.price+(l.lotQty>0?l.komisyon*(l.qty/l.lotQty):0); },0);
      var sellUSD=tx.qty*tx.price-tx.komisyon;

      var avgCostUSD=consumed.length>0
        ?consumed.reduce(function(s,lot){return s+lot.qty*lot.price;},0)/tx.qty:0;
      var pnlUSD=(tx.qty*tx.price-tx.komisyon)-tx.qty*avgCostUSD;
      var buyKomisyon=consumed.reduce(function(s,lot){
        return s+(lot.lotQty>0?lot.komisyon*(lot.qty/lot.lotQty):0);
      },0);

      rows.push({
        atamaLot:consumed.some(function(l){return l.assigned;}), atamaSatis:!!tx.assigned,
        sell:tx, avgCostUSD:avgCostUSD,
        avgCostTRY:tx.qty>0?totalBuyTRY/tx.qty:0,
        pnlUSD:pnlUSD, sellKur:sellKur,
        matrahTRY:matrahTRY, buyKomisyon:buyKomisyon,
        missingBuyKur:missingBuyKur, kur:sellKur,
        yufeApplied:yufeApplied, yufeAvgRatio:yufeAvgRatio,
        lotSecimi:lotSecimi,
        buyDates:buyDates, buyRate:buyRate, buyUSD:buyUSD, sellUSD:sellUSD
      });
    });
  });

  rows.sort(function(a,b){return a.sell.date.localeCompare(b.sell.date);});
  return rows;
}

// ═══════════════════════════════════════
// PERFORMANS SERISI (Faz 3)
// ═══════════════════════════════════════
// Portfoy degerinin gun gun seyri. Her gun icin: o gune kadarki islemlerden
// adet, carpi o gunun kapanis fiyati. Nakit ve opsiyon bu uygulamada
// tutulmadigi icin seri HISSE BAZLIDIR; hesap duzeyindeki toplamla ayni
// sey degildir. Bunu arayuz acikca yazar.

// Belirli bir gunun sonunda elde kalan adet.
// liste verilirse txData yerine o islemler sayilir (or. performansIslemleri).
function qtyOnDate(ticker, gun, owner, liste){
  var q = 0;
  (liste || txData).forEach(function(tx){
    if(tx.ticker !== ticker) return;
    if(owner && (tx.owner||'eda') !== owner) return;
    if(tx.date > gun) return;
    q += (tx.side === 'buy') ? tx.qty : -tx.qty;
  });
  return q > 0 ? q : 0;
}

// Portfoyde hic gorulmus butun semboller (kapanmis pozisyonlar dahil,
// cunku gecmis bir gunde elde olabilirler).
function tumSemboller(owner){
  var set = {};
  txData.forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    set[tx.ticker] = true;
  });
  return Object.keys(set);
}

// gun <= aranan olan en son kapanis. Tatil/hafta sonu icin geriye bakar.
// siraliGunler: o sembol icin artan sirada tarih dizisi (bir kez hesaplanir).
function sonKapanis(seri, siraliGunler, gun){
  if(!seri) return null;
  if(seri[gun] != null) return seri[gun];
  var lo = 0, hi = siraliGunler.length - 1, bulunan = null;
  while(lo <= hi){
    var orta = (lo + hi) >> 1;
    if(siraliGunler[orta] <= gun){ bulunan = siraliGunler[orta]; lo = orta + 1; }
    else hi = orta - 1;
  }
  return bulunan === null ? null : seri[bulunan];
}

// Gecmis fiyat serisi ile islem kayitlarinin ayni olcekte olup olmadigini
// dogrular. Olcek kayarsa (bolunme kaydedilmemis, sembol baska bir sirkete
// gecmis) grafik sessizce yanlis cizilir — bunu yapmak yerine o sembol
// disarida birakilir ve sebebi bildirilir.
//
// Opsiyon atamasindan gelen lotlar STRIKE fiyatiyla kaydedilir; piyasa
// fiyatiyla ayni olmasi beklenmez, bu yuzden kontrole girmezler.
function seriTutarliMi(ticker, seri, siraliGunler){
  if(!siraliGunler.length) return {tamam:false, sebep:'fiyat serisi boş'};
  var oranlar = [];
  txData.forEach(function(tx){
    if(tx.ticker !== ticker || tx.assigned) return;
    if(tx.date < siraliGunler[0]) return;       // seri o tarihi kapsamiyor
    var k = sonKapanis(seri, siraliGunler, tx.date);
    if(!k) return;
    oranlar.push(tx.price / k);
  });
  // Karsilastirilacak islem yoksa (islemler serinin baslangicindan eski)
  // aksini gosteren kanit da yok demektir: seri kullanilir, ama dogrulanmadi
  // olarak isaretlenir.
  if(!oranlar.length) return {tamam:true, dogrulanmadi:true};
  oranlar.sort(function(a,b){ return a-b; });
  var ortanca = oranlar[Math.floor(oranlar.length/2)];
  // Band bilerek genis: spinoff'tan gelen lotlarin fiyati piyasa fiyati
  // degil, bolunen maliyetin birim karsiligidir (or. THRM 1,3 kat). Amac
  // kucuk sapmalari elemek degil, olcek kaymasini (bolunme, sembol
  // degisikligi — or. PBK 20 kat) yakalamak.
  if(ortanca < 0.6 || ortanca > 1.7){
    return {tamam:false, sebep:'işlem fiyatları seriden ' +
      (ortanca>1 ? ortanca.toFixed(1)+' kat yüksek' : (1/ortanca).toFixed(1)+' kat düşük') +
      ' (bölünme veya sembol değişikliği olabilir)'};
  }
  return {tamam:true};
}

// gunler: artan sirada 'YYYY-MM-DD' dizisi.
// gecmis: { TICKER: {'YYYY-MM-DD': kapanis} }
//
// Bir gun ancak O GUN ELDE OLAN HER sembolun fiyati varsa cizilir. Eksik
// fiyatli gun atlanir; yoksa portfoy degeri o gun suni bir sekilde duser
// ve grafik gercek bir kayip gostermis gibi okunur.
//
// secenek.islemFiyatYedegi: fiyat serisi hic olmayan ya da islem kayitlariyla
// uyusmayan sembol (or. Yahoo'daki "PBK" baska bir sirket) disarida birakilirsa
// o gunler hic cizilemez ve zincirleme getiri kopar. Bu secenekle o sembol,
// kullanicinin KENDI islem fiyatlariyla (son islem fiyati ileri tasinarak)
// degerlenir ve `yedek` listesinde bildirilir. Varsayilan davranis degismez.
function buildPortfolioSeries(gunler, gecmis, owner, secenek){
  var yedekAcik = !!(secenek && secenek.islemFiyatYedegi);
  var islemler = (secenek && secenek.islemler) || txData;
  var semboller = tumSemboller(owner);
  var eksik = [], uyumsuz = [], dogrulanmayan = [], hazir = {}, yedek = [];

  function islemSerisi(tk){
    var m = {};
    txData.slice().sort(function(a,b){ return (a.date||'').localeCompare(b.date||''); })
      .forEach(function(tx){
        if(tx.ticker !== tk) return;
        if(owner && (tx.owner||'eda') !== owner) return;
        m[tx.date] = tx.price;
      });
    return m;
  }

  semboller.forEach(function(tk){
    var seri = gecmis && gecmis[tk];
    var sirali, kontrol, sebep = null;
    if(!seri || !Object.keys(seri).length){ sebep = 'fiyat serisi yok'; }
    else {
      sirali = Object.keys(seri).sort();
      kontrol = seriTutarliMi(tk, seri, sirali);
      if(!kontrol.tamam) sebep = kontrol.sebep;
    }
    if(sebep){
      if(yedekAcik){
        var ys = islemSerisi(tk);
        hazir[tk] = { seri: ys, gunler: Object.keys(ys).sort() };
        yedek.push({ticker:tk, sebep:sebep});
        return;
      }
      if(!seri || !Object.keys(seri).length) eksik.push(tk);
      else uyumsuz.push({ticker:tk, sebep:sebep});
      return;
    }
    if(kontrol.dogrulanmadi) dogrulanmayan.push(tk);
    hazir[tk] = { seri: seri, gunler: sirali };
  });

  var seri = [], atlanan = 0;
  gunler.forEach(function(g){
    var toplam = 0, tamam = true;
    for(var i=0; i<semboller.length; i++){
      var tk = semboller[i];
      var adet = qtyOnDate(tk, g, owner, islemler);
      if(adet <= 0) continue;
      var h = hazir[tk];
      var fiyat = h ? sonKapanis(h.seri, h.gunler, g) : null;
      if(fiyat == null){ tamam = false; break; }   // o gun eksik: gun atlanir
      toplam += adet * fiyat;
    }
    if(tamam) seri.push({ d:g, v:toplam });
    else atlanan++;
  });

  return {
    seri: seri, eksik: eksik, uyumsuz: uyumsuz, dogrulanmayan: dogrulanmayan,
    yedek: yedek, atlananGun: atlanan,
    kapsanan: Object.keys(hazir).length, toplam: semboller.length
  };
}

// ── TARIH YARDIMCILARI ──────────────────────────────────────────────
// Tum tarihler 'YYYY-MM-DD' metnidir ve hesap UTC uzerinden yapilir. Yerel
// Date kurup toISOString() ile yazmak UTC+ saat dilimlerinde (Turkiye, +3)
// her gunu bir gun geri kaydiriyordu: is gunu dizisi Pazar gunune basliyor,
// "yil basi" 31 Aralik'a dusuyor, her nokta bir onceki gunun kapanisiyla
// degerleniyordu. Saat diliminden bagimsiz olsun diye hepsi buradan gecer.
function gunEkle(str, n){
  var d = new Date(str + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0,10);
}
function gunFarki(a, b){
  return Math.round((new Date(b + 'T00:00:00Z') - new Date(a + 'T00:00:00Z')) / 86400000);
}
// Kullanicinin takvimindeki bugun (UTC degil, yerel).
function yerelBugun(){
  var d = new Date();
  function p2(n){ return (n < 10 ? '0' : '') + n; }
  return d.getFullYear() + '-' + p2(d.getMonth()+1) + '-' + p2(d.getDate());
}
function haftaSonuMu(str){
  var g = new Date(str + 'T00:00:00Z').getUTCDay();
  return g === 0 || g === 6;
}
// str hafta sonuysa onceki cumaya, degilse kendisine doner.
function isGunuyaYuvarla(str){
  while(haftaSonuMu(str)) str = gunEkle(str, -1);
  return str;
}
// str'den KESINLIKLE once gelen son is gunu.
function oncekiIsGunu(str){
  return isGunuyaYuvarla(gunEkle(str, -1));
}

// Iki tarih arasindaki is gunlerini (hafta ici) uretir.
function isGunleri(basStr, sonStr){
  var out = [];
  var g = basStr;
  while(g <= sonStr){
    if(!haftaSonuMu(g)) out.push(g);
    g = gunEkle(g, 1);
  }
  return out;
}

// ── Hisse portfoyunun zaman agirlikli getirisi ────────────────────
//
// NEDEN AYRI BIR FONKSIYON: computeDietz hesaba yatirilan/cekilen parayi
// dis akis sayar. Ama bu uygulama NAKIT BAKIYESINI TUTMUYOR — yalnizca
// hisseleri. Yatirilan 142.000 $'in bir kismi nakitte ya da opsiyonda
// duruyorsa, hisse degeriyle hesap duzeyindeki akisi ayni denklemde
// kullanmak anlamsiz sonuc verir (denenmisti: -%99).
//
// Dogrusu hisse portfoyunu kendi basina bir alt portfoy saymaktir:
// disaridan giren = alimlar, disari cikan = satislar. Boylece getiri
// yalnizca hisselerin performansini olcer; nakit yonetimi disinda kalir.
//
//            EMV - BMV - F
//   R = ───────────────────── ,  F = alimlar - satislar
//            BMV + Σ(wi·Fi)
function computeTradeDietz(basStr, owner, bmv, emv, sonStrOpt, liste){
  if(bmv == null) return {deger:null, sebep:'Dönem başı değeri bilinmiyor'};
  var sonStr = sonStrOpt || yerelBugun();
  var T = gunFarki(basStr, sonStr);
  if(T <= 0) return {deger:null, sebep:'Dönem henüz başlamadı'};

  var F = 0, agirlikli = 0, adet = 0;
  (liste || txData).forEach(function(tx){
    if(owner && (tx.owner||'eda') !== owner) return;
    if(tx.date <= basStr || tx.date > sonStr) return;   // donem basi degerine zaten dahil
    var akis = (tx.side === 'buy')
      ?  (tx.qty*tx.price + (tx.komisyon||0))
      : -(tx.qty*tx.price - (tx.komisyon||0));
    var gecen = gunFarki(basStr, tx.date);
    var wi = Math.max(0, Math.min(1, (T - gecen) / T));
    F += akis;
    agirlikli += wi * akis;
    adet++;
  });

  var payda = bmv + agirlikli;
  if(payda <= 0) return {deger:null, sebep:'Ağırlıklı sermaye tabanı pozitif değil'};
  var son = (emv != null) ? emv : marketValue(owner);
  return {
    deger: (son - bmv - F)/payda*100,
    kazanc: son - bmv - F,
    bmv: bmv, emv: son, netAkis: F, islem: adet,
    gun: Math.round(T), baslangic: basStr
  };
}
