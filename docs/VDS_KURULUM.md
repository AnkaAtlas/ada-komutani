# Ada Komutanı — Linux VDS Kurulum Rehberi

Bu rehber, Ada Komutanı oyun sunucusunu Ubuntu / Debian tabanlı bir Linux VDS üzerinde üretime hazır şekilde yayınlaman için gereken tüm adımları kapsar.

## Gereksinimler
- **İşletim Sistemi:** Ubuntu 22.04 / 24.04 LTS veya Debian 12+
- **Çalışma Ortamı:** Node.js **24+** (`node:sqlite` yerleşik modülü için gereklidir)
- **Donanım:** En az 1 vCPU, 1–2 GB RAM, 5 GB disk (çok oyuncu ve büyük ordular için 2+ vCPU / 4 GB RAM önerilir)

> **Önemli Mimari Notu:** Oyun tek bir kalıcı dünya (20 Hz simülasyon) ve SQLite veri tabanı kullanır. PM2 veya Docker üzerinde **mutlaka tek örnek (1 instance)** çalıştırın; cluster modu kullanmayın.

---

## Ortam Değişkenleri (`.env`)

`.env.example` dosyasını `.env` olarak kopyalayıp sunucuna göre ayarlayabilirsin:

| Değişken | Varsayılan | Açıklama |
|---|---|---|
| `HOST` | `0.0.0.0` | Dinlenecek IP adresi. Nginx/Caddy aynı sunucudaysa `127.0.0.1` yapılabilir. |
| `PORT` | `3000` | HTTP ve WebSocket portu. |
| `DATA_DIR` | `./data` | SQLite veri tabanı (`ada.db`) ve `yedek/` klasörünün yolu. |
| `DB_PATH` | *(boş)* | İsteğe bağlı özel SQLite dosya yolu (örn. `/var/lib/ada-komutani/ada.db`). |
| `TRUST_PROXY` | `false` | Nginx / Caddy / Cloudflare arkasındaysan `true` yap; istemci IP'si `X-Forwarded-For` / `X-Real-IP` başlıklarından okunur. |
| `ADMIN_PASSWORD` | *(boş)* | Ekransız VDS için sabit yönetim paneli şifresi. Boşsa her açılışta konsola tek kullanımlık şifre basılır. |
| `WS_MAX_PAYLOAD` | `67108864` | En büyük WebSocket ileti boyutu (bayt, varsayılan 64 MB). |

---

## Yöntem 1: Otomatik Kurulum + systemd (Önerilen)

Depoyu sunucuya klonla ve kurulum betiğini çalıştır:

```bash
git clone <REPO_URL> ada-komutani
cd ada-komutani
sudo bash deploy/vds-setup.sh
```

Betik şunları otomatik yapar:
1. Node.js 24 LTS kurar (yoksa).
2. `adakomutani` sistem kullanıcısını oluşturur ve uygulamayı `/opt/ada-komutani` klasörüne yerleştirir.
3. `npm ci` ve `npm run build` ile istemciyi derler.
4. Güvenli bir rastgele `ADMIN_PASSWORD` ile `/opt/ada-komutani/.env` dosyasını oluşturur.
5. `deploy/ada-komutani.service` dosyasını systemd'ye kurup servisi başlatır.

### Servis yönetimi
```bash
sudo systemctl status ada-komutani
sudo systemctl restart ada-komutani
sudo journalctl -u ada-komutani -f
```

---

## Yöntem 2: PM2 ile Kurulum

```bash
npm ci
npm run build
cp .env.example .env
nano .env   # ADMIN_PASSWORD ve gerekirse TRUST_PROXY=true ayarla

sudo npm install -g pm2
pm2 start deploy/ecosystem.config.cjs --env production
pm2 save
pm2 startup
```

Günlükler ve yeniden başlatma:
```bash
pm2 logs ada-komutani
pm2 restart ada-komutani
```

---

## Yöntem 3: Docker ve Docker Compose

```bash
cp .env.example .env
nano .env   # ADMIN_PASSWORD ve gerekirse TRUST_PROXY=true ayarla

docker compose up -d --build
docker compose logs -f
```

Veriler `ada_data` kalıcı Docker hacminde (`/app/data`) saklanır. Konteyner yeniden oluşturulsa da hesaplar ve dünya korunur.

---

## Windows VDS (`vds-baslat.bat`)

Windows Server / Windows VDS üzerinde hızlı kurulum ve kesintisiz çalışma için proje kökündeki `vds-baslat.bat` dosyasını kullanabilirsin:

