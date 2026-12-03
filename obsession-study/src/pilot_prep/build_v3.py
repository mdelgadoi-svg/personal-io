import json, sys
from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
passages = json.load(open(sys.argv[1])); turns = json.load(open(sys.argv[2])); OUT = sys.argv[3]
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
 ("5. Engagement\n1 to 7", 11, False),
 ("6. Words that stand out\n(copy the exact words)", 34, False),
 ("7. Overall, this passage reads as...", 16, False),
 ("8. Why?\n(one or two lines)", 40, False),
 ("9. Confidence\n1 = guess\n2 = fairly sure\n3 = sure", 12, False),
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
line("", "Thank you for helping. You will read 13 short passages from one podcast interview with a startup founder (PhaseV, about 18 minutes) and judge HOW he goes about his work, from the way he talks about it. About 40 minutes. There are no right answers: your reasons are what we need most.")
line("Video", "https://www.youtube.com/watch?v=TbTxkGK2C5s  (each passage has its time in the video)")
line("Before you start", "Save a copy of this file with your name, for example coding_PhaseV_Natalia.xlsx. Look at the Examples tab first. Work alone, and do not look anything up about the company.")
line("")
line("The idea", "", B, HEAD)
line("", "Research on passion (Vallerand's model) finds two kinds of passion. In both, people love their work. The difference is control.")
line("Obsessive", "An inner pressure the person does not control. It shows as a closed, rigid, controlling way of working: one right way, push through no matter what.")
line("Harmonious", "Freely chosen. It shows as an open, flexible way of working: curious, learns from feedback, changes course when the evidence says so.")
line("", "We look for this mostly in how founders talk about the business (product, customers, market, team), because there they are not trying to sound passionate.")
line("")
line("For each passage, fill the 9 yellow columns", "", B, HEAD)
line("1. Main topic", "What is he mostly talking about? Pick from the list: Himself, Problem or mission, Product or technology, Customers or results, Market or competition, Team or company, Investors, Other.")
line("2. Second topic", "Optional. If a second topic takes a real part of the passage, pick it too.")
line("3. Obsessive style", "0 if none. Otherwise 1 (one faint sign) to 7 (the whole passage, several signs). Signs: ONE RIGHT WAY (dismisses alternatives, critics or competitors). FEEDBACK AS AN OBSTACLE (pushes through instead of learning). TIGHT CONTROL (he personally decides or checks everything). NARROW FOCUS (everything comes back to one goal, number or enemy). PERSONAL STAKES (winning as personal proof, losing as a threat). COST AS NORMAL (2 a.m. calls, no weekends, said as if normal).")
line("4. Harmonious style", "0 if none. Otherwise 1 to 7. Signs: OPEN (weighs options, admits he could be wrong). FEEDBACK AS INFORMATION (customers or data changed his mind; he experiments). SHARED OWNERSHIP (relies on and credits the team). CURIOSITY (interest in the problem itself). PROPORTION (it matters, but it is not life or death).")
line("5. Engagement", "How much energy and depth he brings, whatever the kind. 1 = flat, like a brochure. 4 = specific and engaged. 7 = vivid, detailed, deeply invested. Judge the words, not the voice.")
line("6. Words that stand out", "Copy the exact words that caught your attention, that feel unusual, revealing or telling about how he works.")
line("7. Overall", "Obsessive, Harmonious, Both, or Neither or not enough. Most plain business passages will be 'Neither or not enough'. That is a normal answer.")
line("8. Why?", "In one or two lines, in your own words: why that answer, or why there is not enough.")
line("9. Confidence", "1 = a guess, 2 = fairly sure, 3 = sure.")
line("")
line("Rules that prevent most mistakes", "", B, HEAD)
line("", "Questions 3 and 4 are separate: a passage can score on both, or be 0 on both.")
line("", "Confidence or ambition alone is not obsessive. The sign is shutting out other options, feedback or people.")
line("", "The word 'obsessed' does not decide anything. Look at how he acts on it.")
line("", "A plain description of the product is 0, 0, low engagement, and 'Neither or not enough'.")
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
    dv('"0,1,2,3,4,5,6,7"', [7,8], "Use 0 to 7")
    dv('"1,2,3,4,5,6,7"', [9], "Use 1 to 7")
    dv('"' + ",".join(OVERALL) + '"', [11], "Pick from the list")
    dv('"1,2,3"', [13], "Use 1, 2 or 3")
    return ws

ex = [
 ["EX1","","How do you decide what to build next?",
  "Honestly, we used to decide everything in a room with the three founders. Our first big customer told us the dashboard was useless for their nurses, and my first reaction was, they're using it wrong. Then we sat with the nurses for two weeks and I realized they were right. We threw out half the product. Now every feature starts with a customer call, and our engineers own those calls, not me. The part I love is still the hard modeling problem underneath, but I've learned that the model doesn't matter if nobody on the floor can use it. We're probably still wrong about a few things, and that's fine, we'll find out.",
  "Product or technology","Customers or results",0,6,5,
  "\"I realized they were right\"; \"our engineers own those calls, not me\"; \"We're probably still wrong about a few things, and that's fine\"",
  "Harmonious","Customer feedback changed the product, he handed decisions to the team, and he expects to be wrong again. His first closed reaction is told as something he got past.",3],
 ["EX2","","How does the product work?",
  "Our platform connects to the hospital's records system through standard interfaces, then the model scores each patient every hour and sends an alert to the nurse's phone. Setup takes about two weeks, and we price per bed.",
  "Product or technology","",0,0,2,"(nothing stands out)","Neither or not enough","A plain description of how the product works. Nothing about how he goes about the work.",3],
 ["EX3","","Who do you see as competition?",
  "Every other company in this space is building toys. We don't do pilots, we don't do custom work, and I personally sign off on every contract, because the one time I didn't, we lost three months.",
  "Market or competition","Himself",5,0,4,"\"building toys\"; \"I personally sign off on every contract\"",
  "Obsessive","Dismisses every competitor and keeps personal control of every deal. Confidence alone would not count; here he shuts others out.",2],
]
make_sheet("Examples (invented)", ex)
make_sheet("Coding", [[p["id"], p["start"], p["q"], p["text"]] + [""]*9 for p in passages])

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
