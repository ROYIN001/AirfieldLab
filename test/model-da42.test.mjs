// The two Diamond DA42s' own models (src/74-model-da42.js; data/models/da42ng.json and da42_tae125.json), each against its card
// and in the rig: the size, the wheels and the eye of the card, propellers that clear the ground, legs that fold inside the
// skin, a damper that stays in one piece, and a seat that comes under the camera in the cockpit view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, near, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, placeIn } from './lib/model.mjs';

const ROW = read('src/74-model-da42.js'), TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)();
const ROWS = new Function('TYPE_MODELS', 'doorStep', `'use strict';\n${ROW}\nreturn TYPE_MODELS;`)([], () => 0);
const openType = (id) => { const FILE = JSON.parse(read(`data/models/${id}.json`)), CARD = JSON.parse(read(`data/aircraft/${id}.json`)), AC = SIM.acFromCard(CARD); return { FILE, CARD, AC, SPEC: TY.modelSpec(id, CARD, AC), MODEL: openFile(FILE), EXTRA: ROWS.find((r) => r.types.includes(id)) }; };

test('each DA42 has a file of its own, and both share the airframe\'s row', () => {
  assert.deepEqual(ROWS.map((r) => [r.file, r.types]), [['models/da42ng.json', ['da42ng']], ['models/da42_tae125.json', ['da42_tae125']]]);
  assert.notEqual(JSON.parse(read('data/models/da42ng.json')).sha256, JSON.parse(read('data/models/da42_tae125.json')).sha256, 'the same model twice');
  const { file, types, ...ng } = ROWS[0], { file: f, types: t, ...td } = ROWS[1]; assert.deepEqual(Object.keys(td), Object.keys(ng)); for (const k of Object.keys(ng)) assert.equal(td[k], ng[k], k);
});

for (const [id, name] of [['da42ng', 'DA42 NG'], ['da42_tae125', 'DA42 (TAE 125)']]) {
const { FILE, CARD, AC, SPEC, MODEL, EXTRA } = openType(id), { json, glb, NODES } = MODEL;

test(`the ${name} file: source, licence, checksum, size, every part the row asks for`, () => {
  checkFile(MODEL, { parts: EXTRA.parts });
  assert.match(FILE.source, /unofficial, not made or approved by/);
  assert.ok(FILE.source.includes(`Diamond ${name}, built`), 'the file is this version\'s');
  if (id === 'da42_tae125') for (const k of ['AFL_placard', 'AFL_label']) assert.ok(json.materials.some((m) => m.name === k), `${k}: its printed panel is lit by the day, not by itself`);
});

test(`the ${name} on its card: span, length, wing, eye, antenna, wheels, and propellers clear of the ground`, () => {
  const [long, , span] = checkCard(MODEL, AC), want = CARD.airframe.geometry.length.v;
  assert.ok(Math.abs(span - AC.b) < 0.08, `span ${span}`);          // lamp glass and static wicks stand out from the winglets
  assert.ok(Math.abs(long - want) < 0.12, `length ${long} against ${want}`);   // the wicks on the rudder too
  // the panel between fuselage and nacelle, carried to the centre line and over the nacelle, then the outer panel
  const mean = (zs) => { const c = wingEdges(MODEL, zs).map((e) => e.c); return c.reduce((s, x) => s + x, 0) / c.length; }, row = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 0.5) / n);
  const S = 2 * (1.7 * mean(row(0.8, 1.25, 8)) + 5.0 * mean(row(2.3, 6.4, 60))); assert.ok(Math.abs(S - AC.S) < 0.7, `wing area ${S} against ${AC.S}`);
  // The hubs stand where the flight manual's drawing has them. At the card's engine point, an estimate, the propeller of
  // the same manual would reach the ground.
  const [n, m] = [AC.gear.find((g) => g.b[0] > 0), AC.gear.find((g) => g.b[0] < 0)], ground = (x) => -(n.b[2] - n.stroke) - (x - n.b[0]) * ((n.b[2] - n.stroke) - (m.b[2] - m.stroke)) / (n.b[0] - m.b[0]);
  for (const k of ['1', '2']) {
    const [x, y, z] = NODES['blades' + k].at, side = k === '1' ? -1 : 1; let R = 0;
    near([x, y, z], [1.215, 0.115, side * 1.7], 2e-3, 'hub ' + k); near(NODES['spinner' + k].at, [x, y, z], 1e-6, 'spinner ' + k);   // engine 1 on the left
    for (const p of json.meshes[NODES['blades' + k].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2])); }
    assert.ok(Math.abs(2 * R - 1.87) < 0.02, `propeller of ${2 * R} m`); assert.ok(y - R - ground(x) > 0.05, `clears by ${y - R - ground(x)} m with the struts in`);
    assert.ok(Math.abs(z - side * Math.abs(AC.engines[0].pos[1])) < 0.01, `engine ${k} at ${z}`);
  }
});

