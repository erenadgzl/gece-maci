import '@fontsource/barlow-condensed/latin-500.css'; import '@fontsource/barlow-condensed/latin-ext-500.css';
import '@fontsource/barlow-condensed/latin-600.css'; import '@fontsource/barlow-condensed/latin-ext-600.css';
import '@fontsource/barlow-condensed/latin-700.css'; import '@fontsource/barlow-condensed/latin-ext-700.css';
import '@fontsource/barlow-condensed/latin-800.css'; import '@fontsource/barlow-condensed/latin-ext-800.css';
import '@fontsource/barlow-condensed/latin-900.css'; import '@fontsource/barlow-condensed/latin-ext-900.css';
import { Room } from './room.js'; import { View } from './render.js'; import { Input } from './input.js';
import { PH } from './sim.js'; import { t, i18n, setLang } from './i18n.js'; import { audio, unlock, setSound, sfx, crowd } from './audio.js';

const $ = (id) => document.getElementById(id), show = (id, on) => { $(id).hidden = !on; };
let view, room = null, demo, screen = 'menu', last = performance.now(), cd = 0, bigT = 0, hudKey = '', endShown = false;
const input = new Input($('pad'), $('stick'), $('knob')); const setTouch = (v) => document.body.classList.toggle('touch', v); input.onMode = setTouch; setTouch(input.touch);
const set = { size: 4, minutes: 3, diff: 0, ...JSON.parse(localStorage.gm_set || '{}') };
const quiet = { lobby() {}, event() {}, match() {}, net() {} };
const startDemo = () => { demo = new Room(quiet); demo.role = 'host'; Object.assign(demo.L, { size: 4, minutes: 5, diff: 1 }); demo.startMatch(); demo.sim.phT = 0.1; };

function options(el, get, change, enabled) {
  el.replaceChildren(...[['size', [3, 4, 5], (v) => `${v}v${v}`], ['minutes', [2, 3, 5], (v) => `${v} ${t('min')}`], ['diff', [0, 1, 2], (v) => t('d' + v)]].map(([k, vals, f]) => {
    const fs = document.createElement('fieldset'), lg = document.createElement('legend'); lg.textContent = t(k); fs.append(lg);
    for (const v of vals) { const b = document.createElement('button'); b.type = 'button'; b.textContent = f(v); b.setAttribute('aria-pressed', get()[k] === v); b.disabled = !enabled; b.onclick = () => { sfx('click'); change({ [k]: v }); }; fs.append(b); } return fs;
  }));
}
function texts() {
  document.querySelectorAll('[data-t]').forEach((e) => { e.textContent = t(e.dataset.t); }); document.querySelectorAll('[data-ph]').forEach((e) => { e.placeholder = t(e.dataset.ph); e.setAttribute('aria-label', t(e.dataset.ph)); });
  for (const i of ['snd', 'snd2']) $(i).textContent = `${t('sound')}: ${t(audio.on ? 'on' : 'off')}`; $('lang').textContent = i18n.lang === 'tr' ? 'English' : 'Türkçe';
  const soloSet = (o) => { Object.assign(set, o); localStorage.gm_set = JSON.stringify(set); options($('soloOpts'), () => set, soloSet, true); }; soloSet({});
  const K = [['WASD', 'h_move'], ['Shift', 'h_sprint'], ['Space', 'h_shoot'], ['E', 'h_pass'], ['Q', 'h_tackle']], alt = { WASD: '← ↑ ↓ →', Space: 'K', E: 'J', Q: 'L' };
  const kb = (s) => { const k = document.createElement('kbd'); k.textContent = s === 'Space' && i18n.lang === 'tr' ? 'Boşluk' : s; return k; };
  $('hk').replaceChildren(...K.flatMap(([k, d]) => { const a = document.createElement('dt'), b = document.createElement('dd'); a.append(kb(k)); if (alt[k]) a.append(kb(alt[k])); b.textContent = t(d); return [a, b]; }));
  $('ht').replaceChildren(...['h_1', 'h_2', 'h_3', 'h_4', 'h_touch', 'h_pad'].map((k) => { const l = document.createElement('li'); l.textContent = t(k); return l; }));
  $('keys').replaceChildren(...[['WASD', 'move'], ['Shift', 'sprint'], ['Space', 'shoot'], ['E', 'pass'], ['Q', 'tackle']].map(([k, d]) => { const s = document.createElement('span'); s.append(kb(k), t(d)); return s; }));
  if (room) cb.lobby(room.L);
}
function go(s) { screen = s; show('menu', s === 'menu'); show('lobby', s === 'lobby'); show('hud', s === 'game'); if (s !== 'game') show('end', false); input.active = s === 'game'; input.clear(); view?.setTeams && (hudKey = ''); }
function big(a, b = '', ms = 1500, cls = '') { const e = $('big'); e.children[0].textContent = a; e.children[1].textContent = b; e.className = 'on ' + cls; bigT = performance.now() + ms; }
function feed(s) { const p = document.createElement('p'); p.textContent = s; $('feed').append(p); setTimeout(() => p.remove(), 5000); }

