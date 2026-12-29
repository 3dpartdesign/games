// Tracks a flat floor from the camera image: marker + a map of points on the floor.
// World frame: floor z=0, z axis up, meters. Camera: x right, y down, z forward.

export const MARKER_SIZE = 0.18; // side of the black square in meters (A4 sheet)
export const PATTERN = ['10110', '01101', '11100', '00101', '10001']; // 1 = black cell

const bits0 = PATTERN.map(r => [...r].map(Number));
const rotCW = b => b.map((_, y) => b.map((_, x) => b[b.length - 1 - x][y]));
const ROTS = [bits0]; for (let i = 0; i < 3; i++) ROTS.push(rotCW(ROTS[i]));

// ---------- algebra ----------
export const mul = (A, B) => {
  const C = new Array(9);
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++)
    C[r * 3 + c] = A[r * 3] * B[c] + A[r * 3 + 1] * B[c + 3] + A[r * 3 + 2] * B[c + 6];
  return C;
};
export const mv = (A, v) => [A[0] * v[0] + A[1] * v[1] + A[2] * v[2], A[3] * v[0] + A[4] * v[1] + A[5] * v[2], A[6] * v[0] + A[7] * v[1] + A[8] * v[2]];
export const tr = A => [A[0], A[3], A[6], A[1], A[4], A[7], A[2], A[5], A[8]];
const dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const len = a => Math.hypot(a[0], a[1], a[2]);
const norm = a => { const l = len(a) || 1; return [a[0] / l, a[1] / l, a[2] / l]; };
export function expR(w) {
  const th = len(w);
  if (th < 1e-9) return [1, -w[2], w[1], w[2], 1, -w[0], -w[1], w[0], 1];
  const [x, y, z] = [w[0] / th, w[1] / th, w[2] / th], c = Math.cos(th), s = Math.sin(th), C = 1 - c;
  return [c + x * x * C, x * y * C - z * s, x * z * C + y * s, y * x * C + z * s, c + y * y * C, y * z * C - x * s, z * x * C - y * s, z * y * C + x * s, c + z * z * C];
}
export function logR(R) {
  const c = Math.max(-1, Math.min(1, (R[0] + R[4] + R[8] - 1) / 2)), th = Math.acos(c);
  const k = th < 1e-6 ? 0.5 : th / (2 * Math.sin(th));
  return [k * (R[7] - R[5]), k * (R[2] - R[6]), k * (R[3] - R[1])];
}
function orthonormal(R) { // rows -> orthonormal
  let a = norm([R[0], R[1], R[2]]), b = [R[3], R[4], R[5]];
  const d = dot(a, b); b = norm([b[0] - d * a[0], b[1] - d * a[1], b[2] - d * a[2]]);
  const c = cross(a, b); return [...a, ...b, ...c];
}
export const camPos = P => { const p = mv(tr(P.R), P.t); return [-p[0], -p[1], -p[2]]; };

export function solveN(A, b, n) { // Gaussian elimination, A is a flat n*n array
  for (let i = 0; i < n; i++) {
    let p = i; for (let r = i + 1; r < n; r++) if (Math.abs(A[r * n + i]) > Math.abs(A[p * n + i])) p = r;
    if (Math.abs(A[p * n + i]) < 1e-14) return null;
    if (p !== i) { for (let c = 0; c < n; c++) { const t = A[i * n + c]; A[i * n + c] = A[p * n + c]; A[p * n + c] = t; } const t = b[i]; b[i] = b[p]; b[p] = t; }
    for (let r = i + 1; r < n; r++) {
      const k = A[r * n + i] / A[i * n + i]; if (!k) continue;
      for (let c = i; c < n; c++) A[r * n + c] -= k * A[i * n + c]; b[r] -= k * b[i];
    }
  }
  for (let i = n - 1; i >= 0; i--) { let s = b[i]; for (let c = i + 1; c < n; c++) s -= A[i * n + c] * b[c]; b[i] = s / A[i * n + i]; }
  return b;
}
export function homography4(src, dst) {
  const A = [], b = [];
  for (let i = 0; i < 4; i++) {
    const [x, y] = src[i], [u, v] = dst[i];
    A.push(x, y, 1, 0, 0, 0, -u * x, -u * y); b.push(u);
    A.push(0, 0, 0, x, y, 1, -v * x, -v * y); b.push(v);
  }
  const h = solveN(A, b, 8); return h && [...h, 1];
}

// ---------- projection ----------
export function project(P, K, X, Y, Z = 0) {
  const { R, t } = P, z = R[6] * X + R[7] * Y + R[8] * Z + t[2];
  if (z < 0.03) return null;
  return [K.f * (R[0] * X + R[1] * Y + R[2] * Z + t[0]) / z + K.cx, K.f * (R[3] * X + R[4] * Y + R[5] * Z + t[1]) / z + K.cy, z];
}
export function unproject(P, K, u, v) { // ray from a pixel to the floor
  const d = [(u - K.cx) / K.f, (v - K.cy) / K.f, 1], Rt = tr(P.R), D = mv(Rt, d), C = camPos(P);
  if (D[2] > -1e-4) return null;
  const s = -C[2] / D[2]; return [C[0] + s * D[0], C[1] + s * D[1], -D[2] / len(D), s];
}
export function poseFromH(H, K) {
  const col = i => [(H[i] - K.cx * H[6 + i]) / K.f, (H[3 + i] - K.cy * H[6 + i]) / K.f, H[6 + i]];
  let a = col(0), b = col(1), t = col(2); let s = 1 / Math.sqrt(len(a) * len(b)); if (t[2] < 0) s = -s;
  a = a.map(v => v * s); b = b.map(v => v * s); t = t.map(v => v * s);
  const p = norm([a[0] + b[0], a[1] + b[1], a[2] + b[2]]); let q = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
  const d = dot(p, q); q = norm([q[0] - d * p[0], q[1] - d * p[1], q[2] - d * p[2]]);
  const r = Math.SQRT1_2, x = [r * (p[0] + q[0]), r * (p[1] + q[1]), r * (p[2] + q[2])], y = [r * (p[0] - q[0]), r * (p[1] - q[1]), r * (p[2] - q[2])], z = cross(x, y);
  return { R: [x[0], y[0], z[0], x[1], y[1], z[1], x[2], y[2], z[2]], t };
}

// Robust pose optimization. obs: {X,Y,u,v,w,fix}
export function refinePose(P, K, obs, iters, k0, k1, grav) {
  let R = P.R, t = P.t;
  for (let it = 0; it < iters; it++) {
    const k = k0 + (k1 - k0) * it / Math.max(1, iters - 1), A = new Float64Array(36), g = new Float64Array(6); let n = 0;
    for (const o of obs) {
      const x = R[0] * o.X + R[1] * o.Y + t[0], y = R[3] * o.X + R[4] * o.Y + t[1], z = R[6] * o.X + R[7] * o.Y + t[2];
      if (z < 0.03) continue;
      const iz = 1 / z, eu = o.u - (K.f * x * iz + K.cx), ev = o.v - (K.f * y * iz + K.cy), e = Math.hypot(eu, ev);
      let w = o.w; if (!o.fix) { const q = e / (k * (o.s || 1)); if (q >= 1) continue; w *= (1 - q * q) ** 2; }
      n++;
      const fz = K.f * iz, a = x * iz, b = y * iz;
      const Ju = [-fz * a * y, fz * (z + a * x), -fz * y, fz, 0, -fz * a], Jv = [-fz * (z + b * y), fz * b * x, fz * x, 0, fz, -fz * b];
      for (let i = 0; i < 6; i++) { g[i] += w * (Ju[i] * eu + Jv[i] * ev); for (let j = i; j < 6; j++) A[i * 6 + j] += w * (Ju[i] * Ju[j] + Jv[i] * Jv[j]); }
    }
    if (n < (grav ? 2 : 4)) return null;
    if (grav) { const z = [R[2], R[5], R[8]], J = [[0, z[2], -z[1]], [-z[2], 0, z[0]], [z[1], -z[0], 0]]; for (let r = 0; r < 3; r++) { const e = grav.up[r] - z[r]; for (let i = 0; i < 3; i++) { g[i] += grav.w * J[r][i] * e; for (let j = i; j < 3; j++) A[i * 6 + j] += grav.w * J[r][i] * J[r][j]; } } }
    for (let i = 0; i < 6; i++) { for (let j = 0; j < i; j++) A[i * 6 + j] = A[j * 6 + i]; A[i * 7] *= 1.0005; }
    const d = solveN(A, g, 6); if (!d || !isFinite(d[0] + d[3])) return null;
    const E = expR([d[0], d[1], d[2]]); R = mul(E, R); const q = mv(E, t); t = [q[0] + d[3], q[1] + d[4], q[2] + d[5]];
    if (Math.abs(d[0]) + Math.abs(d[1]) + Math.abs(d[2]) + Math.abs(d[3]) + Math.abs(d[4]) + Math.abs(d[5]) < 1e-6) break;
  }
  return { R: orthonormal(R), t };
}

