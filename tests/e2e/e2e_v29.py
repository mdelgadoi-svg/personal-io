# v2.9: Direction, step 3 "Make my summary" and the strengths summary on screen.
# The person is made up (tests/fixtures/personas, Ana). Checks the paste step (good, broken, wrong box),
# the summary in his brief's order, the notice, and the layout on a phone and a computer.
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []
NOTICE = ("This is an estimate. AI can be wrong. It is also your own view of yourself, so other people's view is missing. "
          "Still, this is where you can start working from.")

# Ana with the questionnaire and her stories done, before any answer from her Claude.
SEED = """async () => {
  const p = JSON.parse(await (await fetch('/tests/fixtures/personas/a-coherent.json')).text());
  const st = { settings: {}, goals: p.goals, tasks: [], events: [], days: {}, log: [], journal: [], returns: [],
    lastOpenDate: '2026-12-08', moments: [{ id: 'mm', kind: 'morning', at: '2026-12-08T08:00:00', chose: null }], direction: p.direction };
  localStorage.setItem('personal-io:v1', JSON.stringify(st));
  return p.expect;
}"""
reply = lambda f: open(f'tests/fixtures/personas/replies/{f}.txt', encoding='utf8').read()
data = lambda pg: json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))

def no_sideways(pg, where):
    sw = pg.evaluate('document.documentElement.scrollWidth'); cw = pg.evaluate('document.documentElement.clientWidth')
    assert sw <= cw, f'{where}: scrolls sideways ({sw} > {cw})'

# A redraw, like the minute clock or a sync does.
redraw = lambda pg: pg.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")

def paste(pg, text):
    if pg.locator('#sum-text').count() == 0: pg.click('[data-action="sum-open"]')
    pg.fill('#sum-text', text); pg.click('[data-action="sum-read"]')

