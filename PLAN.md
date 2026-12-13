# Personal IO: the plan (Nov 17, 2026; Direction added Dec 5; Life Planning top-down and its harness Dec 8)

Marcelo's decisions, written so every build session starts from the same page. Read `CLAUDE.md` first, then this file. Build one phase at a time, smallest version first, and stop after each phase for his review (screenshots on phone and computer, then he merges).

## The idea in one line

People with ADHD will procrastinate. Give that time a calm place inside the app (games that are active and end), and an agent that watches the whole day and walks the person back to the plan, kindly, before play turns into hours.

## Nov 25 update: the order changed (his decision)

Life Planning comes first: plan where he is going, connect calendar and email, see what he is doing for each goal. Today's Planning comes after and always follows the goals chosen in Life Planning. Procrastination is frozen: no more work there. Email comes in through his own Claude (connected to Gmail and Calendar), not through the app. v2.6 made the first step: Life Planning is the first page, and one morning question replaced the welcome window. Next candidates, for his vote: the weekly loop (1 to 3 weekly actions under the goals, each with an if-then plan, and a 5-minute review), then Phase B.

## The three sections (the new top level)

| Section | What is in it |
|---|---|
| **Procrastination** | Chess and Sudoku. Nothing else. |
| **Today's Planning** | Today (the next thing, the day's list, the day's calendar) and the "What matters" list (what is now the Plan tab). |
| **Life Planning** | Direction (the three circles, from v2.7) and Goals. |

The tab names are his: "Procrastination", "Today's Planning", "Life Planning". The app still opens on Today's Planning. The Calendar tab stays (he wants the week view to see what is coming and move things).

## The Follower: the most important agent

One agent, always in the loop, across all three sections. Version 1 is plain rules inside the app (no AI key, no server). It only sees what happens in the app. Later it can become a plugin or use AI reading the same log.

**What it watches**
- Where he is and for how long, per day: minutes in Procrastination (by game), in Today's Planning, in Life Planning.
- In games: games in a row, wins and losses in a row, how fast he starts a new game.
- In planning: minutes planning without starting anything.
- From Today: the next task and its time, and whether a task was started.

