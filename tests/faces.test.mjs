import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

const read = (f) => readFileSync(new URL('../' + f, import.meta.url), 'utf8'), json = (f) => JSON.parse(read(f));
const styles = new Set([...read('src/render/looks.js').split('export const STYLES = {')[1].split('\n};')[0].matchAll(/(?:^ {2}|\}, )(\w+): \{/gm)].map((m) => m[1]));
const sliders = (() => { const b = readFileSync(new URL('../assets/faces.bin', import.meta.url)); return JSON.parse(b.subarray(4, 4 + b.readUInt32LE(0)).toString()).names.length; })();

test('every measured look belongs to a player in the squad and is complete', () => {
  for (const f of readdirSync(new URL('../data/faces/', import.meta.url))) {
    const teams = new Map(json('data/leagues/' + f).teams.map((t) => [t.id, new Set(t.squad.map((p) => p.name))]));
    for (const [team, players] of Object.entries(json('data/faces/' + f))) for (const [name, l] of Object.entries(players)) {
      const who = `${team}/${name}`; assert.ok(teams.get(team)?.has(name), who + ' is not in the squad');
      assert.ok(styles.has(l.style), `${who}: no hair style called ${l.style}`);
      for (const k of ['hair', 'skin']) assert.match(l[k], /^#[0-9a-f]{6}$/, `${who}: ${k}`);
      assert.equal(l.beard.length, 4, who + ': beard'); if (l.face) assert.match(l.face, new RegExp(`^[A-Za-z0-9_-]{${sliders}}$`), who + ': face');
    }
  }
});
