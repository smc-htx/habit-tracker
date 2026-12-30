import * as C from '../js/changes.js';
import * as P from '../js/patterns.js';

export function patternChecks(group) {
  const TODAY = '2026-12-30';
  const entries = new Map(), tap = (day, clock, mg) => C.applyTo({ entries }, C.tapAt(entries, 'zyn', day, clock, mg));
  tap('2026-12-28', '08:00', 3); tap('2026-12-28', '08:59', 1.5); tap('2026-12-28', '01:30', 3); // 1:30 a.m. ends December 28
  tap('2026-12-29', '10:00', 3); tap('2026-12-29', '20:00', 3); tap(TODAY, '04:00', 1.5); tap('2026-12-01', '12:00', 3);
  C.applyTo({ entries }, C.setNone(entries, 'zyn', '2026-12-27', true));
  const p = P.timesOfDay(entries, 'zyn', 14, TODAY), hour = (h) => p.hours.find((x) => x.hour === h);

  group('Zyn by time of day', (check) => {
    check('the day starts at 4 a.m.', [P.minutesIn('04:00'), P.minutesIn('03:59')], [0, 1439]);
    check('times convert there and back', ['04:00', '12:30', '00:15', '03:59'].map((c) => P.clockAt(P.minutesIn(c))), ['04:00', '12:30', '00:15', '03:59']);
    check('only days in range count', p.total, 6);
    check('a real zero is a logged day; blanks are not', p.logged, 4);
    check('8:00 and 8:59 share an hour, on one day', hour(8), { hour: 8, count: 2, mg: 4.5, days: 1 });
    check('1:30 a.m. goes at the end of the day', [hour(25).count, P.PARTS[3].name, p.parts[3].count], [1, 'Night', 1]);
    check('parts of the day add up to the total', p.parts.map((x) => x.count), [4, 0, 1, 1]);
    check('usual first is the middle of each day’s first', P.clockAt(p.first), '08:00');
    check('usual last leaves out today, which is not over', P.clockAt(p.last), '22:45');
    check('gaps are within a day, never overnight', p.gap, 600);
    check('nothing logged gives no usual times', (({ first, last, gap, total }) => [first, last, gap, total])(P.timesOfDay(new Map(), 'zyn', 14, TODAY)), [null, null, null, 0]);
  });
}
