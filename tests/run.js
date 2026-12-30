import { runChecks } from './checks.js';
import { stamped } from '../tools/release.js';
const { old, next } = stamped();
const results = [...runChecks(), { group: 'Release', what: 'sw.js matches the app, so phones will update', ok: old === next, detail: 'run npm run release' }];
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAILED  ${f.group}: ${f.what} (${f.detail})`);
console.log(`${results.length - failed.length} of ${results.length} checks passed`);
process.exitCode = failed.length ? 1 : 0;
