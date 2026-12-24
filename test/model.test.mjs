// The trainer's Blender model (src/71-model.js, data/models/trainer.json): the GLB in the data file holds what the
// loader and the rig of src/70-aircraft.js ask for, sits on the numbers of the card data/aircraft/trainer.json, goes
// through the whole loader into a rig on a small stand-in for three.js, and a file that cannot be read or fitted leaves
// the procedural trainer whole.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { M as SIM } from './harness.mjs';
import { read, SRC, OPTS, near, frd, openFile, triangles, taperedArea, rig, edited, dress as dressFiles } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/trainer.json')), CARD = JSON.parse(read('data/aircraft/trainer.json'));
// the page's names the file uses stay unbound here: only the pure functions are called, and dressTrainer until its fetch
const load = (stubs = {}) => new Function('fetch', 'console', 'atob', `'use strict'; let buildAircraft = () => ({ drawn: true });\n${OPTS}\n${SRC}\nreturn { readGlb, gearDoors, MODEL_PARTS, dressTrainer, buildAircraft };`)(stubs.fetch, stubs.console || console, atob);
const M = load({ fetch: () => Promise.reject(new Error('no network in this test')), console: { warn() {} } });
const MODEL = openFile(FILE), { bin, glb, json, NODES } = MODEL;
const wingArea = () => taperedArea(MODEL, Array.from({ length: 34 }, (_, i) => 1.25 + i * 0.1));
const dress = (file, change) => dressFiles({ 'models/trainer.json': file }, { change });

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
  const long = CARD.airframe.geometry.length.v; assert.ok(Math.abs(ext(0) - long) < 0.05, `length ${ext(0)} against ${long}`);
  assert.ok(Math.abs(wingArea() - ac.S) < 0.25, `wing area ${wingArea()}`);
  near(NODES.DATUM_EYE.at, frd(ac.eye), 1e-4, 'eye'); near(NODES.DATUM_GSANT.at, frd(ac.gsAnt), 1e-4, 'antenna'); near(NODES.blades.at, frd(ac.engines[0].pos), 1e-4, 'propeller');
  // each tyre's lowest point is the card's wheel point
  const at = { nose: ac.gear.find((g) => g.b[0] > 0), mainL: ac.gear.find((g) => g.b[1] < 0), mainR: ac.gear.find((g) => g.b[1] > 0) };
  for (const [k, g] of Object.entries(at)) {
    const { lo, hi } = NODES[k + '_wheel'].box();
    near([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], frd(g.b), 0.004, k); near(NODES['DATUM_CONTACT_' + k].at, frd(g.b), 1e-4, k + ' datum');
  }
  // the propeller clears the ground with every strut fully in: the line through the pushed-in wheel points, at the hub
  const [xn, zn] = [at.nose.b[0], at.nose.b[2] - at.nose.stroke], [xm, zm] = [at.mainL.b[0], at.mainL.b[2] - at.mainL.stroke], [hx, hy] = NODES.blades.at;
  let R = 0; for (const p of json.meshes[NODES.blades.n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2])); }
  const clear = zn + (hx - xn) * (zn - zm) / (xn - xm) + hy - R; assert.ok(R > 0.9 && clear > 0.02, `propeller of ${R} m clears by ${clear} m`);
});

test('gear doors: shut with the gear up, the main doors shut again with it down, open while the legs move', () => {
  assert.deepEqual(M.gearDoors(0), { main: 0, nose: 0 }); assert.deepEqual(M.gearDoors(1), { main: 0, nose: 1 });
  for (let g = 0.25; g <= 0.75; g += 0.05) assert.deepEqual(M.gearDoors(g), { main: 1, nose: 1 });
  for (let g = 0; g <= 1; g += 0.01) for (const v of Object.values(M.gearDoors(g))) assert.ok(v >= 0 && v <= 1);
});

test('a model that cannot be loaded leaves the procedural trainer and says so only in the console', async () => {
  const replies = { offline: [() => Promise.reject(new TypeError('Failed to fetch')), /Failed to fetch/], missing: [async () => ({ ok: false, status: 404 }), /404/], junk: [async () => ({ ok: true, json: async () => ({ glb: btoa('not a model, only text') }) }), /GLB/] };
  for (const [k, [reply, why]] of Object.entries(replies)) {
    const said = [], asked = [], L = load({ fetch: (...a) => { asked.push(a); return reply(); }, console: { warn: (...a) => said.push(a) } }), ac = L.buildAircraft();
    assert.ok(ac.drawn, k); assert.equal(await ac.dressed, ac, k); assert.equal(ac.model, undefined, k); assert.equal(said.length, 1, k);
    assert.match(String(said[0][1].message), why, k); assert.deepEqual(asked, [['models/trainer.json', { cache: 'no-cache' }]], k);
  }
});

