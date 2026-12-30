import { runChecks } from './checks.js';
const results = runChecks();
const failed = results.filter((r) => !r.ok);
for (const f of failed) console.log(`FAILED  ${f.group}: ${f.what} (${f.detail})`);
console.log(`${results.length - failed.length} of ${results.length} checks passed`);
process.exitCode = failed.length ? 1 : 0;
