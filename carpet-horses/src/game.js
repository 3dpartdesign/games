// Game rules. The host's phone runs them. Unit = 1/32 of the arena's longer side.
// Every rider is always in one of four stages: in the stable (on foot, looking after the horse), riding out, on the track, riding in.
// A race is a number of laps. Food, water and calm run down on the way, so you plan your stops. Whoever wins enough races gets the cup.
import { H, G, CELL, OUT, cellX, idx, heightOf, flatArena, emptyGrid } from './arena.js';
import { curve, placeJumps, auto, LANE, TW } from './track.js';
import { makePad, plan, way, V0, V1, BOXV, REAR, STALLS } from './stable.js';
import { safeLook, randomLook } from './look.js';
import { PETS } from './petlist.js';
import { TEMPER, WISHES, SPOTS, TRICKS, nature, safeMem, level } from './mind.js';
export const HOLD = 4, SNACKS = ['apple', 'carrot'], MAXS = 3, FULL = 100, BOX = 0, OUTW = 1, TRACK = 2, INW = 3;
// strength: what a lap costs a horse that trots, what galloping adds, and what a knocked pole, a fall, a spur and a fright cost on top.
// A careful round trip of five laps empties it, with mistakes it is about three
export const LAPS = { trot: 10.5, gallop: 8, knock: 6, fall: 8, spur: 2.2, fright: 2, low: 22 };
// jump: shortest and longest leap, how fast it grows while the button is held, room needed on both sides of a fence
export const LMIN = 2.1, LMAX = 5.4, LRATE = 6.4, GAP = .45, WALK = 2.2, STRIKES = 3, SPUR = 22;
export const AWARDS = { first: ['Winner', 'What a gallop!'], jump: ['Best jumper', 'Up, up and over!'], kind: ['Most generous', 'Sharing is caring.'], pets: ['Friend of cats', 'They will miss you.'], love: ['Best looked after', 'Look at that smile.'], heart: ['Heart of gold', 'Your horse adores you.'] };
// Computer riders. v: pace, e: how much their jumps vary, g: how eagerly they throw treats, u: how much they spur, w: how long they wait for something in the stable
export const PACE = { calm: { v: .9, e: 1.15, g: .1, u: .15, w: 9 }, normal: { v: .96, e: .85, g: .2, u: .45, w: 6 }, fast: { v: 1, e: .55, g: .35, u: .75, w: 4 } };
// one rider in a snapshot, by position
export const KEYS = ['id', 'foot', 'hx', 'hy', 'hz', 'ha', 'v', 'w', 'vz', 'x', 'y', 'a', 'gv', 'fl', 'act', 'love', 'tum', 'wat', 'nerve', 'carry', 'na', 'nc', 'lap', 'pos', 'kn', 'need', 'done', 'why', 'wind', 'wins', 'stage', 'land', 'zone', 'nv', 's', 'box', 'aim', 'str'];
export const F = { eat: 1, rear: 2, nuz: 4, fin: 8, imm: 16, near: 32, bow: 64, sniff: 128, spook: 256, pit: 512, urge: 1024, fell: 2048, drink: 4096, fresh: 8192, puff: 16384, deaf: 32768 }, read = t => { const o = {}; KEYS.forEach((k, i) => o[k] = t[i]); return o; };
const cl = (v, a, b) => v < a ? a : v > b ? b : v, wrap = a => Math.atan2(Math.sin(a), Math.cos(a)), R = Math.random, pick = a => a[R() * a.length | 0], bell = () => (R() + R() + R()) * 2 / 3 - 1, bit = k => 1 << WISHES.indexOf(k);
const round = P => { const Q = [P[0]]; for (let i = 1; i < P.length - 1; i++) { const [a, b, c] = [P[i - 1], P[i], P[i + 1]], u = Math.hypot(a[0] - b[0], a[1] - b[1]) || 1, w = Math.hypot(c[0] - b[0], c[1] - b[1]) || 1, r = Math.min(1.1, u / 2, w / 2), p = [0, 1].map(k => b[k] + (a[k] - b[k]) * r / u), q = [0, 1].map(k => b[k] + (c[k] - b[k]) * r / w); for (let t = 0; t <= 1; t += .25) Q.push([0, 1].map(k => p[k] * (1 - t) ** 2 + 2 * b[k] * t * (1 - t) + q[k] * t * t)); } Q.push(P.at(-1)); return Q; }; // soft corners that stay close to the way that was checked
const measure = P => { const A = [0]; for (let i = 1; i < P.length; i++) A.push(A[i - 1] + Math.hypot(P[i][0] - P[i - 1][0], P[i][1] - P[i - 1][1])); return { P, A, L: A.at(-1), at(d) { d = cl(d, 0, this.L); let i = 1; while (i < P.length - 1 && A[i] < d) i++; const t = (d - A[i - 1]) / (A[i] - A[i - 1] || 1), a = P[i - 1], b = P[i]; return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t]; } }; };

