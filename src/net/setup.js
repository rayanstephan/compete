// Room settings and players' looks, checked before use: they arrive from other devices.
import { SKINS, findTeam, pickKits, pickLineup } from '../data/teams.js';
import { DEFAULT_STAR, starPlayer } from '../data/peter.js';
import { createMatch, createShootout, FORMATS, DIFFICULTY, SQUAD } from '../sim/index.js';
import { MAX_SIDE, NICKS } from './protocol.js';

export const HALVES = [60, 120, 240];
export const PLAYS = ['match', 'pens', 'free']; // a match, or taking turns at penalties or free kicks
const HEX = /^#[0-9a-f]{6}$/i, STYLES = ['curlytop', 'curly', 'short', 'fade', 'buzz', 'afro', 'long', 'bun', 'braids', 'bald'];
const from = (v, list, other) => (list.includes(v) ? v : other), whole = (v, a, b, other) => (Number.isInteger(v) && v >= a && v <= b ? v : other), colour = (v, other) => (HEX.test(v) ? v : other);

export const cleanSettings = (s) => ({
  play: from(s?.play, PLAYS, 'match'),
  format: from(s?.format, Object.keys(FORMATS).map(Number), 5), half: from(s?.half, HALVES, 120), difficulty: from(s?.difficulty, Object.keys(DIFFICULTY), 'easy'),
  wild: s?.wild === true, // Ridiculous Mode
  clubs: [0, 1].map((i) => String(s?.clubs?.[i] ?? '')),
});
// How many people fit on one side: everyone but the goalkeeper. In a shootout they take turns.
export const room = ({ play, format }) => (play === 'match' ? Math.min(4, FORMATS[format].n - 1) : MAX_SIDE);

// Your own player as the others will see them: a number, a height and picks from the look screen. No name.
// out: they would rather play with the club's real squad, so their own player is left off the team.
export const packStar = (s, plays = true) => ({ out: !plays, n: s.number, h: s.height, f: s.foot, b: s.boots, skin: s.look.skin, hair: s.look.hair, style: s.look.style, eyes: s.look.eyes });
export function unpackStar(me, person) {
  const d = DEFAULT_STAR, name = NICKS[person.nick] ?? 'Player';
  const s = starPlayer({ name, number: whole(me?.n, 1, 99, d.number), height: whole(me?.h, 130, 200, d.height), foot: from(me?.f, ['L', 'R'], 'R'), boots: colour(me?.b, d.boots),
    look: { ...d.look, skin: colour(me?.skin, SKINS[3]), hair: colour(me?.hair, d.look.hair), eyes: colour(me?.eyes, d.look.eyes), style: from(me?.style, STYLES, d.look.style) } });
  return { ...s, id: 'star-' + person.id };
}

// What the host sends at kick-off. Every device builds the same two sides from it.
export const makeGo = (settings, people) => ({ ...cleanSettings(settings), seed: Math.floor(Math.random() * 2 ** 31), stars: people.map((p) => ({ id: p.id, nick: p.nick, side: p.side, me: p.me })) });

export async function buildMatch(go) {
  const s = cleanSettings(go), teams = await Promise.all(s.clubs.map(findTeam));
  if (!teams[0] || !teams[1]) throw new Error('Unknown team');
  if (s.play !== 'match') return buildShootout(go, s, teams);
  const lineups = teams.map((t, side) => {
    const stars = (Array.isArray(go.stars) ? go.stars : []).filter((p) => p.side === side).slice(0, room(s)).filter((p) => p.me?.out !== true).map((p) => unpackStar(p.me, p));
    const line = pickLineup(t, s.format, stars[0] ?? null); // the first takes the wing, the rest fill in from the front
    for (const x of stars.slice(1)) { let at = line.length - 1; while (at > 0 && line[at].star) at--; line[at] = x; }
    return line;
  });
  const match = createMatch({ wild: s.wild, format: s.format, difficulty: s.difficulty, half: s.half, seed: whole(go.seed, 0, 2 ** 31, 1), humans: [],
    lineups: lineups.map((l) => l.map((p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star }))) });
  return { match, teams, lineups, kits: pickKits(teams[0], teams[1]) };
}

// Each side: a goalkeeper and five kickers. People kick as their own player, and someone alone on a side keeps goal as them too.
function buildShootout(go, s, teams) {
  const sides = [0, 1].map((side) => (Array.isArray(go.stars) ? go.stars : []).filter((p) => p.side === side).slice(0, MAX_SIDE)), takers = [];
  const lineups = teams.map((t, side) => {
    const by = (f) => [...t.squad].sort((a, b) => f(b) - f(a)), keep = by((p) => (p.pos === 'GK' ? 1000 : 0) + p.ratings.gk)[0], kick = by((p) => (p.pos === 'GK' ? -1000 : 0) + p.ratings.sho).slice(0, SQUAD - 1);
    const stars = sides[side].map((p) => (p.me?.out === true ? null : unpackStar(p.me, p))), any = stars.some(Boolean); takers.push(any ? stars.length : SQUAD - 1);
    return [stars.length === 1 && any ? stars[0] : keep, ...(any ? stars.map((x) => x ?? kick.shift()) : []), ...kick].slice(0, SQUAD);
  });
  const match = createShootout({ wild: s.wild, kind: s.play, difficulty: s.difficulty, seed: whole(go.seed, 0, 2 ** 31, 1), takers, people: sides.map((l) => l.map((p) => 'p' + p.id)),
    lineups: lineups.map((l) => l.map((p) => ({ id: p.id, ratings: p.ratings, height: p.height, foot: p.foot, star: p.star }))) });
  return { match, teams, lineups, kits: pickKits(teams[0], teams[1]) };
}
