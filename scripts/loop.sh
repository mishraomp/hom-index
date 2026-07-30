#!/bin/sh
set -eu

while true; do
  /scripts/backup.sh
  sleep 86400
done
