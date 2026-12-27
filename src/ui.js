// Bu dosya index.html'den Faz 1'de ayrildi. Icerik birebir tasindi.
// Gorunum tercihleri icin localStorage anahtarlari. Kullanildiklari yerden
// once tanimli olsunlar diye burada: sifirlama listesi dosyanin ortasinda.
var LS_DAG_GORUNUM = 'portfolio_dag_gorunum_v1';
var LS_ANALIZ_ACIK = 'portfolio_analiz_acik_v1';
// Sunum katmani: ekranlar, render fonksiyonlari, olay baglantilari.
// ─── NAVIGATION ──────────────────────
var curScreen='portfolio';
function go(name){
  document.querySelectorAll('.screen').forEach(function(s){s.classList.remove('on');});
  document.querySelectorAll('.ntab').forEach(function(n){n.classList.remove('on');});
  document.getElementById('screen-'+name).classList.add('on');
  document.getElementById('nav-'+name).classList.add('on');
  curScreen=name;
  if(name==='tx')      renderTx('all');
  if(name==='vergi')   renderVergi();
}

// ─── FAB ─────────────────────────────
// Yuzen + dugmesi kaldirildi: Pozisyonlar basligindaki '+ Ekle' ayni isi
// yapiyordu ve yuzen dugme ust kosedeki kisi rozetinin uzerine biniyordu.

// ─── PORTFOLIO SCREEN ─────────────────

// ─── FIYAT CEKME ──────────────────────────────────────────────────
// Akis: uygulama -> /api/quote (Vercel sunucusuz fonksiyonu) -> Yahoo Finance.
// Yahoo'ya tarayicidan dogrudan istek atilamaz (CORS), bu yuzden araya
// kendi fonksiyonumuz giriyor.
//
// PROXY_BASE Vercel adresine sabitlenmistir: GitHub Pages'te statik dosya
// servisi var ama sunucusuz fonksiyon yok, dolayisiyla fiyat cekme oradan
// da Vercel'e gider. Ayni origin'de calisirken '' birakmak yeterli olurdu.
// ─────────────────────────────────────────────────────────────────

var _fetchInProgress = false;
var _lastPriceUpdate = null;
var PROXY_BASE = 'https://hisse-portfoyu.vercel.app';

function setBtnState(btn, html, color, disabled) {
  if (!btn) return;
  btn.innerHTML = html;
  btn.style.color = color || '#059669';
  btn.disabled    = !!disabled;
  btn.style.opacity = disabled ? '0.65' : '1';
}

// Fiyat cekme durumu artik ust barda degil, ayarlar sayfasinda gorunur.
// Sayfa acik degilse sessizce gecilir; durum yine de localStorage'a yazilir.
function fiyatDurum(metin, renk, mesgul){
  var b = document.getElementById('fiyatBtn');
  if (b){
    b.textContent = metin;
    b.disabled = !!mesgul;
    b.style.opacity = mesgul ? '.6' : '1';
    if (renk) b.style.background = renk;
  }
  var d = document.getElementById('fiyatNot');
  if (d && !mesgul) d.textContent = fiyatZamanMetni();
  var h = document.getElementById('heroSub');
  if (h && h.classList.contains('pf-note-tik') && mesgul) h.textContent = 'Fiyatlar güncelleniyor…';
}
// 'Son guncelleme' satirinin metni
function fiyatZamanMetni(){
  if (!priceUpdatedAt) return 'Fiyatlar henüz güncellenmedi';
  var d = new Date(priceUpdatedAt);
  if (isNaN(d.getTime())) return 'Son güncelleme bilinmiyor';
  var bugun = new Date();
  var ayniGun = d.toDateString() === bugun.toDateString();
  var saat = d.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'});
  if (ayniGun) return 'Bugün ' + saat + ' itibarıyla güncel';
  return d.toLocaleDateString('tr-TR',{day:'numeric',month:'long'}) + ' ' + saat + ' itibarıyla güncel';
}

// Fetch a single quote from the proxy
function fetchQuote(symbol) {
  var url = PROXY_BASE + '/api/quote?symbol=' + encodeURIComponent(symbol);
  return fetch(url, { method: 'GET' })
    .then(function(r) {
      if (!r.ok) return r.json().then(function(e){ throw new Error(e.error || r.status); });
      return r.json();
    });
}

function fetchAllQuotes(tickers) {
  if (tickers.length === 0) return Promise.resolve({});
  var url = PROXY_BASE + '/api/quote?symbol=' + tickers.map(encodeURIComponent).join(',');
  return fetch(url)
    .then(function(r) {
      if (!r.ok) throw new Error('bulk ' + r.status);
      return r.json();
    })
    .then(function(data) {
      var map = {};
      // Vercel proxy farklı formatlar döndürebilir:
      // 1. { quotes: [...] }
      // 2. { symbol, price, ... } (tek hisse)
      // 3. { AAPL: { price, ... }, TSLA: { price, ... } } (obje map)
      // 4. [{ symbol, price }, ...] (array)
      var list = [];
      if (Array.isArray(data)) {
        list = data;
      } else if (data.quotes && Array.isArray(data.quotes)) {
        list = data.quotes;
      } else if (data.symbol && data.price) {
        list = [data];
      } else {
        // Obje map formatı: { AAPL: { price: 150 }, ... }
        Object.keys(data).forEach(function(key) {
          var v = data[key];
          if (v && typeof v === 'object' && v.price > 0) {
            map[key.toUpperCase()] = v;
          } else if (typeof v === 'number' && v > 0) {
            map[key.toUpperCase()] = { symbol: key, price: v };
          }
        });
      }
      list.forEach(function(q) {
        var sym = q.symbol || q.ticker;
        var p = q.price || q.regularMarketPrice || q.ask || 0;
        if (sym && p > 0) {
          map[sym.toUpperCase()] = q.price ? q : Object.assign({}, q, { price: p });
        }
      });
      if (Object.keys(map).length === 0) throw new Error('bulk returned no prices');
      return map;
    })
    .catch(function(bulkErr) {
      console.warn('[portfolio] Bulk failed (' + bulkErr.message + '), going sequential');
      var map = {};
      var chain = Promise.resolve();
      tickers.forEach(function(ticker) {
        chain = chain.then(function() {
          return fetchQuote(ticker)
            .then(function(q) {
              if (q && q.price > 0) map[ticker.toUpperCase()] = q;
            })
            .catch(function(e) {
              console.warn('[portfolio] Quote failed for', ticker, ':', e.message);
            });
        });
      });
      return chain.then(function() { return map; });
    });
}

function fetchAllPrices() {
  if (_fetchInProgress) return;
  var holdings = computeHoldings();
  if (!holdings.length) return;
  var tickers = holdings.map(function(h) { return h.ticker; });
  fiyatDurum('Güncelleniyor…', null, true);
  _fetchInProgress = true;

  fetchAllQuotes(tickers)
    .then(function(map) {
      var updated = 0;
      Object.keys(map).forEach(function(t) {
        var q = map[t];
        if (!q) return;
        // q is a full quote object: { symbol, price, previousClose, change, changePct, ... }
        var p = typeof q === 'object' ? q.price : parseFloat(q);
        if (p && p > 0) {
          prices[t] = Math.round(p * 100) / 100;
          if (typeof q === 'object') {
            dayChange[t] = {
              change:             q.change,
              changePct:          q.changePct,
              previousClose:      q.previousClose,
              preMarketPrice:     q.preMarketPrice     || null,
              preMarketChange:    q.preMarketChange     || null,
              preMarketChangePct: q.preMarketChangePct  || null,
              postMarketPrice:    q.postMarketPrice     || null,
              postMarketChange:   q.postMarketChange    || null,
              postMarketChangePct:q.postMarketChangePct || null,
              marketState:        q.marketState         || 'CLOSED',
              seansGunu:          q.updatedAt ? nyZamani(new Date(q.updatedAt)).gun : null,
              cekimGunu:          nyZamani(new Date()).gun,
            };
            // Sirket adini sakla: cevrimdisiyken de satirda gorunsun
            if (q.name) tickerNames[t] = q.name;
          }
          updated++;
        }
      });

      _fetchInProgress = false;
      savePrices();
      saveDayChange();
      saveNames();
      _lastPriceUpdate = new Date();
      if (updated > 0) savePriceUpdatedAt(_lastPriceUpdate.toISOString());
      renderPortfolio();
      perfGecmisiTazele();
      var total = tickers.length;
      if (updated === 0) {
        fiyatDurum('Fiyat alınamadı', 'var(--rose)', false);
      } else if (updated < total) {
        fiyatDurum(updated + '/' + total + ' güncellendi', 'var(--amber)', false);
      } else {
        fiyatDurum(total + ' fiyat güncellendi', 'var(--emerald)', false);
      }
      setTimeout(function() { fiyatDurum('Fiyatları güncelle', 'var(--accent-blue)', false); }, 4000);
    })
    .catch(function(err) {
      _fetchInProgress = false;
      console.error('[portfolio] fetchAllPrices error:', err);
      fiyatDurum('Bağlantı hatası', 'var(--rose)', false);
      setTimeout(function() { fiyatDurum('Fiyatları güncelle', 'var(--accent-blue)', false); }, 4000);
    });
}


