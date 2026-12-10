// v2.7: the strengths questionnaire (Direction, step 1). Ported from data/strengths/reference/test_scoring.py.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import {
  scoreStrengths, strengthKey, strengthItemText, strengthPages, itemSecondsFromPages, strengthResult,
  strengthsISee, summaryPrompt, readReply, strengthCode, mergeDirection, mergeData,
  STRENGTH_ITEMS, STRENGTH_NAMES, STRENGTH_CONFIG, STRENGTH_MEANINGS, MINE_MAX,
} from '../js/rules.js';

const json = (f) => JSON.parse(readFileSync(new URL(`../data/strengths/${f}`, import.meta.url), 'utf8'));
const FIT_CONFIG = json('config.json'); // the Fit settings, for comparing with the Python reference

test('the JS copy of the questions matches data/strengths', () => {
  const items = json('items.json');
  assert.deepEqual(STRENGTH_ITEMS, items.map((i) => ({ p: i.position, t: i.text, c: i.scale_code, k: i.key })));
  const labels = json('strength_labels.json');
  assert.deepEqual(Object.keys(STRENGTH_NAMES).sort(), Object.keys(labels).sort());
  Object.entries(labels).forEach(([c, l]) => { assert.equal(STRENGTH_NAMES[c], l.display_name); assert.equal(STRENGTH_MEANINGS[c], l.short_description); });
  const { items_per_page: a, attention_checks: b, collect_identity: c, ...rest } = FIT_CONFIG;
  const { items_per_page: a2, attention_checks: b2, ...rest2 } = STRENGTH_CONFIG;
  assert.deepEqual(rest2, rest);
  assert.deepEqual(a2, Array(12).fill(8));
  assert.equal(b2.enabled, false);
});

test('each strength has 2 plus and 2 minus items, 24 apart', () => {
  const key = strengthKey();
  assert.equal(Object.keys(key).length, 24);
  Object.values(key).forEach((k) => {
    assert.equal(k.plus.length, 2); assert.equal(k.minus.length, 2);
    const all = [...k.plus, ...k.minus].sort((x, y) => x - y);
    assert.deepEqual(all.map((p) => p - all[0]), [0, 24, 48, 72]);
  });
});

test('matches the Python reference on 160 made-up answer sets', () => {
  const cases = JSON.parse(readFileSync(new URL('./fixtures/strengths-reference.json', import.meta.url), 'utf8'));
  cases.forEach((c, n) => {
    const answers = {};
    [...c.a].forEach((d, i) => { if (d !== '0') answers[i + 1] = Number(d); });
    const got = scoreStrengths(answers, { itemSeconds: c.secs, config: FIT_CONFIG });
    const w = c.want;
    assert.deepEqual(got.top, w.top, `top ${n}`);
    assert.deepEqual(got.bottom, w.bottom, `bottom ${n}`);
    assert.equal(got.ars_index, w.ars, `ars ${n}`);
    assert.equal(got.missing, w.missing, `missing ${n}`);
    assert.deepEqual(got.flags, w.flags, `flags ${n}`);
    assert.equal(got.low_modesty_note, w.modest, `modest ${n}`);
    Object.entries(w.s).forEach(([code, [score, tier, level]]) => {
      assert.deepEqual([got.strengths[code].score, got.strengths[code].tier, got.strengths[code].level], [score, tier, level], `${code} ${n}`);
    });
  });
});

test('Curiosity worked example is 4.50', () => {
  assert.equal(scoreStrengths({ 7: 2, 31: 4, 55: 5, 79: 1 }).strengths.CUR.score, 4.5);
});

test('all 5s: ARS 5 and two flags; all 1s: no-saying', () => {
  const all = (v) => Object.fromEntries(Array.from({ length: 96 }, (_, i) => [i + 1, v]));
  const r = scoreStrengths(all(5));
  assert.equal(r.ars_index, 5);
  assert.deepEqual(r.flags, ['low_effort', 'yes_saying']);
  Object.values(r.strengths).forEach((s) => assert.equal(s.score, 3));
  assert.deepEqual(scoreStrengths(all(1)).flags, ['low_effort', 'no_saying']);
});

test('ARS rounds like Python (half to even on an exact tie)', () => {
  // 96 answers summing to 300: 3.125 exactly, Python gives 3.12
  const answers = {};
  for (let p = 1; p <= 96; p++) answers[p] = p <= 12 ? 4 : 3;
  assert.equal(scoreStrengths(answers).ars_index, 3.12);
});

