# Keys and costs

All keys go in `.env` on your laptop, or `.env.production` on the server. Restart the app after a change. Keys are never shown in the dashboard, stored in the database or written into n8n files.

| Key | Needed for | Cost |
| --- | --- | --- |
| `BRAVE_SEARCH_API_KEY` | Finding adverts and new sources. Without a search key there is no live research | $5 per 1,000 searches, with $5 of free credit each month (checked 31 December 2026 on the [Brave price page](https://api-dashboard.search.brave.com/documentation/pricing)) |
| `TAVILY_API_KEY` | An alternative to Brave | See their price page |
| `ANTHROPIC_API_KEY` | Optional. Short written explanations and analysis of new business ideas | Pay per use. A Claude or ChatGPT subscription does not include API credit |
| `INTERNAL_API_TOKEN` | n8n | Free. Create it with `openssl rand -hex 32` |

## Spending limits

The app checks the limit before every paid call and stops when it is reached. The starting limits are $0.25 a day and $5 a month for search, and the same for AI. Only an admin can change them, in **Settings**. Agents cannot.

The normal daily plan uses about 24 property searches, up to 8 discovery searches, and a few for competitors, leads and source tests. With Brave that is roughly $0.20 a day, so a full month would come to about $6 before the free credit. The $5 monthly limit stops it before that.

## AI models

With an Anthropic key, short texts use `claude-haiku-5-5` and requests you start yourself use `claude-opus-5-6`. Opus 5.6 needs an account that allows 30-day data retention. To choose others, set `AI_MODEL_FAST` and `AI_MODEL_SMART`.

For OpenAI and OpenRouter, set both model names and both prices (`AI_PRICE_FAST`, `AI_PRICE_SMART`), because the app refuses to spend when it does not know the price. For a local model set `AI_PROVIDER=local`, `LOCAL_AI_BASE_URL` and both model names. Do not run a local model on the 4 GB server.

## Test a key

1. Put the key in `.env` and restart.
2. Open **Agent control** and start **Source discovery** in the workflow list.
3. Check the activity list for the searches and **Settings** for the cost.
