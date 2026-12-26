import test from 'node:test';
import assert from 'node:assert/strict';
import { createSim, step, stepPlayer, newPlayer, PH, B, HX, DT } from '../src/sim.js';
import { encodeSnap, decodeSnap, encodeInputs, decodeInputs, quant } from '../src/protocol.js';
const toPlay = (s) => { while (s.phase === PH.KICKOFF) step(s, []); };

test('gol yazılır, golü yiyen başlar', () => {
  const s = createSim({ seed: 3 }); toPlay(s); s.players.forEach((p) => { p.z = 12; });
  Object.assign(s.ball, { x: HX - 1, y: 0.5, z: 0, vx: 22, vy: 0, vz: 0, own: -1, last: 3 }); for (let i = 0; i < 12; i++) step(s, []);
  assert.deepEqual(s.score, [1, 0]); assert.equal(s.phase, PH.GOAL); for (let i = 0; i < 245; i++) step(s, []); assert.equal(s.phase, PH.KICKOFF); assert.equal(s.kickTeam, 1);
});
test('üstten giden top gol değildir', () => {
  const s = createSim({ seed: 3 }); toPlay(s); s.players.forEach((p) => { p.z = 12; });
  Object.assign(s.ball, { x: HX - 1, y: 3.4, z: 0, vx: 22, vy: 0, vz: 0, own: -1 }); for (let i = 0; i < 12; i++) step(s, []); assert.deepEqual(s.score, [0, 0]);
});
test('beraberlik altın gole, sonra bitişe gider', () => {
  const s = createSim({ minutes: 1 }); toPlay(s); s.clock = 0.01; s.score = [2, 2]; step(s, []); step(s, []); assert.equal(s.gold, true); s.clock = 0.01; step(s, []); step(s, []); assert.equal(s.phase, PH.END);
});
test('insan topu alıp şut çeker', () => {
  const s = createSim({ seed: 9 }); s.human[3] = true; toPlay(s); const p = s.players[3]; Object.assign(s.ball, { own: 3 }); let kicked = false;
  for (let i = 0; i < 40; i++) { step(s, { 3: { mx: 1, mz: 0, b: i < 20 ? B.SHOOT : 0 } }); if (s.events.some((e) => e.e === 'kick' && e.p === 3)) kicked = true; if (s.ball.own === -1) break; }
  assert.ok(kicked); assert.ok(s.ball.vx > 12, `vx ${s.ball.vx}`); assert.ok(p.kt > 0);
});
test('görüntü paketi gidiş dönüş', () => {
  const s = createSim({ seed: 4 }); for (let i = 0; i < 600; i++) step(s, []); const d = decodeSnap(encodeSnap(s, [0, 0, 77]));
  assert.equal(d.tick, s.tick); assert.equal(d.players[2].ack, 77); s.players.forEach((p, i) => { assert.ok(Math.abs(p.x - d.players[i].x) < 0.002); assert.ok(Math.abs(p.fa - d.players[i].fa) < 0.001); });
  assert.equal(decodeSnap(new ArrayBuffer(5)), null); assert.ok(Math.abs(d.clock - s.clock) < 0.03);
});
test('istemci tahmini sunucuyla aynı sonucu verir', () => {
  const a = newPlayer(1, 0, 1), b = newPlayer(1, 0, 1), list = Array.from({ length: 120 }, (_, k) => ({ seq: k + 1, mx: quant(Math.cos(k / 9)), mz: quant(Math.sin(k / 7)), b: k % 50 > 40 ? B.TACKLE : B.SPRINT }));
  list.forEach((i) => stepPlayer(a, i, false, DT)); for (let k = 0; k < 120; k += 6) decodeInputs(encodeInputs(list.slice(k, k + 6))).forEach((i) => stepPlayer(b, i, false, DT));
  assert.ok(Math.hypot(a.x - b.x, a.z - b.z) < 1e-9);
});
