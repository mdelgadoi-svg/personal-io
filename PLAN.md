# Personal IO: the plan (Nov 17, 2026; Direction added Dec 5)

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
2. **What I care about** (next, not built).
3. **What the world needs** (not built): built from his profile (experience, education, network). Every assumption shows as an editable line he can correct before any research.
4. **Directions and the cascade** (not built): 2 to 3 directions with reasons; he picks one. Then purpose (5 to 10 years), up to 3 mid-term goals (1 to 2 years), this quarter, this week, and micro-goals of 15 minutes or less. Goals go into the Goals list with the why filled in; micro-goals go into each task's first steps, so the start screen uses them.

Phases 3 and 4 need research and writing: either his own Claude (prompt out, file back, like the CV step) or a decision on a Claude key. Decide before building them.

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
Marcelo, his fiancee, and one friend. Each uses their own copy (their own browser data and their own Google bridge). No shared server.

## Rules that still hold
No AI key and no server for now. Plain HTML, CSS and JavaScript, logic in `rules.js` with tests, old data keeps working. The calm look in `DESIGN.md`. Kind words, no shame, every message ends in one small action; the play nudges show the time spent (approved exception). No em dashes. Times in 12-hour AM/PM.
