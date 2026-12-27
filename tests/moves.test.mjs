import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const buf = readFileSync(new URL('../assets/moves.bin', import.meta.url)), n = buf.readUInt32LE(0), head = JSON.parse(buf.subarray(4, 4 + n).toString());

test('every recorded movement is whole and says what the game needs to place it', () => {
  assert.equal(buf.length, 4 + n + head.frames * (19 * 6 + 12 + 1));
  const by = (type) => head.clips.filter((c) => c.type === type); let at = 0;
  for (const c of head.clips) { assert.equal(c.at, at, c.name); at += c.n; }
  assert.equal(at, head.frames);
  for (const c of by('dive')) assert.ok(c.push < c.hit && c.hit < c.land && c.land < c.n / 30 && c.hip > 0 && Math.abs(c.side) === 1, c.name);
  for (const c of by('pen')) assert.ok(c.hit < c.n / 30 && c.ball.length === 2 && c.pace > 0, c.name);
  for (const c of by('party')) assert.ok(Number.isFinite(c.face) && c.go >= 0, c.name);
  assert.ok(by('dive').length > 1 && by('pen').length > 1 && by('party').length > 1, 'enough of each that they do not repeat');
  for (const name of ['roar', 'sad', 'wait']) assert.ok(by('react').some((c) => c.name === name), name);
});
