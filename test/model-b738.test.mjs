// The Boeing 737-800's own model (src/78-model-b738.js, data/models/b738.json) against its card and in the rig: the size,
// the wheels and the eye of the card, engines clear of the ground, the parts the row turns (inner flaps, elevators, slats,
// torque links, drag strut), legs that fold into the belly, and a seat that comes under the camera in the cockpit view.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, near, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, placeIn, posed, crossings } from './lib/model.mjs';

const FILE = JSON.parse(read('data/models/b738.json')), CARD = JSON.parse(read('data/aircraft/b737_800.json')), AC = SIM.acFromCard(CARD), ROW = read('src/78-model-b738.js');
const TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)(), SPEC = TY.modelSpec('b737_800', CARD, AC);
const MODEL = openFile(FILE), { json, glb, NODES } = MODEL, DEG = Math.PI / 180, MAINS = ['mainL', 'mainR'];
const { row: EXTRA, LINKS, BRACE } = new Function('doorStep', `'use strict'; const TYPE_MODELS = [];\n${ROW}\nreturn { row: TYPE_MODELS[0], LINKS: B738_LINKS, BRACE: B738_BRACE };`)(() => 0);
const cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]], dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i])), minus = (a, b) => a.map((v, i) => v - b[i]), unit = (a) => a.map((v) => v / Math.hypot(...a));
// how far a point is from a triangle
const away = (p, [a, b, c]) => {
  const ab = minus(b, a), ac = minus(c, a), n = cross(ab, ac), nn = dot(n, n); let best = Infinity;
  for (const [q, e] of [[a, ab], [b, minus(c, b)], [c, minus(a, c)]]) { const r = minus(p, q), t = Math.min(1, Math.max(0, dot(r, e) / (dot(e, e) || 1))); best = Math.min(best, Math.hypot(...r.map((v, i) => v - t * e[i]))); }
  if (nn > 1e-18 && [[a, b], [b, c], [c, a]].every(([q, r]) => dot(cross(minus(r, q), minus(p, q)), n) >= 0)) best = Math.min(best, Math.abs(dot(minus(p, a), n)) / Math.sqrt(nn));
  return best;
};

test('the 737-800 file: source, licence, checksum, size, every part the row asks for', () => {
  checkFile(MODEL, { parts: EXTRA.parts });
  assert.match(FILE.source, /unofficial, not made or approved by/);
  assert.deepEqual(EXTRA.types, ['b737_800']);
  // turbofans: no propeller disc in the intakes, and a fan of 24 equal blades that is seen to turn forward, at 30 frames a second too
  const pace = Number(read('src/71-model.js').match(/FAN_PACE = ([\d.]+)/)[1]), speed = Number(read('src/90-app.js').match(/running \? (\d+) : 0/)[1]);
  assert.equal(EXTRA.fan, true); assert.ok(speed * pace / 30 < Math.PI / 24, `${speed * pace / 30 / DEG} degrees a frame`);
  // left and right alike
  for (const [k, r] of Object.entries(NODES)) {
    const l = NODES[k.replace(/R(?=$|_)/, 'L')]; if (!/R($|_)/.test(k) || !l || l === r || /^LT_NAV/.test(k)) continue;
    near([l.at[0], l.at[1], -l.at[2]], r.at, 2e-3, `${k} against its left twin`);
    if (r.n.mesh !== undefined && !/pilot/.test(k)) { const a = l.box(), b = r.box(); near([a.lo[0], a.lo[1], -a.hi[2], a.hi[0], a.hi[1], -a.lo[2]], [...b.lo, ...b.hi], 6e-3, `${k}: its size`); }
  }
  assert.ok(json.nodes.length > 60 && !json.nodes.some((n) => n.rotation && LINKS.some(([k]) => n.name.startsWith(k + '_lnk'))), 'the links rest unturned');
});

