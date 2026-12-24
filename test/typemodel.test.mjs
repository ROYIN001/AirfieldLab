// The models of the other types (the second half of src/71-model.js): a type with a row in TYPE_MODELS flies under its
// own model, loaded when it is first chosen. The trainer's file stands in for a type's here, with nodes renamed where a
// case needs another kind of leg or a second engine, so these tests need no type's own file.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M as SIM } from './harness.mjs';
import { read, openFile, edited, dress, typeNodes, checkRig, legTurn } from './lib/model.mjs';

const TRAINER = JSON.parse(read('data/models/trainer.json')), CARD = JSON.parse(read('data/aircraft/trainer.json')), { NODES } = openFile(TRAINER);
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { AIRCRAFT_TYPES, AIRLINER_TYPES, typeInfo, modelSpec, MODEL_NOTE, OWN_MODEL_NOTE, CAB_NOTE, CAB_NOTE_FIXED, CAB_GUEST, noModelTh };`)();
// modelSpec knows the trainer as null, so its card is asked for under another name
const SPEC = TY.modelSpec('x1', CARD, SIM.acFromCard(CARD)), ROW = `TYPE_MODELS.push({ file: 'models/x.json', types: ['x1', 'x2'] });`;
const rename = (map) => (json) => { for (const n of json.nodes) if (map[n.name]) n.name = map[n.name]; };
const said = (r) => r.said.map((e) => String(e.message));

test('modelSpec names the type and gives the strut travel of its card', () => {
  assert.equal(SPEC.id, 'x1'); assert.deepEqual(SPEC.stroke, { nose: 0.22, main: 0.25 });
  for (const id of [...TY.AIRCRAFT_TYPES, ...TY.AIRLINER_TYPES].slice(1)) {
    const c = JSON.parse(read(`data/aircraft/${id}.json`)), s = TY.modelSpec(id, c, SIM.acFromCard(c)); assert.equal(s.id, id); assert.ok(s.stroke.nose > 0.05 && s.stroke.main > 0.05, id);
  }
});

test('a type flies under its own model: oleo legs, spring legs, trailing arms, two engines, and back to the trainer', async () => {
  await checkRig({ rows: ROW, file: TRAINER, spec: SPEC });
  // a spring leg reaches out from its root: the leg's node moved 0.7 m toward the fuselage, what hangs on it as far out
  const spring = (json) => { rename({ mainL_oleo: 'x_L', mainR_oleo: 'x_R' })(json); for (const [k, s] of [['L', 1], ['R', -1]]) { json.nodes.find((n) => n.name === 'main' + k).translation[2] += 0.7 * s; json.nodes.find((n) => n.name === 'x_' + k).translation[2] -= 0.7 * s; } };
  await checkRig({ rows: ROW, file: edited(TRAINER, spring), spec: SPEC });
  await checkRig({ rows: ROW, file: edited(TRAINER, rename({ LT_TAIL: 'x_T', LT_BEACON_BOT: 'x_B' })), spec: SPEC });
  // an arm needs its pivot ahead of the axle: the oleo's node moved 0.4 m forward and up, the wheel as far back
  const arm = (json) => { rename({ mainL_oleo: 'mainL_arm', mainR_oleo: 'mainR_arm' })(json); for (const k of ['mainL', 'mainR']) { const a = json.nodes.find((n) => n.name === k + '_arm'), w = json.nodes.find((n) => n.name === k + '_wheel'); a.translation[0] += 0.4; a.translation[1] += 0.1; w.translation[0] -= 0.4; w.translation[1] -= 0.1; } };
  await checkRig({ rows: ROW, file: edited(TRAINER, arm), spec: SPEC });
  const two = (json) => { const add = (name, from) => { const n = json.nodes.find((x) => x.name === from); json.nodes.push({ ...n, name, translation: [n.translation[0], n.translation[1], 1.7], children: undefined }); json.scenes[0].nodes.push(json.nodes.length - 1); }; add('blades2', 'blades'); add('spinner2', 'spinner'); rename({ blades: 'blades1', spinner: 'spinner1' })(json); };
  const r = await checkRig({ rows: ROW, file: edited(TRAINER, two), spec: SPEC }); assert.equal(r.N.disc2.position.z, 1.7);
});

test('a leg that turns lifts its end by the push asked for, on either side and through the level', () => {
  for (const a of [-0.9, -0.2, 0.2, 0.9]) for (const b of [-0.8, -0.1]) for (const push of [0, 0.05, 0.15]) {
    const t = legTurn(a, b, push), y = a * Math.sin(t) + b * Math.cos(t), x = a * Math.cos(t) - b * Math.sin(t); assert.ok(Math.abs(y - b - push) < 1e-12, `${a} ${b} ${push}: ${y - b}`); assert.equal(Math.sign(x), Math.sign(a));
  }
  assert.ok(Number.isFinite(legTurn(0.1, -0.1, 1)));
});

test('gear that comes up: the legs fold by the row\'s angles, the doors follow the row, a fixed gear never moves', async () => {
  const rows = `TYPE_MODELS.push({ file: 'models/x.json', types: ['x1'], fold: { nose: -80, main: 95 }, doors: gearDoors, doorDeg: { nose: 60, main: 70 }, extra: (N, state, g) => { N.canopy.seen = g; } });`;
  const r = await dress({ 'models/trainer.json': TRAINER, 'models/x.json': TRAINER }, { rows }), { ac } = r; ac.group.position.set(0, 50, 0); ac.fit(SPEC); await ac.typeReady;
  const { N } = typeNodes(ac, 'models/x.json'), deg = (x) => Math.round(x * 180 / Math.PI * 1e6) / 1e6;
  ac.pose({ gearPos: 0 }); assert.deepEqual([N.mainR.rotation.x, N.mainL.rotation.x, N.nose.rotation.z].map(deg), [95, -95, 80]); assert.deepEqual([N.doorMainR.rotation.x, N.doorNoseL.rotation.x].map(deg), [0, 0]); assert.equal(N.canopy.seen, 0);
  ac.pose({ gearPos: 0.5 }); assert.deepEqual([N.doorMainL.rotation.x, N.doorMainR.rotation.x, N.doorNoseL.rotation.x, N.doorNoseR.rotation.x].map(deg), [-70, 70, 60, -60]);
  ac.fit({ ...SPEC, retract: false }); ac.pose({ gearPos: 0 }); assert.equal(deg(N.mainR.rotation.x), 0); assert.equal(N.canopy.seen, 1);
});

test('the type wanted last is the one that shows, however the files arrive', async () => {
  let open; const gate = new Promise((r) => { open = r; }), rows = `TYPE_MODELS.push({ file: 'models/x.json', types: ['x1'] }, { file: 'models/y.json', types: ['y1'] });`;
  const r = await dress({ 'models/trainer.json': TRAINER, 'models/x.json': async () => { await gate; return TRAINER; }, 'models/y.json': TRAINER }, { rows }), { ac } = r, lamps = () => [...ac.lights.geometry.attributes.position.array], drawn = lamps();
  ac.fit(SPEC); const slow = ac.typeReady; ac.fit({ ...SPEC, id: 'y1' }); await ac.typeReady; open(); await slow;
  const x = typeNodes(ac, 'models/x.json').top, y = typeNodes(ac, 'models/y.json').top; assert.ok(y.visible && !x.visible, 'the late file of the type left does not show');
  ac.fit(SPEC); assert.ok(x.visible && !y.visible); ac.fit(null); assert.ok(!x.visible && !y.visible && ac.root.visible); assert.deepEqual(lamps(), drawn, 'the lamps are the trainer\'s again');
  // a type without a row, and one chosen while its own file is still coming, then left
  ac.fit({ ...SPEC, id: 'other' }); assert.ok(ac.root.visible && ac.body.position.y === SPEC.lift); await ac.typeReady; assert.deepEqual(r.said, []);
});

test('a type chosen before the trainer\'s model is in gets its model all the same, also when the trainer\'s fails', async () => {
  for (const trainer of [TRAINER, new TypeError('Failed to fetch')]) {
    const r = await dress({ 'models/trainer.json': trainer, 'models/x.json': TRAINER }, { rows: ROW, wait: false }); r.ac.fit(SPEC); await r.ac.dressed; await r.ac.typeReady;
    assert.ok(typeNodes(r.ac, 'models/x.json').top.visible); assert.equal(r.said.length, trainer === TRAINER ? 0 : 1);
  }
});

test('a type\'s model does not wait for the trainer\'s, and stays as it is when that one arrives', async () => {
  let open; const gate = new Promise((r) => { open = r; }), lampX = NODES.LT_TAIL.at[0], moved = edited(TRAINER, (json) => { json.nodes.find((n) => n.name === 'LT_TAIL').translation[0] -= 1; });
  const r = await dress({ 'models/trainer.json': async () => { await gate; return TRAINER; }, 'models/x.json': moved }, { rows: ROW, wait: false }), { ac } = r, tail = () => ac.lights.geometry.attributes.position.array[6], near = (x, want, what) => assert.ok(Math.abs(x - want) < 1e-5, `${what}: ${x} (want ${want})`);
  ac.fit(SPEC); await ac.typeReady; const x = typeNodes(ac, 'models/x.json').top; assert.ok(x.visible && !ac.root.visible && ac.model === undefined, 'the type first'); near(tail(), lampX - 1, 'its lamp');
  open(); await ac.dressed; assert.ok(ac.model && x.visible && !ac.root.visible, 'the trainer comes in under it'); near(tail(), lampX - 1, 'its lamp still'); assert.equal(ac.body.position.y, 0);
  ac.pose({ flaps: 1 }); ac.spin(1, true); ac.inCockpit(true); assert.ok(x.visible && !ac.root.visible); ac.inCockpit(false);
  ac.fit(null); assert.ok(!x.visible && ac.root.visible); near(tail(), lampX, 'the lamp of the trainer\'s model, not of the drawn one'); assert.deepEqual(r.said, []);
  // a trainer's model that cannot be fitted does not take the type's away
  let late; const wait = new Promise((r2) => { late = r2; }), q = await dress({ 'models/trainer.json': async () => { await wait; return TRAINER; }, 'models/x.json': TRAINER }, { rows: ROW, wait: false });
  q.ac.fit(SPEC); await q.ac.typeReady; q.ac.disc.geometry.parameters = null; late(); await q.ac.dressed; assert.equal(q.said.length, 1); assert.ok(typeNodes(q.ac, 'models/x.json').top.visible && !q.ac.root.visible);
});

test('a type\'s file that cannot be read or fitted leaves the generic model, with one warning, and the next choice tries again', async () => {
  const cases = { offline: [new TypeError('Failed to fetch'), /Failed to fetch/], missing: [undefined, /404/], noWing: [edited(TRAINER, rename({ wing: 'x' })), /parts missing: wing/], noProp: [edited(TRAINER, rename({ blades: 'x' })), /blades, spinner/], short: [{ ...TRAINER, glb: TRAINER.glb.slice(0, 40000) }, /cut short/] };
  for (const [k, [file, why]] of Object.entries(cases)) {
    let reply = file; const r = await dress({ 'models/trainer.json': TRAINER, 'models/x.json': () => reply }, { rows: ROW }), { ac } = r;
    ac.fit(SPEC); await ac.typeReady; ac.pose({ flaps: 1 }); ac.spin(1, true); ac.inCockpit(false);
    assert.equal(r.said.length, 1, k); assert.match(said(r)[0], why, k); assert.ok(ac.root.visible && ac.body.position.y === SPEC.lift, k); assert.equal(typeNodes(ac, 'models/x.json'), null, k);
    reply = TRAINER; ac.fit(SPEC); await ac.typeReady; assert.equal(r.said.length, 1, k); assert.ok(typeNodes(ac, 'models/x.json').top.visible, k);
  }
});

test('the type note says whose shape the picture is', () => {
  for (const id of ['da40_180', 'a320ceo']) {
    const c = JSON.parse(read(`data/aircraft/${id}.json`)), ac = SIM.acFromCard(c), has = (own) => TY.typeInfo(id, c, ac, own).notes;
    assert.ok(has(false).includes(TY.MODEL_NOTE) && !has(false).includes(TY.OWN_MODEL_NOTE), id); assert.ok(has(true).includes(TY.OWN_MODEL_NOTE) && !has(true).includes(TY.MODEL_NOTE), id);
    assert.deepEqual(TY.typeInfo(id, c, ac).notes, has(false), id);
  }
  assert.match(TY.OWN_MODEL_NOTE, /ค่าประมาณ/);
  // the cockpit: no gear lever on a type whose gear is fixed; and nothing is promised of a model that could not be loaded
  const notes = (id, lost) => { const c = JSON.parse(read(`data/aircraft/${id}.json`)); return TY.typeInfo(id, c, SIM.acFromCard(c), true, lost).notes; };
  assert.ok(TY.CAB_NOTE.includes('คันล้อ') && !TY.CAB_NOTE_FIXED.includes('ล้อ'));
  for (const [id, cab] of [['trainer', TY.CAB_NOTE], ['c172s', TY.CAB_NOTE_FIXED], ['da40_180', TY.CAB_NOTE_FIXED], ['da42ng', TY.CAB_NOTE], ['b737_800', TY.CAB_NOTE], ['a321neo', TY.CAB_GUEST]]) {
    assert.ok(notes(id, false).includes(cab), id); const n = notes(id, true); assert.ok(n.includes(TY.noModelTh(id)), id); for (const t of [cab, TY.OWN_MODEL_NOTE, TY.MODEL_NOTE]) assert.ok(!n.includes(t), id);
  }
  assert.match(read('src/90-app.js'), /\(id === 'trainer' \? ac3\.dressed : ac3\.typeReady\)\.then\(\(\) => \{ if \(flownType !== id\) return; cabOver = true;[^\n]*toast\(noModelTh\(id\), 6000\); \}\);/);
  assert.match(read('src/90-app.js'), /const typeInfoOf = \(id\) => \{[^\n]*, !!typeModel\(id\), id === flownType && cabNow\(\) === 'lost'\); \};/);
});

test('every row names a file in data/ and types that exist, and no type has two models', () => {
  const rows = fs.readdirSync(new URL('../src/', import.meta.url)).filter((f) => /^7[2-9]-model-.*\.js$/.test(f)), seen = [];
  for (const f of rows) {
    const list = new Function('gearDoors', 'THREE', 'DEG', 'clamp', 'lerp', `'use strict'; const TYPE_MODELS = [];\n${read('src/' + f)}\nreturn TYPE_MODELS;`)(() => ({ main: 0, nose: 0 }), {}, Math.PI / 180, () => 0, () => 0); assert.ok(list.length, f);
    for (const r of list) { assert.ok(fs.existsSync(new URL('../data/' + r.file, import.meta.url)), `${f}: ${r.file}`); for (const t of r.types) { assert.ok([...TY.AIRCRAFT_TYPES, ...TY.AIRLINER_TYPES].includes(t), `${f}: ${t}`); seen.push(t); } }
  }
  assert.equal(new Set(seen).size, seen.length, seen.join()); assert.ok(NODES.pilotF);
});
