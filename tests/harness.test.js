// v2.8: the harness for "your own Claude" (Life Planning, top-down). See PLAN.md, "The harness".
// Three made-up people (tests/fixtures/personas) and answers from "their Claude", good and broken.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import {
  readReply, readBlock, parseFrom, cleanText, verifyQuote, withSummary, strengthSummary, nowView, nowExtra,
  summaryPrompt, directionPrompt, worldPrompt, mergeDirection, strengthResult, latestStory, strengthsISee, summaryEvidence,
  ESTIMATE_NOTICE, PASTE_AGAIN, PROMPT_INPUTS, FUTURE_KINDS, FUTURE_WORDS, SUMMARY_MIN, SUMMARY_MAX,
  STRENGTH_NAMES, STORY_KINDS, SOURCE_CODES, summaryStale, strengthResults, STRENGTH_MEANINGS,
  assessment, shareText, futureWords, wordCount, FIT_WORDS, MARKET_NOTICE, cvReview, scoreText, directionStale,
} from '../js/rules.js';

const ROOT = new URL('../', import.meta.url);
const P = new URL('fixtures/personas/', import.meta.url);
const read = (u) => readFileSync(u, 'utf8');
const persona = (f) => JSON.parse(read(new URL(`${f}.json`, P)));
const reply = (f) => read(new URL(`replies/${f}.txt`, P));
const PEOPLE = { a: persona('a-coherent'), b: persona('b-peru'), c: persona('c-cv-hides') };
const AT = '2026-12-08T10:00:00.000Z';
// Words that must never appear (his own names, places, employers): kept only on his machine, never in git.
const PRIVATE_FILE = new URL('fixtures/.private-words', import.meta.url);
const PRIVATE_WORDS = existsSync(PRIVATE_FILE) ? read(PRIVATE_FILE).split('\n').map((w) => w.trim().toLowerCase()).filter(Boolean) : [];
const noPrivate = (text, what) => PRIVATE_WORDS.forEach((w) => assert.ok(!String(text).toLowerCase().includes(w), `${what}: has a private word`));
const ask = (who, file, expect) => readReply(reply(`${who}-${file}`), { expect, direction: PEOPLE[who].direction, at: AT });

// Each person after the three answers came back, the way the app will keep them.
function filled(who) {
  const p = PEOPLE[who];
  let d = withSummary(p.direction, ask(who, 'summary-good').data);
  d = { ...d, analysis: ask(who, 'direction-good').data, world: ask(who, 'world-good').data };
  return d;
}

// ---------- The parsers read the good answers and turn down the broken ones ----------

test('every good answer is read, for every person and every step', () => {
  ['a', 'b', 'c'].forEach((who) => ['summary', 'direction', 'world'].forEach((kind) => {
    const r = ask(who, `${kind}-good`, kind);
    assert.equal(r.ok, true, `${who} ${kind}: ${r.message}`);
    assert.equal(r.kind, kind);
    assert.equal(r.dropped, 0, `${who} ${kind} dropped a good line`);
    assert.equal(r.elsewhere, false);
    assert.equal(r.data.estimate, true);
    assert.equal(r.data.at, AT);
    assert.deepEqual(r.data.inputs, PROMPT_INPUTS[kind]);
  }));
});

test('broken answers are turned down with a kind message, and bring no data', () => {
  const broken = {
    'a-summary-broken-chatty': PASTE_AGAIN,
    'a-direction-broken-nohorizon': 'In 3 to 6 months',
    'a-world-broken-noverdict': 'Verdict',
    'b-summary-broken-badnames': 'About lines',
    'b-direction-broken-cut': 'The end of this answer is missing',
    'b-world-broken-nonow': 'Now',
    'c-direction-broken-empty': PASTE_AGAIN,
    'c-world-broken-nosector': 'Sector',
  };
  Object.entries(broken).forEach(([file, says]) => {
    const who = file[0];
    const r = readReply(reply(file), { direction: PEOPLE[who].direction, at: AT });
    assert.equal(r.ok, false, `${file} should be turned down`);
    assert.equal(r.data, undefined, `${file} must not bring data`);
    assert.ok(r.message.includes(says), `${file}: ${r.message}`);
    assert.ok(/paste (it|its new answer) here/.test(r.message), `${file}: the message says what to paste`);
    assert.match(r.fix, /=== PERSONAL IO START/, `${file}: a note for his Claude, in case pasting again does not help`);
    assert.ok(!/[\u2014\u2015]/.test(r.message + r.fix));
  });
  assert.equal(readReply('   ').message, 'Paste the answer from your AI first.');
});

test('each person has at least one good and one broken answer', () => {
  const files = readdirSync(new URL('replies/', P));
  ['a', 'b', 'c'].forEach((who) => {
    assert.ok(files.some((f) => f.startsWith(`${who}-`) && f.includes('-good')), `${who} good`);
    assert.ok(files.some((f) => f.startsWith(`${who}-`) && f.includes('-broken')), `${who} broken`);
  });
});

test('bullets, bold, numbers, code fences, any case and wrapped lines are fine', () => {
  const r = ask('a', 'summary-markdown', 'summary');
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.cvItems.map((i) => i.code), ['CUR', 'PEV']);
  assert.match(r.data.paragraph, /tools that help patients and the nurses around you\.$/); // a wrapped line joined
  assert.deepEqual(r.data.about.CUR.from, ['quiz', 'cv']); // "(from: quiz, cv)" counts
  assert.deepEqual(r.data.storyStrengths.map((s) => s.kind), ['flow']); // "from: story flow"
});

test('an answer without the marks is still read when its lines are clear', () => {
  const r = ask('b', 'direction-nomarkers', 'direction');
  assert.equal(r.ok, true, r.message);
  assert.equal(r.data.ultimate.text, "Help small businesses like my family's use AI");
});

test('an answer pasted in the wrong box is read, and says where it went', () => {
  const r = ask('c', 'direction-good', 'summary');
  assert.equal(r.ok, true);
  assert.equal(r.kind, 'direction');
  assert.equal(r.elsewhere, true);
  assert.match(r.note, /"Find my direction"/);
});

test('when there are two blocks, the last one counts', () => {
  const text = `${reply('a-direction-good').replace('Lead a public health data team that helps patients get seen sooner', 'An early draft')}\nOne more try:\n${reply('a-direction-good')}`;
  const r = readReply(text, { at: AT });
  assert.equal(r.data.ultimate.text, 'Lead a public health data team that helps patients get seen sooner');
});

// ---------- Nothing invented: every line points to an input ----------

test('lines with no source are left out and counted, never filled in', () => {
  const r = ask('a', 'direction-nofrom', 'direction');
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 2);
  assert.match(r.note, /2 lines were left out because they could not be checked against what you wrote/);
  assert.equal(r.data.connections.length, 1);
  assert.equal(r.data.open.length, 0);
  r.data.connections.forEach((c) => assert.ok(c.from.length));
});

test('a quote that is not in the story is left out', () => {
  const r = ask('c', 'summary-broken-fakequote', 'summary');
  assert.equal(r.ok, true);
  assert.equal(r.dropped, 1);
  assert.deepEqual(r.data.storyStrengths.map((s) => s.code), ['HUM']);
});

test('every line that came back keeps where it came from', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const s = ask(who, 'summary-good').data;
    Object.values(s.about).forEach((x) => assert.ok(x.from.length && x.from.every((c) => SOURCE_CODES.includes(c))));
    s.storyStrengths.forEach((x) => assert.ok(verifyQuote(PEOPLE[who].direction.stories.find((st) => st.kind === x.kind).text, x.quote)));
    const d = ask(who, 'direction-good').data;
    [...d.connections, ...d.open, ...d.resolved, d.ultimate].forEach((x) => assert.ok(x.from.length && x.from.every((c) => PROMPT_INPUTS.direction.includes(c))));
    Object.values(d.horizons).forEach((x) => assert.ok(x.from.length));
    const w = ask(who, 'world-good').data;
    assert.ok(w.facts.length && w.verdict && w.apply.length && w.cvChanges.length, `${who}: the quick look and the assessment`);
    assert.deepEqual(Object.keys(w.fits).sort(), ['m6', 'y10', 'y3'], `${who}: a fit for each horizon`);
    Object.values(w.fits).forEach((f) => assert.ok(['yes', 'partly', 'notyet'].includes(f.word) && f.why.length > 10, who));
    w.goals.forEach((g) => assert.ok(g.from.length && g.from.every((c) => PROMPT_INPUTS.world.includes(c))));
  });
});

test('steps longer than 15 minutes are not kept as micro-steps', () => {
  const a = ask('a', 'world-good').data;
  assert.equal(a.stepsOut, 1);
  assert.deepEqual(a.week[0].steps.map((s) => s.min), [10, 5]);
  a.week.forEach((w) => w.steps.forEach((s) => assert.ok(s.min >= 1 && s.min <= 15)));
  assert.equal(ask('c', 'world-good').data.stepsOut, 1);
});

test('verifyQuote: word for word, ignoring case, accents and punctuation', () => {
  const story = 'I kept asking why the numbers did not match, and every answer opened a new question.';
  assert.equal(verifyQuote(story, '"I kept asking why the numbers did not match"'), true);
  assert.equal(verifyQuote(story, 'i KEPT asking why'), true);
  assert.equal(verifyQuote(story, 'kept asking ... opened a new question'), true);
  assert.equal(verifyQuote(story, 'opened a new question ... kept asking'), false); // out of order
  assert.equal(verifyQuote(story, 'kept asking'), false); // too short to prove anything
  assert.equal(verifyQuote(story, 'I asked why the numbers were wrong'), false);
  assert.equal(verifyQuote(story, 'ask why the'), false); // a word cut in half is not the word
  assert.equal(verifyQuote('Mi hermano terminó el año.', 'hermano termino el ano'), true);
  assert.equal(verifyQuote('', 'anything at all here'), false);
});

test('parseFrom understands the ways a source is written', () => {
  assert.deepEqual(parseFrom('quiz, story:best, cv'), ['quiz', 'story:best', 'cv']);
  assert.deepEqual(parseFrom('questionnaire and my CV'), ['quiz', 'cv']);
  assert.deepEqual(parseFrom('story flow; stories'), ['story:flow', 'story']);
  assert.deepEqual(parseFrom('5 to 10 years, short term, the chat'), ['y10', 'm6', 'chat']);
  assert.deepEqual(parseFrom('my stories/the questionnaire & CV'), ['story', 'quiz', 'cv']);
  assert.deepEqual(parseFrom('y10, chat, web, made up'), ['y10', 'chat', 'web']);
  assert.deepEqual(parseFrom(''), []);
});

// ---------- The summary: 3 to 7, by sources, then by the questionnaire's score (v2.11) ----------

test('the summary shows 3 to 7 strengths for every person', () => {
  ['a', 'b', 'c'].forEach((who) => {
    [PEOPLE[who].direction, filled(who)].forEach((d) => {
      const s = strengthSummary(d);
      assert.equal(s.ready, true);
      assert.ok(s.list.length >= SUMMARY_MIN && s.list.length <= SUMMARY_MAX, `${who}: ${s.list.length}`);
    });
  });
});

