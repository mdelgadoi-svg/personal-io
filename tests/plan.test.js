// v2.12: "Make my plan". The reader, the prompt, the view, the tasks and the story prompt.
// Only made-up people here (the repo is public).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as R from '../js/rules.js';

const AT = '2026-12-13T10:00:00.000Z';
const block = (lines, name = 'PLAN') => `=== PERSONAL IO START: ${name} ===\n${lines.join('\n')}\n=== PERSONAL IO END ===`;
const MIN = ['Bottom line: Aim for the climate fund role and use your alumni to get in.',
  'Path: Climate fund analyst | fit: strong | pay: high | door: hard | cost: Less family time',
  'Do now: Rewrite the top 3 CV bullets | goal: 3 to 6 months | why: Every application starts there'];

const DIR = {
  analysis: { at: '2026-12-10T10:00:00.000Z', ultimate: { text: 'Finance climate adaptation in Latin America', from: ['chat'] },
    horizons: { m6: { text: 'Get a summer role at a climate fund. Then more.' }, y3: { text: 'Be an associate at a climate fund' } }, open: [{ text: 'Whether to stay in Peru', from: ['chat'] }] },
  now: { live: 'Berkeley', doing: 'MBA student', extra: [] },
  stories: [{ id: 's1', kind: 'best', text: 'I closed 12 deals worth 2 million at Acme', tags: [] }],
  world: { at: '2026-11-01T10:00:00.000Z', verdict: 'They make sense together.', sector: 'Climate finance', place: 'San Francisco', facts: [{ text: 'Hiring is slow', source: '', date: '' }], easy: [], hard: [{ text: 'Few entry roles', source: '', date: '' }] },
};
const read = (lines, extra = {}) => R.readReply(block(lines), { direction: DIR, at: AT, ...extra });

test('a good plan answer is read in every part', () => {
  const r = read([...MIN,
    'Reality: Entry roles are few.',
    'Path: Corporate sustainability | fit: medium | pay: medium | door: open | cost: Less upside | why: Easier door',
    'Gap: Climate fund analyst | requires: A financial model | have: Closed 12 deals (CV) | missing: A model to show | close: Build one model',
    'Can wait: Learn Python | goal: 2 to 3 years | why: Later',
    'Drop: Applying to 40 generic roles | goal: 3 to 6 months | why: Low reply rate',
    'Reach: An alumnus at a climate fund | ground: Same MBA program | from: cv, now | ask: A short call | message: Hi Ana, I am at Haas and want to move into climate finance. Could we talk for 15 minutes?',
    'CV line: Experience, Acme | new: Closed 12 deals by finding buyers in new regions | why: Results, not duties',
    'Week: Rewrite bullets | goal: 3 to 6 months | steps: Pick 3 bullets (5 min); Rewrite them (15 min)',
    'As of: November 2026']);
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'plan');
  const p = r.data;
  assert.equal(p.v, R.PLAN_V);
  assert.equal(p.estimate, true);
  assert.deepEqual(p.inputs, R.PROMPT_INPUTS.plan);
  assert.equal(p.paths.length, 2);
  assert.deepEqual([p.paths[0].fit, p.paths[0].pay, p.paths[0].door], ['strong', 'high', 'hard']);
  assert.equal(p.gaps[0].missing, 'A model to show');
  assert.equal(p.doNow[0].goal, 'm6');
  assert.equal(p.canWait[0].goal, 'y3');
  assert.equal(p.drop.length, 1);
  assert.equal(p.reach[0].noGround, false);
  assert.deepEqual(p.reach[0].from, ['cv', 'now']);
  assert.equal(p.cvLines[0].where, 'Experience, Acme');
  assert.deepEqual(p.week[0].steps.map((s) => s.min), [5, 15]);
  assert.equal(p.asOf, 'November 2026');
  assert.equal(p.noGoal, false);
});

