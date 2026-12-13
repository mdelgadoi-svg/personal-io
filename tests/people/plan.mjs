// v2.12: the plan test with made-up people (tests/fixtures/people). Two steps, like circle1.mjs:
//   node tests/people/plan.mjs prompts <out> <circle1 round folder>
//       For each person it takes the circle 1 round's direction.json and reply.txt (the summary answer), adds
//       the made-up circle 2 and 3 from tests/fixtures/people/circle23.json, and writes prompt.txt (the plan
//       prompt, built by the app's own rules with the CV read from its file) and sheet.txt.
//   node tests/people/plan.mjs read <out>
//       Reads <out>/<id>/reply.txt with the app's own reader, writes plan.md (what the page shows) and result.json.
// "Their AI" is played by .claude/agents/circle-persona-ai.md; the grader is .claude/agents/circle-assessor.md.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import * as R from '../../js/rules.js';
import { readDoc } from '../../js/docs.js';

const DIR = new URL('../fixtures/people/', import.meta.url);
const AT = '2026-12-13T09:00:00.000Z';
const NOW = '2026-12-13T12:00:00.000Z';
const [, , mode, outArg, fromArg] = process.argv;
if (!['prompts', 'read'].includes(mode) || !outArg || (mode === 'prompts' && !fromArg)) {
  console.log('Use: node tests/people/plan.mjs prompts <out> <circle 1 round folder>  |  node tests/people/plan.mjs read <out>');
  process.exit(1);
}
const out = outArg.replace(/\/$/, '');
const people = readdirSync(DIR).filter((f) => f.startsWith('p') && f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')));
const c23 = JSON.parse(readFileSync(new URL('circle23.json', DIR), 'utf8'));
const words = (t) => String(t || '').split(/\s+/).filter(Boolean).length;

async function fileFor(p, kind) {
  const rel = p.files && p.files[kind];
  if (!rel) return null;
  const buf = readFileSync(new URL(rel, DIR));
  const name = rel.split('/').pop();
  const r = await readDoc({
    name, type: name.endsWith('.pdf') ? 'application/pdf' : '', size: buf.length,
    arrayBuffer: async () => buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength),
    text: async () => buf.toString('utf8'),
  });
  if (!r.ok) throw new Error(`${p.id} ${kind}: ${r.message}`);
  return { name: r.name, text: r.text, words: r.words, pages: r.pages, cut: r.cut };
}

// The circle 1 direction with the made-up circle 2 and 3 on top.
function fullDirection(p, from) {
  const d0 = JSON.parse(readFileSync(`${from}/${p.id}/direction.json`, 'utf8'));
  const got = R.readReply(readFileSync(`${from}/${p.id}/reply.txt`, 'utf8'), { expect: 'summary', direction: d0, at: '2026-12-10T09:00:00.000Z' });
  if (!got.ok) throw new Error(`${p.id}: circle 1 reply not read: ${got.message}`);
  const d = R.withSummary(d0, got.data);
  const x = c23[p.id] || {};
  if (x.analysis) {
    const h = x.analysis.horizons;
    d.analysis = { at: '2026-12-11T09:00:00.000Z', v: 1, estimate: true, inputs: R.PROMPT_INPUTS.direction, connections: [], resolved: [],
      ultimate: { text: x.analysis.ultimate, from: ['chat'] },
      horizons: Object.fromEntries(Object.entries(h).map(([k, t]) => [k, { text: t, from: [k, 'chat'] }])),
      open: (x.analysis.open || []).map((t) => ({ text: t, from: ['chat'] })) };
  }
  if (x.world) {
    const w = x.world;
    const list = (xs) => (xs || []).map((t) => ({ text: t, source: '', date: '' }));
    d.world = { at: '2026-12-12T09:00:00.000Z', v: 2, estimate: true, inputs: R.PROMPT_INPUTS.world, sector: w.sector, place: w.place,
      facts: list(w.facts), easy: list(w.easy), hard: list(w.hard), focus: [], fits: {}, verdict: w.verdict, apply: [], cvChanges: [], asOf: '', week: [] };
  }
  return d;
}

if (mode === 'prompts') {
  const from = fromArg.replace(/\/$/, '');
  const warn = console.warn; console.warn = () => {};
  for (const p of people) {
    const d = fullDirection(p, from);
    const files = { cv: await fileFor(p, 'cv'), linkedin: await fileFor(p, 'linkedin') };
    const goals = d.analysis ? [{ id: 'life', title: 'Keep life running' }] : [];
    mkdirSync(`${out}/${p.id}`, { recursive: true });
    writeFileSync(`${out}/${p.id}/prompt.txt`, R.planPrompt(d, goals, files));
    writeFileSync(`${out}/${p.id}/sheet.txt`, `What ${p.name.replace(' (fictional)', '')} would answer if asked (use only what fits the question):\n- ${p.person_sheet.join('\n- ')}\n`);
    writeFileSync(`${out}/${p.id}/direction.json`, JSON.stringify(d));
    writeFileSync(`${out}/${p.id}/files.json`, JSON.stringify(files));
    console.log(`${p.id}: prompt ${words(R.planPrompt(d, goals, files))} words, goal ${d.analysis ? 'yes' : 'NO'}, market read ${d.world ? 'yes' : 'no'}`);
  }
  console.warn = warn;
}

