// Paints one texture per player: skin, eyes, brows, beard, kit, boots. The layout matches tools/art/assemble.py:
// rectangles are [x, y, w, h] from the top left of the texture.
import * as T from '../../vendor/three.js';
import { logoNow } from '../data/logos.js';

export const UV = {
  head: [0, 0, 0.5, 0.5], front: [0.5, 0, 0.25, 0.36], back: [0.75, 0, 0.25, 0.36], sleeveL: [0.5, 0.36, 0.25, 0.14], sleeveR: [0.75, 0.36, 0.25, 0.14],
  shorts: [0, 0.5, 0.5, 0.22], sock: [0, 0.72, 0.2, 0.28], boot: [0.2, 0.72, 0.3, 0.28], limbs: [0.5, 0.5, 0.5, 0.22], hand: [0.5, 0.5, 0.22, 0.22], eye: [0.5, 0.72, 0.14, 0.14],
};
const asset = (f) => new URL('../../assets/' + f, import.meta.url).href;
const picture = (f) => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => no(new Error('Missing picture ' + f)); i.src = asset(f); });
const texture = (srgb) => Object.assign(new T.Texture(), { colorSpace: srgb ? T.SRGBColorSpace : T.NoColorSpace, anisotropy: 4 });
export const relief = texture(), shade = texture(); // shared by every player: cloth folds; open sky and shine
const PIC = {}, SKIN = { light: [232, 175, 144], tan: [209, 162, 135], dark: [91, 57, 39] };

export async function loadPaint() {
  const names = ['relief.png', 'shade.png', 'hairline.png', 'collar.png', 'eyes-brown.jpg', 'eyes-light.jpg', 'eyes-blue.jpg', 'eyes-green.jpg', ...Object.keys(SKIN).flatMap((k) => [`skin-${k}-head.jpg`, `skin-${k}-limbs.jpg`]), 'skin-peter-head.jpg', 'hairline-peter.png'];
  await Promise.all(names.map(async (n) => { PIC[n.split('.')[0]] = await picture(n); }));
  relief.image = PIC.relief; shade.image = PIC.shade; relief.needsUpdate = shade.needsUpdate = true;
}

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const lum = (h) => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';
let scratch; // for tinting pictures
function tinted(pic, color, w, h) {
  scratch ??= document.createElement('canvas'); scratch.width = w; scratch.height = h; const g = scratch.getContext('2d');
  g.drawImage(pic, 0, 0, w, h); g.globalCompositeOperation = 'source-in'; g.fillStyle = color; g.fillRect(0, 0, w, h); return scratch;
}

function pattern(g, x, y, w, h, kit, bands) {
  g.fillStyle = kit.shirt; g.fillRect(x, y, w, h); g.fillStyle = kit.shirt2;
  if (kit.pattern === 'stripes') for (let i = 0; i < bands; i++) g.fillRect(x + ((i * 2 + 0.5) * w) / (bands * 2), y, w / (bands * 2), h);
  if (kit.pattern === 'hoops') for (let i = 0; i < 4; i++) g.fillRect(x, y + ((i * 2 + 1) * h) / 8, w, h / 8);
}

function paintSkin(g, box, look) {
  const L = lum(look.skin), key = L > 0.68 ? 'light' : L > 0.3 ? 'tan' : 'dark', tint = (b) => rgb(look.skin).map((v, i) => v / SKIN[b][i]);
  for (const [n, k] of [[`skin-${key}-head`, 'head'], [`skin-${key}-limbs`, 'limbs']]) {
    let want = tint(key), base = SKIN[key]; const own = look.young && k === 'head'; if (own) { want = tint('light'); base = SKIN.light; } // Peter's own face is painted on the light base
    const [x, y, w, h] = box(k); g.drawImage(PIC[own ? 'skin-peter-head' : n], x, y, w, h);
    g.globalCompositeOperation = 'multiply'; g.fillStyle = `rgb(${want.map((v) => Math.round(255 * Math.min(1, v))).join(',')})`; g.fillRect(x, y, w, h);
    const more = want.map((v, i) => Math.max(0, Math.round((v - 1) * base[i] * 0.8))); if (more.some((v) => v > 1)) { g.globalCompositeOperation = 'lighter'; g.fillStyle = `rgb(${more.join(',')})`; g.fillRect(x, y, w, h); }
    g.globalCompositeOperation = 'source-over';
  }
}

