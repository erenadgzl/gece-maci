// Saf oyun simülasyonu: tarayıcı / three.js bağımlılığı yok. Yalnızca oda sahibi çalıştırır.
// Koordinatlar metre: x kaleden kaleye, z taç çizgileri arası, y yukarı.
import { botInput, keeperInput } from './ai.js';

export const DT = 1 / 60;
export const HX = 21, HZ = 13, CEIL = 6.5;
export const GHW = 2.3, GH = 2.3, GD = 1.5, POST = 0.07, BR = 0.2;
export const B = { SPRINT: 1, PASS: 2, SHOOT: 4, TACKLE: 8 };
export const ST = { RUN: 0, SLIDE: 1, DOWN: 2, DIVE: 3 };
export const PH = { KICKOFF: 0, PLAY: 1, GOAL: 2, END: 3 };
const G = 12;

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const angDiff = (a, b) => { let d = (a - b) % (Math.PI * 2); if (d > Math.PI) d -= Math.PI * 2; if (d < -Math.PI) d += Math.PI * 2; return d; };

const FORM = {
  2: [[0.32, -0.25], [0.62, 0.3]],
  3: [[0.3, 0], [0.6, -0.55], [0.6, 0.55]],
  4: [[0.28, -0.42], [0.28, 0.42], [0.62, -0.5], [0.62, 0.5]],
};
export const teamDir = (t) => (t === 0 ? 1 : -1); // takım 0 +x yönüne hücum eder

export function newPlayer(idx, team, k) {
  return { idx, team, gk: k === 0, k, x: 0, z: 0, vx: 0, vz: 0, fa: team ? Math.PI : 0, st: 0, stT: 0, stam: 1, charge: 0, rel: 0, pb: 0, cool: 0, kt: 0, call: 0, ai: {} };
}

export function createSim({ size = 4, minutes = 3, diff = 1, seed = 1 } = {}) {
  const s = {
    size, diff, tick: 0, seed: seed >>> 0 || 1, phase: PH.KICKOFF, phT: 3, clock: minutes * 60, gold: false,
    score: [0, 0], kickTeam: 0, human: new Array(size * 2).fill(false), players: [], events: [],
    ball: { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, own: -1, last: -1, prev: -1, target: -1, age: 9, press: 0, hold: 0 },
  };
  for (let t = 0; t < 2; t++) for (let k = 0; k < size; k++) s.players.push(newPlayer(t * size + k, t, k));
  kickoff(s, 0);
  return s;
}

export function rnd(s) { // mulberry32
  let a = (s.seed = (s.seed + 0x6d2b79f5) | 0);
  a = Math.imul(a ^ (a >>> 15), 1 | a); a = (a + Math.imul(a ^ (a >>> 7), 61 | a)) ^ a;
  return ((a ^ (a >>> 14)) >>> 0) / 4294967296;
}

export function homePos(s, p) {
  const f = FORM[s.size - 1][p.k - 1], d = teamDir(p.team);
  return { x: d * (-HX + f[0] * HX * 1.42), z: d * f[1] * HZ };
}

export function kickoff(s, team) {
  s.phase = PH.KICKOFF; s.phT = 3; s.kickTeam = team;
  Object.assign(s.ball, { x: 0, y: BR, z: 0, vx: 0, vy: 0, vz: 0, own: -1, last: -1, prev: -1, target: -1, age: 9, press: 0, hold: 0 });
  for (const p of s.players) {
    const d = teamDir(p.team);
    const h = p.gk ? { x: d * (-HX + 0.8), z: 0 } : homePos(s, p);
    Object.assign(p, { x: h.x, z: h.z, vx: 0, vz: 0, fa: d > 0 ? 0 : Math.PI, st: 0, stT: 0, charge: 0, rel: 0, cool: 0, kt: 0, call: 0, stam: 1, ai: {} });
  }
  const mates = s.players.filter((p) => p.team === team && !p.gk);
  const k = mates.find((p) => s.human[p.idx]) || mates[mates.length - 1];
  k.x = -teamDir(team) * 0.75; k.z = 0;
}

