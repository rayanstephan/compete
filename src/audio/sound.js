// Match sounds, made on the device: crowd, kicks, whistle, net and post. No recordings to download.
const AC = window.AudioContext || window.webkitAudioContext;
export class Sound {
  constructor() { this.on = true; try { this.on = localStorage.getItem('compete.sound') !== 'off'; } catch { /* default on */ } }
  // Browsers only allow sound after a tap or key press.
  unlock() {
    if (!AC) return;
    if (!this.c) this.build();
    if (this.c.state !== 'running') this.c.resume?.().catch(() => {});
  }
  setOn(v) { this.on = v; try { localStorage.setItem('compete.sound', v ? 'on' : 'off'); } catch { /* ignore */ } if (this.out) this.out.gain.setTargetAtTime(v ? 0.9 : 0, this.c.currentTime, 0.05); }
  build() {
    const c = (this.c = new AC()); this.out = c.createGain(); this.out.gain.value = this.on ? 0.9 : 0;
    const lim = c.createDynamicsCompressor(); this.out.connect(lim); lim.connect(c.destination);
    const n = c.sampleRate * 4, buf = (this.noise = c.createBuffer(1, n, c.sampleRate)), d = buf.getChannelData(0); let l = 0;
    for (let i = 0; i < n; i++) { l = l * 0.6 + (Math.random() * 2 - 1) * 0.4; d[i] = l; }
    // Crowd: three bands of noise that swell separately.
    this.crowd = c.createGain(); this.crowd.gain.value = 0; this.crowd.connect(this.out);
    this.bands = [[420, 0.9, 0.5], [900, 1.1, 0.34], [2100, 0.8, 0.1]].map(([f, q, g], i) => {
      const s = c.createBufferSource(); s.buffer = buf; s.loop = true; s.playbackRate.value = 0.8 + i * 0.17; const b = c.createBiquadFilter(); b.type = 'bandpass'; b.frequency.value = f; b.Q.value = q; const v = c.createGain(); v.gain.value = g;
      const o = c.createOscillator(), og = c.createGain(); o.frequency.value = 0.11 + i * 0.07; og.gain.value = g * 0.35; o.connect(og); og.connect(v.gain); o.start();
      s.connect(b); b.connect(v); v.connect(this.crowd); s.start(0, i); return b;
    });
  }
  level(joy) { if (this.c) { const t = this.c.currentTime; this.crowd.gain.setTargetAtTime(0.1 + joy * 0.75, t, joy > 0.6 ? 0.15 : 0.9); this.bands[0].frequency.setTargetAtTime(420 + joy * 260, t, 0.4); } }
  quiet() { if (this.c) this.crowd.gain.setTargetAtTime(0, this.c.currentTime, 0.3); }
  thump(p = 0.5, f = 150, len = 0.12) {
    if (!this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain();
    o.frequency.setValueAtTime(f + p * 60, t); o.frequency.exponentialRampToValueAtTime(48, t + len); g.gain.setValueAtTime(0.22 + p * 0.5, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + len + 0.02);
    this.hiss(0.05 + p * 0.14, 1800, 0.05);
  }
  hiss(v, f, len) { if (!this.c) return; const c = this.c, t = c.currentTime, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain(); s.buffer = this.noise; b.type = 'bandpass'; b.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + len); s.connect(b); b.connect(g); g.connect(this.out); s.start(t, Math.random() * 3, len + 0.05); }
  whistle(times = 1, long = 0.35) {
    if (!this.c) return; const c = this.c; let t = c.currentTime + 0.02;
    for (let i = 0; i < times; i++) { const L = i === times - 1 ? long * 1.6 : long, g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.12, t + 0.02); g.gain.setValueAtTime(0.12, t + L); g.gain.linearRampToValueAtTime(0, t + L + 0.04); g.connect(this.out);
      for (const f of [2350, 2480]) { const o = c.createOscillator(), w = c.createOscillator(), wg = c.createGain(); o.type = 'triangle'; o.frequency.value = f; w.frequency.value = 38; wg.gain.value = 70; w.connect(wg); wg.connect(o.frequency); o.connect(g); o.start(t); w.start(t); o.stop(t + L + 0.05); w.stop(t + L + 0.05); } t += L + 0.14; }
  }
  sweep(from, to, len, v) { if (!this.c) return; const c = this.c, t = c.currentTime, o = c.createOscillator(), g = c.createGain(); o.type = 'sawtooth'; o.frequency.setValueAtTime(from, t); o.frequency.exponentialRampToValueAtTime(to, t + len); g.gain.setValueAtTime(0.001, t); g.gain.linearRampToValueAtTime(v * 0.5, t + len * 0.3); g.gain.exponentialRampToValueAtTime(0.001, t + len); const f = c.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 1400; o.connect(f); f.connect(g); g.connect(this.out); o.start(t); o.stop(t + len + 0.02); }
  ping() { if (!this.c) return; const c = this.c, t = c.currentTime; for (const [f, v] of [[720, 0.25], [1530, 0.12], [2710, 0.06]]) { const o = c.createOscillator(), g = c.createGain(); o.frequency.value = f; g.gain.setValueAtTime(v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.6); o.connect(g); g.connect(this.out); o.start(t); o.stop(t + 0.62); } }
  onEvents(ev) {
    for (const e of ev) switch (e.type) {
      case 'pass': this.thump(e.loft ? 0.45 : 0.22); break;
      case 'clear': this.thump(0.6); break;
      case 'shot': this.thump(0.55 + e.power * 0.45, 130, 0.16); break;
      case 'bounce': this.thump(Math.min(0.3, e.power / 30), 120, 0.07); break;
      case 'tackle': this.thump(0.35, 110); this.hiss(0.16, 700, 0.18); break;
      case 'save': this.thump(0.4, 190, 0.09); break;
      case 'block': this.thump(0.35, 170); break;
      case 'post': this.ping(); break;
      case 'wall': this.thump(Math.min(0.5, e.power / 40), 210, 0.1); break;
      case 'smash': this.thump(1, 80, 0.3); this.hiss(0.4, 500, 0.25); break;
      case 'super': this.thump(1, 100, 0.35); this.sweep(260, 1500, 0.35, 0.16); break;
      case 'overhead': this.sweep(300, 900, 0.4, 0.1); break;
      case 'fire': this.sweep(120, 900, 0.9, 0.2); this.hiss(0.5, 900, 1.2); break;
      case 'fireout': this.hiss(0.3, 3600, 0.7); break;
      case 'foul': case 'offside': this.whistle(1, 0.3); break;
      case 'penalty': this.whistle(2, 0.25); break;
      case 'goal': this.hiss(0.35, 3200, 0.4); this.whistle(1, 0.5); break;
      case 'out': if (e.kind !== 'freekick' && e.kind !== 'penalty') this.whistle(1, 0.12); break;
      case 'half': this.whistle(2); break;
      case 'full': this.whistle(3); break;
    }
  }
}
