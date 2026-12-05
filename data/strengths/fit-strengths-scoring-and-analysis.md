# Fit Strengths: Scoring and Analysis Guide (IPIP-VIA-R)

Companion to `fit-strengths-questions.md`. This file explains exactly how to turn the 96 answers into a strengths profile.

Two kinds of content are marked throughout:

- **[Paper]** comes from Bluemke, Partsch, Saucier & Lechner (2023), *Human Character in the IPIP*, Rev. 2.00.
- **[Fit rule]** is our own practical decision for the MVP. It is not from the paper and can be changed later.

---

## 1. Structure of the questionnaire

- 96 items measuring 24 strengths, 4 items per strength. **[Paper]**
- Every strength has 2 positively keyed items (+) and 2 negatively keyed items (-). This is called balanced keying. **[Paper]**
- Items of the same strength are always 24 positions apart. For example, Curiosity is items 7, 31, 55 and 79. **[Paper]**
- Answers use a 1 to 5 scale, from "Does not apply at all" to "Applies completely". **[Paper]**
- The authors designed it for research and surveys. They state it is not reliable enough for individual diagnostics. **[Paper]** This is why section 4 reports tiers instead of exact ranks.

**Strength codes.** The paper revised some old codes, and this guide uses the revised ones:

| Revised code | Strength | Old code |
|---|---|---|
| LOV | Love | CAP |
| TEA | Teamwork | CIT |
| PEV | Perseverance | IND |
| LER | Love of Learning | LOV |
| REG | Self-Regulation | SEL |
| SIQ | Social Intelligence | SOC |

Do not confuse the new LOV (Love) with the old LOV (Love of Learning).

---

## 2. Scoring key **[Paper, Table 7]**

| Code | Strength | Virtue cluster | + items | - items |
|---|---|---|---|---|
| APP | Appreciation of Beauty & Excellence | Transcendence | 28, 76 | 4, 52 |
| CUR | Curiosity | Wisdom | 31, 55 | 7, 79 |
| EQU | Equity / Fairness | Justice | 12, 60 | 36, 84 |
| FOR | Forgiveness | Temperance | 5, 53 | 29, 77 |
| GRA | Gratitude | Transcendence | 10, 34 | 58, 82 |
| HOP | Hope | Transcendence | 45, 69 | 21, 93 |
| HUM | Humor | Transcendence | 43, 91 | 19, 67 |
| INT | Integrity / Honesty | Courage | 15, 39 | 63, 87 |
| JUD | Judgment | Wisdom | 61, 85 | 13, 37 |
| KIN | Kindness | Humanity | 33, 57 | 9, 81 |
| LEA | Leadership | Justice | 40, 88 | 16, 64 |
| LOV | Love (capacity to love and be loved) | Humanity | 27, 51 | 3, 75 |
| LER | Love of Learning | Wisdom | 65, 89 | 17, 41 |
| MOD | Modesty | Temperance | 35, 83 | 11, 59 |
| ORI | Originality / Creativity | Wisdom | 25, 49 | 1, 73 |
| PEV | Perseverance (Industry) | Courage | 8, 56 | 32, 80 |
| PER | Perspective | Wisdom | 46, 94 | 22, 70 |
| PRU | Prudence | Temperance | 23, 95 | 47, 71 |
| REG | Self-Regulation (Self-Control) | Temperance | 20, 44 | 68, 92 |
| SIQ | Social Intelligence | Humanity | 62, 86 | 14, 38 |
| SPI | Spirituality / Religiousness | Transcendence | 24, 72 | 48, 96 |
| TEA | Teamwork (Citizenship) | Justice | 30, 54 | 6, 78 |
| VAL | Valor / Bravery | Courage | 2, 50 | 26, 74 |
| ZES | Zest / Vitality | Courage | 18, 66 | 42, 90 |

---

## 3. Step-by-step scoring

### Step 1. Store the raw answers

Save each answer as a raw value from 1 to 5, keyed by item position (1 to 96). Always keep the raw values, not only the reversed ones, because the quality checks in Step 2 need them.

### Step 2. Run data-quality checks **[Fit rule]**

These checks flag results. They do not block them. If a profile is flagged, show the results with a softer message and invite the user to retake the questionnaire.

