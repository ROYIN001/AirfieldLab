// ───────────────────────── Traffic circuits: geometry, wind, timing and the VTBD circuits (pure) ─────────────────────────
// The page does not use this module yet: plan D6 builds the scenes, the HUD and the brief on it.
// Research round 2 task item 17 (R2-17): docs/research/02-light-aircraft/09-procedures.md §09.1, §09.2 and §09.8, ported
// from our own scripts/lo_lib.mjs; test/circuit.test.mjs holds the T-LO rows. Source codes as in that topic: [LO1] FAA AIM
// 4-3-3, [LO2] FAA AC 90-66C, [LO3] [LO4] Airplane Flying Handbook ch. 8 and 9, [LO39] AIP Thailand AD 2 VTBD.
//
// The circuit is a rectangle with rounded corners, a line over the ground that does not move with the wind: upwind,
// crosswind, downwind, base, final and the four 90° turns between them. Runway frame: x m along the landing direction from
// the landing threshold, y m to the right of it, h m above the runway. Placed on a runway end it also has n, e (NED m from
// the ARP). s = m along the path from lift-off. Speeds in kt (V as the pilot reads them, KIAS), angles in degrees, tracks
// and headings true unless the name says Mag.
//
//   circuitFor(endId, typeId, opt) → a circuit of VTBD_CIRCUITS for a type of CIRCUIT_TYPES, or null (an airliner: show
//       CIRCUIT_NONE). The type's card must be the one in AC: the final speed is speedsKias().Vapp, or opt.vapp (a
//       flight's appr.Vapp). opt also takes any parameter of makeCircuit; { ...circuitAir(ac, card, typeId) } gives the
//       wind by height and the TAS of an Aircraft, without it the air is still and TAS = KIAS (the research's tables).
//   makeCircuit(p) → a circuit c. p: end (an RWY_END entry) or L and aim (m), side 'L'|'R', hP_ft, V { climb, downwind,
//       abeam, base, final } KIAS, roc_fpm; optional CIRCUIT_RULES, xLiftoff, D, wind, tas(kias, h, key), flaps, flapF.
//       wind: null, { fromDeg, kt } or a function of the height (m) that returns one (circuitWind(Wind) makes it).
//     c.side, c.D (downwind offset m), c.widened, c.F (roll-out to threshold m), c.hP, c.hRoll (m), c.len, c.timeS,
//       c.descentDeg, c.baseAngleDeg, c.finalOK, c.R and c.bank (radius m and still-air bank of the turn onto each leg)
//     c.legs[]  the five legs, a turn counted with the leg the research counts it with (crosswind and base have both
//       their turns): { k, V, len, t s, trk, hdgTrue, hdgMag, crab, gs, h } (trk … gs: the straight part, h its mean height)
//     c.seg[]   the nine pieces in order: { k, leg, to, turn, s, len, … }, k = 'upwind', 'to-crosswind', 'crosswind', …
//     c.wp[]    liftoff, crosswind_turn, downwind_join (end of the turn), abeam_threshold, base_turn, final_turn, rollout,
//       aim: { k, s, x, y, h, n, e, trk }
//   circuitTarget(c, s) → what the pilot should show there: { leg, turn, h, hFt, kias, flaps, flapF, trk, hdgTrue, hdgMag,
//       crab, gs, bank, vsFpm } (bank: the one that holds the turn in this wind, 0 on a straight leg)
//   legAt(c, pos, trk, prev) → where an aircraft at pos { n, e, h } on ground track trk (° true, null if unknown) is:
//       { i, k, leg, to, turn, s, toGo, dev, trkErr, off, near, target, dh }. dev m right of the leg's track (left −),
//       trkErr ° right of it, dh m above the target, toGo m to the end of the piece (negative: flown past it, a late
//       turn), off m from the path, near false when off > D/3. prev = the last result: it keeps the leg from flickering
//       at a corner and keeps a landing roll on final; without it a roll past the aim point reads as upwind.
//   turnCue(c, at, gs) → the next turn for at = legAt(…): { inTurn: false, to, m, t, bank, R, hdgMag, abeam } (m and t s
//       to its start, negative when late; hdgMag to roll out on; abeam { m, t } while the threshold is still ahead on
//       downwind, else null); in a turn { inTurn: true, … } counts to the roll-out; null on final. gs kt, default target.
//   circuitPoints(c, step) → points along the path for a map: { s, k, leg, x, y, h, n, e }
//   windLeg(trk, V, fromDeg, kt) → { crab, gs, cross, head }: crab + = nose right of the track, cross + = from the right
//   turnRadius(V, bank) m · turnBank(gs, R, crab) ° · downwindOffset(V, bank) m · pathSink(gs, deg) fpm (+ down)

