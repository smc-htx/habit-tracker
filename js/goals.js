// Goals, cutoffs and ratings. Ratings are always worked out here and never saved.
//
//   goal    { id, metric, period: 'daily' | 'weekly', end: last day or null }
//   cutoff  { id, goal, start, great, good, seq }   one per version; a change adds a new one
//           Weight versions also hold `better`. For a range, great and good are each [low, high].

import * as D from './dates.js';
import { sleepId, daySummary, weightId, checkId, stepsId, readingOn, workoutSplit, CHECKS } from './changes.js';

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

const clockMinutes = (clock) => { const [h, m] = clock.split(':').map(Number); return h * 60 + m; };
const toClock = (minutes) => {
  const m = ((minutes % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** Nights run noon to noon, so 12:45 a.m. (1485) comes after 11:15 p.m. (1395). */
export const bedMinutes = (clock) => { const m = clockMinutes(clock); return m < 720 ? m + 1440 : m; };

const round1 = (n) => Math.round(n * 10) / 10;
const plural = (n, one, many) => `${round1(n)} ${n === 1 ? one : many}`;
const night = (entries, wakeDay) => entries.get(sleepId(wakeDay));

const time = {
  input: 'time', better: 'earlier', week: 'average',
  format: (v) => D.formatClock(toClock(v)), toInput: (v) => toClock(v),
};
const zyn = (key) => (entries, day) => { const s = daySummary(entries, 'zyn', day); return s.logged ? round1(s[key]) : null; };

/** Once one of a day's questions is answered, any left unanswered count as not done. */
const answeredYes = (type) => (entries, day) => { const r = entries.get(checkId(type, day)); return r ? Object.keys(CHECKS[type]).filter((k) => r[k]).length : null; };

/** What can be measured. `value` gives one day's number, or null when it is not logged. */
export const METRICS = {
  wake: { ...time, name: 'Wake time', card: 'sleep', parse: clockMinutes,
    value: (e, day) => { const w = night(e, day)?.wake; return w ? clockMinutes(w) : null; } },
  bed: { ...time, name: 'Bedtime', card: 'sleep', parse: bedMinutes,
    // A bedtime is shown on the evening's page and saved with the next morning.
    value: (e, day) => { const b = night(e, D.addDays(day, 1))?.bed; return b ? bedMinutes(b) : null; } },
  hours: { name: 'Hours slept', card: 'sleep', input: 'hours', better: 'higher', week: 'average',
    format: D.formatDuration, toInput: (v) => String(Math.round((v / 60) * 100) / 100), parse: (t) => Math.round(Number(t) * 60),
    value: (e, day) => { const n = night(e, day); return n ? D.sleepMinutes(day, n.bed, n.wake) : null; } },
  zynMg: { name: 'Zyn mg', card: 'zyn', input: 'number', better: 'lower', week: 'total',
    format: (v) => `${round1(v)} mg`, toInput: String, parse: Number, value: zyn('mg') },
  drinks: { name: 'Drinks', card: 'alcohol', input: 'number', better: 'lower', week: 'total',
    format: (v) => String(round1(v)), toInput: String, parse: Number,
    value: (e, day) => { const s = daySummary(e, 'alcohol', day); return s.logged ? s.count : null; } },
  prayer: { name: 'Prayers', card: 'prayer', input: 'number', better: 'higher', week: 'total', most: 3,
    format: (v) => String(round1(v)), toInput: String, parse: Number,
    value: answeredYes('prayer') },
  supplements: { name: 'Supplements', card: 'supplements', input: 'number', better: 'higher', week: 'total', most: 2,
    format: (v) => String(round1(v)), toInput: String, parse: Number, value: answeredYes('supplements') },
  steps: { name: 'Steps', card: 'steps', input: 'number', better: 'higher', week: 'total',
    format: (v) => Math.round(v).toLocaleString('en-US'), toInput: String, parse: Number,
    value: (e, day) => e.get(stepsId(day))?.steps ?? null },
  exercise: { name: 'Workout time', card: 'exercise', input: 'minutes', better: 'higher', week: 'total',
    format: D.formatDuration, toInput: String, parse: Number,
    value: (e, day) => { const s = daySummary(e, 'exercise', day); return s.logged ? s.taps.reduce((n, t) => n + t.minutes, 0) : null; } },
  // Sessions are counted by the week, so a rest day is never rated.
  strength: { name: 'Strength sessions', card: 'exercise', input: 'number', better: 'higher', week: 'total', weeklyOnly: true,
    format: (v) => String(round1(v)), toInput: String, parse: Number,
    value: (e, day) => {
      const s = workoutSplit(e, [day]);
      if (s.strength) return s.strength.count;
      return s.unmarked || !daySummary(e, 'exercise', day).logged ? null : 0;
    },
    // A workout with no mark might have been strength, so it is pointed out instead of counted as zero.
    other: (e, day) => { const s = workoutSplit(e, [day]); return s.unmarked && !s.strength ? `${plural(s.unmarked.count, 'workout', 'workouts')} not marked` : null; } },
  reading: { name: 'Reading', card: 'reading', input: 'minutes', better: 'higher', week: 'total',
    format: D.formatDuration, toInput: String, parse: Number,
    value: (e, day) => readingOn(e, day).minutes,
    // Goals are in minutes, so a day with only pages is shown but not rated.
    other: (e, day) => { const r = readingOn(e, day); return r.minutes === null && r.pages ? `${r.pages} ${r.pages === 1 ? 'page' : 'pages'}` : null; } },
  // Only the weekly average is rated, and each version says which direction is better.
  weight: { name: 'Weight', card: 'weight', input: 'number', better: null, week: 'average', round: round1, weeklyOnly: true,
    format: (v) => `${v.toFixed(1)} lb`, toInput: String, parse: Number,
    value: (e, day) => e.get(weightId(day))?.pounds ?? null },
};
export const METRIC_ORDER = Object.keys(METRICS);

export const betterOf = (metric, cutoff) => cutoff?.better ?? metric.better;

export function rate(better, value, cutoff) {
  if (better === 'range') {
    const inside = ([low, high]) => value >= low && value <= high;
    return inside(cutoff.great) ? 'great' : inside(cutoff.good) ? 'good' : 'bad';
  }
  const reaches = better === 'higher' ? (limit) => value >= limit : (limit) => value <= limit;
  return reaches(cutoff.great) ? 'great' : reaches(cutoff.good) ? 'good' : 'bad';
}

// ---------- versions ----------

/** A goal's versions in date order. When two share a start date, only the newer one counts. */
export function versions(cutoffs, goalId) {
  const byStart = new Map();
  for (const c of cutoffs.values()) {
    if (c.goal === goalId && !(byStart.get(c.start)?.seq > c.seq)) byStart.set(c.start, c);
  }
  return [...byStart.values()].sort((a, b) => (a.start < b.start ? -1 : 1));
}

/** The cutoffs that applied on a day. Weekly goals use the ones in effect when the week began. */
export function cutoffOn(data, goal, day) {
  const from = goal.period === 'weekly' ? D.weekStart(day) : day;
  if (goal.end && from > goal.end) return null;
  return versions(data.cutoffs, goal.id).filter((c) => c.start <= from).at(-1) ?? null;
}

/** When a version really begins: weekly goals wait for the first Monday on or after its date. */
export function effectiveStart(goal, start) {
  if (goal.period === 'daily') return start;
  const monday = D.weekStart(start);
  return monday === start ? start : D.addDays(monday, 7);
}

export const upcoming = (data, goal, today) => versions(data.cutoffs, goal.id).filter((c) => c.start > today);

export function sortedGoals(data) {
  // Goals for something no longer offered stay saved but are not shown.
  return [...data.goals.values()].filter((g) => METRICS[g.metric]).sort((a, b) =>
    METRIC_ORDER.indexOf(a.metric) - METRIC_ORDER.indexOf(b.metric) || a.period.localeCompare(b.period) || (a.id < b.id ? -1 : 1));
}

// ---------- results ----------

/** One day of a goal. `rating` is null when nothing is logged, no cutoffs applied, or the goal is weekly. */
export function dayResult(data, goal, day, today) {
  const metric = METRICS[goal.metric];
  const value = day > today ? null : metric.value(data.entries, day);
  const cutoff = cutoffOn(data, goal, day);
  return {
    day, value, other: day > today ? null : metric.other?.(data.entries, day) ?? null, cutoff, future: day > today, soFar: day === today,
    rating: goal.period === 'daily' && value !== null && cutoff ? rate(betterOf(metric, cutoff), value, cutoff) : null,
  };
}

/** One week of a goal, Monday to Sunday, counting days up to `through`. */
export function weekResult(data, goal, monday, today, through = D.addDays(monday, 6)) {
  const metric = METRICS[goal.metric];
  const sunday = D.addDays(monday, 6);
  const days = Array.from({ length: 7 }, (_, i) => dayResult(data, goal, D.addDays(monday, i), today));
  const counted = days.filter((d) => d.day <= through && d.value !== null);
  const soFar = through < sunday || today <= sunday;
  if (goal.period === 'daily') {
    const rated = counted.filter((d) => d.rating);
    return { days, soFar, logged: rated.length, onTarget: rated.filter((d) => d.rating !== 'bad').length };
  }
  const sum = counted.reduce((s, d) => s + d.value, 0);
  const value = !counted.length ? null : metric.week === 'total' ? round1(sum) : (metric.round ?? Math.round)(sum / counted.length);
  const cutoff = cutoffOn(data, goal, monday);
  return { days, soFar, logged: counted.length, value, cutoff, rating: value !== null && cutoff ? rate(betterOf(metric, cutoff), value, cutoff) : null };
}

/** Whether a goal belongs on a day's or week's summary. */
export const activeOn = (data, goal, day) => cutoffOn(data, goal, day) !== null;

// ---------- day by day ----------

/**
 * One point per day, oldest first, ending today. A daily goal's value is that day's.
 * A weekly goal's value is its week's total or average up to that day, with the day's own amount in `raw` when averaging.
 */
export function trend(data, goal, count, today) {
  return Array.from({ length: count }, (_, i) => {
    const r = dayResult(data, goal, D.addDays(today, i + 1 - count), today);
    if (goal.period === 'daily' || r.value === null) return { ...r, raw: null };
    const w = weekResult(data, goal, D.weekStart(r.day), today, r.day);
    return { ...r, value: w.value, rating: w.rating, raw: METRICS[goal.metric].week === 'average' ? r.value : null };
  });
}

// ---------- dashboard ----------

const emptyTally = () => ({ great: 0, good: 0, bad: 0, unrated: 0, blank: 0 });
/** Good or better, out of everything rated. */
export const onTarget = (t) => ({ hit: t.great + t.good, of: t.great + t.good + t.bad });

/** How one day's daily goals went. `blank` is not logged; `unrated` is logged but cannot be rated, such as pages only. */
export function dayTally(data, day, today) {
  const tally = emptyTally();
  for (const goal of sortedGoals(data)) {
    if (goal.period !== 'daily' || !activeOn(data, goal, day)) continue;
    const r = dayResult(data, goal, day, today);
    tally[r.rating ?? (r.other ? 'unrated' : 'blank')] += 1;
  }
  return tally;
}

/** A week's daily goals added together, plus how each weekly goal is rated. Days after today are left out. */
export function weekTally(data, monday, today) {
  const days = Array.from({ length: 7 }, (_, i) => D.addDays(monday, i)).map((day) => ({ day, future: day > today, tally: day > today ? emptyTally() : dayTally(data, day, today) }));
  const daily = emptyTally();
  for (const { day, tally } of days) {
    for (const key of Object.keys(daily)) if (!(key === 'blank' && day === today)) daily[key] += tally[key]; // today is not a gap until it ends
  }
  const weekly = emptyTally();
  for (const goal of sortedGoals(data)) {
    if (goal.period === 'weekly' && activeOn(data, goal, monday)) weekly[weekResult(data, goal, monday, today).rating ?? 'blank'] += 1;
  }
  return { days, daily, weekly };
}

// ---------- changes, in the same shape as changes.js ----------

const nextSeq = (data) => Math.max(0, ...[...data.cutoffs.values()].map((c) => c.seq)) + 1;
const cutoffEdit = (goal, { start, great, good, better }, seq) => {
  const id = newId();
  return { store: 'cutoffs', id, before: null, after: { id, goal, start, great, good, ...(better && { better }), seq } };
};

/** Why these cutoffs cannot be used, or '' when they can. */
export function cutoffProblem(metricKey, great, good, period = 'daily', chosen) {
  const { input, most } = METRICS[metricKey];
  const better = chosen ?? METRICS[metricKey].better;
  if (better === 'range') {
    if (![...great, ...good].every(Number.isFinite)) return 'Fill in the low and high for both Great and Good.';
    if (great[0] < 0 || good[0] < 0) return 'Cutoffs cannot be below zero.';
    if (great[0] > great[1] || good[0] > good[1]) return 'Each low should be the same as its high or lower.';
    return good[0] > great[0] || good[1] < great[1] ? 'The Good range should contain the Great range.' : '';
  }
  const limit = most && most * (period === 'weekly' ? 7 : 1);
  if (![great, good].every(Number.isFinite)) return 'Fill in both Great and Good.';
  if (great < 0 || good < 0) return 'Cutoffs cannot be below zero.';
  if (input === 'hours' && Math.max(great, good) > 1440) return 'Enter hours between 0 and 24.';
  if (limit && Math.max(great, good) > limit) return `The most you can log ${period === 'weekly' ? 'in a week' : 'in a day'} is ${limit}.`;
  if (better === 'higher' ? great < good : great > good) {
    return { higher: 'Great should be the same as Good or higher.', lower: 'Great should be the same as Good or lower.', earlier: 'Great should be the same as Good or earlier.' }[better];
  }
  return '';
}

export function addGoal(data, { metric, period, ...first }) {
  const id = newId();
  return { label: `${METRICS[metric].name} goal added`, edits: [
    { store: 'goals', id, before: null, after: { id, metric, period, end: null } },
    cutoffEdit(id, first, nextSeq(data)),
  ] };
}

/** Adds one or more new versions. Existing versions are never touched. */
export function addVersions(data, goalId, steps, label) {
  const seq = nextSeq(data);
  return { label, edits: steps.map((s, i) => cutoffEdit(goalId, s, seq + i)) };
}

/** Moves every step that has not started yet. */
export function pushBack(data, goal, days, today) {
  const steps = [...data.cutoffs.values()].filter((c) => c.goal === goal.id && c.start > today);
  if (!steps.length || !(days > 0)) return null;
  return { label: `Steps pushed back ${plural(days, 'day', 'days')}`,
    edits: steps.map((c) => ({ store: 'cutoffs', id: c.id, before: c, after: { ...c, start: D.addDays(c.start, days) } })) };
}

/** Removes a step that has not started yet, along with any older version it had replaced on that date. */
export function removeStep(data, id, today) {
  const step = data.cutoffs.get(id);
  if (!step || step.start <= today) return null;
  const same = [...data.cutoffs.values()].filter((c) => c.goal === step.goal && c.start === step.start);
  return { label: 'Step removed', edits: same.map((c) => ({ store: 'cutoffs', id: c.id, before: c, after: null })) };
}

export function setEnd(data, goalId, end) {
  const goal = data.goals.get(goalId);
  return { label: end ? 'Goal end date set' : 'Goal continues', edits: [{ store: 'goals', id: goalId, before: goal, after: { ...goal, end } }] };
}
