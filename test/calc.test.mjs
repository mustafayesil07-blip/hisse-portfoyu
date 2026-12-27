// Finansal hesaplama regresyon testleri — node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { spawnSync } from 'node:child_process';
import path from 'node:path';
import { loadApp, holdingsSnapshot, taxSnapshot, plain, ROOT } from './harness.mjs';

const golden = JSON.parse(fs.readFileSync(path.join(ROOT, 'test/golden/baseline.json'), 'utf8'));
const app = loadApp();
const { ctx, nodes } = app;

// ─────────── Altin dosya regresyonu ───────────
test('veri hacmi degismedi', () => {
  assert.equal(ctx.txData.length, golden.islemSayisi);
  assert.equal(Object.keys(ctx.kurData).length, golden.kurGunSayisi);
  assert.equal(Object.keys(ctx.yufeData).length, golden.yufeAySayisi);
});

test('acik pozisyonlar birebir ayni', () => {
  assert.deepEqual(holdingsSnapshot(ctx), golden.holdings);
});

for (const key of Object.keys(golden.vergi)) {
  const [owner, yil] = key.split('_');
  if (!golden.vergi[key].satirSayisi) continue;
  test(`vergi satirlari birebir ayni: ${owner} ${yil}`, () => {
    assert.deepEqual(taxSnapshot(ctx, nodes, owner, yil), golden.vergi[key].rows);
  });
}

test('veri denetimi sonucu degismedi', () => {
  for (const y of Object.keys(golden.denetim)) {
    const a = ctx.veriDenetle(y);
    assert.deepEqual({
      yilNeg: a.yilNeg.length, yilNoCost: a.yilNoCost.length, yilPartial: a.yilPartial.length,
      noKur: a.noKur.length, noYufe: a.noYufe.length, noPrice: a.noPrice.length,
    }, golden.denetim[y], `denetim ${y}`);
  }
});

// ─────────── Lot tuketim davranisi (izole) ───────────
const lot = (qty, price, date, komisyon = 0) => ({ qty, price, date, komisyon, remaining: qty });

test('FIFO: en eski lot once tuketilir', () => {
  const q = [lot(10, 100, '2026-01-01'), lot(10, 200, '2026-02-01')];
  const c = plain(ctx.consumeLots(q, { qty: 15, date: '2026-03-01' }));
  assert.deepEqual(c.map(x => [x.qty, x.price]), [[10, 100], [5, 200]]);
  assert.equal(q[1].remaining, 5);
});

test('kismi satis sonrasi yeni alim kuyrugun sonuna eklenir', () => {
  const q = [lot(10, 100, '2026-01-01')];
  ctx.consumeLots(q, { qty: 4, date: '2026-02-01' });
  q.push(lot(10, 300, '2026-03-01'));
  const c = plain(ctx.consumeLots(q, { qty: 8, date: '2026-04-01' }));
  assert.deepEqual(c.map(x => [x.qty, x.price]), [[6, 100], [2, 300]]);
});

test('pozisyonun tamami kapandiginda kuyruk biter', () => {
  const q = [lot(5, 50, '2026-01-01'), lot(5, 60, '2026-01-02')];
  const c = plain(ctx.consumeLots(q, { qty: 10, date: '2026-02-01' }));
  assert.equal(c.reduce((s, x) => s + x.qty, 0), 10);
  assert.equal(q.every(l => l.remaining === 0), true);
});

test('elle lot secimi FIFO yerine gecer, artan FIFO ile tamamlanir', () => {
  const q = [lot(10, 100, '2026-01-01'), lot(10, 200, '2026-02-01'), lot(10, 300, '2026-03-01')];
  const c = plain(ctx.consumeLots(q, {
    qty: 12, date: '2026-04-01',
    lotMatch: [{ date: '2026-03-01', qty: 10 }],
  }));
  assert.deepEqual(c.map(x => [x.qty, x.price]), [[10, 300], [2, 100]]);
});

test('alis kaydi olmayan satis hic lot tuketmez', () => {
  assert.deepEqual(plain(ctx.consumeLots([], { qty: 7, date: '2026-01-01' })), []);
});

// ─────────── Vergi motoru kenar durumlari ───────────
function taxWith(txRows, { owner = 'eda', yil = '2026' } = {}) {
  const saved = ctx.txData;
  ctx.txData = txRows;
  try { return taxSnapshot(ctx, nodes, owner, yil); }
  finally { ctx.txData = saved; }
}
const buy  = (o) => ({ id: o.id, ticker: o.t, sector: 'Teknoloji', side: 'buy',  qty: o.q, price: o.p, komisyon: o.k ?? 0, date: o.d, owner: o.o ?? 'eda' });
const sell = (o) => ({ ...buy(o), side: 'sell', lotMatch: o.lotMatch });

test('kuru olmayan alis lotu matrahi hesaplatmaz', () => {
  const rows = taxWith([
    buy({ id: 1, t: 'ZZZ', q: 10, p: 10, d: '2019-01-02' }), // kur verisi yok
    sell({ id: 2, t: 'ZZZ', q: 10, p: 20, d: '2026-06-01' }),
  ]);
  assert.equal(rows.length, 1);
  assert.equal(rows[0].matrahTRY, null, 'eksik kurda matrah uydurulmamali');
  assert.equal(rows[0].missingBuyKur, true);
});

test('alis kaydi olmayan satisin matrahi null kalir', () => {
  const rows = taxWith([sell({ id: 1, t: 'ZZZ', q: 5, p: 30, d: '2026-06-01' })]);
  assert.equal(rows[0].matrahTRY, null);
});

test('komisyonlar matrahi dusurur', () => {
  const base = [buy({ id: 1, t: 'ZZZ', q: 100, p: 10, d: '2026-06-01' }),
                sell({ id: 2, t: 'ZZZ', q: 100, p: 12, d: '2026-06-10' })];
  const komisyonlu = [{ ...base[0], komisyon: 50 }, { ...base[1], komisyon: 50 }];
  const a = taxWith(base)[0].matrahTRY;
  const b = taxWith(komisyonlu)[0].matrahTRY;
  assert.ok(b < a, `komisyonlu matrah (${b}) komisyonsuzdan (${a}) kucuk olmali`);
});

