// The Airbus A320's own models, with CFM56 and with LEAP engines (src/77-model-a320.js, data/models/a320ceo.json and
// a320neo.json), against their cards and in the rig: size, wheels and eye of the card, engines clear of the ground, legs
// that fold inside the skin past open doors, links and stays that stay in one piece, flaps and slats that slide.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M as SIM } from './harness.mjs';
import { read, near, openFile, checkFile, checkCard, checkRig, wingEdges, triangles, placeIn, posed, crossings } from './lib/model.mjs';

const ROW = read('src/77-model-a320.js'), step = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const ROWS = new Function('TYPE_MODELS', 'doorStep', `'use strict';\n${ROW}\nreturn TYPE_MODELS;`)([], step), TY = new Function(`'use strict';\n${read('src/22-types.js')}\nreturn { modelSpec };`)();
const TYPES = ['a320ceo', 'a320neo'].map((id) => {
  const file = JSON.parse(read(`data/models/${id}.json`)), card = JSON.parse(read(`data/aircraft/${id}.json`)), ac = SIM.acFromCard(card), row = ROWS.find((r) => r.types.includes(id));
  return { id, file, card, ac, row, model: openFile(file), rig: () => checkRig({ rows: ROW, file, spec: TY.modelSpec(id, card, ac), url: row.file }) };
});
const hyp = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

