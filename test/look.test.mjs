// Looking around from the pilot's seat (src/26-look.js): limits, the way to a preset, drags, keys, the gamepad, the head about
// the neck. Everything here is this project's own design, no outside source; the numbers are those of LOOK in the file.
// Run: node --test test/look.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';

const { LookAround, LOOK, LOOK_HOME, LOOK_LIMITS, DEG, RAD } = M;
const near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const ROW = { presets: { home: [0, 0, 58], panel: [0, -22, 34], left: [-75, -8, 62], right: [80, -10, 62] }, limits: { yaw: [-120, 130], pitch: [-60, 40], fov: [20, 75] } };
const run = (L, s, fps = 60, each = () => {}) => { const n = Math.round(s * fps); for (let i = 0; i < n; i++) { each(1 / fps); L.update(1 / fps); } return L; };

test('it starts looking ahead with the cockpit camera\'s own lens, with a row and without', () => {
  for (const L of [new LookAround(), new LookAround(null), new LookAround(ROW)]) {
    assert.deepEqual([L.yaw, L.pitch, L.fov, L.at], [...LOOK_HOME, 'home']); assert.deepEqual(L.offset().map((v) => Math.abs(v) < 1e-12), [true, true, true]); assert.equal(L.away(), 0); assert.equal(L.moving(), false);
  }
});

test('a preset: reached within a second, never passed, the same way at any frame rate', () => {
  for (const [name, [yaw, pitch, fov]] of Object.entries(ROW.presets)) {
    const L = new LookAround(ROW); assert.equal(L.preset(name), true); assert.equal(L.at, name);
    let last = [L.yaw, L.pitch, L.fov]; const want = [yaw, pitch, fov], from = last;
    for (let i = 0; i < 120; i++) { L.update(1 / 60); const now = [L.yaw, L.pitch, L.fov]; now.forEach((v, k) => { const up = Math.sign(want[k] - from[k]); assert.ok(up * (v - last[k]) >= -1e-9 && up * (want[k] - v) >= -1e-9, `${name} ${k}: ${last[k]} → ${v}, aim ${want[k]}`); }); last = now; if (i === 59) now.forEach((v, k) => near(v, want[k], 0.15, name)); }
    assert.deepEqual(last, want, 'and stands still there'); assert.equal(L.moving(), false);
  }
  const at = (fps) => { const L = new LookAround(ROW); L.preset('left'); run(L, 0.25, fps); return [L.yaw, L.pitch, L.fov]; }, a = at(240); for (const fps of [20, 60, 144]) at(fps).forEach((v, k) => near(v, a[k], 1e-9, `${fps} fps`));
  assert.equal(new LookAround(ROW).preset('nowhere'), false);
});

test('a new aim on the way: no swing past it, also with the speed of the way before', () => {
  const L = new LookAround(ROW); L.preset('right'); run(L, 0.12); assert.ok(L.v.yaw > 100); L.aim(L.yaw + 3, 0, 58); let top = 0; run(L, 1, 60, () => { top = Math.max(top, L.yaw); }); near(Math.max(top, L.yaw), L.goal.yaw, 1e-6);
});

test('the panel key: there, and back to where the pilot looked', () => {
  const L = new LookAround(ROW); L.aim(-30, 5, 50); L.settle(); L.toggle('panel'); run(L, 1.5); assert.deepEqual([L.yaw, L.pitch, L.fov, L.at], [0, -22, 34, 'panel']);
  L.toggle('panel'); run(L, 1.5); assert.deepEqual([L.yaw, L.pitch, L.fov, L.at], [-30, 5, 50, null]); L.toggle('panel'); assert.equal(L.at, 'panel', 'and there again');
  L.preset('left'); L.toggle('left'); assert.equal(L.at, 'panel', 'back is the last place before'); L.ahead(); assert.equal(L.at, 'home');
  L.drag(20, 0, 800, 600); assert.equal(L.at, null, 'a drag leaves the preset'); L.ahead(); run(L, 2); assert.deepEqual([L.yaw, L.pitch, L.fov], LOOK_HOME);
});

