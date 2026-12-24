// Plays computer v computer matches with no graphics and prints how they went. Use it when tuning.
//   node tools/sim-report.mjs [matches] [5|7|11] [easy|medium|hard|extreme]
import { createMatch, step } from '../src/sim/index.js';
const [n = 10, format = 5, difficulty = 'medium'] = process.argv.slice(2);
const mk = (k) => Array.from({ length: +format }, (_, i) => ({ id: k + i, height: 182, foot: 'R', ratings: { pac: 82, sho: 78, pas: 80, dri: 80, def: 72, phy: 76, gk: i ? 10 : 83 } }));
const tot = {}; let goals = 0, t0 = Date.now(), ticks = 0, bad = 0, stuck = 0;
for (let s = 0; s < n; s++) {
  const m = createMatch({ format: +format, difficulty, seed: s * 7919 + 3, half: 120, lineups: [mk('a'), mk('b')] });
  let still = 0, px = 0;
  while (m.phase !== 'full' && ticks < 1e7) {
    step(m); ticks++;
    for (const e of m.events) { const k = e.type + (e.kind ? ':' + e.kind : '') + (e.held ? ':held' : ''); tot[k] = (tot[k] ?? 0) + 1; }
    if (!Number.isFinite(m.ball.x + m.ball.y + m.players[3].x)) { bad++; console.log('NaN', m.phase, m.restart); break; }
    if (m.phase === 'play') { still = Math.abs(m.ball.x - px) < 0.002 ? still + 1 : 0; if (still === 300) stuck++; px = m.ball.x; }
  }
  goals += m.score[0] + m.score[1];
  console.log(m.score.join('-'), m.stats.map((x) => `sh ${x.shots}/${x.onTarget} tk ${x.tackles} poss ${x.possession | 0}`).join(' | '), 'touches', m.tick);
}
console.log({ goalsPerMatch: goals / n, bad, stuck, usPerTick: ((Date.now() - t0) * 1000 / ticks) | 0 });
console.log(Object.fromEntries(Object.entries(tot).map(([k, v]) => [k, +(v / n).toFixed(1)])));
