// A robot pilot that follows the flight director through the pilot laws: ASSIST (attitude command, auto-rudder,
// auto-throttle; what a phone player gets) and DIRECT (raw controls, with rudder pedals as on a keyboard or gamepad;
// the touch controls have no rudder), calm and 15 kt gusty crosswind. On the runway the DIRECT robot steers with the
// pedals (before this it held the sideslip rudder law on the ground and ran off the side in the crosswind). The score
// floor here is a loose 50 (the robot is not a good pilot). Since plan D1 DIRECT has no auto-trim: the robot flies with
// the stick and trims it back to the centre itself, as a pilot with the trim keys does. Measured with plan D2's
// card (idle thrust 0, more drag): calm ASSIST 68, DIRECT 77, xl ASSIST 72, DIRECT 67 (before 69, 81, 71, 84: this robot chops
// the throttle at 5 m and has no feel for the higher sink, 533 fpm at the touchdown in xl). Then the autopilot's touchdown attitude.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M } from './harness.mjs';
const { Flight, SCENARIOS, KT, DEG, RAD, FIELD, wrapPi } = M;
const cl = (v) => Math.max(-1, Math.min(1, v));

function robot(sc, assist, onRoll = null) {
  const f = new Flight({ wind: sc, pilot: 'man', assist, autoThr: assist, seed: 3, dh: 25, dtl: 60 });
  const crs = FIELD.rwyHdg * DEG;
  let maxPhi = 0;
  while (f.ac.t < 260 && !f.ev.done && !f.crashed) {
    const a = f.ac.air, g = f.ap.guidance();
    if (assist) {
      f.input.x = cl(g.phiCmd / (33 * DEG));
      // pitch: steer flight path toward the FD (proportional), flare by hand below 6 m
      let gCmd = g.gammaCmd; if (a.hWheel < 6) gCmd = Math.asin(-(0.25 + a.hWheel / 2.4) / a.V);
      f.input.y = cl((gCmd - a.gamma) * 6 - a.q * 0.5);
    } else {
      f.input.x = cl((g.phiCmd - a.phi) * 2.5 - a.p * 0.6);
      let gCmd = g.gammaCmd; if (a.hWheel < 6) gCmd = Math.asin(-(0.25 + a.hWheel / 2.4) / a.V);
      const thCmd = a.theta + (gCmd - a.gamma) * 1.5;
      f.input.y = cl((thCmd - a.theta) * 3 - a.q * 1.2);
      f.input.trim = a.hWheel > 15 && Math.abs(f.input.y) > 0.03 ? Math.sign(f.input.y) : 0;   // it trims the stick to the centre itself (plan D1)
      f.input.rud = cl(a.beta * 2.0);
      const err = (a.hWheel > 15 ? 95 : 88) - a.ias / KT; f.input.thr = Math.max(0.05, Math.min(1, 0.25 + err * 0.04));
      if (a.hWheel < 5) f.input.thr = 0.05;
      if (a.onGround) {   // rollout: wings level, pedals keep the nose on the runway heading, steady braking
        f.input.brake = 0.4; f.input.y = 0; f.input.trim = 0; f.input.x = cl(-a.phi * 2);
        f.input.rud = cl(-3 * wrapPi(a.psi - crs) - 1.0 * a.r);
      }
    }
    f.tick(f.dt);
    maxPhi = Math.max(maxPhi, Math.abs(f.ac.air.phi));
    if (onRoll && f.ac.air.wow.every(Boolean) && f.ac.air.gs < 35) { onRoll(f); onRoll = null; }   // once, rolling below flying speed
  }
  return { f, maxPhi };
}

for (const [key, sc] of Object.entries({ calm: SCENARIOS.calm, xl: SCENARIOS.xl })) for (const assist of [true, false]) {
  test(`${key} ${assist ? 'ASSIST' : 'DIRECT'}: the robot lands on the runway and stops on it`, () => {
    const { f, maxPhi } = robot(sc, assist), td = f.ev.td, s = f.ev.score();
    const info = `touchdown ${td ? td.s.toFixed(0) + ' m, ' + td.tl.toFixed(1) + ' m off the centre line, ' + td.vsFpm.toFixed(0) + ' fpm' : 'none'}, stop ${f.ev.stopS != null ? f.ev.stopS.toFixed(0) + ' m' : 'none'}, score ${s && s.total}, max bank ${(maxPhi * RAD).toFixed(1)}°, events ${JSON.stringify(f.ev.events.map((e) => e.k))}`;
    assert.ok(!f.crashed && td && td.onRunway, info);
    assert.ok(f.ev.done && f.ev.stopS != null && f.ev.stopS <= FIELD.rwyLen, info);   // the excursion event is lateral only
    assert.deepEqual(f.ev.events.map((e) => e.k), [], info);   // no stall, wing-tip strike, excursion or crash
    assert.ok(maxPhi < 25 * DEG && s.total >= 50, info);
  });
}

// ASSIST's auto-throttle goes on closing on the runway. It starts to close at 6 m, where a gust can have it at 0.3 to 0.6, so the
// trainer's 5 s (AC.thrClose, plan D2) can leave it open at the touchdown (10 of 100 xl flights at 5,556 m, seeds 1–100); it used
// to stay open for the whole rollout (up to 1,348 m of ground roll) with the page's throttle rail switched off. Set here
// below flying speed: at the touchdown the thrust makes this robot hop, and in the air it closed before too.
test('ASSIST: an auto-throttle still open on the runway closes there', () => {
  let set = 0;
  const { f } = robot(SCENARIOS.calm, true, (g) => { g.ac.cmd.thr = g.input.thr = set = 0.3; }), roll = f.ev.stopS - f.ev.td.s;
  assert.ok(set && f.ev.done && !f.crashed && f.ac.cmd.thr === 0 && f.input.thr === 0 && roll < 800, `throttle ${f.ac.cmd.thr.toFixed(3)} at the stop, ${roll.toFixed(0)} m after the touchdown`);
});

// the autopilot touches down nose high (no nose-first landing). xr scores 97 with the A9 log-law wind (pitch 4.60°),
// 2 over the floor.
for (const key of ['calm', 'xr']) {
  test(`AP ${key}: nose-high touchdown, score ≥ 95`, () => {
    const f = new Flight({ wind: SCENARIOS[key], pilot: 'ap', seed: 5 });
    while (f.ac.t < 260 && !f.ev.done && !f.crashed) f.tick(f.dt);
    const td = f.ev.td, s = f.ev.score();
    assert.ok(td && td.pitch > 2 && !td.noseFirst && s.total >= 95, `pitch ${td && td.pitch.toFixed(1)}°, nose first ${td && td.noseFirst}, score ${s && s.total}`);
  });
}
