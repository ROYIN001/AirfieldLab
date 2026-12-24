// ───────────────────────── The 737-800's flight deck (row of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// The model's cockpit is a node of its own, 'cabin'. Both pilots' yokes, columns, pedals and trim wheels move together, as they do on the type. The levers follow what is known in public
// of the type: thrust levers driven by the autothrottle, a speed brake lever that goes to UP by itself with the automatic ground spoilers, trim wheels that turn with the trim
// (research round 3, docs/research/03-airliners/02-b737-800.md, 09-afcs-autoland.md; gates at flaps 1 and 15: [BX3] of 83-panel-boeing.js). The travels of the levers are estimates (ค่าประมาณ).
// The file has faces for the pilots' four displays, the upper engine display, the standby display, the clocks, the glareshield panel, the FMC units and the pedestal. It has none for the lower
// engine display, the flap gauge, the gear lights and the plate of the levers: those are plates made here (`live`). The file has the other pilot's two displays the wrong way
// round; the PFD belongs outboard.
{
  const box = (...b) => b.map((v, i) => v + (i < 3 ? -0.001 : 0.001));   // the boxes round the pieces are read off to a millimetre
  const FO = [[0, 0, 1.06]], DARK = [0.8125, 0.8125], METAL = [0.9375, 0.9375], WHITE = [0.0625, 0.9375];   // the other pilot's controls from the captain's; places in the model's palette
  // Where the levers turn (x, y: the pivot in the model) and stand (degrees from upright, + aft), and the plate they come out of: its height, its forward edge
  const LEV = { top: 0.3735, x1: 16.47, thr: { x: 16.242, y: 0.3, a: [21, -26] }, flap: { x: 16.328, y: 0.27, a: (i) => -34 + 8.5 * i }, brake: { x: 16.335, y: 0.26, a: [-23, -13, 42] } };
  const at = (L, a) => (LEV.x1 - (L.x - Math.tan(a * DEG) * (LEV.top - L.y))) * 2000;   // where a lever comes through the plate
  // That plate, 2 units a millimetre, forward up: slots and names of the speed brake (left), the thrust levers and the flaps (right), and beside both wheels the scale of the trim, whose
  // pointer goes with the elevator's rest position (the sim trims with the elevator: a stabilizer waits for plan L2)
  const quad = { w: 580, h: 840, hz: 5, draw(g, S, mem) {
    const F = S.cfg.flaps || [], { flap, brake, thr } = LEV, tr = [150, 640], T = (v) => tr[0] + (tr[1] - tr[0]) * (v + 1) / 2;
    pkStill(g, mem, 'face', 0, 0, 580, 840, (q) => {
      pkBox(q, 0, 0, 580, 840, '#83878a'); const slot = (x, a, b, w = 20) => { pkBox(q, x - w / 2 - 4, a - 16, w + 8, b - a + 32, '#5c6063'); pkBox(q, x - w / 2, a - 12, w, b - a + 24, '#08090a'); };
      for (const x of [226, 354]) slot(x, at(thr, thr.a[1]), at(thr, thr.a[0]), 26); slot(70, at(brake, brake.a[0]), at(brake, brake.a[2])); slot(510, at(flap, flap.a(0)), at(flap, flap.a(8)));
      [['DOWN', 0], ['ARMED', 1], ['UP', 2]].forEach(([t, i]) => { const y = at(brake, brake.a[i]); pkLine(q, 86, y, 98, y, PK.white, 4); pkText(q, t, 102, y, 20, PK.white, 'l'); }); pkText(q, 'SPEED BRAKE', 110, 96, 18, PK.white);
      pkText(q, 'FLAP', 470, 96, 20, PK.white); F.forEach((d, i) => { const y = at(flap, flap.a(i)); pkLine(q, 480, y, 494, y, PK.white, 4); pkText(q, d.label, 474, y, 25, PK.white, 'r'); });
      for (const [x, k] of [[22, 1], [558, -1]]) { pkLine(q, x, tr[0], x, tr[1], PK.white, 3); for (let v = -1; v <= 1.01; v += 0.25) pkLine(q, x, T(v), x + k * (Math.abs(v % 0.5) < 0.01 ? 16 : 9), T(v), PK.white, 3); pkBox(q, x - 4, T(-0.35), 8, T(0.45) - T(-0.35), PK.green); }
      pkText(q, 'STAB', 34, 700, 15, PK.white); pkText(q, 'TRIM', 34, 718, 15, PK.white); pkText(q, 'NOSE DN', 40, 128, 14, PK.white); pkText(q, 'NOSE UP', 40, 664, 14, PK.white); pkText(q, 'STAB', 546, 700, 15, PK.white); pkText(q, 'TRIM', 546, 718, 15, PK.white);
      for (const x of [226, 354]) pkBox(q, x - 13, 640, 26, 90, '#08090a'); pkText(q, 'IDLE', 290, 656, 17, PK.white); pkText(q, 'CUTOFF', 290, 722, 17, PK.white); pkText(q, 'ENGINE START', 290, 760, 17, PK.white); pkText(q, 'PARK BRAKE', 110, 780, 15, PK.white); pkText(q, 'PULL', 110, 800, 13, PK.white);
    }, S.type);
    const y = T(clamp(S.trimN || 0, -1, 1)); for (const [x, k] of [[22, 1], [558, -1]]) pkPoly(g, [x + k * 6, y, x + k * 24, y - 9, x + k * 24, y + 9], '#fff', '#000', 2);
  } };
  // A plate w × h m with a drawing of PANELS (or of this file) that is drawn again as often as its hz, when what it shows can have changed. tilt: about z, −90° lying with its text for a pilot who
  // looks forward. lit: a screen, as bright as the file's; else a printed part with small lamps, as the engine's dials
  const live = (draw, w, h, { px = 2600, tilt = 0, lit = false } = {}) => ({
    make(K) {
      const p = K[lit ? 'screen' : 'plate'](w, h, () => {}, px), s = Math.sin(tilt / 2 * DEG) * Math.SQRT1_2, c = Math.cos(tilt / 2 * DEG) * Math.SQRT1_2; p.quaternion.set(s, -c, s, c); return [p];
    },
    tick(o, S, P, dt) {
      const m = o.made[0].material, c = m.emissiveMap?.image, D = ckDrawer(draw); m.emissiveIntensity = lit ? P.glow : 0.016 + 0.08 * P.glow; if (!c || !D || !S.type) return;
      o.late = (o.late ?? Infinity) + dt; if (o.late * D.hz < 1) return; o.late = 0; const g = c.getContext('2d'); g.setTransform(c.width / D.w, 0, 0, c.height / D.h, 0, 0); D.draw(g, S, o.mem ||= {}); m.emissiveMap.needsUpdate = true;
    },
  });
  // The wheel turns about the head of the column, whose axis points 18° down ahead: the turns about x, y and z (three.js: z first) that make a turn of a about that axis n
  const wheel = (a) => { const [x, y] = [0.951, -0.309], c = Math.cos(a), s = Math.sin(a), k = 1 - c, m13 = y * s, m23 = -x * s, m33 = c, m12 = x * y * k, m11 = x * x * k + c, ry = Math.asin(m13); return [Math.atan2(-m23, m33), ry, Math.atan2(-m12, m11)]; };
  // Once, when the screens have been cut: the five displays go DROP lower, or the glareshield hides the mode line of the PFD from the eye of the card; the other pilot's PFD and ND change places
  const DROP = -0.028, shift = (o, name, dz) => { const m = o.node.children.find((c) => c.name === name), a = m && m.geometry.attributes.position; if (!a) return; for (let i = 0; i < a.array.length; i += 3) { a.array[i + 1] += DROP; if (a.array[i + 2] > 0.2) a.array[i + 2] += dz; } a.needsUpdate = true; m.geometry.computeBoundingSphere?.(); };
  const lower = live('b_eicas2', 0.126, 0.126, { px: 3600, tilt: -63.43, lit: true }), turn = lower.tick;
  lower.tick = (o, S, P, dt) => { if (!o.placed) { o.placed = true; shift(o, 'ck_pfd', 0.25); shift(o, 'ck_nd', -0.25); shift(o, 'ck_eicas', 0); } turn(o, S, P, dt); };

  const SKIRT = [[16.091, 1.212], [16.27, 1.166], [16.429, 1.122], [16.569, 1.081], [16.808, 1.009], [17.047, 0.931], [17.285, 0.846]];   // the lower edge of the lining seen from above, x forward and z to the side
  COCKPITS['models/b738.json'] = {
    node: 'cabin', atlas: 2048,
    screens: [
      { id: 'pfd', uv: [0, 0, 512, 675.84], draw: 'b_pfd', px: 800 }, { id: 'nd', uv: [512, 0, 1024, 675.84], draw: 'b_nd', px: 800 }, { id: 'eicas', uv: [1024, 0, 1536, 675.84], draw: 'b_eicas', px: 720 },
      { id: 'stby', uv: [0, 1556.48, 256, 1884.16], draw: 'b_stby', px: 320 }, { id: 'clock', uv: [256, 1556.48, 512, 1884.16], draw: 'b_clock', px: 256 },
      { id: 'mcp', uv: [0, 675.84, 2048, 880.64], draw: 'b_mcp', px: 1800, dial: true }, { id: 'cdu', uv: [76, 906, 438, 1175], draw: 'b_cdu', px: 420 }, { id: 'ped', uv: [512, 880.64, 1269.76, 1884.16], draw: 'b_ped', px: 900, dial: true },
      { id: 'ovh', uv: [1269.76, 880.64, 2048, 2048], draw: 'b_ovh', px: 1000, dial: true },
    ],
    parts: [
      { id: 'seatback', outside: true, pick: [[15.804, 0.385, -0.766, 16.078, 1.224, -0.294]], tris: 272, pivot: [15.95, 0.8, -0.53] },   // the pilot's own: the eye goes where they stand when he looks back
      // columns 10° aft and 8° forward, wheels 107.5° to a side
      { id: 'column', pick: [box(16.516, 0.629, -0.564, 16.614, 0.717, -0.496), box(16.557, 0.072, -0.564, 16.833, 0.683, -0.496)], tris: 204, pivot: [16.8, 0.08, -0.53], also: FO, from: (S, P) => ckStick({ up: 22.2, down: 19.3, ail: 18 })(S, P)[0], range: [-1, 1], dof: ['rz'], at: (v) => [(v > 0 ? 10 : 8) * v * DEG] },
      { id: 'yoke', on: 'column', pick: [box(16.522, 0.645, -0.714, 16.596, 0.795, -0.346)], tris: 234, pivot: [16.562, 0.698, -0.53], also: FO, from: (S, P) => ckStick({ up: 22.2, down: 19.3, ail: 18 })(S, P)[1], range: [-1, 1], dof: ['rx', 'ry', 'rz'], at: (v) => wheel(107.5 * v * DEG) },
      ...[['L', -0.688, -0.572, -0.64, -0.62, -1], ['R', -0.488, -0.373, -0.44, -0.42, 1]].flatMap(([s, z0, z1, a0, a1, way]) => [
        { id: 'pedal' + s, pick: [box(16.962, 0.197, a0, 17.028, 0.363, a1)], tris: 24, pivot: [17.02, 0.36, (a0 + a1) / 2], also: FO, from: ckPedal(26), range: [-1, 1], dof: ['rz'], at: (v) => [20 * way * v * DEG] },
        { id: 'brake' + s, on: 'pedal' + s, pick: [box(16.922, 0.141, z0, 16.988, 0.259, z1)], tris: 44, pivot: [16.945, 0.15, (z0 + z1) / 2], also: FO, from: ckBrake, pace: 4, dof: ['rz'], at: (v) => [-14 * v * DEG] },
      ]),
      ...[['1', -0.038, -0.026, -0.056, -0.008, 0], ['2', 0.026, 0.038, 0.008, 0.056, 1]].map(([s, a0, a1, b0, b1, i]) => (
        { id: 'thr' + s, pick: [box(16.245, 0.33, a0, 16.325, 0.5, a1), box(16.288, 0.492, b0, 16.332, 0.532, b1)], tris: 76, pivot: [LEV.thr.x, LEV.thr.y, (a0 + a1) / 2], from: ckThr(i), dof: ['rz'], at: (v) => [(LEV.thr.a[0] + (LEV.thr.a[1] - LEV.thr.a[0]) * v + 19) * DEG] })),
      // nine positions; the handle is lifted out of one detent and dropped in the next
      { id: 'flaps', pick: [box(16.275, 0.33, 0.106, 16.32, 0.44, 0.114), box(16.274, 0.435, 0.087, 16.296, 0.455, 0.132)], tris: 56, pivot: [LEV.flap.x, LEV.flap.y, 0.11], from: ckFlap, pace: 5, range: [0, 8], dof: ['rz', 'ty'], at: (v) => [(LEV.flap.a(v) - 14.4) * DEG, 0.005 * Math.sin(Math.PI * v) ** 2] },
      { id: 'speedbrake', pick: [box(16.36, 0.33, -0.114, 16.41, 0.42, -0.106), box(16.385, 0.416, -0.127, 16.415, 0.434, -0.093)], tris: 56, pivot: [LEV.brake.x, LEV.brake.y, -0.11], from: (S) => S.b7?.sb, pace: 4, range: [0, 2], dof: ['rz'], at: (v) => { const a = LEV.brake.a, i = v < 1 ? 0 : 1; return [(a[i] + (a[i + 1] - a[i]) * (v - i) - a[0]) * DEG]; } },
      // the wheels run fast on the real one, many turns from stop to stop: 40° here for a degree of the elevator
      ...[['1', -0.189, -0.15], ['2', 0.15, 0.189]].map(([s, z0, z1]) => ({ id: 'trim' + s, pick: [box(16.175, 0.232, z0, 16.425, 0.478, z1)], tris: 180, pivot: [16.3, 0.355, (z0 + z1) / 2], from: ckTrim, range: [-20, 23], dof: ['rz'], at: (v) => [v * 40 * DEG] })),
      // the handle comes out of its gate and goes over the middle to the other end
      { id: 'gear', pick: [box(16.757, 0.659, 0.207, 16.853, 0.706, 0.223), box(16.719, 0.635, 0.2, 16.771, 0.685, 0.23)], tris: 104, pivot: [16.853, 0.7, 0.215], from: ckGear, pace: 3, dof: ['rz', 'tx'], at: (v) => [-45 * (1 - v) * DEG, -0.012 * Math.sin(Math.PI * v)] },
      // the other pilot leaves the controls to the one who flies: hands off the yoke, on the lap
      { id: 'arms', node: 'pilotR', pick: [box(-0.006, 0.163, -0.277, 0.38, 0.46, -0.116), box(-0.006, 0.163, 0.116, 0.38, 0.46, 0.277), box(0.344, 0.202, -0.211, 0.494, 0.281, -0.128), box(0.344, 0.202, 0.128, 0.494, 0.281, 0.209)], tris: 520, pivot: [0.032, 0.43, 0], from: () => 1, dof: ['rz'], at: (v) => [-16 * v * DEG] },
      // the armrest beside the levers is folded up, or it would lie over them
      { id: 'armrest', pick: [box(15.956, 0.693, -0.282, 16.309, 0.748, -0.228)], tris: 42, pivot: [15.975, 0.72, -0.255], from: () => 1, dof: ['rz'], at: (v) => [97 * v * DEG] },
      { id: 'bezels', pick: [[-0.771, -0.539], [-0.521, -0.289], [-0.135, 0.095], [0.289, 0.521], [0.539, 0.771]].map(([a, b]) => box(16.839, 0.539, a, 16.861, 0.771, b)), tris: 220, pivot: [16.85, 0.655, 0], from: () => 1, dof: ['ty'], at: (v) => [DROP * v] },
      { id: 'quadrant', pivot: [16.26, LEV.top, 0], ...live(quad, 0.29, 0.42, { tilt: -90, px: 2200 }) },
      { id: 'cutoff', pivot: [16.12, LEV.top, 0], make: (K) => [-0.032, 0.032].flatMap((z) => [K.paint(K.box(0.008, 0.05, 0.008, 0.02, 0.022, z), METAL), K.paint(K.box(0.02, 0.016, 0.022, 0.02, 0.052, z), WHITE)]) },   // the start levers, at IDLE
      { id: 'lower', pivot: [16.561, 0.4022, 0], ...lower },
      { id: 'lowerFrame', pivot: [16.561, 0.4, 0], make: (K) => { const b = K.box(0.012, 0.146, 0.146); b.rotateZ(-63.43 * DEG); b.translate(-0.002, -0.006, 0); return [K.paint(b, DARK)]; } },
      { id: 'sill', inside: true, pivot: [15.25, 0.095, 1.428], make: (K) => [K.paint(K.box(0.66, 0.06, 0.012), DARK)] },   // the file leaves a slit between the floor and the lining behind the other seat: daylight in the corner by the door
      // and the lining ends 4.5 cm over the floor beside both pilots' feet, with nothing outboard of the gap: a skirting board behind its lower edge
      { id: 'skirts', inside: true, pivot: [0, 0.11, 0], make: (K) => [K.paint(K.merge([-1, 1].flatMap((side) => SKIRT.slice(1).map(([x, z], i) => { const [a, c] = SKIRT[i], g = K.box(Math.hypot(x - a, z - c) + 0.01, 0.06, 0.01); g.rotateY(-side * Math.atan2(z - c, x - a)); g.translate((a + x) / 2, 0, side * ((c + z) / 2 + 0.012)); return g; }))), DARK)] },
      { id: 'flapGauge', pivot: [16.848, 0.655, 0.143], ...live('b_flap', 0.088, 0.21) },
      { id: 'gearPlate', pivot: [16.848, 0.655, 0.2415], ...live('b_gear', 0.09, 0.21) },
    ],
    hot: [{ id: 'flaps', part: 'flaps', pad: 0.02 }, { id: 'gear', part: 'gear', pad: 0.025 }, { id: 'thr', part: ['thr1', 'thr2'], pad: 0.012 }, { id: 'trim', part: ['trim1', 'trim2'], pad: 0.006, axis: [-1, 0, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [0, -31, 30], levers: [24.5, -61, 40, [-0.15, 0.08, 0.36]], gear: [40, -20, 32], left: [-75, -10, 62], right: [75, -10, 62], overhead: [86, 47, 62] },   // levers: leaning over the pedestal, for from the seat the right thrust lever hides the flap lever
      tall: { panel: [-8.6, -28.6, 17.5] },
      limits: { yaw: [-120, 130], pitch: [-65, 65], fov: [18, 78] },
    },
  };
}
