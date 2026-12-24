// A learner off the drawn circuit (plan D6, the review's cases): a base turn flown late, a heading error on downwind, an orbit for
// spacing, a go-around flown away low from far down the runway, an approach left in the flare and handed back to the Autopilot,
// the roll key in the fine mode, a final a little high. The robot flies the cue of the HUD (test/lib/circuit_robot.mjs) except
// where the case has it do otherwise.
// Run: node --test test/circuit_off.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
import { circuitFlight, flyCircuit } from './lib/circuit_robot.mjs';

const { KT, FT, DEG, RAD, RWY_END, FIELD, SCENARIOS, wrapPi, evWindow } = M;
const CARDS = Object.fromEntries(Object.keys(M.CIRCUIT_TYPES).map((id) => [id, JSON.parse(fs.readFileSync(id === 'trainer' ? AIRCRAFT_CARD : new URL(`../data/aircraft/${id}.json`, import.meta.url), 'utf8'))]));
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`), cl = (v, m) => Math.max(-m, Math.min(m, v));
const start = (id, end, opts) => circuitFlight(M, CARDS[id], id, end, opts), ids = (f) => f.ev.findings().map((e) => e.id);
// how(f, cue) → the cue to fly instead, or nothing to fly the cue as it is
const flown = (f, how, opts = {}) => { const own = f.guide.bind(f); f.guide = () => { const q = own(); return { ...q, ...how(f, q) }; }; return flyCircuit(M, f, { tMax: 700, ...opts }); };
const toward = (f, deg, most = 0.4) => cl(1.5 * wrapPi(deg * DEG - f.ac.air.track), most), level = (f, h) => cl((h - f.ac.air.h) * 0.004, 0.05);
const landed = (t, f, what) => {
  const { td } = f.ev, sc = f.ev.score();
  t.diagnostic(`${what}: ${td ? `${td.s.toFixed(0)} m, ${td.tl.toFixed(1)} m off, score ${sc?.total}` : 'no touchdown'} [${ids(f)}]`);
  assert.ok(!f.crashed && f.ev.done && td && td.onRunway && Math.abs(td.tl) < 5, `${what}: on the runway`); assert.equal(f.ev.passes.length, 0, `${what}: one approach`);
  return sc;
};
after(() => { M.setAircraft(CARDS.trainer); M.setActiveRunway('21R'); });

test('base turned 0.5 to 4 km late (EXTEND DOWNWIND): base is where the pilot turned, so the cue leads onto the centre line and the 3° path, in every type', (t) => {
  for (const [id, end, late] of [['trainer', '21L', 2500], ['c172s', '21L', 1000], ['c172r', '03R', 4000], ['da42ng', '21L', 1500], ['da42_tae125', '03L', 1500], ['da40d', '21R', 1000], ['da40_180', '21L', 500], ['trainer', '03L', 700]]) {
    const f = start(id, end), c = f.run.c, xb = c.seg[5].x - late, what = `${id} ${end} ${late} m late`; let on = true, base = null, warned = false;
    flown(f, (f) => (on && (on = f.ac.air.s > xb) ? { phiCmd: toward(f, c.E.hdg + 180) } : {}), { hook: (f) => {
      const { at } = f.run; if (at.k === 'downwind' && at.toGo < -200) warned ||= /เลยจุดเลี้ยวแล้ว/.test(f.run.panel(f.ac).cue);
      if (at.k === 'base' && at.toGo > 100) base = at;
    } });
    const sc = landed(t, f, what);
    near(base.dx, -late, 150, `${what}: the base leg moved out`); assert.ok(base.off < 60, `${what}: ${base.off} m off it`); assert.equal(warned, true, what);
    assert.ok(f.ev.gates.g300.ok, `${what} ${JSON.stringify(f.ev.gates.g300)}`); assert.deepEqual(ids(f), [], what); assert.ok(sc.total >= 92, `${what} ${sc.total}`);
  }
});

test('a heading error on downwind, out or in, is flown back: the cue leads onto final from wherever the leg goes on', (t) => {
  for (const [id, off, T] of [['trainer', 45, 60], ['trainer', -60, 25], ['c172s', 90, 40], ['c172s', -60, 25], ['da40_180', -30, 30]]) {
    const f = start(id, '21L'), c = f.run.c, legs = []; flown(f, (f) => (f.ac.t < T ? { phiCmd: toward(f, c.E.hdg + 180 + off) } : {}), { hook: (f) => { if (legs.at(-1) !== f.run.at.k) legs.push(f.run.at.k); } });
    const what = `${id} ${Math.abs(off)}° ${off > 0 ? 'out' : 'in'} for ${T} s`, sc = landed(t, f, what); assert.ok(legs[0] === 'downwind' && legs.at(-1) === 'final' && !legs.includes('upwind'), `${what} ${legs}`); assert.ok(sc.total >= 88, `${what} ${sc.total}`);
  }
});

test('an orbit for spacing on downwind, either way: still downwind, no approach begun or left, the speed and flaps of the leg', () => {
  for (const [id, end, k, wait] of [['c172s', '21L', 'calm', 1], ['da40_180', '03R', 'calm', 15], ['trainer', '21R', 'xl', 1], ['da42ng', '03L', 'head', 27]]) for (const dir of [1, -1]) {
    const f = start(id, end, { wind: SCENARIOS[k] }), c = f.run.c, what = `${id} ${end} ${k} ${dir > 0 ? 'right' : 'left'} after ${wait} s`; let turned = 0, last = null;
    flown(f, (f) => {
      if (f.ac.t < wait) return {};
      const tr = f.ac.air.track; turned += last === null ? 0 : wrapPi(tr - last); last = tr;
      return { phiCmd: dir * 25 * DEG, gammaCmd: level(f, c.hP) };
    }, { until: () => Math.abs(turned) > 2 * Math.PI - 0.15, hook: (f) => {
      assert.ok(f.run.at.k === 'downwind' && !f.run.away && !f.ev.passes.length, `${what}: ${f.run.at.k}${f.run.away ? ', away' : ''} after ${(turned * RAD).toFixed(0)}°`);
      assert.equal(f.appr.cmd, c.V[f.run.at.s < c.sAbeam ? 'downwind' : 'abeam'], what);
    } });
    assert.ok(Math.abs(turned) > 6, what); assert.equal(f.ev.thr, null, `${what}: abeam the threshold is not over it`);
  }
});

test('a go-around flown away low from 1,500 and 2,300 m down the runway climbs straight ahead to 300 ft below the circuit height before the crosswind turn [LO1], past the runway end, and says so', (t) => {
  for (const [id, from] of [['c172s', 1500], ['c172s', 2300], ['trainer', 2300], ['da40d', 2300]]) {
    const f = start(id, '21L'), c = f.run.c, what = `${id} from ${from} m`, floor = c.hP - 300 * FT; let ph = 0, turn = null, said = null, straight = 0;
    flown(f, (f) => {
      const a = f.ac.air; if (f.run.away) return {};
      if (f.run.final && a.hWheel < 14) ph = a.s > from ? 2 : 1;
      return ph === 1 ? { phiCmd: cl(-a.t * 0.002, 0.1), gammaCmd: (14 - a.hWheel) * 0.004 } : ph === 2 || a.s > from ? { gammaCmd: 5 * DEG } : {};
    }, { until: () => turn !== null, hook: (f) => {
      const a = f.ac.air; if (!f.run.away) return;
      if (f.run.low) { straight = Math.max(straight, Math.abs(a.phi) * RAD); if (said === null && a.s > c.L) said = f.run.panel(f.ac).cue; }
      if (Math.abs(a.phi) > 15 * DEG) turn = { h: a.h, s: a.s };
    } });
    t.diagnostic(`${what}: crosswind turn at ${(turn.h / FT).toFixed(0)} ft, ${turn.s.toFixed(0)} m past the threshold (floor ${(floor / FT).toFixed(0)} ft); "${said}"`);
    assert.ok(turn.h >= floor && turn.h < c.hP, `${what}: turned at ${turn.h / FT} ft`); assert.ok(straight < 5, `${what}: ${straight}° of bank on the way up`);
    assert.match(said, new RegExp(`^ไต่ตรงต่อถึง ${Math.round(floor / FT)} ft แล้วเลี้ยวซ้ายเข้า crosswind`));
  }
});

test('an approach the Autopilot flew into the flare, left for a go-around and flown round: on the next final the Autopilot flies an approach again', (t) => {
  for (const [id, touch] of [['c172s', false], ['trainer', false], ['c172s', true]]) {
    const f = start(id, '21L', { autoThr: !touch }), what = `${id} left ${touch ? 'after the touchdown' : 'in the flare'}`;
    flyCircuit(M, f, { until: (f) => f.canAp() }); f.setPilot('ap'); assert.equal(f.ap.mode, 'APP');
    while (f.ap.mode === 'APP' || (touch && f.ap.mode === 'FLARE')) f.tick(f.dt);
    assert.equal(f.ap.mode, touch ? 'ROLLOUT' : 'FLARE', what); f.setPilot('man'); f.laws.tdAt = f.ac.t;     // as after a bounce by hand
    flyCircuit(M, f, { goAt: 1000, until: (f) => f.ev.passes.length && f.canAp() });
    assert.equal(f.ev.passes.length, 1, what); assert.equal(f.laws.tdAt, null, 'the brakes of the next landing wait for its own touchdown');
    const h = f.ac.air.hWheel; f.setPilot('ap'); assert.equal(f.ap.mode, 'APP', what); while (!f.ev.done && !f.crashed && f.ac.t < 900) f.tick(f.dt);
    const { td } = f.ev, W = evWindow(FIELD.aim, 'ppl'), sc = f.ev.score(); t.diagnostic(`${what}: taken at ${(h / FT).toFixed(0)} ft, touchdown ${td.s.toFixed(0)} m at ${td.vsFpm.toFixed(0)} fpm, score ${sc.total}`);
    assert.ok(!f.crashed && td.s >= W.from && td.s <= W.to && sc.total >= 95, `${what} ${td.s} ${sc.total}`);
  }
});

test('the Autopilot is refused on final over 2 dots or 30° off, and full power carried into the turn onto final is no go-around', () => {
  const f = start('c172s', '21L'), c = f.run.c, E = RWY_END['21L'], put = (s, y, trk) => { f.ac.setLeg({ n: E.thr[0] + s * E.u[0] + y * E.r[0], e: E.thr[1] + s * E.u[1] + y * E.r[1], h: M.gpHeight(s), trk, tas: c.T.final * KT, flaps: 1 }); f.run.update(f.ac, f.ev); return f.ac.air; };
  let a = put(-1300, 0, E.hdg); assert.ok(f.run.final && f.canAp(), 'on the centre line');
  a = put(-1300, 100, E.hdg); assert.ok(f.run.final && a.locDots > 1 && a.locDots < 2 && f.canAp(), `${a.locDots}`);
  a = put(-1300, 170, E.hdg); assert.ok(f.run.final && a.locDots > 2, `${a.locDots}`); assert.equal(f.canAp(), false); f.setPilot('ap'); assert.equal(f.pilot, 'man');
  put(-1300, 0, E.hdg + 25); assert.ok(f.run.final && f.canAp()); put(-1300, 0, E.hdg + 35); assert.ok(f.run.final); assert.equal(f.canAp(), false, '35° off the centre line');
  const g = start('c172s', '21L', { autoThr: false }); let on = null;
  flown(g, (g) => (g.run.at.i > 6 ? { gammaCmd: -5 * DEG } : {}), { until: (g) => on !== null && g.ac.t > on + 12, hook: (g) => {
    if (g.run.at.k === 'base' && g.run.at.toGo < 300) { const t = g.tick.bind(g); if (!g.full) { g.full = true; g.tick = (dt) => { g.input.thr = 1; t(dt); }; } }
    if (on === null && g.ev.leg > 6) on = g.ac.t;
  } });
  assert.ok(g.ac.thr > 0.95 && g.run.at.i > 6, `${g.ac.thr}`); assert.equal(g.ev.ga, null); assert.equal(g.run.away, false);
});

test('the roll key held in the fine mode in ASSIST turns the circuit without a skid finding: the program holds the rudder there, so the skid is not the pilot\'s', () => {
  const R = M.INPUT_CFG.keys.roll;
  for (const id of ['c172s', 'da40d']) {
    const f = start(id, '21L'); let v = 0, held = 0, beta = 0;
    flown(f, (f, q) => {
      if (f.run.final && Math.abs(f.ac.air.phi) < 3 * DEG && Math.abs(q.phiCmd) < 8 * DEG) return {};
      const a = Math.abs(q.phiCmd); held = a > 12 * DEG ? Math.sign(q.phiCmd) : a < 5 * DEG ? 0 : held; v = M.keyRamp(v, held, f.dt, R, 0.5); return { phiCmd: v * 33 * DEG };
    }, { hook: (f) => { if (Math.abs(f.ac.air.phi) > 10 * DEG && f.ac.air.hWheel < 1000 * FT) beta = Math.max(beta, Math.abs(f.ac.air.beta) * RAD); } });
    assert.ok(f.ev.td && !f.crashed); assert.ok(beta > M.EV_TH.skid_beta_deg, `${id}: the rule's skid is there, ${beta}°`); assert.ok(!ids(f).includes('skid_turn'), `${id} ${ids(f)}`);
    assert.ok(f.rec.f.filter((x) => x.ar).length > 500);
  }
  // with a foot on the pedal the skid is the pilot's
  const f = start('c172s', '21L'); for (let i = 0; i < 240 * 6; i++) { f.input.x = 0.6; f.input.rud = -1; f.input.y = 0.2; f.tick(f.dt); }
  assert.ok(ids(f).includes('skid_turn'), `${ids(f)}`); assert.ok(!f.rec.f.some((x) => x.ar && x.t > 0.2));
});

