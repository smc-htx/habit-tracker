import * as D from './dates.js';
import * as C from './changes.js';
import { openStore } from './store.js';
import { createGoalsView } from './goals-view.js';
import { createWeightView } from './weight-view.js';
import { createLogView, esc } from './log-view.js';
import { createZynView } from './zyn-view.js';
import { createBackupView } from './backup-view.js';
import { startUpdates } from './updates.js';

const $ = (id) => document.getElementById(id);
const UNDO_LIMIT = 50;

let store;
let data;
let viewed = null;        // null follows the live "today"; otherwise a past day
let wokeEarly = false;    // up before 4 a.m.: show the new calendar day's sleep
let undoStack = [];
let queue = Promise.resolve();
let dialogTarget = null;

const today = () => D.trackerDay(new Date());
const day = () => viewed ?? today();
const sleepDay = () => (!viewed && wokeEarly ? D.calendarDay(new Date()) : day());
const STRENGTHS = [1.5, 3];
const zynMg = () => data.meta.get('zynStrength')?.value ?? STRENGTHS[0];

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
  }).catch(saveFailed).finally(() => { showSavedSleep(); weightView.refill(); render(); });
}

function saveSetting(id, value) { // returns once saved
  const edits = [{ store: 'meta', id, after: { id, value } }];
  queue = queue.then(async () => { await store.save(edits); C.applyTo(data, { edits }); }).catch(saveFailed).finally(render);
  return queue;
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
  renderTaps('zyn', live);
  renderStrengths();
  renderTaps('alcohol', live);
  for (const type of Object.keys(C.CHECKS)) renderChecks(type, live);
  logView.render(live);
  weightView.render();
  goalsView.render();
  zynView.render();

  const last = undoStack.at(-1);
  $('undo-bar').hidden = !last;
  if (last) $('undo-label').textContent = !last.day || last.day === day() ? last.label : `${last.label} (${D.formatDay(last.day, { month: 'short', day: 'numeric' })})`;
}

const typingSleep = () => ['sleep-bed', 'sleep-wake'].includes(document.activeElement?.id);

const night = (wakeDay) => data.entries.get(C.sleepId(wakeDay));

/** Fill the time boxes from saved data. Never called while someone is typing in them. */
function showSavedSleep() {
  const d = sleepDay();
  $('sleep-wake').value = night(d)?.wake ?? '';
  $('sleep-bed').value = night(D.addDays(d, 1))?.bed ?? ''; // tonight's bedtime belongs to tomorrow's wake-up
  $('sleep-bed').dataset.day = d;
}

function renderSleep(live) {
  if (!typingSleep() && $('sleep-bed').dataset.day !== sleepDay()) showSavedSleep();
  const shown = $('sleep-bed').dataset.day;
  const bed = night(shown)?.bed, wake = $('sleep-wake').value;
  const minutes = D.sleepMinutes(shown, bed, wake);
  total($('sleep-total'), minutes === null ? null : D.formatDuration(minutes));
  $('sleep-note').textContent = bed && wake && minutes === null
    ? 'The wake time is not after the bedtime. Check a.m. and p.m.' : '';

  const calendar = D.calendarDay(new Date());
  const early = live && calendar !== today();
  const when = live && !early ? 'Last night' : 'The night before';
  $('sleep-last').textContent = bed ? `${when}: bedtime ${D.formatClock(bed)} · Edit`
    : when === 'Last night' ? "Add last night's bedtime" : 'Add the bedtime from the night before';
  $('sleep-bed-label').textContent = live && !wokeEarly ? 'Bedtime tonight' : 'Bedtime that night';

  $('sleep-date').hidden = !(early && wokeEarly);
  $('sleep-date').textContent = `For waking up on ${D.formatDay(shown)}`;
  $('sleep-switch').hidden = !early;
  $('sleep-switch').textContent = wokeEarly ? `Back to ${D.formatDay(today())}` : 'Already up for the day? Log it here';
}

/** Zyn and alcohol work the same way, except that only Zyn has a strength. */
function renderTaps(type, live) {
  const s = C.daySummary(data.entries, type, day());
  const some = type === 'zyn' ? `${s.count} · ${round(s.mg)} mg` : `${s.count} ${s.count === 1 ? 'drink' : 'drinks'}`;
  total($(`${type}-total`), !s.logged ? null : s.count ? some : '0');

  const last = live ? C.lastTap(data.entries, type, Date.now()) : null;
  $(`${type}-since`).textContent = last ? `Last one: ${since(Date.now() - last.at)}` : '';

  $(`${type}-none`).textContent = live ? 'None today' : 'None this day';
  $(`${type}-none`).setAttribute('aria-pressed', String(s.none));
  $(`${type}-none`).disabled = s.count > 0;

  setHtml($(`${type}-list`), s.taps.map((t) => `<li><button data-id="${t.id}">
    <span>${D.formatClock(t.clock)}${D.isAfterMidnight(t.clock) ? ' <small>after midnight</small>' : ''}</span>
    <small>${t.mg ? `${t.mg} mg · ` : ''}Edit</small></button></li>`).join(''));
}

