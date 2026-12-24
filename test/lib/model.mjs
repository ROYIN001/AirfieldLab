// Shared by the tests of the 3D models (model.test.mjs, model-<type>.test.mjs): a model file opened through the page's
// own reader with its nodes in the axes of the model, checks against a card, and the whole loader of src/71-model.js run
// into a rig on a small stand-in for three.js.
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';

export const read = (p) => fs.readFileSync(new URL('../../' + p, import.meta.url), 'utf8');
export const SRC = read('src/71-model.js');
export const OPTS = /^const FETCH_OPTS = .*$/m.exec(read('src/48-data.js'))[0];   // the page's fetch options, as the page declares them
export const near = (got, want, tol, what) => got.forEach((v, k) => assert.ok(Math.abs(v - want[k]) <= tol, `${what}: ${got.map((x) => x.toFixed(4))} against ${want}`));
export const frd = ([x, y, z]) => [x, -z, y];   // a card's body axes ↔ the model's (+X nose, +Y up, +Z right)

const turn = ([x, y, z, w], [a, b, c]) => {
  const t = [2 * (y * c - z * b), 2 * (z * a - x * c), 2 * (x * b - y * a)];
  return [a + w * t[0] + y * t[2] - z * t[1], b + w * t[1] + z * t[0] - x * t[2], c + w * t[2] + x * t[1] - y * t[0]];
};
// the page's names the file uses stay unbound here: only pure functions are called
const PURE = new Function(`'use strict'; let buildAircraft = () => ({});\n${SRC}\nreturn { readGlb, legTurn, TYPE_PARTS };`)();
export const { legTurn, TYPE_PARTS } = PURE;

