// The Diamond DA42 NG's own model (src/74-model-da42.js, data/models/da42ng.json) against its card and in the rig: the
// size, the wheels and the eye of the card, propellers that clear the ground, legs that fold inside the skin, a damper
// that stays in one piece, and a seat that comes under the camera in the cockpit view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, near, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, placeIn } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/da42ng.json')), CARD = JSON.parse(read('data/aircraft/da42ng.json')), AC = SIM.acFromCard(CARD), ROW = read('src/74-model-da42.js');
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)(), SPEC = TY.modelSpec('da42ng', CARD, AC);
const MODEL = openFile(FILE), { json, glb, NODES } = MODEL;
const EXTRA = new Function('TYPE_MODELS', 'doorStep', `'use strict';\n${ROW}\nreturn TYPE_MODELS[0];`)([], () => 0);

test('the DA42 NG file: source, licence, checksum, size, every part the row asks for', () => {
  checkFile(MODEL, { parts: EXTRA.parts });
  assert.match(FILE.source, /unofficial, not made or approved by/);
  assert.deepEqual(EXTRA.types, ['da42ng'], 'the DA42 with the TAE 125 has other cowls and propellers');
});

test('the DA42 NG on its card: span, length, wing, eye, antenna, wheels, and propellers clear of the ground', () => {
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
    const [x, y, z] = NODES['blades' + k].at; let R = 0; for (const p of json.meshes[NODES['blades' + k].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2])); }
    assert.ok(Math.abs(2 * R - 1.87) < 0.02, `propeller of ${2 * R} m`); assert.ok(y - R - ground(x) > 0.05, `clears by ${y - R - ground(x)} m with the struts in`);
    assert.ok(Math.abs(Math.abs(z) - AC.engines[0].pos[1] * Math.sign(AC.engines[0].pos[1])) < 0.01, `engine ${k} at ${z}`);
  }
});

test('the DA42 NG in the rig: controls, legs, propellers, lamps; the damper and the seat', async () => {
  const { ac, top, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC });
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
  ac.inCockpit(true); ac.pose({}); near(placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.body), NODES.DATUM_EYE.at, 1e-6, 'the seat in the cockpit view');
  ac.inCockpit(false); ac.pose({}); near([top.position.x, top.position.y, top.position.z], [0, 0, 0], 0, 'the model outside');
});

// the lowest and highest skin (y) over a point of the plan view
const SKIN = triangles(MODEL, ['wing', 'fuselage', 'doorNoseL', 'doorNoseR'], 'AFL_paint').filter((t) => t.every((v) => Math.abs(v[2]) < 1.9 && v[0] > -1.4 && v[0] < 2.8));
const skinTop = (x, z) => { let y = -Infinity; for (const [a, b, c] of SKIN) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) y = Math.max(y, u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return y; };

test('gear up: every leg is under the upper skin, the nose leg above its shut doors', async () => {
  const { ac, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC }); ac.group.position.set(0, 50, 0); ac.pose({ gearPos: 0 });
  const points = (root) => { const out = [], seen = new Set(); N[root].traverse((o) => { if (!o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const w = placeIn(o, [a[i], a[i + 1], a[i + 2]], ac.body), key = w.map((v) => Math.round(v * 100)).join(); if (!seen.has(key)) { seen.add(key); out.push(w); } } }); return out; };
  for (const k of ['mainL', 'mainR', 'nose']) for (const [x, y, z] of points(k)) { const t = skinTop(x, z); assert.ok(y < t - 0.002, `${k} at ${[x, y, z].map((v) => v.toFixed(3))} under ${t.toFixed(3)}`); }
  assert.equal(N.doorNoseL.rotation.x, 0); const floor = NODES.doorNoseL.box().lo[1]; for (const p of points('nose')) assert.ok(p[1] > floor, `nose leg at ${p.map((v) => v.toFixed(3))}, doors down to ${floor.toFixed(3)}`);
  // the doors are open before the leg is a quarter of the way down, and stay open
  ac.pose({ gearPos: 0.25 }); const open = N.doorNoseL.rotation.x; assert.ok(Math.abs(open - 84 * Math.PI / 180) < 1e-9 && N.doorNoseR.rotation.x === -open); ac.pose({ gearPos: 1 }); assert.equal(N.doorNoseL.rotation.x, open);
});
