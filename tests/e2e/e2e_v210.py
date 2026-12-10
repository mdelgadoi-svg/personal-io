# v2.10: the whole path of Life Planning (his "last proof", Dec 9): circle 1 (summary), circle 2
# (where I am now, three stories about the future, Find my direction), circle 3 (the quick look),
# then the assessment and sharing it. Also what someone new sees first (his friends and family).
# The person is made up (tests/fixtures/personas, Ana).
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []

# Ana with the questionnaire and her three strength stories done; nothing from circle 2 yet.
SEED = """async () => {
  const p = JSON.parse(await (await fetch('/tests/fixtures/personas/a-coherent.json')).text());
  const d = p.direction;
  const future = d.stories.filter((s) => ['y10', 'y3', 'm6'].includes(s.kind));
  d.stories = d.stories.filter((s) => !['y10', 'y3', 'm6'].includes(s.kind));
  delete d.now;
  const st = { settings: {}, goals: p.goals, tasks: [], events: [], days: {}, log: [], journal: [], returns: [],
    lastOpenDate: '2026-12-09', moments: [{ id: 'mm', kind: 'morning', at: '2026-12-09T08:00:00', chose: null }], direction: d };
  localStorage.setItem('personal-io:v1', JSON.stringify(st));
  return Object.fromEntries(future.map((s) => [s.kind, s.text]));
}"""
reply = lambda f: open(f'tests/fixtures/personas/replies/{f}.txt', encoding='utf8').read()
data = lambda pg: json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))
redraw = lambda pg: pg.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")
clip = lambda pg: pg.evaluate('navigator.clipboard.readText()')


def no_sideways(pg, where):
    sw = pg.evaluate('document.documentElement.scrollWidth'); cw = pg.evaluate('document.documentElement.clientWidth')
    assert sw <= cw, f'{where}: scrolls sideways ({sw} > {cw})'

def paste(pg, text):
    if pg.locator('#sum-text').count() == 0: pg.click('[data-action="sum-open"]')
    pg.fill('#sum-text', text); pg.click('[data-action="sum-read"]')

def no_dash(pg, where):
    assert '—' not in pg.inner_text('#view'), f'{where}: an em dash on screen'