export class Game {
  constructor(arena = flatArena()) {
    this.riders = []; this.items = []; this.pets = []; this.jumps = []; this.air = []; this.ev = []; this.t = 0; this.sid = 1; this.phase = 'lobby'; this.hold = 0; this.left = 0; this.opt = { laps: 13, pace: 'normal', help: false, again: 5, cup: 3 }; this.wins = new Map(); this.race = 0; this.champ = null; this.order = 0; this.nt = 0; this.stock = [0, 0, 0, 0]; this.setArena(arena); const p = plan('oval', this.grid); this.setTrack(p.pts, p.pad);
  }
  setArena(A) { this.arena = A; this.grid = emptyGrid(A); }
  cell(x, y) { const i = idx(x, y); return i < 0 ? OUT : this.grid[i]; }
  free(x, y, r) { for (let j = -1; j <= 1; j += .5) for (let i = -1; i <= 1; i += .5) if (this.cell(x + i * r, y + j * r)) return false; return true; }
  setGrid(g) { this.grid = g; }
  setTrack(p, pad) { this.pts = p; this.T = curve(p); this.pad = makePad(pad); this.lay(); this.items = []; for (const q of this.riders) this.park(q); this.scatter(); }
  // the straight way over the meadow, around things, fences, dogs and cats
  trail(a, b, more) { const near = [...this.jumps.flatMap(j => [-1, 0, 1].map(k => [j.x - Math.sin(j.a) * k + Math.cos(j.a) * j.w / 2, j.y + Math.cos(j.a) * k + Math.sin(j.a) * j.w / 2, 1.1 + j.w / 2])), ...this.pets.filter(p => !p.off).map(p => [p.x, p.y, .9])]; return measure(round([...way(this.grid, this.pad, a, b, near), ...more])); }
  lay() { let best = []; for (let i = 0; i < 7 && best.length < Math.min(3, this.T.L / 22); i++) { const J = placeJumps(this.T); if (J.length > best.length) best = J; } this.jumps = best; }
  setPets(n) { while (this.pets.length > n) this.pets.pop(); while (this.pets.length < n) this.pets.push({ i: this.pets.length, x: 0, y: 0, a: R() * 6, v: 0, joy: 0, bark: 0, by: new Map() }); this.scatter(); }
  scatter() { // dogs and cats sit beside the path, never on it and never in the stable
    this.pets.forEach((p, i) => { p.by.clear(); for (let n = 0; n < 60; n++) { const s = (i + R()) / this.pets.length * this.T.L, l = (TW + .9 + R() * .9) * (R() < .5 ? 1 : -1), [x, y, a] = this.T.pos(s, l), [u, v] = this.pad.loc(x, y); if (!this.free(x, y, .45) || this.T.find(x, y)[1] < TW + .55 || Math.abs(u) < this.pad.W + .6 && v > REAR - .5 && v < V1 + .6 || this.pets.some((o, k) => k < i && Math.hypot(o.x - x, o.y - y) < 3)) continue; p.x = x; p.y = y; p.a = a - Math.sign(l) * Math.PI / 2; p.v = 0; p.off = false; return; } p.off = true; p.x = p.y = 99; });
  }
  addRider(id, name, look, hn, bot, mem) {
    const used = new Set(this.riders.map(q => q.box)); let box = [2, 3, 1, 4, 0, 5].find(i => !used.has(i)) ?? 5; const q = { id, name, hn, box, look: bot ? look || randomLook() : safeLook(look), bot: !!bot, hx: 0, hy: 0, ha: 0, v: 0, w: 0, z: 0, vz: 0, x: 0, y: 0, a: 0, gv: 0, tum: 60, wat: 60, nerve: 20, nv: 0, love: 0, kn: 0, eaten: { apple: 0, carrot: 0 }, na: 0, nc: 0, carry: '', want: [], got: 0, s: 0, l: 0, jx: 0, jy: 0, stage: BOX, pd: 0 }; this.clear(q); this.know(q, bot ? { love: 45 + R() * 35, kn: 15 } : mem); this.riders.push(q); this.park(q);
    if (this.phase === 'game') { const L = Math.min(...this.riders.filter(o => o !== q).map(o => o.s), 0); q.tum = q.wat = FULL; q.want = []; q.lap = cl(Math.floor(L / this.T.L), 0, 99); q.s = q.lap * this.T.L; this.go(q); } this.setPets(cl(3 + this.riders.length, 5, PETS)); return q;
  }
  clear(q) { Object.assign(q, { lap: 0, fin: 0, time: 0, pit: false, go: 0, sp: 0, wind: 100, puff: false, bk: 0, deaf: 0, strikes: 0, cud: 0, tn: 0, sulk: 0, why: 0, fresh: 0, stun: 0, eat: 0, drink: 0, imm: 0, rear: 0, nuz: 0, bow: 0, sniff: 0, bolt: 0, spook: 0, fell: 0, air: null, cool: 0, cd: 0, doing: '', dt: 0, cross: 0, use: 26, low0: FULL, fill: 0, qt: 8 + R() * 8, idle: 0, trick: 0, st: { jump: 0, kind: 0, pets: 0, love: 0, down: 0, stops: 0 } }); }
  know(q, mem) { q.N = nature(q.hn, q.look.c); Object.assign(q, safeMem(mem, q.look.c)); q.happy = q.love >= 95; q.nerve = this.rest(q); q.want = []; if (q.stage === BOX) this.wishes(q); } // another coat or name is another horse
  remove(id) { this.riders = this.riders.filter(q => q.id !== id); this.wins.delete(id); }
  get(id) { return this.riders.find(q => q.id === id); }
  rest(q) { return cl([16, 34, 6, 26][q.look.c] * (1 - .6 * q.love / FULL) + q.nv * 1.2, 0, 60); } // how nervous it is when nothing happens
  low(q) { return Math.min(q.tum, q.wat); }
  hunger(q) { return cl((30 - this.low(q)) / 30, 0, 1); }
  tire(q, n) { if (this.phase !== 'game' || q.fin) return; n *= TEMPER[q.look.c].drain; q.tum = Math.max(0, q.tum - n * .96); q.wat = Math.max(0, q.wat - n); }
  // how much room there is to land behind a fence
  zone(q) { const M = TEMPER[q.look.c]; return Math.max(.72, .62 * M.zone * (1 - .35 * q.nerve / 100) * (1 - .3 * this.hunger(q)) * (.92 + .2 * q.love / 100) * (q.sulk > 0 ? .85 : 1)); }
  grip(q) { return [1.7, .9, 2.8, 1.3][q.look.c] * (1 - .5 * q.nerve / 100) * (1 - .4 * this.hunger(q)) + .15; } // how far past it a jump may go before the horse throws its rider
  // ---------- places ----------
  park(q) { const P = this.pad, u = P.u(q.box); [q.hx, q.hy] = P.at(u, BOXV); q.ha = P.face; q.v = q.w = q.z = q.vz = 0; q.air = null; q.stage = BOX; this.stand(q); if (!q.want.length) this.wishes(q); }
  stand(q) { const P = this.pad; [q.x, q.y] = P.at(P.u(q.box) + .2, 1.2); q.a = P.face + Math.PI; q.gv = 0; }
  line(q, i) { Object.assign(q, { stage: TRACK, s: -2.2 - (i >> 1) * 4.1 - (i & 1) * 1.4, l: i & 1 ? .8 : -.8, v: 0, z: 0, vz: 0 }); q.ha = this.T.dir(q.s); this.along(q); }
  start() {
    if (this.champ) { this.wins.clear(); this.champ = null; this.race = 0; } this.race++; this.phase = 'game'; this.hold = HOLD; this.left = 0; this.order = 0; this.clock = 0; this.lay(); this.air = []; this.items = []; this.stock = [0, 0, 0, 0]; const Q = [...this.riders].sort(() => R() - .5);
    Q.forEach((q, i) => { const left = q.want.filter(k => !(q.got & bit(k))).length; this.clear(q); q.nerve = cl(this.rest(q) + left * 5, 0, 70); q.tum = q.wat = FULL; q.want = []; q.got = 0; q.carry = ''; q.na = q.nc = 0; q.eaten = { apple: 0, carrot: 0 }; this.line(q, i); }); this.scatter(); for (let i = 0; i < 2; i++) this.put(SNACKS[i & 1]); this.ev.push(['go', this.race]);
  }
  stop() { this.phase = 'lobby'; this.hold = 0; this.air = []; this.items = []; for (const q of this.riders) { this.clear(q); q.tum = Math.min(q.tum, 62); q.wat = Math.min(q.wat, 62); q.carry = ''; q.na = q.nc = 0; q.want = []; q.got = 0; this.park(q); } this.scatter(); }
  along(q) { const [x, y] = this.T.pos(q.s, q.l); q.hx = q.x = x; q.hy = q.y = y; q.a = q.ha; }
  hdist(q, x, y) { const c = Math.cos(q.ha), s = Math.sin(q.ha), d = cl((x - q.hx) * c + (y - q.hy) * s, -.9, 1.5); return Math.hypot(q.hx + c * d - x, q.hy + s * d - y); }
  put(k) { for (let n = 0; n < 40; n++) { const s = R() * this.T.L, l = (R() - .5) * 2 * LANE, [x, y] = this.T.pos(s, l); if (this.jumps.some(j => { const d = this.T.w(j.s - s + 9) - 9; return d < 5 && d > -4.5 - j.w; }) || this.items.some(i => Math.hypot(i.x - x, i.y - y) < 3) || this.riders.some(q => q.stage === TRACK && Math.abs(this.T.w(s - q.s)) < 6)) continue; return this.items.push({ id: this.sid++, k, x, y }); } }

