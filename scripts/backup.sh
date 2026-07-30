#!/bin/sh
set -eu

STAGING=$(mktemp -d)
trap 'rm -rf "$STAGING"' EXIT

TIMESTAMP=$(date -u +%Y%m%dT%H%M%SZ)
ARCHIVE_NAME="home-index-backup-${TIMESTAMP}.tar.gz"

echo "[backup] dumping database ${PGDATABASE}..."
pg_dump -Fc -f "$STAGING/db.dump"

echo "[backup] archiving photos..."
tar -czf "$STAGING/photos.tar.gz" -C /data/photos .

echo "[backup] bundling ${ARCHIVE_NAME}..."
tar -czf "$STAGING/$ARCHIVE_NAME" -C "$STAGING" db.dump photos.tar.gz

echo "[backup] uploading to ${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}/${ARCHIVE_NAME}..."
rclone copyto "$STAGING/$ARCHIVE_NAME" "${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}/${ARCHIVE_NAME}"

echo "[backup] rotating backups older than ${BACKUP_RETENTION_DAYS:-7} days..."
rclone delete "${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}" --min-age "${BACKUP_RETENTION_DAYS:-7}d"

echo "[backup] done: ${ARCHIVE_NAME}"