test(`the ${name} in the rig: controls, legs, propellers, lamps; the damper and the seat`, async () => {
  const { ac, top, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC, url: EXTRA.file });
  const at = (k) => P(k, [0, 0, 0]), dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));
  // the rod's eye stays on the arm and points at the body's: both on one line through the stroke and with the gear up
  const line = (s) => { const T = at('damp' + s), B = at(`damp${s}_rod`), u = [0, 1, 2].map((i) => (B[i] - T[i]) / dist(B, T)); return { T, B, u, L: dist(B, T) }; };
  const rest = {}; ac.group.position.set(0, 50, 0); ac.pose({}); for (const s of ['L', 'R']) rest[s] = { ...line(s), t: at('damp' + s) };
  const turned = (k, rodRest) => { const a = P(k, [0, 0, 0]), b = P(k, rodRest); return [0, 1, 2].map((i) => b[i] - a[i]); };
  for (const push of [0, 0.05, 0.15]) {
    ac.group.position.set(0, -NODES.DATUM_CONTACT_mainL.at[1] - push, 0); ac.pose({});
    for (const s of ['L', 'R']) {
      const now = line(s), old = [0, 1, 2].map((i) => rest[s].B[i] - rest[s].T[i]), body = turned('damp' + s, old), rod = turned(`damp${s}_rod`, old);
      near(body.map((v) => v / rest[s].L), now.u, 1e-6, `damper body ${s} at ${push}`); near(rod.map((v) => v / rest[s].L), now.u, 1e-6, `damper rod ${s} at ${push}`);
      if (push) assert.ok(now.L < rest[s].L - 0.005 && now.L > rest[s].L - 0.2, `damper ${s} ${rest[s].L} m long, ${now.L} m with ${push} m of travel`);
    }
  }
  // the camera is at the card's eye: the seated pilot's eye comes there in the cockpit view and the model goes back after it
  // in the order of the page: every frame poses and leaves the cockpit, then goes into it if that is the view
  for (const on of [false, false, true, true, false]) {
    ac.pose({}); ac.inCockpit(false); if (on) ac.inCockpit(true);
    if (on) near(placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.body), NODES.DATUM_EYE.at, 1e-6, 'the seat in the cockpit view'); else near([top.position.x, top.position.y, top.position.z], [0, 0, 0], 0, 'the model outside');
  }
});

// the heights (y) of a skin over a point of the plan view
const SKIN = triangles(MODEL, ['wing', 'fuselage', 'doorNoseL', 'doorNoseR'], 'AFL_paint').filter((t) => t.every((v) => Math.abs(v[2]) < 1.9 && v[0] > -1.4 && v[0] < 2.8));
const heights = (T, x, z) => { const out = []; for (const [a, b, c] of T) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return out; };
const skinTop = (x, z) => Math.max(-Infinity, ...heights(SKIN, x, z));

