// The ATR 72-600's own model (src/75-model-atr72.js, data/models/atr72_600.json) against its card and in the rig: the
// size, the wheels and the eye of the card, propellers clear of the ground and of the cabin, dampers and retraction struts
// that stay in one piece, legs that fold into the fairing and the nose, and a seat that comes under the camera.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, near, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, placeIn } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/atr72_600.json')), CARD = JSON.parse(read('data/aircraft/atr72_600.json')), AC = SIM.acFromCard(CARD), ROW = read('src/75-model-atr72.js');
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)(), SPEC = TY.modelSpec('atr72_600', CARD, AC);
const MODEL = openFile(FILE), { json, glb, NODES } = MODEL, DEG = Math.PI / 180;
const step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const EXTRA = new Function('TYPE_MODELS', 'doorStep', 'DEG', `'use strict';\n${ROW}\nreturn TYPE_MODELS[0];`)([], step, DEG);

test('the ATR 72-600 file: source, licence, checksum, size, every part the row asks for', () => {
  checkFile(MODEL, { parts: [...EXTRA.parts, 'LT_NAV_L', 'LT_NAV_R', 'LT_STROBE_L', 'LT_STROBE_R', 'LT_TAIL', 'LT_BEACON_TOP', 'LT_BEACON_BOT', 'LT_LAND_L', 'LT_LAND_R'] });
  assert.match(FILE.source, /unofficial, not made or approved by/); assert.match(FILE.source, /without the unit badge and without any royal emblem/);
  assert.deepEqual(EXTRA.types, ['atr72_600']);
});

test('the ATR 72-600 on its card: span, length, wing, eye, antenna, wheels, and propellers clear of ground and cabin', () => {
  const [long, , span] = checkCard(MODEL, AC), want = CARD.airframe.geometry.length.v;
  assert.ok(Math.abs(span - AC.b) < 0.08, `span ${span}`); assert.ok(Math.abs(long - want) < 0.12, `length ${long} against ${want}`);
  // the straight panel at the fuselage, carried to the centre line and over the nacelle to where the taper starts, then the outer panel
  const mean = (zs) => { const c = wingEdges(MODEL, zs).map((e) => e.c); return c.reduce((s, x) => s + x, 0) / c.length; }, row = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 0.5) / n);
  const S = 2 * (4.84 * mean(row(1.75, 3.3, 10)) + (AC.b / 2 - 4.84) * mean(row(4.84, AC.b / 2, 90))); assert.ok(Math.abs(S - AC.S) < 1, `wing area ${S} against ${AC.S}`);
  // The hubs stand where the maker's three-view has them. At the card's engine point, an estimate, the same propeller would
  // reach the ground with the struts in.
  const [n, m] = [AC.gear.find((g) => g.b[0] > 0), AC.gear.find((g) => g.b[0] < 0)], ground = (x) => -(n.b[2] - n.stroke) - (x - n.b[0]) * ((n.b[2] - n.stroke) - (m.b[2] - m.stroke)) / (n.b[0] - m.b[0]);
  const cabin = Math.max(...triangles(MODEL, ['fuselage'], 'AFL_paint').flat().filter((v) => Math.abs(v[0] - 2.56) < 0.6 && Math.abs(v[2]) < 2).map((v) => Math.abs(v[2])));
  for (const k of ['1', '2']) {
    const [x, y, z] = NODES['blades' + k].at, side = k === '1' ? -1 : 1; let R = 0;
    near([x, y, z], [2.56, 1.52, side * 4.05], 2e-3, 'hub ' + k); near(NODES['spinner' + k].at, [x, y, z], 1e-6, 'spinner ' + k);   // engine 1 on the left
    for (const p of json.meshes[NODES['blades' + k].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2])); }
    assert.ok(Math.abs(2 * R - 3.93) < 0.02, `propeller of ${2 * R} m`); assert.ok(y - R - ground(x) > 0.9, `clears the ground by ${y - R - ground(x)} m with the struts in`);
    assert.ok(Math.abs(z) - R - cabin > 0.5, `clears the cabin by ${Math.abs(z) - R - cabin} m`);
    assert.ok(-AC.engines[0].pos[2] - R - ground(AC.engines[0].pos[0]) < 0, 'the card\'s engine point');
  }
});

