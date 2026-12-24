// A robot pilot for a flight that starts clean (plan G3, Flight config 'clean'), for tests only: ASSIST with the autothrottle, or
// for the trainer and the light types DIRECT with the throttle in hand, along the HUD's cue. It lowers the gear at once when the speed is 5 kt under VLO, then takes
// the flaps one detent at a time, the next when the last has stopped and the speed is 3 kt under the next one's VFE, the landing
// flaps once the gear is locked, and it flares on a sink rate that falls with the height.
//   flyLevers(M, f, { gear, flaps, until, hook, tMax }) → { f, log } flies it; gear and flaps false leave that lever alone;
//   log: { t, h (ft), what, ias, th } of every move of a lever, and of the end of the configuration (what 'set')
const cl = (v, a = -1, b = 1) => Math.max(a, Math.min(b, v));

export function configure(M, f, log, { gear = true, flaps = true, wait = 0 } = {}) {
  const L = M.AC.levers, c = f.config(), v = f.ac.kias(), h = f.ac.air.hWheel / M.FT, say = (what, r) => log.push({ t: +f.ac.t.toFixed(1), h: Math.round(h), what, ias: +v.toFixed(1), th: r.th });
  if (f.pilot !== 'man' || f.ac.air.onGround || f.ac.t < wait) return;
  if (gear && L.gear.retract && !c.gear && (L.gear.vloDn === null || v < L.gear.vloDn - 5)) say('gear', f.setGear(1));
  const next = L.flaps[c.flap + 1];
  if (flaps && next && !c.flapMoving && (next.vfe === null || v < next.vfe - 3) && (c.gearLocked || c.flap + 1 < L.land)) say(next.name, f.flapStep(1));
  if (!log.set && f.ac.flaps >= 1 && c.gearLocked) { log.set = true; say('set', { th: '' }); }
}
export function flyLevers(M, f, { until = null, hook = null, tMax = 400, ...o } = {}) {
  const { KT, DEG, wrapPi, FIELD } = M, I = f.input, big = !!M.AC.afcs, log = []; let gi = 0, thrI = I.thr, al = f.ac.air.alpha, shape = null;
  while (f.ac.t < tMax && !f.ev.done && !f.crashed) {
    configure(M, f, log, o);
    const a = f.ac.air, g = f.cue(), phi = g.phiCmd;
    if (big) {   // an airliner in ASSIST, as the robot of test/autoland.test.mjs: the attitude the path needs, then the sink of the type's own flare
      if (!shape && a.hWheel < 30) { f.ap.flareShape(a.gs * Math.tan(3 * DEG)); shape = { h: f.ap.hFlare, tau: f.ap.tau, hB: f.ap.hB }; }
      const want = shape && a.hWheel < shape.h ? -(Math.max(a.hWheel, 0) + shape.hB) / shape.tau / a.V : g.gammaCmd;
      al += (a.alpha - al) * f.dt; I.x = cl(phi / (33 * DEG)); I.y = f.ev.td ? (a.wow[0] ? 0 : -0.3) : cl((al + want + 1.4 * (want - a.gamma) - f.laws.thHold) / (2 * DEG)); if (f.ev.td) I.x = 0;
    } else {
      const flare = a.hWheel < 9, gCmd = flare ? Math.max(g.gammaCmd, Math.asin(-(0.3 + a.hWheel / 5) / a.V)) : g.gammaCmd;
      gi = flare ? gi : cl(gi + 0.2 * (gCmd - a.gamma) * f.dt, -0.02, 0.02);
      if (f.opts.assist) { I.x = cl(phi / (33 * DEG) + (Math.abs(phi) > 0.2 * DEG ? 0.04 * Math.sign(phi) : 0)); I.y = cl((gCmd + gi - a.gamma) * 6 - a.q * 0.5); }
      else {
        I.x = cl((phi - a.phi) * 2.5 - a.p * 0.6); I.y = cl((gCmd + gi - a.gamma) * (flare ? 9 : 4.5) - a.q * 1.2); I.rud = cl(a.beta * 2);
        I.trim = a.hWheel > 15 && Math.abs(I.y) > 0.03 ? Math.sign(I.y) : 0;
        if (a.onGround) { I.brake = 0.4; I.y = I.trim = 0; I.x = cl(-a.phi * 2); I.rud = cl(-3 * wrapPi(a.psi - FIELD.rwyHdg * DEG) - a.r); }
      }
    }
    if (!(f.opts.assist && f.opts.autoThr)) { const err = f.appr.target(a.hWheel) - a.ias / KT; if (err > -M.LEV.wait) thrI = cl(thrI + 0.0045 * err * f.dt, 0, 1); I.thr = a.hWheel < 6 ? 0 : cl(thrI + 0.035 * err, 0, 1); }
    f.tick(f.dt);
    if (hook) hook(f);
    if (until && until(f)) break;
  }
  return { f, log };
}
// A go-around with the levers from a landing configuration (ASSIST; the throttle in hand unless autoThr): at `at` ft of wheel height
// full power and a pull of 1.5°/s; the go-around flaps (`first`, the name of the detent; else one step up) and then the gear up once
// it climbs, each further step `each` ft higher, always with the speed 8 kt over the stall warning of the flaps it leads to;
// dump: all the flaps in one go instead.
//   → { f, log: [{ h, what, ias, warn }], low (ft), margin (kt over the stall speed of the flaps as they are, the least) }
export function flyAround(M, f, { at = 200, each = 100, first = null, dump = false, tMax = 200 } = {}) {
  const { FT, DEG, KT } = M, L = M.AC.levers, I = f.input, log = [], big = !!M.AC.afcs, hand = !f.opts.autoThr;
  const go1 = first === null ? L.land - 1 : L.flaps.findIndex((d) => d.name === first);
  let going = false, low = Infinity, margin = Infinity, want = 0, al = f.ac.air.alpha, thrI = I.thr;
  const say = (what) => log.push({ h: Math.round(f.ac.air.hWheel / FT), what, ias: +f.ac.kias().toFixed(1), warn: f.config().warn.join() });
  while (f.ac.t < tMax && !f.ev.done && !f.crashed) {
    const a = f.ac.air, h = a.hWheel / FT, g = f.cue(), c = f.config(), v = f.ac.kias(), vs = M.levAt(L, f.ac.flaps, 'vs');
    if (!going && h < at) { going = true; say('go'); }
    low = Math.min(low, h);
    if (going && a.vs > 1) {
      const to = dump ? 0 : c.flap === L.land ? go1 : c.flap - 1;
      if (to >= 0 && to < c.flap && (dump || (!c.flapMoving && (c.flap === L.land || h > low + each * (go1 - to)) && v > L.flaps[to].vw + 8))) { f.setFlap(to); say('flaps ' + L.flaps[to].name); }
      if (L.gear.retract && c.gear && (dump || f.lever.flap < L.land)) { f.setGear(0); say('gear'); }
    }
    const next = L.flaps[c.flap === L.land ? go1 : Math.max(0, c.flap - 1)].vw + 9;   // it climbs with the speed it has over this
    if (going) margin = Math.min(margin, v - vs);
    want = going ? Math.min(want + 1.5 * DEG * f.dt, cl((v - Math.max(1.2 * vs, next)) * 0.8, 1, 6) * DEG) : g.gammaCmd;
    al += (a.alpha - al) * f.dt; I.x = cl((going ? 0 : g.phiCmd) / (33 * DEG));
    I.y = big ? cl((al + want + 1.4 * (want - a.gamma) - f.laws.thHold) / (2 * DEG)) : cl((want - a.gamma) * 6 - a.q * 0.5);
    if (hand) { const err = f.appr.target(a.hWheel) - a.ias / KT; thrI = cl(thrI + 0.0045 * err * f.dt, 0, 1); I.thr = going ? 1 : cl(thrI + 0.035 * err, 0, 1); }
    f.tick(f.dt);
  }
  return { f, log, low, margin };
}
