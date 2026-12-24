// The traffic-circuit generator (plan D6a, research round 2 task item 17, R2-17): src/22-circuit.js against
// docs/research/02-light-aircraft/09-procedures.md §09.1, §09.2 and §09.8 (T-LO ids) and 02-thai-schools.md (T-LS-10).
// Expected values are worked here from first principles, not read back from the module; the research's own generator
// (scripts/lo_lib.mjs, our MIT code) is flown beside it on the 20 types × 4 runways of §09.2.2. Pure geometry, wind and
// timing: no Flight runs here. What a flight, the HUD or the Evaluator must show is in circuit_flight.test.mjs (FLOWN below).
// Run: node --test test/circuit.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
import * as LO from '../docs/research/02-light-aircraft/scripts/lo_lib.mjs';
import { loadType, val } from '../docs/research/02-light-aircraft/scripts/lm_lib.mjs';

const { KT, FT, NM, DEG, RAD, G0, RWY_END, AC, wrap360 } = M;
const ENDS = ['21L', '03R', '03L', '21R'];
const json = (p) => JSON.parse(fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8'));
const card = (id) => (id === 'trainer' ? JSON.parse(fs.readFileSync(AIRCRAFT_CARD, 'utf8')) : json(`data/aircraft/${id}.json`));
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`);
const wrap180 = (a) => ((a % 360) + 540) % 360 - 180;
const TYPES = Object.keys(M.CIRCUIT_TYPES);
// a circuit of one of our types with its own card loaded (the final speed comes from AC)
const circ = (end, id, opt = {}) => { M.setAircraft(card(id)); return M.circuitFor(end, id, opt); };
// the air of a flight in the default weather, and every one of our circuits in still air (TAS = KIAS) and in the air of the
// page's four wind scenarios, which set the wind relative to the runway
const plane = (id, w) => { M.setAircraft(card(id)); const a = new M.Aircraft(); a.isaDev = 31 - 15; a.qnh = 1009.3; a.dewC = 22.8; a.wind = new M.Wind({ fromDeg: w.fromDeg, kt: w.kt, seed: 5 }); return a; };
const airOf = (id, w) => M.circuitAir(plane(id, w), card(id), id);
const scenWind = (end, k) => ({ fromDeg: Math.round(wrap360(RWY_END[end].hdg + M.SCENARIOS[k].rel)), kt: M.SCENARIOS[k].kt });
function* all(airs = [null, ...Object.keys(M.SCENARIOS)]) {
  for (const end of ENDS) for (const id of TYPES) for (const k of airs) { const w = k && scenWind(end, k); yield [w ? circ(end, id, airOf(id, w)) : circ(end, id), `${end} ${id} ${k || 'still'}`, w, id]; }
}
// one of the research's 20 types (lo_lib.mjs TYPES), with its own speeds, on the side the research puts it
const ofResearch = (end, id, opt = {}) => {
  const T = LO.TYPES[id], fast = T.features.turboprop;
  return M.makeCircuit({ end: RWY_END[end], side: { '03R': 'R', '21L': 'L', '03L': 'L', '21R': 'R' }[end], hP_ft: fast ? 1000 : 800, V: T.V, roc_fpm: T.roc_fpm, xLiftoff: fast ? 700 : 400, ...opt });
};
const wp = (c, k) => c.wp.find((w) => w.k === k);
const leg = (c, k) => c.legs.find((l) => l.k === k);
after(() => { M.setActiveRunway('21R'); M.setAircraft(card('trainer')); });

// ── The rows with a part that needs a flight, the HUD, the setup pane or the Evaluator: tested in circuit_flight.test.mjs.
// Two pieces of rows have no scene: the take-off before the climb of T-LO-08 (flown from a go-around instead) and the GA
// parking apron of T-LS-10 (the AIP has it, nothing parks there). ──
const FLOWN = ['T-LO-01', 'T-LO-08', 'T-LO-10', 'T-LO-11', 'T-LO-24', 'T-LO-33', 'T-LS-10'];
// the ids of the plan's D6 row; the last test checks that each has a title here
const D6_IDS = [...Array.from({ length: 11 }, (_, i) => `T-LO-${String(i + 1).padStart(2, '0')}`), 'T-LO-24', 'T-LO-25', 'T-LO-27', 'T-LO-29', 'T-LO-33', 'T-LS-10'];

// ───────────────────────── the research's rows ─────────────────────────
test('T-LO-01 a level turn at 90 kt and 25° of bank has a radius of 468.8 m', () => {
  const V = 90 * 0.514444;
  near(V * V / (9.80665 * Math.tan(25 * Math.PI / 180)), 468.8, 0.05, 'by hand');
  near(M.turnRadius(90, 25), 468.8, 1, 'turnRadius');
  near(M.turnBank(90, M.turnRadius(90, 25)), 25, 1e-9, 'turnBank is its inverse in still air');
});

test('T-LO-02 the downwind of the C172S (90 kt, 25°) stands 1,337.6 m out: 2R + 400 m, between 0.5 and 1 statute mile', () => {
  near(M.downwindOffset(90, 25), 2 * 468.8 + 400, 1, 'D');
  near(M.downwindOffset(50, 25), 804.672, 1e-9, 'floor 0.5 sm');
  near(M.downwindOffset(150, 25), 1609.344, 1e-9, 'cap 1 sm');
  near(circ('21L', 'c172s').D, 1337.6, 1, 'the circuit');
});

test('T-LO-03 T-LO-04 21L and 03R fly their circuit east of the runway (AD 2.20 4.2): abeam point 1,173 m east of the threshold', () => {
  for (const [end, side] of [['21L', 'L'], ['03R', 'R']]) {
    const c = circ(end, 'c172s'), E = RWY_END[end], a = wp(c, 'abeam_threshold');
    assert.equal(c.side, side, end);
    near(a.e - E.thr[1], 1337.6 * Math.cos(28.75 * DEG), 1, `${end} by hand`); near(a.e - E.thr[1], 1173, 2, end);
  }
});

test('T-LO-05 the 400 ft roll-out on a 3° path makes a final of 2,018 m before THR 21L', () => {
  const c = circ('21L', 'c172s'), F = 400 * FT / Math.tan(3 * DEG) - RWY_END['21L'].aim;
  near(F, 2018.1, 1, 'by hand'); near(c.F, F, 1e-9, 'F'); near(wp(c, 'rollout').h / FT, 400, 1e-9, 'height'); near(wp(c, 'rollout').x, -F, 1e-9, 'x');
  assert.equal(M.CIRCUIT_RULES.baseRule, 'gate', 'the default the research recommends (§09.2.3)');
});

test('T-LO-06 the 45° rule of thumb rolls out at 211 ft on a 3° final, under the 300 ft gate: baseRule gate stays the default', () => {
  const c = circ('21L', 'c172s', { baseRule: '45' });
  near(c.hRoll / FT, 211, 1, 'roll-out height'); near(c.baseAngleDeg, 45, 1e-9, 'base angle');
  for (const end of ENDS) for (const id of TYPES) {
    assert.ok(circ(end, id, { baseRule: '45' }).hRoll / FT < 300, `${end} ${id} at 45°`);
    const g = circ(end, id); near(g.hRoll / FT, 400, 1e-6, `${end} ${id} gate rule`); assert.ok(g.baseAngleDeg > 25 && g.baseAngleDeg < 40, `${end} ${id} ${g.baseAngleDeg}`);
  }
});

// the farthest point of the ground track from the ARP over the research's 20 types and our 7
test('T-LO-07 every circuit stays in the ATZ: 5 NM round the ARP, under 2,000 ft (AD 2.17)', (t) => {
  let far = 0, high = 0;
  const look = (c, what) => { for (const p of M.circuitPoints(c)) { const r = Math.hypot(p.n, p.e) / NM; far = Math.max(far, r); high = Math.max(high, p.h / FT); assert.ok(r <= M.CIRCUIT_AIP.atz.radiusNM && p.h / FT <= M.CIRCUIT_AIP.atz.topFt, `${what} ${r} NM ${p.h / FT} ft`); } };
  for (const end of ENDS) { for (const id of Object.keys(LO.TYPES)) look(ofResearch(end, id), `${end} ${id}`); }
  for (const [c, what] of all()) look(c, what);
  t.diagnostic(`farthest ${far.toFixed(2)} NM (research 2.85 at its waypoints), highest ${high.toFixed(0)} ft`);
  near(high, 1000, 1e-6, 'highest');
});

test('T-LO-08 the crosswind turn of the C172S on 03R starts at the runway end, 3,501 m, already at 800 ft', () => {
  const c = circ('03R', 'c172s'), grad = (730 * FT / 60) / (74 * KT), reach = 400 + 500 * FT / grad;
  assert.ok(reach < RWY_END['03R'].lda, 'within 300 ft of the circuit height before the runway end');
  near(wp(c, 'crosswind_turn').x, 3501, 1, 'x'); near(wp(c, 'crosswind_turn').h / FT, 800, 1e-6, 'height');
  // on a short runway the 300 ft rule sets the place, and the climb goes on to the circuit height on crosswind
  const s = M.makeCircuit({ L: 900, aim: 300, side: 'L', hP_ft: 800, V: c.V, roc_fpm: 730 });
  near(wp(s, 'crosswind_turn').x, reach, 1e-6, 'short runway x'); near(wp(s, 'crosswind_turn').h / FT, 500, 1e-6, 'short runway height');
  near(wp(s, 'downwind_join').h / FT, Math.min(800, (500 * FT + (leg(s, 'crosswind').len) * grad) / FT), 1e-6, 'and up on crosswind');
});

test('T-LO-09 the mean descent from abeam to the roll-out is 1.82° for the C172S on 21L', () => {
  const c = circ('21L', 'c172s'), Rb = 85 * KT, Rf = 75 * KT, rb = Rb * Rb / (G0 * Math.tan(25 * DEG)), rf = Rf * Rf / (G0 * Math.tan(20 * DEG));
  const S = (c.F + rf - rb) + Math.PI / 2 * rb + (1337.6 - rb - rf) + Math.PI / 2 * rf;   // downwind, turn, base, turn
  near(Math.atan(400 * FT / S) / DEG, 1.82, 0.01, 'by hand'); near(c.descentDeg, 1.82, 0.01, 'descentDeg');
});

test('T-LO-10 a 3° final at 65 kt of ground speed sinks 345 fpm (AC 91-79A rule 5 × GS = 325)', () => {
  near(65 * 1852 / 60 / FT * Math.tan(3 * DEG), 345, 1, 'by hand'); near(M.pathSink(65), 345, 1, 'pathSink');
  const c = circ('21L', 'c172s'); near(M.circuitTarget(c, c.len - 500).vsFpm, -345, 1, 'the target on final');
});

test('T-LO-11 the wind triangle: downwind 21L at 90 kt in 090/10 kt needs 5.59° of crab and gives 84.76 kt', () => {
  const w = M.windLeg(28.75, 90, 90, 10), rel = (90 - 28.75) * DEG;
  near(w.crab, 5.59, 0.01, 'crab'); near(w.gs, 84.76, 0.01, 'GS');
  // by vectors: air velocity on the heading plus the wind gives a ground velocity along the track
  const hd = (28.75 + w.crab) * DEG, vn = 90 * Math.cos(hd) - 10 * Math.cos(90 * DEG), ve = 90 * Math.sin(hd) - 10 * Math.sin(90 * DEG);
  near(Math.atan2(ve, vn) * RAD, 28.75, 1e-9, 'track'); near(Math.hypot(vn, ve), w.gs, 1e-9, 'ground speed'); near(w.head, 10 * Math.cos(rel), 1e-12, 'headwind'); near(w.cross, 10 * Math.sin(rel), 1e-12, 'crosswind');
  // §09.1.4: the other legs of the same example
  const c = circ('21L', 'c172s', { wind: { fromDeg: 90, kt: 10 } });
  for (const [k, crab, tol] of [['upwind', -6.8, 0.05], ['downwind', 5.6, 0.05], ['final', -7.8, 0.05]]) near(leg(c, k).crab, crab, tol, k);
  near(leg(c, 'final').gs, 69.2, 0.05, 'GS on final');
});

test('T-LO-24 one circuit of the C172S on 21L in still air, lift-off to aim point: 5.73 min', (t) => {
  const c = circ('21L', 'c172s'), sum = c.legs.reduce((a, l) => a + l.len / (l.V * KT), 0);
  near(c.timeS / 60, 5.73, 0.01, 'timeS'); near(c.timeS, sum, 1e-6, 'the sum of length over speed');
  assert.deepEqual(c.legs.map((l) => l.k), M.CIRCUIT_LEGS);
  t.diagnostic(TYPES.map((id) => `${id} ${ENDS.map((e) => (circ(e, id).timeS / 60).toFixed(2)).join('/')}`).join(' · ') + ' min on 21L/03R/03L/21R');
});

test('T-LO-25 the C152 downwind of 21L runs 1,536 m east of the 03L/21R centre line', () => {
  const c = ofResearch('21L', 'c152'), a = wp(c, 'abeam_threshold'), O = RWY_END['21R'];
  const lat = Math.abs((a.n - O.thr[0]) * O.r[0] + (a.e - O.thr[1]) * O.r[1]);
  near(lat, 1536, 2, 'distance');
  for (const id of TYPES) for (const p of M.circuitPoints(circ('21L', id))) if (p.leg !== 'final' && p.leg !== 'upwind') {
    const s = -((p.n - O.thr[0]) * O.r[0] + (p.e - O.thr[1]) * O.r[1]);   // east of the 21R centre line = left of landing on 21R
    assert.ok(s > 390, `${id} ${p.k}: the east circuit never crosses the other runway (${s} m)`);
  }
});

test('T-LO-27 from abeam to the aim point the height only comes down, on 4 runways, for the research\'s 20 types and our 7', () => {
  const look = (c, what) => {
    const P = M.circuitPoints(c, 50), from = wp(c, 'abeam_threshold').s;
    let last = Infinity;
    for (const p of P) if (p.s >= from) { assert.ok(p.h <= last + 1e-6, `${what} at ${p.k}: ${p.h} after ${last}`); last = p.h; }
    near(last, 0, 1e-6, `${what} ends on the runway`);
    const W = c.wp.map((w) => w.h), i = c.wp.findIndex((w) => w.k === 'abeam_threshold');
    for (let j = i + 1; j < W.length; j++) assert.ok(W[j] <= W[j - 1] + 1e-9, `${what} ${c.wp[j].k}`);
  };
  for (const end of ENDS) { for (const id of Object.keys(LO.TYPES)) look(ofResearch(end, id), `${end} ${id}`); }
  for (const [c, what] of all()) look(c, what);
});

test('T-LO-29 the trainer needs a downwind 1,931 m out so that base keeps 200 m straight', () => {
  const c = circ('21L', 'trainer'), R = (v, b) => (v * KT) ** 2 / (G0 * Math.tan(b * DEG));
  near(R(120, 25) + R(110, 20) + 200, 1931, 1, 'by hand'); near(c.D, 1931, 1, 'D'); assert.equal(c.widened, true);
  near(c.seg.find((g) => g.k === 'base').len, 200, 1e-6, 'straight base');
  // two 90° turns at 25° need 2,205 m between upwind and downwind, more than D: they are flown tighter, not left open
  assert.ok(R(136, 25) + R(140, 25) > c.D); near(c.seg.find((g) => g.k === 'crosswind').len, 0, 1e-6, 'no straight crosswind');
  near(c.bank.crosswind, Math.atan(Math.tan(25 * DEG) * (R(136, 25) + R(140, 25)) / c.D) / DEG, 1e-6, 'bank'); assert.ok(c.bank.crosswind < 30, `${c.bank.crosswind}`);
  // our own pins: in the air of a flight the turns are drawn for its TAS and wind, and the downwind moves out with them
  const D = (end, k) => circ(end, 'trainer', airOf('trainer', scenWind(end, k))), calm = D('21R', 'calm'), xl = D('21R', 'xl');
  near(calm.D, R(calm.T.abeam, 25) + R(calm.T.base, 20) + 200, 1e-6, 'calm, by hand from the TAS'); near(calm.D, 2101, 5, 'calm scenario');
  near(xl.D, 2689, 5, '15 kt from the left on 21R'); near(xl.D, xl.R.crosswind + xl.R.downwind, 1e-6, 'two turns of 30° at most'); near(circ('21R', 'c172s', airOf('c172s', scenWind('21R', 'xl'))).D, 1361, 3, 'the C172S by its TAS alone');
});

test('T-LO-33 the AIP facts a circuit scene quotes are the same in the three editions the research read and in the fixture', () => {
  const R = json('docs/research/02-light-aircraft/scripts/out/lo_aip_check.json').editions, F = json('test/fixtures/aip_vtbd_current.json').aip_vtbd_current, A = M.CIRCUIT_AIP;
  assert.deepEqual([A.freq.twr, ...A.freq.gnd, A.freq.del, A.freq.atisArr, A.freq.atisDep], [118.1, 121.9, 122.5, 127.7, 126.4, 118.55]);
  for (const d of ['2026-05-14', '2026-07-09', '2026-10-29']) {
    const f = R[d].freq_MHz;
    assert.deepEqual([f.TWR, f.GND, f.DEL, f.ATIS_arr, f.ATIS_dep], [A.freq.twr, A.freq.gnd, A.freq.del, A.freq.atisArr, A.freq.atisDep], d);
    assert.deepEqual([R[d].ad220_items.vacate21L_holdShort21R.item, R[d].ad220_items.clearanceTOLDG, R[d].ad222_items.speed250], ['6.3', '7.3', '4.1.2'], d);
  }
  assert.ok(F.comms_ad2_18.TWR.includes(A.freq.twr) && A.freq.gnd.every((x) => F.comms_ad2_18.GND.includes(x)) && F.comms_ad2_18.DEL.includes(A.freq.del));
  assert.deepEqual(F.comms_ad2_18.ATIS, [A.freq.atisArr, A.freq.atisDep]);
});

test('T-LS-10 the VTBD circuits follow AD 2.17, 2.20 and 2.22: side, heights, 45° join, ATZ; both are สถานการณ์สมมติ', () => {
  const A = M.CIRCUIT_AIP, F = json('test/fixtures/aip_vtbd_current.json').aip_vtbd_current, L = json('docs/research/05-airport-city/aip_vtbd_iap_minima.json');
  const find = (o) => (o && typeof o === 'object' ? (o.rwy_03R_21L ?? Object.values(o).map(find).find(Boolean)) : undefined), rule = find(L);
  assert.equal(rule.circuit, 'east of the runway'); assert.deepEqual(rule.circuit_join_ft, A.heightsFt);
  assert.deepEqual([A.heightsFt.light, A.heightsFt.conventional], [800, 1000]); assert.equal(A.joinDeg, 45);
  assert.deepEqual([A.atz.radiusNM, A.atz.topFt, A.atz.cls], [F.atz.radius_nm, F.atz.upper_ft_agl, F.atz.class]);
  // the light aircraft fly at the AIP's height for light aircraft, the turboprop trainer at the conventional one
  assert.deepEqual(TYPES.map((id) => circ('21L', id).hP / FT).map(Math.round), TYPES.map((id) => (id === 'trainer' ? 1000 : 800)));
  assert.deepEqual(M.VTBD_CIRCUITS.map((d) => [d.id, d.ends.join('/'), d.side]), [['east', '21L/03R', 'E'], ['west', '03L/21R', 'W']]);
  for (const d of M.VTBD_CIRCUITS) {
    assert.equal(d.tag, 'สถานการณ์สมมติ'); assert.ok(d.reason.length > 40 && /AIP/.test(d.reason) && /AD 2\.2\d/.test(d.src), d.id);
    // the whole circuit but the runway line lies on its side
    for (const end of d.ends) for (const p of M.circuitPoints(circ(end, 'c172s'))) if (p.leg === 'downwind') {
      const E = RWY_END[end], away = ((p.n - E.thr[0]) * E.r[0] + (p.e - E.thr[1]) * E.r[1]) * Math.sign(E.r[1]);
      assert.ok((d.side === 'E' ? away : -away) > 1000, `${end} ${p.k} ${away}`);
    }
  }
  // both sides are the AIP's: 03R/21L by the text of AD 2.20 4.2, 03L/21R by the figure of the AD 2.22 8.6.2 note
  assert.match(M.VTBD_CIRCUITS[0].reason, /AIP .*ตะวันออก.*ไม่พบหลักฐาน/); assert.match(M.VTBD_CIRCUITS[1].reason, /ภาพ Traffic Pattern .*AIP .*ตะวันตก.*ไม่พบหลักฐาน/); assert.match(M.VTBD_CIRCUITS[1].src, /AD 2\.22 ข้อ 8\.6\.2/);
  // where the height comes from, in Thai: the turboprop's is our reading of the AIP's classes
  for (const id of TYPES) { const c = circ('03L', id), n = Math.round(c.hP / FT).toLocaleString('en-US'); assert.ok(c.hNote.includes(`${n} ft`) && /AIP/.test(c.hNote), `${id}: ${c.hNote}`); assert.equal(/ค่าประมาณ/.test(c.hNote), id === 'trainer', id); near(wp(c, 'liftoff').x, id === 'trainer' ? 700 : 400, 1e-9, `${id} lift-off point`); }
  assert.equal(fs.readFileSync(new URL('../docs/research/02-light-aircraft/scripts/out/ls_aip_check.txt', import.meta.url), 'utf8').match(/^PASS 2026-\S+ AD 2\.20 item 2 GA parking$/gm).length, 3, 'the GA parking apron in the three issues');
  // no circuit for the airliners, and a Thai line that says why
  for (const id of ['a320ceo', 'b737_800', 'atr72_600', 'nope']) assert.equal(M.circuitFor('21L', id), null);
  assert.match(M.CIRCUIT_NONE, /[฀-๿]/);
});

// ───────────────────────── the path, the wind and the lookups (our own checks) ─────────────────────────
test('the module gives the research generator\'s circuits on 20 types × 4 runways, except where its corners do not meet', () => {
  const tight = new Set();
  for (const end of ENDS) for (const id of Object.keys(LO.TYPES)) {
    const T = LO.TYPES[id], c = ofResearch(end, id), what = `${end} ${id}`;
    const r = LO.makeCircuit({ L: RWY_END[end].lda, aim: RWY_END[end].aim, side: c.side, hP_ft: c.hP / FT, V: T.V, roc_fpm: T.roc_fpm, xLiftoff: T.features.turboprop ? 700 : 400 });
    // the research cuts a negative crosswind leg to 0 (turboprops: two turns wider than D), so its path does not close there
    const open = r.Rcw + r.Rdw > r.D;
    if (open) tight.add(id);
    if (id === 't6a') { assert.ok(c.D > r.D && c.D < r.D + 45, `${what} D ${c.D}`); continue; }   // 30.4° at its D: ours is 37 m wider
    near(c.D, r.D, 1e-6, `${what} D`); near(c.F, r.F, 1e-6, `${what} F`); near(c.hRoll, r.hRoll, 1e-6, `${what} hRoll`); near(c.baseAngleDeg, r.baseAngleDeg, 1e-6, `${what} base angle`); near(c.descentDeg, r.descentDeg, 1e-6, `${what} descent`);
    near(wp(c, 'base_turn').h, r.wp.find((w) => w.k === 'base_turn').h, 1e-6, `${what} height at the base turn`); near(wp(c, 'final_turn').h, r.wp.find((w) => w.k === 'final_turn').h, 1e-6, `${what} height at the final turn`);
    for (const l of r.legs) if (!(open && (l.k === 'crosswind' || l.k === 'downwind'))) near(leg(c, l.k).t, l.t, 1e-6, `${what} ${l.k} time`);
  }
  assert.deepEqual([...tight].sort(), ['pc7mk2', 'pc9m', 't6a', 't6c', 'trainer_r2']);
});

test('the path is one line: nine pieces that meet in place and direction, on either side of any end, ending on the aim point', () => {
  const made = ['L', 'R'].flatMap((side) => ENDS.map((end) => [M.makeCircuit({ end: RWY_END[end], side, hP_ft: 800, V: { climb: 74, downwind: 90, abeam: 85, base: 75, final: 65 }, roc_fpm: 730 }), `${end} ${side}`]));
  for (const [c, what] of [...made, ...all()]) {
    assert.equal(c.seg.length, 9, what);
    const P = M.circuitPoints(c, 20);
    for (let i = 1; i < P.length; i++) {
      const [a, b] = [P[i - 1], P[i]], d = Math.hypot(b.x - a.x, b.y - a.y);
      assert.ok(b.s - a.s > 0 && b.s - a.s <= 20 + 1e-6 && d <= b.s - a.s + 1e-6 && d > (b.s - a.s) * 0.999, `${what} at ${b.k}: ${d} m for ${b.s - a.s}`);
    }
    near(P.at(-1).x, c.aim, 1e-6, `${what} ends at the aim point`); near(P.at(-1).y, 0, 1e-6, `${what} on the centre line`); near(P.at(-1).s, c.len, 1e-6, what);
    // directions: each quarter turn is 90° to the side of the circuit, and NED agrees with the runway frame
    c.wp.forEach((w) => { const q = { liftoff: 0, crosswind_turn: 0, downwind_join: 2, abeam_threshold: 2, base_turn: 2, final_turn: 3, rollout: 4, aim: 4 }[w.k]; near(wrap180(w.trk - c.E.hdg - (c.side === 'R' ? 90 : -90) * q), 0, 1e-6, `${what} ${w.k} track`); });
    for (const p of P) { const dn = p.n - c.E.thr[0], de = p.e - c.E.thr[1]; near(dn * c.E.r[0] + de * c.E.r[1], p.y, 1e-6, what); near(dn * c.E.u[0] + de * c.E.u[1], p.x, 1e-6, what); }
    near(wp(c, 'abeam_threshold').x, 0, 1e-6, `${what} abeam`); near(Math.abs(wp(c, 'abeam_threshold').y), c.D, 1e-6, `${what} offset`);
    assert.ok(c.finalOK && c.F > 402 && c.seg.every((g) => g.len >= 0) && c.seg[6].len >= 200 - 1e-6, what);
  }
});

// the TAS of the speed target, by the piece: its key of c.V, and on downwind the abeam speed from the threshold on
const tasAt = (c, s) => { const i = c.seg.findLastIndex((g) => g.s <= s && g.len > 0); return c.T[['climb', 'climb', 'climb', 'downwind', s >= c.sAbeam ? 'abeam' : 'downwind', 'abeam', 'base', 'base', 'final'][i]]; };
test('a point flown at the target heading and TAS stays on the path in wind, arrives in time, and turns at the target bank', (t) => {
  let worst = 0, wb = 0, top = 0, late = 0;
  for (const [c, what, w] of all()) {
    if (!w) continue;
    // the ground track of the air velocity on hdgTrue plus the wind, by the midpoint rule
    const dt = 0.25; let { n, e } = wp(c, 'liftoff'), s = 0;
    while (s < c.len - 30) {
      const T = M.circuitTarget(c, s), sm = s + T.gs * KT * dt / 2, m = M.circuitTarget(c, sm), V = tasAt(c, sm), W = c.windAt(m.h), hd = m.hdgTrue * DEG, wd = W.fromDeg * DEG;
      n += (V * Math.cos(hd) - W.kt * Math.cos(wd)) * KT * dt; e += (V * Math.sin(hd) - W.kt * Math.sin(wd)) * KT * dt; s += m.gs * KT * dt;
      const P = M.circuitTarget(c, s), at = M.legAt(c, { n, e, h: P.h }, P.trk);
      worst = Math.max(worst, at.off); assert.ok(at.off < 0.5, `${what} at ${s.toFixed(0)} m (${at.k}): ${at.off.toFixed(1)} m off`);
    }
    // the bank of a turn: tan φ = V·ψ̇ / g with the heading target's own rate; legs flown at the research's one speed per
    // leg give c.timeS (worked again below), here with the abeam speed from the threshold
    for (const g of c.seg) if (g.turn) for (let u = 0.02; u < 1; u += 0.08) {
      const at = g.s + u * g.len, A = M.circuitTarget(c, at - 0.5), B = M.circuitTarget(c, at + 0.5), T = M.circuitTarget(c, at);
      const by = Math.atan(tasAt(c, at) * KT * Math.abs(wrap180(B.hdgTrue - A.hdgTrue)) * DEG * T.gs * KT / G0) * RAD;
      wb = Math.max(wb, Math.abs(by - T.bank)); top = Math.max(top, T.bank); assert.ok(T.bank <= 30.1, `${what} ${g.k}: ${T.bank}° of bank`);
      // the cue announces the largest bank of the turn, not that of its start
      if (u < 0.05) { const q = M.turnCue(c, M.legAt(c, { ...posAt(c, g.s), h: 200 }, M.circuitTarget(c, g.s).trk)), max = Math.max(...Array.from({ length: 21 }, (_, i) => M.circuitTarget(c, g.s + i / 20 * (g.len - 0.01)).bank)); near(q.bank, max, 0.1, `${what} ${g.k} bank of the cue`); }
    }
    // the time of each leg, turns included, by the wind triangle at 200 points of a piece
    const V1 = { upwind: 'climb', crosswind: 'climb', downwind: 'downwind', base: 'base', final: 'final' };
    for (const l of c.legs) { let t1 = 0; for (const g of c.seg) if (g.leg === l.k) for (let i = 0; i < 200; i++) { const T = M.circuitTarget(c, g.s + (i + 0.5) / 200 * g.len), W = c.windAt(T.h); t1 += g.len / 200 / (M.windLeg(T.trk, c.T[V1[l.k]], W.fromDeg, W.kt).gs * KT); } near(l.t / t1, 1, 0.003, `${what} ${l.k} time`); }
    let time = 0; for (const l of c.legs) { const G = c.seg.filter((g) => g.leg === l.k); for (const g of G) for (let i = 0; i < 40; i++) { const T = M.circuitTarget(c, g.s + (i + 0.5) / 40 * g.len); time += g.len / 40 / (T.gs * KT); } }
    late = Math.max(late, Math.abs(time - c.timeS) / c.timeS);
  }
  t.diagnostic(`largest distance from the path ${worst.toFixed(2)} m, bank difference ${wb.toFixed(2)}°, bank ${top.toFixed(1)}°, time at the target speeds against timeS ${(late * 100).toFixed(1)} %`);
  assert.ok(wb < 0.2 && late < 0.03, `bank ${wb}, time ${late}`);
});

test('legs: heading true and magnetic, ground speed and time in wind; the wind at 800 ft, not at 10 m', () => {
  const c = circ('03L', 'c172s', airOf('c172s', { fromDeg: 119, kt: 10 })), d = leg(c, 'downwind');   // from the right of 03L
  const logLaw = (h) => 10 * Math.log(h / 0.05) / Math.log(10 / 0.05), W = logLaw(d.h); near(c.windAt(800 * FT).kt, logLaw(800 * FT), 1e-9, 'log law at 800 ft'); near(logLaw(800 * FT), 16.03, 0.01, '16 kt at 800 ft from 10 kt at 10 m');
  near(d.h, (800 * FT + M.circuitTarget(c, wp(c, 'base_turn').s).h) / 2, 1e-6, 'the leg is worked at the mean of its end heights');
  const V = c.T.downwind, trk = wrap360(RWY_END['03L'].hdg + 180), rel = (119 - trk) * DEG, crab = Math.asin(W * Math.sin(rel) / V) * RAD;
  near(d.trk, trk, 1e-9, 'track'); near(d.crab, crab, 1e-9, 'crab'); near(d.hdgTrue, wrap360(trk + crab), 1e-9, 'true heading'); near(d.hdgMag, M.magHeading(trk + crab), 1e-9, 'magnetic heading'); near(wrap180(d.hdgMag - d.hdgTrue), 43 / 60, 1e-9, 'variation 0°43′ W: magnetic is larger');
  near(d.t, d.len / (d.gs * KT), 0.1, 'time (summed piece by piece: the wind changes with the height)'); assert.ok(d.crab < 0, 'the wind is on the left of downwind');
  // TAS: 90 KIAS clean through the card's table and the density at 800 ft
  const a = new M.Aircraft(); a.isaDev = 16; a.qnh = 1009.3; a.dewC = 22.8;
  near(V, M.iasToCas(AC.kias, 0, 90) * Math.sqrt(1.225 / a.atm(800 * FT).rho), 1e-9, 'TAS'); assert.ok(V > 90);
  // base on flaps 20 and final on 30: their own rows of the table, at the mean heights; the flap position goes to the target
  const f20 = M.circuitFlap(card('c172s'), '20'), tas = (kias, f, h) => M.iasToCas(AC.kias, f, kias) * Math.sqrt(1.225 / a.atm(h * FT).rho);
  near(c.T.base, tas(75, f20, 600), 1e-9, 'TAS on base'); near(c.T.final, tas(65, 1, 200), 1e-9, 'TAS on final'); assert.ok(Math.abs(tas(75, f20, 600) - tas(75, 0, 600)) > 0.1, 'the flaps count');
  assert.deepEqual(['liftoff', 'abeam_threshold', 'final_turn', 'rollout'].map((k) => M.circuitTarget(c, wp(c, k).s + 1).flapF), [0, M.circuitFlap(card('c172s'), '10'), f20, 1]); assert.equal(M.circuitTarget(circ('03L', 'c172s'), 10).flapF, null, 'no flap position without circuitAir');
  // head and tail wind: the ground speeds of the two long legs differ by twice the wind
  const h = circ('21R', 'c172s', { wind: { fromDeg: RWY_END['21R'].hdg, kt: 10 } });
  near(leg(h, 'downwind').gs - 90, 10, 1e-9, 'tail wind on downwind'); near(65 - leg(h, 'final').gs, 10, 1e-9, 'head wind on final');
  assert.ok(leg(h, 'final').t > leg(circ('21R', 'c172s'), 'final').t && h.timeS > 0);
});

test('targets: height, speed and flaps by leg, from the card and the research table', () => {
  for (const id of TYPES) {
    const c = circ('21L', id), RT = loadType(id === 'trainer' ? 'trainer_r2' : id), R = val(RT, 'procedures.pattern'), T = M.CIRCUIT_TYPES[id], K = M.speedsKias();
    const { flapsAt, power, ...V } = R, { climb, ...flaps } = T.flaps; assert.deepEqual(c.V, V, `${id} speeds as params-light.json (procedures.pattern)`); assert.deepEqual(flaps, flapsAt, `${id} flaps`);
    // the climb speed goes with the flaps its source gives it for (the DA40s: T/O), else flaps up
    assert.equal(climb, /^ความเร็วไต่หลังวิ่งขึ้น แฟลป T\/O/.test(RT.speeds.VY_kt.note) ? 'T/O' : undefined, `${id} climb flaps`); assert.equal(T.roc, LO.TYPES[id === 'trainer' ? 'trainer_r2' : id].roc_fpm, `${id} rate of climb`); assert.equal(T.est, LO.TYPES[id === 'trainer' ? 'trainer_r2' : id].est, `${id} est`);
    assert.equal(c.V.final, K.Vapp, `${id} final speed is the card's Vapp`); assert.ok(!('final' in T.V), 'and no copy of it in the module');
    assert.ok(c.V.downwind >= c.V.abeam && c.V.abeam >= c.V.base && c.V.base >= c.V.final, id);
    // within the flap speeds of the card, and at the fractions of AC.flaps
    const dets = card(id).aero.flaps.detents.v, vfe = (n) => dets.find((d) => String(d.name) === n)?.VFE_kt ?? Infinity;
    for (const k of ['abeam', 'base', 'final']) { assert.ok(c.V[k] <= vfe(T.flaps[k]), `${id} ${k} ${c.V[k]} kt at ${T.flaps[k]}`); const f = M.circuitFlap(card(id), T.flaps[k]); assert.ok(f > 0 && f <= 1 && (k !== 'final' || f === 1), `${id} ${k} flaps ${f}`); }
    if (AC.kias) near(M.circuitFlap(card(id), T.flaps.abeam), AC.kias.rows[1].f, 1e-9, `${id}: the first detent where acFromCard puts it`);
  }
  const c = circ('21L', 'c172s'), at = (k, u = 0.5) => { const g = c.seg.find((x) => x.k === k); return M.circuitTarget(c, g.s + u * g.len); };
  assert.deepEqual(['upwind', 'to-crosswind', 'crosswind', 'to-downwind', 'downwind', 'to-base', 'base', 'to-final', 'final'].map((k) => at(k, 0.1).kias), [74, 74, 74, 90, 90, 85, 75, 75, 65]);
  assert.deepEqual([at('downwind', 0.1), at('downwind', 0.9)].map((T) => [T.kias, T.flaps, Math.round(T.hFt)]), [[90, null, 800], [85, '10', Math.round(at('downwind', 0.9).hFt)]]);
  assert.ok(at('downwind', 0.9).hFt < 800 && at('base').flaps === '20' && at('final').flaps === '30');
  assert.deepEqual([at('to-base').bank, at('to-final').bank].map((x) => +x.toFixed(6)), [25, 20]); assert.equal(at('base').bank, 0);
  near(at('base').vsFpm, -242, 1, 'sink on base (§09.2.2: 242 fpm)'); near(at('downwind', 0.1).vsFpm, 0, 1e-9, 'level before abeam'); assert.ok(at('upwind', 0.1).vsFpm > 700);
  // a flight's own approach speed (Approach) replaces the card's
  assert.equal(circ('21L', 'c172s', { vapp: 70 }).V.final, 70);
  // another type's card in AC throws instead of giving its final speed, wherever that is more than 2 kt off
  const own = Object.fromEntries(TYPES.map((id) => [id, circ('21L', id).V.final]));
  for (const inAC of TYPES) { M.setAircraft(card(inAC)); for (const id of TYPES) if (Math.abs(own[inAC] - own[id]) > 2) assert.throws(() => M.circuitFor('21L', id), RangeError, `${id} with ${inAC} in AC`); else assert.equal(M.circuitFor('21L', id).V.final, own[inAC]); }
  assert.equal(M.circuitFor('21L', 'c172s', { vapp: own.c172s }).V.final, own.c172s, 'a given speed is taken as it is');
  // final at least a quarter of a mile: 400 ft on 3° is 2,326 m from the aim point
  const far = (aim) => M.makeCircuit({ L: 3000, aim, side: 'L', hP_ft: 800, V: c.V, roc_fpm: 700 }); assert.deepEqual([far(1900).finalOK, far(1950).finalOK], [true, false]);
  assert.throws(() => M.makeCircuit({ end: RWY_END['21L'], side: 'L', hP_ft: 800, V: { climb: 74 }, roc_fpm: 700 }), RangeError);
  assert.throws(() => M.makeCircuit({ end: RWY_END['21L'], side: 'X', hP_ft: 800, V: c.V, roc_fpm: 700 }), RangeError);
});

