// ───────────────────────── Flap and gear levers (plan G3) ─────────────────────────
// Pure: no DOM, no three.js; functions only at the top level besides constants, so 20-flight.js, which stands before this
// file, may call them at run time and they may use its AC, stallBlend, aWarnAt, casToIas, kiasOf and SPD.
//
// AC.levers, built by acFromCard through leversFrom (not enumerable, like AC.kias):
//   { flaps: [{ name, label, deg, slat, f, vfe, t, at, v, vs, vw }…], land, start, gear: { retract, t, vle, vloDn, vloUp, belly },
//     lim: { vno, vne, vmo, vs0, vs1 }, est: [paths] }
//   flaps stands in the order of the lever, UP first, the landing detent (`land`, f 1) last. Speeds are in the unit of the HUD:
//   KIAS, on an airliner KCAS. name: of the lever (Boeing UP, 1, 2, 5…; Airbus 0, 1, 2, 3, FULL); label: for a sentence;
//   deg, slat: degrees (slat null when the type has none or the card does not say); f: the place in AC.flaps (lift increment
//   over the landing detent's, as circuitFlap); vfe: null when there is no limit; t: s of travel from the detent before, at:
//   from UP; v: the speed to fly with the detent, at least 5 kt under the VFE of the next one (null: the landing detent's is the Approach's); vs, vw: the simulator's own
//   1-g stall and stall-warning speed there. start: the detent a 'clean' flight starts with. gear.belly: how far the lowest
//   part of the airframe is under the CG with the gear up, m. lim: null where the card has none. est: the card paths whose
//   values are estimates, and what was put in for a card with none.
// Sources: controls.flap_lever, gear.retract, aero.flaps.detents and speeds.* of the cards (their notes name them). A card
// without the first two (a research card in a test) gets the lever UP and landing with today's rate, and 6 s for the gear.
const LEV = {
  rate: 0.15, gearS: 6, bellyK: 0.42,   // no lever leaf: flap travel per s and gear time as before plan G3; belly as a share of the wheels' depth (est, the trainer's)
  vsK: 1.3, simK: 1.23, below: 8,       // speed of an airliner's detent (levSpeedOf), est
  locked: 0.98,                         // gear position at which the wheels carry (Aircraft.deriv)
  under: 5,                             // the autothrottle stays this many kt under VFE, est
  wait: 5, need: 3,                     // while the speed is more than wait kt over the target its integral follows the throttle that holds the speed, over need s, est
  over: 10,                             // the speed held stays this many kt over the stall warning of the flaps as they are, est
  tol: 0.5,                             // kt over a limit before it counts, est: half a mark of a round gauge
  warnFt: 500, climb: 1,                // gear warning: below this height, unless climbing faster than this m/s (est: flown away)
  hold: 1,                              // s over a limit before the debrief tells it, est
  auto: 3,                              // the flaps of a circuit step down by themselves this many kt under the VFE of the detent, est
  same: 5,                              // s after such a step in which a press the same way takes it over instead of adding one, est
};

// The simulator's own 1-g stall and stall-warning speeds at flap position f, kt CAS, at the mass flown: the lift curve of
// Aircraft.deriv in trim (q 0, idle, out of ground effect), as test/stall.test.mjs flies it. The legacy lift curve of the
// airliners is right at flaps up and landing only (research 03-airliners.md, task 2), so at a detent between them this
// stall is up to 27 kt faster than the card's table; it is the one the aircraft flown has.
function levStall(ac, f) {
  const a0 = (ac.aStall + ac.aStallFlap * f) * DEG;
  const CL = (al) => {
    const sig = stallBlend(al, a0), s = Math.sin(al), de = -(ac.Cm0 + ac.Cmflap * f + ac.Cma * al - sig * 0.25 * Math.max(0, al - a0)) / ac.Cmde;
    return (1 - sig) * (ac.CL0 + ac.CLflap * f + ac.CLa * al + ac.CLde * de) + sig * 2 * Math.sign(al) * s * s * Math.cos(al);
  };
  const kt = (cl) => Math.sqrt(2 * ac.m * G0 / (RHO0 * ac.S * cl)) / KT;
  let top = 0;
  for (let i = 0; i <= 250; i++) top = Math.max(top, CL(i * 0.1 * DEG));
  return { vs: kt(top), vw: kt(Math.max(0.05, CL((ac.aWarn + ac.aWarnFlap * f) * DEG))) };
}

// The speed flown with an airliner's detent, kt CAS: 1.3 × the 1-g stall of the card's table at the mass flown, at least 1.23 ×
// the simulator's own (see levStall), at most 8 kt under the VFE of the next detent so that it can be selected (ค่าประมาณ).
const levSpeedOf = (table, sim, vfeNext) => Math.min(Math.max(LEV.vsK * (table || 0), LEV.simK * sim), vfeNext === null ? Infinity : vfeNext - LEV.below);

