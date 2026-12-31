import * as D from '../js/dates.js';
import * as C from '../js/changes.js';
import * as G from '../js/goals.js';
import { weekAverage } from '../js/weight-view.js';

export function goalChecks(group) {
  const TODAY = '2026-12-30'; // a Wednesday; its week runs December 28 to January 3
  const fresh = () => ({ entries: new Map(), books: new Map(), goals: new Map(), cutoffs: new Map(), meta: new Map() });
  const run = (data, change) => { C.applyTo(data, change); return change; };
  const zyn = (data, day, count) => {
    if (!count) run(data, C.setNone(data.entries, 'zyn', day, true));
    for (let i = 0; i < count; i++) run(data, C.tapAt(data.entries, 'zyn', day, `${10 + i}:00`, 1));
  };
  const goal = (data, options) => { const c = run(data, G.addGoal(data, options)); return data.goals.get(c.edits[0].id); };
  const count = (data, more = {}) => goal(data, { metric: 'zynMg', period: 'daily', start: '2026-12-21', great: 6, good: 8, ...more });

  group('Ratings', (check) => {
    const lower = { great: 6, good: 8 }, higher = { great: 480, good: 420 };
    check('lower is better, at each cutoff and just past it', [6, 7, 8, 9].map((v) => G.rate('lower', v, lower)), ['great', 'good', 'good', 'bad']);
    check('higher is better, at each cutoff and just short of it', [480, 479, 420, 419].map((v) => G.rate('higher', v, higher)), ['great', 'good', 'good', 'bad']);
    const bed = { great: G.bedMinutes('22:30'), good: G.bedMinutes('23:30') };
    check('bedtimes: 10:30 p.m., 11:15 p.m., 12:45 a.m.', ['22:30', '23:15', '00:45'].map((t) => G.rate('earlier', G.bedMinutes(t), bed)), ['great', 'good', 'bad']);
    const late = { great: G.bedMinutes('23:45'), good: G.bedMinutes('00:30') };
    check('cutoffs that cross midnight', ['23:50', '00:30', '00:31'].map((t) => G.rate('earlier', G.bedMinutes(t), late)), ['good', 'good', 'bad']);
    check('cutoffs in the wrong order are refused', [G.cutoffProblem('zynMg', 8, 6), G.cutoffProblem('hours', 420, 480), G.cutoffProblem('bed', late.good, late.great)].every(Boolean), true);
    check('Great and Good may be equal', G.cutoffProblem('zynMg', 0, 0), '');
  });

  group('Missing days', (check) => {
    const data = fresh(), g = count(data);
    zyn(data, '2026-12-28', 0); zyn(data, '2026-12-30', 9);
    const w = G.weekResult(data, g, '2026-12-28', TODAY);
    check('a real zero is Great, a blank has no rating', w.days.slice(0, 3).map((d) => d.rating), ['great', null, 'bad']);
    check('blank and future days are left out of the score', [w.onTarget, w.logged], [1, 2]);
    check('only days after today are future', w.days.map((d) => d.future), [false, false, false, true, true, true, true]);
    check('today and this week are "so far"', [w.days[2].soFar, w.days[1].soFar, w.soFar], [true, false, true]);
    check('a finished week is not "so far"', G.weekResult(data, g, '2026-12-21', TODAY).soFar, false);
    check('a week is still "so far" on its Sunday', G.weekResult(data, g, '2026-12-28', '2027-01-03').soFar, true);
    check('a week is over on the next Monday', G.weekResult(data, g, '2026-12-28', '2027-01-04').soFar, false);
  });

  group('Sleep goals', (check) => {
    const data = fresh();
    run(data, C.setSleep(data.entries, '2026-12-30', { bed: '23:15' }, '2026-12-29'));
    const bed = goal(data, { metric: 'bed', period: 'daily', start: '2026-12-01', great: 1350, good: 1410 });
    const hours = goal(data, { metric: 'hours', period: 'daily', start: '2026-12-01', great: 480, good: 420 });
    check('a bedtime counts on the evening it was entered for', [G.dayResult(data, bed, '2026-12-29', TODAY).rating, G.dayResult(data, bed, '2026-12-30', TODAY).rating], ['good', null]);
    check('hours are not logged until the wake time is in', G.dayResult(data, hours, '2026-12-30', TODAY).value, null);
    run(data, C.setSleep(data.entries, '2026-12-30', { wake: '06:45' }));
    check('hours count toward the day you wake up', [G.dayResult(data, hours, '2026-12-30', TODAY).rating, G.dayResult(data, hours, '2026-12-29', TODAY).rating], ['good', null]);
  });

  group('Changing goals', (check) => {
    const data = fresh(), g = count(data);
    for (const d of ['2026-12-20', '2026-12-29', '2026-12-30']) zyn(data, d, 7);
    const ratings = () => ['2026-12-20', '2026-12-29', '2026-12-30'].map((d) => G.dayResult(data, g, d, '2026-12-31').rating);
    check('no rating before the first cutoffs began', ratings(), [null, 'good', 'good']);
    const original = JSON.stringify([...data.cutoffs.values()][0]);
    const changed = run(data, G.addVersions(data, g.id, [{ start: '2026-12-30', great: 4, good: 6 }], ''));
    check('the last day of old cutoffs and first day of new ones', ratings(), [null, 'good', 'bad']);
    check('the old version is kept as it was', JSON.stringify([...data.cutoffs.values()][0]), original);
    run(data, G.addVersions(data, g.id, [{ start: '2026-12-30', great: 5, good: 7 }], ''));
    check('two changes on one day: the later one counts', ratings()[2], 'good');
    check('both are still saved', data.cutoffs.size, 3);
    C.applyTo(data, C.reverse(changed));
    check('undo removes only its own version', data.cutoffs.size, 2);
  });

  group('Scheduled steps', (check) => {
    const data = fresh(), g = count(data);
    const starts = () => G.upcoming(data, g, TODAY).map((c) => c.start);
    run(data, G.addVersions(data, g.id, [{ start: '2027-01-13', great: 5, good: 7 }, { start: '2027-01-27', great: 4, good: 6 }], ''));
    const push = run(data, G.pushBack(data, g, 7, TODAY));
    check('pushing back 7 days moves every remaining step', starts(), ['2027-01-20', '2027-02-03']);
    check('the old date keeps the earlier cutoffs', G.cutoffOn(data, g, '2027-01-19').great, 6);
    check('the new date starts the step', G.cutoffOn(data, g, '2027-01-20').great, 5);
    C.applyTo(data, C.reverse(push));
    check('undo puts the dates back', starts(), ['2027-01-13', '2027-01-27']);
    const later = G.pushBack(data, g, 7, '2027-01-13');
    check('a step that starts today has begun, so it stays', later.edits.map((e) => e.after.start), ['2027-02-03']);
    check('a step that has begun cannot be removed', G.removeStep(data, G.upcoming(data, g, TODAY)[0].id, '2027-01-13'), null);
  });

  group('Weekly goals', (check) => {
    const data = fresh(), g = count(data, { period: 'weekly', start: '2026-12-21', great: 10, good: 14 });
    zyn(data, '2026-12-28', 5); zyn(data, '2026-12-30', 6);
    let w = G.weekResult(data, g, '2026-12-28', TODAY);
    check('Zyn uses the total', [w.value, w.rating, w.logged], [11, 'good', 2]);
    check('single days get no rating', w.days.every((d) => d.rating === null), true);
    check('the week through Tuesday', G.weekResult(data, g, '2026-12-28', TODAY, '2026-12-29').value, 5);
    run(data, G.addVersions(data, g.id, [{ start: '2026-12-30', great: 3, good: 4 }], ''));
    check('a midweek change waits for next week', [G.weekResult(data, g, '2026-12-28', TODAY).rating, G.cutoffOn(data, g, '2027-01-04').great], ['good', 3]);
    check('and says when it begins', [G.effectiveStart(g, '2026-12-30'), G.effectiveStart(g, '2027-01-04')], ['2027-01-04', '2027-01-04']);
    check('a week with nothing logged has no rating', G.weekResult(data, g, '2026-12-21', TODAY).rating, null);
    const bed = goal(data, { metric: 'bed', period: 'weekly', start: '2026-12-21', great: 1410, good: 1440 });
    run(data, C.setSleep(data.entries, '2026-12-29', { bed: '23:30' }));
    run(data, C.setSleep(data.entries, '2026-12-30', { bed: '00:30' }));
    w = G.weekResult(data, bed, '2026-12-28', TODAY);
    check('the average of 11:30 p.m. and 12:30 a.m. is midnight', [G.METRICS.bed.format(w.value), w.rating], ['12:00 a.m.', 'good']);
  });

  group('Prayer', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'prayer', period: 'daily', start: '2026-12-21', great: 3, good: 2 });
    const answer = (day, answers) => run(data, C.setChecks(data.entries, 'prayer', day, answers, ''));
    const at = (day) => { const r = G.dayResult(data, g, day, TODAY); return [r.value, r.rating]; };
    check('nothing answered is not logged', at('2026-12-28'), [null, null]);
    answer('2026-12-28', { morning: false, evening: false, examen: false });
    check('three times No is a real zero', at('2026-12-28'), [0, 'bad']);
    answer('2026-12-29', { morning: true }); answer('2026-12-29', { examen: true });
    check('two Yes and one unanswered is 2 of 3', at('2026-12-29'), [2, 'good']);
    answer('2026-12-29', { morning: null }); answer('2026-12-29', { examen: null });
    check('clearing every answer makes the day not logged again', at('2026-12-29'), [null, null]);
    check('a goal above 3 a day is refused, but not above 3 a week', [G.cutoffProblem('prayer', 4, 3) !== '', G.cutoffProblem('prayer', 18, 14, 'weekly')], [true, '']);
  });

  group('Alcohol', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'drinks', period: 'daily', start: '2026-12-21', great: 0, good: 2 });
    const at = (day) => { const r = G.dayResult(data, g, day, TODAY); return [r.value, r.rating]; };
    check('a blank day is not logged', at('2026-12-28'), [null, null]);
    run(data, C.setNone(data.entries, 'alcohol', '2026-12-28', true));
    check('"None today" is a real zero', at('2026-12-28'), [0, 'great']);
    run(data, C.tapNow(data.entries, 'alcohol', D.moment('2026-12-29', '01:30')));
    check('a drink at 1:30 a.m. counts the day before and replaces the zero', at('2026-12-28'), [1, 'good']);
    run(data, C.tapNow(data.entries, 'zyn', D.moment('2026-12-28', '20:00'), 3));
    check('Zyn and drinks are counted apart', at('2026-12-28'), [1, 'good']);
  });

  group('Weight', (check) => {
    const data = fresh();
    const weigh = (day, pounds) => run(data, C.setWeight(data.entries, day, pounds));
    weigh('2026-12-22', 183); weigh('2026-12-24', 184); weigh('2026-12-28', 181);
    check("last week's average", weekAverage(data.entries, '2026-12-21'), { count: 2, value: 183.5 });
    check('a second weigh-in on one day replaces the first', [weigh('2026-12-28', 180.6) && weekAverage(data.entries, '2026-12-28')], [{ count: 1, value: 180.6 }]);
    const g = goal(data, { metric: 'weight', period: 'weekly', start: '2026-12-21', better: 'range', great: [178, 182], good: [176, 184] });
    const week = (monday) => { const w = G.weekResult(data, g, monday, TODAY); return [w.value, w.rating]; };
    check('the week is rated on its average, even with one weigh-in', [week('2026-12-21'), week('2026-12-28')], [[183.5, 'good'], [180.6, 'great']]);
    check('a single weigh-in is never rated', G.weekResult(data, g, '2026-12-21', TODAY).days.every((d) => d.rating === null), true);
    check('a week with no weigh-ins is not rated', week('2026-12-14'), [null, null]);
    const range = { great: [178, 182], good: [176, 184] };
    check('range edges', [175.9, 176, 177.9, 178, 182, 182.1, 184, 184.1].map((v) => G.rate('range', v, range)), ['bad', 'good', 'good', 'great', 'great', 'good', 'good', 'bad']);
    run(data, G.addVersions(data, g.id, [{ start: '2026-12-28', better: 'lower', great: 175, good: 180 }], ''));
    check('changing direction leaves earlier weeks alone', [week('2026-12-21')[1], week('2026-12-28')[1]], ['good', 'bad']);
    check('Good must contain Great', [G.cutoffProblem('weight', [178, 182], [179, 184], 'weekly', 'range') !== '', G.cutoffProblem('weight', [178, 182], [176, 184], 'weekly', 'range')], [true, '']);
    check('averages are rated as shown: 182.04 shows as 182.0', (() => {
      const d = fresh(), h = goal(d, { metric: 'weight', period: 'weekly', start: '2026-12-21', better: 'range', great: [178, 182], good: [176, 184] });
      ['21', '22', '23', '24'].forEach((n, i) => run(d, C.setWeight(d.entries, `2026-12-${n}`, i ? 182 : 182.1)));
      return G.weekResult(d, h, '2026-12-21', TODAY).rating;
    })(), 'great');
  });

  group('Steps', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'steps', period: 'daily', start: '2026-12-21', great: 10000, good: 7000 });
    const at = (day) => { const r = G.dayResult(data, g, day, TODAY); return [r.value, r.rating]; };
    run(data, C.setSteps(data.entries, '2026-12-28', 7000)); run(data, C.setSteps(data.entries, '2026-12-28', 10000));
    run(data, C.setSteps(data.entries, '2026-12-29', 0));
    check('a new number replaces the old one, 0 is real, blank is not logged', [at('2026-12-28'), at('2026-12-29'), at(TODAY)], [[10000, 'great'], [0, 'bad'], [null, null]]);
    run(data, C.saveExercise(data.entries, { day: '2026-12-29', kind: 'Run', minutes: 30 }));
    check('workouts do not change steps', at('2026-12-29'), [0, 'bad']);
  });

  group('Supplements', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'supplements', period: 'daily', start: '2026-12-21', great: 2, good: 1 });
    const answer = (day, answers) => run(data, C.setChecks(data.entries, 'supplements', day, answers, ''));
    const at = (day) => { const r = G.dayResult(data, g, day, TODAY); return [r.value, r.rating]; };
    run(data, C.setChecks(data.entries, 'prayer', '2026-12-28', { morning: true }, ''));
    check('prayer does not count as supplements', at('2026-12-28'), [null, null]);
    answer('2026-12-28', { morning: true });
    check('morning alone is one', at('2026-12-28'), [1, 'good']);
    answer('2026-12-28', { evening: true });
    check('both are two', at('2026-12-28'), [2, 'great']);
    answer('2026-12-29', { morning: false, evening: false });
    check('none is a real zero', at('2026-12-29'), [0, 'bad']);
    answer('2026-12-29', { morning: null, evening: null });
    check('clearing both answers leaves nothing logged', at('2026-12-29'), [null, null]);
    check('a goal above 2 a day is refused', G.cutoffProblem('supplements', 3, 1) !== '', true);
    run(data, C.setSupplementList(data, 'Vitamin D', ''));
    check('the list is saved, and saving it unchanged does nothing', [data.meta.get('supplementList').morning, C.setSupplementList(data, 'Vitamin D', '')], ['Vitamin D', null]);
    run(data, C.setSupplementList(data, '', ''));
    check('two blanks remove it', data.meta.size, 0);
  });

  group('Strength and cardio', (check) => {
    const data = fresh();
    const add = (day, kind, effort, minutes = 30) => run(data, C.saveExercise(data.entries, { day, kind, minutes, effort }));
    const g = goal(data, { metric: 'strength', period: 'weekly', start: '2026-12-21', great: 3, good: 2 });
    const week = () => { const w = G.weekResult(data, g, '2026-12-21', '2026-12-30'); return [w.value, w.rating, w.logged]; };
    const on = (day) => { const r = G.dayResult(data, g, day, '2026-12-30'); return [r.value, r.other, r.rating]; };
    check('nothing logged is not a zero', week(), [null, null, 0]);
    add('2026-12-21', 'Weights', 'strength'); add('2026-12-22', 'Run', 'cardio');
    check('cardio is logged but adds no strength session', week(), [1, 'bad', 2]);
    run(data, C.setNone(data.entries, 'exercise', '2026-12-23', true));
    check('a rest day is a real zero and never rated', on('2026-12-23'), [0, null, null]);
    add('2026-12-24', 'Weights', 'strength');
    check('two sessions are good', week(), [2, 'good', 4]);
    add('2026-12-24', 'Kettlebell', 'strength');
    check('two in one day are two sessions', week(), [3, 'great', 4]);
    add('2026-12-25', 'Weights');
    check('an older workout with no mark is pointed out, not counted', [on('2026-12-25'), week()], [[null, '1 workout not marked', null], [3, 'great', 4]]);
    const minutes = goal(data, { metric: 'exercise', period: 'weekly', start: '2026-12-21', great: 300, good: 180 });
    check('every kind still counts toward workout time', G.weekResult(data, minutes, '2026-12-21', '2026-12-30').value, 150);
    check('the split adds up', C.workoutSplit(data.entries, ['2026-12-21', '2026-12-22', '2026-12-25']), { strength: { count: 1, minutes: 30 }, cardio: { count: 1, minutes: 30 }, unmarked: { count: 1, minutes: 30 } });
    check('usual marks', ['weights ', 'Run', 'Yoga', 'constructor'].map((k) => C.suggestEffort(data.entries, k)), ['strength', 'cardio', null, null]);
    add('2026-12-26', 'Yoga', 'other');
    check('a new type remembers its mark', C.suggestEffort(data.entries, 'yoga'), 'other');
  });

  group('Workout', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'exercise', period: 'daily', start: '2026-12-21', great: 30, good: 15 });
    const at = (day) => { const r = G.dayResult(data, g, day, TODAY); return [r.value, r.rating]; };
    run(data, C.setNone(data.entries, 'exercise', '2026-12-29', true));
    check('"None today" is a real zero and a blank is not', [at('2026-12-29'), at('2026-12-28')], [[0, 'bad'], [null, null]]);
    run(data, C.saveExercise(data.entries, { day: '2026-12-29', kind: 'Walk', minutes: 20 }));
    run(data, C.saveExercise(data.entries, { day: '2026-12-29', kind: 'Weights', minutes: 15 }));
    check('two sessions add up and replace the zero', [at('2026-12-29'), data.entries.has(C.noneId('exercise', '2026-12-29'))], [[35, 'great'], false]);
  });

  group('Reading', (check) => {
    const data = fresh();
    const g = goal(data, { metric: 'reading', period: 'daily', start: '2026-12-21', great: 30, good: 15 });
    const read = (day, via, minutes, pages) => run(data, C.saveReading(data.entries, { day, via, minutes, pages }));
    const all = () => JSON.stringify([[...data.books], [...data.meta], [...data.entries]]);
    read('2026-12-28', 'audio', 20, null); read('2026-12-28', 'print', 15, 8);
    check('audiobook and hardcover minutes add up', G.dayResult(data, g, '2026-12-28', TODAY).value, 35);
    check('logging needs no book', data.books.size, 0);
    read('2026-12-29', 'print', null, 12);
    const r = G.dayResult(data, g, '2026-12-29', TODAY);
    check('a day with only pages is shown but not rated', [r.value, r.other, r.rating], [null, '12 pages', null]);
    check('and is left out of the score', G.weekResult(data, g, '2026-12-28', TODAY).logged, 1);
    run(data, C.finishBook(data, 'Book One', '2026-12-29'));
    check('finishing adds the title and date', [...data.books.values()].map((b) => [b.title, b.finished]), [['Book One', '2026-12-29']]);
    run(data, C.finishBook(data, 'Book One', TODAY));
    check('reading it again later is a second finish', data.books.size, 2);

    // Records exactly as the previous version saved them.
    data.books.set('b9', { id: 'b9', title: 'Old Book', finished: null });
    data.meta.set('currentBook', { id: 'currentBook', value: 'b9' });
    data.entries.set('r9', { id: 'r9', type: 'reading', day: '2026-12-27', at: 5, book: 'b9', minutes: 30, pages: null });
    check('older reading still counts', G.dayResult(data, g, '2026-12-27', TODAY).rating, 'great');
    const before = all();
    const done = run(data, C.finishBook(data, 'old book', TODAY));
    check('a book already being tracked is finished, not added twice', [data.books.size, data.books.get('b9').finished, data.meta.size], [3, TODAY, 0]);
    C.applyTo(data, C.reverse(done));
    check('undo puts it back', all(), before);
    run(data, C.saveReading(data.entries, { id: 'r9', day: '2026-12-27', via: 'audio', minutes: 25, pages: null }));
    check('editing older reading keeps its book', [data.entries.get('r9').book, data.entries.get('r9').via], ['b9', 'audio']);
    const kept = all(), gone = run(data, C.removeBook(data, 'b9'));
    check('removing a book keeps the reading', [data.entries.get('r9').minutes, 'book' in data.entries.get('r9'), data.meta.size], [25, false, 0]);
    C.applyTo(data, C.reverse(gone));
    check('undo brings the book back', all().length, kept.length);
  });

  group('Dashboard', (check) => {
    const data = fresh();
    count(data);
    goal(data, { metric: 'steps', period: 'daily', start: '2026-12-29', great: 10000, good: 7000 });
    goal(data, { metric: 'reading', period: 'daily', start: '2026-12-21', great: 30, good: 15 });
    goal(data, { metric: 'zynMg', period: 'weekly', start: '2026-12-21', great: 10, good: 20 });
    zyn(data, '2026-12-28', 5); zyn(data, '2026-12-29', 9); zyn(data, TODAY, 7);
    run(data, C.setSteps(data.entries, '2026-12-29', 12000));
    run(data, C.saveReading(data.entries, { day: '2026-12-29', via: 'print', minutes: null, pages: 9 }));
    check('a day counts only the daily goals in effect then', G.dayTally(data, '2026-12-28', TODAY), { great: 1, good: 0, bad: 0, unrated: 0, blank: 1 });
    check('pages only is logged without a rating', G.dayTally(data, '2026-12-29', TODAY), { great: 1, good: 0, bad: 1, unrated: 1, blank: 0 });
    check('today counts what is still to log', G.dayTally(data, TODAY, TODAY), { great: 0, good: 1, bad: 0, unrated: 0, blank: 2 });
    const w = G.weekTally(data, '2026-12-28', TODAY);
    check("the week adds up, without counting today's blanks as gaps", w.daily, { great: 2, good: 1, bad: 1, unrated: 1, blank: 1 });
    check('on target is Good or better out of rated', G.onTarget(w.daily), { hit: 3, of: 4 });
    check('weekly goals are counted apart', w.weekly, { great: 0, good: 0, bad: 1, unrated: 0, blank: 0 });
    check('later days are empty', w.days.map((d) => d.future), [false, false, false, true, true, true, true]);
    check('a week with nothing logged has no score', G.onTarget(G.weekTally(data, '2026-12-21', TODAY).daily), { hit: 0, of: 0 });
  });

  group('Day-by-day chart', (check) => {
    const data = fresh();
    const daily = goal(data, { metric: 'zynMg', period: 'daily', start: '2026-12-21', great: 6, good: 12 });
    run(data, G.addVersions(data, daily.id, [{ start: '2026-12-29', great: 3, good: 6 }], 'x'));
    const total = goal(data, { metric: 'zynMg', period: 'weekly', start: '2026-12-21', great: 10, good: 20 });
    const weight = goal(data, { metric: 'weight', period: 'weekly', start: '2026-12-21', great: 180, good: 182, better: 'lower' });
    zyn(data, '2026-12-27', 9); zyn(data, '2026-12-28', 5); zyn(data, TODAY, 7);
    run(data, C.setWeight(data.entries, '2026-12-28', 184)); run(data, C.setWeight(data.entries, TODAY, 180));
    const of = (g, key) => G.trend(data, g, 4, TODAY).map((p) => p[key]);
    check('one point per day, ending today', of(daily, 'day'), ['2026-12-27', '2026-12-28', '2026-12-29', TODAY]);
    check('days not logged stay empty', of(daily, 'value'), [9, 5, null, 7]);
    check('each day keeps the cutoffs in effect then', of(daily, 'cutoff').map((c) => c.great), [6, 6, 3, 3]);
    check('each day is rated by those cutoffs', of(daily, 'rating'), ['good', 'great', null, 'bad']);
    check('a weekly total builds up and starts over on Monday', of(total, 'value'), [9, 5, null, 12]);
    check('a weekly total is rated as it stood', of(total, 'rating'), ['great', 'great', null, 'good']);
    check('weight follows the average so far', of(weight, 'value'), [null, 184, null, 182]);
    check('single weigh-ins are kept apart, without a rating', of(weight, 'raw'), [null, 184, null, 180]);
  });

  group('No longer offered', (check) => {
    const data = fresh();
    data.goals.set('old', { id: 'old', metric: 'zynCount', period: 'daily', end: null });
    check('an old Zyn count goal is kept but not shown', [data.goals.size, G.sortedGoals(data).length], [1, 0]);
  });

  group('Ending a goal', (check) => {
    const data = fresh(), g = count(data);
    zyn(data, '2026-12-29', 7); zyn(data, '2026-12-30', 7);
    run(data, G.setEnd(data, g.id, '2026-12-29'));
    const ended = data.goals.get(g.id);
    check('its last day is still rated and later days are not', ['2026-12-29', '2026-12-30'].map((d) => G.dayResult(data, ended, d, TODAY).rating), ['good', null]);
  });
}
