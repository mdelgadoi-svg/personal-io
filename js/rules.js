// Personal IO planning rules.
// Everything here is plain logic with no screens and no storage,
// so it can be tested on its own (see tests/rules.test.js).

import { ITEMS, NAMES, CONFIG, MEANINGS } from './strengths-data.js';

export const PRIORITIES = {
  both:      { label: 'Important + urgent', mark: '★!', cap: 2 },
  important: { label: 'Important',          mark: '★',  cap: 3 },
  urgent:    { label: 'Urgent',             mark: '!',  cap: 3 },
  nice:      { label: 'Tasks for later',    mark: '🤔', cap: Infinity },
};

export const PRIORITY_ORDER = ['both', 'urgent', 'important', 'nice'];

export const PLACES = {
  everywhere: 'Everywhere',
  silent: 'Requires silent space',
  commute: 'Requires commuting',
};

export const REASONS = [
  'Unclear next step',
  'Low energy',
  'Urgent thing came up',
  'Took longer',
  'Other',
];

export const DEFAULT_SETTINGS = {
  commuteMinutes: 30,          // added before every task that requires commuting
  blockStarts: ['08:00', '14:30'], // when deep work blocks start
  maxBlockMinutes: 240,        // a block is at most 4 hours
  minBlockMinutes: 120,        // and ideally at least 2 hours
  daySlots: 3,                 // task slots shown for a new day
  daySlotsMax: 7,              // the most a day can hold
  maxGoals: 10,
  urgentWindowDays: 2,         // "urgent" = deadline in less than 2 days
  staleDays: 21,               // ask "still important?" after this long untouched
  gentleGapDays: 2,            // back after this many days away: a small day with one thing
};

// ---------- dates ----------

export function toDateKey(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function parseDateKey(key) {
  const [y, m, d] = key.split('-').map(Number);
  return new Date(y, m - 1, d);
}

export function addDays(key, days) {
  const date = parseDateKey(key);
  date.setDate(date.getDate() + days);
  return toDateKey(date);
}

export function daysUntil(deadlineKey, todayKey) {
  const ms = parseDateKey(deadlineKey) - parseDateKey(todayKey);
  return Math.round(ms / 86400000);
}

export function toMinutes(hhmm) {
  const [h, m] = hhmm.split(':').map(Number);
  return h * 60 + m;
}

export function toHHMM(totalMinutes) {
  const h = Math.floor(totalMinutes / 60);
  const m = totalMinutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

// ---------- priorities and limits ----------

export function openTasks(tasks) {
  return tasks.filter((t) => t.status === 'open');
}

export function countByPriority(tasks) {
  const counts = { both: 0, important: 0, urgent: 0, nice: 0 };
  for (const t of openTasks(tasks)) counts[t.priority] += 1;
  return counts;
}

export function normalTitle(title) {
  return String(title || '').trim().toLowerCase().replace(/\s+/g, ' ');
}

export function sameTitle(title, tasks) {
  const n = normalTitle(title);
  if (!n) return null;
  return tasks.find((t) => normalTitle(t.title) === n) || null;
}

export function isUrgentByDate(task, todayKey, settings = DEFAULT_SETTINGS) {
  if (!task.deadline) return false;
  return daysUntil(task.deadline, todayKey) < settings.urgentWindowDays;
}

// Returns a list of problems. An empty list means the task can be saved.
// Only the name is needed (v2.0): the app fills in the rest and never blocks on levels or deadlines.
export function validateTask(task, allTasks) {
  const problems = [];
  if (!task.title || !task.title.trim()) problems.push('Give the task a name.');
  const others = allTasks.filter((t) => t.id !== task.id && t.status === 'open');
  const sameName = sameTitle(task.title, others);
  if (task.status !== 'done' && sameName) problems.push(`"${sameName.title}" is already in your list.`);
  return problems;
}

// ---------- the app decides the level (v2.0) ----------
// You only mark what is important. The deadline decides what is urgent.

// Older tasks (before v2.0) only had a level: ★! and ★ meant important.
export function isImportant(task) {
  if (task.important !== undefined) return !!task.important;
  return task.priority === 'both' || task.priority === 'important';
}

export function levelOf(task, todayKey, settings = DEFAULT_SETTINGS) {
  const important = isImportant(task);
  const urgent = isUrgentByDate(task, todayKey, settings);
  if (important && urgent) return 'both';
  if (important) return 'important';
  if (urgent) return 'urgent';
  return 'nice';
}

// The fields to set on a task so its level matches today.
export function levelFields(task, todayKey, settings = DEFAULT_SETTINGS) {
  const important = isImportant(task);
  return { important, priority: levelOf({ ...task, important }, todayKey, settings), promotionBlocked: false };
}

// Most pressing first: level, then nearest deadline (overdue first), then goal order
// (the first goal in your list matters most; "Keep life running" last), then oldest.
export function rankTasks(tasks, goals = []) {
  const order = new Map(goals.map((g, i) => [g.id, g.id === 'life' ? 999 : i]));
  return [...tasks].sort((a, b) => {
    const p = PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority);
    if (p !== 0) return p;
    const d = (a.deadline || '9999').localeCompare(b.deadline || '9999');
    if (d !== 0) return d;
    const g = (order.has(a.goalId) ? order.get(a.goalId) : 500) - (order.has(b.goalId) ? order.get(b.goalId) : 500);
    if (g !== 0) return g;
    return (a.createdAt || '').localeCompare(b.createdAt || '');
  });
}

// The day the app proposes: up to 2 Focus tasks (the important ones), then the rest of the
// slots from what is due soon. Starred calendar items of that day always come, at their own time.
// Returns ids, plus why each was picked: { important, days } (days until the deadline, or null).
// exclude: ids already planned on another day (for example today's tasks still ahead).
// gentle: the first day back after time away. One small thing (see smallPick), plus anything due
// that very day and its starred calendar items. Overdue tasks are not pushed in; they wait for a normal day.
export function proposeDay({ tasks, goals = [], dayKey, slots = 3, settings = DEFAULT_SETTINGS, exclude = [], gentle = false }) {
  const open = tasks.filter((t) => t.status === 'open' && !exclude.includes(t.id)
    && !(t.eventRef && t.eventRef.date !== dayKey)
    && !(t.fixedDate && t.fixedDate !== dayKey));
  const ranked = rankTasks(open, goals);
  const calendar = ranked.filter((t) => t.eventRef && t.eventRef.date === dayKey);
  const why = (list) => {
    const out = {};
    list.forEach((t) => { out[t.id] = { important: isImportant(t), days: t.deadline ? daysUntil(t.deadline, dayKey) : null }; });
    return out;
  };
  if (gentle) {
    const others = ranked.filter((t) => !calendar.includes(t));
    const one = smallPick(others, dayKey);
    const focus = [one, ...others.filter((t) => t.deadline === dayKey && t !== one)].filter(Boolean);
    return { focus: focus.map((t) => t.id), also: [], calendar: calendar.map((t) => t.id), why: why([...focus, ...calendar]) };
  }
  const rest = ranked.filter((t) => !calendar.includes(t) && t.priority !== 'nice');
  const focus = rest.filter((t) => t.priority === 'both' || t.priority === 'important').slice(0, 2);
  // No important task: the most pressing ones become the focus.
  rest.filter((t) => !focus.includes(t)).slice(0, 2 - focus.length).forEach((t) => focus.push(t));
  const left = rest.filter((t) => !focus.includes(t));
  // Anything due that day or overdue always comes, even past the usual number of slots.
  const dueNow = left.filter((t) => t.deadline && daysUntil(t.deadline, dayKey) <= 0);
  const max = settings.daySlotsMax - calendar.length - focus.length;
  const room = Math.max(0, Math.min(max, Math.max(slots - focus.length, dueNow.length)));
  const also = [...dueNow, ...left.filter((t) => !dueNow.includes(t))].slice(0, room);
  // Nothing important or due soon: offer the top tasks for later, so the day is never empty.
  if (!focus.length && !also.length) {
    ranked.filter((t) => !calendar.includes(t)).slice(0, Math.min(slots, Math.max(0, settings.daySlotsMax - calendar.length))).forEach((t) => also.push(t));
  }
  return { focus: focus.map((t) => t.id), also: also.map((t) => t.id), calendar: calendar.map((t) => t.id), why: why([...focus, ...also, ...calendar]) };
}

// Of the 3 most pressing tasks (already ranked), the shortest one. Easier to start after time away.
function smallestOfTop(ranked) {
  const top = ranked.slice(0, 3);
  if (!top.length) return null;
  return top.reduce((best, t) => ((t.minutes || 30) < (best.minutes || 30) ? t : best), top[0]);
}

// The one small thing (ranked list in): something due that day comes first (the shortest of those);
// otherwise the shortest of the 3 most pressing, not counting "later" tasks; otherwise the top task.
function smallPick(ranked, dayKey) {
  const due = ranked.filter((t) => t.deadline === dayKey);
  return smallestOfTop(due) || smallestOfTop(ranked.filter((t) => t.priority !== 'nice')) || ranked[0] || null;
}

// ---------- a deadline said in the title ----------

const WEEKDAYS = [
  ['sunday', 'domingo'], ['monday', 'lunes'], ['tuesday', 'martes'], ['wednesday', 'miercoles', 'miércoles'],
  ['thursday', 'jueves'], ['friday', 'viernes'], ['saturday', 'sabado', 'sábado'],
];
const MONTHS = [
  ['jan', 'january', 'ene', 'enero'], ['feb', 'february', 'febrero'], ['mar', 'march', 'marzo'], ['apr', 'april', 'abr', 'abril'],
  ['may', 'mayo'], ['jun', 'june', 'junio'], ['jul', 'july', 'julio'], ['aug', 'august', 'ago', 'agosto'],
  ['sep', 'sept', 'september', 'septiembre', 'setiembre'], ['oct', 'october', 'octubre'], ['nov', 'november', 'noviembre'], ['dec', 'december', 'dic', 'diciembre'],
];
const LEAD = '(?:by|on|due|before|until|for|para(?:\\s+el)?|el|antes\\s+del?|hasta\\s+el)';

function monthIndex(word) {
  const w = word.toLowerCase().replace(/\.$/, '');
  return MONTHS.findIndex((names) => names.includes(w));
}

// "Send CV to Ana tomorrow" -> { title: 'Send CV to Ana', deadline: tomorrow }.
// Only reads a date at the start or the end of the title, so words in the middle stay.
export function parseDeadline(title, todayKey) {
  const text = String(title || '').trim();
  const day = WEEKDAYS.flat().join('|');
  const month = MONTHS.flat().join('|');
  const weekday = (m, plus = 0) => {
    const want = WEEKDAYS.findIndex((names) => names.includes(m.toLowerCase()));
    const now = parseDateKey(todayKey).getDay();
    return addDays(todayKey, ((want - now + 7) % 7) + plus);
  };
  // lead: at the start, the form needs "on", "el", "by"... before it ("Sunday school prep" stays as it is).
  const forms = [
    { re: `(?:today|hoy)`, at: () => todayKey },
    // "mañana" after "la" or "de" means "morning" ("correr en la mañana").
    { re: `(?<!\\b(?:la|de|esta|en)\\s)(?:tomorrow|ma[ñn]ana)`, at: () => addDays(todayKey, 1) },
    { re: `(?:next\\s+week|la\\s+pr[oó]xima\\s+semana|la\\s+semana\\s+que\\s+viene)`, at: () => addDays(todayKey, 7) },
    { re: `next\\s+(${day})`, at: (m) => weekday(m[1], 7), lead: true },
    { re: `this\\s+(${day})`, at: (m) => weekday(m[1]), lead: true },
    { re: `(${day})`, at: (m) => weekday(m[1]), lead: true },
    { re: `(${month})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?`, at: (m) => dateIn(todayKey, monthIndex(m[1]), Number(m[2])) },
    { re: `(\\d{1,2})\\s+(?:de\\s+)?(${month})\\.?`, at: (m) => dateIn(todayKey, monthIndex(m[2]), Number(m[1])) },
  ];
  for (const f of forms) {
    const end = new RegExp(`(?:[\\s,]+${LEAD})?[\\s,]+${f.re}[.!]?$`, 'iu');
    const start = new RegExp(`^${f.lead ? `${LEAD}\\s+` : `(?:${LEAD}\\s+)?`}${f.re}[\\s,:]+`, 'iu');
    for (const [re, atStart] of [[end, false], [start, true]]) {
      const m = text.match(re);
      if (!m) continue;
      const inner = m[0].match(new RegExp(f.re, 'iu'));
      const deadline = f.at(inner);
      if (!deadline) continue;
      const rest = text.replace(re, ' ').trim();
      // Keep a one-word title whole ("Plan Saturday" is a task name, not a date).
      if (rest.length < 2 || !/\s/.test(rest)) continue;
      // Only capitalize when the start was cut, and never a word like "iPhone".
      const title = atStart && /^[a-zñáéíóú][^A-Z]/.test(rest) ? rest.charAt(0).toUpperCase() + rest.slice(1) : rest;
      return { title, deadline };
    }
  }
  return { title: text, deadline: '' };
}

// A month and day on or after today (next year if it already passed).
function dateIn(todayKey, monthIdx, dayNum) {
  if (monthIdx < 0 || dayNum < 1 || dayNum > 31) return '';
  const [y] = todayKey.split('-').map(Number);
  let key = toDateKey(new Date(y, monthIdx, dayNum));
  if (key < todayKey) key = toDateKey(new Date(y + 1, monthIdx, dayNum));
  return key;
}

export function isStale(task, todayKey, settings = DEFAULT_SETTINGS) {
  if (task.status !== 'open') return false;
  if (task.priority !== 'important' && task.priority !== 'both') return false;
  const since = task.lastTouchedAt || task.createdAt;
  if (!since) return false;
  return daysUntil(todayKey, since.slice(0, 10)) >= settings.staleDays;
}

export function sortForPlanning(tasks) {
  return [...tasks].sort((a, b) => {
    const p = PRIORITY_ORDER.indexOf(a.priority) - PRIORITY_ORDER.indexOf(b.priority);
    if (p !== 0) return p;
    return (a.deadline || '9999').localeCompare(b.deadline || '9999');
  });
}

// ---------- time needed for a day ----------

export function dayTimeNeeded(tasks, settings = DEFAULT_SETTINGS) {
  let work = 0;
  let commute = 0;
  for (const t of tasks) {
    work += t.minutes || 0;
    if (t.place === 'commute') commute += settings.commuteMinutes;
  }
  return { work, commute, total: work + commute };
}

// ---------- calendar colors ----------

// Blue = do it now / really important. Green = should do, flexible.
// Yellow = might be useful.
export function colorForTasks(tasks) {
  if (tasks.some((t) => t.priority === 'both' || t.priority === 'urgent')) return 'blue';
  if (tasks.some((t) => t.priority === 'important')) return 'green';
  return 'yellow';
}

// ---------- your own calendar events ----------

// event: { id, title, date: 'YYYY-MM-DD', start: 'HH:MM', minutes, mode: 'online' | 'in_person',
//          commute: boolean, repeat: 'none' | 'weekly' }
export function eventsOn(events, dateKey) {
  const weekday = parseDateKey(dateKey).getDay();
  return (events || []).filter((e) => {
    if (e.date === dateKey) return true;
    if (e.repeat !== 'weekly' || e.date > dateKey) return false;
    if (e.until && dateKey > e.until) return false;
    return parseDateKey(e.date).getDay() === weekday;
  }).sort((a, b) => a.start.localeCompare(b.start));
}

// ---------- end of block review ----------

// outcomes: { [taskId]: { result: 'done' | 'working' | 'not_started', reason } }
export function applyReview(tasks, outcomes, nowIso) {
  const log = [];
  const updated = tasks.map((t) => {
    const o = outcomes[t.id];
    if (!o) return t;
    log.push({ at: nowIso, taskId: t.id, title: t.title, result: o.result, reason: o.reason || null });
    if (o.result === 'done') {
      return { ...t, status: 'done', doneAt: nowIso, lastTouchedAt: nowIso };
    }
    if (o.result === 'working') {
      return { ...t, lastTouchedAt: nowIso, lastReason: o.reason || null };
    }
    return {
      ...t,
      pushCount: (t.pushCount || 0) + 1,
      lastReason: o.reason || null,
    };
  });
  return { tasks: updated, log };
}

// ---------- first steps without AI ----------

// A plain template so "first minute" always has something, even without Claude.
// Two kinds of first minutes: at a computer, or away from one.
export function templateSteps(title, place, computer = place !== 'commute') {
  const name = (title || 'the task').trim();
  if (computer) {
    const setup = place === 'silent' ? 'Find a quiet spot, close all windows and tabs' : 'Close all windows and tabs, phone face down';
    return [setup, `Open only what you need for: ${name}`, 'Do the first small piece for 60 seconds'];
  }
  const setup = {
    commute: 'Check the route and when you need to leave',
    silent: 'Find a quiet spot and put your phone away',
  }[place] || 'Put your phone away and clear your space';
  return [setup, `Get out what you need for: ${name}`, 'Do the first small piece for 60 seconds'];
}

// "Write the essay" -> "Part 2 of Write the essay"; "Part 2 of X" -> "Part 3 of X". Skips names already taken.
export function nextPartTitle(title, tasks = []) {
  const m = String(title || '').trim().match(/^part (\d+) of (.+)$/i);
  const base = m ? m[2] : String(title || '').trim();
  let n = m ? Number(m[1]) + 1 : 2;
  while (sameTitle(`Part ${n} of ${base}`, openTasks(tasks))) n += 1;
  return `Part ${n} of ${base}`;
}

// Minutes of calendar time booked between two hours (overlaps counted once).
export function busyMinutes(items, fromHour = 8, toHour = 22) {
  const lo = fromHour * 60;
  const hi = toHour * 60;
  const spans = items
    .map((i) => [Math.max(lo, toMinutes(i.start) - (i.commute ? (i.commuteMinutes || 0) : 0)), Math.min(hi, toMinutes(i.start) + i.minutes)])
    .filter(([a, b]) => b > a)
    .sort((x, y) => x[0] - y[0]);
  let total = 0;
  let end = -1;
  for (const [a, b] of spans) {
    if (a >= end) { total += b - a; end = b; } else if (b > end) { total += b - end; end = b; }
  }
  return total;
}

// Removes list markers only: "- ", "* ", "• ", "1. ", "2) ", "[ ] ", "[x] ". Keeps "2027 budget" or "Xerox".
export function cleanListLine(line) {
  return String(line || '').replace(/^\s*(?:[*•]\s*|-(?=\s|\p{L})\s*)?(?:\d+[.)]\s+)?(?:\[[ xX]?\]\s*)?/u, '').trim();
}

// Side-by-side columns for events that overlap (like Google Calendar).
// items: [{ start: minutes, minutes }] -> [{ lane, of }] in the same order.
export function layoutLanes(items) {
  const order = items.map((it, i) => ({ i, a: it.start, b: it.start + Math.max(it.minutes, 15) })).sort((x, y) => x.a - y.a || y.b - x.b);
  const out = new Array(items.length);
  let group = [];
  let groupEnd = -1;
  const close = () => { const of = Math.max(...group.map((g) => out[g.i].lane)) + 1; group.forEach((g) => { out[g.i].of = of; }); group = []; };
  for (const ev of order) {
    if (group.length && ev.a >= groupEnd) close();
    const busy = new Set(group.filter((g) => g.b > ev.a).map((g) => out[g.i].lane));
    let lane = 0;
    while (busy.has(lane)) lane += 1;
    out[ev.i] = { lane, of: 1 };
    group.push(ev);
    groupEnd = Math.max(groupEnd, ev.b);
  }
  if (group.length) close();
  return out;
}

// First free start time (every 15 min) for something `minutes` long, from `from` until `until` (minutes of the day).
// busy: [{ start: 'HH:MM', minutes, commute }]. `before` is extra time needed before it (commute).
export function findFreeSlot(minutes, busy, from, until = 22 * 60, before = 0, commuteMinutes = 30) {
  const spans = busy.map((b) => [toMinutes(b.start) - (b.commute ? commuteMinutes : 0), toMinutes(b.start) + b.minutes]);
  for (let s = Math.ceil((from + before) / 15) * 15; s + minutes <= until; s += 15) {
    if (!spans.some(([a, b]) => s - before < b && s + minutes > a)) return toHHMM(s);
  }
  return null;
}

// ---------- talking: notes first, tasks only when named ----------

// The word "task" (or "tarea") marks a task only at the start of a sentence,
// after a comma, colon or semicolon, or right after "and / also / then / y / también / luego".
const LINKS = '(?:and|also|then|y|también|tambien|luego)';
const TASK_WORD = new RegExp(
  `(?<=^\\s*|[.!?\\n,;:]\\s*|(?<![\\p{L}])${LINKS}\\s+)(?:new\\s+|nueva\\s+)?(?:task|tarea)(?![\\p{L}])\\s*[:.,\\-–]?\\s*`,
  'giu'
);

// "So tired. Task: email the professor. Ugh." -> ['Email the professor']
export function explicitTasks(text) {
  const s = String(text || '');
  const hits = [...s.matchAll(TASK_WORD)];
  const out = [];
  hits.forEach((m, i) => {
    let piece = s.slice(m.index + m[0].length, i + 1 < hits.length ? hits[i + 1].index : s.length);
    const stop = piece.search(/[.!?](?=\s|$)|\n/);
    if (stop >= 0) piece = piece.slice(0, stop);
    piece = piece.replace(/[\s,;:]+$/, '').replace(new RegExp(`\\s+${LINKS}$`, 'iu'), '').replace(/[\s,;:]+$/, '').trim();
    if (piece.length < 2) return;
    const title = piece.charAt(0).toUpperCase() + piece.slice(1);
    if (!out.some((o) => normalTitle(o) === normalTitle(title))) out.push(title);
  });
  return out.slice(0, 10);
}

// A starting deadline when a task comes from talking: ★! and ! tomorrow, ★ in a week, 🤔 none.
export function defaultDeadline(priority, todayKey) {
  if (priority === 'both' || priority === 'urgent') return addDays(todayKey, 1);
  if (priority === 'important') return addDays(todayKey, 7);
  return '';
}

// ---------- 12-hour time ----------

// '14:30' -> '2:30 PM'
export function to12h(hhmm) {
  if (!hhmm) return '';
  const [h, m] = hhmm.split(':').map(Number);
  const ap = h >= 12 ? 'PM' : 'AM';
  const h12 = h % 12 === 0 ? 12 : h % 12;
  return `${h12}:${String(m).padStart(2, '0')} ${ap}`;
}

// (2, 30, 'PM') -> '14:30'
export function from12h(h12, minute, ap) {
  let h = Number(h12) % 12;
  if (ap === 'PM') h += 12;
  return `${String(h).padStart(2, '0')}:${String(Number(minute)).padStart(2, '0')}`;
}

// Reads '2:30 PM', '2 pm', '14:30' or '8:00' -> '14:30' / '08:00'. Returns null if unclear.
export function parseTime(text) {
  const t = String(text || '').trim().toUpperCase();
  const m = t.match(/^(\d{1,2})(?::(\d{2}))?\s*(AM|PM)?$/);
  if (!m) return null;
  const h = Number(m[1]);
  const min = Number(m[2] || 0);
  if (min > 59) return null;
  if (m[3]) return h >= 1 && h <= 12 ? from12h(h, min, m[3]) : null;
  return h <= 23 ? `${String(h).padStart(2, '0')}:${String(min).padStart(2, '0')}` : null;
}

// ---------- small helpers for words ----------

export function formatMinutes(total) {
  const h = Math.floor(total / 60);
  const m = total % 60;
  if (h === 0) return `${m} min`;
  if (m === 0) return `${h}h`;
  return `${h}h ${m}m`;
}

// ---------- coming back after time away ----------

// The last day before today you actually used the app. Falls back to the latest day
// with a log entry or plan when the app has not recorded opens yet.
export function lastActiveDay(todayKey, { lastOpen = null, days = {}, log = [] } = {}) {
  if (lastOpen && lastOpen < todayKey) return lastOpen;
  const seen = [];
  Object.entries(days).forEach(([key, day]) => {
    if (key < todayKey && day && (day.taskIds || []).length) seen.push(key);
  });
  log.forEach((l) => { if (l.date && l.date < todayKey) seen.push(l.date); });
  return seen.sort().pop() || null;
}

// True for the first day back after gentleGapDays or more away (see returns in app.js).
// Coming back in the evening (8 PM on, when the app points to tomorrow) makes tomorrow small too.
export function isGentleDay(returns = [], dayKey, settings = DEFAULT_SETTINGS) {
  const eve = addDays(dayKey, -1);
  return (returns || []).some((r) => r.gapDays >= settings.gentleGapDays
    && (r.date === dayKey || (r.date === eve && r.hour >= 20)));
}

// The one small thing to offer when coming back (see smallPick), from the open tasks for that day
// (not calendar items of another day).
export function gentlePick(tasks, goals = [], todayKey) {
  const open = (tasks || []).filter((t) => t.status === 'open'
    && !(t.eventRef && t.eventRef.date !== todayKey)
    && !(t.fixedDate && t.fixedDate !== todayKey));
  return smallPick(rankTasks(open, goals), todayKey);
}

