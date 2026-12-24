// Copying a match to another device, and changing who is playing while it runs.
import { newController } from './control.js';

// Everything that decides what happens next. Left out: what step() works out again by itself.
export function saveMatch(m) {
  const { pred, events, useBuffer, steered, ...rest } = m;
  return rest;
}
// Turns a saved copy back into a match that step() can carry on with. Pass `into` to reuse an object.
export function loadMatch(saved, into = {}) {
  for (const k of Object.keys(into)) if (!(k in saved)) delete into[k];
  return attach(Object.assign(into, structuredClone(saved), { pred: [], predT: 0, events: [], steered: {} }));
}
export function attach(m) {
  m.useBuffer = (p) => { const c = m.controllers[m.steered[p.i] - 1]; if (c) { if (!c.buffer) c.charge = -1; c.buffer = null; } };
  return m;
}
// people: [{ team, name }]. Anyone already playing carries on, the computer takes over from the rest.
export function setHumans(m, people) {
  m.controllers = people.map((h) => m.controllers.find((c) => c.name === h.name && c.team === h.team) ?? newController(h.team, h.name));
  m.human = [0, 1].map((t) => m.controllers.some((c) => c.team === t));
}
