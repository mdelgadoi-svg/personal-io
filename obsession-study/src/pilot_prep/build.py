import json, re, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.worksheet.datavalidation import DataValidation
turns = json.load(open(sys.argv[1])); S = sys.argv[2]
# 1. labeled transcript
hdr = """company: PhaseV
founder: Raviv Pryluk (CEO, co-founder)
excel_row: 236
source_url: https://www.youtube.com/watch?v=TbTxkGK2C5s
show: Key Executives (Healthcare Technology Report), YouTube channel "Key Executives"
date: 2025-09-09 (YouTube publish date)
deal_date: 2025-05-13 (Accel, Insight Partners), so this appearance is after the deal
host: RJ Lumba
transcript_source: YouTube captions, copied by Marcelo (automatic; not corrected)
speaker_labels: added by Claude on Dec 2, 2026. Rule given by Marcelo: the person who talks less is the host. Turn boundaries set by content (the host asks the questions). Host 706 words, founder 2,192
---
"""
lab = {"HOST":"HOST","FOUNDER":"RAVIV","OTHER":"OTHER"}
with open(f"{S}/data/transcripts/row236_phasev_raviv-pryluk.txt","w") as f:
    f.write(hdr)
    for t in turns: f.write(f"[{t['start']}] {lab[t['speaker']]}: {t['text']}\n\n")
# 2. passages
OVERRIDE = {'12:10': [104]}  # caption puts a period mid-sentence at word 130; cut at the end of the previous thought instead
full = json.load(open('full.json'))
def time_of(snippet):
    i = full['full'].find(snippet); ts = full['starts'][0][1]
    for off, s in full['starts']:
        if off <= i: ts = s
        else: break
    return ts
def split_answer(text, target=200, hi=300, force=None):
    words = text.split()
    if force:
        b = [0] + force + [len(words)]
        return [' '.join(words[b[i]:b[i+1]]) for i in range(len(b)-1)]
    if len(words) <= hi: return [text]
    k = round(len(words)/target)
    bounds, prev = [], 0
    ends = [i+1 for i,w in enumerate(words) if re.search(r'[.?!]$', w)]
    for j in range(1, k):
        ideal = round(j*len(words)/k)
        cand = [e for e in ends if abs(e-ideal) <= 60 and e-prev >= 100 and len(words)-e >= 100]
        b = min(cand, key=lambda e: abs(e-ideal)) if cand else ideal
        bounds.append(b); prev = b
    parts, a = [], 0
    for b in bounds + [len(words)]:
        parts.append(" ".join(words[a:b])); a = b
    return parts
passages, q = [], ""
for t in turns:
    if t["speaker"] == "HOST": q = t["text"]; continue
    if t["speaker"] != "FOUNDER": continue
    if len(t["text"].split()) < 40: continue
    parts = split_answer(t["text"], force=OVERRIDE.get(t["start"]))
    for i, p in enumerate(parts):
        passages.append({"start": t["start"] if i == 0 else time_of(" ".join(p.split()[:6])), "q": q if i == 0 else "(Same answer, continued.) " + q, "text": p, "n": len(p.split()), "part": f"{i+1} of {len(parts)}"})
for i, p in enumerate(passages): p["id"] = f"P{i+1:02d}"
json.dump(passages, open(sys.argv[3],"w"), indent=1)
for p in passages: print(p["id"], p["start"], p["part"], p["n"], "|", p["text"][:60], "...", p["text"][-40:])
# 3. workbook
H = ["coder_id","transcript_id","passage_id","start_time","host_question","passage_text","word_count",
     "TOPIC","OS_present","OS_intensity","OS_signs","HS_present","HS_intensity","HS_signs","ENG",
     "self_talk","PAS_present","PAS_intensity","HP_present","HP_intensity","OP_present","OP_intensity",
     "OBS_word","OBS_target","EMO_POS","EMO_NEG","QUAL","QUANT","IMM","PROMPTED",
     "key_quote","why","confidence","notes"]
wb = Workbook(); ws = wb.active; ws.title = "Coding"
ws.append(H)
for p in passages:
    ws.append(["", "row236_phasev", p["id"], p["start"], p["q"], p["text"], p["n"]] + [""]*(len(H)-7))
bold = Font(bold=True); fill = PatternFill("solid", fgColor="E7F1FB"); core = PatternFill("solid", fgColor="E5F4E4"); sec = PatternFill("solid", fgColor="F0EFEC")
col = {h: i+1 for i,h in enumerate(H)}
for c in ws[1]:
    c.font = bold; c.alignment = Alignment(wrap_text=True, vertical="top")
    c.fill = core if c.value in ("TOPIC","OS_present","OS_intensity","OS_signs","HS_present","HS_intensity","HS_signs","ENG") else (sec if col[c.value] >= col["self_talk"] and col[c.value] <= col["IMM"] else fill)
widths = {"host_question":40,"passage_text":80,"OS_signs":22,"HS_signs":22,"key_quote":35,"why":40,"notes":30,"TOPIC":16,"OBS_target":14}
from openpyxl.utils import get_column_letter
for h,i in col.items():
    ws.column_dimensions[get_column_letter(i)].width = widths.get(h, 11)
for r in range(2, len(passages)+2):
    ws.row_dimensions[r].height = 260
    for c in ws[r]: c.alignment = Alignment(wrap_text=True, vertical="top")
ws.freeze_panes = "G2"
n = len(passages)+1
def dv(formula, cols, prompt):
    v = DataValidation(type="list", formula1=formula, allow_blank=True, showErrorMessage=True, errorTitle="Not allowed", error=prompt)
    ws.add_data_validation(v)
    for h in cols:
        L = get_column_letter(col[h]); v.add(f"{L}2:{L}{n}")
dv('"0,1"', ["OS_present","HS_present","self_talk","PAS_present","HP_present","OP_present","OBS_word","EMO_POS","EMO_NEG","QUAL","QUANT","IMM","PROMPTED"], "Use 0 or 1")
dv('"1,2,3,4,5,6,7"', ["OS_intensity","HS_intensity","ENG","PAS_intensity","HP_intensity","OP_intensity"], "Use 1 to 7")
dv('"product,customers,market,competition,team,fundraising,company story,personal,other"', ["TOPIC"], "Pick a topic from the list")
dv('"1,2,3"', ["confidence"], "Use 1, 2 or 3")
# instructions sheet
ins = wb.create_sheet("How to code")
lines = open(f"{S}/human_coding/instructions.md").read().splitlines()
lines = [l for l in lines if l.strip()]
for l in lines: ins.append([l.lstrip("# ")])
ins.column_dimensions["A"].width = 130
for row in ins.iter_rows():
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
for c in ins["A"]:
    if c.value and not c.value[:1].isdigit() and not c.value.startswith("-") and len(c.value) < 60: c.font = bold
# transcript sheet
tr = wb.create_sheet("Full transcript")
tr.append(["start","speaker","text"])
for c in tr[1]: c.font = bold
for t in turns: tr.append([t["start"], lab[t["speaker"]], t["text"]])
tr.column_dimensions["A"].width = 8; tr.column_dimensions["B"].width = 10; tr.column_dimensions["C"].width = 120
for row in tr.iter_rows(min_row=2):
    for c in row: c.alignment = Alignment(wrap_text=True, vertical="top")
wb.save(f"{S}/human_coding/coding_sheet_row236_phasev.xlsx")
print("saved")
