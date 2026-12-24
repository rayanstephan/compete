// Club badges: the club's logo from logos/, or a made-up badge drawn from its colours and initials when there is no
// logo. To use another picture for a team, add "badge": "path.svg" to it in data/leagues/*.json.
import { hash } from '../data/teams.js';
import { loadLogo, logoSource } from '../data/logos.js';
const NS = 'http://www.w3.org/2000/svg';
const SHAPES = ['M50 4 L92 16 V52 C92 76 72 90 50 97 C28 90 8 76 8 52 V16 Z', 'M50 3 A47 47 0 1 1 49.9 3 Z', 'M8 8 H92 V56 C92 80 66 92 50 97 C34 92 8 80 8 56 Z', 'M50 3 L93 27 V73 L50 97 L7 73 V27 Z', 'M50 3 C64 12 80 12 92 9 C96 50 84 82 50 97 C16 82 4 50 8 9 C20 12 36 12 50 3 Z'];
const lum = (h) => { const n = parseInt(h.slice(1), 16); return ((n >> 16) * 0.3 + ((n >> 8) & 255) * 0.59 + (n & 255) * 0.11) / 255; };
let uid = 0;
export function badge(team, size = 48) {
  const i = new Image(size, size); i.className = 'badge'; i.alt = ''; i.draggable = false;
  i.onerror = () => i.replaceWith(drawnBadge(team, size)); i.src = logoSource(team); return i;
}
function drawnBadge(team, size) {
  const k = team.kits.home, a = team.kits.away, id = 'b' + ++uid, r = hash(team.id), shape = SHAPES[(r * SHAPES.length) | 0], style = ((r * 977) | 0) % 4;
  const c1 = k.shirt, c2 = [k.shirt2, k.shorts, k.number, a.shirt, '#14213d'].find((c) => Math.abs(lum(c) - lum(c1)) > 0.28) ?? '#ffffff', ink = lum(c1) > 0.55 ? '#10182c' : '#ffffff';
  const s = document.createElementNS(NS, 'svg'); s.setAttribute('class', 'badge'); s.setAttribute('viewBox', '0 0 100 100'); s.setAttribute('width', size); s.setAttribute('height', size); s.setAttribute('aria-hidden', 'true');
  const el = (n, o, p = s) => { const e = document.createElementNS(NS, n); for (const q in o) e.setAttribute(q, o[q]); p.append(e); return e; };
  const cp = el('clipPath', { id }); el('path', { d: shape }, cp); const g = el('g', { 'clip-path': `url(#${id})` });
  el('rect', { width: 100, height: 100, fill: c1 }, g);
  if (style === 0) el('rect', { x: 0, y: 0, width: 100, height: 30, fill: c2 }, g);
  if (style === 1) for (const x of [14, 42, 70]) el('rect', { x, y: 0, width: 14, height: 100, fill: c2, opacity: 0.85 }, g);
  if (style === 2) el('path', { d: 'M0 62 L100 22 V46 L0 86 Z', fill: c2 }, g);
  if (style === 3) el('circle', { cx: 50, cy: 50, r: 33, fill: 'none', stroke: c2, 'stroke-width': 7 }, g);
  el('rect', { x: 0, y: 38, width: 100, height: 27, fill: c1 }, g); el('path', { d: 'M0 38 H100 M0 65 H100', stroke: c2, 'stroke-width': 3 }, g);
  const t = el('text', { x: 50, y: 59.5, 'text-anchor': 'middle', 'font-size': team.short.length > 3 ? 21 : 25, 'font-weight': 900, 'font-family': 'Arial, sans-serif', fill: ink }, g); t.textContent = team.short;
  // A small star, crown-ish peak or ball at the foot, different per club.
  const f = ((r * 7919) | 0) % 3; if (f === 0) el('path', { d: 'M50 70 l3.5 7 7.7 1 -5.6 5.4 1.4 7.6 -7-3.7 -7 3.7 1.4-7.6 -5.6-5.4 7.7-1z', fill: style === 1 ? ink : c2 }, g); else if (f === 1) el('circle', { cx: 50, cy: 80, r: 7, fill: '#fff', stroke: '#10182c', 'stroke-width': 3 }, g); else el('path', { d: 'M38 84 V72 L45 78 L50 69 L55 78 L62 72 V84 Z', fill: style === 1 ? ink : c2 }, g);
  el('path', { d: shape, fill: 'none', stroke: '#0b1020', 'stroke-width': 4 }); el('path', { d: shape, fill: 'none', stroke: c2, 'stroke-width': 1.6, transform: 'translate(4 4) scale(.92)' });
  return s;
}

// The same badge as a loaded picture, for painting on a canvas or a 3D sign. Never fails: null if there is nothing to paint.
export async function badgeImage(team) {
  const logo = await loadLogo(team); if (logo) return logo;
  try {
    const b = drawnBadge(team, 512), i = new Image(); b.setAttribute('xmlns', NS);
    await new Promise((ok, no) => { i.onload = ok; i.onerror = no; i.src = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(new XMLSerializer().serializeToString(b)); }); return i;
  } catch { console.warn('No badge for', team.name); return null; }
}
