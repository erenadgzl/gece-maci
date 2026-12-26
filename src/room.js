// Oda: çevrimdışı, oda sahibi (yetkili simülasyon) ve istemci (tahmin + ara değerleme) rolleri.
import { createSim, step, stepPlayer, dribblePoint, newPlayer, angDiff, clamp, DT, PH, ST } from './sim.js';
import { PROTO, encodeSnap, decodeSnap, encodeInputs, decodeInputs, quant } from './protocol.js';
import { openPeer, Link, joinAny, roomId, newCode } from './net.js';

const DELAY = 0.085, TIMEOUT = 7000, RETURN_MS = 20000, REMATCH = 12;
const cleanName = (n) => (typeof n === 'string' ? n.replace(/[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202e\u2066-\u2069<>]/g, '').trim().slice(0, 14) : '') || 'Oyuncu';
const rid = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (v) => v.toString(16).padStart(2, '0')).join('');
const lerp = (a, b, k) => a + (b - a) * k;

export class Room {
  constructor(cb) {
    this.cb = cb; this.role = null; this.pid = rid(); this.name = 'Oyuncu'; this.links = new Map(); this.closed = false;
    this.L = { code: '', epoch: 0, pub: false, inMatch: false, size: 4, minutes: 3, diff: 1, members: [], votes: [], goals: [], matchNo: 0 };
    this.input = { mx: 0, mz: 0, b: 0 }; this.hist = []; this.seq = 1; this.snaps = []; this.acc = 0; this.lastT = 0; this.alpha = 0; this.pingAt = 0; this.err = { x: 0, z: 0 }; this.berr = { x: 0, y: 0, z: 0 };
  }
  get online() { return !!this.peer; }
  get me() { return this.L.members.find((m) => m.pid === this.pid); }
  idx(m) { return m.team * this.L.size + m.slot; }
  get myIdx() { const m = this.me; return m ? this.idx(m) : -1; }
  get cap() { return 2 * (this.L.size - 1); }

  // ---- kurulum ----
  offline(name, set) { this.name = cleanName(name); Object.assign(this.L, set); this.role = 'host'; this.addMember(this.pid, this.name); this.startMatch(); }
  async create(name, set) {
    this.name = cleanName(name); Object.assign(this.L, set);
    for (let k = 0; ; k++) { this.L.code = newCode(); try { this.usePeer(await openPeer(roomId(this.L.code))); break; } catch (e) { if (e.type !== 'unavailable-id' || k > 3) throw e; } }
    this.beHost(); this.addMember(this.pid, this.name); this.sync();
  }
  async join(name, code) {
    this.name = cleanName(name); this.usePeer(await openPeer());
    try { await this.connect([0, 1, 2, 3].map((e) => roomId(code, e)), 14000); } catch (e) { this.dropPeer(); throw e; }
  }
  async quick(name) {
    this.name = cleanName(name); const rooms = [1, 2, 3, 4, 5]; this.usePeer(await openPeer());
    try { return await this.connect(rooms.map((n) => roomId('PUB' + n)), 3800); } catch { /* açık oda yok: biz açalım */ }
    this.dropPeer();
    for (const n of rooms) {
      if (this.closed) return;
      try { this.usePeer(await openPeer(roomId('PUB' + n))); } catch (e) {
        if (e.type !== 'unavailable-id') throw e;
        this.usePeer(await openPeer()); try { return await this.connect([roomId('PUB' + n)], 6000); } catch { this.dropPeer(); continue; }
      }
      Object.assign(this.L, { code: 'PUB' + n, pub: true, size: 4, minutes: 3, diff: 1 });
      this.beHost(); this.addMember(this.pid, this.name); this.startMatch(); return;
    }
    throw Object.assign(new Error('full'), { type: 'full' });
  }
  usePeer(p) { if (this.closed) { p.destroy(); throw Object.assign(new Error('cancel'), { type: 'cancel' }); } this.peer = p; }
  dropPeer() { this.peer?.destroy(); this.peer = null; }

  async connect(ids, timeout) {
    const { link, welcome } = await joinAny(this.peer, ids, { t: 'hi', v: PROTO, pid: this.pid, name: this.name }, timeout);
    if (this.closed) { link.close(); return; }
    this.role = 'client'; this.link = link; this.pid = welcome.pid; this.snaps = []; this.hist = []; this.off = undefined; this.me2 = null;
    link.onMsg = (m) => this.fromHost(m); link.onRt = (b) => this.onSnap(b); link.onClose = () => this.hostLost();
    this.setLobby(welcome.L); this.cb.net('ok');
  }

