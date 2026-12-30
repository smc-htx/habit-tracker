// Automatic checks, run by `npm test` and by opening tests.html. All numbers are made up.
import * as D from '../js/dates.js';
import * as C from '../js/changes.js';
import { goalChecks } from './goal-checks.js';
import { patternChecks } from './pattern-checks.js';
import { backupChecks } from './backup-checks.js';

const checks = [];
const group = (name, fn) => {
  const check = (what, actual, expected) => {
    const a = JSON.stringify(actual), e = JSON.stringify(expected);
    checks.push({ group: name, what, ok: a === e, detail: a === e ? '' : `got ${a}, expected ${e}` });
  };
  try { fn(check); } catch (err) { checks.push({ group: name, what: 'ran without an error', ok: false, detail: String(err) }); }
};
const at = (day, clock) => D.moment(day, clock);
const fresh = () => ({ entries: new Map() });
const run = (data, change) => { C.applyTo(data, change); return change; };
const snapshot = (data) => [...data.entries.values()].sort((a, b) => (a.id < b.id ? -1 : 1));

export function runChecks() {
  checks.length = 0;

  group('Sleep', (check) => {
    check('11:15 p.m. to 6:45 a.m. is 7 h 30 min', D.sleepMinutes('2026-12-30', '23:15', '06:45'), 450);
    check('12:45 a.m. to 7:00 a.m. is 6 h 15 min', D.sleepMinutes('2026-12-30', '00:45', '07:00'), 375);
    check('midnight exactly', D.sleepMinutes('2026-12-30', '00:00', '07:00'), 420);
    check('across the new year', D.sleepMinutes('2027-01-01', '23:30', '07:30'), 480);
    check('missing bedtime gives no hours', D.sleepMinutes('2026-12-30', null, '07:00'), null);
    check('wake time before bedtime gives no hours', D.sleepMinutes('2026-12-30', '08:00', '07:00'), null);
    const jump = (new Date(2027, 2, 14, 12) - new Date(2027, 2, 13, 12)) / 3600000;
    if (jump === 23) {
      check('clocks go forward: 11 p.m. to 7 a.m. is 7 h', D.sleepMinutes('2027-03-14', '23:00', '07:00'), 420);
      check('clocks go back: 11 p.m. to 7 a.m. is 9 h', D.sleepMinutes('2027-11-07', '23:00', '07:00'), 540);
    }
  });

  group('Day boundary', (check) => {
    check('3:59 a.m. counts toward the day before', D.trackerDay(at('2026-12-31', '03:59')), '2026-12-30');
    check('4:00 a.m. counts toward the new day', D.trackerDay(at('2026-12-31', '04:00')), '2026-12-31');
    check('1 a.m. on January 1 counts toward December 31', D.trackerDay(at('2027-01-01', '01:00')), '2026-12-31');
    check('the calendar date does not shift, for sleep and weight', D.calendarDay(at('2027-01-01', '01:00')), '2027-01-01');
    check('1:30 a.m. logged on Tuesday happened on Wednesday', D.calendarDay(D.trackerMoment('2026-12-29', '01:30')), '2026-12-30');
    check('every logged time leads back to its own day', ['00:00', '03:59', '04:00', '12:00', '23:59']
      .every((c) => D.trackerDay(D.trackerMoment('2026-12-31', c)) === '2026-12-31'), true);
  });

  group('Days and weeks', (check) => {
    check('the day after February 28, 2028 (leap year)', D.addDays('2028-02-28', 1), '2028-02-29');
    check('stepping back over the new year', D.addDays('2027-01-01', -1), '2026-12-31');
    check('stepping over a clock change', D.addDays('2027-03-13', 2), '2027-03-15');
    check('Sunday, January 3 belongs to the week of December 28', D.weekStart('2027-01-03'), '2026-12-28');
    check('Monday starts its own week', D.weekStart('2027-01-04'), '2027-01-04');
  });

  group('Wording', (check) => {
    check('hours and minutes', D.formatDuration(450), '7 h 30 min');
    check('noon', D.formatClock('12:00'), '12:00 p.m.');
    check('after midnight', D.formatClock('00:05'), '12:05 a.m.');
    check('under a minute', D.formatSince(59000), 'just now');
    check('more than a day', D.formatSince(27 * 3600000), '1 day 3 h');
  });

  group('Zyn', (check) => {
    const data = fresh();
    check('a blank day is not logged', C.daySummary(data.entries, 'zyn', '2026-12-30').logged, false);
    run(data, C.setNone(data.entries, 'zyn', '2026-12-30', true));
    let s = C.daySummary(data.entries, 'zyn', '2026-12-30');
    check('"None today" is a logged zero', [s.logged, s.count], [true, 0]);
    run(data, C.tapNow(data.entries, 'zyn', at('2026-12-31', '01:10'), 6));
    s = C.daySummary(data.entries, 'zyn', '2026-12-30');
    check('+1 at 1:10 a.m. counts yesterday and replaces the zero', [s.count, s.mg, s.none], [1, 6, false]);
    check('"None today" is refused once something is logged', C.setNone(data.entries, 'zyn', '2026-12-30', true), null);
    run(data, C.tapAt(data.entries, 'zyn', '2026-12-30', '09:00', 3));
    s = C.daySummary(data.entries, 'zyn', '2026-12-30');
    check('taps are in time order, with after midnight last', s.taps.map((t) => t.clock), ['09:00', '01:10']);
    check('total mg adds up', s.mg, 9);
    check('last tap is the latest one', C.lastTap(data.entries, 'zyn', +at('2026-12-31', '05:00')).clock, '01:10');
    run(data, C.editTap(data.entries, s.taps[0].id, '02:00', 6));
    s = C.daySummary(data.entries, 'zyn', '2026-12-30');
    check('editing a time keeps it on the same day', s.taps.map((t) => [t.clock, t.mg]), [['01:10', 6], ['02:00', 6]]);
  });

  group('A night across two pages', (check) => {
    const data = fresh();
    run(data, C.setSleep(data.entries, '2026-12-31', { bed: '22:30' }, '2026-12-30'));
    run(data, C.setSleep(data.entries, '2026-12-30', { wake: '06:00' }));
    const hours = (day) => { const n = data.entries.get(C.sleepId(day)); return D.sleepMinutes(day, n?.bed, n?.wake); };
    check("tonight's bedtime does not affect this morning's hours", hours('2026-12-30'), null);
    run(data, C.setSleep(data.entries, '2026-12-31', { wake: '06:30' }));
    check("the next morning's wake time completes the night", hours('2026-12-31'), 480);
    run(data, C.setSleep(data.entries, '2026-12-31', { bed: '' }, '2026-12-30'));
    check('clearing the bedtime keeps the wake time', data.entries.get(C.sleepId('2026-12-31')).wake, '06:30');
  });

  group('Undo', (check) => {
    const data = fresh();
    const steps = [];
    const states = [snapshot(data)];
    const go = (change) => { steps.push(run(data, change)); states.push(snapshot(data)); };
    go(C.setSleep(data.entries, '2026-12-30', { bed: '23:15', wake: '06:45' }));
    go(C.setSleep(data.entries, '2026-12-30', { bed: '00:45', wake: '07:00' }));
    go(C.setNone(data.entries, 'zyn', '2026-12-30', true));
    go(C.tapAt(data.entries, 'zyn', '2026-12-30', '10:00', 6));
    const id = C.tapsFor(data.entries, 'zyn', '2026-12-30')[0].id;
    go(C.editTap(data.entries, id, '11:00', 3));
    go(C.removeTap(data.entries, id));
    go(C.setSleep(data.entries, '2026-12-30', { bed: '', wake: '' }));
    let ok = true;
    while (steps.length) {
      states.pop();
      C.applyTo(data, C.reverse(steps.pop()));
      ok &&= JSON.stringify(snapshot(data)) === JSON.stringify(states.at(-1));
    }
    check('undoing every kind of change returns each earlier state exactly', ok, true);
    check('saving the same sleep again is not a change', C.setSleep(data.entries, '2026-12-30', { bed: '', wake: '' }), null);
  });

  goalChecks(group);
  patternChecks(group);
  backupChecks(group);

  return [...checks];
}