// Hareket: istemci tahmini de aynı fonksiyonu kullanır, bu yüzden yalnızca p ve girdiye bağlıdır.
export function stepPlayer(p, i, own, dt) {
  const press = i.b & ~p.pb, freed = p.pb & ~i.b; p.pb = i.b; p.rel = 0;
  p.cool = Math.max(0, p.cool - dt); p.kt = Math.max(0, p.kt - dt); p.call = Math.max(0, p.call - dt);
  if (p.st) {
    p.stT -= dt;
    if (p.stT <= 0) { if (p.st === ST.SLIDE || p.st === ST.DIVE) { p.st = ST.DOWN; p.stT = 0.42; } else { p.st = 0; p.stT = 0; } }
  }
  const m = Math.min(1, Math.hypot(i.mx, i.mz));
  if (p.st === ST.RUN) {
    if (press & B.TACKLE && !own) {
      if (p.gk) { p.st = ST.DIVE; p.stT = 0.45; p.vx = 0; p.vz = Math.sign(i.mz || 1) * 4.7; }
      else {
        const a = m > 0.2 ? Math.atan2(i.mz, i.mx) : p.fa;
        p.fa = a; p.st = ST.SLIDE; p.stT = 0.42; p.vx = Math.cos(a) * 9.8; p.vz = Math.sin(a) * 9.8; p.charge = 0;
      }
    }
  }
  if (p.st === ST.RUN) {
    if (i.b & B.SHOOT) p.charge = Math.min(1, p.charge + dt / 0.75);
    else { if (freed & B.SHOOT) p.rel = Math.max(0.05, p.charge); p.charge = 0; }
    const spr = i.b & B.SPRINT && m > 0.3 && p.stam > 0.02;
    p.stam = clamp(p.stam + (spr ? -0.2 : 0.14) * dt, 0, 1);
    let sp = (spr ? 7.6 : 5.3) * m; if (own) sp *= 0.95; if (p.charge > 0) sp *= 0.8;
    const n = Math.hypot(i.mx, i.mz) || 1, k = 1 - Math.exp(-(own ? 8 : 10) * dt);
    p.vx += ((i.mx / n) * sp - p.vx) * k; p.vz += ((i.mz / n) * sp - p.vz) * k;
    if (m > 0.1) { const d = angDiff(Math.atan2(i.mz, i.mx), p.fa), r = 13 * dt; p.fa += clamp(d, -r, r); p.fa = angDiff(p.fa, 0); }
  } else {
    const k = Math.exp(-(p.st === ST.DOWN ? 7 : 1.2) * dt); p.vx *= k; p.vz *= k; p.charge = 0;
  }
  p.x += p.vx * dt; p.z += p.vz * dt; bound(p);
}
function bound(p) {
  const mx = HX - 0.35, mz = HZ - 0.35;
  if (Math.abs(p.x) > mx) { p.x = Math.sign(p.x) * mx; p.vx = 0; }
  if (Math.abs(p.z) > mz) { p.z = Math.sign(p.z) * mz; p.vz = 0; }
}

export const NOINPUT = Object.freeze({ mx: 0, mz: 0, b: 0 });
const ev = (s, e, d) => s.events.push({ e, ...d });

export function step(s, inputs) {
  const dt = DT, b = s.ball; s.tick++; b.age += dt;
  if (s.phase === PH.KICKOFF) { s.phT -= dt; if (s.phT <= 0) { s.phase = PH.PLAY; s.phT = 0; ev(s, 'whistle'); } }
  else if (s.phase === PH.PLAY) {
    s.clock -= dt;
    if (s.clock <= 0) {
      s.clock = 0;
      if (s.score[0] === s.score[1] && !s.gold) { s.gold = true; s.clock = 60; ev(s, 'gold'); }
      else return endMatch(s);
    }
  } else if (s.phase === PH.GOAL) {
    s.phT -= dt;
    if (s.phT <= 0) { if (s.gold || s.clock <= 0) return endMatch(s); return kickoff(s, s.kickTeam); }
  } else return;

  const frozen = s.phase === PH.KICKOFF;
  for (const p of s.players) {
    let i = NOINPUT;
    if (s.human[p.idx]) i = inputs[p.idx] || NOINPUT;
    else if (s.phase === PH.PLAY) i = p.gk ? keeperInput(s, p) : botInput(s, p);
    if (frozen) { p.pb = i.b; continue; }
    const call = i.b & ~p.pb & B.PASS;
    stepPlayer(p, i, b.own === p.idx, dt);
    if (s.phase === PH.PLAY) {
      if (p.rel) { if (canKick(s, p)) shoot(s, p, i, p.rel); p.rel = 0; }
      else if (call) { if (canKick(s, p)) pass(s, p, i); else if (b.own >= 0 && s.players[b.own].team === p.team) { p.call = 1.2; ev(s, 'call', { p: p.idx }); } }
    }
  }
  if (frozen) return;
  separate(s);
  ballStep(s, dt);
}

