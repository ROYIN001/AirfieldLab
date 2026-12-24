// The traffic circuit in flight (plan D6, research round 2 task item 17, R2-17): a Flight that starts on downwind, the
// guidance, flaps and speeds of the legs (CircuitRun of 22-circuit.js), a robot pilot that flies what the HUD shows from
// downwind to the touchdown, the Evaluator on the final of a circuit and round a go-around, the Autopilot on final only,
// and the setup, brief, HUD and debrief of the page. The geometry itself is in circuit.test.mjs, a learner off the drawn path in
// circuit_off.test.mjs.
// Run: node --test test/circuit_flight.test.mjs
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
import { circuitFlight, flyCircuit } from './lib/circuit_robot.mjs';

const { KT, FT, DEG, RAD, RWY_END, FIELD, SCENARIOS, evWindow } = M;
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const CARDS = Object.fromEntries(Object.keys(M.CIRCUIT_TYPES).map((id) => [id, JSON.parse(id === 'trainer' ? fs.readFileSync(AIRCRAFT_CARD, 'utf8') : read(`data/aircraft/${id}.json`))]));
const TYPES = Object.keys(CARDS), ENDS = ['21L', '03R', '03L', '21R'];
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`);
const start = (id, end, opts) => circuitFlight(M, CARDS[id], id, end, opts);
const fly = (id, end, opts = {}, how = {}) => flyCircuit(M, start(id, end, opts), how);
const wrap180 = (d) => ((d % 360) + 540) % 360 - 180;
const ids = (f) => f.ev.findings().map((e) => e.id);
after(() => { M.setAircraft(CARDS.trainer); M.setActiveRunway('21R'); });

// ───────────────────────── the start on downwind ─────────────────────────
test('T-LO-11 a circuit starts abeam the middle of the runway, on the line, in trimmed level flight, crabbed into the wind of the scenario: seven types, four ends, four winds', (t) => {
  let worst = 0, crab = 0;
  for (const id of TYPES) for (const end of ENDS) for (const [k, wind] of Object.entries(SCENARIOS)) {
    const f = start(id, end, { wind }), { run, trim } = f, a = f.ac.air, x = f.ac.x, what = `${id} ${end} ${k}`, T = M.circuitTarget(run.c, run.at.s);
    assert.ok(trim.ok && trim.limited === null && trim.residual < 1e-8, `${what}: ${JSON.stringify(trim)}`);
    assert.equal(run.at.k, 'downwind', what); assert.ok(run.at.off < 0.01, `${what} ${run.at.off}`);
    near(a.s, RWY_END[end].lda / 2, 0.01, `${what} abeam the middle`); near(Math.abs(a.t), run.c.D, 0.01, `${what} offset`); assert.equal(Math.sign(a.t), run.c.side === 'R' ? 1 : -1, what);
    near(a.h, run.c.hP, 1e-9, `${what} height`); near(a.vs, 0, 1e-9, `${what} level`); near(f.ac.kias(), M.CIRCUIT_TYPES[id].V.downwind, 0.02, `${what} KIAS`);
    const off = Math.abs(wrap180(a.track * RAD - (RWY_END[end].hdg + 180))); worst = Math.max(worst, off); assert.ok(off < 0.01, `${what}: ground track ${off}° off the leg`);
    // the crab by hand from the mean wind at that height (the windLeg of the target gives the same)
    const w = f.ac.wind.mean(a.h), trk = a.track, cross = -(-w[0] * Math.sin(trk) + w[1] * Math.cos(trk)), byHand = Math.asin(cross / a.V) * RAD; crab = Math.max(crab, Math.abs(byHand));
    near(wrap180((a.psi - trk) * RAD), byHand, 0.02, `${what} crab`); near(T.crab, byHand, 0.02, `${what} target crab`); near(a.gs / KT, T.gs, 0.05, `${what} GS`);
    near(f.ac.flaps, run.c.flapF.downwind, 1e-12, `${what} flaps`); assert.equal(f.ac.gearPos, 1); assert.equal(f.ac.t, 0); assert.deepEqual(f.ev.gateFt, [300], what);
    if (k === 'calm') { for (let i = 0; i < 240 * 8; i++) f.tick(f.dt); near(f.ac.air.h, run.c.hP, 1, `${what}: 8 s without a hand on the controls`); assert.ok(f.run.at.off < 1, what); }
  }
  t.diagnostic(`ground track at most ${worst.toExponential(1)}° off the leg, crab up to ${crab.toFixed(1)}°`);
  // the row itself: 90 kt on the 28.75° track of the 21L downwind with a wind of 090/10 crabs 5.59° at 84.76 kt; here flown
  // at the C172S's TAS in the log-law wind at 800 ft
  const f = start('c172s', '21L', { wind: { fromDeg: 90, kt: 10 } }), V = f.ac.air.V / KT, W = f.ac.wind.speedAt(f.ac.air.h) / KT, c = Math.asin(W * Math.sin((90 - 28.75) * DEG) / V);
  near(wrap180((f.ac.air.psi - f.ac.air.track) * RAD), c * RAD, 0.03, 'crab by hand'); near(f.ac.air.gs / KT, V * Math.cos(c) - W * Math.cos((90 - 28.75) * DEG), 0.05, 'GS by hand');
  t.diagnostic(`21L downwind, wind 090/10 at 10 m (${W.toFixed(1)} kt at 800 ft), ${V.toFixed(1)} KTAS: crab ${(c * RAD).toFixed(2)}°, GS ${(f.ac.air.gs / KT).toFixed(1)} kt`);
});

test('a circuit flight needs its own type in AC and a type with a circuit; without one nothing of a circuit is there', () => {
  M.setAircraft(CARDS.trainer); M.setActiveRunway('21L');
  assert.throws(() => new M.Flight({ circuit: { type: 'c172s', card: CARDS.c172s } }), RangeError);
  assert.throws(() => new M.Flight({ circuit: { type: 'a320ceo', card: CARDS.trainer } }), RangeError);
  const f = new M.Flight({ wind: SCENARIOS.calm }); assert.equal(f.run, null); assert.equal(f.appr.leg, null); assert.deepEqual(f.guide(), f.ap.guidance()); assert.equal(f.canAp(), true);
  assert.equal(new M.Flight({ circuit: true }).run, null);     // the rules of a circuit without its flight, as plan D3 left them
});

// ───────────────────────── flown by a robot pilot ─────────────────────────
test('T-LO-01 a level turn flown in the sim at 25° of bank has the radius V²/(g tan φ): C172S at 90 KIAS, trainer at 140, ±2 %', (t) => {
  for (const id of ['c172s', 'trainer']) {
    const f = start(id, '21L'), P = [], I = f.input;
    for (let i = 0; i < 240 * 40; i++) {
      const a = f.ac.air; I.x = 25 / 33; I.y = Math.max(-1, Math.min(1, ((f.run.c.hP - a.h) * 0.004 - a.gamma) * 6 - a.q * 0.5));
      f.tick(f.dt); if (i > 240 * 8 && i % 24 === 0) P.push([f.ac.x[0], f.ac.x[1], f.ac.air.V, f.ac.air.phi * RAD, f.ac.air.h]);
    }
    // the circle through the first, middle and last point of the arc
    const [[ax, ay], [bx, by], [cx, cy]] = [P[0], P[P.length >> 1], P.at(-1)], d = 2 * (ax * (by - cy) + bx * (cy - ay) + cx * (ay - by));
    const ux = ((ax * ax + ay * ay) * (by - cy) + (bx * bx + by * by) * (cy - ay) + (cx * cx + cy * cy) * (ay - by)) / d, uy = ((ax * ax + ay * ay) * (cx - bx) + (bx * bx + by * by) * (ax - cx) + (cx * cx + cy * cy) * (bx - ax)) / d;
    const R = Math.hypot(ax - ux, ay - uy), mean = (i) => P.reduce((s, p) => s + p[i], 0) / P.length, V = mean(2) / KT, bank = mean(3), byHand = (V * 0.514444) ** 2 / (9.80665 * Math.tan(bank * Math.PI / 180));
    near(bank, 25, 0.7, `${id} bank held`); near(mean(4), f.run.c.hP, 8, `${id} level`); near(R / byHand, 1, 0.02, `${id} radius ${R.toFixed(0)} m against ${byHand.toFixed(0)} m`); near(M.turnRadius(V, bank), byHand, 1, id);
    t.diagnostic(`${id}: ${V.toFixed(1)} KTAS at ${bank.toFixed(1)}°, radius ${R.toFixed(0)} m (V²/(g tan φ) ${byHand.toFixed(0)} m)`);
  }
});

// The whole circuit by the robot, ASSIST with the autothrottle (the page's default)
// Inside the window of full marks in calm air; elsewhere `short` pins a touchdown before it, null asks nothing of it
const lands = (t, id, end, k, opts = {}, short = false) => {
  let abeam = null, sink = []; const low = (f) => f.run.final && f.ac.air.hWheel < 300 * FT && f.ac.air.hWheel > 100 * FT; const { f, max } = fly(id, end, { wind: SCENARIOS[k], ...opts }, { hook: (f) => {
    if (abeam === null && f.run.at.k === 'downwind' && f.run.at.s >= f.run.c.sAbeam) abeam = f.ac.t;
    if (low(f)) sink.push(-f.ac.air.vs / FT * 60 / (f.ac.air.gs / KT));
  } });
  const td = f.ev.td, sc = f.ev.score(), W = evWindow(FIELD.aim, 'ppl'), what = `${id} ${end} ${k}`;
  t.diagnostic(`${what}: ${td ? `${td.s.toFixed(0)} m, ${td.vsFpm.toFixed(0)} fpm, ${td.tl.toFixed(1)} m off, score ${sc.total}` : 'no touchdown'} [${ids(f)}]; before final bank ≤ ${max.bank.toFixed(1)}°, off the path ≤ ${max.off.toFixed(0)} m, height ± ${(max.dh / FT).toFixed(0)} ft; abeam to threshold ${(f.ev.thr.t - abeam).toFixed(0)} s`);
  assert.ok(!f.crashed && td && td.onRunway && f.ev.done, what);
  if (short) { near(td.s, short, 8, `${what}: touchdown, m`); assert.ok(short < W.from, what); } else if (short === false) assert.ok(td.s >= W.from && td.s <= W.to, `${what}: touchdown ${td.s} m outside ${W.from.toFixed(0)}–${W.to.toFixed(0)} m`);
  return { f, max, td, sc, abeam, sink: sink.reduce((a, b) => a + b, 0) / sink.length, what };
};
for (const end of ['21L', '03R']) for (const id of ['trainer', 'c172s']) {
  test(`T-LO-10 T-LO-24 the robot flies the circuit of ${end} in the ${id} from downwind to a stop and lands inside the window, calm: no finding, stable at 300 ft, the sink rate of a 3° path, the time of the generator`, (t) => {
    const { f, max, sc, abeam, sink, what } = lands(t, id, end, 'calm'), c = f.run.c;
    assert.deepEqual(ids(f), [], what); assert.ok(sc.total >= 90, `${what} ${sc.total}`); assert.deepEqual(f.ev.events, [], what);
    assert.deepEqual(Object.keys(f.ev.gates), ['g300'], what); assert.ok(f.ev.gates.g300.ok, JSON.stringify(f.ev.gates));
    assert.ok(max.bank <= 30, `${what}: ${max.bank}° of bank`); assert.ok(max.off < 40 && max.dh / FT < 50, `${what}: off ${max.off} m, ${max.dh / FT} ft`);
    for (let i = 0; i < 6 / f.dt; i++) f.tick(f.dt);
    assert.ok(f.run.final && !f.run.away && !f.ev.passes.length, `${what}: standing still, whatever its track, it is still that landing`);
    near(sink, 5.31, 0.35, `${what}: mean sink rate over GS from 300 to 100 ft, fpm/kt`);
    // from abeam to the threshold by the generator, each piece at its own speed
    const at = (s) => c.seg.reduce((t, g) => { const n = 40; for (let i = 0; i < n; i++) { const l = g.s + (i + 0.5) / n * g.len; if (l >= c.sAbeam && l < s) t += g.len / n / (M.circuitTarget(c, l).gs * KT); } return t; }, 0), want = at(c.len - c.aim);
    near(f.ev.thr.t - abeam, want, 0.05 * want, `${what}: abeam to the threshold, s (generator ${want.toFixed(0)})`);
  });
}
// Calm: all seven types on all four ends are inside (28 of 28; the two here and above, then one end of each other type).
// Known gap: in 10 kt 16 of the 56 land short, at most 13 m before the window: the robot's flare is made for still air, and the
// light cards fly no wind additive (the owner's open question; plan E5 has the flare)
const SHORT = { 'da40_180 21L head': 269, 'da40d 03R head': 256, 'c172r 03R xr': 258, 'c172s 21L xr': 277 };
test('the robot in every type and every wind of the page: on the runway with no finding before final; inside the window in calm air, short of it by a few metres in some of the 10 kt winds (known gap)', (t) => {
  for (const [id, end, k] of [['c172s', '03L', 'calm'], ['trainer', '21R', 'calm'], ['c172r', '21R', 'calm'], ['da42ng', '03L', 'calm'], ['da42_tae125', '21L', 'calm'], ['da40d', '03R', 'calm'], ['da40_180', '03R', 'calm'],
    ['da42ng', '21R', 'head'], ['da40d', '03L', 'xr'], ...Object.keys(SHORT).map((s) => s.split(' ')), ['c172s', '21L', 'xl'], ['trainer', '03R', 'xl']]) {
    const { f, max, what } = lands(t, id, end, k, {}, k === 'xl' ? null : SHORT[`${id} ${end} ${k}`] || false), S = f.ev.series(), tFinal = f.rec.f.find((x) => x.lg === 8).t;
    assert.ok(max.bank <= 33, `${what} ${max.bank}`);
    for (const e of f.ev.findings()) assert.ok(e.t >= tFinal, `${what}: ${e.id} at ${e.t} s, before final (${tFinal} s)`);
    assert.ok(S.filter((x) => x.t < tFinal - 15).every((x) => !x.fin), what);
  }
});
test('DIRECT with the throttle in hand: the robot flies the same cue round 21L in the C172S', (t) => {
  const { f } = lands(t, 'c172s', '21L', 'calm', { assist: false, autoThr: false });
  assert.deepEqual(f.ev.events, []);
});

test('the cue leads round the turn: on the leg it points along the track, 6 s before a turn it starts into it, it asks for the bank of the turn, and level or down as the target', () => {
  const f = start('c172s', '21L'), c = f.run.c, put = (s, dy = 0, dh = 0) => {
    const T = M.circuitTarget(c, s), P = M.circuitPoints(c, 2).reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a)), th = T.trk * DEG;
    f.ac.setLeg({ n: P.n - dy * Math.sin(th), e: P.e + dy * Math.cos(th), h: T.h + dh, trk: T.trk, tas: c.T.downwind * KT }); f.run.at = null; f.run.update(f.ac, f.ev); return f.guide();
  };
  let g = put(c.sAbeam - 600); near(g.phiCmd * RAD, 0, 0.3, 'wings level on the leg'); near(wrap180(g.dTrackCmd * RAD - 180), 0, 0.2, 'along downwind'); near(g.gammaCmd, 0, 1e-3, 'level');
  g = put(c.sAbeam - 600, 150); assert.ok(g.phiCmd < -3 * DEG, 'right of the leg: to the left'); g = put(c.sAbeam - 600, -150); assert.ok(g.phiCmd > 3 * DEG, 'left of it: to the right');
  assert.ok(put(c.sAbeam - 600, 0, 40).gammaCmd < -1 * DEG && put(c.sAbeam - 600, 0, -40).gammaCmd > 1 * DEG, 'back to the height');
  assert.ok(put(c.sAbeam + 700).gammaCmd < -1 * DEG, 'down from abeam the threshold');
  const turn = c.seg[5]; near(put(turn.s + turn.len / 2).phiCmd * RAD, -25, 4, 'the bank of a left turn onto base'); assert.ok(Math.abs(put(turn.s - 30).phiCmd) > 8 * DEG, 'starts into the turn');
  // far off the leg the bank does not fade with the distance to the line, and far above the path the descent stays at 900 fpm
  g = put(c.sAbeam - 600, 1000); assert.equal(f.run.at.k, 'downwind'); assert.ok(g.phiCmd < -20 * DEG, `${g.phiCmd * RAD}° of bank 1 km off`);
  const h = start('trainer', '21L'), C = h.run.c, s = C.seg[6].s + 20, P = M.circuitPoints(C, 2).reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a));
  h.ac.setLeg({ n: P.n, e: P.e, h: C.hP, trk: M.circuitTarget(C, s).trk, tas: C.T.base * KT }); h.run.at = null; h.run.update(h.ac, h.ev); assert.equal(h.run.at.k, 'base'); near(h.guide().gammaCmd * h.ac.air.gs / FT * 60, -900, 1, 'fpm');
});

// ───────────────────────── the Evaluator ─────────────────────────
test('on downwind nothing of an approach is judged: abeam the threshold, a burst of power and a climb of 150 ft give no threshold record, no gate, no callout and no go-around', () => {
  const f = start('c172s', '21L', { autoThr: false }); let t0 = null;
  const { f: g } = flyCircuit(M, f, { until: (f) => f.run.at.k !== 'downwind', hook: (f) => { if (f.run.at.s > f.run.c.sAbeam + 200 && t0 === null) { t0 = f.ac.t; } } });
  assert.ok(t0 !== null); assert.equal(g.ev.thr, null); assert.deepEqual([g.ev.gates, g.ev.callouts, g.ev.ga, g.ev.v50], [{}, [], null, null]);
  const h = start('trainer', '03R', { autoThr: false }); let low = Infinity;
  for (let i = 0; i < 240 * 14; i++) { const a = h.ac.air; h.input.thr = i > 240 * 3 ? 1 : h.input.thr; h.input.y = i < 240 * 3 ? -0.15 : 0.25; low = Math.min(low, a.h); h.tick(h.dt); }
  assert.ok(h.ac.air.h - low > 150 * FT, `${(h.ac.air.h - low) / FT} ft`); assert.equal(h.ev.ga, null); assert.deepEqual(h.ev.callouts, []);
});
test('down through 300, 100 and 50 ft on downwind, before the aim point: no gate, no callout, no speed at 50 ft; the 300 ft gate is then judged at the turn onto base, and failed', () => {
  const f = start('c172s', '21L'), c = f.run.c, put = (s, h) => { const P = M.circuitPoints(c, 2).reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a)), T = M.circuitTarget(c, s); f.ac.setLeg({ n: P.n, e: P.e, h, trk: T.trk, tas: c.T.base * KT }); f.run.at = null; };
  put(c.sAbeam + 60, 95); let low = Infinity;
  for (let i = 0; i < 240 * 14; i++) { const a = f.ac.air; f.input.y = Math.max(-1, Math.min(1, (-0.17 * Math.min(1, a.hWheel / 25) - a.gamma) * 6 - a.q * 0.5)); assert.ok(a.s < FIELD.aim); low = Math.min(low, a.hWheel); f.tick(f.dt); }
  assert.ok(low < 40 * FT && !f.ev.td && f.run.at.k === 'downwind', `${low / FT} ft`); assert.deepEqual([f.ev.gates, f.ev.callouts, f.ev.v50], [{}, [], null]);
  put(c.seg[5].s + 100, 80); f.tick(f.dt); assert.equal(f.run.at.k, 'to-base');
  assert.ok(f.ev.gates.g300 && !f.ev.gates.g300.ok && !f.ev.gates.g300.items.cfg, JSON.stringify(f.ev.gates));
});

test('flown into the ground on downwind: the debrief names the sink and the impact, nothing about a runway it was not landing on', () => {
  const f = start('c172s', '03R'); while (!f.crashed && f.ac.t < 60) { f.input.y = -1; f.tick(f.dt); }
  assert.ok(f.crashed && f.ev.td && f.run.at.k === 'downwind'); assert.deepEqual(ids(f).filter((k) => ['landing', 'rollout', 'flare'].includes(M.EV_RULES[k].phase)), ['very_hard_landing']);
  assert.ok(ids(f).includes('sink_high')); assert.equal(f.ev.score(), null, 'no score of a landing it did not make');
});
test('a descent through 300 ft before final, still in the turn, fails the 300 ft gate (09-procedures.md §09.3.3); on downwind there is no gate', () => {
  const f = start('c172s', '21L'), c = f.run.c, put = (s, h) => { const P = M.circuitPoints(c, 2).reduce((a, p) => (Math.abs(p.s - s) < Math.abs(a.s - s) ? p : a)), T = M.circuitTarget(c, s); f.ac.setLeg({ n: P.n, e: P.e, h, trk: T.trk, tas: c.T.base * KT }); f.run.at = null; };
  put(c.seg[4].s + 1500, 95); f.input.y = -0.3; for (let i = 0; i < 240 * 4; i++) f.tick(f.dt);
  assert.ok(f.ac.air.hWheel < 300 * FT); assert.deepEqual(f.ev.gates, {}, 'downwind');
  put(c.seg[7].s + 200, 95); f.input.x = -0.7; for (let i = 0; i < 240 * 4; i++) f.tick(f.dt);
  assert.ok(f.ev.gates.g300 && !f.ev.gates.g300.ok && !f.ev.gates.g300.items.bank, JSON.stringify(f.ev.gates));
});

for (const own of [false, true]) test(`T-LO-08 a go-around at 200 ft flown on round the circuit ${own ? 'with the throttle in hand' : 'with the autothrottle'}: the climb, the crosswind turn within 300 ft of the circuit height, and the second final judged by itself`, (t) => {
  const seen = []; let cw = null, stage = null, wide = 0; const { f, max } = fly('c172s', '21L', { autoThr: !own }, { goAt: 200, hook: (f) => {
    const k = f.run.at.k; if (seen.at(-1) !== k) seen.push(k);
    if (f.run.away && k === 'to-crosswind' && cw === null) cw = { h: f.ac.air.h, s: f.ac.air.s, kias: f.ac.kias(), flaps: f.ac.flaps };
    if (f.run.away && stage === null) stage = f.ac.cmd.flaps; if (k === 'upwind') wide = Math.max(wide, f.run.at.off);
  } });
  const c = f.run.c, p = f.ev.passes;
  t.diagnostic(`crosswind turn ${cw && `${cw.s.toFixed(0)} m past the threshold at ${(cw.h / FT).toFixed(0)} ft, ${cw.kias.toFixed(0)} KIAS`}; landed ${f.ev.td && f.ev.td.s.toFixed(0)} m, score ${f.ev.score()?.total}; first go-around ${JSON.stringify(p[0]?.ga)}; bank ≤ ${max.bank.toFixed(1)}°; [${ids(f)}]`);
  assert.deepEqual(seen, ['downwind', 'to-base', 'base', 'to-final', 'final', 'upwind', 'to-crosswind', 'crosswind', 'to-downwind', 'downwind', 'to-base', 'base', 'to-final', 'final']);
  near(cw.s, c.wp[1].x, 80, 'the crosswind turn of the generator, at the runway end (the leg changes up to 60 m late)'); assert.ok(cw.h >= c.hP - 300 * FT, `${cw.h / FT} ft`); near(cw.kias, 74, 4, 'at the climb speed');
  assert.ok(stage > 0 && stage < 1, `flaps a stage up first, ${stage}`); near(cw.flaps, 0, 1e-9, 'clean before the turn');
  assert.equal(p.length, 1); assert.ok(p[0].ga && Math.abs(p[0].ga.h - 200) < 60 && !p[0].ga.after); assert.deepEqual(Object.keys(p[0].gates), ['g300']); assert.ok(p[0].gates.g300.ok);
  assert.ok(f.ev.done && f.ev.td && f.ev.ga === null); assert.ok(f.ev.gates.g300 && f.ev.gates.g300.t > p[0].t1, 'its own gate'); assert.ok(f.ev.td.t > p[0].t1);
  const up = new Set(f.rec.f.filter((x) => x.lg === 0).map((x) => x.t)), climb = f.ev.series(p[0]).filter((x) => up.has(x.t)); assert.ok(climb.length > 100 && climb.every((x) => !x.fin), 'the climb-out along the centre line is not final');
  assert.ok(wide < 40, `flown straight on over the runway it is on the circuit, ${wide} m off`);
  const sc = f.ev.score(), W = evWindow(FIELD.aim, 'ppl'); assert.ok(f.ev.td.s >= W.from && f.ev.td.s <= W.to && sc.total >= 85, `${f.ev.td.s} ${sc.total}`); assert.deepEqual(sc.findings.map((e) => e.id), []);
  assert.deepEqual(f.ev.findings(undefined, p[0]).map((e) => e.id), [], 'a clean go-around has no finding'); assert.ok([300, 200, 100, 50].every((x) => f.ev.callouts.includes(x)), 'called out again');
});

test('an unstable first approach stays with its own pass: the debrief of the second landing does not lose points for it', () => {
  const g = start('c172s', '03R'), own = g.guide.bind(g), h = () => g.ac.air.hWheel / FT;
  g.guide = () => { const q = own(); return g.run.final && !g.ev.passes.length && h() > 290 && h() < 330 ? { ...q, phiCmd: 25 * DEG } : q; };
  const { f } = flyCircuit(M, g, { goAt: 150 });
  const p = f.ev.passes; assert.equal(p.length, 1); assert.ok(p[0].gates.g300 && !p[0].gates.g300.ok, JSON.stringify(p[0].gates));
  assert.ok(f.ev.findings(undefined, p[0]).some((e) => e.id === 'unstable_300')); assert.ok(!ids(f).includes('unstable_300') && !ids(f).includes('continued_unstable'));
  assert.ok(M.evPraise(p[0].ga, p[0].gates, f.ev.findings(undefined, p[0])).length > 10); assert.ok(f.ev.score().total >= 85);
  // and by what the Recorder kept: the bank of the first approach is the first one's
  assert.ok(f.ev.findings(undefined, p[0]).some((e) => e.id === 'bank_final')); assert.deepEqual(ids(f), []); assert.ok(f.ev.series().length > 500 && f.ev.series().every((x) => x.t >= p[0].t1), 'its own samples only');
  // an event of the first approach caps nothing on the second
  const total = f.ev.score().total; f.ev.events.push({ t: p[0].t1 - 5, k: 'wingtip' }); assert.equal(f.ev.score().total, total); f.ev.events.push({ t: f.ev.td.t, k: 'wingtip' }); assert.ok(f.ev.score().total <= 40);
  f.ev.stallWarn = true; f.ev.nextPass(f.ac.t); assert.equal(f.ev.stallWarn, false, 'the near-stall event may come again');
});

test('flying past the runway without a go-around or a touchdown leads round again', () => {
  const f = start('c172s', '21L'), seen = [], own = f.guide.bind(f);
  f.guide = () => { const q = own(); return f.run.final && f.ac.air.hWheel < 60 ? { ...q, gammaCmd: 0 } : q; };
  flyCircuit(M, f, { tMax: 700, until: (f) => f.ev.passes.length && f.run.at.k === 'base', hook: (f) => { if (seen.at(-1) !== f.run.at.k) seen.push(f.run.at.k); } });
  assert.deepEqual(seen.slice(5, 9), ['upwind', 'to-crosswind', 'crosswind', 'to-downwind']); assert.equal(f.ev.passes.length, 1); assert.equal(f.ev.passes[0].ga, null); assert.equal(f.ev.passes[0].td, null);
});

// ───────────────────────── the Autopilot ─────────────────────────
test('the Autopilot takes a circuit only on final: refused on the legs, whose speed and flaps follow the table of the type by themselves, and from the roll-out onto final it lands the seven types inside the window', (t) => {
  const f = start('c172s', '21L'); assert.equal(f.canAp(), false); f.setPilot('ap'); assert.equal(f.pilot, 'man'); assert.equal(start('c172s', '21L', { pilot: 'ap' }).pilot, 'man');
  for (const [end, id] of [...TYPES.map((id) => ['21L', id]), ['03R', 'trainer'], ['03R', 'c172s']]) {
    let took = null; const seen = {}, { f } = fly(id, end, {}, { hook: (f) => {
      const at = f.run.at, k = at.k === 'downwind' && at.s >= f.run.c.sAbeam ? 'abeam' : at.k; if (took === null) (seen[k] ||= []).push([f.appr.cmd, f.ac.cmd.flaps, f.ac.kias(), f.appr.target(300), f.ac.flaps]);
      if (took === null) { if (f.canAp()) { assert.ok(f.run.final); assert.equal(f.appr.leg, null); assert.equal(f.appr.cmd, f.appr.Vapp); f.setPilot('ap'); took = f.ac.air.hWheel / FT; } else assert.notEqual(f.pilot, 'ap'); }
    } });
    const c = f.run.c, V = M.CIRCUIT_TYPES[id].V, td = f.ev.td, W = evWindow(FIELD.aim, 'ppl');
    for (const [k, key] of [['downwind', 'downwind'], ['abeam', 'abeam'], ['to-base', 'abeam'], ['base', 'base'], ['to-final', 'base']]) {
      assert.ok(seen[k].length > 200, `${id} ${k}`); assert.ok(seen[k].every((x) => x[0] === V[key]), `${id} ${k}: ${seen[k][0]}`); const x = seen[k].at(-1);
      // a step down waits until the speed is LEV.auto under its VFE
      const wait = seen[k].findIndex((y) => y[1] === c.flapF[key]), d = M.AC.levers.flaps[M.levNear(M.AC.levers, c.flapF[key])]; assert.ok(wait >= 0 && seen[k].slice(wait).every((y) => y[1] === c.flapF[key]), `${id} ${k}: flaps ${x[1]}`);
      assert.ok(seen[k].slice(0, wait).every((y) => y[2] > d.vfe - M.LEV.auto - 0.1), `${id} ${k}: waits for its VFE only`);
      near(x[2], V[key], 5, `${id} ${k}: KIAS at the end of the piece`); near(x[3], M.iasToCas(M.AC.kias, x[4], V[key]), 0.2, `${id} ${k}: the autothrottle's CAS`);
    }
    near(f.ac.flaps, 1, 1e-9, `${id} landing flaps`);
    t.diagnostic(`${id} ${end}: taken at ${took.toFixed(0)} ft, touchdown ${td.s.toFixed(0)} m, score ${f.ev.score().total} [${ids(f)}]`);
    assert.ok(f.pilot === 'ap' && !f.crashed && td.s >= W.from && td.s <= W.to && f.ev.gates.g300.ok, `${id} ${end} ${td.s}`); assert.ok(took > 320, `${took}`);
  }
});

