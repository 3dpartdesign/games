// Game rules. The host's phone runs them. Unit = 1/32 of the arena's longer side.
import { callSquad, stepSquads, stepDrone, hurtMan, heliPos, leave, HIT } from './squad.js';
import { N, H, G, CELL, OUT, CRATE, cellX, idx, heightOf, inPoly, flatArena, emptyGrid } from './arena.js';
export const BLAST_V = 15, BLAST_R = 14.25, BLAST_K = 3.5, NAPALM = 50; // blast wave: units per second, radius as seen on the floor, lethal center; napalm takes half of the health
export const HOLD = 7; // seconds before the fight when obstacles glow and nobody can shoot
export const TR = 1.2, GRAV = 14, V0 = 20.4, EL0 = -.03, EL1 = .82, SWEEP = 1.5, WMAX = 2.4, HPMAX = 100;
export const COLORS = [['#e5392c', 'Red'], ['#1f8fe8', 'Blue'], ['#f2b90f', 'Yellow'], ['#3aa845', 'Green'], ['#e86bb8', 'Pink'], ['#ef7d1a', 'Orange']];
export const AMMO = { shell: { name: 'Shell', d: 44, s: 30, r: 3 }, keg: { name: 'Bouncing keg', d: 42, s: 34, r: 3.4, n: 3 }, paint: { name: 'Paintball cluster', d: 26, s: 20, r: 2.3, n: 3 } };
export const ITEMS = ['repair', 'turbo', 'keg', 'paint', 'smoke', 'hack'], STRIKES = { nuke: 'Atomic bomb', napalm: 'Napalm run', squad: 'Commandos', stealth: 'Stealth bomber' };
export const WHY = ['shell', 'keg', 'paint', 'mg', 'nuke', 'napalm', 'squad', 'stealth'];
export const HACK = 10; // seconds a hacked tank can't shoot and steers backwards
const dmg = k => AMMO[k === 'mini' ? 'paint' : k === 'bomb' ? 'shell' : k], whyOf = k => k === 'mini' ? 'paint' : k === 'bomb' ? 'stealth' : k;
export const KILLS = { shell: ['Turret tossed!', 'Direct hit!', 'Return to sender!'], keg: ['Kegged!', 'Last orders!', 'On the house!'], paint: ['Repainted!', 'Modern art!', 'Fresh coat!'], mg: ['Swiss cheese!', 'Death by a thousand pings!'], nuke: ['Well done!', 'Extra crispy!', 'Hello, sunshine!'], napalm: ['Medium rare!', 'Smells like victory!', 'Barbecued!'], squad: ['Mission accomplished!', 'Boots on the ground!', 'Special delivery!'], stealth: ['Never saw it coming!', 'Ghosted!', 'Out of nowhere!'] };
export const TAUNTS = ['Cheers!', 'My beer’s getting warm!', 'Who gave you a license?!', 'Mom’s watching!', 'Miss of the year!', 'Come here, you!', 'Hold my beer!', 'My cat drives better!', 'Oops, wasn’t me!', 'Where’s reverse?!'];
const cl = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => { a = (a + Math.PI) % (2 * Math.PI); return a < 0 ? a + Math.PI : a - Math.PI; }, pick = a => a[Math.random() * a.length | 0], R = Math.random;
export const elAt = c => { const p = c / SWEEP % 2; return EL0 + (EL1 - EL0) * (p < 1 ? p : 2 - p); }; // the barrel goes up and back down for as long as you hold

