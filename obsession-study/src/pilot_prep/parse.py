import re, sys, json
src, out = sys.argv[1], sys.argv[2]
segs = []  # (time_str, seconds, text)
for line in open(src, encoding="utf-8"):
    line = line.rstrip("\n")
    if not line.strip(): continue
    m = re.match(r'^(\d+):(\d\d)((?:\d+ minutes?)?(?:, )?(?:\d+ seconds?)?)(.*)$', line)
    if not m: print("NOMATCH", line[:60]); continue
    mm, ss, _, text = m.groups()
    segs.append((f"{mm}:{ss}", int(mm)*60+int(ss), text.strip()))
# full text with char -> time map
full = ""; starts = []
for t, s, text in segs:
    if full and not full.endswith(" "): full += " "
    starts.append((len(full), t)); full += text
json.dump({"full": full, "starts": starts}, open(out, "w"))
print(len(segs), "lines,", len(full.split()), "words")