function openHolding(ticker){
  var holdings = computeHoldings();
  var h = holdings.find(function(x){ return x.ticker === ticker; });
  if(!h) return;
  var sectors = SEKTOR_LISTESI.slice();
  if(h.sector && sectors.indexOf(h.sector)===-1) sectors.push(h.sector);
  var c = tickerColor(ticker);

  var m = document.createElement('div');
  m.className = 'overlay';
  m.innerHTML =
    '<div class="sheet">' +
      '<div class="sheet-handle"></div>' +
      '<div style="display:flex;align-items:center;gap:12px;margin-bottom:20px">' +
        '<div style="width:46px;height:46px;border-radius:13px;background:' + c + '22;color:' + c + ';display:flex;align-items:center;justify-content:center;font-size:13px;font-weight:800">' + ticker + '</div>' +
        '<div>' +
          '<div style="font-size:18px;font-weight:800;color:var(--ink)">' + ticker + '</div>' +
          '<div style="font-size:12px;color:var(--ink2);margin-top:2px">' + fmtQty(h.qty) + ' adet · Ort. maliyet: $' + h.avgCost.toFixed(2) + '</div>' +
        '</div>' +
        '<div style="margin-left:auto;text-align:right">' +
          '<div style="font-size:18px;font-weight:800;color:' + (h.unrealizedPnl>=0?'var(--emerald)':'var(--rose)') + '">' + (h.unrealizedPnl>=0?'+':'') + fmt$(h.unrealizedPnl) + '</div>' +
          '<div style="font-size:11px;color:var(--ink3)">' + (h.unrealizedPct>=0?'+':'') + h.unrealizedPct.toFixed(2) + '%</div>' +
        '</div>' +
      '</div>' +

      '<div class="tab-row" id="hTabRow">' +
        '<div class="tab-btn on buy" id="htab-info" data-htab="info">Özet</div>' +
        '<div class="tab-btn buy" id="htab-lots" data-htab="lots">Geçmiş</div>' +
        '<div class="tab-btn buy" id="htab-buy" data-htab="buy">Alım</div>' +
        '<div class="tab-btn sell" id="htab-sell" data-htab="sell">Satım</div>' +
        '<div class="tab-btn buy" id="htab-edit" data-htab="edit">Düzenle</div>' +
        '<div class="tab-btn buy" id="htab-note" data-htab="note">📝 Not</div>' +
      '</div>' +

      // INFO TAB
      '<div id="htab-info-content">' +
        '<div style="display:grid;grid-template-columns:1fr 1fr 1fr;gap:8px;margin-bottom:16px">' +
          '<div style="background:var(--fill);border-radius:10px;padding:12px;text-align:center">' +
            '<div style="font-size:10px;color:var(--ink3);text-transform:uppercase;letter-spacing:.5px;font-weight:700;margin-bottom:6px">Piyasa Değeri</div>' +
            '<div style="font-size:15px;font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums">' + fmt$(h.marketValue) + '</div>' +
          '</div>' +
          '<div style="background:var(--fill);border-radius:10px;padding:12px;text-align:center">' +
            '<div style="font-size:10px;color:var(--ink3);text-transform:uppercase;letter-spacing:.5px;font-weight:700;margin-bottom:6px">Maliyet Bazı</div>' +
            '<div style="font-size:15px;font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums">' + fmt$(h.costBasis) + '</div>' +
          '</div>' +
          '<div style="background:var(--fill);border-radius:10px;padding:12px;text-align:center">' +
            '<div style="font-size:10px;color:var(--ink3);text-transform:uppercase;letter-spacing:.5px;font-weight:700;margin-bottom:6px">Adet</div>' +
            '<div style="font-size:15px;font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums">' + fmtQty(h.qty) + '</div>' +
          '</div>' +
        '</div>' +
        '<div style="background:var(--fill);border-radius:12px;padding:14px;margin-bottom:12px">' +
          '<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="font-size:12px;color:var(--ink2)">Ort. Maliyet</span><span style="font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums">$' + h.avgCost.toFixed(2) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="font-size:12px;color:var(--ink2)">Güncel Fiyat</span><span style="font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums">$' + h.currentPrice.toFixed(2) + '</span></div>' +
          '<div style="display:flex;justify-content:space-between;margin-bottom:8px"><span style="font-size:12px;color:var(--ink2)">Fark</span><span style="font-weight:700;color:' + (h.unrealizedPnl>=0?'var(--emerald)':'var(--rose)') + '">' + (h.unrealizedPnl>=0?'+':'') + fmt$(h.unrealizedPnl) + ' (' + h.unrealizedPct.toFixed(2) + '%)</span></div>' +
          '<div style="display:flex;justify-content:space-between"><span style="font-size:12px;color:var(--ink2)">Sektör</span><span style="font-weight:600">' + h.sector + '</span></div>' +
        '</div>' +
      '</div>' +

      // LOTS / HISTORY TAB
      (function(){
        var buys  = txData.filter(function(tx){ return tx.ticker===ticker && tx.side==='buy'; }).sort(function(a,b){ return (a.date||'').localeCompare(b.date||''); });
        var sells = txData.filter(function(tx){ return tx.ticker===ticker && tx.side==='sell'; }).sort(function(a,b){ return (a.date||'').localeCompare(b.date||''); });
        function rowHtml(tx, accent){
          var total = tx.qty * tx.price + (tx.komisyon||0);
          return '<div style="display:flex;align-items:center;gap:10px;padding:10px 12px;border-radius:10px;background:var(--fill);margin-bottom:6px">' +
            '<div style="width:36px;height:36px;border-radius:9px;background:'+accent+';opacity:.9;display:flex;align-items:center;justify-content:center;font-size:11px;font-weight:800;color:#fff;flex-shrink:0">' + (tx.side==='buy' ? 'AL' : 'SAT') + '</div>' +
            '<div style="flex:1;min-width:0">' +
              '<div style="font-size:13px;font-weight:700;color:var(--ink)">' + fmtQty(tx.qty) + ' adet @ $' + tx.price.toFixed(2) + '</div>' +
              '<div style="font-size:11px;color:var(--ink3);margin-top:2px">' + (tx.date||'—') + (tx.komisyon ? ' · Kom: $' + tx.komisyon.toFixed(2) : '') + '</div>' +
            '</div>' +
            '<div style="text-align:right;flex-shrink:0">' +
              '<div style="font-size:13px;font-weight:700;font-family:var(--font-num);font-variant-numeric:tabular-nums;color:var(--ink)">$' + total.toFixed(2) + '</div>' +
              '<div style="font-size:10px;color:var(--ink3);margin-top:2px">toplam</div>' +
            '</div>' +
          '</div>';
        }
        var html = '<div id="htab-lots-content" style="display:none">';
        if(buys.length){
          html += '<div style="font-size:11px;font-weight:700;color:var(--ink3);text-transform:uppercase;letter-spacing:.6px;margin-bottom:8px">Alımlar (' + buys.length + ')</div>';
          html += buys.map(function(tx){ return rowHtml(tx, 'var(--emerald)'); }).join('');
        }
        if(sells.length){
          html += '<div style="font-size:11px;font-weight:700;color:var(--ink3);text-transform:uppercase;letter-spacing:.6px;margin:12px 0 8px">Satımlar (' + sells.length + ')</div>';
          html += sells.map(function(tx){ return rowHtml(tx, 'var(--rose)'); }).join('');
        }
        if(!buys.length && !sells.length){
          html += '<div style="text-align:center;padding:32px 0;color:var(--ink3);font-size:13px">Henüz işlem yok</div>';
        }
        html += '</div>';
        return html;
      })() +

      // BUY TAB
      '<div id="htab-buy-content" style="display:none">' +
        '<div class="owner-toggle"><button class="ot-btn eda on" id="hb-ot-eda" onclick="setHTxOwner(\'buy\',\'eda\')">Eda</button><button class="ot-btn mus" id="hb-ot-mus" onclick="setHTxOwner(\'buy\',\'mustafa\')">Mustafa</button><button class="ot-btn ays" id="hb-ot-ays" onclick="setHTxOwner(\'buy\',\'ayse\')">Ayşe</button></div>' +
        '<input type="hidden" id="hb_owner" value="eda">' +
        '<div class="frow"><div><label class="fi-lbl">Adet</label><input id="hb_qty" type="number" class="fi" placeholder="10"></div><div><label class="fi-lbl">Fiyat ($)</label><input id="hb_price" type="number" class="fi" placeholder="' + h.currentPrice.toFixed(2) + '" step="0.01"></div></div>' +
        '<div class="frow"><div><label class="fi-lbl">Komisyon ($)</label><input id="hb_kom" type="number" class="fi" placeholder="0.00" step="0.01"></div><div><label class="fi-lbl">Tarih</label><input id="hb_date" type="date" class="fi"></div></div>' +
        '<button class="btn-buy" data-action="htrade-buy">Alim Kaydet</button>' +
      '</div>' +

      // SELL TAB
      '<div id="htab-sell-content" style="display:none">' +
        '<div class="owner-toggle"><button class="ot-btn eda on" id="hs-ot-eda" onclick="setHTxOwner(\'sell\',\'eda\')">Eda</button><button class="ot-btn mus" id="hs-ot-mus" onclick="setHTxOwner(\'sell\',\'mustafa\')">Mustafa</button><button class="ot-btn ays" id="hs-ot-ays" onclick="setHTxOwner(\'sell\',\'ayse\')">Ayşe</button></div>' +
        '<input type="hidden" id="hs_owner" value="eda">' +
        '<div style="background:var(--rose-bg);border:1px solid rgba(225,29,72,.2);border-radius:10px;padding:10px 12px;margin-bottom:12px;font-size:12px;color:var(--rose)">Mevcut pozisyon: <strong>' + fmtQty(h.qty) + ' adet</strong></div>' +
        '<div class="frow"><div><label class="fi-lbl">Adet</label><input id="hs_qty" type="number" class="fi" placeholder="' + fmtQty(h.qty) + '" max="' + (Math.round(h.qty*1e6)/1e6) + '"></div><div><label class="fi-lbl">Fiyat ($)</label><input id="hs_price" type="number" class="fi" placeholder="' + h.currentPrice.toFixed(2) + '" step="0.01"></div></div>' +
        '<div class="frow"><div><label class="fi-lbl">Komisyon ($)</label><input id="hs_kom" type="number" class="fi" placeholder="0.00" step="0.01"></div><div><label class="fi-lbl">Tarih</label><input id="hs_date" type="date" class="fi"></div></div>' +
        '<button class="btn-sell" data-action="htrade-sell">Satim Kaydet</button>' +
      '</div>' +

      // EDIT TAB
      '<div id="htab-edit-content" style="display:none">' +
        '<div class="ffull"><label class="fi-lbl">Güncel Fiyat ($)</label><input id="he_price" type="number" class="fi" value="' + h.currentPrice + '" step="0.01"></div>' +
        '<div class="ffull"><label class="fi-lbl">Sektör</label><select id="he_sector" class="fi">' +
          sectors.map(function(s){ return '<option' + (s===h.sector?' selected':'') + '>' + s + '</option>'; }).join('') +
        '</select></div>' +
        '<button class="btn-buy" data-action="hedit">Guncelle</button>' +
        '<button class="btn-rose" data-action="hdelete" style="width:100%;margin-top:8px;background:var(--rose-bg);border:1px solid rgba(225,29,72,.2);border-radius:13px;padding:12px;color:var(--rose);font-size:14px;font-weight:700;cursor:pointer">Pozisyonu Sil</button>' +
      '</div>' +

      // NOTE TAB
      '<div id="htab-note-content" style="display:none">' +
        '<div style="margin-bottom:10px;font-size:12px;color:var(--ink2)">Bu hisse için kişisel notunuzu yazın:</div>' +
        '<textarea id="hn_note" style="width:100%;min-height:120px;background:var(--fill2);border:1px solid var(--rim2);border-radius:11px;padding:12px;color:var(--ink);font-family:inherit;font-size:13px;outline:none;resize:vertical;transition:border-color .15s" placeholder="Örn: Covered call için hedef fiyat $25, Flight 8 katalizörünü bekliyorum...">' + escHtml(tickerNotes[ticker]||'') + '</textarea>' +
        '<button class="btn-buy" data-action="hnote-save" style="margin-top:8px">💾 Notu Kaydet</button>' +
        (tickerNotes[ticker] ? '<button class="btn-ghost" data-action="hnote-delete">Notu Sil</button>' : '') +
      '</div>' +

      '<button class="btn-ghost" data-action="hclose">Kapat</button>' +
    '</div>';

  document.body.appendChild(m);
  var today = yerelBugun();
  if(m.querySelector('#hb_date')) m.querySelector('#hb_date').value = today;
  if(m.querySelector('#hs_date')) m.querySelector('#hs_date').value = today;
  m.addEventListener('click', function(e){
    if(e.target===m){ m.remove(); return; }
    var tab = e.target.closest('[data-htab]');
    if(tab){ switchHTab(tab.dataset.htab); return; }
    var act = e.target.closest('[data-action]');
    if(act){
      var a = act.dataset.action;
      if(a==='htrade-buy')  doHoldingTrade(ticker, 'buy');
      if(a==='htrade-sell') doHoldingTrade(ticker, 'sell');
      if(a==='hedit')       doHoldingEdit(ticker);
      if(a==='hdelete')     deleteHolding(ticker);
      if(a==='hclose')      m.remove();
      if(a==='hnote-save'){
        var noteEl = document.getElementById('hn_note');
        var noteVal = noteEl ? noteEl.value.trim() : '';
        if(noteVal){ tickerNotes[ticker]=noteVal; } else { delete tickerNotes[ticker]; }
        saveNotes(); m.remove(); renderPortfolio();
      }
      if(a==='hnote-delete'){ delete tickerNotes[ticker]; saveNotes(); m.remove(); renderPortfolio(); }
    }
  });
}

function switchHTab(tab){
  ['info','lots','buy','sell','edit','note'].forEach(function(t){
    var btn = document.getElementById('htab-' + t);
    var con = document.getElementById('htab-' + t + '-content');
    if(btn) btn.className = 'tab-btn' + (t==='sell'?' sell':' buy');
    if(con) con.style.display = 'none';
  });
  var activeBtn = document.getElementById('htab-' + tab);
  var activeCon = document.getElementById('htab-' + tab + '-content');
  if(activeBtn) activeBtn.className = 'tab-btn on ' + (tab==='sell'?'sell':'buy');
  if(activeCon) activeCon.style.display = 'block';
}

function setHTxOwner(side, owner){
  var prefix = side==='buy' ? 'hb' : 'hs';
  var ownerEl = document.getElementById(prefix+'_owner');
  if(ownerEl) ownerEl.value = owner;
  var map={eda:'eda',mus:'mustafa',ays:'ayse'};
  ['eda','mus','ays'].forEach(function(cls){
    var btn=document.getElementById(prefix+'-ot-'+cls);
    if(btn) btn.classList.toggle('on', owner===map[cls]);
  });
}

function doHoldingTrade(ticker, side){
  var qtyEl  = document.getElementById('h' + side[0] + '_qty');
  var priceEl= document.getElementById('h' + side[0] + '_price');
  var komEl  = document.getElementById('h' + side[0] + '_kom');
  var dateEl = document.getElementById('h' + side[0] + '_date');
  var qty    = parseFloat(qtyEl ? qtyEl.value : 0);
  var price  = parseFloat(priceEl ? priceEl.value : 0);
  if(!qty || !price){ alert('Adet ve fiyat gerekli'); return; }
  var tx = {
    id: Date.now(), ticker: ticker,
    sector: computeHoldings().find(function(h){ return h.ticker===ticker; })?.sector || 'Diger',
    side: side, qty: qty, price: price,
    komisyon: parseFloat(komEl ? komEl.value : 0) || 0,
    date: dateEl ? dateEl.value : yerelBugun(),
    owner: (document.getElementById('h'+side[0]+'_owner')||{value:'eda'}).value,
    note: ''
  };
  txData.push(tx); saveTx();
  document.querySelector('.overlay').remove();
  renderPortfolio();
  if(curScreen==='tx') renderTx();
}

function doHoldingEdit(ticker){
  var priceEl  = document.getElementById('he_price');
  var sectorEl = document.getElementById('he_sector');
  var newPrice  = parseFloat(priceEl ? priceEl.value : 0);
  var newSector = sectorEl ? sectorEl.value : '';
  if(newPrice > 0){ prices[ticker] = newPrice; savePrices(); }
  if(newSector){
    txData.forEach(function(tx){ if(tx.ticker===ticker) tx.sector = newSector; });
    saveTx();
  }
  document.querySelector('.overlay').remove();
  renderPortfolio();
}

function deleteHolding(ticker){
  var m2 = document.createElement('div');
  m2.className = 'overlay';
  var sh = document.createElement('div');
  sh.className = 'sheet';
  sh.style.textAlign = 'center';
  sh.innerHTML = '<div class="sheet-handle"></div><div style="font-size:28px;margin-bottom:10px">🗑</div>' +
    '<div class="sheet-title" style="text-align:center">' + ticker + ' silinsin mi?</div>' +
    '<div style="font-size:13px;color:var(--ink2);margin-bottom:20px">Tüm ' + ticker + ' işlemleri silinecek.</div>';
  var btnOk = document.createElement('button');
  btnOk.className = 'btn-sell';
  btnOk.textContent = 'Evet, Sil';
  var btnCancel = document.createElement('button');
  btnCancel.className = 'btn-ghost';
  btnCancel.textContent = 'Vazgec';
  sh.appendChild(btnOk); sh.appendChild(btnCancel);
  m2.appendChild(sh); document.body.appendChild(m2);
  btnCancel.onclick = function(){ m2.remove(); document.querySelector('.overlay').remove(); };
  m2.onclick = function(e){ if(e.target===m2){ m2.remove(); } };
  btnOk.onclick = function(){
    txData = txData.filter(function(tx){ return tx.ticker !== ticker; });
    delete prices[ticker];
    saveTx(); savePrices();
    m2.remove();
    document.querySelectorAll('.overlay').forEach(function(o){ o.remove(); });
    renderPortfolio();
  };
}

// ─── PORTFOY PANOSU YARDIMCILARI ───────────────────────
// "+$1,234  +1.23%" biciminde, renkli tutar + soluk yuzde. usd null ise '—'.
function pdTutar(v){
  return (v>=0?'+':'-')+'$'+Math.round(Math.abs(v)).toLocaleString('en-US');
}
function pdYuzde(v){ return (v>=0?'+':'-')+Math.abs(v).toFixed(2)+'%'; }
function pdDegerYaz(id, usd, pct){
  var el=document.getElementById(id);
  if(!el) return;
  el.title='';
  if(usd===null || usd===undefined || pct===null || pct===undefined){
    el.innerHTML='<span class="pd-yok">—</span>'; return;
  }
  var sinif = usd>=0 ? 'pd-pos' : 'pd-neg';
  el.innerHTML='<span class="'+sinif+'">'+pdTutar(usd)+'</span>'+
               '<span class="pd-pct '+sinif+'">'+pdYuzde(pct)+'</span>';
}

