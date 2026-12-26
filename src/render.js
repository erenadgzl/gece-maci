import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { HX, HZ, GHW, GH, GD, ST, PH, clamp, teamDir } from './sim.js';

export const TEAM_COL = ['#ff7a1f', '#3f7bff'];
const V = THREE.Vector3;
const col = (g, c) => { const k = new THREE.Color(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) a.set([k.r, k.g, k.b], i * 3); g.setAttribute('color', new THREE.BufferAttribute(a, 3)); return g.index ? g.toNonIndexed() : g; };
const at = (g, x, y, z) => g.translate(x, y, z);
const canvas = (w, h, f) => { const c = document.createElement('canvas'); c.width = w; c.height = h; f(c.getContext('2d'), w, h); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t; };
let sd = 7; const R = () => ((sd = (sd * 16807) % 2147483647) / 2147483647);

export class View {
  constructor(el, low) {
    this.gl = new THREE.WebGLRenderer({ canvas: el, antialias: !low, powerPreference: 'high-performance' });
    this.gl.shadowMap.enabled = true; this.gl.shadowMap.type = THREE.PCFShadowMap; this.gl.toneMapping = THREE.ACESFilmicToneMapping; this.gl.toneMappingExposure = 1.15;
    this.maxPR = Math.min(devicePixelRatio || 1, low ? 1.5 : 2); this.pr = this.maxPR; this.gl.setPixelRatio(this.pr);
    this.scene = new THREE.Scene(); this.cam = new THREE.PerspectiveCamera(36, 1, 1, 220); this.look = new V(0, 0, 0); this.shake = 0; this.t = 0; this.men = []; this.ft = []; this.fans = [];
    this.lights(low); this.pitch(); this.cage(); this.goals(); this.town(); this.ballMesh(); this.fx();
    addEventListener('resize', () => this.resize()); this.resize();
  }
  resize() { const w = innerWidth, h = innerHeight; this.gl.setSize(w, h, false); this.cam.aspect = w / h; this.cam.updateProjectionMatrix(); }

