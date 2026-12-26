// Botlar arası maçlarla denge ölçümü. Her takım boyutu ayrı süreçte koşar: node test/balance.js [maç sayısı]
import { fork } from 'node:child_process';
import { createSim, step, PH } from '../src/sim.js';
const [, , NN = '10', SZ] = process.argv, N = +NN;
if (!SZ) for (const z of [3, 4, 5]) fork(process.argv[1], [NN, z]);
else for (const diff of [0, 1, 2]) {
  const size = +SZ; let g = 0, ev = {}, w = [0, 0, 0], stuck = 0, shots = 0, third = 0, pl = 0;
  for (let n = 0; n < N; n++) {
    const s = createSim({ size, diff, minutes: 3, seed: n * 77 + 5 }); let bx = 0, bz = 0, still = 0;
    while (s.phase !== PH.END) {
      step(s, []); for (const e of s.events) { ev[e.e] = (ev[e.e] || 0) + 1; if (e.e === 'kick' && e.s > 0.2) shots++; } s.events.length = 0;
      if (s.phase === PH.PLAY) { pl++; if (Math.abs(s.ball.x) > 10) third++; if (Math.hypot(s.ball.x - bx, s.ball.z - bz) > 0.5) { bx = s.ball.x; bz = s.ball.z; still = 0; } else if (++still === 300) stuck++; }
      if (!Number.isFinite(s.ball.x + s.ball.y + s.ball.z + s.players.reduce((a, p) => a + p.x + p.z, 0))) throw new Error('NaN');
    }
    g += s.score[0] + s.score[1]; w[s.score[0] > s.score[1] ? 0 : s.score[0] < s.score[1] ? 1 : 2]++;
  }
  const a = (k) => ((ev[k] || 0) / N).toFixed(1);
  console.log(`${size}v${size} zorluk ${diff}: gol ${(g / N).toFixed(1)} şut ${(shots / N).toFixed(1)} kurtarış ${a('save')} yumruk ${a('punch')} direk ${a('post')} müdahale ${a('tackle')} vuruş ${a('kick')} kontrol ${a('trap')} ceza bölgesi% ${(100 * third / pl).toFixed(0)} galibiyet ${w} takılma ${stuck}`);
}
