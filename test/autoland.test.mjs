// The airliners' own Autopilot laws (plans M1, M2 and M5: Autopilot.updateType, the card leaves afcs.laws) and the ground
// spoilers (Aircraft.groundSpoilers). Research ids T-O-*: the acceptance tests of
// docs/research/03-airliners/09-afcs-autoland.md; T-O-03 to T-O-08 are equation tests (perfect path tracking), T-O-10 to
// T-O-13 and T-O-22 are 6-DOF. Where the simulator misses a research value the test says "known gap", logs the research
// value and pins what the simulator does (our own regression pin). The other bands are regression pins too (estimates),
// those of the sample and of the bounce, hand-back and robustness cases from the review of the two prototypes of the laws.
// For the trainer and the light types there is one test here: flying an airliner first does not change a landing by one bit,
// and that landing is where it was in earlier versions to a micrometre.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';

const { AC, FIELD, Flight, SCENARIOS, setActiveRunway, setAircraft, typeGains, RWY_END, KT, FT, DEG, RAD, G0 } = M;
const cards = new Map(), card = (id) => cards.get(id) ?? cards.set(id, JSON.parse(fs.readFileSync(new URL(`../data/aircraft/${id}.json`, import.meta.url), 'utf8'))).get(id);
const IDS = ['a320ceo', 'b737_800', 'a320neo', 'a330_300', 'a321neo', 'atr72_600', 'a321ceo'];
const masses = (id) => card(id).airframe.weights.mass_options.v;
const restore = () => { setAircraft(card('trainer')); setActiveRunway('21R'); };
const TG = Math.tan(3 * DEG), FPM = FT / 60;
const near = (x, want, tol, what) => assert.ok(Math.abs(x - want) <= tol, `${what}: ${x} (want ${want} ± ${tol})`);
const within = (x, lo, hi, what) => assert.ok(x >= lo && x <= hi, `${what}: ${x} (want ${lo} … ${hi})`);
// a wind from its head and crosswind components, kt (+ from the right), and the Dryden intensity W20
const wind = (hw, xw, W20) => ({ rel: Math.atan2(xw, hw) * RAD, kt: Math.hypot(hw, xw), W20, label: '' });
const actuators = (rate, tau) => { for (const k of ['de', 'da', 'dr']) AC.act[k] = { rate: rate * DEG, tau }; };

// ───────────────────────── one landing ─────────────────────────
// Fly one approach from 5,500 m to the stop (or a crash) and return what the tests read. o: rwy, wind, seed, mass, rating,
// act [rate deg/s, lag s], gain (the control power of the aircraft the Autopilot's gains do not know of: Cmde, Clda, Cndr),
// noSpoil, hand (take over by ASSIST at hand.from m of wheel height and give back at hand.back m, the robot flying the
// Autopilot's guidance; or push: hold the stick half forward from hand.from down until the sink passes hand.push fpm, then
// give back), dist and dh (the start), each(f, out) after every tick, before(f) before every tick
function fly(id, o = {}) {
  const c = card(id);
  setAircraft(c, { mass: o.mass, rating: o.rating }); setActiveRunway(o.rwy ?? '21R');
  if (o.act) actuators(...o.act);
  if (o.noSpoil) AC.spoil = null;
  const tail = c.ops?.tailstrike_pitch_deg?.v;
  const f = new Flight({ wind: o.wind ?? SCENARIOS.calm, pilot: 'ap', seed: o.seed ?? 5, dist: o.dist ?? 5500, dh: o.dh ?? 0 });
  if (o.gain) {
    const nom = [AC.Cmde, AC.Clda, AC.Cndr], put = (k) => { [AC.Cmde, AC.Clda, AC.Cndr] = nom.map((v) => v * k); }, upd = f.ap.update;
    f.ap.update = function (dt) { put(1); const r = upd.call(this, dt); put(o.gain); return r; };
    put(o.gain);
  }
  const r = { f, bounce: 0, vs2: 0, latMax: 0, latFast: 0, over21: 0, gs: 0, loc: 0, locN: 0, locOut: 0, tail: false, tFlare: null, tRet: null, tIdle: null, sinkPeak: 0, steps: [], dv: null };
  let was = false, hand = 0;
  while (f.ac.t < 300 && !f.ev.done && !f.crashed) {
    const a0 = f.ac.air, vs0 = a0.vs, t0 = f.ac.t;
    if (o.hand) {
      if (hand === 0 && a0.hWheel < o.hand.from) { hand = 1; f.setPilot('man'); }
      else if (hand === 1 && (o.hand.push ? -a0.vs / FPM > o.hand.push : a0.hWheel < o.hand.back)) {
        const de = f.ac.de; hand = 2; f.setPilot('ap'); r.backAt = a0.hWheel;
        o.before?.(f); f.tick(f.dt); r.steps.push(Math.abs(f.ac.cmd.de - de) / DEG); continue;
      }
      if (hand === 1 && o.hand.push) f.input.y = -0.5;
      else if (hand === 1) { const g = f.ap.guidance(); f.input.y = Math.max(-1, Math.min(1, (g.gammaCmd - a0.gamma) * 4)); f.input.x = Math.max(-1, Math.min(1, g.phiCmd * 2)); }
    }
    o.before?.(f);
    f.tick(f.dt);
    const a = f.ac.air, h = a.hWheel, on = a.wow[0] || a.wow[1] || a.wow[2];
    if (r.tFlare === null && f.ap.mode === 'FLARE') { r.tFlare = t0; r.hF = f.ap.hFlare; r.tau = f.ap.tau; r.hB = f.ap.hB; r.vg = a.gs; }
    if (f.ap.mode === 'FLARE' && r.tRet === null && h < (AC.afcs?.retard.h ?? -1)) r.tRet = f.ac.t;
    if (f.ap.mode === 'FLARE' && r.tIdle === null && f.ac.cmd.thr <= AC.idle + 0.005) r.tIdle = f.ac.t;
    if (!f.ev.td) {
      if (h > 15.2 && h < 152) r.gs = Math.max(r.gs, Math.abs(a.gsDots));
      if (h > 30.5 && h < 91.4) { r.locN++; r.loc = Math.max(r.loc, Math.abs(a.locDots)); if (Math.abs(a.locDots) > 1 / 3) r.locOut++; }
    } else {
      if (r.sink === undefined) r.sink = -vs0 / FPM;   // the sink rate at the first contact, fpm: before the strut takes it
      if (!on) r.bounce = Math.max(r.bounce, h); else if (!was) r.vs2 = Math.min(r.vs2, vs0 / FPM);
      r.latMax = Math.max(r.latMax, Math.abs(a.t));
      if (a.gs > 40 * KT) r.latFast = Math.max(r.latFast, Math.abs(a.t));
    }
    if (h < 3 && on && tail) { const k = Math.min(1, (a.load[1] + a.load[2]) / (0.9 * AC.m * G0)); if (a.theta * RAD > tail.gear_extended - (tail.gear_extended - tail.gear_compressed) * k) r.tail = true; }
    was = on;
    o.each?.(f, r);
  }
  const td = f.ev.td;
  r.stop = f.ev.stopS; r.rolledOut = r.stop !== null && r.stop < RWY_END[o.rwy ?? '21R'].lda;   // came to rest on the runway, before its end
  r.hand = hand; r.crashed = f.crashed; r.ev = [...new Set(f.ev.events.map((e) => e.k))];
  if (td) { r.yStop = Math.abs(f.ac.air.t); r.s = td.s; r.y = td.tl; r.pitch = td.pitch; r.bank = Math.abs(td.bank); r.dv = td.ias - f.appr.vapp; r.noseFirst = td.noseFirst; r.tTd = td.t; }
  return r;
}
const show = (r) => r.s === undefined ? `no touchdown${r.crashed ? ', crash' : ''}` : `${r.crashed ? 'CRASH ' : ''}s ${r.s.toFixed(1)} m, ${r.sink.toFixed(0)} fpm, V−Vapp ${r.dv.toFixed(1)} kt, θ ${r.pitch.toFixed(1)}°, y ${r.y.toFixed(1)} m, bounce ${r.bounce.toFixed(2)} m, second ${(-r.vs2).toFixed(0)} fpm, rollout |y| ${r.latMax.toFixed(1)} m, G/S ${r.gs.toFixed(2)} LOC ${r.loc.toFixed(2)} dot, stop ${r.stop?.toFixed(0)} m`;

