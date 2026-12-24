// Draw a shot with a finger (or the mouse): where it lifts is the target, a quick stroke is a hard kick, a bent line bends the ball.
// Knows nothing about the game. Works on a list of { x, y, t } in screen pixels and milliseconds.
const clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// size: the shorter side of the screen in pixels. Returns null if it was only a tap or went downwards.
export function readStroke(points, size) {
  const a = points[0], z = points[points.length - 1]; if (!a || points.length < 3) return null;
  const dx = z.x - a.x, dy = z.y - a.y, L = Math.hypot(dx, dy); if (L < size * 0.06 || dy > -size * 0.03) return null;
  // Speed over the liveliest part of the stroke, so that resting before or after it does not count.
  const V = []; for (let i = 0, j = 0; j < points.length; j++) { while (points[j].t - points[i].t > 90) i++; const dt = points[j].t - points[i].t; if (dt > 25) V.push(Math.hypot(points[j].x - points[i].x, points[j].y - points[i].y) / dt); }
  const speed = (Math.max(0, ...V, L / Math.max(60, z.t - a.t)) * 1000) / size; // screens a second
  let bow = 0; for (const p of points) { const d = ((p.x - a.x) * -dy + (p.y - a.y) * dx) / L; if (Math.abs(d) > Math.abs(bow)) bow = d; } // furthest from the straight line; right of it is positive
  const bend = bow / L;
  return { x: z.x, y: z.y, from: a, power: clamp((speed - 0.5) / 4.2, 0.05, 1), curl: Math.abs(bend) < 0.045 ? 0 : clamp((bend - Math.sign(bend) * 0.045) * 4.2, -1, 1) };
}

// Follows one finger on `el`. on.start(point), on.move(points), on.end(points).
export function followFinger(el, on) {
  let id = null, points = [];
  const at = (e) => ({ x: e.clientX, y: e.clientY, t: e.timeStamp });
  const end = (e) => { if (e.pointerId !== id) return; id = null; if (e.type === 'pointerup') { points.push(at(e)); on.end?.(points); } else on.cancel?.(); };
  el.addEventListener('pointerdown', (e) => { if (id !== null || e.button > 0) return; e.preventDefault(); id = e.pointerId; try { el.setPointerCapture(id); } catch { /* gone already */ } points = [at(e)]; on.start?.(points[0]); });
  el.addEventListener('pointermove', (e) => { if (e.pointerId !== id) return; e.preventDefault(); for (const q of e.getCoalescedEvents?.() ?? []) points.push(at(q)); if (points[points.length - 1].t < e.timeStamp) points.push(at(e)); on.move?.(points); });
  el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
}