// ---------- image ----------
export const bil = (d, w, x, y) => { const xi = x | 0, yi = y | 0, fx = x - xi, fy = y - yi, i = yi * w + xi; return (d[i] * (1 - fx) + d[i + 1] * fx) * (1 - fy) + (d[i + w] * (1 - fx) + d[i + w + 1] * fx) * fy; };
function half(s) {
  const w = s.w >> 1, h = s.h >> 1, d = new Uint8Array(w * h);
  for (let y = 0; y < h; y++) for (let x = 0, i = y * w, a = 2 * y * s.w, b = a + s.w; x < w; x++, i++, a += 2, b += 2) d[i] = (s.d[a] + s.d[a + 1] + s.d[b] + s.d[b + 1] + 2) >> 2;
  return { w, h, d };
}
export function pyramid(gray, w, h) { const a = { w, h, d: gray }, b = half(a), c = half(b); return [a, b, c]; }
function tiny(pyr) { // small blurred thumbnail for finding the place again
  const s = pyr[2], W = 24, H = Math.max(8, Math.round(24 * s.h / s.w)), o = new Float32Array(W * H); let m = 0;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const x0 = x * s.w / W | 0, x1 = Math.max(x0 + 1, (x + 1) * s.w / W | 0), y0 = y * s.h / H | 0, y1 = Math.max(y0 + 1, (y + 1) * s.h / H | 0); let q = 0;
    for (let j = y0; j < y1; j++) for (let i = x0; i < x1; i++) q += s.d[j * s.w + i];
    m += o[y * W + x] = q / ((x1 - x0) * (y1 - y0));
  }
  m /= o.length; let n = 0; for (let i = 0; i < o.length; i++) { o[i] -= m; n += o[i] * o[i]; } n = Math.sqrt(n) || 1; for (let i = 0; i < o.length; i++) o[i] /= n; return o;
}

// ---------- marker ----------
const DX = [1, 1, 0, -1, -1, -1, 0, 1], DY = [0, 1, 1, 1, 0, -1, -1, -1];
export class MarkerDetector {
  detect(img, ref = img.w) {
    const { w, h, d } = img, n = w * h;
    if (!this.I || this.I.length !== (w + 1) * (h + 1)) { this.I = new Uint32Array((w + 1) * (h + 1)); this.B = new Uint8Array(n); }
    const I = this.I, B = this.B, W1 = w + 1;
    for (let y = 0; y < h; y++) { let s = 0; for (let x = 0; x < w; x++) { s += d[y * w + x]; I[(y + 1) * W1 + x + 1] = I[y * W1 + x + 1] + s; } }
    const best = [];
    for (const r of [Math.round(ref / 40), Math.round(ref / 14)]) {
      for (let y = 0; y < h; y++) {
        const y0 = y > r ? y - r : 0, y1 = y + r + 1 < h ? y + r + 1 : h;
        for (let x = 0, i = y * w; x < w; x++, i++) {
          const x0 = x > r ? x - r : 0, x1 = x + r + 1 < w ? x + r + 1 : w, a = (x1 - x0) * (y1 - y0);
          B[i] = (d[i] + 8) * a < I[y1 * W1 + x1] - I[y0 * W1 + x1] - I[y1 * W1 + x0] + I[y0 * W1 + x0] ? 1 : 0;
        }
      }
      for (let x = 0; x < w; x++) B[x] = B[(h - 1) * w + x] = 0; for (let y = 0; y < h; y++) B[y * w] = B[y * w + w - 1] = 0;
      for (let y = 1; y < h - 1; y++) for (let x = 1, i = y * w + 1; x < w - 1; x++, i++) {
        if (B[i] !== 1 || B[i - 1]) continue;
        const c = this.trace(B, w, x, y); if (!c) continue;
        const q = this.quad(c); if (!q) continue;
        const m = this.decode(img, q); if (m) best.push(m);
      }
      if (best.length) break;
    }
    best.sort((a, b) => a.err - b.err || b.area - a.area); return best[0] || null;
  }
  trace(B, w, sx, sy) {
    const pts = []; let x = sx, y = sy, dir = 4, first = -1, x0 = sx, x1 = sx, y0 = sy, y1 = sy;
    for (let n = 0; n < 2400; n++) {
      let k = 0, nd = -1; for (; k < 8; k++) { nd = (dir + 1 + k) & 7; if (B[(y + DY[nd]) * w + x + DX[nd]]) break; }
      if (k === 8) { B[y * w + x] = 2; return null; }
      if (n > 0 && x === sx && y === sy && nd === first) break;
      if (n === 0) first = nd;
      pts.push(x, y); B[y * w + x] = 2; x += DX[nd]; y += DY[nd]; dir = (nd + 4) & 7;
      if (x < x0) x0 = x; else if (x > x1) x1 = x; if (y < y0) y0 = y; else if (y > y1) y1 = y;
    }
    const n = pts.length / 2, bw = x1 - x0, bh = y1 - y0; // a square in perspective has a perimeter close to that of its bounding box
    return n >= 32 && Math.min(bw, bh) > 8 && n < 2.15 * (bw + bh) ? pts : null;
  }
  quad(c) {
    const n = c.length / 2; let mx = 0, my = 0; for (let i = 0; i < n; i++) { mx += c[2 * i]; my += c[2 * i + 1]; } mx /= n; my /= n;
    const far = (x, y) => { let b = -1, k = 0; for (let i = 0; i < n; i++) { const e = (c[2 * i] - x) ** 2 + (c[2 * i + 1] - y) ** 2; if (e > b) { b = e; k = i; } } return k; };
    const a = far(mx, my), b = far(c[2 * a], c[2 * a + 1]); if (a === b) return null;
    const eps = Math.max(1.6, 0.022 * n), keep = [];
    const dp = (i, j) => {
      const m = (j - i + n) % n; if (m < 2) return; const x0 = c[2 * i], y0 = c[2 * i + 1], dx = c[2 * j] - x0, dy = c[2 * j + 1] - y0, l = Math.hypot(dx, dy) || 1; let best = 0, k = -1;
      for (let q = 1; q < m; q++) { const p = (i + q) % n, e = Math.abs((c[2 * p] - x0) * dy - (c[2 * p + 1] - y0) * dx) / l; if (e > best) { best = e; k = p; } }
      if (best > eps) { if (keep.length > 4) return; dp(i, k); keep.push(k); dp(k, j); }
    };
    keep.push(a); dp(a, b); keep.push(b); dp(b, a); if (keep.length !== 4) return null;
    const q = keep.map(i => [c[2 * i], c[2 * i + 1]]); let sg = 0, area = 0;
    for (let i = 0; i < 4; i++) {
      const p = q[i], r = q[(i + 1) & 3], s = q[(i + 2) & 3]; if (Math.hypot(r[0] - p[0], r[1] - p[1]) < 9) return null;
      const z = (r[0] - p[0]) * (s[1] - r[1]) - (r[1] - p[1]) * (s[0] - r[0]); if (sg && sg * z <= 0) return null; sg = Math.sign(z); area += p[0] * r[1] - r[0] * p[1];
    }
    return sg > 0 ? { q, area: Math.abs(area / 2) } : null; // clockwise on the screen
  }
  refine(img, q) { // edges with subpixel accuracy
    const { w, h, d } = img, L = [];
    for (let i = 0; i < 4; i++) {
      const p = q[i], r = q[(i + 1) & 3], dx = r[0] - p[0], dy = r[1] - p[1], l = Math.hypot(dx, dy), nx = dy / l, ny = -dx / l, N = Math.max(6, Math.min(24, l / 2 | 0)); // n points outward
      let S = [0, 0, 0, 0, 0], c = 0; const P = [];
      for (let k = 0; k < N; k++) {
        const s = 0.12 + 0.76 * k / (N - 1), x = p[0] + dx * s, y = p[1] + dy * s; let bg = 6, bo = 0, prev = null; const g = [];
        for (let o = -3; o <= 3.01; o += 1) { const X = x + nx * o, Y = y + ny * o; if (X < 1 || Y < 1 || X > w - 3 || Y > h - 3) { prev = null; g.push(0); continue; } const v = bil(d, w, X, Y); g.push(prev === null ? 0 : v - prev); prev = v; }
        for (let m = 1; m < 7; m++) if (g[m] > bg) { bg = g[m]; bo = m; }
        if (!bo) continue; const g0 = g[bo - 1] || 0, g1 = g[bo], g2 = g[bo + 1] || 0, den = g0 - 2 * g1 + g2, off = bo - 3.5 + (den < 0 ? Math.max(-.5, Math.min(.5, 0.5 * (g0 - g2) / den)) : 0);
        P.push([x + nx * off, y + ny * off]);
      }
      if (P.length < 4) return null;
      let W = P.map(() => 1), line;
      for (let it = 0; it < 3; it++) {
        let sw = 0, mx = 0, my = 0, xx = 0, xy = 0, yy = 0; P.forEach((a, k) => { sw += W[k]; mx += W[k] * a[0]; my += W[k] * a[1]; }); mx /= sw; my /= sw;
        P.forEach((a, k) => { const X = a[0] - mx, Y = a[1] - my; xx += W[k] * X * X; xy += W[k] * X * Y; yy += W[k] * Y * Y; });
        const th = 0.5 * Math.atan2(2 * xy, xx - yy), a = -Math.sin(th), b = Math.cos(th); line = [a, b, a * mx + b * my];
        W = P.map(v => 1 / (1 + ((a * v[0] + b * v[1] - line[2]) / 0.5) ** 2));
      }
      L.push(line);
    }
    const o = []; for (let i = 0; i < 4; i++) { const a = L[(i + 3) & 3], b = L[i], D = a[0] * b[1] - a[1] * b[0]; if (Math.abs(D) < 0.02) return null; const x = (a[2] * b[1] - a[1] * b[2]) / D, y = (a[0] * b[2] - a[2] * b[0]) / D; if (Math.hypot(x - q[i][0], y - q[i][1]) > 5) return null; o.push([x, y]); }
    return o;
  }
  decode(img, { q, area }) {
    const { w, h, d } = img, c = this.refine(img, q) || q, H = homography4([[0, 0], [7, 0], [7, 7], [0, 7]], c); if (!H) return null;
    const v = []; let lo = 255, hi = 0;
    for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) {
      let s = 0; for (const [a, b] of [[.5, .5], [.3, .5], [.7, .5], [.5, .3], [.5, .7]]) { const X = x + a, Y = y + b, z = H[6] * X + H[7] * Y + 1, U = (H[0] * X + H[1] * Y + H[2]) / z, V = (H[3] * X + H[4] * Y + H[5]) / z; if (!(U > 0 && V > 0 && U < w - 2 && V < h - 2)) return null; s += bil(d, w, U, V); }
      s /= 5; v.push(s); if (s < lo) lo = s; if (s > hi) hi = s;
    }
    if (hi - lo < 28) return null; const T = (lo + hi) / 2, g = v.map(x => x < T ? 1 : 0); let e = 0;
    for (let i = 0; i < 7; i++) for (const k of [i, 42 + i, i * 7, i * 7 + 6]) e += g[k] ? 0 : 1; if (e > 2) return null;
    let bk = -1, be = 3; for (let k = 0; k < 4; k++) { let m = 0; for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) m += ROTS[k][y][x] !== g[(y + 1) * 7 + x + 1] ? 1 : 0; if (m < be) { be = m; bk = k; } }
    if (bk < 0) return null; // ROTS[k] = the pattern rotated k*90° clockwise: its top left corner is at corner k
    return { corners: [0, 1, 2, 3].map(i => c[(i + bk) & 3]), err: be + e, area };
  }
}
const h2 = MARKER_SIZE / 2;
export const MARKER_WORLD = [[-h2, h2], [h2, h2], [h2, -h2], [-h2, -h2]];

