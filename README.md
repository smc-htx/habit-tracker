# Habit tracker

A small daily tracker that runs entirely in the phone's browser. There is no account and no server: everything you log stays on your device.

- `index.html`, `styles.css`: the page
- `fonts/`: Barlow, under the SIL Open Font License
- `js/dates.js`: day, week and sleep calculations
- `js/changes.js`: what each tap changes, and how undo reverses it
- `js/goals.js`: goals, cutoffs, ratings and scheduled steps
- `js/log-view.js`: the Steps, Workout and Reading cards
- `js/patterns.js`, `js/zyn-view.js`: the Zyn tab, by time of day
- `js/weight-view.js`: the Weight tab
- `js/goals-view.js`: the Goals tab
- `js/store.js`: saving on the device (IndexedDB)
- `js/backup.js`, `js/backup-view.js`: export and import
- `sw.js`, `js/updates.js`, `manifest.webmanifest`: offline use, updates and the home screen icon
- `js/app.js`: the screen
- `tests/`: automatic checks. Open `tests.html` in a browser, or run `npm test`.

Run `npm run release` before uploading a change. It gives `sw.js` a new version, which is how phones know to update.