  step(dt) {
    this.t += dt; const play = this.phase === 'game'; if (this.phase === 'over') { for (const q of this.riders) { q.v = Math.max(0, q.v - 6 * dt); if (q.stage === TRACK) { q.s += q.v * dt; q.z = Math.max(0, q.z - 5 * dt); this.along(q); } else q.gv = 0; } return; }
    if (play && this.hold > 0) { this.hold -= dt; if (this.hold <= 0) { this.hold = 0; this.ev.push(['fight']); } } else if (play) this.clock += dt;
    if (play && this.left > 0 && (this.left -= dt) <= 0) return this.finish();
    for (let i = 0; i < 4; i++) this.stock[i] = Math.max(0, this.stock[i] - dt);
    for (const q of this.riders) {
      for (const k of ['imm', 'stun', 'rear', 'nuz', 'cd', 'cool', 'dt', 'bow', 'bolt', 'sniff', 'spook', 'fresh', 'deaf', 'cud', 'sp']) if (q[k] > 0) q[k] = Math.max(0, q[k] - dt); if (!q.dt) q.doing = ''; if (q.eat > 0) { q.eat = Math.max(0, q.eat - dt); if (!q.eat) q.drink = 0; } if (q.sulk > 0) { q.sulk -= dt; if (q.sulk <= 0) this.friends(q); } q.fill = Math.max(0, q.fill - dt * .16); for (const k of SNACKS) q.eaten[k] = Math.max(0, q.eaten[k] - dt / 40);
      if (q.bot) this.bot(q, dt); if (q.fell > 0) this.fallen(q, dt); else if (q.stage === TRACK) this.ride(q, dt); else if (q.stage === BOX) this.foot(q, dt); else this.way(q, dt);
    }
    if (!this.hold) this.space(dt); for (const j of this.jumps) if (j.d > 0) j.d = Math.max(0, j.d - dt); this.fly(dt); for (const p of this.pets) this.pet(p, dt);
    if (play && (this.nt -= dt) < 0) { this.nt = 4.4; if (this.items.length < cl(Math.ceil(this.riders.length / 2) + 1, 2, 3)) this.put(this.items.filter(i => i.k === 'apple').length > this.items.length / 2 ? 'carrot' : pick(SNACKS)); }
  }
  // ---------- on the track ----------
  // On its own a horse only walks along. The stick gives the direction and the pace
  ride(q, dt) {
    const T = this.T, M = TEMPER[q.look.c], race = this.phase === 'game', love = q.love / 100, P = q.bot ? PACE[this.opt.pace] || PACE.normal : null, help = this.opt.help && !q.bot; if (race && this.hold > 0) { q.v = 0; return this.along(q); }
    if (q.pit && !q.air && !q.eat) return this.home(q);
    if (!(q.sp > 0)) q.sp = 0; const a = T.dir(q.s + q.v * .12), bend = T.k(q.s), mag = Math.min(1, Math.hypot(q.jx, q.jy)), off = mag > .15 ? wrap(Math.atan2(q.jy, q.jx) - a) : 0, turned = mag > .15 && Math.abs(off) > 2.1, back = turned && (q.bk = (q.bk || 0) + dt) > .35, stick = mag > .15 && !turned, next = Math.min(...this.jumps.map(j => T.w(j.s - q.s)), 99);
    // The stick alone is enough: a little means walk, half way trot, all the way gallop. Galloping takes breath, and an empty horse trots until it has some again.
    // The spur is an extra: a short burst for a good part of the breath. Spurring a tired horse makes it angry
    const love2 = 1 + .35 * love, stay = (9 + 1.7 * M.patience) * love2 * (1 - .3 * this.hunger(q)), want0 = back ? 0 : stick || help && mag > .15 ? cl((mag - .15) / .77, 0, 1) : 0, eff = q.puff || race && this.low(q) <= 0 ? 0 : cl((want0 - .55) / .45, 0, 1); q.go += (eff - q.go) * Math.min(1, dt * 4);
    if (!q.air) q.wind = cl(q.wind + (q.go > .06 && q.v > 3 ? -100 / stay * q.go * (q.sp > 0 ? 1.15 : 1) : q.v < 3 ? 17 : 10) * dt, 0, 100); if (q.wind <= 0 && !q.puff) { q.puff = true; q.nerve = cl(q.nerve + 3 * M.nerve, 0, 100); this.ev.push(['H', q.id]); } if (q.puff && q.wind > 38) q.puff = false;
    const calm = this.rest(q) + this.hunger(q) * 30 + q.strikes * 9, up = q.sp > 0 ? 1.6 * M.nerve * (1 - .4 * love) : 0; q.nerve = cl(q.nerve + up * dt + (up ? 0 : cl(calm - q.nerve, -.7, 1.2) * dt), 0, 100);
    if (!race) { q.tum = Math.max(0, q.tum - .06 * dt); q.wat = Math.max(0, q.wat - .066 * dt); }
    // every horse has moments of its own
    if (!q.fin && !q.air && !q.eat && !q.stun && q.v > 3 && (q.qt -= dt * (.6 + q.nerve / 80)) < 0) { if (next < 7) q.qt = .4; else { q.qt = 13 + R() * 12; if (R() < M.stray * (1.15 - .75 * love)) { if (M.key === 'wild') { q.bolt = 1.5; this.ev.push(['s', q.id, 1]); } else if (M.key !== 'foodie') { q.sniff = 1.5; this.ev.push(['s', q.id, 3]); } } } } if (q.sniff > 0 && want0 > .8) q.sniff = Math.max(0, q.sniff - dt * 1.2);
    // where it heads, measured from the direction of the track
    const l0 = cl(q.l, -.6, .6); let want; if (stick) { const d = Math.abs(off) < .35 ? off * .35 : off - Math.sign(off) * .23; want = help ? cl(d, -.35, .35) + cl((l0 - q.l) * .8, -.4, .4) : cl(d, -1.15, 1.15); } else want = q.v < 3 || help || back ? cl((l0 - q.l) * .7, -.5, .5) : cl(wrap(q.ha - a), -1, 1); // without the stick a running horse goes straight on
    if (M.key === 'foodie') for (const i of this.items) { const dx = i.x - q.hx, dy = i.y - q.hy, u = dx * Math.cos(a) + dy * Math.sin(a), w = -dx * Math.sin(a) + dy * Math.cos(a); if (u > .5 && u < 5 && Math.abs(w) < 1.6) { want += cl(w * .35, -.3, .3); break; } } if (q.bolt > 0) want += Math.sin(this.t * 6) * .4 * (1 - love);
    const edge = Math.abs(q.l) > LANE; if (edge && want * q.l > 0) want *= .15; if (!q.air) { const e = wrap(a + want - q.ha), lim = 3.4 + q.v * Math.abs(bend) * 1.15; q.w = cl(e * 7, -lim, lim); q.ha = wrap(q.ha + q.w * dt); } else q.w = 0;
    const pace = M.pace * (1 + .05 * love + q.nv * .0015) * (.7 + .3 * Math.min(1, this.low(q) / 15)) * (q.sulk > 0 ? .9 : 1) * (q.fresh > 0 ? 1.06 : 1) * (P ? P.v : 1), trot = .66 * pace, full = 1.04 * pace; let v = back ? 0 : want0 < .5 ? WALK + (trot - WALK) * Math.min(1, want0 / .4) : trot + (full - trot) * q.go; if (q.sp > 0) v = Math.max(v, 1.3 * pace); if (q.bolt > 0) v = Math.max(v, pace * 1.15); if (edge) v *= .55; if (q.cud > 0) v = Math.min(v, 2.4); if (q.eat > 0 || q.sniff > 0) v = 0; else if (q.stun > 0) v = Math.min(v, 2.2); else if (q.spook > 0) v *= .55;
    if (!q.air) { q.v += (v - q.v) * Math.min(1, dt * (v < q.v ? 5 : 3)); if (q.v < .03) q.v = 0; } if (!turned) q.bk = 0; if (q.go > .8 && q.v > 6) { q.gal = (q.gal || 0) + dt; if (q.gal > 5) { q.gal = 0; this.hobby(q, 'gallop'); } }
    const s0 = q.s, e = q.air ? 0 : wrap(q.ha - T.dir(q.s)); q.s += q.v * Math.max(.15, Math.cos(e)) / Math.max(.5, 1 - q.l * bend) * dt; if (q.s > 0) this.tire(q, (LAPS.trot + LAPS.gallop * q.go) * (q.s - s0) / T.L); q.l = cl(q.l + q.v * Math.sin(e) * dt, -LANE - .4, LANE + .4); if (q.air) { const d = wrap(T.dir(q.s) - q.ha); q.ha = wrap(q.ha + d * Math.min(1, dt * 8)); }
    if (Math.abs(q.l) > LANE - .1 && this.cell(...T.pos(q.s, q.l))) { let k = Math.abs(q.l); while (k > 0 && this.cell(...T.pos(q.s, Math.sign(q.l) * k))) k -= .05; q.l = Math.sign(q.l) * Math.max(0, k - .02); } // a toy stands right at the edge: the horse keeps clear of it
    if (q.air) this.leaping(q, dt); else for (const j of this.jumps) { const d = T.w(j.s - s0 + 3) - 3; if (help && d > 0 && d < 1.15 && q.v > 1.2) { if (this.takeoff(q)) q.air.aim = d + j.w + GAP + this.zone(q) * .5; break; } if (d >= 0 && d < q.s - s0) this.knock(q, j); }
    this.along(q); this.take(q);
    if (race && !q.fin && q.s >= T.L * (q.lap + 1)) { q.lap++; const u = q.low0 - this.low(q); q.use = u > 4 ? q.use * .4 + u * .6 : q.use; q.low0 = this.low(q); if (q.lap >= this.opt.laps) { q.fin = ++this.order; q.time = this.clock; q.pit = true; q.sp = 0; this.ev.push(['f', q.id, q.fin]); if (!this.left) this.left = 45; if (this.riders.every(o => o.fin)) this.left = Math.min(this.left, 2.5); } else this.ev.push(['r', q.id, q.lap]); }
  }
  spur(q) { // one tap: a burst. A horse that is out of breath takes it badly
    if (q.stage !== TRACK || q.fin || q.air || q.eat || q.stun || q.fell || q.deaf || q.cud > 0 || this.hold > 0 || q.strikes >= STRIKES || q.sp > .5) return false; if (q.puff || q.wind < SPUR) { this.enough(q); return false; }
    q.wind = Math.max(0, q.wind - SPUR); q.sp = 1.7; q.sniff = 0; this.tire(q, LAPS.spur); this.ev.push(['U', q.id]); return true;
  }
  enough(q) { // spurred on without any breath left: the first time it only stops listening for a while, later it may throw its rider
    q.strikes = Math.min(STRIKES, q.strikes + 1); q.sp = 0; const M = TEMPER[q.look.c]; q.nerve = cl(q.nerve + 9 * M.nerve, 0, 100); q.nv = cl(q.nv + .8, -15, 15); this.ev.push(['P', q.id, q.strikes]); const p = cl([.16, .45, .04, .28][q.look.c] + q.nerve / 300 - q.love / 330, .02, .7); if (q.strikes > 1 && R() < p) this.toss(q); else { q.deaf = 3; this.sulk(q, 3, 3); }
  }
  home(q) { // straight to the stable. Only whole laps count, and the next one starts at the line again
    if (!q.fin) q.s = q.lap * this.T.L; const P = this.pad, u = P.u(q.box); q.stage = INW; q.rode = 0; q.w = 0; q.go = q.sp = 0; q.z = q.vz = 0; q.path = this.trail([q.hx, q.hy], P.at(u, REAR), [P.at(u, BOXV)]);
  }
  way(q, dt) { // between the track and the box
    const W = q.path, inn = q.stage === INW, a = W.at(q.rode), b = W.at(q.rode + .7), t = q.rode < W.L - .1 ? Math.atan2(b[1] - a[1], b[0] - a[0]) : inn ? this.pad.face : this.T.dir(0), e = wrap(t - q.ha), v = (inn ? 6.4 : 5.4) * Math.max(.06, Math.cos(e)) * (inn ? cl((W.L - q.rode) / 2 + .15, .15, 1) : 1); q.w = cl(e * 7, -4.6, 4.6); q.ha = wrap(q.ha + q.w * dt); q.v += (v - q.v) * Math.min(1, dt * 7); q.rode += q.v * dt; q.z = 0; [q.hx, q.hy] = W.at(q.rode); q.x = q.hx; q.y = q.hy; q.a = q.ha; if (q.rode < W.L - .04) return;
    if (inn) { q.v = q.w = 0; q.stage = BOX; q.pit = false; [q.hx, q.hy] = this.pad.at(this.pad.u(q.box), BOXV); q.ha = this.pad.face; q.want = []; q.got = 0; this.wishes(q); this.stand(q); q.carry = ''; q.since = this.t; q.lazy = 0; if (!q.fin) q.st.stops++; this.ev.push(['I', q.id]); } else { q.stage = TRACK; q.pit = false; q.l = 0; q.s = (this.phase === 'game' ? q.lap * this.T.L : 0) + .02; this.along(q); }
  }
  // ---------- jumping: the horse takes off when you press, and the jump gets longer for as long as you hold ----------
  takeoff(q) { if (q.stage !== TRACK || q.air || q.eat || q.stun || q.fell || q.cool || q.v < 1.2) return false; q.v = Math.max(q.v, 3.4); q.air = { s: q.s, len: LMIN, on: true, t: 0, aim: 0, p: 0 }; q.sniff = 0; this.ev.push(['j', q.id]); return true; }
  leaping(q, dt) {
    const A = q.air, top = LMIN + (LMAX - LMIN) * cl((q.v - 2.6) / 4.6, .3, 1); A.t += dt; if (A.aim && A.len >= A.aim) A.on = false; if (A.on) { A.len = Math.min(top, A.len + LRATE * dt * cl(q.v / 6.5, .7, 1.4)); if (A.len >= top) A.on = false; } const p = cl((q.s - A.s) / A.len, 0, 1), h = .72 + A.len * .13, z = h * 4 * p * (1 - p); q.vz = (z - q.z) / dt; q.z = z; if (p < 1) return;
    q.air = null; q.z = q.vz = 0; q.cool = .12; this.ev.push(['l', q.id]); const zn = this.zone(q); for (const j of this.jumps) { const d = this.T.w(j.s - A.s + .01) - .01; if (d > A.len) continue; const c = A.len - d - j.w; if (d < GAP * .5 || c < GAP * .6) { this.knock(q, j); continue; } const over = c - GAP - zn; if (over <= 0) { const best = !A.aim && Math.abs(c - GAP - zn / 2) < zn * .2; q.st.jump++; q.nerve = Math.max(0, q.nerve - (best ? 5 : 2.5)); q.wind = Math.min(100, q.wind + (best ? 14 : 8)); if (best) q.fresh = Math.max(q.fresh, 1.6); this.love(q, best ? 1.4 : .7); this.hobby(q, 'jump'); this.ev.push(['+', q.id, best ? 2 : 1, j.x, j.y]); } else if (over > this.grip(q)) this.toss(q, j); else this.knock(q, j, 1); }
  }
  knock(q, j, far) { if (q.fin) return; j.d = 2.6; this.tire(q, LAPS.knock); q.stun = Math.max(q.stun, far ? .7 : 1); q.st.down++; q.nerve = cl(q.nerve + 7 * TEMPER[q.look.c].nerve, 0, 100); this.ev.push(['b', q.id, j.x, j.y, far ? 1 : 0]); }
  toss(q, j) { this.tire(q, LAPS.fall); if (j) j.d = 2.6; q.fell = 2.7; q.v = 0; q.nerve = cl(q.nerve + 9 * TEMPER[q.look.c].nerve, 0, 100); q.sp = 0; const s = q.l > 0 ? -1 : 1, a = q.ha + s * 1.57, k = 1.5; q.fx = q.hx + Math.cos(a) * k + Math.cos(q.ha) * .8; q.fy = q.hy + Math.sin(a) * k + Math.sin(q.ha) * .8; this.ev.push(['T', q.id]); }
  fallen(q, dt) { // lands softly in the flowers, laughs, gets back on
    q.fell = Math.max(0, q.fell - dt); q.v = 0; q.gv = 0; const t = 2.7 - q.fell, k = t < .5 ? t / .5 : q.fell < .55 ? q.fell / .55 : 1; q.x = q.hx + (q.fx - q.hx) * k; q.y = q.hy + (q.fy - q.hy) * k; q.a = Math.atan2(q.hy - q.y, q.hx - q.x); if (!q.fell) { q.stun = .3; q.go = 0; this.along(q); }
  }
  space(dt) { // horses don't push each other, they make room
    const Q = this.riders.filter(q => q.stage === TRACK), L = this.T.L; for (let i = 0; i < Q.length; i++) for (let j = i + 1; j < Q.length; j++) { const a = Q[i], b = Q[j], d = this.T.w(a.s - b.s + L / 2) - L / 2; if (a.air || b.air) continue; if (Math.abs(d) < 3.4) { const g = a.l - b.l; if (Math.abs(g) < 1.35) { const s = Math.sign(g || (i % 2 ? 1 : -1)), k = dt * 2.2; a.l = cl(a.l + s * k, -LANE, LANE); b.l = cl(b.l - s * k, -LANE, LANE); if (Math.abs(g) < .9 && Math.abs(d) < 2.9) { const r = d > 0 ? b : a, f = d > 0 ? a : b; if (!f.eat && !f.fell) r.v *= 1 - Math.min(.5, dt * 2.2); } } } else if (Math.hypot(a.hx - b.hx, a.hy - b.hy) < 3 && Math.abs(d) > 6) { const r = a.id > b.id ? a : b, o = r === a ? b : a; if (!o.eat && !o.fell) r.v *= 1 - Math.min(.6, dt * 3); } }
  }
  take(q) { if (q.z > .7 || q.fin) return; for (const i of this.items) { if (i.off || q.na + q.nc >= MAXS || this.hdist(q, i.x, i.y) > .85) continue; q[i.k === 'apple' ? 'na' : 'nc']++; i.off = 1; this.ev.push(['i', q.id, i.k, i.x, i.y]); } if (this.items.some(i => i.off)) this.items = this.items.filter(i => !i.off); }
  // ---------- throwing treats: a horse that had plenty of apples only stops for a carrot ----------
  keen(o, k) { const e = o.eaten[k] - o.eaten[k === 'apple' ? 'carrot' : 'apple'] * .5 - (o.N.treat === k ? .8 : 0) - (TEMPER[o.look.c].key === 'foodie' ? .6 : 0); return e > 1.4 ? 0 : cl(1 - e * .3, .5, 1.15); }
  target(q) { let e = null, b = 99; for (const o of this.riders) { if (o === q || o.stage !== TRACK || o.imm > 0 || o.eat > 0 || o.fin || o.fell) continue; const d = Math.hypot(o.hx - q.hx, o.hy - q.hy); if (d > 14) continue; const ahead = this.T.w(o.s - q.s), k = ahead < 18 ? d * .5 : d + 6; if (k < b) { b = k; e = o; } } return e; }
  toss2(q, k) { const f = k === 'apple' ? 'na' : 'nc'; if (!q[f] || q.cd > 0 || this.hold > 0 || q.stage !== TRACK || this.phase !== 'game') return false; const e = this.target(q); if (!e) { this.ev.push(['no', q.id]); return false; } q[f]--; q.cd = .6; const L = .5 + Math.hypot(e.hx - q.hx, e.hy - q.hy) * .035; e.imm = L + .2; q.doing = 'throw'; q.dt = .45; this.air.push({ id: this.sid++, k, o: q.id, to: e.id, x: q.hx, y: q.hy, z: 2, l: L, L }); this.ev.push(['t', q.id, e.id, k]); return true; }
  fly(dt) { for (const a of this.air) { const q = this.get(a.to); a.l -= dt; if (!q) { a.l = 0; continue; } const m = [q.hx + Math.cos(q.ha) * 2.1, q.hy + Math.sin(q.ha) * 2.1], k = Math.min(1, dt / Math.max(dt, a.l + dt)); a.x += (m[0] - a.x) * k; a.y += (m[1] - a.y) * k; a.z = .5 + 7.5 * a.l * (a.L - a.l) / a.L + 1.4 * a.l / a.L; if (a.l > 0) continue; const o = this.get(a.o), n = q.stage === TRACK ? this.keen(q, a.k) : 0; if (!n || q.air) { q.imm = 1.5; this.ev.push(['Y', q.id, a.o, a.k]); continue; } q.eat = 3 * n; q.wind = Math.min(100, q.wind + 30 * n); q.imm = q.eat + 5; q.eaten[a.k]++; q.tum = Math.min(FULL, q.tum + 6); q.wat = Math.min(FULL, q.wat + 6); q.nerve = Math.max(0, q.nerve - 5); this.love(q, 1.5); if (o) o.st.kind++; this.ev.push(['y', q.id, a.o, a.k]); } this.air = this.air.filter(a => a.l > 0); }
  finish() {
    this.left = 0; this.phase = 'over'; const Q = [...this.riders].sort((a, b) => (a.fin || 99) - (b.fin || 99) || b.s - a.s), V = { jump: q => q.st.jump - q.st.down, kind: q => q.st.kind, pets: q => q.st.pets, love: q => q.st.love }, got = new Map(); if (Q[0]) { got.set(Q[0].id, 'first'); const n = (this.wins.get(Q[0].id) || 0) + 1; this.wins.set(Q[0].id, n); if (n >= this.opt.cup) this.champ = Q[0].id; }
    for (const k of ['jump', 'kind', 'love', 'pets']) { const L = Q.filter(q => !got.has(q.id) && V[k](q) > 0).sort((a, b) => V[k](b) - V[k](a)); if (L[0]) got.set(L[0].id, k); } this.air = []; this.ev.push(['end', Q.map(q => [q.id, got.get(q.id) || 'heart', q.fin ? Math.round(q.time * 10) / 10 : 0, this.wins.get(q.id) || 0, q.lap]), this.champ || 0, this.race, this.opt.cup]);
  }
  // ---------- in the stable, on foot ----------
  wishes(q) { // what the horse asks for when it comes in
    const M = TEMPER[q.look.c], W = []; if (q.tum < 78) W.push('hay'); if (q.wat < 78) W.push('water'); if (q.strikes > 0) W.push('cuddle'); const fav = q.N.treat !== 'hay' ? q.N.treat : pick(SNACKS), other = fav === 'apple' ? 'carrot' : 'apple', treat = q.eaten[fav] > q.eaten[other] + 1 ? other : fav, X = q.N.hobby === 'brush' ? ['brush', 'brush', 'cuddle', treat] : [treat, 'cuddle', 'brush', M.key === 'foodie' ? treat : 'cuddle']; const n = M.key === 'gentle' ? q.nerve > 25 || W.length < 1 ? 1 : 0 : q.nerve > 55 ? 2 : 1; for (let i = 0; i < 9 && W.length < Math.min(4, (W.includes('hay') + W.includes('water')) + n); i++) { const k = pick(X); if (!W.includes(k)) W.push(k); } q.want = W; q.got = 0; q.wn = 0; q.told = false; q.since = this.t;
  }
  leftover(q) { return q.want.filter(k => !(q.got & bit(k))); }
  grant(q, k) { if (!q.want.includes(k) || q.got & bit(k)) return; q.got |= bit(k); if (k === 'cuddle' && q.strikes) { q.strikes = 0; q.deaf = 0; } q.nerve = Math.max(0, q.nerve - 9); q.nv = cl(q.nv - .5, -15, 15); this.love(q, 3); this.ev.push(['N', q.id, WISHES.indexOf(k)]); if (!this.leftover(q).length && !q.told) { q.told = true; this.ev.push(['R', q.id]); if (q.sulk > 0) this.friends(q); } }
  foot(q, dt) {
    q.w = q.v = 0; q.tum = Math.max(0, q.tum - (this.phase === 'game' ? 0 : .1) * dt); q.wat = Math.max(0, q.wat - (this.phase === 'game' ? 0 : .1) * dt); q.nerve = Math.max(0, q.nerve + cl(this.rest(q) - q.nerve, -1, .3) * dt); q.wind = Math.min(100, q.wind + 20 * dt); q.puff = false; q.tn = 0; if (this.phase !== 'game' && !this.leftover(q).length && this.t - q.since > 26) { q.want = []; this.wishes(q); if (!q.bot) this.ev.push(['o', q.id]); }
    const m = Math.min(1, Math.hypot(q.jx, q.jy)), P = this.pad, g = q.dt > .25 && m < .5 ? 0 : m > .14 ? m * 4.1 : 0; q.gv += (g - q.gv) * Math.min(1, dt * 12); if (m > .14 && g) q.a = wrap(q.a + cl(wrap(Math.atan2(q.jy, q.jx) - q.a), -11 * dt, 11 * dt)); q.x += Math.cos(q.a) * q.gv * dt; q.y += Math.sin(q.a) * q.gv * dt;
    for (const o of this.riders) { if (o.stage !== BOX) continue; const c = Math.cos(o.ha), s = Math.sin(o.ha), k = cl((q.x - o.hx) * c + (q.y - o.hy) * s, -1, 1.25), dx = q.x - o.hx - c * k, dy = q.y - o.hy - s * k, d = Math.hypot(dx, dy); if (d < .72) { const f = (.72 - d) / (d || 1); q.x += dx * f || .01; q.y += dy * f; } }
    for (const o of this.riders) if (o !== q && o.stage === BOX && !o.fell) { const dx = q.x - o.x, dy = q.y - o.y, d = Math.hypot(dx, dy); if (d < .62) { const f = (.62 - d) / (d || 1) * .5; q.x += dx * f || .01; q.y += dy * f || .01; } }
    let [u, v] = P.loc(q.x, q.y); u = cl(u, -P.W + .3, P.W - .3); v = cl(v, V0 + .3, V1 - 1.35); [q.x, q.y] = P.at(u, v);
    // whoever is first takes it; there is only one of each until it grows back
    if (!q.carry && !q.fin) { let b = .85, n = -1; if (v > 1.7) STALLS.forEach((k, i) => { const [a] = P.stall(i), d = Math.abs(a - u); if (!this.stock[i] && d < b && !(q.bot && q.goes !== i) && !(q.last === i && q.lt > this.t)) { b = d; n = i; } }); if (n >= 0) { q.carry = STALLS[n]; this.stock[n] = this.opt.again; this.ev.push(['K', q.id, q.carry]); } }
    if (q.carry && !q.eat && this.hdist(q, q.x, q.y) < 1.45) this.give(q);
    if (q.doing && q.doing !== 'throw') { const c = Math.cos(q.ha), s = Math.sin(q.ha), k = q.doing === 'feed' ? 2 : cl((q.x - q.hx) * c + (q.y - q.hy) * s, -.5, 1); q.a = wrap(q.a + cl(wrap(Math.atan2(q.hy + s * k - q.y, q.hx + c * k - q.x) - q.a), -8 * dt, 8 * dt)); }
  }
  give(q) {
    const k = q.carry, no = k === 'hay' ? q.tum > 92 : k === 'water' ? q.wat > 92 : !this.keen(q, k) && !(q.want.includes(k) && !(q.got & bit(k))); if (no) { if (!q.cd) { q.cd = 2; this.ev.push(['n', q.id, WISHES.indexOf(k)]); } return; } q.carry = ''; q.doing = 'feed'; q.dt = .9; q.eat = k === 'hay' ? 2 : k === 'water' ? 1.7 : 1.1; q.drink = k === 'water' ? 1 : 0; const fav = k === q.N.treat; if (k === 'hay') q.tum = FULL; else if (k === 'water') q.wat = FULL; else { q.tum = Math.min(FULL, q.tum + 9); q.eaten[k]++; q.nerve = Math.max(0, q.nerve - (fav ? 14 : 8)); } if (fav) this.learn(q, 1); this.love(q, fav ? 6 : 3); this.ev.push(['G', q.id, k]); if (k === 'hay' ? q.tum > 78 : k === 'water' ? q.wat > 78 : true) this.grant(q, k); if (q.sulk > 0) q.sulk = Math.max(.01, q.sulk - (fav ? 99 : 5));
  }
  go(q) { // back to the track, ready or not
    if (q.stage !== BOX || q.fin) return false; const n = this.leftover(q).length, race = this.phase === 'game'; q.stage = OUTW; q.rode = 0; { const P = this.pad, u = P.u(q.box); q.path = this.trail(P.at(u, REAR), this.T.at(-3), [this.T.at(-1.4), this.T.at(0)]); q.path = measure([P.at(u, BOXV), ...q.path.P]); } q.low0 = this.low(q); q.carry = ''; q.doing = ''; q.dt = 0; q.eat = 0; q.go = 0; q.deaf = 0; q.wind = 100; q.puff = false; if (n) { q.nerve = cl(q.nerve + n * 8 * TEMPER[q.look.c].nerve, 0, 100); q.nv = cl(q.nv + n * .3, -15, 15); if (race) this.sulk(q, 1, 9 + n * 7); } else if (q.want.length) { q.fresh = 26; q.sulk = 0; } q.want = []; this.ev.push(['O', q.id, n]); return true;
  }
  love(q, n) { const l0 = level(q.love); if (n > 0) n *= TEMPER[q.look.c].gain * (1 - .8 * q.love / FULL); q.love = cl(q.love + n, 0, FULL); q.st.love += n; if (level(q.love) > l0 && !q.bot) this.ev.push(['v', q.id, level(q.love)]); if (q.love >= 95 && !q.happy) { q.happy = true; this.ev.push(['u', q.id]); } if (q.love < 80) q.happy = false; }
  learn(q, b) { if (!(q.kn & b)) { q.kn |= b; this.ev.push(['?', q.id, b]); this.love(q, 6); } }
  hobby(q, k) { if (q.N.hobby === k) { this.learn(q, 4); this.love(q, .6); q.nerve = Math.max(0, q.nerve - 1); } }
  sulk(q, why, n = 9) { if (q.sulk > 0 && q.sulk > n) return; const was = q.sulk > 0; q.sulk = n; q.why = why; if (!was) this.ev.push(['z', q.id, why]); }
  friends(q) { q.sulk = 0; q.why = 0; q.cross = 0; this.ev.push(['a', q.id]); }
  // ---------- what a player can do ----------
  act(id, k, spot) {
    const q = this.get(id); if (!q || this.phase === 'over') return false;
    if (k === 'jump') { if (this.hold > 0) return false; return this.takeoff(q); } if (k === 'spur') return this.spur(q); if (k === 'land') { if (q.air) q.air.on = false; return true; }
    if (k === 'pit') { if (q.stage !== TRACK || q.fin || this.hold > 0) return false; if (q.pit) return false; q.pit = true; this.ev.push(['Q', id, 1]); return true; }
    if (k === 'pet' && q.stage === TRACK) { if (q.air || q.eat || q.fell || q.cd || this.hold > 0) return false; q.cd = .3; q.cud = .75; q.doing = 'pet'; q.dt = .55; const n = Math.pow(.84, q.tn++); q.nerve = Math.max(0, q.nerve - 1.7 * n); q.wind = Math.min(100, q.wind + 4 * n); q.deaf = Math.max(0, q.deaf - .35 * n); this.love(q, .3 * n); this.ev.push(['h', id, 'pet']); return true; } // from the saddle it helps a little, and less each time
    if (k === 'apple' || k === 'carrot') return this.toss2(q, k); if (k === 'go') return this.go(q);
    if (q.stage !== BOX || q.fin) return false; if (k === 'drop') { if (!q.carry) return false; const i = STALLS.indexOf(q.carry); if (this.stock[i] > 1) this.stock[i] = 1; q.last = i; q.lt = this.t + 1.6; q.carry = ''; return true; }
    const near = this.hdist(q, q.x, q.y) < 1.75; if (!near) { if (!q.cd) { q.cd = 1; this.ev.push(['w', id]); } return false; } if (q.cd) return false;
    if (k === 'trick') { const n = level(q.love) - 1; if (n < 1 || q.eat || q.bow || q.rear || this.phase === 'game') return false; const t = TRICKS[q.trick++ % Math.min(2, n)]; q[t] = 1.7; q.cd = 1.8; q.doing = 'throw'; q.dt = .9; this.love(q, .6); this.ev.push(['k', id, TRICKS.indexOf(t)]); return true; }
    if (k === 'pet') { // where you stroke matters
      if (!SPOTS.includes(spot)) { const u = (q.x - q.hx) * Math.cos(q.ha) + (q.y - q.hy) * Math.sin(q.ha); spot = u < -.6 ? 'rump' : u < .35 ? 'back' : u < 1.4 ? 'neck' : 'nose'; if (spot === q.N.hate && q.kn & 8) spot = spot === 'neck' ? 'back' : 'neck'; } q.cd = .3; q.doing = 'pet'; q.dt = .55; const best = spot === q.N.spot;
      if (spot === q.N.hate && !q.bot) { this.learn(q, 8); q.love = Math.max(0, q.love - .8); q.nerve = cl(q.nerve + 4, 0, 100); this.ev.push(['x', id, 1]); if (++q.cross > 3) { q.cross = 0; this.sulk(q, 2, 5); } return true; }
      q.cross = 0; q.nuz = 1.2; if (best) this.learn(q, 2); this.care(q, best ? 3.6 : 2); q.nerve = Math.max(0, q.nerve - (best ? 2.6 : 1.5)); q.nv = cl(q.nv - .06, -15, 15); if (q.sulk > 0) q.sulk = Math.max(.01, q.sulk - (best ? 3 : 1.4)); if (q.want.includes('cuddle')) { q.wn += best ? 2 : 1; if (q.wn >= 7) this.grant(q, 'cuddle'); } this.ev.push(['h', id, best ? 'spot' : 'pet']); return true; }
    if (k === 'brush') { q.cd = .28; q.doing = 'brush'; q.dt = .5; q.nuz = .6; this.care(q, 1.4); q.nerve = Math.max(0, q.nerve - 1.2); q.br = (q.br || 0) + 1; if (q.br % 5 === 0) this.hobby(q, 'brush'); if (q.want.includes('brush') && !(q.got & bit('brush')) && (q.bn = (q.bn || 0) + 1) >= 7) { q.bn = 0; this.grant(q, 'brush'); } this.ev.push(['h', id, 'brush']); return true; } return false;
  }
  care(q, n) { q.fill = Math.min(9, q.fill + 1); this.love(q, n * Math.max(.15, 1 - q.fill / 9)); } // the same thing over and over stops being special
  // ---------- dogs and cats ----------
  pet(p, dt) {
    if (p.off) return; p.joy = Math.max(0, p.joy - dt); p.bark = Math.max(0, p.bark - dt); let c = null, b = 4.8; for (const q of this.riders) { if (q.stage !== TRACK) continue; const d = Math.hypot(q.hx - p.x, q.hy - p.y); if (d < b) { b = d; c = q; } } if (!c) return; p.a += cl(wrap(Math.atan2(c.hy - p.y, c.hx - p.x) - p.a), -4 * dt, 4 * dt); if (b > 4 || c.fin || this.hold || c.eat || p.by.get(c.id) > this.t) return; p.by.set(c.id, this.t + 7); const M = TEMPER[c.look.c];
    if (p.i % 2) { p.joy = 1.4; c.st.pets++; c.nerve = Math.max(0, c.nerve - 3); this.love(c, .8); this.hobby(c, 'pals'); this.ev.push(['p', p.i, c.id]); return; }
    if (R() > .5) return; p.bark = 1.1; const scare = !c.air && !c.stun && R() < cl(.13 * M.spook * (1 + 1.6 * this.hunger(c) + c.nerve / 45) * (1.15 - .75 * c.love / 100), 0, .9); if (scare) { this.tire(c, LAPS.fright); c.spook = 1.2; c.nerve = cl(c.nerve + 11 * M.nerve, 0, 100); const s = Math.sign(-Math.sin(c.ha) * (p.x - c.hx) + Math.cos(c.ha) * (p.y - c.hy)) || 1; c.l = cl(c.l - s * .9, -LANE, LANE); c.go *= .3; } this.ev.push(['W', p.i, c.id, scare ? 1 : 0]);
  }
  // ---------- computer riders ----------
  bot(q, dt) {
    const P = PACE[this.opt.pace] || PACE.normal, M = TEMPER[q.look.c], race = this.phase === 'game'; q.jx = q.jy = 0; if (this.hold > 0 || q.fell) return; q.think = (q.think || 0) - dt;
    if (q.stage === TRACK) {
      const T = this.T, left = this.opt.laps - q.s / T.L; if (q.fin) return; if (q.think < 0) { q.think = .5 + R(); let b = 9, w = null; if (q.na + q.nc < MAXS) for (const i of this.items) { const [s] = T.find(i.x, i.y), d = T.w(s - q.s); if (d > 1 && d < b) { b = d; w = i; } } if (w) { const [s] = T.find(w.x, w.y), [x, y, a] = T.pos(s, 0); q.goal = -(w.x - x) * Math.sin(a) + (w.y - y) * Math.cos(a); } else if (R() < .3) q.goal = (R() - .5) * 1.6; const e = this.target(q); if (e && this.T.w(e.s - q.s) < 18 && R() < P.g) { const k = q.na && this.keen(e, 'apple') ? 'apple' : q.nc && this.keen(e, 'carrot') ? 'carrot' : ''; if (k) this.toss2(q, k); } q.keep = R() < P.u; if (!q.pit && race && T.w(q.s) < T.L * .3) q.pit = left > 1 && this.low(q) < Math.min(left, 1) * q.use * 1.05 + (q.box % 3) * 2 || left > 2 && (q.nerve > 88 || q.strikes > 2); if (!race && !q.pit && q.s > T.L * 1.2) q.pit = true; } if (q.puff || q.wind < (q.keep ? 6 : 16)) q.ease = true; else if (q.wind > (q.keep ? 48 : 66)) q.ease = false; if (race && !q.ease && q.keep && q.wind > 74 && !q.sp && this.low(q) > 20 && R() < dt * P.u * .9) this.spur(q);
      const a = T.dir(q.s + q.v * .12) + cl(((q.goal || 0) - q.l) * 1.6, -1, 1); { const m = q.ease || !race ? .52 : 1; q.jx = Math.cos(a) * m; q.jy = Math.sin(a) * m; } for (const j of this.jumps) { const d = T.w(j.s - q.s); if (d < 3 && q.seen !== j) { q.seen = j; q.at = cl(1.05 + bell() * .6 * P.e, .3, 1.7); } if (q.seen === j && d <= q.at && !q.air) { q.seen = null; q.skip = j; const zn = this.zone(q); if (this.takeoff(q)) q.air.aim = Math.max(LMIN, d + j.w + GAP + zn / 2 + bell() * P.e * (1.15 + .8 * q.nerve / 100)); } } return;
    }
    if (q.stage !== BOX || q.fin) return; const pad = this.pad, [u, v] = pad.loc(q.x, q.y), hu = pad.u(q.box), L = this.leftover(q), to = (a, b) => { const e = Math.hypot(a - u, b - v); if (e < .22) return true; const c = Math.cos(pad.a), s = Math.sin(pad.a), x = (a - u) / e, y = (b - v) / e, k = Math.min(1, e * 1.5) * .92; q.jx = (c * x - s * y) * k; q.jy = (s * x + c * y) * k; return false; };
    if (q.carry) { if (v < 1) { to(u, 1.2); return; } if (to(hu, 1.15) && q.think < 0 && !q.eat && !L.includes(q.carry)) { q.think = 2; this.act(q.id, 'drop'); } return; }
    const S = L.filter(k => STALLS.includes(k)).sort((a, b) => this.stock[STALLS.indexOf(a)] - this.stock[STALLS.indexOf(b)]), C = L.filter(k => !STALLS.includes(k)); if (S.length && this.stock[STALLS.indexOf(S[0])] < (C.length ? .1 : 3)) { const [a, b] = pad.stall(q.goes = STALLS.indexOf(S[0])); if (v < 1 && Math.abs(a - u) > .5) { to(u, 1.2); return; } to(a, b - 1.05); return; }
    if (C.length) { if (to(hu + .95, -.9)) this.act(q.id, C[0] === 'cuddle' ? 'pet' : 'brush'); else if (v > 1 && Math.abs(hu + .95 - u) > .3) { q.jx = q.jy = 0; to(hu + .95, 1.2); } return; }
    if (!L.length) { if (race && !q.eat) this.go(q); return; } q.lazy = (q.lazy || 0) + dt; if (race && q.lazy > P.w) { q.lazy = 0; this.go(q); }
  }
  snap() {
    const r = v => Math.round(v * 100) / 100, i = Math.round, T = this.T, rank = [...this.riders].sort((a, b) => (a.fin || 99) - (b.fin || 99) || b.s - a.s), M = q => q.want.reduce((m, k) => m | bit(k), 0); return { k: 'S', t: r(this.t), p: this.phase, h: Math.ceil(this.hold), l: this.opt.laps, e: Math.ceil(this.left), c: this.opt.cup, n: this.race,
      T: this.riders.map(q => { let d = 99; for (const j of this.jumps) d = Math.min(d, T.w(j.s - q.s)); const e = q.stage === TRACK && this.phase === 'game' && q.na + q.nc ? this.target(q) : null; return [q.id, q.stage === BOX || q.fell > 0 ? 1 : 0, r(q.hx), r(q.hy), r(q.z), r(q.ha), r(q.v), r(q.w), r(q.vz), r(q.x), r(q.y), r(q.a), r(q.gv), (q.eat > 0 ? 1 : 0) | (q.rear > 0 ? 2 : 0) | (q.nuz > 0 ? 4 : 0) | (q.fin ? 8 : 0) | (q.imm > 0 ? 16 : 0) | (q.stage === TRACK && d < 2.1 && d > .4 ? 32 : 0) | (q.bow > 0 ? 64 : 0) | (q.sniff > 0 ? 128 : 0) | (q.spook > 0 ? 256 : 0) | (q.pit ? 512 : 0) | (q.sp > 0 ? 1024 : 0) | (q.fell > 0 ? 2048 : 0) | (q.drink ? 4096 : 0) | (q.fresh > 2 ? 8192 : 0) | (q.puff ? 16384 : 0) | (q.deaf > 0 ? 32768 : 0), ['', 'pet', 'brush', 'feed', 'throw'].indexOf(q.doing), i(q.love), i(q.tum), i(q.wat), i(q.nerve), WISHES.indexOf(q.carry), q.na, q.nc, cl(q.lap + 1, 1, this.opt.laps), rank.indexOf(q) + 1, q.kn, M(q), q.got & M(q), q.sulk > 0 ? q.why : 0, i(q.wind), this.wins.get(q.id) || 0, q.stage, q.air ? r(T.w(q.air.s + q.air.len)) : -1, r(this.zone(q)), i(q.nv), r(T.w(q.s)), q.box, e ? e.id * 4 + (this.keen(e, 'apple') ? 1 : 0) + (this.keen(e, 'carrot') ? 2 : 0) : 0, q.strikes]; }),
      I: this.items.map(i => [i.id, i.k, r(i.x), r(i.y)]), K: this.stock.map(s => i(100 * (1 - cl(s / this.opt.again, 0, 1)))), P: this.pets.filter(p => !p.off).map(p => [p.i, r(p.x), r(p.y), r(p.a), 0, p.bark > 0 ? 2 : p.joy > 0 ? 1 : 0]), B: this.air.map(a => [a.id, a.k, r(a.x), r(a.y), r(a.z)]), J: this.jumps.map(j => [r(j.x), r(j.y), r(j.a), j.k, j.d > 0 ? 1 : 0, r(j.s), j.w]) };
  }
}
export { heightOf, cellX, CELL, G, H };
