# AI Property Scout Oman

A private website that looks for small commercial spaces in Oman, scores each one for your business, and shows the evidence behind every score. The first project, "3D Printing and Design Center", is already set up: all 11 governorates, up to 100 OMR a month, 20 to 40 m², with a separate group for rents up to 130 OMR that need negotiation.

What works and what is still untested is listed honestly in [PROJECT_STATUS.md](PROJECT_STATUS.md).

## Start on your laptop

You need [Docker Desktop](https://www.docker.com/products/docker-desktop/). Open a terminal in this folder.

1. Copy the settings file: `cp .env.example .env` (Windows PowerShell: `copy .env.example .env`).
2. Start everything. The first time takes a few minutes.

   ```bash
   docker compose up -d --build
   ```

3. Create your account. It asks for a password of 12 or more characters.

   ```bash
   docker compose exec app node tools/create-user.cjs you@example.com "Your Name" admin
   ```

4. Open http://localhost:3000 and sign in.

The pages are empty at first, because nothing has been researched yet. For live research add a search key to `.env` ([how to get one](docs/CREDENTIALS.md)), run `docker compose up -d` again, then choose **Agent control > Start research now**.

To stop: `docker compose down`. Your data stays. `docker compose down -v` deletes it.

### Look around with invented data

This starts a second, separate copy on port 3001. Every page carries a demo banner.

```bash
SCOUT_DEMO_MODE=true APP_PORT=3001 DB_PORT=5434 docker compose -p scout-demo up -d --build
docker compose -p scout-demo exec app node tools/create-user.cjs you@example.com "Your Name" admin
```

In Windows PowerShell, set the three values first: `$env:SCOUT_DEMO_MODE="true"; $env:APP_PORT="3001"; $env:DB_PORT="5434"`. Close that window afterwards.

Then choose **Start research now**. Remove the copy with `docker compose -p scout-demo down -v`.

## Work on the code

You need Node.js 22 or newer.

```bash
npm ci
docker compose up -d db                  # PostgreSQL with PostGIS on port 5433
# in .env: DATABASE_URL=postgresql://scout:scout_dev@localhost:5433/scout
npm run db:setup                         # tables and starting data
npm run user:create -- you@example.com "Your Name" admin
npm run dev                              # http://localhost:3000
```

For AI on your own machine: `ant auth login   # or set ANTHROPIC_API_KEY, ant CLI: https://platform.claude.com/docs/en/cli-sdks-libraries/cli/quickstart`. The app itself reads `ANTHROPIC_API_KEY`, so set the key in `.env` for the dashboard and Docker.

| Command | What it does |
| --- | --- |
| `npm test` | Unit, API, security and end-to-end tests. Empties the test database |
| `npm run test:ui` | Browser tests against a build. Run `npm run build` first |
| `npm run typecheck` | Checks types |
| `npm run agent -- WF03` | Runs one workflow from the terminal |
| `npm run n8n:build` | Writes the n8n files again after a change |
| `npm run docs:api` | Writes the API reference again |

Tests use `postgresql://scout:scout_dev@localhost:5432/scout_test`. Set `TEST_DATABASE_URL` and `UI_DATABASE_URL` for another address. The name must contain "test". Create it once: `docker compose exec db createdb -U scout scout_test`. Browser tests need Chrome: set `CHROME_PATH`, or run `npx playwright install chromium`.

## More

- [Keys and costs](docs/CREDENTIALS.md)
- [Import the n8n workflows](n8n/documentation/IMPORT.md)
- [Put it on your server](docs/DEPLOYMENT.md), with checklist, backup and rollback
- [How it is built](docs/ARCHITECTURE.md) and the [plan](docs/IMPLEMENTATION_PLAN.md)
- [API reference](docs/API.md)