const cb = {
  lobby(L) {
    if (!room) return; if (!L.inMatch && room.role) { if (screen !== 'lobby') go('lobby'); }
    if (screen === 'lobby') {
      $('lcode').textContent = L.code; const host = room.role === 'host';
      for (const tm of [0, 1]) $('r' + tm).replaceChildren(...Array.from({ length: L.size - 1 }, (_, i) => { const k = L.size - 1 - i, m = L.members.find((x) => x.team === tm && x.slot === k), li = document.createElement('li'), a = document.createElement('b'), s = document.createElement('span'); a.textContent = m ? m.name : t('bot'); if (!m) li.className = 'bot'; else s.textContent = [m.pid === room.pid && t('you'), m === L.members[0] ? t('host') : m.ping ? `${m.ping} ms` : ''].filter(Boolean).join(', '); li.append(a, s); return li; }));
      options($('lobbyOpts'), () => L, (o) => room.setOptions(o), host); show('start', host); show('lwait', !host);
    }
    if (!$('end').hidden) endCard();
  },
  match() { if (screen !== 'game') go('game'); endShown = false; show('end', false); cd = 0; $('keys').style.opacity = 1; setTimeout(() => { $('keys').style.opacity = 0; }, 16000); },
  event(e) {
    if (e.e === 'join') { sfx('join'); return feed(t('joined', { n: e.n })); } if (e.e === 'left') return feed(t('left', { n: e.n })); if (e.e === 'call' && room.myIdx !== e.p) return;
    sfx(e.e, e.s); if (e.e === 'whistle') big(t('kick'), '', 700); if (e.e === 'gold') big(t('gold'), t('goldSub'), 2200);
    if (e.e === 'goal') { view.confetti(Math.sign(room.lastBx || (e.t ? -1 : 1)) * 21, e.t); view.shake = 1; big(t('goal'), [e.own ? t('own') : who(e), `${e.v} km/${i18n.lang === 'tr' ? 'sa' : 'h'}`].join(', '), 2800, 't' + e.t); }
    if (e.e === 'post') view.shake = 0.5;
  },
  net(s) { if (s === 'moving') busy(t('moving')); else if (s === 'ok') busy(null); else if (s === 'host') { busy(null); feed(t('nowHost')); } else if (s === 'lost') quit('e_lost'); },
};
const who = (e) => e.n || `${t('t' + (e.p < room.L.size ? 0 : 1))} ${[4, 7, 9, 10][(e.p % room.L.size) - 1] ?? 1}`;
const mmss = (s) => { s = Math.max(0, Math.ceil(s)); return `${(s / 60) | 0}:${String(s % 60).padStart(2, '0')}`; };
function busy(s) { show('busy', !!s); if (s) $('btxt').textContent = s; }

