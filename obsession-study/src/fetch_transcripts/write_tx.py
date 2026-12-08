import json, re, csv, sys
S = sys.argv[1]
ex = json.load(open("extracted.json"))
HOSTS = {"Sonya Huang","Sonya","Pat Grady","Lauren Reeder","Stephanie Zhan","Jess Lee","Josephine Chen","Dean Meyer","Bogomill Balkansky","Brian Halligan","Jerod Santo","Adam Stacoviak","Outro","Databricks","AI Schwarzenegger"}
SITE = {"seq": ("Sequoia Capital, Training Data (sequoiacap.com)", "published transcript on the show's website, edited, with speaker names"),
        "cl": ("Changelog Interviews (changelog.com)", "published transcript on the show's website, with speaker names"),
        "ros": ("rosetta.to (copy of a YouTube video)", "automatic transcript from rosetta.to, NO speaker names: the founder's words must be separated by hand")}
DATES = {"r215_cl":"2024-05-08","r80_cl":"2024-04-03","r202_ros":"2025-07-23","r253_ros":"2026-03-10","r87_ros":"2026-03-30","r96_ros_a":"2026-03-12","r96_ros_b":"2025-02-13"}
FLAGS = {
 ("4","seq"): "EXCLUDE? Ben Horowitz is the a16z co-founder (an investor), and this row is a16z's own academy, not a founder-led startup.",
 ("15","seq_a"): "A solo conference talk, not an interview. Arjun Karanam, co-founder.",
 ("205","seq"): "Three-way conversation. Only Anton Osika (Lovable) is in the study; Mati Staniszewski is the ElevenLabs founder.",
 ("226","seq"): "CHECK: Ion Stoica is listed as an Arena co-founder by search, but the Excel names Angelopoulos and Chiang. This episode may focus on Databricks or Anyscale.",
 ("259","seq_a"): "Check the episode date against Reflection AI's founding.",
 ("259","seq_b"): "Check the episode date against Reflection AI's founding.",
 ("87","ros"): "CHECK who speaks: the title names Raviraj Jain (a Lightspeed partner), and the founder is Sri Viswanath.",
 ("96","ros_a"): "RJ Scaringe interview, mostly about Rivian (his other company).",
 ("96","ros_b"): "RJ Scaringe interview, mostly about Rivian, recorded before Mind Robotics' deal.",
 ("80","cl"): "Recorded in 2024, two years before the deal. Scott Chacon is also a GitHub co-founder.",
 ("215","cl"): "Recorded in 2024, a year before the deal.",
}
def slug(s): return re.sub(r"[^a-z0-9]+","-", re.sub(r"\s*\(.*","",s).lower()).strip("-")
idx = []
for e in ex:
    key = f"r{e['row']}_{e['tag']}"
    if not e["turns"] or sum(e["words"].values()) < 1000:
        idx.append(dict(excel_row=e["row"], company=e["company"], founder_speakers="", other_speakers="", source=e["tag"].split("_")[0], url=e["url"], file="", date=DATES.get(key,""), founder_words="", total_words=sum(e.get("words",{}).values()), speaker_labels="", status="not usable: transcript cut short on the page", flag=FLAGS.get((e["row"],e["tag"]),"")))
        continue
    kind = e["tag"].split("_")[0]
    turns = [[s.rstrip(":"), t] for s, t in e["turns"] if t.strip() and len(s) < 40]
    words = {}
    for s, t in turns: words[s] = words.get(s,0) + len(t.split())
    if kind == "ros":
        fs, others, fw = "(not separated yet)", "", ""
    else:
        fsp = [s for s in words if s not in HOSTS]
        if e["row"] == "205": fsp = ["Anton Osika"]
        fs = "; ".join(fsp); others = "; ".join(s for s in words if s not in fsp)
        fw = sum(words[s] for s in fsp)
    show, how = SITE[kind]
    fname = f"row{e['row']}_{slug(e['company'])}_{kind}{('_'+e['tag'].split('_')[1]) if '_' in e['tag'] else ''}.txt"
    hdr = f"""company: {e['company']}
founder_speakers: {fs}
excel_row: {e['row']}
source_url: {e['url']}
show: {show}
date: {DATES.get(key, 'not shown on the page; check')}
other_speakers: {others}
transcript_source: {how}
retrieved: 2026-12-08 by Claude
notes: {FLAGS.get((e['row'], e['tag']), '')}
---
"""
    with open(f"{S}/data/transcripts/{fname}", "w") as f:
        f.write(hdr)
        for s, t in turns: f.write(f"{s.upper() if kind != 'ros' else 'UNLABELED'}: {t.strip()}\n\n")
    idx.append(dict(excel_row=e["row"], company=e["company"], founder_speakers=fs, other_speakers=others, source=kind, url=e["url"], file=fname, date=DATES.get(key,""), founder_words=fw, total_words=sum(words.values()), speaker_labels="no" if kind=="ros" else "yes", status="ready" if kind!="ros" else "needs speaker separation", flag=FLAGS.get((e["row"], e["tag"]),"")))
json.dump(idx, open("index.json","w"), indent=1, ensure_ascii=False)
for i in idx: print(i["excel_row"], i["company"][:20], "|", i["status"], "|", i["founder_speakers"][:40], "|", i["founder_words"], "/", i["total_words"])
