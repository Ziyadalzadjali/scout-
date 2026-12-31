# How it is built

One Next.js application holds the website, the API and the agents. PostgreSQL with PostGIS holds everything it knows. n8n is an alarm clock: it starts steps and waits for them.

```
Browser ── Nginx ── Next.js app ── PostgreSQL + PostGIS
                       │  ▲
   search, AI, maps ◄──┘  └── n8n (private network, own token)
```

## Folders

| Folder | Holds |
| --- | --- |
| `app`, `components`, `features` | Pages and their parts |
| `lib` | API, sign-in, database, safe fetching, settings, translations |
| `services` | Rules without side effects: reading adverts, duplicates, scoring, finance |
| `agents` | The 12 agents. Each works through a context that logs, checks for a stop and limits spending |
| `providers` | Search, AI and maps, and the invented demo data |
| `workflows` | The 14 workflows and the code that runs them |
| `database` | Migrations and starting data |
| `n8n`, `deployment`, `docs`, `tests` | As named |

## A research day

1. **Discovery** searches for sources, follows links up to 3 levels and saves each candidate once.
2. **Validation** checks robots.txt, terms, relevance and a sample. Only permitted, free sources that pass become active.
3. **Search** plans queries (70% proven, 20% exploring, 10% experiments), saves each advert as it was found, then cleans and compares it.
4. **Location** measures mapped places at 0.5, 1, 3, 5 and 10 km in a straight line.
5. **Scoring** gives six parts, a range when facts are missing, and an evidence grade kept apart from the score.
6. **Reports** and, at night, **learning**.

## Decisions

| Decision | Why |
| --- | --- |
| Logic in the app, not in n8n | It can be tested, and a copy of a workflow cannot get around a limit |
| Rules first, AI only for wording and new ideas | Cheaper, repeatable, and the app works with no AI key |
| Drizzle with plain SQL migrations | PostGIS types, triggers and partial unique indexes stay visible. Applied files cannot be edited unnoticed |
| Unknown stays empty | A rent without a stated period is never treated as monthly. It goes to "Rent not confirmed" |
| Uncertain duplicates wait for a person | Agencies reuse one text for many units |
| The lock is a unique index in the database | Two runs of the same workflow cannot start, even from two places |
| Money is reserved before a call | Parallel calls cannot pass the limit together. The estimate stays counted if the call fails |
| Adverts found through a search API, not by crawling, unless a site permits it | Respects terms. OpenSooq's [terms](https://om.opensooq.com/en/termOfUse) forbid scraping |
| No message sending at all | You approve the exact text and recipient, then send it yourself |

## Learning

The learning engine does not train a model. It stores results per source, phrase and place, and changes only the research strategy in the database. An experiment counts as better only when the lower end of its likely range is above the comparison. Every strategy has a version, and an admin can go back to any of them. Budgets, permissions, scoring weights and code are out of its reach. New weights are only suggested.

## Security

- Passwords use scrypt, sessions are random and stored only as hashes, cookies are HttpOnly and SameSite.
- Every endpoint names the role it needs, and a test calls each one without sign-in and with too low a role.
- Unknown web addresses are checked before the request, the connection uses the checked address, and each redirect is checked again. Private, local and cloud metadata addresses are refused.
- Text from adverts reaches AI only as data, without tools. Its answer is wording and cannot change a score.
- Pages use a strict content policy with a new code for each request.
- Changes to budgets, sources, users and approvals are in the audit log.
