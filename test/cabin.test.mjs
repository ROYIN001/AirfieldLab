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
  // the two sides of the roof, one cell thick: the sky above it, the cockpit under it
  assert.ok(at(V, [0, 0.6, 0], UP) > 0.8 && at(V, [0, 0.6, 0], DOWN) < 0.35, `${at(V, [0, 0.6, 0], UP)} on the roof, ${at(V, [0, 0.6, 0], DOWN)} under it`);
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
