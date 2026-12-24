// ───────────────────────── Traffic circuits: geometry, wind, timing and the VTBD circuits (pure) ─────────────────────────
// A Flight with the option circuit: { type, card } flies one (CircuitRun, at the end); the setup, the HUD and the debrief of
// 90-app.js draw that same circuit.
// Research round 2 task item 17 (R2-17): docs/research/02-light-aircraft/09-procedures.md §09.1, §09.2 and §09.8, ported
// from our own scripts/lo_lib.mjs; test/circuit.test.mjs holds the T-LO rows. Source codes as in that topic: [LO1] FAA AIM
// 4-3-3, [LO2] FAA AC 90-66C, [LO3] [LO4] Airplane Flying Handbook ch. 8 and 9, [LO39] AIP Thailand AD 2 VTBD.
//
// The circuit is a rectangle with rounded corners, a line over the ground: upwind, crosswind, downwind, base, final and the
// four 90° turns between them. The line stays where it is during a flight, but its turns and offset are drawn for the
// flight's wind and TAS: the trainer's downwind stands 1,931 m out in still air at TAS = KIAS, 2,101 m with the air of the
// calm scenario and 2,689 m in the 15 kt crosswind on 21R. So draw, score and brief one and the same circuit, made with the
// flight's circuitAir. Runway frame: x m along the landing direction from the landing threshold, y m to the right of it, h m
// above the runway. Placed on a runway end it also has n, e (NED m from the ARP). s = m along the path from lift-off. Speeds
// in kt (V as the pilot reads them, KIAS), angles in degrees, tracks and headings true unless the name says Mag.
//
//   circuitFor(endId, typeId, opt) → a circuit of VTBD_CIRCUITS for a type of CIRCUIT_TYPES, or null (an airliner: show
//       CIRCUIT_NONE). The type's card must be the one in AC: the final speed is speedsKias().Vapp, and one that does not
//       fit the type's base speed throws a RangeError (explore keeps the trainer in AC); opt.vapp replaces it, opt.add (kt,
//       a flight's gust additive, appr.Keep) goes on top. opt also takes any parameter of makeCircuit; { ...circuitAir(ac, card, typeId) } gives the wind by
//       height and the TAS of an Aircraft, without it the air is still and TAS = KIAS (the research's tables). The circuit
//       also has def (its row of VTBD_CIRCUITS), type, hNote (Thai, where its height comes from) and est (leg speeds
//       ค่าประมาณ): the brief prints def.tag, def.reason and hNote.
//   circuitRefused(typeId, { imc, air }) → why the type flies no circuit in a weather (Thai, for the scene cards), or null: an
//       airliner; IMC; a wind that asks for more than maxCrabDeg of crab somewhere round it. air: its circuitAir
//   makeCircuit(p) → a circuit c. p: end (an RWY_END entry) or L and aim (m), side 'L'|'R', hP_ft, V { climb, downwind,
//       abeam, base, final } KIAS, roc_fpm; optional CIRCUIT_RULES, climbBankDeg (less bank up to the turn
//       onto downwind), xLiftoff, D, wind, tas(kias, h, key), flaps, flapF.
//       wind: null, { fromDeg, kt } or a function of the height (m) that returns one (circuitWind(Wind) makes it).
//     c.side, c.D (downwind offset m), c.widened, c.F (roll-out to threshold m), c.hP, c.hRoll (m), c.len, c.timeS,
//       c.descentDeg, c.baseAngleDeg, c.finalOK, c.R and c.bank (radius m and still-air bank of the turn onto each leg)
//       c.maxBank and c.climbBank (the most bank asked for; the second up to the turn onto downwind)
//     c.legs[]  the five legs, a turn counted with the leg the research counts it with (crosswind and base have both
//       their turns): { k, V, len, t s, trk, hdgTrue, hdgMag, crab, gs, h } (trk … gs: the straight part, h its mean height)
//     c.seg[]   the nine pieces in order: { k, leg, to, turn, s, len, … }, k = 'upwind', 'to-crosswind', 'crosswind', …
//     c.sStart  abeam the middle of the runway, where a flight starts and the AIP joins the circuit; c.sAbeam, c.sRoll
//     c.wp[]    liftoff, crosswind_turn, downwind_join (end of the turn), abeam_threshold, base_turn, final_turn, rollout,
//       aim: { k, s, x, y, h, n, e, trk }
//   circuitTarget(c, s) → what the pilot should show there: { leg, turn, h, hFt, kias, flaps, flapF, trk, hdgTrue, hdgMag,
//       crab, gs, bank, vsFpm } (flaps null = up; flapF, for AC.flaps, only with circuitAir; bank: the one that holds the
//       turn in this wind, 0 on a straight leg)
//   legAt(c, pos, trk, prev, how) → where an aircraft at pos { n, e, h } on ground track trk (° true, null if unknown) is:
//       { i, k, leg, to, turn, s, toGo, dx, dev, trkErr, off, near, target, dh }. dev m right of the leg's track as drawn
//       (left −), trkErr ° right of it, dh m above the target, toGo m to the end of the piece (negative: flown past it, a
//       late turn). prev = the last result: it keeps the leg from flickering at a corner and keeps a landing roll on final;
//       without it a roll past the aim point reads as upwind. Crosswind and base are where the pilot turned, early or late:
//       k, toGo and the cue follow it, dx is how far along the landing direction that is from the leg as drawn, m, off the
//       distance from the path moved so (near false over D/3), and the target height on base the one that meets the 3°
//       final. how { from, to }: only the pieces with these numbers, 0 upwind … 8 final; { join: true }: an approach is
//       joined only where one is left to fly (LEG_AT.join); { hold: true } keeps final at any height.
//   turnCue(c, at, gs) → the next turn for at = legAt(…): { inTurn: false, to, m, t, bank, R, hdgMag, abeam } (m and t s
//       to its start, negative when late; hdgMag to roll out on; abeam { m, t } while the threshold is still ahead on
//       downwind, else null); in a turn { inTurn: true, … } counts to the roll-out; null on final. gs kt, default target.
//   circuitPoints(c, step) → points along the path for a map: { s, k, leg, x, y, h, n, e }
//   circuitMap(c, w, h, pad) → that map as an SVG path in a box of w × h, landing direction to the right: { d, rwy, at(pos), up }
//   circuitBrief(c) → the Thai text of the setup pane: { title, tag, rows, notes }
//   new CircuitRun(c, ac) → where one flight is on it and what to do there (below)
//   windLeg(trk, V, fromDeg, kt) → { crab, gs, cross, head }: crab + = nose right of the track, cross + = from the right
//   turnRadius(V, bank) m · turnBank(gs, R, crab) ° · downwindOffset(V, bank) m · pathSink(gs, deg) fpm (+ down)