1. Sunucuya **Node.js 24+** kur.
2. `vds-baslat.bat` dosyasına çift tıkla (veya komut satırından çalıştır):
   ```bat
   vds-baslat.bat
   ```
   Betik otomatik olarak:
   - Node.js 24+ sürümünü doğrular.
   - `node_modules` eksikse `npm install` çalıştırır.
   - `.env` yoksa `.env.example` dosyasından oluşturur (`PORT`, `HOST`, `ADMIN_PASSWORD`, `TRUST_PROXY` ayarlarını `.env` içinden düzenleyebilirsin).
   - `client\dist` yoksa istemciyi derler (`vds-baslat.bat --build` ile her zaman yeniden derleyebilirsin).
   - Sunucuyu `NODE_ENV=production` ile başlatır; beklenmedik bir hata/çökme olursa 5 saniye sonra otomatik yeniden başlatır (`Ctrl+C` ile temiz kapatılır; tek seferlik çalıştırma için `--no-restart`).

3. Windows Güvenlik Duvarı'nda oyun portuna (varsayılan `3000`) gelen TCP izni ver (Yönetici PowerShell / CMD):
   ```bat
   netsh advfirewall firewall add rule name="Ada Komutani" dir=in action=allow protocol=TCP localport=3000
   ```

---

## Nginx Ters Vekil + Certbot SSL (HTTPS / WSS)

Tarayıcı istemcisi (`client/src/net.js`), sayfa `https://` üzerinden açıldığında otomatik olarak `wss://`, `http://` üzerinden açıldığında `ws://` kullanır; ayrıca port ve alan adını otomatik algılar.

1. Nginx ve Certbot kur:
   ```bash
   sudo apt-get update
   sudo apt-get install -y nginx certbot python3-certbot-nginx
   ```

2. `.env` dosyasında ters vekil ayarlarını aç:
   ```env
   HOST=127.0.0.1
   TRUST_PROXY=true
   ```
   Ardından sunucuyu yeniden başlat (`sudo systemctl restart ada-komutani`).

3. Nginx yapılandırmasını kopyala ve alan adını güncelle:
   ```bash
   sudo cp deploy/nginx.conf /etc/nginx/sites-available/ada-komutani
   sudo nano /etc/nginx/sites-available/ada-komutani   # oyun.alanadin.com -> kendi alan adın
   sudo ln -s /etc/nginx/sites-available/ada-komutani /etc/nginx/sites-enabled/
   sudo nginx -t && sudo systemctl reload nginx
   ```

4. Ücretsiz Let's Encrypt SSL sertifikası al:
   ```bash
   sudo certbot --nginx -d oyun.alanadin.com
   ```
   Certbot otomatik olarak HTTPS (443) yönlendirmesini ekler ve sertifikayı zamanı gelince yeniler.

---

## Güvenlik Duvarı (UFW)

Nginx + SSL kullanıyorsan yalnız SSH, HTTP ve HTTPS portlarını aç:
```bash
sudo ufw allow OpenSSH
sudo ufw allow 80/tcp
sudo ufw allow 443/tcp
sudo ufw enable
```

Nginx olmadan doğrudan 3000 portundan yayın yapıyorsan:
```bash
sudo ufw allow OpenSSH
sudo ufw allow 3000/tcp
sudo ufw enable
```

---

## Sağlık Kontrolü ve Yedekleme

### Sağlık ucu (`GET /health`)
Sunucu izleme, Docker ve yük dengeleyiciler için `GET /health` ucu HTTP `200` JSON döner:
```bash
curl http://127.0.0.1:3000/health
# {"ok":true,"status":"ok","uptime":123,"players":2,"accounts":5,"nations":15,"tick":2460,"tickMs":0.4}
```

### Yedekleme ve Geri Yükleme
- Oyun içi **Tablet > Yönetim > Yedek al** düğmesi `data/yedek/` altına tutarlı SQLite yedeği (`VACUUM INTO`) alır.
- Sunucu üzerinden elle yedek almak için:
  ```bash
  sudo systemctl stop ada-komutani
  cp -a /opt/ada-komutani/data /root/ada-yedek-$(date +%F)
  sudo systemctl start ada-komutani
  ```
- Yedekten dönmek için sunucuyu durdur, `data/ada.db` dosyasını yedekle değiştir (varsa `ada.db-wal` ve `ada.db-shm` dosyalarını sil) ve sunucuyu başlat.
