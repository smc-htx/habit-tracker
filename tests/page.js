import { runChecks } from './checks.js';
const results = runChecks();
const passed = results.filter((r) => r.ok).length;
document.getElementById('summary').textContent =
  passed === results.length ? `All ${passed} checks passed` : `${results.length - passed} of ${results.length} checks failed`;
for (const r of results) {
  const li = document.createElement('li');
  li.textContent = `${r.ok ? '✓' : '✗ FAILED'} ${r.group}: ${r.what}${r.detail ? ` (${r.detail})` : ''}`;
  document.getElementById('list').append(li);
}