test('the answer is read without its marks, with chat around it, bullets and bold', () => {
  const text = `Here you go:\n\n- **Bottom line:** Aim for the fund role.\n- **Path:** Climate analyst | fit: Strong | pay: High | door: Open\n- **Do now:** Rewrite the CV | goal: 3 to 6 months | why: It starts everything\n\nGood luck!`;
  const r = R.readReply(text, { direction: DIR, at: AT });
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'plan');
  assert.equal(r.data.paths[0].door, 'open');
});

test('three parts are needed: Bottom line, a Path and a Do now', () => {
  const r = read(MIN.slice(1));
  assert.equal(r.ok, false);
  assert.deepEqual(r.missing, ['Bottom line']);
  assert.match(r.fix, /PERSONAL IO START: PLAN/);
  assert.deepEqual(read([MIN[0], MIN[2]]).missing, ['Path']);
  assert.deepEqual(read(MIN.slice(0, 2)).missing, ['Do now']);
});

test('a plan answer pasted into the wrong box is read and goes where it belongs', () => {
  const r = R.readReply(block(MIN), { expect: 'world', direction: DIR, at: AT });
  assert.equal(r.ok, true);
  assert.equal(r.elsewhere, true);
  assert.match(r.note, /Make my plan/);
});

test('the prompt pasted back is turned down, not read as an answer', () => {
  const prompt = R.planPrompt(DIR, [{ id: 'g1', title: 'Get an internship' }]);
  const r = R.readReply(prompt, { direction: DIR, at: AT });
  assert.equal(r.ok, false);
  assert.match(r.message, /prompt itself/);
});

test('paths: the words are read in English and Spanish, anything else stays empty, never a number', () => {
  const lvl = (line) => read([MIN[0], MIN[2], line]).data.paths[0];
  const p = lvl('Path: Fondos | fit: Fuerte | pay: Alto | door: Cerrada');
  assert.deepEqual([p.fit, p.pay, p.door], ['strong', 'high', 'closed']);
  const q = lvl('Path: Fondos | fit: moderate | pay: $120k to $150k | door: competitive');
  assert.deepEqual([q.fit, q.pay, q.door], ['medium', null, 'hard']);
  const t = lvl('Path: Fondos | fit: weak | pay: low | door: hiring');
  assert.deepEqual([t.fit, t.pay, t.door], ['weak', 'low', 'open']);
  const u = lvl('Path: Fondos | fit: it depends | pay: unknown | door: ?');
  assert.deepEqual([u.fit, u.pay, u.door], [null, null, null]);
});

test('at most 3 paths, no repeated path, the caps hold for every list', () => {
  const lines = [MIN[0], MIN[2]];
  for (let i = 1; i <= 5; i += 1) lines.push(`Path: Path number ${i} | fit: strong`);
  lines.push('Path: path number 1 | fit: weak');
  for (let i = 1; i <= 5; i += 1) lines.push(`Do now: Thing ${i} | goal: 3 to 6 months`, `Can wait: Wait ${i}`, `Drop: Drop ${i}`, `Reality: Truth ${i}`, `CV line: Line ${i} | new: A new line ${i}`, `Week: Act ${i}`);
  for (let i = 1; i <= 5; i += 1) lines.push(`Reach: Person ${i} | ground: none`);
  const p = read(lines).data;
  assert.equal(p.paths.length, 3);
  assert.deepEqual(p.paths.map((x) => x.name), ['Path number 1', 'Path number 2', 'Path number 3']);
  assert.equal(p.doNow.length, 3);
  assert.equal(p.canWait.length, 3);
  assert.equal(p.drop.length, 3);
  assert.equal(p.reality.length, 3);
  assert.equal(p.cvLines.length, 5);
  assert.equal(p.week.length, 3);
  assert.equal(p.reach.length, 3);
});

test('"Drop: nothing" is no item, and a Gap with no path or no content is left out and counted', () => {
  const r = read([...MIN, 'Path: A second path', 'Drop: nothing', 'Can wait: None', 'Gap: Climate fund analyst', 'Gap: | requires: X']);
  assert.equal(r.ok, true);
  assert.equal(r.data.drop.length, 0);
  assert.equal(r.data.canWait.length, 0);
  assert.equal(r.data.gaps.length, 0);
  assert.equal(r.dropped, 2);
  assert.match(r.note, /could not read or check/);
});

