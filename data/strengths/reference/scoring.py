"""Strength scoring for the 96-item questionnaire.

Follows fit-strengths-scoring-and-analysis.md. Items, keys and thresholds come
from data/items.json and data/config.json. Strength names are never read here,
so renaming a strength can never change a score.
"""
import json
import os
from functools import lru_cache
from pathlib import Path
from statistics import mean, median, pstdev

DATA_DIR = Path(os.environ.get("FIT_DATA_DIR", Path(__file__).resolve().parent.parent / "data"))


@lru_cache(maxsize=None)
def _load(directory, name):
    return json.loads((Path(directory) / name).read_text(encoding="utf-8"))


def load_items():
    return _load(str(DATA_DIR), "items.json")


def load_config():
    return _load(str(DATA_DIR), "config.json")


def scoring_key(items=None):
    """{scale_code: {"plus": [positions], "minus": [positions]}}"""
    key = {}
    for item in items or load_items():
        side = "plus" if item["key"] == "+" else "minus"
        key.setdefault(item["scale_code"], {"plus": [], "minus": []})[side].append(item["position"])
    return key


def _hundredths(x):
    return int(round(x * 100))


def level_id(score, config=None):
    """Level of a score, as an id such as 'characteristic'. The wording lives in the UI strings."""
    if score is None:
        return None
    levels = (config or load_config())["levels"]
    h = _hundredths(score)
    for level in levels:
        if h >= _hundredths(level["min"]):
            return level["id"]
    return levels[-1]["id"]


def _tier(ordered, hund, size, window, max_size):
    """First `size` codes, extended by ties within `window` hundredths of the cutoff."""
    if len(ordered) <= size:
        return list(ordered)
    cutoff = hund[ordered[size - 1]]
    tier = list(ordered[:size])
    for code in ordered[size:max_size]:
        if abs(hund[code] - cutoff) <= window:
            tier.append(code)
        else:
            break
    return tier


def item_seconds_from_pages(page_seconds, items_per_page):
    """Per-item seconds: each page's time divided by the number of scored items on it."""
    out = []
    for secs, n in zip(page_seconds, items_per_page):
        if secs is None:
            continue
        out.extend([secs / n] * n)
    return out


def _check_answers(answers):
    for pos, v in answers.items():
        if not isinstance(pos, int) or isinstance(pos, bool) or not 1 <= pos <= 96:
            raise ValueError(f"bad item position: {pos!r}")
        if v is not None and (not isinstance(v, int) or isinstance(v, bool) or not 1 <= v <= 5):
            raise ValueError(f"item {pos} must be an integer from 1 to 5 or None, got {v!r}")


def score_profile(answers, item_seconds=None, attention=None, config=None, items=None):
    """
    answers: {item position 1-96: raw answer 1-5, or None if skipped}
    item_seconds: optional list of seconds per item (see item_seconds_from_pages)
    attention: optional {check id: raw answer}. Not scored; only adds `failed_attention`.
    """
    cfg = config or load_config()
    key = scoring_key(items)
    _check_answers(answers)
    raw = {p: answers.get(p) for p in range(1, 97)}
    given = [v for v in raw.values() if v is not None]

    # Data-quality checks. They flag a profile; they never block it.
    flags = []
    missing = 96 - len(given)
    if missing > cfg["missing_limit"]:
        flags.append("incomplete")
    ars_index = None
    if given:
        top_share = max(given.count(v) for v in set(given)) / len(given)
        if top_share >= cfg["low_effort"]["same_value_share"] or pstdev(given) < cfg["low_effort"]["min_sd"]:
            flags.append("low_effort")
        ars_index = round(mean(given), 2)
        if ars_index >= cfg["ars"]["yes_saying"]:
            flags.append("yes_saying")
        elif ars_index <= cfg["ars"]["no_saying"]:
            flags.append("no_saying")
    if item_seconds and median(item_seconds) < cfg["min_seconds_per_item"]:
        flags.append("too_fast")

    attn_passed = None
    if attention is not None and cfg["attention_checks"]["enabled"]:
        attn_passed = all(attention.get(c["id"]) == c["expected"] for c in cfg["attention_checks"]["checks"])
        if not attn_passed:
            flags.append("failed_attention")

    # Reverse the "-" items (6 - raw), then average each strength.
    min_n = cfg["min_answers_per_strength"]
    scales = {}
    for code, k in key.items():
        vals = [raw[p] for p in k["plus"] if raw[p] is not None]
        vals += [6 - raw[p] for p in k["minus"] if raw[p] is not None]
        scales[code] = round(float(mean(vals)), 2) if len(vals) >= min_n else None

    # Tiers
    valid = [c for c in scales if scales[c] is not None]
    hund = {c: _hundredths(scales[c]) for c in valid}
    ordered = sorted(valid, key=lambda c: (-hund[c], c))
    t = cfg["tier"]
    window = _hundredths(t["tie_window"])
    top = _tier(ordered, hund, t["size"], window, t["max_size"])
    bottom = [c for c in _tier(ordered[::-1], hund, t["size"], window, t["max_size"]) if c not in top]

    strengths = {}
    for code in key:
        tier = "top" if code in top else "bottom" if code in bottom else "middle"
        strengths[code] = {
            "score": scales[code],
            "level": level_id(scales[code], cfg),
            "tier": tier if scales[code] is not None else None,
        }

    return {
        "strengths": strengths,
        "top": top,
        "bottom": bottom,
        "ars_index": ars_index,
        "missing": missing,
        "flags": flags,
        "attn_passed": attn_passed,
        "low_modesty_note": bool(top) and all(hund[c] < _hundredths(cfg["low_modesty_threshold"]) for c in top),
    }
