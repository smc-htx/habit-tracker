// The Weight tab: one weigh-in per calendar date, weekly averages, and past entries.
import * as D from './dates.js';
import { setWeight, weightId } from './changes.js';

const $ = (id) => document.getElementById(id);
const pounds = (n) => `${n.toFixed(1)} lb`;

/** Average of the weigh-ins in a Monday-to-Sunday week, to one decimal, or null. */
export function weekAverage(entries, monday) {
  const found = [0, 1, 2, 3, 4, 5, 6].map((i) => entries.get(weightId(D.addDays(monday, i)))?.pounds).filter((p) => p !== undefined);
  return { count: found.length, value: found.length ? Math.round((found.reduce((a, b) => a + b, 0) / found.length) * 10) / 10 : null };
}

export function createWeightView({ getData, change }) {
  let picked = null; // the date in the form; null follows today
  let reach = 30;

  const today = () => D.calendarDay(new Date());
  const day = () => picked ?? today();
  const typing = () => $('weight-form').contains(document.activeElement);

  function refill() {
    $('weight-day').value = day();
    $('weight-day').max = today();
    $('weight-pounds').value = getData().entries.get(weightId(day()))?.pounds ?? '';
    $('weight-form').dataset.day = day();
    $('weight-error').textContent = '';
  }
  function open(d) {
    picked = d && d !== today() ? d : null;
    refill();
  }

  function render() {
    if (!typing() && $('weight-form').dataset.day !== day()) refill();
    const { entries } = getData();
    const saved = entries.get(weightId(day()));
    $('weight-form-title').textContent = day() === today() ? "Today's weigh-in" : D.formatDay(day(), { weekday: 'long', month: 'long', day: 'numeric' });
    $('weight-note').textContent = saved ? `Saved: ${pounds(saved.pounds)}. Saving again replaces it.` : '';
    $('weight-remove').hidden = !saved;
    $('weight-today').hidden = day() === today();

    const monday = D.weekStart(today());
    const now = weekAverage(entries, monday), before = weekAverage(entries, D.addDays(monday, -7));
    const block = (name, w) => `<div><span>${name}</span><b>${w.value === null ? '–' : pounds(w.value)}</b><small>${w.count === 0 ? 'Not logged' : `Average of ${w.count}`}</small></div>`;
    const gap = now.value !== null && before.value !== null ? Math.round((now.value - before.value) * 10) / 10 : null;
    $('weight-weeks').innerHTML = `${block('This week so far', now)}${block('Last week', before)}
      ${gap === null ? '' : `<p class="note">${gap === 0 ? 'The same as last week.' : `${pounds(Math.abs(gap))} ${gap < 0 ? 'lower' : 'higher'} than last week.`}</p>`}`;

    const all = [...entries.values()].filter((e) => e.type === 'weight').sort((a, b) => (a.day < b.day ? 1 : -1));
    const html = all.length ? all.slice(0, reach).map((e) => `<li><button data-day="${e.day}"><span>${D.formatDay(e.day, { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric' })}</span>
      <span>${pounds(e.pounds)} <small class="inline">· Edit</small></span></button></li>`).join('') : '<li><span class="blank">None yet.</span></li>';
    if ($('weight-list').dataset.html !== html) { $('weight-list').innerHTML = html; $('weight-list').dataset.html = html; }
    $('weight-more').hidden = all.length <= reach;
  }

  $('weight-day').addEventListener('change', () => {
    const d = $('weight-day').value;
    if (d && d <= today()) { open(d); render(); }
  });
  $('weight-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const d = $('weight-day').value;
    const value = Math.round(Number($('weight-pounds').value.trim().replace(',', '.')) * 10) / 10;
    const error = !d ? 'Choose a date.' : d > today() ? 'That date has not happened yet.'
      : !(value >= 50 && value <= 1000) ? 'Enter a weight between 50 and 1,000 pounds.' : '';
    $('weight-error').textContent = error;
    if (error) return;
    document.activeElement?.blur();
    change(() => setWeight(getData().entries, d, value)).then(refill);
  });
  $('weight-remove').addEventListener('click', () => {
    const d = day();
    change(() => setWeight(getData().entries, d, null)).then(refill);
  });
  $('weight-today').addEventListener('click', () => { open(null); render(); });
  $('weight-more').addEventListener('click', () => { reach += 30; render(); });
  $('weight-list').addEventListener('click', (e) => {
    const d = e.target.closest('button')?.dataset.day;
    if (d) { open(d); render(); scrollTo(0, 0); }
  });

  return { render, open, refill };
}