// ---------- the Pause button: what the app says when you are stuck ----------
// Plain words, no shame, and every answer ends in one small action.
// offers: 'step' (start one minute), 'break' (a planned break), 'worry' (write it down, never a task).
export const PAUSE = {
  break: { label: 'I want a break', text: 'Good call. Pick how long, and I will call you back.', offers: ['break'] },
  avoiding: {
    label: "I'm avoiding something",
    text: "Avoiding is normal. Your brain is dodging a bad feeling, not being lazy. You don't have to finish it. Just touch it for one minute.",
    offers: ['step', 'break'],
  },
  anxious: {
    label: "I'm anxious",
    text: 'Anxiety makes a task look bigger than it is. Take three slow breaths, then put the worry on paper so it leaves your head.',
    note: 'If this feeling stays for weeks, tell your doctor or therapist.',
    offers: ['worry', 'step'],
  },
  tired: {
    label: "I'm tired",
    text: 'Low energy is real, not a failure. Do the easiest thing for one minute, or take a real break and come back.',
    offers: ['step', 'break'],
  },
  overwhelmed: {
    label: 'Too much at once',
    text: "You don't need the whole list, only the next step. Here it is.",
    offers: ['step'],
  },
};

export const BREAK_KINDS = ['Chess', 'Instagram', 'Walk', 'Rest', 'Other'];
export const BREAK_MINUTES = [10, 20, 30];

// The break running now: the last one you have not come back from. null if none.
export function activeBreak(moments = []) {
  const last = [...(moments || [])].reverse().find((m) => m.kind === 'break');
  return last && !last.backAt ? last : null;
}

// 'running' until endAt, then 'over' (time to come back). After 6 hours with no answer it is 'old':
// the app closes it quietly instead of greeting you about a break from hours ago.
export function breakState(b, nowMs) {
  if (!b || b.backAt) return null;
  const end = Date.parse(b.endAt);
  if (nowMs < end) return 'running';
  return nowMs - end > 6 * 3600000 ? 'old' : 'over';
}

// ---------- the self-test: how fast work really starts ----------

// Minutes between a task's planned time and the moment it was started. Negative means early.
// null when the task had no time that day.
export function startDelay(plannedHHMM, startedAt) {
  if (!plannedHHMM) return null;
  const d = new Date(startedAt);
  if (Number.isNaN(d.getTime())) return null;
  return d.getHours() * 60 + d.getMinutes() - toMinutes(plannedHHMM);
}

function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : Math.round((s[mid - 1] + s[mid]) / 2);
}

// The numbers for the self-test, from the saved starts. Only the first start of a task on a day counts.
// Starts saved before v2.2 have no delay of their own: they use the time the task has in that day's plan.
// delay is in minutes after the planned time; sinceOpen is seconds from opening the app to the start.
export function startStats(moments = [], days = {}, fromKey = null) {
  const seen = new Set();
  const dayKeys = new Set();
  const delays = [];
  const opens = [];
  // From v2.2 a start counts once he taps that he began (began). A start screen that only opened,
  // by itself or by a stray tap, is not a start. Older starts have no such tap: they count when opened.
  const when = (m) => m.began || (m.auto || m.v === 2 ? null : m.at);
  [...(moments || [])].filter((m) => m && m.kind === 'start' && when(m))
    .sort((a, b) => (when(a) < when(b) ? -1 : 1))
    .forEach((m) => {
      const key = toDateKey(new Date(when(m)));
      if (fromKey && key < fromKey) return;
      const once = `${key}|${m.taskId}`;
      if (seen.has(once)) return;
      seen.add(once);
      dayKeys.add(key);
      const delay = typeof m.delay === 'number' ? m.delay : startDelay(((days[key] || {}).times || {})[m.taskId], when(m));
      if (delay !== null) delays.push(delay);
      if (typeof m.sinceOpen === 'number' && !m.auto) opens.push(m.sinceOpen);
    });
  return { starts: seen.size, days: dayKeys.size, timed: delays.length, medianDelay: median(delays), medianSinceOpen: median(opens) };
}

// Today as one list in time order: the day's tasks and its calendar events together.
// tasks: [{ id, start: 'HH:MM' | null, minutes, status }], events: [{ id, start: 'HH:MM' }].
// Things without a time come last, in the order given. One open task is "next", the one thing Today
// puts on top: the task whose own time is running now (now = minutes since midnight), so the card,
// the header and the automatic start all name the same task; otherwise the first open one.
export function dayLine(tasks = [], events = [], now = null) {
  const rows = [
    ...tasks.map((t, i) => ({ kind: 'task', id: t.id, start: t.start || null, done: t.status === 'done', order: i, minutes: t.minutes || 30 })),
    ...events.map((e, i) => ({ kind: 'event', id: e.id, start: e.start || null, done: false, order: tasks.length + i })),
  ];
  rows.sort((a, b) => {
    if (a.start && b.start) return toMinutes(a.start) - toMinutes(b.start) || a.order - b.order;
    if (a.start) return -1;
    if (b.start) return 1;
    return a.order - b.order;
  });
  const open = rows.filter((r) => r.kind === 'task' && !r.done);
  const running = now === null ? null
    : [...open].reverse().find((r) => r.start && toMinutes(r.start) <= now && now < toMinutes(r.start) + r.minutes);
  const next = running || open[0];
  return rows.map(({ order, minutes, ...r }) => ({ ...r, next: !!next && r.kind === 'task' && r.id === next.id }));
}

// ---------- Plan: not a day to build, only what matters and how soon ----------

// ---------- the goal on each task (v2.5) ----------
// goalBy: 'me' (he picked it), 'ai' (Claude picked it) or null (nobody yet). Tasks from before v2.5
// have no goalBy: a goal other than "Keep life running" counts as his pick.
export function goalPickedBy(task) {
  if (task.goalBy !== undefined) return task.goalBy;
  return task.goalId && task.goalId !== 'life' ? 'me' : null;
}

// What the small oval says: the goal's number in his order (1 = first), 'life', or '?' when unclear.
export function goalTag(task, goals = []) {
  if (!goalPickedBy(task)) return '?';
  if (task.goalId === 'life') return 'life';
  const order = goals.filter((g) => g.id !== 'life');
  const i = order.findIndex((g) => g.id === task.goalId);
  return i === -1 ? '?' : String(i + 1);
}

// Open tasks the AI should look at: nobody picked their goal yet.
// Also tasks whose goal was deleted.
export function tasksNeedingGoal(tasks = [], goals = null) {
  const known = goals ? new Set(goals.map((g) => g.id)) : null;
  return tasks.filter((t) => t.status === 'open' && !t.eventRef && (!goalPickedBy(t) || (known && !known.has(t.goalId))));
}

// One list for the Plan page: matters = starred, rest = everything else, both in the order the app
// would do them (rankTasks). Starred meetings are left out: they live on the calendar.
export function planList(tasks = [], goals = []) {
  const ranked = rankTasks((tasks || []).filter((t) => t.status === 'open' && !t.eventRef), goals);
  return { matters: ranked.filter((t) => isImportant(t)), rest: ranked.filter((t) => !isImportant(t)) };
}

// "How soon" as a few plain choices instead of a date picker. "This week" means Friday.
// On Saturday and Sunday this week is over: the coming Friday is "Next week" and there is no later choice.
export function dueChoices(todayKey) {
  const weekday = parseDateKey(todayKey).getDay();
  const weekend = weekday === 0 || weekday === 6;
  const friday = addDays(todayKey, (5 - weekday + 7) % 7);
  const all = [
    { key: 'none', label: 'No date', deadline: '' },
    { key: 'today', label: 'Today', deadline: todayKey },
    { key: 'tomorrow', label: 'Tomorrow', deadline: addDays(todayKey, 1) },
    ...(weekend ? [{ key: 'next', label: 'Next week', deadline: friday }]
      : [{ key: 'week', label: 'This week', deadline: friday }, { key: 'next', label: 'Next week', deadline: addDays(friday, 7) }]),
  ];
  // On Thursday and Friday "This week" would repeat Tomorrow or Today: leave it out.
  return all.filter((c, i) => all.findIndex((x) => x.deadline === c.deadline) === i);
}

// Which of those choices a task's deadline is. A past deadline counts as today. Any other day is 'date'.
export function dueKey(deadline, todayKey) {
  if (!deadline) return 'none';
  if (deadline <= todayKey) return 'today';
  const hit = dueChoices(todayKey).find((c) => c.deadline === deadline);
  return hit ? hit.key : 'date';
}

// ---------- the Follower: one agent that watches the whole day (plain rules, no AI) ----------
// It only sees what happens in the app: play, planning, and whether work starts.
// It does not tell him to go away. It changes how the game plays.

export const FOLLOW = {
  soonMinutes: 45,    // a meeting or planned task this close makes play "tight"
  muchPlay: 30,       // minutes of play in a day after which play is "tight"
  lineAt: [25, 45],   // minutes of play at which one kind line appears, between games
  planLimit: 10,      // minutes in Today's Planning without a start
  lifeLimit: 20,      // minutes in Life Planning without a start
  sessionGap: 5,      // minutes between two games that still count as one sitting
  convertMinutes: 10, // a start this soon after play counts as "play turned into work"
};

// How the next game should feel. tight: something is close, or it has been a lot. free: nothing is close.
// nowMin and nextStartMin are minutes since midnight; nextStartMin is the next meeting or planned task today.
// inMeeting: a calendar event is going on now. lateOpen: a planned task's time has begun and it is still open.
// dueNoPlan: tasks due today and no plan yet.
export function playMode({ nowMin = 0, nextStartMin = null, inMeeting = false, lateOpen = false, dueNoPlan = false, playedMin = 0 } = {}, f = FOLLOW) {
  if (inMeeting) return { mode: 'tight', why: 'now' }; // a meeting is going on right now
  if (nextStartMin !== null && nextStartMin >= nowMin && nextStartMin - nowMin <= f.soonMinutes) return { mode: 'tight', why: 'soon' };
  if (lateOpen) return { mode: 'tight', why: 'late' };
  if (dueNoPlan) return { mode: 'tight', why: 'due' };
  if (playedMin >= f.muchPlay) return { mode: 'tight', why: 'much' };
  return { mode: 'free', why: 'free' };
}

// How many of the last games in a row ended the same way. results: oldest first, 'win' | 'loss' | other.
export function streak(results = [], kind = 'win') {
  let n = 0;
  for (let i = results.length - 1; i >= 0 && results[i] === kind; i -= 1) n += 1;
  return n;
}

// The chess opponent. He never picks it. Tight: strong, so a game ends fast.
// Free: easy, so he stays here; wins in a row make it stronger so a winning streak does not pull him in.
export function chessLevel(mode, results = []) {
  if (mode === 'tight') return 'strong';
  const wins = streak(results, 'win');
  return wins >= 3 ? 'strong' : wins >= 2 ? 'even' : 'easy';
}

// Sudoku: a quick small grid when it is tight, a full one when he is free.
export function sudokuSize(mode) { return mode === 'tight' ? 6 : 9; }

// One game's minutes (never more than an hour, so a game left open overnight does not count as play).
function gameMinutes(m, nowMs) {
  const end = m.endAt ? Date.parse(m.endAt) : nowMs;
  return Math.max(0, Math.min(60, (end - Date.parse(m.at)) / 60000));
}

// Minutes played on one day (local day), including a game still going.
export function playMinutes(moments = [], dayKey, nowMs = Date.now()) {
  return Math.round((moments || []).filter((m) => m.kind === 'play' && m.at && toDateKey(new Date(m.at)) === dayKey)
    .reduce((sum, m) => sum + gameMinutes(m, nowMs), 0));
}

// The results of today's finished games of one kind, oldest first. 'left' is a pause (he looked away,
// the phone locked), not a result: it never breaks a streak.
export function playResults(moments = [], dayKey, game = 'chess') {
  return (moments || []).filter((m) => m.kind === 'play' && m.game === game && m.endAt && m.result !== 'left' && toDateKey(new Date(m.at)) === dayKey)
    .sort((a, b) => (a.at < b.at ? -1 : 1)).map((m) => m.result);
}

// The one kind line, only when it is a lot: at 25 and 45 minutes of play in a day, each once a day.
// said: the marks already shown today (from the saved nudges). Returns the mark to show now, or null.
export function playLine(playedMin, said = [], f = FOLLOW) {
  // Once a later mark was said, the earlier ones are behind him: never two lines for two games in a row.
  const last = Math.max(0, ...f.lineAt.filter((m) => said.includes(`play${m}`)));
  const due = f.lineAt.filter((m) => playedMin >= m && m > last);
  return due.length ? `play${due[due.length - 1]}` : null;
}

// Over-planning: minutes in a planning section without starting anything. Each once per sitting.
export function planLine(section, minutes, f = FOLLOW) {
  if (section === 'today' && minutes >= f.planLimit) return 'plan';
  if (section === 'life' && minutes >= f.lifeLimit) return 'life';
  return null;
}

// The numbers for the play test. A sitting is a run of games less than 5 minutes apart.
// It "turned into work" when a task was really started (began) within 10 minutes after its last game.
export function playStats(moments = [], fromKey = null, f = FOLLOW) {
  const games = (moments || []).filter((m) => m.kind === 'play' && m.at && m.endAt && (!fromKey || toDateKey(new Date(m.at)) >= fromKey))
    .sort((a, b) => (a.at < b.at ? -1 : 1));
  const starts = (moments || []).filter((m) => m.kind === 'start' && (m.began || (!m.v && !m.auto))).map((m) => Date.parse(m.began || m.at));
  const sittings = [];
  games.forEach((g) => {
    const last = sittings[sittings.length - 1];
    if (last && Date.parse(g.at) - last.end <= f.sessionGap * 60000) { last.end = Date.parse(g.endAt); last.games += 1; }
    else sittings.push({ end: Date.parse(g.endAt), games: 1 });
  });
  const turned = sittings.filter((s) => starts.some((t) => t >= s.end && t - s.end <= f.convertMinutes * 60000)).length;
  const days = new Set(games.map((g) => toDateKey(new Date(g.at))));
  const minutes = Math.round(games.reduce((sum, g) => sum + gameMinutes(g, Date.parse(g.endAt)), 0));
  return {
    games: games.filter((g) => g.result !== 'left').length, sittings: sittings.length, days: days.size, minutes,
    perDay: days.size ? Math.round(minutes / days.size) : 0,
    turned, share: sittings.length ? Math.round((turned / sittings.length) * 100) : null,
  };
}

// The Follower's memory in a few lines: small enough to hand to an AI later for a few hundred tokens.
export function followerSummary({ moments = [], days = {}, todayKey, nowMs = Date.now() } = {}) {
  const from = addDays(todayKey, -6);
  const p = playStats(moments, from);
  const s = startStats(moments, days, from);
  const nudges = (moments || []).filter((m) => m.kind === 'nudge' && m.at && toDateKey(new Date(m.at)) >= from);
  const did = (k) => nudges.filter((n) => n.did === k).length;
  const visits = (moments || []).filter((m) => m.kind === 'visit' && m.at && toDateKey(new Date(m.at)) >= from);
  const spent = (sec) => Math.round(visits.filter((v) => v.section === sec).reduce((sum, v) => sum + (v.minutes || 0), 0));
  return [
    `Last 7 days, up to ${todayKey}.`,
    `Play: ${p.minutes} min in ${p.games} game${p.games === 1 ? '' : 's'} on ${p.days} day${p.days === 1 ? '' : 's'} (${playMinutes(moments, todayKey, nowMs)} min today).`,
    `After play: ${p.share === null ? 'no sittings yet' : `${p.turned} of ${p.sittings} sittings were followed by a task start within 10 min (${p.share}%)`}.`,
    `Starts: ${s.starts} on ${s.days} day${s.days === 1 ? '' : 's'}${s.medianDelay === null ? '' : `, usually ${s.medianDelay} min after the planned time`}.`,
    `Planning time: ${spent('today')} min in Today's Planning, ${spent('life')} min in Life Planning.`,
    `Follower lines shown: ${nudges.length} (started a task ${did('start')}, planned play ${did('plan')}, kept going ${did('keep')}, no answer ${nudges.filter((n) => !n.did).length}).`,
  ].join('\n');
}

// What happened on one day: what got done (wins first) and how much is still open.
export function daySummary(dateKey, { days = {}, log = [], tasks = [] } = {}) {
  const planned = ((days[dateKey] && days[dateKey].taskIds) || []).map((id) => tasks.find((t) => t.id === id)).filter(Boolean);
  const done = [...new Set(log.filter((l) => l.date === dateKey && l.result === 'done').map((l) => l.title))];
  const open = planned.filter((t) => t.status === 'open').length;
  return { planned: planned.length, done, open };
}

// ---------- which day the Plan page opens on ----------

// Opens on the day that already has a plan, so a set plan never looks gone.
// With nothing planned, evenings (8 PM on) open on tomorrow.
export function defaultPlanDay(hour, todayCount, tomorrowCount) {
  if (hour >= 20) return 'tomorrow';
  if (todayCount > 0) return 'today';
  if (tomorrowCount > 0) return 'tomorrow';
  return 'today';
}

// ---------- keeping one copy in Google Drive ----------

// True when the data holds anything you made (not just the starting goal).
export function hasContent(data) {
  if (!data) return false;
  if ((data.tasks || []).length || (data.goals || []).length > 1 || (data.journal || []).length) return true;
  // v2.7: answers or a story in Direction count too, so a wiped device never trades them for an older copy.
  const d = data.direction;
  if (d && ((d.answers && typeof d.answers === 'object' && Object.keys(d.answers).length) || (Array.isArray(d.stories) && d.stories.length))) return true;
  return Object.values(data.days || {}).some((d) => d && (d.taskIds || []).length);
}

// What to do when this device meets the Drive copy.
// remoteSavedAt: when the Drive copy was saved (null if there is none).
// base: the version both sides had at the last sync (null on a device that never synced).
// localChanged: you changed something here since then.
// Returns 'none', 'push' (Drive gets this device), 'pull' (this device gets Drive) or 'ask'.
export function syncDecision({ remoteSavedAt = null, base = null, localChanged = false, localHasContent = false, remoteHasContent = false }) {
  if (!remoteSavedAt) return localChanged || localHasContent ? 'push' : 'none';
  if (remoteSavedAt === base) return localChanged ? 'push' : 'none';
  if (!localChanged) return 'pull';
  if (!remoteHasContent) return 'push';
  if (!localHasContent) return 'pull';
  return 'merge';
}

// Joins two copies that both changed since base (the copy both had at the last sync).
// Each task, goal, event and day is compared on its own: a side that did not touch it takes
// the other side's version; if both touched the same one, the newer copy wins for that one.
// Without a base (first sync), everything from both sides is kept.
export function mergeData(base, local, remote) {
  const b = base || {};
  const localNewer = (local.savedAt || '') >= (remote.savedAt || '');
  const same = (x, y) => JSON.stringify(x) === JSON.stringify(y);
  const pick = (x, l, r) => {
    if (same(l, r)) return l;
    if (base && same(l, x)) return r;
    if (base && same(r, x)) return l;
    if (l === undefined) return r; // only one side has it (no base): keep it
    if (r === undefined) return l;
    // No base to compare with: a task marked done or trashed stays that way.
    if (!base && l.status && r.status && l.status !== r.status) return l.status === 'open' ? r : l;
    return localNewer ? l : r;
  };
  // A set (like the tasks in a day): keep additions from both sides, removals from either side.
  const mergeSet = (x, l, r) => {
    const [bl, ll, rl] = [x || [], l || [], r || []];
    const removed = new Set(base ? bl.filter((id) => !ll.includes(id) || !rl.includes(id)) : []);
    return [...new Set([...ll, ...rl])].filter((id) => !removed.has(id));
  };
  const mergeMap = (x = {}, l = {}, r = {}) => {
    const out = {};
    new Set([...Object.keys(l), ...Object.keys(r)]).forEach((k) => {
      const v = pick(x[k], l[k], r[k]);
      if (v !== undefined) out[k] = v;
    });
    return out;
  };
  // A day with nothing planned and nothing set counts as no day at all.
  const realDay = (d) => (d && ((d.taskIds || []).length || d.set || (d.googleIds || []).length) ? d : undefined);
  // Days are joined field by field, so a plan made on one device is never replaced by the other's.
  const mergeDay = (x, l, r) => {
    [x, l, r] = [realDay(x), realDay(l), realDay(r)];
    if (!l && !r) return undefined;
    if (same(l, r)) return l;
    if (base && same(l, x)) return r;
    if (base && same(r, x)) return l;
    const [dx, dl, dr] = [x || {}, l || {}, r || {}];
    const out = {};
    new Set([...Object.keys(dl), ...Object.keys(dr)]).forEach((k) => {
      if (k === 'taskIds' || k === 'googleIds') out[k] = mergeSet(dx[k], dl[k], dr[k]);
      else if (k === 'times' || k === 'reviewed' || k === 'startShown') out[k] = mergeMap(dx[k], dl[k], dr[k]);
      else if (k === 'plan') out[k] = (localNewer ? dl.plan : dr.plan) || dl.plan || dr.plan || null; // rebuilt by the app
      else {
        const v = pick(dx[k], dl[k], dr[k]);
        if (v !== undefined) out[k] = v;
      }
    });
    out.taskIds = out.taskIds || [];
    out.set = !!(dl.set || dr.set);
    // The joined plan is not exactly what either device sent to Google Calendar.
    if (out.set && (!same(out.taskIds, dl.taskIds || []) || !same(out.taskIds, dr.taskIds || []))) out.planStale = true;
    return out;
  };
  // Tasks are compared without what the app computes (the level), so a device that only
  // recomputed levels never looks like it edited a task.
  const plain = (t) => (t && t.title !== undefined ? { ...t, priority: undefined, promotionBlocked: undefined, important: isImportant(t) } : t);
  const byId = (key) => {
    const map = (arr) => new Map((arr || []).map((v) => [v.id, v]));
    const [mb, ml, mr] = [map(b[key]), map(local[key]), map(remote[key])];
    const ids = [...new Set([...ml.keys(), ...mr.keys()])];
    return ids.map((id) => {
      const [x, l, r] = [mb.get(id), ml.get(id), mr.get(id)];
      if (key !== 'tasks') return pick(x, l, r);
      const v = pick(plain(x), plain(l), plain(r));
      return v === undefined ? undefined : same(v, plain(l)) ? l : same(v, plain(r)) ? r : v;
    }).filter((v) => v !== undefined);
  };
  const days = {};
  new Set([...Object.keys(local.days || {}), ...Object.keys(remote.days || {})]).forEach((k) => {
    const v = mergeDay((b.days || {})[k], (local.days || {})[k], (remote.days || {})[k]);
    if (v !== undefined) days[k] = v;
  });
  // Records that only grow: keep everything from both. (A return is one per day.)
  const union = (key) => {
    const seen = new Set();
    const id = key === 'returns' ? (v) => `${v.date}|${v.lastActive}` : key === 'moments' ? (v) => v.id : (v) => JSON.stringify(v);
    const all = [...(local[key] || []), ...(remote[key] || [])];
    if (key === 'returns') all.sort((a, z) => Number(!!z.plannedAfter) - Number(!!a.plannedAfter));
    // A moment (break, pause, start) is one per id. A finished break beats the same break still running;
    // otherwise the copy changed last wins (upd, set by the app on every change).
    if (key === 'moments') {
      all.sort((a, z) => Number(!!z.backAt) - Number(!!a.backAt) || (z.upd || z.at || '').localeCompare(a.upd || a.at || ''));
    }
    return all.filter((v) => {
      const k = id(v);
      if (seen.has(k)) return false;
      seen.add(k);
      return true;
    });
  };
  const later = (x, y) => ((x || '') > (y || '') ? x : y) || null;
  return {
    ...(localNewer ? remote : local), ...(localNewer ? local : remote),
    settings: pick(b.settings, local.settings, remote.settings),
    goals: byId('goals'), tasks: byId('tasks'), events: byId('events'), days,
    log: union('log'), journal: union('journal'), returns: union('returns'),
    moments: union('moments').sort((a, z) => (a.at || '').localeCompare(z.at || '')),
    lastOpenDate: later(local.lastOpenDate, remote.lastOpenDate),
    lastDailyCheck: later(local.lastDailyCheck, remote.lastDailyCheck),
    // v2.7: answers, stories and his own picks join one by one (see mergeDirection).
    ...(local.direction || remote.direction ? { direction: mergeDirection(b.direction, local.direction, remote.direction, localNewer) } : {}),
  };
}

// ---------- v2.5: the chess clock ----------
// Each side has its own time. "since" is when the side to move started using its time (null = paused:
// he left the game, the app went to the background). Times are in milliseconds.
export const CLOCK_CHOICES = [5, 10, 15];

export function newClock(each) {
  const ms = each * 60000;
  return { each, w: ms, b: ms, side: 'w', since: null };
}

export function clockLeft(clock, nowMs) {
  const run = clock.since !== null && clock.since !== undefined ? Math.max(0, nowMs - clock.since) : 0;
  return {
    w: Math.max(0, clock.w - (clock.side === 'w' ? run : 0)),
    b: Math.max(0, clock.b - (clock.side === 'b' ? run : 0)),
  };
}

// A move was made: the time used is taken off, and the other side's time starts. If the clock was
// paused (he left while the computer was thinking), it stays paused: his time waits for him.
export function clockSwitch(clock, nowMs) {
  const left = clockLeft(clock, nowMs);
  const running = clock.since !== null && clock.since !== undefined;
  return { ...clock, ...left, side: clock.side === 'w' ? 'b' : 'w', since: running ? nowMs : null };
}

