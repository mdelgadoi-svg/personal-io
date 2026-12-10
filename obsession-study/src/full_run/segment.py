import re, json, glob, os, sys
TX = sys.argv[1]; OUT = sys.argv[2]
SKIP_ROWS = {"4"}  # Ben Horowitz: an investor, not a founder
def parse(path):
    txt = open(path, encoding="utf-8").read()
    head, _, body = txt.partition("\n---\n")
    meta = dict(l.split(": ", 1) for l in head.splitlines() if ": " in l)
    turns = []
    for block in body.split("\n\n"):
        block = block.strip()
        m = re.match(r"^([^:]{1,40}): (.*)$", block, flags=re.S)
        if m: turns.append([m.group(1).strip(), m.group(2).strip()])
    return meta, turns
def split_answer(text, target=200, hi=300):
    words = text.split()
    if len(words) <= hi: return [text]
    k = round(len(words) / target); bounds, prev = [], 0
    ends = [i+1 for i, w in enumerate(words) if re.search(r'[.?!]["”’]?$', w)]
    for j in range(1, k):
        ideal = round(j * len(words) / k)
        cand = [e for e in ends if abs(e-ideal) <= 60 and e-prev >= 100 and len(words)-e >= 100]
        b = min(cand, key=lambda e: abs(e-ideal)) if cand else ideal
        bounds.append(b); prev = b
    parts, a = [], 0
    for b in bounds + [len(words)]: parts.append(" ".join(words[a:b])); a = b
    return parts
allp, srcs = [], []
for path in sorted(glob.glob(f"{TX}/row*.txt")):
    meta, turns = parse(path)
    row = meta.get("excel_row", "?")
    if row in SKIP_ROWS or "_ros" in path: continue
    founders = [f.strip().upper() for f in meta.get("founder_speakers", "").split(";") if f.strip()]
    if not founders or not turns: continue
    if os.path.basename(path).startswith("row236"):
        founders = ["RAVIV"]
    tid = os.path.basename(path)[:-4]
    prev_q, n0 = "", len(allp)
    # merge consecutive turns by the same founder
    merged = []
    for s, t in turns:
        if merged and merged[-1][0] == s: merged[-1][1] += " " + t
        else: merged.append([s, t])
    for s, t in merged:
        if s.upper() not in founders:
            if len(t.split()) >= 6: prev_q = f"{s.title()}: {t}"
            continue
        if len(t.split()) < 40: continue
        q = prev_q if len(prev_q.split()) <= 150 else " ".join(prev_q.split()[:150]) + " ..."
        parts = split_answer(t)
        for i, p in enumerate(parts):
            allp.append({"transcript": tid, "row": row, "company": meta.get("company", ""), "founder": s.title(), "host_question": q if i == 0 else "(Same answer, continued.)", "founder_text": p, "words": len(p.split())})
    srcs.append((tid, row, meta.get("company"), len(allp) - n0, meta.get("show", "")[:30]))
for i, p in enumerate(allp): p["passage"] = f"Q{i+1:04d}"
json.dump(allp, open(OUT, "w"), indent=1, ensure_ascii=False)
for s in srcs: print(s)
print("total passages:", len(allp), "| words:", sum(p["words"] for p in allp))
