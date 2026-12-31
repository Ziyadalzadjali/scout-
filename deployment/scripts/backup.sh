#!/usr/bin/env bash
# Saves the database to backups/ and keeps the newest 14. Run daily from cron. Reads only.
set -euo pipefail
cd "$(dirname "$0")/../.."
umask 077; mkdir -p backups
compose=(docker compose --env-file .env.production -f deployment/docker-compose.production.yml)
file="backups/scout-$(date +%Y%m%d-%H%M%S).dump"
trap 'rm -f "$file.part"' EXIT
"${compose[@]}" exec -T db pg_dump -U scout -d scout -Fc > "$file.part"
"${compose[@]}" exec -T db pg_restore --list < "$file.part" > /dev/null   # proves the file can be read
mv "$file.part" "$file"
ls -1t backups/scout-*.dump | tail -n +"$(( ${KEEP:-14} + 1 ))" | xargs -r rm --
echo "Saved $file ($(du -h "$file" | cut -f1))"