// ───────────────────────── the brief, the map and the page ─────────────────────────
test('T-LO-33 T-LS-10 the brief of a circuit: สถานการณ์สมมติ with its reason, the height and its source, the legs, the frequencies of the AIP, VT R1, a full stop', () => {
  for (const id of TYPES) for (const end of ENDS) {
    const c = start(id, end).run.c, B = M.circuitBrief(c), all = B.notes.join('\n');
    assert.equal(B.title, `${c.def.name} · ทางวิ่ง ${end}`); assert.equal(B.tag, 'สถานการณ์สมมติ'); assert.ok(all.includes(c.def.reason) && all.includes(c.def.src) && all.includes(c.hNote), all);
    assert.match(all, /TWR 118\.1/); assert.match(all, /GND 121\.9/); assert.match(all, /ATIS 126\.4/); assert.match(all, /AD 2\.18/);
    assert.match(all, /VT R1 .*ENR 5\.1.*3,000 ft/); assert.match(all, /จนหยุด/); assert.equal(/ความเร็วของขา.*ค่าประมาณ/.test(all), c.est, id); assert.match(all, /แฟลป/);
    assert.deepEqual(B.rows.map((r) => r.k), ['downwind', 'abeam', 'base', 'final']);
    const [d, , b, fin] = B.rows; assert.match(d.hdg, /^\d{3}$/); assert.equal(d.kias, M.CIRCUIT_TYPES[id].V.downwind); assert.equal(d.ft, id === 'trainer' ? 1000 : 800); assert.equal(fin.kias, Math.round(c.V.final)); assert.equal(fin.ft, 400);
    near(Math.abs(wrap180(+d.hdg - +fin.hdg)), 180, 1.01, `${end}: downwind against final, still air`); assert.ok(b.t > 5 && d.t > 5); assert.ok(B.rows.every((r) => Number.isInteger(r.t)), 'whole seconds, so 59.6 s is 1:00');
  }
  // the times by hand in still air: the C172S on 21L flies 1,575 m at 90 kt to abeam
  const c = M.circuitFor('21L', (M.setAircraft(CARDS.c172s), 'c172s')), B = M.circuitBrief(c); near(B.rows[0].t, RWY_END['21L'].lda / 2 / (90 * KT), 1, 's to abeam');
  // airliners: no circuit, with the Thai reason
  assert.equal(M.circuitFor('21L', 'a320ceo'), null); assert.match(M.CIRCUIT_NONE, /แนวร่อนตรง/);
});

