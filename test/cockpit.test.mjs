// The cockpit that works (src/84-cockpit.js, the rows src/84-cockpit-….js, the hooks in src/71-model.js), on the real model files
// and a small stand-in for three.js: every row fits its file, every lever moves the way the real one does, the screens are cut out
// of the picture and drawn in turn, clicks find the lever and the side of it, and whatever does not fit stays as the file has it.
// The picture itself is judged in the browser; here only places, numbers and order. A new row is added to ROWS and MOVES.
// Run: node --test test/cockpit.test.mjs (about 8 s)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M as SIM } from './harness.mjs';
import { read, openFile, edited, dress, typeNodes, placeIn, triangles, T3, Obj, Geo, Attr, V3 } from './lib/model.mjs';

const { QUALITY, LookAround, clamp, DEG } = SIM, json = (p) => JSON.parse(read(p)), near = (a, b, tol, what = '') => assert.ok(Math.abs(a - b) <= tol, `${what}: ${a} against ${b}`);
const files = fs.readdirSync(new URL('../src/', import.meta.url)).filter((f) => /^84-cockpit-.*\.js$/.test(f)).sort(), ENGINE = read('src/84-cockpit.js'), ROWS_TEXT = files.map((f) => read('src/' + f)).join('\n');   // in the page's order: the rows, then the engine
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)();

// ── the stand-in for the drawing side of the page: geometry with real corners, canvases that count what is drawn on them ──
class Shape extends Geo {
  constructor(P) { super(); this.setAttribute('position', new Attr(Float32Array.from(P.flat()), 3)); this.setAttribute('normal', new Attr(new Float32Array(P.length * 3), 3)); const uv = new Attr(new Float32Array(P.length * 2), 2); uv.setXY = (i, u, v) => uv.array.set([u, v], i * 2); this.setAttribute('uv', uv); this.setIndex(new Attr(Uint16Array.from(P, (_, i) => i), 1)); }
  each(f) { const a = this.attributes.position.array; for (let i = 0; i < a.length; i += 3) a.set(f([a[i], a[i + 1], a[i + 2]]), i); return this; }
  translate(x, y, z) { return this.each((p) => [p[0] + x, p[1] + y, p[2] + z]); }
  rotateX(t) { const c = Math.cos(t), s = Math.sin(t); return this.each(([x, y, z]) => [x, y * c - z * s, y * s + z * c]); } rotateY(t) { const c = Math.cos(t), s = Math.sin(t); return this.each(([x, y, z]) => [x * c + z * s, y, z * c - x * s]); } rotateZ(t) { const c = Math.cos(t), s = Math.sin(t); return this.each(([x, y, z]) => [x * c - y * s, x * s + y * c, z]); }
}
const corners = (w, h, d) => [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => [x * w / 2, y * h / 2, z * d / 2])));
const boxGeo = (w, h, d, x = 0, y = 0, z = 0) => new Shape(corners(w, h, d)).translate(x, y, z), cylGeo = (a, b, h) => boxGeo(2 * Math.max(a, b), h, 2 * Math.max(a, b));
const colour = (hex) => ({ hex, set(h) { this.hex = h; } }), mat = (o) => ({ ...o });
class Tex { constructor(image) { Object.assign(this, { image, version: 0, repeat: { set: (...a) => { this.r = a; } }, offset: { set: (...a) => { this.o = a; } } }); } set needsUpdate(v) { if (v) this.version++; } }
const THREE = { ...T3, BoxGeometry: class extends Shape { constructor(w, h, d) { super(corners(w, h, d)); } }, PlaneGeometry: class extends Shape { constructor(w, h) { super(corners(w, h, 0)); } }, MeshBasicMaterial: class { constructor(o) { Object.assign(this, o); } }, CanvasTexture: Tex };
Obj.prototype.worldToLocal = (v) => v; Obj.prototype.localToWorld = (v) => v;   // the cockpit's node stands at the model's origin, not turned
const ctx2d = (canvas) => new Proxy({ canvas }, { get: (t, k) => t[k] ?? (() => {}), set: (t, k, v) => { t[k] = v; return true; } });
const document = { createElement: () => { const c = {}; c.getContext = () => (c.ctx ||= ctx2d(c)); return c; } };
// every drawer the rows name, each noting the frames it was drawn in; without `panels` there is no registry at all
const DRAWN = [...ROWS_TEXT.matchAll(/draw: '(\w+)'/g)].map((m) => m[1]);
const drawers = (over = {}) => Object.fromEntries([...new Set(DRAWN)].map((id, i) => [id, { w: 400, h: 400, hz: [20, 10, 5][i % 3], n: 0, draw() { this.n++; }, ...over[id] }]));
const page = (panels) => ({ THREE, QUALITY, document, boxGeo, cylGeo, stdMat: mat, lin: colour, mergeGeometries: (l) => new Shape(l.flatMap((g) => { const a = g.attributes.position.array; return Array.from({ length: a.length / 3 }, (_, i) => [...a.slice(i * 3, i * 3 + 3)]); })), canvasTex: () => ({}), AC: SIM.AC, ...(panels ? { PANELS: panels } : {}) });
const PURE = new Function('THREE', 'clamp', `'use strict';\n${ENGINE}\nreturn { ckPieces, ckPick, ckCut, ckAspect, ckMoved, ckHand, CK_REDRAWS };`)(THREE, clamp);

const ROWS = { 'models/trainer.json': { type: null, model: '' }, 'models/c172s.json': { type: 'c172s', model: read('src/72-model-c172s.js') },
  'models/da40.json': { type: 'da40_180', model: read('src/73-model-da40.js') },
  ...Object.fromEntries(['da42ng', 'da42_tae125'].map((type) => [`models/${type}.json`, { type, model: read('src/74-model-da42.js') }])),
  'models/b738.json': { type: 'b737_800', model: read('src/78-model-b738.js') } };
for (const t of ['a320ceo', 'a320neo']) ROWS[`models/${t}.json`] = { type: t, model: read('src/77-model-a320.js') };
ROWS['models/atr72_600.json'] = { type: 'atr72_600', model: read('src/75-model-atr72.js') };
const TRAINER = json('data/models/trainer.json');
const COCKPIT_TEXT = { rows: `${ROWS_TEXT}\n${ENGINE}` };
async function open(url, { file = json('data/' + url), panels = drawers(), quality = 'high' } = {}) {
  const { type, model } = ROWS[url], r = await dress({ 'models/trainer.json': type ? TRAINER : file, [url]: file }, { rows: `${model}\n${COCKPIT_TEXT.rows}`, more: page(panels), change: (ac) => { ac.quality = quality; } }), { ac } = r;
  if (type) { const c = json(`data/aircraft/${type}.json`); ac.fit(TY.modelSpec(type, c, SIM.acFromCard(c))); await ac.typeReady; }
  const { top, N } = type ? typeNodes(ac, url) : { top: ac.model, N: r.N }; ac.pose({ flaps: 1 });
  return { ...r, ac, top, N, ck: ac.cockpit, panels };
}
const state = (over = {}) => ({ cfg: { flap: 0, flapDeg: 0, gear: 1, gearPos: 1, gearLocked: true, ...over.cfg }, eng: [{ thr: over.thr ?? 0 }, { thr: over.thr ?? 0 }], trim: over.trim ?? 0, brake: over.brake ?? 0, nav: {}, ...(over.b7 && { b7: over.b7 }) });
// where the middle of a part stands: part, which copy, the state, the pose
const mid = (ck, top, id, copy = 0) => { const o = ck.parts.get(id).o[copy], m = o.meshes[0] || o.made[0], a = m.geometry.attributes.position.array, lo = [9, 9, 9], hi = [-9, -9, -9]; for (let i = 0; i < a.length; i++) { lo[i % 3] = Math.min(lo[i % 3], a[i]); hi[i % 3] = Math.max(hi[i % 3], a[i]); } return placeIn(m, lo.map((v, k) => (v + hi[k]) / 2), top); };

// the triangles still in the big mesh the parts came from
const nodesOf = (row) => [...new Set([row.node || 'fuselage', ...row.parts.filter((p) => p.pick).map((p) => p.node || row.node || 'fuselage')])];   // the cockpit's node, and any other a part names
const kept = (ck, N) => { const { material } = ck.parts.values().next().value.o[0].meshes[0]; return nodesOf(ck.row).reduce((s, n) => s + N[n].children.find((c) => c.geometry && c.material === material).geometry.index.array.length / 3, 0); };

test('the connected pieces of a mesh, against a plain flood over shared corners', () => {
  for (const url of Object.keys(ROWS)) {
    const m = openFile(json('data/' + url)), p = m.json.meshes[m.NODES.fuselage.n.mesh].primitives.find((q) => m.json.materials[q.material].name === 'AFL_palette'), P = m.glb.accessor(p.attributes.POSITION).array, I = m.glb.accessor(p.indices).array, got = PURE.ckPieces(P, I);
    const key = (v) => [0, 1, 2].map((k) => Math.round(P[v * 3 + k] * 1e4)).join(), at = new Map(); for (let i = 0; i < I.length; i++) { const k = key(I[i]); if (!at.has(k)) at.set(k, []); at.get(k).push(i / 3 | 0); }
    const seen = new Int32Array(I.length / 3).fill(-1); let n = 0; for (let t = 0; t < seen.length; t++) { if (seen[t] >= 0) continue; const todo = [t]; seen[t] = n; while (todo.length) { const u = todo.pop(); for (let k = 0; k < 3; k++) for (const w of at.get(key(I[u * 3 + k]))) if (seen[w] < 0) { seen[w] = n; todo.push(w); } } n++; }
    assert.equal(got.n, n); assert.ok(n > 100); assert.deepEqual([...got.of], [...seen]); assert.equal(got.tris.reduce((a, b) => a + b, 0), I.length / 3);
  }
});