if (mode === 'read') {
  const all = [];
  for (const p of people) {
    const replyFile = `${out}/${p.id}/reply.txt`;
    if (!existsSync(replyFile)) { console.log(`${p.id}: no reply.txt yet`); continue; }
    const d = JSON.parse(readFileSync(`${out}/${p.id}/direction.json`, 'utf8'));
    const files = JSON.parse(readFileSync(`${out}/${p.id}/files.json`, 'utf8'));
    const got = R.readReply(readFileSync(replyFile, 'utf8'), { expect: 'plan', direction: d, at: AT, files });
    if (!got.ok) { console.log(`${p.id}: NOT READ: ${got.message}`); all.push({ id: p.id, ok: false, message: got.message }); continue; }
    const view = R.planView({ ...d, plan: got.data }, NOW);
    const md = [
      `# ${p.name}`, '', `Left out by the reader: ${got.dropped}. ${got.note}`, '',
      `## Bottom line\n${view.bottom}`, ...view.reality.map((x) => `- Reality: ${x}`), view.noGoal ? '- (no ultimate goal: paths to explore)' : '', '',
      '## Where you could go',
      ...view.paths.flatMap((x) => [`- ${x.name} [${[x.fitLabel, x.payLabel, x.doorLabel].filter(Boolean).join(', ')}] costs: ${x.cost}. ${x.why}`,
        ...x.gaps.map((g) => `    - asks: ${g.requires} | have: ${g.have} | missing: ${g.missing} | close: ${g.close}`)]),
      ...view.looseGaps.map((g) => `- (loose gap) ${g.path}: ${g.missing}`), '',
      ...view.triage.flatMap((t) => [`## ${t.title}`, ...t.items.map((x) => `- ${x.text} [${x.goalLabel || x.goalText || 'no goal'}] ${x.why}`), '']),
      '## Who to reach',
      ...view.reach.flatMap((x) => (x.noGround ? [`- ${x.who}: NO SHARED GROUND (no message)`]
        : [`- ${x.who} | ground: ${x.ground} | from ${x.from.join('+')} | ask: ${x.ask}`, `    message (${words(x.message)} words): ${x.message}`, x.check.length ? `    CHECK NUMBERS: ${x.check.join(', ')}` : ''])), '',
      '## CV lines',
      ...view.cvLines.flatMap((x) => [`- ${x.where}: ${x.line} (${x.why})`, x.check.length ? `    CHECK NUMBERS: ${x.check.join(', ')}` : '']), '',
      '## This week',
      ...view.week.flatMap((x) => [`- ${x.text} [${x.goalLabel || x.goalText || ''}]`, ...x.steps.map((s) => `    - ${s.text} (${s.min} min)`)]), '',
      `As of: ${view.asOf}`, '',
    ].filter((x) => x !== '');
    writeFileSync(`${out}/${p.id}/plan.md`, `${md.join('\n')}\n`);
    const longest = Math.max(0, ...[view.bottom, ...view.reality, ...view.paths.flatMap((x) => [x.cost, x.why]), ...view.paths.flatMap((x) => x.gaps.flatMap((g) => [g.requires, g.have, g.missing, g.close])),
      ...view.triage.flatMap((t) => t.items.flatMap((x) => [x.text, x.why])), ...view.reach.flatMap((x) => [x.ground, x.ask]), ...view.cvLines.flatMap((x) => [x.line, x.why])].map(words));
    const res = {
      id: p.id, ok: true, dropped: got.dropped, noGoal: view.noGoal, paths: view.paths.length, gaps: got.data.gaps.length, doNow: view.triage[0].items.length,
      canWait: view.triage[1].items.length, drop: view.triage[2].items.length, reach: view.reach.length, noGround: view.reach.filter((x) => x.noGround).length,
      cvLines: view.cvLines.length, week: view.week.length, stepsOut: got.data.stepsOut,
      checks: [...view.reach.flatMap((x) => x.check), ...view.cvLines.flatMap((x) => x.check)],
      longestLine: longest, longestMessage: Math.max(0, ...view.reach.map((x) => words(x.message))), bottomWords: words(view.bottom),
      tasks: R.planTasks(view).length,
    };
    writeFileSync(`${out}/${p.id}/result.json`, JSON.stringify(res, null, 2));
    all.push(res);
    console.log(`${p.id}: read. paths ${res.paths}, doNow ${res.doNow}, reach ${res.reach} (${res.noGround} no ground), cv ${res.cvLines}, week ${res.week}, dropped ${res.dropped}, number checks ${res.checks.join(',') || '-'}, longest line ${res.longestLine} words`);
  }
  writeFileSync(`${out}/summary.json`, JSON.stringify(all, null, 2));
}