// ───────────────────────── calm, 21R, seed 5 ─────────────────────────
const CALM = new Map(), calm = (id) => CALM.get(id) ?? CALM.set(id, (() => {
  const cmd = [];   // the flare's commanded path angle against the flare law ḣ = −(h + hB)/τ, rad
  let h = 0, V = 0, q = 0;
  const r = fly(id, {
    before: (f) => { h = Math.max(f.ac.air.hWheel ?? 0, 0); V = f.ac.air.V; q = f.ac.air.q; },
    each: (f, x) => {
      if (f.ev.td) { x.qPeak = Math.min(x.qPeak ?? 0, f.ac.air.q / DEG); if (x.qNose === undefined && f.ac.air.wow[0]) x.qNose = q / DEG; }   // the derotation, deg/s: its peak, and as the nose wheel touches
      if (f.ap.mode === 'FLARE') cmd.push(Math.abs(f.ap.out.gammaCmd - Math.asin(Math.max(-0.2, -(h + f.ap.hB) / f.ap.tau / Math.max(V, 20))))); },
  });
  r.cmdErr = Math.max(...cmd); r.nCmd = cmd.length;
  return r;
})()).get(id);
// stop: the point of rest, m from the threshold; q: the pitch rate as the nose wheel touches, deg/s
const CALM_STOP = { a320ceo: 1737, b737_800: 1895, a320neo: 1797, a330_300: 1841, a321neo: 1964, atr72_600: 1486, a321ceo: 1987 };
const CALM_Q = { a320ceo: -2.64, b737_800: -2.47, a320neo: -2.66, a330_300: -2.59, a321neo: -2.32, atr72_600: -1.45, a321ceo: -2.33 };
const CALM_TD = { a320ceo: 491.0, b737_800: 533.0, a320neo: 499.9, a330_300: 465.9, a321neo: 533.8, atr72_600: 414.4, a321ceo: 539.0 };
// T-O-10 asks Vapp ± 5 kt at the touchdown; the A320 family loses a little more in its flare (kt under Vapp, measured)
const SLOW = { a320ceo: -5.55, a320neo: -5.54, a321neo: -5.73, a321ceo: -5.61 };

test('T-O-10 calm 21R seed 5, every airliner: touchdown 150–750 m (aim 380–540), sink 100–240 fpm, |y| ≤ 2 m, bank ≤ 2°, Vapp ± 5 kt (known gap: the A320 family)', (t) => {
  try {
    for (const id of IDS) {
      const r = calm(id);
      t.diagnostic(`${id}: ${show(r)}`);
      assert.ok(!r.crashed && r.s !== undefined, `${id}: ${show(r)}`);
      within(r.s, 150, 750, `${id} point`); within(r.s, 380, 540, `${id} point, aim`);
      within(r.sink, 100, 240, `${id} sink fpm`);
      assert.ok(Math.abs(r.y) <= 2 && r.latMax <= 2, `${id}: y ${r.y}, rollout ${r.latMax}`);
      assert.ok(r.bank <= 2, `${id}: bank ${r.bank}`);
      if (SLOW[id]) { t.diagnostic(`known gap T-O-10 ${id}: research Vapp ± 5 kt, sim ${r.dv.toFixed(2)} kt`); near(r.dv, SLOW[id], 0.5, `${id} V − Vapp (known gap)`); }
      else near(r.dv, 0, 5, `${id} V − Vapp`);
      // our own pins
      near(r.s, CALM_TD[id], 10, `${id} point`);
      within(r.sink, 130, 210, `${id} sink fpm`); assert.ok(r.dv >= -7, `${id}: V − Vapp ${r.dv}`); within(r.pitch, 2.5, 7, `${id} pitch`);
      assert.ok(r.bounce < 0.1 && r.latMax < 0.5 && r.gs < 0.3 && r.locOut === 0, `${id}: ${show(r)}, ${r.locOut} ticks beyond 1/3 dot of LOC`);
      assert.ok(!r.noseFirst && !r.tail, `${id}: nose first ${r.noseFirst}, tail ${r.tail}`);
      assert.ok(r.rolledOut, `${id}: ${show(r)}`); near(r.stop, CALM_STOP[id], 0.05 * CALM_STOP[id], `${id} stop`);
      assert.deepEqual(r.ev, [], `${id}: events`);
    }
  } finally { restore(); }
});

// The card's q_derot_dps limits the rate commanded; the aircraft passes it, because the moment of the main wheels' load is not
// in the trim feed-forward. The research proposes 1.6 deg/s (an estimate, 09-afcs-autoland.md §3.9.9).
test('derotation, calm 21R: the nose comes down at most at 3.4 deg/s and touches at 1.4 to 2.7 deg/s (every airliner, pinned)', (t) => {
  try {
    for (const id of IDS) {
      const r = calm(id);
      t.diagnostic(`${id}: peak ${r.qPeak.toFixed(2)} deg/s, ${r.qNose.toFixed(2)} deg/s as the nose wheel touches`);
      near(r.qNose, CALM_Q[id], 0.2, `${id} pitch rate at the nose-wheel contact`); assert.ok(r.qPeak > -3.4, `${id}: peak ${r.qPeak} deg/s`);
    }
  } finally { restore(); }
});

// ───────────────────────── the flare law (perfect tracking) ─────────────────────────
// The law of the card on an AC of that type at ground speed kt: what Autopilot.flareShape makes of it, and the flare it
// gives when the path follows ḣ = −(h + hB)/τ exactly. gpi: the wheel path's ground point, m from the threshold (T-O-02)
function kinematic(id, vgKt, gpi = 0) {
  setAircraft(card(id)); setActiveRunway('21R');
  const ap = new Flight({ pilot: 'ap', seed: 5 }).ap, vg = vgKt * KT;
  ap.flareShape(vg * TG);
  const { hFlare: hF, tau, hB } = ap, time = tau * Math.log((hF + hB) / hB);
  return { ap, hF, tau, hB, time, sink: hB / tau, s: gpi - hF / TG + vg * time };
}

test('T-O-05 the Airbus flare height is 4 s of sink within 45–60 ft (every Airbus card)', () => {
  try {
    for (const id of ['a320ceo', 'a320neo', 'a321ceo', 'a321neo', 'a330_300']) {
      setAircraft(card(id));
      const ap = new Flight({ pilot: 'ap', seed: 5 }).ap;
      [[400, 45], [709, 47.3], [750, 50], [800, 53.3], [1000, 60]].forEach(([fpm, ft]) => {
        ap.flareShape(fpm * FPM);
        near(ap.hFlare / FT, ft, 0.1, `${id} at ${fpm} fpm, ft`);
      });
    }
  } finally { restore(); }
});

test('T-O-04 constant V_G·τ: with the research\'s 42 ft the flare starts at the same height and ends at the same place at 110, 125 and 140 kt (737 card)', (t) => {
  try {
    for (const kt of [110, 125, 140]) {
      setAircraft(card('b737_800'));
      AC.afcs.flare.hMin = AC.afcs.flare.hMax = 42 * FT;   // the tuning of the research's comparison; the card flies 50 ft (T-O-03)
      const ap = new Flight({ pilot: 'ap', seed: 5 }).ap, vg = kt * KT; ap.flareShape(vg * TG);
      const s = 233.2 - ap.hFlare / TG + vg * ap.tau * Math.log((ap.hFlare + ap.hB) / ap.hB);
      t.diagnostic(`${kt} kt: flare ${(ap.hFlare / FT).toFixed(2)} ft, V_G·τ ${(vg * ap.tau).toFixed(2)} m, touchdown ${(s / FT).toFixed(1)} ft`);
      near(ap.hFlare / FT, 42, 0.1, `${kt} kt flare height, ft`); near(s / FT, 1513, 5, `${kt} kt touchdown, ft`);
    }
  } finally { restore(); }
});

test('T-O-03 (737, 142.1 kt) and T-O-06 (A320ceo 133.6 kt, A330 140 kt) with perfect tracking: flare height, τ, time, sink and point of the cards\' flare laws', (t) => {
  try {
    const R = kinematic('b737_800', 142.1, 233.2);
    near(R.hF, 15.24, 0.1, '737 h_F'); near(R.tau, 4.93, 0.05, '737 τ'); near(R.time, 8.1, 0.2, '737 time'); near(R.sink, 0.74, 0.03, '737 sink'); near(R.s, 535, 10, '737 point');
    const A = kinematic('a320ceo', 133.6, 220.9);
    near(A.sink, 0.762, 0.02, 'A320 sink'); near(A.time, 7.88, 0.2, 'A320 time'); near(A.s, 488, 10, 'A320 point');
    const B = kinematic('a330_300', 140, 150.7);
    near(B.hF / FT, 49.5, 0.2, 'A330 h_F'); near(B.sink, 0.762, 0.02, 'A330 sink'); near(B.time, 8.02, 0.2, 'A330 time'); near(B.s, 440, 10, 'A330 point');
    for (const [id, x] of [['737', R], ['A320ceo', A], ['A330', B]]) t.diagnostic(`${id}: h_F ${x.hF.toFixed(2)} m, τ ${x.tau.toFixed(3)} s, ${x.time.toFixed(3)} s, ${x.sink.toFixed(3)} m/s, s ${x.s.toFixed(1)} m`);
  } finally { restore(); }
});