test('cutting a face along a rectangle of the picture: nothing lost, nothing doubled, every corner stays on the face', () => {
  const area = (S) => { let a = 0; for (let t = 0; t < S.length; t += 3) a += Math.abs((S[t + 1][6] - S[t][6]) * (S[t + 2][7] - S[t][7]) - (S[t + 2][6] - S[t][6]) * (S[t + 1][7] - S[t][7])) / 2; return a; };
  const corner = (u, v) => [1, 2 - 3 * v, 5 + 4 * u, 1, 0, 0, u, v], quad = [[0, 0], [1, 0], [1, 1], [0, 0], [1, 1], [0, 1]].map(([u, v]) => corner(u, v));
  for (const [u0, v0, u1, v1] of [[0.2, 0.3, 0.7, 0.9], [0, 0, 1, 1], [0, 0, 0.5, 1], [0.5, 0, 1, 1], [-1, -1, 0.25, 0.25], [0.4, 0.4, 0.6, 0.6], [2, 2, 3, 3]]) {
    const c = PURE.ckCut(quad, [u0, v0, u1, v1]), want = Math.max(0, Math.min(1, u1) - Math.max(0, u0)) * Math.max(0, Math.min(1, v1) - Math.max(0, v0)); near(area(c.in), want, 1e-12, `${[u0, v0, u1, v1]} in`); near(area(c.out), 1 - want, 1e-12, 'out');
    for (const p of [...c.in, ...c.out]) corner(p[6], p[7]).forEach((x, k) => near(p[k], x, 1e-12)); for (const p of c.in) assert.ok(p[6] >= u0 - 1e-6 && p[6] <= u1 + 1e-6 && p[7] >= v0 - 1e-6 && p[7] <= v1 + 1e-6);
  }
  const disc = PURE.ckCut(quad, [0.2, 0.3, 0.7, 0.9], true).in; near(area(disc), Math.PI / 4 * 0.5 * 0.6, 2e-3, 'round: the circle in the rectangle'); for (const p of disc) assert.ok(Math.hypot((p[6] - 0.45) / 0.25, (p[7] - 0.6) / 0.3) < 1.005);
  near(PURE.ckAspect(quad, [0, 0, 0.5, 0.5]), 4 / 3, 1e-12, 'the face is 4 wide and 3 high'); near(PURE.ckAspect(quad, [0, 0, 1, 0.5]), 8 / 3, 1e-12);
});

test('the turns of a part are worked out as three.js makes them, and a hand never passes the place it goes to', () => {
  const o = new Obj(); [o.rotation.x, o.rotation.y, o.rotation.z] = [0.3, -0.5, 0.9]; o.position.set(1, 2, 3); const want = placeIn(o, [0.4, -0.2, 0.7]); PURE.ckMoved(['rx', 'ry', 'rz', 'tx', 'ty', 'tz'], [0.3, -0.5, 0.9, 1, 2, 3], [0.4, -0.2, 0.7]).forEach((v, k) => near(v, want[k], 1e-12));
  for (const fps of [20, 60, 144]) for (const [from, to] of [[0, 1], [3, 0], [0.4, 0.45]]) { let v = from, t = 0; while (v !== to && t < 3) { const w = PURE.ckHand(v, to, 5, 1 / fps); assert.ok(Math.sign(to - from) * (w - v) > 0 && Math.sign(to - from) * (to - w) >= 0, `${v} → ${w}`); v = w; t += 1 / fps; } assert.ok(t < 1.2, `${from} → ${to} at ${fps} fps: ${t} s`); }
});

test('every row fits its file: all parts and screens found, no triangle lost or taken twice, the picture has the size the row says', async () => {
  for (const url of Object.keys(ROWS)) {
    const file = json('data/' + url), m = openFile(file), image = m.glb.image(m.json.images.findIndex((i) => i.name === 'cockpit')).bytes; const { ck, N, said } = await open(url); assert.equal(new DataView(image.buffer, image.byteOffset).getUint32(16), ck.row.atlas, 'the width in the PNG\'s header'); assert.deepEqual([said, ck.lost], [[], []]);
    assert.deepEqual([...ck.parts.keys()], ck.row.parts.map((p) => p.id)); assert.deepEqual(ck.screens.map((s) => s.spec.id), ck.row.screens.map((s) => s.id)); assert.deepEqual(ck.hots.map((h) => h.spec.id), ck.row.hot.map((h) => h.id));
    for (const p of ck.row.parts) assert.equal(ck.parts.get(p.id).o.length, 1 + (p.also || []).length, p.id);
    // each lever's triangles stand where they stood in the file
    const was = triangles(m, nodesOf(ck.row), 'AFL_palette'), taken = [...ck.parts.values()].flatMap((p) => p.o.flatMap((o) => o.meshes)), sum = taken.reduce((s, x) => s + x.geometry.index.array.length / 3, 0); assert.equal(kept(ck, N) + sum, was.length, 'palette triangles');
    const key = (tri) => tri.map((p) => p.map((v) => Math.round(v * 1e4 + 0.137)).join()).join('|'), old = new Set(was.map(key));   // to 0.1 mm, off the round figures so that no corner sits on the edge of a step
    for (const p of ck.parts.values()) for (const o of p.o) for (const x of o.meshes) { const a = x.geometry.attributes.position.array, ix = x.geometry.index.array; for (let i = 0; i < ix.length; i += 3) assert.ok(old.has(key([0, 1, 2].map((k) => m.NODES[p.spec.node || nodesOf(ck.row)[0]].place([0, 1, 2].map((j) => a[ix[i + k] * 3 + j] + o.at[j]))))), `${p.spec.id}: triangle ${i / 3}`); }
    // the screens: each cut to its rectangle, the canvas texture brings that rectangle to 0…1
    ck.update(state(), 0.02); for (const s of ck.screens) {
      const uv = s.o.geometry.attributes.uv.array, [u0, v0, u1, v1] = s.uv, pad = (s.spec.pad || 0) / ck.row.atlas + 1e-6; for (let i = 0; i < uv.length; i += 2) assert.ok(uv[i] >= u0 - pad && uv[i] <= u1 + pad && uv[i + 1] >= v0 - pad && uv[i + 1] <= v1 + pad, s.spec.id);
      assert.ok(Math.min(...uv.filter((_, i) => !(i % 2))) < u0 + 0.01 && Math.max(...uv.filter((_, i) => !(i % 2))) > u1 - 0.01, `${s.spec.id} reaches both edges`);
      near(u0 * s.tex.r[0] + s.tex.o[0], 0, 1e-9); near(u1 * s.tex.r[0] + s.tex.o[0], 1, 1e-9); near(v0 * s.tex.r[1] + s.tex.o[1], 0, 1e-9); near(v1 * s.tex.r[1] + s.tex.o[1], 1, 1e-9); assert.equal(s.tex.flipY, false);
      const c = s.ctx.canvas; near(c.width / c.height, s.aspect, s.aspect * 0.02, `${s.spec.id}: the canvas has the shape of the face`);
    }
  }
});