for (const { id, file, card, ac: AC, row, model: MODEL, rig } of TYPES) {
  const { json, glb, NODES } = MODEL, neo = id === 'a320neo';

  test(`the ${id} file: source, licence, checksum, size, every part the row asks for`, () => {
    checkFile(MODEL, { parts: row.parts }); assert.deepEqual([row.file, row.types], [`models/${id}.json`, [id]]);
    assert.match(file.source, /Unofficial, not made or approved by/); assert.match(file.source, neo ? /A319 and A320 with older engines, so this combination is invented/ : /sharklets on its A320s .* so this combination is invented/);
  });

  test(`the ${id} on its card: span, length, wing, eye, antenna, wheels, and engines clear of the ground`, () => {
    const [long, , span] = checkCard(MODEL, AC), want = card.airframe.geometry.length.v;
    // the card's 34.10 m is the reference span of every A320; over the sharklets the drawing has 35.80 m
    assert.ok(Math.abs(span - (neo ? 35.8 : AC.b)) < 0.08, `span ${span}`); assert.ok(Math.abs(long - want) < 0.12, `length ${long} against ${want}`);
    // the outer panel's edges are straight, the inner one's chord runs to the centre line: the area is close to the card's
    const zs = (a, b, n) => Array.from({ length: n }, (_, i) => a + (b - a) * (i + 0.5) / n), c = (l) => wingEdges(MODEL, l, ['wing', 'flapR', 'flapRi', 'ailR', 'slatR', 'slatRi']).map((e) => e.c), fit = (x, y) => { const n = x.length, mx = x.reduce((s, v) => s + v, 0) / n, my = y.reduce((s, v) => s + v, 0) / n, m = x.reduce((s, v, i) => s + (v - mx) * (y[i] - my), 0) / x.reduce((s, v) => s + (v - mx) ** 2, 0); return (v) => my + m * (v - mx); };
    const a = zs(2.8, 6, 12), b = zs(6.8, 15.8, 24), inner = fit(a, c(a)), outer = fit(b, c(b)), S = 2 * (6.4 * inner(3.2) + (17.05 - 6.4) * outer((17.05 + 6.4) / 2));
    assert.ok(Math.abs(S - AC.S) < 4, `wing area ${S} against ${AC.S}`);
    // the engines stand where the drawing has them; the card's point, an estimate, is a third of a metre lower
    const [n, m] = [AC.gear.find((g) => g.b[0] > 0), AC.gear.find((g) => g.b[0] < 0)], ground = (x) => -n.b[2] - (x - n.b[0]) * (n.b[2] - m.b[2]) / (n.b[0] - m.b[0]);
    for (const k of ['1', '2']) {
      const [x, y, z] = NODES['blades' + k].at, side = k === '1' ? -1 : 1, cowl = NODES['eng' + k].box();
      near([x, y, z], [neo ? 3.891 : 4.011, -0.91, side * 5.755], 2e-3, 'hub ' + k); near(NODES['spinner' + k].at, [x, y, z], 1e-6, 'spinner ' + k);   // engine 1 on the left
      assert.ok(Math.abs(z - side * Math.abs(AC.engines[0].pos[1])) < 0.01, `engine ${k} at ${z}`); assert.ok(cowl.lo[1] - ground(x) > 0.5, `engine ${k} clears by ${cowl.lo[1] - ground(x)} m`);
    }
  });

  test(`the ${id} in the rig: controls, legs, fans, lamps; links, stays, flaps, slats and the seat`, async () => {
    const { ac, top, N, P } = await rig(), high = () => ac.group.position.set(0, 50, 0), at = (k) => P(k, [0, 0, 0]);
    // where a point of the hanging aircraft goes with node k: taken at rest, asked for later
    const pin = (k, p) => { const o = P(k, [0, 0, 0]), e = [[1, 0, 0], [0, 1, 0], [0, 0, 1]].map((u) => P(k, u).map((v, i) => v - o[i])), d = p.map((v, i) => v - o[i]), q = e.map((u) => u[0] * d[0] + u[1] * d[1] + u[2] * d[2]); return () => P(k, q); };
    high(); ac.pose({});
    // the two torque links of a leg share an eye, the two halves of a side stay a knee: solved here from their lengths
    const joint = (u, d, l, x) => { const A = at(u), B = at(d), L = hyp(A, B), m = A.map((v, i) => (v + B[i]) / 2), dir = A.map((v, i) => (B[i] - v) / L), h = Math.sqrt(l * l - L * L / 4), side = [dir[1] * x, -dir[0] * x, 0]; return m.map((v, i) => v + side[i] * h / Math.hypot(...side)); };
    const pairs = [['linkN', 0.3163, 1], ['linkL', 0.3676, -1], ['linkR', 0.3676, -1]].map(([k, l, x]) => { const J = joint(k + '_U', k + '_D', l, x); return [k, pin(k + '_U', J), pin(k + '_D', J), J]; });
    for (const [k, , , J] of pairs) assert.ok(k === 'linkN' ? J[0] < at('linkN_U')[0] - 0.15 : J[0] > at(k + '_U')[0] + 0.15, `${k}: behind the nose leg, ahead of the main leg`);
    for (const push of [0, 0.1, 0.3, 0.5]) { ac.group.position.set(0, -NODES.DATUM_CONTACT_mainL.at[1] - push, 0); ac.pose({}); for (const [k, u, d] of pairs) assert.ok(hyp(u(), d()) < 2e-3, `${k} apart by ${hyp(u(), d())} m with the wheels ${push} m in`); }
    high(); ac.pose({});
    // the knee of a stay, 0.82 m from its eye in the wing and 0.91 m from its eye on the leg, on the side away from the leg's fold
    const knees = ['L', 'R'].map((s) => { const A = at(`stay${s}_U`), B = at(`stay${s}_D`), L = hyp(A, B), a = (0.82 ** 2 + L * L - 0.91 ** 2) / (2 * L), h = Math.sqrt(0.82 ** 2 - a * a), u = A.map((v, i) => (B[i] - v) / L), c = NODES.H_mainL.at, x = [Math.cos(7.5 * Math.PI / 180), Math.sin(7.5 * Math.PI / 180), 0], w = [u[1] * x[2] - u[2] * x[1], u[2] * x[0] - u[0] * x[2], u[0] * x[1] - u[1] * x[0]], n = Math.hypot(...w), way = w[1] > 0 ? -1 : 1, K = A.map((v, i) => v + u[i] * a + way * h * w[i] / n); assert.ok(c); return { s, A, up: pin(`stay${s}_U`, K), down: pin(`stay${s}_D`, K), K }; });
    for (const g of [1, 0.9, 0.7, 0.5, 0.3, 0.12, 0]) {
      ac.pose({ gearPos: g }); for (const [k, u, d] of pairs) assert.ok(hyp(u(), d()) < 2e-3, `${k} apart by ${hyp(u(), d())} m, gear ${g}`);
      for (const { s, A, up, down } of knees) { assert.ok(hyp(up(), down()) < 2e-3, `stay ${s} apart by ${hyp(up(), down())} m at the knee, gear ${g}`); near(at(`stay${s}_U`), A, 1e-6, 'the stay hangs on the wing'); const L = hyp(at(`stay${s}_U`), at(`stay${s}_D`)); assert.ok(L < 0.82 + 0.91 + 1e-6 && L > 0.09, `stay ${s} spans ${L} m, gear ${g}`); assert.equal(N[`stay${s}_U`].visible, g >= 0.2); }
    }
    // the fans, no propeller disc: 36 and 18 equal blades must not seem to stand or turn back, so a frame at 30 a second
    // (the page turns engines by 31 rad/s) moves them by less than half the way to the next blade
    assert.equal(row.fan, true); assert.match(read('src/90-app.js'), /propAngle \+= dt \* \(running \? 31 : 0\)/); const fan = (rad) => { ac.spin(rad, true); return N.blades1.rotation.x; }, a0 = fan(100), step30 = fan(100 + 31 / 30) - a0;
    assert.ok(step30 > 0.02 && step30 < 0.45 * 2 * Math.PI / (neo ? 18 : 36), `a fan turns ${step30} rad in a frame`);
    // the outside cameras stand back for this model only
    assert.equal(ac.viewScale, 2.2); const spec = TY.modelSpec(id, card, AC); ac.fit(null); assert.equal(ac.viewScale, 1); ac.fit(spec); assert.equal(ac.viewScale, 2.2);
    // flaps slide aft and slats forward and down, the inner pairs with the outer ones; the elevator's halves move as one
    ac.pose({}); const rest = Object.fromEntries(['flapL', 'flapLi', 'flapR', 'flapRi', 'slatL', 'slatLi', 'slatR', 'slatRi'].map((k) => [k, at(k)]));
    ac.pose({ flaps: 1, de: 0.2 }); for (const [k, was] of Object.entries(rest)) near(at(k).map((v, i) => v - was[i]), k[0] === 'f' ? [-0.36, -0.1, 0] : [0.3, -0.2, 0], 1e-6, k);
    assert.equal(N.elevR.rotation.z, N.elev.rotation.z); for (const k of ['flapLi', 'flapRi']) assert.equal(N[k].rotation.z, N.flapL.rotation.z, k);
    for (const k of ['slatL', 'slatLi', 'slatR', 'slatRi']) assert.ok(Math.abs(N[k].rotation.z * 180 / Math.PI + 24) < 1e-9, `${k} droops`);
    ac.pose({}); for (const [k, was] of Object.entries(rest)) near(at(k), was, 1e-9, k + ' back in');
    // the camera is at the card's eye: the seated pilot's eye comes there in the cockpit view and the model goes back after it
    for (const on of [false, true, true, false]) {
      ac.pose({}); ac.inCockpit(false); if (on) ac.inCockpit(true);
      if (on) near(placeIn(N.DATUM_PILOT_EYE, [0, 0, 0], ac.body), NODES.DATUM_EYE.at, 1e-6, 'the seat in the cockpit view'); else near([top.position.x, top.position.y, top.position.z], [0, 0, 0], 0, 'the model outside');
    }
  });

  test(`the ${id} with the gear up: no leg stands out of the skin, the doors are shut, and no wheel meets a door on the way`, async () => {
    const { ac, N } = await rig(); ac.group.position.set(0, 50, 0);
    const points = (roots, keep = () => true) => { const out = [], seen = new Set(); for (const root of roots) N[root].traverse((o) => { if (!o.geometry?.attributes.position || !keep(o)) return; const a = o.geometry.attributes.position.array; for (let i = 0; i < a.length; i += 3) { const w = placeIn(o, [a[i], a[i + 1], a[i + 2]], ac.body), key = w.map((v) => Math.round(v * 50)).join(); if (!seen.has(key)) { seen.add(key); out.push(w); } } }); return out; };
    // the lowest skin under a point, doors shut (the leg's own door is part of the leg and closes the wing)
    const near2 = (t) => t.every((v) => Math.abs(v[2]) < 4.3 && ((v[0] > -2.6 && v[0] < 1) || v[0] > 10)), T = triangles(MODEL, ['wing', 'fuselage', 'doorMainL', 'doorMainR', 'doorNoseL', 'doorNoseR', 'doorAftL', 'doorAftR'], 'AFL_paint').filter(near2);
    const low = (x, z) => { let y = Infinity; for (const [a, b, c] of T) { if ((a[0] < x && b[0] < x && c[0] < x) || (a[0] > x && b[0] > x && c[0] > x)) continue; const d = (b[2] - c[2]) * (a[0] - c[0]) + (c[0] - b[0]) * (a[2] - c[2]); if (Math.abs(d) < 1e-12) continue; const u = ((b[2] - c[2]) * (x - c[0]) + (c[0] - b[0]) * (z - c[2])) / d, v = ((c[2] - a[2]) * (x - c[0]) + (a[0] - c[0]) * (z - c[2])) / d; if (u >= -1e-6 && v >= -1e-6 && u + v <= 1 + 1e-6) y = Math.min(y, u * a[1] + v * b[1] + (1 - u - v) * c[1]); } return y; };
    ac.pose({ gearPos: 0 }); for (const k of ['doorMainL', 'doorNoseL', 'doorAftL']) assert.ok(Math.abs(N[k].rotation.x) < 1e-12, k);
    for (const k of ['mainL_wheel', 'mainR_wheel', 'nose_wheel']) for (const [x, y, z] of points([k])) { const s = low(x, z); assert.ok(y > s + 0.02, `${k} at ${[x, y, z].map((v) => v.toFixed(3))}, skin ${s.toFixed(3)}`); }
    // the rest of the legs is above it too: struts, links and stays; the leg's own door is the skin there
    T.push(...posed(N, ['mainL', 'mainR'], ac.body, (o) => o.material.map?.anisotropy));
    for (const leg of ['mainL', 'mainR', 'nose']) { const l = points([leg], (o) => !o.material.map?.anisotropy); assert.ok(l.length > 300, `${leg}: ${l.length} points`); for (const [x, y, z] of l) { const s = low(x, z); assert.ok(y > s - 0.01, `${leg} at ${[x, y, z].map((v) => v.toFixed(3))}, skin ${s.toFixed(3)}`); } }
    // the doors and the landing lights swing out and down, and are back at the end
    const lowest = (k) => Math.min(...posed(N, [k], ac.body).flat().map((p) => p[1])), DOORS = ['doorMainL', 'doorMainR', 'doorNoseL', 'doorNoseR', 'doorAftL', 'doorAftR', 'landLtL', 'landLtR'], shut = DOORS.map(lowest);
    ac.pose({ gearPos: 0.5 }); DOORS.slice(0, 6).forEach((k, i) => assert.ok(lowest(k) < shut[i] - 0.25, `${k} open: ${lowest(k)} from ${shut[i]}`));
    ac.pose({ gearPos: 1 }); DOORS.slice(0, 4).forEach((k, i) => assert.ok(Math.abs(lowest(k) - shut[i]) < 1e-9, `${k} shut again`)); DOORS.slice(4).forEach((k, i) => assert.ok(lowest(k) < shut[i + 4] - 0.05, `${k} stays out`));
    // on the way no part of a tyre goes through a door: the triangles of one do not cut those of the other
    for (let i = 0; i <= 50; i++) { const g = i / 50; ac.pose({ gearPos: g }); for (const [wheel, doors] of [['mainL_wheel', ['doorMainL']], ['mainR_wheel', ['doorMainR']], ['nose_wheel', ['doorNoseL', 'doorNoseR', 'doorAftL', 'doorAftR']]]) { const n = crossings(posed(N, [wheel], ac.body), posed(N, doors, ac.body)); assert.equal(n, 0, `gear ${g.toFixed(2)}: ${wheel} cuts ${doors} in ${n} places`); } }
  });
}
