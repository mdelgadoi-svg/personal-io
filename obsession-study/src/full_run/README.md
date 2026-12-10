# Full run (Dec 10, 2026)

1. `segment.py <transcripts folder> passages_all.json` cuts each labeled transcript into founder passages (answers of 40 words or more; over 300 words split near the middle at a sentence end; the host's last question of 6 words or more kept as context). Skips Ben Horowitz (row 4) and transcripts without speaker names.
2. The passages were split into 10 batches of about 66 and coded by 10 separate Claude sessions, each given the pilot's Instructions text and three examples (the same the human coders got) and nothing else. Batches and answers are in `outputs/` (local only).
3. `aggregate.py` checks that every passage was coded once and every quote is exact, adds PhaseV from the pilot, and builds founder-level scores linked to the Excel's deal data.
