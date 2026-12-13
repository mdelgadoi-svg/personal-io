# v2.12: "Your plan" (#myplan). Ana (made up) has the three circles done; the plan is asked for, her AI
# answers, the page shows paths, what to do now, who to reach, CV lines and this week; the plan goes into
# her tasks, can be shared, and an old market read nudges her. Also "Go deeper with my AI" on a story.
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []

SEED = """async (marketAt) => {
  const R = await import('/js/rules.js');
  const get = async (f) => (await fetch('/tests/fixtures/personas/replies/' + f + '.txt')).text();
  const p = JSON.parse(await (await fetch('/tests/fixtures/personas/a-coherent.json')).text());
  let d = p.direction;
  const future = d.stories.filter((s) => ['y10', 'y3', 'm6'].includes(s.kind));
  const at = '2026-10-10T10:00:00.000Z';
  d.doneAt = '2026-10-05T09:20:00.000Z';
  d = R.withSummary(d, R.readReply(await get('a-summary-good'), { direction: d, at }).data);
  d.analysis = R.readReply(await get('a-direction-good'), { direction: d, at }).data;
  d.world = { ...R.readReply(await get('a-world-good'), { direction: d, at }).data, at: marketAt };
  const st = { settings: {}, goals: p.goals, tasks: [], events: [], days: {}, log: [], journal: [], returns: [],
    lastOpenDate: '2026-12-13', moments: [{ id: 'mm', kind: 'morning', at: '2026-12-13T08:00:00', chose: null }], direction: d };
  localStorage.setItem('personal-io:v1', JSON.stringify(st));
  localStorage.setItem('personal-io:cv-files', JSON.stringify({ cv: { name: 'ana.txt', words: 60, pages: 1, text: p.cv } }));
  return true;
}"""
reply = lambda f: open(f'tests/fixtures/personas/replies/{f}.txt', encoding='utf8').read()
data = lambda pg: json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))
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
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 13, 10, 0))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.add_init_script('delete Navigator.prototype.share;')
        pg.goto(BASE)
        # The market read is 54 days old: a nudge on the assessment and the plan.
        pg.evaluate(SEED, '2026-10-20T10:00:00.000Z')
        pg.goto(BASE + '#goals'); pg.reload(); pg.wait_for_selector('.circ-svg')

        # Life Planning: "Your plan" after the circles, open to start (from the strengths on).
        assert pg.text_content('.circ-plan-head') == 'After the circles'
        row = pg.locator('.circ-row[href="#myplan"]')
        assert 'Your plan' in row.inner_text() and 'Next. About 10 minutes.' in row.inner_text(), row.inner_text()
        no_sideways(pg, 'life planning')
        pg.screenshot(path=f'{OUT}/v212-home-{tag}.png', full_page=True)

        # The assessment says the market read is old, and links to the plan.
        pg.goto(BASE + '#assessment'); pg.wait_for_selector('.as')
        assert 'Your market read is 7 weeks ago.' in pg.inner_text('.res-alert'), pg.inner_text('.res-alert')
        assert pg.locator('a[href="#myplan"]').count() == 1

        # The plan page: not made yet. Notes say what the AI will do; the prompt carries what she found.
        pg.goto(BASE + '#myplan'); pg.wait_for_selector('#plan-step1')
        assert pg.inner_text('.plan-title') == 'Your plan'
        assert 'Your CV goes in the prompt.' in pg.inner_text('#plan-step1')
        pg.click('[data-action="copy-plan-prompt"]')
        prompt = clip(pg)
        assert 'PERSONAL IO START: PLAN' in prompt and 'Lead a public health data team' in prompt
        assert 'Clinical data analyst, public hospital' in prompt, 'her CV file goes in the prompt'
        assert 'Sector: Public health data and analytics' in prompt
        assert '—' not in prompt
        no_sideways(pg, 'plan, not made')
        pg.screenshot(path=f'{OUT}/v212-plan-ask-{tag}.png', full_page=True)

        # A broken answer saves nothing and says why; a good one opens the plan.
        paste(pg, reply('a-plan-broken-nopath'))
        assert 'did not come through' in pg.inner_text('#sum-msg') and 'Path' in pg.inner_text('#sum-msg')
        assert 'plan' not in data(pg)['direction']
        paste(pg, reply('a-plan-broken-cut'))
        assert 'end of this answer is missing' in pg.inner_text('#sum-msg')
        paste(pg, reply('a-plan-good'))
        pg.wait_for_selector('.pp')
        d = data(pg)['direction']
        assert d['plan']['estimate'] is True and len(d['plan']['paths']) == 2

        txt = pg.text_content('#view')
        assert 'The bottom line' in txt and 'Ship the dashboard first' in txt
        assert 'Strong fit' in txt and 'Hard to get in' in txt and 'Door open' in txt
        assert 'Missing' in txt and 'The certificate and a number of wards' in txt
        for t in ['Do now', 'Can wait', 'Drop']: assert t in txt, t
        assert 'In 3 to 6 months' in txt
        assert 'Who to reach' in txt and 'The app never sends anything' in txt
        assert pg.locator('.pp-noground').count() == 1, 'no shared ground: no message to write'
        assert pg.locator('.pp-msg').count() == 3 + 1, 'one message and three CV lines'
        assert 'Your market read is' in pg.inner_text('#market-nudge'), 'the 54 day old read nudges here too'
        no_dash(pg, 'plan'); no_sideways(pg, 'plan made')
        pg.screenshot(path=f'{OUT}/v212-plan-{tag}.png', full_page=True)

        # Copy one message and one CV line.
        pg.locator('[data-action="plan-copy"][data-what="reach"]').first.click()
        assert clip(pg).startswith('Hi, I am a clinical data analyst')
        pg.locator('[data-action="plan-copy"][data-what="cv"]').nth(1).click()
        assert clip(pg) == 'Trained 20 nurses on the records system'

        # The plan goes into her tasks: one goal from her 3 to 6 month horizon, her goal's why from the ultimate goal.
        pg.click('[data-action="plan-tasks"]')
        pg.wait_for_function("document.querySelector('.toast') && document.querySelector('.toast').textContent.includes('added under')")
        st = data(pg)
        new = [g for g in st['goals'] if g['id'] not in ('g1', 'life')]
        assert len(new) == 1 and new[0]['title'].startswith('I finish the course'), new
        assert 'patients get seen sooner' in new[0]['why']
        mine = [t for t in st['tasks'] if t['goalId'] == new[0]['id']]
        titles = [t['title'] for t in mine]
        assert 'Count the wards that use the tracker' in titles and 'Update the first line of your CV' in titles and 'Test the dashboard with the night nurses' in titles, titles
        assert all(t['important'] and t['goalBy'] == 'me' for t in mine)
        n = len(mine)
        pg.click('[data-action="plan-tasks"]')
        assert len(data(pg)['tasks']) == n, 'a second tap adds nothing'

        # Share: with no phone share sheet, the text is copied; no message to a person in it.
        pg.click('[data-action="share-plan"]')
        shared = clip(pg)
        assert shared.startswith('My Personal IO plan') and 'Hi, I am a clinical data analyst' not in shared and 'An estimate from an AI' in shared

        # A new market read makes the plan out of date, and says so.
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 13, 11, 0))
        pg.click('[data-action="copy-world-prompt"]')
        assert 'PERSONAL IO START: WORLD' in clip(pg)
        paste(pg, reply('a-world-good'))
        pg.wait_for_function("document.querySelector('.res-alert') && document.querySelector('.res-alert').textContent.includes('changed after this plan')")
        assert pg.locator('#market-nudge').count() == 0, 'the read is new now'
        assert pg.locator('#sum-box').count() == 0

        # A story: "Go deeper with my AI" copies a prompt with what she wrote so far.
        pg.goto(BASE + '#stories'); pg.wait_for_selector('#st-text')
        pg.fill('#st-text', 'I stayed late to help a nurse with her first report.')
        pg.click('[data-action="copy-story-probe"]')
        probe = clip(pg)
        assert 'I stayed late to help a nurse' in probe and 'one short question at a time' in probe and 'At most 5 questions' in probe
        no_sideways(pg, 'story')
        pg.screenshot(path=f'{OUT}/v212-story-{tag}.png', full_page=True)
        c.close()
    b.close()

print('PAGE ERRORS', errors) if errors else print('ok')
