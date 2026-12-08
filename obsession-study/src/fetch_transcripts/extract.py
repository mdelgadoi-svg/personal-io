import re, sys, json, csv
RAW, TARGETS, OUTJ = sys.argv[1], sys.argv[2], sys.argv[3]
L_ = r"[^\W\d_]"
NAME = r"[A-Z]" + L_ + r"*[.'\u2019-]?" + L_ + r"*(?: [A-Z]" + L_ + r"*[.'\u2019-]?" + L_ + r"*){0,3}"
SPK = re.compile(r"^(" + NAME + r"): (.+)$")
def lines_of(path): return [l.strip() for l in open(path, encoding="utf-8", errors="ignore") if l.strip()]
def seq(L):
    s = next(i for i, l in enumerate(L) if l == "Transcript")
    e = next((i for i in range(s, len(L)) if L[i].startswith("Mentioned in this episode") or L[i] == "More Episodes"), len(L))
    turns = []
    for l in L[s+1:e]:
        m = SPK.match(l)
        if m and m.group(1) not in ("Chapters",):
            turns.append([m.group(1), m.group(2)])
        elif turns and len(l.split()) >= 12:
            turns[-1][1] += " " + l
    window = " ".join(L[s+1:e])
    from collections import Counter
    names = {n for n, c in Counter(re.findall(r"(" + NAME + r"): ", window)).items() if c >= 2 and n not in ("Chapters",)}
    split = []
    if names:
        pat = re.compile(r"\s(?=(?:" + "|".join(re.escape(n) for n in sorted(names, key=len, reverse=True)) + r"): )")
        for spk, text in turns:
            parts = pat.split(text)
            split.append([spk, parts[0]])
            for q in parts[1:]:
                n, _, rest = q.partition(": "); split.append([n, rest])
    else: split = turns
    out = []
    for t in split:
        if not out or out[-1] != t: out.append(t)
    return out
def cl(L):
    s = next(i for i, l in enumerate(L) if l.startswith("Play the audio to listen along"))
    e = next(i for i in range(s, len(L)) if l_startswith(L[i], "Our transcripts are open source"))
    turns, spk = [], None
    for l in L[s+1:e]:
        if len(l.split()) <= 4 and re.match(r"^[A-Z][^\W\d_]+(?: [A-Z][^\W\d_]+){0,2}$", l): spk = l; continue
        if spk:
            if turns and turns[-1][0] == spk and turns[-1][2] == "open": turns[-1][1] += " " + l
            else: turns.append([spk, l, "open"])
    return [[a, b] for a, b, _ in turns]
def l_startswith(l, p): return l.startswith(p)
def ros(L):
    s = next(i for i, l in enumerate(L) if l == "Show full transcript")
    body = [l for l in L[s+1:] if not l.startswith("## ")]
    # drop trailing site footer lines (short)
    while body and len(body[-1].split()) < 8: body.pop()
    if body and len(body) > 1 and body[0] in body[1]: body = body[1:]
    return [["UNLABELED", " ".join(body)]]
res = []
for line in open(TARGETS):
    row, comp, tag, url = line.rstrip("\n").split("\t")
    txt = f"{RAW}/r{row}_{tag}.txt"
    try:
        L = lines_of(txt)
        kind = tag.split("_")[0]
        turns = {"seq": seq, "cl": cl, "ros": ros}.get(kind, lambda L: None)(L)
    except Exception as ex:
        turns = None; print("FAIL", row, tag, ex)
    if not turns: res.append({"row": row, "company": comp, "tag": tag, "url": url, "turns": []}); continue
    words = {}
    for s, t in turns: words[s] = words.get(s, 0) + len(t.split())
    res.append({"row": row, "company": comp, "tag": tag, "url": url, "turns": turns, "words": words})
    print(row, comp, tag, "turns", len(turns), "| words by speaker:", sorted(words.items(), key=lambda x: -x[1])[:6])
json.dump(res, open(OUTJ, "w"), indent=1, ensure_ascii=False)