test('the map of a circuit: landing direction to the right, every point inside the box, the aircraft on the line it flies', () => {
  for (const id of TYPES) for (const end of ENDS) {
    const c = start(id, end).run.c, m = M.circuitMap(c, 150, 60, 6), xy = [...m.d.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)/g)].map((q) => [+q[1], +q[2]]);
    assert.ok(xy.length > 40 && xy.every(([x, y]) => x >= 5.9 && x <= 144.1 && y >= 5.9 && y <= 54.1), `${id} ${end}`);
    const [x0, y0] = m.at({ n: RWY_END[end].thr[0], e: RWY_END[end].thr[1] }), W = c.wp.find((w) => w.k === 'abeam_threshold'), [xa, ya] = m.at(W);
    near(x0, m.rwy[0], 1e-9, 'threshold'); assert.ok(m.rwy[2] > m.rwy[0] && Math.abs(m.rwy[1] - m.rwy[3]) < 1e-9, 'lands to the right'); near(xa, x0, 0.01, 'abeam'); assert.equal(ya < y0, c.side === 'L', 'a left-hand circuit lies above the runway');
    near((ya - y0) / (m.rwy[2] - m.rwy[0]), (c.side === 'L' ? -1 : 1) * c.D / RWY_END[end].lda, 1e-6, 'to scale');
  }
});

