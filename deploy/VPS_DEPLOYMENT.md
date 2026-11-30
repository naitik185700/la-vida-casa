# La Vida Casa — VPS Production Deployment Guide

This guide deploys **La Vida Casa** onto any fresh Ubuntu 22.04 / 24.04 or Debian 12 VPS using Docker Compose, PostgreSQL 16, NestJS, Next.js, and Nginx (with optional free Let's Encrypt HTTPS).

## 1. Minimum VPS Requirements
- **OS**: Ubuntu 22.04+ / Debian 12+
- **Specs**: 2 vCPU, 2 GB RAM (4 GB recommended), 20 GB SSD
- **Ports Open**: `22` (SSH), `80` (HTTP), `443` (HTTPS)

## 2. Quick One-Command Deployment

```bash
git clone https://github.com/naitik185700/la-vida-casa.git
cd la-vida-casa
chmod +x deploy/scripts/*.sh
sudo ./deploy/scripts/vps-setup.sh
```

What `vps-setup.sh` does automatically:
1. Installs Docker & Docker Compose plugin if missing.
2. Generates secure `.env` secrets (`POSTGRES_PASSWORD`, `JWT_SECRET`, `JWT_REFRESH_SECRET`) and asks for your Owner credentials and optional domain/IP.
3. Opens UFW ports `22`, `80`, and `443`.
4. Builds & runs `postgres`, `api`, `web`, and `nginx` via `docker-compose.prod.yml`.
5. Automatically applies Prisma migrations (`prisma migrate deploy`) and seeds the 12-category La Vida Casa menu idempotently (`node apps/api/dist/prisma/seed.js`).
6. Installs a daily 3:00 AM automated PostgreSQL backup cron job into `backups/`.

Open `http://YOUR_VPS_IP` in your browser!

## 3. Enable HTTPS (Custom Domain + Let's Encrypt SSL)

Point your domain's `A` record (e.g., `pos.lavidacasa.in`) to your VPS IP address, then run:

```bash
sudo ./deploy/scripts/enable-ssl.sh pos.lavidacasa.in yashveerog@lavidacasa.in
```

Your cafe POS is now served over HTTPS (`https://pos.lavidacasa.in`) with HTTP-to-HTTPS redirect and HSTS enabled.

To set up automatic SSL renewal, add to root crontab (`crontab -e`):
```cron
0 4 1 * * docker run --rm -v /path/to/la-vida-casa/deploy/certbot/www:/var/www/certbot -v /path/to/la-vida-casa/deploy/certbot/conf:/etc/letsencrypt certbot/certbot renew --quiet && docker compose -f /path/to/la-vida-casa/docker-compose.prod.yml exec nginx nginx -s reload
```

## 4. Database Backup & Restore

- **Manual backup:** `./deploy/scripts/backup-db.sh`
- **Restore backup:** `./deploy/scripts/restore-db.sh backups/lavidacasa_YYYYMMDD_HHMMSS.sql.gz`

## 5. Updating After `git pull`

```bash
git pull origin main
docker compose -f docker-compose.prod.yml up -d --build
```
