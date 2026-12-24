// ───────────────────────── The ATR 72-600's cockpit (row of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// Two linked columns; the co-pilot of the file keeps his hands on his wheel and his feet on his pedals, so they go with them. The type
// has no trim wheel: a rocker on the wheel (and a spare one on the pedestal) trims it, and there is no speed brake lever, because
// the spoilers of the wing only help the ailerons. Gates: FI, GI and 100 of the power levers, AUTO of the condition levers and 0, 15, 30 of the flaps stand
// where the file prints them on the quadrant (their angles about its axis are read from it); how the gates are passed, the travel of
// wheel, column and pedals and the light in the knob of the gear lever are estimates (ค่าประมาณ) from public photographs.
{
  const LEFT = [0, 0, -0.88], QUAD = (z) => [9.5343, 0.2753, z];   // the captain's controls, from the co-pilot's; the axis of the levers
  const grow = (list) => list.map((b) => b.map((v, k) => v + (k < 3 ? -0.001 : 0.001)));   // the boxes below are rounded to a millimetre
  const DARK = [0.8125, 0.8125], WHITE = [0.0625, 0.9375], FONT = '"B612 Mono", ui-monospace, monospace', FACE = '#6d7987';
  const COL = [9.855, -0.06, 0.44], HUB = [9.713, 0.625, 0.44], lean = (p) => (p > 0 ? 10 : 6.5) * p * DEG, roll = (r) => 50 * r * DEG;   // column aft and forward, wheel to each side
  const yoke = ckStick({ up: 23, down: 13, ail: 14 });   // the stops of the card
  // The co-pilot's arm is one piece from shoulder to wrist: it turns about the shoulder after the hand that holds the wheel, and what is left
  // of the way along the arm is a shift of the whole
  const SHOULDER = [9.346, 0.962], WRIST = [9.66, 0.69], RX = WRIST[0] - SHOULDER[0], RY = WRIST[1] - SHOULDER[1], RR = RX * RX + RY * RY;
  const arm = (z) => ([p, r]) => {
    const c = Math.cos(roll(r)), s = Math.sin(roll(r)), y0 = WRIST[1] - HUB[1], y = HUB[1] + y0 * c - z * s, w = y0 * s + z * c, a = lean(p), dx = WRIST[0] - COL[0], dy = y - COL[1];
    const X = dx * Math.cos(a) - dy * Math.sin(a) - dx, Y = dx * Math.sin(a) + dy * Math.cos(a) - (WRIST[1] - COL[1]), t = (RX * X + RY * Y) / RR; return [(RX * Y - RY * X) / RR, t * RX, t * RY, (w - z) * 0.6];
  };
  // power levers: 0…1 is FI…100; on the ground, with the propellers down to their ground speed, the hand has pulled them back to GI
  const power = (i) => (S) => { const e = S.eng?.[i] ?? S.eng?.[0]; return e && [e.thr, Number.isFinite(e.np) ? clamp((100 - e.np) / 29, 0, 1) : 0]; };

  // plain faces, painted like the panel round them
  const write = (g, s, x, y, px, col, w) => { g.font = `700 ${px}px ${FONT}`; g.textAlign = 'center'; g.textBaseline = 'middle'; g.fillStyle = col; g.fillText(s, x, y, w); }, frame = (g, x, y, w, h, fill, edge, lw) => { g.fillStyle = edge; g.fillRect(x, y, w, h); g.fillStyle = fill; g.fillRect(x + lw, y + lw, w - 2 * lw, h - 2 * lw); };
  // Overhead: every key is dark in flight, which on this type means that all is on and well; the caption stands beside the line, not on it
  const OVER = [['HYD PWR', ['BLUE', 'GREEN'], ['X FEED'], ['AUX PUMP'], ['SPLR', 'STEER']], ['ELEC PWR', ['DC GEN 1', 'DC GEN 2'], ['BTC'], ['BAT'], ['ACW 1', 'ACW 2']], ['FUEL', ['PUMP 1', 'PUMP 2'], ['X FEED'], ['LP VLV 1', 'LP VLV 2'], ['START 1', 'START 2']], ['AIR', ['BLEED 1', 'BLEED 2'], ['X VALVE'], ['PACK 1', 'PACK 2'], ['TEMP']]];
  const overhead = { w: 1110, h: 1000, hz: 0.5, draw(g) {
    const LINE = '#39b06f', INK = '#dfe5ea', line = (...p) => { g.strokeStyle = LINE; g.lineWidth = 6; g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }; g.fillStyle = '#485360'; g.fillRect(0, 0, 1110, 1000);
    [[132, 'ENG 1'], [978, 'ENG 2']].forEach(([x, s]) => { frame(g, x - 108, 14, 216, 108, '#1a1d21', '#2d353e', 4); write(g, `${s} FIRE`, x, 103, 22, '#ff8a7a'); });
    [['PWR UP', 330], ['ENG START', 555], ['DE-ICE', 780]].forEach(([s, x]) => { write(g, s, x, 34, 20, INK); [-46, 46].forEach((d) => frame(g, x + d - 38, 54, 76, 46, '#0f1317', '#2d353e', 3)); });
    OVER.forEach(([name, ...rows], c) => {
      const x0 = 13 + c * 272, m = x0 + 130; frame(g, x0, 138, 260, 748, '#3e4854', '#2d353e', 4); write(g, name, m, 164, 27, INK);
      rows.forEach((row, i) => {
        const y = 256 + i * 172, xs = row.length > 1 ? [m - 62, m + 62] : [m], next = rows[i + 1];
        if (next) { const to = next.length > 1 ? [m - 62, m + 62] : [m]; for (const x of xs) line([x, y + 24], [x, y + 60]); if (xs.length > 1 || to.length > 1) line([m - 62, y + 60], [m + 62, y + 60]); for (const x of to) line([x, y + 60], [x, y + 92]); }
        xs.forEach((x, k) => { frame(g, x - 40, y - 26, 80, 52, '#0f1317', '#2d353e', 3); g.fillStyle = '#3e4854'; g.fillRect(x - 59, y - 53, 118, 24); write(g, row[k], x, y - 41, 19, INK, 116); });
      });
    });
    ['BCN', 'NAV', 'STROBE', 'LAND', 'TAXI', 'WING', 'LOGO', 'NO SMK', 'BELTS'].forEach((s, i) => write(g, s, 66 + i * 122.3, 976, 22, INK));
  } };
  // the selector of the power setting: at TO from the gear down to the landing (01-atr72-600.md, 3.1.8), and so is the box over the torque
  const power4 = { w: 410, h: 500, hz: 0.5, draw(g) { frame(g, 0, 0, 410, 500, FACE, FACE, 0); frame(g, 5, 5, 400, 490, FACE, '#45505c', 5); write(g, 'PWR MGT', 205, 42, 34, '#11161a'); for (const [s, x, y] of [['TO', 92, 184], ['MCT', 205, 98], ['CLB', 318, 184], ['CRZ', 318, 340]]) write(g, s, x, y, 30, '#11161a'); g.fillStyle = '#2b323a'; g.beginPath(); g.arc(205, 267, 76, 0, 7); g.fill(); frame(g, 85, 424, 240, 46, '#14181c', '#2b323a', 3); write(g, 'SPD TGT', 205, 448, 26, '#d5dbe0'); } };

  COCKPITS['models/atr72_600.json'] = {
    atlas: 1024,
    screens: [
      { id: 'pfd', uv: [0, 0, 256, 342], draw: 't_pfd', px: 768 }, { id: 'nd', uv: [256, 0, 512, 342], draw: 't_nd', px: 768 }, { id: 'ewd', uv: [512, 0, 768, 342], draw: 't_ewd', px: 768 }, { id: 'sys', uv: [768, 0, 1024, 342], draw: 't_sys', px: 768 },
      { id: 'stby', uv: [10, 352, 118, 460], draw: 't_stby', px: 384 }, { id: 'warn', uv: [328, 472, 543, 537], draw: 't_warn', px: 512 }, { id: 'fgcp', uv: [328, 342, 758, 472], draw: 't_fgcp', px: 896 },
      { id: 'gear', uv: [128, 342, 223, 495], draw: 't_gear', px: 256 }, { id: 'press', uv: [223, 342, 328, 540], draw: 't_press', px: 288 }, { id: 'fms', uv: [770, 351, 920, 449], draw: 't_fms', px: 512 },
      { id: 'pwr', uv: [0, 470, 128, 590], draw: power4, px: 256 }, { id: 'over', uv: [0, 620, 450, 1024], draw: overhead, px: 1024 },
    ],
    parts: [
      { id: 'seatback', outside: true, pick: [[9.051, 0.43, -0.66, 9.331, 1.28, -0.22]], tris: 568, pivot: [9.2, 0.8, -0.44] },   // the pilot's own: the eye goes where they stand when he looks back
      { id: 'column', pick: grow([[9.712, -0.073, 0.409, 9.878, 0.618, 0.471], [9.667, 0.506, 0.385, 9.687, 0.594, 0.495]]), tris: 88, pivot: COL, also: [LEFT], from: yoke, range: [-1, 1], dof: ['rz'], at: ([p]) => [lean(p)] },
      { id: 'wheel', on: 'column', pick: grow([[9.678, 0.582, 0.398, 9.748, 0.668, 0.482], [9.683, 0.593, 0.466, 9.753, 0.797, 0.614], [9.682, 0.593, 0.267, 9.754, 0.797, 0.414]]), tris: 432, pivot: HUB, also: [LEFT], from: yoke, range: [-1, 1], dof: ['rx'], at: ([, r]) => [roll(r)] },
      // the trim rocker, under the red button that puts the autopilot off, leans while the trim runs by hand: lower half for nose up
      { id: 'trim', on: 'wheel', pivot: [9.7185, 0.7505, 0.583], also: [[0, 0, -1.166]], make: (K) => [K.paint(K.box(0.007, 0.02, 0.0105, 0.002, 0, 0), DARK), K.paint(K.box(0.0035, 0.0062, 0.0062, -0.002, 0.0046, 0), WHITE), K.paint(K.box(0.0035, 0.0062, 0.0062, -0.002, -0.0046, 0), WHITE)], tick: (o, S, P, dt) => { rock(o, S, dt); } },
      { id: 'trim2', pivot: [9.134, 0.343, 0], make: (K) => [K.paint(K.box(0.024, 0.006, 0.013, 0, 0.002, 0), WHITE)], tick: (o, S, P, dt) => { rock(o, S, dt); } },
      ...[['L', 0.176, [9.687, 0.685, 0.259, 9.765, 0.765, 0.313], [9.627, 0.651, 0.233, 9.7, 0.721, 0.296], [9.284, 0.541, 0.155, 9.672, 0.995, 0.316]], ['R', -0.176, [9.687, 0.685, 0.567, 9.765, 0.765, 0.621], [9.627, 0.651, 0.587, 9.7, 0.721, 0.652], [9.287, 0.55, 0.561, 9.674, 0.995, 0.734]]].flatMap(([s, z, hand, wrist, sleeve]) => [
        { id: 'hand' + s, on: 'wheel', pick: grow([hand, wrist]), tris: 96, pivot: [...WRIST, 0.44 - z] }, { id: 'arm' + s, pick: grow([sleeve]), tris: 194, pivot: [...SHOULDER, 0.44 - z], from: yoke, range: [-1, 1], dof: ['rz', 'tx', 'ty', 'tz'], at: arm(-z) },
      ]),
      ...[1, 2].map((n) => { const z = n > 1 ? 0.08 : 0; return { id: 'power' + n, pick: grow([[9.476, 0.421, -0.078 + z, 9.506, 0.537, -0.072 + z], [9.481, 0.521, -0.097 + z, 9.514, 0.552, -0.055 + z]]), tris: 124, pivot: QUAD(-0.075 + z), from: power(n - 1), pace: 3, dof: ['rz'], at: (v) => { const [t, g] = [].concat(v, 0); return [(-20.9 * (1 - g) - 21.8 * t) * DEG]; } }; }),
      { id: 'flaps', pick: grow([[9.587, 0.417, 0.132, 9.624, 0.504, 0.138], [9.588, 0.492, 0.123, 9.642, 0.512, 0.147]]), tris: 116, pivot: QUAD(0.135), from: ckFlap, pace: 4, range: [0, 2], dof: ['rz', 'ty'], at: (v) => [(v < 1 ? 25.7 * v : 26.6 * v - 0.9) * DEG, 0.005 * Math.sin(Math.PI * v) ** 2] },
      { id: 'park', pick: grow([[9.428, 0.399, -0.138, 9.454, 0.451, -0.132], [9.424, 0.438, -0.151, 9.448, 0.462, -0.123]]), tris: 116, pivot: QUAD(-0.135), from: () => 1, dof: ['rz'], at: (v) => [-24 * v * DEG] },   // the file has it set; in flight it is off
      { id: 'gear', pick: grow([[9.902, 0.712, 0.151, 9.956, 0.74, 0.163], [9.883, 0.699, 0.14, 9.921, 0.737, 0.174]]), tris: 128, pivot: [9.954, 0.738, 0.157], from: ckGear, pace: 3.5, dof: ['rz', 'tx'], at: (v) => [82 * (v - 1) * DEG, -0.008 * Math.sin(Math.PI * v)],
        // red light in the knob: the legs are not down although they should be
        make: (K) => { const g = K.cyl(0.0085, 0.0085, 0.036, 20); g.rotateX(Math.PI / 2); g.translate(-0.052, -0.02, 0); return [K.lamp(0xff1a0a, g)]; }, tick: ({ made }, S, P) => { made[0].material.emissiveIntensity = S.warn?.includes('GEAR') ? P.glow * 1.5 : 0; } },
      { id: 'pwrset', pivot: [9.8945, 0.6322, -0.158], make: (K) => { const g = K.box(0.0016, 0.011, 0.0017, 0, 0.0075, 0); g.rotateX(-61.2 * DEG); g.rotateZ(-20.4 * DEG); return [K.paint(g, WHITE)]; } },
      // the pedals slide against each other and tip forward at the toes for the brakes; the shoes stay on them
      ...[['L', 0.335, -1], ['R', 0.545, 1]].flatMap(([s, z, way]) => [
        { id: 'pedal' + s, pick: grow([[10.206, 0.089, z - 0.05, 10.264, 0.211, z + 0.05]]), tris: 44, pivot: [10.255, 0.095, z], also: [LEFT], from: (S, P) => [ckPedal(27)(S, P), S.brake], pace: 6, range: [-1, 1], dof: ['tx', 'rz'], at: ([r, b]) => [0.045 * way * r, -14 * b * DEG] },
        { id: 'shoe' + s, on: 'pedal' + s, pick: grow([[10.014, 0.038, z - 0.05, 10.252, 0.163, z + 0.05]]), tris: 72, pivot: [10.255, 0.095, z] },
      ]),
      { id: 'tiller', pick: grow([[9.529, 0.417, -0.91, 9.623, 0.441, -0.878], [9.608, 0.424, -0.9, 9.632, 0.478, -0.876]]), tris: 96, pivot: [9.53, 0.43, -0.9], from: (S, P) => P.steer, range: [-0.7, 0.7], dof: ['ry'], at: (v) => [-2 * v] },
      { id: 'rest', pick: grow([[9.277, 0.736, -0.212, 9.572, 0.781, -0.158]]), tris: 64, pivot: [9.292, 0.757, -0.185], from: () => 1, dof: ['rz'], at: (v) => [94 * v * DEG] },   // the captain's right armrest is folded up, or it would hide the levers
    ],
    hot: [{ id: 'flaps', part: 'flaps', pad: 0.016 }, { id: 'gear', part: 'gear', pad: 0.02 }, { id: 'thr', part: ['power1', 'power2'] }, { id: 'trim', part: ['trim', 'trim2'], pad: 0.018, axis: [-1, -0.5, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [1, -40, 36], levers: [57, -53, 40], gear: [40, -29, 34], pedestal: [36, -36, 44], overhead: [74, 44, 64], left: [-80, -8, 62], right: [72, -10, 62] },
      tall: { panel: [-8.3, -35.4, 19.4] },
      limits: { yaw: [-140, 140], pitch: [-72, 62], fov: [16, 78] },
    },
  };
  // The rocker leans by how fast the trim moves (0.5° of elevator a second is all of it), only while a pilot flies
  function rock(o, S, dt) { const d = Number.isFinite(S.trim) && o.was !== undefined && S.modes?.ap !== 'AP' ? clamp((S.trim - o.was) / (0.4 * Math.max(dt, 1e-3)), -1, 1) : 0; if (Number.isFinite(S.trim)) o.was = S.trim; o.pivot.rotation.z = 13 * d * DEG; }
}
