# Morning Call — setup

Everything here runs on free tiers: YouTube Data API v3, Gemini (Google AI Studio), Neon and Vercel Hobby.

Copy `.env.example` to `.env.local` and fill in each value below.

```bash
cp .env.example .env.local
```

## Keys

| Variable | Where it comes from |
| --- | --- |
| `DATABASE_URL` | Neon console → your project → **Connection details** → copy the *pooled* connection string (`postgresql://…-pooler…/neondb?sslmode=require`). |
| `GEMINI_API_KEY` | aistudio.google.com → **Get API key**. One key; on a 429 the app retries 3 times with backoff, then shows "Busy right now, try again in a minute". |
| `LLM_MODEL` | A Gemini Flash / Flash-Lite model marked free for your key in AI Studio (Settings → Rate limits), e.g. `gemini-3.5-flash` or `gemini-3.5-flash-lite`. |
| `YOUTUBE_API_KEY` | Follows [Google's registering-an-application guide](https://developers.google.com/youtube/registering_an_application): console.cloud.google.com → create/select a project → **APIs & Services → Library** → enable **YouTube Data API v3** → **Credentials → Create credentials → API key**. The key must start with `AIza`. Restrict it to YouTube Data API v3. Free quota is 10,000 units/day. |

## Run locally

```bash
npm install
npx drizzle-kit push      # creates tables in Neon
npm run dev               # http://localhost:3000
```

The app runs without `DATABASE_URL` (no caching, no logging).

## LLM use

- Every LLM request is logged in `llm_log`; `GET /api/health` returns DB status and today's call count.
- Output is cached in `llm_cache` by a hash of model + prompt, so the same input is never sent twice. Output that fails validation isn't cached.

## Quota

| Call | Units |
| --- | --- |
| Handle / channel link → `channels.list` | 1 |
| Brand name → `search.list` (cached 24h) + `channels.list` | 101 |
| Last 50 uploads → `playlistItems.list` + `videos.list` | 2 |

Every call is logged in the `quota_log` table.

## Seed the homepage examples

```bash
npm run seed                                   # Bombay Shaving Company, Mamaearth, @boat-lifestyle
npm run seed -- "Brand A" "@handle" "Brand C"  # names are searched, @handles resolved exactly
```

Seeded analyses never expire, so the examples open instantly.

## Deploy

The GitHub repo is connected to Vercel: pushing to `main` deploys production. Set the same variables under Vercel → **Settings → Environment Variables**.
