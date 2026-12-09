# v2.9: Life Planning's three circles, circle 1 "My strengths" (three steps and "See my results"),
# the results in three parts, and circles 2 and 3 as "coming next" pages (his review, Dec 8).
# The person is made up (tests/fixtures/personas, Ana).
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []
NOTICE = ("This is an estimate. AI can be wrong. It is also your own view of yourself, so other people's view is missing. "
          "Still, this is where you can start working from.")
TOP = ['Curiosity', 'Kindness', 'Love of Learning', 'Perseverance (Industry)', 'Teamwork (Citizenship)']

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
# A redraw, like the minute clock or a sync does.
redraw = lambda pg: pg.evaluate("window.dispatchEvent(new HashChangeEvent('hashchange'))")

NO_CV = '''=== PERSONAL IO START: SUMMARY ===
CV: none
Paragraph: You keep asking why, and people come to you when things get hard. | from: quiz, best story
Personality: Curious and steady. | from: quiz
About: Curiosity | what: Wanting to know more | life: Asks why at work | good: Finds new ideas | watch: Rabbit holes | from: quiz
=== PERSONAL IO END ==='''


def no_sideways(pg, where):
    sw = pg.evaluate('document.documentElement.scrollWidth'); cw = pg.evaluate('document.documentElement.clientWidth')
    assert sw <= cw, f'{where}: scrolls sideways ({sw} > {cw})'

def paste(pg, text):
    if pg.locator('#sum-text').count() == 0: pg.click('[data-action="sum-open"]')
    pg.fill('#sum-text', text); pg.click('[data-action="sum-read"]')

def tap_circle(pg, x, y):
    # A point of the drawing (its own 300 by 272 units), the way a finger taps it.
    box = pg.locator('.circ-svg').bounding_box()
    pg.mouse.click(box['x'] + x * box['width'] / 300, box['y'] + y * box['height'] / 272)

