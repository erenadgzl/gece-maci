// PeerJS üzerinden WebRTC. Tek bağlantıda iki kanal: sıralı/güvenilir (JSON) + kayıplı/hızlı (ikili).
import Peer from 'peerjs';
const PRE = 'gecemaci1-';
const ICE = {
  iceServers: [
    { urls: ['stun:stun.l.google.com:19302', 'stun:stun.cloudflare.com:3478'] },
  ],
};
export const roomId = (code, epoch = 0) => `${PRE}${code}-${epoch}`;
const ABC = 'ABCDEFGHJKMNPRSTUVYZ23456789';
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (v) => ABC[v % ABC.length]).join('');

export function openPeer(id) {
  return new Promise((res, rej) => {
    const peer = id ? new Peer(id, { config: ICE, debug: 0 }) : new Peer({ config: ICE, debug: 0 });
    let done = false;
    const fail = (type) => { if (done) return; done = true; clearTimeout(t); peer.destroy(); rej(Object.assign(new Error(type), { type })); };
    const t = setTimeout(() => fail('signal-timeout'), 10000);
    peer.on('open', () => { if (!done) { done = true; clearTimeout(t); res(peer); } });
    peer.on('error', (e) => fail(e.type)); // açıldıktan sonra peer-unavailable gibi hatalar burada zararsızca yutulur
    // Sinyal sunucusu koparsa maç sürer; yeni oyuncular girebilsin diye yeniden bağlan
    peer.on('disconnected', () => { if (done) setTimeout(() => { if (!peer.destroyed && peer.disconnected) try { peer.reconnect(); } catch { /* sonraki denemede */ } }, 2500); });
  });
}

export class Link {
  constructor(conn) {
    this.conn = conn; this.last = performance.now(); this.closed = false; this.onMsg = this.onRt = this.onClose = () => {}; this.ping = 0;
    this.rt = conn.peerConnection.createDataChannel('rt', { negotiated: true, id: 42, ordered: false, maxRetransmits: 0 });
    this.rt.binaryType = 'arraybuffer';
    this.rt.onmessage = (e) => { this.last = performance.now(); if (e.data instanceof ArrayBuffer) this.onRt(e.data); };
    conn.on('data', (m) => { this.last = performance.now(); if (m && typeof m === 'object') this.onMsg(m); });
    conn.on('close', () => this.close()); conn.on('error', () => this.close());
    conn.peerConnection.addEventListener('connectionstatechange', () => { if (['failed', 'closed'].includes(conn.peerConnection?.connectionState)) this.close(); });
  }
  send(m) { if (!this.closed && this.conn.open) try { this.conn.send(m); } catch { /* kapanıyor */ } }
  sendRt(buf) { if (this.rt.readyState === 'open' && this.rt.bufferedAmount < 16384) this.rt.send(buf); }
  close() { if (this.closed) return; this.closed = true; try { this.conn.close(); } catch { /* zaten kapalı */ } this.onClose(); }
}

// Verilen odalara aynı anda bağlanmayı dener; ilk kabul eden kazanır.
export function joinAny(peer, ids, hello, timeout) {
  return new Promise((res, rej) => {
    let done = false, busy = false, why = 'notfound', opened = 0; const q = [], conns = [];
    const finish = (link, m) => { done = true; clearTimeout(t); for (const c of conns) if (c !== link?.conn) try { c.close(); } catch { /* */ } if (link) res({ link, welcome: m }); else rej(Object.assign(new Error(why), { type: why })); };
    const t = setTimeout(() => { if (opened === 0 && conns.some((c) => c.sawRemote)) why = 'blocked'; finish(null); }, timeout);
    const next = () => {
      if (done || busy || !q.length) return; busy = true; const l = q.shift();
      l.onMsg = (m) => { if (done) return; if (m.t === 'ok') finish(l, m); else if (m.t === 'no') { why = m.why === 'ver' ? 'ver' : 'full'; busy = false; l.close(); if (!q.length && conns.length === 1) finish(null); else next(); } };
      l.onClose = () => { if (!done && busy) { busy = false; next(); } };
      l.send(hello);
    };
    for (const id of ids) {
      const c = peer.connect(id, { reliable: true, serialization: 'json' }); if (!c) continue; conns.push(c);
      c.peerConnection?.addEventListener('signalingstatechange', () => { if (c.peerConnection?.signalingState === 'stable') c.sawRemote = true; });
      c.on('open', () => { if (done) return c.close(); opened++; q.push(new Link(c)); next(); });
    }
    if (!conns.length) finish(null);
  });
}