const STATUTE_MILE = 1609.344;
const CIRCUIT_LEGS = ['upwind', 'crosswind', 'downwind', 'base', 'final'];
// The rules of §09.1.1 and §09.1.2. From the sources: crosswind turn beyond the runway end and within 300 ft of the
// circuit height [LO1][LO2], descent from abeam the threshold [LO1][LO3], final 3° [LO4] (every PAPI of VTBD) and at least
// ¼ mile [LO1]. Estimates (ค่าประมาณ): 25° in the circuit and 20° onto final ("medium bank" [LO3]), the 400 ft roll-out
// (the 300 ft gate + 100 ft), 200 m of straight base, lift-off 400 m, and maxBankDeg: in wind a turn is made wider until
// the ground path needs no more than 30°. baseRule 'gate' puts base where the 3° final starts at rolloutFt; '45' is the
// handbook's rule of thumb, which on a 3° final rolls out under the 300 ft gate (T-LO-06).
const CIRCUIT_RULES = { bankDeg: 25, finalBankDeg: 20, maxBankDeg: 30, gpDeg: 3, rolloutFt: 400, baseRule: 'gate', turnWithinFt: 300, minFinal: 0.25 * STATUTE_MILE, minBase: 200 };

const turnRadius = (V, bank) => (V * KT) ** 2 / (G0 * Math.tan(bank * DEG));
// The bank that holds a ground arc of radius R at ground speed gs: V·dψ/dt with the crab changing along the arc is
// gs²/(R·cos crab); in still air tan φ = V²/(gR)
const turnBank = (gs, R, crab = 0) => Math.atan((gs * KT) ** 2 / (G0 * R * Math.cos(crab * DEG))) * RAD;
// 0.5 to 1 mile [LO3 p8-3]; 2R + 400 m leaves a straight crosswind leg (ค่าประมาณ)
const downwindOffset = (V, bank) => clamp(2 * turnRadius(V, bank) + 400, 0.5 * STATUTE_MILE, STATUTE_MILE);
const pathSink = (gs, deg = CIRCUIT_RULES.gpDeg) => gs * KT * Math.tan(deg * DEG) / FT * 60;
function windLeg(trk, V, fromDeg, kt) {
  const rel = (fromDeg - trk) * DEG, cross = kt * Math.sin(rel), head = kt * Math.cos(rel);
  const crab = Math.asin(clamp(cross / V, -1, 1)) * RAD;
  return { crab, gs: V * Math.cos(crab * DEG) - head, cross, head };
}
// the mean wind of a Wind (20-flight.js) by height: 10 kt at 10 m is 16 kt at 800 ft by the log law
const circuitWind = (W) => (h) => ({ fromDeg: W.fromDeg, kt: W.speedAt(h) / KT });

