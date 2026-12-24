// ───────────────────────── The 172's cockpit (row of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// One cockpit for the 172S and the 172R. The flap switch as the Pilot's Operating Handbook of the 172S (NAV III, 172SPHAUS section 7,
// "Wing flap system") tells it: a lever in a slot with stops at 10° and 20°, moved to the right to pass them, and beside it a scale
// with a pointer that shows where the flaps are. Its throttle and mixture push in to open and to enrich. The figures of the travel
// are read from the model's own panel or are estimates (ค่าประมาณ).
{
  const FONT = '"B612 Mono", ui-monospace, monospace', DARK = [0.8125, 0.5625], STEEL = [0.3125, 0.8125], WHITE = [0.0625, 0.9375], CARPET = [0.8125, 0.6875], LINING = [0.5625, 0.6875];   // places in the model's palette
  const MARK = (deg) => -0.184 - 0.0419 * deg / 30;   // height of the flap scale's marks on the panel: UP, 10, 20, 30 as the file prints them
  // the slot of the flap lever, 15 × 66 mm, with the stops at 10° and 20° on its left edge (heights from the marks)
  const slot = (g, w, h) => {
    const k = w / 0.015, y = (deg) => h / 2 - (MARK(deg) + 0.205) * k, l = 0.0052 * k, r = 0.0126 * k, t = 0.0024 * k; g.fillStyle = '#131518'; g.fillRect(0, 0, w, h);
    g.beginPath(); g.moveTo(l, y(0) - 4 * t); g.lineTo(r, y(0) - 4 * t); g.lineTo(r, y(30) + 1.6 * t); g.lineTo(l, y(30) + 1.6 * t);
    for (const d of [20, 10]) { g.lineTo(l, y(d) + 2.6 * t); g.lineTo(l + 1.5 * t, y(d) + 2.6 * t); g.lineTo(l + 1.5 * t, y(d) + 1.4 * t); g.lineTo(l, y(d) + 1.4 * t); }
    g.closePath(); g.fillStyle = '#000000'; g.fill(); g.strokeStyle = '#5a6066'; g.lineWidth = 0.0005 * k; g.stroke();
  };
  // push-pull controls: the shaft of the file ends at the panel, so a longer one goes through it
  const shaft = (z) => (K) => { const g = K.cyl(0.0058, 0.0058, 0.09, 16); g.rotateZ(Math.PI / 2); g.translate(0.67, -0.205, z); return [K.paint(g, STEEL)]; };
  // the slip beside the trim wheel: white line at take-off, the pointer where the trim stands (28° nose up, 23° nose down at the elevator)
  const strip = { w: 102, h: 240, hz: 10, draw(g, S) {
    const y = (d) => 120 + clamp(d, -23, 28) * 3.4, t = Number.isFinite(S.trim) ? S.trim : 0; g.fillStyle = '#0d0f11'; g.fillRect(0, 0, 102, 240); g.strokeStyle = '#e8ebed'; g.fillStyle = '#e8ebed'; g.textAlign = 'left'; g.textBaseline = 'middle';
    for (let d = -20; d <= 25; d += 5) { g.lineWidth = d ? 3 : 6; g.beginPath(); g.moveTo(62, y(d)); g.lineTo(d ? 80 : 98, y(d)); g.stroke(); }
    g.font = `700 24px ${FONT}`; g.fillText('DN', 8, 24); g.fillText('UP', 8, 218); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(60, y(t)); g.lineTo(26, y(t) - 13); g.lineTo(26, y(t) + 13); g.fill();
  } };

  // The fuel selector's plate, 15 × 17 cm, the handle turning at its middle: the words stand beyond the end of the handle, which hid BOTH in the file
  const fuel = (g, w, h) => {
    const k = w / 0.15, word = (s, x, y, size) => { g.font = `700 ${size * k / 1000}px ${FONT}`; g.fillText(s, w / 2 + x * k, h / 2 - y * k); }; g.fillStyle = '#121417'; g.fillRect(0, 0, w, h); g.strokeStyle = '#aab0b4'; g.lineWidth = 0.0008 * k; g.strokeRect(0.003 * k, 0.003 * k, w - 0.006 * k, h - 0.006 * k);
    g.beginPath(); g.arc(w / 2, h / 2, 0.036 * k, Math.PI, 0); g.stroke(); g.fillStyle = '#e8ebed'; g.textAlign = 'center'; g.textBaseline = 'middle'; word('BOTH', 0, 0.068, 12); word('LEFT', -0.055, 0, 11); word('RIGHT', 0.0545, 0, 11); word('FUEL SELECTOR', 0, -0.055, 8);
  };
  // Where the file lets the wing into the cabin: the foot of each strut comes up through the carpet beside the front seats, the root of
  // the wing through the lining over the front posts. A carpeted box and a padded cover hide them, as trim does in the real one (shapes ค่าประมาณ).
  // side: −1 left, 1 right; the cover follows the wing's underside 4 mm below it.
  const strutBox = (K, side) => { const top = K.box(0.2, 0.06, 0.13); top.rotateX(-side * 30 * DEG); top.translate(0.368, -0.5875, side * 0.4565); return [K.paint(K.merge([top, K.box(0.2, 0.09, 0.06, 0.368, -0.655, side * 0.418)]), CARPET)]; };
  const rootCover = (K, side) => [K.paint(K.merge([...ckCover(K, [[0.094, 0.5335], [0.2, 0.54], [0.26, 0.546], [0.32, 0.557]], 0.12, side * 0.358, side * 0.475), ...ckCover(K, [[0.32, 0.557], [0.36, 0.571]], 0.12, side * 0.358, side * 0.455)]), LINING)];

  COCKPITS['models/c172s.json'] = {
    atlas: 2048,
    screens: [
      { id: 'pfd', uv: [139, 38, 886, 602], draw: 'g1000_pfd', px: 1024 }, { id: 'mfd', uv: [1163, 38, 1910, 602], draw: 'g1000_mfd', px: 1024 },
      { id: 'asi', uv: [148, 701, 487, 1040], draw: 'asi', px: 384, pad: 5, dial: true }, { id: 'ai', uv: [496, 701, 835, 1040], draw: 'ai', px: 384, pad: 5, dial: true }, { id: 'altm', uv: [844, 701, 1183, 1040], draw: 'altm', px: 384, pad: 5, dial: true },
      { id: 'compass', uv: [1229, 1065, 1557, 1209], draw: 'compass', px: 384, dial: true }, { id: 'strip', uv: [1741, 1065, 1843, 1304], draw: strip, px: 128, dial: true },
    ],
    parts: [
      { id: 'throttle', pick: [[0.55, -0.226, -0.032, 0.586, -0.184, 0.009], [0.579, -0.213, -0.02, 0.645, -0.197, -0.002]], tris: 114, pivot: [0, 0, 0], from: ckThr(), dof: ['tx'], at: (v) => [-0.028 + 0.068 * v], make: shaft(-0.0112) },
      { id: 'mixture', pick: [[0.585, -0.224, 0.041, 0.618, -0.186, 0.081], [0.611, -0.213, 0.052, 0.645, -0.197, 0.07]], tris: 114, pivot: [0, 0, 0], from: (S) => S.eng?.[0]?.mix ?? 1, pace: 2, dof: ['tx'], at: (v) => [-0.055 + 0.063 * v], make: shaft(0.061) },
      { id: 'flaps', pick: [[0.605, -0.185, 0.172, 0.645, -0.171, 0.18], [0.595, -0.186, 0.161, 0.611, -0.17, 0.191]], tris: 88, pivot: [0.64, -0.178, 0.176], from: ckFlap, pace: 5, range: [0, 3], dof: ['ty', 'tz'], at: (v) => [MARK(v * 10) + 0.178, 0.006 * Math.sin(Math.PI * v) ** 2] },
      { id: 'slot', pivot: [0.6356, -0.205, 0.1755], make: (K) => [K.plate(0.015, 0.066, slot, 8000)] },
      { id: 'pointer', pivot: [0.6335, MARK(0), 0.17], from: (S) => S.cfg?.flapDeg, range: [0, 30], dof: ['ty'], at: (d) => [MARK(d) - MARK(0)],
        make: (K) => { const tip = K.cyl(0.0024, 0.0024, 0.0022, 3); tip.rotateZ(Math.PI / 2); tip.rotateX(-Math.PI / 2); return [K.paint(K.merge([tip, K.box(0.0014, 0.0012, 0.004, 0, 0, 0.0025)]), WHITE)]; } },
      { id: 'fuelplate', pivot: [0.42, -0.6088, 0], make: (K) => [ckLie(K.plate(0.15, 0.17, fuel))] },
      { id: 'strutboxes', inside: true, pivot: [0, 0, 0], also: [[0, 0, 0]], make: (K, copy) => strutBox(K, copy ? 1 : -1) }, { id: 'rootcovers', inside: true, pivot: [0, 0, 0], also: [[0, 0, 0]], make: (K, copy) => rootCover(K, copy ? 1 : -1) },
      { id: 'toeboard', inside: true, pivot: [1.013, -0.692, 0], make: (K) => [K.paint(K.merge([K.box(0.014, 0.034, 0.76), ...[-1, 1].map((side) => { const g = K.box(0.014, 0.11, 0.03); g.rotateX(side * 45 * DEG); g.translate(0, 0.0755, side * 0.3675); return g; })]), CARPET)] },   // the file leaves a gap of a centimetre between the floor and the firewall, and a slit along each lower corner of it: the ground shone through them behind the pedals
      // the pedals hang on the bar at the floor; the co-pilot's go with them
      ...[['L', 0, -1], ['R', 0.184, 1]].flatMap(([s, z, way]) => [
        { id: 'pedal' + s, pick: [[0.852, -0.687, -0.351 + z, 0.91, -0.572, -0.331 + z]], tris: 20, pivot: [0.904, -0.672, -0.341 + z], also: [[0, 0, 0.5]], from: ckPedal(17.73), range: [-1, 1], dof: ['rz'], at: (v) => [-13 * way * v * DEG] },
        { id: 'brake' + s, on: 'pedal' + s, pick: [[0.824, -0.602, -0.384 + z, 0.872, -0.502, -0.3 + z]], tris: 44, pivot: [0.835, -0.598, -0.341 + z], also: [[0, 0, 0.5]], from: ckBrake, pace: 4, dof: ['rz'], at: (v) => [-14 * v * DEG] },
      ]),
      // the trim wheel: rolled down for nose up; 20° of wheel for a degree of elevator
      { id: 'trim', pick: [[0.471, -0.448, -0.06, 0.619, -0.302, -0.03]], tris: 144, pivot: [0.545, -0.375, -0.045], from: ckTrim, range: [-23, 28], dof: ['rz'], at: (v) => [v * 20 * DEG],
        make(K) { const rib = Array.from({ length: 36 }, (_, i) => { const g = K.box(0.004, 0.0032, 0.0262, 0, 0.0725, 0); g.rotateZ(i / 36 * 2 * Math.PI); return g; }); return [K.paint(K.merge(rib), DARK), K.paint(K.box(0.0045, 0.0036, 0.0266, 0, 0.0726, 0), WHITE)]; } },
    ],
    hot: [{ id: 'flaps', part: 'flaps' }, { id: 'thr', part: 'throttle' }, { id: 'trim', part: 'trim', axis: [0, -1, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [12, -24, 46], levers: [38, -40, 34], left: [-88, -14, 66], right: [85, -12, 62] },
      tall: { panel: [2.7, -21, 29] },
      limits: { yaw: [-150, 150], pitch: [-72, 45], fov: [16, 78] },
    },
  };
}
