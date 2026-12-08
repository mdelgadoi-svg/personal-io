import re, sys, html
h = open(sys.argv[1], errors="ignore").read()
t = re.sub(r"<script.*?</script>|<style.*?</style>", " ", h, flags=re.S)
t = re.sub(r"<br\s*/?>|</p>|</div>|</h\d>", "\n", t); t = re.sub(r"<[^>]+>", " ", t); t = html.unescape(t)
t = re.sub(r"[ \t]+", " ", t); t = re.sub(r"\n\s*\n+", "\n", t)
print(t)