// How the levers move, by the middle of the part (metres: x forward, y up, z right) between two states of the panel or the aircraft.
// [part, from { S, pose }, to { S, pose }, axis, least, most]: the change along the axis lies between the two
const P0 = {}, MOVES = {
  'models/trainer.json': [
    ['stick', P0, { pose: { de: -22 * DEG } }, 0, -0.09, -0.03], ['stick', P0, { pose: { de: 15 * DEG } }, 0, 0.02, 0.07], ['stick', P0, { pose: { da: 20 * DEG } }, 2, 0.02, 0.07], ['stick', P0, { pose: { da: -20 * DEG } }, 2, -0.07, -0.02],
    ['power', P0, { S: { thr: 1 } }, 0, 0.05, 0.12], ['power', { S: { thr: 0.4 } }, { S: { thr: 0.6 } }, 0, 0.01, 0.03], ['flaps', P0, { S: { cfg: { flap: 1 } } }, 0, -0.04, -0.01], ['flaps', { S: { cfg: { flap: 1 } } }, { S: { cfg: { flap: 2 } } }, 0, -0.04, -0.01],
    ['gear', { S: { cfg: { gear: 0 } } }, P0, 1, -0.05, -0.02], ['pedalR', P0, { pose: { dr: -25 * DEG } }, 0, 0.03, 0.04], ['pedalL', P0, { pose: { dr: -25 * DEG } }, 0, -0.04, -0.03], ['brakeR', P0, { pose: { dr: -25 * DEG } }, 0, 0.03, 0.04], ['brakeL', P0, { S: { brake: 1 } }, 0, -0.012, -0.005], ['brakeR', P0, { S: { brake: 1 } }, 0, -0.012, -0.005],   // the pad hangs on the end of its arm: its lower part comes back
  ],
  'models/c172s.json': [
    ['throttle', P0, { S: { thr: 1 } }, 0, 0.06, 0.08], ['pedalR', P0, { pose: { dr: -17 * DEG } }, 0, 0.005, 0.03], ['pedalL', P0, { pose: { dr: -17 * DEG } }, 0, -0.03, -0.005], ['pedalL', P0, { pose: { dr: 17 * DEG } }, 0, 0.005, 0.03], ['brakeL', P0, { S: { brake: 1 } }, 0, 0.005, 0.03], ['brakeR', P0, { pose: { dr: -17 * DEG } }, 0, 0.015, 0.05],
    // the marks of the file's scale are 14 mm apart; the pointer follows the flaps, not the lever
    ...[1, 2, 3].map((i) => ['flaps', { S: { cfg: { flap: i - 1 } } }, { S: { cfg: { flap: i } } }, 1, -0.0141, -0.0138]), ['pointer', { S: { cfg: { flap: 3 } } }, { S: { cfg: { flap: 3, flapDeg: 30 } } }, 1, -0.0421, -0.0417], ['flaps', P0, { S: { cfg: { flapDeg: 30 } } }, 1, 0, 0],
  ],
  'models/da40.json': [
    ['stick', P0, { pose: { de: -18 * DEG } }, 0, -0.07, -0.03], ['stick', P0, { pose: { de: 16 * DEG } }, 0, 0.03, 0.07], ['stick', P0, { pose: { da: 16.5 * DEG } }, 2, 0.03, 0.07], ['throttle', P0, { S: { thr: 1 } }, 0, 0.06, 0.09],
    ...[1, 2].map((i) => ['flaps', { S: { cfg: { flap: i - 1 } } }, { S: { cfg: { flap: i } } }, 1, -0.01, -0.004]),
    ['pedalR', P0, { pose: { dr: -29 * DEG } }, 0, 0.01, 0.03], ['pedalL', P0, { pose: { dr: -29 * DEG } }, 0, -0.03, -0.01], ['pedalL', P0, { pose: { dr: 29 * DEG } }, 0, 0.01, 0.03], ['brakeR', P0, { pose: { dr: -29 * DEG } }, 0, 0.02, 0.05],
  ],
  ...Object.fromEntries(['da42ng', 'da42_tae125'].map((type) => [`models/${type}.json`, [
    ['stick', P0, { pose: { de: -15.5 * DEG } }, 0, -0.07, -0.03], ['stick', P0, { pose: { de: 13 * DEG } }, 0, 0.02, 0.06], ['stick', P0, { pose: { da: 20 * DEG } }, 2, 0.02, 0.07], ['powerL', P0, { S: { thr: 1 } }, 0, 0.1, 0.17], ['powerR', P0, { S: { thr: 1 } }, 0, 0.1, 0.17],
    ['gear', { S: { cfg: { gear: 0 } } }, P0, 1, -0.05, -0.015], ...[1, 2].map((i) => ['flaps', { S: { cfg: { flap: i - 1 } } }, { S: { cfg: { flap: i } } }, 1, -0.016, -0.004]),
    ['pedalR', P0, { pose: { dr: -27 * DEG } }, 0, 0.01, 0.03], ['pedalL', P0, { pose: { dr: -27 * DEG } }, 0, -0.03, -0.01], ['pedalL', P0, { pose: { dr: 27 * DEG } }, 0, 0.01, 0.03], ['brakeR', P0, { pose: { dr: -27 * DEG } }, 0, 0.02, 0.05],
  ]])),
  'models/b738.json': [
    ['column', P0, { pose: { de: -22.2 * DEG } }, 0, -0.09, -0.03], ['column', P0, { pose: { de: 19.3 * DEG } }, 0, 0.02, 0.07], ['yoke', P0, { pose: { da: 18 * DEG } }, 2, 0.005, 0.05], ['yoke', P0, { pose: { da: -18 * DEG } }, 2, -0.05, -0.005], ['yoke', P0, { pose: { de: -22.2 * DEG } }, 0, -0.13, -0.08],
    ['pedalR', P0, { pose: { dr: -26 * DEG } }, 0, 0.015, 0.06], ['pedalL', P0, { pose: { dr: -26 * DEG } }, 0, -0.06, -0.015], ['brakeR', P0, { pose: { dr: -26 * DEG } }, 0, 0.03, 0.08], ['brakeL', P0, { S: { brake: 1 } }, 0, 0.005, 0.03],
    ['thr1', P0, { S: { thr: 1 } }, 0, 0.08, 0.18], ['thr2', P0, { S: { thr: 1 } }, 0, 0.08, 0.18], ...[1, 2, 3, 4, 5, 6, 7, 8].map((i) => ['flaps', { S: { cfg: { flap: i - 1 } } }, { S: { cfg: { flap: i } } }, 0, -0.03, -0.012]),
    ['speedbrake', P0, { S: { b7: { sb: 1 } } }, 0, -0.04, -0.01], ['speedbrake', { S: { b7: { sb: 1 } } }, { S: { b7: { sb: 2 } } }, 0, -0.16, -0.06], ['gear', { S: { cfg: { gear: 0 } } }, P0, 1, -0.09, -0.04],
  ],
};
// the A320's deck: gates of the flap lever 27.5 mm apart, the captain's sidestick alone, both pilots' pedals
MOVES['models/a320ceo.json'] = MOVES['models/a320neo.json'] = [
  ...[1, 2, 3, 4].map((i) => ['flaps', { S: { cfg: { flap: i - 1 } } }, { S: { cfg: { flap: i } } }, 0, -0.0276, -0.0274]), ['gear', { S: { cfg: { gear: 0 } } }, P0, 1, -0.045, -0.03], ['thr', P0, { S: { thr: 1 } }, 0, 0.17, 0.2],
  ['stick', P0, { pose: { de: -30 * DEG } }, 0, -0.035, -0.02], ['stick', P0, { pose: { da: 25 * DEG } }, 2, 0.025, 0.045], ['pedalR', P0, { pose: { dr: -25 * DEG } }, 0, 0.044, 0.046], ['pedalL', P0, { pose: { dr: -25 * DEG } }, 0, -0.046, -0.044], ['brakeR', P0, { pose: { dr: -25 * DEG } }, 0, 0.044, 0.046], ['brakeL', P0, { S: { brake: 1 } }, 0, 0.008, 0.03],
];
MOVES['models/atr72_600.json'] = [
  ['column', P0, { pose: { de: -23 * DEG } }, 0, -0.08, -0.04], ['column', P0, { pose: { de: 13 * DEG } }, 0, 0.02, 0.06], ['wheel', P0, { pose: { de: -23 * DEG } }, 0, -0.14, -0.09],
  // the co-pilot's hands stay on the wheel and his arms go after them
  ['handR', P0, { pose: { da: 14 * DEG } }, 1, -0.2, -0.1], ['handL', P0, { pose: { da: 14 * DEG } }, 1, 0.05, 0.2], ['handR', P0, { pose: { de: -23 * DEG } }, 0, -0.16, -0.1], ['armR', P0, { pose: { da: 14 * DEG } }, 1, -0.12, -0.02], ['armL', P0, { pose: { de: -23 * DEG } }, 0, -0.14, -0.04],
  ['power1', P0, { S: { thr: 1 } }, 0, 0.05, 0.1], ['power2', { S: { thr: 0.4 } }, { S: { thr: 0.6 } }, 0, 0.01, 0.02], ['flaps', P0, { S: { cfg: { flap: 1 } } }, 0, -0.1, -0.05], ['flaps', { S: { cfg: { flap: 1 } } }, { S: { cfg: { flap: 2 } } }, 0, -0.1, -0.05], ['flaps', P0, { S: { cfg: { flapDeg: 30 } } }, 0, 0, 0],
  ['gear', { S: { cfg: { gear: 0 } } }, P0, 1, -0.07, -0.03], ['pedalR', P0, { pose: { dr: -25 * DEG } }, 0, 0.035, 0.05], ['pedalL', P0, { pose: { dr: -25 * DEG } }, 0, -0.05, -0.035], ['shoeR', P0, { pose: { dr: -25 * DEG } }, 0, 0.035, 0.05], ['pedalL', P0, { S: { brake: 1 } }, 0, 0.005, 0.03], ['tiller', P0, { pose: { steer: 0.3 } }, 2, 0.02, 0.08],
];
test('every lever moves the way the real one does, on both pilots\' sides', async () => {
  for (const [url, moves] of Object.entries(MOVES)) {
    const { ac, ck, top, said } = await open(url), go = ({ S = {}, pose = {} }) => { ac.pose({ de: 0, da: 0, dr: 0, flaps: 1, gearPos: 1, ...pose }); for (let i = 0; i < 120; i++) ck.update(state(S), 1 / 60); };
    for (const [id, from, to, axis, least, most] of moves) for (let copy = 0; copy < ck.parts.get(id).o.length; copy++) { go(from); const a = mid(ck, top, id, copy); go(to); const d = mid(ck, top, id, copy)[axis] - a[axis]; assert.ok(d >= least - 1e-9 && d <= most + 1e-9, `${url} ${id} (${copy}): ${d.toFixed(4)} m, ${least} to ${most}`); }
    // in its rest state a lever is still drawn where the file has it only if its row says so; a wild or missing number leaves it where it is
    go(P0); const all = () => [...ck.parts.keys()].map((id) => mid(ck, top, id).map((v) => +v.toFixed(6))), at = all(); for (const bad of [null, { cfg: null, eng: null }, { cfg: { flap: NaN }, eng: [{ thr: NaN }], trim: NaN, brake: undefined }]) ck.update(bad, 0.5); assert.deepEqual(all(), at); assert.deepEqual(said, []);
    go({ S: { thr: 9, trim: 900, brake: 9, cfg: { flap: 40, gear: 5 } }, pose: { de: 5, da: 9, dr: -9 } }); for (const p of ck.parts.values()) if (p.v) for (const v of p.v) assert.ok(v >= p.range[0] && v <= p.range[1], `${p.spec.id} stays inside its range`);
  }
});

