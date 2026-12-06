// Activity dashboard: one SVG with two panels.
//   left  - activity overview: the four-way "quadrant" chart (commits, pull requests,
//           issues, code review), each arm the share of the year's contributions
//   right - commits and pull requests over time: weekly bars while the history is
//           short (up to 26 weeks), monthly bars for the last 12 months after that
import { MONO, esc, r1, rng } from './lib.mjs';

const C = {
  bg: '#0b0f1a', panel: '#0f1526', line: '#1f2a44', grid: '#18223a',
  text: '#c9d4f2', muted: '#8f9cc6', yellow: '#ffd43b', red: '#e23636', white: '#ffffff',
};
const DAY = 86400000;
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

// Time buckets from the later of account creation and one year ago, up to now.
export function buckets(createdAt, now = new Date()) {
  const yearAgo = new Date(now.getTime() - 364 * DAY);
  const start = new Date(Math.max(new Date(createdAt).getTime(), yearAgo.getTime()));
  const weeks = Math.ceil((now - start) / (7 * DAY));
  const out = [];
  if (weeks <= 26) {
    const s = new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth(), start.getUTCDate() - start.getUTCDay()));
    for (let t = s; t < now; t = new Date(t.getTime() + 7 * DAY)) {
      out.push({ from: t, to: new Date(Math.min(t.getTime() + 7 * DAY - 1000, now.getTime())) });
    }
    return { unit: 'week', list: out };
  }
  for (let i = 11; i >= 0; i--) {
    const f = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i, 1));
    const t = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth() - i + 1, 1) - 1000);
    out.push({ from: f, to: t > now ? now : t });
  }
  return { unit: 'month', list: out };
}

export async function getActivity(user, token) {
  const gql = async (query, variables) => {
    const res = await fetch('https://api.github.com/graphql', {
      method: 'POST',
      headers: { Authorization: `bearer ${token}`, 'Content-Type': 'application/json', 'User-Agent': 'batcave-skyline-theme' },
      body: JSON.stringify({ query, variables }),
    });
    const j = await res.json();
    if (j.errors || !j.data?.user) throw new Error('GitHub API: ' + JSON.stringify(j.errors || j));
    return j.data.user;
  };
  const head = await gql(
    `query($login:String!){user(login:$login){createdAt contributionsCollection{totalCommitContributions totalPullRequestContributions totalIssueContributions totalPullRequestReviewContributions}}}`,
    { login: user },
  );
  const cc = head.contributionsCollection;
  const b = buckets(head.createdAt);
  const fields = b.list.map((x, i) =>
    `b${i}:contributionsCollection(from:"${x.from.toISOString()}",to:"${x.to.toISOString()}"){totalCommitContributions totalPullRequestContributions}`).join(' ');
  const per = await gql(`query($login:String!){user(login:$login){${fields}}}`, { login: user });
  return {
    totals: { commits: cc.totalCommitContributions, prs: cc.totalPullRequestContributions, issues: cc.totalIssueContributions, reviews: cc.totalPullRequestReviewContributions },
    unit: b.unit,
    series: b.list.map((x, i) => ({ from: x.from, commits: per[`b${i}`].totalCommitContributions, prs: per[`b${i}`].totalPullRequestContributions })),
  };
}

export function demoActivity() {
  const rand = rng(2710);
  const b = buckets(new Date(Date.now() - 140 * DAY));
  const series = b.list.map((x) => ({ from: x.from, commits: Math.floor(rand() * 6), prs: Math.floor(rand() * 5) }));
  const sum = (k) => series.reduce((a, s) => a + s[k], 0);
  return { totals: { commits: sum('commits'), prs: sum('prs'), issues: 11, reviews: 2 }, unit: b.unit, series };
}

// largest-remainder rounding so the four shares add up to exactly 100
function shares(vals) {
  const total = vals.reduce((a, v) => a + v, 0);
  if (!total) return vals.map(() => 0);
  const raw = vals.map((v) => (v * 100) / total);
  const fl = raw.map(Math.floor);
  let left = 100 - fl.reduce((a, v) => a + v, 0);
  raw.map((v, i) => [v - fl[i], i]).sort((a, b) => b[0] - a[0]).forEach(([, i]) => { if (left-- > 0) fl[i]++; });
  return fl;
}

const niceMax = (m) => {
  if (m <= 4) return 4;
  const step = Math.pow(10, Math.floor(Math.log10(m)));
  for (const k of [1, 2, 2.5, 5, 10]) if (k * step >= m && Number.isInteger((k * step) / 4)) return k * step;
  return Math.ceil(m / 4) * 4;
};