// ── The path. A quarter turn a gives the direction (cos, s·sin) in (x, y); s = +1 for a right-hand circuit. ──
const C4 = [1, 0, -1, 0];
const quarter = (c, a) => [C4[a & 3], c.s * C4[(a + 3) & 3]];
function makeCircuit(p) {
  const q = { ...CIRCUIT_RULES, xLiftoff: 400, wind: null, tas: (kias) => kias, flaps: null, flapF: null, ...p };
  const E = q.end || { thr: [0, 0], u: [1, 0], r: [0, 1], hdg: 0 }, L = q.L ?? E.lda, aim = q.aim ?? E.aim;
  for (const k of ['climb', 'downwind', 'abeam', 'base', 'final']) if (!(q.V && q.V[k] > 0)) throw new RangeError(`circuit: V.${k} ${q.V && q.V[k]}`);
  if (!(L > 0 && aim >= 0 && q.hP_ft > 0 && q.roc_fpm > 0 && (q.side === 'L' || q.side === 'R'))) throw new RangeError(`circuit: L ${L}, aim ${aim}, hP_ft ${q.hP_ft}, roc_fpm ${q.roc_fpm}, side ${q.side}`);
  const s = q.side === 'R' ? 1 : -1, hP = q.hP_ft * FT, tg = Math.tan(q.gpDeg * DEG), hR = q.rolloutFt * FT;
  const windAt = typeof q.wind === 'function' ? q.wind : () => q.wind || { fromDeg: 0, kt: 0 };
  const T = { climb: q.tas(q.V.climb, hP, 'climb'), downwind: q.tas(q.V.downwind, hP, 'downwind'), abeam: q.tas(q.V.abeam, hP, 'abeam'), base: q.tas(q.V.base, (hP + hR) / 2, 'base'), final: q.tas(q.V.final, hR / 2, 'final') };
  const c = { s, side: q.side, end: q.end || null, E, V: q.V, T, windAt, flaps: q.flaps, flapF: q.flapF, hP, aim, tg, xLiftoff: q.xLiftoff };
  // the radius of the turn that starts on quarter a: the design bank in still air, wider where the wind would ask for
  // more than maxBankDeg. need = that lower limit.
  const radius = (V, bank, a, h) => {
    const w = windAt(h); let need = 0;
    for (let i = 0; i <= 9; i++) { const l = windLeg(E.hdg + s * (a * 90 + i * 10), V, w.fromDeg, w.kt); need = Math.max(need, turnRadius(l.gs, q.maxBankDeg) / Math.cos(l.crab * DEG)); }
    return { need, R: Math.max(turnRadius(V, bank), need) };
  };
  const cw = radius(T.climb, q.bankDeg, 0, hP), dw = radius(T.downwind, q.bankDeg, 1, hP), bs = radius(T.abeam, q.bankDeg, 2, hP), fn = radius(T.base, q.finalBankDeg, 3, (hP + hR) / 2);
  const Rb = bs.R, Rf = fn.R, D0 = q.D ?? downwindOffset(T.downwind, q.bankDeg);
  c.D = Math.max(D0, Rb + Rf + q.minBase, cw.need + dw.need); c.widened = c.D > D0;
  // two turns that need more room than D are flown tighter, up to maxBankDeg (fast types: no straight crosswind leg)
  const fit = Math.min(1, c.D / (cw.R + dw.R)), Rc = clamp(cw.R * fit, cw.need, c.D - dw.need), Rd = Math.min(dw.R, c.D - Rc);
  c.R = { crosswind: Rc, downwind: Rd, base: Rb, final: Rf };
  c.bank = { crosswind: turnBank(T.climb, Rc), downwind: turnBank(T.downwind, Rd), base: turnBank(T.abeam, Rb), final: turnBank(T.base, Rf) };
  c.grad = (q.roc_fpm * FT / 60) / (T.climb * KT);
  const xCw = Math.max(L, q.xLiftoff + Math.max(0, hP - q.turnWithinFt * FT) / c.grad);
  c.F = q.baseRule === '45' ? c.D - Rf : hR / tg - aim;
  c.hRoll = (c.F + aim) * tg; c.finalOK = c.F >= q.minFinal;
  c.baseAngleDeg = Math.atan2(c.D, c.F + Rf) * RAD;
  // the pieces, end to end
  c.seg = []; let x = q.xLiftoff, y = 0, at = 0, a = 0;
  const line = (len) => { const [ux, uy] = quarter(c, a); c.seg.push({ k: CIRCUIT_LEGS[a], leg: CIRCUIT_LEGS[a], to: CIRCUIT_LEGS[a], turn: false, a, x, y, len, s: at }); x += ux * len; y += uy * len; at += len; };
  const arc = (R) => {
    const [ux, uy] = quarter(c, a), [nx, ny] = quarter(c, a + 1), to = CIRCUIT_LEGS[a + 1], len = Math.PI / 2 * R;
    c.seg.push({ k: 'to-' + to, leg: a < 2 ? 'crosswind' : 'base', to, turn: true, a, x, y, R, len, s: at });
    x += (nx + ux) * R; y += (ny + uy) * R; at += len; a++;
  };
  line(xCw - q.xLiftoff); arc(Rc); line(c.D - Rc - Rd); arc(Rd); line(xCw + Rc - Rd + c.F + Rf - Rb); arc(Rb); line(c.D - Rb - Rf); arc(Rf); line(c.F + aim);
  c.len = at; c.sAbeam = c.seg[4].s + c.seg[4].x; c.sRoll = c.seg[8].s;
  c.g1 = (hP - c.hRoll) / (c.sRoll - c.sAbeam); c.descentDeg = Math.atan(c.g1) * RAD;
  // legs: length, the time at the leg's one speed (the research's), and the wind triangle of the straight part
  const legV = { upwind: 'climb', crosswind: 'climb', downwind: 'downwind', base: 'base', final: 'final' };
  c.legs = CIRCUIT_LEGS.map((k, j) => {
    const mine = c.seg.filter((g) => g.leg === k), g = c.seg[2 * j], h = (hOn(c, g, 0) + hOn(c, g, g.len)) / 2, V = T[legV[k]], w = legWind(c, g, 0, h, V);
    const time = (g) => { const n = g.turn ? 18 : 1; let t = 0; for (let i = 0; i < n; i++) { const l = (i + 0.5) / n * g.len; t += g.len / n / (legWind(c, g, l, hOn(c, g, l), V).gs * KT); } return t; };
    return { k, V: q.V[legV[k]], len: mine.reduce((m, g) => m + g.len, 0), t: mine.reduce((m, g) => m + time(g), 0), h, ...w };
  });
  c.timeS = c.legs.reduce((t, l) => t + l.t, 0);
  const wpAt = (k, i, l) => { const g = c.seg[i]; return { k, s: g.s + l, trk: trkOn(c, g, l), h: hOn(c, g, l), ...placeXY(c, xyOn(c, g, l)) }; };
  c.wp = [wpAt('liftoff', 0, 0), wpAt('crosswind_turn', 1, 0), wpAt('downwind_join', 4, 0), wpAt('abeam_threshold', 4, c.seg[4].x), wpAt('base_turn', 5, 0), wpAt('final_turn', 7, 0), wpAt('rollout', 8, 0), wpAt('aim', 8, c.seg[8].len)];
  return c;
}
// piece g at l metres from its start: position, true track, height, wind triangle
function xyOn(c, g, l) {
  const [ux, uy] = quarter(c, g.a);
  if (!g.turn) return [g.x + ux * l, g.y + uy * l];
  const [nx, ny] = quarter(c, g.a + 1), f = l / g.R, S = Math.sin(f) * g.R, C = (1 - Math.cos(f)) * g.R;
  return [g.x + ux * S + nx * C, g.y + uy * S + ny * C];
}
const trkOn = (c, g, l) => wrap360(c.E.hdg + c.s * (g.a * 90 + (g.turn ? l / g.R * RAD : 0)));
const placeXY = (c, [x, y]) => ({ x, y, n: c.E.thr[0] + x * c.E.u[0] + y * c.E.r[0], e: c.E.thr[1] + x * c.E.u[1] + y * c.E.r[1] });
function hOn(c, g, l) {
  if (g.a === 4) return clamp((c.aim - g.x - l) * c.tg, 0, c.hP);      // also before the roll-out point (a long final)
  const s = g.s + clamp(l, 0, g.len);
  return s < c.sAbeam ? Math.min(c.hP, s * c.grad) : c.hP - c.g1 * (s - c.sAbeam);
}
function legWind(c, g, l, h, V) {
  const w = c.windAt(h), trk = trkOn(c, g, l), { crab, gs } = windLeg(trk, V, w.fromDeg, w.kt), hdgTrue = wrap360(trk + crab);
  return { trk, crab, gs, hdgTrue, hdgMag: magHeading(hdgTrue) };
}
// the speed to fly on each piece, a key of V: a turn is flown at the speed its radius was drawn for, downwind changes to
// the abeam speed (and flaps) at the threshold
const PIECE_V = ['climb', 'climb', 'climb', 'downwind', 'downwind', 'abeam', 'base', 'base', 'final'];
const speedKey = (c, g, l) => (g.k === 'downwind' && g.s + l >= c.sAbeam ? 'abeam' : PIECE_V[c.seg.indexOf(g)]);
function targetOn(c, g, l) {
  const key = speedKey(c, g, l), h = hOn(c, g, l), V = c.T[key], w = legWind(c, g, clamp(l, 0, g.len), h, V), d = 1;
  const slope = (hOn(c, g, Math.min(l + d, g.len)) - hOn(c, g, Math.min(l + d, g.len) - d)) / d;
  return { leg: g.leg, turn: g.turn, h, hFt: h / FT, kias: c.V[key], flaps: c.flaps?.[key] ?? null, flapF: c.flapF?.[key] ?? null, ...w,
    bank: g.turn ? turnBank(w.gs, g.R, w.crab) : 0, vsFpm: slope * w.gs * KT / FT * 60 };
}
const segAt = (c, s) => c.seg.findLast((g) => g.s <= s && g.len > 0) || c.seg[0];
function circuitTarget(c, s) { const x = clamp(s, 0, c.len), g = segAt(c, x); return targetOn(c, g, x - g.s); }
function circuitPoints(c, step = 100) {
  const out = [];
  for (const g of c.seg) {
    if (!(g.len > 0)) continue;
    const n = Math.max(1, Math.ceil(g.len / (g.turn ? Math.min(step, g.R / 6) : step)));
    for (let i = 0; i <= n; i++) { if (i === 0 && out.length) continue; const l = g.len * i / n; out.push({ s: g.s + l, k: g.k, leg: g.leg, h: hOn(c, g, l), ...placeXY(c, xyOn(c, g, l)) }); }
  }
  return out;
}