// α of n = 1/cos φ g at V = α of 1 g at V/√n (Aircraft.trim, along the climb or descent of the target)
const warnMargin = (ac, T, tas, f) => { ac.flaps = ac.cmd.flaps = f; const r = ac.trim({ h: T.h, n: 0, e: 0, tas: tas * KT * Math.sqrt(Math.cos(T.bank * DEG)), gammaA: Math.asin(T.vsFpm * FT / 60 / (tas * KT)), chi: 0 }); assert.ok(r.ok, r.why); return (M.aWarnAt(f) - r.alpha) * RAD; };
test('no target sets off the stall warning: the angle of attack at its speed, flaps and bank, in still air and in every scenario', (t) => {
  const least = {}, up = {};
  for (const [c, what, w, id] of all(Object.keys(M.SCENARIOS))) {
    const ac = plane(id, { fromDeg: 0, kt: 0 });
    for (const g of c.seg) if (g.len > 0) for (const u of [0.02, 0.5, 0.98]) {
      const T = M.circuitTarget(c, g.s + u * g.len), tas = tasAt(c, g.s + u * g.len), m = warnMargin(ac, T, tas, T.flapF);
      assert.ok(m > 0.25, `${what} ${g.k}: ${m.toFixed(2)}° under the warning at ${T.bank.toFixed(0)}° of bank`); if (!(least[id]?.m <= m)) least[id] = { m, k: g.k };
      // the DA40s at the same 62 KIAS with flaps up: the warning sounds in a 25° turn onto crosswind (why the climb has flaps T/O)
      if (id.startsWith('da40') && g.k === 'to-crosswind') up[id] = Math.min(up[id] ?? 9, warnMargin(ac, { ...T, bank: 25 }, M.iasToCas(AC.kias, 0, T.kias) * Math.sqrt(1.225 / ac.atm(T.h).rho), 0));
    }
  }
  t.diagnostic('least margin: ' + Object.entries(least).map(([id, x]) => `${id} ${x.m.toFixed(2)}° (${x.k})`).join(', ') + '; flaps up: ' + Object.entries(up).map(([id, m]) => `${id} ${m.toFixed(2)}°`).join(', '));
  assert.ok(up.da40d < 0 && up.da40_180 < 0, JSON.stringify(up));
  // their climb turn is drawn at 20°, and in no wind asks for more (flown after a go-around in circuit_flight.test.mjs)
  for (const [c, what, , id] of all(Object.keys(M.SCENARIOS))) { const g = c.seg[1], b = Math.max(...[0, 0.25, 0.5, 0.75, 1].map((u) => M.circuitTarget(c, g.s + u * g.len - (u === 1 ? 1e-6 : 0)).bank)); if (id.startsWith('da40')) assert.ok(b <= 20.05 && c.climbBank === 20 && c.maxBank === 25, `${what}: ${b}°`); else assert.equal(c.climbBank, c.maxBank); }
});

