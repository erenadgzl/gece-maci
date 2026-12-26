// Bot kararları. Botlar insanlarla aynı girdi yapısını üretir; hile yok, yalnızca zorluk ayarı var.
import { HX, HZ, GHW, B, angDiff, clamp, teamDir, homePos, rnd, pass, passTarget } from './sim.js';

const LV = [
  { sp: 0.8, think: 0.34, react: 0.36, tackle: 0.004, shot: 11, spr: 0.25 },
  { sp: 0.93, think: 0.2, react: 0.29, tackle: 0.008, shot: 14, spr: 0.6 },
  { sp: 1, think: 0.12, react: 0.23, tackle: 0.014, shot: 16, spr: 0.9 },
];
const D = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);

function go(p, x, z, mag, b = 0, stop = 0.35) {
  const dx = x - p.x, dz = z - p.z, d = Math.hypot(dx, dz);
  if (d < stop) return { mx: 0, mz: 0, b };
  const m = mag * Math.min(1, d / 1.2); return { mx: (dx / d) * m, mz: (dz / d) * m, b };
}

// Topa en erken varılacak nokta
export function intercept(s, p, sp = 6) {
  const b = s.ball; let x = b.x, z = b.z, vx = b.vx, vz = b.vz;
  if (b.own >= 0) { const o = s.players[b.own]; const t = Math.min(0.5, D(p, b) / 9); return { x: b.x + o.vx * t, z: b.z + o.vz * t, t: D(p, b) / sp }; }
  for (let t = 0; t < 2.4; t += 0.12) {
    if (Math.hypot(x - p.x, z - p.z) < sp * t + 0.6) return { x, z, t };
    x += vx * 0.12; z += vz * 0.12; vx *= 0.93; vz *= 0.93;
    if (Math.abs(x) > HX - 0.3) { x = Math.sign(x) * (HX - 0.3); vx *= -0.55; } if (Math.abs(z) > HZ - 0.3) { z = Math.sign(z) * (HZ - 0.3); vz *= -0.6; }
  }
  return { x, z, t: 2.4 + Math.hypot(x - p.x, z - p.z) / sp };
}

export function botInput(s, p) {
  const L = LV[s.diff], b = s.ball, dir = teamDir(p.team), a = p.ai;
  if (b.own === p.idx) return withBall(s, p, L, dir);
  a.hold = 0;
  const own = b.own >= 0 ? s.players[b.own] : null;
  const mates = s.players.filter((q) => q.team === p.team && !q.gk);

  if (own && own.team === p.team) { // hücum: boşa çık
    const h = homePos(s, p), wide = h.z || (b.z > 0 ? -5 : 5);
    let x = clamp(own.x + dir * (p.k === 1 ? -5 : 5 + (p.k % 2) * 2.5), -HX + 3, HX - 3.5), z = clamp(wide * 1.05 + Math.sin(s.tick / 130 + p.idx * 2) * 2.4, -HZ + 1.2, HZ - 1.2);
    if (own.gk) { x = h.x; z = h.z * 1.2; }
    for (const q of mates) if (q !== p && Math.abs(q.x - x) < 3 && Math.abs(q.z - z) < 3) z = clamp(z + (p.idx > q.idx ? 3 : -3), -HZ + 1, HZ - 1);
    const far = Math.hypot(x - p.x, z - p.z) > 5; return go(p, x, z, 0.95 * L.sp, far && p.stam > 0.4 && L.spr > 0.5 ? B.SPRINT : 0, 0.6);
  }
  if (own && own.gk) { const h = homePos(s, p); return go(p, h.x, h.z, 0.8 * L.sp, 0, 0.6); }

  // savunma / boştaki top: en hızlı varan basar
  const me = intercept(s, p); let rank = 0;
  for (const q of mates) if (q !== p) { const t = intercept(s, q).t + (s.human[q.idx] ? 0.5 : 0); if (t < me.t || (t === me.t && q.idx < p.idx)) rank++; }
  if (b.target === p.idx) rank = 0;
  if (rank === 0) {
    const d = D(p, b); let bits = 0;
    if (d > 2.5 && p.stam > 0.15 && rnd(s) < L.spr + 0.4) bits |= B.SPRINT;
    if (own && d < 1.9 && d > 0.8 && p.st === 0 && rnd(s) < L.tackle) bits |= B.TACKLE;
    let i = go(p, me.x, me.z, L.sp, bits, 0.05);
    if (own && d < 3) { const gx = -dir * HX; // kaleyle top arasına gir
      const vx = gx - own.x, vz = -own.z, n = Math.hypot(vx, vz) || 1; i = go(p, b.x + (vx / n) * 0.35, b.z + (vz / n) * 0.35, L.sp, bits, 0.05); }
    return i;
  }
  const gx = -dir * HX, h = homePos(s, p);
  if (rank === 1) return go(p, b.x + (gx - b.x) * 0.38, b.z + (0 - b.z) * 0.38, 0.95 * L.sp, D(p, b) > 9 && p.stam > 0.3 ? B.SPRINT : 0, 0.5);
  return go(p, clamp(h.x * 0.55 + b.x * 0.45 - dir * 2, -HX + 3, HX - 3), h.z * 0.7 + b.z * 0.3, 0.9 * L.sp, 0, 0.6);
}