test('a Gap with its path in brackets, or the only path, is kept', () => {
  assert.equal(read([...MIN, 'Gap (Climate fund analyst): requires: A model | missing: A model']).data.gaps[0].path, 'Climate fund analyst');
  assert.equal(read([...MIN, 'Gap: | requires: A model | missing: A model']).data.gaps[0].path, 'Climate fund analyst', 'one path only: the gap is its');
});

test('the goal of a Do now is a horizon, the ultimate goal, or his own words', () => {
  const g = (v) => read([MIN[0], MIN[1], `Do now: Act | goal: ${v}`]).data.doNow[0];
  assert.equal(g('5 to 10 years').goal, 'y10');
  assert.equal(g('2 to 3 years').goal, 'y3');
  assert.equal(g('In 3 to 6 months').goal, 'm6');
  assert.equal(g('my ultimate goal').goal, 'ultimate');
  const own = g('Get a summer role');
  assert.equal(own.goal, null);
  assert.equal(own.goalText, 'Get a summer role');
  assert.equal(read([MIN[0], MIN[1], 'Do now: Act']).data.doNow[0].goal, null);
});

test('people answer when they have a reason: no shared ground means no message', () => {
  const r = read([...MIN,
    'Reach: A founder of a solar startup | ground: none | ask: Advice | message: Hi, I would love to connect.',
    'Reach: A recruiter | ground: Nothing in common yet',
    'Reach: A cousin at a fund | ground: | ask: A call']);
  assert.equal(r.ok, true);
  assert.equal(r.data.reach.length, 3);
  r.data.reach.forEach((x) => { assert.equal(x.noGround, true); assert.equal(x.message, ''); assert.deepEqual(x.from, []); });
  assert.equal(r.data.reach[0].ask, 'Advice');
});

test('a shared ground needs a real source (cv, now, extra or chat); without one the line is left out', () => {
  const ok = (from) => read([...MIN, `Reach: An alumnus | ground: Same school | from: ${from} | message: Hi there.`]);
  assert.deepEqual(ok('cv').data.reach[0].from, ['cv']);
  assert.deepEqual(ok('my linkedin, my answers').data.reach[0].from, ['cv', 'chat']);
  ['', 'general knowledge', 'web', 'strengths', 'story'].forEach((f) => {
    const r = ok(f);
    assert.equal(r.data.reach.length, 0, `from "${f}" is not a source for a shared ground`);
    assert.equal(r.dropped, 1);
  });
  assert.equal(read([...MIN, 'Reach: An alumnus | ground: Same school | message: Hi there.']).data.reach.length, 0, 'no from at all');
});

test('a message to a person is cut to 60 words at most', () => {
  const long = Array.from({ length: 100 }, (_, i) => `word${i}`).join(' ');
  const m = read([...MIN, `Reach: An alumnus | ground: Same school | from: cv | message: ${long}`]).data.reach[0].message;
  assert.ok(m.split(/\s+/).length <= 61, 'cut at 60 words (a dot may follow)');
});

test('a number that is not in what he wrote is marked "check it", never dropped', () => {
  const files = { cv: { text: 'Led a team of 14 people. Closed 12 deals.' } };
  const r = read([...MIN,
    'CV line: Acme | new: Led 14 people and closed 12 deals | why: Real',
    'CV line: Skills | new: Grew revenue 40% in 2019 | why: A number',
    'Reach: An alumnus | ground: Same school | from: cv | message: Hi, I grew sales 300% and have 15 minutes for a call in 2 weeks.'], { files });
  assert.deepEqual(r.data.cvLines[0].check, [], 'numbers from his CV are fine');
  assert.deepEqual(r.data.cvLines[1].check, ['40%', '2019']);
  assert.deepEqual(r.data.reach[0].check, ['300%'], 'minutes and weeks of an ask are no claim');
  assert.equal(r.data.cvLines.length, 2);
});

