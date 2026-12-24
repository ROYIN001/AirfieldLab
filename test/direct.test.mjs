// The DIRECT law without the auto-trim, the elevator trim that the pilot sets, and the control-surface actuators read
// from the aircraft card (plan D1; owner's research round 1, docs/research/01-flight-physics.md task list item 13;
// 01-flight-physics/06-controls.md T-C-02, T-C-12, T-C-13 and 12-other-sims.md §12.9, T-S-08, T-S-09; owner decision
// OD-AUTOTRIM). The trim is a rest position that takes nothing from the stick's travel: y = 0 gives the trim, y = ±1 the
// stops. The stick force, its breakout and the tab's hinge moment are plan E1. Run: node --test test/direct.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
const { Flight, Aircraft, SCENARIOS, AC, KT, DEG, RAD, INPUT_CFG, KeyAxis, PilotInput, TRIM_RATE, setAircraft } = M;
const DT = 1 / 240, near = (got, want, tol, what) => assert.ok(Math.abs(got - want) <= tol, `${what}: ${got}, want ${want} ± ${tol}`);
const card = (id = 'trainer') => JSON.parse(fs.readFileSync(id === 'trainer' ? AIRCRAFT_CARD : new URL(`../data/aircraft/${id}.json`, import.meta.url), 'utf8'));
const direct = (o = {}) => new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: false, autoThr: false, dist: 12000, seed: 1, ...o });
const LIGHT = ['c172s', 'c172r', 'da42ng', 'da42_tae125', 'da40d', 'da40_180'];

// ── the actuators ──
// fundamental of the surface's answer to δcmd = A sin ωt, over whole cycles after two to settle
function describe1(A, w, dt, cycles) {
  const ac = new Aircraft(), n = Math.round(2 * Math.PI / w / dt * cycles), skip = Math.round(2 * Math.PI / w / dt * 2);
  let a = 0, b = 0;
  for (let i = 0; i < skip + n; i++) {
    const t = i * dt; ac.cmd.de = A * Math.sin(w * t); ac.actuators(dt);
    if (i >= skip) { a += ac.de * Math.sin(w * t); b += ac.de * Math.cos(w * t); }
  }
  a *= 2 / n; b *= 2 / n;
  return { gain: Math.hypot(a, b) / A, phase: Math.atan2(b, a) * RAD };
}
test('T-C-13: describing function of the elevator rate limit, A 10°, R 70°/s, ω = 2ω_on (14 rad/s): gain 0.637 ± 0.01, phase −38.2 ± 1°', () => {
  near(AC.act.de.rate * RAD, 70, 1e-9, 'the trainer\'s elevator rate, °/s'); assert.equal(AC.act.de.tau, 0);
  const w = 2 * 7, T = 2 * Math.PI / w;
  const fine = describe1(10 * DEG, w, T / 4000, 1);   // the research's step (c6_delay.mjs)
  near(fine.gain, 0.637, 0.01, 'gain'); near(fine.phase, -38.2, 1, 'phase, °');
  const sim = describe1(10 * DEG, w, DT, 40);          // and at the simulator's own 240 Hz
  near(sim.gain, 0.637, 0.01, 'gain at 240 Hz'); near(sim.phase, -38.2, 1, 'phase at 240 Hz, °');
});

test('T-S-09: first-order lag, step 0.3 → 1.0, τ 1 s, 240 Hz: 0.7425 ± 0.002 after 1 s, on every surface as on the throttle', (t) => {
  t.after(() => setAircraft(card()));
  const c = card();
  for (const s of ['elevator', 'aileron', 'rudder']) c.controls.actuators.v[s] = { rate_dps: 1000, tau_s: 1 };
  setAircraft(c);
  const ac = new Aircraft(), U = 10 * DEG;   // the surfaces step 3° → 10°
  ac.thr = 0.3; ac.de = ac.da = ac.dr = 0.3 * U;
  Object.assign(ac.cmd, { thr: 1, de: U, da: U, dr: U });
  for (let i = 0; i < 240; i++) ac.actuators(DT);
  near(ac.thr, 0.7425, 0.002, 'throttle'); for (const k of ['de', 'da', 'dr']) near(ac[k] / U, 0.7425, 0.002, k);
  // the rate limit still holds in front of the lag: 7°/s asks more than 5°/s until the error is under 5°
  for (const s of ['elevator', 'aileron', 'rudder']) c.controls.actuators.v[s] = { rate_dps: 5, tau_s: 1 };
  setAircraft(c);
  const b = new Aircraft(); b.de = 3 * DEG; b.cmd.de = 10 * DEG;
  for (let i = 0; i < 48; i++) b.actuators(DT);
  near(b.de * RAD, 4, 1e-9, 'elevator after 0.2 s at 5°/s');
});