function withBall(s, p, L, dir) {
  const a = p.ai, b = s.ball, gx = dir * HX;
  a.t = (a.t || 0) - 1 / 60; a.age = b.hold;
  const dg = Math.hypot(gx - p.x, p.z);
  if (a.hold > 0) { // şut şarjı
    a.hold -= 1 / 60; const ang = Math.atan2(-p.z, gx - p.x);
    return { mx: Math.cos(ang) * 0.6, mz: a.sz * 0.6, b: a.hold > 0 ? B.SHOOT : 0 };
  }
  let near = null, nd = 1e9; for (const q of s.players) if (q.team !== p.team && !q.gk) { const d = D(p, q); if (d < nd) { nd = d; near = q; } }
  if (a.t <= 0) {
    a.t = L.think;
    let lane = 0; for (const q of s.players) if (q.team !== p.team && !q.gk) { const u = (q.x - p.x) * dir; if (u > 0.4 && u < dg && Math.abs(q.z - (p.z + (0 - p.z) * (u / Math.abs(gx - p.x)))) < 0.8) lane++; }
    const open = Math.abs(p.z) < 3 + Math.abs(gx - p.x) * 0.9;
    if (dg < L.shot && open && b.hold > 0.25 && (lane === 0 || dg < 5) && rnd(s) < (dg < 7 ? 0.85 : 0.4)) {
      a.hold = 0.16 + Math.min(0.42, dg * 0.032) + rnd(s) * 0.12; a.sz = rnd(s) < 0.5 ? 1 : -1; if (rnd(s) < 0.6) a.sz = p.z > 0 ? -1 : 1;
      return { mx: dir * 0.5, mz: 0, b: B.SHOOT };
    }
    // pas seçimi: açık ve ileride olan arkadaş; çağıran insan öncelikli
    let best = null, bs = -1e9;
    for (const q of s.players) {
      if (q.team !== p.team || q === p || q.gk) continue;
      let o = 9, ln = 9; const dx = q.x - p.x, dz = q.z - p.z, d = Math.hypot(dx, dz) || 1;
      for (const r of s.players) if (r.team !== p.team) { o = Math.min(o, D(q, r)); const u = ((r.x - p.x) * dx + (r.z - p.z) * dz) / d; if (u > 0.8 && u < d) ln = Math.min(ln, Math.abs((r.x - p.x) * dz - (r.z - p.z) * dx) / d); }
      const sc = Math.min(o, 5) * 0.7 + Math.min(ln, 2) * 1.5 + (dx * dir) * 0.3 - Math.abs(d - 9) * 0.12 + (s.human[q.idx] ? 1.2 : 0) + (q.call > 0 ? 9 : 0);
      if (sc > bs) { bs = sc; best = q; }
    }
    const want = best && (best.call > 0 || (nd < 1.5 && b.hold > 0.5 && bs > 4.2) || (b.hold > 1.8 && bs > 6));
    if (want && b.hold > 0.2) { pass(s, p, { mx: 0, mz: 0, b: 0 }, best); return { mx: 0, mz: 0, b: 0 }; }
  }
  // kaleye sür, en yakın rakipten kaç
  let ang = Math.atan2(-p.z * (dg < 12 ? 1 : 0.35), gx - dir * 2 - p.x);
  if (near && nd < 3.6) { const da = angDiff(Math.atan2(near.z - p.z, near.x - p.x), ang); if (Math.abs(da) < 1.2) ang -= Math.sign(da || 1) * (1.25 - Math.abs(da) * 0.5) * (1 - nd / 4.5); }
  if (Math.abs(p.z) > HZ - 1.5 && Math.sin(ang) * p.z > 0) ang = dir > 0 ? 0 : Math.PI;
  return { mx: Math.cos(ang) * L.sp, mz: Math.sin(ang) * L.sp, b: p.stam > 0.35 && (nd > 3 || !near) && L.spr > 0.5 ? B.SPRINT : 0 };
}

export function keeperInput(s, p) {
  const L = LV[s.diff], b = s.ball, dir = teamDir(p.team), gx = -dir * HX;
  if (b.own === p.idx) {
    if (b.hold > 0.9) {
      let best = null, bs = -1e9;
      for (const q of s.players) { if (q.team !== p.team || q === p) continue; let o = 9; for (const r of s.players) if (r.team !== p.team) o = Math.min(o, D(q, r)); const sc = o + (q.call > 0 ? 6 : 0) - D(p, q) * 0.12; if (sc > bs) { bs = sc; best = q; } }
      pass(s, p, { mx: dir, mz: 0, b: 0 }, best || passTarget(s, p, p.fa, false));
    }
    return { mx: dir * 0.15, mz: 0, b: 0 };
  }
  const toward = -dir * b.vx; // kaleye doğru hız
  if (b.own < 0 && toward > 6 && b.age > L.react) {
    const t = Math.abs(p.x - b.x) / toward;
    if (t < 1.1) {
      const zc = b.z + b.vz * t, need = zc - p.z;
      if (Math.abs(zc) < GHW + 1) {
        if (Math.abs(need) > 0.65 && t < 0.42 && p.st === 0) return { mx: 0, mz: Math.sign(need), b: B.TACKLE };
        return { mx: 0, mz: clamp(need * 2, -0.8, 0.8), b: 0 };
      }
    }
  }
  // boştaki yakın topa çık
  const db = D(p, b), bx = Math.abs(b.x - gx);
  if (b.own < 0 && bx < 4.5 && Math.abs(b.z) < 4.5 && Math.hypot(b.vx, b.vz) < 9) {
    let o = 9; for (const q of s.players) if (q.team !== p.team) o = Math.min(o, D(q, b)); if (db < o + 0.6) return go(p, b.x, b.z, 1, B.SPRINT, 0.05);
  }
  const out = clamp(2.6 - bx * 0.09, 0.7, 2.2) * (bx < 7 ? 1.15 : 1), ang = Math.atan2(b.z, Math.max(1.5, bx) );
  return go(p, gx + dir * out, clamp(Math.sin(ang) * (out + 1.1), -GHW + 0.4, GHW - 0.4), 0.95, 0, 0.12);
}
