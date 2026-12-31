#!/usr/bin/env bash
# Looks at the server before an installation. Changes nothing and prints no secrets.
echo "== System"; uname -m; . /etc/os-release; echo "$PRETTY_NAME"; free -h; df -h / | tail -1
echo "== Docker"; docker --version; docker compose version; docker ps --format 'table {{.Names}}\t{{.Image}}\t{{.Networks}}\t{{.Ports}}'
echo "== Ports 80, 443, 3100"; ss -ltnp 2>/dev/null | grep -E ':(80|443|3100|5678)\b'
echo "== Nginx"; command -v nginx && nginx -v 2>&1; ls /etc/nginx/sites-enabled /etc/nginx/conf.d 2>/dev/null; command -v certbot
echo "== Already here?"; ls -d /opt/property-scout 2>/dev/null; docker volume ls -q | grep property-scout
[ -n "${1:-}" ] && { echo "== DNS for $1"; getent ahostsv4 "$1" | awk '{print $1}' | sort -u; echo "this server:"; hostname -I; }
exit 0
