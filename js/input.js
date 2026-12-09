// Full-screen touch controls:
//  - drag anywhere on the LEFT part of the screen: a joystick appears under your thumb (it follows if you slide far)
//  - drag anywhere on the RIGHT part: look around
//  - quick tap anywhere: use the thing you tapped, or walk to that spot
// Mouse: drag to look, click to tap. Keyboard: WASD / arrows to walk, E or Space to use, Esc to pause.
export class Input {
  constructor(canvas, joyEl, knobEl) {
    this.canvas = canvas; this.joyEl = joyEl; this.knobEl = knobEl;
    this.move = { x: 0, y: 0 }; this.lookDX = 0; this.lookDY = 0;
    this.keys = new Set(); this.taps = []; this.useKey = false; this.pauseKey = false;
    this.enabled = true; this.ptrs = new Map(); this.R = 62; this.isTouch = false;
    canvas.addEventListener('pointerdown', e => this.down(e));
    canvas.addEventListener('pointermove', e => this.moveEv(e));
    canvas.addEventListener('pointerup', e => this.up(e));
    canvas.addEventListener('pointercancel', e => this.up(e, true));
    canvas.addEventListener('contextmenu', e => e.preventDefault());
    window.addEventListener('keydown', e => {
      if (e.target && e.target.tagName === 'INPUT') return;
      this.keys.add(e.code);
      if (e.code === 'KeyE' || e.code === 'Space' || e.code === 'Enter') this.useKey = true;
      if (e.code === 'Escape' || e.code === 'KeyP') this.pauseKey = true;
      if (e.code.startsWith('Arrow') || e.code === 'Space') e.preventDefault();
    });
    window.addEventListener('keyup', e => this.keys.delete(e.code));
    window.addEventListener('blur', () => { this.keys.clear(); this.reset(); });
  }
  reset() {
    this.ptrs.clear(); this.move.x = this.move.y = 0; this.lookDX = this.lookDY = 0;
    this.joyEl.classList.add('hidden');
  }
  down(e) {
    if (!this.enabled) return;
    e.preventDefault();
    const touch = e.pointerType !== 'mouse';
    if (touch) this.isTouch = true;
    try { this.canvas.setPointerCapture(e.pointerId); } catch {}
    const zone = touch && e.clientX < window.innerWidth * 0.45 ? 'move' : 'look';
    this.ptrs.set(e.pointerId, { x0: e.clientX, y0: e.clientY, bx: e.clientX, by: e.clientY, x: e.clientX, y: e.clientY, t0: performance.now(), zone, active: false, touch });
  }
  moveEv(e) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    const dx = e.clientX - p.x, dy = e.clientY - p.y;
    p.x = e.clientX; p.y = e.clientY;
    if (!p.active && Math.hypot(p.x - p.x0, p.y - p.y0) > 10) p.active = true;
    if (!p.active || !this.enabled) return;
    if (p.zone === 'look') { this.lookDX += dx; this.lookDY += dy; }
    else {
      let jx = p.x - p.bx, jy = p.y - p.by;
      const d = Math.hypot(jx, jy);
      if (d > this.R) { // floating base follows the thumb
        p.bx += (jx / d) * (d - this.R); p.by += (jy / d) * (d - this.R);
        jx = p.x - p.bx; jy = p.y - p.by;
      }
      this.move.x = jx / this.R; this.move.y = -jy / this.R;
      this.joyEl.classList.remove('hidden');
      this.joyEl.style.transform = `translate(${p.bx}px, ${p.by}px)`;
      this.knobEl.style.transform = `translate(${jx}px, ${jy}px)`;
    }
  }
  up(e, cancel) {
    const p = this.ptrs.get(e.pointerId); if (!p) return;
    this.ptrs.delete(e.pointerId);
    if (!cancel && !p.active && performance.now() - p.t0 < 450 && this.enabled) this.taps.push({ x: e.clientX, y: e.clientY });
    if (p.zone === 'move') { this.move.x = this.move.y = 0; this.joyEl.classList.add('hidden'); }
  }
  // movement vector from joystick or keys (x right, y forward)
  axis() {
    let x = this.move.x, y = this.move.y;
    const k = this.keys;
    if (k.has('KeyW') || k.has('ArrowUp')) y += 1;
    if (k.has('KeyS') || k.has('ArrowDown')) y -= 1;
    if (k.has('KeyA')) x -= 1;
    if (k.has('KeyD')) x += 1;
    const turn = (k.has('ArrowLeft') ? -1 : 0) + (k.has('ArrowRight') ? 1 : 0);
    const m = Math.hypot(x, y);
    if (m > 1) { x /= m; y /= m; }
    return { x, y, turn };
  }
  takeLook() { const r = [this.lookDX, this.lookDY]; this.lookDX = this.lookDY = 0; return r; }
}