test('the 737-800 on its card: span, length, wing, eye, antenna, wheels, and engines clear of the ground', () => {
  checkCard(MODEL, AC);
  const skin = triangles(MODEL, Object.keys(NODES).filter((k) => NODES[k].n.mesh !== undefined), 'AFL_paint').flat(), size = (i) => Math.max(...skin.map((v) => v[i])) - Math.min(...skin.map((v) => v[i]));
  assert.ok(Math.abs(size(0) - CARD.airframe.geometry.length.v) < 0.05, `length ${size(0)}`);
  assert.ok(Math.abs(size(2) - 35.79) < 0.04, `span over the blended winglets ${size(2)}`); assert.ok(Math.abs(size(2) - 1.47 - AC.b) < 0.05, `span ${size(2)} against ${AC.b}`);   // the card's b is the wing without them: 34.32 against 35.79 m, both published
  // The outer panel's edges carried to the centre line and to the card's half span make a trapezoid. Its mean chord is the
  // published 3.96 m, and 25 % of it falls on the origin, where the card has the CG.
  const NAMES = ['wing', 'flapR', 'flapR_in', 'ailR', 'slatR'], fit = (p) => { const n = p.length, mx = p.reduce((s, q) => s + q[0], 0) / n, my = p.reduce((s, q) => s + q[1], 0) / n, m = p.reduce((s, q) => s + (q[0] - mx) * (q[1] - my), 0) / p.reduce((s, q) => s + (q[0] - mx) ** 2, 0); return (z) => my + m * (z - mx); };
  const row = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * i / (n - 1)), E = wingEdges(MODEL, row(6.4, 16.2, 40), NAMES), le = fit(E.map((e) => [e.z, e.le])), te = fit(E.map((e) => [e.z, e.te])), half = AC.b / 2;
  const c0 = le(0) - te(0), c1 = le(half) - te(half), mac = 2 / 3 * (c0 + c1 - c0 * c1 / (c0 + c1)), at = half / 3 * (c0 + 2 * c1) / (c0 + c1), quarter = le(at) - 0.25 * mac;
  assert.ok(Math.abs(mac - 3.958) < 0.05, `mean chord ${mac}`); assert.ok(Math.abs(quarter) < 0.06, `25 % of it at x ${quarter}`);
  // the card's area leaves out the piece behind the inner trailing edge and counts the one ahead of the inner leading edge
  const glove = fit(wingEdges(MODEL, row(2.4, 3.7, 10), NAMES).map((e) => [e.z, e.le])), S = 2 * row(half / 400, half - half / 400, 200).reduce((s, z) => s + Math.max(le(z), glove(z)) - te(z), 0) * half / 200;
  assert.ok(Math.abs(S - AC.S) < 0.03 * AC.S, `wing area ${S} against ${AC.S}`);
  // the fan is 61 in across, on the card's engine line, and the nacelle stands clear of the ground with the struts in
  const ground = -(NODES.DATUM_CONTACT_mainL.at[1] + SPEC.stroke.main);
  for (const [k, side] of [['1', -1], ['2', 1]]) {
    const [x, y, z] = NODES['blades' + k].at; let R = 0; near(NODES['spinner' + k].at, [x, y, z], 1e-6, 'spinner ' + k);
    for (const p of json.meshes[NODES['blades' + k].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array; for (let i = 0; i < a.length; i += 3) R = Math.max(R, Math.hypot(a[i + 1], a[i + 2])); }
    assert.ok(Math.abs(2 * R - 1.549) < 0.03, `fan of ${2 * R} m`); near([x, z], [4.42, side * Math.abs(AC.engines[0].pos[1])], 0.01, 'fan ' + k); assert.ok(Math.abs(y + AC.engines[0].pos[2]) < 0.03, `engine ${k} at a height of ${y}`);
    const low = Math.min(...skin.filter((v) => Math.abs(v[2] - z) < 1.1 && v[0] > 1.5 && v[0] < 5.4).map((v) => v[1])); assert.ok(low + ground > 0.35 && low + ground < 0.6, `nacelle ${k} ${low + ground} m over the ground with the struts in`);
  }
});