with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1366, 900)]:
        tag = 'phone' if w < 500 else 'computer'
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2)
        c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
        pg = c.new_page()
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 9, 10, 0))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        # The share sheet is the phone's; here it is left out, so sharing copies the text.
        pg.add_init_script('delete Navigator.prototype.share;')

        # Someone new (a friend with the link): what this is, what it needs, where it is kept. No Connect yet.
        pg.goto(BASE)
        pg.wait_for_selector('.circ-svg')
        intro = pg.inner_text('.lp-intro')
        assert 'ChatGPT' in intro and 'stays in this browser' in intro, intro
        assert pg.locator('text=Connect').count() == 0, 'no Connect before any goal'
        assert pg.inner_text('.circ-row[href="#going"] .circ-state') == 'Best after My strengths. About 45 minutes.'
        assert pg.inner_text('.circ-row[href="#world"] .circ-state') == "After Where I'm going."
        assert pg.locator('a[href="#assessment"]').count() == 0
        assert pg.locator('dialog[open]').count() == 0, 'no morning question for someone new'
        no_sideways(pg, 'new life planning')
        pg.screenshot(path=f'{OUT}/v210-new-{tag}.png', full_page=True)
        pg.goto(BASE + '#assessment'); pg.wait_for_selector('.dir-go a')
        assert pg.locator('.dir-go a').get_attribute('href') == '#direction', 'the assessment points to the next circle'

        future = pg.evaluate(SEED)
        pg.goto(BASE + '#direction'); pg.reload(); pg.wait_for_selector('.dir-steps')

        # Circle 1: the summary through her AI (the words say "your AI": friends may use ChatGPT).
        pg.click('[data-action="copy-summary-prompt"]')
        assert 'My CV' in clip(pg)
        assert 'Claude' not in pg.inner_text('#view'), 'circle 1 says "your AI"'
        paste(pg, reply('a-summary-good'))
        pg.wait_for_function("location.hash === '#results'")
        nxt = pg.locator('.dir-go a[href="#going"]')
        assert nxt.inner_text() == "Next: Where I'm going"
        nxt.click(); pg.wait_for_selector('.dir-steps')

        # Circle 2, step 1: where she is now, filled from her CV, kept through a redraw while she types.
        assert pg.inner_text('.plan-title') == "Where I'm going"
        assert [t for t in pg.locator('.dir-step h3').all_inner_texts()] == ['Where I am now', 'Three stories about your future', 'Find my direction']
        pg.click('[data-action="now-open"]'); pg.wait_for_selector('#now-box')
        assert pg.input_value('#now-live') == 'Valencia, Spain', pg.input_value('#now-live')
        assert pg.locator('[data-action="now-open"]').count() == 0, 'one main button while the form is open'
        assert 'FROM YOUR CV' in pg.inner_text('#now-box').upper()
        pg.fill('#now-extra', 'My manager said a regional data team may open next year.')
        pg.locator('#now-extra').blur(); redraw(pg)
        assert pg.input_value('#now-extra').startswith('My manager'), 'typed text survives a redraw'
        pg.click('[data-action="now-save"]')
        d = data(pg)['direction']
        assert d['now']['extra'][0]['text'].startswith('My manager')
        assert not d['now'].get('live'), 'a field left as the CV said it stays the CV\'s'
        assert pg.locator('.dir-step').nth(0).get_attribute('class').endswith('is-done')

        # Step 2: three stories about the future, 150 to 1000 words, with a counter. A short one is not saved.
        pg.click('a[href="#future"]'); pg.wait_for_selector('#st-text')
        assert 'STORY 1 OF 3' in pg.inner_text('.sq-count').upper()
        assert '5 to 10 years' in pg.inner_text('.st-q')
        pg.fill('#st-text', 'I lead a small team.')
        assert pg.inner_text('#st-words') == '5 words. Save opens at 150. Your draft is kept if you stop here.', pg.inner_text('#st-words')
        pg.click('[data-action="story-save"]')
        assert not any(s['kind'] == 'y10' for s in data(pg)['direction']['stories']), 'too short: not saved'
        assert pg.input_value('#st-text') == 'I lead a small team.', 'the draft stays'
        assert pg.locator('.st-tags').count() == 0, 'no strength tags on a story about the future'
        for i, kind in enumerate(['y10', 'y3', 'm6']):
            pg.fill('#st-text', future[kind])
            assert 'Ready to save' in pg.inner_text('#st-words')
            pg.click('[data-action="story-save"]')
            assert any(s['kind'] == kind for s in data(pg)['direction']['stories']), kind
            if i == 0:
                no_sideways(pg, 'future story')
                pg.screenshot(path=f'{OUT}/v210-future-{tag}.png', full_page=True)
            pg.click('[data-action="story-next"]')
        pg.wait_for_function("location.hash === '#going'")
        assert pg.locator('.dir-step').nth(1).get_attribute('class').endswith('is-done')

        # Step 3: Find my direction. The prompt carries her stories; a summary answer pasted here goes to circle 1.
        pg.click('[data-action="copy-direction-prompt"]')
        prompt = clip(pg)
        assert future['y10'][:60] in prompt and 'PERSONAL IO START: DIRECTION' in prompt
        assert 'My manager said' in prompt
        paste(pg, 'hello')
        assert 'did not come through' in pg.inner_text('#sum-msg')
        paste(pg, reply('a-direction-good'))
        pg.wait_for_selector('#going-goal')
        assert pg.inner_text('#going-goal .as-goal') == 'Lead a public health data team that helps patients get seen sooner'
        assert 'Still open' in pg.inner_text('#going-goal')
        no_dash(pg, 'circle 2'); no_sideways(pg, 'circle 2')
        pg.screenshot(path=f'{OUT}/v210-going-{tag}.png', full_page=True)
        pg.click('.dir-go a[href="#world"]'); pg.wait_for_function("location.hash === '#world'"); pg.wait_for_selector('[data-action="copy-world-prompt"]')

        # Circle 3: the quick look. Its prompt carries the horizons and the goal, not the stories.
        assert pg.inner_text('.plan-title') == 'What the world needs'
        pg.click('[data-action="copy-world-prompt"]')
        prompt = clip(pg)
        assert 'Lead a public health data team' in prompt and 'Fits: 5 to 10 years' in prompt
        assert future['y10'][:60] not in prompt, 'no stories in the quick look'
        assert 'Use what you already know' in prompt
        no_sideways(pg, 'circle 3')
        pg.screenshot(path=f'{OUT}/v210-world-{tag}.png', full_page=True)
        paste(pg, reply('a-world-good'))
        pg.wait_for_function("location.hash === '#assessment'")
        pg.wait_for_selector('.as-goal')

        # The assessment: what you do well, what you want and if it makes sense, the market, the best idea.
        heads = [t.strip().upper() for t in pg.locator('#view .pl-head').all_inner_texts()]
        assert heads == ['WHAT YOU DO WELL', 'WHAT YOU WANT', 'THE MARKET NOW', 'THE BEST IDEA FOR YOU'], heads
        assert pg.locator('.as-hz').count() == 3
        assert pg.locator('.as-fit').all_inner_texts() == ['Makes sense', 'Makes sense', 'Partly'], pg.locator('.as-fit').all_inner_texts()
        text = pg.inner_text('#view')
        for part in ['Do your goals make sense?', 'Where to apply', 'What to change in your CV', 'This week', 'The regional health service data team',
                     'Write the 3 questions to ask', 'June 2026', "general knowledge"]:
            assert part in text, part
        assert 'Book the room for the test' not in text, 'a 45 minute step is not a micro-step'
        no_dash(pg, 'assessment'); no_sideways(pg, 'assessment')
        pg.screenshot(path=f'{OUT}/v210-assessment-{tag}.png', full_page=True)
        pg.click('[data-action="share-results"]')
        shared = clip(pg)
        assert shared.startswith('My Personal IO assessment (Dec 9, 2026)'), shared[:80]
        assert future['y10'][:60] not in shared, 'no story text in what she shares'

        # Life Planning: three circles done, the assessment one tap away, the ultimate goal over her goals.
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-svg')
        assert pg.locator('.circ-row.is-on').count() == 3
        assert pg.locator('a.btn[href="#assessment"]').inner_text() == 'See my assessment'
        assert 'Lead a public health data team' in pg.inner_text('.lp-ultimate')
        assert pg.locator('.lp-intro').count() == 0
        pg.screenshot(path=f'{OUT}/v210-life-{tag}.png', full_page=True)

        # Clearing a saved story about the future works, like the other stories.
        pg.goto(BASE + '#future'); pg.wait_for_selector('#st-text')
        pg.fill('#st-text', ''); pg.click('[data-action="story-save"]')
        y10 = [x for x in data(pg)['direction']['stories'] if x['kind'] == 'y10']
        assert y10 and y10[-1]['text'] == '', 'cleared'
        pg.fill('#st-text', future['y10']); pg.click('[data-action="story-save"]')

        # She changes her direction later: the assessment asks for the quick look again.
        pg.goto(BASE + '#going'); pg.wait_for_selector('.dir-steps')
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 9, 11, 0))
        paste(pg, reply('a-direction-good'))
        pg.goto(BASE + '#assessment'); pg.wait_for_selector('.as-goal')
        assert 'Do the quick look again' in pg.inner_text('.res-alert')
        c.close()
    b.close()
print('PAGE ERRORS', errors)