test('after the summary, each person gets the expected strengths in the expected order', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const s = strengthSummary(filled(who));
    assert.deepEqual(s.list.map((x) => x.name), PEOPLE[who].expect.summary, who);
    s.list.forEach((x) => assert.ok(x.sources.length >= 1));
  });
});

test('order: more sources first, equal ones by score (a shared place A to Z), never by the alphabet alone', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const d = filled(who);
    const s = strengthSummary(d);
    const place = (c) => strengthResult(d).strengths[c].place || 99;
    for (let i = 1; i < s.list.length; i++) {
      const [x, y] = [s.list[i - 1], s.list[i]];
      assert.ok(x.sources.length > y.sources.length || (x.sources.length === y.sources.length
        && (place(x.code) < place(y.code) || (place(x.code) === place(y.code) && x.name.localeCompare(y.name) < 0))), `${who}: ${x.name} before ${y.name}`);
    }
  });
  const d = filled('a');
  const s = strengthSummary(d);
  // Kindness has the questionnaire and a story but no CV line: it comes after the ones with all three.
  assert.equal(s.list[s.list.length - 1].code, 'KIN');
  assert.ok(!JSON.stringify(s).match(/"score"/), 'no score in the summary');
});

test('never more than 7, and fewer than 3 is filled from the core list', () => {
  const d = structuredClone(PEOPLE.a.direction);
  // Every strength is on the CV and in his own picks: many with 2+ sources, the cap holds.
  d.cv = { at: AT, items: Object.keys(STRENGTH_NAMES).map((code) => ({ code, side: 'strength', why: 'x' })) };
  d.stories.forEach((st) => { if (['best', 'flow', 'help'].includes(st.kind)) st.tags = Object.keys(STRENGTH_NAMES); });
  assert.equal(strengthSummary(d).list.length, SUMMARY_MAX);
  // No stories, no CV: only the questionnaire, so the core list fills in to 3, A to Z.
  const bare = { ...structuredClone(PEOPLE.a.direction), stories: [], cv: null };
  const s = strengthSummary(bare);
  assert.deepEqual(s.list.map((x) => x.name), ['Curiosity', 'Kindness', 'Love of Learning']);
});

test('the estimate notice is always there, word for word, ready or not', () => {
  assert.equal(ESTIMATE_NOTICE, "This is an estimate. AI can be wrong. It is also your own view of yourself, so other people's view is missing. Still, this is where you can start working from.");
  assert.equal(strengthSummary(undefined).notice, ESTIMATE_NOTICE);
  assert.equal(strengthSummary({}).notice, ESTIMATE_NOTICE);
  ['a', 'b', 'c'].forEach((who) => {
    assert.equal(strengthSummary(PEOPLE[who].direction).notice, ESTIMATE_NOTICE);
    assert.equal(strengthSummary(filled(who)).notice, ESTIMATE_NOTICE);
  });
});

test('person c: "your CV does not show" comes out for the strengths her CV hides', () => {
  const s = strengthSummary(filled('c'));
  assert.deepEqual(s.cvGaps.map((g) => g.name), PEOPLE.c.expect.cvGaps);
  assert.match(s.cvGaps.find((g) => g.code === 'ORI').detail, /plays, puppets and comics/);
  assert.equal(strengthSummary(filled('a')).cvGaps.map((g) => g.name).join(), PEOPLE.a.expect.cvGaps.join());
  // No CV read yet: nothing is said about the CV.
  assert.deepEqual(strengthSummary(PEOPLE.c.direction).cvGaps, []);
});

test('a summary made without a CV keeps the older CV lines', () => {
  const d = { ...PEOPLE.a.direction, cv: { at: '2026-12-05T10:00:00.000Z', items: [{ code: 'CUR', side: 'strength', why: 'old line' }] } };
  const r = readReply('=== PERSONAL IO START: SUMMARY ===\nCV: none\nParagraph: Short.\nAbout: Curiosity | what: x | life: y | good: z | watch: w | from: quiz\n=== PERSONAL IO END ===', { direction: d, at: AT });
  assert.equal(r.ok, true);
  assert.equal(r.data.cvRead, false);
  const after = withSummary(d, r.data);
  assert.equal(after.cv.items[0].why, 'old line');
  assert.equal(after.summary.paragraph, 'Short.');
});

// ---------- Each prompt carries only what its step needs ----------

const storyText = (who, kind) => PEOPLE[who].direction.stories.find((s) => s.kind === kind).text;
const piece = (s) => s.slice(0, 60);

test('prompt 1 (summary): core list, strength stories, his tags; nothing about the future or the present', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const text = summaryPrompt(PEOPLE[who].direction);
    STORY_KINDS.forEach((k) => assert.ok(text.includes(piece(storyText(who, k.kind))), `${who} ${k.kind}`));
    strengthResult(PEOPLE[who].direction).top.forEach((c) => assert.ok(text.includes(STRENGTH_NAMES[c])));
    FUTURE_KINDS.forEach((k) => assert.ok(!text.includes(piece(storyText(who, k.kind))), `${who} ${k.kind} must stay out`));
    nowExtra(PEOPLE[who].direction).forEach((x) => assert.ok(!text.includes(x.text)));
    assert.ok(!/\b[1-5]\.\d{1,2}\b/.test(text), 'no scores');
    assert.ok(!/(Very|Less|Rarely) characteristic\b|\bModerate\b/.test(text), 'no level words');
    assert.match(text, /=== PERSONAL IO START: SUMMARY ===/);
    assert.match(text, /\nMy CV \(I paste it or attach it here; if nothing is here, there is no CV\):\n$/);
    // v2.11: how he sees himself, highest first, with the places (a shared number is a tie).
    const r = strengthResult(PEOPLE[who].direction);
    assert.ok(text.includes(`Top: ${r.top.map((c) => `${r.strengths[c].place}. ${STRENGTH_NAMES[c]}`).join(', ')}`));
    assert.ok(text.includes('All 24, from most to least like me: 1. '));
    assert.match(text, /Field: /);
    assert.match(text, /Asked: /);
    assert.match(text, /100 words at most/);
  });
});

test('prompt 1 with his files: the CV and LinkedIn text go at the end; no file, no CV text', () => {
  const d = PEOPLE.a.direction;
  const text = summaryPrompt(d, { cv: { name: 'cv.pdf', text: 'Nurse lead, St Mary 2019 to 2024 \u2014 reduced waiting list' }, linkedin: { name: 'Profile.pdf', text: 'About: I love data' } });
  assert.match(text, /My CV \(read from my file cv\.pdf\):\nNurse lead, St Mary 2019 to 2024, reduced waiting list\n/);
  assert.match(text, /My LinkedIn profile:\nAbout: I love data\n$/);
  assert.match(text, /my LinkedIn and my answers/);
  assert.ok(!/\u2014/.test(text), 'no em dash from a file either');
  const none = summaryPrompt(d, { cv: { name: 'x', text: '   ' } });
  assert.ok(!none.includes('read from my file'));
});

test('prompt 2 (direction): where he is and the three future stories; no strengths, no CV lines', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const d = withSummary(PEOPLE[who].direction, ask(who, 'summary-good').data);
    const text = directionPrompt(d);
    FUTURE_KINDS.forEach((k) => assert.ok(text.includes(piece(storyText(who, k.kind))), `${who} ${k.kind}`));
    STORY_KINDS.forEach((k) => assert.ok(!text.includes(piece(storyText(who, k.kind))), `${who} ${k.kind} must stay out`));
    nowView(d).forEach((f) => assert.ok(text.includes(f.text)));
    nowExtra(d).forEach((x) => assert.ok(text.includes(x.text)));
    d.cv.items.forEach((i) => assert.ok(!text.includes(i.why), `CV line must stay out: ${i.why}`));
    assert.ok(!/core strengths|Strength:/.test(text));
    assert.match(text, /\(from my CV\)/);
    assert.match(text, /at most 5 rounds/);
    assert.match(text, /=== PERSONAL IO START: DIRECTION ===/);
  });
});

test('prompt 3 (quick look): strengths summary, present, horizons, ultimate goal, what is open, goal titles; no stories, no CV lines', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const d = filled(who);
    const text = worldPrompt(d, PEOPLE[who].goals);
    strengthSummary(d).list.forEach((x) => assert.ok(text.includes(x.name)));
    assert.ok(text.includes(d.analysis.ultimate.text));
    ['y10', 'y3', 'm6'].forEach((k) => assert.ok(text.includes(d.analysis.horizons[k].text)));
    PEOPLE[who].goals.filter((g) => g.id !== 'life').forEach((g) => assert.ok(text.includes(g.title)));
    assert.ok(!text.includes('Keep life running'));
    [...STORY_KINDS, ...FUTURE_KINDS].forEach((k) => assert.ok(!text.includes(piece(storyText(who, k.kind))), `${who} ${k.kind} must stay out`));
    d.cv.items.forEach((i) => assert.ok(!text.includes(i.why), `CV line must stay out: ${i.why}`));
    nowExtra(d).forEach((x) => assert.ok(!text.includes(x.text)));
    assert.ok(!text.includes(d.summary.paragraph));
    assert.match(text, /Use what you already know about the job market/);
    assert.match(text, /Fits: 5 to 10 years/);
    assert.match(text, /Verdict:/);
    assert.match(text, /My CV \(optional/);
    d.analysis.open.forEach((o) => assert.ok(text.includes(o.text), 'what is still open goes to the assessment'));
    strengthResults(d).cv.missing.forEach((x) => assert.ok(text.includes(x.name), 'what the CV does not show yet'));
    noPrivate(text, `${who} world prompt`);
    assert.match(text, /ask me about it first/);
    assert.match(text, /Keep the words before each colon in English/);
    assert.match(text, /=== PERSONAL IO START: WORLD ===/);
  });
});

test('person b: the prompt asks for the gap, and the answer keeps it open between 5 to 10 years and 3 to 6 months', () => {
  const text = directionPrompt(PEOPLE.b.direction);
  assert.match(text, /Is there something you are not saying\?/);
  assert.ok(text.includes('Anthropic'));
  const d = ask('b', 'direction-good').data;
  const gap = d.open.find((o) => PEOPLE.b.expect.openFrom.every((c) => o.from.includes(c)));
  assert.ok(gap, 'an open dissonance between the long term and the next months');
  assert.match(gap.text, /Anthropic/);
  assert.ok(gap.text.endsWith('?'));
});

test('a missing story goes to his Claude as a question, never filled in', () => {
  const d = structuredClone(PEOPLE.b.direction);
  d.stories = d.stories.filter((s) => s.kind !== 'y3');
  const text = directionPrompt(d);
  assert.match(text, /In 2 to 3 years \(y3\):\n\(not told yet\)/);
  assert.match(text, /If something is "\(not told yet\)", ask me about it\. Never fill it in yourself\./);
});

// ---------- No em dashes, and no real people in the fixtures ----------