test('legAt: on the path it names the piece, its deviation and the height error; 150 m aside it stays on the leg', () => {
  for (const [c, what] of all()) {
    for (const p of M.circuitPoints(c, 200)) {
      const T = M.circuitTarget(c, p.s), a = M.legAt(c, { n: p.n, e: p.e, h: p.h + 20 }, T.trk);
      near(a.s, p.s, 0.01, `${what} s at ${p.k}`); near(a.dev, 0, 0.01, `${what} dev at ${p.k}`); near(a.trkErr, 0, 0.01, `${what} track`); near(a.dh, 20, 0.01, `${what} dh`); assert.equal(a.near, true);
      const g = c.seg.find((x) => x.k === p.k), inside = p.s - g.s > 250 && g.s + g.len - p.s > 250;
      if (!inside) continue;
      assert.equal(a.k, p.k, `${what} at ${p.s}`);
      for (const d of [-150, 150]) for (const dt of [-15, 0, 15]) {
        if (a.turn && dt) continue;   // 15° back in the first part of a turn is an aircraft that has not turned yet
        const tr = T.trk * DEG, b = M.legAt(c, { n: p.n - Math.sin(tr) * d, e: p.e + Math.cos(tr) * d, h: p.h }, T.trk + dt);
        assert.equal(b.k, p.k, `${what} ${p.k} ${d} m aside, ${dt}°`); if (!b.turn) { near(b.dev, d, 1e-6, `${what} ${p.k} dev`); near(b.trkErr, dt, 1e-6, `${what} ${p.k} track error`); } else assert.equal(Math.sign(b.dev), Math.sign(d));
      }
    }
  }
});