test('unsureNumbers skips one-digit numbers, minutes, and numbers written with commas', () => {
  assert.deepEqual(R.unsureNumbers('3 roles, 15 minutes, 2 hours', ''), []);
  assert.deepEqual(R.unsureNumbers('Raised $1,200,000', 'We raised 1200000 in total'), []);
  assert.deepEqual(R.unsureNumbers('Raised $1,200,000', 'nothing'), ['$1200000']);
  assert.deepEqual(R.unsureNumbers('a 25% gain', '25 percent'), [], 'the digits are there');
});

test('a CV line may put the where after the line', () => {
  const r = read([...MIN, 'CV line: Closed 12 deals | where: Acme | why: Results']);
  assert.equal(r.data.cvLines[0].line, 'Closed 12 deals');
  assert.equal(r.data.cvLines[0].where, 'Acme');
  assert.equal(read([...MIN, 'CV line: Acme only']).dropped, 1, 'no new line: left out');
});

test('this week: steps need minutes of 15 or less, the others are counted', () => {
  const r = read([...MIN, 'Week: Email alumni | goal: 3 to 6 months | steps: Find two (10 min); Write all of it (2 hours); Send']);
  assert.deepEqual(r.data.week[0].steps.map((s) => s.min), [10]);
  assert.equal(r.data.stepsOut, 2);
});

test('no em dash ever reaches the screen, and markdown marks are gone', () => {
  const r = read(['Bottom line: Aim for the **fund** — not the bank.', ...MIN.slice(1), 'Reality: A truth — told kindly']);
  assert.ok(!/[—―]/.test(JSON.stringify(r.data)));
  assert.ok(!r.data.bottom.includes('**'));
});

test('a line that still holds a "<...>" of the prompt is left out and counted', () => {
  const r = read([...MIN, 'Reach: <a kind of person> | ground: <what we share> | from: cv']);
  assert.equal(r.ok, true);
  assert.equal(r.data.reach.length, 0);
  assert.ok(r.dropped >= 1);
});

test('noGoal is kept when the plan was made before an ultimate goal existed', () => {
  const r = R.readReply(block(MIN), { direction: { ...DIR, analysis: undefined }, at: AT });
  assert.equal(r.data.noGoal, true);
});

// ---------- prompt ----------

test('the plan prompt carries what the earlier steps found and never his stories', () => {
  const p = R.planPrompt(DIR, [{ id: 'life', title: 'Keep life running' }, { id: 'g1', title: 'Get a summer role' }]);
  assert.match(p, /Ultimate goal: Finance climate adaptation in Latin America/);
  assert.match(p, /In 3 to 6 months: Get a summer role at a climate fund/);
  assert.match(p, /Where I live: Berkeley/);
  assert.match(p, /  - Whether to stay in Peru/);
  assert.match(p, /  - Get a summer role\n/);
  assert.ok(!p.includes('Keep life running'));
  assert.match(p, /Sector: Climate finance, in San Francisco/);
  assert.match(p, /Made on 2026-11-01/);
  assert.ok(!p.includes('closed 12 deals'), 'his stories never go into this prompt');
  assert.match(p, /\(not told yet\)/, 'what he did not say is asked, never filled in');
  assert.match(p, /PERSONAL IO START: PLAN/);
  assert.match(p, /ground: none/);
  assert.match(p, /Before you answer, ask me up to 3 short questions/);
  assert.match(p, /what I really share with the people I might reach/);
  assert.match(p, /Write to me as "you"/);
  assert.ok(!/[—―]/.test(p));
});

test('the plan prompt with no goal says so, and with no quick look says it is general', () => {
  const p = R.planPrompt({}, []);
  assert.match(p, /Ultimate goal: \(not set yet\)/);
  assert.match(p, /have not done a quick look/);
  assert.match(p, /things to explore/);
});

test('the plan prompt carries his CV and LinkedIn only from the files, and cleans em dashes', () => {
  const p = R.planPrompt(DIR, [], { cv: { name: 'cv.pdf', text: 'Led a team — of 14.' }, linkedin: { text: 'Fellow at X' } });
  assert.match(p, /My CV \(read from my file cv\.pdf\):\nLed a team, of 14\./);
  assert.match(p, /My LinkedIn profile:\nFellow at X/);
  assert.ok(!/[—―]/.test(p));
  assert.match(R.planPrompt(DIR, []), /if nothing is here, there is no CV/);
});