function endMatch(s) { s.phase = PH.END; s.phT = 0; s.clock = 0; ev(s, 'end'); }

function separate(s) {
  const P = s.players;
  for (let a = 0; a < P.length; a++) for (let c = a + 1; c < P.length; c++) {
    const p = P[a], q = P[c]; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz), R = 0.8;
    if (d < R && d > 1e-4) { const o = ((R - d) / 2) * 0.5; p.x -= (dx / d) * o; p.z -= (dz / d) * o; q.x += (dx / d) * o; q.z += (dz / d) * o; bound(p); bound(q); }
  }
}

function canKick(s, p) {
  const b = s.ball; if (b.own === p.idx) return true;
  return b.own < 0 && p.st === 0 && p.cool <= 0 && b.y < 1.7 && Math.hypot(b.x - p.x, b.z - p.z) < 1.35;
}
function touch(b, i) { if (b.last !== i) { b.prev = b.last; b.last = i; } }
function release(s, p) { const b = s.ball; b.own = -1; b.age = 0; b.hold = 0; b.press = 0; b.target = -1; p.cool = 0.4; p.kt = 0.3; touch(b, p.idx); }

export function shoot(s, p, i, c) {
  const b = s.ball, d = teamDir(p.team), gx = d * HX;
  const has = Math.hypot(i.mx, i.mz) > 0.2, a = has ? Math.atan2(i.mz, i.mx) : p.fa;
  const toG = Math.atan2(-b.z, gx - b.x), dist = Math.hypot(gx - b.x, b.z);
  const sp = 15.5 + c * 10.5; let ang = a, h = 0.3 + c * 1.6;
  if (Math.abs(angDiff(a, toG)) < 1.25) {
    const gk = s.players[(1 - p.team) * s.size];
    let tz = has && Math.abs(i.mz) > 0.25 ? Math.sign(i.mz) * (GHW - 0.45) : (gk.z > 0 ? -1 : 1) * (GHW - 0.95);
    let near = 9; for (const q of s.players) if (q.team !== p.team && !q.gk) near = Math.min(near, Math.hypot(q.x - p.x, q.z - p.z));
    const err = (0.35 + c * c * 0.7 + (near < 1.5 ? 0.5 : 0)) * (0.5 + dist / 16);
    tz += (rnd(s) + rnd(s) - 1) * err * 1.5; h += (rnd(s) + rnd(s) - 1) * err * 0.6 + (c > 0.93 ? 0.55 : 0);
    ang = Math.atan2(tz - b.z, gx - b.x);
  } else h = 0.6;
  release(s, p); p.fa = ang;
  const t = Math.max(0.12, dist / sp);
  b.vx = Math.cos(ang) * sp; b.vz = Math.sin(ang) * sp; b.vy = clamp((h - b.y + 0.5 * G * t * t) / t, 0, 7.5);
  ev(s, 'kick', { p: p.idx, s: c });
}

export function passTarget(s, p, a, strict) {
  let best = null, bs = 1e9; const b = s.ball;
  for (const q of s.players) {
    if (q.team !== p.team || q === p) continue;
    const dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz); if (d < 1.5) continue;
    const off = Math.abs(angDiff(Math.atan2(dz, dx), a)); if (strict && off > 1.15) continue;
    const sc = off * 9 + d * 0.35 + (q.gk ? 6 : 0) - (q.call > 0 ? 5 : 0); if (sc < bs) { bs = sc; best = q; }
  }
  return best;
}
export function pass(s, p, i, forced) {
  const b = s.ball, has = Math.hypot(i.mx, i.mz) > 0.2, a = has ? Math.atan2(i.mz, i.mx) : p.fa;
  const q = forced || passTarget(s, p, a, true);
  release(s, p);
  if (!q) { b.vx = Math.cos(a) * 12; b.vz = Math.sin(a) * 12; b.vy = 1; ev(s, 'kick', { p: p.idx, s: 0.2 }); return; }
  let dx = q.x - b.x, dz = q.z - b.z, d = Math.hypot(dx, dz), sp = clamp(8 + d * 0.62, 9.5, 16.5);
  const t = d / sp; dx = clamp(q.x + q.vx * t * 0.75, -HX + 1, HX - 1) - b.x; dz = clamp(q.z + q.vz * t * 0.75, -HZ + 1, HZ - 1) - b.z; d = Math.hypot(dx, dz) || 1;
  let blocked = false;
  for (const o of s.players) if (o.team !== p.team) { const u = ((o.x - b.x) * dx + (o.z - b.z) * dz) / d; if (u > 1.5 && u < d - 1 && Math.abs((o.x - b.x) * dz - (o.z - b.z) * dx) / d < 0.9) blocked = true; }
  b.vy = 0;
  if (d > 7 && (blocked || d > 18)) { sp = clamp(d * 0.75, 9, 15); b.vy = (G * d) / sp / 2 * 0.92; }
  b.vx = (dx / d) * sp; b.vz = (dz / d) * sp; b.target = q.idx; p.fa = Math.atan2(dz, dx);
  ev(s, 'kick', { p: p.idx, s: 0.15 });
}

