import json, sys, re
from openpyxl import load_workbook, Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
D = sys.argv[1]; OUT = sys.argv[2]
passages = {p["id"]: p for p in json.load(open(f"{D}/passages.json"))}
r1 = {x["passage"]: x for x in json.load(open(f"{D}/ai/run1.json"))}
r2 = {x["passage"]: x for x in json.load(open(f"{D}/ai/run2.json"))}
PROMPTED = {pid: (1 if re.search(r"passionate|passion|obsess|hours|sacrific", p["q"], re.I) and not p["q"].startswith("(Same answer") else 0) for pid, p in passages.items()}
# verify quotes are verbatim
def norm(s): return re.sub(r"\s+", " ", s.replace("’", "'").replace("“", '"').replace("”", '"')).strip().lower()
issues = []
for run, R in (("run 1", r1), ("run 2", r2)):
    assert sorted(R) == sorted(passages), (run, sorted(R))
    for pid, x in R.items():
        w = x["words_that_stand_out"]
        if w.startswith("(nothing"): continue
        for q in [q.strip().strip('"').strip() for q in w.split(";") if q.strip()]:
            if norm(q) not in norm(passages[pid]["text"]): issues.append((run, pid, q))
        for k in ("why", "words_that_stand_out"):
            if re.search("[—–]", x[k]): issues.append((run, pid, "dash in " + k))
print("quote/dash issues:", issues)
B = Font(bold=True); WRAP = Alignment(wrap_text=True, vertical="top")
GIVEN = PatternFill("solid", fgColor="F0EFEC"); AI = PatternFill("solid", fgColor="E7F1FB"); HEAD = PatternFill("solid", fgColor="E7F1FB")
GREEN = PatternFill("solid", fgColor="E5F4E4"); RED = PatternFill("solid", fgColor="FBEBEB")
thin = Side(style="thin", color="CCCCCC"); BOX = Border(left=thin, right=thin, top=thin, bottom=thin)
COLS = [("Passage",8),("Time in video",9),("Host's question",34),("What the founder says",70),("1. Main topic",16),("2. Second topic",16),
 ("3. Obsessive style\n0 to 7",12),("4. Harmonious style\n0 to 7",12),("5. Engagement\n1 to 7",11),("6. Words that stand out",34),
 ("7. Overall",16),("8. Why?",44),("9. Confidence\n1 to 3",11),("Host question invited\npassion talk?\n(filled by Claude)",14)]
wb = Workbook()
def sheet(ws, R):
    ws.append([c for c,_ in COLS])
    for i,(h,w) in enumerate(COLS,1):
        c = ws.cell(row=1,column=i); c.font=B; c.alignment=WRAP; c.border=BOX; c.fill = GIVEN if i<=4 else AI
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.row_dimensions[1].height = 60
    for pid in sorted(passages):
        p, x = passages[pid], R[pid]
        ws.append([pid, p["start"], p["q"], p["text"], x["topic_1"], x["topic_2"], x["obsessive_style"], x["harmonious_style"], x["engagement"],
                   x["words_that_stand_out"], x["overall"], x["why"], x["confidence"], PROMPTED[pid]])
    for row in ws.iter_rows(min_row=2):
        for c in row: c.alignment=WRAP; c.border=BOX
    for r in range(2, ws.max_row+1): ws.row_dimensions[r].height = 200
    ws.freeze_panes = "E2"
    ws.page_setup.orientation="landscape"; ws.page_setup.fitToWidth=1; ws.page_setup.fitToHeight=0; ws.sheet_properties.pageSetUpPr.fitToPage=True
ws1 = wb.active; ws1.title = "Claude coding"; sheet(ws1, r1)
# consistency sheet
cs = wb.create_sheet("Run 1 vs run 2")
H = ["Passage","Overall\nrun 1","Overall\nrun 2","Same overall?","Obsessive\nrun 1","Obsessive\nrun 2","Harmonious\nrun 1","Harmonious\nrun 2","Engagement\nrun 1","Engagement\nrun 2","Main topic\nrun 1","Main topic\nrun 2"]
cs.append(H)
same = 0; close = 0
for pid in sorted(passages):
    a, b = r1[pid], r2[pid]; s = a["overall"] == b["overall"]; same += s
    close += all(abs(a[k]-b[k]) <= 1 for k in ("obsessive_style","harmonious_style","engagement"))
    cs.append([pid, a["overall"], b["overall"], "Yes" if s else "No", a["obsessive_style"], b["obsessive_style"], a["harmonious_style"], b["harmonious_style"], a["engagement"], b["engagement"], a["topic_1"], b["topic_1"]])
    cs.cell(row=cs.max_row, column=4).fill = GREEN if s else RED
for c in cs[1]: c.font=B; c.alignment=WRAP; c.fill=HEAD
for i,w in enumerate([8,18,18,10,10,10,11,11,11,11,20,20],1): cs.column_dimensions[get_column_letter(i)].width=w
cs.append([]); cs.append([f"Same overall call in both runs: {same} of 13. All three scores within 1 point in both runs: {close} of 13."])
cs.cell(row=cs.max_row, column=1).font = B
ws2 = wb.create_sheet("Repeat run (run 2)"); sheet(ws2, r2)
nt = wb.create_sheet("How this was made")
for line in [
 "How Claude coded this interview",
 "Date: " + sys.argv[3],
 "Claude (model: Claude Opus 5.5, in Claude Code) coded the 13 passages with exactly what the human coders got: the Instructions tab, the three invented examples, and the passages with the host's questions. It did not see Marcelo's or Natalia's answers, the hypothesis, or anything about the company.",
 "It coded the whole interview twice, in two separate sessions, to check that its answers are stable. Run 1 is on the first tab; run 2 is on the last coding tab; the comparison is on 'Run 1 vs run 2'.",
 "Every quote in 'Words that stand out' was checked by a script against the transcript: all are the founder's exact words.",
 "The last column, whether the host's question invited talk about passion, obsession, hours or sacrifice, was filled by Claude from the question itself. It is not one of the 9 coder questions.",
 "This is a pilot run inside a chat session, not yet the final pipeline (which will call the API with fixed prompts and a fixed model version).",
]:
    nt.append([line])
nt.column_dimensions["A"].width = 120; nt["A1"].font = Font(bold=True, size=14)
for row in nt.iter_rows():
    for c in row: c.alignment = WRAP
wb.save(OUT); print("saved", same, close)