test('the 172: the knobs keep in front of the panel, the flap lever stands at its mark and goes round the stops to the right', async () => {
  const { ck, top } = await open('models/c172s.json'), box = (id) => { const o = ck.parts.get(id).o[0]; let hi = -9; for (const m of o.meshes) { const a = m.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) if (Math.abs(a[i + 2] - o.mid[2]) > 0.008) hi = Math.max(hi, placeIn(m, [a[i], a[i + 1], a[i + 2]], top)[0]); } return hi; };
  for (const thr of [0, 1]) { ck.update(state({ thr }), 1); assert.ok(box('throttle') < 0.634, `the throttle's knob at ${thr}: ${box('throttle')}, the collar on the panel starts at 0.635`); }
  // the quad with the scale: uv 1065…1304.6 of 2048 over y −0.179…−0.231; its lines stand at 1088, 1153, 1217 and 1281 px in the picture
  [1088, 1153, 1217, 1281].forEach((px, i) => { for (let k = 0; k < 90; k++) ck.update(state({ cfg: { flap: i, flapDeg: i * 10 } }), 1 / 60); const y = -0.179 - (px - 1065) / 239.6 * 0.052; near(mid(ck, top, 'flaps')[1], y, 0.0012, `flap lever ${i}`); near(mid(ck, top, 'pointer')[1], y, 0.0012, `pointer ${i}`); });
  let right = 0; const z = mid(ck, top, 'flaps')[2]; for (let k = 0; k < 90; k++) { ck.update(state({ cfg: { flap: 2 } }), 1 / 60); right = Math.max(right, mid(ck, top, 'flaps')[2] - z); } assert.ok(right > 0.004 && right < 0.007, `${right} m to the right on the way`); near(mid(ck, top, 'flaps')[2], z, 1e-6, 'and back in the slot');
});

test('the DA42s\' lamps: three green for legs down and locked, one red for a gear on its way, none for a gear that is up; both power levers follow their own engine', async () => {
  for (const type of ['da42ng', 'da42_tae125']) {
    const { ck, top } = await open(`models/${type}.json`), lit = (S) => { ck.update({ ...state(), ...S }, 1); return ck.parts.get('gearlamps').o[0].made.map((m) => (m.material.emissiveIntensity > 0 ? 1 : 0)).join(''); };
    assert.equal(lit({}), '0111'); assert.equal(lit({ cfg: { flap: 0, gear: 1, gearPos: 0.5, gearLocked: false } }), '1000'); assert.equal(lit({ cfg: { flap: 0, gear: 0, gearPos: 0.5, gearLocked: false } }), '1000'); assert.equal(lit({ cfg: { flap: 0, gear: 0, gearPos: 0, gearLocked: false } }), '0000');
    ck.update({ ...state(), eng: [{ thr: 0 }, { thr: 1 }] }, 1); assert.ok(mid(ck, top, 'powerR')[0] - mid(ck, top, 'powerL')[0] > 0.1, type);
  }
});

test('the DA40\'s quadrant: three levers for the petrol engine, one in the middle slot for the diesel; the trim wheel rolls aft for nose up', async () => {
  const { ck, top } = await open('models/da40.json'), z = () => mid(ck, top, 'throttle')[2], seen = () => ['throttle', 'prop', 'mixture', 'slots'].map((id) => ck.parts.get(id).o[0].pivot.visible), names = () => ck.parts.get('names').o[0].made.map((m) => m.visible), at = (S) => { for (let k = 0; k < 90; k++) ck.update({ ...state(), ...S }, 1 / 60); };
  at({ type: 'da40_180' }); const z0 = z(); assert.deepEqual([seen(), names()], [[true, true, true, true], [true, true, false, false]]); at({ type: 'da40d' }); near(z() - z0, 0.0315, 1e-6); assert.deepEqual([seen(), names()], [[true, false, false, false], [false, false, true, true]]); at({ type: 'da40_180' }); near(z(), z0, 1e-9); assert.deepEqual(seen(), [true, true, true, true], 'and back');
  for (const [id, key] of [['prop', 'prop'], ['mixture', 'mix']]) { at({}); const x = mid(ck, top, id)[0]; at({ eng: [{ thr: 0, [key]: 0 }] }); assert.ok(x - mid(ck, top, id)[0] > 0.06, `${id} forward with nothing to set it, aft at 0`); }
  const wheel = ck.parts.get('trim').o[0].pivot; at({ trim: 5 }); assert.ok(wheel.rotation.z > 0.5, 'the top of the wheel goes aft'); at({ trim: -5 }); assert.ok(wheel.rotation.z < -0.5);
});

test('the 737: the trim wheels turn aft for nose up, every lever stands at its name on the plate it comes out of, each pilot has the PFD outboard and the ND inboard', async () => {
  const names = {}, g = { a: [1, 0, 0, 1, 0, 0] }, { ck, top } = await open('models/b738.json'), turn = (trim) => { ck.update(state({ trim }), 1); return ['trim1', 'trim2'].map((id) => ck.parts.get(id).o[0].pivot.rotation.z); }, zero = turn(0); turn(2).forEach((v, k) => assert.ok(v > zero[k] + 0.5)); turn(-2).forEach((v, k) => assert.ok(v < zero[k] - 0.5));
  // the plate's drawing: 2 units a millimetre, its middle at x = 16.26; the names by where they are written
  const env = { clamp, DEG, AC: SIM.AC, PK: {}, pkD: DEG, pkText: (_, t, x, y) => { (names[t] ||= []).push([x, y]); }, pkBox() {}, pkLine() {}, pkPoly() {}, pkDisc() {}, pkStill: (q, mem, key, x, y, w, h, paint) => paint(q) }, C = new Function('COCKPITS', ...Object.keys(env), `'use strict';\n${read('src/84-cockpit-b738.js')}\nfunction ckStick() {} function ckPedal() {} function ckThr() {} function ckFlap() {} function ckTrim() {} function ckBrake() {} function ckGear() {}\nlet ckDrawer = (d) => { throw d; }; return COCKPITS;`)({}, ...Object.values(env))['models/b738.json'];
  let quad = null; try { C.parts.find((p) => p.id === 'quadrant').tick({ made: [{ material: { emissiveMap: { image: {} } } }] }, { type: 'b737_800' }, { glow: 0.9 }, 1); } catch (d) { quad = d; } const levers = json('data/aircraft/b737_800.json').aero.flaps.detents.v.map((d) => ({ label: String(d.name) })); quad.draw(g, { cfg: { flaps: levers }, trimN: 0 }, {});
  const x = (t) => 16.26 - (names[t][0][1] - 420) / 2000, slot = (id) => { const o = ck.parts.get(id).o[0], m = o.pivot, v = 0.3735 - m.position.y, w = mid(ck, top, id); return m.position.x + (w[0] - m.position.x) / (w[1] - m.position.y) * v; };   // where the line from the pivot to the middle of the lever meets the plate
  levers.forEach((d, i) => { for (let k = 0; k < 120; k++) ck.update(state({ cfg: { flap: i } }), 1 / 60); near(slot('flaps'), x(d.label), 0.006, `flaps ${d.label}`); }); ['DOWN', 'ARMED', 'UP'].forEach((t, sb) => { for (let k = 0; k < 120; k++) ck.update(state({ b7: { sb } }), 1 / 60); const at = t === 'UP' ? 16.26 - (names.UP.find((p) => p[0] < 290)[1] - 420) / 2000 : x(t); near(slot('speedbrake'), at, 0.006, `speed brake ${t}`); });
  const z = (id) => { const a = ck.screens.find((s) => s.spec.id === id).o.geometry.attributes.position.array, l = [], r = []; for (let i = 2; i < a.length; i += 3) (a[i] < 0 ? l : r).push(a[i]); return [l, r].map((q) => (Math.min(...q) + Math.max(...q)) / 2); }; const [pl, pr] = z('pfd'), [nl, nr] = z('nd'); assert.ok(pl < nl && nr < pr, `${[pl, nl, nr, pr]}`); near(pl, -pr, 0.002); near(nl, -nr, 0.002);
});