test('T-O-03 and T-O-06 flown in 6-DOF at each card\'s own speed and mass, calm 21R: the flare law is the one commanded; known gaps in sink, time and point', (t) => {
  // [research value, tolerance, simulator's pin, pin's tolerance]; a row that meets the research is a plain assert
  const ROWS = {
    b737_800: { sink: [0.74, 0.03, 0.857, 0.03], time: [8.1, 0.2, 7.56, 0.15], s: [535, 10] },
    a320ceo: { sink: [0.762, 0.02, 0.863, 0.03], time: [7.88, 0.2], s: [488, 10] },
    a330_300: { sink: [0.762, 0.02, 0.874, 0.03], time: [8.02, 0.2], s: [440, 10, 465.9, 8], hF: [49.5 * FT, 0.2 * FT, 16.08, 0.15] },
  };
  try {
    for (const [id, row] of Object.entries(ROWS)) {
      const r = calm(id), got = { sink: r.sink * FPM, time: r.tTd - r.tFlare, s: r.s, hF: r.hF };
      t.diagnostic(`${id}: flare from ${r.hF.toFixed(2)} m (${(r.hF / FT).toFixed(1)} ft) at V_G ${(r.vg / KT).toFixed(1)} kt, τ ${r.tau.toFixed(3)} s, ${got.time.toFixed(2)} s, ${got.sink.toFixed(3)} m/s, s ${got.s.toFixed(1)} m`);
      assert.ok(r.nCmd > 240 && r.cmdErr < 1e-4, `${id}: commanded path angle off the flare law by ${r.cmdErr} rad over ${r.nCmd} ticks`);
      // the law's own numbers at the speed flown: h_F and τ as T-O-03 and T-O-06 define them
      if (id === 'b737_800') { near(r.hF, 15.24, 0.1, `${id} h_F`); near(r.tau, (15.24 + 3.658) / (r.vg * TG), 0.05, `${id} τ`); }
      else { near(r.hF, Math.min(18.29, Math.max(13.72, 4 * r.vg * TG)), 0.05, `${id} h_F`); near(r.tau, r.hF / (r.vg * TG - 0.762), 0.05, `${id} τ`); }
      for (const [k, [want, tol, pin, ptol]] of Object.entries(row)) {
        if (pin === undefined) near(got[k], want, tol, `${id} ${k}`);
        else { t.diagnostic(`known gap ${id} ${k}: research ${+want.toFixed(3)} ± ${+tol.toFixed(3)}, sim ${got[k].toFixed(3)}`); near(got[k], pin, ptol, `${id} ${k} (known gap)`); }
      }
    }
  } finally { restore(); }
});

test('T-O-08 737 retard: 27 ft of radio height comes 2.50 / 2.29 / 2.10 s into the flare at 130 / 142.1 / 155 kt, and the 737 is at idle within 0.5 s of the touchdown', (t) => {
  try {
    for (const [kt, want, tol] of [[130, 2.50, 0.05], [142.1, 2.29, 0.10], [155, 2.10, 0.10]]) {
      const x = kinematic('b737_800', kt);
      near(AC.afcs.retard.h, 27 * FT, 0.01, 'retard height');
      near(x.tau * Math.log((x.hF + x.hB) / (AC.afcs.retard.h + x.hB)), want, tol, `${kt} kt, s from the flare to the retard`);
    }
    const r = calm('b737_800'), law = r.tau * Math.log((r.hF + r.hB) / (27 * FT + r.hB));
    t.diagnostic(`737 flown: retard ${(r.tRet - r.tFlare).toFixed(2)} s after the flare (law ${law.toFixed(2)} s at its speed), idle commanded ${(r.tIdle - r.tTd).toFixed(2)} s from the touchdown`);
    near(r.tRet - r.tFlare, law, 0.3, '737 flown: s from the flare to the retard');
    near(r.tIdle - r.tTd, 0, 0.5, '737 idle from the touchdown, s');
    // the other types retard at their own height and are at idle by the touchdown (the Airbus cards close the lever up to the
    // predicted touchdown, not within the research's 2 s: the card note says why)
    for (const id of IDS) {
      const x = calm(id);
      t.diagnostic(`${id}: retard ${(x.tRet - x.tFlare).toFixed(2)} s after the flare, idle ${(x.tTd - x.tIdle).toFixed(2)} s before the touchdown`);
      assert.ok(x.tRet !== null && x.tIdle !== null && x.tIdle >= x.tRet && x.tIdle <= x.tTd, `${id}: retard ${x.tRet}, idle ${x.tIdle}, touchdown ${x.tTd}`);
      within(x.tTd - x.tIdle, 0, 1, `${id} idle before the touchdown, s`);
    }
    t.diagnostic('known gap T-O-08: the research disconnects the A/T 2.0 ± 0.2 s after the touchdown; the sim has no A/T mode to disconnect (the lever stays at idle)');
  } finally { restore(); }
});

