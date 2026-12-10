# v2.7: Direction, step 1: strengths. The questionnaire, the three stories, the CV lines, his own picks.
import json, datetime, os
from playwright.sync_api import sync_playwright
BASE = 'http://localhost:8765/'
OUT = 'tests/e2e/out'
os.makedirs(OUT, exist_ok=True)
D = '2026-12-05'
st = {"settings": {}, "goals": [
        {"id": "job", "title": "A job in the Bay Area", "why": "Close to the fund I want to build"},
        {"id": "life", "title": "Keep life running", "why": ""}],
      "tasks": [{"id": "a", "status": "open", "title": "Send 2 outreach messages", "goalId": "job", "important": True, "minutes": 30}],
      "events": [], "days": {}, "log": [], "journal": [], "returns": [], "lastOpenDate": D,
      "moments": [{"id": "mm", "kind": "morning", "at": "2026-12-05T08:00:00", "chose": None}]}
errors = []
data = lambda pg: json.loads(pg.evaluate("localStorage.getItem('personal-io:v1')"))
def page(b, w, h, seed=st):
    c = b.new_context(viewport={'width': w, 'height': h}, device_scale_factor=2 if w < 500 else 1)
    c.add_init_script("if(!sessionStorage.getItem('seeded')){localStorage.setItem('personal-io:v1', %s);sessionStorage.setItem('seeded','1')}" % json.dumps(json.dumps(seed)))
    c.grant_permissions(['clipboard-read', 'clipboard-write'], origin=BASE.rstrip('/'))
    pg = c.new_page(); pg.clock.set_fixed_time(datetime.datetime(2026, 12, 5, 10, 0)); pg.on('pageerror', lambda e: errors.append(str(e)))
    return pg
def no_sideways(pg, where):
    sw = pg.evaluate('document.documentElement.scrollWidth'); cw = pg.evaluate('document.documentElement.clientWidth')
    assert sw <= cw, f'{where}: scrolls sideways ({sw} > {cw})'
