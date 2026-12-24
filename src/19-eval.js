// ── Landing evaluation, the rules (plan D3; research round 2 task list item 16, R2-16) ──
// Pure functions on a recorded flight: the 41 detection rules of docs/research/02-light-aircraft/08-handling.md §08.7,
// ported from our own reference scripts/lh_eval.mjs (test/eval.test.mjs flies both on the same synthetic approaches), the
// landing score, the approach gates of 09-procedures.md and the wheel clearance ICAO wants over a threshold. The Evaluator
// of 20-flight.js feeds them from a flight and changes nothing in it.
// Sources (the topic file has the links): FAA-H-8083-3C Airplane Flying Handbook chapter 9 (AFH) [LH1], FAA Private and
// Commercial Pilot ACS (FAA-S-ACS-6C, -7B) [LH2][LH3], CAAT CPL skill test ±5 kt [LH32], 14 CFR 23.207 [LM3].
// "est" marks our own choices (ค่าประมาณ).
//
// Sample of a series S (10 Hz; evDetect takes any spacing): t s · h ft (wheel height) · ias kt (the HUD's) · vs fpm ·
//   phi, theta, beta deg · crab deg (heading − runway) · latV m/s (across the runway, + right) · s, y m (past the
//   threshold, right of the centre line) · gsd, locd dots · flap, gear, thr, brake 0..1 · gs kt · wow [nose, left, right] ·
//   da (+ = right roll) · xw kt (crosswind, + from the right) · stallWarn · deTrim deg (elevator off its trimmed rest) ·
//   halfWidth m · len m (threshold to the far end of the runway) · and, only from a flight: vlo, vhi kt (the speed the
//   flight should fly there, below) · fin (on final) · ar (the program moves the rudder: ASSIST with the pedals centred, so a skid is not the pilot's).
//   Signals the model does not have yet: carbHeat, mixture (EV_OFF).
// Profile P: Vapp, Vref, VS0 (kt, the HUD's scale) · VR, VY · aim m · landFlap · retract, carb · sinkLow fpm · from a flight: detent(f),
//   the name on the lever for flap position f.
const EV_TH = {
  gate_hi_ft: 500, gate_lo_ft: 300,            // AFH p.9-6: stable by 500 ft in VMC, go around if not stable below 300 ft
  spd_lo: -5, spd_hi_ppl: 10, spd_hi_cpl: 5,   // AFH p.9-6, ACS PA.IV.B +10/−5 kt, CA.IV.B ±5 kt
  sink_max_fpm: 1000,                          // AFH p.9-6 and p.9-30
  sink_low_fpm: 800, sink_low_ft: 300,         // est, light aircraft only (P.sinkLow: a 3° path at 140 kt is already 740 fpm)
  bank_final_deg: 15,                          // AFH p.9-6
  dots: 1, gp_deg: 3, papi_deg: 0.5,                   // ILS within 1 dot; in a VFR circuit the PAPI's 2.5°–3.5° (09-procedures.md §09.3.2)
  dots_hold_s: 5, slow_hold_s: 3, fast_hold_s: 5,              // est: how long before it counts
  stall_margin_kt: 5,                          // 14 CFR 23.207
  skid_beta_deg: 5, skid_bank_deg: 10, skid_below_ft: 1000,    // est
  flare_high_ft: 6, flare_hold_s: 1.5,         // est: level (under 100 fpm) above 6 ft
  late_flare_ft: 5, late_flare_frac: 0.75, late_flare_td: 300, // est
  balloon_ft: 3,                               // est
  bounce_ft: 1, bounce_s: 0.3, bounce_big_ft: 5,               // est; over 5 ft go around (AFH p.9-33)
  hard_fpm: 360, very_hard_fpm: 600,           // the score's own bands (AFH p.9-35: a 6 in drop is about 340 fpm)
  crab_td_deg: 5, drift_td_ms: 1.6,            // est; ACS "no side drift"
  cl_minor_m: 5, cl_major_m: 10,
  long_ppl_ft: 400, long_cpl_ft: 200,          // ACS PA.IV.B, CA.IV.B: within 400 / 200 ft beyond the point
  float_s: 6, float_ft: 3,                     // est (AFH p.9-32)
  dir_hdg_deg: 10, dir_latv_ms: 2, dir_min_gs: 10,             // est
  dir_off_m: 2, dir_back_ms: 3,                // ours, est: on the way back to the centre line, or within 2 m of it, up to 3 m/s is
                                               // steering (4 to 5° of track at 60 to 80 kt); the research flags 2 m/s either way
  ail_rollout_gs: 20, ail_xw_kt: 5,            // est (AFH p.9-36)
  brake_hi_frac: 0.8,                          // est
  carb_thr: 0.35, carb_s: 10, mixture_rich: 0.9, mixture_ft: 1000,  // est
  trim_de_deg: 3, trim_s: 10, trim_below_ft: 1000,             // est: about 10 lbf held for long
  ga_pitch_lead_s: 2, ga_pitch_deg: 5, ga_full_thr: 0.9, ga_flap_s: 3, ga_flap_ft: 300,  // AFH p.9-11
  ga_late_ft: 100,                             // est
  ga_climb_ft: 100, ga_off_dots: 2,            // ours, est: a climb this far above the lowest point and the path is a go-around at any power
  rot_early_kt: 5, rot_pitch_deg: 3, vy_lo: -5, vy_hi: 10, vy_from_ft: 200, vy_to_ft: 700,  // ACS PA.IV.A; est
  gear_ft: 500,
  hand_s: 15,                                  // ours, est: time to reach the higher speed of a gust after taking the throttle (0.5 kt/s for 7.5 kt)
};
// The standard the trainee chooses: speed above Vapp and touchdown beyond the aim point
const EV_LEVEL = { ppl: { name: 'PPL', hi: EV_TH.spd_hi_ppl, longFt: EV_TH.long_ppl_ft }, cpl: { name: 'CPL', hi: EV_TH.spd_hi_cpl, longFt: EV_TH.long_cpl_ft } };
const evLevel = (l) => (Object.hasOwn(EV_LEVEL, l) ? EV_LEVEL[l] : EV_LEVEL.ppl);
// Full marks for the touchdown point, m past the threshold: from 30 m before the aim point (the glide-path origin,
// FIELD.aim; the 30 m are est) to the ACS tolerance beyond it. On 21R 284–436 m (PPL) or 284–375 m (CPL).
const EV_SHORT_M = 30;
const evWindow = (aim, level) => ({ from: aim - EV_SHORT_M, to: aim + evLevel(level).longFt * FT });