// ───────────────────────── a Monte Carlo sample ─────────────────────────
// 18 winds inside the research's limits (headwind −10…25 kt, crosswind ±15 kt, T-O-11), Dryden W20 = the wind (5 kt at
// least), a runway end, a turbulence seed and an offered mass, the same for every type: a sample of T-O-11's N ≥ 200 per
// type, not the certification count, and with no shear (the sim has none to give)
const SAMPLE = (() => {
  let s = 1234;
  const r = () => { s |= 0; s = s + 0x6D2B79F5 | 0; let t = Math.imul(s ^ s >>> 15, 1 | s); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
  return Array.from({ length: 18 }, (_, i) => {
    const hw = -10 + 35 * r(), xw = -15 + 30 * r();
    return { rwy: ['21R', '21L', '03L', '03R'][Math.floor(r() * 4)], wind: wind(hw, xw, Math.max(5, Math.hypot(hw, xw))), seed: 100 + i, mu: r() };
  });
})();

test('T-O-11, 12, 13 and 22 in spirit, a sample of 18 flights per airliner inside the wind limits: no crash, a stop on the runway, the spread of the touchdown (σ of x, y and sink, mean ± 4.753 σ), bounce, rollout, LOC (known gaps: speed, the A321neo\'s σ of sink)', (t) => {
  const all = [];
  try {
    for (const id of IDS) {
      const mo = masses(id), R = SAMPLE.map((c) => ({ ...fly(id, { ...c, mass: mo[Math.floor(c.mu * mo.length)] }), c }));
      for (const r of R) assert.ok(!r.crashed && r.s !== undefined && r.rolledOut && !r.tail, `${id} seed ${r.c.seed} ${r.c.rwy}: ${show(r)}`);
      const stat = (v) => { const m = v.reduce((a, b) => a + b, 0) / v.length; return [m, Math.sqrt(v.reduce((a, b) => a + (b - m) ** 2, 0) / (v.length - 1))]; };
      const [mean, sd] = stat(R.map((r) => r.s)), [, sy] = stat(R.map((r) => r.y)), [, sv] = stat(R.map((r) => r.sink * FPM));
      const max = (g) => Math.max(...R.map(g)), min = (g) => Math.min(...R.map(g));
      t.diagnostic(`${id}: s ${mean.toFixed(0)} ± ${sd.toFixed(0)} m [${min((r) => r.s).toFixed(0)}, ${max((r) => r.s).toFixed(0)}], sink to ${max((r) => r.sink).toFixed(0)} fpm, V−Vapp ${min((r) => r.dv).toFixed(1)}…${max((r) => r.dv).toFixed(1)} kt, bounce ${max((r) => r.bounce).toFixed(2)} m, rollout ${max((r) => r.latMax).toFixed(1)} m (${max((r) => r.yStop).toFixed(2)} m at the stop), G/S ${max((r) => r.gs).toFixed(2)} dot`);
      within(min((r) => r.s), 140, 700, `${id} shortest touchdown`); within(max((r) => r.s), 140, 700, `${id} longest touchdown`);
      // T-O-11: σ_x ≤ 80.3 m, σ_y ≤ 3.29 m (the tightest of its three), σ of the sink ≤ 0.481 m/s, mean ± 4.753 σ inside 60…823 m
      assert.ok(sd <= 80, `${id}: σ_x ${sd} m (T-O-11: 80.3)`); assert.ok(sy <= 3.29, `${id}: σ_y ${sy} m`);
      t.diagnostic(`${id}: σ_y ${sy.toFixed(2)} m, σ of the sink ${sv.toFixed(3)} m/s, mean ± 4.753 σ ${(mean - 4.753 * sd).toFixed(0)}…${(mean + 4.753 * sd).toFixed(0)} m`);
      within(mean - 4.753 * sd, 60, 823, `${id} mean − 4.753 σ`); within(mean + 4.753 * sd, 60, 823, `${id} mean + 4.753 σ`);
      if (id === 'a321neo') { t.diagnostic(`known gap T-O-11 a321neo: σ of the sink ≤ 0.481 m/s, sim ${sv.toFixed(3)} over these 18 flights`); near(sv, 0.504, 0.04, `${id} σ of the sink (known gap)`); }
      else assert.ok(sv <= 0.481, `${id}: σ of the sink ${sv} m/s`);
      assert.ok(R.filter((r) => r.sink > 360).length <= 2 && max((r) => r.sink) <= 600, `${id}: ${R.filter((r) => r.sink > 360).length} of 18 above 360 fpm, to ${max((r) => r.sink)}`);
      assert.ok(max((r) => r.bounce) < 1.5, `${id}: bounce ${max((r) => r.bounce)} m`);
      assert.ok(max((r) => r.latMax) < 8.2, `${id}: rollout ${max((r) => r.latMax)} m off the centre line`);
      assert.ok(max((r) => r.gs) < 1, `${id}: G/S ${max((r) => r.gs)} dot`);
      assert.ok(max((r) => r.yStop) < 1, `${id}: stopped ${max((r) => r.yStop)} m off the centre line`);   // the rollout brings it back
      assert.ok(R.every((r) => !r.noseFirst && !r.ev.includes('stall') && !r.ev.includes('excursion')), `${id}: events`);
      all.push(...R);
    }
    const share = (g) => all.filter(g).length / all.length;
    // T-O-12: at least 95 % in 150–750 m, sink ≤ 360 fpm, bank ≤ 7°, rollout within 8 m; T-O-13: beyond 8.2 m under 5 %,
    // never beyond 21.3 m above 40 kt
    assert.ok(share((r) => r.s >= 150 && r.s <= 750) >= 0.95, 'T-O-12 point'); assert.ok(share((r) => r.sink <= 360) >= 0.95, 'T-O-12 sink');
    assert.ok(share((r) => r.bank <= 7) >= 0.95, 'T-O-12 bank'); assert.ok(share((r) => r.latMax <= 8) >= 0.95, 'T-O-12 rollout');
    assert.ok(share((r) => r.latMax > 8.2) < 0.05 && all.every((r) => r.latFast <= 21.3), 'T-O-13');
    // T-O-22: LOC within 1/3 dot for 95 % of the time between 300 and 100 ft
    const loc = all.reduce((a, r) => a + r.locOut, 0) / all.reduce((a, r) => a + r.locN, 0);
    t.diagnostic(`LOC beyond 1/3 dot between 300 and 100 ft: ${(100 * loc).toFixed(2)} % of the time`);
    assert.ok(loc <= 0.05, `T-O-22: ${loc}`);
    const slow = share((r) => Math.abs(r.dv) > 5), dv = all.reduce((a, r) => a + r.dv, 0) / all.length;
    t.diagnostic(`known gap T-O-12 speed: research ≥ 95 % within Vapp ± 5 kt, sim ${(100 * (1 - slow)).toFixed(1)} %, mean ${dv.toFixed(2)} kt (the speed lost in the flare and with the headwind near the ground)`);
    near(dv, -8.29, 1, 'mean V − Vapp (known gap)'); near(1 - slow, 0.26, 0.08, 'share within ± 5 kt (known gap)');
    const worst = all.reduce((a, r) => (r.dv < a.dv ? r : a));
    t.diagnostic(`lowest V − Vapp ${worst.dv.toFixed(1)} kt (seed ${worst.c.seed})`); near(worst.dv, -25.3, 2, 'lowest V − Vapp (known gap)');
  } finally { restore(); }
});

// ───────────────────────── regressions of the review ─────────────────────────
test('two landings in wind that the earlier laws flew away from (a320neo), with and without the ground spoilers: no crash, no large bounce', (t) => {
  const A = { mass: 53900, rwy: '21R', wind: wind(31.5, -0.8, 31.5), seed: 7022 };
  const B = { rwy: '21L', wind: wind(-0.9, -3, 30), seed: 7001, act: [40, 0.06] };
  try {
    for (const [what, o] of [['32 kt headwind', A], ['40 deg/s actuators', B]]) for (const noSpoil of [false, true]) {
      const r = fly('a320neo', { ...o, noSpoil });
      t.diagnostic(`${what}${noSpoil ? ', no spoilers' : ''}: ${show(r)}`);
      assert.ok(!r.crashed && r.rolledOut, `${what}: ${show(r)}`);
      assert.ok(r.bounce < 3, `${what}: bounce ${r.bounce} m`);
    }
  } finally { restore(); }
});

// The bounce law itself, from a made state: a calm landing thrown back into the air a tick after its touchdown, by 0.8 to
// 1.6 m/s, with the wing at its speed. The pitch command stays between the three-wheel attitude plus the margin (or the attitude
// of the touchdown, if lower) and the attitude of the touchdown, and the aircraft lands again on its main wheels
test('bounce law: thrown up again at the touchdown, every airliner keeps its pitch command between never-nose-first and the attitude of the touchdown, and lands again', (t) => {
  try {
    for (const id of IDS) for (const up of [0.8, 1.6]) {
      let thrown = false, lo = 9, hi = -9, n = 0, again = null, top = 0;
      const r = fly(id, { noSpoil: true, each: (f) => {
        if (!thrown && f.ap.mode !== 'ROLLOUT') return;
        if (!thrown) { thrown = true; f.ac.x[2] -= 0.5; f.ac.x[5] = -up; f.ac.updateAir(0); return; }
        const a = f.ac.air;
        if (again === null && !a.onGround) { n++; top = Math.max(top, a.hWheel); lo = Math.min(lo, f.ap.thCmd - Math.min(lo3(), f.ap.thTd)); hi = Math.max(hi, f.ap.thCmd - f.ap.thTd); }
        else if (again === null && n) again = a.wow[0] ? 'nose' : 'main';
      } });
      t.diagnostic(`${id} up at ${up} m/s: ${(n / 240).toFixed(2)} s in the air, to ${top.toFixed(2)} m, command ${(lo / DEG).toFixed(2)}° over its floor, ${(hi / DEG).toFixed(2)}° from the touchdown's; ${show(r)}`);
      assert.ok(n > 48 && top > 0.5 && top < 3, `${id}: ${n} ticks in the air, to ${top} m`);
      assert.ok(lo > -1e-9 && hi < 1e-9, `${id}: command ${lo / DEG}° from its floor, ${hi / DEG}° over the touchdown's`);
      assert.ok(!r.crashed && again === 'main' && r.rolledOut, `${id}: ${again} wheel first, ${show(r)}`);
    }
  } finally { restore(); }
});

// The attitude in which all three wheels touch, plus the card's margin
const lo3 = () => { const [n, m] = AC.gear; return Math.atan2(n.b[2] - m.b[2], n.b[0] - m.b[0]) + AC.afcs.lim.nose; };

// Highest pitch command (deg): the type's pitch callout (research topic 3.10) less 0.5°
const PITCH_TOP = { a320ceo: 9.5, b737_800: 7.5, a320neo: 9.5, a330_300: 8, a321neo: 7, atr72_600: 5, a321ceo: 7 };

// The limits of the laws that seldom act in a flight: the pitch, path and bank laws called on a made state
test('limits of the airliner laws on a made state: nose floor, pitch ceiling, stall margin, bounce, vertical acceleration and correction, bank under 50 ft, gains at a standstill', () => {
  try {
    for (const id of IDS) {
      setAircraft(card(id)); setActiveRunway('21R');
      const f = new Flight({ wind: SCENARIOS.calm, pilot: 'ap', seed: 5 }), ap = f.ap, ac = f.ac, L = AC.afcs, dt = f.dt;
      f.tick(dt);
      const G = typeGains(ac.air), stall = (AC.aStall + AC.aStallFlap * ac.flaps) * DEG, floor = lo3();
      // pitch(): the attitude the path asks for is γ + α_trim; o.want sets it, the rest of the state is o
      const cmd = (o) => {
        Object.assign(ac.air, { gamma: 0, alpha: 3 * DEG, theta: 3 * DEG, q: 0, hWheel: 100, vs: -1, wow: [false, false, false], ...o.air });
        Object.assign(ap, { mode: o.mode ?? 'APP', alTrim: o.want * DEG, thOff: 0, thTd: (o.thTd ?? 5) * DEG, trim: null, thMax: L.flare.thMax });
        ap.pitch(dt, G, 0, o.inAir ?? true, false); return ap.thCmd / DEG;
      };
      near(floor, Math.atan2(AC.gear[0].b[2] - AC.gear[1].b[2], AC.gear[0].b[0] - AC.gear[1].b[0]) + 1.5 * DEG, 1e-12, `${id}: floor`);
      const fl = floor / DEG;
      near(cmd({ mode: 'FLARE', want: fl - 6, air: { hWheel: 0.3 * L.lim.hNose } }), fl, 1e-9, `${id}: never nose first from 0.3 of h_nose (3 ft) down`);
      near(cmd({ mode: 'FLARE', want: fl - 6, air: { hWheel: 0.65 * L.lim.hNose } }), fl - 2, 1e-9, `${id}: the floor comes in gradually`);
      near(cmd({ mode: 'FLARE', want: fl - 6, air: { hWheel: L.lim.hNose - 1e-9 } }), fl - 4, 1e-6, `${id}: from 4° lower at h_nose`);
      near(cmd({ mode: 'FLARE', want: fl - 4, air: { hWheel: 3.1 } }), fl - 4, 1e-9, `${id}: no floor above 10 ft`);
      const top = PITCH_TOP[id];
      near(cmd({ mode: 'FLARE', want: 20, air: { hWheel: 12 } }), top, 1e-9, `${id}: at most 0.5° under the pitch callout`);
      assert.ok(top < card(id).ops.tailstrike_pitch_deg.v.gear_compressed, `${id}: ${top}° and the tail`);
      near(cmd({ mode: 'FLARE', want: 20, air: { hWheel: 1, vs: -4 } }), 3, 1e-9, `${id}: no pull less than a pitch lag from the wheels`);
      near(cmd({ want: top - 1, air: { alpha: stall - 5.1 * DEG } }), top - 1, 1e-9, `${id}: free 5.1° under the stall`);
      near(cmd({ want: top - 1, air: { alpha: stall - 4.9 * DEG } }), 3, 1e-9, `${id}: no pull 4.9° under the stall`);
      near(cmd({ want: 1, air: { alpha: stall - 4.9 * DEG } }), 1, 1e-9, `${id}: but a push`);
      // a bounce (not in the air for the law, no main wheel down)
      near(cmd({ mode: 'ROLLOUT', inAir: false, want: 12 }), 5, 1e-9, `${id}: bounce, not above the touchdown's attitude`);
      near(cmd({ mode: 'ROLLOUT', inAir: false, want: -8 }), Math.min(fl, 5), 1e-9, `${id}: bounce, never nose first`);
      near(cmd({ mode: 'ROLLOUT', inAir: false, want: -8, thTd: fl - 1 }), fl - 1, 1e-9, `${id}: bounce after a flat touchdown`);
      // the path loop: at most 0.15 g down and 0.3 g up, the beam's sink ± the correction (down) and level flight (up)
      const own = ap.pitch, got = []; ap.pitch = (d, g, hdd) => got.push(hdd);
      const path = (dh, vs) => { ap.mode = 'APP'; Object.assign(ac.air, { s: -3000, antS: -2700, antH: M.gpHeight(-2700) + dh, vs, gs: 70, V: 70, hWheel: 140 }); ap.updateType(dt); return [got.at(-1), Math.sin(ap.out.gammaCmd) * 70]; };
      const s0 = 70 * TG;
      let [a, v] = path(300, 0); near(a, -1.5, 1e-9, `${id}: push`); near(v, -s0 - 2.5, 1e-6, `${id}: sink far above the beam`);
      [a, v] = path(-300, -20); near(a, 2.94, 1e-9, `${id}: pull`); near(v, 0, 1e-6, `${id}: level flight far below the beam`);
      ap.pitch = own;
      // bank and heading
      const bank = (h) => { Object.assign(ac.air, { hWheel: h, wow: [false, false, false], phi: 0, p: 0, r: 0, beta: 0 }); ap.betaF = 0; return ap.lateral(dt, G, 20 * DEG, true) / DEG; };
      near(bank(15.3), 20, 1e-9, `${id}: bank above 50 ft`); near(bank(15.2), 5, 1e-9, `${id}: bank under 50 ft [O15]`);
      const dr = (beta) => { Object.assign(ac.air, { hWheel: 1, psi: FIELD.rwyHdg * DEG, phi: 0, p: 0, r: 0, beta }); ap.betaF = beta; ap.lateral(dt, G, 0, true); return ac.cmd.dr; };
      near(dr(0.02) - dr(0), -G.Nb * 0.02 / G.Ndr, 1e-12, `${id}: the weathercock moment is fed forward`);
      // the trim filter holds while the main wheels carry weight; the gains are held at 0.6 Vref and below
      const d0 = ap.dist; ac.air.vs = -3; ap.trimAlpha(dt, G, true); assert.equal(ap.dist, d0, `${id}: trim filter on the ground`);
      ap.trimAlpha(dt, G, false); assert.notEqual(ap.dist, d0, `${id}: trim filter in the air`);
      for (const V of [0, 10, 0.6 * AC.Vref * KT]) near(typeGains({ ...ac.air, V }).V, 0.6 * AC.Vref * KT, 1e-9, `${id}: gains at ${V} m/s`);
    }
  } finally { restore(); }
});

// Three flights of a wider sample in moderate turbulence that touched down nose wheel first without the floor on the pitch
test('ATR in moderate turbulence (W20 30 kt): the floor on the pitch command keeps the nose wheel off', (t) => {
  try {
    for (const [mass, hw, xw, seed] of [[22350, -8.1, -11.1, 3005], [21850, -5.2, -8.8, 3008], [21000, -9.7, 9.5, 3009]]) {
      const r = fly('atr72_600', { mass, wind: wind(hw, xw, 30), seed });
      t.diagnostic(`seed ${seed}: ${show(r)}`);
      assert.ok(!r.crashed && !r.noseFirst && !r.tail && r.rolledOut, `seed ${seed}: nose first ${r.noseFirst}, ${show(r)}`);
    }
  } finally { restore(); }
});

// The wind factor of the ATR is max(headwind / 3, the reported gust), up to 15 kt also in still air: carried into the flare it
// makes the aircraft float to 740 to 900 m and climb again
test('ATR with a reported gust of 10, 12 and 15 kt in still air and in a 15 kt crosswind: it does not float (touchdown within 750 m, no balloon)', (t) => {
  try {
    for (const gust of [10, 12, 15]) for (const w of [{ rel: 90, kt: 0, W20: 0, label: '' }, { rel: 90, kt: 15, W20: 15, label: '' }]) {
      const r = fly('atr72_600', { wind: { ...w, gust } }), found = r.f.ev.score().findings.map((x) => x.id);
      t.diagnostic(`gust ${gust}, wind ${w.kt} kt: VAPP ${r.f.appr.vapp.toFixed(1)} kt, ${show(r)}, findings ${found}`);
      near(r.f.appr.vapp - r.f.appr.vref, gust, 1e-9, 'the wind factor');
      assert.ok(!r.crashed && r.s >= 150 && r.s <= 750 && !found.includes('balloon'), `gust ${gust}: ${show(r)}, ${found}`);
    }
  } finally { restore(); }
});

// The same gust in a light tail wind that fades near the ground (METAR 03008G20KT, 05008G20KT and 02006G18KT on 21R, at the W20
// the page gives them). With the nose floor switched on all at once at h_nose the ATR was lifted there and these nine floated
// to 754–974 m; now 490–710 m
test('ATR in a tail wind of 6 and 8 kt with a gust of 12 kt more, the nine flights that floated: touchdown within 750 m', (t) => {
  try {
    for (const [fromDeg, kt, seeds] of [[30, 8, [901, 923, 951]], [50, 8, [901, 923, 951, 955]], [20, 6, [901, 938]]]) for (const seed of seeds) {
      const r = fly('atr72_600', { wind: { fromDeg, kt, W20: 21.18, gust: 12, label: '' }, seed, dist: 5556 });
      t.diagnostic(`${fromDeg}° ${kt} kt seed ${seed}: ${show(r)}`);
      assert.ok(!r.crashed && !r.noseFirst && r.s >= 150 && r.s <= 750 && r.sink < 400 && r.bounce < 1, `${fromDeg}° seed ${seed}: ${show(r)}`);
    }
  } finally { restore(); }
});

// The path law may level off below the beam but never climbs back to it
test('started 60 and 80 m under the beam 2,000 m out, calm: every airliner reaches the runway', (t) => {
  try {
    for (const id of IDS) for (const dh of [-60, -80]) {
      const r = fly(id, { dist: 2000, dh });
      t.diagnostic(`${id} ${dh} m: ${show(r)}`);
      assert.ok(!r.crashed && r.s > 0 && r.sink < 360 && r.rolledOut, `${id} ${dh} m: ${show(r)}`);
    }
  } finally { restore(); }
});

// A dive handed back: ASSIST pushes until the sink reaches 2,000 or 2,500 fpm and the Autopilot has 66 to 110 m left
test('hand-back in a dive, 2,000 fpm at about 75 m and 2,500 fpm at about 97 m, calm, every airliner: the Autopilot stops the sink before the runway', (t) => {
  try {
    for (const id of IDS) for (const hand of [{ from: 100, push: 2000 }, { from: 130, push: 2500 }]) {
      const r = fly(id, { hand });
      t.diagnostic(`${id} back at ${r.backAt?.toFixed(0)} m with ${hand.push} fpm: ${show(r)}`);
      assert.equal(r.hand, 2, `${id}: the hand-back happened`); within(r.backAt, 65, 100, `${id}: given back at`);
      assert.ok(!r.crashed && r.s > 0 && r.sink < 400 && r.bounce < 0.3 && r.rolledOut, `${id}: ${show(r)}`);
    }
  } finally { restore(); }
});

// Lower down the pull has to come at once: with the attitude found at the hand-back let out over 1 s also here, the A330 touched
// 100 m short from 1,500 fpm at 45 m, and four types crashed from 2,000 fpm at 45 m
test('hand-back in a dive low down, calm, every airliner: 1,500 fpm at 45 m and 2,000 fpm at 65 m still reach the runway; known gap: 2,000 fpm at 45 m lands short and the A330 crashes', (t) => {
  try {
    for (const id of IDS) for (const [from, push, at] of [[62.5, 1500, 45], [90, 2000, 65], [70, 2000, 45]]) {
      const r = fly(id, { hand: { from, push } }), gap = push === 2000 && at === 45;
      t.diagnostic(`${gap ? 'known gap: ' : ''}${id} back at ${r.backAt?.toFixed(0)} m with ${push} fpm: ${show(r)}`);
      assert.equal(r.hand, 2, `${id}: the hand-back happened`); near(r.backAt, at, 3, `${id}: given back at`);
      if (gap) { assert.equal(r.crashed, id === 'a330_300', `${id} (known gap): ${show(r)}`); assert.ok(r.s < 0 && r.s > -650, `${id} (known gap): ${show(r)}`); }
      else assert.ok(!r.crashed && r.s > 0 && r.sink < 400 && !r.noseFirst && r.bounce < 0.3 && r.rolledOut, `${id}: ${show(r)}`);
    }
  } finally { restore(); }
});

// a high sink below the flare height: ASSIST from 90 m, the Autopilot back at 20 m, in a 22 kt headwind
test('high sink in the flare after a hand-back (A330 187 t): no crash; known gap: it touches down short of the threshold, there is no automatic go-around', (t) => {
  try {
    const o = { mass: 187000, wind: wind(22.3, -4.2, Math.hypot(22.3, 4.2)), seed: 7005, hand: { from: 90, back: 20 } };
    const r = fly('a330_300', o);
    t.diagnostic(`known gap: ${show(r)}, elevator step ${r.steps[0]?.toFixed(2)}°`);
    assert.equal(r.hand, 2, 'the hand-back happened');
    assert.ok(!r.crashed && r.sink < 850, show(r)); near(r.s, -20, 10, 'point (known gap)');
    assert.ok(r.steps[0] < 1, `elevator step ${r.steps[0]}°`);
  } finally { restore(); }
});

test('hand-back from ASSIST on the path at 60 m and at 20 m, calm and gusty crosswind, every airliner: the elevator does not step and it lands', (t) => {
  try {
    for (const id of IDS) for (const [from, back] of [[150, 60], [90, 20]]) for (const key of ['calm', 'xl']) {
      const r = fly(id, { wind: SCENARIOS[key], hand: { from, back } });
      t.diagnostic(`${id} ${key} back at ${back} m: ${show(r)}, step ${r.steps[0]?.toFixed(3)}°`);
      assert.equal(r.hand, 2, `${id}: the hand-back happened`);
      near(r.backAt, back, 1, `${id}: given back at`);
      assert.ok(r.steps[0] < 1, `${id} ${key} ${back} m: elevator step ${r.steps[0]}°`);
      assert.ok(!r.crashed && r.s !== undefined && !r.noseFirst && r.bounce < 1.5, `${id} ${key} ${back} m: ${show(r)}`);
    }
  } finally { restore(); }
});

// Taking over in a gust, the pitch rate is high and ASSIST's rate damping alone can pass the elevator stop: the integral has
// to hold the difference, or the elevator steps (by about 17° on the A320ceo without that)
test('take-over by ASSIST from the Autopilot, every second of a gusty crosswind approach: the elevator does not step, either way', (t) => {
  try {
    for (const id of IDS) {
      let next = 2, man = false, step = 0, back = 0, n = 0;
      setAircraft(card(id)); setActiveRunway('21R');
      const f = new Flight({ wind: SCENARIOS.xl, pilot: 'ap', assist: true, seed: 7, dist: 5500 });
      while (f.ac.t < 100 && !f.crashed && (f.ac.air.hWheel > 20 || f.ac.t < 1)) {
        if (f.ac.t < next) { f.tick(f.dt); continue; }
        next += 1; man = !man;
        const de = f.ac.de;   // the surface: the Autopilot's command may lie past the stop
        f.setPilot(man ? 'man' : 'ap'); f.tick(f.dt); n++;
        const d = Math.abs(f.ac.cmd.de - de) / DEG;
        if (man) step = Math.max(step, d); else back = Math.max(back, d);
      }
      t.diagnostic(`${id}: ${n} hand-overs, elevator step to the pilot ${step.toFixed(3)}°, to the Autopilot ${back.toFixed(3)}°`);
      assert.ok(n > 40 && !f.crashed, `${id}: ${n} hand-overs`);
      assert.ok(step < 0.5 && back < 0.5, `${id}: step ${step}° to the pilot, ${back}° back`);
    }
  } finally { restore(); }
});

// The gains are placed on the type's own derivatives, which a real autopilot knows only roughly, and the cards move most
// airliners' surfaces faster than the research has them (plan L1)
test('robustness, a few flights per airliner: control power × 1.5 and ÷ 1.5 the gains do not know of, and 50 deg/s with 0.05 s of lag', (t) => {
  const CASES = [{}, { wind: SCENARIOS.xl }, { rwy: '03L', wind: wind(20, 12, 23.3), seed: 9 }];
  try {
    for (const id of IDS) for (const [what, v] of [['× 1.5', { gain: 1.5 }], ['÷ 1.5', { gain: 1 / 1.5 }], ['50 deg/s', { act: [50, 0.05] }]]) {
      const R = CASES.map((c) => fly(id, { ...c, ...v })), max = (g) => Math.max(...R.map(g));
      t.diagnostic(`${id} ${what}: s ${R.map((r) => r.s?.toFixed(0)).join('/')} m, sink to ${max((r) => r.sink ?? 0).toFixed(0)} fpm, bounce ${max((r) => r.bounce).toFixed(2)} m, G/S ${max((r) => r.gs).toFixed(2)} dot`);
      for (const r of R) {
        assert.ok(!r.crashed && r.s !== undefined, `${id} ${what}: ${show(r)}`);
        assert.ok(r.bounce < 2 && r.gs < 1 && !r.noseFirst, `${id} ${what}: ${show(r)}`);
      }
    }
    // the worst of the review's wider set, an ATR in a 30 kt-class wind with the slower actuators: the ATR's own pitch loop
    // (afcs.laws.pitch.omega_ratio 2.8; 3.2 hits the ground at about 1,000 fpm here)
    const r = fly('atr72_600', { mass: 21000, rwy: '03R', wind: wind(4.3, -10.8, 30), seed: 22037, act: [50, 0.05] });
    t.diagnostic(`atr72_600 50 deg/s, seed 22037: ${show(r)}`);
    assert.ok(!r.crashed && r.bounce < 3 && -r.vs2 < 600, show(r));
  } finally { restore(); }
});

// ───────────────────────── ground spoilers ─────────────────────────
// the card's time to full travel, s: 737 0.6 [Y15], Airbus 1.43 (50° at the roll spoilers' 35°/s [Y28], an estimate)
const SPOIL_S = { a320ceo: 1.43, b737_800: 0.6, a320neo: 1.43, a330_300: 1.43, a321neo: 1.43, a321ceo: 1.43 };
test('ground spoilers: stowed until the main wheels are down at idle, then out in the card\'s time; none on the ATR or the trainer', (t) => {
  try {
    for (const id of [...IDS, 'trainer']) {
      let tOn = null, tOut = null, tFull = null, early = 0, most = 0, after = null;
      const r = fly(id, {
        each: (f) => {
          const a = f.ac.air;
          if (tOn === null && a.wow[1] && a.wow[2] && a.gs >= (AC.spoil?.minGs ?? 0)) tOn = f.ac.t;
          if (tOn === null) early = Math.max(early, f.ac.spoil);
          if (tOut === null && f.ac.spOut) tOut = f.ac.t;
          if (tFull === null && f.ac.spoil === 1) tFull = f.ac.t;
          most = Math.max(most, f.ac.spoil);
          if (tOn !== null && f.ac.t > tOn + 5 && after === null) after = f.ac.spoil;
        },
      });
      assert.ok(!r.crashed, `${id}: ${show(r)}`);
      assert.equal(early, 0, `${id}: no spoiler before both main wheels are down`);
      if (!SPOIL_S[id]) { assert.equal(AC.spoil, null, `${id}: AC.spoil`); assert.equal(most, 0, `${id}: spoiler`); continue; }
      near(1 / AC.spoil.rate, SPOIL_S[id], 1e-9, `${id}: card time`);
      t.diagnostic(`${id}: commanded ${(tOut - tOn).toFixed(3)} s after both mains, full ${(tFull - tOut).toFixed(3)} s later`);
      near(tOut - tOn, 0, 2 / 240, `${id}: commanded out on the step the second main wheel is down`);
      near(tFull - tOut, SPOIL_S[id], 2 / 240, `${id}: time to full`);
      assert.equal(after, 1, `${id}: still out 5 s later`);
    }
  } finally { restore(); }
});

test('ground spoilers: thrust or a climb past 10 ft stows them; a bounce at idle does not; armed with the gear down; the 737 also wants 60 kt', () => {
  try {
    for (const id of Object.keys(SPOIL_S)) {
      setAircraft(card(id)); setActiveRunway('21R');
      const ac = new Flight({ seed: 5 }).ac, S = AC.spoil, dt = 1 / 240;
      const step = (air, thr = AC.idle, n = 1) => { for (let i = 0; i < n; i++) { ac.air = { onGround: air.wow.some(Boolean), hWheel: 0, gs: 70, ...air }; ac.cmd.thr = thr; ac.groundSpoilers(dt); } };
      const AIR = { wow: [false, false, false], hWheel: 100 }, MAINS = { wow: [false, true, true] }, full = Math.ceil(SPOIL_S[id] / dt) + 2;
      const land = () => { ac.stowSpoilers(); step(AIR); step(MAINS, AC.idle, full); assert.equal(ac.spoil, 1, `${id}: out`); };
      ac.gearPos = 1;
      step(AIR); assert.ok(ac.spArm && !ac.spOut, `${id}: armed in the air`);
      step({ wow: [false, true, false] }, AC.idle, full); assert.equal(ac.spoil, 0, `${id}: one main wheel is not enough`);
      land();
      step({ wow: [false, false, false], hWheel: 2.9 }, AC.idle, 240); assert.equal(ac.spoil, 1, `${id}: stays out in a bounce at idle`);
      step({ wow: [false, false, false], hWheel: 3.2 }); assert.ok(!ac.spOut && ac.spoil < 1, `${id}: stows above 10 ft`);
      land();
      step(MAINS, AC.idle + 0.04); assert.ok(ac.spOut, `${id}: idle within idle_band`);
      step(MAINS, AC.idle + 0.06); assert.ok(!ac.spOut && !ac.spArm, `${id}: thrust stows and disarms`);
      step(MAINS, AC.idle + 0.06, full); assert.equal(ac.spoil, 0, `${id}: in`);
      step(MAINS, AC.idle, full); assert.equal(ac.spoil, 0, `${id}: not out again until airborne`);
      ac.stowSpoilers(); ac.gearPos = 0; step(AIR); step(MAINS, AC.idle, full); assert.equal(ac.spoil, 0, `${id}: not armed with the gear up`);
      ac.gearPos = 1; ac.stowSpoilers(); step(AIR); step({ ...MAINS, gs: 25 * KT }, AC.idle, full);
      assert.equal(ac.spoil, S.minGs > 0 ? 0 : 1, `${id}: rolling at 25 kt`);
      near(S.minGs, id === 'b737_800' ? 60 * KT : 0, 0.01, `${id}: minimum speed`);
    }
  } finally { restore(); }
});

test('ground spoilers: a go-around by hand after the touchdown (DIRECT) stows them as the levers go forward', (t) => {
  try {
    let go = null, cmdIn = null, outAtGo = null, off = null, offSpoil = null;
    const r = fly('b737_800', {
      before: (f) => {
        if (!f.ev.td || f.ac.t < f.ev.td.t + 1) return;
        if (go === null) { go = f.ac.t; outAtGo = f.ac.spoil; f.opts.assist = false; f.setPilot('man'); }
        f.input.thr = Math.min(1, AC.idle + (f.ac.t - go) / 2);
      },
      each: (f) => {
        if (go === null) return;
        if (cmdIn === null && !f.ac.spOut) cmdIn = f.ac.t - go;
        if (off === null && !f.ac.air.onGround) { off = f.ac.t - go; offSpoil = f.ac.spoil; }
        if (off !== null && f.ac.t - go > off + 3) f.ev.done = true;
      },
    });
    t.diagnostic(`commanded in ${cmdIn?.toFixed(2)} s after the levers move, airborne again after ${off?.toFixed(2)} s with the spoilers at ${offSpoil}`);
    assert.equal(outAtGo, 1, 'out before the go-around');
    assert.ok(cmdIn !== null && cmdIn <= 0.15, `commanded in after ${cmdIn} s`);
    assert.ok(!r.crashed && off !== null && offSpoil === 0, `airborne after ${off} s with the spoilers at ${offSpoil}`);
  } finally { restore(); }
});

test('ground spoilers: the lift and drag term runs only with them out (an airliner at 0 is bit for bit as without them, the trainer has none)', () => {
  try {
    setActiveRunway('21R');
    const d = (ac) => { const o = new Float64Array(13), x = { wow: [0, 0, 0], load: [0, 0, 0] }; ac.deriv(ac.x, o, x); return { o: [...o], CL: x.CL, D: x.D }; }, qS = (ac) => 0.5 * ac.air.rho * ac.air.V ** 2 * AC.S;
    setAircraft(card('a320ceo'));
    const ac = new Flight({ seed: 5 }).ac, S = AC.spoil, a = d(ac);
    AC.spoil = null; const b = d(ac); AC.spoil = S;
    assert.deepEqual(a, b, 'spoil 0');
    ac.spoil = 1; const c = d(ac);
    near(c.CL - a.CL, S.dCL, 1e-9, 'ΔCL with the spoilers out'); near((c.D - a.D) / qS(ac), S.dCD, 1e-9, 'ΔCD with the spoilers out'); assert.ok(S.dCL < 0 && S.dCD > 0);
    setAircraft(card('trainer'));
    assert.equal(AC.spoil, null);
    const f = new Flight({ seed: 5 }), e = d(f.ac);
    f.ac.step(f.dt);
    assert.ok(f.ac.spoil === 0 && !f.ac.spArm && !f.ac.spOut && Number.isFinite(e.CL), 'the trainer');
  } finally { restore(); }
});

// ───────────────────────── autothrust ─────────────────────────
test('autothrust in calm: within Vapp ± 5 kt down to the retard height, engines at idle at the touchdown (every airliner)', (t) => {
  try {
    for (const id of IDS) {
      let worst = 0, atTd = null, lo = 1, hi = 0;
      fly(id, {
        each: (f) => {
          const a = f.ac.air;
          if (!f.ev.td && a.hWheel > AC.afcs.retard.h && f.ac.t > 5) { worst = Math.max(worst, Math.abs(a.ias / KT - f.appr.vapp)); lo = Math.min(lo, f.ac.cmd.thr); hi = Math.max(hi, f.ac.cmd.thr); }
          if (f.ev.td && atTd === null) atTd = { cmd: f.ac.cmd.thr - AC.idle, eng: f.ac.thr - AC.idle };
        },
      });
      t.diagnostic(`${id}: |V − Vapp| ≤ ${worst.toFixed(2)} kt down to the retard height, lever ${lo.toFixed(3)}…${hi.toFixed(3)}; at the touchdown the lever ${atTd.cmd.toFixed(3)} and the engines ${atTd.eng.toFixed(3)} above idle`);
      assert.ok(worst <= 5, `${id}: ${worst} kt off Vapp`);
      assert.ok(atTd.cmd <= 0.02, `${id}: lever ${atTd.cmd} above idle`);
      assert.ok(atTd.eng <= 0.1, `${id}: engines ${atTd.eng} above idle`);
      assert.ok(hi < 1, `${id}: lever on the forward stop in calm`);
    }
  } finally { restore(); }
});

// The approach speed set 10 kt down 5 s into the flight and left there: the lever goes to the idle stop and stays for seconds
// while the aircraft slows. The integral must not run down meanwhile, or the speed goes through the new target (T-O-20: its
// point mass undershoots by 3.5 kt without anti-windup and by 1 kt at most with it, there for a 10 kt step of the headwind)
const UNDER = { a320ceo: 1.29, b737_800: 0.88, a330_300: 0.64 };   // kt, measured
test('T-O-20 in spirit, no windup of the autothrust on the idle stop: the speed goes at most 1 kt through a target set 10 kt down (737, A330; known gap: A320ceo 1.3 kt)', (t) => {
  try {
    for (const id of ['a320ceo', 'b737_800', 'a330_300']) {
      let cut = 0, i0 = null, iLo = 9, onStop = 0, under = 0, reach = null, real = null;
      const r = fly(id, {
        before: (f) => {
          if (!real) { real = f.appr.target; f.appr.target = function (h) { return real.call(this, h) - cut; }; }
          cut = f.ac.t > 5 ? 10 : 0;
        },
        each: (f) => {
          if (f.ac.t <= 5.1 || f.ev.td || f.ac.air.hWheel <= AC.afcs.retard.h) { if (i0 === null) i0 = f.ap.thrI; return; }
          const dv = f.ac.air.ias / KT - (f.appr.vapp - 10);
          if (f.ac.cmd.thr <= AC.idle) onStop += f.dt;
          iLo = Math.min(iLo, f.ap.thrI);
          if (reach === null && dv < 0.5) reach = f.ac.t;
          if (reach !== null) under = Math.min(under, dv);
          assert.ok(f.ap.thrI >= AC.idle && f.ap.thrI <= 1, `${id}: integral ${f.ap.thrI} beyond the throttle's range`);
        },
      });
      t.diagnostic(`${id}: ${onStop.toFixed(1)} s on the idle stop, integral ${i0.toFixed(3)} → ${iLo.toFixed(3)} at least, the new speed reached at ${reach?.toFixed(1)} s, undershoot ${(-under).toFixed(2)} kt (research, point mass: ≤ 1 kt)`);
      if (UNDER[id] > 1) t.diagnostic(`known gap T-O-20 ${id}: research ≤ 1 kt, sim ${(-under).toFixed(2)} kt`);
      assert.ok(!r.crashed && onStop > 3, `${id}: ${onStop} s on the stop, the case does not saturate`);
      assert.ok(i0 - iLo < 0.1, `${id}: the integral ran down from ${i0} to ${iLo}`);
      assert.ok(reach !== null, `${id}: the new speed is reached`); near(-under, UNDER[id], 0.1, `${id}: undershoot, kt`);
    }
  } finally { restore(); }
});

// ───────────────────────── ASSIST on an airliner ─────────────────────────
// Attitude command: a short pull or push moves the held attitude, which must then be held with no growing oscillation
test('airliner ASSIST: the attitude after a pull and after a push is held for 40 s with no growing oscillation, at the lightest and heaviest offered mass', (t) => {
  try {
    for (const id of IDS) for (const mass of [Math.min(...masses(id)), Math.max(...masses(id))]) for (const y of [0.6, -0.6]) {
      setAircraft(card(id), { mass }); setActiveRunway('21R');
      const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: true, autoThr: true, seed: 5, dist: 30000 });
      const th0 = f.ac.air.theta, q = [0, 0, 0, 0], e = [0, 0, 0, 0];
      for (let i = 0; i < 41 * 240; i++) {
        f.input.y = i < 240 ? y : 0; f.tick(f.dt);
        const k = Math.floor((i - 240) / 2400), a = f.ac.air;   // four windows of 10 s after the step
        if (i >= 240) { q[k] = Math.max(q[k], Math.abs(a.q) / DEG); e[k] = Math.max(e[k], Math.abs(f.laws.thHold - a.theta) / DEG); }
      }
      const moved = (f.laws.thHold - th0) / DEG;
      const what = `${id} ${mass} kg ${y > 0 ? 'pull' : 'push'}`;
      t.diagnostic(`${what}: ${moved.toFixed(2)}°, |q| ${q.map((v) => v.toFixed(3)).join(' ')} °/s, |θc − θ| ${e.map((v) => v.toFixed(3)).join(' ')}° by 10 s`);
      assert.ok(!f.crashed && !f.ac.air.onGround, `${what}: still flying`);
      assert.ok(Math.sign(y) * moved > 3, `${what}: the held attitude moved ${moved}°`);
      // settled from 10 s on (our own pin: the trainer's gains on an airliner are still 0.6° off and at 0.4 deg/s there)
      assert.ok(Math.max(e[1], e[2], e[3]) < 0.3, `${what}: attitude not held, ${e}`);
      assert.ok(Math.max(q[1], q[2], q[3]) < 0.1 && q[3] <= q[1], `${what}: oscillation, |q| ${q}`);
    }
  } finally { restore(); }
});