function take(s, p) {
  const b = s.ball; b.own = p.idx; b.press = 0; b.target = -1; b.hold = 0; b.vx = b.vy = b.vz = 0; touch(b, p.idx); p.ai.t = 0;
  ev(s, p.gk ? 'save' : 'trap', { p: p.idx });
}
export const inBox = (p) => Math.abs(p.x + teamDir(p.team) * HX) < 5.5 && Math.abs(p.z) < 5.5;

// Top sürme noktası: istemci kendi oyuncusunda da kullanır.
export function dribblePoint(p, out) {
  const r = p.gk ? 0.42 : 0.66; out.x = p.x + Math.cos(p.fa) * r; out.z = p.z + Math.sin(p.fa) * r; out.y = p.gk ? 1.05 : BR; return out;
}
const tmp = {};

function ballStep(s, dt) {
  const b = s.ball, P = s.players;
  if (b.own >= 0) {
    const o = P[b.own]; dribblePoint(o, tmp); const k = 1 - Math.exp(-20 * dt), px = b.x, pz = b.z;
    b.x += (tmp.x - b.x) * k; b.y += (tmp.y - b.y) * k; b.z += (tmp.z - b.z) * k;
    b.x = clamp(b.x, -HX + BR, HX - BR); b.z = clamp(b.z, -HZ + BR, HZ - BR);
    b.vx = (b.x - px) / dt; b.vz = (b.z - pz) / dt; b.vy = 0; b.hold += dt;
    if (o.gk || s.phase !== PH.PLAY) return;
    let pressed = false;
    for (const q of P) {
      if (q.team === o.team || q.gk) continue;
      const d = Math.hypot(q.x - b.x, q.z - b.z);
      if (q.st === ST.SLIDE && d < 1) {
        const a = Math.atan2(q.vz, q.vx) + (rnd(s) - 0.5) * 0.9;
        b.own = -1; b.age = 0; b.vx = Math.cos(a) * 6.5; b.vz = Math.sin(a) * 6.5; b.vy = 1.2; touch(b, q.idx);
        o.cool = 0.7; if (o.st === 0) { o.st = ST.DOWN; o.stT = 0.5; } q.cool = 0.25; ev(s, 'tackle', { p: q.idx }); return;
      }
      if (q.st === 0 && q.cool <= 0 && d < 0.68) { pressed = true; b.press += dt; if (b.press > 0.42) { o.cool = 0.55; take(s, q); return; } }
    }
    if (!pressed) b.press = Math.max(0, b.press - dt * 0.5);
    return;
  }
  for (let n = 0; n < 3; n++) physics(s, dt / 3);
  if (s.phase !== PH.PLAY) return;
  let best = null, bd = 1e9; const sp = Math.hypot(b.vx, b.vz);
  for (const p of P) {
    if (p.cool > 0 || p.st === ST.DOWN) continue;
    const d = Math.hypot(p.x - b.x, p.z - b.z);
    const gk = p.gk && inBox(p), r = gk ? (p.st === ST.DIVE ? 0.95 : 0.8) : p.st === ST.SLIDE ? 0.95 : 0.8;
    if (d < r && b.y < (gk ? 2.2 : 1.9) && d < bd) { bd = d; best = p; }
  }
  if (!best) return;
  const p = best;
  if (p.gk && inBox(p)) {
    if (sp > 19 && rnd(s) < 0.6) { // yumrukla
      touch(b, p.idx); p.cool = 0.35; b.age = 0; b.target = -1; b.vx = teamDir(p.team) * (5 + rnd(s) * 5); b.vz = (Math.sign(b.z - p.z) || 1) * (4 + rnd(s) * 5); b.vy = 2.5 + rnd(s) * 2; ev(s, 'punch', { p: p.idx });
    } else take(s, p);
  } else if (p.st === ST.SLIDE) { touch(b, p.idx); p.cool = 0.4; b.age = 0; b.target = -1; b.vx = p.vx * 0.9; b.vz = p.vz * 0.9; b.vy = 1; ev(s, 'tackle', { p: p.idx }); }
  else if (b.y > 1.05 || sp > 17.5) { // göğüs / vücuttan sekme
    touch(b, p.idx); p.cool = 0.12; b.vx *= sp > 17.5 ? -0.25 : 0.3; b.vz *= sp > 17.5 ? 0.5 : 0.3; b.vy = Math.min(b.vy, 0.5); ev(s, 'trap', { p: p.idx });
  } else take(s, p);
}