function renderPortfolio(){
  // computeHoldings() kisileri birlestirir; kisi filtresi secilmisse
  // yalnizca o kisinin islemleri uzerinden yeniden hesaplanir.
  var holdings=computeHoldings(curOwnerFilter);
  var totalMV=holdings.reduce(function(s,h){return s+h.marketValue;},0);
  var totalCost=holdings.reduce(function(s,h){return s+h.costBasis;},0);
  var totalPnl=totalMV-totalCost;
  var totalPct=totalCost>0?totalPnl/totalCost*100:0;

  var chip=document.getElementById('pfScopeChip');
  if(chip) chip.textContent = curOwnerFilter==='eda' ? 'Eda'
                            : curOwnerFilter==='mustafa' ? 'Mustafa' : 'Birleşik';

  _perfOnbellek = {};   // her yeniden cizimde performans hesaplari tazelenir
  var hv=document.getElementById('heroVal'); if(hv) hv.textContent=fmt$(totalMV);

  // Maliyet → K/Z → deger iliskisi: ince bir cubuk. Dolu kisim maliyetin
  // (degerin) ortak parcasi, renkli uc kisim fark (kazanc yesil, zarar kirmizi).
  var hb=document.getElementById('heroBar');
  if(hb){
    var tepe=Math.max(totalCost,totalMV);
    var ort=Math.min(totalCost,totalMV);
    var bc=hb.querySelector('.pd-bar-c'), bk=hb.querySelector('.pd-bar-k');
    if(tepe>0 && bc && bk){
      bc.style.width=(ort/tepe*100).toFixed(2)+'%';
      bk.style.width=(Math.abs(totalPnl)/tepe*100).toFixed(2)+'%';
      bk.className='pd-bar-k '+(totalPnl>=0?'pd-pos-bg':'pd-neg-bg');
      hb.style.display='';
    } else hb.style.display='none';
  }

  // Gerceklesmemis K/Z: acik pozisyonlarin maliyete gore farki.
  // (Kapanmis pozisyonlarin sonucu burada YOKTUR — Analiz > Gerceklesen K/Z.)
  pdDegerYaz('heroPnl', holdings.length ? totalPnl : null, totalPct);

  // Gunluk degisim. Piyasa kapaliyken son seansi gosterir; "Bugün" demez.
  var gd = gunlukDegisim(curOwnerFilter);
  pdDegerYaz('heroDay', gd.usd, gd.yuzde);
  var gl = document.getElementById('heroDayLbl');
  if(gl) gl.textContent = (gd.seans && gd.seans !== nyZamani(new Date()).gun)
    ? 'Son seans ('+gunKisa(gd.seans)+')' : 'Bugün';

  // Seans disi islem varsa kisa bir not
  var hs=document.getElementById('heroSub');
  if(hs){
    var anyPre  = holdings.some(function(h){ var dc=dayChange[h.ticker]; return dc && dc.preMarketPrice  > 0 && (dc.marketState==='PRE'  || dc.marketState==='PREPRE'); });
    var anyPost = holdings.some(function(h){ var dc=dayChange[h.ticker]; return dc && dc.postMarketPrice > 0 && (dc.marketState==='POST' || dc.marketState==='POSTPOST'); });
    var seansNotu = anyPre ? 'Açılış öncesi seans sürüyor'
                  : anyPost ? 'Kapanış sonrası seans sürüyor' : '';
    if (seansNotu){
      hs.textContent = seansNotu;
      hs.onclick = null;
      hs.classList.remove('pf-note-tik');
    } else {
      // Fiyat guncelleme ust bardan ayarlara tasindi; tazelik burada
      // gorunur kalsin ve tek dokunusla yenilenebilsin.
      hs.innerHTML = escHtml(fiyatZamanMetni()) + ' · <span class="pf-note-link">güncelle</span>';
      hs.onclick = function(){ fetchAllPrices(); };
      hs.classList.add('pf-note-tik');
    }
  }

  var hm=document.getElementById('heroMaliyet'); if(hm) hm.textContent=fmt$(totalCost);
  var hc=document.getElementById('heroCount');   if(hc) hc.textContent=holdings.length ? holdings.length : '';

  // Yil basindan beri — zincirlenmis TWR; grafikteki YTD ile ayni hesap.
  var ytd = perfHesapla('YTD');
  if(ytd && ytd.twr!==null) pdDegerYaz('heroYTD', ytd.kazanc, ytd.twr);
  else {
    pdDegerYaz('heroYTD', null, null);
    var hy=document.getElementById('heroYTD'); if(hy) hy.title='Geçmiş fiyat serisi yüklenmedi';
  }

  perfCiz();

  // Sort by daily change % descending (best performers first)
  // Holdings with no dayChange data go to end, sorted by unrealizedPct
  holdings.sort(function(a, b){
    var dcA = dayChange[a.ticker];
    var dcB = dayChange[b.ticker];
    var pctA = (dcA && dcA.changePct != null) ? dcA.changePct : null;
    var pctB = (dcB && dcB.changePct != null) ? dcB.changePct : null;
    if(pctA !== null && pctB !== null) return pctB - pctA;
    if(pctA !== null) return -1;
    if(pctB !== null) return 1;
    return b.unrealizedPct - a.unrealizedPct;
  });

  var list=document.getElementById('holdingsList');
  if(!list) return;
  if(!holdings.length){
    list.innerHTML='<div class="empty"><div class="empty-ico">📈</div>Henüz hisse yok.<br><br><small>+ Ekle butonuna bas, ilk hisseni gir.</small></div>';
    return;
  }
  // Satir duzeni mockup'a gore sade: sembol + sirket adi, sagda deger + yuzde.
  // Ayrinti (gunluk degisim, agirlik, not, covered call) dokununca acilan
  // pozisyon sayfasinda; satirda gurultu yapmasin.
  list.innerHTML=holdings.map(function(h){
    var pnlColor=h.unrealizedPnl>=0?'var(--accent-green)':'var(--accent-red)';
    var altSatir = tickerAdi(h.ticker) || (fmtQty(h.qty)+' adet · '+h.sector);

    // Seans disi fiyat varsa kucuk bir rozet; yoksa hic yer kaplamasin.
    var dc = dayChange[h.ticker], rozet='';
    if(dc){
      var ms = dc.marketState || 'CLOSED';
      if(dc.preMarketPrice > 0 && (ms==='PRE'||ms==='PREPRE'))
        rozet = '<span class="hr-badge" style="background:var(--amber-bg);color:var(--amber)">PRE</span>';
      else if(dc.postMarketPrice > 0 && (ms==='POST'||ms==='POSTPOST'))
        rozet = '<span class="hr-badge" style="background:var(--sky-bg);color:var(--sky)">POST</span>';
    }

    return '<div class="hrow" onclick="openHolding(\''+escHtml(h.ticker)+'\')">'+
      '<div class="hr-main">'+
        '<div class="hr-tk">'+escHtml(h.ticker)+rozet+'</div>'+
        '<div class="hr-nm">'+escHtml(altSatir)+'</div>'+
      '</div>'+
      '<div class="hr-right">'+
        '<div class="hr-val num">'+fmt$(h.marketValue)+'</div>'+
        '<div class="hr-pct num" style="color:'+pnlColor+'">'+fmtPct(h.unrealizedPct)+'</div>'+
      '</div>'+
    '</div>';
  }).join('');

  // Dagilim ve analiz artik ayri sekme degil, bu ekranin bolumleri
  renderDagilim();
  analizDurumuUygula();
  renderAnaliz();
}

// Sembolun sirket adi — fiyat guncellemesinde Yahoo'dan gelir, yoksa bos.
function tickerAdi(tk){
  try { return (tickerNames && tickerNames[tk]) ? String(tickerNames[tk]) : ''; }
  catch(e){ return ''; }
}

// ─── DAGILIM SERIDI (portfoy ekraninin alti) ───
// Sektor bazli yatay yigin. Mockup'taki seridin karsiligi.
function renderAlloc(holdings, totalMV){
  var bar=document.getElementById('allocBar'), leg=document.getElementById('allocLegend');
  if(!bar || !leg) return;
  if(!holdings.length || totalMV<=0){ bar.innerHTML=''; leg.innerHTML=''; return; }

  var secMap={};
  holdings.forEach(function(h){ secMap[h.sector]=(secMap[h.sector]||0)+h.marketValue; });
  var sektorler=Object.keys(secMap)
    .map(function(k){ return {ad:k, deger:secMap[k], pay:secMap[k]/totalMV*100}; })
    .sort(function(a,b){ return b.deger-a.deger; });

  // Cok ince dilimler okunmaz; %3'un altindakiler 'Diger'de toplanir.
  var buyuk=sektorler.filter(function(x){ return x.pay>=3; });
  var kucuk=sektorler.filter(function(x){ return x.pay<3; });
  if(kucuk.length){
    var toplam=kucuk.reduce(function(s,x){ return s+x.deger; },0);
    buyuk.push({ad:'Diğer', deger:toplam, pay:toplam/totalMV*100, toplanan:kucuk.length});
  }

  bar.innerHTML=buyuk.map(function(x){
    var sc=sektorStil(x.ad);
    return '<div class="alloc-seg" style="flex:'+x.pay.toFixed(3)+';background:'+sc.color+'" '+
      'title="'+escHtml(x.ad)+' · '+x.pay.toFixed(1)+'%"></div>';
  }).join('');

  leg.innerHTML=buyuk.map(function(x){
    var sc=sektorStil(x.ad);
    return '<span class="al-item"><span class="al-dot" style="background:'+sc.color+'"></span>'+
      escHtml(x.ad)+' <span class="num" style="color:var(--label-3)">%'+x.pay.toFixed(1)+'</span></span>';
  }).join('');
}

// ─── DISTRIBUTION SCREEN ──────────────
// ─── DAGILIM (portfoy ekraninin bir bolumu) ───────────────────────────
// Sektor ve hisse kirilimi ayni bolumde; segment ile gecis yapilir.
var pieChartInst=null;
var curDagGorunum='sektor';
try{ var _dg=localStorage.getItem(LS_DAG_GORUNUM); if(_dg==='hisse'||_dg==='sektor') curDagGorunum=_dg; }catch(e){}

function dagGorunumSec(v){
  curDagGorunum = (v==='hisse') ? 'hisse' : 'sektor';
  try{ localStorage.setItem(LS_DAG_GORUNUM, curDagGorunum); }catch(e){}
  renderDagilim();
}

function dagSatir(ad, renk, pay, tutar, altSatir){
  return '<div class="dag-satir">'+
    '<span class="dag-nokta" style="background:'+renk+'"></span>'+
    '<div class="dag-ad">'+escHtml(ad)+
      (altSatir?'<div class="dag-alt">'+altSatir+'</div>':'')+
    '</div>'+
    '<div class="dag-sag">'+
      '<div class="dag-pay num">%'+pay.toFixed(1)+'</div>'+
      '<div class="dag-tutar num">'+fmt$(tutar)+'</div>'+
    '</div>'+
  '</div>';
}

function renderDagilim(){
  var holdings=computeHoldings(curOwnerFilter);
  var totalMV=holdings.reduce(function(s,h){return s+h.marketValue;},0);

  var seg=document.getElementById('dagSeg');
  if(seg) seg.innerHTML=[{v:'sektor',l:'Sektör'},{v:'hisse',l:'Hisse'}].map(function(o){
    return '<button onclick="dagGorunumSec(\''+o.v+'\')" aria-pressed="'+
      (curDagGorunum===o.v?'true':'false')+'">'+o.l+'</button>';
  }).join('');

  var sektorKutu=document.getElementById('dagSektor');
  var hisseKutu=document.getElementById('dagHisse');
  if(sektorKutu) sektorKutu.hidden = (curDagGorunum!=='sektor');
  if(hisseKutu)  hisseKutu.hidden  = (curDagGorunum!=='hisse');

  // Sektor kirilimi
  var secMap={};
  holdings.forEach(function(h){
    if(!secMap[h.sector]) secMap[h.sector]={ad:h.sector,mv:0,semboller:[]};
    secMap[h.sector].mv+=h.marketValue;
    secMap[h.sector].semboller.push(h.ticker);
  });
  var sektorler=Object.keys(secMap).map(function(k){return secMap[k];})
    .sort(function(a,b){return b.mv-a.mv;});

  var sub=document.getElementById('dagSub');
  if(sub) sub.textContent = (curDagGorunum==='sektor')
    ? sektorler.length+' sektör'
    : holdings.length+' hisse';

  renderAlloc(holdings, totalMV);

  var sl=document.getElementById('sektorListesi');
  if(sl) sl.innerHTML = sektorler.length
    ? sektorler.map(function(x){
        var sc=sektorStil(x.ad);
        var pay=totalMV>0?x.mv/totalMV*100:0;
        return dagSatir(x.ad, sc.color, pay, x.mv, x.semboller.join(' · '));
      }).join('')
    : '<div class="empty" style="padding:20px 0">Pozisyon yok</div>';

  // Hisse kirilimi
  var sirali=holdings.slice().sort(function(a,b){return b.marketValue-a.marketValue;});
  var hl=document.getElementById('hisseListesi');
  if(hl) hl.innerHTML = sirali.length
    ? sirali.map(function(h){
        var pay=totalMV>0?h.marketValue/totalMV*100:0;
        return dagSatir(h.ticker, tickerColor(h.ticker), pay, h.marketValue,
          fmtQty(h.qty)+' adet · '+fmt$(h.currentPrice));
      }).join('')
    : '<div class="empty" style="padding:20px 0">Pozisyon yok</div>';

  // Halka yalnizca hisse gorunumu acikken cizilir.
  // Chart.js yuklenemediyse (ucak modu) liste calismaya devam eder.
  var cv=document.getElementById('pieChart');
  if(pieChartInst){ pieChartInst.destroy(); pieChartInst=null; }
  if(curDagGorunum==='hisse' && cv){
    if(typeof Chart!=='undefined' && sirali.length){
      cv.style.display='';
      pieChartInst=new Chart(cv.getContext('2d'),{
        type:'doughnut',
        data:{labels:sirali.map(function(h){return h.ticker;}),
              datasets:[{data:sirali.map(function(h){return h.marketValue;}),
                         backgroundColor:sirali.map(function(h){return tickerColor(h.ticker);}),
                         borderColor:temaTokeni('--surface-1','#FFFFFF'),borderWidth:2.5,hoverOffset:5}]},
        options:{responsive:false,cutout:'64%',plugins:{legend:{display:false}}}
      });
    } else {
      cv.style.display='none';
    }
  }
}

// ─── TRANSACTIONS ─────────────────────
function toggleTxOwner(id){
  // id metin olarak gelir (satirdaki rozetten); txBul metin karsilastirir.
  var tx=txBul(id);
  if(!tx) return;
  var cycle={eda:'mustafa',mustafa:'ayse',ayse:'eda'};
  txGuncelle(tx.id, {owner: cycle[tx.owner||'eda']||'mustafa'});
  renderTx();
  renderPortfolio();
  if(curScreen==='vergi') renderVergi();
}

// ═══════════════════════════════════════
// ISLEMLER EKRANI (Faz 4)
// ═══════════════════════════════════════
var LS_TX_SORT = 'portfolio_tx_sort_v1';
var curTxFilter = 'all';          // all | buy | sell
var curTxOwner  = '';             // '' = tum kisiler
var curTxSort   = 'tarih-yeni';
try { var _ts=localStorage.getItem(LS_TX_SORT); if(_ts) curTxSort=_ts; } catch(e){}

var TX_SIRALAMA = [
  {k:'tarih-yeni', ad:'Tarih — yeniden eskiye'},
  {k:'tarih-eski', ad:'Tarih — eskiden yeniye'},
  {k:'tutar-buyuk',ad:'Tutar — büyükten küçüğe'},
  {k:'tutar-kucuk',ad:'Tutar — küçükten büyüğe'},
  {k:'sembol',     ad:'Sembol — A\u2192Z'}
];

var AYLAR = ['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran',
             'Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'];

function txTutar(tx){
  // Alimda odenen, satista eline gecen tutar (komisyon dahil).
  return tx.qty*tx.price + (tx.side==='buy' ? (tx.komisyon||0) : -(tx.komisyon||0));
}
// Ay basligi zaten ay/yil soyledigi icin satirda yalnizca gun yazar;
// gruplanmamis siralamada tam tarih gerekir.
var AY_KISA = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
function txTarihKisa(d, grupluMu){
  if(!d) return '';
  var p = String(d).split('-');
  if(p.length < 3) return d;
  var gunAy = p[2]+' '+(AY_KISA[parseInt(p[1],10)-1]||'');
  return grupluMu ? gunAy : (gunAy+' '+p[0]);
}
function kisiKisa(o){ return o==='mustafa' ? 'MUS' : o==='ayse' ? 'AYŞ' : 'EDA'; }
function kisiRenk(o){
  return o==='mustafa' ? 'background:var(--violet-bg);color:var(--violet)'
       : o==='ayse'    ? 'background:var(--mint-bg);color:var(--mint)'
                       : 'background:var(--sky-bg);color:var(--sky)';
}

function txFiltreDegis(v){ curTxFilter=v; renderTx(); }
function txKisiDegis(v){   curTxOwner=v;  renderTx(); }
function txSiralaDegis(v){
  curTxSort=v;
  try{ localStorage.setItem(LS_TX_SORT, v); }catch(e){}
  renderTx();
}

function txKontrolleriCiz(){
  var yan=document.getElementById('txSideSeg');
  if(yan) yan.innerHTML=[['all','Tümü'],['buy','Alım'],['sell','Satım']].map(function(x){
    return '<button aria-pressed="'+(curTxFilter===x[0]?'true':'false')+'" onclick="txFiltreDegis(\''+x[0]+'\')">'+x[1]+'</button>';
  }).join('');

  var kisi=document.getElementById('txOwnerSeg');
  if(kisi) kisi.innerHTML=[['','Herkes'],['eda','Eda'],['mustafa','Mustafa'],['ayse','Ayşe']].map(function(x){
    return '<button aria-pressed="'+(curTxOwner===x[0]?'true':'false')+'" onclick="txKisiDegis(\''+x[0]+'\')">'+x[1]+'</button>';
  }).join('');

  var sec=document.getElementById('txSort');
  if(sec && !sec.options.length){
    sec.innerHTML=TX_SIRALAMA.map(function(x){
      return '<option value="'+x.k+'">'+escHtml(x.ad)+'</option>';
    }).join('');
  }
  if(sec) sec.value=curTxSort;
}

