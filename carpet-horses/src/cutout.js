// Real objects hide horses, the floor around them doesn't.
// An obstacle is stored as a block standing on the outline that the player marked, and a block is always bigger than a teddy bear.
// So on every camera frame we look which pixels inside the block's silhouette look like floor and stop them from hiding anything.
// The colors of the floor are learned live from the free part of the arena, so it works with any floor and any light.
import { G, CELL, H, OUT, CRATE, comps, toW, cellX } from './arena.js';
import { project } from './vision.js';

const NL = 16, NC = 20, NB = NL * NC * NC, LT = Uint8Array.from({ length: 256 }, (_, i) => Math.min(NL - 1, Math.cbrt(i / 255) * NL | 0));
function hull(P) { P = P.slice().sort((a, b) => a[0] - b[0] || a[1] - b[1]); const half = L => { const h = []; for (const p of L) { while (h.length > 1) { const a = h.at(-2), b = h.at(-1); if ((b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) > 0) break; h.pop(); } h.push(p); } h.pop(); return h; }; return [...half(P), ...half(P.reverse())]; }
function smooth(s, d) { // spreads every color a little, so that noise doesn't fall between the bins
  for (let l = 0, i = 0; l < NL; l++) for (let a = 0; a < NC; a++) for (let b = 0; b < NC; b++, i++) d[i] = .4 * s[i] + .1 * ((a ? s[i - NC] : 0) + (a < NC - 1 ? s[i + NC] : 0) + (b ? s[i - 1] : 0) + (b < NC - 1 ? s[i + 1] : 0) + (l ? s[i - NC * NC] : 0) + (l < NL - 1 ? s[i + NC * NC] : 0));
}

