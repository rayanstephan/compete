// Match sounds: crowd, kicks, whistle, net and post. The recordings are in data/sounds; swap a file there to change a sound.
const AC = window.AudioContext || window.webkitAudioContext;
const FILES = ['crowd', 'goal-1', 'goal-2', 'goal-3', 'ooh-1', 'ooh-2', 'applause', 'cheer', 'chant', 'kicks', 'net', 'post', 'whistle-1', 'whistle-2', 'whistle-3'];
const LOOP = [0.5, 24.5], KICKS = 5, KICK = 0.25; // seconds: the part of crowd.mp3 that repeats, and the length of each kick in kicks.mp3
const VERSIONS = { goal: 3, ooh: 2 }; // takes of the same moment, so that it does not sound the same every time
const between = (a, b) => a + Math.random() * (b - a);

export class Sound {
  constructor() { this.on = true; this.files = {}; this.shouts = new Set(); try { this.on = localStorage.getItem('compete.sound') !== 'off'; } catch { /* default on */ } }
  // Browsers only allow sound after a tap or key press.
  unlock() {
    if (!AC) return;
    if (!this.c) this.build();
    if (this.c.state !== 'running') this.c.resume?.().catch(() => {});
  }
  setOn(v) { this.on = v; try { localStorage.setItem('compete.sound', v ? 'on' : 'off'); } catch { /* ignore */ } if (this.out) this.out.gain.setTargetAtTime(v ? 0.9 : 0, this.c.currentTime, 0.05); }
  build() {
    const c = (this.c = new AC()), gain = (v, to) => { const g = c.createGain(); g.gain.value = v; g.connect(to); return g; };
    const lim = c.createDynamicsCompressor(); lim.threshold.value = -9; lim.ratio.value = 14; lim.knee.value = 6; lim.attack.value = 0.002; lim.release.value = 0.15; lim.connect((this.master = gain(0.8, c.destination))); // keeps a goal roar from crackling
    this.out = gain(this.on ? 0.9 : 0, lim); this.pitch = gain(1, this.out); this.voice = gain(1.15, this.out);
    this.stand = gain(1, this.out); this.murmur = gain(0, this.stand); // everything from the crowd goes through the stand, which drops while the commentator speaks
    this.nextChant = between(20, 40); this.load();
  }
  async load() {
    await Promise.all(FILES.map(async (f) => {
      try {
        const r = await fetch(new URL(`../../data/sounds/${f}.mp3`, import.meta.url)); if (!r.ok) throw new Error(r.status); const bytes = await r.arrayBuffer();
        this.files[f] = await new Promise((ok, no) => { this.c.decodeAudioData(bytes, ok, no)?.catch(no); });
      } catch (e) { console.warn('Sound:', f, e?.message); }
    }));
    if (!this.files.crowd) return;
    const s = this.c.createBufferSource(); s.buffer = this.files.crowd; s.loop = true; [s.loopStart, s.loopEnd] = LOOP; s.connect(this.murmur); s.start(0, between(...LOOP));
  }

  // --- playing
  play(file, { v = 1, rate = 1, to = this.pitch, delay = 0, from = 0, len } = {}) {
    const b = this.files[file]; if (!b || this.c.state !== 'running') return null;
    const c = this.c, s = c.createBufferSource(), g = c.createGain(); s.buffer = b; s.playbackRate.value = rate; g.gain.value = v; s.connect(g); g.connect(to); s.start(c.currentTime + delay, from, len ?? b.duration);
    return { s, g };
  }
  kick(v, rate = 1) { this.play('kicks', { v, rate: rate * between(0.94, 1.06), from: ((Math.random() * KICKS) | 0) * KICK, len: KICK }); }
  whistle(times = 1, v = 0.5) { this.play('whistle-' + times, { v }); }
  shout(file, v, delay = 0) { // the crowd reacts; a new reaction takes over from the last
    this.hush(0.25); const n = VERSIONS[file]; if (n) { const i = (this.turn = (this.turn ?? (Math.random() * 6) | 0) + 1) % n; file += '-' + (i + 1); }
    const p = this.play(file, { v, to: this.stand, delay, rate: between(0.97, 1.03) }); if (p) { this.shouts.add(p); p.s.onended = () => this.shouts.delete(p); }
  }
  hush(t) { for (const { s, g } of this.shouts) { g.gain.setTargetAtTime(0, this.c.currentTime, t); s.stop(this.c.currentTime + t * 5); } this.shouts.clear(); }
  // One part of the commentary: plays len seconds of a recording and returns a function that cuts it off.
  speak(buffer, delay, from, len, volume = 1) {
    const c = this.c, s = c.createBufferSource(), g = c.createGain(); s.buffer = buffer; s.connect(g); g.gain.value = volume; g.connect(this.voice); s.start(c.currentTime + delay, from, len);
    return () => { g.gain.setTargetAtTime(0, c.currentTime, 0.02); s.stop(c.currentTime + 0.1); };
  }
  duck(len, wait = 0) { const g = this.stand.gain, t = this.c.currentTime + wait; g.cancelScheduledValues(t); g.setTargetAtTime(0.6, t, 0.08); g.setTargetAtTime(1, t + len - wait, 0.4); }