  // ---- oda sahibi ----
  beHost() {
    this.role = 'host'; this.link = null;
    this.peer.on('connection', (c) => {
      const t = setTimeout(() => c.close(), 15000);
      c.on('open', () => { clearTimeout(t); const l = new Link(c); l.onMsg = (m) => (l.pid ? this.fromClient(l, m) : m.t === 'hi' && this.hello(l, m)); });
    });
  }
  hello(l, m) {
    if (m.v !== PROTO) { l.send({ t: 'no', why: 'ver' }); return setTimeout(() => l.close(), 500); }
    let pid = typeof m.pid === 'string' && /^[0-9a-f]{16}$/.test(m.pid) ? m.pid : rid();
    const cur = this.links.get(pid);
    if (pid === this.pid || (cur && performance.now() - cur.last < 3500)) pid = rid(); else if (cur) { cur.onClose = () => {}; cur.close(); }
    let mem = this.L.members.find((x) => x.pid === pid);
    if (!mem) { mem = this.addMember(pid, cleanName(m.name)); if (!mem) { l.send({ t: 'no', why: 'full' }); return setTimeout(() => l.close(), 500); } this.cb.event({ e: 'join', n: mem.name }); this.cast({ t: 'ev', d: { e: 'join', n: mem.name } }); }
    delete mem.away; l.pid = pid; l.q = []; l.ack = 0; l.cur = { mx: 0, mz: 0, b: 0 }; this.links.set(pid, l);
    l.onRt = (b) => { for (const i of decodeInputs(b)) if (i.seq > l.ack && (!l.q.length || i.seq > l.q[l.q.length - 1].seq)) l.q.push(i); if (l.q.length > 40) l.q.splice(0, l.q.length - 6); };
    l.onClose = () => this.dropMember(pid);
    l.send({ t: 'ok', pid, L: this.L }); this.humans(); this.sync();
  }
  addMember(pid, name) {
    const L = this.L; if (L.members.length >= this.cap) return null;
    const n = [0, 1].map((t) => L.members.filter((m) => m.team === t).length), team = n[1] < n[0] ? 1 : 0;
    const m = { pid, name, team, slot: this.freeSlot(team), ping: 0 }; L.members.push(m); return m;
  }
  freeSlot(team) { for (let k = this.L.size - 1; k > 0; k--) if (!this.L.members.some((m) => m.team === team && m.slot === k)) return k; return 0; }
  dropMember(pid) {
    const l = this.links.get(pid), m = this.L.members.find((x) => x.pid === pid); this.links.delete(pid); if (l && !l.closed) { l.onClose = () => {}; l.close(); }
    if (!m) return; this.L.members = this.L.members.filter((x) => x !== m); this.L.votes = this.L.votes.filter((v) => v !== pid);
    const e = { e: 'left', n: m.name }; this.cb.event(e); this.cast({ t: 'ev', d: e }); this.humans(); this.sync(); this.checkVotes();
  }
  fromClient(l, m) {
    if (m.t === 'p') l.send({ t: 'q', s: m.s }); else if (m.t === 'q') this.pong(l, m, this.L.members.find((x) => x.pid === l.pid));
    else if (m.t === 'team') this.swapTeam(l.pid); else if (m.t === 're') this.vote(l.pid); else if (m.t === 'bye') this.dropMember(l.pid);
  }
  pong(l, m, mem) { const r = performance.now() - m.s; if (r >= 0 && r < 10000) { l.ping = l.ping ? lerp(l.ping, r, 0.4) : r; if (mem) mem.ping = Math.round(l.ping); } }
  swapTeam(pid) {
    if (this.role === 'client') return this.link.send({ t: 'team' });
    const m = this.L.members.find((x) => x.pid === pid); if (!m || this.L.inMatch) return;
    const k = this.freeSlot(1 - m.team); if (!k) return; m.team = 1 - m.team; m.slot = k; this.sync();
  }
  setOptions(o) {
    if (this.role !== 'host' || this.L.inMatch) return; const L = this.L;
    if (o.size && L.members.length > 2 * (o.size - 1)) return this.cb.lobby(L);
    Object.assign(L, o);
    if (o.size) { const old = L.members; L.members = []; for (const m of old) { let k = 0; L.members.push(m); m.slot = 0; k = this.freeSlot(m.team); if (!k) { m.team = 1 - m.team; k = this.freeSlot(m.team); } m.slot = k; } }
    this.sync();
  }
  vote(pid) {
    if (this.role === 'client') return this.link.send({ t: 're' });
    if (this.L.inMatch && this.sim?.phase !== PH.END) return;
    if (pid === this.pid) return this.startMatch();
    if (!this.L.votes.includes(pid)) this.L.votes.push(pid); this.sync(); this.checkVotes();
  }
  checkVotes() { const L = this.L; if (this.sim?.phase === PH.END && L.votes.length && L.members.every((m) => m.pid === this.pid || L.votes.includes(m.pid)) && L.pub) this.startMatch(); }
  startMatch() {
    if (this.role !== 'host') return; const L = this.L;
    this.sim = createSim({ size: L.size, minutes: L.minutes, diff: L.diff, seed: (Math.random() * 2 ** 31) | 0 });
    L.inMatch = true; L.votes = []; L.goals = []; L.matchNo++; this.endAt = 0; this.humans(); this.prev = null;
    // başlama vuruşunu insana ver
    this.sim.players.forEach((p) => { p.ai = {}; }); this.sync(); this.cb.match();
  }
  toLobby() { if (this.role !== 'host') return; this.L.inMatch = false; this.L.votes = []; this.sim = null; this.sync(); }
  humans() { if (!this.sim) return; this.sim.human.fill(false); for (const m of this.L.members) if (!m.away) this.sim.human[this.idx(m)] = true; }
  sync() { this.cast({ t: 'L', L: this.L }); this.cb.lobby(this.L); }
  cast(m) { for (const l of this.links.values()) l.send(m); }

