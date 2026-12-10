# v2.11: circle 1 made right (Dec 10). Every statement of a page needs an answer; the CV and LinkedIn come
# in as files (PDF, Word or text, read on the device); the results are the review: how you see yourself,
# numbered by score, then your CV and you, what your AI sees and the questions it asked.
# The people are made up (tests/fixtures/people): Lucia (a CV as PDF), Tomas (Word), Sofia (LinkedIn as PDF).
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []
F = 'tests/fixtures/people'
data = lambda pg: json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))
redraw = lambda pg: pg.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")
clip = lambda pg: pg.evaluate('navigator.clipboard.readText()')
DIRECTION = json.load(open(f'{F}/replies/p1-lucia-direction.json', encoding='utf8'))
REPLY = open(f'{F}/replies/p1-lucia-round1.txt', encoding='utf8').read()

SEED = """(direction) => {
  const st = { settings: {}, goals: [], tasks: [], events: [], days: {}, log: [], journal: [], returns: [],
    lastOpenDate: '2026-12-10', moments: [{ id: 'mm', kind: 'morning', at: '2026-12-10T08:00:00', chose: null }], direction };
  localStorage.setItem('personal-io:v1', JSON.stringify(st));
  localStorage.removeItem('personal-io:cv-files');
}"""

def no_sideways(pg, where):
    sw = pg.evaluate('document.documentElement.scrollWidth'); cw = pg.evaluate('document.documentElement.clientWidth')
    assert sw <= cw, f'{where}: scrolls sideways ({sw} > {cw})'

def heads(pg):
    return [t.strip().upper() for t in pg.locator('#view .pl-head').all_inner_texts()]

def add_file(pg, kind, path):
    pg.set_input_files(f'input[data-doc="{kind}"]', path)
    pg.wait_for_function(f"!!JSON.parse(localStorage.getItem('personal-io:cv-files') || '{{}}').{kind} || !!document.querySelector('.toast')", timeout=20000)

