// When during the day something is logged. Days run 4 a.m. to 4 a.m., like the rest of the app.
import * as D from './dates.js';
import { daySummary } from './changes.js';

export const PARTS = [
  { name: 'Morning', from: 4, to: 12 }, { name: 'Afternoon', from: 12, to: 17 },
  { name: 'Evening', from: 17, to: 21 }, { name: 'Night', from: 21, to: 28 }, // to 4 a.m.
];
const round1 = (n) => Math.round(n * 10) / 10;

/** Minutes since 4 a.m., so 1:30 a.m. comes at the end of the day it belongs to. */
export function minutesIn(clock) {
  const [h, m] = clock.split(':').map(Number);
  return ((h - D.DAY_START_HOUR + 24) % 24) * 60 + m;
}
export const clockAt = (minutes) => {
  const m = (Math.round(minutes) + D.DAY_START_HOUR * 60) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
};
/** The middle value: one unusual day does not move it much. */
export function median(list) {
  if (!list.length) return null;
  const s = [...list].sort((a, b) => a - b), half = s.length >> 1;
  return s.length % 2 ? s[half] : (s[half - 1] + s[half]) / 2;
}

export function timesOfDay(entries, type, count, today) {
  const days = Array.from({ length: count }, (_, i) => D.addDays(today, i + 1 - count)).map((day) => {
    const s = daySummary(entries, type, day);
    return { day, logged: s.logged, taps: s.taps.map((t) => ({ at: minutesIn(t.clock), mg: t.mg ?? 0 })) };
  });
  const hours = Array.from({ length: 24 }, (_, i) => ({ hour: i + D.DAY_START_HOUR, count: 0, mg: 0, days: 0 }));
  const gaps = [];
  for (const { taps } of days) {
    const seen = new Set();
    taps.forEach((tap, i) => {
      const h = Math.floor(tap.at / 60);
      hours[h].count += 1;
      hours[h].mg = round1(hours[h].mg + tap.mg);
      if (!seen.has(h)) hours[h].days += 1;
      seen.add(h);
      if (i) gaps.push(tap.at - taps[i - 1].at);
    });
  }
  const total = hours.reduce((n, h) => n + h.count, 0);
  const parts = PARTS.map((p) => {
    const inside = hours.filter((h) => h.hour >= p.from && h.hour < p.to);
    const c = inside.reduce((n, h) => n + h.count, 0);
    return { ...p, count: c, mg: round1(inside.reduce((n, h) => n + h.mg, 0)), share: total ? Math.round((c / total) * 100) : 0 };
  });
  const used = days.filter((d) => d.taps.length);
  return {
    days, hours, parts, total, logged: days.filter((d) => d.logged).length,
    first: median(used.map((d) => d.taps[0].at)),
    last: median(used.filter((d) => d.day !== today).map((d) => d.taps.at(-1).at)), // today is not over yet
    gap: median(gaps),
  };
}