// filter parametresi eski cagrilarla uyum icin; verilirse yan filtreyi degistirir.
function renderTx(filter){
  if(filter) curTxFilter=filter;
  txKontrolleriCiz();

  var sInp=document.getElementById('txSearch');
  var q=sInp?sInp.value.trim().toUpperCase():'';

  var liste=txData.filter(function(tx){
    if(curTxFilter!=='all' && tx.side!==curTxFilter) return false;
    if(curTxOwner && (tx.owner||'eda')!==curTxOwner) return false;
    if(q && (tx.ticker||'').toUpperCase().indexOf(q)===-1) return false;
    return true;
  });

  liste.sort(function(a,b){
    switch(curTxSort){
      case 'tarih-eski':  return (a.date||'').localeCompare(b.date||'');
      case 'tutar-buyuk': return txTutar(b)-txTutar(a);
      case 'tutar-kucuk': return txTutar(a)-txTutar(b);
      case 'sembol':      return (a.ticker||'').localeCompare(b.ticker||'') ||
                                 (b.date||'').localeCompare(a.date||'');
      default:            return (b.date||'').localeCompare(a.date||'');
    }
  });

  var alim = liste.filter(function(t){return t.side==='buy';});
  var satim= liste.filter(function(t){return t.side==='sell';});
  var sub=document.getElementById('txSub');
  if(sub){
    var kisaD=function(v){ return '$'+Math.round(v).toLocaleString('en-US'); };
    var p = liste.length+' işlem';
    if(liste.length!==txData.length) p += ' / '+txData.length;
    if(alim.length)  p += ' · '+alim.length+' alım '+kisaD(alim.reduce(function(s,t){return s+txTutar(t);},0));
    if(satim.length) p += ' · '+satim.length+' satım '+kisaD(satim.reduce(function(s,t){return s+txTutar(t);},0));
    sub.textContent=p;
  }

  var list=document.getElementById('txList');
  if(!list) return;
  if(!liste.length){
    list.innerHTML='<div class="tx-bos">'+(q?('"'+escHtml(q)+'" için işlem bulunamadı')
      :'Bu filtreyle eşleşen işlem yok')+'</div>';
    return;
  }

  // Tarihe gore siralandiysa aya gore grupla; baska siralamada gruplamak
  // yaniltici olur (ayni ay birden cok yerde gorunur).
  var aylaGrupla = (curTxSort==='tarih-yeni' || curTxSort==='tarih-eski');
  var html='', sonAy=null;
  liste.forEach(function(tx){
    if(aylaGrupla){
      var ay=(tx.date||'').slice(0,7);
      if(ay!==sonAy){
        sonAy=ay;
        var ayTx=liste.filter(function(t){return (t.date||'').slice(0,7)===ay;});
        var net=ayTx.reduce(function(s,t){return s+(t.side==='buy'?txTutar(t):-txTutar(t));},0);
        var p=ay.split('-');
        html+='<div class="tx-ay"><span>'+(AYLAR[parseInt(p[1],10)-1]||'')+' '+p[0]+'</span>'+
              '<span class="tx-ay-tutar">'+ayTx.length+' işlem · net '+(net>=0?'-':'+')+'$'+Math.round(Math.abs(net)).toLocaleString('en-US')+'</span></div>';
      }
    }
    var owner=tx.owner||'eda';
    var alimMi=tx.side==='buy';
    html+='<div class="txrow" onclick="openEditTrade(\''+escHtml(String(tx.id))+'\')">'+
      '<div class="tx-yon '+(alimMi?'tx-al':'tx-sat')+'">'+(alimMi?'AL':'SAT')+'</div>'+
      '<div class="tx-govde">'+
        '<div class="tx-sembol">'+escHtml(tx.ticker)+'</div>'+
        '<div class="tx-alt">'+escHtml(txTarihKisa(tx.date, aylaGrupla))+' · '+fmtQty(tx.qty)+
          '<span class="tx-adet"> adet</span> @ '+fmt$(tx.price)+'</div>'+
      '</div>'+
      '<div class="tx-sag">'+
        '<div class="tx-tutar" style="color:'+(alimMi?'var(--accent-red)':'var(--accent-green)')+'">'+
          (alimMi?'-':'+')+fmt$(txTutar(tx))+'</div>'+
        '<button class="tx-kisi" style="'+kisiRenk(owner)+'" '+
          'onclick="event.stopPropagation();toggleTxOwner(\''+escHtml(String(tx.id))+'\')">'+kisiKisa(owner)+'</button>'+
      '</div>'+
    '</div>';
  });
  list.innerHTML=html;
}

// ─── VERGİ ────────────────────────────
// Vergi ekranı yalnızca sunum katmanıdır. Tüm hesap (FIFO, lot seçimi,
// GVK 81/3 endeksleme, elle matrah) src/calc.js -> computeVergiRows içindedir.
var curVergiOwner = 'eda';
function vergiKisiSec(owner){
  curVergiOwner = owner;
  renderVergi();
}
function vergiKisiSegCiz(){
  var el=document.getElementById('vergiKisiSeg'); if(!el) return;
  el.innerHTML=[{v:'eda',l:'Eda'},{v:'mustafa',l:'Mustafa'}].map(function(o){
    return '<button onclick="vergiKisiSec(\''+o.v+'\')" aria-pressed="'+
      (curVergiOwner===o.v?'true':'false')+'">'+o.l+'</button>';
  }).join('');
}

function renderVergi(){
  var yil=document.getElementById('vergiYil')?document.getElementById('vergiYil').value:'2026';
  // Hesaplama src/calc.js icindeki computeVergiRows ile yapilir; burasi yalnizca sunum.
  var rows = computeVergiRows(curVergiOwner, yil);
  window._vergiRows=rows; // prompt'ta hesaplanan değeri göstermek için
  var sells=rows.map(function(r){return r.sell;});

  var totalPnlUSD=rows.reduce(function(s,r){return s+r.pnlUSD;},0);
  // totalMatrah: manuel override varsa onu kullan, yoksa hesaplananı
  var totalMatrah=rows.reduce(function(s,r){
    var eff=vergiOverride[r.sell.id]!==undefined?vergiOverride[r.sell.id]:r.matrahTRY;
    return eff!==null?s+eff:s;
  },0);
  var manualCount=rows.filter(function(r){return vergiOverride[r.sell.id]!==undefined;}).length;
  var endeksCount=rows.filter(function(r){return vergiOverride[r.sell.id]===undefined&&r.yufeApplied;}).length;
  var missingKur=rows.filter(function(r){return (r.sellKur===0||r.sellKur===null)||r.missingBuyKur;}).length;

  vergiKisiSegCiz();

  var hm=document.getElementById('vergiMatrah');
  if(hm){
    hm.textContent=fmtTRY(totalMatrah);
    hm.style.color='var(--label-1)';
  }
  var sub=document.getElementById('vergiSub');
  if(sub) sub.textContent=(yil==='Tümü'?'tüm yıllar':yil)+' · '+(curVergiOwner==='eda'?'Eda':'Mustafa')+
    (totalMatrah<0?' · zarar, vergi doğmuyor':'');

  function yaz(id, metin, renk){
    var el=document.getElementById(id); if(!el) return;
    el.textContent=metin;
    el.style.color=renk||'var(--label-1)';
  }
  yaz('vergiPnl',(totalPnlUSD>=0?'+':'')+fmt$(totalPnlUSD),totalPnlUSD>=0?'var(--emerald)':'var(--rose)');
  yaz('vergiSatisSayi',String(sells.length));
  yaz('vergiEndeks',String(endeksCount),endeksCount>0?'var(--mint)':'var(--label-3)');
  yaz('vergiManuel',String(manualCount),manualCount>0?'var(--amber)':'var(--label-3)');

  var uy=document.getElementById('vergiUyari');
  if(uy) uy.innerHTML=missingKur>0
    ?'<div class="vergi-uyari">'+missingKur+' işlemde kur eksik — matrah bu satırlarda hesaplanamıyor. '+
      'Aşağıdan kuru girebilir ya da matrahı elle yazabilirsin.</div>'
    :'';

  var _av=document.getElementById("appVer");
  if(_av) _av.textContent=window.APP_VERSION||"?";

  // Kur ve YİÜFE listeleri
  renderKurListesi();
  renderYufeListesi();

  // Vergi tablosu
  var vt=document.getElementById('vergiTablosu');
  if(vt) vt.innerHTML=rows.map(function(r){
    var s=r.sell;
    var hasOvr=vergiOverride[s.id]!==undefined;
    var effMatrah=hasOvr?vergiOverride[s.id]:r.matrahTRY;
    var mc=effMatrah===null?'var(--label-3)':effMatrah>=0?'var(--emerald)':'var(--rose)';
    var mt=effMatrah===null?'—':fmtTRY(effMatrah);
    var pnlColor=r.pnlUSD>=0?'var(--emerald)':'var(--rose)';
    // Hesaplanan değer (tooltip için)
    var calcTxt=r.matrahTRY!==null?fmtTRY(r.matrahTRY):'—';
    var manBadge=hasOvr?'<span class="vt-rozet vt-man" title="Matrah elle girildi">M</span>':'';
    var editBtn='<button class="vt-dugme" onclick="vergiOvrEdit('+s.id+')" title="Matrahı elle gir (endeksleme)">✏️</button>';
    var clearBtn=hasOvr?'<button class="vt-dugme" onclick="vergiOvrClear('+s.id+')" title="Hesaplananı kullan ('+calcTxt+')">×</button>':'';
    var yufeBadge=(!hasOvr&&r.yufeApplied&&r.yufeAvgRatio)
      ?'<span class="vt-rozet vt-ye" title="Yİ-ÜFE endeksleme uygulandı (×'+r.yufeAvgRatio.toFixed(4)+')">YE ×'+r.yufeAvgRatio.toFixed(3)+'</span>'
      :'';
    var matrahInner=r.missingBuyKur&&!hasOvr
      ?'<span style="color:var(--amber)" title="Bazı alış günleri kur eksik — elle girerek düzeltebilirsin">⚠ '+mt+'</span>'+editBtn
      :mt+yufeBadge+manBadge+editBtn+clearBtn;
    // Opsiyon atamasi rozeti: maliyet/hasilat strike kabul edilir, prim OptionFlow'da vergilenir
    var opsBadge=(r.atamaLot||r.atamaSatis)
      ?'<span class="vt-rozet vt-ops" title="Opsiyon atamasından gelen lot — maliyet/hasılat strike fiyatı kabul edildi; opsiyon primi OptionFlow tarafında vergilendirilir">OPS</span>'
      :'';
    // Elle lot seçimi rozeti (FIFO yerine broker'da lot seçilmişse)
    var lotBadge=r.lotSecimi
      ?'<span class="vt-rozet vt-lot-r" title="Satışta elle lot seçimi yapıldı (FIFO değil)">LOT</span>'
      :'';
    // Alış tarih aralığı (tüketilen lotlar)
    var bd=r.buyDates||[];
    var bdTxt=bd.length===0?'—':(bd.length===1?bd[0]:bd[0]+' … '+bd[bd.length-1]);
    var bdTitle=bd.length>1?' title="Tüketilen '+bd.length+' lot: '+bd.join(', ')+'"':'';
    return '<div class="vt-row">'+
      '<div>'+
        '<div class="vt-sembol">'+s.ticker+lotBadge+opsBadge+'</div>'+
        '<div class="vt-lot"'+bdTitle+'>'+bdTxt+'</div>'+
        '<div class="vt-satis">→ '+s.date+'</div>'+
      '</div>'+
      '<div class="vm">'+fmtQty(s.qty)+'</div>'+
      '<div class="vm" style="color:var(--label-2)">'+fmt$(r.buyUSD||0)+'</div>'+
      '<div class="vm" style="color:'+pnlColor+'">'+fmt$(r.sellUSD||0)+'</div>'+
      '<div class="vm" style="font-size:11px;color:var(--label-3)">'+fmt$(r.buyKomisyon||0)+'</div>'+
      '<div class="vm" style="font-size:11px;color:var(--label-3)">'+fmt$(s.komisyon||0)+'</div>'+
      '<div class="vm" style="color:var(--label-2)">'+((r.buyRate>0)?r.buyRate.toFixed(4):'—')+'</div>'+
      '<div class="vm" style="color:var(--label-2)">'+((r.sellKur>0)?r.sellKur.toFixed(4):'—')+'</div>'+
      '<div class="vm" style="font-weight:600;color:'+mc+'">'+matrahInner+'</div>'+
    '</div>';
  }).join('')||'<div class="empty" style="padding:24px 16px">Bu yılda satış işlemi yok</div>';
}

// ── YİÜFE endeksleme yardımcıları ────────────────────────────────────
// Bir tarih string'i ('YYYY-MM-DD') için bir önceki ay anahtarını döner ('YYYY-MM')

// Bir alım lotu için YİÜFE endeksleme oranını hesaplar
// buyDate: lotun alım tarihi, sellDate: satış tarihi
// Döner: { eligible:bool, ratio:number, increase:number, openKey, closeKey }

function yufeEkle(){
  var t=document.getElementById('yufeTarih').value; // YYYY-MM
  var v=parseFloat(document.getElementById('yufeValue').value);
  if(!t){alert('Ay seçin');return;}
  if(!v||v<=0){alert('Geçerli bir endeks değeri girin');return;}
  yufeData[t]=Math.round(v*100)/100;
  saveYufe();
  document.getElementById('yufeValue').value='';
  renderYufeListesi();
  renderVergi();
}
function yufeSil(key){
  delete yufeData[key];
  saveYufe();
  renderYufeListesi();
  renderVergi();
}
function renderYufeListesi(){
  var el=document.getElementById('yufeListesi');
  var keys=Object.keys(yufeData).sort().reverse();
  var sayi=document.getElementById('yufeSayi');
  if(sayi) sayi.textContent=keys.length?keys.length+' ay kayıtlı':'kayıt yok';
  if(!el) return;
  if(!keys.length){el.innerHTML='<div class="kur-bos">Henüz endeks girilmedi</div>';return;}
  el.innerHTML=keys.slice(0,24).map(function(k){
    return '<div class="kur-row">'+
      '<span class="kd">'+k+'</span>'+
      '<span class="kr" style="color:var(--mint)">'+parseFloat(yufeData[k]).toFixed(2)+'</span>'+
      '<button class="kdel" onclick="yufeSil(this.dataset.k)" data-k="'+k+'">Sil</button>'+
    '</div>';
  }).join('');
}

// ── Manuel vergi matrah override (endeksleme) ────────────────────────
function vergiOvrEdit(id){
  var current=vergiOverride[id];
  var rows=window._vergiRows||[];
  var row=rows.find(function(r){return r.sell.id===id;});
  var calcStr=row&&row.matrahTRY!==null?fmtTRY(row.matrahTRY):'—';
  var defVal=current!==undefined?String(Math.round(current*100)/100):'';
  var inp=prompt(
    'Endeksleme sonrası matrah TRY değeri:\n'+
    '(Hesaplanan: '+calcStr+')\n\n'+
    'Boş bırakırsan override silinir ve hesaplanan kullanılır.',
    defVal
  );
  if(inp===null) return; // iptal
  inp=inp.trim().replace(',','.');
  if(inp===''){
    delete vergiOverride[id];
  } else {
    var n=parseFloat(inp);
    if(isNaN(n)){alert('Geçersiz sayı girdiniz.');return;}
    vergiOverride[id]=n;
  }
  saveVergiOverride();
  renderVergi();
}
function vergiOvrClear(id){
  delete vergiOverride[id];
  saveVergiOverride();
  renderVergi();
}

// ═══════════════════════════════════════
// SEGMENT KONTROLLERI (tema, kişi)
// ═══════════════════════════════════════
// Secili olani vurgulayan, dokunma hedefi 44px'e yakin basit bir
// segment kontrolu. Degerler escHtml'den gecirilir.
function segmentKontrol(secenekler, aktif, fnAdi){
  var h = '<div style="display:flex;gap:3px;background:var(--fill-1);border-radius:10px;padding:3px">';
  secenekler.forEach(function(o){
    var on = (o.value === aktif);
    h += '<button onclick="'+fnAdi+'(\''+escHtml(o.value)+'\')" '+
      'aria-pressed="'+(on?'true':'false')+'" '+
      'style="flex:1;border:none;cursor:pointer;border-radius:8px;padding:9px 6px;'+
      'font-family:inherit;font-size:13px;font-weight:'+(on?'600':'400')+';'+
      'background:'+(on?'var(--segment-on)':'transparent')+';'+
      'color:'+(on?'var(--segment-on-label, var(--label-1))':'var(--label-2)')+';'+
      'box-shadow:'+(on?'var(--sh1)':'none')+';transition:background .15s,color .15s">'+
      escHtml(o.label)+'</button>';
  });
  return h + '</div>';
}

