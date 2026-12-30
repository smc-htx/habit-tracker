// Day, week and sleep calculations.
// A "day" is a string like "2026-12-30". A "clock" is a string like "23:15".

const pad = (n) => String(n).padStart(2, '0');

export const DAY_START_HOUR = 4;

export function calendarDay(date) {
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function clockOf(date) {
  return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export function addDays(day, n) {
  const [y, m, d] = day.split('-').map(Number);
  const t = new Date(Date.UTC(y, m - 1, d + n));
  return `${t.getUTCFullYear()}-${pad(t.getUTCMonth() + 1)}-${pad(t.getUTCDate())}`;
}

/** The day an entry made at this moment counts toward: before 4 a.m. is still yesterday. */
export function trackerDay(date) {
  const day = calendarDay(date);
  return date.getHours() < DAY_START_HOUR ? addDays(day, -1) : day;
}

export function isAfterMidnight(clock) {
  return Number(clock.slice(0, 2)) < DAY_START_HOUR;
}

/** The real moment a clock time refers to. */
export function moment(day, clock) {
  const [y, m, d] = day.split('-').map(Number);
  const [h, min] = clock.split(':').map(Number);
  return new Date(y, m - 1, d, h, min);
}

/** The real moment for a clock time logged on a tracker day: 1:30 a.m. falls on the next calendar date. */
export function trackerMoment(day, clock) {
  return moment(isAfterMidnight(clock) ? addDays(day, 1) : day, clock);
}

/** The Monday that starts this day's week. */
export function weekStart(day) {
  const [y, m, d] = day.split('-').map(Number);
  const sinceMonday = (new Date(Date.UTC(y, m - 1, d)).getUTCDay() + 6) % 7;
  return addDays(day, -sinceMonday);
}

/** Nights run noon to noon. Bedtimes from noon onward belong to the evening before the wake-up day. */
export function bedMoment(wakeDay, bed) {
  return moment(Number(bed.slice(0, 2)) >= 12 ? addDays(wakeDay, -1) : wakeDay, bed);
}

/** Minutes asleep, or null when a time is missing or the wake time is not after the bedtime. */
export function sleepMinutes(wakeDay, bed, wake) {
  if (!bed || !wake) return null;
  const minutes = Math.round((moment(wakeDay, wake) - bedMoment(wakeDay, bed)) / 60000);
  return minutes > 0 ? minutes : null;
}

export function formatDuration(minutes) {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  if (h === 0) return `${m} min`;
  return m === 0 ? `${h} h` : `${h} h ${m} min`;
}

export function formatClock(clock) {
  const [h, m] = clock.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'a.m.' : 'p.m.'}`;
}

/** Time since a past moment. */
export function formatSince(ms) {
  const minutes = Math.max(0, Math.floor(ms / 60000));
  if (minutes < 1) return 'just now';
  if (minutes < 24 * 60) return formatDuration(minutes);
  const days = Math.floor(minutes / 1440);
  const hours = Math.floor((minutes % 1440) / 60);
  return `${days} ${days === 1 ? 'day' : 'days'}${hours ? ` ${hours} h` : ''}`;
}

export function formatDay(day, options = { weekday: 'long', month: 'long', day: 'numeric' }) {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', { ...options, timeZone: 'UTC' });
}
