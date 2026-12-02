import json, sys, re
d = json.load(open(sys.argv[1])); full, starts = d["full"], d["starts"]
# (exact text where a turn starts, speaker). Judged from content: the host asks the questions.
markers = [
 ("This episode is brought to you", "HOST"),
 ("Raviv, thank you so much for taking", "HOST"),
 ("Thank you for having me.", "FOUNDER"),
 ("So I thought where we could kick off", "HOST"),
 ("Sure. So maybe slightly before", "FOUNDER"),
 ("As you describe it, it seems complicated", "HOST"),
 ("So actually it's a very interesting point", "FOUNDER"),
 ("Would you be able to share with us an example", "HOST"),
 ("Yeah, that's a great question and obviously", "FOUNDER"),
 ("Now let's talk a little bit about your background", "HOST"),
 ("So maybe a little bit about myself.", "FOUNDER"),
 ("I'm curious. It sounds like part of the mission", "HOST"),
 ("You have no idea how lucky I am", "FOUNDER"),
 ("Now you've got some great investors", "HOST"),
 ("Yeah, so first of all I think we are lucky", "FOUNDER"),
 ("Excellent. We're coming up on the tail end", "HOST"),
 ("So my young brother", "FOUNDER"),
 ("last question. Can you tell us about a charity", "HOST"),
 ("So recently there's a biote company", "FOUNDER"),
 ("Well, Raviv, thank you so much again", "HOST"),
 ("Thank you. Thank you so much.", "FOUNDER"),
 ("[Music]", "OTHER"),
]
pos = []
for mk, sp in markers:
    n = full.count(mk); assert n == 1, (mk, n)
    pos.append((full.index(mk), sp))
assert pos == sorted(pos), "out of order"
def t_at(i):
    t = starts[0][1]
    for off, ts in starts:
        if off <= i: t = ts
        else: break
    return t
turns = []
for k, (p, sp) in enumerate(pos):
    e = pos[k+1][0] if k+1 < len(pos) else len(full)
    turns.append({"speaker": sp, "start": t_at(p), "text": full[p:e].strip()})
w = {}
for t in turns: w[t["speaker"]] = w.get(t["speaker"],0) + len(t["text"].split())
print("words by speaker:", w)
for i,t in enumerate(turns): print(i, t["speaker"], t["start"], len(t["text"].split()), "|", t["text"][:70], "...", t["text"][-50:])
json.dump(turns, open(sys.argv[2],"w"), indent=1)