test('no app text has an em dash', () => {
  const files = [
    ...readdirSync(new URL('js/', ROOT)).filter((f) => f.endsWith('.js')).map((f) => `js/${f}`),
    ...readdirSync(new URL('css/', ROOT)).filter((f) => f.endsWith('.css')).map((f) => `css/${f}`),
    'index.html', 'sw.js', 'manifest.webmanifest',
  ];
  files.forEach((f) => assert.ok(!/[\u2014\u2015]/.test(read(new URL(f, ROOT))), `em dash in ${f}`));
  // What the app copies out, and what it keeps from his Claude, has none either.
  ['a', 'b', 'c'].forEach((who) => {
    const d = filled(who);
    [summaryPrompt(d), directionPrompt(d), worldPrompt(d, PEOPLE[who].goals), JSON.stringify(d.summary), JSON.stringify(d.analysis), JSON.stringify(d.world)]
      .forEach((t) => assert.ok(!/[\u2014\u2015]/.test(t), who));
  });
  assert.equal(cleanText('you keep going \u2014 and you do it with people'), 'you keep going, and you do it with people');
});

test('the fixtures are made up: marked fictional, no emails, phone numbers or private words', () => {
  const dir = new URL('fixtures/', import.meta.url);
  const files = [];
  const walk = (u) => readdirSync(u, { withFileTypes: true }).forEach((e) => {
    if (e.name.startsWith('.')) return;
    // PDF and Word files are binary: their text is the cv_text of the person's JSON, checked there.
    if (e.isDirectory()) walk(new URL(`${e.name}/`, u)); else if (!/\.(pdf|docx)$/i.test(e.name)) files.push(new URL(e.name, u));
  });
  walk(dir);
  // Words that must never appear (his own names, places, employers): kept only on his machine, never in git.
  const privateFile = new URL('.private-words', dir);
  const privateWords = existsSync(privateFile) ? read(privateFile).split('\n').map((w) => w.trim().toLowerCase()).filter(Boolean) : [];
  files.forEach((u) => {
    const text = read(u);
    const name = u.pathname.split('/').slice(-2).join('/');
    const emails = text.match(/[\w.+-]+@[\w-]+\.[\w.]+/g) || [];
    emails.forEach((e) => assert.match(e, /@example\.(com|org)$/, `${name}: email ${e}`));
    assert.ok(!/\+\d{1,3}[\s.-]?\(?\d{2,4}\)?[\s.-]?\d{3}/.test(text), `${name}: phone number`);
    assert.ok(!/\b\d{3}[\s.-]\d{3}[\s.-]\d{3,4}\b/.test(text), `${name}: phone number`);
    assert.ok(!/linkedin\.com\/in\//i.test(text), `${name}: a profile link`);
    privateWords.forEach((w) => assert.ok(!text.toLowerCase().includes(w), `${name}: has a private word`));
  });
  Object.values(PEOPLE).forEach((p) => {
    assert.equal(p.fictional, true);
    assert.match(p.name, /\(fictional\)/);
    assert.match(p.cv, /\(fictional\)/);
  });
});

test('the fixtures follow the rules of the app: future stories of 150 to 1000 words, short prompts', () => {
  Object.values(PEOPLE).forEach((p) => FUTURE_KINDS.forEach((k) => {
    const n = p.direction.stories.find((s) => s.kind === k.kind).text.trim().split(/\s+/).length;
    assert.ok(n >= FUTURE_WORDS.min && n <= FUTURE_WORDS.max, `${p.name} ${k.kind}: ${n} words`);
  }));
  FUTURE_KINDS.forEach((k) => assert.ok(k.title.split(/\s+/).length < 50));
  assert.equal(strengthResult(PEOPLE.a.direction).flags.length, 0);
});

// ---------- Two devices: what came back from his Claude is never lost in a sync ----------

test('mergeDirection keeps the newest answers, his "where I am now" and anything it does not know', () => {
  const base = PEOPLE.a.direction;
  const s1 = ask('a', 'summary-good').data;
  const local = { ...withSummary(base, { ...s1, at: '2026-12-08T09:00:00.000Z' }), analysis: { at: '2026-12-08T11:00:00.000Z', ultimate: { text: 'L' } }, later: { x: 1 } };
  const remote = {
    ...withSummary(base, { ...s1, at: '2026-12-08T10:00:00.000Z', paragraph: 'Remote paragraph.' }),
    world: { at: '2026-12-08T12:00:00.000Z', sector: 'R' },
    now: { ...base.now, doing: 'Remote doing', upd: '2026-12-08T13:00:00.000Z', extra: [{ id: 'rx', text: 'Remote note', at: '2026-12-08T13:00:00.000Z' }] },
  };
  const m = mergeDirection(base, local, remote, true);
  assert.equal(m.summary.paragraph, 'Remote paragraph.'); // newer paste
  assert.equal(m.analysis.ultimate.text, 'L'); // only here
  assert.equal(m.world.sector, 'R'); // only there
  assert.equal(m.now.doing, 'Remote doing'); // his newer edit
  assert.deepEqual(m.now.extra.map((x) => x.id).sort(), ['ax1', 'rx']); // notes from both
  assert.deepEqual(m.later, { x: 1 }); // a field from a newer version is kept
  // Old data without any of it still joins as before.
  const old = mergeDirection(null, { round: 1, answers: { 1: 3 } }, { round: 1, answers: { 2: 4 } });
  assert.deepEqual(old.answers, { 1: 3, 2: 4 });
  assert.equal(old.summary, undefined);
});

test('readBlock: the parts of a line, and what it ignores', () => {
  const b = readBlock('Hello!\n=== personal io start: world ===\n- **Now:** A fact | source: FRED (test) | date: 2026-10\nnot a key line\n\nstray text\n=== PERSONAL IO END ===\nBye');
  assert.equal(b.kind, 'world');
  assert.equal(b.marked, true);
  assert.equal(b.closed, true);
  assert.equal(b.lines.length, 1);
  assert.deepEqual(b.lines[0].fields, { source: 'FRED (test)', date: '2026-10' });
  assert.deepEqual(b.lines[0].parts, ['A fact not a key line']);
  assert.equal(b.ignored, 1);
});

// ---------- Fixes from the v2.8 review ----------

const block = (kind, lines) => `=== PERSONAL IO START: ${kind} ===\n${lines.join('\n')}\n=== PERSONAL IO END ===`;
const A_TOP = () => strengthResult(PEOPLE.a.direction).top;

test('the prompt pasted back by mistake is not taken as an answer', () => {
  const d = PEOPLE.a.direction;
  [summaryPrompt(d), directionPrompt(d), worldPrompt(d, PEOPLE.a.goals)].forEach((text) => {
    const r = readReply(text, { direction: d, at: AT });
    assert.equal(r.ok, false);
    assert.equal(r.data, undefined);
    assert.match(r.message, /This is the prompt itself/);
  });
});

test('an answer cut before its end is turned down, never half saved', () => {
  const full = reply('a-direction-good');
  const cut = full.slice(0, full.indexOf('=== PERSONAL IO END ==='));
  const r = readReply(cut, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, false);
  assert.match(r.message, /The end of this answer is missing/);
  assert.match(r.fix, /=== PERSONAL IO START: DIRECTION ===/);
});

test('headings and unknown lines are ignored, never glued onto the line before', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    '## Facts',
    'Now: Hospitals hire data roles | source: Example report | date: 2026-10',
    'Note to you: I hope this helps',
    'Week: Test the dashboard | goal: Lead a team | steps:',
    '- Write 3 questions (10 min)',
    '- Send the message (5 min)',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.data.sector, 'Health data');
  assert.ok(!r.data.facts[0].date.includes('hope'));
  assert.deepEqual(r.data.week[0].steps.map((s) => s.min), [10, 5]);
});