test('the 737-800 in the rig: controls, legs, fans, lamps; the parts the row turns; the seat', async () => {
  const { ac, top, N, P } = await checkRig({ rows: ROW, file: FILE, spec: SPEC }), at = (k) => P(k, [0, 0, 0]);
  // the second flap of each wing and both elevators follow the ones the loader turns; the slats run out first and stay out
  ac.group.position.set(0, 50, 0);
  for (const flaps of [0, 0.05, 0.1, 0.27, 0.4, 1]) {
    ac.pose({ flaps, de: 0.1 });
    for (const s of ['L', 'R']) {
      assert.equal(N[`flap${s}_in`].rotation.z, N['flap' + s].rotation.z); assert.equal(N['elev' + s].rotation.z, 0.1);
      const a = -N['slat' + s].rotation.z / DEG; assert.ok(flaps === 0 ? a === 0 : flaps === 0.05 ? a > 1 && a < 18 : Math.abs(a - (flaps < 0.3 ? 18 : 26)) < 1e-9, `slats at ${a} degrees with flaps ${flaps}`);
    }
  }
  assert.ok(Math.abs(N.flapR.rotation.z - 40 * DEG) < 1e-9, 'the flaps go to 40');
  // a slat closes the wing's nose when it is in, and leaves a narrow slot when it is out: the nearest place of the wing to its skin, station by station
  const nose = triangles(MODEL, ['wing'], null).filter((t) => t.some((v) => v[2] > 5.5 && v[2] < 16 && v[0] > -5.5)), skin = new Map();
  for (const t of triangles(MODEL, ['slatR'], 'AFL_paint')) for (const v of t) if (v[2] > 5.95 && v[2] < 15.1) { const s = v[2].toFixed(1); skin.set(s, [...(skin.get(s) || []), minus(v, NODES.slatR.at)]); }
  const inHinge = (v) => { const [o, ...e] = [[0, 0, 0], [1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => placeIn(N.slatR, u, top)); return e.map((u) => dot(minus(u, o), v)); };   // the hinge line is no axis of the aircraft
  ac.pose({}); const local = [...skin].map(([s, vs]) => [Number(s), vs.map(inHinge)]); assert.ok(local.length >= 6, `${local.length} stations`);
  for (const [flaps, lo, hi] of [[0, 0, 0.6], [0.27, 0.6, 2.8], [1, 1.2, 3.6]]) {
    ac.pose({ flaps });
    for (const [s, vs] of local) { const [e] = wingEdges(MODEL, [s], ['wing', 'flapR', 'ailR', 'slatR']), c = e.le - e.te, gap = Math.min(...vs.map((v) => { const p = placeIn(N.slatR, v, top); return Math.min(...nose.map((t) => away(p, t))); })) / c * 100; assert.ok(gap >= lo && gap <= hi, `slat with flaps ${flaps}: ${gap.toFixed(2)} % of the chord off the wing at ${s} m`); }
  }
  // the flaps' ends slide along the fixed strip between them and do not go into it
  const painted = (o) => o.material.map?.anisotropy, wing = posed(N, ['wing'], ac.body, painted).filter((t) => t.some((v) => v[0] < -1.5 && Math.abs(v[2]) > 4.4 && Math.abs(v[2]) < 5.7));
  for (const flaps of [0.1, 0.27, 0.4, 0.7, 1]) { ac.pose({ flaps }); const n = crossings(posed(N, ['flapL', 'flapL_in', 'flapR', 'flapR_in'], ac.body, painted), wing); assert.equal(n, 0, `flaps ${flaps}: ${n} faces cut the strip between the flaps`); }
  // the outer tyre comes up with the strut, and the door of the leg with it
  for (const push of [0, 0.04, 0.173, SPEC.stroke.main]) { ac.group.position.set(0, -NODES.DATUM_CONTACT_mainL.at[1] - push, 0); ac.pose({}); for (const k of MAINS) { const n = crossings(posed(N, [k + '_wheel'], ac.body), posed(N, [k], ac.body, painted)); assert.equal(n, 0, `${k}: with ${push} m of the strut in the tyres cut the door at ${n} faces`); } }
  ac.group.position.set(0, 50, 0);
  // torque links: the free ends of the two links stay together through the stroke, each link as long as it was
  const knee = {}; ac.pose({});
  for (const [k, len, out] of LINKS) {
    const A = at(k + '_lnk1'), B = at(k + '_lnk2'); assert.ok(Math.abs(dist(A, B) - out) < 1e-3, `${k}: links ${dist(A, B)} m apart`);
    const off = Math.sqrt(len ** 2 - (dist(A, B) / 2) ** 2); knee[k] = [[-off, -dist(A, B) / 2, 0], [-off, dist(A, B) / 2, 0]];   // behind the leg, half way between the ends
    // the drawn link reaches the knee
    for (const [i, n] of [[0, '_lnk1'], [1, '_lnk2']]) { const { lo, hi } = NODES[k + n].box(), K = knee[k][i].map((v, j) => v + NODES[k + n].at[j]); assert.ok(K.every((v, j) => v > lo[j] - 0.02 && v < hi[j] + 0.02) && K[0] - lo[0] < 0.04, `${k}${n} ends at its knee`); }
  }
  for (const part of [0.1, 0.5, 1]) for (const [k] of LINKS) {
    ac.group.position.set(0, -NODES['DATUM_CONTACT_' + k].at[1] - part * (k === 'nose' ? SPEC.stroke.nose : SPEC.stroke.main), 0); ac.pose({});
    near(P(k + '_lnk1', knee[k][0]), P(k + '_lnk2', knee[k][1]), 2e-3, `${k}: the knee at ${part} of the stroke`);
  }
  // struts: body and rod stay on one line to the lug that rides on the leg, all the way up
  ac.group.position.set(0, 50, 0); ac.pose({}); near([NODES.braceN_rod.at[0] - NODES.braceN.at[0], NODES.braceN_rod.at[1] - NODES.braceN.at[1]], [BRACE.x, BRACE.y], 1e-3, 'the drag strut at rest');
  const struts = [['braceN', 'nose'], ['jackL', 'mainL'], ['jackR', 'mainR']].map(([k, leg]) => ({ k, leg, rest: minus(at(k + '_rod'), at(k)), lug: minus(at(k + '_rod'), at(leg)) }));
  for (const g of [1, 0.8, 0.5, 0.2, 0.05, 0]) {
    ac.pose({ gearPos: g });
    for (const { k, leg, rest, lug } of struts) { near(at(k + '_rod'), P(leg, lug), 2e-3, `${k}: its lug with the gear at ${g}`); near(unit(minus(P(k, rest), at(k))), unit(minus(at(k + '_rod'), at(k))), 1e-3, `${k}: its body with the gear at ${g}`); }
  }
  // the camera is at the card's eye: the seated pilot's eye comes there in the cockpit view and the model goes back after it
  for (const on of [false, false, true, true, false]) {
    ac.pose({}); ac.inCockpit(false); if (on) ac.inCockpit(true);
    if (on) near(placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.body), NODES.DATUM_EYE.at, 1e-6, 'the seat in the cockpit view'); else near([top.position.x, top.position.y, top.position.z], [0, 0, 0], 0, 'the model outside');
  }
});