  lights(low) {
    const s = this.scene;
    s.background = canvas(4, 256, (g, w, h) => { const l = g.createLinearGradient(0, 0, 0, h); l.addColorStop(0, '#0a1030'); l.addColorStop(0.45, '#1d2352'); l.addColorStop(0.62, '#54386b'); l.addColorStop(0.72, '#a3586a'); g.fillStyle = l; g.fillRect(0, 0, w, h); });
    s.fog = new THREE.Fog('#2a2550', 60, 150);
    s.add(new THREE.HemisphereLight('#cfdcff', '#31533a', 1.5));
    const d = (this.sun = new THREE.DirectionalLight('#fff3da', 2.6)); d.position.set(-13, 30, 14); d.castShadow = true; const c = d.shadow.camera; c.left = -25; c.right = 25; c.top = 19; c.bottom = -19; c.far = 80; d.shadow.mapSize.set(low ? 1024 : 2048, low ? 1024 : 2048); d.shadow.bias = -0.0008; d.shadow.normalBias = 0.03; s.add(d);
    const e = new THREE.DirectionalLight('#9cc0ff', 0.9); e.position.set(16, 18, -12); s.add(e);
  }
  pitch() {
    const X = 44, Z = 28, k = 46;
    const t = canvas(X * k, Z * k, (g, w, h) => {
      g.fillStyle = '#2f8f45'; g.fillRect(0, 0, w, h);
      for (let i = 0; i < 14; i++) if (i % 2) { g.fillStyle = '#287f3c'; g.fillRect(((i * 3 + 1) * k), k, 3 * k, h - 2 * k); }
      for (let i = 0; i < 26000; i++) { g.fillStyle = R() < 0.5 ? 'rgba(255,255,200,.05)' : 'rgba(0,25,10,.09)'; g.fillRect(R() * w, R() * h, 2, 5); }
      g.save(); g.translate(w / 2, h / 2); g.scale(k, k); g.strokeStyle = '#f2f7ee'; g.lineWidth = 0.13; const L = (f) => { g.beginPath(); f(); g.stroke(); };
      g.strokeRect(-HX + 0.07, -HZ + 0.3, HX * 2 - 0.14, HZ * 2 - 0.6); L(() => { g.moveTo(0, -HZ + 0.3); g.lineTo(0, HZ - 0.3); }); L(() => g.arc(0, 0, 3.4, 0, 7));
      for (const s of [-1, 1]) { L(() => { g.moveTo(s * HX, -5.5); g.lineTo(s * (HX - 5.5), -5.5); g.lineTo(s * (HX - 5.5), 5.5); g.lineTo(s * HX, 5.5); }); g.fillStyle = '#f2f7ee'; g.beginPath(); g.arc(s * (HX - 7.5), 0, 0.14, 0, 7); g.fill(); }
      g.beginPath(); g.arc(0, 0, 0.16, 0, 7); g.fill(); g.restore();
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(X, Z), new THREE.MeshLambertMaterial({ map: t })); m.rotation.x = -Math.PI / 2; m.receiveShadow = true; this.scene.add(m);
    const g = new THREE.Mesh(new THREE.PlaneGeometry(260, 200), new THREE.MeshLambertMaterial({ color: '#3a3b52' })); g.rotation.x = -Math.PI / 2; g.position.y = -0.04; this.scene.add(g);
  }
  netMat(cell, op, color = '#e8eefc') {
    const t = canvas(64, 64, (g) => { g.clearRect(0, 0, 64, 64); g.strokeStyle = '#fff'; g.lineWidth = 5; g.strokeRect(0, 0, 64, 64); }); t.wrapS = t.wrapT = THREE.RepeatWrapping;
    return (w, h) => { const c = t.clone(); c.repeat.set(w / cell, h / cell); return new THREE.MeshBasicMaterial({ map: c, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, color }); };
  }
  cage() {
    const s = this.scene, H = 6, net = this.netMat(0.55, 0.2, '#b9d8c4'), geo = [], P = (x, z, h = H, r = 0.07) => geo.push(at(new THREE.CylinderGeometry(r, r, h, 6), x, h / 2, z));
    for (let x = -HX - 0.15; x <= HX + 0.2; x += 6.04) P(x, -HZ - 0.15);
    for (const e of [-1, 1]) for (const z of [-6.5, 6.5, HZ + 0.15]) P(e * (HX + 0.15), z);
    geo.push(at(new THREE.BoxGeometry(HX * 2, 0.09, 0.09), 0, H, -HZ - 0.15)); for (const e of [-1, 1]) geo.push(at(new THREE.BoxGeometry(0.09, 0.09, HZ * 2), e * (HX + 0.15), H, 0));
    const steel = new THREE.MeshLambertMaterial({ color: '#2f9e6b' }); s.add(new THREE.Mesh(mergeGeometries(geo), steel));
    const pl = (w, h, x, y, z, ry) => { const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), net(w, h)); m.position.set(x, y, z); m.rotation.y = ry; s.add(m); };
    pl(HX * 2, H, 0, H / 2, -HZ - 0.15, 0); for (const e of [-1, 1]) { const w = HZ - GHW; pl(w, H, e * (HX + 0.15), H / 2, -(GHW + w / 2), Math.PI / 2); pl(w, H, e * (HX + 0.15), H / 2, GHW + w / 2, Math.PI / 2); pl(GHW * 2, H - GH, e * (HX + 0.15), GH + (H - GH) / 2, 0, Math.PI / 2); }
    // reklam panoları (tamamı uydurma)
    const ads = ['ÇAYLAR KAYBEDENDEN', 'GECE MAÇI', 'YEDEK LAZIM MI?', 'SON GOL KAZANIR', 'FORMA GETİR', 'KRAMPON YASAK'], cs = ['#f2b632', '#e9443f', '#f4efe2', '#19a187', '#2f58d8', '#ff7a1f'];
    const tx = canvas(3072, 64, (g) => ads.forEach((a, i) => { g.fillStyle = cs[i]; g.fillRect(i * 512, 0, 512, 64); g.fillStyle = i === 1 || i > 2 ? '#fff' : '#1b1d38'; g.font = '800 44px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(a, i * 512 + 256, 34); }));
    const b = new THREE.Mesh(new THREE.PlaneGeometry(HX * 2, 0.88), new THREE.MeshBasicMaterial({ map: tx, color: '#c9c9d4' })); b.position.set(0, 0.44, -HZ - 0.05); s.add(b);
    const low = new THREE.Mesh(new THREE.BoxGeometry(HX * 2 + 0.4, 0.35, 0.1), new THREE.MeshLambertMaterial({ color: '#22704e' })); low.position.set(0, 0.17, HZ + 0.12); s.add(low);
  }
  goals() {
    this.nets = [];
    for (const e of [-1, 1]) {
      const g = new THREE.Group(), r = 0.075, mat = new THREE.MeshLambertMaterial({ color: '#ffffff', emissive: '#555555' }), geo = [];
      for (const z of [-GHW, GHW]) geo.push(at(new THREE.CylinderGeometry(r, r, GH, 10), 0, GH / 2, z)); geo.push(at(new THREE.CylinderGeometry(r, r, GHW * 2 + r * 2, 10).rotateX(Math.PI / 2), 0, GH, 0));
      const fr = new THREE.Mesh(mergeGeometries(geo), mat); fr.castShadow = true; g.add(fr); const net = this.netMat(0.2, 0.55);
      const back = new THREE.Mesh(new THREE.PlaneGeometry(GHW * 2, GH, 14, 8).rotateY(Math.PI / 2), net(GHW * 2, GH)); back.position.set(GD, GH / 2, 0); g.add(back); back.userData.base = back.geometry.attributes.position.array.slice(); this.nets.push({ m: back, a: 0, y: 0, z: 0, e });
      for (const z of [-GHW, GHW]) { const m = new THREE.Mesh(new THREE.PlaneGeometry(GD, GH), net(GD, GH)); m.position.set(GD / 2, GH / 2, z); g.add(m); }
      const top = new THREE.Mesh(new THREE.PlaneGeometry(GD, GHW * 2), net(GD, GHW * 2)); top.rotation.x = -Math.PI / 2; top.position.set(GD / 2, GH, 0); g.add(top);
      const fl = new THREE.Mesh(new THREE.PlaneGeometry(GD, GHW * 2), new THREE.MeshLambertMaterial({ color: '#256f38' })); fl.rotation.x = -Math.PI / 2; fl.position.set(GD / 2, 0.01, 0); g.add(fl);
      g.position.x = e * HX; if (e < 0) g.rotation.y = Math.PI; this.scene.add(g);
    }
  }
  town() {
    const s = this.scene, win = (lit) => canvas(128, 256, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 256); for (let y = 0; y < 8; y++) for (let x = 0; x < 4; x++) { g.fillStyle = R() < lit ? ['#ffd98a', '#ffc46b', '#bfe3ff'][(R() * 3) | 0] : '#20244a'; g.fillRect(x * 32 + 7, y * 32 + 7, 18, 17); g.fillStyle = 'rgba(0,0,0,.25)'; g.fillRect(x * 32 + 4, y * 32 + 25, 24, 3); } });
    const tex = [win(0.35), win(0.5), win(0.22)], cs = ['#7a6a9a', '#5c6aa0', '#94708c', '#54608c', '#8a7f9e'];
    for (let i = 0; i < 26; i++) {
      const h = 10 + R() * 17, w = 7 + R() * 4, side = i < 14 ? 0 : i % 2 ? 1 : -1; const x = side ? side * (42 + R() * 22) : -62 + i * 9.4 + R() * 2, z = side ? -26 + (i - 14) * 4.6 : -36 - (i % 3) * 7; const t = tex[i % 3];
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, 8), new THREE.MeshBasicMaterial({ map: t, color: cs[i % 5] })); m.position.set(x, h / 2, z); s.add(m);
      const r = new THREE.Mesh(new THREE.BoxGeometry(w + 0.5, 0.5, 8.5), new THREE.MeshLambertMaterial({ color: '#8d3f3b' })); r.position.set(x, h + 0.2, z); s.add(r);
    }
    // projektörler
    const glow = canvas(128, 128, (g) => { const l = g.createRadialGradient(64, 64, 2, 64, 64, 64); l.addColorStop(0, 'rgba(255,250,225,1)'); l.addColorStop(0.18, 'rgba(255,240,200,.55)'); l.addColorStop(1, 'rgba(255,230,180,0)'); g.fillStyle = l; g.fillRect(0, 0, 128, 128); });
    const pm = new THREE.MeshLambertMaterial({ color: '#8b93b5' }), lm = new THREE.MeshBasicMaterial({ color: '#fffbe8' });
    for (const x of [-17, 0, 17]) { const z = -HZ - 1.4, p = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.18, 11, 8), pm); p.position.set(x, 5.5, z); s.add(p); for (const o of [-0.8, 0.8]) { const l = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.8, 0.25), lm); l.position.set(x + o, 11, z + 0.2); l.rotation.x = 0.5; s.add(l); } const g = new THREE.Sprite(new THREE.SpriteMaterial({ map: glow, blending: THREE.AdditiveBlending, depthWrite: false, fog: false })); g.scale.setScalar(9); g.position.set(x, 11, z + 0.6); s.add(g); }
    // çay ocağı
    const k = new THREE.Group(), box = (w, h, d, c, x, y, z) => { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), new THREE.MeshLambertMaterial({ color: c })); m.position.set(x, y, z); k.add(m); return m; };
    box(6, 3, 3, '#e8dcc3', 0, 1.5, 0); box(6.6, 0.25, 4.6, '#c8433c', 0, 3.1, 0.6); box(4, 1.3, 0.1, '#ffd98a', 0, 1.75, 1.52).material = new THREE.MeshBasicMaterial({ color: '#ffd07a' }); box(4.4, 0.15, 0.7, '#7c4b32', 0, 1.02, 1.8);
    const sg = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 1), new THREE.MeshBasicMaterial({ map: canvas(440, 100, (g) => { g.fillStyle = '#1b1d38'; g.fillRect(0, 0, 440, 100); g.fillStyle = '#ffce54'; g.font = '800 74px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText('ÇAY OCAĞI', 220, 54); }) })); sg.position.set(0, 3.8, 1.4); k.add(sg); k.position.set(-13, 0, -19); s.add(k);
    // tribün ve izleyiciler
    for (let i = 0; i < 3; i++) { const m = new THREE.Mesh(new THREE.BoxGeometry(17, 0.55 * (i + 1), 1), new THREE.MeshLambertMaterial({ color: '#7d83a6' })); m.position.set(6.5, 0.27 * (i + 1), -15.8 - i); s.add(m); }
    const N = 36;
    const im = (this.crowd = new THREE.InstancedMesh(at(new THREE.CapsuleGeometry(0.25, 0.4, 3, 8), 0, 0.5, 0), new THREE.MeshLambertMaterial(), N)); const hd = (this.heads = new THREE.InstancedMesh(at(new THREE.SphereGeometry(0.21, 10, 8), 0, 1.17, 0), new THREE.MeshLambertMaterial(), N)); s.add(hd); const pc = ['#ff9b54', '#6f9bff', '#f4efe2', '#e2574c', '#5fc29a', '#f2c14e'];
    for (let i = 0; i < N; i++) { const r = i % 3; this.fans.push({ x: -1.2 + Math.floor(i / 3) * 1.38 + R() * 0.4, y: 0.55 * (r + 1), z: -15.8 - r, p: R() * 6 }); im.setColorAt(i, new THREE.Color(pc[(R() * 6) | 0])); hd.setColorAt(i, new THREE.Color(['#f0c29b', '#d99f74', '#a86c46'][(R() * 3) | 0])); } s.add(im);
    const tr = mergeGeometries([col(at(new THREE.CylinderGeometry(0.16, 0.22, 2, 6), 0, 1, 0), '#6b4630'), col(at(new THREE.IcosahedronGeometry(1.5, 1), 0, 3, 0), '#2f6b4b'), col(at(new THREE.IcosahedronGeometry(1, 1), 0.7, 3.9, 0.2), '#3a7d55')]), tm = new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true });
    for (const [x, z, k2] of [[-22, -18, 1.2], [-5, -20, 1], [19, -20, 1.3], [26, -14, 1], [-28, -8, 1.4], [28, 2, 1.2], [-27, 7, 1]]) { const m = new THREE.Mesh(tr, tm); m.position.set(x, 0, z); m.scale.setScalar(k2); s.add(m); }
  }
  ballMesh() {
    const t = canvas(256, 128, (g) => { g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 128); g.fillStyle = '#20233f'; for (let i = 0; i < 4; i++) for (const [o, y] of [[0, 40], [32, 88]]) { g.beginPath(); for (let a = 0; a < 5; a++) g.lineTo(i * 64 + 16 + o + Math.cos(a * 1.257) * 13, y + Math.sin(a * 1.257) * 11); g.fill(); } g.fillRect(0, 0, 256, 9); g.fillRect(0, 119, 256, 9); });
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(0.22, 20, 14), new THREE.MeshLambertMaterial({ map: t, emissive: '#444' })); this.ball.castShadow = true; this.scene.add(this.ball); this.bp = new V();
    this.trail = Array.from({ length: 12 }, () => new V(0, -5, 0)); this.trailM = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff6d8', transparent: true, opacity: 0.22, depthWrite: false }), 12); this.trailM.frustumCulled = false; this.scene.add(this.trailM);
    const mk = new THREE.Mesh(new THREE.RingGeometry(0.3, 0.38, 24).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.6, depthWrite: false })); mk.position.y = 0.03; this.drop = mk; this.scene.add(mk);
  }
  fx() {
    const n = 260, g = new THREE.PlaneGeometry(0.2, 0.12); this.conf = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }), n); this.conf.frustumCulled = false; this.conf.visible = false; this.cp = Array.from({ length: n }, () => ({ p: new V(), v: new V(), r: 0 })); this.scene.add(this.conf);
    // kendi oyuncun: halka + şut gücü yayı + ok
    const ring = (a, b, c, o) => { const m = new THREE.Mesh(new THREE.RingGeometry(a, b, 48, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, depthWrite: false })); m.position.y = 0.035; m.visible = false; this.scene.add(m); return m; };
    this.ring = ring(0.62, 0.74, '#ffffff', 0.95); this.pow = ring(0.82, 1.04, '#ffd23e', 1);
    this.arrow = new THREE.Mesh(new THREE.ConeGeometry(0.24, 0.42, 4).rotateX(Math.PI), new THREE.MeshBasicMaterial({ color: '#ffd23e' })); this.arrow.visible = false; this.scene.add(this.arrow);
    this.tm = new THREE.Object3D();
  }
  confetti(x, team) {
    const cs = [TEAM_COL[team], '#ffffff', '#ffd23e']; this.conf.visible = true; this.confT = 4;
    this.cp.forEach((c, i) => { c.p.set(x - Math.sign(x) * 1, 1 + Math.random(), (Math.random() - 0.5) * 6); c.v.set(-Math.sign(x) * Math.random() * 9, 5 + Math.random() * 8, (Math.random() - 0.5) * 10); c.r = Math.random() * 6; this.conf.setColorAt(i, new THREE.Color(cs[i % 3])); }); this.conf.instanceColor.needsUpdate = true;
  }
  hitNet(x, y, z) { const n = this.nets.find((q) => q.e === Math.sign(x)); n.a = 1; n.y = clamp(y - GH / 2, -1, 1); n.z = z * -n.e * -1; }

  setTeams(size, names) {
    const key = size + '|' + names.map((n) => n || '').join('|'); if (key === this.key) return; this.key = key;
    if (this.men.length !== size * 2) { for (const m of this.men) this.scene.remove(m.root); this.men = Array.from({ length: size * 2 }, (_, i) => this.man(i, i < size ? 0 : 1, i % size)); }
    this.men.forEach((m, i) => {
      if (m.name === (names[i] || '')) return; m.name = names[i] || ''; if (m.tag) { m.root.remove(m.tag); m.tag.material.map.dispose(); m.tag = null; } if (!names[i]) return;
      const t = canvas(256, 64, (g) => { g.font = '700 40px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.lineWidth = 9; g.strokeStyle = 'rgba(14,16,40,.85)'; g.lineJoin = 'round'; g.strokeText(names[i], 128, 34); g.fillStyle = '#fff'; g.fillText(names[i], 128, 34); });
      m.tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: t, depthTest: false, fog: false })); m.tag.scale.set(3.2, 0.8, 1); m.tag.position.y = 2.55; m.root.add(m.tag);
    });
  }
  man(i, team, k) {
    const skin = ['#f0c29b', '#d99f74', '#b97a50', '#8a5638', '#e8b48c'][(i * 3 + 1) % 5], hair = ['#1c1614', '#3b2418', '#120f12', '#7a4a24', '#c9c4bd'][(i * 2 + team) % 5];
    const gk = k === 0, C = TEAM_COL[team], shirt = gk ? (team ? '#8fe0d0' : '#ffe14d') : C, sh = gk ? '#22263f' : team ? '#f5f6fb' : '#23264a', sock = gk ? shirt : team ? C : '#f5f6fb';
    const M = (this.manMat ||= new THREE.MeshLambertMaterial({ vertexColors: true })), root = new THREE.Group(), body = new THREE.Group(); root.add(body); root.scale.setScalar(1.12);
    const mesh = (list, p, x, y, z) => { const m = new THREE.Mesh(mergeGeometries(list), M); m.castShadow = true; m.position.set(x, y, z); p.add(m); return m; };
    const hips = new THREE.Group(); hips.position.y = 0.82; body.add(hips);
    const T = [col(at(new THREE.CapsuleGeometry(0.2, 0.3, 4, 12).scale(0.86, 1, 1.22), 0, 0.36, 0), shirt), col(at(new THREE.CylinderGeometry(0.2, 0.235, 0.26, 12).scale(0.86, 1, 1.15), 0, 0.03, 0), sh)];
    if (!gk && team === 0) { T.push(col(at(new THREE.CapsuleGeometry(0.205, 0.08, 4, 12).scale(0.8, 0.8, 1.02), 0, 0.53, 0), '#fff3e6')); }
    const torso = mesh(T, hips, 0, 0, 0);
    const num = new THREE.Mesh(new THREE.PlaneGeometry(0.3, 0.3), new THREE.MeshBasicMaterial({ transparent: true, color: '#dddde6', map: canvas(64, 64, (g) => { g.fillStyle = gk ? '#22263f' : '#fff'; g.font = '800 56px "Barlow Condensed", sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillText(String(gk ? 1 : [4, 7, 9, 10][k - 1] + 0), 32, 35); }) })); num.rotation.y = -Math.PI / 2; num.position.set(-0.182, 0.36, 0); torso.add(num);
    const H = [col(new THREE.SphereGeometry(0.2, 16, 12), skin), col(at(new THREE.SphereGeometry(0.035, 6, 5), 0.18, 0.03, 0.075), '#1a1a26'), col(at(new THREE.SphereGeometry(0.035, 6, 5), 0.18, 0.03, -0.075), '#1a1a26'), col(at(new THREE.CylinderGeometry(0.08, 0.09, 0.14, 8), 0, -0.2, 0), skin)];
    if (i % 5 !== 3) H.push(col(at(new THREE.SphereGeometry(0.215, 14, 8, 0, 7, 0, i % 3 === 0 ? 1.7 : 1.35).rotateZ(0.28), -0.015, 0.02, 0), hair)); if (i % 4 === 1) H.push(col(at(new THREE.SphereGeometry(0.13, 10, 8), 0.12, -0.11, 0), hair)); // kel / sakallı çeşitleri
    const head = mesh(H, hips, 0.02, 0.86, 0);
    const limb = (z, up, r, l1, c1, c2, extra) => { const a = mesh([col(at(new THREE.CapsuleGeometry(r, l1, 3, 8), 0, -l1 / 2, 0), c1)], hips, 0, up, z), b = mesh([col(at(new THREE.CapsuleGeometry(r * 0.86, l1, 3, 8), 0, -l1 / 2, 0), c2), ...extra], a, 0, -l1 - 0.03, 0); return [a, b]; };
    const hand = () => gk ? [col(at(new THREE.SphereGeometry(0.095, 8, 6), 0.01, -0.3, 0), '#ffffff')] : [], boot = () => [col(at(new THREE.BoxGeometry(0.29, 0.1, 0.13), 0.07, -0.38, 0), ['#f7f4e9', '#e9443f', '#20233f', '#ffd23e'][i % 4])];
    const [aL, aL2] = limb(0.3, 0.6, 0.07, 0.22, shirt, gk ? shirt : skin, hand()), [aR, aR2] = limb(-0.3, 0.6, 0.07, 0.22, shirt, gk ? shirt : skin, hand()), [lL, lL2] = limb(0.115, -0.04, 0.095, 0.3, sh, sock, boot()), [lR, lR2] = limb(-0.115, -0.04, 0.095, 0.3, sh, sock, boot());
    this.scene.add(root); return { root, body, hips, torso, head, aL, aL2, aR, aR2, lL, lL2, lR, lR2, ph: i, sp: 0, name: '', tag: null, px: 0, pz: 0, tilt: 0 };
  }
  pose(m, p, dt, v) {
    const d = Math.hypot(p.x - m.px, p.z - m.pz); if (d > 2) m.sp = 0; else if (dt > 0) m.sp += (Math.min(9, d / dt) - m.sp) * Math.min(1, dt * 14); m.px = p.x; m.pz = p.z;
    m.root.position.set(p.x, 0, p.z); m.root.rotation.y = -p.fa; const s = m.sp, k = Math.min(1, s / 6); m.ph += dt * (3 + s * 1.75) * (s > 0.3 ? 1 : 0); const S = Math.sin(m.ph), C = Math.cos(m.ph), idle = Math.sin(this.t * 2 + p.idx) * 0.03;
    let by = Math.abs(C) * 0.07 * k, lean = -0.05 - k * 0.2, tilt = 0; m.hips.rotation.set(0, S * 0.12 * k, lean);
    m.lL.rotation.set(0, 0, S * 0.95 * k + 0.08); m.lR.rotation.set(0, 0, -S * 0.95 * k + 0.08); m.lL2.rotation.z = -Math.max(0, -C) * 1.5 * k - 0.12; m.lR2.rotation.z = -Math.max(0, C) * 1.5 * k - 0.12;
    m.aL.rotation.set(-0.18, 0, -S * 0.9 * k + idle); m.aR.rotation.set(0.18, 0, S * 0.9 * k - idle); m.aL2.rotation.z = m.aR2.rotation.z = 0.35 + k * 0.9;
    if (p.kt > 0) { const q = p.kt / 0.3; m.lR.rotation.z = q > 0.65 ? -0.9 : 1.25 * (q / 0.65); m.lR2.rotation.z = q > 0.65 ? -1.1 : -0.1; m.aL.rotation.x = -0.9; m.aR.rotation.x = 0.7; }
    else if (p.charge > 0) { m.lR.rotation.z = -0.55 * p.charge - 0.1; m.lR2.rotation.z = -1; m.aL.rotation.x = -0.6; }
    if (p.st === ST.SLIDE) { m.hips.rotation.z = 0.95; by = -0.52; m.lR.rotation.z = 0.55; m.lR2.rotation.z = -0.05; m.lL.rotation.z = 0.1; m.lL2.rotation.z = -1.2; m.aL.rotation.x = -1.2; }
    else if (p.st === ST.DIVE) { const z = Math.sign(p.vz || 1) * Math.sign(Math.cos(p.fa) || 1); tilt = z * 1.25; by = -0.25; m.aL.rotation.set(0, 0, 2.9); m.aR.rotation.set(0, 0, 2.9); m.aL2.rotation.z = m.aR2.rotation.z = 0.1; }
    else if (p.st === ST.DOWN) { by = -0.36; m.lL.rotation.z = 1.35; m.lL2.rotation.z = -1.9; m.lR.rotation.z = 0.2; m.lR2.rotation.z = -1.5; m.hips.rotation.z = -0.45; }
    if (p.gk && v.ball.own === p.idx) { m.aL.rotation.set(0.35, 0, 1.15); m.aR.rotation.set(-0.35, 0, 1.15); }
    if (p.call) m.aR.rotation.set(0.3, 0, 3);
    if ((v.phase === PH.GOAL && p.team !== v.kickTeam) || (v.phase === PH.END && v.score[p.team] > v.score[1 - p.team])) { m.aL.rotation.set(-0.5, 0, 2.8); m.aR.rotation.set(0.5, 0, 2.8); by += Math.abs(Math.sin(this.t * 7 + p.idx)) * 0.35; }
    m.tilt += (tilt - m.tilt) * Math.min(1, dt * 16); m.body.rotation.x = m.tilt; m.body.position.y += (by - m.body.position.y) * Math.min(1, dt * 22);
  }
  frame(v, dt, menu, names) {
    this.t += dt; const O = this.tm;
    if (v) {
      this.setTeams(v.players.length / 2, names); v.players.forEach((p, i) => this.pose(this.men[i], p, dt, v));
      const b = v.ball, dx = b.x - this.bp.x, dz = b.z - this.bp.z, d = Math.hypot(dx, dz); if (d > 0.0005 && d < 3) this.ball.rotateOnWorldAxis(new V(dz / d, 0, -dx / d), d / 0.22); this.bp.set(b.x, b.y, b.z); this.ball.position.copy(this.bp);
      if (Math.abs(b.x) > HX + 0.9 && this.nets.every((n) => n.a < 0.05) && v.phase === PH.GOAL && !this.netHit) { this.netHit = true; this.hitNet(b.x, b.y, b.z); } if (v.phase !== PH.GOAL) this.netHit = false;
      const fast = b.own < 0 && Math.hypot(b.vx, b.vz) > 11; this.trail.pop(); this.trail.unshift(fast ? this.bp.clone() : new V(0, -5, 0)); this.trail.forEach((p, i) => { O.position.copy(p); O.rotation.set(0, 0, 0); O.scale.setScalar(1 - i / 13); O.updateMatrix(); this.trailM.setMatrixAt(i, O.matrix); }); this.trailM.instanceMatrix.needsUpdate = true;
      this.drop.visible = b.y > 0.6 && b.own < 0; this.drop.position.x = b.x; this.drop.position.z = b.z;
      const me = menu ? null : v.players[v.my]; this.ring.visible = this.arrow.visible = !!me; this.pow.visible = !!me && me.charge > 0;
      if (me) { this.ring.position.x = this.pow.position.x = this.arrow.position.x = me.x; this.ring.position.z = this.pow.position.z = this.arrow.position.z = me.z; this.arrow.position.y = 3.5 + Math.sin(this.t * 5) * 0.08; this.arrow.rotation.y = this.t * 2; if (this.pow.visible) { this.pow.geometry.setDrawRange(0, Math.ceil(me.charge * 48) * 6); this.pow.material.color.set(me.charge > 0.93 ? '#ff4b3a' : '#ffd23e'); } }
      this.camera(v, dt, menu, me);
    } else this.camera({ ball: { x: 0, z: 0 } }, dt, true);
    for (const n of this.nets) if (n.a > 0.01) { n.a *= Math.exp(-2.2 * dt); const P = n.m.geometry.attributes.position, B = n.m.userData.base; for (let i = 0; i < P.count; i++) { const y = B[i * 3 + 1] - n.y, z = B[i * 3 + 2] - n.z * n.e; P.setX(i, n.a * 0.8 * Math.exp(-(y * y + z * z) * 0.9) * Math.cos((1 - n.a) * 14)); } P.needsUpdate = true; }
    if (this.conf.visible) { this.confT -= dt; if (this.confT <= 0) this.conf.visible = false; this.cp.forEach((c, i) => { c.v.y -= 9 * dt; c.v.multiplyScalar(Math.exp(-1.5 * dt)); if (c.p.y > 0.05) c.p.addScaledVector(c.v, dt); O.position.copy(c.p); O.rotation.set(c.r + this.t * 5, c.r, this.t * 3); O.scale.setScalar(1); O.updateMatrix(); this.conf.setMatrixAt(i, O.matrix); }); this.conf.instanceMatrix.needsUpdate = true; }
    const hype = v?.phase === PH.GOAL ? 1 : 0.12; this.fans.forEach((f, i) => { O.position.set(f.x, f.y + Math.max(0, Math.sin(this.t * (hype > 0.5 ? 9 : 2.5) + f.p)) * 0.5 * hype, f.z); O.rotation.set(0, 0, 0); O.scale.setScalar(1); O.updateMatrix(); this.crowd.setMatrixAt(i, O.matrix); this.heads.setMatrixAt(i, O.matrix); }); this.crowd.instanceMatrix.needsUpdate = this.heads.instanceMatrix.needsUpdate = true;
    this.gl.render(this.scene, this.cam); this.adapt(dt);
  }
  camera(v, dt, menu, me) {
    const a = this.cam.aspect, wide = clamp(a / 1.6, 0.35, 1.15), k = 1 - Math.exp(-(menu ? 1.2 : 4) * dt); let x, z, H, D;
    if (menu) { x = v.ball.x * 0.25 + Math.sin(this.t * 0.12) * 5 - (a > 1.2 ? 5 : 0); z = -2; H = 8; D = 25; }
    else { const w = me ? 0.4 : 0; x = clamp(v.ball.x * (1 - w) + (me ? me.x : 0) * w, -HX + 7 * wide, HX - 7 * wide); z = clamp(v.ball.z * (1 - w) + (me ? me.z : 0) * w, -7, 6) * 0.72; H = 15 / Math.sqrt(wide); D = 20.5 / Math.sqrt(wide); }
    this.look.x += (x - this.look.x) * k; this.look.z += (z - this.look.z) * k; this.camH = this.camH ? this.camH + (H - this.camH) * k : H; this.camD = this.camD ? this.camD + (D - this.camD) * k : D;
    this.shake *= Math.exp(-6 * dt); const q = this.shake * 0.35; this.cam.position.set(this.look.x * (menu ? 0.7 : 0.94) + Math.sin(this.t * 61) * q, this.camH + Math.sin(this.t * 53) * q, this.look.z + this.camD); this.cam.lookAt(this.look.x, menu ? 2.6 : 0.4, this.look.z);
  }
  adapt(dt) { // kare hızı düşükse çözünürlüğü azalt
    if (dt <= 0 || dt > 0.2) return; this.ft.push(dt); if (this.ft.length < 90) return; const m = [...this.ft].sort()[45]; this.ft.length = 0; this.fps = Math.round(1 / m);
    let pr = this.pr; if (m > 1 / 45) pr = Math.max(0.6, pr * 0.82); else if (m < 1 / 57 && pr < this.maxPR && !this.dropped) pr = Math.min(this.maxPR, pr * 1.1); if (pr < this.pr) this.dropped = true; if (pr !== this.pr) { this.pr = pr; this.gl.setPixelRatio(pr); this.resize(); }
    if (pr <= 0.75 && this.sun.castShadow && m > 1 / 40) this.sun.castShadow = false;
  }
}
export { teamDir };
