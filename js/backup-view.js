// The Backup window: save everything to a file, or bring it back from one.
import * as D from './dates.js';
import * as B from './backup.js';

const $ = (id) => document.getElementById(id);
const count = (n, one, many = `${one}s`) => `${n.toLocaleString('en-US')} ${n === 1 ? one : many}`;
const long = { month: 'long', day: 'numeric', year: 'numeric' };

export function createBackupView({ getData, settle, saveSetting, replace }) {
  let waiting = null; // a checked backup that has not been brought in yet

  function say(message, isError = false) {
    $('backup-error').textContent = isError ? message : '';
    $('backup-note').textContent = isError ? '' : message;
  }
  function show() {
    const last = getData().meta.get('lastBackup')?.value;
    $('backup-last').textContent = last ? `Last backup: ${D.formatDay(last, long)}.` : 'No backup from this phone yet.';
    $('backup-check').hidden = !waiting;
    if (!waiting) return;
    const { goalsOnly } = waiting;
    $('backup-ask').textContent = goalsOnly ? 'Load these goals?' : 'Replace everything with this backup?';
    $('backup-warn').textContent = goalsOnly ? 'Everything you have logged stays. Goals already in the app are replaced. You can undo it until you close the app.'
      : 'This removes what is in the app now. You can undo it until you close the app.';
    $('backup-replace').textContent = goalsOnly ? 'Load goals' : 'Replace';
    const { days, first, last: end, goals, books } = B.describe(waiting.data);
    $('backup-found').textContent = goalsOnly ? `This file holds ${count(goals, 'goal')} with their scheduled steps, and nothing else.` : `${waiting.made ? `Made ${D.formatDay(D.calendarDay(waiting.made), long)}. ` : ''}It holds ${count(days, 'day')} of entries${
      first ? ` (${D.formatDay(first, long)}${end === first ? '' : ` to ${D.formatDay(end, long)}`})` : ''}, ${count(goals, 'goal')} and ${count(books, 'book')}.`;
  }

  async function exportFile() {
    await settle();
    const today = D.calendarDay(new Date());
    const file = new File([B.writeBackup(getData())], `tracker-backup-${today}.json`, { type: 'application/json' });
    try {
      // iPhone: the share sheet offers "Save to Files". Elsewhere: an ordinary download.
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else {
        const link = Object.assign(document.createElement('a'), { href: URL.createObjectURL(file), download: file.name });
        link.click();
        setTimeout(() => URL.revokeObjectURL(link.href), 60000);
      }
    } catch (error) {
      if (error.name === 'AbortError') say('Backup not saved.');
      else say('The backup could not be saved. Please try again.', true);
      return;
    }
    await saveSetting('lastBackup', today);
    say(`Backup made: ${file.name}`);
    show();
  }

  async function readFile() {
    const [file] = $('backup-file').files;
    $('backup-file').value = ''; // so the same file can be picked again
    if (!file) return;
    waiting = null;
    say('');
    try { waiting = B.readBackup(await file.text()); } catch (error) { say(error.message, true); }
    show();
    if (waiting) $('backup-replace').scrollIntoView({ block: 'nearest' });
  }

  $('backup-open').addEventListener('click', () => { waiting = null; say(''); show(); $('backup-dialog').showModal(); });
  $('backup-close').addEventListener('click', () => $('backup-dialog').close());
  $('backup-export').addEventListener('click', exportFile);
  $('backup-import').addEventListener('click', () => $('backup-file').click());
  $('backup-file').addEventListener('change', readFile);
  $('backup-cancel').addEventListener('click', () => { waiting = null; show(); });
  $('backup-replace').addEventListener('click', async () => {
    const { data, goalsOnly } = waiting;
    waiting = null;
    await settle();
    await replace(() => B.restore(getData(), data, goalsOnly));
    $('backup-dialog').close();
  });
}
