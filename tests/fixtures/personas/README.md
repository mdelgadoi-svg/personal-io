# Made-up people for the harness (v2.8)

Everything here is invented. The repo is public, so real answers, stories or CVs never go here.
`tests/harness.test.js` checks that each file is marked fictional and has no emails, phone numbers or private words. The private words live only on the owner's machine in `tests/fixtures/.private-words` (one per line, ignored by git).

| File | Who | What it tests |
|---|---|---|
| `a-coherent.json` | Ana, a nurse turned hospital data analyst in Spain | A coherent person: present, short, mid and long term point the same way |
| `b-peru.json` | Diego, sells at his family's shop in Peru, not studying | The brief's example: wants to work at Anthropic in 5 to 10 years, but nothing in the next months or years goes toward technology. The direction answer must keep that gap open |
| `c-cv-hides.json` | Sara, an office assistant in the Netherlands who draws comics | A CV that does not show her strengths: "Your CV does not show ..." must come out |

Each person has the questionnaire answers (made from the tiers we wanted), three strength stories with tags, three stories about the future (150 to 1000 words), "Where I am now", goals, a short made-up CV, and `expect` (the summary and CV gaps after the summary answer).

`replies/` holds what "their Claude" could send back, one file per answer: `<person>-<summary|direction|world>-<good|markdown|nomarkers|nofrom|broken-...>.txt`. The good ones were written by following the prompts in `js/rules.js`; the broken ones are cut, chatty, missing a part (the verdict, the Now lines, the sector), with made-up names or a quote that is not in the story. From v2.10 the world answers follow the quick look (no sources needed; fits, verdict, where to apply, CV changes).

To try a prompt for real: load a person's `direction` into the app (or call `summaryPrompt`, `directionPrompt`, `worldPrompt` from `js/rules.js` in Node), paste the prompt into your own Claude (with the made-up CV for the summary), and paste its answer back. A test cannot check that a real Claude finds person b's gap; this is how to see it.
