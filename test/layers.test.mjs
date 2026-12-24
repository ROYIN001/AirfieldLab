// The cloud layers as drawn, src/41-clouds.js (plan P7; docs/research/04-weather.md §7.2, §7.5, §7.6): what CloudSystem hands to the shaders and in which order
// the layers are drawn, run as written on a small stand-in for three.js. The pattern, the shape and the light are in test/clouds.test.mjs, the light of
// the physical sky in test/skylut.test.mjs, the picture in the screenshot sets (test/shots.mjs measures the contrast between cloud and gap).
// Run: node --test test/layers.test.mjs (about 1 s)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
const { cloudScene, cloudShare, readReport, QUALITY, QUALITY_BUILT, CLOUD_MAX, FT } = M;
const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} (expect ${b} ± ${tol})`);
const NOISE = M.cloudNoise(), MIPS = M.cloudMips(NOISE);
class V { constructor(...a) { this.set(...a); } set(...a) { ['x', 'y', 'z', 'w'].forEach((k, i) => { this[k] = a[i] ?? 0; }); return this; } get list() { return [this.x, this.y, this.z, this.w]; } }
class Obj { constructor(a = {}) { Object.assign(this, a); this.kids = []; } add(...o) { this.kids.push(...o); } }
class Geo { constructor() { this.attributes = {}; } setAttribute(k, a) { this.attributes[k] = a; } setIndex(i) { this.index = i; } setDrawRange(a, n) { this.range = [a, n]; } }
class Mesh { constructor(geometry, material) { Object.assign(this, { geometry, material, position: new V(), scale: new V(1, 1, 1), renderOrder: 0 }); } }
class Towers { constructor(renderer, group, o) { Object.assign(this, { renderer, group, o, cells: [], log: [], lay: new Mesh() }); } set(c) { this.cells = c; this.log.push(['set', c.length]); } light(at, night) { this.at = at; this.log.push(['light', night]); } draw(...a) { this.log.push(['draw', ...a]); } }   // CbTowers (test/cb.test.mjs)
function rig(look = 'layers', renderer = null) {
  const four = () => ({ value: Array.from({ length: CLOUD_MAX }, () => new V()) }), SU = { uCldTex: {}, uCldN: { value: new V() }, uCldA: four(), uCldB: four(), uCldC: four(), uCldD: four(), uCldIn: { value: new V() }, uCldInC: { value: new V() } };
  const THREE = { Group: Obj, Mesh, BufferGeometry: Geo, Vector3: V, ShaderMaterial: Obj, DataTexture: class { constructor(d) { this.data = d; } }, Float32BufferAttribute: class { constructor(a, n) { this.array = a; this.itemSize = n; } } };
  const names = ['CLOUD_NOISE', 'CLOUD_SHAPE', 'CLOUD_LIT', 'CLOUD_BASE_SOFT', 'CLOUD_FOOT', 'CLOUD_WISP', 'CLOUD_WIDE', 'CLOUD_MAX', 'cloudShape', 'cloudShare', 'cloudAt', 'cloudRho', 'cloudTop', 'cloudLight'];
  const K = new Function('THREE', 'SU', 'cloudNoise', 'cloudMips', 'cldF', 'GLSL_PRELUDE', 'SKY_READ_GLSL', 'CbTowers', 'smoothstep', ...names, `'use strict'; ${read('41-clouds.js')}\nreturn { CloudSystem, CLOUD_FRAG, CLOUD_STEPS, CLOUD_R, cloudDrum };`)(
    THREE, SU, () => NOISE, () => MIPS, String, '', () => '', Towers, (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); }, ...names.map((n) => M[n]));
  const world = new Obj(), sys = new K.CloudSystem(world, { look, renderer }); return { ...K, SU, world, sys };
}
const report = (g, wind = '21008KT') => { const r = readReport(`VTBD 100500Z ${wind} ${g} 31/23 Q1009`, Date.UTC(2026, 11, 10, 6)); assert.equal(r.error, null); return cloudScene(r.state); };
const day = () => ({ sun: [10, 9, 8], amb: [2, 3, 4] }), cam = (y, x = 0, z = 0) => ({ position: new V(x, y, z) }), at3 = (y, x = 9e3, z = 0) => new V(x, y, z);   // the eye; the aircraft, by default far from it

test('levels: one layer at low, up to three above it, each with the shader of its level, and a cost that is known', () => {
  const scene = report('9999 FEW010 SCT030 BKN100');
  for (const [q, n] of [['low', 1], ['medium', 3], ['high', 3]]) {
    const { sys, SU, CLOUD_STEPS } = rig(QUALITY[q].clouds), S = cloudScene(readReport('VTBD 100500Z 21008KT 9999 FEW010 SCT030 BKN100 31/23 Q1009', Date.UTC(2026, 11, 10, 6)).state, { features: QUALITY_BUILT[q] });
    sys.set(S, 20000); assert.equal(sys.meshes.length, n, q); assert.deepEqual(sys.meshes.map((m) => m.visible), Array(n).fill(true)); assert.deepEqual(SU.uCldN.value.list.slice(0, 2), [n, Math.min(n, 2)], 'at most the two lowest draw a shadow');
    for (const [k, v] of Object.entries(CLOUD_STEPS[QUALITY[q].clouds])) assert.equal(sys.layers[0].mat.defines[k], v, `${q}: ${k}`);
    S.layers.forEach((l, i) => { const [z, base, top, w] = SU.uCldA.value[i].list; near(base, l.base_m, 1e-9, 'its base'); near(top, l.base_m + l.thick_m, 1e-9, 'its top'); near(w, 1 / l.tile_m, 1e-12, 'its pattern'); assert.ok(z < M.cloudZ(l.cover)); near(SU.uCldD.value[i].w, cloudShare(l.cover), 1e-12, 'its share'); });
    near(SU.uCldA.value[0].y, 1000 * FT, 1e-9, `${q}: the lowest one at the height of the report`);
    sys.set({ ...scene, layers: [] }, 20000); assert.ok(sys.meshes.every((m) => !m.visible)); assert.equal(SU.uCldN.value.x, 0); assert.ok(SU.uCldA.value.slice(0, n).every((a) => a.x > 6), 'no pattern reaches the threshold of an empty slot');
  }
  // the readings of the texture for a pixel with cloud, counted in the shader, are those of the table at the head of the file
  const { CLOUD_FRAG, CLOUD_STEPS } = rig(), main = CLOUD_FRAG.slice(CLOUD_FRAG.indexOf('void main()')), [, flat, walk] = main.match(/#ifdef CLD_FLAT([\s\S]*?)#else([\s\S]*?)#endif/), n = (t) => (t.match(/\bcldX\(|\bcldWide\(|textureLod\(/g) ?? []).length;
  const heaps = (main.match(/\bcldHeap\(/g) ?? []).length, rest = n(main) - n(flat) - n(walk); assert.deepEqual([heaps, rest], [4, 1]); assert.equal(n(CLOUD_FRAG.match(/float cldHeap\([\s\S]*?\n\}/)[0]), 1, 'one reading a heap'); assert.equal(n(CLOUD_FRAG.match(/float cldWalk\([\s\S]*?\n\}/)[0]), 0, 'none in the walk');
  const sum = (o) => ('CLD_FLAT' in o ? n(flat) : n(walk) - 1 + o.CLD_N + 1) + heaps + rest; assert.equal(walk.match(/for \(int i = 0; i <= CLD_N; i\+\+\)/g).length, 1); assert.deepEqual(Object.values(CLOUD_STEPS).map(sum), [7, 13, 18]);
  const head = read('41-clouds.js').split('const CLOUD_STEPS')[0]; for (const [k, o] of Object.entries(CLOUD_STEPS)) assert.match(head, new RegExp(`//   ${k} [^\\n]* ${sum(o)} +\\d+\\n`), k);
});
test('before the first storm, and at the low level for good: no tower, no flash and no cloud round the eye', () => {
  // 30-render.js makes the values that all shaders share; at the low level nothing sets those of a Cb. A Vector4 of three.js made with no numbers has w 1, not 0: the
  // strength of the lightning, which then lit every cloud near the field without end
  const text = read('30-render.js'), from = text.indexOf('const CLOUD_PARTS = '), body = text.slice(from, text.indexOf('\nSU.uCld.value = ', from) + 80).split('\n').slice(0, -1).join('\n') + '\n' + text.match(/\nSU\.uCld\.value = [^;]*;/)[0]; assert.ok(from > 0);
  class V4 { constructor(x = 0, y = 0, z = 0, w = 1) { Object.assign(this, { x, y, z, w }); } }
  const SU = new Function('THREE', 'CLOUD_MAX', 'morBeta', 'SKY_VIS_M', body + ' return SU;')({ Vector2: V, Vector3: V, Vector4: V4 }, CLOUD_MAX, () => 1e-4, 20000);
  assert.equal(SU.uCbFl.value.w, 0, 'no lightning'); assert.equal(SU.uCbN.value, 0, 'no storm'); assert.equal(SU.uCbOn.value.z, 0, 'no picture of one'); assert.equal(SU.uCldIn.value.z, 0, 'no cloud round the eye'); assert.equal(SU.uCldN.value.x, 0, 'no layer');
  // three.js sends every array again for every material that reads it: the seven of the clouds go as one, of the same vectors that CloudSystem and CbTowers set
  const parts = ['uCldA', 'uCldB', 'uCldC', 'uCldD', 'uCbA', 'uCbB', 'uCbC']; assert.equal(SU.uCld.value.length, 7 * CLOUD_MAX); parts.forEach((k, i) => { for (let j = 0; j < CLOUD_MAX; j++) assert.ok(SU.uCld.value[i * CLOUD_MAX + j] === SU[k].value[j], k); });
  assert.ok(text.includes("CLOUD_PARTS.map((k, i) => `#define ${k}(i) uCld[${i * CLOUD_MAX} + (i)]`)")); for (const f of ['30-render.js', '41-clouds.js', '42-cb.js', '60-lights.js']) assert.doesNotMatch(read(f), /uniform vec4[^;]*uC(ld|b)[A-D]\b|uC(ld|b)[A-D]\[/, f);
  assert.equal(rig('flat', {}).sys.cb, null, 'the low level has no towers to set them');
});
test('the drum: only the side the eye can see is drawn, all of it from inside, and the farther layer first', () => {
  const { sys, SU, CLOUD_R } = rig(), S = report('9999 FEW010 SCT030 BKN100'); sys.set(S, 20000); sys.light(0.8, day, 0);
  const L = S.layers, mid = (i) => L[i].base_m + L[i].thick_m / 2, { floor, roof, all, g } = sys.drum, range = () => sys.layers.map((o) => o.geo.range), order = () => sys.meshes.map((m) => m.renderOrder), at = (y, ac) => { sys.frame(cam(y, 500, -800), at3(ac), 0); return [range(), order(), sys.layers.map((o) => o.mat.uniforms.uIn.value)]; };
  assert.deepEqual(at(2, 0), [[floor, floor, floor], [4, 3, 2], [0, 0, 0]], 'on the ground, behind the aircraft (5 and 6)');
  assert.deepEqual(at(20000, 0), [[roof, roof, roof], [10, 11, 12], [0, 0, 0]], 'from above: over an aircraft on the ground, the lowest first');
  assert.deepEqual(at(mid(1), mid(1)), [[roof, all, floor], [3, 4, 2], [0, 1, 0]], 'inside the middle one with the aircraft');
  // (it goes white by the veil; the rest of the cloud is behind it)
  at(2, mid(1)); assert.ok(order()[0] > 6, 'a layer between the eye and an aircraft over it is drawn over the aircraft'); assert.ok(order()[2] < 5, 'the layers above the aircraft are not');
  at(mid(1), 0); assert.ok(order()[1] > 6, 'from inside, an aircraft under the layer is behind it'); assert.ok(order()[0] > 6 && order()[2] < 5);
  for (const m of sys.meshes) assert.deepEqual([m.position.x, m.position.z], [500, -800], 'round the eye');
  sys.meshes.forEach((m, i) => { near(m.position.y, L[i].base_m, 1e-9, 'the floor at the base'); near(m.scale.y, L[i].thick_m, 1e-9, 'the roof at the top'); });
  // within 1.5 m of the base the drum is whole: the near plane would cut a hole into the floor
  for (const [y, inside] of [[-2, 0], [-1, 1], [1, 1]]) { sys.frame(cam(L[0].base_m + y), at3(0), 0); assert.equal(sys.layers[0].mat.uniforms.uIn.value, inside, `${y} m`); }
  // the chase view on the way down into a closed deck: the aircraft is under the plane of the highest tops, the eye 6 m higher still over it. Drawn by its near face the layer would
  // hide the aircraft in the clear air above the lower tops
  const top = L[1].base_m + L[1].thick_m, ahead = (y, ac) => { sys.frame(cam(y, 500, -800), at3(ac, 513, -800), 0); return [sys.layers[1].geo.range, order()[1] > 6, sys.layers[1].mat.uniforms.uIn.value]; };
  assert.deepEqual(ahead(top + 9, top + 2), [roof, false, 0], 'both over it'); assert.deepEqual(ahead(top + 3, top - 3), [all, false, 1], 'the aircraft in it, the eye not yet: as from inside, behind the aircraft'); assert.deepEqual(ahead(top - 1, top - 8), [all, false, 1], 'both in it');
  assert.deepEqual(ahead(L[1].base_m - 4, L[1].base_m + 4), [all, false, 1], 'and from below'); sys.frame(cam(top + 3, 500, -800), at3(top - 3, 800, -800), 0); assert.deepEqual([sys.layers[1].geo.range, sys.layers[1].mat.uniforms.uIn.value], [roof, 0], 'an aircraft 300 m off: from outside');
  const P = g.attributes.position.array, F = g.attributes.aFace.array, I = g.index, of = ([a, n]) => I.slice(a, a + n); assert.ok(of(floor).every((i) => P[3 * i + 1] === 0 && F[i] === -1) && of(roof).every((i) => P[3 * i + 1] === 1 && F[i] === 1)); near(Math.max(...P), CLOUD_R, 1e-6, 'to the edge of the ground');
  assert.equal(sys.group.kids.length, CLOUD_MAX + 1); assert.ok(SU.uCldTex.value.data === NOISE);
});
test('the pattern goes with the wind and stays with the ground while the eye moves', () => {
  const { sys, SU } = rig(), S = report('9999 FEW010 SCT030', '27020KT'); sys.set(S, 20000); sys.light(0.8, day, 0);
  const [dx, dy] = S.layers[1].drift; assert.ok(dx > 10 && Math.abs(dy) < 0.01, 'a west wind moves the clouds east');
  const read1 = (x, z) => { const B = SU.uCldB.value[1], w = SU.uCldA.value[1].w; return [x * w + B.x, z * w + B.y]; };
  sys.frame(cam(2), at3(0), 0); const a = read1(1000, -2000); sys.frame(cam(300, 700, 900), at3(0), 0); assert.deepEqual(read1(1000, -2000), a, 'the eye moved, the pattern over a place did not');
  sys.frame(cam(2), at3(0), 60); const b = read1(1000 + 60 * dx, -2000 - 60 * dy); near(b[0], a[0], 1e-9, 'a minute later the same cloud, 60 s of wind further'); near(b[1], a[1], 1e-9, 'north too');
  const p = sys.place(sys.layers[1], 1000, -2000, 0); near(p[0], a[0], 1e-9, 'place() is the same'); near(p[1], a[1], 1e-9, 'place()');
});
test('the light goes down through the layers: less sun and a grey sky under a closed one, Bangkok from below at night', () => {
  const { sys } = rig(), u = (i) => sys.layers[i]; let s = report('9999 SCT020 OVC100'); sys.set(s, 20000); const heights = []; sys.light(0.8, (h) => { heights.push(h); return day(); }, 0);
  assert.deepEqual(heights, [1, 0].map((i) => s.layers[i].base_m + s.layers[i].thick_m), 'the light of the sky at the top of each'); assert.deepEqual(u(1).sun, [10, 9, 8]); near(u(0).sun[0], 10 * (1 - 0.82), 1e-6, 'an overcast takes 0.82 of the beam'); near(u(0).amb[0], u(1).under[0], 1e-6, 'and gives the light of its underside'); assert.deepEqual(u(0).city, [0, 0, 0]);
  assert.ok(sys.closed === u(1) && Math.abs(sys.hidden - 1) < 1e-6 && sys.dim === 1); s = report('9999 FEW010 SCT030 BKN100'); sys.set(s, 20000); assert.equal(sys.closed, null); near(sys.hidden, 1 - (1 - 1.5 / 8) * (1 - 3 / 8) * (1 - 6 / 8), 0.003, 'the share of the sky all three hide'); near(sys.dim, 1 - 0.82 * 0.75, 0.003, 'the third dims the sun as a whole: it draws no shadow');
  sys.light(-0.3, () => ({ sun: [0, 0, 0], amb: [0, 0, 0] }), 1); assert.ok(u(0).city[0] > 1.5 * u(2).city[0] && u(2).city[0] > 0 && u(0).city[0] > u(0).city[2], 'the lower the brighter, and orange'); assert.ok(u(0).under.every((x) => x > 0 && x < 0.02));
  // the light of the sky from the side of the sun goes to each layer, less of it under another one; and Bangkok's light falls off with height in the cloud and with the distance to its middle
  s = report('9999 SCT020 BKN100'); sys.set(s, 20000); sys.light(0.02, () => ({ ...day(), west: [0.4, 0.2, 0.1] }), 0); const west = (i) => { const v = u(i).mat.uniforms.uWest.value; return v.list ?? [v.x, v.y, v.z]; };
  west(1).slice(0, 3).forEach((x, k) => near(x, [0.4, 0.2, 0.1][k], 1e-12, 'the top layer gets all of it')); near(west(0)[0], 0.4 * (1 - cloudShare(s.layers[1].cover)), 1e-9, 'the lower one what the gaps let through'); sys.light(0.8, day, 0); assert.deepEqual(west(0).slice(0, 3), [0, 0, 0]);
  const F = rig().CLOUD_FRAG, [, e, z] = F.match(/float mid = length\(cameraPosition\.xz \+ p\.xz - vec2\((-?[\d.]+), (-?[\d.]+)\)\)/).map(Number); assert.match(read('40-sky.js'), /const city = 200 \* DEG/); near(((Math.atan2(e, -z) * 180) / Math.PI + 360) % 360, 200, 0.01, 'the middle of the city lies where the glow of the sky is'); near(Math.hypot(e, z), 20e3, 2, '20 km off');
  assert.match(F, /uCity \* [^;]*exp\(-1\.8 \* clamp\(hp, 0\.0, 1\.0\)\)/, 'brightest on the base'); assert.ok(read('41-clouds.js').includes('o.city[k] * Math.exp(-1.8 * h)'), 'and for an eye in the cloud');
  s = report('0150 FG VV001'); sys.set(s, 150); assert.equal(u(0).mat.uniforms.uFogged.value, 1); sys.set(report('9999 OVC008'), 20000); assert.equal(u(0).mat.uniforms.uFogged.value, 0, 'a low overcast over clear air is no fog');
});
test('inside a cloud: its extinction and colour go to everything that stands in the same layer, and out of it nothing does', () => {
  const { sys, SU } = rig(), In = SU.uCldIn.value, S = report('9999 OVC008'), [l] = S.layers; sys.set(S, 20000); sys.light(0.8, day, 0);
  for (const [y, on] of [[100, false], [l.base_m - 0.1, false], [l.base_m + 60, true], [l.base_m + l.thick_m + 1, false]]) { sys.frame(cam(y), at3(0), 0); assert.equal(In.z > 0, on, `${y} m`); near(sys.veil(50), Math.exp(-50 * In.z), 1e-12, 'for a material without haze'); }
  sys.frame(cam(l.base_m + 60), at3(0), 0); near(In.z, M.CLOUD_SHAPE.st.sigma, 1e-9, 'a sight of 55 m'); assert.deepEqual([In.x, In.y], [l.base_m, l.base_m + l.thick_m]); assert.ok(SU.uCldInC.value.list.slice(0, 3).every((c) => c > 0));
  // with the aircraft near, the mean of the cloud round the eye and round the aircraft: the aircraft goes white by the cloud between the two, and nothing jumps when the eye goes in
  // after it. Down through the top of the deck in steps of 10 cm
  let was = 0, first = null, jump = 0; for (let y = l.base_m + l.thick_m + 8; y > l.base_m + 40; y -= 0.1) { sys.frame(cam(y), at3(y - 6.5, 13), 0); if (In.z > 0 && first === null) first = y; jump = Math.max(jump, Math.abs(In.z - was)); was = In.z; assert.equal(sys.layers[0].mat.uniforms.uIn.value, +(y - 6.5 < l.base_m + l.thick_m)); }
  assert.ok(first < l.base_m + l.thick_m - 1, 'clear air over the lower tops'); assert.ok(jump > 0 && jump < 0.002, `${jump} a step`); near(In.z, M.CLOUD_SHAPE.st.sigma, 1e-9, 'deep inside');
  sys.frame(cam(l.base_m - 3), at3(l.base_m + 60, 60), 0); near(In.z, M.CLOUD_SHAPE.st.sigma / 2, 1e-9, 'the eye still under the base');
  const R = read('30-render.js'); assert.match(R, /cldE = clamp\( cameraPosition\.y, uCldIn\.x, uCldIn\.y \)/, 'only the part of the way inside the layer counts'); assert.match(R, /exp\( - uCldIn\.z \* max\( cldL, 0\.0 \) \)/);
  // between the clouds of a FEW layer the air is clear: over 400 places at its middle about as many are in cloud as its share, a little fewer (the tops of small ones are lower)
  const F = report('9999 FEW020'), [f] = F.layers; sys.set(F, 20000); sys.light(0.8, day, 0); let n = 0; for (let i = 0; i < 400; i++) { sys.frame(cam(f.base_m + 100, (i % 20) * 1700, Math.floor(i / 20) * 1700), at3(0), 0); n += In.z > 0; } assert.ok(n / 400 > 0.08 && n / 400 < 0.27, `${n} of 400`);
  // a storm behind the cloud at the eye, or behind one a km off, does not shine through it, however near it stands; a cloud some km off fades into the storm that stands a few km behind it (over the storm: none of it)
  const G = rig().CLOUD_FRAG, step = (a, b, x) => { const t = Math.min(Math.max((x - a) / (b - a), 0), 1); return t * t * (3 - 2 * t); }, w = new Function('smoothstep', 'mix', 'at', 'far', `return ${G.match(/cb\.a \* (smoothstep\(.*, at - far\))\); \}/)[1]};`), storm = (at, far) => w(step, (a, b, t) => a + (b - a) * t, at, far);
  for (const at of [20, 100, 1000]) for (const d of [400, 1100, 2500, 5000]) assert.equal(storm(at, at + d), 0, `cloud ${at} m off, the storm ${d} m behind it`); assert.ok(storm(9000, 11000) > 0.3 && storm(4000, 6000) > 0.2 && storm(9000, 14100) === 0); assert.equal(storm(12000, 11000), 1);
});
test('the place kept for Cb and TCU: a group of their own among the clouds, told of every scene and every light', () => {
  const { sys } = rig(), got = []; assert.equal(sys.cells.name, 'cb'); assert.ok(sys.group.kids.includes(sys.cells)); sys.updateCells = (c) => got.push(c.length);
  const S = report('4000 TSRA FEW018CB SCT040'); assert.ok(S.cells.length); sys.set(S, 20000); sys.light(0.8, day, 0); assert.deepEqual(got, [S.cells.length, S.cells.length]);
  // the drawing of them (42-cb.js) exists with a renderer and layers only, is timed as clouds, gets each scene once and every light
  assert.equal(sys.cb, null); assert.equal(rig('flat', {}).sys.cb, null, 'the low level draws none'); const g = {}, { sys: s } = rig('volume', g), T = s.cb; assert.ok(T.renderer === g && T.group === s.cells && T.o.look === 'volume' && s.meshes.length === 4 && s.meshes[3] === T.lay);
  s.set(S, 20000); s.light(0.8, day, 0); s.light(0.7, day, 0.5); s.draw('camera'); assert.deepEqual(T.log, [['set', S.cells.length], ['light', 0], ['light', 0.5], ['draw', 'camera', undefined]]);
  const k = S.layers.map((l) => 1 - 0.82 * cloudShare(l.cover)), sun = (h) => T.at(h).sun[0] / 10; near(sun(100), k.reduce((a, b) => a * b, 1), 1e-9, 'the foot of a tower stands in the shade of the layers'); near(sun(9000), 1, 1e-12, 'its top does not');
});
test('the wiring: lights and shadows know the layers, the page draws every weather through cloudScene', () => {
  const R = read('30-render.js'), A = read('90-app.js'), Li = read('60-lights.js'), SKY = read('40-sky.js');
  assert.match(Li, /I \*= cloudClear\(wp\.xyz, cameraPosition\);/, 'a light behind a cloud is hidden: the lights are drawn last and know no depth of a cloud'); assert.match(Li, /\$\{CLOUD_GLSL\}/); for (const k of ['uCldTex', 'uCldN', 'uCld']) assert.ok(new RegExp(`\\b${k}: SU\\.${k}\\b`).test(Li), k);
  assert.match(R, /if \(float\(i\) >= uCldN\.y\) break;/, 'shadows of at most two layers'); assert.match(R, /uSunW\.xz \* \(max\(mix\(A\.y, A\.z, 0\.25\) - wp\.y, 0\.0\) \/ max\(uSunW\.y, 0\.08\)\)/, 'the shadow lies where the beam comes down from the layer');
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) assert.doesNotMatch(read(f), /\buCloud\b|uCloudAlt|cloudDensity/, `${f}: the one flat layer from before plan P7`);
  // every lit surface goes through enhance() (30-render.js), which brings the shadow of the clouds and storms and the white of a cloud round the eye: the aircraft
  // models too (70 to 74); the propeller disc and the light sprites, shaders of their own, take the clouds by veil() and cloudClear();
  // the two unlit materials of 84-cockpit.js (places to click, never drawn, and the glow on a lever) are seen from the pilot's seat only
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url))) { const own = f === '30-render.js' ? 0 : (read(f).replace(/new THREE\.MeshBasicMaterial\(/g, (m) => (f === '84-cockpit.js' ? '' : m)).match(/new THREE\.Mesh\w*Material\(/g) ?? []).length; assert.equal(own, (read(f).match(/const m = new THREE\.MeshStandardMaterial\([^\n]*\);\n\s*enhance\(m, \{/g) ?? []).length, f); }
  for (const f of ['71-model.js', '70-aircraft.js']) assert.match(read(f), /physMat\(|stdMat\(/, f); assert.match(R, /const stdMat = \(p, o\) => enhance\(new THREE\.MeshStandardMaterial\(p\), o\);\nconst physMat = \(p, o\) => enhance\(new THREE\.MeshPhysicalMaterial\(p\), o\);/);
  assert.match(A, /const cloudNow = \(rule = app\.cloudBase\) => cloudScene\(app\.wxs, \{ cover: CLOUD_AMT\[app\.cloudIdx\], \.\.\.app\.wx, wind: app\.wind, rule, features: QUALITY_BUILT\[app\.q\] \}\);/); assert.equal(A.split('sky.setWeather(').length, 2, 'one way for a state, the sliders and the default day');
  assert.match(A, /sky\.frame\(camera, shadowFocus, R, T, ac3\.group\.position, near\);\s*ac3\.discMat\.uniforms\.uA\.value \*= sky\.clouds\.veil\(/); assert.match(SKY, /this\.lut\.shut\(c \? c\.L : null, s\[1\], c \? c\.under : \[0, 0, 0\], st\.ambUp, this\.clouds\.hidden\)/); assert.match(SKY, /\* this\.clouds\.dim;/);
});
