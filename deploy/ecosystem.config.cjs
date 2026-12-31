// Ada Komutanı — PM2 yapılandırması
// Kullanım:
//   npm run build
//   cp .env.example .env   # HOST, PORT, DATA_DIR, TRUST_PROXY, ADMIN_PASSWORD, WS_MAX_PAYLOAD ayarlarını .env içinde yap
//   pm2 start deploy/ecosystem.config.cjs --env production
//   pm2 save && pm2 startup
//
// ÖNEMLİ:
// - Oyun tek dünyalı ve SQLite tabanlıdır; mutlaka instances: 1 (fork) olmalıdır.
// - server/index.js başlangıçta proje kökündeki .env dosyasını kendiliğinden okur (mevcut ortam değişkenlerini ezmez).
//   Bu yüzden burada yalnız NODE_ENV tanımlanır; diğer tüm ayarlar .env dosyasından gelir.

module.exports = {
  apps: [
    {
      name: 'ada-komutani',
      script: './server/index.js',
      instances: 1,
      exec_mode: 'fork',
      autorestart: true,
      watch: false,
      kill_timeout: 15000,
      max_memory_restart: '2G',
      env: {
        NODE_ENV: 'development',
      },
      env_production: {
        NODE_ENV: 'production',
      },
    },
  ],
};
