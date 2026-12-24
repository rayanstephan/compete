// Sharing the game, or a room in it: the device's own share sheet, or else a copied link.
// Only the game's name, its link and a room code ever go out. Nothing about the person sharing.
import { h } from './dom.js';

// The game's plain address, without anything else that was in the address bar. `keep` names settings
// that must survive, for trying things out on one computer.
export function shareLink(href, code = '', keep = []) {
  const from = new URL(href), to = new URL('.', from); to.search = to.hash = '';
  for (const k of keep) if (from.searchParams.has(k)) to.searchParams.set(k, from.searchParams.get(k));
  if (code) to.searchParams.set('join', code); return to.href;
}
export const message = (code) => (code ? `Come and play ComPete with me! Open the link to join my room. The room code is ${code}.` : 'Come and play ComPete, a soccer game you can play in your browser.');

const LOCAL = ['localhost', '127.0.0.1'];
export async function share(button, code = '') {
  const url = shareLink(location.href, code, LOCAL.includes(location.hostname) ? ['server'] : []), text = message(code);
  if (navigator.share) try { await navigator.share({ title: 'ComPete', text, url }); return; } catch (e) { if (e.name === 'AbortError') return; } // they closed the sheet
  try { await navigator.clipboard.writeText(url); said(button, 'Link copied'); } catch { show(url); }
}
function said(button, words) { const s = button.querySelector('span') ?? button; if (button.classList.contains('said')) return; const was = s.textContent; s.textContent = words; button.classList.add('said'); setTimeout(() => { s.textContent = was; button.classList.remove('said'); }, 2500); }
// A box with an arrow leaving it.
export function shareIcon() {
  const NS = 'http://www.w3.org/2000/svg', s = document.createElementNS(NS, 'svg'), p = document.createElementNS(NS, 'path'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('aria-hidden', 'true');
  p.setAttribute('d', 'M12 15V3M7.5 7 12 2.5 16.5 7M8 10.5H5V21h14V10.5h-3'); s.append(p); return s;
}

// Some browsers allow neither: show the link so it can be copied by hand.
function show(url) {
  const box = h('input.sharelink', { type: 'text', readOnly: true, value: url, 'aria-label': 'Link to the game', onfocus: () => box.select() }), close = () => d.remove();
  const d = h('div.sharebox', { role: 'dialog', 'aria-label': 'Share the game', onclick: (e) => { if (e.target === d) close(); } }, h('div.panel.slim', h('h2', 'Share this link'), box, h('p.note', 'Hold the link to copy it.'), h('button.big', { onclick: close }, 'Done')));
  document.body.append(d); box.focus();
}
