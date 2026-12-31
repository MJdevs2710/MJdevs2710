// Contribution calendar as a 3D isometric graph, with totals and streaks below it.
// The look follows Isometric Contributions by Jason Long (MIT):
// https://github.com/jasonlong/isometric-contributions
import { esc, r1, pts } from './lib.mjs';

const THEMES = {
  dark: { text: '#e6edf3', muted: '#9198a1', line: '#3d444d', accent: '#56d364', levels: ['#21262d', '#033a16', '#196c2e', '#2ea043', '#56d364'] },
  light: { text: '#1f2328', muted: '#59636e', line: '#d1d9e0', accent: '#1a7f37', levels: ['#ebedf0', '#9be9a8', '#40c463', '#30a14e', '#216e39'] },
};
const W = 900, PAD = 16, HEAD = 56, CARD_H = 124, SLAB = 3, TALLEST = 90;
const DAY = 86400000;

const fmt = (date, opts) => new Date(date).toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC', ...opts });
const range = (a, b) => (a === b ? fmt(a) : `${fmt(a)} – ${fmt(b)}`);
const num = (n) => n.toLocaleString('en-US');
const shade = (hex, k) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * k).toString(16).padStart(2, '0')).join('');

// Longest and current run of active days. An empty today doesn't end the current run.
export function streaks(days) {
  const runs = [];
  days.forEach((d, i) => {
    if (!d.c) return;
    if (i && days[i - 1].c) { const r = runs.at(-1); r.n++; r.to = d.date; } else runs.push({ n: 1, from: d.date, to: d.date });
  });
  const longest = runs.reduce((a, r) => (r.n >= a.n ? r : a), { n: 0 });
  const last = runs.at(-1);
  const alive = last && new Date(days.at(-1).date) - new Date(last.to) <= DAY;
  return { longest, current: alive ? last : { n: 0 } };
}

function graph(weeks, t) {
  const cells = weeks.flatMap((w, wi) => w.map((d) => ({ ...d, wi })));
  const max = Math.max(1, ...cells.map((d) => d.c));
  const hw = (W - 4 * PAD) / (weeks.length + 7), hh = hw / 2; // half a tile, across and down
  const at = (d) => ({
    x: 2 * PAD + (d.wi - d.wd + 7) * hw,
    y: (d.wi + d.wd) * hh,
    h: SLAB + (d.c / max) * TALLEST,
  });
  const placed = cells.map((d) => ({ ...d, ...at(d) }));
  const lift = HEAD - Math.min(...placed.map((p) => p.y - hh - p.h));
  const bottom = lift + Math.max(...placed.map((p) => p.y + hh));

  const faces = (x, y, h) => {
    const T = [x, y - h - hh], R = [x + hw, y - h], B = [x, y - h + hh], L = [x - hw, y - h];
    return [[T, R, B, L], [L, B, [x, y + hh], [x - hw, y]], [B, R, [x + hw, y], [x, y + hh]]].map(pts);
  };
  const svg = placed
    .sort((a, b) => a.wi + a.wd - b.wi - b.wd) // back to front
    .map((p) => {
      const y = p.y + lift, base = t.levels[p.lv];
      const full = faces(p.x, y, p.h), flat = faces(p.x, y, SLAB);
      const wait = 0.2 + p.wi * 0.015, dur = wait + 0.7;
      // the static points are the final state, for renderers that skip animation
      const body = full.map((f, i) => {
        const grow = p.c ? `<animate attributeName="points" dur="${dur.toFixed(2)}s" values="${flat[i]};${flat[i]};${f}" keyTimes="0;${(wait / dur).toFixed(3)};1" calcMode="spline" keySplines="0 0 1 1;0.2 0.8 0.2 1"/>` : '';
        return `<polygon points="${f}" fill="${shade(base, [1, 0.62, 0.8][i])}">${grow}</polygon>`;
      }).join('');
      return p.c ? `<g><title>${p.c} on ${fmt(p.date)}</title>${body}</g>` : body;
    }).join('');
  return { svg, bottom };
}

function card(x, y, w, title, cols, t, aside = '') {
  const cw = (w - 2 * PAD) / cols.length;
  let s = `<rect x="${x + 0.5}" y="${r1(y) + 0.5}" width="${w - 1}" height="${CARD_H}" rx="6" fill="none" stroke="${t.line}"/>`;
  const txt = (tx, ty, body, fill, size, more = '') => `<text x="${r1(tx)}" y="${r1(ty)}" fill="${fill}" font-size="${size}" ${more}>${body}</text>`;
  s += txt(x + PAD, y + 27, title, t.text, 15, 'font-weight="600"');
  if (aside) s += txt(x + w - PAD, y + 27, aside, t.muted, 12, 'text-anchor="end"');
  cols.forEach(([label, value, unit, note], i) => {
    const cx = x + PAD + i * cw + (i ? PAD : 0);
    if (i) s += `<path d="M${r1(cx - PAD)} ${r1(y + 44)}v64" stroke="${t.line}"/>`;
    s += txt(cx, y + 54, label, t.text, 13, 'font-weight="600"');
    s += txt(cx, y + 84, `${value}${unit ? `<tspan font-size="13"> ${unit}</tspan>` : ''}`, t.accent, 26, 'font-weight="600"');
    s += txt(cx, y + 106, note, t.muted, 12);
  });
  return s;
}

export function isometric(cal, user, mode = 'dark') {
  const t = THEMES[mode];
  const days = cal.weeks.flat();
  const first = days[0].date, last = days.at(-1).date;
  const week = cal.weeks.at(-1);
  const best = days.reduce((a, d) => (d.c > a.c ? d : a));
  const { longest, current } = streaks(days);
  const g = graph(cal.weeks, t);
  const y = g.bottom + 24, H = Math.ceil(y + CARD_H + PAD + 1);
  const run = (label, r) => [label, r.n, r.n === 1 ? 'day' : 'days', r.n ? range(r.from, r.to) : 'No active streak'];
  const year = { year: 'numeric' };
  const desc = `${user}: ${num(cal.total)} contributions in the last year, best day ${best.c}, longest streak ${longest.n} days, current streak ${current.n} days`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(desc)}" font-family="-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">`
    + `<title>${esc(desc)}</title>`
    + `<rect x="0.5" y="0.5" width="${W - 1}" height="${H - 1}" rx="8" fill="none" stroke="${t.line}"/>`
    + `<rect x="20" y="23" width="12" height="12" rx="3" fill="${t.accent}"/>`
    + `<text x="40" y="34" fill="${t.text}" font-size="16"><tspan font-weight="600">${num(cal.total)} contributions</tspan><tspan fill="${t.muted}"> in the last year</tspan></text>`
    + g.svg
    + card(PAD, y, 500, 'Contributions', [
      ['Total', num(cal.total), '', `${(cal.total / days.length).toFixed(2)} per day`],
      ['This week', num(week.reduce((a, d) => a + d.c, 0)), '', range(week[0].date, last)],
      ['Best day', num(best.c), '', best.c ? fmt(best.date) : 'No activity yet'],
    ], t, `${fmt(first, year)} – ${fmt(last, year)}`)
    + card(PAD + 512, y, W - 2 * PAD - 512, 'Streaks', [run('Longest', longest), run('Current', current)], t)
    + '</svg>';
}
