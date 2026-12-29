<p align="center"><img src="icons/icon-512.png" alt="Snapstudy" width="112"></p>

# Snapstudy

Snapstudy turns a photo of a study page, a slide or a file into short teaching reels with a quiz, and it can also explain a topic live on a whiteboard while it talks. Gemma 4 reads the page, writes the lesson and picks the visuals, and the app plays it back with narration and one question at the end. Built for Hackcember '26 at Parul University, category Best Use of Gemma 4.

**[Open Snapstudy](https://snapstudy-buw.pages.dev/)** and try it on your phone. It is built for a phone screen.

All screenshots below are from the live site at 390x844, with real Gemma 4 output.

## Home

![Home, with the two entry points](docs/1-home.png)

Two ways in: make reels from a file or photo, or start a live whiteboard lesson. The C course below is the app's built-in sample content, not AI output.


## Explain it live

![A lesson drawn on the whiteboard](docs/2-whiteboard-lesson.png)

Type a topic or attach a page. Gemma 4 returns a plan of four steps, and the app draws each one on an infinite whiteboard, writes the diagram, and speaks it. The step chips at the top jump between steps, and any step can be turned into a reel.

![The check question at the end of the lesson](docs/3-whiteboard-quick-check.png)

Every lesson ends with one check question. The answer is revealed only after you pick.

## Photo or file to reels

![The editor after reading a page photo](docs/4-reel-editor.png)

Pick a photo, PDF, PPTX, DOCX, TXT or MD file. A photo is sent to the model as an image, not converted to text first. Gemma 4 picks a writing style, here `whiteboard_sketch`, and writes three cards. You can edit any card before starting.

![One reel card with its visual](docs/5-reel-reader.png)

The cards play full screen with voice, one idea each, with a drawn visual.

![The quiz, answered](docs/6-quiz-answered.png)

Then one quiz question, the right answer, and a line on why the tempting wrong answer is tempting.

## How it works

Gemma 4 writes the words and picks the visuals. Cloudflare serves the site, runs the two Pages Functions and speaks the reels. The device voice is only a fallback.

### From a page to a reel

```mermaid
flowchart TD
    A[Student] --> B{Entry point}
    B -->|"Photo of a page"| C["POST /api/generate, mode extract"]
    C --> D["Gemma 4 reads the page as an image"]
    D --> E["Page text back to the browser"]
    B -->|"PDF, PPTX, DOCX, TXT, MD"| F["Text pulled in the browser: pdf.js, JSZip, mammoth"]
    B -->|"Typed topic"| G["Topic text, no file"]
    E --> H["POST /api/generate with the text"]
    F --> H
    G --> H
    H --> I["Gemma 4, one JSON reply"]
    I --> J["Style: whiteboard_sketch, documentary, analogy_first, misconception or exam_drill"]
    I --> K["Three cards: title, spoken script, visual"]
    I --> L["One quiz question with the answer and why the wrong one tempts"]
    K --> M["POST /api/tts, one call per card script"]
    M --> N["Workers AI, Deepgram Aura-2, speaker Athena"]
    M -->|"503, or Hinglish chosen"| O["Device voice"]
    J --> P[Reader]
    K --> P
    L --> P
    N --> P
    O --> P
```

### Explain it live

```mermaid
flowchart TD
    A["Topic, text or a page photo"] --> B["POST /api/explain"]
    B --> C["Gemma 4 plans four steps"]
    C --> D["Each step: heading, board text, spoken line, highlight, diagram"]
    D --> E["Whiteboard draws the step and speaks it"]
    E --> F["One check question at the end"]
```

### The reader

```mermaid
stateDiagram-v2
    [*] --> Loading
    Loading --> Reel: cards and voice ready
    Reel --> Quiz: last card
    Quiz --> End: answered, then score
    End --> [*]
```

## How the Gemma side works

Two Cloudflare Pages Functions call Gemma 4 through the Gemini API: `functions/api/generate.ts` for photo reading and reels, `functions/api/explain.ts` for the whiteboard. The browser never sees the key.

- **Models.** `gemma-4-26b-a4b-it` first, `gemma-4-31b-it` as failover. Both ids are overridable with `GEMMA_MODEL_PRIMARY` and `GEMMA_MODEL_FALLBACK`.
- **Key.** Read from `env.GEMMA_API_KEY` and sent in the `x-goog-api-key` header only, never in a URL. It is stored as an encrypted secret in the Cloudflare dashboard and is not in this repo.
- **Retries.** A 429 or 5xx is retried twice on the same model with short backoff, about 400 ms then 900 ms. After that the next model in the chain is tried. The chain is then swept in rounds (6 in `generate.ts`, 3 in `explain.ts`) with backoff up to 4 s, inside a time budget (45 s for the photo path, 70 s for the app's reel path, 55 s for explain) and a per-attempt timeout, so one slow call cannot hold the request open.
- **Images.** Sent inline as base64 first. If Gemma rejects the inline image, the function uploads it through the Files API and sends a file reference, then fails over to the other model if that fails too.
- **JSON.** Gemma does not always return clean JSON. The parser strips code fences and prose, takes the first balanced object or array, repairs trailing commas and raw newlines inside strings, and unwraps a reply that came back inside a one-item array. If the shape is still wrong, one repair call shows the model its own answer and asks for JSON only. Then every card and quiz field is checked before anything reaches the screen.
- **Styles.** The model picks one of five writing styles (`whiteboard_sketch`, `documentary`, `analogy_first`, `misconception`, `exam_drill`) and a visual for each card (`list`, `process`, `comparison`, `formula`, `keyword`, `timeline`, `equation`).
- **Errors** reach the screen as one plain sentence and one next action. The detail goes to the Cloudflare log.

## What was built today, and what was already there

The app existed before today. The reader, the built-in C course, the quiz flow, the library, the profile pages and the visual design were built earlier in December and are unchanged.

What is new today: the AI moved off Gemini onto Gemma 4, and the path became multimodal, so a photo now goes to the model as an image instead of being turned into text first. Along with that came the tolerant JSON parser and repair pass, the model chain with failover and time budgets, the five reel styles, the photo-to-reels flow, the voice for AI reels, and the Explain it live whiteboard (`functions/api/explain.ts`, `explain.js`, `explain.css`).

## Voice

AI-made reels are spoken by Cloudflare Workers AI text-to-speech, Deepgram Aura-2 (`@cf/deepgram/aura-2-en`, speaker Athena), through `functions/api/tts.ts` on the same Cloudflare account. Hinglish is spoken by the device voice, and so is everything else when a TTS call fails: `/api/tts` answers 503 and the app falls back to the browser's speech. The built-in C course plays pre-recorded audio files.

## Run it locally

```bash
git clone https://github.com/saishivasanjeethpaikarao-jpg/snapstudy.git
cd snapstudy
cp .dev.vars.example .dev.vars    # put your Google AI Studio key in GEMMA_API_KEY
npx wrangler pages dev .
```

Open the printed local address. A phone-shaped window (390 px wide) is the intended size. The Workers AI binding only exists on Cloudflare, so locally `/api/tts` answers 503 and AI reels are spoken by the device voice.

## Deploy

Cloudflare Pages, connected to this repo. No build step.

| Setting | Value |
| --- | --- |
| Framework preset | None |
| Build command | empty |
| Build output directory | `/` |
| `GEMMA_API_KEY` | your Google AI Studio key, set as a secret |
| `GEMMA_MODEL_PRIMARY` | `gemma-4-26b-a4b-it` |
| `GEMMA_MODEL_FALLBACK` | `gemma-4-31b-it` |
| Workers AI binding | variable name `AI`, service Workers AI |

The site is plain HTML, CSS and JS at the repo root; `functions/` holds the Pages Functions. Nothing needs compiling, so a push to `main` deploys as it is.

## Known limits

- **Gemma availability.** The free Gemma 4 endpoints answer 503 "high demand" in bursts, especially during a hackathon. The retries usually ride it out. When they do not, the app says Gemma is busy and keeps the page, and a request can take up to about 75 seconds.
- **The reader's look is unchanged** from the earlier version of the app. Today's work was the AI behind it, not its design.
- **Explain it live is new** and less proven than the photo path: far fewer runs, and its lesson planning is more fragile than a single reel.
- **No auth or rate limit** on `/api/generate`. Anyone with the URL can spend the key's quota. Acceptable for a demo, not for a public launch.
