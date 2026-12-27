// Loads the commentator's recordings from data/voice and plays parts of them back to back.
// Each voice has its own folder there with the same lines in it. The first one is the default.
export const VOICES = { british: 'British', northern: 'Northern English' };
const at = (f) => new URL('../../data/voice/' + f, import.meta.url);
async function get(f, read) {
  const stop = new AbortController(), t = setTimeout(() => stop.abort(), SLOW);
  try { const r = await fetch(at(f), { signal: stop.signal }); if (!r.ok) throw new Error(r.status); return await read(r); } finally { clearTimeout(t); }
}

// Decoding at the recordings' own rate takes half the memory of the device's rate.
const OAC = window.OfflineAudioContext || window.webkitOfflineAudioContext;
let decoder;
function decode(bytes) {
  try { decoder ??= new OAC(1, 1, 24000); } catch { decoder = new OAC(1, 1, 44100); }
  return new Promise((ok, no) => { decoder.decodeAudioData(bytes, ok, no)?.catch(no); });
}

const PARTS = [1, 2, 3, 4, 5, 6, 7, 8].map((n) => 'lines-' + n); // the lines come in small files, each with some of every common kind
const TRIES = 4, SLOW = 20000, PATIENCE = 6000; // ms: a file that fails or hangs is asked for again; a match does not wait long for the rest

export class Voice {
  constructor(sound, who) { this.sound = sound; this.live = []; this.use(who); }
  use(who) { this.stop(); this.who = VOICES[who] ? who : Object.keys(VOICES)[0]; this.files = {}; this.teams = {}; this.lines = null; this.jobs = {}; this.want = []; } // what is still loading for the other voice ends up in the old lists
  // Ready when everything is in, or after a short wait with what there is. The rest keeps coming in.
  async load(ids) {
    this.want = [...new Set(ids)];
    for (const id in this.teams) if (!ids.includes(id)) { delete this.teams[id]; delete this.files[id]; } // keeps memory small on phones
    const clubs = this.want.flatMap((id) => [this.job(id + '.json'), this.job(id)]), index = this.job('lines.json'), parts = PARTS.map((id) => this.job(id));
    await Promise.race([Promise.all([index, ...clubs, ...parts]), new Promise((r) => setTimeout(r, PATIENCE))]);
  }
  // Loads one file, unless it is here or on its way.
  job(key) {
    const { who, files, teams, jobs } = this, json = key.endsWith('.json'), id = json ? key.slice(0, -5) : key, all = id === 'lines', line = all || PARTS.includes(id);
    if (json ? (all ? this.lines : teams[id]) : files[id]) return Promise.resolve();
    return (jobs[key] ??= (async () => {
      const f = `${who}/${line ? id : 'teams/' + id}${json ? '.json' : '.mp3'}`;
      for (let n = 1; n <= TRIES; n++) {
        try {
          const d = await get(f, json ? (r) => r.json() : (r) => r.arrayBuffer().then(decode)); if (jobs !== this.jobs) return;
          if (all) this.lines = d; else if (line || this.want.includes(id)) (json ? teams : files)[id] = d; return;
        } catch (e) { console.warn('Commentary:', f, e?.message); if (n < TRIES) await new Promise((r) => setTimeout(r, 1000 * n * n)); if (jobs !== this.jobs) return; }
      }
    })().finally(() => { delete jobs[key]; })); // the match goes on without it, and the next match asks again
  }
  has(file) { return !!this.files[file]; }
  // Returns how long the call lasts, also when sound is off, so that captions keep the same pace.
  // The heat (0 to 1) of the moment makes the call louder and leaves less breath between its parts.
  play(clips, heat = 0, delay = 0) {
    this.stop(); const s = this.sound, on = s.c?.state === 'running', gap = 0.14 - 0.1 * heat; let t = delay;
    for (const { file, s: from, d } of clips) { if (!this.files[file]) this.job(file); /* still missing: ask again */ if (on && this.files[file]) this.live.push(s.speak(this.files[file], t, from - 0.03, d + 0.1, 0.8 + 0.3 * heat)); t += d + gap; }
    if (this.live.length) s.duck(t, delay); return t;
  }
  stop() { for (const end of this.live) end(); this.live = []; }
}
