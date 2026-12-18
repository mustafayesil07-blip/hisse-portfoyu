// IBKR hesap ozetlerinden alinan dis para hareketleri (yatirma / cekme).
//
// KAYNAK: 1 Ocak – 11 Aralik 2026 Activity Statement, "Deposits & Withdrawals"
// bolumu. Tutarlar statement'taki gibi TRY'dir; USD karsiligi o gunun TCMB
// doviz alis kuruyla TUREVDIR (cfUsd), ayrica saklanmaz — tek dogruluk kaynagi
// kur tablosudur.
//
// NEDEN ONEMLI: Bunlar ic yer degistirme degil, DIS akistir. Hisse alim/satimi
// portfoyun icinde para kaydirir; yatirma/cekme ise portfoyun buyuklugunu
// degistirir. Zaman agirlikli getiri (TWR) yalnizca bu satirlarla dogru
// hesaplanabilir; alim/satimi nakit akisi sayan hesap yanlis sonuc verir.
//
// DOGRULAMA: TRY toplamlari statement'in kendi Total satiriyla birebir ayni
// (Eda -1.135.713,04 ₺ / Mustafa 6.795.209,00 ₺). USD toplamlari statement'in
// "Total in USD" satirindan %0,3–0,8 sapar; cunku IBKR transferi kendi anlik
// kuruyla, bu uygulama TCMB resmi doviz alis kuruyla cevirir.
//
// 2026-08-06'daki esit tutarli yatirma + cekme cifti statement'ta oldugu gibi
// iki ayri satir olarak durur (ters cevrilmis transfer); net etkisi sifirdir.
var IBKR_SEED_CASH = [
  {id:'cf-eda-001', owner:'eda',     date:'2026-05-14', tryAmount:  500000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-eda-002', owner:'eda',     date:'2026-05-18', tryAmount:  497000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-eda-003', owner:'eda',     date:'2026-05-22', tryAmount:  499750.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-eda-004', owner:'eda',     date:'2026-05-22', tryAmount: 1474750.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-eda-005', owner:'eda',     date:'2026-08-06', tryAmount: 1665029.63, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-eda-006', owner:'eda',     date:'2026-08-06', tryAmount:-1665029.63, type:'withdrawal', desc:'Disbursement (ters cevrilen transfer)'},
  {id:'cf-eda-007', owner:'eda',     date:'2026-08-10', tryAmount:-1000000.00, type:'withdrawal', desc:'Disbursement'},
  {id:'cf-eda-008', owner:'eda',     date:'2026-08-12', tryAmount: -664909.63, type:'withdrawal', desc:'Disbursement'},
  {id:'cf-eda-009', owner:'eda',     date:'2026-09-25', tryAmount:-2442303.41, type:'withdrawal', desc:'Disbursement'},

  {id:'cf-mus-001', owner:'mustafa', date:'2026-01-23', tryAmount:  260400.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-002', owner:'mustafa', date:'2026-04-02', tryAmount:   10000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-003', owner:'mustafa', date:'2026-07-28', tryAmount: 2000000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-004', owner:'mustafa', date:'2026-07-28', tryAmount:  400000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-005', owner:'mustafa', date:'2026-08-11', tryAmount: 1000000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-006', owner:'mustafa', date:'2026-08-12', tryAmount:  664809.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-007', owner:'mustafa', date:'2026-09-24', tryAmount:  200000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-008', owner:'mustafa', date:'2026-09-25', tryAmount: 2000000.00, type:'deposit',    desc:'Electronic Fund Transfer'},
  {id:'cf-mus-009', owner:'mustafa', date:'2026-09-28', tryAmount:  260000.00, type:'deposit',    desc:'Electronic Fund Transfer'}
];
