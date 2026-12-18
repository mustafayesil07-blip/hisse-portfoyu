// Finansal hesaplama regresyon testleri — node --test test/
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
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