test('3 of 4 answers use the mean of 3; fewer give no score', () => {
  assert.equal(scoreStrengths({ 7: 2, 31: 4, 55: 5 }).strengths.CUR.score, 4.33);
  const r = scoreStrengths({ 7: 2, 31: 4 });
  assert.equal(r.strengths.CUR.score, null);
  assert.equal(r.strengths.CUR.tier, null);
  assert.ok(r.flags.includes('incomplete'));
});

test('empty answers do not crash; bad answers are refused', () => {
  const r = scoreStrengths({});
  assert.deepEqual(r.flags, ['incomplete']);
  assert.deepEqual(r.top, []); assert.deepEqual(r.bottom, []);
  [{ 1: 6 }, { 1: 0 }, { 1: '3' }, { 97: 3 }, { 1: true }, { 1: 2.5 }].forEach((bad) => assert.throws(() => scoreStrengths(bad)));
});

test('ties at the cutoff join the top tier, up to 7', () => {
  const key = strengthKey();
  const codes = Object.keys(key).sort();
  const answers = {};
  const set = (c, plus, minus) => { key[c].plus.forEach((p, i) => { answers[p] = plus[i]; }); key[c].minus.forEach((p, i) => { answers[p] = minus[i]; }); };
  codes.forEach((c, i) => (i < 5 ? set(c, [5, 5], [1, 1]) : i < 7 ? set(c, [4, 4], [2, 2]) : set(c, [2, 2], [4, 4])));
  assert.equal(scoreStrengths(answers).top.length, 5);
  codes.slice(5, 7).forEach((c) => set(c, [5, 5], [1, 2])); // 4.75, within 0.25 of 5.0
  assert.equal(scoreStrengths(answers).top.length, 7);
});

test('too fast uses page time per item', () => {
  const answers = Object.fromEntries(Array.from({ length: 96 }, (_, i) => [i + 1, ((i + 1) % 5) + 1]));
  const fast = itemSecondsFromPages(Array(12).fill(8), STRENGTH_CONFIG.items_per_page);
  const slow = itemSecondsFromPages(Array(12).fill(60), STRENGTH_CONFIG.items_per_page);
  assert.equal(fast.length, 96);
  assert.ok(scoreStrengths(answers, { itemSeconds: fast }).flags.includes('too_fast'));
  assert.ok(!scoreStrengths(answers, { itemSeconds: slow }).flags.includes('too_fast'));
  // pages never timed are skipped
  assert.equal(itemSecondsFromPages([10, null], [8, 8]).length, 8);
});

test('attention checks, when switched on, only add a flag', () => {
  const answers = Object.fromEntries(Array.from({ length: 96 }, (_, i) => [i + 1, ((i + 1) % 5) + 1]));
  const ok = scoreStrengths(answers, { attention: { attn1: 4, attn2: 4 }, config: FIT_CONFIG });
  const bad = scoreStrengths(answers, { attention: { attn1: 4, attn2: 2 }, config: FIT_CONFIG });
  assert.equal(ok.attn_passed, true); assert.equal(bad.attn_passed, false);
  assert.ok(bad.flags.includes('failed_attention'));
  assert.deepEqual(ok.strengths, bad.strengths);
  // off in Personal IO
  assert.equal(scoreStrengths(answers, { attention: { attn1: 1 } }).attn_passed, null);
});