export function clockPause(clock, nowMs) {
  return clock.since === null || clock.since === undefined ? clock : { ...clock, ...clockLeft(clock, nowMs), since: null };
}

export function clockResume(clock, nowMs) {
  return clock.since === null || clock.since === undefined ? { ...clock, since: nowMs } : clock;
}

// Whose time ran out: 'w', 'b' or null.
export function clockFlag(clock, nowMs) {
  const left = clockLeft(clock, nowMs);
  if (left.w <= 0) return 'w';
  if (left.b <= 0) return 'b';
  return null;
}

// 4:05, or 0:09 in the last ten seconds.
export function clockText(ms) {
  const s = Math.ceil(Math.max(0, ms) / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// ---------- v2.5: what the Follower says beside the games ----------
// Two or three short, kind lines: how long he has played today, what is next and when.
// No judging; the buttons under the lines are the one small action (Start 1 minute, Plan my play).
export function followerChat({ playedMin = 0, nowMin = 0, next = null, mode = 'free', why = 'free' } = {}) {
  const lines = [playedMin < 1 ? "Hi. I'm keeping an eye on the time for you." : `You have played ${formatMinutes(playedMin)} today.`];
  if (!next) lines.push('Nothing is waiting. Enjoy the game.');
  else if (next.startMin === null || next.startMin === undefined) lines.push(`Next: ${next.title}.`);
  else if (next.startMin > nowMin) lines.push(`Next: ${next.title} at ${to12h(toHHMM(next.startMin))}, in ${formatMinutes(next.startMin - nowMin)}.`);
  else lines.push(`${next.title} was planned for ${to12h(toHHMM(next.startMin))}. It is still waiting for you.`);
  if (mode === 'tight') {
    lines.push(why === 'now' ? 'You have a meeting right now.'
      : why === 'much' ? "That's a good amount of play today. One more quick game, then the next thing?"
        : 'Something is close. One quick game, then the next thing?');
  }
  return lines;
}

// ----- Life Planning (v2.6) -----

// Monday of the week that holds dayKey (the week restarts every Monday).
export function weekStartKey(dayKey) {
  const [y, m, d] = dayKey.split('-').map(Number);
  const wd = (new Date(y, m - 1, d).getDay() + 6) % 7; // Monday 0 ... Sunday 6
  return addDays(dayKey, -wd);
}

// One goal's measure for the map: what is open, and what was started and done since Monday.
// A task counts once as started (its first start this week), however many times it was opened.
export function goalWeek(goalId, tasks, moments, dayKey) {
  const from = weekStartKey(dayKey);
  const mine = (tasks || []).filter((t) => t.goalId === goalId);
  const ids = new Set(mine.map((t) => t.id));
  const started = new Set((moments || []).filter((m) => m && m.kind === 'start' && ids.has(m.taskId)
    && (m.began || (!m.v && !m.auto)) && toDateKey(new Date(m.began || m.at)) >= from).map((m) => m.taskId));
  const done = mine.filter((t) => t.status === 'done' && t.doneAt && toDateKey(new Date(t.doneAt)) >= from);
  done.forEach((t) => started.add(t.id));
  return { open: mine.filter((t) => t.status === 'open').length, started: started.size, done: done.length };
}

// The prompt he pastes into his own Claude (connected to Gmail and Google Calendar).
// It carries only his goals and their why; Claude reads the mail and the calendar itself.
export function lifePrompt(goals, dayKey) {
  const list = (goals || []).filter((g) => g.id !== 'life');
  const lines = list.length
    ? list.map((g, i) => `${i + 1}. ${g.title}${g.why ? ` (why: ${g.why})` : ''}`).join('\n')
    : '(none yet: help me choose one goal I can reach in 1 to 3 years first)';
  return `Help me plan my week around my goals. Today is ${dayKey}.

My goals, most important first:
${lines}

Please:
1. Read my Google Calendar for the next 7 days and my email from the last 2 weeks.
2. For each goal, tell me in one or two lines what I am already doing for it, and anything in my mail or calendar that belongs to it.
3. Suggest 1 to 3 actions for this week, at most. Each one is something I control (not a result that depends on other people), sits under one goal only, and has a first small step and an if-then plan ("If it is Tuesday after class, then I send 2 messages").
4. Name one obstacle for each action and how I will handle it. Do not just agree with me.
5. Wait for me to choose. Then put only the actions I chose on my Google Calendar as blocks, with the goal number at the start of the title (for example "Goal 1: send 2 outreach messages").
6. Never send, reply to or delete any email.

Keep it short, warm and plain. No guilt, no lists of what I did not do.`;
}

// ---------- v2.7: Direction, step 1: strengths ----------
// A port of data/strengths/reference/scoring.py (the Fit MVP), following
// data/strengths/fit-strengths-scoring-and-analysis.md. Results are tiers, never ranks:
// the authors say the scale is not reliable enough to diagnose one person.

export { ITEMS as STRENGTH_ITEMS, NAMES as STRENGTH_NAMES, CONFIG as STRENGTH_CONFIG, MEANINGS as STRENGTH_MEANINGS };

const hundredths = (x) => Math.round(x * 100);

// Python's round(x, 2): correct rounding of the float, and half to even on an exact tie.
// An exact tie in a float can only be a value of k/8 with k odd (like 3.125).
function pyRound2(x) {
  if (Number.isInteger(x * 8) && !Number.isInteger(x * 4)) {
    const h = Math.floor(x * 100);
    return (h % 2 === 0 ? h : h + 1) / 100;
  }
  return Number(x.toFixed(2));
}

// {code: {plus: [positions], minus: [positions]}}
export function strengthKey(items = ITEMS) {
  const key = {};
  items.forEach((i) => {
    key[i.c] = key[i.c] || { plus: [], minus: [] };
    key[i.c][i.k === '+' ? 'plus' : 'minus'].push(i.p);
  });
  return key;
}

export function strengthLevel(score, config = CONFIG) {
  if (score === null || score === undefined) return null;
  const h = hundredths(score);
  const found = config.levels.find((l) => h >= hundredths(l.min));
  return (found || config.levels[config.levels.length - 1]).id;
}

export const STRENGTH_LEVEL_WORDS = {
  very_characteristic: 'Very characteristic',
  characteristic: 'Characteristic',
  moderate: 'Moderate',
  less_characteristic: 'Less characteristic',
  rarely_characteristic: 'Rarely characteristic',
};

function strengthTier(ordered, hund, size, window, maxSize) {
  if (ordered.length <= size) return [...ordered];
  const cutoff = hund[ordered[size - 1]];
  const tier = ordered.slice(0, size);
  for (const code of ordered.slice(size, maxSize)) {
    if (Math.abs(hund[code] - cutoff) <= window) tier.push(code);
    else break;
  }
  return tier;
}

// Seconds per item: each page's time divided by its number of items. Pages never timed are skipped.
export function itemSecondsFromPages(pageSeconds, itemsPerPage) {
  const out = [];
  itemsPerPage.forEach((n, i) => {
    const secs = pageSeconds[i];
    if (secs === null || secs === undefined) return;
    for (let k = 0; k < n; k++) out.push(secs / n);
  });
  return out;
}

const medianOf = (xs) => {
  const s = [...xs].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
};

// answers: {position 1-96: raw answer 1-5, or null}. Throws on anything else, like the Python.
export function scoreStrengths(answers, { itemSeconds = null, attention = null, config = CONFIG, items = ITEMS } = {}) {
  const key = strengthKey(items);
  Object.entries(answers || {}).forEach(([pos, v]) => {
    const p = Number(pos);
    if (!Number.isInteger(p) || p < 1 || p > 96 || String(p) !== String(pos)) throw new Error(`bad item position: ${pos}`);
    if (v !== null && v !== undefined && (!Number.isInteger(v) || v < 1 || v > 5)) throw new Error(`item ${pos} must be 1 to 5`);
  });
  const raw = {};
  for (let p = 1; p <= 96; p++) raw[p] = answers && answers[p] !== undefined ? answers[p] : null;
  const given = Object.values(raw).filter((v) => v !== null);

  // Quality checks flag a profile; they never block it.
  const flags = [];
  const missing = 96 - given.length;
  if (missing > config.missing_limit) flags.push('incomplete');
  let arsIndex = null;
  if (given.length) {
    const counts = {};
    given.forEach((v) => { counts[v] = (counts[v] || 0) + 1; });
    const topShare = Math.max(...Object.values(counts)) / given.length;
    const n = given.length;
    const sum = given.reduce((a, b) => a + b, 0);
    const sumSq = given.reduce((a, b) => a + b * b, 0);
    const minSd = config.low_effort.min_sd;
    // Population SD below min_sd, compared exactly: variance = (n*sumSq - sum^2) / n^2.
    const lowSd = (n * sumSq - sum * sum) < minSd * minSd * n * n;
    if (topShare >= config.low_effort.same_value_share || lowSd) flags.push('low_effort');
    arsIndex = pyRound2(sum / n);
    if (arsIndex >= config.ars.yes_saying) flags.push('yes_saying');
    else if (arsIndex <= config.ars.no_saying) flags.push('no_saying');
  }
  if (itemSeconds && itemSeconds.length && medianOf(itemSeconds) < config.min_seconds_per_item) flags.push('too_fast');

  let attnPassed = null;
  if (attention && config.attention_checks.enabled) {
    attnPassed = config.attention_checks.checks.every((c) => attention[c.id] === c.expected);
    if (!attnPassed) flags.push('failed_attention');
  }

  // Reverse the "-" items (6 minus the answer), then average each strength.
  const scores = {};
  Object.entries(key).forEach(([code, k]) => {
    const vals = [...k.plus.map((p) => raw[p]).filter((v) => v !== null), ...k.minus.map((p) => raw[p]).filter((v) => v !== null).map((v) => 6 - v)];
    scores[code] = vals.length >= config.min_answers_per_strength ? pyRound2(vals.reduce((a, b) => a + b, 0) / vals.length) : null;
  });

  const valid = Object.keys(scores).filter((c) => scores[c] !== null);
  const hund = {};
  valid.forEach((c) => { hund[c] = hundredths(scores[c]); });
  const ordered = [...valid].sort((a, b) => hund[b] - hund[a] || (a < b ? -1 : a > b ? 1 : 0));
  const t = config.tier;
  const window = hundredths(t.tie_window);
  const top = strengthTier(ordered, hund, t.size, window, t.max_size);
  const bottom = strengthTier([...ordered].reverse(), hund, t.size, window, t.max_size).filter((c) => !top.includes(c));

  const strengths = {};
  Object.keys(key).forEach((code) => {
    const tier = top.includes(code) ? 'top' : bottom.includes(code) ? 'bottom' : 'middle';
    strengths[code] = { score: scores[code], level: strengthLevel(scores[code], config), tier: scores[code] !== null ? tier : null };
  });
  return {
    strengths, top, bottom, ars_index: arsIndex, missing, flags,
    attn_passed: attnPassed,
    low_modesty_note: top.length > 0 && top.every((c) => hund[c] < hundredths(config.low_modesty_threshold)),
  };
}

// The authors write "Am excited by...". On screen: "I am excited by...".
export function strengthItemText(text) {
  const s = String(text || '').trim();
  if (!s) return s;
  if (/^I\b/.test(s)) return s;
  return `I ${s[0].toLowerCase()}${s.slice(1)}`;
}

// The item positions on each page: 12 pages of 8, in the authors' order.
export function strengthPages(config = CONFIG, items = ITEMS) {
  const ordered = [...items].sort((a, b) => a.p - b.p).map((i) => i.p);
  const pages = [];
  let at = 0;
  config.items_per_page.forEach((n) => { pages.push(ordered.slice(at, at + n)); at += n; });
  return pages;
}

// Only clean answers reach the scoring: anything odd from an old or broken copy is left out.
export function cleanStrengthAnswers(answers) {
  const out = {};
  Object.entries(answers || {}).forEach(([pos, v]) => {
    const p = Number(pos);
    if (Number.isInteger(p) && p >= 1 && p <= 96 && Number.isInteger(v) && v >= 1 && v <= 5) out[p] = v;
  });
  return out;
}

// The result of the questionnaire as it stands now (also while it is half done).
// v2.11: ranked by score (rankStrengths), and answers that contradict themselves are flagged.
export function strengthResult(direction, config = CONFIG) {
  const d = direction || {};
  const secs = d.pageSecs || {};
  const pageSecs = config.items_per_page.map((_, i) => (typeof secs[i] === 'number' && secs[i] > 0 ? secs[i] : null));
  // Too fast is only judged on pages he spent time on.
  const itemSeconds = d.doneAt ? itemSecondsFromPages(pageSecs, config.items_per_page) : null;
  const answers = cleanStrengthAnswers(d.answers);
  const ranked = rankStrengths(scoreStrengths(answers, { itemSeconds, config }), config);
  const mixed = answerConsistency(answers);
  if (mixed.flag) ranked.flags = [...ranked.flags, 'mixed'];
  ranked.consistency = mixed;
  return ranked;
}

// v2.11 (his decisions, Dec 10): the results are a ranking by score, highest first, with the score
// shown ("This is how you see yourself"). Equal scores share a place ("3." twice), so the alphabet
// never decides who is in. The top is every strength placed 1 to 5 (more when a tie sits on place 5).
// "Less used" is the 5 lowest the same way, never one in the top. scoreStrengths stays the faithful
// port of the Python: its tiers are kept as pyTop and pyBottom.
export const TOP_PLACES = 5;
export function rankStrengths(scored, config = CONFIG) {
  const hund = {};
  Object.entries(scored.strengths).forEach(([c, v]) => { if (v.score !== null && v.score !== undefined) hund[c] = hundredths(v.score); });
  const valid = Object.keys(hund);
  const place = {};
  const low = {};
  valid.forEach((c) => {
    place[c] = 1 + valid.filter((o) => hund[o] > hund[c]).length;
    low[c] = 1 + valid.filter((o) => hund[o] < hund[c]).length;
  });
  // Within a shared place the names go A to Z only so the list has some order; the number says it is a tie.
  const order = [...valid].sort((a, b) => place[a] - place[b] || NAMES[a].localeCompare(NAMES[b]));
  const top = order.filter((c) => place[c] <= TOP_PLACES);
  const bottom = order.filter((c) => low[c] <= TOP_PLACES && !top.includes(c));
  const strengths = {};
  Object.entries(scored.strengths).forEach(([c, v]) => {
    strengths[c] = { ...v, place: place[c] || null, tier: v.score === null ? null : top.includes(c) ? 'top' : bottom.includes(c) ? 'bottom' : 'middle' };
  });
  return {
    ...scored,
    strengths,
    top,
    bottom,
    pyTop: scored.top,
    pyBottom: scored.bottom,
    ranked: order.map((c) => ({ code: c, name: NAMES[c], score: scored.strengths[c].score, place: place[c], tied: valid.some((o) => o !== c && hund[o] === hund[c]), level: scored.strengths[c].level })),
    low_modesty_note: top.length > 0 && top.every((c) => hund[c] < hundredths(config.low_modesty_threshold)),
  };
}

// "3. Curiosity" and "3. Gratitude": the place as shown, with the score out of 5.
export const scoreText = (score) => (score === null || score === undefined ? '' : `${Number(score).toFixed(2).replace(/\.?0+$/, '')} of 5`);

// v2.11: answers that contradict themselves. Each strength is asked both ways ("I am curious" and
// "I am not curious"). Honest answers say about the same thing both ways; random taps do not. The gap
// is the average, over the strengths with both ways answered, of |mean(+) - mean(6 - minus)|.
// In tests (Dec 10): random taps 0.85 to 1.4 (8 in 10 reach 1.0), honest answers mostly 0.4 to 0.95.
// Only a kind note, never a block.
export const MIXED_GAP = 1.0;
export function answerConsistency(answers, items = ITEMS) {
  const key = strengthKey(items);
  const a = answers || {};
  const avg = (xs) => xs.reduce((s, x) => s + x, 0) / xs.length;
  const gaps = [];
  Object.values(key).forEach((k) => {
    const plus = k.plus.map((p) => a[p]).filter((v) => Number.isInteger(v));
    const minus = k.minus.map((p) => a[p]).filter((v) => Number.isInteger(v)).map((v) => 6 - v);
    if (plus.length && minus.length) gaps.push(Math.abs(avg(plus) - avg(minus)));
  });
  const gap = gaps.length ? Math.round(avg(gaps) * 100) / 100 : null;
  return { gap, measured: gaps.length, flag: gaps.length >= 16 && gap >= MIXED_GAP };
}

export const STORY_KINDS = [
  { kind: 'best', title: 'A time I was at my best' },
  { kind: 'flow', title: 'A time I lost track of time doing something' },
  { kind: 'help', title: 'A time people came to me for help' },
];

export const MINE_MAX = 2;

// "The strengths I see" and "the weaknesses I see": the questionnaire's tiers, what his own Claude
// found in his CV, and at most 2 of his own on each side, each with its reason. A to Z, never a rank.
// Highest score first; a strength with no score (too few answers) last; a shared place A to Z.
const byPlace = (result) => (a, b) => {
  const pa = ((result.strengths[a.code || a] || {}).place) || 99;
  const pb = ((result.strengths[b.code || b] || {}).place) || 99;
  return pa - pb || NAMES[a.code || a].localeCompare(NAMES[b.code || b]);
};

export function strengthsISee(direction, config = CONFIG) {
  const d = direction || {};
  const result = strengthResult(d, config);
  const done = !!d.doneAt;
  const top = done ? result.top : [];
  const bottom = done ? result.bottom : [];
  const arr = (x) => (Array.isArray(x) ? x : []);
  const cvItems = arr(d.cv && d.cv.items).filter((i) => i && NAMES[i.code]);
  const mine = arr(d.mine).filter((m) => m && !m.gone && NAMES[m.code] && (m.side === 'strength' || m.side === 'weakness'));
  // One story per kind (the newest, if two devices each saved one), so every screen shows the same one.
  const stories = STORY_KINDS.map((k) => latestStory(d.stories, k.kind)).filter((s) => s && s.text.trim()).map((s) => ({ ...s, tags: arr(s.tags) }));

  const build = (side, base, opposite) => {
    const codes = new Set(base);
    cvItems.filter((i) => i.side === side && !opposite.includes(i.code)).forEach((i) => codes.add(i.code));
    const ownMine = mine.filter((m) => m.side === side).slice(0, MINE_MAX);
    ownMine.forEach((m) => codes.add(m.code));
    return [...codes].map((code) => ({
      code,
      name: NAMES[code],
      quiz: base.includes(code),
      level: result.strengths[code] ? result.strengths[code].level : null,
      stories: side === 'strength' ? stories.filter((s) => (s.tags || []).includes(code)).map((s) => ({ id: s.id, kind: s.kind })) : [],
      cv: (cvItems.find((i) => i.side === side && i.code === code) || {}).why || null,
      mine: (ownMine.find((m) => m.code === code) || {}).why || null,
      mineId: (ownMine.find((m) => m.code === code) || {}).id || null,
    })).sort(byPlace(result));
  };
  const strengths = build('strength', top, bottom);
  const weaknesses = build('weakness', bottom, top);
  const shown = new Set([...strengths, ...weaknesses].map((x) => x.code));
  return {
    result, done, strengths, weaknesses,
    // Done, but too few answers to say anything yet (fewer than 3 for every strength).
    tooFew: done && !result.top.length,
    // The lower scores, named once and quietly: not weaknesses, something to keep in mind (his words, Dec 5).
    lessUsed: done && result.top.length ? [...bottom].filter((c) => !mine.some((m) => m.side === 'strength' && m.code === c)).map((c) => NAMES[c]) : [],
    mineLeft: {
      strength: Math.max(0, MINE_MAX - mine.filter((m) => m.side === 'strength').length),
      weakness: Math.max(0, MINE_MAX - mine.filter((m) => m.side === 'weakness').length),
    },
    // What he can still add: any strength not already on either list.
    addable: Object.keys(NAMES).filter((c) => !shown.has(c)).sort((a, b) => NAMES[a].localeCompare(NAMES[b])),
  };
}

// Strength names he or his Claude may write: the code, the full name, or a part of it
// ("Creativity", "Fairness", "Perseverance").
const STRENGTH_ALIASES = (() => {
  const norm = (s) => String(s).toLowerCase().replace(/[^a-z]/g, '');
  const map = {};
  Object.entries(NAMES).forEach(([code, name]) => {
    map[norm(code)] = code;
    map[norm(name)] = code;
    const bare = name.replace(/\(([^)]*)\)/g, (_, inner) => `/${inner}`);
    bare.split(/[/&]/).map((p) => norm(p)).filter((p) => p.length >= 3).forEach((p) => { if (!map[p]) map[p] = code; });
  });
  Object.entries(NAMES).forEach(([code, name]) => { const k = norm(name.replace(/&/g, 'and')); if (!map[k]) map[k] = code; });
  Object.assign(map, {
    selfcontrol: 'REG', bravery: 'VAL', honesty: 'INT', loveoflearning: 'LER', humility: 'MOD', persistence: 'PEV',
    wisdom: 'PER', fairness: 'EQU', citizenship: 'TEA', creativity: 'ORI', vitality: 'ZES', enthusiasm: 'ZES',
    socialintelligence: 'SIQ', selfregulation: 'REG', industry: 'PEV', spirituality: 'SPI', beauty: 'APP',
  });
  return { norm, map };
})();

export function strengthCode(name) {
  const { map, norm } = STRENGTH_ALIASES;
  const s = String(name || '');
  const tries = [s, s.replace(/\([^)]*\)/g, ''), ...(s.match(/\(([^)]*)\)/) || []).slice(1), ...s.split(/[/&]/)];
  for (const t of tries) { const c = map[norm(t)]; if (c) return c; }
  return null;
}

// Joining two copies of his Direction work (two devices). Answers join one by one within a round;
// a new round ("Take it again") wins the answers outright. Stories and his own picks join by id.
export function mergeDirection(base, local, remote, localNewer = true) {
  if (!local && !remote) return undefined;
  if (!local) return remote;
  if (!remote) return local;
  const b = base || {};
  const [rl, rr] = [local.round || 1, remote.round || 1];
  const mergeKeys = (x, l, r) => {
    const out = {};
    new Set([...Object.keys(l || {}), ...Object.keys(r || {})]).forEach((k) => {
      const [bv, lv, rv] = [(x || {})[k], (l || {})[k], (r || {})[k]];
      let v;
      if (lv === rv) v = lv;
      else if (base && bv === lv) v = rv;
      else if (base && bv === rv) v = lv;
      else if (lv === undefined) v = rv;
      else if (rv === undefined) v = lv;
      else v = localNewer ? lv : rv;
      if (v !== undefined) out[k] = v;
    });
    return out;
  };
  // A tie goes to the newer copy, as everywhere else in the join.
  const byId = (l, r) => {
    const map = new Map();
    (localNewer ? [...(l || []), ...(r || [])] : [...(r || []), ...(l || [])]).forEach((v) => {
      if (!v || !v.id) return;
      const had = map.get(v.id);
      if (!had || (v.upd || v.at || '') > (had.upd || had.at || '')) map.set(v.id, v);
    });
    return [...map.values()].sort((a, z) => (a.at || '').localeCompare(z.at || ''));
  };
  const newer = localNewer ? local : remote;
  const older = localNewer ? remote : local;
  let round;
  if (rl !== rr) {
    const win = rl > rr ? local : remote;
    round = { round: win.round, answers: win.answers || {}, pageSecs: win.pageSecs || {}, page: win.page || 0, startedAt: win.startedAt || null, doneAt: win.doneAt || null };
  } else {
    const sameBase = (b.round || 1) === rl ? b : {};
    const firstOf = (x, y) => (x && y ? (x < y ? x : y) : x || y || null);
    round = {
      round: rl,
      answers: mergeKeys(sameBase.answers, local.answers, remote.answers),
      pageSecs: mergeKeys(sameBase.pageSecs, local.pageSecs, remote.pageSecs),
      page: newer.page || 0,
      startedAt: firstOf(local.startedAt, remote.startedAt),
      doneAt: firstOf(local.doneAt, remote.doneAt),
    };
  }
  const cvOf = (x) => (x && x.cv) || null;
  const cv = (cvOf(local) && cvOf(remote)) ? (((cvOf(local).at || '') === (cvOf(remote).at || '') ? localNewer : (cvOf(local).at || '') > (cvOf(remote).at || '')) ? cvOf(local) : cvOf(remote)) : cvOf(local) || cvOf(remote);
  const earlier = [];
  const seen = new Set();
  [...(local.earlier || []), ...(remote.earlier || [])].forEach((e) => {
    const k = `${e && e.round}|${e && e.doneAt}`;
    if (e && !seen.has(k)) { seen.add(k); earlier.push(e); }
  });
  // v2.8: what his Claude sent back (newest paste wins), and "Where I am now" (his fields by their
  // last change, his extra notes by id). Anything this version does not know yet is kept from the newer copy.
  const localWins = (lv, rv) => ((lv || '') === (rv || '') ? localNewer : (lv || '') > (rv || ''));
  const newestBy = (key, field) => {
    const [l, r] = [local[key], remote[key]];
    if (!l || !r) return l || r || undefined;
    return localWins(l[field], r[field]) ? l : r;
  };
  // "Where I am now" field by field: a field changed on one device only keeps that change, even when
  // the other device changed another field later. Both changed: the later change wins.
  const nowOf = () => {
    const [l, r] = [local.now, remote.now];
    if (!l || !r) return l || r || undefined;
    const bn = b.now && typeof b.now === 'object' ? b.now : null;
    const lw = localWins(l.upd, r.upd);
    const out = { ...(lw ? r : l), ...(lw ? l : r) };
    NOW_FIELDS.forEach(({ key }) => {
      const [bv, lv, rv] = [bn ? bn[key] : undefined, l[key], r[key]];
      let v;
      if (lv === rv) v = lv;
      else if (bn && bv === lv) v = rv;
      else if (bn && bv === rv) v = lv;
      else if (!bn && !lv) v = rv; // no copy in common: a field filled on one device only is kept
      else if (!bn && !rv) v = lv;
      else v = lw ? lv : rv;
      if (v === undefined) delete out[key]; else out[key] = v;
    });
    out.upd = lw ? l.upd : r.upd;
    out.extra = byId(l.extra, r.extra);
    // A field emptied on either device stays empty (a value typed later wins over it in nowView).
    if (l.cleared || r.cleared) out.cleared = { ...(l.cleared || {}), ...(r.cleared || {}) };
    return out;
  };
  const extra = {};
  [['summary', 'at'], ['analysis', 'at'], ['world', 'at'], ['plan', 'at']].forEach(([k, f]) => { const v = newestBy(k, f); if (v) extra[k] = v; });
  const now = nowOf();
  if (now) extra.now = now;
  return {
    ...older,
    ...newer,
    ...round,
    stories: byId(local.stories, remote.stories),
    mine: byId(local.mine, remote.mine),
    cv,
    earlier,
    ...extra,
  };
}

