import json, glob, re, statistics as st, csv, sys
R = "/tmp/claude-0/-home-user-personal-io/9b40a5bb-ed70-5c74-b784-b624729cc881/scratchpad"
P = {p["passage"]: p for p in json.load(open(f"{R}/run/passages_all.json"))}
C = {}
for f in sorted(glob.glob(f"{R}/run/out/batch*.json")):
    for x in json.load(open(f)): C[x["passage"]] = x
missing = sorted(set(P) - set(C)); extra = sorted(set(C) - set(P))
print("coded", len(C), "of", len(P), "| missing", missing[:10], "| extra", extra[:5])
# PhaseV from the pilot (same instructions, run 1)
pv = {p["id"]: p for p in json.load(open(f"{R}/pilot/passages.json"))}
for x in json.load(open(f"{R}/pilot/ai/run1.json")):
    pid = "PV" + x["passage"][1:]
    P[pid] = {"passage": pid, "transcript": "row236_phasev_raviv-pryluk", "row": "236", "company": "PhaseV", "founder": "Raviv Pryluk", "host_question": pv[x["passage"]]["q"], "founder_text": pv[x["passage"]]["text"], "words": pv[x["passage"]]["n"]}
    C[pid] = x
# checks
def norm(s): return re.sub(r"\s+", " ", s.replace("’","'").replace("“",'"').replace("”",'"')).strip().lower()
bad_q = []
for k, x in C.items():
    w = x["words_that_stand_out"]
    if not w.startswith("(nothing"):
        for q in [q.strip().strip('"').strip() for q in w.split(";") if q.strip()]:
            if norm(q) not in norm(P[k]["founder_text"]): bad_q.append((k, q))
    for f in ("obsessive_style","harmonious_style","engagement","confidence"): x[f] = int(x[f])
print("quotes not verbatim:", len(bad_q), bad_q[:5])
PROMPT = re.compile(r"passion|obsess|hours|sacrific|work[- ]life|burn ?out", re.I)
for k in P: P[k]["prompted"] = 1 if PROMPT.search(P[k]["host_question"]) and not P[k]["host_question"].startswith("(Same") else 0
# Excel deal data
d = json.load(open(f"{R}/work/dump.json"))["All_286_Deals_Enriched_Master"][1:]
deal = {str(r[0]): r for r in d}
FIRMS = {"a16z": ("Andreessen", "a16z"), "Sequoia": ("Sequoia",), "Lightspeed": ("Lightspeed",), "Accel": ("Accel",), "Founders Fund": ("Founders Fund",), "General Catalyst": ("General Catalyst",), "Kleiner Perkins": ("Kleiner",)}
def firms(row):
    s = str(deal[row][7]) + " " + str(deal[row][13])
    return "; ".join(f for f, keys in FIRMS.items() if any(k in s for k in keys))
SHOW = {}
for k, p in P.items():
    t = p["transcript"]; SHOW[k] = "Sequoia Training Data" if t.endswith(("_seq", "_seq_a", "_seq_b")) else ("Changelog" if t.endswith("_cl") else "Key Executives")
founders = {}
for k, p in P.items():
    founders.setdefault((p["founder"], p["company"], p["row"]), []).append(k)
rows = []
for (fn, comp, row), ks in sorted(founders.items(), key=lambda x: (x[0][1], x[0][0])):
    xs = [C[k] for k in ks]; n = len(xs); words = sum(P[k]["words"] for k in ks)
    ov = [x["overall"] for x in xs]
    biz = [C[k] for k in ks if C[k]["topic_1"] != "Himself" and not P[k]["prompted"]]
    selfx = [C[k] for k in ks if C[k]["topic_1"] == "Himself"]
    r = deal[row]
    rows.append({
     "founder": fn, "company": comp, "excel_row": row, "show": SHOW[ks[0]], "passages": n, "founder_words": words,
     "pct_obsessive": round(100*sum(o in ("Obsessive","Both") for o in ov)/n), "pct_harmonious": round(100*sum(o in ("Harmonious","Both") for o in ov)/n),
     "pct_neither": round(100*ov.count("Neither or not enough")/n),
     "mean_obsessive_style": round(st.mean(x["obsessive_style"] for x in xs), 2), "mean_harmonious_style": round(st.mean(x["harmonious_style"] for x in xs), 2),
     "mean_engagement": round(st.mean(x["engagement"] for x in xs), 2),
     "tilt_obsessive_minus_harmonious": round(st.mean(x["obsessive_style"] - x["harmonious_style"] for x in xs), 2),
     "biz_passages_unprompted": len(biz), "biz_mean_obsessive": round(st.mean(x["obsessive_style"] for x in biz), 2) if biz else "", "biz_mean_harmonious": round(st.mean(x["harmonious_style"] for x in biz), 2) if biz else "",
     "himself_passages": len(selfx), "prompted_passages": sum(P[k]["prompted"] for k in ks),
     "deal_date": r[2], "deal_type": r[3], "deal_size_musd": r[4], "post_valuation_musd": r[5], "big7_investors": firms(row), "lead_investors_excel": r[7],
    })
json.dump({"founders": rows, "coded": C, "passages": P, "show": SHOW}, open(f"{R}/run/results.json", "w"), ensure_ascii=False, default=str)
allx = list(C.values())
print("passages:", len(allx), "| overall:", {o: sum(x['overall']==o for x in allx) for o in ("Obsessive","Harmonious","Both","Neither or not enough")})
print("mean OS", round(st.mean(x["obsessive_style"] for x in allx),2), "mean HS", round(st.mean(x["harmonious_style"] for x in allx),2), "mean ENG", round(st.mean(x["engagement"] for x in allx),2))
for r in rows: print(f'{r["founder"][:20]:20} {r["company"][:14]:14} n={r["passages"]:3} Obs%={r["pct_obsessive"]:3} Harm%={r["pct_harmonious"]:3} Nei%={r["pct_neither"]:3} OS={r["mean_obsessive_style"]:.2f} HS={r["mean_harmonious_style"]:.2f} ENG={r["mean_engagement"]:.2f} deal={r["deal_size_musd"]} val={r["post_valuation_musd"]} {r["big7_investors"]}')