// A model file (parsed JSON) → { file, bin, glb, json, NODES, triangles }: NODES has every node by name with its parent,
// place(p) and at (its place and turn in the model's axes) and box(), the box of its own vertices there.
export function openFile(file) {
  const bin = Buffer.from(file.glb, 'base64'), glb = PURE.readGlb(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.length)), { json } = glb, NODES = {};
  (function walk(list, up, parent) {
    for (const i of list) {
      const n = json.nodes[i], path = [n, ...up];
      const place = (p) => path.reduce((q, m) => { const r = m.rotation ? turn(m.rotation, q) : q, t = m.translation || [0, 0, 0]; return r.map((v, k) => v + t[k]); }, p);
      NODES[n.name] = { n, parent, place, at: place([0, 0, 0]), box() {
        const lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
        for (const p of json.meshes[n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let k = 0; k < a.length; k += 3) place([a[k], a[k + 1], a[k + 2]]).forEach((v, j) => { lo[j] = Math.min(lo[j], v); hi[j] = Math.max(hi[j], v); }); }
        return { lo, hi };
      } };
      walk(n.children || [], path, n.name);
    }
  })(json.scenes[json.scene || 0].nodes, [], null);
  return { file, bin, glb, json, NODES, triangles: json.meshes.flatMap((m) => m.primitives).reduce((s, p) => s + json.accessors[p.indices].count / 3, 0) };
}
// the triangles of nodes (of one material, if named) in the model's axes
export function triangles({ json, glb, NODES }, names, material) {
  return names.flatMap((k) => json.meshes[NODES[k].n.mesh].primitives.filter((p) => !material || json.materials[p.material].name === material).flatMap((p) => {
    const a = glb.accessor(p.attributes.POSITION).array, ix = glb.accessor(p.indices).array, w = [], T = [];
    for (let i = 0; i < a.length; i += 3) w.push(NODES[k].place([a[i], a[i + 1], a[i + 2]]));
    for (let i = 0; i < ix.length; i += 3) T.push([w[ix[i]], w[ix[i + 1]], w[ix[i + 2]]]);
    return T;
  }));
}
// the triangles of nodes and all they carry as the rig has them now, in the axes of `top`; keep(mesh) picks the meshes
export function posed(N, names, top, keep = () => true) {
  const T = []; for (const k of names) N[k].traverse((o) => {
    if (!o.geometry?.attributes.position || !o.geometry.index || !keep(o)) return;
    const a = o.geometry.attributes.position.array, ix = o.geometry.index.array, w = [], at = placeIn(o, [0, 0, 0], top), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => placeIn(o, u, top).map((v, k) => v - at[k]));
    for (let i = 0; i < a.length; i += 3) w.push(at.map((v, k) => v + a[i] * e[0][k] + a[i + 1] * e[1][k] + a[i + 2] * e[2][k]));
    for (let i = 0; i < ix.length; i += 3) T.push([w[ix[i]], w[ix[i + 1]], w[ix[i + 2]]]);
  });
  return T;
}
// how many pairs of triangles, one of A and one of B, cut each other: an edge of one goes through the other
export function crossings(A, B) {
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1], a[2] - b[2]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2], cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  const through = (p, q, [a, b, c]) => { const d = sub(q, p), e = sub(b, a), f = sub(c, a), h = cross(d, f), k = dot(e, h); if (Math.abs(k) < 1e-14) return false; const s = sub(p, a), u = dot(s, h) / k, g = cross(s, e), v = dot(d, g) / k, t = dot(f, g) / k; return u >= 0 && v >= 0 && u + v <= 1 && t >= 0 && t <= 1; };
  const cut = (s, t) => [0, 1, 2].some((i) => through(s[i], s[(i + 1) % 3], t)), box = (t) => [0, 1, 2].map((k) => [Math.min(t[0][k], t[1][k], t[2][k]), Math.max(t[0][k], t[1][k], t[2][k])]);
  const boxes = B.map(box), all = [0, 1, 2].map((k) => [Math.min(...boxes.map((b) => b[k][0])), Math.max(...boxes.map((b) => b[k][1]))]); let n = 0;
  for (const s of A) { const b = box(s); if (all.some(([lo, hi], k) => lo > b[k][1] || hi < b[k][0])) continue; B.forEach((t, i) => { if (boxes[i].every(([lo, hi], k) => lo <= b[k][1] && hi >= b[k][0]) && (cut(s, t) || cut(t, s))) n++; }); }
  return n;
}
// the leading and trailing edge x of the right wing with its flap and aileron at each station z
export function wingEdges(model, zs, names = ['wing', 'flapR', 'ailR'], material = 'AFL_paint') {
  const T = triangles(model, names, material);
  return zs.map((z) => { let lo = Infinity, hi = -Infinity; for (const t of T) for (let i = 0; i < 3; i++) { const p = t[i], q = t[(i + 1) % 3]; if ((p[2] - z) * (q[2] - z) < 0) { const x = p[0] + (q[0] - p[0]) * (z - p[2]) / (q[2] - p[2]); lo = Math.min(lo, x); hi = Math.max(hi, x); } } return { z, le: hi, te: lo, c: hi - lo }; });
}
// Reference area of a wing of one taper: a line through the chords at the stations, carried to the centre line and out
// to the tip.
export function taperedArea(model, zs) {
  let tip = 0; for (const t of triangles(model, ['wing', 'flapR', 'ailR'], 'AFL_paint')) for (const v of t) tip = Math.max(tip, v[2]);
  const cs = wingEdges(model, zs).map((e) => e.c), mz = zs.reduce((s, z) => s + z, 0) / zs.length, mc = cs.reduce((s, c) => s + c, 0) / cs.length;
  const m = zs.reduce((s, z, i) => s + (z - mz) * (cs[i] - mc), 0) / zs.reduce((s, z) => s + (z - mz) ** 2, 0), c0 = mc - m * mz;
  return 2 * tip * (c0 + m * tip / 2);
}

// the same model file with its JSON changed by edit(json): node names, places, a part taken out
export function edited(file, edit) {
  const bin = Buffer.from(file.glb, 'base64'), json = JSON.parse(bin.subarray(20, 20 + bin.readUInt32LE(12)).toString()); edit(json);
  const text = Buffer.from(JSON.stringify(json)), pad = Buffer.concat([text, Buffer.alloc(-text.length & 3, 32)]), rest = bin.subarray(20 + bin.readUInt32LE(12)), head = Buffer.from(bin.subarray(0, 20));
  head.writeUInt32LE(20 + pad.length + rest.length, 8); head.writeUInt32LE(pad.length, 12);
  return { ...file, glb: Buffer.concat([head, pad, rest]).toString('base64') };
}

