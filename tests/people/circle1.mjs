// v2.11: the circle 1 test with made-up people (tests/fixtures/people). Two steps:
//   node tests/people/circle1.mjs prompts <out>   writes, for each person, prompt.txt (built by the app's own
//                                                 rules, with the CV read from its PDF, Word or text file) and
//                                                 sheet.txt (what the person would answer if asked).
//   node tests/people/circle1.mjs read <out>      reads <out>/<id>/reply.txt (the answer from "their AI") with the
//                                                 app's own reader and writes review.md and result.json.
// "Their AI" is played by an agent (.claude/agents/circle-persona-ai.md) that sees only prompt.txt and sheet.txt,
// and the review is graded by .claude/agents/circle-assessor.md against each person's `expected`.
import { readFileSync, writeFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs';
import * as R from '../../js/rules.js';
import { readDoc } from '../../js/docs.js';

const DIR = new URL('../fixtures/people/', import.meta.url);
const AT = '2026-12-10T09:00:00.000Z';
const [, , mode, outArg] = process.argv;
if (!['prompts', 'read'].includes(mode) || !outArg) {
  console.log('Use: node tests/people/circle1.mjs prompts|read <out folder>');
  process.exit(1);
}
const out = outArg.replace(/\/$/, '');
const people = readdirSync(DIR).filter((f) => f.endsWith('.json')).sort()
  .map((f) => JSON.parse(readFileSync(new URL(f, DIR), 'utf8')));

// Questionnaire answers that lean toward the person's intended top and low, with some noise (seeded, so the
// same person always gives the same answers): an honest person, not a perfect one.
function answersFor(p) {
  let seed = [...p.id].reduce((a, ch) => a * 31 + ch.charCodeAt(0), 7) >>> 0;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 2 ** 32; };
  const noise = () => (rnd() + rnd() + rnd() - 1.5) * 1.1;
  const base = (c) => (p.intended.top.includes(c) ? 4.7 : p.intended.low.includes(c) ? 1.8 : 3.2);
  const a = {};
  R.STRENGTH_ITEMS.forEach((i) => {
    const s = Math.min(5, Math.max(1, Math.round(base(i.c) + noise())));
    a[i.p] = i.k === '+' ? s : 6 - s;
  });
  return a;
}

function directionFor(p) {
  const stories = R.STORY_KINDS.map((k, n) => ({
    id: `${p.id}-s${n}`, kind: k.kind, text: p.stories[k.kind] || '', tags: (p.tags && p.tags[k.kind]) || [], at: AT, upd: AT,
  })).filter((s) => s.text);
  return { round: 1, answers: answersFor(p), page: 11, startedAt: AT, doneAt: AT, stories, mine: [], earlier: [] };
}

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

const words = (t) => String(t || '').split(/\s+/).filter(Boolean).length;

if (mode === 'prompts') {
  // PDF.js warns about canvas in Node; reading text does not need it.
  const warn = console.warn; console.warn = () => {}; const log = console.log;
  for (const p of people) {
    const d = directionFor(p);
    const files = { cv: await fileFor(p, 'cv'), linkedin: await fileFor(p, 'linkedin') };
    const r = R.strengthResult(d);
    mkdirSync(`${out}/${p.id}`, { recursive: true });
    writeFileSync(`${out}/${p.id}/prompt.txt`, R.summaryPrompt(d, files));
    writeFileSync(`${out}/${p.id}/sheet.txt`, `What ${p.name.replace(' (fictional)', '')} would answer if asked (use only what fits the question):\n- ${p.person_sheet.join('\n- ')}\n`);
    writeFileSync(`${out}/${p.id}/direction.json`, JSON.stringify(d));
    log(`${p.id} ${p.name}: top ${r.top.map((c) => `${r.strengths[c].place}.${c}`).join(' ')} (meant ${p.intended.top.join(' ')})`
      + ` flags ${r.flags.join(',') || 'none'} | CV ${files.cv ? files.cv.words : 0} words${files.linkedin ? `, LinkedIn ${files.linkedin.words}` : ''}`);
  }
  console.warn = warn;
}

