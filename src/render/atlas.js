// Paints one texture per player: face, skin, hair and kit. UV rectangles are [x, y, w, h] from the top left.
export const UV = {
  torso: [0, 0, 0.5, 0.5], sleeve: [0.5, 0, 0.25, 0.25], skin: [0.76, 0.01, 0.105, 0.23], glove: [0.885, 0.01, 0.105, 0.23],
  shorts: [0.5, 0.25, 0.5, 0.25], head: [0.5, 0.5, 0.5, 0.5],
  sock: [0, 0.5, 0.25, 0.25], hair: [0.01, 0.76, 0.23, 0.23], boot: [0.25, 0.5, 0.25, 0.25], trim: [0.26, 0.76, 0.1, 0.1],
};

const rgb = (h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; };
export const mix = (a, b, t) => { const x = rgb(a), y = rgb(b); return `rgb(${x.map((v, i) => Math.round(v + (y[i] - v) * t)).join(',')})`; };
const rgba = (h, a) => `rgba(${rgb(h).join(',')},${a})`;
const lum = (h) => { const [r, g, b] = rgb(h); return (r * 0.3 + g * 0.59 + b * 0.11) / 255; };
const FONT = '"Arial Narrow", "Helvetica Neue", Arial, sans-serif';

function pattern(g, x, y, w, h, kit, bands) {
  g.fillStyle = kit.shirt; g.fillRect(x, y, w, h);
  g.fillStyle = kit.shirt2;
  if (kit.pattern === 'stripes') for (let i = 0; i < bands; i++) g.fillRect(x + ((i * 2 + 0.5) * w) / (bands * 2), y, w / (bands * 2), h);
  if (kit.pattern === 'hoops') for (let i = 0; i < 4; i++) g.fillRect(x, y + ((i * 2 + 1) * h) / 8, w, h / 8);
}