test('"CV: none" brings no CV lines, and an unclear CV line counts as none', () => {
  const top = A_TOP().map((c) => STRENGTH_NAMES[c]);
  ['CV: none', 'CV: (none)', 'CV: not included', 'CV: I did not get one'].forEach((cvLine) => {
    const r = readReply(block('SUMMARY', [
      cvLine,
      `Strength: ${top[0]} | Led a project`,
      'Lives in: Somewhere',
      'Paragraph: You learn fast and you keep going.',
      `About: ${top[0]} | what: x | life: y | good: z | watch: w | from: quiz`,
    ]), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(r.ok, true, `${cvLine}: ${r.message}`);
    assert.equal(r.data.cvRead, false, cvLine);
    assert.deepEqual(r.data.cvItems, []);
    assert.deepEqual(r.data.now, {});
    assert.equal(r.dropped, 2, cvLine);
  });
});

test('each source an About line claims is checked against his data', () => {
  const d = PEOPLE.a.direction;
  const top = A_TOP();
  const notTop = Object.keys(STRENGTH_NAMES).find((c) => !top.includes(c));
  const r = readReply(block('SUMMARY', [
    'CV: none',
    'Paragraph: You learn fast.',
    `About: ${STRENGTH_NAMES[top[0]]} | what: x | life: y | good: z | watch: w | from: quiz, cv, mine`,
    `About: ${STRENGTH_NAMES[notTop]} | what: x | life: y | good: z | watch: w | from: quiz`,
    `About: ${STRENGTH_NAMES[top[1]]} | what: x | life: y | good: z | watch: w | source: story:flow`,
  ]), { direction: d, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.about[top[0]].from, ['quiz'], 'no CV and nothing of his own: only the questionnaire holds');
  assert.equal(r.data.about[notTop], undefined, 'not in his core list');
  assert.deepEqual(r.data.about[top[1]].from, ['story:flow'], '"source:" is read like "from:"');
  assert.equal(r.dropped, 1);
});

test('the ultimate goal: with no "from:" it comes from the chat (v2.11); a source that names nothing real leaves it out', () => {
  const text = reply('a-direction-good').replace(/(Ultimate goal: [^|\n]+)\|[^\n]*/, '$1');
  const r = readReply(text, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.ultimate.from, ['chat']);
  const fake = readReply(reply('a-direction-good').replace(/(Ultimate goal: [^|\n]+)\|[^\n]*/, '$1| from: general knowledge'), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(fake.ok, false);
  assert.ok(fake.missing.includes('Ultimate goal'));
  // "from: stories" points to the three stories about the future; "Sources:" and "based on:" are read too.
  ['from: stories', 'sources: my stories and the chat', 'based on: y10 story'].forEach((f) => {
    const x = readReply(reply('a-direction-good').replace(/(Ultimate goal: [^|\n]+)\|[^\n]*/, `$1| ${f}`), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(x.ok, true, `${f}: ${x.message}`);
    assert.ok(x.data.ultimate.from.some((c) => ['y10', 'y3', 'm6'].includes(c)), f);
  });
});

test('v2.11 circle 2: a horizon as a list under its label, Spanish labels, and "(not told yet)" is no answer', () => {
  const base = reply('a-direction-good');
  const listed = base.replace(/^In 5 to 10 years:.*$/m, 'In 5 to 10 years:\n- Lead a regional health data team\n- Mentor two analysts from clinical work');
  const r = readReply(listed, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.match(r.data.horizons.y10.text, /Lead a regional health data team; Mentor two analysts/);
  const es = base.replace(/^In 5 to 10 years:/m, 'En 5 a 10 años:').replace(/^In 2 to 3 years:/m, 'A mediano plazo:').replace(/^In 3 to 6 months:/m, 'En 3 a 6 meses:');
  const r2 = readReply(es, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r2.ok, true, r2.message);
  ['(not told yet)', 'n/a', 'See above.', '(not set yet)', 'TBD', 'Por definir'].forEach((v) => {
    const x = readReply(base.replace(/^In 3 to 6 months:.*$/m, `In 3 to 6 months: ${v}`), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(x.ok, false, v);
    const g = readReply(base.replace(/^Ultimate goal: [^|\n]+/m, `Ultimate goal: ${v} `), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(g.ok, false, `goal ${v}`);
  });
});

test('v2.11 circle 2: emptying a field the CV filled keeps it empty; the answer is out of date when a story changes', () => {
  const d = { summary: { at: AT, cvAt: AT, now: { live: 'Valencia', doing: 'Data analyst' } }, now: { upd: AT, cleared: { live: true } } };
  const v = nowView(d);
  assert.deepEqual(v.map((f) => [f.key, f.text, f.from]), [['live', '', null], ['doing', 'Data analyst', 'cv'], ['before', '', null]]);
  const story = (kind, upd) => ({ id: kind, kind, text: 'x', at: AT, upd });
  const a = { at: '2026-12-09T10:00:00.000Z', ultimate: { text: 'Lead', from: ['chat'] } };
  assert.equal(directionStale({ analysis: a, stories: [story('y10', '2026-12-08T10:00:00.000Z')] }), false);
  assert.equal(directionStale({ analysis: a, stories: [story('y10', '2026-12-10T10:00:00.000Z')] }), true);
  assert.equal(directionStale({ analysis: a, stories: [story('best', '2026-12-10T10:00:00.000Z')] }), false, 'a strength story is circle 1');
  assert.equal(directionStale({ analysis: a, now: { upd: '2026-12-10T10:00:00.000Z' } }), true);
  assert.equal(directionStale({ analysis: { ...a, at: 'not a date' }, now: { upd: AT } }), false);
});

test('micro-steps: minutes and hours are read; a step with no time is left out', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    'Now: Hospitals hire data roles | source: Example report | date: 2026-10',
    'Week: Prepare | goal: Lead a team | steps: Write the list (5-minute); Read the report (1 hour); Plan it (half an hour); Call Ana (2 hrs); Think about it; Send it (15 mins)',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.week[0].steps.map((s) => [s.text, s.min]), [['Write the list', 5], ['Send it', 15]]);
  assert.equal(r.data.stepsOut, 4);
});

test('quick look (Dec 9): a fact with no real source is kept as the AI\'s own knowledge, its fake source is not shown', () => {
  ['n/a', 'none found', 'general knowledge', 'Unknown', 'my own estimate'].forEach((src) => {
    const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
      'Sector: Health data | place: Valencia',
      `Now: A fact | source: ${src} | date: 2026-10`,
      'Now: Another fact | source: Example report | date: 2026-10',
    ]), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(r.ok, true, r.message);
    assert.equal(r.data.facts.length, 2, src);
    assert.equal(r.data.facts[0].source, '', src);
    assert.equal(r.data.facts[1].source, 'Example report', src);
    assert.equal(r.dropped, 0, src);
  });
});

test('recommendations, needs and Spanish keys are read', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Datos de salud | place: Valencia',
    'Now: Hospitals hire data roles | source: Example report | date: 2026-10',
    'Recommendation (niche): Patient flow analytics',
    'Need: 2. Lead a health data team | It is the ultimate goal itself',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.recs, [{ type: 'niche', text: 'Patient flow analytics' }]);
  assert.equal(r.data.needs[0].goal, 'Lead a health data team');
  const s = readReply(block('SUMMARY', [
    'CV: none',
    'Parrafo: Aprendes rapido.',
    `About: ${STRENGTH_NAMES[A_TOP()[0]]} | what: x | life: y | good: z | watch: w | from: quiz`,
    'Personalidad: Curiosa.',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(s.ok, true, s.message);
  assert.equal(s.data.paragraph, 'Aprendes rapido.');
  assert.equal(s.data.personality, 'Curiosa.');
});

test('withSummary: no data changes nothing; a summary without a CV keeps the CV facts read before', () => {
  const d = PEOPLE.c.direction;
  assert.deepEqual(withSummary(d, undefined), { ...d });
  const first = withSummary(d, ask('c', 'summary-good').data);
  assert.equal(first.summary.cvAt, AT);
  const again = readReply(reply('c-summary-good').replace('CV: read', 'CV: none'), { direction: first, at: '2026-12-09T10:00:00.000Z' });
  assert.equal(again.ok, true, again.message);
  const second = withSummary(first, again.data);
  assert.equal(second.summary.at, '2026-12-09T10:00:00.000Z');
  assert.equal(second.summary.cvAt, AT);
  assert.equal(second.summary.now.live, first.summary.now.live);
  assert.deepEqual(second.summary.hard, first.summary.hard);
  assert.deepEqual(second.cv, first.cv);
  assert.deepEqual(strengthSummary(second).cvGaps.map((g) => g.name), PEOPLE.c.expect.cvGaps);
});

test('the summary: his own pick is in, hard skills only for listed strengths, no CV gaps once the CV is cleared', () => {
  const d = filled('c');
  const top = strengthResult(d).top;
  const extra = Object.keys(STRENGTH_NAMES).find((c) => !top.includes(c) && !strengthResult(d).bottom.includes(c));
  const mine = { ...d, mine: [{ id: 'm1', code: extra, side: 'strength', why: 'I keep going', at: AT, upd: AT }] };
  assert.ok(strengthSummary(mine).list.some((x) => x.code === extra), 'a strength he added himself is shown');
  const s = strengthSummary(d);
  s.hard.forEach((h) => assert.ok(s.list.some((x) => x.code === h.code)));
  const odd = { ...d, summary: { ...d.summary, hard: [...d.summary.hard, { skill: 'Juggling', code: extra, line: 'x' }] } };
  assert.ok(!strengthSummary(odd).hard.some((h) => h.skill === 'Juggling'));
  assert.deepEqual(strengthSummary({ ...d, cv: { at: AT, items: [] } }).cvGaps, []);
});

test('one story per kind: the newest, the same on every screen and in the prompt', () => {
  const d = PEOPLE.a.direction;
  const best = latestStory(d.stories, 'best');
  const newer = { ...best, id: 'dup', text: 'A newer best story, told again on the phone, about the night shift.', tags: [], at: '2026-12-07T10:00:00.000Z', upd: '2026-12-07T10:00:00.000Z' };
  const two = { ...d, stories: [newer, ...d.stories] };
  assert.equal(latestStory(two.stories, 'best').id, 'dup');
  assert.equal(latestStory([...d.stories, newer], 'best').id, 'dup');
  assert.ok(summaryPrompt(two).includes(newer.text));
  assert.ok(!summaryPrompt(two).includes(best.text));
  const seen = strengthsISee(two).strengths.flatMap((x) => x.stories.map((st) => st.id));
  assert.ok(!seen.includes(best.id));
  assert.equal(latestStory(undefined, 'best'), null);
});

test('mergeDirection: "where I am now" joins field by field, and a tie goes to the newer copy', () => {
  const base = { round: 1, now: { live: 'Lima', doing: 'Shop', before: '', upd: '2026-12-01T00:00:00.000Z' } };
  const local = { round: 1, now: { live: 'Arequipa', doing: 'Shop', before: '', upd: '2026-12-02T00:00:00.000Z' } };
  const remote = { round: 1, now: { live: 'Lima', doing: 'Sales lead', before: '', upd: '2026-12-03T00:00:00.000Z' } };
  const m = mergeDirection(base, local, remote, true);
  assert.equal(m.now.live, 'Arequipa', 'changed only here, kept');
  assert.equal(m.now.doing, 'Sales lead', 'changed only there, kept');
  assert.equal(m.now.upd, '2026-12-03T00:00:00.000Z');
  const both = mergeDirection(base, { round: 1, now: { ...local.now, doing: 'Owner' } }, remote, true);
  assert.equal(both.now.doing, 'Sales lead', 'both changed: the later change wins');
  const sameAt = '2026-12-05T00:00:00.000Z';
  const l = { round: 1, summary: { at: sameAt, paragraph: 'here' } };
  const r = { round: 1, summary: { at: sameAt, paragraph: 'there' } };
  assert.equal(mergeDirection(null, l, r, true).summary.paragraph, 'here');
  assert.equal(mergeDirection(null, l, r, false).summary.paragraph, 'there');
});

test('the prompts keep the keys in English, carry no private words, and the direction step can cite the CV', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const d = filled(who);
    [summaryPrompt(d), directionPrompt(d), worldPrompt(d, PEOPLE[who].goals)].forEach((text, i) => {
      assert.match(text, /Keep the words before each colon in English/, `${who} prompt ${i + 1}`);
      noPrivate(text, `${who} prompt ${i + 1}`);
    });
  });
  assert.ok(PROMPT_INPUTS.direction.includes('cv'));
  assert.match(directionPrompt(filled('a')), /from: <now, cv, extra/);
});

// ---------- Fixes from the second review ----------

test('"CV: read" in other words, also in Spanish, counts as read', () => {
  const top = STRENGTH_NAMES[A_TOP()[0]];
  const ans = (cv) => readReply(block('SUMMARY', [
    `CV: ${cv}`, `Strength: ${top} | Led a project`, 'Paragraph: You learn fast.',
    `About: ${top} | what: x | life: y | good: z | watch: w | from: quiz`,
  ]), { direction: PEOPLE.a.direction, at: AT }).data;
  ['read', 'Read.', 'I read it', 'CV read', 'Yes', 'leído', 'sí', 'recibido', 'Pasted below'].forEach((v) => {
    assert.equal(ans(v).cvRead, true, v);
    assert.equal(ans(v).cvItems.length, 1, v);
  });
  ['none', 'No', 'sin CV', 'no lo recibí', 'not read', 'I did not get it'].forEach((v) => assert.equal(ans(v).cvRead, false, v));
});

test('real sources are kept, empty ones are not shown as a source, a link in <...> is a link', () => {
  const facts = (src) => readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    `Now: A fact | source: ${src} | date: 2026-10`,
    'Now: Another fact | source: Example report | date: 2026-10',
  ]), { direction: PEOPLE.a.direction, at: AT }).data.facts;
  ['Personal Consumption Expenditures (FRED)', 'Personal Income and Outlays, BEA', 'General Social Survey', 'Estimates of the BLS', 'National Accounts, INE'].forEach((s) => assert.equal(facts(s).length, 2, s));
  ['N.A.', 'NA', 'TBD', 'unverified', 'no reliable source', 'None', 'my estimate', 'from my training data'].forEach((s) => assert.equal(facts(s)[0].source, '', s));
  assert.equal(facts('<https://fred.stlouisfed.org/series/PCE>')[0].source, 'https://fred.stlouisfed.org/series/PCE');
});

test('a line still holding a "<...>" of the prompt is counted as left out', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    'Now: A fact | source: Example report | date: 2026-10',
    'Test: <one small step to test the sector>',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.dropped, 1);
});