  hostTick() {
    const s = this.sim, inputs = []; if (!s) return;
    const my = this.myIdx; if (my >= 0) inputs[my] = this.input;
    const acks = [];
    for (const l of this.links.values()) {
      const m = this.L.members.find((x) => x.pid === l.pid); if (!m) continue;
      if (l.q.length > 7) l.q.shift(); const i = l.q.shift(); if (i) { l.cur = i; l.ack = i.seq; l.miss = 0; } else if (++l.miss > 30) l.cur = { mx: 0, mz: 0, b: 0 };
      inputs[this.idx(m)] = l.cur; acks[this.idx(m)] = l.ack;
    }
    this.prev = this.copy(s); step(s, inputs);
    if (s.events.length) { for (const e of s.events) this.gameEvent(e); s.events = []; }
    if (this.links.size && s.tick % 2 === 0) { const b = encodeSnap(s, acks); for (const l of this.links.values()) l.sendRt(b); }
    if (s.phase === PH.END) {
      // Bitişten sonra saat dursa da istemciler son durumu alsın
      if (this.links.size && (this.endTick = (this.endTick || 0) + 1) % 20 === 0) { const b = encodeSnap(s, acks); for (const l of this.links.values()) l.sendRt(b); }
      if (this.L.pub) { this.endAt ||= performance.now() + REMATCH * 1000; if (performance.now() > this.endAt) this.startMatch(); }
    }
  }
  gameEvent(e) {
    if (e.e === 'goal') { const m = this.L.members.find((x) => this.idx(x) === e.p); e.n = m ? m.name : null; this.L.goals.push({ t: e.t, n: e.n, p: e.p, own: e.own, m: e.m, gold: e.gold }); }
    this.cb.event(e);
    if (this.links.size && e.e !== 'bounce') this.cast({ t: 'ev', d: e });
  }
  copy(s) { return { b: { x: s.ball.x, y: s.ball.y, z: s.ball.z }, p: s.players.map((p) => ({ x: p.x, z: p.z, fa: p.fa })) }; }