test(`the ${name}, gear up: every leg is under the upper skin, the main wheels level with the lower one, the nose leg clear of its doors all the way`, async () => {
  const { ac, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC, url: EXTRA.file }); ac.group.position.set(0, 50, 0); ac.pose({ gearPos: 0 });
  const points = (root) => { const out = [], seen = new Set(); N[root].traverse((o) => { if (!o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const w = placeIn(o, [a[i], a[i + 1], a[i + 2]], ac.body), key = w.map((v) => Math.round(v * 100)).join(); if (!seen.has(key)) { seen.add(key); out.push(w); } } }); return out; };
  for (const k of ['mainL', 'mainR', 'nose']) for (const [x, y, z] of points(k)) { const t = skinTop(x, z); assert.ok(y < t - 0.002, `${k} at ${[x, y, z].map((v) => v.toFixed(3))} under ${t.toFixed(3)}`); }
  // the main wheels have no door: their outer face closes the well, within 3 cm of the lower skin beside it all the way round
  for (const k of ['mainL', 'mainR']) {
    const c = placeIn(N[k + '_wheel'], [0, 0, 0], ac.body), rim = new Map(); let seen = 0;
    for (const p of points(k + '_wheel')) { const dx = p[0] - c[0], dz = p[2] - c[2]; if (Math.hypot(dx, dz) < 0.14) continue; const b = Math.round(Math.atan2(dz, dx) * 6 / Math.PI + 12) % 12; rim.set(b, Math.min(rim.get(b) ?? 9, p[1])); }
    for (const [b, y] of rim) { const a = b * Math.PI / 6, h = heights(SKIN, c[0] + 0.245 * Math.cos(a), c[2] + 0.245 * Math.sin(a)); if (!h.length || Math.min(...h) > -0.2) continue; seen++; assert.ok(Math.abs(y - Math.min(...h)) < 0.03, `${k} wheel at ${b * 30} degrees: ${y.toFixed(3)}, skin ${Math.min(...h).toFixed(3)}`); }
    assert.ok(seen >= 8, `${k}: skin found at ${seen} of 12 bearings`);
  }
  // over the door's own skin at each point of the leg, in the door's axes: also while both move
  const sheet = {}; for (const s of ['L', 'R']) { const T = []; for (const p of json.meshes[NODES['doorNose' + s].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array, ix = glb.accessor(p.indices).array; for (let i = 0; i < ix.length; i += 3) T.push([0, 1, 2].map((j) => [...a.slice(ix[i + j] * 3, ix[i + j] * 3 + 3)])); } sheet[s] = T; }
  assert.equal(N.doorNoseL.rotation.x, 0);
  for (const g of [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.16, 0.2, 0.3, 0.5, 0.75, 1]) {
    ac.pose({ gearPos: g }); const leg = points('nose');
    for (const s of ['L', 'R']) {
      const o = placeIn(N['doorNose' + s], [0, 0, 0], ac.body), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => placeIn(N['doorNose' + s], u, ac.body).map((v, i) => v - o[i]));
      for (const p of leg) { const d = p.map((v, i) => v - o[i]), q = e.map((u) => u[0] * d[0] + u[1] * d[1] + u[2] * d[2]), h = heights(sheet[s], q[0], q[2]); if (h.length) assert.ok(q[1] > Math.max(...h), `gear ${g}: nose leg at ${p.map((v) => v.toFixed(3))} is ${(Math.max(...h) - q[1]).toFixed(3)} m into door ${s}`); }
    }
  }
  // the doors are open before the leg is an eighth of the way down, and stay open
  ac.pose({ gearPos: 0.12 }); const open = N.doorNoseL.rotation.x; assert.ok(Math.abs(open - 84 * Math.PI / 180) < 1e-9 && N.doorNoseR.rotation.x === -open); ac.pose({ gearPos: 1 }); assert.equal(N.doorNoseL.rotation.x, open);
});
}