// What every type's file must hold: source with its estimates named, licence, checksum, size, the parts, materials and
// textures the loader knows.
export function checkFile(m, { parts = [], maxTriangles = 60000 } = {}) {
  const { file, bin, glb, json, NODES } = m;
  assert.ok(file.source && /MIT/.test(file.license)); assert.match(file.source, /ค่าประมาณ/);
  assert.equal(crypto.createHash('sha256').update(bin).digest('hex'), file.sha256);
  assert.ok(bin.length < 3e6, `${(bin.length / 1e6).toFixed(2)} MB`);
  assert.ok(m.triangles > 10000 && m.triangles < maxTriangles, `${m.triangles} triangles`);
  assert.deepEqual([...TYPE_PARTS, ...parts].filter((k) => !NODES[k]), []);
  const known = [...SRC.matchAll(/\b(AFL_\w+):/g)].map((x) => x[1]);
  assert.deepEqual(json.materials.map((x) => x.name).filter((n) => !known.includes(n)), []);
  assert.deepEqual([...SRC.matchAll(/tex\.(\w+)/g)].map((x) => x[1]).filter((n) => !json.images.some((i) => i.name === n)), []);
  for (const x of json.meshes) for (const p of x.primitives) for (const i of [p.indices, ...['POSITION', 'NORMAL', 'TEXCOORD_0'].map((k) => p.attributes[k])]) assert.equal(glb.accessor(i).array.length, json.accessors[i].count * glb.accessor(i).size);
}
// The model against a card's flight data (acFromCard): eye, antenna, and the lowest point of each tyre on the card's wheel
// point; the size of the whole model comes back as [length, height, span]
export function checkCard({ NODES }, ac, tol = 0.004) {
  near(NODES.DATUM_EYE.at, frd(ac.eye), 1e-3, 'eye'); near(NODES.DATUM_GSANT.at, frd(ac.gsAnt), 1e-3, 'antenna');
  const at = { nose: ac.gear.find((g) => g.b[0] > 0), mainL: ac.gear.find((g) => g.b[0] < 0 && g.b[1] < 0), mainR: ac.gear.find((g) => g.b[0] < 0 && g.b[1] > 0) };
  for (const [k, g] of Object.entries(at)) {
    const { lo, hi } = NODES[k + '_wheel'].box();
    near([(lo[0] + hi[0]) / 2, lo[1], (lo[2] + hi[2]) / 2], frd(g.b), tol, k); near(NODES['DATUM_CONTACT_' + k].at, frd(g.b), 1e-3, k + ' datum');
  }
  const body = Object.values(NODES).filter((x) => x.n.mesh !== undefined).map((x) => x.box());
  return [0, 1, 2].map((k) => Math.max(...body.map((b) => b.hi[k])) - Math.min(...body.map((b) => b.lo[k])));
}

