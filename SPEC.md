# Spec

## What it is

Study material in, one short teaching reel plus one quiz question out.

Input, primary and multimodal: a page of a PDF, a PPT slide, a doc, or a photo or screenshot of a slide or textbook page. The page goes to the model as an image.

Input, secondary and text only: a YouTube link or an article link. Build this only after the image path works end to end.

Output: a vertical reel of about five cards, each with a caption. Then one quiz question with options, the answer and a one-line explanation. Then the score.

## Flow

1. Upload or pick a file.
2. Show the extracted text so the person can correct it before generating.
3. Generate.
4. Play the cards.
5. Quiz: one question, options, answer, one-line explanation.
6. Score.

One screen in, one screen out.

## AI

- Gemma 4 through the Google API only.
- Model id in an environment variable.
- Primary: gemma-4-26b-a4b-it. Automatic failover: gemma-4-31b-it.
- A busy model (503) is a normal state, not an error. Show "Gemma is busy, retrying" and a retry button.
- No Gemini Flash, Pro or Live anywhere, not even for a helper call.
- Key in a local .env that is gitignored, and in the deployment platform's environment settings. Never in the repo.

## Stack

A small web app, deployable to Vercel or Cloudflare, opened on the phone for the demo. Only what one person can finish by 1:00 PM.

## What it is not

- No login, no database, no profiles, no payments, no streaks, no share links.
- Not Snapstudy, and not any earlier project. No code, files or history carried over.
- Not a video generator. The reel is cards with captions, not an MP4.
- Not a course platform. No chapters, no library, no progress tracking.
- Not multi-model. No fallback to anything that is not Gemma 4.