// R: what acFromCard reads the card with, { get, num, walk, fail, detentsF, ac, spd, kias } (see there)
function leversFrom({ get, num, walk, fail, detentsF, ac, spd, kias }) {
  const est = [], isObj = (o) => o !== null && typeof o === 'object' && !Array.isArray(o);
  const has = (p) => { const r = walk(p, false); if (r && r.leaf.est) est.push(p); return r; };
  const hud = (f, cas) => (kias ? casToIas(kias, f, cas) : cas);
  const kt = (p, f = 0) => { const r = has(p); if (!r || r.v === null) return null; const x = num(p, isObj(r.v) ? r.v.kt : r.v); return r.leaf.u === 'kt IAS' ? x : hud(f, x); };
  const over0 = (p, x) => { if (!(num(p, x) > 0)) throw fail(p, `must be above 0 (${x})`); return x; };
  // the detents of the lever
  const lv = has('controls.flap_lever'), P = 'controls.flap_lever';
  let rows;
  if (get('aero.flaps.detents', false) === undefined) {
    if (lv) throw fail('aero.flaps.detents', 'is missing (controls.flap_lever names its detents)');
    rows = [{ name: 'UP', label: 'UP', deg: 0, f: 0, vfe: null }, { name: 'LDG', label: 'LDG', deg: 40, f: 1, vfe: null }];
  } else {
    const { dets, full, f } = detentsF();
    const row = (d, e = {}) => ({ name: String(e.name ?? d.name), label: String(e.label ?? d.name), deg: d.flap_deg, slat: e.slat_deg ?? (typeof d.slat_deg === 'number' ? d.slat_deg : null), f: d === full ? 1 : f(d),
      vfe: typeof d.VFE_kt === 'number' && Number.isFinite(d.VFE_kt) ? d.VFE_kt : null, detent: String(d.name), t: e.t_s, v: e.v_kt, start: !!e.start });
    if (!lv) rows = [...dets].sort((a, b) => a.flap_deg - b.flap_deg).map((d) => row(d));
    else {
      if (!Array.isArray(lv.v) || lv.v.length < 2 || !lv.v.every(isObj)) throw fail(P, `is not a list of 2 or more detents (${JSON.stringify(lv.v)})`);
      rows = lv.v.map((e, i) => { const n = String(e.detent ?? e.name), d = dets.find((x) => String(x.name) === n); if (!d) throw fail(`${P}.${i}`, `names no detent of aero.flaps.detents (${n})`); if (i) over0(`${P}.${i}.t_s`, e.t_s); return row(d, e); });
    }
  }
  if (!lv) est.push(P);
  rows = rows.filter((r, i) => lv || i === rows.length - 1 || r.f < rows[i + 1].f);
  if (rows.some((r, i) => i && !(r.f > rows[i - 1].f)) || rows[0].f !== 0 || rows.at(-1).f !== 1) throw fail(lv ? P : 'aero.flaps.detents', `does not go from flaps up to the landing detent (${rows.map((r) => r.f).join(', ')})`);
  let at = 0;
  const slats = rows.some((r) => r.slat);
  const flaps = rows.map((r, i) => {
    const t = i ? r.t ?? (r.f - rows[i - 1].f) / LEV.rate : 0, sim = levStall(ac, r.f), next = rows[i + 1];
    let v = null;
    if (next) {
      if (r.v !== undefined && r.v !== null) v = Math.min(over0(`${P}.${i}.v_kt`, r.v), next.vfe === null ? Infinity : next.vfe - LEV.under);
      else v = Math.round(hud(r.f, levSpeedOf(spd.kind === 'fixed' ? null : SPD.vs1g(spd, ac.m, r.detent), sim.vs, next.vfe)));
    }
    return { name: r.name, label: r.label, deg: r.deg, slat: slats ? r.slat : null, f: r.f, vfe: r.vfe, t, at: (at += t), v, vs: hud(r.f, sim.vs), vw: hud(r.f, sim.vw) };
  });
  // the gear: fixed only when the card says so
  const G = 'gear.retract', lay = get('gear.layout', false), retract = lay === undefined || !/fixed/.test(String(lay)), g = retract ? has(G) : undefined;
  const depth = Math.min(...ac.gear.map((s) => s.b[2]));
  let gear = { retract, t: retract ? LEV.gearS : null, vle: null, vloDn: null, vloUp: null, belly: retract ? LEV.bellyK * depth : null };
  if (g) {
    const v = isObj(g.v) ? g.v : {}, lo = isObj(v.VLO_kt) ? v.VLO_kt : {}, ias = /kt IAS/.test(g.leaf.u), sp = (p, x) => (x === undefined || x === null ? null : ias ? over0(p, x) : hud(0, over0(p, x)));
    gear = { retract, t: over0(`${G}.time_s`, v.time_s), vle: sp(`${G}.VLE_kt`, v.VLE_kt), vloDn: sp(`${G}.VLO_kt.extend`, lo.extend), vloUp: sp(`${G}.VLO_kt.retract`, lo.retract), belly: over0(`${G}.belly_m`, v.belly_m) };
    if (!(gear.belly < depth)) throw fail(`${G}.belly_m`, `must be above the wheels (${gear.belly} against ${depth})`);
  } else if (retract) est.push(G);
  const lim = { vno: kt('speeds.VNO_kt'), vne: kt('speeds.VNE_kt'), vmo: kt('speeds.VMO_kt'), vs0: kias ? kias.Vs0 : ac.Vs0, vs1: kt('speeds.VS1_kt') };
  return { flaps, land: flaps.length - 1, start: Math.max(0, rows.findIndex((r) => r.start)), gear, lim, est };
}

