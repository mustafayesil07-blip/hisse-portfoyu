# Testler

Bagimlilik yok, Node'un kendi test kosucusu kullaniliyor.

```bash
node --test "test/*.test.mjs"
```

Kasitli olarak `package.json` eklenmedi: Vercel bu depoyu statik site
olarak dagitiyor ve bir `package.json` gorurse build adimi calistirmaya
calisir.

## Dosyalar

| Dosya | Islev |
|---|---|
| `harness.mjs` | `index.html` icindeki satir ici JS'i DOM olmadan `vm` icinde calistirir, hesaplama fonksiyonlarini acar |
| `make-golden.mjs` | Mevcut ciktilari `golden/baseline.json` dosyasina yazar |
| `golden/baseline.json` | Faz 0 referans ciktisi — yeniden tasarim bunlari degistirmemeli |
| `calc.test.mjs` | Altin dosya regresyonu + lot/vergi kenar durumlari |

`harness.mjs` vm baglamindan donen nesneleri `plain()` ile ana realm'e
kopyalar; aksi halde `assert.deepEqual` prototip farki yuzunden basarisiz olur.

## Altin dosyayi yenileme

Yalnizca **kasitli ve belgelenmis** bir hesaplama degisikliginden sonra:

```bash
node test/make-golden.mjs
```

Once eski ve yeni `baseline.json` farkini incele; beklenmeyen satir varsa
degisiklik hatalidir.
