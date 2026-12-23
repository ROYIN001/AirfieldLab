// The trainer's Blender model (src/71-model.js, data/models/trainer.json): the GLB in the data file holds what the
// loader and the rig of src/70-aircraft.js ask for, sits on the numbers of the card data/aircraft/trainer.json, and a
// file that cannot be read leaves the procedural trainer in place.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { M as SIM } from './harness.mjs';

const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const SRC = read('src/71-model.js'), FILE = JSON.parse(read('data/models/trainer.json')), CARD = JSON.parse(read('data/aircraft/trainer.json'));
// the page's names the file uses stay unbound here: only the pure functions are called, and dressTrainer until its fetch
const load = (stubs = {}) => new Function('fetch', 'console', 'atob', `'use strict'; let buildAircraft = () => ({ drawn: true });\n${SRC}\nreturn { readGlb, gearDoors, MODEL_PARTS, dressTrainer, buildAircraft };`)(stubs.fetch, stubs.console || console, atob);
const M = load({ fetch: () => Promise.reject(new Error('no network in this test')), console: { warn() {} } });
const bin = Buffer.from(FILE.glb, 'base64'), glb = M.readGlb(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)), { json } = glb;

// every node by name with its place and turn in the model's axes (+X nose, +Y up, +Z right), and its vertices there
const turn = ([x, y, z, w], [a, b, c]) => {
  const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return [a + w * t[0] + y * t[2] - z * t[1], b + w * t[1] + z * t[0] - x * t[2], c + w * t[2] + x * t[1] - y * t[0]];
};
const NODES = {};
(function walk(list, up, parent) {
  for (const i of list) {
    const n = json.nodes[i], path = [n, ...up];
    const place = (p) => path.reduce((q, m) => { const r = m.rotation ? turn(m.rotation, q) : q, t = m.translation || [0, 0, 0]; return r.map((v, k) => v + t[k]); }, p);
    NODES[n.name] = { n, parent, at: place([0, 0, 0]), box() {
      const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const p of json.meshes[n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let k = 0; k < a.length; k += 3) place([a[k], a[k + 1], a[k + 2]]).forEach((v, j) => { lo[j] = Math.min(lo[j], v); hi[j] = Math.max(hi[j], v); }); }
      return { lo, hi };
    } };
    walk(n.children || [], path, n.name);
  }
})(json.scenes[json.scene || 0].nodes, [], null);
const near = (got, want, tol, what) => got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) <= tol, `${what}: ${got.map((x) => x.toFixed(4))} against ${want}`));
const frd = ([x, y, z]) => [x, -z, y];

test('the data file: source, licence, the GLB byte for byte, a size a phone can load', () => {
  assert.ok(FILE.source && /MIT/.test(FILE.license));
  assert.match(FILE.source, /ค่าประมาณ/);
  assert.equal(crypto.createHash('sha256').update(bin).digest('hex'), FILE.sha256);
  assert.ok(bin.length < 3e6, `${(bin.length / 1e6).toFixed(2)} MB`);
  const tri = json.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + json.accessors[p.indices].count / 3, 0);
  assert.ok(tri > 30000 && tri < 60000, `${tri} triangles`);
});

test('every part the rig turns is there, and the wheels hang under their struts', () => {
  assert.deepEqual(M.MODEL_PARTS.filter((k) => !NODES[k]), []);
  for (const [child, parent] of [['steer', 'nose'], ['nose_oleo', 'steer'], ['nose_wheel', 'nose_oleo'], ['mainL_oleo', 'mainL'], ['mainL_wheel', 'mainL_oleo'], ['mainR_oleo', 'mainR'], ['mainR_wheel', 'mainR_oleo'],
    ['ailL', 'H_ailL'], ['ailR', 'H_ailR'], ['flapL', 'H_flapL'], ['flapR', 'H_flapR'], ['rud', 'H_rud']]) assert.equal(NODES[child].parent, parent, child);
  // the materials the loader makes, the textures it names, and nothing its reader does not know
  const known = [...SRC.matchAll(/\b(AFL_\w+):/g)].map((m) => m[1]);
  assert.deepEqual(json.materials.map((m) => m.name).filter((n) => !known.includes(n)), []);
  assert.deepEqual([...SRC.matchAll(/tex\.(\w+)/g)].map((m) => m[1]).filter((n) => !json.images.some((i) => i.name === n)), []);
  for (const m of json.meshes) for (const p of m.primitives) for (const i of [p.indices, ...['POSITION', 'NORMAL', 'TEXCOORD_0'].map((k) => p.attributes[k])]) assert.equal(glb.accessor(i).array.length, json.accessors[i].count * glb.accessor(i).size);
});

