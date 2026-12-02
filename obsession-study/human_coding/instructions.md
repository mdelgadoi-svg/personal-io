# How to code an interview (one page)

Plan 60 to 90 minutes per interview. Code before looking at any AI scores. There are no right answers yet: your reasons are what improve the codebook. The full definitions are in the codebook doc: https://claude.ai/artifact/G3eFbuf4N8ha7z9q4fk9WL

## What you are doing
You read one founder interview, already cut into passages, and judge **how** the founder pursues the work, from the way they talk about the business. Most passages will be about product, customers, market or team. Those are the main material.

## For each passage, left to right
1. **TOPIC**: product, customers, market, competition, team, fundraising, company story, personal, or other.
2. **OS, obsessive style** (0 or 1, then 1 to 7 if present): closed, controlling, all-or-nothing. Signs: one right way, feedback treated as an obstacle, doing or checking everything personally, every topic pulled back to one goal or enemy, outcomes as personal validation or threat, heavy cost mentioned as normal. Write the signs you saw in **OS_signs**.
3. **HS, harmonious style** (0 or 1, then 1 to 7 if present): open, flexible, curious. Signs: weighs options, feedback changes their mind, relies on the team, curiosity about the problem, outcomes in proportion. Write the signs in **HS_signs**.
4. **ENG, engagement** (always 1 to 7): 1 = flat, like a brochure; 4 = engaged and specific; 7 = vivid and invested.
5. **self_talk** (0 or 1): is the founder talking about their own relationship to the work (why they do it, how it feels, what it costs)? If 0, leave the next columns empty. If 1, fill PAS, HP, OP (0/1 plus 1 to 7), OBS_word and OBS_target, and the five flags (EMO_POS, EMO_NEG, QUAL, QUANT, IMM).
6. **PROMPTED** (0 or 1): did the host's question ask about passion, obsession, hours or sacrifice?
7. **key_quote**: the few words that made you decide. **why**: one line in your words (the most useful column). **confidence**: 1 = guess, 2 = fairly sure, 3 = sure.

## Rules that prevent most mistakes
- OS and HS are not opposites. A passage can be 1 on both, or 0 on both.
- Confidence and ambition alone are not obsessive style. The sign is shutting out alternatives, feedback or other people.
- A plain description of product features is OS = 0, HS = 0, low ENG.
- The word "obsessed" does not decide the style. Look at how they act on it.
- Judge the content, not the energy of the voice. A calm sentence can be a 7.

## When you are stuck
Put 0, set confidence to 1, and write what made it hard in `notes`. Do not skip the passage.

## When you are done
Save the file in `human_coding/`. In `notes` on the last row, add two or three lines: which codes were hardest to tell apart, and anything that felt important but had no code.
