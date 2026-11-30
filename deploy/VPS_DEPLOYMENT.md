# La Vida Casa — VPS Production Deployment Guide

Configured for **`lavidacasa.guardianslegalsolutions.com`** (VPS IP: `187.127.188.22`) using Docker Compose, PostgreSQL 16, NestJS, Next.js, Nginx, and Let's Encrypt HTTPS.

## 1. Minimum VPS Requirements
- **OS**: Ubuntu 22.04+ / Debian 12+
- **Specs**: 2 vCPU, 2 GB RAM (4 GB recommended), 20 GB SSD
- **DNS**: `A` record `lavidacasa.guardianslegalsolutions.com` -> `187.127.188.22` (verified active)
- **Firewall Ports**: `22` (SSH), `80` (HTTP), `443` (HTTPS)

## 2. One-Command Deployment on VPS (`187.127.188.22`)

SSH into your VPS (`ssh root@187.127.188.22`) and run:

```bash
git clone https://github.com/naitik185700/la-vida-casa.git
cd la-vida-casa
chmod +x deploy/scripts/*.sh
sudo ./deploy/scripts/vps-setup.sh
```

During setup:
1. Accept `yashveerog@lavidacasa.in` (or enter email) and enter your desired Owner password.
2. Accept `lavidacasa.guardianslegalsolutions.com` as the cafe domain.
3. Choose `Y` when asked to enable free Let's Encrypt HTTPS immediately.

Once finished, open **`https://lavidacasa.guardianslegalsolutions.com`**!

## 3. Manual HTTPS Activation (If Skipped During Setup)

```bash
sudo ./deploy/scripts/enable-ssl.sh lavidacasa.guardianslegalsolutions.com yashveerog@lavidacasa.in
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