function temaSecici(){
  var secim = (typeof getTheme === 'function') ? getTheme() : 'system';
  return segmentKontrol([
    {value:'light',  label:'Açık'},
    {value:'dark',   label:'Koyu'},
    {value:'system', label:'Sistem'}
  ], secim, 'temaSec');
}
function temaSec(v){
  if (typeof setTheme === 'function') setTheme(v);
  ayarlarTazele(); // secim yeni yerinde gorunsun
}

function kisiSecici(){
  return segmentKontrol([
    {value:'',        label:'Birleşik'},
    {value:'eda',     label:'Eda'},
    {value:'mustafa', label:'Mustafa'}
  ], curOwnerFilter || '', 'kisiSec');
}
function kisiSec(v){
  setOwnerFilter(v || null);
  renderPortfolio();
  ayarlarTazele();
}

// ═══════════════════════════════════════
// VERİ YÖNETİMİ — Yedek al / Yedek yükle
// ═══════════════════════════════════════
var BACKUP_KEYS = [LS_TX, LS_KUR, LS_TAX, LS_PRICE, LS_NOTES, LS_DAYCHANGE,
                   LS_SEED_VER, LS_SEED_APPLIED, LS_VERGI_OVERRIDE, LS_YUFE, LS_CASH, LS_OWNER_FILTER,
                   LS_NAMES];

function buildBackup(){
  var data={};
  BACKUP_KEYS.forEach(function(k){
    var v=null; try{ v=localStorage.getItem(k); }catch(e){}
    if(v!==null) data[k]=v;
  });
  return {
    format:'hisse-portfoyu-backup',
    version:1,
    appVersion:(window.APP_VERSION||''),
    createdAt:new Date().toISOString(),
    counts:{
      islem:(txData||[]).length,
      kur:Object.keys(kurData||{}).length,
      yufe:Object.keys(yufeData||{}).length,
      matrahOverride:Object.keys(vergiOverride||{}).length,
      paraHareketi:(cashData||[]).length
    },
    data:data
  };
}

function yedekAl(){
  try{
    var b=buildBackup();
    var blob=new Blob([JSON.stringify(b,null,2)],{type:'application/json'});
    var d=new Date();
    var pad=function(n){return (n<10?'0':'')+n;};
    var name='portfoy-yedek-'+d.getFullYear()+pad(d.getMonth()+1)+pad(d.getDate())+
             '-'+pad(d.getHours())+pad(d.getMinutes())+'.json';
    var url=URL.createObjectURL(blob);
    var a=document.createElement('a');
    a.href=url; a.download=name;
    document.body.appendChild(a); a.click();
    setTimeout(function(){ document.body.removeChild(a); URL.revokeObjectURL(url); },1500);
  }catch(e){ alert('Yedek oluşturulamadı: '+e.message); }
}

function yedekPanoyaKopyala(){
  var txt=JSON.stringify(buildBackup());
  function ok(){ alert('Yedek panoya kopyalandı.\nBir nota yapıştırıp saklayabilirsin.'); }
  if(navigator.clipboard&&navigator.clipboard.writeText){
    navigator.clipboard.writeText(txt).then(ok).catch(function(){ fallback(); });
  } else { fallback(); }
  function fallback(){
    var ta=document.createElement('textarea');
    ta.value=txt; ta.style.position='fixed'; ta.style.opacity='0';
    document.body.appendChild(ta); ta.select();
    try{ document.execCommand('copy'); ok(); }catch(e){ alert('Kopyalanamadı'); }
    document.body.removeChild(ta);
  }
}

function yedekYukleDosya(input){
  var f=input.files&&input.files[0];
  if(!f) return;
  var rd=new FileReader();
  rd.onload=function(){ yedekUygula(String(rd.result)); };
  rd.onerror=function(){ alert('Dosya okunamadı'); };
  rd.readAsText(f);
  input.value='';
}

function yedekYukleMetin(){
  var t=prompt('Yedek JSON metnini yapıştır:');
  if(t) yedekUygula(t);
}

function yedekUygula(raw){
  var b;
  try{ b=JSON.parse(raw); }catch(e){ alert('Geçersiz JSON — dosya bozuk olabilir.'); return; }
  if(!b||b.format!=='hisse-portfoyu-backup'||!b.data){
    alert('Bu dosya bu uygulamanın yedeği değil.'); return;
  }
  var c=b.counts||{};
  var msg='YEDEK YÜKLENECEK\n\n'+
          'Oluşturulma: '+(b.createdAt?b.createdAt.substring(0,16).replace('T',' '):'?')+'\n'+
          'İşlem: '+(c.islem!=null?c.islem:'?')+'\n'+
          'Kur kaydı: '+(c.kur!=null?c.kur:'?')+'\n'+
          'YİÜFE ayı: '+(c.yufe!=null?c.yufe:'?')+'\n'+
          'Manuel matrah: '+(c.matrahOverride!=null?c.matrahOverride:'?')+'\n\n'+
          'MEVCUT VERİLERİNİN ÜZERİNE YAZILACAK.\nDevam edilsin mi?';
  if(!confirm(msg)) return;
  try{
    BACKUP_KEYS.forEach(function(k){
      if(Object.prototype.hasOwnProperty.call(b.data,k)) localStorage.setItem(k,b.data[k]);
    });
    alert('Yedek yüklendi. Uygulama yeniden başlatılıyor.');
    location.replace(location.pathname+'?r='+Date.now());
  }catch(e){ alert('Yedek yüklenemedi: '+e.message); }
}

// ── VERI DENETIMI: eksik/kayip islem var mi? ──
// Kayip bir alim kaydinin en net isareti, elde olmayanin satilmasi (negatif
// pozisyon) ya da bir satisin maliyetsiz kalmasidir. Vergiyi etkileyen her
// bosluk burada listelenir.

function veriDenetimi(){
  var yilEl=document.getElementById('vergiYil');
  var yil=(yilEl && yilEl.value && yilEl.value!=='Tümü') ? yilEl.value : '2026';
  var r=veriDenetle(yil);
  var ov=document.createElement('div'); ov.className='overlay';
  ov.onclick=function(e){ if(e.target===ov) document.body.removeChild(ov); };
  function blk(ok,bas,govde){
    var col=ok?'var(--emerald)':'var(--rose)';
    var bg=ok?'var(--emerald-bg)':'var(--rose-bg)';
    return '<div style="background:'+bg+';border:1px solid '+(ok?'rgba(5,150,105,.22)':'rgba(225,29,72,.22)')+';border-radius:12px;padding:11px 13px;margin-bottom:8px">'+
      '<div style="font-size:12px;font-weight:800;color:'+col+'">'+(ok?'✓':'⚠')+'  '+bas+'</div>'+
      (govde?'<div style="font-size:11px;color:var(--ink2);margin-top:5px;line-height:1.55">'+govde+'</div>':'')+
    '</div>';
  }
  function lst(a,f){ return a.slice(0,12).map(f).join('<br>') + (a.length>12?'<br>… +'+(a.length-12)+' kayıt':''); }
  var ownAd={eda:'Eda',mustafa:'Mustafa',ayse:'Ayşe'};
  var h='';
  h+=blk(r.yilNeg.length===0, yil+' yılında elde olmayanı satma yok',
    r.yilNeg.length? lst(r.yilNeg,function(x){return '• '+ownAd[x.own]+' · '+x.tk+' · '+x.date+' → '+fmtQty(x.eksik)+' adet alım kaydı eksik';})
    : 'Her satışın karşılığında yeterli alım kaydı var. Kayıp bir alım işlemi olsaydı burada görünürdü.');
  h+=blk(r.yilNoCost.length===0 && r.yilPartial.length===0, yil+' satışlarının tamamında maliyet var',
    (r.yilNoCost.length||r.yilPartial.length)
      ? lst(r.yilNoCost.concat(r.yilPartial),function(x){return '• '+ownAd[x.own]+' · '+x.tk+' · '+x.date+(x.maliyetli!==undefined?(' → '+fmtQty(x.qty)+' adetin yalnızca '+fmtQty(x.maliyetli)+' adedi maliyetli'):' → alış kaydı yok');})
      : 'FIFO kuyruğu her satışı tam karşılıyor, matrah hesaplanamayan satır yok.');
  h+=blk(r.noKur.length===0,'İşlem tarihlerinin tamamında TCMB kuru var',
    r.noKur.length? lst(r.noKur,function(x){return '• '+ownAd[x.own]+' · '+x.tk+' · '+x.date;})
    : txData.length+' işlemin tamamı kurla eşleşiyor.');
  h+=blk(r.noYufe.length===0, yil+' için Yİ-ÜFE endeksleri tam',
    r.noYufe.length? lst(r.noYufe,function(x){return '• '+x.tk+' · '+x.reason;})
    : 'Endeksleme için gereken bütün aylar yüklü.');
  if(r.noPrice.length) h+=blk(false,'Güncel fiyatı olmayan pozisyon',
    lst(r.noPrice,function(x){return '• '+x.tk+' · '+fmtQty(x.qty)+' adet';}));
  var sorun=r.yilNeg.length+r.yilNoCost.length+r.yilPartial.length+r.noKur.length+r.noYufe.length;
  var ozetRenk=sorun?'var(--rose)':'var(--emerald)';
  ov.innerHTML='<div class="sheet">'+
    '<div class="sheet-handle"></div>'+
    '<div class="sheet-title">Veri Denetimi — '+yil+'</div>'+
    '<div style="text-align:center;margin:12px 0 16px">'+
      '<div style="font-size:26px;font-weight:800;color:'+ozetRenk+'">'+(sorun?sorun+' uyarı':'Sorun yok')+'</div>'+
      '<div style="font-size:11px;color:var(--ink3);margin-top:4px">'+r.toplamIslem+' işlem · '+r.hisseSayisi+' hisse denetlendi</div>'+
    '</div>'+
    h+
    '<div style="font-size:10px;color:var(--ink3);line-height:1.6;margin:12px 0 4px">Bu denetim yalnızca '+yil+' vergi yılını etkileyen boşlukları uyarı sayar. Daha eski yıllardaki kapanmış pozisyonlar '+yil+' matrahını etkilemiyorsa listelenmez.</div>'+
    '<button class="btn-ghost" onclick="this.closest(\'.overlay\').remove()">Kapat</button>'+
  '</div>';
  document.body.appendChild(ov);
}

// ── Seed guncellemesinde uzerine yazilan eski islemler ──
function prevTxInfo(){
  try{
    var raw=localStorage.getItem(LS_TX_PREV); if(!raw) return null;
    var o=JSON.parse(raw);
    if(!o || !Array.isArray(o.tx) || !o.tx.length) return null;
    var d=o.savedAt?new Date(o.savedAt):null;
    return {count:o.tx.length, tx:o.tx,
      tarih: d && !isNaN(d) ? d.toLocaleDateString('tr-TR')+' '+d.toLocaleTimeString('tr-TR',{hour:'2-digit',minute:'2-digit'}) : 'tarih yok'};
  }catch(e){ return null; }
}
function prevTxGeriYukle(){
  var p=prevTxInfo(); if(!p){ alert('Saklanmis onceki islem bulunamadi.'); return; }
  var ch=prompt('Onceki '+p.count+' islem geri yuklenecek.\n\n1 = Mevcut '+txData.length+' islemin yerine koy\n2 = Mevcut islemlere ekle (ayni kayitlar atlanir)\n\nSecimini yaz (1 / 2):','2');
  if(ch!=='1' && ch!=='2') return;
  if(ch==='1'){
    txData=JSON.parse(JSON.stringify(p.tx));
  }else{
    var key=function(t){ return [t.ticker,t.side,t.date,(+t.qty).toFixed(6),(+t.price).toFixed(6)].join('|'); };
    var have={}; txData.forEach(function(t){ have[key(t)]=1; });
    var maxId=txData.reduce(function(m,t){ return Math.max(m,+t.id||0); },0);
    var eklendi=0;
    p.tx.forEach(function(t){
      if(have[key(t)]) return;
      var c=JSON.parse(JSON.stringify(t)); c.id=++maxId; txData.push(c); have[key(c)]=1; eklendi++;
    });
    if(!eklendi){ alert('Onceki kayitlarin tamami zaten mevcut, eklenecek islem yok.'); return; }
    txData.sort(function(a,b){ return (a.date||'').localeCompare(b.date||''); });
    alert(eklendi+' islem eklendi.');
  }
  saveTx();
  location.replace(location.pathname+'?r='+Date.now());
}

// Ayarlar / veri yonetimi sayfasi. Ust bardaki ⋯ dugmesinden acilir:
// fiyat guncelleme, gorunum, kisi secimi, denetim, yedek ve uygulama islemleri
// tek yerde toplanir; ana gezinme uc sekmede sade kalir.
function openAyarlar(){
  var b=buildBackup(), c=b.counts;
  var ov=document.createElement('div'); ov.className='overlay'; ov.id='ayarKatman';
  ov.onclick=function(e){ if(e.target===ov) kapatAyarlar(); };

  function grup(baslik, icerik){
    return '<div class="ayar-grup"><div class="ayar-baslik">'+baslik+'</div>'+icerik+'</div>';
  }
  function ist(l,v){
    return '<div class="ayar-ist"><div class="ayar-ist-v num">'+v+'</div><div class="ayar-ist-l">'+l+'</div></div>';
  }
  function btn(txt, fn, sinif){
    return '<button class="ayar-btn'+(sinif?' '+sinif:'')+'" onclick="'+fn+'">'+txt+'</button>';
  }

  var onceki=(function(){
    var p=prevTxInfo(); if(!p) return '';
    return grup('Önceki veriler',
      '<div class="ayar-not">Son güncellemede üzerine yazılan '+p.count+' işlem saklandı ('+p.tarih+'). '+
      'Eksik bulduğun kayıtlar varsa buradan geri alabilirsin.</div>'+
      btn('Önceki '+p.count+' işlemi geri yükle','prevTxGeriYukle()','uyari'));
  })();

  ov.innerHTML='<div class="sheet" role="dialog" aria-label="Ayarlar">'+
    '<div class="sheet-handle"></div>'+
    '<div class="sheet-title">Ayarlar</div>'+

    grup('Fiyatlar',
      '<button class="ayar-btn birincil" id="fiyatBtn" onclick="fetchAllPrices()">Fiyatları güncelle</button>'+
      '<div class="ayar-not orta" id="fiyatNot">'+fiyatZamanMetni()+'</div>')+

    grup('Görünüm', temaSecici())+
    grup('Kişi',
      kisiSecici()+
      '<div class="ayar-not">Portföy ve işlemler ekranlarında hangi hesabın görüneceğini belirler. '+
      'Vergi ekranı kişiyi kendi içinde seçer.</div>')+

    grup('Veri',
      '<div class="ayar-ist-sira">'+
        ist('İşlem',c.islem)+ist('Para',c.paraHareketi)+ist('Kur',c.kur)+ist('Yİ-ÜFE',c.yufe)+
      '</div>'+
      btn('Veri denetimi — eksik işlem var mı?','veriDenetimi()'))+

    grup('Yedek al',
      btn('Dosya olarak indir','yedekAl()','birincil')+
      btn('Panoya kopyala','yedekPanoyaKopyala()'))+

    grup('Yedek yükle',
      '<label class="ayar-btn">Dosyadan yükle'+
        '<input type="file" accept="application/json,.json" onchange="yedekYukleDosya(this)" hidden>'+
      '</label>'+
      btn('Metinden yükle','yedekYukleMetin()'))+

    onceki+

    grup('Uygulama',
      '<div class="ayar-not orta">Sürüm '+(window.APP_VERSION||'?')+'</div>'+
      btn('Güncellemeyi zorla','forceUpdate()')+
      btn('Tüm verileri sıfırla','resetAll()','yikici'))+

    '<button class="btn-ghost" onclick="kapatAyarlar()">Kapat</button>'+
  '</div>';
  document.body.appendChild(ov);
}
function kapatAyarlar(){
  var ov=document.getElementById('ayarKatman');
  if(ov&&ov.parentNode) ov.parentNode.removeChild(ov);
}
// Secim degisince sayfayi yeniden ciz, kaydirma konumunu koru.
// (Eskiden ustune ikinci bir katman aciliyordu.)
function ayarlarTazele(){
  var ov=document.getElementById('ayarKatman');
  if(!ov) return;
  var sh=ov.querySelector('.sheet');
  var y=sh?sh.scrollTop:0;
  kapatAyarlar();
  openAyarlar();
  var yeni=document.querySelector('#ayarKatman .sheet');
  if(yeni) yeni.scrollTop=y;
}