// Roll: the bank after 8 s of 0.6 of the stick (19.8° commanded), its largest value, and the swing past level in the 12 s after
// the release (deg, measured; the trainer's gains give the 737 23.2° and −3.5°, and the A330 only 16.1° after 8 s)
const ROLL = { b737_800: [20.80, 21.07, -0.99], a330_300: [18.75, 18.75, -1.69], a320ceo: [21.25, 21.25, -1.31] };
test('airliner ASSIST: a roll step and its release fly the type\'s own roll gains (737, A330, A320ceo), in the air and on the ground', (t) => {
  try {
    for (const [id, [at8, top, back]] of Object.entries(ROLL)) {
      setAircraft(card(id)); setActiveRunway('21R');
      const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: true, autoThr: true, seed: 5, dist: 30000 });
      let hi = 0, lo = 0, end = 0;
      for (let i = 0; i < 20 * 240; i++) {
        f.input.x = i < 8 * 240 ? 0.6 : 0; f.tick(f.dt); const phi = f.ac.air.phi / DEG;
        if (i < 8 * 240) { hi = Math.max(hi, phi); end = phi; } else lo = Math.min(lo, phi);
      }
      t.diagnostic(`${id}: ${end.toFixed(2)}° after 8 s, at most ${hi.toFixed(2)}°, ${lo.toFixed(2)}° after the release`);
      near(end, at8, 0.8, `${id} bank after 8 s`); near(hi, top, 0.8, `${id} largest bank`); near(lo, back, 0.8, `${id} swing past level`);
      Object.assign(f.ac.air, { onGround: true, wow: [true, true, true], phi: 0.5 * DEG, p: 0.3 * DEG }); f.input.x = 0;
      f.laws.update(f.dt, f.input, f.opts, f.ap.out);
      const G = typeGains(f.ac.air); near(f.ac.cmd.da, -G.kphi * 0.5 * DEG - G.kp * 0.3 * DEG, 1e-12, `${id}: aileron on the ground`);
    }
  } finally { restore(); }
});