// ── Gates (09-procedures.md, lo_lib.mjs GATES): the heights (ft of the wheels) at which the approach must be stable ──
const EV_GATE_BY = { vfr_circuit: 300, vmc_straight_in: 500, imc: 1000 };
const evGateList = (kind) => [1000, 500, 300].filter((h) => h <= EV_GATE_BY[kind]);
const evGustAdd = (gust) => Math.min(10, gust / 2);   // half the gust on top of Vapp, at most 10 kt
const EV_WHY = { spd: 'ความเร็ว', vs: 'อัตราจม', bank: 'มุมเอียง', cfg: 'แฟลปหรือล้อ', gs: 'แนวร่อน', loc: 'แนวกลาง' };
// The speed band at a sample. vhi is the approach speed of the flight there (its own Approach: ground speed mini and gust
// included), vlo the speed its schedule has come down to: the POH speeds go from Vapp to Vref between 200 and 50 ft, so
// a pilot on speed is not called slow. With neither (the research's series) both are Vapp.
const evBand = (x, P, level) => [(x.vlo ?? P.Vapp) + EV_TH.spd_lo, (x.vhi ?? P.Vapp) + evLevel(level).hi];
// The standard in words, for the setup pane: V the flight's Approach. In a gust the half of it is in the Vapp shown (and in
// Keep, down to the threshold) of a pilot with the throttle in hand; with the autothrottle on it is only on the top.
function evLevelTh(level, V) {
  const L = evLevel(level), kt = (x) => `${x < 0 ? '−' : '+'}${evN(Math.abs(x), Math.abs(x - Math.round(x)) < 0.05 ? 0 : 1)}`, gust = V.kind === 'fixed' ? V.gust || 0 : 0;
  const hi = kt(L.hi + (V.atOn ? evGustAdd(gust) : 0)), lo = kt(EV_TH.spd_lo), said = `ลมกระโชกแรงกว่าลมเฉลี่ย ${evN(gust)} kt`;
  return `${L.name}: แตะพื้นเลยจุดที่แนวร่อนตัดพื้นไม่เกิน ${L.longFt} ft (${evN(L.longFt * FT)} ม.) และความเร็วที่จุดตรวจ Vapp ${lo} ถึง ${hi} kt ตามมาตรฐานสอบบินของ FAA (ACS) · แตะก่อนจุดนั้นได้ ${EV_SHORT_M} ม. (ค่าประมาณ)`
    + ` · ต่ำกว่า 200 ft ลดความเร็วเข้าหา Vref ได้ คะแนนความเร็วที่ 50 ft จึงเต็มตั้งแต่ Vref ${kt(EV_TH.spd_lo + (V.Keep || 0))} ถึง Vapp ${hi} kt และต้องแตะพื้นไม่เร็วกว่า Vapp ${lo} kt (เกณฑ์ของโปรแกรม)`
    + (!gust ? '' : V.atOn ? ` · ${said} ขีดบนจึงบวกครึ่งหนึ่งของส่วนนั้นแล้ว (ไม่เกิน 10 kt)` : ` · ${said} และคุณคุมคันเร่งเอง Vapp ที่แสดงจึงบวกครึ่งหนึ่งของส่วนนั้นไว้แล้ว (ไม่เกิน 10 kt) ให้คงส่วนนี้ไว้จนถึงหัวทางวิ่ง`);
}
// gsMax: how far off the glide path, dots (in a circuit papi_deg)
function evGateItems(x, P, { level = 'ppl', gsMax = EV_TH.dots } = {}) {
  const [lo, hi] = evBand(x, P, level);
  return {
    spd: x.ias >= lo && x.ias <= hi, vs: x.vs >= -EV_TH.sink_max_fpm, bank: !(Math.abs(x.phi) > EV_TH.bank_final_deg),
    cfg: x.flap >= P.landFlap - 0.05 && (!P.retract || x.gear >= 0.98),
    gs: x.gsd == null || Math.abs(x.gsd) <= gsMax, loc: x.locd == null || Math.abs(x.locd) <= EV_TH.dots,
  };
}