// The climb turn after a go-around, flown to the cue: rolling in and levelling off at the circuit height take part of the
// margin of the steady turn (at 25° of bank the two DA40s had the horn for 5 to 7 s here, on speed).
test('flown to the cue of the HUD, no turn onto crosswind after a go-around sets off the stall horn: every light type, with and without the autothrottle', (t) => {
  const seen = [];
  for (const id of TYPES) for (const [end, how] of [['21L', {}], ['03R', { assist: false, autoThr: false }]]) {
    let turn = 0, horn = 0, bank = 0; const { f } = fly(id, end, how, { goAt: 150, until: (f) => f.run.away && f.run.at.i > 2, hook: (f) => {
      if (f.run.away && f.run.at.i === 1) { turn += f.dt; bank = Math.max(bank, Math.abs(f.ac.air.phi) * RAD); if (f.ev.stallHorn) horn += f.dt; }
    } });
    assert.ok(f.run.at.i === 3 && turn > 5, `${id} ${end}: ${turn} s of the turn`); assert.equal(horn, 0, `${id} ${end}: horn ${horn.toFixed(1)} s`);
    if (id.startsWith('da40')) assert.ok(bank < 22, `${id} ${end}: bank ${bank}`); seen.push(`${id} ${end} ${bank.toFixed(0)}°`);
  }
  t.diagnostic(seen.join(', '));
});

