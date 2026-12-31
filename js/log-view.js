// The Steps, Workout and Reading cards on the Today tab, and the forms they open.
import * as D from './dates.js';
import * as C from './changes.js';

const $ = (id) => document.getElementById(id);
/** Titles and exercise types are typed by hand, so they are always escaped before going into the page. */
export const esc = (text) => String(text).replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const FIRST_KINDS = ['Weights', 'Run', 'Bike'];
const pagesText = (n) => `${n} ${n === 1 ? 'page' : 'pages'}`;

export function createLogView({ getData, day, today, change, total, setHtml }) {
  let submit = null;
  let remove = null;
  let effort = null, effortChosen = false;
  let via = null;

  // ---------- cards ----------

  function noneButton(type, live, none, any) {
    $(`${type}-none`).textContent = live ? 'None today' : 'None this day';
    $(`${type}-none`).setAttribute('aria-pressed', String(none));
    $(`${type}-none`).disabled = any;
  }

  const amount = (minutes, pages) => [minutes ? D.formatDuration(minutes) : '', pages ? pagesText(pages) : ''].filter(Boolean).join(' · ');

  function render(live) {
    const data = getData();
    const steps = data.entries.get(C.stepsId(day()))?.steps;
    total($('steps-total'), steps === undefined ? null : steps.toLocaleString('en-US'));
    if (document.activeElement !== $('steps')) {
      $('steps').value = steps ?? '';
      $('steps').dataset.day = day();
    }

    const ex = C.daySummary(data.entries, 'exercise', day());
    total($('exercise-total'), !ex.logged ? null : ex.none ? '0' : D.formatDuration(ex.taps.reduce((n, t) => n + t.minutes, 0)));
    noneButton('exercise', live, ex.none, ex.count > 0);
    setHtml($('exercise-list'), ex.taps.map((t) => `<li><button data-id="${t.id}"><span>${esc(t.kind)}<small>${C.EFFORTS[t.effort] ?? 'Not marked'}</small></span><small>${D.formatDuration(t.minutes)} · Edit</small></button></li>`).join(''));

    const monday = D.weekStart(day());
    const split = C.workoutSplit(data.entries, [0, 1, 2, 3, 4, 5, 6].map((i) => D.addDays(monday, i)));
    const parts = Object.entries({ ...C.EFFORTS, unmarked: 'Not marked' }).filter(([k]) => split[k]).map(([k, name]) => `${name} ${split[k].count} (${D.formatDuration(split[k].minutes)})`);
    $('exercise-week').hidden = !parts.length;
    $('exercise-week').textContent = `${monday === D.weekStart(today()) ? 'This week' : 'That week'}: ${parts.join(', ')}`;

    const read = C.readingOn(data.entries, day());
    total($('reading-total'), read.none ? '0' : read.sessions.length ? amount(read.minutes, read.pages) : null);
    noneButton('reading', live, read.none, read.sessions.length > 0);
    setHtml($('reading-list'), read.sessions.map((t) => `<li><button data-id="${t.id}"><span>${C.FORMATS[t.via] ?? 'Reading'}${t.book ? `<small>${esc(data.books.get(t.book)?.title ?? '')}</small>` : ''}</span><small>${amount(t.minutes, t.pages)} · Edit</small></button></li>`).join(''));

    const finished = [...data.books.values()].filter((b) => b.finished).sort((a, b) => (a.finished < b.finished ? 1 : -1));
    $('finished').hidden = !finished.length;
    $('finished-count').textContent = `Finished books (${finished.length})`;
    setHtml($('finished-list'), finished.map((b) => `<li><button data-id="${b.id}"><span>${esc(b.title)}<small>Finished ${D.formatDay(b.finished, { month: 'short', day: 'numeric', year: 'numeric' })}</small></span><small>Edit</small></button></li>`).join(''));
  }

  // ---------- forms ----------

  function openForm({ title, body, save = 'Save', removeLabel, onRemove, onSave }) {
    $('log-form').innerHTML = `<h2 id="log-title">${title}</h2>${body}
      <p id="log-error" class="error" role="alert"></p>
      <div class="actions"><button type="submit" class="primary">${save}</button><button type="button" data-do="cancel">Cancel</button></div>
      ${removeLabel ? `<button type="button" class="link" data-do="remove">${removeLabel}</button>` : ''}`;
    submit = onSave;
    remove = onRemove;
    $('log-dialog').showModal();
  }
  const box = (label, id, value, attrs = '') => `<label>${label} <input id="${id}" type="text" autocomplete="off" value="${esc(value ?? '')}" ${attrs}></label>`;
  const suggest = (into, options) => `<div class="suggest">${options.map((o) => `<button type="button" data-do="pick" data-into="${into}" data-value="${esc(o)}">${esc(o)}</button>`).join('')}</div>`;
  /** A whole number of 1 or more, null when blank, or NaN when it cannot be used. */
  const whole = (id, most) => {
    const text = $(id).value.trim();
    if (!text) return null;
    const n = Number(text);
    return Number.isInteger(n) && n > 0 && n <= most ? n : NaN;
  };
  const counts = (d) => `<p class="note">Counts toward ${D.formatDay(d)}.</p>`;

  function showEffort(value) {
    effort = value;
    for (const b of $('log-form').querySelectorAll('[data-effort]')) b.setAttribute('aria-pressed', String(b.dataset.effort === value));
  }
  /** Fills in Strength or Cardio from the type, until you choose one yourself. */
  function guessEffort() {
    if (!effortChosen && $('log-kind')) showEffort(C.suggestEffort(getData().entries, $('log-kind').value));
  }

  function exerciseForm(id) {
    const { entries } = getData();
    const old = id && entries.get(id);
    const d = old ? old.day : day();
    const recent = [...entries.values()].filter((e) => e.type === 'exercise').sort((a, b) => b.at - a.at).map((e) => e.kind);
    openForm({
      title: old ? 'Edit workout' : 'Add a workout',
      body: `${suggest('log-kind', [...new Set([...recent, ...FIRST_KINDS])].slice(0, 5))}
        ${box('Type', 'log-kind', old?.kind, 'maxlength="60"')}
        <div class="switch three" role="group" aria-label="Strength or cardio">${Object.entries(C.EFFORTS).map(([k, name]) => `<button type="button" data-do="effort" data-effort="${k}" aria-pressed="false">${name}</button>`).join('')}</div>
        ${box('Minutes', 'log-minutes', old?.minutes, 'inputmode="numeric"')}${counts(d)}`,
      removeLabel: old && 'Remove this entry',
      onRemove: () => change(() => C.removeEntry(entries, id, 'Workout removed')),
      onSave: () => {
        const kind = $('log-kind').value.trim(), minutes = whole('log-minutes', 1440);
        if (!kind) return 'Enter a type, such as Weights.';
        if (!effort) return 'Choose Strength, Cardio or Other.';
        if (!minutes) return 'Enter whole minutes, such as 30.';
        change(() => C.saveExercise(getData().entries, { id, day: d, kind, minutes, effort }));
        return '';
      },
    });
    effortChosen = Boolean(old?.effort);
    if (effortChosen) showEffort(old.effort); else guessEffort();
  }

  function showVia(value) {
    via = value;
    for (const b of $('log-form').querySelectorAll('[data-do="via"]')) b.setAttribute('aria-pressed', String(b.dataset.value === value));
    $('log-pages-row').hidden = value === 'audio';
  }

  function readingForm(id) {
    const { entries } = getData();
    const old = id && entries.get(id);
    const d = old ? old.day : day();
    openForm({
      title: old ? 'Edit reading' : 'Add reading',
      body: `<div class="switch" role="group" aria-label="Audiobook or hardcover">${Object.entries(C.FORMATS).map(([k, name]) => `<button type="button" data-do="via" data-value="${k}" aria-pressed="false">${name}</button>`).join('')}</div>
        ${box('Minutes', 'log-minutes', old?.minutes, 'inputmode="numeric"')}
        <div id="log-pages-row">${box('Pages, if you like', 'log-pages', old?.pages, 'inputmode="numeric"')}
        <p class="note">Reading goals use minutes.</p></div>${counts(d)}`,
      removeLabel: old && 'Remove this entry',
      onRemove: () => change(() => C.removeEntry(getData().entries, id, 'Reading removed')),
      onSave: () => {
        const minutes = whole('log-minutes', 1440), pages = via === 'audio' ? null : whole('log-pages', 5000);
        if (!via) return 'Choose Audiobook or Hardcover.';
        if (Number.isNaN(minutes) || Number.isNaN(pages)) return 'Use whole numbers, such as 20.';
        if (!minutes && !pages) return via === 'audio' ? 'Enter minutes, such as 20.' : 'Enter minutes or pages.';
        change(() => C.saveReading(getData().entries, { id, day: d, via, minutes, pages }));
        return '';
      },
    });
    showVia(old ? old.via ?? null : C.lastFormat(entries));
  }

  /** Adds a finished book, or edits the one with this id. */
  function bookForm(id) {
    const data = getData(), book = id && data.books.get(id);
    openForm({
      title: book ? 'Edit book' : 'Finished a book',
      body: `${book ? '' : suggest('log-book', C.unfinished(data).map((b) => b.title))}
        ${box('Title', 'log-book', book?.title, 'maxlength="200"')}
        <label>Finished on <input id="log-finished" type="date" max="${today()}" value="${book?.finished ?? day()}"></label>`,
      removeLabel: book && 'Remove this book',
      onRemove: () => change(() => C.removeBook(getData(), id)),
      onSave: () => {
        const title = $('log-book').value.trim(), finished = $('log-finished').value;
        if (!title) return 'Enter the book title.';
        if (!finished) return 'Choose the date you finished it.';
        if (finished > today()) return 'That date has not happened yet.';
        change(() => (book ? C.saveBook(getData(), id, title, finished) : C.finishBook(getData(), title, finished)));
        return '';
      },
    });
  }

  function supplementsForm() {
    const list = getData().meta.get('supplementList');
    openForm({
      title: 'What I take',
      body: `${box('Morning', 'log-morning', list?.morning, 'maxlength="300"')}${box('Evening', 'log-evening', list?.evening, 'maxlength="300"')}
        <p class="note">Such as "Vitamin D, fish oil". This is a reminder on the card, and Yes means you took them all.</p>`,
      onSave: () => {
        const [morning, evening] = ['log-morning', 'log-evening'].map((k) => $(k).value.trim());
        change(() => C.setSupplementList(getData(), morning, evening));
        return '';
      },
    });
  }

  // ---------- taps ----------

  $('log-form').addEventListener('submit', (e) => {
    e.preventDefault();
    const message = submit();
    $('log-error').textContent = message;
    if (message) $('log-error').scrollIntoView({ block: 'nearest' });
    else $('log-dialog').close();
  });
  $('log-form').addEventListener('click', (e) => {
    const { do: act, into, value, effort: mark } = e.target.closest('[data-do]')?.dataset ?? {};
    if (act === 'pick') { $(into).value = value; guessEffort(); }
    if (act === 'via') showVia(value);
    if (act === 'effort') { effortChosen = true; showEffort(mark); }
    if (act === 'cancel') $('log-dialog').close();
    if (act === 'remove') { $('log-dialog').close(); remove(); }
  });

  $('log-form').addEventListener('input', (e) => { if (e.target.id === 'log-kind') guessEffort(); });

  /** Saves the steps box when you leave it, or when the app is put away. */
  function commit() {
    const d = $('steps').dataset.day, text = $('steps').value;
    if (d) change(() => C.setSteps(getData().entries, d, text === '' ? null : Number(text)));
  }
  $('steps').addEventListener('input', () => { $('steps').value = $('steps').value.replace(/\D/g, '').slice(0, 6); });
  $('steps').addEventListener('blur', commit);
  $('steps').addEventListener('keydown', (e) => { if (e.key === 'Enter') $('steps').blur(); });

  const forms = { exercise: exerciseForm, reading: readingForm };
  for (const type of Object.keys(forms)) {
    $(`${type}-add`).addEventListener('click', () => forms[type]());
    $(`${type}-list`).addEventListener('click', (e) => {
      const id = e.target.closest('button')?.dataset.id;
      if (id) forms[type](id);
    });
    $(`${type}-none`).addEventListener('click', () => {
      const d = day();
      change(() => C.setNone(getData().entries, type, d, !getData().entries.has(C.noneId(type, d))));
    });
  }
  $('supplements-edit').addEventListener('click', supplementsForm);
  $('finish-book').addEventListener('click', () => bookForm());
  $('finished-list').addEventListener('click', (e) => {
    const id = e.target.closest('button')?.dataset.id;
    if (id) bookForm(id);
  });

  return { render, commit };
}