// the heights (y) of a skin over a point of the plan view
const SKIN = triangles(MODEL, ['wing', 'fuselage', 'doorNoseL', 'doorNoseR'], 'AFL_paint').filter((t) => t.every((v) => Math.abs(v[2]) < 4 && v[0] > -4 && v[0] < 18) && t.some((v) => v[1] < 0.5));
const heights = (T, x, z) => { const out = []; for (const [a, b, c] of T) { const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) out.push(u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return out; };

test('gear up: the legs lie in the belly, the outer wheels close its wells, no wheel cuts the skin and the nose leg stays clear of its doors all the way', async () => {
  const { ac, N } = await checkRig({ rows: ROW, file: FILE, spec: SPEC }); ac.group.position.set(0, 50, 0); ac.pose({ gearPos: 0 });
  const points = (root) => { const out = [], seen = new Set(); N[root].traverse((o) => { if (!o.geometry || !o.geometry.attributes.position) return; const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const w = placeIn(o, [a[i], a[i + 1], a[i + 2]], ac.body), key = w.map((v) => Math.round(v * 50)).join(); if (!seen.has(key)) { seen.add(key); out.push(w); } } }); return out; };
  // nothing of a leg hangs below the skin beside it: the real main wheels too stand a little out of the belly, up to 0.15 m here
  const belly = Math.min(...SKIN.flat().filter((v) => v[0] > -3 && v[0] < 1 && Math.abs(v[2]) < 2).map((v) => v[1]));
  for (const k of MAINS) { const low = Math.min(...points(k).map((p) => p[1])), c = placeIn(N[k + '_wheel'], [0, 0, 0], ac.body); assert.ok(low > belly - 0.15, `${k} hangs to ${low.toFixed(3)}, belly ${belly.toFixed(3)}`); assert.ok(Math.abs(c[2]) < 1.1 && Math.abs(c[1] - NODES[k].at[1]) < 0.6, `${k}: wheel at ${c.map((v) => v.toFixed(2))}`); }
  // round each outer wheel its face is level with the skin; toward the wing the opening is wider, and the leg's slot begins there
  for (const k of MAINS) {
    const c = placeIn(N[k + '_wheel'], [0, 0, 0], ac.body), face = Math.min(...points(k + '_wheel').map((p) => p[1])); let seen = 0;
    for (let i = 0; i < 24; i++) { const h = heights(SKIN, c[0] + 0.63 * Math.cos(i * Math.PI / 12), c[2] + 0.63 * Math.sin(i * Math.PI / 12)).filter((y) => y < -1); if (h.length) { seen++; assert.ok(Math.abs(face - Math.min(...h)) < 0.15, `${k}: its face at ${face.toFixed(3)}, the skin beside it at ${Math.min(...h).toFixed(3)}`); } }
    assert.ok(seen >= 10, `${k}: skin on ${seen} of 24 bearings`);
  }
  // a wheel on its way in passes through the opening, not through the skin: no point of it lies over closed skin
  for (const g of [0, 0.05, 0.1, 0.2, 0.3, 0.35, 0.4, 0.45, 0.5, 0.6]) {
    ac.pose({ gearPos: g }); for (const k of MAINS) for (const [x, y, z] of points(k + '_wheel')) { const h = heights(SKIN, x, z).filter((v) => v < -0.45); if (h.length) assert.ok(y < Math.min(...h) + 5e-3, `gear ${g}: ${k} wheel at ${[x, y, z].map((v) => v.toFixed(3))} over the skin at ${Math.min(...h).toFixed(3)}`); }
  }
  // the legs' own doors go through the same openings, and the nose leg through that of its doors
  const painted = (o) => o.material.map?.anisotropy, shell = posed(N, ['wing', 'fuselage'], ac.body, painted).filter((t) => t.some((v) => v[1] < -0.1 && v[0] > -2.5 && v[0] < 0.5 && Math.abs(v[2]) < 4)), body = triangles(MODEL, ['fuselage'], 'AFL_paint').filter((t) => t.some((v) => v[0] > 11 && v[1] < 0));
  for (const g of [0, 0.05, 0.1, 0.14, 0.18, 0.25, 0.4, 0.6, 0.8, 0.9, 1]) {
    ac.pose({ gearPos: g }); const n = crossings(posed(N, MAINS, ac.body, painted), shell); assert.equal(n, 0, `gear ${g}: the doors of the main legs cut the skin at ${n} faces`);
    if (g < 1) for (const [x, y, z] of points('nose')) { const h = heights(body, x, z).filter((v) => v < -0.45); if (h.length) assert.ok(y < Math.min(...h) + 5e-3, `gear ${g}: nose leg at ${[x, y, z].map((v) => v.toFixed(3))} over closed skin`); }
  }
  ac.pose({ gearPos: 0 });
  const nose = points('nose'), under = Math.min(...nose.map((p) => p[1])); for (const [x, y, z] of nose) { const h = heights(SKIN, x, z); if (h.length) assert.ok(y > Math.min(...h) - 1e-3, `nose leg at ${[x, y, z].map((v) => v.toFixed(3))} under the skin at ${Math.min(...h).toFixed(3)}`); }
  assert.ok(under > -1.6, `nose leg to ${under}`);
  // over the door's own skin at each point of the leg, in the door's axes: also while both move
  const sheet = {}; for (const s of ['L', 'R']) { const T = []; for (const p of json.meshes[NODES['doorNose' + s].n.mesh].primitives) { const a = glb.accessor(p.attributes.POSITION).array, ix = glb.accessor(p.indices).array; for (let i = 0; i < ix.length; i += 3) T.push([0, 1, 2].map((j) => [...a.slice(ix[i + j] * 3, ix[i + j] * 3 + 3)])); } sheet[s] = T; }
  assert.equal(N.doorNoseL.rotation.x, 0);
  for (const g of [0, 0.02, 0.04, 0.06, 0.08, 0.12, 0.2, 0.5, 1]) {
    ac.pose({ gearPos: g }); const leg = points('nose');
    for (const s of ['L', 'R']) {
      const d = N['doorNose' + s], o = placeIn(d, [0, 0, 0], ac.body), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => minus(placeIn(d, u, ac.body), o));
      for (const p of leg) { const r = minus(p, o), q = e.map((u) => u[0] * r[0] + u[1] * r[1] + u[2] * r[2]), h = heights(sheet[s], q[0], q[2]); if (h.length) assert.ok(q[1] > Math.max(...h), `gear ${g}: nose leg at ${p.map((v) => v.toFixed(3))} is ${(Math.max(...h) - q[1]).toFixed(3)} m into door ${s}`); }
    }
  }
  // the doors are open before the leg is an eighth of the way down, and stay open
  ac.pose({ gearPos: 0.08 }); const open = N.doorNoseL.rotation.x; assert.ok(Math.abs(open - 88 * DEG) < 1e-9 && N.doorNoseR.rotation.x === -open); ac.pose({ gearPos: 1 }); assert.equal(N.doorNoseL.rotation.x, open);
});
