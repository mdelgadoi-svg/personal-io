// Personal IO planning rules.
// Everything here is plain logic with no screens and no storage,
// so it can be tested on its own (see tests/rules.test.js).

import { ITEMS, NAMES, CONFIG } from './strengths-data.js';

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

export { ITEMS as STRENGTH_ITEMS, NAMES as STRENGTH_NAMES, CONFIG as STRENGTH_CONFIG };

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
export function strengthResult(direction, config = CONFIG) {
  const d = direction || {};
  const secs = d.pageSecs || {};
  const pageSecs = config.items_per_page.map((_, i) => (typeof secs[i] === 'number' && secs[i] > 0 ? secs[i] : null));
  // Too fast is only judged on pages he spent time on.
  const itemSeconds = d.doneAt ? itemSecondsFromPages(pageSecs, config.items_per_page) : null;
  return scoreStrengths(cleanStrengthAnswers(d.answers), { itemSeconds, config });
}

export const STORY_KINDS = [
  { kind: 'best', title: 'A time I was at my best' },
  { kind: 'flow', title: 'A time I lost track of time doing something' },
  { kind: 'help', title: 'A time people came to me for help' },
];

export const MINE_MAX = 2;

// "The strengths I see" and "the weaknesses I see": the questionnaire's tiers, what his own Claude
// found in his CV, and at most 2 of his own on each side, each with its reason. A to Z, never a rank.
export function strengthsISee(direction, config = CONFIG) {
  const d = direction || {};
  const result = strengthResult(d, config);
  const done = !!d.doneAt;
  const top = done ? result.top : [];
  const bottom = done ? result.bottom : [];
  const arr = (x) => (Array.isArray(x) ? x : []);
  const cvItems = arr(d.cv && d.cv.items).filter((i) => i && NAMES[i.code]);
  const mine = arr(d.mine).filter((m) => m && !m.gone && NAMES[m.code] && (m.side === 'strength' || m.side === 'weakness'));
  const stories = arr(d.stories).filter((s) => s && typeof s.text === 'string' && s.text.trim()).map((s) => ({ ...s, tags: arr(s.tags) }));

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
    })).sort((a, b) => a.name.localeCompare(b.name));
  };
  const strengths = build('strength', top, bottom);
  const weaknesses = build('weakness', bottom, top);
  const shown = new Set([...strengths, ...weaknesses].map((x) => x.code));
  return {
    result, done, strengths, weaknesses,
    // Done, but too few answers to say anything yet (fewer than 3 for every strength).
    tooFew: done && !result.top.length,
    // The lower scores, named once and quietly: not weaknesses, something to keep in mind (his words, Dec 5).
    lessUsed: done && result.top.length ? [...bottom].map((c) => NAMES[c]).sort((a, b) => a.localeCompare(b)) : [],
    mineLeft: {
      strength: Math.max(0, MINE_MAX - mine.filter((m) => m.side === 'strength').length),
      weakness: Math.max(0, MINE_MAX - mine.filter((m) => m.side === 'weakness').length),
    },
    // What he can still add: any strength not already on either list.
    addable: Object.keys(NAMES).filter((c) => !shown.has(c)).sort((a, b) => NAMES[a].localeCompare(NAMES[b])),
  };
}

// The prompt for his own Claude, pasted together with his CV. Only short lines come back.
export function cvPrompt(direction) {
  const r = strengthResult(direction);
  const done = !!(direction && direction.doneAt);
  const names = Object.keys(NAMES).map((c) => NAMES[c]).sort((a, b) => a.localeCompare(b));
  const list = (codes) => codes.map((c) => NAMES[c]).sort((a, b) => a.localeCompare(b)).join(', ');
  return `I am pasting my CV below. Please read it and tell me which strengths it shows.

Use only these 24 strength names, written exactly like this:
${names.join('\n')}
${done ? `
A questionnaire says my core strengths are: ${list(r.top)}.
Do not just agree with it. Look at what I actually did.
` : ''}
Answer with nothing else than these lines:
Strength: <name> | <one short line from my CV that shows it>

Give 3 to 6 Strength lines. Keep each line under 20 words. No headings, no other text.

My CV:
`;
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

// Reads the lines his Claude sends back. Plain rules: "Strength: <name> | <why>", bullets and case ignored.
export function parseCvStrengths(text) {
  const items = [];
  const skipped = [];
  String(text || '').split(/\r?\n/).forEach((line) => {
    const clean = line.replace(/[*_`]+/g, '').replace(/^\s*(?:[-•>]|\d+[.)])\s*/, '').trim();
    if (!clean) return;
    const m = clean.match(/^(strength|strengths|weakness|weaknesses|fortaleza|debilidad)\s*[:.-]\s*(.+)$/i);
    if (!m) return;
    const side = /^(strength|fortaleza)/i.test(m[1]) ? 'strength' : 'weakness';
    // "<name> | <why>", or "<name>: <why>" or "<name> - <why>" when there is no bar.
    let namePart; let rest;
    if (m[2].includes('|')) [namePart, ...rest] = m[2].split('|');
    else { const cut = m[2].match(/^(.+?)(?:\s+[-\u2013]\s+|:\s*)(.*)$/); [namePart, rest] = cut ? [cut[1], [cut[2]]] : [m[2], []]; }
    const code = strengthCode(namePart.trim());
    if (!code) { skipped.push(namePart.trim()); return; }
    if (items.some((i) => i.code === code && i.side === side)) return;
    items.push({ code, side, why: rest.join('|').trim().slice(0, 200) });
  });
  return { items: items.slice(0, 12), skipped };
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
  const byId = (l, r) => {
    const map = new Map();
    [...(l || []), ...(r || [])].forEach((v) => {
      if (!v || !v.id) return;
      const had = map.get(v.id);
      if (!had || (v.upd || v.at || '') > (had.upd || had.at || '')) map.set(v.id, v);
    });
    return [...map.values()].sort((a, z) => (a.at || '').localeCompare(z.at || ''));
  };
  const newer = localNewer ? local : remote;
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
  const cv = (cvOf(local) && cvOf(remote)) ? ((cvOf(local).at || '') >= (cvOf(remote).at || '') ? cvOf(local) : cvOf(remote)) : cvOf(local) || cvOf(remote);
  const earlier = [];
  const seen = new Set();
  [...(local.earlier || []), ...(remote.earlier || [])].forEach((e) => {
    const k = `${e && e.round}|${e && e.doneAt}`;
    if (e && !seen.has(k)) { seen.add(k); earlier.push(e); }
  });
  return {
    ...round,
    stories: byId(local.stories, remote.stories),
    mine: byId(local.mine, remote.mine),
    cv,
    earlier,
  };
}