// ── The 41 rules: phase, severity, points and ids as the research; th what happened, seen(e) the number behind it, fix what
//    to do next time (Thai, our own wording; the texts of lh_eval.mjs cut in two) ──
const evN = (v, d = 0) => { const x = Number(v).toFixed(d); return x.replace(/^-0(\.0+)?$/, '0').replace(/^-/, '−').replace(/\B(?=(\d{3})+(?!\d))/g, d ? '' : ','); };
const evKt = (v) => evN(v, Math.abs(v - Math.round(v)) < 0.05 ? 0 : 1);   // a decimal only where there is one
// off the glide path: in dots, or in degrees where the band is the PAPI's (a circuit)
const evPath = (e, side) => (e.deg ? `${side}แนวร่อน ${evN(EV_TH.gp_deg + Math.sign(e.value) * EV_TH.papi_deg, 1)}°` : `${side}แนวร่อนเกิน 1 จุด`);
const EV_RULES = {
  unstable_500: { phase: 'final', sev: 'major', pts: 10, th: (e) => `ยังไม่เสถียรที่ ${(e.gates || [{ ft: e.gate || 500 }]).map((g) => evN(g.ft)).join(' และ ')} ft`, seen: (e) => `ผิดเกณฑ์: ${(e.gates || [e]).map((g, i, a) => (a.length > 1 ? `${evN(g.ft)} ft ` : '') + g.why.map((k) => EV_WHY[k]).join(' ')).join(' · ')}`, fix: 'ตั้งความเร็ว อัตราร่อน แนวร่อน และแฟลปให้ครบก่อนถึงความสูงนี้' },
  // moved: ours, not the research's: stable at 300 ft, then the flap lever left the landing detent before the touchdown (plan G3)
  unstable_300: { phase: 'final', sev: 'major', pts: 10, th: (e) => (e.moved ? 'เก็บแฟลปก่อนแตะพื้น' : 'ยังไม่เสถียรที่ 300 ft'), seen: (e) => (e.moved ? `ขยับคันแฟลปที่ ${evN(e.h)} ft แตะพื้นด้วยแฟลป ${e.moved}` : `ผิดเกณฑ์: ${e.why.map((k) => EV_WHY[k]).join(' ')}`), fix: (e) => (e.moved ? 'ต่ำกว่า 300 ft แล้วคงแฟลปลงจอดไว้จนแตะพื้น ถ้าจะเก็บแฟลปให้ go-around ก่อน' : e.ga ? `ตั้งความเร็ว อัตราร่อน แนวร่อน และแฟลปให้ครบก่อนถึง ${evN(e.top || 500)} ft` : 'ต่ำกว่า 300 ft แล้วยังไม่เสถียร ให้ go-around ทันที') },
  continued_unstable: { phase: 'landing', sev: 'critical', pts: 30, th: 'ลงจอดต่อทั้งที่ยังไม่เสถียรที่ 300 ft', fix: 'ให้ go-around: เพิ่มกำลังเต็ม แล้วยกหัวเป็นท่าไต่' },
  high_on_path: { phase: 'final', sev: 'minor', pts: 3, th: (e) => evPath(e, 'สูงกว่า'), seen: (e) => (e.deg ? `สูงสุดที่แนว ${evN(e.deg, 1)}°` : `สูง ${evN(e.value, 1)} จุด`), fix: 'ลดกำลังเล็กน้อยแล้วรักษาความเร็ว อย่ากดหัวลงแรง' },
  low_on_path: { phase: 'final', sev: 'major', pts: 6, th: (e) => evPath(e, 'ต่ำกว่า'), seen: (e) => (e.deg ? `ต่ำสุดที่แนว ${evN(e.deg, 1)}°` : `ต่ำ ${evN(-e.value, 1)} จุด`), fix: 'เพิ่มกำลังพร้อมยกหัวเล็กน้อย ให้กลับเข้าแนวก่อนร่อนต่อ' },
  fast: { phase: 'final', sev: 'minor', pts: 3, th: 'ร่อนเร็วเกินเกณฑ์', seen: (e) => `${evN(e.ias, 1)} kt (ขีดบน ${evKt(e.band)})`, fix: (e) => `ลดกำลังให้ความเร็วนิ่งก่อนถึง ${evN(e.top || 500)} ft ถ้าข้ามหัวทางวิ่งเร็วไปจะลอยเลยจุดแตะ` },
  slow: { phase: 'final', sev: 'major', pts: 8, th: 'ร่อนช้าเกินเกณฑ์', seen: (e) => `${evN(e.ias, 1)} kt (ขีดล่าง ${evKt(e.band)})`, fix: 'เพิ่มกำลังทันทีที่ความเร็วเริ่มต่ำกว่าเป้า' },
  near_stall: { phase: 'any', sev: 'critical', pts: 30, th: 'ความเร็วใกล้ stall ขณะอยู่ต่ำ', seen: (e) => `${evN(e.value, 1)} kt (ไม่ควรต่ำกว่า ${evN(e.limit)})`, fix: 'ลดมุมปะทะ เพิ่มกำลังเต็ม แล้วจึงไต่' },
  sink_high: { phase: 'final', sev: 'major', pts: 8, th: 'อัตราจมสูงเกินไป', seen: (e) => `${evN(-e.value)} fpm (เกณฑ์ ${evN(e.limit)})`, fix: 'เพิ่มกำลังและยกหัวเล็กน้อย ลดอัตราจมก่อนเข้าใกล้พื้น' },
  bank_final: { phase: 'final', sev: 'minor', pts: 3, th: 'เอียงเกิน 15° บน final', seen: (e) => `เอียง ${evN(Math.abs(e.value))}°`, fix: 'ปรับแนวกลางให้เสร็จตั้งแต่ไกล แล้วแก้ด้วยมุมเอียงน้อย ๆ' },
  skid_turn: { phase: 'base', sev: 'major', pts: 8, th: 'เลี้ยวไม่ประสาน (cross-control) ขณะอยู่ต่ำ', seen: (e) => `ลื่นไถล ${evN(Math.abs(e.value))}°`, fix: 'ใช้ rudder ให้ประสานกับการเอียง เลี้ยวแบบนี้ใกล้พื้นเสี่ยง stall และ spin' },
  stall_warning: { phase: 'any', sev: 'major', pts: 10, th: 'สัญญาณเตือน stall ดังเหนือ 20 ft', seen: (e) => `ที่ ${evN(e.value)} kt`, fix: 'ผ่อนคันให้มุมปะทะลดทันที แล้วเพิ่มกำลัง' },
  high_flare: { phase: 'flare', sev: 'major', pts: 6, th: 'flare สูงเกินไป', seen: (e) => `ลอยระดับที่ ${evN(e.value)} ft`, fix: 'ค้างท่าไว้แล้วผ่อนให้จมช้า ๆ อย่าดึงเพิ่มจนความเร็วหมด' },
  late_flare: { phase: 'flare', sev: 'major', pts: 8, th: 'flare ช้าหรือไม่ได้ flare', seen: (e) => `ที่ 5 ft ยังจม ${evN(-e.value)} fpm`, fix: 'เริ่มดึงคันช้า ๆ เมื่อล้อสูง 10–20 ft' },
  balloon: { phase: 'flare', sev: 'minor', pts: 4, th: 'ลอยขึ้นขณะ flare (balloon)', seen: (e) => `ขึ้น ${evN(e.value)} ft`, fix: 'ดึงคันให้ช้าลง ถ้าลอยขึ้นให้ค้างท่าไว้และเติมกำลังเล็กน้อย' },
  float: { phase: 'flare', sev: 'minor', pts: 3, th: 'ลอยเหนือทางวิ่งนานเกินไป', seen: (e) => `ลอยต่ำกว่า 3 ft เกิน ${evN(e.limit)} วินาที`, fix: 'คุมความเร็วตอนข้ามหัวทางวิ่งให้ใกล้ Vref' },
  bounce: { phase: 'landing', sev: 'major', pts: 8, th: 'เครื่องเด้งหลังแตะพื้น', seen: (e) => `${evN(e.value)} ครั้ง`, fix: 'ค้างท่า flare ไว้ อย่ากดหัวลง ถ้าเด้งสูงให้ go-around' },
  bounce_big: { phase: 'landing', sev: 'critical', pts: 20, th: 'เด้งสูงเกิน 5 ft แล้วลงต่อ', fix: 'เพิ่มกำลังเต็มแล้ว go-around อย่าฝืนลงต่อ' },
  porpoise: { phase: 'landing', sev: 'critical', pts: 20, th: 'ล้อหน้าแตะแล้วเด้งซ้ำ (porpoise)', seen: (e) => `เด้ง ${evN(e.value)} ครั้ง`, fix: 'ตั้งท่าลงจอดให้ล้อหลักแตะก่อน ถ้าเด้งซ้ำให้ go-around' },
  nose_first: { phase: 'landing', sev: 'major', pts: 5, th: 'ล้อหน้าแตะก่อนล้อหลัก', fix: 'ยกหัวให้ถึงท่าลงจอดก่อนล้อแตะ' },
  hard_landing: { phase: 'landing', sev: 'major', pts: 0, th: 'แตะพื้นแรง', seen: (e) => `${evN(e.value)} fpm (เกณฑ์ ${evN(e.limit)})`, fix: 'flare ให้ต่อเนื่องจนล้อแตะ' },
  very_hard_landing: { phase: 'landing', sev: 'critical', pts: 0, th: 'แตะพื้นแรงมาก', seen: (e) => `${evN(e.value)} fpm (เกณฑ์ ${evN(e.limit)})`, fix: 'ถ้าใกล้พื้นแล้วยังจมเร็วให้ go-around (เครื่องจริงต้องตรวจโครงสร้างก่อนบินต่อ)' },
  side_load: { phase: 'landing', sev: 'major', pts: 5, th: (e) => (e.what === 'crab' ? 'แตะพื้นขณะหัวยังไม่ตรงทางวิ่ง' : 'แตะพื้นขณะยังลอยข้าง'), seen: (e) => (e.what === 'crab' ? `หัวเบี่ยง ${evN(Math.abs(e.value), 1)}°` : `ลอยข้าง ${evN(Math.abs(e.value), 1)} ม./วิ`), fix: 'ก่อนแตะให้ใช้ rudder จัดหัวให้ตรง และเอียงปีกเข้าหาลมเล็กน้อย' },
  off_centre: { phase: 'landing', sev: 'minor', pts: 0, th: 'แตะพื้นห่างเส้นกลาง', seen: (e) => `${evN(Math.abs(e.value), 1)} ม. ทาง${e.value > 0 ? 'ขวา' : 'ซ้าย'}`, fix: 'อยู่บนเส้นกลางก่อนเริ่ม flare แล้วมองไปปลายทางวิ่ง' },
  short_landing: { phase: 'landing', sev: 'critical', pts: 0, th: 'แตะพื้นก่อนหัวทางวิ่ง', seen: (e) => `ขาดไป ${evN(-e.value)} ม.`, fix: 'ถ้าต่ำกว่าแนวร่อนให้เพิ่มกำลังทันที หรือ go-around' },
  long_landing: { phase: 'landing', sev: 'major', pts: 0, th: 'แตะพื้นเลยช่วงที่กำหนด', seen: (e) => `${evN(e.value)} ม. (ไม่ควรเกิน ${evN(e.limit)})`, fix: 'ถ้าลอยเลยช่วงแตะพื้นให้ go-around' },
  dir_control: { phase: 'rollout', sev: 'major', pts: 10, th: 'เบี่ยงทิศทางมากขณะวิ่ง', seen: (e) => (e.what === 'crab' ? `หัวเบี่ยง ${evN(Math.abs(e.value))}°` : `${e.what === 'back' ? 'ตัดกลับเข้าเส้นกลาง' : 'เลื่อนออกข้าง'} ${evN(Math.abs(e.value), 1)} ม./วิ`), fix: 'ใช้ rudder แก้ทันทีแต่ทีละน้อย และมองไปปลายทางวิ่ง' },
  // over: beyond the far end instead of the edge. That half is ours (the research's table has the edge only); ICAO's runway excursion is both, a veer-off and an overrun
  excursion: { phase: 'rollout', sev: 'critical', pts: 0, th: (e) => (e.over ? (e.td ? 'แตะพื้นเลยปลายทางวิ่ง' : 'เลยปลายทางวิ่ง (overrun)') : e.td ? 'แตะพื้นนอกขอบทางวิ่ง' : 'ออกนอกทางวิ่ง'),
    seen: (e) => (e.over ? `เลยไป ${evN(e.value - e.limit, e.value - e.limit < 10 ? 1 : 0)} ม.` : e.td ? `ห่างเส้นกลาง ${evN(Math.abs(e.value))} ม. (ขอบทางวิ่ง ${evKt(e.limit)} ม.)` : ''),
    fix: (e) => (e.over ? (e.td ? 'ถ้าลอยเลยช่วงแตะพื้นให้ go-around ทันที อย่าฝืนลงช่วงปลายทางวิ่ง' : 'ล้อแตะแล้วดึงคันเร่งลงจนสุดและเบรกให้เร็วขึ้น ถ้าลอยเลยช่วงแตะพื้นให้ go-around') : e.td ? 'ถ้าเครื่องไม่อยู่เหนือทางวิ่งก่อน flare ให้ go-around อย่าฝืนลง' : 'คุมเส้นกลางด้วย rudder ตั้งแต่ล้อแตะจนหยุด') },
  aileron_rollout: { phase: 'rollout', sev: 'minor', pts: 2, th: 'ขณะวิ่งในลมขวางไม่ได้บิดคันไปทางลม', fix: 'หลังแตะพื้นให้บิดคันไปทางที่ลมมา และบิดเพิ่มเมื่อช้าลง' },
  brake_fast: { phase: 'rollout', sev: 'minor', pts: 2, th: 'เบรกแรงขณะยังเร็ว', seen: (e) => `ที่ ${evN(e.value)} kt`, fix: 'ให้ล้อหน้าแตะและความเร็วลดก่อนจึงเบรกแรง' },
  carb_heat: { phase: 'downwind', sev: 'minor', pts: 3, th: 'ลดกำลังโดยไม่เปิด carb heat', fix: 'เปิด carb heat ก่อนลดกำลัง' },
  carb_heat_ga: { phase: 'go_around', sev: 'minor', pts: 3, th: 'go-around แล้ว carb heat ยังเปิดอยู่', fix: 'ปิด carb heat ทันทีหลังเพิ่มกำลังเต็ม' },
  mixture: { phase: 'final', sev: 'minor', pts: 3, th: 'mixture ยังไม่ rich ขณะร่อน', fix: 'ตั้ง mixture ให้ rich ก่อนเข้า final' },
  trim: { phase: 'final', sev: 'minor', pts: 2, th: 'ค้างแรงที่คันนานเกินไป', seen: (e) => `elevator ห่างจุดพัก ${evN(Math.abs(e.value))}°`, fix: 'กด trim จนปล่อยคันแล้วหัวนิ่ง' },
  // late: ours: down and locked at 500 ft, but not at the ground; the lever then up (0) or down (1)
  gear_up: { phase: 'final', sev: 'critical', pts: 30, th: (e) => (e.late == null ? 'ล้อยังไม่ลงที่ 500 ft' : 'ล้อไม่ได้กางและล็อกตอนถึงพื้น'), seen: (e) => (e.late == null ? '' : e.late ? 'ล้อยังกางไม่สุด' : 'คันล้ออยู่ที่เก็บ'), fix: (e) => (e.late == null ? 'กางล้อและตรวจไฟล้อก่อนเข้า final' : 'กางล้อแล้วคงไว้จนจอด ถ้า go-around ให้เก็บเมื่อเครื่องไต่ขึ้นแล้ว') },
  ga_late: { phase: 'go_around', sev: 'major', pts: 6, th: 'ตัดสินใจ go-around ช้า', seen: (e) => `เริ่มที่ ${evN(e.value)} ft`, fix: 'ถ้ายังไม่เสถียรที่ 300 ft ให้ go-around เลย ไม่ต้องรอ' },
  ga_pitch_first: { phase: 'go_around', sev: 'major', pts: 6, th: 'ยกหัวก่อนเพิ่มกำลัง', seen: (e) => `หัวขึ้นไป ${evN(e.value)}° ก่อนกำลังมา`, fix: 'เพิ่มกำลังเต็มก่อน แล้วจึงยกหัวเป็นท่าไต่' },
  ga_flaps_dump: { phase: 'go_around', sev: 'major', pts: 6, th: 'เก็บแฟลปหมดทีเดียวขณะต่ำ', fix: 'เก็บแฟลปทีละขั้นเมื่อไต่แล้ว' },
  ga_no_climb: { phase: 'go_around', sev: 'major', pts: 6, th: 'go-around แล้วยังไม่ไต่ใน 5 วินาที', fix: 'กำลังเต็ม ยกหัวเป็นท่าไต่ แล้วดูว่าอัตราไต่เป็นบวก' },
  rotate_early: { phase: 'takeoff', sev: 'minor', pts: 3, th: 'ยกหัวก่อนถึง VR', seen: (e) => `ที่ ${evN(e.value)} kt`, fix: 'รอให้ถึง VR แล้วจึงดึงคันช้า ๆ' },
  vy_hold: { phase: 'climb', sev: 'minor', pts: 3, th: 'ความเร็วไต่หลุดเกณฑ์ Vy', seen: (e) => `ต่างจาก Vy ${evN(e.value)} kt`, fix: 'ใช้มุมเงยคุมความเร็วไต่ให้อยู่ที่ Vy' },
};
// Rules that wait for a signal the model does not have: the detector below holds them (T-LH-31, 32, 34, 37, 42, 43), a
// flight cannot raise them. need is shown on the page; plan is the item of the development plan that brings the signal.
// test/eval.test.mjs fails when one arrives. No rule needs torque.
const EV_OFF = {
  carb_heat: { need: 'ยังไม่มีคัน carb heat (เครื่องที่ให้เลือกตอนนี้เป็นหัวฉีด ดีเซล หรือเทอร์โบพร็อป)', plan: 'J1' },
  carb_heat_ga: { need: 'ยังไม่มีคัน carb heat', plan: 'J1' },
  mixture: { need: 'ยังไม่มีคัน mixture', plan: 'J1 (engine model I1)' },
  rotate_early: { need: 'ยังไม่มีการฝึกวิ่งขึ้น', plan: 'J2 (takeoff phase; evaluation M4)' },
  vy_hold: { need: 'ยังไม่มีการฝึกวิ่งขึ้นและไต่', plan: 'J2 (takeoff phase; evaluation M4)' },
};
// With the autothrottle on the pilot has no throttle, so these two of the go-around cannot be judged on that flight
const EV_OFF_AT = { ga_pitch_first: 'คันเร่งอัตโนมัติคุมกำลังแทนนักบิน', ga_no_climb: 'คันเร่งอัตโนมัติคุมกำลังแทนนักบิน' };
const EV_SEV = { info: 0, minor: 1, major: 2, critical: 3 };

