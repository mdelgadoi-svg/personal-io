# The circle tests with made-up people (v2.11)

Goal (his, Dec 10): different CVs and different people should each get a review that is clearly about them.

The people are in `tests/fixtures/people/` (all made up): Lucia (investment banking, kindness and fairness on top, CV as PDF), Tomas (logistics, curious, CV as Word), Amara (teacher moving to product, CV as text), Kenji (designer, coherent, CV as PDF), Sofia (auditor, LinkedIn as PDF that shows a side her CV hides). Each has `intended` (the strengths they were made with), `stories`, `person_sheet` (what they would answer if asked) and `expected` (what a good review should notice; only the grader reads it).

## A round

1. Build the prompts, the same way the app does (the CV is read from its file by `js/docs.js`):

   ```bash
   node tests/people/circle1.mjs prompts /tmp/round1
   ```

2. For each person, run the `circle-persona-ai` agent on `/tmp/round1/<id>/` (it reads only `prompt.txt` and `sheet.txt`, holds the chat and writes `chat.md` and `reply.txt`). Five agents can run at once.

3. Read the answers with the app's own reader:

   ```bash
   node tests/people/circle1.mjs read /tmp/round1
   ```

   This writes `review.md` (what the results page shows) and `result.json` for each person, and says if two people got the same review.

4. Run the `circle-assessor` agent on the round folder. It grades each person (right, tailored, short, assumptions, nothing invented, asks well, read all, voice) and names the three most important fixes.

The AI's own judgment changes a little from run to run (for example, whether a CV line counts as showing a strength). The questionnaire's ranking and the review sentences made by `R.cvReview` never change for the same data.

## A plan round (v2.12)

The fourth step, "Your plan", is tested the same way, on top of a circle 1 round:

1. Build the plan prompts. They take each person's circle 1 summary answer from a finished circle 1 round (`<round1>/<id>/direction.json` and `reply.txt`), add the made-up circle 2 and 3 from `tests/fixtures/people/circle23.json` (Tomas has no goal on purpose; Lucia and Amara have a market read; Kenji and Sofia do not), and read the CV from its file:

   ```bash
   node tests/people/plan.mjs prompts /tmp/plan1 /tmp/round1
   ```

2. Run the `circle-persona-ai` agent on `/tmp/plan1/<id>/` for each person (it reads only `prompt.txt` and `sheet.txt`).
3. Read the answers with the app's own reader:

   ```bash
   node tests/people/plan.mjs read /tmp/plan1
   ```

   This writes `plan.md` (what the page shows) and `result.json` (counts, the numbers the app marked "check", the longest line and message).
4. Run the `circle-assessor` agent on the folder; it uses its "Plan round" rubric (right, tailored, reality, reach grounded, CV lines use only given facts, triage, paths, short, voice).
