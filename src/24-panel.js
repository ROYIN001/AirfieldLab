// ── What the instruments read ──
// panelState(fl, o) turns a Flight into the one plain object every cockpit screen is drawn from (81-panel-kit.js,
// 82-panel-ga.js, 83-panel-jet.js). Pure: no THREE, no DOM, nothing here moves the aircraft. Only its functions use names
// of later files. Signs are the pilot's: + pitch up, + roll right, + slip = ball to the right, + loc = aircraft right of the
// centre line, + gs = aircraft above the path (the pointer goes the other way, as on the real scale).
//
// The markings of the light types are their flight manuals' (research round 2, docs/research/02-light-aircraft/, reference
// codes in brackets; the engine bands from the manuals named at PN_ENG). The trainer is fictional, so its limits are ours.
// Speeds in the HUD's unit: KIAS, the airliners KCAS. vfe, vle and vlo stand here only until AC.levers gives them.
//   white, green: arcs [from, to]; v: reference speeds by the letter their flag carries; fuel: at the start of a flight, left
//   and right, and what a side holds (ค่าประมาณ); eng: a row of PN_ENG
const PN_TYPE = {
  // ค่าประมาณ throughout. A turbine aeroplane has a VMO instead of VNO and VNE (14 CFR 23.1505(c) before 2017): no yellow arc
  trainer: { kind: 'turboprop', eng: 'pt6', vmo: 270, vle: 150, vlo: 150, vfe: [180, 150], v: { X: 100, Y: 139, G: 113 }, fuel: [120, 120, 200], fu: 'kg' },
  // [LC1][LC6]: POH fig. 2-2; the red low-speed arc of the Nav III tape ends where the white one starts
  c172s: { kind: 'prop', eng: 'io360s', white: [40, 85], green: [48, 129], vno: 129, vne: 163, v: { R: 51, X: 62, Y: 74, G: 68 }, fuel: [17, 17, 26.5], fu: 'gal' },
  // [LE1][LE2][LE3]
  c172r: { kind: 'prop', eng: 'io360r', white: [33, 85], green: [44, 129], vno: 129, vne: 163, v: { R: 51, X: 60, Y: 79, G: 65 }, fuel: [17, 17, 26.5], fu: 'gal' },
  // [LD1][LD6][LD8]
  da40_180: { kind: 'prop', eng: 'io360m', white: [49, 91], green: [52, 129], vno: 129, vne: 178, v: { R: 59, X: 67, Y: 67, G: 76 }, fuel: [13, 13, 20], fu: 'gal' },
  da40d: { kind: 'prop', eng: 'tae', white: [49, 91], green: [52, 129], vno: 129, vne: 178, v: { R: 59, X: 66, Y: 66, G: 73 }, fuel: [10, 10, 14], fu: 'gal' },
  // [LT2] §2.3 and [LT3]; the red radial at VMCA and the blue one at VYSE
  da42ng: { kind: 'twin', eng: 'ae300', white: [62, 113], green: [69, 151], vno: 151, vne: 188, vle: 188, vlo: 188, vmca: 76, vyse: 85, v: { R: 76, X: 77, Y: 90, G: 85 }, fuel: [18, 18, 25], fu: 'gal' },
  da42_tae125: { kind: 'twin', eng: 'tae', white: [57, 111], green: [64, 155], vno: 155, vne: 194, vle: 194, vlo: 194, vmca: 68, vyse: 82, v: { R: 72, X: 79, Y: 79, G: 82 }, fuel: [18, 18, 25], fu: 'gal' },
  // Research round 3 (docs/research/03-airliners/, speeds.*): VMO/MMO, VLE, VLO. Landing fuel: ค่าประมาณ
  a320ceo: { kind: 'jet', eng: 'cfm56_5b6', vmo: 350, mmo: 0.82, vle: 280, vlo: 250, fuel: [2400, 2400, 6100], fu: 'kg' },
  a321ceo: { kind: 'jet', eng: 'cfm56_5b3', vmo: 350, mmo: 0.82, vle: 280, vlo: 250, fuel: [2600, 2600, 6100], fu: 'kg' },
  a320neo: { kind: 'jet', eng: 'leap1a26', vmo: 350, mmo: 0.82, vle: 280, vlo: 250, fuel: [2300, 2300, 6100], fu: 'kg' },
  a321neo: { kind: 'jet', eng: 'leap1a32', vmo: 350, mmo: 0.82, vle: 280, vlo: 250, fuel: [2500, 2500, 6100], fu: 'kg' },
  a330_300: { kind: 'jet', eng: 'trent772', vmo: 330, mmo: 0.86, vle: 250, vlo: 250, fuel: [6000, 6000, 38000], fu: 'kg' },
  b737_800: { kind: 'jet', eng: 'cfm56_7b26', vmo: 340, mmo: 0.82, vle: 320, vlo: 270, fuel: [2300, 2300, 3900], fu: 'kg' },
  atr72_600: { kind: 'turboprop', eng: 'pw127m', vmo: 250, mmo: 0.55, vle: 185, vlo: 170, fuel: [750, 750, 2500], fu: 'kg' },
};

