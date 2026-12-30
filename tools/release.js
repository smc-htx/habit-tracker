// Writes the app's file list and version into sw.js. Run `npm run release` before uploading a change.
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync, writeFileSync } from 'node:fs';

const root = new URL('../', import.meta.url);
const read = (file) => readFileSync(new URL(file, root));

export function stamped() {
  const list = (folder) => readdirSync(new URL(folder, root)).sort().map((f) => folder + f);
  const files = ['index.html', 'styles.css', 'manifest.webmanifest', ...list('fonts/').filter((f) => f.endsWith('.woff2')), ...list('icons/'), ...list('js/')];
  const old = read('sw.js').toString();
  const rules = old.replace(/^const VERSION = .*$/m, '').replace(/^const FILES = .*$/m, '');
  const hash = createHash('sha256').update(rules);
  for (const file of files) hash.update(`\0${file}\0`).update(read(file));
  const next = old.replace(/^const VERSION = .*$/m, `const VERSION = '${hash.digest('hex').slice(0, 12)}';`)
    .replace(/^const FILES = .*$/m, `const FILES = ${JSON.stringify(files)};`);
  return { old, next };
}

if (process.argv[1] === new URL(import.meta.url).pathname) {
  const { old, next } = stamped();
  writeFileSync(new URL('sw.js', root), next);
  console.log(old === next ? 'Already up to date' : 'New version written to sw.js');
}
