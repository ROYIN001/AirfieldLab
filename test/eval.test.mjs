// The landing evaluator (plan D3): the 41 detection rules, the landing score and the approach gates of research round 2
// (task list item 16, R2-16; docs/research/02-light-aircraft/08-handling.md §08.7 and 09-procedures.md), and the wheels,
// the eye and the PAPI over the threshold in the debrief (research round 3 task item 8, R3-8; 05-airport-geometry.md
// §3.5.8). The rules live in src/19-eval.js (pure), the Evaluator that feeds them in src/20-flight.js.
// T-LH-09…T-LH-50 run on the research's own synthetic approaches (scripts/lh_eval.mjs synth, our MIT code): the expected
// findings and scores are written here from lh_tests.mjs, and the reference detector of the same script runs beside ours.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
import { circuitFlight, flyCircuit } from './lib/circuit_robot.mjs';
import * as LH from '../docs/research/02-light-aircraft/scripts/lh_eval.mjs';
const { Flight, SCENARIOS, KT, FT, DEG, FIELD, AC, RWY_END, Evaluator, Recorder, Approach, setAircraft, setActiveRunway, setPapiSiting, speedsKias, papiSeen, gpHeight,
  EV_TH, EV_RULES, EV_OFF, EV_OFF_AT, EV_WHY, EV_LEVEL, evWindow, evGateList, evGateItems, evGustAdd, evLevelTh, evTouchdown: evTD, evDetect, evScore, evHead, evText, evPraise, evDev, evPts, evPapiTh, evCrash, evEyeWheel, eyeAboveWheels, papiDist, clamp } = M;
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
const APP = read('../src/90-app.js'), HTML = read('../src/template.html'), HUD = read('../src/80-hud.js');
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const card = (id) => (id === 'trainer' ? JSON.parse(fs.readFileSync(AIRCRAFT_CARD, 'utf8')) : JSON.parse(read(`../data/aircraft/${id}.json`)));
const LIGHT = ['c172s', 'c172r', 'da42ng', 'da42_tae125', 'da40d', 'da40_180'];
const LINERS = ['a320ceo', 'b737_800', 'a320neo', 'a330_300', 'a321neo', 'atr72_600', 'a321ceo'];
const withType = (id, fn) => { setAircraft(card(id)); try { return fn(); } finally { setAircraft(card('trainer')); setActiveRunway('21R'); setPapiSiting('aip'); } };
const fly = (o, tMax = 300) => { const f = new Flight(o); while (!f.ev.done && !f.crashed && f.ac.t < tMax) f.tick(f.dt); return f; };
const ids = (ev) => ev.map((e) => e.id);
// a pilot by hand: hand() follows the flight director (the throttle too when the autothrottle is off), land() also flares and stops
const hand = (f, dv = 0) => { const g = f.ap.guidance(), a = f.ac.air; f.input.x = clamp((g.phiCmd - a.phi) * 2 - a.p * 0.8, -1, 1); f.input.y = clamp((g.gammaCmd - a.gamma) * 5 - a.q * 1.2, -1, 1); if (!(f.opts.assist && f.opts.autoThr)) f.input.thr = clamp(0.3 + 0.02 * (f.appr.vapp + dv - a.ias / KT), 0, 1); };
const land = (f, dv = 0) => { const a = f.ac.air; if (f.ev.td) { f.input.x = f.input.y = f.input.thr = 0; f.input.brake = f.ac.t - f.ev.td.t > 3 ? 0.5 : 0; } else { hand(f, dv); if (a.hWheel < 6) { f.input.thr = 0; f.input.y = clamp((-0.6 * DEG - a.gamma) * 6 - a.q, -1, 1); } } };
const byHand = (o, ctl = land, tMax = 300) => { const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', ...o }); while (!f.ev.done && !f.crashed && f.ac.t < tMax) { ctl(f); f.tick(f.dt); } return f; };
const noseUp = (f, deg) => { f.input.x = 0; f.input.y = clamp((deg * DEG - f.ac.air.theta) * 5, -1, 1); };

// ── 1. the 41 rules on the research's synthetic flights ──
const C = LH.PROFILES.c172s, T6 = LH.PROFILES.t6a;
// [id, what, profile, series, must fire, must not fire, score (± 1; null: not asked), level]
const CASES = [
  ['T-LH-09', 'C172S nominal: 65 KIAS on 3°, flare from 15 ft, −120 fpm', C, {}, [], ['unstable_500', 'hard_landing', 'bounce'], 100],
  ['T-LH-10', '15 kt fast from 600 to 20 ft', C, { spdBias: [15, 600, 20] }, ['fast', 'unstable_500', 'unstable_300', 'continued_unstable'], []],
  ['T-LH-11', '8 kt slow from 400 to 100 ft', C, { spdBias: [-8, 400, 100] }, ['slow', 'unstable_300'], []],
  ['T-LH-12', '60 ft above the path from 900 to 300 ft', C, { pathOffFt: [60, 900, 300] }, ['high_on_path'], ['low_on_path']],
  ['T-LH-13', '40 ft below the path from 800 to 200 ft', C, { pathOffFt: [-40, 800, 200] }, ['low_on_path'], ['high_on_path']],
  ['T-LH-14', 'sinking 1,200 fpm from 600 to 450 ft', C, { sinkExtra: [1200, 600, 450] }, ['sink_high', 'unstable_500'], []],
  ['T-LH-15', 'flare held level at 12 ft for 3 s, then a 500 fpm drop', C, { levelOffFt: 12, levelHold: 3, dropVs: -500 }, ['high_flare', 'hard_landing'], []],
  ['T-LH-16', 'no flare until 2 ft, touchdown at 330 fpm', C, { flareFt: 2, vsTD: -330 }, ['late_flare'], ['high_flare']],
  ['T-LH-17', 'a 5 ft balloon in the flare', C, { balloonFt: 5 }, ['balloon'], []],
  ['T-LH-18', '8 s of float at 1–2 ft', C, { floatHoldS: 8 }, ['float'], []],
  ['T-LH-19', 'one bounce of 3 ft', C, { bounceFt: 3 }, ['bounce'], ['bounce_big', 'porpoise']],
  ['T-LH-20', 'a bounce of 7 ft', C, { bounceFt: 7 }, ['bounce', 'bounce_big'], []],
  ['T-LH-21', 'nose wheel first and two bounces', C, { noseFirst: true, bounceFt: 2, bounces: 2 }, ['porpoise'], ['nose_first']],
  ['T-LH-22', 'nose wheel first, no bounce', C, { noseFirst: true }, ['nose_first'], ['porpoise']],
  ['T-LH-23', 'level at 4 ft for 1 s, then a 450 fpm drop', C, { levelOffFt: 4, levelHold: 1, dropVs: -450 }, ['hard_landing'], ['very_hard_landing', 'late_flare', 'high_flare'], 83],
  ['T-LH-24', 'touchdown at 700 fpm', C, { vsTD: -700, flareTau: 0.3 }, ['very_hard_landing'], [], 35],
  ['T-LH-25', '12 kt crosswind, crab kept to the ground', C, { xw: 12, decrab: false }, ['side_load'], []],
  ['T-LH-26', '2 m/s of drift at the touchdown', C, { driftTD: 2 }, ['side_load'], []],
  ['T-LH-27', '15° off the runway heading in the rollout', C, { rolloutYaw: 15 }, ['dir_control'], []],
  ['T-LH-28', 'touchdown 8 m from the centre line', C, { yTD: 8 }, ['off_centre'], [], 91],
  ['T-LH-29', 'touchdown before the threshold', C, { aim: -100 }, ['short_landing'], [], 20],
  ['T-LH-30', 'touchdown far beyond the window', C, { aim: 600 }, ['long_landing'], []],
  ['T-LH-31', 'C152 without carburettor heat', LH.PROFILES.c152, { carbHeat: false }, ['carb_heat'], []],
  ['T-LH-32', 'C172R with a lean mixture', LH.PROFILES.c172r, { mixture: 0.7 }, ['mixture'], []],
  ['T-LH-33', 'elevator held 4° off trim', C, { deTrim: 4 }, ['trim'], []],
  ['T-LH-34', 'DA42 NG with the gear up', LH.PROFILES.da42ng, { gear: 0 }, ['gear_up', 'unstable_500'], []],
  ['T-LH-35', 'a normal go-around at 200 ft', C, { goAroundAt: 200 }, [], ['ga_pitch_first', 'ga_flaps_dump', 'ga_no_climb', 'ga_late']],
  ['T-LH-36', 'go-around, nose up before the power', C, { goAroundAt: 200, gaPitchFirst: true }, ['ga_pitch_first'], []],
  ['T-LH-37', 'go-around, flaps up in one go', C, { goAroundAt: 200, gaFlapDump: true }, ['ga_flaps_dump'], []],
  ['T-LH-38', 'go-around without a climb', C, { goAroundAt: 200, gaNoClimb: true }, ['ga_no_climb'], []],
  ['T-LH-39', 'unstable, go-around only at 80 ft', C, { spdBias: [15, 600, 20], goAroundAt: 80 }, ['unstable_300', 'ga_late'], ['continued_unstable']],
  ['T-LH-40', 'a skidding turn, β 8° at 20° of bank, 900–600 ft', C, { skidAt: [900, 600, 8], bankAt: [900, 600, 20] }, ['skid_turn'], ['bank_final']],
  ['T-LH-41', '20° of bank at 400–300 ft', C, { bankAt: [400, 300, 20] }, ['bank_final'], []],
  ['T-LH-42', 'takeoff, nose up at 45 KIAS (VR 55)', C, { takeoff: { vr: 45 } }, ['rotate_early'], []],
  ['T-LH-43', 'climb at 90 KIAS (Vy 74)', C, { takeoff: { vclimb: 90 } }, ['vy_hold'], []],
  ['T-LH-44', 'full braking from the touchdown', C, { brakeAt: 1 }, ['brake_fast'], []],
  ['T-LH-45', '10 kt crosswind from the right, aileron to the left in the rollout', C, { xw: 10, da: -0.3 }, ['aileron_rollout'], []],
  ['T-LH-46', '7 kt fast on the PPL standard', C, { spdBias: [7, 600, 50] }, [], ['fast'], null, 'ppl'],
  ['T-LH-47', '7 kt fast on the CPL standard', C, { spdBias: [7, 600, 50] }, ['fast'], [], null, 'cpl'],
  ['T-LH-48', 'slow to VS0 + 3 kt from 300 to 100 ft', C, { spdBias: [-22, 300, 100] }, ['near_stall', 'stall_warning', 'slow'], []],
  ['T-LH-49', 'DA40 NG nominal', LH.PROFILES.da40ng, {}, [], ['unstable_500', 'hard_landing'], 100],
  ['T-LH-50', 'T-6A nominal at 100 KIAS', T6, {}, [], ['unstable_500', 'hard_landing'], 100],
];
for (const [id, what, P, p, must, not, score = null, level = 'ppl'] of CASES) {
  test(`${id} ${what}: ${must.join(', ') || 'nothing'}${not.length ? `, never ${not.join(', ')}` : ''}${score != null ? `, score ${score}` : ''}`, () => {
    const S = () => (p.takeoff ? LH.synthTakeoff(P, p.takeoff) : LH.synth({ ...P, aim: p.aim ?? P.aim }, { ...p }));   // synth writes into its options; aim: where the synthetic pilot aims
    const s = S(), ev = evDetect(s, P, { level }), got = ids(ev);
    for (const k of must) assert.ok(got.includes(k), `${k} must fire (got ${got.join(', ') || 'nothing'})`);
    for (const k of not) assert.ok(!got.includes(k), `${k} must not fire (got ${got.join(', ')})`);
    if (!must.length && !not.includes('fast')) assert.deepEqual(got, [], 'a clean flight has no finding');
    // the research's own detector and score on the same series
    const s2 = S(), ref = LH.detect(s2, P, { level });
    assert.deepEqual(got, ids(ref), 'the same findings in the same order as lh_eval.mjs');
    const sc = evScore(s, P, ev, { level }), rs = LH.score(s2, P, ref, { level });
    assert.equal(sc?.total ?? null, rs.total, 'the score of lh_eval.mjs');
    if (rs.total !== null) assert.equal(sc.pass, rs.pass);
    if (score !== null) assert.ok(near(sc.total, score, 1), `score ${sc.total}, research ${score} ± 1`);
    assert.ok(ev.every((e) => evText(e).title && evText(e).fix), 'each finding has a Thai title and what to do next time');
  });
}
test('T-LH-34 on the path a flight takes (the gates recorded live, a circuit without a 500 ft gate too): gear up is still found at 500 ft', () => {
  const P = LH.PROFILES.da42ng, S = LH.synth({ ...P }, { gear: 0 }), at = (g) => { const i = S.findIndex((x, k) => k && S[k - 1].h >= g && x.h < g); return { ft: g, t: S[i].t, items: evGateItems(S[i], P) }; };
  for (const live of [{ g500: at(500), g300: at(300) }, { g300: at(300) }]) assert.ok(ids(evDetect(S, P, { live, ga: null })).includes('gear_up'), Object.keys(live).join());
  const f = new Flight({ wind: SCENARIOS.calm }); f.ac.gearPos = 0; f.ac.cmd.gear = 0; while (!f.ev.td && f.ac.t < 100) f.tick(f.dt);
  assert.ok(ids(f.ev.findings()).includes('gear_up'), ids(f.ev.findings()).join());
});

test('the 41 rules: the research\'s ids, severities, points and thresholds, each with a Thai title and a Thai next step; those the model cannot feed are listed, not dropped', () => {
  assert.equal(Object.keys(EV_RULES).length, 41);
  assert.deepEqual(Object.keys(EV_RULES), Object.keys(LH.RULES));
  for (const [k, r] of Object.entries(LH.RULES)) {
    assert.deepEqual([EV_RULES[k].phase, EV_RULES[k].sev, EV_RULES[k].pts], [r.phase, r.sev, r.pts], k);
    assert.ok(/[ก-๙]/.test(String(EV_RULES[k].fix)) && !/โรงเรียนการบินทหาร|กองทัพ/.test(String(EV_RULES[k].fix)), `${k}: Thai advice`);
  }
  for (const [k, v] of Object.entries(LH.TH)) assert.equal(EV_TH[k], v, `threshold ${k}`);
  // not active: the signal is missing from the model, with the plan item that brings it and a Thai reason for the page
  assert.deepEqual(Object.keys(EV_OFF).sort(), ['carb_heat', 'carb_heat_ga', 'mixture', 'rotate_early', 'vy_hold']);
  for (const [k, o] of Object.entries(EV_OFF)) assert.ok(EV_RULES[k] && /^[A-Z]\d+/.test(o.plan) && /[ก-๙]/.test(o.need), `${k}: ${JSON.stringify(o)}`);
});

test('the inactive rules stay inactive only while the model lacks their signal: this test fails when one arrives (then take the rule off EV_OFF)', () => {
  const f = fly({ wind: SCENARIOS.calm });
  const F = f.rec.f;
  for (const k of ['carbHeat', 'mixture']) assert.ok(F.every((x) => !(k in x)) && !(k in f.ac) && !(k in f.ac.air) && !(k in f.input), `${k} is a signal now`);
  // since plan G3 the pilot has a flap and a gear lever (Flight.setFlap, Flight.setGear), so gear_up and ga_flaps_dump are judged;
  // a flight that touches neither lever keeps both where they were, and the pilot's input holds no other lever
  for (const k of ['fl', 'gr', 'fc', 'gc']) assert.ok(F.every((x) => x[k] === 1), `${k}: flaps and gear stay down in a flight that starts with them down`);
  for (const k of ['gear_up', 'ga_flaps_dump']) assert.ok(!(k in EV_OFF), k);
  assert.deepEqual(Object.keys(f.input).sort(), ['brake', 'rud', 'thr', 'trim', 'x', 'y'], 'a new pilot input: is it a carburettor heat or mixture lever?');
  assert.ok(F[0].wow === 0, 'every flight starts in the air (rotate_early, vy_hold need a takeoff)');
});

// ── 2. gates (research topic 9, lo_lib.mjs gateCheck; T-LO-12…T-LO-20, T-LO-26, T-LO-28, T-LO-31) ──
const V65 = { Vapp: 65, landFlap: 1, retract: false }, G0 = { ias: 66, vs: -650, phi: 3, gsd: 0, locd: 0.2, flap: 1, gear: 1 };
const failed = (x, P = V65, o = {}) => Object.entries(evGateItems({ ...G0, ...x }, P, o)).filter(([, ok]) => !ok).map(([k]) => k);
test('T-LO-12…T-LO-17 the gate items at 66 KIAS, −650 fpm, 3° of bank on the path: all pass; 78 KIAS, −1,100 fpm, 20° of bank, a 3.6° path and a gear-up DA42 NG each fail their own item', () => {
  assert.deepEqual(failed({}), [], 'T-LO-12');
  assert.deepEqual(failed({ ias: 78 }), ['spd'], 'T-LO-13');
  assert.deepEqual(failed({ vs: -1100 }), ['vs'], 'T-LO-14');
  assert.deepEqual(failed({ phi: 20 }), ['bank'], 'T-LO-15');
  assert.deepEqual(failed({ gsd: (3.6 - 3) / 0.36 }), ['gs'], 'T-LO-16');
  assert.deepEqual(failed({ ias: 85, gear: 0 }, { Vapp: 84, landFlap: 1, retract: true }), ['cfg'], 'T-LO-17');
  assert.deepEqual(failed({ locd: -1.2, flap: 0.5 }), ['cfg', 'loc']);
  assert.ok(failed({}).length === 0 && Object.keys(evGateItems(G0, V65)).every((k) => /[ก-๙]/.test(EV_WHY[k])), 'a Thai word for each item');
});
test('T-LO-18, T-LO-28 half the gust shifts the whole speed window, at most 10 kt: with a 10 kt gust 78 KIAS fails and 74 passes, 65–80 KIAS is the window and 62 fails', () => {
  assert.equal(evGustAdd(0), 0); assert.equal(evGustAdd(10), 5); assert.equal(evGustAdd(30), 10);
  const w = (ias, gust) => failed({ ias }, { ...V65, Vapp: 65 + evGustAdd(gust) }).length === 0;
  assert.ok(w(78, 10) && !w(78, 0), 'T-LO-18: 78 KIAS passes with a 10 kt gust, not without');
  assert.ok(!w(62, 10) && w(65, 10) && w(80, 10) && !w(80.1, 10), 'T-LO-28');
});
test('T-LO-19 the gates by kind of approach: circuit 300 ft, straight-in in VMC 500 and 300 ft, IMC 1,000, 500 and 300 ft', () => {
  assert.deepEqual(evGateList('vfr_circuit'), [300]);
  assert.deepEqual(evGateList('vmc_straight_in'), [500, 300]);
  assert.deepEqual(evGateList('imc'), [1000, 500, 300]);
});
test('T-LO-20 the trainer at 107 KCAS and at 85 KCAS: both passed the old Vref −5/+20 band, both fail Vapp −5/+10', () => {
  const V = speedsKias(); assert.ok(107 <= V.Vref + 20 && 85 >= V.Vref - 5);
  for (const ias of [107, 85]) assert.deepEqual(failed({ ias }, { Vapp: V.Vapp, landFlap: 1, retract: true }), ['spd']);
});
test('T-LO-26 on the twins the gate window holds the blue line (VYSE of params-light.json) and the base leg is not flown under it', (t) => {
  const J = JSON.parse(read('../docs/research/02-light-aircraft/params-light.json'));
  for (const id of ['da42ng', 'da42_tae125']) withType(id, () => {
    const c = J[id] || J.types?.[id], vyse = c.speeds.VYSE_kt.v, base = c.procedures.pattern.v.base, a = new Approach({ wind: SCENARIOS.calm });
    assert.ok(base >= vyse, `${id}: base ${base} KIAS, VYSE ${vyse}`);
    assert.ok(vyse >= a.Vapp - 5 && vyse <= a.Vapp + 10, `${id}: VYSE ${vyse} inside ${a.Vapp - 5}…${a.Vapp + 10} KIAS`);
    t.diagnostic(`${id}: Vapp ${a.Vapp}, VYSE ${vyse}, base ${base} KIAS`);
  });
});
test('T-LO-31 the gates use the card\'s own Vapp, on the scale of the HUD, for every light type and the trainer', () => {
  for (const id of ['trainer', ...LIGHT]) withType(id, () => {
    const f = new Flight({ wind: SCENARIOS.calm }), v = card(id).speeds.VAPP_kt.v;
    assert.ok(near(f.appr.Vapp, v, 1e-9), `${id}: Approach Vapp ${f.appr.Vapp}, card ${v}`);
    const [lo, hi] = f.ev.speedBand(200); assert.ok(near(lo, v - 5, 1e-9) && near(hi, v + 10, 1e-9), `${id}: ${lo}…${hi}`);
  });
});

// ── 3. the Evaluator on a flight ──
test('the gates of a flight: 500 and 300 ft of wheel height on a straight-in, 1,000 ft too with imc, only 300 ft in a circuit, taken at the step of the crossing against the flight\'s Vapp', () => {
  const at = {}, f = new Flight({ wind: SCENARIOS.calm });
  while (!f.ev.done) { const h0 = f.ac.air.hWheel / FT; f.tick(f.dt); const h = f.ac.air.hWheel / FT; for (const g of [500, 300]) if (h0 >= g && h < g) at[g] = { ias: f.ac.kias(), h }; }
  assert.deepEqual(f.ev.gateFt, [500, 300]); assert.deepEqual(Object.keys(f.ev.gates), ['g500', 'g300']);
  for (const g of [500, 300]) { const G = f.ev.gates['g' + g]; assert.ok(G.ok && G.ft === g && Object.is(G.ias, at[g].ias), `${g} ft: ${JSON.stringify(G)}`); }
  const i = fly({ wind: SCENARIOS.calm, imc: true, dist: 7408 });
  assert.deepEqual(Object.keys(i.ev.gates), ['g1000', 'g500', 'g300']); assert.ok(Object.values(i.ev.gates).every((g) => g.ok));
  const c = fly({ wind: SCENARIOS.calm, circuit: true });
  assert.deepEqual(Object.keys(c.ev.gates), ['g300']);
  assert.equal(new Flight({ wind: SCENARIOS.calm }).ev.imc, false, 'imc is off by default');
  // the page's 2 nm start is under 1,000 ft: a gate the flight never crosses is not judged (it was "passed" in the start state)
  for (const [dist, pilot] of [[3704, 'ap'], [3704, 'man'], [5500, 'ap']]) { const s = new Flight({ wind: SCENARIOS.calm, imc: true, dist, pilot }); s.tick(s.dt); s.tick(s.dt); assert.ok(s.ev.ra0 < 1000 && !Object.keys(s.ev.gates).length && !s.ev.v50, `${dist} m, ${s.ev.ra0.toFixed(0)} ft: ${Object.keys(s.ev.gates)}`); }
  assert.match(APP, /f\.ev\.ra0 !== null && f\.ev\.ra0 < g \? 'ไม่ได้ตรวจ'/);
});
test('the speed of a gate is the mean of the last 3 s: a gust of 15 kt for a quarter of a second at the crossing does not make a stable approach unstable, 15 kt all the way does', () => {
  const g500 = (gust) => { const f = new Flight({ wind: SCENARIOS.calm }); for (const [o, k] of [[f.ev, 'update'], [f.rec, 'sample']]) { const g = o[k].bind(o); o[k] = (ac, ...r) => { const v = ac.air.ias; if (gust(ac.air.hWheel / FT)) ac.air.ias += 15 * KT; g(ac, ...r); ac.air.ias = v; }; } while (!f.ev.gates.g500) f.tick(f.dt); return f.ev.gates.g500; };
  const a = g500((h) => h < 501), b = g500(() => true);
  assert.ok(a.ok && a.ias > 105 && a.iasMean < 100, JSON.stringify(a)); assert.deepEqual([b.ok, b.items.spd], [false, false]);
});
test('PPL and CPL reach the rules and the score of a flight: 7.5 kt over Vapp by hand is inside +10 and outside +5', () => {
  const [p, c] = ['ppl', 'cpl'].map((level) => byHand({ autoThr: false, level }, (f) => land(f, 7.5)).ev), P = ids(p.findings()), C = ids(c.findings());
  assert.ok(p.gates.g500.ok && p.gates.g300.ok && !P.includes('fast') && !P.includes('unstable_500'), P.join());
  assert.ok(!c.gates.g500.ok && ['fast', 'unstable_500', 'unstable_300', 'continued_unstable'].every((k) => C.includes(k)), C.join());
  assert.ok(p.score().total >= 75 && c.score().total <= 40, `${p.score().total}, ${c.score().total}`);
  for (const l of ['toString', null, 'x']) assert.equal(new Flight({ wind: SCENARIOS.calm, level: l }).ev.level, 'ppl');
});
test('a reported gust: the half gust shifts the whole band for a pilot with the throttle in hand; under the Autopilot or the autothrottle, whose target carries none of it, only the top moves, so a stable autoland stays stable', () => {
  const wind = { rel: 0, kt: 12, W20: 0, gust: 15 };
  for (const id of ['trainer', 'c172s', 'da40_180']) withType(id, () => { const f = fly({ wind, seed: 5 }), V = f.appr.Vapp; assert.ok(Object.values(f.ev.gates).every((g) => g.ok) && f.ev.score().total >= 95, `${id}: ${f.ev.score().total} ${ids(f.ev.findings())}`); assert.deepEqual(f.ev.speedBand(200).map((v) => v - V), [-5, 17.5]); });
  const band = (o) => new Flight({ wind, ...o }).ev.speedBand(200).map((v) => +(v - AC.Vapp).toFixed(6));
  assert.deepEqual([band({ pilot: 'man', autoThr: false }), band({ pilot: 'man' })], [[2.5, 17.5], [-5, 17.5]]);
  assert.equal(new Approach({ wind }).gust, 15, 'the setup, which builds its Approach from the wind alone, shows the same band');
  // the band is recorded as the flight goes: who has the throttle later does not change it. After a hand-over the lower end comes up over 15 s (est)
  const f = new Flight({ wind, assist: false, autoThr: false }); while (f.ac.air.hWheel / FT > 700) f.tick(f.dt); f.setPilot('man'); const t0 = f.ac.t; for (let i = 0; i < 3720; i++) { hand(f); f.tick(f.dt); }
  const lo = (x) => +(x.vlo - AC.Vapp).toFixed(6), S = f.ev.series(); assert.deepEqual([lo(S.find((x) => x.t > t0 - 1)), lo(S.at(-1))], [0, 7.5]);
  for (const s of [1, 7, 14]) assert.ok(near(lo(S.find((x) => x.t >= t0 + s - 1e-6)), 0.5 * s, 0.1), `${s} s after the hand-over: ${lo(S.find((x) => x.t >= t0 + s - 1e-6))}`);
});
test('a take-over with the throttle in hand in a reported gust: a pilot on the speed the Autopilot flew is not slow at once, and passes the 300 ft gate a few seconds later', () => {
  for (const from of [420, 340]) for (const seed of [5, 8, 11]) {
    const f = new Flight({ wind: { rel: 0, kt: 15, W20: 10, gust: 15 }, assist: true, autoThr: false, seed, dist: 5556 });
    while (f.ac.air.hWheel / FT > from) f.tick(f.dt);
    f.setPilot('man'); f.input.thr = f.ac.thr; const t0 = f.ac.t, kias = f.ac.kias();
    while (f.ac.air.hWheel / FT > 200) { hand(f, -7.5 * clamp(1 - (f.ac.t - t0) / 10, 0, 1)); f.tick(f.dt); }     // he takes 10 s over it
    assert.ok(f.ev.gates.g300.items.spd && !ids(f.ev.findings()).includes('slow'), `from ${from} ft at ${kias.toFixed(1)} KIAS: ${f.ev.gates.g300.iasMean.toFixed(1)} at the gate, ${ids(f.ev.findings())}`);
  }
});
test('an Airbus handed over to a pilot with the throttle in hand, 15 kt of headwind, CPL (+5 kt): the ground speed mini he no longer flies leaves the top of the band over 15 s, not at once, so the speed the Autopilot flew at 340 ft passes the 300 ft gate', () => withType('a320ceo', () => {
  const f = new Flight({ wind: { rel: 0, kt: 15, W20: 0 }, assist: true, autoThr: false, seed: 5, level: 'cpl', dist: 5556 }), top = () => f.ev.speedBand(f.ac.air.hWheel)[1]; while (f.ac.air.hWheel / FT > 340) f.tick(f.dt);
  const was = top(), kias = f.ac.kias(), t0 = f.ac.t; f.setPilot('man'); f.input.thr = f.ac.thr; f.tick(f.dt); assert.ok(near(top(), was, 0.1) && kias < was && was - f.appr.Vapp - 5 > 6, `${was.toFixed(1)} → ${top().toFixed(1)}, ${kias.toFixed(1)} kt flown`);
  const at = (s) => { while (f.ac.t < t0 + s) { hand(f, 6 * clamp(1 - (f.ac.t - t0) / 12, 0, 1)); f.tick(f.dt); } return top() - f.appr.Vapp - 5; }, off = was - f.appr.Vapp - 5;
  for (const s of [3, 7.5, 12]) assert.ok(near(at(s), off * (1 - s / 15), 0.1), `${s} s`); assert.ok(near(at(15.1), 0, 1e-9)); const g = f.ev.gates.g300; assert.ok(g.items.spd && g.iasMean > f.appr.Vapp + 5, `${g.iasMean.toFixed(1)} at the gate, Vapp ${f.appr.Vapp.toFixed(1)}`);
}));
test('an Airbus in a headwind: the band of every sample and of the gates carries the ground speed mini of that moment', () => withType('a320ceo', () => {
  const f = new Flight({ wind: SCENARIOS.head, seed: 5 }), X = new Map(); while (!f.ev.td && !f.crashed) { f.tick(f.dt); X.set(f.ac.t, f.appr.extra); }
  const S = f.ev.series().filter((x) => X.has(x.t) && x.h > 300); assert.ok(S.length > 300 && Math.max(...X.values()) > 1);
  for (const x of S) assert.ok(near(x.vhi, f.appr.Vapp + X.get(x.t), 1e-9), `${x.h.toFixed(0)} ft: ${x.vhi} against ${f.appr.Vapp} + ${X.get(x.t)}`);
}));
test('a failed gate names itself: 1,000 and 500 ft in one finding with the reasons of each, and the advice after a go-around names the first gate of the flight', () => {
  const S = [], all = ['spd', 'vs', 'bank', 'cfg', 'gs', 'loc'], V = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, retract: true, aim: 314 }; for (let i = 0; i < 100; i++) S.push({ t: i / 10, h: 600, ias: 95, vs: -540, phi: 0, theta: 0, beta: 0, crab: 0, latV: 0, s: -3000, y: 0, flap: 1, gear: 1, thr: 0.3, gs: 95, wow: [false, false, false] });
  const live = (o) => Object.fromEntries(Object.entries(o).map(([ft, bad], i) => ['g' + ft, { ft: +ft, t: i, items: Object.fromEntries(all.map((k) => [k, !bad.includes(k)])) }]).sort((a, b) => a[1].t - b[1].t)), run = (o, ga = null) => evDetect(S, V, { live: Object.fromEntries(Object.entries(live(o)).sort((a, b) => b[1].ft - a[1].ft)), ga });
  const both = run({ 1000: ['spd'], 500: ['vs', 'loc'], 300: [] }); assert.deepEqual(ids(both), ['unstable_500']); let x = evText(both[0]);
  assert.deepEqual([x.title, x.seen, x.ded], ['ยังไม่เสถียรที่ 1,000 และ 500 ft', 'ผิดเกณฑ์: 1,000 ft ความเร็ว · 500 ft อัตราจม แนวกลาง', 10]); assert.deepEqual([both[0].gate, both[0].why], [1000, ['spd']]);
  for (const [ft, name] of [[1000, '1,000'], [500, '500']]) { x = evText(run({ 1000: [], 500: [], 300: [], [ft]: ['gs'] })[0]); assert.deepEqual([x.title, x.seen], [`ยังไม่เสถียรที่ ${name} ft`, 'ผิดเกณฑ์: แนวร่อน']); }
  const S2 = { t: 5, h: 250, s: 0 }, fix = (o) => evText(run(o, S2).find((e) => e.id === 'unstable_300')).fix;
  assert.match(fix({ 1000: [], 500: [], 300: ['spd'] }), /ให้ครบก่อนถึง 1,000 ft$/); assert.match(fix({ 500: [], 300: ['spd'] }), /ให้ครบก่อนถึง 500 ft$/); assert.match(fix({ 300: ['spd'] }), /ให้ครบก่อนถึง 300 ft$/, 'a circuit has the 300 ft gate only');
  assert.match(APP, /และจุดตรวจ \$\{f\.ev\.gateFt\.map\(\(g\) => fmt\(g\)\)\.join\('\/'\)\} ft อ้างอิงคู่มือ/);
});
test('DIRECT: an elevator held 4° off its trim all the way down raises trim, a trimmed one does not; the first contact on the nose wheel is taken from the flight', () => {
  const [a, b] = [0, 4].map((off) => { const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: false, autoThr: false }); f.laws.trimDe += off * DEG; while (!f.ev.td && !f.crashed) { land(f); f.tick(f.dt); } return f; });
  assert.ok(!ids(a.ev.findings()).includes('trim') && ids(b.ev.findings()).includes('trim'), `${ids(a.ev.findings())} | ${ids(b.ev.findings())}`);
  const n = byHand({ autoThr: false }, (f) => (f.ev.td ? land(f) : hand(f)));   // no flare at all
  assert.deepEqual(n.ev.td.wow, [true, false, false]); assert.ok(ids(n.ev.findings()).includes('nose_first'), ids(n.ev.findings()).join());
});
test('excursion: the centre of gravity beyond the edge of the pavement (half the runway width, 08-handling.md §08.7.3), though the flight itself ends only 8 m further: 26 m from the centre line of 21L, 45 m wide, and back scores 15 at most', () => {
  setActiveRunway('21L'); const f = new Flight({ wind: SCENARIOS.calm, seed: 5 }), target = 26; let far = 0;
  while (!f.ev.done && !f.crashed && f.ac.t < 400) {
    const a = f.ac.air;
    if (f.ev.td && f.ac.t > f.ev.td.t + 1.5) {
      if (f.pilot === 'ap' && a.gs < 24) { f.opts.assist = f.opts.autoThr = false; f.setPilot('man'); }
      f.input.x = f.input.y = 0; f.input.thr = a.t < target - 1 && a.gs < 16 ? 0.35 : 0; f.input.brake = a.t > target - 2 ? 0.45 : 0;
      f.input.rud = clamp((clamp((target - a.t) * 0.03, -0.12, 0.12) - M.wrapPi(a.psi - FIELD.rwyHdg * DEG)) * 6 - a.r * 1.5, -1, 1);
    }
    f.tick(f.dt); if (f.ev.td) far = Math.max(far, Math.abs(f.ac.air.t));
  }
  const s = f.ev.score(), w = FIELD.rwyWid / 2; setActiveRunway('21R');
  assert.ok(far > w + 2 && far < w + 8 && f.ev.events.length === 0, `${far.toFixed(1)} m, ${JSON.stringify(f.ev.events)}`);
  assert.ok(ids(s.findings).includes('excursion') && s.total <= 15 && !s.pass, `${s.total}: ${ids(s.findings)}`);
});