def heads(pg):
    return [t.strip().upper() for t in pg.locator('#view .pl-head').all_inner_texts()]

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
        pg.evaluate(SEED)
        pg.reload(); pg.wait_for_selector('.circ-svg')

        # Life Planning: three circles, each one saying what it is.
        assert pg.locator('.circ-svg a.circ').count() == 3
        names = pg.locator('.circ-name').all_inner_texts()
        assert names == ['My strengths', "Where I'm going", 'What the world needs'], names
        assert all(t.strip() for t in pg.locator('.circ-what').all_inner_texts())
        state = pg.inner_text('.circ-row.is-on .circ-state')
        assert state == 'Top strengths: Curiosity, Kindness and 3 more.', state
        no_sideways(pg, 'life planning')
        pg.evaluate("window.scrollTo(0, document.querySelector('.circ-svg').getBoundingClientRect().top + scrollY - 140)")
        pg.wait_for_timeout(150)
        pg.screenshot(path=f'{OUT}/v29-life-{tag}.png')
        # Circle 2 by tapping the drawing, circle 3 from the list: what each will be, coming next.
        tap_circle(pg, 236, 70); pg.wait_for_selector('.circ-soon')
        assert pg.evaluate('location.hash') == '#going', pg.evaluate('location.hash')
        assert pg.inner_text('.plan-title') == "Where I'm going"
        assert pg.inner_text('.circ-soon').upper() == 'COMING NEXT'
        assert pg.locator('.dir-step').count() == 3 and pg.locator('.dir-step button, .dir-step a').count() == 0, 'nothing to press yet'
        assert pg.inner_text('.dir-go a[href="#direction"]') == 'Back to My strengths', 'one way on, no dead end'
        nav = '.tabs a' if w > 800 else '.bottom-nav a'
        assert 'LIFE' in pg.locator(f'{nav}[aria-current="page"]').inner_text().upper(), 'a circle lights up Life Planning'
        no_sideways(pg, 'circle 2')
        pg.screenshot(path=f'{OUT}/v29-circle2-{tag}.png', full_page=True)
        # The switch: from circle 2, straight to circle 3, then to circle 1 and back (his ask, Dec 9).
        assert pg.locator('.circ-switch a').all_inner_texts() == ['My strengths', "Where I'm going", 'What the world needs']
        assert pg.get_attribute('.circ-switch a[aria-current="page"]', 'href') == '#going'
        pg.click('.circ-switch a[href="#world"]'); pg.wait_for_selector('.w-qs')
        assert pg.inner_text('.plan-title') == 'What the world needs'
        assert pg.locator('.w-q').count() == 3 and pg.locator('[data-action="copy-world-prompt"]').count() == 0
        qs = [t.strip() for t in pg.locator('.w-label').all_inner_texts()]
        assert any('Where are you right now?' in q for q in qs) and any('professionally' in q for q in qs) and any('before giving you my advice' in q for q in qs), qs
        no_sideways(pg, 'circle 3')
        pg.fill('#w-now', 'Studying in California, last year of the program.')
        pg.fill('#w-plans', 'A data role in public health.')
        redraw(pg); pg.wait_for_selector('.w-qs')
        assert pg.input_value('#w-now').startswith('Studying'), 'typed text survives a redraw'
        pg.click('[data-action="world-save"]'); pg.wait_for_selector('[data-action="copy-world-prompt"]')
        assert data(pg)['direction']['ask']['plans'] == 'A data role in public health.'
        pg.reload(); pg.wait_for_selector('.w-qs')
        assert pg.input_value('#w-plans') == 'A data role in public health.', 'saved answers stay after a reload'
        # Typed but not saved: kept through a reload, and Copy saves it first, so the prompt is never old.
        pg.fill('#w-more', 'I have a visa question.')
        pg.reload(); pg.wait_for_selector('.w-qs')
        assert pg.input_value('#w-more') == 'I have a visa question.', 'a draft survives a reload'
        pg.click('[data-action="copy-world-prompt"]')
        pg.wait_for_selector('.toast:has-text("Saved and copied")')
        wp = pg.evaluate('navigator.clipboard.readText()')
        assert 'A data role in public health.' in wp and 'Curiosity' in wp and 'I have a visa question.' in wp and '  (not told yet)' not in wp, wp[:300]
        assert data(pg)['direction']['ask']['more'] == 'I have a visa question.'
        no_sideways(pg, 'circle 3 saved')
        pg.screenshot(path=f'{OUT}/v29-world-{tag}.png', full_page=True)
        pg.click('.circ-switch a[href="#direction"]'); pg.wait_for_selector('.dir-steps')
        assert pg.get_attribute('.circ-switch a[aria-current="page"]', 'href') == '#direction'
        pg.click('.dir-back'); pg.wait_for_selector('.circ-svg')
        assert pg.inner_text('.circ-row[href="#world"] .circ-state') == 'Answered. Copy the prompt for advice.'
        # He can clear his answers.
        pg.goto(BASE + '#world'); pg.wait_for_selector('.w-qs')
        for k in ('now', 'plans', 'more'): pg.fill(f'#w-{k}', '')
        pg.click('[data-action="world-save"]'); pg.wait_for_selector('.toast:has-text("Cleared")')
        assert pg.locator('[data-action="copy-world-prompt"]').count() == 0
        assert not any(data(pg)['direction']['ask'].get(k) for k in ('now', 'plans', 'more'))
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-svg')
        tap_circle(pg, 60, 70); pg.wait_for_selector('.dir-steps')

        # Circle 1: the three steps, then "See my results".
        assert pg.evaluate('location.hash') == '#direction'
        assert pg.inner_text('.plan-title') == 'My strengths'
        titles = pg.locator('.dir-step h3').all_inner_texts()
        assert titles == ['Questionnaire', 'Three stories', 'Your CV'], titles
        assert pg.locator('a.btn[href="#results"]').inner_text() == 'See my results'
        no_sideways(pg, 'my strengths')
        pg.screenshot(path=f'{OUT}/v29-strengths-{tag}.png', full_page=True)

        # Results before his Claude: the top strengths with what each means, and a way to add the CV.
        pg.click('a.btn[href="#results"]'); pg.wait_for_selector('.res-top')
        assert pg.locator('.circ-switch a').count() == 3, 'the switch on the results too'
        assert heads(pg) == ['YOUR TOP STRENGTHS', 'YOUR CV AND YOUR STRENGTHS', 'MORE'], heads(pg)
        assert pg.locator('.res-item h3').all_inner_texts() == TOP
        assert all(t.strip() for t in pg.locator('.res-mean').all_inner_texts()), 'what each one means'
        assert pg.locator('.res-life').count() == 0
        assert pg.locator('.dir-notice').count() == 0, 'no AI notice before anything came from his Claude'
        pg.evaluate("navigator.clipboard.writeText('')")
        pg.click('[data-action="cv-go"]'); pg.wait_for_selector('#sum-text')
        assert pg.evaluate('location.hash') == '#direction'
        assert 'PERSONAL IO START: SUMMARY' in pg.evaluate('navigator.clipboard.readText()'), 'Add my CV copies the prompt too'
        assert pg.locator('.dir-step.is-done').count() == 2, 'step 3 waits for an answer'

        # Copy the prompt (step 3): it asks for hard and soft skills.
        pg.click('[data-action="copy-summary-prompt"]')
        prompt = pg.evaluate('navigator.clipboard.readText()')
        assert '=== PERSONAL IO START: SUMMARY ===' in prompt and 'Soft skill:' in prompt and 'My CV:' in prompt, prompt[:200]

        # A broken answer saves nothing, keeps the text and says what to do.
        before = json.dumps(data(pg)['direction'])
        broken = reply('a-summary-broken-chatty')
        paste(pg, broken)
        pg.wait_for_selector('#sum-msg:not([hidden])')
        assert 'paste' in pg.inner_text('#sum-msg').lower(), pg.inner_text('#sum-msg')
        assert pg.input_value('#sum-text') == broken, 'the text stays'
        assert json.dumps(data(pg)['direction']) == before, 'nothing saved'
        pg.click('#sum-fix')
        assert 'PERSONAL IO START' in pg.evaluate('navigator.clipboard.readText()')
        redraw(pg); pg.wait_for_selector('#sum-text')
        assert pg.locator('#sum-msg:not([hidden])').count() == 1 and pg.locator('#sum-fix:not([hidden])').count() == 1, 'kept through a redraw'
        pg.fill('#sum-text', 'x')
        assert pg.locator('#sum-msg[hidden]').count() == 1, 'a new paste clears the old message'

        # An answer for a later step is kept for then; the box stays open.
        paste(pg, reply('a-direction-good'))
        pg.wait_for_selector('.toast:has-text("kept for then")')
        assert data(pg)['direction']['analysis']['ultimate']['text'].startswith('Lead a public health data team')
        assert not data(pg)['direction'].get('summary')
        assert pg.input_value('#sum-text') == ''

        # The good answer opens the results.
        paste(pg, reply('a-summary-good'))
        pg.wait_for_selector('.res-life')
        assert pg.evaluate('location.hash') == '#results'
        # 1. Top strengths, what each means, and how it shows in her life (folded).
        assert pg.locator('.res-item h3').all_inner_texts() == TOP
        assert pg.locator('.res-life').count() == 5 and pg.locator('.res-life[open]').count() == 0
        # 2. Her CV and her strengths.
        v = pg.inner_text('#view')
        assert 'WHAT YOUR CV SHOWS' in v.upper() and 'Built the waiting list tracker' in v, v[:800]
        alert = pg.inner_text('.res-alert')
        assert alert == 'Your CV does not show Kindness. You may not be selling yourself well here.', alert
        subs = [t.strip() for t in pg.locator('.res-sub').all_inner_texts()]
        assert subs == ['What your CV shows', 'What your CV does not show', 'Hard skills', 'Soft skills'], subs
        assert 'SQL' in v and 'Training people' in v
        # 3. More, folded; the date and the notice at the end.
        assert pg.locator('.res-folds > .res-fold').count() == 3 and pg.locator('.res-folds > .res-fold[open]').count() == 0
        assert pg.inner_text('.dir-notice').strip() == NOTICE
        assert 'From your Claude, Dec 8, 2026.' in pg.inner_text('.dir-when')
        assert '—' not in v, 'no em dash on screen'
        d = data(pg)['direction']
        assert d['summary']['estimate'] is True and d['summary']['cvAt'] and d['summary']['soft'], d['summary'].keys()
        no_sideways(pg, 'results')
        pg.evaluate("document.querySelectorAll('.toast').forEach((t) => t.remove())")
        pg.evaluate('window.scrollTo(0, 0)'); pg.wait_for_timeout(150)
        pg.screenshot(path=f'{OUT}/v29-screen-{tag}.png')
        pg.screenshot(path=f'{OUT}/v29-results-{tag}.png', full_page=True)

        # Open folds stay open through a redraw (the minute clock, a sync).
        pg.locator('.res-life > summary').first.click()
        pg.click('[data-fold="claude"] > summary')
        pg.click('[data-fold="from"] > summary'); pg.wait_for_selector('.dir-ev')
        pg.click('[data-fold="all"] > summary'); pg.wait_for_timeout(100)
        assert 'Based on your experiences' in pg.inner_text('[data-fold="claude"]')
        redraw(pg); pg.wait_for_selector('.res-top')
        kept = [pg.locator(f'{k}[open]').count() for k in ('.res-life', '[data-fold="claude"]', '[data-fold="from"]', '[data-fold="all"]')]
        assert kept == [1, 1, 1, 1], f'folds kept {kept}'
        pg.screenshot(path=f'{OUT}/v29-open-{tag}.png', full_page=True)
        # "+ Add one of mine" offers only strengths not already shown.
        pg.click('[data-action="mine-open"]')
        opts = pg.locator('#mine-code option').all_inner_texts()
        assert opts and not set(opts) & set(TOP), opts
        pg.click('[data-action="mine-cancel"]')
        # A reload keeps it all.
        pg.reload(); pg.wait_for_selector('.res-life')
        assert pg.locator('.res-item h3').all_inner_texts() == TOP
        pg.goto(BASE + '#direction'); pg.wait_for_selector('.dir-steps')
        assert pg.locator('.dir-step.is-done').count() == 3, 'his Claude read the CV: step 3 is done'
        pg.goto(BASE + '#results'); pg.wait_for_selector('.res-life')

        # Taken again after the answer: what came from the questionnaire's side waits; the CV part stays.
        pg.evaluate('''() => { const s = JSON.parse(localStorage.getItem('personal-io:v1'));
          s.direction.doneAt = new Date(Date.parse(s.direction.summary.at) + 60000).toISOString();
          localStorage.setItem('personal-io:v1', JSON.stringify(s)); }''')
        pg.reload(); pg.wait_for_selector('.res-top')
        assert pg.locator('.res-life').count() == 0 and pg.locator('[data-fold="claude"]').count() == 0, 'old words not shown'
        assert 'took the questionnaire again' in pg.inner_text('#view')
        assert pg.locator('.res-alert').count() == 1, 'the CV part stays'
        pg.goto(BASE + '#direction'); pg.wait_for_selector('.dir-steps')
        assert 'took the questionnaire again' in pg.inner_text('.dir-steps')
        assert pg.locator('.dir-step.is-done').count() == 2

        # An answer made without a CV: the results come, and step 3 says no CV came through.
        pg.evaluate('''() => { const s = JSON.parse(localStorage.getItem('personal-io:v1'));
          delete s.direction.summary; s.direction.doneAt = new Date(Date.now() - 3600000).toISOString(); s.direction.cv = { at: s.direction.doneAt, items: [] };
          localStorage.setItem('personal-io:v1', JSON.stringify(s)); }''')
        pg.reload(); pg.wait_for_selector('.dir-steps')
        pg.click('[data-action="copy-summary-prompt"]'); pg.wait_for_selector('#sum-text')
        paste(pg, NO_CV)
        pg.wait_for_selector('.toast:has-text("No CV came through")')
        assert pg.evaluate('location.hash') == '#results'
        assert 'No CV here yet' in pg.inner_text('#view') and pg.locator('.res-alert').count() == 0
        pg.goto(BASE + '#direction'); pg.wait_for_selector('.dir-steps')
        assert pg.locator('.dir-step.is-done').count() == 2 and 'No CV came through' in pg.inner_text('.dir-steps'), pg.inner_text('.dir-steps')
        c.close()
    b.close()
print('errors', errors)
assert not errors, errors