// A robot pilot lands by ASSIST: it moves the held attitude to the one the path needs, the angle of attack (over 1 s) plus the
// path angle wanted and its error; the ILS down to the flare height of the type, then the sink of its flare law
test('airliner ASSIST: a robot pilot lands every airliner in calm air, on the main wheels, with no crash and no bounce', (t) => {
  try {
    for (const id of IDS) {
      setAircraft(card(id)); setActiveRunway('21R');
      const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: true, autoThr: true, seed: 5, dist: 5500 }), unit = (x) => Math.max(-1, Math.min(1, x));
      f.ap.flareShape(f.ac.air.gs * TG);
      const { hFlare, tau, hB } = f.ap; let al = f.ac.air.alpha, sink = 0, bounce = 0;
      while (f.ac.t < 300 && !f.ev.done && !f.crashed) {
        const a = f.ac.air, g = f.ap.guidance();
        if (!f.ev.td) {
          const want = a.hWheel < hFlare ? -(Math.max(a.hWheel, 0) + hB) / tau / a.V : g.gammaCmd;
          al += (a.alpha - al) * f.dt; f.input.y = unit((al + 2 * want - a.gamma - f.laws.thHold) / (2 * DEG)); f.input.x = unit(g.phiCmd / (33 * DEG)); sink = -a.vs / FPM;
        } else { f.input.y = a.wow[0] ? 0 : -0.3; f.input.x = 0; if (!a.onGround) bounce = Math.max(bounce, a.hWheel); }
        f.tick(f.dt);
      }
      const td = f.ev.td, what = `${id}: ${f.crashed ? 'CRASH ' : ''}s ${td?.s.toFixed(0)} m, ${sink.toFixed(0)} fpm, θ ${td?.pitch.toFixed(1)}°, bounce ${bounce.toFixed(2)} m, stop ${f.ev.stopS?.toFixed(0)} m`;
      t.diagnostic(what);
      assert.ok(!f.crashed && td && !td.noseFirst && f.ev.stopS !== null, what); within(td.s, 100, 500, what); assert.ok(sink < 360 && bounce < 0.5, what);
    }
  } finally { restore(); }
});

