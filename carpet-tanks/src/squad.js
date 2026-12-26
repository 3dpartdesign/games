// Commandos: a helicopter drops four soldiers who hunt the chosen tank and fly home on the rope. The host's phone runs this.
import { G, OUT, cellX, idx, heightOf } from './arena.js';
export const HIT = 8, GUN = .8, MANV = 2.3, MANHP = 18; // grenade, rocket and drone: 1/12 of a tank's health; the gun is weaker than a tank's so that the raid lasts longer
const R = Math.random, HIGH = 7.6, TIN = 3.2, TR = 1.2, GR = 14, hyp = Math.hypot, wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
const WANT = [7.5, 6.5, 6.5, 9], RANGE = [12.5, 12.5, 9.5, 15];

// distance of every cell from the target, going around obstacles
export function field(grid, x, y) {
  const F = new Int16Array(G * G).fill(-1), Q = new Int16Array(G * G), s = idx(x, y); let h = 0, t = 0; if (s < 0) return F; F[s] = 0; Q[t++] = s;
  while (h < t) { const i = Q[h++], cx = i % G, cy = i / G | 0; for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) { const X = cx + a, Y = cy + b; if (!a && !b || X < 0 || Y < 0 || X >= G || Y >= G) continue; const n = Y * G + X; if (F[n] >= 0 || grid[n] || a && b && (grid[cy * G + X] || grid[Y * G + cx])) continue; F[n] = F[i] + 1; Q[t++] = n; } }
  return F;
}
function follow(g, F, m) { // direction two cells ahead along the shortest path
  let i = idx(m.x, m.y); if (!F || i < 0 || F[i] < 0) return null; if (!F[i]) return [0, 0];
  for (let k = 0; k < 2; k++) { const cx = i % G, cy = i / G | 0; let b = i; for (let q = -1; q <= 1; q++) for (let p = -1; p <= 1; p++) { const X = cx + p, Y = cy + q; if (X < 0 || Y < 0 || X >= G || Y >= G) continue; const n = Y * G + X; if (F[n] >= 0 && F[n] < F[b] && !(p && q && (g.grid[cy * G + X] || g.grid[Y * G + cx]))) b = n; } i = b; }
  const dx = cellX(i % G) - m.x, dy = cellX(i / G | 0) - m.y, d = hyp(dx, dy) || 1; return [dx / d, dy / d];
}
const nearTank = (g, x, y) => { let d = 99; for (const t of g.tanks) if (!t.dead) d = Math.min(d, hyp(t.x - x, t.y - y)); return d; };
function pickSpot(g, score) { let b = null, bs = -1e9; for (let k = 0; k < 80; k++) { const c = g.inside[R() * g.inside.length | 0]; if (c === undefined) break; const x = cellX(c % G), y = cellX(c / G | 0); if (!g.free(x, y, 1)) continue; const s = score(x, y, c); if (s > bs) { bs = s; b = [x, y]; } } return b || g.spot(.6); }

export function callSquad(g, t, e) {
  const [x, y] = pickSpot(g, (x, y) => { const d = hyp(x - e.x, y - e.y); return -Math.abs(d - 9) - (nearTank(g, x, y) < 5 ? 6 : 0) + (g.see(x, y, e.x, e.y) ? 2 : 0); }), q = { id: g.sid++, o: t.id, c: t.color, tgt: e.id, x, y, st: 'in', t: 0, n: 0, ft: 0, f: null };
  g.squads.push(q); g.helis.push({ id: g.sid++, q: q.id, c: t.color, x, y, a: Math.atan2(y - t.y, x - t.x) + (R() - .5), t: 0, out: 0, pick: false }); g.ev.push(['a', t.id, 'squad', x, y, e.x, e.y]);
}
export const heliPos = h => { const u = Math.min(1, h.t / TIN), w = (1 - u) * (1 - u); let d = -42 * w, z = HIGH + w * 3; if (h.out > 0) { const e = h.out; d = e < 2.6 ? 2.3 * e * e : 15.5 + 12 * (e - 2.6); z += Math.min(2.2, e * 1.3); } return { x: h.x + Math.cos(h.a) * d, y: h.y + Math.sin(h.a) * d, z, d }; };
export const leave = (g, q, won) => { if (q.st === 'leave' || q.st === 'up') return; q.st = 'leave'; q.t = 0; q.f = null; const M = g.men.filter(m => m.q === q.id && !m.off); if (!M.length) return; const F = field(g.grid, M[0].x, M[0].y); [q.x, q.y] = pickSpot(g, (x, y, c) => F[c] < 0 ? -99 : Math.min(8, nearTank(g, x, y)) * 1.4 + hyp(x, y) * .3 - F[c] * .16); g.ev.push(['w', q.o, won ? 1 : 0]); };