test('the A320: levers as the autothrust and the spoilers leave them, wheels that turn with the stabilizer', async () => {
  const { ck, top } = await open('models/a320ceo.json'), bus = { lever: 0.8, ths: 0, spl: '' }, hold = { x: 0, y: 0, rud: 0, brake: 0 }, go = (o = {}, n = 120) => { for (let i = 0; i < n; i++) ck.update({ ...state({ thr: 0.3, brake: 0.8 }), bus: { ...bus, ...o.bus }, stick: { ...hold, ...o.stick } }, 1 / 60); }, at = (id, k, c) => mid(ck, top, id, c)[k];
  go(); const cl = at('thr', 0), up = at('spdbrk', 1), foot = at('brakeL', 0), grip = [0, 2].map((k) => at('stick', k)); near(ck.parts.get('thr').o[0].pivot.rotation.z, 0, 1e-9, 'the file has the thrust levers in the CL gate');
  for (const [v, deg] of [[0, 25], [0.9, -10], [1, -20]]) { go({ bus: { lever: v } }); near(ck.parts.get('thr').o[0].pivot.rotation.z / DEG, deg, 1e-6, `lever at ${v}`); assert.equal(Math.sign(at('thr', 0) - cl), v < 0.8 ? -1 : 1); }
  go({ bus: { spl: 'ARM' } }); near(at('spdbrk', 1) - up, 0.016, 1e-6, 'pulled up to arm'); go({ bus: { spl: 'OUT' } }); near(at('spdbrk', 1) - up, 0.016, 1e-6, 'and it stays there'); go();
  near(at('brakeL', 0), foot, 1e-9, 'the automatic brake does not move the pedals'); go({ stick: { brake: 1 } }); assert.ok(at('brakeL', 0) > foot + 0.008);
  go({ stick: { x: 1, y: 1 } }); assert.ok(at('stick', 0) < grip[0] - 0.02 && at('stick', 2) > grip[1] + 0.025, 'back and to the right'); assert.equal(ck.parts.get('stick').o.length, 1, 'the co-pilot\'s does not follow');
  go({ bus: { ths: 5 } }); for (const o of ck.parts.get('trim').o) near(o.pivot.rotation.z / DEG, 80, 1e-6, 'nose up: the top of the wheel goes aft');
  // the lever rises over the gate on its way and is down in it
  go(); const y = at('flaps', 1); let most = 0; for (let i = 0; i < 60; i++) { ck.update({ ...state({ cfg: { flap: 1 } }), bus }, 1 / 60); most = Math.max(most, at('flaps', 1) - y); } assert.ok(most > 0.004 && most < 0.008, `${most}`); near(at('flaps', 1), y, 0.001);
  // the second lower display is drawn four times a second, as strongly lit as the screens of the file
  const { ck: c2 } = await open('models/a320ceo.json'), [p] = c2.parts.get('lower').o[0].made; let n = 0; p.userData.ctx = { canvas: { width: 511 }, setTransform() { n++; } }; p.material.emissiveMap = {}; for (let i = 0; i < 300; i++) c2.update({ ...state(), spd: {} }, 1 / 60); near(n, 20, 1, 'pictures in 5 s'); assert.equal(p.material.emissiveMap.needsUpdate, true); assert.equal(p.material.emissiveIntensity, 0.9);
});

test('the ATR: levers go from mark to mark of the quadrant, the power levers back to ground idle once the propellers slow down on the runway, the knob of the gear lever lights when the legs are missing', async () => {
  const { ck, top, ac } = await open('models/atr72_600.json'), go = (over, eng) => { const S = { ...state(over), warn: over.warn || [] }; if (eng) S.eng = [eng, eng]; for (let i = 0; i < 120; i++) ck.update(S, 1 / 60); }, turn = (id) => ck.parts.get(id).o[0].pivot.rotation.z / DEG;
  // heights of the printed marks on the picture (px), which lies on a cylinder of 0.1677 m about the axis of the levers from x 9.6544 (624 px) aft, 1.4 mm a px
  const mark = (v) => Math.asin((9.6544 - (v - 624) * 0.0014 - 9.5343) / 0.1677) / DEG, M = { 0: 659.7, 15: 711.3, 30: 763.7, 100: 651, FI: 695.6, GI: 739.7 };
  [0, 15, 30].forEach((d, i) => { go({ cfg: { flap: i } }); near(turn('flaps'), mark(M[0]) - mark(M[d]), 1.5, `flaps ${d}`); });
  for (const [thr, np, to] of [[0, 100, 'FI'], [1, 100, 100], [0, 71, 'GI'], [0, undefined, 'FI']]) { go({}, { thr, np }); near(turn('power1'), mark(M.GI) - mark(M[to]), 1.5, `${to}`); near(turn('power2'), turn('power1'), 1e-9); }
  const lamp = () => ck.parts.get('gear').o[0].made[0].material.emissiveIntensity; ac.pose({}); go({}); assert.equal(lamp(), 0); go({ warn: ['GEAR'] }); assert.ok(lamp() > 0.5);
  // the rocker leans while the trim runs by hand, lower half in for nose up, and not when the Autopilot trims
  const run = (rate, ap) => { let S; for (let i = 0; i < 20; i++) { S = { ...state({ trim: i / 60 * rate }), modes: { ap } }; ck.update(S, 1 / 60); } return turn('trim'); }; assert.ok(run(0.5, 'MAN') > 5); assert.ok(run(-0.5, 'MAN') < -5); assert.equal(Math.abs(run(0, 'MAN')), 0); assert.equal(Math.abs(run(0.5, 'AP')), 0); assert.ok(top.visible);
});

test('the trainer\'s gear lamps: green down and locked, red on the way and with the handle against the legs, dark when up', async () => {
  const { ck, ac } = await open('models/trainer.json'), lamp = (cfg) => { ck.update(state({ cfg }), 0.02); return ck.parts.get('lamps').o.map((o) => { const l = o.made.filter((m) => m.name === 'lamp'); assert.equal(l.length, 3); return l.map((m) => (m.material.emissiveIntensity > 0 ? (m.material.emissive.hex > 0xff0000 ? 'red' : 'green') : 'dark')).join(); }); };
  assert.deepEqual(lamp({}), ['green,green,green', 'green,green,green']); assert.equal(lamp({ gear: 0, gearPos: 0.6, gearLocked: false })[0], 'red,red,red'); assert.equal(lamp({ gear: 1, gearPos: 0, gearLocked: false })[0], 'red,red,red'); assert.equal(lamp({ gear: 0, gearPos: 0, gearLocked: false })[0], 'dark,dark,dark');
  ac.lightMat.uniforms.uNightF.value = 1; ac.pose({}); lamp({}); assert.ok(ck.parts.get('lamps').o[0].made[0].material.emissiveIntensity < 0.1, 'dimmed at night');
});

test('the screens: all drawn at the first look, then each at its own rate, never more than two in a frame; none without a look', async () => {
  for (const url of Object.keys(ROWS)) for (const fps of [30, 60]) {
    const { ck, ac } = await open(url), n = () => ck.screens.map((s) => s.tex?.version || 0); ac.pose({}); assert.ok(n().every((v) => v === 0) && ck.screens.every((s) => s.o.material === s.base), 'nothing drawn yet: the picture of the file');
    ck.update(null, 0.02); assert.ok(n().every((v) => v === 0), 'no flight, nothing to show'); ck.update(state(), 1 / fps); assert.ok(n().every((v) => v === 1) && ck.screens.every((s) => s.o.material === s.mat));
    const a = n(); for (let i = 0; i < 10 * fps; i++) { const b = n(); ck.update(state(), 1 / fps); const c = n(); assert.ok(c.reduce((s, v, k) => s + v - b[k], 0) <= PURE.CK_REDRAWS); }
    const want = ck.screens.map((s) => Math.min(s.drawer.hz, fps)), got = n().map((v, k) => (v - a[k]) / 10), load = want.reduce((s, x) => s + x, 0); if (load <= PURE.CK_REDRAWS * fps * 0.8) got.forEach((v, k) => assert.ok(v >= want[k] * 0.7 && v <= want[k] * 1.05, `${ck.screens[k].spec.id}: ${v} Hz of ${want[k]} at ${fps} fps`)); else assert.ok(got.every((v, k) => v >= want[k] * 0.3), `${got}`);
  }
  for (const [q, k] of [['low', 0.5], ['medium', 0.75], ['high', 1]]) { const { ck } = await open('models/c172s.json', { quality: q }); ck.update(state(), 0.1); assert.equal(ck.screens[0].ctx.canvas.width, 1024 * k, q); }
});

test('the screens dim with the picture of the file; a printed dial shines a tenth as much by day', async () => {
  const { ck, ac } = await open('models/c172s.json'); ck.update(state(), 0.1); const [pfd, asi] = ['pfd', 'asi'].map((id) => ck.screens.find((s) => s.spec.id === id)); ac.pose({}); near(pfd.mat.emissiveIntensity, 0.9, 1e-9); assert.ok(asi.mat.emissiveIntensity < 0.1 && asi.mat.map === asi.tex);
  ac.lightMat.uniforms.uNightF.value = 1; ac.pose({}); near(pfd.mat.emissiveIntensity, 0.05, 1e-9); near(asi.mat.emissiveIntensity, 0.02, 1e-9, 'lit enough to be read');
});

test('the drawers the rows name are all in the registry, in the shape of the glass they are for', async (t) => {
  const kits = fs.readdirSync(new URL('../src/', import.meta.url)).filter((f) => /^8[123]-panel-/.test(f)).sort(); if (!kits.length) return t.skip('no 81-panel-kit.js in this tree');
  const panels = new Function(...Object.keys(SIM), `'use strict';\n${kits.map((f) => read('src/' + f)).join('\n')}\nreturn PANELS;`)(...Object.values(SIM));
  for (const id of new Set(DRAWN)) assert.ok(panels[id], `${id} is not in PANELS`);
  for (const url of Object.keys(ROWS)) for (const s of (await open(url)).ck.screens) if (typeof s.spec.draw === 'string') near(panels[s.spec.draw].w / panels[s.spec.draw].h, s.aspect, s.aspect * 0.03, `${url} ${s.spec.id}`);
});