// ───────────────────────── the other aircraft ─────────────────────────
test('T-O-21 the trainer and a light card have no afcs laws and no ground spoilers, also after an airliner, and fly the old flare (known gap: sink and point)', (t) => {
  try {
    let h0 = null;
    for (const id of ['c172s', 'trainer']) {
      setAircraft(card('a330_300')); assert.ok(AC.afcs && AC.spoil);
      setAircraft(card(id));
      assert.equal(AC.afcs, null, `${id}: AC.afcs`); assert.equal(AC.spoil, null, `${id}: AC.spoil`);
      setAircraft(card('a330_300'));
      const r = fly(id, { each: (f) => { if (id === 'trainer' && h0 === null && f.ap.mode === 'FLARE') h0 = { hF: f.ap.hFlare, vg: f.ac.air.gs }; } });
      t.diagnostic(`${id}: ${show(r)}`);
      assert.equal(r.f.ap.tau, undefined, `${id}: the old flare has no τ of its own`);
      assert.ok(!r.crashed && r.s !== undefined, `${id}: ${show(r)}`);
      if (id !== 'trainer') continue;
      // the research's kinematic flare of the old law: ḣ = −(0.22 + h/2.4) from h_F = clamp(2.4·sink, 4.5, 9), V_G 88 kt,
      // main wheels 1.37 m under the CG, CG on the glide path
      const sink = 88 * KT * TG, hF = Math.min(9, Math.max(4.5, 2.4 * sink)), gpi = (16.46 - 1.37) / TG;
      near(hF, 5.69, 0.1, 'h_F of the law'); near(gpi - hF / TG + 88 * KT * 2.4 * Math.log((hF / 2.4 + 0.22) / 0.22), 447, 15, 'point of the law');
      near(h0.hF, 5.69, 0.1, 'trainer h_F flown');
      t.diagnostic(`known gap T-O-21: research (kinematic) sink 0.22 ± 0.03 m/s, s 447 ± 15 m; sim ${(r.sink * FPM).toFixed(3)} m/s, s ${r.s.toFixed(1)} m (flare from ${h0.hF.toFixed(2)} m at ${(h0.vg / KT).toFixed(1)} kt)`);
      near(r.sink * FPM, 0.794, 0.05, 'trainer sink (known gap)'); near(r.s, 341.5, 4, 'trainer point (known gap)');
    }
  } finally { restore(); }
});

