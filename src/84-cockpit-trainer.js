// ───────────────────────── The trainer's cockpit (row of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// Two seats in line with the same controls, 1.4 m apart; both move, as linked controls do. The travels, the trim wheel, the plate
// under the levers and the gear lamps are this project's own (ค่าประมาณ: the trainer is a fictional aeroplane); the file has the
// levers but no trim control and no lamps.
{
  const CON = [-1.4, 0, 0], PANEL = [-1.4, 0.11, 0], REAR = [-1.475, 0.105, 0];   // the second seat: its consoles, its panel and stick, its pedals, from the first's
  const FLAT = [-0.5, -0.5, -0.5, 0.5];                // a plate lying on a console, its text upright for a pilot who looks forward
  const DARK = [0.0625, 0.5625], STEEL = [0.0625, 0.8125], WHITE = [0.1875, 0.9375], FONT = '"B612 Mono", ui-monospace, monospace';   // places in the model's palette
  // the plate under the levers, in metres of it (x to the right, y up = forward), centre at the middle of the box they stand in
  const quad = (g, w, h) => {
    const k = w / 0.108, slot = (x, a, b) => { g.lineCap = 'round'; g.strokeStyle = '#3a3f45'; g.lineWidth = 9 * k / 1000; g.beginPath(); g.moveTo(x * k, -a * k); g.lineTo(x * k, -b * k); g.stroke(); g.strokeStyle = '#020303'; g.lineWidth = 6 * k / 1000; g.stroke(); };
    const text = (s, x, y, size = 7, align = 'center') => { g.font = `700 ${size * k / 1000}px ${FONT}`; g.textAlign = align; g.fillText(s, x * k, -y * k); };
    g.fillStyle = '#15171a'; g.fillRect(0, 0, w, h); g.translate(w / 2, h / 2); g.textBaseline = 'middle';
    slot(-0.0245, -0.03, 0.024); slot(0.0305, -0.093, -0.057); slot(0.022, -0.008, 0.036);
    g.fillStyle = '#020303'; g.fillRect(0.0145 * k, -0.113 * k, 0.017 * k, 0.064 * k);
    g.fillStyle = '#d9dde0'; text('MAX', -0.0245, 0.035); text('IDLE', -0.0245, -0.041); text('POWER', -0.0245, -0.052, 6); text('RUN', 0.022, 0.047, 6); text('OFF', 0.022, -0.018, 6);
    text('UP', 0.0175, -0.0575, 6); text('T/O', 0.0175, -0.075, 6); text('LDG', 0.0175, -0.0925, 6); text('FLAP', 0.031, -0.045, 6);
    g.fillStyle = '#b9bec2'; text('NOSE DN', -0.017, 0.1, 5.5); text('NOSE UP', -0.017, 0.06, 5.5); text('TRIM', -0.017, 0.08, 6);
  };
  // the first field of the left console: where trim and flaps stand
  const console1 = { w: 244, h: 240, hz: 10, draw(g, S) {
    const line = (...p) => { g.beginPath(); p.forEach(([x, y], i) => (i ? g.lineTo(x, y) : g.moveTo(x, y))); g.stroke(); }, text = (s, x, y, size = 17, align = 'center') => { g.font = `${size}px ${FONT}`; g.textAlign = align; g.fillText(s, x, y); };
    g.strokeStyle = '#8b9196'; g.lineWidth = 3; g.strokeRect(2, 2, 240, 236); g.fillStyle = '#dfe3e6'; g.textBaseline = 'middle'; text('TRIM', 58, 22, 19); text('FLAP', 150, 22, 19); text('IGN', 212, 22, 19);
    const y0 = 52, y1 = 216, trim = clamp(Number.isFinite(S.trim) ? S.trim : 0, -15, 22), ty = y0 + (y1 - y0) * (trim + 15) / 37;   // the elevator's stops: 15° nose down, 22° nose up
    g.strokeStyle = '#dfe3e6'; g.lineWidth = 2; line([54, y0], [54, y1]); for (let d = -15; d <= 22; d += 5) { const y = y0 + (y1 - y0) * (d + 15) / 37; line([54, y], [d % 10 ? 62 : 66, y]); }
    text('DN', 82, y0 + 4, 15); text('UP', 82, y1 - 4, 15); g.fillStyle = '#ffffff'; g.beginPath(); g.moveTo(52, ty); g.lineTo(30, ty - 9); g.lineTo(30, ty + 9); g.fill();
    const f = clamp((S.cfg?.flapDeg ?? 0) / 40, 0, 1), fy = y0 + (y1 - y0) * f; g.fillStyle = '#dfe3e6'; line([140, y0], [140, y1]); for (const [v, s] of [[0, 'UP'], [0.5, 'T/O'], [1, 'LDG']]) { const y = y0 + (y1 - y0) * v; line([140, y], [152, y]); text(s, 156, y, 15, 'left'); }
    g.fillStyle = S.cfg?.flapMoving ? '#ffc23c' : '#3dff8a'; g.beginPath(); g.moveTo(138, fy); g.lineTo(116, fy - 9); g.lineTo(116, fy + 9); g.fill(); g.fillStyle = '#3dff8a'; text('ON', 214, 60, 17);
  } };
  // What the file prints on the consoles without the switch that belongs to it: [place across, toggle forward = on, or a knob], a row from
  // the front to the back. In flight: battery, generator, avionics, landing and navigation lights on, the starter and its pump off
  const ROWS = { L: [[0.8235, [0, 0, 0]], [0.687, [1, 0, 1]]], R: [[0.96, [1, 1, 1]], [0.8235, ['knob', 'knob', 'knob']], [0.687, [1, 'knob', 'knob']]] };
  const switches = (K) => {
    const steel = [], dark = [], white = [], at = (g, x, y, z) => { g.translate(x, y, z); return g; };
    for (const [side, z0] of [['L', -0.399], ['R', 0.271]]) for (const [x, row] of ROWS[side]) row.forEach((kind, i) => {
      const z = z0 + [0.0225, 0.0635, 0.105][i];
      if (kind === 'knob') { dark.push(K.cyl(0.0095, 0.011, 0.014, 20, x, 0.007, z)); white.push(K.box(0.009, 0.0008, 0.0016, x + 0.0045, 0.0142, z)); return; }
      const stem = K.cyl(0.0034, 0.0022, 0.02, 10, 0, 0.011, 0); stem.rotateZ((kind ? -24 : 24) * DEG); steel.push(at(stem, x, 0.001, z)); dark.push(K.cyl(0.0062, 0.0068, 0.003, 12, x, 0.0015, z));
    });
    return [K.paint(K.merge(steel), STEEL), K.paint(K.merge(dark), DARK), K.paint(K.merge(white), WHITE)];
  };
  // the strip under the middle screen: what the radio is set to and the distance it reads
  const radio = { w: 536, h: 100, hz: 4, draw(g, S) {
    const n = S.nav || {}; g.fillStyle = '#04140a'; g.fillRect(0, 0, 536, 100); g.fillStyle = '#3dff8a'; g.font = `44px ${FONT}`; g.textBaseline = 'middle'; g.textAlign = 'left'; g.fillText(`${n.appr || '---'} ${n.id || '--'}`, 24, 52);
    g.textAlign = 'right'; g.fillText(Number.isFinite(n.dme) ? `${n.dme.toFixed(1)} NM` : '--.- NM', 512, 52);
  } };

  COCKPITS['models/trainer.json'] = {
    atlas: 1024,
    screens: [
      { id: 'pfd', uv: [0, 0, 512, 512], draw: 'tr_pfd', px: 768 }, { id: 'nav', uv: [512, 0, 1024, 512], draw: 'tr_nav', px: 768 }, { id: 'eng', uv: [0, 512, 512, 1024], draw: 'tr_eng', px: 768 },
      { id: 'stby', uv: [512, 512, 768, 768], draw: 'tr_stby', px: 256 }, { id: 'ann', uv: [768, 640, 1024, 768], draw: 'tr_ann', px: 640 }, { id: 'radio', uv: [768, 512, 1024, 640], draw: radio, px: 512 },
      { id: 'console', uv: [518, 775, 763, 848], draw: console1, px: 320, dial: true },
    ],
    parts: [
      { id: 'seatback', outside: true, pick: [[0.662, 0.084, -0.193, 0.847, 1.059, 0.193]], tris: 496, pivot: [0.75, 0.5, 0] },   // the pilot's own: the eye goes where they stand when he looks back
      // the stick: 16° aft and 12° forward, 12° to a side
      { id: 'stick', pick: [[1.17, -0.04, -0.02, 1.252, 0.446, 0.022]], tris: 250, pivot: [1.237, -0.02, 0], also: [PANEL], from: ckStick({ up: 22, down: 15, ail: 20 }), range: [-1, 1], dof: ['rz', 'rx'], at: ([p, r]) => [(p > 0 ? 16 : 12) * p * DEG, 12 * r * DEG] },
      { id: 'power', pick: [[1.17, 0.37, -0.378, 1.22, 0.495, -0.342]], tris: 96, pivot: [1.197, 0.32, -0.36], also: [CON], from: ckThr(), dof: ['rz'], at: (v) => [(20 - 38 * v) * DEG] },
      // three gates, and a small move to the side between them
      { id: 'flaps', pick: [[1.105, 0.38, -0.315, 1.145, 0.442, -0.296]], tris: 76, pivot: [1.125, 0.34, -0.305], also: [CON], from: ckFlap, pace: 5, range: [0, 2], dof: ['rz', 'rx'], at: (v) => [(v - 1) * 17 * DEG, 4 * Math.sin(Math.PI * v) ** 2 * DEG] },
      // the handle comes out of its gate, goes over and drops in again
      { id: 'gear', pick: [[1.48, 0.41, -0.272, 1.552, 0.46, -0.254]], tris: 144, pivot: [1.549, 0.435, -0.262], also: [PANEL], from: ckGear, pace: 3.5, dof: ['rz', 'tx'], at: (v) => [(44 * v - 22) * DEG, -0.01 * Math.sin(Math.PI * v)] },
      ...[['R', 0.0715, 0.1575, 1], ['L', -0.1575, -0.0715, -1]].flatMap(([s, z0, z1, way]) => [
        { id: 'pedal' + s, pick: [[1.67, -0.02, z0, 1.776, -0.004, z1], [1.725, -0.036, z0, 1.81, 0.106, z1]], tris: 76, pivot: [1.72, -0.01, 0], also: [REAR], from: ckPedal(25), range: [-1, 1], dof: ['tx'], at: (v) => [0.035 * way * v] },
        { id: 'brake' + s, on: 'pedal' + s, pick: [[1.714, 0.018, z0, 1.756, 0.112, z1]], tris: 44, pivot: [1.736, 0.1, 0], also: [REAR], from: ckBrake, pace: 4, dof: ['rz'], at: (v) => [-13 * v * DEG] },   // the pad turns about the end of its arm
      ]),
      { id: 'plate', pivot: [1.2, 0.3886, -0.3355], also: [CON], make: (K) => { const p = K.plate(0.108, 0.214, quad); p.quaternion.set(...FLAT); return [p]; } },
      { id: 'switches', pivot: [0, 0.3575, 0], also: [CON], make: switches },
      { id: 'frame', pivot: [1.5384, 0.437, 0.262], also: [PANEL], make: (K) => [K.paint(K.box(0.0016, 0.043, 0.043), DARK)] },   // round the square picture of the standby instrument, on its eight-sided rim
      // the file leaves the two upper corners open between the panel and the glareshield, and the ground shone through: a dark plate behind each, its upper edge inside the glareshield
      { id: 'corners', pivot: [1.575, 0, 0], also: [PANEL], make: (K) => { const up = [[0.15, 0.745], [0.18, 0.738], [0.2, 0.731], [0.22, 0.7235], [0.24, 0.7065], [0.26, 0.6815], [0.28, 0.643]]; return [K.paint(K.merge([-1, 1].flatMap((side) => ckCover(K, up, -0.09, -0.002, 0.002).map((g) => { g.rotateY(side * 90 * DEG); return g; }))), DARK)]; } },
      { id: 'trim', pivot: [1.281, 0.384, -0.3125], also: [CON], from: ckTrim, range: [-15, 22], dof: ['rz'], at: (v) => [v * 9 * DEG],
        make(K) {   // a thumb wheel with ribs and one white mark, a third of it above the console
          const rib = Array.from({ length: 30 }, (_, i) => { const g = K.box(0.0022, 0.003, 0.0125, 0, 0.0295, 0); g.rotateZ(i / 30 * 2 * Math.PI); return g; });
          const drum = K.cyl(0.029, 0.029, 0.012, 40); drum.rotateX(Math.PI / 2); return [K.paint(K.merge([drum, ...rib]), DARK), K.paint(K.box(0.0026, 0.0034, 0.0128, 0, 0.0298, 0), WHITE)];
        } },
      // a green lamp for each leg that is down and locked, red while the legs move or the handle disagrees
      { id: 'lamps', pivot: [1.5485, 0.4275, -0.19], also: [PANEL],
        make: (K) => [[0.009, 0], [-0.006, -0.0135], [-0.006, 0.0135]].flatMap(([y, z]) => { const ring = K.cyl(0.0066, 0.0066, 0.004, 24), lens = K.cyl(0.0048, 0.0052, 0.003, 24); for (const [g, x] of [[ring, -0.001], [lens, -0.0035]]) { g.rotateZ(Math.PI / 2); g.translate(x, y, z); } return [K.lamp(0x08ff3c, lens), K.paint(ring, DARK)]; }),
        tick({ made }, S, P) { const c = S.cfg, down = c && c.gearLocked, moving = c && !c.gearLocked && (c.gear || c.gearPos > 0.01); for (const m of made) if (m.name === 'lamp') { m.material.emissive.set(moving ? 0xff1a0a : 0x08ff3c); m.material.emissiveIntensity = down || moving ? P.glow : 0; } } },
    ],
    hot: [{ id: 'flaps', part: 'flaps', pad: 0.014 }, { id: 'gear', part: 'gear', pad: 0.016 }, { id: 'thr', part: 'power' }, { id: 'trim', part: 'trim', axis: [-1, 0, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [0, -34, 44], levers: [-34, -54, 46], left: [-80, -12, 62], right: [80, -12, 62] },
      tall: { panel: [-14.8, -31.4, 15] },
      limits: { yaw: [-150, 150], pitch: [-72, 60], fov: [16, 78] },
    },
  };
}