test('kisi ayrimi: bir kisinin lotu digerinin satisini karsilamaz', () => {
  const rows = taxWith([
    buy({ id: 1, t: 'ZZZ', q: 10, p: 10, d: '2026-06-01', o: 'mustafa' }),
    sell({ id: 2, t: 'ZZZ', q: 10, p: 20, d: '2026-06-10', o: 'eda' }),
  ], { owner: 'eda' });
  assert.equal(rows[0].matrahTRY, null, 'Mustafa\'nin lotu Eda\'nin satisina maliyet olmamali');
});

test('yil filtresi onceki yillarin lot tuketimini bozmaz', () => {
  const tx = [
    buy({ id: 1, t: 'ZZZ', q: 10, p: 10, d: '2025-03-03' }),
    buy({ id: 2, t: 'ZZZ', q: 10, p: 50, d: '2025-04-04' }),
    sell({ id: 3, t: 'ZZZ', q: 10, p: 20, d: '2025-05-05' }), // ilk lotu yer
    sell({ id: 4, t: 'ZZZ', q: 10, p: 60, d: '2026-05-05' }), // ikinci lot kalmali
  ];
  const r2026 = taxWith(tx, { yil: '2026' });
  assert.equal(r2026.length, 1);
  assert.deepEqual(r2026[0].buyDates, ['2025-04-04'],
    '2026 satisi, 2025 satisinin tukettigi lotu tekrar kullanmamali');
});

test('endeksleme yalnizca artis %10 ustunde uygulanir', () => {
  const az = ctx.calcLotYufe('2026-06-15', '2026-07-15'); // bir ay
  const cok = ctx.calcLotYufe('2025-02-15', '2026-07-15'); // uzun donem
  assert.equal(az.eligible, false);
  assert.equal(cok.eligible, true);
  assert.ok(cok.ratio > 1.1);
});

test('eksik YI-UFE ayinda endeksleme uygulanmaz, sessizce uydurulmaz', () => {
  const r = ctx.calcLotYufe('2019-01-15', '2026-07-15');
  assert.equal(r.eligible, false);
  assert.match(r.reason, /endeksi eksik/);
});

// ─────────── Bicimlendirme ───────────
test('fmtQty kayan nokta artiklarini temizler', () => {
  assert.equal(ctx.fmtQty(1199.9999990000001), '1.200');
  assert.equal(ctx.fmtQty(333.333333), '333,33');
  assert.equal(ctx.fmtQty(200), '200');
});

test('getKur is gunu olmayan tarihte onceki gune duser', () => {
  assert.equal(ctx.getKur('2026-10-29'), ctx.getKur('2026-10-27'));
  assert.ok(ctx.getKur('2026-12-11') > 0);
});

// ─────────── Dis para akislari ───────────
test('tohum para hareketleri yuklenir ve TRY toplamlari statement ile birebir', () => {
  const eda = ctx.getCashflows('eda');
  const mus = ctx.getCashflows('mustafa');
  assert.equal(eda.length, 9);
  assert.equal(mus.length, 9);
  const top = l => l.reduce((s, c) => s + c.tryAmount, 0);
  assert.equal(Math.round(top(eda) * 100) / 100, -1135713.04);
  assert.equal(Math.round(top(mus) * 100) / 100, 6795209.00);
});

test('para hareketi tohumu BIRLESTIRICIDIR: kullanici satirini silmez, ustune yazmaz', () => {
  const kendi = { id: 'cf-kullanici-1', owner: 'eda', date: '2026-03-01',
                  tryAmount: 123456.78, type: 'deposit', desc: 'elle girilen' };
  const degistirilmis = { id: 'cf-eda-001', owner: 'eda', date: '2026-05-14',
                          tryAmount: 999999.99, type: 'deposit', desc: 'kullanici duzeltti' };
  const { ctx: c2 } = loadApp({
    storage: { portfolio_cash_v1: JSON.stringify([kendi, degistirilmis]) },
  });
  const list = c2.getCashflows();
  assert.ok(list.some(c => c.id === 'cf-kullanici-1'), 'elle girilen satir korunmali');
  const ilk = list.find(c => c.id === 'cf-eda-001');
  assert.equal(ilk.tryAmount, 999999.99, 'kullanici duzeltmesi ustune yazilmamali');
  assert.equal(list.length, 19, '9 eda + 9 mustafa tohum + 1 kullanici');
});

test('cfUsd o gunun TCMB kuruyla cevirir, kur yoksa null doner', () => {
  const cf = ctx.getCashflows('mustafa')[0];            // 2026-01-23, 260.400,00 TRY
  const k = ctx.getKur(cf.date);
  assert.equal(ctx.cfUsd(cf).toFixed(4), (cf.tryAmount / k).toFixed(4));
  assert.equal(ctx.cfUsd({ date: '1999-01-01', tryAmount: 100 }), null);
});

test('marketValue kisileri ayirir ve Eda icin statement kapanis degerini verir', () => {
  // Statement (11 Aralik 2026) Eda Stock ending value: 50.826,51 $
  assert.equal(ctx.marketValue('eda').toFixed(2), '50826.51');
  const birlesik = ctx.marketValue();
  assert.ok(Math.abs(birlesik - (ctx.marketValue('eda') + ctx.marketValue('mustafa'))) < 0.01);
  assert.ok(ctx.marketValue('mustafa') > 0 && ctx.marketValue('mustafa') < birlesik);
});

test('alim/satim dis akis sayilmaz — netCashflow yalnizca yatirma/cekmeyi toplar', () => {
  const n = ctx.netCashflow(null, null, 'mustafa');
  assert.equal(n.adet, 9);
  assert.equal(n.eksikKur, 0);
  // 9 yatirmanin tamami pozitif: net akis pozitif olmali
  assert.ok(n.net > 100000 && n.net < 200000);
});

test('netCashflow tarih araligina uyar', () => {
  const h = ctx.netCashflow('2026-09-01', '2026-09-30', 'mustafa');
  assert.equal(h.adet, 3); // 24, 25, 28 Eylul
});

