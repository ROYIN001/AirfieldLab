// The light inside a cockpit (src/32-cabin.js): the sweep through the voxels against places whose light is known (open sky, a closed
// room, a window's solid angle), then every model file with a cockpit: the light only comes in by the glass, a footwell is darker than
// the glareshield, the displays light what is before them. The switch that keeps outside views as they are, the shader's text and the
// shadow box of SkySystem.frame run on small stand-ins for three.js; the pictures themselves were compared by hand (0 pixels differ outside).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openFile, read } from './lib/model.mjs';

const SRC = read('src/32-cabin.js'), NAMES = ['CABIN', 'CABIN_SUNS', 'CABIN_LOOSE', 'CABIN_SHADOW', 'CABIN_UNIFORMS', 'cabinDirs', 'cabinSunWeights', 'cabinBox', 'cabinSweep', 'cabinPack', 'cabinLamp', 'cabinSolve', 'cabinFrag', 'cabinShadow', 'lightCabin'];
const page = (names = {}) => new Function(...Object.keys(names), `'use strict';\n${SRC}\nreturn { ${NAMES} };`)(...Object.values(names));
const C = page();   // with nothing bound: no three.js, no DOM at the top level
const run = (g) => { let r; do r = g.next(); while (!r.done); return r.value; };
const close = (a, b, tol, what) => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b} ± ${tol}`);

// a box of walls, or a plate, as triangles: faces [axis, sign] left out in `without`
const plate = (a, b, c, d) => ({ pos: new Float32Array([...a, ...b, ...c, ...d]), idx: new Uint16Array([0, 1, 2, 0, 2, 3]) });
function room(lo, hi, without = []) {
  const out = []; for (let k = 0; k < 3; k++) for (const s of [0, 1]) {
    if (without.some(([a, b]) => a === k && b === s)) continue;
    const u = (k + 1) % 3, v = (k + 2) % 3, P = [[0, 0], [1, 0], [1, 1], [0, 1]].map(([i, j]) => { const p = []; p[k] = s ? hi[k] : lo[k]; p[u] = i ? hi[u] : lo[u]; p[v] = j ? hi[v] : lo[v]; return p; });
    out.push({ kind: 'wall', ...plate(...P) });
  }
  return out;
}
// what the shader reads (cabRead, cabE) at a point with a normal: the texture between its cells, lifted off the surface; `own` instead of the sky's: the bytes of
// the displays' or the sun's light, on the coarse grid
const LIFT = +SRC.match(/lift: ([\d.]+)/)[1];
function at(V, p, nrm, own = null) {
  const v = own ? V.low : V, data = own || V.data, c = p.map((x, k) => Math.min(v.n[k] - 1.5, Math.max(1.5, (x + nrm[k] * LIFT * V.h - v.lo[k]) / v.h)) - 0.5), i = c.map(Math.floor), f = c.map((x, k) => x - i[k]), t = [0, 0, 0, 0];
  for (let q = 0; q < 8; q++) {
    const o = [q & 1, q >> 1 & 1, q >> 2], w = o.reduce((s, b, k) => s * (b ? f[k] : 1 - f[k]), 1), j = 4 * (i[0] + o[0] + v.n[0] * (i[1] + o[1] + v.n[1] * (i[2] + o[2])));
    for (let k = 0; k < 4; k++) t[k] += w * data[j + k] / 255;
  }
  return Math.max(0, t[3] ** 2 * (1 + 2 * nrm.reduce((s, x, k) => s + x * (t[k] * 2 - 1), 0)));
}
const UP = [0, 1, 0], DOWN = [0, -1, 0], FWD = [1, 0, 0], AFT = [-1, 0, 0];

test('the directions cover the sphere evenly: weights 1, no direction left over, the same second moment on every axis', () => {
  for (const n of [24, 48, C.CABIN.dirs]) {
    const D = C.cabinDirs(n), sum = (f) => D.reduce((s, d) => s + d[3] * f(d), 0);
    assert.equal(D.length, n); close(sum(() => 1), 1, 1e-12, 'weights');
    for (let k = 0; k < 3; k++) { close(sum((d) => d[k]), 0, 1e-12, 'first moment'); for (let j = 0; j <= k; j++) close(sum((d) => d[k] * d[j]), k === j ? 1 / 3 : 0, n === 24 ? 0.03 : 0.012, `${n} directions, second moment ${k}${j}`); }
  }
});

test('open sky all round: every normal gets all of it, and four moments go into bytes and back', () => {
  const n = [8, 9, 10], N = 720, M = new Float32Array(4 * N);
  for (const d of C.cabinDirs(48)) C.cabinSweep(n, new Float32Array(N), null, new Uint8Array(N).fill(1), 1, d, d[3], M, null);
  const q = 4 * (4 + 8 * (4 + 9 * 5)); close(M[q], 1, 1e-5, 'mean'); for (let k = 1; k < 4; k++) close(M[q + k], 0, 1e-5, 'moment ' + k);
  const m = [0.0123, 0.012, -0.02, 0.004], out = C.cabinPack(new Float32Array([...m, 0, 0, 0, 0]), 1);
  const a = (out[3] / 255) ** 2; close(a, m[0], 5e-4, 'mean from its byte'); for (let k = 0; k < 3; k++) close(a * 2 * (out[k] / 127.5 - 1), m[k + 1], 1e-3, 'moment from its byte');
  assert.deepEqual([...out.slice(4)], [128, 128, 128, 0]);
});

test('light through a window: the solid angle it fills, from the side it is on', () => {
  // a 2 m room of cells of 5 cm with a hole of 0.8 × 0.6 m in its front wall, 0.9 m ahead; no light off the walls
  const h = 0.05, n = [42, 42, 42], N = 42 ** 3, solid = new Float32Array(N), open = new Uint8Array(N), M = new Float32Array(4 * N), q = (x, y, z) => x + 42 * (y + 42 * z), a = 0.4, b = 0.3;
  for (let y = 0; y < 42; y++) for (let z = 0; z < 42; z++) { open[q(41, y, z)] = 1; const Y = (y - 20.5) * h, Z = (z - 20.5) * h; if (Math.abs(Y) > b || Math.abs(Z) > a) solid[q(39, y, z)] = 1; }
  for (const d of C.cabinDirs(C.CABIN.dirs)) C.cabinSweep(n, solid, new Float32Array(5 * N), open, 1, d, d[3], M, null);
  const D = (39 - 20.5) * h, omega = 4 * Math.asin(a * b / Math.sqrt((a * a + D * D) * (b * b + D * D))); let m = 0, x = 0, y = 0;
  for (const j of [20, 21]) for (const k of [20, 21]) for (const i of [20, 21]) { m += M[4 * q(i, j, k)] / 8; x += M[4 * q(i, j, k) + 1] / 8; y += M[4 * q(i, j, k) + 2] / 8; }
  close(m / (omega / 4 / Math.PI), 1, 0.12, 'share of the sphere'); close(x / (2 * m), 0.94, 0.05, 'all of it from ahead'); close(y / m, 0, 0.12, 'none from above');
  assert.ok(M[4 * q(20, 2, 20)] < m && M[4 * q(3, 20, 20)] > 0 && M[4 * q(38, 2, 20)] < 0.2 * m, 'less on the floor, least right beside the window');
});

// a closed cockpit of plates, 2.4 × 1.6 × 1.4 m, with a windscreen, an instrument panel and a display on it
const EYE = [0, 0, 0], LO = [-1.2, -1, -0.7], HI = [1.2, 0.6, 0.7];
const cockpit = (glass) => [...room(LO, HI, [[0, 1]]), { kind: 'wall', ...plate([1.2, -1, -0.7], [1.2, -0.1, -0.7], [1.2, -0.1, 0.7], [1.2, -1, 0.7]) },
  { kind: glass ? 'glass' : 'wall', ...plate([1.2, -0.1, -0.7], [1.2, 0.6, -0.7], [1.2, 0.6, 0.7], [1.2, -0.1, 0.7]) },
  { kind: 'wall', ...plate([0.8, -1, -0.7], [0.8, -0.2, -0.7], [0.8, -0.2, 0.7], [0.8, -1, 0.7]) }, { kind: 'wall', ...plate([0.8, -0.2, -0.7], [1.2, -0.2, -0.7], [1.2, -0.2, 0.7], [0.8, -0.2, 0.7]) },
  { kind: 'screen', ...plate([0.78, -0.6, -0.5], [0.78, -0.6, 0.5], [0.78, -0.25, 0.5], [0.78, -0.25, -0.5]) }];

test('a cockpit of plates: lit by its windscreen alone, dark without it, brighter with pale walls; its display lights the pilot and not the back of the panel', () => {
  const V = run(C.cabinSolve(cockpit(true), EYE)), shut = run(C.cabinSolve(cockpit(false), EYE));
  assert.ok(V.sealed && shut.sealed); assert.ok(at(V, EYE, FWD) > 0.1, 'light at the eye');
  for (const [p, n] of [[EYE, FWD], [[1, -0.2, 0], UP], [[0, -1, 0], UP]]) assert.ok(at(shut, p, n) < 0.004, `no sky in a closed box: ${at(shut, p, n)}`);
  const top = at(V, [1, -0.2, 0], UP), face = at(V, [0.8, -0.4, 0], AFT), feet = at(V, [0.7, -1, 0], UP), inside = at(V, [1.0, -0.7, 0], UP);
  assert.ok(top > 3 * feet && top > 3 * face && face > 0.004 && feet > 0.01 && inside < 0.01, `glareshield ${top}, panel ${face}, footwell ${feet}, behind the panel ${inside}`);
  // the hull is one cell thick with the open sky behind it: under it, and along the edges of the aft wall, there is no bright rim; where three walls meet a little gets through
  const under = at(V, [0, 0.6, 0], DOWN); assert.ok(under < 0.35, `under the roof ${under}`);
  for (const [y, z] of [[0, 0.69], [0, -0.69], [0.59, 0], [-0.99, 0], [0.59, 0.69], [-0.99, -0.69]]) { const v = at(V, [-1.2, y, z], FWD), wall = at(V, [-1.2, y - 0.25 * (y > 0) + 0.25 * (y < -0.5), z - 0.25 * Math.sign(z)], FWD); assert.ok(v < (y && z ? 1.7 : 1.1) * wall && v > 0.2 * wall, `corner ${y}, ${z}: ${v}, the wall beside it ${wall}`); }
  assert.ok(at(V, [0.3, -0.4, 0], FWD, V.low.glow) > 0.05 && at(V, [0.3, -0.4, 0], AFT, V.low.glow) < 0.3 * at(V, [0.3, -0.4, 0], FWD, V.low.glow) && at(V, [1.0, -0.5, 0], AFT, V.low.glow) < 0.01, `glow ${[[[0.3, -0.4, 0], FWD], [[0.3, -0.4, 0], AFT], [[1.0, -0.5, 0], AFT]].map(([p, n]) => at(V, p, n, V.low.glow))}`);
  const was = C.CABIN.albedo; C.CABIN.albedo = 0.1; const black = run(C.cabinSolve(cockpit(true), EYE)); C.CABIN.albedo = was;
  assert.ok(at(V, [0, -1, 0], UP) > 1.02 * at(black, [0, -1, 0], UP) && at(V, [0.5, 0.6, 0], DOWN) > 1.15 * at(black, [0.5, 0.6, 0], DOWN), `light off the walls ${[[0, -1, 0], [0.5, 0.6, 0]].map((p, i) => [at(V, p, i ? DOWN : UP), at(black, p, i ? DOWN : UP)])}`);
  // the sun from ahead shines on the aft wall and comes back; from behind it stays out
  const S = (d) => { const k = C.CABIN_SUNS.findIndex((s) => s.every((v, i) => Math.abs(v - d[i] / Math.hypot(...d)) < 1e-9)), b = run(V.low.set(k)); return at(V, EYE, AFT, b); };
  assert.ok(S([1, 1, 0]) > 0.02 && S([-1, 1, 0]) < 0.006 && S([0, 1, 0]) < 0.006, `${S([1, 1, 0])} ${S([-1, 1, 0])}`);
});

test('the sun between its directions: shares that add up to 1 and change smoothly as it turns', () => {
  let was = null;
  for (let t = 0; t <= 360; t += 0.5) for (const y of [0.35]) {
    const a = t * Math.PI / 180, r = Math.sqrt(1 - y * y), w = C.cabinSunWeights([r * Math.cos(a), y, r * Math.sin(a)]);
    close(w.reduce((s, v) => s + v, 0), 1, 1e-9, 'sum at ' + t); assert.ok(w.filter((v) => v > 0).length <= 9);
    if (was) assert.ok(w.every((v, k) => Math.abs(v - was[k]) < 0.03), 'a step at ' + t); was = w;
  }
  C.CABIN_SUNS.forEach((d, k) => { const w = C.cabinSunWeights(d); assert.ok(w[k] > 0.65 && w[k] === Math.max(...w), `sun on ${d}: ${w[k]}`); });
});

// the parts of a model file as lightCabin takes them
function parts(name) {
  const m = openFile(JSON.parse(read(`data/models/${name}.json`))), P = [];
  for (const [k, node] of Object.entries(m.NODES)) {
    let q = k, loose = false; while (q && m.NODES[q].parent) { loose ||= C.CABIN_LOOSE.test(q); q = m.NODES[q].parent; } if (loose || node.n.mesh === undefined) continue;
    for (const p of m.json.meshes[node.n.mesh].primitives) {
      const mat = m.json.materials[p.material].name; if (/lens/.test(mat)) continue;
      const a = m.glb.accessor(p.attributes.POSITION).array, pos = new Float32Array(a.length); for (let i = 0; i < a.length; i += 3) pos.set(node.place([a[i], a[i + 1], a[i + 2]]), i);
      P.push({ kind: mat === 'AFL_glass' ? 'glass' : mat === 'AFL_display' ? 'screen' : 'wall', pos, idx: m.glb.accessor(p.indices).array });
    }
  }
  return { P, eye: (m.NODES.DATUM_PILOT_EYE || m.NODES.DATUM_EYE).at };
}
for (const name of ['trainer', 'c172s', 'da40', 'da42ng', 'da42_tae125', 'atr72_600', 'b738', 'a320ceo', 'a320neo']) test(`${name}: light by the windows only, dark under and behind the panel, glow before the displays`, () => {
  const { P, eye } = parts(name), t = performance.now(), g = C.cabinSolve(P, eye); let r, steps = 0; do { r = g.next(); steps++; } while (!r.done);
  const V = r.value, ms = performance.now() - t, lamp = C.cabinLamp(P, eye), x = lamp[0][0] + 0.12;   // x: the face of the topmost display
  assert.ok(V.sealed, 'the hull has a hole: the light would come in by it'); assert.ok(V.h >= 0.05 && V.h <= 0.1 && V.data.length / 4 < 60000, `${V.n} cells of ${V.h}`);
  assert.ok(ms < 1500 && steps > 100, `${ms.toFixed(0)} ms in ${steps} steps`);   // 0.12 to 0.17 s when alone on the machine; the bound only catches a slip
  const ahead = at(V, eye, FWD), shield = at(V, [x + 0.12, eye[1] - 0.1, eye[2]], UP), feet = at(V, [x - 0.1, eye[1] - 1.05, eye[2]], UP), aft = at(V, eye, AFT);
  assert.ok(ahead > 0.1 && ahead < 0.95, `ahead ${ahead}`); assert.ok(shield > 0.1 && feet < 0.55 * shield, `glareshield ${shield}, footwell ${feet}`); assert.ok(aft < ahead || name === 'trainer', `aft ${aft}`);   // the trainer's canopy runs on behind the front seat
  // the displays: light on what faces them from half a metre, next to none on what looks the same way as they do
  const knee = [x - 0.5, lamp[0][1] - 0.25, eye[2]], glow = at(V, knee, FWD, V.low.glow), back = at(V, knee, AFT, V.low.glow); assert.ok(glow > 0.02 && back < 0.6 * glow, `glow ${glow}, behind ${back}`);
  // the strip of the flood light: over the pilot's displays, under and ahead of the eye
  for (const p of lamp) assert.ok(p[0] > eye[0] + 0.1 && p[1] < eye[1] + 0.06, `${p} with the eye at ${eye}`); assert.ok(lamp[1][2] - lamp[0][2] > 0.2);
});

// ── lightCabin and SkySystem.frame, on a small stand-in for three.js (column-major 4×4 matrices of turns and shifts)
class V {
  constructor(...a) { this.set(...a); } set(...a) { ['x', 'y', 'z', 'w'].forEach((k, i) => { this[k] = a[i] ?? 0; }); return this; } copy(v) { return this.set(v.x, v.y, v.z, v.w); } clone() { return new V(this.x, this.y, this.z, this.w); }
  toArray(a = [], i = 0) { a[i] = this.x; a[i + 1] = this.y; a[i + 2] = this.z; return a; } dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; } multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); } normalize() { return this.multiplyScalar(1 / Math.hypot(this.x, this.y, this.z)); }
  crossVectors(a, b) { return this.set(a.y * b.z - a.z * b.y, a.z * b.x - a.x * b.z, a.x * b.y - a.y * b.x); } addScaledVector(v, s) { return this.set(this.x + v.x * s, this.y + v.y * s, this.z + v.z * s); }
  applyMatrix4({ e }) { const { x, y, z } = this; return this.set(...[0, 1, 2].map((i) => e[i] * x + e[i + 4] * y + e[i + 8] * z + e[i + 12])); } transformDirection({ e }) { const { x, y, z } = this; return this.set(...[0, 1, 2].map((i) => e[i] * x + e[i + 4] * y + e[i + 8] * z)).normalize(); }
  setFromMatrixPosition({ e }) { return this.set(e[12], e[13], e[14]); } fromBufferAttribute(a, i) { return this.set(...a.array.slice(3 * i, 3 * i + 3)); }
}
class M4 {
  constructor(p = [0, 0, 0], yaw = 0) { const c = Math.cos(yaw), s = Math.sin(yaw); this.e = [c, 0, -s, 0, 0, 1, 0, 0, s, 0, c, 0, ...p, 1]; } copy(m) { this.e = [...m.e]; return this; } clone() { return new M4().copy(this); }
  multiplyMatrices({ e: a }, { e: b }) { const e = []; for (let j = 0; j < 4; j++) for (let i = 0; i < 4; i++) e[4 * j + i] = [0, 1, 2, 3].reduce((s, k) => s + a[4 * k + i] * b[4 * j + k], 0); this.e = e; return this; }
  invert() { const a = this.e, t = [12, 13, 14].map((i) => a[i]); this.e = [a[0], a[4], a[8], 0, a[1], a[5], a[9], 0, a[2], a[6], a[10], 0, ...[0, 1, 2].map((i) => -(a[4 * i] * t[0] + a[4 * i + 1] * t[1] + a[4 * i + 2] * t[2])), 1]; return this; }
}
const SPOT = 'getSpotLightInfo( spotLight, geometryPosition, directLight );', Q3 = { Vector3: V, Vector4: V, Matrix4: M4, DoubleSide: 2, RGBAFormat: 'rgba', LinearFilter: 'linear', ShaderChunk: { lights_fragment_begin: `begin\n${SPOT}\nend` } };
Q3.Data3DTexture = class { constructor(data, width, height, depth) { Object.assign(this, { image: { data, width, height, depth }, version: 0 }); } set needsUpdate(v) { this.version += v; } };
const later = async (f, what) => { for (let i = 0; i < 400; i++) { if (f()) return; await new Promise((r) => setTimeout(r, 5)); } assert.fail(what); };

// the cockpit of plates as a model in the page: its meshes under `top`, one of them (pilotF) filling the place round the eye
function plane({ glass = true, extra = [] } = {}) {
  const said = [], SU = { uNight: { value: 0 }, uSunW: { value: new V(0, 1, 0) } }, P = page({ THREE: Q3, SU, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), lerp: (a, b, t) => a + (b - a) * t, console: { warn: (...a) => said.push(a.join(' ')) },
    enhance: (m, o) => { m.enhanced = o; return m; } });
  const mats = Object.fromEntries(['paint', 'palette', 'placard', 'label', 'display', 'glass', 'lens_red'].map((k) => ['AFL_' + k, { name: 'AFL_' + k, emissiveIntensity: k === 'display' ? 0.5 : undefined }])), at = new M4();
  const node = (name, parent, o = {}) => { const n = { name, parent, visible: true, children: [], userData: {}, matrixWorld: at, traverse(f) { f(n); n.children.forEach((c) => c.traverse(f)); }, traverseVisible(f) { if (n.visible) { f(n); n.children.forEach((c) => c.traverseVisible(f)); } }, ...o }; parent?.children.push(n); return n; };
  const group = node('group', null), top = node('top', group, { updateMatrixWorld() {}, localToWorld: (v) => v.applyMatrix4(at) }), mesh = (name, parent, { pos, idx }, mat) => node(name, parent, { isMesh: true, material: mats['AFL_' + mat], geometry: { attributes: { position: { array: pos, count: pos.length / 3 } }, index: { array: idx } } });
  for (const p of cockpit(glass)) mesh('cabin', top, p, { wall: 'palette', glass: 'glass', screen: 'display' }[p.kind]);
  const pilot = node('pilotF', top); for (const p of room([-0.2, -0.3, -0.2], [0.2, 0.2, 0.2])) mesh('', pilot, p, 'palette');
  for (const [k, p, m] of extra) mesh(k, top, p, m);
  const model = P.lightCabin({ top, byName: { DATUM_EYE: { matrixWorld: new M4(EYE) } }, mats }), info = { render: { frame: 0 } };
  // one picture: the camera at p in the axes of the aircraft
  const draw = (p, yaw = 0) => { info.render.frame++; const camera = { matrixWorld: new M4().multiplyMatrices(at, new M4(p, yaw)) }; mats.AFL_palette.onBeforeRender({ info }, null, camera); return camera; };
  return { P, SU, mats, model, cab: model.cabin, group, top, at, draw, said, info };
}

test('lightCabin: the materials of the inside take the light while the camera is inside, those of the skin never', async () => {
  const { mats, model, cab, top, draw, at, group, P, info } = plane(), on = () => cab.uniforms.uCabN.value.w;
  assert.deepEqual(Object.keys(mats).filter((k) => mats[k].enhanced), ['AFL_palette', 'AFL_placard', 'AFL_label', 'AFL_display']); assert.equal(model.cabin, top.userData.cabin); assert.equal(cab.display, mats.AFL_display);
  const keys = ['AFL_palette', 'AFL_display'].map((k) => mats[k].enhanced.key); assert.notEqual(...keys, 'the grain is another program'); assert.notEqual(mats.AFL_palette.enhanced.frag('#include <lights_physical_fragment>'), mats.AFL_label.enhanced.frag('#include <lights_physical_fragment>'));
  draw(EYE); assert.equal(on(), 0, 'as it was until the light is worked out'); assert.equal(cab.shadow(), null);
  await cab.ready; assert.ok(cab.box); const { uCabVol: { value: vol }, uCabLow: { value: low } } = cab.uniforms;
  for (const t of [vol, low]) { const { data, width, height, depth } = t.image; assert.equal(data.length, 4 * width * height * depth); assert.ok(t.version > 0 && t.format === 'rgba' && t.magFilter === 'linear'); }
  draw(EYE); assert.equal(on(), 1); assert.ok(cab.on); draw([0, 0, 4]); assert.equal(on(), 0, 'from beside the aircraft'); draw([-6, 2, 0]); assert.equal(on(), 0, 'from the chase view');
  // another camera inside the same picture (an environment, a mirror) is asked for itself
  draw(EYE); info.render.frame--; draw([0, 0, 4]); assert.equal(on(), 0); draw(EYE); assert.equal(on(), 1);
  // the aircraft flies away and turns: the camera inside stays inside, and a point of the view comes out in the model's axes
  at.copy(new M4([3000, 250, -4000], 2)); const c = draw([0.1, 0.05, -0.2], 0.5); assert.equal(on(), 1); const q = new V(0.3, 0.2, -1).applyMatrix4(c.matrixWorld).applyMatrix4(at.clone().invert()), v = new V(0.3, 0.2, -1).applyMatrix4(cab.uniforms.uCabM.value);
  for (const k of ['x', 'y', 'z']) close(v[k], q[k], 1e-9, 'point of the view'); c.matrixWorld = new M4(EYE);
  // the shadow map closes in on the cockpit, of the model in sight only
  const s = P.cabinShadow({ group }), mid = new V(0, -0.3, 0).applyMatrix4(at); assert.ok(Math.hypot(s.focus.x - mid.x, s.focus.y - mid.y, s.focus.z - mid.z) < 0.6, 'focus on the cockpit'); assert.deepEqual([s.R, s.depth, s.radius], [P.CABIN_SHADOW.R, P.CABIN_SHADOW.depth, P.CABIN_SHADOW.radius]);
  top.visible = false; assert.equal(P.cabinShadow({ group }), null);
  // and only there a skin throws its shadow with both faces
  const wall = top.children[0], face = (right) => { const depth = { side: 0 }; wall.onBeforeShadow(null, wall, null, { right }, null, depth); return depth.side; }; assert.equal(face(s.R), 2); assert.equal(face(45), 0); assert.equal(face(18), 0);
});

test('lightCabin: the pilot is no wall, a cockpit with no way in for the light is dark, a file it cannot read stays as it was', async () => {
  const lightOf = async (o) => { const p = plane(o); await p.cab.ready; const { data } = p.cab.uniforms.uCabVol.value.image, { lo, h, n } = p.cab.box; return at({ lo, h, n, data }, EYE, FWD); };
  assert.ok(await lightOf() > 0.1, 'the pilot round the eye would keep all light out'); assert.ok(await lightOf({ glass: false }) < 0.004);
  // the cockpit that works cuts its displays out of the model right after this: they still shine
  const cut = plane(); for (const o of cut.top.children) if (o.material?.name === 'AFL_display') o.geometry.index = { array: new Uint16Array(0) }; await cut.cab.ready; const own = cut.cab.uniforms.uCabLow.value.image.data; assert.ok(own.slice(own.length / 2).some((v, i) => i % 4 === 3 && v > 60), 'displays cut out');
  const bad = plane({ extra: [['cabin', { pos: new Float32Array(3), idx: undefined }, 'palette']] }); await bad.cab.ready; assert.equal(bad.cab.box, null); assert.match(bad.said.join(), /cockpit light not made/);
  bad.draw(EYE); assert.equal(bad.cab.uniforms.uCabN.value.w, 0);
});

test('lightCabin: flood light by night and by its knob, the glow with the displays, the sun off the walls as it turns', async () => {
  const { P, SU, mats, cab, draw } = plane(); await cab.ready; const U = cab.uniforms, flood = () => U.uCabFlood.value.x, glow = () => U.uCabScreen.value.y;
  draw(EYE); assert.equal(flood(), 0); const day = glow(); assert.ok(day > 0);
  SU.uNight.value = 1; draw(EYE); const night = flood(); assert.ok(night > 0.1 && U.uCabFlood.value.x > 2 * U.uCabFlood.value.z, 'warm'); assert.ok(glow() > 5 * day); const full = glow();
  P.CABIN_UNIFORMS.uCabBright.value = 0; draw(EYE); assert.equal(flood(), 0); close(glow(), full, 1e-12, 'the knob is for the flood light alone'); P.CABIN_UNIFORMS.uCabBright.value = 2; draw(EYE); close(flood(), 2 * night, 1e-9, 'twice');
  mats.AFL_display.emissiveIntensity = 0; draw(EYE); assert.equal(glow(), 0, 'displays off');
  // the sun's half of the low texture: dark at first, then made for the sun's place; the displays' half does not change
  const tex = U.uCabLow.value, half = tex.image.data.length / 2, L = U.uCabLowLo.value, box = { ...cab.box, low: { lo: L.toArray(), h: L.w, n: U.uCabLowN.value.toArray() } }, back = () => at(box, EYE, AFT, tex.image.data), own = tex.image.data.slice(half);
  assert.ok(own.some((v, i) => i % 4 === 3 && v > 60), 'the displays shine');
  SU.uSunW.value.set(1, 0.4, 0); await later(() => { draw(EYE); return back() > 0.02; }, 'no light of the sun off the walls'); for (let i = 0; i < 20; i++) { await new Promise((r) => setTimeout(r, 5)); draw(EYE); } const ahead = back(), version = tex.version;
  draw(EYE); assert.equal(tex.version, version, 'no upload while the sun stands');
  SU.uSunW.value.set(-1, 0.4, 0); draw(EYE); await later(() => { draw(EYE); return tex.version > version + 1; }, 'not made again'); for (let i = 0; i < 40; i++) { await new Promise((r) => setTimeout(r, 5)); draw(EYE); }
  assert.ok(back() < 0.25 * ahead, `sun from behind ${back()}, from ahead ${ahead}`); assert.deepEqual(tex.image.data.slice(half), own);
});

test('the shader: every piece finds its place in three.js\'s text, or says so', () => {
  const { P, said } = plane(), f = '#include <common>\nmain\n#include <normal_fragment_maps>\n#include <lights_physical_fragment>\n#include <lights_fragment_begin>\n#include <lights_fragment_maps>\n#include <lights_fragment_end>\n';
  for (const grain of [false, true]) {
    const t = P.cabinFrag(grain)(f), order = ['uniform highp sampler3D uCabVol', 'main', 'cabRead(-vViewPosition, normal);', '#include <lights_physical_fragment>', SPOT, 'directLight.color *= cabLamp(', '#include <lights_fragment_maps>', 'irradiance = cabTone(irradiance) * cabV', '#include <lights_fragment_end>'];
    order.reduce((from, k) => { const i = t.indexOf(k, from); assert.ok(i >= from, k); return i; }, 0); assert.equal(t.includes('dFdx(vViewPosition)'), grain); assert.doesNotMatch(t, /undefined|NaN|\$\{/);
    // outside the box nothing may change: every piece stands behind the switch
    for (const m of t.split('\n').filter((l) => /^if \(/.test(l))) assert.match(m, /^if \(cabIn > 0\.0\)/); assert.match(t, /if \(uCabN\.w < 0\.5\) return;/); assert.match(t, /return cabIn > 0\.0 \? mix\(1\.0, .*\) : 1\.0;/);
  }
  assert.deepEqual(said, []); Q3.ShaderChunk.lights_fragment_begin = 'another text'; P.cabinFrag(false)(f); Q3.ShaderChunk.lights_fragment_begin = `begin\n${SPOT}\nend`; assert.match(said.join(), /chunk changed/);
  // the model loader gives every model with a cockpit its light, and the aircraft's own paint has no part in it
  assert.match(read('src/71-model.js'), /return lightCabin\(\{ \.\.\.modelTree\(glb, mats, parts, title\), mats \}\)/);
});

test('SkySystem.frame: outside views keep their shadow box, a cockpit gets one whose bias follows its texel', () => {
  const SU = { uCloudAlt: { value: 1700 }, uCloud: { value: new V() } }, { SkySystem } = new Function('THREE', 'SU', `'use strict';\n${read('src/40-sky.js')}\nreturn { SkySystem };`)(Q3, SU);
  const run = (size) => {
    const cam = { updateProjectionMatrix() { this.made = (this.made || 0) + 1; } }, sun = { position: new V(), target: { position: new V(), updateMatrixWorld() {} }, shadow: { mapSize: { x: size }, camera: cam } }, sky = { dome: { position: new V() }, clouds: { position: new V() }, state: { sunDir: [0.6, 0.5, 0.62] }, sun };
    return { cam, sun, frame: (...a) => SkySystem.prototype.frame.call(sky, { position: new V(1, 2, 3) }, ...a), values: () => [cam.left, cam.right, cam.top, cam.bottom, cam.near, cam.far, sun.shadow.bias, sun.shadow.normalBias, sun.shadow.radius] };
  };
  const OUT = [-45, 45, 45, -45, 1, 8000, -0.00035, 0.04, 2.5];
  for (const size of [1024, 2048, 4096]) {
    const s = run(size), focus = new V(3000, 250, -4000), { R, depth, radius } = C.CABIN_SHADOW, px = 2 * R / size;
    s.frame(new V(), 45, 0); assert.deepEqual(s.values(), OUT); s.frame(new V(), 45, 0); assert.equal(s.cam.made, 1);
    s.frame(focus, R, 0, { focus, R, depth, radius }); const [l, r, , , near, far, bias, normalBias] = s.values(); assert.ok(r === R && l === -R && near === 4000 - depth && far === 4000 + depth);
    // the depth bias in metres: more than a texel's step on a wall that stands steep to the sun, less than a window frame is thick
    const m = -bias * (far - near); assert.ok(m > 0.4 * px && m < 0.0065 && normalBias > 1.5 * px && normalBias < 0.02, `${size}: bias ${m} m, along the normal ${normalBias} m, texel ${px} m`);
    const p = s.sun.target.position; assert.ok(Math.hypot(p.x - focus.x, p.y - focus.y, p.z - focus.z) < px, 'on the cockpit, to a texel'); close(Math.hypot(s.sun.position.x - p.x, s.sun.position.y - p.y, s.sun.position.z - p.z), 4000, 1e-6, 'the light');
    s.frame(new V(), 45, 0); assert.deepEqual(s.values(), OUT, 'and back');
  }
});