with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1366, 900)]:
        tag = 'phone' if w < 500 else 'computer'
        c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2)
        c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
        pg = c.new_page()
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 8, 10, 0))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE + '#goals')
        expect = pg.evaluate(SEED)
        pg.goto(BASE + '#direction'); pg.reload(); pg.wait_for_selector('.dir-steps')
        titles = pg.locator('.dir-step h3').all_inner_texts()
        assert titles == ['Questionnaire', 'Three stories', 'Make my summary'], titles
        # Before any answer: the names, a button to make the summary, and the notice.
        lead = pg.inner_text('.dir-sum-lead')
        assert lead == 'Based on what we could review, these are your strongest strengths:', lead
        assert pg.locator('.dir-make').count() == 1
        assert pg.inner_text('.dir-notice').strip() == NOTICE
        no_sideways(pg, 'before the summary')
        pg.screenshot(path=f'{OUT}/v29-before-{tag}.png', full_page=True)

        # Copy the prompt: it goes to the clipboard and the box opens.
        pg.click('.dir-make [data-action="copy-summary-prompt"]'); pg.wait_for_selector('#sum-text')
        prompt = pg.evaluate('navigator.clipboard.readText()')
        assert '=== PERSONAL IO START: SUMMARY ===' in prompt and 'My CV:' in prompt, prompt[:200]

        # A broken answer saves nothing, keeps the text and says what to do.
        before = json.dumps(data(pg)['direction'])
        broken = reply('a-summary-broken-chatty')
        paste(pg, broken)
        pg.wait_for_selector('#sum-msg:not([hidden])')
        assert 'paste' in pg.inner_text('#sum-msg').lower(), pg.inner_text('#sum-msg')
        assert pg.input_value('#sum-text') == broken, 'the text stays'
        assert pg.locator('#sum-fix:not([hidden])').count() == 1, 'a note for his Claude'
        assert json.dumps(data(pg)['direction']) == before, 'nothing saved'
        pg.click('#sum-fix')
        assert 'PERSONAL IO START' in pg.evaluate('navigator.clipboard.readText()')
        # A redraw keeps the message and the note; a new paste clears them.
        redraw(pg); pg.wait_for_selector('#sum-text')
        assert pg.locator('#sum-msg:not([hidden])').count() == 1 and pg.locator('#sum-fix:not([hidden])').count() == 1, 'kept through a redraw'
        assert pg.input_value('#sum-text') == broken
        pg.fill('#sum-text', 'x')
        assert pg.locator('#sum-msg[hidden]').count() == 1, 'a new paste clears the old message'

        # An answer for another step is kept for that step.
        paste(pg, reply('a-direction-good'))
        pg.wait_for_selector('.toast:has-text("kept for then")')
        assert data(pg)['direction']['analysis']['ultimate']['text'].startswith('Lead a public health data team')
        assert not data(pg)['direction'].get('summary')
        assert pg.input_value('#sum-text') == '', 'the box stays open, empty, for the summary answer'

        # The good answer: the summary in his order.
        paste(pg, reply('a-summary-good'))
        pg.wait_for_selector('.dir-par')
        names = pg.locator('.dir-names li').all_inner_texts()
        assert names == expect['summary'], names
        par = pg.locator('.dir-par').first.inner_text()
        assert par.startswith('Based on your experiences'), par
        assert pg.locator('.dir-one').count() >= 3, 'each strength folded'
        assert pg.locator('.dir-one[open]').count() == 0, 'folded on first look'
        alert = pg.inner_text('.dir-alert > p')
        assert alert == 'Your CV does not show Kindness. You may not be selling yourself well here.', alert
        assert pg.inner_text('.dir-notice').strip() == NOTICE
        assert 'From your Claude, Dec 8, 2026.' in pg.inner_text('.dir-when')
        assert 'Ready.' in pg.inner_text('.dir-steps'), 'step 3 done'
        v = pg.inner_text('#view')
        assert '—' not in v, 'no em dash on screen'
        d = data(pg)['direction']
        assert d['summary']['estimate'] is True and d['summary']['cvAt'], d['summary'].keys()
        # Hard skills: folded below on a phone, open on the right on a computer.
        hard = pg.locator('.dir-hard'); wide = pg.locator('.dir-hard-wide')
        assert hard.count() == 1 and wide.count() == 1
        main_box = pg.locator('.dir-sum-main').bounding_box(); side_box = pg.locator('.dir-side').bounding_box()
        if w < 500:
            assert hard.is_visible() and hard.get_attribute('open') is None and not wide.is_visible(), 'folded on a phone'
            assert side_box['y'] > main_box['y'] + main_box['height'] - 2, 'below the summary on a phone'
        else:
            assert wide.is_visible() and not hard.is_visible(), 'open on a computer'
            assert 'SQL' in wide.inner_text()
            assert side_box['x'] >= main_box['x'] + main_box['width'], 'beside the summary on a computer'
            heading = pg.locator('.dir .pl-head').last.bounding_box()
            assert abs(main_box['x'] - heading['x']) < 2, 'the summary stays in the page column'
        no_sideways(pg, 'summary')
        pg.evaluate("document.querySelectorAll('.toast').forEach((t) => t.remove())")
        pg.screenshot(path=f'{OUT}/v29-summary-{tag}.png', full_page=True)
        # One screen from "Your strengths" down, the way he will first see it.
        pg.evaluate("window.scrollTo(0, document.querySelector('.dir .pl-head:last-of-type').getBoundingClientRect().top + scrollY - 90)")
        pg.wait_for_timeout(200)
        pg.screenshot(path=f'{OUT}/v29-screen-{tag}.png')
        # One strength opened, and where it comes from.
        pg.locator('.dir-one summary').first.click()
        pg.click('.dir-from > summary'); pg.wait_for_selector('.dir-from .dir-ev')
        assert 'Questionnaire' in pg.inner_text('.dir-from').title(), pg.inner_text('.dir-from')[:200]
        pg.screenshot(path=f'{OUT}/v29-open-{tag}.png', full_page=True)
        # A redraw (the minute clock, a sync) leaves the folds as he left them.
        pg.click('.dir-all > summary'); pg.wait_for_timeout(100)
        redraw(pg); pg.wait_for_selector('.dir-par')
        kept = [pg.locator(f'{k}[open]').count() for k in ('.dir-one', '.dir-from', '.dir-all')]
        assert kept == [1, 1, 1], f'folds kept {kept}'
        # "+ Add one of mine" offers only strengths that are not in the summary.
        pg.click('[data-action="mine-open"]')
        opts = pg.locator('#mine-code option').all_inner_texts()
        assert opts and not set(opts) & set(expect['summary']), opts
        pg.click('[data-action="mine-cancel"]')
        # Life Planning names the strongest ones, and "See them" lands on them.
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.dir-card')
        card = pg.inner_text('.dir-card')
        assert card.startswith(f"Your strongest strengths: {expect['summary'][0]}, {expect['summary'][1]}"), card
        pg.click('.dir-card'); pg.wait_for_selector('#dir-results')
        top = pg.evaluate("document.getElementById('dir-results').getBoundingClientRect().top")
        assert 0 <= top < 200, f'lands on the results ({top})'
        # A reload keeps it all.
        pg.goto(BASE + '#direction'); pg.reload(); pg.wait_for_selector('.dir-par')
        assert pg.locator('.dir-names li').all_inner_texts() == expect['summary']
        # Taken again after the summary: its words go until his Claude makes it again.
        pg.evaluate('''() => { const s = JSON.parse(localStorage.getItem('personal-io:v1'));
          s.direction.doneAt = new Date(Date.parse(s.direction.summary.at) + 60000).toISOString();
          localStorage.setItem('personal-io:v1', JSON.stringify(s)); }''')
        pg.reload(); pg.wait_for_selector('.dir-make')
        assert pg.locator('.dir-par').count() == 0 and pg.locator('.dir-hard').count() == 0, 'old words not shown'
        assert 'made again' in pg.inner_text('.dir-make'), pg.inner_text('.dir-make')
        assert 'took the questionnaire again' in pg.inner_text('.dir-steps'), 'step 3 asks again'
        assert pg.locator('.dir-step.is-done').count() == 2
        c.close()
    b.close()
print('errors', errors)
assert not errors, errors
