#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 2 ]; then
  echo "Usage: $0 <domain> <email>"
  echo "Example: $0 pos.lavidacasa.in yashveerog@lavidacasa.in"
  exit 1
fi

DOMAIN="$1"
EMAIL="$2"
ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
cd "$ROOT_DIR"

mkdir -p deploy/certbot/www deploy/certbot/conf

# Issue Let's Encrypt certificate via certbot container
docker run --rm \
  -v "${ROOT_DIR}/deploy/certbot/www:/var/www/certbot" \
  -v "${ROOT_DIR}/deploy/certbot/conf:/etc/letsencrypt" \
  certbot/certbot certonly --webroot \
  -w /var/www/certbot \
  -d "$DOMAIN" \
  --email "$EMAIL" \
  --agree-tos \
  --no-eff-email

# Activate SSL Nginx configuration
sed "s/__DOMAIN__/${DOMAIN}/g" deploy/nginx/ssl.conf.template > deploy/nginx/conf.d/default.conf
docker compose -f docker-compose.prod.yml exec nginx nginx -s reload

echo "HTTPS enabled successfully for https://${DOMAIN}"