test('Dietz, fonlama gecmisi eksikken sayi uretmez, nedenini soyler', () => {
  // Ilk islem 2025'te, ilk para hareketi 2026'da: 2025 statement'i yok.
  for (const o of [undefined, 'eda', 'mustafa']) {
    const r = ctx.computeDietz(null, o);
    assert.equal(r.deger, null);
    assert.match(r.sebep, /para hareketleri eksik/);
  }
});

test('Dietz donem basi piyasa degeri bilinmeyen donemde null doner', () => {
  const r = ctx.computeDietz(new Date('2026-11-01'), 'eda');
  assert.equal(r.deger, null);
  assert.match(r.sebep, /Dönem başı piyasa değeri/);
});

test('Dietz fonlama gecmisi tamken gercek yuzde uretir', () => {
  // Tohum para hareketleri eda/mustafa icindir; izole kalmak icin ucuncu kisi.
  // Tek alim, oncesinde onu fonlayan tek yatirma: BMV=0 varsayimi gecerli.
  const { ctx: c2 } = loadApp({
    storage: {
      portfolio_seed_ver: '20261212-stmt',
      portfolio_tx_v1: JSON.stringify([
        { id: 't1', ticker: 'AAA', sector: 'Tek', side: 'buy', qty: 100,
          price: 10, komisyon: 0, date: '2026-06-02', owner: 'ayse' },
      ]),
      portfolio_cash_v1: JSON.stringify([
        { id: 'cf-x', owner: 'ayse', date: '2026-06-01', tryAmount: 50000,
          type: 'deposit', desc: 'test' },
      ]),
      portfolio_prices_v1: JSON.stringify({ AAA: 20 }),
    },
  });
  const r = c2.computeDietz(null, 'ayse');
  assert.ok(r.deger !== null, 'hesaplanabilmeli: ' + r.sebep);
  // 50.000 TRY / kur(2026-06-01) yatirildi, pozisyon 100x20 = 2.000 $
  const yatirilan = 50000 / c2.getKur('2026-06-01');
  const beklenen = (2000 - yatirilan) / yatirilan * 100;
  assert.ok(Math.abs(r.deger - beklenen) < 0.01, r.deger + ' vs ' + beklenen);
  assert.equal(r.bmv, 0);
});

// ─────────── Performans serisi ───────────
const H = {                       // iki sembollu kucuk gecmis
  AAA: { '2026-01-02':10, '2026-01-05':12, '2026-01-06':11 },
  BBB: { '2026-01-02':5,  '2026-01-05':5,  '2026-01-06':6  },
};
function seriCtx(){
  return loadApp({ storage: {
    portfolio_seed_ver: '20261212-stmt',
    portfolio_cash_v1: '[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'Tek', side:'buy',  qty:100, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'BBB', sector:'Tek', side:'buy',  qty:200, price:5,  komisyon:0, date:'2026-01-05', owner:'ayse' },
      { id:'c', ticker:'AAA', sector:'Tek', side:'sell', qty:40,  price:12, komisyon:0, date:'2026-01-05', owner:'ayse' },
    ]),
  }}).ctx;
}

test('qtyOnDate o gune kadarki islemleri toplar', () => {
  const c = seriCtx();
  assert.equal(c.qtyOnDate('AAA','2026-01-01','ayse'), 0);
  assert.equal(c.qtyOnDate('AAA','2026-01-02','ayse'), 100);
  assert.equal(c.qtyOnDate('AAA','2026-01-05','ayse'), 60);
  assert.equal(c.qtyOnDate('BBB','2026-01-02','ayse'), 0);
});

test('seri her gun icin adet x o gunun kapanisini toplar', () => {
  const c = seriCtx();
  const r = c.buildPortfolioSeries(['2026-01-02','2026-01-05','2026-01-06'], H, 'ayse');
  assert.equal(r.seri.length, 3);
  assert.equal(r.seri[0].v, 100*10);            // yalniz AAA
  assert.equal(r.seri[1].v, 60*12 + 200*5);     // AAA kismi satildi + BBB alindi
  assert.equal(r.seri[2].v, 60*11 + 200*6);
});

test('hafta sonu/tatilde en son kapanis kullanilir', () => {
  const c = seriCtx();
  // 01-07 serilerde yok: 01-06 kapanisi tasinir
  const r = c.buildPortfolioSeries(['2026-01-07'], H, 'ayse');
  assert.equal(r.seri[0].v, 60*11 + 200*6);
});

test('elde olan sembolun o gun fiyati yoksa gun hic cizilmez', () => {
  const c = seriCtx();
  // BBB serisi 01-05'te basliyor; 01-02'de BBB elde degil, sorun yok.
  // AAA serisini kirpinca 01-02 cizilemez olmali.
  const eksikH = { AAA: { '2026-01-05':12 }, BBB: H.BBB };
  const r = c.buildPortfolioSeries(['2026-01-02','2026-01-05'], eksikH, 'ayse');
  assert.equal(r.atlananGun, 1);
  assert.equal(r.seri.length, 1);
  assert.equal(r.seri[0].d, '2026-01-05');
});

test('olcegi kayan sembol seriden cikarilir ve sebebi bildirilir', () => {
  const c = seriCtx();
  // AAA kapanislari 20 kat yuksek: islem fiyatlariyla uyusmuyor
  const kayik = { AAA: { '2026-01-02':200, '2026-01-05':240, '2026-01-06':220 }, BBB: H.BBB };
  const r = c.buildPortfolioSeries(['2026-01-06'], kayik, 'ayse');
  assert.equal(r.uyumsuz.length, 1);
  assert.equal(r.uyumsuz[0].ticker, 'AAA');
  assert.match(r.uyumsuz[0].sebep, /kat düşük|kat yüksek/);
  assert.equal(r.atlananGun, 1, 'AAA hala elde oldugu icin o gun cizilemez');
});

test('opsiyon atamasindan gelen lot olcek kontrolune girmez', () => {
  // Atamada maliyet strike fiyatidir; piyasa fiyatindan cok farkli olabilir.
  const { ctx: c } = loadApp({ storage: {
    portfolio_seed_ver: '20261212-stmt',
    portfolio_cash_v1: '[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'Tek', side:'buy', qty:100, price:50, komisyon:0,
        date:'2026-01-02', owner:'ayse', assigned:true },
      { id:'b', ticker:'AAA', sector:'Tek', side:'sell', qty:100, price:10.1, komisyon:0,
        date:'2026-01-06', owner:'ayse' },
    ]),
  }});
  const r = c.buildPortfolioSeries(['2026-01-05'], { AAA: H.AAA }, 'ayse');
  assert.equal(r.uyumsuz.length, 0, 'strike fiyati uyumsuzluk sayilmamali');
});