test('actuators: with τ 0 a surface moves as before plan D1, bit for bit (70 / 80 / 60 °/s); each surface has its own numbers', (t) => {
  t.after(() => setAircraft(card()));
  const clamp = (x, a, b) => Math.min(b, Math.max(a, x)), old = (cur, tgt, r) => cur + clamp(tgt - cur, -r * DT, r * DT);
  const ac = new Aircraft(), ref = { de: 0, da: 0, dr: 0 };
  for (let i = 0; i < 2400; i++) {
    const c = { de: 0.5 * Math.sin(i * 0.031), da: 0.4 * Math.cos(i * 0.047), dr: 0.5 * Math.sin(i * 0.023 + 1) };
    Object.assign(ac.cmd, c); ac.actuators(DT);
    ref.de = old(ref.de, clamp(c.de, -AC.deUp, AC.deDn), 70 * DEG); ref.da = old(ref.da, clamp(c.da, -AC.daMax, AC.daMax), 80 * DEG); ref.dr = old(ref.dr, clamp(c.dr, -AC.drMax, AC.drMax), 60 * DEG);
    if (ac.de !== ref.de || ac.da !== ref.da || ac.dr !== ref.dr) assert.fail(`step ${i}: ${ac.de} ${ac.da} ${ac.dr} against ${ref.de} ${ref.da} ${ref.dr}`);
  }
  const c = card(); c.controls.actuators.v = { elevator: { rate_dps: 40, tau_s: 0.06 }, aileron: { rate_dps: 30, tau_s: 0 }, rudder: { rate_dps: 20, tau_s: 0.05 } };
  setAircraft(c);
  const b = new Aircraft(); Object.assign(b.cmd, { de: -0.3, da: 0.3, dr: 0.3 }); for (let i = 0; i < 24; i++) b.actuators(DT);
  near(b.de * RAD, -4, 1e-9, 'elevator 0.1 s at 40°/s'); near(b.da * RAD, 3, 1e-9, 'aileron at 30°/s'); near(b.dr * RAD, 2, 1e-9, 'rudder at 20°/s');
});

// ── the trim as a rest position ──
const settle = (f, y) => { f.input.y = y; const l = f.laws; for (let i = 0; i < 240; i++) { l.update(DT, f.input, f.opts, null); f.ac.actuators(DT); } return f.ac.de * RAD; };
test('T-S-08: the trim is a rest position and takes no stick travel (trim −5° and +5°, y −1 / +1 / 0; ± 0.1°)', () => {
  for (const [trim, push, pull] of [[-5, 15, -22], [5, 15, -22]]) {
    const f = direct(); f.laws.trimDe = trim * DEG;
    near(settle(f, -1), push, 0.1, `trim ${trim}°, full push`);   // was +10° at trim −5°
    near(settle(f, 1), pull, 0.1, `trim ${trim}°, full pull`);    // was −17° at trim +5°
    near(settle(f, 0), trim, 0.1, `trim ${trim}°, released`);
    // linear on each side of the trim
    near(settle(f, 0.5), 0.5 * (trim + pull), 0.1, `trim ${trim}°, half pull`); near(settle(f, -0.5), 0.5 * (trim + push), 0.1, `trim ${trim}°, half push`);
    near(f.laws.trimDe * RAD, trim, 1e-12, 'the stick does not move the trim');
  }
});

