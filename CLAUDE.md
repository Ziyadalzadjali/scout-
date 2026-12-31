# Working on this project

Read PROJECT_STATUS.md first, and update it and CHANGELOG.md when a phase is finished.

## Commands

- `npm run typecheck`, `npm test`, `npm run build && npm run test:ui`
- After changing `workflows/definitions.ts` or the generator: `npm run n8n:build`. After changing routes: `npm run docs:api`.

## Rules that must hold

1. Unknown facts stay null. Never guess a price, period, size, coordinate or contact.
2. A rent without a stated period is never monthly.
3. Paid calls go only through `spend`, `webSearch` or `askAi` in `lib/context.ts`.
4. Untrusted URLs go only through `ctx.fetcher`. Never call `fetch` on a URL from an advert or a search result.
5. Text from outside goes to AI only as JSON data in the user message, and AI never gets tools.
6. Agents never write budgets, permissions, weights, users or code. People do, through the API.
7. Nothing sends messages. Do not add sending without the owner's explicit approval.
8. Uncertain duplicates are never merged automatically.
9. Respect robots.txt and terms. A source with permission `prohibited` is never crawled.
10. Demo data uses `.example` domains, lives in `providers/fixtures`, and always shows the banner.
11. Applied migrations are never edited. Add a new file.
12. Every endpoint is declared in `lib/api/routes.ts` with a role, a body schema and a summary.
13. Interface text goes through `t("English sentence")` with its Arabic in `lib/i18n-ar.ts`. A test fails when one is missing.
14. Ask the owner before deploying, paying, contacting anyone, deleting data, or touching the server's existing Nginx, n8n or websites.
15. Never say an integration works before it ran against the real service.
