// The cockpit instruments: panelState (src/24-panel.js) and what 81-panel-kit.js and 82-panel-ga.js draw from it, on a stand-in for a 2D
// context that keeps every shape and figure in the screen's own units (test/lib/panel.mjs). Expected values are worked here from the
// aircraft's state vector and from published figures (AIP AD 2.19 through the fixture, flight manuals, 14 CFR 23.1322's colours), not read
// back from the module. How the pictures look was judged by eye in a browser, not here.
// Run: node --test test/panel.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { K, CARDS, Ink, draw, fly, pose } from './lib/panel.mjs';

const { PANELS, PN_TYPE, PK, FT, KT, NM, DEG, RAD } = K, TYPES = Object.keys(PN_TYPE), LIGHT = TYPES.filter((t) => ['prop', 'twin'].includes(PN_TYPE[t].kind)), JETS = TYPES.filter((t) => PN_TYPE[t].kind === 'jet');
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`), w180 = (a) => ((a % 360) + 540) % 360 - 180;
const NOW = Date.UTC(2026, 11, 24, 9, 40, 12), MAG = 43 / 60;   // MAG VAR 0°43′ W: magnetic = true + 0.717°
// the state vector in earth axes: where, which way, how fast
function truth(ac) {
  const x = ac.x, R = K.qToR(x.slice(6, 10), []), V = x.slice(3, 6);   // north, east, down, m/s
  return { V, hdg: K.wrap360(Math.atan2(R[3], R[0]) * RAD), pitch: -Math.asin(R[6]) * RAD, roll: Math.atan2(R[7], R[8]) * RAD, trk: K.wrap360(Math.atan2(V[1], V[0]) * RAD), gs: Math.hypot(V[0], V[1]) / KT, vs: -V[2] / FT * 60, alt: (K.FIELD.elev - x[2]) / FT };
}
// a figure a rolling window shows: the digits standing on its line, from left to right
const reading = (g, y, x0, x1, tol = 5) => g.texts.filter((t) => t.x > x0 && t.x < x1 && Math.abs(t.y - y) < tol).sort((a, b) => a.x - b.x).map((t) => t.t).join('');
const mid = (p) => { const q = p.flat(); return [q.reduce((a, b) => a + b[0], 0) / q.length, q.reduce((a, b) => a + b[1], 0) / q.length]; };
const shape = (g, col, f) => g.ops.filter((o) => (o.k === 'fill' || o.k === 'stroke') && o.col === col && f(mid(o.path), o));
const rot = (cx, cy, x, y) => Math.atan2(x - cx, cy - y) * RAD;   // clockwise from up

// ── The figures are those of the flight ──
test('speed, height, attitude, heading, track and vertical speed are those of the state vector, for every type and end', () => {
  for (const [i, type] of TYPES.entries()) {
    const end = ['21R', '03L', '21L', '03R'][i % 4], F = fly(type, { t: 14, end, opt: { wind: K.SCENARIOS.xr } }), S = F.S, T = truth(F.fl.ac), n = `${type} ${end}`;
    assert.equal(S.ias, F.fl.ac.kias(), n); near(S.alt, T.alt, 0.01, n + ' altitude'); near(S.pitch, T.pitch, 1e-6, n + ' pitch'); near(S.roll, T.roll, 1e-6, n + ' roll'); near(S.gs, T.gs, 1e-6, n + ' ground speed');
    near(w180(S.hdg - T.hdg - MAG), 0, 1e-3, n + ' heading'); near(w180(S.trk - T.trk - MAG), 0, 1e-3, n + ' track'); near(S.vs, T.vs, 130, n + ' vertical speed behind its lag'); assert.ok(S.vs < -300, n + ' descends'); near(S.ra, -(F.fl.ac.x[2]) / FT, 25, n + ' radio height');
    near(S.oat, 31 - 0.0065 * -F.fl.ac.x[2], 0.15, n + ' air temperature'); assert.equal(S.qnh, F.fl.qnh); assert.equal(S.unit, K.AC.kias || PN_TYPE[type].kind === 'prop' || type === 'trainer' || PN_TYPE[type].kind === 'twin' ? 'KIAS' : 'KCAS');
    assert.deepEqual(S.warn, [], n + ': no warning on a normal approach');
  }
});
test('the wind arrow, its figures and the ball', () => {
  const F = fly('c172s', { t: 14, opt: { wind: K.SCENARIOS.xr } }), S = F.S, w = F.fl.ac.wind.mean(F.fl.ac.air.h), from = K.wrap360(Math.atan2(-w[1], -w[0]) * RAD);
  near(S.wind.kt, Math.hypot(w[0], w[1]) / KT, 2.5, 'speed'); near(w180(S.wind.dir - from), 0, 15, 'direction'); assert.ok(S.wind.rel > 60 && S.wind.rel < 100, 'from the right on 21R: ' + S.wind.rel);
  const g = new Ink(); K.pkWind(g, 0, 0, 100, { ok: true, kt: 10, rel: 90 }); const tip = g.ops.find((o) => o.k === 'fill').path[0][0]; assert.ok(tip[0] < -50 && Math.abs(tip[1]) < 1, 'wind from the right blows the arrow to the left');
  const P = fly('c172s'); P.fl.ac.setParked(0, 0, 0); assert.equal(P.see().wind.ok, false, 'no wind is found on the ground'); assert.ok(draw('g1000_pfd', P.S).has('NO WIND'));
  // nose left of the airflow, the lift force of the fin to the left: the ball falls to the right
  for (const k of [1, -1]) { const B = fly('trainer'); B.fl.ac.air.ny = -0.1 * k; B.fl.ac.t -= 1; near(B.see().slip, 0.588 * k, 0.01, 'ball'); const x = (s) => { const q = new Ink(); K.pkBank(q, 0, 0, 100, 0, { slip: s, ptr: '#abcdef' }); return mid(q.ops.filter((o) => o.k === 'fill' && o.col === '#abcdef').pop().path)[0]; }; assert.ok(Math.sign(x(B.S.slip)) === k); }
});
test('course, localizer and glide path follow where the aircraft stands, and are flagged outside their coverage', () => {
  const ils = JSON.parse(fs.readFileSync(new URL('./fixtures/aip_vtbd_current.json', import.meta.url), 'utf8')), txt = JSON.stringify(ils);
  for (const end of ['21R', '21L', '03L', '03R']) {
    const E = K.RWY_END[end];
    for (const [dtl, dh] of [[60, 12], [-60, -12]]) {
      const F = fly('da42ng', { end, opt: { dtl, dh } }), N = F.S.nav, x = F.fl.ac.x, side = (x[0] - E.thr[0]) * E.r[0] + (x[1] - E.thr[1]) * E.r[1], out = -((x[0] - E.thr[0]) * E.u[0] + (x[1] - E.thr[1]) * E.u[1]), path = (out + E.aim) * Math.tan(3 * DEG);
      assert.equal(Math.sign(N.loc), Math.sign(side), 'right of the centre line is +'); assert.equal(Math.sign(N.gs), Math.sign(-x[2] - path), 'above the path is +'); near(N.dist, Math.hypot(x[0] - E.thr[0], x[1] - E.thr[1]) / NM, 1e-9, 'distance');
      near(N.crs, K.wrap360(E.hdg + MAG), 1e-3, 'course'); assert.equal(N.id, end);
      // the pointers go to where the path is: the other way
      const right = side > 0, up = -x[2] > path; let g = draw('g1000_pfd', F.S); const col = end === '03R' ? PK.magenta : PK.green;
      assert.equal(mid(shape(g, col, ([X, Y], o) => o.k === 'fill' && Math.abs(X - 740) < 1 && Y > 160 && Y < 364).pop().path)[1] > 262, up, end + ' PFD glide path');
      const bar = shape(g, col, ([X, Y], o) => o.k === 'fill' && Math.hypot(X - 512, Y - 590) < 60 && o.box && o.box[3] > 100).pop(); assert.equal(mid(bar.path)[0] < 512, right, end + ' PFD course bar');
      g = draw('tr_pfd', F.S); assert.equal(mid(shape(g, col, ([X, Y], o) => o.k === 'fill' && Math.abs(Y - 433) < 1).pop().path)[0] < 320, right, end + ' trainer localizer'); assert.equal(mid(shape(g, col, ([X, Y], o) => o.k === 'fill' && Math.abs(X - 477) < 1).pop().path)[1] > 252, up, end + ' trainer glide path');
    }
    const S = fly('c172s', { end }).S; if (end === '03R') { assert.equal(S.nav.appr, 'RNP'); assert.equal(S.nav.dme, null); assert.equal(S.nav.ident, ''); assert.equal(S.modes.lat, 'LNAV'); } else { assert.ok(txt.includes(S.nav.ident) && txt.includes(S.nav.freq), end + ' identifier and frequency as in the AIP'); assert.equal(S.modes.lat, 'LOC'); assert.ok(draw('g1000_pfd', S).has(S.nav.ident)); }
  }
  // 12 NM out: localizer, no glide path; 60° off the course: neither
  const F = fly('trainer', { opt: { dist: 12 * NM } }); assert.ok(F.S.nav.loc !== null && F.S.nav.gs === null, 'glide path 10 NM'); const E = K.RWY_END['21R'], a = Math.atan2(-E.u[1], -E.u[0]) + 60 * DEG;
  F.fl.ac.x[0] = E.thr[0] + Math.cos(a) * 9000; F.fl.ac.x[1] = E.thr[1] + Math.sin(a) * 9000; F.fl.ac.updateAir(0); const S = F.see(); assert.deepEqual([S.nav.loc, S.nav.gs, S.nav.valid], [null, null, false]); assert.ok(draw('g1000_pfd', S).has('NAV', { col: PK.red }), 'red flag');
});
test('DVOR/DME BKK: the pointer shows the way to the station', () => {
  const F = fly('trainer'), x = F.fl.ac.x, v = F.S.nav.vor, dn = K.DVOR.n - x[0], de = K.DVOR.e - x[1]; near(w180(v.brg - Math.atan2(de, dn) * RAD - MAG), 0, 0.02, 'bearing'); near(w180(v.radial + 180 - v.brg), 0, 1e-9, 'radial'); assert.ok(v.dme >= Math.hypot(dn, de) / NM && v.dme < Math.hypot(dn, de) / NM + 0.1, 'slant range');
  const pfd = draw('g1000_pfd', F.S), tip = shape(pfd, PK.cyan, ([X, Y], o) => o.k === 'stroke' && o.path[0].length === 3 && Math.hypot(X - 512, Y - 590) > 90 && Math.hypot(X - 512, Y - 590) < 125).pop(); near(w180(rot(512, 590, ...tip.path[0][1]) - (v.brg - F.S.hdg)), 0, 1.5, 'needle');
});
test('speeds and their marks', () => {
  for (const type of TYPES) {
    const F = fly(type), S = F.S, V = S.spd; assert.ok(V.vs > 30 && V.vs < V.vsw && V.vsw < V.ref + 1 && V.ref <= V.app && V.app <= V.cmd + 1e-9, `${type}: stall ${V.vs}, warning ${V.vsw}, reference ${V.ref}, approach ${V.app}`);
    assert.ok(V.vfe > V.app + 8, `${type}: VFE ${V.vfe} above the approach speed`); for (const b of V.bugs) assert.ok(Number.isFinite(b.v) && b.v > V.vs * 0.98 && b.v < (V.vno || V.vmo), `${type} ${b.k} ${b.v}`);
    if (V.white) { assert.ok(V.white[0] < V.green[0] && V.white[1] < (V.vno || V.vmo) && V.green[0] < V.app + 1, type + ' arcs'); if (K.AC.levers) near(V.white[1], K.AC.levers.flaps[K.AC.levers.land].vfe, 0.5, type + ': the white arc ends at VFE'); }
    assert.equal(!!V.vne, LIGHT.includes(type)); assert.equal(!!V.vmo, !LIGHT.includes(type));
  }
  // round 2's measured stall speeds of the trainer (kt CAS), and the warning 7 kt above
  const F = fly('trainer'); for (const [f, v] of [[0, 77.3], [0.5, 72.9], [1, 69.3]]) { F.fl.ac.flaps = f; const S = F.see(); near(S.spd.vs, v, 0.15, 'stall at flaps ' + f); near(S.spd.vsw - S.spd.vs, 7, 0.05, 'warning'); }
  // published arcs [LC1][LT2]
  assert.deepEqual([fly('c172s').S.spd.white, K.PN_TYPE.c172s.vno, K.PN_TYPE.c172s.vne], [[40, 85], 129, 163]); assert.deepEqual([K.PN_TYPE.da42ng.vyse, K.PN_TYPE.da42ng.vmca], [85, 76]);
  // the green dot of an A320 at 64.5 t: 2 × 64.5 + 85 kt; Vref 40 + 70 for a 737 with the flaps up
  K.setAircraft(CARDS.a320ceo, { mass: 64500 }); near(K.pnBugs(PN_TYPE.a320ceo, 64500).find((b) => b.k === 'O').v, 214, 0.01, 'green dot'); K.setAircraft(CARDS.b737_800); const B = K.pnBugs(PN_TYPE.b737_800, K.AC.m); near(B[0].v - B[3].v, 50, 1e-9, 'UP less 15');
});
test('engine figures stay on their scales from idle to full power and meet the published ends', () => {
  const at = {}; for (const type of TYPES) { const F = fly(type), out = []; for (const u of [0, 0.25, 0.5, 0.75, 1]) { F.fl.ac.thr = u; F.fl.ac.t -= 1; const S = F.see(); assert.equal(S.eng.length, K.AC.engines.length); for (const e of S.eng) for (const G of S.gauges) assert.ok(e[G.k] >= G.lo - 1e-9 && e[G.k] <= G.hi, `${type} ${G.k} ${e[G.k]} at ${u}`); out.push({ ...S.eng[0] }); } for (const G of S0(F)) if (['trq', 'n1', 'n2', 'load', 'map', 'ff', 'ng', 'itt'].includes(G)) for (let i = 1; i < 5; i++) assert.ok(out[i][G] >= out[i - 1][G], `${type} ${G} grows with the throttle`); at[type] = out; }
  near(at.da42ng[4].rpm, 2300, 1, 'AE300 at full load'); near(at.a320ceo[4].ff, 0.965 * 3600, 1, 'CFM56-5B6 take-off fuel flow, ICAO databank'); near(at.b737_800[4].ff, 1.213 * 3600, 1, 'CFM56-7B26'); near(at.trainer[4].trq, 100, 1e-9, 'torque');
  // 172S handbook §4: 2,300 to 2,400 rpm at full throttle, standing, sea level (here in warm air, a little under the standard day)
  const P = fly('c172s'); P.fl.ac.setParked(0, 0, 0); P.fl.ac.thr = 1; P.fl.ac.t -= 1; const r = P.see().eng[0].rpm; assert.ok(r > 2250 && r < 2420, 'static rpm ' + r); P.fl.ac.thr = 0; P.fl.ac.t -= 1; near(P.see().eng[0].rpm, 650, 60, 'idle');
  // an engine takes its time, and burns what its flow says
  const T = fly('a320ceo', { t: 1 }), n = T.S.eng[0].n1, u = T.S.fuel.used; T.fl.setPilot('man'); T.fl.opts.autoThr = false; T.fl.input = { x: 0, y: 0, rud: 0, thr: 1, brake: 0, trim: 0 }; T.run(0.2); const n1 = T.S.eng[0].n1; T.run(6); assert.ok(n1 < n + 12 && T.S.eng[0].n1 > 90, `N1 ${n} → ${n1} → ${T.S.eng[0].n1}`);
  const f = T.S.fuel, burn = T.S.eng[0].ff * 2 / 3600; T.run(10); near(T.S.fuel.used - f.used + (T.S.fuel === f ? 0 : 0), 0, 1e-9, 'one object'); assert.ok(u < T.S.fuel.used && burn > 0); near(T.S.fuel.l + T.S.fuel.r + T.S.fuel.used, PN_TYPE.a320ceo.fuel[0] + PN_TYPE.a320ceo.fuel[1], 1e-6, 'what is burnt is gone from the tanks');
});
const S0 = (F) => F.S.gauges.map((G) => G.k);
test('clocks, filters and the object itself', () => {
  const F = fly('trainer', { t: 2, o: { date: NOW } }), T = F.S.time; assert.deepEqual([T.h, T.m, Math.floor(T.s), T.utc], [16, 40, 14, 9], 'UTC + 7'); near(T.el, 2, 0.01, 'elapsed'); assert.ok(draw('g1000_pfd', F.S).has('16:40:14'));
  const a = JSON.stringify(F.S); assert.equal(JSON.stringify(F.see()), a, 'a paused flight stands still'); assert.equal(F.see(), F.S, 'one object'); const late = fly('trainer', { o: { date: Date.UTC(2026, 0, 1, 17, 5) } }).S.time; assert.deepEqual([late.h, late.m], [0, 5], 'midnight');
  // flying as before: reading the instruments moves nothing
  const A = fly('trainer', { t: 5, opt: { wind: K.SCENARIOS.xl } }).fl.ac.x.slice(), B = new K.Flight({ seed: 5, dist: 5500, wind: K.SCENARIOS.xl }); for (let i = 0; i < 1200; i++) B.tick(1 / 240); assert.deepEqual(Array.from(A), Array.from(B.ac.x));
});
test('warnings come when their limit is passed, and light their own lamp only', () => {
  const lit = (S) => { const g = draw('tr_ann', { ...S, t: 0 }); return g.texts.filter((t) => t.col !== '#4a525b').map((t) => t.t); };
  const F = fly('trainer', { t: 1 }), S = F.S; assert.deepEqual(lit(S), []); for (const [k, s] of [['STALL', 'STALL'], ['GEAR', 'GEAR'], ['VMO', 'OVSPD'], ['VFE', 'FLAP'], ['SINK', 'SINK'], ['GS', 'G/S']]) assert.deepEqual(lit({ ...S, warn: [k] }), [s]);
  F.fl.ev.stallHorn = true; assert.ok(F.see().warn.includes('STALL')); F.fl.ev.stallHorn = false; const a = F.fl.ac.air, keep = { ...a };
  a.vs = -1400 * FT / 60; a.hWheel = 200 * FT; assert.ok(F.see().warn.includes('SINK')); a.hWheel = 600 * FT; assert.ok(!F.see().warn.includes('SINK'), 'higher up more sink is allowed'); Object.assign(a, keep); a.gsDots = -1.6; assert.ok(F.see().warn.includes('GS')); a.gsDots = 1.6; assert.deepEqual(F.see().warn, []); Object.assign(a, keep); a.phi = -44 * DEG; assert.deepEqual(F.see().warn, ['BANK']);
  for (const id of ['g1000_pfd', 'tr_pfd']) assert.ok(draw(id, { ...S, t: 0, warn: ['STALL'] }).has('STALL') && !draw(id, S).has('STALL'), id);
});
test('on a circuit: the path on the map, the leg, the height to hold', () => {
  const F = fly('c172s', { end: '21L', t: 1, opt: { circuit: { type: 'c172s', card: CARDS.c172s } } }), S = F.S, c = F.fl.run.c; const d = Math.min(...S.map.path.map((p) => Math.hypot(p.n - F.fl.ac.x[0], p.e - F.fl.ac.x[1]))); assert.ok(d < 110, 'the aircraft is on the path: ' + d); near(S.sel.alt, (c.hP + K.FIELD.elev) / FT, 6, 'height'); assert.equal(S.modes.lat, 'NAV'); near(S.alt, S.sel.alt, 60, 'starts there');
  const line = (S) => shape(draw('g1000_mfd', S), PK.magenta, (m, o) => o.k === 'stroke' && o.path[0].length > 20).length; assert.equal(line(S), 1); assert.equal(line(fly('c172s').S), 0);
});

// ── What is drawn ──
test('the rolling figures read the value', () => {
  for (const [v, n, step] of [[0, 5, 20], [20, 5, 20], [80, 5, 20], [100, 5, 20], [980, 5, 20], [1000, 5, 20], [1280, 5, 20], [10960, 5, 20], [35000, 5, 20], [7, 3, 1], [40, 3, 1], [95, 3, 1], [100, 3, 1], [109, 3, 1], [250, 3, 1]]) {
    const g = new Ink(); K.pkRoll(g, 200, 0, v, { px: 30, cw: 20, h: 40, lastH: 70, step, n }); g.texts = g.ops.filter((o) => o.k === 'text'); assert.equal(reading(g, 0, 0, 200), step > 1 && v < 100 ? String(v).padStart(2, '0') : String(v), 'value ' + v);
  }
  // between two values the wheels stand between two figures, the next one above
  const g = new Ink(); K.pkRoll(g, 200, 0, 95.5, { px: 30, cw: 20, h: 40, lastH: 70, n: 3 }); const y = (t) => g.ops.find((o) => o.t === t && o.x > 180).y; near(y('6'), -y('5') + 2.4, 0.1, 'half way'); assert.ok(y('6') < y('5'));
  const m = new Ink(); K.pkRoll(m, 200, 0, -40, { px: 30, cw: 20, h: 40, step: 20, n: 5 }); assert.ok(m.ops.some((o) => o.t === '−'), 'minus below sea level');
});
test('the main screens show the flight in figures', () => {
  for (const type of ['c172s', 'da42ng', 'da40d', 'trainer']) for (const id of type === 'trainer' ? ['tr_pfd', 'g1000_pfd'] : ['g1000_pfd']) {
    const F = fly(type, { t: 6, opt: { wind: K.SCENARIOS.head } }), S = { ...F.S, ias: 87, alt: 1240 }, g = draw(id, S), P = id === 'tr_pfd' ? [252, 4, 92, 498, 592] : [262, 166, 250, 764, 864];
    assert.equal(reading(g, P[0], P[1], P[2], 6), '87', id + ' speed'); assert.equal(reading(g, P[0], P[3], P[4], 6), '1240', id + ' altitude'); assert.ok(g.has(`${K.pkHdg(S.hdg)}°`), id + ' heading'); assert.ok(g.has(`${Math.round(S.qnh)}HPA`), 'QNH'); assert.ok(g.has(`${S.nav.dme.toFixed(1)}${id === 'tr_pfd' ? '' : 'NM'}`), 'DME');
    const v = g.texts.find((t) => t.t === (id === 'tr_pfd' ? String(Math.round(Math.abs(S.vs) / 50) * 50) : '−' + Math.round(Math.abs(S.vs) / 50) * 50)); assert.ok(v && v.y > P[0] + 10, id + ' sinking: figure below the middle'); const u = draw(id, { ...S, vs: 700 }).find('700'); assert.ok(u && u.y < P[0] - 20, id + ' climbing: above');
    assert.ok(g.has('G/S', { col: PK.green }) && g.has('LOC', { col: PK.green }), 'engaged modes in green');
  }
});
test('horizon, bank and pitch', () => {
  // the ground fills the picture below a line through the horizon: its edge, about the symbol
  const gnd = (pitch, roll, o = {}) => { const g = new Ink(); K.pkAttitude(g, 0, 0, 600, 400, 300, 200, 8, pitch, roll, { ladder: { min: 15, max: 13, w10: 50, w5: 30, w2: 15, px: 20 }, ...o }); const q = g.ops.filter((x) => x.k === 'fill' && x.box); return q[1].path[0]; };   // corners: left, right, …
  let [a, b] = gnd(5, 0); near(a[1], 240, 1e-6, 'nose up 5°: horizon 5 × 8 below the symbol'); near(b[1], 240, 1e-6, 'level'); [a, b] = gnd(-5, 0); near(a[1], 160, 1e-6, 'nose down');
  [a, b] = gnd(0, 30); assert.ok(b[1] < a[1], 'right bank: the horizon rises to the right'); near(Math.atan2(a[1] - b[1], b[0] - a[0]) * RAD, 30, 1e-6, 'by the bank');
  for (const p of [80, -80]) { [a, b] = gnd(p, 0); assert.ok(a[1] > 20 && a[1] < 380, 'sky and ground both in sight at ' + p); }
  // a figure of the ladder stands at its own pitch
  const g = new Ink(); K.pkAttitude(g, 0, 0, 600, 400, 300, 200, 8, 4, 0, { ladder: { min: 15, max: 13, w10: 50, w5: 30, w2: 15, px: 20 } }); const ten = g.ops.filter((o) => o.t === '10').map((o) => o.y).sort((x, y) => x - y); near(ten[0], 200 - 6 * 8, 1.5, 'the 10° line 6° above the symbol'); near(ten[3], 200 + 14 * 8, 1.5, 'the one below the horizon 14° under it');
  // bank: the light aircraft's scale turns under the fixed pointer; the trainer's and the needle horizon's pointer turns over the fixed scale; both ways the pointer stands at the bank
  for (const [turn, zero] of [['scale', -30], ['pointer', 0]]) { const q = new Ink(); K.pkBank(q, 0, 0, 100, 30, { turn, ptr: '#abcdef', col: '#fedcba', zero: 'full' }); const p = mid(q.ops.filter((o) => o.k === 'fill' && o.col === '#abcdef')[0].path), z = mid(q.ops.filter((o) => o.k === 'fill' && o.col === '#fedcba')[0].path); near(rot(0, 0, ...z), zero, 1e-6, turn + ': zero mark'); near(rot(0, 0, ...p), zero === 0 ? -30 : 0, 1e-6, turn + ': pointer'); }
  const S = fly('trainer').S, o = draw('ai', { ...S, roll: 20, pitch: 0 }).ops.filter((q) => q.k === 'fill' && q.col === PK.orange)[0]; near(rot(200, 200, ...mid(o.path)), -20, 0.5, 'needle horizon: the pointer stays at the sky');
});
test('the flight director shows where to fly', () => {
  const bar = (dp, dr, o) => { const g = new Ink(); K.pkFD(g, 0, 0, 8, dp, dr, { size: 100, ...o }); return g.ops.filter((q) => q.col === PK.magenta); };
  const v = bar(2, 0); near(v[0].path[0][0][1], -16, 1e-9, 'V-bar 2° up'); const r = bar(0, 15), end = (q) => q.path[0][1]; assert.ok(end(r[1])[1] > end(r[0])[1] + 20, 'to the right: the right wing of the V down');
  const [h, w] = bar(-3, 10, { style: 'bars', len: 90 }); assert.ok(h.path[0][0][1] === 24 && w.path[0][0][0] > 10, 'cross bars: down and right');
  const F = fly('trainer', { t: 1 }), S = F.S; assert.ok(S.fd.on); near(S.fd.pitch, S.pitch, 2.5, 'on the path'); F.fl.ac.setParked(0, 0, 0); assert.equal(F.see().fd.on, false, 'off on the ground'); const P = fly('da40d', { opt: { dtl: 150, pilot: 'man' } }); assert.ok(P.S.fd.roll < -1, 'right of the centre line: fly left');
});
test('compass cards', () => {
  for (const hdg of [2, 90, 209.4, 355]) {
    const S = { ...fly('trainer').S, hdg }, rose = new Ink(); K.pkRose(rose, 200, 200, 176, hdg, { px: 38 }); const N = rose.ops.find((t) => t.t === 'N'), E = rose.ops.find((t) => t.t === 'E'); near(w180(rot(200, 200, N.x, N.y) + hdg), 0, 1, 'N'); near(w180(rot(200, 200, E.x, E.y) + hdg - 90), 0, 1, 'E');
    // the magnetic compass is read from behind: higher headings to the left
    const q = draw('compass', S).texts.map((t) => ({ h: 'NESW'.includes(t.t) ? 'NESW'.indexOf(t.t) * 90 : +t.t * 10, x: t.x })); assert.ok(q.length > 1); for (const t of q) near(t.x, 160 - w180(t.h - hdg) * 320 / 74, 0.5, 'compass figure ' + t.h);
  }
  assert.equal(K.pkHdg(0.2), '360'); assert.equal(K.pkHdg(359.6), '360'); assert.equal(K.pkHdg(9.4), '009');
});
test('needle instruments point at their figures', () => {
  const tipOf = (g, len) => g.ops.filter((o) => o.k === 'fill' && o.col === PK.white && o.path.length === 1).map((o) => o.path[0].reduce((a, p) => (Math.hypot(p[0] - 200, p[1] - 200) > Math.hypot(a[0] - 200, a[1] - 200) ? p : a), [200, 200])).filter((p) => Math.abs(Math.hypot(p[0] - 200, p[1] - 200) - len) < 4);
  for (const type of ['c172s', 'da42ng', 'trainer']) { const S = fly(type).S; for (const v of [80, 120, 160]) { const g = draw('asi', { ...S, ias: v }), t = g.find(String(v)), p = tipOf(g, 160).pop(); near(w180(rot(200, 200, t.x, t.y) - rot(200, 200, ...p)), 0, 1, `${type} at ${v} kt`); } }
  // 3,250 ft: hundreds 90°, thousands 117°, ten thousands 11.7°
  const g = draw('altm', { ...fly('c172s').S, alt: 3250 }), hands = g.ops.filter((o) => o.k === 'fill' && o.col === PK.white && o.path[0].length === 5 || o.k === 'fill' && o.col === PK.white && o.path[0].length === 7).map((o) => o.path[0]), far = hands.map((h) => h.reduce((a, p) => (Math.hypot(p[0] - 200, p[1] - 200) > Math.hypot(a[0] - 200, a[1] - 200) ? p : a), [200, 200]));
  assert.ok(far.some((p) => Math.abs(rot(200, 200, ...p) - 117) < 0.5 && Math.hypot(p[0] - 200, p[1] - 200) < 110), 'the short hand'); assert.ok(far.some((p) => Math.abs(rot(200, 200, ...p) - 90) < 0.5 && Math.hypot(p[0] - 200, p[1] - 200) > 150), 'the long hand');
  const tri = g.ops.find((o) => o.k === 'fill' && o.col === PK.white && o.path[0].length === 3); near(rot(200, 200, ...mid(tri.path)), 11.7, 0.5, 'the triangle');
});
test('flap and gear indicators show where the parts are, not where the levers stand', () => {
  // lamps: one in a detent, both ends of the way while the flaps run. gnFlapLit lights those of the DA42 (parts of its model), da40_flap draws the DA40's
  for (const type of ['da42ng', 'da40_180']) {
    const s = fly(type).S, D = s.cfg.flaps, lit = (cfg) => K.gnFlapLit({ ...s.cfg, ...cfg }), on = (cfg) => { const g = draw('da40_flap', { ...s, cfg: { ...s.cfg, ...cfg } }); return D.map((d) => { const t = g.find(d.name); return g.ops.some((o) => o.k === 'fill' && ['#f6f8ff', '#38ff6a'].includes(o.col) && o.al === 1 && o.path[0].round && o.path[0].round.r > 9 && Math.abs(mid(o.path)[1] - t.y) < 3); }); };
    for (let i = 0; i < 3; i++) { const cfg = { flapMoving: false, flapDeg: D[i].deg }; assert.deepEqual(lit(cfg), [i], `${type} ${D[i].name}`); assert.deepEqual(on(cfg), [0, 1, 2].map((k) => k === i), `${type} ${D[i].name}`); }
    const run = { flapMoving: true, flapDeg: (D[1].deg + D[2].deg) / 2 }; assert.deepEqual(lit(run), [1, 2], type + ' running'); assert.deepEqual(on(run), [false, true, true], type + ' running');
  }
  const T = fly('trainer'), st = () => { const g = draw('tr_eng', T.see()); return [g.texts.filter((t) => t.t === 'DN').length, g.texts.filter((t) => t.t === 'UP' && t.y > 680 && t.x < 200).length]; }, ac = T.fl.ac; assert.deepEqual(st(), [3, 0]); ac.gearPos = 0.5; ac.cmd.gear = 0; if (T.fl.lever) T.fl.lever.gear = 0; assert.deepEqual(st(), [0, 0]); ac.gearPos = 0; assert.deepEqual(st(), [0, 3]);
});
// the pilot's levers (23-levers.js, Flight.setGear and setFlap): from the hand to the lamp
test('the levers move the legs and the flaps, and the indicators follow them', { skip: !K.Flight.prototype.setGear && 'no levers in this tree' }, () => {
  const F = fly('da42ng', { t: 1, opt: { pilot: 'man' } }), L = K.AC.levers, lamps = () => { const C = F.see().cfg; return [C.gearDown ? 3 : 0, !C.gearDown && !C.gearUp]; };   // three green, one red [LT2 §2.13]: the lamps are parts of the model, 84-cockpit-da42.js
  assert.deepEqual(lamps(), [3, false]); F.fl.setGear(0); F.run(1); assert.deepEqual(lamps(), [0, true], 'on the way up'); F.run(L.gear.t); assert.deepEqual(lamps(), [0, false], 'up'); assert.ok(F.S.warn.includes('GEAR'), 'landing flaps with the gear up');
  F.fl.setGear(1); F.run(1); assert.deepEqual(lamps(), [0, true], 'on the way down'); F.run(L.gear.t); assert.deepEqual(lamps(), [3, false]); assert.ok(!F.S.warn.includes('GEAR'));
  F.fl.setFlap(0); F.run(1); assert.ok(F.S.cfg.flapMoving && F.S.cfg.flapDeg < 42 && F.S.cfg.flapDeg > 0); const v = F.S.spd.vs; F.run(12); assert.deepEqual([F.S.cfg.flapDeg, F.S.cfg.label, F.S.cfg.flapMoving, F.S.spd.vfe], [0, L.flaps[0].label, false, null]); assert.ok(F.S.spd.vs > v, 'clean, it stalls at a higher speed');
  F.fl.ac.x[3] *= 1.6; F.fl.ac.x[4] *= 1.6; F.fl.ac.updateAir(0); F.fl.setFlap(L.land); F.run(0.1); assert.ok(F.see().warn.includes('VFE'), 'too fast for the flaps'); assert.ok(draw('g1000_pfd', F.S).has('FLAP SPEED'));
});
test('the map lies as the aerodrome does', () => {
  // heading up on final to 21R: the runway ahead, near the vertical; the other runway to its side
  const F = fly('c172s', { t: 1 }), S = F.S, P = (() => { let q; const g = new Ink(); q = K.pkMap(g, S, 500, 500, 60, S.map.psi, {}); return (E) => q(E.thr[1], E.thr[0]); })(), t = P(K.RWY_END['21R']), far = P(K.RWY_END['03L']); near(t[1], 500 - 60 * S.nav.dist, 2, 'the threshold ahead by its distance'); near(t[0], 500, 3, 'on the nose'); assert.ok(far[1] < t[1] - 50, 'the far end beyond');
  const E = K.RWY_END['21L'], l = P(E); assert.ok(l[0] < t[0], '21L on the left of 21R when landing'); const g = draw('g1000_mfd', S); assert.ok(g.has('21R') && g.has(`${S.map.rng}NM`) && g.has(K.DVOR.ident)); assert.ok(K.PN_RANGES.includes(S.map.rng) && S.map.rng > S.nav.dist);
  const hex = shape(g, PK.green, (m, o) => o.k === 'stroke' && o.path[0].length === 6), B = g.find(K.DVOR.ident); assert.equal(hex.length, 1, 'the DVOR has its sign'); assert.ok(Math.hypot(mid(hex[0].path)[0] - B.x, mid(hex[0].path)[1] - B.y) < 50, 'and its name beside it');
  // the range follows in, with no hunting between two scales
  const seen = []; for (let i = 0; i < 9; i++) { F.run(10); if (seen[seen.length - 1] !== S.map.rng) seen.push(S.map.rng); } assert.ok(seen.every((r, i) => !i || r < seen[i - 1]), 'ranges ' + seen);
});
test('the engine strip has the figures of the type, both engines of a twin', () => {
  for (const type of LIGHT) { const S = fly(type, { t: 1 }).S, g = draw('g1000_mfd', S); for (const G of S.gauges) assert.ok(g.texts.some((t) => t.x < 178 && t.t.startsWith(G.label)), `${type} ${G.label}`); if (type.startsWith('da42')) assert.equal(g.texts.filter((t) => t.x < 178 && t.t === (Math.round(S.eng[0].rpm / 10) * 10).toString()).length, 2); }
  const G = { lo: 0, hi: 100, bands: [[0, 60, 'g'], [60, 80, 'y'], [80, 100, 'r']] }; for (const [v, c] of [[50, PK.white], [70, PK.yellow], [80, PK.yellow], [90, PK.red], [100, PK.red]]) { const g = new Ink(); K.pkArcGauge(g, 0, 0, 100, -120, 120, G, v, { digits: String(v) }); assert.equal(g.ops.pop().col, c); const p = g.ops.filter((o) => o.k === 'fill').pop().path[0]; near(rot(0, 0, ...p[3]), -120 + 2.4 * v, 0.5, 'pointer'); }
});

// ── The ATR 72-600 ──
test('ATR: the red band of the speed tape starts at the limit in force and ends at the stall speed; the flags stand at their speeds', () => {
  const F = fly('atr72_600'), S = F.S, L = K.AC.levers, at = (S, v) => 363 - (v - S.ias) * 5.4, edge = (S) => Math.max(...draw('t_pfd', S).ops.filter((o) => o.k === 'fill' && o.col === '#000' && o.box && Math.abs(o.box[0] - 139) < 1 && Math.abs(o.box[2] - 13) < 1).map((o) => o.box[1] + o.box[3]));
  for (const [cfg, v] of [[{ gearUp: false }, Math.min(L.flaps[L.land].vfe, S.spd.vle)], [{ gearUp: true }, L.flaps[L.land].vfe]]) near(edge({ ...S, ias: v - 20, cfg: { ...S.cfg, ...cfg } }), at({ ias: v - 20 }, v), 1, 'landing flaps ' + v);
  assert.deepEqual([S.spd.vfe, S.spd.vle, S.spd.vmo], [150, 185, 250], '01-atr72-600.md'); const clean = { ...S.spd, vfe: null }; near(edge({ ...S, ias: 170, spd: clean, cfg: { ...S.cfg, gearUp: false } }), at({ ias: 170 }, 185), 1, 'the gear is down'); near(edge({ ...S, ias: 235, spd: clean, cfg: { ...S.cfg, gearUp: true } }), at({ ias: 235 }, 250), 1, 'clean');
  const g = draw('t_pfd', S), ref = g.find('REF'); near(ref.y, at(S, S.spd.ref), 1, 'REF'); for (const b of S.spd.bugs) { const t = draw('t_pfd', { ...S, ias: b.v + 12 }).find('HB' + b.k); near(t.y, 363 + 12 * 5.4, 1, 'flaps ' + b.k); }
  assert.equal(reading(draw('t_pfd', { ...S, ias: 112, alt: 1240 }), 363, 0, 116, 6), '112'); assert.equal(reading(draw('t_pfd', { ...S, ias: 112, alt: 1240 }), 363, 625, 762, 6), '1240'); assert.equal(reading(draw('t_stby', { ...S, ias: 112, alt: 1240 }), 236, 0, 90, 6), '112');
  assert.equal(draw('t_pfd', { ...S, ias: 151, warn: ['VFE'] }).texts.filter((t) => t.x < 116 && Math.abs(t.y - 363) < 6).every((t) => t.col === PK.red), true, 'the figure turns red past a limit');
});
test('ATR: the mode row says what flies, and marks with SIM what the real one cannot do: hold the speed with the engines and land itself', () => {
  const row = (S) => draw('t_pfd', S).texts.filter((t) => t.y < 112 && t.x > 170 && t.x < 600).map((t) => t.t), tags = (S) => row(S).filter((t) => t === 'SIM').length;
  const A = fly('atr72_600', { t: 8 }).S; assert.deepEqual([A.modes.thr, A.modes.lat, A.modes.vert, A.modes.latArm, A.modes.vertArm], ['SPD', 'LOC', 'G/S', 'ROLLOUT', 'FLARE']); for (const m of ['SPD', 'LOC', 'GS', 'ROLLOUT', 'FLARE', 'AP', 'YD', 'FD']) assert.ok(row(A).includes(m), m); assert.equal(tags(A), 3); assert.ok(!row(A).some((t) => /CAT|LAND|DUAL/.test(t)));
  const H = fly('atr72_600', { t: 1, opt: { pilot: 'man', assist: false, autoThr: false } }).S; assert.deepEqual(row(H).sort(), ['FD', 'GS', 'LOC']); const P = fly('atr72_600', { t: 1, opt: { pilot: 'man', assist: true, autoThr: true } }).S; assert.ok(row(P).includes('ASSIST') && !row(P).includes('AP')); assert.equal(tags(P), 2);
  const E = (S) => draw('t_ewd', S); assert.ok(E(A).has('A/THR') && E(A).has('AUTOLAND') && E(A).texts.filter((t) => t.t === 'SIM').length === 2); assert.ok(!E(H).has('A/THR') && !E(H).has('AUTOLAND') && !E(H).has('SIM'));
  // the bars on the guidance panel: only what engages
  const lit = (S) => { const g = draw('t_fgcp', S), on = g.ops.filter((o) => o.col === '#2dff56'); return on.map((o) => { const [x, y] = mid(o.path); return g.texts.filter((t) => Math.abs(t.x - x) < 3 && t.y > y && t.y < y + 80).map((t) => t.t)[0]; }).sort(); };
  assert.deepEqual(lit(A), ['AP', 'APP', 'YD']); assert.deepEqual(lit(H), ['APP']); assert.deepEqual(lit(fly('atr72_600', { t: 1, end: '03R', opt: { pilot: 'man' } }).S), ['NAV', 'VNAV'], 'the RNP approach');
});
// ── Which way things move ── the same picture drawn for a plus and for a minus value of one figure: whatever stands elsewhere in the two must have moved
// the right way. Needles and pointers: V/S and the speed trend up for a climb and a gain, the glide path pointer down when the aircraft is above the path,
// the localizer's to the left when it is right of the centre line, the ball to the right. label: figures of the speed and height scales on that screen
const WAY = { tr_pfd: ['trainer', '120', '1400'], tr_stby: ['trainer'], g1000_pfd: ['c172s', '120', '1400'], ai: ['c172s'], a_pfd: ['a320ceo', '120', '015'], a_isis: ['a320ceo', '120', '1500'], b_pfd: ['b737_800', '120', '400'], b_stby: ['b737_800', '120', '1400'], t_pfd: ['atr72_600', '120', '1400'], t_stby: ['atr72_600', '120', '1400'] };
const flat = (id) => ({ ...fly(WAY[id][0], { t: 2 }).S, ias: 120, alt: 1500, vs: 0, pitch: 0, roll: 0, iasTrend: 0, slip: 0 });
test('needles and pointers move the right way for a plus and for a minus, in every family', () => {
  const at = (o) => (o.k === 'text' ? [o.x, o.y] : mid(o.path)), nav = (k) => (S, v) => ({ ...S, nav: { ...S.nav, [k]: v } }), put = (k, f) => (S, v) => ({ ...S, [k]: v * f });
  const T = [['vs', put('vs', 600), 0, -1], ['trend', put('iasTrend', 9), 0, -1], ['gs', nav('gs'), 0, 1], ['loc', nav('loc'), -1, 0], ['slip', put('slip', 0.5), 1, 0]];
  for (const id of ['tr_pfd', 'g1000_pfd', 'a_pfd', 'b_pfd', 't_pfd']) for (const [name, set, dx, dy] of T) {
    const S = flat(id), P = draw(id, set(S, 1)).ops, O = draw(id, set(S, 0)).ops, M = draw(id, set(S, -1)).ops; assert.equal(P.length, M.length, id + ' ' + name); assert.notDeepEqual(P.map(at), O.map(at));
    const go = P.map((o, i) => [at(o), at(M[i])]).map(([p, m]) => [p[0] - m[0], p[1] - m[1]]).filter(([x, y]) => Math.hypot(x, y) > 1); assert.ok(go.length > 0, `${id}: nothing moves with ${name}`);
    for (const [x, y] of go) { assert.ok(dx ? x * dx > 5 : Math.abs(x) < 2, `${id} ${name}: ${x} to the right`); assert.ok(dy ? y * dy > 5 : Math.abs(y) < 2, `${id} ${name}: ${y} down`); }
  }
});
test('speed and height scales run down as the figure grows; the horizon sinks with the nose up and turns against the bank, in every family', () => {
  for (const [id, [, v, h]] of Object.entries(WAY)) {
    const S = flat(id), y = (s, t) => { const l = draw(id, { ...S, ...s }).texts.filter((o) => o.t === t); assert.ok(l.length > 0, `${id}: no ${t}`); return l; };
    for (const [k, t, a, b] of [['ias', v, 118, 122], ['alt', h, 1480, 1520]]) if (t) { const d = y({ [k]: b }, t)[0].y - y({ [k]: a }, t)[0].y; assert.ok(d > 5 && d < 40, `${id} ${k}: ${d}`); }
    // the 10° bars of the ladder, the lower pair drawn first
    assert.ok(y({ pitch: 2 }, '10')[0].y > y({ pitch: -2 }, '10')[0].y + 10, id + ' pitch'); for (const roll of [20, -20]) near(y({ roll }, '10')[0].a * RAD, -roll, 1e-6, id + ' bank to the right turns the horizon to the left');
  }
});
test('the REF flag stands at Vref, which is not the speed the approach is flown at', () => {
  for (const [id, type, cy] of [['tr_pfd', 'trainer', 252], ['g1000_pfd', 'c172s', 262], ['g1000_pfd', 'da42_tae125', 262]]) { const S = fly(type).S, ref = draw(id, { ...S, ias: S.spd.ref }).find('REF'); assert.ok(S.spd.app > S.spd.ref + 2); near(ref.y, cy, 1, type); assert.equal(ref.col, PK.green); }
});
// ── The mode line says what the sim does ──
// the words over the picture of each family's display; away: the Autopilot down to about 350 ft, then the pilot pulls up with full power
const PFD = { trainer: 'tr_pfd', c172s: 'g1000_pfd', da42ng: 'g1000_pfd', a320ceo: 'a_pfd', a330_300: 'a_pfd', b737_800: 'b_pfd', atr72_600: 't_pfd' }, said = (id, S) => draw(PFD[id], S).texts.filter((t) => t.y < 112).map((t) => t.t);
const away = (id, how) => { const F = fly(id, { opt: { dist: 2200 } }); while (F.fl.ac.air.hWheel > 350 * FT) F.run(0.25); F.fl.setPilot('man'); Object.assign(F.fl.opts, how); for (let i = 0; i < 80 && !(F.fl.leaving && F.S.vs > 300); i++) { Object.assign(F.fl.input, { y: F.fl.ac.air.theta < 9 * DEG ? 0.5 : 0, thr: 1 }); F.run(0.25); } assert.ok(F.fl.leaving && F.S.vs > 300, id + ' is on its way up'); return F; };
test('a go-around: no approach mode stays lit, each family has its own words for it', () => {
  const words = { trainer: ['GA', 'GA'], c172s: ['GA', 'GA'], da42ng: ['GA', 'GA'], a320ceo: ['GA TRK', 'SRS'], a330_300: ['GA TRK', 'SRS'], b737_800: ['TO/GA'], atr72_600: ['GA', 'GA'] };
  for (const id of Object.keys(PFD)) for (const how of [{ assist: true, autoThr: true }, { assist: false, autoThr: false }]) {
    const F = away(id, how), S = F.S, t = said(id, S), n = id + JSON.stringify(how); assert.deepEqual(t.filter((x) => /^(GA|GA TRK|SRS|TO\/GA)$/.test(x)).sort(), words[id], n); assert.deepEqual([S.modes.latArm, S.modes.vertArm], ['', ''], n);
    for (const x of ['G/S', 'GS', 'LOC', 'VOR/LOC', 'LAND', 'FLARE', 'CAT 1', 'ROLLOUT', 'ROLL OUT']) assert.ok(!t.includes(x), `${n} still says ${x}`); assert.equal(t.includes('MAN') && t.includes('TOGA'), S.kind === 'jet' && id !== 'b737_800' && !how.autoThr, n + ' MAN TOGA');
    F.run(1.5); const Z = F.S; assert.ok(!F.fl.leaving || Z.ias < Z.spd.app - 5 || Z.fd.pitch > Z.pitch - 1.5, `${n}: the pitch bar asks for a lower nose, ${Z.fd.pitch} under ${Z.pitch}`);
  }
});
test('the thrust mode reads RETARD, THR IDLE, from the height where the throttle is closed, and SPD down to it', () => {
  for (const [id, ap] of [['trainer', true], ['a320ceo', true], ['b737_800', true], ['atr72_600', true], ['trainer', false], ['b737_800', false]]) {
    const F = fly(id, { opt: { dist: 900 } }), law = CARDS[id].afcs?.laws?.v ?? CARDS[id].afcs?.laws; if (!ap) F.fl.setPilot('man'); let last = null;
    while (F.S.modes.thr === 'SPD') { last = F.fl.ac.air.hWheel; F.run(1 / 60); } assert.equal(F.S.modes.thr, 'RETARD'); near(last, ap ? (law ? K.AC.afcs.retard.h : F.fl.ap.hFlare) : 6, 0.1, `${id} ${ap}`); const u = F.fl.ac.cmd.thr; F.run(0.25); assert.ok(F.fl.ac.cmd.thr < u || u === 0, id + ' closes the throttle');
  }
  assert.deepEqual([fly('trainer', { opt: { pilot: 'man', assist: false } }).S.modes.at], [false], 'no autothrottle in DIRECT');
});
test('ROLLOUT stands on the mode line only while something steers: not in DIRECT, and with ASSIST until the aircraft has stopped', () => {
  for (const id of Object.keys(PFD)) for (const assist of [true, false]) {
    const F = fly(id, { opt: { dist: 700 } }); while (!F.fl.ac.air.onGround) F.run(0.25); F.fl.setPilot('man'); Object.assign(F.fl.opts, { assist, autoThr: false }); F.fl.input.thr = 0; F.run(1); const on = (S) => said(id, S).some((t) => /^ROLL ?OUT$/.test(t)); assert.equal(on(F.S), assist, `${id} ${assist}`); assert.equal(F.S.gnd, true);
    F.fl.input.brake = 1; for (let i = 0; i < 300 && F.S.gs > 3; i++) F.run(0.25); assert.ok(F.S.gs <= 3 && !on(F.S), id + ' has stopped');
  }
});
test('a landing by hand keeps its glide path mode to the ground: past the origin of the path the pointer goes, but no V/S comes up', () => {
  for (const [end, vert] of [['21R', 'G/S'], ['03R', 'VPATH']]) for (const id of Object.keys(PFD)) {
    const F = fly(id, { end, opt: { dist: 700 } }); while (F.S.nav.gs !== null) F.run(1 / 60); F.fl.setPilot('man'); F.run(1 / 60); const S = F.S, n = `${id} ${end}`; assert.ok(!S.gnd && S.ra < 25 && S.nav.gs === null, `${n}: ${S.ra} ft`);
    assert.equal(S.modes.vert, vert, n); assert.ok(!said(id, S).some((t) => /^(V\/S|VS)$/.test(t)), n);
  }
});
test('ATR: HDG and MAG stay clear of the rose at every heading', () => {
  const S = fly('atr72_600', { t: 1, opt: { wind: K.SCENARIOS.xr } }).S;
  for (let hdg = 0; hdg < 360; hdg += 1.5) { const T = draw('t_nd', { ...S, hdg }).texts.filter((t) => t.y < 160); for (const w of ['HDG', 'MAG']) { const a = T.find((t) => t.t === w); for (const b of T) assert.ok(b === a || b.x1 < a.x0 || b.x0 > a.x1 || Math.abs(a.y - b.y) > 0.37 * (a.px + b.px), `${hdg}: ${b.t} over ${w}`); } }
});
test('the speed trend arrow ends at the speed in 10 s on the airliners, in 6 s on the light aircraft and the trainer', () => {
  const tip = (id, k, n) => { const S = { ...fly(id).S, ias: 140, iasTrend: 12 }, g = draw(PFD[id], S), z = draw(PFD[id], { ...S, iasTrend: 0 }), was = new Set(z.ops.map((o) => JSON.stringify(o.path || o.t))), new_ = g.ops.filter((o) => o.path && !was.has(JSON.stringify(o.path))); assert.ok(new_.length > 0); near((n - Math.min(...new_.flatMap((o) => o.path.flat().map((p) => p[1])))) / k, ['trainer', 'c172s'].includes(id) ? 12 : 20, 0.6, id); };
  tip('trainer', 4.1, 252); tip('c172s', 5.2, 262); tip('a320ceo', K.ABP.vk, K.ABP.y); tip('b737_800', 4.4, 384); tip('atr72_600', 5.4, 363);
});
test('ATR: torque, its bug and its colours; flaps and trim on the engine display', () => {
  const F = fly('atr72_600'), S = F.S, draws = (e, o = {}) => draw('t_ewd', { ...S, ...o, eng: [{ ...S.eng[0], ...e }, S.eng[1]] }), angle = (v) => -135 + 2 * v;   // 0 to 120 % over 240°
  assert.equal(S.set.mode, 'TO'); assert.ok(draws({}).has('TO')); for (const [v, col] of [[45, PK.green], [100, PK.green], [103, PK.amber], [110, PK.red]]) { const g = draws({ trq: v }); assert.equal(g.texts.find((t) => t.t === v.toFixed(1) && t.x < 384).col, col, 'torque ' + v); const p = g.ops.filter((o) => o.k === 'fill' && o.path[0].length === 5 && Math.hypot(mid(o.path)[0] - 146, mid(o.path)[1] - 92) < 45).pop().path[0], tip = p.reduce((a, q) => (Math.hypot(q[0] - 146, q[1] - 92) > Math.hypot(a[0] - 146, a[1] - 92) ? q : a), [146, 92]); near(w180(rot(146, 92, ...tip) - angle(v)), 0, 1, 'needle at ' + v); }
  const bug = shape(draws({}), PK.cyan, ([x, y], o) => o.k === 'fill' && Math.hypot(x - 146, y - 92) < 100).pop(); near(w180(rot(146, 92, ...bug.path[0][0]) - angle(90)), 0, 0.5, 'the bug at 90 %, normal take-off');
  // the flap pointer is where the flaps are, white while they run; the cyan mark where the lever sends them
  const flap = (cfg) => { const g = draws({}, { cfg: { ...S.cfg, ...cfg } }), l = g.ops.filter((o) => o.k === 'stroke' && o.lw === 8 && Math.hypot(o.path[0][0][0] - 86, o.path[0][0][1] - 780) < 1).pop(), m = g.ops.filter((o) => o.k === 'fill' && o.col === PK.cyan && o.path[0].length === 3 && mid(o.path)[1] > 760).pop(); return [rot(86, 780, ...l.path[0][1]) - 90, l.col, rot(86, 780, ...m.path[0][0]) - 90]; };
  for (const [cfg, deg, col, to] of [[{ flap: 0, flapDeg: 0, flapMoving: false }, 0, PK.green, 0], [{ flap: 2, flapDeg: 21, flapMoving: true }, 21, PK.white, 30], [{ flap: 1, flapDeg: 15, flapMoving: false }, 15, PK.green, 15]]) { const [a, c, b] = flap(cfg); near(a, deg * 1.5, 0.5, 'flaps ' + deg); assert.equal(c, col); near(b, to * 1.5, 0.5, 'lever ' + to); }
  const y = (trim) => mid(draws({}, { trim }).ops.filter((o) => o.k === 'fill' && o.col === PK.green && o.path[0].length === 3).pop().path)[1]; assert.ok(y(3) < y(0) && y(0) < y(-3), 'nose up is up');
});
test('ATR: lamps and pages follow the legs, the flaps, the brakes and the engines', () => {
  const F = fly('atr72_600', { t: 1, opt: { pilot: 'man', config: 'clean', dist: 8000 } }), gear = () => { const g = draw('t_gear', F.S); return [g.ops.filter((o) => o.k === 'fill' && o.col === '#27ff52').length, g.texts.filter((t) => t.t === 'UNLK' && t.col === '#ff3a2a').length]; }, use = () => draw('t_sys', F.S).texts.filter((t) => ['FLAPS', 'STEER', 'LDG GEAR', 'BRAKES'].includes(t.t) && t.col === PK.white).map((t) => t.t);
  assert.deepEqual([gear(), use()], [[0, 0], []], 'gear up, flaps in a detent'); F.fl.setGear(1); F.run(2); assert.deepEqual([gear(), use()], [[0, 3], ['LDG GEAR']], 'legs on the way'); assert.ok(draw('t_ewd', F.S).has('LDG GEAR MVT')); F.fl.setFlap(2); F.run(1); assert.deepEqual(use(), ['FLAPS', 'LDG GEAR']); F.run(K.AC.levers.gear.t + 2); assert.deepEqual([gear(), use()], [[3, 0], []], 'down and locked, flaps in place');
  const G = fly('atr72_600'); G.fl.ac.setParked(0, 0, 209 * DEG); G.fl.ac.brake = 1; const S = G.see(); assert.deepEqual(draw('t_sys', S).texts.filter((t) => ['FLAPS', 'STEER', 'LDG GEAR', 'BRAKES'].includes(t.t) && t.col === PK.white).map((t) => t.t), ['STEER', 'BRAKES'], 'on the runway');
  // an engine that stands feeds nothing
  const off = draw('t_sys', { ...S, eng: S.eng.map((e) => ({ ...e, ng: 0, np: 0 })) }), run = draw('t_sys', fly('atr72_600').S); assert.ok(off.find('DC GEN 1').col === PK.amber && off.has('0 V') && run.find('DC GEN 1').col === PK.green && run.texts.filter((t) => t.t === '28 V').length === 2 && run.texts.filter((t) => t.t === '3000').length === 2);
  // red for what must be answered at once, amber for the rest, each only its own lamp, and flashing
  const lamps = (warn, t = 0.1) => { const g = draw('t_warn', { ...S, t, warn }); return ['#ff2418', '#ff9c00'].map((c) => g.ops.some((o) => o.col === c)); }; for (const w of ['STALL', 'GEAR', 'VFE', 'VLE', 'VLO', 'VMO']) { assert.deepEqual(lamps([w]), [true, false], w); assert.deepEqual(lamps([w], 0.5), [false, false], 'dark in between'); } for (const w of ['SINK', 'GS', 'BANK']) assert.deepEqual(lamps([w]), [false, true], w); assert.deepEqual(lamps([]), [false, false]);
  assert.equal(S.sel.elev, K.FIELD.elev / FT); assert.ok(draw('t_press', S).texts.some((t) => t.t === String(Math.round(S.sel.elev / 10) * 10).padStart(4, '0')), 'landing elevation'); for (const type of TYPES) if (type !== 'atr72_600') assert.equal(fly(type).S.set, undefined, 'only this type has a power setting on show');
});

// ── Every screen, every type, every state ──
const STATES = {
  approach: (F) => F.run(1), parked: (F) => { F.fl.ac.setParked(0, 0, 209 * DEG); return F.see(); }, crashed: (F) => { F.fl.crashed = true; return F.see(); }, 'bank −60°': (F) => pose(F, -60, 8).see(), inverted: (F) => pose(F, 175, -35).see(), 'nose up 85°': (F) => pose(F, 10, 85).see(),
  'gear up, flaps running': (F) => { const a = F.fl.ac; a.gearPos = 0; a.cmd.gear = 0; if (F.fl.lever) F.fl.lever.gear = 0; a.flaps = 0.3; a.cmd.flaps = 0; return F.see(); }, night: (F) => { F.O.night = 1; F.O.bright = 0.2; return F.see(); }, 'by hand': (F) => { F.fl.setPilot('man'); F.fl.input = { x: -0.7, y: 0.5, rud: 0.6, thr: 1, brake: 0, trim: 0.5 }; F.fl.opts.assist = false; return F.run(1.5); },
  'high and far': (F) => { const x = F.fl.ac.x; x[0] += 60000; x[2] = -11000; x[3] = 130; F.fl.ac.updateAir(0); return F.see(); }, 'every warning': (F) => { F.see(); return { ...F.S, warn: ['STALL', 'SINK', 'GS', 'GEAR', 'VFE', 'VLE', 'VLO', 'VNE', 'VMO', 'BANK'] }; }, 'below the sea': (F) => ({ ...F.S, alt: -240, ias: 3, vs: 9000 }),
};
test('every screen draws every type in every state: finite figures, colours a canvas knows, save and restore in pairs, nothing written over the edge', () => {
  for (const type of TYPES) for (const [st, set] of Object.entries(STATES)) {
    const F = fly(type, { o: { date: NOW } }), S = set(F); (function walk(v, p) { if (typeof v === 'number') assert.ok(Number.isFinite(v), `${type}, ${st}: ${p} is ${v}`); else if (v && typeof v === 'object') for (const k in v) walk(v[k], p + '.' + k); })(S, 'S');
    for (const id in PANELS) { const P = PANELS[id]; let g; try { g = draw(id, S); draw(id, S, {}); } catch (e) { assert.fail(`${id}, ${type}, ${st}: ${e.message}`); } assert.ok(g.ops.length > 3, id); for (const t of g.texts) if (!t.clips && Math.abs(t.a) < 1e-6) assert.ok(t.x0 > -2 && t.x1 < P.w + 2 && t.y > 3 && t.y < P.h - 3, `${id}, ${type}, ${st}: "${t.t}" at ${t.x0.toFixed(0)}…${t.x1.toFixed(0)}, ${t.y.toFixed(0)} of ${P.w} × ${P.h}`); }
  }
});
test('nothing on a screen names a maker', () => { for (const id in PANELS) for (const t of draw(id, fly('c172s').S).texts) assert.ok(!/garmin|g1000|bendix|king|honeywell|collins|thales|cessna|diamond|lycoming|austro/i.test(t.t), `${id}: ${t.t}`); });
test('brightness, still layers and the registry', () => {
  const S = fly('trainer').S, veil = (id, s) => { const q = draw(id, s).ops.pop(); return q.k === 'fill' && /^rgba\(0,0,0/.test(q.col) ? +/([\d.]+)\)$/.exec(q.col)[1] : 0; }; assert.equal(fly('trainer', { o: { night: 1 } }).S.bright, 1, 'the material dims, not the picture'); assert.equal(fly('trainer', { o: { bright: 0.38 } }).S.bright, 0.38); assert.equal(veil('tr_pfd', S), 0); assert.equal(veil('tr_pfd', { ...S, bright: 0.38 }), 0.62); for (const id of ['asi', 'ai', 'altm', 'compass', 'da40_flap']) assert.equal(veil(id, { ...S, bright: 0.38 }), 0, 'lit by the room: ' + id);
  for (const id in PANELS) { const P = PANELS[id]; assert.ok(/^[a-z0-9_]+$/.test(id) && P.w > 0 && P.h > 0 && P.hz >= 4 && P.hz <= 30 && typeof P.draw === 'function', id); }
  // a layer that stands still is painted once, and again when what it shows or its scale changes
  const g = new Ink(); let n = 0, k = 1; g.getTransform = () => ({ a: k, b: 0 }); g.drawImage = () => {}; globalThis.OffscreenCanvas = class { constructor(w, h) { this.width = w; this.height = h; } getContext() { return new Ink(); } };
  try { const mem = {}, go = (sig) => K.pkStill(g, mem, 'a', 0, 0, 10, 10, () => n++, sig); go('x'); go('x'); assert.equal(n, 1); go('y'); assert.equal(n, 2); k = 2; go('y'); assert.equal(n, 3); go('y'); assert.equal(n, 3); } finally { delete globalThis.OffscreenCanvas; }
  // a pointer's lag: starts at the value, follows, takes the short way round, starts again when the clock goes back
  const m = {}; assert.equal(K.pkEase(m, 'h', 350, 1, 0, true), 350); const v = K.pkEase(m, 'h', 10, 1, 1, true); near(v, 350 + 20 * (1 - Math.exp(-1)), 1e-9, 'through north'); assert.equal(K.pkEase(m, 'h', 100, 1, 0.5, true), 100);
});

// ── The Airbus flight deck (83-panel-airbus.js) and its part of the state (S.bus, S.stick) ──
const BUS = TYPES.filter((t) => CARDS[t].speeds.approach_rule?.v?.kind === 'airbus' || CARDS[t].speeds.approach_rule?.kind === 'airbus'), { AB, ABP } = K, onBus = (t, o) => fly(t, { o: { date: NOW }, ...o });
const byHand = (F, inp = {}, t = 0.5) => { F.fl.setPilot('man'); F.fl.opts.assist = false; Object.assign(F.fl.input, inp); return F.run(t); }, roll = (F) => { for (let i = 0; i < 300 && !F.fl.ac.air.onGround; i++) F.run(0.25); return F.S; };
test('S.bus and S.stick: only for the types with sidesticks, the hand and the levers as the real ones work', () => {
  assert.deepEqual(BUS.sort(), ['a320ceo', 'a320neo', 'a321ceo', 'a321neo', 'a330_300']); for (const t of TYPES) { const S = fly(t, { t: 0.2 }).S; assert.deepEqual([!!S.bus, !!S.stick], [BUS.includes(t), BUS.includes(t)], t); }
  const F = onBus('a320ceo', { t: 1 }), B = () => F.S.bus; assert.deepEqual(F.S.stick, { x: 0, y: 0, rud: 0, brake: 0 }, 'nobody touches it while the Autopilot flies'); assert.deepEqual([B().law, B().lever, B().rating, B().abrk, B().spl], ['NORMAL', 0.8, 'CLB', 'LO', 'ARM']); near(B().vls, F.fl.appr.Vref, 0.6, 'VLS is the Approach\'s'); assert.ok(B().n1c === B().n1lim && B().n1lim < B().n1max && F.S.eng[0].n1 < B().n1lim); assert.equal(B().gw, K.AC.m);
  F.fl.setPilot('man'); F.fl.input.x = 0.4; F.fl.input.y = -0.3; F.see(); assert.deepEqual([F.S.stick.x, F.S.stick.y, B().law], [0.4, -0.3, 'NORMAL']); byHand(F); assert.deepEqual([B().law, B().abrk], ['DIRECT', ''], 'no protections, no automatic trim');
  // without the autothrust the levers stand where the pilot has the thrust: idle, TOGA
  const N = onBus('a320neo', { opt: { autoThr: false } }); if (!N.S.modes.at) for (const [thr, lever, rating] of [[0, 0, 'CLB'], [1, 1, 'TOGA']]) { byHand(N, { thr }, 14); near(N.S.bus.lever, lever, 0.02, 'lever'); assert.equal(N.S.bus.rating, rating); }
  // flaps on the way in: VLS rises with the stall speed of the wing as it is, 1.23 times
  const C = onBus('a321neo'); C.fl.ac.flaps = 0; C.fl.ac.cmd.flaps = 0; C.see(); near(C.S.bus.vls, 1.23 * C.S.spd.vs, 0.01, 'clean'); assert.ok(C.S.bus.vls > C.S.spd.ref + 30);
  // the landing: levers back at RETARD, spoilers out, the automatic brake at work, brakes warm
  const L = onBus('a320ceo', { opt: { dist: 2500 } }); roll(L); L.run(4); assert.deepEqual([L.S.bus.lever, L.S.bus.spl, L.S.bus.decel], [0, 'OUT', true]); L.run(50); assert.ok(L.S.bus.brkT > 100 && L.S.bus.brkT < 300, `${L.S.bus.brkT} °C`); assert.deepEqual([L.S.bus.abrk, L.S.bus.decel], ['', false], 'off when it has stopped');
});
test('Airbus: the mode panel says what the sim flies, in its column and colour', () => {
  const col = (g, i) => g.texts.filter((t) => t.y < 113 && t.x > [0, 172, 344, 512, 664][i] && t.x < [172, 344, 512, 664, 800][i]).map((t) => t.t), F = onBus('a320ceo', { t: 1 }), pfd = () => draw('a_pfd', F.S);
  let g = pfd(); assert.deepEqual([0, 1, 2, 3, 4].map((i) => col(g, i)), [['SPEED'], ['G/S'], ['LOC'], ['CAT 3', 'DUAL', 'BARO', '220'], ['AP1+2', '1 FD 2', 'A/THR']]); for (const s of ['SPEED', 'G/S', 'LOC']) assert.equal(g.find(s).col, AB.g, s); assert.equal(g.find('220').col, AB.c, 'set by the crew');
  byHand(F); g = pfd(); assert.deepEqual([col(g, 3)[0], col(g, 4).includes('AP1+2')], ['CAT 1', false]); assert.equal(g.find('USE MAN PITCH TRIM').col, AB.a);
  const L = onBus('a320ceo', { opt: { dist: 2200 } }), seen = [], cap = new Set(); for (let i = 0; i < 520; i++) { const m = K.abModes(L.run(0.125)), s = [m.thr, m.both || `${m.vert}+${m.lat}`].join(' '); if (seen[seen.length - 1] !== s) seen.push(s); cap.add(m.cap.join(' ')); if (s === ' ROLL OUT') break; }
  assert.deepEqual(seen, ['SPEED G/S+LOC', 'SPEED LAND', 'SPEED FLARE', 'THR IDLE FLARE', ' FLARE', ' ROLL OUT'], 'the autothrust goes off when the levers come back at RETARD');
  assert.deepEqual([...cap], ['CAT 3 DUAL'], 'an automatic landing is not downgraded on the way'); L.run(60); assert.equal(K.abModes(L.S).both, 'ROLL OUT', 'until the autopilots are off');
  const R = onBus('a330_300', { t: 1, end: '03R' }), m = K.abModes(R.S); assert.deepEqual([m.both, m.ap, m.cap], ['FINAL APP', 'AP1', ['', '']], 'the RNP approach to 03R has no autoland'); assert.ok(draw('a_pfd', R.S).has('V/DEV') === false && draw('a_pfd', R.S).has('490'));
  // off the beam: heading and vertical speed, the ILS armed
  const m2 = K.abModes({ ...F.S, modes: { ...F.S.modes, lat: 'HDG', vert: 'V/S' } }); assert.deepEqual([m2.vert, m2.lat, m2.vArm, m2.lArm], ['V/S', 'HDG', 'G/S', 'LOC']);
});
test('Airbus: the limits on the speed tape stand at their speeds', () => {
  const y = (S, v) => ABP.y - (v - S.ias) * ABP.vk, reds = (g) => g.ops.filter((o) => o.k === 'fill' && o.col === AB.r && o.box && o.box[0] === 107), top = (l) => Math.min(...l.map((o) => o.box[1])), end = (l) => Math.max(...l.map((o) => o.box[1] + o.box[3]));
  for (const type of BUS) {
    const F = onBus(type, { t: 1 }), S = F.S, g = draw('a_pfd', S), n = Math.sqrt(S.nz), hit = (v, x0, col) => g.ops.some((o) => o.k === 'stroke' && o.col === col && Math.abs(o.path[0][0][1] - y(S, v)) < 0.2 && Math.abs(o.path[0][0][0] - x0) < 0.2);
    assert.ok(hit(S.bus.vls, 104, AB.a), type + ' VLS'); assert.ok(S.bus.vls <= S.spd.cmd && S.spd.vsw < S.bus.vls && S.spd.vs < S.spd.vsw); near(top(reds(g).filter((o) => o.box[1] > ABP.y)), y(S, S.spd.vs * n), 0.2, type + ' alpha max'); near(shape(g, AB.m, ([X, Y], o) => o.k === 'stroke' && X > 110 && X < 140)[0].path[0][0][1], y(S, S.spd.cmd), 0.2, type + ' the target');
    // faster, toward VFE FULL: the red and black strip begins there
    const Q = { ...S, ias: S.spd.vfe - 12 }, q = reds(draw('a_pfd', Q)).filter((o) => o.box[1] < ABP.y); near(end(q), y(Q, S.spd.vfe), 0.2, type + ' VFE'); assert.equal(K.abSpeeds(S).max, S.spd.vfe);
    // flap lever at 1 of 4: S at its own speed, the next detent's limit as two amber bars
    const C = { ...S, ias: 195, cfg: { ...S.cfg, flap: 1 }, spd: { ...S.spd, vfe: 230, vfeNext: 200 } }, c = draw('a_pfd', C); near(c.find('S').y, y(C, K.AC.levers.flaps[1].v), 1.5, 'S'); assert.equal(c.ops.filter((o) => o.k === 'stroke' && o.col === AB.a && Math.abs(Math.abs(o.path[0][0][1] - y(C, 200)) - 4) < 0.1).length, 2);
  }
  const D = onBus('a320ceo', { t: 1 }); byHand(D); const d = draw('a_pfd', D.S), n = Math.sqrt(D.S.nz); near(top(reds(d)), y(D.S, D.S.spd.vsw * n), 10.1, 'direct law: the stall warning, no protections'); assert.equal(d.ops.filter((o) => o.k === 'fill' && o.col === AB.a && o.box && o.box[0] === 107).length, 0);
});
test('Airbus: engines, flaps and gear on the ECAM and the panel, moving and still', () => {
  for (const type of BUS) { const S = onBus(type, { t: 1 }).S, g = draw('a_ewd', S), e = S.eng[0]; for (const s of [e.n1.toFixed(1), e.n2.toFixed(1), String(Math.round(e.ff / 20) * 20), 'CLB', S.bus.n1lim.toFixed(1), 'FULL', ...(e.n3 !== undefined ? ['N3', 'TGT', e.n3.toFixed(1)] : ['EGT'])]) assert.ok(g.has(s), `${type}: ${s}`); assert.equal(g.texts.filter((t) => t.t === e.n1.toFixed(1)).length >= 2, true, 'both engines'); assert.equal(g.find('FULL').col, AB.g); assert.equal(e.n3 !== undefined, type === 'a330_300'); }
  // N1: the needle's end on its scale, 0 at −125° and the end of the scale at 80°
  const S = onBus('a320ceo', { t: 1 }).S, hi = S.gauges.find((q) => q.k === 'n1').hi, N = shape(draw('a_ewd', S), AB.g, (c, o) => o.k === 'stroke' && Math.abs(o.path[0][0][0] - 148) < 0.1 && Math.abs(o.path[0][0][1] - 142) < 0.1)[0].path[0][1]; near(rot(148, 142, ...N), -125 + 205 * S.eng[0].n1 / hi, 0.1, 'N1 needle');
  const F = onBus('a320neo', { t: 0.5 }), cfg = (o) => ({ ...F.S, bus: { ...F.S.bus, spl: '' }, cfg: { ...F.S.cfg, gearDown: false, gearLocked: false, gearUp: false, gearMoving: false, flapMoving: false, ...o } }), RED = '#ff3a2a', GRN = '#3dff5a';
  const down = F.S, moving = cfg({ gearMoving: true, gearPos: 0.5, gear: 1 }), up = cfg({ gearUp: true, gearPos: 0, gear: 0, flap: 0, f: 0, flapDeg: 0 }), lamps = (s) => { const g = draw('a_gear', s); return [g.texts.filter((t) => t.t === 'UNLK' && t.col === RED).length, g.ops.filter((o) => o.k === 'stroke' && o.col === GRN).length]; };
  assert.deepEqual([down, moving, up].map(lamps), [[0, 3], [3, 0], [0, 0]]); const page = (s) => { const g = draw('a_sd', s), tri = (c) => g.ops.filter((o) => o.k === 'stroke' && o.col === c && o.path[0].length === 3 && o.path[0][0][1] === o.path[0][1][1]).length; return [g.has('WHEEL'), g.has('CRUISE'), tri(AB.g), tri(AB.r)]; }; assert.deepEqual([down, moving, up].map(page), [[true, false, 6, 0], [true, false, 0, 6], [false, true, 0, 0]]);
  // flaps between 1 and 2: the lever's figure cyan, the picture where they are; clean: no scale
  const T = draw('a_ewd', cfg({ flap: 2, f: 0.3, flapDeg: 6, flapMoving: true })); assert.equal(T.find('2').col, AB.c); assert.ok(!draw('a_ewd', up).has('FLAP')); assert.ok(draw('a_mcdu', down).has('FULL'));
  // the ground spoilers' arrows, five a wing, six on the A330
  for (const [t, n] of [['a320ceo', 10], ['a330_300', 12]]) { const s = { ...onBus(t).S, spoilers: 1 }; assert.equal(draw('a_sd', s).ops.filter((o) => o.k === 'stroke' && o.col === AB.g && o.path[0].length === 2 && o.path[0][0][0] === o.path[0][1][0] && o.path[0][0][1] === 104).length, n, t); }
});
test('Airbus: the landing memo, the warnings in red and amber, the lights on the glareshield', () => {
  const F = onBus('a320ceo', { t: 0.5 }), S = F.S, words = (s, c) => K.abMemo(s).left.filter((l) => l.col === c).map((l) => l.s.trim()); assert.deepEqual(words(S, AB.g), ['LDG LDG GEAR DN', 'SIGNS ON', 'CABIN READY', 'SPLRS ARM', 'FLAPS FULL']);
  for (const light of [undefined, true, false]) assert.equal(K.abMemo(onBus('a320ceo', { o: { date: NOW, light } }).S).right.some((l) => l.s === 'LDG LT'), light !== false, 'the landing light as its switch stands');
  const bad = { ...S, bus: { ...S.bus, spl: '' }, cfg: { ...S.cfg, gearDown: false, flap: 2 } }; assert.deepEqual(words(bad, AB.c).map((s) => s.replace(/\.+/, '…')), ['LDG LDG GEAR…DN', 'SPLRS…ARM', 'FLAPS…FULL'], 'what is still to do');
  for (const [w, line] of [['VFE', '-VFE'], ['VLE', '-VLE'], ['VMO', '-VMO/MMO'], ['GEAR', 'L/G GEAR NOT DOWN']]) { const s = { ...S, warn: [w] }, r = words(s, AB.r); assert.ok(r.some((x) => x.startsWith(line)), `${w}: ${r}`); assert.deepEqual([K.abWarn(s).red, K.abWarn(S).red], [true, false], w); }
  assert.ok(K.abWarn({ ...S, ra: 150, nav: { ...S.nav, loc: 0.8, gs: 0 } }).land && !K.abWarn({ ...S, ra: 150, nav: { ...S.nav, loc: 0.1, gs: 0.2 } }).land && !K.abWarn({ ...S, ra: 600, nav: { ...S.nav, loc: 0.8, gs: 0 } }).land, 'AUTOLAND light under 200 ft only');
  assert.ok(words({ ...S, warn: ['VFE'] }, AB.r)[1].endsWith(String(S.spd.vfe))); byHand(F); assert.deepEqual(words(F.S, AB.a), ['F/CTL DIRECT LAW', '(PROT LOST)']); assert.ok(K.abWarn(F.S).amber); { const mem = {}, lit = (t) => draw('a_warn', { ...F.S, t: F.S.t + t }, mem).ops.some((o) => o.k === 'fill' && o.col === AB.a); assert.deepEqual([lit(0), lit(4), lit(6)], [true, true, false], 'MASTER CAUT for 5 s'); }
});
test('Airbus: the autopilot panel has dashes for what is managed and figures for what is selected', () => {
  const S = onBus('a320ceo', { t: 0.5 }).S, win = (s) => draw('a_fcu', s).texts.filter((t) => t.col === AB.lcd).map((t) => t.t); assert.deepEqual(win(S), ['---', '---', '03000', '-----']); const sel = { ...S, modes: { ...S.modes, lat: 'HDG', vert: 'V/S' } }, w = win(sel); assert.equal(w[1], K.pkHdg(S.nav.crs)); assert.match(w[3], /^−0[67]00$/);
  const bars = (s) => draw('a_fcu', s).ops.filter((o) => o.col === '#3dff5a').length / 3; assert.equal(bars(S), 4, 'AP1, AP2, A/THR, APPR'); assert.equal(bars({ ...S, modes: { ...S.modes, ap: 'MAN', at: false } }), 1, 'APPR alone');
});
test('Airbus: the fixes of the plan lie on the final approach, at the height of the 3° path', () => {
  for (const id in K.AB_FIX) { const E = K.RWY_END[id], fix = K.AB_FIX[id], st = ([, e, n]) => [(E.thr[1] - e) * E.u[1] + (E.thr[0] - n) * E.u[0], (e - E.thr[1]) * E.r[1] + (n - E.thr[0]) * E.r[0]]; const [d, off] = st(fix[1]), h = (d + 15.24 / Math.tan(3 * DEG)) * Math.tan(3 * DEG) / FT; assert.ok(Math.abs(off) < 30, `${id} ${fix[1][0]}: ${off.toFixed(0)} m beside the centre line`); near(h, fix[1][3], 60, `${id} ${fix[1][0]}, ft`); assert.ok(st(fix[0])[0] > d + 5000 && fix[0][3] > fix[1][3], id); }
  const S = onBus('a320ceo', { opt: { dist: 12 * NM } }).S, g = draw('a_nd', S); for (const s of ['RENIL', 'RW21R', 'ILS21R', 'BKK', 'VOR1']) assert.ok(g.has(s), s); assert.ok(g.has('5') && g.has('15'), 'rings of the 20 NM range'); const N = draw('a_nd', onBus('a320ceo', { t: 1 }).S); assert.ok(N.has('2.5') && N.has('7.5'), '10 NM');
});