test('the trim command moves the trim at 0.5°/s of elevator, + = nose up, between the stops; nothing else moves it', () => {
  near(TRIM_RATE * RAD, 0.5, 1e-12, 'trim rate, °/s (11-input.md §11.4.3)');
  const f = direct(), t0 = f.laws.trimDe;
  f.input.trim = 1; for (let i = 0; i < 480; i++) f.tick(DT);
  near((f.laws.trimDe - t0) * RAD, -1, 1e-9, '2 s nose up'); assert.ok(f.ac.air.theta > f.trim.th, 'the nose comes up');
  f.input.trim = -1; for (let i = 0; i < 480; i++) f.tick(DT);
  near(f.laws.trimDe, t0, 1e-9, '2 s nose down');
  f.input.trim = 0; f.input.y = 0.2; for (let i = 0; i < 480; i++) f.tick(DT);
  near(f.laws.trimDe, t0, 1e-9, 'no trim command: the trim stays, also with a pitch rate');
  for (const [cmd, stop] of [[1, -AC.deUp], [-1, AC.deDn]]) { f.input.trim = cmd; for (let i = 0; i < 240 * 90; i++) f.laws.update(DT, f.input, f.opts, null); assert.equal(f.laws.trimDe, stop, 'held at the elevator stop'); }
  delete f.input.trim; f.laws.update(DT, f.input, f.opts, null); assert.ok(Number.isFinite(f.laws.trimDe), 'an input with no trim channel is no command');
});

test('the trim command does nothing to ASSIST or to the Autopilot', () => {
  for (const o of [{ pilot: 'ap' }, { pilot: 'man', assist: true, autoThr: true }]) {
    const run = (trim) => { const f = direct({ dist: 5500, wind: SCENARIOS.xl, seed: 5, ...o }); f.input.trim = trim; for (let i = 0; i < 2400; i++) f.tick(DT); return [...f.ac.x, f.ac.de]; };
    assert.deepEqual(run(1), run(0), JSON.stringify(o));
  }
});

// ── speed stability ──
function handsOff(sign, o = {}) {
  const f = direct(o); let s = 0, n = 0;
  while (f.ac.t < 120 && !f.crashed) { f.input.y = f.ac.t < 4 ? sign * 0.15 : 0; f.tick(f.dt); if (f.ac.t > 80) { s += f.ac.air.ias / KT; n++; } }
  return { f, mean: s / n };
}
test('T-C-02: DIRECT, 95 kt, pull 15 % for 4 s and release (and push): the mean IAS of the last 40 s of 120 s is 95 ± 9.5 kt (14 CFR 23.173(b))', (t) => {
  for (const [name, sign, was] of [['pull', 1, 80.6], ['push', -1, 109.7]]) {
    const { f, mean } = handsOff(sign);
    t.diagnostic(`${name}: ${mean.toFixed(2)} kt (with the auto-trim ${was} kt)`);
    assert.ok(!f.crashed, `${name}: crashed`); near(mean, 95, 9.5, `${name}: mean IAS, kt`);
    near(mean, 95, 0.5, `${name}: regression band, kt`);   // measured 94.80 / 95.22
  }
});
test('T-C-02 on the six light aircraft at their Vapp: back within 10 % of the trim speed', (t) => {
  t.after(() => setAircraft(card()));
  const log = [];
  for (const id of LIGHT) {
    setAircraft(card(id));
    for (const sign of [1, -1]) {
      const { f, mean } = handsOff(sign); log.push(`${id} ${sign > 0 ? 'pull' : 'push'} ${(mean / AC.Vapp).toFixed(3)}`);
      assert.ok(!f.crashed, `${id} ${sign}: crashed`); near(mean / AC.Vapp, 1, 0.1, `${id} ${sign > 0 ? 'pull' : 'push'}: mean IAS / Vapp`);
    }
  }
  t.diagnostic(log.join(', '));
});

