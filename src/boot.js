// Bu dosya index.html'den Faz 1'de ayrildi. Icerik birebir tasindi.
// Service worker kaydi ve guncelleme dongusu.
window.APP_VERSION = '2026.12.18-11';
(function(){
  if(!('serviceWorker' in navigator)) return;

  // updateViaCache:'none' → tarayici sw.js'i kendi HTTP cache'inden vermez,
  // her zaman sunucudan taze ceker. Bu olmadan telefon yeni surumu hic gormuyor.
  navigator.serviceWorker.register('sw.js', {scope: './', updateViaCache: 'none'})
    .then(function(reg){
      reg.update();                                   // acilista guncelleme ara
      setInterval(function(){ reg.update(); }, 60000); // dakikada bir kontrol
      document.addEventListener('visibilitychange', function(){
        if(!document.hidden) reg.update();             // uygulamaya donunce kontrol
      });
    })
    .catch(function(){});

  // Yeni service worker devrali nca sayfayi bir kez yenile
  var reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', function(){
    if(reloaded) return;
    reloaded = true;
    location.reload();
  });
})();
