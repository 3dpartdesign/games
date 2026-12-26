// The shared floor map. The host builds and sends it, guests line their view up with it.
import { project, unproject, refinePose, solveN, expR, mul, mv, tr, camPos, pyramid, bil } from './vision.js';

// Joint refinement of all keyframes, points and the focal length (bundle adjustment on a plane)
export function bundle(T, iters = 3, prior = {}) {
  const kfs = T.kf.filter(k => k.obs && k.w === T.w), n = kfs.length; if (n < 3) return null; const cnt = new Map(); for (const k of kfs) for (const o of k.obs) if (!o.fx) cnt.set(o.p, (cnt.get(o.p) || 0) + 1);
  const pts = []; for (const [p, c] of cnt) if (c >= 2 && !p.sh && p.bad < 5) { p.bi = pts.length; pts.push(p); } else p.bi = -1; if (pts.length < 12) return null;
  const C = 6 * n + 1, L = Math.max(T.w, T.h), cx = (T.w - 1) / 2, cy = (T.h - 1) / 2, S = L / 480; let f = T.fRatio, cam = kfs.map(k => ({ R: k.P.R, t: k.P.t })), X = pts.map(p => [p.X, p.Y]), lam = 1e-3; const X0 = X.map(x => x.slice()), wUp = prior.up ?? 900, f0 = prior.f0 ?? 0.82, wf = prior.wf ?? 250; let marker = false;
  const cost = (cam, X, f) => { let s = wf * ((f - f0)) ** 2 * 1; const F = f * L; for (let i = 0; i < n; i++) { const { R, t } = cam[i]; for (const o of kfs[i].obs) { let x, y; if (o.fx) { x = o.X; y = o.Y; } else { const j = o.p.bi; if (j < 0 || j === undefined) continue; x = X[j][0]; y = X[j][1]; } const z = R[6] * x + R[7] * y + t[2]; if (z < .05) { s += 9; continue; } const e = Math.hypot(o.u - F * (R[0] * x + R[1] * y + t[0]) / z - cx, o.v - F * (R[3] * x + R[4] * y + t[1]) / z - cy) / S; s += e < 1.5 ? e * e : 3 * e - 2.25; } const u = kfs[i].up; if (u) s += wUp * ((R[2] - u[0]) ** 2 + (R[5] - u[1]) ** 2 + (R[8] - u[2]) ** 2); } return s; };
  let c0 = cost(cam, X, f); const start = c0;
  for (let it = 0; it < iters; it++) {
    const A = new Float64Array(C * C), g = new Float64Array(C), V = pts.map(() => [0, 0, 0, 0, 0]), W = pts.map(() => []), F = f * L, fi = C - 1;
    A[fi * C + fi] += wf; g[fi] += wf * (f0 - f);
    for (let i = 0; i < n; i++) {
      const { R, t } = cam[i], b = 6 * i;
      for (const o of kfs[i].obs) {
        let x, y, j = -1; if (o.fx) { x = o.X; y = o.Y; marker = true; } else { j = o.p.bi; if (j < 0 || j === undefined) continue; x = X[j][0]; y = X[j][1]; }
        const a = R[0] * x + R[1] * y + t[0], c = R[3] * x + R[4] * y + t[1], z = R[6] * x + R[7] * y + t[2]; if (z < .05) continue; const iz = 1 / z, xn = a * iz, yn = c * iz, eu = (o.u - F * xn - cx) / S, ev = (o.v - F * yn - cy) / S, e = Math.hypot(eu, ev), w = (e < 1.5 ? 1 : 1.5 / e) * (o.fx ? 3 : 1) * (o.w || 1), k = F * iz / S;
        const Ju = [-k * xn * c, k * (z + xn * a), -k * c, k, 0, -k * xn, L * xn / S], Jv = [-k * (z + yn * c), k * yn * a, k * a, 0, k, -k * yn, L * yn / S], id = [b, b + 1, b + 2, b + 3, b + 4, b + 5, fi];
        for (let p = 0; p < 7; p++) { g[id[p]] += w * (Ju[p] * eu + Jv[p] * ev); for (let q = p; q < 7; q++) A[id[p] * C + id[q]] += w * (Ju[p] * Ju[q] + Jv[p] * Jv[q]); }
        if (j >= 0) { const px = [k * (R[0] - xn * R[6]), k * (R[1] - xn * R[7])], py = [k * (R[3] - yn * R[6]), k * (R[4] - yn * R[7])], v = V[j]; v[0] += w * (px[0] * px[0] + py[0] * py[0]); v[1] += w * (px[0] * px[1] + py[0] * py[1]); v[2] += w * (px[1] * px[1] + py[1] * py[1]); v[3] += w * (px[0] * eu + py[0] * ev); v[4] += w * (px[1] * eu + py[1] * ev); const m = new Float64Array(14); for (let p = 0; p < 7; p++) { m[2 * p] = w * (Ju[p] * px[0] + Jv[p] * py[0]); m[2 * p + 1] = w * (Ju[p] * px[1] + Jv[p] * py[1]); } W[j].push([b, m]); }
      }
      const u = kfs[i].up; if (u) { const z = [R[2], R[5], R[8]], J = [[0, z[2], -z[1]], [-z[2], 0, z[0]], [z[1], -z[0], 0]]; for (let r = 0; r < 3; r++) for (let p = 0; p < 3; p++) { g[b + p] += wUp * J[r][p] * (u[r] - z[r]); for (let q = p; q < 3; q++) A[(b + p) * C + b + q] += wUp * J[r][p] * J[r][q]; } }
    }
    let better = false;
    for (let tr_ = 0; tr_ < 4 && !better; tr_++) {
      const B = A.slice(), h = g.slice(), VI = [];
      for (let i = 0; i < C; i++) B[i * C + i] = B[i * C + i] * (1 + lam) + (i < C - 1 ? 1e-3 : 0);
      for (let j = 0; j < pts.length; j++) {
        const v = V[j], a = v[0] * (1 + lam) + 1e-3, d = v[2] * (1 + lam) + 1e-3, D = a * d - v[1] * v[1], vi = [d / D, -v[1] / D, a / D]; VI.push(vi); const w = W[j], Y = w.map(([b, m]) => { const y = new Float64Array(14); for (let p = 0; p < 7; p++) { y[2 * p] = m[2 * p] * vi[0] + m[2 * p + 1] * vi[1]; y[2 * p + 1] = m[2 * p] * vi[1] + m[2 * p + 1] * vi[2]; } return y; });
        for (let s = 0; s < w.length; s++) { const bs = w[s][0], ys = Y[s]; for (let p = 0; p < 7; p++) h[p < 6 ? bs + p : fi] -= ys[2 * p] * v[3] + ys[2 * p + 1] * v[4]; for (let r = 0; r < w.length; r++) { const br = w[r][0], mr = w[r][1]; for (let p = 0; p < 7; p++) { const ip = p < 6 ? bs + p : fi; for (let q = 0; q < 7; q++) { const iq = q < 6 ? br + q : fi; if (iq >= ip) B[ip * C + iq] -= ys[2 * p] * mr[2 * q] + ys[2 * p + 1] * mr[2 * q + 1]; } } } }
      }
      for (let i = 0; i < C; i++) for (let j = 0; j < i; j++) B[i * C + j] = B[j * C + i];
      const d = chol(B, h, C); if (!d) { lam *= 10; continue; }
      const nf = Math.max(.55, Math.min(1.35, f + d[fi])), nc = cam.map((c, i) => { const E = expR([d[6 * i], d[6 * i + 1], d[6 * i + 2]]), q = mv(E, c.t); return { R: mul(E, c.R), t: [q[0] + d[6 * i + 3], q[1] + d[6 * i + 4], q[2] + d[6 * i + 5]] }; }), nx = X.map((x, j) => { const v = V[j], vi = VI[j]; let a = v[3], b = v[4]; for (const [bs, m] of W[j]) for (let p = 0; p < 7; p++) { const e = d[p < 6 ? bs + p : fi]; a -= m[2 * p] * e; b -= m[2 * p + 1] * e; } return [x[0] + vi[0] * a + vi[1] * b, x[1] + vi[1] * a + vi[2] * b]; });
      const c1 = cost(nc, nx, nf); if (c1 < c0) { better = true; const gain = c0 - c1; cam = nc; X = nx; f = nf; c0 = c1; lam = Math.max(1e-6, lam / 6); if (gain < 1e-3 * c0) it = iters; } else lam *= 8;
    }
    if (!better) break;
  }
  T.fRatio = f; kfs.forEach((k, i) => { k.P = { R: cam[i].R, t: cam[i].t }; }); pts.forEach((p, j) => { p.X = X[j][0]; p.Y = X[j][1]; });
  const G = marker ? null : similarity(X, X0); if (G) applyG(T, G, kfs, pts); const K = T.K(T.w, T.h); for (const k of T.kf) { k.c = camPos(k.P); k.z = [k.P.R[6], k.P.R[7], k.P.R[8]]; } for (const p of T.pts) if (!p.sh) { if ((p.bi ?? -1) < 0 && p.kf.P) { const r = unproject(p.kf.P, K, p.u, p.v); if (r) { p.X = r[0]; p.Y = r[1]; } } p.J = T.jac(p.kf.P, K, p.X, p.Y); }
  for (const a of T.anchors || []) { const r = a.kf.P && unproject(a.kf.P, K, a.u, a.v); if (r) { a.X = r[0]; a.Y = r[1]; } }
  let no = 0; for (const k of kfs) for (const o of k.obs) if (o.fx || o.p.bi >= 0) no++; return { from: start, to: c0, rms: Math.sqrt(c0 / Math.max(1, no)), f, n, pts: pts.length };
}
function chol(A, b, n) { // Cholesky decomposition, symmetric matrix
  for (let j = 0; j < n; j++) { let s = A[j * n + j]; for (let k = 0; k < j; k++) s -= A[j * n + k] ** 2; if (!(s > 1e-12)) return null; const d = Math.sqrt(s); A[j * n + j] = d; for (let i = j + 1; i < n; i++) { let t = A[i * n + j]; const a = i * n, c = j * n; for (let k = 0; k < j; k++) t -= A[a + k] * A[c + k]; A[a + j] = t / d; } }
  const x = b; for (let i = 0; i < n; i++) { let t = x[i]; for (let k = 0; k < i; k++) t -= A[i * n + k] * x[k]; x[i] = t / A[i * n + i]; } for (let i = n - 1; i >= 0; i--) { let t = x[i]; for (let k = i + 1; k < n; k++) t -= A[k * n + i] * x[k]; x[i] = t / A[i * n + i]; } return x;
}
// Similarity on the plane: b ≈ s·R(φ)·a + d
export function similarity(a, b) {
  const n = a.length; if (n < 2) return null; let ax = 0, ay = 0, bx = 0, by = 0; for (let i = 0; i < n; i++) { ax += a[i][0]; ay += a[i][1]; bx += b[i][0]; by += b[i][1]; } ax /= n; ay /= n; bx /= n; by /= n; let p = 0, q = 0, d = 0;
  for (let i = 0; i < n; i++) { const x = a[i][0] - ax, y = a[i][1] - ay, u = b[i][0] - bx, v = b[i][1] - by; p += x * u + y * v; q += x * v - y * u; d += x * x + y * y; } if (d < 1e-9) return null; const s = Math.hypot(p, q) / d, c = p / (s * d), e = q / (s * d); if (!(s > 1e-3)) return null;
  const G = { s, c, e, x: bx - s * (c * ax - e * ay), y: by - s * (e * ax + c * ay) }; let r = 0; for (let i = 0; i < n; i++) { const z = simPt(G, a[i]); r += Math.hypot(z[0] - b[i][0], z[1] - b[i][1]) ** 2; } G.err = Math.sqrt(r / n); return G;
}
export const simPt = (G, p) => [G.s * (G.c * p[0] - G.e * p[1]) + G.x, G.s * (G.e * p[0] + G.c * p[1]) + G.y];
export function simPose(G, P) { const R = mul(P.R, [G.c, G.e, 0, -G.e, G.c, 0, 0, 0, 1]), d = mv(R, [G.x, G.y, 0]); return { R, t: [G.s * P.t[0] - d[0], G.s * P.t[1] - d[1], G.s * P.t[2] - d[2]] }; }
function applyG(T, G, kfs, pts) { for (const k of kfs) k.P = simPose(G, k.P); for (const p of pts) [p.X, p.Y] = simPt(G, [p.X, p.Y]); }
// Moves the whole tracking frame (keyframes, points, current pose) to another floor frame
export function regauge(T, G) { const K = T.K(T.w, T.h); for (const k of T.kf) { k.P = simPose(G, k.P); k.c = camPos(k.P); k.z = [k.P.R[6], k.P.R[7], k.P.R[8]]; } for (const p of T.pts) if (!p.sh) { [p.X, p.Y] = simPt(G, [p.X, p.Y]); if (p.kf.P) p.J = T.jac(p.kf.P, K, p.X, p.Y); } for (const a of T.anchors || []) [a.X, a.Y] = simPt(G, [a.X, a.Y]); T.P = simPose(G, T.P); T.disp = T.disp && simPose(G, T.disp); T.vel = [0, 0, 0, 0, 0, 0]; T.M = null; }