// ── time delay ──
// q(t) over 0–2.5 s to an elevator step of −4° at 120 kt clean, at 0.2 s; the time shift that fits the ideal step best
// (scripts/c6_delay.mjs), here through the real DIRECT law: the stick goes to the y that asks for −4°
function stepQ(kind) {
  const f = direct({ dist: 14000 }), tr = f.ac.setApproach({ dist: 14000, ias: 120, flaps: 0, gearDown: false }), q = [];
  f.laws.trimDe = f.ac.de; f.input.thr = tr.thr;
  const de0 = f.ac.de, yT = 4 * DEG / (de0 + AC.deUp); let y = 0;
  while (f.ac.t < 2.5) {
    const on = f.ac.t >= 0.2, P = INPUT_CFG.keys.pitch;
    if (kind === 'ideal') { const law = f.laws.update; f.laws.update = () => { f.ac.cmd.de = f.ac.de = on ? de0 - 4 * DEG : de0; f.ac.cmd.thr = tr.thr; return f.ac.cmd; }; f.tick(f.dt); f.laws.update = law; }
    else { y = kind === 'keyboard' ? Math.min(on ? yT : 0, y + P.up * f.dt) : on ? yT : 0; f.input.y = y; f.tick(f.dt); }
    q.push(f.ac.air.q);
  }
  if (kind !== 'ideal') near(f.ac.cmd.de * RAD, de0 * RAD - 4, 0.01, `${kind}: the command reaches −4°`);
  return q;
}
const KEYBOARD_DELAY = 0.183;   // s, measured
test('T-C-12: equivalent time delay of a −4° elevator step at 120 kt, stick to surface: at most 0.10 s (Level 1), expected 0.04 ± 0.02 s', (t) => {
  const ideal = stepQ('ideal');
  const fit = (qc) => { let best = [Infinity, 0]; for (let k = 0; k <= 120; k++) { let e = 0; for (let i = 0; i < qc.length; i++) e += (qc[i] - (i >= k ? ideal[i - k] : ideal[0])) ** 2; if (e < best[0]) best = [e, k]; } return best[1] * DT; };
  const stick = fit(stepQ('stick')), kb = fit(stepQ('keyboard'));
  t.diagnostic(`stick, gamepad or tilt through the DIRECT law and the actuator ${stick.toFixed(3)} s; with the keyboard's own ramp ${kb.toFixed(3)} s`);
  assert.ok(stick <= 0.10, `${stick} s`); near(stick, 0.04, 0.02, 'the control path, s');
  // Known gap, a conflict inside the research: its 0.042 s for the keyboard was with the old key ramp of 2.0/s (0.046 s
  // here), while T-I-06 asks for the 0.5/s of today, so that a tap has the right size. That ramp is the hand of a keyboard
  // pilot, not a lag of the control system. The force ramp of 06-controls.md §6.7.2 for plan E1 (45 N/s, about 1.1 g/s, which
  // 11-input.md §11.4.2 matched with the 0.5/s) does not close it: it is about 0.31/s here and gives about 0.30 s. Pinned, so
  // no more is added, until the owner chooses the key ramp; plan E1's own test list does not hold T-C-12.
  t.diagnostic('research: keyboard path 0.04 ± 0.02 s, at most 0.10 s (with a 2.0/s key ramp)');
  near(kb, KEYBOARD_DELAY, 0.01, 'the keyboard path, s (known gap)');
});

