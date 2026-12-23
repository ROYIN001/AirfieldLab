// Autoland on all four runway ends (ILS on 21R, 21L, 03L; RNP with a synthetic 3° path on 03R), calm and 15 kt
// gusty crosswind, seed 5. Floors sit under the values measured: calm 97, crosswind 78. Measured with
// plan D2's card (trainer_r2, AC.thrClose 5 s), 21R/21L/03L/03R: calm 100/100/100/100 at 341.5/335.7/347.3/318.2 m, crosswind
// 90/90/90/88 at 389.1/388.4/395.0/320.9 m (before D2 100/100/100/100 at 346.4/340.6/352.4/323.3 and 90/88/90/88 at
// 390.2/349.3/393.3/312.9). Plan D3's Evaluator gives the same scores in calm air and 80/80/80/78 in the crosswind, so its floor
// went from 85 to 78: the flights are the same, but dir_control takes 10 points for the way back to the centre line in the
// rollout, 3.3 to 4.3 m/s across the runway (the Autopilot's rollout law, plan E5). Not tested here: the
// 10 kt headwind, 100 on every end at 329.3/324.0/335.8/305.4 m (96 before D3, whose speed is judged at 50 ft).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { M } from './harness.mjs';
const { Flight, SCENARIOS, FIELD, RWY_END, setActiveRunway } = M;
const FLOOR = { calm: 97, xl: 78 };

for (const id of ['21R', '21L', '03L', '03R']) {
  for (const key of ['calm', 'xl']) {
    test(`${id} ${key}: lands on the runway, no event, localiser held, score ≥ ${FLOOR[key]}`, () => {
      setActiveRunway(id);
      try {
        assert.equal(FIELD.rwy, id);
        const f = new Flight({ wind: SCENARIOS[key], pilot: 'ap', seed: 5 });
        let maxLoc = 0, p = null;
        while (f.ac.t < 260 && !f.ev.done && !f.crashed) {
          f.tick(f.dt); const a = f.ac.air;
          if (a.h > 20) maxLoc = Math.max(maxLoc, Math.abs(a.locDots));
          if (!p && f.ev.td) p = [f.ac.x[0], f.ac.x[1]];   // NED position at the first touchdown
        }
        const td = f.ev.td, s = f.ev.score();
        // the touchdown in the AIP frame of this runway end (the frame the painted runway and the lights use)
        const E = RWY_END[id], d = p ? [p[0] - E.thr[0], p[1] - E.thr[1]] : [NaN, NaN];
        const along = d[0] * E.u[0] + d[1] * E.u[1], side = d[0] * E.r[0] + d[1] * E.r[1];
        assert.ok(along >= 150 && along <= 600 && Math.abs(side) < 10, `${id}: touchdown ${along.toFixed(0)} m past THR ${id}, ${side.toFixed(1)} m off its centre line (AIP geometry)`);
        assert.ok(!f.crashed && td && td.onRunway, `${FIELD.ident}: crashed ${f.crashed}, touchdown ${td ? td.s.toFixed(0) + ' m' : 'none'}`);
        assert.deepEqual(f.ev.events.map((e) => e.k), []);
        assert.ok(maxLoc < 0.1, `localiser ${maxLoc.toFixed(2)} dots above 20 m`);
        assert.ok(s.total >= FLOOR[key], `score ${s.total}`);
      } finally { setActiveRunway('21R'); }
    });
  }
}
