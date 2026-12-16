#!/usr/bin/env bash
# SalesAI API — install or update on an Ubuntu 22.04/24.04 VPS (Contabo or any other).
# Run as root:  sudo bash setup.sh
# Safe to run again: it updates the code, applies new migrations and restarts the service.
#
# What it sets up:
#   - its own Node.js 24 in /opt/salesai/node (the system Node, if any, is not touched)
#   - PostgreSQL (local only; an existing install is reused with a separate database and user)
#   - HTTPS: if nginx already serves ports 80/443 it is reused (new site file + certbot), other sites
#     are left alone; otherwise Caddy is installed
#   - system user "salesai", code in /opt/salesai/app, secrets in /etc/salesai (never in Git)
#   - systemd service "salesai-api" on its own free port (3801+), only on 127.0.0.1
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
[ "${ID:-}" = "ubuntu" ] || die "Faqat Ubuntu 22.04/24.04 qo'llab-quvvatlanadi (topildi: ${PRETTY_NAME:-noaniq})"
export DEBIAN_FRONTEND=noninteractive

# ---------- Domain ----------
IP="$(hostname -I | tr ' ' '\n' | grep -E '^[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+$' | grep -vE '^(10|127|192\.168|172\.(1[6-9]|2[0-9]|3[01]))\.' | head -1 || true)"
[ -n "$IP" ] || IP="$(curl -4 -fsS https://ifconfig.me || true)"
[ -n "$IP" ] || die "Serverning ochiq IP manzilini aniqlab bo'lmadi. DOMAIN=... bilan qayta ishga tushiring."
DOMAIN="${DOMAIN:-$(echo "$IP" | tr . -).sslip.io}"

# ---------- Who serves ports 80/443? ----------
busy="$(ss -ltnpH '( sport = :80 or sport = :443 )' 2>/dev/null || true)"
if [ -z "$busy" ] || ! echo "$busy" | grep -qv '"caddy"'; then
  PROXY=caddy
elif ! echo "$busy" | grep -qv '"nginx"'; then
  PROXY=nginx
else
  die "80/443-portni nginx ham, Caddy ham emas, boshqa dastur egallagan. Ekrandagi qatorni Claude'ga yuboring:
$busy"
fi
NODE_DIR="$APP_HOME/node"
NODE_BIN="$NODE_DIR/bin"

say "1/7 Tizim paketlari"
apt-get update -y
apt-get install -y curl git ca-certificates gnupg openssl xz-utils
# Reuse an existing local PostgreSQL (separate database and user); install it only when absent.
if id postgres >/dev/null 2>&1 && command -v psql >/dev/null; then
  echo "PostgreSQL allaqachon o'rnatilgan: $(psql --version)"
else
  apt-get install -y postgresql
fi

# Own port for the API: keep the one chosen on the first run, else the first free one from 3801.
if [ -f "$ENV_FILE" ] && grep -q '^PORT=' "$ENV_FILE"; then
  API_PORT="$(grep '^PORT=' "$ENV_FILE" | cut -d= -f2)"
else
  API_PORT=3801
  while ss -ltnH "( sport = :$API_PORT )" | grep -q .; do API_PORT=$((API_PORT + 1)); done
fi
echo "SalesAI API porti: $API_PORT (faqat 127.0.0.1)"

say "2/7 Node.js 24 (faqat SalesAI uchun, $NODE_DIR)"
id "$APP_USER" >/dev/null 2>&1 || useradd --system --create-home --home-dir "$APP_HOME" --shell /usr/sbin/nologin "$APP_USER"
case "$(uname -m)" in x86_64) NARCH=x64 ;; aarch64) NARCH=arm64 ;; *) die "Noaniq protsessor: $(uname -m)" ;; esac
if [ ! -x "$NODE_BIN/node" ]; then
  NFILE="$(curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | awk -v a="linux-$NARCH.tar.xz" '$2 ~ a"$" {print $2; exit}')"
  [ -n "$NFILE" ] || die "Node.js arxivini topib bo'lmadi"
  curl -fsSL "https://nodejs.org/dist/latest-v24.x/$NFILE" -o /tmp/node.tar.xz
  curl -fsSL https://nodejs.org/dist/latest-v24.x/SHASUMS256.txt | grep " $NFILE\$" | sed "s# $NFILE# /tmp/node.tar.xz#" | sha256sum -c -
  install -d -o "$APP_USER" -g "$APP_USER" "$NODE_DIR"
  tar -xJf /tmp/node.tar.xz -C "$NODE_DIR" --strip-components=1
  chown -R "$APP_USER":"$APP_USER" "$NODE_DIR"
  rm -f /tmp/node.tar.xz
fi
"$NODE_BIN/node" -v

if [ "$PROXY" = nginx ]; then
  say "3/7 HTTPS: mavjud nginx ishlatiladi (+ certbot)"
  # Webroot mode: works with any certbot (apt or snap) and needs no nginx plugin.
  command -v certbot >/dev/null || apt-get install -y certbot
else
  say "3/7 HTTPS: Caddy"
fi
if [ "$PROXY" = caddy ] && ! command -v caddy >/dev/null; then
  apt-get install -y debian-keyring debian-archive-keyring apt-transport-https
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor --yes -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' > /etc/apt/sources.list.d/caddy-stable.list
  apt-get update -y
  apt-get install -y caddy
fi

say "4/7 Foydalanuvchi va PostgreSQL bazasi"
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
PG_PORT="$(sudo -u postgres psql -tAc 'SHOW port' | tr -d ' ')"

