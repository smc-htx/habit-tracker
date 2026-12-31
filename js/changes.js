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
export const prayerId = (day) => `prayer:${day}`;

/** Answers are true, false, or missing when unanswered. `answers` holds only the ones being changed. */
export function setPrayers(entries, day, answers, label) {
  const id = prayerId(day);
  const saved = entries.get(id);
  const after = { id, type: 'prayer', day };
  for (const key of Object.keys(PRAYERS)) {
    const answer = key in answers ? answers[key] : saved?.[key];
    if (typeof answer === 'boolean') after[key] = answer;
  }
  const answered = Object.keys(PRAYERS).some((key) => key in after);
  return { label, day, edits: [edit(entries, id, answered ? after : null)] };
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

// ---------- books ----------

const bookEdit = (data, id, after) => ({ store: 'books', id, before: data.books.get(id) ?? null, after });
const currentEdit = (data, value) => ({ store: 'meta', id: 'currentBook', before: data.meta.get('currentBook') ?? null, after: value ? { id: 'currentBook', value } : null });

export function currentBook(data) {
  const book = data.books.get(data.meta.get('currentBook')?.value);
  return book && !book.finished ? book : null;
}

/** The book a title means on a day: one still being read, or one finished that day or later. */
export function findBook(data, title, day) {
  const same = [...data.books.values()].filter((b) => b.title.toLowerCase() === title.toLowerCase());
  return same.find((b) => !b.finished) ?? same.find((b) => b.finished >= day) ?? null;
}

/** Adds or replaces a reading session. A new title becomes a new book. */
export function saveReading(data, { id, day, title, minutes, pages }, today) {
  const { entries } = data;
  const old = id && entries.get(id);
  const kept = old && data.books.get(old.book);
  const found = kept?.title.toLowerCase() === title.toLowerCase() ? kept : findBook(data, title, day);
  const book = found ?? { id: newId(), title, finished: null };
  const after = { id: id ?? newId(), type: 'reading', day, at: old?.at ?? Date.now(), book: book.id, minutes, pages };
  const edits = [edit(entries, after.id, after), ...clearNone(entries, 'reading', day)];
  if (!found) edits.push(bookEdit(data, book.id, book));
  if (!book.finished && currentBook(data)?.id !== book.id && (day === today || !currentBook(data))) edits.push(currentEdit(data, book.id));
  return { label: old ? 'Reading changed' : 'Reading added', day, edits };
}

export function finishBook(data, id, day) {
  const edits = [bookEdit(data, id, { ...data.books.get(id), finished: day })];
  if (currentBook(data)?.id === id) edits.push(currentEdit(data, null));
  return { label: 'Book finished', day, edits };
}

/** Changes a book's title or finish date. No finish date makes it the current book again. */
export function saveBook(data, id, title, finished) {
  const old = data.books.get(id);
  if (old.title === title && old.finished === finished) return null;
  const edits = [bookEdit(data, id, { ...old, title, finished })];
  if (old.finished && !finished) edits.push(currentEdit(data, id));
  return { label: 'Book changed', edits };
}

export const bookInUse = (data, id) => [...data.entries.values()].some((e) => e.type === 'reading' && e.book === id);

export function removeBook(data, id) {
  if (bookInUse(data, id)) return null;
  const edits = [bookEdit(data, id, null)];
  if (data.meta.get('currentBook')?.value === id) edits.push(currentEdit(data, null));
  return { label: 'Book removed', edits };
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