if (mode === 'read') {
  const all = [];
  for (const p of people) {
    const replyFile = `${out}/${p.id}/reply.txt`;
    if (!existsSync(replyFile)) { console.log(`${p.id}: no reply.txt yet`); continue; }
    const d0 = JSON.parse(readFileSync(`${out}/${p.id}/direction.json`, 'utf8'));
    const got = R.readReply(readFileSync(replyFile, 'utf8'), { expect: 'summary', direction: d0, at: AT });
    if (!got.ok) { console.log(`${p.id}: NOT READ: ${got.message}`); all.push({ id: p.id, ok: false, message: got.message }); continue; }
    const d = R.withSummary(d0, got.data);
    const r = R.strengthResults(d);
    const review = R.cvReview(r);
    const lines = [
      `# ${p.name}`,
      '',
      `Left out by the reader: ${JSON.stringify(got.dropped || {})}`,
      '',
      '## How you see yourself',
      ...r.top.map((x) => `${x.place}. ${x.name} (${R.scoreText(x.score)})${x.about && x.about.life ? `\n   - In your life: ${x.about.life}\n   - Why it helps: ${x.about.good || ''}\n   - When it can play against you: ${x.about.watch || ''}` : ''}`),
      '',
      '## Your CV and you',
      review.join(' '),
      '',
      '### In you, not in your CV',
      ...r.cv.missing.map((x) => `- ${x.name}${x.place ? ` (number ${x.place})` : ''}: ${x.why}`),
      '',
      "### Your CV says this, and you don't",
      ...r.cv.says.map((x) => `- ${x.name} (number ${x.place}): ${x.line}`),
      '',
      '### Your LinkedIn shows this, and your CV does not',
      ...r.cv.linkedin.map((x) => `- ${x.name} (number ${x.place}): ${x.line}`),
      '',
      '### Your work and your strengths',
      ...r.cv.fields.map((f) => `- ${f.text}: usually rewards ${f.rewards.map((x) => `${x.name} (number ${x.place})`).join(', ')}. Assumption: ${f.assumption.replace(/\.+$/, '')}. ${f.fits} in the top${f.fit ? `, AI fit: ${f.fit}` : ''}${f.apart ? ' (pulls apart)' : ''}.`),
      '',
      '### Skills',
      ...r.cv.hard.map((h) => `- Hard: ${h.skill} (${h.name}): ${h.line}`),
      ...r.cv.soft.map((h) => `- Soft: ${h.skill} (${h.name}): ${h.line}`),
      '',
      '## What your AI sees',
      r.paragraph,
      r.personality,
      '',
      '### Questions your AI asked',
      ...r.asked.map((x) => `- ${x.q} / You said: ${x.a}`),
      '',
      '### What you asked your AI',
      ...r.answered.map((x) => `- ${x.q} / Your AI said: ${x.a}`),
    ];
    writeFileSync(`${out}/${p.id}/review.md`, `${lines.join('\n')}\n`);
    const res = {
      id: p.id, ok: true, dropped: got.dropped, top: r.top.map((x) => x.code), missing: r.cv.missing.map((x) => x.code),
      says: r.cv.says.map((x) => x.code), linkedin: r.cv.linkedin.map((x) => x.code), answered: r.answered.length, fields: r.cv.fields.map((f) => ({ text: f.text, apart: f.apart, fits: f.fits })),
      asked: r.asked.length, paragraphWords: words(r.paragraph), review,
      longest: Math.max(0, ...[...r.cv.missing.map((x) => x.why), ...r.cv.says.map((x) => x.line), ...r.cv.fields.map((f) => f.assumption)].map(words)),
    };
    writeFileSync(`${out}/${p.id}/result.json`, JSON.stringify(res, null, 2));
    all.push(res);
    console.log(`${p.id}: read. missing ${res.missing.join(',') || '-'} | says ${res.says.join(',') || '-'} | fields ${res.fields.map((f) => `${f.text}${f.apart ? ' (apart)' : ''}`).join('; ') || '-'} | asked ${res.asked} | paragraph ${res.paragraphWords} words`);
  }
  // Tailored: no two people should get the same review.
  const seen = new Map();
  all.filter((x) => x.ok).forEach((x) => { const k = JSON.stringify([x.missing, x.says]); if (seen.has(k)) console.log(`SAME review for ${seen.get(k)} and ${x.id}`); seen.set(k, x.id); });
  writeFileSync(`${out}/summary.json`, JSON.stringify(all, null, 2));
}