function paintFace(g, box, look) {
  const [x, y, w, h] = box('head'), X = (u) => x + u * w, Y = (v) => y + v * h; let s = 11; const r = () => { s = (s * 16807) % 2147483647; return s / 2147483647; };
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
  const blot = (u, v, a, b, col) => { g.save(); g.translate(X(u), Y(v)); g.scale(a * w, b * h); const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, col); q.addColorStop(1, col.replace(/[\d.]+\)$/, '0)')); g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore(); };
  // Scalp under the hair
  const bald = look.style === 'bald', sc = tinted(look.young ? PIC['hairline-peter'] : PIC.hairline, look.hair, 256, 256); g.globalAlpha = bald ? 0.12 : 0.88; g.drawImage(sc, x, y, w, h); g.globalAlpha = 1;
  if (look.young) for (const k of [-1, 1]) blot(0.498 + k * 0.13, 0.63, 0.1, 0.1, 'rgba(214,84,48,.17)');
  // Brows, hair by hair
  const n = 190, hair = mix(look.hair, '#000000', 0.25);
  if (!look.young) for (const k of [-1, 1]) { // Peter's are in his own face picture
    blot(0.498 + k * 0.08, 0.412, 0.055, 0.016, rgba(look.hair, 0.4));
    for (let i = 0; i < n; i++) {
      const t = i / n, u = 0.032 + t * 0.09, arch = 0.414 - 0.012 * Math.sin(t * 2.2) + 0.022 * t * t, wide = 0.0105 * (1 - 0.75 * t * t), v = arch + (r() - 0.5) * wide * 1.6;
      g.strokeStyle = hair; g.globalAlpha = (0.22 + 0.34 * r()) * Math.min(1, 0.35 + t * 5) * Math.min(1, (1 - t) * 3.5); g.lineWidth = Math.max(0.6, w * 0.0019); g.beginPath(); g.moveTo(X(0.498 + k * u), Y(v)); g.lineTo(X(0.498 + k * (u + 0.012 + 0.006 * r())), Y(v - 0.012 * (1 - t * 1.35))); g.stroke();
    }
    g.globalAlpha = 1;
  }
  // Beard
  const beard = Math.min(1, look.beard ?? 0);
  if (beard > 0.05) {
    const hairs = Math.round(5200 * beard * (w / 512)), line = (u) => 0.70 + 0.10 * Math.cos(Math.min(1, Math.abs(u - 0.498) / 0.2) * Math.PI / 2) * -1 + 0.06;
    g.globalAlpha = 0.5 * beard; for (const k of [-1, 1]) blot(0.498 + k * 0.13, 0.8, 0.09, 0.13, rgba(look.hair, 0.8)); blot(0.498, 0.87, 0.15, 0.06, rgba(look.hair, 0.9)); blot(0.498, 0.7, 0.06, 0.016, rgba(look.hair, 0.8));
    g.strokeStyle = hair; g.lineWidth = Math.max(0.5, w * 0.0018);
    for (let i = 0; i < hairs; i++) {
      const a = (r() - 0.5) * 0.46, u = 0.498 + a, side = Math.abs(a) / 0.23, top = side > 0.5 ? 0.76 - 0.24 * (side - 0.5) * 2 : 0.76 + (0.5 - side) * 0.11, v = top + Math.pow(r(), 1.3) * (0.955 - top), lip = Math.abs(a) < 0.062 && r() < 0.35;
      const vv = lip ? 0.688 + r() * 0.03 : v; if (!lip && Math.hypot(a / 0.066, (v - 0.765) / 0.055) < 1) continue;
      g.globalAlpha = (0.25 + 0.5 * r()) * Math.min(1, beard * 1.6) * Math.min(1, (vv - (lip ? 0.68 : top)) * 30 + 0.2); g.beginPath(); g.moveTo(X(u), Y(vv)); g.lineTo(X(u + a * 0.01), Y(vv + 0.008)); g.stroke();
    }
    g.globalAlpha = 1;
  }
  g.restore();
  // Eyes
  { const [ex, ey, ew, eh] = box('eye'), [R, G, B] = rgb(look.eyes), kind = B > R * 1.05 ? 'eyes-blue' : G > R ? 'eyes-green' : R > 110 ? 'eyes-light' : 'eyes-brown'; g.drawImage(PIC[kind], ex, ey, ew, eh);
    if (look.young) { g.globalCompositeOperation = 'lighter'; g.fillStyle = 'rgb(8,13,9)'; g.fillRect(ex, ey, ew, eh); g.globalCompositeOperation = 'source-over'; } }
}

