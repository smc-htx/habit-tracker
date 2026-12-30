import * as D from './dates.js';
import * as C from './changes.js';
import { openStore } from './store.js';

const $ = (id) => document.getElementById(id);
const UNDO_LIMIT = 50;

let store;
let data;
let viewed = null;        // null follows the live "today"; otherwise a past day
let sleepOnTracker = false; // between midnight and 4 a.m., show the earlier morning's sleep instead
let undoStack = [];
let queue = Promise.resolve();
let dialogTarget = null;

const today = () => D.trackerDay(new Date());
const day = () => viewed ?? today();
const sleepDay = () => (viewed || sleepOnTracker ? day() : D.calendarDay(new Date()));
const zynMg = () => data.meta.get('zynMg')?.value ?? 3;

function problem(message) {
  $('problem').textContent = message;
  $('problem').hidden = !message;
}

// ---------- saving ----------

/** Runs one at a time, so quick taps never overlap. `build` sees the newest data. */
function change(build) {
  queue = queue.then(async () => {
    const made = build();
    if (!made) return;
    await store.save(made.edits);
    C.applyTo(data, made);
    undoStack = [...undoStack, made].slice(-UNDO_LIMIT);
    problem('');
  }).catch(saveFailed).finally(render);
  return queue;
}

function undo() {
  queue = queue.then(async () => {
    const last = undoStack.at(-1);
    if (!last) return;
    const back = C.reverse(last);
    await store.save(back.edits);
    C.applyTo(data, back);
    undoStack = undoStack.slice(0, -1);
  }).catch(saveFailed).finally(() => { showSavedSleep(); render(); });
}

function saveSetting(id, value) {
  const edits = [{ store: 'meta', id, after: { id, value } }];
  queue = queue.then(async () => { await store.save(edits); C.applyTo(data, { edits }); }).catch(saveFailed).finally(render);
}

function saveFailed(error) {
  console.error(error);
  problem('That did not save. Close this page, open it again, and try once more.');
}

// ---------- drawing ----------

function setHtml(node, html) {
  if (node.dataset.html !== html) { node.innerHTML = html; node.dataset.html = html; }
}

function total(node, text) {
  node.textContent = text ?? 'Not logged';
  node.classList.toggle('blank', text === null);
}

function render() {
  const live = day() === today();
  $('day-title').textContent = live ? 'Today' : day() === D.addDays(today(), -1) ? 'Yesterday' : D.formatDay(day(), { weekday: 'long' });
  $('day-date').textContent = D.formatDay(day(), live || day() === D.addDays(today(), -1)
    ? { weekday: 'long', month: 'long', day: 'numeric' } : { month: 'long', day: 'numeric', year: 'numeric' });
  $('day-next').disabled = live;
  $('day-today').hidden = live;
  renderSleep(live);
  renderZyn(live);

  const last = undoStack.at(-1);
  $('undo-bar').hidden = !last;
  if (last) $('undo-label').textContent = last.day === day() ? last.label : `${last.label} (${D.formatDay(last.day, { month: 'short', day: 'numeric' })})`;
}

const typingSleep = () => ['sleep-bed', 'sleep-wake'].includes(document.activeElement?.id);

/** Fill the time boxes from saved data. Never called while someone is typing in them. */
function showSavedSleep() {
  const saved = data.entries.get(C.sleepId(sleepDay()));
  $('sleep-bed').value = saved?.bed ?? '';
  $('sleep-wake').value = saved?.wake ?? '';
  $('sleep-bed').dataset.day = sleepDay();
}

function renderSleep(live) {
  if (!typingSleep() && $('sleep-bed').dataset.day !== sleepDay()) showSavedSleep();
  const shown = $('sleep-bed').dataset.day;
  const bed = $('sleep-bed').value, wake = $('sleep-wake').value;
  const minutes = D.sleepMinutes(shown, bed, wake);
  total($('sleep-total'), minutes === null ? null : D.formatDuration(minutes));
  $('sleep-note').textContent =
    bed && wake && minutes === null ? 'The wake time is not after the bedtime. Check a.m. and p.m.'
    : bed && !wake ? 'Add the time you woke up to see your hours.'
    : wake && !bed ? 'Add your bedtime to see your hours.'
    : '';

  const calendar = D.calendarDay(new Date());
  const early = live && calendar !== today();
  $('sleep-date').hidden = !early;
  $('sleep-date').textContent = `For waking up on ${D.formatDay(shown)}`;
  $('sleep-switch').hidden = !early;
  $('sleep-switch').textContent = `Show ${D.formatDay(sleepOnTracker ? calendar : today())} instead`;
}

function renderZyn(live) {
  const s = C.daySummary(data.entries, 'zyn', day());
  total($('zyn-total'), !s.logged ? null : s.count ? `${s.count} · ${round(s.mg)} mg` : '0');

  const last = live ? C.lastTap(data.entries, 'zyn', Date.now()) : null;
  $('zyn-since').textContent = last ? `Last one: ${since(Date.now() - last.at)}` : '';

  const mg = zynMg();
  const strengths = [...new Set([3, 6, mg])].sort((a, b) => a - b);
  setHtml($('zyn-strengths'), strengths.map((v) => `<button data-mg="${v}" aria-pressed="${v === mg}">${v} mg</button>`).join('')
    + '<button data-mg="other">Other</button>');

  $('zyn-none').textContent = live ? 'None today' : 'None this day';
  $('zyn-none').setAttribute('aria-pressed', String(s.none));
  $('zyn-none').disabled = s.count > 0;

  setHtml($('zyn-list'), s.taps.map((t) => `<li><button data-id="${t.id}">
    <span>${D.formatClock(t.clock)}${D.isAfterMidnight(t.clock) ? ' <small>after midnight</small>' : ''}</span>
    <small>${t.mg} mg · Edit</small></button></li>`).join(''));
}