test('legAt off the path: late turns, a long final, an overshoot, an orbit, the landing roll and a go-around', () => {
  const c = circ('21L', 'c172s'), E = RWY_END['21L'], hdg = E.hdg, down = hdg + 180;
  const pos = (x, y, h) => ({ n: E.thr[0] + x * E.u[0] + y * E.r[0], e: E.thr[1] + x * E.u[1] + y * E.r[1], h });
  const D = -c.D, start = wp(c, 'base_turn').x;
  let a = M.legAt(c, pos(start - 600, D, 200), down); assert.equal(a.k, 'downwind'); near(a.toGo, -600, 1e-6, 'late for the base turn'); near(M.turnCue(c, a).m, -600, 1e-6, 'the cue is overdue');
  a = M.legAt(c, pos(-c.F - 3500, 0, 300), hdg); assert.equal(a.k, 'final'); near(a.target.h, 800 * FT, 1e-6, 'a long final is flown at the circuit height until the 3° path'); assert.equal(a.near, true);
  a = M.legAt(c, pos(-c.F + 100, 280, 110), hdg); assert.equal(a.k, 'final'); near(a.dev, 280, 1e-6, 'overshoot of a left base: right of final, towards 21R');
  a = M.legAt(c, pos(1500, D, 244), hdg); assert.equal(a.k, 'downwind', 'half an orbit on downwind'); near(Math.abs(a.trkErr), 180, 1e-6, 'flying the other way');
  a = M.legAt(c, pos(1500, D * 1.5, 244), down); assert.equal(a.k, 'downwind'); assert.equal(a.near, false, 'half as far out again: no longer near'); near(a.dev, c.D / 2, 1e-6, 'too wide in a left-hand circuit is right of the track');
  const onFinal = M.legAt(c, pos(-500, 0, 40), hdg); assert.equal(onFinal.k, 'final');
  assert.equal(M.legAt(c, pos(900, 0, 1), hdg, onFinal).k, 'final', 'the landing roll'); assert.equal(M.legAt(c, pos(900, 0, 60), hdg, onFinal).k, 'upwind', 'a go-around');
  assert.equal(M.legAt(c, pos(900, 0, 1), hdg).k, 'upwind', 'without the last result a roll reads as upwind');
  assert.equal(M.legAt(c, pos(1500, D, 244)).k, 'downwind', 'no track known');
  // a noisy flight round the circuit changes piece eight times and never goes back
  for (const id of ['c172s', 'trainer']) {
    const k = circ('03L', id), seen = []; let prev = null, r = 7; const rnd = () => ((r = (r * 16807) % 2147483647) / 2147483647 - 0.5) * 2;
    for (const p of M.circuitPoints(k, 12)) { const T = M.circuitTarget(k, p.s); prev = M.legAt(k, { n: p.n + 25 * rnd(), e: p.e + 25 * rnd(), h: p.h }, T.trk + 4 * rnd(), prev); if (seen.at(-1) !== prev.k) seen.push(prev.k); }
    assert.deepEqual(seen, k.seg.filter((g) => g.len > 0).map((g) => g.k), id);
  }
});