| Check | How to compute | Flag when |
|---|---|---|
| Incomplete | Count the missing answers | More than 10 missing |
| Low effort | Find the share of answers that are the same value, and the standard deviation of all raw answers | Share of 90% or more, or standard deviation below 0.5 |
| Too fast | Median seconds per item (only if you track timing) | Below 1.5 seconds |
| Yes-saying or no-saying | ARS index = mean of all 96 **raw** answers, before reversing | 3.75 or above (yes-sayer), or 2.25 or below (no-sayer) |

**Why the ARS index works.** The questionnaire has 48 "+" items and 48 "-" items. Someone who answers consistently lands near 3, whatever their strengths are. For example, a person high in everything answers 5 on "+" items and 1 on "-" items, which averages to 3. A mean far from 3 usually means the person tends to agree, or disagree, with everything. The paper controls for this tendency (acquiescence) statistically. **[Paper]** The index here is a simple MVP proxy for that. **[Fit rule]**

**Optional attention checks.** The paper's own data collection included direct attention checks. **[Paper]** You can add one or two items such as "For this item, please select *Applies mostly*". Exclude them from scoring.

### Step 3. Reverse the negative items **[Paper]**

- For "+" items: scored value = raw answer.
- For "-" items: scored value = 6 - raw answer.

So 1 becomes 5, 2 becomes 4, 3 stays 3, 4 becomes 2, and 5 becomes 1.

### Step 4. Compute each strength score **[Paper, with a Fit rule for missing data]**

Strength score = the mean of its 4 scored items. The range is 1.00 to 5.00, in steps of 0.25.

Missing answers **[Fit rule]**: if 3 of the 4 items are answered, use the mean of those 3. If fewer than 3 are answered, the score is null and the strength is not shown.

### Step 5. Worked example: Curiosity (CUR)

| Item | Key | Raw answer | Scored |
|---|---|---|---|
| 7. Am not all that curious about the world. | - | 2 | 6 - 2 = 4 |
| 31. Am excited by many different activities. | + | 4 | 4 |
| 55. Can find something of interest in any situation. | + | 5 | 5 |
| 79. Have few interests. | - | 1 | 6 - 1 = 5 |

CUR = (4 + 4 + 5 + 5) / 4 = **4.50**

---

## 4. Building the person's profile

### 4.1 Absolute level **[Fit rule, based on the response labels]**

Each score can be read against the wording of the answer scale. This needs no comparison to other people.

| Score | Level label | Meaning |
|---|---|---|
| 4.50 to 5.00 | Very characteristic | On average, "applies mostly" to "applies completely" |
| 3.75 to 4.49 | Characteristic | Mostly applies |
| 3.00 to 3.74 | Moderate | Applies moderately |
| 2.25 to 2.99 | Less characteristic | Applies only slightly to moderately |
| 1.00 to 2.24 | Rarely characteristic | Applies only slightly or not at all |

### 4.2 Relative ranking within the person (the main output)

1. Sort the person's 24 scores from highest to lowest.
2. Keep ties as ties. Never break a tie arbitrarily and present it as a real difference.

### 4.3 Tiers **[Fit rule]**

| Tier | Rule | How to name it to the user |
|---|---|---|
| Top | The 5 highest scores. If the 6th or 7th score is within 0.25 of the 5th, include it too (7 at most). | "Your core strengths" |
| Middle | Everything else | "Supporting strengths" |
| Bottom | The 5 lowest scores, using the same tie rule in reverse | "Less-used strengths". Never call them weaknesses. |

If the top tier's scores are all below 3.75, still show the tier, and add a note that the person describes their strengths modestly overall.

### 4.4 Meaningful-difference rule **[Fit rule]**

Treat two of a person's strengths as clearly different only if their scores are **0.50 or more apart**. That equals two answer points across the 4 items.

The reason: scores move in steps of 0.25, so changing a single answer by one point moves a score by 0.25. With reliability around .75, about a quarter of each score is noise. Smaller gaps are within noise.

**Never show users a numeric rank from 1 to 24.**

---

## 5. Comparing people with each other (norms) **[Fit rule]**

