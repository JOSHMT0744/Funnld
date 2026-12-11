#!/usr/bin/env bash
# Copies the pipeline's data (deals.csv, events.csv and the JSON settings)
# out of its Docker volume into $PIPELINE_BACKUP_DIR/pipeline-<date>.tar.gz
# (default ~/pipeline-backups), and deletes copies older than 30 days.
# Run it from the folder with the app's docker-compose.yml, or set
# PIPELINE_APP_DIR; the Compose service is PIPELINE_SERVICE (default
# funnld).
#
# Nightly from a systemd timer (or cron), set up once with sudo, with
# <user> and <app-dir> filled in:
#
#   /etc/systemd/system/pipeline-backup.service
#     [Service]
#     Type=oneshot
#     User=<user>
#     Environment=PIPELINE_APP_DIR=<app-dir>
#     ExecStart=/bin/bash -c "mkdir -p %h/pipeline-backups && bash <app-dir>/deploy/pipeline-backup.sh >> %h/pipeline-backups/backup.log 2>&1"
#
#   /etc/systemd/system/pipeline-backup.timer
#     [Timer]
#     OnCalendar=*-*-* 03:15:00
#     Persistent=true
#     [Install]
#     WantedBy=timers.target
#
#   sudo systemctl daemon-reload && sudo systemctl enable --now pipeline-backup.timer
#
# Check it with: systemctl list-timers pipeline-backup.timer; tail ~/pipeline-backups/backup.log
#
# The store also keeps its own copies in the volume's backups/ folder
# before every import or delete; this is the copy outside the container.
# To get them onto a laptop as well:
#
#   scp '<user>@<server>:pipeline-backups/*.tar.gz' .
set -euo pipefail

DEST="${PIPELINE_BACKUP_DIR:-$HOME/pipeline-backups}"
KEEP_DAYS=30
mkdir -p "$DEST"

tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT

cd "${PIPELINE_APP_DIR:-$HOME/funnld}"
docker compose cp "${PIPELINE_SERVICE:-funnld}:/app/data/." "$tmp/"
rm -rf "$tmp/backups"

if ! ls "$tmp"/*.csv >/dev/null 2>&1; then
  echo "$(date -u +%FT%TZ) nothing to back up yet"
  exit 0
fi

out="$DEST/pipeline-$(date -u +%F).tar.gz"
tar -czf "$out" -C "$tmp" .
find "$DEST" -name 'pipeline-*.tar.gz' -mtime +"$KEEP_DAYS" -delete
echo "$(date -u +%FT%TZ) saved $out"
