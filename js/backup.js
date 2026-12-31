// Turns everything saved into one backup file, and checks a file carefully before it replaces anything.
import { METRICS, cutoffProblem } from './goals.js';
import { CHECKS, EFFORTS, FORMATS } from './changes.js';

export const STORES = ['entries', 'books', 'goals', 'cutoffs', 'meta'];
const APP = 'habit-tracker', FORMAT = 1;
/** A file of goals alone. It has its own format number so that older versions refuse it instead of erasing entries. */
const GOALS_FORMAT = 2, GOAL_STORES = ['goals', 'cutoffs'];
/** Belongs to this phone rather than to the backup. */
const LOCAL = ['lastBackup'];

export function writeBackup(data, now = new Date()) {
  const stores = Object.fromEntries(STORES.map((s) => [s, [...data[s].values()].filter((r) => !LOCAL.includes(r.id))]));
  return JSON.stringify({ app: APP, format: FORMAT, made: now.toISOString(), data: stores }, null, 1);
}

export function writeGoals(data, now = new Date()) {
  const stores = Object.fromEntries(GOAL_STORES.map((s) => [s, [...data[s].values()]]));
  return JSON.stringify({ app: APP, format: GOALS_FORMAT, made: now.toISOString(), data: stores }, null, 1);
}

// ---------- checking a file ----------

const text = (max) => (v) => typeof v === 'string' && v.trim() !== '' && v.length <= max;
const words = (v) => typeof v === 'string' && v.length <= 5000;
const id = (v) => typeof v === 'string' && /^[\w:.-]{1,80}$/.test(v);
const day = (v) => {
  if (typeof v !== 'string' || !/^\d{4}-\d\d-\d\d$/.test(v)) return false;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v;
};
const clock = (v) => typeof v === 'string' && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
const number = (v) => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v < 1e15;
const yes = (v) => typeof v === 'boolean';
const orNull = (test) => (v) => v === null || test(v);
const maybe = (test) => Object.assign((v) => v === undefined || test(v), { optional: true });
const one = (...options) => (v) => options.includes(v);
const limit = (v) => number(v) || (Array.isArray(v) && v.length === 2 && v.every(number));
const keyed = (name) => (r) => r.id === `${name}:${r.day}`;

const ENTRIES = {
  sleep: { fields: { bed: orNull(clock), wake: orNull(clock) }, also: keyed('sleep') },
  zyn: { fields: { at: number, clock, mg: maybe(number) } },
  alcohol: { fields: { at: number, clock } },
  ...Object.fromEntries(Object.entries(CHECKS).map(([type, names]) =>
    [type, { fields: Object.fromEntries(Object.keys(names).map((k) => [k, maybe(yes)])), also: keyed(type) }])),
  steps: { fields: { steps: number }, also: keyed('steps') },
  weight: { fields: { pounds: number }, also: keyed('weight') },
  exercise: { fields: { at: number, kind: text(5000), minutes: number, effort: maybe(one(...Object.keys(EFFORTS))) } },
  reading: { fields: { at: number, book: maybe(id), via: maybe(one(...Object.keys(FORMATS))), minutes: orNull(number), pages: orNull(number) } },
  none: { fields: { of: one('zyn', 'alcohol', 'exercise', 'reading') }, also: (r) => r.id === `none:${r.of}:${r.day}` },
};
const metric = (v) => typeof v === 'string' && (Object.hasOwn(METRICS, v) || v === 'zynCount');
const SETTINGS = {
  zynStrength: { id, value: number },
  currentBook: { id, value: id },
  supplementList: { id, morning: words, evening: words },
};
const SHAPES = {
  entries: (r) => Object.hasOwn(ENTRIES, r.type) && { fields: { id, type: text(20), day, ...ENTRIES[r.type].fields }, also: ENTRIES[r.type].also },
  books: () => ({ fields: { id, title: text(5000), finished: orNull(day) } }),
  goals: () => ({ fields: { id, metric, period: one('daily', 'weekly'), end: orNull(day) } }),
  cutoffs: () => ({ fields: { id, goal: id, start: day, great: limit, good: limit, better: maybe(one('lower', 'higher', 'range')), seq: number } }),
  meta: (r) => Object.hasOwn(SETTINGS, r.id) && { fields: SETTINGS[r.id] },
};