test('a circuit joins final from a base turn: 25° of bank above 300 ft is no finding, below it it is; the path and speed rules wait until the aircraft is on final', () => {
  const V = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, retract: true, aim: 314 };
  const mk = (hTurn) => { const S = []; for (let i = 0, h = 700; h > 60; i++, h -= 0.9) { const turn = h > hTurn; S.push({ t: i * 0.1, h, ias: turn ? 108 : 95, vs: -540, phi: turn ? 25 : 0, theta: 0, beta: 0, crab: turn ? -60 : 0, latV: 0, s: -1000, y: 0, gsd: turn ? 2 : 0, locd: turn ? -4 : 0, flap: 1, gear: 1, thr: 0.3, gs: 95, wow: [false, false, false], brake: 0, da: 0, xw: 0, fin: !turn }); } return S; };
  assert.deepEqual(ids(evDetect(mk(380), V, { gates: [300], gateTop: 300 })), [], 'final joined at 380 ft: clean');
  assert.deepEqual(ids(evDetect(mk(250), V, { gates: [300], gateTop: 300 })).sort(), ['bank_final', 'unstable_300'], 'still turning at 300 ft');
  assert.ok(ids(evDetect(mk(380), V, {})).includes('bank_final'), 'the same turn on a straight-in is a finding');
  // on a flight: the Evaluator marks what is on final by the ground track (30°, whatever crab a crosswind asks for) and the localizer (2 dots)
  const f = new Flight({ wind: SCENARIOS.calm, circuit: true }); f.tick(f.dt); f.ac.t = 0.2; const at = (deg) => f.rec.f[0].gs * KT * Math.sin(deg * DEG), S = [{ crab: -60, drift: at(-60) }, { locd: 3 }, { crab: -38, drift: at(2) }, { crab: -10, drift: at(-31) }, { crab: 170, drift: at(-10) }];
  S.forEach((x, i) => f.rec.f.push({ ...f.rec.f[0], t: (i + 1) / 10, ...x })); f.ac.t = 0.5;
  assert.deepEqual(f.ev.series().map((x) => x.fin), [true, false, false, true, false, false], 'on final; base; off the line; crabbed 38° on the line; still turning; back on downwind');
  // 25° of bank for a moment at 470 ft of a hand flight: a finding on a straight-in, none in a circuit
  const banked = (circuit) => { let t0 = null; return byHand({ circuit }, (g) => { land(g); if (t0 === null && g.ac.air.hWheel / FT < 470) t0 = g.ac.t; if (t0 !== null && g.ac.t - t0 < 1.8) g.input.x = 0.8; }); };
  const [s, c] = [banked(false), banked(true)]; assert.ok([s, c].every((g) => Math.max(...g.rec.f.map((x) => Math.abs(x.phi))) > 20));
  assert.deepEqual([s, c].map((g) => ids(g.ev.findings()).includes('bank_final')), [true, false]);
});