test('the template of the plan prompt reads back as a prompt, not as an answer', () => {
  const p = R.planPrompt(DIR, []);
  const tpl = p.slice(p.indexOf('=== PERSONAL IO START: PLAN ==='), p.indexOf('=== PERSONAL IO END ===') + 23);
  const r = R.readReply(tpl, { direction: DIR, at: AT });
  assert.equal(r.ok, false);
  assert.match(r.message, /prompt itself/);
});

// ---------- view ----------

test('the view groups each gap under its path and keeps the rest apart', () => {
  const dir = { ...DIR, plan: read([...MIN, 'Path: Corporate sustainability | fit: medium', 'Gap: Climate fund analyst | requires: A | missing: B | close: C',
    'Gap: corporate sustainability | requires: D | missing: E', 'Gap: Something else | requires: F | missing: G']).data };
  const v = R.planView(dir, '2026-12-14T10:00:00.000Z');
  assert.equal(v.made, true);
  assert.equal(v.paths[0].gaps.length, 1);
  assert.equal(v.paths[1].gaps.length, 1, 'matched without caring for case');
  assert.equal(v.looseGaps.length, 1);
  assert.equal(v.paths[0].fitLabel, 'Strong fit');
  assert.equal(v.paths[0].doorLabel, 'Hard to get in');
  assert.equal(v.triage.map((t) => t.title).join('|'), 'Do now|Can wait|Drop');
  assert.equal(v.triage[0].items[0].goalLabel, 'In 3 to 6 months');
  assert.equal(v.stale, false);
});

test('the view says when the market read is old (30 days), and when a circle changed after the plan', () => {
  const plan = read(MIN).data;
  const v = R.planView({ ...DIR, plan }, '2026-12-13T10:00:00.000Z');
  assert.equal(v.market.old, true, 'the read of Nov 1 is 42 days old');
  assert.equal(v.market.label, '6 weeks ago');
  assert.equal(R.planView({ ...DIR, plan }, '2026-11-20T10:00:00.000Z').market.old, false);
  assert.equal(v.stale, false);
  const later = { ...DIR, plan, analysis: { ...DIR.analysis, at: '2026-12-14T10:00:00.000Z' } };
  assert.equal(R.planView(later).stale, true, 'the direction changed after the plan');
  const redo = { ...DIR, plan, world: { ...DIR.world, at: '2026-12-14T10:00:00.000Z' } };
  assert.equal(R.planView(redo).stale, true, 'a new market read makes the plan out of date');
});

test('an empty direction gives a view that can be shown, with nothing in it', () => {
  const v = R.planView({});
  assert.equal(v.made, false);
  assert.equal(v.canMake, false);
  assert.equal(v.paths.length, 0);
  assert.equal(v.triage.every((t) => t.items.length === 0), true);
  assert.equal(v.market, null);
  assert.equal(R.planView(null).made, false);
});

test('marketAge counts days and says it in plain words', () => {
  const n = '2026-12-13T10:00:00.000Z';
  assert.equal(R.marketAge('2026-12-13T01:00:00.000Z', n).label, 'today');
  assert.equal(R.marketAge('2026-12-12T01:00:00.000Z', n).label, 'yesterday');
  assert.equal(R.marketAge('2026-12-08T10:00:00.000Z', n).label, '5 days ago');
  assert.equal(R.marketAge('2026-11-13T10:00:00.000Z', n).old, true, '30 days is old');
  assert.equal(R.marketAge('2026-11-14T10:00:00.000Z', n).old, false);
  assert.equal(R.marketAge('2026-06-13T10:00:00.000Z', n).label, '6 months ago');
  assert.equal(R.marketAge('nonsense', n), null);
  assert.equal(R.marketAge(null, n), null);
});

// ---------- tasks and goal ----------