function physics(s, dt) {
  const b = s.ball;
  b.vy -= G * dt; b.x += b.vx * dt; b.y += b.vy * dt; b.z += b.vz * dt;
  if (b.y < BR) {
    b.y = BR; if (b.vy < -1.6) { if (b.vy < -4) ev(s, 'bounce'); b.vy *= -0.55; b.vx *= 0.86; b.vz *= 0.86; } else b.vy = 0;
  }
  const v = Math.hypot(b.vx, b.vz), nv = b.y <= BR + 0.01 ? Math.max(0, v * Math.exp(-0.5 * dt) - 1.3 * dt) : v * Math.exp(-0.12 * dt);
  if (v > 0) { b.vx *= nv / v; b.vz *= nv / v; }
  if (b.y > CEIL) { b.y = CEIL; b.vy = -Math.abs(b.vy) * 0.3; }
  if (Math.abs(b.z) > HZ - BR) { b.z = Math.sign(b.z) * (HZ - BR); if (Math.abs(b.vz) > 5) ev(s, 'wall'); b.vz *= -0.6; }
  const sx = Math.sign(b.x) || 1, ax = Math.abs(b.x);
  if (ax < HX - 1) return;
  if (s.phase === PH.GOAL && ax > HX - BR && Math.abs(b.z) < GHW + 0.3) { // ağın içi
    if (ax > HX + GD - BR) { b.x = sx * (HX + GD - BR); b.vx *= -0.12; b.vz *= 0.4; }
    if (Math.abs(b.z) > GHW - BR) { b.z = Math.sign(b.z) * (GHW - BR); b.vz *= -0.15; }
    if (b.y > GH - BR) { b.y = GH - BR; b.vy = -0.5; }
    if (ax < HX + BR && sx * b.vx < 0) b.vx = 0;
    return;
  }
  // direkler ve üst direk
  const R = BR + POST;
  for (const pz of [-GHW, GHW]) {
    const dx = b.x - sx * HX, dz = b.z - pz, d = Math.hypot(dx, dz);
    if (b.y < GH && d < R && d > 1e-5) { const nx = dx / d, nz = dz / d, vn = b.vx * nx + b.vz * nz; if (vn < 0) { b.vx -= 1.65 * vn * nx; b.vz -= 1.65 * vn * nz; b.x = sx * HX + nx * R; b.z = pz + nz * R; ev(s, 'post'); } }
  }
  if (Math.abs(b.z) < GHW) {
    const dx = b.x - sx * HX, dy = b.y - GH, d = Math.hypot(dx, dy);
    if (d < R && d > 1e-5) { const nx = dx / d, ny = dy / d, vn = b.vx * nx + b.vy * ny; if (vn < 0) { b.vx -= 1.65 * vn * nx; b.vy -= 1.65 * vn * ny; b.x = sx * HX + nx * R; b.y = GH + ny * R; ev(s, 'post'); } }
  }
  const mouth = Math.abs(b.z) < GHW && b.y < GH;
  if (mouth) { if (Math.abs(b.x) > HX + BR && s.phase === PH.PLAY) goal(s, sx > 0 ? 0 : 1); }
  else if (Math.abs(b.x) > HX - BR) { b.x = sx * (HX - BR); if (Math.abs(b.vx) > 5) ev(s, 'wall'); b.vx *= -0.55; }
}

function goal(s, team) {
  const b = s.ball; s.score[team]++; s.phase = PH.GOAL; s.phT = 4; s.kickTeam = 1 - team; b.target = -1;
  // Kalecinin son dokunuşu golcüyü değiştirmesin
  let sc = b.last; if (sc >= 0 && s.players[sc].team !== team && b.prev >= 0 && s.players[b.prev].team === team && b.age < 1.5) sc = b.prev;
  const own = sc >= 0 && s.players[sc].team !== team;
  ev(s, 'goal', { t: team, p: sc, own, v: Math.round(Math.hypot(b.vx, b.vz) * 3.6), m: Math.round(s.clock), gold: s.gold });
}
