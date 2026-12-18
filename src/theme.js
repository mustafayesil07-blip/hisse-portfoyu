// Tema motoru — Faz 2.
//
// Uc secenek: 'system' (varsayilan), 'light', 'dark'. Secim localStorage'da
// saklanir. BU DOSYA <head> ICINDE, CSS'TEN ONCE YUKLENIR: data-theme
// ozniteligi ilk boyamadan once konur, yoksa koyu temada acilista bir kare
// beyaz parlama olur.
//
// 'system' secildiginde oznitelik HIC konmaz; karar CSS'teki
// prefers-color-scheme sorgusuna birakilir. Boylece kullanici telefonun
// temasini gun icinde degistirdiginde uygulama da aninda takip eder.
(function(){
  var LS_THEME = 'portfolio_theme_v1';

  function oku(){
    try {
      var v = localStorage.getItem(LS_THEME);
      if (v === 'light' || v === 'dark' || v === 'system') return v;
    } catch(e){}
    return 'system';
  }

  function etkinTema(secim){
    if (secim === 'light' || secim === 'dark') return secim;
    try {
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light';
    } catch(e){ return 'light'; }
  }

  function uygula(secim){
    var kok = document.documentElement;
    if (secim === 'system') kok.removeAttribute('data-theme');
    else kok.setAttribute('data-theme', secim);
    // Tarayici cubugu / durum cubugu rengi de temayla gitsin
    var renk = etkinTema(secim) === 'dark' ? '#000000' : '#F2F2F7';
    var m = document.querySelector('meta[name="theme-color"]');
    if (m) m.setAttribute('content', renk);
  }

  window.getTheme = oku;
  window.getEffectiveTheme = function(){ return etkinTema(oku()); };
  window.setTheme = function(secim){
    if (secim !== 'light' && secim !== 'dark') secim = 'system';
    try { localStorage.setItem(LS_THEME, secim); } catch(e){}
    uygula(secim);
    if (typeof window.onThemeChange === 'function') window.onThemeChange(secim);
  };

  uygula(oku());

  // Sistem temasi degisirse, kullanici 'system' secmisse takip et.
  try {
    var mq = window.matchMedia('(prefers-color-scheme: dark)');
    var dinleyici = function(){
      if (oku() === 'system') {
        uygula('system');
        if (typeof window.onThemeChange === 'function') window.onThemeChange('system');
      }
    };
    if (mq.addEventListener) mq.addEventListener('change', dinleyici);
    else if (mq.addListener) mq.addListener(dinleyici);
  } catch(e){}
})();