with sync_playwright() as p:
    b = p.chromium.launch()
    for w, h in [(390, 844), (1280, 900)]:
        tag = 'phone' if w < 500 else 'computer'
        pg = page(b, w, h)
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-row.is-on')
        assert 'Start' in pg.inner_text('.circ-row.is-on'), pg.inner_text('.circ-row.is-on')
        pg.screenshot(path=f'{OUT}/v27-life-{tag}.png')
        pg.click('.circ-row.is-on'); pg.wait_for_selector('.dir-steps')
        assert pg.evaluate('location.hash') == '#direction'
        nav = '.tabs a' if w > 800 else '.bottom-nav a'
        assert 'LIFE' in pg.locator(f'{nav}[aria-current="page"]').inner_text().upper(), 'Direction lights up Life Planning'
        no_sideways(pg, 'direction')
        pg.screenshot(path=f'{OUT}/v27-direction-empty-{tag}.png', full_page=True)
        pg.click('[data-action="sq-start"]'); pg.wait_for_selector('.sq-item')
        assert pg.locator('.sq-item').count() == 8
        assert pg.inner_text('.sq-text >> nth=0').startswith('I am not considered'), pg.inner_text('.sq-text >> nth=0')
        assert 'Page 1 of 12' in pg.text_content('.sq-count')
        no_sideways(pg, 'questionnaire')
        # answer a few, then the same tap clears one, then a reload keeps them
        pg.click('[data-pos="1"][data-v="2"]'); pg.click('[data-pos="2"][data-v="4"]'); pg.click('[data-pos="3"][data-v="5"]'); pg.click('[data-pos="3"][data-v="5"]')
        a = data(pg)['direction']['answers']; assert a == {'1': 2, '2': 4}, a
        assert pg.locator('[data-pos="2"][data-v="4"]').get_attribute('aria-pressed') == 'true'
        pg.screenshot(path=f'{OUT}/v27-questionnaire-{tag}.png')
        # the page uses the full column (no clash with the chess square class) and shows its bar
        bar = pg.evaluate("document.querySelector('.sq-bar').getBoundingClientRect().width")
        col = pg.evaluate("document.querySelector('.sq-items').getBoundingClientRect().width")
        assert bar > 300 and abs(bar - col) < 2, (bar, col)
        # v2.11: every statement of the page needs an answer before Next; the page says which, and stays
        pg.click('[data-action="sq-next"]')
        assert 'Page 1 of 12' in pg.text_content('.sq-count') and '6 are not answered yet' in pg.inner_text('#sq-msg'), pg.inner_text('#sq-msg')
        assert pg.locator('.sq-item.sq-missing').count() == 6
        rest = [i.split('-')[1] for i in pg.locator('.sq-item').evaluate_all("els => els.map(e => e.id)") if i not in ('sqi-1', 'sqi-2')]
        for pos in rest: pg.click(f'[data-pos="{pos}"][data-v="3"]')
        assert pg.locator('.sq-item.sq-missing').count() == 0, 'answering clears the mark'
        page1 = {'1': 2, '2': 4, **{pos: 3 for pos in rest}}
        # a double tap on Next moves one page only, and never answers on the next page
        pg.click('[data-action="sq-next"]'); pg.mouse.click(*pg.evaluate("(() => { const r = document.querySelector('[data-action=\"sq-next\"]')?.getBoundingClientRect() || {x:0,y:0,width:0,height:0}; return [r.x + r.width/2, r.y + r.height/2]; })()"))
        pg.wait_for_function("document.querySelector('.sq-count').textContent.includes('Page 2')")
        pg.wait_for_timeout(300)
        assert 'Page 2 of 12' in pg.text_content('.sq-count'), 'a double tap skips no page'
        assert data(pg)['direction']['answers'] == page1
        pg.reload(); pg.wait_for_selector('.sq-item')
        assert 'Page 2 of 12' in pg.text_content('.sq-count'), 'resumes on the same page'
        # Pause goes back, and Life Planning says where he is
        pg.click('.sq-top a'); pg.wait_for_selector('.dir-steps')
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-row.is-on')
        assert 'Page 2 of 12' in pg.inner_text('.circ-row.is-on'), pg.inner_text('.circ-row.is-on')
        # fill the rest straight into the data: strong highs on 5 strengths, skips allowed
        pg.evaluate("""() => {
          const s = JSON.parse(localStorage.getItem('personal-io:v1'));
          const hi = ['CUR','LER','ORI','PER','HUM'], lo = ['SPI','PRU','MOD','REG','TEA'];
          import('./js/rules.js').then(R => {
            const ans = {};
            R.STRENGTH_ITEMS.forEach(i => { const v = hi.includes(i.c) ? 5 : lo.includes(i.c) ? 1 : 3; ans[i.p] = i.k === '+' ? v : 6 - v; });
            s.direction.answers = ans; s.direction.page = 11; s.direction.pageSecs = {0: 60, 1: 70};
            localStorage.setItem('personal-io:v1', JSON.stringify(s)); location.hash = 'strengths'; location.reload();
          });
        }""")
        pg.wait_for_timeout(800); pg.wait_for_selector('.sq-item')
        assert 'Page 12 of 12' in pg.text_content('.sq-count')
        assert pg.inner_text('[data-action="sq-next"]') == 'See my strengths'
        pg.click('[data-action="sq-next"]'); pg.wait_for_selector('.st-q')
        assert pg.evaluate('location.hash') == '#stories', 'the stories come after the questions'
        assert data(pg)['direction']['doneAt']
        no_sideways(pg, 'stories')
        assert pg.locator('.st-tags').count() == 0, 'tags come after saving'
        pg.fill('#st-text', 'Building the climate fund model in one weekend for the partners.')
        pg.click('[data-action="story-save"]'); pg.wait_for_selector('.st-tag-row')
        tags = pg.locator('[data-action="story-tag"]').all_inner_texts()
        assert 'Curiosity' in tags and 'Humor' in tags, tags
        pg.click('[data-action="story-tag"][data-code="CUR"]')
        assert data(pg)['direction']['stories'][0]['tags'] == ['CUR']
        pg.screenshot(path=f'{OUT}/v27-story-{tag}.png', full_page=True)
        # typed but not saved: kept through a move away and back
        pg.click('[data-action="story-next"]'); pg.wait_for_selector('text=lost track of time')
        pg.fill('#st-text', 'Chess for hours')
        pg.click('[data-action="story-prev"]'); pg.click('[data-action="story-next"]')
        assert pg.input_value('#st-text') == 'Chess for hours', 'a draft is kept'
        pg.reload(); pg.wait_for_selector('#st-text')
        assert pg.input_value('#st-text') == 'Chess for hours', 'a draft survives a reload'
        pg.click('[data-action="story-next"]')  # skip the second
        pg.click('[data-action="story-next"]')  # skip the third: the results
        pg.wait_for_selector('.res-top')
        assert pg.evaluate('location.hash') == '#results', 'the last story opens the results'
        pg.click('[data-fold="from"] > summary'); pg.wait_for_selector('.dir-list')
        v = pg.inner_text('#view')
        assert 'HOW YOU SEE YOURSELF' in v.upper() and 'Curiosity' in v and 'climate fund model' in v, v[:600]
        assert 'WEAKNESSES I SEE' not in v.upper(), 'only strengths: no weaknesses section'
        less = pg.inner_text('.dir-less')
        assert less.startswith('Less used for now:') and 'Spirituality' in less and 'Not weaknesses' in less, less
        # v2.11: numbered by score, the highest first; a shared number is a tie
        places = [int(x) for x in pg.locator('.res-top .res-place').all_inner_texts()]
        assert places[0] == 1 and places == sorted(places), places
        # v2.9: the CV lines come back through step 3, "Your CV"
        pg.click('[data-action="cv-go"]'); pg.wait_for_selector('#dir-docs')
        assert pg.evaluate('location.hash') == '#direction'
        pg.click('[data-action="copy-summary-prompt"] >> nth=0')
        prompt = pg.evaluate('navigator.clipboard.readText()')
        assert 'Strength: <name> |' in prompt and 'Curiosity' in prompt
        pg.wait_for_selector('#sum-text')
        pg.fill('#sum-text', '=== PERSONAL IO START: SUMMARY ===\nCV: read\n- Strength: Leadership | Led a team of 6 at the fund\nStrength: Wizardry | no\nParagraph: You keep asking why.\nAbout: Curiosity | what: Wanting to know | life: The model | good: New ideas | watch: Rabbit holes | from: quiz\n=== PERSONAL IO END ===')
        pg.click('[data-action="sum-read"]'); pg.wait_for_selector('.res-list')
        assert pg.evaluate('location.hash') == '#results', 'a good answer opens the results'
        assert len(data(pg)['direction']['cv']['items']) == 1
        # his own: two at most, each with a why
        if pg.locator('[data-fold="from"][open]').count() == 0: pg.click('[data-fold="from"] > summary')
        for code in ['KIN', 'GRA']:
            pg.click('[data-action="mine-open"][data-side="strength"]'); pg.select_option('#mine-code', code)
            pg.click('[data-action="mine-save"]')
            assert pg.locator('#mine-why[aria-invalid="true"]').count() == 1, 'a reason is asked for'
            pg.fill('#mine-why', 'Friends say so'); pg.click('[data-action="mine-save"]')
            pg.wait_for_selector('.dir-ev:has-text("Friends say so")')
        assert pg.locator('[data-action="mine-open"][data-side="strength"]').count() == 0, 'no third one'
        assert pg.locator('[data-side="weakness"]').count() == 0, 'no adding weaknesses'
        no_sideways(pg, 'results')
        pg.screenshot(path=f'{OUT}/v27-results-{tag}.png', full_page=True)
        pg.goto(BASE + '#goals'); pg.wait_for_selector('.circ-row.is-on')
        assert 'Top strengths: Curiosity' in pg.inner_text('.circ-row.is-on'), pg.inner_text('.circ-row.is-on')
        # take it again: answers start fresh, stories stay
        pg.goto(BASE + '#results'); pg.wait_for_selector('[data-action="sq-again"]')
        pg.click('[data-action="sq-again"]'); pg.click('[data-action="sq-again-yes"]'); pg.wait_for_selector('.sq-item')
        d = data(pg)['direction']
        assert d['round'] == 2 and d['answers'] == {} and len(d['earlier']) == 1 and len(d['stories']) >= 1, d
    b.close()
print('errors', errors)
assert not errors, errors
print('ok v2.7')
