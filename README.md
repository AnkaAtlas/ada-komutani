# Ada Komutanı

Tarayıcıda oynanan, hesaplı, çok oyunculu 3D askeri üs geliştirme oyunu.

## Başlatma
`baslat.bat` dosyasına çift tıkla (ya da `npm start`). İlk açılışta oyun derlenir, sonra adresler yazılır:
- Bu bilgisayar: `http://localhost:3000`
- Aynı Wi-Fi'dekiler: pencerede yazan `http://192.168...:3000`

Windows Güvenlik Duvarı sorarsa **Node.js** için izin ver. Ağın "Ortak" (Public) görünüyorsa "Ortak ağlar" kutusunu da işaretle.
Gereken: Node.js 24+, Chrome ya da Edge.

## Nasıl oynanır
Cephe Adası'nda düşman yen → petrol kuyusu ve fabrika kur → denizi doldurup adanı büyüt → karargâhı yükselt:
seviye 1 kara, 2 deniz ve hava savunma, 3 helikopter, savaş uçağı ve muhrip, 4 taarruz uçağı ve casus uydu.

| Tuş | İş | Tuş | İş |
|---|---|---|---|
| Tab | Tablet | F | Araca bin / in |
| W A S D | Hareket / gaz | R | Şarjör |
| Shift | Koş / art yakıcı | X | Flare |
| Boşluk, Ctrl | Zıpla-yüksel, çömel-alçal | G | İniş takımı |
| Sağ tık | Nişan | V | Yürürken birinci şahıs, araçta kokpit |
| 1-4 | Silah seç | B, M, N | İnşaat, harita, baktığın yeri işaretle |

