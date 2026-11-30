#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

echo "=== La Vida Casa VPS Setup ==="

# 1. Install Docker & Docker Compose plugin if not installed
if ! command -v docker >/dev/null 2>&1; then
  echo "Installing Docker..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker
fi

# 2. Ensure Certbot & Backup directories exist
mkdir -p deploy/certbot/www deploy/certbot/conf backups

# 3. Generate production .env if missing
if [ ! -f .env ]; then
  echo "Creating production .env with generated cryptographic secrets..."
  PG_PASS="$(openssl rand -hex 20)"
  JWT_SEC="$(openssl rand -hex 32)"
  JWT_REF="$(openssl rand -hex 32)"

  read -rp "Owner Email [yashveerog@lavidacasa.in]: " OWNER_EMAIL
  OWNER_EMAIL="${OWNER_EMAIL:-yashveerog@lavidacasa.in}"

  read -rsp "Owner Password (leave blank to auto-generate): " OWNER_PASS
  echo ""
  if [ -z "$OWNER_PASS" ]; then
    OWNER_PASS="$(openssl rand -base64 14)"
    echo "Generated Owner Password: $OWNER_PASS (save this now!)"
  fi

  read -rp "Cafe Domain or Public IP (e.g. pos.lavidacasa.in or leave blank for *): " DOMAIN_OR_IP
  if [ -n "$DOMAIN_OR_IP" ]; then
    CORS_VAL="https://${DOMAIN_OR_IP},http://${DOMAIN_OR_IP}"
  else
    CORS_VAL="*"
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
SEED_OWNER_EMAIL=${OWNER_EMAIL}
SEED_OWNER_PASSWORD=${OWNER_PASS}
SEED_CASHIER_EMAIL=cashier@lavidacasa.in
SEED_CASHIER_PASSWORD=$(openssl rand -base64 12)
EOF
  chmod 600 .env
fi

# 4. Configure firewall if UFW is installed
if command -v ufw >/dev/null 2>&1; then
  ufw allow 22/tcp || true
  ufw allow 80/tcp || true
  ufw allow 443/tcp || true
fi

# 5. Build and launch stack
docker compose -f docker-compose.prod.yml up -d --build

# 6. Install daily 03:00 AM IST PostgreSQL backup cron job
chmod +x deploy/scripts/backup-db.sh deploy/scripts/restore-db.sh deploy/scripts/enable-ssl.sh
CRON_JOB="0 3 * * * ${ROOT_DIR}/deploy/scripts/backup-db.sh >> ${ROOT_DIR}/backups/backup.log 2>&1"
(crontab -l 2>/dev/null | grep -v "deploy/scripts/backup-db.sh"; echo "$CRON_JOB") | crontab -

echo "=== Deployment Complete ==="
echo "Check containers: docker compose -f docker-compose.prod.yml ps"
echo "Access POS at: http://$(hostname -I | awk '{print $1}')"
