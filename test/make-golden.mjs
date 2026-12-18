// Mevcut hesaplama ciktilarini "altin dosya" olarak kaydeder.
// Yeniden tasarim boyunca bu ciktilarin degismemesi gerekir.
import fs from 'node:fs';
import path from 'node:path';
import { loadApp, holdingsSnapshot, taxSnapshot, ROOT } from './harness.mjs';

const { ctx, nodes } = loadApp();
const OWNERS = ['eda', 'mustafa', 'ayse'];
const YEARS = ['2025', '2026'];

const golden = {
  not: 'Faz 0 referans ciktisi. Yeniden tasarim bunlari degistirmemeli.',
  islemSayisi: ctx.txData.length,
  kurGunSayisi: Object.keys(ctx.kurData).length,
  yufeAySayisi: Object.keys(ctx.yufeData).length,
  holdings: holdingsSnapshot(ctx),
  vergi: {},
  denetim: {},
};
for (const o of OWNERS) {
  for (const y of YEARS) {
    const rows = taxSnapshot(ctx, nodes, o, y);
    golden.vergi[`${o}_${y}`] = {
      satirSayisi: rows.length,
      toplamMatrah: +rows.reduce((a, r) => a + (r.matrahTRY || 0), 0).toFixed(2),
      rows,
    };
  }
}
for (const y of YEARS) {
  const a = ctx.veriDenetle(y);
  golden.denetim[y] = {
    yilNeg: a.yilNeg.length, yilNoCost: a.yilNoCost.length, yilPartial: a.yilPartial.length,
    noKur: a.noKur.length, noYufe: a.noYufe.length, noPrice: a.noPrice.length,
  };
}

const out = path.join(ROOT, 'test/golden/baseline.json');
fs.writeFileSync(out, JSON.stringify(golden, null, 1) + '\n');
console.log('yazildi:', out);
console.log('  islem', golden.islemSayisi, '| pozisyon', golden.holdings.length,
            '| kur', golden.kurGunSayisi, 'gun | yufe', golden.yufeAySayisi, 'ay');
for (const k of Object.keys(golden.vergi)) {
  const v = golden.vergi[k];
  if (v.satirSayisi) console.log(`  ${k.padEnd(14)} ${String(v.satirSayisi).padStart(3)} satir  ${String(v.toplamMatrah).padStart(12)} TL`);
}
