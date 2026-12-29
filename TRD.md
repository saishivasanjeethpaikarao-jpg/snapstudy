# TRD

Technical requirement. Enough detail that the build does not have to decide anything twice.

## Stack and why

- **Next.js, App Router, TypeScript.** One page plus one server route. The route is the only place the key exists, which is the requirement that matters most.
- **Vercel** for the deploy. Push to the repo, it builds, done. No server to keep alive during judging.
- **Tailwind or plain CSS modules.** Either is fine. No UI library, no component kit, no animation library. The cards are a scroll container.
- **pdfjs-dist** for PDF text in the browser. **JSZip** to read PPTX slide XML in the browser. **No server-side parsing** and no upload of the file to our own backend.
- No database, no auth library, no state manager, no analytics.

Why this and not a single HTML file: the key has to stay on the server, and Vercel gives a public HTTPS URL that opens on a phone in one step. Why not Cloudflare: fine too, but pick one and do not migrate after 1:00.

## File and route structure

```
app/
  layout.tsx            fonts, metadata, viewport
  page.tsx              the whole flow, five states in one client component
  globals.css
  api/generate/route.ts POST handler, the only place the key is read
components/
  FilePicker.tsx        input, drag or tap, type and size checks
  SourcePreview.tsx     editable textarea, or image preview plus note box
  ReelCards.tsx         vertical cards, dots, card number
  Quiz.tsx              question, four options, reveal
  Score.tsx             score, New reel
  StatusBanner.tsx      thinking, busy, error, with Retry
lib/
  extract.ts            pdf, pptx, txt to text; image to data URL
  downscale.ts          canvas downscale for images
  prompt.ts             the instruction text sent with the input
  gemma.ts              call, retry, failover, parse, validate
  schema.ts             types and a runtime check for the model JSON
.env.example
.gitignore
README.md
```

Route surface: exactly one API route, `POST /api/generate`. No other route. No GET.

## Request and response contract

### Browser to our route

`POST /api/generate`, `Content-Type: application/json`

```json
{
  "text": "corrected text the student edited, may be empty for an image-only send",
  "note": "optional one line from the student, may be empty",
  "image": { "mimeType": "image/jpeg", "data": "base64 without the data: prefix" }
}
```

`image` is `null` or omitted when the input was a PDF, PPTX or text file. Both `text` and `image` empty is a 400.

### The model call

Server to Google, `POST https://generativelanguage.googleapis.com/v1beta/models/{GEMMA_MODEL}:generateContent`, key in the `x-goog-api-key` header, never in the URL, never logged. Confirm the exact path against the current Google AI docs at build time; if it differs, only the model id and path change, not the rest of the contract.

```json
{
  "contents": [{ "role": "user", "parts": [
    { "text": "<prompt.ts instruction + the corrected text + the note>" },
    { "inline_data": { "mime_type": "image/jpeg", "data": "<base64>" } }
  ]}],
  "generationConfig": { "temperature": 0.4, "maxOutputTokens": 2048 }
}
```

The image part is present only when there is an image. The instruction text asks for JSON only, with no code fences and no commentary.

### The exact JSON the model must return

```json
{
  "cards": [
    { "caption": "one idea, under 20 words, plain language" }
  ],
  "quiz": {
    "question": "one question about the page",
    "options": ["option a", "option b", "option c", "option d"],
    "answer_index": 0,
    "explanation": "one line saying why that answer is right"
  }
}
```

Rules the prompt states and the server enforces: exactly five cards, `caption` a string under 20 words, no markdown, no emoji, no numbering inside the caption; `options` exactly four strings; `answer_index` an integer 0 to 3; `explanation` one sentence.