  // Made on the device: the unreal sounds of arcade mode.
  hiss(v, f, len) {
    const c = this.c, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    if (!this.noise) { const d = (this.noise = c.createBuffer(1, c.sampleRate * 2, c.sampleRate)).getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
    s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b); b.connect(g); g.connect(this.pitch); s.start(t, Math.random() * 0.7, len + 0.05);
  }
  sweep(from, to, len, v) {
    const c = this.c, t = c.currentTime, o = c.createOscillator(), f = c.createBiquadFilter(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); f.type = 'lowpass'; f.frequency.value = 1400;
    g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(v * 0.5, t + len * 0.3); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(f); f.connect(g); g.connect(this.pitch); o.start(t); o.stop(t + len + 0.02);
  }

  // --- the match
  level(joy) { // 0 calm to 1 wild, called every frame
    if (!this.c) return; const t = this.c.currentTime; this.murmur.gain.setTargetAtTime(0.28 + joy * 0.6, t, joy > 0.6 ? 0.2 : 1);
    if (joy < 0.2) { this.last ??= t; if (t - this.last > this.nextChant) { this.last = t; this.nextChant = between(35, 70); if (!this.shouts.size) this.shout('chant', 0.3); } }
  }
  quiet() { if (this.c) { this.murmur.gain.setTargetAtTime(0, this.c.currentTime, 0.3); this.hush(0.2); } }
  onEvents(ev) {
    if (!this.c) return;
    for (const e of ev) switch (e.type) {
      case 'pass': this.kick(e.loft ? 0.5 : 0.3, 1.08); break;
      case 'clear': this.kick(0.7); break;
      case 'shot': this.kick(0.6 + e.power * 0.4, 0.9); break;
      case 'bounce': this.kick(Math.min(0.28, e.power / 32), 0.75); break;
      case 'tackle': this.kick(0.45, 0.7); break;
      case 'wall': this.kick(Math.min(0.6, e.power / 36), 0.8); break;
      case 'smash': this.kick(1, 0.55); this.hiss(0.4, 500, 0.25); this.shout('ooh', 0.7, 0.15); break;
      case 'super': this.kick(1, 0.7); this.sweep(260, 1500, 0.35, 0.16); break;
      case 'overhead': this.sweep(300, 900, 0.4, 0.1); break;
      case 'fire': this.sweep(120, 900, 0.9, 0.2); this.hiss(0.5, 900, 1.2); break;
      case 'fireout': this.hiss(0.3, 3600, 0.7); break;
      case 'block': this.kick(0.45, 0.8); break;
      case 'save': this.kick(0.5, 1.25); if (e.shot && e.power > 14) this.shout('applause', 0.6, 0.25); break;
      case 'miss': if (e.close) this.shout('ooh', 0.8); break;
      case 'post': this.play('post', { v: 0.7 }); this.shout('ooh', 0.9, 0.12); break;
      case 'goal': this.play('net', { v: 0.6 }); this.shout('goal', 1, 0.08); this.play('whistle-1', { v: 0.4, delay: 1.1 }); break;
      case 'foul': case 'offside': case 'penalty': this.whistle(1); break;
      case 'half': this.whistle(2); this.shout('applause', 0.7, 0.8); break;
      case 'full': this.whistle(3); this.shout('cheer', 0.9, 1); break;
    }
  }
}
