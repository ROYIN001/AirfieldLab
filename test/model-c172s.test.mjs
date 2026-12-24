// The 172's 3D model (data/models/c172s.json, row in src/72-model-c172s.js) against the two cards it stands for, and the
// real file through the whole loader. What a card says comes from acFromCard, so a changed card fails here.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, near } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/c172s.json')), MODEL = openFile(FILE), { NODES } = MODEL, ROW = read('src/72-model-c172s.js');
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)();
const CARDS = ['c172s', 'c172r'].map((id) => { const card = JSON.parse(read(`data/aircraft/${id}.json`)), ac = SIM.acFromCard(card); return { id, card, ac, spec: TY.modelSpec(id, card, ac) }; });

test('the file is whole and holds every part, material and texture the loader asks for', () => {
  const lamps = ['LT_NAV_L', 'LT_NAV_R', 'LT_TAIL', 'LT_STROBE_L', 'LT_STROBE_R', 'LT_BEACON_TOP', 'LT_LAND_L', 'LT_LAND_R'];
  checkFile(MODEL, { parts: ['nose_oleo', 'yokeL', 'yokeR', 'H_flapL', 'H_flapR', 'H_ailL', 'H_ailR', 'H_rud', ...lamps] });
  assert.deepEqual(['canopy', 'doorMainL', 'jackL', 'LT_BEACON_BOT'].filter((k) => NODES[k]), [], 'a fixed gear needs no doors or jacks');
});

test('eye, antenna, wheel points and propeller hub sit where both cards have them; span, length and wing area too', () => {
  for (const { id, card, ac } of CARDS) {
    const [length, , span] = checkCard(MODEL, ac), hub = card.propulsion.layout.v[0].pos;
    near(NODES.blades.at, [hub[0], -hub[2], hub[1]], 1e-3, 'hub'); near(NODES.spinner.at, NODES.blades.at, 1e-9, 'spinner');
    assert.ok(Math.abs(span - card.aero.ref.b.v) < 0.02, `${id} span ${span}`);
    // the R's card has the handbook's length, 7.5 cm more than the S's type certificate length: one tail serves both
    assert.ok(Math.abs(length - card.airframe.geometry.length.v) < (id === 'c172s' ? 0.01 : 0.08), `${id} length ${length}`);
  }
  // the wing: one chord to 2.54 m, then a taper; the inner chord carried to the centre line gives the cards' reference area
  const tip = Math.max(...triangles(MODEL, ['wing'], 'AFL_paint').flat().map((p) => p[2])), n = 400, z0 = 1, zs = Array.from({ length: n }, (_, i) => z0 + (tip - 0.002 - z0) * (i + 0.5) / n), c = wingEdges(MODEL, zs).map((e) => e.c);
  const S = 2 * (c.reduce((s, x) => s + x, 0) * (tip - z0) / n + c[0] * z0); for (const { id, card } of CARDS) assert.ok(Math.abs(S - card.aero.ref.S.v) < 0.12, `${id} wing area ${S}`);
  assert.ok(Math.abs(c[0] - c[Math.floor((2.3 - z0) / (tip - z0) * n)]) < 0.01 && c[n - 40] < c[0] - 0.35, 'constant chord inboard, taper outboard');
});

test('the propeller clears the ground with the nose strut fully in; every lamp is on its own side, the landing light in the left wing', () => {
  const { lo, hi } = NODES.blades.box(), R = Math.max(hi[1] - NODES.blades.at[1], hi[2]); assert.ok(R > 0.93 && R < 0.98, `radius ${R}`);
  for (const { ac } of CARDS) { const nose = ac.gear.find((g) => g.b[0] > 0); assert.ok(NODES.blades.at[1] - R + nose.b[2] - nose.stroke > 0.15, `${lo[1]}`); }
  // the lamp and the lens of its colour: red on the left tip, green on the right
  for (const [k, lens, sd] of [['LT_NAV_L', 'AFL_lens_red', -1], ['LT_NAV_R', 'AFL_lens_green', 1]]) {
    const at = NODES[k].at, near2 = triangles(MODEL, ['wing'], lens).flat().filter((p) => p[2] * sd > 5); assert.ok(at[2] * sd > 5 && near2.length && near2.every((p) => Math.hypot(...p.map((x, i) => x - at[i])) < 0.1), k);
  }
  for (const k of ['LT_LAND_L', 'LT_LAND_R']) assert.ok(NODES[k].at[2] < -2 && NODES[k].at[0] > 0.3, k);
});

test('the real file through the loader: every part moves, the wheels follow the ground, the control wheels follow the stick', async () => {
  for (const [k, z] of [['yokeL', -0.25], ['yokeR', 0.25]]) { near(NODES[k].at, [0.406, -0.055, z], 1e-6, k); const { lo, hi } = NODES[k].box(); assert.ok(hi[2] - lo[2] > 0.2 && lo[2] < z && hi[2] > z, `${k} has its wheel`); }
  for (const { id, spec } of CARDS) {
    const { ac, N } = await checkRig({ rows: ROW, file: FILE, spec }); assert.equal(spec.id, id); assert.equal(spec.retract, false);
    ac.group.position.set(0, 50, 0);
    // right roll turns the wheels clockwise for the pilot, nose up (de < 0) pulls them back, 4.4 cm for 0.2 rad
    for (const [da, de, turn, x] of [[0.1, -0.2, 0.4, 0.362], [-0.1, 0.2, -0.4, 0.45]]) { ac.pose({ da, de }); for (const k of ['yokeL', 'yokeR']) near([N[k].rotation.x, N[k].position.x], [turn, x], 1e-9, `${id} ${k}`); }
    ac.pose({}); for (const k of ['yokeL', 'yokeR']) assert.deepEqual([N[k].rotation.x, N[k].position.x], [0, 0.406]);
    ac.pose({ gearPos: 0 }); assert.deepEqual([N.mainL.rotation.x, N.mainR.rotation.x, N.nose.rotation.z].map(Math.abs), [0, 0, 0], 'a fixed gear stays down');
  }
});