test('a drag: what is under the finger stays under it, at every zoom and picture size; limits hold', () => {
  for (const [w, h] of [[900, 650], [390, 412], [1800, 1300]]) for (const fov of [58, 24]) {
    const L = new LookAround(ROW); L.aim(0, 0, fov); L.settle(); const px = h / 20; L.drag(px, 0, w, h); L.settle();
    near(Math.tan(-L.yaw * DEG) * h / 2 / Math.tan(fov * DEG / 2), px, px * 0.01, 'the point has moved as far as the finger'); assert.ok(L.yaw < 0, 'pulled to the right: the head turns left');
    L.drag(0, px, w, h); L.settle(); assert.ok(L.pitch > 0, 'pulled down: the head goes up');
  }
  const L = new LookAround(ROW); for (let i = 0; i < 300; i++) L.drag(-90, -90, 900, 650); run(L, 1); assert.deepEqual([L.yaw, L.pitch], [130, -60]); L.drag(90, 0, 900, 650); assert.ok(L.goal.yaw < 130, 'it comes back at once from a limit');
  for (const bad of [[NaN, 0, 900, 650], [1, 1, 900, 0], [Infinity, 0, 900, 650]]) L.drag(...bad); run(L, 1); assert.ok([L.yaw, L.pitch, L.fov].every(Number.isFinite));
});

test('the wheel and a pinch zoom within the limits, and undo each other', () => {
  const L = new LookAround(ROW); L.wheel(-100); near(L.goal.fov, 58 * Math.exp(-0.12), 1e-9); L.wheel(100); near(L.goal.fov, 58, 1e-9); L.zoom(0.5); near(L.goal.fov, 29, 1e-9); L.zoom(2); near(L.goal.fov, 58, 1e-9);
  for (let i = 0; i < 40; i++) L.wheel(-300); assert.equal(L.goal.fov, 20); for (let i = 0; i < 40; i++) L.wheel(300); assert.equal(L.goal.fov, 75); L.zoom(0); L.zoom(NaN); assert.equal(L.goal.fov, 75);
});

test('held keys turn by time, not by frames, and slower through a long lens', () => {
  const at = (fps, fov = 58) => { const L = new LookAround(ROW); L.aim(0, 0, fov); L.settle(); run(L, 0.5, fps, (dt) => L.keys({ x: 1, y: -1 }, dt)); return [L.goal.yaw, L.goal.pitch]; };
  for (const fps of [30, 60, 144]) { near(at(fps)[0], LOOK.rate.yaw / 2, 1e-6); near(at(fps)[1], -LOOK.rate.pitch / 2, 1e-6); } near(at(60, 29)[0], LOOK.rate.yaw / 4, 1e-6);
  const L = new LookAround(ROW); assert.equal(L.keys({ x: 0, y: 0 }, 0.1), false); assert.equal(L.at, 'home', 'no key, nothing changed');
});

test('the gamepad looks aside while its stick is held over, and comes back', () => {
  const L = new LookAround(ROW); L.aim(-20, -5, 58); L.settle(); L.pad(0.5); run(L, 1.5); near(L.yaw, -20 + LOOK.padYaw / 2, 1e-6); L.pad(1); run(L, 1.5); near(L.yaw, Math.min(130, -20 + LOOK.padYaw), 1e-6); L.pad(0); run(L, 1.5); near(L.yaw, -20, 1e-6); near(L.pitch, -5, 1e-6);
});

test('the head turns about the neck: the eye keeps its distance from it, goes to the side it looks to and down with the look', () => {
  const [f, u] = LOOK.neck, r = Math.hypot(f, u); for (const [y, p] of [[90, 0], [-90, 0], [0, -60], [0, 40], [120, -30]]) {
    const L = new LookAround({ limits: { pitch: [-80, 80] } }); L.aim(y, p, 58); L.settle(); const [x, h, z] = L.offset(); near(Math.hypot(x + f, h + u, z), r, 1e-12, `${y}, ${p}`); assert.ok(Math.hypot(x, h, z) < 0.25); if (y) assert.equal(Math.sign(z), Math.sign(y));
  }
  const L = new LookAround(); L.aim(0, -60, 58); L.settle(); assert.ok(L.offset()[1] < 0 && L.offset()[0] > 0, 'looking down: forward and lower');
});