Server side: strip ``` fences if present, `JSON.parse`, then validate with `schema.ts`. One repair attempt: if parsing or validation fails, call once more with the same model and the message "Return only the JSON object described. No prose." If it fails again, return the error state. Never render unvalidated model text as cards.

### Our route to the browser

Success, HTTP 200:

```json
{ "status": "ok", "model": "gemma-4-26b-a4b-it", "cards": [{ "caption": "..." }], "quiz": { "question": "...", "options": ["..."], "answer_index": 0, "explanation": "..." } }
```

Busy, HTTP 200, always, so the client does not treat it as a crash:

```json
{ "status": "busy", "tried": ["gemma-4-26b-a4b-it", "gemma-4-31b-it"] }
```

Error, HTTP 400 or 502:

```json
{ "status": "error", "code": "bad_input" | "unreadable_reply" | "upstream", "message": "one plain sentence for the screen" }
```

Note on step 2 of BUILD.md: it returns `{status:"ok", model, text}` as an interim shape so the busy path can be tested before any parsing exists. Step 3 replaces `text` with the parsed `cards` and `quiz` at the top level, as above. Do not keep both.

## Model ids and failover order

1. `gemma-4-26b-a4b-it`, the primary, read from `GEMMA_MODEL`.
2. Same model, retry after 2s.
3. Same model, retry after 5s.
4. `gemma-4-31b-it`, once, read from `GEMMA_MODEL_FALLBACK`.
5. All failed: `{status:"busy"}`.

Retry on 503, 429 and a network timeout. Do not retry on 400 or 401: that is our request or the key, and retrying it burns the clock. Log one line per attempt with the model id, the status and the elapsed ms. A busy model is a normal state, not an error: the screen says "Gemma is busy, retrying" with a Retry button. No other model id may appear anywhere in the code, and a grep for `gemini` in the repo must come back empty.

## Busy and error states

| State | Trigger | Screen |
| --- | --- | --- |
| Thinking | request in flight | "Gemma is thinking", cards skeleton, no spinner that blocks the button forever |
| Busy | all attempts 503 or 429 | "Gemma is busy, retrying" plus Retry; auto-retry once after 8s, then wait for the tap |
| Unreadable | model returned non-JSON twice | "Could not read the answer. Try again." plus Retry |
| Bad input | nothing to send, or file too large | inline line under the button, button stays disabled |
| Offline | fetch rejected | "No connection. Retry." |
| Timeout | our own 45s client abort | "That took too long. Retry." |

No raw JSON, no stack trace, no error code on screen. Every state has exactly one obvious next action.

## Environment variables

| Name | Required | Default | Notes |
| --- | --- | --- | --- |
| `GEMMA_API_KEY` | yes | none | Server only. Never prefixed with `NEXT_PUBLIC_`. Set locally in `.env.local` and in Vercel project settings. |
| `GEMMA_MODEL` | no | `gemma-4-26b-a4b-it` | Primary model id. |
| `GEMMA_MODEL_FALLBACK` | no | `gemma-4-31b-it` | Used once after the primary retries fail. |

`.env.example` lists all three with empty values. `.env`, `.env.local` and any `.env*` are gitignored, and the ignore lands before the key does.

## Deployment path

1. Repo pushed to a public remote before 10:00.
2. Vercel project imports that repo, framework preset Next.js, no build overrides.
3. `GEMMA_API_KEY`, `GEMMA_MODEL`, `GEMMA_MODEL_FALLBACK` set in Vercel project environment settings for Production and Preview.
4. Deploy, open the URL on the phone on mobile data, run the photo path once.
5. After a key change, redeploy; Vercel does not pick up a new env var on an old build.
6. No redeploy after 2:30 unless the live URL is broken.

## Size and latency limits to design for

- Image: downscale in the browser to a 1600px long edge, JPEG at 0.8, before base64. Keep the base64 payload under 1.5 MB.
- Whole request: Vercel caps the request body at a few MB; keep the POST under 4 MB and reject anything larger client-side with a plain line, before the call.
- Text: cap the extracted text at 12,000 characters and say so on screen when it is cut.
- Per attempt: 20s timeout. Whole route: `export const maxDuration = 60`. Client abort at 45s.
- Target: p50 under 8s for a single image page on mobile data. If a real attempt takes over 20s, treat it as failed and move to the next attempt rather than waiting.
- Cold start on Vercel is a few seconds. Warm the deployed URL once before the demo, and again five minutes before judging.

## What to test before the 3:30 freeze

- [ ] Photo of a printed page on the deployed URL, on mobile data: five cards, quiz, score, under 30s.
- [ ] Same photo twice more, back to back, from a cold tab.
- [ ] PDF with a text layer: text appears, an edit I make reaches the model.
- [ ] PPTX: slide text appears.
- [ ] Scanned PDF with no text layer: falls back to rendering page one as an image and still produces cards.
- [ ] Both model ids set to garbage: busy state, Retry works, no crash. Put the real ids back and redeploy.
- [ ] Malformed reply forced in code: unreadable state, Retry works. Remove the force.
- [ ] Devtools network: no request from the browser carries the key; `git grep -i 'AIza'` and `git log -p | grep -i 'AIza'` both empty.
- [ ] 390px wide: no horizontal scroll, buttons reachable.
- [ ] New reel from the score screen, then a second full run in the same tab.
- [ ] Console clean of errors on a full run.
