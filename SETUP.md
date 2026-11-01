# Morning Call — setup

Copy `.env.example` to `.env.local` and fill in each value below.

```bash
cp .env.example .env.local
```

## Keys

| Variable | Where it comes from |
| --- | --- |
| `DATABASE_URL` | Neon console → your project → **Connection details** → copy the *pooled* connection string (`postgresql://…-pooler…/neondb?sslmode=require`). |
| `GEMINI_API_KEYS` | aistudio.google.com → **Get API key**. Several keys can be listed, comma-separated: on an auth, quota or overload error the next key is tried, then each model in `LLM_FALLBACK_MODELS`. |
| `LLM_MODEL` / `LLM_FALLBACK_MODELS` | Gemini model IDs, e.g. `gemini-3.5-flash` with fallback `gemini-2.5-flash` (a full analysis takes about 10s). A Claude model ID works too if you use `ANTHROPIC_API_KEY` instead of Gemini. |
| `ANTHROPIC_API_KEY` | Optional alternative to Gemini: console.anthropic.com → **API Keys**. |
| `YOUTUBE_API_KEY` | Follows [Google's registering-an-application guide](https://developers.google.com/youtube/registering_an_application): console.cloud.google.com → create/select a project → **APIs & Services → Library** → enable **YouTube Data API v3** → **APIs & Services → Credentials → Create credentials → API key**. The key must start with `AIza`. The newer `AQ.` keys (like the ones AI Studio issues) are rejected by the YouTube API with "API keys are not supported by this API". Restrict the key to YouTube Data API v3. Free quota is 10,000 units/day. |
| `TRIBE_WORKER_URL` | Printed by `modal deploy` (see below), e.g. `https://<you>--morning-call-tribe-tribe-web.modal.run`. |
| `TRIBE_WORKER_SECRET` | Any long random string you make up, e.g. `openssl rand -hex 32`. The same value goes into Vercel and the Modal secret. |
| `HF_TOKEN` | huggingface.co → **Settings → Access Tokens** → *Read* token. On the same account, open the Llama 3.2 model page TRIBE v2 uses (`meta-llama/Llama-3.2-3B`; check the tribev2 README if it changes) and request access. This one goes into Modal only, not Vercel. |

## Run locally

```bash
npm install
npx drizzle-kit push      # creates tables in Neon
npm run dev               # http://localhost:3000
```

The app runs without `DATABASE_URL` (no caching, no logging) and without the worker (brain check shows "unavailable").

## Quota

| Call | Units |
| --- | --- |
| Handle / channel link → `channels.list` | 1 |
| Brand name → `search.list` (cached 24h) + `channels.list` | 101 |
| Last 50 uploads → `playlistItems.list` + `videos.list` | 2 |

Every call is logged in the `quota_log` table.

## TRIBE v2 worker (Modal)

```bash
pip install modal
modal setup
modal secret create morning-call-tribe HF_TOKEN=hf_xxx TRIBE_WORKER_SECRET=same-as-vercel
cd worker && modal deploy app.py
```

- **License:** TRIBE v2 weights and code are CC BY-NC 4.0, which allows research and non-commercial use only. Using the brain check in a paid or for-profit product needs separate permission from Meta. The app shows the required note under every chart. If this goes commercial, leave `TRIBE_WORKER_URL` empty and the brain check turns itself off.
- **Accounts:** a Modal account (modal.com) **with a payment method on file**, because Modal won't run any GPU function, even a T4, without one. The free plan still includes $30/month of credit; set a spend limit under Settings → Usage.
- **Llama 3.2 without Hugging Face:** `facebook/tribev2` is public. The only gated piece is Llama 3.2, and setting `TRIBE_TEXT_MODEL=unsloth/Llama-3.2-3B` in the Modal secret loads a public copy with byte-identical file sizes. To use Meta's own repo instead, leave that unset and add `HF_TOKEN` (with access granted on `meta-llama/Llama-3.2-3B`). The Llama 3.2 Community License applies either way; the footer carries the required "Built with Llama".
- **GPU:** A10G by default. Override at deploy time with `TRIBE_GPU=L4 modal deploy app.py` (or `L40S`, `A100`).
- **How a script is processed** (from the tribev2 code): gTTS speaks the text, then whisperx (`large-v3`, started via `uvx`) produces word timings, then TRIBE predicts. Word timestamps are in English mode, so Hinglish scripts still run but their word-to-sentence mapping is rougher.
- The first prediction after deploy downloads several large models (TRIBE, Llama 3.2 3B, the video/audio encoders, whisperx). They're saved to the volume, so later cold starts only load them.
- Runs on an A10G. Weights are cached in the `tribe-cache` Modal Volume, and script results in the `tribe-results` Modal Dict.
- The first call after idle is a cold start (model load), which can take a few minutes. The app waits up to 3 minutes, then shows "Brain check unavailable right now".
- `GET /health` returns `{"ok": true}` once the model has loaded. If it shows a gated-model error, the HF account hasn't been granted Llama 3.2 access yet.
- Set `ALLOWED_ORIGINS=https://your-app.vercel.app` in the Modal secret to lock CORS to your site.
- If A10G runs out of memory, change `gpu="A10G"` to `"L40S"` or `"A100"` in `worker/app.py`.

### Test on Colab first

Upload `worker/tribe_core.py` and `worker/run_local.py` to a GPU Colab, then follow the docstring at the top of `run_local.py`. Check that `times` start near 0 and match the script length. If the response looks 5 seconds late, set `LAG_SHIFT_S=5`.

## Seed the homepage examples

With all keys set:

```bash
npm run seed                                   # Bombay Shaving Company, Mamaearth, boAt
npm run seed -- "Brand A" "Brand B" "Brand C"  # or your own picks
```

This caches each analysis (it never expires for featured brands) and warms the worker's cache for their scripts.

## Deploy to Vercel

Import the repo, add every variable except `HF_TOKEN` under **Settings → Environment Variables**, and deploy. The brand page needs up to 60s of function time.