test('statements read in the first person', () => {
  assert.equal(strengthItemText('Am excited by many different activities.'), 'I am excited by many different activities.');
  assert.equal(strengthItemText("Don't quit a task before it is finished."), "I don't quit a task before it is finished.");
  STRENGTH_ITEMS.forEach((i) => assert.match(strengthItemText(i.t), /^I [a-z']/));
});

test('12 pages of 8 cover all 96 items in order', () => {
  const pages = strengthPages();
  assert.equal(pages.length, 12);
  assert.deepEqual(pages.flat(), Array.from({ length: 96 }, (_, i) => i + 1));
});

// A direction with a finished questionnaire: 5 clear highs (APP CUR EQU FOR GRA), lows at the end.
function finished(extra = {}) {
  const key = strengthKey();
  const codes = Object.keys(key).sort();
  const answers = {};
  codes.forEach((c, i) => {
    const hi = i < 5; const lo = i >= 19;
    key[c].plus.forEach((p) => { answers[p] = hi ? 5 : lo ? 1 : 3; });
    key[c].minus.forEach((p) => { answers[p] = hi ? 1 : lo ? 5 : 3; });
  });
  return { round: 1, answers, doneAt: '2026-12-05T10:00:00Z', ...extra };
}

test('strengths I see: the top tier with stories, the CV and up to 2 of his own', () => {
  const d = finished({
    stories: [{ id: 's1', kind: 'best', text: 'Built the model', tags: ['CUR'], at: 'a' }, { id: 's2', kind: 'flow', text: '', tags: ['APP'] }],
    cv: { at: 'x', items: [{ code: 'LEA', side: 'strength', why: 'Led a team of 6' }, { code: 'ZES', side: 'strength', why: 'In the bottom' }, { code: 'REG', side: 'weakness', why: 'Late filings' }] },
    mine: [
      { id: 'm1', code: 'HUM', side: 'strength', why: 'Friends say so' },
      { id: 'm2', code: 'KIN', side: 'strength', why: 'I help' },
      { id: 'm3', code: 'INT', side: 'strength', why: 'a third one is ignored' },
      { id: 'm4', code: 'JUD', side: 'weakness', why: 'I decide slowly' },
    ],
  });
  const s = strengthsISee(d);
  const codes = s.strengths.map((x) => x.code);
  ['APP', 'CUR', 'EQU', 'FOR', 'GRA', 'LEA', 'HUM', 'KIN'].forEach((c) => assert.ok(codes.includes(c), c));
  assert.ok(!codes.includes('ZES'), 'a CV strength from the bottom tier stays out');
  assert.ok(!codes.includes('INT'), 'at most 2 of his own');
  const cur = s.strengths.find((x) => x.code === 'CUR');
  assert.equal(cur.quiz, true); assert.deepEqual(cur.stories, [{ id: 's1', kind: 'best' }]);
  assert.equal(s.strengths.find((x) => x.code === 'APP').stories.length, 0, 'an empty story is no evidence');
  assert.equal(s.strengths.find((x) => x.code === 'LEA').cv, 'Led a team of 6');
  assert.equal(s.strengths.find((x) => x.code === 'HUM').mine, 'Friends say so');
  const names = s.strengths.map((x) => x.name);
  assert.deepEqual(names, [...names].sort((a, b) => a.localeCompare(b)), 'A to Z, never a rank');
  const weak = s.weaknesses.map((x) => x.code);
  assert.ok(weak.includes('REG') && weak.includes('JUD') && weak.includes('ZES'));
  assert.equal(s.mineLeft.strength, 0); assert.equal(s.mineLeft.weakness, MINE_MAX - 1);
  assert.ok(!s.addable.includes('CUR') && !s.addable.includes('REG'));
  // the lower scores, A to Z, shown as one quiet line
  assert.equal(s.lessUsed.length, s.result.bottom.length);
  assert.ok(s.lessUsed.length >= 5 && s.lessUsed.includes('Zest / Vitality'));
  assert.deepEqual(s.lessUsed, [...s.lessUsed].sort((a, b) => a.localeCompare(b)), 'A to Z');
  assert.deepEqual(strengthsISee({ answers: { 1: 3 }, doneAt: 'x' }).lessUsed, []);
});

test('before the questionnaire is done nothing comes from it', () => {
  const d = finished({ doneAt: null });
  const s = strengthsISee(d);
  assert.equal(s.strengths.length, 0); assert.equal(s.weaknesses.length, 0);
  assert.equal(strengthsISee(undefined).strengths.length, 0);
});

test('strengthResult leaves out broken answers and judges speed only when done', () => {
  const r = strengthResult({ answers: { 1: 9, 2: 'x', 7: 2, 31: 4, 55: 5, 79: 1 } });
  assert.equal(r.strengths.CUR.score, 4.5);
  const fast = strengthResult({ ...finished(), pageSecs: Object.fromEntries(Array.from({ length: 12 }, (_, i) => [i, 5])) });
  assert.ok(fast.flags.includes('too_fast'));
});

test('the summary prompt names all 24 strengths and the answer format, and nothing of the CV', () => {
  const p = summaryPrompt(finished());
  Object.values(STRENGTH_NAMES).forEach((n) => assert.ok(p.includes(n), n));
  assert.ok(p.includes('Strength: <name> |'));
  assert.ok(!/^Weakness:/m.test(p), 'strengths only (Dec 5)');
  assert.ok(!/—/.test(p), 'no em dashes');
  assert.ok(summaryPrompt({}).length > 100);
});

// v2.9: the CV lines come back inside the summary block ("Make my summary" replaced the CV prompt).
const cvBlock = (lines, about = 'Leadership') => `=== PERSONAL IO START: SUMMARY ===\nCV: read\n${lines.join('\n')}\nParagraph: You lead and you build.\nAbout: ${about} | what: x | life: y | good: z | watch: w | from: cv\n=== PERSONAL IO END ===`;

test('the CV lines are read with plain rules', () => {
  const r = readReply(cvBlock([
    '- Strength: Leadership | Led a team of 6 at the fund',
    '**Strength:** creativity | Designed a new product',
    'Strength: Wizardry | Nope',
    'Strength: Leadership | duplicate',
  ]), { direction: finished() });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.cvItems.map((i) => [i.code, i.side]), [['LEA', 'strength'], ['ORI', 'strength']]);
  assert.equal(r.data.cvItems[0].why, 'Led a team of 6 at the fund');
  assert.equal(r.dropped, 1);
  assert.equal(strengthCode('Love of Learning'), 'LER');
  assert.equal(strengthCode('Love'), 'LOV');
  assert.equal(strengthCode('Fairness'), 'EQU');
  assert.equal(strengthCode('Appreciation of Beauty & Excellence'), 'APP');
  assert.equal(strengthCode('perseverance'), 'PEV');
});

test('two devices: answers join one by one, stories and picks by id', () => {
  const base = { round: 1, answers: { 1: 3 } };
  const local = { round: 1, answers: { 1: 3, 2: 4 }, page: 1, stories: [{ id: 'a', text: 'x', at: '1', upd: '1' }] };
  const remote = { round: 1, answers: { 1: 5, 3: 2 }, page: 0, stories: [{ id: 'a', text: 'xy', at: '1', upd: '2' }, { id: 'b', text: 'z', at: '2' }], mine: [{ id: 'm', code: 'HUM' }] };
  const m = mergeDirection(base, local, remote, true);
  assert.deepEqual(m.answers, { 1: 5, 2: 4, 3: 2 });
  assert.equal(m.page, 1);
  assert.deepEqual(m.stories.map((s) => s.text), ['xy', 'z']);
  assert.equal(m.mine.length, 1);
  // a new round (taken again) wins the answers outright
  const again = mergeDirection(base, { round: 2, answers: { 9: 1 } }, remote, false);
  assert.deepEqual(again.answers, { 9: 1 });
  assert.equal(again.round, 2);
  assert.equal(again.stories.length, 2);
  // one side only
  assert.equal(mergeDirection(null, undefined, remote), remote);
});

test('mergeData keeps Direction work from both devices, and old data without it', () => {
  const blank = { goals: [], tasks: [], events: [], days: {}, log: [], journal: [], returns: [], moments: [] };
  const l = { ...blank, savedAt: '2', direction: { round: 1, answers: { 1: 4 } } };
  const r = { ...blank, savedAt: '1', direction: { round: 1, answers: { 2: 5 } } };
  assert.deepEqual(mergeData(null, l, r).direction.answers, { 1: 4, 2: 5 });
  assert.equal(mergeData(null, { ...blank, savedAt: '2' }, { ...blank, savedAt: '1' }).direction, undefined);
});

test('review fixes: Direction counts as content, too few answers, odd data, more CV phrasings', async () => {
  const { hasContent } = await import('../js/rules.js');
  assert.equal(hasContent({ goals: [{ id: 'life' }], direction: { answers: { 1: 3 } } }), true);
  assert.equal(hasContent({ goals: [{ id: 'life' }], direction: { answers: {} } }), false);
  const few = strengthsISee({ answers: { 1: 3, 2: 4 }, doneAt: 'x' });
  assert.equal(few.tooFew, true);
  assert.equal(strengthsISee(finished()).tooFew, false);
  assert.doesNotThrow(() => strengthsISee({ stories: {}, mine: 'x', cv: { items: 'y' } }));
  assert.doesNotThrow(() => strengthsISee({ stories: [null, { text: 5 }], mine: [null] }));
  const r = readReply(cvBlock(['Strength: Humility - quiet leader', 'Strength: Perspective (Wisdom): advised founders', 'Strength: Appreciation of Beauty and Excellence | design'], 'Humility'), { direction: finished() });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.cvItems.map((i) => [i.code, i.why]), [['MOD', 'quiet leader'], ['PER', 'advised founders'], ['APP', 'design']]);
});

// ---------- v2.11: a ranking by score, ties share a place, no alphabet ----------

// Answers that give each strength the score asked for: + statements get the score, - statements get 6 minus it.
const answersFor = (scores, rest = 3) => {
  const a = {};
  STRENGTH_ITEMS.forEach((i) => { const s = scores[i.c] ?? rest; a[i.p] = i.k === '+' ? s : 6 - s; });
  return a;
};
const done = (answers) => ({ answers, doneAt: '2026-12-10T10:00:00.000Z' });

test('v2.11: places by score, equal scores share a place, the top is every strength placed 1 to 5', () => {
  const r = strengthResult(done(answersFor({ ZES: 5, KIN: 4, JUD: 4 })));
  // KIN and JUD share place 2 (both 4), the other 21 share place 4.
  assert.deepEqual(r.ranked.slice(0, 3).map((x) => [x.code, x.place]), [['ZES', 1], ['JUD', 2], ['KIN', 2]]);
  assert.equal(r.ranked[3].place, 4);
  assert.equal(r.top.length, 24, 'a tie on place 4 brings everyone tied there into the top, never cut by the alphabet');
  const r2 = strengthResult(done(answersFor({ ZES: 5, VAL: 5, TEA: 5, SPI: 4, SIQ: 4, APP: 2, CUR: 2 })));
  assert.deepEqual(r2.top, ['SIQ', 'SPI', 'TEA', 'VAL', 'ZES'].sort((a, b) => r2.strengths[a].place - r2.strengths[b].place || STRENGTH_NAMES[a].localeCompare(STRENGTH_NAMES[b])));
  assert.ok(!r2.top.includes('CUR') && !r2.top.includes('APP'), 'early letters get no help');
  assert.deepEqual(r2.bottom.slice(-2).sort(), ['APP', 'CUR'], 'the lowest are less used');
  r2.bottom.forEach((c) => assert.ok(!r2.top.includes(c)));
  assert.ok(r2.ranked.every((x, i) => i === 0 || x.score <= r2.ranked[i - 1].score), 'highest score first');
});

test('v2.11: with a tie on place 5 every tied strength is in; the Python tiers are kept apart', () => {
  // ZES, VAL, TEA, SPI on top; SIQ and PRU tie for place 5.
  const r = strengthResult(done(answersFor({ ZES: 5, VAL: 5, TEA: 5, SPI: 5, SIQ: 4, PRU: 4 }, 2)));
  assert.equal(r.top.length, 6);
  assert.ok(r.top.includes('PRU') && r.top.includes('SIQ'));
  assert.ok(Array.isArray(r.pyTop) && Array.isArray(r.pyBottom), 'the faithful port is still there');
});

test('v2.11: over many random answer sets every strength reaches the top about as often (no alphabet help)', () => {
  let seed = 7;
  const rand = () => { seed = (seed * 1103515245 + 12345) % 2147483648; return seed / 2147483648; };
  const count = Object.fromEntries(Object.keys(STRENGTH_NAMES).map((c) => [c, 0]));
  const N = 3000;
  for (let n = 0; n < N; n++) {
    const a = {};
    for (let p = 1; p <= 96; p++) a[p] = 1 + Math.floor(rand() * 5);
    strengthResult(done(a)).top.forEach((c) => { count[c] += 1; });
  }
  const shares = Object.values(count).map((x) => x / N);
  const mean = shares.reduce((s, x) => s + x, 0) / shares.length;
  // The old tie rule gave Curiosity 33% and Zest 23%. Now each one stays close to the mean.
  shares.forEach((s) => assert.ok(Math.abs(s - mean) < 0.05, `${s.toFixed(3)} vs ${mean.toFixed(3)}`));
  assert.ok(Math.abs(count.CUR / N - count.ZES / N) < 0.05);
});

test('v2.11: answers that contradict themselves are noticed, honest ones are not', () => {
  const honest = strengthResult(done(answersFor({ CUR: 5, ZES: 1, KIN: 4 })));
  assert.equal(honest.consistency.gap, 0);
  assert.ok(!honest.flags.includes('mixed'));
  // Agreeing with "I am curious" and with "I am not curious" for every strength.
  const both = {};
  STRENGTH_ITEMS.forEach((i) => { both[i.p] = i.k === '+' ? 5 : 4; });
  const r = strengthResult(done(both));
  assert.ok(r.consistency.gap >= 1);
  assert.ok(r.flags.includes('mixed'));
  // Too few strengths with both ways answered: nothing is said.
  const few = {};
  STRENGTH_ITEMS.slice(0, 20).forEach((i) => { few[i.p] = i.k === '+' ? 5 : 5; });
  assert.ok(!strengthResult(done(few)).flags.includes('mixed'));
});