// ── hand-over ──
// the Autopilot flies to tFly and the pilot takes over in DIRECT, the stick already at y (more: x, rud); the surfaces it left
function handOver(wind, y, tFly = 40, more = {}) {
  const f = new Flight({ wind: SCENARIOS[wind], pilot: 'ap', assist: false, autoThr: false, dist: 5500, seed: 5 });
  while (f.ac.t < tFly) f.tick(DT);
  const { de: de0, da: da0, dr: dr0 } = f.ac; Object.assign(f.input, { y, ...more });   // the stick is already there when the pilot takes over
  f.opts.assist = false; f.setPilot('man');
  return { f, de0, da0, dr0 };
}
test('hand-over from the Autopilot to DIRECT is bump-free, also with the stick already deflected: the elevator starts where it is', (t) => {
  for (const wind of ['calm', 'xl']) for (const y of [0, 0.4, -0.4, 1, -1]) {
    const { f, de0 } = handOver(wind, y), l = f.laws;
    f.tick(DT);
    near(l.trimDe, de0, 1e-12, `${wind} y ${y}: the trim picks up the elevator`);
    // the held deflection comes in at the pitch key's own ramp (0.5 of the travel a second), never as a step
    const perTick = INPUT_CFG.keys.pitch.up * DT * (y >= 0 ? AC.deUp + de0 : AC.deDn - de0) * 1.001 + 1e-12;
    let last = de0, big = Math.abs(f.ac.cmd.de - last); last = f.ac.cmd.de;
    for (let i = 0; i < 240 * 3; i++) { f.tick(DT); big = Math.max(big, Math.abs(f.ac.cmd.de - last)); last = f.ac.cmd.de; }
    assert.ok(big <= perTick, `${wind} y ${y}: largest command step ${(big * RAD).toFixed(4)}° in a tick, at most ${(perTick * RAD).toFixed(4)}°`);
    near(last, y >= 0 ? de0 - y * (AC.deUp + de0) : de0 - y * (AC.deDn - de0), 1e-9, `${wind} y ${y}: 3 s later the whole deflection is in`);
  }
  t.diagnostic('before plan D1 a stick held at 0.4 gave a step of 8.8° in one tick');
});
test('hand-over from the Autopilot to DIRECT in roll and yaw: the aileron and rudder it held go out and a deflected stick or pedal comes in, never as a step', (t) => {
  const K = INPUT_CFG.keys, most = { da: 0, dr: 0 };
  for (const wind of ['calm', 'xr', 'xl']) for (const tFly of [40, 107, 116]) for (const [x, rud] of [[0, 0], [0.4, 0.3], [-0.4, -0.3]]) {
    const { f, da0, dr0 } = handOver(wind, 0, tFly, { x, rud }), what = `${wind} ${tFly} s x ${x} rud ${rud}`;
    // at most both at once: what the Autopilot left going out and the pilot's part coming in, each at the key's own ramp
    const cap = { da: 2 * K.roll.up * DT * AC.daMax * 1.001, dr: 2 * K.rud.up * DT * AC.drMax * 1.001 }, last = { da: da0, dr: dr0 };
    for (let i = 0; i < 288; i++) {
      f.tick(DT);
      for (const k of ['da', 'dr']) { const d = Math.abs(f.ac.cmd[k] - last[k]); most[k] = Math.max(most[k], d); assert.ok(d <= cap[k], `${what}: ${k} steps ${(d * RAD).toFixed(3)}° in tick ${i}`); last[k] = f.ac.cmd[k]; }
    }
    near(last.da, x * AC.daMax, 1e-12, `${what}: 1.2 s later the stick alone sets the aileron`); near(last.dr, -rud * AC.drMax, 1e-12, `${what}: and the pedals the rudder`);
  }
  t.diagnostic(`largest command step in a tick: aileron ${(most.da * RAD).toFixed(3)}°, rudder ${(most.dr * RAD).toFixed(3)}° (before: up to 11.4° and 5.6°)`);
});
test('hand-over from the Autopilot to ASSIST, on the path and in the flare, calm and in wind: no step in the elevator command (ASSIST adds its pitch damping itself)', () => {
  for (const wind of ['calm', 'xr', 'xl']) for (const tFly of [40, 102, 114.5]) {
    const f = new Flight({ wind: SCENARIOS[wind], pilot: 'ap', dist: 5500, seed: 5 });
    while (f.ac.t < tFly) f.tick(DT);
    const de0 = f.ac.de; f.setPilot('man'); assert.equal(f.opts.assist, true); f.tick(DT);
    near(f.ac.cmd.de * RAD, de0 * RAD, 0.001, `${wind} ${tFly} s, elevator °`);   // up to 2.7° when the damping was counted twice
  }
});
test('hand-over with the stick deflected: releasing it gives the trim, and a push or a further pull acts at once', () => {
  const step = (f, y, n = 1) => { f.input.y = y; for (let i = 0; i < n; i++) f.tick(DT); return f.ac.cmd.de; };
  const pull = (de0, y) => de0 - y * (AC.deUp + de0), push = (de0, y) => de0 - y * (AC.deDn - de0);
  let { f, de0 } = handOver('calm', 0.4);
  step(f, 0.4, 24); near(step(f, 0), de0, 1e-12, 'released: the trim');
  near(step(f, 0.4), pull(de0, 0.4), 1e-12, 'and from then on the stick acts in full');
  ({ f, de0 } = handOver('calm', 0.4)); step(f, 0.4);
  near(step(f, -0.3), push(de0, -0.3), 1e-12, 'across the centre: the push is there at once');
  ({ f, de0 } = handOver('calm', 0.4)); step(f, 0.4);
  assert.ok(step(f, 0.7) < pull(de0, 0.29), 'a further pull of 0.3 acts at once');
  ({ f, de0 } = handOver('calm', 0.4)); step(f, 0.4);
  near(step(f, 0.2), de0, 0.05 * DEG, 'half released: still the trim, not a push');
});
test('hand-overs between DIRECT, ASSIST and the Autopilot on the glide path: the elevator command does not step to the pilot, and to the Autopilot only by its own path correction', (t) => {
  // (the Autopilot pitches for the path at once, −2 per degree of attitude it wants, the more the further off it takes
  // over: that is its guidance, which plan D1 leaves alone)
  const f = new Flight({ wind: SCENARIOS.calm, pilot: 'man', assist: false, autoThr: false, dist: 9000, seed: 5 }), run = (n) => { for (let i = 0; i < n; i++) f.tick(DT); };
  const log = [], jump = (what, go) => { const before = f.ac.de, { theta: th, q } = f.ac.air; go(); f.tick(DT); const d = (f.ac.cmd.de - before) * RAD; log.push(`${what} ${d.toFixed(3)}°`); near(d, f.pilot === 'ap' ? (-2 * (f.ap.thCmd - th) + 0.85 * q) * RAD : 0, 0.005, what); };
  f.input.trim = 1; run(120); f.input.trim = -1; run(60); f.input.trim = 0;   // the trim is away from where the flight started
  jump('DIRECT → ASSIST', () => { f.opts.assist = true; }); run(480);
  jump('ASSIST → DIRECT', () => { f.opts.assist = false; }); near(f.laws.trimDe, f.ac.cmd.de, 1e-12, 'the trim is the elevator ASSIST left'); run(240);
  jump('DIRECT → Autopilot', () => f.setPilot('ap')); run(480);
  jump('Autopilot → DIRECT', () => f.setPilot('man')); run(240);
  jump('DIRECT → Autopilot again', () => f.setPilot('ap')); f.opts.assist = true; run(480);
  jump('Autopilot → ASSIST', () => f.setPilot('man'));
  t.diagnostic(log.join(', '));
});
test('a flight that starts in DIRECT is not a hand-over: a stick deflected from the first tick acts in full', () => {
  const f = direct(); const de0 = f.ac.de; f.input.y = 0.4; f.tick(DT);
  near(f.ac.cmd.de, de0 - 0.4 * (AC.deUp + de0), 1e-12, 'command');
});

