# Ada Komutanı: tasarım

Durum: kullanıcı tarafından 2026-12-29'da onaylandı.

## Niyet
Tarayıcıda oynanan, hesaplı, kalıcı, çok oyunculu 3D askeri üs geliştirme oyunu. Oyuncu küçük bir adada
tüfekle başlar, savaşarak para kazanır, denizi kumla doldurup adasını büyütür; sırayla kara, deniz ve hava
gücü kurar. Yanında oyuncu sayısının 5 katı AI devlet yaşar.

## Hedefler
- Hesap: kayıt, giriş, çıkış. Hesap ve devlet sunucu yeniden başlasa da korunur (SQLite).
- Açılış: tarafsız Cephe Adası'nda oyuncular ve AI askerleri birbiriyle savaşıp para kazanır.
- Gelişim: karargâh seviyesi kara → deniz → hava sırasıyla bina ve araç açar.
- Ada büyütme: 20 m'lik kareler kumla doldurulur; pahalılaşan, süre alan, görünür bir işlem.
- Yatırım: dalgalanan borsa, vadeli tahvil, gelir tesisleri. Yalnız oyun parası.
- Tablet: inşaat, ordu, araştırma, yatırım, diplomasi, harita, sıralama ve ayarların tamamı.
- Diplomasi: ittifak teklifi, düşman ilanı, savaş, barış. Müttefike de savaş açılabilir; itibar kaybettirir.
- AI devletler: kayıtlı her oyuncu için 5; kişilikleri var, büyür, savaşır, ittifak kurar.
- Kullanılabilir kara, deniz ve hava araçları. Uçakta gerçek kaldırma/sürükleme/stall/G modeli.
- Hava savunma: radar, uçaksavar topu, SAM, omuzdan atılan füze; karşı tedbir olarak flare.
- Dokulu modeller (Blender, arka planda), LOD, instancing, frustum + donanımsal occlusion culling.
- Ek fikirler: gece-gündüz, hava durumu, ikmal uçağı sandıkları, casus uydu, rütbe, çevrimdışı kalkanı.

## Hedef dışı
İnternet barındırma, gerçek para, mobil dokunmatik kontrol, sesli sohbet.

## Olmaması gerekenler
- Hesabın ya da ilerlemenin kaybolması.
- Çevrimdışı oyuncunun üssünün yıkılması.
- Kendi parasını/hasarını istemcinin belirlemesi.
- Yeni oyuncunun savaşa giremeden ezilmesi.

## Yaklaşımlar
1. **Blender'da üretilmiş GLB (seçildi).** En iyi görünüm; üretim betikleri tekrar çalıştırılabilir.
2. Tamamen kodla geometri: daha hızlı, daha basit görünür.
3. Hazır internet modelleri: tarz ve lisans sorunu.

Ağ modeli: sunucu para, hasar, mermi, AI ve inşaatta yetkilidir. Hareket istemcide hesaplanır (uçuş fiziği
gecikmesiz olsun diye) ve sunucu hız/ışınlanma sınırıyla denetler.

## Yapanın kararları
Yerleşim, sayılar ve mesajlar `shared/` içindeki kodda ve `docs/CONTRACT.md` içinde tanımlıdır.