// ── Where an aircraft is. Each piece is scored by the distance to it plus 5 m per degree between the tracks (ours): half a
// turn weighs 900 m, less than any downwind offset here, so an orbit on downwind stays on downwind. Flying on past the end
// of a leg costs a quarter of the distance (a late turn is still that leg) and before the roll-out point nothing at all
// (a long final). The piece of prev has 60 m in hand. ──
const LEG_AT = { perDeg: 5, late: 0.25, keep: 60, rollH: 15 };
function legAt(c, pos, trk = null, prev = null) {
  const dn = pos.n - c.E.thr[0], de = pos.e - c.E.thr[1], x = dn * c.E.u[0] + de * c.E.u[1], y = dn * c.E.r[0] + de * c.E.r[1];
  const err = (g, l) => (trk == null ? 0 : wrapPi((trk - trkOn(c, g, l)) * DEG) * RAD);
  let best = null;
  c.seg.forEach((g, i) => {
    if (!(g.len > 0)) return;
    const [ux, uy] = quarter(c, g.a), px = x - g.x, py = y - g.y; let l = px * ux + py * uy, late = 0, early = 0;
    if (g.turn) {     // the angle about the centre, or the nearer end outside the quarter turn
      const [nx, ny] = quarter(c, g.a + 1), f = Math.atan2(l, g.R - px * nx - py * ny), d = (m) => { const [ax, ay] = xyOn(c, g, m); return Math.hypot(x - ax, y - ay); };
      l = f >= 0 && f <= Math.PI / 2 ? f * g.R : d(0) < d(g.len) ? 0 : g.len;
    } else { late = Math.max(0, l - g.len); early = i === 8 ? 0 : Math.max(0, -l); }
    const [ax, ay] = xyOn(c, g, l), th = (trkOn(c, g, l) - c.E.hdg) * DEG, dev = (y - ay) * Math.cos(th) - (x - ax) * Math.sin(th);
    const off = g.turn ? Math.hypot(x - ax, y - ay) : Math.hypot(dev, late, early);
    let cost = g.turn ? off : Math.abs(dev) + (i === 8 ? 1 : LEG_AT.late) * late + early;
    cost += LEG_AT.perDeg * Math.abs(err(g, l)) - (prev && prev.i === i ? LEG_AT.keep : 0);
    if (i === 8 && prev && prev.i === 8 && pos.h != null && pos.h < LEG_AT.rollH && Math.abs(err(g, l)) < 45) cost = -Infinity;   // the landing roll
    if (!best || cost < best.cost) best = { cost, i, l, dev, off };
  });
  const g = c.seg[best.i], { l } = best, target = targetOn(c, g, l);
  return { i: best.i, k: g.k, leg: g.leg, to: g.to, turn: g.turn, s: g.s + clamp(l, 0, g.len), toGo: g.len - l, dev: best.dev, trkErr: err(g, clamp(l, 0, g.len)), off: best.off, near: best.off <= c.D / 3, target, dh: pos.h == null ? null : pos.h - target.h };
}
function turnCue(c, at, gs = at.target.gs) {
  const g = c.seg[at.i], eta = (m) => (gs > 0 ? m / (gs * KT) : Infinity);
  if (g.a === 4) return null;
  // a piece of no length (the crosswind leg of a fast type) is skipped: the next turn starts at once
  const n = g.turn ? g : c.seg.find((o) => o.turn && o.s >= g.s), out = c.seg.find((o) => !o.turn && o.a === n.a + 1), end = out.len > 0 ? out : c.seg[c.seg.indexOf(out) + 1];
  const T = targetOn(c, end, 0), m = at.toGo;
  const bank = Math.max(...[0, 0.25, 0.5, 0.75, 1].map((u) => targetOn(c, n, u * n.len).bank)), ab = g.k === 'downwind' ? c.sAbeam - g.s - (g.len - at.toGo) : -1;
  return { inTurn: g.turn, to: n.to, m, t: eta(m), bank, R: n.R, hdgMag: T.hdgMag, abeam: ab > 0 ? { m: ab, t: eta(ab) } : null };
}