// The detent whose piece of travel holds flap position f: 0 at UP, i from just past detent i − 1 up to detent i
function levPiece(L, f) { let i = 0; while (i < L.land && f > L.flaps[i].f + 1e-9) i++; return i; }
// The detent nearest to f
function levNear(L, f) { const i = levPiece(L, f); return i > 0 && f - L.flaps[i - 1].f < L.flaps[i].f - f ? i - 1 : i; }
// The value of key k at flap position f, linear between the detents (vLand stands in for the landing detent's null speed)
function levAt(L, f, k, vLand = null) {
  const i = levPiece(L, f), b = L.flaps[i], a = L.flaps[Math.max(0, i - 1)], val = (d) => d[k] ?? vLand;
  return i === 0 || f >= b.f ? val(b) : lerp(val(a), val(b), (f - a.f) / (b.f - a.f));
}
// Flaps under way: from position f toward tgt for dt s, each step of the lever in its own time (t), so a detent close to the
// one before in lift takes as long as its card says. At the target it stays there exactly.
function levMove(L, f, tgt, dt) {
  if (f === tgt) return f;
  const F = L.flaps, time = (x) => { const i = levPiece(L, x); return i === 0 ? 0 : F[i].at - F[i].t * (F[i].f - x) / (F[i].f - F[i - 1].f); };
  const a = time(f), b = time(tgt);
  if (Math.abs(b - a) <= dt + 1e-9) return tgt;
  const s = a + Math.sign(b - a) * dt;
  let i = 1; while (i < L.land && s > F[i].at) i++;
  return clamp(F[i].f - (F[i].at - s) / F[i].t * (F[i].f - F[i - 1].f), 0, 1);
}
// The lowest VFE of the flaps: of the detent the lever is in, and of the farthest one they still stand in or beyond
function levVfe(L, i, f) { const v = Math.min(L.flaps[i].vfe ?? Infinity, L.flaps[levPiece(L, f)].vfe ?? Infinity); return v < Infinity ? v : null; }
// The speed to hold with the lever at detent i and the flaps at f, HUD unit (vLand: the Approach's): the detent's own from the
// moment it is selected, as crews set it, but at least LEV.over kt over the stall warning of the flaps as they are; always under
// VFE. null with the landing flaps out.
function levHold(L, i, f, vLand) {
  if (i === L.land && f >= 1 - 1e-9) return null;
  const v = Math.max(L.flaps[i].v ?? vLand, levAt(L, f, 'vw') + LEV.over), lim = levVfe(L, i, f);
  return lim === null ? v : Math.min(v, lim - LEV.under);
}