test('computeTradeDietz alim/satimi dis akis sayar, para hareketini degil', () => {
  const c = seriCtx();
  // 01-02 basi: BMV 1000. Donemde BBB alimi +1000, AAA satisi -480.
  const r = c.computeTradeDietz('2026-01-02', 'ayse', 1000, 60*11 + 200*6);
  assert.ok(r.deger !== null, r.sebep);
  assert.equal(r.netAkis, 1000 - 480);
  assert.equal(r.islem, 2);
  assert.equal(Math.round(r.kazanc), Math.round((660+1200) - 1000 - 520));
});

test('computeTradeDietz donem basi degeri yoksa sayi uretmez', () => {
  const c = seriCtx();
  assert.equal(c.computeTradeDietz('2026-01-02','ayse',null).deger, null);
});

// ─────────── Performans: zincirlenmis TWR (ikinci iyilestirme) ───────────
// Senaryo: AAA 100@10 (01-02), BBB 200@5 + AAA 40@12 satis (01-05).
//   01-02: V=1000
//   01-05: V=1720, B=1000, S=480 → r=(1720+480)/(1000+1000)-1 = %10
//   01-06: V=1860, akis yok      → r=1860/1720-1 = %8,14
test('TWR: grafigin son noktasi etiketle AYNI sayidir', () => {
  const c = seriCtx();
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',H);
  const son = r.noktalar[r.noktalar.length-1];
  assert.equal(son.twr, r.twr);
  assert.equal(son.kazanc, r.kazanc);
  assert.ok(Math.abs(r.twr - (1.10*(1860/1720)-1)*100) < 1e-9);
  assert.ok(Math.abs(r.kazanc - 340) < 1e-9);
  assert.equal(r.ilkGun, '2026-01-02');
  assert.equal(r.sonGun, '2026-01-06');
  assert.equal(r.noktalar[0].twr, 0);
});

test('TWR: alim yapmak getiriyi sisirmez (fiyat sabitken getiri 0)', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'T', side:'buy', qty:100, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'AAA', sector:'T', side:'buy', qty:900, price:10, komisyon:0, date:'2026-01-05', owner:'ayse' },
    ])}}).ctx;
  const g = { AAA:{ '2026-01-02':10, '2026-01-05':10, '2026-01-06':10 } };
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',g);
  assert.equal(r.noktalar[2].v, 10000);      // piyasa degeri 10 kat artti
  assert.equal(r.twr, 0);                     // ama getiri yok
  assert.equal(r.kazanc, 0);
});

test('TWR: piyasa degeri yukselirken getiri negatifse grafik de negatif (isaret tutarli)', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'T', side:'buy', qty:100, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'AAA', sector:'T', side:'buy', qty:900, price:9,  komisyon:0, date:'2026-01-05', owner:'ayse' },
    ])}}).ctx;
  const g = { AAA:{ '2026-01-02':10, '2026-01-05':9, '2026-01-06':8 } };
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',g);
  assert.ok(r.noktalar[2].v > r.noktalar[0].v);   // deger 1000 → 8000: yukari
  assert.ok(r.twr < 0, 'getiri negatif olmali: ' + r.twr);
  assert.ok(r.kazanc < 0);
  assert.ok(r.noktalar.every(n => n.twr <= 0));
});

test('TWR: dis akis yokken Modified Dietz ile ayni sonucu verir', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'T', side:'buy', qty:100, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
    ])}}).ctx;
  const g = { AAA:{ '2026-01-02':10, '2026-01-05':12, '2026-01-06':11 } };
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',g);
  assert.ok(Math.abs(r.twr - 10) < 1e-9);
  assert.ok(Math.abs(r.dietz - 10) < 1e-9);
});

test('TWR: buyuk sermayede kazanc, kucuk sermayede zarar → yuzde negatif, tutar pozitif olabilir (tanim geregi)', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'T', side:'buy',  qty:1000, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'AAA', sector:'T', side:'sell', qty:900,  price:12, komisyon:0, date:'2026-01-05', owner:'ayse' },
    ])}}).ctx;
  const g = { AAA:{ '2026-01-02':10, '2026-01-05':12, '2026-01-06':6 } };
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',g);
  assert.ok(Math.abs(r.kazanc - 1400) < 1e-9);          // +2000 − 600
  assert.ok(Math.abs(r.twr - (-40)) < 1e-9);            // 1.2 × 0.5 − 1
  assert.ok(r.noktalar[r.noktalar.length-1].twr < 0);   // grafik de etiketle ayni isaret
});

test('TWR: seri/ilk-son noktadan az veride sayi uretmez, sebebini soyler', () => {
  const c = seriCtx();
  const r = c.computePerformans('2026-01-02','2026-01-02','ayse',H);
  assert.equal(r.twr, null);
  assert.ok(r.sebep);
});

test('Islem fiyati yedegi: olcegi kayan sembol kendi islem fiyatlariyla degerlenir', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'PBK', sector:'T', side:'buy',  qty:100, price:1.4,  komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'PBK', sector:'T', side:'sell', qty:100, price:0.28, komisyon:0, date:'2026-01-06', owner:'ayse' },
    ])}}).ctx;
  const kayik = { PBK:{ '2026-01-02':28, '2026-01-05':29, '2026-01-06':30 } };   // baska sirket
  const gunler = ['2026-01-02','2026-01-05','2026-01-06'];
  const varsayilan = c.buildPortfolioSeries(gunler, kayik, 'ayse');
  assert.equal(varsayilan.uyumsuz.length, 1);        // varsayilan: disarida
  assert.equal(varsayilan.yedek.length, 0);
  const yedekli = c.buildPortfolioSeries(gunler, kayik, 'ayse', {islemFiyatYedegi:true});
  assert.equal(yedekli.yedek.length, 1);
  assert.equal(yedekli.yedek[0].ticker, 'PBK');
  assert.equal(yedekli.seri.length, 3);
  assert.equal(yedekli.seri[0].v, 140);              // 100 x 1.4 (son islem fiyati)
  assert.equal(yedekli.seri[1].v, 140);              // ileri tasinir
  const r = c.computePerformans('2026-01-02','2026-01-06','ayse',kayik);
  assert.equal(r.yedek.length, 1);
  // 140 → satis 28: gercek kayip -112 USD, %80 dusus
  assert.ok(Math.abs(r.kazanc - (-112)) < 1e-9);
  assert.ok(Math.abs(r.twr - (-80)) < 1e-9);
});