test('away: 0 over the runway ahead, 1 at the side, and only up on the way there', () => {
  const L = new LookAround(ROW), a = (y, p) => { L.aim(y, p, 58); L.settle(); return L.away(); }; assert.equal(a(4, -4), 0); assert.equal(a(60, 0), 1); assert.equal(a(0, -40), 1); let last = 0; for (let y = 0; y <= 40; y++) { const v = a(y, 0); assert.ok(v >= last); last = v; } near(a(16.5, 0), 0.5, 1e-9);
});

test('another cockpit: its own presets and limits, and the head ahead at once', () => {
  const L = new LookAround(ROW); L.preset('right'); run(L, 0.3); L.pad(1); L.seat({ presets: { home: [2, -4, 60] } }); assert.deepEqual([L.yaw, L.pitch, L.fov, L.at, L.moving()], [2, -4, 60, 'home', false]); assert.deepEqual(L.limits, LOOK_LIMITS); assert.equal(L.preset('left'), false);
});

test('a preset that leans over: the head goes there with the look, stays leaned while the pilot looks round, and sits up again', () => {
  const row = { ...ROW, presets: { ...ROW.presets, levers: [24, -60, 40, [-0.15, 0.08, 0.36]] } }, L = new LookAround(row), still = new LookAround(row); still.aim(24, -60, 40); still.settle(); const by = () => L.offset().map((v, k) => v - still.offset()[k]);
  L.preset('levers'); run(L, 0.1); assert.ok(L.z > 0.01 && L.z < 0.35 && L.moving(), 'on the way'); run(L, 1.5); assert.equal(L.moving(), false); by().forEach((v, k) => near(v, [-0.15, 0.08, 0.36][k], 1e-9, 'lean'));
  L.drag(30, 0, 900, 650); run(L, 0.5); assert.deepEqual([L.x, L.y, L.z], [-0.15, 0.08, 0.36], 'a drag turns the head only'); L.preset('left'); run(L, 2); assert.deepEqual([L.x, L.y, L.z], [0, 0, 0]);
  L.preset('levers'); run(L, 2); L.toggle('panel'); L.toggle('panel'); run(L, 2); assert.deepEqual([L.x, L.y, L.z, L.at], [-0.15, 0.08, 0.36, 'levers'], 'back with its lean');
});

test('a picture higher than wide: the preset made for it, as wide as it says through the lens of the page', () => {
  const lerp = (a, b, t) => a + (b - a) * t, { lookFov } = new Function('clamp', 'lerp', 'DEG', 'RAD', `'use strict';\n${fs.readFileSync(new URL('../src/87-flow.js', import.meta.url), 'utf8')}\nreturn { lookFov };`)(M.clamp, lerp, DEG, RAD);
  const L = new LookAround({ ...ROW, limits: { ...ROW.limits, fov: [10, 75] }, tall: { panel: [-9, -30, 20] } }), width = (aspect) => 2 * Math.atan(Math.tan(lookFov(L.fov, L.away(), aspect) * DEG / 2) * aspect) * RAD;
  for (const aspect of [0.4, 0.46, 0.6, 0.9]) { L.update(0.01, aspect); L.preset('panel'); run(L, 2); assert.deepEqual([L.yaw, L.pitch, L.at], [-9, -30, 'panel']); near(width(aspect), 20, 1e-6, `width at ${aspect}`); L.preset('home'); run(L, 2); assert.deepEqual([L.yaw, L.pitch, L.fov], LOOK_HOME, 'a look with nothing of its own for it'); }
  L.update(0.01, 1.6); L.preset('panel'); run(L, 2); assert.deepEqual([L.yaw, L.pitch, L.fov], ROW.presets.panel);
  L.update(0.01, 0.46); run(L, 2); near(width(0.46), 20, 1e-6, 'the phone is turned while the pilot looks at the panel'); L.update(0.01, 1.6); run(L, 2); assert.deepEqual([L.yaw, L.pitch, L.fov, L.at], [...ROW.presets.panel, 'panel']);
  L.drag(30, 0, 900, 650); run(L, 1); const free = L.yaw; L.update(0.01, 0.46); run(L, 1); assert.equal(L.yaw, free, 'the pilot\'s own look stays');
});
