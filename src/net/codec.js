// Sends plain data as "what changed since last time", in as few bytes as is simple. It knows nothing
// about soccer, so the match can gain or lose fields without touching this file.
// Numbers are kept to 1/1000: a millimetre, or a thousandth of a second. Both ends keep the same
// rounded copy, so small errors never add up. Messages must arrive in order and none may be lost.
const Q = 1000;
const NULL = 0, UNDEF = 1, TRUE = 2, FALSE = 3, NUM = 4, STR = 5, ARR = 6, OBJ = 7, INF = 8, NINF = 9;
const q = (v) => Math.round(v * Q);
const isObj = (v) => v !== null && typeof v === 'object';
const sameShape = (a, b) => {
  if (!isObj(a) || !isObj(b) || Array.isArray(a) !== Array.isArray(b)) return false;
  if (Array.isArray(a)) return a.length === b.length;
  const x = Object.keys(a), y = Object.keys(b); return x.length === y.length && x.every((k, i) => k === y[i]);
};

// A rounded deep copy, without functions.
export function tidy(v) {
  if (typeof v === 'number') return Number.isFinite(v) ? q(v) / Q + 0 : Number.isNaN(v) ? 0 : v;
  if (Array.isArray(v)) return v.map(tidy);
  if (isObj(v)) { const o = {}; for (const k of Object.keys(v)) if (typeof v[k] !== 'function') o[k] = tidy(v[k]); return o; }
  return v;
}

class Writer {
  constructor() { this.b = new Uint8Array(4096); this.n = 0; }
  byte(v) { if (this.n === this.b.length) { const c = new Uint8Array(this.n * 2); c.set(this.b); this.b = c; } this.b[this.n++] = v; }
  uint(v) { while (v >= 128) { this.byte((v % 128) + 128); v = Math.floor(v / 128); } this.byte(v); }
  int(v, up = 0) { this.uint((v < 0 ? -v * 2 - 1 : v * 2) + up); }
  str(s) { const b = new TextEncoder().encode(s); this.uint(b.length); for (const x of b) this.byte(x); }
  full(v) {
    if (v === null) this.byte(NULL); else if (v === undefined) this.byte(UNDEF); else if (v === true) this.byte(TRUE); else if (v === false) this.byte(FALSE);
    else if (v === Infinity) this.byte(INF); else if (v === -Infinity) this.byte(NINF);
    else if (typeof v === 'number') { this.byte(NUM); this.int(q(v)); } else if (typeof v === 'string') { this.byte(STR); this.str(v); }
    else if (Array.isArray(v)) { this.byte(ARR); this.uint(v.length); v.forEach((x) => this.full(x)); }
    else { const k = Object.keys(v); this.byte(OBJ); this.uint(k.length); for (const x of k) { this.str(x); this.full(v[x]); } }
  }
  // Only called when a and b differ.
  diff(a, b) {
    if (Number.isFinite(a) && Number.isFinite(b)) return this.int(q(b) - q(a), 1);
    if (typeof a === 'boolean' && typeof b === 'boolean') return this.byte(1);
    if (sameShape(a, b)) {
      this.byte(1); const k = Object.keys(b), hit = k.map((x) => !same(a[x], b[x]));
      for (let i = 0; i < k.length; i += 8) { let m = 0; for (let j = 0; j < 8; j++) if (hit[i + j]) m |= 1 << j; this.byte(m); }
      k.forEach((x, i) => { if (hit[i]) this.diff(a[x], b[x]); }); return;
    }
    this.byte(0); this.full(b);
  }
}
const same = (a, b) => a === b || (sameShape(a, b) && Object.keys(a).every((k) => same(a[k], b[k])));

class Reader {
  constructor(b) { this.b = b; this.n = 0; }
  byte() { if (this.n >= this.b.length) throw new Error('short message'); return this.b[this.n++]; }
  uint() { let v = 0, m = 1, x; do { x = this.byte(); v += (x % 128) * m; m *= 128; } while (x > 127); return v; }
  int(v = this.uint()) { return v % 2 ? -(v + 1) / 2 : v / 2; }
  str() { const n = this.uint(), e = this.n + n; if (e > this.b.length) throw new Error('short message'); const s = new TextDecoder().decode(this.b.subarray(this.n, e)); this.n = e; return s; }
  full() {
    const t = this.byte();
    switch (t) {
      case NULL: return null; case UNDEF: return undefined; case TRUE: return true; case FALSE: return false; case INF: return Infinity; case NINF: return -Infinity;
      case NUM: return this.int() / Q; case STR: return this.str();
      case ARR: { const n = this.uint(), a = []; for (let i = 0; i < n; i++) a.push(this.full()); return a; }
      case OBJ: { const n = this.uint(), o = {}; for (let i = 0; i < n; i++) { const k = this.str(); if (k === '__proto__') throw new Error('bad key'); o[k] = this.full(); } return o; }
      default: throw new Error('bad value');
    }
  }
  diff(a) {
    if (Number.isFinite(a)) { const v = this.uint(); return v === 0 ? this.full() : (q(a) + this.int(v - 1)) / Q; }
    if (this.byte() === 0) return this.full();
    if (typeof a === 'boolean') return !a;
    const k = Object.keys(a), m = []; for (let i = 0; i < k.length; i += 8) m.push(this.byte());
    const o = Array.isArray(a) ? a.slice() : { ...a };
    k.forEach((x, i) => { if (m[i >> 3] & (1 << (i & 7))) o[x] = this.diff(a[x]); }); return o;
  }
}

// One end sends with an Encoder, every other end keeps up with a Decoder.
export class Encoder {
  constructor() { this.last = undefined; this.n = 0; }
  reset() { this.last = undefined; this.n = 0; }
  // Returns bytes after `head` free bytes for the caller to fill.
  encode(value, head = 0) {
    const next = tidy(value), w = new Writer(); w.n = head; w.uint(this.n);
    if (this.n === 0) w.full(next); else if (same(this.last, next)) w.byte(0); else { w.byte(1); w.diff(this.last, next); }
    this.last = next; this.n++; return w.b.slice(0, w.n);
  }
}
export class Decoder {
  constructor() { this.last = undefined; this.n = -1; }
  // Returns the value, or null when an earlier message is missing and a fresh start is needed.
  decode(bytes) {
    const r = new Reader(bytes), n = r.uint();
    if (n === 0) this.last = r.full(); else if (this.n < 0 || n !== this.n + 1) { this.n = -1; return null; } else if (r.byte()) this.last = r.diff(this.last);
    this.n = n; return this.last;
  }
}