test('donemBaslangici: sabit tarihler, 3A ile 6A farkli, hafta sonu onceki cumaya yuvarlanir', () => {
  const c = seriCtx();
  const bugun = '2026-12-18';                          // Cuma
  assert.equal(c.donemBaslangici('1H', bugun, 'ayse'), '2026-12-11');
  assert.equal(c.donemBaslangici('1A', bugun, 'ayse'), '2026-11-18');
  assert.equal(c.donemBaslangici('YTD', bugun, 'ayse'), '2025-12-31');   // onceki yilin son is gunu
  assert.notEqual(c.donemBaslangici('3A', bugun, 'ayse'), c.donemBaslangici('6A', bugun, 'ayse'));
  assert.equal(c.donemBaslangici('3A', '2026-12-20', 'ayse'), '2026-09-18');  // Pazar - 91 gun = Cuma
  assert.equal(c.donemBaslangici('ALL', bugun, 'ayse'), '2026-01-01');        // ilk islemden (01-02) onceki hafta ici gun
  assert.equal(c.donemBaslangici('YTD', '2027-01-04', 'ayse'), '2026-12-31');
});

test('tarih yardimcilari UTC tabanli, hafta sonunu atlar', () => {
  const c = seriCtx();
  assert.deepEqual(plain(c.isGunleri('2026-12-14','2026-12-20')),
    ['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18']);
  assert.equal(c.gunEkle('2026-02-28', 1), '2026-03-01');
  assert.equal(c.gunFarki('2026-01-01','2026-12-18'), 351);
  assert.equal(c.oncekiIsGunu('2026-01-05'), '2026-01-02');
});

// Saat dilimi regresyonu: Turkiye (UTC+3) gunleri bir gun geri kaydiriyordu.
for (const tz of ['Europe/Istanbul', 'America/Los_Angeles', 'Pacific/Auckland']) {
  test(`tarih hesaplari saat diliminden bagimsiz: ${tz}`, () => {
    const kod = `
      import { loadApp } from ${JSON.stringify(path.join(ROOT, 'test/harness.mjs'))};
      const c = loadApp().ctx;
      console.log(JSON.stringify({
        gun: c.isGunleri('2026-12-14','2026-12-18'),
        ytd: c.donemBaslangici('YTD','2026-12-18',null),
        h1:  c.donemBaslangici('1H','2026-12-18',null),
      }));`;
    const out = spawnSync(process.execPath, ['--input-type=module', '-e', kod],
      { env: { ...process.env, TZ: tz }, encoding: 'utf8' });
    assert.equal(out.status, 0, out.stderr);
    const o = JSON.parse(out.stdout.trim().split('\n').pop());
    assert.deepEqual(o.gun, ['2026-12-14','2026-12-15','2026-12-16','2026-12-17','2026-12-18']);
    assert.equal(o.ytd, '2025-12-31');
    assert.equal(o.h1, '2026-12-11');
  });
}

test('Gerceklesen + gerceklesmemis K/Z = grafigin toplam kazanci (tutarli fiyatlarla)', () => {
  const c = loadApp({ storage:{
    portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'a', ticker:'AAA', sector:'T', side:'buy',  qty:100, price:10, komisyon:0, date:'2026-01-02', owner:'ayse' },
      { id:'b', ticker:'AAA', sector:'T', side:'sell', qty:40,  price:12, komisyon:0, date:'2026-01-05', owner:'ayse' },
      { id:'c', ticker:'BBB', sector:'T', side:'buy',  qty:200, price:5,  komisyon:0, date:'2026-01-05', owner:'ayse' },
    ])}}).ctx;
  c.dayChange = {};
  c.prices = { AAA: 11, BBB: 6 };                        // serinin son kapanisiyla ayni
  const r = c.computePerformans('2026-01-01','2026-01-06','ayse',H);
  const gerceklesen = c.gerceklesenKZ('ayse');
  const gerceklesmemis = c.computeHoldings('ayse').reduce((t,h)=>t+h.unrealizedPnl, 0);
  assert.ok(Math.abs(gerceklesen - 80) < 1e-9);          // 40 x (12-10)
  assert.ok(Math.abs(r.kazanc - (gerceklesen + gerceklesmemis)) < 1e-6,
    `${r.kazanc} vs ${gerceklesen + gerceklesmemis}`);
});

// ─────────── Performans denetimi: eksik alis, atama, spinoff, tazeleme ───────────
function txCtx(tx){
  return loadApp({ storage:{ portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_tx_v1: JSON.stringify(tx.map((t,i)=>({ id:'t'+i, sector:'T', komisyon:0, owner:'eda', ...t }))) }}).ctx;
}
const G3 = { AAA:{ '2026-01-01':10, '2026-01-02':10, '2026-01-05':12, '2026-01-06':12 } };

test('alis kaydi olmayan satis kar sayilmaz; birlesik = kisilerin toplami', () => {
  const c = txCtx([
    { ticker:'AAA', side:'buy',  qty:100, price:10, date:'2026-01-02' },
    { ticker:'AAA', side:'sell', qty:100, price:12, date:'2026-01-06' },
    { ticker:'AAA', side:'buy',  qty:10,  price:10, date:'2026-01-02', owner:'mustafa' },
    { ticker:'AAA', side:'sell', qty:40,  price:12, date:'2026-01-05', owner:'mustafa' },
  ]);
  const p = o => c.computePerformans('2026-01-01','2026-01-06',o,G3);
  assert.equal(p('mustafa').kazanc, 20);                 // 10 adet x 2; 30 adet disarida
  assert.equal(p(null).kazanc, p('eda').kazanc + p('mustafa').kazanc);
  assert.equal(p('mustafa').eslesmeyen[0].adet, 30);
  assert.equal(c.gerceklesenKZ('mustafa'), 20);
  assert.equal(c.txData.find(t => t.qty === 40).qty, 40);  // kayit degismez
});

