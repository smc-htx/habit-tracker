// The Zyn tab: what time of day they happen.
import * as D from './dates.js';
import * as P from './patterns.js';

const W = 340, LEFT = 30, RIGHT = 6;
const short = { month: 'short', day: 'numeric' };
const many = (n) => `${n} ${n === 1 ? 'pouch' : 'pouches'}`;
const plainHour = (h) => h === 12 ? 'noon' : h === 24 ? 'midnight' : D.formatClock(`${String(h % 24).padStart(2, '0')}:00`).replace(':00', '');
const TICKS = [[4, '4 a.m.'], [8, '8'], [12, 'noon'], [16, '4 p.m.'], [20, '8'], [24, 'midnight']];

export function createZynView({ getData, today, setHtml }) {
  const node = document.getElementById('tab-zyn');
  let span = 28, measure = 'count', picked = null;

  const x = (hour) => LEFT + ((hour - 4) / 24) * (W - LEFT - RIGHT);
  const hourTicks = (y) => TICKS.map(([h, text]) => `<text x="${x(h).toFixed(1)}" y="${y}" text-anchor="${h === 4 ? 'start' : 'middle'}">${text}</text>`).join('');

  function hourChart(p, chosen) {
    const H = 170, base = H - 22, top = Math.max(...p.hours.map((h) => h[measure]));
    const step = [1, 2, 5, 10, 20, 50, 100, 200, 500, 1000].find((s) => top / s <= 4) ?? top;
    const y = (v) => base - (v / (top * 1.05)) * (base - 10);
    const grid = Array.from({ length: Math.floor(top / step) + 1 }, (_, i) => i * step)
      .map((v) => `<line class="t-grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${y(v).toFixed(1)}" y2="${y(v).toFixed(1)}"/><text x="${LEFT - 5}" y="${(y(v) + 4).toFixed(1)}" text-anchor="end">${v}</text>`).join('');
    const bars = p.hours.map((h) => {
      if (!h[measure]) return '';
      const left = x(h.hour) + 1, right = x(h.hour + 1) - 1, up = y(h[measure]), r = Math.min(3, base - up);
      return `<path class="z-bar ${h === chosen ? 'on' : ''}" d="M${left.toFixed(1)} ${base}V${(up + r).toFixed(1)}q0 ${-r} ${r} ${-r}H${(right - r).toFixed(1)}q${r} 0 ${r} ${r}V${base}Z"/>`;
    }).join('');
    return `<svg class="trend" viewBox="0 0 ${W} ${H}" data-do="pick" role="img" aria-label="${measure === 'mg' ? 'Milligrams' : 'Pouches'} by hour of the day. Use the arrows below to go through the hours.">${grid}${bars}${hourTicks(H - 5)}</svg>`;
  }

  function dayChart(p) {
    const row = span > 28 ? 5 : span > 14 ? 11 : 18, top = 8, H = top + p.days.length * row + 22;
    const lines = TICKS.map(([h]) => `<line class="t-grid" x1="${x(h).toFixed(1)}" x2="${x(h).toFixed(1)}" y1="${top}" y2="${H - 20}"/>`).join('');
    const every = span > 28 ? 21 : 7;
    const rows = p.days.map((d, i) => {
      const y = top + (i + 0.5) * row;
      const label = D.weekStart(d.day) === d.day && Math.round((Date.parse(d.day) - Date.parse(D.weekStart(p.days[0].day))) / 864e5) % every === 0;
      return `${label ? `<line class="t-grid" x1="0" x2="${W - RIGHT}" y1="${(y - row / 2).toFixed(1)}" y2="${(y - row / 2).toFixed(1)}"/><text x="0" y="${(y + 5).toFixed(1)}">${D.formatDay(d.day, { month: 'numeric', day: 'numeric' })}</text>` : ''}${
        d.taps.map((t) => `<circle class="z-dot" cx="${x(4 + t.at / 60).toFixed(1)}" cy="${y.toFixed(1)}" r="${(row > 5 ? (t.mg >= 3 ? 4 : 2.8) : 2.2).toFixed(1)}"/>`).join('')}`;
    }).join('');
    return `<svg class="trend still" viewBox="0 0 ${W} ${H}" role="img" aria-label="Each day's pouches by time, ${D.formatDay(p.days[0].day, short)} to today. The Today tab lists each one.">${lines}${rows}${hourTicks(H - 5)}</svg>`;
  }

  function page() {
    const p = P.timesOfDay(getData().entries, 'zyn', span, today());
    const spans = `<div class="switch three" role="group" aria-label="Time covered">${[[14, '2 weeks'], [28, '4 weeks'], [84, '12 weeks']]
      .map(([n, text]) => `<button data-do="span" data-span="${n}" aria-pressed="${span === n}">${text}</button>`).join('')}</div>`;
    const head = `<h1>Zyn by time of day</h1>${spans}`;
    if (!p.total) return `${head}<div class="card"><p>${p.logged ? 'No pouches in this time.' : 'Nothing logged in this time. Each +1 on the Today tab saves its time, and this page shows the pattern.'}</p></div>`;

    const peak = p.hours.reduce((a, b) => (b[measure] > a[measure] ? b : a));
    const chosen = p.hours.find((h) => h.hour === picked) ?? peak;
    const fact = (name, value) => `<div>${name}<b>${value}</b></div>`;
    const arrow = (by, text, sign) => { const to = chosen.hour + by; return `<button class="arrow" data-do="hour" data-hour="${to}" aria-label="${text}" ${to < 4 || to > 27 ? 'disabled' : ''}>${sign}</button>`; };
    return `${head}
      <div class="card weeks facts">
        ${fact('Usual first', D.formatClock(P.clockAt(p.first)))}
        ${fact('Usual last', p.last === null ? '–' : D.formatClock(P.clockAt(p.last)))}
        ${fact('Usual gap', p.gap === null ? '–' : D.formatDuration(Math.round(p.gap)))}
        ${fact('Per logged day', Math.round((p.total / p.logged) * 10) / 10)}
      </div>
      <div class="card"><h2>Day by day</h2><p class="note">Each row is a day, with the newest at the bottom.${span > 28 ? '' : ' Larger dots are 3 mg or more.'}</p>${dayChart(p)}</div>
      <div class="card"><h2>By part of the day</h2><ul class="lines">${p.parts.map((q) =>
        `<li><span>${q.name}<small>${plainHour(q.from)} to ${plainHour(q.to)}</small></span><span class="part"><b>${q.share}%</b><small>${many(q.count)}, ${q.mg} mg</small></span></li>`).join('')}</ul></div>
      <div class="card"><h2>By hour</h2>
        <div class="switch" role="group" aria-label="Show"><button data-do="measure" data-measure="count" aria-pressed="${measure === 'count'}">Pouches</button><button data-do="measure" data-measure="mg" aria-pressed="${measure === 'mg'}">Milligrams</button></div>
        ${hourChart(p, chosen)}
        <div class="readout">${arrow(-1, 'Hour before', '‹')}<div aria-live="polite"><b>${plainHour(chosen.hour)} to ${plainHour(chosen.hour + 1)}</b>
          <p>${chosen.count ? `${many(chosen.count)}, ${chosen.mg} mg` : 'None'}</p><small>On ${chosen.days} of ${p.logged} logged days${chosen[measure] !== peak[measure] ? '' : p.hours.filter((h) => h[measure] === peak[measure]).length > 1 ? '. Tied for your busiest hour' : '. Your busiest hour'}</small></div>${arrow(1, 'Hour after', '›')}</div></div>
      <p class="note">Usual times are the middle value, so one odd day barely moves them. After midnight counts toward the day before, up to 4 a.m.</p>`;
  }

  const actions = {
    span: ({ span: n }) => { span = Number(n); picked = null; },
    measure: ({ measure: m }) => { measure = m; },
    hour: ({ hour }) => { picked = Number(hour); },
    pick: (_, e, svg) => {
      const box = svg.getBoundingClientRect();
      picked = Math.min(27, Math.max(4, 4 + Math.floor(((((e.clientX - box.left) / box.width) * W - LEFT) / (W - LEFT - RIGHT)) * 24)));
    },
  };
  function render() { if (!node.hidden) setHtml(node, page()); }
  node.addEventListener('click', (e) => {
    const button = e.target.closest('[data-do]');
    if (!button) return;
    actions[button.dataset.do](button.dataset, e, button);
    render();
  });
  return { render };
}
