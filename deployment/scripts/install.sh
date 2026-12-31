#!/usr/bin/env bash
# First installation: deployment/scripts/install.sh scout.example.com
# Starts the app on 127.0.0.1 only. Changes no Nginx file, no other container and no firewall rule.
set -euo pipefail
domain="${1:?Usage: deployment/scripts/install.sh your.address}"; cd "$(dirname "$0")/../.."
port="${APP_PORT:-3100}"
if [ ! -f .env.production ]; then
  if docker volume inspect property-scout-db > /dev/null 2>&1; then echo "A property-scout database already exists but .env.production is missing. Stopping."; exit 1; fi
  if ss -ltn | grep -q ":$port "; then echo "Port $port is in use. Run again with APP_PORT=another."; exit 1; fi
  umask 077; cp .env.example .env.production
  sed -i "s|^APP_URL=.*|APP_URL=https://$domain|; s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(openssl rand -hex 32)|; s|^INTERNAL_API_TOKEN=.*|INTERNAL_API_TOKEN=$(openssl rand -hex 32)|; s|^APP_PORT=.*|APP_PORT=$port|" .env.production
  echo "Wrote .env.production with new secrets."
fi
available=$(awk '/MemAvailable/ {print int($2/1024)}' /proc/meminfo)
if [ "$available" -lt 700 ]; then echo "Only $available MB of memory is free. Stopping, so your other services stay safe."; exit 1; fi
docker compose --env-file .env.production -f deployment/docker-compose.production.yml up -d --build
port=$(sed -n 's/^APP_PORT=//p' .env.production)
for _ in $(seq 30); do curl -fsS "http://127.0.0.1:$port/api/health" && { echo; echo "The app is running on 127.0.0.1:$port."; exit 0; }; sleep 2; done
echo "The app did not answer. See: docker compose --env-file .env.production -f deployment/docker-compose.production.yml logs"; exit 1
