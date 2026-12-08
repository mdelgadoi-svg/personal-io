# How the published transcripts were collected (Dec 8, 2026)

1. `targets.tsv`: the candidate pages on sites that publish full transcripts (Sequoia's Training Data, Changelog, rosetta.to, Latent Space, audioscrape). Sequoia episodes were also found by matching every company and founder name in the study against Sequoia's sitemap.
2. Each page was downloaded with curl into a working folder, and `textof.py` turned it into plain text.
3. `extract.py` cuts out the transcript and splits it into speaker turns (Sequoia: "Name: text"; Changelog: a name line, then the text; rosetta.to: no speaker names).
4. `write_tx.py` writes one file per transcript to `data/transcripts/` (same header format as PhaseV) and builds the index.

The transcript files stay out of git (they belong to the publishers). `data/transcripts_index.csv` lists them without their text.