test('the plan goal is his 3 to 6 month horizon, with the ultimate goal as the why, or an old goal reused', () => {
  const g = R.planGoal(DIR, []);
  assert.equal(g.title, 'Get a summer role at a climate fund');
  assert.equal(g.why, 'Finance climate adaptation in Latin America');
  assert.equal(g.existingId, null);
  assert.equal(R.planGoal(DIR, [{ id: 'g9', title: 'get a summer role at a climate fund' }]).existingId, 'g9');
  assert.equal(R.planGoal(DIR, [{ id: 'life', title: 'Get a summer role at a climate fund' }]).existingId, null, 'never the everyday goal');
  assert.equal(R.planGoal({}, []).title, 'My next step');
  const long = { analysis: { horizons: { m6: { text: 'One two three four five six seven eight nine ten eleven twelve. Next.' } } } };
  assert.equal(R.planGoal(long, []).title, 'One two three four five six seven eight nine ten');
});

test('tasks come from this week first, then Do now, with their steps and minutes, no repeats, 6 at most', () => {
  const plan = read([...MIN, 'Do now: Rewrite bullets', 'Week: Rewrite bullets | steps: Pick 3 (5 min); Rewrite (15 min)', 'Week: Email alumni | steps: Find two (10 min)']).data;
  const t = R.planTasks(R.planView({ ...DIR, plan }));
  assert.equal(t[0].title, 'Rewrite bullets');
  assert.equal(t[0].minutes, 20);
  assert.deepEqual(t[0].firstSteps, ['Pick 3 (5 min)', 'Rewrite (15 min)']);
  assert.equal(t.length, 3, 'the Do now with the same name as a week action is not added twice');
  assert.deepEqual(t.map((x) => x.title), ['Rewrite bullets', 'Email alumni', 'Rewrite the top 3 CV bullets']);
  assert.equal(t[2].minutes, 15);
  const many = read([...MIN, 'Week: A1', 'Week: A2', 'Week: A3', 'Do now: B1', 'Do now: B2']).data;
  assert.ok(R.planTasks(R.planView({ ...DIR, plan: many })).length <= 6);
  assert.deepEqual(R.planTasks(null), []);
  const dup = read([...MIN, 'Week: Send the three messages', 'Do now: Send the three messages below']).data;
  assert.equal(R.planTasks(R.planView({ ...DIR, plan: dup })).filter((x) => /Send the three/.test(x.title)).length, 1, 'the same task worded twice is added once');
});

// ---------- sharing, story prompt, merge ----------

test('the plan as text leaves out the messages to people and says it is an estimate', () => {
  const plan = read([...MIN, 'Reach: An alumnus | ground: Same school | from: cv | message: Hi Ana, secret words here.', 'CV line: Acme | new: Closed 12 deals']).data;
  const text = R.planShareText(R.planView({ ...DIR, plan }), 'Dec 13');
  assert.match(text, /^My Personal IO plan \(Dec 13\)/);
  assert.match(text, /Climate fund analyst \(Strong fit, Pays well, Hard to get in\)/);
  assert.match(text, /Do now:\n- Rewrite the top 3 CV bullets: Every application starts there/);
  assert.match(text, /CV lines to change:\n- Acme: Closed 12 deals/);
  assert.ok(!text.includes('secret words'));
  assert.match(text, /An estimate from an AI/);
  assert.ok(!/[—―]/.test(text));
});

test('the go-deeper prompt asks one short question at a time and adds nothing to the story', () => {
  const p = R.storyProbePrompt('best', 'I led a team once.');
  assert.match(p, /A time I was at my best/);
  assert.match(p, /I led a team once\./);
  assert.match(p, /one short question at a time/);
  assert.match(p, /At most 5 questions/);
  assert.match(p, /why I felt what I felt/);
  assert.match(p, /Add nothing/);
  assert.match(p, /150 to 400 words/);
  const empty = R.storyProbePrompt('flow', '');
  assert.match(empty, /not written anything yet/);
  const future = R.storyProbePrompt('y3', 'I see a small office.');
  assert.match(future, /2 to 3 years/);
  assert.match(future, /what a normal day looks like/);
  assert.match(future, /200 to 600 words/);
  assert.equal(R.storyProbePrompt('nonsense', ''), '');
  assert.ok(!/[—―]/.test(R.storyProbePrompt('help', 'a — b')));
});

