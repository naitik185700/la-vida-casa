#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

echo "=== La Vida Casa VPS Setup (lavidacasa.guardianslegalsolutions.com) ==="

# 1. Install Docker & Docker Compose plugin if not installed
if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi

# 2. Ensure Certbot & Backup directories exist
mkdir -p deploy/certbot/www deploy/certbot/conf backups

# 3. Detect if port 80 is already in use on host (e.g., existing host Nginx / other site)
PORT80_USED=false
if ss -tln 2>/dev/null | grep -qE '[:.]80\s' || netstat -tln 2>/dev/null | grep -qE '[:.]80\s'; then
  PORT80_USED=true
fi

# 4. Generate production .env if missing
OWNER_EMAIL="yashveerog@lavidacasa.in"
DOMAIN_OR_IP="lavidacasa.guardianslegalsolutions.com"

if [ ! -f .env ]; then
  echo "Creating production .env with generated cryptographic secrets..."
  PG_PASS="$(openssl rand -hex 20)"
  JWT_SEC="$(openssl rand -hex 32)"
  JWT_REF="$(openssl rand -hex 32)"

  read -rp "Owner Email [yashveerog@lavidacasa.in]: " INPUT_EMAIL
  OWNER_EMAIL="${INPUT_EMAIL:-yashveerog@lavidacasa.in}"

  read -rsp "Owner Password (leave blank to auto-generate): " OWNER_PASS
  echo ""
  if [ -z "$OWNER_PASS" ]; then
    OWNER_PASS="$(openssl rand -base64 14)"
    echo "Generated Owner Password: $OWNER_PASS (save this now!)"
  fi

  read -rp "Cafe Domain [lavidacasa.guardianslegalsolutions.com]: " INPUT_DOMAIN
  DOMAIN_OR_IP="${INPUT_DOMAIN:-lavidacasa.guardianslegalsolutions.com}"
  CORS_VAL="https://${DOMAIN_OR_IP},http://${DOMAIN_OR_IP},http://187.127.188.22"

  HTTP_BIND="0.0.0.0:80"
  HTTPS_BIND="0.0.0.0:443"
  if [ "$PORT80_USED" = true ]; then
    echo "Port 80 is already in use on this VPS — binding La Vida Casa Nginx to 127.0.0.1:8085 (co-hosted mode)."
    HTTP_BIND="127.0.0.1:8085"
    HTTPS_BIND="127.0.0.1:8443"
  fi

  cat > .env <<EOF
POSTGRES_PASSWORD=${PG_PASS}
DATABASE_URL=postgresql://lavidacasa:${PG_PASS}@postgres:5432/lavidacasa?schema=public
JWT_SECRET=${JWT_SEC}
JWT_REFRESH_SECRET=${JWT_REF}
JWT_EXPIRES_IN=12h
JWT_REFRESH_EXPIRES_IN=7d
API_PORT=4000
NEXT_PUBLIC_API_URL=/api/v1
INTERNAL_API_URL=http://api:4000/api/v1
CORS_ORIGIN=${CORS_VAL}
NGINX_HTTP_BIND=${HTTP_BIND}
NGINX_HTTPS_BIND=${HTTPS_BIND}
SEED_OWNER_EMAIL=${OWNER_EMAIL}
SEED_OWNER_PASSWORD=${OWNER_PASS}
SEED_CASHIER_EMAIL=cashier@lavidacasa.in
SEED_CASHIER_PASSWORD=$(openssl rand -base64 12)
EOF
  chmod 600 .env
elif [ "$PORT80_USED" = true ] && ! grep -q "^NGINX_HTTP_BIND=" .env; then
  echo "Port 80 is in use — adding co-hosted bind 127.0.0.1:8085 to existing .env..."
  echo "NGINX_HTTP_BIND=127.0.0.1:8085" >> .env
  echo "NGINX_HTTPS_BIND=127.0.0.1:8443" >> .env
fi

# 5. Configure firewall if UFW is installed
if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp || true
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
fi

# 6. Build and launch stack
docker compose -f docker-compose.prod.yml up -d --build

# 7. Install daily 03:00 AM automated PostgreSQL backup cron job
chmod +x deploy/scripts/backup-db.sh deploy/scripts/restore-db.sh deploy/scripts/enable-ssl.sh
CRON_BACKUP="0 3 * * * ${ROOT_DIR}/deploy/scripts/backup-db.sh >> ${ROOT_DIR}/backups/backup.log 2>&1"
(crontab -l 2>/dev/null | grep -v "deploy/scripts/backup-db.sh"; echo "$CRON_BACKUP") | crontab -

# 8. Configure SSL / Reverse Proxy
if [ "$PORT80_USED" = true ]; then
  if [ -d /etc/nginx/sites-available ]; then
    sed "s/lavidacasa.guardianslegalsolutions.com/${DOMAIN_OR_IP}/g" deploy/nginx/host-vhost-lavidacasa.conf > /etc/nginx/sites-available/lavidacasa.conf
    ln -sf /etc/nginx/sites-available/lavidacasa.conf /etc/nginx/sites-enabled/lavidacasa.conf
    nginx -t && systemctl reload nginx
    echo "Host Nginx vhost configured for ${DOMAIN_OR_IP} -> http://127.0.0.1:8085"
    if command -v certbot >/dev/null 2>&1; then
      certbot --nginx -d "$DOMAIN_OR_IP" --non-interactive --agree-tos -m "$OWNER_EMAIL" || true
    else
      echo "Run to enable HTTPS: apt-get install -y certbot python3-certbot-nginx && certbot --nginx -d ${DOMAIN_OR_IP}"
    fi
  else
    echo "Co-hosted mode active on http://127.0.0.1:8085. Proxy ${DOMAIN_OR_IP} -> http://127.0.0.1:8085 in your host web server."
  fi
else
  read -rp "Enable free Let's Encrypt HTTPS now for ${DOMAIN_OR_IP}? [Y/n]: " ENABLE_SSL
  ENABLE_SSL="${ENABLE_SSL:-Y}"
  if [[ "$ENABLE_SSL" =~ ^[Yy]$ ]]; then
    echo "Waiting 10 seconds for Nginx & services to settle..."
    sleep 10
    ./deploy/scripts/enable-ssl.sh "$DOMAIN_OR_IP" "$OWNER_EMAIL"
  fi
fi

echo "=== Deployment Complete ==="
docker compose -f docker-compose.prod.yml ps
echo "Access La Vida Casa POS at: https://${DOMAIN_OR_IP}"
