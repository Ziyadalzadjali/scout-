# Project status

Updated 31 December 2026. Version 0.1.0.

**The first version is built and tested on invented data. It has never researched the live market, called a paid API, or run on the server.**

## Done and checked

| Part | How it was checked |
| --- | --- |
| Reading adverts, monthly rent, duplicates, scoring, budgets, finance, source scores | 134 automated tests pass, together with the four rows below |
| Sign-in, roles, validation, unsafe addresses, prompt injection, spending limits | Included above |
| Recovery: retries, stop, stuck runs, no double runs | Included above |
| The 12-step test from business idea to daily report | Included above |
| All n8n files match the app and hold no secrets | Included above |
| Dashboard, 20 pages in English on a desktop and Arabic on a phone | 5 browser tests pass: sign-in, all pages, adding, saving, confirming and rejecting a property, a new project, drafts and budgets |
| 14 n8n workflows | Imported into n8n 2.49.9. The daily chain ran in order on demo data. Error reporting worked |
| Map background | Real OpenStreetMap tiles loaded in the map page, in a browser |
| Docker image, both Compose files, account creation | Built and started here |
| Backup and restore | A changed database was restored from a backup |
| Nginx file | `nginx -t` passed, with the IPv6 line removed because the test machine has no IPv6 |

## Pending: built, never run against the real service

| Integration | What is needed |
| --- | --- |
| Brave Search, Tavily | A key in `.env`. **Without one there is no live research** |
| Anthropic, OpenAI, OpenRouter, local models | A key, or a local server. Optional |
| OpenStreetMap places (Overpass) | Nothing. From the build environment, overpass-api.de closed every connection, so try it on your laptop. If it fails there, set `OVERPASS_URL` to another Overpass server |
| Hostinger server, HTTPS, your existing n8n | Your approval, the domain name and access |

## Known limitations

- Rules for reading adverts were tuned on a small set of examples. Expect to correct some after the first live run.
- Search results show only part of an advert, so rent or size is often missing. Those properties go to "Rent not confirmed".
- Distances are straight lines. There is no traffic or footfall data, and the app says so.
- Google Places and image comparison are not built.
- Facebook, Instagram and similar sites need a login, so they are never read automatically. Add those adverts by hand or by CSV.
- OpenSooq's terms forbid scraping. Its adverts appear only when a search API returns them.
- Agent log messages are in English in the Arabic interface too.
- Rate limits are kept in memory, which is right for one running copy of the app.
- There is no separate lint step. Strict type checking is used.

## Market note

On 31 December 2026 the first five shop adverts of 32 to 51 m² on [dubizzle Oman](https://www.dubizzle.com.om/en/properties/properties-for-rent/commercial-for-rent/q-shop/) asked 250 to 500 OMR a month, all in Muscat. It is a very small sample, but 100 OMR looks tight in Muscat, so the other governorates matter.

## Next

1. Add a search key and run one day of research on the laptop.
2. Check about 20 results by hand and correct reading rules.
3. Approve the server installation and give the domain name.

Technical decisions are in [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md). Keys are in [docs/CREDENTIALS.md](docs/CREDENTIALS.md).