test('legAt on a base leg turned early or late (EXTEND DOWNWIND): downwind, base, final, the cue onto final until its turn, the height that meets the 3° path', (t) => {
  let most = 0;
  for (const end of ENDS) for (const id of ['c172s', 'da42ng', 'trainer']) for (const late of [-800, -400, 0, 600, 1200, 2000, 4000]) {
    const c = circ(end, id), E = RWY_END[end], s = c.side === 'R' ? 1 : -1, V = c.V.base * KT, R = M.turnRadius(c.V.base, 20), xT = wp(c, 'base_turn').x - late, what = `${end} ${id} ${late} m late`;
    // a point flown at 20° of bank: downwind on its line, base, final; a = degrees turned from the landing direction
    let x = 500, y = c.D, a = 180, prev = null, lastH = null; const legs = [];
    while (a < 360 || x < -500) {
      const st = x > xT && a === 180 ? 'downwind' : a < 270 ? 'turn 1' : a === 270 && y > R ? 'base' : a < 360 ? 'turn 2' : 'final', dt = 0.5;
      if (st.startsWith('turn')) a = Math.min(st === 'turn 1' ? 270 : 360, a + V * dt / R * RAD);
      x += V * dt * Math.cos(a * DEG); y += V * dt * Math.sin(a * DEG);
      const at = M.legAt(c, { n: E.thr[0] + x * E.u[0] + s * y * E.r[0], e: E.thr[1] + x * E.u[1] + s * y * E.r[1], h: 200 }, E.hdg + s * a, prev), cue = M.turnCue(c, at); prev = at;
      if (legs.at(-1) !== at.leg) legs.push(at.leg);
      if (st === 'downwind') assert.equal(at.k, 'downwind', what);
      if (st === 'base') { assert.equal(at.leg, 'base', `${what}, ${y.toFixed(0)} m off the centre line`); assert.equal(at.target.kias, at.k === 'to-base' ? c.V.abeam : c.V.base); assert.ok(cue && (at.k === 'to-base' || cue.to === 'final'), what); if (at.k === 'base') near(at.toGo, y - c.R.final, 1e-6, `${what} to the turn onto final`); }
      if (at.leg === 'base') lastH = at.target.h; else if (lastH !== null) { near(at.target.h, lastH, 25, `${what}: the target height does not jump on final`); lastH = null; }
      if (at.leg === 'final') most = Math.max(most, 360 - a);
    }
    assert.deepEqual(legs, ['downwind', 'base', 'final'], what);
  }
  t.diagnostic(`final is named at most ${most.toFixed(0)}° before the roll-out`); assert.ok(most < 60, `${most}`);
});