test('what does not fit stays as it is: no drawers, one that fails, a file that has changed', async () => {
  const url = 'models/c172s.json';
  const bare = await open(url, { panels: null }); assert.deepEqual(bare.said, []); assert.deepEqual(bare.ck.screens.map((s) => s.spec.id), ['strip'], 'without the registry only the drawing of the row itself'); bare.ck.update(state(), 0.1);
  // a drawer that throws: one warning, the picture stays there, the other screens go on
  const panels = drawers({ g1000_mfd: { draw() { throw new Error('no map'); } }, g1000_pfd: { hz: 20 } }), r = await open(url, { panels }); for (let i = 0; i < 60; i++) r.ck.update(state(), 1 / 20); assert.equal(r.said.length, 1); assert.match(String(r.said[0]), /no map/); const mfd = r.ck.screens.find((s) => s.spec.id === 'mfd'); assert.ok(mfd.o.material === mfd.base && mfd.off); assert.ok(panels.g1000_pfd.n > 20);
  // a file whose flap lever has moved 3 cm, whose throttle has lost a corner: those two stay in the mesh, one warning names them
  const file = json('data/' + url), whole = await open(url), m = openFile(file), pr = m.json.meshes[m.NODES.fuselage.n.mesh].primitives.find((q) => m.json.materials[q.material].name === 'AFL_palette'), v = m.json.accessors[pr.attributes.POSITION], view = m.json.bufferViews[v.bufferView], from = 20 + m.bin.readUInt32LE(12) + 8 + (view.byteOffset || 0) + (v.byteOffset || 0), bin = Buffer.from(m.bin);
  for (let i = 0; i < v.count; i++) { const p = [0, 4, 8].map((k) => bin.readFloatLE(from + i * 12 + k)); if (p[0] > 0.594 && p[0] < 0.645 && p[1] > -0.186 && p[1] < -0.17 && p[2] > 0.16 && p[2] < 0.192) bin.writeFloatLE(p[2] + 0.05, from + i * 12 + 8); }
  const moved = await open(url, { file: { ...file, glb: bin.toString('base64') } }); assert.deepEqual([...moved.ck.parts.keys()], [...whole.ck.parts.keys()].filter((k) => k !== 'flaps')); assert.equal(moved.ck.lost.length, 2, 'the part and its place to click'); assert.equal(moved.ck.hots.some((h) => h.spec.id === 'flaps'), false); moved.ck.update(state({ cfg: { flap: 2 } }), 1);
  assert.equal(kept(moved.ck, moved.N) - kept(whole.ck, whole.N), 88, 'its triangles are still in the big mesh');
  // a file whose cockpit has another material: the model flies, no lever moves, one warning
  const none = await open(url, { file: edited(file, (j) => { j.materials.find((x) => x.name === 'AFL_palette').name = 'AFL_paint'; }) }); assert.ok(none.top.visible); assert.deepEqual(none.ck.screens.map((s) => s.spec.id), whole.ck.screens.map((s) => s.spec.id)); assert.ok([...none.ck.parts.values()].every((p) => !p.spec.pick)); assert.equal(none.said.length, 1);
});

test('a click: the lever under it, the side of its knob, the way it goes on the screen; the glow comes and goes', async () => {
  // the ray's hits as three.js gives them, the nearest first
  const ray = (...at) => ({ intersectObjects: (list) => at.filter(([o]) => list.includes(o)).map(([object, p]) => ({ object, point: new V3(...p) })) });
  for (const [url, id, S, plus, minus] of [
    ['models/trainer.json', 'flaps', { cfg: { flap: 1 } }, [-0.02, 0, 0], [0.02, 0, 0]], ['models/trainer.json', 'gear', { cfg: { gear: 1 } }, [0, -0.01, 0], [0, 0.01, 0]], ['models/trainer.json', 'thr', { thr: 0.5 }, [0.02, 0, 0], [-0.02, 0, 0]], ['models/trainer.json', 'trim', {}, [-0.02, 0.01, 0], [0.02, 0.01, 0]],
    ['models/c172s.json', 'flaps', { cfg: { flap: 2 } }, [0, -0.01, 0], [0, 0.01, 0]], ['models/c172s.json', 'thr', { thr: 0.5 }, [0.02, 0, 0], [-0.02, 0, 0]], ['models/c172s.json', 'trim', {}, [-0.06, -0.03, 0], [-0.06, 0.03, 0]],
    ['models/atr72_600.json', 'flaps', { cfg: { flap: 1 } }, [-0.02, 0, 0], [0.02, 0, 0]], ['models/atr72_600.json', 'gear', { cfg: { gear: 1 } }, [0, -0.01, 0], [0, 0.01, 0]], ['models/atr72_600.json', 'thr', { thr: 0.5 }, [0.02, 0, 0], [-0.02, 0, 0]], ['models/atr72_600.json', 'trim', {}, [-0.003, -0.008, 0], [-0.003, 0.008, 0]],
  ]) {
    const { ck, top } = await open(url); for (let i = 0; i < 60; i++) ck.update(state(S), 0.05); const h = ck.hots.find((x) => x.spec.id === id), part = h.parts[0].spec.id, c = mid(ck, top, part), o = h.parts[0].o[0], solid = o.meshes[0] || o.made[0];
    for (const [d, want] of [[plus, 1], [minus, -1]]) { const p = c.map((v, k) => v + d[k]); for (const target of [h.boxes[0], solid]) { const got = ck.hit(target === solid ? ray([h.boxes[0], p], [solid, p]) : ray([target, p])); assert.deepEqual([got.id, got.part, got.side], [id, part, want], `${url} ${id} ${d}`); } }
    // the box covers the part with room round it, and is never drawn
    const b = h.boxes[0]; assert.equal(b.visible, false); const a = b.geometry.attributes.position.array; for (const k of [0, 1, 2]) { let lo = 9, hi = -9, plo = 9, phi = -9; for (let i = k; i < a.length; i += 3) { lo = Math.min(lo, a[i]); hi = Math.max(hi, a[i]); } for (const m of o.meshes.length ? o.meshes : o.made) { const q = m.geometry.attributes.position.array; for (let i = k; i < q.length; i += 3) { plo = Math.min(plo, q[i]); phi = Math.max(phi, q[i]); } } assert.ok(hi - lo > phi - plo + 0.02, `${id}: room along ${k}`); }
    ck.hover(id); const lit = () => o.pivot.children.filter((x) => x.material.transparent && x.visible).length; assert.ok(lit() > 0); ck.hover(id); ck.hover(null); assert.equal(lit(), 0);
  }
  const { ck } = await open('models/trainer.json'); assert.equal(ck.hit(ray()), null); V3.prototype.project = function () { return this; };
  const t = ck.travel('gear', null, 1000, 800); assert.deepEqual(t.range, [0, 1]); assert.ok(t.y > 5, 'the handle goes down on the screen'); assert.equal(ck.travel('trim', null, 1000, 800), null, 'a wheel turns on the spot'); assert.equal(ck.travel('nothing', null, 1, 1), null); delete V3.prototype.project;
});

test('what the cockpit adds takes the light inside it, where the model has one', async () => {
  const lit = new Set(), CABIN = { light: (m) => { lit.add(m); return m; } };
  const r = await dress({ 'models/trainer.json': TRAINER }, { rows: `${COCKPIT_TEXT.rows}\nbuildCockpit = ((f) => (...a) => f(...a.slice(0, 5), CABIN))(buildCockpit);`, more: { ...page(drawers()), CABIN } }), ck = r.ac.cockpit; ck.update(state(), 0.1);
  for (const s of ck.screens) assert.ok(lit.has(s.mat), s.spec.id); for (const p of ck.parts.values()) for (const o of p.o) for (const m of o.made) assert.ok(lit.has(m.material) || m.material === ck.parts.get('stick').o[0].meshes[0].material, `${p.spec.id}: a material of its own or the model's palette`);
});

test('whose cockpit it is: the trainer\'s, the type\'s, none for a type with only the generic picture', async () => {
  const r = await open('models/c172s.json'), { ac } = r; assert.equal(ac.cockpit.row, r.ck.row); assert.ok(r.ck.row.screens.some((s) => s.id === 'mfd')); const c = json('data/aircraft/da42_tae125.json');
  ac.fit(null); assert.ok(ac.cockpit.parts.has('stick'), 'the trainer again'); ac.fit({ ...TY.modelSpec('da42_tae125', c, SIM.acFromCard(c)), id: 'other' }); assert.equal(ac.cockpit, null); const d = await dress({ 'models/trainer.json': new Error('gone') }, { ...COCKPIT_TEXT, more: page(drawers()) }); assert.equal(d.ac.cockpit, null, 'the drawn trainer has none');
});

test('the A321 and the A330 in the A320\'s flight deck: only in the cockpit view, the pilot\'s eye at the card\'s eye, and the A320 itself unmoved by it', async () => {
  const A320 = json('data/models/a320ceo.json'), rows = `${read('src/77-model-a320.js')}\n${COCKPIT_TEXT.rows}`, spec = (id) => { const c = json(`data/aircraft/${id}.json`), a = SIM.acFromCard(c); return { spec: TY.modelSpec(id, c, a), eye: a.eye }; };
  for (const id of ['a321ceo', 'a321neo', 'a330_300']) {
    const AC = {}, r = await dress({ 'models/trainer.json': TRAINER, 'models/a320ceo.json': A320 }, { rows, more: { ...page(drawers()), AC } }), { ac } = r, { spec: s, eye } = spec(id), lamps = [...ac.lights.geometry.attributes.position.array]; AC.eye = eye;
    ac.fit(s); assert.ok(ac.typeReady !== undefined); await ac.typeReady; assert.deepEqual(r.asked, ['models/trainer.json', 'models/a320ceo.json']); const { top, N } = typeNodes(ac, 'models/a320ceo.json'), seat = () => placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.group);
    const frame = (on) => { ac.pose({ flaps: 1, gearPos: 1 }); ac.inCockpit(false); if (on) ac.inCockpit(true); };
    frame(false); assert.ok(!top.visible && ac.root.visible && ac.body.position.y === s.lift && ac.viewScale === 1, `${id} outside: the generic picture`); frame(true); assert.ok(top.visible && !ac.root.visible && !N.pilotF.visible); seat().forEach((v, k) => near(v, [eye[0], -eye[2], eye[1]][k], 1e-6, `${id} seat`));
    frame(false); assert.ok(!top.visible && ac.root.visible); assert.deepEqual([...ac.lights.geometry.attributes.position.array], lamps, 'the lamps stay the generic model\'s');
    frame(true); ac.fit(spec('a320ceo').spec); for (const go of [() => {}, () => frame(false)]) { go(); assert.deepEqual([top.position.x, top.position.y, top.position.z].map((v) => v + 0), [0, 0, 0], 'back at its own place'); } assert.ok(top.visible && !ac.root.visible && N.pilotF.visible, 'the A320 itself'); ac.fit(s); frame(false); assert.ok(!top.visible && ac.root.visible); ac.fit(null); frame(true); assert.ok(!top.visible && ac.root.visible, 'and the trainer after it'); assert.deepEqual(r.said, []);
  }
});

