#!/usr/bin/env bash
set -euo pipefail

# PartShift PostgreSQL + PostGIS Restore Script
# Usage: DATABASE_URL=postgresql://... ./infra/scripts/restore-postgres.sh <dump_file>

DUMP_FILE="${1:-}"

if [[ -z "${DUMP_FILE}" || ! -f "${DUMP_FILE}" ]]; then
  echo "Usage: DATABASE_URL=postgresql://... $0 <path_to_dump_file>" >&2
  exit 1
fi

if [[ -z "${DATABASE_URL:-}" ]]; then
  echo "ERROR: DATABASE_URL is not set." >&2
  exit 1
fi

if [[ -f "${DUMP_FILE}.sha256" ]]; then
  echo "[PartShift] Verifying backup checksum..."
  sha256sum -c "${DUMP_FILE}.sha256"
fi

echo "[PartShift] Ensuring PostGIS extension exists before restore..."
psql "${DATABASE_URL}" -v ON_ERROR_STOP=1 -c "CREATE EXTENSION IF NOT EXISTS postgis;"

echo "[PartShift] Restoring ${DUMP_FILE}..."
pg_restore --clean --if-exists --no-owner --no-privileges --dbname="${DATABASE_URL}" "${DUMP_FILE}"

echo "[PartShift] Verifying restored row counts..."
psql "${DATABASE_URL}" -c "SELECT count(*) AS users FROM \"User\"; SELECT count(*) AS shifts FROM \"Shift\";"
echo "[PartShift] Restore complete."
