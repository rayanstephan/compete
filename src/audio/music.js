// Menu music: "Seven Up Front", written for ComPete (tools/make-music.py). It plays on the menus and fades
// away for the match. It has its own on and off switch and its own audio context, apart from the match sounds.
const AC = window.AudioContext || window.webkitAudioContext, FILE = new URL('../../audio/menu.mp3', import.meta.url).href;
const LENGTH = 64, PAD = 0.25, LOUD = 0.42; // the file holds PAD seconds of extra music at each end, so the loop has no gap

export class Music {
  constructor() {
    this.on = true; this.want = false; try { this.on = localStorage.getItem('compete.music') !== 'off'; } catch { /* default on */ }
    document.addEventListener('visibilitychange', () => { if (document.hidden) this.c?.suspend(); else this.update(); });
  }
  // iPad and iPhone allow sound only from inside a tap, so main.js calls this on every tap and key press.
  unlock() { if (!AC || !this.on || !this.want) return; if (!this.c) { this.c = new AC(); this.out = this.c.createGain(); this.out.gain.value = 0; this.out.connect(this.c.destination); } this.update(); }
  setOn(v) { this.on = v; try { localStorage.setItem('compete.music', v ? 'on' : 'off'); } catch { /* ignore */ } if (v) this.unlock(); this.update(); }
  play() { this.want = true; this.update(); }
  stop() { this.want = false; this.update(); }
  update() {
    if (!this.c) return; const go = this.on && this.want && !document.hidden, t = this.c.currentTime; clearTimeout(this.nap);
    if (go) { this.c.resume?.().catch(() => {}); this.load(); }
    this.out.gain.cancelScheduledValues(t); this.out.gain.setTargetAtTime(go && this.src ? LOUD : 0, t, go ? 0.5 : 0.22);
    if (!go) this.nap = setTimeout(() => this.c.suspend().catch(() => {}), 1400); // stop using the battery once it has faded
  }
  async load() {
    if (this.loading) return; this.loading = true;
    try {
      const data = await (await fetch(FILE)).arrayBuffer(), buf = await new Promise((ok, no) => this.c.decodeAudioData(data, ok, no)); // older Safari has no promise version
      const s = (this.src = this.c.createBufferSource()); s.buffer = buf; s.loop = true; s.loopStart = PAD; s.loopEnd = PAD + LENGTH; s.connect(this.out); s.start(0, PAD); this.update();
    } catch { this.loading = false; } // no internet for a moment: the next tap tries again
  }
}
