#!/usr/bin/env bash
# SalesAI API — install or update on an Ubuntu 22.04/24.04 VPS (Contabo or any other).
# Run as root:  sudo bash setup.sh
# Safe to run again: it updates the code, applies new migrations and restarts the service.
#
# What it sets up:
#   - Node.js 24, PostgreSQL (local only), Caddy (automatic HTTPS)
#   - system user "salesai", code in /opt/salesai/app, secrets in /etc/salesai (never in Git)
#   - systemd service "salesai-api" on 127.0.0.1:3001, Caddy proxies https://<domain> to it
# Domain: DOMAIN=api.example.com sudo -E bash setup.sh   (default: <ip-with-dashes>.sslip.io)
set -euo pipefail

REPO="${REPO:-https://github.com/eldiyorxonxodjaumarov9-star/Aisales.git}"
BRANCH="${BRANCH:-main}"
APP_USER=salesai
APP_HOME=/opt/salesai
APP_DIR="$APP_HOME/app"
ETC=/etc/salesai
ENV_FILE="$ETC/api.env"
DB_NAME=salesai
DB_USER=salesai

say() { printf '\n\033[1;34m==> %s\033[0m\n' "$*"; }
die() { printf '\n\033[1;31mXATO: %s\033[0m\n' "$*" >&2; exit 1; }

[ "$(id -u)" -eq 0 ] || die "root sifatida ishga tushiring: sudo bash setup.sh"
. /etc/os-release
[ "${ID:-}" = "ubuntu" ] || die "Faqat Ubuntu 22.04/24.04 qo'llab-quvvatlanadi (topildi: ${PRETTY_NAME:-noma'lum})"
export DEBIAN_FRONTEND=noninteractive

# ---------- Domain ----------
IP="$(hostname -I | tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | grep -vE '^(10|127|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.' | head -1 || true)"
[ -n "$IP" ] || IP="$(curl -4 -fsS https://ifconfig.me || true)"
[ -n "$IP" ] || die "Serverning ochiq IP manzilini aniqlab bo'lmadi. DOMAIN=... bilan qayta ishga tushiring."
DOMAIN="${DOMAIN:-$(echo "$IP" | tr . -).sslip.io}"

# ---------- Port 80/443 must be free for Caddy ----------
busy="$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null | grep -v caddy || true)"
[ -z "$busy" ] || die "80/443-port boshqa dastur tomonidan band (nginx/apache?). Avval uni to'xtating yoki menga yozing:\n$busy"

say "1/7 Tizim paketlari"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg openssl postgresql debian-keyring debian-archive-keyring apt-transport-https

say "2/7 Node.js 24"
if ! command -v node >/dev/null || [ "$(node -p 'process.versions.node.split(".")[0]')" -lt 22 ]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
node -v

say "3/7 Caddy (HTTPS)"
if ! command -v caddy >/dev/null; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

say "4/7 Foydalanuvchi va PostgreSQL bazasi"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$APP_HOME" --shell /usr/sbin/nologin "$APP_USER"
install -d -m 750 -o root -g "$APP_USER" "$ETC"
if [ ! -f "$ETC/db-password" ]; then
  openssl rand -hex 24 > "$ETC/db-password"
  chmod 600 "$ETC/db-password"
fi
DB_PASS="$(cat "$ETC/db-password")"
systemctl enable --now postgresql
sudo -u postgres psql -v ON_ERROR_STOP=1 -q <<SQL
DO \$\$ BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = '$DB_USER') THEN CREATE ROLE $DB_USER LOGIN; END IF;
END \$\$;
ALTER ROLE $DB_USER PASSWORD '$DB_PASS';
SQL
sudo -u postgres psql -tAc "SELECT 1 FROM pg_database WHERE datname='$DB_NAME'" | grep -q 1 || sudo -u postgres createdb -O "$DB_USER" "$DB_NAME"

cat > "$ENV_FILE" <<ENV
NODE_ENV=production
HOST=127.0.0.1
PORT=3001
LOG_LEVEL=info
DATABASE_URL=postgresql://$DB_USER:$DB_PASS@127.0.0.1:5432/$DB_NAME
COOKIE_SECURE=true
SESSION_TTL_HOURS=168
CORS_ORIGINS=
ENV
chown root:"$APP_USER" "$ENV_FILE"
chmod 640 "$ENV_FILE"

say "5/7 Kod (GitHub: $BRANCH), build va migratsiyalar"
if [ -d "$APP_DIR/.git" ]; then
  sudo -u "$APP_USER" git -C "$APP_DIR" fetch --depth 1 origin "$BRANCH"
  sudo -u "$APP_USER" git -C "$APP_DIR" reset --hard FETCH_HEAD