- Do not compare users with each other until you have your own reference sample. Aim for at least 300 completed, unflagged profiles from your target population. The paper's UK and German samples are not your users, and the paper is not a norm table.
- Once you have that sample, compute for each strength:
  - z = (person score - sample mean) / sample SD
  - percentile = share of the reference sample scoring lower
- Recompute norms periodically as the user base grows.
- The VIA Institute's own guidance also advises against comparing individuals' raw scores with each other, because people use the rating scale differently. Within-person tiers (section 4) avoid this problem.

---

## 6. Interpretation rules (what the product says)

**Do**
- Present tiers and level labels.
- Frame results as "how you describe yourself right now". The paper describes strengths as skills that are malleable and develop with practice. **[Paper]**
- Invite reflection, for example: "Where did this strength help you in a past context? Where does it help you now?"

**Do not**
- Show a precise rank or claim a decimal-level difference matters.
- Call low scores weaknesses or deficits.
- Use the results for hiring, screening or any decision about the person. This is consistent with Fit's developmental principle and with VIA's own guidelines.
- Present results as a diagnosis.

**Virtue clusters.** Grouping the 24 strengths into 6 virtues is a conceptual mapping. The paper does not validate virtue-level scores. If you use the grouping, show it as a descriptive grouping only, not as 6 additional scores. Also remember the naming gray area with the VIA Institute: avoid "VIA" branding, and consider using your own grouping and labels for anything user-facing.

---

## 7. Scale quality reference **[Paper, Table 9]**

Omega measures internal consistency; .70 or higher is acceptable. Retest is the correlation between answers given 3 weeks apart. Values are shown as UK / Germany.

| Code | Strength | Omega (UK / DE) | Retest 3 wks (UK / DE) | Caution |
|---|---|---|---|---|
| APP | Appreciation of Beauty & Excellence | 0.75 / 0.69 | 0.64 / 0.74 |  |
| CUR | Curiosity | 0.75 / 0.82 | 0.64 / 0.80 |  |
| EQU | Equity / Fairness | 0.80 / 0.78 | 0.58 / 0.71 |  |
| FOR | Forgiveness | 0.75 / 0.83 | 0.54 / 0.75 |  |
| GRA | Gratitude | 0.84 / 0.74 | 0.65 / 0.67 |  |
| HOP | Hope | 0.80 / 0.79 | 0.72 / 0.84 | Model fit concerns in both countries (authors say it may need refinement). |
| HUM | Humor | 0.79 / 0.83 | 0.67 / 0.82 |  |
| INT | Integrity / Honesty | 0.83 / 0.80 | 0.68 / 0.77 |  |
| JUD | Judgment | 0.75 / 0.67 | 0.59 / 0.58 | Lower reliability in both countries. |
| KIN | Kindness | 0.77 / 0.69 | 0.66 / 0.75 |  |
| LEA | Leadership | 0.76 / 0.76 | 0.64 / 0.75 | Model fit near the limit (authors say it may need refinement). |
| LOV | Love (capacity to love and be loved) | 0.75 / 0.73 | 0.69 / 0.77 |  |
| LER | Love of Learning | 0.80 / 0.81 | 0.53 / 0.71 |  |
| MOD | Modesty | 0.72 / 0.66 | 0.76 / 0.76 | Lower internal consistency in Germany. |
| ORI | Originality / Creativity | 0.79 / 0.80 | 0.72 / 0.79 |  |
| PEV | Perseverance (Industry) | 0.81 / 0.82 | 0.53 / 0.77 |  |
| PER | Perspective | 0.74 / 0.74 | 0.73 / 0.70 |  |
| PRU | Prudence | 0.63 / 0.77 | 0.76 / 0.76 | Low internal consistency in the UK sample. |
| REG | Self-Regulation (Self-Control) | 0.68 / 0.57 | 0.53 / 0.64 | Lowest reliability of all 24. Treat with most caution. |
| SIQ | Social Intelligence | 0.81 / 0.72 | 0.69 / 0.66 |  |
| SPI | Spirituality / Religiousness | 0.73 / 0.81 | 0.77 / 0.83 | Weakest model fit of all 24 (authors say it may need refinement). |
| TEA | Teamwork (Citizenship) | 0.74 / 0.68 | 0.66 / 0.63 |  |
| VAL | Valor / Bravery | 0.73 / 0.77 | 0.75 / 0.73 |  |
| ZES | Zest / Vitality | 0.81 / 0.83 | 0.72 / 0.82 |  |