export function paintAtlas(canvas, info, kit, look) {
  const S = canvas.width, g = canvas.getContext('2d'), box = (k) => UV[k].map((v) => v * S);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1; g.globalCompositeOperation = 'source-over'; g.fillStyle = look.skin; g.fillRect(0, 0, S, S);
  paintSkin(g, box, look); paintFace(g, box, look);

  const trim = kit.sleeves !== kit.shirt ? kit.sleeves : kit.shirt2 !== kit.shirt ? kit.shirt2 : mix(kit.shirt, lum(kit.shirt) > 0.5 ? '#000000' : '#ffffff', 0.22);
  // --- Shirt: a front and a back panel, shoulders at the top. The back is laid out as seen from inside, so its text is drawn mirrored.
  for (const side of ['front', 'back']) {
    const [x, y, w, h] = box(side), cx = x + w / 2;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    pattern(g, x, y, w, h, kit, 5);
    if (kit.pattern === 'half') { g.fillStyle = kit.shirt2; g.fillRect(side === 'front' ? cx : x, y, w / 2, h); }
    if (kit.pattern === 'sash') { g.strokeStyle = kit.shirt2; g.lineWidth = w * 0.17; g.beginPath(); const f = side === 'front' ? 1 : -1; g.moveTo(cx - f * w * 0.36, y); g.lineTo(cx + f * w * 0.36, y + h); g.stroke(); }
    const plain = kit.pattern === 'plain'; // fine shadow stripes in the weave
    if (plain) { g.fillStyle = lum(kit.shirt) > 0.5 ? 'rgba(0,0,0,.022)' : 'rgba(255,255,255,.03)'; for (let i = 0; i < 14; i++) g.fillRect(x + (i * w) / 14, y, w / 28, h); }
    for (const e of [0, 1]) { g.fillStyle = trim; g.globalAlpha = 0.85; g.fillRect(x + e * w - (e ? w * 0.035 : 0), y + h * 0.3, w * 0.035, h * 0.7); g.globalAlpha = 1; } // side piping
    const ink = kit.number, edge = lum(ink) > 0.5 ? 'rgba(0,0,0,.6)' : 'rgba(255,255,255,.8)';
    const text = (t, tx, ty, size, stretch = 1) => { g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.save(); g.translate(tx, ty); g.scale(side === 'back' ? -stretch : stretch, 1); if (!plain) { g.lineJoin = 'round'; g.lineWidth = size * 0.14; g.strokeStyle = edge; g.strokeText(t, 0, 0); } g.fillStyle = ink; g.fillText(t, 0, 0); g.restore(); };
    if (side === 'back') {
      let size = h * 0.085; g.font = `900 ${size}px ${FONT}`; const wide = g.measureText(info.shirt).width; if (wide * 1.15 > w * 0.56) size *= (w * 0.56) / (wide * 1.15);
      text(info.shirt, cx, y + h * 0.2, size, 1.15); text(String(info.n), cx, y + h * 0.42, h * 0.33, 1.1);
    } else {
      text(String(info.n), cx - w * 0.13, y + h * 0.29, h * 0.085, 1.1);
      const bx = cx + w * 0.15, by = y + h * 0.285, r = w * 0.042, logo = logoNow(kit.club); // the club's logo over the heart, or a made-up crest
      if (logo) { const d = w * 0.15; g.imageSmoothingQuality = 'high'; g.drawImage(logo, bx - d / 2, by - d / 2, d, d); }
      else { g.fillStyle = kit.number; g.beginPath(); g.moveTo(bx - r, by - r); g.lineTo(bx + r, by - r); g.lineTo(bx + r, by + r * 0.3); g.quadraticCurveTo(bx, by + r * 1.9, bx - r, by + r * 0.3); g.fill();
      g.fillStyle = kit.shirt; g.beginPath(); g.arc(bx, by - r * 0.1, r * 0.42, 0, 7); g.fill(); }
    }
    g.fillStyle = rgba(kit.sleeves === kit.shirt ? kit.shirt2 : kit.sleeves, 0.9); g.fillRect(x, y + h * 0.978, w, h * 0.022);
    g.restore();
  }
  { const [x, y, w, h] = box('front'); const c = tinted(PIC.collar, trim, Math.round(w * 2), Math.round(h)); g.drawImage(c, x, y, w * 2, h); }
  for (const k of ['sleeveL', 'sleeveR']) {
    const [x, y, w, h] = box(k); g.fillStyle = look.keeper ? kit.shirt : kit.sleeves; g.fillRect(x, y, w, h); if (kit.pattern === 'hoops') pattern(g, x, y, w, h, kit, 3);
    g.fillStyle = kit.shirt2 !== kit.sleeves ? kit.shirt2 : trim; g.fillRect(x, y + h * 0.88, w, h * 0.12);
  }
  if (look.keeper) { // long sleeves and gloves
    const [x, y, w, h] = box('limbs'); g.fillStyle = kit.shirt; g.fillRect(x + w * 0.44, y, w * 0.28, h); g.fillStyle = '#eef1ec'; g.fillRect(x, y, w * 0.44, h); g.fillStyle = '#31c065'; for (let i = 0; i < 5; i++) g.fillRect(x, y + (i * h) / 5, w * 0.44, h / 16); }
  { const [x, y, w, h] = box('shorts'); g.fillStyle = kit.shorts; g.fillRect(x, y, w, h);
    const line = kit.shirt === kit.shorts ? kit.number : kit.shirt; g.fillStyle = rgba(line, 0.9); g.fillRect(x, y + h * 0.965, w, h * 0.035); for (const c of [0.25, 0.75]) g.fillRect(x + w * (c - 0.012) , y, w * 0.024, h);
    g.font = `900 ${h * 0.17}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = kit.shorts === kit.number ? line : lum(kit.shorts) > 0.5 === lum(kit.number) > 0.5 ? (lum(kit.shorts) > 0.5 ? '#111111' : '#ffffff') : kit.number; g.fillText(String(info.n), x + w * 0.635, y + h * 0.72); }
  { const [x, y, w, h] = box('sock'); g.fillStyle = kit.socks; g.fillRect(x, y, w, h); g.fillStyle = kit.socks === kit.number ? rgba(kit.shirt, 0.9) : rgba(kit.number, 0.85); g.fillRect(x, y + h * 0.07, w, h * 0.03); g.fillRect(x, y + h * 0.13, w, h * 0.03);
    g.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 30; i++) g.fillRect(x + (i * w) / 30, y, w / 80, h); }
  { // Boots: length runs toe to heel, height runs sole, outside, top (the middle), inside, sole.
    const [x, y, w, h] = box('boot'), c = info.boots ?? ['#f4f4f4', '#1b1b1e', '#e0402f', '#27b1e6', '#d6f03c', '#f07ab0'][info.n % 6], dark = lum(c) > 0.45, ink = dark ? 'rgba(22,22,26,.9)' : 'rgba(245,245,245,.92)';
    g.fillStyle = c; g.fillRect(x, y, w, h); const q = g.createLinearGradient(x, 0, x + w, 0); q.addColorStop(0, 'rgba(255,255,255,.16)'); q.addColorStop(1, 'rgba(0,0,0,.2)'); g.fillStyle = q; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(24,24,28,.95)'; g.fillRect(x, y, w, h * 0.15); g.fillRect(x, y + h * 0.85, w, h * 0.15);
    g.fillStyle = ink; for (const f of [1, -1]) { g.beginPath(); const m = y + h * 0.5; g.moveTo(x + w * 0.38, m + f * h * 0.32); g.quadraticCurveTo(x + w * 0.6, m + f * h * 0.3, x + w * 0.86, m + f * h * 0.17); g.quadraticCurveTo(x + w * 0.6, m + f * h * 0.24, x + w * 0.38, m + f * h * 0.32); g.fill(); }
    g.fillStyle = dark ? 'rgba(0,0,0,.18)' : 'rgba(255,255,255,.16)'; g.fillRect(x + w * 0.42, y + h * 0.44, w * 0.3, h * 0.12);
    g.strokeStyle = ink; g.lineWidth = S / 300; for (let i = 0; i < 6; i++) { const u = x + w * (0.44 + i * 0.045); g.beginPath(); g.moveTo(u, y + h * 0.445); g.lineTo(u + w * 0.015, y + h * 0.555); g.stroke(); } }
}