// ── Engine figures ──
// The sim has no engine model yet (plan F3): thrust follows the throttle at once. What the gauges show comes from the throttle
// through a first-order lag of the engine's kind (tau, s), from the airspeed where the propeller has a fixed pitch, and from
// curves fitted to a few published points. All of it is an estimate, ค่าประมาณ, and changes nothing in the flight; PN_NOTE_TH
// says so on the page. gauges: what the type's engine page shows, in its order: { k, label, unit, lo, hi, dp, bands: [from, to,
// colour] } with the colours g green, y yellow, r red, w white. Limits and bands by source:
//  - IO-360-L2A: 172S Nav III handbook, fig. 2-3 (copy at txwg.cap.gov): tachometer green 2,100 to 2,500 rpm (sea level), red
//    2,700; oil temperature green 100–245 °F; oil pressure red under 20 and over 115, green 50–90 psi; fuel flow green to 12 GPH;
//    vacuum green 4.5–5.5 inHg; fuel yellow under 5 gal a side. The 172R's is rated at 2,400 rpm; its green from 1,900 is an estimate
//  - IO-360-M1A: DA40 180 flight manual §2.5: MAP green 13–30 inHg, rpm green 500–2,400, yellow to 2,700; oil temperature green
//    149–230, red over 245 °F; cylinder head green 150–475, red over 500 °F; oil pressure red under 25, green 56–95, red over 97 psi
//  - AE300: DA42 NG flight manual 7.01.15-E §2.5: load green to 92 %, rpm green to 2,100, red over 2,300; oil pressure red under
//    1.5, green 2.5–6.0, red over 6.5 bar; oil green 50–125, red over 140 °C; coolant green 60–95, red over 105 °C; gearbox green
//    35–115, red over 120 °C
//  - TAE 125: the same page; its limits (rpm 2,300, oil 1.0–6.5 bar and 140 °C, coolant 105 °C, gearbox 120 °C) from the type's
//    published limitations, the yellow and green edges taken from the AE300 (ค่าประมาณ)
//  - PT6A trainer: docs/research/01-flight-physics/04-turboprop.md: Np 2,000 rpm, ITT limit 800 °C, Ng = 60 + 40·(P/Pmax)^(1/2.7)
//  - PW127M: 03-airliners/01-atr72-600.md: TQ 90 % at take-off, limit 106.3 %; Np 100 % = 1,200 rpm; NH 62–102.7 %; ITT 765 / 800 °C
//  - jets: 03-airliners/06-jet-engines.md (EASA type certificate sheets for the limits, ICAO emissions databank for the fuel
//    flow at 7, 30, 85 and 100 % thrust, kg/s); N1 from the thrust fraction with the exponent ½, idle speeds from the same file
const pnArc = (k, label, unit, lo, hi, dp, bands) => ({ k, label, unit, lo, hi, dp, bands });
const PN_G = {
  oilF: pnArc('oilt', 'OIL TEMP', '°F', 75, 250, 0, [[100, 245, 'g'], [245, 250, 'r']]),
  oilPsi: pnArc('oilp', 'OIL PRES', 'PSI', 0, 120, 0, [[0, 20, 'r'], [50, 90, 'g'], [115, 120, 'r']]),
  loadPct: pnArc('load', 'LOAD', '%', 0, 100, 0, [[0, 92, 'g'], [92, 100, 'y']]),
  dRpm: pnArc('rpm', 'RPM', '', 0, 2500, 0, [[0, 2100, 'g'], [2100, 2300, 'y'], [2300, 2500, 'r']]),
  ffGal: (hi) => pnArc('ff', 'FFLOW', 'GPH', 0, hi, 1, []),
  oilBar: (lo) => pnArc('oilp', 'OIL PRES', 'BAR', 0, 7, 1, [[0, lo, 'r'], [lo, 2.5, 'y'], [2.5, 6, 'g'], [6, 6.5, 'y'], [6.5, 7, 'r']]),
  oilC: pnArc('oilt', 'OIL TEMP', '°C', 0, 150, 0, [[0, 50, 'y'], [50, 125, 'g'], [125, 140, 'y'], [140, 150, 'r']]),
  coolC: pnArc('cool', 'COOLANT', '°C', 0, 115, 0, [[0, 60, 'y'], [60, 95, 'g'], [95, 105, 'y'], [105, 115, 'r']]),
  boxC: pnArc('gbox', 'GEARBOX', '°C', 0, 130, 0, [[0, 35, 'y'], [35, 115, 'g'], [115, 120, 'y'], [120, 130, 'r']]),
};
const pnDiesel = (o) => ({ law: 'diesel', tau: 0.5, gauges: [PN_G.loadPct, PN_G.dRpm, PN_G.ffGal(10), PN_G.oilBar(o.oilLo), PN_G.oilC, PN_G.coolC, PN_G.boxC], ...o });
const pnJet = (o) => ({ law: 'jet', tau: 1.2, ...o, gauges: [
  pnArc('n1', 'N1', '%', 0, 110, 1, [[o.n1Red, 110, 'r']]), pnArc(o.tgt ? 'tgt' : 'egt', o.tgt ? 'TGT' : 'EGT', '°C', 0, o.egtRed * 1.1, 0, [[o.egtMct, o.egtRed, 'y'], [o.egtRed, o.egtRed * 1.1, 'r']]),
  pnArc('n2', 'N2', '%', 0, 120, 1, [[o.n2Red, 120, 'r']]), pnArc('ff', 'FF', 'KG/H', 0, o.ff[3] * 3960, 0, []), pnArc('oilp', 'OIL PRESS', 'PSI', 0, 100, 0, [[0, 13, 'r'], [13, 100, 'g']]), pnArc('oilt', 'OIL TEMP', '°C', 0, 165, 0, [[0, 140, 'g'], [140, 155, 'y'], [155, 165, 'r']])] });