// The wind of a weather state (plans B10, B11): VRB and 180V270 wander (wxWindVar) round a circuit drawn for the mean direction,
// a gust is in the turbulence and in the speed band. Path, legs and cue as in a steady wind; the landings of this robot in
// 15 kt with W20 of 15 to 21 kt are its own affair. Our own bounds, about 1.5 times what the two types and two ends need.
test('in the wind of a pasted METAR, varying, VRB or gusting, the robot stays on the line: legs in order, one bank asked for in each turn, no late cue, the 300 ft gate stable', (t) => {
  const REF = Date.UTC(2026, 5, 1, 6), byGust = (d) => d / 3 * (0.177 + 0.000823 * 32.81) ** 0.4 / 0.1, W = { 'VRB05G16KT': byGust(11), '23015KT 180V270': 15, '20015G27KT 160V240': byGust(12), '23015KT': 15 }, worst = { off: 0, dh: 0, bank: 0 };
  for (const [wind, W20] of Object.entries(W)) for (const [id, end] of [['c172s', '21L'], ['trainer', '21R']]) {
    const s = M.readReport(`VTBD 010500Z ${wind} 9999 FEW020 31/23 Q1007`, REF).state, f = start(id, end, { wind: M.wxWind(s), ...M.wxAir(s) }), what = `${id} ${end} ${wind}`, c = f.run.c, legs = [], banks = new Map(), late = [], dirs = new Set();
    near(f.W20, W20, 0.01, `${what} W20 (σu = (G − U)/3, MIL-F-8785C at 10 m)`); assert.equal(M.wxWindVar(f, s, 5), / |VRB/.test(wind), what); const hdg = JSON.stringify(c.legs);
    const { max } = flyCircuit(M, f, { hook: () => {
      const { at, cue } = f.run; if (legs.at(-1) !== at.i) legs.push(at.i); dirs.add(Math.round(f.ac.wind.fromDeg)); if (f.run.final) return;
      if (!banks.has(cue.to)) banks.set(cue.to, cue.bank); assert.equal(cue.bank, banks.get(cue.to), `${what}: one bank for the turn onto ${cue.to}`); if (f.run.panel(f.ac).warn) late.push(f.ac.t);
    } });
    assert.deepEqual(legs, [4, 5, 6, 7, 8], what); assert.deepEqual(late, [], `${what}: no warning on the panel`); assert.ok(f.ev.td && f.ev.td.onRunway && !f.crashed, what); assert.equal(f.ev.gates.g300.ok, true, `${what}: ${JSON.stringify(f.ev.gates.g300.items)}`);
    assert.equal(JSON.stringify(c.legs), hdg); assert.equal(dirs.size > 20, wind !== '23015KT', `${what}: ${dirs.size} directions`);
    assert.ok(max.off < 30 && max.dh < 35 * FT && max.bank < c.maxBank + 4, `${what}: ${JSON.stringify(max)}`); for (const k in worst) worst[k] = Math.max(worst[k], max[k]);
  }
  t.diagnostic(`off the line at most ${worst.off.toFixed(0)} m, ${(worst.dh / FT).toFixed(0)} ft from the height, bank ${worst.bank.toFixed(0)}°`);
});

