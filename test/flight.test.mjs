// The app's starting trim, a parked aircraft, and the autopilot landing in every wind scenario (seed 5).
// Floors sit at or just under the values measured with plan D2's card and plan D3's Evaluator (FLOOR and REF below),
// so an unintended change fails (research round 1,
// docs/research/01-flight-physics/10-validation.md §10.7: acceptance limits plus a narrow regression band).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
const { Flight, SCENARIOS, KT, DEG, AC, G0, FIELD, setAircraft } = M;

test('setApproach starts in trim (T-V-01): |a_NED| < 0.05 m/s², |ω̇| < 1e-6 rad/s², at Vapp', () => {
  const f = new Flight({ wind: SCENARIOS.calm });
  const d = new Float64Array(13); f.ac.deriv(f.ac.x, d);
  const a = Math.hypot(d[3], d[4], d[5]), w = Math.hypot(d[10], d[11], d[12]);
  assert.ok(a < 0.05 && w < 1e-6, `|a_NED| ${a.toFixed(4)}, |ω̇| ${w.toExponential(2)}`);
  // B2 numerical trim: the old linear formula left 0.027 m/s² here (it left out the lift of T·sin α), Newton ~1e-10
  assert.ok(a < 1e-8 && f.trim.ok, `B2: |a_NED| ${a.toExponential(2)}`);
  assert.ok(Math.abs(f.ac.air.ias / KT - AC.Vapp) < 0.5, `IAS ${(f.ac.air.ias / KT).toFixed(1)} kt`);
});

test('parked: the gear carries the weight, no drift in 6 s', () => {
  const f = new Flight({ wind: SCENARIOS.calm }); f.ac.setParked(0, 0, 30 * DEG);
  for (let i = 0; i < 240 * 6; i++) f.ac.step(1 / 240);
  const a = f.ac.air, sum = a.load.reduce((s, v) => s + v, 0) / (AC.m * G0);
  assert.ok(Math.abs(sum - 1) < 0.01, `gear load ${sum.toFixed(3)} × weight`);
  assert.ok(a.gs < 0.05, `ground speed ${a.gs.toFixed(4)} m/s`);
});

// Plan C7 (research round 3 task item 6, R3-6): setParked stands every type on its own wheels, the static equilibrium of
// its card's gear (src/20-flight.js). The old fixed start (d −1.30 m, θ 0.5°, the trainer's) dropped the DA40s 0.45 m
// and threw the airliners over (their struts started up to 2.8 m into the ground). The airliners' CG height against the
// research's gear.geometry.cg_height_parked (05-airport-geometry.md §3.5.7: A320 2.71 m from FlyByWire's static CG
// height, the others estimates) within 0.12 m (the A321s, which the research gives the A320's height, sit 0.09–0.11 m
// lower on their struts); the parked pitch is the gear's (research: FBW −0.2°, 737 model ≈ +0.3°,
// both low confidence), printed only.
test('parked on every type (plan C7): at rest in equilibrium on all three wheels, no drift in 6 s; the airliners at the research\'s parked CG height', (t) => {
  const dir = new URL('../data/aircraft/', import.meta.url), cards = fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort();
  try {
    for (const c of cards) {
      const card = JSON.parse(fs.readFileSync(new URL(c, dir), 'utf8')); setAircraft(card);
      const f = new Flight({ wind: SCENARIOS.calm }); f.ac.setParked(0, 0, 30 * DEG);
      const d = new Float64Array(13); f.ac.deriv(f.ac.x, d);
      assert.ok(Math.abs(d[5]) < 1e-6 && Math.abs(d[11]) < 1e-6, `${c}: at rest ẇ ${d[5].toExponential(2)} m/s², q̇ ${d[11].toExponential(2)} rad/s²`);
      const h0 = -f.ac.x[2], th0 = f.ac.air.theta / DEG;
      for (let i = 0; i < 240 * 6; i++) f.ac.step(1 / 240);
      const a = f.ac.air, sum = a.load.reduce((s, v) => s + v, 0) / (AC.m * G0);
      assert.ok(a.wow.every(Boolean) && Math.abs(sum - 1) < 0.01, `${c}: on ${a.wow.filter(Boolean).length} wheels, gear load ${sum.toFixed(3)} × weight`);
      // the throttle spools from 0 to idle in about 1 s (Aircraft.step) and the brakes' tanh friction holds no static
      // load, so every type creeps forward a little, as the trainer did before (≤ 0.012 m/s), and the brake force at the
      // wheels, below the CG, leans it nose down (the trainer 0.14°, the others under 0.02°)
      assert.ok(Math.abs(-f.ac.x[2] - h0) < 0.002 && Math.abs(a.theta / DEG - th0) < 0.2 && a.gs < 0.05, `${c}: moved ${(-f.ac.x[2] - h0).toFixed(4)} m, ${(a.theta / DEG - th0).toFixed(4)}°, ${a.gs.toFixed(4)} m/s`);
      const hp = card.gear.geometry?.cg_height_parked?.v;
      const rp = c.startsWith('a3') || c.startsWith('b7') || c.startsWith('atr') ? JSON.parse(fs.readFileSync(new URL(`../docs/research/03-airliners/params-${c.replace('.json', '').replace(/_/g, '-')}.json`, import.meta.url), 'utf8')).gear.geometry.cg_height_parked.v : hp;
      if (rp !== undefined) assert.ok(Math.abs(h0 - rp) <= 0.12, `${c}: CG ${h0.toFixed(3)} m above the ground parked (research ${rp})`);
      t.diagnostic(`${c}: CG ${h0.toFixed(3)} m, θ ${th0.toFixed(2)}°${rp !== undefined ? ` (research CG ${rp} m)` : ''}`);
    }
  } finally { setAircraft(JSON.parse(fs.readFileSync(AIRCRAFT_CARD, 'utf8'))); }
});

