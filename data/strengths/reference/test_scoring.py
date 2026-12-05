import json
import random
import re
import shutil
from pathlib import Path

import pytest

from app import scoring

ROOT = Path(__file__).resolve().parent.parent
LEVEL_TEXT = {
    "very_characteristic": "Very characteristic",
    "characteristic": "Characteristic",
    "moderate": "Moderate",
    "less_characteristic": "Less characteristic",
    "rarely_characteristic": "Rarely characteristic",
}


@pytest.fixture(scope="module")
def ref():
    """The reference implementation, taken straight from the scoring md."""
    md = (ROOT / "fit-strengths-scoring-and-analysis.md").read_text(encoding="utf-8")
    code = re.search(r"```python\n(.*?)```", md, re.S).group(1)
    ns = {}
    exec(code, ns)
    return ns


def random_answers(rng, kind):
    if kind == "uniform":
        a = {p: rng.randint(1, 5) for p in range(1, 97)}
    elif kind == "narrow":  # many ties
        a = {p: rng.choice([3, 4]) for p in range(1, 97)}
    else:  # leaning high
        a = {p: rng.choice([3, 4, 4, 5, 5]) for p in range(1, 97)}
    for p in rng.sample(range(1, 97), rng.choice([0, 0, 3, 8, 14])):
        a[p] = None
    return a


def test_matches_reference_implementation(ref):
    rng = random.Random(20261005)
    for n in range(600):
        answers = random_answers(rng, ["uniform", "narrow", "high"][n % 3])
        secs = None if n % 4 else [rng.uniform(0.5, 6) for _ in range(96)]
        want = ref["score_profile"](answers, secs)
        got = scoring.score_profile(answers, secs)
        assert got["top"] == want["top"], n
        assert got["bottom"] == want["bottom"], n
        assert got["ars_index"] == want["ars_index"], n
        assert got["missing"] == want["missing"], n
        assert got["flags"] == want["flags"], n
        assert got["low_modesty_note"] == want["low_modesty_note"], n
        for code, w in want["strengths"].items():
            g = got["strengths"][code]
            assert g["score"] == w["score"], (n, code)
            assert g["tier"] == w["tier"], (n, code)
            assert (LEVEL_TEXT[g["level"]] if g["level"] else None) == w["level"], (n, code)


def test_curiosity_worked_example_is_4_50():
    answers = {7: 2, 31: 4, 55: 5, 79: 1}
    assert scoring.score_profile(answers)["strengths"]["CUR"]["score"] == 4.50


def test_all_fives_gives_ars_5_and_two_flags():
    r = scoring.score_profile({p: 5 for p in range(1, 97)})
    assert r["ars_index"] == 5.0
    assert r["flags"] == ["low_effort", "yes_saying"]
    assert all(s["score"] == 3.0 for s in r["strengths"].values())


def test_all_ones_is_no_saying():
    r = scoring.score_profile({p: 1 for p in range(1, 97)})
    assert r["flags"] == ["low_effort", "no_saying"]


def test_changing_a_display_name_does_not_change_scores(tmp_path, monkeypatch):
    rng = random.Random(7)
    answers = random_answers(rng, "uniform")
    before = scoring.score_profile(answers)

    data = tmp_path / "data"
    shutil.copytree(ROOT / "data", data)
    labels = json.loads((data / "strength_labels.json").read_text(encoding="utf-8"))
    labels["CUR"]["display_name"] = "Something Totally Different"
    (data / "strength_labels.json").write_text(json.dumps(labels), encoding="utf-8")
    monkeypatch.setattr(scoring, "DATA_DIR", data)

    assert scoring.score_profile(answers) == before


def test_scoring_is_deterministic():
    answers = random_answers(random.Random(11), "high")
    assert scoring.score_profile(answers) == scoring.score_profile(dict(answers))


def test_too_fast_uses_page_time_per_item():
    cfg = scoring.load_config()
    answers = {p: (p % 5) + 1 for p in range(1, 97)}
    fast = scoring.item_seconds_from_pages([10] * 9, cfg["items_per_page"])  # about 1 second per item
    slow = scoring.item_seconds_from_pages([60] * 9, cfg["items_per_page"])
    assert len(fast) == 96
    assert "too_fast" in scoring.score_profile(answers, fast)["flags"]
    assert "too_fast" not in scoring.score_profile(answers, slow)["flags"]


def test_attention_checks():
    answers = {p: (p % 5) + 1 for p in range(1, 97)}
    ok = scoring.score_profile(answers, attention={"attn1": 4, "attn2": 4})
    bad = scoring.score_profile(answers, attention={"attn1": 4, "attn2": 2})
    none = scoring.score_profile(answers)
    assert ok["attn_passed"] is True and "failed_attention" not in ok["flags"]
    assert bad["attn_passed"] is False and "failed_attention" in bad["flags"]
    assert none["attn_passed"] is None
    # attention answers never change the strength scores
    assert ok["strengths"] == bad["strengths"] == none["strengths"]


def test_fewer_than_three_answers_gives_null_score():
    r = scoring.score_profile({7: 2, 31: 4})
    assert r["strengths"]["CUR"]["score"] is None
    assert r["strengths"]["CUR"]["tier"] is None
    assert "incomplete" in r["flags"]


def test_three_of_four_answers_uses_the_mean_of_three():
    r = scoring.score_profile({7: 2, 31: 4, 55: 5})  # 4, 4, 5
    assert r["strengths"]["CUR"]["score"] == 4.33


def test_empty_answers_do_not_crash():
    r = scoring.score_profile({})
    assert r["flags"] == ["incomplete"] and r["top"] == [] and r["bottom"] == []


def test_bad_answers_are_rejected():
    for bad in ({1: 6}, {1: 0}, {1: "3"}, {97: 3}, {1: True}):
        with pytest.raises(ValueError):
            scoring.score_profile(bad)


def test_ties_at_the_cutoff_join_the_tier():
    # 24 strengths: 5 clear highs, then two within 0.25 of the 5th, then the rest lower
    answers = {}
    key = scoring.scoring_key()
    plan = {}
    codes = sorted(key)
    for i, c in enumerate(codes):
        plan[c] = 5 if i < 5 else 4 if i < 7 else 2  # scored 5.0, 4.0, 2.0
    for c, v in plan.items():
        for p in key[c]["plus"]:
            answers[p] = v
        for p in key[c]["minus"]:
            answers[p] = 6 - v
    r = scoring.score_profile(answers)
    assert len(r["top"]) == 5  # 4.0 is 1.0 below 5.0, not within 0.25

    for c in codes[5:7]:  # raise them to 4.75-ish: 4.5 is within 0.5, so use 4.75 via 5,5,5,4
        k = key[c]
        answers[k["plus"][0]] = 5
        answers[k["plus"][1]] = 5
        answers[k["minus"][0]] = 1
        answers[k["minus"][1]] = 2  # scored 5, 5, 5, 4 -> 4.75
    r = scoring.score_profile(answers)
    assert len(r["top"]) == 7