const PN_ENG = {
  io360s: { law: 'fixed', tau: 0.35, hp: 180, nr: 2700, CP: 0.062, Jz: 1.05, D: 1.93, idle: 650, gauges: [pnArc('rpm', 'RPM', '', 0, 3000, 0, [[2100, 2500, 'g'], [2700, 3000, 'r']]), pnArc('ff', 'FFLOW', 'GPH', 0, 20, 1, [[0, 12, 'g']]), PN_G.oilPsi, PN_G.oilF, pnArc('egt', 'EGT', '°F', 900, 1600, 0, []), pnArc('vac', 'VAC', 'inHg', 3, 7, 1, [[4.5, 5.5, 'g']])] },
  io360r: { law: 'fixed', tau: 0.35, hp: 160, nr: 2400, CP: 0.0779, Jz: 1.05, D: 1.905, idle: 650, gauges: [pnArc('rpm', 'RPM', '', 0, 3000, 0, [[1900, 2400, 'g'], [2400, 3000, 'r']]), pnArc('ff', 'FFLOW', 'GPH', 0, 20, 1, [[0, 11, 'g']]), PN_G.oilPsi, PN_G.oilF, pnArc('egt', 'EGT', '°F', 900, 1600, 0, []), pnArc('vac', 'VAC', 'inHg', 3, 7, 1, [[4.5, 5.5, 'g']])] },
  // constant speed: the governor holds the 2,700 rpm of the landing check until the blades are on their low-pitch stop, a fixed pitch from there
  io360m: { law: 'governed', tau: 0.35, hp: 180, nr: 2700, CP: 0.045, Jz: 0.7, D: 1.8, idle: 650, gauges: [pnArc('map', 'MAN IN', 'inHg', 10, 32, 1, [[13, 30, 'g']]), pnArc('rpm', 'RPM', '', 0, 3000, 0, [[500, 2400, 'g'], [2400, 2700, 'y'], [2700, 3000, 'r']]), pnArc('ff', 'FFLOW', 'GPH', 0, 25, 1, [[1, 20, 'g']]), pnArc('oilt', 'OIL TEMP', '°F', 75, 260, 0, [[149, 230, 'g'], [230, 245, 'y'], [245, 260, 'r']]), pnArc('oilp', 'OIL PRES', 'PSI', 0, 110, 0, [[0, 25, 'r'], [25, 55, 'y'], [55, 95, 'g'], [95, 97, 'y'], [97, 110, 'r']]), pnArc('cht', 'CHT', '°F', 100, 550, 0, [[150, 475, 'g'], [475, 500, 'y'], [500, 550, 'r']]), pnArc('egt', 'EGT', '°F', 900, 1600, 0, [])] },
  // rpm the automatic propeller control holds at a load, %; ff at full load, US gal/h an engine
  ae300: pnDiesel({ rpm: [[0, 20, 50, 75, 92, 100], [740, 1250, 1800, 2000, 2100, 2300]], ff: 9.2, D: 1.87, oilLo: 1.5 }),
  tae: pnDiesel({ rpm: [[0, 20, 50, 75, 90, 100], [890, 1300, 1800, 2050, 2200, 2300]], ff: 7.7, D: 1.87, oilLo: 1 }),
  pt6: { law: 'turboprop', tau: 0.6, trq: 100, npMax: 2000, npGi: 1150, ng: [64, 52, 100], itt: [560, 785], ff: [62, 260], gauges: [pnArc('trq', 'TRQ', '%', 0, 120, 0, [[0, 100, 'g'], [100, 120, 'r']]), pnArc('itt', 'ITT', '°C', 200, 900, 0, [[400, 760, 'g'], [760, 800, 'y'], [800, 900, 'r']]), pnArc('ng', 'Ng', '%', 0, 110, 1, [[60, 101.5, 'g'], [101.5, 110, 'r']]), pnArc('np', 'Np', 'RPM', 0, 2400, 0, [[1900, 2000, 'g'], [2050, 2400, 'r']]), pnArc('ff', 'FF', 'KG/H', 0, 300, 0, []), pnArc('oilp', 'OIL P', 'PSI', 0, 120, 0, [[0, 40, 'r'], [40, 85, 'y'], [85, 105, 'g'], [105, 120, 'r']]), pnArc('oilt', 'OIL T', '°C', 0, 110, 0, [[10, 99, 'g'], [99, 110, 'r']])] },
  pw127m: { law: 'turboprop', set: { mode: 'TO', trq: 90 }, tau: 0.8, trq: 90, npMax: 100, npGi: 71, ng: [70, 63, 100], itt: [470, 750], ff: [110, 520], gauges: [pnArc('trq', 'TQ', '%', 0, 120, 1, [[0, 100, 'g'], [106.3, 120, 'r']]), pnArc('np', 'NP', '%', 0, 120, 1, [[62.5, 101, 'g'], [101, 120, 'r']]), pnArc('itt', 'ITT', '°C', 0, 1000, 0, [[300, 765, 'g'], [765, 800, 'y'], [800, 1000, 'r']]), pnArc('ng', 'NH', '%', 0, 120, 1, [[62, 102.7, 'g'], [102.7, 120, 'r']]), pnArc('ff', 'FF', 'KG/H', 0, 700, 0, []), pnArc('oilp', 'OIL PRESS', 'PSI', 0, 100, 0, [[0, 40, 'r'], [40, 55, 'y'], [55, 65, 'g']]), pnArc('oilt', 'OIL TEMP', '°C', -40, 150, 0, [[45, 125, 'g'], [125, 140, 'y'], [140, 150, 'r']])] },
  // n1, n2: [ground idle, flight idle, take-off], %
  cfm56_5b6: pnJet({ n1: [18.9, 29, 95], n2: [59.4, 61, 98], n1Red: 104, n2Red: 105, egt: [430, 880], egtMct: 915, egtRed: 950, ff: [0.095, 0.279, 0.8, 0.965] }),
  cfm56_5b3: pnJet({ n1: [18.9, 29, 98], n2: [59.4, 61, 100], n1Red: 104, n2Red: 105, egt: [440, 915], egtMct: 915, egtRed: 950, ff: [0.113, 0.369, 1.153, 1.462] }),
  cfm56_7b26: pnJet({ n1: [20, 31, 98], n2: [58, 61, 99], n1Red: 104, n2Red: 105, egt: [430, 890], egtMct: 925, egtRed: 950, ff: [0.108, 0.331, 0.986, 1.213] }),
  leap1a26: pnJet({ n1: [18, 26, 88], n2: [57, 59, 104], n1Red: 101, n2Red: 116.5, egt: [440, 960], egtMct: 1025, egtRed: 1060, ff: [0.091, 0.244, 0.71, 0.861] }),
  leap1a32: pnJet({ n1: [18, 26, 94], n2: [57, 59, 108], n1Red: 101, n2Red: 116.5, egt: [450, 1000], egtMct: 1025, egtRed: 1060, ff: [0.098, 0.284, 0.869, 1.062] }),
  trent772: pnJet({ tgt: true, n1: [22.7, 30, 95], n2: [62.4, 64, 97], n3: [58, 62, 96], n1Red: 99, n2Red: 103.3, egt: [420, 820], egtMct: 850, egtRed: 900, ff: [0.27, 0.821, 2.53, 3.139] }),
};
const PN_NOTE_TH = 'ค่าเครื่องยนต์ เชื้อเพลิง และอุณหภูมิบนจอเป็นค่าประมาณจากตำแหน่งคันเร่ง (ยังไม่มีแบบจำลองเครื่องยนต์)';

