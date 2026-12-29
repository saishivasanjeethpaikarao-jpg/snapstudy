# Rules

The requirements that actually apply to this submission, with where each one comes from. Nothing here is copied from a template.

## From the event page

HACKCEMBER'26 x Parul University, https://events.mlh.com/events/15996-hackcember-26-x-parul-university

- **Gemma only.** "Mandatory Model Rule: All submissions must use Google DeepMind Gemma models via the Google API. Non-Gemma models (such as Gemini Live, Gemini Flash, Gemini Pro, Hydrogen, etc.) are not allowed."
- **Code freeze at 3:30 PM.** The event schedule puts code freeze and project submission at 3:30 PM, with live judging and demos from 4:00 to 5:30 PM.
- **The featured category.** Best Use of Gemma 4: multimodal applications (text and images) built on Gemma 4 through the Gemini API.

## From the MLH standard rules

MLH standard hackathon rules, https://github.com/MLH/mlh-policies/blob/main/standard-hackathon-rules.md

- **Rule 9.** Teams can work on an idea they have worked on before, as long as they do not re-use code or other project materials. README.md says plainly which parts of this app existed before today and what was built today, so a judge can see the difference.
- **Rule 11.** Hacking stops when the time is up. Small fixes after the freeze are allowed; new features are not.
- **Rule 12.** The code must be available publicly, ideally in a git repository.
- **Rule 13.** The repository must stay public after the event to be eligible for prizes.
- **AI tools.** Teams may use AI to assist while coding, and should be honest and transparent about which tools they used, including in the submission.

## Checklist

- [ ] The app calls Gemma models only. Grep the repo for any other model id before submitting.
- [ ] The key is not in the repo, and never was: `.env` and `.dev.vars` are gitignored, and `git log -p | grep -i 'AIza'` is empty.
- [ ] The repository is public and stays public.
- [ ] The deployed URL opens on a phone and the whole flow works from a photo.
- [ ] The demo shows the image path: a photo of a page goes to the model as an image.
- [ ] AI assistance is disclosed in the form the organisers ask for.
- [ ] The submission has both the repository URL and the live URL.

## Clock, from the event schedule

- 8:30-9:30 check-in and opening briefing
- 9:30 build sprint starts
- 11:00-1:00 mentorship rounds
- 1:45-3:30 final prototyping, deployment and pitch prep
- 3:30 code freeze and submission
- 4:00-5:30 judging and demos