test('the model sits on the card: span, length, eye, antenna, propeller, wheels', () => {
  const ac = SIM.acFromCard(CARD), body = Object.values(NODES).filter((x) => x.n.mesh !== undefined).map((x) => x.box());
  const ext = (k) => Math.max(...body.map((b) => b.hi[k])) - Math.min(...body.map((b) => b.lo[k]));
  assert.ok(Math.abs(ext(2) - ac.b) < 0.06, `span ${ext(2)}`);   // the tip lights stand 2 cm out on each side
  assert.ok(Math.abs(ext(0) - 10.1) < 0.05, `length ${ext(0)}`);
  near(NODES.DATUM_EYE.at, frd(ac.eye), 1e-4, 'eye'); near(NODES.DATUM_GSANT.at, frd(ac.gsAnt), 1e-4, 'antenna'); near(NODES.blades.at, frd(ac.engines[0].pos), 1e-4, 'propeller');
  // each tyre's lowest point is the card's wheel point
  const at = { nose: ac.gear.find((g) => g.b[0] > 0), mainL: ac.gear.find((g) => g.b[1] < 0), mainR: ac.gear.find((g) => g.b[1] > 0) };
  for (const [k, g] of Object.entries(at)) {
    const { lo, hi } = NODES[k + '_wheel'].box();
    near([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], frd(g.b), 0.004, k); near(NODES['DATUM_CONTACT_' + k].at, frd(g.b), 1e-4, k + ' datum');
  }
  // the propeller clears the ground with every strut fully in (0.25 m)
  assert.ok(ac.gear[0].b[2] - NODES.blades.box().hi[1] > 0.2, 'propeller clearance');
});

test('gear doors: shut with the gear up, the main doors shut again with it down, open while the legs move', () => {
  assert.deepEqual(M.gearDoors(0), { main: 0, nose: 0 }); assert.deepEqual(M.gearDoors(1), { main: 0, nose: 1 });
  for (let g = 0.25; g <= 0.75; g += 0.05) assert.deepEqual(M.gearDoors(g), { main: 1, nose: 1 });
  for (let g = 0; g <= 1; g += 0.01) for (const v of Object.values(M.gearDoors(g))) assert.ok(v >= 0 && v <= 1);
});

test('a model that cannot be loaded leaves the procedural trainer and says so only in the console', async () => {
  const replies = { offline: () => Promise.reject(new TypeError('Failed to fetch')), missing: async () => ({ ok: false, status: 404 }), junk: async () => ({ ok: true, json: async () => ({ glb: btoa('not a model, only text') }) }) };
  for (const [k, fetch] of Object.entries(replies)) {
    const said = [], L = load({ fetch, console: { warn: (...a) => said.push(a) } }), ac = L.buildAircraft();
    assert.ok(ac.drawn, k); assert.equal(await ac.dressed, ac, k); assert.equal(ac.model, undefined, k); assert.equal(said.length, 1, k);
  }
});

test('the page draws the model through buildAircraft and waits for nothing', () => {
  assert.match(read('src/90-app.js'), /const ac3 = buildAircraft\(\);/);
  assert.match(SRC, /fetch\('models\/trainer\.json'\)/);
  assert.ok(!/THREE\./.test(SRC.slice(0, SRC.indexOf('async function modelMaterials')).replace(/\/\/.*$/gm, '')), 'the reader is pure');
});