// The same to the last bit after any airliner work: the per-type laws and the spoilers must not reach the trainer or a light
// type. The flight to compare with is flown in the same run, by a second copy of the simulator that never saw an airliner:
// the last bits of Math.sin and the like change with the version of V8 (Node 24 puts this touchdown 1.6e-12 m further), so
// the metres are pinned to a micrometre only. A change that moves them on purpose (the trainer's law, a card, the air or
// the wind) takes the new ones.
test('the old law is unchanged to the bit after an airliner was flown: trainer and c172s, 21R, gusty crosswind, seed 5, down to the stop', async () => {
  const { M: CLEAN } = await import('./harness.mjs?clean'); assert.notEqual(CLEAN.AC, AC);
  const down = (S, id) => {
    S.setAircraft(card(id)); S.setActiveRunway('21R');
    const f = new S.Flight({ wind: S.SCENARIOS.xl, pilot: 'ap', seed: 5, dist: 5500 });
    while (f.ac.t < 300 && !f.ev.done && !f.crashed) f.tick(f.dt);
    return { s: f.ev.td.s, t: f.ac.t, stop: f.ev.stopS, x: [...f.ac.x] };
  };
  try {
    for (const [liner, id, s] of [['a330_300', 'trainer', 389.130530489], ['b737_800', 'c172s', 306.733859397]]) {
      fly(liner); const after = down(M, id), want = down(CLEAN, id); assert.ok(after.x.length > 12 && after.stop > s, id);
      assert.deepEqual(after, want, `${id} after ${liner}`); near(after.s, s, 1e-6, `${id} touchdown, m`);
    }
  } finally { restore(); }
});