const round = (n) => Math.round(n * 10) / 10;
const since = (ms) => { const text = D.formatSince(ms); return text === 'just now' ? text : `${text} ago`; };

// ---------- sleep ----------

function commitSleep() {
  const shown = $('sleep-bed').dataset.day;
  if (!shown) return;
  const bed = $('sleep-bed').value, wake = $('sleep-wake').value;
  change(() => C.setSleep(data.entries, shown, bed, wake));
}
for (const id of ['sleep-bed', 'sleep-wake']) {
  // The phone's time wheel reports every movement, so hours update live and the entry saves once, on leaving the box.
  $(id).addEventListener('input', () => renderSleep(day() === today()));
  $(id).addEventListener('blur', commitSleep);
}
$('sleep-switch').addEventListener('click', () => { sleepOnTracker = !sleepOnTracker; render(); });

// ---------- Zyn ----------

$('zyn-add').addEventListener('click', () => {
  if (viewed) openDialog({ kind: 'add', day: viewed });
  else { const now = new Date(); change(() => C.addZynNow(data.entries, now, zynMg())); }
});
$('zyn-none').addEventListener('click', () => {
  const d = day();
  change(() => C.setNone(data.entries, 'zyn', d, !data.entries.has(C.noneId('zyn', d))));
});
$('zyn-strengths').addEventListener('click', (e) => {
  const mg = e.target.closest('button')?.dataset.mg;
  if (mg === 'other') openDialog({ kind: 'strength' });
  else if (mg) saveSetting('zynMg', Number(mg));
});
$('zyn-list').addEventListener('click', (e) => {
  const id = e.target.closest('button')?.dataset.id;
  if (id) openDialog({ kind: 'edit', id, day: data.entries.get(id).day });
});

function openDialog(target) {
  dialogTarget = target;
  const tap = target.kind === 'edit' ? data.entries.get(target.id) : null;
  $('tap-title').textContent = { add: 'Add a Zyn', edit: 'Edit this Zyn', strength: 'Zyn strength' }[target.kind];
  $('tap-time-row').hidden = target.kind === 'strength';
  $('tap-time').value = tap?.clock ?? '';
  $('tap-mg').value = tap?.mg ?? (target.kind === 'strength' ? '' : zynMg());
  $('tap-note').textContent = target.kind === 'strength' ? 'This becomes the strength for each +1.'
    : `Counts toward ${D.formatDay(target.day)}. Times before 4 a.m. mean late that night.`;
  $('tap-error').textContent = '';
  $('tap-remove').hidden = target.kind !== 'edit';
  $('tap-dialog').showModal();
}

$('tap-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const { kind, id, day: d } = dialogTarget;
  const mg = Number($('tap-mg').value.trim().replace(',', '.'));
  const clock = $('tap-time').value;
  const error =
    kind !== 'strength' && !clock ? 'Choose a time.'
    : kind !== 'strength' && D.trackerMoment(d, clock) > new Date() ? 'That time has not happened yet.'
    : !(mg > 0 && mg <= 100) ? 'Enter a strength between 0 and 100 mg, such as 6.'
    : '';
  $('tap-error').textContent = error;
  if (error) return;
  $('tap-dialog').close();
  if (kind === 'strength') saveSetting('zynMg', mg);
  else change(() => (kind === 'add' ? C.addZynAt(data.entries, d, clock, mg) : C.editZyn(data.entries, id, clock, mg)));
});
$('tap-cancel').addEventListener('click', () => $('tap-dialog').close());
$('tap-remove').addEventListener('click', () => {
  const { id } = dialogTarget;
  $('tap-dialog').close();
  change(() => C.removeZyn(data.entries, id));
});

// ---------- moving around ----------

function goTo(next) {
  viewed = next >= today() ? null : next;
  sleepOnTracker = false;
  render();
}
$('day-back').addEventListener('click', () => goTo(D.addDays(day(), -1)));
$('day-next').addEventListener('click', () => goTo(D.addDays(day(), 1)));
$('day-today').addEventListener('click', () => goTo(today()));
$('undo').addEventListener('click', undo);

document.querySelector('nav').addEventListener('click', (e) => {
  const tab = e.target.closest('button')?.dataset.tab;
  if (!tab) return;
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    $(`tab-${b.dataset.tab}`).hidden = b.dataset.tab !== tab;
  }
  scrollTo(0, 0);
});

document.addEventListener('visibilitychange', () => {
  if (!data) return;
  if (document.hidden) commitSleep();
  else queue = queue.then(async () => { data = await store.load(); }).catch(saveFailed).finally(() => { if (!typingSleep()) showSavedSleep(); render(); });
});
setInterval(() => { if (data && !document.hidden) render(); }, 20000);

// ---------- start ----------

try {
  store = await openStore();
  data = await store.load();
  render();
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear this data
} catch (error) {
  console.error(error);
  problem('This browser is not letting the app save anything. Private browsing can cause this, so try a normal Safari tab.');
}