cat > "$ENV_FILE" <<ENV
NODE_ENV=production
HOST=127.0.0.1
PORT=$API_PORT
LOG_LEVEL=info
DATABASE_URL=postgresql://$DB_USER:$DB_PASS@127.0.0.1:$PG_PORT/$DB_NAME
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
sudo -u "$APP_USER" bash -c "set -euo pipefail; export PATH='$NODE_BIN':\$PATH; set -a; . '$ENV_FILE'; set +a
  cd '$APP_DIR/api'
  npm ci --include=dev --no-audit --no-fund
  npx prisma migrate deploy
  npm run build"

say "6/7 Xizmat (systemd) va HTTPS ($PROXY)"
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
ExecStart=$NODE_BIN/node dist/server.js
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

if [ "$PROXY" = nginx ]; then
  if [ -d /etc/nginx/sites-enabled ]; then NGX_FILE=/etc/nginx/sites-available/salesai-api; else NGX_FILE=/etc/nginx/conf.d/salesai-api.conf; fi
  ACME_ROOT=/var/www/salesai-acme
  install -d "$ACME_ROOT"
  CERT_DIR="/etc/letsencrypt/live/$DOMAIN"
  write_nginx() {
    {
      echo "# SalesAI API (created by setup.sh). Other sites are not changed."
      echo "server {"
      echo "    listen 80;"
      echo "    listen [::]:80;"
      echo "    server_name $DOMAIN;"
      echo "    location /.well-known/acme-challenge/ { root $ACME_ROOT; }"
      if [ "$1" = https ]; then
        echo "    location / { return 301 https://\$host\$request_uri; }"
        echo "}"
        echo "server {"
        echo "    listen 443 ssl;"
        echo "    listen [::]:443 ssl;"
        echo "    server_name $DOMAIN;"
        echo "    ssl_certificate $CERT_DIR/fullchain.pem;"
        echo "    ssl_certificate_key $CERT_DIR/privkey.pem;"
        echo "    ssl_protocols TLSv1.2 TLSv1.3;"
      fi
      echo "    client_max_body_size 2m;"
      echo "    location / {"
      echo "        proxy_pass http://127.0.0.1:$API_PORT;"
      echo "        proxy_http_version 1.1;"
      echo "        proxy_set_header Host \$host;"
      echo "        proxy_set_header X-Real-IP \$remote_addr;"
      echo "        proxy_set_header X-Forwarded-For \$proxy_add_x_forwarded_for;"
      echo "        proxy_set_header X-Forwarded-Proto \$scheme;"
      echo "        proxy_read_timeout 120s;"
      echo "    }"
      echo "}"
    } > "$NGX_FILE"
    [ "$NGX_FILE" = /etc/nginx/conf.d/salesai-api.conf ] || ln -sf "$NGX_FILE" /etc/nginx/sites-enabled/salesai-api
    nginx -t || { rm -f /etc/nginx/sites-enabled/salesai-api /etc/nginx/conf.d/salesai-api.conf; systemctl reload nginx || true; die "nginx sozlamasi xato, SalesAI fayli olib tashlandi (boshqa saytlarga tegilmadi)"; }
    systemctl reload nginx
  }
  if [ -f "$CERT_DIR/fullchain.pem" ]; then
    write_nginx https
  else
    write_nginx http
    certbot certonly --webroot -w "$ACME_ROOT" -d "$DOMAIN" --non-interactive --agree-tos --register-unsafely-without-email \
      --deploy-hook "systemctl reload nginx" || die "HTTPS sertifikatini olib bo'lmadi. Tekshiring: 80-port internetdan ochiqmi (Contabo firewall)?"
    write_nginx https
  fi
else
install -d /etc/caddy/sites
cat > /etc/caddy/sites/salesai.caddy <<CADDY
$DOMAIN {
	encode gzip
	header -Server
	reverse_proxy 127.0.0.1:$API_PORT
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
fi
if command -v ufw >/dev/null && ufw status | grep -q 'Status: active'; then ufw allow 80/tcp; ufw allow 443/tcp; fi

say "7/7 Tekshiruv"
ok=""
for _ in $(seq 1 30); do
  if curl -fsS "http://127.0.0.1:$API_PORT/health/ready" >/dev/null 2>&1; then ok=1; break; fi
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
  sudo -u "$APP_USER" "$NODE_BIN/node" -e 'const fs=require("fs");fs.writeFileSync(process.argv[1],JSON.stringify({companyName:process.argv[2],timezone:"Asia/Tashkent",admin:{email:process.argv[3],fullName:process.argv[4],password:process.argv[5],mustChangePassword:true}}))' "$BOOT" "$CNAME" "$AEMAIL" "$ANAME" "$TMP_PASS"
  sudo -u "$APP_USER" bash -c "set -a; . '$ENV_FILE'; set +a; cd '$APP_DIR/api' && PATH='$NODE_BIN':\$PATH npx tsx scripts/bootstrap.ts '$BOOT'"
  rm -f "$BOOT"
  printf '\n  Admin: %s\n  Vaqtinchalik parol: %s\n  (Birinchi kirishda yangi parol so‘raladi. Bu parolni hech kimga yubormang.)\n' "$AEMAIL" "$TMP_PASS"
fi

printf '\n\033[1;32mTAYYOR.\033[0m\n'
printf '  API manzili: https://%s\n' "$DOMAIN"
[ -n "$https" ] || printf '  Eslatma: HTTPS sertifikati hali tayyor emas (1-2 daqiqa kuting). Tekshirish: curl https://%s/health/ready\n' "$DOMAIN"
printf '  Shu manzilni Claude’ga yuboring.\n'
printf '  Loglar: journalctl -u salesai-api -f\n'
