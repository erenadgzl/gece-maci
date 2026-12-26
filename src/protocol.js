// Kompakt ikili paketler. Tür 1: anlık görüntü (oda sahibi -> oyuncu), tür 2: girdiler (oyuncu -> oda sahibi).
export const PROTO = 1;
const P0 = 34, PS = 20;
const c8 = (v) => Math.max(0, Math.min(255, Math.round(v)));
const c16 = (v) => Math.max(-32767, Math.min(32767, Math.round(v)));

export function encodeSnap(s, acks) {
  const d = new DataView(new ArrayBuffer(P0 + s.players.length * PS)), b = s.ball;
  d.setUint8(0, 1); d.setUint8(1, s.players.length); d.setUint32(2, s.tick); d.setUint8(6, s.phase); d.setUint8(7, s.gold ? 1 : 0);
  d.setUint16(8, c16(s.phT * 1000)); d.setUint16(10, c16(s.clock * 50)); d.setUint8(12, s.score[0]); d.setUint8(13, s.score[1]);
  d.setInt8(14, b.own); d.setInt8(15, b.last); d.setInt8(16, s.kickTeam);
  [b.x, b.y, b.z].forEach((v, i) => d.setInt16(18 + i * 2, c16(v * 1000)));
  [b.vx, b.vy, b.vz].forEach((v, i) => d.setInt16(24 + i * 2, c16(v * 500)));
  s.players.forEach((p, i) => {
    const o = P0 + i * PS;
    d.setInt16(o, c16(p.x * 1000)); d.setInt16(o + 2, c16(p.z * 1000)); d.setInt16(o + 4, c16(p.vx * 1000)); d.setInt16(o + 6, c16(p.vz * 1000));
    d.setInt16(o + 8, c16(p.fa * 10000)); d.setUint8(o + 10, p.st); d.setUint8(o + 11, c8(p.stT * 200)); d.setUint8(o + 12, c8(p.stam * 255)); d.setUint8(o + 13, c8(p.charge * 255));
    d.setUint8(o + 14, c8(p.kt * 200)); d.setUint8(o + 15, p.call > 0 ? 1 : 0); d.setUint32(o + 16, acks[i] || 0);
  });
  return d.buffer;
}

export function decodeSnap(buf) {
  const d = new DataView(buf); if (d.byteLength < P0 || d.getUint8(0) !== 1) return null;
  const n = d.getUint8(1); if (n > 10 || d.byteLength !== P0 + n * PS) return null;
  const g = (o, k) => d.getInt16(o) / k;
  const s = {
    tick: d.getUint32(2), phase: d.getUint8(6), gold: !!d.getUint8(7), phT: d.getUint16(8) / 1000, clock: d.getUint16(10) / 50, score: [d.getUint8(12), d.getUint8(13)], kickTeam: d.getInt8(16),
    ball: { own: d.getInt8(14), last: d.getInt8(15), x: g(18, 1000), y: g(20, 1000), z: g(22, 1000), vx: g(24, 500), vy: g(26, 500), vz: g(28, 500) }, players: [],
  };
  for (let i = 0; i < n; i++) {
    const o = P0 + i * PS;
    s.players.push({ x: g(o, 1000), z: g(o + 2, 1000), vx: g(o + 4, 1000), vz: g(o + 6, 1000), fa: g(o + 8, 10000), st: d.getUint8(o + 10), stT: d.getUint8(o + 11) / 200, stam: d.getUint8(o + 12) / 255, charge: d.getUint8(o + 13) / 255, kt: d.getUint8(o + 14) / 200, call: d.getUint8(o + 15), ack: d.getUint32(o + 16) });
  }
  return s;
}

export function encodeInputs(list) {
  const d = new DataView(new ArrayBuffer(6 + list.length * 3)); d.setUint8(0, 2); d.setUint8(1, list.length); d.setUint32(2, list[0].seq);
  list.forEach((i, k) => { d.setInt8(6 + k * 3, Math.round(i.mx * 127)); d.setInt8(7 + k * 3, Math.round(i.mz * 127)); d.setUint8(8 + k * 3, i.b); });
  return d.buffer;
}
export function decodeInputs(buf) {
  const d = new DataView(buf); if (d.byteLength < 6 || d.getUint8(0) !== 2) return [];
  const n = d.getUint8(1), q = d.getUint32(2), out = []; if (d.byteLength !== 6 + n * 3) return [];
  for (let k = 0; k < n; k++) out.push({ seq: q + k, mx: Math.max(-1, d.getInt8(6 + k * 3) / 127), mz: Math.max(-1, d.getInt8(7 + k * 3) / 127), b: d.getUint8(8 + k * 3) & 15 });
  return out;
}
// Tahminin sunucuyla aynı sayıları görmesi için girdiyi baştan nicemle
export const quant = (v) => Math.trunc(Math.max(-1, Math.min(1, v)) * 127) / 127;