  // ---- istemci ----
  setLobby(L) {
    const was = this.L.inMatch, no = this.L.matchNo; this.L = L; if (L.inMatch && (!was || no !== L.matchNo)) { this.snaps = []; this.hist = []; this.off = undefined; this.me2 = null; this.cb.match(); }
    this.cb.lobby(L);
  }
  fromHost(m) {
    if (m.t === 'L') this.setLobby(m.L);
    else if (m.t === 'ev') { if (m.d.e === 'goal') this.L.goals.push(m.d); this.cb.event(m.d); }
    else if (m.t === 'p') this.link.send({ t: 'q', s: m.s }); else if (m.t === 'q') this.pong(this.link, m, this.me); else if (m.t === 'bye') this.link.close();
  }
  onSnap(buf) {
    const s = decodeSnap(buf); if (!s || !this.L.inMatch) return; const last = this.snaps[this.snaps.length - 1];
    if (last && s.tick <= last.tick && !(s.phase === PH.END && s.tick === last.tick)) { if (last.tick - s.tick > 300) this.snaps = []; else return; }
    const now = performance.now() / 1000, o = s.tick * DT - now;
    if (this.off === undefined || Math.abs(o - this.off) > 0.4) this.off = o; else this.off += (o - this.off) * (o > this.off ? 0.15 : 0.03);
    if (s.phase !== PH.END || !last || last.phase !== PH.END) this.snaps.push(s); if (this.snaps.length > 40) this.snaps.shift(); this.latest = s; this.reconcile(s);
  }
  reconcile(s) {
    const i = this.myIdx, a = s.players[i]; if (!a) return;
    if (this.hist.length && a.ack) { while (this.hist.length && this.hist[0].seq < a.ack) this.hist.shift(); }
    const old = this.me2, p = Object.assign(newPlayer(i, this.me.team, this.me.slot), a); p.pb = this.hist[0]?.seq === a.ack ? this.hist[0].b : old?.pb || 0;
    if (s.phase === PH.PLAY || s.phase === PH.GOAL) for (const h of this.hist) if (h.seq > a.ack) stepPlayer(p, h, s.ball.own === i, DT);
    if (old && old.idx === i) {
      const ex = old.x + this.err.x - p.x, ez = old.z + this.err.z - p.z; this.err = Math.hypot(ex, ez) < 3 ? { x: ex, z: ez } : { x: 0, z: 0 }; p.px = p.x - (old.x - old.px); p.pz = p.z - (old.z - old.pz); p.pfa = old.pfa;
    } else { p.px = p.x; p.pz = p.z; p.pfa = p.fa; }
    this.me2 = p;
  }
  clientTick() {
    if (!this.L.inMatch) return; const h = { seq: this.seq++, ...this.input }; this.hist.push(h); if (this.hist.length > 120) this.hist.shift();
    const p = this.me2, s = this.latest;
    if (p && s) { p.px = p.x; p.pz = p.z; p.pfa = p.fa; if (s.phase === PH.PLAY || s.phase === PH.GOAL) stepPlayer(p, h, s.ball.own === p.idx, DT); }
    if (this.seq % 2 === 0) this.link.sendRt(encodeInputs(this.hist.slice(-7)));
  }

  // Oda sahibi gitti: listede sıradaki oyuncu maçı son görüntüden devralır, diğerleri ona bağlanır.
  async hostLost() {
    if (this.closed || this.role !== 'client') return; this.role = 'moving'; this.cb.net('moving');
    const L = this.L, gone = L.members[0], rest = L.members.slice(1), last = this.latest; const heir = rest[0]?.pid === this.pid; this.dropPeer();
    try {
      if (heir) {
        this.usePeer(await openPeer(roomId(L.code, L.epoch + 1))); L.epoch++; L.members = rest; L.votes = []; const until = performance.now() + RETURN_MS;
        for (const m of rest) if (m.pid !== this.pid) m.away = until;
        this.beHost();
        if (L.inMatch && last) {
          const s = createSim({ size: L.size, diff: L.diff, seed: (Math.random() * 2 ** 31) | 0 });
          Object.assign(s, { tick: last.tick, phase: last.phase, phT: last.phT, clock: last.clock, gold: last.gold, score: [...last.score], kickTeam: last.kickTeam }); Object.assign(s.ball, last.ball);
          last.players.forEach((a, i) => { const { ack, ...r } = a; Object.assign(s.players[i], r, { call: 0 }); }); this.sim = s; this.prev = null; this.endAt = 0; this.humans();
        } else L.inMatch = false;
        this.acc = 0; this.cb.event({ e: 'left', n: gone.name }); this.cb.net('host'); this.sync();
      } else {
        const t0 = performance.now(); this.usePeer(await openPeer());
        for (;;) { try { await this.connect([roomId(L.code, L.epoch + 1), roomId(L.code, L.epoch)], 7000); break; } catch (e) { if (this.closed || performance.now() - t0 > RETURN_MS - 4000) throw e; } }
      }
    } catch (e) { if (!this.closed) { this.leave(); this.cb.net('lost'); } }
  }