export class Cutout {
  constructor() { this.L = []; this.w = this.h = 0; this.mask = null; this.floor = new Float32Array(NB); this.fs = new Float32Array(NB); this.fn = 0; this.turn = 0; this.on = false; }
  // called when the obstacles change; what we know about the floor stays
  setGrid(g, A) {
    this.A = A; this.free = []; for (let y = 1; y < G; y += 2) for (let x = 1; x < G; x += 2) if (g[y * G + x] === 0) this.free.push([cellX(x), cellX(y)]);
    const old = this.L; this.L = comps(g).filter(c => !c.crate).map(c => { const P = []; for (const k of c.cells) { const x = (k % G) * CELL - H, y = (k / G | 0) * CELL - H; P.push([x, y], [x + CELL, y], [x, y + CELL], [x + CELL, y + CELL]); } const o = old.find(o => Math.hypot(o.x - c.x, o.y - c.y) < .8); return { x: c.x, y: c.y, z: c.h, P: hull(P), in: o?.in || new Float32Array(NB), n: o?.n || 0, lut: o?.lut || null }; });
  }
  // d: RGBA of the frame (w x h), P, K: camera. Fills this.mask at half size: 255 = floor, doesn't hide
  update(d, w, h, P, K) {
    const W = w >> 1, Q = h >> 1, N = W * Q; if (this.w !== W || this.h !== Q) { this.w = W; this.h = Q; this.mask = new Uint8Array(N); this.bin = new Uint16Array(N); this.reg = new Uint8Array(N); this.lk = new Float32Array(N); this.t1 = new Float32Array(N); this.st = new Int32Array(N); }
    const { mask, bin, reg, lk, t1, st, A } = this; mask.fill(0); this.on = false; if (!this.L.length) return; reg.fill(0);
    // silhouettes of the blocks on the picture
    const vis = []; let x0 = W, y0 = Q, x1 = -1, y1 = -1; for (const c of this.L) { const S = []; let bad = false; for (const p of c.P) { const [X, Y] = toW(A, p[0], p[1]); for (const z of [0, c.z * A.k]) { const q = project(P, K, X, Y, z); if (!q) bad = true; else S.push([q[0] / 2, q[1] / 2]); } } if (bad || S.length < 6) continue; const R = hull(S), rows = []; let a0 = 1e9, a1 = -1e9; for (const p of R) { a0 = Math.min(a0, p[1]); a1 = Math.max(a1, p[1]); } a0 = Math.max(0, Math.floor(a0) - 1); a1 = Math.min(Q - 1, Math.ceil(a1) + 1); let n = 0; for (let y = a0; y <= a1; y++) { let l = 1e9, r = -1e9; const yy = Math.min(Math.max(y, 0), Q); for (let i = 0; i < R.length; i++) { const p = R[i], q = R[(i + 1) % R.length]; if (p[1] > yy + 1 && q[1] > yy + 1 || p[1] < yy - 1 && q[1] < yy - 1) continue; const dy = q[1] - p[1]; for (const e of [yy - 1, yy, yy + 1]) { const t = Math.abs(dy) < 1e-6 ? 0 : Math.min(1, Math.max(0, (e - p[1]) / dy)), X = p[0] + (q[0] - p[0]) * t; l = Math.min(l, X); r = Math.max(r, X); } if (Math.abs(dy) < 1e-6) { l = Math.min(l, q[0]); r = Math.max(r, q[0]); } } const b0 = Math.max(0, Math.floor(l) - 1), b1 = Math.min(W - 1, Math.ceil(r) + 1); if (b1 < b0) continue; rows.push([y, b0, b1]); n += b1 - b0 + 1; reg.fill(1, y * W + b0, y * W + b1 + 1); x0 = Math.min(x0, b0); x1 = Math.max(x1, b1); y0 = Math.min(y0, y); y1 = Math.max(y1, y); } if (n > 30) vis.push({ c, rows, n }); }
    if (!vis.length) return;
    const col = i => { const y = i / W | 0, x = i - y * W, o = (y * 2 * w + x * 2) * 4, e = o + w * 4, r = d[o] + d[o + 4] + d[e] + d[e + 4], g = d[o + 1] + d[o + 5] + d[e + 1] + d[e + 5], b = d[o + 2] + d[o + 6] + d[e + 2] + d[e + 6], s = r + g + b + 120, u = (r - g) * 43 / s + NC / 2 | 0, v = ((r + g) / 2 - b) * 43 / s + NC / 2 | 0; return (LT[(r * 77 + g * 150 + b * 29) >> 10] * NC + (u < 0 ? 0 : u >= NC ? NC - 1 : u)) * NC + (v < 0 ? 0 : v >= NC ? NC - 1 : v); };
    // free floor of the arena, outside every silhouette
    const fl = this.floor, keep = this.fn < 12 ? .8 : .87; let m = 0; const F = []; /* every second frame is enough to follow the light */ if (this.fn < 12 || this.turn % 2 === 0) for (const [x, y] of this.free) { const [X, Y] = toW(A, x, y), q = project(P, K, X, Y, 0); if (!q) continue; const a = q[0] / 2 | 0, b = q[1] / 2 | 0; if (a < 1 || b < 1 || a >= W - 1 || b >= Q - 1) continue; for (const i of [b * W + a, b * W + a + 1, (b + 1) * W + a, b * W + a - 1, (b - 1) * W + a]) if (!reg[i]) { F.push(col(i)); m++; } }
    if (m > 150) { for (let i = 0; i < NB; i++) fl[i] *= keep; const k = (1 - keep) / m; for (const b of F) fl[b] += k; this.fn++; if (this.fn < 8 || this.fn % 2 === 0) { smooth(fl, this.fs); let s = 0; for (const v of this.fs) s += v; for (let i = 0; i < NB; i++) this.fs[i] /= s; } } if (this.fn < 3) { this.turn++; return; }
    lk.fill(1); for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (reg[i]) bin[i] = col(i); }
    let any = false; for (let j = 0; j < vis.length; j++) { const { c, rows, n } = vis[j]; if (c.n < 8 || (j + this.turn) % 3 === 0) { const kp = c.n < 12 ? .8 : .9, k = (1 - kp) / n; for (let i = 0; i < NB; i++) c.in[i] *= kp; for (const [y, a, b] of rows) for (let i = y * W + a; i <= y * W + b; i++) c.in[bin[i]] += k; c.n++; this.learn(c); }
      if (c.lut) any = true; for (const [y, a, b] of rows) for (let i = y * W + a; i <= y * W + b; i++) { const v = c.lut ? c.lut[bin[i]] : 0; if (v < lk[i]) lk[i] = v; } } this.turn++; if (!any) return;
    // 3x3 blur, then spread from outside through everything that looks like floor; floor-colored spots inside the object stay
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; t1[i] = (lk[x ? i - 1 : i] + lk[i] + lk[x < W - 1 ? i + 1 : i]); } let top = 0; for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (!reg[i]) continue; const u = y > y0 ? i - W : i, v = y < y1 ? i + W : i, s = (t1[u] + t1[i] + t1[v]) / 9; lk[i] = s; }
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) { const i = y * W + x; if (reg[i] && lk[i] > .5 && (!x || !y || x === W - 1 || y === Q - 1 || !reg[i - 1] || !reg[i + 1] || !reg[i - W] || !reg[i + W])) { mask[i] = 255; st[top++] = i; } }
    while (top) { const i = st[--top], x = i % W; for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < N && reg[k] && !mask[k] && lk[k] > .5) { mask[k] = 255; st[top++] = k; } }
    // crumbs: small leftovers next to a much bigger object are noise or shadow
    for (const { rows, n } of vis) { const lim = Math.max(6, n * .012); for (const [y, a, b] of rows) for (let s = y * W + a; s <= y * W + b; s++) { if (!reg[s] || reg[s] === 2 || mask[s]) continue; let t = 0, e = 0; st[e++] = s; reg[s] = 2; while (t < e) { const i = st[t++], x = i % W; for (const k of [x ? i - 1 : -1, x < W - 1 ? i + 1 : -1, i - W, i + W]) if (k >= 0 && k < N && reg[k] === 1 && !mask[k]) { reg[k] = 2; st[e++] = k; } } if (e < lim) for (let k = 0; k < e; k++) mask[st[k]] = 255; } }
    // almost nothing left: we can't tell this object from the floor, so the whole block hides as before
    for (const { rows, n } of vis) { let o = 0; for (const [y, a, b] of rows) for (let i = y * W + a; i <= y * W + b; i++) if (!mask[i]) o++; if (o < n * .1) for (const [y, a, b] of rows) mask.fill(0, y * W + a, y * W + b + 1); }
    this.on = true;
  }
  // The silhouette of a block shows a mix of the object and the floor. We know the colors of the floor, so what is left over is the object.
  learn(c) {
    const f = this.fs, q = this.q ||= new Float32Array(NB); smooth(c.in, q); let s = 0; for (const v of q) s += v; const R = []; for (let i = 0; i < NB; i++) { q[i] /= s; if (f[i] > .002) R.push([q[i] / f[i], f[i]]); } if (!R.length) { c.lut = null; return; }
    R.sort((a, b) => a[0] - b[0]); let t = 0, all = 0; for (const r of R) all += r[1]; let mix = 0; for (const r of R) { t += r[1]; mix = r[0]; if (t > all * .3) break; } c.mix = mix; if (mix > .85) { c.lut = null; return; }
    mix = Math.max(mix, .12); const L = c.lut ||= new Float32Array(NB); for (let i = 0; i < NB; i++) { let sh = 0; /* the same floor in shade */ for (let k = 1; k < 4 && i + k * NC * NC < NB; k++) sh = Math.max(sh, f[i + k * NC * NC] * .35); const a = Math.max(f[i], sh) * mix * 1.3, b = Math.max(0, q[i] - f[i] * mix) + 2e-5; L[i] = a / (a + b); }
  }
}
