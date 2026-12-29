# Build

Snapstudy is a static site at the repo root plus Cloudflare Pages Functions under `functions/api/`. There is no framework, no bundler and no `package.json`. Nothing is compiled: the files in the repo are the files the browser gets, and a push to `main` deploys them as they are.

The user-facing description is in [README.md](README.md). This file is how the thing is put together and how to run it.

## What runs where

**In the browser.** `index.html` loads `app.js` (home, upload, reel editor, reader, quiz, course), `explain.js` (the whiteboard lesson), `scene.js` (the drawn scenes), `app.css` and `explain.css`, and `sync.js` with `profiles.js` for optional account and progress sync. `sw.js` caches the shell and the built-in course audio so the app opens offline.

**Text extraction, also in the browser.** PDF through pdf.js (`libs/pdf.min.mjs` plus its worker), PPTX through JSZip reading the slide XML, DOCX through mammoth, and TXT or MD as they are. A photo is never converted to text first: the image itself is sent to the model. Files stay on the device.

**On Cloudflare, as Pages Functions.**

| Route | File | What it does |
| --- | --- | --- |
| `POST /api/generate` | `functions/api/generate.ts` | Reads a page photo as an image, then writes the reel: style, three cards and one quiz question as one JSON reply |
| `POST /api/explain` | `functions/api/explain.ts` | Plans a whiteboard lesson of four steps, then the check question |
| `POST /api/tts` | `functions/api/tts.ts` | Workers AI text-to-speech, Deepgram Aura-2, speaker Athena |
| `POST /api/chat` | `functions/api/chat.ts` | The study chat: last few turns in, Gemma reply out |
| `GET /api/quota` | `functions/api/quota.ts` | Whether a key is configured, and the daily allowance the app displays |
| `GET /api/stock` | `functions/api/stock.ts` | Keyless picture lookup from Openverse, then Wikimedia Commons; not a model |

**Models.** Gemma 4 through the Gemini API at `https://generativelanguage.googleapis.com/v1beta`: `gemma-4-26b-a4b-it` first, `gemma-4-31b-it` after the primary's retries fail. The key is read from `env.GEMMA_API_KEY` and sent in the `x-goog-api-key` header, so it never appears in a URL and never reaches the browser. No other model is called anywhere.

## Configuration

| Name | Where | What |
| --- | --- | --- |
| `GEMMA_API_KEY` | Cloudflare secret, or `.dev.vars` locally | Google AI Studio key with Gemma access |
| `GEMMA_MODEL_PRIMARY` | plain variable | Defaults to `gemma-4-26b-a4b-it` |
| `GEMMA_MODEL_FALLBACK` | plain variable | Defaults to `gemma-4-31b-it` |
| `AI` | Workers AI binding | Needed by `/api/tts` only |

`.dev.vars` is gitignored. `.dev.vars.example` is the file to copy.

## Run it locally

```bash
git clone https://github.com/saishivasanjeethpaikarao-jpg/snapstudy.git
cd snapstudy
cp .dev.vars.example .dev.vars    # put your Google AI Studio key in GEMMA_API_KEY
npx wrangler pages dev .
```

Open the address wrangler prints, at a phone-shaped width. The Workers AI binding only exists on Cloudflare, so locally `/api/tts` answers 503 and AI reels are spoken by the browser's speech instead. The built-in C course plays its own pre-recorded files and is unaffected.

## Deploy

Cloudflare Pages, connected to this repo, no build step.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | empty |
| Build output directory | `/` |
| `GEMMA_API_KEY` | the key, added as a secret |
| `GEMMA_MODEL_PRIMARY` | `gemma-4-26b-a4b-it` |
| `GEMMA_MODEL_FALLBACK` | `gemma-4-31b-it` |
| Workers AI binding | variable name `AI`, service Workers AI |

Live site: https://snapstudy-buw.pages.dev/

## Things the code keeps fixed

- **Gemma 4 only.** Two model ids, primary and failover, both overridable by variable. Nothing else answers a study request.
- **The key stays on the server.** It is read inside the Functions and sent in a header. The client has no key.
- **A busy model is a state, not an error.** 503 or 429 gets two retries on the primary, then one attempt on the failover, then a clear "Gemma is busy" message with a retry button.
- **Request ceilings.** About 45 seconds for a photo read, 70 for a reel, 55 for a lesson, with per-attempt timeouts under them.
- **The output is checked before it is used.** Gemma's reply is parsed with `parseJsonLoose` and repaired once if it is malformed; a reply that still does not parse fails cleanly instead of rendering half a reel.
- **Voice failure never blocks a reel.** `/api/tts` answers 503 and the app speaks with the device voice. Hinglish is refused server-side for the same reason: the Aura-2 model is English-only.