test('story-style sources in the direction step point to the horizon', () => {
  assert.deepEqual(parseFrom('y10 story, y3 (story)'), ['y10', 'y3']);
  assert.deepEqual(parseFrom('my 5 to 10 years story; my answers in this chat'), ['y10', 'chat']);
  assert.deepEqual(parseFrom('my 3 to 6 months story'), ['m6']);
  const text = reply('a-direction-good').replace(/(Ultimate goal: [^|\n]+)\|[^\n]*/, '$1| from: my 5 to 10 years story, the chat');
  const r = readReply(text, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.ultimate.from, ['y10', 'chat']);
});

test('other ways of writing the end mark are read', () => {
  const full = reply('a-direction-good');
  ['=== END PERSONAL IO ===', '=== END ===', '**=== PERSONAL IO END ===**'].forEach((end) => {
    const r = readReply(full.replace('=== PERSONAL IO END ===', end), { direction: PEOPLE.a.direction, at: AT });
    assert.equal(r.ok, true, `${end}: ${r.message}`);
  });
});

test('lists with "*", bold headings and "Step 1:" lines', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    'Now: A fact | source: Example report | date: 2026-10',
    '**This week**',
    'Week: Test the dashboard | goal: Lead a team | steps:',
    '* Write the questions (10 min)',
    '- Step 2: Send the message (5 min)',
    '**Open questions**',
    'Test: Ask two people',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.data.week[0].text, 'Test the dashboard');
  assert.deepEqual(r.data.week[0].steps.map((s) => [s.text, s.min]), [['Write the questions', 10], ['Send the message', 5]]);
  assert.deepEqual(r.data.test, ['Ask two people']);
});