function endCard() {
  const L = room.L, s = room.role === 'host' ? room.sim?.score : room.latest?.score; if (!s) return;
  $('etitle').textContent = s[0] === s[1] ? t('draw') : t('win', { t: t(s[0] > s[1] ? 't0' : 't1') }); $('e0').textContent = s[0]; $('e1').textContent = s[1];
  const items = L.goals.map((g) => { const li = document.createElement('li'), a = document.createElement('span'), m = document.createElement('time'); li.className = 't' + g.t; a.textContent = who(g) + (g.own ? ` (${t('own').toLocaleLowerCase(i18n.lang)})` : ''); m.textContent = g.gold ? t('gold') : mmss(L.minutes * 60 - g.m); li.append(a, m); return li; }); if (!items.length) { $('goals').textContent = t('noGoals'); } else $('goals').replaceChildren(...items);
  const host = room.role === 'host', voted = L.votes.includes(room.pid), n = L.members.filter((m) => L.votes.includes(m.pid)).map((m) => m.name).join(', ');
  $('again').firstChild.textContent = t(host ? 'rematch' : 'rematchVote'); $('again').disabled = voted; $('einfo').textContent = L.pub ? t('auto') : voted ? t('voted') : n ? t('votes', { n }) : ''; show('tolobby', host && room.online && !L.pub);
}
function quit(err) { room?.leave(); room = null; crowd(0); busy(null); $('feed').replaceChildren(); $('big').className = ''; if (location.hash) history.replaceState(null, '', location.pathname + location.search); startDemo(); go('menu'); $('msg').textContent = err ? t(err) : ''; }
const errKey = (e) => ({ notfound: 'e_notfound', full: 'e_full', ver: 'e_ver', blocked: 'e_blocked', 'browser-incompatible': 'e_webrtc' })[e?.type] || 'e_net';
const myName = () => { const n = $('name').value.trim(); localStorage.gm_name = n; return n || `${i18n.lang === 'tr' ? 'Oyuncu' : 'Player'} ${10 + ((Math.random() * 89) | 0)}`; };
async function enter(txt, fn) {
  if (room) return; unlock(); $('msg').textContent = ''; const r = (room = new Room(cb)), n = myName(); if (txt) busy(t(txt));
  try { await fn(r, n); if (room === r) busy(null); if (room === r && r.online && !r.L.pub) history.replaceState(null, '', '#' + r.L.code); } catch (e) { if (room === r) { console.warn('oda:', e?.type || e); quit(errKey(e)); } }
}
const joinCode = (c) => enter('connecting', (r, n) => r.join(n, c));
const readHash = () => { const c = location.hash.slice(1).toUpperCase(); return /^[A-Z0-9]{5}$/.test(c) ? c : null; };

$('solo').onclick = () => enter(null, (r, n) => r.offline(n, set)); $('quick').onclick = () => enter('searching', (r, n) => r.quick(n)); $('create').onclick = () => enter('creating', (r, n) => r.create(n, { ...set }));
$('joinf').onsubmit = (e) => { e.preventDefault(); let c = $('code').value.trim().toUpperCase(); if (c.length === 5) joinCode(c); else $('msg').textContent = t('e_notfound'); };
$('share').onclick = async () => { const url = location.origin + location.pathname + '#' + room.L.code; if (input.touch && navigator.share) { try { await navigator.share({ text: t('shareTxt'), url }); return; } catch (e) { if (e.name === 'AbortError') return; } } try { await navigator.clipboard.writeText(url); $('share').textContent = t('copied'); } catch { prompt(t('share'), url); } setTimeout(() => { $('share').textContent = t('share'); }, 1800); };
$('start').onclick = () => room.startMatch(); $('swap').onclick = () => { sfx('click'); room.swapTeam(room.pid); }; $('again').onclick = () => room.vote(room.pid); $('tolobby').onclick = () => room.toLobby();
for (const i of ['lleave', 'hleave', 'eleave', 'bcancel']) $(i).onclick = () => quit(); $('howb').onclick = () => $('how').showModal(); $('howc').onclick = () => $('how').close();
for (const i of ['snd', 'snd2']) $(i).onclick = (e) => { unlock(); setSound(!audio.on); e.currentTarget.blur(); texts(); }; $('lang').onclick = () => { setLang(i18n.lang === 'tr' ? 'en' : 'tr'); texts(); };
addEventListener('pagehide', () => room?.leave()); addEventListener('pageshow', (e) => { if (e.persisted) location.reload(); });
addEventListener('hashchange', () => { const c = readHash(); if (c && !room) joinCode(c); }); addEventListener('pointerdown', unlock); addEventListener('keydown', unlock);

