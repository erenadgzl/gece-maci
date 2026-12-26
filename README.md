# Gece Maçı

Tarayıcıda oynanan online 3D halı saha futbolu. Three.js ile yazıldı, GitHub Pages'te yayınlanıyor.

**Oyna:** https://erenadgzl.github.io/gece-maci/

## Kontroller

| | Klavye | Telefon | Oyun kolu |
|---|---|---|---|
| Hareket | WASD / oklar | sol yarıda sürükle | sol çubuk |
| Depar | Shift | sonuna kadar it | R1 / R2 |
| Şut (basılı tut, bırak) | Boşluk / K | Şut | B / Y |
| Pas, top sende değilse pas iste | E / J | Pas | A |
| Kayarak müdahale | Q / L | Kay | X |

## Nasıl çalışır

- Oyun sunucusu yok. Oyuncular WebRTC ile oda sahibine bağlanır; PeerJS'in ücretsiz bulut sunucusu yalnızca eşleştirme için kullanılır.
- Simülasyonu oda sahibi 60 Hz çalıştırır (`src/sim.js`), saniyede 30 ikili görüntü yollar. İstemciler kendi oyuncusunu tahmin eder, diğerlerini ara değerler (`src/room.js`).
- Biri ayrılırsa yerine bot girer. Oda sahibi ayrılırsa sıradaki oyuncu maçı devralır.

## Bilinen sınırlar

- TURN aktarıcısı yok. Bazı kurumsal ağlar ve mobil operatörler doğrudan bağlantıyı engelleyebilir. Kendi TURN sunucun varsa `src/net.js` içindeki `ICE` listesine eklenir.
- Eşler birbirinin IP adresini görebilir (WebRTC'nin doğası).
- Oda sahibi yetkili olduğundan hileye karşı koruma yoktur.

## Geliştirme

```
npm install
npm run dev        # geliştirme sunucusu
npm test           # simülasyon ve protokol testleri
npm run balance    # botlar arası denge ölçümü
npm run build && npm run preview   # ayrı bir terminalde: npm run e2e (Chrome gerekir)
```

## Lisans

Kod MIT. Modeller, dokular ve sesler kodla üretilir. Kullanılanlar: three.js (MIT), PeerJS (MIT), Barlow Condensed (SIL OFL 1.1). Takım adları ve panolar uydurmadır.