test('touchdown window: aim −30 … +122 m (PPL, 400 ft) or +61 m (CPL, 200 ft): 284–436 / 284–375 m on 21R, 261–413 m on 03R', () => {
  const w = (rw, l) => { setActiveRunway(rw); const x = evWindow(FIELD.aim, l); setActiveRunway('21R'); return [Math.round(x.from), Math.round(x.to)]; };
  assert.deepEqual(w('21R', 'ppl'), [284, 436]); assert.deepEqual(w('21R', 'cpl'), [284, 375]); assert.deepEqual(w('03R', 'ppl'), [261, 413]);
  assert.deepEqual([EV_LEVEL.ppl.hi, EV_LEVEL.cpl.hi], [10, 5]);
  const P = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, aim: 314.1 }, S = [{ t: 0, h: 60, ias: 95, vs: -500, wow: [false, false, false] }, { t: 1, h: 49, ias: 95, vs: -500, wow: [false, false, false] }];
  const pos = (s, level) => evScore([...S, { t: 5, h: 0, ias: 80, vs: -100, phi: 0, crab: 0, latV: 0, s, y: 0, wow: [false, true, true] }], P, [], { level }).parts.find((p) => p.k === 'pos').pts;
  assert.deepEqual([283, 285, 435, 437, 565, 713, 715, -1].map((s) => pos(s, 'ppl')), [18, 25, 25, 18, 10, 10, 0, 0]);
  assert.deepEqual([374, 376].map((s) => pos(s, 'cpl')), [25, 18]);
});

test('the speed is judged over the threshold (50 ft of wheel height), not at the touchdown: the POH speed there (Vref) is inside the band, Vapp + 10 is its top; the touchdown record keeps its speed against Vref', () => {
  const f = fly({ wind: SCENARIOS.calm }), sc = f.ev.score();
  const [lo, hi] = f.ev.speedBand(50 * FT);
  assert.ok(near(f.ev.v50.h, 50, 0.1) && near(lo, AC.Vref - 5, 0.05) && near(hi, AC.Vapp + 10, 1e-9), `50 ft: ${JSON.stringify(f.ev.v50)}, ${lo}…${hi}`);
  assert.equal(sc.parts.find((p) => p.k === 'spd').pts, 10);
  const P = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, aim: 314.1 };
  const spd = (v50, td, o = {}) => evScore([{ t: 0, h: 60, ias: v50, vs: -500, wow: [false, false, false] }, { t: 5, h: 0, ias: td, vs: -100, phi: 0, crab: 0, latV: 0, s: 320, y: 0, wow: [false, true, true] }], P, [], { v50: { ias: v50, vlo: 88, vhi: 95 }, ...o }).parts.find((p) => p.k === 'spd').pts;
  assert.deepEqual([88, 83, 82.9, 105, 105.1, 111].map((v) => spd(v, 80)), [10, 10, 6, 10, 6, 2]);
  assert.deepEqual([spd(101, 80, { level: 'cpl' }), spd(88, 91)], [6, 6], 'CPL + 5; a touchdown above Vapp − 5 is too fast');
  // the page names the speed that cost the points: a calm autoland of the DA40 D is on speed at 50 ft and touches 1 kt too fast
  withType('da40d', () => { const g = fly({ wind: SCENARIOS.calm, seed: 5 }), q = g.ev.score().parts.find((p) => p.k === 'spd'); assert.ok(q.pts === 6 && q.in50 && g.ev.td.ias > q.tdMax && q.tdMax === speedsKias().Vapp - 5, JSON.stringify([q, g.ev.td.ias])); });
});