// ── the pilot's inputs reach the trim ──
test('keys, D-pad and touch buttons trim through PilotInput: + = nose up, one command, no change with Shift', () => {
  const S = (...a) => new Set(a), pi = new PilotInput(); let t = 0;
  const pad = (b = {}) => ({ index: 0, id: 'pad', mapping: 'standard', connected: true, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: !!b[i], value: b[i] || 0 })) });
  const trim = (s) => pi.update(1 / 60, t += 1 / 60, { thr: 0.3, ...s }).trim;
  assert.equal(trim({}), 0); assert.equal(trim({ keys: S('nu') }), 1); assert.equal(trim({ keys: S('nd') }), -1); assert.equal(trim({ keys: S('nu', 'nd') }), 0);
  assert.equal(trim({ keys: S('nu', 'fine') }), 1, 'Shift is for the stick');
  assert.equal(pi.padUsed, false);
  assert.equal(trim({ pad: pad({ 13: 1 }) }), 1, 'D-pad down = nose up'); assert.equal(pi.padUsed, true, 'a pad that trims flies the aircraft');
  assert.equal(trim({ pad: pad({ 12: 1 }) }), -1, 'D-pad up = nose down');
  assert.equal(trim({ trim: 1 }), 1, 'touch button'); assert.equal(trim({ trim: -1 }), -1);
  assert.equal(trim({ trim: 1, keys: S('nu'), pad: pad({ 13: 1 }) }), 1, 'together: still 0.5°/s'); assert.equal(trim({ trim: 1, keys: S('nd') }), 0);
});