function quadrant(t, x0, y0) {
  const cx = x0 + 170, cy = y0 + 195, R = 78;
  // GitHub's layout: code review up, pull requests right, issues down, commits left
  const arms = [
    { k: 'reviews', label: 'Code review', dx: 0, dy: -1 },
    { k: 'prs', label: 'Pull requests', dx: 1, dy: 0 },
    { k: 'issues', label: 'Issues', dx: 0, dy: 1 },
    { k: 'commits', label: 'Commits', dx: -1, dy: 0 },
  ];
  const pct = shares(arms.map((a) => t[a.k]));
  const top = Math.max(...pct);
  const pts = arms.map((a, i) => {
    // the largest share reaches the outer ring; a non-zero arm always shows a little
    const len = pct[i] ? Math.max(10, (pct[i] / top) * R) : 0;
    return [cx + a.dx * len, cy + a.dy * len];
  });
  let s = `<text x="${x0 + 22}" y="${y0 + 36}" class="h">ACTIVITY OVERVIEW</text>`;
  s += `<text x="${x0 + 22}" y="${y0 + 56}" class="m">share of the last year</text>`;
  // ring guides and axes
  for (const f of [0.33, 0.66, 1]) s += `<circle cx="${cx}" cy="${cy}" r="${R * f}" fill="none" stroke="${C.grid}" stroke-dasharray="2 4"/>`;
  s += `<path d="M${cx - R} ${cy}H${cx + R}M${cx} ${cy - R}V${cy + R}" stroke="${C.line}" stroke-width="2"/>`;
  // the kite, grown from the centre
  const poly = pts.map(([x, y]) => `${r1(x)},${r1(y)}`).join(' ');
  const grow = (attr, from, to) => `<animate attributeName="${attr}" from="${from}" to="${to}" dur="0.9s" fill="freeze" calcMode="spline" keySplines="0.2 0.8 0.2 1" keyTimes="0;1"/>`;
  const zero = pts.map(() => `${cx},${cy}`).join(' ');
  s += `<polygon points="${poly}" fill="${C.yellow}" fill-opacity="0.16" stroke="${C.yellow}" stroke-width="2" stroke-linejoin="round">${grow('points', zero, poly)}</polygon>`;
  s += pts.map(([x, y]) => `<line x1="${cx}" y1="${cy}" x2="${r1(x)}" y2="${r1(y)}" stroke="${C.yellow}" stroke-width="3" stroke-linecap="round">${grow('x2', cx, r1(x))}${grow('y2', cy, r1(y))}</line>`).join('');
  s += pts.map(([x, y], i) => `<circle cx="${r1(x)}" cy="${r1(y)}" r="4.5" fill="${pct[i] === top && top ? C.red : C.yellow}" stroke="${C.panel}" stroke-width="2">${grow('cx', cx, r1(x))}${grow('cy', cy, r1(y))}</circle>`).join('');
  // labels at the end of each arm
  const L = R + 12;
  arms.forEach((a, i) => {
    const lx = cx + a.dx * L, ly = cy + a.dy * L;
    const anchor = a.dx > 0 ? 'start' : a.dx < 0 ? 'end' : 'middle';
    const pY = a.dy < 0 ? ly - 18 : a.dy > 0 ? ly + 14 : ly - 4;
    s += `<text x="${r1(lx)}" y="${r1(pY)}" text-anchor="${anchor}" class="p"${pct[i] === top && top ? ` fill="${C.red}"` : ''}>${pct[i]}%</text>`;
    s += `<text x="${r1(lx)}" y="${r1(pY + 15)}" text-anchor="${anchor}" class="l">${esc(a.label)}</text>`;
  });
  return s;
}