test('the 300 ft gate of a circuit asks for the band of the PAPI, 2.5°–3.5° (09-procedures.md §09.3.2), a straight-in approach for 1 dot', () => {
  const at = (f, deg) => { const E = RWY_END[FIELD.rwy], s = -1300, x = f.ac; x.setLeg({ n: E.thr[0] + s * E.u[0], e: E.thr[1] + s * E.u[1], h: 100, trk: E.hdg, tas: 66 * KT, flaps: 1 });
    x.x[2] = -((FIELD.aim - x.air.antS) * Math.tan(deg * DEG) - (x.air.antH - x.air.h)); x.updateAir(); f.ev.gateCheck(x, 'g300'); near(x.air.gsDots * FIELD.gsDot + FIELD.gs, deg, 0.02, 'the angle put'); return f.ev.gates.g300.items.gs; };
  const f = start('c172s', '21L'); near(f.ev.gsMax * FIELD.gsDot, 0.5, 1e-9, '°');
  assert.deepEqual([2.4, 2.6, 3, 3.4, 3.6].map((d) => at(f, d)), [false, true, true, true, false]);
  const g = new M.Flight({ wind: SCENARIOS.calm, seed: 5 }); assert.equal(g.ev.gsMax, 1); assert.deepEqual([2.6, 2.7, 3.3, 3.4].map((d) => at(g, d)), [false, true, true, false]);
});

