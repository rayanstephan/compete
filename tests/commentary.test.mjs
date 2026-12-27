// The commentator says the right things, and there is a recording for every club, player and line it can ask for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync, existsSync } from 'node:fs';
globalThis.window ??= {}; window.OfflineAudioContext = class { decodeAudioData(b, ok) { ok(b); } };
const { Commentary } = await import('../src/audio/commentary.js'), { Voice, VOICES } = await import('../src/audio/voice.js');
const read = (f) => JSON.parse(readFileSync(new URL('../data/' + f, import.meta.url)));
const lines = read('voice/british/lines.json'), leagues = readdirSync(new URL('../data/leagues', import.meta.url)).map((f) => read('leagues/' + f));

const squad = (id) => leagues.flatMap((l) => l.teams).find((t) => t.id === id).squad.slice(0, 5).map((p) => ({ ...p, team: id, id: `${id}-${p.n}` }));
async function booth(star) {
  const said = [], c = new Commentary((x) => said.push(x.text), {}), line = [squad('al-nassr'), squad('real-madrid')]; if (star) line[0][4] = star;
  c.voice = { lines, teams: { 'al-nassr': read('voice/british/teams/al-nassr.json'), 'real-madrid': read('voice/british/teams/real-madrid.json') }, has: () => true, load: async () => {}, stop() {}, play: (k) => k.reduce((a, x) => a + x.d, 0) };
  await c.start([{ id: 'al-nassr' }, { id: 'real-madrid' }], line);
  const m = { score: [0, 0], phase: 'play', period: 1, time: 10, half: 120, ball: { x: 0 }, pitch: { length: 40 }, ends: 1, players: line.flat().map((_, i) => ({ team: (i / 5) | 0 })) }, info = (i) => (i >= 0 ? line[(i / 5) | 0][i % 5] : null);
  return { said, c, m, line, send: (...ev) => c.onEvents(ev, info, 0.016, m), wait: (s) => { for (let t = 0; t < s; t += 0.1) c.onEvents([], info, 0.1, m); } };
}
const PETER = { id: 'star', star: true, name: 'Peter', n: 7 };

