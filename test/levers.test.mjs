// The flap and gear levers (plan G3): src/23-levers.js, Flight.setFlap, flapStep, setGear, toggleGear and config of
// src/20-flight.js, and the card leaves controls.flap_lever and gear.retract they read. What is held here:
//   the numbers of every card against the research card's detents and limits; the times of travel; what a lever refuses and what it
//   says; the warnings and the exceeded limits; the start of a 'clean' flight, trimmed on the 3° path; a robot that lowers the
//   gear and the flaps under their limits and is stable at 500 ft, from the distances cleanRefused allows; a landing on the
//   belly; the flaps of a circuit in the pilot's hand; the Autopilot, which flies the landing configuration only; a go-around with
//   the gear and the flaps up; and that a flight whose levers nobody touches is the flight it was, bit for bit.
// Travel times, detent speeds and belly heights are estimates (ค่าประมาณ) unless a card's note cites them; the A320's gear time is
// DLR's measurement (15.6 s, https://elib.dlr.de/214681/). Known gaps: 737 flaps 30 and Airbus CONF 3 are no landing
// configuration here; the simulator's stall speed at the detents between UP and landing is up to 27 kt over the airliner cards'
// tables (one lift increment, legacy aero), and their detent speeds follow the simulator's.
// Run: node --test test/levers.test.mjs (about 1 min)
import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import { M, AIRCRAFT_CARD } from './harness.mjs';
import { flyLevers, flyAround } from './lib/lever_robot.mjs';
import { circuitFlight, flyCircuit } from './lib/circuit_robot.mjs';
import { openFile } from './lib/model.mjs';

