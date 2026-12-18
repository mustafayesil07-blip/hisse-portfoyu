// Uygulamanin hesaplama katmanini DOM olmadan calistiran test kosumu.
// Faz 1'den sonra ayrilmis kaynak dosyalarini index.html'deki sirayla yukler.
import fs from 'node:fs';
import vm from 'node:vm';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function makeEl() {
  return {
    style: {}, dataset: {}, textContent: '', value: '', hidden: false,
    attributes: {},
    setAttribute(k, v) { this.attributes[k] = String(v); },
    getAttribute(k) { return k in this.attributes ? this.attributes[k] : null; },
    removeAttribute(k) { delete this.attributes[k]; },
    classList: { add() {}, remove() {}, contains: () => false },
    appendChild() {}, removeChild() {}, addEventListener() {},
    querySelector: () => null, querySelectorAll: () => [], closest: () => null,
    set innerHTML(v) { this._h = v; }, get innerHTML() { return this._h || ''; },
  };
}

/** index.html'in yukledigi sirayla, ayni siralamayla. boot.js atlanir (yalniz SW kaydi). */
export const SOURCES = [
  'data/market-data.js',
  'data/seed.js',
  'data/cashflow.js',
  'src/store.js',
  'src/calc.js',
  'src/ui.js',
];

/** Uygulamayi bos localStorage ile yukler, calisma baglamini dondurur. */
export function loadApp({ storage = {}, sources = SOURCES } = {}) {
  const code = sources
    .map(f => `// ===== ${f} =====\n` + fs.readFileSync(path.join(ROOT, f), 'utf8'))
    .join('\n');

  const nodes = Object.create(null);
  const ctx = {
    console, Date, Math, JSON, Intl,
    setInterval() {}, setTimeout() {}, clearInterval() {}, requestAnimationFrame() {},
    localStorage: {
      getItem: k => (k in storage ? storage[k] : null),
      setItem: (k, v) => { storage[k] = String(v); },
      removeItem: k => { delete storage[k]; },
      clear() { for (const k of Object.keys(storage)) delete storage[k]; },
    },
    location: { pathname: '/', href: '/', replace() {}, reload() {} },
    navigator: {},
    document: {
      getElementById: id => (nodes[id] ||= makeEl()),
      querySelector: () => makeEl(), querySelectorAll: () => [],
      addEventListener() {}, createElement: () => makeEl(),
      body: makeEl(), documentElement: makeEl(),
    },
    alert() {}, confirm: () => true, prompt: () => null,
    fetch: () => Promise.reject(new Error('ag kapali')),
  };
  ctx.window = ctx; ctx.globalThis = ctx;
  try { vm.runInNewContext(code, ctx); }
  catch (e) { if (!/Chart is not defined/.test(e.message)) throw e; }
  return { ctx, nodes, storage };
}

/** Fiyattan bagimsiz pozisyon anlik goruntusu. */
export function holdingsSnapshot(ctx) {
  return plain(ctx.computeHoldings())
    .map(h => ({
      ticker: h.ticker, sector: h.sector,
      qty: +h.qty.toFixed(6),
      avgCost: +h.avgCost.toFixed(8),
      costBasis: +(h.qty * h.avgCost).toFixed(2),
    }))
    .sort((a, b) => a.ticker.localeCompare(b.ticker));
}

/** Bir kisi ve yil icin vergi satirlari. */
export function taxSnapshot(ctx, nodes, owner, yil) {
  ctx.curVergiOwner = owner;
  (nodes.vergiYil ||= makeEl()).value = yil;
  ctx.renderVergi();
  return plain(ctx.window._vergiRows || [])
    .map(r => ({
      ticker: r.sell.ticker, sellDate: r.sell.date,
      qty: +r.sell.qty.toFixed(6),
      buyDates: r.buyDates,
      buyUSD: round(r.buyUSD), sellUSD: round(r.sellUSD),
      buyKomisyon: round(r.buyKomisyon), sellKomisyon: round(r.sell.komisyon),
      buyRate: round(r.buyRate, 4), sellRate: round(r.kur, 4),
      matrahTRY: r.matrahTRY === null ? null : round(r.matrahTRY),
      yufeApplied: !!r.yufeApplied,
      yufeAvgRatio: r.yufeAvgRatio == null ? null : round(r.yufeAvgRatio, 6),
      lotSecimi: !!r.lotSecimi, atamaLot: !!r.atamaLot, atamaSatis: !!r.atamaSatis,
      missingBuyKur: !!r.missingBuyKur,
    }))
    .sort((a, b) => (a.sellDate + a.ticker).localeCompare(b.sellDate + b.ticker));
}

const round = (v, d = 2) => (v == null ? null : +Number(v).toFixed(d));

/** vm baglamindan gelen nesneler farkli realm'de uretilir; ana realm'e kopyalar. */
export const plain = x => JSON.parse(JSON.stringify(x));

export { makeEl, ROOT };