test('turnCue: distance and time to the next turn, what to roll out on, and the threshold still ahead on downwind', () => {
  const c = circ('21L', 'c172s'), see = (s) => { const T = M.circuitTarget(c, s); return M.turnCue(c, M.legAt(c, { ...posAt(c, s), h: T.h }, T.trk)); };
  const sA = wp(c, 'abeam_threshold').s, sB = wp(c, 'base_turn').s;
  const q = see(sA - 500); assert.deepEqual([q.inTurn, q.to], [false, 'base']); near(q.m, sB - sA + 500, 1e-6, 'to the base turn'); near(q.abeam.m, 500, 1e-6, 'to abeam'); near(q.abeam.t, 500 / (90 * KT), 1e-6, 'at 90 kt');
  const b = see(sA + 1); near(b.m, c.F + c.R.final - c.R.base - 1, 1e-6, 'abeam to the base turn by hand'); near(b.t, b.m / (85 * KT), 1e-6, 'at the 85 kt of the abeam leg'); assert.equal(b.abeam, null); near(b.bank, 25, 1e-9, 'bank'); near(b.hdgMag, M.magHeading(RWY_END['21L'].hdg + 90), 1e-9, 'base heading, magnetic');
  const mid = see(sB + c.R.base * Math.PI / 4); assert.deepEqual([mid.inTurn, mid.to], [true, 'base']); near(mid.m, c.R.base * Math.PI / 4, 1e-6, 'half the turn left');
  assert.equal(see(c.len - 900), null, 'nothing left to turn on final');
  assert.equal(M.turnCue(c, M.legAt(c, posAt(c, sA), M.circuitTarget(c, sA - 1).trk), 0).t, Infinity);
  near(M.turnCue(c, M.legAt(c, posAt(c, sA), M.circuitTarget(c, sA).trk), 100).t, (sB - sA) / (100 * KT), 1e-6, 'with the ground speed of the aircraft');
  // the trainer turns straight on from crosswind to downwind: the turn onto crosswind already names the next heading
  const f = circ('21L', 'trainer'), T = M.circuitTarget(f, f.seg[1].s + 300), at = M.legAt(f, { ...posAt(f, f.seg[1].s + 300), h: T.h }, T.trk), cue = M.turnCue(f, at);
  assert.deepEqual([cue.inTurn, cue.to], [true, 'crosswind']); near(cue.hdgMag, M.magHeading(RWY_END['21L'].hdg - 90), 1e-6, 'crosswind heading'); near(cue.bank, f.bank.crosswind, 1e-6, 'bank');
});
// the point s metres along the path, by walking the drawn points
function posAt(c, s) { const P = M.circuitPoints(c, 5), i = P.findIndex((p) => p.s >= s - 1e-9), a = P[Math.max(0, i - 1)], b = P[i], u = b.s > a.s ? (s - a.s) / (b.s - a.s) : 0; return { n: a.n + (b.n - a.n) * u, e: a.e + (b.e - a.e) * u }; }