export function hurtMan(g, m, q, how) { if (m.off || m.st === 'hang') return; m.hp -= q; if (m.hp > 0) return; m.off = 1; g.ev.push(['d', m.x, m.y, m.c, how]); }

export function stepSquads(g, dt) {
  for (const h of g.helis) {
    h.t += dt; const q = g.squads.find(q => q.id === h.q), M = q ? g.men.filter(m => m.q === q.id && !m.off) : [];
    if (h.out > 0) h.out += dt; else if (h.t > TIN) {
      if (!h.pick) { if (q && q.n < 4) { if (h.t > TIN + .3 + q.n * .6) { const i = q.n++; g.men.push({ id: g.sid++, q: q.id, o: q.o, c: q.c, r: i, x: h.x, y: h.y, z: HIGH - .8, a: h.a + i * 1.57, vx: 0, vy: 0, hp: MANHP, st: 'rope', cd: .6 + R(), bl: 0, bt: 0, n: 0, sd: i % 2 ? 1 : -1, th: 0, an: 3, aw: 0 }); } } else if (h.t > TIN + 3.6) h.out = .01; }
      else { const wait = M.filter(m => m.st !== 'hang'), next = wait.find(m => hyp(m.x - h.x, m.y - h.y) < 1.9) || (h.t > TIN + 7 ? wait[0] : null); h.cl = (h.cl || 0) - dt; if (next && h.cl <= 0) { h.cl = .4; next.st = 'hang'; next.hi = M.filter(m => m.st === 'hang').length - 1; next.an = 3; } if (!wait.length && h.cl <= 0) { h.out = .01; if (q) q.st = 'up'; } }
    }
    const p = heliPos(h); h.px = p.x; h.py = p.y; h.pz = p.z; if (h.pick) for (const m of M) if (m.st === 'hang') { const k = Math.min(1, dt * 5), s = Math.min(1.6, h.out * .7) * (m.hi + 1) * .07; m.x += (p.x - Math.cos(h.a) * s - m.x) * k; m.y += (p.y - Math.sin(h.a) * s - m.y) * k; m.z += (p.z - 6.6 + m.hi * 1.45 - m.z) * k; if (p.d > 58) m.off = 1; }
    if (p.d > 60) h.off = 1;
  }
  for (const q of g.squads) {
    q.t += dt; const M = g.men.filter(m => m.q === q.id && !m.off), T = g.tanks.find(t => t.id === q.tgt); if (q.st === 'in' && q.n > 3 && M.every(m => m.st !== 'rope')) { q.st = 'fight'; q.t = 0; }
    if (q.n > 3 && !M.length) { q.off = 1; continue; } if (q.st === 'fight' && (!T || T.dead || q.t > 60 || !g.tanks.some(t => t.id === q.o))) leave(g, q, false);
    if ((q.ft -= dt) < 0 || !q.f) { q.ft = .45; q.f = q.st === 'leave' ? field(g.grid, q.x, q.y) : null; q.hunt = false; if (!q.f && M.length) { let b = null, bd = 1e9; for (const o of g.men) if (o.o !== q.o && o.st === 'act' && !o.off) { const d = hyp(o.x - M[0].x, o.y - M[0].y); if (d < bd) { bd = d; b = o; } } if (b) { const F = field(g.grid, b.x, b.y), i = idx(M[0].x, M[0].y); if (i >= 0 && F[i] >= 0) { q.f = F; q.hunt = true; } } if (!q.f && T) q.f = field(g.grid, T.x, T.y); } }
    if (q.st === 'leave' && !g.helis.some(h => h.q === q.id && h.pick) && (q.t > 6 || M.some(m => hyp(m.x - q.x, m.y - q.y) < 3))) g.helis.push({ id: g.sid++, q: q.id, c: q.c, x: q.x, y: q.y, a: Math.atan2(-q.y, -q.x), t: 0, out: 0, pick: true });
    for (const m of M) man(g, m, q, T, dt);
  }
  g.men = g.men.filter(m => !m.off); g.helis = g.helis.filter(h => !h.off); g.squads = g.squads.filter(q => !q.off || g.helis.some(h => h.q === q.id && !h.pick && !h.out));
}

