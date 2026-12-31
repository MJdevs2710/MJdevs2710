#!/usr/bin/env node
// Draws the animated profile images from your GitHub contribution calendar:
//   dist/batcave.svg  - bat cave header: cinematic (scripts/cinematic.mjs) or, with
//                       "style": "pixel" in theme.config.json, pixel art (scripts/batcave.mjs)
//   dist/skyline.svg  - 3D night skyline with a web-slinger (scripts/skyline.mjs)
//   dist/activity.svg - activity overview quadrant + commits and PRs over time (scripts/activity.mjs)
//   dist/isometric-{dark,light}.svg - 3D contribution graph with streaks (scripts/isometric.mjs)
// No dependencies. Needs Node 18+.
//   GITHUB_TOKEN set  -> real data for GITHUB_USER (or config.username)
//   no token / --demo -> random demo data, handy for previewing locally
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { rng } from './lib.mjs';
import { skyline } from './skyline.mjs';
import { batcave } from './batcave.mjs';
import { cinematicCave } from './cinematic.mjs';
import { isometric } from './isometric.mjs';
import { activity, getActivity, demoActivity } from './activity.mjs';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const cfg = JSON.parse(readFileSync(join(ROOT, 'theme.config.json'), 'utf8'));
const USER = process.env.GITHUB_USER || cfg.username;
const OUT = process.env.OUT_DIR || join(ROOT, 'dist');
const DEMO = process.argv.includes('--demo') || !process.env.GITHUB_TOKEN;
const LEVELS = ['NONE', 'FIRST_QUARTILE', 'SECOND_QUARTILE', 'THIRD_QUARTILE', 'FOURTH_QUARTILE'];

async function getCalendar() {
  if (DEMO) {
    const rand = rng(2710);
    const start = new Date();
    start.setDate(start.getDate() - 364 - start.getDay());
    const weeks = [];
    let mood = 0.5;
    for (let w = 0; w < 53; w++) {
      mood = Math.min(1, Math.max(0.05, mood + (rand() - 0.5) * 0.5));
      const days = [];
      for (let d = 0; d < 7; d++) {
        const dt = new Date(start);
        dt.setDate(start.getDate() + w * 7 + d);
        const c = rand() < mood ? Math.floor(rand() * 14 * mood + 1) : 0;
        days.push({ c, lv: Math.ceil(c / 3.5), wd: d, date: dt.toISOString().slice(0, 10) });
      }
      weeks.push(days);
    }
    return { total: weeks.flat().reduce((a, d) => a + d.c, 0), weeks, demo: true };
  }
  const query = `query($login:String!){user(login:$login){contributionsCollection{contributionCalendar{totalContributions weeks{contributionDays{contributionCount contributionLevel date weekday}}}}}}`;
  const res = await fetch('https://api.github.com/graphql', {
    method: 'POST',
    headers: { Authorization: `bearer ${process.env.GITHUB_TOKEN}`, 'Content-Type': 'application/json', 'User-Agent': 'batcave-skyline-theme' },
    body: JSON.stringify({ query, variables: { login: USER } }),
  });
  const j = await res.json();
  if (j.errors || !j.data?.user) throw new Error('GitHub API: ' + JSON.stringify(j.errors || j));
  const cal = j.data.user.contributionsCollection.contributionCalendar;
  return {
    total: cal.totalContributions,
    weeks: cal.weeks.map((w) => w.contributionDays.map((d) => ({ c: d.contributionCount, lv: LEVELS.indexOf(d.contributionLevel), wd: d.weekday, date: d.date }))),
  };
}

const cal = await getCalendar();
mkdirSync(OUT, { recursive: true });
writeFileSync(join(OUT, 'skyline.svg'), skyline(cal, USER));
for (const mode of ['dark', 'light']) writeFileSync(join(OUT, `isometric-${mode}.svg`), isometric(cal, USER, mode));
const cave = cfg.style === 'pixel' ? batcave : cinematicCave;
writeFileSync(join(OUT, 'batcave.svg'), cave(cal, cfg, USER));
const act = DEMO ? demoActivity() : await getActivity(USER, process.env.GITHUB_TOKEN);
writeFileSync(join(OUT, 'activity.svg'), activity(act, USER));
console.log(`${DEMO ? 'demo' : USER}: ${cal.total} contributions, ${cal.weeks.length} weeks -> ${OUT}`);
