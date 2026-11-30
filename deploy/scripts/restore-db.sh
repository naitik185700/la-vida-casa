#!/usr/bin/env bash
set -euo pipefail

if [ "$#" -lt 1 ]; then
  echo "Usage: $0 <path-to-backup.sql.gz>"
  exit 1
fi

BACKUP_FILE="$1"
if [ ! -f "$BACKUP_FILE" ]; then
  echo "Backup file not found: $BACKUP_FILE"
  exit 1
fi

echo "Restoring ${BACKUP_FILE} into lavidacasa..."
gunzip -c "$BACKUP_FILE" | docker exec -i lavidacasa-postgres psql -U lavidacasa -d lavidacasa
echo "Database restore complete."