// ---------- finding the place again, from anywhere ----------
// Every keyframe leaves prints of the floor: small patches as seen straight from above, 256 bits each. With the vertical from the sensors the
// current picture can be flattened in the same way, whatever the angle. Matching prints then give the place, even from the other side of the mat.
const PR = .13, PAIRS = (() => { let q = 12345; const r = () => (q = q * 16807 % 2147483647) / 2147483647, g = () => { let x; do x = (r() + r() + r() + r() - 2) * .075; while (Math.abs(x) > PR * .7); return x; }; return Float32Array.from({ length: 1024 }, g); })();
const pop = v => { v -= v >>> 1 & 0x55555555; v = (v & 0x33333333) + (v >>> 2 & 0x33333333); return Math.imul(v + (v >>> 4) & 0x0f0f0f0f, 0x01010101) >>> 24; };
function spots(s, G, per) { // the strongest corners, spread evenly
  const { w, h, d } = s, cell = Math.max(8, w / G), gx = Math.ceil(w / cell), gy = Math.ceil(h / cell), L = Array.from({ length: gx * gy }, () => []);
  for (let y = 5; y < h - 5; y++) for (let x = 5; x < w - 5; x++) { const i = y * w + x; if (Math.abs(d[i + 2] - d[i - 2]) + Math.abs(d[i + 2 * w] - d[i - 2 * w]) + Math.abs(d[i + w + 1] - d[i - w - 1]) < 14) continue; let a = 0, b = 0, e = 0; for (let j = -2; j <= 2; j++) for (let n = -2; n <= 2; n++) { const o = i + j * w + n, X = d[o + 1] - d[o - 1], Y = d[o + w] - d[o - w]; a += X * X; b += X * Y; e += Y * Y; } const m = (a + e) / 2 - Math.sqrt(((a - e) / 2) ** 2 + b * b); if (m < 350) continue; const c = L[(y / cell | 0) * gx + (x / cell | 0)], k = c.findIndex(q => Math.abs(q[0] - x) < 5 && Math.abs(q[1] - y) < 5); if (k >= 0) { if (c[k][2] < m) c[k] = [x, y, m]; } else { c.push([x, y, m]); if (c.length > per * 3) { c.sort((p, q) => q[2] - p[2]); c.length = per; } } }
  return L.flatMap(c => c.sort((p, q) => q[2] - p[2]).slice(0, per));
}
class Prints {
  constructor(T) { this.T = T; this.n = 0; }
  // points of a picture on the floor, with their size there
  points(pyr, P, K, per) { const o = []; for (const [x, y] of spots(pyr[1], 11, per)) { const u = (x + .5) * 2 - .5, v = (y + .5) * 2 - .5, r = unproject(P, K, u, v); if (!r || r[2] < .3 || r[3] > 4.5) continue; o.push({ X: r[0], Y: r[1], u, v, J: this.T.jac(P, K, r[0], r[1]) }); } return o; }
  print(pyr, q, c, s, out, at) { // c, s: turn of the patch
    const J = q.J, m = Math.min(Math.hypot(J[0], J[2]), Math.hypot(J[1], J[3])), l = Math.max(0, Math.min(2, Math.round(Math.log2(m / 80)))), g = pyr[l], k = 1 / (1 << l), bx = (q.u + .5) * k - .5, by = (q.v + .5) * k - .5, a0 = (J[0] * c + J[1] * s) * k, a1 = (-J[0] * s + J[1] * c) * k, b0 = (J[2] * c + J[3] * s) * k, b1 = (-J[2] * s + J[3] * c) * k, W = g.w - 1.01, H = g.h - 1.01, d = g.d, w = g.w; let bits = 0;
    for (let i = 0, p = 0; i < 256; i++, p += 4) { const x1 = PAIRS[p], y1 = PAIRS[p + 1], x2 = PAIRS[p + 2], y2 = PAIRS[p + 3], X1 = bx + a0 * x1 + a1 * y1, Y1 = by + b0 * x1 + b1 * y1, X2 = bx + a0 * x2 + a1 * y2, Y2 = by + b0 * x2 + b1 * y2; if (X1 < 0 || Y1 < 0 || X2 < 0 || Y2 < 0 || X1 > W || X2 > W || Y1 > H || Y2 > H) return false; if (bil(d, w, X1, Y1) < bil(d, w, X2, Y2)) bits |= 1 << (i & 31); if ((i & 31) === 31) { out[at + (i >> 5)] = bits; bits = 0; } }
    return true;
  }
  learn(k) { if (k.pr && k.prP === k.P) return k.pr; const K = this.T.K(k.w, k.h); const L = this.points(k.pyr, k.P, K, 2), D = new Int32Array(L.length * 8), o = []; for (const q of L) if (this.print(k.pyr, q, 1, 0, D, o.length * 8)) o.push(q); k.prP = k.P; return k.pr = { n: o.length, D: D.slice(0, o.length * 8), X: Float32Array.from(o, q => q.X), Y: Float32Array.from(o, q => q.Y) }; }
  find(pred, K, up, full) {
    const T = this.T, F = T.kf.filter(k => k.pyr); if (!F.length) return null; let made = 0; for (const k of F) if (!k.pr || k.prP !== k.P) { if (made++ < 3) this.learn(k); } const kf = F.filter(k => k.pr); if (!kf.length) return null;
    // level the picture: the vertical comes from the sensors, the direction from the last known one
    const c0 = camPos(pred), n = up ? norm(up) : [pred.R[2], pred.R[5], pred.R[8]]; if (n[2] > -.2) return null; let x = [pred.R[0], pred.R[3], pred.R[6]]; const e = dot(x, n); x = norm([x[0] - e * n[0], x[1] - e * n[1], x[2] - e * n[2]]); const y = cross(n, x), R0 = [x[0], y[0], n[0], x[1], y[1], n[1], x[2], y[2], n[2]], h0 = Math.max(.5, Math.min(2.2, c0[2])), P0 = { R: R0, t: [-R0[2] * h0, -R0[5] * h0, -R0[8] * h0] };
    if (this.pyr !== T.pyr) { this.pyr = T.pyr; this.L = this.points(T.pyr, P0, K, 2); this.D ||= new Int32Array(8 * 400); } const L = this.L; if (L.length < 12) return null;
    const i = full ? this.n++ % 15 : this.n++ % 3, step = .42, fi = (i & 1 ? 1 : -1) * ((i + 1) >> 1) * step, c = Math.cos(fi), s = Math.sin(fi), D = this.D, M = []; // fi: the picture is turned by this much more than expected
    for (const q of L) { if (!this.print(T.pyr, q, c, -s, D, 0)) continue; const [a, b] = D, B = [[63, null, 0], [63, null, 0]]; for (const k of kf) { const E = k.pr.D, m = k.pr.n; for (let j = 0, o = 0; j < m; j++, o += 8) { let e = pop(a ^ E[o]) + pop(b ^ E[o + 1]); if (e > 21) continue; for (let z = 2; z < 8; z++) e += pop(D[z] ^ E[o + z]); if (e < B[0][0]) { if (!B[0][1] || Math.hypot(B[0][1].X[B[0][2]] - k.pr.X[j], B[0][1].Y[B[0][2]] - k.pr.Y[j]) > .08) B[1] = B[0]; B[0] = [e, k.pr, j]; } else if (e < B[1][0] && Math.hypot(B[0][1].X[B[0][2]] - k.pr.X[j], B[0][1].Y[B[0][2]] - k.pr.Y[j]) > .08) B[1] = [e, k.pr, j]; } } for (const [e, p, j] of B) if (p) M.push([q, p.X[j], p.Y[j], e, c * q.X - s * q.Y, s * q.X + c * q.Y]); }
    if (M.length < 7) return null; M.sort((p, q) => p[3] - q[3]); if (M.length > 160) M.length = 160;
    // two pairs give a place, the others vote
    let best = null, bn = 0; const m = M.length, seed = this.n * 7919; for (let t = 0; t < 420; t++) { const a = M[(t * 31 + seed) % Math.min(m, 24 + (t >> 1))], b = M[(t * 17 + (seed >> 3) + (t / 7 | 0)) % m], ux = b[4] - a[4], uy = b[5] - a[5], l = ux * ux + uy * uy; if (a[0] === b[0] || l < .05) continue; const vx = b[1] - a[1], vy = b[2] - a[2], p = (ux * vx + uy * vy) / l, q = (ux * vy - uy * vx) / l, sc = Math.hypot(p, q); if (sc < .6 || sc > 1.65 || Math.abs(Math.atan2(q, p)) > .42) continue; const tx = a[1] - p * a[4] + q * a[5], ty = a[2] - q * a[4] - p * a[5]; let k = 0; for (const e of M) if (Math.abs(p * e[4] - q * e[5] + tx - e[1]) < .05 && Math.abs(q * e[4] + p * e[5] + ty - e[2]) < .05) k++; if (k > bn) { bn = k; best = [p, q, tx, ty]; } }
    if (bn < 6) return null; for (let z = 0; z < 3; z++) { const [p, q, tx, ty] = best, I = M.filter(e => Math.hypot(p * e[4] - q * e[5] + tx - e[1], q * e[4] + p * e[5] + ty - e[2]) < .06); if (new Set(I.map(e => e[0])).size < 6) return null; let ax = 0, ay = 0, bx = 0, by = 0; for (const e of I) { ax += e[4]; ay += e[5]; bx += e[1]; by += e[2]; } const k = I.length; ax /= k; ay /= k; bx /= k; by /= k; let A = 0, B = 0, N = 0; for (const e of I) { const X = e[4] - ax, Y = e[5] - ay, U = e[1] - bx, V = e[2] - by; A += X * U + Y * V; B += X * V - Y * U; N += X * X + Y * Y; } if (N < 1e-4) return null; A /= N; B /= N; best = [A, B, bx - A * ax + B * ay, by - B * ax - A * ay]; }
    const [p, q, tx, ty] = best, sc = Math.hypot(p, q), a = Math.atan2(q, p) + fi, C = Math.cos(a), S = Math.sin(a), R = mul(R0, [C, S, 0, -S, C, 0, 0, 0, 1]), t = mv(R, [tx, ty, h0 * sc]); return { R, t: [-t[0], -t[1], -t[2]] };
  }
}

