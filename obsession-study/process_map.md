# Process map: from an interview to an obsession score

How the method works, for the pilot on 2 or 3 interviews. Nothing here is built yet; this is the plan for Phase 3.

```mermaid
flowchart TD
    A["1. Pick 2 or 3 interviews<br/>(you choose)"] --> B["2. Get the transcript<br/>text from the show or YouTube,<br/>or audio turned into text"]
    B --> C["3. Keep only the founder's words<br/>host questions kept as context"]
    C --> D["4. Cut into passages<br/>about 200 words each"]

    D --> H["You code one interview by hand<br/>with the codebook,<br/>before seeing the AI's scores"]
    D --> G["5. AI scores every passage,<br/>whatever the topic,<br/>one question per code"]

    G --> G1["Topic<br/>product, customers, market..."]
    G --> G2["Obsessive style<br/>yes/no + strength 1 to 7"]
    G --> G3["Harmonious style<br/>yes/no + strength 1 to 7"]
    G --> G4["Engagement<br/>1 to 7"]
    G --> E{"6. Is the founder talking<br/>about themselves?"}
    E -- "Yes" --> G5["Secondary codes<br/>what they say about<br/>their own passion"]
    E -- "No (most passages)" --> F["Secondary codes left empty"]

    G1 & G2 & G3 & G4 & G5 & F --> Q["Each answer comes with<br/>a quote from the founder<br/>and a one-line reason"]
    Q --> R["7. Run everything a second time<br/>Same answers?"]

    R --> V{"8. Compare the AI with<br/>your hand coding"}
    H --> V

    V -- "Too many disagreements" --> W["Read the disagreements,<br/>fix the codebook wording"]
    W --> G
    V -- "Agrees well enough" --> S["9. Founder summary<br/>share of passages that are<br/>harmonious vs obsessive,<br/>per 1,000 words, with controls"]
    S --> T["10. Decide: run on more founders?"]
```

## The steps in plain words

1. **Pick the interviews.** You choose 2 or 3. Long, relaxed conversations work better than 5-minute pitches.
2. **Get the transcript.** Ideally a text file you give me. If there is only audio or video, the pipeline turns speech into text (Whisper, running locally).
3. **Keep only the founder.** Host questions stay next to each answer, because a question like "What are you obsessed with?" invites that word. They are never scored.
4. **Cut into passages.** One answer is one passage. Long answers are cut at about 200 words, roughly one to two minutes of talk.
5. **Score every passage with the codebook.** Business talk (product, customers, market, team) is the main material, because there founders are not trying to look passionate. The AI gets one question per code: topic, obsessive style, harmonious style, engagement. Each answer must include the exact quote it relied on and a short reason, so you can check every score.
6. **Secondary check.** When the founder talks about themselves (why they do it, what it costs), the AI also codes what they say about their own passion. This shows whether their style matches how they describe themselves.
7. **Run it twice.** AI answers can vary a little between runs. If two runs disagree on a passage, that passage is flagged for you to look at.
8. **Compare with your hand coding.** You code one interview yourself first, without seeing the AI's answers. If the AI often disagrees with you, we read the disagreements and fix the wording.
9. **Founder summary.** For each founder: the share of passages with obsessive style, the share with harmonious style, and average engagement, overall and by topic. All per passage and per 1,000 words, so a founder who talks more does not score higher just for talking.
10. **Decide.** If the pilot works, run it on more founders. If not, we know why before spending more.

## What one scored passage looks like

Founder, asked about competitors: "There's only one way to build this and everyone else is doing it wrong. I still review every pull request myself."

| Question to the AI | Answer | Quote it used | Reason |
|---|---|---|---|
| Topic | Competition | | |
| Obsessive style | Yes, 6 | "There's only one way to build this" | Dismisses every alternative, keeps personal control of every change |
| Harmonious style | No | | No openness or feedback |
| Engagement | 5 | "everyone else is doing it wrong" | Strong, specific, invested |
| Talking about themselves? | No | | Secondary codes left empty |

(Invented illustration.)

## Where you come in

- **Before:** pick the interviews.
- **During:** code one interview by hand (about 90 minutes), before seeing the AI's scores.
- **After:** read the disagreements with me and decide whether the codebook needs changes.

## Cost

For 2 or 3 interviews the AI cost is small. Before any run I will test 5 passages and show you the results and an estimate for the whole pilot.