function danger(g, m) { // where to run: speeding tanks, incoming shells, fire
  let x = 0, y = 0; for (const t of g.tanks) { if (t.dead) continue; const dx = m.x - t.x, dy = m.y - t.y, d = hyp(dx, dy), v = hyp(t.vx, t.vy); if (d > 5.5 || v < 1) continue; const f = (dx * t.vx + dy * t.vy) / d / v; if (f < .55) continue; const s = Math.sign(t.vx * dy - t.vy * dx) || 1, w = 6 / d; x += (-t.vy / v * s) * w + dx / d * .4; y += (t.vx / v * s) * w + dy / d * .4; }
  for (const s of g.shots) { if (s.k === 'drone' || s.k === 'rocket' || s.q === m.q && s.k === 'gren' && !s.b) continue; const l = s.k === 'nuke' ? (s.z || 0) / 3.6 : (s.vz + Math.sqrt(Math.max(0, s.vz * s.vz + 2 * GR * s.z))) / GR; if (l > 1.2) continue; const dx = m.x - s.x - s.vx * l, dy = m.y - s.y - s.vy * l, d = hyp(dx, dy) || .1; if (d < 3.2) { x += dx / d * 3; y += dy / d * 3; } }
  for (const f of g.fires) { const dx = m.x - f.x, dy = m.y - f.y, d = hyp(dx, dy) || .1; if (d < 3) { x += dx / d * 2; y += dy / d * 2; } } const l = hyp(x, y); return l > .3 ? [x / l, y / l] : null;
}
function man(g, m, q, T, dt) {
  if (m.st === 'hang') return; if (m.st === 'rope') { m.z -= 6.4 * dt; if (m.z <= 0) { m.z = 0; m.st = 'act'; const a = m.r * 1.57 + .6; m.vx = Math.cos(a) * 3; m.vy = Math.sin(a) * 3; } return; }
  m.cd -= dt; m.th -= dt; m.an = 0; let gx = 0, gy = 0, sp = MANV, foe = null, fd = 13;
  for (const o of g.men) if (o.o !== m.o && o.st === 'act' && !o.off) { const d = hyp(o.x - m.x, o.y - m.y); if (d < fd && (d < 4 || g.see(m.x, m.y, o.x, o.y, .9))) { fd = d; foe = o; } } // enemy soldiers first, then the tank
  if (m.aw > 0) m.aw -= dt; const e = danger(g, m); if (!e) m.dz = null; else if (m.dz === null || m.dz === undefined) m.dz = .15 + R() * .45; else m.dz -= dt; const run = e && m.dz <= 0;
  const P = foe || (T && !T.dead && !q.hunt ? T : null), d = P ? hyp(P.x - m.x, P.y - m.y) : 99, los = P && g.see(m.x, m.y, P.x, P.y, .9), hid = P && !foe && g.hid(P), busy = m.r === 2 && g.shots.some(s => s.k === 'drone' && s.m === m.id);
  if (q.st === 'leave') { const f = hyp(q.x - m.x, q.y - m.y); if (f > .9) { const v = follow(g, q.f, m) || [(q.x - m.x) / f, (q.y - m.y) / f]; gx = v[0]; gy = v[1]; sp *= 1.25; if (f < 1.3) sp *= .5; } else m.an = 4; }
  else if (!P && q.hunt) { const v = follow(g, q.f, m); if (v) [gx, gy] = v; }
  else if (P && m.bl <= 0 && !busy) { const w = WANT[m.r]; if (!foe && (d > w || !los)) { const v = follow(g, q.f, m); if (v) [gx, gy] = v; } else if (d < w * .5) { gx = (m.x - P.x) / d; gy = (m.y - P.y) / d; } else { if (m.th < 0) { m.th = .8 + R() * 1.4; m.sd = R() < .5 ? -1 : 1; m.mv = R() < .6; } if (m.mv) { gx = -(P.y - m.y) / d * m.sd; gy = (P.x - m.x) / d * m.sd; sp *= .6; } } }
  if (run) { [gx, gy] = e; sp = MANV * 1.2; }
  if (P && q.st !== 'leave' && !run) { const a = Math.atan2(P.y - m.y, P.x - m.x); if (los && d < RANGE[m.r] || m.bl > 0) { if (!gx && !gy) m.a += wrap(a - m.a) * Math.min(1, dt * 9); fire(g, m, P, foe, a, d, hid, los, busy, dt); } } else m.bl = 0;
  if (busy) m.an = 4; for (const o of g.men) if (o !== m && o.st === 'act') { const dx = m.x - o.x, dy = m.y - o.y, l = hyp(dx, dy) || .1; if (l < 1.25) { gx += dx / l * .8; gy += dy / l * .8; } } const l = hyp(gx, gy); if (l > .1) { gx /= Math.max(1, l); gy /= Math.max(1, l); m.a += wrap(Math.atan2(gy, gx) - m.a) * Math.min(1, dt * (m.bl > 0 ? 0 : 8)); if (m.an === 0) m.an = 1; } else { gx = gy = 0; }
  const k = Math.min(1, dt * 7); m.vx += (gx * sp - m.vx) * k; m.vy += (gy * sp - m.vy) * k; const nx = m.x + m.vx * dt, ny = m.y + m.vy * dt, rx = Math.sign(m.vx) * .3, ry = Math.sign(m.vy) * .3; if (!g.cell(nx + rx, m.y)) m.x = nx; else m.vx = 0; if (!g.cell(m.x, ny + ry)) m.y = ny; else m.vy = 0; if (g.cell(m.x, m.y)) { const p = pickSpot(g, (x, y) => -hyp(x - m.x, y - m.y)); m.x = p[0]; m.y = p[1]; }
  for (const t of g.tanks) if (!t.dead) { const dx = m.x - t.x, dy = m.y - t.y, D = hyp(dx, dy) || .1; if (D > TR + .3) continue; if (hyp(t.vx, t.vy) > 1.5) { if (D < TR * 1.05) return hurtMan(g, m, 99, 0); continue; } const X = t.x + dx / D * (TR + .3), Y = t.y + dy / D * (TR + .3); if (!g.cell(X, Y)) { m.x = X; m.y = Y; } }
}
function fire(g, m, P, foe, a, d, hid, los, busy, dt) {
  const c = Math.cos(a), s = Math.sin(a);
  if (m.r < 2) { // heavy machine gun: fires in bursts
    if (m.bl > 0) { m.an = 2; if ((m.bt -= dt) <= 0) { m.bt = .11; m.bl--; const b = m.a + (R() - .5) * (hid ? .6 : .15), h = g.ray(m.x + Math.cos(b) * .8, m.y + Math.sin(b) * .8, b, 14, null, m); g.ev.push(['n', m.x + Math.cos(b) * .8, m.y + Math.sin(b) * .8, h.x, h.y, h.t ? h.t.id : 0]); g.strike1(h, m.o, 'squad', GUN); if (m.bl <= 0) m.cd = foe ? .9 + R() * .7 : 1.9 + R() * 1.1; } }
    else if (m.cd <= 0 && !hid && los) { m.bl = 7 + (R() * 5 | 0); m.bt = .15; } return;
  }
  if (m.cd > 0 || hid || busy || !los) return; const er = () => (R() - .5) * 2.2;
  if (m.r === 2) { m.an = 2; if (!foe && m.n % 5 === 4) { m.n++; m.cd = 1.5; g.shots.push({ id: g.sid++, k: 'drone', o: m.o, q: m.q, m: m.id, tg: P.id, x: m.x, y: m.y, z: 1.2, vx: c, vy: s, vz: 3, b: 0, l: 11 }); g.ev.push(['v', m.x, m.y]); return; } if (d > 9.5) return; m.n++; m.cd = 2.3 + R() * .8; const lead = .7, x = P.x + (P.vx || 0) * lead + er() - m.x, y = P.y + (P.vy || 0) * lead + er() - m.y, D = Math.min(9.5, hyp(x, y)), b = Math.atan2(y, x), v = Math.sqrt(GR * D * .86), w = v * .707; g.shots.push({ id: g.sid++, k: 'gren', o: m.o, q: m.q, x: m.x, y: m.y, z: 1.3, vx: Math.cos(b) * w, vy: Math.sin(b) * w, vz: w, b: 0, l: 4 }); return; }
  m.an = 2; m.cd = 4.2 + R() * 1.4; const t = d / 18, b = Math.atan2(P.y + (P.vy || 0) * t - m.y, P.x + (P.vx || 0) * t - m.x) + (R() - .5) * .13; m.a = b; g.shots.push({ id: g.sid++, k: 'rocket', o: m.o, q: m.q, x: m.x + Math.cos(b) * .6, y: m.y + Math.sin(b) * .6, z: 1.15, vx: Math.cos(b) * 18, vy: Math.sin(b) * 18, vz: .4, b: 0, l: 3 }); g.ev.push(['b', m.x, m.y, b]);
}
export function stepDrone(g, s, dt) { // kamikaze drone: climbs, chases the tank and dives; loses the target in smoke
  s.l -= dt; const t = g.tanks.find(t => t.id === s.tg && !t.dead); if (t && !g.hid(t)) s.p = [t.x, t.y]; if (!s.p || !g.men.some(m => m.id === s.m) && R() < dt * .4) s.p ||= [s.x, s.y]; if (s.l <= 0) return g.boom(s);
  const dx = s.p[0] - s.x, dy = s.p[1] - s.y, d = hyp(dx, dy) || .1, v = d < 3.4 ? 8.5 : 6.2, k = Math.min(1, dt * 2.6); s.vx += (dx / d * v - s.vx) * k; s.vy += (dy / d * v - s.vy) * k; const z = d < 3 ? Math.max(.3, d * 1.1) : Math.max(3.2, g.hgt(s.x + s.vx * .5, s.y + s.vy * .5) + 1); s.vz = (z - s.z) * 3.4; s.x += s.vx * dt; s.y += s.vy * dt; s.z += s.vz * dt;
  for (const o of g.tanks) if (!o.dead && hyp(o.x - s.x, o.y - s.y) < TR && s.z < 1.7) return g.boom(s, o); if (s.z < Math.max(.25, heightOf(g.cell(s.x, s.y) === OUT ? 0 : g.cell(s.x, s.y))) || d < .4) return g.boom(s);
}
