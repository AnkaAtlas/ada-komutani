#!/usr/bin/env bash
# Ada Komutanı — Ubuntu / Debian VDS Otomatik Kurulum Betiği
# Kullanım:
#   sudo bash deploy/vds-setup.sh
set -euo pipefail

APP_DIR="${APP_DIR:-/opt/ada-komutani}"
APP_USER="${APP_USER:-adakomutani}"
SERVICE_NAME="ada-komutani"
SRC_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

if [[ "${EUID}" -ne 0 ]]; then
  echo "Hata: Bu betik root (sudo) yetkisiyle çalıştırılmalıdır." >&2
  exit 1
fi

echo "==> [1/6] Sistem paketleri ve Node.js 24 kontrol ediliyor..."
apt-get update -y
apt-get install -y ca-certificates curl gnupg openssl

NEED_NODE=1
if command -v node >/dev/null 2>&1; then
  NODE_MAJOR="$(node -p "process.versions.node.split('.')[0]")"
  if [[ "${NODE_MAJOR}" -ge 24 ]]; then
    NEED_NODE=0
    echo "    Node.js $(node -v) zaten yüklü."
  fi
fi

if [[ "${NEED_NODE}" -eq 1 ]]; then
  echo "    Node.js 24 LTS kuruluyor..."
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi

echo "==> [2/6] Sistem kullanıcısı (${APP_USER}) hazırlanıyor..."
if ! id -u "${APP_USER}" >/dev/null 2>&1; then
  useradd --system --create-home --shell /usr/sbin/nologin "${APP_USER}"
fi

echo "==> [3/6] Uygulama dosyaları ${APP_DIR} konumuna yerleştiriliyor..."
mkdir -p "${APP_DIR}"
if [[ "$(realpath "${SRC_DIR}")" != "$(realpath "${APP_DIR}")" ]]; then
  cp -a "${SRC_DIR}/." "${APP_DIR}/"
  rm -rf "${APP_DIR}/node_modules" "${APP_DIR}/client/dist"
fi
mkdir -p "${APP_DIR}/data"
chown -R "${APP_USER}:${APP_USER}" "${APP_DIR}"

echo "==> [4/6] Bağımlılıklar kuruluyor ve istemci derleniyor..."
su -s /bin/bash "${APP_USER}" -c "cd '${APP_DIR}' && npm ci && npm run build"

echo "==> [5/6] .env dosyası hazırlanıyor..."
ENV_FILE="${APP_DIR}/.env"
if [[ ! -f "${ENV_FILE}" ]]; then
  cp "${APP_DIR}/.env.example" "${ENV_FILE}"
  GEN_PASS="$(openssl rand -hex 12)"
  sed -i "s|^DATA_DIR=.*|DATA_DIR=${APP_DIR}/data|" "${ENV_FILE}"
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=${GEN_PASS}|" "${ENV_FILE}"
  chown "${APP_USER}:${APP_USER}" "${ENV_FILE}"
  chmod 600 "${ENV_FILE}"
  echo "    Yeni .env oluşturuldu. Otomatik üretilen ADMIN_PASSWORD:"
  echo "    ${GEN_PASS}"
  echo "    (Bu şifreyi not alın; daha sonra ${ENV_FILE} dosyasından değiştirebilirsiniz.)"
else
  echo "    Mevcut ${ENV_FILE} korundu."
fi

echo "==> [6/6] systemd servisi kuruluyor ve başlatılıyor..."
SERVICE_SRC="${APP_DIR}/deploy/ada-komutani.service"
SERVICE_DST="/etc/systemd/system/${SERVICE_NAME}.service"
sed \
  -e "s|/opt/ada-komutani|${APP_DIR}|g" \
  -e "s|User=adakomutani|User=${APP_USER}|g" \
  -e "s|Group=adakomutani|Group=${APP_USER}|g" \
  "${SERVICE_SRC}" > "${SERVICE_DST}"

systemctl daemon-reload
systemctl enable "${SERVICE_NAME}"
systemctl restart "${SERVICE_NAME}"

sleep 2
PORT_VAL="$(grep -E '^PORT=' "${ENV_FILE}" | tail -n 1 | cut -d= -f2- || true)"
PORT_VAL="${PORT_VAL:-3000}"

echo ""
echo "==> Kurulum tamamlandı! Sağlık kontrolü:"
if curl -fsS "http://127.0.0.1:${PORT_VAL}/health"; then
  echo ""
else
  echo "Uyarı: /health yanıt vermedi. Günlükleri kontrol edin: journalctl -u ${SERVICE_NAME} -n 50"
fi

echo ""
echo "Yararlı komutlar:"
echo "  systemctl status ${SERVICE_NAME}"
echo "  journalctl -u ${SERVICE_NAME} -f"
echo "  Nginx + SSL kurulumu için: docs/VDS_KURULUM.md"