test('the ATR 72-600 in the rig: controls, legs, propellers, lamps; dampers, retraction struts, front doors and the seat', async () => {
  const { ac, top, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC });
  const at = (k, p = [0, 0, 0]) => P(k, p), sub = (a, b) => a.map((v, i) => v - b[i]), len = (a) => Math.hypot(...a);
  // body and rod of each strut on one line between their two hinges: through the stroke, and all the way up and down
  ac.group.position.set(0, 50, 0); ac.pose({}); const PAIRS = ['dampL', 'dampR', 'actL', 'actR'], rest = Object.fromEntries(PAIRS.map((k) => [k, sub(at(k + '_rod'), at(k))]));
  const inLine = (what) => PAIRS.map((k) => {
    const now = sub(at(k + '_rod'), at(k)), L = len(now), L0 = len(rest[k]), u = now.map((v) => v / L);
    for (const q of [k, k + '_rod']) near(sub(at(q, rest[k]), at(q)).map((v) => v / L0), u, 1e-6, `${q} ${what}`);
    return L / L0;
  });
  for (const push of [0.05, 0.15, 0.35]) { ac.group.position.set(0, -NODES.DATUM_CONTACT_mainL.at[1] - push, 0); ac.pose({}); const [l, r] = inLine(`at ${push} m of travel`); assert.ok(l < 1 && l > 0.6 && Math.abs(l - r) < 1e-9, `damper at ${l} of its length with ${push} m`); }
  ac.group.position.set(0, 50, 0); let last = 1;
  for (const gearPos of [1, 0.8, 0.6, 0.4, 0.2, 0]) { ac.pose({ gearPos }); const [, , l, r] = inLine(`with the gear at ${gearPos}`); assert.ok(l <= last + 1e-9 && l > 0.5 && Math.abs(l - r) < 1e-9, `retraction strut at ${l} of its length, gear ${gearPos}`); last = l; }
  // banked, one main leg is pressed in more than the other: each damper follows its own arm
  ac.group.quaternion.setFromAxisAngle({ x: 1, y: 0, z: 0 }, 2 * DEG); ac.group.position.set(0, -NODES.DATUM_CONTACT_mainL.at[1] - 0.1, 0); ac.pose({});
  { const [l, r] = inLine('banked'); assert.ok(Math.abs(l - r) > 0.02, `dampers at ${l} and ${r} of their length in a bank`); }
  ac.group.quaternion.set(0, 0, 0, 1); ac.group.position.set(0, 50, 0);
  // the long front doors open only while the leg moves; the short rear ones, the lid over the main wheels and the flap above it
  // stay open with it down
  for (const [gearPos, front, rear] of [[0, 0, 0], [0.12, 1, 1], [0.5, 1, 1], [0.88, 1, 1], [1, 0, 1]]) {
    ac.pose({ gearPos }); const want = { doorNoseFL: 88 * front, doorNoseFR: -88 * front, doorNoseL: 88 * rear, doorNoseR: -88 * rear, doorMainL: 120 * rear, doorMainR: -120 * rear, doorTopL: 168 * rear, doorTopR: -168 * rear };
    for (const [k, d] of Object.entries(want)) assert.ok(Math.abs(N[k].rotation.x - d * DEG) < 1e-9, `${k} at ${gearPos}: ${N[k].rotation.x / DEG}`);
  }
  // the camera is at the card's eye: the seated pilot's eye comes there in the cockpit view and the model goes back after it
  for (const on of [false, false, true, true, false]) {
    ac.pose({}); ac.inCockpit(false); if (on) ac.inCockpit(true);
    if (on) near(placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.body), NODES.DATUM_EYE.at, 1e-6, 'the seat in the cockpit view'); else near([top.position.x, top.position.y, top.position.z], [0, 0, 0], 0, 'the model outside');
  }
});

