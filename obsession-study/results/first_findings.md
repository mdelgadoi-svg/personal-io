# First findings: obsessive and harmonious style in founder interviews

Exploratory run, Dec 10, 2026. Not yet a validated measure: read every number below as "how Claude applies the Draft 3 codebook", not as the founders' passion.

## What was run

- **Data:** 18 interview transcripts: 14 from Sequoia's own podcast (Training Data), 2 from Changelog, 1 from Key Executives (PhaseV), with speaker names. 21 founders, 15 companies, 673 passages, about 110,000 words of founder speech. Ben Horowitz was left out (an investor). Five transcripts without speaker names wait for separation.
- **Method:** each founder answer (40 words or more, long answers split at about 200 words) was coded with the 9 questions of the codebook. The coders were separate Claude sessions given exactly what the human coders got, and nothing about the hypothesis or the companies. One run. Every quoted phrase was checked against the transcript (673 of 673 exact).
- **Validation so far:** on PhaseV, Claude matched Marcelo's overall call on 5 of 13 passages (kappa 0.15) and matched itself on 12 of 13 (kappa 0.88). Natalia's coding and the psychology review are pending.

## Results

**1. Obsessive style is almost absent.** Of 673 passages, Claude called 4 obsessive and 2 both (under 1%). The average obsessive score is 0.19 on a 0 to 7 scale. Only 5 passages scored 3 or higher.

| Overall call | Passages | Share |
| --- | --- | --- |
| Neither or not enough | 489 | 73% |
| Harmonious | 178 | 26% |
| Both | 2 | under 1% |
| Obsessive | 4 | under 1% |

**2. Harmonious style is common and varies across founders.** It appears in 26% of passages overall. By founder it ranges from 0% (Arjun Karanam, Trajectory, a conference talk) to 62% (Scott Chacon, GitButler), with a median of 20%. Openness and curiosity are the signs Claude cites most.

**3. Both styles show most when founders talk about the team or themselves.** Harmonious passages are 46 to 48% when the topic is the team or the founder, against about 20% for product, market and mission. Most of the faint obsessive signs are there too.

**4. What Claude scores as faint obsessive signs looks like intensity.** The 92 passages with any obsessive sign (score 1 or 2) mostly contain urgency and stakes, not loss of control: "you just do whatever it takes to make the customer successful", "a pretty high level of, like, urgency and maybe impatience at times", "it's an approach that just has to work", "we're all very hungry". This matches what Marcelo picked up in PhaseV, and supports adding a separate intensity score.

**5. No reliable link to deal size yet.** With 15 companies, the links are noise-sized: harmonious share vs deal size, Spearman 0.09; vs valuation, 0.55 (12 companies with a valuation); engagement vs deal size, minus 0.36. Several tests on 12 to 15 cases will produce some sizeable numbers by chance alone, so none of these supports a conclusion.

## What this means for the hypothesis

As the codebook stands, the data cannot test whether top VCs pick obsessive over harmonious founders, because almost nothing is coded obsessive. Two readings, which the next steps can separate:

- **Founders on these shows really do not show obsessive passion in Vallerand's sense.** Plausible: 12 of the 15 companies were heard on their own investor's podcast, after the deal, talking to friendly hosts. That setting rewards sounding open and reasonable.
- **The codebook, as Claude applies it, misses what people hear as obsession.** Also plausible: Marcelo found some obsessive style in 12 of 13 PhaseV passages, where Claude found it in 5. The faint signs above point to intensity rather than rigidity.

## Limitations

- The measure is not validated: low agreement with the one human coder so far, and only one AI run at this scale.
- Sample: 15 companies, mostly one show (Sequoia's own), mostly recorded after the deal; dates for the Sequoia episodes are not yet checked.
- Selection: founders who appear on podcasts are not a random sample of the 286 deals.
- No comparison group: all founders were funded by the seven firms, so "selection" cannot be tested, only described.
- Expressed, not felt, passion: public speech to an audience.
- Transcripts are the publishers' edited versions; PhaseV used automatic captions.

## Next steps

1. Finish validation: Natalia's coding, the psychology review, and the decisions it leads to (selling and intensity, what counts as a sign, what harmonious means).
2. Add an **intensity** score (1 to 7) to the codebook, then rerun on the same 673 passages to see whether it separates founders.
3. Run the coding a second time to measure consistency at scale.
4. Widen the sample beyond Sequoia's podcast: the 28 YouTube videos to copy by hand and the five transcripts without speaker names.
5. Check recording dates against deal dates.

Files: founder scores in `results/founder_scores.csv`; every coded passage with its reasons in `outputs/full_run_coded.xlsx` (kept local, because it contains transcript text).