function hud(v) {
  const c = v.phase === PH.KICKOFF ? Math.ceil(v.phT) : 0; if (c !== cd) { cd = c; if (c > 0) { sfx('beep'); const me = v.players[v.my]; big(String(c), me ? `${t('attack')} ${me.team ? '←' : '→'}` : '', 950); } }
  const net = room.online ? (room.role === 'host' ? `${t('room')} ${room.L.code}` : `${Math.round(room.link?.ping || 0)} ms`) : '', clock = v.gold ? '+' + mmss(v.clock) : mmss(v.clock), k = [v.score, clock, net].join(); if (k !== hudKey) { hudKey = k; $('s0').textContent = v.score[0]; $('s1').textContent = v.score[1]; $('clock').textContent = clock; $('net').textContent = net; }
  const me = v.players[v.my]; if (me) $('stam').querySelector('u').style.transform = `scaleX(${me.stam.toFixed(2)})`; if (bigT && performance.now() > bigT) { bigT = 0; $('big').classList.remove('on'); }
  room.lastBx = v.ball.x; crowd(v.phase === PH.GOAL ? 0.4 : 0.05 + (Math.abs(v.ball.x) / 21) * 0.1); if (v.phase === PH.END && !endShown) { endShown = true; input.clear(); endCard(); setTimeout(() => { if (endShown && room && screen === 'game') show('end', true); }, 1600); }
}
function tick(now) { const r = room?.role ? room : demo; if (r === room) room.setInput(input.read()); r.advance(now); if (r === demo && demo.sim.phase === PH.END) startDemo(); }
function frame(now) {
  requestAnimationFrame(frame); const dt = Math.min(0.1, (now - last) / 1000); last = now; now = performance.now(); tick(now); const inGame = room?.role && room.L.inMatch, r = inGame ? room : demo; if (!inGame && room?.role) demo.advance(now);
  const v = r.view(now, dt); if (inGame && v) hud(v); const names = []; if (inGame) for (const m of r.L.members) names[r.idx(m)] = m.name; view.frame(v, dt, !inGame, Array.from({ length: r.L.size * 2 }, (_, i) => names[i] || '')); window.__gm = { room, v, view };
}
texts(); document.documentElement.lang = i18n.lang; $('name').value = localStorage.gm_name || '';
try { await Promise.race([Promise.all(['500', '700', '800'].map((w) => document.fonts.load(`${w} 40px "Barlow Condensed"`, 'ÇŞĞIi'))), new Promise((r) => setTimeout(r, 1500))]); view = new View($('gl'), input.touch); } catch (e) { console.error(e); $('msg').textContent = t('e_gl'); }
if (view) {
  startDemo(); requestAnimationFrame(frame);
  // Sekme arka plandayken de oda sahibi maçı yürütsün: worker zamanlayıcısı kısılmaz
  const w = new Worker(URL.createObjectURL(new Blob(['setInterval(()=>postMessage(0),33)'], { type: 'text/javascript' }))); w.onmessage = () => { if (document.hidden && room?.role) tick(performance.now()); };
  const c = readHash(); if (c) { if (localStorage.gm_name) joinCode(c); else { $('code').value = c; $('name').focus(); } }
}
