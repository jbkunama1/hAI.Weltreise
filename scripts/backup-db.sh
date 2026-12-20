#!/usr/bin/env sh
set -eu

# Online-sicheres SQLite-Backup (WAL-kompatibel) mit 14-Tage-Rotation
DB_FILE="${SQLITE_PATH:-./data/spiel.db}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
RETENTION_DAYS="${RETENTION_DAYS:-14}"
STAMP="$(date -u +%Y%m%dT%H%M%SZ)"

if [ ! -f "$DB_FILE" ]; then
  echo "Fehler: Datenbankdatei nicht gefunden: $DB_FILE" >&2
  exit 1
fi

mkdir -p "$BACKUP_DIR"
OUT_FILE="${BACKUP_DIR}/spiel_${STAMP}.db"

if command -v sqlite3 >/dev/null 2>&1; then
  sqlite3 "$DB_FILE" ".backup '${OUT_FILE}'"
else
  # Fallback über Node + better-sqlite3, falls sqlite3-CLI auf dem Host fehlt
  node --input-type=module -e "
    import Database from 'better-sqlite3';
    const db = new Database(process.argv[1], { readonly: true });
    await db.backup(process.argv[2]);
    db.close();
  " "$DB_FILE" "$OUT_FILE"
fi

gzip -f "$OUT_FILE"
find "$BACKUP_DIR" -type f -name 'spiel_*.db.gz' -mtime +"$RETENTION_DAYS" -delete

echo "Backup erstellt: ${OUT_FILE}.gz"