**What it does** (his correction, Nov 17: it does not tell him to go away; it changes how the game plays)
- **It sets the level. He never picks one.**
  - **Tight** (a meeting or a planned task starts within 45 minutes, or a planned task's time has begun and it is still open, or tasks are due today with no plan yet, or he already played 30 minutes today): the chess opponent is strong, so a game ends fast; Sudoku is a quick small grid. Losing twice quickly, he will want to leave by himself.
  - **Free** (nothing close): the chess opponent is easy and Sudoku is a full grid, so he stays here instead of going to Instagram or TikTok. Two wins in a row make the opponent a bit stronger, three make it strong, so a winning streak does not pull him in for hours.
- **After every game** the next task is on the screen with "Start 1 minute". "Play again" is there, smaller. Nothing blocks.
- **One kind line, only when it is a lot:** at 25 and 45 minutes of play in a day, between games, in his words: "Good game, happy you are having a good time. Remember that [next task] matters today. Want to plan when to play?" Buttons: Start 1 minute, Plan my play (a break with an end), Keep playing.
- **Over-planning:** after about 10 minutes in Today's Planning, or about 20 in Life Planning, without starting anything: "You have planned enough. Start the first thing?"
- **Few tokens:** version 1 uses none (plain rules). It also keeps a short summary of the day and week (`R.followerSummary`), small enough to hand to an AI later for a few hundred tokens.

**What it logs** (in `moments`, synced, for the self-test)
- Each session: section, minutes, games, results.
- Each nudge: which one, and what he did after (started a task, kept playing, planned play, closed the app).

## Phases

### Phase A: Procrastination + the Follower (built in v2.4, Nov 17; in his hands for a week of use)
- The three sections in the header and bottom bar, plus Calendar.
- **Chess** against a simple computer player with a few levels. No rating, a natural end. (v2.5, his notes of Nov 19: a clock he picks, 5, 10 or 15 minutes each, the time of day, the captured pieces, and the Follower box beside the game.) Rules from an open-license library copied into the repo as plain files (for example chess.js, BSD license, credited); the board and the computer player are our own small code.
- **Sudoku** with its own small generator (no outside code needed), easy to medium grids.
- **The Follower v1** as above, all rules in `rules.js` with unit tests.
- Done when: he can play both games on phone and computer, the level follows his day (strong when something is close, easy when he is free), the next task is there after every game, and the numbers below are logged.

### Phase B: Today's Planning agent
- The day builds itself on the first open of the day and is written to Google Calendar without a tap, inside hours he sets once.
- Each reminder carries the first small step.
- **The Today harness** (no key): the app gives a prompt and a small file (today's calendar, what matters, how soon). He pastes both into his own AI (connected to his email). His AI returns a `.md` file in a fixed format (tasks, how soon, first step). He uploads it and the cards appear, unticked, for him to keep.
- A short setup guide so his fiancee and his friend can connect their own Google account.

### Phase C: Direction (Life Planning), his brief of Dec 5, 2026
For him first, later for other people. The three circles replace the triangle: **my strengths**, **what I care about**, and **what the world needs and will pay for** (one circle for now). Where they meet is a direction. The point is task initiation: the cascade always ends in a next step small enough to start. Options, never verdicts: he can edit everything. His answers and stories live only in his data (browser and Drive), never in the repo, which is public.

1. **Strengths (built in v2.7, Dec 5).** The 96-statement questionnaire (IPIP-VIA-R, public domain, files in `data/strengths/`), scored by plain rules and shown as tiers, never ranks. Three stories said out loud (at my best, lost track of time, people came to me for help), each tagged with the strengths it shows. His CV goes through his own Claude: the app copies a prompt, he pastes it there with the CV and brings back short lines; the CV itself is never saved. Then "Strengths I see", each with its evidence, and he can add up to 2 of his own with a reason. Only strengths: the lower scores are one quiet line, "not weaknesses, something to keep in mind before you choose a direction" (v2.7.1).

**Dec 8 update: Life Planning top-down (his brief "Life Planning en Personal IO").** One ultimate goal first; goals and sprints come from it. The three circles are now **my strengths**, **where I am and where I want to go**, and **what the world needs** (the sector and the economy). Everything written or researched goes through **his own Claude** (copy a prompt, paste the answer back, the app reads it with plain rules): no key, no new connection. Built in stages, stopping after each for his review:

- **Stage 0, v2.8: the harness** (built Dec 8; see "The harness" below). Rules, prompts, readers, made-up people and checks. Nothing new on screen.
- **Stage 1, v2.9: the strengths result** (built Dec 8, then redone the same day after his review; see "His review of stage 1" just below). Step 3 becomes "Make my summary" (one prompt with the CV). On top: "Based on what we could review, these are your strongest strengths:" with 3 to 7 names, ordered by how many sources show each (questionnaire, stories, CV, his own picks), equal ones A to Z, never by score (his decision, Dec 8; this replaces "A to Z" for the summary). Then a paragraph that connects them, each strength folded (what it is, how it shows in his life, why it is good, when it can play against him: information, never a weakness), one personality line, "Hard skills that connect with your strengths" (beside on a computer, below on a phone), "Your CV does not show X. You may not be selling yourself well here.", and the estimate notice. The evidence goes below, folded ("Where this comes from").
- **His review of stage 1 (Dec 8):** "In the life planning I should be able to pick one of the circles (each saying what it is) and from there see the questionnaire and a button for the results: 1. the top strengths from the questionnaire and what each one means, 2. what of my CV relates to my strengths and what it lacks, how and why, hard and soft skills, 3. more. And I can reach the other 2 circles." Built in v2.9: Life Planning shows the three circles (a drawing and a list), circle 1 is "My strengths" (three steps, then "See my results"), the results follow his three points (the top strengths are now the questionnaire's core list A to Z; the cross-source order moved into "Where each one shows up"), and circles 2 and 3 open a page that says what they are and "Coming next" (his choice). It goes live together with the rest of v2.9 (his choice).
- **Stage 2, v2.10: where I am and where I want to go.** "Where I am now" (where I live, what I do now, what I did before), filled from the CV and editable, plus "+ Add information". Three stories: 5 to 10 years, 2 to 3 years, 3 to 6 months, each saved only between 150 and 1000 words (his decision, Dec 8: an approved exception to "nothing blocks"; the draft is never lost), with a word counter, the mic and drafts. "Find my direction": one prompt; his Claude interviews him in its own chat (5 rounds at most) and closes with one block: connections, open and resolved mismatches, the final version of each horizon, and **the ultimate goal in one line**. The 3 to 6 month view feeds the sprints.
- **Stage 3, v2.11: what the world needs.** "Research my sector": one prompt for his Claude with web search. Macro data from FRED and the Fed's reports, about the sector and his place; every fact with its source and date. His university library (EBSCO) needs his login, so his Claude gives him 2 or 3 searches to run himself. The situation now, reasons it is easy or hard (1 to 3), three kinds of recommendation (a niche, another place, his tools in another sector), and a simple test for a sector. The same answer already brings the suggested goals and the sprint (his decision: one paste for both).
- **Stage 4, v2.12: the cascade.** One ultimate goal on top of Life Planning. His goals below it with a small label, **Mine** or **Suggested by Personal IO**. Suggested ones: Add (a goal with its why) or No thanks (hidden). His come first unless he moves them. Each goal has a short line on how much the ultimate goal needs it, and a kind note when there are more goals than a quarter holds (more than 3). The 3 to 6 month view goes down to this quarter, this week, and micro-steps of 15 minutes or less in each task's first steps. His current goals keep working; nothing is deleted.

Decided on Dec 8: circle 2 is one prompt, not several round trips; CV and summary are one paste; research and suggested goals are one paste (3 pastes in all); FRED, the Fed and the library go only through his Claude. Later (not built, needs more than the browser): Personal IO itself follows the sectors and sends him the news.

The old step "2 to 3 directions, he picks one" is replaced by the one ultimate goal from circle 2. "What I care about" became "Where I'm going".

**Dec 9 update: the last proof (his words).** "It needs to do the whole process and then give the final assessment: this is what you like and this is what you do. For what is happening in the industry right now, only a quick assessment, using the AI's world information on the situation and the short-term focus. Then a summary: your long-term, mid-term and short-term goals make sense (or not), this is the market now, and the best idea for you is to apply in those places and change these things in your CV." Then he sends the link to friends and family to try it (`TESTERS.md`).

- **Built in v2.10:** stage 2 as planned (Where I am now, three stories about the future of 150 to 1000 words, Find my direction). Stage 3 made quick: one prompt, the AI's own knowledge (no FRED, Fed or library searches; facts need no source or date; the person may paste their CV under it for sharper CV advice), and the same answer brings the final assessment (how each horizon fits the market, a verdict, where to apply, CV changes, this week's micro-steps). The assessment page joins the three circles, and the person can share it as plain text.
- **Not built (stage 4, the cascade):** suggested goals with Mine / Suggested, the quarter, and micro-steps into tasks. The assessment's "This week" is the bridge for now. Build it after the testers' feedback, if he still wants it.
- The words on the Life Planning pages say "your AI" (friends may use ChatGPT or Gemini).

**Dec 10 update: make circle 1 really good first (his words, after the talk with Irina).** "Make each part work really well before going to the next one." He found that random answers still put Curiosity on top: the questionnaire never read old results, but equal scores were ordered A to Z (Curiosity is second in the alphabet) and the results were shown A to Z, so it read like a rank. His decisions:

- **Results by score:** number 1 is the highest score; a shared number is a tie (never broken by the alphabet). The top 5 are shown first, numbered, with their score ("4.25 of 5"), as "how you see yourself"; all 24 by score in a fold.
- **Every statement needs an answer** before the next page (he agreed in the talk with Irina). A quiet check flags answers that point in opposite directions (random answers do this; honest ones rarely).
- **The CV as a file** (PDF, Word or text), and the LinkedIn profile too, read in the browser on the device only. Their text goes into the prompt he copies; it is never synced.
- **The review he asked for:** "based on what you think about you, these are the most important; this is not in your CV; this is what your CV says about you that you are not saying". Plus where the field and the strengths may pull apart, always marked as an assumption, and the questions his AI asked ("Why are you here? What am I missing?"). The AI thinks as long as it needs but writes short (100 words a message, 25 a line).
- **The steps after this (his MVP, Dec 10):** 0 make circle 1 right (v2.11); 1 hyperfocus on circle 2; 2 circle 3 and the assessment; 3 the cascade: ultimate goal, then mid and short-term goals, then weekly micro-goals; 4 Claude Duet (Anthropic's always-on agent with Gmail and Calendar) uses those goals for the day and the calendar, so planning does not feel like the work is done.
- **How we know it works:** he makes different CVs and people; if each one gets a review that is clearly about them, the product is good. The made-up people are in `tests/fixtures/people/`; `tests/people/circle1.mjs` builds each prompt like the app and reads the answers back; `.claude/agents/circle-persona-ai.md` plays each person's AI, and `.claude/agents/circle-assessor.md` grades the round (right, tailored, short, assumptions said as assumptions, nothing invented). The questionnaire stays fixed: no AI there.

### The harness (v2.8)

So the information is used well: nothing invented, every result comes from something he gave, and each step gets only what it needs. The rules are in `js/rules.js` and checked in `tests/harness.test.js` with three made-up people (`tests/fixtures/personas/`).

**Information map**

| Input | Where it is kept | Used by | What may NOT be inferred from it |
|---|---|---|---|
| Questionnaire tiers | Worked out from `direction.answers` each time; scores are never stored | Prompt 1 (core list only), the summary order | Any score or rank. Only the core list's names leave the app |
| 3 strength stories and his tags | `direction.stories` (kinds best, flow, help) | Prompt 1, the summary order | Nothing beyond the text. A quote from a story must be in it, word for word |
| CV lines from his Claude | `direction.cv` (strength lines), `direction.summary` (hard skills, CV gaps, facts for "Where I am now") | The summary, "Where I am now", prompt 3 (hard skill names only) | The CV itself is never saved. A missing CV never reads as a weak one |
| Where I am now | `direction.now` (his three fields win; otherwise the CV facts, marked "from your CV") | Prompt 2, prompt 3 (where he lives, what he does) | Only what the CV says or what he wrote |
| 3 stories about the future | `direction.stories` (kinds y10, y3, m6) | Prompt 2 only | Never sent in prompt 1 or 3; prompt 3 gets only the horizons as his Claude closed them |
| Extra information | `direction.now.extra` | Prompt 2 only | |
| His Claude's answers | `direction.summary`, `direction.analysis`, `direction.world`, each with `at`, `v` (prompt version), `inputs` and `estimate: true` | The screens | Everything is an estimate with a date. Each line keeps its `from` |

**Rules of use** (checked by tests)
- Every claim can be traced to at least one input. Lines carry `from:` (quiz, story, story:best/flow/help, mine, cv, now, extra, y10, y3, m6, chat, strengths, ultimate, goals, web); research facts carry a source and a date. A line without them is left out and counted ("2 lines were left out because they could not be checked against what you wrote."). The sources an About line claims are checked against his data (core list, stories told, CV lines, his own picks). "CV: none", or anything unclear, means no CV: CV-looking lines are left out. The paragraph and the personality line come from the whole prompt; its `inputs` say what that was.
- Nothing is assumed beyond the inputs. A missing story or field goes to his Claude as "(not told yet)" with "ask me about it, never fill it in".
- Everything inferred is an estimate: `estimate: true`, its date, and the notice "This is an estimate. AI can be wrong. It is also your own view of yourself, so other people's view is missing. Still, this is where you can start working from." (always in the summary's view, `R.strengthSummary(...).notice`).
- Each prompt carries only the minimum for its step (`R.PROMPT_INPUTS`; tests check what each prompt must and must not contain).
- No em dash reaches the screen: every text from his Claude goes through `R.cleanText`.

**Contracts for "your own Claude"**

| Prompt | Carries | Answer block | Required | When it comes back wrong |
|---|---|---|---|---|
| 1. Make my summary (`R.summaryPrompt`, his CV pasted under it) | Core list names, the 3 strength stories and his tags, his own picks | `SUMMARY`: `CV: read/none`, `Strength:`, `Story strength: <name> \| from: story:<kind> \| quote: "..."`, `Hard skill: <skill> \| strength: <name> \| <link>`, `CV misses:`, `Lives in:`, `Does now:`, `Did before:`, `Paragraph:`, `About: <name> \| what \| life \| good \| watch \| from`, `Personality:` | Paragraph, at least one About | Turned down, nothing replaced |
| 2. Find my direction (`R.directionPrompt`) | Where I am now, extra notes, the 3 future stories | `DIRECTION`: `Connection:`, `Open:`, `Resolved:` (each with `from:`), `In 5 to 10 years:`, `In 2 to 3 years:`, `In 3 to 6 months:`, `Ultimate goal:` | Ultimate goal and the 3 horizons | Turned down, nothing replaced |
| 3. Quick look at my sector (`R.worldPrompt`, v2.10; his CV may go under it, in his AI only) | Summary names, hard and soft skills, what the CV does not show yet, where he is now, the 3 closed horizons, the ultimate goal, what is still open, his goal titles | `WORLD` (v2): `Sector: \| place:`, `Now:`, `Focus:`, `Easy:`, `Hard:`, `Fits: <horizon> \| yes/partly/not yet \| <why>`, `Verdict:`, `Apply: \| why:`, `CV change: \| why:`, `Week: \| steps: <step> (10 min); ...`, `As of:` | Sector, at least one Now, Verdict | Turned down, nothing replaced |

- Every block sits between `=== PERSONAL IO START: <KIND> ===` and `=== PERSONAL IO END ===`, one `Key: value | label: detail` per line.
- One reader for all (`R.readReply`, built on `R.readBlock`): tolerates chat around the block, missing marks, bullets, numbers, bold, headings, code fences, any case, "(from: ...)" in brackets and long lines wrapped in two. With several blocks, the last one counts. Strength names go through `R.strengthCode` (codes, full names, parts like "Creativity").
- An answer pasted in the wrong box is read anyway and says where it went.
- When it comes back wrong: a kind message ("This answer did not come through. Copy it again from your Claude and paste it here.", which parts are missing, "The end of this answer is missing", or "This is the prompt itself" when he pastes the prompt back), the box keeps what he pasted, and nothing saved is replaced. If pasting again does not help, he can copy a short note for his Claude (`fix`) that asks for the block only, with the keys in English.
- Micro-steps need their minutes (hours, "half an hour", ranges like "10-15 min" by their longer end, and "minutos" are read) and 15 or less; the others are not kept (counted in `stepsOut`).
- Research sources (v2.8 only): FRED and the Fed cover the United States; for another country the prompt asked for its own central bank or statistics office. From v2.10 (his decision, Dec 9) the quick look uses the AI's own knowledge: a fact needs no source; a real source is kept, and "n/a", "TBD", "unverified" or "general knowledge" is not shown as one. The assessment says the market part can be out of date.

**Made-up people** (`tests/fixtures/personas/`, all marked fictional): (a) Ana, coherent; (b) Diego, lives in Peru, not studying, wants to work at Anthropic in the long term, nothing toward technology in the short and mid term (the answer must keep that gap open); (c) Sara, whose CV does not show her strengths ("Your CV does not show ..." must come out). Each has good and broken answers from "their Claude". A test cannot check that a real Claude finds b's gap: the tests check that the prompt asks for it and that the app reads it; he can paste b's prompt into his own Claude to see it for real.

**Checks** (`node --test tests/*.test.js`): the readers take the good answers and turn down the broken ones with a message; the summary shows 3 to 7; the estimate notice is always there; no app text has an em dash; the fixtures have no emails, phone numbers or private words (`tests/fixtures/.private-words`, on his machine only, ignored by git); each prompt carries only its minimum.

2. **Where I'm going** (stage 2 above, built in v2.10).
3. **What the world needs** (stage 3 above, built quick in v2.10, with the final assessment).
4. **The cascade** (stage 4 above). From v2.12 its first part is built: "Your plan" turns the assessment into what to do, with a one-tap bridge into the task list (see "Dec 13 update"). Goals sprints and the calendar feed are still to come.

**Status (Dec 13): built in v2.12** (the plan page, the tasks bridge, the market-age note, go deeper on stories, the recruiting reframe; the agent test ran with five made-up people). Not built: a live market search, sending, Gmail for the plan, the progress view, the calendar feed.

**Dec 13 update: from "what is true" to "what to do" (v2.12).** His words: he wants "a real assessment on what to do, how to prioritize things based on goals, and what is reality", so he can "change my CV, change how I connect with people, and all those parts that are needed for the application", without overthinking. Input: his Granola talk with Luiza (Dec 10, "ADHD coping strategies and life planning tool with Luiza"), who tried the prototype. What she said, and what v2.12 does with it:
- She liked the strengths and the story prompts. **Voice beats typing** and an AI that asks "why did you feel that?" would go one level deeper. Built: a "Go deeper with my AI" button on every story (a prompt for his own AI: it asks one short question at a time, at most 5, and writes the story back in his words from what he said, nothing added; he pastes it into the story box, no new reader). The mic was already in the story box; the prompt also says he can answer by voice.
- **Reframe it as career and recruiting clarity**, not life reflection: clearer reason to spend the hour. Built: the intro and TESTERS.md say it is a career check (what you do well, what the market wants, what to change in your CV, who to write to this week).
- **A step before goals for people who do not know what they want: show possibilities mapped to strengths, with trade-offs** (pay, happiness, effort, how open the door is). Built in the plan: "Paths" (up to 3, with fit, pay, how open now, trade-off). With no goal yet, the paths are things to explore and "Do now" is about finding out.
- **Gap analysis**: what a target role requires, what you have, what is missing, and one way to close it. Built: "Gaps" under each path.
- **Triage** (her own habit, and his): what must be done now, what can wait, what can be dropped. Built: "Do now", "Can wait", "Drop", each tied to a horizon and with a why.
- **Strengths are stable, the market changes**, and it is hard to make people come back. Built: "Your market read is N weeks old" after 30 days, with one tap to redo only the quick look (circle 3), never the strengths.
- Pilot with Haas students who are recruiting now (TESTERS.md has the message). Not code.
- His own point in that call: people only answer when there is a reason to. Built: "Who to reach" needs shared ground from his real background (school, city, language, employer, interest), checked against where it came from (`from:`); with no shared ground the line says so and says to find one first. A short message draft (60 words at most) he can copy, edit and send himself. The app never sends anything.

**The plan page** (`#myplan`, `renderMyPlan`; not a fourth circle: it comes after the assessment). One prompt (`R.planPrompt`), one answer block `PLAN`, read by `R.readReply` into `direction.plan` (`R.planView` for the screen). The prompt carries his summary names, skills, what the CV does not show, where he is now, the ultimate goal, the three horizons, what is still open, the market read (sector, place, verdict, how each horizon fits, now, easy, hard) and his CV and LinkedIn text from the device. Parts of the answer: Bottom line (2 or 3 sentences), Reality (1 to 3 lines: what is real and what is not yet), Path and Gap, Do now / Can wait / Drop (3 each at most), Reach, CV line (where, the new line using only facts he gave, why), Week (steps of 15 minutes or less). Required: Bottom line, a Path, a Do now. Everything is an estimate from his AI, said so on the page, and the page asks him to check every name and number before he uses a CV line or a message. **Bridge:** "Put these in my tasks" makes tasks from This week and Do now under one goal made from his 3 to 6 month horizon (why: the ultimate goal), important, with the steps as first steps. Today's Planning takes it from there.

**Not built (on purpose):** a live market search (his AI's own knowledge, with the date it reaches), sending messages or email for him, reading his Gmail for the plan, a progress view (Camila's space), the calendar feed of the steps. The harness rules stay: his own AI, a copied prompt, a pasted block, plain rules, no key.

### Phase D: later
- Real agents with an AI key (only if the tests work and he decides), the Follower as a plugin, information and advice (the third part of the original idea).
- Open idea from the old Phase C: a personal scorecard with four sides (not confirmed).

## What gets measured (each phase is used for about a week)
- Start delay (already logged since v2.2).
- Play minutes per day, and games per session.
- The share of play sessions followed by a task start within 10 minutes.
- What he did after each nudge.
- Minutes planning before the first start of the day.
- Outside the app, once a week: Instagram minutes from the phone's Digital Wellbeing (he notes it by hand).

## Testers
Marcelo, his fiancee, and one friend. Each uses their own copy (their own browser data and their own Google bridge). No shared server. From Dec 9, friends and family try Life Planning from the live link: see `TESTERS.md`.

## Rules that still hold
No AI key and no server for now. Plain HTML, CSS and JavaScript, logic in `rules.js` with tests, old data keeps working. The calm look in `DESIGN.md`. Kind words, no shame, every message ends in one small action; the play nudges show the time spent (approved exception). No em dashes. Times in 12-hour AM/PM.
