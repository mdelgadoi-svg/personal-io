# How the pilot coding sheet was made (PhaseV, Excel row 236)

Run from a working folder, in this order:

1. `python3 parse.py <raw captions .txt> full.json` joins the YouTube caption lines into one text and keeps each line's time.
2. `python3 turns.py full.json turns.json` splits the text into host and founder turns. The turn starts are written in the file by hand, from the content (the host asks the questions), following Marcelo's rule that the person who talks less is the host.
3. `python3 build.py turns.json <study folder> passages.json` writes the labeled transcript to `data/transcripts/`, cuts the founder's answers into passages (one answer each; answers over 300 words split near the middle at a sentence end; answers under 40 words dropped), and builds `human_coding/coding_sheet_row236_phasev.xlsx`.

These are one-off scripts for the pilot, not the pipeline. The pipeline comes after the pilot is reviewed.