// first sample on the wheels after one in the air, −1 if none
function evTouchdown(S) {
  const on = (x) => x.wow && (x.wow[0] || x.wow[1] || x.wow[2]), i = S.findIndex((x) => !on(x));
  if (i < 0) return -1;
  for (let k = i; k < S.length; k++) if (on(S[k])) return k;
  return -1;
}

// Run the rules over a series. opts: level 'ppl' | 'cpl' · gates (heights, ft) · gateTop ft (the bank, slow and fast rules count below it: a circuit turns final and slows to Vapp above
// its 300 ft gate) · gsMax how far off the glide path counts, dots (as at the gates), and degDot the degrees of a dot, for a text in degrees · from the Evaluator, which sees every step: live (its gate records by height), ga ({ t, climb, at } or
// null; after the touchdown: a bounce flown away; climb: known by the climb alone, at: with the autothrottle on), belly (the crash of a gear not locked down). Findings, worst first: { id, t, h ft, value, limit, sev, pts, … },
// t of the first sample that tripped the rule; value, limit and h of the furthest it went, whichever of its times that was (`held`)
function evDetect(S, P, opts = {}) {
  const T = EV_TH, level = opts.level || 'ppl', ev = [], spdHi = evLevel(level).hi, gateTop = opts.gateTop ?? T.gate_hi_ft, gsMax = opts.gsMax ?? T.dots;
  if (!S.length) return ev;
  const has = (id) => ev.some((e) => e.id === id);
  const add = (id, x, value, limit, more) => { if (!has(id)) ev.push({ id, t: +(x.t ?? 0).toFixed(1), h: +(x.h ?? 0).toFixed(0), value: +(+value).toFixed(2), limit, sev: EV_RULES[id].sev, pts: EV_RULES[id].pts, ...more }); };
  // a rule that holds on sample after sample, i its number: called from the first of them, on once it has held long enough to
  // count. One finding a rule, with the points and the moment (t) of the sample that tripped it first; what it tells (value,
  // limit and the height h it was met at) is the furthest of all the times it counted, the wait at the start of each included.
  const going = {};
  const held = (i, id, x, value, limit, { on = true, far = Math.abs(value), ...more } = {}) => {
    let G = going[id]; if (!G || G.i !== i - 1) G = going[id] = { i, far: -Infinity, told: G ? G.told : -Infinity };
    G.i = i; if (far > G.far) { G.far = far; G.top = { h: +(x.h ?? 0).toFixed(0), value: +(+value).toFixed(2), limit, ...more }; }
    if (on) { add(id, x, value, limit, more); if (G.far > G.told) { G.told = G.far; Object.assign(ev.find((e) => e.id === id), G.top); } }
  };
  const path = (x) => (opts.degDot ? { deg: T.gp_deg + x.gsd * opts.degDot } : {});
  const step = (i) => (S.length < 2 ? 0.1 : i ? S[i].t - S[i - 1].t : S[1].t - S[0].t);
  const airborne = (x) => !(x.wow && (x.wow[0] || x.wow[1] || x.wow[2]));
  const iTD = evTouchdown(S), td = iTD >= 0 ? S[iTD] : null;
  // go-around: throttle through 0.9 while not climbing, below 1,000 ft and before the touchdown
  let iGA = -1;
  if (opts.ga !== undefined) iGA = opts.ga ? S.findIndex((x) => x.t >= opts.ga.t - 1e-6) : -1;
  else for (let i = 1; i < S.length && !(iTD >= 0 && i >= iTD); i++) if (S[i].thr >= T.ga_full_thr && S[i - 1].thr < T.ga_full_thr && S[i].h < 1000 && S[i].vs < 200) { iGA = i; break; }
  // gates
  const atGate = [];
  if (opts.live) for (const g of Object.values(opts.live)) atGate.push([g.ft, { t: g.t, h: g.ft }, g.items]);
  else {
    const list = opts.gates || [T.gate_hi_ft, T.gate_lo_ft];
    for (let i = 1; i < S.length && !(iGA >= 0 && i > iGA); i++) for (const g of list) if (S[i - 1].h >= g && S[i].h < g) {
      atGate.push([g, S[i], evGateItems(S[i], P, { level })]);
    }
  }
  if (P.retract) for (let i = 1; i < S.length && !(iGA >= 0 && i > iGA); i++) if (S[i - 1].h >= T.gear_ft && S[i].h < T.gear_ft && S[i].gear < 0.98) add('gear_up', S[i], S[i].gear, 0.98);
  if (opts.belly && !has('gear_up')) add('gear_up', { t: opts.belly.t, h: 0 }, opts.belly.gearPos, 0.98, { late: opts.belly.lever });
  const away = iGA >= 0 && !(iTD >= 0 && iTD < iGA);   // a go-around before any touchdown
  let unst300 = false;
  const upper = [], top = Math.max(...atGate.map(([g]) => g));   // the gates above 300 ft that failed (500 ft, in IMC 1,000 ft too), one finding; the first gate the flight came to
  for (const [g, x, items] of atGate) {
    const why = Object.keys(items).filter((k) => !items[k]);
    if (!why.length) continue;
    if (g === T.gate_lo_ft) { unst300 = true; add('unstable_300', x, why.length, 0, { why, gate: g, ga: away, top }); }
    else { upper.push({ ft: g, why }); add('unstable_500', x, why.length, 0, { why, gate: g, ga: away, gates: upper }); }
  }
  if (unst300 && td && !(iGA >= 0 && iGA < iTD)) add('continued_unstable', td, 1, 0);
  // landing flaps at the 300 ft gate, by the lever or the flaps themselves no longer at the touchdown
  const flapOf = (x) => Math.min(x.flapCmd ?? x.flap, x.flap), low = P.landFlap - 0.05;
  if (td && !away && flapOf(td) < low && atGate.some(([g, , it]) => g === T.gate_lo_ft && it.cfg) && !unst300) {
    let i = iTD; while (i > 0 && flapOf(S[i - 1]) < low) i--;
    add('unstable_300', S[i], flapOf(td), P.landFlap, { why: ['cfg'], gate: T.gate_lo_ft, moved: P.detent ? P.detent(flapOf(td)) : `${Math.round(100 * flapOf(td))}%` });
  }
  // deviations that last, on final
  const endA = away ? iGA : iTD >= 0 ? iTD : S.length;
  // opts.join: out of a circuit final is joined level and under the path after a long downwind, so low counts once the path
  // has been met, or when the aircraft goes on down below it (200 fpm, est)
  let cHi = 0, cLo = 0, cFast = 0, cSlow = 0, cSink = 0, cTrim = 0, cCarb = 0, met = !opts.join;
  for (let i = 0; i < endA; i++) {
    const x = S[i], dt = step(i);
    if (x.h > 1000 || x.h < 100 || x.vs > 200 || x.fin === false) { cHi = cLo = cFast = cSlow = 0; if (x.fin === false) met = !opts.join; }
    else {
      met ||= !(x.gsd < -gsMax);
      cHi = x.gsd != null && x.gsd > gsMax ? cHi + dt : 0; if (cHi) held(i, 'high_on_path', x, x.gsd, gsMax, { on: cHi >= T.dots_hold_s - 1e-6, ...path(x) });
      cLo = x.gsd != null && x.gsd < -gsMax && (met || x.vs < -200) ? cLo + dt : 0; if (cLo) held(i, 'low_on_path', x, x.gsd, -gsMax, { on: cLo >= T.dots_hold_s - 2 - 1e-6, ...path(x) });
      if (x.h < gateTop) {
        const [lo, hi] = evBand(x, P, level);
        cFast = x.ias > hi ? cFast + dt : 0; if (cFast) held(i, 'fast', x, x.ias - (hi - spdHi), spdHi, { on: cFast >= T.fast_hold_s - 1e-6, ias: x.ias, band: hi, top: gateTop });
        cSlow = x.ias < lo ? cSlow + dt : 0; if (cSlow) held(i, 'slow', x, x.ias - (lo - T.spd_lo), T.spd_lo, { on: cSlow >= T.slow_hold_s - 1e-6, ias: x.ias, band: lo });
      }
    }
    if (x.h < gateTop && x.h >= 100 && x.vs <= 200 && Math.abs(x.phi) > T.bank_final_deg) held(i, 'bank_final', x, x.phi, T.bank_final_deg);
    const sinkLim = x.h < T.sink_low_ft ? P.sinkLow ?? T.sink_low_fpm : T.sink_max_fpm;
    cSink = x.h < 1000 && x.h > 20 && x.vs < -sinkLim ? cSink + dt : 0; if (cSink) held(i, 'sink_high', x, x.vs, sinkLim, { on: cSink >= 2 - 1e-6 });
    cTrim = x.deTrim != null && x.h < T.trim_below_ft && Math.abs(x.deTrim) > T.trim_de_deg ? cTrim + dt : 0; if (cTrim) held(i, 'trim', x, x.deTrim, T.trim_de_deg, { on: cTrim >= T.trim_s - 1e-6 });
    if (!x.ar && x.h < T.skid_below_ft && Math.abs(x.beta) > T.skid_beta_deg && Math.abs(x.phi) > T.skid_bank_deg) held(i, 'skid_turn', x, x.beta, T.skid_beta_deg);
    cCarb = P.carb && x.carbHeat === false && x.thr < T.carb_thr && x.h < 1500 ? cCarb + dt : 0; if (cCarb >= T.carb_s - 1e-6) add('carb_heat', x, x.thr, T.carb_thr);
    if (x.mixture != null && x.mixture < T.mixture_rich && x.h < T.mixture_ft && x.h > 50) add('mixture', x, x.mixture, T.mixture_rich);
  }
  // stall margin, anywhere in the air
  for (const [i, x] of S.entries()) {
    if (!airborne(x)) continue;
    if (x.stallWarn && x.h > 20) add('stall_warning', x, x.ias, 20);   // the horn in the flare is normal
    if (x.h > 10 && x.ias < P.VS0 + T.stall_margin_kt) held(i, 'near_stall', x, x.ias, P.VS0 + T.stall_margin_kt, { far: -x.ias });
  }
  if (td) {
    // flare: the last 40 ft before the touchdown
    let iF = iTD; while (iF > 0 && S[iF - 1].h < 40) iF--;
    let cLev = 0, minH = Infinity, below3 = 0;
    const app = S.filter((x, i) => i < iTD && x.h <= 200 && x.h >= 50), vsApp = app.length ? app.reduce((a, x) => a + x.vs, 0) / app.length : -400;
    for (let i = iF; i < iTD; i++) {
      const x = S[i], dt = step(i);
      cLev = x.h > T.flare_high_ft && Math.abs(x.vs) < 100 ? cLev + dt : 0; if (cLev >= T.flare_hold_s - 1e-6) add('high_flare', x, x.h, T.flare_high_ft);
      if (x.h < 20) { minH = Math.min(minH, x.h); if (x.h - minH >= T.balloon_ft) held(i, 'balloon', x, x.h - minH, T.balloon_ft); }
      below3 = x.h < T.float_ft ? below3 + dt : 0; if (below3 >= T.float_s - 1e-6) add('float', x, below3, T.float_s);
      if (i && S[i - 1].h >= T.late_flare_ft && x.h < T.late_flare_ft && x.vs < T.late_flare_frac * vsApp && -td.vs > T.late_flare_td && !has('high_flare')) add('late_flare', x, x.vs, T.late_flare_frac * vsApp);
    }
    // touchdown
    const sink = -td.vs, long = evWindow(P.aim, level).to;
    if (sink > T.very_hard_fpm) add('very_hard_landing', td, sink, T.very_hard_fpm); else if (sink > T.hard_fpm) add('hard_landing', td, sink, T.hard_fpm);
    const nose = (x) => !!(x.wow[0] && !(x.wow[1] || x.wow[2])), crab = Math.abs(td.crab) > T.crab_td_deg;
    if (crab || Math.abs(td.latV) > T.drift_td_ms) add('side_load', td, crab ? td.crab : td.latV, crab ? T.crab_td_deg : T.drift_td_ms, { what: crab ? 'crab' : 'drift' });
    if (Math.abs(td.y) > T.cl_minor_m) add('off_centre', td, td.y, T.cl_minor_m);
    if (td.s < 0) add('short_landing', td, td.s, 0);
    if (td.halfWidth != null && Math.abs(td.y) > td.halfWidth) add('excursion', td, td.y, td.halfWidth, { td: true });
    if (td.len != null && td.s > td.len) add('excursion', td, td.s, td.len, { td: true, over: true });
    if (td.s > long) add('long_landing', td, td.s, long);
    // bounces
    let nB = 0, air = 0, peak = 0, firstNose = nose(td);
    for (let i = iTD + 1; i < S.length; i++) {
      const x = S[i];
      if (airborne(x)) { air += step(i); peak = Math.max(peak, x.h); }
      else { if (air >= T.bounce_s - 1e-6 && peak >= T.bounce_ft) { nB++; if (nose(x)) firstNose = true; } air = 0; peak = 0; }
      if (air >= T.bounce_s - 1e-6 && x.h >= T.bounce_big_ft && !(iGA > iTD)) add('bounce_big', x, x.h, T.bounce_big_ft);   // unless it became a go-around
    }
    if (nB >= 1) add('bounce', td, nB, 0);
    if (nB >= 2 && firstNose) add('porpoise', td, nB, 0); else if (nose(td)) add('nose_first', td, 1, 0);
    // rollout, from half a second after the touchdown
    let cAil = 0;
    for (let i = iTD + 1; i < S.length; i++) {
      const x = S[i]; if (x.t < td.t + 0.5 - 1e-6) continue;
      if (airborne(x)) { cAil = 0; continue; }
      const hd = Math.abs(x.crab) > T.dir_hdg_deg, out = Math.abs(x.y) > T.dir_off_m && x.latV * x.y > 0, lat = out ? T.dir_latv_ms : T.dir_back_ms;   // out: leaving the centre line
      if (x.gs > T.dir_min_gs && (hd || Math.abs(x.latV) > lat)) held(i, 'dir_control', x, hd ? x.crab : x.latV, hd ? T.dir_hdg_deg : lat, { what: hd ? 'crab' : out ? 'drift' : 'back', far: hd ? Math.abs(x.crab) / T.dir_hdg_deg : Math.abs(x.latV) / lat });   // degrees against m/s: by how many times its limit
      if (x.halfWidth != null && Math.abs(x.y) > x.halfWidth) add('excursion', x, x.y, x.halfWidth);
      const off = ev.find((e) => e.id === 'excursion');   // one finding: an earlier one, off the edge or at the touchdown, stays as it is
      if (x.len != null && x.s > x.len && (!off || off.what === 'roll')) held(i, 'excursion', x, x.s, x.len, { over: true, what: 'roll' });
      cAil = x.gs > T.ail_rollout_gs && Math.abs(x.xw || 0) > T.ail_xw_kt && x.da != null && Math.sign(x.da) !== Math.sign(x.xw) ? cAil + step(i) : 0; if (cAil >= 2 - 1e-6) add('aileron_rollout', x, x.da, 0);
      if (x.brake > 0.5 && (x.ias > T.brake_hi_frac * P.Vapp || !x.wow[0])) add('brake_fast', x, x.ias, T.brake_hi_frac * P.Vapp);
    }
  }
  if (iGA >= 0) {
    const g = S[iGA], j = S.findIndex((x) => x.t >= g.t - 5 - 1e-6), how = opts.ga || {};
    if (unst300 && g.h < T.ga_late_ft) add('ga_late', g, g.h, T.ga_late_ft);
    let up = -Infinity; for (let i = j; i <= iGA; i++) if (S[i].thr < 0.5) up = Math.max(up, S[i].theta - S[j].theta);
    if (up >= T.ga_pitch_deg && !how.at) add('ga_pitch_first', g, up, T.ga_pitch_deg);
    let climbed = false, k = 0;
    for (let i = iGA; i < S.length; i++) {
      const x = S[i], age = x.t - g.t;
      if (age <= 5 && x.vs > 100) climbed = true;
      while (S[k].t < x.t - T.ga_flap_s) k++;
      // by the lever (flapCmd), not the flaps: the motors take longer than ga_flap_s for that much travel (plan G3)
      const dump = (S[k].flapCmd ?? S[k].flap) - (x.flapCmd ?? x.flap); if (x.h < T.ga_flap_ft && dump > 0.7) add('ga_flaps_dump', x, dump, 0.7);
      if (P.carb && age > 5 && age < 6 && x.carbHeat === true) add('carb_heat_ga', x, 1, 0);
    }
    if (!climbed && !how.climb) add('ga_no_climb', { t: g.t + 5, h: g.h }, 0, 100);
  }
  // takeoff and climb: a series that starts at rest on the wheels
  if (S[0].wow && S[0].wow[0] && S[0].gs < 5) {
    const iLO = S.findIndex((x, i) => i > 0 && airborne(x));
    for (let i = 0; i < (iLO < 0 ? S.length : iLO); i++) if (S[i].theta > T.rot_pitch_deg && S[i].ias < P.VR - T.rot_early_kt) { add('rotate_early', S[i], S[i].ias, P.VR - T.rot_early_kt); break; }
    let cV = 0;
    for (let i = 0; i < S.length; i++) { const x = S[i], off = x.ias < P.VY + T.vy_lo || x.ias > P.VY + T.vy_hi; cV = x.h >= T.vy_from_ft && x.h <= T.vy_to_ft && x.vs >= 100 && off ? cV + step(i) : 0; if (cV >= 3 - 1e-6) add('vy_hold', x, x.ias - P.VY, 0); }
  }
  return ev.sort((a, b) => EV_SEV[b.sev] - EV_SEV[a.sev] || a.t - b.t);
}

