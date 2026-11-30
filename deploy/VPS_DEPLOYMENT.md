# La Vida Casa — VPS Production Deployment Guide

Configured for **`lavidacasa.guardianslegalsolutions.com`** (VPS IP: `187.127.188.22`) using Docker Compose, PostgreSQL 16, NestJS, Next.js, Nginx, and Let's Encrypt HTTPS.

## 1. Minimum VPS Requirements
- **OS**: Ubuntu 22.04+ / Debian 12+
- **Specs**: 2 vCPU, 2 GB RAM (4 GB recommended), 20 GB SSD
- **DNS**: `A` record `lavidacasa.guardianslegalsolutions.com` -> `187.127.188.22` (verified active)
- **Firewall Ports**: `22` (SSH), `80` (HTTP), `443` (HTTPS)

## 2. One-Command Deployment on VPS (`187.127.188.22`)

```bash
git clone https://github.com/naitik185700/la-vida-casa.git
cd la-vida-casa
chmod +x deploy/scripts/*.sh
sudo ./deploy/scripts/vps-setup.sh
```

- **Standalone VPS (port 80 free):** Automatically binds `80`/`443` and runs Let's Encrypt Certbot.
- **Co-hosted VPS (port 80 already used by another site):** Automatically binds La Vida Casa cleanly on `127.0.0.1:8085` (zero port conflicts!) and configures host Nginx `/etc/nginx/sites-available/lavidacasa.conf` + Certbot SSL for `lavidacasa.guardianslegalsolutions.com`.

## 3. Quick Fix If Port 80 Is Already In Use

If `docker compose` reports `failed to bind host port 0.0.0.0:80/tcp: address already in use`:

```bash
git pull origin main
echo "NGINX_HTTP_BIND=127.0.0.1:8085" >> .env
echo "NGINX_HTTPS_BIND=127.0.0.1:8443" >> .env
docker compose -f docker-compose.prod.yml up -d
cp deploy/nginx/host-vhost-lavidacasa.conf /etc/nginx/sites-available/lavidacasa.conf
ln -sf /etc/nginx/sites-available/lavidacasa.conf /etc/nginx/sites-enabled/lavidacasa.conf
nginx -t && systemctl reload nginx
certbot --nginx -d lavidacasa.guardianslegalsolutions.com
```

## 4. Database Backup & Restore

- **Automated daily backup:** Scheduled at 3:00 AM inside `backups/` (14-day retention).
- **Manual backup:** `./deploy/scripts/backup-db.sh`
- **Restore backup:** `./deploy/scripts/restore-db.sh backups/lavidacasa_YYYYMMDD_HHMMSS.sql.gz`

## 5. Updating After `git pull`

```bash
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
```
