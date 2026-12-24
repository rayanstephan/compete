// Loads the commentator's recordings from data/voice and plays parts of them back to back.
// Each voice has its own folder there with the same lines in it. The first one is the default.
export const VOICES = { british: 'British', northern: 'Northern English' };
const at = (f) => new URL('../../data/voice/' + f, import.meta.url);
const get = async (f) => { const r = await fetch(at(f)); if (!r.ok) throw new Error(`${f}: ${r.status}`); return r; };

// Decoding at the recordings' own rate takes half the memory of the device's rate.
const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let decoder;
function decode(bytes) {
  try { decoder ??= new OAC(1, 1, 24000); } catch { decoder = new OAC(1, 1, 44100); }
  return new Promise((ok, no) => { decoder.decodeAudioData(bytes, ok, no)?.catch(no); });
}

export class Voice {
  constructor(sound, who) { this.sound = sound; this.live = []; this.use(who); }
  use(who) { this.stop(); this.who = VOICES[who] ? who : Object.keys(VOICES)[0]; this.files = {}; this.teams = {}; this.lines = null; } // what is still loading for the other voice ends up in the old lists
  async load(ids) {
    for (const id in this.teams) if (!ids.includes(id)) { delete this.teams[id]; delete this.files[id]; } // keeps memory small on phones
    const { who, files, teams } = this;
    const index = async (id, f) => { const d = await (await get(f + '.json')).json(); if (id !== 'lines') teams[id] = d; else if (files === this.files) this.lines = d; };
    const audio = async (id, f) => { files[id] = await decode(await (await get(f + '.mp3')).arrayBuffer()); };
    const jobs = ['lines', ...new Set(ids)].flatMap((id) => { const f = `${who}/${id === 'lines' ? id : 'teams/' + id}`; return [(id === 'lines' ? this.lines : this.teams[id]) ? null : index(id, f), this.files[id] ? null : audio(id, f)]; });
    for (const r of await Promise.allSettled(jobs)) if (r.status === 'rejected') console.warn('Commentary:', r.reason?.message); // the match goes on without it
  }
  // Returns how long the call lasts, also when sound is off, so that captions keep the same pace.
  // The heat (0 to 1) of the moment makes the call louder and leaves less breath between its parts.
  play(clips, heat = 0, delay = 0) {
    this.stop(); const s = this.sound, on = s.c?.state === 'running', gap = 0.14 - 0.1 * heat; let t = delay;
    for (const { file, s: from, d } of clips) { if (on && this.files[file]) this.live.push(s.speak(this.files[file], t, from - 0.03, d + 0.1, 0.8 + 0.3 * heat)); t += d + gap; }
    if (this.live.length) s.duck(t, delay); return t;
  }
  stop() { for (const end of this.live) end(); this.live = []; }
}
