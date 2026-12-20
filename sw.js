const CACHE = 'portfoy-v26';

// Scope-relative — GitHub Pages /hisse-portfoyu/ veya root'ta doğru çalışır.
// Faz 1'de tek dosya bolundugu icin uçak modunda tüm parçalar gerekli.
const CORE = [
  './',
  './assets/app.css','./assets/chart.umd.js',
  './data/market-data.js',
  './data/seed.js','./data/cashflow.js',
  './src/theme.js','./src/boot.js',
  './src/store.js',
  './src/calc.js',
  './src/ui.js',
  './manifest.json',
  './icon-192.png','./icon-512.png',
];

self.addEventListener('install', function(e) {
  e.waitUntil(
    caches.open(CACHE).then(function(c) {
      // addAll atomiktir: tek dosya 404 verirse hicbiri onbellege girmez.
      // Bu yuzden her parca ayri ayri denenir, basarisiz olan digerlerini dusurmez.
      return Promise.all(CORE.map(function(u){
        return c.add(u).catch(function(){});
      }));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', function(e) {
  e.waitUntil(caches.keys().then(function(keys) {
    return Promise.all(
      keys.filter(function(k){ return k !== CACHE; })
          .map(function(k){ return caches.delete(k); })
    );
  }));
  self.clients.claim();
});

self.addEventListener('fetch', function(e) {
  if (e.request.method !== 'GET') return;
  var url = new URL(e.request.url);

  // Dış hostname isteklerini geç — proxy'ye bırak
  if (url.hostname !== self.location.hostname) return;
  // /api/ isteklerini asla cache'leme
  if (url.pathname.startsWith('/api/')) return;

  // ── Navigasyon (HTML sayfa) → Network-first ──────────────────────────
  // Online: her zaman en güncel index.html çekilir ve cache güncellenir
  // Offline: önceki başarılı ziyarette kaydedilmiş cache döner
  if (e.request.mode === 'navigate') {
    e.respondWith(
      fetch(e.request).then(function(r) {
        if (r && r.status === 200) {
          var cl = r.clone();
          caches.open(CACHE).then(function(c) { c.put(e.request, cl); });
        }
        return r;
      }).catch(function() {
        // Önce tam URL'yi dene, bulamazsan scope root'unu dene
        return caches.match(e.request).then(function(cached) {
          if (cached) return cached;
          return caches.match(self.registration.scope)
              || caches.match(self.registration.scope + 'index.html');
        });
      })
    );
    return;
  }

  // ── Diğer statik dosyalar → Cache-first ──────────────────────────────
  e.respondWith(
    caches.match(e.request).then(function(cached) {
      if (cached) return cached;
      return fetch(e.request).then(function(r) {
        if (r && r.status === 200) {
          var cl = r.clone();
          caches.open(CACHE).then(function(c) { c.put(e.request, cl); });
        }
        return r;
      }).catch(function() {});
    })
  );
});
