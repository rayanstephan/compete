// Club logos: logos/<team id>.webp, 512 by 512 with a clear background. Everything that shows a club asks here or
// ui/badge.js, so deleting a file is enough to go back to that club's made-up badge.
const url = (id) => new URL(`../../logos/${id}.webp`, import.meta.url).href;
const cache = new Map(), ready = new Map();

export const logoSource = (team) => team.badge ?? url(team.id);
// The loaded picture, or null when there is none. Never fails.
export function loadLogo(team) {
  const src = logoSource(team);
  if (!cache.has(src)) cache.set(src, new Promise((ok) => {
    const i = new Image(); i.onload = () => { ready.set(src, i); ok(i); }; i.onerror = () => { cache.delete(src); ok(null); }; i.src = src;
  }));
  return cache.get(src);
}
export const logoNow = (team) => (team && ready.get(logoSource(team))) || null; // only if it has loaded already
