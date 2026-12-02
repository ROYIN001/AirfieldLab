// Glide path held through the Vapp → Vref bleed (the Autopilot's speed-bleed feed-forward, 2026-12-01).
// Outer bound, sourced: a stabilised approach keeps the ILS within 1 dot (FSF ALAR BN 7.1 [K1], Airbus FOBN "Flying
// Stabilized Approaches" [K3]), G/S 1 dot = 0.36° (EASA CS-AWO signal-in-space
// model [O43]). Inner bands: our own regression pins (estimates, not certification limits: no public source in the research
// gives a G/S tracking tolerance at a height). Before the fix the antenna sank 0.5 to 1.5 m under the beam over the last
// 700 m in calm air (trainer 1.48 m, 0.7 dot at the threshold), inside the 1-dot gate, so only the pins catch it.
// Sources by file: [K1] and [K3] are defined in docs/research/03-airliners/10-fctm-technique.md; [O43] in
// docs/research/03-airliners/09-afcs-autoland.md (§3.9.4).
// The second test pins the hand-back reset in Flight.setPilot('ap') (`this.ap.clW = this.ap.vF = null`): without it the
// feed-forward carries its old weight and speed estimates over the hand-flown part and thBias steps (measured 0.289°
// in the first tick after the hand-back, 0.001° with the reset; the bound is 0.02°, an own regression pin).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
const { Flight, SCENARIOS, setActiveRunway, setAircraft, gpHeight, FT, DEG } = M;
const card = (id) => JSON.parse(fs.readFileSync(new URL(`../data/aircraft/${id}.json`, import.meta.url), 'utf8'));
function fly(id, rwy) {
  setAircraft(card(id)); setActiveRunway(rwy);
  const f = new Flight({ wind: SCENARIOS.calm, pilot: 'ap', seed: 5 });
  let lo = 0, hi = 0, thr = null, dots = 0;
  while (f.ac.t < 300 && !f.ev.done && !f.crashed) {
    f.tick(f.dt); const a = f.ac.air, e = a.antH - gpHeight(a.antS);
    if (f.ap.mode === 'APP' && a.s > -700) { lo = Math.min(lo, e); hi = Math.max(hi, e); }   // antenna vs beam, last 700 m
    if (thr === null && a.antS >= 0) thr = e;                                                  // over the threshold
    if (f.ap.mode === 'APP' && a.hWheel > 15 && a.hWheel < 500 * FT) dots = Math.max(dots, Math.abs(a.gsDots));
  }
  return { lo, hi, thr, dots };
}
test('calm autoland, seed 5: the antenna stays on the beam through the Vapp → Vref bleed (trainer on four ends, every bleeding type on 21R)', (t) => {
  try {
    for (const rwy of ['21R', '21L', '03L', '03R']) {
      const r = fly('trainer', rwy);
      t.diagnostic(`trainer ${rwy}: ${r.lo.toFixed(3)} … ${r.hi.toFixed(3)} m, ${r.thr.toFixed(3)} m over THR, max |G/S| ${r.dots.toFixed(3)} dot`);
      assert.ok(r.lo > -0.15 && r.hi < 0.15 && Math.abs(r.thr) < 0.1 && r.dots < 1, `trainer ${rwy}: ${JSON.stringify(r)}`);
    }
    for (const id of ['c172s', 'c172r', 'da42_tae125', 'b737_800', 'a320ceo', 'a320neo', 'a321ceo', 'a321neo']) {
      const r = fly(id, '21R');
      t.diagnostic(`${id} 21R: ${r.lo.toFixed(3)} … ${r.hi.toFixed(3)} m, ${r.thr.toFixed(3)} m over THR, max |G/S| ${r.dots.toFixed(3)} dot`);
      assert.ok(r.lo > -0.45 && r.hi < 0.45 && r.dots < 1, `${id} 21R: ${JSON.stringify(r)}`);
    }
  } finally { setAircraft(card('trainer')); setActiveRunway('21R'); }
});

test('hand-back to the autopilot restarts the speed-bleed feed-forward: thBias does not step (trainer, 21R, calm, seed 5)', () => {
  try {
    setAircraft(card('trainer')); setActiveRunway('21R');
    const f = new Flight({ wind: SCENARIOS.calm, pilot: 'ap', seed: 5 });
    let state = 0, b0 = null, step = null;
    while (f.ac.t < 300 && !f.ev.done && !f.crashed) {
      const h = f.ac.air.hWheel;
      if (state === 0 && h < 100) { f.opts.assist = f.opts.autoThr = true; f.setPilot('man'); state = 1; }      // hand-flown, no stick input
      else if (state === 1 && h < 40) { f.setPilot('ap'); b0 = f.ap.thBias; state = 2; f.tick(f.dt); step = Math.abs(f.ap.thBias - b0); continue; }
      f.tick(f.dt);
    }
    assert.equal(state, 2, 'the hand-back happened');
    assert.ok(step < 0.02 * DEG, `thBias stepped ${(step / DEG).toFixed(3)}° in the first tick after the hand-back`);
    assert.ok(!f.crashed, 'no crash after the hand-back');
    assert.ok(f.ev.td, 'touched down');
  } finally { setAircraft(card('trainer')); setActiveRunway('21R'); }
});
