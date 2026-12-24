// A player's picture for the team and player screens: a real photo when there is one we may publish,
// otherwise a portrait of their body from the game. Peter gets his own photo (used with his parent's permission).
import { h } from './dom.js';
const url = (f) => new URL('../../' + f, import.meta.url).href;
const lists = {}; let index;
const json = (f) => fetch(url(f)).then((r) => (r.ok ? r.json() : null)).catch(() => null);
export const photoTeams = () => (index ??= json('data/photos/index.json').then((l) => l ?? (index = null, [])));
export async function photoList(teamId) { // { "Player name": [file, author, licence, Commons file name] }
  if (!(await photoTeams()).includes(teamId)) return {};
  return (await (lists[teamId] ??= json(`data/photos/${teamId}.json`))) ?? (delete lists[teamId], {});
}
const PETER = url('photos/star/peter.webp');
const isPeter = (p) => p.star && p.name.trim().toLowerCase() === 'peter'; // a friend who joins with a player of their own gets a portrait
export const commons = (file) => 'https://commons.wikimedia.org/wiki/File:' + encodeURIComponent(file.replace(/ /g, '_'));

export function face(app, p, kit) {
  const box = h('span.face', { 'aria-hidden': 'true' });
  const drawn = () => app.portraits.get(p, kit).then((c) => { const mine = h('canvas', { width: c.width, height: c.height }); mine.getContext('2d').drawImage(c, 0, 0); box.replaceChildren(mine); box.classList.add('in'); });
  if (isPeter(p)) box.replaceChildren(h('img', { alt: '', decoding: 'async', draggable: false, onload: () => box.classList.add('in'), onerror: drawn, src: PETER }));
  else if (p.star) drawn();
  else photoList(p.team).then((l) => {
    const f = l[p.name]; if (!f) return drawn();
    const img = h('img', { alt: '', decoding: 'async', draggable: false, onload: () => box.classList.add('in'), onerror: drawn, src: url(`photos/${p.team}/${f[0]}`) }); box.replaceChildren(img);
  });
  return box;
}
export async function photoCredit(p) {
  const f = !p.star && (await photoList(p.team))[p.name]; if (!f) return null;
  return h('a.credit', { href: commons(f[3]), target: '_blank', rel: 'noopener' }, `Photo: ${f[1] || 'Wikimedia Commons'}, ${f[2]}`);
}