// The landing score: sink 40, position 25, centre line 15, speed 10, attitude 10, less the points of the findings (side_load
// and nose_first are already in the attitude), capped after a serious one. The speed is judged over the threshold (50 ft of
// wheel height, opts.v50 or the series): Vapp −5 (Vref −5 where the schedule has come down to it) to +10 or +5 kt; a
// touchdown above Vapp − 5 kt is too fast for full marks. opts.caps: caps the flight's own events add ({ crash, … }).
const EV_CAPS = { off: 20, excursion: 15, wingtip: 30, crash: 35 }, EV_IN_ATT = ['side_load', 'nose_first'];
function evScore(S, P, ev, opts = {}) {
  const T = EV_TH, level = opts.level || 'ppl', iTD = evTouchdown(S);
  if (iTD < 0) return null;
  const td = S[iTD], sink = -td.vs, W = evWindow(P.aim, level), d = td.s - P.aim, cl = Math.abs(td.y), parts = [];
  const push = (k, pts, max) => parts.push({ k, pts, max });
  push('sink', sink <= 180 ? 40 : sink <= T.hard_fpm ? lerp(40, 30, (sink - 180) / 180) : sink <= T.very_hard_fpm ? lerp(30, 10, (sink - T.hard_fpm) / 240) : 0, 40);
  push('pos', td.s < 0 ? 0 : td.s >= W.from && td.s <= W.to ? 25 : d >= -100 && d <= 250 ? 18 : d <= 400 ? 10 : 0, 25);
  push('cl', cl <= 2 ? 15 : cl <= T.cl_minor_m ? 12 : cl <= T.cl_major_m ? 6 : 0, 15);
  const v = opts.v50 || S.find((x, i) => i > 0 && S[i - 1].h >= 50 && x.h < 50) || td, [lo, hi] = evBand(v, P, level), top = hi - evLevel(level).hi;
  const in50 = v.ias >= lo && v.ias <= hi, tdMax = P.Vapp + T.spd_lo;
  push('spd', in50 && td.ias <= tdMax ? 10 : v.ias >= lo - 5 && v.ias <= top + 15 ? 6 : 2, 10);
  Object.assign(parts[parts.length - 1], { in50, lo, hi, tdMax });   // for the page: which of the two speeds cost the points
  const nose = td.wow[0] && !(td.wow[1] || td.wow[2]), three = (x, a, b, p) => (Math.abs(x) <= a ? p : Math.abs(x) <= b ? p / 2 : 0);
  push('att', Math.max(0, three(td.phi, 3, 6, 4) + three(td.crab, 3, 6, 3) + three(td.latV, 0.8, T.drift_td_ms, 3) - (nose ? 5 : 0)), 10);
  const ded = ev.reduce((a, e) => a + (EV_IN_ATT.includes(e.id) ? 0 : EV_RULES[e.id].pts), 0);
  const is = (id) => ev.some((e) => e.id === id), caps = opts.caps || {};
  let total = Math.max(0, parts.reduce((a, p) => a + p.pts, 0) - ded);
  if (is('short_landing')) total = Math.min(total, 20);
  if (is('excursion')) total = Math.min(total, 15);
  if (is('very_hard_landing')) total = Math.min(total, 35);
  const critical = ev.some((e) => e.sev === 'critical');
  if (critical) total = Math.min(total, 40);
  for (const k in EV_CAPS) if (caps[k]) total = Math.min(total, EV_CAPS[k]);
  total = Math.round(total);
  const pass = total >= 60 && !critical && !Object.values(caps).some(Boolean);
  return { total, grade: total >= 90 ? 'ดีเยี่ยม' : total >= 75 ? 'ดี' : total >= 60 ? 'ผ่าน' : 'ต้องฝึกเพิ่ม', parts, ded, pass };
}