test('a plan joins across devices: the newer one wins, and a plan on one device only is kept', () => {
  const old = read(MIN).data;
  const newer = { ...old, at: '2026-12-14T10:00:00.000Z', bottom: 'The new bottom line.' };
  const a = R.mergeDirection({}, { plan: old }, { plan: newer });
  assert.equal(a.plan.bottom, 'The new bottom line.');
  assert.equal(R.mergeDirection({}, { plan: newer }, { plan: old }).plan.bottom, 'The new bottom line.');
  assert.equal(R.mergeDirection({}, { plan: old }, {}).plan.bottom, old.bottom);
  assert.equal(R.mergeDirection({}, {}, { plan: old }).plan.bottom, old.bottom);
});

// ---------- the made-up people's plan answers (tests/fixtures/personas/replies) ----------

import { readFileSync } from 'node:fs';
const fx = (f) => readFileSync(new URL(`./fixtures/personas/replies/${f}.txt`, import.meta.url), 'utf8');
const persona = (f) => JSON.parse(readFileSync(new URL(`./fixtures/personas/${f}.json`, import.meta.url), 'utf8'));

test('the good plan answers of Ana, Diego and Sara are read whole, and nothing in them needs a "check it"', () => {
  [['a-coherent', 'a-plan-good'], ['b-peru', 'b-plan-good'], ['c-cv-hides', 'c-plan-good']].forEach(([who, f]) => {
    const p = persona(who);
    const r = R.readReply(fx(f), { direction: p.direction, at: AT, files: { cv: { text: p.cv } } });
    assert.equal(r.ok, true, f);
    assert.equal(r.dropped, 0, `${f}: no line left out`);
    assert.ok(r.data.paths.length >= 2 && r.data.doNow.length >= 2 && r.data.cvLines.length >= 2, f);
    r.data.cvLines.forEach((x) => assert.deepEqual(x.check, [], `${f}: "${x.line}" has numbers that are not in his CV`));
    r.data.reach.forEach((x) => assert.deepEqual(x.check, []));
  });
});

test('Diego and Sara get a "no shared ground" line instead of a made-up connection', () => {
  ['b-plan-good', 'c-plan-good'].forEach((f) => {
    const got = R.readReply(fx(f), { direction: DIR, at: AT });
    assert.ok(got.data.reach.some((x) => x.noGround && !x.message), f);
  });
});

test('the three good answers are different from each other', () => {
  const bottoms = ['a-plan-good', 'b-plan-good', 'c-plan-good'].map((f) => R.readReply(fx(f), { direction: DIR, at: AT }).data.bottom);
  assert.equal(new Set(bottoms).size, 3);
});

test('broken plan answers from "their AI": no path, and cut before the end', () => {
  const nopath = R.readReply(fx('a-plan-broken-nopath'), { direction: DIR, at: AT });
  assert.equal(nopath.ok, false);
  assert.deepEqual(nopath.missing, ['Path']);
  const cut = R.readReply(fx('a-plan-broken-cut'), { direction: DIR, at: AT });
  assert.equal(cut.ok, false);
  assert.match(cut.message, /end of this answer is missing/);
});

// ---- Fixes from the v2.12 review (reader) ----

test('a ground that starts with "Na" is a real ground (NASA, National), not "nothing"', () => {
  const r = read([...MIN, 'Reach: Alumni | ground: National alumni network of the same MBA | from: cv | ask: A call | message: Hi, I am an alum.']);
  assert.equal(r.data.reach[0].noGround, false);
  assert.match(r.data.reach[0].message, /alum/);
});