const { AC, KT, FT, NM, DEG, RAD, LEV, LEV_TH, LEV_CLEAN_MIN, SCENARIOS } = M;
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const LIGHT = ['c172s', 'c172r', 'da42ng', 'da42_tae125', 'da40d', 'da40_180'], JETS = ['b737_800', 'a320ceo', 'a320neo', 'a321ceo', 'a321neo', 'a330_300'], BIG = [...JETS, 'atr72_600'];
const ALL = ['trainer', ...LIGHT, ...BIG], RETRACT = ['trainer', 'da42ng', 'da42_tae125', ...BIG], FIXED = ALL.filter((id) => !RETRACT.includes(id));
const CARDS = Object.fromEntries(ALL.map((id) => [id, JSON.parse(id === 'trainer' ? fs.readFileSync(AIRCRAFT_CARD, 'utf8') : read(`data/aircraft/${id}.json`))]));
const use = (id, o) => { M.setAircraft(structuredClone(CARDS[id]), o); M.setActiveRunway('21R'); return AC.levers; };
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`);
const hand = (o = {}) => new M.Flight({ wind: SCENARIOS.calm, seed: 5, pilot: 'man', ...o });
const ids = (f) => f.ev.findings().map((e) => e.id);
const thai = (s) => /[ก-๙]/.test(s);
after(() => use('trainer'));

// ───────────────────────── the levers of each type ─────────────────────────
// name, label, degrees, slats, VFE (KIAS, airliners KCAS) and time from the detent before (s); the VFE are the cards' own
// (POH, AFM, FCOM: the notes of aero.flaps.detents and speeds.VFE_kt name them), the names those of the lever in the cockpit
const D = (name, deg, vfe, t, slat = null, label = name) => ({ name, label, deg, slat, vfe, t });
const LEVERS = {
  trainer: [D('UP', 0, null, 0), D('TO', 20, 150, 3, null, 'T/O'), D('LDG', 40, 150, 3)],
  c172s: [D('0', 0, null, 0, null, 'UP'), D('10', 10, 110, 3, null, '10°'), D('20', 20, 85, 3, null, '20°'), D('30', 30, 85, 3, null, '30°')],
  da42ng: [D('UP', 0, null, 0), D('APP', 20, 133, 4), D('LDG', 42, 113, 5)],
  da40_180: [D('UP', 0, null, 0), D('T/O', 20, 108, 3.8), D('LDG', 42, 91, 4.2)],
  b737_800: [D('UP', 0, null, 0), D('1', 1, 250, 5), D('2', 2, 250, 4), D('5', 5, 250, 3), D('10', 10, 210, 2), D('15', 15, 200, 2), D('25', 25, 190, 2), D('30', 30, 175, 2), D('40', 40, 162, 2)],
  a320ceo: [D('0', 0, null, 0, 0), D('1', 0, 230, 13.3, 18), D('2', 15, 200, 8.6, 22), D('3', 20, 185, 2.9, 22), D('FULL', 35, 177, 8.6, 27)],
};
test('the flap lever of each type: the detents in the order of the lever, their VFE and times; the first is up, the last the landing flaps', (t) => {
  for (const id of ALL) {
    const L = use(id), F = L.flaps, S = AC.spd && AC.spd.kind !== 'fixed';
    if (LEVERS[id]) assert.deepEqual(F.map(({ name, label, deg, slat, vfe, t: s }) => ({ name, label, deg, slat, vfe, t: +s.toFixed(1) })), LEVERS[id], id);
    assert.ok(F.length >= 3 && F[0].f === 0 && F.at(-1).f === 1 && L.land === F.length - 1 && F[0].t === 0 && F[0].vfe === null, id);
    for (let i = 1; i < F.length; i++) {
      const a = F[i - 1], b = F[i], what = `${id} ${b.name}`;
      assert.ok(b.f > a.f && b.deg >= a.deg && b.t >= 1 && b.t <= 15, what); near(b.at, a.at + b.t, 1e-9, what);
      assert.ok(b.vfe > 0 && (a.vfe === null || b.vfe <= a.vfe), `${what}: VFE ${b.vfe} after ${a.vfe}`);
    }
    // the speed to fly with a detent: over its own stall warning, under its own VFE and 5 kt or more under the next one's
    for (let i = 0; i < L.land; i++) {
      const d = F[i]; assert.ok(d.v >= d.vw + 5 && d.v >= 1.18 * d.vs, `${id} ${d.name}: ${d.v} kt, warning at ${d.vw.toFixed(1)}`);
      assert.ok((d.vfe === null || d.v <= d.vfe - 5) && d.v <= F[i + 1].vfe - 5, `${id} ${d.name}: ${d.v} kt under the VFE ${d.vfe} and ${F[i + 1].vfe}`);
      if (i) assert.ok(d.v < F[i - 1].v, `${id} ${d.name}`);
    }
    assert.equal(F.at(-1).v, null, id); assert.equal(F.some((d) => d.slat !== null), /^a3/.test(id), `${id}: slats`);
    // the simulator's stall speeds, on the scale of the HUD: the landing flaps' is under Vref, the warning over the stall
    const appr = new M.Approach({ wind: SCENARIOS.calm });
    assert.ok(F.every((d) => d.vw > d.vs + 3) && F.at(-1).vw < appr.Vref, id);
    assert.equal(S, BIG.includes(id));
    t.diagnostic(`${id}: ${F.map((d) => `${d.name} ${d.v ?? '-'}/${d.vfe ?? '-'} kt ${d.t.toFixed(1)} s`).join(', ')}; ${JSON.stringify(L.gear)}`);
  }
});
test('the simulator\'s stall speed of a detent is the one the aircraft stalls at: the trimmed lift curve of levStall against Aircraft.trim, which finds no trim below it', () => {
  for (const id of ['trainer', 'c172s', 'da40d', 'b737_800', 'a320ceo', 'atr72_600']) {
    const L = use(id);
    for (const d of L.flaps) {
      const vs = M.levStall(AC, d.f).vs, at = (kt) => { const f = hand(), rho = f.ac.atm(300).rho; f.ac.gearPos = 1; f.ac.flaps = f.ac.cmd.flaps = d.f; return f.ac.trim({ h: 300, n: 0, e: 0, tas: kt * KT * Math.sqrt(1.225 / rho), gammaA: -3 * DEG, chi: 0 }).ok; };
      assert.ok(at(vs + 3) && !at(vs - 3), `${id} ${d.name}: ${vs.toFixed(1)} kt`);
    }
  }
});
test('the gear: fixed on the C172s and the DA40s, else the time, VLO, VLE and belly height of the card; the A320 family takes DLR\'s 15.6 s', () => {
  const G = { trainer: [6, 150, 150, 150], da42ng: [8, 188, 188, 152], da42_tae125: [8, 194, 194, 156], b737_800: [14, 320, 270, 235], a320ceo: [15.6, 280, 250, 220], a320neo: [15.6, 280, 250, 220], a321ceo: [15.6, 280, 250, 220], a321neo: [15.6, 280, 250, 220], a330_300: [16, 250, 250, 250], atr72_600: [10, 185, 170, 160] };
  assert.deepEqual(Object.keys(G).sort(), [...RETRACT].sort());
  for (const id of ALL) {
    const { gear } = use(id), depth = Math.min(...AC.gear.map((s) => s.b[2]));
    if (!G[id]) { assert.deepEqual(gear, { retract: false, t: null, vle: null, vloDn: null, vloUp: null, belly: null }, id); continue; }
    assert.deepEqual([gear.retract, gear.t, gear.vle, gear.vloDn, gear.vloUp], [true, ...G[id]], id);
    assert.ok(gear.belly > 0.25 * depth && gear.belly < depth - 0.2, `${id}: belly ${gear.belly} m, wheels ${depth.toFixed(2)} m under the CG`);
    // the profile the Evaluator judges with follows the gear
    assert.equal(hand().ev.profile().retract, true, id);
  }
  use('c172s'); assert.equal(hand().ev.profile().retract, false);
});
test('the belly heights are those of this repository\'s own models: the lowest part of the airframe with the wheels, legs and doors left out', () => {
  // the parts of a model that stay out with the gear up: the skin and the engines; the DA42s' nodes also hold the step and
  // the exhausts under the nacelle, which the card leaves out (0.16 m)
  const FILE = { trainer: ['trainer', 0.02], b737_800: ['b738', 0.02], a320ceo: ['a320ceo', 0.05], a320neo: ['a320neo', 0.05], atr72_600: ['atr72_600', 0.05], da42ng: ['da42ng', 0.17], da42_tae125: ['da42_tae125', 0.17] };
  for (const [id, [file, tol]] of Object.entries(FILE)) {
    const { NODES } = openFile(JSON.parse(read(`data/models/${file}.json`))), low = -Math.min(...['fuselage', 'eng1', 'eng2'].filter((k) => NODES[k]).map((k) => NODES[k].box().lo[1]));
    near(use(id).gear.belly, low, tol, `${id}: belly under the CG`); assert.ok(AC.levers.gear.belly <= low + 0.05, id);
  }
});
test('the reader: AC.levers is not enumerable and follows the type and its mass; a card without the leaves gets UP and landing at the old rate; a wrong leaf stops with its path', () => {
  use('trainer'); assert.ok(!Object.keys(AC).includes('levers') && !JSON.stringify(AC).includes('levers')); const L0 = AC.levers;
  use('c172s'); assert.notEqual(AC.levers, L0); assert.equal(AC.levers.flaps.length, 4);
  // an airliner's detent speeds and stall speeds go with the mass, about as its square root
  const a = use('b737_800').flaps[3], m = AC.m, kg = 55000, b = use('b737_800', { mass: kg }).flaps[3];
  near(b.vs / a.vs, Math.sqrt(AC.m / m), 0.004, 'stall speed with the mass'); assert.ok(b.v < a.v);
  // the fallback: a research card in a test, or a card written before plan G3
  const old = (id) => { const c = structuredClone(CARDS[id]); delete c.controls.flap_lever; delete c.gear.retract; return c; };
  M.setAircraft(old('trainer')); let L = AC.levers;
  near(L.flaps.at(-1).at, 1 / LEV.rate, 1e-9, 'the old rate of the flaps'); assert.equal(L.gear.t, LEV.gearS); assert.ok(L.gear.retract && L.est.includes('gear.retract') && L.est.includes('controls.flap_lever'));
  M.setAircraft(old('c172s')); assert.equal(AC.levers.gear.retract, false);
  const bad = (id, path, set) => { const c = structuredClone(CARDS[id]), ks = path.split('.'); set(ks.reduce((o, k) => o[k], c)); let e = null; try { M.setAircraft(c); } catch (x) { e = x; } assert.ok(e && String(e.path ?? e.message).includes(path.split('.').slice(0, 2).join('.')), `${path}: ${e && e.message}`); };
  bad('trainer', 'controls.flap_lever', (l) => { l.v = [l.v[0]]; }); bad('trainer', 'controls.flap_lever', (l) => { l.v.reverse(); });
  bad('trainer', 'controls.flap_lever', (l) => { l.v[1].t_s = 0; }); bad('trainer', 'controls.flap_lever', (l) => { l.v[1].detent = 'no such'; });
  bad('trainer', 'gear.retract', (l) => { l.v.time_s = -1; }); bad('trainer', 'gear.retract', (l) => { l.v.belly_m = 2; }); bad('trainer', 'gear.retract', (l) => { l.v.VLE_kt = 0; });
});

// ───────────────────────── travel ─────────────────────────
const far = (id, o) => { use(id); const f = hand({ dist: 30000, ...o }); return f; };   // high enough to move everything both ways
test('each step of the flaps takes the time of its card, down and up, and stops exactly at its detent; the gear locks after its own time', () => {
  for (const id of ALL) {
    const f = far(id), L = AC.levers, run = (done, max) => { const t0 = f.ac.t; while (!done() && f.ac.t - t0 < max) f.ac.actuators(f.dt), f.ac.t += f.dt; return f.ac.t - t0; };
    for (const dir of [-1, 1]) for (let i = dir < 0 ? L.land - 1 : 1; dir < 0 ? i >= 0 : i <= L.land; i += dir) {
      const r = f.flapStep(dir), s = run(() => f.ac.flaps === L.flaps[i].f, 60); assert.ok(r.ok, `${id} ${L.flaps[i].name}`);
      near(s, L.flaps[dir < 0 ? i + 1 : i].t, 0.01, `${id} flaps ${dir < 0 ? 'up' : 'down'} to ${L.flaps[i].name}`); assert.equal(f.lever.flap, i);
    }
    if (!L.gear.retract) continue;
    f.setGear(0); near(run(() => f.ac.gearPos === 0, 60), L.gear.t, 0.01, `${id} gear up`); f.setGear(1); near(run(() => f.ac.gearPos === 1, 60), L.gear.t, 0.01, `${id} gear down`);
    // turned round halfway it comes back from where it is, at the same rate
    f.setGear(0); run(() => false, L.gear.t / 2); near(f.ac.gearPos, 0.5, 0.01, id); f.setGear(1); near(run(() => f.ac.gearPos === 1, 60), L.gear.t / 2, 0.02, `${id} gear turned round`);
  }
  // all the way in one move takes the sum of the steps, and never overshoots
  const f = far('b737_800'), L = AC.levers; let last = 1; f.setFlap(0); const t0 = f.ac.t;
  while (f.ac.flaps > 0) { f.ac.actuators(f.dt); f.ac.t += f.dt; assert.ok(f.ac.flaps < last && f.ac.flaps >= 0); last = f.ac.flaps; }
  near(f.ac.t - t0, L.flaps.at(-1).at, 0.02, '737 flaps 40 to UP');
});
test('Flight.config: the lever, the degrees between two detents, what moves and what is locked', () => {
  const f = far('trainer'); assert.deepEqual(f.config(), { flap: 2, flapDeg: 40, flapMoving: false, gear: 1, gearPos: 1, gearLocked: true, gearMoving: false, warn: [] });
  f.tick(f.dt); f.setFlap(1); f.setGear(0); for (let i = 0; i < 240 * 1.5; i++) f.tick(f.dt);
  const c = f.config(); assert.deepEqual([c.flap, c.flapMoving, c.gear, c.gearLocked, c.gearMoving], [1, true, 0, false, true]); near(c.flapDeg, 30, 0.2, 'halfway from 40° to 20°'); near(c.gearPos, 0.75, 0.01, 'after a quarter of the 6 s');
  for (let i = 0; i < 240 * 6; i++) f.tick(f.dt);
  const e = f.config(); assert.deepEqual([e.flapDeg, e.flapMoving, e.gearPos, e.gearMoving, e.gearLocked], [20, false, 0, false, false]); assert.notEqual(e, c);
  // a recorded flight holds the levers and what they move
  const R = f.rec.f; assert.ok(R.at(-1).fc === 0.5 && R.at(-1).gc === 0 && R.at(-1).gr === 0 && R.at(-1).fl === 0.5 && R[0].fc === 1, JSON.stringify([R[0], R.at(-1)]));
});

// ───────────────────────── what a lever refuses and says ─────────────────────────
test('a lever does not move while the Autopilot flies, after the flight, past its ends, on a fixed gear or on the ground, and says why in Thai; the flaps move on the ground', () => {
  use('trainer'); const ap = new M.Flight({ wind: SCENARIOS.calm }), still = (f, r, th, what) => { assert.deepEqual(r, { ok: false, th }, what); assert.deepEqual(f.lever, { flap: 2, gear: 1 }, what); assert.equal(f.own, false, what); };
  still(ap, ap.setFlap(0), LEV_TH.ap); still(ap, ap.setGear(0), LEV_TH.ap); still(ap, ap.toggleGear(), LEV_TH.ap);
  let f = hand(); still(f, f.flapStep(1), LEV_TH.down, 'the landing detent is the last'); still(f, f.setGear(1), '', 'the gear is down already');
  assert.ok(f.setFlap(0).ok && f.lever.flap === 0 && f.own); assert.deepEqual(f.flapStep(-1), { ok: false, th: LEV_TH.up }); assert.deepEqual(f.setFlap(0), { ok: false, th: LEV_TH.up });
  assert.ok(f.setFlap(99).ok && f.lever.flap === 2, 'a detent past the end is the last one');
  f.crashed = true; assert.deepEqual([f.setFlap(0).th, f.setGear(0).th], [LEV_TH.over, LEV_TH.over]);
  // on the runway: the gear lever is locked, the flaps may come up
  f = hand(); f.ac.setParked(0, 0); f.ac.updateAir?.(); f.tick(f.dt); assert.ok(f.ac.air.onGround); assert.deepEqual(f.setGear(0), { ok: false, th: LEV_TH.ground }); assert.equal(f.ac.cmd.gear, 1); assert.ok(f.setFlap(0).ok);
  f.lever.gear = 0; assert.deepEqual(f.setGear(1), { ok: true, th: '' }, 'left up in the air, the lever goes back down');
  use('c172s'); f = hand(); assert.deepEqual([f.setGear(0), f.toggleGear()], [{ ok: false, th: LEV_TH.fixed }, { ok: false, th: LEV_TH.fixed }]); assert.equal(f.ac.cmd.gear, 1);
  for (const s of Object.values(LEV_TH)) { const x = typeof s === 'function' ? s('LDG', 91, 'KIAS') : s; assert.ok(thai(x) && x.length < 80, x); }
});
test('too fast is told, not prevented: the toast names the VFE or VLO, the unit of the HUD and the detent', () => {
  use('da40_180'); let f = hand({ dist: 20000 }); f.ac.setApproach({ dist: 20000, ias: 125, flaps: 0 }); f.lever.flap = 0; f.ac.cmd.flaps = 0;
  const v = f.ac.kias(); assert.ok(v > 109, `${v}`); let r = f.setFlap(1); assert.ok(r.ok); assert.equal(r.th, 'แฟลปกำลังกางไป T/O แต่เร็วเกิน VFE (108 KIAS) ให้ลดความเร็ว'); assert.equal(f.ac.cmd.flaps, AC.levers.flaps[1].f);
  assert.equal(f.setFlap(0).th, '', 'flaps up at the same speed: nothing to say');
  use('b737_800'); f = hand({ dist: 20000 }); f.ac.setApproach({ dist: 20000, ias: 245, flaps: 0 }); r = f.setGear(0); assert.deepEqual(r, { ok: true, th: 'ล้อกำลังเก็บ แต่เร็วเกิน VLO (235 KCAS) ให้ลดความเร็ว' }); assert.deepEqual(f.setGear(1), { ok: true, th: '' });
});

// ───────────────────────── warnings and limits ─────────────────────────
const place = (id, o, lever = {}) => { use(id); const f = hand({ dist: 20000 }), L = AC.levers; f.ac.setApproach({ dist: 6000, ...o, gearDown: lever.gear !== 0, flaps: L.flaps[lever.flap ?? L.land].f }); f.lever = { flap: lever.flap ?? L.land, gear: lever.gear ?? 1 }; f.own = true; return f; };
test('the gear warning: the gear not locked with the landing flaps selected at any height, or below 500 ft unless climbing away; never on a fixed gear', () => {
  const w = (f) => f.config().warn;
  assert.deepEqual(w(place('trainer', { ias: 95 }, { gear: 0 })), ['gear'], 'landing flaps, gear up, 1,000 ft');
  assert.deepEqual(w(place('trainer', { ias: 120 }, { gear: 0, flap: 1 })), [], 'approach flaps, 1,000 ft');
  assert.deepEqual(w(place('trainer', { ias: 120, dist: 2000 }, { gear: 0, flap: 1 })), ['gear'], 'approach flaps, 350 ft');
  const f = place('trainer', { ias: 120, dist: 2000 }, { gear: 0, flap: 1 }); f.ac.air.vs = 3; assert.deepEqual(w(f), [], 'climbing away');
  assert.deepEqual(w(place('trainer', { ias: 95 })), []); assert.deepEqual(w(place('c172s', { ias: 65, dist: 2000 }, { flap: 0 })), []);
  // selected down it still sounds until the legs are locked
  const g = place('trainer', { ias: 95 }, { gear: 0 }); g.setGear(1); let s = 0; while (w(g).length) { g.tick(g.dt); s += g.dt; } near(s, 6 * LEV.locked, 0.05, 'until locked');
});
test('VFE, VLO and VLE: a warning from half a knot over; the flaps still out count until they are in; VLO of its direction while the gear moves, else VLE', () => {
  const w = (id, ias, lever) => { const f = place(id, { ias }, lever); return f.config().warn; };
  assert.deepEqual(w('trainer', 150.4, { flap: 1 }), [], 'VFE 150, gear VLE 150'); assert.deepEqual(w('trainer', 151, { flap: 1 }), ['vfe', 'vle']); assert.deepEqual(w('trainer', 151, { flap: 0, gear: 0 }), []);
  assert.deepEqual(w('atr72_600', 151, { flap: 2 }), ['vfe'], 'flaps 30'); assert.deepEqual(w('atr72_600', 172, { flap: 1 }), [], 'flaps 15, gear locked down: VLE 185'); assert.deepEqual(w('atr72_600', 186, { flap: 0 }), ['vle']);
  const f = place('atr72_600', { ias: 172 }, { flap: 1 }); f.setGear(0); f.tick(f.dt); assert.deepEqual(f.config().warn, ['vlo'], 'retracting at 172: VLO 160'); assert.deepEqual(M.levLimit(f, 'vlo'), { v: 160, name: null });
  f.setGear(1); assert.deepEqual(f.config().warn, ['vlo'], 'extending: VLO 170');
  // the lever up, the flaps still nearly out
  const g = place('atr72_600', { ias: 149 }, { flap: 2 }); g.setFlap(0); near(M.levVfe(AC.levers, 0, 1), 150, 0, 'the flaps are still at 30'); near(M.levVfe(AC.levers, 0, AC.levers.flaps[1].f), 185, 0, 'at 15'); assert.equal(M.levVfe(AC.levers, 0, 0), null);
  // KIAS types compare the HUD's reading, not the CAS
  use('c172s'); const V = M.iasToCas(AC.kias, AC.levers.flaps[3].f, 85); assert.ok(Math.abs(V - 85) > 0.2); assert.deepEqual(w('c172s', V, { flap: 3 }), []); assert.deepEqual(w('c172s', V + 1.5, { flap: 3 }), ['vfe']);
});
test('a limit exceeded for a second is an event of the flight with the most it reached, once per time, told in Thai by evOver, and does not count in the score', () => {
  const f = place('trainer', { ias: 158, dist: 15000 }, { flap: 1, gear: 0 }); f.opts.autoThr = false; f.input.thr = 0;
  const top = () => f.ev.events.filter((e) => e.k === 'over'); let vmax = 0;
  while (f.ac.t < 20) { vmax = Math.max(vmax, f.ac.kias()); f.tick(f.dt); }
  assert.equal(top().length, 1, JSON.stringify(top())); const e = top()[0];
  assert.deepEqual([e.lim, e.limit, e.name], ['vfe', 150, 'T/O']); near(e.ias, vmax, 0.3, 'the most it reached'); assert.ok(e.s > 1 && e.s < 15 && e.h > 100, JSON.stringify(e)); assert.ok(f.ac.kias() < 150);
  const th = M.evOver(e); assert.ok(thai(th) && th.includes('150') && th.includes('T/O') && th.includes(String(Math.round(e.ias))), th);
  for (const x of [{ ...e, lim: 'vlo', name: null, down: 0 }, { ...e, lim: 'vlo', name: null, down: 1 }, { ...e, lim: 'vle', name: null }]) assert.ok(thai(M.evOver(x)), M.evOver(x));
  assert.ok(!ids(f).some((k) => /over/.test(k)));
  // half a second over is none
  const g = place('trainer', { ias: 149, dist: 15000 }, { flap: 1, gear: 0 }); g.setGear(1); const w = g.config; let on = true; g.config = () => ({ ...w.call(g), warn: on ? ['vfe'] : [] }); for (let i = 0; i < 240 * 0.5; i++) g.tick(g.dt); on = false; for (let i = 0; i < 240 * 7; i++) g.tick(g.dt); assert.equal(g.ev.events.length, 0);
});

// ───────────────────────── a flight that starts clean ─────────────────────────
const clean = (id, dist, o = {}, mass) => { use(id, mass); return hand({ dist, config: 'clean', ...o }); };
test('config clean: every type starts on the 3° path in a trimmed state its idle can hold, gear up (when it retracts), flaps up or an approach detent, at the speed of that detent, from 2, 3 and 4 NM, every wind and every mass the page offers', (t) => {
  // the light types with the flaps up, the 737 on 5, the Airbus on 2, the ATR on 15
  const START = { b737_800: '5', atr72_600: '15', trainer: 'UP', c172s: '0', c172r: '0' };
  for (const id of ALL) {
    const masses = (CARDS[id].airframe.weights.mass_options?.v ?? []).map((m) => m.kg ?? m), name = START[id] ?? (/^a3/.test(id) ? '2' : 'UP');
    for (const mass of [undefined, ...masses.map((m) => ({ mass: m }))]) for (const nm of [2, 3, 4]) for (const [k, wind] of Object.entries(SCENARIOS)) {
      const f = clean(id, nm * NM, { wind }, mass), L = AC.levers, d = L.flaps[f.lever.flap], a = f.ac.air, what = `${id} ${mass ? mass.mass + ' kg ' : ''}${nm} NM ${k}`;
      assert.ok(f.trim.ok && f.trim.limited === null && f.trim.residual < 1e-8, `${what}: ${JSON.stringify(f.trim)}`);
      assert.equal(d.name, name, what); assert.deepEqual([f.ac.gearPos, f.ac.cmd.gear, f.lever.gear], L.gear.retract ? [0, 0, 0] : [1, 1, 1], what);
      assert.deepEqual([f.ac.flaps, f.ac.cmd.flaps, f.own, f.pilot], [d.f, d.f, true, 'man'], what);
      near(f.ac.kias(), d.v, 0.05, `${what}: speed`); near(f.appr.leg?.kias ?? f.confSpeed().kias, d.v, 1e-6, `${what}: the speed the autothrottle holds`);
      near(a.gsDots, 0, 0.25, `${what}: on the path`); near(a.vs, -a.gs * Math.tan(3 * DEG), 0.02, `${what}: along the path`); near(a.s, -nm * NM, 1, what);
      assert.deepEqual(f.config().warn, [], what);
      if (k === 'calm' && !mass) { if (nm === 3) t.diagnostic(`${id}: ${d.name}, ${f.ac.kias().toFixed(0)} kt, throttle ${f.trim.thr?.toFixed(2) ?? f.ac.thr.toFixed(2)}, ${(a.hWheel / FT).toFixed(0)} ft`); }
    }
  }
});
test('config clean is for a hand flown straight-in approach: the Autopilot does not start one, a circuit keeps its own start, and by default nothing changes', () => {
  assert.equal(clean('trainer', 3 * NM, { pilot: 'ap' }).pilot, 'man');
  const c = CARDS.c172s; use('c172s'); M.setActiveRunway('21L');
  const a = hand({ circuit: { type: 'c172s', card: c }, config: 'clean' }), b = hand({ circuit: { type: 'c172s', card: c } }); assert.deepEqual([...a.ac.x], [...b.ac.x]); assert.equal(a.own, false);
  use('trainer'); const d = hand(), e = hand({ config: 'land' }); assert.deepEqual([...d.ac.x], [...e.ac.x]); assert.deepEqual([d.lever, d.own], [{ flap: 2, gear: 1 }, false]);
});
test('a robot lowers the gear and the flaps under their limits and is stable at 500 and 300 ft from every distance cleanRefused allows (2 NM: the fixed gears; 3 NM: trainer, DA42s, ATR too; 4 NM: every type), no crash, no limit exceeded, no gear warning', (t) => {
  for (const id of ALL) for (const nm of [2, 3, 4]) {
    use(id); const why = M.cleanRefused(nm * NM), least = JETS.includes(id) ? 4 : FIXED.includes(id) ? 2 : 3;
    assert.equal(why === '', nm >= least, `${id} ${nm} NM`); if (why) { assert.ok(thai(why) && why.includes(`${least} NM`) && why.includes('กางล้อกับแฟลป') && why.includes(' 500 ft'), why); continue; }
    for (const k of ['calm', 'head']) {
      if (nm === 4 && k === 'head' && !JETS.includes(id)) continue;   // time
      const f = clean(id, nm * NM, { wind: SCENARIOS[k] }), L = AC.levers, seen = new Set(); let slow = 99;
      const { log } = flyLevers(M, f, { hook: (g) => { for (const w of g.config().warn) seen.add(w); const a = g.ac.air; if (!a.onGround && a.hWheel > 30) slow = Math.min(slow, g.ac.kias() - M.levAt(L, g.ac.flaps, 'vw')); } });
      const what = `${id} ${nm} NM ${k}`, G = f.ev.gates, set = log.find((x) => x.what === 'set'), sc = f.ev.score();
      assert.ok(!f.crashed && f.ev.td && f.ev.done, what); assert.ok(set && set.h > 500, `${what}: configured at ${set && set.h} ft`);
      assert.ok(G.g500.ok && G.g300.ok, `${what}: ${JSON.stringify([G.g500, G.g300])}`); assert.deepEqual([...seen], [], what); assert.deepEqual(f.ev.events.filter((e) => /over|stall|crash/.test(e.k)), [], what);
      assert.equal(log.filter((x) => x.what !== 'set').every((x) => x.th === ''), true, `${what}: ${JSON.stringify(log)}`);
      assert.ok(slow > 3, `${what}: ${slow.toFixed(1)} kt over the stall warning`); assert.ok(!ids(f).some((x) => /gear_up|unstable|near_stall|stall_warning/.test(x)), `${what}: ${ids(f)}`); assert.ok(sc.total >= 70, `${what}: ${sc.total}`);
      t.diagnostic(`${what}: set at ${set.h} ft, ${slow.toFixed(1)} kt over the warning, touchdown ${f.ev.td.s.toFixed(0)} m, ${f.ev.td.vsFpm.toFixed(0)} fpm, score ${sc.total}`);
    }
  }
});
test('the distances have room: a pilot who touches the first lever only after 10 s (a fixed gear from 2 NM: 5 s) is still stable at 500 ft from the shortest one allowed', (t) => {
  for (const id of ALL) {
    const nm = JETS.includes(id) ? 4 : FIXED.includes(id) ? 2 : 3, f = clean(id, nm * NM), { log } = flyLevers(M, f, { wait: nm === 2 ? 5 : 10, until: (g) => !!g.ev.gates.g300 }), G = f.ev.gates;
    assert.ok(G.g500.ok && G.g300.ok, `${id}: ${JSON.stringify([G.g500, G.g300])}`); t.diagnostic(`${id} ${nm} NM: set at ${log.find((x) => x.what === 'set').h} ft`);
  }
});
test('where cleanRefused says no it is so: from 3 NM the 737 is not configured at 500 ft, nor an A321 whose pilot starts after 10 s; from 2 NM no jet, ATR, trainer or DA42 is; a circuit is refused with its own reason', () => {
  for (const [id, nm, wait = 0] of [['b737_800', 3], ['a321ceo', 3, 10], ['a321neo', 3, 10], ['b737_800', 2], ['a320ceo', 2], ['a330_300', 2], ['atr72_600', 2], ['trainer', 2], ['da42ng', 2, 5]]) {
    const f = clean(id, nm * NM); assert.ok(M.cleanRefused(nm * NM), id); flyLevers(M, f, { wait, until: (g) => !!g.ev.gates.g500 }); assert.equal(f.ev.gates.g500.ok, false, `${id} ${nm} NM`);
  }
  use('trainer'); assert.ok(thai(M.cleanRefused(4 * NM, true))); assert.deepEqual(LEV_CLEAN_MIN, { still: [2, 4], fixed: [3, 4], atr: [3, 4], boeing: [4, null], airbus: [4, null] });
  assert.equal(M.cleanRefused(5556), ''); assert.equal(M.cleanRefused(7408), '');   // the distances of the page, whole metres
});
test('DIRECT with the throttle in hand: the trainer and light types are configured and stable the same way', () => {
  for (const id of ['trainer', 'c172s', 'da42ng', 'da40_180']) {
    const f = clean(id, 3 * NM, { assist: false, autoThr: false }); flyLevers(M, f); const what = `${id}: ${JSON.stringify(f.ev.gates.g500)}`;
    assert.ok(!f.crashed && f.ev.td && f.ev.gates.g500.ok && f.ev.gates.g300.ok, what); assert.ok(f.ev.score().total >= 70, `${id} ${f.ev.score().total}`);
  }
});
test('the autothrottle takes the speed down to each detent\'s and to Vapp without falling under it: at most 2.5 kt low in calm air while the pilot sets the flaps, and at most 1.5 kt off at 500 ft', (t) => {
  for (const id of ['trainer', 'da40d', 'da40_180', 'c172r', 'a320ceo', 'b737_800', 'atr72_600']) {
    const f = clean(id, 4 * NM); let low = 0, tgt = 0, at500 = null;
    flyLevers(M, f, { until: (g) => g.ac.air.hWheel < 62, hook: (g) => { const v = g.appr.target(g.ac.air.hWheel), e = g.ac.air.ias / KT - v; if (e < low) { low = e; tgt = v; } if (at500 === null && g.ac.air.hWheel < 500 * FT) at500 = e; } });
    assert.ok(Math.abs(at500) < 1.5, `${id}: ${at500} kt off at 500 ft`); assert.ok(low > -2.5, `${id}: ${low.toFixed(1)} kt under ${tgt.toFixed(0)} kt`); t.diagnostic(`${id}: ${low.toFixed(1)} kt under ${tgt.toFixed(0)}`);
  }
});

test('in IMC the first gate is 1,000 ft: the trainer, the light types and the ATR start from 4 NM, where the robot passes it in calm air and a headwind, also 5 s late; the jets are refused, and most of them fail it from there; nobody passes it from 3 NM', (t) => {
  // as the page starts a hand flight: 12 m high, 40 m right
  const at1000 = (id, nm, k, wait) => { const f = clean(id, nm * NM, { wind: SCENARIOS[k], imc: true, dh: 12, dtl: 40 }), { log } = flyLevers(M, f, { wait, until: (g) => !!g.ev.gates.g1000 }); return { G: f.ev.gates.g1000, log }; };
  for (const id of ALL) {
    use(id); const no = [2, 3, 4].map((nm) => M.cleanRefused(nm * NM, false, { imc: true })), jet = JETS.includes(id);
    assert.deepEqual(no.map((s) => s === ''), [false, false, !jet], id); for (const s of no.filter(Boolean)) assert.ok(thai(s) && s.includes('IMC') && s.includes('1,000 ft') && s.includes('4 NM') && (RETRACT.includes(id) || !s.includes('ล้อ')), `${id}: ${s}`);
    assert.equal(M.cleanRefused(4 * NM, true, { imc: true }), M.cleanRefused(4 * NM, true), 'a circuit keeps its own reason');
    if (jet) { if (/a320/.test(id)) continue; assert.equal(at1000(id, 4, 'calm', 0).G.ok, false, `${id} from 4 NM`); continue; }
    for (const [k, wait] of [['calm', 0], ['calm', 5], ['head', 5]]) { const { G } = at1000(id, 4, k, wait); assert.ok(G.ok, `${id} ${k} after ${wait} s: ${JSON.stringify(G)}`); if (k === 'calm' && wait) t.diagnostic(`${id}: ${G.ias.toFixed(0)} kt at 1,000 ft`); }
    assert.equal(at1000(id, 3, 'calm', 0).G.ok, false, `${id} from 3 NM`);
  }
});

// ───────────────────────── the gear forgotten ─────────────────────────
test('a landing with the gear up comes down on the belly: a crash with the cause gear, at the belly height of the type, with its Thai text; the 500 ft gate and gear_up had said so', (t) => {
  for (const id of RETRACT) {
    const nm = JETS.includes(id) ? 4 : 3, f = clean(id, nm * NM), L = AC.levers, warn = new Set(); let h500 = false;
    flyLevers(M, f, { gear: false, flaps: true, hook: (g) => { if (!g.ac.air.onGround && g.ac.air.hWheel / FT < 480) h500 = h500 || g.config().warn.includes('gear'); for (const w of g.config().warn) warn.add(w); } });
    const e = f.ev.events.find((x) => x.k === 'crash'), a = f.ac.air;
    assert.ok(f.crashed && e, id); assert.equal(e.why, 'gear', `${id}: ${JSON.stringify(e)}`); assert.equal(e.gearPos, 0);
    assert.ok(Math.abs(a.h - L.gear.belly * Math.cos(a.theta) * Math.cos(a.phi)) < 0.05, `${id}: CG at ${a.h.toFixed(2)} m, belly ${L.gear.belly} m`); assert.ok(a.h > 0.3 && !f.ev.td, id);
    assert.ok(h500, `${id}: the gear warning below 500 ft`); assert.equal(f.ev.gates.g500.items.cfg, false, id); assert.ok(ids(f).includes('gear_up'), `${id}: ${ids(f)}`);
    const sc = f.ev.score(); assert.ok(sc === null || sc.total <= 35, `${id}: ${sc && sc.total}`); const th = M.evCrash(e); assert.ok(thai(th) && /ล้อไม่ได้กาง/.test(th), th);
    t.diagnostic(`${id}: ${e.vsFpm.toFixed(0)} fpm, CG ${a.h.toFixed(2)} m`);
  }
});
test('the gear still on its way when the ground comes: the same cause with its own words, no leg locks under the ground, and a gear that locks in time carries', () => {
  const late = (ft) => { const f = clean('trainer', 3 * NM); let done = false; flyLevers(M, f, { gear: false, hook: (g) => { if (!done && g.ac.air.hWheel / FT < ft) { done = true; g.setGear(1); } } }); return f; };
  const f = late(40), e = f.ev.events.find((x) => x.k === 'crash'); assert.equal(e?.why, 'gear'); assert.ok(e.gearPos > 0.05 && e.gearPos < LEV.locked, String(e.gearPos)); assert.ok(/ล้อยังกางไม่สุด/.test(M.evCrash(e)), M.evCrash(e)); assert.equal(f.lever.flap, AC.levers.land - 1, 'the robot waits for the gear before the landing flaps');
  const g = late(200); assert.ok(!g.crashed && g.ev.td, 'six seconds are enough from 200 ft'); assert.ok(ids(g).includes('gear_up'), 'it was up at 500 ft');
  // a leg under the ground waits just short of its lock
  use('trainer'); const b = hand(); b.ac.gearPos = 0.97; b.ac.cmd.gear = 1; b.ac.air.hWheel = -0.2; for (let i = 0; i < 240; i++) b.ac.actuators(b.dt); assert.ok(b.ac.gearPos < LEV.locked && b.ac.gearPos > 0.97, String(b.ac.gearPos)); b.ac.air.hWheel = 0.1; for (let i = 0; i < 240; i++) b.ac.actuators(b.dt); assert.equal(b.ac.gearPos, 1);
  // a fixed gear never ends that way
  const c = clean('c172s', 3 * NM); flyLevers(M, c); assert.ok(c.ev.td && !c.crashed);
});

test('the gear raised just before the touchdown: the crash says so, not that it came down too late, and the debrief holds a finding of it; a gear still locked at the touchdown stays down, whatever the lever says', () => {
  const raise = (id, ft) => { use(id); const f = hand({ dist: 3704 }); let done = false; flyLevers(M, f, { gear: false, hook: (g) => { if (!done && g.ac.air.hWheel / FT < ft) { done = true; assert.ok(g.setGear(0).ok); } } }); return f; };
  for (const id of ['trainer', 'da42ng', 'b737_800', 'atr72_600']) {
    const f = raise(id, 20), e = f.ev.events.find((x) => x.k === 'crash'), x = f.ev.findings().filter((o) => o.id === 'gear_up'); assert.deepEqual([e?.why, e?.lever], ['gear', 0], id); assert.ok(e.gearPos > 0 && f.ev.gates.g500.ok, id);
    assert.match(M.evCrash(e), /^เก็บล้อก่อนแตะพื้น/, id); assert.equal(x.length, 1, id); const T = M.evText(x[0]); assert.ok(!/500/.test(T.title) && /คันล้ออยู่ที่เก็บ/.test(T.seen) && /คงไว้จนจอด/.test(T.fix), JSON.stringify(T));
  }
  const f = raise('trainer', 0.12); assert.ok(f.ev.td && !f.crashed && f.lever.gear === 0 && f.ac.gearPos >= LEV.locked, `${f.crashed} ${f.ac.gearPos}`); assert.ok(!ids(f).includes('gear_up'));
});

// ───────────────────────── the Autopilot ─────────────────────────
test('the Autopilot takes the landing configuration only: apRefused names the gear or the flaps in Thai until both are set, then it lands the type', () => {
  for (const id of ['trainer', 'c172s', 'da42ng', 'b737_800', 'a320ceo', 'atr72_600']) {
    const f = clean(id, 4 * NM), L = AC.levers; assert.equal(f.canAp(), false, id); assert.equal(f.apRefused(), L.gear.retract ? LEV_TH.apGear : LEV_TH.apFlap(L.flaps[L.land].label), id);
    flyLevers(M, f, { until: (g) => { if (g.config().gearLocked && g.ac.flaps < 1 - 1e-6) assert.equal(g.apRefused(), LEV_TH.apFlap(L.flaps[L.land].label), id); return g.canAp(); } });
    assert.deepEqual([f.ac.gearPos, f.ac.flaps, f.lever], [1, 1, { flap: L.land, gear: 1 }], id); assert.equal(f.apRefused(), '');
    f.setPilot('ap'); while (!f.ev.done && !f.crashed && f.ac.t < 400) f.tick(f.dt); assert.ok(f.ev.td && !f.crashed && f.ev.score().total >= 75, `${id}: ${f.ev.score()?.total}`);
  }
  // the gear alone moved in a flight that started configured: it waits for the lock again
  use('trainer'); const f = hand({ dist: 9000 }); assert.ok(f.canAp()); f.setGear(0); f.tick(f.dt); assert.equal(f.apRefused(), LEV_TH.apGear); f.setGear(1); for (let i = 0; i < 240; i++) f.tick(f.dt); assert.equal(f.apRefused(), '');
});

// ───────────────────────── a go-around ─────────────────────────
test('a go-around with the flaps one step at a time and the gear up: no sink, no stall warning, no finding for the flaps; all the flaps at once from low down is ga_flaps_dump', (t) => {
  // the airliners keep the go-around flaps (737: 15) until higher up, as they do to the acceleration altitude
  for (const [id, o] of [['trainer', {}], ['c172s', {}], ['da42ng', {}], ['da42_tae125', {}], ['da40_180', {}], ['b737_800', { first: '15', each: 300 }], ['a320ceo', { each: 300 }], ['atr72_600', { each: 300 }], ['a330_300', { each: 300 }]]) {
    for (const dump of [false, true]) {
      use(id); const f = hand({ dist: 3700, autoThr: false }), L = AC.levers, r = flyAround(M, f, { ...o, dump }), what = `${id}${dump ? ' (all at once)' : ''}: ${JSON.stringify(r.log)}`;
      assert.ok(!f.crashed && f.ev.ga && !f.ev.td && f.ac.air.hWheel / FT >= 395, what); assert.equal(ids(f).includes('ga_flaps_dump'), dump, `${what} ${ids(f)}`);
      if (L.gear.retract) assert.ok(f.lever.gear === 0 && f.ac.gearPos < 0.7, what); assert.ok(!ids(f).includes('gear_up'), what);
      if (dump) continue;
      assert.ok(!ids(f).some((x) => /stall|ga_no_climb/.test(x)) && r.margin > 9 && r.low > 150, `${what} ${ids(f)} ${r.margin}`); assert.ok(f.lever.flap < L.land, what); assert.ok(r.log.every((x) => x.warn === ''), what);
      t.diagnostic(`${id}: ${r.log.map((x) => `${x.h} ft ${x.what} ${x.ias.toFixed(0)}`).join(', ')}; ${r.margin.toFixed(0)} kt over the stall at least`);
    }
  }
});

test('landing flaps raised after the 300 ft gate are a finding that names the height and the detent; the same landing with the flaps left alone has none', () => {
  const land = (id, ft, to) => { use(id); const f = hand({ dist: 3704 }); let done = false; flyLevers(M, f, { flaps: false, hook: (g) => { if (ft && !done && g.ac.air.hWheel / FT < ft) { done = true; assert.ok(g.setFlap(to).ok); } } }); return f; };
  for (const [id, ft, to, name] of [['da40_180', 150, 0, 'UP'], ['da42ng', 150, 1, 'APP'], ['c172s', 60, 0, 'UP'], ['trainer', 30, 0, 'UP'], ['b737_800', 200, 5, '15']]) {
    const f = land(id, ft, to), a = land(id), x = f.ev.findings().find((e) => e.id === 'unstable_300'); assert.ok(f.ev.td && !f.crashed && f.ev.gates.g300.ok, id); assert.ok(x && Math.abs(x.h - ft) < 5 && x.pts === 10, `${id}: ${JSON.stringify(x)}`);
    const T = M.evText(x); assert.ok(/ก่อนแตะพื้น/.test(T.title) && T.seen.includes(`${x.h} ft`) && T.seen.endsWith(`แฟลป ${name}`), JSON.stringify(T)); assert.ok(!ids(f).includes('continued_unstable') && !ids(a).includes('unstable_300'), id);
  }
});

// ───────────────────────── a circuit with the flaps in the pilot's hand ─────────────────────────
test('a press just after the flaps of a circuit moved by themselves the same way takes that step over, and says so: one detent on downwind and in a go-around, not two; 5 s later, or the other way, it moves the lever', () => {
  const press = (id, dir, wait, how = {}) => { const f = circuitFlight(M, CARDS[id], id, '21L'); let r = null, was = null; flyCircuit(M, f, { ...how, hook: (g) => { const A = g.auto; if (!r && A && A.dir === (how.goAt ? -1 : 1) && g.ac.t >= A.t + wait) { was = g.lever.flap; r = g.flapStep(dir); } }, until: (g) => r && g.ac.t > g.auto.t + wait + 3 }); return { f, r, was }; };
  for (const id of ['trainer', 'c172s', 'da42ng', 'da40_180']) {
    const P = id === 'da40_180' ? { f: null } : press(id, 1, 1);     // the DA40s fly downwind with the flaps at T/O already
    if (P.f) { assert.deepEqual(P.r, { ok: true, th: LEV_TH.ownStep(AC.levers.flaps[1].label) }, id); assert.ok(P.was === 1 && P.f.lever.flap === 1 && P.f.own, `${id}: ${P.f.lever.flap}`); }
    const go = press(id, -1, 1, { goAt: 150 }), L = AC.levers; assert.deepEqual([go.r.ok, go.r.th, go.f.lever.flap, go.f.own], [true, LEV_TH.ownStep(L.flaps[L.land - 1].label), L.land - 1, true], id); assert.ok(!ids(go.f).includes('ga_flaps_dump'), id);
  }
  const late = press('trainer', 1, LEV.same + 0.1); assert.deepEqual([late.was, late.f.lever.flap], [1, 2]); const back = press('trainer', -1, 1); assert.deepEqual([back.was, back.f.lever.flap], [1, 0]);
});
test('the flaps of a circuit wait for a speed under their VFE, so in a gusty crosswind nobody is told of a limit the program exceeded; the autothrottle comes down to the final speed without falling under the band', (t) => {
  let held = 0; for (const end of ['21L', '03R']) for (const seed of [1, 2, 3, 4, 5, 6]) {
    const f = circuitFlight(M, CARDS.c172s, 'c172s', end, { wind: SCENARIOS.xl, seed }), L = AC.levers; flyCircuit(M, f, { until: (g) => g.run.final && g.lever.flap === L.land, hook: (g) => { const i = M.levNear(L, g.run.flaps); if (g.lever.flap < i) { held += g.dt; assert.ok(g.ac.kias() > L.flaps[i].vfe - LEV.auto - 0.5, `${g.ac.kias()}`); } } });
    assert.deepEqual(f.ev.events.filter((e) => e.k === 'over'), [], `${end} seed ${seed}`); assert.equal(f.own, false);
  }
  t.diagnostic(`C172S in xl: the flaps waited ${held.toFixed(0)} s in 12 circuits`); assert.ok(held > 5);
  // with neither the flaps nor the throttle in his hand an overspeed is not the pilot's; with the throttle it is
  for (const autoThr of [true, false]) { const f = circuitFlight(M, CARDS.c172s, 'c172s', '21L', { autoThr }); f.config = () => ({ warn: ['vfe'] }); for (let i = 0; i < 240 * 3; i++) f.tick(f.dt); assert.equal(f.ev.events.filter((e) => e.k === 'over').length, autoThr ? 0 : 1); }
  for (const id of ['da42ng', 'da42_tae125', 'da40d', 'c172r']) {
    let low = 0; const f = circuitFlight(M, CARDS[id], id, '21L'); flyCircuit(M, f, { until: (g) => g.run.final && g.ac.air.hWheel < 61, hook: (g) => { if (g.run.final) low = Math.min(low, g.ac.kias() - g.appr.Vapp); } });
    assert.ok(low > -4, `${id}: ${low.toFixed(1)} kt under Vapp`); assert.ok(!ids(f).includes('slow'), id); t.diagnostic(`${id}: at most ${(-low).toFixed(1)} kt under Vapp down to 200 ft`);
  }
});
test('in a circuit the flaps follow the legs until the pilot moves the lever, which is told once; then they stay where he puts them, the speeds stay the legs\' where the flaps allow it, and the circuit is landed as before', (t) => {
  for (const id of ['trainer', 'c172s', 'da42ng', 'da40_180']) {
    const mk = () => circuitFlight(M, CARDS[id], id, '21L'), marg = (g) => (g.ac.air.onGround || g.ac.air.hWheel < 15 ? 99 : g.ac.kias() - M.levAt(AC.levers, g.ac.flaps, 'vw')); let slowA = 99;
    const a = flyCircuit(M, mk(), { hook: (g) => { slowA = Math.min(slowA, marg(g)); const i = M.levNear(AC.levers, g.run.flaps); assert.ok(g.lever.flap === i || (g.lever.flap < i && g.ac.kias() > AC.levers.flaps[i].vfe - LEV.auto - 0.5), id); } }).f, f = mk(), L = AC.levers, F = L.flaps; let said = '', mine = -1, over = [], slow = 99;
    assert.equal(a.own, false); assert.equal(a.lever.flap, L.land); assert.ok(F.some((d) => Math.abs(d.f - f.ac.flaps) < 0.02) || f.lever.flap >= 0);
    // he takes the lever on downwind, to a detent the legs would not have there, then sets the others by himself, one at a time where the legs would
    const { max } = flyCircuit(M, f, { hook: (g) => {
      const c = g.config(), v = g.ac.kias(), at = g.run.at.k; over.push(...c.warn); slow = Math.min(slow, marg(g));
      if (mine < 0 && g.ac.t > 5) { mine = g.lever.flap ? 0 : 1; const r = g.setFlap(mine); said = r.th; assert.ok(r.ok && g.own, id); }
      if (at !== 'downwind' && !c.flapMoving && c.flap < L.land && g.ac.t > 5 && v < F[c.flap + 1].vfe - 3 && F[c.flap + 1].f <= g.run.flaps + 0.05) assert.equal(g.flapStep(1).th, '', 'told once');
      if (at === 'downwind' && g.ac.t > 6) assert.equal(g.lever.flap, mine, `${id}: the legs do not move them`);
      if (at === 'downwind' && g.ac.t > 25) near(g.appr.leg.kias, Math.max(g.run.kias, 1.3 * F[mine].vs), 0.01, `${id}: the speed of the leg`);
    } });
    assert.equal(said, LEV_TH.own, id); assert.deepEqual(over, [], id);
    const S = f.ev.score(), A = a.ev.score(); assert.ok(!f.crashed && f.ev.td && f.ev.gates.g300.ok, `${id}: ${JSON.stringify(f.ev.gates.g300)}`); assert.ok(S.total >= A.total - 8, `${id}: ${S.total} against ${A.total}`); assert.ok(slow > slowA - 3 && max.off < 40, `${id}: ${slow} ${max.off}`);
    t.diagnostic(`${id}: ${A.total} → ${S.total}, touchdown ${a.ev.td.s.toFixed(0)} → ${f.ev.td.s.toFixed(0)} m, ${max.off.toFixed(0)} m off the path, ${slow.toFixed(1)} kt over the warning (${slowA.toFixed(1)} when the flaps follow the legs)`);
  }
  const f = circuitFlight(M, CARDS.trainer, 'trainer', '21L'); assert.equal(f.apRefused(), LEV_TH.apFinal);
});

// ───────────────────────── a flight nobody touches the levers of ─────────────────────────
const auto = (m, card, k, o = {}, end = '21R') => { m.setAircraft(structuredClone(card)); m.setActiveRunway(end); const f = new m.Flight({ wind: m.SCENARIOS[k], seed: 5, ...o }); while (!f.ev.done && !f.crashed && f.ac.t < 300) f.tick(f.dt); return f; };
test('an autoland leaves the levers alone: gear and flaps down from the first step to the last on every type, no warning and no event of them', () => {
  for (const id of ALL) { const f = auto(M, CARDS[id], 'calm'); assert.ok(f.rec.f.every((x) => x.fl === 1 && x.gr === 1 && x.fc === 1 && x.gc === 1), id); assert.deepEqual([f.own, f.lever, f.config().warn], [false, { flap: AC.levers.land, gear: 1 }, []], id); assert.ok(!f.ev.events.some((e) => e.k === 'over' || e.why === 'gear'), id); }
});
test('bit for bit the flight it was: every type, seed 5, calm and xl, against the sources and cards of main as long as main has no levers', (t) => {
  // once this work is on main there is nothing older to compare with, and the touchdown bands of the other tests hold the autolands
  const git = (p) => execFileSync('git', ['-C', new URL('..', import.meta.url).pathname, 'show', `origin/main:${p}`], { encoding: 'utf8', maxBuffer: 1e8, stdio: ['ignore', 'pipe', 'ignore'] });
  let was; try { was = git('test/harness.mjs'); } catch { return t.skip('no origin/main here'); }
  const src = /PURE = \[([^\]]*)\]/.exec(was)[1].match(/[\w-]+\.js/g).map((f) => git('src/' + f));   // the files main has, by its own list
  if (/leversFrom/.test(src.join())) return t.skip('main has the levers');
  const old = new Function(`"use strict";\n${src.join('\n')}\nreturn { Flight, setAircraft, setActiveRunway, SCENARIOS };`)();
  for (const [n, id] of ALL.entries()) for (const k of ['calm', 'xl']) {
    const end = k === 'calm' ? '21R' : ['21R', '21L', '03L', '03R'][n % 4], f = auto(M, CARDS[id], k, {}, end), g = auto(old, JSON.parse(git(`data/aircraft/${id}.json`)), k, {}, end), what = `${id} ${end} ${k}`;
    assert.deepEqual([...f.ac.x], [...g.ac.x], what); assert.equal(f.ac.t, g.ac.t, what); assert.equal(f.rec.f.length, g.rec.f.length, what);
    g.rec.f.forEach((x, i) => { for (const key in x) assert.deepEqual(f.rec.f[i][key], x[key], `${what} ${key} at ${x.t}`); });
    assert.equal(f.ev.score().total, g.ev.score().total, what); assert.deepEqual(ids(f), ids(g), what); assert.equal(JSON.stringify(f.ev.events), JSON.stringify(g.ev.events), what);
  }
});