test('the looks of each row fit its own limits, and lead to the panel, the levers and both sides', async () => {
  for (const url of Object.keys(ROWS)) {
    const { ck } = await open(url), L = new LookAround(ck.look); for (const k of ['home', 'panel', 'levers', 'left', 'right']) { const p = ck.look.presets[k]; assert.ok(p, `${url} ${k}`); }
    for (const [k, p] of Object.entries(ck.look.presets)) { L.preset(k); L.settle(); assert.deepEqual([[L.yaw, L.pitch, L.fov], [L.x, L.y, L.z]], [p.slice(0, 3), p[3] || [0, 0, 0]], `${url} ${k}: inside the limits`); assert.ok(Math.hypot(L.x, L.y, L.z) < 0.42, `${k}: as far as a pilot leans in the seat`); }
    assert.deepEqual(ck.look.presets.home, SIM.LOOK_HOME, 'the start is the view the page had'); assert.ok(ck.look.presets.left[0] < -45 && ck.look.presets.right[0] > 45 && ck.look.presets.panel[2] < 58);
  }
});

// ── what the pilot sees, by rays through the triangles as they stand ──
const FLOW = new Function('clamp', 'lerp', 'DEG', 'RAD', `'use strict';\n${read('src/87-flow.js')}\nreturn { lookFov };`)(clamp, (a, b, t) => a + (b - a) * t, DEG, 1 / DEG);
// a point in the picture of the cockpit camera of 90-app.js: −1…1 across and up, null behind it
function onPicture(L, eye, p, aspect) {
  const turn = (a, b, t) => [a * Math.cos(t) + b * Math.sin(t), b * Math.cos(t) - a * Math.sin(t)], o = L.offset(); let [x, y, z] = p.map((v, k) => v - eye[k] - o[k]);
  [x, y] = turn(x, y, -3 * DEG); [x, z] = turn(x, z, L.yaw * DEG); [x, y] = turn(x, y, L.pitch * DEG); const t = Math.tan(FLOW.lookFov(L.fov, L.away(), aspect) * DEG / 2); return x > 0.05 ? [z / x / t / aspect, y / x / t] : null;
}
const seat = (N, top) => placeIn(N.DATUM_PILOT_EYE || N.DATUM_EYE, [0, 0, 0], top);
// every solid mesh in sight of the pilot, with `glass` every mesh: [mesh, its triangles' corners in the model's axes, nine numbers each]
function solids(top, N, glass = false) {
  const out = []; (function walk(o) {
    if (!o.visible || (!glass && o === N.pilotF)) return; const g = o.geometry, m = o.material;
    if (g?.index && g.attributes.position && (glass || (m !== 'glass' && !m?.transparent))) { const a = g.attributes.position.array, ix = g.index.array, T = new Float64Array(ix.length * 3), at = placeIn(o, [0, 0, 0], top), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => placeIn(o, u, top).map((v, k) => v - at[k])); for (let i = 0; i < ix.length; i++) for (let k = 0; k < 3; k++) T[i * 3 + k] = at[k] + a[ix[i] * 3] * e[0][k] + a[ix[i] * 3 + 1] * e[1][k] + a[ix[i] * 3 + 2] * e[2][k]; out.push([o, T]); }
    o.children.forEach(walk);
  })(top); return out;
}
// how far along a ray (in lengths of d) the first triangle of T is, both faces; 9 for none
function first(T, a, d) {
  let best = 9; for (let i = 0; i < T.length; i += 9) {
    const ex = T[i + 3] - T[i], ey = T[i + 4] - T[i + 1], ez = T[i + 5] - T[i + 2], fx = T[i + 6] - T[i], fy = T[i + 7] - T[i + 1], fz = T[i + 8] - T[i + 2], hx = d[1] * fz - d[2] * fy, hy = d[2] * fx - d[0] * fz, hz = d[0] * fy - d[1] * fx, k = ex * hx + ey * hy + ez * hz; if (Math.abs(k) < 1e-14) continue;
    const sx = a[0] - T[i], sy = a[1] - T[i + 1], sz = a[2] - T[i + 2], u = (sx * hx + sy * hy + sz * hz) / k; if (u < 0 || u > 1) continue; const gx = sy * ez - sz * ey, gy = sz * ex - sx * ez, gz = sx * ey - sy * ex, v = (d[0] * gx + d[1] * gy + d[2] * gz) / k; if (v < 0 || u + v > 1) continue;
    const t = (fx * gx + fy * gy + fz * gz) / k; if (t > 1e-6 && t < best) best = t;
  } return best;
}
// whether something of `list` stands between two points
const hidden = (list, a, b) => { const d = b.map((v, k) => v - a[k]), e = 0.01 / Math.hypot(...d); return list.some(([, T]) => first(T, a.map((v, k) => v + e * d[k]), d) < 1 - 2 * e); };   // e: a centimetre at either end

test('the flap lever and the gear lever on an approach: a look shows each of them, clear of the other levers, the pilots and the buttons of the looks', async () => {
  for (const [url, flap, gear] of [['models/trainer.json', 'levers', 'levers'], ['models/c172s.json', 'levers'], ['models/da40.json', 'levers'], ['models/da42ng.json', 'levers', 'levers'], ['models/da42_tae125.json', 'levers', 'levers'], ['models/atr72_600.json', 'levers', 'gear'], ['models/b738.json', 'levers', 'gear'], ['models/a320ceo.json', 'levers', 'gear'], ['models/a320neo.json', 'levers', 'gear']]) {
    const { ck, top, N, ac } = await open(url), L = new LookAround(ck.look), eye = seat(N, top); ac.pose({ flaps: 1, gearPos: 1 }); ac.inCockpit(true);   // in a wide picture and in that of a window of 1280 × 720 px, whose buttons of the looks stand at the top right
    for (const thr of url.includes('b738') ? [0.2, 0.3, 0.4] : [0.3]) {   // the power of an approach, more or less, with the flaps all the way down
    for (let i = 0; i < 200; i++) ck.update(state({ thr, cfg: { flap: 9 } }), 1 / 30); const all = solids(top, N);
    for (const [id, look] of [['flaps', flap], ['gear', gear]]) {
      if (!look) continue; L.preset(look); L.settle(); const o = L.offset(), from = eye.map((v, k) => v + o[k]), own = new Set(ck.hots.find((h) => h.spec.id === id).parts.map((p) => p.o[0]).flatMap((q) => [...q.meshes, ...q.made])), rest = all.filter(([m]) => !own.has(m)); let n = 0, free = 0;
      for (const [m, T] of all) if (own.has(m)) for (let i = 0; i < T.length; i += 9) { const p = [0, 1, 2].map((k) => (T[i + k] + T[i + 3 + k] + T[i + 6 + k]) / 3), seen = [16 / 9, 908 / 656].every((aspect) => { const q = onPicture(L, eye, p, aspect); return q && Math.abs(q[0]) < 0.92 && Math.abs(q[1]) < 0.85 && !(q[0] > 0.6 && q[1] > 0.15); }); n++; if (seen && !hidden(rest, from, p)) free++; }
      assert.ok(n > 0 && free > 0.6 * n, `${url} ${id} in the look ${look}, power ${thr}: ${free} of ${n}`);
    }
    }
  }
});

test('the near plane cuts nothing open, wherever the pilot can look: walls, posts, sills, the seat', async () => {
  const near = new Function('look', 'lerp', `return ${read('src/90-app.js').match(/look\.offset\(\); camera\.near = ([^;]*);/)[1]};`), lerp = (a, b, t) => a + (b - a) * t, turn = (a, b, t) => [a * Math.cos(t) + b * Math.sin(t), b * Math.cos(t) - a * Math.sin(t)];
  for (const url of Object.keys(ROWS)) {
    const { ck, top, N, ac } = await open(url), L = new LookAround(ck.look), eye = seat(N, top), own = [...ck.parts.values()].filter((p) => p.spec.outside).flatMap((p) => p.o), shown = () => own.every((o) => o.pivot.visible); ac.pose({ flaps: 1, gearPos: 1 });
    ac.inCockpit(true); assert.ok(!own.length || !shown()); ac.inCockpit(false); assert.ok(shown(), 'the pilot\'s seat is whole from outside'); ac.inCockpit(true); ck.update(state(), 9);
    // what lies within reach of the picture's near corner from anywhere the head goes
    const made = new Set([...ck.parts.values()].flatMap((p) => p.o.flatMap((o) => o.made))), close = []; for (const [m, T] of solids(top, N)) if (!made.has(m)) for (let i = 0; i < T.length; i += 9) { const c = [0, 1, 2].map((k) => (T[i + k] + T[i + 3 + k] + T[i + 6 + k]) / 3), r = Math.max(...[0, 3, 6].map((j) => Math.hypot(...c.map((v, k) => T[i + j + k] - v)))); if (Math.hypot(...c.map((v, k) => v - eye[k])) < r + 0.5) close.push(...T.subarray(i, i + 9)); }
    const least = (yaw, pitch, fov) => { L.aim(yaw, pitch, fov); L.settle(); const o = L.offset(), from = eye.map((v, k) => v + o[k]), t = Math.tan(FLOW.lookFov(L.fov, L.away(), 16 / 9) * DEG / 2); let d = 9;
      for (let u = -1; u <= 1; u += 0.25) for (let v = -1; v <= 1; v += 0.25) { let x = 1, y = v * t, z = u * t * 16 / 9; [x, y] = turn(x, y, -L.pitch * DEG); [x, z] = turn(x, z, -L.yaw * DEG); [x, y] = turn(x, y, 3 * DEG); d = Math.min(d, first(close, from, [x, y, z])); } return d - near(L, lerp); };
    const bad = []; for (let yaw = ck.look.limits.yaw[0]; yaw <= ck.look.limits.yaw[1]; yaw += 10) for (const pitch of [-60, -35, -12, 0, 20]) { const d = least(yaw, pitch, 62); if (d < 0) bad.push(`${yaw}/${L.pitch}: ${(1000 * d).toFixed(0)} mm`); }
    assert.deepEqual(bad, [], url);
  }
});