// the turning rate, rev/s, of a propeller whose blades stand at a fixed pitch: the engine's torque T (N m) against
// Cp = CP·(1 − (J / Jz)⁴), J = V / (nD), so n² = x solves x − (V / (D·Jz))⁴ / x = 2πT / (ρD⁵CP); with no torque it windmills at J = Jz
function pnFixedN(E, trq, V, rho) {
  const K = 2 * Math.PI * trq / (rho * E.D ** 5 * E.CP), a = (Math.max(V, 0) / (E.D * E.Jz)) ** 4;
  return Math.sqrt((K + Math.sqrt(K * K + 4 * a)) / 2);
}
// figures of one engine into e, the slow ones (metal, oil, water) as the values they settle at into w: u the throttle after its lag, 0 (idle) … 1; c: { V (TAS, m/s), rho, p (Pa), ground }
function pnEngine(E, e, u, c, w) {
  const full = E.hp * 745.7 / (2 * Math.PI * E.nr / 60);   // N m at the rating
  if (E.law === 'fixed' || E.law === 'governed') {
    const n = pnFixedN(E, full * u * c.rho / 1.225, c.V, c.rho) * 60, gov = E.law === 'governed' ? E.nr : Infinity;
    e.rpm = clamp(Math.max(n, E.idle), E.idle, gov);
    const hp = E.hp * u * (c.rho / 1.225) * e.rpm / E.nr, amb = c.p / 3386.39;   // inHg
    if (gov < Infinity) e.map = lerp(12, amb - 0.4, Math.min(1, u ** 0.85));
    e.ff = 1.2 + 0.075 * hp;                                  // about 0.45 lb/hp h, 6 lb a gallon, and the idle flow
    e.egt = lerp(1080, 1390, smoothstep(0, 0.75, u)) - 60 * smoothstep(0.8, 1, u);   // rich at full power
    w.cht = 255 + 135 * u; w.oilt = 168 + 28 * u; e.oilp = clamp(28 + 50 * smoothstep(600, 1700, e.rpm), 0, 90);
    e.vac = clamp(3.6 + 1.5 * smoothstep(700, 1300, e.rpm), 0, 5.2); e.volts = 28; e.amps = 4;
  } else if (E.law === 'diesel') {
    e.load = 100 * u; const mill = c.V / (0.75 * E.D) * 60;   // the airflow keeps the blades turning at their fine stop
    e.rpm = clamp(Math.max(table1(E.rpm[0], E.rpm[1], e.load), Math.min(mill, 1950)), 0, 2300);
    e.ff = 0.5 + (E.ff - 0.5) * u ** 1.05; e.oilp = 2.4 + 2.6 * smoothstep(700, 1900, e.rpm); w.oilt = 84 + 20 * u; w.cool = 80 + 9 * u; w.gbox = 58 + 26 * u;
    e.volts = 28.1; e.amps = 18;
  } else if (E.law === 'turboprop') {
    e.trq = E.trq * u; e.np = c.ground && u < 0.12 ? lerp(E.npGi, E.npMax, smoothstep(0.02, 0.12, u)) : E.npMax;
    e.ng = Math.max(c.ground ? E.ng[1] : E.ng[0], 60 + (E.ng[2] - 60) * u ** (1 / 2.7)); e.itt = lerp(E.itt[0], E.itt[1], u ** 1.15);
    e.ff = lerp(E.ff[0], E.ff[1], u); e.oilp = E.npMax === 100 ? 60 : 92 + 6 * smoothstep(60, 80, e.ng); w.oilt = 62 + 14 * u; e.volts = 28; e.amps = 60;
  } else {
    const i = c.ground ? 0 : 1; e.n1 = Math.max(E.n1[i], E.n1[0] + (E.n1[2] - E.n1[0]) * Math.sqrt(u)); e.n2 = E.n2[i] + (E.n2[2] - E.n2[i]) * u ** 0.42;
    if (E.n3) e.n3 = E.n3[i] + (E.n3[2] - E.n3[i]) * u ** 0.42;
    e[E.tgt ? 'tgt' : 'egt'] = E.egt[0] + (E.egt[1] - E.egt[0]) * u ** 1.35; e.ff = 3600 * table1([0.05, 0.3, 0.85, 1], E.ff, u);
    e.oilp = 28 + 26 * smoothstep(55, 95, e.n2); w.oilt = 88 + 18 * u; e.vib = 0.2 + 0.5 * u; e.oilq = 15.5;
  }
}

// What P engines have burnt from the start of the flight to now, worked out from its Recorder (10 Hz): for a cockpit that is first read later on, as in a replay
function pnBurnt(E, fl, P) {
  const ac = fl.ac, idle = AC.idle || 0, e = {}, w = {}; let used = 0, u = null, was = 0; if (!fl.rec) return 0;
  for (const p of fl.rec.f) {
    if (p.t > ac.t) break; const dt = p.t - was, x = clamp((p.thr - idle) / (1 - idle), 0, 1), air = ac.atm(p.h); was = p.t; u = u === null ? x : u + (x - u) * (1 - Math.exp(-dt / E.tau));
    pnEngine(E, e, u, { V: iasToCas(AC.kias, p.fl, p.ias) * KT * Math.sqrt(RHO0 / air.rho), rho: air.rho, p: air.p, ground: p.wow > 0 }, w); used += P * e.ff * dt / 3600;
  }
  return used;
}