test('page wiring: the trim command reaches the flight, the touch buttons and the readout show in DIRECT only, the Thai texts name the keys', () => {
  const app = fs.readFileSync(new URL('../src/90-app.js', import.meta.url), 'utf8'), html = fs.readFileSync(new URL('../src/template.html', import.meta.url), 'utf8');
  assert.match(app, /app\.pin\.update\([^)]*brake: brakeHeld, trim: trimHeld \}\)/, 'the held button goes to PilotInput');
  assert.match(app, /I\.brake = r\.brake; I\.trim = r\.trim;/, 'and the command to app.input');
  assert.match(app, /Object\.assign\(app\.input, \{ x: 0, y: 0, rud: 0, thr: app\.flight\.ac\.thr, brake: 0, trim: 0 \}\)/, 'a new flight starts with none');
  assert.match(app, /\$\('#trm'\)\.classList\.toggle\('on', man && !app\.flight\.opts\.assist\)/, 'shown in DIRECT only');
  assert.match(app, /if \(document\.hidden\) \{ stickUp\(\); brUp\(\); trimUp\(\);/, 'a hidden tab releases a held button');
  assert.match(app, /function updateCtlVisibility\(\) \{[\s\S]{0,700}?\n    trimUp\(\);/, 'and so does a change of pilot');
  assert.match(app, /\$\('#trmTxt'\)\.textContent = trimText\(fl\.laws\.trimDe\)/, 'the readout is the trim in use');
  for (const id of ['trm', 'btnTrimUp', 'btnTrimDn', 'trmTxt']) assert.equal(html.split(`id="${id}"`).length, 2, id);
  // press and hold: pointerdown captures, pointerup and pointercancel release; Space and Enter do the same on a focused button
  assert.match(app, /for \(const \[id, d\] of \[\['#btnTrimUp', 1\], \['#btnTrimDn', -1\]\]\)/, 'up = nose up');
  assert.match(app, /b\.addEventListener\('pointerdown', \(e\) => \{ press\(\); b\.setPointerCapture\(e\.pointerId\); \}\)/, 'pointer down');
  assert.match(app, /for \(const ev of \['pointerup', 'pointercancel', 'blur'\]\) b\.addEventListener\(ev, trimUp\)/, 'letting go releases');
  assert.match(app, /const key = \(go\) => \(e\) => \{ if \(\['Space', 'Enter', 'NumpadEnter'\]\.includes\(e\.code\)\) \{ e\.preventDefault\(\); go\(\); \} \};/, 'only these keys');
  assert.match(app, /b\.addEventListener\('keydown', key\(press\)\); b\.addEventListener\('keyup', key\(trimUp\)\);/, 'Space or Enter held');
  // the readout: ▲ = trailing edge up (de < 0) = nose up
  const trimText = new Function('RAD', app.match(/const trimText = .*$/m)?.[0] + '\nreturn trimText;')(RAD);
  assert.deepEqual([-3.8, 1.24, 0.04].map((d) => trimText(d * DEG)), ['TRIM ▲3.8°', 'TRIM ▼1.2°', 'TRIM 0.0°']);
  // the setup pane: keys, D-pad, and that ASSIST is the help for a beginner (no auto-trim in DIRECT)
  assert.match(html, /<kbd>\[<\/kbd>\/<kbd>\]<\/kbd> หรือ <kbd>Home<\/kbd>\/<kbd>End<\/kbd> trim หัวลง\/หัวขึ้น/, 'the key help'); assert.match(html, /D-pad ลง\/ขึ้น trim หัวขึ้น\/หัวลง/, 'the pad help');
  assert.match(html, /id="assistTxt">[^<]*มือใหม่ควรเปิดไว้[^<]*trim เอง/, 'ASSIST is the help for beginners');
});