// Bot levels. err: aim spread, wait: pause between shots, mg: how rarely the machine gun is used (higher = less often), rng: its range,
// go: driving pace, sw: delay before an airstrike, hk and sm: how eagerly it hacks and smokes
export const BOTS = {
  easy: { err: 3, wait: 2.7, mg: .86, rng: 7, go: .55, sw: 11, hk: .06, sm: .2 },
  normal: { err: 1.5, wait: 1.5, mg: .5, rng: 10, go: .68, sw: 6, hk: .16, sm: .5 },
  hard: { err: 1, wait: 1, mg: .2, rng: 12, go: .8, sw: 3, hk: .35, sm: .8 },
};
export class Game {
  constructor(arena = flatArena()) { this.setArena(arena); this.tanks = []; this.shots = []; this.items = []; this.planes = []; this.fires = []; this.waves = []; this.men = []; this.helis = []; this.squads = []; this.smokes = []; this.ev = []; this.t = 0; this.sid = 1; this.phase = 'lobby'; this.hold = 0; this.left = 0; this.opt = { time: 180, bots: 'normal' }; this.wind = [0, 0]; this.wgoal = [0, 0]; this.wt = 0; this.nextItem = 3; this.nextStrike = 14; }
  setArena(A) { this.arena = A; this.grid = emptyGrid(A); const f = []; for (let i = 0; i < G * G; i++) if (this.grid[i] !== OUT) f.push(i); this.inside = f; }
  cell(x, y) { const i = idx(x, y); return i < 0 ? OUT : this.grid[i]; }
  hgt(x, y) { return heightOf(this.cell(x, y)); }
  free(x, y, r) { for (let j = -1; j <= 1; j += .5) for (let i = -1; i <= 1; i += .5) if (this.cell(x + i * r, y + j * r)) return false; return true; }
  spot(r, far) { let b = null, bs = -1; for (let k = 0; k < 90; k++) { const c = pick(this.inside); if (c === undefined) break; const x = cellX(c % G), y = cellX(c / G | 0); if (!this.free(x, y, r)) continue; let d = 99; for (const t of this.tanks) if (!t.dead) d = Math.min(d, Math.hypot(t.x - x, t.y - y)); if (!far) return [x, y]; if (d > bs) { bs = d; b = [x, y]; } } return b || (r > .7 ? this.spot(.6, far) : [0, 0]); }
  addTank(id, name, color, bot) { const t = { id, name, color, bot: !!bot, score: 0, wins: 0, x: 0, y: 0, a: 0, ta: 0, el: EL0, chg: 0, hp: HPMAX, dead: 0, ammo: 'shell', n: 0, strike: null, def: 0, hk: 0, hack: 0, sm: 0, st: 0, fire1: null, naps: new Set(), cd: 0, mc: 0, heat: 0, hot: false, inv: 0, turbo: 0, honk: 0, jx: 0, jy: 0, aim: null, fire: false, mg: false, vx: 0, vy: 0, w: 0 }; this.tanks.push(t); this.spawn(t); return t; }
  remove(id) { this.tanks = this.tanks.filter(t => t.id !== id); }
  spawn(t) { t.dead = 1; const [x, y] = this.spot(1.5, true); Object.assign(t, { x, y, a: Math.atan2(-y, -x), ta: Math.atan2(-y, -x), hp: HPMAX, dead: 0, ammo: 'shell', n: 0, strike: null, def: 0, hk: 0, hack: 0, sm: 0, fire1: null, inv: 2.5, turbo: 0, vx: 0, vy: 0, chg: 0, fire: false, heat: 0, hot: false, el: EL0, cd: .5 }); this.ev.push(['s', t.id]); }
  start() { this.phase = 'game'; this.hold = HOLD; this.left = this.opt.time; this.shots = []; this.items = []; this.planes = []; this.fires = []; this.waves = []; this.men = []; this.helis = []; this.squads = []; this.smokes = []; this.nextItem = 3; this.nextStrike = 12 + R() * 6; this.wt = 0; for (const t of this.tanks) { t.score = 0; this.spawn(t); } this.ev.push(['go']); }
  stop() { this.phase = 'lobby'; this.waves = []; this.men = []; this.helis = []; this.squads = []; this.smokes = []; this.shots = []; this.planes = []; this.fires = []; }
  setGrid(g) { this.grid = g; for (const t of this.tanks) if (!t.dead && !this.free(t.x, t.y, TR * .8)) this.spawn(t); this.items = this.items.filter(i => this.free(i.x, i.y, .5)); }