test('atama performansa kapanis fiyatiyla girer, fark ayrica bildirilir', () => {
  const c = txCtx([{ ticker:'AAA', side:'buy', qty:100, price:15, date:'2026-01-02', assigned:true }]);
  const r = c.computePerformans('2026-01-01','2026-01-06','eda',G3);
  assert.equal(r.kazanc, 200);
  assert.equal(r.atamaEtkisi, -500);
  assert.equal(c.txData[0].price, 15);
});

test('spinoff para girisi sayilmaz, toplam kazanc degismez', () => {
  const c = txCtx([
    { ticker:'MOD',  side:'buy', qty:10, price:85, date:'2026-09-28' },
    { ticker:'THRM', side:'buy', qty:5,  price:30, date:'2026-10-01' },
  ]);
  const h = { MOD:{ '2026-09-25':100,'2026-09-28':100,'2026-09-30':100,'2026-10-01':80 }, THRM:{ '2026-09-30':40,'2026-10-01':40 } };
  assert.equal(c.computePerformans('2026-09-30','2026-10-01','eda',h).kazanc, 0);
  assert.ok(Math.abs(c.computePerformans('2026-09-25','2026-10-01','eda',h).kazanc) < 1e-9);
});

test('gercek veride: gerceklesen + gerceklesmemis = performans + atama etkisi', () => {
  const c = loadApp().ctx;
  // Her sembolun her islem gunu icin kapanisi olan yapay gecmis
  const h = {}, son = '2026-12-11';
  c.dayChange = {}; c.prices = {};
  for (const t of c.txData) (h[t.ticker] ??= {})[t.date] = t.price * (t.assigned ? 0.9 : 1.02);
  for (const k in h) { h[k][son] = 20; }
  for (const k in h) c.prices[k] = c.seriTutarliMi(k, h[k], Object.keys(h[k]).sort()).tamam ? 20 : null;
  for (const o of [null,'eda','mustafa']) {
    const r = c.computePerformans(c.donemBaslangici('ALL', son, o), son, o, h);
    const kz = c.gerceklesenKZ(o) + c.computeHoldings(o).reduce((t,x)=>t+x.unrealizedPnl,0);
    assert.equal(r.yedek.length, 0);
    assert.ok(Math.abs(kz - (r.kazanc + r.atamaEtkisi)) < 0.01, `${o}: ${kz} vs ${r.kazanc + r.atamaEtkisi}`);
  }
});

test('kapanis New York 16:20 sonrasi kesinlesir; seans ici gun atilir', () => {
  const c = seriCtx();
  assert.equal(c.sonTamamKapanis(new Date('2026-12-18T20:00:00Z')), '2026-12-17');  // 15:00 NY
  assert.equal(c.sonTamamKapanis(new Date('2026-12-18T21:30:00Z')), '2026-12-18');  // 16:30 NY
  assert.equal(c.sonTamamKapanis(new Date('2026-12-20T12:00:00Z')), '2026-12-18');  // Pazar
  assert.equal(c.sonTamamKapanis(new Date('2026-07-15T20:30:00Z')), '2026-07-15');  // yaz saati
  assert.deepEqual(plain(c.seansIciGunuAt({ '2026-12-17':1, '2026-12-18':2 }, new Date('2026-12-18T20:00:00Z'))), { '2026-12-17':1 });
});

test('gecmis tazeleme: elde olan eskiyince iner, kapanmis pozisyon inmez', () => {
  const c = txCtx([
    { ticker:'AAA', side:'buy',  qty:1, price:10, date:'2026-01-02' },
    { ticker:'BBB', side:'buy',  qty:1, price:10, date:'2026-01-02' },
    { ticker:'BBB', side:'sell', qty:1, price:10, date:'2026-01-05' },
    { ticker:'YENI',side:'buy',  qty:1, price:10, date:'2026-01-05' },
  ]);
  const m = t => ({ cekildi:t }), h = { AAA:{x:1}, BBB:{x:1} };
  const l = (simdi, meta) => plain(c.gecmisiYenilenecekler(new Date(simdi), h, meta));
  const eski = { AAA:m('2026-01-06T22:00:00Z'), BBB:m('2026-01-06T22:00:00Z') };
  assert.deepEqual(l('2026-01-08T12:00:00Z', eski), ['AAA','YENI']);
  assert.deepEqual(l('2026-01-07T12:00:00Z', eski), ['YENI']);
  assert.deepEqual(l('2026-01-07T12:00:00Z', { ...eski, YENI:{ deneme:'2026-01-07T10:00:00Z' } }), []);
});

test('eski seri bugune duz cizgiyle uzatilmaz', () => {
  const c = txCtx([{ ticker:'AAA', side:'buy', qty:1, price:10, date:'2026-01-02' }]);
  assert.equal(c.perfSonGunu('2026-02-01', 'eda', G3), '2026-01-06');
});

test('gunluk degisim: bugun alinan, bugun satilan ve seans sonrasi fiyat', () => {
  const c = txCtx([
    { ticker:'AAA', side:'buy',  qty:10, price:8,  date:'2026-01-02' },
    { ticker:'AAA', side:'buy',  qty:10, price:11, date:'2026-01-06' },
    { ticker:'AAA', side:'sell', qty:5,  price:12, date:'2026-01-06' },
  ]);
  c.prices = { AAA:12 };
  c.dayChange = { AAA:{ previousClose:10, marketState:'REGULAR', seansGunu:'2026-01-06' } };
  assert.equal(c.gunlukDegisim('eda').usd, 30);          // 10x2 + 10x1
  c.dayChange.AAA.marketState = 'POST'; c.dayChange.AAA.postMarketPrice = 13;
  assert.equal(c.gunlukDegisim('eda').usd, 45);          // kalan 15 adet x +1
  // Acilis oncesi: dunku hareket degil, son kapanisa gore
  c.dayChange = { AAA:{ previousClose:10, marketState:'PRE', preMarketPrice:12.5, seansGunu:'2026-01-06', cekimGunu:'2026-01-07' } };
  assert.equal(c.gunlukDegisim('eda').usd, 7.5);
  c.dayChange = {};
  assert.equal(c.gunlukDegisim('eda').usd, null);
});

