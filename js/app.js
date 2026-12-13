// Personal IO: screens and interactions.
// The rules live in rules.js, saving in store.js, Claude in ai.js, Google in google.js.

import * as R from './rules.js';
import { load, save, newId, exportBackup, readBackup, normalize, onSave, getSync, setSync, keepOtherCopy, getBaseCopy, setBaseCopy, loadFailed } from './store.js';
import * as AI from './ai.js';
import * as G from './google.js';
import * as Play from './play.js';
import * as Docs from './docs.js';

let state = load();
const ui = { planDay: null, goalFilter: null, showDone: false, open: { both: true, urgent: true, important: false, nice: false } };
let afterRender = [];

const view = document.getElementById('view');
const modal = document.getElementById('modal');
const toasts = document.getElementById('toasts');

// ---------- small helpers ----------

const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const todayKey = () => R.toDateKey(new Date());
const tomorrowKey = () => R.addDays(todayKey(), 1);
const nowMinutes = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };
const fmtDay = (key, opts = { weekday: 'short', month: 'short', day: 'numeric' }) =>
  new Intl.DateTimeFormat('en-US', opts).format(R.parseDateKey(key));
const longDay = (key) => fmtDay(key, { weekday: 'long', month: 'long', day: 'numeric' });
const S = () => state.settings;

// The level (★!, ★, !, later) comes from "important" plus the deadline, never from a pick.
function relevel() {
  const k = todayKey();
  state.tasks.forEach((t) => Object.assign(t, R.levelFields(t, k, S())));
}

function persist(messages = []) {
  relevel();
  if (!save(state)) toast('Could not save on this device. Download a backup from Settings.');
  render();
  messages.forEach(toast);
}

// button: { label, data } for one action on the message. ms: how long it stays.
// (Callers also pass it to forEach, which adds an index and the list: those are ignored.)
function toast(text, button = null, ms = null) {
  if (!button || typeof button !== 'object' || Array.isArray(button)) button = null;
  if (typeof ms !== 'number') ms = null;
  const el = document.createElement('div');
  el.className = 'toast';
  el.textContent = text;
  if (button) {
    const b = document.createElement('button');
    b.type = 'button';
    b.className = 'toast-btn';
    b.textContent = button.label;
    Object.entries(button.data || {}).forEach(([k, v]) => { b.dataset[k] = v; });
    b.addEventListener('click', () => el.remove());
    el.appendChild(b);
  }
  toasts.appendChild(el);
  while (toasts.children.length > 2) toasts.firstElementChild.remove();
  setTimeout(() => el.remove(), ms || (button ? 8000 : 4000));
}

function goal(id) { return state.goals.find((g) => g.id === id); }
function task(id) { return state.tasks.find((t) => t.id === id); }
function stepsOf(t) { return t.firstSteps && t.firstSteps.length ? t.firstSteps : (t.firstStep ? [t.firstStep] : []); }

function getDay(key) {
  const blank = { intention: '', taskIds: [], times: {}, slots: S().daySlots, plan: null, planStale: false, set: false, reviewed: {}, googleIds: [] };
  if (!state.days[key]) state.days[key] = blank;
  else if (state.days[key].slots === undefined) state.days[key] = { ...blank, ...state.days[key] }; // a day joined from two devices
  return state.days[key];
}

function markHTML(priority) {
  switch (priority) {
    case 'both': return '<span class="mark" aria-label="Important and urgent"><span class="s">★</span><span class="b">!</span></span>';
    case 'important': return '<span class="mark" aria-label="Important"><span class="s">★</span></span>';
    case 'urgent': return '<span class="mark" aria-label="Urgent"><span class="b">!</span></span>';
    default: return '<span class="mark" aria-label="Tasks for later">🤔</span>';
  }
}

// Where it happens, in plain words (no label for "everywhere").
function placeChip(t) {
  if (t.place === 'commute') return `<span class="tag-plain">Commute +${S().commuteMinutes} min</span>`;
  if (t.place === 'silent') return '<span class="tag-plain">Silent space</span>';
  return '';
}

function goalLabel(t) {
  const g = goal(t.goalId);
  return g ? `<span class="goal-label">Goal: ${esc(g.title)}</span>` : '';
}

const t12 = (hhmm) => R.to12h(hhmm);
const t12m = (minutes) => R.to12h(R.toHHMM(minutes));
const hourLabel = (h) => `${h % 12 === 0 ? 12 : h % 12} ${h < 12 || h === 24 ? 'AM' : 'PM'}`;

// Hour, minute and AM/PM pickers. Stored as 24-hour 'HH:MM' behind the scenes.
function timePickerHTML(name, value, { id = name, optional = false, change = '', dataId = '' } = {}) {
  let h12 = '';
  let min = '00';
  let ap = 'AM';
  if (value) {
    const [h, m] = value.split(':').map(Number);
    ap = h >= 12 ? 'PM' : 'AM';
    h12 = String(h % 12 === 0 ? 12 : h % 12);
    min = String(m).padStart(2, '0');
  }
  const extra = change ? `data-change="${change}" data-id="${esc(dataId)}"` : '';
  const hours = Array.from({ length: 12 }, (_, i) => String(i + 1));
  const mins = Array.from({ length: 12 }, (_, i) => String(i * 5).padStart(2, '0'));
  if (!mins.includes(min)) mins.push(min);
  return `<div class="time-pick">
    <label class="visually-hidden" for="${id}">Hour</label>
    <select class="input" id="${id}" name="${name}_h" ${extra}>${optional ? '<option value="">--</option>' : ''}${hours.map((h) => `<option ${h === h12 ? 'selected' : ''}>${h}</option>`).join('')}</select>
    <span aria-hidden="true">:</span>
    <label class="visually-hidden" for="${id}-m">Minutes</label>
    <select class="input" id="${id}-m" name="${name}_m" ${extra}>${mins.map((m) => `<option ${m === min ? 'selected' : ''}>${m}</option>`).join('')}</select>
    <label class="visually-hidden" for="${id}-ap">AM or PM</label>
    <select class="input" id="${id}-ap" name="${name}_ap" ${extra}><option ${ap === 'AM' ? 'selected' : ''}>AM</option><option ${ap === 'PM' ? 'selected' : ''}>PM</option></select>
  </div>`;
}

function readTime(root, name) {
  const h = root.querySelector(`[name="${name}_h"]`)?.value;
  if (!h) return null;
  return R.from12h(h, root.querySelector(`[name="${name}_m"]`).value, root.querySelector(`[name="${name}_ap"]`).value);
}

// ---------- calendar items: your own events plus Google ----------

function linkedTask(src, id, date) {
  return state.tasks.find((t) => t.status !== 'trashed' && t.eventRef && t.eventRef.src === src && t.eventRef.id === id && t.eventRef.date === date) || null;
}

function calendarItems(key) {
  const own = R.eventsOn(state.events, key).map((e) => ({ src: 'own', id: e.id, date: key, title: e.title, start: e.start, minutes: e.minutes, commute: !!e.commute }));
  const google = ((G.isConfigured() && G.cachedDay(key)) || []).filter((e) => !e.allDay && !e.fromApp)
    .map((e) => ({ src: 'google', id: e.id, date: key, title: e.title, start: e.start, minutes: e.minutes, commute: false, color: e.color }));
  return [...own, ...google].map((c) => {
    const t = linkedTask(c.src, c.id, c.date);
    return { ...c, task: t, commute: c.commute || !!(t && t.place === 'commute') };
  }).sort((a, b) => a.start.localeCompare(b.start));
}

// Keeps the next week of Google events ready for the backlog and the plan.
function loadGoogleAhead(force = false) {
  if (!G.isConnected() || ui.gLoading) return;
  if (!force && ui.gAhead && Date.now() - ui.gAhead.at < 5 * 60000) return;
  ui.gLoading = true;
  G.eventsAhead(todayKey(), 8)
    .then(() => { ui.gAhead = { at: Date.now() }; })
    .catch(() => {})
    .finally(() => {
      ui.gLoading = false;
      const typing = !!recognizer || capBusy() || /INPUT|TEXTAREA|SELECT/.test(document.activeElement?.tagName || '');
      if (ui.gAhead && !modal.open && !typing) render();
    });
}

function deadlineHTML(t) {
  if (!t.deadline) return '';
  const soon = R.isUrgentByDate(t, todayKey(), S());
  return `<span class="${soon ? 'due-soon' : ''}">due ${esc(fmtDay(t.deadline))}</span>`;
}

function openCount(goalId) {
  return state.tasks.filter((t) => t.goalId === goalId && t.status === 'open').length;
}

function stepsHTML(steps, cls = 'steps') {
  if (!steps.length) return '';
  return `<ol class="${cls}">${steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
}

// ---------- daily housekeeping ----------

function dailyCheck() {
  const key = todayKey();
  if (state.lastDailyCheck === key) return [];
  relevel();
  const messages = [];
  const cutoff = Date.now() - 30 * 86400000;
  state.tasks = state.tasks.filter((t) => t.status !== 'trashed' || !t.trashedAt || Date.parse(t.trashedAt) > cutoff);
  state.lastDailyCheck = key;
  save(state, { quiet: true });
  return messages;
}

// ---------- what is happening now ----------

function dayItems(key) {
  const day = state.days[key];
  if (!day || !day.plan) return [];
  const items = [];
  day.plan.blocks.forEach((b, i) => items.push({ type: 'block', index: i, start: R.toMinutes(b.start), minutes: b.minutes, block: b }));
  day.plan.events.forEach((e) => items.push({ type: e.kind, start: R.toMinutes(e.start), minutes: e.minutes, event: e }));
  return items.sort((a, b) => a.start - b.start);
}

function currentAndNext() {
  const now = nowMinutes();
  const items = dayItems(todayKey());
  const current = items.find((i) => now >= i.start && now < i.start + i.minutes) || null;
  const next = items.find((i) => i.start > now) || null;
  return { current, next };
}

function blockGoalNames(block) {
  const names = [...new Set(block.taskIds.map(task).filter(Boolean).map((t) => goal(t.goalId)?.title).filter(Boolean))];
  return names.join(', ');
}

function itemTitle(item) {
  if (item.type === 'block') {
    if (item.block.taskIds.length === 1 && task(item.block.taskIds[0])) return task(item.block.taskIds[0]).title;
    const names = blockGoalNames(item.block);
    return `Deep work${names ? ' · ' + names : ''}`;
  }
  return item.event.title;
}

// ---------- rendering ----------

function sectionOf(tab) {
  if (tab === 'play') return 'play';
  if (tab === 'goals' || DIRECTION_TABS.includes(tab)) return 'life';
  if (tab === 'calendar') return 'calendar';
  return 'today';
}

// The two screens of Today's Planning, as a small quiet switch on top of both.
function planNavHTML(here) {
  const link = (hash, word) => `<a href="#${hash}"${here === hash ? ' aria-current="page"' : ''}>${word}</a>`;
  return `<nav class="subnav" aria-label="Today's Planning">${link('today', 'Today')}${link('plan', 'Plan my day')}</nav>`;
}

function currentTab() {
  const hash = location.hash.slice(1);
  if (hash) return hash;
  return 'goals'; // v2.6: Life Planning comes first; the day follows from its goals
}

function render() {
  relevel();
  flushStrengthTimer();
  if (state.days[todayKey()]) ensureTimes(todayKey());
  const tab = currentTab();
  if (tab !== 'stories') ui.storyIdx = null; // "Continue" opens the first story not told yet
  if (tab !== 'future') ui.futureIdx = null;
  // Three sections and the calendar. Today's Planning holds Today, What matters, and what sits behind it.
  const shown = sectionOf(tab);
  document.querySelectorAll('[data-tab]').forEach((a) => {
    if (a.dataset.tab === shown) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
  });
  document.body.dataset.tab = tab;
  followTick(shown);
  renderNowPill();
  renderSyncPill();
  if (sectionOf(tab) !== 'life') loadGoogleAhead();
  afterRender = [];
  const cap = document.getElementById('cap-text');
  const typed = cap ? cap.value : '';
  const capFocus = !!cap && document.activeElement === cap;
  afterRender.push(() => {
    const box = document.getElementById('cap-text');
    if (!box || !typed) return;
    box.value = typed;
    if (capFocus) box.focus();
  });
  if (tab === 'today') view.innerHTML = renderToday();
  else if (tab === 'calendar') view.innerHTML = renderCalendar();
  else if (tab === 'goals') view.innerHTML = renderGoals();
  else if (tab === 'direction') view.innerHTML = renderDirection();
  else if (tab === 'strengths') view.innerHTML = renderStrengths();
  else if (tab === 'stories') view.innerHTML = renderStories();
  else if (tab === 'results') view.innerHTML = renderResults();
  else if (tab === 'future') view.innerHTML = renderStories();
  else if (tab === 'going') view.innerHTML = renderGoing();
  else if (tab === 'world') view.innerHTML = renderWorld();
  else if (tab === 'assessment') view.innerHTML = renderAssessment();
  else if (tab === 'myplan') view.innerHTML = renderMyPlan();
  else if (tab === 'backlog') view.innerHTML = renderBacklog();
  else if (tab === 'plan') view.innerHTML = renderPlan();
  else if (tab === 'play') view.innerHTML = Play.render();
  else view.innerHTML = renderStart();
  afterRender.forEach((fn) => fn());
  fillGoals();
}

function renderNowPill() {
  const pill = document.getElementById('now-pill');
  const b = R.activeBreak(state.moments);
  if (b) {
    const left = Math.ceil((Date.parse(b.endAt) - Date.now()) / 60000);
    pill.innerHTML = `<button type="button" class="now-pill break-pill" data-action="break-back" aria-label="Break. I'm back"><span class="dot"></span><span><strong>Break</strong>${left > 0 ? ` · ${left} min` : ' · over'}<span class="long"> · I'm back</span></span></button>`;
    return;
  }
  const { current } = currentAndNext();
  if (!current) { pill.innerHTML = ''; return; }
  const end = t12m(current.start + current.minutes);
  pill.innerHTML = `<a class="now-pill" href="#today"><span class="dot"></span><span><strong>Now</strong><span class="long">: ${esc(itemTitle(current))}</span> · <span class="long">until </span>${end}</span></a>`;
}

// ----- calendar drawing (shared) -----
// One simple calendar everywhere. Google events keep their own Google color.
// Everything made in Personal IO (your events, deep work blocks, fixed-time tasks) is outlined blue.

const GOOGLE_COLORS = {
  1: '#7986CB', 2: '#33B679', 3: '#8E24AA', 4: '#E67C73', 5: '#F6BF26', 6: '#F4511E',
  7: '#039BE5', 8: '#616161', 9: '#3F51B5', 10: '#0B8043', 11: '#D50000',
};
const googleColor = (id) => GOOGLE_COLORS[id] || GOOGLE_COLORS[7];

// Picks navy or white text, whichever reads better on the background.
function inkOn(hex) {
  const lum = (h) => {
    const c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
      .map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
  };
  const bg = lum(hex);
  const navy = (bg + 0.05) / (lum('#33372F') + 0.05);
  const white = 1.05 / (bg + 0.05);
  return navy >= white ? '#33372F' : '#FFFFFF';
}

function hoursHTML({ startHour = 7, endHour = 23, px = 56 } = {}) {
  const height = (endHour - startHour) * px;
  const hours = Array.from({ length: endHour - startHour + 1 }, (_, i) => `<span style="top:${i * px}px">${hourLabel(startHour + i)}</span>`).join('');
  return `<div class="hours" aria-hidden="true" style="height:${height}px">${hours}</div>`;
}

// items: [{ start: minutes, minutes, title, sub, cls, style, action, src, id, date, done }]
function gridHTML(items, { startHour = 7, endHour = 23, px = 56, nowLine = false } = {}) {
  const top = (m) => ((m - startHour * 60) / 60) * px;
  const height = (endHour - startHour) * px;
  const shown = items.filter((it) => it.start + it.minutes > startHour * 60 && it.start < endHour * 60);
  const lanes = R.layoutLanes(shown);
  const boxes = shown
    .map((it, i) => {
      const h = Math.max((it.minutes / 60) * px - 2, 16);
      const { lane, of } = lanes[i];
      const side = of > 1 ? `left:calc(${(lane / of) * 100}% + 2px); width:calc(${100 / of}% - 4px); right:auto;` : '';
      const style = `top:${Math.max(top(it.start), 0)}px; height:${h}px; ${side} ${it.style || ''}`;
      const inner = `${esc(it.title)}${it.sub ? `<span class="sub">${esc(it.sub)}</span>` : ''}`;
      const cls = `ev ${it.cls}${it.done ? ' is-done' : ''}`;
      if (it.move) return `<div class="${cls}" style="${style}" data-move="${esc(it.move)}" data-date="${esc(it.date)}" role="button" tabindex="0" aria-label="${esc(it.title)}, ${esc(it.sub || '')}. Drag to move.">${inner}</div>`;
      return it.action
        ? `<button type="button" class="${cls}" style="${style}" data-action="${it.action}" data-src="${esc(it.src || '')}" data-id="${esc(it.id || '')}" data-date="${esc(it.date || '')}" aria-label="${esc(it.title)}, ${esc(it.sub || '')}">${inner}</button>`
        : `<div class="${cls}" style="${style}">${inner}</div>`;
    }).join('');
  const now = nowMinutes();
  const line = nowLine && now >= startHour * 60 && now <= endHour * 60 ? `<div class="now-line" style="top:${top(now)}px" aria-label="Now"></div>` : '';
  return `<div class="grid" data-px="${px}" data-start-hour="${startHour}" style="height:${height}px; background-image: repeating-linear-gradient(to bottom, var(--line-2) 0, var(--line-2) 1px, transparent 1px, transparent ${px}px)">${boxes}${line}</div>`;
}

function timelineHTML(items, opts = {}) {
  return `<div class="timeline-wrap">${hoursHTML(opts)}${gridHTML(items, opts)}</div>`;
}

function calendarLegendHTML() {
  return `<div class="legend">
    ${G.isConfigured() ? '<span><span class="sw sw-google"></span>Google Calendar</span>' : ''}
    <span><span class="sw sw-io"></span>Personal IO</span>
    <span><span class="sw sw-commute"></span>Commute</span>
  </div>`;
}

const commuteItem = (start) => ({ start, minutes: S().commuteMinutes, cls: 'ev-commute', title: `Commute ${S().commuteMinutes} min` });
let plainCal = false; // Today's calendar shows names only, no level symbols
const markText = (t) => (t && !plainCal ? `${R.PRIORITIES[t.priority].mark} ` : '');

// Things made in Personal IO for one day.
function ioItems(key) {
  const items = [];
  R.eventsOn(state.events, key).forEach((e) => {
    const start = R.toMinutes(e.start);
    const t = linkedTask('own', e.id, key);
    if (e.commute || (t && t.place === 'commute')) items.push(commuteItem(start - S().commuteMinutes));
    items.push({
      start, minutes: e.minutes, cls: 'ev-io', title: `${markText(t)}${e.title}`, sub: t12(e.start),
      action: 'cal-item', src: 'own', id: e.id, date: key, done: t && t.status === 'done',
    });
  });
  const day = state.days[key];
  if (day && day.plan) {
    day.plan.blocks.forEach((b) => {
      const one = b.taskIds.length === 1 ? task(b.taskIds[0]) : null;
      items.push({
        start: R.toMinutes(b.start), minutes: b.minutes, cls: one ? 'ev-io ev-move' : 'ev-io',
        title: one ? `${markText(one)}${one.title}` : `Deep work · ${b.taskIds.length} tasks`,
        sub: `${t12(b.start)} - ${t12m(R.toMinutes(b.start) + b.minutes)}`,
        move: one && key >= todayKey() ? one.id : '', date: key, done: one && one.status === 'done',
      });
    });
    day.plan.events.forEach((e) => items.push(e.kind === 'commute'
      ? { start: R.toMinutes(e.start), minutes: e.minutes, cls: 'ev-commute', title: 'Commute' }
      : { start: R.toMinutes(e.start), minutes: e.minutes, cls: 'ev-io', title: `${markText(task(e.taskId))}${e.title}`, sub: t12(e.start) }));
  }
  return items;
}

// Google events for one day, in their own colors.
function googleItems(key, list) {
  const items = [];
  list.filter((e) => !e.allDay && !e.fromApp).forEach((e) => {
    const start = R.toMinutes(e.start);
    const t = linkedTask('google', e.id, key);
    if (t && t.place === 'commute') items.push(commuteItem(start - S().commuteMinutes));
    const bg = googleColor(e.color);
    items.push({
      start, minutes: e.minutes, cls: 'ev-google', style: `background:${bg}; color:${inkOn(bg)};`,
      title: `${markText(t)}${e.title}`, sub: `${t12(e.start)}${e.online ? ' · online' : ''}`,
      action: 'cal-item', src: 'google', id: e.id, date: key, done: t && t.status === 'done',
    });
  });
  return items;
}

// Draws a day's calendar now, then adds Google events once they arrive.
function calendarBlockHTML(id, key, opts = {}) {
  afterRender.push(() => fillCalendar(id, key, opts));
  const cached = G.isConfigured() ? G.cachedDay(key) : null;
  plainCal = !!opts.plain;
  const items = [...ioItems(key), ...(cached ? googleItems(key, cached) : [])];
  plainCal = false;
  return `<div id="${id}" class="cal-slot">${opts.plain ? '' : calendarLegendHTML()}${timelineHTML(items, opts)}</div>`;
}

async function fillCalendar(id, key, opts = {}) {
  const el = document.getElementById(id);
  if (!el) return;
  el.dataset.want = key;
  const legendHTML = () => (opts.plain ? '' : calendarLegendHTML());
  const gItems = (list) => { plainCal = !!opts.plain; const out = googleItems(key, list); plainCal = false; return out; };
  plainCal = !!opts.plain;
  const io = [...ioItems(key), ...(opts.extra || [])];
  plainCal = false;
  if (!G.isConfigured()) { el.innerHTML = legendHTML() + timelineHTML(io, opts); return; }
  if (!G.isConnected()) {
    const last = G.cachedDay(key);
    el.innerHTML = `<div class="note note-info" style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap">
      <span>${last ? 'Google events from the last time you connected.' : 'Show your Google Calendar here.'}</span><button class="btn btn-small" data-action="connect-google">${last ? 'Connect again' : 'Connect Google'}</button></div>${legendHTML()}${timelineHTML([...io, ...(last ? gItems(last) : [])], opts)}`;
    return;
  }
  try {
    const events = await G.eventsForDay(key);
    const allDay = events.filter((e) => e.allDay).map((e) => esc(e.title));
    const still = document.getElementById(id);
    if (!still || still.dataset.want !== key) return; // you moved to another day meanwhile
    still.innerHTML = `${allDay.length ? `<div class="hint all-day" style="margin-bottom:6px">All day: ${allDay.slice(0, 2).join(', ')}${allDay.length > 2 ? ` and ${allDay.length - 2} more` : ''}</div>` : ''}${legendHTML()}${timelineHTML([...io, ...gItems(events)], opts)}`;
  } catch (err) {
    const still = document.getElementById(id);
    if (still && still.dataset.want === key) still.innerHTML = `<div class="note note-warn">${err.message === 'not-connected' ? 'Google sign-in expired.' : esc(err.message)} <button class="btn-link" data-action="connect-google">Connect again</button></div>${legendHTML()}${timelineHTML(io, opts)}`;
  }
}

// ----- calendar event popup: keep it in mind, or mark it done -----

function calItemHTML(c) {
  const when = `${fmtDay(c.date, { weekday: 'long', month: 'short', day: 'numeric' })} · ${t12(c.start)} to ${t12m(R.toMinutes(c.start) + c.minutes)}`;
  const source = c.src === 'google' ? 'From Google Calendar' : 'Made in Personal IO';
  const head = `
    <div class="modal-head"><div><div class="date-line">${esc(when)}</div><h2 id="modal-title">${esc(c.title)}</h2><div class="hint">${source}</div></div>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>`;
  const editOwn = c.src === 'own' ? '<button type="button" class="btn-link" data-action="cal-edit-own">Edit event</button>' : '';
  const t = c.task;
  if (t) {
    return `
    <div class="modal" data-form="calitem" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${esc(c.date)}">
      ${head}
      <div class="note ${t.status === 'done' ? 'note-ok' : 'note-info'}">
        ${t.status === 'done' ? '<strong>Done.</strong> ' : ''}In your list as ${markHTML(t.priority)} <strong>${esc(R.PRIORITIES[t.priority].label)}</strong>${goal(t.goalId) ? ` · Goal: ${esc(goal(t.goalId).title)}` : ''}
      </div>
      <div class="modal-foot" style="justify-content:space-between">
        <div style="display:flex; gap:12px; flex-wrap:wrap">${editOwn}<button type="button" class="btn-link" data-action="cal-untrack" data-id="${t.id}">☆ Doesn't matter</button></div>
        <div style="display:flex; gap:8px; flex-wrap:wrap">
          <button type="button" class="btn" data-action="edit-task" data-id="${t.id}">Open task</button>
          ${t.status === 'open' ? `<button type="button" class="btn btn-success" data-action="complete-task" data-id="${t.id}">✓ Mark done</button>` : ''}
        </div>
      </div>
    </div>`;
  }
  const lastGoal = goal(ui.lastGoal) ? ui.lastGoal : 'life';
  return `
  <div class="modal" data-form="calitem" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${esc(c.date)}">
    ${head}
    <div class="errors" hidden></div>
    <div class="field"><span class="field-label">Turn it into a task:</span>
      <span class="hint">Right now it is just time on your day.</span>
      <button type="button" class="btn btn-dark" style="align-self:flex-start" data-action="cal-prioritize">☆ This matters</button>
    </div>
    <div class="field"><label for="ci-goal">For which goal?</label>
      <select class="input" id="ci-goal">${state.goals.map((g) => `<option value="${g.id}" ${g.id === lastGoal ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
    <div class="or-line">or</div>
    <button type="button" class="btn btn-success" data-action="cal-done">✓ Already done</button>
    <div class="modal-foot" style="justify-content:space-between">
      ${editOwn || '<span></span>'}
      <button type="button" class="btn-link" data-action="cal-details">Create task with more details</button>
    </div>
  </div>`;
}

function calFromModal() {
  const root = modal.querySelector('[data-form="calitem"]');
  if (!root) return { root: null, c: null };
  const c = calendarItems(root.dataset.date).find((x) => x.src === root.dataset.src && x.id === root.dataset.id) || null;
  return { root, c };
}

// Puts a calendar-linked task on that day's plan (it already has its time).
function addCalendarTaskToDay(t, dayKey) {
  const day = getDay(dayKey);
  if (day.taskIds.includes(t.id)) return true;
  if (day.taskIds.length >= day.slots) {
    if (day.slots >= S().daySlotsMax) return false;
    day.slots = day.taskIds.length + 1;
  }
  const rank = (x) => (x ? R.PRIORITY_ORDER.indexOf(x.priority) : 99);
  const at = day.taskIds.findIndex((id) => rank(task(id)) > rank(t));
  if (at === -1) day.taskIds.push(t.id); else day.taskIds.splice(at, 0, t.id);
  return true;
}

function taskFromCalendar(c, overrides) {
  const nowIso = new Date().toISOString();
  const taken = R.sameTitle(c.title, R.openTasks(state.tasks));
  return {
    id: newId(), status: 'open', createdAt: nowIso, lastTouchedAt: nowIso, pushCount: 0,
    title: taken ? `${c.title} (${fmtDay(c.date)})` : c.title,
    goalId: 'life', priority: 'important', deadline: c.date, minutes: c.minutes,
    firstSteps: [], firstStep: '', stepsBy: 'me', place: c.commute ? 'commute' : 'everywhere',
    destination: '', fixedDate: c.date, fixedTime: c.start, needs: [],
    eventRef: { src: c.src, id: c.id, date: c.date }, source: 'calendar', promotionBlocked: false,
    ...overrides,
  };
}

// ----- the add line (Today and Plan) -----

const ICON = {
  star: (on) => `<svg class="ic-star${on ? ' is-on' : ''}" width="18" height="18" viewBox="0 0 24 24" aria-hidden="true"><path d="M12 3.2l2.7 5.6 6.1.8-4.5 4.3 1.1 6.1L12 17.1 6.6 20l1.1-6.1-4.5-4.3 6.1-.8z" stroke-width="1.8" stroke-linejoin="round"/></svg>`,
  check: '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"/></svg>',
  up: '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M12 19V5M5.5 11.5L12 5l6.5 6.5"/></svg>',
  more: '<svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="1.8"/><circle cx="12" cy="12" r="1.8"/><circle cx="19" cy="12" r="1.8"/></svg>',
};

// v2.5: the square check on every task row (checked = done, the row is crossed out; again = open).
function tickHTML(t, cls = '') {
  const done = t.status === 'done';
  return `<button type="button" class="tick${cls ? ` ${cls}` : ''}" data-action="${done ? 'reopen-task' : 'complete-task'}" data-id="${t.id}" aria-pressed="${done}" aria-label="Done: ${esc(t.title)}">${ICON.check}</button>`;
}

// v2.5: the small oval with the task's goal number (his order on Goals), "life", or "?" when unclear.
// Tapping it opens the goal chooser. Meetings from the calendar have none.
function goalOvalHTML(t) {
  if (!t || t.eventRef) return '';
  const tag = R.goalTag(t, state.goals);
  const g = goal(t.goalId);
  const label = tag === '?' ? `Goal not clear yet: pick one for ${t.title}` : `Goal ${tag}: ${g ? g.title : ''}. Change it`;
  return `<button type="button" class="goal-oval${tag === '?' ? ' is-unknown' : ''}" data-action="pick-goal" data-id="${t.id}" aria-label="${esc(label)}" title="${esc(label)}"><span class="goal-tag">goal: ${tag}</span></button>`;
}

// Asks Claude (only with his key) for the goals nobody picked yet. Each task is asked once per name:
// "goalAsked" keeps the title it was asked for, so a "?" answer is not asked again until he renames it.
let goalAsk = null;
function fillGoals() {
  if (goalAsk || !AI.hasKey() || !navigator.onLine) return;
  if (ui.goalsOffUntil && Date.now() < ui.goalsOffUntil) return;
  const todo = R.tasksNeedingGoal(state.tasks, state.goals).filter((t) => t.goalAsked !== `${t.title}|${t.goalId}`).slice(0, 20);
  const goals = state.goals.map((g) => ({ id: g.id, title: g.title, why: g.why || '' }));
  if (!todo.length || goals.length < 2) return;
  goalAsk = AI.pickGoals(todo.map((t) => ({ id: t.id, title: t.title })), goals)
    .then((picks) => {
      let changed = 0;
      todo.forEach((sent) => {
        const t = task(sent.id); // the newest copy, in case a sync replaced the data meanwhile
        if (!t || t.title !== sent.title || (R.goalPickedBy(t) && goal(t.goalId))) return;
        t.goalAsked = `${t.title}|${t.goalId}`;
        if (picks[t.id]) { Object.assign(t, { goalId: picks[t.id], goalBy: 'ai' }); changed += 1; }
      });
      save(state);
      renderWhenFree();
      return changed;
    })
    .catch((err) => {
      // A key Claude refuses: say so once and stop until the key changes. Anything else: wait 15 minutes.
      if (err && err.code === 401) { ui.goalsOffUntil = Infinity; toast('Claude did not accept your key, so goals stay "?". Check it in Settings.'); }
      else ui.goalsOffUntil = Date.now() + 15 * 60000;
    })
    .finally(() => { setTimeout(() => { goalAsk = null; }, 60000); }); // at most one ask a minute
}

function goalPickHTML(t) {
  const order = state.goals.filter((g) => g.id !== 'life');
  const life = goal('life');
  const row = (g, n) => `<button type="button" class="gp-row${g.id === t.goalId && R.goalPickedBy(t) ? ' is-on' : ''}" data-action="set-goal" data-id="${t.id}" data-goal="${g.id}">
      <span class="gp-n">${n}</span><span class="gp-name">${esc(g.title)}${g.why ? `<span class="gp-why">${esc(g.why)}</span>` : ''}</span></button>`;
  return `<div class="modal goal-pick" data-form="goal-pick">
    <div class="modal-head"><div><div class="date-line">Which goal is it for?</div><h2 id="modal-title">${esc(t.title)}</h2></div>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="gp-list">${order.map((g, i) => row(g, i + 1)).join('')}${life ? row(life, 'life') : ''}</div>
    ${order.length ? '' : '<p class="hint">Add your goals on the Goals page and they get numbers here.</p>'}
  </div>`;
}

// One line to add anything. The extra choices only show while he is typing.
function captureHTML() {
  return `
  <section class="capture" aria-label="Add">
    <div class="cap-bar">
      <label class="visually-hidden" for="cap-text">Add a task</label>
      <input class="cap-input" id="cap-text" type="text" placeholder="Add a task" autocomplete="off" enterkeyhint="done">
      ${SpeechRec ? `<button type="button" class="cap-btn mic" data-action="mic" data-target="cap-text" data-single="1" aria-pressed="false" aria-label="Say the task">${MIC_ICON}</button>` : ''}
      <button type="button" class="cap-btn cap-add" data-action="quick-add" aria-label="Add task">${ICON.up}</button>
    </div>
    <div class="cap-more">
      <button type="button" class="cap-opt cap-star" data-action="cap-important" aria-pressed="${!!ui.capImportant}">${ICON.star(ui.capImportant)}Important</button>
      <button type="button" class="cap-opt" data-action="quick-done">I already did it</button>
      <button type="button" class="cap-opt" data-action="open-dump">Talk it out</button>
    </div>
  </section>`;
}

// ----- Plan: what matters, and how soon. The app builds the day from this. -----

function dueWord(deadline) {
  const d = R.daysUntil(deadline, todayKey());
  return fmtDay(deadline, d >= 0 && d < 7 ? { weekday: 'long' } : { month: 'short', day: 'numeric' });
}

// ----- Plan my day (v2.5): the day on top with its times, everything else below with Today / Tomorrow / Later -----

// The day Plan my day shows: today, or tomorrow from 8 PM (or when he picked it).
function planKey() {
  // A day he picked (See tomorrow, Plan tomorrow) holds for 20 minutes; otherwise the clock decides.
  if (!ui.planDay || !ui.planDayAt || Date.now() - ui.planDayAt > 20 * 60000) ui.planDay = new Date().getHours() >= 20 ? 'tomorrow' : 'today';
  return ui.planDay === 'tomorrow' ? tomorrowKey() : todayKey();
}

// A task placed in the day: check, time (tap to change), name, goal, and an x to take it out.
function placedRowHTML(t, key) {
  const done = t.status === 'done';
  const at = timeOn(t, key);
  const fixed = onItsCalendar(t, key);
  return `<li class="pl-row pl-placed${done ? ' is-done' : ''}">
    ${tickHTML(t)}
    ${fixed ? `<span class="pl-time">${at ? t12(at) : ''}</span>`
      : `<button type="button" class="pl-time is-tap" data-action="change-time" data-id="${t.id}" data-day="${key}" aria-label="Change the time of ${esc(t.title)}">${at ? t12(at) : 'Pick a time'}</button>`}
    <button type="button" class="pl-main" data-action="edit-task" data-id="${t.id}">
      <span class="pl-title">${starMark(t)}${esc(t.title)}</span>
      <span class="pl-meta">${R.formatMinutes(t.minutes || 30)}</span>
    </button>
    ${goalOvalHTML(t)}
    ${done || fixed ? '<span></span>' : `<button type="button" class="pl-out" data-action="remove-from-day" data-id="${t.id}" data-day="${key}" aria-label="Take ${esc(t.title)} out of the day">${X_ICON}</button>`}
  </li>`;
}

// A task not in the day yet: star, check, name, goal, then Today / Tomorrow / Later.
function mattersRowHTML(t) {
  const key = todayKey();
  const current = R.dueKey(t.deadline, key);
  const tomorrowDay = state.days[tomorrowKey()];
  const inTomorrow = !!(tomorrowDay && tomorrowDay.taskIds.includes(t.id));
  const later = [
    '<option value="" selected disabled>Later</option>',
    ...R.dueChoices(key).filter((c) => c.key === 'week' || c.key === 'next').map((c) => `<option value="${c.key}">${c.label}</option>`),
    '<option value="pick">Pick a date</option>',
    '<option value="none">No date</option>',
  ].join('');
  const due = t.deadline ? (current === 'today' ? 'Due today' : `Due ${dueWord(t.deadline)}`) : '';
  const meta = [inTomorrow ? `Tomorrow${timeOn(t, tomorrowKey()) ? ` at ${t12(timeOn(t, tomorrowKey()))}` : ''}` : due].filter(Boolean).join(' · ');
  const on = R.isImportant(t);
  return `<li class="pl-row pl-toplace">
    ${tickHTML(t)}
    <button type="button" class="pl-star" data-action="toggle-important" data-id="${t.id}" aria-pressed="${on}" aria-label="Matters: ${esc(t.title)}">${ICON.star(on)}</button>
    <button type="button" class="pl-main" data-action="edit-task" data-id="${t.id}">
      <span class="pl-title">${esc(t.title)}</span>
      ${meta ? `<span class="pl-meta">${esc(meta)}</span>` : ''}
    </button>
    ${goalOvalHTML(t)}
    <span class="pl-when-pills">
      <button type="button" class="pl-pill" data-action="place-day" data-id="${t.id}" data-day="today">Today</button>
      <button type="button" class="pl-pill${inTomorrow ? ' is-on' : ''}" data-action="place-day" data-id="${t.id}" data-day="tomorrow"${inTomorrow ? ' aria-pressed="true"' : ''}>Tomorrow</button>
      <label class="visually-hidden" for="due-${t.id}">Later: ${esc(t.title)}</label>
      <select class="pl-pill pl-later" id="due-${t.id}" data-change="plan-due" data-id="${t.id}">${later}</select>
    </span>
  </li>`;
}

// A calendar item in Plan my day: one star makes a meeting matter (it joins the day), tap opens it.
function planEventRowHTML(c, key) {
  const star = c.task
    ? (c.task.status === 'open'
      ? `<button type="button" class="pl-star" data-action="cal-untrack" data-id="${c.task.id}" aria-pressed="true" aria-label="Matters: ${esc(c.title)}">${ICON.star(true)}</button>`
      : `<button type="button" class="pl-star" data-action="cal-item" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${key}" aria-label="Done: ${esc(c.title)}">${ICON.star(true)}</button>`)
    : `<button type="button" class="pl-star" data-action="busy-prio" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${key}" aria-pressed="false" aria-label="Matters: ${esc(c.title)}">${ICON.star(false)}</button>`;
  return `<li class="pl-row pl-event${c.task ? ' is-starred' : ''}${c.task && c.task.status === 'done' ? ' is-done' : ''}">${star}<span class="pl-time">${t12(c.start)}</span>
    <button type="button" class="pl-main" data-action="cal-item" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${key}"><span class="pl-title">${esc(c.title)}</span></button><span></span><span></span></li>`;
}

function renderPlan() {
  const key = planKey();
  const isToday = key === todayKey();
  const day = state.days[key];
  const placedIds = day ? day.taskIds : [];
  const placed = day ? sortedDayTasks(key).filter((t) => !t.eventRef) : [];
  // The day's calendar (meetings that ended are left out, unless one he starred is still open).
  const events = calendarItems(key).filter((c) => !c.commute && ((c.task && c.task.status === 'open') || !isToday || R.toMinutes(c.start) + (c.minutes || 0) > nowMinutes()));
  // The day: placed tasks and the day's calendar, in time order.
  const dayItems = [
    ...placed.map((t) => ({ at: timeOn(t, key) || '99:99', html: placedRowHTML(t, key) })),
    ...events.map((c) => ({ at: c.start, html: planEventRowHTML(c, key) })),
  ].sort((a, b) => a.at.localeCompare(b.at));
  const inToday = (state.days[todayKey()] || {}).taskIds || [];
  const { matters, rest } = R.planList(state.tasks.filter((t) => !placedIds.includes(t.id) && !inToday.includes(t.id)), state.goals);
  const list = (tasks) => `<ul class="pl-list">${tasks.map(mattersRowHTML).join('')}</ul>`;
  const google = G.isConfigured() && (placed.some((t) => t.status === 'open') || events.some((c) => c.task && c.task.status === 'open')) && day && (!day.set || day.planStale)
    ? `<div class="pl-google"><button type="button" class="btn btn-small btn-dark" data-action="set-plan" data-day="${key}">Send to Google Calendar</button></div>` : '';
  return `<div class="plan">
    ${planNavHTML('plan')}
    <h1 class="plan-title">Plan my day</h1>
    <p class="pl-help">Tap <strong>Today</strong> on a task to give it a time. Tap the time to move it.</p>
    <div class="pl-dayhead">
      <h2 class="pl-head">${isToday ? 'Today' : 'Tomorrow'}</h2>
      <button type="button" class="pl-foot-link" data-action="plan-switch" data-day="${isToday ? 'tomorrow' : 'today'}">See ${isToday ? 'tomorrow' : 'today'}</button>
    </div>
    ${dayItems.length ? `<ul class="pl-list pl-day">${dayItems.map((i) => i.html).join('')}</ul>`
      : `<p class="pl-empty">Nothing placed ${isToday ? 'today' : 'tomorrow'} yet. Pick from the list below.</p>`}
    ${google}
    <h2 class="pl-head">To place</h2>
    ${captureHTML()}
    ${matters.length ? `<h3 class="pl-sub">What matters</h3>${list(matters)}` : ''}
    ${rest.length ? `<h3 class="pl-sub">Everything else</h3>${list(rest)}` : ''}
    ${!matters.length && !rest.length ? '<p class="pl-empty">Nothing waiting. Add the next thing above.</p>' : ''}
    <p class="pl-foot"><a class="pl-foot-link" href="#backlog">All tasks, done and trash</a></p>
  </div>`;
}

// ----- the day builder (behind Plan: "Change today's times") -----

function renderStart() {
  const hour = new Date().getHours();
  const greet = hour < 12 ? 'Good morning' : hour < 18 ? 'Good afternoon' : 'Good evening';
  const tKey = todayKey();
  if (!ui.planDay) {
    const count = (key) => ((state.days[key] || {}).taskIds || []).length;
    ui.planDay = R.defaultPlanDay(hour, count(tKey), count(tomorrowKey()));
  }
  const dayKey = ui.planDay === 'today' ? tKey : tomorrowKey();

  return `
  <section class="page-head">
    <div>
      <div class="date-line">${esc(longDay(tKey))}</div>
      <h1>${greet}. What's the plan?</h1>
    </div>
    <div class="seg" role="group" aria-label="Which day to plan" style="max-width: 360px">
      <button type="button" data-action="plan-day" data-day="today" aria-pressed="${ui.planDay === 'today'}">Plan today</button>
      <button type="button" data-action="plan-day" data-day="tomorrow" aria-pressed="${ui.planDay === 'tomorrow'}">Plan tomorrow</button>
    </div>
  </section>
  ${captureHTML()}
  ${goalsStripHTML()}
  <div class="cols plan-cols">
    <section class="col col-backlog" aria-label="Tasks and their priorities">
      <div class="col-head"><h2>Tasks and their priorities</h2></div>
      ${ui.goalFilter ? `<div class="hint">Goal: ${esc(goal(ui.goalFilter)?.title || '')} (plus urgent) · <button class="btn-link" data-action="clear-filter">Show all</button></div>` : ''}
      ${backlogGroupsHTML({ addTo: dayKey, goalFilter: ui.goalFilter })}
      ${calendarSuggestHTML(dayKey)}
    </section>
    <section class="col col-day" aria-label="Day plan">
      ${dayColumnHTML(dayKey)}
    </section>
    <section class="col col-cal card card-pad" aria-label="Calendar">
      <div class="col-head"><h2>Calendar</h2><span class="meta">${esc(fmtDay(dayKey))}</span></div>
      <span class="hint">Drag your tasks to move them. Click an event to turn it into a task.</span>
      ${calendarBlockHTML('cal-plan', dayKey, { px: 28, startHour: 7, endHour: 22, nowLine: dayKey === tKey })}
    </section>
  </div>`;
}

function goalsStripHTML() {
  return `
  <section class="goal-strip" aria-label="Goals">
    <span class="strip-label">Goals ${state.goals.length}/${S().maxGoals}</span>
    ${state.goals.map((g) => `<button type="button" class="goal-pill" data-action="filter-goal" data-id="${g.id}" aria-pressed="${ui.goalFilter === g.id}" title="${esc(g.why || '')}">${esc(g.title)} <span class="n">${openCount(g.id)}</span></button>`).join('')}
    ${state.goals.length < S().maxGoals ? '<button type="button" class="btn-link" data-action="new-goal">+ Goal</button>' : ''}
  </section>`;
}

function goalsListHTML(selectable) {
  const items = state.goals.map((g) => `
    <button type="button" class="goal-item" ${selectable ? `data-action="filter-goal" data-id="${g.id}" aria-pressed="${ui.goalFilter === g.id}"` : `data-action="edit-goal" data-id="${g.id}"`}>
      <span class="top"><span>${esc(g.title)}</span><span class="n">${openCount(g.id)} open</span></span>
      ${g.why ? `<span class="why">Why: ${esc(g.why)}</span>` : ''}
    </button>`).join('');
  return `<div class="card list">${items}</div>`;
}

const CAL_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5" width="18" height="16" rx="2"></rect><path d="M16 3v4M8 3v4M3 11h18"></path></svg>';
const CHEVRON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"></path></svg>';

// The four priority lists as dropdowns, each with its count.
function backlogGroupsHTML({ addTo = null, goalFilter = null, full = false } = {}) {
  const tKey = todayKey();
  const counts = R.countByPriority(state.tasks);
  let open = R.openTasks(state.tasks);
  if (goalFilter) open = open.filter((t) => t.goalId === goalFilter || t.priority === 'both' || t.priority === 'urgent');
  const day = addTo ? getDay(addTo) : null;

  return R.PRIORITY_ORDER.map((p) => {
    const info = R.PRIORITIES[p];
    const list = R.rankTasks(open.filter((t) => t.priority === p), state.goals);
    const isOpen = !!ui.open[p];
    const count = `${list.length}`;
    const rows = list.map((t) => taskRowHTML(t, { addTo, day, tKey, full })).join('')
      || '<div class="item"><span class="hint">Nothing here.</span></div>';
    return `<div class="card group group-${p}" data-drop-priority="${p}">
      <button type="button" class="group-toggle" data-action="toggle-group" data-group-name="${p}" aria-expanded="${isOpen}">
        <span class="group-name">${markHTML(p)} ${info.label}</span>
        <span class="count">${count}</span>${CHEVRON}
      </button>
      ${isOpen ? rows : ''}
    </div>`;
  }).join('');
}

function taskRowHTML(t, { addTo, day, tKey, full }) {
  const stale = R.isStale(t, tKey, S());
  const inDay = day && day.taskIds.includes(t.id);
  let actions = '';
  if (addTo && t.eventRef && t.eventRef.date === addTo) {
    actions = '<span class="chip chip-done">On calendar</span>';
  } else if (addTo) {
    actions = inDay
      ? '<span class="chip chip-done">In plan</span>'
      : `<button class="btn btn-small" data-action="add-to-day" data-id="${t.id}" data-day="${addTo}">+ ${addTo === tKey ? 'Today' : 'Tomorrow'}</button>`;
  } else if (full) {
    actions = `
      <button class="btn btn-small" data-action="complete-task" data-id="${t.id}">✓ Done</button>
      <button class="btn btn-small" data-action="edit-task" data-id="${t.id}">Edit</button>`;
  }
  const when = t.eventRef ? `<span>${CAL_ICON} ${esc(fmtDay(t.eventRef.date))} · ${t12(t.fixedTime)}</span>` : deadlineHTML(t);
  const tip = addTo ? `Drag to another priority, or into ${addTo === tKey ? 'today' : 'tomorrow'}` : 'Drag to another priority';
  return `
  <div class="item draggable-task" draggable="true" data-task-drag="${t.id}" title="${tip}" style="${stale ? 'background: var(--gold-soft)' : ''}">
    <div class="item-main">
      <button class="task-name" data-action="edit-task" data-id="${t.id}">${esc(t.title)}</button>
      <div class="item-meta">${goalLabel(t)}<span>${R.formatMinutes(t.minutes || 0)}</span>${when}${placeChip(t)}</div>
      ${t.progress ? `<div class="left-off">Left off: ${esc(t.progress)}</div>` : ''}
      ${t.pushCount ? `<div class="item-meta"><span class="due-soon">Pushed ${t.pushCount}x${t.lastReason ? ' · ' + esc(t.lastReason.toLowerCase()) : ''}</span></div>` : ''}
      ${stale ? `<div class="item-meta" style="color: var(--ink)">Untouched ${S().staleDays}+ days. Still important?
          <button class="btn btn-small" data-action="keep-task" data-id="${t.id}">Yes</button>
          <button class="btn btn-small" data-action="demote-task" data-id="${t.id}">No</button></div>` : ''}
    </div>
    <div class="item-actions">${starHTML(t)}${actions}<button type="button" class="icon-x icon-trash" data-action="trash-task" data-id="${t.id}" aria-label="Trash ${esc(t.title)}: no longer a task" title="No longer a task">${TRASH_ICON}</button></div>
  </div>`;
}

// One button decides what matters. The deadline decides what is urgent.
function starHTML(t) {
  const on = R.isImportant(t);
  return `<button type="button" class="star-btn" data-action="toggle-important" data-id="${t.id}" aria-pressed="${on}" aria-label="${esc(t.title)}: important" title="${on ? 'Important. Tap to unmark' : 'Mark as important'}">${on ? '★' : '☆'}</button>`;
}

const TRASH_ICON = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6h18M8 6V4h8v2M6 6l1 14h10l1-14M10 11v6M14 11v6"></path></svg>';
const X_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12"></path></svg>';

// ----- the day's plan: every task has its own time -----
// You give each task a length. Added to a day, it goes into the first free time on your calendar.
// Move it on the calendar (drag) or with "Change time"; the list follows the times.

const LENGTHS = [15, 30, 45, 60, 90, 120, 150, 180, 240];

function onItsCalendar(t, key) { return !!(t.eventRef && t.eventRef.date === key); }

function timeOn(t, key) {
  if (onItsCalendar(t, key)) return t.fixedTime;
  return ((state.days[key] || {}).times || {})[t.id] || null;
}

function dayStartMinutes(key) {
  const first = R.toMinutes((S().blockStarts && S().blockStarts[0]) || '08:00');
  return key === todayKey() ? Math.max(first, Math.ceil(nowMinutes() / 15) * 15) : first;
}

// Calendar events plus the other tasks already placed that day.
function busyOn(key, exceptId) {
  const day = getDay(key);
  const cal = calendarItems(key).map((c) => ({ start: c.start, minutes: c.minutes, commute: c.commute }));
  const planned = day.taskIds.filter((id) => id !== exceptId).map(task)
    .filter((t) => t && !onItsCalendar(t, key) && (day.times || {})[t.id])
    .map((t) => ({ start: day.times[t.id], minutes: t.minutes || 30, commute: t.place === 'commute' }));
  return [...cal, ...planned];
}

function placeTask(t, key) {
  const day = getDay(key);
  day.times = day.times || {};
  if (onItsCalendar(t, key)) return;
  if (t.fixedTime && (!t.fixedDate || t.fixedDate === key)) { day.times[t.id] = t.fixedTime; return; }
  const before = t.place === 'commute' ? S().commuteMinutes : 0;
  day.times[t.id] = R.findFreeSlot(t.minutes || 30, busyOn(key, t.id), dayStartMinutes(key), 22 * 60, before, S().commuteMinutes);
}

// What the calendar, Today and Google see. Each task is its own block.
function syncPlan(key) {
  const day = getDay(key);
  day.times = day.times || {};
  const blocks = [];
  const events = [];
  const needsTime = [];
  day.taskIds.map(task).filter(Boolean).forEach((t) => {
    if (onItsCalendar(t, key)) return; // already on your calendar
    const start = day.times[t.id];
    if (!start) { needsTime.push(t.id); return; }
    blocks.push({ start, minutes: t.minutes || 30, taskIds: [t.id], color: R.colorForTasks([t]) });
    if (t.place === 'commute') events.push({ kind: 'commute', start: R.toHHMM(Math.max(0, R.toMinutes(start) - S().commuteMinutes)), minutes: S().commuteMinutes, title: 'Commute', taskId: t.id });
  });
  blocks.sort((a, b) => a.start.localeCompare(b.start));
  day.plan = { blocks, events, needsTime, didNotFit: [] };
  if (day.set) day.planStale = true;
}

// Days planned before tasks had their own times get times from their old blocks.
function ensureTimes(key) {
  const day = getDay(key);
  if (day.times) return;
  day.times = {};
  ((day.plan && day.plan.blocks) || []).forEach((b) => {
    let at = R.toMinutes(b.start);
    b.taskIds.forEach((id) => { const t = task(id); if (t) { day.times[id] = R.toHHMM(at); at += t.minutes || 30; } });
  });
  day.taskIds.map(task).filter(Boolean).forEach((t) => { if (!day.times[t.id] && !onItsCalendar(t, key)) placeTask(t, key); });
  const oldReviewed = day.reviewed || {};
  const reviewed = {};
  ((day.plan && day.plan.blocks) || []).forEach((b, i) => { if (oldReviewed[i]) b.taskIds.forEach((id) => { reviewed[id] = true; }); });
  const wasSet = day.set;
  syncPlan(key);
  day.set = wasSet;
  day.planStale = false;
  day.reviewed = reviewed;
  save(state, { quiet: true });
}

function moveTask(key, id, start) {
  const day = getDay(key);
  day.times = day.times || {};
  day.times[id] = start;
  syncPlan(key);
}

function sortedDayTasks(key) {
  const day = getDay(key);
  return day.taskIds.map(task).filter(Boolean)
    .sort((a, b) => (timeOn(a, key) || '99').localeCompare(timeOn(b, key) || '99'));
}

function overlapWith(t, key) {
  const start = timeOn(t, key);
  if (!start || onItsCalendar(t, key)) return null;
  const a = R.toMinutes(start);
  const b = a + (t.minutes || 30);
  const others = getDay(key).taskIds.filter((id) => id !== t.id).map(task)
    .filter((x) => x && !onItsCalendar(x, key) && timeOn(x, key))
    .map((x) => ({ title: x.title, start: timeOn(x, key), minutes: x.minutes || 30 }));
  return [...calendarItems(key), ...others].find((c) => R.toMinutes(c.start) < b && R.toMinutes(c.start) + c.minutes > a) || null;
}

// A small window to change one task's time and length (opened by tapping it on a calendar).
function timeFormHTML(id, key) {
  const t = task(id);
  const start = timeOn(t, key);
  const lengths = LENGTHS.includes(t.minutes) ? LENGTHS : [...LENGTHS, t.minutes || 30].sort((x, y) => x - y);
  return `
  <form class="modal" data-form="time" data-id="${t.id}" data-day="${key}" novalidate>
    <div class="modal-head"><div><div class="date-line">${esc(fmtDay(key, { weekday: 'long', month: 'short', day: 'numeric' }))}</div><h2 id="modal-title">${esc(t.title)}</h2></div>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="row">
      <div class="field"><span class="field-label">Starts</span>${timePickerHTML('tstart', start, { id: 'tf-start' })}</div>
      <div class="field"><label for="tf-len">How long</label>
        <select class="input" id="tf-len" name="len">${lengths.map((m) => `<option value="${m}" ${m === t.minutes ? 'selected' : ''}>${R.formatMinutes(m)}</option>`).join('')}</select></div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">Save time</button>
    </div>
  </form>`;
}

function planRowHTML(t, key, word) {
  const start = timeOn(t, key);
  const onCal = onItsCalendar(t, key);
  const done = t.status === 'done';
  const editing = !onCal && (ui.editTime === t.id || !start);
  const clash = overlapWith(t, key);
  const lengths = LENGTHS.includes(t.minutes) ? LENGTHS : [...LENGTHS, t.minutes || 30].sort((x, y) => x - y);
  return `
  <article class="plan-row${done ? ' is-done' : ''}" data-id="${t.id}">
    <div class="plan-time">${start ? `<strong>${t12(start)}</strong><span>${t12m(R.toMinutes(start) + (t.minutes || 30))}</span>` : '<strong class="due-soon">No time</strong>'}</div>
    <div class="plan-body">
      <div class="slot-title-row">${markHTML(t.priority)}<span class="slot-title">${esc(t.title)}</span>${(getDay(key).focus || []).includes(t.id) ? '<span class="chip chip-focus">Focus</span>' : ''}</div>
      <div class="item-meta"><span>${R.formatMinutes(t.minutes || 0)}</span>${goalLabel(t)}${onCal ? `<span>${CAL_ICON} On your calendar</span>` : ''}${t.place === 'commute' ? `<span>+${S().commuteMinutes} min commute</span>` : ''}</div>
      ${clash ? `<div class="item-meta"><span class="due-soon">Overlaps ${esc(clash.title)}</span></div>` : ''}
      ${!start && !onCal ? '<div class="item-meta"><span class="due-soon">No free time left that fits. Pick a time.</span></div>' : ''}
      ${editing ? `<div class="time-edit">
        <div class="field"><span class="field-label">Starts</span>${timePickerHTML(`start-${t.id}`, start, { id: `start-${t.id}`, optional: !start })}</div>
        <div class="field"><label for="len-${t.id}">How long</label>
          <select class="input" id="len-${t.id}" data-change="plan-length" data-id="${t.id}">${lengths.map((m) => `<option value="${m}" ${m === t.minutes ? 'selected' : ''}>${R.formatMinutes(m)}</option>`).join('')}</select></div>
      </div>` : ''}
    </div>
    <div class="plan-actions">
      ${onCal ? '' : `<button type="button" class="btn btn-small" data-action="edit-time" data-id="${t.id}" aria-expanded="${editing}">${editing ? 'Done' : 'Change time'}</button>`}
      <button type="button" class="icon-x" data-action="remove-from-day" data-id="${t.id}" data-day="${key}" aria-label="Remove ${esc(t.title)} from ${word}">${X_ICON}</button>
    </div>
  </article>`;
}

function dayColumnHTML(dayKey) {
  ensureTimes(dayKey);
  const day = getDay(dayKey);
  const isToday = dayKey === todayKey();
  const word = isToday ? 'today' : 'tomorrow';
  const tasks = sortedDayTasks(dayKey);
  const need = R.dayTimeNeeded(tasks.filter((t) => t.status === 'open'), S());
  const free = Math.max(0, day.slots - tasks.length);
  let footer = '';
  if (!tasks.length && day.set && (day.googleIds || []).length) {
    footer = `<div class="note note-warn" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap">
      <span>Your old plan is still in Google Calendar.</span><button class="btn btn-small btn-dark" data-action="set-plan" data-day="${dayKey}">Remove it</button></div>`;
  } else if (tasks.length && !day.set) {
    footer = `<button class="btn btn-dark" style="width:100%" data-action="set-plan" data-day="${dayKey}">Set plan for ${word}</button>`;
  } else if (tasks.length && day.googlePending && !day.planStale) {
    footer = ui.saving
      ? '<div class="note note-info"><strong>Plan set</strong> · saving to Google Calendar...</div>'
      : `<div class="note note-warn" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap">
      <span><strong>Plan set</strong> · not in Google Calendar yet</span><button class="btn btn-small btn-dark" data-action="set-plan" data-day="${dayKey}">Try again</button></div>`;
  } else if (tasks.length && day.planStale) {
    footer = `<div class="note note-warn" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap">
      <span>Changed since you set it.</span><button class="btn btn-small btn-dark" data-action="set-plan" data-day="${dayKey}">${G.isConfigured() ? 'Update Google Calendar' : 'Set again'}</button></div>`;
  } else if (tasks.length) {
    footer = `<div class="note note-ok" style="display:flex; justify-content:space-between; align-items:center; gap:10px; flex-wrap:wrap">
      <span><strong>Plan set</strong>${day.googleIds && day.googleIds.length ? ' · in Google Calendar' : ''}</span>
      ${isToday ? '<a class="btn btn-small" href="#today">Go to Today</a>' : ''}</div>`;
  }
  return `
  <div class="col-head"><h2>${isToday ? 'Today' : 'Tomorrow'} · ${esc(fmtDay(dayKey, { weekday: 'long' }))}</h2>
    <span class="meta">${tasks.length} of ${day.slots} · ${R.formatMinutes(need.total)}</span></div>
  ${proposalHTML(dayKey)}
  <div class="slots" data-day="${dayKey}">${tasks.map((t) => planRowHTML(t, dayKey, word)).join('')}</div>
  ${free ? `<div class="slot-empty"><span>${free} open slot${free === 1 ? '' : 's'}. Add from your list, or</span><button class="btn-link" data-action="new-task" data-day="${dayKey}">+ New task</button></div>` : ''}
  ${day.slots < S().daySlotsMax ? `<button class="btn-link" data-action="open-slot" data-day="${dayKey}">+ Slot (${day.slots + 1} of ${S().daySlotsMax})</button>` : ''}
  ${footer}`;
}

// The day's calendar events that are not in your list yet, at the end of the task list.
function calendarSuggestHTML(dayKey) {
  const isToday = dayKey === todayKey();
  const all = calendarItems(dayKey);
  const items = all.filter((c) => !c.task && (!isToday || R.toMinutes(c.start) + c.minutes > nowMinutes()));
  const busy = R.busyMinutes(all.map((c) => ({ ...c, commuteMinutes: S().commuteMinutes })));
  if (!items.length) return '';
  const btn = (c) => `<button type="button" class="star-btn" data-action="busy-prio" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${dayKey}" aria-pressed="false" aria-label="${esc(c.title)}: this matters" title="This matters">☆</button>`;
  return `
  <div class="card group cal-suggest">
    <div class="cal-suggest-head">
      <strong>${CAL_ICON} Also on your calendar ${isToday ? 'today' : esc(fmtDay(dayKey, { weekday: 'long' }))}</strong>
      ${busy > 600 ? `<span class="busy-line">${R.formatMinutes(busy)} booked. Busy is not the same as doing what matters.</span>` : ''}
      <span class="hint">Just time on your day. Tap ☆ on the ones that matter.</span>
    </div>
    ${items.slice(0, 12).map((c) => `
    <div class="busy-row">
      <span><span class="mono">${t12(c.start)}</span> ${esc(c.title)}</span>
      <span class="busy-btns">${btn(c)}</span>
    </div>`).join('')}
  </div>`;
}

// ----- the day the app proposes -----
// The important ones become Focus (up to 2), then what is due soon fills the day.
// Starred calendar items come at their own time. You accept with one tap or change it.

function proposalFor(dayKey) {
  // For tomorrow, leave out what is still ahead in today's plan (it may still get done today).
  const today = state.days[todayKey()];
  const exclude = dayKey !== todayKey() && today
    ? today.taskIds.filter((id) => { const at = (today.times || {})[id]; return task(id)?.status === 'open' && at && R.toMinutes(at) > nowMinutes(); })
    : [];
  return R.proposeDay({ tasks: state.tasks, goals: state.goals, dayKey, slots: getDay(dayKey).slots || S().daySlots, settings: S(), exclude, gentle: gentleOn(dayKey) });
}

// The first day back after time away is a small day (one thing). Tomorrow too after an evening return.
function gentleOn(dayKey) { return dayKey >= todayKey() && R.isGentleDay(state.returns, dayKey, S()); }

function whyText(w, dayKey) {
  if (!w) return '';
  const parts = [];
  if (w.important) parts.push('important');
  if (w.days !== null) {
    const d = w.days + R.daysUntil(dayKey, todayKey()); // counted from today, also in tomorrow's proposal
    parts.push(d < 0 ? 'overdue' : d === 0 ? 'due today' : d === 1 ? 'due tomorrow' : `due ${fmtDay(R.addDays(todayKey(), d), d < 7 ? { weekday: 'short' } : { month: 'short', day: 'numeric' })}`);
  }
  return parts.join(', ') || 'for later';
}

// Compares the new proposal with what the last one put in the day (tasks you added yourself do not count).
function samePlan(p, day) {
  const proposed = new Set([...p.focus, ...p.also, ...p.calendar]);
  const open = (day.proposed || day.taskIds).filter((id) => day.taskIds.includes(id) && task(id)?.status === 'open');
  const focus = (day.focus || []).filter((id) => task(id)?.status === 'open');
  return open.length === proposed.size && open.every((id) => proposed.has(id))
    && focus.length === p.focus.length && focus.every((id, i) => id === p.focus[i]);
}

function proposalHTML(dayKey) {
  const day = getDay(dayKey);
  const word = dayKey === todayKey() ? 'today' : 'tomorrow';
  const p = proposalFor(dayKey);
  // Starred calendar items sit in the day by themselves; the proposal stays until you pick tasks.
  const picked = day.taskIds.filter((id) => task(id) && !task(id).eventRef);
  if (picked.length || day.set) {
    if (!day.prioChanged || samePlan(p, day)) return '';
    return `<div class="note note-warn prop-note"><span>Your priorities changed.</span>
      <span style="display:flex; gap:8px"><button class="btn btn-small btn-dark" data-action="repropose" data-day="${dayKey}">Update the plan</button><button class="btn btn-small" data-action="keep-plan" data-day="${dayKey}">Keep it</button></span></div>`;
  }
  if (!p.focus.length && !p.also.length && !p.calendar.length) return '';
  const gentle = gentleOn(dayKey);
  const row = (id) => {
    const t = task(id);
    const why = gentle ? '' : whyText(p.why[id], dayKey); // a small day does not list what is late
    return `<li class="prop-row">${tickHTML(t)}<span class="prop-text"><span class="prop-title">${starMark(t)}${esc(t.title)}</span><span class="prop-why">${esc(why)}${t.eventRef ? `${why ? ' · ' : ''}${t12(t.fixedTime)}` : ''}</span></span>${goalOvalHTML(t)}</li>`;
  };
  const title = !gentle ? `My proposal for ${word}` : p.focus.length + p.calendar.length > 1 ? `A small day ${word}` : `One small thing for ${word}`;
  return `<section class="proposal" aria-label="Proposal for ${word}">
    <h2>${title}</h2>
    <ol>${[...p.focus, ...p.calendar, ...p.also].map(row).join('')}</ol>
    <div class="prop-actions"><button class="btn btn-dark" data-action="accept-proposal" data-day="${dayKey}">Use this plan</button><button class="btn" data-action="change-proposal" data-day="${dayKey}">Change</button></div>
  </section>`;
}

// Puts the proposal in the day. replace: drop open tasks that are no longer proposed (done ones stay).
async function applyProposal(dayKey, { replace = false } = {}) {
  if (G.isConnected() && !G.freshDay(dayKey)) {
    try { await G.eventsForDay(dayKey); } catch { /* place with what we know */ }
  }
  const day = getDay(dayKey);
  const p = proposalFor(dayKey);
  const ids = [...p.focus, ...p.also, ...p.calendar];
  day.times = day.times || {};
  if (replace) {
    // Only what the last proposal put there goes; tasks you added yourself stay.
    const fromProposal = day.proposed || [];
    day.taskIds.filter((id) => fromProposal.includes(id) && task(id)?.status === 'open' && !ids.includes(id)).forEach((id) => {
      day.taskIds = day.taskIds.filter((x) => x !== id);
      delete day.times[id];
    });
  }
  ids.forEach((id) => { if (!day.taskIds.includes(id)) day.taskIds.push(id); });
  day.slots = Math.min(S().daySlotsMax, Math.max(day.slots || S().daySlots, day.taskIds.length));
  day.focus = p.focus;
  day.proposed = ids;
  day.prioChanged = false;
  // Focus first, so it gets the earliest free time.
  ids.forEach((id) => { const t = task(id); if (t && !day.times[id]) placeTask(t, dayKey); });
  syncPlan(dayKey);
}

// ----- today -----

function todayStatus(t, key) {
  if (t.status === 'done') return { word: 'Done', cls: 'chip-done' };
  const last = [...state.log].reverse().find((l) => l.taskId === t.id && l.date === key);
  if (last && last.result === 'not_started') return { word: 'Not yet', cls: 'chip-todo', reason: last.reason };
  if (last && last.result === 'working') return { word: 'Still working', cls: 'chip-goal', reason: last.reason };
  return { word: 'To do', cls: 'chip-todo' };
}

// Things finished today that were not in the plan (logged wins, calendar events marked done).
function extraDoneToday(key, planned) {
  return state.tasks.filter((t) => t.status === 'done' && t.doneAt && R.toDateKey(new Date(t.doneAt)) === key && !planned.includes(t.id));
}

// A drawn gold star for what matters (no text symbols on Today).
function starMark(t) {
  return t && R.isImportant(t) ? `<span class="dl-star" role="img" aria-label="Important">${ICON.star(true)}</span>` : '';
}

// The day as rows in time order: tasks of the day, things done on the side, and calendar events.
// A starred meeting shows once, as its calendar event. Events that already ended are left out.
function todayRows(key, skipTaskIds = []) {
  const day = state.days[key];
  const all = [...(day ? sortedDayTasks(key) : []), ...extraDoneToday(key, day ? day.taskIds : [])]
    .filter((t) => !skipTaskIds.includes(t.id));
  const now = nowMinutes();
  const cal = calendarItems(key).filter((c) => !(c.task && skipTaskIds.includes(c.task.id))
    && ((c.task && c.task.status === 'open') || R.toMinutes(c.start) + (c.minutes || 0) > now));
  const onCalendar = new Set(calendarItems(key).filter((c) => c.task).map((c) => c.task.id));
  const tasks = all.filter((t) => !t.eventRef);
  const events = [
    ...cal.map((c) => ({ id: `${c.src}:${c.id}`, start: c.start, cal: c })),
    // a starred meeting whose calendar is not loaded here still shows, from the task itself
    ...all.filter((t) => t.eventRef && !onCalendar.has(t.id)).map((t) => ({ id: `task:${t.id}`, start: timeOn(t, key), meeting: t })),
  ];
  const items = new Map([...tasks.map((t) => [t.id, t]), ...events.map((e) => [e.id, e])]);
  return R.dayLine(tasks.map((t) => ({ id: t.id, start: timeOn(t, key), minutes: t.minutes || 30, status: t.status })), events, now)
    .map((r) => ({ ...r, item: items.get(r.id) }));
}

function dayRowHTML(r, key) {
  if (r.kind === 'event') {
    const c = r.item.cal;
    const t = c ? c.task : r.item.meeting;
    const title = c ? c.title : t.title;
    const inner = `<span class="dl-time">${r.start ? t12(r.start) : ''}</span><span class="dl-title">${starMark(t)}${esc(title)}</span>`;
    return `<li class="dl-row is-event${t && t.status === 'done' ? ' is-done' : ''}">
      <span class="dl-dot" aria-hidden="true"></span>
      ${c ? `<button type="button" class="dl-main" data-action="cal-item" data-src="${esc(c.src)}" data-id="${esc(c.id)}" data-date="${esc(c.date)}">${inner}</button>`
          : `<button type="button" class="dl-main" data-action="edit-task" data-id="${t.id}">${inner}</button>`}
    </li>`;
  }
  const t = r.item;
  const done = t.status === 'done';
  const st = todayStatus(t, key);
  const meta = [
    done ? '' : R.formatMinutes(t.minutes || 0),
    st.word === 'Not yet' || st.word === 'Still working' ? `${st.word}${st.reason ? `: ${esc(st.reason)}` : ''}` : '',
    t.progress && !done ? `Left off: ${esc(t.progress)}` : '',
  ].filter(Boolean).join(' · ');
  return `<li class="dl-row${done ? ' is-done' : ''}">
    ${tickHTML(t, 'dl-check')}
    <button type="button" class="dl-main" data-action="${done ? 'edit-task' : 'start-task'}" data-id="${t.id}" data-from="row">
      <span class="dl-time">${r.start ? t12(r.start) : ''}</span>
      <span class="dl-title">${starMark(t)}${esc(t.title)}</span>
      ${meta ? `<span class="dl-meta">${meta}</span>` : ''}
    </button>
    ${goalOvalHTML(t)}
    ${done ? '<span></span>' : `<button type="button" class="dl-more" data-action="edit-task" data-id="${t.id}" aria-label="Open: ${esc(t.title)}">${ICON.more}</button>`}
  </li>`;
}

// The one thing on top: its name, the first small step, and one button.
function nextCardHTML(t, key) {
  const start = timeOn(t, key);
  const day = state.days[key];
  const index = day && day.plan ? day.plan.blocks.findIndex((b) => b.taskIds.includes(t.id)) : -1;
  const askHow = index >= 0 && nowMinutes() >= R.toMinutes(day.plan.blocks[index].start) && !(day.reviewed || {})[t.id];
  const st = todayStatus(t, key);
  const when = [start ? t12(start) : '', R.formatMinutes(t.minutes || 0), st.word === 'To do' ? '' : esc(st.word)].filter(Boolean).join(' · ');
  return `<section class="next" aria-label="Next">
    <h2 class="next-title"><button type="button" class="next-name" data-action="edit-task" data-id="${t.id}">${starMark(t)}${esc(t.title)}</button></h2>
    <p class="next-step">${esc(firstMinute(t))}</p>
    ${t.progress ? `<p class="next-left">Left off: ${esc(t.progress)}</p>` : ''}
    <div class="next-actions">
      <button type="button" class="next-go" data-action="start-task" data-id="${t.id}" data-from="next">Start 1 minute</button>
      <button type="button" class="next-done" data-action="complete-task" data-id="${t.id}">Done</button>
    </div>
    <div class="next-foot">
      <span class="next-when">${when}</span>${goalOvalHTML(t)}
      ${askHow ? `<button type="button" class="next-link" data-action="review" data-block="${index}">How did it go?</button>` : ''}
    </div>
  </section>`;
}

// With no open task left: say so only if something was done, and never hide a meeting still ahead.
function doneWordHTML(rows) {
  if (!rows.some((r) => r.kind === 'task' && r.done)) return '';
  const meeting = rows.some((r) => r.kind === 'event' && (r.item.cal ? r.item.cal.task : r.item.meeting)?.status === 'open');
  return `<div class="today-quiet"><p>${meeting ? 'Your tasks are done. A meeting is still ahead.' : 'All done for today.'}</p></div>`;
}

// All-day events have no hour: one quiet line above the list.
function allDayHTML(key) {
  const names = ((G.isConfigured() && G.cachedDay(key)) || []).filter((e) => e.allDay).map((e) => esc(e.title));
  return names.length ? `<p class="today-allday">All day: ${names.slice(0, 2).join(', ')}${names.length > 2 ? ` and ${names.length - 2} more` : ''}</p>` : '';
}

// The hours Today's calendar shows: 7 AM to 9 PM, wider if something on the day is earlier or later.
function dayHours(key) {
  const items = [...ioItems(key), ...((G.isConfigured() && G.cachedDay(key)) ? googleItems(key, G.cachedDay(key)) : [])];
  const first = Math.min(7 * 60, ...items.map((i) => i.start));
  const last = Math.max(21 * 60, ...items.map((i) => i.start + i.minutes));
  return { startHour: Math.max(0, Math.floor(first / 60)), endHour: Math.min(24, Math.ceil(last / 60)) };
}

function renderToday() {
  const key = todayKey();
  if (state.days[key]) ensureTimes(key);
  const day = state.days[key];
  // top: the proposal or the band. rest: the day's list and the add line, with the day's calendar beside it.
  const page = (top, rest) => `<div class="today">${planNavHTML('today')}<h1 class="today-date">${esc(longDay(key))}</h1>${top}
    <div class="today-body"><div class="today-main">${rest}</div>
    <section class="today-cal" aria-label="Your day">${calendarBlockHTML('cal-today', key, { nowLine: true, px: 44, plain: true, ...dayHours(key) })}</section></div></div>`;
  const listHTML = (rows) => `${allDayHTML(key)}${rows.length ? `<ul class="dayline" id="day-list">${rows.map((r) => dayRowHTML(r, key)).join('')}</ul>` : ''}`;

  const onlyCalendar = day && !day.set && day.taskIds.every((id) => task(id)?.eventRef);
  const evening = new Date().getHours() >= 20;
  if ((!day || !day.taskIds.length) && evening) {
    return page('<div class="today-quiet"><p>Evening. Plan tomorrow instead.</p><button class="btn btn-dark" data-action="go-plan-tomorrow">Plan tomorrow</button></div>',
      `${listHTML(todayRows(key))}${captureHTML()}`);
  }
  if (!day || !day.taskIds.length || (onlyCalendar && proposalHTML(key))) {
    // No plan yet: the proposal is the first thing to see in the morning.
    const proposal = proposalHTML(key);
    const inProposal = proposal ? proposalFor(key).calendar : [];
    return page(proposal || '<div class="today-quiet"><p>Nothing planned yet. Add a task and it shows up here.</p></div>',
      `${listHTML(todayRows(key, inProposal))}${captureHTML()}`);
  }

  const rows = todayRows(key);
  const next = rows.find((r) => r.next);
  const notes = `${!day.set && G.isConfigured() ? `<div class="today-note"><span>Not in Google Calendar yet.</span><button class="btn btn-small" data-action="set-plan" data-day="${key}">Send it</button></div>` : ''}
  ${day.set && day.planStale && G.isConfigured() ? `<div class="today-note"><span>Your plan changed.</span><button class="btn btn-small" data-action="set-plan" data-day="${key}">Update Google Calendar</button></div>` : ''}`;
  return page(`${notes}${proposalHTML(key)}${next ? nextCardHTML(next.item, key) : doneWordHTML(rows)}`,
    `${listHTML(rows.filter((r) => !r.next))}${captureHTML()}`);
}

// ----- the morning question (v2.6): one question, never a list of old work -----

// Shown once, on the first open of each day. It never shows tasks, counts or dates.
// The return is still kept (quietly, or as a real change after days away) so a gentle day stays small.
function maybeWelcome() {
  const today = todayKey();
  if (state.lastOpenDate === today) { if (ui.morningDue === today) maybeMorning(); return; }
  const last = R.lastActiveDay(today, { lastOpen: state.lastOpenDate, days: state.days, log: state.log });
  state.lastOpenDate = today;
  if (last) {
    const gap = R.daysUntil(today, last);
    state.returns = state.returns || [];
    state.returns.push({ date: today, lastActive: last, gapDays: gap, hour: new Date().getHours(), noted: false, ticked: 0, plannedAfter: false });
    save(state, { quiet: gap < S().gentleGapDays });
  } else save(state, { quiet: true });
  ui.morningDue = today; // asked once, at the first open; a night open keeps it waiting in this window until 5 AM
  maybeMorning();
}

// The question itself: once a day (answered on any device counts), only between 5 AM and 9 PM,
// never over another window, and not on a brand-new start (no goals of his own, no tasks).
function maybeMorning() {
  const today = todayKey();
  const h = new Date().getHours();
  if (ui.morningDue !== today || ui.morning || modal.open || h < 5 || h >= 21) return;
  ui.morningDue = null;
  if ((state.moments || []).some((m) => m.kind === 'morning' && m.at && R.toDateKey(new Date(m.at)) === today)) return;
  if (!state.tasks.length && !state.goals.some((g) => g.id !== 'life')) return;
  ui.morning = { id: newId(), at: new Date().toISOString() };
  openModal(morningHTML());
}

function morningHTML() {
  const h = new Date().getHours();
  const hello = h < 12 ? 'Good morning.' : 'Good afternoon.';
  return `
  <div class="modal welcome morning" data-form="morning">
    <div class="modal-head"><h2 id="modal-title">${hello}</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="morning-close" aria-label="Close">✕</button></div>
    <p class="morning-q">Want me to help you review your calendar today, or see how your plan is going?</p>
    <div class="modal-foot morning-foot">
      <button type="button" class="btn-link" data-action="morning-close">Not now</button>
      <button type="button" class="btn" data-action="morning-plan">How my plan is going</button>
      <button type="button" class="btn btn-dark" data-action="morning-calendar">Review today</button>
    </div>
  </div>`;
}

// What he chose is kept for the self-test (a quiet moment, synced like the others).
function closeMorning(chose) {
  const m = ui.morning;
  ui.morning = null;
  if (m) {
    state.moments = state.moments || [];
    state.moments.push({ id: m.id, at: m.at, upd: new Date().toISOString(), kind: 'morning', chose });
    save(state, { quiet: true });
  }
  if (modal.open) closeModal();
  if (chose === 'calendar') { if (location.hash === '#today') render(); else location.hash = '#today'; return; }
  if (chose === 'plan') {
    if (currentTab() === 'goals') { render(); document.querySelector('.lp-goals')?.scrollIntoView({ block: 'start' }); }
    else location.hash = '#goals';
    return;
  }
  renderWhenFree();
}

// ----- calendar -----

function weekStart(key) {
  const dow = (R.parseDateKey(key).getDay() + 6) % 7; // Monday = 0
  return R.addDays(key, -dow);
}

function renderCalendar() {
  const phone = window.matchMedia('(max-width: 760px)').matches;
  const anchor = ui.calDay || todayKey();
  const days = phone ? [anchor] : Array.from({ length: 7 }, (_, i) => R.addDays(weekStart(anchor), i));
  const opts = { startHour: 7, endHour: 23, px: phone ? 44 : 40 };
  const tKey = todayKey();
  const dayItemsFor = (key) => {
    const cached = G.isConfigured() ? G.cachedDay(key) : null;
    return [...ioItems(key), ...(cached ? googleItems(key, cached) : [])];
  };
  const cols = days.map((key) => `
    <div class="cal-col">
      <div class="cal-day ${key === tKey ? 'is-today' : ''}"><span>${esc(fmtDay(key, { weekday: 'short' }))}</span><strong>${R.parseDateKey(key).getDate()}</strong></div>
      <div id="calcol-${key}">${gridHTML(dayItemsFor(key), { ...opts, nowLine: key === tKey })}</div>
    </div>`).join('');
  // Once Google is connected, its events are added to each day in their own colors.
  if (G.isConnected()) {
    afterRender.push(() => days.forEach(async (key) => {
      try {
        const list = await G.eventsForDay(key);
        const el = document.getElementById(`calcol-${key}`);
        if (el) el.innerHTML = gridHTML([...ioItems(key), ...googleItems(key, list)], { ...opts, nowLine: key === tKey });
      } catch { /* sign-in expired; the button above reconnects */ }
    }));
  }
  const googleBar = !G.isConfigured() ? ''
    : G.isConnected() ? `<span class="chip chip-done">Connected${G.connectedName() ? ': ' + esc(G.connectedName()) : ''}</span>`
    : '<button class="btn" data-action="connect-google">Connect Google</button>';
  const range = phone ? longDay(anchor) : `${fmtDay(days[0], { month: 'short', day: 'numeric' })} to ${fmtDay(days[6], { month: 'short', day: 'numeric' })}`;
  return `
  <section class="page-head">
    <div><div class="date-line">${esc(range)}</div><h1>Calendar</h1>
      <div class="sub">Tap an event to star it or mark it done.</div></div>
    <div style="display:flex; gap:8px; flex-wrap:wrap; align-items:center">
      ${googleBar}
      <button class="btn" data-action="cal-move" data-step="${phone ? -1 : -7}" aria-label="Previous">‹</button>
      <button class="btn" data-action="cal-today">Today</button>
      <button class="btn" data-action="cal-move" data-step="${phone ? 1 : 7}" aria-label="Next">›</button>
      <button class="btn btn-dark" data-action="new-event">+ Event</button>
    </div>
  </section>
  <div class="card card-pad">
    ${calendarLegendHTML()}
    <div class="cal-week">
      <div class="cal-hours"><div class="cal-day spacer"></div>${hoursHTML(opts)}</div>
      ${cols}
    </div>
  </div>
  ${state.events.length === 0 && !G.isConfigured() ? '<div class="note note-info" style="margin-top:14px">Add your classes and meetings with <strong>+ Event</strong>, or connect Google Calendar in Settings.</div>' : ''}`;
}

function eventFormHTML(e, dateKey) {
  const draft = e || { date: dateKey || todayKey(), start: '09:00', minutes: 60, mode: 'in_person', commute: false, repeat: 'none' };
  const end = R.toHHMM(R.toMinutes(draft.start) + draft.minutes);
  const where = draft.mode === 'online' ? 'online' : draft.commute ? 'commute' : 'nearby';
  const pressed = (v) => `aria-pressed="${v === where}"`;
  return `
  <form class="modal" data-form="event" data-id="${e ? e.id : ''}" novalidate>
    <div class="modal-head"><h2 id="modal-title">${e ? 'Edit event' : 'New event'}</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="errors" hidden></div>
    <div class="field"><label for="e-title">What is it?</label>
      <input class="input" id="e-title" name="title" value="${esc(draft.title || '')}" placeholder="Meeting with professor"></div>
    <div class="row">
      <div class="field"><label for="e-date">Day</label><input class="input" type="date" id="e-date" name="date" value="${esc(draft.date)}"></div>
      <div class="field"><span class="field-label">Starts</span>${timePickerHTML('start', draft.start, { id: 'e-start' })}</div>
      <div class="field"><span class="field-label">Ends</span>${timePickerHTML('end', end, { id: 'e-end' })}</div>
    </div>
    <div class="field"><span class="field-label">Where</span>
      <div class="pills" data-group="where">
        <button type="button" data-value="online" ${pressed('online')}>Online</button>
        <button type="button" data-value="nearby" ${pressed('nearby')}>In person, nearby</button>
        <button type="button" data-value="commute" ${pressed('commute')}>Requires commuting (+${S().commuteMinutes} min before)</button>
      </div></div>
    <label style="display:flex; gap:10px; align-items:center; font-size:14px; min-height:44px">
      <input type="checkbox" name="repeat" ${draft.repeat === 'weekly' ? 'checked' : ''} style="width:20px; height:20px"> Repeats every week (for classes)
    </label>
    <div class="modal-foot">
      ${e ? '<button type="button" class="btn" data-action="delete-event" style="margin-right:auto; color: var(--error)">Delete</button>' : ''}
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">Save event</button>
    </div>
  </form>`;
}

// ----- talking: say anything, it is kept as a note -----
// Talk never turns into tasks on its own. Say "task" before something to add it,
// and with a Claude key you may also get up to 3 suggestions, unticked.

const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
let recognizer = null;
let talkDraft = null; // { note, named: [...], suggested: [...], after, prefix }

const MIC_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="2" width="6" height="12" rx="3"></rect><path d="M5 10a7 7 0 0 0 14 0M12 17v5"></path></svg>';

function talkFieldHTML(prefix, label, placeholder, height = 140) {
  return `
    <div class="field">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap">
        <label for="${prefix}-text" class="field-label">${label}</label>
        ${SpeechRec ? `<div style="display:flex; gap:6px; align-items:center">
          <label class="visually-hidden" for="${prefix}-lang">Language</label>
          <select class="input" id="${prefix}-lang" style="min-height:40px; width:auto; padding:6px 10px"><option value="en-US">English</option><option value="es-PE" ${voiceLang() === 'es-PE' ? 'selected' : ''}>Español</option></select>
          <button type="button" class="btn btn-small mic" data-action="mic" data-target="${prefix}-text" data-lang="${prefix}-lang" aria-pressed="false">${MIC_ICON}<span>Start talking</span></button></div>` : ''}
      </div>
      <textarea class="input" id="${prefix}-text" style="min-height:${height}px" placeholder="${placeholder}"></textarea>
      <span class="hint">Saved as a note, nothing else. Want a task? Say <strong>"task"</strong> and then the task, for example: <em>task: email the professor</em>.${AI.hasKey() ? ' Claude may also suggest up to 3, and you choose.' : ''}</span>
    </div>`;
}

function talkHTML() {
  return `
  <div class="modal" data-form="talk">
    <div class="modal-head"><h2 id="modal-title">Talk it out</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    ${talkFieldHTML('talk', 'Say or type whatever is on your mind', 'Letting off steam is fine. Task: book the dentist...', 160)}
    <div class="modal-foot">
      <span class="hint talk-status" style="margin-right:auto"></span>
      <button type="button" class="btn btn-dark" data-action="talk-save">Save</button>
    </div>
  </div>`;
}

const LANG_KEY = 'personal-io:voice-lang';
function voiceLang() { try { return localStorage.getItem(LANG_KEY) || 'en-US'; } catch { return 'en-US'; } }
function setVoiceLang(v) { try { localStorage.setItem(LANG_KEY, v); } catch { /* storage blocked */ } }

function stopMic() {
  if (recognizer) { recognizer.onend = null; recognizer.stop(); recognizer = null; }
  document.querySelectorAll('[data-action="mic"][aria-pressed="true"]').forEach((btn) => {
    btn.setAttribute('aria-pressed', 'false');
    const label = btn.querySelector('span');
    if (label) label.textContent = 'Start talking';
  });
}

function toggleMic(btn) {
  if (recognizer) { stopMic(); return; }
  const box = document.getElementById(btn.dataset.target);
  if (!box) return;
  const single = btn.dataset.single === '1'; // one short line, like a task name
  const langSel = btn.dataset.lang ? document.getElementById(btn.dataset.lang) : null;
  const lang = langSel ? langSel.value : voiceLang();
  if (langSel) setVoiceLang(lang);
  let committed = box.value ? box.value.trim() + ' ' : '';
  recognizer = new SpeechRec();
  recognizer.lang = lang;
  recognizer.continuous = !single;
  recognizer.interimResults = true;
  recognizer.onresult = (ev) => {
    let interim = '';
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const piece = ev.results[i][0].transcript;
      if (ev.results[i].isFinal) committed += piece.trim() + (single ? ' ' : '. ');
      else interim += piece;
    }
    box.value = (committed + interim).replace(/\s+$/, single ? '' : ' ');
    if (box.id === 'st-text') keepStoryDraft(); // a spoken story survives any redraw (v2.7)
  };
  recognizer.onerror = (ev) => { toast(ev.error === 'not-allowed' ? 'Microphone permission was blocked.' : 'Voice stopped. You can keep typing.'); stopMic(); };
  recognizer.onend = () => {
    stopMic();
    if (single && box.value.trim()) {
      box.value = box.value.trim().replace(/[.]$/, '');
      box.focus();
      toast('Check it, then press Enter.');
    }
  };
  recognizer.start();
  btn.setAttribute('aria-pressed', 'true');
  const label = btn.querySelector('span');
  if (label) label.textContent = 'Stop';
}

// Saves the note, finds tasks you named, asks Claude for (at most 3) suggestions, then shows a short review.
// Opens the review, unless you moved on to something else while waiting: then a toast offers it.
function showTalkReview(origin) {
  if (origin && !origin.isConnected && modal.open) {
    toast('Your note had possible tasks.', { label: 'Review', data: { action: 'talk-review-open' } });
    return;
  }
  openModal(talkReviewHTML());
}

async function handleTalk(text, { about = null, source = 'talk', button = null, prefix = '', after = () => {} } = {}) {
  const origin = modal.querySelector('.modal');
  stopMic();
  state.journal = state.journal || [];
  state.journal.push({ id: newId(), date: todayKey(), about, text, source, at: new Date().toISOString() });
  save(state);
  const open = R.openTasks(state.tasks);
  const fallbackGoal = goal(ui.lastGoal) ? ui.lastGoal : 'life';
  let named = R.explicitTasks(text).map((title) => ({ title, goalId: fallbackGoal, priority: 'nice', minutes: 30, pick: true }));
  let suggested = [];
  let aiNote = '';
  if (AI.hasKey()) {
    if (button) { button.disabled = true; button.textContent = 'Reading your note...'; }
    try {
      const out = await AI.talkSuggestions(text, state.goals, open.map((t) => t.title), named.map((n) => n.title));
      named = named.map((n) => ({ ...n, goalId: out.namedGoals[n.title.toLowerCase()] || n.goalId }));
      suggested = out.suggestions
        .filter((s) => !R.sameTitle(s.title, open) && !named.some((n) => R.normalTitle(n.title) === R.normalTitle(s.title)))
        .map((s) => ({ ...s, priority: 'nice', pick: false }));
    } catch (err) { aiNote = err.message; }
  }
  named.forEach((n) => { n.taken = !!R.sameTitle(n.title, open); if (n.taken) n.pick = false; });
  if (!named.length && !suggested.length) {
    if (!origin || origin.isConnected) closeModal();
    after();
    render();
    toast(`${prefix}Note saved.${aiNote ? ` (${aiNote})` : ''}`);
    return;
  }
  talkDraft = { named, suggested, after, prefix };
  showTalkReview(origin);
}

function talkRowHTML(t, i, kind) {
  const goalSel = `<select class="input" data-talk="goal" aria-label="Goal">${state.goals.map((g) => `<option value="${g.id}" ${g.id === t.goalId ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select>`;
  const on = R.isImportant(t);
  const prioSel = `<label class="check-row"><input type="checkbox" data-talk="important" ${on ? 'checked' : ''}> ★ Important</label>`;
  return `<div class="talk-row" data-kind="${kind}" data-index="${i}">
    <label class="check-row"><input type="checkbox" data-talk="pick" ${t.pick ? 'checked' : ''} ${t.taken ? 'disabled' : ''}> <span class="item-title">${esc(t.title)}</span></label>
    ${t.from ? `<span class="hint">From the email: ${esc(t.from)}</span>` : ''}
    ${t.taken ? '<span class="hint">Already in your tasks.</span>' : `<div class="talk-pickers">${prioSel}${goalSel}</div>`}
  </div>`;
}

function talkReviewHTML() {
  const { named, suggested } = talkDraft;
  return `
  <div class="modal" data-form="talk-review">
    <div class="modal-head"><h2 id="modal-title">${esc(talkDraft.heading || 'Your note is saved')}</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="talk-skip" aria-label="Close">✕</button></div>
    ${named.length ? `<div class="talk-group"><strong>Tasks you named</strong>${named.map((t, i) => talkRowHTML(t, i, 'named')).join('')}</div>` : ''}
    ${suggested.length ? `<div class="talk-group"><strong>${esc(talkDraft.suggestLabel || 'Claude noticed these. Tick only what matters.')}</strong>${suggested.map((t, i) => talkRowHTML(t, i, 'suggested')).join('')}</div>` : ''}
    <div class="form-errors" role="alert" hidden></div>
    <div class="modal-foot">
      <button type="button" class="btn-link" data-action="talk-skip">${talkDraft.heading ? 'Add none' : 'Just keep the note'}</button>
      <button type="button" class="btn btn-dark" data-action="talk-add">Add selected</button>
    </div>
  </div>`;
}

function readTalkReview() {
  modal.querySelectorAll('.talk-row').forEach((row) => {
    const t = talkDraft[row.dataset.kind][Number(row.dataset.index)];
    t.pick = !!row.querySelector('[data-talk="pick"]')?.checked;
    const imp = row.querySelector('[data-talk="important"]');
    if (imp) t.important = imp.checked;
    t.goalId = row.querySelector('[data-talk="goal"]')?.value || t.goalId;
  });
  return [...talkDraft.named, ...talkDraft.suggested].filter((t) => t.pick && !t.taken);
}

function addTalkTasks() {
  const picks = readTalkReview();
  const box = modal.querySelector('.form-errors');
  if (!picks.length) { box.hidden = false; box.textContent = `Nothing ticked. Tick a task, or choose "${talkDraft.heading ? 'Add none' : 'Just keep the note'}".`; return; }
  const nowIso = new Date().toISOString();
  const fresh = [];
  const problems = [];
  picks.forEach((p) => {
    const said = R.parseDeadline(p.title, todayKey());
    const t = {
      id: newId(), status: 'open', createdAt: nowIso, lastTouchedAt: nowIso, pushCount: 0,
      title: said.title, goalId: p.goalId, goalBy: null, important: R.isImportant(p), deadline: said.deadline,
      minutes: p.minutes || 30, firstSteps: R.templateSteps(p.title, 'everywhere'), firstStep: '', stepsBy: 'template', place: 'everywhere',
      destination: '', fixedDate: '', fixedTime: null, needs: [], source: p.source || 'talk', computer: true,
    };
    Object.assign(t, R.levelFields(t, todayKey(), S()));
    R.validateTask(t, [...state.tasks, ...fresh], todayKey(), S()).forEach((msg) => problems.push(`${p.title}: ${msg}`));
    fresh.push(t);
  });
  if (problems.length) { box.hidden = false; box.innerHTML = problems.map(esc).join('<br>'); return; }
  state.tasks.push(...fresh);
  ui.lastGoal = fresh[fresh.length - 1].goalId;
  const { after, prefix, heading } = talkDraft;
  talkDraft = null;
  closeModal();
  after();
  persist([`${prefix}${heading ? '' : 'Note saved. '}${fresh.length} task${fresh.length === 1 ? '' : 's'} added.`]);
}

// ----- start screen: one step at a time, one minute each -----

let starter = null; // { taskId, steps, i, left, timer }

const PIC_KEY = 'personal-io:start-pic';
function startPic() { try { return localStorage.getItem(PIC_KEY) || ''; } catch { return ''; } }

// Your own picture if you added one in Settings; otherwise the drawn cat.
function starterPicture(mood) {
  const pic = startPic();
  return pic ? `<img class="cat cat-photo" src="${pic}" alt="Your start picture">` : catSVG(mood);
}

// The cat is calm while you start and happy once you have. It is never sad: starting is not a test.
function catSVG(mood) {
  const mouth = mood === 'happy' ? 'M84 130 q8 12 16 0 q8 12 16 0' : 'M86 132 q14 10 28 0';
  const blush = '<ellipse cx="52" cy="122" rx="10" ry="6" fill="#F4A9B8" opacity=".7"/><ellipse cx="148" cy="122" rx="10" ry="6" fill="#F4A9B8" opacity=".7"/>';
  const eye = (cx) => `<ellipse cx="${cx}" cy="96" rx="21" ry="25" fill="#33372F"/><circle cx="${cx + 7}" cy="85" r="8" fill="#fff"/><circle cx="${cx - 7}" cy="106" r="4" fill="#fff"/>`;
  const label = mood === 'happy' ? 'The cat is happy' : 'A calm cat, here with you';
  return `<svg class="cat" viewBox="0 0 200 180" width="170" height="153" role="img" aria-label="${label}">
    <path d="M42 74 L50 16 L86 50 Z" fill="#DDD9CE" stroke="#33372F" stroke-width="4" stroke-linejoin="round"/>
    <path d="M158 74 L150 16 L114 50 Z" fill="#DDD9CE" stroke="#33372F" stroke-width="4" stroke-linejoin="round"/>
    <path d="M52 56 L54 30 L72 48 Z M148 56 L146 30 L128 48 Z" fill="#F4A9B8"/>
    <ellipse cx="100" cy="104" rx="72" ry="62" fill="#DDD9CE" stroke="#33372F" stroke-width="4"/>
    ${eye(70)}${eye(130)}${blush}
    <path d="M94 120 l6 6 l6 -6 z" fill="#E58FA0" stroke="#33372F" stroke-width="2" stroke-linejoin="round"/>
    <path d="${mouth}" fill="none" stroke="#33372F" stroke-width="4" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M30 118 l30 4 M28 132 l32 -2 M170 118 l-30 4 M172 132 l-32 -2" stroke="#33372F" stroke-width="2.5" stroke-linecap="round"/>
  </svg>`;
}

// The tasks in the same deep work block, so the last screen can show the whole plan.
function blockPlanFor(t) {
  const key = todayKey();
  const day = state.days[key];
  if (!day || !day.taskIds.includes(t.id)) return null;
  const from = timeOn(t, key) || '00:00';
  const tasks = sortedDayTasks(key).filter((x) => (timeOn(x, key) || '99') >= from);
  return tasks.length ? { tasks } : null;
}

function starterHTML() {
  const t = task(starter.taskId);
  const n = starter.steps.length;
  if (starter.i >= n) {
    const plan = blockPlanFor(t);
    const rows = plan
      ? plan.tasks.map((x) => `<li class="${x.status === 'done' ? 'is-done' : ''}"><span class="mono">${timeOn(x, todayKey()) ? t12(timeOn(x, todayKey())) : ''}</span> ${markHTML(x.priority)} ${esc(x.title)}</li>`).join('')
      : (t.needs || []).map((x) => `<li>${esc(x.text)}</li>`).join('');
    return `
    <div class="modal starter" data-form="starter">
      ${starterPicture('happy')}
      <div class="starter-text" id="modal-title">You started. That was the hard part.</div>
      <div class="starter-task">${esc(t.title)}</div>
      ${rows ? `<div class="starter-plan"><strong>${plan ? 'The rest of today' : 'To get it done'}</strong><ul>${rows}</ul></div>` : ''}
      <div class="modal-foot" style="justify-content:center"><button type="button" class="btn btn-dark" data-action="starter-close">Keep going</button></div>
    </div>`;
  }
  const mood = 'ok';
  const pct = Math.round(((60 - starter.left) / 60) * 100);
  return `
  <div class="modal starter" data-form="starter">
    <div class="modal-head" style="justify-content:flex-end"><button type="button" class="btn btn-ghost icon-btn" data-action="starter-close" aria-label="Close">✕</button></div>
    ${starterPicture(mood)}
    <div class="starter-text" id="modal-title">${esc(starter.steps[starter.i])}</div>
    <div class="starter-task">${esc(t.title)}${n > 1 ? ` · step ${starter.i + 1} of ${n}` : ''}</div>
    <div class="starter-timer" role="timer" aria-live="off"><div class="prog"><div style="width:${pct}%"></div></div><span class="starter-left">${starter.left ? '' : 'One minute in. Ready for the next one?'}</span></div>
    <div class="modal-foot" style="justify-content:center">
      <button type="button" class="btn btn-dark btn-big" data-action="starter-next">${starter.i + 1 < n ? 'Done, next step' : 'Done, I started'}</button>
    </div>
  </div>`;
}

function stopStarterTimer() { if (starter && starter.timer) { clearInterval(starter.timer); starter.timer = null; } }

function showStarterStep() {
  stopStarterTimer();
  starter.left = 60;
  openModal(starterHTML());
  if (starter.i >= starter.steps.length) return;
  starter.timer = setInterval(() => {
    if (!starter || !modal.querySelector('[data-form="starter"]')) { stopStarterTimer(); return; }
    starter.left = Math.max(0, starter.left - 1);
    const left = modal.querySelector('.starter-left');
    const bar = modal.querySelector('.starter-timer .prog > div');
    if (left) left.textContent = starter.left ? '' : 'One minute in. Ready for the next one?';
    if (bar) bar.style.width = `${Math.round(((60 - starter.left) / 60) * 100)}%`;
    if (!starter.left) stopStarterTimer();
  }, 1000);
}

let openedAt = Date.now(); // when the app was last opened or brought back to the front

function openStarter(t, { auto = false, from = null } = {}) {
  if (!t) return;
  if (R.activeBreak(state.moments)) finishBreak('start'); // starting means the break is over
  Play.leave(); // and a game on screen stops counting minutes
  // Kept for the self-test (see CLAUDE.md): which screen the start came from, and how many seconds
  // after opening the app. It only counts as a start once he taps that he began (see starter-next).
  // An automatic start is housekeeping (quiet); maybeAutoStart saves it.
  const m = addMoment({ kind: 'start', v: 2, taskId: t.id, auto, from: auto ? 'auto' : from, sinceOpen: Math.round((Date.now() - openedAt) / 1000) });
  if (!auto) save(state);
  const steps = stepsOf(t).length ? stepsOf(t) : R.templateSteps(t.title, t.place, t.computer !== false);
  stopStarterTimer();
  starter = { taskId: t.id, steps, i: 0, left: 60, timer: null, momentId: m.id, moment: { ...m } };
  showStarterStep();
}

// ----- the Follower: one agent that watches the whole day (rules in rules.js, no AI) -----
// It counts the time in each section while the app is on screen, keeps one "visit" record per sitting,
// and says one kind line when planning goes on without a start. The games ask it how to play.

const follow = { section: null, last: 0, sitMs: 0, sinceStartMs: 0, said: false, lastInput: 0 };

['pointerdown', 'keydown'].forEach((ev) => document.addEventListener(ev, () => { follow.lastInput = Date.now(); }, { capture: true, passive: true }));

function followTick(section = follow.section) {
  const now = Date.now();
  const visible = document.visibilityState === 'visible';
  if (follow.section && follow.last) {
    const delta = Math.min(Math.max(now - follow.last, 0), 90000); // a sleeping phone does not count
    if (visible || delta < 2000) {
      follow.sitMs += delta;
      // Life Planning is the home page now: a tab left open there is not planning. Count it only within 2 min of a tap or key.
      // Answering the strengths questions or telling a story is not over-planning (v2.7).
      if ((follow.section !== 'life' || now - follow.lastInput < 120000) && !DIRECTION_TABS.includes(currentTab())) follow.sinceStartMs += delta;
    }
  }
  follow.last = now;
  Play.tick();
  if (section !== follow.section) {
    endVisit();
    if (follow.section === 'play') Play.leave({ home: true });
    follow.section = section;
    follow.sitMs = 0; follow.sinceStartMs = 0; follow.said = false;
    return;
  }
  // Never while he types, while a window is open, or during a planned break.
  if (!visible || follow.said || userBusy() || R.activeBreak(state.moments)) return;
  const which = R.planLine(follow.section, follow.sinceStartMs / 60000);
  const t = which ? nextTask() : null;
  if (!which || !t) return;
  follow.said = true;
  const m = addMoment({ kind: 'nudge', which, did: null });
  save(state, { quiet: true });
  toast('You have planned enough. Start the first thing?', { label: 'Start 1 minute', data: { action: 'follow-start', id: t.id, nudge: m.id } }, 20000);
}

// One record per sitting of a minute or more: which section and how long. Housekeeping (a quiet save).
function endVisit() {
  if (!follow.section || follow.sitMs < 60000) return;
  addMoment({ kind: 'visit', section: follow.section, minutes: Math.round(follow.sitMs / 60000) });
  save(state, { quiet: true });
}

// What the games need to know about the day: is something close, is something late, how much play so far.
function playInput() {
  const key = todayKey();
  const now = nowMinutes();
  const day = state.days[key];
  const planned = day ? sortedDayTasks(key).filter((t) => t.status === 'open' && !t.eventRef) : [];
  const starts = [
    ...calendarItems(key).filter((c) => !c.commute).map((c) => R.toMinutes(c.start)),
    ...planned.map((t) => timeOn(t, key)).filter(Boolean).map(R.toMinutes),
  ].filter((m) => m >= now).sort((a, b) => a - b);
  const inMeeting = calendarItems(key).some((c) => !c.commute && R.toMinutes(c.start) <= now && now < R.toMinutes(c.start) + (c.minutes || 0));
  const lateOpen = planned.some((t) => { const at = timeOn(t, key); return at && R.toMinutes(at) <= now; });
  const dueNoPlan = !planned.length && !gentleOn(key) && state.tasks.some((t) => t.status === 'open' && !t.eventRef && t.deadline && t.deadline <= key);
  return { nowMin: now, nextStartMin: starts.length ? starts[0] : null, inMeeting, lateOpen, dueNoPlan, playedMin: R.playMinutes(state.moments, key) };
}

// "Done, I started": this is the real start. Saved once, with the minutes after the planned time.
function markBegan() {
  if (!starter) return;
  let m = momentById(starter.momentId);
  if (!m && starter.moment) { // a newer copy from the other device replaced the data: put the start back
    m = { ...starter.moment };
    state.moments = state.moments || [];
    state.moments.push(m);
  }
  if (!m || m.began) return;
  m.began = new Date().toISOString();
  const delay = R.startDelay(timeOn(task(m.taskId) || {}, todayKey()), m.began);
  if (delay !== null) m.delay = delay;
  touch(m);
  save(state);
  follow.said = true; // work started: no planning line for the rest of this sitting
}

// When a deep work block begins, the start screen opens by itself (once per block).
function maybeAutoStart() {
  if (R.activeBreak(state.moments)) return; // on a break: the back window comes first
  const lastBreak = [...(state.moments || [])].reverse().find((m) => m.kind === 'break');
  if (lastBreak && lastBreak.back === 'not_now' && Date.now() - Date.parse(lastBreak.backAt) < 15 * 60000) return; // he said not now
  const { current } = currentAndNext();
  if (!current || current.type !== 'block' || nowMinutes() - current.start > 10) return;
  const day = getDay(todayKey());
  day.startShown = day.startShown || {};
  const blockKey = current.block.start;
  if (day.startShown[blockKey]) return;
  const t = current.block.taskIds.map(task).find((x) => x && x.status === 'open');
  if (!t) return;
  const first = (stepsOf(t)[0] || R.templateSteps(t.title, t.place, t.computer !== false)[0]);
  let shown = false;
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted') {
    try { new Notification('First step (1 min)', { body: `${first}\nFor: ${t.title}`, tag: 'personal-io-start' }); shown = true; } catch { /* not allowed here */ }
  }
  if (!modal.open) { openStarter(t, { auto: true }); shown = true; }
  if (!shown) return; // something else is open; try again next minute
  day.startShown[blockKey] = true;
  save(state, { quiet: true });
}

// ----- Pause: when you are stuck, or want a break that ends on time -----
// Scripted words from R.PAUSE (no Claude needed). Every answer ends in one small action.

let pause = null; // { feeling, momentId, view: 'pick' | 'answer' | 'break', worrySaved }
let breakTimer = null;

function addMoment(m) {
  state.moments = state.moments || [];
  const x = { id: newId(), at: new Date().toISOString(), ...m };
  state.moments.push(x);
  return x;
}
function momentById(id) { return (state.moments || []).find((m) => m.id === id) || null; }
function touch(m) { m.upd = new Date().toISOString(); return m; }

// What to do next: the first open task in today's plan, else the one small thing. Never a meeting.
function nextTask() {
  const key = todayKey();
  if (state.days[key]) {
    const planned = sortedDayTasks(key).find((t) => t.status === 'open' && !t.eventRef);
    if (planned) return planned;
  }
  return R.gentlePick(state.tasks.filter((t) => !t.eventRef), state.goals, key);
}

function firstMinute(t) { return stepsOf(t)[0] || R.templateSteps(t.title, t.place, t.computer !== false)[0]; }

function stepOfferHTML() {
  const t = nextTask();
  if (!t) return '<div class="welcome-box"><span>Nothing waiting. Enjoy the free time.</span></div>';
  return `<div class="welcome-box welcome-next"><span class="eyebrow">One minute on</span>
    <strong>${esc(t.title)}</strong><span>First minute: ${esc(firstMinute(t))}</span>
    <div><button type="button" class="btn btn-dark" data-action="pause-step" data-id="${t.id}">Start 1 minute</button></div></div>`;
}

function pauseHTML() {
  const close = '<button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button>';
  if (pause.view === 'break') {
    const ring = G.isConfigured() && G.isConnected() ? 'Your phone will ring at the end (Google Calendar).' : 'Keep the app open and it will call you back.';
    return `
  <div class="modal pause" data-form="pause">
    <div class="modal-head"><h2 id="modal-title">A break with an end</h2>${close}</div>
    <div class="field"><span class="field-label">What for? (optional)</span>
      <div class="pills" data-group="break-what">${R.BREAK_KINDS.map((k) => `<button type="button" data-value="${esc(k)}" aria-pressed="false">${esc(k)}</button>`).join('')}</div></div>
    <div class="field"><span class="field-label">How long?</span>
      <div class="pills" data-group="break-min">${R.BREAK_MINUTES.map((m) => `<button type="button" data-value="${m}" aria-pressed="${m === 20}">${m} min</button>`).join('')}</div></div>
    <span class="hint">${ring}</span>
    <div class="modal-foot">
      <button type="button" class="btn-link" data-action="pause-home">Back</button>
      <button type="button" class="btn btn-dark" data-action="break-start">Start break</button>
    </div>
  </div>`;
  }
  if (pause.view === 'answer') {
    const p = R.PAUSE[pause.feeling];
    const offers = p.offers.map((o) => {
      if (o === 'step') return stepOfferHTML();
      if (o === 'break') return '<div><button type="button" class="btn" data-action="pause-break">Take a planned break</button></div>';
      if (pause.worrySaved) return '<div class="welcome-box"><span>Written down. It is out of your head now.</span></div>';
      return `<div class="field"><label class="field-label" for="pause-worry">What is the worry?</label>
        <textarea class="input" id="pause-worry" style="min-height:90px" placeholder="Just write it as it comes..."></textarea>
        <span class="hint">Just for you. It won't become a task.</span>
        <div><button type="button" class="btn" data-action="pause-worry-save">Save it</button></div></div>`;
    }).join('');
    return `
  <div class="modal pause" data-form="pause">
    <div class="modal-head"><h2 id="modal-title">${esc(p.label)}</h2>${close}</div>
    <p class="pause-text">${esc(p.text)}</p>
    ${offers}
    ${p.note ? `<span class="hint">${esc(p.note)}</span>` : ''}
    <div class="modal-foot"><button type="button" class="btn-link" data-action="pause-home">Back</button></div>
  </div>`;
  }
  return `
  <div class="modal pause" data-form="pause">
    <div class="modal-head"><h2 id="modal-title">What's going on?</h2>${close}</div>
    <div class="pause-list">${Object.entries(R.PAUSE).map(([k, v]) => `<button type="button" class="btn pause-pick" data-action="pause-feel" data-feel="${k}">${esc(v.label)}</button>`).join('')}</div>
  </div>`;
}

function showPause() { openModal(pauseHTML()); }

// What you chose after a Pause answer, for the 2-week test.
function pauseChose(chose) {
  const m = pause && momentById(pause.momentId);
  if (m && !m.chose) { m.chose = chose; touch(m); save(state); }
}

async function startBreak(what, minutes) {
  if (R.activeBreak(state.moments)) finishBreak('replaced'); // changed your mind: the old one and its reminder go
  const t = nextTask();
  const end = new Date(Date.now() + minutes * 60000);
  const b = addMoment({ kind: 'break', what: what || null, minutes, endAt: end.toISOString(), taskId: t ? t.id : null });
  pauseChose('break');
  pause = null;
  save(state);
  closeModal();
  renderNowPill();
  scheduleBreakEnd();
  toast(`Enjoy it. I'll call you back at ${t12m(end.getHours() * 60 + end.getMinutes())}.`);
  await writeBreakReminder(b.id);
}

// The end of the break goes to Google Calendar with a reminder at that minute, so the phone
// rings even with the app closed. oldId: the reminder to replace (after "5 more minutes").
async function writeBreakReminder(id, oldId = null) {
  const b = momentById(id);
  if (!b || !G.isConfigured()) return;
  if (!G.isConnected()) { toast('Google is not connected now, so keep the app open for the reminder.'); return; }
  const endAt = b.endAt;
  const end = new Date(endAt);
  const key = R.toDateKey(end);
  const t = b.taskId && task(b.taskId);
  try {
    const ids = await G.writeDay(key, [{
      title: t ? `Break over. Back to: ${t.title}` : 'Break over',
      start: R.toHHMM(end.getHours() * 60 + end.getMinutes()), minutes: 5, color: 'yellow', remind: [0], free: true,
      description: 'From Personal IO. Open the app for your first minute.',
    }], oldId ? [oldId] : []);
    // Google answered after you came back, or after "5 more minutes" asked for a new one: not needed.
    const live = momentById(id);
    if (!live || live.backAt || live.endAt !== endAt) { if (ids.length) G.writeDay(key, [], ids).catch(() => {}); return; }
    live.googleId = ids[0] || null; live.googleDay = key; touch(live); save(state);
  } catch {
    toast("Couldn't add the Google reminder. Keep the app open.");
  }
}

function scheduleBreakEnd() {
  clearTimeout(breakTimer);
  const b = R.activeBreak(state.moments);
  if (!b) return;
  const ms = Date.parse(b.endAt) - Date.now();
  breakTimer = setTimeout(checkBreak, Math.min(Math.max(ms, 0), 2147000000) + 500);
}

// Runs at the end of a break, on a timer, and when the app comes back to the screen.
function checkBreak() {
  renderNowPill();
  const b = R.activeBreak(state.moments);
  const st = R.breakState(b, Date.now());
  // A back window for a break already answered or extended (in another tab or on the other device) goes away.
  const win = modal.querySelector('[data-form="back"]');
  if (win && (!b || win.dataset.id !== b.id || (st === 'running' && win.dataset.early !== '1'))) closeModal();
  if (!st) { clearTimeout(breakTimer); return; }
  if (st === 'running') { scheduleBreakEnd(); return; }
  if (st === 'old') { finishBreak('closed'); return; } // hours ago: no greeting about it now
  if (modal.querySelector('[data-form="back"]')) return;
  if (document.hidden && 'Notification' in window && Notification.permission === 'granted' && ui.notifiedBreak !== b.id) {
    const t = b.taskId && task(b.taskId);
    try { new Notification("Break's over", { body: t ? `Back to: ${t.title}` : 'Come back when you are ready.', tag: 'personal-io-break' }); ui.notifiedBreak = b.id; } catch { /* not allowed here */ }
  }
  if (modal.open) { ui.backWaiting = true; return; } // shown when this window closes
  openModal(backHTML(b));
}

function backHTML(b) {
  const t = nextTask();
  const early = Date.now() < Date.parse(b.endAt);
  const next = t ? `<div class="starter-task">Next: <strong>${esc(t.title)}</strong></div><div class="starter-task">First minute: ${esc(firstMinute(t))}</div>`
    : '<div class="starter-task">Nothing waiting. Enjoy the free time.</div>';
  const start = t ? `<button type="button" class="btn btn-dark btn-big" data-action="back-start" data-id="${t.id}">Start 1 minute</button>` : '';
  if (early) {
    // Opened from the pill before the end: maybe just checking the time. Keeping the break is the easy choice.
    return `
  <div class="modal starter" data-form="back" data-id="${b.id}" data-early="1">
    <div class="modal-head" style="justify-content:flex-end"><button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="starter-text" id="modal-title">Back already?</div>
    ${next}
    <div class="modal-foot" style="justify-content:center; flex-wrap:wrap">
      <button type="button" class="btn" data-action="close-modal">Keep my break</button>
      <button type="button" class="btn" data-action="back-not-now">End break</button>
      ${start}
    </div>
  </div>`;
  }
  return `
  <div class="modal starter" data-form="back" data-id="${b.id}">
    <div class="modal-head" style="justify-content:flex-end"><button type="button" class="btn btn-ghost icon-btn" data-action="back-not-now" aria-label="Close">✕</button></div>
    ${starterPicture('happy')}
    <div class="starter-text" id="modal-title">Break's over. Nice to see you back.</div>
    ${next}
    <div class="modal-foot" style="justify-content:center; flex-wrap:wrap">
      <button type="button" class="btn" data-action="back-more">5 more minutes</button>
      <button type="button" class="btn" data-action="back-not-now">Not now</button>
      ${start}
    </div>
  </div>`;
}

// how: 'start' (went to the first minute), 'not_now', 'replaced' (a new break), or 'closed' (an old one).
// id: only finish that break (a window may belong to a break already answered elsewhere).
function finishBreak(how, id = null) {
  const b = R.activeBreak(state.moments);
  if (!b || (id && b.id !== id)) return false;
  b.backAt = new Date().toISOString();
  b.back = how;
  touch(b);
  clearTimeout(breakTimer);
  save(state);
  renderNowPill();
  // The reminder is not needed any more (or already rang): take it off the calendar.
  if (b.googleId) G.writeDay(b.googleDay || todayKey(), [], [b.googleId]).catch(() => {});
  return true;
}

function extendBreak(minutes, id = null) {
  const b = R.activeBreak(state.moments);
  if (!b || (id && b.id !== id)) return false;
  const oldId = b.googleId || null;
  b.endAt = new Date(Math.max(Date.now(), Date.parse(b.endAt)) + minutes * 60000).toISOString();
  b.extended = (b.extended || 0) + minutes;
  b.googleId = null;
  touch(b);
  save(state);
  renderNowPill();
  scheduleBreakEnd();
  writeBreakReminder(b.id, oldId);
  return true;
}
const backWindowId = () => modal.querySelector('[data-form="back"]')?.dataset.id || null;

// ----- tasks from your email (or a pasted list) -----

function emailHTML() {
  const ready = G.gmailReady() && AI.hasKey();
  return `
  <div class="modal" data-form="email">
    <div class="modal-head"><h2 id="modal-title">Find tasks in my email</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="card card-pad" style="display:flex; flex-direction:column; gap:8px">
      <strong>Read my last 2 weeks</strong>
      <span>Looks at the subject, sender and the short preview of up to 40 emails (skipping promotions and social). Claude, with your key, picks out what you promised or were asked to do. You tick what to add. Nothing else is saved.</span>
      ${ready ? '' : `<div class="note note-warn">${!G.gmailReady() ? 'Reading email needs the Client ID (Settings > Google > Other way). ' : ''}${!AI.hasKey() ? 'Add your Claude key in Settings first.' : ''}</div>`}
      <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap">
        <button type="button" class="btn btn-dark" data-action="email-scan" ${ready ? '' : 'disabled'}>Read my last 2 weeks</button>
        <span class="hint email-status">Google asks you to pick the account and allow read-only access.</span>
      </div>
    </div>
    <div class="card card-pad" style="display:flex; flex-direction:column; gap:8px">
      <strong>Or paste a list</strong>
      <span class="hint">For example, the tasks your Claude project found. One task per line.</span>
      <label class="visually-hidden" for="paste-text">Tasks, one per line</label>
      <textarea class="input" id="paste-text" style="min-height:110px" placeholder="Reply to Julia about the deck&#10;Send the TIPC draft to André"></textarea>
      <div><button type="button" class="btn" data-action="email-paste">Review these</button> <span class="hint paste-status"></span></div>
    </div>
  </div>`;
}

async function scanEmail(btn) {
  const origin = modal.querySelector('[data-form="email"]');
  const status = modal.querySelector('.email-status');
  btn.disabled = true;
  try {
    if (!G.gmailConnected()) { status.textContent = 'Waiting for Google...'; await G.connectGmail(); }
    status.textContent = 'Reading subjects and previews...';
    const emails = await G.recentEmails(14, 40);
    if (!emails.length) { if (origin.isConnected) status.textContent = 'No emails found in the last 2 weeks.'; return; }
    status.textContent = `Claude is reading ${emails.length} emails...`;
    const open = R.openTasks(state.tasks);
    const found = (await AI.tasksFromEmails(emails, state.goals, open.map((t) => t.title)))
      .filter((t) => !R.sameTitle(t.title, open))
      .map((t) => ({ ...t, priority: 'nice', pick: false, source: 'email' }));
    if (!found.length) { if (origin.isConnected) status.textContent = 'No clear tasks found. That is good news.'; else toast('No clear tasks found in your email.'); return; }
    talkDraft = { named: [], suggested: found, after: () => {}, prefix: '', heading: 'Tasks found in your email', suggestLabel: 'Tick the ones that are real tasks for you.' };
    showTalkReview(origin);
  } catch (err) {
    if (!origin.isConnected) { toast(`Email check stopped: ${err.message === 'not-connected' ? 'Google sign-in expired.' : err.message}`); return; }
    status.textContent = err.message === 'not-connected' ? 'Google sign-in expired. Try again.' : err.message;
  } finally {
    if (btn.isConnected) btn.disabled = false;
  }
}

function reviewPasted() {
  const text = modal.querySelector('#paste-text').value;
  const open = R.openTasks(state.tasks);
  const fallbackGoal = goal(ui.lastGoal) ? ui.lastGoal : 'life';
  const seen = [];
  const named = text.split('\n')
    .map(R.cleanListLine)
    .filter((l) => l.length > 1)
    .filter((l) => { if (seen.some((x) => R.normalTitle(x) === R.normalTitle(l))) return false; seen.push(l); return true; })
    .slice(0, 20)
    .map((title) => {
      const taken = !!R.sameTitle(title, open);
      return { title: title.charAt(0).toUpperCase() + title.slice(1), goalId: fallbackGoal, priority: 'nice', minutes: 30, pick: !taken, taken, source: 'paste' };
    });
  if (!named.length) { modal.querySelector('.paste-status').textContent = 'Paste at least one task, one per line.'; return; }
  talkDraft = { named, suggested: [], after: () => {}, prefix: '', heading: 'Add these tasks?' };
  openModal(talkReviewHTML());
}

// ----- goals -----

// Life Planning (v2.6): where he is going (the goals, in order, each with its why),
// what he is doing for each this week (the measure on the map), and the two connections.
function renderGoals() {
  const key = todayKey();
  const gentle = gentleOn(key); // after days away: the goals and their why, no list of waiting work
  const real = state.goals.filter((g) => g.id !== 'life');
  const life = state.goals.find((g) => g.id === 'life');
  const goalCard = (g, i) => {
    const w = R.goalWeek(g.id, state.tasks, state.moments, key);
    const open = state.tasks.filter((t) => t.goalId === g.id && t.status === 'open');
    const { matters, rest } = R.planList(open, state.goals); // the app's own order, without pushing overdue work first
    const isLife = g.id === 'life';
    // Only what moved this week: no zeros, nothing that reads like a score.
    const measure = [w.started ? `${w.started} started this week` : '', w.done ? `${w.done} done` : ''].filter(Boolean).join(' · ');
    return `<li class="lp-goal">
      <div class="lp-goal-top">
        <span class="lp-num" aria-hidden="true">${isLife ? '' : i + 1}</span>
        <div class="lp-goal-text">
          <h3>${esc(g.title)}</h3>
          ${g.why ? `<p class="lp-why">${esc(g.why)}</p>` : isLife ? '' : '<p class="lp-why lp-why-empty">Why does it matter to you? Tap Edit to say it.</p>'}
        </div>
      </div>
      ${measure ? `<p class="lp-measure">${measure}</p>` : ''}
      ${open.length && !gentle ? `<ul class="lp-tasks">${[...matters, ...rest].slice(0, 3).map((t) => `<li><button type="button" class="lp-task" data-action="edit-task" data-id="${t.id}">${esc(t.title)}</button></li>`).join('')}</ul>` : ''}
      <div class="lp-actions">
        <button type="button" class="btn-link" data-action="new-task" data-goal="${g.id}">+ Task</button>
        ${!isLife && i > 0 ? `<button type="button" class="btn-link" data-action="goal-up" data-id="${g.id}" aria-label="Move ${esc(g.title)} up">Move up</button>` : ''}
        <button type="button" class="btn-link" data-action="edit-goal" data-id="${g.id}">Edit</button>
      </div>
    </li>`;
  };
  const calOn = G.usingBridge() || (G.isConfigured() && G.isConnected());
  const calSignIn = !calOn && G.isConfigured();
  const connect = `<ul class="lp-connect">
      <li><span class="lp-c-name">Calendar</span>
        <span class="lp-c-state">${calOn ? 'Connected' : calSignIn ? 'Signed out' : 'Not yet'}</span>
        ${calOn ? '' : calSignIn ? '<button type="button" class="btn btn-small" data-action="sync-now">Sign in</button>'
          : '<button type="button" class="btn btn-small" data-action="open-settings">Connect</button>'}</li>
      <li><span class="lp-c-name">Email</span>
        <span class="lp-c-state">Through your Claude</span>
        <button type="button" class="btn btn-small" data-action="copy-life-prompt">Copy the prompt</button></li>
    </ul>
    <p class="lp-help">Paste it into Claude with Gmail and Google Calendar on. It reads your week, suggests 1 to 3 actions for your goals, and puts the ones you choose on your calendar${calOn ? '. They show up in Today' : ', which shows them in Today once it is connected'}.</p>`;
  return `<div class="plan life">
    <h1 class="plan-title">Life Planning</h1>
    ${circlesNavHTML()}
    <h2 class="pl-head">My goals</h2>
    ${hasUltimate() ? `<p class="lp-ultimate"><span class="dir-src">Ultimate goal</span><span>${esc(dirNow().analysis.ultimate.text)}</span></p>` : ''}
    ${real.length ? `<ol class="lp-goals">${real.map(goalCard).join('')}</ol>`
      : '<p class="pl-empty">Start with one goal you can reach in 1 to 3 years, and why it matters to you.</p>'}
    ${state.goals.length < S().maxGoals ? `<div class="lp-new"><button type="button" class="btn btn-small btn-dark" data-action="new-goal">+ New goal</button></div>` : ''}
    ${real.length ? `<h2 class="pl-head">Connect</h2>${connect}` : ''}
    ${life ? `<h2 class="pl-head">Everyday things</h2><ul class="lp-goals">${goalCard(life, 0)}</ul>` : ''}
  </div>`;
}

// ----- v2.7: Direction, step 1: strengths (Life Planning) -----
// Three circles: what he is good at, what he cares about, what the world needs. Only the first is built.
// The questionnaire (96 statements, 12 pages), three spoken stories, and his CV through his own Claude.
// Results are tiers, never ranks; his answers and stories live only in his data.

const DIRECTION_TABS = ['direction', 'strengths', 'stories', 'results', 'going', 'future', 'world', 'assessment', 'myplan'];
const SCALE_WORDS = ['Not at all', 'Slightly', 'Moderately', 'Mostly', 'Completely'];
const STORY_HELP = {
  best: 'What were you doing, who was there, and what did you do well?',
  flow: 'What were you doing? What made the hours go by?',
  help: 'What did they come to you for, and what did you do?',
};

// For reading in a screen: never creates anything.
const dirNow = () => (state.direction && typeof state.direction === 'object' ? state.direction : {});
// For a change: makes the record the first time.
function dirEdit() {
  if (!state.direction || typeof state.direction !== 'object') state.direction = {};
  const d = state.direction;
  const obj = (x) => (x && typeof x === 'object' && !Array.isArray(x) ? x : {});
  const arr = (x) => (Array.isArray(x) ? x.filter((v) => v && typeof v === 'object') : []);
  d.round = Number.isInteger(d.round) && d.round > 0 ? d.round : 1;
  d.answers = obj(d.answers);
  d.pageSecs = obj(d.pageSecs);
  d.page = Number.isInteger(d.page) ? d.page : 0;
  d.stories = arr(d.stories);
  d.stories.forEach((st) => { if (!Array.isArray(st.tags)) st.tags = []; if (typeof st.text !== 'string') st.text = ''; });
  d.mine = arr(d.mine);
  d.earlier = arr(d.earlier);
  return d;
}
const sqPages = () => R.strengthPages();
const storyOf = (kind) => R.latestStory(dirNow().stories, kind);
const storiesTold = () => R.STORY_KINDS.filter((k) => (storyOf(k.kind)?.text || '').trim()).length;
const answeredCount = () => Object.keys(R.cleanStrengthAnswers(dirNow().answers)).length;

// Seconds on each page, for the "too fast" note. Counted only while the page is on screen, 5 minutes at most a sitting.
function flushStrengthTimer() {
  const t = ui.sqTimer;
  const here = currentTab() === 'strengths' && document.visibilityState === 'visible';
  if (t && here && t.page === (dirNow().page || 0) && t.round === (dirNow().round || 1)) return; // same sitting
  ui.sqTimer = null;
  if (t && state.direction && (state.direction.round || 1) === t.round) {
    const secs = Math.min((Date.now() - t.since) / 1000, 300);
    if (secs >= 1) {
      const d = dirEdit();
      d.pageSecs[t.page] = Math.round(((d.pageSecs[t.page] || 0) + secs) * 10) / 10;
      save(state, { quiet: true });
    }
  }
  if (currentTab() === 'strengths' && document.visibilityState === 'visible') {
    ui.sqTimer = { page: dirNow().page || 0, round: dirNow().round || 1, since: Date.now() };
  }
}

// The three circles (his briefs of Dec 5 and Dec 8; all three built in v2.10), then the assessment.
const CIRCLES = [
  { n: 1, hash: 'direction', name: 'My strengths', what: 'What you do well and enjoy using.' },
  { n: 2, hash: 'going', name: "Where I'm going", what: 'Where you are now, where you want to be, and one ultimate goal.' },
  { n: 3, hash: 'world', name: 'What the world needs', what: 'A quick look at your sector now, and if your goals make sense with it.' },
];
const GO_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"></path></svg>';

// The small drawing on top of each circle's page: this circle filled, the others a quiet dashed line.
function circlesSVG(cls = '', on = 1) {
  const at = { 1: [42, 38], 2: [78, 38], 3: [60, 68] };
  return `<svg class="dir-svg ${cls}" viewBox="0 0 120 106" aria-hidden="true" focusable="false">
    ${[1, 2, 3].filter((n) => n !== on).concat(on).map((n) => `<circle class="${n === on ? 'c-on' : 'c-later'}" cx="${at[n][0]}" cy="${at[n][1]}" r="30"></circle>`).join('')}
  </svg>`;
}
function circleFigureHTML(on) {
  return `<figure class="dir-figure">
      ${circlesSVG('dir-svg-big', on)}
      <figcaption>${CIRCLES.map((c) => `<span${c.n === on ? ' class="on"' : ''}>${esc(c.name)}</span>`).join('')}</figcaption>
    </figure>`;
}

// Where he is in circle 1, in one line.
function strengthsStateLine() {
  const d = dirNow();
  const r = R.strengthResults(d);
  if (d.doneAt && !r.ready) return 'A few more answers are needed.';
  if (d.doneAt) {
    const names = r.top.map((x) => x.name);
    return `Top strengths: ${esc(names.slice(0, 2).join(', '))}${names.length > 2 ? ` and ${names.length - 2} more` : ''}.`;
  }
  if (d.startedAt || answeredCount()) return `Page ${(d.page || 0) + 1} of ${sqPages().length}. Everything you answered is saved.`;
  return 'Start here. About 20 minutes in all.';
}

const futureOf = (kind) => R.latestStory(dirNow().stories, kind);
const futureTold = () => R.FUTURE_KINDS.filter((k) => (futureOf(k.kind)?.text || '').trim()).length;
const hasUltimate = () => !!(dirNow().analysis && dirNow().analysis.ultimate && dirNow().analysis.ultimate.text);
const shortText = (t, n) => (t.length > n ? `${t.slice(0, n - 3).trim()}...` : t);
// Which circles are done: 1 strengths results, 2 the ultimate goal, 3 the quick look with its verdict.
function circlesDone() {
  const d = dirNow();
  return { 1: R.strengthResults(d).ready, 2: hasUltimate(), 3: !!(d.world && d.world.verdict) && !R.assessment(d).stale };
}
// The circles the assessment still needs, by name ("My strengths and Where I'm going").
function circlesMissing() {
  const done = circlesDone();
  return [1, 2].filter((n) => !done[n]).map((n) => CIRCLES[n - 1].name);
}
function goingStateLine() {
  const a = dirNow().analysis;
  if (hasUltimate()) return `Ultimate goal: ${esc(shortText(a.ultimate.text, 90))}`;
  const told = futureTold();
  if (told) return `${told} of 3 stories told.`;
  return R.strengthResults(dirNow()).ready ? 'Next. About 45 minutes, with a short talk with your AI.' : 'Best after My strengths. About 45 minutes.';
}
function worldStateLine() {
  const v = R.assessment(dirNow());
  if (v.ready) return v.stale ? 'A circle changed after it. Do it again.' : 'Done.';
  if (dirNow().world && dirNow().world.verdict) return `Done. Your assessment also needs ${esc(andList(circlesMissing()))}.`;
  return hasUltimate() ? 'Next. About 10 minutes.' : "After Where I'm going.";
}

// For someone new (his friends and family, Dec 9): what this is, what it needs, and where it is kept.
function lifeIntroHTML() {
  const here = !G.usingBridge() && !G.isConfigured();
  return `<div class="lp-intro">
      <p>A check on your next career step, for when you are recruiting or deciding what to do next. Three circles, then your assessment and a plan: what you do well, where you want to go, what the market needs now, and what to do about it (your CV, who to reach, this week). About an hour in all, in as many sittings as you like.</p>
      <p>Three steps use an AI chat you already have, like Claude, ChatGPT or Gemini: the app copies a prompt, you paste it there, then you paste its answer back here.${here ? ' What you write stays in this browser, on this device.' : ''}</p>
    </div>`;
}

// Direction on Life Planning (his review of v2.9): the three circles, each one a way in, and under them
// what each one is. The drawing is for the eye and the finger; the list is the same three, for everyone.
// A circle is filled once it is done or it is the next one; the assessment comes after all three.
function circlesNavHTML() {
  const d = dirNow();
  const done = circlesDone();
  const next = [1, 2, 3].find((n) => !done[n]) || 4;
  const on = (n) => done[n] || n === next;
  const states = { 1: strengthsStateLine(), 2: goingStateLine(), 3: worldStateLine() };
  const pos = { 1: [106, 96], 2: [194, 96], 3: [150, 176] };
  const label = { 1: [68, 86, ['My', 'strengths']], 2: [234, 86, ["Where I'm", 'going']], 3: [150, 218, ['What the', 'world needs']] };
  const circle = (c) => {
    const [x, y] = pos[c.n]; const [lx, ly, lines] = label[c.n];
    return `<a href="#${c.hash}" class="circ circ-${c.n}${on(c.n) ? ' is-on' : ''}" tabindex="-1">
        <circle class="${on(c.n) ? 'c-on' : 'c-later'}" cx="${x}" cy="${y}" r="86"></circle>
        <text class="c-label" x="${lx}" y="${ly}" text-anchor="middle">${lines.map((t, i) => `<tspan x="${lx}" dy="${i ? 20 : 0}">${esc(t)}</tspan>`).join('')}</text>
      </a>`;
  };
  const v = R.assessment(d);
  const fresh = !d.startedAt && !answeredCount() && !d.analysis && !d.world;
  return `<h2 class="pl-head">Direction</h2>
    ${fresh ? lifeIntroHTML() : ''}
    <p class="circ-lede">Where the three circles meet is a direction. Pick one.</p>
    <svg class="circ-svg" viewBox="0 0 300 272" aria-hidden="true">${[CIRCLES[2], CIRCLES[1], CIRCLES[0]].map(circle).join('')}</svg>
    <ul class="circ-list">${CIRCLES.map((c) => `<li><a class="circ-row${on(c.n) ? ' is-on' : ''}" href="#${c.hash}">
        <span class="circ-n" aria-hidden="true">${done[c.n] ? STEP_ICON : c.n}</span>
        <span class="circ-text"><span class="circ-name">${esc(c.name)}</span><span class="circ-what">${esc(c.what)}</span><span class="circ-state">${states[c.n]}</span></span>
        <span class="circ-go">${GO_ICON}</span>
      </a></li>`).join('')}</ul>
    ${v.ready ? '<div class="dir-go"><a class="btn btn-dark" href="#assessment">See my assessment</a></div>'
      : '<p class="dir-note circ-after">Your assessment comes after the three circles.</p>'}
    ${lifePlanRowHTML(d, done)}`;
}

// "Your plan" (v2.12) on Life Planning: after the circles, from the strengths on (it works with no goal
// yet: the paths are then things to explore).
function lifePlanRowHTML(d, done) {
  if (!done[1]) return '';
  const pv = R.planView(d);
  const line = pv.made
    ? (pv.stale ? 'One of your circles changed after it. Make it again.' : `${esc(shortText(pv.bottom, 110))}`)
    : (pv.noGoal ? 'You can start now, even before your goal is set.' : 'Next. About 10 minutes.');
  return `<h2 class="pl-head circ-plan-head">After the circles</h2>
    <ul class="circ-list"><li><a class="circ-row${pv.made && !pv.stale ? '' : ' is-next'}" href="#myplan">
      <span class="circ-n" aria-hidden="true">${pv.made && !pv.stale ? STEP_ICON : '+'}</span>
      <span class="circ-text"><span class="circ-name">Your plan</span><span class="circ-what">What to do next: where to aim, who to reach, what to change in your CV.</span><span class="circ-state">${line}</span></span>
      <span class="circ-go">${GO_ICON}</span>
    </a></li></ul>`;
}

const STEP_ICON = '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12.5l4.5 4.5L19 7.5"></path></svg>';
const BACK_ICON = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"></path></svg>';

// The box where he pastes what his AI answered, one per circle page (`ui.sumFor` says for which step).
// What he pasted is kept through any redraw.
const PASTE_BLOCKS = { summary: 'SUMMARY', direction: 'DIRECTION', world: 'WORLD', plan: 'PLAN' };
const pasteFor = () => ui.sumFor || 'summary';
function setPasteKind(kind) {
  if (pasteFor() === kind) return;
  Object.assign(ui, { sumFor: kind, sumDraft: '', sumMsg: '', sumFix: '' });
}
function pasteBoxHTML(kind) {
  if (!ui.sumOpen || pasteFor() !== kind) return `<button type="button" class="btn-link dir-cv-open" data-action="sum-open" data-kind="${kind}">Paste its answer</button>`;
  const cvCount = kind === 'summary' && Array.isArray(dirNow().cv?.items) ? dirNow().cv.items.filter((i) => i && i.side === 'strength').length : 0;
  return `<div class="dir-cv" id="sum-box">
      <label class="field-label" for="sum-text">Paste the answer from your AI</label>
      <textarea class="input" id="sum-text" rows="5" placeholder="=== PERSONAL IO START: ${PASTE_BLOCKS[kind]} ==="${ui.sumMsg ? ' aria-invalid="true"' : ''}>${esc(ui.sumDraft || '')}</textarea>
      <p class="dir-paste-msg" id="sum-msg" role="alert"${ui.sumMsg ? '' : ' hidden'}>${esc(ui.sumMsg || '')}</p>
      <div class="dir-row">
        <button type="button" class="btn btn-small btn-dark" data-action="sum-read">Read it</button>
        <button type="button" class="btn-link" data-action="copy-fix-note" id="sum-fix"${ui.sumMsg && ui.sumFix ? '' : ' hidden'}>Copy a note for your AI</button>
        ${cvCount ? '<button type="button" class="btn-link" data-action="cv-clear">Clear the CV lines</button>' : ''}
        <button type="button" class="btn-link" data-action="sum-close">Close</button>
      </div>
    </div>`;
}

// Copies a prompt for his AI and opens the box for its answer. Where the browser cannot copy (some
// in-app browsers), the prompt opens in a window to copy by hand.
async function copyPrompt(kind, text, said) {
  let copied = true;
  try { await navigator.clipboard.writeText(text); } catch { copied = false; }
  setPasteKind(kind);
  ui.sumOpen = true;
  if (copied) {
    toast(said);
    renderWhenFree();
    document.getElementById('sum-box')?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  } else showCopyBox(text, 'Copy this prompt');
}
function showCopyBox(text, title) {
  ui.needRender = true; // the paste box opens when this window closes
  openModal(`<div class="modal" data-form="copy">
      <div class="modal-head"><h2 id="modal-title">${esc(title)}</h2>
        <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
      <p class="hint">This browser could not copy it by itself. Select all of it, copy it, then close this window.</p>
      <textarea class="input copy-box" id="copy-box" rows="10" readonly>${esc(text)}</textarea>
      <div class="modal-foot"><button type="button" class="btn btn-dark" data-action="close-modal">Done</button></div>
    </div>`);
  const box = document.getElementById('copy-box');
  if (box) { box.focus(); box.select(); }
}

const step = (n, done, title, text, action, id = '') => `<li class="dir-step${done ? ' is-done' : ''}"${id ? ` id="${id}"` : ''}>
      <span class="dir-step-n" aria-hidden="true">${done ? STEP_ICON : n}</span>
      <div class="dir-step-text"><h3>${title}</h3><p>${text}</p></div>
      <div class="dir-step-act">${action}</div>
    </li>`;

// v2.11: his CV and LinkedIn as files. The app reads their text on this device and puts it in the
// prompt he copies; it is kept on this device only (never synced), until he removes it.
const CV_FILES_KEY = 'personal-io:cv-files';
const DOC_KINDS = [
  { kind: 'cv', add: 'Add my CV', what: 'Your CV', hint: 'PDF, Word or text.' },
  { kind: 'linkedin', add: 'Add my LinkedIn', what: 'Your LinkedIn', hint: 'Optional. On LinkedIn: your profile, More, Save to PDF.' },
];
function cvFiles() {
  if (!ui.cvFiles) { try { ui.cvFiles = JSON.parse(localStorage.getItem(CV_FILES_KEY) || '{}') || {}; } catch { ui.cvFiles = {}; } }
  return ui.cvFiles;
}
function setCvFile(kind, file) {
  const all = { ...cvFiles() };
  if (file) all[kind] = file; else delete all[kind];
  try { localStorage.setItem(CV_FILES_KEY, JSON.stringify(all)); } catch { /* kept for this visit only */ }
  ui.cvFiles = all;
}
function docsHTML() {
  const files = cvFiles();
  const row = (k) => {
    const f = files[k.kind];
    if (!f) {
      return `<li class="doc-row"><div class="doc-text"><span class="doc-what">${k.what}</span><span class="doc-hint">${k.hint}</span></div>
        <label class="btn btn-small doc-add">${k.add}<input type="file" class="visually-hidden" accept="${Docs.DOC_ACCEPT}" data-doc="${k.kind}"></label></li>`;
    }
    const facts = [f.pages ? `${f.pages} page${f.pages === 1 ? '' : 's'}` : '', `${f.words} words`].filter(Boolean).join(', ');
    return `<li class="doc-row is-in"><div class="doc-text"><span class="doc-what">${k.what}</span><span class="doc-name">${esc(f.name)}</span><span class="doc-hint">${esc(facts)}${f.cut ? '. Only the first part fits in the prompt.' : ''}</span>
        <details class="res-fold doc-read" data-fold="doc-${k.kind}"${foldOpen(`doc-${k.kind}`)}><summary>What the app read</summary><p class="doc-pre">${esc(f.text.slice(0, 2000))}${f.text.length > 2000 ? '...' : ''}</p></details></div>
        <button type="button" class="btn-link" data-action="doc-remove" data-kind="${k.kind}">Remove</button></li>`;
  };
  return `<div class="dir-docs" id="dir-docs">
      <ul class="doc-list">${DOC_KINDS.map(row).join('')}</ul>
      <p class="dir-note">${ui.docBusy ? 'Reading the file...' : 'Read on this device. Only its text goes into the prompt you copy, and it stays here until you remove it.'}</p>
      <div><button type="button" class="btn btn-small${files.cv && !R.strengthResults(dirNow()).cv.read ? ' btn-dark' : ''}" data-action="copy-summary-prompt">Copy the prompt</button></div>
    </div>`;
}

function renderDirection() {
  const d = dirNow();
  const pages = sqPages().length;
  const told = storiesTold();
  const s = R.strengthSummary(d);
  const res = R.strengthResults(d);
  const cvDone = s.made && res.cv.read && !res.cv.old;
  const tooFew = !!d.doneAt && !s.ready;
  const quizText = tooFew ? 'A few more answers are needed.'
    : d.doneAt ? 'Done. You can change any answer.'
    : d.startedAt || answeredCount() ? `Page ${(d.page || 0) + 1} of ${pages}. Pause any time; it is all saved.`
      : '96 short statements on 12 pages, about 12 minutes.';
  const quizBtn = tooFew ? '<button type="button" class="btn btn-small btn-dark" data-action="sq-change">Answer more</button>'
    : d.doneAt ? '<button type="button" class="btn btn-small" data-action="sq-change">Change answers</button>'
    : `<button type="button" class="btn btn-small btn-dark" data-action="sq-start">${d.startedAt || answeredCount() ? 'Continue' : 'Start'}</button>`;
  const storyText = told === 3 ? 'All three told.' : told ? `${told} of 3 told. Say them out loud, the app writes them down.` : 'Three short moments from your life, said out loud. The app writes them down.';
  const files = cvFiles();
  const cvText = !s.ready ? 'After the questionnaire. Your own AI reads your CV, and only short lines come back.'
    : s.stale ? 'You took the questionnaire again. Do it again so your results match.'
    : cvDone ? 'Done. You can do it again any time.'
    : s.made ? 'No CV came through. Add it here, copy the prompt again, and paste the new answer.'
    : files.cv ? 'Copy the prompt to your AI. It may ask you a few questions first. Then paste its answer here.'
    : 'Add your CV here, then copy the prompt to your AI. It may ask you a few questions first.';
  // The button to copy the prompt sits under the file rows (v2.11): the CV first, then the prompt.
  const cvBtn = '';
  return `<div class="plan life dir">
    <a class="dir-back btn-link" href="#goals">${BACK_ICON}<span>Life Planning</span></a>
    <h1 class="plan-title">My strengths</h1>
    ${circleFigureHTML(1)}
    <p class="dir-lede">What you do well and enjoy using. Three steps, then your results.</p>
    <ol class="dir-steps">
      ${step(1, !!d.doneAt && !tooFew, 'Questionnaire', quizText, quizBtn)}
      ${step(2, told === 3, 'Three stories', storyText, `<a class="btn btn-small" href="#stories">${told === 3 ? 'Edit' : told ? 'Continue' : 'Tell them'}</a>`)}
      ${step(3, cvDone, 'Your CV', cvText, cvBtn)}
    </ol>
    ${s.ready ? docsHTML() : ''}
    ${s.ready ? pasteBoxHTML('summary') : ''}
    ${s.ready ? '<div class="dir-go"><a class="btn btn-dark" href="#results">See my results</a></div>'
      : `<p class="dir-note dir-go">${tooFew ? 'A few more answers are needed to see your results.' : 'Your results come after the questionnaire.'}</p>`}
  </div>`;
}

const dateWord = (iso) => {
  const t = iso ? new Date(iso) : null;
  return t && !Number.isNaN(t.getTime()) ? fmtDay(R.toDateKey(t), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
};
const backTo = (hash, word) => `<a class="dir-back btn-link" href="#${hash}">${BACK_ICON}<span>${word}</span></a>`;

// What he types in "Where I am now" is kept on this device until he saves or cancels, so a reload or a
// closed tab never loses it (v2.11). Never synced.
const NOW_DRAFT_KEY = 'personal-io:now-draft';
function nowDraftKept() {
  try { const x = JSON.parse(localStorage.getItem(NOW_DRAFT_KEY) || 'null'); return x && typeof x === 'object' ? x : null; } catch { return null; }
}
function keepNowDraft(draft) {
  try { if (draft) localStorage.setItem(NOW_DRAFT_KEY, JSON.stringify(draft)); else localStorage.removeItem(NOW_DRAFT_KEY); } catch { /* kept for this visit */ }
}

// "Where I am now": his three fields (what his CV said fills in the rest) and one note for his AI.
// What he types is kept through any redraw until he saves (ui.nowDraft).
function nowFormHTML() {
  const d = dirNow();
  const draft = ui.nowDraft || {};
  const extra = R.nowExtra(d)[0];
  const field = (f) => {
    const val = draft[f.key] !== undefined ? draft[f.key] : f.text;
    return `<label class="field-label" for="now-${f.key}">${esc(f.label)}${f.from === 'cv' ? ' <span class="dir-src">From your CV</span>' : ''}</label>
      <textarea class="input" id="now-${f.key}" rows="2" maxlength="300">${esc(val)}</textarea>`;
  };
  return `<div class="dir-cv dir-now" id="now-box">
      ${R.nowView(d).map(field).join('')}
      <label class="field-label" for="now-extra">Anything else your AI should know <span class="dir-src">Optional</span></label>
      <textarea class="input" id="now-extra" rows="3" maxlength="1000" placeholder="For example: I want to stay close to my family.">${esc(draft.extra !== undefined ? draft.extra : (extra ? extra.text : ''))}</textarea>
      <div class="dir-row"><button type="button" class="btn btn-small btn-dark" data-action="now-save">Save</button><button type="button" class="btn-link" data-action="now-cancel">Cancel</button></div>
    </div>`;
}

// Circle 2, "Where I'm going" (stage 2): where he is now, three stories about his future, and his AI's
// interview, which closes with one ultimate goal.
function renderGoing() {
  const d = dirNow();
  const view = R.nowView(d);
  const filled = view.filter((f) => f.text).length;
  // Done once he saved it himself: what the CV filled in still needs his look (v2.11).
  const nowDone = !!(d.now && (d.now.upd || d.now.checked));
  const nowDraft = !ui.nowOpen && nowDraftKept();
  const told = futureTold();
  const a = hasUltimate() ? d.analysis : null;
  const stale = !!a && R.directionStale(d);
  const nowText = nowDraft ? 'Your draft is kept. Open it to finish.'
    : nowDone ? 'Done. You can change it.'
      : filled === view.length && view.every((f) => f.from === 'cv') ? 'Filled in from your CV. Check it and save.'
        : filled ? `${filled} of 3 filled in${view.some((f) => f.from === 'cv') ? ', from your CV' : ''}. Check it and add the rest.`
          : 'Where you live, what you do now and what you did before. Your CV fills in what it can.';
  const storyText = told === 3 ? 'All three told.' : told ? `${told} of 3 told.` : 'In 5 to 10 years, in 2 to 3 years and in 3 to 6 months. 150 to 1000 words each, said out loud or typed.';
  const dirText = stale ? 'Your stories or where you are now changed after this. Do it again so it matches.'
    : a ? 'Done. You can do it again any time.'
    : 'Your AI interviews you (a few rounds of questions) and closes with one ultimate goal. Copy the prompt, talk it through there, then paste its answer here.';
  const h = (a && a.horizons) || {};
  const list = (xs) => `<ul class="res-list">${xs.map((x) => `<li><span class="res-line">${esc(x.text)}</span></li>`).join('')}</ul>`;
  const result = a ? `<section class="res-part" id="going-goal">
      <h2 class="pl-head">Your ultimate goal</h2>
      <p class="as-goal">${esc(a.ultimate.text)}</p>
      <ul class="res-list">${R.FUTURE_KINDS.filter((k) => h[k.kind] && h[k.kind].text).map((k) => `<li><span class="dir-src">${esc(k.when)}</span><span class="res-name">${esc(h[k.kind].text)}</span></li>`).join('')}</ul>
      ${(a.open || []).length ? `<h3 class="res-sub">Still open</h3>${list(a.open)}` : ''}
      ${(a.connections || []).length || (a.resolved || []).length ? `<div class="res-folds"><details class="res-fold" data-fold="going-links"${foldOpen('going-links')}><summary>Where it connects</summary>
        ${list([...(a.connections || []), ...(a.resolved || [])])}</details></div>` : ''}
      <p class="dir-when">${dateWord(a.at) ? `From your AI, ${esc(dateWord(a.at))}.` : 'From your AI.'}</p>
    </section>` : '';
  return `<div class="plan life dir">
    ${backTo('goals', 'Life Planning')}
    <h1 class="plan-title">Where I'm going</h1>
    ${circleFigureHTML(2)}
    <p class="dir-lede">Where you are now, where you want to be, and one ultimate goal. Three steps.</p>
    <ol class="dir-steps">
      ${step(1, nowDone, 'Where I am now', nowText, ui.nowOpen ? '' : `<button type="button" class="btn btn-small${nowDone ? '' : ' btn-dark'}" data-action="now-open">${nowDraft ? 'Open my draft' : nowDone ? 'Change' : filled ? 'Check it' : 'Fill it in'}</button>`)}
      ${ui.nowOpen ? `<li class="dir-step-form">${nowFormHTML()}</li>` : ''}
      ${step(2, told === 3, 'Three stories about your future', storyText, `<a class="btn btn-small${nowDone && told < 3 ? ' btn-dark' : ''}" href="#future">${told === 3 ? 'Edit' : told ? 'Continue' : 'Tell them'}</a>`)}
      ${step(3, !!a && !stale, 'Find my direction', dirText, `<button type="button" class="btn btn-small${told === 3 && (!a || stale) ? ' btn-dark' : ''}" data-action="copy-direction-prompt">Copy the prompt</button>`, 'going-step3')}
    </ol>
    ${pasteBoxHTML('direction')}
    ${result}
    ${a ? `<div class="dir-go"><a class="btn btn-dark" href="#world">Next: What the world needs</a></div>` : ''}
  </div>`;
}

// Circle 3, "What the world needs" (stage 3, made quick on Dec 9): one prompt, his AI's own knowledge of
// the sector now and the next months, and the final assessment in the same answer.
function renderWorld() {
  const d = dirNow();
  const v = R.assessment(d);
  const a = hasUltimate();
  const w = !!(d.world && d.world.verdict);
  const text = w ? (v.stale ? 'One of your circles changed after this. Do it again so your assessment matches.' : 'Done. You can do it again any time.')
    : a ? 'Your AI looks at your sector now and checks if your goals make sense with it. Copy the prompt, add your CV under it if you like (for sharper CV advice), then paste its answer here. About 10 minutes.'
      : "After Where I'm going: it needs your ultimate goal.";
  return `<div class="plan life dir">
    ${backTo('goals', 'Life Planning')}
    <h1 class="plan-title">What the world needs</h1>
    ${circleFigureHTML(3)}
    <p class="dir-lede">A quick look at your sector now, and what it means for your goals. Then your assessment.</p>
    <ol class="dir-steps">
      ${step(1, w && !v.stale, 'Quick look at my sector', text, a ? `<button type="button" class="btn btn-small${w && !v.stale ? '' : ' btn-dark'}" data-action="copy-world-prompt">Copy the prompt</button>` : '')}
    </ol>
    ${a ? pasteBoxHTML('world') : ''}
    ${v.ready ? '<div class="dir-go"><a class="btn btn-dark" href="#assessment">See my assessment</a></div>'
      : a ? '' : `<div class="dir-go"><a class="btn btn-small" href="#going">Go to Where I'm going</a></div>`}
  </div>`;
}

// "Your market read is 6 weeks old" (v2.12): after 30 days, one tap to look again.
function marketAgeAlert(d) {
  const age = d.world && d.world.verdict ? R.marketAge(d.world.at) : null;
  return age && age.old ? `<p class="res-alert">Your market read is ${esc(age.label)}. The market moves, so <a href="#world">do the quick look again</a> before you act on it.</p>` : '';
}

// The final assessment (his words, Dec 9): "this is what you do well and what you want; your long,
// mid and short term goals make sense (or not); this is the market now; the best idea for you is to
// apply in these places and change these things in your CV". Only what came back is shown.
function renderAssessment() {
  const d = dirNow();
  const v = R.assessment(d);
  const back = backTo('goals', 'Life Planning');
  if (!v.ready) {
    const done = circlesDone();
    const next = [1, 2, 3].find((n) => !done[n]) || 1;
    return `<div class="plan life dir">${back}<h1 class="plan-title">Your assessment</h1>
      <p class="dir-note">It comes after the three circles. Next: ${esc(CIRCLES[next - 1].name)}.</p>
      <div class="dir-go"><a class="btn btn-dark" href="#${CIRCLES[next - 1].hash}">Go to ${esc(CIRCLES[next - 1].name)}</a></div></div>`;
  }
  const li = (x) => `<li><span class="res-name">${esc(x.text)}</span>${x.why ? `<span class="res-line">${esc(x.why)}</span>` : ''}</li>`;
  const plain = (xs) => xs.map((x) => `<li><span class="res-line as-line">${esc(x)}</span></li>`).join('');
  const fitPill = (f) => (f && f.label ? `<span class="as-fit as-fit-${f.word}">${esc(f.label)}</span>` : '');
  const horizons = v.horizons.filter((x) => x.text).map((x) => `<li class="as-hz">
      <span class="dir-src">${esc(x.when)}</span>
      <span class="res-name">${esc(x.text)}</span>
      ${x.fit ? `<span class="as-fit-row">${fitPill(x.fit)}${x.fit.why ? `<span class="res-line">${esc(x.fit.why)}</span>` : ''}</span>` : ''}
    </li>`).join('');
  const market = [
    v.now.length ? `<ul class="res-list">${plain(v.now)}</ul>` : '',
    v.focus.length ? `<h3 class="res-sub">The next 6 to 12 months</h3><ul class="res-list">${plain(v.focus)}</ul>` : '',
    v.easy.length ? `<h3 class="res-sub">What makes it easier</h3><ul class="res-list">${plain(v.easy)}</ul>` : '',
    v.hard.length ? `<h3 class="res-sub">What makes it harder</h3><ul class="res-list">${plain(v.hard)}</ul>` : '',
  ].join('');
  const week = v.week.map((x) => `<li><span class="res-name">${esc(x.text)}</span>${(x.steps || []).length ? `<ol class="as-steps">${x.steps.map((st) => `<li>${esc(st.text)} <span class="dir-level">${st.min} min</span></li>`).join('')}</ol>` : ''}</li>`).join('');
  const when = dateWord(v.at);
  return `<div class="plan life dir res as">
    ${back}
    <h1 class="plan-title">Your assessment</h1>
    <p class="res-lead">Where your three circles meet.</p>
    ${v.stale ? `<p class="res-alert">One of your circles changed after this. <a href="#world">Do the quick look again</a> so it matches.</p>`
      : marketAgeAlert(d)}
    <section class="res-part">
      <h2 class="pl-head">What you do well</h2>
      <p class="as-big">${esc(andList(v.strengths))}</p>
      ${v.personality ? `<p class="dir-par">${esc(v.personality)}</p>` : ''}
      ${v.hardSkills.length ? `<p class="res-line">Skills: ${esc(v.hardSkills.join(', '))}</p>` : ''}
      <a class="btn-link as-more" href="#results">All your strengths</a>
    </section>
    <section class="res-part">
      <h2 class="pl-head">What you want</h2>
      <p class="as-goal">${esc(v.ultimate)}</p>
      <ul class="res-list">${horizons}</ul>
      <h3 class="res-sub">Do your goals make sense?</h3>
      <p class="dir-par">${esc(v.verdict)}</p>
      ${v.open.length ? `<h3 class="res-sub">Still open</h3><ul class="res-list">${plain(v.open)}</ul>` : ''}
    </section>
    <section class="res-part">
      <h2 class="pl-head">The market now</h2>
      ${v.sector ? `<p class="as-big as-sector">${esc(v.sector)}${v.place ? `<span class="res-line">${esc(v.place)}</span>` : ''}</p>` : ''}
      ${market}
    </section>
    <section class="res-part">
      <h2 class="pl-head">The best idea for you</h2>
      ${v.apply.length ? `<h3 class="res-sub">Where to apply</h3><ul class="res-list">${v.apply.map(li).join('')}</ul>` : ''}
      ${v.cvChanges.length ? `<h3 class="res-sub">What to change in your CV</h3><ul class="res-list">${v.cvChanges.map(li).join('')}</ul>`
        : v.cvMissing.length ? `<p class="res-alert">Your CV does not show ${esc(andList(v.cvMissing))}. You may not be selling yourself well here.</p>` : ''}
      ${week ? `<h3 class="res-sub">This week</h3><ul class="res-list">${week}</ul>` : ''}
    </section>
    <p class="dir-when">${when ? `From your AI, ${esc(when)}.` : 'From your AI.'}${v.asOf ? ` What it knows of the market reaches ${esc(v.asOf)}.` : ''}</p>
    <p class="dir-notice">${esc(v.market)} ${esc(v.notice)}</p>
    <div class="dir-go as-share">
      <a class="btn btn-dark" href="#myplan">Make my plan</a>
      <button type="button" class="btn" data-action="share-results">Share my assessment</button>
    </div>
    <div class="dir-foot"><p>Options, not a verdict. You can change any circle and do the quick look again.</p></div>
  </div>`;
}

// ----- v2.12: "Your plan" (#myplan) -----
// What to do next, from the three circles and the market read: paths with what each asks and what is
// missing, what to do now, what can wait, what to drop, who to reach and why they would answer, which
// CV lines to change, and this week. One prompt for his own AI, one answer back; plain rules read it.
// Everything is an estimate; the app never sends a message or an email.
const GROUND_WORDS = { cv: 'your CV', now: 'where you are now', extra: 'what you added', chat: 'your talk with your AI' };
const pill = (label, cls = '') => (label ? `<span class="as-fit${cls ? ` as-fit-${cls}` : ''}">${esc(label)}</span>` : '');

// "Your market read is 6 weeks old" with one tap to look again (only the quick look, circle 3).
function marketNudgeHTML(v) {
  if (!v.market || !v.market.old) return '';
  return `<p class="res-alert" id="market-nudge">Your market read is ${esc(v.market.label)}. The market moves, so look again before you act on it. After a new quick look, make the plan again so it matches. <button type="button" class="btn-link" data-action="copy-world-prompt">Do the quick look again</button></p>
    ${ui.sumOpen && pasteFor() === 'world' ? pasteBoxHTML('world') : ''}`;
}

function planPathHTML(p) {
  const gap = (g) => `<dl class="pp-gap">
      ${g.requires ? `<dt>It asks for</dt><dd>${esc(g.requires)}</dd>` : ''}
      ${g.have ? `<dt>You have</dt><dd>${esc(g.have)}</dd>` : ''}
      ${g.missing ? `<dt>Missing</dt><dd>${esc(g.missing)}</dd>` : ''}
      ${g.close ? `<dt>To close it</dt><dd>${esc(g.close)}</dd>` : ''}
    </dl>`;
  return `<li class="pp-path">
      <span class="res-name pp-path-name">${esc(p.name)}</span>
      <span class="pp-pills">${pill(p.fitLabel, p.fit === 'strong' ? 'yes' : p.fit === 'medium' ? 'partly' : '')}${pill(p.payLabel)}${pill(p.doorLabel, p.door === 'open' ? 'yes' : p.door === 'hard' ? 'partly' : '')}</span>
      ${p.why ? `<span class="res-line">${esc(p.why)}</span>` : ''}
      ${p.cost ? `<span class="res-line"><span class="dir-src">It costs</span> ${esc(p.cost)}</span>` : ''}
      ${p.gaps.map(gap).join('')}
    </li>`;
}

function renderMyPlan() {
  const d = dirNow();
  const v = R.planView(d);
  const back = backTo('goals', 'Life Planning');
  if (!v.canMake && !v.made) {
    return `<div class="plan life dir">${back}<h1 class="plan-title">Your plan</h1>
      <p class="dir-note">It starts from your strengths. Do the questionnaire first, then come back.</p>
      <div class="dir-go"><a class="btn btn-dark" href="#direction">Go to My strengths</a></div></div>`;
  }
  const files = cvFiles();
  const paste = ui.sumOpen && pasteFor() === 'plan' ? pasteBoxHTML('plan') : '';
  if (!v.made) {
    const notes = [
      v.noGoal ? 'You have no ultimate goal yet. That is fine: your AI will show paths to explore, and what to do now is about finding out what you want.' : '',
      !v.hasMarket ? 'You have not done the quick look at your sector, so your AI will use what it knows in general.' : '',
      files.cv ? 'Your CV goes in the prompt.' : 'Add your CV for sharper advice. It goes in the prompt.',
    ].filter(Boolean);
    return `<div class="plan life dir">
      ${back}
      <h1 class="plan-title">Your plan</h1>
      <p class="dir-lede">What to do next, based on what you found: where to aim, what to do now and what to drop, who to reach and why they would answer, and what to change in your CV.</p>
      <ol class="dir-steps">
        ${step(1, false, 'Ask your AI for a plan', `${notes.map(esc).join(' ')} About 10 minutes, with a few questions from your AI.`,
    `<button type="button" class="btn btn-small btn-dark" data-action="copy-plan-prompt">Copy the prompt</button>`, 'plan-step1')}
      </ol>
      ${files.cv ? '' : '<p class="dir-go"><button type="button" class="btn-link" data-action="cv-go">Add my CV</button></p>'}
      ${paste || pasteBoxHTML('plan')}
      <div class="dir-foot"><p>An estimate from your AI, not a verdict. Your CV and your stories never leave this device except to your own AI.</p></div>
    </div>`;
  }
  const list = (xs, cls = 'as-line') => xs.map((x) => `<li><span class="res-line ${cls}">${esc(x)}</span></li>`).join('');
  const triage = v.triage.filter((t) => t.items.length).map((t) => `<h3 class="res-sub">${esc(t.title)}</h3>
      <p class="dir-when">${esc(t.hint)}</p>
      <ul class="res-list">${t.items.map((x) => `<li>
        <span class="res-name">${esc(x.text)}</span>
        ${x.goalLabel ? `<span class="pp-pills">${pill(x.goalLabel)}</span>` : ''}
        ${x.why ? `<span class="res-line">${esc(x.why)}</span>` : ''}</li>`).join('')}</ul>`).join('');
  const reach = v.reach.map((x, i) => `<li class="pp-reach">
      <span class="res-name">${esc(x.who)}</span>
      ${x.noGround
    ? '<p class="pp-noground">You share nothing real with them yet, so there is no message to write. People answer when they have a reason. The same city or the same field is not enough. Find one first: a school, an employer, a club, a person you both know, something they wrote. Then ask your AI again.</p>'
    : `<span class="res-line"><span class="dir-src">You share</span> ${esc(x.ground)}</span>
        <span class="dir-src">From ${esc(andList(x.from.map((c) => GROUND_WORDS[c] || c)))}</span>
        ${x.ask ? `<span class="res-line"><span class="dir-src">The ask</span> ${esc(x.ask)}</span>` : ''}
        ${x.message ? `<p class="pp-msg">${esc(x.message)}</p>
          <div class="dir-row"><button type="button" class="btn btn-small" data-action="plan-copy" data-what="reach" data-i="${i}">Copy this message</button></div>` : ''}
        ${x.check.length ? `<p class="pp-check">${esc(andList(x.check))} ${x.check.length === 1 ? 'is' : 'are'} not in what you wrote. Keep ${x.check.length === 1 ? 'it' : 'them'} only if true.</p>` : ''}`}
    </li>`).join('');
  const cvLines = v.cvLines.map((x, i) => `<li class="pp-cv">
      ${x.where ? `<span class="dir-src">${esc(x.where)}</span>` : ''}
      <p class="pp-msg">${esc(x.line)}</p>
      ${x.why ? `<span class="res-line">${esc(x.why)}</span>` : ''}
      ${x.check.length ? `<p class="pp-check">${esc(andList(x.check))} ${x.check.length === 1 ? 'is' : 'are'} not in your CV or your answers. Write ${x.check.length === 1 ? 'it' : 'them'} only if true.</p>` : ''}
      <div class="dir-row"><button type="button" class="btn btn-small" data-action="plan-copy" data-what="cv" data-i="${i}">Copy this line</button></div>
    </li>`).join('');
  const week = v.week.map((x) => `<li><span class="res-name">${esc(x.text)}</span>${x.goalLabel ? `<span class="pp-pills">${pill(x.goalLabel)}</span>` : ''}${(x.steps || []).length ? `<ol class="as-steps">${x.steps.map((st) => `<li>${esc(st.text)} <span class="dir-level">${st.min} min</span></li>`).join('')}</ol>` : ''}</li>`).join('');
  const when = dateWord(v.at);
  const tasks = R.planTasks(v).length;
  return `<div class="plan life dir res as pp">
    ${back}
    <h1 class="plan-title">Your plan</h1>
    <p class="res-lead">What to do next.</p>
    ${v.stale ? `<p class="res-alert">One of your circles changed after this plan. <button type="button" class="btn-link" data-action="copy-plan-prompt">Make it again</button> so it matches.</p>` : ''}
    ${marketNudgeHTML(v)}
    ${paste}
    <section class="res-part">
      <h2 class="pl-head">The bottom line</h2>
      <p class="as-goal pp-bottom">${esc(v.bottom)}</p>
      ${v.reality.length ? `<h3 class="res-sub">Reality</h3><ul class="res-list">${list(v.reality)}</ul>` : ''}
      ${v.marketCheck.length ? `<p class="pp-check">${esc(andList(v.marketCheck))} ${v.marketCheck.length === 1 ? 'is' : 'are'} not from anything you wrote. Your AI can be wrong about numbers: check ${v.marketCheck.length === 1 ? 'it' : 'them'} before you rely on ${v.marketCheck.length === 1 ? 'it' : 'them'}.</p>` : ''}
      ${v.noGoal ? '<p class="dir-note">You have not set an ultimate goal yet, so these paths are things to explore. Do Where I am going when you are ready.</p>' : ''}
    </section>
    <section class="res-part">
      <h2 class="pl-head">Where you could go</h2>
      ${v.hasMarket ? '' : '<p class="dir-note">Pay and door come from what your AI knows in general, not from a market read. Do the quick look first for a sharper one.</p>'}
      <ul class="res-list pp-paths">${v.paths.map(planPathHTML).join('')}</ul>
      ${v.looseGaps.length ? `<h3 class="res-sub">Other gaps</h3>${v.looseGaps.map((g) => `<p class="res-name">${esc(g.path)}</p>${planPathGap(g)}`).join('')}` : ''}
    </section>
    <section class="res-part">
      <h2 class="pl-head">What to do with your time</h2>
      ${triage}
    </section>
    ${v.reach.length ? `<section class="res-part">
      <h2 class="pl-head">Who to reach</h2>
      <ul class="res-list">${reach}</ul>
      <p class="dir-notice">The app never sends anything. Read each message, fix what is not true, and send it yourself.</p>
    </section>` : ''}
    ${v.cvLines.length ? `<section class="res-part">
      <h2 class="pl-head">Your CV</h2>
      ${v.numbersChecked ? '' : '<p class="dir-note">Your CV is not added on this device, so the app could not check the numbers in these lines and the messages. Check each one yourself.</p>'}
      <ul class="res-list">${cvLines}</ul>
    </section>` : ''}
    ${week ? `<section class="res-part">
      <h2 class="pl-head">This week</h2>
      <ul class="res-list">${week}</ul>
    </section>` : ''}
    <p class="dir-when">${when ? `From your AI, ${esc(when)}.` : 'From your AI.'}${v.asOf ? ` What it knows of the market reaches ${esc(v.asOf)}.` : ''}</p>
    <p class="dir-notice">${esc(v.check)} ${esc(v.notice)}</p>
    <div class="dir-go as-share pp-actions">
      ${tasks ? `<button type="button" class="btn btn-dark" data-action="plan-tasks">Put these in my tasks</button>` : ''}
      <button type="button" class="btn" data-action="share-plan">Share my plan</button>
      <button type="button" class="btn-link" data-action="copy-plan-prompt">Make it again</button>
    </div>
  </div>`;
}
function planPathGap(g) {
  return `<dl class="pp-gap">${g.requires ? `<dt>It asks for</dt><dd>${esc(g.requires)}</dd>` : ''}${g.have ? `<dt>You have</dt><dd>${esc(g.have)}</dd>` : ''}${g.missing ? `<dt>Missing</dt><dd>${esc(g.missing)}</dd>` : ''}${g.close ? `<dt>To close it</dt><dd>${esc(g.close)}</dd>` : ''}</dl>`;
}

const shortStory = (text) => (text.length > 140 ? `${text.slice(0, 137).trim()}...` : text);

// "Where this comes from" for one strength: never a score.
function evidenceHTML(e) {
  const lines = [];
  if (e.level) lines.push(['Questionnaire', esc(e.level)]);
  e.stories.forEach((s) => {
    const text = s.quote || shortStory((storyOf(s.kind)?.text || '').trim());
    if (text) lines.push(['Story', `<q>${esc(text)}</q>`]);
  });
  if (e.cv) lines.push(['CV', esc(e.cv)]);
  if (e.mine !== null) lines.push(['You', `${esc(e.mine)} <button type="button" class="btn-link dir-remove" data-action="mine-remove" data-id="${esc(e.mineId)}" aria-label="Remove ${esc(e.name)}, added by you">Remove</button>`]);
  return lines.map(([src, text]) => `<p class="dir-ev"><span class="dir-src">${src}</span><span>${text}</span></p>`).join('');
}

function mineFormHTML(side, left, codes) {
  if (!codes.length) return '';
  if (ui.dirAdd !== side) {
    return left > 0 ? `<button type="button" class="btn-link" data-action="mine-open" data-side="${side}">+ Add one of mine${left === 1 ? ' (1 left)' : ''}</button>` : '';
  }
  const opts = codes.map((c) => `<option value="${c}">${esc(R.STRENGTH_NAMES[c])}</option>`).join('');
  return `<div class="dir-add" data-side="${side}">
      <label class="field-label" for="mine-code">Which ${side}?</label>
      <select class="input" id="mine-code">${opts}</select>
      <label class="field-label" for="mine-why">Why do you see it?</label>
      <textarea class="input" id="mine-why" rows="2" placeholder="One line is enough"></textarea>
      <div class="dir-row"><button type="button" class="btn btn-small btn-dark" data-action="mine-save" data-side="${side}">Add</button><button type="button" class="btn-link" data-action="mine-cancel">Cancel</button></div>
    </div>`;
}

// A fold on the Direction page keeps its place (open or closed) through any redraw,
// so the minute clock or a sync never closes what he is reading.
const foldOpen = (key) => (ui.dirFolds && ui.dirFolds[key] ? ' open' : '');
const andList = (xs) => (xs.length < 2 ? xs.join('') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]}`);
const ABOUT_PARTS = [['what', 'What it is'], ['life', 'In your life'], ['good', 'Why it helps'], ['watch', 'When it can play against you']];

// The results of circle 1 (his review of v2.9, Dec 8): 1. his top strengths and what each one means,
// 2. his CV and his strengths (what it shows, what it does not, hard and soft skills), 3. more.
function renderResults() {
  const d = dirNow();
  const see = R.strengthsISee(d);
  const r = R.strengthResults(d);
  const back = `<a class="dir-back btn-link" href="#direction">${BACK_ICON}<span>My strengths</span></a>`;
  if (!r.ready) {
    return `<div class="plan life dir">${back}<h1 class="plan-title">Your results</h1>
      <p class="dir-note">${d.doneAt ? 'A few more answers are needed to see them.' : 'Finish the questionnaire to see them.'}</p>
      <div class="dir-go"><button type="button" class="btn btn-dark" data-action="${d.doneAt ? 'sq-change' : 'sq-start'}">${d.doneAt ? 'Answer more' : 'Continue the questionnaire'}</button></div></div>`;
  }
  const res = see.result;
  const flagged = res.flags.some((f) => ['incomplete', 'low_effort', 'yes_saying', 'no_saying', 'too_fast'].includes(f));
  const notes = [
    res.flags.includes('mixed') ? 'Some of your answers point in opposite directions, like agreeing with a statement and also with its opposite. Read this with care, and take it again when you have a calm 15 minutes.' : '',
    flagged ? 'Some answers suggest the questionnaire may not have caught you well this time (many answers alike, many skipped, or very fast). Read this with care, and take it again whenever you like.' : '',
    res.low_modesty_note ? 'You describe your strengths modestly, so read these as a comparison between your own strengths.' : '',
  ].filter(Boolean);
  const place = (n) => `<span class="res-place" aria-hidden="true">${n}</span>`;
  const nameAt = (x) => `${esc(x.name)}${x.place ? ` <span class="dir-src">number ${x.place}</span>` : ''}`;
  const row = (head, text) => `<li><span class="res-name">${head}</span>${text ? `<span class="res-line">${esc(text)}</span>` : ''}</li>`;
  const storySays = r.storySays.length ? `<h3 class="res-sub">Your stories show this, and you did not put it on top</h3>
      <ul class="res-list">${r.storySays.map((x) => row(nameAt(x), `"${x.quote}"`)).join('')}</ul>` : '';

  // 1. How he sees himself: the top places, numbered by score (a shared number is a tie), then all 24.
  const top = r.top.map((x) => `<li class="res-item">
      <div class="res-head">${place(x.place)}<h3><span class="visually-hidden">Number ${x.place}: </span>${esc(x.name)}</h3><span class="res-score">${esc(R.scoreText(x.score))}</span></div>
      <p class="res-mean">${esc(x.meaning)}</p>
      ${x.about && (x.about.life || x.about.good || x.about.watch) ? `<details class="res-fold res-life" data-fold="life-${esc(x.code)}"${foldOpen(`life-${x.code}`)}><summary>How it shows in your life</summary><dl>
        ${ABOUT_PARTS.filter(([k]) => k !== 'what' && x.about[k]).map(([k, label]) => `<dt>${label}</dt><dd>${esc(x.about[k])}</dd>`).join('')}
      </dl></details>` : ''}
    </li>`).join('');
  const all = `<details class="res-fold dir-all" data-fold="all"${foldOpen('all')}><summary>All 24, by score</summary>
      <ol class="res-all">${r.ranked.map((x) => `<li${x.place <= R.TOP_PLACES ? ' class="is-top"' : ''}>${place(x.place)}<span class="res-all-name">${esc(x.name)}</span><span class="dir-level">${esc(R.scoreText(x.score))}</span></li>`).join('')}</ol>
      <p class="dir-note">Scores compare your strengths with each other, not with other people. Close scores can swap places if you take it again.</p></details>`;
  const claudeNote = r.stale ? 'You took the questionnaire again. Do step 3 again with your AI so the rest matches.'
    : !r.made ? 'Your own AI can add how each one shows in your life, and read your CV: step 3 on My strengths.' : '';

  // 2. His CV and him: the plain review, then each part.
  const cv = r.cv;
  const skill = (h) => `<li><span class="res-name">${esc(h.skill)}</span><span class="dir-src">${esc(h.name)}</span>${h.line ? `<span class="res-line">${esc(h.line)}</span>` : ''}</li>`;
  const review = R.cvReview(r);
  const inTop = (f) => (f.fits ? `${f.fits} of these ${f.fits === 1 ? 'is' : 'are'} in your top ${R.TOP_PLACES}.` : `None of these is in your top ${R.TOP_PLACES}${f.target ? ' yet' : ''}.`);
  const fieldLine = (f) => (f.apart && !f.target ? `${inTop(f)}${f.fits ? ' Your AI still sees a gap.' : ''} Why this field? Something here may be missing.`
    : !f.target && f.fit === 'yes' && !f.fits ? `${inTop(f).slice(0, -1)}, yet your AI sees a fit.` : inTop(f));
  const fieldHTML = (f) => `<li><span class="res-name">${f.target ? '<span class="dir-src">Where you want to go</span> ' : ''}${esc(f.text)}</span>
      <span class="res-line">Usually rewards ${f.rewards.map((x) => `${esc(x.name)}${x.place ? ` (your number ${x.place})` : ''}`).join(', ')}.</span>
      ${f.assumption ? `<span class="res-line"><span class="res-tag">Assumption</span> ${esc(f.assumption)}</span>` : ''}
      <span class="res-line">${fieldLine(f)}</span></li>`;
  const cvHTML = cv.read && !cv.old ? `
      ${review.length ? `<p class="res-review">${review.map(esc).join(' ')}</p>` : ''}
      ${cv.missing.length ? `<h3 class="res-sub">In you, not in your CV</h3>
        <p class="res-alert">You may not be selling yourself well here.</p>
        <ul class="res-list">${cv.missing.map((x) => row(nameAt(x), x.why)).join('')}</ul>` : ''}
      ${cv.says.length ? `<h3 class="res-sub">Your CV says this, and you don't</h3>
        <p class="res-lead">Your CV shows these, but you did not put them on top.</p>
        <ul class="res-list">${cv.says.map((x) => row(nameAt(x), x.line)).join('')}</ul>` : ''}
      ${cv.linkedin.length ? `<h3 class="res-sub">Your LinkedIn shows this, and your CV does not</h3>
        <ul class="res-list">${cv.linkedin.map((x) => row(nameAt(x), x.line)).join('')}</ul>` : ''}
      ${cv.fields.length ? `<h3 class="res-sub">Your work and your strengths</h3>
        <p class="res-lead">What your AI assumes your field rewards, next to how you ranked yourself.</p>
        <ul class="res-list">${cv.fields.map(fieldHTML).join('')}</ul>` : ''}
      <div class="res-folds">
        ${cv.shows.length ? `<details class="res-fold" data-fold="cv-shows"${foldOpen('cv-shows')}><summary>Everything your CV shows</summary>
          <ul class="res-list">${cv.shows.map((x) => row(nameAt(x), x.line)).join('')}</ul></details>` : ''}
        ${cv.hard.length || cv.soft.length ? `<details class="res-fold" data-fold="cv-skills"${foldOpen('cv-skills')}><summary>Skills from your CV</summary>
          ${cv.hard.length ? `<h4 class="res-mini">Hard skills</h4><ul class="res-list">${cv.hard.map(skill).join('')}</ul>` : ''}
          ${cv.soft.length ? `<h4 class="res-mini">Soft skills</h4><ul class="res-list">${cv.soft.map(skill).join('')}</ul>` : ''}</details>` : ''}
      </div>`
    : cv.read ? `<ul class="res-list">${cv.shows.map((x) => row(nameAt(x), x.line)).join('')}</ul>
      <p class="dir-note">These lines are from an earlier step. To see what your CV does not show, and what it says that you don't, do step 3 again.</p>
      <div><button type="button" class="btn btn-small" data-action="cv-go">Go to step 3</button></div>`
    : `<p class="dir-note">No CV here yet. Add it on step 3 and your AI will compare it with how you see yourself.</p>
      <div><button type="button" class="btn btn-small" data-action="cv-go">Add my CV</button></div>`;

  // 3. What his AI sees, and the questions it asked before answering.
  const aiHTML = r.made && (r.paragraph || r.personality || r.asked.length || r.answered.length) ? `<section class="res-part">
      <h2 class="pl-head">What your AI sees</h2>
      ${r.paragraph ? `<p class="dir-par">${esc(r.paragraph)}</p>` : ''}${r.personality ? `<p class="dir-par">${esc(r.personality)}</p>` : ''}
      ${r.asked.length || r.answered.length ? `<div class="res-folds"><details class="res-fold" data-fold="asked"${foldOpen('asked')}><summary>${r.asked.length && r.answered.length ? 'Questions between you and your AI' : r.asked.length ? 'Questions your AI asked you' : 'What you asked your AI'}</summary>
        ${r.asked.length ? `<ul class="res-list">${r.asked.map((x) => row(esc(x.q), x.a ? `You said: ${x.a}` : '')).join('')}</ul>` : ''}
        ${r.answered.length ? `${r.asked.length ? '<h4 class="res-mini">What you asked your AI</h4>' : ''}<ul class="res-list">${r.answered.map((x) => row(esc(x.q), `Your AI said: ${x.a}`)).join('')}</ul>` : ''}</details></div>` : ''}
    </section>` : '';

  // 4. More, folded.
  const from = `<details class="res-fold" data-fold="from"${ui.dirAdd ? ' open' : foldOpen('from')}><summary>Where each one shows up</summary>
      <ul class="dir-list">${r.evidence.map((c) => `<li><h3>${esc(R.STRENGTH_NAMES[c])}</h3>${evidenceHTML(R.summaryEvidence(d, c))}</li>`).join('')}</ul>
      ${mineFormHTML('strength', see.mineLeft.strength, r.addable)}
    </details>`;
  const madeAt = r.made ? new Date(d.summary.at) : null;
  const when = madeAt && !Number.isNaN(madeAt.getTime()) ? fmtDay(R.toDateKey(madeAt), { month: 'short', day: 'numeric', year: 'numeric' }) : '';
  const again = ui.dirAgain
    ? `<div class="dir-again"><p>Start the questionnaire fresh? Your stories, your CV lines and your own picks stay.</p>
        <div class="dir-row"><button type="button" class="btn btn-small btn-dark" data-action="sq-again-yes">Start fresh</button><button type="button" class="btn-link" data-action="sq-again-no">Keep these answers</button></div></div>`
    : '<button type="button" class="btn-link" data-action="sq-again">Take it again</button>';
  return `<div class="plan life dir res">
    ${back}
    <h1 class="plan-title">Your results</h1>
    ${notes.map((n) => `<p class="dir-note">${n}</p>`).join('')}
    <section class="res-part">
      <h2 class="pl-head">How you see yourself</h2>
      <p class="res-lead">From your answers, the strengths most like you. A shared number is a tie.</p>
      <ol class="res-top">${top}</ol>
      ${storySays}
      ${all}
      ${claudeNote ? `<p class="dir-note">${claudeNote}</p>` : ''}
    </section>
    <section class="res-part">
      <h2 class="pl-head">Your CV and you</h2>
      ${cvHTML}
    </section>
    ${aiHTML}
    <section class="res-part">
      <h2 class="pl-head">More</h2>
      <div class="res-folds">${from}</div>
      ${r.lessUsed.length ? `<p class="dir-note dir-less">Less used for now: ${esc(r.lessUsed.join(', '))}. Not weaknesses. Something to keep in mind before you choose a direction.</p>` : ''}
    </section>
    ${r.made || cv.read ? `${r.made ? `<p class="dir-when">${when ? `From your AI, ${esc(when)}.` : 'From your AI.'}</p>` : ''}<p class="dir-notice">${esc(r.notice)}</p>` : ''}
    ${hasUltimate() ? '' : `<div class="dir-go"><a class="btn btn-dark" href="#going">Next: Where I'm going</a></div>`}
    <div class="dir-foot">
      ${again}
      <p>How you see yourself today, not a verdict. Strengths grow with practice.</p>
    </div>
  </div>`;
}

function renderStrengths() {
  const d = dirNow();
  const pages = sqPages();
  const page = Math.min(Math.max(d.page || 0, 0), pages.length - 1);
  const answers = R.cleanStrengthAnswers(d.answers);
  const items = new Map(R.STRENGTH_ITEMS.map((i) => [i.p, i]));
  const last = page === pages.length - 1;
  const rows = pages[page].map((p) => {
    const text = R.strengthItemText(items.get(p).t);
    const btns = SCALE_WORDS.map((w, i) => `<button type="button" class="sq-dot" data-action="sq-answer" data-pos="${p}" data-v="${i + 1}" aria-pressed="${answers[p] === i + 1}" aria-label="${i + 1}, ${w}">${i + 1}</button>`).join('');
    return `<li class="sq-item" id="sqi-${p}">
      <p class="sq-text" id="sq-${p}">${esc(text)}</p>
      <div class="sq-scale" role="group" aria-labelledby="sq-${p}">${btns}</div>
      <div class="sq-ends" aria-hidden="true"><span>Not at all</span><span>Completely</span></div>
    </li>`;
  }).join('');
  return `<div class="plan life quiz">
    <div class="sq-top">
      <span class="sq-count">Page ${page + 1} of ${pages.length}</span>
      <a class="btn-link" href="#direction">Stop for now</a>
    </div>
    <div class="sq-bar" role="progressbar" aria-label="Questionnaire" aria-valuemin="1" aria-valuemax="${pages.length}" aria-valuenow="${page + 1}"><span style="width:${((page + 1) / pages.length) * 100}%"></span></div>
    ${page === 0 ? '<p class="sq-how">How well does each one describe you as you are now, not as you wish to be? Go with your first answer. There are no wrong answers.</p>' : ''}
    <ol class="sq-items">${rows}</ol>
    <p class="sq-msg" id="sq-msg" role="alert" hidden></p>
    <div class="sq-nav">
      ${page > 0 ? '<button type="button" class="btn" data-action="sq-back">Back</button>' : '<span></span>'}
      <button type="button" class="btn btn-dark" data-action="sq-next">${last ? (d.doneAt ? 'Done' : 'See my strengths') : 'Next'}</button>
    </div>
  </div>`;
}

// The stories of circle 1 (#stories) and the three stories about the future of circle 2 (#future).
const FUTURE_HELP = {
  y10: 'Where are you, what do you do all day, and who is with you? Tell it like one day in that life.',
  y3: 'What changed by then? What do you do, and what did you learn on the way?',
  m6: 'What will you have done in the next months? Be concrete: what, where and with whom.',
};
function storySet() {
  return currentTab() === 'future'
    ? { future: true, kinds: R.FUTURE_KINDS, idx: 'futureIdx', back: 'going' }
    : { future: false, kinds: R.STORY_KINDS, idx: 'storyIdx', back: 'direction' };
}
function wordsLine(text) {
  const w = R.futureWords(text);
  const { min, max } = R.FUTURE_WORDS;
  if (w.short) return `${w.n} ${w.n === 1 ? 'word' : 'words'}. Save opens at ${min}. Your draft is kept if you stop here.`;
  if (w.long) return `${w.n} words. ${max} at most, so shorten it a little to save.`;
  return `${w.n} words. Ready to save.`;
}

function renderStories() {
  const d = dirNow();
  const set = storySet();
  const kinds = set.kinds;
  if (ui[set.idx] === undefined || ui[set.idx] === null) {
    const firstOpen = kinds.findIndex((k) => !(storyOf(k.kind)?.text || '').trim());
    ui[set.idx] = firstOpen < 0 ? 0 : firstOpen;
  }
  const i = Math.min(Math.max(ui[set.idx], 0), kinds.length - 1);
  const k = kinds[i];
  const st = storyOf(k.kind);
  const saved = !!(st?.text || '').trim();
  const drafts = storyDrafts();
  const draft = drafts[k.kind] !== undefined ? drafts[k.kind] : (st?.text || '');
  const result = R.strengthResult(d);
  const top = [...result.top].sort((a, b) => R.STRENGTH_NAMES[a].localeCompare(R.STRENGTH_NAMES[b]));
  const tags = Array.isArray(st?.tags) ? st.tags : [];
  const last = i === kinds.length - 1;
  const tagHTML = !saved || set.future ? '' : top.length
    ? `<div class="st-tags"><h2 class="pl-head" id="st-tags-h">Which strengths does it show?</h2>
        <div class="st-tag-row" role="group" aria-labelledby="st-tags-h">${top.map((c) => `<button type="button" class="btn btn-small" data-action="story-tag" data-code="${c}" aria-pressed="${tags.includes(c)}">${esc(R.STRENGTH_NAMES[c])}</button>`).join('')}</div></div>`
    : '<p class="dir-note">Once the questionnaire is done, you can tag which strengths this story shows.</p>';
  afterRender.push(() => {
    const box = document.getElementById('st-text');
    if (box && ui.storyFocus) { box.focus(); ui.storyFocus = false; }
  });
  return `<div class="plan life st">
    <div class="sq-top">
      <span class="sq-count">Story ${i + 1} of ${kinds.length}</span>
      <a class="btn-link" href="#${set.back}">${(set.future ? futureTold() : storiesTold()) === kinds.length ? 'Done' : 'Stop for now'}</a>
    </div>
    <h1 class="st-q">${esc(k.title)}</h1>
    <p class="st-help">${esc(set.future ? FUTURE_HELP[k.kind] : STORY_HELP[k.kind])} Say it out loud, like telling a friend.</p>
    <div class="st-field">
      <label class="visually-hidden" for="st-text">${esc(k.title)}</label>
      <textarea class="input" id="st-text" rows="7" data-kind="${k.kind}" placeholder="Tap the mic and talk, or type.">${esc(draft)}</textarea>
      ${set.future ? `<p class="st-words" id="st-words" aria-live="polite">${esc(wordsLine(draft))}</p>` : ''}
      ${SpeechRec ? `<div class="st-mic">
        <label class="visually-hidden" for="st-lang">Language</label>
        <select class="input st-lang" id="st-lang"><option value="en-US">English</option><option value="es-PE" ${voiceLang() === 'es-PE' ? 'selected' : ''}>Español</option></select>
        <button type="button" class="btn btn-small mic" data-action="mic" data-target="st-text" data-lang="st-lang" aria-pressed="false">${MIC_ICON}<span>Start talking</span></button>
      </div>` : ''}
    </div>
    <div class="dir-row st-actions">
      <button type="button" class="btn btn-small ${saved ? '' : 'btn-dark'}" data-action="story-save">${saved ? 'Save changes' : 'Save'}</button>
      ${!saved ? `<button type="button" class="btn-link" data-action="story-next">Skip this one</button>` : ''}
      <button type="button" class="btn-link st-deeper" data-action="copy-story-probe" data-kind="${k.kind}">Go deeper with my AI</button>
    </div>
    <p class="dir-when st-deeper-hint">Your AI asks a few short questions, like why you felt something, then writes it back in your words.</p>
    ${tagHTML}
    <div class="sq-nav">
      ${i > 0 ? '<button type="button" class="btn" data-action="story-prev">Back</button>' : '<span></span>'}
      ${saved || i > 0 ? `<button type="button" class="btn ${saved ? 'btn-dark' : ''}" data-action="story-next">${last ? (set.future ? 'Find my direction' : 'See my strengths') : 'Next story'}</button>` : ''}
    </div>
  </div>`;
}

// A second tap within 0.7 s after a page change is ignored, so a double tap never skips a page
// or answers a statement on the next one.
function sqTooSoon() { return Date.now() - (ui.sqTurnAt || 0) < 700; }
function goSq(page) {
  ui.sqTurnAt = Date.now();
  const d = dirEdit();
  d.page = Math.min(Math.max(page, 0), sqPages().length - 1);
  persist();
  window.scrollTo(0, 0);
}

function storyText() {
  const box = document.getElementById('st-text');
  return box ? box.value : '';
}

// Joined into the one actions table below.
const DIRECTION_ACTIONS = {
  'sq-start': () => {
    const d = dirEdit();
    if (!d.startedAt) d.startedAt = new Date().toISOString();
    save(state);
    location.hash = 'strengths';
  },
  'sq-change': () => { dirEdit().page = 0; save(state); location.hash = 'strengths'; },
  // One tap saves at once; the same tap again clears it. No redraw, so the page never jumps.
  'sq-answer': (el) => {
    if (sqTooSoon()) return;
    const d = dirEdit();
    const pos = Number(el.dataset.pos);
    const v = Number(el.dataset.v);
    if (!d.startedAt) d.startedAt = new Date().toISOString();
    if (d.answers[pos] === v) delete d.answers[pos]; else d.answers[pos] = v;
    el.parentElement.querySelectorAll('.sq-dot').forEach((b) => b.setAttribute('aria-pressed', String(d.answers[pos] === Number(b.dataset.v))));
    const msg = document.getElementById('sq-msg');
    // Once the missing ones are marked, clearing an answer marks that statement again.
    document.getElementById(`sqi-${pos}`)?.classList.toggle('sq-missing', !d.answers[pos] && !!(msg && !msg.hidden));
    if (msg && !msg.hidden) {
      const left = document.querySelectorAll('.sq-item.sq-missing').length;
      if (!left) msg.hidden = true;
      else msg.textContent = left === 1 ? 'One is not answered yet. Pick the number closest to you.' : `${left} are not answered yet. Pick the number closest to you.`;
    }
    if (!save(state)) toast('Could not save on this device. Download a backup from Settings.');
  },
  'sq-next': () => {
    if (sqTooSoon()) return;
    const d = dirEdit();
    // v2.11 (Irina's point, his decision): every statement on the page is answered before Next.
    // "Stop for now" and Back always work. The ones left are marked, and the first comes into view.
    const answered = R.cleanStrengthAnswers(d.answers);
    const left = sqPages()[Math.min(Math.max(d.page || 0, 0), sqPages().length - 1)].filter((p) => !answered[p]);
    if (left.length) {
      left.forEach((p) => document.getElementById(`sqi-${p}`)?.classList.add('sq-missing'));
      const msg = document.getElementById('sq-msg');
      if (msg) { msg.textContent = left.length === 1 ? 'One is not answered yet. Pick the number closest to you.' : `${left.length} are not answered yet. Pick the number closest to you.`; msg.hidden = false; }
      document.getElementById(`sqi-${left[0]}`)?.scrollIntoView({ block: 'center', behavior: 'smooth' });
      return;
    }
    const lastPage = sqPages().length - 1;
    if ((d.page || 0) < lastPage) { goSq((d.page || 0) + 1); return; }
    const first = !d.doneAt;
    if (first) d.doneAt = new Date().toISOString();
    ui.sqTurnAt = Date.now();
    d.page = 0;
    ui.storyIdx = null;
    save(state);
    location.hash = first && storiesTold() < R.STORY_KINDS.length ? 'stories' : R.strengthResults(dirNow()).ready ? 'results' : 'direction';
  },
  'sq-back': () => { if (!sqTooSoon()) goSq((dirNow().page || 0) - 1); },
  'sq-again': () => { ui.dirAgain = true; render(); },
  'sq-again-no': () => { ui.dirAgain = false; render(); },
  'sq-again-yes': () => {
    const d = dirEdit();
    const r = R.strengthResult(d);
    if (d.doneAt) d.earlier.push({ round: d.round, doneAt: d.doneAt, top: r.top, bottom: r.bottom });
    Object.assign(d, { round: d.round + 1, answers: {}, pageSecs: {}, page: 0, startedAt: new Date().toISOString(), doneAt: null });
    ui.dirAgain = false;
    save(state);
    location.hash = 'strengths';
  },
  'story-save': () => {
    const box = document.getElementById('st-text');
    if (!box) return;
    stopMic();
    const text = box.value.trim();
    const kind = box.dataset.kind;
    // A story about the future is saved only between 150 and 1000 words (his decision, Dec 8). The draft stays.
    if (R.FUTURE_KINDS.some((k) => k.kind === kind)) {
      const w = R.futureWords(text);
      const clearing = !text && R.latestStory(dirNow().stories, kind);
      if (!w.ok && !clearing) { keepStoryDraft(); toast(w.short ? `Save opens at ${R.FUTURE_WORDS.min} words. You have ${w.n}, and your draft is kept.` : `${R.FUTURE_WORDS.max} words at most. You have ${w.n}, and your draft is kept.`); return; }
    }
    const d = dirEdit();
    let st = R.latestStory(d.stories, kind);
    if (!text && !st) { toast('Say or type a few words first.'); return; }
    const now = new Date().toISOString();
    if (!st) { st = { id: newId(), kind, text: '', tags: [], at: now }; d.stories.push(st); }
    st.text = text;
    st.upd = now;
    setStoryDraft(kind, null);
    persist([text ? 'Saved.' : 'Cleared.']);
  },
  'story-tag': (el) => {
    const st = R.latestStory(dirEdit().stories, R.STORY_KINDS[ui.storyIdx || 0].kind);
    if (!st) return;
    const code = el.dataset.code;
    st.tags = st.tags.includes(code) ? st.tags.filter((c) => c !== code) : [...st.tags, code];
    st.upd = new Date().toISOString();
    persist();
  },
  'story-next': () => {
    stopMic();
    keepStoryDraft();
    const set = storySet();
    if ((ui[set.idx] || 0) >= set.kinds.length - 1) {
      ui[set.idx] = null;
      // After the last story about the future: land on step 3, where the interview starts (v2.11).
      if (set.future && futureTold() === 3) ui.scrollTo = 'going-step3';
      location.hash = set.future ? 'going' : R.strengthResults(dirNow()).ready ? 'results' : 'direction';
      return;
    }
    ui[set.idx] = (ui[set.idx] || 0) + 1;
    render();
    window.scrollTo(0, 0);
  },
  'story-prev': () => {
    stopMic();
    keepStoryDraft();
    const set = storySet();
    ui[set.idx] = Math.max((ui[set.idx] || 0) - 1, 0);
    render();
    window.scrollTo(0, 0);
  },
  'copy-summary-prompt': () => (ui.docBusy ? toast('Still reading your file. One moment, then copy.') : copyPrompt('summary', R.summaryPrompt(dirNow(), cvFiles()), cvFiles().cv
    ? 'Copied, with your CV. Paste it into your AI and answer its questions. Then paste its answer here.'
    : 'Copied. Paste it into your AI and attach your CV there (or paste it under the prompt). Then paste its answer here.')),
  'doc-remove': (el) => { setCvFile(el.dataset.kind, null); toast('Removed from this device.'); render(); },
  'copy-direction-prompt': () => copyPrompt('direction', R.directionPrompt(dirNow()), 'Copied. Paste it into your AI and answer its questions. When you say "done", paste its answer here.'),
  'copy-plan-prompt': () => (ui.docBusy ? toast('Still reading your file. One moment, then copy.') : copyPrompt('plan', R.planPrompt(dirNow(), state.goals, cvFiles()), cvFiles().cv
    ? 'Copied, with your CV. Paste it into your AI. It may ask you a few questions. Then paste its answer here.'
    : 'Copied. Paste it into your AI, with your CV under it if you can. It may ask you a few questions. Then paste its answer here.')),
  // The plan's "this week" and "do now" become tasks under one goal (his 3 to 6 month horizon).
  'plan-tasks': () => {
    const d = dirNow();
    const items = R.planTasks(R.planView(d));
    if (!items.length) { toast('Nothing to add yet.'); return; }
    const g = R.planGoal(d, state.goals);
    const nowIso = new Date().toISOString();
    let goalId = g.existingId;
    let madeGoal = false;
    if (!goalId) {
      if (state.goals.length >= S().maxGoals) { toast('You have 10 goals, the limit. Remove one, then try again.'); return; }
      goalId = newId();
      madeGoal = true;
    }
    const fresh = [];
    let kept = 0;
    items.forEach((p) => {
      const t = {
        id: newId(), status: 'open', createdAt: nowIso, lastTouchedAt: nowIso, pushCount: 0,
        title: p.title, goalId, goalBy: 'me', important: true, deadline: '',
        minutes: p.minutes || 15, firstSteps: p.firstSteps.length ? p.firstSteps : R.templateSteps(p.title, 'everywhere'), firstStep: '', stepsBy: p.firstSteps.length ? 'me' : 'template', place: 'everywhere',
        destination: '', fixedDate: '', fixedTime: null, needs: [], source: p.source, computer: true,
      };
      Object.assign(t, R.levelFields(t, todayKey(), S()));
      if (R.validateTask(t, [...state.tasks, ...fresh], todayKey(), S()).length) { kept += 1; return; }
      fresh.push(t);
    });
    if (!fresh.length) { toast('They are all in your list already.'); return; }
    if (madeGoal) state.goals.push({ id: goalId, title: g.title, why: g.why || 'This is where my plan points.', createdAt: nowIso });
    state.tasks.push(...fresh);
    ui.lastGoal = goalId;
    persist([`${fresh.length} task${fresh.length === 1 ? '' : 's'} added under "${g.title}"${kept ? ` (${kept} already in your list)` : ''}. You will find them in Plan my day.`]);
  },
  'plan-copy': async (el) => {
    const v = R.planView(dirNow());
    const i = Number(el.dataset.i);
    const text = el.dataset.what === 'cv' ? (v.cvLines[i] || {}).line : (v.reach[i] || {}).message;
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast('Copied.'); } catch { showCopyBox(text, 'Copy this'); }
  },
  'share-plan': async () => {
    const v = R.planView(dirNow());
    if (!v.made) return;
    const text = R.planShareText(v, dateWord(v.at));
    if (navigator.share) {
      try { await navigator.share({ title: 'My plan', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a message or an email.'); }
    catch { showCopyBox(text, 'Copy your plan'); }
  },
  // "Go deeper with my AI" on a story: it asks a few short questions, then writes the story back in his words.
  'copy-story-probe': async (el) => {
    const text = R.storyProbePrompt(el.dataset.kind, storyText());
    if (!text) return;
    try { await navigator.clipboard.writeText(text); toast('Copied. Talk it through with your AI (voice works well), then paste the finished story into the box here.'); }
    catch { showCopyBox(text, 'Copy this prompt'); }
  },
  'copy-world-prompt': () => copyPrompt('world', R.worldPrompt(dirNow(), state.goals), 'Copied. Paste it into your AI, with your CV under it if you like, then paste its answer here.'),
  'sum-open': (el) => { setPasteKind(el.dataset.kind || 'summary'); ui.sumOpen = true; render(); document.getElementById('sum-text')?.focus(); },
  // From the results: back to step 3, where the CV is added and the prompt copied.
  'cv-go': () => {
    ui.scrollTo = 'dir-docs';
    location.hash = 'direction';
  },
  'sum-close': () => { ui.sumOpen = false; ui.sumMsg = ''; ui.sumFix = ''; render(); },
  // Reads what his Claude answered. A broken answer saves nothing: the text stays and a message says why.
  'sum-read': () => {
    const box = document.getElementById('sum-text');
    const expect = pasteFor();
    const r = R.readReply(box ? box.value : '', { expect, direction: dirNow(), files: cvFiles() });
    if (!r.ok) {
      // Kept in ui so a redraw shows them again; the keyboard is not opened again on a phone.
      ui.sumMsg = r.message;
      ui.sumFix = r.fix || '';
      const msg = document.getElementById('sum-msg');
      if (msg) { msg.textContent = r.message; msg.hidden = false; msg.scrollIntoView({ block: 'nearest' }); }
      const fix = document.getElementById('sum-fix');
      if (fix) fix.hidden = !ui.sumFix;
      if (box) box.setAttribute('aria-invalid', 'true');
      return;
    }
    const d = dirEdit();
    if (r.kind === 'summary') state.direction = R.withSummary(d, r.data);
    else if (r.kind === 'direction') d.analysis = r.data;
    else if (r.kind === 'world') d.world = r.data;
    else if (r.kind === 'plan') d.plan = r.data;
    ui.sumDraft = '';
    ui.sumMsg = '';
    ui.sumFix = '';
    // An answer for another step is kept for that step; the box stays open for this one.
    const here = r.kind === expect;
    ui.sumOpen = !here;
    const noCv = r.kind === 'summary' && r.data.cvRead === false;
    const assessed = R.assessment(dirNow()).ready;
    const said = !here ? `This answer is for another step, "${R.REPLY_KINDS[r.kind].title}", so it is kept there. Paste the answer for this step here.`
      : noCv ? 'Your results are ready. No CV came through: to add it, copy the prompt again and paste your CV under it.'
      : r.kind === 'world' && !assessed ? `Saved. Your assessment also needs ${andList(circlesMissing())}.`
      : r.kind === 'world' && R.planView(dirNow()).stale ? 'Your market read is new. Your plan is out of date now: make it again.'
      : { summary: 'Your results are ready.', direction: 'Your ultimate goal is ready.', world: 'Your assessment is ready.', plan: 'Your plan is ready.' }[r.kind];
    const left = here && r.note && !noCv ? ` ${r.note}` : '';
    persist([`${said}${left}`]);
    if (!here) return;
    if (r.kind === 'direction') document.getElementById('going-goal')?.scrollIntoView({ block: 'start', behavior: 'smooth' });
    else if (r.kind === 'summary') location.hash = 'results';
    else if (r.kind === 'plan') { if (currentTab() === 'myplan') window.scrollTo(0, 0); else location.hash = 'myplan'; }
    else if (assessed && currentTab() !== 'myplan') location.hash = 'assessment';
  },
  'copy-fix-note': async () => {
    const text = ui.sumFix || R.fixNote(pasteFor());
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your AI, then paste its new answer here.'); }
    catch { showCopyBox(text, 'Copy this note'); }
  },
  // "Where I am now": what he typed wins over what the CV said; a field left as the CV said it stays the CV's.
  'now-open': () => { ui.nowOpen = true; ui.nowDraft = nowDraftKept(); render(); document.getElementById('now-live')?.focus(); },
  'now-cancel': () => { ui.nowOpen = false; ui.nowDraft = null; keepNowDraft(null); render(); },
  'now-save': () => {
    const d = dirEdit();
    const view = R.nowView(d);
    const at = new Date().toISOString();
    const own = d.now && typeof d.now === 'object' && !Array.isArray(d.now) ? d.now : {};
    let changed = false;
    view.forEach((f) => {
      const v = (document.getElementById(`now-${f.key}`)?.value || '').trim().slice(0, 300);
      if (f.from === 'cv' && v === f.text) return;
      // Emptying what the CV said keeps it empty (v2.11).
      if (f.from && !v) {
        own.cleared = { ...(own.cleared || {}), [f.key]: true };
        if (own[f.key]) own[f.key] = '';
        changed = true;
        return;
      }
      if (v && own.cleared && own.cleared[f.key]) { own.cleared = { ...own.cleared }; delete own.cleared[f.key]; changed = true; }
      if ((own[f.key] || '') !== v) { own[f.key] = v; changed = true; }
    });
    const text = (document.getElementById('now-extra')?.value || '').trim().slice(0, 1000);
    own.extra = Array.isArray(own.extra) ? own.extra : [];
    const ex = own.extra.find((x) => x && !x.gone);
    if (ex && ex.text !== text) { if (text) ex.text = text; else ex.gone = true; ex.upd = at; changed = true; }
    else if (!ex && text) { own.extra.push({ id: newId(), text, at, upd: at }); changed = true; }
    ui.nowOpen = false;
    ui.nowDraft = null;
    keepNowDraft(null);
    if (!changed && (own.upd || own.checked)) { render(); return; } // nothing new: no save
    // Saved with no change (he checked what the CV filled in): step 1 is done, but nothing changed,
    // so the interview is not out of date (v2.11).
    if (!changed) { own.checked = at; d.now = own; persist(['Saved.']); return; }
    own.upd = at;
    d.now = own;
    persist(['Saved.']);
  },
  // The assessment, to send to someone. His choice: the phone's share sheet, or copied.
  'share-results': async () => {
    const v = R.assessment(dirNow());
    if (!v.ready) return;
    const text = R.shareText(v, dateWord(v.at));
    if (navigator.share) {
      try { await navigator.share({ title: 'My assessment', text }); return; } catch (e) { if (e && e.name === 'AbortError') return; }
    }
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it in a message or an email.'); }
    catch { showCopyBox(text, 'Copy your assessment'); }
  },
  // Cleared, not deleted, so the other device's older lines do not come back on the next sync.
  'cv-clear': () => { dirEdit().cv = { at: new Date().toISOString(), items: [] }; persist(['CV lines cleared.']); },
  'mine-open': (el) => { ui.dirAdd = el.dataset.side; render(); const s = document.getElementById('mine-code'); if (s) s.focus(); },
  'mine-cancel': () => { ui.dirAdd = null; render(); },
  'mine-save': (el) => {
    const side = el.dataset.side;
    const code = document.getElementById('mine-code')?.value;
    const whyBox = document.getElementById('mine-why');
    const why = (whyBox?.value || '').trim();
    if (!why) { whyBox?.setAttribute('aria-invalid', 'true'); whyBox?.focus(); toast('Add one line on why you see it.'); return; }
    const d = dirEdit();
    if (!R.STRENGTH_NAMES[code] || R.strengthsISee(d).mineLeft[side] <= 0) return;
    const now = new Date().toISOString();
    d.mine.push({ id: newId(), code, side, why: why.slice(0, 300), at: now, upd: now });
    ui.dirAdd = null;
    persist();
  },
  'mine-remove': (el) => {
    const m = dirEdit().mine.find((x) => x.id === el.dataset.id);
    if (!m) return;
    m.gone = true;
    m.upd = new Date().toISOString();
    persist();
  },
};

// What he said or typed in a story is kept through any redraw until he saves it.
// Also kept on this device (not synced) until he saves, so a reload or a closed tab never loses it.
const DRAFTS_KEY = 'personal-io:story-drafts';
function storyDrafts() {
  if (!ui.storyDrafts) { try { ui.storyDrafts = JSON.parse(localStorage.getItem(DRAFTS_KEY) || '{}') || {}; } catch { ui.storyDrafts = {}; } }
  return ui.storyDrafts;
}
function setStoryDraft(kind, text) {
  const d = storyDrafts();
  if (text === null) delete d[kind]; else d[kind] = text;
  try { localStorage.setItem(DRAFTS_KEY, JSON.stringify(d)); } catch { /* storage blocked */ }
}
function keepStoryDraft() {
  const box = document.getElementById('st-text');
  if (!box) return;
  setStoryDraft(box.dataset.kind, box.value);
  const words = document.getElementById('st-words');
  if (words) words.textContent = wordsLine(box.value);
}
// Every fold on the Direction page stays as he left it through a redraw (foldOpen).
document.addEventListener('toggle', (e) => {
  const key = e.target && e.target.dataset ? e.target.dataset.fold : null;
  if (key) { ui.dirFolds = ui.dirFolds || {}; ui.dirFolds[key] = e.target.open; }
}, true);
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'st-text') keepStoryDraft();
  if (e.target && /^now-(live|doing|before|extra)$/.test(e.target.id)) { ui.nowDraft = ui.nowDraft || {}; ui.nowDraft[e.target.id.slice(4)] = e.target.value; keepNowDraft(ui.nowDraft); }
  if (e.target && e.target.id === 'sum-text') {
    ui.sumDraft = e.target.value;
    // A new paste: the message about the last one goes away.
    if (ui.sumMsg) {
      ui.sumMsg = '';
      ui.sumFix = '';
      const msg = document.getElementById('sum-msg'); if (msg) msg.hidden = true;
      const fix = document.getElementById('sum-fix'); if (fix) fix.hidden = true;
    }
  }
  if (e.target && (e.target.id === 'mine-why' || e.target.id === 'sum-text')) e.target.removeAttribute('aria-invalid');
});

// ----- backlog -----

function renderBacklog() {
  const done = state.tasks.filter((t) => t.status === 'done').sort((a, b) => (b.doneAt || '').localeCompare(a.doneAt || ''));
  const trashed = state.tasks.filter((t) => t.status === 'trashed').sort((a, b) => (b.trashedAt || '').localeCompare(a.trashedAt || ''));
  const log = [...state.log].reverse().slice(0, 30);
  const resultWord = { done: 'Done', working: 'Still working', not_started: 'Not started' };
  return `
  <section class="page-head">
    <div><h1>Tasks</h1><div class="sub">Everything waiting for its turn.</div></div>
  </section>
  <div class="cols">
    <section class="col" style="flex: 1.4 1 420px">
      <div class="col-head"><h2>Tasks and their priorities</h2><button class="btn btn-small" data-action="new-task">+ Task with details</button></div>
      ${backlogGroupsHTML({ full: true })}
    </section>
    <section class="col" style="flex: 1 1 320px">
      <div class="col-head"><h2>Record</h2><span class="meta">How your blocks went</span></div>
      <div class="card table-scroll">
        ${log.length ? `<table class="record"><thead><tr><th>When</th><th>Task</th><th>Result</th></tr></thead><tbody>
          ${log.map((l) => `<tr><td class="mono">${esc(l.date ? fmtDay(l.date) : l.at.slice(0, 10))}</td><td>${esc(l.title)}</td><td>${resultWord[l.result]}${l.reason ? `<div class="hint">${esc(l.reason)}</div>` : ''}${l.leftOff ? `<div class="hint">Left off: ${esc(l.leftOff)}</div>` : ''}</td></tr>`).join('')}
        </tbody></table>` : '<div class="empty">Your block reviews will show up here.</div>'}
      </div>
      ${(state.journal || []).length ? `<div class="col-head"><h2>Day notes</h2></div>
      <div class="card list">${[...state.journal].reverse().slice(0, 10).map((j) => `<div class="item"><div class="item-main"><span class="mono">${esc(fmtDay(j.date))}</span><span>${esc(j.text)}</span></div></div>`).join('')}</div>` : ''}
      ${trashed.length ? `<div class="col-head"><h2>Trash</h2><span class="meta">Emptied after 30 days</span></div>
      <div class="card list">${trashed.slice(0, 10).map((t) => `<div class="item"><div class="item-main"><span class="item-title" style="color: var(--ink-2)">${esc(t.title)}</span></div>
        <button class="btn btn-small" data-action="untrash-task" data-id="${t.id}">Restore</button></div>`).join('')}</div>` : ''}
      <div class="col-head"><h2>Done</h2><span class="meta">${done.length} tasks</span></div>
      <div class="card list">${done.slice(0, ui.showDone ? 200 : 5).map((t) => `
        <div class="item"><div class="item-main"><span class="item-title" style="text-decoration: line-through; color: var(--muted)">${esc(t.title)}</span>
        <div class="item-meta">${esc(goal(t.goalId)?.title || '')}</div></div>
        <button class="btn btn-small" data-action="reopen-task" data-id="${t.id}">Reopen</button></div>`).join('') || '<div class="item"><span class="hint">Nothing finished yet.</span></div>'}
      ${done.length > 5 ? `<div class="item"><button class="btn-link" data-action="toggle-done">${ui.showDone ? 'Show less' : 'Show all'}</button></div>` : ''}
      </div>
    </section>
  </div>`;
}

// ---------- modals ----------

function openModal(html, wide = false) {
  modal.classList.toggle('wide', wide);
  modal.innerHTML = html;
  if (!modal.open) modal.showModal();
  const first = modal.querySelector('input, select, textarea');
  if (first) first.focus();
}
function closeModal() { modal.close(); modal.innerHTML = ''; }

function taskFormHTML(t, opts) {
  const draft = t || { priority: 'nice', place: 'everywhere', goalId: opts.goalId || state.goals[0]?.id, minutes: 30, ...(opts.prefill || {}) };
  const pressed = (v, cur) => `aria-pressed="${v === cur}"`;
  const steps = stepsOf(draft);
  const mode = draft.stepsBy === 'me' ? 'me' : 'suggest';
  const computer = draft.computer !== undefined ? !!draft.computer : draft.place !== 'commute';
  const calDay = draft.fixedDate || opts.dayKey || draft.deadline || todayKey();
  return `
  <form class="modal" data-form="task" data-goal0="${esc(draft.goalId || '')}" data-id="${t ? t.id : ''}" data-day="${esc(opts.dayKey || '')}" data-event-ref="${esc(draft.eventRef && !t ? JSON.stringify(draft.eventRef) : '')}" novalidate>
    <div class="modal-head"><h2 id="modal-title">${t ? 'Edit task' : 'New task'}</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="errors" hidden></div>
    <div class="modal-cols">
    <div class="modal-main">
    <div class="field"><label for="f-title">What is the task?</label>
      <input class="input" id="f-title" name="title" value="${esc(draft.title || '')}" placeholder="Find emails for 3 climate investors" style="font-weight:600"></div>
    <div class="row">
      <div class="field"><label for="f-goal">Which goal does it serve?</label>
        <select class="input" id="f-goal" name="goalId">${state.goals.map((g) => `<option value="${g.id}" ${g.id === draft.goalId ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}</select></div>
      <div class="field"><span class="field-label" id="f-imp-l">Important?</span>
        <div class="seg" role="group" aria-labelledby="f-imp-l" data-group="important">
          <button type="button" data-value="yes" ${pressed(true, R.isImportant(draft))}>★ Yes</button>
          <button type="button" data-value="no" ${pressed(false, R.isImportant(draft))}>Not now</button>
        </div></div>
    </div>
    <div class="row">
      <div class="field"><label for="f-deadline" id="f-deadline-label">Deadline (optional)</label>
        <input class="input" type="date" id="f-deadline" name="deadline" value="${esc(draft.deadline || '')}" data-change="form-deadline"></div>
      <div class="field"><label for="f-minutes">How long will it take? (minutes)</label>
        <input class="input" type="number" min="5" step="5" id="f-minutes" name="minutes" value="${esc(draft.minutes || '')}" data-change="form-cal-redraw">
        <span class="hint">Your best guess is enough. The plan finds the time.</span></div>
    </div>

    ${draft.progress ? `<div class="note note-info"><strong>Last time you left off:</strong> ${esc(draft.progress)}</div>` : ''}
    <section class="card card-pad" aria-label="First minute" style="display:flex; flex-direction:column; gap:10px">
      <div style="display:flex; justify-content:space-between; align-items:center; gap:8px; flex-wrap:wrap">
        <strong>First minute: 3 tiny steps to start</strong>
        <div class="pills" data-group="stepsBy">
          <button type="button" data-value="me" ${pressed('me', mode)}>I'll write them</button>
          <button type="button" data-value="suggest" ${pressed('suggest', mode)}>Suggest it</button>
        </div>
      </div>
      <div class="field"><span class="field-label" id="f-comp-l">Is it done on a computer?</span>
        <div class="pills" role="group" aria-labelledby="f-comp-l" data-group="computer">
          <button type="button" data-value="yes" ${pressed(true, computer)}>On a computer</button>
          <button type="button" data-value="no" ${pressed(false, computer)}>Away from the computer</button>
        </div></div>
      <div class="claude-row" ${mode === 'suggest' ? '' : 'hidden'}>
        <button type="button" class="btn btn-small" data-action="ask-claude">Suggest again</button>
        <span class="hint claude-status">${AI.hasKey() ? 'Steps fill in as you type the name. Claude makes them fit the task.' : 'Steps fill in as you type the name. For smarter ones, add a Claude key in Settings.'}</span>
      </div>
      ${[0, 1, 2].map((i) => `
        <div class="step-input"><span class="step-n">${i + 1}</span>
          <label class="visually-hidden" for="f-step${i}">Step ${i + 1}</label>
          <input class="input" id="f-step${i}" name="step${i}" value="${esc(steps[i] || '')}" placeholder="${['Close other windows and put the phone face down', 'Open the document or site you need', 'Do the very first action, like typing the heading'][i]}"></div>`).join('')}
    </section>

    <section aria-label="What this task needs" style="display:flex; flex-direction:column; gap:8px">
      <strong>What this task needs</strong>
      <table class="needs-table"><tbody>
        <tr><th scope="row">Where can I do it?</th><td>
          <div class="pills" data-group="place">
            <button type="button" data-value="everywhere" ${pressed('everywhere', draft.place)}>Everywhere</button>
            <button type="button" data-value="silent" ${pressed('silent', draft.place)}>Requires silent space</button>
            <button type="button" data-value="commute" ${pressed('commute', draft.place)}>Requires commuting</button>
          </div>
          <div class="row commute-fields" style="margin-top:10px" ${draft.place === 'commute' ? '' : 'hidden'}>
            <div class="field"><label for="f-dest">Where to</label><input class="input" id="f-dest" name="destination" value="${esc(draft.destination || '')}" placeholder="Ferry Building, SF"></div>
          </div>
          <div class="hint commute-fields" ${draft.place === 'commute' ? '' : 'hidden'}>Adds ${S().commuteMinutes} min of commute before it on your calendar.</div>
        </td></tr>
        <tr><th scope="row">Fixed time? (optional)</th><td>
          <div class="row" style="gap:8px">
            <div class="field" style="flex: 1 1 140px"><label for="f-date">Day</label>
              <input class="input" type="date" id="f-date" name="fixedDate" value="${esc(draft.fixedDate || '')}" data-change="form-cal-day"></div>
            <div class="field" style="flex: 1 1 200px"><span class="field-label">Time</span>
              ${timePickerHTML('fixedTime', draft.fixedTime, { id: 'f-time', optional: true })}</div>
          </div>
          <span class="hint">Only if it must happen at a set time, like a meeting. Drag on the calendar to pick the time and length. Leave it empty and the plan puts it in a deep work block.</span>
          <button type="button" class="btn-link" data-action="clear-fixed">Clear the fixed time</button>
        </td></tr>
        <tr><th scope="row">To get it done</th><td>
          <div class="field"><label class="visually-hidden" for="f-needs">To get it done</label>
          <textarea class="input" id="f-needs" name="needs" placeholder="One per line. Claude can fill this from the task and its goal.">${esc((draft.needs || []).map((n) => n.text).join('\n'))}</textarea></div>
        </td></tr>
      </tbody></table>
    </section>
    </div>
    <aside class="modal-side" aria-label="Calendar for the day">
      <div class="side-cal-head">
        <button type="button" class="btn btn-ghost icon-btn" data-action="side-cal-move" data-step="-1" aria-label="Previous day">‹</button>
        <strong id="side-cal-title">${esc(fmtDay(calDay, { weekday: 'long', month: 'short', day: 'numeric' }))}</strong>
        <button type="button" class="btn btn-ghost icon-btn" data-action="side-cal-move" data-step="1" aria-label="Next day">›</button>
      </div>
      <span class="hint side-hint"><span class="for-mouse">Press and drag down to set the time and length.</span><span class="for-touch">Tap a time to start the task there. It keeps the length above.</span></span>
      <div class="side-note" hidden></div>
      <div id="side-cal" data-day="${calDay}"></div>
    </aside>
    </div>
    <div class="modal-foot">
      ${t ? '<button type="button" class="btn" data-action="delete-task" style="color: var(--error)">Delete</button>' : ''}
      <button type="button" class="btn" data-action="copy-task" style="margin-right:auto" title="Save, then start a copy named Part 2">Save and copy as Part 2</button>
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">${opts.dayKey ? 'Save and add to day' : 'Save task'}</button>
    </div>
  </form>`;
}

const SIDE = { px: 28, startHour: 7, endHour: 22 };

// The task you are editing, drawn on the side calendar once it has a fixed day and time.
function draftCalendarItem(key) {
  const form = modal.querySelector('form[data-form="task"]');
  if (!form) return [];
  const date = form.querySelector('#f-date').value;
  const time = readTime(form, 'fixedTime');
  if (date !== key || !time) return [];
  const minutes = Number(form.querySelector('#f-minutes').value) || 30;
  return [{ start: R.toMinutes(time), minutes, cls: 'ev-draft', title: form.querySelector('#f-title').value.trim() || 'This task', sub: `${t12(time)} - ${t12m(R.toMinutes(time) + minutes)}` }];
}

function setSideDay(key) {
  const side = modal.querySelector('#side-cal');
  if (!side || !key) return;
  side.dataset.day = key;
  modal.querySelector('#side-cal-title').textContent = fmtDay(key, { weekday: 'long', month: 'short', day: 'numeric' });
  refreshSideCalendar();
}

function refreshSideCalendar() {
  const el = modal.querySelector('#side-cal');
  if (!el) return;
  const key = el.dataset.day;
  const extra = draftCalendarItem(key);
  const note = modal.querySelector('.side-note');
  const fixedDate = modal.querySelector('#f-date')?.value;
  const fixedTime = modal.querySelector('form[data-form="task"]') ? readTime(modal.querySelector('form[data-form="task"]'), 'fixedTime') : null;
  if (note) {
    const away = fixedDate && fixedTime && fixedDate !== key;
    note.hidden = !away;
    note.innerHTML = away ? `This task is set for ${esc(fmtDay(fixedDate))} at ${t12(fixedTime)}. <button type="button" class="btn-link" data-action="side-cal-fixed">Show that day</button>` : '';
  }
  const cached = G.isConfigured() ? G.cachedDay(key) : null;
  el.innerHTML = timelineHTML([...ioItems(key), ...extra, ...(cached ? googleItems(key, cached) : [])], SIDE);
  fillCalendar('side-cal', key, { ...SIDE, extra });
}

// Fills the 3 steps from the template, unless you already wrote your own.
function autoSteps(form, { force = false } = {}) {
  if (pressedValue(form, 'stepsBy') === 'me') return;
  const title = form.querySelector('#f-title').value.trim();
  if (!title) return;
  const inputs = [0, 1, 2].map((i) => form.querySelector(`#f-step${i}`));
  const untouched = inputs.every((inp) => !inp.value.trim() || inp.dataset.auto === inp.value);
  if (!untouched && !force) return;
  const steps = R.templateSteps(title, pressedValue(form, 'place'), pressedValue(form, 'computer') !== 'no');
  inputs.forEach((inp, i) => { inp.value = steps[i]; inp.dataset.auto = steps[i]; });
}

// A second part of the same task, for buffer time: same goal, length and steps, no fixed time.
function openCopyOf(t) {
  const prefill = {
    title: R.nextPartTitle(t.title, state.tasks), goalId: t.goalId, goalBy: t.goalBy, priority: t.priority, deadline: t.deadline,
    minutes: t.minutes, place: t.place, destination: t.destination, computer: t.computer,
    firstSteps: [...(t.firstSteps || [])], stepsBy: t.stepsBy, needs: (t.needs || []).map((n) => ({ ...n, done: false })),
  };
  openModal(taskFormHTML(null, { prefill }), true);
  refreshSideCalendar();
  toast(`Saved. Now the copy: ${prefill.title}.`);
}

async function askClaude() {
  const form = modal.querySelector('form[data-form="task"]');
  const status = form.querySelector('.claude-status');
  const title = form.querySelector('#f-title').value.trim();
  if (!title) { status.textContent = 'Write the task name first.'; return; }
  const g = goal(form.querySelector('#f-goal').value);
  const place = pressedValue(form, 'place');
  const computer = pressedValue(form, 'computer') !== 'no';
  if (!AI.hasKey()) {
    // No Claude key: fill a simple template so there is always a way to start.
    autoSteps(form, { force: true });
    const needs = form.querySelector('#f-needs');
    if (!needs.value.trim()) needs.value = AI.FALLBACK_NEEDS;
    status.textContent = 'Simple steps filled in. Edit them to fit. For smarter ones, add a Claude key in Settings.';
    return;
  }
  status.textContent = 'Asking Claude...';
  const btn = form.querySelector('[data-action="ask-claude"]');
  btn.disabled = true;
  const inputs = [0, 1, 2].map((i) => form.querySelector(`#f-step${i}`));
  const before = inputs.map((inp) => inp.value);
  try {
    const out = await AI.suggestForTask({
      title, goal: g?.title, why: g?.why,
      minutes: Number(form.querySelector('#f-minutes').value) || null,
      place: R.PLACES[place] || null,
      computer,
    });
    if (!form.isConnected || form.querySelector('#f-title').value.trim() !== title) return; // the name changed; a newer answer will come
    let kept = 0;
    out.firstSteps.forEach((s, i) => {
      const inp = inputs[i];
      if (!inp) return;
      if (inp.value !== before[i]) { kept += 1; return; } // you typed here while Claude was thinking
      inp.value = s; inp.dataset.auto = s;
    });
    if (kept) { status.textContent = 'Done. Your own steps were kept.'; return; }
    const needs = form.querySelector('#f-needs');
    if (!needs.value.trim()) needs.value = out.toGetItDone.join('\n');
    status.textContent = 'Done. Edit anything that does not fit.';
  } catch (err) {
    if (form.isConnected) status.textContent = err.message;
  } finally {
    btn.disabled = false;
  }
}

function goalFormHTML(g) {
  return `
  <form class="modal" data-form="goal" data-id="${g ? g.id : ''}" novalidate>
    <div class="modal-head"><h2 id="modal-title">${g ? 'Edit goal' : 'New goal'}</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="errors" hidden></div>
    <div class="field"><label for="g-title">The outcome you want</label>
      <input class="input" id="g-title" name="title" value="${esc(g?.title || '')}" placeholder="Get a VC job"></div>
    <div class="field"><label for="g-why">Why it matters (one or two sentences)</label>
      <textarea class="input" id="g-why" name="why" maxlength="240" placeholder="It's the path to my own Latin America climate fund.">${esc(g?.why || '')}</textarea></div>
    <div class="modal-foot">
      ${g && g.id !== 'life' ? '<button type="button" class="btn" data-action="delete-goal" style="margin-right:auto; color: var(--error)">Delete</button>' : ''}
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">Save goal</button>
    </div>
  </form>`;
}

function reviewHTML(blockIndex) {
  const day = getDay(todayKey());
  const block = day.plan.blocks[blockIndex];
  const tasks = block.taskIds.map(task).filter((t) => t && t.status === 'open');
  const end = t12m(R.toMinutes(block.start) + block.minutes);
  const rows = tasks.map((t) => `
    <div class="review-task" data-task="${t.id}">
      <div style="display:flex; gap:8px; align-items:center">${markHTML(t.priority)} <strong>${esc(t.title)}</strong></div>
      <div class="pills result" data-group="result-${t.id}">
        <button type="button" data-value="done" aria-pressed="false">Done</button>
        <button type="button" data-value="working" aria-pressed="false">Still working</button>
        <button type="button" data-value="not_started" aria-pressed="false">Not started</button>
      </div>
      <div class="reason" hidden>
        <div class="field-label" style="margin-bottom:6px">What got in the way?</div>
        <div class="pills" data-group="reason-${t.id}">${R.REASONS.map((r) => `<button type="button" data-value="${esc(r)}" aria-pressed="false">${esc(r)}</button>`).join('')}</div>
        <div class="field" style="margin-top:10px"><label for="left-${t.id}">Where did you leave off?</label>
          <input class="input" id="left-${t.id}" placeholder="Drafted the intro, stuck on the market size" value="${esc(t.progress || '')}"></div>
      </div>
    </div>`).join('');
  return `
  <form class="modal" data-form="review" data-block="${blockIndex}" novalidate>
    <div class="modal-head"><div><div class="date-line">${t12(block.start)} - ${end}</div><h2 id="modal-title">How did it go?</h2></div>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="hint">Anything not finished stays in your tasks.</div>
    <div class="errors" hidden></div>
    ${rows || '<div class="empty">Everything in this block is already done.</div>'}
    <div class="modal-foot">
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">Save</button>
    </div>
  </form>`;
}

// The bridge: a small script in your own Google account. No sign-in, no reconnecting.
function bridgeSetupHTML() {
  const step = (n, html) => `<div class="step-box" style="align-items:flex-start"><span class="step-n">${n}</span><div style="flex:1; display:flex; flex-direction:column; gap:6px; min-width:0">${html}</div></div>`;
  return `<div class="note note-info"><strong>Already set up?</strong> Open your link (your bookmark). Do not set it up again.</div>
    <span class="hint">First time only, on a computer (about 10 minutes). Then the calendar and your data never need a sign-in.</span>
    ${step(1, '<span>Open <strong>script.google.com</strong> with your Berkeley account. Click <strong>New project</strong>.</span>')}
    ${step(2, `<span>Delete the code there and paste yours.</span>
      <button type="button" class="btn btn-small btn-dark" style="align-self:flex-start" data-action="copy-bridge-code">Copy my code</button>
      <textarea class="input mono" id="bridge-code" rows="4" readonly hidden aria-label="Your bridge code"></textarea>`)}
    ${step(3, '<span>On the left, <strong>Services +</strong>, pick <strong>Google Calendar API</strong>, click <strong>Add</strong>. Save (Ctrl+S, or Cmd+S on a Mac).</span>')}
    ${step(4, '<span><strong>Deploy</strong> &gt; <strong>New deployment</strong> &gt; gear &gt; <strong>Web app</strong>. Execute as: <strong>Me</strong>. Who has access: <strong>Anyone</strong> (not "Anyone with Google account"). Deploy, allow access, copy the Web app URL.</span><span class="hint">Google says "not verified"? It is your own script: Advanced &gt; Go to project.</span>')}
    ${step(5, `<label for="s-bridge">Paste the Web app URL</label>
      <input class="input mono" id="s-bridge" placeholder="https://script.google.com/macros/s/.../exec" autocomplete="off">
      <button type="button" class="btn btn-small btn-dark" style="align-self:flex-start" data-action="connect-bridge">Connect</button>`)}
    <span class="hint">No "Anyone" option in step 4? Berkeley blocks it. Tell Claude.</span>`;
}

function bridgeOnHTML() {
  return `<span class="chip chip-done" style="align-self:flex-start">Connected through your bridge${G.connectedName() ? ': ' + esc(G.connectedName()) : ''}</span>
    ${sync.error ? `<div class="note note-warn">${esc(sync.error)}</div>` : ''}
    <div class="step-box" style="align-items:flex-start"><div style="flex:1; display:flex; flex-direction:column; gap:6px; min-width:0">
      <strong>Your link</strong>
      <span class="hint">Bookmark it and open it on your phone. If a browser loses your data, open this link. Keep it private.</span>
      <input class="input mono" readonly value="${esc(bridgeLink())}" aria-label="Your link">
      <button type="button" class="btn btn-small" style="align-self:flex-start" data-action="copy-bridge-link">Copy link</button>
    </div></div>
    <button type="button" class="btn-link" style="align-self:flex-start" data-action="remove-bridge">Stop using the bridge on this device</button>`;
}

// One plain line for the self-test: how many starts, and how long after the planned time.
function statsLine() {
  const n = R.startStats(state.moments, state.days);
  if (!n.starts) return 'No starts yet.';
  const late = n.medianDelay === null ? '' : n.medianDelay > 0 ? ` Usually ${R.formatMinutes(n.medianDelay)} after the planned time.`
    : n.medianDelay < 0 ? ` Usually ${R.formatMinutes(-n.medianDelay)} before the planned time.` : ' Usually right on time.';
  const open = n.medianSinceOpen === null ? '' : ` About ${n.medianSinceOpen < 90 ? `${n.medianSinceOpen} seconds` : R.formatMinutes(Math.round(n.medianSinceOpen / 60))} from opening the app to starting.`;
  return `${n.starts} start${n.starts === 1 ? '' : 's'} on ${n.days} day${n.days === 1 ? '' : 's'}.${late}${open}`;
}

// One plain line about play: how much, and how often it turned into work.
function playLineText() {
  const p = R.playStats(state.moments);
  if (!p.games) return 'No games yet.';
  return `${p.minutes} min of play on ${p.days} day${p.days === 1 ? '' : 's'} (about ${p.perDay} min a day). ${p.turned} of ${p.sittings} time${p.sittings === 1 ? '' : 's'}, a task started within 10 minutes after playing.`;
}

function settingsHTML() {
  return `
  <form class="modal" data-form="settings" novalidate>
    <div class="modal-head"><h2 id="modal-title">Settings</h2>
      <button type="button" class="btn btn-ghost icon-btn" data-action="close-modal" aria-label="Close">✕</button></div>
    <div class="errors" hidden></div>
    <div class="row">
      <div class="field"><label for="s-commute">Commute time before a task (minutes)</label>
        <input class="input" type="number" min="0" step="5" id="s-commute" name="commuteMinutes" value="${S().commuteMinutes}"></div>
      <div class="field"><label for="s-starts">Start placing tasks at</label>
        <input class="input" id="s-starts" name="blockStarts" value="${esc(S().blockStarts.map(t12).join(', '))}">
        <span class="hint">Tasks go in the first free time after this, like 8:00 AM.</span></div>
    </div>
    <div class="field"><label for="s-stale">Ask "still important?" after (days)</label>
      <input class="input" type="number" min="3" id="s-stale" name="staleDays" value="${S().staleDays}" style="max-width:160px"></div>

    <div class="card card-pad" style="display:flex; flex-direction:column; gap:10px">
      <strong>Google</strong>
      ${G.usingBridge() ? bridgeOnHTML() : bridgeSetupHTML()}
      <details ${!G.usingBridge() && G.getClientId() ? 'open' : ''} ${G.usingBridge() ? 'hidden' : ''}>
      <summary class="hint" style="cursor:pointer">Other way: sign in with a Client ID (asks again every hour)</summary>
      <div style="display:flex; flex-direction:column; gap:10px; margin-top:8px">
      <div class="step-box" style="align-items:flex-start">
        <span class="step-n">1</span>
        <div style="flex:1; display:flex; flex-direction:column; gap:6px">
          <strong>Register the app</strong>
          <span class="hint">The Client ID from your Google Cloud project. It's only the app's name tag; it does not open any calendar.</span>
          <label class="visually-hidden" for="s-gid">Google Client ID</label>
          <input class="input" id="s-gid" name="googleClientId" value="${esc(G.getClientId())}" placeholder="1234...apps.googleusercontent.com" autocomplete="off">
          ${G.isConfigured() ? '<span class="chip chip-done" style="align-self:flex-start">Registered</span>' : ''}
        </div>
      </div>
      <div class="step-box" style="align-items:flex-start">
        <span class="step-n">2</span>
        <div style="flex:1; display:flex; flex-direction:column; gap:6px">
          <strong>Connect Google</strong>
          <span class="hint">Click Connect and pick the account whose calendar you want, for example your @berkeley.edu. Allow Calendar and Drive. Use the same account on every device.</span>
          ${G.isConnected()
            ? `<span class="chip chip-done" style="align-self:flex-start">Connected${G.connectedName() ? ' to ' + esc(G.connectedName()) : ''}</span>
               <button type="button" class="btn btn-small" style="align-self:flex-start" data-action="connect-google" data-pick="1">Switch account</button>`
            : G.isConfigured()
              ? '<button type="button" class="btn btn-dark btn-small" style="align-self:flex-start" data-action="connect-google">Connect Google</button>'
              : '<span class="hint">Do step 1 and save first.</span>'}
          ${G.isConnected() && G.driveAllowed() && !sync.error ? `<span class="chip chip-done" style="align-self:flex-start">Data saved in Google Drive${getSync().at ? ' · ' + t12m(new Date(getSync().at).getHours() * 60 + new Date(getSync().at).getMinutes()) : ''}</span>` : ''}
          ${sync.error ? `<div class="note note-warn">${esc(sync.error)}</div>` : ''}
        </div>
      </div>
      <details ${sync.error.includes('API is off') ? 'open' : ''}>
        <summary class="hint" style="cursor:pointer">Drive says the API is off?</summary>
        <span class="hint" style="display:block; margin-top:8px">Once only: open <strong>console.cloud.google.com</strong>, pick the project that has your Client ID, go to APIs &amp; Services &gt; Library, search <strong>Google Drive API</strong> and click Enable. Then tap Sync here again.</span>
      </details>
      ${G.isConfigured() ? `<div class="step-box" style="align-items:flex-start">
        <span class="step-n">3</span>
        <div style="flex:1; display:flex; flex-direction:column; gap:6px; min-width:0">
          <strong>Use it on your phone</strong>
          <span class="hint">Send yourself this link and open it on the phone. It sets up Google there; then tap Sync and sign in with the same account.</span>
          <input class="input mono" readonly value="${esc(phoneLink())}" aria-label="Link for your phone">
          <button type="button" class="btn btn-small" style="align-self:flex-start" data-action="copy-phone-link">Copy link</button>
        </div>
      </div>` : ''}
      </div>
      </details>
      <details>
        <summary class="hint" style="cursor:pointer">Plan B: use a calendar shared with you</summary>
        <div class="field" style="margin-top:8px"><label for="s-calid">Which calendar</label>
          <input class="input" id="s-calid" name="googleCalendarId" value="${esc(G.getCalendarId())}" placeholder="Leave empty for the connected account's own calendar" autocomplete="off">
          <span class="hint">Only if Berkeley blocks step 2: share your Berkeley calendar with your personal Gmail, connect with the personal one, and write your Berkeley email here.</span></div>
      </details>
    </div>

    <div class="card card-pad" style="display:flex; flex-direction:column; gap:10px">
      <strong>Claude (steps, notes and email)</strong>
      <span class="hint">An API key from <strong>console.anthropic.com</strong> (API keys), not your Claude chat subscription. It starts with <span class="mono">sk-ant-</span> and needs a little credit under Billing. With it, the app also picks each task's goal (the "goal:" oval). Saved only in this browser profile, never on GitHub.</span>
      <div class="field"><label for="s-key">Claude API key</label>
        <input class="input" type="password" id="s-key" name="claudeKey" value="${esc(AI.getKey())}" placeholder="sk-ant-api03-..." autocomplete="off"></div>
      <div style="display:flex; gap:10px; align-items:center; flex-wrap:wrap">
        <button type="button" class="btn btn-small" data-action="test-key">Check the key</button>
        <span class="hint key-status">${AI.hasKey() ? (AI.looksLikeKey(AI.getKey()) ? 'A key is saved.' : 'The saved key does not look like a Claude API key.') : 'No key saved yet.'}</span>
      </div>
      <div><button type="button" class="btn-link" data-action="open-email">Find tasks in my email</button></div>
    </div>

    <div class="card card-pad" style="display:flex; flex-direction:column; gap:6px">
      <strong>Your numbers</strong>
      <span class="stats-line">${esc(statsLine())}</span>
      <span class="stats-line">${esc(playLineText())}</span>
      <div><button type="button" class="btn-link" data-action="copy-follower">Copy the Follower's summary</button></div>
    </div>

    <div class="card card-pad" style="display:flex; flex-direction:column; gap:10px">
      <strong>Start screen picture</strong>
      <span class="hint">Pick any image from your computer or phone to show when you start a task. It stays only in this browser.</span>
      <div style="display:flex; gap:12px; align-items:center; flex-wrap:wrap">
        ${startPic() ? `<img src="${startPic()}" alt="Your start picture" class="pic-preview">` : catSVG('ok').replace('width="170" height="153"', 'width="80" height="72"')}
        <label class="btn btn-small" for="s-pic" style="cursor:pointer">Choose a picture</label>
        <input type="file" id="s-pic" accept="image/*" class="visually-hidden" data-change="start-pic">
        ${startPic() ? '<button type="button" class="btn-link" data-action="clear-pic">Use the drawn cat</button>' : ''}
      </div>
    </div>

    <div class="card card-pad" style="display:flex; flex-direction:column; gap:10px">
      <strong>Backup</strong>
      <span class="hint">${G.isConfigured() ? 'Saved in this browser and, while Google is connected, in Google Drive.' : 'Saved only in this browser for now. Connect Google above to keep a copy in Drive.'} A downloaded backup is an extra copy.</span>
      <div style="display:flex; gap:8px; flex-wrap:wrap">
        <button type="button" class="btn" data-action="export">Download backup</button>
        <label class="btn" for="s-import" style="cursor:pointer">Restore from backup</label>
        <input type="file" id="s-import" accept="application/json" class="visually-hidden" data-change="import">
      </div>
    </div>
    <div class="modal-foot">
      <button type="button" class="btn" data-action="close-modal">Cancel</button>
      <button type="submit" class="btn btn-dark">Save settings</button>
    </div>
  </form>`;
}

// ---------- actions ----------

async function addToDay(taskId, dayKey, { short = false } = {}) {
  if (G.isConnected() && !G.freshDay(dayKey)) {
    try { await G.eventsForDay(dayKey); } catch { /* place with what we know */ }
  }
  const day = getDay(dayKey); // after waiting, in case a sync brought newer data meanwhile
  if (day.taskIds.includes(taskId)) return;
  if (day.taskIds.length >= day.slots) {
    toast(day.slots < S().daySlotsMax ? 'All slots are full. Open another slot first.' : `${S().daySlotsMax} tasks is the most for one day.`);
    return;
  }
  const rank = (t) => (t ? R.PRIORITY_ORDER.indexOf(t.priority) : 99);
  const mine = rank(task(taskId));
  const at = day.taskIds.findIndex((id) => rank(task(id)) > mine);
  if (at === -1) day.taskIds.push(taskId); else day.taskIds.splice(at, 0, taskId);
  const t = task(taskId);
  placeTask(t, dayKey);
  syncPlan(dayKey);
  const when = timeOn(t, dayKey);
  const phone = window.matchMedia('(max-width: 760px)').matches;
  if (short) persist([when ? `Placed at ${t12(when)}: ${t.title}` : `${t.title}: no free time left that fits. Tap "Pick a time".`]);
  else persist([when ? `${t.title}: ${t12(when)} to ${t12m(R.toMinutes(when) + (t.minutes || 30))}. ${phone ? 'Tap it on the calendar to change the time.' : 'Drag it on the calendar to move it.'}` : `${t.title}: no free time left that fits. Pick a time.`]);
  if (G.isConfigured() && !G.isConnected()) toast('Google Calendar is not connected, so this time may clash with your events.', { label: 'Connect', data: { action: 'connect-google' } });
}

// Dropping a task on ★! or ★ marks it important; on ! or later, not important. The deadline does the rest.
function changePriority(id, priority) {
  const t = task(id);
  if (!t) return;
  const want = priority === 'both' || priority === 'important';
  if (R.isImportant(t) === want) {
    toast(want ? `${t.title} is already ★. It becomes ★! when it is due today or tomorrow.` : `${t.title} is not important. The deadline decides if it is !.`);
    return;
  }
  setImportant(id, want);
}

function setImportant(id, important) {
  const t = task(id);
  if (!t || R.isImportant(t) === important) return;
  Object.assign(t, { important, lastTouchedAt: new Date().toISOString() });
  Object.assign(t, R.levelFields(t, todayKey(), S()));
  Object.entries(state.days).forEach(([key, d]) => {
    if (key < todayKey() || !d.taskIds.length) return;
    if (d.taskIds.includes(id)) syncPlan(key);
    if (d.proposed) d.prioChanged = !samePlan(proposalFor(key), d); // only when the proposal is really different
  });
  ui.open[t.priority] = true;
  persist([`${important ? 'Starred' : 'Star removed'}: ${t.title}`]);
}

// "What's on your mind?" One line becomes a 🤔 task, or a logged win.
function quickCapture(alreadyDone) {
  const input = document.getElementById('cap-text');
  if (!input) return;
  const title = input.value.trim().replace(/\s+/g, ' ');
  if (!title) {
    input.setAttribute('aria-invalid', 'true');
    input.focus();
    toast(alreadyDone ? 'Write what you did first.' : 'Write the task first.');
    return;
  }
  const nowIso = new Date().toISOString();
  const existing = R.sameTitle(title, R.openTasks(state.tasks));
  if (alreadyDone) {
    let t = existing;
    if (t) Object.assign(t, { status: 'done', doneAt: nowIso, lastTouchedAt: nowIso, progress: '' });
    else {
      t = { id: newId(), status: 'done', createdAt: nowIso, doneAt: nowIso, lastTouchedAt: nowIso, pushCount: 0, title, goalId: 'life', priority: 'nice', deadline: '', minutes: 30, firstSteps: [], firstStep: '', stepsBy: 'me', place: 'everywhere', destination: '', fixedDate: '', fixedTime: null, needs: [], source: 'logged' };
      state.tasks.push(t);
    }
    state.log.push({ at: nowIso, date: todayKey(), taskId: t.id, title: t.title, result: 'done', reason: null });
    ui.capImportant = false;
    input.value = '';
    persist([existing ? `Marked done: ${t.title}` : `Logged as done: ${t.title}`]);
  } else {
    if (existing) { input.setAttribute('aria-invalid', 'true'); toast(`"${existing.title}" is already in your list.`); return; }
    // "Send CV tomorrow": tomorrow becomes the deadline.
    const said = R.parseDeadline(title, todayKey());
    if (R.sameTitle(said.title, R.openTasks(state.tasks))) { input.setAttribute('aria-invalid', 'true'); toast(`"${said.title}" is already in your list.`); return; }
    const t = { id: newId(), status: 'open', createdAt: nowIso, lastTouchedAt: nowIso, pushCount: 0, title: said.title, goalId: goal(ui.lastGoal) ? ui.lastGoal : 'life', goalBy: null, important: !!ui.capImportant, deadline: said.deadline, minutes: 30, firstSteps: [], firstStep: '', stepsBy: 'me', place: 'everywhere', destination: '', fixedDate: '', fixedTime: null, needs: [], promotionBlocked: false, source: 'capture' };
    Object.assign(t, R.levelFields(t, todayKey(), S()));
    state.tasks.push(t);
    ui.open[t.priority] = true;
    ui.capImportant = false;
    input.value = '';
    persist([`Added to your tasks: ${said.title}${said.deadline ? `, due ${fmtDay(said.deadline)}` : ''}.`]);
  }
  document.getElementById('cap-text')?.focus();
}

// A changed event may overlap blocks already built; flag those days to rebuild.
function markPlansStale(e) {
  if (!e) return;
  const from = todayKey();
  Object.entries(state.days).forEach(([key, day]) => {
    if (key < from || !day.plan) return;
    if (R.eventsOn([e], key).length) day.planStale = true;
  });
}

function googleItemsFor(day) {
  const items = day.plan.blocks.map((b) => {
    const tasks = b.taskIds.map(task).filter(Boolean);
    const one = tasks.length === 1 ? tasks[0] : null;
    return {
      title: one ? `${R.PRIORITIES[one.priority].mark} ${one.title}` : `Deep work · ${blockGoalNames(b) || 'Personal IO'}`,
      start: b.start, minutes: b.minutes, color: b.color,
      description: tasks.map((t) => `${one ? '' : R.PRIORITIES[t.priority].mark + ' ' + t.title + '\n'}${goal(t.goalId) ? 'Goal: ' + goal(t.goalId).title : ''}${stepsOf(t).length ? '\nFirst minute: ' + stepsOf(t).join(' / ') : ''}`).join('\n'),
    };
  });
  day.plan.events.forEach((e) => {
    const t = task(e.taskId);
    items.push({ title: e.title, start: e.start, minutes: e.minutes, color: e.kind === 'commute' ? 'commute' : R.colorForTasks(t ? [t] : []) });
  });
  return items;
}

// Gives up on a step that never answers (like a Google window left open), so the app never hangs.
function withTimeout(promise, ms, message) {
  return Promise.race([promise, new Promise((_, reject) => setTimeout(() => reject(new Error(message)), ms))]);
}

async function setPlan(dayKey) {
  const day = getDay(dayKey);
  if ('Notification' in window && Notification.permission === 'default') {
    try { Notification.requestPermission(); } catch { /* not supported */ }
  }
  const clearing = !day.taskIds.length;
  if (!clearing) {
    // Saved right away, before Google, so the plan counts as set even if Google is slow or fails.
    day.set = true;
    day.planStale = false;
    day.setAt = new Date().toISOString();
    const lastReturn = (state.returns || []).slice(-1)[0];
    if (lastReturn && lastReturn.date === todayKey()) lastReturn.plannedAfter = true;
    save(state);
    if (dayKey === todayKey()) { if (location.hash === '#today') render(); else location.hash = '#today'; } else render();
    toast(dayKey === todayKey() ? 'Plan set. Here is your day.' : "Tomorrow's plan is set.");
  }
  if (!G.isConfigured()) {
    if (clearing) { day.set = false; save(state); render(); }
    return;
  }
  try {
    if (!G.isConnected()) await withTimeout(G.connect({ quick: G.driveAllowed() }), 120000, 'the Google window did not finish');
    let day = getDay(dayKey); // a sync may have brought newer data while Google was opening
    day.googlePending = !clearing;
    save(state);
    render();
    const ids = await G.writeDay(dayKey, googleItemsFor(day), day.googleIds || []);
    day = getDay(dayKey);
    day.googleIds = ids;
    day.googlePending = false;
    if (clearing) day.set = false;
    save(state);
    render();
    toast(clearing ? 'Removed your old plan from Google Calendar.' : 'Added to your Google Calendar.');
  } catch (err) {
    getDay(dayKey).googlePending = !clearing;
    save(state);
    render();
    toast(`Google Calendar was not updated: ${err.message === 'not-connected' ? 'sign-in needed' : err.message.replace(/\.$/, '')}.`, { label: 'Try again', data: { action: 'set-plan', day: dayKey } });
  }
}

// ---------- one copy in Google Drive ----------
// Every change is saved on this device first, then sent to Drive while Google is connected.
// Another device (or this one after a cleared browser) gets the Drive copy when it connects.
// If both changed, they are joined item by item (R.mergeData), so nothing you did is dropped.

const sync = { busy: null, again: false, error: '', timer: null, lastCheck: 0 };
const CLOUD_ICON = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M17.5 19H7a5 5 0 1 1 1.1-9.9A6 6 0 0 1 19.5 11 4 4 0 0 1 17.5 19z"></path></svg>';

// Something changed here that Drive does not have yet.
function localChanged(meta = getSync()) {
  if (!meta.base) return R.hasContent(state);
  return !!state.savedAt && state.savedAt !== meta.base;
}

// You are typing or a window is open: update the data, but redraw the screen later.
const capBusy = () => !!document.getElementById('cap-text')?.value; // something typed in the add line
const userBusy = () => modal.open || !!recognizer || capBusy() || (view.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
function renderWhenFree() {
  if (userBusy()) ui.needRender = true; else render();
}

function syncState() {
  if (!G.isConfigured()) return 'off';
  if (G.calendarOnly()) return 'blocked';
  if (!G.isConnected()) return 'connect';
  if (!G.driveAllowed()) return 'blocked';
  if (sync.error) return 'error';
  if (sync.busy || localChanged()) return 'saving';
  return 'ok';
}

function syncErrorText(err) {
  switch (err.message) {
    case 'not-connected': return '';
    case 'drive-off': return 'The Google Drive API is off in your Google Cloud project. Settings shows how to turn it on.';
    case 'drive-not-allowed': return 'Google did not allow Drive for this account. Tap Sync, sign in, and allow Google Drive.';
    case 'drive-missing': return 'The Drive copy was not found. Tap Sync to try again.';
    case 'drive-slow': return 'Google Drive did not answer. Tap Sync to try again.';
    default: return `${G.usingBridge() ? 'Sync problem' : 'Could not reach Google Drive'}: ${err.message.replace(/\.$/, '')}.`;
  }
}

function renderSyncPill() {
  const el = document.getElementById('sync-pill');
  if (!el) return;
  const st = syncState();
  if (st === 'off') { el.innerHTML = ''; return; }
  const at = getSync().at;
  const time = at ? t12m(new Date(at).getHours() * 60 + new Date(at).getMinutes()) : '';
  const look = {
    connect: [getSync().fileId ? 'Sync now' : 'Sync', 'warn', 'This device may be behind. Tap to sign in to Google and get your latest data'],
    blocked: ['Sync off', 'warn', G.calendarOnly() ? 'Data stays on this device. Tap to try Google Drive again' : 'Google Drive was not allowed. Tap to sign in again'],
    error: ['Sync problem', 'warn', sync.error],
    saving: ['Saving', '', 'Saving to Google Drive'],
    ok: ['Synced', 'ok', `Saved in Google Drive${time ? ' at ' + time : ''}`],
  }[st];
  el.innerHTML = `<button type="button" class="sync-pill ${look[1] ? 'sync-' + look[1] : ''}" data-action="sync-now" title="${esc(look[2])}" aria-label="${esc(look[2])}">${CLOUD_ICON}<span class="sync-word">${look[0]}</span></button>`;
}

async function syncNow({ manual = false } = {}) {
  if (!G.isConnected() || !G.driveAllowed()) { renderSyncPill(); return; }
  if (sync.busy) { sync.again = true; return; }
  sync.busy = (async () => {
    renderSyncPill();
    try {
      await syncOnce();
      sync.error = '';
    } catch (err) {
      if (err.message === 'conflict') { sync.again = true; sync.error = ''; return; } // the other device saved first: look again
      sync.error = syncErrorText(err);
      if (manual && sync.error) toast(sync.error);
    }
    sync.lastCheck = Date.now();
  })();
  await sync.busy;
  sync.busy = null;
  renderSyncPill();
  if (sync.again) { sync.again = false; syncNow(); }
}

async function syncOnce() {
  const startedAt = state.savedAt;
  let remote = await G.driveInfo();
  const meta = getSync();
  const changed = localChanged(meta);
  const remoteNew = !!remote && remote.savedAt !== meta.base;
  let data = remoteNew ? await G.driveRead(remote.id) : null;
  // You changed something while Drive was answering: start over with the newest data.
  if (state.savedAt !== startedAt) { sync.again = true; return; }
  if (remoteNew && !data) remote = null; // the file is gone: treat it as no copy, so this device's data is sent
  const decision = R.syncDecision({
    remoteSavedAt: remote ? remote.savedAt : null, base: meta.base || null, localChanged: changed,
    localHasContent: R.hasContent(state), remoteHasContent: R.hasContent(data),
  });
  if (decision === 'push') await pushToDrive(remote ? remote.id : null, remote ? remote.savedAt : null);
  else if (decision === 'pull') useDriveCopy(data, remote, meta.base ? 'Updated from your other device.' : 'Your data from Google Drive is here.');
  else if (decision === 'merge') {
    keepOtherCopy(state);
    const joined = normalize(R.mergeData(meta.base ? getBaseCopy() : null, state, { ...data, savedAt: remote.savedAt }));
    useDriveCopy(joined, remote, 'Joined your changes from both devices.', data);
    // Redraw each joined day's plan from its tasks and times, keeping whether it was set.
    Object.keys(state.days).forEach((k) => {
      const d = getDay(k);
      const { set, planStale } = d;
      if (d.times) syncPlan(k);
      Object.assign(d, { set, planStale: !!planStale });
    });
    save(state); // counts as a change, so the joined copy goes back to Drive
    renderWhenFree();
  } else {
    setSync({ ...meta, fileId: remote ? remote.id : meta.fileId, at: Date.now() });
    // Both sides match: keep that copy as the starting point for a later join, if it is missing.
    if (remote && remote.savedAt === meta.base && !getBaseCopy()) setBaseCopy(JSON.stringify(await G.driveRead(remote.id)));
  }
}

async function pushToDrive(id, expect = null) {
  if (!state.savedAt) { state.savedAt = new Date().toISOString(); save(state, { quiet: true }); }
  const sent = state.savedAt;
  const text = JSON.stringify(state);
  const fileId = await G.driveWrite(id, text, sent, expect);
  setSync({ base: sent, fileId, at: Date.now(), account: G.lastAccount() });
  setBaseCopy(text);
}

// driveData: what Drive holds now (the starting point for the next join).
function useDriveCopy(data, remote, message, driveData = data) {
  const firstTime = !getSync().base;
  const openedToday = state.lastOpenDate;
  // Section time and the Follower's lines are saved quietly here; keep the ones the other copy does not have.
  const mine = (state.moments || []).filter((m) => m.kind === 'visit' || m.kind === 'nudge' || m.kind === 'morning');
  state = normalize(data);
  const have = new Set((state.moments || []).map((m) => m.id));
  state.moments = [...(state.moments || []), ...mine.filter((m) => !have.has(m.id))];
  state.savedAt = remote.savedAt;
  if (openedToday && (!state.lastOpenDate || openedToday > state.lastOpenDate)) state.lastOpenDate = openedToday;
  save(state, { quiet: true });
  setSync({ base: remote.savedAt, fileId: remote.id, at: Date.now(), account: G.lastAccount() });
  setBaseCopy(JSON.stringify(driveData));
  if (firstTime) ui.planDay = null;
  const msgs = dailyCheck();
  renderWhenFree();
  checkBreak(); // a break may have started, ended or changed on the other device
  [message, ...msgs].filter(Boolean).forEach((m) => toast(m));
}

// If Google refuses the sign-in (for example, a school account that blocks Drive), the calendar can connect alone.
// The button shows only after a second try fails, so closing the window once does not turn sync off.
function connectFailed(err) {
  ui.connectFails = (ui.connectFails || 0) + 1;
  toast(err.message, G.calendarOnly() || ui.connectFails < 2 ? null : { label: 'Calendar only', data: { action: 'calendar-only' } });
}

// Your personal link: it carries the bridge address and key, so opening it sets up any device or browser.
// Keep it private (anyone with it can read your plan).
function bridgeLink() {
  const b = G.getBridge();
  return b ? `${location.origin}${location.pathname}#${new URLSearchParams({ bridge: b.url, k: b.key })}` : '';
}

// A link that sets up Google on the phone in one tap (the Client ID is not a secret).
function phoneLink() {
  const params = new URLSearchParams({ connect: G.getClientId() });
  if (G.getCalendarId()) params.set('cal', G.getCalendarId());
  return `${location.origin}${location.pathname}#${params}`;
}

function takeSetupLink() {
  if (location.hash.startsWith('#bridge=')) {
    const params = new URLSearchParams(location.hash.slice(1));
    const url = (params.get('bridge') || '').trim();
    const key = (params.get('k') || '').trim();
    if (G.looksLikeBridge(url) && key) {
      if (!G.getBridge() || G.getBridge().url !== url || G.getBridge().key !== key) { G.setBridge({ url, key }); setSync({}); }
      ui.bridgeToast = true;
    }
    history.replaceState(null, '', `${location.pathname}#start`);
    return;
  }
  if (!location.hash.startsWith('#connect=')) return;
  const params = new URLSearchParams(location.hash.slice(1));
  const id = (params.get('connect') || '').trim();
  if (id.endsWith('.apps.googleusercontent.com')) {
    G.setClientId(id);
    if (params.get('cal')) G.setCalendarId(params.get('cal'));
    ui.setupToast = true;
  }
  history.replaceState(null, '', `${location.pathname}#start`);
}

const actions = {
  'sync-now': async () => {
    if (G.calendarOnly()) G.setCalendarOnly(false);
    if (G.isConnected() && G.driveAllowed()) { sync.error = ''; await syncNow({ manual: true }); if (syncState() === 'ok') toast('Synced with Google Drive.'); return; }
    try { await G.connect({ quick: G.driveAllowed() }); } catch (err) { connectFailed(err); }
  },
  'calendar-only': async () => {
    G.setCalendarOnly(true);
    try { await G.connect(); toast('Calendar connected. Your data stays on this device only.'); render(); } catch (err) { toast(err.message); }
  },
  'copy-bridge-code': async () => {
    const PENDING = 'personal-io:bridge-pending';
    let key = '';
    try { key = localStorage.getItem(PENDING) || ''; } catch { /* blocked */ }
    if (!key) {
      key = Array.from(crypto.getRandomValues(new Uint8Array(24)), (n) => n.toString(16).padStart(2, '0')).join('');
      try { localStorage.setItem(PENDING, key); } catch { /* blocked */ }
    }
    let code = '';
    try {
      const res = await fetch('bridge/Code.gs', { cache: 'no-store' });
      code = res.ok ? await res.text() : '';
    } catch { /* offline */ }
    if (!code.includes("const KEY = '__KEY__'")) { toast('Could not load the code. Check your internet.'); return; }
    code = code.replace('__KEY__', key);
    try { await navigator.clipboard.writeText(code); toast('Copied. Paste it in the script.'); }
    catch {
      const box = modal.querySelector('#bridge-code');
      if (box) { box.value = code; box.hidden = false; box.select(); }
      toast('Select the code below and copy it.');
    }
  },
  'connect-bridge': async (el) => {
    const url = (modal.querySelector('#s-bridge')?.value || '').trim();
    let key = '';
    try { key = localStorage.getItem('personal-io:bridge-pending') || ''; } catch { /* blocked */ }
    if (!G.looksLikeBridge(url)) { toast('That is not a Web app URL. It ends in /exec.'); return; }
    if (!key) { toast('This browser lost the code key. Do step 2 again, paste it over the old code, then Deploy > Manage deployments > Edit > New version.'); return; }
    el.disabled = true;
    G.setBridge({ url, key });
    try {
      await G.pingBridge();
    } catch (err) {
      G.setBridge(null);
      el.disabled = false;
      toast(/key does not match/.test(err.message)
        ? 'The script has an older key. Do step 2 again, paste it over the old code, then Deploy > Manage deployments > Edit > New version.'
        : `${err.message.replace(/\.$/, '')}. Check step 4: Who has access must be Anyone.`);
      return;
    }
    try { localStorage.removeItem('personal-io:bridge-pending'); } catch { /* fine */ }
    setSync({}); // a new place for your data: join with whatever is there
    openModal(settingsHTML());
    toast('Connected. Your calendar and data now go through your bridge.');
    await syncNow({ manual: true });
    render();
  },
  'copy-bridge-link': async () => {
    try { await navigator.clipboard.writeText(bridgeLink()); toast('Copied. Bookmark it and send it to your phone.'); }
    catch { toast('Copy did not work. Select the link and copy it.'); }
  },
  'remove-bridge': () => {
    if (!confirm('Stop using the bridge on this device? Your data stays in your Drive.')) return;
    G.setBridge(null);
    setSync({});
    openModal(settingsHTML());
    render();
  },
  'copy-follower': async () => {
    const text = R.followerSummary({ moments: state.moments, days: state.days, todayKey: todayKey() });
    try { await navigator.clipboard.writeText(text); toast('Copied. Paste it into your own AI if you want its view.'); }
    catch { toast('Copy did not work on this device.'); }
  },
  'copy-phone-link': async () => {
    try { await navigator.clipboard.writeText(phoneLink()); toast('Link copied. Send it to yourself and open it on the phone.'); }
    catch { toast('Copy did not work. Select the link and copy it.'); }
  },
  'plan-day': (el) => { ui.planDay = el.dataset.day; render(); },
  'go-plan-today': () => { ui.planDay = 'today'; ui.planDayAt = Date.now(); if (location.hash === '#plan') render(); else location.hash = '#plan'; },
  'go-plan-tomorrow': () => { ui.planDay = 'tomorrow'; ui.planDayAt = Date.now(); if (location.hash === '#plan') render(); else location.hash = '#plan'; },
  'filter-goal': (el) => { ui.goalFilter = ui.goalFilter === el.dataset.id ? null : el.dataset.id; render(); },
  'clear-filter': () => { ui.goalFilter = null; render(); },
  'toggle-group': (el) => { const g = el.dataset.groupName; ui.open[g] = !ui.open[g]; render(); },
  'toggle-done': () => { ui.showDone = !ui.showDone; render(); },
  'add-to-day': (el) => addToDay(el.dataset.id, el.dataset.day),
  'place-day': async (el) => {
    // The row moves away under the finger: a second quick tap must not place the next task too.
    if (performance.now() - (ui.placeTap || -1000) < 700) return;
    ui.placeTap = performance.now();
    const t = task(el.dataset.id);
    if (!t) return;
    const key = el.dataset.day === 'tomorrow' ? tomorrowKey() : todayKey();
    const day = getDay(key);
    if (day.taskIds.includes(t.id)) { toast(`${t.title} is already in ${el.dataset.day}.`); return; }
    if (day.taskIds.length >= S().daySlotsMax) { toast(`${S().daySlotsMax} tasks is the most for one day. Take one out first.`); return; }
    day.slots = Math.max(day.slots || S().daySlots, day.taskIds.length + 1); // no full-slots message here
    if (el.dataset.day === 'tomorrow') {
      // Only a later (or missing) deadline moves to tomorrow; a real earlier one stays what it was.
      if (!t.deadline || t.deadline > tomorrowKey()) { t.deadline = tomorrowKey(); Object.assign(t, R.levelFields(t, todayKey(), S())); }
      const today = state.days[todayKey()];
      if (today && today.taskIds.includes(t.id) && t.status === 'open') { today.taskIds = today.taskIds.filter((id) => id !== t.id); if (today.times) delete today.times[t.id]; syncPlan(todayKey()); }
    } else { const tom = state.days[tomorrowKey()]; if (tom && tom.taskIds.includes(t.id)) { tom.taskIds = tom.taskIds.filter((id) => id !== t.id); syncPlan(tomorrowKey()); } }
    await addToDay(t.id, key, { short: true });
  },
  'plan-switch': (el) => { ui.planDay = el.dataset.day; ui.planDayAt = Date.now(); render(); },
  'change-time': (el) => { if (task(el.dataset.id)) openModal(timeFormHTML(el.dataset.id, el.dataset.day)); },
  'remove-from-day': (el) => {
    const day = getDay(el.dataset.day);
    day.taskIds = day.taskIds.filter((id) => id !== el.dataset.id);
    if (day.times) delete day.times[el.dataset.id];
    syncPlan(el.dataset.day);
    persist();
  },
  'edit-time': (el) => {
    const id = el.dataset.id;
    const row = el.closest('.plan-row');
    const picker = row && row.querySelector('.time-pick');
    if (picker) {
      // Pressing Done saves the time you picked.
      const key = row.closest('.slots').dataset.day;
      const start = readTime(picker, `start-${id}`);
      const t = task(id);
      if (start && start !== timeOn(t, key)) {
        moveTask(key, id, start);
        ui.editTime = null;
        const clash = overlapWith(t, key);
        persist([`${t.title}: ${t12(start)}.${clash ? ` It overlaps ${clash.title}.` : ''}${key === todayKey() && R.toMinutes(start) < nowMinutes() ? ' That time already passed today.' : ''}`]);
        return;
      }
      ui.editTime = null;
    } else ui.editTime = id;
    render();
  },
  'open-slot': (el) => {
    const day = getDay(el.dataset.day);
    if (day.slots < S().daySlotsMax) day.slots += 1;
    persist();
  },
  'set-plan': async (el) => {
    if (ui.saving) { toast('Still saving to Google Calendar. One moment.'); return; }
    ui.saving = true;
    if (el.tagName === 'BUTTON' && !el.classList.contains('toast-btn')) { el.disabled = true; el.textContent = 'Saving...'; }
    try { await setPlan(el.dataset.day); } finally { ui.saving = false; }
  },
  'cal-item': (el) => {
    const c = calendarItems(el.dataset.date).find((x) => x.src === el.dataset.src && x.id === el.dataset.id);
    if (!c) { toast('That event is no longer on your calendar.'); return; }
    openModal(calItemHTML(c));
  },
  'cal-prioritize': (el) => {
    const { root, c } = calFromModal();
    if (!c) { closeModal(); return; }
    const goalId = root.querySelector('#ci-goal').value;
    const draft = taskFromCalendar(c, { important: true, goalId });
    Object.assign(draft, R.levelFields(draft, todayKey(), S()));
    state.tasks.push(draft);
    ui.lastGoal = goalId;
    const placed = addCalendarTaskToDay(draft, c.date);
    closeModal();
    persist([`★ Matters: ${draft.title}${placed ? '' : ' (That day already has 7 tasks.)'}`]);
  },
  'cal-done': () => {
    const { root, c } = calFromModal();
    if (!c) { closeModal(); return; }
    const nowIso = new Date().toISOString();
    const t = taskFromCalendar(c, { important: false, deadline: '', goalId: root.querySelector('#ci-goal').value, status: 'done', doneAt: nowIso });
    state.tasks.push(t);
    state.log.push({ at: nowIso, date: todayKey(), taskId: t.id, title: t.title, result: 'done', reason: null });
    closeModal();
    persist([`Logged as done: ${t.title}`]);
  },
  'cal-details': () => {
    const { root } = calFromModal();
    if (root) actions['event-to-task']({ dataset: { ...root.dataset } });
  },
  'cal-edit-own': () => {
    const { root } = calFromModal();
    const e = root && state.events.find((x) => x.id === root.dataset.id);
    if (e) openModal(eventFormHTML(e));
  },
  'cal-untrack': (el) => {
    if (performance.now() - (ui.starTap || -1000) < 700) return;
    ui.starTap = performance.now();
    const id = el.dataset.id;
    state.tasks = state.tasks.filter((t) => t.id !== id);
    Object.values(state.days).forEach((d) => { d.taskIds = d.taskIds.filter((x) => x !== id); });
    closeModal();
    persist(["Doesn't matter: just time on your day now."]);
  },
  'trash-task': (el) => {
    const t = task(el.dataset.id);
    if (!t) return;
    const from = [];
    Object.entries(state.days).forEach(([key, d]) => {
      if (!d.taskIds.includes(t.id)) return;
      from.push(key);
      d.taskIds = d.taskIds.filter((x) => x !== t.id);
      if (d.times) delete d.times[t.id];
      if (d.plan) syncPlan(key);
    });
    Object.assign(t, { status: 'trashed', trashedAt: new Date().toISOString(), trashedFrom: from });
    persist();
    toast(`Trashed: ${t.title}`, { label: 'Undo', data: { action: 'untrash-task', id: t.id } });
  },
  'untrash-task': (el) => {
    const t = task(el.dataset.id);
    if (!t || t.status !== 'trashed') return;
    const note = '';
    t.status = 'open';
    (t.trashedFrom || []).forEach((key) => { const d = state.days[key]; if (d && key >= todayKey() && !d.taskIds.includes(t.id) && d.taskIds.length < d.slots) { d.taskIds.push(t.id); placeTask(t, key); syncPlan(key); } });
    delete t.trashedFrom;
    persist([`Back in your list: ${t.title}.${note}`]);
  },
  'busy-prio': (el) => {
    const c = calendarItems(el.dataset.date).find((x) => x.src === el.dataset.src && x.id === el.dataset.id);
    if (!c) return;
    const draft = taskFromCalendar(c, { important: true, goalId: goal(ui.lastGoal) ? ui.lastGoal : 'life' });
    Object.assign(draft, R.levelFields(draft, todayKey(), S()));
    state.tasks.push(draft);
    addCalendarTaskToDay(draft, c.date);
    persist([`★ Matters: ${draft.title}`]);
  },
  'busy-ok': (el) => { getDay(el.dataset.day).busyOk = true; persist(); },
  'start-task': (el) => openStarter(task(el.dataset.id), { from: el.dataset.from || 'list' }),
  'follow-start': (el) => {
    const m = momentById(el.dataset.nudge);
    if (m && !m.did) { m.did = 'start'; touch(m); }
    openStarter(task(el.dataset.id), { from: 'follower' });
  },
  'starter-next': () => { if (!starter) return; markBegan(); starter.i += 1; showStarterStep(); },
  'starter-close': () => { stopStarterTimer(); starter = null; closeModal(); },
  'copy-task': () => {
    const form = modal.querySelector('form[data-form="task"]');
    if (!form) return;
    form.dataset.thenCopy = '1';
    form.requestSubmit();
  },
  'side-cal-move': (el) => {
    const side = modal.querySelector('#side-cal');
    if (side) setSideDay(R.addDays(side.dataset.day, Number(el.dataset.step)));
  },
  'clear-fixed': () => {
    const form = modal.querySelector('form[data-form="task"]');
    form.querySelector('[name="fixedTime_h"]').value = '';
    form.querySelector('#f-date').value = '';
    refreshSideCalendar();
  },
  'test-key': async () => {
    const input = modal.querySelector('#s-key');
    const status = modal.querySelector('.key-status');
    const key = input.value.trim();
    if (!AI.looksLikeKey(key)) { status.textContent = 'That is not a Claude API key. It starts with sk-ant- and comes from console.anthropic.com > API keys.'; return; }
    status.textContent = 'Checking...';
    try {
      await AI.testKey(key);
      AI.setKey(key);
      status.textContent = 'It works. Claude is connected in this browser profile.';
    } catch (err) { status.textContent = err.message; }
  },
  'open-email': () => openModal(emailHTML()),
  'clear-pic': (el) => {
    try { localStorage.removeItem(PIC_KEY); } catch { /* fine */ }
    const holder = el.closest('div');
    holder.querySelector('img.pic-preview')?.remove();
    el.remove();
    toast('Back to the drawn cat.');
  },
  'talk-review-open': () => { if (talkDraft) openModal(talkReviewHTML()); },
  'side-cal-fixed': () => setSideDay(modal.querySelector('#f-date').value),
  'email-scan': (el) => scanEmail(el),
  'email-paste': () => reviewPasted(),
  'quick-add': () => quickCapture(false),
  'quick-done': () => quickCapture(true),
  'morning-calendar': () => closeMorning('calendar'),
  'morning-plan': () => closeMorning('plan'),
  'open-pause': () => { pause = { view: 'pick' }; showPause(); },
  'pause-home': () => { pause = { view: 'pick' }; showPause(); },
  'pause-feel': (el) => {
    const feeling = el.dataset.feel;
    const m = addMoment({ kind: 'pause', feeling, chose: null });
    save(state);
    pause = { feeling, momentId: m.id, view: feeling === 'break' ? 'break' : 'answer' };
    showPause();
  },
  'pause-break': () => { pause.view = 'break'; showPause(); },
  'pause-step': (el) => { pauseChose('step'); pause = null; const t = task(el.dataset.id); closeModal(); openStarter(t, { from: 'pause' }); },
  'pause-worry-save': () => {
    const text = (modal.querySelector('#pause-worry')?.value || '').trim();
    if (!text) { modal.querySelector('#pause-worry').focus(); return; }
    state.journal = state.journal || [];
    state.journal.push({ id: newId(), date: todayKey(), about: null, text, source: 'pause', at: new Date().toISOString() });
    pauseChose('worry');
    save(state);
    pause.worrySaved = true;
    showPause();
  },
  'break-start': () => startBreak(pressedValue(modal, 'break-what'), Number(pressedValue(modal, 'break-min')) || 20),
  'break-back': () => { const b = R.activeBreak(state.moments); if (b) openModal(backHTML(b)); },
  'back-start': (el) => { finishBreak('start', backWindowId()); const t = task(el.dataset.id); closeModal(); openStarter(t, { from: 'break' }); },
  'back-not-now': () => { finishBreak('not_now', backWindowId()); closeModal(); },
  'back-more': () => { const ok = extendBreak(5, backWindowId()); closeModal(); if (ok) toast('5 more minutes.'); },
  'morning-close': () => closeMorning(null),
  'copy-life-prompt': async () => {
    try { await navigator.clipboard.writeText(R.lifePrompt(state.goals, todayKey())); toast('Copied. Paste it into Claude.'); }
    catch { toast('Could not copy here. Try on the computer.'); }
  },
  'event-to-task': (el) => {
    const c = calendarItems(el.dataset.date).find((x) => x.src === el.dataset.src && x.id === el.dataset.id);
    if (!c) { toast('That event is no longer on your calendar.'); return; }
    if (state.goals.length === 0) { openModal(goalFormHTML(null)); return; }
    const taken = R.sameTitle(c.title, R.openTasks(state.tasks));
    const prefill = {
      title: taken ? `${c.title} (${fmtDay(c.date)})` : c.title,
      fixedDate: c.date, fixedTime: c.start, minutes: c.minutes, deadline: c.date,
      priority: R.isUrgentByDate({ deadline: c.date }, todayKey(), S()) ? 'both' : 'important',
      place: c.commute ? 'commute' : 'everywhere',
      eventRef: { src: c.src, id: c.id, date: c.date },
    };
    openModal(taskFormHTML(null, { prefill }), true);
    refreshSideCalendar();
  },
  'connect-google': async (el) => {
    try {
      await G.connect({ quick: !el.dataset.pick && G.driveAllowed() });
      toast(G.connectedName() ? `Connected to ${G.connectedName()}.` : 'Google Calendar connected.');
      if (modal.querySelector('form[data-form="settings"]')) openModal(settingsHTML());
      render(); refreshSideCalendar();
    } catch (err) { connectFailed(err); }
  },
  'new-task': (el) => {
    if (state.goals.length === 0) { openModal(goalFormHTML(null)); return; }
    openModal(taskFormHTML(null, { dayKey: el.dataset.day, goalId: el.dataset.goal }), true);
    refreshSideCalendar();
  },
  'edit-task': (el) => { openModal(taskFormHTML(task(el.dataset.id), {}), true); refreshSideCalendar(); },
  'ask-claude': () => askClaude(),
  'complete-task': (el) => {
    const t = task(el.dataset.id);
    // The card moves on to the next task under the same finger: a second quick tap must not finish that one too.
    if (!t || t.status === 'done' || performance.now() - (ui.doneTap || -1000) < 700) return;
    ui.doneTap = performance.now();
    Object.assign(t, { status: 'done', doneAt: new Date().toISOString(), lastTouchedAt: new Date().toISOString() });
    state.log.push({ at: new Date().toISOString(), date: todayKey(), taskId: t.id, title: t.title, result: 'done', reason: null });
    if (modal.querySelector('[data-form="calitem"]')) closeModal();
    persist([`Done: ${t.title}`]);
  },
  'reopen-task': (el) => {
    const t = task(el.dataset.id);
    if (!t || t.status !== 'done' || performance.now() - (ui.doneTap || -1000) < 700) return; // a double tap on the check stays done
    ui.doneTap = performance.now();
    Object.assign(t, { status: 'open', doneAt: null });
    persist([`Open again: ${t.title}`]);
  },
  'pick-goal': (el) => { const t = task(el.dataset.id); if (t) openModal(goalPickHTML(t)); },
  'set-goal': (el) => {
    const t = task(el.dataset.id);
    const g = goal(el.dataset.goal);
    if (!t || !g) return;
    Object.assign(t, { goalId: g.id, goalBy: 'me', lastTouchedAt: new Date().toISOString() });
    closeModal();
    persist([`Goal: ${g.title}`]);
  },
  'keep-task': (el) => { task(el.dataset.id).lastTouchedAt = new Date().toISOString(); persist(['Kept. It stays important.']); },
  'demote-task': (el) => setImportant(el.dataset.id, false),
  'accept-proposal': async (el) => {
    const key = el.dataset.day;
    el.disabled = true;
    await applyProposal(key);
    persist();
    await setPlan(key); // writes Google Calendar with the reminders
  },
  'change-proposal': async (el) => {
    const key = el.dataset.day;
    await applyProposal(key);
    ui.planDay = key === todayKey() ? 'today' : 'tomorrow';
    ui.planDayAt = Date.now();
    persist(['Change anything here: tap a time to move it, or x to take a task out.']);
    if (location.hash !== '#plan') location.hash = '#plan';
  },
  'repropose': async (el) => {
    const key = el.dataset.day;
    await applyProposal(key, { replace: true });
    persist([getDay(key).set ? 'Plan updated. Tap "Update Google Calendar" when you are ready.' : 'Plan updated.']);
  },
  'keep-plan': (el) => { getDay(el.dataset.day).prioChanged = false; persist(); },
  'toggle-important': (el) => {
    if (performance.now() - (ui.starTap || -1000) < 700) return;
    ui.starTap = performance.now();
    const t = task(el.dataset.id);
    if (t) setImportant(t.id, !R.isImportant(t));
  },
  'cap-important': (el) => { ui.capImportant = !ui.capImportant; el.setAttribute('aria-pressed', String(ui.capImportant)); el.querySelector('.ic-star')?.classList.toggle('is-on', ui.capImportant); document.getElementById('cap-text')?.focus(); },
  'goal-up': (el) => {
    // Swap with the goal above it, skipping "Keep life running" (always last).
    const i = state.goals.findIndex((g) => g.id === el.dataset.id);
    let j = i - 1;
    while (j >= 0 && state.goals[j].id === 'life') j -= 1;
    if (i <= 0 || j < 0) return;
    [state.goals[j], state.goals[i]] = [state.goals[i], state.goals[j]];
    persist(['Goal moved up. Its tasks now come first.']);
  },
  'delete-task': () => {
    const id = modal.querySelector('form').dataset.id;
    if (!confirm('Delete this task for good?')) return;
    state.tasks = state.tasks.filter((t) => t.id !== id);
    Object.values(state.days).forEach((d) => { d.taskIds = d.taskIds.filter((x) => x !== id); });
    closeModal();
    persist(['Task deleted.']);
  },
  'new-goal': () => openModal(goalFormHTML(null)),
  'edit-goal': (el) => openModal(goalFormHTML(goal(el.dataset.id))),
  'delete-goal': () => {
    const id = modal.querySelector('form').dataset.id;
    if (openCount(id) > 0) { toast('This goal still has open tasks. Finish or move them first.'); return; }
    if (!confirm('Delete this goal?')) return;
    state.goals = state.goals.filter((g) => g.id !== id);
    closeModal();
    persist(['Goal deleted.']);
  },
  'cal-move': (el) => { ui.calDay = R.addDays(ui.calDay || todayKey(), Number(el.dataset.step)); render(); },
  'cal-today': () => { ui.calDay = todayKey(); render(); },
  'new-event': () => openModal(eventFormHTML(null, ui.calDay)),
  'edit-event': (el) => { const e = state.events.find((x) => x.id === el.dataset.id); if (e) openModal(eventFormHTML(e)); },
  'delete-event': () => {
    const id = modal.querySelector('form').dataset.id;
    const e = state.events.find((x) => x.id === id);
    if (!confirm(e && e.repeat === 'weekly' ? 'Delete this event and all its weekly repeats?' : 'Delete this event?')) return;
    state.events = state.events.filter((x) => x.id !== id);
    markPlansStale(e);
    closeModal();
    persist(['Event deleted.']);
  },
  'open-dump': () => openModal(talkHTML(), false),
  'mic': (el) => toggleMic(el),
  'talk-save': (el) => {
    const text = (modal.querySelector('#talk-text')?.value || '').trim();
    if (!text) { modal.querySelector('.talk-status').textContent = 'Say or type something first.'; return; }
    handleTalk(text, { button: el });
  },
  'talk-add': () => addTalkTasks(),
  'talk-skip': () => {
    const after = talkDraft ? talkDraft.after : () => {};
    const prefix = talkDraft ? talkDraft.prefix : '';
    const wasNote = !(talkDraft && talkDraft.heading);
    talkDraft = null; closeModal(); after(); render(); toast(wasNote ? `${prefix}Note saved.` : 'Nothing added.');
  },
  'review': (el) => openModal(reviewHTML(Number(el.dataset.block))),
  'open-settings': () => openModal(settingsHTML()),
  'export': () => exportBackup(state),
  'close-modal': () => closeModal(),
  ...DIRECTION_ACTIONS,
};

document.addEventListener('click', (e) => {
  // Toggle buttons inside a group (priority, place, results, reasons, who writes steps).
  const pick = e.target.closest('[data-group] > button');
  if (pick) {
    const group = pick.parentElement;
    group.querySelectorAll('button').forEach((b) => b.setAttribute('aria-pressed', String(b === pick)));
    const name = group.dataset.group;
    const taskForm = modal.querySelector('form[data-form="task"]');
    if (name === 'place') {
      modal.querySelectorAll('.commute-fields').forEach((n) => { n.hidden = pick.dataset.value !== 'commute'; });
      if (taskForm) autoSteps(taskForm);
    }
    if (name === 'computer' && taskForm) autoSteps(taskForm);
    if (name === 'stepsBy') {
      modal.querySelector('.claude-row').hidden = pick.dataset.value !== 'suggest';
      if (pick.dataset.value === 'suggest' && modal.querySelector('#f-title').value.trim()) askClaude();
    }
    if (name.startsWith('result-')) {
      const reason = group.closest('.review-task').querySelector('.reason');
      reason.hidden = pick.dataset.value === 'done';
    }
    return;
  }
  const el = e.target.closest('[data-action]');
  if (el && el.dataset.action === 'cal-item' && el.closest('#side-cal')) return;
  if (el && actions[el.dataset.action]) {
    e.preventDefault();
    actions[el.dataset.action](el);
  }
});

document.addEventListener('change', async (e) => {
  const el = e.target;
  if (el.dataset && el.dataset.doc) {
    const kind = el.dataset.doc;
    const file = el.files && el.files[0];
    if (!file) return;
    ui.docBusy = (ui.docBusy || 0) + 1; // a count, so a second file still being read keeps "Copy" waiting
    render();
    const r = await Docs.readDoc(file);
    ui.docBusy = Math.max(0, ui.docBusy - 1);
    if (r.ok) {
      setCvFile(kind, { name: r.name, text: r.text, words: r.words, pages: r.pages, cut: r.cut, at: new Date().toISOString() });
      toast(`${kind === 'cv' ? 'Your CV' : 'Your LinkedIn'} is in: ${r.words} words read. Now copy the prompt.`);
    } else toast(r.message);
    render();
    return;
  }
  if (el.dataset.change === 'plan-due') {
    const t = task(el.dataset.id);
    if (!t || el.value === 'keep') return;
    if (el.value === 'pick') {
      el.selectedIndex = 0; // the pill reads "Later" again; the date he picks shows under the name
      openModal(taskFormHTML(t, {}), true); refreshSideCalendar(); return;
    }
    const choice = R.dueChoices(todayKey()).find((c) => c.key === el.value);
    if (!choice) return;
    t.deadline = choice.deadline;
    t.lastTouchedAt = new Date().toISOString();
    // Later means not tomorrow: if it was planned there, it leaves that day.
    const tom = state.days[tomorrowKey()];
    if (tom && tom.taskIds.includes(t.id) && (!t.deadline || t.deadline > tomorrowKey())) {
      tom.taskIds = tom.taskIds.filter((id) => id !== t.id);
      if (tom.times) delete tom.times[t.id];
      syncPlan(tomorrowKey());
      toast(`${t.title}: taken out of tomorrow.`);
    }
    Object.assign(t, R.levelFields(t, todayKey(), S()));
    Object.entries(state.days).forEach(([key, d]) => {
      if (key >= todayKey() && d.taskIds.length && d.proposed) d.prioChanged = !samePlan(proposalFor(key), d);
    });
    persist();
    document.getElementById(`due-${t.id}`)?.focus(); // the row may have moved: stay on it
    return;
  }
  if (el.dataset.change === 'plan-length') {
    const key = el.closest('.slots').dataset.day;
    const t = task(el.dataset.id);
    t.minutes = Number(el.value) || t.minutes;
    // Keep a start time you picked but had not saved yet.
    const picked = readTime(el.closest('.plan-row'), `start-${t.id}`);
    if (picked) (getDay(key).times = getDay(key).times || {})[t.id] = picked;
    t.lastTouchedAt = new Date().toISOString();
    syncPlan(key);
    persist();
  } else if (el.dataset.change === 'form-cal-day') {
    if (el.value) setSideDay(el.value); else refreshSideCalendar();
  } else if (el.dataset.change === 'form-deadline') {
    if (el.value && !modal.querySelector('#f-date').value) setSideDay(el.value);
  } else if (el.dataset.change === 'form-cal-redraw' || (el.name && el.name.startsWith('fixedTime_') && el.closest('form[data-form="task"]'))) {
    refreshSideCalendar();
  } else if (el.id === 'f-title' && AI.hasKey()) {
    // With a Claude key, smarter steps arrive once you finish typing the name (unless you wrote your own).
    const form = el.closest('form');
    const inputs = [0, 1, 2].map((i) => form.querySelector(`#f-step${i}`));
    const untouched = inputs.every((inp) => !inp.value.trim() || inp.dataset.auto === inp.value);
    if (pressedValue(form, 'stepsBy') !== 'me' && untouched && el.value.trim()) askClaude();
  } else if (el.dataset.change === 'start-pic') {
    const file = el.files && el.files[0];
    if (!file) return;
    try {
      // Shrunk to 480px so it fits in the browser's storage.
      const img = await createImageBitmap(file);
      const scale = Math.min(1, 480 / Math.max(img.width, img.height));
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext('2d').drawImage(img, 0, 0, canvas.width, canvas.height);
      const data = canvas.toDataURL('image/jpeg', 0.85);
      try { localStorage.setItem(PIC_KEY, data); } catch { toast('This browser is out of space for the picture. Try a smaller one.'); return; }
      const holder = el.closest('div');
      const old = holder.querySelector('img.pic-preview, svg.cat');
      if (old) old.outerHTML = `<img src="${data}" alt="Your start picture" class="pic-preview">`;
      if (!holder.querySelector('[data-action="clear-pic"]')) holder.insertAdjacentHTML('beforeend', '<button type="button" class="btn-link" data-action="clear-pic">Use the drawn cat</button>');
      toast('Picture saved for your start screen.');
    } catch { toast('Could not use that picture. Try a JPG or PNG.'); }
  } else if (el.dataset.change === 'import') {
    try {
      state = await readBackup(el.files[0]);
      save(state);
      closeModal();
      render();
      toast('Backup restored.');
    } catch (err) {
      toast(err.message);
    }
  }
});

function pressedValue(root, group) {
  return root.querySelector(`[data-group="${group}"] [aria-pressed="true"]`)?.dataset.value || null;
}

function showErrors(form, problems) {
  const box = form.querySelector('.errors');
  box.hidden = problems.length === 0;
  box.innerHTML = problems.length ? `<strong>Almost there:</strong><ul>${problems.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : '';
  if (problems.length) box.scrollIntoView({ block: 'nearest' });
}

modal.addEventListener('submit', (e) => {
  e.preventDefault();
  const form = e.target;
  const data = new FormData(form);
  const kind = form.dataset.form;

  if (kind === 'task') {
    const thenCopy = form.dataset.thenCopy === '1';
    delete form.dataset.thenCopy;
    const existing = form.dataset.id ? task(form.dataset.id) : null;
    const nowIso = new Date().toISOString();
    const firstSteps = [0, 1, 2].map((i) => (data.get(`step${i}`) || '').trim()).filter(Boolean);
    const draft = {
      ...(existing || { id: newId(), status: 'open', createdAt: nowIso, pushCount: 0 }),
      title: data.get('title').trim(),
      goalId: data.get('goalId'),
      // Saving the form is his pick, unless the goal stayed what the AI or nobody had chosen.
      goalBy: data.get('goalId') !== form.dataset.goal0 ? 'me' : existing ? R.goalPickedBy(existing) : null,
      important: pressedValue(form, 'important') === 'yes',
      deadline: data.get('deadline') || '',
      minutes: Number(data.get('minutes')) || 30,
      firstSteps,
      firstStep: firstSteps[0] || '',
      stepsBy: pressedValue(form, 'stepsBy') || 'me',
      computer: pressedValue(form, 'computer') !== 'no',
      place: pressedValue(form, 'place') || 'everywhere',
      destination: (data.get('destination') || '').trim(),
      fixedDate: data.get('fixedDate') || '',
      fixedTime: readTime(form, 'fixedTime'),
      needs: data.get('needs').split('\n').map((s) => s.trim()).filter(Boolean).map((text) => ({ text, done: false })),
      lastTouchedAt: nowIso,
      promotionBlocked: false,
      eventRef: (existing && existing.eventRef) || (form.dataset.eventRef ? JSON.parse(form.dataset.eventRef) : null),
    };
    const problems = R.validateTask(draft, state.tasks, todayKey(), S());
    if (problems.length) { showErrors(form, problems); return; }
    if (existing) Object.assign(existing, draft); else state.tasks.push(draft);
    closeModal();
    if (form.dataset.day) addToDay(draft.id, form.dataset.day);
    persist([existing ? 'Task updated.' : 'Task saved.']);
    if (thenCopy) openCopyOf(draft);
  }

  if (kind === 'time') {
    const t = task(form.dataset.id);
    const key = form.dataset.day;
    const start = readTime(form, 'tstart');
    if (!t || !start) { closeModal(); return; }
    t.minutes = Number(data.get('len')) || t.minutes;
    moveTask(key, t.id, start);
    closeModal();
    const clash = overlapWith(t, key);
    persist([`${t.title}: ${t12(start)} to ${t12m(R.toMinutes(start) + t.minutes)}.${clash ? ` It overlaps ${clash.title}.` : ''}${key === todayKey() && R.toMinutes(start) < nowMinutes() ? ' That time already passed today.' : ''}`]);
  }

  if (kind === 'goal') {
    const title = data.get('title').trim();
    const why = data.get('why').trim();
    const problems = [];
    if (!title) problems.push('Name the outcome you want.');
    if (!why) problems.push('Write why it matters, in a sentence or two.');
    if (!form.dataset.id && state.goals.length >= S().maxGoals) problems.push('10 goals is the limit.');
    if (problems.length) { showErrors(form, problems); return; }
    if (form.dataset.id) Object.assign(goal(form.dataset.id), { title, why });
    else state.goals.push({ id: newId(), title, why, createdAt: new Date().toISOString() });
    closeModal();
    persist(['Goal saved.']);
  }

  if (kind === 'review') {
    const index = Number(form.dataset.block);
    const outcomes = {};
    const problems = [];
    form.querySelectorAll('.review-task').forEach((row) => {
      const id = row.dataset.task;
      const result = pressedValue(row, `result-${id}`);
      if (!result) { problems.push(`Pick an answer for "${task(id).title}".`); return; }
      const reason = result === 'done' ? null : pressedValue(row, `reason-${id}`);
      const leftOff = result === 'done' ? '' : (row.querySelector(`#left-${id}`)?.value || '').trim();
      outcomes[id] = { result, reason, leftOff };
    });
    if (problems.length) { showErrors(form, problems); return; }
    const nowIso = new Date().toISOString();
    const { tasks, log } = R.applyReview(state.tasks, outcomes, nowIso);
    state.tasks = tasks.map((t) => {
      const o = outcomes[t.id];
      if (!o) return t;
      if (o.result === 'done') return { ...t, progress: '' };
      return o.leftOff ? { ...t, progress: o.leftOff, progressAt: nowIso } : t;
    });
    state.log.push(...log.map((l) => ({ ...l, date: todayKey(), leftOff: outcomes[l.taskId]?.leftOff || '' })));
    const day = getDay(todayKey());
    day.reviewed = day.reviewed || {};
    (day.plan.blocks[index]?.taskIds || []).forEach((id) => { day.reviewed[id] = true; });
    const back = Object.values(outcomes).filter((o) => o.result !== 'done').length;
    closeModal();
    persist([back ? `Saved. ${back} task${back === 1 ? '' : 's'} still in your tasks.` : 'Saved. Everything done.']);
  }

  if (kind === 'event') {
    const title = String(data.get('title') || '').trim();
    const date = data.get('date');
    const start = readTime(form, 'start');
    const end = readTime(form, 'end');
    const where = pressedValue(form, 'where') || 'nearby';
    const problems = [];
    if (!title) problems.push('Name the event.');
    if (!date) problems.push('Pick the day.');
    if (!start || !end) problems.push('Add when it starts and ends.');
    const minutes = start && end ? R.toMinutes(end) - R.toMinutes(start) : 0;
    if (start && end && minutes <= 0) problems.push('The end time must be after the start.');
    if (problems.length) { showErrors(form, problems); return; }
    const before = form.dataset.id ? { ...state.events.find((x) => x.id === form.dataset.id) } : null;
    const draft = {
      id: form.dataset.id || newId(), title, date, start, minutes,
      mode: where === 'online' ? 'online' : 'in_person',
      commute: where === 'commute',
      repeat: data.get('repeat') ? 'weekly' : 'none',
    };
    if (before) Object.assign(state.events.find((x) => x.id === draft.id), draft); else state.events.push(draft);
    markPlansStale(before);
    markPlansStale(draft);
    closeModal();
    persist(['Event saved.']);
  }

  if (kind === 'settings') {
    const starts = [...new Set(String(data.get('blockStarts')).split(',').map(R.parseTime).filter(Boolean))].sort().slice(0, 1);
    const gid = String(data.get('googleClientId') || '').trim();
    const problems = [];
    if (starts.length === 0) problems.push('Add the time to start placing tasks, like 8:00 AM.');
    if (gid && !gid.endsWith('.apps.googleusercontent.com')) problems.push('The Google Client ID ends with .apps.googleusercontent.com. Copy the whole thing.');
    const key = String(data.get('claudeKey') || '').trim();
    if (key && !AI.looksLikeKey(key)) problems.push('That is not a Claude API key. It starts with sk-ant- and comes from console.anthropic.com > API keys.');
    if (problems.length) { showErrors(form, problems); return; }
    state.settings = {
      ...S(),
      commuteMinutes: Math.max(0, Number(data.get('commuteMinutes')) || 0),
      blockStarts: starts,
      staleDays: Math.max(3, Number(data.get('staleDays')) || 21),
    };
    if (gid !== G.getClientId()) G.setClientId(gid);
    const calId = String(data.get('googleCalendarId') || '').trim();
    if (calId !== G.getCalendarId()) G.setCalendarId(calId);
    AI.setKey(String(data.get('claudeKey') || ''));
    ui.goalsOffUntil = 0; // a new key: try the goals again
    closeModal();
    persist(['Settings saved.']);
  }
});

// The close event arrives a moment later; if a new window already opened (like the copy), leave it alone.
modal.addEventListener('close', () => {
  if (modal.open) return;
  // Closed with Esc after the break ended: same as "Not now". Before the end, the break goes on.
  if (modal.querySelector('[data-form="back"]') && R.breakState(R.activeBreak(state.moments), Date.now()) === 'over') finishBreak('not_now');
  if (modal.querySelector('[data-form="pause"]')) pause = null;
  if (modal.querySelector('[data-form="morning"]') && ui.morning) closeMorning(null); // closed with Esc or the back gesture
  stopMic(); stopStarterTimer(); modal.innerHTML = ''; modal.classList.remove('wide');
  if (ui.backWaiting) { ui.backWaiting = false; setTimeout(checkBreak, 300); }
});

// ---------- move a planned task by dragging it on the calendar ----------

let moving = null;

document.addEventListener('pointerdown', (e) => {
  const ev = e.target.closest && e.target.closest('.ev[data-move]');
  if (!ev || ev.closest('#side-cal') || e.button > 0) return;
  e.preventDefault();
  const grid = ev.closest('.grid');
  moving = { ev, y0: e.clientY, top0: parseFloat(ev.style.top) || 0, px: Number(grid.dataset.px) || 40, dm: 0, moved: false };
  ev.classList.add('moving');
  try { ev.setPointerCapture(e.pointerId); } catch { /* fine */ }
});
document.addEventListener('pointermove', (e) => {
  if (!moving) return;
  const dy = e.clientY - moving.y0;
  if (Math.abs(dy) > 4) moving.moved = true;
  moving.dm = Math.round(((dy / moving.px) * 60) / 15) * 15;
  moving.ev.style.top = `${moving.top0 + (moving.dm / 60) * moving.px}px`;
});
function endMove(cancel) {
  if (!moving) return;
  const { ev, dm, moved } = moving;
  moving = null;
  ev.classList.remove('moving');
  const id = ev.dataset.move;
  const key = ev.dataset.date;
  if (cancel) { render(); return; }
  if (!moved) { openModal(timeFormHTML(id, key)); return; } // a tap opens a small "Change time" window
  const t = task(id);
  const old = timeOn(t, key);
  if (!t || !old || !dm) { render(); return; }
  const start = Math.max(0, Math.min(24 * 60 - (t.minutes || 30), R.toMinutes(old) + dm));
  moveTask(key, id, R.toHHMM(start));
  const clash = overlapWith(t, key);
  persist([`${t.title}: now ${t12m(start)}.${clash ? ` It overlaps ${clash.title}.` : ''}`]);
}
document.addEventListener('pointerup', () => endMove(false));
document.addEventListener('pointercancel', () => endMove(true));

document.addEventListener('keydown', (e) => {
  if (e.key === 'Enter' && e.target && e.target.id === 'cap-text' && !e.isComposing) {
    e.preventDefault();
    quickCapture(false);
  }
});
document.addEventListener('input', (e) => {
  if (e.target && e.target.id === 'cap-text') e.target.removeAttribute('aria-invalid');
  if (e.target && e.target.id === 'f-title') autoSteps(e.target.closest('form'));
});

// ---------- drag a task from the list into today or tomorrow ----------

document.addEventListener('dragstart', (e) => {
  const row = e.target.closest && e.target.closest('[data-task-drag]');
  if (!row) return;
  e.dataTransfer.setData('text/plain', row.dataset.taskDrag);
  e.dataTransfer.effectAllowed = 'copy';
  document.body.classList.add('dragging-task');
});
document.addEventListener('dragend', () => {
  document.body.classList.remove('dragging-task');
  document.querySelectorAll('.drop-over').forEach((z) => z.classList.remove('drop-over'));
});
const dropZone = (el) => el.closest && (el.closest('.col-day') || el.closest('[data-drop-priority]'));
document.addEventListener('dragover', (e) => {
  const zone = dropZone(e.target);
  if (!zone || !document.body.classList.contains('dragging-task')) return;
  e.preventDefault();
  zone.classList.add('drop-over');
});
document.addEventListener('dragleave', (e) => {
  const zone = dropZone(e.target);
  if (zone && !zone.contains(e.relatedTarget)) zone.classList.remove('drop-over');
});
document.addEventListener('drop', (e) => {
  const zone = dropZone(e.target);
  if (!zone) return;
  e.preventDefault();
  zone.classList.remove('drop-over');
  document.body.classList.remove('dragging-task');
  const id = e.dataTransfer.getData('text/plain');
  if (!id || !task(id)) return;
  if (zone.dataset.dropPriority) { changePriority(id, zone.dataset.dropPriority); return; }
  const key = zone.querySelector('.slots')?.dataset.day;
  if (key) addToDay(id, key);
});

// ---------- pick a time by dragging on the task form's calendar ----------

let timePick = null;

function pickMinute(y) {
  const m = SIDE.startHour * 60 + ((y - timePick.rect.top) / SIDE.px) * 60;
  return Math.max(SIDE.startHour * 60, Math.min(SIDE.endHour * 60, Math.round(m / 15) * 15));
}

function drawPick() {
  const a = Math.min(timePick.from, timePick.to);
  const b = Math.max(timePick.from, timePick.to);
  const len = b > a ? b - a : (Number(modal.querySelector('#f-minutes')?.value) || 30);
  timePick.sel.style.top = `${((a - SIDE.startHour * 60) / 60) * SIDE.px}px`;
  timePick.sel.style.height = `${Math.max((len / 60) * SIDE.px, 14)}px`;
  timePick.sel.textContent = `${t12m(a)} - ${t12m(a + len)}`;
}

document.addEventListener('pointerdown', (e) => {
  const grid = e.target.closest && e.target.closest('#side-cal .grid');
  if (!grid || e.button > 0) return;
  if (e.pointerType === 'mouse') e.preventDefault();
  const sel = document.createElement('div');
  sel.className = 'pick-sel';
  grid.appendChild(sel);
  timePick = { grid, sel, rect: grid.getBoundingClientRect(), moved: false, touch: e.pointerType !== 'mouse' };
  timePick.from = pickMinute(e.clientY);
  timePick.to = timePick.from;
  drawPick();
});
document.addEventListener('pointermove', (e) => {
  if (!timePick) return;
  const to = pickMinute(e.clientY);
  if (to !== timePick.to) { timePick.to = to; timePick.moved = true; drawPick(); }
});
document.addEventListener('pointercancel', () => { if (timePick) { timePick.sel.remove(); timePick = null; } });
document.addEventListener('pointerup', () => {
  if (!timePick) return;
  const { from, moved, sel, touch } = timePick;
  let { to } = timePick;
  timePick = null;
  sel.remove();
  const form = modal.querySelector('form[data-form="task"]');
  if (!form) return;
  // On a phone, dragging scrolls the page, so a tap sets the start and keeps the length you typed.
  if (touch && !moved) to = from + (Number(modal.querySelector('#f-minutes')?.value) || 30);
  if (!moved && !touch || Math.abs(to - from) < 15) {
    const hint = modal.querySelector('.side-hint');
    if (hint) hint.textContent = 'Press and drag down over the time you want (a click does nothing).';
    return;
  }
  const start = Math.min(from, to);
  const hhmm = R.toHHMM(start);
  const [h, m] = hhmm.split(':').map(Number);
  form.querySelector('[name="fixedTime_h"]').value = String(h % 12 === 0 ? 12 : h % 12);
  form.querySelector('[name="fixedTime_m"]').value = String(m).padStart(2, '0');
  form.querySelector('[name="fixedTime_ap"]').value = h >= 12 ? 'PM' : 'AM';
  const day = modal.querySelector('#side-cal').dataset.day;
  form.querySelector('#f-date').value = day;
  form.querySelector('#f-minutes').value = Math.abs(to - from);
  const deadline = form.querySelector('#f-deadline');
  if (!deadline.value) deadline.value = day;
  const end = start + Math.abs(to - from);
  const clash = calendarItems(day).find((c) => R.toMinutes(c.start) < end && R.toMinutes(c.start) + c.minutes > start);
  if (clash) toast(`Heads up: this overlaps "${clash.title}" at ${t12(clash.start)}.`);
  refreshSideCalendar();
});

// ---------- start ----------

window.addEventListener('hashchange', () => {
  render();
  view.focus({ preventScroll: true });
  const to = ui.scrollTo ? document.getElementById(ui.scrollTo) : null;
  ui.scrollTo = null;
  if (to) to.scrollIntoView({ block: 'start' }); else window.scrollTo(0, 0);
});

// Ask the browser not to clear this site's data when space runs low.
try { navigator.storage?.persist?.(); } catch { /* not supported */ }

takeSetupLink();
// Saved data could not be read: start this device fresh from Drive instead of sending an empty copy.
if (loadFailed()) setSync({ fileId: getSync().fileId });
onSave(() => {
  clearTimeout(sync.timer);
  sync.timer = setTimeout(() => syncNow(), 1500);
  renderSyncPill();
});
G.onConnect(() => {
  sync.error = '';
  ui.connectFails = 0;
  // Another Google account has another Drive copy: join with it as if for the first time.
  const meta = getSync();
  if (meta.account && G.lastAccount() && meta.account !== G.lastAccount()) setSync({});
  syncNow({ manual: true });
});
modal.addEventListener('close', () => setTimeout(() => {
  if (ui.needRender && !userBusy()) { ui.needRender = false; render(); }
  if (G.isConnected()) syncNow();
}, 0));
// Another tab or the installed app saved: use its data here too, so an old tab never sends old data.
window.addEventListener('storage', (e) => {
  if (e.key !== 'personal-io:v1' || !e.newValue) return;
  state = load();
  renderWhenFree();
  checkBreak();
});
document.addEventListener('visibilitychange', () => {
  followTick();
  flushStrengthTimer(); // page time counts only while the page is on screen
  if (document.visibilityState === 'hidden') { endVisit(); follow.sitMs = 0; follow.sinceStartMs = 0; follow.said = false; Play.leave(); }
  if (document.visibilityState === 'visible') {
    openedAt = Date.now();
    if (G.isConnected() && Date.now() - sync.lastCheck > 15000) syncNow().then(checkBreak, checkBreak);
    else checkBreak();
  }
  if (document.visibilityState === 'hidden' && G.isConnected() && localChanged()) { clearTimeout(sync.timer); syncNow(); }
});

// The games borrow a few things from the app; their buttons join the same table of actions.
Play.init({
  state: () => state,
  save: () => save(state),
  saveQuiet: () => save(state, { quiet: true }),
  render: () => render(),
  addMoment, momentById, touch, todayKey, nextTask, firstMinute, esc, playInput,
  timeToday: (t) => (state.days[todayKey()] && state.days[todayKey()].taskIds.includes(t.id) ? timeOn(t, todayKey()) : null),
  start: (id) => { if (location.hash !== '#today') location.hash = '#today'; openStarter(task(id), { from: 'play' }); },
  planPlay: () => actions['pause-feel']({ dataset: { feel: 'break' } }),
});
Object.assign(actions, Play.actions);
setInterval(() => followTick(), 15000); // the Follower's clock

const startupMessages = dailyCheck();
render();
startupMessages.forEach(toast);
if (ui.bridgeToast) { toast('Connected to your Google bridge. Bringing your data.'); G.pingBridge().catch(() => {}); }
else if (ui.setupToast) toast('Google is set up on this device. Tap Sync and sign in to bring your data.');
else if (!G.usingBridge() && G.isConfigured() && !G.isConnected() && !G.calendarOnly() && getSync().fileId) toast('This device may be behind your other one.', { label: 'Sync now', data: { action: 'sync-now' } });
// The welcome, the start screen and the break check wait for the Drive copy (a few seconds at most),
// so they see the newest data. If a window is already open, the welcome comes at the next minute.
(() => {
  let done = false;
  const go = () => { if (done) return; done = true; if (!modal.open) maybeWelcome(); maybeAutoStart(); checkBreak(); };
  setTimeout(go, 8000);
  syncNow().then(() => sync.busy).catch(() => {}).finally(go);
})();
setInterval(() => { if (R.activeBreak(state.moments) || backWindowId()) checkBreak(); }, 15000);

// Keep the "now" line and current block fresh, without disturbing typing.
setInterval(() => {
  const busy = !!recognizer || capBusy() || (view.contains(document.activeElement) && /INPUT|TEXTAREA|SELECT/.test(document.activeElement.tagName));
  if (!busy && !modal.open) {
    const msgs = dailyCheck();
    render();
    msgs.forEach(toast);
    maybeWelcome();
  }
  maybeAutoStart();
  if (document.visibilityState === 'visible' && Date.now() - sync.lastCheck > 110000) syncNow();
}, 60000);

if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