  step(dt) {
    this.t += dt; const play = this.phase === 'game'; if (this.phase === 'over') return;
    if (play && this.hold > 0) { this.hold -= dt; if (this.hold <= 0) { this.hold = 0; for (const t of this.tanks) { t.cd = .3; t.inv = Math.max(t.inv, 1.5); } this.ev.push(['fight']); } } this.peace = !this.demo && (!play || this.hold > 0); if (this.peace) for (const t of this.tanks) t.inv = Math.max(t.inv, 0);
    if (play && !this.hold) { this.left -= dt; if (this.left <= 0) { this.left = 0; this.phase = 'over'; const m = Math.max(...this.tanks.map(t => t.score)), w = this.tanks.filter(t => t.score === m); if (m > 0) for (const t of w) t.wins++; this.shots = []; this.planes = []; this.fires = []; this.men = []; this.helis = []; this.squads = []; this.smokes = []; this.ev.push(['end', m > 0 ? w.map(t => t.id) : []]); return; } }
    if ((this.wt -= dt) < 0) { this.wt = 14 + R() * 12; const a = R() * 6.283, s = WMAX * Math.sqrt(R()) * (R() < .15 ? .1 : 1); this.wgoal = [Math.cos(a) * s, Math.sin(a) * s]; } for (const k of [0, 1]) this.wind[k] += (this.wgoal[k] - this.wind[k]) * Math.min(1, dt * .35);
    for (const t of this.tanks) this.tank(t, dt, play);
    const T = this.tanks; for (let i = 0; i < T.length; i++) for (let j = i + 1; j < T.length; j++) { const a = T[i], b = T[j]; if (a.dead || b.dead) continue; let dx = b.x - a.x, dy = b.y - a.y, d = Math.hypot(dx, dy); if (d < 2 * TR) { if (d < 1e-3) { dx = 1; d = 1; } const p = (2 * TR - d) / 2 / d; a.x -= dx * p; a.y -= dy * p; b.x += dx * p; b.y += dy * p; this.push(a); this.push(b); } }
    for (const s of [...this.shots]) this.shot(s, dt); this.shots = this.shots.filter(s => !s.off);
    for (const p of this.planes) this.plane(p, dt); this.planes = this.planes.filter(p => p.s < p.end);
    // napalm: touching the fire of a run costs half of the health, once per run
    for (const f of this.fires) { f.l -= dt; for (const t of T) if (!t.dead && t.inv <= 0 && !t.naps.has(f.g) && Math.hypot(t.x - f.x, t.y - f.y) < 1.5 + TR * .5) { t.naps.add(f.g); t.fire1 = { q: (t.fire1?.q || 0) + NAPALM, o: f.o }; this.ev.push(['h', t.id, 'napalm', f.o, NAPALM]); } for (const m of this.men) if (Math.hypot(m.x - f.x, m.y - f.y) < 1.4 && m.z < 1) hurtMan(this, m, 99, 1); } this.fires = this.fires.filter(f => f.l > 0);
    for (const t of T) if (t.fire1 && !t.dead) { const q = Math.min(t.fire1.q, 40 * dt), o = t.fire1.o; t.fire1.q -= q; if (t.fire1.q <= 1e-6) t.fire1 = null; this.hurt(t, q, o, 'napalm', true); }
    for (const w of this.waves) { w.r += BLAST_V * dt; for (const t of T) { const d = Math.hypot(t.x - w.x, t.y - w.y); if (t.dead || w.hit.has(t.id) || d > w.r || d > BLAST_R) continue; w.hit.add(t.id); let q = d < BLAST_K ? 130 : 78 * Math.pow(1 - (d - BLAST_K) / (BLAST_R - BLAST_K), 1.3) + 10; const cover = d > 1.5 && !this.see(w.x, w.y, t.x, t.y, 1.6); if (cover) q *= .45; this.kick(t, w.x, w.y, (cover ? 9 : 24) * (1 - d / (BLAST_R + 2))); this.hurt(t, q, w.o, 'nuke'); } for (const m of this.men) { const d = Math.hypot(m.x - w.x, m.y - w.y); if (d < w.r && d < BLAST_R && !w.hit.has(-m.id)) { w.hit.add(-m.id); if (d < 9 || this.see(w.x, w.y, m.x, m.y, 1)) hurtMan(this, m, 99, 1); } } } this.waves = this.waves.filter(w => w.r < BLAST_R + 1);
    stepSquads(this, dt); for (const c of this.smokes) { c.l -= dt; c.x += this.wind[0] * .06 * dt; c.y += this.wind[1] * .06 * dt; } this.smokes = this.smokes.filter(c => c.l > 0);
    if (!this.peace && (this.nextItem -= dt) < 0) { this.nextItem = 6 + R() * 4; if (this.items.filter(i => !STRIKES[i.k]).length < 4) this.drop(pick(ITEMS)); }
    if (!this.peace) if ((this.nextStrike -= dt) < 0) { this.nextStrike = 17 + R() * 11; if (!this.items.some(i => STRIKES[i.k])) { const v = R(), k = v < .52 ? 'squad' : v < .72 ? 'napalm' : v < .91 ? 'nuke' : 'stealth'; this.drop(k); this.ev.push(['c', k]); } }
  }
  drop(k) { const [x, y] = this.spot(1.1); this.items.push({ id: this.sid++, k, x, y, z: 9 }); }
  tank(t, dt, play) {
    if (t.dead) { t.dead -= dt; if (t.dead <= 0) this.spawn(t); return; }
    for (const k of ['cd', 'inv', 'turbo', 'honk', 'mc', 'hack']) if (t[k] > 0) t[k] = Math.max(0, t[k] - dt); t.heat = Math.max(0, t.heat - dt * .34); if (t.hot && t.heat < .35) t.hot = false;
    if (t.bot) this.bot(t, dt);
    // tracks: turning has inertia, slower in corners
    const m = Math.min(1, Math.hypot(t.jx, t.jy)); let k = 0, tw = 0; if (m > .14) { const g = t.hack > 0 ? -1 : 1, d = wrap(Math.atan2(g * t.jy, g * t.jx) - t.a); tw = cl(d * 5, -2.9, 2.9); k = m * (t.turbo > 0 ? 9.6 : 5.8) * Math.max(0, Math.cos(d)); }
    t.w += (tw - t.w) * Math.min(1, dt * 9); t.a = wrap(t.a + t.w * dt); const f = 1 - Math.exp(-dt * 5), ca = Math.cos(t.a), sa = Math.sin(t.a); t.vx += (ca * k - t.vx) * f; t.vy += (sa * k - t.vy) * f; t.x += t.vx * dt; t.y += t.vy * dt; this.push(t);
    const aim = t.aim ? Math.atan2(t.aim[1] - t.y, t.aim[0] - t.x) : t.a, d = wrap(aim - t.ta), r = (t.fire ? 1.6 : 3) * dt; t.ta = wrap(t.ta + cl(d, -r, r));
    if (t.sm > 0) { t.sm -= dt; if ((t.st -= dt) <= 0) { t.st = .4; this.cloud(t.x, t.y, 3, t.id); } }
    if (this.peace || t.hack > 0) { t.fire = t.mg = false; t.chg = 0; }
    // cannon: hold to raise the barrel, release to fire
    if (t.fire && t.cd <= 0) { t.chg += dt; t.el = elAt(t.chg); } else if (t.chg > 0) { if (t.cd <= 0) this.cannon(t); t.chg = 0; } else if (t.cd < 1.1) t.el += (EL0 - t.el) * Math.min(1, dt * 4);
    if (t.mg && t.mc <= 0 && !t.hot && t.chg <= 0) this.burst(t);
    for (const i of this.items) if (!i.off && (i.z || 0) < 1.5 && Math.hypot(i.x - t.x, i.y - t.y) < 2) { if (STRIKES[i.k] && t.strike) continue; i.off = 1; if (i.k === 'repair') t.hp = Math.min(HPMAX, t.hp + 45); else if (i.k === 'turbo') t.turbo = 7; else if (i.k === 'smoke') t.def = Math.min(2, t.def + 1); else if (i.k === 'hack') t.hk = Math.min(2, t.hk + 1); else if (STRIKES[i.k]) t.strike = i.k; else { t.ammo = i.k; t.n = AMMO[i.k].n; } this.ev.push(['i', t.id, i.k]); }
    this.items = this.items.filter(i => !i.off); if (t === this.tanks[0]) for (const i of this.items) if (i.z > 0) i.z = Math.max(0, i.z - 2.6 * dt);
  }
  push(t) {
    for (let n = 0; n < 2; n++) { const i0 = Math.floor((t.x + H - TR) / CELL), i1 = Math.floor((t.x + H + TR) / CELL), j0 = Math.floor((t.y + H - TR) / CELL), j1 = Math.floor((t.y + H + TR) / CELL); for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) {
      if (i >= 0 && j >= 0 && i < G && j < G && !this.grid[j * G + i]) continue; const x0 = i * CELL - H, y0 = j * CELL - H, px = cl(t.x, x0, x0 + CELL), py = cl(t.y, y0, y0 + CELL); let dx = t.x - px, dy = t.y - py; const d = Math.hypot(dx, dy); if (d >= TR) continue;
      if (d < 1e-4) { dx = -t.x || 1; dy = -t.y; const q = Math.hypot(dx, dy) || 1; t.x += dx / q * .15; t.y += dy / q * .15; } else { t.x += dx / d * (TR - d); t.y += dy / d * (TR - d); } } }
  }
  cannon(t) {
    const k = t.ammo, ce = Math.cos(t.el), c = Math.cos(t.ta), s = Math.sin(t.ta), L = 2.1; this.shots.push({ id: this.sid++, k, o: t.id, x: t.x + c * L * ce, y: t.y + s * L * ce, z: 1.15 + L * Math.sin(t.el), vx: c * ce * V0 + t.vx * .3, vy: s * ce * V0 + t.vy * .3, vz: Math.sin(t.el) * V0, b: 0, l: 9 });
    t.vx -= c * 3.2; t.vy -= s * 3.2; t.cd = 1.7; t.inv = 0; this.ev.push(['f', t.id, k]); if (t.n > 0 && --t.n === 0) t.ammo = 'shell';
  }
  burst(t) { // machine gun: instant and straight, but it barely scratches
    t.mc = .11; t.heat += .075; if (t.heat >= 1) { t.hot = true; t.heat = 1; } t.inv = 0; const a = t.ta + (R() - .5) * .085, h = this.ray(t.x + Math.cos(a) * 1.4, t.y + Math.sin(a) * 1.4, a, 15.6, t, null); this.ev.push(['m', t.id, h.x, h.y, h.t ? h.t.id : h.m || h.s ? -1 : 0]); this.strike1(h, t.id, 'mg');
  }
  ray(x0, y0, a, D, skip, man) { // bullet path: the first tank, soldier, drone or obstacle
    const c = Math.cos(a), s = Math.sin(a); let x = x0, y = y0; for (let d = 0; d < D; d += .3) { x = x0 + c * d; y = y0 + s * d; const v = this.cell(x, y); if (v !== OUT && heightOf(v) > 1.15) break; for (const o of this.tanks) if (o !== skip && !o.dead && Math.hypot(o.x - x, o.y - y) < TR * .95) return { x, y, t: o }; for (const m of this.men) if (m.st === 'act' && !(man && m.q === man.q) && Math.hypot(m.x - x, m.y - y) < .55) return { x, y, m }; for (const q of this.shots) if (q.k === 'drone' && !(man && q.q === man.q) && q.z < 4 && Math.hypot(q.x - x, q.y - y) < .7) return { x, y, s: q }; } return { x, y };
  }
  strike1(h, o, why, q = 1.5) { if (h.t) this.hurt(h.t, h.t.id === o ? q / 2 : q, o, why, true); if (h.m) hurtMan(this, h.m, 1.5, 2); if (h.s && !h.s.off && (h.s.hp = (h.s.hp ?? 6) - 1.5) <= 0) this.boom(h.s); }
  shot(s, dt) {
    if (s.k === 'drone') return stepDrone(this, s, dt); s.l -= dt; if (s.l <= 0) { s.off = 1; return; } const st = 3, h = dt / st;
    for (let q = 0; q < st && !s.off; q++) {
      const [wx, wy] = this.wind;
      if (s.k === 'nuke') { s.vz += (-3.7 - s.vz) * Math.min(1, h * 2.6); s.vx += (wx * .5 - s.vx) * Math.min(1, h * 1.3); s.vy += (wy * .5 - s.vy) * Math.min(1, h * 1.3); }
      else { const kw = s.k === 'can' ? 2 : s.k === 'rocket' ? .3 : 1; s.vx += wx * kw * h; s.vy += wy * kw * h; const up = s.vz > 0; s.vz -= GRAV * h * (s.k === 'rocket' ? .06 : 1); if (s.k === 'paint' && up && s.vz <= 0 || s.k === 'paint' && !s.b && s.vz < -2.5) { for (let i = -2; i <= 2; i++) { const a = i * .11, c = Math.cos(a), e = Math.sin(a), v = 1 + (R() - .5) * .16; this.shots.push({ id: this.sid++, k: 'mini', o: s.o, x: s.x, y: s.y, z: s.z, vx: (s.vx * c - s.vy * e) * v, vy: (s.vx * e + s.vy * c) * v, vz: s.vz + R() * 1.5, b: 1, l: 6 }); } s.off = 1; this.ev.push(['p', s.x, s.y, s.z, s.o]); return; } }
      const nx = s.x + s.vx * h, ny = s.y + s.vy * h, nz = s.z + s.vz * h, hg = this.hgt(nx, ny);
      if (s.k !== 'nuke') for (const t of this.tanks) if (!t.dead && (t.id !== s.o || s.b > 1 || s.w || s.q) && Math.hypot(t.x - nx, t.y - ny) < TR + .1 && nz < 1.75) { s.x = nx; s.y = ny; s.z = Math.max(.6, nz); return this.boom(s, t); }
      if (s.k !== 'nuke' && s.k !== 'can' && nz < 1.35) for (const m of this.men) if (m.st === 'act' && m.q !== s.q && Math.hypot(m.x - nx, m.y - ny) < .55) { s.x = nx; s.y = ny; s.z = Math.max(.4, nz); return this.boom(s); }
      if (s.k === 'keg' && (nz < hg && s.z < hg - .05 || nz < 2.2 && this.cell(nx, ny) === OUT && this.cell(s.x, s.y) !== OUT)) { // bounce off an obstacle or the sandbags
        if ((s.w = (s.w || 0) + 1) > 7) return this.boom(s); const [a, b] = this.wall(s.x, s.y, s.z, s.vx, s.vy), v = s.vx * a + s.vy * b; s.vx = (s.vx - 2 * v * a) * .84; s.vy = (s.vy - 2 * v * b) * .84; s.vz = Math.max(s.vz, 1.2); this.ev.push(['q', s.x, s.y]); continue; }
      if (nz < hg && s.z >= hg - .05) { s.x = nx; s.y = ny; s.z = hg; if (s.k === 'keg' && s.b < 3) { s.b++; s.vz = Math.abs(s.vz) * .62; this.ev.push(['q', s.x, s.y]); continue; } return this.boom(s); }
      if (nz < hg) return this.boom(s);
      s.x = nx; s.y = ny; s.z = nz; if (s.z <= .05) { s.z = .05; if (s.k === 'gren' && !s.b) { s.b = 1; s.vz = 2.6; s.vx *= .35; s.vy *= .35; continue; } if (s.k === 'keg' && s.b < 3) { s.b++; s.vz = Math.max(4.5, Math.abs(s.vz) * .6); s.vx *= .75; s.vy *= .75; this.ev.push(['q', s.x, s.y]); continue; } return this.boom(s); }
      if (Math.hypot(s.x, s.y) > 60) s.off = 1;
    }
  }
  wall(x, y, z, vx, vy) { // wall normal from the neighboring cells: also works on slanted arena edges
    let a = 0, b = 0; for (let j = -3; j <= 3; j++) for (let i = -3; i <= 3; i++) { const u = i * CELL, w = j * CELL, d = u * u + w * w; if (!d || d > 2.4) continue; const c = this.cell(x + u, y + w); if (c === OUT || heightOf(c) > z) { a -= u / d; b -= w / d; } } let l = Math.hypot(a, b); if (l < .1 || a * vx + b * vy >= 0) { a = -vx; b = -vy; l = Math.hypot(a, b) || 1; } return [a / l, b / l];
  }
  boom(s, hit) {
    s.off = 1; const x = s.x, y = s.y; this.ev.push(['x', s.k, x, y, s.z, s.o]);
    if (s.k === 'nuke') { this.waves.push({ x, y, r: 0, o: s.o, hit: new Set() }); return; }
    if (s.k === 'can') { if (this.fires.length < 40) this.fires.push({ id: this.sid++, x, y, l: 4.6 + R(), o: s.o, g: s.g }); return; }
    for (const m of this.men) { const d = Math.hypot(m.x - x, m.y - y), r = s.q ? 1.8 : dmg(s.k).r; if (d < r && m.z < 1) hurtMan(this, m, 22 * (1 - d / r) + 1, 1); }
    if (s.q) { for (const t of this.tanks) if (!t.dead && (t === hit || Math.hypot(t.x - x, t.y - y) - TR * .6 < 1)) { this.kick(t, x, y, 2.4); this.hurt(t, t.id === s.o ? HIT * .5 : HIT, s.o, 'squad'); } return; }
    const A = dmg(s.k), why = whyOf(s.k); for (const t of this.tanks) if (!t.dead) { const d = Math.max(0, Math.hypot(t.x - x, t.y - y) - TR * .6); if (t !== hit && d > A.r) continue; const q = t === hit ? A.d : A.s * (1 - d / A.r) + 3; this.kick(t, x, y, t === hit ? 7 : 6 * (1 - d / A.r)); this.hurt(t, t.id === s.o ? q * .5 : q, s.o, why); }
  }
  kick(t, x, y, p) { const dx = t.x - x, dy = t.y - y, d = Math.hypot(dx, dy) || 1; t.vx += dx / d * p; t.vy += dy / d * p; }
  hurt(t, q, by, why, soft) {
    if (t.inv > 0 || t.dead) return; t.hp -= q; const o = this.tanks.find(a => a.id === by); if (t.hp > 0) { if (!soft) this.ev.push(['h', t.id, why, by, Math.round(q)]); return; }
    t.dead = 3.6; t.hp = 0; t.chg = 0; t.fire = t.mg = false; if (this.phase === 'game') { if (o && o !== t) o.score++; else t.score = Math.max(0, t.score - 1); } this.ev.push(['k', by, t.id, why, R() * 9 | 0]); t.fire1 = null; for (const q of this.squads) if (q.tgt === t.id && q.st === 'fight') leave(this, q, by === q.o); if (t.strike && !this.items.some(i => STRIKES[i.k])) this.items.push({ id: this.sid++, k: t.strike, x: t.x, y: t.y, z: 0 }); t.strike = null;
  }
  // Airstrike: the atomic bomb takes a point, napalm a line
  get locked() { return this.men.length > 0; } // no other offensive weapons while soldiers are on the board
  cloud(x, y, r, o) { if (this.smokes.length < 40) this.smokes.push({ id: this.sid++, x, y, r, l: 8.5, o }); }
  hid(t) { return this.smokes.some(c => c.l > .8 && c.l < 8.3 && Math.hypot(c.x - t.x, c.y - t.y) < c.r * .85); }
  smoke(id) { const t = this.tanks.find(q => q.id === id); if (!t || t.dead || this.peace || !t.def || t.hack > 0) return false; t.def--; t.sm = 2.4; t.st = .4; this.cloud(t.x, t.y, 3.2, id); for (const d of [-.9, 0, .9]) this.cloud(t.x + Math.cos(t.ta + d) * 3.6, t.y + Math.sin(t.ta + d) * 3.6, 2.8, id); this.ev.push(['o', id]); return true; }
  hack(id, p) { // hacked tank: weapons blocked, controls reversed
    const t = this.tanks.find(q => q.id === id); if (!t || t.dead || this.peace || !t.hk || t.hack > 0 || !Array.isArray(p) || p.slice(0, 2).some(v => typeof v !== 'number' || !isFinite(v))) return false; const e = this.foe(t, p[0], p[1]); if (!e) return false; t.hk--; e.hack = HACK; e.fire = e.mg = false; e.chg = 0; this.ev.push(['z', id, e.id]); return true;
  }
  foe(t, x, y) { let e = null, b = 5; for (const o of this.tanks) if (o !== t && !o.dead && !this.hid(o)) { const d = Math.hypot(o.x - x, o.y - y); if (d < b) { b = d; e = o; } } return e; }
  callStrike(id, p) {
    const t = this.tanks.find(q => q.id === id); if (!t || t.dead || this.peace || !t.strike || t.hack > 0 || this.locked || !Array.isArray(p) || p.some(v => typeof v !== 'number' || !isFinite(v))) return false; let [x, y, u, v] = p; x = cl(x, -H, H); y = cl(y, -H, H); const k = t.strike;
    if (k === 'squad') { const e = this.foe(t, x, y); if (!e) return false; callSquad(this, t, e); t.strike = null; return true; }
    if (k === 'nuke') { const a = Math.atan2(y - t.y, x - t.x) + (R() - .5); this.planes.push({ id: this.sid++, k, o: id, x: x, y: y, a, z: 11, v: 15, s: 0, end: 62, rel: [30], n: 0 }); this.ev.push(['a', id, k, x, y, x, y]); }
    else { // strike along a line: napalm, or a fast stealth bomber whose target only the caller knows
      if (!(isFinite(u) && isFinite(v))) return false; const st = k === 'stealth', mx = st ? 15 : 13; let dx = cl(u, -H, H) - x, dy = cl(v, -H, H) - y, L = Math.hypot(dx, dy); if (L < 4) { const a = L > .5 ? Math.atan2(dy, dx) : t.ta; dx = Math.cos(a); dy = Math.sin(a); L = 1; u = 4; } else u = Math.min(L, mx); dx /= L; dy /= L;
      const n = Math.max(st ? 3 : 4, Math.round(u / (st ? 2.1 : 1.55))), z = st ? 9 : 7.5, V = st ? 32 : 17, hv = st ? .3 : .62, v0 = st ? 9 : 0, lead = V * hv * (Math.sqrt(v0 * v0 + 2 * GRAV * (z - (st ? .8 : 0))) - v0) / GRAV; this.planes.push({ id: this.sid++, k, o: id, x, y, a: Math.atan2(dy, dx), z, v: V, s: 0, end: 30 + u + 34, rel: Array.from({ length: n }, (_, i) => 30 + u * i / (n - 1) - lead), n: 0 }); this.ev.push(st ? ['a', id, k] : ['a', id, k, x, y, x + dx * u, y + dy * u]); }
    t.strike = null; return true;
  }
  plane(p, dt) { p.s += p.v * dt; while (p.n < p.rel.length && p.s >= p.rel[p.n]) { const d = p.rel[p.n] - 30, c = Math.cos(p.a), e = Math.sin(p.a); p.n++; const hv = p.k === 'nuke' ? 1.5 : p.v * (p.k === 'stealth' ? .3 : .62); this.shots.push({ id: this.sid++, k: { nuke: 'nuke', stealth: 'bomb' }[p.k] || 'can', o: p.o, x: p.x + c * d, y: p.y + e * d, z: p.z - .8, vx: c * hv, vy: e * hv, vz: p.k === 'stealth' ? -9 : 0, b: 1, l: 20, g: p.id }); this.ev.push(['r', p.k]); } }
  honk(id) { const t = this.tanks.find(q => q.id === id); if (t && !t.dead && t.honk <= 0) { t.honk = 1.6; this.ev.push(['t', id, R() * TAUNTS.length | 0]); } }
  see(x0, y0, x1, y1, z = 1.2) { const n = Math.ceil(Math.hypot(x1 - x0, y1 - y0) * 2.5); for (let i = 1; i < n; i++) if (this.hgt(x0 + (x1 - x0) * i / n, y0 + (y1 - y0) * i / n) > z) return false; return true; }
  bot(t, dt) {
    const B = BOTS[t.lvl || this.opt.bots] || BOTS.normal;
    t.think = (t.think || 0) - dt; let e = null, ed = 1e9; for (const o of this.tanks) if (o !== t && !o.dead && !this.hid(o)) { const d = Math.hypot(o.x - t.x, o.y - t.y); if (d < ed) { ed = d; e = o; } }
    if (t.think <= 0 || !t.goal || Math.hypot(t.goal[0] - t.x, t.goal[1] - t.y) < 1.5) { t.think = 2 + R() * 2.5; const it = this.items.length ? pick(this.items) : null; t.goal = it && R() < .6 ? [it.x, it.y] : this.spot(1.3); if (R() < .05) this.honk(t.id); }
    let a = Math.atan2(t.goal[1] - t.y, t.goal[0] - t.x), ok = false; for (const d of [0, .5, -.5, 1, -1, 1.6, -1.6, 2.4, -2.4]) { const q = a + d * (t.id % 2 ? 1 : -1); if (this.free(t.x + Math.cos(q) * 2.3, t.y + Math.sin(q) * 2.3, .8)) { a = q; ok = true; break; } } if (!ok) t.think = 0; const slow = t.fire ? .25 : B.go; t.jx = Math.cos(a) * slow; t.jy = Math.sin(a) * slow;
    if (t.hk && e && ed < 15 && R() < dt * B.hk) this.hack(t.id, [e.x, e.y]);
    if (t.def && t.hp < 55 && ed < 14 && R() < dt * B.sm) this.smoke(t.id);
    let w = null, wd = 9; for (const m of this.men) if (m.o !== t.id && m.st === 'act') { const d = Math.hypot(m.x - t.x, m.y - t.y); if (d < wd && this.see(t.x, t.y, m.x, m.y)) { wd = d; w = m; } } if (w && !t.fire) { const k = Math.sin(this.t * 2.3 + t.id) * .9 * B.err; t.aim = [w.x + k, w.y - k]; t.mg = t.heat < .6 && Math.sin(this.t * 1.3 + t.id * 2) > .1 && Math.abs(wrap(Math.atan2(w.y - t.y, w.x - t.x) - t.ta)) < .12; if (wd < 5 && this.free(w.x, w.y, .8)) t.goal = [w.x, w.y]; return; }
    if (!e) { t.fire = t.mg = false; return; }
    if (t.cd <= 0 && !t.fire && (t.wait = (t.wait ?? 1) - dt) < 0) { t.wait = (.8 + R() * 2.2) * B.wait; t.fire = true; const v = t.ammo === 'paint' ? .95 : 1, k = Math.min(.98, GRAV * Math.max(0, ed - 1.5) / (V0 * V0 * v)); t.want = Math.max(EL0 + .01, Math.min(EL1 - .02, .5 * Math.asin(k) * (.99 + (R() - .5) * .26 * B.err) + .012)); if (ed < 11 && this.see(t.x, t.y, e.x, e.y)) t.want = EL0 + .02 + R() * .05; const T = 2 * V0 * Math.sin(t.want) / GRAV + .3; t.err = [(R() - .5) * 2.6 * B.err - this.wind[0] * .5 * T * T * .7, (R() - .5) * 2.6 * B.err - this.wind[1] * .5 * T * T * .7]; }
    const E = t.err || [0, 0]; t.aim = [e.x + E[0], e.y + E[1]]; if (t.fire && t.el >= t.want && Math.abs(wrap(Math.atan2(t.aim[1] - t.y, t.aim[0] - t.x) - t.ta)) < .1 && t.chg > .05) t.fire = false; if (t.chg > 2.6) t.fire = false;
    t.mg = !t.fire && ed < B.rng && t.heat < .7 && this.see(t.x, t.y, e.x, e.y) && Math.sin(this.t * 1.7 + t.id) > B.mg;
    if (t.strike && !this.locked && (t.sw = (t.sw ?? B.sw) - dt) < 0) { t.sw = B.sw * (1 + R()); const g = Math.hypot(e.x - t.x, e.y - t.y) > 8.5; if (t.strike === 'squad') this.callStrike(t.id, [e.x, e.y]); else if (t.strike === 'napalm' || t.strike === 'stealth') { const b = R() * 6.28; this.callStrike(t.id, [e.x - Math.cos(b) * 4, e.y - Math.sin(b) * 4, e.x + Math.cos(b) * 4, e.y + Math.sin(b) * 4]); } else if (g) this.callStrike(t.id, [e.x - this.wind[0] * 1.4, e.y - this.wind[1] * 1.4]); }
  }
  snap() {
    const r = v => Math.round(v * 100) / 100, P = p => { const d = p.s - 30; return [p.id, p.k, r(p.x + Math.cos(p.a) * d), r(p.y + Math.sin(p.a) * d), p.z, r(p.a)]; };
    return { k: 'S', t: r(this.t), p: this.phase, h: Math.ceil(this.hold), l: Math.ceil(this.left), W: this.wind.map(r), T: this.tanks.map(t => [t.id, r(t.x), r(t.y), r(t.a), r(t.ta), r(t.el), t.dead > 0 ? 0 : Math.max(1, Math.ceil(t.hp)), t.inv > 0 ? 1 : 0, t.turbo > 0 ? 1 : 0, t.ammo, t.n, t.score, t.wins, t.strike || '', t.hot ? 2 : r(t.heat), r(t.cd), r(t.chg), (t.fire1 ? 1 : 0) + (this.hid(t) ? 2 : 0) + (t.hack > 0 ? 4 : 0), t.def, t.hk, Math.ceil(t.hack)]), B: this.shots.map(s => [s.id, s.k, r(s.x), r(s.y), r(s.z), r(s.vx), r(s.vy), r(s.vz), s.o]), I: this.items.map(i => [i.id, i.k, r(i.x), r(i.y), r(i.z || 0)]), A: this.planes.map(P), F: this.fires.map(f => [f.id, r(f.x), r(f.y), r(f.l)]), M: this.men.map(m => [m.id, m.c, m.r, r(m.x), r(m.y), r(m.z), r(m.a), m.an]), L: this.helis.map(h => { const p = heliPos(h); return [h.id, h.c, r(p.x), r(p.y), r(p.z), r(h.a), h.t > 2.9 && (h.pick || !h.out) ? 1 : 0]; }), K: this.smokes.map(c => [c.id, r(c.x), r(c.y), c.r, r(c.l)]) };
  }
}
export { inPoly };
