// A robot pilot for the traffic circuit (plan D6), for tests only: it flies what the page shows a learner, the guidance
// cue of the HUD (Flight.guide), through ASSIST or DIRECT, and flares by hand on a sink rate that falls with the height.
//   circuitFlight(M, card, typeId, end, opts) → a Flight on downwind of that end (opts as Flight takes them)
//   flyCircuit(M, f, { until, goAt, hook, tMax }) → { f, max } flies it. until(f) true stops early; goAt ft: the first time
//   final is flown down to there it goes around, with full throttle when the throttle is its own, else by pulling; max: the
//   largest bank (°), distance from the drawn path (m, to points of it 5 m apart) and height error (m) before final,
//   go-around excluded
const cl = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));

export function circuitFlight(M, card, typeId, end, opts = {}) {
  M.setAircraft(card); M.setActiveRunway(end);
  return new M.Flight({ wind: M.SCENARIOS.calm, seed: 5, pilot: 'man', assist: true, autoThr: true, ...opts, circuit: { type: typeId, card } });
}

export function flyCircuit(M, f, { until = null, goAt = null, hook = null, tMax = 900 } = {}) {
  const { KT, DEG, RAD, FT, wrapPi, FIELD } = M, max = { bank: 0, off: 0, dh: 0 }, I = f.input, hand = !(f.opts.assist && f.opts.autoThr), path = M.circuitPoints(f.run.c, 5); let k = 0;
  let going = false, gone = false, thrI = I.thr, gi = 0;
  while (f.ac.t < tMax && !f.ev.done && !f.crashed) {
    const a = f.ac.air, g = f.guide(), final = f.run.final;
    if (goAt !== null && !gone && final && a.hWheel / FT < goAt) going = gone = true;
    if (f.run.away) going = false;                 // the flight has seen the go-around: its own cue leads the climb
    const flare = final && !going && a.hWheel < 12, phi = going ? 0 : g.phiCmd;
    const gCmd = going ? 5 * DEG : flare ? Math.max(g.gammaCmd, Math.asin(-(0.3 + a.hWheel / 5) / a.V)) : g.gammaCmd;
    gi = final && !going ? cl(gi + 0.2 * (gCmd - a.gamma) * f.dt, -0.01, 0.01) : 0;     // the path error that stays while the speed changes
    if (f.opts.assist) { I.x = cl(phi / (33 * DEG) + (Math.abs(phi) > 0.2 * DEG ? 0.04 * Math.sign(phi) : 0)); I.y = cl((gCmd + gi - a.gamma) * 6 - a.q * 0.5); }
    else {
      I.x = cl((phi - a.phi) * 2.5 - a.p * 0.6); I.y = cl((gCmd + gi - a.gamma) * (flare ? 9 : 4.5) - a.q * 1.2); I.rud = cl(a.beta * 2);
      I.trim = a.hWheel > 15 && Math.abs(I.y) > 0.03 ? Math.sign(I.y) : 0;   // it trims the stick back to the centre
      if (a.onGround) { I.brake = 0.4; I.y = I.trim = 0; I.x = cl(-a.phi * 2); I.rud = cl(-3 * wrapPi(a.psi - FIELD.rwyHdg * DEG) - a.r); }
    }
    if (hand && f.pilot === 'man') {               // the throttle as the autothrottle moves it, full for the go-around until the circuit height
      const err = f.appr.target(a.hWheel) - a.ias / KT, climb = going || (f.run.away && a.h < f.run.c.hP - 15);
      thrI = cl(thrI + 0.0045 * err * f.dt, 0, 1); I.thr = climb ? 1 : a.hWheel < 6 ? 0 : cl(thrI + 0.035 * err, 0, 1);
    }
    f.tick(f.dt);
    if (!f.run.final && !f.run.away) { max.bank = Math.max(max.bank, Math.abs(f.ac.air.phi) * RAD); max.dh = Math.max(max.dh, Math.abs(f.run.at.dh));
      if (k++ % 24 === 0) max.off = Math.max(max.off, Math.min(...path.map((p) => Math.hypot(p.n - f.ac.x[0], p.e - f.ac.x[1])))); }
    if (hook) hook(f);
    if (until && until(f)) break;
  }
  return { f, max };
}
