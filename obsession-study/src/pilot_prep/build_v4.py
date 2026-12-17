import json, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
passages = json.load(open(sys.argv[1])) if sys.argv[1] != "none" else []; turns = json.load(open(sys.argv[2])) if sys.argv[2] != "none" else []; OUT = sys.argv[3]
TOPICS = ["Himself","Problem or mission","Product or technology","Customers or results","Market or competition","Team or company","Investors","Other"]
OVERALL = ["Obsessive","Harmonious","Both","Neither or not enough"]
B = Font(bold=True); BIG = Font(bold=True, size=14); WRAP = Alignment(wrap_text=True, vertical="top")
GIVEN = PatternFill("solid", fgColor="F0EFEC"); FILL = PatternFill("solid", fgColor="FFF7D6"); HEAD = PatternFill("solid", fgColor="E7F1FB")
thin = Side(style="thin", color="CCCCCC"); BOX = Border(left=thin, right=thin, top=thin, bottom=thin)

# (header, width, given?)
COLS = [
 ("Passage", 8, True), ("Time in video", 9, True), ("Host's question", 34, True), ("What the founder says", 70, True),
 ("1. Main topic", 16, False), ("2. Second topic\n(optional)", 16, False),
 ("3. Obsessive style\n0 = none\n1 to 7 = strength", 13, False),
 ("4. Harmonious style\n0 = none\n1 to 7 = strength", 13, False),
 ("5. Intensity\n0 = none\n1 to 7 = strength", 13, False),
 ("6. Words that stand out\n(copy the exact words)", 34, False),
 ("7. Why?\n(one or two lines)", 40, False),
 ("8. Confidence\n1 = guess\n2 = fairly sure\n3 = sure", 12, False),
]
wb = Workbook()

# ---------- Instructions ----------
ins = wb.active; ins.title = "Instructions"
ins.column_dimensions["A"].width = 26; ins.column_dimensions["B"].width = 100
def line(a="", b="", font=None, fill=None):
    ins.append([a, b]); r = ins.max_row
    for c in ins[r]:
        c.alignment = WRAP
        if font: c.font = font
        if fill: c.fill = fill
line("How founders talk about their work", "", BIG)
line("", "Thank you for helping. You will read short passages from a podcast interview with a startup founder and judge HOW he goes about his work, from the way he talks about it. About 3 minutes per passage. There are no right answers: your reasons are what we need most. (Codebook Draft 4)")
line("Video", "The link is in the Coding tab notes; each passage has its time in the video.")
line("Before you start", "Save a copy of this file with your name, for example coding_<interview>_<your name>.xlsx. Look at the Examples tab first. Work alone, and do not look anything up about the company.")
line("")
line("The idea", "", B, HEAD)
line("", "Research on passion (Vallerand's model) finds two kinds of passion. In both, people love their work. The difference is control.")
line("Obsessive", "An inner pressure the person does not control. It shows as a closed, rigid, controlling way of working: one right way, push through no matter what.")
line("Harmonious", "Freely chosen and enjoyed, with no inner pressure. It shows as an open, flexible way of working: curious, learns from feedback, enjoys the work, calm about outcomes.")
line("", "We look for this mostly in how founders talk about the business (product, customers, market, team), because there they are not trying to sound passionate.")
line("")
line("For each passage, fill the 8 yellow columns", "", B, HEAD)
line("1. Main topic", "What is he mostly talking about? Pick from the list: Himself, Problem or mission, Product or technology, Customers or results, Market or competition, Team or company, Investors, Other.")
line("2. Second topic", "Optional. If a second topic takes a real part of the passage, pick it too.")
line("3. Obsessive style", "0 if none. 1 = one faint sign, 3 = one clear sign, 5 = several clear signs, 7 = the whole passage. Signs: ONE RIGHT WAY (dismisses alternatives, critics or competitors). FEEDBACK AS AN OBSTACLE (pushes through instead of learning). TIGHT CONTROL (he personally decides or checks everything). NARROW FOCUS (everything comes back to one goal, number or enemy). PERSONAL STAKES (winning as personal proof, losing as a threat). COST AS NORMAL (2 a.m. calls, no weekends, said as if normal). Drive, ambition and urgency alone go in Intensity, not here.")
line("4. Harmonious style", "0 if none. Otherwise 1 to 7. Signs: OPEN (weighs options, admits he could be wrong). FEEDBACK AS INFORMATION (customers or data changed his mind; he experiments). SHARED OWNERSHIP (relies on and credits the team). CURIOSITY (interest in the problem itself). ENJOYMENT (joy, gratitude, fun in the work itself). FREE CHOICE, NO PRESSURE (does it because he wants to; calm about outcomes). PROPORTION (it matters, but it is not life or death).")
line("5. Intensity", "0 if none, then 1 to 7: how much drive, urgency, ambition or conviction he shows, whatever the kind. Signs: URGENCY (speed, no time to lose). AMBITION (massive, the whole market). ALL-IN EFFORT (whatever it takes). CONVICTION (it has to work).")
line("6. Words that stand out", "Copy one or two exact phrases that caught your attention.")
line("7. Why?", "In one or two lines, in your own words: what you saw, or why there is not enough.")
line("8. Confidence", "1 = a guess, 2 = fairly sure, 3 = sure.")
line("", "The overall call (Obsessive, Harmonious, Both, Neither) is worked out from questions 3 and 4: a style counts when it scores 3 or more.")
line("")
line("Rules that prevent most mistakes", "", B, HEAD)
line("", "Questions 3, 4 and 5 are separate: a passage can score on all three, or be 0 on all three.")
line("", "Drive, ambition, urgency and confidence go in Intensity. Obsessive needs its own sign: shutting out options, feedback or people, or treating the cost as normal.")
line("", "Enjoyment counts as harmonious: excitement about the work, gratitude, calm about outcomes.")
line("", "The word 'obsessed' does not decide anything. Look at how he acts on it.")
line("", "A plain description of the product is 0, 0 and low intensity. Many passages look like this.")
line("", "When unsure, give your best answer and a confidence of 1. Do not skip a passage.")
line("")
line("When you finish", "Send the file back to Marcelo.")
for r in ins.iter_rows():
    for c in r:
        if c.column == 1 and c.value and not c.font.bold: c.font = B

