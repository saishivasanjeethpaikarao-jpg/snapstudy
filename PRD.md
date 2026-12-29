# PRD

Product requirement. What to build today, and how to tell it is done.

## Problem

A student with a photo of a textbook page or a lecture slide has no fast way to turn it into something they will actually go back over. Reading it again does not test whether they understood it.

## Who it is for

One student, on a phone, sitting with the page already in front of them. They have about a minute of patience. They are not going to sign up for anything.

## The one flow

1. The student picks a file: a photo of a page or slide, a PDF page, a PPTX, or a .txt/.md doc.
2. The app shows what it read from the file as editable text. The student fixes any misread word before spending a model call. For a photo or screenshot, it shows the image itself plus an optional note box.
3. The student taps Generate.
4. The app plays about five full-height vertical cards, one idea each, each with a short caption. Tap or swipe to move on, with progress dots.
5. After the last card, one quiz question with four options.
6. The student taps an option, sees right or wrong, the correct option and a one-line explanation.
7. Score screen: how many correct out of one, and a New reel button back to step 1.

One screen in, one screen out. No tabs, no menu, no settings, no history.

Secondary input, built only after the image path works end to end: a YouTube or article link, text only.

## Screens

1. **Input.** File picker, then either an editable text area (PDF, PPTX, text) or the image preview plus note box. One Generate button.
2. **Generating.** A calm waiting state: "Gemma is thinking". If the model is busy, the same screen shows "Gemma is busy, retrying" and a Retry button. Never a red error box for a busy model.
3. **Reel.** Five cards, full height, caption in large type, card number and progress dots.
4. **Quiz.** The question, four full-width option buttons, then the reveal: right or wrong, the correct option, the one-line explanation.
5. **Score.** One number, one line, New reel.

Five states on one page. The phone back button never lands the student in a broken place.

## In scope today

- File input: image, PDF, PPTX, txt/md.
- Text extraction with the result editable before generating.
- One Gemma 4 call per generate, in a server route, with retry and failover to a second Gemma model.
- About five reel cards, one quiz question, one score.
- Busy, error and loading states that a person can act on.
- Deployed URL that opens on a phone.
- README and .env.example in the repo.

## Out of scope, explicitly

- Login, accounts, profiles.
- A database or any stored user data.
- Payments.
- Streaks, daily goals, reminders.
- Sharing, links to a reel, social features.
- Video export, MP4, audio, voice.
- Chapters, courses, a library, progress tracking.
- Multi-file upload, batch, long documents.
- Any model that is not Gemma 4. No Gemini Flash, Pro or Live, not even for a helper call.
- Anything carried over from an earlier project.

## Acceptance criteria

Tick every line at the 3:30 freeze. An unticked line is what the judges will hit.

- [ ] The live URL opens on a phone on mobile data, not just on the venue wifi.
- [ ] A photo of a printed page produces five cards, one quiz question and a score, in under 30 seconds, three times in a row.
- [ ] A PDF with a text layer shows its text in an editable box before Generate, and an edit I make is what the model sees.
- [ ] A PPTX slide works the same way.
- [ ] Every card caption is under 20 words, plain language, no markdown and no emoji.
- [ ] The quiz has exactly four options, exactly one correct answer, and a one-line explanation.
- [ ] With both model ids forced to garbage, the app shows "Gemma is busy, retrying" and the Retry button recovers when the ids are put back. No crash, no raw JSON on screen.
- [ ] With a malformed model reply, the app shows a plain retry message, not a stack trace.
- [ ] Nothing in the browser ever sees the API key.
- [ ] No login screen, no database call, no share button anywhere.
- [ ] 390px wide: no horizontal scroll, every button reachable with a thumb.
- [ ] New reel returns to a clean input screen, and a second run works without a reload.