// For the page: the texts of a finding with the points it costs, and which few to show first. A finding that only repeats a worse one waits in the rest.
const evText = (e) => { const r = EV_RULES[e.id]; return { title: typeof r.th === 'function' ? r.th(e) : r.th, seen: r.seen ? r.seen(e) : '', fix: typeof r.fix === 'function' ? r.fix(e) : r.fix, ded: EV_IN_ATT.includes(e.id) ? 0 : r.pts }; };
// The points of a row of the debrief, with a decimal where there is one: whole numbers alone could miss the total by a point
const evPts = (p) => evN(Math.max(0, p), Number.isInteger(+(+p).toFixed(1)) ? 0 : 1);
// Why the PAPI read low over the threshold (Evaluator.papiWhy), in Thai: its place, an aircraft that was low, or both; '' for
// neither. That the PAPI was right is said only where an eye on the path would have seen 2 white
function evPapiTh(w) {
  if (!w || !(w.low || (w.place && w.ils))) return '';
  const was = `ก่อนถึงหัวทางวิ่งเครื่องต่ำกว่าแนวร่อน ${evN(w.under, 1)} จุด ครั้งหน้า`, note = `ช่วงท้าย PAPI แสดงต่ำได้แม้อยู่ตรงแนวร่อน เพราะ MEHT สูงกว่าแนว`;
  if (!w.place) return `PAPI บอกถูก: ${was}เห็นแดงมากกว่าขาวให้เพิ่มกำลังพร้อมยกหัวเล็กน้อย`;
  return (w.low ? `${was}ให้เพิ่มกำลังพร้อมยกหัวเล็กน้อย · ` : '') + (w.ils ? `บน ILS ${note} ILS ให้ยึด ILS` : `${note}ร่อน`);
}
// Why the simulator called it a crash (Flight.tick: over 900 fpm, 40° of bank or 12° nose down on the ground, or down without the gear locked), in Thai
// (lever 0 with the gear part of the way: it was raised)
const evCrash = (e) => ({ sink: `กระแทกพื้นแรงเกินไป ${evN(-e.vsFpm)} fpm`, bank: `เครื่องพลิกบนพื้น เอียง ${evN(Math.abs(e.bank))}°`, nose: `หัวเครื่องทิ่มพื้น ก้ม ${evN(-e.pitch)}°`, gear: `${!(e.gearPos > 0) ? 'ล้อไม่ได้กาง' : e.lever === 0 ? 'เก็บล้อก่อนแตะพื้น' : 'ล้อยังกางไม่สุด'} ตัวเครื่องจึงครูดพื้น` }[e.why] || 'กระแทกพื้น');
// A speed limit of the flaps or the gear exceeded (event 'over', Flight.watchLimits; plan G3), in Thai: told, not scored
const evOver = (e) => `เร็วเกิน ${e.lim === 'vfe' ? `VFE ของแฟลป ${e.name}` : e.lim === 'vle' ? 'VLE ขณะกางล้ออยู่' : `VLO ขณะล้อกำลัง${e.down ? 'กาง' : 'เก็บ'}`} (${evN(e.limit)} kt): ถึง ${evN(e.ias)} kt ที่ความสูง ${evN(e.h)} ft นาน ${evN(e.s, 1)} วินาที`;
// The research (§08.7.2) wants a go-around after a failed gate praised: '' unless one was flown, before any touchdown and not late
const evPraise = (ga, gates, ev) => (ga && !ga.after && Object.values(gates).some((g) => !g.ok) && !ev.some((e) => e.id === 'ga_late') ? 'แนวร่อนยังไม่เสถียรแล้วเลือก go-around คือการตัดสินใจที่ถูกต้อง' : '');
// a deviation in dots as words: the side, never a sign or -0.0 (locDots + = right of the centre line, gsDots + = above the path)
function evDev(d, plus, minus) { const n = Math.abs(d).toFixed(1); return n === '0.0' ? 'ตรงแนว' : `${d > 0 ? plus : minus} ${n} จุด`; }
const EV_COVERS = { continued_unstable: ['unstable_300', 'unstable_500'], unstable_300: ['unstable_500'], near_stall: ['stall_warning', 'slow'], bounce_big: ['bounce'], porpoise: ['bounce', 'bounce_big'], very_hard_landing: ['late_flare'], excursion: ['dir_control'] };
function evHead(ev, n = 3) {
  const covered = new Set(ev.flatMap((e) => (e.over ? (e.td ? ['long_landing'] : []) : e.td ? ['off_centre'] : EV_COVERS[e.id] || []))), head = ev.filter((e) => !covered.has(e.id)).slice(0, n);
  return { head, rest: ev.filter((e) => !head.includes(e)) };
}
// ICAO Annex 14 Vol I Table 5-2 (PAPI and APAPI): wheel clearance over the threshold, m, wanted and minimum, by the height
// of the eye above the wheels in the approach attitude (research round 3 §3.5.8, T-D-22)
const evEyeWheel = (h1) => (h1 < 3 ? { want: 6, min: 3 } : h1 < 5 ? { want: 9, min: 4 } : h1 < 8 ? { want: 9, min: 5 } : { want: 9, min: 6 });
