// What each action changes. Every function returns a change:
//   { label, day, edits: [{ store, id, before, after }] }
// "before" and "after" are whole records, or null when there is none.
// Undo is the same change with before and after swapped, so every action can be undone.

import { trackerDay, trackerMoment, clockOf, formatClock } from './dates.js';

const newId = () =>
  globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random().toString(36).slice(2)}`;

export const sleepId = (day) => `sleep:${day}`;
export const noneId = (type, day) => `none:${type}:${day}`;

const edit = (entries, id, after) => ({ store: 'entries', id, before: entries.get(id) ?? null, after });

export function tapsFor(entries, type, day) {
  return [...entries.values()].filter((e) => e.type === type && e.day === day).sort((a, b) => a.at - b.at);
}

export function lastTap(entries, type, now) {
  let last = null;
  for (const e of entries.values()) {
    if (e.type === type && e.at <= now && (!last || e.at > last.at)) last = e;
  }
  return last;
}

/** One day's taps: a count, a real zero, or not logged. */
export function daySummary(entries, type, day) {
  const taps = tapsFor(entries, type, day);
  return {
    taps,
    count: taps.length,
    mg: taps.reduce((sum, t) => sum + (t.mg ?? 0), 0),
    none: entries.has(noneId(type, day)),
    logged: taps.length > 0 || entries.has(noneId(type, day)),
  };
}

/**
 * One night's record, filed under the day you wake up. Sets only the times given in `times`.
 * `shownOn` is the page the time was entered on: a bedtime is entered on the evening before.
 */
export function setSleep(entries, day, times, shownOn = day) {
  const saved = entries.get(sleepId(day));
  const { bed, wake } = { bed: saved?.bed, wake: saved?.wake, ...times };
  const id = sleepId(day);
  const after = bed || wake ? { id, type: 'sleep', day, bed: bed || null, wake: wake || null } : null;
  if ((saved?.bed ?? null) === (after?.bed ?? null) && (saved?.wake ?? null) === (after?.wake ?? null)) return null;
  const what = 'wake' in times ? 'Wake time' : 'Bedtime';
  return { label: `${what} ${times.wake || times.bed ? 'saved' : 'cleared'}`, day: shownOn, edits: [edit(entries, id, after)] };
}

const NOUNS = { zyn: 'Zyn', alcohol: 'Drink' };

function addTap(entries, tap) {
  const edits = [edit(entries, tap.id, tap)];
  const none = noneId(tap.type, tap.day);
  if (entries.has(none)) edits.push(edit(entries, none, null)); // a tap replaces "None today"
  return { label: `${NOUNS[tap.type]} added${tap.mg ? `, ${tap.mg} mg` : ''} at ${formatClock(tap.clock)}`, day: tap.day, edits };
}

export function tapNow(entries, type, now, mg) {
  return addTap(entries, { id: newId(), type, day: trackerDay(now), at: now.getTime(), clock: clockOf(now), ...(mg && { mg }) });
}

export function tapAt(entries, type, day, clock, mg) {
  return addTap(entries, { id: newId(), type, day, at: trackerMoment(day, clock).getTime(), clock, ...(mg && { mg }) });
}

export function editTap(entries, id, clock, mg) {
  const old = entries.get(id);
  if (!old || (old.clock === clock && old.mg === mg)) return null;
  const at = old.clock === clock ? old.at : trackerMoment(old.day, clock).getTime();
  return { label: `${NOUNS[old.type]} changed`, day: old.day, edits: [edit(entries, id, { ...old, at, clock, ...(mg && { mg }) })] };
}

export function removeTap(entries, id) {
  const old = entries.get(id);
  return old ? { label: `${NOUNS[old.type]} removed`, day: old.day, edits: [edit(entries, id, null)] } : null;
}

export const PRAYERS = { morning: 'Morning prayer', evening: 'Evening prayer', examen: 'Examination of conscience' };
export const SUPPLEMENTS = { morning: 'Morning', evening: 'Evening' };
/** Things answered Yes or No each day. One record per day holds all of a kind's answers. */
export const CHECKS = { prayer: PRAYERS, supplements: SUPPLEMENTS };
export const checkId = (type, day) => `${type}:${day}`;

/** Answers are true, false, or missing when unanswered. `answers` holds only the ones being changed. */
export function setChecks(entries, type, day, answers, label) {
  const id = checkId(type, day), keys = Object.keys(CHECKS[type]);
  const saved = entries.get(id);
  const after = { id, type, day };
  for (const key of keys) {
    const answer = key in answers ? answers[key] : saved?.[key];
    if (typeof answer === 'boolean') after[key] = answer;
  }
  const answered = keys.some((key) => key in after);
  return { label, day, edits: [edit(entries, id, answered ? after : null)] };
}

/** Saves what you take in the morning and evening. Two blanks remove the list. */
export function setSupplementList(data, morning, evening) {
  const id = 'supplementList', before = data.meta.get(id) ?? null;
  if ((before?.morning ?? '') === morning && (before?.evening ?? '') === evening) return null;
  return { label: 'Supplement list changed', edits: [{ store: 'meta', id, before, after: morning || evening ? { id, morning, evening } : null }] };
}

export const weightId = (day) => `weight:${day}`;

/** One weigh-in per day, on the calendar date. Null removes it. */
export function setWeight(entries, day, pounds) {
  const id = weightId(day);
  if ((entries.get(id)?.pounds ?? null) === pounds) return null;
  return { label: pounds === null ? 'Weigh-in removed' : `Weight saved, ${pounds} lb`, day,
    edits: [edit(entries, id, pounds === null ? null : { id, type: 'weight', day, pounds })] };
}

/** Logging something replaces "None today". */
const clearNone = (entries, type, day) => (entries.has(noneId(type, day)) ? [edit(entries, noneId(type, day), null)] : []);

export const stepsId = (day) => `steps:${day}`;

/** One total per day. Null clears it; 0 is a real zero. */
export function setSteps(entries, day, steps) {
  const id = stepsId(day);
  if ((entries.get(id)?.steps ?? null) === steps) return null;
  return { label: steps === null ? 'Steps cleared' : `Steps saved, ${steps.toLocaleString('en-US')}`, day,
    edits: [edit(entries, id, steps === null ? null : { id, type: 'steps', day, steps })] };
}

/** What a workout can be marked as. Workouts logged before this existed have no mark. */
export const EFFORTS = { strength: 'Strength', cardio: 'Cardio', other: 'Other' };
const USUAL = { weights: 'strength', run: 'cardio', bike: 'cardio', walk: 'cardio' };

/** The mark to suggest for a type: the one last used with it, or the usual one, or null. */
export function suggestEffort(entries, kind) {
  const same = (text) => text.trim().toLowerCase(), wanted = same(kind);
  const last = [...entries.values()].filter((e) => e.type === 'exercise' && e.effort && same(e.kind) === wanted).sort((a, b) => b.at - a.at)[0];
  return last?.effort ?? (Object.hasOwn(USUAL, wanted) ? USUAL[wanted] : null);
}

/** Sessions and minutes for each mark over some days. Workouts with no mark are under `unmarked`. */
export function workoutSplit(entries, days) {
  const split = {};
  for (const e of entries.values()) {
    if (e.type !== 'exercise' || !days.includes(e.day)) continue;
    const s = split[e.effort ?? 'unmarked'] ??= { count: 0, minutes: 0 };
    s.count += 1; s.minutes += e.minutes;
  }
  return split;
}

/** Adds a workout (saved as "exercise"), or replaces the one with this id. */
export function saveExercise(entries, { id, day, kind, minutes, effort }) {
  const old = id && entries.get(id);
  const after = { id: id ?? newId(), type: 'exercise', day, at: old?.at ?? Date.now(), kind, minutes, ...(effort && { effort }) };
  return { label: `${kind} ${old ? 'changed' : 'added'}, ${minutes} min`, day, edits: [edit(entries, after.id, after), ...clearNone(entries, 'exercise', day)] };
}

export function removeEntry(entries, id, label) {
  const old = entries.get(id);
  return old ? { label, day: old.day, edits: [edit(entries, id, null)] } : null;
}

// ---------- reading ----------

/** How something was read. Reading logged before this existed has a book instead. */
export const FORMATS = { audio: 'Audiobook', print: 'Hardcover' };

/** The format used last, to suggest next time, or null. */
export const lastFormat = (entries) =>
  [...entries.values()].filter((e) => e.type === 'reading' && e.via).sort((a, b) => b.at - a.at)[0]?.via ?? null;

/** Adds or replaces a reading session. An older session keeps its book. */
export function saveReading(entries, { id, day, via, minutes, pages }) {
  const old = id && entries.get(id);
  const after = { id: id ?? newId(), type: 'reading', day, at: old?.at ?? Date.now(), ...(old?.book && { book: old.book }), via, minutes, pages };
  return { label: old ? 'Reading changed' : 'Reading added', day, edits: [edit(entries, after.id, after), ...clearNone(entries, 'reading', day)] };
}

// ---------- finished books ----------

const bookEdit = (data, id, after) => ({ store: 'books', id, before: data.books.get(id) ?? null, after });
/** Older versions remembered a current book. It is cleared once that book is finished or removed. */
const forgetCurrent = (data, id) => {
  const before = data.meta.get('currentBook');
  return before?.value === id ? [{ store: 'meta', id: 'currentBook', before, after: null }] : [];
};
/** Books an older version was still tracking. */
export const unfinished = (data) => [...data.books.values()].filter((b) => !b.finished);

/** Adds a title to the finished list, or finishes one an older version was tracking. */
export function finishBook(data, title, day) {
  const book = unfinished(data).find((b) => b.title.toLowerCase() === title.toLowerCase()) ?? { id: newId() };
  return { label: 'Book finished', day, edits: [bookEdit(data, book.id, { id: book.id, title, finished: day }), ...forgetCurrent(data, book.id)] };
}

export function saveBook(data, id, title, finished) {
  const old = data.books.get(id);
  if (old.title === title && old.finished === finished) return null;
  return { label: 'Book changed', edits: [bookEdit(data, id, { ...old, title, finished })] };
}

/** Removes a book. Reading an older version logged against it stays, without the title. */
export function removeBook(data, id) {
  const sessions = [...data.entries.values()].filter((e) => e.type === 'reading' && e.book === id);
  return { label: 'Book removed', edits: [bookEdit(data, id, null), ...forgetCurrent(data, id),
    ...sessions.map(({ book, ...rest }) => edit(data.entries, rest.id, rest))] };
}

/** A day's reading. Minutes or pages are null when none of the day's sessions gave them. */
export function readingOn(entries, day) {
  const sessions = tapsFor(entries, 'reading', day);
  const sum = (key) => { const given = sessions.filter((s) => s[key]); return given.length ? given.reduce((n, s) => n + s[key], 0) : null; };
  const none = entries.has(noneId('reading', day));
  return { sessions, none, minutes: none ? 0 : sum('minutes'), pages: sum('pages') };
}

export function setNone(entries, type, day, on) {
  const id = noneId(type, day);
  if (on === entries.has(id) || (on && tapsFor(entries, type, day).length)) return null;
  const after = on ? { id, type: 'none', of: type, day } : null;
  return { label: on ? 'None logged' : 'None cleared', day, edits: [edit(entries, id, after)] };
}

export function reverse(change) {
  return { ...change, edits: change.edits.map((e) => ({ ...e, before: e.after, after: e.before })) };
}

/** Apply a change to the in-memory copy. */
export function applyTo(data, change) {
  for (const { store, id, after } of change.edits) {
    if (after) data[store].set(id, after);
    else data[store].delete(id);
  }
}