test('final joined level under the path is not low; going on down below it is, and so is sinking under it after it was met', () => {
  const P = { Vapp: 65, Vref: 61, VS0: 40, aim: 300, landFlap: 1, sinkLow: 800 }, S = (gsd, vs) => Array.from({ length: 120 }, (_, i) => ({ t: i / 10, h: 600 + vs / 600 * i, ias: 65, vs, phi: 0, beta: 0, gsd: gsd(i), locd: 0, flap: 1, gear: 1, thr: 0.3, fin: true, wow: [false, false, false] }));
  const low = (s, join) => M.evDetect(s, P, { join, gates: [] }).some((e) => e.id === 'low_on_path');
  assert.equal(low(S(() => -1.5, 0), true), false, 'level until it meets the path'); assert.equal(low(S(() => -1.5, 0), false), true, 'a straight-in approach has met it long ago');
  assert.equal(low(S(() => -1.5, -500), true), true, 'down below it'); assert.equal(low(S((i) => (i < 20 ? 0 : -1.5), 0), true), true, 'met, then left');
});

test('legAt: only the pieces asked for; a late base moves out with the aircraft and a small error does not; with join a turn too close in, or an orbit beside the runway, is not base', () => {
  M.setAircraft(CARDS.c172s); const c = M.circuitFor('21L', 'c172s'), E = RWY_END['21L'], down = E.hdg + 180, base = c.legs.find((l) => l.k === 'base').trk, pos = (x, y, h) => ({ n: E.thr[0] + x * E.u[0] + y * E.r[0], e: E.thr[1] + x * E.u[1] + y * E.r[1], h });
  const xb = c.seg[6].x, y = -c.D / 2; let a = M.legAt(c, pos(xb - 1500, y, 200), base); assert.equal(a.k, 'base'); near(a.dx, -1500, 1, 'moved out'); near(a.dev, 1500, 1, 'dev from the leg as drawn: right of it'); near(a.off, 0, 1, 'on the leg as moved'); assert.equal(a.near, true);
  const s0 = M.legAt(c, pos(xb, y, 200), base).target.h; near(a.target.h, Math.min(c.hP, s0 + 1500 * c.tg), 0.5, 'the height of the 3° final farther out');
  a = M.legAt(c, pos(xb - 25, y, 200), base); near(a.dx, 0, 1e-9, '25 m is an error, not a late base'); near(a.off, 25, 1e-6, 'off'); a = M.legAt(c, pos(xb - 150, y, 200), base); near(a.dx, -150, 1e-6, '150 m is where the pilot turned');
  assert.equal(M.legAt(c, pos(900, 0, 60), E.hdg, null, { from: 4 }).i >= 4, true); assert.equal(M.legAt(c, pos(-1300, 0, 80), E.hdg, null, { to: 3 }).k, 'upwind');
  // toward the field from beside the runway: drawn or moved, that base leg would end over the runway
  const close = pos(600, -c.D + 300, c.hP), dw = M.legAt(c, pos(700, -c.D, c.hP), down, null, { from: 4, join: true });
  assert.equal(dw.k, 'downwind'); assert.equal(M.legAt(c, close, base, dw, { from: 4, join: true }).k, 'downwind'); assert.equal(M.legAt(c, pos(xb, y, 200), base, dw, { from: 4, join: true }).k, 'base', 'where there is a final to fly');
  assert.equal(M.legAt(c, pos(xb, 150, 200), E.hdg, dw, { from: 4, join: true }).k, 'final'); assert.notEqual(M.legAt(c, pos(xb, -600, 200), E.hdg, dw, { from: 4, join: true }).k, 'final', '600 m beside the centre line');
});

test('the panel writes heights as the other displays do', () => {
  const f = start('trainer', '21L'); f.tick(f.dt); assert.equal(f.run.panel(f.ac).tgt[0], '1,000 ft'); const g = start('c172s', '21L'); g.tick(g.dt); assert.equal(g.run.panel(g.ac).tgt[0], '800 ft');
});