const STATUTE_MILE = 1609.344;
const CIRCUIT_LEGS = ['upwind', 'crosswind', 'downwind', 'base', 'final'];
// The rules of §09.1.1 and §09.1.2. From the sources: crosswind turn beyond the runway end and within 300 ft of the
// circuit height [LO1][LO2], descent from abeam the threshold [LO1][LO3], final 3° [LO4] (every PAPI of VTBD) and at least
// ¼ mile [LO1]. Estimates (ค่าประมาณ): 25° in the circuit and 20° onto final ("medium bank" [LO3]), the 400 ft roll-out
// (the 300 ft gate + 100 ft), 200 m of straight base, lift-off 400 m, and maxBankDeg: in wind a turn is made wider until
// the ground path needs no more than 30°, and maxCrabDeg, over which no circuit is drawn: up to 45° the robot pilot of the
// tests, in the turbulence of a weather state, keeps within 45 m and 55 ft of the path of every type; at 48° it lost the path
// of the c172r by 250 m, with 14 s of stall horn, and towards 90° the ground speed of a leg goes to nothing. baseRule 'gate' puts base where the 3° final starts at rolloutFt; '45' is the
// handbook's rule of thumb, which on a 3° final rolls out under the 300 ft gate (T-LO-06).
const CIRCUIT_RULES = { bankDeg: 25, finalBankDeg: 20, maxBankDeg: 30, maxCrabDeg: 45, gpDeg: 3, rolloutFt: 400, baseRule: 'gate', turnWithinFt: 300, minFinal: 0.25 * STATUTE_MILE, minBase: 200 };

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
// the mean wind of a Wind (20-flight.js) by height: 10 kt at 10 m is 16 kt at 800 ft by the log law. The direction is read
// here, once: a wind that wanders (wxWindVar) leaves the circuit, its headings and its banks those of the mean direction, as
// the brief prints them, and the cue of the HUD (CircuitRun.guide), which works from the ground track, makes up the difference
const circuitWind = (W) => { const { fromDeg } = W; return (h) => ({ fromDeg, kt: W.speedAt(h) / KT }); };
// The TAS of the legs (kt, each at its mean height) and the most crab (°) the wind can ask for on any of them: its whole
// speed across the track, which the four turns see to within a few degrees from wherever it blows
function legAir({ V, hP_ft, rolloutFt, tas, windAt }) {
  const hP = hP_ft * FT, hR = rolloutFt * FT, H = { climb: hP, downwind: hP, abeam: hP, base: (hP + hR) / 2, final: hR / 2 }, T = {};
  let crab = 0; for (const k in H) { T[k] = tas(V[k], H[k], k); crab = Math.max(crab, Math.asin(Math.min(1, windAt(H[k]).kt / T[k])) * RAD); }
  return { T, crab };
}