// the lever table when AC.levers is missing (a flight from before the levers): the card's own detents
function pnLevers(card, T) {
  const D = card && card.aero.flaps.detents.v, full = D && D.reduce((a, d) => (d.flap_deg > a.flap_deg ? d : a)), lay = card && card.gear && card.gear.layout ? card.gear.layout.v : '';
  const flaps = D ? D.map((d, i) => ({ name: String(d.name), label: String(d.name), deg: d.flap_deg, f: d === full ? 1 : full.dCL0 > 0 ? d.dCL0 / full.dCL0 : d.flap_deg / full.flap_deg, vfe: d.VFE_kt ?? (T.vfe && i ? T.vfe[Math.min(i, T.vfe.length) - 1] : null) }))
    : [{ name: 'UP', label: 'UP', deg: 0, f: 0, vfe: null }, { name: 'LDG', label: 'LDG', deg: 40, f: 1, vfe: null }];
  return { flaps, land: flaps.length - 1, gear: { retract: /retract/.test(lay), vle: T.vle ?? null, vloDn: T.vlo ?? null, vloUp: T.vlo ?? null } };
}
// The speed (kt CAS) at which the trimmed 1-g lift, on the sim's own blended curve, stands at the angle a (rad), or at its
// maximum (a null): what the aircraft flown here will do, not the handbook's figure (`speeds` in the tests holds the two together).
function pnSpeedAt(f, a) {
  const a0 = (AC.aStall + AC.aStallFlap * f) * DEG, cl = (x) => {
    const de = clamp(-(AC.Cm0 + AC.Cmflap * f + AC.Cma * x) / AC.Cmde, -AC.deUp, AC.deDn), s = stallBlend(x, a0);
    return (1 - s) * (AC.CL0 + AC.CLflap * f + AC.CLa * x + AC.CLde * de) + s * 2 * Math.sign(x) * Math.sin(x) ** 2 * Math.cos(x);
  };
  let CL = 0; if (a !== null) CL = cl(a); else for (let x = a0 - 6 * DEG; x < a0 + 6 * DEG; x += 0.2 * DEG) CL = Math.max(CL, cl(x));
  return Math.sqrt(2 * AC.m * G0 / (RHO0 * AC.S * Math.max(CL, 0.1))) / KT;
}
// The speeds that a clean-up or an approach is flown at, for the bugs of the tape: { k, v }. Airbus F, S and green dot: the
// research's table of the A320 (03-a320-a321.md, manoeuvre_speeds) and its rules for the others, F ≈ 1.18 VS1g(CONF 1+F), S ≈
// 1.21 VS1g(CONF 0), green dot = 2 m[t] + 85 (the A320's; for the A330 1.4 VS1g clean, ค่าประมาณ). Boeing: Vref 40 + 70, 50, 30 and 20 kt
// for flaps up, 1, 5 and 15 (02-b737-800.md [B28]). ATR: Vm 1.23 VSR of flaps 0 and 15 (ค่าประมาณ).
function pnBugs(T, m) {
  const S = AC.spd, out = [], vs = (c) => SPD.col(S.stall, m, c, S.land);
  if (!S || S.kind === 'fixed') { for (const k in T.v || {}) out.push({ k, v: T.v[k] }); return out; }
  if (S.kind === 'airbus') { const F = 1.18 * vs('CONF1+F'), s = 1.21 * vs('CONF0'); out.push({ k: 'F', v: F }, { k: 'S', v: s }, { k: 'O', v: T.eng === 'trent772' ? 1.4 * vs('CONF0') : 2 * m / 1000 + 85 }); }
  else if (S.kind === 'boeing') { const v = SPD.col(S.ref, m, '40', S.land); for (const [k, d] of [['UP', 70], ['1', 50], ['5', 30], ['15', 20]]) out.push({ k, v: v + d }); }
  else out.push({ k: '0', v: 1.23 * vs('0') }, { k: '15', v: 1.23 * vs('15') });
  return out;
}

// ── What only an Airbus flight deck shows (S.bus) and the pilot's hands (S.stick), for a type whose card has the Airbus speed rule ──
// The sidestick and the pedals of these types are not moved by the flight controls (08-fbw-laws.md): what is seen is the pilot's own
// hand and foot, still while the Autopilot flies. S.stick: { x (right), y (pull), rud (right pedal), brake (toe brakes) }.
// S.bus: law 'NORMAL' or 'DIRECT' (the sim's direct mode has no protections and no automatic trim, which is what the direct law of the
//   aircraft means), vls: the lowest speed to select now: the Approach's with the landing flaps out, else 1.23 times the 1-g stall speed of the aircraft
//   flown (levStall says why not the card's table), lever: thrust levers, 0 idle … 1 TOGA (PN_BUS.cl: the CL gate, where they stand while the
//   autothrust flies, until the pilot pulls them back at the RETARD call, 20 ft, 10 ft in an automatic landing: 09-afcs-autoland.md [O25][O42], [O30]),
//   rating: the limit those levers give, n1c, n1lim, n1max: N1 for the levers, for that limit and for TOGA (%), ths: stabiliser trim shown on the wheel (° nose up;
//   the sim trims with the elevator, so that angle stands in), gw: kg, brkT: brake temperature (°C), abrk: 'LO' or '' (armed, off again at the end of the stop), decel: the
//   automatic brake is working, spl: '' | 'ARM' | 'OUT', twr { dirM, kt }: the wind the crew was given, tat: °C.
// ค่าประมาณ: the shares of thrust at the gates (cl, mct), and brkT: 4 brakes of about 100 kg of carbon warm by some 170 °C over the stop of an A320 at its landing
// mass, so 0.4 °C for each metre run at full pedal, with the sensor 20 s behind. LO is the automatic brake that slows by 1.7 m/s² (03-a320-a321.md
// §3.3.8), the nearest to the 2 m/s² the sim brakes with.
const PN_BUS = { cl: 0.8, mct: 0.9, brk0: 45, brkK: 0.4 };
function pnAirbus(S, M, fl, T, E, dt, fresh, lag) {
  const ac = fl.ac, man = fl.pilot === 'man', I = man ? fl.input : null, a = ac.air, B = S.bus || (S.bus = { twr: {} }), H = S.stick || (S.stick = {}), md = S.modes, W = ac.wind;
  H.x = I ? I.x : 0; H.y = I ? I.y : 0; H.rud = I ? I.rud : 0; H.brake = I ? I.brake : 0;
  B.law = man && !fl.opts.assist ? 'DIRECT' : 'NORMAL'; B.vls = S.cfg.f > 0.999 ? S.spd.ref : Math.max(S.spd.ref, VLS_K * S.spd.vs);
  const pulled = md.thr === 'RETARD' && (S.ra ?? 9999) < (md.ap === 'AP' ? 10 : 20), thr = S.eng[0].thr, i = a.onGround ? 0 : 1, n1 = (u) => Math.max(E.n1[i], E.n1[0] + (E.n1[2] - E.n1[0]) * Math.sqrt(u));
  B.lever = md.at ? (pulled ? 0 : PN_BUS.cl) : clamp((thr - (AC.idle || 0)) / (1 - (AC.idle || 0)), 0, 1);
  const top = B.lever > (PN_BUS.mct + 1) / 2 ? 1 : B.lever > (PN_BUS.cl + PN_BUS.mct) / 2 ? PN_BUS.mct : PN_BUS.cl; B.rating = top === 1 ? 'TOGA' : top === PN_BUS.mct ? 'MCT' : 'CLB'; B.n1c = n1(B.lever); B.n1lim = n1(top); B.n1max = E.n1[2];
  B.ths = (B.law === 'DIRECT' ? -fl.laws.trimDe : -lag('ths', ac.de, 3)) * RAD; B.gw = AC.m; B.tat = S.oat + (S.oat + 273.15) * 0.2 * S.mach ** 2;
  M.brk = (fresh ? PN_BUS.brk0 : M.brk) + PN_BUS.brkK * (a.onGround ? ac.brake * a.gs : 0) * dt; B.brkT = lag('brkT', M.brk, 20);
  B.abrk = B.law === 'NORMAL' && !(a.onGround && a.gs < 5) ? 'LO' : ''; B.decel = !!B.abrk && a.onGround && ac.brake > 0.3 && !(H.brake > 0.05); B.spl = !AC.spoil ? '' : ac.spOut ? 'OUT' : ac.spArm ? 'ARM' : '';
  B.twr.dirM = magHeading(W.fromDeg); B.twr.kt = W.kt;
}