// ── Guncellemeyi zorla: SW kaydini ve tum cache'leri sil, yeniden yukle ──
function forceUpdate(){
  if(!confirm('Uygulama en guncel surume yenilenecek.\n\nIslemlerin, kurlarin ve YI-UFE degerlerin korunur.\n\nDevam?')) return;
  var jobs=[];
  if(window.caches && caches.keys){
    jobs.push(caches.keys().then(function(ks){
      return Promise.all(ks.map(function(k){ return caches.delete(k); }));
    }));
  }
  if(navigator.serviceWorker && navigator.serviceWorker.getRegistrations){
    jobs.push(navigator.serviceWorker.getRegistrations().then(function(rs){
      return Promise.all(rs.map(function(r){ return r.unregister(); }));
    }));
  }
  Promise.all(jobs).catch(function(){}).then(function(){
    location.replace(location.pathname + '?v=' + Date.now());
  });
}

function renderKurListesi(){
  var el=document.getElementById('kurListesi');
  var keys=Object.keys(kurData).sort().reverse();
  var sayi=document.getElementById('kurSayi');
  if(sayi) sayi.textContent=keys.length?keys.length+' gün kayıtlı':'kayıt yok';
  if(!el) return;
  if(!keys.length){el.innerHTML='<div class="kur-bos">Henüz kur girilmedi</div>';return;}
  el.innerHTML=keys.slice(0,30).map(function(d){
    return '<div class="kur-row">'+
      '<span class="kd">'+d+'</span>'+
      '<span class="kr">'+parseFloat(kurData[d]).toFixed(4)+' ₺</span>'+
      '<button class="kdel" onclick="kurSil(this.dataset.d)" data-d="'+d+'">Sil</button>'+
    '</div>';
  }).join('');
}

function kurEkle(){
  var t=document.getElementById('kurTarih').value;
  var v=parseFloat(document.getElementById('kurDeger').value);
  if(!t){alert('Tarih seçin');return;}
  if(!v||v<=0){alert('Geçerli kur girin');return;}
  kurData[t]=v; saveKur();
  document.getElementById('kurDeger').value='';
  renderVergi();
}
function kurSil(d){delete kurData[d];saveKur();renderVergi();}

// ─── ADD TRADE MODAL ──────────────────
function openEditTrade(id){
  var tx = txBul(id);
  if(!tx){ alert('İşlem bulunamadı'); return; }
  openAddTrade(tx);
}

// duzenlenen verilirse form o islemle dolar ve kaydet onu gunceller.
function openAddTrade(duzenlenen){
  var m=document.createElement('div'); m.className='overlay';
  // Portfoyde kullanilan sektorler listeye eklenir; duzenlerken mevcut
  // sektor listede yoksa secim sessizce baska bir sektore kayardi.
  var sectors=SEKTOR_LISTESI.slice();
  txData.forEach(function(t){ if(t.sector && sectors.indexOf(t.sector)===-1) sectors.push(t.sector); });
  if(duzenlenen && duzenlenen.sector && sectors.indexOf(duzenlenen.sector)===-1) sectors.push(duzenlenen.sector);
  sectors.sort(function(a,b){ return a.localeCompare(b,'tr'); });

  m.innerHTML='<div class="sheet">'+
    '<div class="sheet-handle"></div>'+
    '<div class="sheet-title">'+(duzenlenen?'İşlemi Düzenle':'İşlem Ekle')+'</div>'+
    '<input type="hidden" id="tx-editing" value="'+(duzenlenen?escHtml(String(duzenlenen.id)):'')+'">'+
    '<div class="owner-toggle">'+
      '<button class="ot-btn eda on" id="ot-eda" onclick="setTxOwner(\'eda\')">Eda</button>'+
      '<button class="ot-btn mus" id="ot-mus" onclick="setTxOwner(\'mustafa\')">Mustafa</button>'+
      '<button class="ot-btn ays" id="ot-ays" onclick="setTxOwner(\'ayse\')">Ayşe</button>'+
    '</div>'+
    '<input type="hidden" id="tx-owner" value="eda">'+
    '<div class="tab-row">'+
      '<div class="tab-btn on buy" id="tab-buy" onclick="switchTab(\'buy\')">📈 Alım</div>'+
      '<div class="tab-btn sell" id="tab-sell" onclick="switchTab(\'sell\')">📉 Satım</div>'+
    '</div>'+
    '<input type="hidden" id="tx-side" value="buy">'+
    '<div class="frow">'+
      '<div><label class="fi-lbl">Ticker</label><input id="tx-ticker" class="fi" placeholder="AAPL" style="text-transform:uppercase"></div>'+
      '<div><label class="fi-lbl">Sektör</label><select id="tx-sector" class="fi">'+sectors.map(function(s){return'<option>'+s+'</option>';}).join('')+'</select></div>'+
    '</div>'+
    '<div class="frow">'+
      '<div><label class="fi-lbl">Adet</label><input id="tx-qty" type="number" class="fi" placeholder="10"></div>'+
      '<div><label class="fi-lbl">Fiyat ($)</label><input id="tx-price" type="number" class="fi" placeholder="175.50" step="0.01"></div>'+
    '</div>'+
    '<div class="frow">'+
      '<div><label class="fi-lbl">Komisyon ($)</label><input id="tx-kom" type="number" class="fi" placeholder="1.50" step="0.01"></div>'+
      '<div><label class="fi-lbl">Tarih</label><input id="tx-date" type="date" class="fi"></div>'+
    '</div>'+
    '<div class="ffull"><label class="fi-lbl">Güncel Fiyat ($) — opsiyonel</label><input id="tx-curprice" type="number" class="fi" placeholder="213.50" step="0.01"></div>'+
    '<button class="btn-buy" id="tx-savebtn" onclick="saveTrade()">✅ Alım Kaydet</button>'+
    (duzenlenen ? '<button class="btn-ghost" style="color:var(--accent-red)" onclick="silIslem(\''+escHtml(String(duzenlenen.id))+'\')">🗑 İşlemi Sil</button>' : '')+
    '<button class="btn-ghost" onclick="this.closest(\'.overlay\').remove()">İptal</button>'+
  '</div>';
  document.body.appendChild(m);

  if(duzenlenen){
    m.querySelector('#tx-ticker').value = duzenlenen.ticker||'';
    m.querySelector('#tx-sector').value = duzenlenen.sector||'Diğer';
    m.querySelector('#tx-qty').value    = duzenlenen.qty;
    m.querySelector('#tx-price').value  = duzenlenen.price;
    m.querySelector('#tx-kom').value    = duzenlenen.komisyon||0;
    m.querySelector('#tx-date').value   = duzenlenen.date||'';
    setTxOwner(duzenlenen.owner||'eda');
    switchTab(duzenlenen.side||'buy');
    var cp=m.querySelector('#tx-curprice'); if(cp) cp.parentElement.style.display='none';
    // Atama ve lot secimi gibi alanlar formda yok ama kayitta korunur;
    // kullaniciya belli olsun diye not dusuluyor.
    if(duzenlenen.assigned || duzenlenen.lotMatch || duzenlenen.note){
      var not=document.createElement('div');
      not.style.cssText='font-size:11px;line-height:1.5;color:var(--label-3);margin:-4px 0 12px';
      not.textContent=(duzenlenen.assigned?'Opsiyon atamasından gelen lot. ':'')+
                      (duzenlenen.lotMatch?'Elle lot seçimi var. ':'')+
                      (duzenlenen.note?('Not: '+duzenlenen.note):'')+
                      ' Bu bilgiler düzenlemede korunur.';
      m.querySelector('#tx-savebtn').before(not);
    }
  } else {
    m.querySelector('#tx-date').value=yerelBugun();
  }
  m.addEventListener('click',function(e){if(e.target===m)m.remove();});
}

function silIslem(id){
  var tx=txBul(id);
  if(!tx) return;
  var ozet=tx.ticker+' · '+(tx.side==='buy'?'alım':'satım')+' · '+
           fmtQty(tx.qty)+' adet @ '+fmt$(tx.price)+' · '+tx.date;
  if(!confirm('Bu işlem silinsin mi?\n\n'+ozet+
     '\n\nSilme geri alınamaz; portföy ve vergi hesabı buna göre değişir.')) return;
  try { txSil(id); } catch(e){ alert(e.message); return; }
  var ov=document.querySelector('.overlay'); if(ov) ov.remove();
  islemSonrasiTazele();
}

function setTxOwner(owner){
  document.getElementById('tx-owner').value=owner;
  ['eda','mus','ays'].forEach(function(cls){
    var map={eda:'eda',mus:'mustafa',ays:'ayse'};
    var btn=document.getElementById('ot-'+cls);
    if(btn) btn.classList.toggle('on', owner===map[cls]);
  });
}

function switchTab(side){
  document.getElementById('tx-side').value=side;
  var buy=document.getElementById('tab-buy');
  var sell=document.getElementById('tab-sell');
  var btn=document.getElementById('tx-savebtn');
  if(side==='buy'){
    buy.className='tab-btn on buy'; sell.className='tab-btn sell';
    btn.className='btn-buy'; btn.textContent='✅ Alım Kaydet';
  } else {
    buy.className='tab-btn buy'; sell.className='tab-btn on sell';
    btn.className='btn-sell'; btn.textContent='✅ Satım Kaydet';
  }
}

function saveTrade(){
  var el=function(id){ return document.getElementById(id); };
  var duzenlenenId = el('tx-editing') ? el('tx-editing').value : '';
  var kayit = {
    ticker:   el('tx-ticker').value,
    sector:   el('tx-sector').value,
    side:     el('tx-side').value,
    qty:      parseFloat(el('tx-qty').value),
    price:    parseFloat(el('tx-price').value),
    komisyon: parseFloat(el('tx-kom').value) || 0,
    date:     el('tx-date').value,
    owner:    el('tx-owner') ? el('tx-owner').value : 'eda'
  };
  try {
    if(duzenlenenId) txGuncelle(duzenlenenId, kayit);
    else             txEkle(kayit);
  } catch(e){ alert(e.message); return; }

  var cp=parseFloat(el('tx-curprice') ? el('tx-curprice').value : '');
  if(cp>0){ prices[String(kayit.ticker).trim().toUpperCase()]=cp; savePrices(); }

  var ov=document.querySelector('.overlay'); if(ov) ov.remove();
  islemSonrasiTazele();
}

// Islem degisikliginden etkilenen her ekran yeniden cizilir. Vergi matrahi
// ve performans serisi de islemlere bagli oldugu icin acik olan ekran
// eski veriyle kalmamali.
function islemSonrasiTazele(){
  renderPortfolio();
  if(curScreen==='tx')      renderTx();
  if(curScreen==='vergi')   renderVergi();
}

// ─── RESET ───────────────────────────
// Butun uygulama anahtarlari. "Tum verileri sifirla" bunlarin hepsini siler;
// eskiden yalnizca bir kismi silinip para hareketleri, Yi-UFE ve vergi
// girdileri geride kaliyordu.
var TUM_LS_ANAHTARLAR = [LS_TX, LS_KUR, LS_TAX, LS_PRICE, LS_NOTES, LS_DAYCHANGE,
  LS_SEED_VER, LS_SEED_APPLIED, LS_TX_PREV, LS_VERGI_OVERRIDE, LS_PRICEHIST,
  LS_NAMES, LS_PRICEAT, LS_YUFE, LS_CASH, LS_OWNER_FILTER,
  LS_DAG_GORUNUM, LS_ANALIZ_ACIK];

function resetAll(){
  kapatAyarlar();
  var b=buildBackup(), c=b.counts;
  var m=document.createElement('div');
  m.className='overlay';
  var sh=document.createElement('div');
  sh.className='sheet';
  sh.innerHTML='<div class="sheet-handle"></div>'+
    '<div class="sheet-title">Tüm verileri sil?</div>'+
    '<div class="ayar-not">'+c.islem+' işlem, '+c.paraHareketi+' para hareketi, '+
      c.kur+' kur ve '+c.yufe+' Yİ-ÜFE kaydı kalıcı olarak silinecek. '+
      'Bu işlem geri alınamaz — önce yedek almanı öneririm.</div>';
  var btnYedek=document.createElement('button');
  btnYedek.className='ayar-btn birincil';
  btnYedek.textContent='Önce yedek al';
  btnYedek.onclick=function(){ yedekAl(); };
  var btnOk=document.createElement('button');
  btnOk.className='ayar-btn yikici';
  btnOk.textContent='Evet, hepsini sil';
  var btnCancel=document.createElement('button');
  btnCancel.className='btn-ghost';
  btnCancel.textContent='Vazgeç';
  sh.appendChild(btnYedek);
  sh.appendChild(btnOk);
  sh.appendChild(btnCancel);
  m.appendChild(sh);
  document.body.appendChild(m);
  btnCancel.onclick=function(){m.remove();};
  m.onclick=function(e){if(e.target===m)m.remove();};
  btnOk.onclick=function(){
    TUM_LS_ANAHTARLAR.forEach(function(k){ try{localStorage.removeItem(k);}catch(e){} });
    txData=[]; kurData={}; taxExtra={}; prices={}; tickerNotes={};
    dayChange={}; vergiOverride={}; yufeData={}; cashData=[]; tickerNames={};
    priceHist={}; priceHistMeta={}; priceUpdatedAt=null;
    setOwnerFilter(null);
    m.remove();
    renderPortfolio();
  };
}


// ─── TIME WEIGHTED RETURN (Modified Dietz) ───────────────────────

// ─── METRİKLER ───────────────────────
// ─── ANALIZ (portfoy ekraninin acilir bolumu) ─────────────────────────
// Eski Metrik sekmesinin icerigi. Varsayilan kapali; durum hatirlanir.
var analizAcik=false;
try{ analizAcik = localStorage.getItem(LS_ANALIZ_ACIK)==='1'; }catch(e){}

function analizAcKapa(){
  analizAcik=!analizAcik;
  try{ localStorage.setItem(LS_ANALIZ_ACIK, analizAcik?'1':'0'); }catch(e){}
  analizDurumuUygula();
  if(analizAcik) renderAnaliz();
}
function analizDurumuUygula(){
  var b=document.getElementById('analizBaslik');
  var i=document.getElementById('analizIcerik');
  if(b) b.setAttribute('aria-expanded', analizAcik?'true':'false');
  if(i) i.hidden=!analizAcik;
}