export function paintAtlas(canvas, info, kit, look) {
  const S = canvas.width, g = canvas.getContext('2d');
  const box = (k) => UV[k].map((v) => v * S);
  g.setTransform(1, 0, 0, 1, 0, 0); g.globalAlpha = 1;
  const skin = look.skin;
  g.fillStyle = skin; g.fillRect(0, 0, S, S);

  // --- Shirt. Seam at the back centre: the front is the middle of the tile, the back is split over both ends.
  {
    const [x, y, w, h] = box('torso');
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    pattern(g, x, y, w, h, kit, 9);
    if (kit.pattern === 'half') { g.fillStyle = kit.shirt2; g.fillRect(x + w / 2, y, w / 2, h); }
    if (kit.pattern === 'sash') { g.strokeStyle = kit.shirt2; g.lineWidth = w * 0.09; g.beginPath(); g.moveTo(x + w * 0.33, y); g.lineTo(x + w * 0.68, y + h); g.stroke(); }
    // Side panels and soft shading for shape.
    for (const c of [0.25, 0.75]) { const s = g.createLinearGradient(x + (c - 0.09) * w, 0, x + (c + 0.09) * w, 0); s.addColorStop(0, 'rgba(0,0,0,0)'); s.addColorStop(0.5, 'rgba(0,0,0,.14)'); s.addColorStop(1, 'rgba(0,0,0,0)'); g.fillStyle = s; g.fillRect(x + (c - 0.09) * w, y, 0.18 * w, h); }
    const v = g.createLinearGradient(0, y, 0, y + h); v.addColorStop(0, 'rgba(255,255,255,.08)'); v.addColorStop(0.5, 'rgba(0,0,0,0)'); v.addColorStop(1, 'rgba(0,0,0,.14)'); g.fillStyle = v; g.fillRect(x, y, w, h);
    const busy = kit.pattern !== 'plain';
    const ink = kit.number, edge = lum(ink) > 0.5 ? 'rgba(0,0,0,.55)' : 'rgba(255,255,255,.75)';
    const text = (t, cx, cy, size, stretch = 1) => {
      g.font = `900 ${size}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle';
      g.save(); g.translate(cx, cy); g.scale(stretch, 1);
      if (busy) { g.lineJoin = 'round'; g.lineWidth = size * 0.16; g.strokeStyle = edge; g.strokeText(t, 0, 0); }
      g.fillStyle = ink; g.fillText(t, 0, 0); g.restore();
    };
    const num = String(info.n);
    // Back: number and name, drawn at both ends so they join up across the seam.
    for (const cx of [x, x + w]) {
      text(num, cx, y + h * 0.47, h * 0.36, 0.6);
      let size = h * 0.085; g.font = `900 ${size}px ${FONT}`;
      const wide = g.measureText(info.shirt).width; if (wide * 0.66 > w * 0.27) size *= (w * 0.27) / (wide * 0.66);
      text(info.shirt, cx, y + h * 0.235, size, 0.66);
    }
    text(num, x + w * 0.5, y + h * 0.42, h * 0.13, 0.62); // small number on the front
    // Made-up crest on the heart side.
    const bx = x + w * 0.575, by = y + h * 0.29, r = w * 0.021;
    g.fillStyle = kit.number; g.beginPath(); g.moveTo(bx - r, by - r); g.lineTo(bx + r, by - r); g.lineTo(bx + r, by + r * 0.3); g.quadraticCurveTo(bx, by + r * 1.9, bx - r, by + r * 0.3); g.fill();
    if (look.keeper) { g.fillStyle = 'rgba(255,255,255,.10)'; for (let i = 0; i < 9; i++) g.fillRect(x, y + (i * h) / 9, w, h / 40); }
    g.fillStyle = rgba(kit.sleeves === kit.shirt ? kit.shirt2 : kit.sleeves, 0.9); g.fillRect(x, y + h * 0.985, w, h * 0.015);
    g.restore();
  }
  { const [x, y, w, h] = box('sleeve'); g.fillStyle = kit.sleeves; g.fillRect(x, y, w, h); if (kit.pattern === 'hoops') pattern(g, x, y, w, h, kit, 3);
    g.fillStyle = kit.shirt2 !== kit.sleeves ? kit.shirt2 : kit.number; g.fillRect(x, y + h * 0.9, w, h * 0.06); }
  { const [x, y, w, h] = box('shorts'); g.fillStyle = kit.shorts; g.fillRect(x, y, w, h);
    const v = g.createLinearGradient(0, y, 0, y + h); v.addColorStop(0, 'rgba(0,0,0,.16)'); v.addColorStop(0.4, 'rgba(0,0,0,0)'); g.fillStyle = v; g.fillRect(x, y, w, h);
    g.fillStyle = rgba(kit.number, 0.7); g.fillRect(x, y + h * 0.955, w, h * 0.02);
    g.strokeStyle = 'rgba(0,0,0,.08)'; g.lineWidth = S / 200; for (let i = 0; i < 7; i++) { g.beginPath(); g.moveTo(x + ((i + 0.5) * w) / 7, y + h * 0.35); g.lineTo(x + ((i + 0.2) * w) / 7, y + h); g.stroke(); } }
  { const [x, y, w, h] = box('sock'); g.fillStyle = kit.socks; g.fillRect(x, y, w, h); g.fillStyle = rgba(kit.number, 0.85); g.fillRect(x, y + h * 0.06, w, h * 0.035); g.fillStyle = 'rgba(0,0,0,.05)'; for (let i = 0; i < 22; i++) g.fillRect(x + (i * w) / 22, y, w / 60, h); }
  { const [x, y, w, h] = box('boot'), c = info.boots ?? ['#f4f4f4', '#1b1b1e', '#e0402f', '#27b1e6', '#d6f03c', '#f07ab0'][info.n % 6];
    g.fillStyle = c; g.fillRect(x, y, w, h);
    g.fillStyle = 'rgba(20,20,24,.85)'; g.fillRect(x, y, w * 0.13, h); g.fillRect(x + w * 0.87, y, w * 0.13, h); // sole
    g.strokeStyle = lum(c) > 0.5 ? 'rgba(20,20,20,.7)' : 'rgba(255,255,255,.75)'; g.lineWidth = S / 260;
    for (let i = 0; i < 5; i++) { g.beginPath(); g.moveTo(x + w * 0.45, y + h * (0.4 + i * 0.05)); g.lineTo(x + w * 0.55, y + h * (0.42 + i * 0.05)); g.stroke(); } }
  { const [x, y, w, h] = UV.trim.map((v) => v * S); g.fillStyle = kit.sleeves !== kit.shirt ? kit.sleeves : kit.shirt2 !== kit.shirt ? kit.shirt2 : mix(kit.shirt, lum(kit.shirt) > 0.5 ? '#000000' : '#ffffff', 0.22); g.fillRect(x - 4, y - 4, w + 8, h + 8); }
  { const [x, y, w, h] = UV.glove.map((v) => v * S); g.fillStyle = '#f1f3f0'; g.fillRect(x - 2, y - 2, w + 4, h + 4); g.fillStyle = '#35c46a'; for (let i = 0; i < 4; i++) g.fillRect(x, y + (i * h) / 4, w, h / 12); }

  // --- Hair, with strands.
  {
    const [x, y, w, h] = UV.hair.map((v) => v * S);
    g.fillStyle = look.hair; g.fillRect(x - 5, y - 5, w + 10, h + 10);
    for (let i = 0; i < 150; i++) { const u = ((i * 0.618) % 1) * w; g.strokeStyle = i % 3 ? 'rgba(0,0,0,.22)' : 'rgba(255,235,210,.10)'; g.lineWidth = S / 500; g.beginPath(); g.moveTo(x + u, y); g.lineTo(x + u + Math.sin(i) * w * 0.05, y + h); g.stroke(); }
  }

  // --- Head. Tile covers 1.52 m to 1.80 m; the face is centred, the seam is at the back.
  {
    const [x, y, w, h] = box('head');
    // Metres sideways across the face to pixels, following the curve of the head.
    const X = (m) => x + w / 2 + (Math.sign(m) * w * Math.asin(Math.min(1, Math.pow(Math.abs(m) / 0.0753, 1.075)))) / (2 * Math.PI);
    const Y = (m) => y + ((1.8 - m) / 0.28) * h, k = h / 0.28; // k: pixels per metre of height
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    g.fillStyle = skin; g.fillRect(x, y, w, h);
    const dark = mix(skin, '#3a120a', 0.45), blot = (mx, my, rx, ry, col, a) => {
      g.save(); g.translate(X(mx), Y(my)); g.scale((rx * w * 2.02), ry * k);
      const q = g.createRadialGradient(0, 0, 0, 0, 0, 1); q.addColorStop(0, col.replace('rgb(', 'rgba(').replace(')', `,${a})`)); q.addColorStop(1, col.replace('rgb(', 'rgba(').replace(')', ',0)'));
      g.fillStyle = q; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
    };
    const warm = mix(skin, '#c43a26', 0.4);
    for (const s of [-1, 1]) {
      blot(s * 0.045, 1.655, 0.024, 0.02, warm, look.young ? 0.42 : 0.26);    // cheeks
      blot(s * 0.031, 1.6935, 0.021, 0.013, dark, 0.42);                       // eye sockets
      blot(s * 0.017, 1.668, 0.008, 0.02, dark, 0.22);                         // sides of the nose
      blot(s * 0.0085, 1.6455, 0.0052, 0.0034, 'rgb(40,12,8)', 0.75);          // nostrils
      blot(s * 0.066, 1.63, 0.02, 0.035, dark, 0.2);
    }
    blot(0, 1.651, 0.011, 0.008, warm, 0.35); blot(0, 1.641, 0.014, 0.004, dark, 0.4); blot(0, 1.606, 0.018, 0.006, dark, 0.3);
    blot(0, 1.565, 0.09, 0.02, dark, 0.5);
    // Beard and shaved shadow
    if (look.beard > 0.05) {
      g.save(); g.globalAlpha = Math.min(0.9, look.beard * 1.25);
      g.fillStyle = look.hair; g.filter = S >= 1024 ? 'blur(3px)' : 'none';
      g.beginPath(); g.moveTo(X(-0.072), Y(1.67)); g.quadraticCurveTo(X(-0.06), Y(1.64), X(-0.03), Y(1.638)); g.lineTo(X(0.03), Y(1.638)); g.quadraticCurveTo(X(0.06), Y(1.64), X(0.072), Y(1.67)); g.lineTo(X(0.076), Y(1.57)); g.lineTo(X(-0.076), Y(1.57)); g.fill();
      g.filter = 'none'; g.restore();
      blot(0, 1.622, 0.029, 0.013, skin.startsWith('#') ? mix(skin, skin, 0) : skin, 0.9);
    }
    // Eyes
    for (const s of [-1, 1]) {
      const cx = X(s * 0.031), cy = Y(1.6905), ew = 0.0133 * w * 2.02 * (look.young ? 1.1 : 1), eh = 0.006 * k * (look.young ? 1.3 : 1);
      const lid = () => { g.beginPath(); g.moveTo(cx - ew, cy + eh * 0.15 * 1); g.quadraticCurveTo(cx - ew * 0.2, cy - eh * 1.75, cx + ew, cy - eh * 0.1); g.quadraticCurveTo(cx + ew * 0.1, cy + eh * 1.45, cx - ew, cy + eh * 0.15); };
      g.save(); lid(); g.fillStyle = '#e9e4df'; g.fill(); g.clip();
      const ir = eh * 0.98, iris = g.createRadialGradient(cx, cy + ir * 0.3, 0, cx, cy, ir); iris.addColorStop(0, mix(look.eyes, '#c98a4a', 0.45)); iris.addColorStop(1, look.eyes); g.fillStyle = iris; g.beginPath(); g.arc(cx, cy - eh * 0.08, ir, 0, 7); g.fill();
      g.strokeStyle = 'rgba(0,0,0,.5)'; g.lineWidth = ir * 0.18; g.stroke();
      g.fillStyle = '#080606'; g.beginPath(); g.arc(cx, cy - eh * 0.08, ir * 0.46, 0, 7); g.fill();
      g.fillStyle = 'rgba(0,0,0,.28)'; g.fillRect(cx - ew, cy - eh * 1.6, ew * 2, eh * 0.75);
      g.fillStyle = 'rgba(255,255,255,.95)'; g.beginPath(); g.arc(cx + ir * 0.35, cy - eh * 0.42, ir * 0.2, 0, 7); g.fill();
      g.restore();
      g.strokeStyle = 'rgba(24,12,8,.9)'; g.lineWidth = eh * 0.34; g.beginPath(); g.moveTo(cx - ew, cy + eh * 0.15); g.quadraticCurveTo(cx - ew * 0.2, cy - eh * 1.75, cx + ew, cy - eh * 0.1); g.stroke();
      g.strokeStyle = mix(skin, '#2a0d06', 0.5); g.lineWidth = eh * 0.14; g.beginPath(); g.moveTo(cx - ew * 0.9, cy - eh * 0.9); g.quadraticCurveTo(cx, cy - eh * 2.3, cx + ew * 0.95, cy - eh * 0.9); g.stroke();
      // Brow
      const by = Y(1.7095), hb = 0.0024 * k; g.fillStyle = look.hair; g.globalAlpha = lum(look.hair) > 0.45 ? 0.6 : 0.88;
      const I = (m) => X(s * m); g.beginPath(); g.moveTo(I(0.0145), by + hb * 1.1); g.quadraticCurveTo(I(0.03), by - hb * 2.1, I(0.048), by + hb * 0.9); g.quadraticCurveTo(I(0.031), by - hb * 0.1, I(0.0155), by + hb * 2.5); g.fill(); g.globalAlpha = 1;
    }
    // Mouth
    const lip = mix(skin, '#a8322c', lum(skin) > 0.4 ? 0.42 : 0.24), my = Y(1.6215), mw = (look.smile ? 0.0275 : 0.0215) * w * 2.02, cx = X(0), u = 0.001 * k;
    const curve = look.smile ? 5.4 : 0.6; // how far the corners lift
    if (look.smile) {
      g.fillStyle = '#4a1512'; g.beginPath(); g.moveTo(cx - mw, my - curve * u); g.quadraticCurveTo(cx, my - 1.4 * u, cx + mw, my - curve * u); g.quadraticCurveTo(cx, my + 11.5 * u, cx - mw, my - curve * u); g.fill();
      g.save(); g.clip(); g.fillStyle = '#f7f3ea'; g.beginPath(); g.moveTo(cx - mw * 0.93, my - curve * u); g.quadraticCurveTo(cx, my - 1.4 * u, cx + mw * 0.93, my - curve * u); g.quadraticCurveTo(cx, my + 7.6 * u, cx - mw * 0.93, my - curve * u); g.fill();
      g.strokeStyle = 'rgba(120,90,80,.28)'; g.lineWidth = 0.4 * u; for (let i = -3; i <= 3; i++) { g.beginPath(); g.moveTo(cx + i * mw * 0.2, my - 5 * u); g.lineTo(cx + i * mw * 0.2, my + 4 * u); g.stroke(); } g.restore();
      g.strokeStyle = lip; g.lineCap = 'round'; g.lineWidth = 2.6 * u; g.beginPath(); g.moveTo(cx - mw, my - curve * u); g.quadraticCurveTo(cx, my - 2.6 * u, cx + mw, my - curve * u); g.stroke();
      g.lineWidth = 3.6 * u; g.beginPath(); g.moveTo(cx - mw * 0.96, my - (curve - 1) * u); g.quadraticCurveTo(cx, my + 12.6 * u, cx + mw * 0.96, my - (curve - 1) * u); g.stroke();
      if (!look.young) for (const s of [-1, 1]) { g.strokeStyle = mix(skin, '#3a120a', 0.4); g.lineWidth = 0.9 * u; g.beginPath(); g.moveTo(X(s * 0.02), Y(1.65)); g.quadraticCurveTo(X(s * 0.036), Y(1.642), X(s * 0.036), Y(1.625)); g.stroke(); }
    } else {
      g.fillStyle = lip; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx - mw * 0.3, my - 6.4 * u, cx, my - 4 * u); g.quadraticCurveTo(cx + mw * 0.3, my - 6.4 * u, cx + mw, my); g.quadraticCurveTo(cx, my + 10 * u, cx - mw, my); g.fill();
      g.strokeStyle = 'rgba(50,14,12,.7)'; g.lineWidth = 0.9 * u; g.beginPath(); g.moveTo(cx - mw, my); g.quadraticCurveTo(cx, my + 1.2 * u, cx + mw, my); g.stroke();
    }
    // Close-cropped hair is painted on the scalp.
    if (look.style !== 'bald') {
      const a = { buzz: 0.82, fade: 0.55 }[look.style] ?? 0.9;
      g.globalAlpha = a; g.fillStyle = look.hair;
      const side = Y(look.style === 'fade' ? 1.672 : 1.65), top = Y(1.755), dx = w * 0.13;
      g.filter = S >= 1024 ? 'blur(2px)' : 'none';
      g.beginPath(); g.moveTo(x - 5, y - 5); g.lineTo(x + w + 5, y - 5); g.lineTo(x + w + 5, side); g.lineTo(cx + w * 0.23, side); g.lineTo(cx + w * 0.2, Y(1.7)); g.lineTo(cx + dx, Y(1.735)); g.quadraticCurveTo(cx, top - h * 0.02, cx - dx, Y(1.735)); g.lineTo(cx - w * 0.2, Y(1.7)); g.lineTo(cx - w * 0.23, side); g.lineTo(x - 5, side); g.fill();
      g.filter = 'none'; g.globalAlpha = 1;
    }
    g.restore();
  }
}
