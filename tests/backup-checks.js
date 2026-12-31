import * as C from '../js/changes.js';
import * as G from '../js/goals.js';
import * as B from '../js/backup.js';

const empty = () => Object.fromEntries(B.STORES.map((s) => [s, new Map()]));
const run = (data, change) => { C.applyTo(data, change); return change; };
const plain = (data) => B.STORES.map((s) => [...data[s].values()]);

/** One of every kind of record. All numbers are made up. */
function full() {
  const d = empty(), e = d.entries, day = '2026-12-29', today = '2026-12-30';
  run(d, C.setSleep(e, day, { bed: '23:15', wake: '06:45' })); run(d, C.setSleep(e, today, { bed: '00:30' }));
  run(d, C.tapAt(e, 'zyn', day, '01:30', 1.5)); run(d, C.tapAt(e, 'alcohol', day, '20:00')); run(d, C.setNone(e, 'alcohol', today, true));
  run(d, C.setChecks(e, 'prayer', day, { morning: true, evening: false }, 'x')); run(d, C.setChecks(e, 'supplements', day, { morning: true }, 'x')); run(d, C.setSupplementList(d, 'Vitamin D <b>&"', '')); run(d, C.setSteps(e, day, 0)); run(d, C.setWeight(e, day, 180.4));
  run(d, C.saveExercise(e, { day, kind: 'Walk <b>&"', minutes: 20 }));
  run(d, C.saveExercise(e, { day, kind: 'Weights', minutes: 30, effort: 'strength' }));
  run(d, C.saveReading(e, { day, via: 'print', minutes: null, pages: 9 })); run(d, C.saveReading(e, { day: today, via: 'audio', minutes: 5, pages: null }));
  run(d, C.finishBook(d, 'Book “one” é 📖', day));
  // As the previous version saved them: reading tied to a current book.
  d.books.set('b2', { id: 'b2', title: 'Two', finished: null }); d.meta.set('currentBook', { id: 'currentBook', value: 'b2' });
  e.set('r2', { id: 'r2', type: 'reading', day, at: 5, book: 'b2', minutes: 5, pages: null });
  const goal = (g) => run(d, G.addGoal(d, g)).edits[0].id;
  goal({ metric: 'bed', period: 'daily', start: day, great: 1350, good: 1470 });
  goal({ metric: 'weight', period: 'weekly', start: day, great: [178, 182], good: [176, 184], better: 'range' });
  const zyn = goal({ metric: 'zynMg', period: 'daily', start: day, great: 6, good: 12 });
  run(d, G.addVersions(d, zyn, [{ start: '2027-01-10', great: 3, good: 6 }], 'x')); run(d, G.setEnd(d, zyn, '2027-03-01'));
  d.meta.set('zynStrength', { id: 'zynStrength', value: 3 });
  return d;
}

export function backupChecks(group) {
  const refused = (file) => { try { B.readBackup(file); return 'accepted'; } catch (e) { return e.message.split('.')[0].split(',')[0]; } };
  const altered = (fn) => { const b = JSON.parse(B.writeBackup(full())); fn(b.data, b); return refused(JSON.stringify(b)); };
  const DAMAGED = 'This backup file looks damaged', OTHER = 'That is not a backup from this app';

  group('Backup', (check) => {
    const data = full(), read = B.readBackup(B.writeBackup(data)).data;
    check('exporting then importing gives back exactly the same data', plain(read), plain(data));
    check('an empty app can be backed up too', plain(B.readBackup(B.writeBackup(empty())).data), [[], [], [], [], []]);
    data.meta.set('lastBackup', { id: 'lastBackup', value: '2026-12-30' });
    check('the date of the last backup stays with the phone', B.readBackup(B.writeBackup(data)).data.meta.has('lastBackup'), false);

    const phone = full(), before = plain(phone).map((l) => l.map((r) => JSON.stringify(r)).sort());
    phone.meta.set('lastBackup', { id: 'lastBackup', value: '2026-12-30' });
    const change = B.restore(phone, read);
    C.applyTo(phone, change);
    check('restoring replaces everything', B.STORES.slice(0, 4).map((s) => [...phone[s].keys()].sort()), B.STORES.slice(0, 4).map((s) => [...read[s].keys()].sort()));
    check('restoring keeps the last backup date', phone.meta.has('lastBackup'), true);
    C.applyTo(phone, C.reverse(change)); phone.meta.delete('lastBackup');
    check('restoring can be undone completely', plain(phone).map((l) => l.map((r) => JSON.stringify(r)).sort()), before);
    check('restoring the same data changes nothing', B.restore(read, B.readBackup(B.writeBackup(read)).data), null);
  });

  group('Loading goals only', (check) => {
    const phone = full(), before = B.STORES.map((s) => JSON.stringify([...phone[s]]));
    const file = empty();
    C.applyTo(file, G.addGoal(file, { metric: 'steps', period: 'daily', start: '2027-01-04', great: 9, good: 5 }));
    const got = B.readBackup(B.writeGoals(file));
    check('it is recognized', [got.goalsOnly, B.readBackup(B.writeBackup(full())).goalsOnly], [true, false]);
    const change = B.restore(phone, got.data, got.goalsOnly);
    C.applyTo(phone, change);
    check('goals and cutoffs are replaced', [phone.goals.size, phone.cutoffs.size], [1, 1]);
    check('entries, books and settings are untouched', ['entries', 'books', 'meta'].map((s) => JSON.stringify([...phone[s]]) === before[B.STORES.indexOf(s)]), [true, true, true]);
    check('an older app would refuse it', JSON.parse(B.writeGoals(file)).format !== 1, true);
  });

  group('Files that are refused', (check) => {
    check('something else entirely', refused('hello'), OTHER);
    check("another app's file", refused('{"data":{}}'), OTHER);
    check('nothing at all', refused('null'), OTHER);
    check('cut short', refused(B.writeBackup(full()).slice(0, -40)), OTHER);
    check('a later format', altered((d, b) => { b.format = 3; }), 'This backup was made by a newer version of the app');
    check('a missing section', altered((d) => { delete d.goals; }), DAMAGED);
    check('a date that does not exist', altered((d) => { d.books[0].finished = '2026-02-30'; }), DAMAGED);
    check('a time that does not exist', altered((d) => { d.entries[0].wake = '25:00'; }), DAMAGED);
    check('page code hidden in an id', altered((d) => { d.books[0].id = '"><img src=x>'; }), DAMAGED);
    check('an unknown kind of entry', altered((d) => { d.entries[0].type = 'constructor'; }), DAMAGED);
    check('an unknown goal', altered((d) => { d.goals[0].metric = 'constructor'; }), DAMAGED);
    check('the same record twice', altered((d) => { d.goals.push(d.goals[0]); }), DAMAGED);
    check('reading without its book', altered((d) => { d.books = []; d.meta = []; }), DAMAGED);
    check('cutoffs without their goal', altered((d) => { d.goals = []; }), DAMAGED);
    check('text where a number belongs', altered((d) => { d.cutoffs[0].great = '5'; }), DAMAGED);
  });
}