// ── VTBD ──
// What the AIP says (© CAAT, numbers only; AD 2.17, 2.18, 2.20 item 4 and 2.22 item 8.6.2 note): the same text in the
// issues of 14 MAY, 9 JUL, 29 OCT, 26 NOV and 24 DEC 2026 and 21 JAN 2027 (read 2026-12-23). The circuit of 03R/21L lies
// east of the runway, joined at 45° in the middle of downwind; heightsFt are its joining heights and the Traffic Patterns
// heights by class. ENR 5.1 (24 DEC 2026): the southern part of the field and of every circuit lies under VT R1 (Bangkok
// city, ground to 3,000 ft, open to aircraft under ATC, as these are); the west circuits pass 3.1 NM outside VT R81.
// Measured for the seven types on four ends, off the runway line, over what stands within 600 m of the path: the 61 m
// mast of AD 2.10 by 183 m, its 50 m building under the turn onto final 21R by 90 m, mapped buildings by 99 m and the
// tallest of the generated city by 79 m; the towers stand at least 611 m from every path and the terminal hall 540 m
// (building, tower and terminal heights are the project's estimates, ค่าประมาณ).
const CIRCUIT_AIP = {
  joinDeg: 45, heightsFt: { jet: 1500, conventional: 1000, light: 800, helicopter: 500 },
  atz: { radiusNM: 5, topFt: 2000, cls: 'C' }, freq: { twr: 118.1, gnd: [121.9, 122.5], del: 127.7, atisArr: 126.4, atisDep: 118.55 },
};
// The heights flown: light aircraft 800 ft; a turboprop trainer read as the AIP's "conventional" 1,000 ft is our reading
// (ค่าประมาณ). Every circuit is made up: no source shows a civil school flying circuits here (02-thai-schools.md §02.4.2).
const VTBD_CIRCUITS = [
  { id: 'east', ends: ['21L', '03R'], side: 'E', name: 'วงจรฝึก 21L/03R', tag: 'สถานการณ์สมมติ', src: 'AIP Thailand AD 2 VTBD, AD 2.20 ข้อ 4.2 และ AD 2.22 ข้อ 8.6.2',
    reason: 'AIP ให้วงจรของ 03R/21L อยู่ทางตะวันออกของทางวิ่ง เครื่องเล็กบินที่ 800 ft แต่ไม่พบหลักฐานว่าโรงเรียนการบินใช้ดอนเมืองฝึกวงจร' },
  { id: 'west', ends: ['03L', '21R'], side: 'W', name: 'วงจรฝึก 03L/21R', tag: 'สถานการณ์สมมติ', src: 'AIP Thailand AD 2 VTBD, AD 2.20 ข้อ 4.2 และ AD 2.22 ข้อ 8.6.2',
    reason: 'AIP ไม่ได้กำหนดด้านของวงจรสำหรับ 03L/21R ซิมวางไว้ทางตะวันตกเพื่อไม่ให้ทับวงจรของ 03R/21L ความสูงตามชนิดเครื่องใน AIP' },
];
const CIRCUIT_NONE = 'วงจรฝึกมีเฉพาะเครื่องฝึกและเครื่องเล็ก แบบนี้ให้ฝึกจากแนวร่อนตรง';
// Leg speeds (KIAS), rate of climb (fpm) and flap detents of §09.1.3, for what the cards do not hold: the final speed is
// the card's Vapp. cls picks the height and the lift-off point. est: the legs with no school or manual figure are
// estimates (ค่าประมาณ, §09.1.5); the c172s ones come from two published school SOPs [LO17][LO18] and the POH [LC1].
// test/circuit.test.mjs holds the table to params-light.json. The trainer's TO is flap position 0.5 (no such detent).
const CIRCUIT_TYPES = {
  trainer: { cls: 'turboprop', V: { climb: 136, downwind: 140, abeam: 120, base: 110 }, roc: 4000, flaps: { abeam: 'TO', base: 'LDG', final: 'LDG' }, est: true },
  c172s: { cls: 'piston', V: { climb: 74, downwind: 90, abeam: 85, base: 75 }, roc: 730, flaps: { abeam: '10', base: '20', final: '30' }, est: false },
  c172r: { cls: 'piston', V: { climb: 79, downwind: 90, abeam: 80, base: 70 }, roc: 720, flaps: { abeam: '10', base: '20', final: '30' }, est: true },
  da42ng: { cls: 'piston', V: { climb: 90, downwind: 110, abeam: 100, base: 95 }, roc: 1180, flaps: { abeam: 'APP', base: 'APP', final: 'LDG' }, est: true },
  da42_tae125: { cls: 'piston', V: { climb: 77, downwind: 105, abeam: 95, base: 90 }, roc: 1100, flaps: { abeam: 'APP', base: 'APP', final: 'LDG' }, est: true },
  da40d: { cls: 'piston', V: { climb: 62, downwind: 90, abeam: 78, base: 76 }, roc: 550, flaps: { abeam: 'T/O', base: 'T/O', final: 'LDG' }, est: true },
  da40_180: { cls: 'piston', V: { climb: 62, downwind: 95, abeam: 80, base: 75 }, roc: 780, flaps: { abeam: 'T/O', base: 'T/O', final: 'LDG' }, est: true },
};
const CIRCUIT_CLASS = { piston: { hP_ft: CIRCUIT_AIP.heightsFt.light, xLiftoff: 400 }, turboprop: { hP_ft: CIRCUIT_AIP.heightsFt.conventional, xLiftoff: 700 } };   // xLiftoff ค่าประมาณ
// AC.flaps of a detent of the card: its lift increment over the landing detent's, as acFromCard places the KIAS rows
function circuitFlap(card, name) {
  const D = card.aero.flaps.detents.v, full = D.reduce((a, d) => (d.flap_deg > a.flap_deg ? d : a)), d = D.find((o) => String(o.name) === String(name));
  return d ? (full.dCL0 > 0 ? d.dCL0 / full.dCL0 : d.flap_deg / full.flap_deg) : 0.5;
}
// The air an Aircraft flies in, for circuitFor: the mean wind by height, and TAS from KIAS through the card's IAS–CAS
// table at the leg's flaps and the density at the height (CAS taken as EAS, as air.ias)
function circuitAir(ac, card, typeId) {
  const T = CIRCUIT_TYPES[typeId], flapF = {};
  for (const [k, d] of Object.entries(T ? T.flaps : {})) flapF[k] = circuitFlap(card, d);
  return { wind: circuitWind(ac.wind), flapF, tas: (kias, h, key) => iasToCas(AC.kias, flapF[key] ?? 0, kias) * Math.sqrt(RHO0 / ac.atm(h).rho) };
}
function circuitFor(endId, typeId, { vapp = speedsKias().Vapp, ...opt } = {}) {
  const def = VTBD_CIRCUITS.find((d) => d.ends.includes(endId)), T = Object.hasOwn(CIRCUIT_TYPES, typeId) ? CIRCUIT_TYPES[typeId] : null;
  if (!def || !T) return null;
  const end = RWY_END[endId], side = (end.r[1] > 0) === (def.side === 'E') ? 'R' : 'L';
  const c = makeCircuit({ end, side, ...CIRCUIT_CLASS[T.cls], V: { ...T.V, final: vapp }, roc_fpm: T.roc, flaps: T.flaps, ...opt });
  c.def = def; c.type = typeId; c.est = T.est;
  return c;
}
