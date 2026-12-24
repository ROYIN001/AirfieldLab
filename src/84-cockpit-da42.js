// ───────────────────────── The two DA42s' cockpits (rows of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// The DA42 NG and the DA42 with the TAE 125 share cabin, console, sticks and pedals and differ in their panels, so the parts below are
// written once. Controls as the two airplane flight manuals describe them in section 7 (DA42 NG: Doc. 7.01.15-E; DA42: Doc. 7.01.05-E):
// one power lever for each engine, no propeller or mixture lever; a gear lever with three green lamps and a red one for a gear that is
// neither up nor down and locked; a flap switch with three positions and three lamps; wheels for elevator and rudder trim on the
// centre console. Travels, the look of the placards and the names of the circuit breakers are estimates (ค่าประมาณ).
{
  const FONT = '"B612 Mono", ui-monospace, monospace', RIB = [0.9375, 0.8125], BLACK = [0.8125, 0.8125], WHITE = [0.0625, 0.9375], INK = '#1c2126', GREY = '#b4b8ba';   // places in the models' palettes; the panels' grey
  const say = (g, s, x, y, px, col = INK) => { g.font = `700 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y); };

  // ── printed faces, drawn in units of 0.1 mm, each laid over the one of the file ──
  const face = (g, w, wide, col) => { const k = w / wide; g.scale(k, k); g.fillStyle = col; g.fillRect(0, 0, wide, 1e4); return (z) => wide / 2 + z * 1e4; };
  // the console's plate, from x = top back to 0.41: the slots of the power levers with their scale, and the rudder trim behind them
  const POWER = [-17.6, 41], HUB = [0.5156, 0.04], LIGHT = '#eceff1';   // the levers' lean at 0 and 100 %, where they cross the marks, degrees forward; their axle
  const plate42 = (top) => (g, w) => {
    const X = face(g, w, 1400, '#31373d'), Y = (x) => (top - x) * 1e4 * 1.0076, at = (v) => Y(lerp(0.487, 0.607, v)); say(g, 'POWER', 700, Y(0.639), 62, LIGHT);
    for (const s of [-1, 1]) {
      g.fillStyle = '#50575e'; g.fillRect(X(s * 0.0185) - 42, Y(0.614), 84, Y(0.479) - Y(0.614)); g.fillStyle = '#050607'; g.fillRect(X(s * 0.0185) - 32, Y(0.613), 64, Y(0.48) - Y(0.613));
      for (let p = 0; p <= 100; p += 20) { g.fillStyle = LIGHT; g.fillRect(X(s * 0.0575) - 55, at(p / 100) - 4, 110, 8); say(g, String(p), X(s * 0.0395), at(p / 100), 44, LIGHT); }
    }
    say(g, 'RUDDER TRIM', 700, Y(0.4715), 44, LIGHT); say(g, 'L', X(-0.041), Y(0.445), 60, LIGHT); say(g, 'R', X(0.041), Y(0.445), 60, LIGHT);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(X(s * 0.062), Y(0.445)); g.lineTo(X(s * 0.052), Y(0.451)); g.lineTo(X(s * 0.052), Y(0.439)); g.fill(); } g.fillStyle = '#050607'; g.fillRect(X(-0.0275), Y(0.463), 550, 360);
  };
  // the NG's: light switches, circuit breakers, and the block with masters, gear and flaps (s: metres down its face)
  const lights = (g, w) => { face(g, w, 1860, GREY); ['STROBE', 'POSITION', 'TAXI', 'LANDING', 'PITOT', 'DE-ICE', 'FLOOD', 'INSTR'].forEach((s, i) => { say(g, 'ON', (i + 0.5) * 232.5, 58, 42); say(g, s, (i + 0.5) * 232.5, 388, 44); }); };
  const BUS = [['LH MAIN BUS', 'PFD ADC AHRS COM1 GPS1 XPDR GEAR LDGLT FLOOD PITOT'], ['RH MAIN BUS', 'MFD HORIZ STALL FLAPS TAXI INSTR FAN START STRB POS'], ['AVIONICS', 'COM2 GPS2 AUDIO A/P DATA WX ADF DME TAS ELT']];
  const breakers = (g, w) => {
    face(g, w, 1160, GREY); BUS.forEach(([bus, list], r) => { const y = r * 326; say(g, bus, 580, y + 48, 40); list.split(' ').forEach((s, i) => { const x = 64 + i * 114.6; g.beginPath(); g.arc(x, y + 164, 38, 0, 2 * Math.PI); g.fillStyle = '#15181b'; g.fill(); g.strokeStyle = '#6f767c'; g.lineWidth = 8; g.stroke(); say(g, i % 4 === 3 ? '10' : '5', x, y + 166, 36, LIGHT); say(g, s, x, y + 246, 30); }); });
  };
  const block = (g, w) => {
    const X = face(g, w, 2100, GREY); for (const [s, z, y, px = 60] of [['ENGINE MASTER', -0.0635, 78], ['START', 0, 78], ['ELECT. MASTER', 0.0635, 78], ['LEFT', -0.077, 640], ['RIGHT', -0.048, 640], ['L', -0.0215, 520], ['R', 0.0215, 520], ['AVIONICS', 0.0635, 640],
      ['LANDING GEAR', -0.0635, 760], ['UP', -0.037, 915], ['DOWN', -0.037, 1235], ['NOSE', 0, 1024, 38], ['LEFT', -0.0145, 1189, 38], ['RIGHT', 0.0145, 1189, 38], ['UNSAFE', 0.0315, 1024, 38], ['FLAPS', 0.0635, 760], ['UP', 0.0865, 886, 48], ['APP', 0.0865, 1060, 48], ['LDG', 0.0865, 1235, 48]]) say(g, s, X(z), y, px);
  };
  // the window of the TAE's autopilot: what it flies along and up, and the altitude set
  const autopilot = { w: 469, h: 81, hz: 4, draw(g, S) {
    const M = S.modes || {}, A = '#ffb13d'; g.fillStyle = '#231707'; g.fillRect(0, 0, 469, 81); g.strokeStyle = '#4b5055'; g.lineWidth = 3; g.strokeRect(1, 1, 467, 79);
    if (M.ap === 'AP') { say(g, { LOC: 'APR', LNAV: 'NAV' }[M.lat] || M.lat || '', 84, 26, 27, A); say(g, { 'G/S': 'GS', 'V/S': 'VS' }[M.vert] || M.vert || '', 234, 26, 27, A); say(g, 'AP', 84, 58, 24, A); } if (Number.isFinite(S.sel?.alt)) say(g, String(Math.round(S.sel.alt)), 384, 26, 29, A); say(g, 'FT', 384, 58, 24, A);
  } };
  // the TAE's oxygen gauge with the bottle three quarters full: the file has its hand in the red
  const oxygen = (g, w) => {
    const c = w / 2, ray = (a, r0, r1, lw, col) => { g.strokeStyle = col; g.lineWidth = lw * c; g.beginPath(); g.moveTo(c + Math.sin(a * DEG) * r0 * c, c - Math.cos(a * DEG) * r0 * c); g.lineTo(c + Math.sin(a * DEG) * r1 * c, c - Math.cos(a * DEG) * r1 * c); g.stroke(); };
    g.fillStyle = '#17181a'; g.fillRect(0, 0, w, w); g.fillStyle = '#e6e8e6'; g.beginPath(); g.arc(c, c, 0.97 * c, 0, 2 * Math.PI); g.fill(); g.lineWidth = 0.16 * c;
    for (const [a, b, col] of [[-70, -40, '#e6382a'], [-40, 70, '#2a8f45']]) { g.strokeStyle = col; g.beginPath(); g.arc(c, c, 0.74 * c, (a - 90) * DEG, (b - 90) * DEG); g.stroke(); }
    for (const a of [-70, -35, 0, 35, 70]) ray(a, 0.56, 0.82, 0.035, INK); ray(34, -0.14, 0.62, 0.06, INK); g.fillStyle = INK; g.beginPath(); g.arc(c, c, 0.11 * c, 0, 2 * Math.PI); g.fill(); say(g, 'OXYGEN', c, 1.45 * c, 0.25 * c);
  };
  const plate = (g, w, h) => {   // round the elevator trim wheel, 90 × 78 mm
    const k = w / 90, y = h / 2; g.fillStyle = '#31373d'; g.fillRect(0, 0, w, h); g.fillStyle = '#050607'; g.fillRect(w / 2 - 12.5 * k, 0, 25 * k, h); say(g, 'NOSE DN', 17 * k, 9 * k, 5.4 * k, LIGHT); say(g, 'NOSE UP', 17 * k, h - 9 * k, 5.4 * k, LIGHT); say(g, 'TRIM', 17 * k, y, 6 * k, LIGHT);
    for (const s of [-1, 1]) { g.beginPath(); g.moveTo(17 * k, y + s * 21 * k); g.lineTo(13 * k, y + s * 14 * k); g.lineTo(21 * k, y + s * 14 * k); g.fill(); } g.fillRect(w / 2 + 14 * k, y - 0.7 * k, 8 * k, 1.4 * k); say(g, 'T/O', w / 2 + 29 * k, y, 5.4 * k, LIGHT);
  };

  // ── parts both have ──
  const CO = [[0, 0, 0.6]], SLOPE = 15.9 * DEG;   // the co-pilot's controls from the pilot's; the lean of the console under the trim wheel
  const ribs = (K, n, r, w, a = 0) => { const rib = Array.from({ length: n }, (_, i) => { const g = K.box(0.0032, 0.0026, w, 0, r, 0); g.rotateZ(i / n * 2 * Math.PI); return g; }), mark = K.box(0.0036, 0.003, w + 0.0004, 0, r + 0.0002, 0); mark.rotateZ(a); return [K.paint(K.merge(rib), RIB), K.paint(mark, WHITE)]; };
  const common = [
    { id: 'headrest', outside: true, pick: [[-0.235, 0.409, -0.414, -0.128, 0.628, -0.186]], tris: 232, pivot: [-0.18, 0.52, -0.3] },   // the pilot's own: the eye goes where it stands when he looks back
    { id: 'stick', pick: [[0.477, 0.004, -0.311, 0.514, 0.247, -0.289], [0.455, 0.234, -0.32, 0.503, 0.351, -0.281], [0.449, 0.328, -0.313, 0.464, 0.343, -0.287]], tris: 220, pivot: [0.5, 0.005, -0.3], also: CO, from: ckStick({ up: 15.5, down: 13, ail: 20 }), range: [-1, 1], dof: ['rz', 'rx'], at: ([p, r]) => [(p > 0 ? 13 : 11) * p * DEG, 13 * r * DEG] },
    ...[['L', -1], ['R', 1]].map(([s, z], i) => ({ id: 'power' + s, pick: z < 0 ? [[0.543, 0.124, -0.024, 0.583, 0.221, -0.013], [0.564, 0.213, -0.034, 0.599, 0.251, -0.004]] : [[0.543, 0.124, 0.013, 0.583, 0.221, 0.024], [0.564, 0.213, 0.004, 0.599, 0.251, 0.034]], tris: 122, pivot: [...HUB, z * 0.0185],
      from: ckThr(i), dof: ['rz'], at: (v) => [(19.7 - lerp(POWER[0], POWER[1], v)) * DEG] })),
    // the rudder trim rolls to the sides; in the file it lies the other way round. The simulator has no rudder trim: it stays in the middle
    { id: 'rudtrim', pick: [[0.414, 0.077, -0.017, 0.476, 0.139, 0.017]], tris: 128, pivot: [0.445, 0.108, 0], from: () => 1, dof: ['ry'], at: () => [Math.PI / 2], make: (K) => ribs(K, 24, 0.0301, 0.0245) },
    // the elevator trim wheel, which the files do not have: a third of it stands above the console; 10° of it for a degree of elevator, forward for nose down
    { id: 'trim', pivot: [0.369, 0.081, 0], from: ckTrim, range: [-13, 15.5], dof: ['rz'], at: (v) => [v * 10 * DEG], make(K) { const drum = K.cyl(0.052, 0.052, 0.02, 48); drum.rotateX(Math.PI / 2); return [K.paint(drum, BLACK), ...ribs(K, 40, 0.0521, 0.0206, SLOPE)]; } },
    { id: 'trimplate', pivot: [0.37, 0.1098, 0], make: (K) => [ckLie(K.plate(0.09, 0.078, plate, 6000), SLOPE)] },
    ...[['L', 0, -1], ['R', 0.15, 1]].flatMap(([s, z, way]) => [
      { id: 'pedal' + s, pick: [[1.042, -0.09, -0.384 + z, 1.123, 0.04, -0.366 + z]], tris: 32, pivot: [1.115, 0.035, -0.375 + z], also: CO, from: ckPedal(27), range: [-1, 1], dof: ['rz'], at: (v) => [13 * way * v * DEG] },
      { id: 'brake' + s, on: 'pedal' + s, pick: [[1.024, -0.144, -0.418 + z, 1.068, -0.046, -0.332 + z]], tris: 44, pivot: [1.047, -0.09, -0.375 + z], also: CO, from: ckBrake, pace: 4, dof: ['rz'], at: (v) => [-14 * v * DEG] },
    ]),
  ];
  // lamps: small lenses that lean with the panel they sit in, dark ones in their own colour. A leg that is down and locked is green; red is
  // for a gear that is neither up nor down and locked
  const GREEN = [0x08ff3c, 0x1c4527], RED = [0xff1a0a, 0x541813], CLEAR = [0xf4f6ff, 0x6f7678];
  const lens = (K, [hex, off], r, at, lean = 0) => { const g = K.cyl(r, r, 0.0016, 20); g.rotateZ(Math.PI / 2 - lean); g.translate(...at); const m = K.lamp(hex, g); m.material.color = lin(off); return m; }, shine = (m, on, P) => { m.material.emissiveIntensity = on ? P.glow : 0; };
  const gearLamps = ({ made }, S, P) => { const c = S.cfg, down = !!c && c.gearLocked, moving = !!c && !c.gearLocked && (c.gear > 0 || c.gearPos > 0.001); made.forEach((m, i) => shine(m, i ? down : moving, P)); };
  const flapLamps = ({ made }, S, P) => { const on = S.cfg?.flaps ? gnFlapLit(S.cfg) : []; made.forEach((m, i) => shine(m, on.includes(i), P)); };
  const console42 = (top) => ({ id: 'console', pivot: [(top + 0.41) / 2, 0.1359, 0], make: (K) => [ckLie(K.plate(0.14, (top - 0.41) * 1.0076, plate42(top), 5000), 7.03 * DEG)] });
  const hot = [{ id: 'flaps', part: 'flaps', pad: 0.014 }, { id: 'gear', part: 'gear', pad: 0.014 }, { id: 'thr', part: ['powerL', 'powerR'] }, { id: 'trim', part: 'trim', axis: [-1, 0, 0] }];
  const limits = { yaw: [-150, 150], pitch: [-72, 45], fov: [16, 78] }, sides = { home: [0, 0, 58], left: [-85, -12, 62], right: [80, -12, 62] };

  // ── DA42 NG: gear and flap switches on the block under the radios, whose face hangs over by 16° ──
  const TILT = 16 * DEG, on = (z, s) => [s * Math.sin(TILT) - 0.0008 * Math.cos(TILT), -s * Math.cos(TILT) - 0.0008 * Math.sin(TILT), z];   // a place on the block from the middle of its upper edge
  const flat = (id, x, y, z, w, h, draw) => ({ id, pivot: [x - 0.0005, y, z], make: (K) => [K.plate(w, h, draw, 5000)] });
  COCKPITS['models/da42ng.json'] = {
    atlas: 2048,
    screens: [
      { id: 'pfd', uv: [0, 0, 1269.8, 901.1], draw: ckGlass('g1000_pfd', 1082, 20), px: 1024 }, { id: 'mfd', uv: [0, 901.1, 1269.8, 1802.2], draw: ckGlass('g1000_mfd', 1082, 8), px: 1024 },
      { id: 'asi', uv: [1515.5, 0, 1781.8, 266.2], draw: 'asi', px: 384, dial: true, round: true }, { id: 'ai', uv: [1781.8, 0, 2048, 266.2], draw: 'ai', px: 384, dial: true, round: true }, { id: 'altm', uv: [1515.5, 266.2, 1781.8, 532.5], draw: 'altm', px: 384, dial: true, round: true }, { id: 'compass', uv: [1781.8, 266.2, 2048, 532.5], draw: 'compass_d', px: 384, dial: true, round: true },
    ],
    parts: [
      ...common, console42(0.65), flat('lights', 0.7588, 0.459, -0.262, 0.186, 0.044, lights), flat('breakers', 0.7588, 0.34, 0.408, 0.116, 0.1, breakers),
      // it looks down, away from the cabin's lamp: at night it has a faint warm light of its own (ค่าประมาณ, by eye)
      { id: 'block', pivot: [0.74085 - 0.0005, 0.1757, 0], make(K) { const p = ckLie(K.plate(0.21, 0.134, block, 5000), Math.PI / 2 + TILT); p.material.emissive = lin(0xffcf9a); return [p]; }, tick({ made }, S, P) { made[0].material.emissiveIntensity = 0.014 * clamp((0.9 - P.glow) / 0.85, 0, 1); } },
      { id: 'gearlamps', pivot: [0.7224, 0.2401, 0], make: (K) => [[RED, 0.0315, 0.0935], [GREEN, 0, 0.0935], [GREEN, -0.0145, 0.11], [GREEN, 0.0145, 0.11]].map(([c, z, s]) => lens(K, c, 0.0036, on(z, s), -TILT)), tick: gearLamps },
      { id: 'flaplamps', pivot: [0.7224, 0.2401, 0], make: (K) => [0.0886, 0.106, 0.1235].map((s, i) => lens(K, i ? CLEAR : GREEN, 0.003, on(0.0985, s), -TILT)), tick: flapLamps },
      // a pull out of the gate, over and in again; the angles are those at which the knob stands beside its label as the pilot sees it
      { id: 'gear', pick: [[0.702, 0.138, -0.07, 0.752, 0.15, -0.059], [0.682, 0.126, -0.073, 0.716, 0.16, -0.057]], tris: 128, pivot: [0.752, 0.1433, -0.065], from: ckGear, pace: 3.5, dof: ['rz', 'tx'], at: (v) => [(-45 + 35 * v) * DEG, -0.006 * Math.sin(Math.PI * v)] },
      { id: 'flaps', pick: [[0.721, 0.138, 0.058, 0.752, 0.148, 0.068], [0.713, 0.135, 0.049, 0.726, 0.15, 0.077]], tris: 76, pivot: [0.752, 0.143, 0.063], from: ckFlap, pace: 7, range: [0, 2], dof: ['rz'], at: (v) => [(-58 + 30 * v) * DEG] },
    ],
    hot, look: { presets: { ...sides, panel: [15, -24, 40], levers: [24.7, -35.9, 34] }, tall: { panel: [10, -20.6, 25] }, limits },
  };

  // ── DA42 with the TAE 125: gear and flap switches in the bottom row of the panel. Its labels are of a material a screen cannot have, so the lamps are lenses put over the printed ones ──
  const G = (px, py) => [-0.0008, 0.2383 - (py - 1805.2) / 116.9 * 0.048 - 0.21, -0.3705 + (px - 3) / 874.6 * 0.345 + 0.05], F = (py) => [-0.0008, 0.2383 - (py - 1928.1) / 116.9 * 0.048 - 0.21, 0];   // pixels of the labels → places beside the pivots of the lamps
  COCKPITS['models/da42_tae125.json'] = {
    atlas: 2048,
    screens: [
      { id: 'pfd', uv: [3, 3, 1266.8, 898.1], draw: ckGlass('g1000_pfd', 1081, 20), px: 1024 }, { id: 'mfd', uv: [3, 904.1, 1266.8, 1799.2], draw: ckGlass('g1000_mfd', 1081, 8), px: 1024 }, { id: 'autopilot', uv: [1374, 1122, 1843, 1203], draw: autopilot, px: 512 },
      { id: 'asi', mat: 'AFL_placard', uv: [1518.5, 3, 1778.8, 263.2], draw: 'asi', px: 384, dial: true, round: true }, { id: 'ai', mat: 'AFL_placard', uv: [1784.8, 3, 2045, 263.2], draw: 'ai', px: 384, dial: true, round: true }, { id: 'altm', mat: 'AFL_placard', uv: [1518.5, 269.2, 1778.8, 529.5], draw: 'altm', px: 384, dial: true, round: true },
      { id: 'compass', mat: 'AFL_placard', uv: [1784.8, 269.2, 2045, 529.5], draw: 'compass_d', px: 384, dial: true, round: true },
    ],
    parts: [
      ...common, console42(0.655),
      { id: 'gear', pick: [[0.722, 0.197, -0.066, 0.762, 0.215, -0.056], [0.709, 0.187, -0.069, 0.735, 0.214, -0.054]], tris: 128, pivot: [0.76, 0.2105, -0.0612], from: ckGear, pace: 3.5, dof: ['rz', 'tx'], at: (v) => [(-57 + 50 * v) * DEG, -0.005 * Math.sin(Math.PI * v)] },
      { id: 'flaps', pick: [[0.737, 0.214, 0.211, 0.759, 0.223, 0.23]], tris: 44, pivot: [0.748, 0.2185, 0.2205], from: ckFlap, pace: 7, range: [0, 2], dof: ['ty'], at: (v) => [0.0095 - 0.0142 * v] },
      { id: 'gearlamps', pivot: [0.7588, 0.21, -0.05], make: (K) => [[RED, 619.5, 1888.5], [GREEN, 691.5, 1848.5], [GREEN, 663.5, 1888.5], [GREEN, 719.5, 1888.5]].map(([c, x, y]) => lens(K, c, 0.0031, G(x, y))), tick: gearLamps },
      { id: 'flaplamps', pivot: [0.7588, 0.21, 0.1712 + (28.5 - 3) / 874.6 * 0.356], make: (K) => [1952.5, 1988.5, 2025.5].map((y, i) => lens(K, i ? CLEAR : GREEN, 0.0029, F(y))), tick: flapLamps },
      { id: 'oxygen', pivot: [0.7531, 0.4515, 0.3303], make: (K) => [K.plate(0.0214, 0.0214, oxygen, 12000)] },
    ],
    hot, look: { presets: { ...sides, panel: [13, -24, 40], levers: [27.9, -33.4, 38] }, tall: { panel: [5.8, -21.7, 20] }, limits },
  };
}