  // ---- ortak döngü ----
  setInput(i) { this.input = { mx: quant(i.mx), mz: quant(i.mz), b: i.b }; }
  advance(now) {
    if (this.closed || !this.role) return; const dt = Math.min(0.25, Math.max(0, (now - (this.lastT || now)) / 1000)); this.lastT = now; this.acc += dt;
    while (this.acc >= DT) { this.acc -= DT; if (this.role === 'host') this.hostTick(); else if (this.role === 'client') this.clientTick(); }
    this.alpha = this.acc / DT;
    if (now > this.pingAt) {
      this.pingAt = now + 1000; const m = { t: 'p', s: now };
      if (this.role === 'host') {
        for (const [pid, l] of [...this.links]) { if (now - l.last > TIMEOUT) this.dropMember(pid); else l.send(m); }
        for (const x of [...this.L.members]) if (x.away && now > x.away) this.dropMember(x.pid);
        if (this.links.size && (this.pc = (this.pc || 0) + 1) % 3 === 0) this.sync();
      } else if (this.role === 'client') { if (now - this.link.last > TIMEOUT) this.link.close(); else this.link.send(m); }
    }
  }
  view(now, dt) {
    if (!this.L.inMatch) return null; if (this.role === 'host') return this.hostView(); return this.clientView(now, dt);
  }
  hostView() {
    const s = this.sim; if (!s) return null; const q = this.prev, k = this.alpha, v = { ...s, my: this.myIdx };
    if (!q || Math.hypot(q.b.x - s.ball.x, q.b.z - s.ball.z) > 3) return v;
    v.ball = { ...s.ball, x: lerp(q.b.x, s.ball.x, k), y: lerp(q.b.y, s.ball.y, k), z: lerp(q.b.z, s.ball.z, k) };
    v.players = s.players.map((p, i) => ({ ...p, x: lerp(q.p[i].x, p.x, k), z: lerp(q.p[i].z, p.z, k), fa: q.p[i].fa + angDiff(p.fa, q.p[i].fa) * k })); return v;
  }
  clientView(now, dt) {
    const S = this.snaps; if (!S.length) return this.lastView || null; const T = now / 1000 + this.off - DELAY;
    while (S.length > 2 && S[1].tick * DT < T) S.shift();
    const a = S[0], b = S[1] || a, ta = a.tick * DT, tb = b.tick * DT, k = tb > ta ? clamp((T - ta) / (tb - ta), 0, 1.6) : 0, L = this.latest, my = this.myIdx;
    const jump = Math.hypot(a.ball.x - b.ball.x, a.ball.z - b.ball.z) > 4 || (a.phase !== b.phase && b.phase === PH.KICKOFF), kk = jump ? (k < 1 ? 0 : 1) : k;
    const src = kk >= 1 ? b : a;
    const v = { ...L, my, phase: src.phase, ball: { ...src.ball, x: lerp(a.ball.x, b.ball.x, kk), y: Math.max(0.2, lerp(a.ball.y, b.ball.y, kk)), z: lerp(a.ball.z, b.ball.z, kk) } };
    v.players = src.players.map((p, i) => ({ ...p, team: i < this.L.size ? 0 : 1, gk: i % this.L.size === 0, idx: i, x: lerp(a.players[i].x, b.players[i].x, kk), z: lerp(a.players[i].z, b.players[i].z, kk), fa: a.players[i].fa + angDiff(b.players[i].fa, a.players[i].fa) * Math.min(1, kk) }));
    const m = this.me2;
    if (m && my >= 0 && (L.phase === PH.PLAY || L.phase === PH.GOAL) && v.phase !== PH.KICKOFF) {
      const d = Math.exp(-9 * dt); this.err.x *= d; this.err.z *= d;
      v.players[my] = { ...v.players[my], ...m, x: lerp(m.px, m.x, this.alpha) + this.err.x, z: lerp(m.pz, m.z, this.alpha) + this.err.z, fa: m.pfa + angDiff(m.fa, m.pfa) * this.alpha, kt: Math.max(m.kt, L.players[my].kt) };
      if (L.ball.own === my) { dribblePoint(v.players[my], v.ball); v.ball.own = my; }
    }
    const pv = this.lastView; const owned = v.ball.own === my && L.ball.own === my;
    if (pv && this.owned !== owned) { this.berr = { x: this.vb.x - v.ball.x, y: this.vb.y - v.ball.y, z: this.vb.z - v.ball.z }; if (Math.hypot(this.berr.x, this.berr.z) > 5) this.berr = { x: 0, y: 0, z: 0 }; }
    this.owned = owned; const d = Math.exp(-11 * dt); this.berr.x *= d; this.berr.y *= d; this.berr.z *= d; v.ball.x += this.berr.x; v.ball.y += this.berr.y; v.ball.z += this.berr.z; this.vb = v.ball;
    return (this.lastView = v);
  }
  leave() {
    if (this.closed) return; this.closed = true; const bye = { t: 'bye' };
    if (this.role === 'host') this.cast(bye); else this.link?.send(bye);
    const p = this.peer; if (p) setTimeout(() => p.destroy(), 250); // son mesaj gitsin
  }
}
export { ST };
