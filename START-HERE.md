# Start here

Hackcember '26, Gemma 4 track. Working app by 1:00 PM. Code frozen 3:30 PM. Judging 4:00-5:30.

Read this file, put all nine files at the root of the repo, then paste the prompt below into Antigravity as your first message. After that, run BUILD.md one prompt at a time.

Read order: START-HERE.md (this) -> RULES.md (five minutes, before any code) -> SPEC.md -> BUILD.md.

What the rest are for: TRD.md has the call contract, the JSON shape, the model ids and the env vars, and is worth handing to the agent at step 2. PRD.md is what you check the build against at the freeze. PROMPTS.md is the same six prompts as BUILD.md in one tab. README.md and .env.example go into the repo as they are, for the judges.

The thing that decides the demo: the image path. A photo of a slide or textbook page goes in, a reel and a quiz come out. That is the multimodal category. The link path is secondary and comes last.

## First prompt

Paste exactly this:

```
You are helping me build a hackathon project in this empty repo. Read these four files at the repo root first: START-HERE.md, SPEC.md, RULES.md, BUILD.md. Follow them exactly.

Hard limits: Gemma 4 through the Google API only. No Gemini Flash, Pro or Live anywhere, not even for a helper call. No features that are not in SPEC.md. No code from any other project. No login, no database.

Reply with your plan for step 0 and step 1 of BUILD.md only, then wait for my go-ahead.
```

If Antigravity cannot open the files, paste the contents of SPEC.md and RULES.md into the chat with the same prompt, then TRD.md when you reach step 2.

## Three things not to do

- Do not paste the API key into a prompt. It goes in .env and in the deploy settings.
- Do not accept a "temporary" Gemini Flash fallback. A busy Gemma is a normal state, not a reason to change model.
- Do not let it refactor the stack after 1:00 PM.
