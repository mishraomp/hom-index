#!/bin/sh
set -eu

FILENAME="${1:?Usage: restore.sh <filename> --yes}"
CONFIRM="${2:-}"

if [ "$CONFIRM" != "--yes" ]; then
  echo "[restore] this will REPLACE the live '${PGDATABASE}' database (items + flyway_schema_history)"
  echo "[restore] and REPLACE all contents of data/photos with the contents of:"
  echo "[restore]   ${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}/${FILENAME}"
  echo "[restore] re-run with --yes as the second argument to confirm."
  exit 1
fi

if ! rclone lsf "${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}" | grep -Fxq "$FILENAME"; then
  echo "[restore] '${FILENAME}' not found in ${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}"
  echo "[restore] run: rclone lsf ${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}   to see available backups"
  exit 1
fi

STAGING=$(mktemp -d)
trap 'rm -rf "$STAGING"' EXIT

echo "[restore] downloading ${FILENAME}..."
rclone copyto "${RCLONE_REMOTE}:${RCLONE_BACKUP_FOLDER}/${FILENAME}" "$STAGING/$FILENAME"

echo "[restore] extracting..."
tar -xzf "$STAGING/$FILENAME" -C "$STAGING"

echo "[restore] restoring database ${PGDATABASE}..."
pg_restore --clean --if-exists --no-owner -d "$PGDATABASE" "$STAGING/db.dump"

echo "[restore] replacing data/photos..."
find /data/photos -mindepth 1 -delete
tar -xzf "$STAGING/photos.tar.gz" -C /data/photos

echo "[restore] done. If migrations have shipped since this backup was taken, run:"
echo "[restore]   podman compose run --rm flyway"
