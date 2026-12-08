# Strengths questionnaire (IPIP-VIA-R)

Copied on Dec 5, 2026 from Marcelo's Fit MVP (`Fit 1 Strenght`) for the Direction feature, Phase 1. Nothing here is personal: no answers or results.

Source: Bluemke, Partsch, Saucier & Lechner (2023), *Human Character in the IPIP*, Rev. 2.00, Table 7. The items come from the International Personality Item Pool (IPIP) and are public domain.

| File | What it is |
|---|---|
| `items.json` | The 96 items in order: position, text, strength code, key (+ or -) |
| `strength_labels.json` | The 24 strength codes, their display names, and one plain line for each (`short_description`, written for Personal IO; the app's copy is `MEANINGS` in `js/strengths-data.js`) |
| `config.json` | Fit's scoring settings: levels, tiers, quality flags, attention checks, items per page |
| `strings-en.json` | The questionnaire's screen text from the Fit MVP |
| `fit-strengths-questions.md` | Instructions, the 1 to 5 answer scale, and the items |
| `fit-strengths-scoring-and-analysis.md` | How to score: [Paper] rules and [Fit rule] choices. Read this before writing the scoring |
| `reference/scoring.py`, `reference/test_scoring.py` | The working Python scoring and its tests from the Fit MVP. Reference only: Personal IO ports this logic to `js/rules.js` |

Notes:
- Each strength has 4 items, 2 positive and 2 negative (reverse-scored: 6 minus the answer).
- The authors say the scale is not reliable enough for individual diagnosis, so results are shown as tiers, not exact ranks.
- Answers and results must live only in his data (browser and Drive), never in this repo.
