# Put it on your server

This is written for the Hostinger VPS with Ubuntu, 4 GB of memory, and an existing Nginx and n8n. Nothing here has been run on that server yet. The same Compose file, image, backup and restore were run in a test environment, and the Nginx file passed its syntax check there. HTTPS was not tested.

The app has its own Compose project, network, database volume and one local port (3100). It adds two new Nginx files and changes no existing one. In the test the app used about 75 MB of memory and the database about 100 MB, with fixed limits of 768 MB and 512 MB.

## Before you start: look, change nothing

```bash
free -h; df -h /; docker --version; docker compose version
docker ps --format 'table {{.Names}}\t{{.Networks}}\t{{.Ports}}'
sudo ss -ltnp | grep -E ':3100|:80|:443'      # 3100 must be free, or choose another APP_PORT
ls /etc/nginx/sites-enabled
```

## Steps

1. **DNS.** Point your subdomain, here `scout.example.com`, to the server.
2. **Code.** Put this folder in `/opt/property-scout` and go there. Building needs much more memory than running. If the server is short of it, build on the laptop and copy the image: `docker save property-scout:0.1.0 | gzip | ssh SERVER 'gunzip | docker load'`, and leave out `--build` below.
3. **Settings.** `cp .env.example .env.production && chmod 600 .env.production`, then set:
   - `APP_URL=https://scout.example.com`
   - `POSTGRES_PASSWORD` and `INTERNAL_API_TOKEN`: run `openssl rand -hex 32` once for each
   - your search key
4. **Start.**

   ```bash
   alias scout='docker compose --env-file .env.production -f deployment/docker-compose.production.yml'
   scout up -d --build
   scout ps                                       # app and db should say healthy
   curl -s http://127.0.0.1:3100/api/health       # {"status":"ok"}
   scout exec app node tools/create-user.cjs you@example.com "Your Name" admin
   ```

5. **Nginx and HTTPS.** These are new files. `nginx -t` must pass before the reload, so your other sites are not affected.

   ```bash
   sudo cp -n deployment/nginx/scout-proxy.conf /etc/nginx/snippets/scout-proxy.conf
   sudo cp -n deployment/nginx/scout.example.com.conf /etc/nginx/sites-available/scout.conf
   sudo sed -i 's/scout.example.com/YOUR.ADDRESS/' /etc/nginx/sites-available/scout.conf
   sudo ln -s /etc/nginx/sites-available/scout.conf /etc/nginx/sites-enabled/scout.conf
   sudo nginx -t && sudo systemctl reload nginx
   sudo certbot --nginx -d YOUR.ADDRESS           # changes only the file for this address
   ```

6. **n8n.** Connect your n8n container to the app's network. This adds a connection and does not restart n8n.

   ```bash
   docker network connect property-scout YOUR_N8N_CONTAINER
   ```

   Docker forgets this when the n8n container is recreated, for example after an update. Run it again then, or add the network to the n8n Compose file. If n8n runs without Docker, set `appUrl` to `http://127.0.0.1:3100`. Then follow [the import guide](../n8n/documentation/IMPORT.md).
7. **Backups.** Add to `crontab -e`, and copy the files to another place now and then:

   ```cron
   15 3 * * * cd /opt/property-scout && deployment/scripts/backup.sh >> backups/backup.log 2>&1
   ```

## Checklist

- [ ] `https://` opens the sign-in page, and `http://` leads to it
- [ ] `https://YOUR.ADDRESS/api/internal/due` answers 404
- [ ] `sudo ss -ltnp` shows no public PostgreSQL port, and 3100 only on 127.0.0.1
- [ ] Your other websites and n8n still work
- [ ] Budgets in **Settings** are what you want
- [ ] One source discovery run finished, and its cost is shown
- [ ] `deployment/scripts/backup.sh` made a file
- [ ] The server restarted once, and everything came back

## Update

```bash
deployment/scripts/backup.sh
# replace the code, then set the new SCOUT_VERSION in .env.production
scout up -d --build
```

## Roll back

1. Set `SCOUT_VERSION` back to the earlier number and run `scout up -d --no-build`. Older images stay on the server until you remove them.
2. If the update also changed the database, restore the backup from before it: `deployment/scripts/restore.sh backups/scout-DATE.dump`. It saves the current state first and asks you to type RESTORE.
3. To take the site offline: `sudo rm /etc/nginx/sites-enabled/scout.conf && sudo nginx -t && sudo systemctl reload nginx`, then `scout down`. The data stays in the volume `property-scout-db`.

## Care

- **Health:** Docker checks `/api/health` every 30 seconds, and it includes the database. Docker restarts an app that crashes, but not one that is only marked unhealthy. Point an uptime monitor at `/api/health` to be told.
- **Logs:** `scout logs -f app`. Docker keeps 5 files of 10 MB for each part. Ubuntu already rotates the Nginx logs.