function renderAnaliz(){
  var kutu=document.getElementById('analizIcerik');
  if(!kutu || !analizAcik) return;

  var holdings = computeHoldings(curOwnerFilter);
  var totalMV  = holdings.reduce(function(s,h){return s+h.marketValue;},0);
  var totalCost= holdings.reduce(function(s,h){return s+h.costBasis;},0);

  if(!holdings.length){
    kutu.innerHTML='<div class="empty" style="padding:24px 0">Analiz için pozisyon yok</div>';
    return;
  }

  // Getiri tablosu — portfoy grafigiyle AYNI hesap (perfHesapla). Her satir:
  // zincirlenmis TWR yuzdesi + o donemin USD kazanci. Modified Dietz
  // (ortalama sermayeye gore getiri) karsilastirma icin ayri ve dogru adiyla
  // yazilir; TWR degildir.
  var gecmisVar = Object.keys(priceHist).length > 0;
  function donemSatiri(d){
    var r = perfHesapla(d.k);
    var ad = d.k==='ALL' ? 'Toplam getiri (başından beri)' : d.k==='YTD' ? 'YTD' : d.ad;
    if(!r || r.twr===null)
      return '<div class="an-satir"><div class="an-ad">'+escHtml(ad)+
        '<div class="an-alt">'+escHtml((r&&r.sebep)||'Veri yok')+'</div></div>'+
        '<div class="an-deger num" style="color:var(--label-3)">—</div></div>';
    var renk = r.twr>=0 ? 'var(--accent-green)' : 'var(--accent-red)';
    return '<div class="an-satir"><div class="an-ad">'+escHtml(ad)+
        '<div class="an-alt">'+escHtml(tarihAraligi(r.ilkGun, r.sonGun))+'</div>'+
        (r.dietz!==null ? '<div class="an-alt">Ort. sermayeye göre '+pdYuzde(r.dietz)+'</div>' : '')+'</div>'+
      '<div class="an-deger num" style="color:'+renk+'">'+pdYuzde(r.twr)+
        '<div class="an-alt num">'+pdTutar(r.kazanc)+'</div></div></div>';
  }

  // Gerceklesen K/Z: kapanmis satislar (kayitli alis lotlarina gore).
  var gerceklesen = null, eslesmeyen = [], atamaEtkisi = 0;
  try {
    gerceklesen = gerceklesenKZ(curOwnerFilter);
    var _pi = performansIslemleri(curOwnerFilter, priceHist);
    eslesmeyen = _pi.eslesmeyen;
    atamaEtkisi = _pi.atamalar.reduce(function(t, x){ return t + x.etki; }, 0);
  } catch(e){}

  // Yogunlasma: Herfindahl-Hirschman endeksi
  var paylar=holdings.map(function(h){ return totalMV>0?h.marketValue/totalMV:0; });
  var hhiPct=paylar.reduce(function(s,w){ return s+w*w; },0)*100;
  var enBuyukPay=paylar.length?Math.max.apply(null,paylar)*100:0;
  var enBuyuk=holdings.reduce(function(a,b){ return a.marketValue>b.marketValue?a:b; });
  var secMap={};
  holdings.forEach(function(h){ secMap[h.sector]=(secMap[h.sector]||0)+h.marketValue; });
  var sektorSayi=Object.keys(secMap).length;
  var enBuyukSekPay=totalMV>0?Math.max.apply(null,Object.keys(secMap).map(function(k){return secMap[k]/totalMV*100;})):0;

  var riskEtiket, riskRenk;
  if(hhiPct>20){ riskEtiket='Yüksek yoğunlaşma'; riskRenk='var(--rose)'; }
  else if(hhiPct>10){ riskEtiket='Orta yoğunlaşma'; riskRenk='var(--amber)'; }
  else { riskEtiket='İyi çeşitlendirilmiş'; riskRenk='var(--emerald)'; }

  var kazanan=holdings.filter(function(h){ return h.unrealizedPnl>0; });
  var kaybeden=holdings.filter(function(h){ return h.unrealizedPnl<0; });
  var sirali=holdings.slice().sort(function(a,b){ return b.unrealizedPct-a.unrealizedPct; });
  var enIyi=sirali.slice(0,3);
  var enKotu=sirali.slice(-3).reverse().filter(function(h){ return h.unrealizedPnl<0; });
  var ccFirsat=holdings.filter(function(h){ return h.qty>=100; });

  function satir(ad, deger, renk, alt){
    return '<div class="an-satir">'+
      '<div class="an-ad">'+escHtml(ad)+(alt?'<div class="an-alt">'+alt+'</div>':'')+'</div>'+
      '<div class="an-deger num" style="color:'+(renk||'var(--label-1)')+'">'+deger+'</div>'+
    '</div>';
  }
  function perfSatir(h, renk){
    return '<div class="an-satir">'+
      '<div class="an-ad">'+h.ticker+
        '<div class="an-alt">'+fmt$(h.avgCost)+' → '+fmt$(h.currentPrice)+'</div></div>'+
      '<div class="an-deger num" style="color:'+renk+'">'+
        (h.unrealizedPct>=0?'+':'')+h.unrealizedPct.toFixed(2)+'%'+
        '<div class="an-alt num">'+(h.unrealizedPnl>=0?'+':'')+fmt$(h.unrealizedPnl)+'</div>'+
      '</div>'+
    '</div>';
  }

  var toplamPnl=totalMV-totalCost;
  var toplamPct=totalCost>0?toplamPnl/totalCost*100:0;
  var kazanmaOrani=holdings.length?(kazanan.length/holdings.length*100):0;
  var renkK=function(v){ return v>=0?'var(--accent-green)':'var(--accent-red)'; };

  kutu.innerHTML=
    '<div class="an-grup">'+
      '<div class="an-baslik">Getiri — zaman ağırlıklı (TWR)</div>'+
      (gecmisVar
        ? PERF_DONEMLER.map(donemSatiri).join('')+
          '<div class="an-not">TWR, günlük getirileri zincirler; alım ve satımlar sermaye girişi/çıkışı sayılır, yani getiriyi şişirmez. '+
          'Opsiyon atamaları o günkü kapanış fiyatından girer. Hisse portföyüdür; nakit, prim ve temettü hariç. USD tutarı o dönemin kazancıdır; yüzde farklı olabilir çünkü sermaye dönem içinde değişti.</div>'
        // Gecmis seri olmadan donemsel getiri hesaplanamaz; ayni gerekceyi
        // tekrarlamak yerine indirmeyi tek dokunusla teklif ediyoruz.
        : '<div class="an-not" style="margin-top:0">Dönemsel getiri için geçmiş kapanış fiyatları gerekiyor.</div>'+
          '<button class="ayar-btn" onclick="perfGecmisiCek()">Geçmiş fiyatları indir</button>')+
    '</div>'+

    '<div class="an-grup">'+
      '<div class="an-baslik">Kâr / zarar</div>'+
      satir('Gerçekleşmemiş K/Z',pdYuzde(toplamPct),renkK(toplamPnl),
            pdTutar(toplamPnl)+' · açık pozisyonlar, maliyete göre')+
      (gerceklesen!==null
        ? satir('Gerçekleşen K/Z',pdTutar(gerceklesen),renkK(gerceklesen),
            'Kapanmış satışlar (FIFO / seçilen lot), komisyon dahil')+
          satir('Toplam K/Z',pdTutar(gerceklesen+toplamPnl),renkK(gerceklesen+toplamPnl),
            'Gerçekleşen + gerçekleşmemiş')+
          (Math.round(atamaEtkisi)!==0
            ? satir('Opsiyon atama etkisi',pdTutar(atamaEtkisi),renkK(atamaEtkisi),
                'Strike ile o günkü kapanış farkı; Toplam K/Z içinde, TWR dışında. Alınan primler hariç')
            : '')+
          (eslesmeyen.length
            ? '<div class="an-not">Alış kaydı olmayan satışlar K/Z ve getiriye katılmadı: '+
              escHtml(eslesmeyenOzet(eslesmeyen))+' ('+fmt$(eslesmeyen.reduce(function(t,x){return t+x.tutar;},0))+
              ' hasılat). Alışları İşlemler ekranından girerseniz hesaba katılır.</div>'
            : '')
        : '')+
      satir('Kazanan / kaybeden',kazanan.length+' / '+kaybeden.length,null,
            'Kazanma oranı %'+kazanmaOrani.toFixed(0))+
      satir('Ortalama pozisyon',fmt$(totalMV/holdings.length),null,
            holdings.length+' pozisyon · '+sektorSayi+' sektör')+
    '</div>'+

    '<div class="an-grup">'+
      '<div class="an-baslik">Risk <span class="an-rozet" style="color:'+riskRenk+'">'+riskEtiket+'</span></div>'+
      satir('Yoğunlaşma (HHI)','%'+hhiPct.toFixed(1),riskRenk,
            '%10 altı iyi, %10-20 orta, %20 üstü riskli')+
      satir('En büyük pozisyon','%'+enBuyukPay.toFixed(1),
            enBuyukPay>25?'var(--rose)':enBuyukPay>15?'var(--amber)':'var(--emerald)',
            enBuyuk.ticker+' · '+fmt$(enBuyuk.marketValue))+
      satir('Sektör çeşitliliği',sektorSayi+' sektör',
            sektorSayi>=4?'var(--emerald)':'var(--amber)',
            'En büyük sektör %'+enBuyukSekPay.toFixed(1))+
    '</div>'+

    '<div class="an-grup">'+
      '<div class="an-baslik">En iyi performans</div>'+
      enIyi.map(function(h){ return perfSatir(h, h.unrealizedPnl>=0?'var(--emerald)':'var(--rose)'); }).join('')+
    '</div>'+

    (enKotu.length?
    '<div class="an-grup">'+
      '<div class="an-baslik">En kötü performans</div>'+
      enKotu.map(function(h){ return perfSatir(h,'var(--rose)'); }).join('')+
    '</div>':'')+

    (ccFirsat.length?
    '<div class="an-grup">'+
      '<div class="an-baslik">Covered call yazılabilir</div>'+
      ccFirsat.map(function(h){
        return satir(h.ticker, Math.floor(h.qty/100)+' kontrat','var(--violet)',
          fmtQty(h.qty)+' adet · '+fmt$(h.marketValue));
      }).join('')+
    '</div>':'');
}

// ─── IBKR IMPORT ─────────────────────
var IBKR_POSITIONS = [{"ticker":"DPRO","qty":311,"avgCost":9.7217,"currentPrice":6.41,"sector":"Teknoloji"},{"ticker":"LPTH","qty":200,"avgCost":10.48,"currentPrice":11.0,"sector":"Teknoloji"},{"ticker":"LUNR","qty":146,"avgCost":20.45,"currentPrice":17.69,"sector":"Havacilik"},{"ticker":"SERV","qty":230,"avgCost":13.0111,"currentPrice":9.85,"sector":"Teknoloji"},{"ticker":"SEZL","qty":15,"avgCost":68.06,"currentPrice":66.8,"sector":"Teknoloji"},{"ticker":"CCJ","qty":25,"avgCost":117.477,"currentPrice":110.31,"sector":"Enerji"},{"ticker":"CEG","qty":9,"avgCost":314.0,"currentPrice":305.58,"sector":"Enerji"},{"ticker":"ETN","qty":9,"avgCost":346.865,"currentPrice":361.04,"sector":"Sanayi"},{"ticker":"FLY","qty":32,"avgCost":23.79,"currentPrice":23.93,"sector":"Havacilik"},{"ticker":"INTC","qty":62,"avgCost":48.345,"currentPrice":45.76,"sector":"Teknoloji"},{"ticker":"LITE","qty":1,"avgCost":640.54,"currentPrice":624.84,"sector":"Teknoloji"},{"ticker":"MU","qty":60,"avgCost":279.1779,"currentPrice":441.8,"sector":"Teknoloji"},{"ticker":"ONDS","qty":330,"avgCost":12.1586,"currentPrice":10.53,"sector":"Teknoloji"},{"ticker":"PATH","qty":200,"avgCost":14.0,"currentPrice":11.57,"sector":"Yazilim"},{"ticker":"SGOV","qty":81,"avgCost":100.475,"currentPrice":100.52,"sector":"Tahvil ETF"},{"ticker":"SHOP","qty":100,"avgCost":145.0,"currentPrice":126.58,"sector":"E-Ticaret"},{"ticker":"SOFI","qty":500,"avgCost":28.0,"currentPrice":17.63,"sector":"Fintech"},{"ticker":"VRT","qty":3,"avgCost":260.88,"currentPrice":264.74,"sector":"Teknoloji"}];

function ibkrImport(){
  var m=document.createElement('div');
  m.className='overlay';
  var sh=document.createElement('div');
  sh.className='sheet';
  sh.style.textAlign='center';
  sh.innerHTML='<div class="sheet-handle"></div>'+
    '<div style="font-size:32px;margin-bottom:12px">📊</div>'+
    '<div class="sheet-title" style="text-align:center">IBKR Pozisyonlarini Yukle</div>'+
    '<div style="font-size:13px;color:var(--ink2);margin-bottom:8px;line-height:1.6;text-align:left">'+
      'PDF statement\'dan <strong>14 hisse</strong> bulundu (13 Mar 2026):'+
    '</div>'+
    '<div style="background:var(--fill);border-radius:10px;padding:10px;margin-bottom:16px;max-height:200px;overflow-y:auto;text-align:left">'+
    IBKR_POSITIONS.map(function(p){
      var pnl=(p.currentPrice-p.avgCost)*p.qty;
      var c=pnl>=0?'var(--emerald)':'var(--rose)';
      return '<div style="display:flex;justify-content:space-between;align-items:center;padding:5px 2px;border-bottom:1px solid var(--rim)">'+
        '<span style="font-size:12px;font-weight:700;color:var(--ink)">'+p.ticker+'</span>'+
        '<span style="font-size:11px;color:var(--ink2)">'+p.qty+' adet</span>'+
        '<span style="font-size:11px;font-weight:700;color:'+c+'">'+(pnl>=0?'+':'')+fmt$(pnl)+'</span>'+
      '</div>';
    }).join('')+
    '</div>'+
    '<div style="font-size:11px;color:var(--ink3);margin-bottom:16px;text-align:left">Mevcut veriler silinecek ve IBKR verileri yuklenecek.</div>';
  var btnOk=document.createElement('button');
  btnOk.className='btn-buy';
  btnOk.textContent='Yukle ('+IBKR_POSITIONS.length+' pozisyon)';
  var btnCancel=document.createElement('button');
  btnCancel.className='btn-ghost';
  btnCancel.textContent='Iptal';
  sh.appendChild(btnOk);
  sh.appendChild(btnCancel);
  m.appendChild(sh);
  document.body.appendChild(m);
  btnCancel.onclick=function(){m.remove();};
  m.onclick=function(e){if(e.target===m)m.remove();};
  btnOk.onclick=function(){
    // Clear existing
    txData=[]; prices={};
    // Convert IBKR positions to buy transactions
    IBKR_POSITIONS.forEach(function(p,i){
      var tx={
        id:1000+i,
        ticker:p.ticker,
        sector:p.sector,
        side:'buy',
        qty:p.qty,
        price:p.avgCost,
        komisyon:1.00,
        date:'2026-03-13',
        note:'IBKR import'
      };
      txData.push(tx);
      prices[p.ticker]=p.currentPrice;
    });
    saveTx(); savePrices();
    m.remove();
    renderPortfolio();
    alert('Yuklendi: ' + IBKR_POSITIONS.length + ' pozisyon');
  };
}

// ─── INIT ─────────────────────────────
var _d=new Date(); document.getElementById('todayDate').textContent=_d.getDate()+' '+['Ocak','Şubat','Mart','Nisan','Mayıs','Haziran','Temmuz','Ağustos','Eylül','Ekim','Kasım','Aralık'][_d.getMonth()]+' '+_d.getFullYear();
// Chart.js CDN'den gelir; yuklenemezse (CDN kesintisi, ucak modu) uygulamanin
// geri kalani calismaya devam etmeli — grafik olmadan da portfoy okunabilir.
// ═══════════════════════════════════════
// PERFORMANS GRAFIGI (Faz 3)
// ═══════════════════════════════════════
// Seri hisse bazlidir: nakit ve opsiyon bu uygulamada tutulmaz.
var PERF_DONEMLER = [
  {k:'1H',  ad:'1H'},
  {k:'1A',  ad:'1A'},
  {k:'3A',  ad:'3A'},
  {k:'6A',  ad:'6A'},
  {k:'YTD', ad:'YTD'},
  {k:'1Y',  ad:'1Y'},
  {k:'ALL', ad:'Tümü'}
];
var LS_PERF_DONEM = 'portfolio_perf_range_v1';
var perfDonem = 'YTD';
try {
  var _pd=localStorage.getItem(LS_PERF_DONEM);
  if(_pd && PERF_DONEMLER.some(function(x){ return x.k===_pd; })) perfDonem=_pd;
} catch(e){}
var perfChartInst = null;
var _perfCekiliyor = false;
var _perfOnbellek = {};

