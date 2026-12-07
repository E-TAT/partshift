#!/usr/bin/env bash
set -euo pipefail

# PartShift PostgreSQL + PostGIS Backup Script
# Usage: DATABASE_URL=postgresql://... ./infra/scripts/backup-postgres.sh [output_dir]

BACKUP_DIR="${1:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
OUT_FILE="${BACKUP_DIR}/partshift_${TIMESTAMP}.dump"

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

mkdir -p "${BACKUP_DIR}"
echo "[PartShift] Creating compressed custom-format PostgreSQL backup at ${OUT_FILE}..."
pg_dump "${DATABASE_URL}" --format=custom --no-owner --no-privileges --file="${OUT_FILE}"

sha256sum "${OUT_FILE}" > "${OUT_FILE}.sha256"
echo "[PartShift] Backup complete: ${OUT_FILE}"
echo "[PartShift] Checksum written: ${OUT_FILE}.sha256"