// a stand-in for three.js: a node tree with places and turns, no drawing
export class V3 {
  constructor(x = 0, y = 0, z = 0) { this.set(x, y, z); } set(x, y, z) { Object.assign(this, { x, y, z }); return this; } copy(v) { return this.set(v.x, v.y, v.z); } clone() { return new V3(this.x, this.y, this.z); }
  add(v) { return this.set(this.x + v.x, this.y + v.y, this.z + v.z); } sub(v) { return this.set(this.x - v.x, this.y - v.y, this.z - v.z); } dot(v) { return this.x * v.x + this.y * v.y + this.z * v.z; } multiplyScalar(s) { return this.set(this.x * s, this.y * s, this.z * s); }
  fromArray(a) { return this.set(...a); } applyQuaternion(q) { return this.set(...turn([q.x, q.y, q.z, q.w], [this.x, this.y, this.z])); } applyMatrix4(m) { return this.applyQuaternion(m.q).add(m.p); } setScalar(s) { return this.set(s, s, s); }
}
class Quat {
  constructor() { this.set(0, 0, 0, 1); } set(x, y, z, w) { Object.assign(this, { x, y, z, w }); return this; } copy(q) { return this.set(q.x, q.y, q.z, q.w); } fromArray(a) { return this.set(...a); } invert() { return this.set(-this.x, -this.y, -this.z, this.w); }
  setFromAxisAngle(a, t) { const s = Math.sin(t / 2); return this.set(a.x * s, a.y * s, a.z * s, Math.cos(t / 2)); }
}
export class Obj {
  constructor(geometry, material) { Object.assign(this, { geometry, material, name: '', visible: true, userData: {}, children: [], parent: null, position: new V3(), quaternion: new Quat(), scale: new V3(1, 1, 1), rotation: new V3() }); }
  add(...l) { for (const o of l) { if (o.parent) o.parent.remove(o); o.parent = this; this.children.push(o); } return this; } remove(o) { this.children = this.children.filter((c) => c !== o); o.parent = null; return this; }
  clear() { for (const o of [...this.children]) this.remove(o); return this; } traverse(f) { f(this); for (const o of this.children) o.traverse(f); } updateMatrix() { this.matrix = { p: this.position, q: this.quaternion }; }
}
export class Geo { constructor() { this.attributes = {}; this.gone = 0; } setAttribute(k, a) { this.attributes[k] = a; } setIndex(a) { this.index = a; } dispose() { this.gone++; } }
export class Attr { constructor(array, size) { Object.assign(this, { array, size, count: array.length / size }); } getY(i) { return this.array[i * this.size + 1]; } getZ(i) { return this.array[i * this.size + 2]; } setXYZ(i, ...v) { this.array.set(v, i * this.size); } }
export const T3 = { Group: Obj, Mesh: Obj, BufferGeometry: Geo, BufferAttribute: Attr, Vector3: V3, Vector2: class { constructor(...a) { this.a = a; } }, Quaternion: Quat, Texture: class { constructor(image) { this.image = image; } }, SRGBColorSpace: 'srgb', ClampToEdgeWrapping: 1, NearestFilter: 2 };
// where a point p of a node is in the axes of `top` once pose() has turned things. The stand-in keeps rotation (what the
// rig turns, x then y then z as three.js does) apart from quaternion (the rest turn of the file); no node here has both.
export function placeIn(o, p = [0, 0, 0], top = null) {
  let q = p;
  for (; o && o !== top; o = o.parent) {
    const { x, y, z } = o.rotation, R = (a, i, j, v) => { const c = Math.cos(a), s = Math.sin(a), r = [...v]; r[i] = v[i] * c - v[j] * s; r[j] = v[i] * s + v[j] * c; return r; };
    q = turn([o.quaternion.x, o.quaternion.y, o.quaternion.z, o.quaternion.w], q); q = R(x, 1, 2, R(y, 2, 0, R(z, 0, 1, q)));
    q = [q[0] + o.position.x, q[1] + o.position.y, q[2] + o.position.z];
  }
  return q;
}

// a rig with the fields buildAircraft() returns
export function rig() {
  const mk = (name, ...kids) => { const o = new Obj(new Geo()); o.name = name; o.add(...kids); return o; }, group = new Obj(), body = new Obj(), root = new Obj(), blades = mk('drawnBlades', mk('blade')), disc = mk('disc'); disc.geometry.parameters = { radius: 1.15 };
  const helmets = [mk('helmetF'), mk('helmetR')], surf = {}, gear = {}; for (const k of ['ailL', 'ailR', 'flapL', 'flapR', 'elev', 'rud']) surf[k] = mk(k); for (const k of ['mainL', 'mainR', 'nose', 'steer']) gear[k] = mk(k);
  root.add(mk('drawnBody', ...helmets, ...Object.values(surf), ...Object.values(gear)), blades, disc, mk('nacelles')); body.add(root); group.add(body);
  const lights = { geometry: { attributes: { position: new Attr(new Float32Array(27), 3), aP: new Attr(Float32Array.from({ length: 36 }, (_, i) => (i % 4 ? 0 : 1 + i / 4)), 4) } } }, calls = [];
  const ac = { group, body, root, surf, gear, blades, disc, discMat: 'discMat', helmets, lights, lightMat: { uniforms: { uNightF: { value: 0 } } }, land: new Obj(), M: { glass: 'glass', lens: 'lens' }, spec: null, calls, pose: (s) => calls.push(['pose', s]), spin: (...a) => calls.push(['spin', ...a]),
    fit(spec) { calls.push(['fit', spec]); ac.spec = spec || null; body.position.y = spec ? spec.lift : 0; ac.inCockpit(false); return ac; }, inCockpit(on) { helmets[0].visible = !on; root.visible = !(on && ac.spec && ac.spec.hideInCockpit); } };
  return ac;
}
// The page's own path: buildAircraft() with fetch answering from files { url: parsed JSON, an Error to throw, or a
// function }. rows is the source text of the type rows (72-model-….js and on), change(ac) works on the rig before it is
// dressed; more: other names the page has for this text, such as a drawing THREE for the cockpits. → { ac, N (its nodes by name), said (the warnings), asked (the urls), dressed, one(names) }
export async function dress(files, { rows = '', change = () => {}, wait = true, more = {} } = {}) {
  const said = [], asked = [], ac = rig(), N = {}, mat = (o) => ({ ...o }); change(ac);
  const fetch = async (url) => { asked.push(url); let f = files[url]; if (typeof f === 'function') f = await f(); if (f instanceof Error) throw f; return f ? { ok: true, json: async () => f } : { ok: false, status: 404 }; };
  const names = { THREE: T3, createImageBitmap: async (b) => b, stdMat: mat, physMat: mat, lin: (h) => h, DEG: Math.PI / 180, clamp: (x, a, b) => Math.min(b, Math.max(a, x)), lerp: (a, b, t) => a + (b - a) * t, fetch, console: { warn: (...a) => said.push(a[1]) }, atob, rig: () => ac, lightCabin: (m) => m, ...more };
  const page = new Function(...Object.keys(names), `'use strict'; let buildAircraft = rig;\n${OPTS}\n${SRC}\n${rows}\nreturn { ac: buildAircraft(), TYPE_MODELS, typeModel };`)(...Object.values(names));
  if (wait) await page.ac.dressed;
  ac.root.traverse((o) => { if (o.name) N[o.name] = o; });
  return { ...page, ac, N, said, asked };
}
// the nodes of a type's model by name (ac.body holds one group per loaded model beside the generic root)
export function typeNodes(ac, file) { const top = ac.body.children.find((o) => o.name === file), N = {}; if (top) top.traverse((o) => { if (o.name) N[o.name] = o; }); return top ? { top, N } : null; }