else
  sudo -u "$APP_USER" git clone --depth 1 --branch "$BRANCH" "$REPO" "$APP_DIR"
fi
sudo -u "$APP_USER" bash -c "set -euo pipefail; set -a; . '$ENV_FILE'; set +a
  cd '$APP_DIR/api'
  npm ci --no-audit --no-fund
  npx prisma migrate deploy
  npm run build"

say "6/7 Xizmat (systemd) va Caddy"
cat > /etc/systemd/system/salesai-api.service <<UNIT
[Unit]
Description=SalesAI API
After=network.target postgresql.service
Requires=postgresql.service

[Service]
User=$APP_USER
Group=$APP_USER
WorkingDirectory=$APP_DIR/api
EnvironmentFile=$ENV_FILE
ExecStart=/usr/bin/node dist/server.js
Restart=always
RestartSec=3
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
ReadWritePaths=$APP_HOME

[Install]
WantedBy=multi-user.target
UNIT
systemctl daemon-reload
systemctl enable salesai-api
systemctl restart salesai-api

install -d /etc/caddy/sites
cat > /etc/caddy/sites/salesai.caddy <<CADDY
$DOMAIN {
	encode gzip
	header -Server
	reverse_proxy 127.0.0.1:3001
}
CADDY
grep -q 'import sites/\*' /etc/caddy/Caddyfile 2>/dev/null || {
  # Keep anything already there (except the stock :80 example) and add our sites folder.
  if grep -q '^:80' /etc/caddy/Caddyfile 2>/dev/null && ! grep -qv -e '^\s*#' -e '^\s*$' -e '^:80' -e 'root \* /usr/share/caddy' -e 'file_server' -e '^}' /etc/caddy/Caddyfile; then
    : > /etc/caddy/Caddyfile
  fi
  echo 'import sites/*' >> /etc/caddy/Caddyfile
}
caddy validate --config /etc/caddy/Caddyfile --adapter caddyfile >/dev/null
systemctl enable caddy
systemctl reload caddy || systemctl restart caddy
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then ufw allow 80/tcp; ufw allow 443/tcp; fi

say "7/7 Tekshiruv"
ok=""
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:3001/health/ready" >/dev/null 2>&1; then ok=1; break; fi
  sleep 2
done
[ -n "$ok" ] || { journalctl -u salesai-api -n 40 --no-pager; die "API ishga tushmadi (yuqoridagi log)"; }
https=""
for _ in $(seq 1 30); do
  if curl -fsS "https://$DOMAIN/health/ready" >/dev/null 2>&1; then https=1; break; fi
  sleep 3
done

# ---------- First admin (only when the database has no company yet) ----------
companies="$(sudo -u postgres psql -d "$DB_NAME" -tAc 'SELECT count(*) FROM "Company"' 2>/dev/null || echo 0)"
if [ "${companies// /}" = "0" ] && [ -t 0 ]; then
  say "Birinchi administratorni yaratish"
  read -rp "Kompaniya nomi: " CNAME
  read -rp "Administrator ismi familiyasi: " ANAME
  read -rp "Administrator email: " AEMAIL
  TMP_PASS="$(openssl rand -base64 18 | tr -dc 'A-Za-z0-9' | head -c 14)7a"
  BOOT="$(sudo -u "$APP_USER" mktemp)"
  sudo -u "$APP_USER" node -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({companyName:process.argv[2],timezone:"Asia/Tashkent",admin:{email:process.argv[3],fullName:process.argv[4],password:process.argv[5],mustChangePassword:true}}))' "$BOOT" "$CNAME" "$AEMAIL" "$ANAME" "$TMP_PASS"
  sudo -u "$APP_USER" bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR/api' && npx tsx scripts/bootstrap.ts '$BOOT'"
  rm -f "$BOOT"
  printf '\n  Admin: %s\n  Vaqtinchalik parol: %s\n  (Birinchi kirishda yangi parol so‘raladi. Bu parolni hech kimga yubormang.)\n' "$AEMAIL" "$TMP_PASS"
fi

printf '\n\033[1;32mTAYYOR.\033[0m\n'
printf '  API manzili: https://%s\n' "$DOMAIN"
[ -n "$https" ] || printf '  Eslatma: HTTPS sertifikati hali tayyor emas (1-2 daqiqa kuting). Tekshirish: curl https://%s/health/ready\n' "$DOMAIN"
printf '  Shu manzilni Claude’ga yuboring.\n'
printf '  Loglar: journalctl -u salesai-api -f\n'
