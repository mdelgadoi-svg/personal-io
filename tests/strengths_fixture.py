"""Writes tests/fixtures/strengths-reference.json: 160 made-up answer sets scored by the
Fit reference (data/strengths/reference/scoring.py). Nothing personal. rules.test.js checks
that R.scoreStrengths gives exactly the same results. Run: python3 tests/strengths_fixture.py"""
import json, os, random, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
os.environ["FIT_DATA_DIR"] = str(ROOT / "data" / "strengths")
sys.path.insert(0, str(ROOT / "data" / "strengths" / "reference"))
import scoring  # noqa: E402

rng = random.Random(20261205)
cases = []
for n in range(160):
    kind = ["uniform", "narrow", "high", "low"][n % 4]
    if kind == "uniform":
        a = {p: rng.randint(1, 5) for p in range(1, 97)}
    elif kind == "narrow":
        a = {p: rng.choice([3, 4]) for p in range(1, 97)}
    elif kind == "high":
        a = {p: rng.choice([3, 4, 4, 5, 5]) for p in range(1, 97)}
    else:
        a = {p: rng.choice([1, 1, 2, 2, 3]) for p in range(1, 97)}
    for p in rng.sample(range(1, 97), rng.choice([0, 0, 3, 8, 14, 40])):
        a[p] = None
    secs = None if n % 4 else [round(rng.uniform(0.5, 6), 1) for _ in range(96)]
    r = scoring.score_profile(a, secs)
    want = {
        "top": r["top"], "bottom": r["bottom"], "ars": r["ars_index"], "missing": r["missing"],
        "flags": r["flags"], "modest": r["low_modesty_note"],
        "s": {c: [v["score"], v["tier"], v["level"]] for c, v in r["strengths"].items()},
    }
    cases.append({"a": "".join(str(a[p] or 0) for p in range(1, 97)), "secs": secs, "want": want})

out = ROOT / "tests" / "fixtures" / "strengths-reference.json"
out.write_text(json.dumps(cases, separators=(",", ":")), encoding="utf-8")
print(f"wrote {len(cases)} cases to {out}")
# "a" holds the 96 answers as digits, 0 for a skipped item.
