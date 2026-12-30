// The Goals tab: summary (Day and Week views), a page per goal, and the forms that change goals.
import * as D from './dates.js';
import * as G from './goals.js';

const $ = (id) => document.getElementById(id);
const RATINGS = { great: ['★', 'Great'], good: ['✓', 'Good'], bad: ['▽', 'Bad'] };
const short = { month: 'short', day: 'numeric' };
const withWeekday = { weekday: 'short', month: 'short', day: 'numeric' };
const metricOf = (goal) => G.METRICS[goal.metric];

export function createGoalsView({ getData, today, change, openDay }) {
  let mode = 'day';      // 'day' | 'week'
  let shown = null;      // the day being viewed; null follows today
  let openGoal = null;   // a goal id while its page is open
  let list = 'days';     // on a goal page: 'days' | 'weeks'
  let reach = 14;        // how many days or weeks a goal page lists
  let submit = null;     // what the open form does

  const day = () => shown ?? today();
  const goalName = (goal) => `${metricOf(goal).name}${goal.period === 'weekly' && !metricOf(goal).weeklyOnly ? ', weekly' : ''}`;

  // ---------- pieces ----------

  const badge = (rating, soFar) => {
    const [symbol, word] = RATINGS[rating];
    return `<span class="badge ${rating}"><span aria-hidden="true">${symbol}</span> ${word}${soFar ? ' so far' : ''}</span>`;
  };
  function cutoffText(goal, c) {
    const m = { ...metricOf(goal), format: (v) => metricOf(goal).format(v).replaceAll(' ', '\u00a0') };
    const better = G.betterOf(m, c);
    if (better === 'range') {
      const span = ([low, high]) => `${m.format(low).replace(/\slb$/, '')} to ${m.format(high)}`.replaceAll(' ', '\u00a0');
      return `Great ${span(c.great)} · Good ${span(c.good)}`;
    }
    const tail = { earlier: 'or earlier', higher: 'or more', lower: 'or less' }[better];
    return `Great ${m.format(c.great)} · Good ${m.format(c.good)} (${tail})`;
  }
  const result = (r, soFar, blank) => (r.rating ? badge(r.rating, soFar) : `<span class="blank">${blank}</span>`);
  const weekRange = (monday) => `${D.formatDay(monday, short)} – ${D.formatDay(D.addDays(monday, 6), short)}`;
  const targetText = (w) => (w.logged ? `${w.onTarget} of ${w.logged} on target${w.soFar ? ' so far' : ''}` : w.soFar ? 'Nothing logged yet' : 'Nothing logged');
  const loggedText = (w) => `${w.logged} of 7 days logged`;
  const blankDay = (r) => (r.other ? `${r.other}, no rating` : r.value !== null ? 'No rating' : r.soFar ? 'Not logged yet' : 'Not logged');

  // ---------- summary ----------

  function summary() {
    const data = getData();
    const all = G.sortedGoals(data);
    const monday = D.weekStart(day());
    const thisWeek = D.weekStart(today());
    const isNow = mode === 'day' ? day() === today() : monday === thisWeek;
    const title = mode === 'day'
      ? (day() === today() ? 'Today' : day() === D.addDays(today(), -1) ? 'Yesterday' : D.formatDay(day(), { weekday: 'long' }))
      : monday === thisWeek ? 'This week' : monday === D.addDays(thisWeek, -7) ? 'Last week' : 'Week';
    const under = mode === 'day' ? D.formatDay(day(), { month: 'long', day: 'numeric', year: 'numeric' }) : weekRange(monday);
    const goals = all.filter((g) => (mode === 'day'
      ? G.activeOn(data, g, day())
      : [0, 1, 2, 3, 4, 5, 6].some((i) => G.activeOn(data, g, D.addDays(monday, i)))));
    const others = all.filter((g) => !goals.includes(g));

    const body = goals.length
      ? (mode === 'day' ? `<div class="card rows">${goals.map((g) => dayRow(data, g)).join('')}</div>` : weekGrid(data, goals, monday))
      : `<div class="card"><p>${all.length ? 'No goals were in effect then.' : 'No goals yet. Add one to see each day rated against cutoffs you choose.'}</p></div>`;

    return `
      <div class="switch" role="group" aria-label="View">
        <button data-do="mode" data-mode="day" aria-pressed="${mode === 'day'}">Day</button>
        <button data-do="mode" data-mode="week" aria-pressed="${mode === 'week'}">Week</button>
      </div>
      <header class="day">
        <button class="arrow" data-do="step" data-by="-1" aria-label="Previous ${mode}">‹</button>
        <div class="day-name"><h1>${title}</h1><p>${under}</p></div>
        <button class="arrow" data-do="step" data-by="1" aria-label="Next ${mode}" ${isNow ? 'disabled' : ''}>›</button>
      </header>
      ${isNow ? '' : `<button class="link center" data-do="now">Back to ${mode === 'day' ? 'today' : 'this week'}</button>`}
      ${body}
      ${others.length ? `<div class="card"><h2>Not in effect ${mode === 'day' ? 'this day' : 'this week'}</h2><ul class="lines">${others.map((g) =>
        `<li><button data-do="open" data-goal="${g.id}"><span>${goalName(g)}</span><small>${otherNote(data, g)}</small></button></li>`).join('')}</ul></div>` : ''}
      <button class="wide" data-do="add">Add a goal</button>`;
  }

  function otherNote(data, goal) {
    const first = G.effectiveStart(goal, G.versions(data.cutoffs, goal.id)[0].start);
    if (first > day()) return `Starts ${D.formatDay(first, short)}`;
    return goal.end ? `Ended ${D.formatDay(goal.end, short)}` : '';
  }

  function dayRow(data, goal) {
    const m = metricOf(goal);
    let value, rating, extra = '';
    if (goal.period === 'daily') {
      const r = G.dayResult(data, goal, day(), today());
      value = r.value === null ? '' : m.format(r.value);
      rating = result(r, r.soFar, blankDay(r));
    } else {
      const w = G.weekResult(data, goal, D.weekStart(day()), today(), day());
      const single = G.dayResult(data, goal, day(), today()).value;
      value = w.value === null ? '' : m.format(w.value);
      rating = result(w, w.soFar, w.soFar ? 'Not logged yet' : 'Not logged');
      extra = `<small>${w.soFar ? `Week's ${m.week} through ${D.formatDay(day(), { weekday: 'long' })}` : `Week's ${m.week}`}, ${loggedText(w)}</small>${m.weeklyOnly ? `<small>This day: ${single === null ? 'not logged' : m.format(single)}</small>` : ''}`;
    }
    return `<button class="goal-row" data-do="open" data-goal="${goal.id}">
      <span class="goal-top"><strong>${goalName(goal)}</strong><b class="value">${value}</b></span>
      <span class="goal-top"><small>${cutoffText(goal, G.cutoffOn(data, goal, day()))}</small>${rating}</span>${extra}</button>`;
  }

  function weekGrid(data, goals, monday) {
    const days = [0, 1, 2, 3, 4, 5, 6].map((i) => D.addDays(monday, i));
    const head = days.map((d) => `<th scope="col" ${d === today() ? 'class="now"' : ''}><abbr title="${D.formatDay(d)}">${D.formatDay(d, { weekday: 'narrow' })}<br>${Number(d.slice(8))}</abbr></th>`).join('');
    const rows = goals.map((g) => {
      const w = G.weekResult(data, g, monday, today());
      const end = g.period === 'daily' ? `<small>${targetText(w)}</small>`
        : `${result(w, w.soFar, w.soFar ? 'Not logged yet' : 'Not logged')}<small>${w.value === null ? '' : `${metricOf(g).format(w.value)}, `}${loggedText(w)}</small>`;
      return `<tr><th scope="row"><button data-do="open" data-goal="${g.id}">${goalName(g)}</button></th>
        ${w.days.map((r) => cell(g, r)).join('')}<td class="end">${end}</td></tr>`;
    }).join('');
    return `<table class="grid"><thead><tr><th><span class="hide">Goal</span></th>${head}<th>Week</th></tr></thead><tbody>${rows}</tbody></table>
      <p class="note legend"><span>★ Great</span><span>✓ Good</span><span>▽ Bad</span><span>• Logged, no rating</span><span>– Not logged</span></p>
      <p class="note">Tap a day to see or fix what you logged. Tap a goal's name to open it.</p>`;
  }

  function cell(goal, r) {
    if (r.future) return '<td></td>';
    const [symbol, word] = r.rating ? RATINGS[r.rating] : r.value !== null || r.other ? ['•', 'Logged, no rating'] : ['–', 'Not logged'];
    const said = `${D.formatDay(r.day)}: ${r.value === null ? (r.other ? `${r.other}, ` : '') : `${metricOf(goal).format(r.value)}, `}${word}${r.soFar ? ' so far' : ''}`;
    return `<td><button class="cell ${r.rating ?? ''}" data-do="fix" data-day="${r.day}" data-goal="${goal.id}" aria-label="${said}">${symbol}</button></td>`;
  }

  // ---------- one goal ----------

  function goalPage(goal) {
    const data = getData();
    const all = G.versions(data.cutoffs, goal.id);
    const now = G.cutoffOn(data, goal, today());
    const steps = all.filter((c) => c.start > today());
    const past = all.filter((c) => c !== now && c.start <= today() && G.effectiveStart(goal, c.start) <= today()).reverse();
    const waiting = all.filter((c) => c.start <= today() && G.effectiveStart(goal, c.start) > today());
    const over = goal.end && goal.end < today();
    const starts = (c) => {
      const real = G.effectiveStart(goal, c.start);
      return `${D.formatDay(c.start, withWeekday)}${real === c.start ? '' : `<small>Takes effect ${D.formatDay(real, withWeekday)}</small>`}`;
    };

    return `
      <button class="link" data-do="close">‹ All goals</button>
      <h1>${goalName(goal)}</h1>
      ${goal.end ? `<p class="note">${over ? 'Ended' : 'Last day'} ${D.formatDay(goal.end, withWeekday)}</p>` : ''}

      <div class="card"><h2>Current cutoffs</h2>
        ${now ? `<p>${cutoffText(goal, now)}</p><p class="note">Since ${D.formatDay(G.effectiveStart(goal, now.start), withWeekday)}</p>`
          : `<p class="note">${over ? 'This goal has ended.' : 'None in effect yet.'}</p>`}
        ${waiting.map((c) => `<p class="note">From ${D.formatDay(G.effectiveStart(goal, c.start), withWeekday)}: ${cutoffText(goal, c)}</p>`).join('')}
        ${over ? '' : '<button class="wide" data-do="change">Change cutoffs</button>'}</div>

      ${over ? '' : `<div class="card"><h2>Scheduled steps</h2>
        ${steps.length ? `<ul class="lines">${steps.map((c) => `<li><span><b>${starts(c)}</b><small>${cutoffText(goal, c)}</small></span>
          <button class="link" data-do="remove-step" data-id="${c.id}" aria-label="Remove the ${D.formatDay(c.start, short)} step">Remove</button></li>`).join('')}</ul>`
          : '<p class="note">None. Add steps to change the cutoffs on later dates.</p>'}
        <div class="actions"><button data-do="add-steps">Add steps</button><button data-do="push" ${steps.length ? '' : 'disabled'}>Push back</button></div></div>`}

      <div class="card"><div class="switch" role="group" aria-label="History">
          <button data-do="list" data-list="days" aria-pressed="${list === 'days'}">Days</button>
          <button data-do="list" data-list="weeks" aria-pressed="${list === 'weeks'}">Weeks</button></div>
        <ul class="lines">${list === 'days' ? dayLines(data, goal) : weekLines(data, goal)}</ul>
        <button class="link" data-do="more">Show more</button></div>

      ${past.length ? `<div class="card"><h2>Earlier cutoffs</h2><ul class="lines">${past.map((c) => `<li><span><b>From ${D.formatDay(c.start, { ...withWeekday, year: 'numeric' })}</b><small>${cutoffText(goal, c)}</small></span></li>`).join('')}</ul></div>` : ''}
      ${goal.end ? (over ? '' : '<button class="link" data-do="keep">Keep this goal going</button>') : '<button class="link" data-do="end">End this goal</button>'}`;
  }

  function dayLines(data, goal) {
    return Array.from({ length: reach }, (_, i) => {
      const r = G.dayResult(data, goal, D.addDays(today(), -i), today());
      const right = goal.period === 'weekly' && r.value !== null ? '' : result(r, r.soFar, blankDay(r));
      return `<li><button data-do="fix" data-day="${r.day}" data-goal="${goal.id}"><span>${D.formatDay(r.day, withWeekday)}${r.value === null ? '' : `<small>${metricOf(goal).format(r.value)}</small>`}</span>${right}</button></li>`;
    }).join('');
  }
  function weekLines(data, goal) {
    return Array.from({ length: reach }, (_, i) => {
      const monday = D.addDays(D.weekStart(today()), -7 * i);
      const w = G.weekResult(data, goal, monday, today());
      const left = goal.period === 'weekly' ? `<small>${w.value === null ? '' : `${metricOf(goal).format(w.value)}, `}${loggedText(w)}</small>` : '';
      const right = goal.period === 'daily' ? `<span>${targetText(w)}</span>`
        : result(w, w.soFar, w.value !== null ? 'No rating' : w.soFar ? 'Not logged yet' : 'Not logged');
      return `<li><button data-do="week" data-day="${monday}"><span>${weekRange(monday)}${left}</span>${right}</button></li>`;
    }).join('');
  }

  // ---------- forms ----------

  const field = (label, id, attrs) => `<label>${label} <input id="${id}" autocomplete="off" ${attrs}></label>`;
  function valueField(metric, label, id, value) {
    const unit = { minutes: ', in minutes', hours: ', in hours (7.5 is 7 h 30 min)', number: { 'Zyn mg': ', in mg', Prayers: ', prayers done', Weight: ', in lb' }[metric.name] ?? '', time: '', plain: '' }[metric.input];
    const v = value === undefined ? '' : `value="${metric.toInput(value)}"`;
    return field(`${label}${unit}`, id, metric.input === 'time' ? `type="time" ${v}` : `type="text" inputmode="decimal" ${v}`);
  }
  const readValue = (metric, id) => { const t = $(id).value.trim().replace(/,(?=\d{3}(\D|$))/g, '').replace(',', '.'); return t ? metric.parse(t) : NaN; };
  const direction = (better) => ({ earlier: 'Earlier is better.', higher: 'Higher is better.', lower: 'Lower is better.', range: 'Staying within the range is better.' }[better]);

  /** The Great and Good boxes. A range has a low and a high for each. `id` turns "great" into an element id. */
  function cutoffFields(m, better, id, c = {}, compact = false) {
    const plain = { ...m, input: m.input === 'time' ? 'time' : 'plain' };
    if (better === 'range') {
      return ['great', 'good'].map((key) => `<div class="pair">${['low', 'high'].map((end, i) =>
        valueField(plain, `${key === 'great' ? 'Great' : 'Good'}, ${end}`, `${id(key)}-${end}`, c[key]?.[i])).join('')}</div>`).join('');
    }
    if (compact) {
      const unit = { hours: ', hours', minutes: ', minutes' }[m.input] ?? '';
      return `<div class="pair">${valueField(plain, `Great${unit}`, id('great'), c.great)}${valueField(plain, `Good${unit}`, id('good'), c.good)}</div>`;
    }
    return valueField(m, 'Great', id('great'), c.great) + valueField(m, 'Good', id('good'), c.good);
  }
  function readCutoffs(m, better, id) {
    const one = (key) => (better === 'range' ? ['low', 'high'].map((end) => readValue(m, `${id(key)}-${end}`)) : readValue(m, id(key)));
    return { great: one('great'), good: one('good'), ...(m.better === null && { better }) };
  }
  const goalId = (key) => `goal-${key}`;
  const betterField = (value) => `<label>What is better <select id="goal-better">${[['lower', 'Lower'], ['higher', 'Higher'], ['range', 'Staying within a range']]
    .map(([v, name]) => `<option value="${v}" ${v === value ? 'selected' : ''}>${name}</option>`).join('')}</select></label>`;

  /** `onSave` returns a message to show, or '' once it has saved. */
  function openForm(title, body, save, onSave, after) {
    $('goal-form').innerHTML = `<h2 id="goal-form-title">${title}</h2>${body}
      <p id="goal-error" class="error" role="alert"></p>
      <div class="actions"><button type="submit" class="primary">${save}</button><button type="button" data-do="cancel">Cancel</button></div>`;
    submit = onSave;
    after?.();
    $('goal-dialog').showModal();
  }

  function addForm() {
    const data = getData();
    const taken = new Set([...data.goals.values()].filter((g) => !g.end || g.end >= today()).map((g) => `${g.metric}:${g.period}`));
    const periods = (k) => (G.METRICS[k].weeklyOnly ? ['weekly'] : ['daily', 'weekly']);
    const free = G.METRIC_ORDER.filter((k) => periods(k).some((p) => !taken.has(`${k}:${p}`)));
    if (!free.length) return openForm('Add a goal', '<p>You already have every goal there is here. Open one to change it.</p>', 'OK', () => '');
    const chosen = () => {
      const metric = $('goal-metric').value, m = G.METRICS[metric];
      return { metric, m, period: m.weeklyOnly ? 'weekly' : $('goal-period').value, better: m.better ?? $('goal-better').value };
    };
    const fill = () => {
      const { m, period, better } = chosen();
      const weekly = period === 'weekly';
      $('goal-period-row').hidden = Boolean(m.weeklyOnly);
      $('goal-better-row').hidden = m.better !== null;
      $('goal-values').innerHTML = `<p class="note">${direction(better)}${weekly ? ` Rated on the week's ${m.week}.` : ''} Anything ${better === 'range' ? 'outside' : 'past'} Good is Bad.</p>
        ${cutoffFields(m, better, goalId)}`;
      $('goal-start-note').textContent = weekly ? 'Weekly goals begin on a Monday. Any other date waits for the next one.' : 'Pick an earlier date to rate days you already logged.';
    };
    const defaultStart = () => { $('goal-start').value = chosen().period === 'weekly' ? D.weekStart(today()) : today(); };
    openForm('Add a goal', `
      <label>What to measure <select id="goal-metric">${free.map((k) => `<option value="${k}">${G.METRICS[k].name}</option>`).join('')}</select></label>
      <div id="goal-period-row"><label>How often <select id="goal-period"><option value="daily">Daily</option><option value="weekly">Weekly</option></select></label></div>
      <div id="goal-better-row">${betterField('lower')}</div>
      <div id="goal-values" class="stack"></div>
      ${field('Starts', 'goal-start', 'type="date"')}<p id="goal-start-note" class="note"></p>`, 'Add goal', () => {
      const { metric, m, period, better } = chosen(), start = $('goal-start').value;
      if (taken.has(`${metric}:${period}`)) return `You already have a ${period} goal for this. Open it to change it.`;
      const c = readCutoffs(m, better, goalId);
      const wrong = G.cutoffProblem(metric, c.great, c.good, period, better) || (start ? '' : 'Choose a start date.');
      if (!wrong) change(() => G.addGoal(getData(), { metric, period, start, ...c }));
      return wrong;
    }, () => {
      fill();
      defaultStart();
      $('goal-metric').addEventListener('change', () => { fill(); defaultStart(); });
      $('goal-better').addEventListener('change', fill);
      $('goal-period').addEventListener('change', () => {
        const kept = [...$('goal-values').querySelectorAll('input')].map((i) => [i.id, i.value]);
        fill();
        defaultStart();
        for (const [id, value] of kept) $(id).value = value;
      });
    });
  }

  function changeForm(goal) {
    const data = getData(), m = metricOf(goal);
    const from = G.cutoffOn(data, goal, today()) ?? G.versions(data.cutoffs, goal.id)[0];
    const steps = G.upcoming(data, goal, today()).length;
    const start = G.betterOf(m, from);
    const better = () => (m.better === null ? $('goal-better').value : start);
    openForm('Change cutoffs', `
      ${m.better === null ? betterField(start) : ''}
      <p class="note">${m.better === null ? '' : `${direction(start)} `}${goal.period === 'weekly' ? 'Weeks' : 'Days'} before the change keep their old ratings.</p>
      <div id="goal-values" class="stack">${cutoffFields(m, start, goalId, from)}</div>
      ${field('Starts', 'goal-start', `type="date" min="${today()}" value="${today()}"`)}
      ${goal.period === 'weekly' ? '<p class="note">Weekly goals change on a Monday. Any other date waits for the next one.</p>' : ''}
      ${steps ? `<p class="note">Your ${steps === 1 ? 'scheduled step stays' : `${steps} scheduled steps stay`} as planned.</p>` : ''}`, 'Save', () => {
      const c = readCutoffs(m, better(), goalId), from = $('goal-start').value;
      const wrong = G.cutoffProblem(goal.metric, c.great, c.good, goal.period, better()) || (!from ? 'Choose a start date.' : from < today() ? 'Changes start today or later, so past ratings stay as they were.' : '');
      if (!wrong) change(() => G.addVersions(getData(), goal.id, [{ start: from, ...c }], 'Cutoffs changed'));
      return wrong;
    }, () => {
      $('goal-better')?.addEventListener('change', () => {
        $('goal-values').innerHTML = cutoffFields(m, better(), goalId, better() === start ? from : {});
      });
    });
  }

  function stepsForm(goal) {
    const data = getData(), m = metricOf(goal);
    const existing = G.versions(data.cutoffs, goal.id);
    const better = G.betterOf(m, existing.at(-1));
    let rows = 0;
    const read = (i) => ({ start: $(`step-date-${i}`).value, ...readCutoffs(m, better, (key) => `step-${key}-${i}`) });
    /** Continue the pattern: same gap in days, same change in cutoffs. */
    const next = () => {
      const before = rows > 1 ? read(rows - 2) : existing.at(-1);
      const last = rows ? read(rows - 1) : existing.at(-1);
      const gap = rows > 1 && before.start && last.start ? Math.round((D.moment(last.start, '12:00') - D.moment(before.start, '12:00')) / 86400000) : 14;
      const start = D.addDays(rows && last.start ? last.start : last.start > today() ? last.start : today(), gap > 0 ? gap : 14);
      const on = (a, b) => (Number.isFinite(a) ? Math.max(0, Math.round((a + (rows && Number.isFinite(b) ? a - b : 0)) * 100) / 100) : undefined);
      const go = (key) => (better === 'range' ? [0, 1].map((i) => on(last[key][i], before[key][i])) : on(last[key], before[key]));
      return { start, great: go('great'), good: go('good') };
    };
    const addRow = () => {
      const s = next(), i = rows;
      const box = document.createElement('fieldset');
      box.innerHTML = `<legend>Step ${i + 1}</legend>${field('Starts', `step-date-${i}`, `type="date" min="${D.addDays(today(), 1)}" value="${s.start}"`)}
        ${cutoffFields(m, better, (key) => `step-${key}-${i}`, s, true)}`;
      $('step-rows').append(box);
      rows += 1;
    };
    openForm('Add steps', `<p class="note">${direction(better)} Each step replaces the cutoffs from its date on.${goal.period === 'weekly' ? ' Weekly goals change on a Monday.' : ''}</p>
      <div id="step-rows" class="stack"></div><button type="button" class="link" data-do="step-row">Add another step</button>`, 'Save steps', () => {
      const steps = Array.from({ length: rows }, (_, i) => read(i));
      const seen = new Set(existing.filter((c) => c.start > today()).map((c) => c.start));
      for (const [i, s] of steps.entries()) {
        const wrong = !s.start ? 'Choose a date.' : s.start <= today() ? 'Choose a date after today.'
          : seen.has(s.start) ? 'There is already a step on that date.' : G.cutoffProblem(goal.metric, s.great, s.good, goal.period, better);
        if (wrong) return `Step ${i + 1}: ${wrong}`;
        seen.add(s.start);
      }
      change(() => G.addVersions(getData(), goal.id, steps, steps.length === 1 ? 'Step added' : `${steps.length} steps added`));
      return '';
    }, () => { addRow(); addStepRow = addRow; });
  }
  let addStepRow = () => {};

  function pushForm(goal) {
    const steps = G.upcoming(getData(), goal, today());
    const daysAsked = () => { const n = Number($('push-days').value); return Number.isInteger(n) && n > 0 && n <= 3650 ? n : null; };
    const preview = () => {
      const n = daysAsked();
      $('push-preview').innerHTML = n ? steps.map((c) => {
        const moved = D.addDays(c.start, n), real = G.effectiveStart(goal, moved);
        return `<li><span>${D.formatDay(c.start, short)} → <b>${D.formatDay(moved, withWeekday)}</b>${real === moved ? '' : `<small>Takes effect ${D.formatDay(real, withWeekday)}</small>`}</span></li>`;
      }).join('') : '';
    };
    openForm('Push steps back', `${field('Number of days', 'push-days', 'type="text" inputmode="numeric" value="7"')}
      <ul id="push-preview" class="lines"></ul>`, 'Push back', () => {
      const n = daysAsked();
      if (!n) return 'Enter a whole number of days, such as 7.';
      change(() => G.pushBack(getData(), getData().goals.get(goal.id), n, today()));
      return '';
    }, () => { preview(); $('push-days').addEventListener('input', preview); });
  }

  function endForm(goal) {
    openForm('End this goal', `<p class="note">Its past ratings stay. Scheduled steps after this date will not happen.</p>
      ${field('Last day', 'goal-end', `type="date" min="${today()}" value="${today()}"`)}`, 'End goal', () => {
      const end = $('goal-end').value;
      if (!end || end < today()) return 'Choose today or a later date.';
      change(() => G.setEnd(getData(), goal.id, end));
      return '';
    });
  }

  $('goal-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const message = submit();
    $('goal-error').textContent = message;
    if (message) $('goal-error').scrollIntoView({ block: 'nearest' });
    else $('goal-dialog').close();
  });
  $('goal-form').addEventListener('click', (e) => {
    const act = e.target.closest('[data-do]')?.dataset.do;
    if (act === 'cancel') $('goal-dialog').close();
    if (act === 'step-row') addStepRow();
  });

  // ---------- taps ----------

  const actions = {
    mode: ({ mode: m }) => { mode = m; },
    step: ({ by }) => {
      const to = D.addDays(day(), Number(by) * (mode === 'day' ? 1 : 7));
      shown = to >= today() ? null : to;
    },
    now: () => { shown = null; },
    open: ({ goal }) => { openGoal = goal; list = 'days'; reach = 14; scrollTo(0, 0); },
    close: () => { openGoal = null; scrollTo(0, 0); },
    list: ({ list: l }) => { list = l; reach = l === 'days' ? 14 : 8; },
    more: () => { reach += list === 'days' ? 14 : 8; },
    week: ({ day: d }) => { mode = 'week'; shown = d >= D.weekStart(today()) ? null : d; openGoal = null; scrollTo(0, 0); },
    fix: ({ day: d, goal }) => openDay(d, metricOf(getData().goals.get(goal)).card),
    add: () => addForm(),
    change: () => changeForm(getData().goals.get(openGoal)),
    'add-steps': () => stepsForm(getData().goals.get(openGoal)),
    push: () => pushForm(getData().goals.get(openGoal)),
    end: () => endForm(getData().goals.get(openGoal)),
    keep: () => { const id = openGoal; change(() => G.setEnd(getData(), id, null)); },
    'remove-step': ({ id }) => change(() => G.removeStep(getData(), id, today())),
  };
  $('tab-goals').addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (!button) return;
    actions[button.dataset.do](button.dataset);
    render();
  });

  function render() {
    const node = $('tab-goals');
    const goal = openGoal && getData().goals.get(openGoal);
    if (!goal) openGoal = null; // for example, after undoing a new goal
    const html = goal ? goalPage(goal) : summary();
    if (node.dataset.html !== html) { node.innerHTML = html; node.dataset.html = html; }
  }
  return { render };
}
