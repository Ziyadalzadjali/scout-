#!/usr/bin/env bash
# Replaces the database with a backup. Saves the current one first and asks before it changes anything.
set -euo pipefail
file="$(realpath "${1:?Usage: deployment/scripts/restore.sh backups/scout-DATE.dump}")"
cd "$(dirname "$0")/../.."
compose=(docker compose --env-file .env.production -f deployment/docker-compose.production.yml)
"${compose[@]}" exec -T db pg_restore --list < "$file" > /dev/null
read -r -p "This replaces everything in the database with $(basename "$file"). Type RESTORE to go on: " answer
[ "$answer" = RESTORE ] || { echo "Nothing was changed."; exit 1; }
KEEP=1000 deployment/scripts/backup.sh
"${compose[@]}" stop app
"${compose[@]}" exec -T db psql -q -U scout -d postgres -v ON_ERROR_STOP=1 -c 'drop database scout with (force)' -c 'create database scout owner scout'
"${compose[@]}" exec -T db pg_restore -U scout -d scout --no-owner --exit-on-error < "$file"
"${compose[@]}" start app
echo "Restored $(basename "$file")."