// ───────────────────────── what stands under it, and the airspace ─────────────────────────
test('in still air and in every scenario the circuits clear the AIP obstacles, the towers, the terminal and the city by at least 78 m, and stay out of VT R81', (t) => {
  const af = json('data/vtbd_af.json'), src = ['10-atmo.js', '15-geo.js', '17-siting.js', '48-data.js'].map((f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8')).join('\n');
  const city = new Function(`"use strict";${src}\nreturn decodeBuildings;`)()(new Uint8Array(Buffer.from(json('data/city.json').bld, 'base64')).buffer);
  const outline = (list, k, dflt) => list.flatMap((b) => b.o.map(([e, n]) => ({ k, e, n, h: b.z ?? dflt })));
  // heights: AD 2.10 for the obstacles (AMSL taken as above ground, 2.7 m on the safe side); the towers (their places and
  // tops as src/50-airfield.js draws them), the terminal and every building are the project's estimates (ค่าประมาณ)
  const things = [...M.OBSTACLES.map((o) => ({ k: o.id, e: o.e, n: o.n, h: o.hgt })), { k: 'tower S', e: -893, n: -355, h: 59 }, { k: 'tower N', e: -254, n: 929, h: 43 },
    ...outline(af.hall, 'terminal hall', 25), ...outline(af.pier, 'pier', 20), ...outline(af.bld, 'building', 20), ...outline(af.cbld, 'building', 20), ...city.map((b) => ({ k: 'city', e: b.e, n: b.n, h: b.h }))];
  assert.ok(things.every((o) => Number.isFinite(o.e) && Number.isFinite(o.n) && o.h > 0) && city.length > 50000);
  // by 600 m cell and kind, the tallest first: a path point looks only at what could lower the smallest margin so far
  const cells = new Map(), tall = things.filter((o) => o.k !== 'city' && o.k !== 'building'), at = (e, n) => Math.floor(e / 600) * 4096 + Math.floor(n / 600);
  for (const o of [...things].sort((a, b) => b.h - a.h)) { const q = at(o.e, o.n); if (!cells.has(q)) cells.set(q, new Map()); const K = cells.get(q); if (!K.has(o.k)) K.set(o.k, []); K.get(o.k).push(o); }
  let best, lowest;
  const sweep = (airs) => {
    best = {}; lowest = {};
    for (const [c, what] of all(airs)) for (const p of M.circuitPoints(c, 60)) {
      for (const o of tall) { const d = Math.hypot(p.n - o.n, p.e - o.e); if (!(best[o.k]?.d <= d)) best[o.k] = { d, what }; }
      if (p.leg === 'upwind' || p.k === 'final') continue;     // off the runway line: 400 ft or more
      assert.ok(p.h >= 400 * FT - 1e-6, `${what}: 400 ft or more until the roll-out`);
      for (const de of [-600, 0, 600]) for (const dn of [-600, 0, 600]) for (const [k, list] of cells.get(at(p.e + de, p.n + dn)) || []) for (const o of list) {
        const m = p.h - o.h; if (lowest[k]?.m <= m) break;
        if (Math.hypot(p.n - o.n, p.e - o.e) < 600) { lowest[k] = { m, what, at: p.k }; break; }
      }
    }
    t.diagnostic(`${airs[0] ? 'scenarios' : 'still air'}, nearest: ` + Object.entries(best).map(([k, b]) => `${k} ${b.d.toFixed(0)} m (${b.what})`).join(', '));
    t.diagnostic('height over what stands within 600 m: ' + Object.entries(lowest).map(([k, b]) => `${k} ${b.m.toFixed(0)} m (${b.what} ${b.at})`).join(', '));
    assert.ok(Object.values(lowest).every((b) => b.m >= 78), JSON.stringify(lowest));
    near(lowest.mast61.m, 800 * FT - 61, 1e-6, 'over the mast'); near(lowest.bld50.m, 90, 1.5, 'over the building'); near(lowest.city.m, 79, 1.5, 'over the city'); near(lowest.building.m, 99, 1.5, 'over a mapped building');
    for (const [k, d] of [['tower S', 611], ['tower N', 668], ['terminal hall', 540]]) near(best[k].d, d, 5, `${k}: distance of the nearest path`);
  };
  // AIP obstacles within 600 m of a path, in still air: the 61 m mast by the east downwind (800 ft up) and the 50 m building
  // under the turn onto the final of 21R; in the air of a flight the trainer's wider circuit of 03L also comes near the 70 m mast
  const by = () => M.OBSTACLES.map((o) => o.id).filter((k) => lowest[k]);
  sweep([null]); assert.deepEqual(by().sort(), ['bld50', 'mast61']); near(best.mast70.d, 641, 5, 'the 70 m mast in still air');
  sweep(Object.keys(M.SCENARIOS)); assert.deepEqual(by().sort(), ['bld50', 'mast61', 'mast70']); near(best.mast70.d, 205, 5, 'in the wind'); near(lowest.mast70.m, 131, 1.5, 'over it');
  // ENR 5.1 (AIP Thailand, 24 DEC 2026): VT R81, 1 NM round 135648.31N 1003126.90E; VT R1, 10 NM round 134554N 1003218E,
  // GND to 3,000 ft, open to aircraft under ATC
  const dms = (d, m, x) => d + m / 60 + x / 3600, to = (la, lo) => { const [n, e] = M.llToNE(la, lo); return (p) => Math.hypot(p.n - n, p.e - e) / NM; };
  const r81 = to(dms(13, 56, 48.31), dms(100, 31, 26.9)), r1 = to(dms(13, 45, 54), dms(100, 32, 18)), out = { E: Infinity, W: Infinity, wind: Infinity };
  for (const [c, what, w] of all()) { const P = M.circuitPoints(c, 60), k = w ? 'wind' : c.def.side; out[k] = Math.min(out[k], ...P.map((p) => r81(p) - 1)); assert.ok(P.some((p) => r1(p) < 10), `${what} enters VT R1`); }
  near(out.W, 3.06, 0.05, 'west circuits outside VT R81 (NM)'); near(out.E, 4.32, 0.05, 'east circuits outside VT R81 (NM)'); near(out.wind, 2.65, 0.05, 'the nearest in the scenarios (NM)');
});

// The weather state (plans B10, B11) gives a wind of up to 40 kt from any side, whatever the runway, in air from −60 to 60 °C
test('over the whole wind and air of a weather state a circuit is finite, within its bank, forward on every leg, in the ATZ and clear of VT R81, or refused in Thai', (t) => {
  const AIRS = { day: { oatC: 31, qnh: 1009.3, dewC: 22.8 }, hot: { oatC: 60, qnh: 870, dewC: 30 }, cold: { oatC: -60, qnh: 1085, dewC: -70 } }, dms = (d, m, x) => d + m / 60 + x / 3600, [rn, re] = M.llToNE(dms(13, 56, 48.31), dms(100, 31, 26.9));
  const refused = {}, w = { gs: Infinity, crab: 0, far: 0, r81: Infinity }; let n = 0;
  for (const id of TYPES) for (const [k, air] of Object.entries(AIRS)) for (const kt of [20, 30, 40]) for (const end of ENDS) for (let fromDeg = 10; fromDeg < 370; fromDeg += 45) {
    const a = plane(id, { fromDeg, kt }); a.isaDev = air.oatC - 15; a.qnh = air.qnh; a.dewC = air.dewC;
    const A = M.circuitAir(a, card(id), id), why = M.circuitRefused(id, { air: A }), what = `${id} ${end} ${fromDeg}/${kt} ${k}`;
    if (why !== null) { assert.match(why, /^ลมแรงเกินไปสำหรับวงจรของแบบนี้: ราว \d+ kt .* \(ค่าประมาณ\)$/, what); assert.throws(() => M.circuitFor(end, id, A), RangeError, what); (refused[`${k} ${kt} kt`] ??= new Set()).add(id); continue; }
    const c = M.circuitFor(end, id, A); n++; assert.ok([c.D, c.len, c.timeS, ...c.legs.flatMap((l) => [l.t, l.gs, l.hdgMag])].every((x) => Number.isFinite(x) && x > 0) && c.seg.every((g) => g.len >= 0), what); assert.doesNotMatch(JSON.stringify(M.circuitBrief(c)), /NaN|Infinity|null|undefined/, what);
    for (const p of M.circuitPoints(c, 150)) {
      const T = M.circuitTarget(c, p.s); assert.ok(Object.values(T).every((x) => typeof x !== 'number' || Number.isFinite(x)), what); assert.ok(T.bank <= c.maxBank + 0.05 && T.gs > 15 && Math.abs(T.crab) <= 46, `${what} ${p.k}: bank ${T.bank}, GS ${T.gs}, crab ${T.crab}`);
      w.gs = Math.min(w.gs, T.gs); w.crab = Math.max(w.crab, Math.abs(T.crab)); w.far = Math.max(w.far, Math.hypot(p.n, p.e) / NM); w.r81 = Math.min(w.r81, Math.hypot(p.n - rn, p.e - re) / NM - 1);
    }
  }
  t.diagnostic(`${n} circuits: least ground speed ${w.gs.toFixed(1)} kt, most crab ${w.crab.toFixed(1)}°, farthest ${w.far.toFixed(2)} NM, VT R81 ${w.r81.toFixed(2)} NM away; refused: ${Object.entries(refused).map(([k, s]) => `${k}: ${[...s].join(' ')}`).join('; ')}`);
  assert.ok(w.far <= 5 && w.r81 >= 1); assert.deepEqual([[...refused['day 40 kt']], [...refused['day 30 kt']], refused['day 20 kt']], [['c172s', 'c172r', 'da42_tae125', 'da40d', 'da40_180'], ['da40d', 'da40_180'], undefined], 'in the air of the default day');
  // the limit by hand: the DA40's climb at 62 KIAS against the log-law wind at 800 ft, sin 45°
  const da = plane('da40d', { fromDeg: 0, kt: 1 }), A = M.circuitAir(da, card('da40d'), 'da40d'), h = 800 * FT, most = A.tas(62, h, 'climb') * Math.sin(45 * DEG) / (Math.log(h / 0.05) / Math.log(10 / 0.05)); near(most, 29.6, 0.3, 'surface wind, kt');
  for (const d of [-0.1, 0.1]) assert.equal(M.circuitRefused('da40d', { air: M.circuitAir(plane('da40d', { fromDeg: 77, kt: most + d }), card('da40d'), 'da40d') }) === null, d < 0);
  // no wind takes a turn over maxBankDeg, so the warning is as far as at that bank: every type, turn, speed and flap setting
  for (const id of TYPES) { const c = circ('21L', id, airOf(id, { fromDeg: 0, kt: 0 })), ac = plane(id, { fromDeg: 0, kt: 0 });
    for (const g of c.seg) if (g.turn) for (const u of [0.02, 0.98]) { const T = M.circuitTarget(c, g.s + u * g.len), m = warnMargin(ac, { ...T, bank: c.maxBank }, tasAt(c, g.s + u * g.len), T.flapF); assert.ok(m > 0.25, `${id} ${g.k} at ${c.maxBank}°: ${m}° under the warning`); } }
  // an airliner, IMC and a wind, in that order; without a weather only the type counts
  assert.deepEqual([M.circuitRefused('a320ceo', { imc: true }), M.circuitRefused('c172s', { imc: true }), M.circuitRefused('c172s')], [M.CIRCUIT_NONE, M.CIRCUIT_IMC, null]);
  assert.match(M.CIRCUIT_IMC, /5 กม\./); assert.match(M.CIRCUIT_IMC, /1,500 ft/); assert.match(M.CIRCUIT_IMC, /ICAO Annex 2 ข้อ 4\.2 · AIP ENR 1\.2\) เว้นแต่ ATC อนุญาตเป็น special VFR/);
  // a flight's gust additive goes on the final speed only; the check of the card in AC stays
  { const a = circ('21L', 'c172s'), b = circ('21L', 'c172s', { add: 6 }); assert.deepEqual(b.V, { ...a.V, final: a.V.final + 6 }); assert.equal(b.D, a.D); M.setAircraft(card('trainer')); assert.throws(() => M.circuitFor('21L', 'c172s', { add: 6 }), RangeError); }
});

test('a wind that wanders (VRB, 180V270) leaves the circuit drawn for the mean direction: path, headings, banks and the cue', () => {
  const a = plane('c172s', { fromDeg: 230, kt: 15 }), c = circ('21L', 'c172s', M.circuitAir(a, card('c172s'), 'c172s')), look = () => JSON.stringify([c.sStart, c.sAbeam + 50, c.seg[5].s + 100, c.seg[7].s + 50].map((s) => { const T = M.circuitTarget(c, s), p = M.circuitPoints(c, 20).find((q) => q.s >= s); const at = M.legAt(c, p, T.trk); return [T, at, M.turnCue(c, at)]; }));
  const before = look(); a.wind.fromDeg = 320; assert.equal(look(), before); assert.notDeepEqual(M.circuitFor('21L', 'c172s', M.circuitAir(a, card('c172s'), 'c172s')).legs, c.legs, 'a new circuit takes the new direction');
});

test('every id of plan D6 has a row here, and the ones that need a flight or the page one in circuit_flight.test.mjs too', () => {
  const titles = (f) => [...fs.readFileSync(new URL(f, import.meta.url), 'utf8').matchAll(/^\s*(?:for \(.*?\) )?test\((['"`])(.*?)\1, /gm)].map((m) => m[2]).join('\n');
  const here = titles('circuit.test.mjs'), flown = titles('circuit_flight.test.mjs');
  for (const id of D6_IDS) assert.ok(here.includes(id), id);
  for (const id of FLOWN) assert.ok(D6_IDS.includes(id) && flown.includes(id), id);
  // the module stays pure
  const src = fs.readFileSync(new URL('../src/22-circuit.js', import.meta.url), 'utf8'); assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /\b(document|window|THREE|localStorage|globalThis)\b/);
});
