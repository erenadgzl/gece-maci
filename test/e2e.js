// Gerçek tarayıcı + gerçek PeerJS sinyal sunucusu ile uçtan uca test. node test/e2e.js [url] [senaryo]
import { chromium } from 'playwright-core'; import { mkdirSync } from 'node:fs'; mkdirSync('test/shots', { recursive: true });
const url = process.argv[2] || 'http://localhost:4179/', only = process.argv[3];
const b = await chromium.launch({ channel: 'chrome', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist'] }); let bad = 0; const logs = [];
const ok = (c, m, x = '') => { console.log(c ? 'ok  ' : 'FAIL', m, x); if (!c) bad++; };
const open = async (n, u = url, o = {}) => { const c = await b.newContext({ locale: 'tr-TR', viewport: { width: 960, height: 540 }, ...o }), p = await c.newPage(); p.on('console', (m) => ['error', 'warning'].includes(m.type()) && logs.push(`${n}: ${m.text()}`)); p.on('pageerror', (e) => logs.push(`${n} PAGEERR: ${e.stack}`)); await p.addInitScript((n) => { localStorage.gm_name ||= n; }, n); await p.goto(u); await p.waitForFunction(() => window.__gm); p.n = n; return p; };
const wait = (p, f, a, t = 25000) => p.waitForFunction(f, a, { timeout: t }).then(() => true, () => false);
const st = (p) => p.evaluate(() => { const r = __gm.room, v = __gm.v; return r && { role: r.role, my: r.myIdx, code: r.L.code, mem: r.L.members.map((m) => m.name + (m.away ? '?' : '')), inM: r.L.inMatch, score: v?.score, phase: v?.phase, clock: v?.clock, ball: v && [v.ball.x, v.ball.z], pl: v?.players.map((q) => [q.x, q.z]), ping: r.link?.ping, msg: document.querySelector('#msg').textContent }; });
const makeRoom = async (n) => { const h = await open(n); await h.click('#create'); await h.waitForSelector('#lobby:not([hidden])', { timeout: 20000 }); return [h, await h.textContent('#lcode')]; };
const forceGoal = (h) => h.evaluate(() => { const s = __gm.room.sim; s.players.forEach((p) => { p.z = 11; }); Object.assign(s.ball, { own: -1, x: 20, y: 0.5, z: 0, vx: 20, vy: 0, vz: 0 }); });

const S = {
  async ozel() {
    const [h, code] = await makeRoom('Ayse'); ok(/^[A-Z0-9]{5}$/.test(code), 'oda kodu', code); const g = await open('Burak', url + '#' + code, { viewport: { width: 844, height: 390 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 });
    ok(await wait(g, () => __gm.room?.role === 'client'), 'linkle katılma'); await h.waitForTimeout(600); await h.screenshot({ path: 'test/shots/e2e-lobby.png' });
    let a = await st(h), c = await st(g); ok(a.mem.join() === 'Ayse,Burak' && a.mem.join() === c.mem.join(), 'iki listede aynı oyuncular'); const was = c.my; await g.tap('#swap'); await h.waitForTimeout(500); ok((await st(g)).my !== was, 'takım değiştirme'); await g.tap('#swap'); await h.waitForTimeout(300);
    await h.click('#start'); ok(await wait(g, () => __gm.v?.phase === 1), 'maç istemcide başladı'); a = await st(h); c = await st(g);
    await h.evaluate(() => { __gm.room.sim.players.forEach((p, i) => { if (!__gm.room.sim.human[i]) p.z = p.z; }); });
    await h.keyboard.down('ArrowUp'); const cdp = await g.context().newCDPSession(g); const T = (type, pts) => cdp.send('Input.dispatchTouchEvent', { type, touchPoints: pts }); await T('touchStart', [{ x: 150, y: 250, id: 1 }]); await T('touchMove', [{ x: 150, y: 310, id: 1 }]);
    await h.waitForTimeout(900); await g.screenshot({ path: 'test/shots/e2e-touch.png' }); await h.keyboard.up('ArrowUp'); await T('touchEnd', []); await h.waitForTimeout(700); const a2 = await st(h), c2 = await st(g);
    const mv = (x, y, i) => Math.hypot(x.pl[i][0] - y.pl[i][0], x.pl[i][1] - y.pl[i][1]); ok(mv(a, a2, a.my) > 1.5, 'oda sahibi hareket etti (klavye)', mv(a, a2, a.my).toFixed(1)); ok(mv(a, a2, c.my) > 1.5, 'misafir hareket etti (dokunmatik, sahibin ekranında)', mv(a, a2, c.my).toFixed(1));
    ok(mv(a2, c2, c.my) < 1 && mv(a2, c2, a.my) < 1, 'konumlar iki ekranda aynı', `${mv(a2, c2, a.my).toFixed(2)} / ${mv(a2, c2, c.my).toFixed(2)} m, ping ${c2.ping?.toFixed(0)} ms`);
    // misafir şutu: topu ona ver, düğmeye bas-bırak
    await h.evaluate((i) => { const s = __gm.room.sim, p = s.players[i]; s.players.forEach((q) => { if (q !== p) { q.x = -q.x * 0.2 - 8; } }); s.ball.own = i; }, c.my); await T('touchStart', [{ x: 770, y: 320, id: 2 }]); await g.waitForTimeout(260); await T('touchEnd', []);
    ok(await wait(g, () => Math.hypot(__gm.v.ball.vx, __gm.v.ball.vz) > 12, null, 2500), 'misafir şut çekti');
    if ((await st(h)).phase !== 1) await wait(h, () => __gm.v.phase === 1); const s0 = (await st(h)).score[0]; await forceGoal(h); ok(await wait(h, (s) => __gm.v.score[0] === s + 1, s0, 4000) && await wait(g, (s) => __gm.v.score[0] === s + 1, s0, 2000), 'gol iki tarafta yazıldı'); await g.waitForTimeout(350); await g.screenshot({ path: 'test/shots/e2e-goal.png' });
    const d = await Promise.all([st(h), st(g)]); ok(Math.abs(d[0].clock - d[1].clock) < 0.3 && Math.hypot(d[0].ball[0] - d[1].ball[0], d[0].ball[1] - d[1].ball[1]) < 3, 'saat ve top eşit');
    await wait(h, () => __gm.v.phase === 1); await h.evaluate(() => { __gm.room.sim.score = [3, 1]; __gm.room.sim.clock = 0.2; }); ok(await wait(g, () => !document.querySelector('#end').hidden, null, 9000), 'bitiş ekranı misafirde'); await wait(h, () => !document.querySelector('#end').hidden); await g.tap('#again'); await h.waitForTimeout(400); await h.screenshot({ path: 'test/shots/e2e-end.png' }); ok((await h.textContent('#einfo')).includes('Burak'), 'rövanş isteği görünüyor'); await h.click('#again');
    ok(await wait(g, () => __gm.v?.score.join() === '0,0' && document.querySelector('#end').hidden && __gm.v.phase <= 1), 'rövanş başladı'); await wait(h, () => __gm.v.phase === 1); await g.context().close(); ok(await wait(h, () => __gm.room.L.members.length === 1 && __gm.room.sim.human.filter(Boolean).length === 1, null, 12000), 'misafir ayrıldı, bot girdi');
    const g2 = await open('Cem', url + '#' + code); ok(await wait(g2, () => __gm.room?.role === 'client' && __gm.v?.phase === 1), 'maç sürerken katılma'); await h.evaluate(() => document.querySelector('#hleave').click()); await g2.waitForTimeout(500);
  },
  async devir() {
    const [h, code] = await makeRoom('Ev'); const a = await open('Varis', url + '#' + code); await wait(a, () => __gm.room?.role === 'client'); const c = await open('Ucuncu', url + '#' + code); await wait(c, () => __gm.room?.role === 'client'); await h.click('#start'); await wait(c, () => __gm.v?.phase === 1); await h.evaluate(() => { __gm.room.sim.score = [2, 1]; }); await h.waitForTimeout(500); const t0 = Date.now(); await h.close({ runBeforeUnload: false });
    ok(await wait(a, () => __gm.room?.role === 'host'), 'sıradaki oyuncu odayı devraldı', `${Date.now() - t0} ms`); ok(await wait(c, () => __gm.room?.role === 'client' && __gm.room.L.epoch === 1 && __gm.v), 'üçüncü oyuncu yeni sahibe bağlandı', `${Date.now() - t0} ms`); await a.waitForTimeout(1500);
    const [x, y] = [await st(a), await st(c)]; ok(x.score.join() === '2,1' && y.score.join() === '2,1' && x.mem.join() === 'Varis,Ucuncu', 'skor ve kadro korundu', x.score + ' ' + x.mem); const k = (await st(c)).clock; await c.waitForTimeout(1500); ok((await st(c)).clock < k || (await st(c)).phase !== 1, 'saat akıyor'); const d = await open('Gec', url + '#' + code); ok(await wait(d, () => __gm.room?.role === 'client'), 'eski linkle yeni oyuncu girebiliyor');
  },
  async hizli() {
    const a = await open('Hizli1'); await a.click('#quick'); ok(await wait(a, () => __gm.room?.role && __gm.v?.phase <= 1), 'hızlı maç oda açtı'); const c = await open('Hizli2'); await c.click('#quick'); ok(await wait(c, () => __gm.room?.role === 'client'), 'ikinci oyuncu aynı odaya girdi'); ok((await st(a)).code === (await st(c)).code && (await st(a)).mem.length > 1, 'aynı oda', JSON.stringify((await st(a)).mem));
    const e = await open('Yanlis'); await e.fill('#code', 'ZZZZ9'); await e.click('#joinf button'); ok(await wait(e, () => document.querySelector('#msg').textContent.length > 5), 'olmayan oda hatası', await e.textContent('#msg')); await Promise.all([a, c].map((p) => p.evaluate(() => document.querySelector('#hleave').click()))); await a.waitForTimeout(500);
  },
  async gecikme() { // yaklaşık 130 ms gidiş dönüş + 30 ms dalgalanma + %3 kayıp
    const lag = () => { const o = RTCDataChannel.prototype.send; RTCDataChannel.prototype.send = function (d) { const fast = this.label === 'rt'; if (fast && Math.random() < 0.03) return; if (d instanceof ArrayBuffer) d = d.slice(0); setTimeout(() => { if (this.readyState === 'open') o.call(this, d); }, 50 + (fast ? Math.random() * 30 : 15)); }; };
    const [h, code] = await makeRoom('LagEv'); await h.evaluate(lag); const g = await open('LagMisafir', url + '#' + code); await wait(g, () => __gm.room?.role === 'client'); await g.evaluate(lag); await h.click('#start'); await wait(g, () => __gm.v?.phase === 1); await g.waitForTimeout(1200);
    await g.evaluate(() => { window.S = []; const f = () => { const v = __gm.v, p = v.players[v.my]; S.push([performance.now(), p.x, p.z, v.ball.x, v.ball.z, v.phase, p.st, v.ball.own === v.my ? 1 : 0]); requestAnimationFrame(f); }; f(); });
    for (const k of ['ArrowRight', 'ArrowUp', 'ArrowLeft', 'ArrowDown', 'ArrowRight']) {
      if (k === 'ArrowLeft') await h.evaluate((i) => { const s = __gm.room.sim, p = s.players[i]; s.ball.own = i; s.players.forEach((q) => { if (q.team !== p.team) q.cool = 3; }); }, (await st(g)).my);
      await g.keyboard.down(k); await g.waitForTimeout(800); if (k === 'ArrowDown') { await g.keyboard.down('Space'); await g.waitForTimeout(250); await g.keyboard.up('Space'); await g.waitForTimeout(300); } await g.keyboard.up(k);
    }
    const r = await g.evaluate(() => { let jump = 0, mx = 0, bx = 0, n = 0, own = 0, path = 0; for (let i = 2; i < S.length; i++) { const a = S[i - 1], b = S[i], dt = (b[0] - a[0]) / 1000; if (a[5] !== 1 || b[5] !== 1 || dt <= 0 || dt > 0.05) continue; n++; own += b[7]; const v = Math.hypot(b[1] - a[1], b[2] - a[2]); path += v; if (v > 12 * Math.max(dt, 0.008) + 0.05) jump++; mx = Math.max(mx, v); bx = Math.max(bx, Math.hypot(b[3] - a[3], b[4] - a[4])); } return { kare: n, topBende: own, yol: +path.toFixed(1), sicrama: jump, enBuyukOyuncuAdimi: +mx.toFixed(2), enBuyukTopAdimi: +bx.toFixed(2), ping: Math.round(__gm.room.link.ping) }; });
    ok(r.ping > 90, 'yapay gecikme devrede', r.ping + ' ms'); ok(r.kare > 150 && r.topBende > 20 && r.sicrama < r.kare * 0.01 && r.enBuyukTopAdimi < 1.5, 'gecikmede akıcı', JSON.stringify(r)); await h.evaluate(() => document.querySelector('#hleave').click());
  },
  async cokme() {
    const [h, code] = await makeRoom('Coken'); const a = await open('Kalan', url + '#' + code); await wait(a, () => __gm.room?.role === 'client'); await h.click('#start'); await wait(a, () => __gm.v?.phase === 1); const t0 = Date.now(); h.goto('chrome://crash').catch(() => {});
    ok(await wait(a, () => __gm.room?.role === 'host' && __gm.room.sim), 'sahip çökünce de maç devralındı', `${Date.now() - t0} ms`);
  },
  async arkaplan() { // oda sahibinin sekmesi gizliyken maç sürmeli
    const [h, code] = await makeRoom('Gizli'); const a = await open('Bakan', url + '#' + code); await wait(a, () => __gm.room?.role === 'client'); await h.click('#start'); await wait(a, () => __gm.v?.phase === 1);
    await h.evaluate(() => { Object.defineProperty(document, 'hidden', { get: () => true }); window.requestAnimationFrame = () => 0; }); await h.waitForTimeout(400); await wait(a, () => __gm.v?.phase === 1); const k = (await st(a)).clock; await a.waitForTimeout(2000); const k2 = (await st(a)).clock; ok(k - k2 > 1.5 && k - k2 < 2.6, 'arka plandaki sahip maçı yürütüyor', (k - k2).toFixed(2) + ' sn / 2 sn');
  },
  async turn() {
    const p = await open('Turn'); const r = await p.evaluate(async () => { const o = {}; for (const [k, s] of Object.entries({ peerjs: { urls: ['turn:eu-0.turn.peerjs.com:3478', 'turn:us-0.turn.peerjs.com:3478'], username: 'peerjs', credential: 'peerjsp' }, stun: { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] } })) { const pc = new RTCPeerConnection({ iceServers: [s] }), t = new Set(); pc.onicecandidate = (e) => e.candidate && t.add(e.candidate.type); pc.createDataChannel('x'); await pc.setLocalDescription(); await new Promise((z) => setTimeout(z, 5000)); o[k] = [...t].join(); pc.close(); } return o; }); console.log('ICE adayları', JSON.stringify(r));
  },
};
if (only && !S[only]) { console.log('böyle bir senaryo yok:', only); process.exit(2); }
await Promise.all(Object.entries(S).filter(([k]) => !only || only === k).map(([k, f]) => f().catch((e) => ok(false, k + ' çöktü', e.message.slice(0, 300)))));
console.log('konsol uyarı/hata:', logs.length ? '\n' + [...new Set(logs)].join('\n') : 'yok'); await b.close(); console.log(bad ? `${bad} BAŞARISIZ` : 'HEPSİ GEÇTİ'); process.exit(bad ? 1 : 0);
