# Hackcember '26 - photo to reel to quiz

Point it at a photo of a textbook page or a lecture slide. It turns the page into five short teaching cards, asks one quiz question about them, and scores the answer. One screen in, one screen out.

Built for Hackcember '26 at Parul University, 29 December 2026, in the six-hour sprint. Category: Best Use of Gemma 4.

## What it does

1. Pick a file: a photo or screenshot of a page, a PDF, a PPTX, or a .txt/.md file.
2. Check the text. For a PDF or a slide, the extracted text appears in an editable box so a misread word can be fixed before spending a model call. For a photo, the image itself is what goes to the model, with an optional note.
3. Generate. About five vertical cards come back, one idea each, with short captions.
4. Take the quiz. One question, four options, then the right answer with a one-line explanation.
5. See the score and start a new reel.

No login, no database, no stored data. Nothing is kept after the tab closes.

## Stack

- Next.js (App Router) with TypeScript, deployed on Vercel.
- Tailwind CSS or plain CSS modules, no UI library.
- `pdfjs-dist` for PDF text and `JSZip` for PPTX slide XML, both in the browser.
- Gemma 4 through the Google API, called from one server route, `POST /api/generate`, so the key never reaches the browser.
- Primary model `gemma-4-26b-a4b-it`, automatic failover to `gemma-4-31b-it`. A busy model is handled as a normal state with a retry, not as an error.

## Run it locally

```bash
npm install
cp .env.example .env.local
# put your Google AI Studio key in .env.local
npm run dev
```

Open http://localhost:3000 on the desktop, or the LAN address on a phone.

## Environment variables

| Name | Required | Default | Notes |
| --- | --- | --- | --- |
| `GEMMA_API_KEY` | yes | none | Google AI Studio API key with Gemma access. Server only. |
| `GEMMA_MODEL` | no | `gemma-4-26b-a4b-it` | Primary model id. |
| `GEMMA_MODEL_FALLBACK` | no | `gemma-4-31b-it` | Tried once after the primary retries fail. |

`.env.local` is gitignored. On Vercel, set the same three in the project's environment settings.

## Deploy

Import the repo into Vercel, keep the Next.js preset, set the three environment variables for Production, deploy. The build needs nothing else.

## API route

`POST /api/generate` takes `{ text, note, image }` and returns `{ status: "ok", model, cards, quiz }`, or `{ status: "busy" }` when every Gemma attempt is rate limited or unavailable, or `{ status: "error", code, message }`. The exact shape is in `TRD.md`.

## AI assistance

AI coding assistance was used to build this project, as declared on the submission. All model calls at runtime go to Gemma 4 through the Google API; no other model is called anywhere in the code.
