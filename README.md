# Webcord

Hesapsız sesli + yazılı sohbet. Takma ad ve oda kodu yeterli. Statik site, sunucu ve derleme yok.

## Kullanım
Takma adını yaz, "Oda oluştur" de, çıkan kodu veya "Linki kopyala" ile aldığın linki arkadaşlarına gönder. Onlar da kodu girip katılır. Ses doğrudan tarayıcılar arasında akar (WebRTC), hiçbir şey kaydedilmez. 2-6 kişi için uygundur. "Ekran paylaş" ile ekranını (FPS seçilebilir: 10-60, varsayılan 30; sessiz) odadakilere gösterebilirsin; her izleyici için ayrı yükleme yapıldığından toplam ~4 Mbit/s izleyiciler arasında bölünür (4 izleyicide kişi başı 1 Mbit/s). Her kişinin yanındaki kaydırıcıyla onun ses seviyesini ayarlayabilirsin (iOS Safari bunu yok sayar). Tarayıcı sesi kendiliğinden başlatmazsa "Sesi aç" düğmesi çıkar.

## Yerelde deneme
    python -m http.server 8000     # sonra http://localhost:8000
    node --test "tests/*.test.js"  # mantık testleri

## GitHub Pages'e yayınlama
1. Bu klasörü bir GitHub deposuna yükle (`index.html` kökte olmalı).
2. Depoda **Settings → Pages → Build and deployment**: Source "Deploy from a branch", Branch `main` / `/ (root)`.
3. Birkaç dakika sonra `https://KULLANICI.github.io/DEPO/` adresi açılır. Mikrofon için HTTPS gerekir, Pages bunu sağlar.

## Notlar
- Eşleşme genel Nostr relay'leri üzerinden yapılır (Trystero); kendi sunucun yoktur. Önceki sürüm BitTorrent tracker'ları kullanıyordu ve 5 kişilik testlerde bazı çiftler bir dakika içinde bağlanamadı; eski sürümü açık tutan biri yeni sürümdekilerle eşleşmez, sayfayı yenilemesi gerekir.
- Doğrudan bağlanamayan oyuncular için ses ExpressTURN (ücretsiz plan, UDP) üzerinden aktarılır; bilgiler `src/config.js` içinde ve herkese açıktır. UDP tamamen engelli ağlarda bağlantı yine kurulamayabilir.
- Bir oda kodunu bilen herkes odaya girebilir; kodu sadece arkadaşlarınla paylaş.