// Every type's model in the rig: the parts turn the right way, each wheel point follows the ground up to the card's
// stroke and no further, the lamps and the landing light move and go back, and fit(null) leaves the generic rig as it was.
// rows: the text of the type's row (src/7N-model-….js); file: its model file; spec: modelSpec's result for the type.
// url: the row's file, for a text with more than one row.
export async function checkRig({ rows, file, spec, trainer = JSON.parse(read('data/models/trainer.json')), url = rows.match(/file: '([^']+)'/)[1] }) {
  const { NODES } = openFile(file);
  const { ac, said, asked, TYPE_MODELS } = await dress({ 'models/trainer.json': trainer, [url]: file }, { rows });
  const generic = { pos: [...ac.lights.geometry.attributes.position.array], lamp: [...ac.lights.geometry.attributes.aP.array], land: ac.land.position.clone() };
  assert.deepEqual(asked, ['models/trainer.json'], 'nothing is loaded before the type is chosen');
  ac.fit(spec); assert.ok(ac.root.visible && ac.body.position.y === spec.lift, 'the generic model stands there while the file is on its way');
  await ac.typeReady; assert.deepEqual(said, []);
  const { top, N } = typeNodes(ac, url), P = (k, p) => placeIn(N[k], p, top), far = { x: 0, y: 50, z: 0 };
  assert.ok(top.visible && !ac.root.visible); assert.equal(ac.body.position.y, 0); const own = TYPE_MODELS.find((r) => r.file === url); assert.equal(ac.viewScale, own.viewScale ?? 1, 'the room of the outside cameras');
  // surfaces, by where the trailing edge goes: + de and flaps down, da + right aileron up, dr + the rudder's trailing edge to the left of the nose's turn
  const aft = (k) => { const g = N[k].children.concat(N[k]).find((o) => o.geometry && o.geometry.attributes.position); let best = null; const a = g.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const p = [a[i], a[i + 1], a[i + 2]], w = P(k, p); if (!best || w[0] < best.w[0]) best = { p, w }; } return best; };
  ac.group.position.set(far.x, far.y, far.z); ac.pose({ flaps: 0 });
  const rest = Object.fromEntries(['ailL', 'ailR', 'flapL', 'flapR', 'elev', 'rud'].map((k) => [k, aft(k)])), moved = (k, axis) => P(k, rest[k].p)[axis] - rest[k].w[axis], hinge = { flapL: P('flapL', [0, 0, 0]), flapR: P('flapR', [0, 0, 0]) }, turned = (k) => moved(k, 1) - (P(k, [0, 0, 0])[1] - hinge[k][1]);   // turned: less the way a flap slides down
  ac.pose({ de: 0.2, da: 0.2, dr: 0.2, flaps: 1 });
  assert.ok(moved('ailR', 1) > 0.01 && moved('ailL', 1) < -0.01, 'ailerons'); assert.ok(turned('flapR') < -0.05 && turned('flapL') < -0.05, 'flaps'); assert.ok(moved('elev', 1) < -0.01, 'elevator'); assert.ok(Math.abs(moved('rud', 2)) > 0.01 && Math.sign(moved('rud', 2)) === Math.sign(rudderSide()), 'rudder');
  // legs: hanging, a little way in, and past the stroke
  const legs = { nose: spec.stroke.nose, mainL: spec.stroke.main, mainR: spec.stroke.main }, foot = (k) => { const up = NODES[k + '_wheel'].parent; return P(up, NODES['DATUM_CONTACT_' + k].at.map((v, i) => v - NODES[up].at[i])); };   // the wheel point, held by what carries the wheel
  for (const k of Object.keys(legs)) {
    const c = NODES['DATUM_CONTACT_' + k].at;
    ac.group.position.set(0, 50, 0); ac.pose({}); near(foot(k), c, 1e-4, k + ' hanging'); near(P(k + '_wheel'), NODES[k + '_wheel'].at, 1e-4, k + ' wheel');
    for (const [push, want] of [[legs[k] / 2, legs[k] / 2], [legs[k] * 3, legs[k]]]) { ac.group.position.set(0, -c[1] - push, 0); ac.pose({}); assert.ok(Math.abs(foot(k)[1] - c[1] - want) < 1e-3, `${k}: ${foot(k)[1] - c[1]} m for ${want} m`); }
  }
  // a wheel turns by the way made over its radius
  const r = NODES.mainL_wheel.at[1] - NODES.DATUM_CONTACT_mainL.at[1], y = -NODES.DATUM_CONTACT_mainL.at[1] - 0.03; ac.group.position.set(0, y, 0); ac.pose({}); const a0 = N.mainL_wheel.rotation.z; ac.group.position.set(r, y, 0); ac.pose({}); assert.ok(Math.abs(a0 - N.mainL_wheel.rotation.z - 1) < 1e-3, 'the wheels roll');
  // propellers: blades while the engine stands, discs of their size while it runs; the lamps; the cockpit view
  const props = N.blades ? [''] : ['1', '2'], pos = ac.lights.geometry.attributes.position, lamp = ac.lights.geometry.attributes.aP;
  ac.spin(1, false); for (const k of props) assert.ok(N['blades' + k].visible && !N['disc' + k].visible && N['spinner' + k].rotation.x === 1); ac.spin(2, true); for (const k of props) assert.ok(N['blades' + k].visible === !!own.fan && N['disc' + k].visible === !own.fan && N['spinner' + k].rotation.x === 2 && (own.fan ? N['blades' + k].rotation.x > 0 : N['blades' + k].rotation.x === 2), 'a fan in a duct keeps its blades, a propeller blurs');
  ['NAV_L', 'NAV_R', 'TAIL', 'STROBE_L', 'STROBE_R', 'BEACON_TOP', 'BEACON_BOT', 'LAND_L', 'LAND_R'].forEach((k, i) => { if (NODES['LT_' + k]) { near([...pos.array.slice(i * 3, i * 3 + 3)], NODES['LT_' + k].at, 1e-3, k); assert.equal(lamp.array[i * 4], generic.lamp[i * 4], k); } else assert.equal(lamp.array[i * 4], 0, k); });
  ac.inCockpit(true); assert.ok(top.visible && !N.pilotF.visible && !ac.root.visible); ac.inCockpit(false); assert.ok(N.pilotF.visible && !ac.root.visible);
  // back to the trainer, and to the type again without a second load
  ac.fit(null); assert.ok(!top.visible && ac.root.visible && ac.body.position.y === 0); assert.deepEqual([...pos.array], generic.pos); assert.deepEqual([...lamp.array], generic.lamp); near([ac.land.position.x, ac.land.position.y, ac.land.position.z], [generic.land.x, generic.land.y, generic.land.z], 1e-9, 'landing light');
  ac.fit(spec); assert.ok(top.visible && !ac.root.visible, 'at once the second time'); assert.equal(asked.length, 2);
  return { ac, top, N, NODES, P };
}
// the side the trainer's rudder goes to for dr > 0, from the turn both rigs give it: −dr about the axis that points up
const rudderSide = () => turn([0, Math.sin(-0.1), 0, Math.cos(0.1)], [-1, 0, 0])[2];