// ---------- tracking ----------
const PS = 8, PN = PS * PS, T = new Float32Array(PN);
export class FloorTracker {
  constructor(o = {}) { this.useMarker = true; this.range = o.range || 2.6; this.far = 7; /* points may lie further out than the small top view reaches */ this.det = new MarkerDetector(); this.fRatio = o.f || 0.8; this.fixedF = !!o.f; this.reset(); }
  reset() { this.mis = 0; this.fast = 0; this.risk = 0; this.dry = 0; this.from = null; this.lastKf = -99; this.prob = 0; this.avR = 0.6; this.lastR = 0; this.P = null; this.kf = []; this.pts = []; this.fail = 0; this.good = 0; this.frame = 0; this.cand = null; this.state = 'search'; this.vel = [0, 0, 0, 0, 0, 0]; this.views = []; this.M = null; this.shared = null; this.anchors = []; this.mapping = false; this.lastObs = []; this.prob = 0; this.fDone = this.fixedF; this.disp = null; this.gs = [0, 0, 0]; this.prints = new Prints(this); }
  K(w, h) { return { f: this.fRatio * Math.max(w, h), cx: (w - 1) / 2, cy: (h - 1) / 2 }; }

  // gyro: [rotation hypothesis A, hypothesis B] as angle vectors in the camera frame since the last frame (or null)
  process(gray, w, h, gyro, aux) {
    this.aux = aux;
    const pyr = pyramid(gray, w, h), K = this.K(w, h); this.frame++; this.pyr = pyr; this.w = w; this.h = h;
    const prev = this.P; let pred = null;
    if (prev) pred = this.predict(prev, gyro);
    let mk = null; const lost = !prev || this.fail > 0;
    if (this.useMarker && (this.frame % 3 === 0 || !this.fDone || lost && (!this.kf.length || this.frame % 2))) mk = (!lost && this.detectNear(pred, K, pyr[0])) || (lost || !this.fDone && this.frame % 2 || this.frame % 12 === 0 ? this.det.detect(pyr[0]) : null);
    this.marker = mk;
    if (mk && !this.fDone && this.useMarker) this.calibrate(mk.corners.map((c, i) => ({ X: MARKER_WORLD[i][0], Y: MARKER_WORLD[i][1], u: c[0], v: c[1], fix: 1 })), w, h);
    let P = null, inl = 0, ok = false, found = false, mObs = [];
    if (mk) {
      const side = Math.sqrt(mk.area), Hm = homography4(MARKER_WORLD, mk.corners); const wt = side > 60 ? 10 : 5;
      mObs = mk.corners.map((c, i) => ({ X: MARKER_WORLD[i][0], Y: MARKER_WORLD[i][1], u: c[0], v: c[1], w: wt, fix: 1 }));
      let mp = Hm && poseFromH(Hm, K); if (mp) mp = refinePose(mp, K, mObs, 6, 99, 99); if (mp && !this.sane(mp)) mp = null;
      if (mp) {
        let agree = false; if (pred) { let e = 0; for (const o of mObs) { const p = project(pred, K, o.X, o.Y); e += p ? Math.hypot(p[0] - o.u, p[1] - o.v) : 999; } agree = e / 4 < 0.05 * w; }
        const same = this.cand && this.frame - this.cand.f < 8 && Math.hypot(mk.corners[0][0] - this.cand.c[0][0], mk.corners[0][1] - this.cand.c[0][1]) < 0.12 * w;
        this.cand = { c: mk.corners, f: this.frame };
        if (agree) this.mis = 0; if (agree || same) { if (!agree) { // sudden jump: the map stays unless it really disagrees with the marker several times in a row
          if (prev && this.pts.length >= 8) { const q = this.track(mp, K, 1, 6, 80, mObs, 8), v = q ? q.inl / Math.max(1, q.vis) : 0; if (q && q.vis >= 20 && v < 0.2) { if (++this.mis > 5) { this.kf = []; this.pts = []; this.mis = 0; } } else if (v >= 0.3) this.mis = 0; }
          pred = mp; } } else mObs = [];
      } else mObs = [];
    }
    this.lastObs = []; if (pred && this.pts.length >= 8) {
      const big = this.fail > 2;
      let r = big ? this.track(pred, K, 2, 9, 60, mObs, 14) : this.track(pred, K, 1, 6, 55, mObs, 8);
      if (!r && !big) r = this.track(pred, K, 2, 9, 60, mObs, 14);
      if (r) { const q = this.track(r.P, K, 0, big ? 5 : 3, 100, mObs, 3); this.lastR = q ? q.inl / Math.max(1, q.vis) : 0; if (q && (q.inl >= 12 || (mObs.length && q.inl >= 5)) && q.inl > 0.5 * q.n && (mObs.length || this.lastR > (big || this.prob || this.mapping ? this.minR() : 0.28)) && this.sane(q.P)) { P = q.P; inl = q.inl; ok = true; if (!this.prob && !big) this.learn(q, K, mObs.length > 0); this.lastObs = q.obs.filter(o => o.in); if (this.shared && !this.fDone && this.frame % 6 === 0) { const so = this.lastObs.filter(o => o.p.sh); if (so.length >= 20) { this.P = P; this.calibrate(so.slice(0, 40).sort((a, b) => a.u - b.u), w, h); } } } }
      if (!ok && !big && !mObs.length) { // a blurred picture: fine detail is gone, but larger patches still tell where we are. Good enough until the phone slows down
        const w3 = logR(mul(pred.R, tr(prev.R))); if (len(w3) > .012 || this.fast > 0) { let a = r || this.track(pred, K, 2, 9, 80, [], 14); if (a) for (const [L, rad] of [[1, 6], [2, 4]]) { const q = this.track(a.P, K, L, rad, 110, [], L === 1 ? 7 : 9); if (q && q.inl >= 14 && q.inl > .5 * q.n && q.inl > .3 * q.vis && this.sane(q.P)) { P = q.P; inl = q.inl; ok = true; this.lastR = q.inl / q.vis; this.lastObs = q.obs.filter(o => o.in); this.fast = 4; break; } } } }
      if (ok && this.fast > 0) this.fast--; }
    if (!ok && mObs.length && pred) { const q = refinePose(pred, K, mObs, 8, 99, 99); if (q && this.sane(q)) { P = q; ok = true; } }
    if (!ok && prev && this.fail > 2 && this.kf.length) { // finding the place by its look
      const t = tiny(pyr), W = 24, H = t.length / W, c = [];
      if (this.frame % 2 === 0) for (const k of this.kf) {
        if (this.fail > 30 || k.w !== w || k.tiny.length !== t.length) continue; let bs = -1, bx = 0, by = 0;
        for (let sy = -7; sy <= 7; sy++) for (let sx = -7; sx <= 7; sx++) {
          let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0; for (let y = Math.max(0, -sy); y < Math.min(H, H - sy); y++) for (let x = Math.max(0, -sx); x < Math.min(W, W - sx); x++) { const p = k.tiny[y * W + x], q = t[(y + sy) * W + x + sx]; n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; }
          const va = aa - a * a / n, vb = bb - b * b / n, v = va > 1e-6 && vb > 1e-6 ? (ab - a * b / n) / Math.sqrt(va * vb) * Math.sqrt(n / t.length) ** .5 : -1; if (v > bs) { bs = v; bx = sx; by = sy; }
        }
        c.push([bs, k, bx * w / W, by * h / H]);
      }
      c.sort((a, b) => b[0] - a[0]);
      for (const [v, k, du, dv] of c.slice(0, 3)) {
        if (v < 0.5) break; const E = expR([-dv / K.f, du / K.f, 0]), P0 = { R: mul(E, k.P.R), t: mv(E, k.P.t) };
        const r = this.track(P0, K, 2, 11, 80, [], 18); if (!r) continue; const q = this.track(r.P, K, 0, 6, 100, [], 3);
        if (q && q.inl >= 16 && q.inl > 0.55 * q.n && q.inl > this.minR() * q.vis && this.sane(q.P) && this.likely(q.P, gyro)) { P = q.P; inl = q.inl; ok = found = true; this.lastR = q.inl / q.vis; break; }
      }
    }
    if (!ok && prev && this.fail > 2) { // from anywhere: prints of the floor
      const P1 = this.prints.find(pred, K, aux?.up, this.fail > 6); if (P1 && this.sane(P1)) { const r = this.track(P1, K, 2, 7, 80, [], 14), q = r && this.track(r.P, K, 0, 6, 100, [], 3); if (q && q.inl >= 16 && q.inl > 0.55 * q.n && q.inl > this.minR() * q.vis && this.sane(q.P) && this.likely(q.P, gyro)) { P = q.P; inl = q.inl; ok = found = true; this.lastR = q.inl / q.vis; } }
    }
    if (!ok && prev && this.fail > 1 && this.fail < 40 && this.frame % 2) { const q = this.findOnMosaic(pred, K); if (q && this.likely(q.P, gyro)) { P = q.P; inl = q.inl; ok = found = true; this.lastR = q.inl / q.vis; } }
    // trial period after losing the floor: nothing goes into the map until several frames in a row agree
    if (ok && prev && (found || this.fail > (this.mapping ? 0 : 2) && !(this.fail < 3 && inl >= 18 && this.lastR > .4)) && !this.prob && !mObs.length) this.prob = 5; if (!ok) this.prob = this.prob ? 5 : 0; const trial = ok && this.prob > 0 && --this.prob > 0 && !mObs.length;
    if (trial) { this.P = P; this.vel = [0, 0, 0, 0, 0, 0]; this.fail = Math.max(1, Math.min(this.fail, 2)); this.good = 0; this.state = 'weak'; this.smooth(K); this.inl = inl; return { P: this.disp, raw: this.P, K, state: this.state, marker: !!mk, inl }; }
    if (ok) { if (this.frame % 12 === 7) { const k = this.kf.find(k => k.pyr && (!k.pr || k.prP !== k.P)); if (k) this.prints.learn(k); /* a little at a time, so that it is ready when it is needed */ } if (this.frame % 5 === 0 && this.fDone) this.updateMosaic(P, K);
      if (prev && this.fail === 0) this.scoreGyro(prev, P, gyro); else this.vel = [0, 0, 0, 0, 0, 0];
      this.P = P; this.fail = 0; this.good++; this.state = 'ok'; if (this.pts.length >= 8) this.avR += (this.lastR - this.avR) * 0.08;
      this.markObs = mObs.length ? mObs.map(o => ({ X: o.X, Y: o.Y, u: o.u, v: o.v, fx: 1 })) : null; this.maybeKeyframe(P, K, pyr, inl);
    } else if (prev) { if (!this.fail) this.from = camPos(prev); this.P = pred || prev; this.fail++; this.good = 0; this.vel = this.vel.map(v => v * 0.6); this.state = this.fail > 10 ? 'lost' : 'weak'; }
    this.risk += .2 * ((this.fail || this.fast && inl < 32 ? 1 : 0) - this.risk); // close to losing the floor
    this.smooth(K); this.inl = inl; this.Kk = K;
    return this.P ? { P: this.disp, raw: this.P, K, state: this.state, marker: !!mk, inl } : { P: null, K, state: this.state, marker: !!mk, inl };
  }
  detectNear(P, K, img) { // search only where the marker should be
    let x0 = 1e9, x1 = -1e9, y0 = 1e9, y1 = -1e9; for (const [X, Y] of MARKER_WORLD) { const q = project(P, K, X, Y); if (!q) return null; x0 = Math.min(x0, q[0]); x1 = Math.max(x1, q[0]); y0 = Math.min(y0, q[1]); y1 = Math.max(y1, q[1]); }
    const m = 0.45 * Math.max(x1 - x0, y1 - y0) + 8; x0 = Math.max(0, x0 - m | 0); y0 = Math.max(0, y0 - m | 0); x1 = Math.min(img.w, x1 + m | 0); y1 = Math.min(img.h, y1 + m | 0); const w = x1 - x0, h = y1 - y0; if (w < 24 || h < 24) return null;
    const d = new Uint8Array(w * h); for (let y = 0; y < h; y++) d.set(img.d.subarray((y + y0) * img.w + x0, (y + y0) * img.w + x1), y * w);
    this.det2 ||= new MarkerDetector(); const r = this.det2.detect({ w, h, d }, img.w); if (r) r.corners = r.corners.map(c => [c[0] + x0, c[1] + y0]); return r;
  }
  sane(P) { const c = camPos(P); return c[2] > 0.12 && c[2] < 6 && Math.hypot(c[0], c[1]) < 9; }
  likely(P, gyro) { // could the phone have got there since the floor was lost? Floors repeat (tiles, boards), so a look-alike elsewhere must not count
    if (!gyro || !this.from || !this.P || this.fail > 75) return true; const c = camPos(P), a = this.from, w = logR(mul(P.R, tr(this.P.R)));
    return Math.hypot(c[0] - a[0], c[1] - a[1], c[2] - a[2]) < .45 + .07 * this.fail && len(w) < .4 + .012 * this.fail;
  }
  predict(P, gyro) {
    const v = this.vel, i = gyro ? (this.gs[1] < this.gs[2] ? 0 : 1) : -1; let w = [v[0], v[1], v[2]];
    if (gyro && Math.min(this.gs[1], this.gs[2]) <= this.gs[0] * 1.1 + 1e-9) w = gyro[i];
    const E = expR(w), t = mv(E, P.t); return { R: mul(E, P.R), t: [t[0] + v[3], t[1] + v[4], t[2] + v[5]] };
  }
  scoreGyro(A, B, gyro) { // which gyroscope axis convention matches the image (browsers differ)
    const D = mul(B.R, tr(A.R)), w = logR(D), t = mv(D, A.t), v = [B.t[0] - t[0], B.t[1] - t[1], B.t[2] - t[2]];
    if (gyro) { const e = q => Math.hypot(q[0] - w[0], q[1] - w[1], q[2] - w[2]), g = this.gs, a = 0.04; g[0] += a * (e(this.vel) - g[0]); g[1] += a * (e(gyro[0]) - g[1]); g[2] += a * (e(gyro[1]) - g[2]); }
    const o = this.vel; this.vel = [w[0], w[1], w[2], v[0], v[1], v[2]].map((x, i) => i < 3 ? 0.8 * x : 0.35 * o[i] + 0.35 * x);
  }
  // focal length: smallest error of known floor points (marker corners or the shared map) over a dozen or so keyframes
  calibrate(obs, w, h) {
    const V = this.views, L = Math.max(w, h), last = V[V.length - 1], c = obs[0], c2 = obs[obs.length >> 1]; if (V.length && V[0].L !== L) V.length = 0;
    if (last && this.frame - last.f < 25 && Math.hypot(c.u - last.a[0], c.v - last.a[1], c2.u - last.a[2], c2.v - last.a[3]) < 0.05 * L) return;
    V.push({ o: obs.map(o => ({ X: o.X, Y: o.Y, u: o.u, v: o.v, w: 1, s: o.s, fix: o.fix })), P: this.P, L, w, h, f: this.frame, a: [c.u, c.v, c2.u, c2.v] }); if (V.length < 6) return;
    const cost = r => { const K = { f: r * L, cx: (w - 1) / 2, cy: (h - 1) / 2 }; let s = 0; for (const v of V) { let P0 = v.P; if (v.o.length === 4) { const H = homography4(v.o.map(o => [o.X, o.Y]), v.o.map(o => [o.u, o.v])); P0 = H && poseFromH(H, K); } const P = P0 && refinePose(P0, K, v.o, 7, 99, 9); if (!P) { s += 8; continue; } const n = 4 / v.o.length; for (const q of v.o) { const z = project(P, K, q.X, q.Y); s += n * (z ? Math.min(4, (z[0] - q.u) ** 2 + (z[1] - q.v) ** 2) : 4); } } return s + 0.06 * ((r - 0.82) / 0.1) ** 2; };
    let b = 0, bc = 1e9; const R = [], st = this.shared ? 0.02 : 0.03, lo = this.shared ? Math.max(.58, this.fRatio - .12) : .58, hi = this.shared ? Math.min(1.3, this.fRatio + .13) : 1.3; for (let r = lo; r < hi; r += st) { const c = cost(r); R.push([r, c]); if (c < bc) { bc = c; b = R.length - 1; } }
    if (b > 0 && b < R.length - 1) { const l = R[b - 1][1], n = R[b + 1][1], q = l - 2 * bc + n; this.fRatio = R[b][0] + st * .5 * (l - n) / (q || 1); } else this.fRatio = R[b][0];
    if (V.length >= 14) { this.fDone = true; if (!this.shared) { this.M = null; this.kf = []; this.pts = []; this.lastKf = -99; } }
  }
  track(P, K, L, rad, max, mObs, gate) {
    const img = this.pyr[L], { w, h, d } = img, sc = 1 << L, vis = [];
    for (const p of this.pts) { const q = project(P, K, p.X, p.Y); if (!q) continue; const x = (q[0] + .5) / sc - .5, y = (q[1] + .5) / sc - .5, m = PS / 2 + 2; if (x < m || y < m || x > w - m - 1 || y > h - m - 1) continue; vis.push([p, x, y, p.q + ((p.id * 7919 + this.frame * 31) % 97) / 97 * .6 + (p.sh ? .25 : 0)]); }
    if (vis.length < 6) return null; if (vis.length > max) { vis.sort((a, b) => b[3] - a[3]); vis.length = max; }
    const obs = [];
    for (const [p, x, y] of vis) {
      const Jc = this.jac(P, K, p.X, p.Y), Js = p.J, det = Jc[0] * Jc[3] - Jc[1] * Jc[2]; if (Math.abs(det) < 1e-3) continue;
      const i0 = Jc[3] / det, i1 = -Jc[1] / det, i2 = -Jc[2] / det, i3 = Jc[0] / det;
      const a = (Js[0] * i0 + Js[1] * i2) * sc, b = (Js[0] * i1 + Js[1] * i3) * sc, c = (Js[2] * i0 + Js[3] * i2) * sc, e = (Js[2] * i1 + Js[3] * i3) * sc, dt = a * e - b * c; if (dt <= 0) continue;
      const s = Math.sqrt(dt), ls = Math.max(0, Math.min(2, Math.round(Math.log2(s)))), r = s / (1 << ls); if (r > 2.2 || r < 0.35) continue;
      const src = p.kf.pyr[ls], k = 1 / (1 << ls), bx = (p.u + .5) * k - .5, by = (p.v + .5) * k - .5; let m = 0, bad = false;
      for (let j = 0, n = 0; j < PS; j++) for (let i = 0; i < PS; i++, n++) { const dx = i - PS / 2 + .5, dy = j - PS / 2 + .5, X = bx + (a * dx + b * dy) * k, Y = by + (c * dx + e * dy) * k; if (X < 0 || Y < 0 || X >= src.w - 1 || Y >= src.h - 1) { bad = true; j = PS; break; } m += T[n] = bil(src.d, src.w, X, Y); }
      if (bad) continue; m /= PN; let tn = 0; for (let n = 0; n < PN; n++) { T[n] -= m; tn += T[n] * T[n]; } if (tn < PN * 12) continue; tn = Math.sqrt(tn);
      const x0 = Math.round(x + .5), y0 = Math.round(y + .5); let best = -1, bi = 0, bj = 0, second = -1;
      const score = (cx, cy) => { let o = (cy - PS / 2) * w + cx - PS / 2, n = 0, S = 0, Q = 0, C = 0; for (let j = 0; j < PS; j++, o += w - PS) for (let i = 0; i < PS; i++, o++, n++) { const v = d[o]; S += v; Q += v * v; C += v * T[n]; } const va = Q - S * S / PN; return va < 60 ? -1 : C / (Math.sqrt(va) * tn); };
      const R2 = (rad + .5) ** 2;
      for (let j = -rad; j <= rad; j++) for (let i = -rad; i <= rad; i++) { if (i * i + j * j > R2) continue; const cx = x0 + i, cy = y0 + j; if (cx < PS / 2 || cy < PS / 2 || cx > w - PS / 2 || cy > h - PS / 2) continue; const v = score(cx, cy); if (v > best) { best = v; bi = i; bj = j; } }
      if (best < (L ? 0.72 : 0.78)) { p.q *= 0.96; continue; }
      let fx = 0, fy = 0; const cx = x0 + bi, cy = y0 + bj;
      if (cx > PS / 2 && cy > PS / 2 && cx < w - PS / 2 && cy < h - PS / 2) { const l = score(cx - 1, cy), r2 = score(cx + 1, cy), u = score(cx, cy - 1), dn = score(cx, cy + 1), q = l - 2 * best + r2, z = u - 2 * best + dn; if (q < 0) fx = Math.max(-.5, Math.min(.5, .5 * (l - r2) / q)); if (z < 0) fy = Math.max(-.5, Math.min(.5, .5 * (u - dn) / z)); }
      const U = (cx - .5 + fx + .5) * sc - .5, V = (cy - .5 + fy + .5) * sc - .5, pu = (x + .5) * sc - .5, pv = (y + .5) * sc - .5;
      obs.push({ X: p.X, Y: p.Y, u: U, v: V, w: best * best * (0.4 + Math.min(1, p.n / 10)), p, du: U - pu, dv: V - pv });
    }
    if (obs.length < 6 && !mObs.length) return null;
    let use = obs;
    if (L && obs.length > 5) { const md = k => { const s = obs.map(o => o[k]).sort((a, b) => a - b); return s[s.length >> 1]; }, mu = md('du'), mw = md('dv'), sp = obs.map(o => Math.hypot(o.du - mu, o.dv - mw)).sort((a, b) => a - b), g = Math.max(4 * sc / 2, 2.5 * sp[sp.length >> 1]); use = obs.filter(o => Math.hypot(o.du - mu, o.dv - mw) < g); }
    const S = K.f / 400, Q = refinePose(P, K, [...use, ...mObs], L ? 8 : 7, gate * 2 * S, gate * S); if (!Q) return null;
    let inl = 0; for (const o of obs) { const q = project(Q, K, o.X, o.Y); o.e = q ? Math.hypot(q[0] - o.u, q[1] - o.v) : 99; o.in = o.e < (L ? 2 * sc : 2) * Math.max(1, S); if (o.in) inl++; }
    if (L && inl < 6 && !mObs.length) return null;
    return { P: Q, obs, inl, n: obs.length, vis: vis.length };
  }
  jac(P, K, X, Y) { const { R, t } = P, x = R[0] * X + R[1] * Y + t[0], y = R[3] * X + R[4] * Y + t[1], z = R[6] * X + R[7] * Y + t[2], k = K.f / (z * z); return [k * (R[0] * z - x * R[6]), k * (R[1] * z - x * R[7]), k * (R[3] * z - y * R[6]), k * (R[4] * z - y * R[7])]; }
  learn(q, K, anchored) {
    for (const o of q.obs) {
      const p = o.p; if (o.in) { p.n++; p.q = Math.min(1, p.q + 0.04); p.bad *= 0.9; if (p.sh) continue; const g = p.n < 12 ? 0.25 / Math.sqrt(p.n) : anchored ? 0.04 : 0.004, r = unproject(q.P, K, o.u, o.v); if (r && r[2] > 0.25) { p.X += g * (r[0] - p.X); p.Y += g * (r[1] - p.Y); } }
      else { p.bad += 1; p.q -= 0.08; }
    }
    if (this.pts.length) this.pts = this.pts.filter(p => { if (p.sh) { p.q = Math.max(.05, p.q); return true; } return p.bad < 5 && p.q > -0.4; });
  }
  maybeKeyframe(P, K, pyr, inl, force) {
    if (!force && this.good < 2 || this.useMarker && !this.fDone && this.frame < 40) { if (this.pts.length) return; }
    const c = camPos(P), z = [P.R[6], P.R[7], P.R[8]], last = this.lastKf ?? -99; let near = 9;
    for (const k of this.kf) if (k.w === this.w && !k.soft) { const d = Math.hypot(k.c[0] - c[0], k.c[1] - c[1], k.c[2] - c[2]) / 0.3 + Math.acos(Math.min(1, dot(k.z, z))) / 0.3; if (d < near) near = d; }
    // Helper points: when the picture moves onto floor with nothing to hold on to yet, points are laid there at once, even from a blurred frame.
    // They only carry the tracking across and give way to sharp ones as soon as the phone is steadier
    const blur = Math.abs(this.vel[0]) + Math.abs(this.vel[1]) > 0.02, normal = (near > 1 || inl < 30 && near > 0.35) && this.frame - last >= 4 && !blur, help = !force && !normal && inl >= 10 && this.frame - last >= 2 && this.frame > (this.dry || 0) && this.bare(P, K);
    if (!force && !normal && !help) return;
    this.lastKf = this.frame;
    const k = { P, c, z, pyr, w: this.w, h: this.h, tiny: tiny(pyr), obs: this.lastObs.map(o => ({ p: o.p, u: o.u, v: o.v })), keep: !!force, soft: help && (blur || !this.mapping), up: this.aux?.up || null, th: this.aux?.rgba ? thumb(this.aux.rgba, this.w, this.h) : null }; if (this.markObs) for (const o of this.markObs) k.obs.push(o); let added = this.addPoints(k, K); if (help && added < 4) { this.dry = this.frame + 6; return; } this.newKf = true;
    if (force || added > 3 || this.kf.length < 3 || this.mapping) { this.kf.push(k); const helpers = this.mapping ? 0 : this.kf.filter(k => k.soft).length; if (this.kf.length > (this.mapping ? 60 : 30) || helpers > 8) { let i = this.kf.findIndex((k, i) => i && k.soft && i < this.kf.length - (this.mapping ? 12 : 1)); if (i < 0) i = Math.max(1, this.kf.findIndex((k, i) => i && !k.keep)); const o = this.kf.splice(i, 1)[0]; this.pts = this.pts.filter(p => p.kf !== o); } }
  }
  bare(P, K) { // is a good part of the floor in view still without points?
    const N = 5, c = new Uint8Array(N * N), w = this.w / N, h = this.h / N; for (const p of this.pts) { if (p.q < 0) continue; const q = project(P, K, p.X, p.Y); if (q && q[0] >= 0 && q[1] >= 0 && q[0] < this.w && q[1] < this.h) c[(q[1] / h | 0) * N + (q[0] / w | 0)]++; }
    let n = 0, e = 0; for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const r = unproject(P, K, (x + .5) * w, (y + .5) * h); if (!r || r[2] < .22 || r[3] > 5) continue; n++; if (c[y * N + x] < 2) e++; } return e >= 4 && e > n * .2;
  }
  addAnchor(u, v) { // an arena point marked by the user; stored in a keyframe, so it improves together with the map
    const K = this.K(this.w, this.h), r = this.P && unproject(this.P, K, u, v); if (!r || this.state !== 'ok') return null; const k0 = this.kf[this.kf.length - 1];
    if (this.kf.length > 24) { /* many points: one keyframe per standing spot is enough, so that some are left for the walk */ const c = camPos(this.P); for (let i = this.kf.length - 1; i > this.kf.length - 9 && i > 0; i--) { const k = this.kf[i], d = k.keep && camPos(k.P), q = d && Math.hypot(c[0] - d[0], c[1] - d[1], c[2] - d[2]) < .05 && project(k.P, K, r[0], r[1]); if (q && q[0] > 4 && q[1] > 4 && q[0] < this.w - 5 && q[1] < this.h - 5) { const a = { X: r[0], Y: r[1], u: q[0], v: q[1], kf: k }; (this.anchors ||= []).push(a); return a; } } }
    this.maybeKeyframe(this.P, K, this.pyr, 99, true); if (this.kf[this.kf.length - 1] === k0) return null; const a = { X: r[0], Y: r[1], u, v, kf: this.kf[this.kf.length - 1] }; (this.anchors ||= []).push(a); return a;
  }
  addPoints(k, K) {
    const s = k.pyr[1], { w, h, d } = s, G = 12, cell = Math.max(10, w / G), gx = Math.ceil(w / cell), gy = Math.ceil(h / cell), occ = new Uint8Array(gx * gy), best = new Float32Array(gx * gy), bp = new Int32Array(gx * gy);
    const cellOf = p => { const q = project(k.P, K, p.X, p.Y); if (!q) return -1; const x = Math.floor(q[0] / 2 / cell), y = Math.floor(q[1] / 2 / cell); return x >= 0 && y >= 0 && x < gx && y < gy ? y * gx + x : -1; }; for (const p of this.pts) { if (p.soft && !k.soft) continue; const c = cellOf(p); if (c >= 0) occ[c]++; }
    for (let y = 8; y < h - 8; y += 1) for (let x = 8; x < w - 8; x += 1) {
      const c = (y / cell | 0) * gx + (x / cell | 0); if (occ[c] > 1) continue; const i = y * w + x; const q = Math.abs(d[i + 2] - d[i - 2]) + Math.abs(d[i + 2 * w] - d[i - 2 * w]) + Math.abs(d[i + w + 1] - d[i - w - 1]); if (q < 14) continue;
      let a = 0, b = 0, e = 0; for (let j = -2; j <= 2; j++) for (let n = -2; n <= 2; n++) { const o = i + j * w + n, X = d[o + 1] - d[o - 1], Y = d[o + w] - d[o - w]; a += X * X; b += X * Y; e += Y * Y; }
      const m = (a + e) / 2 - Math.sqrt(((a - e) / 2) ** 2 + b * b); if (m > best[c]) { best[c] = m; bp[c] = i; }
    }
    let n = 0; this.pid ||= 0;
    for (let c = 0; c < best.length; c++) if (best[c] > 500) { const u = (bp[c] % w + .5) * 2 - .5, v = ((bp[c] / w | 0) + .5) * 2 - .5, r = unproject(k.P, K, u, v); if (!r || r[2] < 0.2 || Math.hypot(r[0], r[1]) > this.far) continue; const p = { X: r[0], Y: r[1], u, v, kf: k, J: this.jac(k.P, K, r[0], r[1]), soft: k.soft, n: 0, q: .5, bad: 0, id: this.pid++ }; this.pts.push(p); k.obs?.push({ p, u, v }); n++; if (!k.soft) occ[c]++; }
    if (!k.soft && n > 8) this.pts = this.pts.filter(p => { if (!p.soft) return true; const c = cellOf(p); return c < 0 || !occ[c]; });
    if (this.pts.length > (this.mapping ? 1600 : 900)) { this.pts.sort((a, b) => (b.sh ? 9 : b.q) - (a.sh ? 9 : a.q)); this.pts.length = this.mapping ? 1300 : 700; }
    return n;
  }
  // Small top view of the floor: helps to recover after the phone was put away or moved fast
  updateMosaic(P, K) {
    const N = this.MN = Math.round(2 * this.range / 0.025), M = this.M ||= new Float32Array(N * N), s = this.pyr[2]; const c = camPos(P);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) { const X = (x + .5) * .025 - this.range, Y = (y + .5) * .025 - this.range; if (c[2] < 0.3 * Math.hypot(X - c[0], Y - c[1])) continue; const q = project(P, K, X, Y); if (!q) continue; const u = q[0] / 4, v = q[1] / 4; if (u < 0 || v < 0 || u >= s.w - 1 || v >= s.h - 1) continue; const g = bil(s.d, s.w, u, v) + 1, i = y * N + x; M[i] = M[i] ? M[i] + .25 * (g - M[i]) : g; }
  }
  minR() { return this.mapping ? Math.max(0.36, Math.min(0.6, 0.66 * this.avR)) : 0.42; } // how certain a recovered place must be (stricter while mapping, because a mistake would spoil the map)
  findOnMosaic(P, K) {
    const M = this.M, N = this.MN, s = this.pyr[2]; if (!M || !P) return null; const c = camPos(P), cells = [], A = 28;
    for (let y = 0; y < N; y += 1) for (let x = (y & 1); x < N; x += 2) { const X = (x + .5) * .025 - this.range, Y = (y + .5) * .025 - this.range; if (c[2] < 0.3 * Math.hypot(X - c[0], Y - c[1])) continue; const q = project(P, K, X, Y); if (!q) continue; const u = q[0] / 4, v = q[1] / 4; if (u < 0 || v < 0 || u >= s.w - 1 || v >= s.h - 1) continue; cells.push([x, y, bil(s.d, s.w, u, v)]); }
    if (cells.length < 250) return null; const st = Math.max(1, cells.length / 1300), C = []; for (let i = 0; i < cells.length; i += st) C.push(cells[i | 0]); const res = [];
    for (let dy = -A; dy <= A; dy++) for (let dx = -A; dx <= A; dx++) { let n = 0, a = 0, b = 0, aa = 0, bb = 0, ab = 0; for (const e of C) { const x = e[0] + dx, y = e[1] + dy; if (x < 0 || y < 0 || x >= N || y >= N) continue; const p = M[y * N + x]; if (!p) continue; const q = e[2]; n++; a += p; b += q; aa += p * p; bb += q * q; ab += p * q; } if (n < 0.35 * C.length) continue; const va = aa - a * a / n, vb = bb - b * b / n; if (va < n * 2 || vb < n * 2) continue; res.push([(ab - a * b / n) / Math.sqrt(va * vb) - 0.1 * Math.hypot(dx, dy) / A, dx, dy]); }
    res.sort((a, b) => b[0] - a[0]); const tried = []; let best = null;
    for (const [v, dx, dy] of res) { if (v < 0.3 || tried.length > 3) break; if (tried.some(t => Math.hypot(t[0] - dx, t[1] - dy) < 4)) continue; tried.push([dx, dy]); const t = mv(P.R, [c[0] + dx * .025, c[1] + dy * .025, c[2]]), P0 = { R: P.R, t: [-t[0], -t[1], -t[2]] }; const r = this.track(P0, K, 2, 10, 80, [], 18); if (!r) continue; const q = this.track(r.P, K, 0, 6, 100, [], 3); if (q && q.inl >= 16 && q.inl > 0.55 * q.n && q.inl > this.minR() * q.vis && this.sane(q.P) && (!best || q.inl / q.vis > best.inl / best.vis)) best = q; }
    return best;
  }
  smooth(K) {
    if (!this.P) { this.disp = null; return; } if (!this.disp) { this.disp = this.P; return; }
    let e = 0; for (const [X, Y] of [[0, 0], [.5, .3], [-.4, .5]]) { const a = project(this.P, K, X, Y), b = project(this.disp, K, X, Y); e += a && b ? Math.hypot(a[0] - b[0], a[1] - b[1]) : 20; }
    const a = Math.min(1, 0.3 + e / 3 / 3), w = logR(mul(this.P.R, tr(this.disp.R))), E = expR(w.map(v => v * a));
    const c0 = camPos(this.disp), c1 = camPos(this.P), c = c0.map((v, i) => v + a * (c1[i] - v)), R = orthonormal(mul(E, this.disp.R)), t = mv(R, c); this.disp = { R, t: [-t[0], -t[1], -t[2]] };
  }
  // Start without a marker: the sensors' vertical is enough. The scale is nominal (phone about 1.4 m above the floor).
  startFromUp(gray, w, h, up, aux, height = 1.4) {
    const f = this.fRatio, mp = this.mapping; this.reset(); this.fRatio = f; this.mapping = mp; /* mapping mode survives the start */ this.useMarker = false; this.fDone = true; this.aux = aux; const K = this.K(w, h), n = norm(up); if (n[2] > -0.28) return false;
    const s = -height / n[2], o = [0, 0, s]; let x = [1 - n[0] * n[0], -n[0] * n[1], -n[0] * n[2]]; x = norm(x); const y = cross(n, x), P = { R: [x[0], y[0], n[0], x[1], y[1], n[1], x[2], y[2], n[2]], t: o }; if (!this.sane(P)) return false;
    this.P = this.disp = P; this.good = 5; this.state = 'ok'; this.pyr = pyramid(gray.slice(), w, h); this.w = w; this.h = h; this.maybeKeyframe(P, K, this.pyr, 0); return this.pts.length >= 12;
  }
}
function thumb(d, w, h) { // small color picture of the keyframe, for finding obstacles
  const W = w / 3 | 0, H = h / 3 | 0, o = new Uint8Array(W * H * 3); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { let r = 0, g = 0, b = 0; for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) { const k = ((y * 3 + j) * w + x * 3 + i) * 4; r += d[k]; g += d[k + 1]; b += d[k + 2]; } const q = (y * W + x) * 3; o[q] = r / 9; o[q + 1] = g / 9; o[q + 2] = b / 9; } return { d: o, w: W, h: H };
}
export function drawMarker(cv, px) { const k = Math.floor(px / 9), s = 9 * k; cv.width = cv.height = s; const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, s, s); c.fillStyle = '#000'; for (let y = 0; y < 7; y++) for (let x = 0; x < 7; x++) if (!x || !y || x === 6 || y === 6 || PATTERN[y - 1][x - 1] === '1') c.fillRect((x + 1) * k, (y + 1) * k, k, k); }
