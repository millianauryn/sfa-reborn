#!/usr/bin/env bash
# Backup database produksi SFA Reborn (MariaDB via compose) + foto upload.
# Pakai: ./scripts/backup.sh   (jalankan berkala, mis. cron harian)
# Restore: gunzip -c backups/sfa-*.sql.gz | kiri exec -T db mariadb -u"$DB_USER" -p"$DB_PASSWORD" "$DB_NAME"
set -euo pipefail

cd "$(dirname "$0")/.."
ENV_FILE="${ENV_FILE:-.env.production}"

if [ -f "$ENV_FILE" ]; then
  set -a; . "$ENV_FILE"; set +a
fi
DB_NAME="${DB_NAME:-sfa_return}"
DB_USER="${DB_USER:-sfa}"
: "${DB_PASSWORD:?DB_PASSWORD wajib diisi}"

STAMP="$(date +%Y%m%d-%H%M%S)"
mkdir -p backups

COMPOSE="kiri compose --env-file $ENV_FILE -f compose.prod.yml"
$COMPOSE exec -T db mysqldump -u"$DB_USER" -p"$DB_PASSWORD" "$DB_NAME" \
  | gzip > "backups/sfa-db-$STAMP.sql.gz"

# Foto upload tersimpan di volume backend_data:/app/data/uploads.
$COMPOSE exec -T backend tar -czf - -C /app/data uploads 2>/dev/null \
  | gzip > "backups/sfa-uploads-$STAMP.tar.gz" || true

# Retensi 14 hari.
find backups -name 'sfa-*' -type f -mtime +14 -delete

echo "Backup selesai: backups/sfa-db-$STAMP.sql.gz"
