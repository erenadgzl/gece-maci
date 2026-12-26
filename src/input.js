import { B } from './sim.js';
const KEY = { Space: B.SHOOT, KeyK: B.SHOOT, KeyE: B.PASS, KeyJ: B.PASS, KeyQ: B.TACKLE, KeyL: B.TACKLE, ShiftLeft: B.SPRINT, ShiftRight: B.SPRINT };
const DIR = { KeyW: [0, -1], ArrowUp: [0, -1], KeyS: [0, 1], ArrowDown: [0, 1], KeyA: [-1, 0], ArrowLeft: [-1, 0], KeyD: [1, 0], ArrowRight: [1, 0] };
export class Input {
  constructor(pad, stick, knob) {
    this.keys = new Set(); this.tb = 0; this.jx = this.jy = 0; this.active = false; this.touch = matchMedia('(pointer: coarse)').matches; this.min = {};
    addEventListener('keydown', (e) => { if (e.target.closest?.('input')) return; if (this.active && (KEY[e.code] || DIR[e.code])) { e.preventDefault(); if (document.activeElement?.tagName === 'BUTTON') document.activeElement.blur(); } if (!e.repeat) this.keys.add(e.code); });
    addEventListener('keyup', (e) => this.keys.delete(e.code)); const clr = () => { this.keys.clear(); this.tb = 0; this.jx = this.jy = 0; this.sid = null; stick.classList.remove('on'); }; this.clear = clr; addEventListener('blur', clr); document.addEventListener('visibilitychange', () => document.hidden && clr());
    addEventListener('pointerdown', (e) => { const t = e.pointerType === 'touch'; if (t !== this.touch) { this.touch = t; this.onMode?.(t); } }, true);
    // sol yarı: yüzen kol
    pad.addEventListener('pointerdown', (e) => { if (e.target.dataset.b || this.sid != null) return; this.sid = e.pointerId; this.ox = e.clientX; this.oy = e.clientY; stick.style.left = e.clientX + 'px'; stick.style.top = e.clientY + 'px'; stick.classList.add('on'); knob.style.transform = ''; pad.setPointerCapture(e.pointerId); });
    pad.addEventListener('pointermove', (e) => { if (e.pointerId !== this.sid) return; const R = 52; let x = (e.clientX - this.ox) / R, y = (e.clientY - this.oy) / R; const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } this.jx = x; this.jy = y; this.jm = m; knob.style.transform = `translate(${x * R}px,${y * R}px)`; });
    const up = (e) => { if (e.pointerId !== this.sid) return; this.sid = null; this.jx = this.jy = 0; stick.classList.remove('on'); }; pad.addEventListener('pointerup', up); pad.addEventListener('pointercancel', up);
    for (const b of pad.querySelectorAll('[data-b]')) { const bit = B[b.dataset.b]; b.addEventListener('pointerdown', (e) => { e.preventDefault(); e.stopPropagation(); b.setPointerCapture(e.pointerId); this.tb |= bit; this.min[bit] = performance.now() + 70; b.classList.add('on'); }); const u = () => { b.classList.remove('on'); setTimeout(() => { this.tb &= ~bit; }, Math.max(0, this.min[bit] - performance.now())); }; b.addEventListener('pointerup', u); b.addEventListener('pointercancel', u); b.addEventListener('contextmenu', (e) => e.preventDefault()); }
  }
  read() {
    let x = 0, y = 0, b = this.tb; for (const k of this.keys) { const d = DIR[k]; if (d) { x += d[0]; y += d[1]; } if (KEY[k]) b |= KEY[k]; }
    if (this.jx || this.jy) { x = this.jx; y = this.jy; if (this.jm > 0.92) b |= B.SPRINT; }
    for (const g of navigator.getGamepads?.() || []) if (g?.connected) { const [gx, gy] = g.axes; if (Math.hypot(gx, gy) > 0.22) { x = gx; y = gy; } const p = (i) => g.buttons[i]?.pressed; if (p(0)) b |= B.PASS; if (p(1) || p(3)) b |= B.SHOOT; if (p(2)) b |= B.TACKLE; if (p(5) || p(7)) b |= B.SPRINT; }
    const m = Math.hypot(x, y); if (m > 1) { x /= m; y /= m; } return { mx: x, mz: y, b };
  }
}