// Onbellekte hangi semboller eksik?
function perfEksikSemboller(){
  return tumSemboller(curOwnerFilter).filter(function(tk){
    var s=priceHist[tk];
    return !s || !Object.keys(s).length;
  });
}

// Bir donemin sonucu. Grafik, baslik, hero YTD ve Analiz HEP bu fonksiyondan
// okur: sayilar ayni donemden ve ayni yontemden gelir (zincirlenmis TWR).
// Seri yoksa null.
function perfHesapla(kod){
  if(!Object.keys(priceHist).length) return null;
  var an = kod+'|'+(curOwnerFilter||'');
  if(_perfOnbellek[an] !== undefined) return _perfOnbellek[an];
  var r = null;
  try{
    var bugun = yerelBugun();
    var bas = donemBaslangici(kod, bugun, curOwnerFilter);
    if(bas){
      var son = perfSonGunu(bugun, curOwnerFilter, priceHist);
      r = computePerformans(bas, son, curOwnerFilter, priceHist);
      r.kod = kod; r.istenenBas = bas;
    }
  } catch(e){ r = null; }
  _perfOnbellek[an] = r;
  return r;
}

var _AY_KISA = ['Oca','Şub','Mar','Nis','May','Haz','Tem','Ağu','Eyl','Eki','Kas','Ara'];
function gunKisa(str, yilla){
  var p=str.split('-');
  return parseInt(p[2],10)+' '+_AY_KISA[parseInt(p[1],10)-1]+(yilla?' '+p[0]:'');
}
function tarihAraligi(a, b){
  var ayniYil = a.slice(0,4)===b.slice(0,4);
  return gunKisa(a, !ayniYil)+' – '+gunKisa(b, true);
}

function perfDonemSec(k){
  perfDonem = k;
  try{ localStorage.setItem(LS_PERF_DONEM, k); }catch(e){}
  perfCiz();
}

// Gecmis fiyatlari cek. Sembol basina bir istek; Vercel'de calisir,
// GitHub Pages'te sunucusuz fonksiyon olmadigi icin calismaz.
// Fiyat guncellemesinden sonra cagrilir: gecmis daha once indirildiyse
// yalniz eskiyen veya yeni eklenen sembolleri tazeler.
function perfGecmisiTazele(){
  if(!Object.keys(priceHist).length) return;
  var l = gecmisiYenilenecekler(new Date(), priceHist, priceHistMeta);
  if(l.length) perfGecmisiCek(l);
}

function perfGecmisiCek(liste){
  if(_perfCekiliyor) return;
  var eksik = Array.isArray(liste) ? liste : perfEksikSemboller();
  if(!eksik.length){ perfCiz(); return; }
  _perfCekiliyor = true;
  perfDurum('Geçmiş fiyatlar indiriliyor… (0/'+eksik.length+')');

  var bitti=0, basarili=0, hatalar=[];
  var sirada = eksik.slice();

  function sonraki(){
    if(!sirada.length){
      _perfCekiliyor = false;
      savePriceHist();
      if(basarili || Array.isArray(liste)) renderPortfolio();
      else perfDurum('Geçmiş fiyat alınamadı' + (hatalar[0] ? ' — '+hatalar[0] : ''), true);
      return;
    }
    var tk = sirada.shift();
    fetch(PROXY_BASE+'/api/quote?symbol='+encodeURIComponent(tk)+'&history=1&range=2y&interval=1d&k='+sonTamamKapanis(new Date()))
      .then(function(r){ return r.ok ? r.json() : r.json().then(function(j){ throw new Error(j.error||('HTTP '+r.status)); }); })
      .then(function(j){
        if(j && j.gun && Object.keys(j.gun).length){
          var simdi = new Date();
          var yeni = seansIciGunuAt(j.gun, simdi), eski = priceHist[tk] || {};
          // 2 yillik pencerenin disinda kalan eski gunler silinmesin; olcek
          // degismisse (bolunme) eski seri tasinmaz.
          var ilk = Object.keys(yeni).sort()[0];
          if(ilk && eski[ilk] && Math.abs(eski[ilk]/yeni[ilk]-1) < 0.01)
            Object.keys(eski).forEach(function(g){ if(g < ilk) yeni[g] = eski[g]; });
          if(!ilk) throw new Error('veri yok');
          priceHist[tk]=yeni;
          priceHistMeta[tk]={cekildi:simdi.toISOString(), gun:Object.keys(yeni).length};
          basarili++;
        } else { hatalar.push(tk+': veri yok'); }
      })
      .catch(function(e){
        hatalar.push(tk+': '+e.message);
        var m = priceHistMeta[tk] || {};
        m.deneme = new Date().toISOString();
        priceHistMeta[tk] = m;
      })
      .then(function(){
        bitti++;
        perfDurum('Geçmiş fiyatlar indiriliyor… ('+bitti+'/'+eksik.length+')');
        if(bitti % 5 === 0) savePriceHist();
        sonraki();
      });
  }
  sonraki();
}

function perfDurum(metin, hata){
  var w=document.getElementById('perfSub');
  if(w){ w.textContent=metin; w.style.color = hata ? 'var(--accent-red)' : ''; }
}

function perfRangesCiz(){
  var w=document.getElementById('perfRanges');
  if(!w) return;
  w.innerHTML = PERF_DONEMLER.map(function(d){
    return '<button class="pf-range" aria-pressed="'+(d.k===perfDonem?'true':'false')+'" '+
      'onclick="perfDonemSec(\'' + d.k + '\')">'+escHtml(d.ad)+'</button>';
  }).join('');
}

function perfBaslik(kod){
  return kod==='ALL' ? 'Toplam getiri' : kod==='YTD' ? 'YTD getirisi'
       : (PERF_DONEMLER.filter(function(x){return x.k===kod;})[0]||{ad:kod}).ad+' getirisi';
}

// Baslikta gosterilen sayi: varsayilan donemin sonu; grafikte gezinince
// o gunun kumulatif degeri. Etiket ile grafik ayni diziden okunur.
function perfOkuma(n, r){
  var v=document.getElementById('perfDeger'), k=document.getElementById('perfKazanc'),
      t=document.getElementById('perfTarih');
  if(!v) return;
  var sinif = n.twr>=0 ? 'pd-pos' : 'pd-neg';
  v.className='pd-perf-v num '+sinif;
  v.textContent=pdYuzde(n.twr);
  if(k){ k.className='pd-perf-s num '+sinif; k.textContent=pdTutar(n.kazanc); }
  if(t){
    t.textContent = (n.d===r.sonGun) ? tarihAraligi(r.ilkGun, r.sonGun) : gunKisa(n.d, true);
  }
}

function perfOkumaYok(){
  var v=document.getElementById('perfDeger'), k=document.getElementById('perfKazanc'),
      t=document.getElementById('perfTarih');
  if(v){ v.className='pd-perf-v num'; v.textContent='—'; }
  if(k) k.textContent='';
  if(t) t.textContent='';
}

// Sifir cizgisi (cok soluk) ve gezinirken dikey kilavuz.
var perfEklenti = {
  id:'perfKilavuz',
  afterDatasetsDraw:function(ch){
    var yS=ch.scales.y, a=ch.chartArea, c=ch.ctx;
    var s=getComputedStyle(document.documentElement).getPropertyValue('--separator-strong').trim() || 'rgba(128,128,128,.4)';
    var y0=yS.getPixelForValue(0);
    if(y0>=a.top && y0<=a.bottom){
      c.save(); c.strokeStyle=s; c.lineWidth=1; c.setLineDash([2,4]);
      c.beginPath(); c.moveTo(a.left,y0); c.lineTo(a.right,y0); c.stroke(); c.restore();
    }
    var act=ch.getActiveElements();
    if(act && act.length){
      var x=act[0].element.x;
      c.save(); c.strokeStyle=s; c.lineWidth=1;
      c.beginPath(); c.moveTo(x,a.top); c.lineTo(x,a.bottom); c.stroke(); c.restore();
    }
  }
};

function eslesmeyenOzet(l){
  var m = {};
  l.forEach(function(x){ m[x.ticker] = (m[x.ticker]||0) + x.adet; });
  return Object.keys(m).map(function(t){ return fmtQty(m[t])+' '+t; }).join(', ');
}

function perfCiz(){
  perfRangesCiz();
  var wrap=document.querySelector('.pf-chart');
  var cv=document.getElementById('perfChart');
  if(!wrap || !cv) return;

  if(perfChartInst){ perfChartInst.destroy(); perfChartInst=null; }

  var baslikEl=document.getElementById('perfRangeLbl');
  if(baslikEl) baslikEl.innerHTML=escHtml(perfBaslik(perfDonem))+' <small>(TWR)</small>';

  function bosMesaj(html){
    cv.style.display='none';
    var eski=wrap.querySelector('.pf-chart-bos');
    if(eski) eski.remove();
    var d=document.createElement('div');
    d.className='pf-chart-bos';
    d.innerHTML=html;
    wrap.appendChild(d);
    perfOkumaYok();
  }
  function tuvaliGoster(){
    var eski=wrap.querySelector('.pf-chart-bos');
    if(eski) eski.remove();
    cv.style.display='';
  }

  if(!Object.keys(priceHist).length){
    bosMesaj('Performans grafiği için geçmiş fiyatlar gerekiyor.<br>'+
      '<button class="pf-link" onclick="perfGecmisiCek()" style="font-size:14px;margin-top:8px">Geçmiş fiyatları indir</button>');
    perfDurum('Henüz indirilmedi');
    return;
  }
  if(typeof Chart === 'undefined'){
    bosMesaj('Grafik kütüphanesi yüklenemedi.<br>Portföyün geri kalanı çalışıyor.');
    return;
  }

  var r = perfHesapla(perfDonem);
  if(!r || r.twr===null){
    bosMesaj(escHtml((r && r.sebep) || 'Bu dönem için veri yok.'));
    perfDurum('');
    return;
  }

  tuvaliGoster();
  var pos = temaTokeni('--accent-green','#30D158'), neg = temaTokeni('--accent-red','#FF453A');
  function alfa(renk, a){ return /^#[0-9a-fA-F]{6}$/.test(renk) ? renk+a : renk; }

  var nok = r.noktalar;
  var degerler = nok.map(function(n){ return n.twr; });
  var mn = Math.min.apply(null, degerler.concat([0])), mx = Math.max.apply(null, degerler.concat([0]));
  var bosluk = (mx-mn)*0.10 || 1;

  var ctx=cv.getContext('2d');
  perfChartInst=new Chart(ctx,{
    type:'line',
    data:{
      labels:nok.map(function(n){return n.d;}),
      datasets:[{
        data:degerler,
        borderWidth:1.5,
        borderColor:r.twr>=0?pos:neg,
        segment:{ borderColor:function(c){ return (c.p0.parsed.y+c.p1.parsed.y)/2>=0 ? pos : neg; } },
        fill:{ target:'origin', above:alfa(pos,'1A'), below:alfa(neg,'1A') },
        pointRadius:0, pointHoverRadius:3.5, pointHitRadius:30,
        pointHoverBackgroundColor:r.twr>=0?pos:neg,
        cubicInterpolationMode:'monotone', tension:0
      }]
    },
    plugins:[perfEklenti],
    options:{
      responsive:true, maintainAspectRatio:false, animation:false,
      layout:{padding:{top:4,bottom:2}},
      interaction:{mode:'index', intersect:false},
      onHover:function(e, aktif){
        if(aktif && aktif.length) perfOkuma(nok[aktif[0].index], r);
      },
      plugins:{ legend:{display:false}, tooltip:{enabled:false} },
      scales:{
        x:{display:false},
        y:{display:false, min:mn-bosluk, max:mx+bosluk}
      }
    }
  });
  function sifirla(){
    if(!perfChartInst) return;
    perfChartInst.setActiveElements([]);
    perfChartInst.update('none');
    perfOkuma(nok[nok.length-1], r);
  }
  cv.onmouseleave = sifirla;
  cv.ontouchend = sifirla;
  cv.ontouchcancel = sifirla;
  perfOkuma(nok[nok.length-1], r);

  // Alt not: ne zaman basladi, hangi semboller piyasa fiyatiyla degil
  // islem fiyatiyla degerlendi, kac gun cizilemedi.
  var parca = [];
  if(r.ilkGun > r.istenenBas && gunFarki(r.istenenBas, r.ilkGun) > 4)
    parca.push('Veri '+gunKisa(r.ilkGun,true)+' tarihinde başlıyor');
  if(r.yedek && r.yedek.length)
    parca.push(r.yedek.map(function(u){return u.ticker;}).join(', ')+
      ': güvenilir geçmiş fiyat yok, son işlem fiyatıyla değerlendi');
  if(r.eslesmeyen && r.eslesmeyen.length)
    parca.push('Alış kaydı olmayan satışlar hariç ('+eslesmeyenOzet(r.eslesmeyen)+')');
  if(r.atlananGun) parca.push(r.atlananGun+' gün çizilemedi');
  if(r.kazanc!==0 && (r.twr<0)!==(r.kazanc<0))
    parca.push('Yüzde ile tutarın işareti farklı: sermaye dönem içinde çok değişti, TWR her günü eşit ağırlıkla sayar');
  if(r.dietz!==null && Math.abs(r.dietz - r.twr) > 0.005)
    parca.push('Ortalama sermayeye göre '+pdYuzde(r.dietz));
  perfDurum(parca.length ? parca.join(' · ') : 'Hisse portföyü; nakit hariç');
}

// Kisi secimini sirayla degistirir (chip'e dokununca).
function kisiDongu(){
  var sira=[null,'eda','mustafa'];
  var i=sira.indexOf(curOwnerFilter);
  setOwnerFilter(sira[(i+1)%sira.length]);
  renderPortfolio();
}

// Grafik renkleri de temadan okunur; sabit yazilirsa koyu temada eksen
// yazilari zeminle ayni tona duser ve gorunmez olur.
function temaTokeni(ad, yedek){
  try {
    var v = getComputedStyle(document.documentElement).getPropertyValue(ad).trim();
    return v || yedek;
  } catch(e){ return yedek; }
}
function chartTemasiniUygula(){
  if (typeof Chart === 'undefined') return;
  Chart.defaults.color = temaTokeni('--label-2', '#64748B');
  Chart.defaults.borderColor = temaTokeni('--separator', 'rgba(60,60,67,0.12)');
  Chart.defaults.font.family = temaTokeni('--font-text', 'system-ui, sans-serif');
}
chartTemasiniUygula();

// Tema degisince grafikleri ve halka kenarligini yeniden ciz.
window.onThemeChange = function(){
  chartTemasiniUygula();
  try {
    if (typeof renderPortfolio === 'function') renderPortfolio();
  } catch(e){}
};

// Onceki surumlerde seans ortasinda inmis seriler "kapanis" diye saklanmisti.
Object.keys(priceHist).forEach(function(tk){
  var m = priceHistMeta[tk];
  if(m && m.cekildi) priceHist[tk] = seansIciGunuAt(priceHist[tk], new Date(m.cekildi));
});

renderPortfolio();
// Auto-refresh prices on load
fetchAllPrices();