# ---------- Coding and Examples ----------
def make_sheet(title, rows):
    ws = wb.create_sheet(title)
    ws.append([h for h,_,_ in COLS])
    for i,(h,w,given) in enumerate(COLS, 1):
        c = ws.cell(row=1, column=i); c.font = B; c.alignment = WRAP; c.fill = GIVEN if given else FILL; c.border = BOX
        ws.column_dimensions[get_column_letter(i)].width = w
    ws.row_dimensions[1].height = 80
    for r in rows: ws.append(r)
    for row in ws.iter_rows(min_row=2):
        for c in row:
            c.alignment = WRAP; c.border = BOX
            if c.column > 4: c.fill = FILL
    for r in range(2, ws.max_row+1): ws.row_dimensions[r].height = 230
    ws.freeze_panes = "E2"
    n = ws.max_row
    def dv(formula, cols, msg):
        v = DataValidation(type="list", formula1=formula, allow_blank=True, showErrorMessage=True, error=msg); ws.add_data_validation(v)
        for k in cols: L = get_column_letter(k); v.add(f"{L}2:{L}{max(n,2)}")
    dv('"' + ",".join(TOPICS) + '"', [5,6], "Pick a topic from the list")
    dv('"0,1,2,3,4,5,6,7"', [7,8,9], "Use 0 to 7")
    dv('"1,2,3"', [12], "Use 1, 2 or 3")
    return ws

ex = [
 ["EX1","","How do you decide what to build next?",
  "Honestly, we used to decide everything in a room with the three founders. Our first big customer told us the dashboard was useless for their nurses, and my first reaction was, they're using it wrong. Then we sat with the nurses for two weeks and I realized they were right. We threw out half the product. Now every feature starts with a customer call, and our engineers own those calls, not me. The part I love is still the hard modeling problem underneath, but I've learned that the model doesn't matter if nobody on the floor can use it. We're probably still wrong about a few things, and that's fine, we'll find out.",
  "Product or technology","Customers or results",0,6,3,
  "\"I realized they were right\"; \"our engineers own those calls, not me\"; \"We're probably still wrong about a few things, and that's fine\"",
  "Customer feedback changed the product, he handed decisions to the team, and he expects to be wrong again. His first closed reaction is told as something he got past.",3],
 ["EX2","","How does the product work?",
  "Our platform connects to the hospital's records system through standard interfaces, then the model scores each patient every hour and sends an alert to the nurse's phone. Setup takes about two weeks, and we price per bed.",
  "Product or technology","",0,0,1,"(nothing stands out)","A plain description of how the product works. Nothing about how he goes about the work.",3],
 ["EX3","","Who do you see as competition?",
  "Every other company in this space is building toys. We don't do pilots, we don't do custom work, and I personally sign off on every contract, because the one time I didn't, we lost three months.",
  "Market or competition","Himself",5,0,4,"\"building toys\"; \"I personally sign off on every contract\"",
  "Dismisses every competitor and keeps personal control of every deal. Confidence alone would not count; here he shuts others out.",2],
]
make_sheet("Examples (invented)", ex)
make_sheet("Coding", [[p["id"], p["start"], p["q"], p["text"]] + [""]*8 for p in passages] if passages else [[f"P{i:02d}", "", "", ""] + [""]*8 for i in range(1, 16)])

# ---------- Transcript ----------
tr = wb.create_sheet("Full transcript")
tr.append(["Time","Speaker","Text"])
for c in tr[1]: c.font = B; c.fill = HEAD
lab = {"HOST":"Host","FOUNDER":"Founder","OTHER":""}
for t in turns:
    if t["speaker"] != "OTHER": tr.append([t["start"], lab[t["speaker"]], t["text"]])
tr.column_dimensions["A"].width = 8; tr.column_dimensions["B"].width = 10; tr.column_dimensions["C"].width = 120
for row in tr.iter_rows(min_row=2):
    for c in row: c.alignment = WRAP
wb.save(OUT); print(wb.sheetnames)
