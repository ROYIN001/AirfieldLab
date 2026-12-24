// The DA40's model (src/73-model-da40.js, data/models/da40.json) against both DA40 cards, and through the loader's rig.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, openFile, checkFile, checkCard, checkRig, dress, typeNodes, wingEdges, triangles } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/da40.json')), MODEL = openFile(FILE), { NODES } = MODEL, ROW = read('src/73-model-da40.js');
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)(), IDS = ['da40_180', 'da40d'];
const card = (id) => JSON.parse(read(`data/aircraft/${id}.json`));

test('the data file is whole, says it is unofficial and holds what the loader asks for', () => {
  checkFile(MODEL, { parts: ['canopy', 'door', 'pilotR', 'LT_NAV_L', 'LT_NAV_R', 'LT_STROBE_L', 'LT_STROBE_R', 'LT_LAND_L', 'LT_LAND_R'] });
  assert.match(FILE.source, /Unofficial/); assert.match(FILE.source, /no unit badge or royal emblem/);
});

test('the model sits on both cards: span, length, wing area, chord, eye, antenna, wheels', () => {
  for (const id of IDS) {
    const c = card(id), ac = SIM.acFromCard(c), [length, , span] = checkCard(MODEL, ac);
    assert.ok(Math.abs(span - ac.b) < 0.06, `${id} span ${span}`); assert.ok(Math.abs(length - c.airframe.geometry.length.v) < 0.05, `${id} length ${length}`);
    assert.ok(Math.abs(NODES.blades.at[0] - ac.engines[0].pos[0]) < 1e-3, `${id} propeller station`);
    // the chord at each station outside the root fairing; the stub wing's own taper is carried on to the centre line
    const tip = ac.b / 2, inner = [0.7, 0.8, 0.9, 1.0], e = wingEdges(MODEL, inner).map((x) => x.c), k = (e[3] - e[0]) / 0.3, n = 400;
    const out = wingEdges(MODEL, Array.from({ length: n }, (_, i) => 1.0 + (i + 0.5) * (tip - 1.0) / n)).map((x) => x.c), dz = (tip - 1.0) / n;
    const c0 = e[3] - k, S = 2 * ((c0 + e[3]) / 2 + out.reduce((s, x) => s + x * dz, 0)), mac = 2 * ((c0 ** 2 + c0 * e[3] + e[3] ** 2) / 3 + out.reduce((s, x) => s + x * x * dz, 0)) / S;
    assert.ok(Math.abs(S - ac.S) < 0.3, `${id} wing area ${S}`); assert.ok(Math.abs(mac - ac.c) < 0.07, `${id} mean chord ${mac}`);
  }
});

test('what the cards do not give is in place: the hub, the pilots, the lamps, the leading edge', () => {
  const at = (k) => NODES[k].at, near = (a, b, tol, what) => assert.ok(a.every((x, i) => Math.abs(x - b[i]) < tol), `${what}: ${a} for ${b}`);
  near(at('blades'), [2.22, 0.27, 0], 0.02, 'hub'); near(at('spinner'), at('blades'), 1e-3, 'spinner');   // the hub's height is the model's own, not the card's
  // the one the eye sits in is in the left seat; the row hides the other as well in the cockpit view (next test)
  assert.ok(Math.abs(at('pilotF')[2] - at('DATUM_EYE')[2]) < 0.05 && Math.abs(at('pilotF')[0] - at('DATUM_EYE')[0]) < 0.15, `left pilot at ${at('pilotF')}`); assert.ok(at('pilotR')[2] > 0.1);
  for (const k of ['NAV', 'STROBE']) assert.ok(at(`LT_${k}_L`)[2] < -5 && at(`LT_${k}_R`)[2] > 5, k);
  for (const k of ['LT_LAND_L', 'LT_LAND_R']) assert.ok(at(k)[2] > -5.3 && at(k)[2] < -4.5, `${k}: both lights are in the left wing`);
  assert.ok(Math.abs(wingEdges(MODEL, [1.1])[0].le - 0.277) < 0.03, 'leading edge at the wing joint (2.194 m aft of the maker\'s datum)');
});

test('the cockpit view hides both pilots, the other views show both', async () => {
  const { ac } = await dress({ 'models/trainer.json': JSON.parse(read('data/models/trainer.json')), 'models/da40.json': FILE }, { rows: ROW }), c = card('da40_180');
  ac.fit(TY.modelSpec('da40_180', c, SIM.acFromCard(c))); await ac.typeReady; const { N } = typeNodes(ac, 'models/da40.json'), seen = (on) => { ac.inCockpit(on); return [N.pilotF.visible, N.pilotR.visible]; };
  assert.deepEqual(seen(true), [false, false]); assert.deepEqual(seen(false), [true, true]);
});

test('the propeller clears the ground with every leg fully in, which the hub height of the card would not allow', () => {
  const ac = SIM.acFromCard(card('da40_180')), nose = ac.gear.find((g) => g.b[0] > 0), main = ac.gear.find((g) => g.b[0] < 0), [hx, hy] = NODES.blades.at;
  const zn = nose.b[2] - nose.stroke, zm = main.b[2] - main.stroke, ground = zn + (hx - nose.b[0]) * (zn - zm) / (nose.b[0] - main.b[0]);   // under the hub, below the CG
  const R = Math.max(...triangles(MODEL, ['blades']).flat().map((p) => Math.hypot(p[1] - hy, p[2]))); assert.ok(R > 0.85 && R < 0.95, `radius ${R}`);
  assert.ok(ground + hy - R > 0.1, `clear by ${ground + hy - R} m`); assert.ok(ground - ac.engines[0].pos[2] - R < 0);
});

test('both types fly under it: surfaces, spring legs, wheels, propeller, lamps, the cockpit view, and back', async () => {
  for (const id of IDS) { const c = card(id); await checkRig({ rows: ROW, file: FILE, spec: TY.modelSpec(id, c, SIM.acFromCard(c)) }); }
});