test('no daylight through the floor: the files leave slits between floor, walls and firewall, and the page lays covers behind them', async () => {
  // Points in the slits on the right side (the left is the same). The page draws a triangle from its front only, so the skin of the aircraft
  // is no wall from inside; the boxes of the stand-in are eight corners in a row each, the first and three more give the frame
  const facing = (T, a, d) => { for (let i = 0; i < T.length; i += 9) { const t = T.subarray(i, i + 9), [ax, ay, az, bx, by, bz, cx, cy, cz] = t, n = [(by - ay) * (cz - az) - (bz - az) * (cy - ay), (bz - az) * (cx - ax) - (bx - ax) * (cz - az), (bx - ax) * (cy - ay) - (by - ay) * (cx - ax)]; if (n[0] * d[0] + n[1] * d[1] + n[2] * d[2] < 0 && first(t, a, d) < 1.2) return true; } return false; };
  const inBox = (B, a, d) => { for (let i = 0; i < B.length; i += 24) { const p = (k) => [0, 1, 2].map((j) => B[i + k * 3 + j]), o = p(0); let lo = 0, hi = 1.2; for (const k of [4, 2, 1]) { const e = p(k).map((v, j) => v - o[j]), l = e[0] ** 2 + e[1] ** 2 + e[2] ** 2, s = e.reduce((q, v, j) => q + v * (a[j] - o[j]), 0) / l, v = e.reduce((q, w, j) => q + w * d[j], 0) / l || 1e-12, t = [-s / v, (1 - s) / v].sort((x, y) => x - y); lo = Math.max(lo, t[0]); hi = Math.min(hi, t[1]); } if (lo < hi) return true; } return false; };
  for (const [url, right, slits] of [['models/c172s.json', 30, [[1.013, -0.63, 0.353], [1.013, -0.616, 0.3675], [1.013, -0.6, 0.383]]], ['models/da40.json', 60, [[0.953, -0.212, 0.2135]]], ['models/b738.json', 60, [[16.7, 0.1025, 1.05], [16.86, 0.1025, 1.009]]]]) {   // right: how far the head turns for the slit on that side
    const { ck, top, N, ac } = await open(url), L = new LookAround(ck.look), from = seat(N, top); ac.pose({ flaps: 1, gearPos: 1 }); ac.inCockpit(true); ck.update(state(), 9);
    const made = new Set([...ck.parts.values()].flatMap((p) => p.o.flatMap((o) => o.made))), file = solids(top, N).filter(([m]) => !made.has(m)), covers = [...ck.parts.values()].filter((p) => p.spec.inside).flatMap((p) => p.o.flatMap((o) => o.made)).map((m) => { const a = m.geometry.attributes.position.array; return Array.from({ length: a.length / 3 }, (_, i) => placeIn(m, [...a.slice(i * 3, i * 3 + 3)], top)).flat(); });
    let slit = 0; for (const p of slits) for (const side of [-1, 1]) { L.aim(side < 0 ? 0 : right, -60); L.settle(); const o = L.offset(), eye = from.map((v, k) => v + o[k]), d = p.map((v, k) => (k === 2 ? side * v : v) - eye[k]); if (!file.some(([, T]) => facing(T, eye, d))) slit++; assert.ok(covers.some((B) => inBox(B, eye, d)), `${url}: nothing behind the slit at ${p}, ${side}`); }
    assert.ok(slit > 0, `${url}: a wall of the file's own is there now, the cover can go`);
  }
});

test('from outside nothing that the page adds to a cockpit comes out through the skin: such covers are there in the cockpit view only', async () => {
  // seen from twelve places round the aircraft, with its glass taken for a wall: what a ray still reaches stands outside
  const far = [[8, 3, 9], [8, 3, -9], [-6, 4, 10], [-6, 4, -10], [0, 14, 3], [0, 14, -3], [3, -9, 6], [3, -9, -6], [14, 1, 0], [-1, 1, 14], [-1, 1, -14], [-3, 8, 12]], covers = {};
  for (const url of Object.keys(ROWS).filter((u) => !/b738|a320|atr/.test(u))) {   // the light ones, whose skin is close to the seats
    const { ck, top, N, ac } = await open(url), eye = seat(N, top); ac.pose({ flaps: 1, gearPos: 1 }); ck.update(state(), 9);
    const out = () => { const own = [...ck.parts.values()].flatMap((p) => p.o.flatMap((o) => (o.pivot.visible ? o.made.map((m) => [m, p.spec.id]) : []))), made = new Set(own.map(([m]) => m)), skin = solids(top, N, true).filter(([m]) => !made.has(m)), names = new Set();
      for (const [m] of own) if (m.quaternion.w !== 1) m.rotation.set(0, 0, 0);   // three.js keeps one turn of an object, the stand-in two: the one set last counts
      for (const [m, id] of own) { const a = m.geometry.attributes.position.array, n = a.length / 3; for (let i = 0; i < n && !names.has(id); i += Math.max(1, Math.floor(n / 24))) { const c = placeIn(m, [...a.slice(i * 3, i * 3 + 3)], top); if (far.some((f) => !hidden(skin, f.map((v, k) => v + (k < 2 ? eye[k] : 0)), c))) names.add(id); } }
      return [...names]; };
    ac.inCockpit(false); assert.deepEqual(out(), [], url); ac.inCockpit(true); covers[url] = out().sort(); ac.inCockpit(false); assert.deepEqual(out(), [], `${url}: and gone again`);
  }
  assert.deepEqual(covers, { 'models/trainer.json': [], 'models/c172s.json': ['rootcovers', 'strutboxes', 'toeboard'], 'models/da40.json': ['footwells', 'ledges'], 'models/da42ng.json': [], 'models/da42_tae125.json': [] }, 'what this test would have found');
});

test('a phone held upright: the look at the panel shows the whole of the pilot\'s own primary display, it fills the width and begins under the lever buttons', async () => {
  const css = fs.readFileSync(new URL('../src/template.html', import.meta.url), 'utf8'), low = +css.match(/\.viewport\.lev\.away\[data-cam="cockpit"\] \.levers \{ top: (\d+)px; \}/)[1] + +css.match(/\n\.levers \{ [^}]*height: (\d+)px;/)[1];   // px under the top of the picture
  assert.match(css, /\n\.viewport\[data-cam="cockpit"\] \.instr \{ [^}]*pointer-events: none; \}/, 'the strip lets a finger through to a lever, also when it has faded out');
  for (const url of Object.keys(ROWS)) {
    const { ck, top, N } = await open(url), L = new LookAround(ck.look), eye = seat(N, top), s = ck.screens.find((x) => x.spec.id === 'pfd'), T = solids(top, N).find(([m]) => m === s.o)[1];
    // of the screens of one drawing the pilot's own: on the pilot's side of the middle, ahead of the eye
    const mine = []; for (let i = 0; i < T.length; i += 9) { const c = [0, 3, 6].map((j) => [T[i + j], T[i + j + 1], T[i + j + 2]]); if (c.every((p) => p[0] > eye[0] + 0.2 && p[2] < 0.2)) mine.push(...c); } assert.ok(mine.length > 0, url);
    for (const aspect of [390 / 844, 412 / 700, 0.8]) { L.aspect = aspect; L.preset('panel'); L.settle(); const q = mine.map((p) => onPicture(L, eye, p, aspect)), w = Math.max(...q.map((p) => Math.abs(p[0]))), h = Math.max(...q.map((p) => Math.abs(p[1]))); assert.ok(w <= 1 && w > (aspect < 0.7 ? 0.8 : 0.6) && h < 0.9, `${url} at ${aspect.toFixed(2)}: ${w.toFixed(2)} of the width, ${h.toFixed(2)} of the height`); }
    // on 390 × 844 the picture is 390 × 523; its mode line stands in the top 20 px of the display, 8 px and more under its edge
    L.aspect = 390 / 523; L.preset('home'); L.preset('panel'); L.settle(); const y = mine.map((p) => (1 - onPicture(L, eye, p, L.aspect)[1]) / 2 * 523), top0 = Math.min(...y); assert.ok(top0 > low - 8, `${url}: the display begins at ${top0.toFixed(0)} px, the buttons end at ${low}`);
    L.aspect = 1.6; L.preset('home'); L.preset('panel'); L.settle(); assert.deepEqual([L.yaw, L.pitch, L.fov], ck.look.presets.panel.slice(0, 3), 'a wide picture keeps the whole panel');
  }
});