// acceptance: score floors at or just under the measured scores (calm 100, head 100, xr 97, xl 80, on its floor); a floor is
// lowered only when a new rule takes points for something the flight really does. Regression band: touchdown point and sink rate (seed 5, 21R); an intended change to the autopilot or the
// model updates REF in the same PR. REF is plan D2's: the trainer card takes trainer_r2's drag, CLmax, power and idle thrust 0
// (test/types.test.mjs) and its own throttle closing time in the flare (AC.thrClose 5 s, test/aircraft.test.mjs), scores
// unchanged; before it (glide-path fix, 2026-12-01) calm 346.4/−133.7, head 330.6/−159.9, xr 347.2/−119.3, xl 390.2/−63.3.
// With trainer_r2 and the old 2.5 s, xl scored 88 (365.1 m), under its floor. Plan D3 scores the speed over the threshold (50 ft)
// and not at the touchdown: head 96 → 100 though it still touches about 10 kt under Vref, because the log-law wind sheds the
// headwind in the last 50 ft (input for the flare re-tune, E5; the debrief shows the figure); calm 100 and xr 97 did not move. xl 90 → 80, floor 90 → 80:
// the flight is the same, but dir_control now counts its rollout, back to the centre line at 4.2 m/s (0.3 g sideways; plan E5).
const FLOOR = { calm: 97, head: 97, xr: 95, xl: 80 };
const REF = { calm: { s: 341.5, fpm: -154.9 }, head: { s: 329.3, fpm: -176.9 }, xr: { s: 343.8, fpm: -138.8 }, xl: { s: 389.1, fpm: -82.0 } };
for (const [key, sc] of Object.entries(SCENARIOS)) {
  test(`autoland, ${key} (${sc.label}): lands, stops on the runway, score ≥ ${FLOOR[key]}`, () => {
    const f = new Flight({ wind: sc, pilot: 'ap', seed: 5 });
    let maxLoc = 0;
    while (f.ac.t < 260 && !f.ev.done && !f.crashed) { f.tick(f.dt); const a = f.ac.air; if (a.h > 20) maxLoc = Math.max(maxLoc, Math.abs(a.locDots)); }
    const td = f.ev.td, s = f.ev.score();
    assert.ok(!f.crashed && td && td.onRunway, `crashed ${f.crashed}, touchdown ${td ? td.s.toFixed(0) + ' m' : 'none'}`);
    assert.ok(f.ev.done && f.ev.stopS != null && f.ev.stopS <= FIELD.rwyLen, `stopped ${f.ev.stopS != null ? f.ev.stopS.toFixed(0) + ' m' : 'no'}`);
    assert.deepEqual(f.ev.events.map((e) => e.k), []);
    assert.deepEqual(Object.keys(f.ev.gates).sort(), ['g300', 'g500']);
    assert.ok(Object.values(f.ev.gates).every((g) => g.ok), `gates ${JSON.stringify(f.ev.gates)}`);
    assert.ok(maxLoc < 0.1, `localiser ${maxLoc.toFixed(2)} dots above 20 m`);
    assert.ok(s.total >= FLOOR[key], `score ${s.total}: ${s.findings.map((e) => e.id)}`);
    assert.ok(Math.abs(td.s - REF[key].s) <= 25 && Math.abs(td.vsFpm - REF[key].fpm) <= 30, `touchdown ${td.s.toFixed(1)} m (ref ${REF[key].s} ± 25), ${td.vsFpm.toFixed(1)} fpm (ref ${REF[key].fpm} ± 30)`);
  });
}
