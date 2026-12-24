// The Cb and TCU as drawn, src/42-cb.js, and what it takes from src/13-clouds.js: the body, the heaps and the limit on the lightning (plan P7;
// docs/research/04-weather.md §5.2, §7.2, §8.2). CbTowers runs as written on a small stand-in for three.js, so no shader runs here: the pictures are looked at
// by eye. Which storms stand where, and the pattern of the lightning itself, are in test/clouds.test.mjs.
// Run: node --test test/cb.test.mjs (about 2 s)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
const { cloudScene, cloudPack, readReport, cbBody, cbNoise, cbFlash, CbFlashGate, CB_TOWERS, CB_SHEAR, CB_NOISE, FLASH, CLOUD_MAX, CLOUD_LIT, DEG } = M;
const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (expect ${b} ± ${tol})`);
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function rngOf(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }   // mulberry32
// invented reports, issued at different times so that the storms differ
const cellsOf = (g, i = 0) => { const r = readReport(`VTBD ${String(1 + (i % 28)).padStart(2, '0')}${String(i % 24).padStart(2, '0')}00Z 21008KT ${g} 30/25 Q1008`, Date.UTC(2025, i % 12, 1 + (i % 28), (i % 24) + 1)); assert.equal(r.error, null); return cloudScene(r.state).cells; };
const STORMS = seq(200, (i) => [...cellsOf('4000 TSRA BKN018CB', i), ...cellsOf('9999 SCT018CB BKN020TCU', i)]).flat();

// ── the body and the heaps ──
test('the body of a cell: every tower stands with its foot inside the radius the lanes are kept free by, the tallest reaches the top, and all lean the way the anvil goes', () => {
  const shapes = new Set();
  for (const c of STORMS) {
    const { t, shear } = cbBody(c); assert.equal(t.length, CB_TOWERS); assert.deepEqual(cbBody(c), { t, shear }, 'the same storm, the same body'); shapes.add(t.flat().map((v) => v.toFixed(3)).join());
    for (const [x, z, r, top] of t) { assert.ok(r > 0.2 * c.r_m && Math.hypot(x, z) + r <= c.r_m * (1 + 1e-9), 'inside r_m'); assert.ok(top <= c.top_m + 1e-6 && top - c.base_m >= 1.2 * r - 1e-6, 'a top between its own width and the top of the cell'); }
    near(Math.max(...t.map((a) => a[3])), c.top_m, 1e-6, 'the main tower'); near(Math.hypot(...shear), CB_SHEAR * c.r_m, 1e-6, 'the lean');
    if (c.anvil) { const [e, n] = c.anvil.lean; near(shear[0] * e - shear[1] * n, Math.hypot(...shear) * Math.hypot(e, n), 1e-3 * c.r_m * c.anvil.r_m, 'toward the anvil (z is south)'); }
    // stepped: the towers are not one height, and the lower half is wider than the upper
    const high = t.filter((a) => a[3] > c.base_m + 0.6 * (c.top_m - c.base_m)).length; assert.ok(high >= 2 && high <= 4, `${high} high towers`);
  }
  assert.ok(STORMS.length > 900 && shapes.size === new Set(STORMS.map((c) => `${c.seed} ${c.r_m}`)).size, 'no two storms alike');
});
test('the heaps: one block of bytes that uses its whole range, repeats without a seam and is the same every time', () => {
  const S = CB_NOISE, N = cbNoise(); assert.ok(N instanceof Uint8Array && N.length === S ** 3); let lo = 255, hi = 0, sum = 0; for (const v of N) { lo = Math.min(lo, v); hi = Math.max(hi, v); sum += v; } assert.deepEqual([lo, hi], [0, 255]); assert.ok(sum / N.length > 90 && sum / N.length < 200);
  assert.deepEqual(cbNoise(32), cbNoise(32));
  // from one texel to the next the step is as large across the seam as inside, along each axis
  const at = (x, y, z) => N[(((z % S) * S + (y % S)) * S) + (x % S)], step = (axis, i) => { let s = 0; for (let a = 0; a < S; a++) for (let b = 0; b < S; b++) { const p = [a, b]; p.splice(axis, 0, i); const q = [...p]; q[axis]++; s += Math.abs(at(...p) - at(...q)); } return s / (S * S); };
  for (const axis of [0, 1, 2]) { const inside = seq(S - 1, (i) => step(axis, i)), seam = step(axis, S - 1); assert.ok(seam > 0.5 * Math.min(...inside) && seam < 1.5 * Math.max(...inside), `axis ${axis}: ${seam.toFixed(1)} (inside ${Math.min(...inside).toFixed(1)} to ${Math.max(...inside).toFixed(1)})`); }
});

// ── the limit on the lightning ──
// The moments the light rises on the screen, by the clock of someone who watches it: WCAG 2.3.1 allows three in any one second
const most = (up) => { let n = 0; up.forEach((a, i) => { let k = i; while (k < up.length && up[k] - a < 1) k++; n = Math.max(n, k - i); }); return n; };
test('the gate: while the clock runs evenly it shows the lightning as it is, at 144, 60, 20 and 5 frames a second', () => {
  for (const hz of [144, 60, 20, 5]) for (let s = 0; s < 6; s++) {
    const g = new CbFlashGate(), up = []; let was = 0, lit = 0;
    for (let i = 0; i < 300 * hz; i++) { const t = 7 + i / hz, f = g.at(t, s); if (i / hz > 1.001) assert.deepEqual(f, cbFlash(t, s)); else if (i / hz < 0.999) assert.equal(f.k, 0, 'the first second is dark'); if (f.k > was) up.push(t); was = f.k; lit += f.k > 0; }
    assert.ok(lit > 0 && most(up) <= FLASH.most, `${hz} Hz, storm ${s}: ${most(up)}`);
  }
});
test('the gate: never more than three flashes in a second, whatever the clock does and however often the weather changes', (t) => {
  // the light the gate gives, not the one the pattern has: count every rise, by a clock that only adds up the time that went by
  const run = (step, frames = 60000) => { const g = new CbFlashGate(), rnd = rngOf(11), up = []; let own = 0, last = 0, now = 0, was = 0, seed = 5, lit = 0; for (let i = 0; i < frames; i++) { ({ now, seed } = step({ now, seed, i, rnd })); if (now > last) own += now - last; if (Number.isFinite(now)) last = now; const { k } = g.at(now, seed); assert.ok(k >= 0 && k <= 1); if (k > was) up.push(own); was = k; lit += k > 0; } return { up, lit, n: most(up) }; };
  let T0 = 0; while (cbFlash(T0, 5).k === 0) T0 += 0.01;   // a flash begins here
  const cases = {
    'a tab that was hidden every few seconds': ({ now, rnd, seed }) => ({ now: now + (rnd() < 0.004 ? 60 * rnd() : 1 / 60), seed }),
    'a clock that hops back and forth inside a flash': ({ now, rnd, seed }) => ({ now: now + (rnd() < 0.3 ? 0.6 * (rnd() - 0.5) : 1 / 60), seed }),
    'the same tenth of a second again and again': ({ i, seed }) => ({ now: T0 + ((i % 7) - 3) / 60, seed }),
    'a clock with gaps (NaN)': ({ now, i, seed }) => ({ now: i % 3 ? (Number.isFinite(now) ? now : i / 60) + 1 / 60 : NaN, seed }),
    'a new report every half second': ({ now, i }) => ({ now: now + 1 / 60, seed: Math.floor(i / 30) }),
    'a new report every two seconds, or none': ({ now, i }) => ({ now: now + 1 / 60, seed: i % 720 < 600 ? Math.floor(i / 120) : null }),
  };
  for (const [name, step] of Object.entries(cases)) { const { n, lit } = run(step); t.diagnostic(`${name}: at most ${n} in a second, light in ${lit} of 60,000 frames`); assert.ok(n <= FLASH.most, `${name}: ${n}`); assert.equal(lit > 0, !/half second/.test(name), name); }   // a weather that changes every half second never gets out of the first dark second
  // the pattern alone does not hold when the clock hops: that is what the gate is for
  let was = 0, own = 0, now = 0, up = []; const rnd = rngOf(11); for (let i = 0; i < 60000; i++) { const d = rnd() < 0.3 ? 0.6 * (rnd() - 0.5) : 1 / 60; now += d; own += Math.max(d, 0); const { k } = cbFlash(now, 5); if (k > was) up.push(own); was = k; } assert.ok(most(up) > 3, `${most(up)} without the gate`);
});

// ── CbTowers on a stand-in for three.js ──
class V { constructor(...a) { this.set(...a); } set(...a) { ['x', 'y', 'z', 'w'].forEach((k, i) => { this[k] = a[i] ?? 0; }); return this; } get list() { return [this.x, this.y, this.z, this.w]; } }
class Mat { constructor() { this.elements = [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1]; } copy(m) { this.elements = [...m.elements]; return this; } setPosition(x, y, z) { this.elements.splice(12, 3, x, y, z); return this; } multiply() { return this; } }
class Obj { constructor(a = {}) { Object.assign(this, a); this.kids = []; } add(...o) { this.kids.push(...o); } }
class Mesh { constructor(geometry, material) { Object.assign(this, { geometry, material, renderOrder: 0, visible: true }); } }
const CLOCK = { ms: 0 }, NOISE = cbNoise();
function rig({ look = 'layers', lut = {}, size = [1600, 900], calm = null } = {}) {
  const four = () => ({ value: Array.from({ length: CLOUD_MAX }, () => new V()) }), SU = { uCbA: four(), uCbB: four(), uCbC: four(), uCbN: { value: 0 }, uCbTex: { value: null }, uCbDist: { value: null }, uCbOn: { value: new V(1, 1, 0, 1) }, uCbFl: { value: new V() }, uSkyAPn: { value: new V(0, 0, 32, 16) } };
  const log = { drawn: [], made: [], noise: 0 }, on = {};
  class RT { constructor(w, h, o) { Object.assign(this, { width: w, height: h, o, textures: [{ rt: this }, { rt: this }] }); log.made.push(this); } dispose() { this.gone = true; } }
  const THREE = { Vector2: V, Vector3: V, Vector4: V, Matrix4: Mat, Color: Obj, Mesh, Scene: Obj, BufferGeometry: class { setAttribute() {} setIndex() {} }, PlaneGeometry: Obj, Float32BufferAttribute: Obj, ShaderMaterial: Obj, Data3DTexture: class { constructor(d) { this.data = d; } }, WebGLRenderTarget: RT, HalfFloatType: 'half', UnsignedByteType: 'byte' };
  const renderer = {
    size, rt: 'screen', autoClear: true, xr: { enabled: true }, shadowMap: { autoUpdate: true }, domElement: { addEventListener: (k, f) => { on[k] = f; } }, clearCol: ['sky', 1],
    getDrawingBufferSize(v) { return v.set(...this.size); }, getRenderTarget() { return this.rt; }, getActiveCubeFace: () => 2, getActiveMipmapLevel: () => 1, getClearAlpha() { return this.clearCol[1]; }, getClearColor() { return this.clearCol[0]; }, setClearColor(...c) { this.clearCol = c; },
    setRenderTarget(rt, face = 0, mip = 0) { this.rt = rt; this.at = [face, mip]; }, clear() { this.wiped = this.rt; }, render(scene) { assert.ok(this.rt instanceof RT && this.wiped === this.rt && !this.autoClear && !this.xr.enabled && !this.shadowMap.autoUpdate); assert.deepEqual(this.clearCol, [0, 0]); log.drawn.push(scene); },
  };
  const names = { CLOUD_MAX, CLOUD_LIT, CB_TOWERS, CB_NOISE, DEG, cbBody, cloudPack, CbFlashGate }, group = new Obj();
  const K = new Function('THREE', 'SU', 'GLSL_PRELUDE', 'SKY_READ_GLSL', 'CLOUD_LOOK_GLSL', 'CB_FLASH_RGB', 'cldF', 'cbNoise', 'matchMedia', 'performance', ...Object.keys(names), `'use strict'; ${read('42-cb.js')}\nreturn { CbTowers, CB_FRAG, CB_LAY_FRAG, CB_STEPS, CB_PIXELS, CB_LIT, CB_LIT_TOP, CB_FLASH };`)(
    THREE, SU, '', () => '', '', 'vec3(1.0)', String, () => { log.noise++; return NOISE; }, calm ? (q) => { assert.equal(q, '(prefers-reduced-motion: reduce)'); return calm; } : undefined, { now: () => CLOCK.ms }, ...Object.values(names));
  return { ...K, SU, log, on, renderer, group, cb: new K.CbTowers(renderer, group, { look, lut }) };
}
const cam = (x = 0, y = 2, z = 0) => ({ position: { x, y, z }, updateMatrixWorld() {}, matrixWorld: { elements: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, x, y, z, 1] }, projectionMatrix: { elements: [1.2, 0, 0, 0, 0, 2, 0, 0, 0, 0, -1.00001, -1, 0, 0, -1, 0] }, projectionMatrixInverse: { elements: new Array(16).fill(0) } });
const light = (h) => ({ sun: [h / 1000, 1, 1], amb: [0.2, 0.3, 0.4] });

test('no storm costs nothing: no noise, no picture, no drawing; the last storm gone, its picture and its flash go too', () => {
  const { cb, SU, log, group } = rig(); cb.set([]); cb.light(light, 0); cb.draw(cam(), 0); assert.deepEqual([log.drawn.length, log.made.length, log.noise, cb.lay.visible, SU.uCbN.value, SU.uCbOn.value.z], [0, 0, 0, false, 0, 0]); assert.deepEqual(group.kids, [cb.lay], 'the sheet the meter times is there from the start');
  cb.set(cellsOf('4000 TSRA BKN018CB')); cb.light(light, 0); cb.draw(cam(), 0); assert.deepEqual([log.drawn.length, log.made.length, log.noise, cb.lay.visible, SU.uCbN.value, SU.uCbOn.value.z], [1, 1, 1, true, 3, 1]); assert.ok(SU.uCbTex.value.rt === log.made[0] && SU.uCbDist.value.rt === log.made[0] && SU.uCbTex.value !== SU.uCbDist.value);
  SU.uCbFl.value.w = 0.6; cb.set([]); cb.draw(cam(5), 1); assert.deepEqual([log.drawn.length, cb.lay.visible, SU.uCbN.value, SU.uCbOn.value.z, SU.uCbFl.value.w, SU.uCbTex.value, SU.uCbDist.value, log.made[0].gone, cb.target], [1, false, 0, 0, 0, null, null, true, null]);
  cb.set(cellsOf('9999 FEW018CB')); cb.draw(cam(), 2); assert.equal(log.noise, 1, 'the heaps are made once'); assert.deepEqual(cb.hulls.map((h) => h.mesh.visible), [true, false, false]);
});
test('the small picture: at most half as wide as the page and no more pixels than its level allows, in half floats on the physical sky, in bytes without', () => {
  for (const [look, most] of [['layers', 0.35e6], ['volume', 0.9e6]]) for (const [w, h] of [[640, 360], [1600, 900], [3840, 2160], [900, 1900]]) {
    const { cb, log, SU, CB_PIXELS, CB_STEPS } = rig({ look, size: [w, h] }); assert.equal(CB_PIXELS[look], most); cb.set(cellsOf('9999 FEW018CB')); cb.draw(cam(), 0); const [t] = log.made, k = Math.min(0.5, Math.sqrt(most / (w * h)));
    near(t.width, k * w, 0.51, `${w}×${h}`); near(t.height, k * h, 0.51, 'its height'); assert.deepEqual([t.o.count, t.o.type, t.o.depthBuffer], [2, 'half', false]); assert.deepEqual(SU.uCbOn.value.list.slice(0, 3), [1 / w, 1 / h, 1]); assert.equal(cb.hulls[0].mesh.material.defines.CB_N, CB_STEPS[look].CB_N);
    near(cb.own.uPix.value, 2 / (2 * t.height), 1e-12, 'the angle of a pixel'); assert.deepEqual(cb.apn.list, [1 / t.width, 1 / t.height, 32, 16], 'the table of the haze is read by the place in the small picture');
  }
  // bytes hold 0 to 1: the distance goes in as a share of CB_FAR, under a root, and comes back within 300 m at 15 km
  const Rn = read('30-render.js'), far = +Rn.match(/const float CB_FAR = ([\d.]+);/)[1]; assert.match(read('42-cb.js'), /outDist = vec4\(sqrt\(min\(dist \/ CB_FAR, 1\.0\)\) \* sum, 0\.0, 0\.0, sum\);/); assert.match(Rn, /dist = e\.r \/ max\(e\.a, 1e-4\); dist \*= dist \* CB_FAR;/);
  for (let d = 300; d < 40000; d += 137) near((Math.round(255 * Math.sqrt(d / far)) / 255) ** 2 * far, d, 40 + d / 55, 'the distance in a byte');
  const { cb, log } = rig({ lut: null }); cb.set(cellsOf('9999 FEW018CB')); cb.draw(cam(), 0); assert.equal(log.made[0].o.type, 'byte'); assert.ok(!('USE_SKYLUT' in cb.lay.material.defines) && !('USE_SKYLUT' in cb.hulls[0].mesh.material.defines));
});
test('drawn again only when something in it changed, and the renderer is given back as it was', () => {
  const { cb, log, renderer, on } = rig(), n = () => log.drawn.splice(0).length; renderer.rt = 'page'; cb.set(cellsOf('9999 SCT018CB')); cb.light(light, 0);
  const step = (want, msg, c = cam(), now = 0) => { cb.draw(c, now); assert.equal(n(), want, msg); };
  step(1, 'the first frame'); assert.deepEqual([renderer.rt, renderer.at, renderer.autoClear, renderer.xr.enabled, renderer.shadowMap.autoUpdate, renderer.clearCol], ['page', [2, 1], true, true, true, ['sky', 1]]);
  step(0, 'at rest'); step(0, 'an hour later: no thunder in the report', cam(), 3600); step(1, 'the camera moved', cam(0.1)); step(0, 'at rest again', cam(0.1));
  cb.light(light, 0.5); step(1, 'another light', cam(0.1)); renderer.size = [1200, 900]; step(1, 'another size', cam(0.1)); assert.ok(log.made[0].gone && log.made.length === 2); on.webglcontextrestored(); step(1, 'a restored context', cam(0.1)); assert.ok(log.made.length === 3 && !log.made[1].gone, 'a new picture; the old one went with the context'); cb.set(cellsOf('9999 SCT018CB', 3)); step(1, 'other storms', cam(0.1));
  // a window that grows by the same factor in width and height, over the limit of pixels: the same small picture, read at other places of the page's
  const big = rig({ size: [3840, 2160] }); big.cb.set(cellsOf('9999 SCT018CB')); big.cb.draw(cam(), 0); big.renderer.size = [2880, 1620]; big.cb.draw(cam(), 0); assert.equal(big.log.made.length, 1); assert.deepEqual(big.SU.uCbOn.value.list.slice(0, 2), [1 / 2880, 1 / 1620]);
  // the page draws nothing while its picture is out of sight, and the camera flies on: the next picture is drawn for the place where the camera is by then, and only three.js would
  // bring its matrix up to date, after the storms (with the analytic sky nothing else does)
  const c = cam(0.1), m = [...cam(40, 90, -7).matrixWorld.elements]; c.updateMatrixWorld = () => { c.matrixWorld.elements = m; }; step(1, 'after a while out of sight', c); assert.deepEqual([...cb.lay.material.uniforms.uCam.value.list.slice(0, 3)], [-m[8], -m[9], -m[10]]); step(0, 'at rest there', c);
});
test('the uniforms: where a storm stands, its body and its light at every height; the farther storm is drawn first', () => {
  const { cb, SU, CB_LIT, CB_LIT_TOP } = rig(), cells = cellsOf('4000 TSRA BKN018CB', 2), P = cloudPack({ layers: [], cells }); cb.set(cells); const heights = []; cb.light((h) => { heights.push(h); return light(h); }, 1); cb.draw(cam(), 0);
  cells.forEach((c, i) => { assert.deepEqual([SU.uCbA, SU.uCbB, SU.uCbC].map((u) => u.value[i].list), ['celA', 'celB', 'celC'].map((k) => [...P[k].slice(4 * i, 4 * i + 4)])); const u = cb.hulls[i].u; assert.deepEqual(u.uT.value.map((v) => v.list), cbBody(c).t); assert.ok(u.uA.value === SU.uCbA.value[i] && u.uB.value === SU.uCbB.value[i] && u.uC.value === SU.uCbC.value[i]); });
  assert.deepEqual(heights, seq(CB_LIT, (i) => (i * CB_LIT_TOP) / (CB_LIT - 1)), 'from the ground to above the highest top'); assert.ok(CB_LIT_TOP >= M.CB.top.CB[1]); near(cb.own.uSunH.value[CB_LIT - 1].x, 16, 1e-9, 'the sun up there'); assert.ok(cb.own.uCity.value.x > cb.own.uCity.value.z && cb.own.uCity.value.z > 0, 'the city, orange, at night'); cb.light(light, 0); assert.equal(cb.own.uCity.value.x, 0, 'not by day');
  const far = (x, z) => cells.map((c, i) => [Math.hypot(c.e - x, -c.n - z), cb.hulls[i].mesh.renderOrder]).sort((a, b) => b[0] - a[0]).map((a) => a[1]); for (const [x, z] of [[0, 0], [25000, 3000], [-9000, 30000]]) { cb.draw(cam(x, 2, z), 0); const o = far(x, z); assert.deepEqual(o, [...o].sort((a, b) => a - b), 'far to near'); }
});
test('the light on a storm after sunset: the red up there spread over the heights beside it and less pure, by the same light in all; by day untouched', () => {
  const { cb, CB_LIT } = rig(), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2], at = (f) => { cb.light((h) => ({ sun: f(h), amb: [1, 1, 1] }), 0); return cb.own.uSunH.value.map((v) => [v.x, v.y, v.z]); }; cb.set(cellsOf('9999 SCT018CB'));
  const day = (h) => [10 + h / 1600, 8 + h / 1600, 5]; at(day).forEach((c, i) => c.forEach((x, k) => near(x, day((i * 16000) / (CB_LIT - 1))[k], 1e-9, `by day ${i}`)));
  const red = (h) => (h > 9000 ? [6, 2, 0.4] : [0, 0, 0]), got = at(red), first = got.findIndex((c) => lum(c) > 0), full = seq(CB_LIT, (i) => red((i * 16000) / (CB_LIT - 1))), edge = full.findIndex((c) => lum(c) > 0);
  assert.equal(first, edge - 1, 'the light reaches one height lower'); assert.ok(lum(got[first]) < 0.3 * lum(red(16000))); const top = got.at(-1); near(lum(top), lum(red(16000)), 1e-9, 'as bright as before'); near(top[0] - top[2], 0.6 * 5.6, 1e-9, 'its colour three fifths as strong');
});
test('lightning on the screen: only with thunder in the report, inside the tower, by the clock on the wall, at most three flashes in a second', (t) => {
  // ten minutes at 60 pictures a second, asked as the page asks: with the camera alone
  const watch = (g, o = {}, frames = 36000, dt = () => 1000 / 60) => { const r = rig(o), cells = cellsOf(g, 4), up = []; r.cb.set(cells); r.cb.light(light, 1); let was = 0, lit = 0; CLOCK.ms = 5000; for (let i = 0; i < frames; i++) { CLOCK.ms += dt(i); r.cb.draw(cam()); o.each?.(i, r); const u = r.cb.hulls.map((h) => h.u.uFlash.value), k = u[0].w; assert.ok(u.slice(1).every((v) => v.w === 0)); near(r.SU.uCbFl.value.w, k, 0, 'the layers take the same light'); if (k > 0) { lit++; const c = cells[0]; assert.ok(Math.hypot(u[0].x, u[0].z) < c.r_m && u[0].y >= c.base_m && u[0].y <= c.top_m, 'inside the tower'); near(r.SU.uCbFl.value.x, c.e + u[0].x, 1e-6, 'its place'); near(r.SU.uCbFl.value.z, u[0].z - c.n, 1e-6, 'its place'); assert.ok(k <= r.CB_FLASH.light); } if (k > was) up.push(CLOCK.ms / 1000); was = k; } return { lit, up, n: most(up), drawn: r.log.drawn.length }; };
  for (const g of ['9999 FEW018CB', '4000 SHRA BKN018CB', '9999 SCT020TCU']) assert.deepEqual([watch(g).lit, watch(g).drawn], [0, 1], g);
  for (const g of ['4000 TSRA BKN018CB', '9999 VCTS FEW018CB']) { const w = watch(g); t.diagnostic(`${g}: ${w.up.length} flashes in ten minutes, at most ${w.n} in a second`); assert.ok(w.up.length > 20 && w.n <= 3); }
  // a tab that was hidden for up to two minutes, again and again, and pictures that stall
  const rnd = rngOf(3), w = watch('4000 TSRA BKN018CB', {}, 60000, () => (rnd() < 0.01 ? 120000 * rnd() : rnd() < 0.1 ? 400 * rnd() : 1000 / 60)); assert.ok(w.up.length > 20 && w.n <= 3, `${w.n}`);
  // less motion asked for: none; and it is read at every picture, so it holds from the moment it is asked
  assert.equal(watch('4000 TSRA BKN018CB', { calm: { matches: true } }).lit, 0); const calm = { matches: false }; let late = 0; watch('4000 TSRA BKN018CB', { calm, each: (i, r) => { if (i === 18000) calm.matches = true; if (i > 18000) late += r.SU.uCbFl.value.w; } }); assert.equal(late, 0);
  // a storm with thunder replaced by one without, in the middle of a flash
  const r = rig(); r.cb.set(cellsOf('4000 TSRA BKN018CB', 4)); let now = 0; do r.cb.draw(cam(), now += 1 / 60); while (!(r.SU.uCbFl.value.w > 0) && now < 600); assert.ok(now < 600); r.cb.set(cellsOf('9999 FEW018CB', 4)); r.cb.draw(cam(), now + 1 / 60); assert.equal(r.SU.uCbFl.value.w, 0);
});

// ── the shaders and the wiring ──
test('the readings of a texture in the shaders are those of the table at the head of the file', () => {
  const { CB_FRAG: F, CB_STEPS } = rig(), n = (t) => (t.match(/texture(Lod|2D)?\(/g) ?? []).length, body = (a, b) => F.slice(F.indexOf(a), F.indexOf(b, F.indexOf(a) + a.length)), map = body('float cbMap(vec3 p, float pix, out', '\nfloat cbMap(vec3 p, float pix) {'), heaps = n(map.slice(map.indexOf('if (pix > 0.0 && d < 1800.0)'))), anvil = n(map) - heaps, main = F.slice(F.indexOf('void main()'));
  assert.deepEqual([anvil, heaps], [1, 2]); assert.match(map, /if \(uB\.w > 0\.0\) \{[^\n]*\n[^\n]*textureLod\(uCldTex/, 'the anvil only where there is one');
  const march = main.slice(main.indexOf('for (int i = 0; i < CB_N; i++)'), main.indexOf('float alpha =')); assert.equal(march.match(/cbMap\(/g).length, 1); assert.equal(n(march), 0);
  const lit = main.slice(main.indexOf('if (alpha > 0.002)'), main.indexOf('// ── the rain')), calls = [...lit.matchAll(/cbMap\((?:[^()]|\([^()]*\))*, (pix|[\d.]+)\)/g)].map((m) => m[1]), near1 = calls.filter((p) => p !== '0.0').length, plain = calls.length - near1; assert.deepEqual([calls.length, plain], [lit.match(/cbMap\(/g).length, 2]);
  const rain = main.slice(main.indexOf('// ── the rain')); assert.match(rain, /for \(int i = 0; i < 5; i\+\+\)/); assert.equal(n(rain), 1);
  const head = read('42-cb.js').split('const CB_STEPS')[0]; assert.match(head, new RegExp(`//   a step +${anvil + heaps} near a Cb \\(${heaps} of the heaps, ${anvil} of the anvil\\), ${anvil} far from it; near a TCU ${heaps}, far from it 0; at most CB_N steps\\n//   the light +at most ${near1 * (anvil + heaps) + plain * anvil} near a Cb, ${near1 * heaps} near a TCU, once\\n//   the rain +5\\n`));
  assert.ok(CB_STEPS.layers.CB_N < CB_STEPS.volume.CB_N); assert.doesNotMatch(F, /skyDither|bn\(|pcg2d|hash/, 'no random shift that would crawl');
});
test('the wiring: drawn before the picture, with no clock of the flight; lights, layers, the ground and the aircraft know the storms', () => {
  const A = read('90-app.js'), R = read('30-render.js'), Li = read('60-lights.js'), C = read('41-clouds.js'), CB = read('42-cb.js');
  assert.match(A, /sky\.updateLuts\(camera\); meter\.end\('sky'\);\s*meter\.begin\('clouds'\); sky\.clouds\.draw\(camera\); meter\.end\('clouds'\);\s*renderer\.render\(scene, camera\);/); assert.equal(A.split('clouds.draw(camera);').length, 3, 'there and for the PNG'); assert.equal(A.split('clouds.draw(').length, 3, 'and neither gives a time: the flight can be warped, the clock on the wall cannot');
  // the PNG button stands under the picture on a phone, where nothing is drawn while the picture is out of sight: the storms (and the haze) of a weather chosen there are not drawn yet
  assert.match(A, /btn\.onclick = \(\) => \{\n[^\n]*\n\s*sky\.updateLuts\(camera\); sky\.clouds\.draw\(camera\); renderer\.render\(scene, camera\);\n/);
  assert.match(CB, /draw\(camera, now = performance\.now\(\) \/ 1000\)/); for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) if (f !== '13-clouds.js') assert.doesNotMatch(read(f), /\bcbFlash\(/, `${f}: the pattern is shown only through the gate`);
  assert.match(Li, /I \*= cbClear\(gl_Position, dist\);/); for (const k of ['uCbTex', 'uCbDist', 'uCbOn']) assert.ok(Li.includes(`${k}: SU.${k}`), k); assert.ok(Li.indexOf('gl_Position = projectionMatrix * mv;') < Li.indexOf('cbClear(gl_Position'), 'after the place is known');
  // the glow of a far flash: on the layers and, in their gaps, on the sky; at night only, and half as bright 12 degrees from the storm, so it never fills a picture 60 degrees wide
  assert.match(C, /if \(uCbFl\.w > 0\.0\) col \+= cbGlow\(d\)/); assert.match(CB, /if \(uCbFl\.w > 0\.0\) \{ vec3 g = cbGlow\(d\);/); const pow = +C.match(/uCbFl\.w \* uNight \* uNight \* 0\.16 \* pow\(max\(dot\(d, [^)]*\)\), 0\.0\), ([\d.]+)\)/)[1]; near(Math.cos(12 * DEG) ** pow, 0.5, 0.03, 'its half width');
  assert.match(R, /return uCbN > 0\.5 \? k \* cbSun\(wp\) : k;/, 'the shadow on the ground and on everything lit'); assert.match(C, /if \(uCbN > 0\.5\) shade = cbSun\(cameraPosition \+ p\);/, 'and on the layers'); assert.match(C, /if \(uCbOn\.z > 0\.5\) \{ float far; vec4 cb = cbPixel\(d, far\);/);
});