// ── The path. A quarter turn a gives the direction (cos, s·sin) in (x, y); s = +1 for a right-hand circuit. ──
const C4 = [1, 0, -1, 0];
const quarter = (c, a) => [C4[a & 3], c.s * C4[(a + 3) & 3]];
function makeCircuit(p) {
  const q = { ...CIRCUIT_RULES, climbBankDeg: Infinity, xLiftoff: 400, wind: null, tas: (kias) => kias, flaps: null, flapF: null, ...p };
  const E = q.end || { thr: [0, 0], u: [1, 0], r: [0, 1], hdg: 0 }, L = q.L ?? E.lda, aim = q.aim ?? E.aim;
  for (const k of ['climb', 'downwind', 'abeam', 'base', 'final']) if (!(q.V && q.V[k] > 0)) throw new RangeError(`circuit: V.${k} ${q.V && q.V[k]}`);
  if (!(L > 0 && aim >= 0 && q.hP_ft > 0 && q.roc_fpm > 0 && (q.side === 'L' || q.side === 'R'))) throw new RangeError(`circuit: L ${L}, aim ${aim}, hP_ft ${q.hP_ft}, roc_fpm ${q.roc_fpm}, side ${q.side}`);
  const s = q.side === 'R' ? 1 : -1, hP = q.hP_ft * FT, tg = Math.tan(q.gpDeg * DEG), hR = q.rolloutFt * FT;
  const windAt = typeof q.wind === 'function' ? q.wind : () => q.wind || { fromDeg: 0, kt: 0 };
  const { T, crab } = legAir({ ...q, windAt });
  if (crab > q.maxCrabDeg) throw new RangeError(`circuit: the wind (${windAt(hP).kt.toFixed(0)} kt at ${q.hP_ft} ft) asks for ${crab.toFixed(0)}° of crab, over ${q.maxCrabDeg}°`);
  const c = { s, side: q.side, end: q.end || null, E, V: q.V, T, windAt, flaps: q.flaps, flapF: q.flapF, hP, aim, tg, xLiftoff: q.xLiftoff, L, maxBank: q.maxBankDeg, climbBank: Math.min(q.maxBankDeg, q.climbBankDeg) };
  // the radius of the turn that starts on quarter a: the design bank in still air, wider where the wind would ask for
  // more than maxBankDeg. need = that lower limit.
  const radius = (V, bank, a, h, most = q.maxBankDeg) => {
    const w = windAt(h); let need = 0;
    for (let i = 0; i <= 9; i++) { const l = windLeg(E.hdg + s * (a * 90 + i * 10), V, w.fromDeg, w.kt); need = Math.max(need, turnRadius(l.gs, most) / Math.cos(l.crab * DEG)); }
    return { need, R: Math.max(turnRadius(V, bank), need) };
  };
  const cw = radius(T.climb, Math.min(q.bankDeg, q.climbBankDeg), 0, hP, c.climbBank), dw = radius(T.downwind, q.bankDeg, 1, hP), bs = radius(T.abeam, q.bankDeg, 2, hP), fn = radius(T.base, q.finalBankDeg, 3, (hP + hR) / 2);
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
  c.len = at; c.sAbeam = c.seg[4].s + c.seg[4].x; c.sRoll = c.seg[8].s; c.sStart = clamp(c.sAbeam - L / 2, c.seg[4].s, c.sAbeam);
  c.g1 = (hP - c.hRoll) / (c.sRoll - c.sAbeam); c.descentDeg = Math.atan(c.g1) * RAD;
  // legs: length, the time at the leg's one speed (the research's), and the wind triangle of the straight part
  const legV = { upwind: 'climb', crosswind: 'climb', downwind: 'downwind', base: 'base', final: 'final' };
  c.legs = CIRCUIT_LEGS.map((k, j) => {
    const mine = c.seg.filter((g) => g.leg === k), g = c.seg[2 * j], h = (hOn(c, g, 0) + hOn(c, g, g.len)) / 2, V = T[legV[k]], w = legWind(c, g, 0, h, V);
    const time = (g) => { const n = 18; let t = 0; for (let i = 0; i < n; i++) { const l = (i + 0.5) / n * g.len; t += g.len / n / (legWind(c, g, l, hOn(c, g, l), V).gs * KT); } return t; };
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
// the most bank asked for on piece i: a type may want less in its climb, up to the turn onto downwind
const bankLimit = (c, i) => (i < 3 ? c.climbBank : c.maxBank);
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
// turn weighs 900 m, less than any downwind offset here, so an orbit away from the field stays on downwind. Flying on past
// the end of a leg costs a quarter of the distance, at most 300 m (a late turn is still that leg), and before the roll-out
// point nothing at all (a long final). Crosswind and base are where the pilot turns: these legs and the turns at their ends
// move with the aircraft, farther out (a quarter of the distance, at most 300 m) or closer in (half of it) than drawn, all
// the way from 120 m on and not at all under 30 m, so that a small error is flown back to the line. The piece of prev has
// 60 m in hand. join, for a flight on downwind: a turn toward the field is base only while it leaves the
// ¼ mile of final of [LO1] and a descent of 5° at most to the aim point, and final without a base leg starts within 200 m of
// the centre line and 30° of its track, with the same left or already under half the circuit height; so an orbit toward the
// field beside the runway stays on downwind, and so does a turn too close in to land from. ──
const LEG_AT = { perDeg: 5, late: 0.25, lateMax: 300, short: 0.5, keep: 60, own: [30, 120], rollH: 15, join: { dev: 200, trk: 30, deg: 5 } };
function legAt(c, pos, trk = null, prev = null, { from = 0, to = 8, hold = false, join = false } = {}) {
  const dn = pos.n - c.E.thr[0], de = pos.e - c.E.thr[1], x = dn * c.E.u[0] + de * c.E.u[1], y = dn * c.E.r[0] + de * c.E.r[1];
  const err = (g, l) => (trk == null ? 0 : wrapPi((trk - trkOn(c, g, l)) * DEG) * RAD), slow = (m) => Math.min(LEG_AT.late * m, LEG_AT.lateMax);
  const fresh = join && !(prev && prev.i > 4), down = (left) => pos.h == null || pos.h <= left * Math.tan(LEG_AT.join.deg * DEG);     // not on an approach yet
  let best = null;
  c.seg.forEach((g, i) => {
    if (!(g.len > 0) || i < from || i > to) return;
    if (i === 8 && fresh && !(Math.abs(y) <= LEG_AT.join.dev && Math.abs(err(g, 0)) <= LEG_AT.join.trk && ((x <= -CIRCUIT_RULES.minFinal && down(c.aim - x)) || pos.h < c.hP / 2))) return;
    const [ux, uy] = quarter(c, g.a), py = y - g.y, own = (m) => m * smoothstep(...LEG_AT.own, Math.abs(m)), moved = [0];
    if (g.leg === 'base' || g.leg === 'crosswind') {     // how much farther out (+) than the piece as drawn has it at this distance from the centre line
      const sg = g.leg === 'base' ? -1 : 1, f = clamp(sg * (c.s * y - Math.abs(g.y)) / g.R, 0, 1), m = g.turn ? (g.a & 1 ? Math.asin(f) : Math.acos(1 - f)) * g.R : py * uy;
      const far = sg * (x - xyOn(c, g, m)[0]);
      if (g.leg === 'base' && fresh && (c.F + far < CIRCUIT_RULES.minFinal || !down(c.len - g.s - m + far))) return;
      if (g.turn) moved.push(sg * own(far)); else moved[0] = sg * own(far);     // a turn: that far out, or as drawn
    }
    for (let dx of moved) {
      const px = x - dx - g.x, out = g.leg === 'base' ? -dx : dx; let l = px * ux + py * uy, late = 0, early = 0;
      if (g.turn) {     // the angle about the centre, or the nearer end outside the quarter turn
        const [nx, ny] = quarter(c, g.a + 1), f = Math.atan2(l, g.R - px * nx - py * ny), d = (m) => { const [ax, ay] = xyOn(c, g, m); return Math.hypot(x - dx - ax, y - ay); };
        l = f >= 0 && f <= Math.PI / 2 ? f * g.R : d(0) < d(g.len) ? 0 : g.len;
      } else { late = Math.max(0, l - g.len); early = i === 8 ? 0 : Math.max(0, -l); }
      if (i === 0) dx = own(late); else if (i === 4) dx = -own(late);     // the turn comes that much farther out
      const [ax, ay] = xyOn(c, g, l), th = (trkOn(c, g, l) - c.E.hdg) * DEG, across = (m) => (y - ay) * Math.cos(th) - (x - m - ax) * Math.sin(th);
      const off = g.turn ? Math.hypot(x - dx - ax, y - ay) : Math.abs(across(dx));
      let cost = off + (out > 0 ? slow(out) : -LEG_AT.short * out) + (i === 8 ? late : slow(late)) + early + LEG_AT.perDeg * Math.abs(err(g, l)) - (prev && prev.i === i ? LEG_AT.keep : 0);
      if (i === 8 && prev && prev.i === 8 && (hold || (pos.h != null && pos.h < LEG_AT.rollH)) && Math.abs(err(g, l)) < 45) cost = -Infinity;   // the landing roll
      if (!best || cost < best.cost) best = { cost, i, l, dev: across(0), off, dx };
    }
  });
  const g = c.seg[best.i], { l, dx } = best, target = targetOn(c, g, l);
  if (g.leg === 'base' && dx) { target.h = clamp(target.h - dx * c.tg, 0, c.hP); target.hFt = target.h / FT; }     // where the 3° final starts higher, or lower
  return { i: best.i, k: g.k, leg: g.leg, to: g.to, turn: g.turn, s: g.s + clamp(l, 0, g.len), toGo: g.len - l, dx, dev: best.dev, trkErr: err(g, clamp(l, 0, g.len)), off: best.off, near: best.off <= c.D / 3, target, dh: pos.h == null ? null : pos.h - target.h };
}
function turnCue(c, at, gs = at.target.gs) {
  const g = c.seg[at.i], eta = (m) => (gs > 0 ? m / (gs * KT) : Infinity);
  if (g.a === 4) return null;
  // a piece of no length (the crosswind leg of a fast type) is skipped: the next turn starts at once
  const n = g.turn ? g : c.seg.find((o) => o.turn && o.s >= g.s), out = c.seg.find((o) => !o.turn && o.a === n.a + 1), end = out.len > 0 ? out : c.seg[c.seg.indexOf(out) + 1];
  const T = targetOn(c, end, 0), m = at.toGo;
  const bank = n.most ??= Math.max(...[0, 0.25, 0.5, 0.75, 1].map((u) => targetOn(c, n, u * n.len).bank)), ab = g.k === 'downwind' ? c.sAbeam - g.s - (g.len - at.toGo) : -1;
  return { inTurn: g.turn, to: n.to, m, t: eta(m), bank, R: n.R, hdgMag: T.hdgMag, abeam: ab > 0 ? { m: ab, t: eta(ab) } : null };
}

// ── VTBD ──
// What the AIP says (© CAAT, numbers only; AD 2.17, 2.18, 2.20 item 4 and 2.22 item 8.6.2 note): the same text in the
// issues of 14 MAY, 9 JUL, 29 OCT, 26 NOV and 24 DEC 2026 and 21 JAN 2027 (read 2026-12-23). The circuit of 03R/21L lies
// east of the runway, joined at 45° in the middle of downwind; heightsFt are its joining heights and the Traffic Patterns
// heights by class of the 8.6.2 note. The figure "Illustration of Traffic Pattern" under that note draws both circuits, that
// of 03L/21R west of the runway, also joined at 45° in the middle of downwind (looked at in the issues of 29 OCT 2026 to
// 21 JAN 2027; the research, §09.2.1, read only the text and says the AIP has no circuit for 03L/21R).
// ENR 5.1 (24 DEC 2026): the southern part of the field and of every circuit lies under VT R1 (Bangkok city, ground to
// 3,000 ft, open to aircraft under ATC, as these are); the west circuits pass 3.1 NM outside VT R81 in still air and 2.65 NM
// in the wind scenarios of the page.
// Measured for the seven types on four ends, in still air and in the four wind scenarios, off the runway line, over what
// stands within 600 m of the path: the 61 m mast of AD 2.10 by 183 m, its 70 m mast by 131 m (only under the trainer's
// circuit of 03L, wider in the air of a flight), its 50 m building under the turn onto final 21R by 89 m, mapped buildings
// by 99 m and the tallest of the generated city by 79 m; the towers stand at least 611 m from every path and the terminal
// hall 540 m (building, tower and terminal heights are the project's estimates, ค่าประมาณ). In the wind of a weather state,
// up to 40 kt from any side, the circuits grow (the trainer's downwind to 4.1 km in the default air) and still clear all of
// it by 79 m or more and VT R81 by 1.4 NM.
const CIRCUIT_AIP = {
  joinDeg: 45, heightsFt: { jet: 1500, conventional: 1000, light: 800, helicopter: 500 },
  atz: { radiusNM: 5, topFt: 2000, cls: 'C' }, freq: { twr: 118.1, gnd: [121.9, 122.5], del: 127.7, atisArr: 126.4, atisDep: 118.55 },
};
// Every circuit is made up: no source shows a civil school flying circuits here (02-thai-schools.md §02.4.2).
const VTBD_CIRCUITS = [
  { id: 'east', ends: ['21L', '03R'], side: 'E', name: 'วงจรฝึก 21L/03R', tag: 'สถานการณ์สมมติ', src: 'AIP Thailand AD 2 VTBD, AD 2.20 ข้อ 4.2 และ AD 2.22 ข้อ 8.6.2',
    reason: 'AIP ให้วงจรของ 03R/21L อยู่ทางตะวันออกของทางวิ่ง แต่ไม่พบหลักฐานว่าโรงเรียนการบินใช้ดอนเมืองฝึกวงจร' },
  { id: 'west', ends: ['03L', '21R'], side: 'W', name: 'วงจรฝึก 03L/21R', tag: 'สถานการณ์สมมติ', src: 'AIP Thailand AD 2 VTBD, AD 2.22 ข้อ 8.6.2 (ภาพ Traffic Pattern)',
    reason: 'ภาพ Traffic Pattern ใน AIP วาดวงจรของ 03L/21R ไว้ทางตะวันตกของทางวิ่ง แต่ไม่พบหลักฐานว่าโรงเรียนการบินใช้ดอนเมืองฝึกวงจร' },
];
const CIRCUIT_NONE = 'วงจรฝึกมีเฉพาะเครื่องฝึกและเครื่องเล็ก แบบนี้ให้ฝึกจากแนวร่อนตรง';
// the limits of WeatherState.imc (wxMake, 19-weather.js): no VFR flight in the control zone under them without a clearance
const CIRCUIT_IMC = 'อากาศตอนนี้เป็น IMC วงจรบินแบบ VFR ต้องมีทัศนวิสัย 5 กม. และเพดานเมฆ 1,500 ft ขึ้นไป (ICAO Annex 2 ข้อ 4.2 · AIP ENR 1.2) เว้นแต่ ATC อนุญาตเป็น special VFR ซึ่งซิมนี้ไม่มีให้ฝึก';
// Leg speeds (KIAS), rate of climb (fpm) and flap detents of §09.1.3, for what the cards do not hold: the final speed is
// the card's Vapp. cls picks the height and the lift-off point. est: the legs with no school or manual figure are
// estimates (ค่าประมาณ, §09.1.5); the c172s ones come from two published school SOPs [LO17][LO18] and the POH [LC1].
// test/circuit.test.mjs holds the table to params-light.json. The trainer's TO is flap position 0.5 (its card's T/O detent, plan G3). The
// 62 KIAS of the two DA40s is their climb speed with flaps T/O (the note of speeds.VY_kt): with flaps up a steady
// crosswind turn of 25° would set off the stall warning. At T/O a steady turn has it from 28° (da40_180) or 29° of bank (da40d), but rolling in and
// levelling off at the circuit height take the rest: at 25°, on speed, it sounded for 5 to 7 s after a go-around. So their
// climb and the turn onto crosswind keep to 20° (climbBankDeg, ค่าประมาณ) and the other turns to 25° in any wind.
const CIRCUIT_TYPES = {
  trainer: { cls: 'turboprop', V: { climb: 136, downwind: 140, abeam: 120, base: 110 }, roc: 4000, flaps: { abeam: 'TO', base: 'LDG', final: 'LDG' }, est: true },
  c172s: { cls: 'piston', V: { climb: 74, downwind: 90, abeam: 85, base: 75 }, roc: 730, flaps: { abeam: '10', base: '20', final: '30' }, est: false },
  c172r: { cls: 'piston', V: { climb: 79, downwind: 90, abeam: 80, base: 70 }, roc: 720, flaps: { abeam: '10', base: '20', final: '30' }, est: true },
  da42ng: { cls: 'piston', V: { climb: 90, downwind: 110, abeam: 100, base: 95 }, roc: 1180, flaps: { abeam: 'APP', base: 'APP', final: 'LDG' }, est: true },
  da42_tae125: { cls: 'piston', V: { climb: 77, downwind: 105, abeam: 95, base: 90 }, roc: 1100, flaps: { abeam: 'APP', base: 'APP', final: 'LDG' }, est: true },
  da40d: { cls: 'piston', V: { climb: 62, downwind: 90, abeam: 78, base: 76 }, roc: 550, flaps: { climb: 'T/O', abeam: 'T/O', base: 'T/O', final: 'LDG' }, maxBankDeg: 25, climbBankDeg: 20, est: true },
  da40_180: { cls: 'piston', V: { climb: 62, downwind: 95, abeam: 80, base: 75 }, roc: 780, flaps: { climb: 'T/O', abeam: 'T/O', base: 'T/O', final: 'LDG' }, maxBankDeg: 25, climbBankDeg: 20, est: true },
};
// The height flown by class, from the AIP; hNote says so in Thai. xLiftoff m (ค่าประมาณ)
const CIRCUIT_CLASS = {
  piston: { hP_ft: CIRCUIT_AIP.heightsFt.light, xLiftoff: 400, hNote: 'ความสูงวงจร 800 ft ตามที่ AIP กำหนดสำหรับเครื่องเล็ก (light aircraft)' },
  turboprop: { hP_ft: CIRCUIT_AIP.heightsFt.conventional, xLiftoff: 700, hNote: 'ความสูงวงจร 1,000 ft (ค่าประมาณ: ซิมจัดเครื่องฝึกเทอร์โบพร็อปเป็น conventional aircraft ของ AIP)' },
};
// AC.flaps of a detent of the card: its lift increment over the landing detent's, as acFromCard places the KIAS rows
function circuitFlap(card, name) {
  const D = card.aero.flaps.detents.v, full = D.reduce((a, d) => (d.flap_deg > a.flap_deg ? d : a)), d = D.find((o) => String(o.name) === String(name));
  return d ? (full.dCL0 > 0 ? d.dCL0 / full.dCL0 : d.flap_deg / full.flap_deg) : 0.5;
}
// The air an Aircraft flies in, for circuitFor: the mean wind by height, and TAS from KIAS through the card's IAS–CAS
// table at the leg's flaps and the density at the height (CAS taken as EAS, as air.ias)
function circuitAir(ac, card, typeId) {
  const T = CIRCUIT_TYPES[typeId], flapF = { climb: 0, downwind: 0, abeam: 0, base: 0, final: 0 };
  for (const [k, d] of Object.entries(T ? T.flaps : {})) flapF[k] = circuitFlap(card, d);
  return { wind: circuitWind(ac.wind), flapF, tas: (kias, h, key) => iasToCas(AC.kias, flapF[key], kias) * Math.sqrt(RHO0 / ac.atm(h).rho) };
}
const circuitType = (id) => (Object.hasOwn(CIRCUIT_TYPES, id) ? CIRCUIT_TYPES[id] : null);
function circuitRefused(typeId, { imc = false, air = null } = {}) {
  const T = circuitType(typeId);
  if (!T || imc) return T ? CIRCUIT_IMC : CIRCUIT_NONE;
  const { hP_ft } = CIRCUIT_CLASS[T.cls], Q = CIRCUIT_RULES;
  if (!air || legAir({ V: { ...T.V, final: speedsKias().Vapp }, hP_ft, rolloutFt: Q.rolloutFt, tas: air.tas, windAt: air.wind }).crab <= Q.maxCrabDeg) return null;
  return `ลมแรงเกินไปสำหรับวงจรของแบบนี้: ราว ${Math.round(air.wind(hP_ft * FT).kt)} kt ที่ความสูงวงจร ต้องหันหัวแก้ลมเกิน ${Q.maxCrabDeg}° (ค่าประมาณ)`;
}
function circuitFor(endId, typeId, { vapp = null, add = 0, ...opt } = {}) {
  const def = VTBD_CIRCUITS.find((d) => d.ends.includes(endId)), T = circuitType(typeId);
  if (!def || !T) return null;
  const end = RWY_END[endId], side = (end.r[1] > 0) === (def.side === 'E') ? 'R' : 'L', final = vapp ?? speedsKias().Vapp;
  // another type's card in AC: base is flown 5 to 15 kt over the final speed of its own type (§09.1.5)
  if (vapp == null && !(final < T.V.base && final > T.V.base - 20)) throw new RangeError(`circuit: Vapp ${final} kt of the card in AC does not fit ${typeId} (base ${T.V.base} kt)`);
  const { hNote, ...cls } = CIRCUIT_CLASS[T.cls];
  const c = makeCircuit({ end, side, ...cls, V: { ...T.V, final: final + add }, roc_fpm: T.roc, flaps: T.flaps, maxBankDeg: T.maxBankDeg ?? CIRCUIT_RULES.maxBankDeg, climbBankDeg: T.climbBankDeg ?? Infinity, ...opt });
  return Object.assign(c, { def, type: typeId, hNote, est: T.est });
}

// ── One flight round a circuit (plan D6). Flight makes a CircuitRun, moves it before every step and takes from it the leg,
// the speed, the flaps and the guidance cue; the Evaluator learns the leg from it. The learner flies: the Autopilot has laws
// for a straight-in approach only and may take over once the aircraft is on final (Flight.canAp). The flaps follow the legs
// by themselves until the pilot moves the lever (Flight.setFlap, plan G3); a step down waits for its VFE (Flight.fly). A go-around is flown on round the circuit: at the final speed with
// the flaps a stage up, then from gaFt on the climb setting and speed (the order of the C172S's published SOP [LO17] and of
// AFH p. 9-11 [LO4]); once the aircraft is headed back past the runway the next approach starts (Evaluator.nextPass).
// The cue follows the path from where the pilot turned (legAt, dx). The climb after a go-around goes straight on past the
// runway end until 300 ft below the circuit height [LO1] (low). A base leg farther out than drawn keeps the height it has, or
// that of the drawn base turn, until the 3° path comes down to it; only final climbs no more.
// The bearing is that of the point of the path lookS seconds ahead (not under lookM, nor nearer than the aircraft is off
// the path, so it comes back at 45° at most), and the bank that of the circle through the aircraft that meets that point, tan
// φ = 2·gs²·sin η / (d·g) (Park, Deyst and How, "A New Nonlinear Guidance Logic for Trajectory Tracking", AIAA 2004-4900): on
// a turn of the path that is the turn's own bank; far off the path d counts as 1.5 times the look-ahead at most. The numbers
// are ours (ค่าประมาณ); gLim °, sink fpm: the steepest descent asked for on downwind and base; climbing, a knot under the speed takes
// slowDeg off the climb, which stays 1° or more. ──
const CIRCUIT_FLY = { lookS: 6, lookM: 250, gLim: 6, sink: 900, gaFt: 300, slowDeg: 0.5, dMax: 1.5 };
const hAt = (c, s) => { const x = clamp(s, 0, c.len), g = segAt(c, x); return hOn(c, g, x - g.s); };
class CircuitRun {
  constructor(c) {
    this.c = c; this.at = null; this.cue = null;
    this.away = this.turned = this.clean = false;     // flying away after a go-around; turned back since; flaps in
    this.low = false; this.height = c.hP;     // too low yet to turn crosswind; the height to climb to, or of the path, m
    const F = Object.values(c.flapF || {}).filter((f) => f < 0.999); this.gaFlap = Math.max(0, ...F);
  }
  // the aircraft trimmed in level flight on downwind; returns what Aircraft.trim says
  place(ac) {
    const c = this.c, T = circuitTarget(c, c.sStart), p = placeXY(c, xyOn(c, c.seg[4], c.sStart - c.seg[4].s));
    return ac.setLeg({ n: p.n, e: p.e, h: c.hP, trk: T.trk, tas: c.T.downwind * KT, flaps: T.flapF || 0 });
  }
  get final() { return !!this.at && this.at.i === 8; }
  // where the aircraft is; ev: the flight's Evaluator, which finds the go-around and judges each approach by itself
  update(ac, ev) {
    const c = this.c, a = ac.air, leave = () => { this.away = true; this.turned = this.clean = false; };
    if (ev.ga && !this.away && !(ev.ga.after && a.onGround)) leave();
    if (this.away && Math.abs(wrapPi(a.track - c.E.hdg * DEG)) > Math.PI / 2) this.turned = true;
    this.low = this.away && !this.turned && !(this.at.i > 0 && this.at.i < 4) && a.h < c.hP - CIRCUIT_RULES.turnWithinFt * FT;
    // On the way round only the legs that can come next: the climb-out after a go-around, else downwind to final. Over the
    // runway it is still that approach, at any height until its end, unless it is left; flown on past it without a touchdown
    // it is a go-around. On its wheels it is that landing to the end (the track of a stopped aircraft points anywhere).
    const over = !this.away && !!this.at && this.at.i === 8, pos = { n: ac.x[0], e: ac.x[1], h: a.h }, trk = (a.onGround ? a.psi : a.track) * RAD;
    const find = () => legAt(c, pos, trk, this.at, this.away ? { to: this.turned ? 8 : this.low ? 0 : 3, join: true } : { from: over && a.onGround ? 8 : 4, join: true, hold: a.s > 0 && a.s < c.L });
    let at = find();
    if (over && !a.onGround && a.s > 0 && (at.i !== 8 || a.s > c.L)) { leave(); this.low = a.h < c.hP - CIRCUIT_RULES.turnWithinFt * FT; at = find(); }
    else if (this.away && this.turned && at.i >= 4) { this.away = false; ev.nextPass(ac.t); }
    if (this.away && a.hWheel >= CIRCUIT_FLY.gaFt * FT && ac.kias() >= Math.min(c.V.climb - 10, c.V.final - 3)) this.clean = true;
    this.at = at; this.cue = turnCue(c, at, a.gs / KT); ev.leg = at.i;
    this.height = at.i < 4 ? c.hP : at.dx < 0 ? Math.min(at.target.h - (at.i === 4 ? at.dx * c.tg : 0), Math.max(hAt(c, c.seg[5].s), a.h)) : at.target.h;
  }
  // the first stage of a go-around: final speed, flaps a stage up
  get stage() { return this.away && !this.clean; }
  get flaps() { return this.stage ? this.gaFlap : this.at.target.flapF || 0; }
  get kias() { return this.stage ? this.c.V.final : this.at.target.kias; }
  // the speed of the leg as Approach.leg takes it, null on final, where the flight's own approach speeds count
  speed(ac) { return this.final ? null : { kias: this.kias, cas: iasToCas(AC.kias, ac.flaps, this.kias) }; }
  // the guidance on the legs, in the form of Autopilot.guidance (track off the landing direction)
  guide(ac) {
    const { c, at } = this, Q = CIRCUIT_FLY, a = ac.air, vg = Math.max(a.gs, 15), ahead = Math.max(Q.lookS * vg, Q.lookM), look = Math.max(ahead, at.off);
    const s = Math.min(at.s + look, c.len), g = segAt(c, s), [x, y] = xyOn(c, g, s - g.s), late = at.dx && at.i % 4 === 0 ? (a.t - c.seg[at.i].y) * Math.abs(at.dx / at.toGo) : 0;
    const p = placeXY(c, this.low ? [a.s + look, 0] : [x + at.dx, y + late]), dn = p.n - ac.x[0], de = p.e - ac.x[1];
    const to = Math.atan2(de, dn), eTrk = wrapPi(to - a.track), most = bankLimit(c, at.i) * DEG, d = clamp(Math.hypot(dn, de), 1, Q.dMax * ahead);
    const phiCmd = clamp(Math.atan(2 * vg * vg * Math.sin(clamp(eTrk, -Math.PI / 2, Math.PI / 2)) / (d * G0)), -most, most);
    const climb = Math.atan(c.grad), up = climb - clamp(Q.slowDeg * DEG * (this.kias - ac.kias()), 0, climb - DEG);
    const h = at.i < 4 ? c.hP : Math.min(Math.max(0, hAt(c, at.s + ahead) - at.dx * c.tg), at.dx < 0 ? this.height : Infinity);
    const gammaCmd = at.i < 4 ? Math.min(up, Math.atan((h - a.h) / look)) : clamp(Math.atan((h - a.h) / ahead), -Math.min(Q.gLim * DEG, Q.sink * FT / 60 / vg), up);
    return { phiCmd, gammaCmd, eTrk, dTrackCmd: wrapPi(to - c.E.hdg * DEG) };
  }
  // the panel over the picture, in Thai: { leg, tgt: [height, speed, heading, flaps], cue, warn }; null on final
  panel(ac) {
    if (this.final) return null;
    const { c, at, cue, away } = this, g = c.seg[at.i], T = at.target, side = c.side === 'L' ? 'ซ้าย' : 'ขวา', m = (x) => (x < 950 ? `${Math.max(0, Math.round(x / 50) * 50)} ม.` : `${(x / 1000).toFixed(1)} กม.`);
    const sec = (q) => `อีก ${Math.max(0, Math.round(q.t))} วิ`, hdg = (h) => `${brgText(h)}°M`;
    const flapName = this.stage ? this.gaFlap && Object.keys(c.flapF).find((k) => c.flapF[k] === this.gaFlap) : null;
    const ft = (h) => `${(Math.round(h / FT / 10) * 10).toLocaleString('en-US')} ft`;
    const tgt = [ft(this.height), `${Math.round(this.kias)} KIAS`, hdg(cue.inTurn ? cue.hdgMag : T.hdgMag), `แฟลป${circuitFlapText(flapName ? c.flaps[flapName] : this.stage ? null : T.flaps)}`];
    const leg = (away && at.i === 0 ? 'go-around ไต่ตรง ' : '') + (g.turn ? `เลี้ยว${side}เข้า ${g.to}` : `ขา ${g.leg}`);
    if (!at.near && !(away && at.i === 0)) return { leg, tgt, cue: `ห่างเส้นวงจร ${m(at.off)} ไปทาง ${hdg(magHeading((this.guide(ac).dTrackCmd * RAD) + c.E.hdg))}`, warn: true };
    const turn = `เลี้ยว${side}เข้า ${cue.to} เอียง ${Math.round(cue.bank)}°`;
    if (cue.inTurn) return { leg, tgt, cue: `เอียง ${Math.round(cue.bank)}° ปีกระดับที่ ${hdg(cue.hdgMag)}`, warn: false };
    if (cue.abeam) return { leg, tgt, cue: `${sec(cue.abeam)} ถึงข้างหัวทางวิ่ง แล้วเริ่มลด`, warn: false };
    // too low for the crosswind turn at the runway end: the climb goes on straight (update, low)
    if (this.low && ac.air.h + cue.m * c.grad < c.hP - CIRCUIT_RULES.turnWithinFt * FT) return { leg, tgt, cue: `ไต่ตรงต่อถึง ${ft(c.hP - CIRCUIT_RULES.turnWithinFt * FT)} แล้ว${turn}`, warn: false };
    // the leg changes up to LEG_AT.keep late, so a turn onto base is late only well past its point
    return at.i === 4 && cue.m < -2 * LEG_AT.keep ? { leg, tgt, cue: `เลยจุดเลี้ยวแล้ว ${turn}`, warn: true } : { leg, tgt, cue: cue.m > 0 ? `${sec(cue)} ${turn}` : turn, warn: false };
  }
}
const circuitFlapText = (name) => (name == null ? 'ขึ้น' : /^\d+$/.test(name) ? ` ${name}°` : ` ${name}`);

// ── For the setup pane and the debrief ──
// The circuit in a box of w × h, `pad` clear on every side, the landing direction to the right (a left-hand circuit lies
// above the runway): d the SVG path from the turn onto crosswind round to the threshold, rwy [x1, y1, x2, y2] (threshold
// first), at(pos) an { n, e } in the box, north [x, y] a unit vector to true north
function circuitMap(c, w, h, pad = 6) {
  const P = circuitPoints(c, 100).filter((p) => p.leg !== 'upwind' || p.x >= c.L), xs = [0, c.L, ...P.map((p) => p.x)], ys = [0, ...P.map((p) => p.y)];
  const x0 = Math.min(...xs), x1 = Math.max(...xs), y0 = Math.min(...ys), y1 = Math.max(...ys), k = Math.min((w - 2 * pad) / (x1 - x0), (h - 2 * pad) / (y1 - y0));
  const X = (x) => w / 2 + (x - (x0 + x1) / 2) * k, Y = (y) => h / 2 + (y - (y0 + y1) / 2) * k, f = (v) => v.toFixed(1);
  const at = (p) => { const n = p.n - c.E.thr[0], e = p.e - c.E.thr[1]; return [X(n * c.E.u[0] + e * c.E.u[1]), Y(n * c.E.r[0] + e * c.E.r[1])]; };
  return { d: P.map((p, i) => `${i ? 'L' : 'M'}${f(X(p.x))} ${f(Y(p.y))}`).join(''), rwy: [X(0), Y(0), X(c.L), Y(0)], at, k, north: [Math.cos(c.E.hdg * DEG), -Math.sin(c.E.hdg * DEG)] };
}
// seconds from s0 to s1 along the path at the speeds to fly
function circuitTime(c, s0, s1) { const n = Math.max(1, Math.ceil((s1 - s0) / 25)), d = (s1 - s0) / n; let t = 0; for (let i = 0; i < n; i++) t += d / (circuitTarget(c, s0 + (i + 0.5) * d).gs * KT); return t; }
// What the setup pane prints: rows from the start of a flight on: { k, hdg (°M, crabbed), ft (at the start of the row), kias, flaps, t s }
function circuitBrief(c) {
  const cut = [['downwind', c.sStart], ['abeam', c.sAbeam], ['base', c.seg[5].s], ['final', c.sRoll]], on = { downwind: 2, abeam: 2, base: 3, final: 4 }, F = CIRCUIT_AIP.freq;
  const rows = cut.map(([k, s], i) => ({ k, hdg: brgText(c.legs[on[k]].hdgMag), ft: Math.round(hAt(c, s) / FT / 10) * 10, kias: Math.round(c.V[k]), flaps: circuitFlapText(c.flaps?.[k]).trim(), t: Math.round(circuitTime(c, s, i < 3 ? cut[i + 1][1] : c.len - c.aim)) }));
  return { title: `${c.def.name} · ทางวิ่ง ${c.end.id}`, tag: c.def.tag, rows, notes: [
    `${c.def.tag}: ${c.def.reason} (${c.def.src})`,
    c.hNote,
    `เลี้ยว${c.side === 'L' ? 'ซ้าย' : 'ขวา'}ทุกโค้ง ห่างทางวิ่ง ${(c.D / 1000).toFixed(1)} กม. ปีกระดับบน final ที่ ${CIRCUIT_RULES.rolloutFt} ft · ระยะและจุดเลี้ยวเป็นค่าประมาณ คิดจากความเร็ว ลม และมุมเอียง ${CIRCUIT_RULES.bankDeg}° (เข้า ${c.climbBank === CIRCUIT_RULES.finalBankDeg ? 'crosswind และ ' : ''}final ${CIRCUIT_RULES.finalBankDeg}°)`,
    ...(c.est ? ['ความเร็วของขาที่ไม่มีคู่มือหรือโรงเรียนเผยแพร่เป็นค่าประมาณ'] : []),
    'เริ่มกลางขา downwind บินระดับและ trim แล้ว แฟลปเปลี่ยนตามขาให้เองจนกว่าจะขยับคันแฟลป ลงจอดจนหยุด ถ้า go-around ให้บินวนกลับมาใหม่',
    `ความถี่ตาม AIP AD 2.18: TWR ${F.twr} · GND ${F.gnd.join('/')} · ATIS ${F.atisArr} MHz`,
    'ของจริง วงจรที่ดอนเมืองอยู่ในเขต VT R1 บางส่วน (AIP ENR 5.1 พื้นดินถึง 3,000 ft) ต้องได้รับอนุญาตจาก กพท. หรือบินภายใต้ ATC',
  ] };
}