// ---------- map package for guests ----------
const TS = 24, RES = 0.006, COLS = 16; // 24x24 px tile, 6 mm per pixel
const enc = u => { let s = ''; for (let i = 0; i < u.length; i += 8192) s += String.fromCharCode(...u.subarray(i, i + 8192)); return btoa(s); }, dec = s => Uint8Array.from(atob(s), c => c.charCodeAt(0));
export function exportMap(T, ok = () => true, max = 230) {
  const K = T.K(T.w, T.h), c = T.pts.filter(p => p.kf?.P && p.n >= 4 && p.q > .3 && p.bad < 2.5 && ok(p.X, p.Y)).sort((a, b) => b.n * b.q - a.n * a.q), cell = new Map(), pick = []; const tile = new Uint8Array(TS * TS);
  for (const lim of [1, 2, 4, 8]) for (const p of c) { if (pick.length >= max) break; if (p.pk) continue; const k = (Math.floor(p.X / .16) * 1000 + Math.floor(p.Y / .16)), m = cell.get(k) || 0; if (m >= lim) continue; if (!cut(T, p, K, tile)) { p.pk = 1; continue; } p.pk = 1; cell.set(k, m + 1); pick.push([p.X, p.Y, tile.slice()]); }
  for (const p of c) delete p.pk; const rows = Math.ceil(pick.length / COLS) || 1, W = COLS * TS, A = new Uint8Array(W * rows * TS); pick.forEach(([, , t], i) => { const ox = i % COLS * TS, oy = (i / COLS | 0) * TS; for (let y = 0; y < TS; y++) A.set(t.subarray(y * TS, y * TS + TS), (oy + y) * W + ox); });
  return { n: pick.length, xy: pick.flatMap(p => [Math.round(p[0] * 1e4) / 1e4, Math.round(p[1] * 1e4) / 1e4]), a: enc(A) };
}
function cut(T, p, K, out) {
  const P = p.kf.P, J = T.jac(P, K, p.X, p.Y), s = Math.sqrt(Math.abs(J[0] * J[3] - J[1] * J[2])) * RES, l = s > 2.6 ? 2 : s > 1.4 ? 1 : 0, im = p.kf.pyr[l], k = 1 / (1 << l); if (s < .45) return false; let mn = 255, mx = 0;
  for (let j = 0; j < TS; j++) for (let i = 0; i < TS; i++) { const q = project(P, K, p.X + (i - TS / 2 + .5) * RES, p.Y - (j - TS / 2 + .5) * RES); if (!q) return false; const x = (q[0] + .5) * k - .5, y = (q[1] + .5) * k - .5; if (x < 0 || y < 0 || x >= im.w - 1 || y >= im.h - 1) return false; const v = bil(im.d, im.w, x, y); out[j * TS + i] = v; if (v < mn) mn = v; if (v > mx) mx = v; } return mx - mn > 14;
}
export function importMap(T, m) {
  const A = dec(m.a), W = COLS * TS, n = Math.min(m.n | 0, 400, m.xy.length >> 1), H = Math.ceil(n / COLS) * TS; if (!n) return T.shared = []; if (A.length !== W * H) throw Error('map'); const at = { pyr: pyramid(A, W, H), atlas: true }, J = [1 / RES, 0, 0, -1 / RES]; T.pid ||= 0;
  T.shared = Array.from({ length: n }, (_, i) => ({ X: +m.xy[2 * i], Y: +m.xy[2 * i + 1], u: i % COLS * TS + TS / 2 - .5, v: (i / COLS | 0) * TS + TS / 2 - .5, kf: at, J, n: 12, q: .8, bad: 0, sh: true, id: T.pid++ })); return T.shared;
}
// Guest alignment: their taps (own) to the host's corners (anchors), then a snap using the floor texture
export function alignTo(T, own, anchors) {
  const n = own.length, ids = anchors.map((_, i) => i), out = []; const add = idx => { const G = similarity(own, idx.map(i => anchors[i])); if (G && G.s > .3 && G.s < 3.2) out.push({ G, idx, id: idx.every((v, i) => v === i) }); }; add(ids.slice(0, n));
  const rec = a => { if (a.length === n) { if (!a.every((v, i) => v === i)) add(a); return; } for (const i of ids) if (!a.includes(i)) rec([...a, i]); }; if (n <= 4 && anchors.length <= 8) rec([]);
  out.sort((a, b) => (a.id ? 0 : a.G.err + .02) - (b.id ? 0 : b.G.err + .02)); return out;
}
export function snap(T, cands, max = 10) { // tries the candidates on the current frame
  const K = T.K(T.w, T.h), keep = T.pts; let best = null; T.pts = T.shared; try { for (const c of cands.slice(0, max)) { if (!c.id && c.G.err > .22) continue; const P0 = simPose(c.G, T.P); if (!T.sane(P0)) continue; for (const [L, r, g] of [[2, 11, 22], [1, 11, 14]]) { const a = T.track(P0, K, L, r, 90, [], g); if (!a) continue; const b = T.track(a.P, K, 1, 6, 120, [], 8) || a, q = T.track(b.P, K, 0, 4, 140, [], 3.2); if (q && q.inl >= 14 && q.inl > .45 * q.n && T.sane(q.P) && (!best || q.inl > best.inl)) best = { inl: q.inl, n: q.n, P: q.P, c }; } if (best && c.id && best.inl > 24) break; } } finally { T.pts = keep; } return best;
}
export function lockTo(T, P) { T.P = T.disp = P; T.pts = T.shared.slice(); T.kf = []; T.M = null; T.vel = [0, 0, 0, 0, 0, 0]; T.fail = 0; T.good = 1; T.lastKf = -99; T.state = 'ok'; T.views = []; T.fDone = false; }
export function lockHost(T) { T.mapping = false; T.fDone = true; T.pts = [...T.shared, ...T.pts.filter(p => !p.sh && p.q > .3)].slice(0, 900); T.views = []; } // the host keeps their own keyframes, because the map was made from them