// ---------- v2.8: the harness for "your own Claude" (Life Planning, top-down) ----------
// Three prompts go out (Make my summary, Find my direction, Research my sector) and three answers
// come back, always in one block:
//   === PERSONAL IO START: <KIND> ===
//   Key: value | label: detail | from: <the inputs it comes from>
//   === PERSONAL IO END ===
// Plain rules read it. Every line keeps the inputs it came from, even when the screen does not show
// them; a line with no clear source is left out; a quote from his stories must be in the story, word
// for word; everything from his Claude is an estimate with its date. A broken answer replaces nothing.
// The map of inputs and the contracts are in PLAN.md ("The harness").

export const ESTIMATE_NOTICE = "This is an estimate. AI can be wrong. It is also your own view of yourself, so other people's view is missing. Still, this is where you can start working from.";
export const PASTE_AGAIN = 'This answer did not come through. Copy it again from your AI and paste it here.';
export const PROMPT_V = 1;
// v2.11: circle 1's prompt asks for short answers, the field of the CV and what it usually rewards
// (an assumption, said as such), and the questions the AI asked first.
export const SUMMARY_V = 2;
// His rule (Dec 10): think as much as needed, answer short. Each line at most 40 words, the paragraph at most 150.
export const LINE_WORDS = 40;
export const PARAGRAPH_WORDS = 150;

// Cut a text to at most n words, at the end of a sentence when one ends after half of it.
export function clipWords(text, n) {
  const t = String(text || '').trim();
  const words = t.split(/\s+/).filter(Boolean);
  if (words.length <= n) return t;
  const cut = words.slice(0, n).join(' ');
  const end = Math.max(cut.lastIndexOf('. '), cut.lastIndexOf('! '), cut.lastIndexOf('? '));
  return end > cut.length / 2 ? cut.slice(0, end + 1) : `${cut.replace(/[,;:]$/, '')}...`;
}
// v2.10: circle 3 is a quick look from his AI's own knowledge (his decision, Dec 9), with the final assessment.
export const WORLD_V = 2;

export const REPLY_KINDS = {
  summary: { title: 'Make my summary' },
  direction: { title: 'Find my direction' },
  world: { title: 'Quick look at my sector' },
  plan: { title: 'Make my plan' },
};

// What each prompt may carry, and nothing else (tests check it).
export const PROMPT_INPUTS = {
  summary: ['quiz', 'story', 'mine', 'cv'],
  direction: ['now', 'cv', 'extra', 'y10', 'y3', 'm6', 'chat'],
  world: ['strengths', 'cv', 'now', 'ultimate', 'y10', 'y3', 'm6', 'chat', 'goals', 'web'],
  // v2.12: the plan carries the summary names, skills, where he is now, the goals and the market read.
  plan: ['strengths', 'cv', 'now', 'extra', 'ultimate', 'y10', 'y3', 'm6', 'chat', 'goals', 'world'],
};

// Circle 2: three stories about the future (his words, Dec 8). Saved only between 150 and 1000 words.
export const FUTURE_KINDS = [
  { kind: 'y10', when: 'In 5 to 10 years', title: 'Tell me a story of how you would like to see yourself in 5 to 10 years.' },
  { kind: 'y3', when: 'In 2 to 3 years', title: 'Tell me a story of how you would like to see yourself in 2 to 3 years.' },
  { kind: 'm6', when: 'In 3 to 6 months', title: 'Tell me a story of how you would like to see yourself in the next 3 to 6 months.' },
];
export const FUTURE_WORDS = { min: 150, max: 1000 };

export const NOW_FIELDS = [
  { key: 'live', label: 'Where I live' },
  { key: 'doing', label: 'What I do now' },
  { key: 'before', label: 'What I did before' },
];

export const SUMMARY_MIN = 3;
export const SUMMARY_MAX = 7;

// The inputs a line can point to with "from:".
export const SOURCE_CODES = ['quiz', 'story', 'story:best', 'story:flow', 'story:help', 'mine', 'cv',
  'now', 'extra', 'y10', 'y3', 'm6', 'chat', 'strengths', 'ultimate', 'goals', 'web', 'world'];

const normKey = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');

const SOURCE_ALIASES = {
  quiz: ['quiz', 'questionnaire', 'tiers', 'corelist', 'core', 'questionnairelist'],
  mine: ['mine', 'me', 'myown', 'ownpicks', 'addedbyme', 'iadded', 'theonesiadded'],
  cv: ['cv', 'resume', 'curriculum', 'mycv', 'linkedin', 'mylinkedin', 'cvandlinkedin', 'cvlinkedin'],
  now: ['now', 'present', 'whereiamnow', 'today', 'whereilive', 'whatidonow', 'whatididbefore'],
  extra: ['extra', 'additional', 'additionalinformation', 'moreaboutme', 'notes'],
  y10: ['y10', '10y', 'longterm', '5to10years', 'in5to10years', '510years'],
  y3: ['y3', '3y', 'midterm', 'mediumterm', '2to3years', 'in2to3years', '23years'],
  m6: ['m6', '6m', 'shortterm', '3to6months', 'in3to6months', '36months', 'next3to6months', 'inthenext3to6months'],
  chat: ['chat', 'interview', 'conversation', 'myanswers', 'answers', 'youranswers'],
  strengths: ['strengths', 'profile', 'summary', 'mystrengths', 'hardskills'],
  ultimate: ['ultimate', 'ultimategoal', 'myultimategoal'],
  goals: ['goals', 'mygoals', 'mygoalsnow'],
  web: ['web', 'research', 'search', 'websearch', 'internet', 'fred', 'fed'],
  world: ['world', 'market', 'marketread', 'quicklook', 'mymarketread', 'sectorread'],
};
const SOURCE_OF = {};
Object.entries(SOURCE_ALIASES).forEach(([code, names]) => names.forEach((n) => { SOURCE_OF[n] = code; }));

// "from: story:best, cv and y10" -> ['story:best', 'cv', 'y10']. Anything unknown is ignored.
// "y10 story", "my 5 to 10 years story" and "the long term" all point to the same horizon.
// Words first ("3 to 6 months"), then the codes ("y3"), so "my 3 to 6 months" is never read as y3.
const HORIZON_OF = [
  ['y10', /5to10year|510year|longterm|5a10ano|largoplazo/], ['y3', /2to3year|23year|midterm|mediumterm|2a3ano|medianoplazo/],
  ['m6', /3to6month|36month|shortterm|3a6mes|cortoplazo/],
  ['y10', /(^|[^a-z])(y10|10y)/], ['y3', /(^|[^a-z])(y3|3y)/], ['m6', /(^|[^a-z])(m6|6m)/],
];
export function parseFrom(text) {
  const out = [];
  String(text || '').split(/[,;+&/]|\band\b|\bor\b/i).forEach((raw) => {
    const n = normKey(raw);
    if (!n) return;
    const horizon = HORIZON_OF.find(([, re]) => re.test(n));
    let code = SOURCE_OF[n] || null;
    if (code) { /* an exact name */ } else if (horizon) code = horizon[0];
    else if (/stor(y|ies)/.test(n)) {
      const k = n.match(/(best|flow|help)/);
      code = k ? `story:${k[1]}` : 'story';
    } else if (/chat|interview|conversation|answer/.test(n)) code = 'chat';
    else code = SOURCE_OF[n.replace(/^(the|my|your)/, '')] || null;
    if (code && !out.includes(code)) out.push(code);
  });
  return out;
}

// Text from his Claude, made safe for the screen: no em dashes (ever), no markdown marks, one line, a cap.
export function cleanText(s, max = 600) {
  let t = String(s ?? '')
    .replace(/\s*[\u2014\u2015]\s*/g, ', ')
    .replace(/\s+(?:\u2013|--)\s+/g, ', ')
    .replace(/<((?:https?:\/\/|www\.)[^<>\s]*)>/g, '$1')
    .replace(/[*`]+/g, '')
    .replace(/\s+/g, ' ')
    .replace(/\s+,/g, ',')
    .replace(/,(\s*,)+/g, ',')
    .trim()
    .replace(/^,\s*/, '')
    .replace(/\s*,$/, '');
  if (t.length > max) t = `${t.slice(0, max - 3).trim()}...`;
  return t;
}

const stripQuotes = (s) => String(s || '').trim().replace(/^["'\u201c\u201d\u2018\u2019\u00ab\u00bb]+|["'\u201c\u201d\u2018\u2019\u00ab\u00bb]+$/g, '').trim();
const normWords = (s) => String(s || '').replace(/['\u2019]/g, '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

// A quote from one of his stories must be there, word for word (case, accents and punctuation aside).
// "..." inside a quote may skip words, but the pieces must come in order. At least 4 words in all,
// and 2 in each piece, so a few common words can never pass as a quote.
export function verifyQuote(story, quote) {
  const hay = ` ${normWords(story)} `;
  const pieces = stripQuotes(quote).split(/\.\.\.|\u2026/).map(normWords).filter(Boolean);
  if (!pieces.length || pieces.join(' ').split(' ').length < 4 || pieces.some((p) => p.split(' ').length < 2)) return false;
  let from = 0;
  for (const p of pieces) {
    const i = hay.indexOf(` ${p} `, from);
    if (i < 0) return false;
    from = i + p.length + 1;
  }
  return true;
}

// The keys a block may use, with the spellings his Claude might choose (a few in Spanish too,
// although every prompt asks for the English keys).
const BLOCK_KEYS = {
  kind: ['kind'],
  strength: ['strength', 'strengths', 'cvstrength', 'fortaleza'],
  storystrength: ['storystrength', 'storystrengths'],
  hardskill: ['hardskill', 'hardskills'],
  softskill: ['softskill', 'softskills'],
  cvmisses: ['cvmisses', 'cvmiss', 'cvmissing', 'cvdoesnotshow', 'missingfromcv'],
  // v2.11: the field most of the CV is in, what it usually rewards (an assumption), and the questions asked.
  field: ['field', 'workfield', 'cvfield', 'campo', 'industry'],
  asked: ['asked', 'question', 'iasked', 'youasked', 'pregunta', 'preguntado'],
  answered: ['answered', 'respondido', 'respondi'],
  cvread: ['cv', 'cvread'],
  live: ['livesin', 'whereilive', 'live'],
  doing: ['doesnow', 'whatidonow', 'doing', 'doingnow'],
  before: ['didbefore', 'whatididbefore', 'before'],
  paragraph: ['paragraph', 'parrafo'],
  about: ['about'],
  personality: ['personality', 'personalidad'],
  connection: ['connection', 'connections', 'conexion'],
  open: ['open', 'opendissonance', 'dissonance', 'openquestion', 'abierta', 'disonanciaabierta'],
  resolved: ['resolved', 'resolveddissonance', 'resuelta', 'disonanciaresuelta'],
  y10: ['in5to10years', 'in510years', '5to10years', 'longterm', 'en5a10anos', '5a10anos', 'largoplazo', 'alargoplazo'],
  y3: ['in2to3years', 'in23years', '2to3years', 'midterm', 'mediumterm', 'en2a3anos', '2a3anos', 'medianoplazo', 'amedianoplazo'],
  m6: ['in3to6months', 'in36months', '3to6months', 'shortterm', 'inthenext3to6months', 'en3a6meses', '3a6meses', 'cortoplazo', 'acortoplazo'],
  ultimate: ['ultimategoal', 'ultimate', 'myultimategoal', 'metaultima', 'metafinal'],
  sector: ['sector'],
  fact: ['now', 'fact'],
  easy: ['easy', 'easier'],
  hard: ['hard', 'harder'],
  rec: ['recommendation', 'recommendations', 'option'],
  test: ['test', 'teststep'],
  library: ['librarysearch', 'library'],
  goal: ['goal', 'suggestedgoal'],
  need: ['need'],
  quarter: ['quarter', 'thisquarter'],
  week: ['week', 'thisweek', 'weekaction'],
  focus: ['focus', 'shorttermfocus', 'nextfocus', 'foco'],
  fit: ['fit', 'fits', 'makessense', 'goalfit'],
  verdict: ['verdict', 'assessment', 'overall', 'overallverdict', 'veredicto'],
  apply: ['apply', 'applyto', 'wheretoapply', 'whereapply', 'aplicar'],
  cvchange: ['cvchange', 'cvchanges', 'changeinmycv', 'cvedit', 'cvtip', 'resumechange', 'cambioencv'],
  asof: ['asof', 'knowledgeasof', 'datedas'],
  // v2.12: the plan.
  bottom: ['bottomline', 'bottom', 'conclusion', 'lineaprincipal'],
  reality: ['reality', 'realitycheck', 'realistically', 'realidad'],
  path: ['path', 'paths', 'possibility', 'possibilities', 'camino'],
  gap: ['gap', 'gaps', 'brecha'],
  donow: ['donow', 'doitnow', 'hazahora'],
  canwait: ['canwait', 'canbelater', 'later', 'wait', 'puedeesperar'],
  drop: ['drop', 'dropit', 'letgo', 'descartar'],
  reach: ['reach', 'reachout', 'whotoreach', 'whotocontact', 'contactar'],
  cvline: ['cvline', 'cvlines', 'newcvline', 'cvrewrite', 'cvbullet', 'resumeline'],
};
const KEY_OF = {};
Object.entries(BLOCK_KEYS).forEach(([id, names]) => names.forEach((n) => { KEY_OF[n] = id; }));
const FIELD_LABELS = ['from', 'source', 'date', 'why', 'need', 'goal', 'steps', 'place', 'what', 'life', 'good', 'watch', 'quote', 'strength', 'link', 'lugar', 'fuente', 'fecha',
  'rewards', 'assumption', 'assume', 'answer', 'respuesta', 'supuesto', 'premia', 'sources', 'basedon', 'fuentes', 'fit', 'encaja',
  'pay', 'door', 'cost', 'requires', 'have', 'missing', 'close', 'ground', 'ask', 'message', 'new', 'where'];
const KIND_KEYS = {
  summary: ['paragraph', 'about', 'storystrength', 'hardskill', 'softskill', 'personality', 'strength', 'cvmisses', 'live', 'doing', 'before', 'field', 'asked', 'answered'],
  direction: ['ultimate', 'y10', 'y3', 'm6', 'connection', 'open', 'resolved'],
  world: ['sector', 'fact', 'easy', 'hard', 'rec', 'test', 'library', 'goal', 'need', 'quarter', 'week', 'focus', 'fit', 'verdict', 'apply', 'cvchange', 'asof'],
  plan: ['bottom', 'reality', 'path', 'gap', 'donow', 'canwait', 'drop', 'reach', 'cvline'],
};
// "<one line>" and the like: a line of the prompt's own template, never an answer.
const PLACEHOLDER = /<(?!\s*(?:https?:|www\.|mailto:))[^<>\n]{2,}>/;
// "Key:" at the start of a line. A key may hold brackets or a dash ("Recommendation (niche):", "In 5-10 years:").
const KEY_RE = /^([A-Za-z0-9\u00C0-\u024F][A-Za-z0-9\u00C0-\u024F '\-\u2013()/]{0,40}?)\s*:\s*(.*)$/;

function kindOf(s) {
  const n = normKey(s);
  if (['summary', 'makemysummary', 'strengths'].includes(n)) return 'summary';
  if (['direction', 'findmydirection'].includes(n)) return 'direction';
  if (['world', 'research', 'researchmysector', 'sector'].includes(n)) return 'world';
  if (['plan', 'myplan', 'makemyplan', 'yourplan', 'actionplan', 'nextsteps'].includes(n)) return 'plan';
  return null;
}

// The key's id, also when it carries a note in brackets ("Long term (5 to 10 years)").
function keyOf(raw) {
  const id = KEY_OF[normKey(raw)] || KEY_OF[normKey(String(raw).replace(/\([^)]*\)/g, ' '))] || null;
  const note = (String(raw).match(/\(([^)]*)\)/) || [])[1] || '';
  return { id, note: note.trim() };
}

const unbold = (line) => String(line).replace(/[*`]+/g, '').replace(/__/g, '');
const BULLET = /^\s*(?:[-\u2013\u2022*+>]\s+|\d+[.)]\s+)/;
const isBullet = (line) => BULLET.test(line) || BULLET.test(unbold(line));
// "**Open questions**" on its own line: a heading in bold.
const BOLD_HEADING = /^\s*(?:[-*+]\s+)?(\*\*|__)[^*_]+\1\s*:?\s*$/;

// Bullets, numbers, bold and quote marks around a line are ignored.
function cleanLine(line) {
  return unbold(String(line).replace(BULLET, '')).replace(/^\s*#{1,6}\s*/, '').replace(BULLET, '').trim();
}

// "=== PERSONAL IO START: SUMMARY ===", also "=== START PERSONAL IO ===", "=== END PERSONAL IO ===" or "=== END ===".
function markerOf(line) {
  const cl = cleanLine(line);
  const m = cl.match(/^=*\s*personal[\s-]*io\s+(start|end)\b\s*:?\s*([a-z ]*?)\s*=*\s*$/i)
    || cl.match(/^=*\s*(start|end)\s*:?\s*personal[\s-]*io\b\s*:?\s*([a-z ]*?)\s*=*\s*$/i);
  if (m) return { type: m[1].toLowerCase(), kind: kindOf(m[2]) };
  return /^={2,}\s*end\s*={2,}$/i.test(cl) ? { type: 'end', kind: null } : null;
}

// "value | from: cv | why: ..." -> { parts: ['value'], fields: { from: 'cv', why: '...' } }.
// "(from: cv)" at the end of a part counts too.
function splitValue(v, into = { parts: [], fields: {} }) {
  let s = String(v);
  s = s.replace(/\(\s*(from|source|date)\s*:\s*([^)]*)\)/gi, (_, k, val) => { into.fields[k.toLowerCase()] = val.trim(); return ''; });
  s.split('|').forEach((p) => {
    const t = p.trim();
    if (!t) return;
    const f = t.match(/^([a-z]{3,10}(?: on)?)\s*:\s*(.*)$/i);
    const label = f ? f[1].toLowerCase().replace(/\s+/g, '') : '';
    if (f && FIELD_LABELS.includes(label)) { into.fields[label] = f[2].trim(); return; }
    into.parts.push(t);
  });
  return into;
}

