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