test('hedged grounds and "same city" or "same field" alone are no ground', () => {
  const g = (ground) => read([...MIN, `Reach: Someone | ground: ${ground} | from: cv | ask: A call | message: Hi there.`]).data.reach[0];
  ['Possibly the same industry', 'unclear', 'There is nothing in common yet', 'Same city', 'Same field and same city', 'Same city, Berkeley'].forEach((x) => {
    assert.equal(g(x).noGround, true, x);
    assert.equal(g(x).message, '', x);
  });
  // A school, an employer or a text is a ground even with the city next to it.
  assert.equal(g('Same city and field, with your thesis').noGround, false);
  assert.equal(g('We both worked at Acme').noGround, false);
});

test('a message the AI wrapped over several lines stays whole', () => {
  const r = read([...MIN, 'Reach: A data lead | ground: Same MBA at Haas | from: cv | ask: A call | message: Hi Ana,', 'I am at Haas.', 'Could we talk?']);
  assert.equal(r.data.reach[0].who, 'A data lead');
  assert.equal(r.data.reach[0].message, 'Hi Ana, I am at Haas. Could we talk?');
});

test('level words are whole words: "Normal" and "Notable" are nothing, "Hiring freeze" is closed', () => {
  const lv = (kind, word) => read([...MIN, `Path: Z | fit: ${kind === 'fit' ? word : 'strong'} | pay: low | door: ${kind === 'door' ? word : 'open'}`]).data.paths[1][kind];
  assert.equal(lv('fit', 'Normal'), null);
  assert.equal(lv('fit', 'Notable'), null);
  assert.equal(lv('fit', 'Not a fit'), 'weak');
  assert.equal(lv('fit', 'No'), 'weak');
  assert.equal(lv('door', 'Hiring freeze'), 'closed');
  assert.equal(lv('door', 'Hiring'), 'open');
});

test('with no CV file on the device the numbers are not checked (and the page says so); with one they are', () => {
  const lines = [...MIN, 'CV line: Experience | new: Closed 47 deals in 2024 | why: Results'];
  const none = read(lines, { files: {} });
  assert.equal(none.data.numbersChecked, false);
  assert.deepEqual(none.data.cvLines[0].check, []);
  const some = read(lines, { files: { cv: { name: 'cv.txt', text: 'I closed 12 deals at Acme.' } } });
  assert.equal(some.data.numbersChecked, true);
  assert.deepEqual(some.data.cvLines[0].check, ['47', '2024']);
  assert.equal(R.planView({ ...DIR, plan: none.data }).numbersChecked, false);
});

test('numbers about the market are always marked: the AI can be wrong, and nothing he wrote could hold them', () => {
  const r = read([...MIN, 'Reality: Pay is about $95,000 and only 12% get hired in 2025.']);
  assert.deepEqual(r.data.marketCheck, ['$95000', '12%', '2025']);
  assert.deepEqual(R.planView({ ...DIR, plan: r.data }).marketCheck, ['$95000', '12%', '2025']);
  assert.deepEqual(read(MIN).data.marketCheck, []);
});

test('"Put these in my tasks" does not add the same task worded two ways', () => {
  const view = { week: [{ text: 'Count the wards that use the tracker', steps: [] }], triage: [{ id: 'now', items: [{ text: 'Count how many wards use the waiting list tracker', why: '' }, { text: 'Rewrite the top 3 CV bullets', why: '' }] }] };
  assert.deepEqual(R.planTasks(view).map((t) => t.title), ['Count the wards that use the tracker', 'Rewrite the top 3 CV bullets']);
});

test('the plan goal title is not cut at "Dr."', () => {
  const g = R.planGoal({ analysis: { horizons: { m6: { text: 'Meet Dr. Smith about the program. Then apply.' } } } }, []);
  assert.equal(g.title, 'Meet Dr. Smith about the program');
});

test('the plan prompt keeps Drop apart from Do now, says a city alone is no ground, and asks for one ask', () => {
  const p = R.planPrompt(DIR, [], {});
  assert.match(p, /never a Do now turned around/);
  assert.match(p, /The same city or the same field alone is not a ground/);
  assert.match(p, /one small ask \(one, not two\)/);
  assert.match(p, /must differ from what my CV says now/);
  assert.match(p, /ask me first/);
  assert.ok(!/—|–/.test(p));
});