// how far the main leg or jack `o` (with what hangs on it) stands over the top of the wing: the most of its corners' height
// over the highest skin above or below them, negative while all of it is inside
const SKIN = triangles(MODEL, ['wing', 'flapL', 'flapR'], 'AFL_paint').filter((t) => t.some((v) => Math.abs(v[2]) < 1.8 && v[0] > -1.2 && v[0] < 0.6));
function skinTop(x, z) {
  let top = -Infinity;
  for (const [a, b, c] of SKIN) {
    const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue;
    const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= 0 && v >= 0 && u + v <= 1) top = Math.max(top, u * a[1] + v * b[1] + (1 - u - v) * c[1]);
  }
  return top;
}
function proud(o) {
  const c = Math.cos(o.rotation.x), s = Math.sin(o.rotation.x), seen = new Set(); let most = -Infinity;
  const go = (q, x, y, z) => {
    if (q.geometry && q.geometry.attributes.position) { const a = q.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) {
      const px = a[i] + x, py = a[i + 1] + y, pz = a[i + 2] + z, w = [px + o.position.x, py * c - pz * s + o.position.y, py * s + pz * c + o.position.z], key = w.map((v) => Math.round(v * 200)).join(); if (seen.has(key)) continue;
      seen.add(key); const t = skinTop(w[0], w[2]); if (t > -Infinity) most = Math.max(most, w[1] - t);
    } }
    for (const k of q.children) go(k, x + k.position.x, y + k.position.y, z + k.position.z);
  };
  go(o, 0, 0, 0); return most;
}

test('the whole loader: the real file takes the place of the drawn parts, and the rig turns the new ones', async () => {
  const before = rig(), { ac, N, said } = await dress(FILE, (a) => { a.old = []; for (const o of a.root.children) if (!['disc', 'nacelles'].includes(o.name)) o.traverse((m) => m.geometry && a.old.push(m.geometry)); a.helmets[0].visible = false; });
  assert.deepEqual(said, []); assert.equal(ac.model.name, 'trainer-model');
  assert.deepEqual(ac.root.children.map((o) => o.name).sort(), ['disc', 'drawnBlades', 'nacelles', 'trainer-model']); assert.ok(before.root.children.some((o) => o.name === 'drawnBody'));
  assert.ok(ac.old.every((g) => g.gone === 1), 'the drawn shapes are freed once');
  let tri = 0; ac.root.traverse((o) => { if (o.geometry && o.geometry.index) { tri += o.geometry.index.count / 3; assert.ok(o.material, o.name); assert.equal(o.geometry.gone, 0); } }); assert.ok(tri > 30000, `${tri} triangles in the rig`);
  for (const k of ['ailL', 'ailR', 'flapL', 'flapR', 'elev']) assert.equal(ac.surf[k], N[k], k); assert.equal(N.rud.parent, ac.surf.rud); for (const k of ['mainL', 'mainR', 'nose', 'steer']) assert.equal(ac.gear[k], N[k], k);
  assert.equal(ac.helmets[0], N.pilotF); assert.equal(N.pilotF.visible, false, 'the pilot stays hidden when the model arrives in the cockpit view'); assert.equal(N.pilotR.visible, true);
  assert.equal(N.blades.parent, ac.blades); near([ac.blades.position.x, ac.blades.position.y, ac.blades.position.z], NODES.blades.at, 1e-6, 'blades'); assert.ok(Math.abs(ac.disc.scale.x * 1.15 - 1.1) < 0.02, 'the blur disc is as large as the propeller');
  // on the way up the doors stand open; on the ground a wheel 0.1 m under the runway pushes its strut in by 0.1 m; way made turns the wheels; the screens dim at night
  ac.group.position.set(0, 5, 0); ac.pose({ gearPos: 0.5 }); assert.ok(N.doorMainL.rotation.x < -1.5 && N.doorMainR.rotation.x > 1.5 && N.doorNoseL.rotation.x > 1.4); assert.equal(ac.calls.at(-1)[0], 'pose');
  const y0 = N.mainL_oleo.position.y, a0 = N.mainL_wheel.rotation.z; ac.pose({ gearPos: 1 }); assert.equal(N.doorMainL.rotation.x, -0); assert.equal(N.mainL_oleo.position.y, y0);
  ac.group.position.set(0, 1.28, 0); ac.pose({ gearPos: 1 }); assert.ok(Math.abs(N.mainL_oleo.position.y - y0 - 0.1) < 1e-4); ac.group.position.set(0.29, 1.28, 0); ac.pose({ gearPos: 1 }); assert.ok(Math.abs(a0 - N.mainL_wheel.rotation.z - 1) < 0.01);
  // the retraction jacks hold on to the legs all the way up, and no part of a stowed leg comes through the top of the wing
  const rx = (o, [x, y, z]) => { const c = Math.cos(o.rotation.x), q = Math.sin(o.rotation.x); return [x + o.position.x, y * c - z * q + o.position.y, y * q + z * c + o.position.z]; }, dot = (v) => [v.x, v.y, v.z];
  const lug = Object.fromEntries(['L', 'R'].map((k) => [k, NODES[`jack${k}_rod`].at.map((c, i) => c - NODES['main' + k].at[i])])); ac.group.position.set(0, 50, 0);
  for (const g of [1, 0.75, 0.5, 0.25, 0]) {
    N.mainL.rotation.x = -(1 - g) * Math.PI / 2; N.mainR.rotation.x = -N.mainL.rotation.x; ac.pose({ gearPos: g });   // the stub's pose() turns nothing
    for (const k of ['L', 'R']) {
      near(rx(N['jack' + k], dot(N[`jack${k}_rod`].position)), rx(N['main' + k], lug[k]), 1e-6, `jack ${k} at gear ${g}`);
      for (const n of ['main' + k, `jack${k}`]) { const hi = proud(N[n]); assert.ok(hi < 0, `${n} stands ${hi} m over the wing at gear ${g}`); }
    }
  }
  // the lamps that flash are dark glass between the flashes
  const flash = new Set(); ac.root.traverse((o) => { if (o.material && !o.material.emissive && /fuselage|wing/.test(o.parent && o.parent.name) && o.material.roughness === 0.15) flash.add(o.parent.name); }); assert.deepEqual([...flash].sort(), ['fuselage', 'wing']);
  ac.spin(2, true); assert.equal(N.spinner.rotation.x, 2); assert.deepEqual(ac.calls.at(-1), ['spin', 2, true]);
});