// The limit of circuitRefused: what this robot can still fly in the turbulence a weather state gives such a wind (W20 = the wind).
// From 24 kt across, the crab on a stable final is over 30°: it is final all the same, for the rules and for the Autopilot.
test('at the most wind a circuit is drawn for, in the turbulence of a weather state, the robot stays on the line, and the crabbed final counts as final', (t) => {
  const most = (id) => { let kt = 20; for (; ; kt += 0.5) { M.setAircraft(CARDS[id]); M.setActiveRunway('21R'); const f = new M.Flight({ wind: { fromDeg: 208, kt: kt + 0.5, W20: 0 } }); if (M.circuitRefused(id, { air: M.circuitAir(f.ac, CARDS[id], id) })) return kt; } }, lim = {};
  for (const [id, off] of [['c172r', 298], ['c172r', 208], ['da40d', 118], ['da42_tae125', 208]]) {
    const kt = lim[id] ??= most(id); let horn = 0; const { f, max } = fly(id, '21R', { wind: { fromDeg: off, kt, W20: kt } }, { until: (f) => f.run.final && f.ac.air.hWheel / FT < 280, hook: (f) => { horn += f.ev.stallHorn && !f.run.final ? f.dt : 0; } });
    t.diagnostic(`${id} ${off}/${kt} kt: ${max.off.toFixed(0)} m, ${(max.dh / FT).toFixed(0)} ft, bank ${max.bank.toFixed(0)}°, horn ${horn.toFixed(1)} s`);
    assert.ok(f.run.final && !f.crashed && max.off < 70 && max.dh < 70 * FT && max.bank < f.run.c.maxBank + 5 && horn < 5, `${id} ${off}/${kt}: ${JSON.stringify(max)}, horn ${horn}`);
  }
  assert.ok(lim.da40d < 30 && lim.c172r > 30 && lim.da42_tae125 > 33, JSON.stringify(lim));
  let took = null; const { f } = fly('c172s', '21R', { wind: { fromDeg: 298, kt: 28, W20: 0 } }, { hook: (f) => { if (took === null && f.canAp()) { took = { h: f.ac.air.hWheel / FT, crab: Math.abs(M.wrapPi(f.ac.air.psi - FIELD.rwyHdg * DEG)) * RAD }; f.setPilot('ap'); } } });
  t.diagnostic(`c172s 298/28 kt: the Autopilot takes it at ${took.h.toFixed(0)} ft with ${took.crab.toFixed(0)}° of crab, touchdown ${f.ev.td.s.toFixed(0)} m`);
  assert.ok(took.h > 330 && took.crab > 30 && f.pilot === 'ap' && !f.crashed && f.ev.td.onRunway && f.ev.gates.g300.ok, JSON.stringify(took));
  const S = f.ev.series().filter((x) => x.h > 60 && x.h < 330 && Math.abs(x.locd) < 1); assert.ok(S.length > 100 && S.filter((x) => Math.abs(x.crab) > 30).length > 50 && S.every((x) => x.fin), `${S.filter((x) => x.fin).length} of ${S.length}`);
});