function renderStrengths() {
  const mg = zynMg();
  const strengths = [...new Set([...STRENGTHS, mg])].sort((a, b) => a - b);
  setHtml($('zyn-strengths'), strengths.map((v) => `<button data-mg="${v}" aria-pressed="${v === mg}">${v} mg</button>`).join('')
    + '<button data-mg="other">Other</button>');
}

/** A card of Yes and No questions: Prayer or Supplements. */
function renderChecks(type, live) {
  const saved = data.entries.get(C.checkId(type, day()));
  const names = C.CHECKS[type], keys = Object.keys(names);
  const list = type === 'supplements' ? data.meta.get('supplementList') : null;
  total($(`${type}-total`), saved ? `${keys.filter((k) => saved[k]).length} of ${keys.length}` : null);
  setHtml($(`${type}-list`), keys.map((k) => `<div class="ask" role="group" aria-label="${names[k]}"><span>${names[k]}${list?.[k] ? `<small>${esc(list[k])}</small>` : ''}</span><span class="yes-no">
    <button data-key="${k}" data-answer="yes" aria-pressed="${saved?.[k] === true}">Yes</button>
    <button data-key="${k}" data-answer="no" aria-pressed="${saved?.[k] === false}">No</button></span></div>`).join(''));
  $(`${type}-none`).textContent = live ? 'None today' : 'None this day';
  $(`${type}-none`).hidden = Boolean(saved);
  if (type === 'supplements') $('supplements-edit').textContent = list ? 'Edit what I take' : 'List what I take';
}

const round = (n) => Math.round(n * 10) / 10;
const since = (ms) => { const text = D.formatSince(ms); return text === 'just now' ? text : `${text} ago`; };

// ---------- sleep ----------

function commitSleep() {
  const d = $('sleep-bed').dataset.day;
  if (!d) return;
  const wake = $('sleep-wake').value, bed = $('sleep-bed').value;
  change(() => C.setSleep(data.entries, d, { wake }));
  change(() => C.setSleep(data.entries, D.addDays(d, 1), { bed }, d));
}
for (const id of ['sleep-bed', 'sleep-wake']) {
  // The phone's time wheel reports every movement, so hours update live and the entry saves once, on leaving the box.
  $(id).addEventListener('input', () => renderSleep(day() === today()));
  $(id).addEventListener('blur', commitSleep);
}
$('sleep-last').addEventListener('click', () => openDialog({ kind: 'bed', day: $('sleep-bed').dataset.day }));
$('sleep-switch').addEventListener('click', () => { wokeEarly = !wokeEarly; render(); });

// ---------- Zyn and alcohol ----------

for (const type of ['zyn', 'alcohol']) {
  $(`${type}-add`).addEventListener('click', () => {
    if (viewed) openDialog({ kind: 'add', type, day: viewed });
    else { const now = new Date(); change(() => C.tapNow(data.entries, type, now, type === 'zyn' ? zynMg() : null)); }
  });
  $(`${type}-none`).addEventListener('click', () => {
    const d = day();
    change(() => C.setNone(data.entries, type, d, !data.entries.has(C.noneId(type, d))));
  });
  $(`${type}-list`).addEventListener('click', (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (id) openDialog({ kind: 'edit', id, type, day: data.entries.get(id).day });
  });
}
$('zyn-strengths').addEventListener('click', (e) => {
  const mg = e.target.closest('button')?.dataset.mg;
  if (mg === 'other') openDialog({ kind: 'strength' });
  else if (mg) saveSetting('zynStrength', Number(mg));
});

// ---------- prayer and supplements ----------

const TITLES = { prayer: 'Prayer', supplements: 'Supplements' };
for (const [type, names] of Object.entries(C.CHECKS)) {
  $(`${type}-list`).addEventListener('click', (e) => {
    const { key, answer } = e.target.closest('button')?.dataset ?? {};
    if (!key) return;
    const d = day(), yes = answer === 'yes';
    change(() => {
      const again = data.entries.get(C.checkId(type, d))?.[key] === yes; // tapping the same answer clears it
      const name = type === 'prayer' ? names[key] : `${names[key]} supplements`;
      return C.setChecks(data.entries, type, d, { [key]: again ? null : yes }, `${name}: ${again ? 'cleared' : answer}`);
    });
  });
  $(`${type}-none`).addEventListener('click', () => {
    const d = day();
    change(() => C.setChecks(data.entries, type, d, Object.fromEntries(Object.keys(names).map((k) => [k, false])), `${TITLES[type]}: none`));
  });
}

// ---------- entry form ----------

const usesMg = ({ kind, type }) => kind === 'strength' || type === 'zyn';

