#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/../.." && pwd)"
BACKUP_DIR="${ROOT_DIR}/backups"
mkdir -p "$BACKUP_DIR"

STAMP="$(date +%Y%m%d_%H%M%S)"
OUT_FILE="${BACKUP_DIR}/lavidacasa_${STAMP}.sql.gz"

docker exec lavidacasa-postgres pg_dump -U lavidacasa -d lavidacasa | gzip > "$OUT_FILE"
echo "Backup saved: ${OUT_FILE}"

# Keep last 14 days of backups
find "$BACKUP_DIR" -name "lavidacasa_*.sql.gz" -type f -mtime +14 -delete