Uçak: W ile gaz, Shift ile art yakıcı, yaklaşık 220 km/sa'i geçince fareyi yukarı çek.
Binaların yerini değiştirmek için: Tablet > **Düzenleme**. Binayı planda sürükle, R ile döndür. Ücretsizdir ve hemen olur.
Fetih: savaştığın devletin karargâhını yıkarsan adası binalarıyla senin olur ve geliri sana akar (ada sınırı yoktur). Hangi adanı yöneteceğini Üs ya da İnşaat ekranından seçersin. Adasını kaybeden oyuncu parası ve birlikleriyle yeni bir küçük adada sürdürür; bunu kapatmak için `shared/config.js` içinde `CONQUER_PLAYERS = false`.
Filo: Tablet > Ordu > Baskın ekranından piyadeyle birlikte savaş gemisi ve uçak gönder. Yoldayken **İzle** ile gemideki askerlerini gör ya da **Gemiye bin** ile onlarla karaya çık. Çıkarma gemin varsa haritada bir ada seçip **Gemiyle git**.
Yöneticiler: ele geçirdiğin adaya Tablet > **Yöneticiler** ekranından yönetici ata. Kasasına para gönder ya da dakikalık ödeme bağla, önce hangi binaları kuracağını sırayla seç. Yönetici yalnız kendi kasasını harcar; hasarı onarır, kurar, yükseltir, denizi doldurur.
İşaretler: **N** baktığın yeri işaretler, haritada sağ tık da aynı işi yapar. İşaret mini haritada, pusulada ve sahada görünür; müttefiklerin iki dakika görür (Ayarlar'dan kapatılır).
Gelir binaları: çarşı, balıkçı iskelesi (kıyıya), tatil köyü, sanayi, altın madeni ve banka. Nükleer santral yedi enerji santrali kadar güç üretir; yıkılırsa çevresindeki binaları da götürür.
Para: Tablet > **Görevler** ekranındaki üç dönen görev ve ticaret seferleri ek kazanç sağlar.
Cepheye piyade: Tablet > Ordu > **Cephe**. Vurdukları her askerin ödülünün yarısı senindir. Baskını ya da cephedeki birliğini **İzle** düğmesiyle uzaktan seyredebilirsin (Boşluk: sıradaki birlik, F: bitir).
Müttefik üssüne gitmek için: Tablet > Diplomasi > müttefikini seç > **Üssüne git**. Orada müttefikinin düşmanlarıyla, sen onlarla savaşta olmasan da çatışabilirsin; onun fabrikasından kendi aracını çıkarabilirsin.
Asker gönderme: Tablet > Ordu > **Asker gönder**. Hedef olarak istediğin adayı seç; sayı sınırı yok, stoğun kadar gönderirsin. Kendi adana yerleşip onu savunurlar (geri çekebilirsin), müttefik ya da barıştaki devletin ordusuna katılırlar (geri gelmezler) ya da saldırırlar (savaş açman gerekir).
Yağmur görüntüsünü kapatmak için: Tablet > Ayarlar > Görüntü > **Yağmur görüntüsü**. Yalnız senin ekranını etkiler.
Tuşların tamamı tabletten değiştirilebilir (Ayarlar > Tuşlar).

## Kayıtlar
Hesaplar ve devletler `data/ada.db` içindedir. Yedek almak için sunucuyu kapatıp `data` klasörünü kopyala. **Bu klasörü silersen hesaplar gider.**

## VDS Sunucuda Çalıştırma
Linux ve Windows VDS üzerinde sürekli çalıştırmak için üretim dosyaları hazırdır:
- Windows VDS başlatıcı (otomatik yeniden başlatmalı): `vds-baslat.bat` (yeniden derlemek için `vds-baslat.bat --build`)
- Ortam değişkenleri şablonu: `.env.example` (`HOST`, `PORT`, `DATA_DIR`, `ADMIN_PASSWORD`, `TRUST_PROXY`, `WS_MAX_PAYLOAD`)
- Sağlık kontrolü ucu: `GET /health`
- Linux dağıtım dosyaları: `Dockerfile`, `docker-compose.yml`, `deploy/ada-komutani.service` (systemd), `deploy/ecosystem.config.cjs` (PM2), `deploy/nginx.conf`, `deploy/vds-setup.sh`
- Adım adım Türkçe kurulum (Windows VDS, systemd, PM2, Docker, Nginx + Certbot SSL ve güvenlik duvarı): [`docs/VDS_KURULUM.md`](docs/VDS_KURULUM.md)

Hızlı üretim başlatma:
```bash
npm ci
npm run build
npm run start:prod
```

## Yönetim paneli
Tablet > **Yönetim**. Şifre, sunucu açılınca komut penceresine yazılır. Tek kullanımlıktır: her girişten sonra ve sunucu her açıldığında yenisi üretilir. Dosyaya kaydedilmez, oyunculara gönderilmez.
Panelden oyuncuya para verilir ya da alınır, oyuncu çıkarılır ya da yasaklanır (1 saat, 1 gün, 1 hafta, süresiz; istenirse cihazı da), duyuru yapılır, hava değiştirilir, savaşlar bitirilir, yedek alınır ve **bütün oyun sıfırlanır**.
Sıfırlamadan önce `data/yedek/` klasörüne kendiliğinden yedek alınır. Geri dönmek için sunucuyu kapat, `data/ada.db` yerine yedek dosyayı koy (varsa `ada.db-wal` ve `ada.db-shm` dosyalarını kaldır) ve yeniden başlat.

## Geliştirme
`npm test` testler · `npm run dev` + `npm run server` geliştirme · sayılar ve denge `shared/config.js` · modeller `tools/blender/` · mimari `docs/CONTRACT.md`

## Zayıf bilgisayarda oynamak
Oyun ilk açılışta bilgisayarı kısaca ölçer ve grafik kalitesini kendisi seçer. Elle değiştirmek için: **Tablet > Ayarlar > Görüntü > Grafik kalitesi > Patates**. Patatese geçerken ya da çıkarken oyun sayfayı yenilemek için onay ister.

- Hâlâ yavaşsa **Çözünürlük ölçeği** ile **Görüş mesafesi** ayarlarını düşür, **FPS sınırı**nı 30 yap.
- Tarayıcıda donanım hızlandırma açık olsun; kapalıysa oyunu işlemci çizer.
- En zayıf bilgisayar sunucuyu çalıştırmasın: sunucuyu güçlü olan açsın, diğeri tarayıcıdan bağlansın.
- **Performans göstergesi** ayarı kare hızını ekranda gösterir.

Geliştirici ölçümü: `node tools/perf.js --gpu low --q potato` (`--gpu soft`: ekran kartı yokmuş gibi, `--cpu 6`: işlemciyi 6 kat yavaşlatır).
