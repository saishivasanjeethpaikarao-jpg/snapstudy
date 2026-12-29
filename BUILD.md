# Build

It is about 10:00. If the repo is not up yet, do step 0 and push it before anything else.

Gemma returned 503 all night, fifteen probes with no success. Assume it may still be down at 1:00. So build the busy path first: a clean "Gemma is busy, retrying" state and a working retry button. An app that stays up, retries and fails over is a working app. Fighting the 503 is not building.

Run the prompts in order, one at a time. Each has a Done line. When it is true, say "next" and go on.

## Step 0 - repo (by 10:00)

```
Create a Next.js app (App Router, TypeScript) in this empty repo with one page. Add a .gitignore that ignores .env and .env.local. Add a README.md with one line: Hackcember '26 entry, built with Gemma 4. Commit and push to the public remote. Add nothing else.
```

Done: public repo with one commit from today, and the default page runs locally.

## Step 1 - upload and preview

```
Build one page. A file input accepting image/*, application/pdf, .pptx and .txt. On select, show the file name, and show an editable textarea holding the extracted text: PDF text extracted with pdfjs-dist, .txt as-is, .pptx from the slide XML. For an image, show the image preview and an optional note box instead, because the image itself is what goes to the model. Add a Generate button that does nothing yet. Mobile first, one column, large tap targets.
```

Done: on the phone I can pick a PDF or a photo, see the text or the preview, edit the text, and tap Generate.

## Step 2 - the Gemma call, failover and busy state

```
Add POST /api/generate. Read GEMMA_MODEL and GEMMA_API_KEY from env, with GEMMA_MODEL defaulting to gemma-4-26b-a4b-it. Send the input to the Gemma 4 API: the corrected text as text, and the uploaded image as inline image data. On 503 or 429 retry the same model twice with 2s and 5s backoff, then retry once with gemma-4-31b-it. If all attempts fail return HTTP 200 with {status:"busy"}. On success return {status:"ok", model, text}. Log which model answered. No other model id may appear anywhere in the code.
```

Done: a test call from the page returns text and the log shows which model answered. Force both model ids to garbage and the page shows "Gemma is busy" with a Retry button that works.

## Step 3 - the reel cards

```
Make /api/generate return strict JSON: {cards:[{caption}], quiz:{question, options:[four strings], answer_index, explanation}}. Exactly five cards, each caption under 20 words, plain language, one idea per card, no markdown, no emoji. Render the cards as full-height vertical cards the person taps or swipes through, with progress dots and the card number. The loading state says "Gemma is thinking", and if it goes busy it shows the retry message and button.
```

Done: one PDF page or one photo gives five cards I can page through on the phone.

## Step 4 - quiz and score

```
After the last card, show the quiz: question, four options, tap to answer, then reveal right or wrong, the correct option, the one-line explanation, and a score screen with the number correct and a New reel button. One screen, no timer, no streaks, no sharing.
```

Done: I can answer, read the explanation, and start a new reel from the score screen.

## Step 5 - polish and deploy

```
Deploy to Vercel. Put GEMMA_API_KEY and GEMMA_MODEL in the Vercel project environment settings, not in the repo. Add a README section: what it does, how it works, that it uses Gemma 4 through the Google API, and that AI assistance was used. Check the page at 390px wide: no horizontal scroll, buttons reachable, loading and busy states visible. Remove placeholder text and dead links.
```

Done: the deployed URL opens on my phone and the whole flow works from a photo.

## Fallbacks

- Gemma still 503 at 1:00: do not keep probing. Keep the busy state correct, and keep one earlier successful response as a replay you label on screen as a replay from a given time. Ask an organiser now whether an outage affects judging, and say so at the demo.
- PPTX extraction is slow or messy: screenshot the slide and use the image path. That is the demo path anyway.
- Behind at 1:00: freeze features. Fix only what blocks upload, generate, cards, quiz.
- Deploy broken late: do not redeploy after 2:30. Keep the last working deploy.
- Link path: only after the full image flow works, and only before 2:30.
- Never: add auth or a database to fill time, add a second model, or let the agent rewrite the stack after 1:00.

## Demo, three lines

Photo of a page, corrected text, five cards, one question, the score. Say it is Gemma 4 with failover between two Gemma models, and that the image goes straight to the model. If it is busy on stage, show the retry state and the labeled replay.