test('every club and player has a recording in each voice', () => {
  for (const who of Object.keys(VOICES)) for (const l of leagues) for (const t of l.teams) {
    const how = `${t.id}, ${VOICES[who]}: see tools/voice/README.md`;
    assert.ok(existsSync(new URL(`../data/voice/${who}/teams/${t.id}.mp3`, import.meta.url)), how);
    const v = read(`voice/${who}/teams/${t.id}.json`); for (const k of ['name', 'lead', 'level', 'win']) assert.ok(v.team[k], how);
    for (const p of t.squad) assert.equal(v.names[`${p.n}-${p.name}`]?.length, 4, `${p.name}, ${how}`);
  }
});
test('each voice has the same kinds of line', () => {
  const [a, b] = Object.keys(VOICES).map((w) => Object.keys(read(`voice/${w}/lines.json`)).sort()); assert.deepEqual(a, b);
});
test('every line is in a recording that exists, and a kind with several takes is not all in one file', () => {
  for (const who of Object.keys(VOICES)) for (const [kind, all] of Object.entries(read(`voice/${who}/lines.json`))) {
    for (const l of all) assert.ok(existsSync(new URL(`../data/voice/${who}/lines-${l[3]}.mp3`, import.meta.url)), `${who} ${kind}`);
    if (all.length > 1) assert.ok(new Set(all.map((l) => l[3])).size > 1, `${who} ${kind} is all in one file`);
  }
});
test('while some recordings are missing, only lines that can be heard are picked', async () => {
  const b = await booth(PETER), only = lines.shot[2][3]; b.c.voice.has = (f) => f === 'lines-' + only;
  for (let i = 0; i < 20; i++) assert.equal(b.c.line('shot').file, 'lines-' + only);
});
test('a recording that fails to load is asked for again', async () => {
  const real = [globalThis.fetch, globalThis.setTimeout, console.warn], asked = {};
  globalThis.setTimeout = (f, ms) => real[1](f, ms > 15000 ? ms : 0); console.warn = () => {};
  globalThis.fetch = async (u) => { const f = String(u).split('/').at(-1); asked[f] = (asked[f] ?? 0) + 1; if (asked[f] < 3) throw new Error('offline'); return new Response('{"goal":[]}'); };
  try { const v = new Voice({}, 'british'); await v.load(['lens']); await Promise.all(Object.values(v.jobs)); for (let i = 1; i < 9; i++) assert.ok(v.has('lines-' + i)); assert.ok(v.lines && v.has('lens') && v.teams.lens); assert.equal(asked['lines-1.mp3'], 3); }
  finally { [globalThis.fetch, globalThis.setTimeout, console.warn] = real; }
});
test('a voice nobody knows, such as an old saved one, becomes the default', async () => {
  const v = new Voice({}, 'nobody'); assert.equal(v.who, 'british'); v.use('northern'); assert.equal(v.who, 'northern');
});
test('clubs without a recording are called without names', async () => {
  const b = await booth(PETER); b.c.voice.teams = {}; b.said.length = 0; await b.c.start([{ id: 'al-nassr' }, { id: 'real-madrid' }], b.line);
  b.wait(12); b.send({ type: 'goal', team: 0, p: 1, own: false, assist: -1, score: [1, 0] }); assert.match(b.said.at(-1), /goal/i);
  b.wait(14); const n = b.said.length; b.send({ type: 'sub', p: 1 }); assert.equal(b.said.length, n); assert.doesNotMatch(b.said.join(), /Up against|taking on/);
});
test('a goal names the scorer, then gives the score', async () => {
  const b = await booth(PETER); b.m.score = [1, 0]; b.send({ type: 'goal', team: 0, p: 1, own: false, assist: -1, score: [1, 0] });
  assert.match(b.said.at(-1), new RegExp(b.line[0][1].name)); b.wait(12); assert.ok(b.said.some((s) => /One nil/.test(s)), b.said.join(' | '));
});
test('Peter is called by name, and a renamed star is not called Peter', async () => {
  const b = await booth(PETER); b.send({ type: 'goal', team: 0, p: 4, own: false, assist: -1, score: [1, 0] }); assert.match(b.said.at(-1), /Peter/);
  const q = await booth({ ...PETER, name: 'Sam' }); for (let i = 1; i < 5; i++) q.send({ type: 'goal', team: 0, p: 4, own: false, assist: -1, score: [i, 0] }); assert.doesNotMatch(q.said.join(), /Peter/);
});
test('a third goal by the same player is a hat-trick', async () => {
  const b = await booth(PETER); for (let i = 1; i < 4; i++) { b.send({ type: 'goal', team: 0, p: 1, own: false, assist: -1, score: [i, 0] }); b.wait(14); } assert.match(b.said.join(), /hat-trick!/);
});
test('a goal cuts off small talk, and small talk never cuts off a goal', async () => {
  const b = await booth(PETER); b.send({ type: 'goal', team: 1, p: 6, own: false, assist: -1, score: [0, 1] }); const n = b.said.length;
  b.send({ type: 'tackle', p: 1 }, { type: 'shot', p: 4, power: 1 }, { type: 'control', p: 2 }); assert.equal(b.said.length, n);
});
test('names are shouted near the goal and spoken in midfield', async () => {
  const loud = async (x) => { const b = await booth(PETER), heard = []; b.wait(12); b.c.voice.play = (k) => { heard.push(k[0].text); return 1; }; b.c.busy = b.c.wait = 0; b.m.ball.x = x; b.send({ type: 'control', p: 1 }); return heard[0].endsWith('!'); };
  const { dirOf } = await import('../src/sim/index.js'), goal = 18 * dirOf({ ends: 1, period: 1 }, 0);
  assert.equal(await loud(goal), true); assert.equal(await loud(0), false); assert.equal(await loud(-goal), false);
});
test('every kind of event has a line', async () => {
  const kinds = ['save', 'post', 'miss', 'shot', 'super', 'overhead', 'smash', 'fire', 'fireout', 'foul', 'card', 'offside', 'penalty', 'sub', 'half', 'full'];
  for (const type of kinds) for (const p of [1, 4]) { const b = await booth(PETER); b.wait(12); const n = b.said.length; b.c.busy = 0; b.send({ type, p, shot: true, power: 20, close: true, colour: 'red', kind: 'corner' }); assert.equal(b.said.length, n + 1, type); }
});