// The key lines of one piece of the paste.
function linesOf(body) {
  const lines = [];
  let last = null; let kind = null; let ignored = 0; let template = 0;
  body.forEach((line) => {
    if (/^\s*```/.test(line)) return;
    // A heading ("## Facts", "**Open questions**"), unless it is one of the keys ("**Paragraph:**" with the text below).
    const boldHead = BOLD_HEADING.test(line) && !keyOf(cleanLine(line).replace(/:\s*$/, '')).id;
    if (/^\s*#{1,6}\s/.test(unbold(line)) || boldHead) { last = null; if (cleanLine(line)) ignored += 1; return; }
    const bullet = isBullet(line);
    const cl = cleanLine(line);
    if (!cl) { last = null; return; }
    const m = cl.match(KEY_RE);
    const { id, note } = m ? keyOf(m[1]) : { id: null, note: '' };
    if (id === 'kind') { kind = kindOf(m[2]) || kind; last = null; return; }
    if (id) {
      if (PLACEHOLDER.test(m[2])) { template += 1; last = null; return; }
      // "In 5 to 10 years:" with the answer as a list below it: the list is its value (open).
      const entry = { key: id, note, value: m[2].trim(), open: !m[2].trim(), ...splitValue(m[2]) };
      lines.push(entry);
      last = entry;
      return;
    }
    // A list under "steps:" (or any label left empty) belongs to it, "- Step 1: ..." too.
    const listField = last && bullet ? last.listField || Object.keys(last.fields).find((k) => last.fields[k] === '') : null;
    if (listField) { last.listField = listField; last.fields[listField] = last.fields[listField] ? `${last.fields[listField]}; ${cl}` : cl; return; }
    if (last && last.open && bullet) {
      const more = splitValue(cl, { parts: [], fields: last.fields });
      if (last.parts.length && more.parts.length) last.parts[last.parts.length - 1] += `; ${more.parts.shift()}`;
      last.parts.push(...more.parts);
      last.value = last.value ? `${last.value}; ${cl}` : cl;
      return;
    }
    // "Note: ..." or "Sources: ..." is a line of its own, never glued onto the one before.
    if (m && /^[A-Z]/.test(m[1]) && m[1].trim().split(/\s+/).length <= 4) { ignored += 1; last = null; return; }
    if (last && bullet) { ignored += 1; return; } // other list items are not glued on
    if (last) { // a long line his Claude wrapped in two
      const keys = Object.keys(last.fields);
      const probe = splitValue(cl, { parts: [], fields: {} });
      if (keys[keys.length - 1] === 'message' && probe.parts.length === 1 && !Object.keys(probe.fields).length && !/\|/.test(cl)) { // a message wrapped in two ("message: Hi Ana," then "I am at Haas."): it is the one long field
        last.fields[keys[keys.length - 1]] += ` ${cl}`;
        last.value += ` ${cl}`;
        return;
      }
      const more = splitValue(cl, { parts: [], fields: last.fields });
      if (last.parts.length && more.parts.length) last.parts[last.parts.length - 1] += ` ${more.parts.shift()}`;
      last.parts.push(...more.parts);
      last.value += ` ${cl}`;
      return;
    }
    ignored += 1;
  });
  return { lines, kind, ignored, template };
}

// Reads the block his Claude sent back. Tolerates chat before and after, missing marks, bullets,
// bold, headings, code fences, any case, and long lines wrapped in two. The paste is cut into pieces
// (each START to END, and any text after the last END); the last piece with real lines counts, so the
// prompt's own template, pasted along with the answer, is never read as the answer.
// Returns { kind, marked, closed, lines: [{ key, note, parts, fields, value }], ignored, template }.
export function readBlock(text) {
  const raw = String(text || '').replace(/\r\n?/g, '\n').split('\n');
  const pieces = [];
  let cur = null; let lastEnd = -1;
  raw.forEach((line, i) => {
    const m = markerOf(line);
    if (!m) return;
    if (m.type === 'start') { if (cur) pieces.push(cur); cur = { kind: m.kind, marked: true, closed: false, from: i + 1, to: raw.length }; } else if (cur) {
      cur.to = i; cur.closed = true; pieces.push(cur); cur = null; lastEnd = i;
    }
  });
  if (cur) pieces.push(cur);
  if (!pieces.length) pieces.push({ kind: null, marked: false, closed: false, from: 0, to: raw.length });
  else if (lastEnd >= 0 && lastEnd > pieces[pieces.length - 1].from) pieces.push({ kind: null, marked: false, closed: false, from: lastEnd + 1, to: raw.length });
  let template = 0;
  const read = pieces.map((p) => {
    const r = linesOf(raw.slice(p.from, p.to));
    template += r.template;
    return { ...p, ...r, kind: r.kind || p.kind };
  });
  // The last marked block with real lines; text outside the marks counts only when no block has any.
  const pick = [...read].reverse().find((p) => p.marked && p.lines.length) || [...read].reverse().find((p) => p.lines.length) || read[read.length - 1];
  let { kind } = pick;
  if (!kind) {
    let best = 0;
    Object.entries(KIND_KEYS).forEach(([k, keys]) => {
      const n = pick.lines.filter((l) => keys.includes(l.key)).length;
      if (n > best) { best = n; kind = k; }
    });
  }
  return { kind, marked: pick.marked, closed: pick.closed, lines: pick.lines, ignored: pick.ignored, template, pickTemplate: pick.template };
}

const joinParts = (l) => l.parts.join(', ');
const nameCode = (s) => strengthCode(cleanText(stripQuotes(s), 80));
const yearIn = (s) => /\b(19|20)\d{2}\b/.test(String(s || ''));
const STRENGTH_STORY_KINDS = ['best', 'flow', 'help'];
// "from:", or "source:" when his Claude uses that word instead.
const fromOf = (l) => parseFrom(l.fields.from || l.fields.source || l.fields.sources || l.fields.basedon || l.fields.fuente || l.fields.fuentes || '');
const stampOf = (x) => [x && x.upd, x && x.at].filter(Boolean).sort().pop() || '';

// The story of one kind: the newest, if two devices each saved one before they synced.
export function latestStory(stories, kind) {
  let best = null;
  (Array.isArray(stories) ? stories : []).forEach((s) => {
    if (s && s.kind === kind && typeof s.text === 'string' && (!best || stampOf(s) > stampOf(best))) best = s;
  });
  return best;
}

function storyTexts(direction) {
  const list = direction && direction.stories;
  const map = {};
  [...STRENGTH_STORY_KINDS, 'y10', 'y3', 'm6'].forEach((k) => { const s = latestStory(list, k); if (s) map[k] = s.text; });
  return map;
}

// "CV: read", "CV: I read it", "CV: le\u00eddo" mean a CV was there; "none", "not included", "sin CV" mean it was not.
// Anything else says nothing, and then CV lines in the answer mean it was read.
function cvReadOf(value) {
  const n = normKey(value);
  if (!n) return null;
  if (/^(no|not|sin|ning|nada|empty|missing|na$)|didnot|dont|doesnot|notgiven|notincluded|notread|unread|without/.test(n)) return false;
  if (/read|yes|^si|leid|lei|recib|inclu|pasted|pegad|given|provided|received|attached|adjunt|^ok|true/.test(n)) return true;
  return null;
}

// Circle 1: "Make my summary" (his CV went with it; only these lines come back, never the CV).
function summaryFrom(block, direction, at) {
  const d = direction || {};
  const stories = storyTexts(d);
  const data = {
    at, v: SUMMARY_V, estimate: true, inputs: PROMPT_INPUTS.summary,
    paragraph: '', personality: '', cvRead: null, cvItems: [], storyStrengths: [], about: {}, hard: [], soft: [], misses: {}, now: {},
    fields: [], asked: [], answered: [],
  };
  const line = (t, max = 240) => clipWords(cleanText(t, max), LINE_WORDS);
  let dropped = 0;
  const abouts = [];
  block.lines.forEach((l) => {
    switch (l.key) {
      case 'paragraph': data.paragraph = clipWords(cleanText(joinParts(l), 1200), PARAGRAPH_WORDS); break;
      case 'personality': data.personality = line(joinParts(l), 400); break;
      // "Field: investment banking | rewards: Prudence, Perseverance | assumption: long hours, deals first".
      case 'field': {
        const text = cleanText(l.parts[0] || '', 120);
        const rewards = [...new Set(String(l.fields.rewards || l.fields.premia || l.parts[1] || '').split(/,|;|\band\b|\by\b|\//i).map(nameCode).filter(Boolean))].slice(0, 3);
        const assumption = line(l.fields.assumption || l.fields.assume || l.fields.supuesto || l.parts[2] || '');
        if (!text || !rewards.length || !assumption) { dropped += 1; break; }
        // v2.11: the AI's own read of whether the field fits how he sees himself (yes, partly or no).
        const fit = fieldFit(l.fields.fit || l.fields.encaja || '');
        if (data.fields.length < 3) data.fields.push({ text, rewards, assumption, ...(fit ? { fit } : {}) });
        break;
      }
      // "Asked: Why banking, if kindness comes first? | answer: My father's advice".
      case 'asked': {
        const q = line(l.parts[0] || '', 300);
        const a = line(l.fields.answer || l.fields.respuesta || l.parts[1] || '', 300);
        if (!q) { dropped += 1; break; }
        if (data.asked.length < 3) data.asked.push({ q, a });
        break;
      }
      // "Answered: Is the workshop a hobby? | answer: More than a hobby: it is where you teach."
      case 'answered': {
        const q = line(l.parts[0] || '', 300);
        const a = line(l.fields.answer || l.fields.respuesta || l.parts.slice(1).join(' ') || '', 300);
        if (!q || !a) { dropped += 1; break; }
        if (data.answered.length < 2) data.answered.push({ q, a });
        break;
      }
      // Only a clear "read" means a CV was there; "none", "(none)", "empty" or anything unclear means it was not.
      case 'cvread': data.cvRead = cvReadOf(l.value); break;
      case 'live': case 'doing': case 'before': data.now[l.key] = cleanText(joinParts(l), 200); break;
      case 'strength': {
        // "<name> | <line>", or the v2.7 forms "<name>: <line>" and "<name> - <line>".
        let name = l.parts[0] || ''; let rest = l.parts.slice(1).join(' ');
        if (l.parts.length === 1) {
          // "Perspective (Wisdom): advised founders": the name ends at the first colon or spaced dash.
          const cut = name.match(/^(.+?)(?:\s+[-\u2013]\s+|:\s*)(.*)$/);
          if (cut && strengthCode(cut[1])) [name, rest] = [cut[1], cut[2]];
        }
        const code = nameCode(name);
        if (!code) { dropped += 1; break; }
        const item = { code, side: 'strength', why: line(rest, 240) };
        const had = data.cvItems.findIndex((i) => i.code === code);
        // One line per strength. A CV line wins over a LinkedIn line, whichever came first.
        if (had < 0) data.cvItems.push(item);
        else if (fromLinkedIn(data.cvItems[had]) && !fromLinkedIn(item)) data.cvItems[had] = item;
        break;
      }
      case 'storystrength': {
        // "<name> | from: story:flow | quote: "..."", also with the story or the quote written without a label.
        const code = nameCode(l.parts[0]);
        const rest = l.parts.slice(1);
        const said = parseFrom([l.fields.from || l.fields.source, ...rest.filter((p) => /^stor(y|ies)\b/i.test(p))].join(','))
          .filter((c) => c.startsWith('story:')).map((c) => c.slice(6));
        const kinds = said.length ? said : STRENGTH_STORY_KINDS;
        const quotes = [l.fields.quote, ...rest.filter((p) => !/^stor(y|ies)\b/i.test(p))].filter(Boolean).map(stripQuotes);
        let kind = null; let quote = '';
        quotes.some((q) => { kind = kinds.find((k) => verifyQuote(stories[k], q)) || null; quote = q; return !!kind; });
        if (!code || !kind) { dropped += 1; break; }
        if (!data.storyStrengths.some((x) => x.code === code && x.kind === kind)) data.storyStrengths.push({ code, kind, quote: cleanText(quote, 240) });
        break;
      }
      case 'hardskill': case 'softskill': {
        const skill = cleanText(l.parts[0], 80);
        const labeled = l.fields.strength !== undefined;
        const code = nameCode(labeled ? l.fields.strength : l.parts[1]);
        const line = cleanText((labeled ? l.parts[1] : l.parts[2]) || l.fields.link || '', 240);
        if (!skill || !code) { dropped += 1; break; }
        const list = l.key === 'hardskill' ? data.hard : data.soft;
        if (list.length < 6) list.push({ skill, code, line });
        break;
      }
      case 'cvmisses': {
        const code = nameCode(l.parts[0]);
        if (!code) { dropped += 1; break; }
        data.misses[code] = line(l.parts.slice(1).join(' ') || l.fields.why || '', 240);
        break;
      }
      case 'about': abouts.push(l); break;
      default: break;
    }
  });
  if (data.cvRead === null && (data.cvItems.length || data.hard.length || data.soft.length || Object.keys(data.now).length)) data.cvRead = true;
  // "CV: none": whatever looks like it came from a CV did not, so it is left out.
  if (data.cvRead === false) {
    dropped += data.cvItems.length + data.hard.length + data.soft.length + Object.keys(data.misses).length + Object.keys(data.now).length + data.fields.length;
    Object.assign(data, { cvItems: [], hard: [], soft: [], misses: {}, now: {}, fields: [] });
  }
  // Each source an About line claims is checked against his data; claims that do not hold are removed.
  const top = d.doneAt ? strengthResult(d).top : [];
  const cvCodes = new Set(data.cvItems.length ? data.cvItems.map((i) => i.code)
    : (Array.isArray(d.cv && d.cv.items) ? d.cv.items : []).filter((i) => i && i.side === 'strength').map((i) => i.code));
  const mineCodes = new Set((Array.isArray(d.mine) ? d.mine : []).filter((m) => m && !m.gone && m.side === 'strength').map((m) => m.code));
  const told = (k) => !!(stories[k] || '').trim();
  const holds = (c, code) => (c === 'quiz' ? top.includes(code) : c === 'cv' ? cvCodes.has(code) : c === 'mine' ? mineCodes.has(code)
    : c === 'story' ? STRENGTH_STORY_KINDS.some(told) : c.startsWith('story:') ? told(c.slice(6)) : false);
  abouts.forEach((l) => {
    const code = nameCode(l.parts[0]);
    const from = code ? fromOf(l).filter((c) => holds(c, code)) : [];
    if (!code || !from.length) { dropped += 1; return; }
    const [, p1, p2, p3, p4] = l.parts;
    data.about[code] = {
      what: line(l.fields.what ?? p1 ?? '', 300),
      life: line(l.fields.life ?? p2 ?? '', 300),
      good: line(l.fields.good ?? p3 ?? '', 300),
      watch: line(l.fields.watch ?? p4 ?? '', 300),
      from,
    };
  });
  const missing = [];
  if (!data.paragraph) missing.push('Paragraph');
  if (!Object.keys(data.about).length) missing.push('About lines');
  return { data, dropped, missing };
}

const NONE_VALUE = /^(none|n\/?a|nothing|no|-|ninguno|ninguna|nada)\.?$/i;
// "fit: partly" on a Field line: yes, partly or no (also in Spanish), or null when it cannot be read.
function fieldFit(v) {
  const t = normKey(v);
  if (!t) return null;
  if (/^(partly|partially|inpart|somewhat|mixed|some|enparte|parcialmente|algo)/.test(t)) return 'partly';
  if (/^(no|not|poorly|poor|badly|doesnot|itdoesnot|notreally|notwell)/.test(t)) return 'no';
  if (/^(yes|si|well|good|fits|itfits|mostly|clearly)/.test(t)) return 'yes';
  return null;
}
// v2.11: a horizon or a goal that is no answer at all ("(not told yet)", "See above", "TBD").
const NO_ANSWER = /^[\s([]*(none|n\/?a|nothing|-+|\?+|tbd|to be decided|to be defined|unknown|not sure|not told yet|not set yet|not yet|not decided( yet)?|see above|same as above|as above|pending|ninguno|ninguna|nada|por definir|no s[eé]|todav[ií]a no|pendiente|ver arriba)[\s.)\]]*$/i;
export const isNoAnswer = (t) => !String(t || '').trim() || NO_ANSWER.test(String(t).trim());

// Circle 2: "Find my direction" (his Claude interviewed him in its own chat).
function directionFrom(block, direction, at) {
  const data = { at, v: PROMPT_V, estimate: true, inputs: PROMPT_INPUTS.direction, connections: [], open: [], resolved: [], horizons: {}, ultimate: null };
  let dropped = 0;
  const okFrom = PROMPT_INPUTS.direction;
  const listOf = { connection: 'connections', open: 'open', resolved: 'resolved' };
  block.lines.forEach((l) => {
    if (listOf[l.key]) {
      const text = cleanText(joinParts(l), 400);
      if (NONE_VALUE.test(text)) return; // "Resolved: none" is no item
      const from = fromOf(l).filter((c) => okFrom.includes(c));
      if (!text || !from.length) { dropped += 1; return; }
      const list = data[listOf[l.key]];
      if (list.length < 6) list.push({ text, from });
    } else if (['y10', 'y3', 'm6'].includes(l.key)) {
      const text = cleanText(joinParts(l), 700);
      if (text && !isNoAnswer(text)) data.horizons[l.key] = { text, from: [l.key, 'chat'] };
    } else if (l.key === 'ultimate') {
      // The ultimate goal comes out of the interview: with no "from:" at all it is from the chat
      // (v2.11). A "from:" that names nothing real ("general knowledge") still leaves it out.
      const text = cleanText(joinParts(l), 240);
      const given = l.fields.from || l.fields.source || l.fields.sources || l.fields.basedon || l.fields.fuente || l.fields.fuentes;
      const from = given ? [...new Set(fromOf(l).flatMap((c) => (c === 'story' ? ['y10', 'y3', 'm6'] : [c])))].filter((c) => okFrom.includes(c)) : ['chat'];
      if (text && !isNoAnswer(text) && from.length) data.ultimate = { text, from }; else dropped += 1;
    }
  });
  const missing = [];
  if (!data.ultimate) missing.push('Ultimate goal');
  FUTURE_KINDS.forEach((k) => { if (!data.horizons[k.kind]) missing.push(k.when); });
  return { data, dropped, missing };
}

const REC_TYPES = { niche: 'niche', specificniche: 'niche', place: 'place', move: 'place', elsewhere: 'place', location: 'place', city: 'place', anotherplace: 'place', sector: 'sector', othersector: 'sector', anothersector: 'sector', tools: 'sector' };

// How long a step says it takes, in minutes: "(10 min)", "5-minute", "(1 hour)", "2 hrs", "half an hour".
function minutesIn(s) {
  const t = String(s).toLowerCase();
  const half = t.match(/\(?\s*(?:about\s+)?half (?:an? )?hour\s*\)?|\(?\s*media hora\s*\)?/);
  if (half) return { min: 30, match: half[0] };
  const one = t.match(/\(?\s*(?:about\s+)?an hour\s*\)?|\(?\s*una hora\s*\)?/);
  if (one) return { min: 60, match: one[0] };
  // "10-15 min" or "10 to 15 min": the longer end counts.
  const num = '(\\d+(?:\\.\\d+)?)(?:\\s*(?:-|to|a)\\s*(\\d+(?:\\.\\d+)?))?';
  const h = t.match(new RegExp(`\\(?\\s*(?:about\\s+)?${num}\\s*-?\\s*(?:h|hr|hrs|hour|hours|hora|horas)\\b\\.?\\s*\\)?`));
  if (h) return { min: Math.round(Number(h[2] || h[1]) * 60), match: h[0] };
  const m = t.match(new RegExp(`\\(?\\s*(?:about\\s+)?${num}\\s*-?\\s*(?:m|min|mins|minute|minutes|minuto|minutos)\\b\\.?\\s*\\)?`));
  if (m) return { min: Math.round(Number(m[2] || m[1])), match: m[0] };
  return { min: null, match: '' };
}

// "Call 3 people (10 min); write the post (15 min)": micro-steps of 15 minutes or less. A step longer
// than that, or with no time at all, is not kept as a micro-step; it is counted in stepsOut.
function stepsOf(text) {
  const steps = []; let out = 0;
  // "A (10 min), B (5 min)" is two steps.
  String(text || '').replace(/\)\s*,\s*/g, ');').split(/;|\n/).forEach((raw) => {
    const s = raw.trim().replace(BULLET, '').replace(/^step\s*\d+\s*[:.)-]\s*/i, '');
    if (!s) return;
    const { min, match } = minutesIn(s);
    const i = match ? s.toLowerCase().indexOf(match) : -1;
    const t = cleanText(i >= 0 ? `${s.slice(0, i)} ${s.slice(i + match.length)}` : s, 160);
    if (!t) return;
    if (min === null || min > 15) { out += 1; return; }
    if (steps.length < 5) steps.push({ text: t, min });
  });
  return { steps, out };
}

// A source has to name where a fact comes from: a link, a report or a series. "n/a", "none found" or
// "general knowledge" is no source.
const NO_SOURCE_START = /^(?:n\.?\s*\/?\s*a\.?|none|unknown|tbd|tbc|to be (?:confirmed|determined)|unverified|not (?:found|available|known|verified|sure)|no (?:reliable |clear |known |specific )?(?:source|data|link|reference)s?)(?=$|[\s,;:.()-])/i;
const NO_SOURCE_ALL = /^(?:various|internal|estimates?|estimated|my (?:own )?(?:estimate|view|knowledge)|own estimate)\.?$/i;
const NO_SOURCE_ANY = /\b(?:general|common|my own|personal|model|own) knowledge\b|\btraining data\b/i;
const realSource = (s) => s.length >= 3 && !NO_SOURCE_START.test(s.trim()) && !NO_SOURCE_ALL.test(s.trim()) && !NO_SOURCE_ANY.test(s);

// "yes", "partly" or "not yet": how much a horizon makes sense with the market now.
export const FIT_WORDS = { yes: 'Makes sense', partly: 'Partly', notyet: 'Not yet' };
// A word ends where no letter follows (also after "\u00ed", which \b does not see as a letter).
const FIT_START = [
  ['notyet', /^(?:not\s+yet|not\s+really|no|not|doesn'?t|does\s+not|clearly\s+not|weak|unclear|todav[i\u00ed]a\s+no|a[u\u00fa]n\s+no)(?!\p{L})/iu],
  ['partly', /^(?:partly|partially|in\s+part|somewhat|mostly|half|mixed|en\s+parte|parcialmente|a\s+medias)(?!\p{L})/iu],
  ['yes', /^(?:yes|s[i\u00ed]|it\s+makes\s+sense|makes\s+sense|tiene\s+sentido)(?!\p{L})/iu],
];
function fitWord(s) {
  const t = stripQuotes(String(s || '').trim());
  for (const [word, re] of FIT_START) {
    const m = t.match(re);
    if (m) return { word, rest: t.slice(m[0].length).replace(/^[\s,.;:!-]+/, '').replace(/^(?:because|since|porque)\s+/i, '').trim() };
  }
  return null;
}
const horizonOf = (s) => {
  const n = normKey(s);
  const h = n ? HORIZON_OF.find(([, re]) => re.test(n)) : null;
  return h ? h[0] : null;
};

// Circle 3, a quick look (his decision, Dec 9): "Now", "Focus" and the reasons come from his AI's own
// knowledge, so no source is required; a real source or date is kept when there is one, a fake one
// ("general knowledge", "n/a") is not shown as a source. The same answer brings the final assessment:
// how each horizon fits the market, a verdict, where to apply, CV changes and this week.
// The lines of the v2.8 format (recommendations, suggested goals, the quarter) are still read, but an
// answer without a Verdict is turned down (saved v2.8 data keeps working; it just does not make an assessment).
function worldFrom(block, direction, at) {
  const data = {
    at, v: WORLD_V, estimate: true, inputs: PROMPT_INPUTS.world,
    sector: '', place: '', facts: [], focus: [], easy: [], hard: [], fits: {}, verdict: '', apply: [], cvChanges: [], asOf: '',
    recs: [], test: [], library: [], goals: [], needs: [], quarter: null, week: [], stepsOut: 0,
  };
  let dropped = 0;
  const okFrom = PROMPT_INPUTS.world;
  const factual = { fact: ['facts', 6], easy: ['easy', 3], hard: ['hard', 3] };
  block.lines.forEach((l) => {
    if (factual[l.key]) {
      const text = cleanText(l.parts[0] || '', 320);
      if (!text) { dropped += 1; return; }
      const src = cleanText(l.fields.source || '', 240);
      const date = cleanText(l.fields.date || '', 40);
      const [name, cap] = factual[l.key];
      if (data[name].length < cap) data[name].push({ text, source: realSource(src) ? src : '', date: yearIn(date) ? date : '' });
      return;
    }
    switch (l.key) {
      case 'sector': data.sector = cleanText(l.parts[0] || '', 120); data.place = cleanText(l.fields.place || l.fields.lugar || l.parts[1] || '', 120); break;
      case 'focus': { const t = cleanText(joinParts(l), 320); if (t && data.focus.length < 2) data.focus.push(t); break; }
      case 'fit': {
        // "Fits: 5 to 10 years | partly | why", also "Fit (long term): Yes, because ...".
        const parts = [l.note, ...l.parts].filter(Boolean).flatMap((p) => {
          const m = p.match(/^([^:,]{3,40})[:,]\s*(.+)$/);
          return m && horizonOf(m[1]) && m[1].trim().split(/\s+/).length <= 6 ? [m[1], m[2]] : [p];
        });
        const hi = parts.findIndex((p) => horizonOf(p));
        if (hi < 0) { dropped += 1; break; }
        const kind = horizonOf(parts[hi]);
        let word = null; const why = [];
        parts.forEach((p, i) => {
          if (i === hi) return;
          const f = word ? null : fitWord(p);
          if (f) { word = f.word; if (f.rest.length > 3) why.push(f.rest); } else why.push(p);
        });
        const text = cleanText(l.fields.why || why.join(', '), 320);
        if (!word && !text) { dropped += 1; break; }
        data.fits[kind] = { word, why: text };
        break;
      }
      case 'verdict': data.verdict = cleanText(joinParts(l), 700); break;
      case 'apply': case 'cvchange': {
        const text = cleanText(l.parts[0] || '', 200);
        if (!text) { dropped += 1; break; }
        const list = l.key === 'apply' ? data.apply : data.cvChanges;
        if (list.length < 5) list.push({ text, why: cleanText(l.fields.why || l.parts.slice(1).join(', '), 300) });
        break;
      }
      case 'asof': data.asOf = cleanText(joinParts(l), 40); break;
      case 'rec': {
        // "Recommendation: niche | ..." or "Recommendation (niche): ...".
        const first = REC_TYPES[normKey(l.parts[0])];
        const type = first || REC_TYPES[normKey(l.note)];
        const text = cleanText((first ? l.parts.slice(1) : l.parts).join(', '), 400);
        if (!type || !text) { dropped += 1; break; }
        if (data.recs.filter((r) => r.type === type).length < 2) data.recs.push({ type, text });
        break;
      }
      case 'test': { const t = cleanText(joinParts(l), 240); if (t && data.test.length < 5) data.test.push(t); break; }
      case 'library': { const t = cleanText(joinParts(l), 200); if (t && data.library.length < 3) data.library.push(t); break; }
      case 'goal': {
        const title = cleanText(l.parts[0] || '', 120);
        const from = fromOf(l).filter((c) => okFrom.includes(c));
        if (!title || !from.length) { dropped += 1; break; }
        if (data.goals.length < 3) data.goals.push({ title, why: cleanText(l.fields.why || '', 300), need: cleanText(l.fields.need || '', 240), from });
        break;
      }
      case 'need': {
        const goal = cleanText(String(l.parts[0] || '').replace(/^\d+[.)]\s*/, ''), 120);
        const text = cleanText(l.parts.slice(1).join(', ') || l.fields.why || '', 240);
        if (goal && text && data.needs.length < 10) data.needs.push({ goal, text });
        break;
      }
      case 'quarter': {
        const text = cleanText(l.parts[0] || '', 240);
        if (text) data.quarter = { text, goal: cleanText(l.fields.goal || l.parts[1] || '', 120) };
        break;
      }
      case 'week': {
        const text = cleanText(l.parts[0] || '', 160);
        if (!text) break;
        const { steps, out } = stepsOf(l.fields.steps || l.parts.slice(1).join(';'));
        data.stepsOut += out;
        if (data.week.length < 3) data.week.push({ text, goal: cleanText(l.fields.goal || '', 120), steps });
        break;
      }
      default: break;
    }
  });
  const missing = [];
  if (!data.sector) missing.push('Sector');
  if (!data.facts.length) missing.push('Now');
  if (!data.verdict) missing.push('Verdict');
  return { data, dropped, missing };
}

// ---------- v2.12: "Make my plan" (what to do next) ----------
// One more answer from his own AI, after the quick look: where to aim (paths, with what each asks and
// what he is missing), what to do now, what can wait, what to drop, who to reach and why they would
// answer, which CV lines to change, and this week. Plain rules read it, like the three before.
export const PLAN_V = 1;
export const MARKET_OLD_DAYS = 30;
const PLAN_CAPS = { paths: 3, gaps: 6, triage: 3, reach: 3, cvLines: 5, week: 3, reality: 3 };
// Where a shared ground may come from: what he told the app or his AI, never something the AI knows by itself.
const GROUND_FROM = ['cv', 'now', 'extra', 'chat'];
// Words for how a path looks. Anything else is left empty: the app never shows a number the AI made up.
const LEVEL_WORDS = {
  fit: [['strong', /^(strong|high|great|good|yes|fuerte|alto|alta|bueno|buena|fitswell|goodfit)/], ['weak', /^(weak|low|poor|bad|no$|not$|nofit|notafit|notagoodfit|debil|bajo|baja|malo|mala)/],
    ['medium', /^(medium|moderate|mid|partly|partial|some|ok|okay|average|medio|media|moderado|enparte)/]],
  pay: [['high', /^(high|well|good|great|strong|alto|alta|bueno|bien)/], ['low', /^(low|poor|less|small|modest|bajo|baja|menos)/],
    ['medium', /^(medium|moderate|mid|fair|ok|okay|average|decent|medio|media|moderado)/]],
  door: [['closed', /^(closed|shut|frozen|none|cerrad|nohiring|notopen|hiringfreeze|hiringpause|hiringstop|hiringhalt)/], ['open', /^(open|opening|hiring$|hiringnow|activelyhiring|easy|wide|abiert)/],
    ['hard', /^(hard|tight|difficult|competitive|slow|narrow|selective|small|dificil|competitiv|cerrandose)/]],
};
const planLevel = (kind, v) => {
  const t = normKey(v);
  if (!t) return null;
  const hit = LEVEL_WORDS[kind].find(([, re]) => re.test(t));
  return hit ? hit[0] : null;
};
const NO_GROUND = /^(none\b|n\/?a\b|nothing\b|no\b|not\b|nada\b|ninguno|ninguna|sin\b|unclear|unknown|possibly|maybe|perhaps|probably|tal vez|quizas)|nothing in common|\bno (shared|common|real)\b/i;
// "Same city" or "same field" is not a reason for a stranger to answer: only a school, an employer, a club,
// an event, a text or a person is. A ground made only of such words (and the city he lives in) is no ground.
const GROUND_GENERIC = new Set(('same city town field industry sector area region country place location line work working works worked both we our in at the a an and or of on to with from also too similar likewise live living based is are '
  + 'misma mismo ciudad campo rubro ambos mismos en de la el y').split(' '));
function weakGround(ground, direction) {
  const live = (nowView(direction).find((f) => f.key === 'live') || {}).text || '';
  const own = new Set(normWords(live).split(' ').filter(Boolean));
  return !normWords(ground).split(' ').filter(Boolean).some((w) => !GROUND_GENERIC.has(w) && !own.has(w));
}

// Every text he wrote or confirmed, to check a number against (his AI's chat with him is not here, so a
// number that is not found is marked "check it", never dropped).
function planHay(direction, files = {}) {
  const d = direction || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const doc = (f) => (f && typeof f.text === 'string' ? f.text : '');
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : {};
  const parts = [doc(files.cv), doc(files.linkedin)];
  nowView(d).forEach((f) => parts.push(f.text));
  nowExtra(d).forEach((x) => parts.push(x.text));
  arr(d.stories).forEach((s) => { if (s && !s.gone) parts.push(s.text); });
  arr(d.mine).forEach((m) => { if (m && !m.gone) parts.push(m.why); });
  Object.values(a.horizons || {}).forEach((h) => parts.push(h && h.text));
  parts.push(a.ultimate && a.ultimate.text);
  return parts.filter((x) => typeof x === 'string' && x).join('\n');
}
// Numbers of 2 digits or more in a line that are not in what he wrote ("40%", "2019", "$120k"), at most 3.
// "15 minutes" in an ask is not a claim, so minutes, hours, days and weeks are skipped.
export function unsureNumbers(text, hay) {
  const unthousand = (s) => String(s || '').replace(/(\d),(?=\d{3}(?!\d))/g, '$1');
  const claims = unthousand(text).replace(/\d+(?:\.\d+)?\s*(?:-|to|a)?\s*\d*\s*(?:min|mins|minutes?|minutos?|hours?|hrs?|horas?|days?|dias?|weeks?|semanas?)\b/gi, ' ');
  const known = unthousand(hay);
  const out = [];
  (claims.match(/[$€£]?\d[\d.]*\d%?|[$€£]?\d%?/g) || []).forEach((tok) => {
    const core = tok.replace(/[^\d.]/g, '').replace(/\.$/, '');
    if (core.replace(/\D/g, '').length < 2 || known.includes(core) || out.includes(tok)) return;
    out.push(tok);
  });
  return out.slice(0, 3);
}

function planFrom(block, direction, at, files = {}) {
  const a = direction && direction.analysis && typeof direction.analysis === 'object' ? direction.analysis : {};
  const data = {
    at, v: PLAN_V, estimate: true, inputs: PROMPT_INPUTS.plan,
    noGoal: !(a.ultimate && a.ultimate.text),
    bottom: '', reality: [], paths: [], gaps: [], doNow: [], canWait: [], drop: [], reach: [], cvLines: [], week: [], asOf: '', stepsOut: 0,
  };
  let dropped = 0;
  const hay = planHay(direction, files);
  // With no CV or LinkedIn file on this device the app cannot tell what he wrote, so it flags nothing and says so.
  data.numbersChecked = !!((files.cv && files.cv.text) || (files.linkedin && files.linkedin.text));
  const numCheck = (text) => (data.numbersChecked ? unsureNumbers(text, hay) : []);
  const triage = { donow: 'doNow', canwait: 'canWait', drop: 'drop' };
  block.lines.forEach((l) => {
    switch (l.key) {
      case 'bottom': if (!data.bottom) data.bottom = cleanText(joinParts(l), 600); break;
      case 'reality': { const t = cleanText(joinParts(l), 300); if (t && !isNoAnswer(t) && data.reality.length < PLAN_CAPS.reality) data.reality.push(t); break; }
      case 'path': {
        const name = cleanText(l.parts[0] || l.note || '', 120);
        if (!name || isNoAnswer(name)) { dropped += 1; break; }
        if (data.paths.some((p) => normWords(p.name) === normWords(name))) break;
        if (data.paths.length < PLAN_CAPS.paths) {
          data.paths.push({ name, fit: planLevel('fit', l.fields.fit || l.fields.encaja), pay: planLevel('pay', l.fields.pay), door: planLevel('door', l.fields.door),
            cost: cleanText(l.fields.cost || '', 200), why: cleanText(l.fields.why || l.parts.slice(1).join(', '), 240) });
        }
        break;
      }
      case 'gap': {
        const path = cleanText(l.parts[0] || l.note || (data.paths.length === 1 ? data.paths[0].name : ''), 120);
        const requires = cleanText(l.fields.requires || '', 240);
        const missing = cleanText(l.fields.missing || '', 240);
        if (!path || (!requires && !missing)) { dropped += 1; break; }
        if (data.gaps.length < PLAN_CAPS.gaps) data.gaps.push({ path, requires, have: cleanText(l.fields.have || '', 240), missing, close: cleanText(l.fields.close || '', 240) });
        break;
      }
      case 'donow': case 'canwait': case 'drop': {
        const text = cleanText(l.parts[0] || '', 200);
        if (!text || isNoAnswer(text)) break; // "Drop: nothing" is no item
        const list = data[triage[l.key]];
        const g = String(l.fields.goal || '');
        const goal = horizonOf(g) || (/ultimate|final|meta/.test(normKey(g)) ? 'ultimate' : null);
        if (list.length < PLAN_CAPS.triage) list.push({ text, goal, goalText: goal ? '' : cleanText(g, 120), why: cleanText(l.fields.why || l.parts.slice(1).join(', '), 240) });
        break;
      }
      case 'reach': {
        const who = cleanText(l.parts[0] || '', 160);
        if (!who || isNoAnswer(who)) { dropped += 1; break; }
        if (data.reach.length >= PLAN_CAPS.reach) break;
        const ground = cleanText(l.fields.ground || '', 240);
        const ask = cleanText(l.fields.ask || '', 200);
        // People answer when they have a reason: with no real shared ground there is no message to write yet.
        if (!ground || NO_GROUND.test(ground) || isNoAnswer(ground) || weakGround(ground, direction)) { data.reach.push({ who, ground: '', from: [], ask, message: '', noGround: true, check: [] }); break; }
        const from = fromOf(l).filter((c) => GROUND_FROM.includes(c));
        if (!from.length) { dropped += 1; break; }
        const message = clipWords(cleanText(l.fields.message || '', 700), 60);
        data.reach.push({ who, ground, from, ask, message, noGround: false, check: numCheck(`${ground} ${message}`, hay) });
        break;
      }
      case 'cvline': {
        const line = cleanText(l.fields.new || (l.fields.where ? l.parts[0] : '') || '', 320);
        if (!line) { dropped += 1; break; }
        if (data.cvLines.length < PLAN_CAPS.cvLines) {
          data.cvLines.push({ where: cleanText(l.fields.where || (l.fields.new ? l.parts[0] : '') || '', 120), line, why: cleanText(l.fields.why || '', 240), check: numCheck(line, hay) });
        }
        break;
      }
      case 'week': {
        const text = cleanText(l.parts[0] || '', 160);
        if (!text) break;
        const { steps, out } = stepsOf(l.fields.steps || l.parts.slice(1).join(';'));
        data.stepsOut += out;
        const g = String(l.fields.goal || '');
        if (data.week.length < PLAN_CAPS.week) data.week.push({ text, goal: horizonOf(g) || null, goalText: horizonOf(g) ? '' : cleanText(g, 120), steps });
        break;
      }
      case 'asof': data.asOf = cleanText(joinParts(l), 40); break;
      default: break;
    }
  });
  // Numbers about the market (a pay, a share, a year) never come from what he wrote: his AI can be wrong, so they are shown as checks.
  data.marketCheck = unsureNumbers([data.bottom, ...data.reality, ...data.paths.map((x) => `${x.why} ${x.cost}`)].join(' '), '');
  const missing = [];
  if (!data.bottom) missing.push('Bottom line');
  if (!data.paths.length) missing.push('Path');
  if (!data.doNow.length) missing.push('Do now');
  return { data, dropped, missing };
}

const READERS = { summary: summaryFrom, direction: directionFrom, world: worldFrom, plan: planFrom };
const BLOCK_NAMES = { summary: 'SUMMARY', direction: 'DIRECTION', world: 'WORLD', plan: 'PLAN' };

// When pasting again cannot help (his Claude keeps another format), he can send it this note instead.
export function fixNote(kind, missing = []) {
  const name = BLOCK_NAMES[kind];
  return `Please send your answer again, as only the block from "=== PERSONAL IO START${name ? `: ${name}` : ''} ===" to "=== PERSONAL IO END ===", with nothing before or after it. Keep the words before each colon in English, exactly as in my first message, one line each, and keep every "from:".${missing.length ? ` These parts were missing: ${missing.join(', ')}.` : ''}`;
}

// The one entry for any answer he pastes. `expect` is the box he used: an answer for another step
// is read anyway and said where it goes. Nothing is ever replaced when ok is false; `fix` is a note
// he can copy for his Claude when pasting again would not help.
export function readReply(text, { expect = null, direction = {}, at = new Date().toISOString(), files = {} } = {}) {
  if (!String(text || '').trim()) return { ok: false, kind: null, missing: [], message: 'Paste the answer from your AI first.', fix: '' };
  const block = readBlock(text);
  const fail = (message, missing = [], kind = block.kind || expect) => ({ ok: false, kind: block.kind, missing, message, fix: fixNote(kind, missing) });
  // The prompt itself (its block is all "<...>"), pasted back before going to his Claude.
  const isPrompt = block.template && (!block.lines.length || (!block.marked && block.template >= 3)
    || (block.pickTemplate >= 3 && block.pickTemplate >= block.lines.length));
  if (isPrompt) return fail('This is the prompt itself. Paste it into your AI first, then paste its answer here.');
  if (!block.kind || !block.lines.length) return fail(PASTE_AGAIN);
  if (block.marked && !block.closed) return fail('The end of this answer is missing. Copy all of it from your AI and paste it here.');
  const read = READERS[block.kind](block, direction || {}, at, files || {});
  const { data, missing } = read;
  // A line that still holds a "<...>" of the prompt is left out too.
  const dropped = read.dropped + (block.pickTemplate || 0);
  if (missing.length) {
    return fail(`Some parts did not come through (${missing.join(', ')}). Copy the note for your AI, paste it there, then paste its new answer here.`, missing);
  }
  const elsewhere = !!expect && expect !== block.kind;
  const notes = [];
  if (elsewhere) notes.push(`This is the answer for "${REPLY_KINDS[block.kind].title}", so it went there.`);
  if (dropped) notes.push(block.kind === 'world' ? `${dropped} line${dropped === 1 ? ' was' : 's were'} left out because the app could not read ${dropped === 1 ? 'it' : 'them'}.`
    : block.kind === 'plan' ? `${dropped} line${dropped === 1 ? ' was' : 's were'} left out because the app could not read or check ${dropped === 1 ? 'it' : 'them'}.`
    : `${dropped} line${dropped === 1 ? ' was' : 's were'} left out because ${dropped === 1 ? 'it' : 'they'} could not be checked against what you wrote.`);
  return { ok: true, kind: block.kind, data, dropped, elsewhere, note: notes.join(' ') };
}

// A summary answer goes into his data: the summary itself, and its CV lines replace the older ones
// (only when it brought some, so a summary made without a CV keeps the v2.7 lines).
// A summary made without a CV keeps the CV facts (where he lives, hard skills, what the CV misses)
// from the last summary that read one; `cvAt` says when that CV was read.
export function withSummary(direction, data) {
  const d = { ...(direction || {}) };
  if (!data || typeof data !== 'object') return d;
  const { cvItems, ...summary } = data;
  const items = Array.isArray(cvItems) ? cvItems : [];
  const old = d.summary && typeof d.summary === 'object' ? d.summary : null;
  const oldCvAt = old ? old.cvAt || (old.cvRead ? old.at : null) : null;
  if (summary.cvRead) summary.cvAt = summary.at;
  else if (oldCvAt) Object.assign(summary, { cvAt: oldCvAt, now: old.now || {}, hard: old.hard || [], soft: old.soft || [], misses: old.misses || {}, fields: old.fields || [] });
  d.summary = summary;
  // The v2.7 CV weakness lines stay in his data (never shown).
  const weak = (Array.isArray(d.cv && d.cv.items) ? d.cv.items : []).filter((i) => i && i.side === 'weakness');
  if (items.length) d.cv = { at: summary.at, items: [...items.slice(0, 24), ...weak] };
  return d;
}

// "Where I am now": what he wrote wins; otherwise what his CV says (marked as such); otherwise empty.
export function nowView(direction) {
  const d = direction || {};
  const own = d.now && typeof d.now === 'object' ? d.now : {};
  const cv = d.summary && d.summary.now && typeof d.summary.now === 'object' ? d.summary.now : {};
  return NOW_FIELDS.map((f) => {
    const mine = cleanText(own[f.key] || '', 300);
    if (mine) return { ...f, text: mine, from: 'now' };
    // He emptied what his CV said (v2.11, `cleared`): it stays empty.
    if (own.cleared && own.cleared[f.key]) return { ...f, text: '', from: null };
    const fromCv = cleanText(cv[f.key] || '', 300);
    if (fromCv) return { ...f, text: fromCv, from: 'cv' };
    return { ...f, text: '', from: null };
  });
}
export function nowExtra(direction) {
  const d = direction || {};
  return (Array.isArray(d.now && d.now.extra) ? d.now.extra : []).filter((x) => x && !x.gone && typeof x.text === 'string' && x.text.trim());
}

// Circle 1, the summary on top (his decision, Dec 8): the strengths found in more of the sources
// (questionnaire core list, his stories, his CV, the ones he added) come first; from v2.11 equal ones
// go by the questionnaire's place (score), then A to Z. 3 to 7; with fewer than 3, the questionnaire's
// core list fills in. Lower-tier strengths stay out unless he added them himself.
// The sources of each one are kept for "Where this comes from", not shown in the summary.
export function strengthSummary(direction, config = CONFIG) {
  const d = direction || {};
  const see = strengthsISee(d, config);
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  const out = { ready: false, made: false, stale: false, list: [], cvGaps: [], hard: [], paragraph: '', personality: '', at: sum ? sum.at || null : null, notice: ESTIMATE_NOTICE };
  if (!see.done || see.tooFew) return out;
  const { top, bottom } = see.result;
  const stories = storyTexts(d);
  const arr = (x) => (Array.isArray(x) ? x : []);
  const tagged = new Set();
  STRENGTH_STORY_KINDS.forEach((k) => {
    const s = latestStory(d.stories, k);
    if (s && s.text.trim()) arr(s.tags).forEach((c) => { if (NAMES[c]) tagged.add(c); });
  });
  // Story strengths his Claude found count only while the quote is still in the story.
  const readInStory = new Set(arr(sum && sum.storyStrengths).filter((x) => x && NAMES[x.code] && verifyQuote(stories[x.kind], x.quote)).map((x) => x.code));
  const cvCodes = new Set(arr(d.cv && d.cv.items).filter((i) => i && i.side === 'strength' && NAMES[i.code]).map((i) => i.code));
  const mine = new Set(arr(d.mine).filter((m) => m && !m.gone && m.side === 'strength' && NAMES[m.code]).slice(0, MINE_MAX).map((m) => m.code));
  const sourcesOf = (c) => [top.includes(c) && 'quiz', (tagged.has(c) || readInStory.has(c)) && 'story', cvCodes.has(c) && 'cv', mine.has(c) && 'mine'].filter(Boolean);
  // v2.11: equal ones by the questionnaire's score (his rule: no order that is not about importance).
  const byName = byPlace(see.result);
  const all = new Set([...top, ...tagged, ...readInStory, ...cvCodes, ...mine]);
  // In: two sources or more, filled to 3 from the core list, A to Z; then every strength he added
  // himself (his word counts on its own). What he adds never pushes another one out.
  const base = [...all].filter((c) => NAMES[c] && !mine.has(c) && !bottom.includes(c) && sourcesOf(c).length >= 2);
  [...top].sort(byName).forEach((c) => { if (base.length < SUMMARY_MIN && !base.includes(c) && !mine.has(c)) base.push(c); });
  let list = [...base, ...mine].sort((a, b) => sourcesOf(b).length - sourcesOf(a).length || byName(a, b));
  // Cut at 7, never cutting what he added himself.
  const keep = new Set([...list.filter((c) => mine.has(c)), ...list.filter((c) => !mine.has(c)).slice(0, Math.max(0, SUMMARY_MAX - mine.size))]);
  list = list.filter((c) => keep.has(c));
  if (list.length < SUMMARY_MIN) return out;
  // "Your CV does not show X": a strong strength from the questionnaire or his stories with no CV line.
  // Only while CV lines are there, so a missing (or cleared) CV never reads as a weak one. The ones his
  // Claude named in "CV misses" come first; then the summary's order.
  const misses = (sum && sum.misses) || {};
  const cvGaps = cvCodes.size
    ? list.filter((c) => !cvCodes.has(c) && (top.includes(c) || tagged.has(c) || readInStory.has(c)))
      .sort((a, b) => (misses[b] ? 1 : 0) - (misses[a] ? 1 : 0))
      .slice(0, 3).map((c) => ({ code: c, name: NAMES[c], detail: misses[c] || '' }))
    : [];
  // A summary made before this round of the questionnaire was finished no longer matches it: its words
  // are not shown until his Claude makes it again (the names and the evidence still are).
  const stale = summaryStale(d);
  const made = !!(sum && sum.at) && !stale;
  const about = (made && sum.about) || {};
  return {
    ...out,
    ready: true,
    made,
    stale,
    list: list.map((c) => ({ code: c, name: NAMES[c], sources: sourcesOf(c), about: about[c] || null })),
    cvGaps,
    // Hard skills only for strengths in the summary.
    hard: made ? arr(sum.hard).filter((h) => h && h.skill && NAMES[h.code] && list.includes(h.code)).map((h) => ({ ...h, name: NAMES[h.code] })) : [],
    paragraph: (made && sum.paragraph) || '',
    personality: (made && sum.personality) || '',
  };
}

// The results of circle 1 (his review of v2.9, Dec 8), in three parts:
// 1. His top strengths from the questionnaire (its core list, A to Z, never a rank), each with what it
//    means and, once his Claude wrote it, how it shows in his life.
// 2. His CV and his strengths: what it shows (with the CV line), what it does not (and why that matters),
//    and the hard and soft skills, each tied to a strength. Only while CV lines are there.
// 3. More: what his Claude sees in him, where each strength shows up, and his own picks.
// "LinkedIn:", "LinkedIn -", "(LinkedIn)", "From LinkedIn:", "LinkedIn profile:" at the start of a line.
const LINKEDIN_MARK = /^\s*(?:[([]\s*(?:from\s+)?linkedin(?:\s+profile)?\s*[)\]]\s*[:,-]?|(?:from\s+(?:my\s+|your\s+|the\s+)?)?linkedin(?:\s+profile)?\s*[:,-])\s*/i;
const fromLinkedIn = (item) => LINKEDIN_MARK.test(String((item && item.why) || ''));
export function strengthResults(direction, config = CONFIG) {
  const d = direction || {};
  const see = strengthsISee(d, config);
  const s = strengthSummary(d, config);
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  const arr = (x) => (Array.isArray(x) ? x : []);
  const byName = byPlace(see.result);
  const out = {
    ready: s.ready, made: s.made, stale: s.stale, at: s.at, notice: s.notice, paragraph: s.paragraph, personality: s.personality,
    top: [], ranked: [], cv: { read: false, old: false, shows: [], missing: [], says: [], linkedin: [], fields: [], hard: [], soft: [] },
    asked: [], answered: [], storySays: [], evidence: [], addable: [], lessUsed: see.lessUsed,
  };
  if (!s.ready) return out;
  const { top } = see.result;
  const about = (s.made && sum.about) || {};
  const st = see.result.strengths;
  out.top = top.map((c) => ({ code: c, name: NAMES[c], meaning: MEANINGS[c] || '', about: about[c] || null, place: st[c].place, score: st[c].score }));
  out.ranked = see.result.ranked;
  // The CV lines (from the last summary that read a CV, or the v2.7 CV step). Cleared lines mean no CV.
  const cvItems = arr(d.cv && d.cv.items).filter((i) => i && i.side === 'strength' && NAMES[i.code]);
  if (cvItems.length) {
    // A line his AI marked "LinkedIn:" is not in the CV: a top strength only LinkedIn shows is still missing from the CV.
    const cvCodes = new Set(cvItems.filter((i) => !fromLinkedIn(i)).map((i) => i.code));
    const linkedLine = (c) => { const i = cvItems.find((x) => x.code === c && fromLinkedIn(x)); return i ? String(i.why || '').replace(LINKEDIN_MARK, '') : ''; };
    const facts = sum && sum.cvAt ? sum : null;
    const misses = (facts && facts.misses) || {};
    const skills = (list) => arr(list).filter((h) => h && h.skill && NAMES[h.code]).map((h) => ({ skill: h.skill, code: h.code, name: NAMES[h.code], line: h.line || '' }));
    const placeOf = (c) => st[c].place || null;
    out.cv = {
      read: true,
      // Lines from the v2.7 CV step only: his Claude never checked the CV against his strengths.
      old: !facts,
      shows: cvItems.map((i) => ({ code: i.code, name: NAMES[i.code], line: i.why || '', core: top.includes(i.code), place: placeOf(i.code) }))
        .sort((a, b) => (b.core ? 1 : 0) - (a.core ? 1 : 0) || byName(a, b)),
      // v2.11: "In you, not in your CV". Once his AI checked the CV against his top strengths (`facts`),
      // a top strength with no CV line is not shown by the CV, said or not in "CV misses"; the why comes
      // from his AI. Lines from the v2.7 step alone never say what is missing.
      missing: (facts ? [...new Set([...top.filter((c) => !cvCodes.has(c)), ...Object.keys(misses).filter((c) => NAMES[c] && !cvCodes.has(c))])] : [])
        .sort(byName).map((c) => ({ code: c, name: NAMES[c], why: misses[c] || (linkedLine(c) ? `Only your LinkedIn shows it: ${linkedLine(c)}` : ''), place: placeOf(c) })),
      // "What your CV says about you that you do not say": strengths the CV shows that are not in his top.
      says: facts ? cvItems.filter((i) => !top.includes(i.code) && !fromLinkedIn(i)).sort(byName).map((i) => ({ code: i.code, name: NAMES[i.code], line: i.why || '', place: placeOf(i.code) })) : [],
      // v2.11: "Your LinkedIn shows this, and your CV does not": lines his AI marked "LinkedIn:".
      linkedin: facts ? cvItems.filter((i) => !top.includes(i.code) && fromLinkedIn(i)).sort(byName).map((i) => ({ code: i.code, name: NAMES[i.code], line: String(i.why || '').replace(LINKEDIN_MARK, ''), place: placeOf(i.code) })) : [],
      // "Where your work and your strengths may pull apart": what the field usually rewards (his AI's
      // assumption) against his own ranking. fits: how many of those are in his top.
      fields: (facts && Array.isArray(facts.fields) ? facts.fields : []).filter((f) => f && f.text && Array.isArray(f.rewards)).map((f) => {
        const rewards = f.rewards.filter((c) => NAMES[c]).map((c) => ({ code: c, name: NAMES[c], place: placeOf(c), top: top.includes(c) }));
        const fits = rewards.filter((x) => x.top).length;
        // "Where you want to go: Product management": the field he wants to move to, not the one he is in.
        const goal = String(f.text).match(/^\s*where (?:you|i) want to go\s*[:,-]\s*(.+)$/i);
        // His AI's read (fit: yes, partly or no). It pulls apart when his AI says no, or when none of what
        // the field rewards is in his top and his AI did not say yes; "partly" with some in it is partly.
        const fit = ['yes', 'partly', 'no'].includes(f.fit) ? f.fit : null;
        return { text: goal ? goal[1].trim() : f.text, target: !!goal, assumption: f.assumption || '', rewards, fits, fit, apart: fit === 'no' || (fit !== 'yes' && rewards.length > 0 && fits === 0) };
      }),
      hard: skills(facts && facts.hard),
      soft: skills(facts && facts.soft),
    };
  }
  // The questions his AI asked before answering, and what he said.
  out.asked = s.made ? arr(sum.asked).filter((x) => x && x.q).map((x) => ({ q: x.q, a: x.a || '' })) : [];
  out.answered = s.made ? arr(sum.answered).filter((x) => x && x.q && x.a).map((x) => ({ q: x.q, a: x.a })) : [];
  // v2.11: "Your stories show this, and you did not put it on top": strengths his AI found in his stories
  // (the quote checked against the story) that are not in his top. One per strength, highest place first.
  if (s.made) {
    const seen = new Set();
    arr(sum.storyStrengths).forEach((x) => {
      if (!x || !NAMES[x.code] || top.includes(x.code) || seen.has(x.code)) return;
      const story = latestStory(d.stories, x.kind);
      if (!story || !verifyQuote(story.text, x.quote)) return;
      seen.add(x.code);
      out.storySays.push({ code: x.code, name: NAMES[x.code], place: st[x.code].place, quote: x.quote, kind: x.kind });
    });
    out.storySays.sort(byName);
  }
  // "Less used for now" leaves out what his CV or his stories show.
  const shown = new Set([...cvItems.map((i) => i.code), ...out.storySays.map((x) => x.code)]);
  out.lessUsed = see.lessUsed.filter((n) => !shown.has(Object.keys(NAMES).find((c) => NAMES[c] === n)));
  // "Where each one shows up": the core list and every strength the other sources agree on or he added.
  const mine = new Set(arr(d.mine).filter((m) => m && !m.gone && m.side === 'strength' && NAMES[m.code]).map((m) => m.code));
  out.evidence = [...new Set([...top, ...s.list.map((x) => x.code), ...mine])].sort(byName);
  // A list to pick from, so A to Z.
  out.addable = Object.keys(NAMES).filter((c) => !out.evidence.includes(c)).sort((a, b) => NAMES[a].localeCompare(NAMES[b]));
  return out;
}

// v2.11: the short review at the top of "Your CV and you", made by plain rules from strengthResults
// (no AI), so the same data always reads the same: how he sees himself, what his CV leaves out, what
// his CV says that he does not, and where his field and his strengths may pull apart (an assumption).
const andWords = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
// Plain names for the review's own sentences ("Fairness", not "Equity / Fairness").
export const SHORT_NAMES = {
  APP: 'Appreciation of beauty', EQU: 'Fairness', INT: 'Honesty', LOV: 'Love', ORI: 'Creativity', PEV: 'Perseverance',
  REG: 'Self-control', SPI: 'Spirituality', TEA: 'Teamwork', VAL: 'Bravery', ZES: 'Zest',
};
const shortName = (x) => SHORT_NAMES[x && x.code] || (x && x.name) || '';
// Up to 4 names; past that, 3 names and how many more (the full list is right under the review).
const someNames = (xs, and = 'and') => {
  const names = xs.length <= 4 ? xs.map((x) => x.name) : [...xs.slice(0, 3).map((x) => x.name), `${xs.length - 3} more`];
  return names.length < 2 ? names.join('') : `${names.slice(0, -1).join(', ')} ${and} ${names[names.length - 1]}`;
};
export function cvReview(results) {
  const r = results || {};
  const cv = r.cv || {};
  const out = [];
  const top = (Array.isArray(r.top) ? r.top : []).map((x) => ({ ...x, name: shortName(x) }));
  const storySays = (Array.isArray(r.storySays) ? r.storySays : []).map((x) => ({ ...x, name: shortName(x) }));
  const storyLine = storySays.length ? `Your stories show ${andWords(storySays.slice(0, 3).map((x) => x.name))}, and you did not put ${storySays.length === 1 ? 'it' : 'them'} on top.` : '';
  // The first three places, and everyone tied with the third: never cut by the alphabet.
  const third = top.length >= 3 ? top[2].place : null;
  const first = third ? top.filter((x) => !x.place || x.place <= third) : top.slice(0, 3);
  // Many ties (6 or more) would make "first" a long list: then the number 1 group is named, and the rest counted.
  const lead = first.length > 5 && first[0].place ? first.filter((x) => x.place === first[0].place) : first;
  const behind = first.filter((x) => !lead.includes(x));
  const behindAt = behind.length && behind.every((x) => x.place === behind[0].place) ? `tied at number ${behind[0].place}` : 'close behind';
  const seeLine = behind.length === 0 && lead.length > 5 ? `You see yourself first as ${lead.length} strengths tied at number ${lead[0].place}`
    : `You see yourself first as ${andWords(lead.map((x) => x.name))}${behind.length ? `, with ${behind.length} more ${behindAt}` : ''}`;
  if (!cv.read || cv.old) return [first.length ? `${seeLine}.` : '', storyLine].filter(Boolean);
  const missing = (Array.isArray(cv.missing) ? cv.missing : []).map((x) => ({ ...x, name: shortName(x) }));
  const says = (Array.isArray(cv.says) ? cv.says : []).map((x) => ({ ...x, name: shortName(x) }));
  const gone = new Set(missing.map((x) => x.code));
  const firstGone = first.filter((x) => gone.has(x.code));
  const rest = missing.filter((x) => !first.some((f) => f.code === x.code));
  if (first.length && firstGone.length === first.length) {
    out.push(`${seeLine}, and your CV shows ${first.length === 1 ? 'it' : 'none of them'}.`.replace('shows it.', 'does not show it.'));
    if (rest.length) out.push(`It does not show ${someNames(rest)} either.`);
  } else {
    if (first.length) out.push(`${seeLine}.`);
    // What the CV shows of his top comes first, then what it leaves out.
    const shownTop = top.filter((x) => !gone.has(x.code));
    if (missing.length && shownTop.length) out.push(`Your CV shows ${someNames(shownTop)}, but not ${someNames(missing, 'or')}.`);
    else if (missing.length) out.push(`Your CV does not show ${someNames(missing)}.`);
    else if (top.length) out.push('Your CV shows your top strengths.');
  }
  if (says.length) out.push(`Your CV says ${andWords(says.slice(0, 3).map((x) => x.name))} about you, and you did not put ${says.length === 1 ? 'it' : 'them'} on top.`);
  const linked = (Array.isArray(cv.linkedin) ? cv.linkedin : []).map((x) => ({ ...x, name: shortName(x) }));
  if (linked.length) out.push(`Your LinkedIn shows ${andWords(linked.slice(0, 3).map((x) => x.name))}, and your CV does not.`);
  // The stories line names only what the CV or LinkedIn line did not already name.
  const saidByCv = new Set([...says, ...linked].map((x) => x.code));
  const storyOnly = storySays.filter((x) => !saidByCv.has(x.code));
  if (storyOnly.length) out.push(`Your stories show ${andWords(storyOnly.slice(0, 3).map((x) => x.name))}, and you did not put ${storyOnly.length === 1 ? 'it' : 'them'} on top.`);
  const fields = (Array.isArray(cv.fields) ? cv.fields : []).map((f) => ({ ...f, rewards: (f.rewards || []).map((x) => ({ ...x, name: shortName(x) })) }));
  const rewards = (f) => andWords(f.rewards.map((x) => x.name));
  const apart = fields.find((f) => f.apart && !f.target);
  const partly = fields.find((f) => f.fit === 'partly' && !f.apart && !f.target);
  const inTopNames = (f) => andWords(f.rewards.filter((x) => x.top).map((x) => x.name));
  if (apart && apart.fits) out.push(`${apart.text} usually rewards ${rewards(apart)}. ${inTopNames(apart)} ${apart.fits === 1 ? 'is' : 'are'} in your top ${TOP_PLACES}, yet your AI sees a gap with how you see yourself. That is an assumption to check.`);
  else if (apart) out.push(`${apart.text} usually rewards ${rewards(apart)}, which may pull against how you see yourself. That is an assumption to check.`);
  else if (partly) out.push(`${partly.text} usually rewards ${rewards(partly)}, which fits you only in part. That is an assumption to check.`);
  else {
    // The work he is in fits how he sees himself: said too, so a CV that fits does not read only as gaps.
    const fits = fields.find((f) => !f.apart && !f.target && f.fits > 0 && f.fit !== 'partly');
    if (fits) out.push(`${fits.text} usually rewards ${rewards(fits)}, which fits how you see yourself. That is an assumption to check.`);
  }
  const goal = fields.find((f) => f.target && f.rewards.length);
  if (goal) out.push(`Where you want to go, ${goal.text} usually rewards ${rewards(goal)}, and ${goal.fits ? `${goal.fits} of ${goal.rewards.length === 1 ? 'it is' : 'them'} ${goal.fits === 1 ? 'is' : 'are'}` : 'none is'} in your top ${TOP_PLACES}. Also an assumption.`);
  return out.map((t) => cleanText(t));
}

// v2.11: circle 2's answer is out of date when a story about the future, or "Where I am now", changed
// after it. A date that cannot be read never counts.
export function directionStale(direction) {
  const d = direction || {};
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : null;
  const made = Date.parse((a && a.at) || '');
  if (!Number.isFinite(made)) return false;
  const times = FUTURE_KINDS.map((k) => latestStory(d.stories, k.kind)).filter(Boolean).map(stampOf);
  if (d.now && d.now.upd) times.push(d.now.upd);
  return times.some((t) => { const x = Date.parse(t); return Number.isFinite(x) && x > made; });
}

// True when the summary was made before the questionnaire was last finished ("Take it again"),
// so it no longer matches his answers. A date that cannot be read never counts as stale.
export function summaryStale(direction) {
  const d = direction || {};
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  if (!sum || !sum.at || !d.doneAt) return false;
  const made = Date.parse(sum.at);
  const done = Date.parse(d.doneAt);
  return Number.isFinite(made) && Number.isFinite(done) && made < done;
}

// "Where this comes from", for one strength of the summary: the questionnaire's level word (only for
// its core list), the stories that show it (his tags, or a quote his Claude found that is still in the
// story), the CV line, and his own reason. Never a score.
export function summaryEvidence(direction, code) {
  const d = direction || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const r = strengthResult(d);
  const top = d.doneAt ? r.top : [];
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  const stories = [];
  STRENGTH_STORY_KINDS.forEach((k) => {
    const s = latestStory(d.stories, k);
    if (!s || !s.text.trim()) return;
    const found = arr(sum && sum.storyStrengths).find((x) => x && x.code === code && x.kind === k && verifyQuote(s.text, x.quote));
    if (found) stories.push({ kind: k, quote: found.quote, tagged: arr(s.tags).includes(code) });
    else if (arr(s.tags).includes(code)) stories.push({ kind: k, quote: '', tagged: true });
  });
  const cv = arr(d.cv && d.cv.items).find((i) => i && i.side === 'strength' && i.code === code);
  const mine = arr(d.mine).filter((m) => m && !m.gone && m.side === 'strength').slice(0, MINE_MAX).find((m) => m.code === code);
  return {
    code,
    name: NAMES[code] || '',
    level: top.includes(code) && r.strengths[code] ? STRENGTH_LEVEL_WORDS[r.strengths[code].level] || '' : '',
    stories,
    cv: cv ? cv.why || '' : null,
    mine: mine ? mine.why || '' : null,
    mineId: mine ? mine.id : null,
  };
}

const namesAZ = (codes) => codes.map((c) => NAMES[c]).sort((a, b) => a.localeCompare(b));
const noEmDash = (s) => String(s).replace(/\s*[\u2014\u2015]\s*/g, ', ');

// v2.11: the text of a CV or LinkedIn file, read on his device (js/docs.js). Kept only there.
export const DOC_MAX = 15000;
const ENTITIES = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const decodeEntities = (s) => s.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
  if (e[0] === '#') { const n = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10); return Number.isFinite(n) && n > 0 && n < 0x110000 ? String.fromCodePoint(n) : ''; }
  return ENTITIES[e.toLowerCase()] ?? m;
});
// word/document.xml of a .docx to plain text: the runs' text in order, a tab where Word has one,
// a new line at each line break and paragraph end. Tab stops (with attributes) are not tabs.
export function docxXmlText(xml) {
  let out = '';
  // Word keeps a text box twice (mc:Choice and mc:Fallback): the fallback copy is left out.
  String(xml || '').replace(/<mc:Fallback\b[\s\S]*?<\/mc:Fallback>/g, '').replace(/<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>|<\/w:p>/g, (m, t) => {
    if (t !== undefined) out += decodeEntities(t);
    else if (m === '<w:tab/>') out += '\t';
    else out += '\n';
    return m;
  });
  return out;
}
// Spaces tidied, at most one empty line in a row, no control characters, at most `max` characters
// (cut at a line end), and no em dash.
export function cleanDocText(text, max = DOC_MAX) {
  let t = String(text || '').replace(/\r\n?/g, '\n').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, '')
    .split('\n').map((l) => l.replace(/[\t ]+/g, ' ').trim()).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  t = noEmDash(t);
  if (t.length <= max) return { text: t, cut: false };
  const part = t.slice(0, max);
  const end = part.lastIndexOf('\n');
  return { text: (end > max * 0.8 ? part.slice(0, end) : part).trim(), cut: true };
}

// Prompt 1, "Make my summary" (v2.11, his brief of Dec 10): how he sees himself (the questionnaire's
// ranking, highest first), his three strength stories with his tags, the strengths he added himself,
// and his CV and LinkedIn: read from the files he chose (`files`, kept on this device only) or pasted
// under the prompt. The AI thinks as long as it needs, asks up to 3 questions when something does not add
// up, and answers short. What a field usually rewards is said as an assumption. Nothing about the future.
export function summaryPrompt(direction, files = {}) {
  const d = direction || {};
  const r = strengthResult(d);
  const done = d.doneAt && r.top.length;
  const placed = (codes) => codes.map((c) => `${r.strengths[c].place}. ${NAMES[c]}`).join(', ');
  const stories = STORY_KINDS.map((k) => {
    const st = latestStory(d.stories, k.kind);
    const text = (st ? st.text : '').trim();
    const tags = (st && Array.isArray(st.tags) ? st.tags : []).filter((c) => NAMES[c]);
    if (!text) return `Story ${k.kind} (${k.title}): not told yet.`;
    return `Story ${k.kind} (${k.title}):\n${noEmDash(text)}${tags.length ? `\nI tagged it with: ${namesAZ(tags).join(', ')}` : ''}`;
  }).join('\n\n');
  const mine = (Array.isArray(d.mine) ? d.mine : []).filter((m) => m && !m.gone && m.side === 'strength' && NAMES[m.code]).slice(0, MINE_MAX)
    .map((m) => `- ${NAMES[m.code]}: ${noEmDash(m.why || '')}`);
  const doc = (f) => (f && typeof f.text === 'string' && f.text.trim() ? noEmDash(f.text.trim()) : '');
  const cv = doc(files.cv);
  const li = doc(files.linkedin);
  const papers = [cv && 'my CV', li && 'my LinkedIn profile'].filter(Boolean).join(' and ');
  const tail = cv || li
    ? `${cv ? `My CV (read from my file${files.cv.name ? ` ${noEmDash(files.cv.name)}` : ''}):\n${cv}\n` : ''}${li ? `\nMy LinkedIn profile:\n${li}\n` : ''}`
    : 'My CV (I paste it or attach it here; if nothing is here, there is no CV):\n';
  return `Help me see my strengths, and how my CV shows them or not. ${papers ? `${papers[0].toUpperCase()}${papers.slice(1)} ${cv && li ? 'are' : 'is'} at the end.` : 'My CV is at the end, if I added it.'}

How to work:
- Think as long as you need. Then write short: every message to me 100 words at most, each line of the block 25 words at most. The exceptions: the block itself is one message, its Paragraph is 80 to 120 words, and an About line has about 12 words in each part.
- First, compare how I see myself with what my CV shows. If something does not add up (for example, kindness on top but years in a cutthroat field, or a CV that is all operations while I am curious), ask me up to 3 short questions about it, one at a time, and wait for each answer. Ask why I chose that path, or what you are missing. If everything adds up, ask only what I want next.
- Then answer with the block below.

Rules:
- Use only what is written here, my CV${li ? ', my LinkedIn' : ''} and my answers to your questions. Do not guess. If something is missing, leave it out.${li ? `
- My CV and my LinkedIn count together as "my CV". When a line comes only from my LinkedIn, start its text with "LinkedIn:". If they tell different stories about me, say so in the Paragraph.` : ''}
- A strength is shown when my CV names a duty or a result that clearly needs it (leading 9 teachers shows leadership, a design award shows appreciation of beauty). It is not shown when my CV only names it as a word or a skill in a list; then say in CV misses what the CV hides.
- If I have not said what I want next, ask it. If I have, ask your own question about one thing I said. Ask what would feel safe only if I named money or risk. If I ask you something, answer it briefly before you go on.
- If a strength I rank low is one the work I want usually needs, say so in one Paragraph sentence, as an assumption to plan for, never as a weakness.
- Every About line names something specific from my stories, my CV or my answers, never a general phrase like "people trust you".
- When you use what is generally known about a field (what it usually rewards, what it is like), say it as an assumption ("usually", "I assume"), never as a fact about me. This holds in the Paragraph too.
- Name strengths only with these 24 names, written exactly like this:
${namesAZ(Object.keys(NAMES)).join('\n')}
- Copy every quote from my stories word for word.
- Do not just agree with the questionnaire. Look at what I actually did.
- No scores, no list of weaknesses. Plain, warm words. No em dashes.

How I see myself (my own answers to a questionnaire; the same number means a tie):
Top: ${done ? placed(r.top) : '(not done yet)'}
All 24, from most to least like me: ${done ? placed(r.ranked.map((x) => x.code)) : '(not done yet)'}

My stories:

${stories}

Strengths I added myself, with my reason:
${mine.length ? mine.join('\n') : '(none)'}

Answer with only this block, nothing before or after it. Keep the words before each colon in English, exactly as written here, even if you write the rest in another language.

=== PERSONAL IO START: SUMMARY ===
CV: read
Strength: <name> | <one short line from my CV that shows it>
Story strength: <name> | from: story:<best, flow or help> | quote: "<a few words copied from that story>"
Hard skill: <a hard skill from my CV> | strength: <name> | <how the skill and the strength connect, one line>
Soft skill: <a soft skill my CV shows> | strength: <name> | <where my CV shows it, one line>
CV misses: <name> | <why it matters: what my stories or my answers show that my CV does not say>
Field: <the field or role most of my CV is in> | rewards: <up to 3 of the 24 names that field usually rewards> | fit: <yes, partly or no: does it fit how I see myself> | assumption: <what is generally known about that field, one line>
Asked: <a question you asked me> | answer: <my answer, in a few words>
Answered: <a question I asked you> | answer: <your answer, in a few words>
Lives in: <only if my CV says it>
Does now: <only if my CV says it>
Did before: <my earlier experience, only from my CV, one line>
Paragraph: <80 to 120 words, speaking to me: how I see myself (my top strengths), what my CV does not show, what my CV says about me that I do not say, and where my work and my strengths pull apart, if they do>
About: <name> | life: <one sentence: how it shows in my life> | good: <one sentence: why it helps me> | watch: <one sentence: when it can play against me, as information to decide better> | from: <one or more of: quiz, story:best, story:flow, story:help, cv, mine>
Personality: <one line, like "You have these characteristics, and you work very well in ...">
=== PERSONAL IO END ===

How many lines:
- Strength: one for each of my top strengths my CV shows, plus up to 3 more my CV shows clearly. Story strength: 1 or 2 per story. Hard skill: 2 to 5. Soft skill: 2 to 5. CV misses: one for each of my top strengths my CV does not show.
- Field: 1 for the field most of my CV is in. If I tell you where I want to go, you must add 1 more Field line for it, its text starting with "Where you want to go:".${li ? `
- If my LinkedIn shows a strength my CV does not, you must write it as a Strength line starting with "LinkedIn:".` : ''}
- Asked: one for each question you asked me (0 to 3). Answered: one for each question I asked you (0 to 2).
- About: one for each of my top strengths (the first 7 at most) and each strength I added.
- If there is no CV, write "CV: none" and leave out the Strength, Hard skill, Soft skill, CV misses, Field, Lives in, Does now and Did before lines.

${tail}`;
}

// Prompt 2, "Find my direction": where he is now, his extra notes, and the three stories about the
// future. No strengths and no CV lines. His Claude interviews him (5 rounds at most) in its own chat.
export function directionPrompt(direction) {
  const d = direction || {};
  const now = nowView(d).map((f) => `- ${f.label}: ${f.text ? `${noEmDash(f.text)}${f.from === 'cv' ? ' (from my CV)' : ''}` : '(not told yet)'}`).join('\n');
  const extra = nowExtra(d).map((x) => `- ${noEmDash(x.text.trim())}`);
  const stories = storyTexts(d);
  const future = FUTURE_KINDS.map((k) => `${k.when} (${k.kind}):\n${(stories[k.kind] || '').trim() ? noEmDash(stories[k.kind].trim()) : '(not told yet)'}`).join('\n\n');
  return `Help me find where I am going. Interview me first, then give me one block.

Where I am now:
${now}

More about me:
${extra.length ? extra.join('\n') : '(nothing yet)'}

How I would like to see myself:

${future}

How to work:
1. Look for where my present and the three horizons connect, and where they do not make sense together. For example, if I want to work in technology in 5 to 10 years but nothing in the next 3 to 6 months or 2 to 3 years takes me there, say it.
2. When you show what does not match, say: "These are the points where what you say doesn't match what you want. Is there something you are not saying?"
3. Ask me at most 3 questions at a time, for at most 5 rounds. Wait for my answers.
4. If something is "(not told yet)", ask me about it. Never fill it in yourself.
5. Use only what I wrote here and what I answer in this chat. Do not guess. Plain, warm words. No em dashes.
6. Think as long as you need, then write short: every message to me 150 words at most (the final block is the only exception).
7. Before the block, tell me in one line the ultimate goal you see, and ask if it is right. Change it if I say so.
8. When I say "done", or after round 5, answer with only this block, nothing before or after it. Keep the words before each colon in English, exactly as written here, even if you write the rest in another language.

=== PERSONAL IO START: DIRECTION ===
Connection: <where two parts fit together> | from: <now, cv, extra, y10, y3, m6, chat>
Open: <a mismatch that is still open, as a question to me> | from: <now, cv, extra, y10, y3, m6, chat>
Resolved: <a mismatch we resolved, and how> | from: <now, cv, extra, y10, y3, m6, chat>
In 5 to 10 years: <the final version, in my words, 1 to 3 sentences>
In 2 to 3 years: <the final version, 1 to 3 sentences>
In 3 to 6 months: <the final version, 1 to 3 sentences>
Ultimate goal: <one line> | from: <now, cv, extra, y10, y3, m6, chat>
=== PERSONAL IO END ===

Every Connection, Open, Resolved and Ultimate goal line needs "from:" with the parts it comes from: now (where I am now), cv (what says "from my CV"), extra (more about me), y10, y3, m6 (the three stories), chat (my answers to you). Write 2 to 6 Connection lines and every Open and Resolved line there is.`;
}

// Prompt 3, "Quick look at my sector" (his decision, Dec 9: a quick assessment from his AI's own
// knowledge of the situation now and the short-term focus, then the final assessment). It carries the
// strengths summary (names, hard and soft skills, what his CV does not show yet; no stories, no CV
// lines), where he is now, the three horizons and the ultimate goal as his AI closed them, what is still
// open from the interview, and the titles of his goals. His CV may go under it, in his AI only.
export function worldPrompt(direction, goals = []) {
  const d = direction || {};
  const s = strengthSummary(d);
  const res = strengthResults(d);
  const now = nowView(d);
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : {};
  const h = a.horizons || {};
  const hz = (k) => (h[k] && h[k].text ? noEmDash(h[k].text) : '(not set yet)');
  const mine = (goals || []).filter((g) => g && g.id !== 'life' && g.title).map((g) => `  - ${noEmDash(g.title)}`);
  const open = (Array.isArray(a.open) ? a.open : []).filter((o) => o && o.text).map((o) => `  - ${noEmDash(o.text)}`);
  const skills = (list) => (list.length ? list.map((x) => noEmDash(x.skill)).join(', ') : '(none yet)');
  return `Give me a quick, honest assessment of where I am going. Use what you already know about the job market; no long research is needed. You can find my CV at the end, under "My CV", if I added it.

About me:
- Strengths (my own view, an estimate): ${s.list.length ? s.list.map((x) => x.name).join(', ') : '(not ready yet)'}
- Hard skills: ${skills(s.hard)}
- Soft skills: ${skills(res.cv.soft)}
- What my CV does not show yet: ${res.cv.missing.length ? res.cv.missing.map((x) => x.name).join(', ') : '(nothing found)'}
${now.map((f) => `- ${f.label}: ${f.text ? noEmDash(f.text) : '(not told yet)'}`).join('\n')}

Where I want to go:
- Ultimate goal: ${a.ultimate && a.ultimate.text ? noEmDash(a.ultimate.text) : '(not set yet)'}
- In 5 to 10 years: ${hz('y10')}
- In 2 to 3 years: ${hz('y3')}
- In 3 to 6 months: ${hz('m6')}
- Still open from my interview:
${open.length ? open.join('\n') : '  (nothing)'}
- My goals now:
${mine.length ? mine.join('\n') : '  (none yet)'}

What to do:
0. If something above says "(not told yet)" or "(not set yet)", ask me about it first and wait for my answer. Never fill it in yourself.
1. Name the sector that fits my ultimate goal and my strengths, and the place to look at (where I live, unless my goals point somewhere else).
2. Say briefly how that sector is doing now in that place, and what it is focused on in the next 6 to 12 months.
3. Say if each of my three horizons makes sense with the market as it is now: yes, partly or not yet, and why in one line. Then say in 2 or 3 sentences if they make sense together.
4. The best idea for me: 3 to 5 places to apply (kinds of organizations, or real ones only if you are sure they exist), and 3 to 5 changes to make in my CV for those places. Without my CV, base the changes on what my CV does not show yet and on my skills.
5. One to three actions for this week, each split into steps of 15 minutes or less, with the minutes.

Rules: be honest and kind. If you are not sure of a fact, leave it out; never invent a number or a source. Plain words. No em dashes.

Answer with only this block, nothing before or after it. Keep the words before each colon in English, exactly as written here, even if you write the rest in another language.

=== PERSONAL IO START: WORLD ===
Sector: <the sector> | place: <the place>
Now: <how the sector is doing now in that place, one line>
Focus: <what the sector is focused on in the next 6 to 12 months, one line>
Easy: <a reason it is easier to get in now>
Hard: <a reason it is harder to get in now>
Fits: 5 to 10 years | <yes, partly or not yet> | <why, one line>
Fits: 2 to 3 years | <yes, partly or not yet> | <why, one line>
Fits: 3 to 6 months | <yes, partly or not yet> | <why, one line>
Verdict: <2 or 3 sentences: do my goals make sense together, with the market as it is now?>
Apply: <a place to apply> | why: <why it fits my strengths and my goal>
CV change: <one change to make in my CV> | why: <why it helps for these places>
Week: <one action for this week> | steps: <a step> (10 min); <a step> (5 min)
As of: <the month and year your knowledge of the market reaches>
=== PERSONAL IO END ===

How many lines: Now 1 to 3, Focus 1 or 2, Easy 1 or 2, Hard 1 or 2, Apply 3 to 5, CV change 3 to 5, Week 1 to 3. Keep each line under 40 words.

My CV (optional, for sharper CV advice):
`;
}

// ---------- v2.10: the whole path, the quick look and the final assessment ----------

// Circle 2: a story about the future is saved only between 150 and 1000 words (his decision, Dec 8).
export function wordCount(text) {
  const t = String(text || '').trim();
  return t ? t.split(/\s+/).length : 0;
}
export function futureWords(text) {
  const n = wordCount(text);
  return { n, ok: n >= FUTURE_WORDS.min && n <= FUTURE_WORDS.max, short: n < FUTURE_WORDS.min, long: n > FUTURE_WORDS.max };
}

export const MARKET_NOTICE = "The market part comes from your AI's general knowledge, not a fresh search. It can be out of date, so check it before you act.";

// The final assessment (his words, Dec 9): what you do well and what you want, whether your three
// horizons make sense, the market now, and the best idea for you (where to apply, what to change in
// your CV, this week). Everything here came from his answers or from his AI; nothing is filled in.
export function assessment(direction) {
  const d = direction || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const r = strengthResults(d);
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : null;
  const w = d.world && typeof d.world === 'object' ? d.world : null;
  const hz = (a && a.horizons) || {};
  const fits = (w && w.fits) || {};
  const time = (x) => { const t = Date.parse(x || ''); return Number.isFinite(t) ? t : null; };
  const wAt = time(w && w.at);
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  // Made before a circle changed (the questionnaire finished, a new summary, a new direction): do it again.
  const later = [time(a && a.at), time(sum && sum.at), time(d.doneAt)].filter((t) => t !== null);
  return {
    ready: !!(w && w.verdict && a && a.ultimate && r.ready),
    stale: wAt !== null && later.some((t) => wAt < t),
    strengths: r.top.map((x) => x.name),
    personality: r.made && !r.stale ? r.personality || '' : '',
    hardSkills: r.cv.hard.map((x) => x.skill).slice(0, 5),
    ultimate: a && a.ultimate ? a.ultimate.text || '' : '',
    horizons: FUTURE_KINDS.map((k) => {
      const f = fits[k.kind];
      return { kind: k.kind, when: k.when, text: (hz[k.kind] && hz[k.kind].text) || '',
        fit: f ? { word: f.word || null, label: FIT_WORDS[f.word] || '', why: f.why || '' } : null };
    }),
    open: arr(a && a.open).map((o) => o && o.text).filter(Boolean),
    verdict: (w && w.verdict) || '',
    sector: (w && w.sector) || '',
    place: (w && w.place) || '',
    now: arr(w && w.facts).map((x) => x.text).filter(Boolean),
    focus: arr(w && w.focus).filter(Boolean),
    easy: arr(w && w.easy).map((x) => x.text).filter(Boolean),
    hard: arr(w && w.hard).map((x) => x.text).filter(Boolean),
    apply: arr(w && w.apply),
    cvChanges: arr(w && w.cvChanges),
    cvMissing: r.cv.missing.map((x) => x.name),
    week: arr(w && w.week),
    asOf: (w && w.asOf) || '',
    at: (w && w.at) || null,
    notice: ESTIMATE_NOTICE,
    market: MARKET_NOTICE,
  };
}

// The assessment as plain text, to send to someone (a message or an email). His choice to share it.
export function shareText(view, dateText = '') {
  const v = view || {};
  const out = [`My Personal IO assessment${dateText ? ` (${dateText})` : ''}`, ''];
  const andJoin = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
  if (v.strengths && v.strengths.length) out.push(`What I do well: ${andJoin(v.strengths)}.`);
  if (v.ultimate) out.push(`My ultimate goal: ${v.ultimate}`);
  (v.horizons || []).filter((h) => h.text).forEach((h) => {
    out.push(`- ${h.when}: ${h.text}${h.fit && (h.fit.label || h.fit.why) ? ` (${[h.fit.label, h.fit.why].filter(Boolean).join(': ')})` : ''}`);
  });
  if (v.verdict) out.push('', `Do my goals make sense? ${v.verdict}`);
  if (v.sector) {
    out.push('', `The market now (${[v.sector, v.place].filter(Boolean).join(', ')}):`);
    (v.now || []).forEach((x) => out.push(`- ${x}`));
    (v.focus || []).forEach((x) => out.push(`- Next 6 to 12 months: ${x}`));
    (v.easy || []).forEach((x) => out.push(`- Easier: ${x}`));
    (v.hard || []).forEach((x) => out.push(`- Harder: ${x}`));
  }
  const list = (title, xs) => {
    if (!xs || !xs.length) return;
    out.push('', title);
    xs.forEach((x) => out.push(`- ${x.text}${x.why ? `: ${x.why}` : ''}`));
  };
  list('Where to apply:', v.apply);
  list('What to change in my CV:', v.cvChanges);
  if (v.week && v.week.length) {
    out.push('', 'This week:');
    v.week.forEach((x) => out.push(`- ${x.text}${x.steps && x.steps.length ? `: ${x.steps.map((st) => `${st.text} (${st.min} min)`).join(', ')}` : ''}`));
  }
  out.push('', 'An estimate from an AI, not a verdict.');
  return noEmDash(out.join('\n')).replace(/\n{3,}/g, '\n\n');
}

// ---------- v2.12: the plan for what to do next ----------

// How old a market read is, and whether it is time to look again (his decision, Dec 13: after 30 days).
export function marketAge(at, now = new Date().toISOString()) {
  const a = Date.parse(at || '');
  const n = Date.parse(now);
  if (!Number.isFinite(a) || !Number.isFinite(n)) return null;
  const days = Math.max(0, Math.floor((n - a) / 86400000));
  const weeks = Math.floor(days / 7);
  const label = days < 1 ? 'today' : days === 1 ? 'yesterday' : days < 14 ? `${days} days ago` : weeks < 9 ? `${weeks} weeks ago` : `${Math.round(days / 30)} months ago`;
  return { days, weeks, label, old: days >= MARKET_OLD_DAYS };
}

const isoDay = (at) => String(at || '').slice(0, 10);

// Prompt 4, "Make my plan". It carries what the first three steps found (strengths, skills, what the CV
// does not show, where he is now, the goals, what is still open, the market read) and, only in his AI,
// his CV and LinkedIn text. The AI asks about anything "(not told yet)", thinks as long as it needs, and
// answers short. With no goal yet the paths are things to explore. A person to reach needs a real shared
// ground, because people answer when they have a reason; with none, there is no message to write yet.
export function planPrompt(direction, goals = [], files = {}) {
  const d = direction || {};
  const s = strengthSummary(d);
  const res = strengthResults(d);
  const now = nowView(d);
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : {};
  const w = d.world && typeof d.world === 'object' && d.world.verdict ? d.world : null;
  const h = a.horizons || {};
  const hz = (k) => (h[k] && h[k].text ? noEmDash(h[k].text) : '(not set yet)');
  const mine = (goals || []).filter((g) => g && g.id !== 'life' && g.title).map((g) => `  - ${noEmDash(g.title)}`);
  const open = (Array.isArray(a.open) ? a.open : []).filter((o) => o && o.text).map((o) => `  - ${noEmDash(o.text)}`);
  const extra = nowExtra(d).map((x) => `  - ${noEmDash(x.text)}`);
  const skills = (list) => (list.length ? list.map((x) => noEmDash(x.skill)).join(', ') : '(none yet)');
  const doc = (f) => (f && typeof f.text === 'string' && f.text.trim() ? noEmDash(f.text.trim()) : '');
  const cv = doc(files.cv);
  const li = doc(files.linkedin);
  const market = w
    ? [`- Sector: ${noEmDash(w.sector || '(not said)')}${w.place ? `, in ${noEmDash(w.place)}` : ''}`,
      ...(Array.isArray(w.facts) ? w.facts.slice(0, 3) : []).map((x) => `- Now: ${noEmDash(x.text)}`),
      ...(Array.isArray(w.easy) ? w.easy.slice(0, 2) : []).map((x) => `- Easier now: ${noEmDash(x.text)}`),
      ...(Array.isArray(w.hard) ? w.hard.slice(0, 2) : []).map((x) => `- Harder now: ${noEmDash(x.text)}`),
      `- Verdict on my goals: ${noEmDash(w.verdict)}`,
      `- Made on ${isoDay(w.at) || 'an unknown day'}, from an AI's general knowledge, so it can be out of date.`].join('\n')
    : '  (I have not done a quick look at the market yet. Use what you know, and say it is general.)';
  const tail = cv || li
    ? `${cv ? `My CV (read from my file${files.cv.name ? ` ${noEmDash(files.cv.name)}` : ''}):\n${cv}\n` : ''}${li ? `\nMy LinkedIn profile:\n${li}\n` : ''}`
    : 'My CV (I paste it or attach it here; if nothing is here, there is no CV):\n';
  return `Make me a plan for what to do next in my work and my search: where to aim, what to change in my CV, who to reach out to, and what to do this week. ${cv || li ? 'My CV and LinkedIn are' : 'My CV is'} at the end, if I added ${cv || li ? 'them' : 'it'}.

About me:
- Strengths (my own view, an estimate): ${s.list.length ? s.list.map((x) => x.name).join(', ') : '(not ready yet)'}
- Hard skills: ${skills(s.hard)}
- Soft skills: ${skills(res.cv.soft)}
- What my CV does not show yet: ${res.cv.missing.length ? res.cv.missing.map((x) => x.name).join(', ') : '(nothing found)'}
${now.map((f) => `- ${f.label}: ${f.text ? noEmDash(f.text) : '(not told yet)'}`).join('\n')}
- More about me:
${extra.length ? extra.join('\n') : '  (nothing)'}

Where I want to go:
- Ultimate goal: ${a.ultimate && a.ultimate.text ? noEmDash(a.ultimate.text) : '(not set yet)'}
- In 5 to 10 years: ${hz('y10')}
- In 2 to 3 years: ${hz('y3')}
- In 3 to 6 months: ${hz('m6')}
- Still open from my interview:
${open.length ? open.join('\n') : '  (nothing)'}
- My goals now:
${mine.length ? mine.join('\n') : '  (none yet)'}

The market, from my quick look:
${market}

How to work:
- Think as long as you need. Then write short: every message to me 100 words at most, each line of the block 40 words at most (a Reach line is 40 words plus its message of 60 words at most; for "ground: none" write no "from:" and no message).
- Before you answer, ask me up to 3 short questions, one at a time, waiting for each answer. First anything above that says "(not told yet)" or "(not set yet)". Then what I really share with the people I might reach out to (a school, an employer, a club, an event, someone we both know), and anything I will not give up or cannot do (money, family, place, time). Skip a question if the answer is already above. Never fill anything in yourself. If my ultimate goal is not set, my paths are things to explore, and "Do now" is about finding out what I want.
- Use only what is written here, in my CV and in my answers. Never invent a number, a company, a person, a job title or a source. If you are not sure a company is real, name the kind of place instead. If you want to use something I did that is not written anywhere, ask me first.
- Be honest about reality, and kind. If a path is hard to get into, or something I want does not fit the market now, say it in one line.
- Paths: 2 or 3 different ways to move toward my goal (a role, a sector or a place). For each one: how well it fits my strengths (strong, medium or weak), what it pays compared with my other paths (low, medium or high, no numbers), how open the door is now (open, hard or closed; if there is no market read above, say "open" only when my CV already shows what the path asks), and what it costs me (what I would give up). Then one Gap line for each path: what it asks for, what I already have (from my CV or my answers), what is missing, and one way to close it.
- Sort what I could do into three piles: Do now (matters in the next 4 weeks), Can wait (matters, but not yet), Drop (something I do now, or would drift into, that takes my time and does not serve my goals: never a Do now turned around, and never something I cannot do anyway). At most 3 in each pile. Tie each one to one of my goals (5 to 10 years, 2 to 3 years or 3 to 6 months; if that goal is not set yet, write "not set yet") and say why.
- Who to reach: up to 3 kinds of people (not names, unless I gave you a name). People answer when they have a reason, so each one needs a real shared ground that my CV or my answers show (the same school, an employer, a club, an event, something I wrote, or a person we both know). The same city or the same field alone is not a ground. If I have nothing real in common with that kind of person, write "ground: none" and no message. Never invent a connection. The message is in my voice, plain, with one small ask (one, not two), 60 words at most, and without the | sign.
- CV lines: 3 to 5 lines of my CV to add or rewrite for those paths. Use only facts I gave you. Put the new line itself in "new". A line must differ from what my CV says now; if you only want to move something up, say that in "why".
- This week: 1 to 3 actions, each in steps of 15 minutes or less, with the minutes.
- Write to me as "you", not "I". The Reach messages and the CV lines are the exceptions: they are in my own voice, ready for me to use.
- Plain words. No em dashes.

Answer with only this block, nothing before or after it. Keep the words before each colon in English, exactly as written here, even if you write the rest in another language.

=== PERSONAL IO START: PLAN ===
Bottom line: <2 or 3 sentences: what I should do next, and why>
Reality: <one hard truth about the market, for me>
Path: <a path> | fit: <strong, medium or weak> | pay: <low, medium or high> | door: <open, hard or closed> | cost: <what I would give up> | why: <why it fits me>
Gap: <the same path> | requires: <what it asks for> | have: <what I have> | missing: <what is missing> | close: <one way to close it>
Do now: <an action> | goal: <5 to 10 years, 2 to 3 years or 3 to 6 months> | why: <why now>
Can wait: <an action> | goal: <5 to 10 years, 2 to 3 years or 3 to 6 months> | why: <why it can wait>
Drop: <an action or habit> | goal: <5 to 10 years, 2 to 3 years or 3 to 6 months> | why: <why to drop it>
Reach: <a kind of person> | ground: <what we really share, or none> | from: <cv, now, extra or chat> | ask: <one small ask> | message: <60 words at most>
CV line: <where in my CV> | new: <the line to write> | why: <why it helps>
Week: <an action for this week> | goal: <5 to 10 years, 2 to 3 years or 3 to 6 months> | steps: <a step> (10 min); <a step> (5 min)
As of: <the month and year your knowledge of the market reaches>
=== PERSONAL IO END ===

How many lines: Reality 1 to 3, Path 2 or 3 (with a Gap line for each), Do now 1 to 3, Can wait 0 to 3, Drop 0 to 3, Reach 1 to 3, CV line 3 to 5, Week 1 to 3. Every Reach line with a ground needs "from:" with where the ground comes from: cv (my CV), now (where I am now), extra (more about me) or chat (my answers to you).

${tail}`;
}

export const PLAN_LEVELS = {
  fit: { strong: 'Strong fit', medium: 'Medium fit', weak: 'Weak fit' },
  pay: { high: 'Pays well', medium: 'Pays fairly', low: 'Pays less' },
  door: { open: 'Door open', hard: 'Hard to get in', closed: 'Door closed now' },
};
const GOAL_WORDS = { y10: 'In 5 to 10 years', y3: 'In 2 to 3 years', m6: 'In 3 to 6 months', ultimate: 'My ultimate goal' };
export const TRIAGE = [
  { key: 'doNow', id: 'now', title: 'Do now', hint: 'Matters in the next 4 weeks.' },
  { key: 'canWait', id: 'wait', title: 'Can wait', hint: 'Matters, but not yet.' },
  { key: 'drop', id: 'drop', title: 'Drop', hint: 'Takes your time and does not serve your goals.' },
];

// The plan the way the page shows it. Everything came from his answers or from his AI (an estimate);
// nothing is filled in. `stale`: a circle changed after the plan was made, so it asks for a new one.
// A reach line with no shared ground has no message, only a line on how to find one.
export function planView(direction, now = new Date().toISOString()) {
  const d = direction || {};
  const arr = (x) => (Array.isArray(x) ? x : []);
  const p = d.plan && typeof d.plan === 'object' ? d.plan : null;
  const r = strengthResults(d);
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : null;
  const w = d.world && typeof d.world === 'object' ? d.world : null;
  const sum = d.summary && typeof d.summary === 'object' ? d.summary : null;
  const time = (x) => { const t = Date.parse(x || ''); return Number.isFinite(t) ? t : null; };
  const pAt = time(p && p.at);
  const later = [time(a && a.at), time(sum && sum.at), time(d.doneAt), time(w && w.at)].filter((t) => t !== null);
  const made = !!(p && p.bottom && arr(p.paths).length && arr(p.doNow).length);
  const same = (x, y) => { const [m, n] = [normWords(x), normWords(y)]; return !!m && !!n && (m === n || (m.length >= 4 && n.length >= 4 && (m.includes(n) || n.includes(m)))); };
  const gaps = arr(p && p.gaps);
  const used = new Set();
  const paths = arr(p && p.paths).map((x) => {
    const mine = gaps.filter((g, i) => { if (same(g.path, x.name)) { used.add(i); return true; } return false; });
    return { ...x, fitLabel: PLAN_LEVELS.fit[x.fit] || '', payLabel: PLAN_LEVELS.pay[x.pay] || '', doorLabel: PLAN_LEVELS.door[x.door] || '', gaps: mine };
  });
  const label = (x) => ({ ...x, goalLabel: GOAL_WORDS[x.goal] || x.goalText || '' });
  return {
    canMake: !!r.ready,
    made,
    stale: made && pAt !== null && later.some((t) => pAt < t),
    noGoal: made ? !!p.noGoal : !(a && a.ultimate && a.ultimate.text),
    hasMarket: !!(w && w.verdict),
    market: w && w.verdict ? marketAge(w.at, now) : null,
    at: (p && p.at) || null,
    bottom: made ? p.bottom : '',
    reality: arr(p && p.reality),
    paths,
    looseGaps: gaps.filter((g, i) => !used.has(i)),
    triage: TRIAGE.map((t) => ({ id: t.id, title: t.title, hint: t.hint, items: arr(p && p[t.key]).map(label) })),
    reach: arr(p && p.reach),
    cvLines: arr(p && p.cvLines),
    numbersChecked: !p || p.numbersChecked !== false,
    marketCheck: arr(p && p.marketCheck),
    week: arr(p && p.week).map(label),
    asOf: (p && p.asOf) || '',
    notice: ESTIMATE_NOTICE,
    check: 'Check every name and number before you use it.',
  };
}

const shortTitle = (text, n) => {
  const first = String(text || '').split(/(?<!\b(?:Dr|Mr|Mrs|Ms|Prof|St|Sr|Sra|Ing|vs|etc)\.)(?<=[.!?])\s/)[0].trim().replace(/[.!?]+$/, '');
  const words = first.split(/\s+/).filter(Boolean);
  return cleanText(words.length > n ? words.slice(0, n).join(' ') : first, 100);
};

// The goal the plan's tasks go under: his 3 to 6 month horizon, with the ultimate goal as its why.
// An open goal of his with the same name is reused.
export function planGoal(direction, goals = []) {
  const d = direction || {};
  const a = d.analysis && typeof d.analysis === 'object' ? d.analysis : {};
  const m6 = a.horizons && a.horizons.m6 && a.horizons.m6.text ? a.horizons.m6.text : '';
  const ult = a.ultimate && a.ultimate.text ? a.ultimate.text : '';
  const title = shortTitle(m6 || ult, 10) || 'My next step';
  const hit = (goals || []).find((g) => g && g.id !== 'life' && normWords(g.title) === normWords(title));
  return { title, why: cleanText(ult || m6 || '', 240), existingId: hit ? hit.id : null };
}

// Tasks from "Do now" and "This week": a title, its minutes (the steps added up, 15 when there are none)
// and the small steps. At most 6, no two alike. A plan that says nothing to do yields nothing.
export function planTasks(view) {
  const v = view || {};
  const out = [];
  const seen = new Set();
  // The same task worded twice ("Send the three messages" and "Send the three messages below") is added once.
  const content = (k) => new Set(k.split(' ').filter((w) => w.length > 3));
  const alike = (a, b) => {
    const x = content(a); const y = content(b);
    const small = Math.min(x.size, y.size);
    return small >= 3 && [...x].filter((w) => y.has(w)).length / small >= 0.6;
  };
  const add = (t) => {
    const k = normWords(t.title);
    if (!k || out.length >= 6 || [...seen].some((o) => o === k || (k.length >= 12 && o.length >= 12 && (k.includes(o) || o.includes(k))) || alike(k, o))) return;
    seen.add(k);
    out.push(t);
  };
  (v.week || []).forEach((x) => {
    const steps = (x.steps || []).filter((st) => st && st.text);
    const sum = steps.reduce((n, st) => n + (st.min || 0), 0);
    add({ title: cleanText(x.text, 100), minutes: steps.length ? Math.min(120, Math.max(5, sum)) : 15, firstSteps: steps.map((st) => `${st.text} (${st.min} min)`), why: 'This week', source: 'plan-week' });
  });
  const now = ((v.triage || []).find((t) => t.id === 'now') || {}).items || [];
  now.forEach((x) => add({ title: cleanText(x.text, 100), minutes: 15, firstSteps: [], why: x.why || '', source: 'plan-now' }));
  return out;
}

// The plan as plain text, to send to someone who helps him (a mentor, a friend). The messages to people
// are left out: they are for him to check and send himself.
export function planShareText(view, dateText = '') {
  const v = view || {};
  const out = [`My Personal IO plan${dateText ? ` (${dateText})` : ''}`, ''];
  if (v.bottom) out.push(v.bottom);
  (v.reality || []).forEach((x) => out.push(`- Reality: ${x}`));
  if ((v.paths || []).length) {
    out.push('', 'Paths:');
    v.paths.forEach((x) => {
      const bits = [x.fitLabel, x.payLabel, x.doorLabel].filter(Boolean).join(', ');
      out.push(`- ${x.name}${bits ? ` (${bits})` : ''}${x.cost ? `. Costs: ${x.cost}` : ''}`);
      (x.gaps || []).forEach((g) => out.push(`  Missing: ${g.missing || g.requires}${g.close ? `. To close it: ${g.close}` : ''}`));
    });
  }
  (v.triage || []).forEach((t) => {
    if (!t.items.length) return;
    out.push('', `${t.title}:`);
    t.items.forEach((x) => out.push(`- ${x.text}${x.why ? `: ${x.why}` : ''}`));
  });
  if ((v.cvLines || []).length) { out.push('', 'CV lines to change:'); v.cvLines.forEach((x) => out.push(`- ${x.where ? `${x.where}: ` : ''}${x.line}`)); }
  if ((v.week || []).length) {
    out.push('', 'This week:');
    v.week.forEach((x) => out.push(`- ${x.text}${x.steps && x.steps.length ? `: ${x.steps.map((st) => `${st.text} (${st.min} min)`).join(', ')}` : ''}`));
  }
  out.push('', 'An estimate from an AI, not a verdict.');
  return noEmDash(out.join('\n')).replace(/\n{3,}/g, '\n\n');
}

// "Go deeper with my AI" on a story (Luiza's point, Dec 10: voice and a question like "why did you feel
// that?" go deeper than typing). The AI asks one short question at a time, 5 at most, then writes the
// story back in his words with nothing added; he pastes that into the story box. No new reader.
export function storyProbePrompt(kind, draft = '') {
  const past = STORY_KINDS.find((k) => k.kind === kind);
  const future = FUTURE_KINDS.find((k) => k.kind === kind);
  if (!past && !future) return '';
  const title = past ? past.title : future.title;
  const text = noEmDash(String(draft || '').trim());
  const ask = future
    ? 'what a normal day looks like then, who is around me, what I do with my hands, what I say no to, how I feel at the end of the day, and why that matters to me'
    : 'why I felt what I felt, what exactly I did, what I cared about, who was there and what they said or did, and what I would not trade away';
  return `Help me tell a story with more depth. The story: "${noEmDash(title)}"

${text ? `What I have so far, in my words:\n${text}\n` : 'I have not written anything yet. Start by asking me to tell it in a few sentences.\n'}
How to work:
- Ask me one short question at a time, and wait for my answer. At most 5 questions in all. Each message from you is 40 words at most.
- Go deeper, not wider. Ask about ${ask}.
- Never tell me what I felt or what to say. If I answer in a word or two, ask for the moment: "What happened right then?"
- After my last answer (or when I say "done"), write the story again in the first person, in my words and my voice, using only what I told you here. Add nothing. Plain words. No em dashes. ${future ? '200 to 600 words' : '150 to 400 words'}.
- At that point, answer with only the story, nothing before or after it. I will paste it into Personal IO.`;
}