test('go-around with the throttle in hand: full power on the approach, held, then a climb through 400 ft ends the flight with no landing score; its findings follow the research; a burst of power is none', () => {
  // full power at `at` ft of wheel height, then o.th (8°) nose up; o.lag s of idle first; o.level s of level flight first
  const ga = (o) => { let t0 = null; const f = byHand({ autoThr: false, circuit: o.circuit }, (f) => {
    const a = f.ac.air; if (t0 === null && a.hWheel / FT < o.at) t0 = f.ac.t;
    if (t0 === null) return hand(f, o.dv);
    const dt = f.ac.t - t0 - (o.level || 0);
    if (dt < 0) { f.input.x = 0; f.input.y = clamp((0.5 * DEG - a.gamma) * 5 - a.q, -1, 1); f.input.thr = clamp(0.5 + 0.03 * (95 - a.ias / KT), 0.1, 0.8); }
    else if (o.level && dt < 2) { f.input.y = clamp((0.5 * DEG - a.gamma) * 5 - a.q, -1, 1); f.input.thr = 1; }
    else { noseUp(f, o.th ?? 8); f.input.thr = dt < (o.lag || 0) ? 0.2 : 1; }
  }, 200); return { f, t0 }; };
  let on = false; const { f, t0 } = ga({ at: 200 });
  assert.ok(f.ev.ga && near(f.ev.ga.t, t0, 2.5) && near(f.ev.ga.h, 200, 25) && !f.ev.ga.climb && !f.ev.ga.at && f.ev.done && !f.ev.td, JSON.stringify(f.ev.ga));
  assert.ok(f.ac.air.hWheel / FT >= 400 && f.ac.air.vs > 0, 'the debrief waits until the aircraft is climbing through 400 ft');
  assert.equal(f.ev.score(), null, 'no touchdown, no landing score');
  assert.deepEqual(ids(f.ev.findings()), [], ids(f.ev.findings()).join());
  const p = ga({ at: 200, lag: 3, th: 10 });
  assert.ok(ids(p.f.ev.findings()).includes('ga_pitch_first'), ids(p.f.ev.findings()).join());
  const l = ga({ at: 260, level: 13 });   // levelled off for 13 s, climbing slightly, then power first and pitch 2 s later: the research's 200 fpm
  assert.ok(l.f.ev.ga && !l.f.ev.ga.climb && l.f.ev.ga.t > l.t0 + 12 && l.f.ev.done, JSON.stringify(l.f.ev.ga));
  const c = ga({ at: 200, circuit: true });   // a circuit flies on (plan D6)
  assert.ok(c.f.ev.ga && !c.f.ev.done && c.f.ac.air.hWheel / FT > 1000, JSON.stringify(c.f.ev.ga));
  let burst = 0; const b = byHand({ autoThr: false }, (f) => { land(f); if (f.ac.air.hWheel / FT < 200 && burst < 2) { if (f.ac.thr >= 0.95) burst = 1; if (burst && f.ac.thr < 0.45) burst = 2; f.input.thr = burst ? 0 : 1; } });
  assert.ok(burst === 2 && b.ev.td && !b.ev.ga && b.ev.score() !== null, 'power opened to 95 % and closed again: it still lands and is scored');
  // a burst at 450 ft, closed again, then a real go-around at 200 ft: it counts from 200 ft
  let st = 0; const two = byHand({ autoThr: false }, (f) => { const h = f.ac.air.hWheel / FT; hand(f); if (st < 2 && h < 450) { if (f.ac.thr >= 0.95) st = 1; if (st && f.ac.thr < 0.45) st = 2; f.input.thr = st ? 0 : 1; } else if (st >= 2 && (st === 3 || h < 200)) { st = 3; noseUp(f, 8); f.input.thr = 1; } });
  assert.ok(two.ev.ga && near(two.ev.ga.h, 200, 25) && two.ev.done, JSON.stringify(two.ev.ga));
  // full power at 330 ft and still down the path to 285 ft: the 300 ft gate comes after the decision, so it is not judged
  const past = byHand({ autoThr: false }, (f) => { const h = f.ac.air.hWheel / FT; hand(f); if (on || h < 335) f.input.thr = 1; if (on || h < 285) { on = true; noseUp(f, 8); } });
  assert.ok(past.ev.ga && past.ev.ga.h > 300 && past.ev.done, JSON.stringify(past.ev.ga)); assert.deepEqual(Object.keys(past.ev.gates), ['g500']);
  const a = byHand({ autoThr: false }, (f) => { if (f.ev.td && f.ac.t > f.ev.td.t + 3) { f.input.thr = 1; noseUp(f, 8); } else land(f); }, 260);   // power held in the ground roll, then flown off
  assert.ok(a.ev.ga && a.ev.ga.after && a.ev.ga.t > a.ev.td.t && a.ev.score() === null && a.ev.done, JSON.stringify(a.ev.ga));
});
test('go-around in the page\'s default hand mode (ASSIST with the autothrottle, no throttle for the pilot): pulling up is enough; it counts from the lowest point, ends the flight at 400 ft, may be late, and is not blamed for the power; regaining the path or flying on the Autopilot is none', () => {
  const up = (o, h0, dv) => { let on = false; return byHand(o, (f) => { if (f.ac.air.hWheel / FT < h0) on = true; if (on) { noseUp(f, 8); f.input.thr = 1; } else hand(f, dv); }, 400); };
  for (const [dist, h0] of [[5500, 250], [3704, 250], [5500, 700], [5500, 60]]) {
    const f = up({ dist }, h0), g = f.ev.ga; assert.ok(f.opts.assist && f.opts.autoThr);
    assert.ok(g && g.climb && g.at && !g.after && near(g.h, h0, 25) && f.ev.done && f.ac.t < 180 && f.ev.score() === null, `${h0} ft: ${JSON.stringify(g)}, done ${f.ev.done}`);
    assert.deepEqual(ids(f.ev.findings()), [], `${h0} ft: ${ids(f.ev.findings())}`);
  }
  // 20 m above the path all the way, more than a dot at 300 ft, and up only at 70 ft
  let on = false; const late = byHand({ dh: 20 }, (f) => { const a = f.ac.air; if (a.hWheel / FT < 70) on = true; hand(f); if (on) noseUp(f, 8); else f.input.y = clamp((-3 * DEG - a.gamma) * 5 - a.q * 1.2, -1, 1); }, 400); assert.ok(!late.ev.gates.g300.ok && ids(late.ev.findings()).includes('ga_late') && evPraise(late.ev.ga, late.ev.gates, late.ev.findings()) === '', ids(late.ev.findings()).join());
  // from 2.5 dots under the path back to it at 4° of climb: no go-around, the flight goes on to its landing
  let mode = 0; const r = byHand({ dist: 7408 }, (f) => { const a = f.ac.air; if (mode === 0) { hand(f); if (a.hWheel / FT < 1100) f.input.y = clamp((-4.5 * DEG - a.gamma) * 5 - a.q, -1, 1); if (a.gsDots < -2.5) mode = 1; } else if (mode === 1) { f.input.x = 0; f.input.y = clamp((4 * DEG - a.gamma) * 5 - a.q, -1, 1); if (a.gsDots > 0.2) mode = 2; } else land(f); });
  assert.ok(mode === 2 && !r.ev.ga && r.ev.td && r.ev.score() !== null, JSON.stringify(r.ev.ga));
  // who flies and who has the throttle, as the Evaluator hears it
  for (const [o, want] of [[{ pilot: 'ap' }, [false, false]], [{ pilot: 'ap', assist: false }, [false, true]], [{ pilot: 'man' }, [true, false]], [{ pilot: 'man', autoThr: false }, [true, true]], [{ pilot: 'man', assist: false }, [true, true]]]) { const f = new Flight({ wind: SCENARIOS.calm, ...o }); let got; f.ev.update = (...a) => { got = a.slice(2); }; f.tick(f.dt); assert.deepEqual(got, want, JSON.stringify(o)); }
  const f = new Flight({ wind: SCENARIOS.calm }); while (f.ac.air.hWheel / FT > 250) f.tick(f.dt); f.ap.update = () => { f.ac.cmd.thr = 1; f.ac.cmd.de = -4 * DEG; }; for (let i = 0; i < 240 * 20; i++) f.tick(f.dt);
  assert.ok(f.ac.air.hWheel / FT > 400 && !f.ev.ga, 'a climb of the Autopilot is not a pilot\'s go-around');
});
test('a go-around after a failed gate is praised, as the research asks (§08.7.2), and the advice on the 300 ft gate no longer tells the pilot to go around; without a go-around it does', () => {
  let on = false; const f = byHand({ autoThr: false }, (f) => { if (f.ac.air.hWheel / FT < 280) on = true; if (on) { noseUp(f, 8); f.input.thr = 1; } else hand(f, 18); });
  const ev = f.ev.findings(), u = ev.find((e) => e.id === 'unstable_300'); assert.ok(f.ev.ga && u && !f.ev.gates.g300.ok, ids(ev).join());
  assert.match(evPraise(f.ev.ga, f.ev.gates, ev), /go-around คือการตัดสินใจที่ถูกต้อง/); assert.doesNotMatch(evText(u).fix, /go-around/);
  const l = byHand({ autoThr: false }, (f) => land(f, 18)), e = l.ev.findings(); assert.match(evText(e.find((x) => x.id === 'unstable_300')).fix, /go-around ทันที/); assert.equal(evPraise(l.ev.ga, l.ev.gates, e), '');
  const ok = { g500: { ok: true }, g300: { ok: true } }, bad = { ...ok, g300: { ok: false } }, g = { t: 1 };
  assert.deepEqual([evPraise(g, ok, []), evPraise({ ...g, after: true }, bad, []), evPraise(g, bad, [{ id: 'ga_late' }]), evPraise(null, bad, [])], ['', '', '', '']);
  assert.match(APP, /evPraise\(ga, f\.ev\.gates, found\)/); assert.match(APP, /\(praise \? `<p class="note good">/);
});

test('a crash is never a pass: the score is capped at 35 as a very hard landing, also when the first contact was soft', () => {
  const f = fly({ wind: SCENARIOS.calm }), a = f.ev.score(); f.ev.events.push({ t: f.ac.t, k: 'crash' });
  const b = f.ev.score(); assert.ok(a.pass && a.total >= 95 && !b.pass && b.total === 35, `${a.total} → ${b.total}`);
});

test('an Airbus in a headwind: the brief gives the band of the 500 ft gate, ground speed mini included; every other card the band as before', () => {
  const wind = { fromDeg: 210, kt: 20, W20: 0 };
  for (const id of ['a320ceo', 'a321neo', 'a330_300', 'b737_800', 'atr72_600', 'trainer', 'c172s']) withType(id, () => {
    const V = Approach.brief({ wind }), was = new Approach({ wind }), band = new Evaluator(V).speedBand(300), f = new Flight({ wind }); f.ac.air.h = 500 * FT; f.appr.update(f.ac, 0);
    const own = f.ev.speedBand(300); assert.ok(near(band[0], own[0], 0.01) && near(band[1], own[1], 0.01), `${id}: ${band} against ${own}`);
    assert.deepEqual([V.Vref, V.Vapp], [was.Vref, was.Vapp]); assert.equal(V.extra > 1, /^a3/.test(id), `${id}: ${V.extra}`);
  });
});
test('a finding tells the furthest it went, with the height it was met at, the wait before it counts and a second time that goes further included; the moment and the points are those of the first sample; the speed is given as flown, with the limit it was over', () => {
  const S = (at) => Array.from({ length: 200 }, (_, i) => ({ t: i / 10, h: 450 - i, ias: 95, vs: -540, phi: 0, theta: 0, beta: 0, crab: 0, latV: 0, s: -2500 + 5 * i, y: 0, gsd: 0, locd: 0, flap: 1, gear: 1, thr: 0.3, gs: 95, wow: [false, false, false], ...at(i) }));
  const V = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, retract: true, aim: 314 }, one = (at, o) => { const ev = evDetect(S(at), V, { live: {}, ...o }); assert.equal(ev.length, 1, ids(ev).join()); return [ev[0], evText(ev[0])]; };
  // 16° at once, 31° two seconds later at 410 ft; a second bank after wings level is told only where it is the worse one, and costs no second time
  const bank = (b) => one((i) => ({ phi: i >= 20 && i < 60 ? Math.min(31, 16 + (i - 20) * 0.75) : i >= 100 && i < 110 ? b : 0, beta: 0 }));
  let [e, x] = bank(-25); assert.deepEqual([e.id, e.t, e.h, e.value, x.ded, x.seen], ['bank_final', 2, 410, 31, 3, 'เอียง 31°']);
  [e, x] = bank(-40); assert.deepEqual([e.t, e.h, e.value, x.ded, x.seen], [2, 350, -40, 3, 'เอียง 40°']);
  // sinking 1,200 fpm at 440 ft, then 1,850 at 270 ft too: the limit told is the one of the figure
  [e, x] = one((i) => ({ vs: i >= 10 && i < 40 ? -1200 : -540 })); assert.deepEqual([e.t, e.h, x.seen], [2.9, 440, '1,200 fpm (เกณฑ์ 1,000)']);
  [e, x] = one((i) => ({ h: 450 - 1.5 * i, vs: i >= 10 && i < 40 ? -1200 : i >= 120 && i < 150 ? -1850 : -540 })); assert.deepEqual([e.t, e.h, x.seen], [2.9, 270, '1,850 fpm (เกณฑ์ 800)']);
  // fast at 500 ft and slowing: the peak lies in the 5 s before the finding counts; too short a time over the limit is none
  [e, x] = one((i) => ({ h: 500 - i, ias: Math.max(95, 128 - i * 0.2) })); assert.deepEqual([e.id, e.t, e.h, x.seen], ['fast', 5, 499, '127.8 kt (ขีดบน 105)']);
  assert.deepEqual(evDetect(S((i) => ({ ias: i < 10 || i > 55 ? 95 : 128 })), V, { live: {} }), []);
  // 11 kt over from 1 s on, 18 over at the worst: 113 kt against 105, and the advice names the first gate of the flight
  [e, x] = one((i) => ({ ias: i < 10 ? 95 : i < 100 ? 106 + (i - 10) * 0.08 : 95 })); assert.deepEqual([e.id, x.seen], ['fast', '113.1 kt (ขีดบน 105)']); assert.match(x.fix, /ก่อนถึง 500 ft/);
  [, x] = one((i) => ({ h: 295 - i, ias: i < 10 ? 95 : i < 100 ? 108 : 95, vlo: 95, vhi: 97.5 }), { gateTop: 300 }); assert.equal(x.seen, '108.0 kt (ขีดบน 107.5)'); assert.match(x.fix, /ก่อนถึง 300 ft/);
  [, x] = one((i) => ({ ias: i < 10 ? 95 : i < 60 ? 89 - (i - 10) * 0.05 : 95 })); assert.equal(x.seen, '86.5 kt (ขีดล่าง 90)');
  // the research's own flights: the balloon of 5 ft and the slow approach tell their peak
  const B = LH.synth(C, { balloonFt: 5 }), b = evDetect(B, C).find((o) => o.id === 'balloon'), h = B.slice(0, evTD(B)).map((s) => s.h), k = h.findIndex((v, i) => i && v > h[i - 1] && v < 20); assert.ok(near(b.value, Math.max(...h.slice(k)) - h[k - 1], 0.011), `${b.value} ft`);
});
test('in a circuit the path counts from the 2.5° and 3.5° of its gate and of the live row, in degrees; on a straight-in approach from 1 dot', () => {
  const run = (id, end, dGs) => {     // the robot of the circuit, its final flown on another angle
    const f = circuitFlight(M, card(id), id, end, {}), g0 = f.guide.bind(f); let red = 0;
    f.guide = () => { const g = g0(), a = f.ac.air; if (f.run.final && a.hWheel > 25) g.gammaCmd = -(FIELD.gs * DEG) - clamp(0.0028 * (a.antH - (FIELD.aim - a.antS) * Math.tan((FIELD.gs + dGs) * DEG)), -0.05, 0.05); return g; };
    flyCircuit(M, f, { until: (g) => g.run.final && g.ac.air.hWheel / FT < 100, hook: (g) => { const a = g.ac.air; if (g.run.final && a.hWheel / FT < 380) red += Math.abs(a.gsDots) > g.ev.gsMax ? g.dt : 0; } }); return { f, red, E: f.ev.findings() };
  };
  try {
    for (const [end, d] of [['21L', -0.33], ['21L', 0.33], ['03L', -0.36]]) { const { f, red, E } = run('c172s', end, d); assert.ok(red < 0.5 && f.ev.gates.g300.ok, `${end} ${d}: red for ${red.toFixed(1)} s`); assert.deepEqual(ids(E), [], `${end} ${(3 + d).toFixed(2)}°`); }
    const { E } = run('c172s', '21L', -0.8), e = E.find((x) => x.id === 'low_on_path'), x = evText(e); assert.equal(x.title, 'ต่ำกว่าแนวร่อน 2.5°'); assert.ok(/^ต่ำสุดที่แนว [12]\.\d°$/.test(x.seen) && e.deg < 2.5, x.seen);
  } finally { setAircraft(card('trainer')); setActiveRunway('21R'); }
  const s = byHand({ autoThr: true }, (f) => { hand(f); const a = f.ac.air; if (a.hWheel > 20) f.input.y = clamp((-(3 * DEG) - 0.004 * (a.antH - (FIELD.aim - a.antS) * Math.tan(2.5 * DEG)) - a.gamma) * 5 - a.q * 1.2, -1, 1); if (a.hWheel <= 20) land(f); }), x = s.ev.findings().map(evText).find((o) => /แนวร่อน/.test(o.title));
  assert.ok(x && x.title === 'ต่ำกว่าแนวร่อนเกิน 1 จุด' && /^ต่ำ [12]\.\d จุด$/.test(x.seen), JSON.stringify(x));
});
test('the rows of the debrief add up to the total: a decimal stands where a part has one', () => {
  let seed = 7; const R = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff, P = { Vapp: 95, Vref: 88, VS0: 67.5, aim: 314 }; let odd = 0;
  for (let i = 0; i < 400; i++) {
    const S = [{ t: 0, h: 60, ias: 80 + 20 * R(), vs: -400, wow: [false, false, false] }, { t: 1, h: 40, ias: 95, vs: -400, wow: [false, false, false] }, { t: 2, h: 0, ias: 78 + 14 * R(), vs: -150 - 350 * R(), phi: 8 * R(), crab: 8 * R(), latV: 2 * R(), s: 200 + 400 * R(), y: 12 * R(), wow: [false, true, true] }], s = evScore(S, P, []);
    const shown = s.parts.reduce((q, p) => q + +evPts(p.pts), 0); assert.ok(near(shown, s.total, 0.5501), `${s.parts.map((p) => evPts(p.pts))} → ${s.total}`); odd += Math.round(s.parts.reduce((q, p) => q + Math.round(p.pts), 0)) !== s.total;
  }
  assert.ok(odd > 20, `whole numbers missed the total in ${odd} of 400`); assert.deepEqual([40, 39.96, 8.5, 0, 33.33].map(evPts), ['40', '40', '8.5', '0', '33.3']);
  assert.ok(APP.includes('`${evPts(p.pts)}/${p.max}`'));
});

// ── 3b. what ended a flight ──
const onWheels = (phi, theta, vs = 0) => { const f = new Flight({ wind: SCENARIOS.calm }), x = f.ac.x; f.ac.setParked(600, 0); const q = M.eulerToQ(phi * DEG, theta * DEG, FIELD.rwyHdg * DEG); for (let i = 0; i < 4; i++) x[6 + i] = q[i]; x[5] = -vs * FT / 60; f.ac.updateAir(); f.tick(f.dt); return f; };
test('a crash names its cause: the sink rate, the bank or the nose, each with its figure', () => {
  for (const [f, why, text] of [[onWheels(0, 3, -1400), 'sink', /^กระแทกพื้นแรงเกินไป 1,[34]\d\d fpm$/], [onWheels(48, 0), 'bank', /^เครื่องพลิกบนพื้น เอียง 4[78]°$/], [onWheels(0, -16), 'nose', /^หัวเครื่องทิ่มพื้น ก้ม 1[56]°$/]]) {
    const e = f.ev.events.find((x) => x.k === 'crash'); assert.ok(f.crashed && e && e.why === why, `${why}: ${JSON.stringify(f.ev.events)}`); assert.match(evCrash(e), text);
  }
  assert.ok(APP.includes('crash: evCrash(e)'));
});
test('a wing tip that touches in one approach of a circuit is not that of the next: each logs its own, and the page lists those of the last landing with it, the others with theirs', () => {
  const f = new Flight({ wind: SCENARIOS.calm }), strike = () => { f.ac.setParked(600, 0); const q = M.eulerToQ(20 * DEG, 0, FIELD.rwyHdg * DEG); for (let i = 0; i < 4; i++) f.ac.x[6 + i] = q[i]; f.ac.updateAir(); f.tick(f.dt); };
  const tips = () => f.ev.events.filter((e) => e.k === 'wingtip'); strike(); strike(); assert.equal(tips().length, 1); const t = f.ac.t;
  f.ev.nextPass(t + 1e-9); f.ev.done = false; strike(); assert.equal(tips().length, 2); assert.ok(tips()[0].t <= t && tips()[1].t >= f.ev.t0);
  assert.match(APP, /ev\.events\.filter\(\(e\) => e\.t >= ev\.t0 && !known\.has\(e\.k\)\)/); assert.match(APP, /f\.ev\.events\.filter\(\(e\) => e\.t >= p\.t0 && e\.t < p\.t1\)/);
});
test('off the side of the runway: no distance to a stop, and a touchdown beyond the edge says so', () => {
  const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', dtl: 0 }), at = (y) => (g) => { const a = g.ac.air; hand(g); const want = clamp((y - a.t) / 8, -12, 12) / 50; g.input.x = clamp((clamp((want - M.wrapPi(a.track - FIELD.rwyHdg * DEG)) * 3, -0.3, 0.3) - a.phi) * 2 - a.p * 0.8, -1, 1); if (a.hWheel < 6) g.input.y = clamp((-0.6 * DEG - a.gamma) * 6 - a.q, -1, 1); };
  while (!f.ev.done && !f.crashed && f.ac.t < 300) { at(48)(f); f.tick(f.dt); }
  const E = f.ev.findings(), e = E.find((x) => x.id === 'excursion'), x = evText(e); assert.ok(f.ev.done && f.ev.td.tl > 40 && f.ev.stopS === null, `${f.ev.td.tl.toFixed(1)} m, stop ${f.ev.stopS}`);
  const log = f.ev.events.find((o) => o.k === 'excursion'); assert.ok(log.gs > 40 && log.s > 0);
  assert.equal(x.title, 'แตะพื้นนอกขอบทางวิ่ง'); assert.match(x.seen, /^ห่างเส้นกลาง [45]\d ม\. \(ขอบทางวิ่ง 30 ม\.\)$/); assert.match(x.fix, /go-around/); assert.ok(!ids(evHead(E).head).includes('off_centre')); assert.ok(f.ev.score().total <= 15);
});
// past the far end of the runway: ours, the research's table has the edge only (T-LH-27 and the tests above keep that half)
const ENDS = ['21R', '21L', '03L', '03R'], LEN = 3150, onEnd = (id, fn) => { setActiveRunway(id); try { return fn(); } finally { setActiveRunway('21R'); } };
// a series on the wheels from `from` m past the threshold at 5 m a sample: in the air up to the touchdown and where air(s) says, y(s) m off the centre line
const rollS = (from, n, { air = () => false, y = () => 0, len = LEN } = {}) => [...Array(n)].map((_, i) => { const s = from + 5 * (i - 2), on = i > 1 && !air(s); return { t: i * 0.1, h: i < 2 ? 5 - 4 * i : on ? 0 : 8, ias: i < 3 ? 90 : 60, vs: i < 3 ? -100 : 0, phi: 0, theta: 3, beta: 0, crab: 0, latV: 0, s, y: i > 1 ? y(s) : 0, gsd: null, locd: null, flap: 1, gear: 1, thr: 0, gs: 97, wow: [on && i > 6, on, on], brake: 0, da: 0, xw: 0, halfWidth: 22.5, ...(len ? { len } : {}) }; });
test('past the far end of the runway on the wheels is an excursion too, once, critical, 15 at most, told as an overrun with the distance; in the air past it, short of it, or in a series that does not say where the end is, it is not', () => {
  const P = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, retract: true, aim: 314 }, run = (...a) => { const S = rollS(...a), F = evDetect(S, P); return { S, F, x: F.filter((e) => e.id === 'excursion'), s: evScore(S, P, F) }; };
  const a = run(320, 575), [e] = a.x, x = evText(e); assert.equal(a.x.length, 1); assert.ok(e.over && !e.td && e.sev === 'critical' && e.limit === LEN && e.value === 320 + 5 * 572, JSON.stringify(e));
  assert.deepEqual([x.title, x.seen], ['เลยปลายทางวิ่ง (overrun)', 'เลยไป 30 ม.']); assert.match(x.fix, /คันเร่ง.*เบรกให้เร็วขึ้น.*go-around/); assert.ok(a.s.total === 15 && !a.s.pass, `${a.s.total}`);
  assert.deepEqual([run(320, 568).x, run(320, 575, { len: null }).x], [[], []], 'at the very end (3,150 m), and a series without one');
  assert.equal(run(320, 568).s.total, 100); assert.match(evText(run(318, 570).x[0]).seen, /^เลยไป 3\.0 ม\.$/);
  assert.deepEqual(run(320, 700, { air: (s) => s > LEN - 200 }).x, [], 'lifted off before the end: a touch-and-go or a go-around');
  const b = run(320, 700, { air: (s) => s > LEN - 200 && s < LEN + 60 }).x; assert.ok(b.length === 1 && b[0].over && b[0].value > LEN + 400, 'back on the wheels beyond it');
  // the first touchdown beyond the end: its own words, the finding of a long landing is folded under it
  const t = run(LEN + 12, 40), w = evText(t.x[0]), H = evHead(t.F); assert.ok(t.x.length === 1 && t.x[0].td && t.x[0].over && t.s.total <= 15);
  assert.deepEqual([w.title, w.seen], ['แตะพื้นเลยปลายทางวิ่ง', 'เลยไป 12 ม.']); assert.match(w.fix, /go-around/); assert.ok(ids(t.F).includes('long_landing') && !ids(H.head).includes('long_landing') && ids(H.rest).includes('long_landing'));
  // off the edge first, then past the end: one finding, the first; a long landing or a swerve before an overrun stays in sight
  const v = run(320, 700, { y: (s) => (s > 2500 ? 25 : 0) }); assert.ok(v.x.length === 1 && !v.x[0].over && v.x[0].limit === 22.5, JSON.stringify(v.x)); assert.equal(evText(v.x[0]).title, 'ออกนอกทางวิ่ง'); assert.equal(v.s.total, 15);
  const l = run(2000, 300); assert.deepEqual(ids(evHead(l.F).head), ['excursion', 'long_landing']); assert.ok(l.x[0].over);
  assert.deepEqual(ids(evHead([e, { ...e, id: 'dir_control', over: undefined, sev: 'major' }]).head), ['excursion', 'dir_control']);
  for (const o of [{ over: true }, { over: true, td: true }]) { const q = evText({ ...e, td: false, ...o }); assert.ok(q.title.length <= 48 && q.fix.length <= 90, `${q.title} ${q.fix.length}`); }
  // on a leg of a circuit (flown along the runway and down beyond its end) that finding is the one of the landing that is kept
  const f = new Flight({ wind: SCENARIOS.calm }), on = (S, leg) => ids(f.ev.findings(S, { td: { leg }, gates: {}, ga: null })); assert.deepEqual([on(t.S, 0), on(run(1000, 40).S, 0)], [['excursion'], []]);
});
test('the end is that of the pavement on all four ends, LDA of the AIP to 2 m: the flight ends 8 m beyond it, or at rest beyond it, with no stopping distance; at rest before it is a stop; off the side first is one event', () => {
  for (const id of ENDS) onEnd(id, () => {
    const L = FIELD.rwyLen, E = RWY_END[id], roll = (s, t, v) => { const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: false, autoThr: false }), [n, e] = M.rwyToNED(s, t); f.ac.setParked(n, e, FIELD.rwyHdg * DEG); f.ac.x[3] = v * E.u[0]; f.ac.x[4] = v * E.u[1]; f.ac.updateAir(); f.input.thr = 0; for (let i = 0; i < 960; i++) f.tick(f.dt); return f.ev; };
    assert.ok(near(L, E.declared.lda, 2) && near(Math.hypot(E.far[0] - E.thr[0], E.far[1] - E.thr[1]), L, 1e-6), `${id}: ${L}`);
    const o = roll(L - 20, 0, 15), x = o.events[0]; assert.ok(o.done && o.stopS === null && o.events.length === 1 && x.k === 'excursion' && !x.rest && x.over > 8 && x.over < 8.1 && near(x.s, L + x.over, 1e-9) && x.gs > 20, `${id}: ${JSON.stringify(o.events)}`);
    const r = roll(L + 3, 0, 0); assert.ok(r.done && r.stopS === null && r.events.length === 1 && r.events[0].rest && near(r.events[0].over, 3, 0.2), `${id}: ${JSON.stringify(r.events)}`);
    const b = roll(L - 1, 0, 0); assert.ok(b.done && near(b.stopS, L - 1, 0.2) && b.events.length === 0, `${id}: ${b.stopS}`);
    const q = roll(L - 20, FIELD.rwyWid / 2 + 9, 15); assert.ok(q.done && q.events.length === 1 && q.events[0].over === undefined && q.stopS === null, `${id}: ${JSON.stringify(q.events)}`);
  });
});
test('flown: after an autoland on each end DIRECT with 6 % throttle and no brakes rolls past the end, where the flight ends with 15 at most; a full stop is as before', () => {
  for (const id of ENDS) onEnd(id, () => {
    const g = fly({ wind: SCENARIOS.calm, seed: 5 }), n = g.ev.score(); assert.ok(g.ev.stopS > 500 && g.ev.stopS < 2000 && g.ev.events.length === 0 && n.total === 100 && n.findings.length === 0, `${id}: ${g.ev.stopS} m, ${n.total}`);
    const f = new Flight({ wind: SCENARIOS.calm, seed: 5 }), step = () => { const a = f.ac.air; if (f.ev.td && f.ac.t > f.ev.td.t + 3) { if (f.pilot === 'ap') { f.opts.assist = f.opts.autoThr = false; f.setPilot('man'); } f.input.thr = 0.06; f.input.rud = clamp((clamp(-a.t * 0.03, -0.12, 0.12) - M.wrapPi(a.psi - FIELD.rwyHdg * DEG)) * 6 - a.r * 1.5, -1, 1); } f.tick(f.dt); };
    while (!f.ev.done && !f.crashed && f.ac.t < 600) step();
    const past = f.ac.air.s - FIELD.rwyLen, E = f.ev; assert.ok(E.done && f.finishedAt === f.ac.t && past > 8 && past < 8.2 && E.stopS === null && f.phase() === 'DONE', `${id}: ${past.toFixed(2)} m past the end after ${f.ac.t.toFixed(0)} s`);
    for (let i = 0; i < 600; i++) step();     // the 2.5 s the page waits before the debrief
    const s = E.score(), x = s.findings.find((e) => e.id === 'excursion'); assert.deepEqual(E.events.map((e) => [e.k, e.over > 0]), [['excursion', true]]);
    assert.ok(s.total <= 15 && !s.pass && s.grade === 'ต้องฝึกเพิ่ม' && x.over && x.value - x.limit > past && x.value - x.limit < 60, `${id}: ${s.total}, ${JSON.stringify(x)}`); assert.match(evText(x).seen, /^เลยไป \d\d ม\.$/);
  });
});
test('flown: a touch-and-go passes the end of the runway in the air and is no excursion; a circuit whose landing rolls past the end is one', () => {
  onEnd('21L', () => {
    let low = Infinity; const f = byHand({ autoThr: false }, (g) => { const a = g.ac.air; if (!g.ev.td || g.ac.t < g.ev.td.t + 3) return land(g); g.input.brake = 0; g.input.thr = a.ias > 100 * KT ? 0.4 : 1; g.input.x = 0; g.input.y = a.onGround ? 0.3 : clamp((clamp((10 - a.hWheel) * 0.02, -0.03, 0.05) - a.gamma) * 8 - a.q, -1, 1); if (a.s > FIELD.rwyLen - 100) low = Math.min(low, a.hWheel); if (a.s > FIELD.rwyLen + 300) g.ev.done = true; }, 300);
    assert.ok(f.ac.air.s > FIELD.rwyLen + 300 && low > 1 && low < 20 && f.ev.td && f.ev.events.length === 0, `${f.ac.air.s.toFixed(0)} m, ${low.toFixed(1)} m high, ${JSON.stringify(f.ev.events)}`);
    const { f: c } = flyCircuit(M, circuitFlight(M, card('trainer'), 'trainer', '21L', { assist: false, autoThr: false }), { until: (g) => g.ev.td && g.ac.t > g.ev.td.t + 3 }); Object.assign(c.input, { x: 0, y: 0, thr: 0.06, brake: 0 });
    while (!c.ev.done && !c.crashed && c.ac.t < 900) { const a = c.ac.air; c.input.rud = clamp((clamp(-a.t * 0.03, -0.12, 0.12) - M.wrapPi(a.psi - FIELD.rwyHdg * DEG)) * 6 - a.r * 1.5, -1, 1); c.tick(c.dt); }
    assert.ok(c.ev.done && c.ev.passes.length === 0 && c.ev.events.length === 1 && c.ev.events[0].over < 8.2 && c.ev.stopS === null && c.ev.score().total <= 15, `${c.ac.air.s.toFixed(0)} m, ${JSON.stringify(c.ev.events)}`);
  });
});

// ── 4. Recorder ──
test('Recorder keeps bank, pitch, sideslip, crab, drift, ground speed, wheels and horn at 10 Hz; Recorder.at mixes the angles on the shorter arc and never mixes the wheels', () => {
  const f = fly({ wind: SCENARIOS.xl }), F = f.rec.f, x = F[100], k = Object.keys(x);
  for (const n of ['phi', 'theta', 'beta', 'crab', 'drift', 'gs', 'wow', 'horn', 'dtr', 'vlo', 'vhi']) assert.ok(k.includes(n) && F.every((y) => Number.isFinite(y[n])), n);
  assert.ok(F.length < f.ac.t * 10 + 3, `${F.length} frames in ${f.ac.t.toFixed(0)} s`);
  assert.ok(JSON.stringify(F).length < 900 * F.length, `${(JSON.stringify(F).length / F.length).toFixed(0)} bytes a frame`);
  const on = F.find((y) => y.wow), i = F.indexOf(on); assert.ok(on.wow >= 2 && F[i - 1].wow === 0 && F[F.length - 1].wow === 7, 'bits: 1 nose, 2 left, 4 right');
  const mid = f.rec.at((F[i - 1].t + on.t) / 2); assert.ok(Number.isInteger(mid.wow) && mid.wow === 0, `wheels between two frames: ${mid.wow}`);
  const r = new Recorder(); const q = [1, 0, 0, 0];
  r.f.push({ t: 0, q, phi: 178, crab: -179, wow: 0, horn: 1, gs: 10 }, { t: 1, q, phi: -178, crab: 179, wow: 6, horn: 0, gs: 20 });
  const m = r.at(0.5); assert.ok(near(Math.abs(m.phi), 180, 1e-9) && near(Math.abs(m.crab), 180, 1e-9) && m.wow === 0 && m.horn === 1 && m.gs === 15, JSON.stringify(m));
});

// ── 5. over the threshold (R3-8 and the debrief of R3-7; T-D-04, T-D-05, T-D-22; T-D-03, T-D-06 and T-D-07 are in test/papi.test.mjs) ──
const A330 = { ref: 3.0, m: { '21R': 8.60, '03R': 7.97, '21L': 8.11, '03L': 10.56 } };
test('T-D-04 the wheels when the eye crosses the threshold at MEHT, MEHT − H1: A330-300 8.60 / 7.97 / 8.11 / 10.56 m on 21R / 03R / 21L / 03L (± 0.02), under ICAO\'s wanted 9 m on the first three and over the 6 m minimum; every single-aisle type at least 12.4 m on every end', () => { withType('a330_300', () => {
  const H1 = eyeAboveWheels(AC, A330.ref, 3); assert.ok(near(H1, 11.34, 0.005), `H1 ${H1.toFixed(3)} m`);
  for (const [rw, want] of Object.entries(A330.m)) { const w = RWY_END[rw].meht - H1; assert.ok(near(w, want, 0.02), `${rw}: ${w.toFixed(3)} m`); assert.equal(w >= evEyeWheel(H1).want, rw === '03L'); assert.ok(w >= evEyeWheel(H1).min); }
  });
  // 12.43 m (A321ceo) on 03R is the least; the ATR, no narrow-body in the research's row, 16.1 m
  for (const [id, ref] of [['b737_800', 3.2], ['a320ceo', 2.5], ['a320neo', 2.5], ['a321ceo', 2.5], ['a321neo', 2.5]]) withType(id, () => { const H1 = eyeAboveWheels(AC, ref, 3); for (const rw of Object.keys(A330.m)) assert.ok(RWY_END[rw].meht - H1 >= 12.4, `${id} ${rw}: ${(RWY_END[rw].meht - H1).toFixed(3)} m`); });
});
test('T-D-05 with no flare the main wheels would touch at (RDH − H) / tan 3° on 21R: 737-800 233 m, A320ceo 221 m, A330-300 151 m (± 1)', () => {
  for (const [id, ref, want] of [['b737_800', 3.2, 233], ['a320ceo', 2.5, 221], ['a330_300', 3.0, 151]]) withType(id, () => {
    const H = eyeAboveWheels(AC, ref, 3) - M.eyeAboveBeam(AC, ref, 3), s = (gpHeight(0) - H) / Math.tan(3 * DEG);
    assert.ok(near(s, want, 1), `${id}: ${s.toFixed(1)} m`);
  });
});
test('T-D-22 ICAO Annex 14 Table 5-2: wheel clearance wanted / minimum by eye-to-wheel height: ATR 3.2 m → 9 / 4, 737-800 5.67 → 9 / 5, A330-300 11.34 → 9 / 6, light aircraft under 3 m → 6 / 3', () => {
  for (const [h, w] of [[2.5, [6, 3]], [3.2, [9, 4]], [5.67, [9, 5]], [11.34, [9, 6]]]) assert.deepEqual([evEyeWheel(h).want, evEyeWheel(h).min], w, `${h} m`);
  for (const id of ['trainer', ...LIGHT]) withType(id, () => { const h = eyeAboveWheels(AC, new Flight({ wind: SCENARIOS.calm }).trim.th * M.RAD, 3); assert.ok(h > 1 && h < 3, `${id}: eye ${h.toFixed(2)} m above the wheels`); });
});
test('the debrief of R3-7: wheels, eye and white PAPI lights over the threshold on a calm autoland: the main wheels and the eye each at their own crossing, the whites those of papiSeen from that eye, 1 or fewer on the ILS with the PAPI of the AIP, 2 with the siting matched to the ILS', (t) => {
  for (const rw of ['21R', '21L', '03L', '03R']) for (const siting of ['aip', 'ils']) {
    setPapiSiting(siting); setActiveRunway(rw);
    const f = fly({ wind: SCENARIOS.calm }), T = f.ev.thr, E = RWY_END[rw];
    const H1 = eyeAboveWheels(AC, f.trim.th * M.RAD, 3), H2 = M.eyeAboveBeam(AC, f.trim.th * M.RAD, 3);
    assert.ok(near(T.eye, gpHeight(0) + H2, 0.15), `${rw}: eye ${T.eye.toFixed(2)} m, beam + H2 ${(gpHeight(0) + H2).toFixed(2)}`);
    assert.ok(near(T.wheel, gpHeight(0) + H2 - H1, 0.3), `${rw}: wheels ${T.wheel.toFixed(2)} m, by the geometry ${(gpHeight(0) + H2 - H1).toFixed(2)}`);
    const [n, e] = M.rwyToNED(0, f.rec.at(f.ev.td.t - 5).tl); assert.equal(T.whites, papiSeen(n, e, T.eye).filter((v) => v > 0.5).length);
    assert.ok(siting === 'ils' ? T.whites === 2 : T.whites <= 1, `${rw} ${siting}: ${T.whites} white`);
    assert.ok(near(T.wheelAtMeht, E.meht - H1, 1e-9) && T.wheelAtMeht > T.need.want, `${rw}: wheels at MEHT ${T.wheelAtMeht.toFixed(2)} m`);
    if (siting === 'aip') t.diagnostic(`${rw}: wheels ${T.wheel.toFixed(2)} m, eye ${T.eye.toFixed(2)} m, ${T.whites} white, wheels at MEHT ${T.wheelAtMeht.toFixed(2)} m`);
  }
  setPapiSiting('aip'); setActiveRunway('21R');
});
test('why the PAPI read low over the threshold: with the PAPI of the AIP its place is the reason, also up to 1 dot under the path, where an eye on the beam sees no more; past that the debrief says both; only with the PAPI on the path of the eye was it right', () => {
  const why = (f) => f.ev.papiWhy(), low = (dots) => byHand({ autoThr: true }, (f) => { const a = f.ac.air; if (a.hWheel > 8) { hand(f); f.input.y = clamp((-(3 * DEG) - 0.03 * (a.gsDots + dots) - a.gamma) * 5 - a.q * 1.2, -1, 1); } else land(f); });
  // (low(dots) comes about half a dot lower still while the speed bleeds) the whites the eye would see over the threshold with the antenna on the beam: the same place, raised by the deviation measured there
  const cross = (o) => { const f = new Flight({ dist: 5556, ...o }); let on = null; while (!f.ev.done && !f.crashed && f.ac.t < 260) { f.tick(f.dt); const a = f.ac.air; if (on === null && a.s > -0.3) on = papiSeen(a.eye[0], a.eye[1], a.eye[2] - (a.antH - (FIELD.aim - a.antS) * Math.tan(FIELD.gs * DEG))).filter((v) => v > 0.5).length; } return { f, on }; };
  const says = (f) => evPapiTh(why(f)), MEHT = /^บน ILS ช่วงท้าย PAPI แสดงต่ำได้แม้อยู่ตรงแนวร่อน เพราะ MEHT สูงกว่าแนว ILS ให้ยึด ILS$/, BOTH = /^ก่อนถึงหัวทางวิ่งเครื่องต่ำกว่าแนวร่อน 1\.\d จุด ครั้งหน้าให้เพิ่มกำลังพร้อมยกหัวเล็กน้อย · บน ILS ช่วงท้าย PAPI แสดงต่ำได้แม้อยู่ตรงแนวร่อน .* ให้ยึด ILS$/;
  const on = fly({ wind: SCENARIOS.calm }); assert.ok(on.ev.thr.whites < 2 && why(on).place && !why(on).low && why(on).under < 0.1, JSON.stringify(why(on))); assert.match(says(on), MEHT);
  // 0.6 to 0.95 dot under at the most, by hand and in the Autopilot's gusty crosswinds (the first two are over the beam again as they cross)
  const half = low(0.25); assert.ok(why(half).under > 0.6 && why(half).under < 0.95 && !ids(half.ev.findings()).includes('low_on_path'), JSON.stringify(why(half))); assert.match(says(half), MEHT);
  for (const [id, seed] of [['c172s', 14], ['da40d', 14], ['trainer', 8]]) withType(id, () => { const { f, on } = cross({ wind: SCENARIOS.xl, seed }), w = why(f); assert.ok(w.under > 0.5 && w.under < 1 && f.ev.thr.whites < 2 && on < 2 && !ids(f.ev.findings()).includes('low_on_path'), `${id} ${seed}: ${JSON.stringify(w)}, on the beam ${on} white`); assert.match(says(f), MEHT); });
  const under = low(1); assert.ok(under.ev.thr.whites === 0 && why(under).low && why(under).under > 1, JSON.stringify([under.ev.thr.whites, why(under)])); assert.match(says(under), BOTH);
  const inCircuit = new Evaluator(null, { circuit: true, rec: { f: [{ t: 1, gsd: -1.2 }] } }); inCircuit.thr = { t: 1, whites: 0 }; assert.equal(inCircuit.papiWhy().low, false, 'in a circuit the 2.5° of its gate');
  setPapiSiting('tc'); try { assert.match(says(fly({ wind: SCENARIOS.calm })), MEHT); } finally { setPapiSiting('aip'); }
  setPapiSiting('ils'); try { const g = fly({ wind: SCENARIOS.calm }); assert.equal(why(g), null, '2 white'); assert.equal(says(g), ''); const u = low(0.25); assert.ok(why(u).low && !why(u).place, JSON.stringify(why(u))); assert.match(says(u), /^PAPI บอกถูก: ก่อนถึงหัวทางวิ่งเครื่องต่ำกว่าแนวร่อน 0\.\d จุด/); } finally { setPapiSiting('aip'); }
  setActiveRunway('03R'); try { assert.equal(says(fly({ wind: SCENARIOS.calm })), '', 'no ILS on 03R'); assert.match(says(low(1)), /^ก่อนถึงหัวทางวิ่ง.* เพราะ MEHT สูงกว่าแนวร่อน$/); } finally { setActiveRunway('21R'); }
});

test('a go-around with the autothrottle: the cue of the HUD stops calling for the descent as soon as the pilot climbs away, though the go-around counts only 100 ft up; back to the path on a correction from below; what is flown does not change', () => {
  const run = (o) => { const rows = []; const f = byHand({ autoThr: true, ...o }, (f) => { const a = f.ac.air, up = f.up ||= a.hWheel < 200 * FT; f.input.x = 0; f.input.y = clamp(((up ? 5 * DEG : f.guide().gammaCmd) - a.gamma) * 6 - a.q * 0.5, -1, 1); rows.push({ t: f.ac.t, h: a.hWheel / FT, vs: a.vs, dots: a.gsDots, low: f.ev.gaLow?.h, ga: !!f.ev.ga, g: f.guide().gammaCmd, c: f.cue().gammaCmd }); }); return { f, rows }; };
  const { f, rows } = run({}), climb = rows.filter((r) => r.vs > 0.5 && r.low < 200 && r.h > r.low + 30 && r.dots > 1), before = climb.filter((r) => !r.ga); assert.ok(f.ev.ga && before.length > 240, `${before.length / 240} s before it counts`);
  assert.ok(climb.every((r) => r.g < -3 * DEG && r.c >= 0 && r.c <= 3 * DEG + 1e-9), 'level to 3° up'); assert.ok(rows.filter((r) => r.vs < 0 && !r.ga).every((r) => r.c === r.g), 'on the way down the cue is the guidance');
  // pulled up close under the 500 ft gate: one cue from the moment he leaves until the go-around counts, also as he climbs back through 500 ft
  for (const id of ['trainer', 'c172s']) for (const from of [460, 495, 500]) withType(id, () => {
    const seen = [], h = byHand({ autoThr: true, dist: 5556 }, (g) => { const a = g.ac.air, up = g.up ||= a.hWheel < from * FT; hand(g); if (up) { g.input.x = 0; g.input.y = clamp((5 * DEG - a.gamma) * 6 - a.q * 0.5, -1, 1); if (!g.ev.ga) seen.push([g.leaving, a.hWheel / FT, g.ev.gaLow.h, g.cue().gammaCmd]); } });
    const k = seen.findIndex(([l]) => l), rest = seen.slice(k); assert.ok(h.ev.ga && k >= 0 && seen[k][1] < seen[k][2] + 60, `${id} from ${from} ft: leaving from ${seen[k]?.[1].toFixed(0)} ft, the lowest ${seen[k]?.[2].toFixed(0)}`);
    assert.ok(rest.at(-1)[1] > 540 && rest.every(([l, , , c]) => l && c >= 0), `${id} from ${from} ft: the cue dropped at ${rest.find(([l]) => !l)?.[1].toFixed(0)} ft`);
  });
  // regaining the path from below, however steeply, is not leaving it
  const b = new Flight({ pilot: 'man', wind: SCENARIOS.calm, dist: 2200 }); b.ac.setApproach({ dist: 2200, dh: -20 }); b.tick(b.dt); b.input.y = 0.4; let seen = 0; while (b.ac.air.gsDots < 0.2 && b.ac.t < 20) { b.tick(b.dt); if (b.ac.air.vs > 0.5) { seen++; assert.ok(!b.leaving); assert.equal(b.cue().gammaCmd, b.guide().gammaCmd); } } assert.ok(seen > 100);
  assert.ok(APP.includes("fl.cue(fl.guide())") && /flightTitle\(\{[^}]*leaving: fl\.leaving/.test(APP)); assert.match(HTML, /ระบบจะเพิ่มกำลังให้เองตามความเร็วที่ลดลง ซึ่งใช้เวลาราว 10 วินาที/);
});
test('the PAPI is not to be seen farther than the visibility: the distance from the eye, and the words and grey lights of the page', () => {
  const E = RWY_END[FIELD.rwy], at = (s) => papiDist(E.thr[0] + s * E.u[0], E.thr[1] + s * E.u[1], 40);
  assert.ok(near(at(-700), Math.hypot(700 + RWY_END['21R'].papi, 63, 39.36), 25), `${at(-700)} m`); assert.ok(at(-100) > 485 && at(-60) < 500, 'a visibility of 500 m shows it only from just before the threshold');
  assert.match(APP, /const papiFar = \(e\) => papiDist\(e\[0\], e\[1\], e\[2\]\) > visNow\(\);/); assert.match(APP, /far \? `ยังมองไม่เห็น PAPI \(ทัศนวิสัย/); assert.match(APP, /papiFar\(e\) \? \[-1, -1, -1, -1\] : papiSeen\(/);
});

// ── 6. no false alarm (seed 5; seeds 5–34 on 21R were measured in a scratch script) ──
// Every finding the Autopilot raises in the 15 kt gusty crosswind, pinned, each held to the flight itself step by step (not
// to the Recorder the rules read). The causes are the Autopilot's own: it flies Vref with no gust additive (stall_warning,
// near_stall; an owner question), and its flare and rollout laws are the trainer's (the rest; plan E5).
const RW = ['21R', '21L', '03L', '03R'];
// The trainer rolls back to the centre line at 3.3 to 4.3 m/s (0.2 to 0.3 g sideways) and stops there: a hard swerve, pinned as one.
const XL = {
  trainer: ['dir_control off_centre', 'dir_control off_centre', 'dir_control off_centre', 'dir_control off_centre'],
  c172s: ['stall_warning side_load off_centre', 'stall_warning side_load off_centre', 'stall_warning off_centre', 'stall_warning side_load off_centre'],
  c172r: ['stall_warning side_load bounce dir_control off_centre', 'stall_warning side_load bounce dir_control off_centre', 'stall_warning side_load bounce dir_control off_centre', 'stall_warning side_load off_centre'],
  da42ng: ['dir_control aileron_rollout', 'dir_control aileron_rollout', 'dir_control aileron_rollout', 'bounce dir_control'],
  da42_tae125: ['dir_control off_centre aileron_rollout', 'dir_control off_centre aileron_rollout', 'dir_control off_centre', 'dir_control off_centre'],
  da40d: ['stall_warning dir_control', 'stall_warning dir_control', 'stall_warning dir_control', 'stall_warning dir_control'],
  da40_180: ['near_stall stall_warning dir_control', 'near_stall stall_warning dir_control', 'near_stall stall_warning dir_control', 'near_stall stall_warning dir_control'],
};
// the 10 kt crosswind on 21R
const XR = { trainer: '', c172s: 'off_centre', c172r: 'off_centre', da42ng: '', da42_tae125: '', da40d: 'dir_control', da40_180: 'dir_control' };
// one flight with the largest values met on the way
function witness(rw, o) {
  const r = RWY_END[rw].r, f = new Flight(o), w = { f, horn: 0, kias: Infinity, crab: 0, away: 0, back: 0, skip: 0, noAil: 0 }; let up = 0, ail = 0;
  const xw = Math.sign(o.wind.kt * Math.sin((M.windFrom(o.wind) - FIELD.rwyHdg) * DEG));
  while (!f.ev.done && !f.crashed && f.ac.t < 400) {
    f.tick(f.dt); const a = f.ac.air, h = a.hWheel / FT, td = f.ev.td, dr = f.ac.x[3] * r[0] + f.ac.x[4] * r[1];
    if (!td) { if (f.ev.stallHorn) w.horn = Math.max(w.horn, h); if (h > 10) w.kias = Math.min(w.kias, f.ac.kias()); continue; }
    up = a.onGround ? 0 : up + f.dt; if (h > 1) w.skip = Math.max(w.skip, up);
    if (f.ac.t < td.t + 0.5 || !a.onGround || a.gs < 10 * M.KT) continue;
    w.crab = Math.max(w.crab, Math.abs(M.wrapPi(a.psi - FIELD.rwyHdg * DEG)) * M.RAD);
    if (dr * a.t > 0 && Math.abs(a.t) > 2) w.away = Math.max(w.away, Math.abs(dr)); else w.back = Math.max(w.back, Math.abs(dr));
    ail = Math.sign(f.ac.da) !== xw && a.gs > 20 * M.KT ? ail + f.dt : 0; w.noAil = Math.max(w.noAil, ail);
  }
  return w;
}
const TRUE = {
  off_centre: (w) => Math.abs(w.f.ev.td.tl) > 5, side_load: (w) => Math.abs(w.f.ev.td.drift) > 1.6 || Math.abs(w.f.ev.td.crab) > 5,
  stall_warning: (w) => w.horn > 20, near_stall: (w) => w.kias < speedsKias().Vs0 + 5, bounce: (w) => w.skip >= 0.25,
  dir_control: (w) => w.crab > 10 || w.away > 2 || w.back > 3, aileron_rollout: (w) => w.noAil >= 1.9,
};
const held = (w, found, what) => { for (const k of found) assert.ok(TRUE[k](w), `${what} ${k}: td ${JSON.stringify(w.f.ev.td)}, horn ${w.horn.toFixed(0)} ft, ${w.kias.toFixed(1)} kt, heading ${w.crab.toFixed(1)}°, away ${w.away.toFixed(1)}, back ${w.back.toFixed(1)} m/s, skip ${w.skip.toFixed(2)} s, aileron ${w.noAil.toFixed(1)} s`); };
test('no false alarm: calm autolands of the trainer and the six light types on the four ends raise no finding, nor do the trainer\'s in a 10 kt headwind or crosswind, nor the light types\' in that headwind (21R)', () => {
  for (const id of ['trainer', ...LIGHT]) withType(id, () => { for (const rw of RW) for (const w of id === 'trainer' ? ['calm', 'head', 'xr'] : rw === '21R' ? ['calm', 'head'] : ['calm']) { setActiveRunway(rw); const f = fly({ wind: SCENARIOS[w], seed: 5 }); assert.deepEqual(ids(f.ev.findings()), [], `${id} ${rw} ${w}`); } });
  setActiveRunway('21R');
});
test('no false alarm: each finding of the 15 kt gusty crosswind (seed 5, four ends) and of the 10 kt crosswind (21R) is one of the pinned ones and true of the flight itself', (t) => {
  for (const id of ['trainer', ...LIGHT]) withType(id, () => {
    for (const [rw, wind, pin] of [...RW.map((rw, i) => [rw, 'xl', XL[id][i]]), ['21R', 'xr', XR[id]]]) {
      setActiveRunway(rw); const w = witness(rw, { wind: SCENARIOS[wind], seed: 5 }), found = ids(w.f.ev.findings()), what = `${id} ${rw} ${wind}`;
      assert.equal(found.join(' '), pin, what); held(w, found, what);
      t.diagnostic(`${what} ${w.f.ev.score().total}: ${found.join(' ')} (${w.f.ev.td.tl.toFixed(1)} m, drift ${w.f.ev.td.drift.toFixed(1)} m/s, horn ${w.horn.toFixed(0)} ft, least ${w.kias.toFixed(1)} KIAS, heading ${w.crab.toFixed(1)}°, away ${w.away.toFixed(1)}, back ${w.back.toFixed(1)} m/s)`);
    }
  });
  setActiveRunway('21R');
});
test('dir_control: back towards the centre line up to 3 m/s is steering (the research flags 2 m/s either way), faster is a swerve; away from it 2 m/s, 2 m or more off; the fastest return measured in 24 gusty crosswinds (seed 108, trainer, 21R: 4.4 m/s at 70 kt) is found', () => {
  const P = { Vapp: 95, Vref: 88, VS0: 67.5, landFlap: 1, retract: true, aim: 314 };
  const mk = (y, latV) => [...Array(12)].map((_, i) => ({ t: i * 0.1, h: i < 2 ? 5 - 4 * i : 0, ias: 80, vs: i < 3 ? -100 : 0, phi: 0, theta: 3, beta: 0, crab: i > 7 ? -6 : 0, latV: i > 7 ? latV : 0, s: 320 + 4 * i, y: i > 7 ? y : 0, gsd: 0, locd: 0, flap: 1, gear: 1, thr: 0, gs: 70, wow: i < 2 ? [false, false, false] : [true, true, true], brake: 0, da: 0, xw: 0, halfWidth: 22.5 }));
  const what = (y, v) => evDetect(mk(y, v), P).map((e) => `${e.id} ${e.what} ${e.limit}`).join();
  assert.deepEqual([[4, -2.9], [4, -3.1], [-0.5, -2.2], [-0.5, -3.1], [-3, -1.9], [-3, -2.2]].map(([y, v]) => what(y, v)), ['', 'dir_control back 3', '', 'dir_control back 3', '', 'dir_control drift 2']);
  const w = witness('21R', { wind: SCENARIOS.xl, seed: 108 }), found = w.f.ev.findings(); assert.ok(w.back > 4.2 && w.away < 2 && w.crab < 10, `back ${w.back.toFixed(2)}, away ${w.away.toFixed(2)} m/s`);
  assert.ok(ids(found).includes('dir_control')); held(w, ids(found), 'seed 108');
});

// ── 7. the page ──
test('setup: a PPL/CPL choice, PPL by default, kept per viewer, in the brief with its touchdown window and gate speeds, and handed to the flights', () => {
  assert.match(HTML, /<div class="seg" id="segLevel"><button type="button" data-level="ppl">PPL<\/button><button type="button" data-level="cpl">CPL<\/button><\/div>/);
  assert.match(HTML, /id="levelTxt"/);
  assert.match(APP, /store\.get\('afl-level', 'ppl'\)/); assert.match(APP, /store\.set\('afl-level', app\.train\.level\)/); assert.match(APP, /Object\.hasOwn\(EV_LEVEL, app\.train\.level\)/, 'a stored value that is not a standard falls back');
  assert.match(APP, /function newTraining\(\) \{ const o = flightOpts\(\), f = new Flight\(\{ \.\.\.o, level: app\.train\.level \}\);/); assert.equal((APP.match(/app\.flight = newTraining\(\);/g) || []).length, 2, 'the preview and the flight');
  assert.ok(APP.includes("$('#levelTxt').textContent = evLevelTh(app.train.level, V) + levelNote();")); assert.equal((APP.match(/levelNote\(\)/g) || []).length, 2, 'on an airliner the setup and the debrief say that the standard is the light aircraft\'s');
  // the text says what is scored: Vapp −5 at the gates, Vref −5 at 50 ft, and the touchdown limit
  const wind = { rel: 0, kt: 15, W20: 0 }, said = (level, o) => { const V = new Approach({ wind, ...o }), t = evLevelTh(level, V), m = t.match(/จุดตรวจ Vapp ([−+][\d.]+) ถึง ([−+][\d.]+) kt .*ตั้งแต่ Vref ([−+][\d.]+) ถึง Vapp ([−+][\d.]+) kt และต้องแตะพื้นไม่เร็วกว่า Vapp −5 kt/), ev = new Evaluator(V, { level });
    const n = (x) => +x.replace('−', '-'), b = [...ev.speedBand(300), ...ev.speedBand(15)]; [V.Vapp + n(m[1]), V.Vapp + n(m[2]), V.Vref + n(m[3]), V.Vapp + n(m[4])].forEach((x, i) => assert.ok(near(x, b[i], 0.0501), `${t} against ${b}`)); return t; };   // the text rounds to 0.1 kt
  assert.equal(said('ppl', { atOn: true }), 'PPL: แตะพื้นเลยจุดที่แนวร่อนตัดพื้นไม่เกิน 400 ft (122 ม.) และความเร็วที่จุดตรวจ Vapp −5 ถึง +10 kt ตามมาตรฐานสอบบินของ FAA (ACS) · แตะก่อนจุดนั้นได้ 30 ม. (ค่าประมาณ) · ต่ำกว่า 200 ft ลดความเร็วเข้าหา Vref ได้ คะแนนความเร็วที่ 50 ft จึงเต็มตั้งแต่ Vref −5 ถึง Vapp +10 kt และต้องแตะพื้นไม่เร็วกว่า Vapp −5 kt (เกณฑ์ของโปรแกรม)');
  assert.match(said('cpl', { atOn: false }), /^CPL: .* 200 ft \(61 ม\.\)/);
  // a gust: on the top of the band with the autothrottle, in the Vapp shown with the throttle in hand; the limits in the text are those of the Evaluator
  for (const level of ['ppl', 'cpl']) { assert.match(said(level, { atOn: true, gust: 12 }), / · ลมกระโชกแรงกว่าลมเฉลี่ย 12 kt ขีดบนจึงบวกครึ่งหนึ่ง.*ไม่เกิน 10 kt/); assert.match(said(level, { atOn: false, gust: 13 }), /13 kt และคุณคุมคันเร่งเอง Vapp ที่แสดงจึงบวกครึ่งหนึ่ง/); }
  for (const id of ['c172s', 'b737_800', 'atr72_600', 'a320ceo']) withType(id, () => { for (const atOn of [true, false]) for (const gust of [0, 12]) said('ppl', { atOn, gust }); });
  assert.match(HTML, /ถ้าเปิดไว้ ทำ go-around โดยดึงคันให้เครื่องไต่/);
  assert.match(APP, /evWindow\(FIELD\.aim, app\.train\.level\)/); assert.match(APP, /new Evaluator\(V, \{ level: app\.train\.level \}\)\.speedBand\(/);
});
test('live and debrief: the gate rows follow the flight\'s own gates and speed band, bank is one of them, and none of the old figures is left (200 ft gate, Vref −5/+20, 300–600 m, TDZ 350–600 m)', () => {
  assert.match(APP, /for \(const g of f\.ev\.gateFt\)/); assert.match(APP, /f\.ev\.speedBand\(a\.hWheel\)/); assert.match(APP, /EV_TH\.bank_final_deg/); assert.match(APP, /EV_WHY\[/);
  assert.match(APP, /f\.ev\.profile\(\)\.sinkLow/, 'the live sink limit is the one of the finding below 300 ft');
  assert.match(HUD, /evWindow\(FIELD\.aim, fl\.ev\.level\)/);
  for (const [n, s] of [['90-app.js', APP], ['80-hud.js', HUD], ['template.html', HTML]]) assert.ok(!/g200|200 ft แบบเสถียร|−5\/\+20|X\(350\)|300–600|350–600|300 ถึง 600/.test(s), n);
});
test('debrief: the findings (three first, the rest folded), the speed at 50 ft and the touchdown against Vref, the wheels, eye and PAPI over the threshold, and the line that the PAPI may read low at the end of an ILS', () => {
  for (const id of ['scStd', 'finds', 'findBlk', 'findH', 'thrBlk', 'thrRows', 'thrNote', 'papiLow']) assert.match(HTML, new RegExp(`id="${id}"`), id);
  assert.ok(APP.includes("$('#papiLow').hidden = !($('#papiLow').textContent = evPapiTh(f.ev.papiWhy()));"));
  assert.match(APP, /ความเร็วที่ 50 ft \/ ตอนแตะพื้น/); assert.ok(APP.includes("d1 = fmt(td.ias) === fmt(S.tdMax) ? 1 : 0, slowTd = td.ias > S.tdMax ? `แตะพื้นเร็วไป${d1 ? ` (${td.ias.toFixed(1)})` : ''} เต็มคะแนนต้องไม่เกิน ${S.tdMax.toFixed(d1)}`"), 'one decimal when both speeds round to the same number'); assert.match(APP, /เกณฑ์บางข้อเป็นค่าประมาณของโปรแกรม/); assert.match(APP, /ไม่ใช่เกณฑ์ของนักบิน/);
  assert.match(APP, /f\._everMan && f\.opts\.assist && f\.opts\.autoThr \? Object\.entries\(EV_OFF_AT\)/); assert.ok(Object.entries(EV_OFF_AT).every(([k, v]) => EV_RULES[k].phase === 'go_around' && /[ก-๙]/.test(v)));
  assert.match(APP, /evHead\(/); assert.match(APP, /evText\(/); assert.match(APP, /EV_OFF/); assert.match(APP, /ev\.v50/); assert.match(APP, /Vref/);
});
test('a deviation in dots is words: the side, never a sign or -0.0', () => {
  assert.deepEqual([evDev(0.04, 'ขวา', 'ซ้าย'), evDev(-0.04, 'ขวา', 'ซ้าย'), evDev(0.3, 'ขวา', 'ซ้าย'), evDev(-1.25, 'สูง', 'ต่ำ'), evDev(0.3, 'สูง', 'ต่ำ')], ['ตรงแนว', 'ตรงแนว', 'ขวา 0.3 จุด', 'ต่ำ 1.3 จุด', 'สูง 0.3 จุด']);
});
test('the live rows of 90-app.js name the side the aircraft is on, and say when the flaps are not set', () => {
  const src = APP.slice(APP.indexOf('  function gateRows('), APP.indexOf('  // The findings of the 41 rules'));
  const gateRows = new Function('AC', 'FT', 'FIELD', 'EV_TH', 'EV_WHY', 'evDev', 'RAD', 'fmt', 'fmtVs', 'spdUnit', 'cfgRow', `${src}\nreturn gateRows;`)(M.AC, FT, FIELD, EV_TH, EV_WHY, evDev, 1 / DEG, String, String, () => 'KIAS', new Function(`${fs.readFileSync(new URL('../src/87-flow.js', import.meta.url), 'utf8')}\nreturn cfgRow;`)());
  const row = (right, up, flaps, name, away = false) => {   // the aircraft moved right of the centre line and above the path, m; away: in a go-around
    const f = new Flight({ wind: SCENARIOS.calm, pilot: away ? 'man' : 'ap' }), ac = f.ac, E = RWY_END[FIELD.rwy], el = {};
    ac.x[0] += E.r[0] * right; ac.x[1] += E.r[1] * right; ac.x[2] -= up; ac.flaps = flaps; ac.updateAir(); if (away) f.ev.ga = { t: 0, h: 200 }; gateRows(el, f, true);
    return el.innerHTML.split('<div class="gate"').find((r) => r.includes(name)).match(/data-s="(\w*)".*<em>(.*)<\/em>/).slice(1).join(' ');
  };
  assert.match(row(60, 0, 1, 'LOC'), /^ok ขวา 0\.\d จุด$/); assert.match(row(-300, 0, 1, 'LOC'), /^bad ซ้าย \d\.\d จุด$/); assert.equal(row(0, 0, 1, 'LOC'), 'ok ตรงแนว');
  assert.match(row(0, 20, 1, 'G/S'), /^ok สูง 0\.\d จุด$/); assert.match(row(0, -80, 1, 'G/S'), /^bad ต่ำ \d\.\d จุด$/);
  assert.deepEqual([row(0, 0, 1, 'แฟลป'), row(0, 0, 0, 'แฟลป'), row(0, -150, 0, 'แฟลป')], ['ok ครบ', ' แฟลปกำลังกาง', 'bad แฟลปกำลังกาง'], 'no fault yet 200 ft and more above the first gate');
  // wheels at 10 m far before the aim point: low on the path for the trainer, the flare of the 737, which says nothing about the path
  const at10 = () => row(0, 10 - new Flight({ wind: SCENARIOS.calm }).ac.air.hWheel, 1, 'G/S');
  // a pilot who goes around takes the flaps in and leaves the path: no fault, and no number of dots from it
  assert.deepEqual([row(0, -150, 0, 'แฟลป', true), row(0, 400, 1, 'G/S', true)], [' แฟลปกำลังกาง', ' —']);
  assert.match(at10(), /^bad ต่ำ /); withType('b737_800', () => assert.equal(at10().trim(), '—'));
});
test('the HUD reads on any background: a dark casing under each line and figure, no glow', () => {
  const { hudStroke, hudText } = new Function('THREE', `${HUD}\nreturn { hudStroke, hudText };`)({ Vector3: class {} });
  const log = [], ctx = { strokeStyle: 'green', fillStyle: 'green', lineWidth: 1.6, stroke() { log.push(['stroke', this.strokeStyle, this.lineWidth]); }, strokeText() { log.push(['strokeText', this.strokeStyle]); }, fillText() { log.push(['fillText', this.fillStyle]); }, setLineDash(d) { log.push(['dash', d.length]); } };
  hudStroke(ctx, 1);
  assert.deepEqual(log.splice(0), [['stroke', 'rgba(0,16,6,0.6)', 3.6], ['stroke', 'green', 1.6]]);
  hudText(ctx, 1, '5', 0, 0);
  assert.deepEqual(log, [['dash', 0], ['strokeText', 'rgba(0,16,6,0.6)'], ['fillText', 'green']]);
  assert.deepEqual([ctx.strokeStyle, ctx.lineWidth], ['green', 1.6], 'colour and width are put back');
  assert.doesNotMatch(HUD.slice(HUD.indexOf('function drawHUD'), HUD.indexOf('function diamond')), /shadow/);
});
test('the grey small print keeps 4.5:1 on the three inks', () => {
  const hex = (n) => HTML.match(new RegExp(`--${n}: (#[0-9a-f]{6})`))[1], lum = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4)).reduce((s, c, k) => s + [0.2126, 0.7152, 0.0722][k] * c, 0);
  for (const ink of ['ink', 'ink-2', 'ink-3']) assert.ok((lum(hex('dim')) + 0.05) / (lum(hex(ink)) + 0.05) >= 4.5, ink);
});
test('the page beside the flight: what a learner needs stays in sight and says what is true', () => {
  // the speed tile is green inside the band the flight is judged by
  assert.match(APP, /\[fl\.run\.kias - 10, fl\.run\.kias \+ 10\] : V\.leg \? \[V\.cmd - 10, V\.cmd \+ 10\] : fl\.ev\.speedBand\(a\.hWheel\); iasEl\.className = fl\.ev\.td \? '' : ias >= lo && ias <= hi \? 'ok' : 'am';/); assert.doesNotMatch(APP, /Math\.abs\(ias - V\.cmd\)/);
  // the bank row of a circuit gives the limit of the leg flown (20° on the climb and the turn onto crosswind of the DA40s)
  assert.match(APP, /เอียงไม่เกิน \$\{bankLimit\(c, at\.i\)\}°/);
  // a new pane starts at its heading; the start of a flight stays in sight, long texts are folded; a flight can be left
  assert.match(APP, /const toTop = \(\) => \{ \$\('#panel'\)\.scrollTop = 0; window\.scrollTo\(0, 0\); \};/); assert.match(APP, /function showTrainPane\(which\) \{[^\n]*toTop\(\); \}/);
  assert.match(HTML, /\.startbar \{ position: sticky; bottom: 0;/); assert.match(HTML, /<div class="startbar"><p id="startTxt"><\/p><button class="primary" id="btnStart"/);
  for (const id of ['typeNote', 'levelTxt', 'papiSiteTxt']) assert.match(HTML, new RegExp(`<details class="more"[^>]*><summary>[^<]+</summary><p class="hint" id="${id}">`), id);
  assert.match(APP, /\$\('#btnSetup'\)\.onclick = \$\('#btnLeave'\)\.onclick = /); assert.match(HTML, /id="btnRestart"[^>]*>เริ่มใหม่<\/button><button class="ghost" id="btnLeave" type="button">เปลี่ยนสถานการณ์</);
  // who flies is written again at every change of hands, the throttle keys when the throttle is the pilot's, every pause, and "to the threshold" apart from the throttle's THR
  assert.match(APP, /function refreshLive\(\) \{ writeEyebrow\(\);/); assert.match(APP, /คันเร่ง: คีย์ = เพิ่ม, - ลด · Q\/E หางเสือ · B เบรก/); assert.match(APP, /app\.train\.state === 'fly' && !app\.train\.warp\) pauseMsg = true;/); assert.match(HTML, /<small>ถึง THR<\/small><b id="iDist">/);
  // a replay hides the instruments of the flight that ended, and gives the camera back
  assert.match(APP, /\$\('#fma'\)\.hidden = \$\('#instr'\)\.hidden = app\.train\.state === 'replay';/); assert.equal((APP.match(/replayOver\(\)/g) || []).length, 2, 'defined, and called at its end; a new flight, the setup and the training tab choose the camera with startCam');
  // no stopping distance off the runway, and the touchdown point against the window
  assert.match(APP, /off \? mRow\(off\.over \? 'เลยปลายทางวิ่งก่อนหยุด' : 'ออกนอกทางวิ่งก่อนหยุด', off\.rest \? `หยุดที่/); assert.match(APP, /excursion: e\.over \? 'เลยปลายทางวิ่ง \(overrun\)' : 'ออกนอกทางวิ่ง'/); assert.match(APP, /off: out && eventTh\(out\) \}/); assert.match(APP, /สั้นกว่าช่วงเต็มคะแนน/); assert.match(APP, /ยาวกว่าช่วงเต็มคะแนน/);
  // … and on a phone it brings the picture back into sight: its button is far down the page. The panel of a wide screen stays
  assert.match(APP, /\$\('#btnReplay'\)\.onclick = \(\) => \{\s*const f = app\.flight; if \([^\n]*\) return;(?:(?!\n  \};)[^])*intoSight\(viewport\); toast\(replayText\(f\)\);\n  \};/);
  // the line beside the start button names what tells two flights apart: the end a circuit lands on, the weather in use, a visibility under 5 km
  const start = APP.match(/\$\('#startTxt'\)\.textContent = ([^\n]*);/)[1]; for (const part of ['`${circ.name} ลง ${FIELD.rwy}`', "app.wxs && app.wxs.label + (imcNow() ? ' (IMC)' : '')", 'visNow() < 5000 && `ทัศนวิสัย ${wxVisTh(visNow())}`']) assert.ok(start.includes(part), part);
  // a phone: the trim row in a portrait window, the circuit panel without its map in a short one, the panel left of the throttle rail on its side
  assert.match(HTML, /@media \(max-width: 560px\) \{ \.trm \{ right: 84px; bottom: 120px;/, 'at every height: the column would lie over the altitude and the vertical speed'); assert.match(HTML, /@media \(max-width: 560px\) and \(max-height: 720px\) \{ \.viewport:has\(\.thr\.on\) \.circ \.cmap \{ display: none; \} \}/);
  assert.match(HTML, /\.viewport:has\(\.thr\.on\) \.circ \{ right: 80px; \}/); assert.match(HTML, /@media \(max-width: 380px\) \{ \.circ \{ width: 140px; \} \}/); assert.match(HTML, /\.cmap text \{[^}]*font-size: 11px;/);
  // the HUD: figures on a plate, the pitch ladder clear of the heading tape, the flight path marker and flight director over the
  // plates and under the figures (in a crosswind they lie on a box on a narrow screen: a plate drawn after them would hide them, and they the figures)
  const at = ['box(w * 0.24', 'box(w * 0.76', 'ctx.arc(p[0], p[1]', 'if (ra && !onBox)', 'for (const f of figs) f();'].map((s) => HUD.indexOf(s)); assert.ok(at.every((v, i) => v > (at[i - 1] ?? 0)), `plates, marker, figures: ${at}`);
  assert.match(HUD, /ctx\.rect\(0, hy \+ 40 \* dpr, w, Math\.max\(0, foot - hy - 40 \* dpr\)\); ctx\.clip\(\);/); assert.match(HUD, /ctx\.fillStyle = 'rgba\(4,12,8,0\.62\)'; ctx\.fillRect\(/);
});
test('the texts of the debrief: every finding has a title, most a figure, and what to do next time, in Thai with no plan code; three come first, one that only repeats a worse one waits', () => {
  const e = (id, more = {}) => ({ id, t: 0, h: 100, value: 1, limit: 1, sev: EV_RULES[id].sev, pts: EV_RULES[id].pts, why: ['spd'], gate: 500, what: 'crab', ...more });
  for (const id of Object.keys(EV_RULES)) { const x = evText(e(id, { ias: 80, band: 79 })); assert.ok(/[ก-๙]/.test(x.title) && /[ก-๙]/.test(x.fix) && !/undefined|NaN/.test(x.title + x.seen + x.fix) && x.title.length <= 48 && x.fix.length <= 90, `${id}: ${x.title} | ${x.seen} | ${x.fix} (${x.title.length}, ${x.fix.length})`); }
  assert.deepEqual([evText(e('side_load')).ded, evText(e('nose_first')).ded, evText(e('bounce')).ded], [0, 0, 8], 'what the attitude points already hold is not deducted again');
  const { head, rest } = evHead(['continued_unstable', 'near_stall', 'unstable_500', 'unstable_300', 'stall_warning', 'bounce', 'off_centre'].map((id) => e(id)));
  assert.deepEqual([ids(head), ids(rest)], [['continued_unstable', 'near_stall', 'bounce'], ['unstable_500', 'unstable_300', 'stall_warning', 'off_centre']]);
  for (const o of Object.values(EV_OFF)) assert.ok(/[ก-๙]/.test(o.need) && !/\b[A-Z]\d\b/.test(o.need) && /^[A-Z]\d/.test(o.plan), JSON.stringify(o));
});