// ─────────── Sektor adlari ───────────
test('sektor gocu yalniz sector alanini degistirir, bir kez calisir, elle duzenleme ezilmez', () => {
  const eski = [
    { id:'a', ticker:'IONQ', sector:'Teknoloji', side:'buy', qty:5, price:10, komisyon:1, date:'2026-02-02', owner:'eda', note:'x' },
    { id:'b', ticker:'ZZZZ', sector:'Diger', side:'buy', qty:1, price:2, komisyon:0, date:'2026-02-03', owner:'eda' },
  ];
  const storage = { portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]',
    portfolio_seed_applied_v1: JSON.stringify([]), portfolio_tx_v1: JSON.stringify(eski) };
  const c = loadApp({ storage }).ctx;
  const a = c.txData.find(t => t.id === 'a'), b = c.txData.find(t => t.id === 'b');
  assert.equal(a.sector, 'Kuantum Bilişim');
  assert.equal(b.sector, 'Diger');                       // haritada yok: dokunulmaz
  assert.deepEqual(plain({ ...a, sector:0 }), { id:'a', ticker:'IONQ', sector:0, side:'buy', qty:5, price:10, komisyon:1, date:'2026-02-02', owner:'eda', note:'x' });
  // kullanici elle degistirir, yeniden yukleme ezmez
  const kayit = JSON.parse(storage.portfolio_tx_v1);
  kayit.find(t => t.id === 'a').sector = 'Hisse ETF';
  storage.portfolio_tx_v1 = JSON.stringify(kayit);
  const c2 = loadApp({ storage }).ctx;
  assert.equal(c2.txData.find(t => t.id === 'a').sector, 'Hisse ETF');
});

test('surum 1 cihazda yalniz yeni semboller (MOD/PBK/SRXH) guncellenir, elle duzenleme ezilmez', () => {
  const eski = [
    { id:'a', ticker:'IONQ', sector:'Benim Sektorum', side:'buy', qty:5, price:10, komisyon:1, date:'2026-02-02', owner:'eda' },
    { id:'b', ticker:'MOD',  sector:'Sanayi', side:'buy', qty:5, price:10, komisyon:1, date:'2026-02-02', owner:'eda' },
    { id:'c', ticker:'PBK',  sector:'Enerji', side:'buy', qty:5, price:10, komisyon:1, date:'2026-02-02', owner:'eda' },
  ];
  const c = loadApp({ storage:{ portfolio_seed_ver:'20261212-stmt', portfolio_cash_v1:'[]', portfolio_sector_migr_v1:'1',
    portfolio_tx_v1: JSON.stringify(eski) }}).ctx;
  const g = id => c.txData.find(t => t.id === id).sector;
  assert.equal(g('a'), 'Benim Sektorum');
  assert.equal(g('b'), 'Termal Yönetim');
  assert.equal(g('c'), 'Yenilenebilir Enerji');
});

test('acik pozisyonlarin hepsi haritada ve listede', () => {
  const c = loadApp().ctx;
  for (const h of c.computeHoldings(null)) {
    assert.ok(c.SEKTOR_HARITA[h.ticker], h.ticker + ' haritada yok');
    assert.ok(c.SEKTOR_LISTESI.includes(h.sector), h.sector + ' listede yok');
  }
});

// ─────────── Islem yazma (Faz 4) ───────────
function yazmaCtx(){
  return loadApp({ storage: {
    portfolio_seed_ver: '20261212-stmt',
    portfolio_cash_v1: '[]',
    portfolio_tx_v1: JSON.stringify([
      { id: 101, ticker:'AAA', sector:'Tek', side:'buy', qty:10, price:5, komisyon:1,
        date:'2026-02-02', owner:'eda', note:'ilk', assigned:true, lotMatch:[{d:'x'}] },
      { id: '202', ticker:'BBB', sector:'Tek', side:'sell', qty:3, price:9, komisyon:0,
        date:'2026-03-03', owner:'mustafa' },
    ]),
  }}).ctx;
}

test('txBul id tipi farkli olsa da bulur (tohum sayi, yeni kayit metin)', () => {
  const c = yazmaCtx();
  assert.equal(c.txBul(101).ticker, 'AAA');
  assert.equal(c.txBul('101').ticker, 'AAA');
  assert.equal(c.txBul(202).ticker, 'BBB');
  assert.equal(c.txBul('yok'), null);
});

test('txEkle sembolu buyuk harfe cevirir ve kaydeder', () => {
  const c = yazmaCtx();
  const t = c.txEkle({ ticker:' ccc ', qty:4, price:2.5, date:'2026-04-04', side:'buy' });
  assert.equal(t.ticker, 'CCC');
  assert.equal(t.owner, 'eda');
  assert.equal(t.komisyon, 0);
  assert.equal(c.txData.length, 3);
  assert.equal(JSON.parse(c.localStorage.getItem('portfolio_tx_v1')).length, 3);
});

test('txEkle gecersiz kaydi reddeder', () => {
  const c = yazmaCtx();
  assert.throws(()=>c.txEkle({ ticker:'', qty:1, price:1, date:'2026-01-01' }), /Sembol/);
  assert.throws(()=>c.txEkle({ ticker:'X', qty:0, price:1, date:'2026-01-01' }), /Adet/);
  assert.throws(()=>c.txEkle({ ticker:'X', qty:1, price:0, date:'2026-01-01' }), /Fiyat/);
  assert.throws(()=>c.txEkle({ ticker:'X', qty:1, price:1 }), /Tarih/);
  assert.equal(c.txData.length, 2, 'reddedilen kayit eklenmemeli');
});