// What a crew sets before the approach (AIP Thailand AD 2.24, AIRAC 29 OCT 2026, read in docs/research/05-airport-city/aip_vtbd_iap_minima.json): the
// OCA of ILS CAT I, 220 ft MSL, or of the RNP approach to 03R with vertical guidance, 490 ft; and the altitude every missed approach climbs to
const PN_SEL = { min: { '03L': 220, '21R': 220, '21L': 220, '03R': 490 }, missed: 3000 };
const PN_RANGES = [2, 4, 6, 8, 12, 16, 20, 40];   // NM, the map's scales; a quarter of each is a round figure for the rings
const PN_DME = new Map();                           // DME antennas by runway end, [n, e]
const PN_MEM = new WeakMap();                       // what a flight's instruments remember: lags, filters, the caches of a card
// Coverage of the ILS (ICAO Annex 10 Vol I, 3.1.3.3 and 3.1.5.3): localizer 25 NM within 10° and 17 NM within 35° of the course,
// glide path 10 NM within 8°; nothing behind the antennas. Outside it the needles are flagged. The RNP path of 03R has no such limit.
const PN_COVER = { loc: [[10, 25], [35, 17]], gs: [8, 10] };

// What only the 737's screens and levers show, S.b7: alphaW, the angle of attack at which the stall warning comes on now (°; the pitch limit marks and the lower
// red bar stand on it), elev, the field (ft; the landing altitude), lda, the landing distance declared for the runway (m, AIP AD 2.13), n1: the thrust limit, % N1 (the
// take-off figure of PN_ENG, ค่าประมาณ), ref: Vref by landing flap, from the card's table, m: the mass flown (kg), sb: the speed brake
// lever, 0 DOWN, 1 ARMED, 2 UP (the automatic ground spoilers of Aircraft.groundSpoilers), add: what the wind adds to Vref (kt)
function pnBoeing(S, M, fl, En) {
  const ac = fl.ac, B = S.b7 || (S.b7 = {}), R = AC.spd.ref; if (!M.refs) M.refs = ['30', '40'].map((k) => ({ k, v: SPD.col(R, AC.m, k, AC.spd.land) }));
  B.alphaW = aWarnAt(ac.flaps) * RAD; B.elev = FIELD.elev / FT; B.lda = RWY_END[FIELD.rwy].declared.lda; B.n1 = En.n1[2]; B.ref = M.refs; B.m = AC.m; B.add = fl.appr.Vapp - fl.appr.Vref; B.sb = ac.spOut ? 2 : ac.spArm ? 1 : 0;
}