with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1366, 900)]:
        tag = 'phone' if w < 500 else 'computer'
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2)
        c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
        pg = c.new_page()
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 10, 10, 0))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-svg')

        # 1. Required answers: Next stays on the page and marks what is missing; Back and Stop for now still work.
        pg.evaluate("() => { localStorage.clear(); }")
        pg.goto(BASE + '#strengths'); pg.reload(); pg.wait_for_selector('.sq-item')
        pg.click('[data-pos="1"][data-v="4"]')
        pg.click('[data-action="sq-next"]')
        assert '7 are not answered yet' in pg.inner_text('#sq-msg'), pg.inner_text('#sq-msg')
        assert pg.locator('.sq-item.sq-missing').count() == 7 and 'Page 1 of 12' in pg.text_content('.sq-count')
        pg.screenshot(path=f'{OUT}/v211-required-{tag}.png')
        assert 'There are no wrong answers' in pg.inner_text('#view')

        # 2. Lucia, questionnaire and stories done. Her CV as a PDF, read on the device.
        pg.evaluate(SEED, DIRECTION)
        pg.goto(BASE + '#direction'); pg.reload(); pg.wait_for_selector('#dir-docs')
        docs = pg.inner_text('#dir-docs')
        assert 'Add my CV' in docs and 'Add my LinkedIn' in docs and 'Save to PDF' in docs, docs
        add_file(pg, 'cv', f'{F}/files/p1/cv.pdf')
        pg.wait_for_selector('.doc-row.is-in')
        row = pg.inner_text('.doc-row.is-in')
        assert 'cv.pdf' in row and '1 page' in row and '336 words' in row, row
        pg.click('[data-fold="doc-cv"] > summary')
        assert 'LUCIA HERRERA QUISPE' in pg.inner_text('.doc-pre')
        no_sideways(pg, 'strengths with a CV')
        pg.screenshot(path=f'{OUT}/v211-cv-{tag}.png', full_page=True)
        # The prompt carries the CV text, and kept on this device through a reload; never in the synced data.
        pg.click('[data-action="copy-summary-prompt"]')
        prompt = clip(pg)
        assert 'My CV (read from my file cv.pdf):' in prompt and 'Halvorsen Prado Advisory' in prompt, prompt[-400:]
        assert '100 words at most' in prompt and 'Field:' in prompt and 'Asked:' in prompt
        assert 'Halvorsen' not in json.dumps(data(pg)), 'the CV text is never in the synced data'
        pg.reload(); pg.wait_for_selector('.doc-row.is-in')
        # A Word file replaces it; a .doc gets a kind message; Remove takes it away.
        pg.click('[data-action="doc-remove"][data-kind="cv"]'); pg.wait_for_selector('input[data-doc="cv"]', state='attached')
        assert pg.locator('.doc-row.is-in').count() == 0
        add_file(pg, 'cv', f'{F}/files/p2/cv.docx')
        pg.wait_for_selector('.doc-row.is-in')
        assert 'cv.docx' in pg.inner_text('.doc-row.is-in')
        pg.click('[data-action="doc-remove"][data-kind="cv"]'); pg.wait_for_selector('input[data-doc="cv"]', state='attached')
        pg.evaluate("document.querySelectorAll('.toast').forEach((t) => t.remove())")
        pg.set_input_files('input[data-doc="cv"]', files=[{'name': 'old.doc', 'mimeType': 'application/msword', 'buffer': b'old word file'}])
        pg.wait_for_selector('.toast:has-text("Save it as PDF or Word")')
        # LinkedIn too (Sofia's, a PDF).
        add_file(pg, 'linkedin', f'{F}/files/p5/linkedin.pdf')
        pg.wait_for_selector('.doc-row.is-in')
        add_file(pg, 'cv', f'{F}/files/p1/cv.pdf')
        pg.wait_for_function("document.querySelectorAll('.doc-row.is-in').length === 2")
        pg.click('[data-action="copy-summary-prompt"]')
        prompt = clip(pg)
        assert 'My LinkedIn profile:' in prompt and 'LinkedIn:' in prompt and 'storytelling' in prompt.lower(), prompt[-300:]
        pg.click('[data-action="doc-remove"][data-kind="linkedin"]')

        # 3. Her AI's answer: the results are the review.
        if pg.locator('#sum-text').count() == 0: pg.click('[data-action="sum-open"]')
        pg.fill('#sum-text', REPLY); pg.click('[data-action="sum-read"]')
        pg.wait_for_function("location.hash === '#results'"); pg.wait_for_selector('.res-review')
        assert heads(pg) == ['HOW YOU SEE YOURSELF', 'YOUR CV AND YOU', 'WHAT YOUR AI SEES', 'MORE'], heads(pg)
        names = pg.locator('.res-item h3').evaluate_all("els => els.map(e => e.lastChild.textContent.trim())")
        assert names[0] == 'Kindness' and len(names) == 5, names
        assert pg.locator('.res-top .res-place').all_inner_texts() == ['1', '2', '2', '2', '5']
        review = pg.inner_text('.res-review')
        # Integrity ties at number 2, so it is named too (never cut by the alphabet), and her CV shows it.
        assert review.startswith('You see yourself first as Kindness, Fairness, Gratitude and Honesty. Your CV shows Honesty and Judgment, but not Kindness, Fairness or Gratitude.'), review
        assert 'Your CV says Perseverance, Teamwork and Leadership about you' in review, review
        subs = [t.strip() for t in pg.locator('.res-sub').all_inner_texts()]
        assert subs[:3] == ['In you, not in your CV', "Your CV says this, and you don't", 'Your work and your strengths'], subs
        v = pg.inner_text('#view')
        assert 'Rodrigo' in v and 'Usually rewards' in v and 'ASSUMPTION' in v.upper(), v[:1200]
        pg.click('[data-fold="asked"] > summary')
        assert 'You said:' in pg.inner_text('[data-fold="asked"]')
        pg.click('[data-fold="all"] > summary')
        assert len(pg.locator('.res-all li').all_inner_texts()) == 24
        assert '—' not in pg.inner_text('#view'), 'no em dash on screen'
        no_sideways(pg, 'results review')
        pg.evaluate("document.querySelectorAll('.toast').forEach((t) => t.remove())")
        pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{OUT}/v211-results-{tag}.png', full_page=True)
        # "Add my CV" from the results lands on the file rows.
        pg.evaluate("() => { const s = JSON.parse(localStorage.getItem('personal-io:v1')); s.direction.cv = { at: s.direction.doneAt, items: [] }; delete s.direction.summary; localStorage.setItem('personal-io:v1', JSON.stringify(s)); }")
        pg.reload(); pg.wait_for_selector('[data-action="cv-go"]')
        pg.click('[data-action="cv-go"]'); pg.wait_for_selector('#dir-docs')
        assert pg.evaluate('location.hash') == '#direction'
        c.close()
    b.close()
print('errors', errors)
assert not errors, errors
print('ok v2.11')
