// The day-by-day chart: one goal's results against its Great and Good cutoffs.
import * as D from './dates.js';
import * as G from './goals.js';

const W = 340, H = 200, LEFT = 62, RIGHT = 38, TOP = 10, BOTTOM = 24;
const short = { month: 'short', day: 'numeric' };
const STEPS = { time: [15, 30, 60, 120, 180, 360], hours: [30, 60, 120, 180, 240], minutes: [5, 10, 15, 30, 60, 120, 240] };

function axis(metric, low, high) {
  const plain = Array.from({ length: 24 }, (_, i) => [1, 2, 5][i % 3] * 10 ** (Math.floor(i / 3) - 1));
  const step = (STEPS[metric.input] ?? plain).find((s) => (high - low) / s <= 4) ?? (high - low) / 4;
  const ticks = [];
  for (let k = Math.ceil(low / step); k * step <= high + step / 1000; k += 1) ticks.push(Math.round(k * step * 10) / 10);
  return ticks;
}
function tickText(metric, v) {
  if (metric.input === 'time') return metric.format(v);
  if (metric.input === 'hours') return `${Math.round((v / 60) * 10) / 10} h`;
  if (metric.input === 'minutes') return `${v} min`;
  return v.toLocaleString('en-US');
}
const limits = (cutoff, key) => (cutoff ? [cutoff[key]].flat() : []);

/** The drawing alone. `picked` is the day marked with an upright line. */
export function trendChart(goal, points, picked, label) {
  const metric = G.METRICS[goal.metric];
  const n = points.length, slot = (W - LEFT - RIGHT) / n;
  const x = (i) => LEFT + slot * (i + 0.5);
  const seen = points.flatMap((p) => [p.value, p.raw, ...limits(p.cutoff, 'great'), ...limits(p.cutoff, 'good')]).filter((v) => v !== null);
  let low = Math.min(...seen), high = Math.max(...seen);
  const room = (high - low) * 0.08 || 1;
  high += room;
  low = metric.week === 'total' ? 0 : low - room; // amounts start at zero; clock times, hours and weight do not
  const y = (v) => TOP + (H - TOP - BOTTOM) * (1 - (v - low) / (high - low));
  const f = (v) => v.toFixed(1);

  const grid = axis(metric, low, high).map((v) => `<line class="t-grid" x1="${LEFT}" x2="${W - RIGHT}" y1="${f(y(v))}" y2="${f(y(v))}"/>
    <text x="${LEFT - 6}" y="${f(y(v) + 4)}" text-anchor="end">${tickText(metric, v)}</text>`).join('');
  const every = n > 30 ? 3 : 1; // label every Monday, or every third one
  const mondays = points.map((p, i) => [p, i]).filter(([p]) => D.weekStart(p.day) === p.day);
  const dates = mondays.filter((_, k) => k % every === 0).map(([p, i]) => `<line class="t-grid" x1="${f(x(i) - slot / 2)}" x2="${f(x(i) - slot / 2)}" y1="${H - BOTTOM}" y2="${H - BOTTOM + 4}"/>
    <text x="${f(Math.min(x(i) - slot / 2, W - RIGHT - 12))}" y="${H - 6}" text-anchor="${i ? 'middle' : 'start'}">${D.formatDay(p.day, short)}</text>`).join('');

  // Cutoffs step up or down on the day they change.
  const cutoffLine = (key, k) => {
    let path = '', last = null;
    points.forEach((p, i) => {
      const v = limits(p.cutoff, key)[k] ?? null;
      if (v !== null) path += last === null ? `M${f(x(i) - slot / 2)} ${f(y(v))}H${f(x(i) + slot / 2)}` : `V${f(y(v))}H${f(x(i) + slot / 2)}`;
      last = v;
    });
    return path ? `<path class="t-${key}" d="${path}"/>` : '';
  };
  const lines = ['good', 'great'].flatMap((key) => [0, 1].map((k) => cutoffLine(key, k))).join('');
  const end = points.at(-1).cutoff;
  const names = [['great', 'Great'], ['good', 'Good']].flatMap(([key, word]) => limits(end, key).map((v) => ({ word, at: y(v) + 4 }))).sort((a, b) => a.at - b.at);
  names.forEach((name, i) => { if (i) name.at = Math.max(name.at, names[i - 1].at + 12); });
  const over = Math.max(0, (names.at(-1)?.at ?? 0) - (H - BOTTOM));
  const words = names.map((name) => `<text class="t-name" x="${W - RIGHT + 4}" y="${f(name.at - over)}">${name.word}</text>`).join('');

  // Days in a row are joined. A day that was not logged leaves a gap; a weekly goal starts over each Monday.
  let joined = '', before = null;
  points.forEach((p, i) => {
    if (p.value === null) return;
    const link = before !== null && (goal.period === 'daily' ? before === i - 1 : D.weekStart(points[before].day) === D.weekStart(p.day));
    joined += `${link ? 'L' : 'M'}${f(x(i))} ${f(y(p.value))}`;
    before = i;
  });
  const r = n > 30 ? 2.6 : n > 14 ? 4 : 5;
  const marks = points.map((p, i) => {
    const cx = x(i), raw = p.raw === null ? '' : `<circle class="t-raw" cx="${f(cx)}" cy="${f(y(p.raw))}" r="${f(r * 0.6)}"/>`;
    if (p.value === null) return raw;
    const cy = y(p.value), big = r * 1.25;
    return raw + (p.rating === 'bad' ? `<path class="t-dot bad" d="M${f(cx - big)} ${f(cy - big * 0.8)}H${f(cx + big)}L${f(cx)} ${f(cy + big)}Z"/>`
      : `<circle class="t-dot ${p.rating ?? 'unrated'}" cx="${f(cx)}" cy="${f(cy)}" r="${r}"/>`);
  }).join('');
  const at = points.findIndex((p) => p.day === picked);
  const line = at < 0 ? '' : `<line class="t-pick" x1="${f(x(at))}" x2="${f(x(at))}" y1="${TOP}" y2="${H - BOTTOM}"/>`;
  return `<svg class="trend" viewBox="0 0 ${W} ${H}" role="img" aria-label="${label}" data-do="pick">${grid}${dates}${line}${lines}<path class="t-line" d="${joined}"/>${marks}${words}</svg>`;
}

/** Which day a tap or pointer is over. */
export function dayUnder(svg, clientX, points) {
  const box = svg.getBoundingClientRect();
  const i = Math.floor((((clientX - box.left) / box.width) * W - LEFT) / ((W - LEFT - RIGHT) / points.length));
  return points[Math.min(points.length - 1, Math.max(0, i))].day;
}
