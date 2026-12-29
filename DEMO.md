# Demo script

Two minutes, in the order the app works. Both modes are live; nothing here is pre-recorded except the built-in C course, which we do not show.

## 1. Photo to reel (about 70 seconds)

1. "This is a photo of a textbook page." Hold up the page, then pick it in the app. "The photo goes to Gemma 4 as an image, not as text."
2. The editor opens with what it read, and the style Gemma picked. "I can fix any word it got wrong before I spend a call, and I can change the style here."
3. Tap Generate. "Gemma writes three cards and one quiz question as a single JSON reply. It has about 45 seconds."
4. Play the first card. "Each card is one idea, spoken, with a visual drawn on the page. Here it picked a whiteboard sketch."
5. Swipe to the next card. "Three cards, one idea each. The script under the card is the spoken line."
6. Answer the quiz. "One question, four options. It tells me right or wrong and why the tempting wrong answer is tempting."

## 2. Explain it live (about 40 seconds)

1. Type a topic, or attach a page. "Same model, different job: it plans a lesson of four steps before it draws anything."
2. Let one step draw. "It writes the board, draws the diagram and speaks the step."
3. Tap a step chip. "Any step can be jumped to, and turned into a reel."
4. Show the check question. "One question at the end, and the answer only appears once I pick."

## Lines to say once

- "Gemma 4 only, through the Google API. `gemma-4-26b-a4b-it` first, `gemma-4-31b-it` if the first one is busy."
- "The key is read inside a Cloudflare Pages Function and sent in a header. The browser never has it."
- "Voice is Cloudflare Workers AI, Deepgram Aura-2. If that call fails, or the script is Hinglish, the device voice reads it instead, so a reel is never silent."
- "The site is plain HTML, CSS and JS on Cloudflare Pages. No build step, so a push is the deploy."

## If Gemma is busy on stage

Say so, show the busy state with its retry button, and retry once. The app retries twice on the primary model and then once on the failover before it gives up. Do not switch to a saved reel without saying it is saved.
