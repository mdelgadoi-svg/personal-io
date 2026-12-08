# v2.8: the harness. Nothing new on screen, so this checks that the app keeps the new Direction fields
# (summary, analysis, world, now, the future stories) through a real save and a reload, and that the
# v2.7 screens still work with them in the data. The person is made up (tests/fixtures/personas).
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
errors = []

BUILD = """async () => {
  const R = await import('/js/rules.js');
  const get = async (f) => (await fetch('/tests/fixtures/personas/' + f)).text();
  const p = JSON.parse(await get('a-coherent.json'));
  const at = '2026-12-08T10:00:00.000Z';
  const read = async (f) => R.readReply(await get('replies/' + f), { direction: p.direction, at });
  let d = R.withSummary(p.direction, (await read('a-summary-good.txt')).data);
  d = { ...d, analysis: (await read('a-direction-good.txt')).data, world: (await read('a-world-good.txt')).data };
  const st = { settings: {}, goals: p.goals, tasks: [], events: [], days: {}, log: [], journal: [], returns: [],
    lastOpenDate: '2026-12-08', moments: [{ id: 'mm', kind: 'morning', at: '2026-12-08T08:00:00', chose: null }], direction: d };
  localStorage.setItem('personal-io:v1', JSON.stringify(st));
  return R.strengthSummary(d).list.map((x) => x.name);
}"""

with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1366, 900)]:
        tag = 'phone' if w < 500 else 'computer'
        c = b.new_context(viewport={'width': w, 'height': h})
        pg = c.new_page()
        pg.clock.set_fixed_time(datetime.datetime(2026, 12, 8, 10, 0))
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.goto(BASE + '#goals')
        names = pg.evaluate(BUILD)
        assert names[0] == 'Curiosity' and names[-1] == 'Kindness', names
        pg.reload(); pg.wait_for_selector('.circ-row.is-on')
        assert 'Top strengths' in pg.inner_text('.circ-row.is-on'), pg.inner_text('.circ-row.is-on')
        # A real save from a v2.7 screen: change one answer on the questionnaire.
        pg.goto(BASE + '#direction'); pg.wait_for_selector('.dir-steps')
        pg.click('[data-action="sq-change"]'); pg.wait_for_selector('.sq-item')
        pg.wait_for_timeout(800)
        pg.locator('.sq-item').first.locator('.sq-dot').nth(2).click()
        pg.reload(); pg.wait_for_selector('.sq-item')
        d = json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))['direction']
        for k in ['summary', 'analysis', 'world', 'now', 'cv']:
            assert d.get(k), f'{k} kept through a save and a reload'
        assert d['summary']['paragraph'].startswith('Based on your experiences'), d['summary']['paragraph']
        assert d['analysis']['ultimate']['text'].startswith('Lead a public health data team')
        assert sorted(s['kind'] for s in d['stories']) == sorted(['best', 'flow', 'help', 'y10', 'y3', 'm6'])
        assert d['now']['extra'][0]['id'] == 'ax1'
        # The strength stories screen still shows only its three stories.
        pg.goto(BASE + '#stories'); pg.wait_for_selector('.st-q')
        assert 'of 3' in pg.inner_text('.sq-count').lower(), pg.inner_text('.sq-count')
        pg.goto(BASE + '#results'); pg.wait_for_selector('.res-top')
        pg.screenshot(path=f'{OUT}/v28-direction-{tag}.png', full_page=True)
        c.close()
    b.close()
print('errors', errors)