function openDialog(target) {
  dialogTarget = target;
  const tap = target.kind === 'edit' ? data.entries.get(target.id)
    : target.kind === 'bed' ? { clock: night(target.day)?.bed } : null;
  const noun = target.type === 'alcohol' ? 'drink' : 'Zyn';
  $('tap-title').textContent = { add: `Add a ${noun}`, edit: `Edit this ${noun}`, strength: 'Zyn strength', bed: 'Bedtime the night before' }[target.kind];
  $('tap-time-row').hidden = target.kind === 'strength';
  $('tap-mg-row').hidden = !usesMg(target);
  $('tap-time').value = tap?.clock ?? '';
  $('tap-mg').value = tap?.mg ?? (target.kind === 'strength' ? '' : zynMg());
  $('tap-note').textContent = target.kind === 'strength' ? 'This becomes the strength for each +1.'
    : target.kind === 'bed' ? `The night before you woke up on ${D.formatDay(target.day)}.`
    : `Counts toward ${D.formatDay(target.day)}. Times before 4 a.m. mean late that night.`;
  $('tap-error').textContent = '';
  $('tap-remove').hidden = !tap?.clock;
  $('tap-dialog').showModal();
}

$('tap-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const { kind, id, type, day: d } = dialogTarget;
  const mg = usesMg(dialogTarget) ? Number($('tap-mg').value.trim().replace(',', '.')) : null;
  const clock = $('tap-time').value;
  const error =
    kind !== 'strength' && !clock ? 'Choose a time.'
    : kind !== 'strength' && (kind === 'bed' ? D.bedMoment(d, clock) : D.trackerMoment(d, clock)) > new Date() ? 'That time has not happened yet.'
    : mg !== null && !(mg > 0 && mg <= 100) ? 'Enter a strength between 0 and 100 mg, such as 6.'
    : '';
  $('tap-error').textContent = error;
  if (error) return;
  $('tap-dialog').close();
  if (kind === 'bed') change(() => C.setSleep(data.entries, d, { bed: clock }));
  else if (kind === 'strength') saveSetting('zynStrength', mg);
  else change(() => (kind === 'add' ? C.tapAt(data.entries, type, d, clock, mg) : C.editTap(data.entries, id, clock, mg)));
});
$('tap-cancel').addEventListener('click', () => $('tap-dialog').close());
$('tap-remove').addEventListener('click', () => {
  const { kind, id, day: d } = dialogTarget;
  $('tap-dialog').close();
  change(() => (kind === 'bed' ? C.setSleep(data.entries, d, { bed: '' }) : C.removeTap(data.entries, id)));
});

// ---------- moving around ----------

function goTo(next) {
  viewed = next >= today() ? null : next;
  wokeEarly = false;
  render();
}
$('day-back').addEventListener('click', () => goTo(D.addDays(day(), -1)));
$('day-next').addEventListener('click', () => goTo(D.addDays(day(), 1)));
$('day-today').addEventListener('click', () => goTo(today()));
$('undo').addEventListener('click', undo);

document.querySelector('nav').addEventListener('click', (e) => {
  const tab = e.target.closest('button')?.dataset.tab;
  if (!tab) return;
  $('back-to-goals').hidden = true;
  if (tab === 'weight') weightView.open(null);
  if (tab === 'today') goTo(today()); // the tab always means today, so nothing lands on an old day by mistake
  showTab(tab);
});
$('back-to-goals').addEventListener('click', () => { $('back-to-goals').hidden = true; showTab('goals'); });

function showTab(tab) {
  for (const b of document.querySelectorAll('nav button')) {
    if (b.dataset.tab === tab) b.setAttribute('aria-current', 'page');
    else b.removeAttribute('aria-current');
    $(`tab-${b.dataset.tab}`).hidden = b.dataset.tab !== tab;
  }
  scrollTo(0, 0);
  render();
}

/** From the Goals tab: open one day's entries, with a way back. */
function openDay(d, card) {
  $('back-to-goals').hidden = false;
  if (card === 'weight') { weightView.open(d); showTab('weight'); return; }
  goTo(d);
  showTab('today');
  $(`card-${card}`).scrollIntoView({ block: 'center' });
}

const logView = createLogView({ getData: () => data, day, today, change, total, setHtml });
const weightView = createWeightView({ getData: () => data, change });
const zynView = createZynView({ getData: () => data, today, setHtml });
const goalsView = createGoalsView({ getData: () => data, today, change, openDay });

/** Saves anything still being typed, and waits for every save to finish. */
function settle() {
  commitSleep();
  logView.commit();
  return queue;
}
async function replace(build) {
  await change(build);
  goTo(today());
  showSavedSleep();
  weightView.refill();
  render();
}
createBackupView({ getData: () => data, settle, saveSetting, replace });

document.addEventListener('visibilitychange', () => {
  if (!data) return;
  if (document.hidden) { commitSleep(); logView.commit(); }
  else queue = queue.then(async () => { data = await store.load(); }).catch(saveFailed).finally(() => { if (!typingSleep()) showSavedSleep(); render(); });
});
setInterval(() => { if (data && !document.hidden) render(); }, 20000);

// ---------- start ----------

startUpdates({ settle });

try {
  store = await openStore();
  data = await store.load();
  render();
  navigator.storage?.persist?.().catch(() => {}); // ask the browser not to clear this data
} catch (error) {
  console.error(error);
  problem('This browser is not letting the app save anything. Private browsing can cause this, so try a normal Safari tab.');
}