test('a damaged file or an error on the way leaves the drawn trainer whole, with one warning', async () => {
  const cut = (n) => ({ ...FILE, glb: bin.subarray(0, bin.length - n).toString('base64') });
  // the wing's points lie past the end, in a file of the right length: the same GLB with its JSON written again
  const past = edited(FILE, (j) => { j.bufferViews[j.accessors[j.meshes[NODES.wing.n.mesh].primitives[0].attributes.POSITION].bufferView].byteOffset = 1e7; });
  const cases = { cut4: [cut(4), /cut short/], cut200k: [cut(200000), /cut short/], cut600k: [cut(600000), /cut short/], past: [past, /runs past its data/], noLights: [FILE, /null/, (a) => { a.lights = null; }], noRadius: [FILE, /undefined/, (a) => { a.disc.geometry.parameters = undefined; }], noGlb: [{ source: 'x' }, /./] };
  for (const [k, [file, why, change]] of Object.entries(cases)) {
    const { ac, said } = await dress(file, change);
    assert.equal(said.length, 1, k); assert.match(String(said[0].message), why, k); assert.equal(ac.model, undefined, k);
    assert.deepEqual(ac.root.children.map((o) => o.name), ['drawnBody', 'drawnBlades', 'disc', 'nacelles'], k); assert.equal(ac.surf.elev.name, 'elev', k); assert.equal(ac.surf.elev.parent.name, 'drawnBody', k); assert.equal(ac.blades.children[0].name, 'blade', k);
    ac.root.traverse((o) => { if (o.geometry) assert.equal(o.geometry.gone, 0, k); });
  }
});

test('the page draws the model through buildAircraft and waits for nothing', () => {
  assert.match(read('src/90-app.js'), /const ac3 = buildAircraft\(\);/);
  assert.match(SRC, /fetch\('models\/trainer\.json', FETCH_OPTS\)/);
  assert.ok(!/THREE\./.test(SRC.slice(0, SRC.indexOf('async function modelMaterials')).replace(/\/\/.*$/gm, '')), 'the reader is pure');
});