function bars(d, x0, y0, w) {
  const top = y0 + 92, h = 168, left = x0 + 34, right = x0 + w - 18, n = d.series.length;
  const max = niceMax(Math.max(1, ...d.series.flatMap((s) => [s.commits, s.prs])));
  const sum = (k) => d.series.reduce((a, s) => a + s[k], 0);
  const unitLabel = d.unit === 'week' ? 'per week' : 'per month';
  let s = `<text x="${x0 + 22}" y="${y0 + 36}" class="h">COMMITS &amp; PULL REQUESTS</text>`;
  s += `<text x="${x0 + 22}" y="${y0 + 56}" class="m">${unitLabel}, ${d.unit === 'week' ? 'since joining' : 'last 12 months'}</text>`;
  // legend with totals
  const lg = (x, col, name, v) => `<rect x="${x}" y="${y0 + 46}" width="11" height="11" rx="2" fill="${col}"/><text x="${x + 17}" y="${y0 + 56}" class="l">${name} <tspan class="v">${v}</tspan></text>`;
  s += lg(right - 236, C.yellow, 'Commits', sum('commits')) + lg(right - 116, C.red, 'PRs', sum('prs'));
  // grid + y labels
  for (let i = 0; i <= 4; i++) {
    const y = top + h - (h * i) / 4;
    s += `<line x1="${left}" x2="${right}" y1="${y}" y2="${y}" stroke="${i ? C.grid : C.line}"${i ? ' stroke-dasharray="2 4"' : ''}/>`;
    s += `<text x="${left - 8}" y="${y + 4}" text-anchor="end" class="t">${(max * i) / 4}</text>`;
  }
  const slot = (right - left) / n, bw = Math.max(3, Math.min(14, slot * 0.32)), gap = 2;
  const ticks = [];
  let lastMonth = -1;
  d.series.forEach((b, i) => {
    const sx = left + slot * i + slot / 2;
    [[b.commits, C.yellow, -1], [b.prs, C.red, 1]].forEach(([v, col, side], j) => {
      if (!v) return;
      const bh = Math.max(2, (v / max) * h), x = side < 0 ? sx - gap / 2 - bw : sx + gap / 2;
      // start at 0, hold through a staggered delay, then grow; the static attributes are the
      // final state, for renderers that skip animation
      const delay = 0.25 + i * 0.04 + j * 0.02, dur = delay + 0.6, k = (delay / dur).toFixed(3);
      const grow = (attr, a, b2) => `<animate attributeName="${attr}" values="${a};${a};${b2}" keyTimes="0;${k};1" dur="${dur.toFixed(2)}s" fill="freeze" calcMode="spline" keySplines="0 0 1 1;0.2 0.8 0.2 1"/>`;
      s += `<rect x="${r1(x)}" y="${r1(top + h - bh)}" width="${r1(bw)}" height="${r1(bh)}" rx="2" fill="${col}"><title>${v} ${j ? 'pull request' : 'commit'}${v === 1 ? '' : 's'}</title>`
        + grow('height', 0, r1(bh)) + grow('y', top + h, r1(top + h - bh)) + `</rect>`;
    });
    // x labels: a month name where a new month starts
    const m = new Date(b.from.getTime() + 3 * DAY).getUTCMonth();
    if (d.unit === 'month' || m !== lastMonth) ticks.push({ i, m, x: d.unit === 'month' ? sx : left + slot * i + 2 });
    lastMonth = m;
  });
  // month labels; when two would collide, the later (fuller) month wins
  ticks.filter((t, n) => !ticks[n + 1] || ticks[n + 1].x - t.x > 40 || d.unit === 'month').forEach((t) => {
    s += `<text x="${r1(t.x)}" y="${top + h + 20}" text-anchor="${d.unit === 'month' ? 'middle' : 'start'}" class="t">${MONTHS[t.m]}</text>`;
    if (d.unit === 'week' && t.i) s += `<line x1="${r1(left + slot * t.i)}" x2="${r1(left + slot * t.i)}" y1="${top + h}" y2="${top + h + 6}" stroke="${C.line}"/>`;
  });
  return s;
}

export function activity(d, user) {
  const W = 900, H = 340;
  const t = d.totals;
  const desc = `${user}: ${t.commits} commits, ${t.prs} pull requests, ${t.issues} issues and ${t.reviews} code reviews in the last year`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}" role="img" aria-label="${esc(desc)}">`
    + `<title>${esc(desc)}</title>`
    + `<style>text{font-family:${MONO};fill:${C.text}}.h{font-size:15px;font-weight:700;fill:${C.yellow};letter-spacing:1.5px}.m{font-size:12px;fill:${C.muted}}.p{font-size:17px;font-weight:700;fill:${C.white}}.l{font-size:12px;fill:${C.text}}.v{font-weight:700;fill:${C.white}}.t{font-size:11px;fill:${C.muted}}</style>`
    + `<rect width="${W}" height="${H}" rx="14" fill="${C.bg}"/>`
    + `<rect x="8" y="8" width="360" height="${H - 16}" rx="10" fill="${C.panel}" stroke="${C.line}"/>`
    + `<rect x="380" y="8" width="${W - 388}" height="${H - 16}" rx="10" fill="${C.panel}" stroke="${C.line}"/>`
    + quadrant(t, 0, 0)
    + bars(d, 372, 0, W - 372)
    + `</svg>`;
}