// The state of every instrument at this moment. o: { type (id), card (its card), date (Date or ms at the start of the flight: the
// clocks), night 0…1 (0), bright 0…1 (1: the material that carries a screen dims it at night, so it is not done twice), rng (NM, else by itself) }. The object is the same one at every call for a flight; a paused
// flight keeps its filters where they are, one that went back in time starts them again.
function panelState(fl, o = {}) {
  const ac = fl.ac, a = ac.air, id = o.type || 'trainer', T = PN_TYPE[id] || PN_TYPE.trainer; let M = PN_MEM.get(fl);
  const fresh = !M || M.type !== id || ac.t < M.t - 0.02;
  if (fresh) { M = { type: id, t: ac.t, S: { eng: [], spd: {}, nav: { vor: {} }, fd: {}, cfg: {}, map: {}, wind: {}, time: {}, modes: {}, sel: {}, fuel: {} }, vs: new Map() }; PN_MEM.set(fl, M); M.bugs = pnBugs(T, AC.m); M.L = AC.levers || pnLevers(o.card, T); }
  const dt = fresh ? 0 : ac.t - M.t; M.t = ac.t;
  const lag = (k, x, tau) => (M[k] = fresh || !Number.isFinite(M[k]) ? x : M[k] + (x - M[k]) * (1 - Math.exp(-dt / tau)));
  const S = M.S, P = AC.engines ? AC.engines.length : 1, air = ac.atm(a.h), ground = a.onGround, L = M.L;
  S.t = ac.t; S.type = id; S.kind = T.kind; S.unit = AC.kias || !AC.spd || AC.spd.kind === 'fixed' ? 'KIAS' : 'KCAS'; S.on = true;
  // air data
  const ias = Math.max(0, ac.kias()), roll = a.phi * RAD, pitch = a.theta * RAD, hdg = magHeading(a.psi * RAD), gsk = a.gs / KT;
  const acc = dt > 0 ? (ias - M.ias) / dt : 0; M.ias = ias; lag('acc', acc, 0.7);
  S.ias = ias; S.iasTrend = ias > 25 && !ground ? clamp(6 * M.acc, -60, 60) : 0; S.tas = a.V / KT; S.gs = gsk; S.mach = a.V / air.a;
  S.alt = (a.h + FIELD.elev) / FT; const ra = Math.max(0, a.hWheel / FT); S.ra = ra > 2500 ? null : ra; S.vs = ground ? 0 : lag('vsi', a.vs / FT * 60, 0.35);
  S.pitch = pitch; S.roll = roll; S.hdg = hdg; S.trk = gsk > 5 ? magHeading(a.track * RAD) : hdg; S.alpha = a.alpha * RAD; S.nz = a.nz;
  // The ball lies at the low side of the apparent gravity: + ny (to the right) sends it left; full travel at 0.17 g (10°, est).
  // On the ground ny is an artefact of the tyre model (CLAUDE.md, "Load factor"): the ball stays in the middle there.
  S.slip = clamp(-lag('ny', ground ? 0 : a.ny, 0.35) / 0.17, -1, 1) || 0;
  S.turn = lag('turn', (a.q * Math.sin(a.phi) + a.r * Math.cos(a.phi)) / Math.max(0.2, Math.cos(a.theta)) * RAD, 0.3);
  S.qnh = fl.qnh; S.oat = air.T - 273.15;
  // the wind an air data computer finds (TAS against ground speed): nothing on the ground or below 30 kt
  const wn = lag('wn', a.wind[0], 2), we = lag('we', a.wind[1], 2), from = wrap360(Math.atan2(-we, -wn) * RAD), W = S.wind;
  W.ok = !ground && S.tas > 30; W.kt = Math.hypot(wn, we) / KT; W.dir = from; W.dirM = magHeading(from); W.rel = wrapPi((from - a.psi * RAD) * DEG) * RAD;
  // clocks: Don Mueang is UTC+7 the whole year
  const ms = (o.date == null ? 34800e3 : +o.date) + ac.t * 1000, day = (x) => ((Math.floor(x / 1000) % 86400) + 86400) % 86400, loc = day(ms + 7 * 3600e3), C = S.time;
  C.h = Math.floor(loc / 3600); C.m = Math.floor(loc / 60) % 60; C.s = loc % 60; C.utc = Math.floor(day(ms) / 3600); C.el = ac.t;
  // levers and configuration
  const cf = fl.config ? fl.config() : null, G = S.cfg, F = L.flaps, now = ac.flaps; let i = cf ? cf.flap : 0; if (!cf) F.forEach((d, k) => { if (Math.abs(d.f - now) < Math.abs(F[i].f - now)) i = k; });
  if (cf) Object.assign(G, cf); else { let k = 1; while (k < F.length - 1 && F[k].f < now) k++; const A = F[k - 1], B = F[k]; G.flap = i; G.flapDeg = clamp(lerp(A.deg, B.deg, (now - A.f) / ((B.f - A.f) || 1)), 0, F[F.length - 1].deg); G.flapMoving = Math.abs(ac.cmd.flaps - now) > 0.004; G.gear = 1; G.gearPos = ac.gearPos; G.gearLocked = ac.gearPos >= 0.98; G.gearMoving = ac.gearPos > 0 && ac.gearPos < 1; G.warn = []; }
  G.gearDown = G.gearLocked; G.gearUp = !G.gearLocked && !G.gearMoving && ac.gearPos < 0.001;   // neither: unsafe, on its way
  G.flaps = F; G.land = L.land; G.retract = !!L.gear.retract; G.label = F[i] ? F[i].label : ''; G.f = now;
  S.trim = (fl.pilot === 'man' ? -fl.laws.trimDe : -lag('de', ac.de, 1.5)) * RAD; S.trimN = clamp(S.trim / RAD / (S.trim > 0 ? AC.deUp : AC.deDn), -1, 1); S.brake = ac.brake; S.spoilers = ac.spoil || 0;
  // speeds and their markings
  const V = S.spd, ref = fl.appr, key = Math.round(now * 40), hud = (v) => (AC.kias ? casToIas(AC.kias, now, v) : v);
  if (!M.vs.has(key)) M.vs.set(key, [hud(pnSpeedAt(now, null)), hud(pnSpeedAt(now, aWarnAt(now)))]);
  [V.vs, V.vsw] = M.vs.get(key); V.ref = ref.Vref; V.app = ref.Vapp; V.cmd = ref.cmd; V.label = ref.label;
  const out = F.findIndex((d) => d.f >= now - 0.01), lm = L.lim || {}, lim = (k) => (F[k] && F[k].vfe) || Infinity, fe = Math.min(lim(i), now > 0.01 ? lim(out) : Infinity);
  V.vfe = fe < Infinity ? fe : null; V.vfeNext = F[i + 1] ? F[i + 1].vfe ?? null : null; V.vno = lm.vno ?? T.vno ?? null; V.vne = lm.vne ?? T.vne ?? null; V.vmo = lm.vmo ?? T.vmo ?? null; V.mmo = T.mmo ?? null;
  V.vle = G.retract ? L.gear.vle ?? T.vle ?? null : null; V.vlo = G.retract ? L.gear.vloDn ?? T.vlo ?? null : null; V.vmca = T.vmca ?? null; V.vyse = T.vyse ?? null; V.bugs = M.bugs;
  if (T.white) { V.white = T.white; V.green = T.green; }
  else if (AC.spd && AC.spd.kind !== 'fixed') V.white = V.green = null;
  else { if (!M.arc) M.arc = [[pnSpeedAt(1, null), F[L.land].vfe || T.vfe[1]], [pnSpeedAt(0, null), V.vmo]]; [V.white, V.green] = M.arc; }
  // navigation: the approach aid of the active end, from its own antennas; DVOR/DME BKK
  const N = S.nav, E = RWY_END[FIELD.rwy], x = ac.x, dn = E.thr[0] - x[0], de = E.thr[1] - x[1], ils = FIELD.appr === 'ILS';
  N.appr = FIELD.appr; N.id = FIELD.rwy; N.crs = magHeading(FIELD.rwyHdg); N.ident = ils ? E.appr.ident : ''; N.freq = ils ? E.appr.freq : '';
  N.dist = Math.hypot(dn, de) / NM; N.brg = magHeading(Math.atan2(de, dn) * RAD);
  const back = FIELD.rwyLen + FIELD.locBeyond - a.s, off = Math.abs(Math.atan2(a.t, back)) * RAD, r = Math.hypot(back, a.t) / NM, g = FIELD.aim - a.antS, gOff = Math.abs(Math.atan2(a.t, g)) * RAD;
  const locOn = back > 60 && (!ils ? off < 80 && r < 30 : PN_COVER.loc.some(([w, d]) => off <= w && r <= d)), gsOn = locOn && g > 30 && (!ils || (gOff <= PN_COVER.gs[0] && g / NM <= PN_COVER.gs[1]));
  N.loc = locOn ? a.locDots : null; N.gs = gsOn ? a.gsDots : null; N.valid = locOn;
  if (ils) { if (!PN_DME.has(FIELD.rwy)) PN_DME.set(FIELD.rwy, llToNE(...E.appr.dme)); const D = PN_DME.get(FIELD.rwy); N.dme = Math.hypot(D[0] - x[0], D[1] - x[1], a.h) / NM; } else N.dme = null;
  const vor = dvorReadout(x[0], x[1], a.h); N.vor.radial = vor.radial; N.vor.dme = vor.dme; N.vor.brg = wrap360(vor.radial + 180);
  const sel = S.sel; sel.alt = fl.run ? Math.round((fl.run.c.hP + FIELD.elev) / FT / 10) * 10 : PN_SEL.missed; sel.min = fl.run ? null : PN_SEL.min[FIELD.rwy]; sel.elev = FIELD.elev / FT;
  // flight director: the bars show where the nose should go, the guidance the HUD's circle draws; off on the ground
  const cue = fl.cue ? fl.cue() : fl.guide(), ap = fl.pilot === 'ap', mode = fl.ap.mode, legs = !!(fl.run && !fl.run.final), D = S.fd;
  D.on = !ground && !fl.crashed; D.roll = lag('fdr', cue.phiCmd * RAD, 0.25);
  D.pitch = lag('fdp', clamp(ap && fl.ap.out && Number.isFinite(fl.ap.out.thCmd) ? fl.ap.out.thCmd * RAD : pitch + 1.2 * (cue.gammaCmd - a.gamma) * RAD, pitch - 12, pitch + 12), 0.4);
  // the mode line: speed, roll, pitch, and who flies. 'on' engaged, 'arm' armed, 'st' status. It says what the sim does at this moment:
  // RETARD once the throttle is being closed (the Autopilot from its flare, an airliner's from the retard height of its card, ASSIST's
  // autothrottle from 6 m of wheel height: Autopilot and PilotLaws in 20-flight.js), ROLLOUT only while something steers the rollout, so not in DIRECT, nor
  // with ASSIST once it has stopped (5 kt), but through a skip under 1 m and a bounce of the Autopilot's, and GA for roll and pitch while the pilot flies
  // away from the runway (Flight.leaving): the drawers use their type's words
  const B = S.modes, help = !ap && fl.opts.assist, at = ap || (help && fl.opts.autoThr), ga = fl.leaving; M.down = ground || (!fresh && M.down && a.hWheel < 1);
  const down = M.down || (ap && mode === 'ROLLOUT'), low = ap ? down || (mode === 'FLARE' && (!AC.afcs || a.hWheel < AC.afcs.retard.h)) : a.hWheel <= 6;
  S.gnd = M.down; B.ap = ap ? 'AP' : help ? 'ASSIST' : 'MAN'; B.at = at; B.thr = !at ? '' : down || low ? 'RETARD' : 'SPD';
  B.lat = down ? (ap || (help && gsk > 5) ? 'ROLLOUT' : '') : legs ? 'NAV' : ga ? 'GA' : locOn ? (ils ? 'LOC' : 'LNAV') : 'HDG';
  B.vert = down ? '' : legs ? 'VNAV' : ga ? 'GA' : ap && mode === 'FLARE' ? 'FLARE' : gsOn ? (ils ? 'G/S' : 'VPATH') : 'V/S';
  B.latArm = down || ga ? '' : legs ? (ils ? 'LOC' : 'LNAV') : ap ? 'ROLLOUT' : ''; B.vertArm = down || ga ? '' : legs ? (ils ? 'G/S' : 'VPATH') : ap && mode !== 'FLARE' ? 'FLARE' : '';
  S.fma = [[B.thr, 'on'], [B.lat, 'on'], [B.vert, 'on'], [B.ap, 'st'], [B.latArm, 'arm'], [B.vertArm, 'arm']].filter((m) => m[0]);
  // engines and fuel
  const En = PN_ENG[T.eng], idle = AC.idle || 0, u = lag('thr', clamp((ac.thr - idle) / (1 - idle), 0, 1), En.tau), c = { V: a.V, rho: a.rho, p: air.p, ground }, warm = {}; let burn = 0;
  S.gauges = En.gauges; if (En.set) S.set = En.set;   // the power setting in force and the torque it asks for
  for (let k = 0; k < P; k++) {
    const e = S.eng[k] || (S.eng[k] = {}); e.thr = ac.thr; pnEngine(En, e, u, c, warm); burn += e.ff;
    for (const q in warm) e[q] = lag(q + k, warm[q], 45);
  }
  M.used = (fresh ? pnBurnt(En, fl, P) : M.used) + burn * dt / 3600; const U = S.fuel; U.l = Math.max(0, T.fuel[0] - M.used / 2); U.r = Math.max(0, T.fuel[1] - M.used / 2); U.total = U.l + U.r; U.cap = T.fuel[2]; U.unit = T.fu; U.used = M.used;
  if (AC.spd && AC.spd.kind === 'boeing') pnBoeing(S, M, fl, En);
  // map: the smallest range that holds the threshold, a little late to change back
  const m = S.map; m.e = x[1]; m.n = x[0]; m.psi = a.psi * RAD; const need = Math.max(N.dist, vor.dme) * 1.12;
  if (o.rng) m.rng = o.rng; else if (fresh || need > m.rng || need < 0.72 * (PN_RANGES[PN_RANGES.indexOf(m.rng) - 1] || 0)) m.rng = PN_RANGES.find((v) => v >= need) || PN_RANGES[PN_RANGES.length - 1];
  if (fl.run && M.run !== fl.run.c) { M.run = fl.run.c; M.path = circuitPoints(fl.run.c, 200).map((p) => ({ e: p.e, n: p.n })); }
  m.path = fl.run ? M.path : null; m.leg = legs ? fl.run.at.i : null;
  // Warnings. SINK: over 1,000 fpm at the ground, 1.5 fpm more for each foot above it; GS: 1.3 dots below the glide path
  // under 1,000 ft with the gear down, both in the manner of a ground proximity warning system's modes 1 and 5 (envelopes est).
  const w = S.warn || (S.warn = []); w.length = 0; const sink = -a.vs / FT * 60;
  if (fl.ev.stallHorn) w.push('STALL');
  if (!ground && ra < 2450 && sink > 1000 + 1.5 * ra) w.push('SINK');
  if (!ground && ra < 1000 && ra > 50 && !legs && N.gs !== null && N.gs < -1.3 && G.gearPos > 0.9) w.push('GS');
  for (const k of G.warn) w.push(String(k).toUpperCase());
  if (V.vne && ias > V.vne) w.push('VNE'); if (V.vmo && ias > V.vmo) w.push('VMO');
  if (!ground && Math.abs(roll) > 40) w.push('BANK');
  if (AC.spd && AC.spd.kind === 'airbus') pnAirbus(S, M, fl, T, En, dt, fresh, lag);
  S.night = clamp(o.night ?? 0, 0, 1); S.bright = clamp(o.bright ?? 1, 0, 1); S.crashed = !!fl.crashed;
  return S;
}