const damaged = () => new Error('This backup file looks damaged, so nothing was changed. Try another backup.');

function checked(store, record) {
  const shape = record && typeof record === 'object' && SHAPES[store](record);
  if (!shape) throw damaged();
  const clean = {};
  // Keep the file's own order, so exporting again gives back exactly the same records.
  for (const key of Object.keys(record)) if (!Object.hasOwn(shape.fields, key)) throw damaged();
  for (const [key, test] of Object.entries(shape.fields)) if (!test(record[key])) throw damaged();
  for (const key of Object.keys(record)) clean[key] = record[key];
  if (shape.also && !shape.also(clean)) throw damaged();
  return clean;
}

/** Reads a backup file. Throws an Error with a plain message if any part of it cannot be used. */
export function readBackup(file) {
  let backup;
  try { backup = JSON.parse(file); } catch { throw new Error('That is not a backup from this app. Nothing was changed.'); }
  if (backup?.app !== APP || !backup.data) throw new Error('That is not a backup from this app. Nothing was changed.');
  const goalsOnly = backup.format === GOALS_FORMAT;
  if (backup.format !== FORMAT && !goalsOnly) throw new Error('This backup was made by a newer version of the app. Update the app, then try again.');
  const data = {};
  for (const store of STORES) {
    data[store] = new Map();
    if (goalsOnly && !GOAL_STORES.includes(store)) continue;
    if (!Array.isArray(backup.data[store])) throw damaged();
    for (const record of backup.data[store]) {
      const clean = checked(store, record);
      if (data[store].has(clean.id)) throw damaged();
      data[store].set(clean.id, clean);
    }
  }
  for (const e of data.entries.values()) if (e.type === 'reading' && e.book !== undefined && !data.books.has(e.book)) throw damaged();
  for (const c of data.cutoffs.values()) {
    const goal = data.goals.get(c.goal);
    if (!goal || Array.isArray(c.great) !== (c.better === 'range') || Array.isArray(c.good) !== (c.better === 'range')) throw damaged();
    if (METRICS[goal.metric] && cutoffProblem(goal.metric, c.great, c.good, goal.period, c.better)) throw damaged();
  }
  const current = data.meta.get('currentBook');
  if (current && !data.books.has(current.value)) throw damaged();
  const made = new Date(backup.made);
  return { data, goalsOnly, made: Number.isNaN(made.getTime()) ? null : made };
}

/** What a backup holds, for the person to check before replacing anything. */
export function describe(data) {
  const days = [...data.entries.values()].map((e) => e.day).sort();
  return { days: new Set(days).size, first: days[0] ?? null, last: days.at(-1) ?? null, goals: [...data.goals.values()].filter((g) => METRICS[g.metric]).length, books: data.books.size };
}

/** Replaces everything with the backup, or only the goals, as one change that can be undone. */
export function restore(data, backup, goalsOnly = false) {
  const edits = [];
  for (const store of goalsOnly ? GOAL_STORES : STORES) {
    for (const [key, before] of data[store]) if (!backup[store].has(key) && !LOCAL.includes(key)) edits.push({ store, id: key, before, after: null });
    for (const [key, after] of backup[store]) {
      const before = data[store].get(key) ?? null;
      if (JSON.stringify(before) !== JSON.stringify(after)) edits.push({ store, id: key, before, after });
    }
  }
  return edits.length ? { label: goalsOnly ? 'Goals loaded' : 'Backup restored', edits } : null;
}
