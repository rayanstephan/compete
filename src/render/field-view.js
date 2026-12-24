// The match camera down the field: high behind your team's attack, looking up the pitch at the goal you are shooting at.
// It never turns while the ball is in play. The ball changes hands every few seconds, and a camera that swung round each
// time would turn the controls over under the thumb. Teams change ends at half-time, and only then does it change ends too.
// All it does is work out where to stand and look; view.js moves the camera and input.js turns the controls to match.
const lerp = (a, b, t) => a + (b - a) * t, clamp = (v, a, b) => Math.min(b, Math.max(a, v));

// back, high: metres behind and above the spot it follows, at 5 a side, and how much more on the bigger pitches.
// lead: how far ahead of the ball that spot is when your team has it, and when they have it (behind the ball, to show who is defending)
// look: metres beyond that spot to aim at.   stand: how far behind your own goal line it may go: just in front of the first row
export const FIELD = { back: 15.5, high: 9.6, seven: 1.14, eleven: 1.32, lead: [1.5, -4], look: 4, stand: 8.6 };

// d: +1 or -1, the way your team attacks along x.   b: the ball.   me: the player you steer, or null.
// near: 1, or less to go closer.   low: 0..1, down to eye level.   own: 1 while your team has the ball, 0 while they do, or between.
export function fieldView({ P, d, b, me = null, aspect, own = 1, near = 1, low = 0 }) {
  const tall = clamp((1.2 - aspect) / 0.7, 0, 1), size = (P.length > 80 ? FIELD.eleven : P.length > 60 ? FIELD.seven : 1) * (1 + tall * 0.25), X = P.length / 2, Z = P.width / 2;
  const close = near < 0.7, u = b.x * d, z = clamp(b.z, -Z, Z);
  let at = u + (close ? 0 : (lerp(FIELD.lead[1], FIELD.lead[0], own) - (aspect > 1.75 || tall ? 2 : 0)) * size); // phones: the ball higher up, clear of the words at the bottom
  if (me && !close) at = Math.min(at, me.x * d + 2.5 * size); // never leave your own player behind, or under the thumbs
  at = clamp(at, -X - 2, X - 5 * size * near);
  // Out on the wing near their goal, stand back and to the middle so that the goal stays in the picture. At your own end there is no room behind: go up instead.
  const deep = close ? 0 : clamp((u - X * 0.35) / (X * 0.45), 0, 1), home = close ? 0 : clamp((-u - X * 0.5) / (X * 0.4), 0, 1), wide = Math.abs(z) / Z;
  let across = z * (close ? 1 : lerp(0.86, 0.6, Math.max(deep, home))); if (me && !close) across = lerp(across, me.z, 0.25);
  const back = (FIELD.back * size + deep * wide * 6) * near, from = Math.max(at - back, -X - FIELD.stand);
  const high = lerp(FIELD.high * size * near, 1.9, low) + (deep * wide * 1.5 + home * 3 * size) * near, to = at + lerp(FIELD.look * size * near, 0, low);
  const fov = lerp(aspect > 1.75 ? 36 : 41, 56, tall), drop = Math.atan2(high, to - from), depth = (u - from) * Math.cos(drop) + high * Math.sin(drop), half = depth * Math.tan((fov * Math.PI) / 360) * aspect * 0.72;
  if (!close && me) { const w = half * 0.8; across = clamp(across, me.z - w, me.z + w); }
  if (!close) across = clamp(across, z - half, z + half); // and the ball always is, on a narrow screen too
  return { pos: [from * d, high, across], look: [to * d, low * 1.05, across - (close ? 0 : clamp(across * 0.08, -0.6, 0.6))], fov };
}