// What the levers and the limits say now (Flight.config): ids of the warnings that are on. 'gear': the gear is not down and
// locked with the landing flaps selected, or below 500 ft without climbing away. A limit counts from half a knot over it.
// The gear's: VLO of its direction while it moves, else VLE.
function levConfig(fl, o) {
  const ac = fl.ac, L = AC.levers, a = ac.air, G = L.gear, i = fl.lever.flap, w = o.warn, ias = ac.kias() - LEV.tol, tgt = fl.lever.gear;
  o.flap = i; o.flapDeg = levAt(L, ac.flaps, 'deg'); o.flapMoving = ac.flaps !== clamp(ac.cmd.flaps, 0, 1);
  o.gear = tgt; o.gearPos = ac.gearPos; o.gearLocked = ac.gearPos >= LEV.locked; o.gearMoving = G.retract && ac.gearPos !== tgt;
  w.length = 0;
  if (G.retract && !o.gearLocked && !a.onGround && (i === L.land || (a.hWheel < LEV.warnFt * FT && a.vs < LEV.climb))) w.push('gear');
  const vfe = levVfe(L, i, ac.flaps);
  if (vfe !== null && ias > vfe) w.push('vfe');
  if (G.retract && ac.gearPos > 0) {
    const vlo = tgt ? G.vloDn : G.vloUp;
    if (o.gearMoving && vlo !== null && ias > vlo) w.push('vlo'); else if (!o.gearMoving && G.vle !== null && ias > G.vle) w.push('vle');
  }
  return o;
}
// The limit behind a warning id, for the debrief: { v, name }
function levLimit(fl, id) {
  const L = AC.levers, G = L.gear;
  if (id === 'vfe') { const f = fl.ac.flaps, i = [fl.lever.flap, levPiece(L, f)].reduce((a, b) => ((L.flaps[b].vfe ?? Infinity) < (L.flaps[a].vfe ?? Infinity) ? b : a)); return { v: L.flaps[i].vfe, name: L.flaps[i].label }; }
  return { v: id === 'vle' ? G.vle : fl.lever.gear ? G.vloDn : G.vloUp, name: null };
}

// What a lever says (toasts), and why the Autopilot does not take a flight that is not configured. ap stands for either lever,
// so it names none: a fixed gear has no lever
const LEV_TH = {
  ap: 'ออโต้ไพลอตบินอยู่ รับช่วงบังคับเองก่อน จึงขยับคันนี้ได้',
  over: 'เที่ยวบินนี้จบแล้ว',
  fixed: 'เครื่องแบบนี้ฐานล้อพับไม่ได้ จึงไม่มีคันล้อ',
  ground: 'คันล้อล็อกอยู่ เพราะล้อรับน้ำหนักเครื่องบนพื้น',
  own: 'จากนี้คุณคุมแฟลปเอง แฟลปจะไม่เปลี่ยนตามขาของวงจรแล้ว',
  ownStep: (label) => `แฟลปกำลังไป ${label} อยู่แล้ว จากนี้คุณคุมแฟลปเอง`,
  up: 'แฟลปเก็บสุดแล้ว', down: 'แฟลปกางสุดแล้ว',
  apFinal: 'ออโต้ไพลอตรับช่วงได้เมื่ออยู่บน final และตรงแนวทางวิ่งแล้ว',
  apGear: 'ออโต้ไพลอตรับช่วงได้เมื่อล้อกางและล็อกแล้ว',
  apFlap: (label) => `ออโต้ไพลอตรับช่วงได้เมื่อแฟลปถึงท่าลงจอด (${label}) แล้ว`,
  vfe: (label, v, u) => `แฟลปกำลังกางไป ${label} แต่เร็วเกิน VFE (${v} ${u}) ให้ลดความเร็ว`,
  vlo: (down, v, u) => `ล้อกำลัง${down ? 'กาง' : 'เก็บ'} แต่เร็วเกิน VLO (${v} ${u}) ให้ลดความเร็ว`,
};

// From how many NM out a 'clean' flight of the type in AC can be configured and stable at its first gate: 500 ft, and 1,000 ft
// in IMC (null: not even from 4 NM, the farthest start of the setup). By the robot of test/levers.test.mjs in calm air and a
// headwind: with room for a first lever touched only after 10 s (500 ft; 5 s where the gear does not fold, `still`) or 5 s
// (1,000 ft). Shorter starts are refused with the reason, '' when it can be flown.
// The A320s alone would just make the 1,000 ft from 4 NM; the 737, the A321s and the A330 do not, so no airliner jet is offered it.
const LEV_CLEAN_MIN = { still: [2, 4], fixed: [3, 4], atr: [3, 4], boeing: [4, null], airbus: [4, null] };
function cleanRefused(dist, circuit = false, { imc = false } = {}) {
  if (circuit) return 'วงจรฝึกเริ่มที่ downwind และจัดท่าลงตามขาอยู่แล้ว';
  const folds = AC.levers.gear.retract, nm = LEV_CLEAN_MIN[folds ? (AC.spd ? AC.spd.kind : 'fixed') : 'still'][imc ? 1 : 0], put = folds ? 'กางล้อกับแฟลป' : 'กางแฟลป';
  if (nm === null) return `อากาศเป็น IMC ต้อง${put}ครบก่อน 1,000 ft ซึ่งแบบนี้เริ่มจาก 4 NM แล้วยังไม่ทัน`;
  return dist < nm * NM - 1 ? `${imc ? 'อากาศเป็น IMC ' : ''}ต้องเริ่มห่างอย่างน้อย ${nm} NM จึงจะ${put}ทันก่อน ${imc ? '1,000' : '500'} ft` : '';
}