test('txGuncelle yalnizca verilen alanlari degistirir, digerlerini korur', () => {
  const c = yazmaCtx();
  c.txGuncelle(101, { qty: 12, price: 6 });
  const t = c.txBul(101);
  assert.equal(t.qty, 12);
  assert.equal(t.price, 6);
  assert.equal(t.komisyon, 1,  'dokunulmayan alan korunmali');
  assert.equal(t.note, 'ilk',  'not korunmali');
  assert.equal(t.assigned, true, 'atama isareti korunmali');
  assert.ok(t.lotMatch,          'elle lot secimi korunmali');
});

test('txGuncelle gecersiz degeri reddeder ve kaydi bozmaz', () => {
  const c = yazmaCtx();
  assert.throws(()=>c.txGuncelle(101, { qty: -5 }), /Adet/);
  assert.equal(c.txBul(101).qty, 10);
});

test('txSil kaydi ve ona bagli matrah girisini birlikte siler', () => {
  const c = loadApp({ storage: {
    portfolio_seed_ver: '20261212-stmt',
    portfolio_cash_v1: '[]',
    portfolio_tx_v1: JSON.stringify([
      { id:'202', ticker:'BBB', sector:'Tek', side:'sell', qty:3, price:9, komisyon:0,
        date:'2026-03-03', owner:'eda' },
    ]),
    portfolio_vergi_override_v1: JSON.stringify({ '202': 1234 }),
  }}).ctx;
  assert.equal(c.vergiOverride['202'], 1234);
  assert.equal(c.txSil('202'), 1);
  assert.equal(c.txData.length, 0);
  assert.equal(c.vergiOverride['202'], undefined, 'silinen islemin matrahi da gitmeli');
  assert.throws(()=>c.txSil('202'), /bulunamadı/);
});

test('silme/duzenleme pozisyonlara aninda yansir', () => {
  const c = yazmaCtx();
  c.prices.AAA = 7;
  assert.equal(c.computeHoldings('eda').find(h=>h.ticker==='AAA').qty, 10);
  c.txGuncelle(101, { qty: 25 });
  assert.equal(c.computeHoldings('eda').find(h=>h.ticker==='AAA').qty, 25);
  c.txSil(101);
  assert.equal(c.computeHoldings('eda').find(h=>h.ticker==='AAA'), undefined);
});

// ─────────── Tohum verisi uzerine yazmamali (Faz 8) ───────────
// Eskiden seed surumu degisince txData butunuyle degistiriliyordu ve elle
// girilen islemler kayboluyordu. Asagidaki testler bunun bir daha
// olmayacagini cakiyor.

const TOHUM_VER = '20261212-stmt';

test('ilk kurulumda tohum tumuyle yuklenir', () => {
  const depo = {};
  const c = loadApp({ storage: depo }).ctx;
  assert.equal(c.txData.length, c.IBKR_SEED_TX.length);
  assert.equal(JSON.parse(depo.portfolio_seed_applied_v1).length, c.IBKR_SEED_TX.length);
  assert.equal(depo.portfolio_seed_ver, TOHUM_VER);
});

test('elle girilen islem tohum yuklenirken silinmez', () => {
  const elle = { id:'elle-1', ticker:'ZZZ', sector:'Tek', side:'buy', qty:5, price:10,
                 komisyon:0, date:'2026-05-05', owner:'eda' };
  const depo = { portfolio_tx_v1: JSON.stringify([elle]) };   // seed damgasi yok
  const c = loadApp({ storage: depo }).ctx;
  assert.ok(c.txBul('elle-1'), 'elle girilen islem duruyor olmali');
  assert.equal(c.txData.length, c.IBKR_SEED_TX.length + 1);
});

test('guncel tohum zaten uygulanmissa hicbir sey eklenmez', () => {
  const depo = {
    portfolio_seed_ver: TOHUM_VER,
    portfolio_tx_v1: JSON.stringify([
      { id:'x1', ticker:'AAA', sector:'Tek', side:'buy', qty:1, price:1, komisyon:0,
        date:'2026-01-01', owner:'eda' },
    ]),
  };
  const c = loadApp({ storage: depo }).ctx;
  assert.equal(c.txData.length, 1, 'eski damga varsa tohum tekrar eklenmemeli');
});

test('kullanicinin sildigi tohum kaydi geri gelmez', () => {
  const depo = {};
  const ilk = loadApp({ storage: depo }).ctx;
  const silinecek = ilk.IBKR_SEED_TX[0].id;
  ilk.txSil(silinecek);
  const kalan = ilk.txData.length;
  const ikinci = loadApp({ storage: depo }).ctx;   // uygulama yeniden acildi
  assert.equal(ikinci.txData.length, kalan, 'silinen kayit geri gelmemeli');
  assert.equal(ikinci.txBul(silinecek), null);
});

test('duzenlenen tohum kaydi uzerine yazilmaz', () => {
  const depo = {};
  const ilk = loadApp({ storage: depo }).ctx;
  const hedef = ilk.IBKR_SEED_TX[0].id;
  ilk.txGuncelle(hedef, { komisyon: 99.5 });
  const ikinci = loadApp({ storage: depo }).ctx;
  assert.equal(ikinci.txBul(hedef).komisyon, 99.5, 'elle duzeltme korunmali');
  assert.equal(ikinci.txData.length, ikinci.IBKR_SEED_TX.length);
});

test('eski tohum surumunden gelen cihazda kayitlar cogaltilmaz', () => {
  // Eski mekanizma calismis: tum tohum kayitlari yazilmis ama damga eski.
  const temiz = loadApp({ storage:{} }).ctx;
  const depo = {
    portfolio_seed_ver: '20260101-eski',
    portfolio_tx_v1: JSON.stringify(temiz.IBKR_SEED_TX),
  };
  const c = loadApp({ storage: depo }).ctx;
  assert.equal(c.txData.length, c.IBKR_SEED_TX.length, 'ayni islemler ikinci kez eklenmemeli');
});

test('tohum fiyatlari guncel fiyatin uzerine yazmaz', () => {
  const depo = { portfolio_prices_v1: JSON.stringify({ MU: 999 }) };
  const c = loadApp({ storage: depo }).ctx;
  assert.equal(c.prices.MU, 999, 'elde duran fiyat korunmali');
  assert.ok(Object.keys(c.prices).length > 1, 'eksik fiyatlar tohumdan doldurulmali');
});