**How to use this table:** if a caution-flagged strength sits right at a tier boundary, give it less weight in recommendations. Self-Regulation (REG) deserves the most care.

---

## 8. Validating with your own users **[Fit rule, using the paper's methods]**

Do this after roughly 150 to 300 completed profiles.

1. **Internal consistency.** Compute Cronbach's alpha and McDonald's omega for each strength.
   - In Python, use `pingouin.cronbach_alpha`. For omega, use `semopy` or `factor_analyzer`, or R `psych::omega`.
   - Compare the results with the table in section 7.
   - Flag a strength if alpha is below .50 or omega is below .60.
2. **Item-total correlations.** For each item, compute the correlation with the rest of its strength's items, after reversing the "-" items. Flag any item below .20 or negative. This usually signals a wording or translation problem.
3. **Test-retest.** Invite 50 or more users to retake the questionnaire after about 3 weeks, then correlate their scores. The paper found about .66 (UK) to .74 (Germany). **[Paper]**
4. **ARS index.** Check that its distribution is centered near 3.
5. **Spanish or other translations.** Follow the paper's TRAPD approach: Translation, Review, Adjudication, Pretest, Documentation. **[Paper]** Then validate each language version separately before mixing data across languages.

---

## 9. Reference implementation (Python)

```python
from statistics import mean, median, pstdev

KEY = {
    "APP": {"plus": [28, 76], "minus": [4, 52]},
    "CUR": {"plus": [31, 55], "minus": [7, 79]},
    "EQU": {"plus": [12, 60], "minus": [36, 84]},
    "FOR": {"plus": [5, 53], "minus": [29, 77]},
    "GRA": {"plus": [10, 34], "minus": [58, 82]},
    "HOP": {"plus": [45, 69], "minus": [21, 93]},
    "HUM": {"plus": [43, 91], "minus": [19, 67]},
    "INT": {"plus": [15, 39], "minus": [63, 87]},
    "JUD": {"plus": [61, 85], "minus": [13, 37]},
    "KIN": {"plus": [33, 57], "minus": [9, 81]},
    "LEA": {"plus": [40, 88], "minus": [16, 64]},
    "LOV": {"plus": [27, 51], "minus": [3, 75]},
    "LER": {"plus": [65, 89], "minus": [17, 41]},
    "MOD": {"plus": [35, 83], "minus": [11, 59]},
    "ORI": {"plus": [25, 49], "minus": [1, 73]},
    "PEV": {"plus": [8, 56], "minus": [32, 80]},
    "PER": {"plus": [46, 94], "minus": [22, 70]},
    "PRU": {"plus": [23, 95], "minus": [47, 71]},
    "REG": {"plus": [20, 44], "minus": [68, 92]},
    "SIQ": {"plus": [62, 86], "minus": [14, 38]},
    "SPI": {"plus": [24, 72], "minus": [48, 96]},
    "TEA": {"plus": [30, 54], "minus": [6, 78]},
    "VAL": {"plus": [2, 50], "minus": [26, 74]},
    "ZES": {"plus": [18, 66], "minus": [42, 90]},
}

NAMES = {
    "APP": "Appreciation of Beauty & Excellence",
    "CUR": "Curiosity",
    "EQU": "Equity / Fairness",
    "FOR": "Forgiveness",
    "GRA": "Gratitude",
    "HOP": "Hope",
    "HUM": "Humor",
    "INT": "Integrity / Honesty",
    "JUD": "Judgment",
    "KIN": "Kindness",
    "LEA": "Leadership",
    "LOV": "Love (capacity to love and be loved)",
    "LER": "Love of Learning",
    "MOD": "Modesty",
    "ORI": "Originality / Creativity",
    "PEV": "Perseverance (Industry)",
    "PER": "Perspective",
    "PRU": "Prudence",
    "REG": "Self-Regulation (Self-Control)",
    "SIQ": "Social Intelligence",
    "SPI": "Spirituality / Religiousness",
    "TEA": "Teamwork (Citizenship)",
    "VAL": "Valor / Bravery",
    "ZES": "Zest / Vitality",
}


def level_label(score):
    if score is None:
        return None
    if score >= 4.50:
        return "Very characteristic"
    if score >= 3.75:
        return "Characteristic"
    if score >= 3.00:
        return "Moderate"
    if score >= 2.25:
        return "Less characteristic"
    return "Rarely characteristic"


def _tier(ordered, scales, size=5, tie_window=0.25, max_size=7):
    """Take the first `size` codes, extended by ties within tie_window of the cutoff."""
    if len(ordered) <= size:
        return list(ordered)
    cutoff = scales[ordered[size - 1]]
    tier = list(ordered[:size])
    for code in ordered[size:max_size]:
        if abs(scales[code] - cutoff) <= tie_window:
            tier.append(code)
        else:
            break
    return tier


def score_profile(answers, item_seconds=None):
    """
    answers: dict {item position 1-96: raw answer 1-5, or None if skipped}
    item_seconds: optional list of seconds spent on each item
    """
    raw = {p: answers.get(p) for p in range(1, 97)}
    given = [v for v in raw.values() if v is not None]

    # Step 2: data-quality checks
    flags = []
    missing = 96 - len(given)
    if missing > 10:
        flags.append("incomplete")
    ars_index = None
    if given:
        top_share = max(given.count(v) for v in set(given)) / len(given)
        if top_share >= 0.90 or pstdev(given) < 0.5:
            flags.append("low_effort")
        ars_index = round(mean(given), 2)
        if ars_index >= 3.75:
            flags.append("yes_saying")
        elif ars_index <= 2.25:
            flags.append("no_saying")
    if item_seconds and median(item_seconds) < 1.5:
        flags.append("too_fast")

    # Steps 3-4: reverse "-" items, then average each strength
    scales = {}
    for code, key in KEY.items():
        vals = [raw[p] for p in key["plus"] if raw[p] is not None]
        vals += [6 - raw[p] for p in key["minus"] if raw[p] is not None]
        scales[code] = round(mean(vals), 2) if len(vals) >= 3 else None

    # Section 4: tiers
    valid = [c for c in scales if scales[c] is not None]
    ordered = sorted(valid, key=lambda c: (-scales[c], c))
    top = _tier(ordered, scales)
    bottom = [c for c in _tier(ordered[::-1], scales) if c not in top]

    result = {}
    for code in KEY:
        tier = "top" if code in top else "bottom" if code in bottom else "middle"
        result[code] = {
            "name": NAMES[code],
            "score": scales[code],
            "level": level_label(scales[code]),
            "tier": tier if scales[code] is not None else None,
        }

    return {
        "strengths": result,
        "top": top,
        "bottom": bottom,
        "ars_index": ars_index,
        "missing": missing,
        "flags": flags,
        "low_modesty_note": bool(top) and all(scales[c] < 3.75 for c in top),
    }
```

---

## 10. Output format for the app (example)

```json
{
  "strengths": {
    "CUR": {"name": "Curiosity", "score": 4.5, "level": "Very characteristic", "tier": "top"}
  },
  "top": ["CUR", "LER", "ORI", "HOP", "KIN"],
  "bottom": ["PRU", "MOD", "SPI", "REG", "HUM"],
  "ars_index": 3.1,
  "missing": 0,
  "flags": [],
  "low_modesty_note": false
}
```

---

## 11. Source notes

- Items, keys and positions were transcribed from Table 7 of the 2023 revision. They are identical in the 2021 draft (v1.01). All 96 positions and keys were checked programmatically against the paper's text.
- One typo was corrected: item 52 reads "other comment" in the paper and was changed to "others comment".
- The IPIP variable IDs in the paper's table contain duplicates (v225 and v329 each appear twice), so use the item **position number** (1 to 96) as the item ID.
- Licensing: IPIP items are public domain (https://ipip.ori.org/newPermission.htm). The VIA Institute claims rights over the VIA Classification and the "VIA" name, so keep "VIA" out of user-facing materials and get legal advice before commercial launch.