test('gear up: the legs are inside the skin, the main wheels level with the belly; the nose leg is clear of its doors all the way', async () => {
  const { ac, N } = await checkRig({ rows: ROW, file: FILE, spec: SPEC }); ac.group.position.set(0, 50, 0);
  const points = (root) => { const out = [], seen = new Set(); N[root].traverse((o) => { if (!o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const w = placeIn(o, [a[i], a[i + 1], a[i + 2]], ac.body), key = w.map((v) => Math.round(v * 100)).join(); if (!seen.has(key)) { seen.add(key); out.push(w); } } }); return out; };
  // the lowest height (y) of the closed skin over a point of the plan view, doors shut
  const skin = triangles(MODEL, ['fuselage', 'doorNoseL', 'doorNoseR', 'doorNoseFL', 'doorNoseFR', 'doorMainL', 'doorMainR', 'doorTopL', 'doorTopR'], 'AFL_paint').filter((t) => t.every((v) => v[0] > -4 && v[0] < 11.6 && v[1] < 0.4));
  const heights = (T, x, z) => { const out = []; for (const [a, b, c] of T) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return out; };
  ac.pose({ gearPos: 0 }); let seen = 0; assert.ok(placeIn(N.nose_wheel, [0, 0, 0], ac.body)[0] > NODES.nose.at[0] + 0.5, `the nose wheels fold forward, ${placeIn(N.nose_wheel, [0, 0, 0], ac.body)[0] - NODES.nose.at[0]} m ahead of the hinge`);
  for (const p of points('nose')) { const h = heights(skin, p[0], p[2]); if (!h.length) continue; seen++; assert.ok(p[1] > Math.min(...h) - 0.005, `nose leg at ${p.map((v) => v.toFixed(3))} under the skin at ${Math.min(...h).toFixed(3)}`); }
  assert.ok(seen > 200, `skin found under ${seen} points of the nose leg`);
  // The main wheels have no door: they lie open in the belly, within 4 cm of its lowest line there, and stay inside the fairing's sides
  const belly = Math.min(...skin.flat().filter((v) => Math.abs(v[0] + 0.86) < 0.6).map((v) => v[1])), side = Math.max(...skin.flat().filter((v) => Math.abs(v[0] + 0.86) < 0.6).map((v) => Math.abs(v[2])));
  for (const k of ['mainL', 'mainR']) { const q = points(k + '_wheel'), low = Math.min(...q.map((p) => p[1])), out = Math.max(...q.map((p) => Math.abs(p[2]))); assert.ok(low > belly - 0.04 && low < belly + 0.25, `${k} wheels at ${low}, belly at ${belly}`); assert.ok(out < side, `${k} wheels out to ${out}, fairing to ${side}`); }
  // over each door's own skin at each point of the leg, in the door's axes: also while both move
  const doors = ['doorNoseL', 'doorNoseR', 'doorNoseFL', 'doorNoseFR'], sheet = {}; for (const k of doors) { const T = []; for (const p of json.meshes[NODES[k].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array, ix = glb.accessor(p.indices).array; for (let i = 0; i < ix.length; i += 3) T.push([0, 1, 2].map((j) => [...a.slice(ix[i + j] * 3, ix[i + j] * 3 + 3)])); } sheet[k] = T; }
  for (const g of [0, 0.02, 0.04, 0.06, 0.08, 0.1, 0.12, 0.16, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.88, 0.9, 0.92, 0.94, 0.96, 0.98, 1]) {
    ac.pose({ gearPos: g }); const leg = points('nose');
    for (const k of doors) {
      const o = placeIn(N[k], [0, 0, 0], ac.body), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => placeIn(N[k], u, ac.body).map((v, i) => v - o[i]));
      for (const p of leg) { const d = p.map((v, i) => v - o[i]), q = e.map((u) => u[0] * d[0] + u[1] * d[1] + u[2] * d[2]), h = heights(sheet[k], q[0], q[2]); if (h.length) assert.ok(q[1] > Math.max(...h), `gear ${g}: nose leg at ${p.map((v) => v.toFixed(3))} is ${(Math.max(...h) - q[1]).toFixed(3)} m into ${k}`); }
    }
  }
});
