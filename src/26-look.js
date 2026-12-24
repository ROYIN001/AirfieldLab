// ───────────────────────── Looking around from the pilot's seat (pure, no DOM) ─────────────────────────
// LookAround holds where the pilot looks: yaw (degrees, + to the right), pitch (+ up) and fov (vertical, degrees), all counted
// from the straight look ahead, which is the fixed cockpit camera of 90-app.js. The page feeds it drags, the wheel, held keys and
// the gamepad, calls update(dt) once per frame and turns the camera by Euler(pitch, −yaw, 0, 'YXZ') after its own turn.
// A row of COCKPITS (71-model.js) gives each cockpit its presets and limits.
//
// The head follows its aim as a critically damped spring, solved exactly over the step, so the way it takes does not depend on
// the frame rate, and it never swings past the aim. The angular frequency (LOOK.w, rad/s) says how close it follows: hard on a
// finger, softly on the way to a preset. All numbers here are estimates (ค่าประมาณ), tuned in the picture.
const LOOK = {
  w: { drag: 45, zoom: 18, keys: 22, pad: 14, go: 9 },   // go: a preset is reached to 1° in about 0.75 s
  rate: { yaw: 95, pitch: 65 },                          // held keys, degrees per second at the home fov; slower when zoomed in
  wheel: 0.0012,                                         // e-folds of the fov per pixel of wheel: a notch of 100 px is 13 %
  padYaw: 120,                                           // the gamepad's stick held over looks this far to the side
  neck: [0.09, 0.13],                                    // the eye sits this far ahead of the neck's joint and above it (m)
  away: [7, 26],                                         // degrees off ahead between which away() goes from 0 to 1
};
const LOOK_HOME = [0, 0, 58];   // yaw, pitch and the fov of the cockpit camera of 90-app.js
const LOOK_LIMITS = { yaw: [-140, 140], pitch: [-70, 55], fov: [16, 80] };

class LookAround {
  constructor(row) { this.goal = { yaw: 0, pitch: 0, fov: 58 }; this.v = { yaw: 0, pitch: 0, fov: 0 }; this.padX = 0; this.w = LOOK.w.go; this.seat(row); }
  // Another cockpit, or a new flight: its presets { home, panel, left … : [yaw, pitch, fov] } and limits, looking ahead at once
  seat(row) {
    this.presets = { home: LOOK_HOME, ...(row && row.presets) }; this.limits = { ...LOOK_LIMITS, ...(row && row.limits) };
    this.back = null; this.padX = 0; this.aim(...this.presets.home, 'home'); this.settle(); return this;
  }
  settle() { const t = this.want(); for (const k of ['yaw', 'pitch', 'fov']) { this[k] = t[k]; this.v[k] = 0; } }
  // at: the name of the preset the head is on or on its way to, null once the pilot has looked elsewhere
  aim(yaw, pitch, fov, at = null) { const L = this.limits; this.goal.yaw = clamp(yaw, ...L.yaw); this.goal.pitch = clamp(pitch, ...L.pitch); this.goal.fov = clamp(fov, ...L.fov); this.at = at; }
  want() { return { yaw: clamp(this.goal.yaw + this.padX * LOOK.padYaw, ...this.limits.yaw), pitch: this.goal.pitch, fov: this.goal.fov }; }

  // A finger or the mouse has moved by dx, dy over a picture of w × h (same unit): what is under it stays under it, so the head
  // turns the other way. Pixels are degrees by the lens: exact at the middle of the picture, near enough elsewhere
  drag(dx, dy, w, h) {
    if (!(h > 0) || !(Number.isFinite(dx) && Number.isFinite(dy))) return;
    const k = 2 * Math.tan(this.fov * DEG / 2) / h * RAD, g = this.goal; this.w = LOOK.w.drag;
    this.aim(g.yaw - dx * k, g.pitch + dy * k, g.fov);
  }
  wheel(px) { this.zoom(Math.exp(clamp(px, -400, 400) * LOOK.wheel)); }                              // + away from the panel
  zoom(k) { if (k > 0) { this.w = LOOK.w.zoom; this.aim(this.goal.yaw, this.goal.pitch, this.goal.fov * k); } }   // also a pinch: old distance ÷ new
  // held keys: x and y −1…1 (right and up are +); returns whether they turn the head
  keys({ x = 0, y = 0 }, dt) {
    if (!x && !y) return false;
    const g = this.goal, k = Math.min(1, g.fov / LOOK_HOME[2]); this.w = LOOK.w.keys;
    this.aim(g.yaw + x * LOOK.rate.yaw * k * dt, g.pitch + y * LOOK.rate.pitch * k * dt, g.fov); return true;
  }
  // The gamepad's right stick, −1…1 with its dead zone taken out: the head stays turned as long as the stick is held over
  pad(x) { if (x === this.padX) return; this.padX = x; this.w = LOOK.w.pad; }

  // To a preset. `toggle` for the key that also leads back: a second press returns to where the pilot looked before
  preset(name) { const p = this.presets[name]; if (!p) return false; if (this.at !== name) this.back = { ...this.goal, at: this.at }; this.w = LOOK.w.go; this.aim(...p, name); return true; }
  toggle(name) { if (this.at !== name || !this.back) return this.preset(name); const b = this.back; this.back = null; this.w = LOOK.w.go; this.aim(b.yaw, b.pitch, b.fov, b.at); return true; }
  ahead() { return this.preset('home'); }

  update(dt) {
    const t = this.want(), w = this.w, e = Math.exp(-w * Math.max(0, dt));
    for (const k of ['yaw', 'pitch', 'fov']) {
      const d = this[k] - t[k], c = this.v[k] + w * d; let x = (d + c * dt) * e, v = (this.v[k] - w * c * dt) * e;
      if (x * d < 0 || (Math.abs(x) < 2e-3 && Math.abs(v) < 2e-2)) x = v = 0;   // a speed left from an older aim would carry it past
      this[k] = t[k] + x; this.v[k] = v;
    }
    return this;
  }
  moving() { const t = this.want(); return ['yaw', 'pitch', 'fov'].some((k) => this[k] !== t[k]); }

  // How far the eye has moved because the head turns about the neck and not about the eye: metres in the model's axes
  // (x nose, y up, z right wing), 0 looking ahead
  offset() {
    const [f, u] = LOOK.neck, y = this.yaw * DEG, p = this.pitch * DEG, reach = f * Math.cos(p) - u * Math.sin(p);
    return [reach * Math.cos(y) - f, f * Math.sin(p) + u * Math.cos(p) - u, reach * Math.sin(y)];
  }
  // 0 looking ahead … 1 clearly elsewhere: how much of the HUD to fade
  away() {
    const off = Math.acos(clamp(Math.cos(this.yaw * DEG) * Math.cos(this.pitch * DEG), -1, 1)) * RAD, t = clamp((off - LOOK.away[0]) / (LOOK.away[1] - LOOK.away[0]), 0, 1);
    return t * t * (3 - 2 * t);
  }
}