test('a gust with the throttle in hand: the brief, the final and the HUD give the speed the 300 ft gate wants, and the robot that flies it passes', () => {
  const s = M.readReport('VTBD 231000Z 21015G27KT 9999 FEW020 30/22 Q1010', Date.UTC(2026, 11, 23, 12)).state, o = { wind: M.wxWind(s), ...M.wxAir(s), autoThr: false };
  for (const pilot of ['man', 'ap']) { const f = start('trainer', '21R', { ...o, pilot }); assert.deepEqual([f.run.c.V.final, f.appr.Vapp, M.circuitBrief(f.run.c).rows.at(-1).kias], [101, 101, 101], 'whoever flew before: a circuit is flown by hand'); }
  assert.equal(start('trainer', '21R', { ...o, autoThr: true }).run.c.V.final, 95);
  for (const seed of [1, 2, 4]) { const { f } = fly('trainer', '21R', { ...o, seed }, { until: (f) => !!f.ev.gates.g300 }), G = f.ev.gates.g300; assert.ok(G.items.spd && f.appr.cmd === 101, `seed ${seed}: ${G.iasMean} KIAS`); }
});

test('the page: scene cards with the ends that fit, airliners refused in Thai, one options object, the panel until final, the Autopilot button, the debrief', () => {
  const app = read('src/90-app.js'), hud = read('src/80-hud.js'), html = read('src/template.html');
  for (const id of ['sceneList', 'sceneTxt', 'circBrief', 'circ', 'circLeg', 'circMap', 'circTgt', 'circCue', 'trackBlk', 'track', 'passes']) assert.match(html, new RegExp(`id="${id}"`), id);
  assert.match(app, /VTBD_CIRCUITS/); assert.match(app, /circuitRefused\(/); assert.match(app, /circuitBrief\(/); assert.match(app, /circuitMap\(/);
  assert.match(app, /circuit: circ \? \{ type: app\.train\.type, card: TYPES\[app\.train\.type\]\.card \} : false/);
  assert.equal([...app.matchAll(/SCENARIOS\[/g)].length, 1, 'a fixed wind is read in scnOf only, which gives the wind of the weather state too');
  assert.match(app, /const scnOf = \(k\) => \(k === 'wx' \? \{ \.\.\.wxWind\(app\.wxs\), .*\} : SCENARIOS\[k\]\);/); assert.match(app, /function flightOpts\(\) \{ const sc = scnOf\(app\.train\.scn\), circ = circuitDef\(\); return \{ wind: sc, imc: imcNow\(\), circuit: circ \?/);
  assert.match(app, /const no = toMan \? '' : app\.flight\.apRefused\(\); if \(no\) \{ toast\(no, 3400\); return; \}/); assert.match(app, /fl\.guide\(\)/); assert.doesNotMatch(app, /fl\.ap\.guidance\(\)/);
  assert.match(read('src/87-flow.js'), /a\.gsDots < -1\.6 && a\.s < 0 && !leg/); assert.match(app, /const bad = warnCall\(fl, fl\.config\(\)\.warn, fl\.lever\.gear\); if \(bad\) callout\(bad, true, 400\);/);
  assert.match(app, /Math\.floor\(r\.t \/ 60\)\}:\$\{String\(r\.t % 60\)\.padStart\(2, '0'\)/);
  assert.match(app, /else if \(isLiner\(app\.train\.type\)\) selectType\('trainer'\);\s*if \(app\.mode === 'train'\) refreshSetup\(\);/, 'the airliner cards may come after the user left the training');
  assert.match(app, /Math\.abs\(a\.gsDots\) <= f\.ev\.gsMax/, 'the live row and the gate share their limit');
  // a crash on a leg: no score (Evaluator.score), so no landing figures, no deductions and no touchdown on the chart
  assert.match(app, /showFindings\(f, sc \? sc\.findings : ev\.findings\(\), !!sc\)/); assert.match(app, /x\.ded && scored/); assert.match(hud, /fl\.ev\.td\.leg >= 7 \? fl\.ev\.td : null/);
  // a phone held upright, cockpit view: the strip stands under the heading tape and the panel under the strip
  assert.match(app, /viewport\.dataset\.cam = id;/); assert.match(html, /^ *\.viewport\.manual\[data-cam="cockpit"\] \.instr \{ top: calc\(12% \+ 38px\); \}/m);
  const up = html.slice(html.indexOf('@media (max-width: 560px) and (orientation: portrait) {')); assert.match(up, /^[^\n]*\n[^\n]*\n *\.viewport\[data-cam="cockpit"\] \.circ, \.viewport\.lev\[data-cam="cockpit"\] \.circ \{ top: calc\(12% \+ 134px\); \} \.viewport\[data-cam="cockpit"\] \.circ \{ left: 6px; right: 6px; width: auto;/, 'a band of two lines under the strip and the levers, over the boxes of the HUD'); assert.match(hud, /hy = h \* 0\.12/);
  assert.match(hud, /const leg = fl\.run && !fl\.run\.final/); assert.match(hud, /a\.s < FIELD\.aim - 50 && !leg/);
  assert.deepEqual(Object.keys(SCENARIOS), ['calm', 'head', 'xr', 'xl']); assert.deepEqual(Object.keys(SCENARIOS.xl), ['label', 'rel', 'kt', 'W20']);
  assert.doesNotMatch(read('src/22-circuit.js'), /does not use this module yet/);
});