test('steps: ranges take the longer end, Spanish units, commas between steps', () => {
  const r = readReply(block('WORLD', [
    'Verdict: Your goals make sense.',
    'Sector: Health data | place: Valencia',
    'Now: A fact | source: Example report | date: 2026-10',
    'Week: Prepare | goal: Lead a team | steps: Write the questions (10-15 min), Send it (5 minutos); Read (10 to 20 min)',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.deepEqual(r.data.week[0].steps.map((s) => [s.text, s.min]), [['Write the questions', 15], ['Send it', 5]]);
  assert.equal(r.data.stepsOut, 1);
});

test('"Resolved: none" is no item', () => {
  const text = reply('a-direction-good').replace('=== PERSONAL IO END ===', 'Resolved: none | from: chat\nOpen: n/a | from: chat\n=== PERSONAL IO END ===');
  const r = readReply(text, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.ok(!r.data.resolved.some((x) => /none/i.test(x.text)));
  assert.ok(!r.data.open.some((x) => /n\/a/i.test(x.text)));
});

test('his own pick stays in the summary even when 7 others have more sources', () => {
  const d = filled('a');
  const { top, bottom } = strengthResult(d);
  const mid = Object.keys(STRENGTH_NAMES).filter((c) => !top.includes(c) && !bottom.includes(c));
  const pick = mid[0];
  // Eight strengths with two sources each (CV and his stories), and his pick with one.
  const others = [...top, ...mid.slice(1)].slice(0, 8);
  const many = {
    ...d,
    cv: { at: AT, items: others.map((c) => ({ code: c, side: 'strength', why: 'x' })) },
    stories: d.stories.map((s) => (s.kind === 'best' ? { ...s, tags: others } : s)),
    mine: [{ id: 'm1', code: pick, side: 'strength', why: 'I keep going', at: AT, upd: AT }],
  };
  const list = strengthSummary(many).list.map((x) => x.code);
  assert.equal(list.length, SUMMARY_MAX);
  assert.ok(list.includes(pick));
});

test('a new summary keeps the old CV weakness lines in his data', () => {
  const d = { ...PEOPLE.c.direction, cv: { at: '2026-12-01T00:00:00.000Z', items: [{ code: 'PRU', side: 'weakness', why: 'old line' }] } };
  const next = withSummary(d, ask('c', 'summary-good').data);
  assert.ok(next.cv.items.some((i) => i.side === 'weakness' && i.why === 'old line'));
  assert.ok(next.cv.items.some((i) => i.side === 'strength'));
});

test('mergeDirection with no copy in common keeps a field filled on one device only', () => {
  const m = mergeDirection(null, { round: 1, now: { live: 'Arequipa', upd: '2026-12-03T00:00:00.000Z' } }, { round: 1, now: { doing: 'Shop', upd: '2026-12-02T00:00:00.000Z' } }, true);
  assert.equal(m.now.live, 'Arequipa');
  assert.equal(m.now.doing, 'Shop');
});

// ---------- v2.9: "Where this comes from" ----------

test('summaryEvidence: the level word, the stories (tag or checked quote), the CV line and his own reason; never a score', () => {
  const d = filled('c');
  const hum = summaryEvidence(d, 'HUM');
  assert.equal(hum.name, 'Humor');
  assert.ok(hum.level, 'core strength: its level word');
  assert.ok(hum.stories.some((s) => s.kind === 'flow' && /printer/.test(s.quote)), 'the checked quote');
  assert.equal(hum.cv, null, 'her CV does not show it');
  assert.ok(!JSON.stringify(hum).match(/\d\.\d/), 'no score');
  const tea = summaryEvidence(d, 'TEA');
  assert.match(tea.cv, /team of 15/);
  // A quote that is no longer in the story (he rewrote it) is not shown.
  const rewritten = { ...d, stories: d.stories.map((s) => (s.kind === 'flow' ? { ...s, text: 'I wrote a short note.', tags: [] } : s)) };
  assert.ok(!summaryEvidence(rewritten, 'HUM').stories.some((s) => s.kind === 'flow'));
  const own = { ...d, mine: [{ id: 'm9', code: 'ZES', side: 'strength', why: 'I bring energy', at: AT, upd: AT }] };
  assert.equal(summaryEvidence(own, 'ZES').mine, 'I bring energy');
  assert.equal(summaryEvidence(own, 'ZES').mineId, 'm9');
  assert.equal(summaryEvidence(own, 'ZES').level, '', 'not in her core list: no level word');
});

// ---------- v2.9: fixes from the review ----------

test('what he adds never pushes another strength out; equal ones go by score', () => {
  const base = { ...PEOPLE.a.direction, cv: { at: AT, items: [] }, summary: undefined, mine: [], stories: PEOPLE.a.direction.stories.map((s) => ({ ...s, tags: [] })) };
  const { top, bottom } = strengthResult(base);
  const before = strengthSummary(base).list.map((x) => x.code);
  assert.equal(before.length, SUMMARY_MIN, 'only the questionnaire: the core list fills in to 3');
  const pick = Object.keys(STRENGTH_NAMES).find((c) => !top.includes(c) && !bottom.includes(c));
  const own = { ...base, mine: [{ id: 'm1', code: pick, side: 'strength', why: 'I see it', at: AT, upd: AT }] };
  const after = strengthSummary(own).list.map((x) => x.name);
  assert.equal(after.length, SUMMARY_MIN + 1);
  before.forEach((c) => assert.ok(after.includes(STRENGTH_NAMES[c]), `${c} stays`));
  const place = (n) => strengthResult(own).strengths[Object.keys(STRENGTH_NAMES).find((c) => STRENGTH_NAMES[c] === n)].place;
  for (let i = 1; i < after.length; i++) {
    assert.ok(place(after[i - 1]) < place(after[i]) || (place(after[i - 1]) === place(after[i]) && after[i - 1].localeCompare(after[i]) < 0), 'one source each: by score');
  }
});

test('he can add any strength the results do not list yet, a less used one too, and only once', () => {
  const base = { ...PEOPLE.a.direction, cv: { at: AT, items: [] }, summary: undefined, mine: [], stories: PEOPLE.a.direction.stories.map((s) => ({ ...s, tags: [] })) };
  const { top, bottom } = strengthResult(base);
  const r = strengthResults(base);
  top.forEach((c) => assert.ok(r.evidence.includes(c) && !r.addable.includes(c), `${c} is already listed`));
  assert.ok(r.addable.includes(bottom[0]), 'a less used one can be added');
  assert.equal(r.addable.length + r.evidence.length, 24);
  const own = { ...base, mine: [{ id: 'm1', code: bottom[0], side: 'strength', why: 'I see it', at: AT, upd: AT }] };
  const after = strengthResults(own);
  assert.ok(!after.addable.includes(bottom[0]), 'not twice');
  assert.ok(after.evidence.includes(bottom[0]));
  assert.ok(r.lessUsed.includes(STRENGTH_NAMES[bottom[0]]));
  assert.ok(!after.lessUsed.includes(STRENGTH_NAMES[bottom[0]]), 'what he added is not called less used');
});

test('a summary made before the questionnaire was taken again is stale: names stay, its words go', () => {
  const d = filled('a');
  assert.equal(summaryStale(d), false);
  const ok = strengthSummary(d);
  assert.ok(ok.made && ok.paragraph && ok.hard.length && ok.list.some((x) => x.about));
  const later = { ...d, doneAt: new Date(Date.parse(d.summary.at) + 60000).toISOString() };
  assert.equal(summaryStale(later), true);
  const s = strengthSummary(later);
  assert.ok(s.ready && s.list.length >= SUMMARY_MIN, 'the names still show');
  assert.ok(!s.made && s.stale);
  assert.equal(s.paragraph, '');
  assert.equal(s.personality, '');
  assert.deepEqual(s.hard, []);
  assert.ok(s.list.every((x) => x.about === null));
  // A date that cannot be read is never stale.
  assert.equal(summaryStale({ ...later, summary: { ...later.summary, at: 'not a date' } }), false);
  assert.equal(summaryStale({ ...d, doneAt: null }), false, 'during a new round: not stale yet');
});

// ---------- v2.9: the results in three parts (his review, Dec 8) ----------

test('results, part 1 (v2.11): the top 5 by score with its place, what each one means, and how it shows in his life', () => {
  const d = filled('a');
  const r = strengthResults(d);
  assert.ok(r.ready && r.made);
  // Curiosity, Kindness and Love of Learning share place 1; Perseverance and Teamwork share place 4.
  assert.deepEqual(r.top.map((x) => [x.place, x.code]), [[1, 'CUR'], [1, 'KIN'], [1, 'LER'], [4, 'PEV'], [4, 'TEA']]);
  assert.deepEqual(r.top.map((x) => x.score), [5, 5, 5, 4.75, 4.75]);
  r.top.forEach((x) => assert.ok(x.meaning && x.meaning === STRENGTH_MEANINGS[x.code], `${x.code} has its meaning`));
  assert.ok(r.top.every((x) => x.about && x.about.life), 'her Claude wrote how each one shows');
  assert.equal(r.ranked.length, 24, 'all 24, by score');
});

test('results, part 2: what the CV shows, what it does not and why, hard and soft skills', () => {
  const r = strengthResults(filled('a'));
  assert.ok(r.cv.read);
  assert.ok(r.cv.shows.some((x) => x.code === 'CUR' && /waiting list/.test(x.line)));
  assert.deepEqual(r.cv.missing.map((x) => x.code), ['KIN']);
  assert.match(r.cv.missing[0].why, /new nurses/);
  assert.deepEqual(r.cv.hard.map((h) => h.skill), ['SQL', 'Power BI', 'Clinical workflows']);
  assert.deepEqual(r.cv.soft.map((h) => [h.skill, h.code]), [['Training people', 'TEA'], ['Explaining data simply', 'LER']]);
  // Cleared CV lines: no CV part at all, not a list of everything "missing".
  const cleared = strengthResults({ ...filled('a'), cv: { at: AT, items: [] } });
  assert.equal(cleared.cv.read, false);
  assert.deepEqual([cleared.cv.missing, cleared.cv.hard, cleared.cv.soft], [[], [], []]);
});

test('results after "Take it again": the CV part stays, how each one shows waits for a new answer', () => {
  const d = filled('a');
  const r = strengthResults({ ...d, doneAt: new Date(Date.parse(d.summary.at) + 60000).toISOString() });
  assert.ok(r.stale && !r.made);
  assert.ok(r.top.every((x) => x.about === null));
  assert.equal(r.paragraph, '');
  assert.ok(r.cv.read && r.cv.hard.length && r.cv.soft.length);
  assert.equal(strengthResults({ ...d, doneAt: null }).ready, false);
});

test('results, part 3: where each one shows up covers the core list and his own picks; he can add the others', () => {
  const d = { ...filled('a'), mine: [{ id: 'm1', code: 'ZES', side: 'strength', why: 'Energy', at: AT, upd: AT }] };
  const r = strengthResults(d);
  r.top.forEach((x) => assert.ok(r.evidence.includes(x.code)));
  assert.ok(r.evidence.includes('ZES'));
  assert.ok(!r.addable.some((c) => r.evidence.includes(c)));
  assert.equal(r.addable.length + r.evidence.length, 24);
});

test('soft skills: read like hard skills, left out with "CV: none", asked for in the prompt', () => {
  const block = (cv) => `=== PERSONAL IO START: SUMMARY ===\nCV: ${cv}\nStrength: Curiosity | Built the tracker\nSoft skill: Coaching | strength: Kindness | Mentored two new analysts\nParagraph: You ask why.\nAbout: Curiosity | what: x | life: y | good: z | watch: w | from: quiz\n=== PERSONAL IO END ===`;
  const ok = readReply(block('read'), { expect: 'summary', direction: PEOPLE.a.direction, at: AT });
  assert.deepEqual(ok.data.soft, [{ skill: 'Coaching', code: 'KIN', line: 'Mentored two new analysts' }]);
  const none = readReply(block('none'), { expect: 'summary', direction: PEOPLE.a.direction, at: AT });
  assert.deepEqual(none.data.soft, []);
  assert.match(summaryPrompt(PEOPLE.a.direction), /^Soft skill: <a soft skill my CV shows> \| strength: <name> \|/m);
});

test('the 24 meanings: one plain line each, no em dash', () => {
  assert.deepEqual(Object.keys(STRENGTH_MEANINGS).sort(), Object.keys(STRENGTH_NAMES).sort());
  Object.values(STRENGTH_MEANINGS).forEach((m) => { assert.ok(m.length > 20 && m.length < 120, m); assert.ok(!m.includes('\u2014'), m); });
});

// ---------- v2.10: the whole path, the quick look and the final assessment ----------

test('quick look: each horizon gets yes, partly or not yet, written in many ways', () => {
  const fit = (line) => readReply(block('WORLD', [
    'Sector: Health data | place: Valencia', 'Now: Hospitals hire', 'Verdict: It makes sense.', line,
  ]), { direction: PEOPLE.a.direction, at: AT }).data;
  assert.deepEqual(fit('Fits: 5 to 10 years | yes | It builds on your work').fits.y10, { word: 'yes', why: 'It builds on your work' });
  assert.deepEqual(fit('Fits (2 to 3 years): Partly | needs a certificate').fits.y3, { word: 'partly', why: 'needs a certificate' });
  assert.deepEqual(fit('Fits: short term | Not yet, because nothing practises English').fits.m6, { word: 'notyet', why: 'nothing practises English' });
  assert.deepEqual(fit('Fit: Yes | long term | it fits').fits.y10, { word: 'yes', why: 'it fits' });
  assert.deepEqual(fit('Fits: in 3 to 6 months | no | too much at once').fits.m6, { word: 'notyet', why: 'too much at once' });
  assert.deepEqual(fit('Fits: 3 to 6 months | It is a lot for one quarter').fits.m6, { word: null, why: 'It is a lot for one quarter' });
  const none = readReply(block('WORLD', ['Sector: X', 'Now: Y', 'Verdict: Z', 'Fits: yes | no horizon here']), { direction: PEOPLE.a.direction, at: AT });
  assert.deepEqual(none.data.fits, {});
  assert.equal(none.dropped, 1);
  assert.deepEqual(FIT_WORDS, { yes: 'Makes sense', partly: 'Partly', notyet: 'Not yet' });
});

test('quick look: apply, CV changes, focus and "As of" are read, with caps', () => {
  const r = readReply(block('WORLD', [
    'Sector: Health data | place: Valencia', 'Now: Hospitals hire', 'Focus: Waiting lists', 'Focus: Patient flow', 'Focus: A third',
    'Verdict: It makes sense.',
    ...[1, 2, 3, 4, 5, 6].map((n) => `Apply: Place ${n} | why: reason ${n}`),
    'CV change: Put the tracker first | It shows impact',
    'As of: June 2026',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.focus, ['Waiting lists', 'Patient flow']);
  assert.equal(r.data.apply.length, 5);
  assert.deepEqual(r.data.apply[0], { text: 'Place 1', why: 'reason 1' });
  assert.deepEqual(r.data.cvChanges, [{ text: 'Put the tracker first', why: 'It shows impact' }]);
  assert.equal(r.data.asOf, 'June 2026');
  assert.equal(r.data.v, 2);
});

test('the assessment joins the three circles, and says nothing that did not come back', () => {
  ['a', 'b', 'c'].forEach((who) => {
    const d = filled(who);
    const v = assessment(d);
    assert.equal(v.ready, true, who);
    assert.equal(v.stale, false, who);
    assert.deepEqual(v.strengths, strengthResults(d).top.map((x) => x.name));
    assert.equal(v.ultimate, d.analysis.ultimate.text);
    assert.deepEqual(v.horizons.map((h) => h.kind), ['y10', 'y3', 'm6'], 'long, mid, short term, in his order');
    v.horizons.forEach((h) => { assert.ok(h.text); assert.ok(h.fit && h.fit.label && h.fit.why); });
    assert.equal(v.verdict, d.world.verdict);
    assert.ok(v.apply.length && v.cvChanges.length && v.now.length);
    assert.equal(v.notice, ESTIMATE_NOTICE);
    assert.equal(v.market, MARKET_NOTICE);
  });
  // Person b: the gap stays visible, and her CV gap shows for c.
  const b = assessment(filled('b'));
  assert.ok(b.horizons.some((h) => h.fit.word === 'notyet'));
  assert.ok(b.open.some((o) => /Anthropic/.test(o)));
  assert.deepEqual(assessment(filled('c')).cvMissing.length > 0, true);
  // Before the last step: not ready, and empty parts stay empty.
  const d = filled('a');
  const before = assessment({ ...d, world: undefined });
  assert.equal(before.ready, false);
  assert.equal(before.verdict, '');
  assert.deepEqual(before.apply, []);
  assert.ok(before.horizons.every((h) => h.fit === null));
  assert.equal(assessment({}).ready, false);
  // "Where I'm going" changed after the quick look: it asks to be done again.
  const later = { ...d, analysis: { ...d.analysis, at: '2026-12-09T10:00:00.000Z' } };
  assert.equal(assessment(later).stale, true);
});

test('the share text is plain, has no em dash, and carries only the assessment', () => {
  const d = filled('a');
  const v = assessment(d);
  const t = shareText(v, 'Dec 9, 2026');
  assert.match(t, /^My Personal IO assessment \(Dec 9, 2026\)/);
  assert.ok(t.includes(v.ultimate));
  assert.ok(t.includes('Do my goals make sense?'));
  assert.ok(t.includes('Where to apply:'));
  assert.ok(t.includes('What to change in my CV:'));
  assert.match(t, /Write the 3 questions to ask \(10 min\)/);
  assert.match(t, /\(Makes sense: /);
  assert.ok(!/[—―]/.test(t));
  [...STORY_KINDS, ...FUTURE_KINDS].forEach((k) => assert.ok(!t.includes(piece(storyText('a', k.kind))), 'no story text'));
  d.cv.items.forEach((i) => assert.ok(!t.includes(i.why), 'no CV line'));
  noPrivate(t, 'share text');
  assert.match(t, /An estimate from an AI, not a verdict\.$/);
  assert.equal(shareText({}), 'My Personal IO assessment\n\nAn estimate from an AI, not a verdict.');
});

test('a story about the future is saved only between 150 and 1000 words', () => {
  assert.equal(wordCount('  one two\nthree  '), 3);
  assert.equal(wordCount(''), 0);
  const words = (n) => Array.from({ length: n }, () => 'word').join(' ');
  assert.deepEqual(futureWords(words(149)), { n: 149, ok: false, short: true, long: false });
  assert.equal(futureWords(words(150)).ok, true);
  assert.equal(futureWords(words(1000)).ok, true);
  assert.deepEqual(futureWords(words(1001)), { n: 1001, ok: false, short: false, long: true });
});

// ---------- Fixes from the v2.10 review ----------

test('quick look in Spanish, and fits written with a colon, are read; "clearly not" is not a yes', () => {
  const r = readReply(block('WORLD', [
    'Sector: Datos de salud | lugar: Valencia, España',
    'Now: Los hospitales contratan',
    'Verdict: Tiene sentido.',
    'Fits: 5 a 10 años | Sí | Encaja con tu trabajo',
    'Fits: mediano plazo | En parte | Falta el certificado',
    'Fits: corto plazo | Todavía no | Mucho a la vez',
  ]), { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.equal(r.data.place, 'Valencia, España');
  assert.equal(r.dropped, 0);
  assert.deepEqual(r.data.fits, {
    y10: { word: 'yes', why: 'Encaja con tu trabajo' },
    y3: { word: 'partly', why: 'Falta el certificado' },
    m6: { word: 'notyet', why: 'Mucho a la vez' },
  });
  const one = (line) => readReply(block('WORLD', ['Sector: X', 'Now: Y', 'Verdict: Z', line]), { direction: PEOPLE.a.direction, at: AT }).data.fits;
  assert.deepEqual(one('Fits: 5 to 10 years: yes, it fits').y10, { word: 'yes', why: 'it fits' });
  assert.deepEqual(one('Fits: in 3 to 6 months, partly | too much').m6, { word: 'partly', why: 'too much' });
  assert.equal(one('Fits: 2 to 3 years | Clearly not | no path yet').y3.word, 'notyet');
  assert.equal(one('Fits: 2 to 3 years | Nothing leads there yet').y3.word, null, '"Nothing" is not "no"');
  const left = readReply(block('WORLD', ['Sector: X', 'Now: Y', 'Verdict: Z', 'Fits: yes | no horizon']), { direction: PEOPLE.a.direction, at: AT });
  assert.match(left.note, /the app could not read it/, 'a line left out never blames the person');
});

test('the assessment asks for the quick look again when any circle changed after it', () => {
  const d = filled('a');
  const later = '2026-12-09T10:00:00.000Z';
  assert.equal(assessment(d).stale, false);
  assert.equal(assessment({ ...d, doneAt: later }).stale, true, 'the questionnaire was taken again');
  assert.equal(assessment({ ...d, summary: { ...d.summary, at: later } }).stale, true, 'a new summary (a CV added later)');
  assert.equal(assessment({ ...d, analysis: { ...d.analysis, at: later } }).stale, true, 'a new direction');
  assert.equal(assessment({ ...d, world: { ...d.world, at: 'not a date' } }).stale, false, 'a date that cannot be read is never stale');
});

test('the quick look lists skills by name, with no brackets inside brackets', () => {
  const text = worldPrompt(filled('a'), PEOPLE.a.goals);
  const line = text.split('\n').find((l) => l.startsWith('- Hard skills:'));
  assert.ok(line && !/\([^)]*\(/.test(line), line);
});

// ---------- v2.11: circle 1 asks, answers short, and says its assumptions ----------

const withV211 = (who, extra) => reply(`${who}-summary-good`).replace('=== PERSONAL IO END ===', `${extra}\n=== PERSONAL IO END ===`);

test('v2.11: Field and Asked lines are read; a field without what it rewards or its assumption is left out', () => {
  const text = withV211('a', [
    'Field: Hospital operations | rewards: Prudence, Teamwork and Perseverance | assumption: Hospitals usually reward care, rules followed and steady work',
    'Field: Nursing | rewards: nobody | assumption: x',
    'Asked: Why did you move from the ward to data? | answer: I wanted to fix the reports',
    'Asked: Is there something your CV leaves out? | answer: The training I gave',
  ].join('\n'));
  const r = readReply(text, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  assert.deepEqual(r.data.fields, [{ text: 'Hospital operations', rewards: ['PRU', 'TEA', 'PEV'], assumption: 'Hospitals usually reward care, rules followed and steady work' }]);
  assert.equal(r.dropped, 1, 'the field with no real strength is left out and counted');
  assert.deepEqual(r.data.asked.map((x) => x.a), ['I wanted to fix the reports', 'The training I gave']);
  assert.equal(r.data.v, 2);
  // "CV: none": the field came from the CV, so it goes too.
  const none = readReply(text.replace('CV: read', 'CV: none'), { direction: PEOPLE.a.direction, at: AT });
  assert.deepEqual(none.data.fields, []);
  assert.equal(none.data.asked.length, 2, 'the questions are kept: they came from the chat');
});

test('v2.11: lines are kept short (40 words) and the paragraph too (150 words)', () => {
  const long = Array.from({ length: 80 }, (_, i) => `word${i}`).join(' ');
  const para = Array.from({ length: 40 }, (_, i) => `This is sentence ${i} of the paragraph.`).join(' ');
  const text = reply('a-summary-good')
    .replace(/^Strength: Curiosity \| .*$/m, `Strength: Curiosity | ${long}`)
    .replace(/^Paragraph: .*$/m, `Paragraph: ${para}`);
  const r = readReply(text, { direction: PEOPLE.a.direction, at: AT });
  assert.equal(r.ok, true, r.message);
  const cur = r.data.cvItems.find((i) => i.code === 'CUR');
  assert.ok(wordCount(cur.why) <= 41, `${wordCount(cur.why)} words`);
  assert.ok(wordCount(r.data.paragraph) <= 150);
  assert.match(r.data.paragraph, /paragraph\.$/, 'cut at the end of a sentence');
});

test('v2.11 review: in you and not in your CV, in your CV and not in you, and where the field pulls apart', () => {
  const text = withV211('a', [
    'Strength: Prudence | Followed the medication safety checklist on every shift',
    'Field: Hospital operations | rewards: Prudence, Teamwork, Self-Regulation | assumption: Hospitals usually reward care, rules followed and steady work',
    'Field: Investment banking | rewards: Prudence, Perseverance, Leadership | assumption: Banking usually rewards long hours and deals first',
    'Asked: Why data and not nursing? | answer: I like fixing what is broken',
  ].join('\n'));
  const d = withSummary(PEOPLE.a.direction, readReply(text, { direction: PEOPLE.a.direction, at: AT }).data);
  const r = strengthResults(d);
  const { top } = strengthResult(d);
  // Every top strength is either shown by the CV or missing from it.
  top.forEach((c) => assert.ok(r.cv.shows.some((x) => x.code === c) || r.cv.missing.some((x) => x.code === c), c));
  assert.deepEqual(r.cv.missing.map((x) => x.code), ['KIN']);
  // Prudence is on the CV but not in her top: the CV says it, she does not.
  assert.deepEqual(r.cv.says.map((x) => x.code), ['PRU']);
  assert.ok(r.cv.says[0].place > 5);
  const [hosp, bank] = r.cv.fields;
  assert.equal(hosp.fits, 1, 'Teamwork is in her top');
  assert.equal(hosp.apart, false);
  assert.equal(bank.fits, 1, 'Perseverance is in her top');
  assert.ok(r.cv.fields.every((f) => f.assumption), 'every field keeps its assumption');
  assert.deepEqual(r.asked, [{ q: 'Why data and not nursing?', a: 'I like fixing what is broken' }]);
  // A field whose rewards are all outside her top pulls apart.
  const apart = withSummary(PEOPLE.a.direction, readReply(withV211('a', 'Field: Trading | rewards: Prudence, Self-Regulation | assumption: Trading rewards cool nerves'), { direction: PEOPLE.a.direction, at: AT }).data);
  assert.equal(strengthResults(apart).cv.fields[0].apart, true);
});

test('v2.11 review in plain words: the same data always reads the same, and says each part once', () => {
  const text = withV211('a', [
    'Strength: Prudence | Followed the medication safety checklist on every shift',
    'Field: Trading | rewards: Prudence, Self-Regulation | assumption: Trading rewards cool nerves',
  ].join('\n'));
  const d = withSummary(PEOPLE.a.direction, readReply(text, { direction: PEOPLE.a.direction, at: AT }).data);
  const r = strengthResults(d);
  const lines = cvReview(r);
  assert.deepEqual(lines, cvReview(strengthResults(d)), 'deterministic');
  assert.match(lines[0], /^You see yourself first as .+ and .+\.$/);
  assert.ok(lines.some((l) => /^Your CV shows Curiosity, .+, but not Kindness\.$/.test(l)), 'what the CV shows comes first: ' + lines.join(' | '));
  assert.ok(lines.some((l) => /^Your CV says Prudence about you, and you did not put it on top\.$/.test(l)), lines.join(' | '));
  assert.ok(lines.some((l) => /^Trading usually rewards Prudence and Self-control, which may pull against how you see yourself\. That is an assumption to check\.$/.test(l)), lines.join(' | '));
  assert.ok(lines.every((l) => !/[\u2014\u2015]/.test(l)));
  // Without a CV checked by the AI, only how he sees himself.
  assert.equal(cvReview(strengthResults(PEOPLE.a.direction)).length, 1);
  assert.deepEqual(cvReview(null), []);
  assert.equal(scoreText(5), '5 of 5');
  assert.equal(scoreText(4.5), '4.5 of 5');
  assert.equal(scoreText(4.25), '4.25 of 5');
  assert.equal(scoreText(null), '');
});

test('v2.11 review: no sentence repeats the top when the CV shows none of it; the field they want to go to is its own line', () => {
  const top = [{ code: 'KIN', name: 'Kindness' }, { code: 'EQU', name: 'Equity / Fairness' }, { code: 'GRA', name: 'Gratitude' }];
  const lines = cvReview({ top, cv: { read: true, missing: [...top, { code: 'INT', name: 'Integrity / Honesty' }], says: [], fields: [
    { text: 'Investment banking', target: false, rewards: [{ name: 'Leadership' }], fits: 0, apart: true },
    { text: 'impact investing', target: true, rewards: [{ name: 'Judgment', top: true }, { name: 'Kindness', top: true }], fits: 2, apart: false },
  ] } });
  assert.deepEqual(lines, [
    'You see yourself first as Kindness, Fairness and Gratitude, and your CV shows none of them.',
    'It does not show Honesty either.',
    'Investment banking usually rewards Leadership, which may pull against how you see yourself. That is an assumption to check.',
    'Where you want to go, impact investing usually rewards Judgment and Kindness, and 2 of them are in your top 5. Also an assumption.',
  ]);
  // The reader marks "Where you want to go:" as the target field.
  const text = withV211('a', 'Field: Where you want to go: Public health data | rewards: Teamwork, Leadership | assumption: Health data teams usually reward working with clinicians');
  const d = withSummary(PEOPLE.a.direction, readReply(text, { direction: PEOPLE.a.direction, at: AT }).data);
  const [f] = strengthResults(d).cv.fields;
  assert.equal(f.target, true);
  assert.equal(f.text, 'Public health data');
});

test('v2.11 after the agent test: stories that show a strength ranked low, the AI\'s read of the field, and "Less used" leaves out what is shown', () => {
  const a = PEOPLE.a.direction;
  const r0 = strengthResult(a);
  const low = r0.ranked[r0.ranked.length - 1].code;
  const best = latestStory(a.stories, 'best');
  const quote = best.text.split(/[.!?]/)[0].trim().split(/\s+/).slice(0, 6).join(' ');
  const text = withV211('a', [
    `Story strength: ${STRENGTH_NAMES[low]} | from: story:best | quote: "${quote}"`,
    'Story strength: Humor | from: story:best | quote: "words that are not in the story at all"',
    'Field: Hospital operations | rewards: Teamwork, Prudence | fit: partly | assumption: Hospitals usually reward care and routine',
  ].join('\n'));
  const d = withSummary(a, readReply(text, { direction: a, at: AT }).data);
  const r = strengthResults(d);
  assert.deepEqual(r.storySays.map((x) => x.code), [low], 'a quote not in the story does not count');
  assert.ok(!r.lessUsed.includes(STRENGTH_NAMES[low]), 'what a story shows is not "less used"');
  assert.equal(r.cv.fields[0].fit, 'partly');
  assert.equal(r.cv.fields[0].apart, false, 'his AI said partly, so it does not pull apart');
  const lines = cvReview(r);
  assert.ok(lines.some((l) => l.startsWith('Your stories show ') && l.endsWith('and you did not put it on top.')), lines.join(' | '));
  assert.ok(lines.some((l) => l === 'Hospital operations usually rewards Teamwork and Prudence, which fits you only in part. That is an assumption to check.'), lines.join(' | '));
  // "partly", but nothing it rewards is in her top: that pulls apart, never "fits only in part".
  const none = strengthResults(withSummary(a, readReply(withV211('a', 'Field: Hospital operations | rewards: Prudence, Self-Regulation | fit: partly | assumption: Hospitals usually reward care'), { direction: a, at: AT }).data));
  assert.equal(none.cv.fields[0].apart, true);
  const noneLines = cvReview(none);
  assert.ok(noneLines.some((l) => l.includes('which may pull against how you see yourself')), noneLines.join(' | '));
  assert.ok(!noneLines.some((l) => l.includes('fits you only in part')), noneLines.join(' | '));
  const no = withSummary(a, readReply(withV211('a', 'Field: Trading | rewards: Teamwork | fit: no, not really | assumption: Trading rewards nerves'), { direction: a, at: AT }).data);
  assert.equal(strengthResults(no).cv.fields[0].apart, true, 'his AI said no, even though Teamwork is in her top');
});

test('v2.11 review: a strength the CV already names is not repeated in the stories line', () => {
  const lines = cvReview({ top: [{ code: 'JUD', name: 'Judgment' }], storySays: [{ code: 'ORI', name: 'Originality / Creativity' }, { code: 'ZES', name: 'Zest / Vitality' }],
    cv: { read: true, missing: [], says: [{ code: 'ORI', name: 'Originality / Creativity' }], fields: [] } });
  assert.deepEqual(lines, ['You see yourself first as Judgment.', 'Your CV shows your top strengths.',
    'Your CV says Creativity about you, and you did not put it on top.', 'Your stories show Zest, and you did not put it on top.']);
});

test('v2.11 LinkedIn lines: kept apart from the CV, with their own line in the review', () => {
  const a = PEOPLE.a.direction;
  const text = withV211('a', [
    'Strength: Zest | LinkedIn: posts every week about a running club she started',
    'Strength: Humor | Wrote the quarterly newsletter jokes column',
  ].join('\n'));
  const r = strengthResults(withSummary(a, readReply(text, { direction: a, at: AT }).data));
  assert.deepEqual(r.cv.linkedin.map((x) => x.code), ['ZES']);
  assert.equal(r.cv.linkedin[0].line, 'posts every week about a running club she started');
  assert.ok(!r.cv.says.some((x) => x.code === 'ZES'), 'a LinkedIn line is not "your CV says"');
  assert.ok(r.cv.says.some((x) => x.code === 'HUM'));
  const lines = cvReview(r);
  assert.ok(lines.includes('Your LinkedIn shows Zest, and your CV does not.'), lines.join(' | '));
  const both = cvReview({ top: [{ code: 'JUD', name: 'Judgment' }], storySays: [{ code: 'ORI', name: 'Originality / Creativity' }, { code: 'EQU', name: 'Equity / Fairness' }],
    cv: { read: true, missing: [], says: [], linkedin: [{ code: 'ORI', name: 'Originality / Creativity' }], fields: [] } });
  assert.ok(both.includes('Your stories show Fairness, and you did not put it on top.'), 'LinkedIn already named Creativity: ' + both.join(' | '));
});

test('v2.11 Answered: what the person asked their AI reaches the results, and needs both parts', () => {
  const a = PEOPLE.a.direction;
  const text = withV211('a', [
    'Answered: Is the workshop a hobby or something serious? | answer: More than a hobby: it is where you teach.',
    'Answered: A question with no answer',
    'Answered: One | answer: a',
    'Answered: Two | answer: b',
  ].join('\n'));
  const got = readReply(text, { direction: a, at: AT });
  assert.equal(got.ok, true);
  assert.equal(got.data.answered.length, 2, 'two at most, and one without an answer is left out');
  assert.ok(got.dropped >= 1);
  const r = strengthResults(withSummary(a, got.data));
  assert.equal(r.answered[0].q, 'Is the workshop a hobby or something serious?');
  assert.equal(r.answered[0].a, 'More than a hobby: it is where you teach.');
  assert.ok(summaryPrompt(a).includes('Answered: <a question I asked you> | answer: <your answer'));
});

test('v2.11 review: the first strengths include everyone tied with the third, never cut by the alphabet', () => {
  const top = [{ code: 'KIN', name: 'Kindness', place: 1 }, { code: 'EQU', name: 'Equity / Fairness', place: 2 }, { code: 'GRA', name: 'Gratitude', place: 2 }, { code: 'INT', name: 'Integrity', place: 2 }, { code: 'HOP', name: 'Hope', place: 5 }];
  const lines = cvReview({ top, storySays: [], cv: { read: true, missing: top.slice(0, 3), says: [], fields: [] } });
  assert.equal(lines[0], 'You see yourself first as Kindness, Fairness, Gratitude and Honesty.');
  assert.equal(lines[1], 'Your CV shows Honesty and Hope, but not Kindness, Fairness or Gratitude.');
  assert.equal(cvReview({ top: top.slice(0, 2), storySays: [], cv: { read: true, missing: top.slice(0, 1), says: [], fields: [] } })[1], 'Your CV shows Fairness, but not Kindness.');
});

test('v2.11 "Where I am now": an emptied field stays empty through a sync join', () => {
  const cvSaid = { at: AT, now: { live: 'Lima, Peru' } };
  const base = { summary: cvSaid, now: { live: 'Lima', upd: '2026-12-09T10:00:00.000Z' } };
  const mine = { summary: cvSaid, now: { live: '', upd: '2026-12-10T10:00:00.000Z', cleared: { live: true } } };
  const other = { summary: cvSaid, now: { live: 'Lima', upd: '2026-12-09T10:00:00.000Z' } };
  for (const joined of [mergeDirection(base, mine, other), mergeDirection(base, other, mine, false)]) {
    assert.equal(joined.now.cleared.live, true);
    assert.equal(nowView(joined).find((f) => f.key === 'live').text, '', 'the CV does not come back');
  }
});

test('v2.11 review fixes: LinkedIn is not the CV, a CV line wins, many ties are counted, the AI\'s yes is kept', () => {
  const a = PEOPLE.a.direction;
  const read = (extra) => strengthResults(withSummary(a, readReply(withV211('a', extra), { direction: a, at: AT }).data));
  const one = strengthResult(a).ranked[0].code; // her number 1
  // A top strength only LinkedIn shows is still missing from the CV, with LinkedIn as the reason when her AI gave none.
  const gap = read('').cv.missing.find((x) => !x.why) || read('').cv.missing[0];
  assert.ok(gap, 'her CV leaves out a top strength');
  const li = read(`Strength: ${STRENGTH_NAMES[gap.code]} | LinkedIn: volunteer treasurer of a sewing cooperative`);
  const miss = li.cv.missing.find((x) => x.code === gap.code);
  assert.ok(miss, 'still in "In you, not in your CV"');
  assert.ok(miss.why, 'with a reason');
  // With no "CV misses" line from her AI, LinkedIn is the reason given.
  const bare = strengthResults(withSummary(a, readReply(withV211('a', `Strength: ${STRENGTH_NAMES[gap.code]} | LinkedIn: volunteer treasurer of a sewing cooperative`).replace(/^CV misses:.*$/gim, ''), { direction: a, at: AT }).data));
  assert.equal(bare.cv.missing.find((x) => x.code === gap.code).why, 'Only your LinkedIn shows it: volunteer treasurer of a sewing cooperative');
  assert.ok(!cvReview(li).includes('Your CV shows your top strengths.'));
  // The same strength on LinkedIn and in the CV: the CV line wins, in either order.
  for (const lines of [['Strength: Humor | LinkedIn: posts jokes weekly', 'Strength: Humor | Wrote the jokes column'], ['Strength: Humor | Wrote the jokes column', 'Strength: Humor | LinkedIn: posts jokes weekly']]) {
    const r = read(lines.join('\n'));
    assert.ok(r.cv.says.some((x) => x.code === 'HUM' && x.line === 'Wrote the jokes column'), lines.join(' / '));
    assert.ok(!r.cv.linkedin.some((x) => x.code === 'HUM'));
  }
  // Other ways an AI marks a LinkedIn line.
  for (const mark of ['(LinkedIn) ', 'From LinkedIn: ', 'Linkedin profile: ', 'From my LinkedIn - ']) {
    const r = read(`Strength: Zest | ${mark}runs a weekly club`);
    assert.deepEqual(r.cv.linkedin.map((x) => [x.code, x.line]), [['ZES', 'runs a weekly club']], mark);
  }
  // Many ties: the number 1 group is named, the rest counted.
  const top = [{ code: 'HUM', name: 'Humor', place: 1 }, ...['APP', 'KIN', 'LEA', 'LER', 'ORI', 'SIQ', 'SPI'].map((c) => ({ code: c, name: STRENGTH_NAMES[c], place: 2 }))];
  assert.equal(cvReview({ top, storySays: [], cv: {} })[0], 'You see yourself first as Humor, with 7 more tied at number 2.');
  assert.equal(cvReview({ top: top.slice(0, 5), storySays: [], cv: {} })[0], 'You see yourself first as Humor, Appreciation of beauty, Kindness, Leadership and Love of Learning.', 'five are all named');
  const six = ['APP', 'KIN', 'LEA', 'LER', 'ORI', 'SIQ'].map((c) => ({ code: c, name: STRENGTH_NAMES[c], place: 1 }));
  assert.equal(cvReview({ top: six, storySays: [], cv: {} })[0], 'You see yourself first as 6 strengths tied at number 1.');
  const missing8 = cvReview({ top, storySays: [], cv: { read: true, missing: top.slice(1), says: [], fields: [] } });
  assert.equal(missing8[1], 'Your CV shows Humor, but not Appreciation of beauty, Kindness, Leadership or 4 more.');
  const none = cvReview({ top, storySays: [], cv: { read: true, missing: top, says: [], fields: [] } });
  assert.equal(none[0], 'You see yourself first as Humor, with 7 more tied at number 2, and your CV shows none of them.');
  // His AI said yes: it does not pull apart, even with none of it in the top. Its no, with one in the top, names it.
  const yes = read('Field: Shipping | rewards: Prudence | fit: yes | assumption: Shipping rewards care');
  assert.equal(yes.cv.fields[0].apart, false);
  const no = read(`Field: Trading | rewards: ${STRENGTH_NAMES[one]}, Bravery | fit: no | assumption: Trading rewards nerve`);
  const noLine = cvReview(no).find((l) => l.startsWith('Trading usually rewards'));
  assert.ok(noLine && noLine.includes('is in your top 5, yet your AI sees a gap'), noLine);
});

test('v2.11 after round 4: a field that fits is said too, and the prompt digs into what the person said', () => {
  const a = PEOPLE.a.direction;
  const one = strengthResult(a).ranked[0].code;
  const r = strengthResults(withSummary(a, readReply(withV211('a', `Field: Research | rewards: ${STRENGTH_NAMES[one]}, Prudence | fit: yes | assumption: Research rewards patience`), { direction: a, at: AT }).data));
  const lines = cvReview(r);
  assert.ok(lines.some((l) => /^Research usually rewards .+, which fits how you see yourself\. That is an assumption to check\.$/.test(l)), lines.join(' | '));
  const p = summaryPrompt(a);
  assert.ok(!p.includes('what would feel safe, for whom'), 'no stock question to copy');
  assert.ok(p.includes('Ask what would feel safe only if I named money or risk.'));
  assert.ok(p.includes('as an assumption to plan for, never as a weakness'));
});
