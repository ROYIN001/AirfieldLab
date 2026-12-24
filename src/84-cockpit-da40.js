// ───────────────────────── The DA40's cockpit (row of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// One model file for two aeroplanes: the DA40 180 (petrol engine: throttle, propeller and mixture levers; fuel from the left or the
// right tank) and the DA40 D (diesel with an electronic engine control: one power lever; fuel selector NORMAL, EMERGENCY, OFF). The
// controls are those the two airplane flight manuals describe in section 7 (DA40 180: Doc. 6.01.01-E; DA40 D: Doc. 6.01.05-E): flap
// switch with three positions and three lamps, trim wheel on the centre console (forward is nose down, a mark on it stands for the
// take-off), sticks and hanging pedals on both sides. Travels and the look of the placards are estimates (ค่าประมาณ).

// A real display of these cockpits is 4:3 (1024 × 768 dots) and the glass in the Diamonds' files is a little wider: the drawer called
// `name` in its own shape, and the black mask round the display on the rest. w: the glass's width for a height of 768
function ckGlass(name, w, hz) { return { w, h: 768, hz, draw(g, S, mem) { g.translate((w - 1024) / 2, 0); g.beginPath(); g.rect(0, 0, 1024, 768); g.clip(); PANELS[name].draw(g, S, mem); } }; }
// How a plate lies on a surface that leans aft by a (radians; 0: flat, its text upright for a pilot who looks forward)
function ckLie(p, a = 0) { const s = Math.sin(a / 2) / 2, c = Math.cos(a / 2) / 2; p.quaternion.set(s - c, -s - c, s - c, s + c); return p; }
// Boxes that follow a line seen from the side, points [x, y] from aft to fore, t thick (up from it, or down if negative), between z0 and z1:
// a cover over what a file lets through the lining. Used by the 172's row too
function ckCover(K, line, t, z0, z1) {
  return line.slice(1).map((to, i) => {
    const from = line[i], mid = (from[0] + to[0]) / 2, g = K.box(1, Math.abs(t), Math.abs(z1 - z0), mid, t / 2, (z0 + z1) / 2), a = g.attributes.position.array;
    for (let k = 0; k < a.length; k += 3) { const [x, y] = a[k] < mid ? from : to; a[k] = x; a[k + 1] += y; }   // corners moved to the points themselves
    const ix = g.index.array; if (i < line.length - 2) ix.fill(0, 0, 6); if (i) ix.fill(0, 6, 12); return g;   // and no ends where two boxes meet (a box has its fore face first, then the aft one): their edges would glitter
  });
}
{
  const FONT = '"B612 Mono", ui-monospace, monospace', DARK = [0.1875, 0.5625], WHITE = [0.0625, 0.9375], LINING = [0.5625, 0.6875], FLOOR = [0.8125, 0.6875];   // places in the model's palette
  const diesel = (S) => S.type === 'da40d';
  // The quadrant's labels on its aft slope and on the first slope ahead of the levers; cols: [z, name, words at the ends of the slot]
  const COLS = [[-0.0315, 'THROTTLE', ['IDLE', 'MAX']], [0, 'PROP', ['LOW RPM', 'HIGH RPM']], [0.0315, 'MIXTURE', ['LEAN', 'RICH']]], ONE = [[0, 'POWER', ['IDLE', 'MAX']]];
  const names = (cols, ahead) => (g, w, h) => {
    const k = w / 0.098, say = (s, z, y, mm) => { g.font = `700 ${mm * k / 1000}px ${FONT}`; g.fillText(s, w / 2 + z * k, h * y); };
    g.fillStyle = '#1b1d20'; g.fillRect(0, 0, w, h); g.fillStyle = '#e4e7ea'; g.textAlign = 'center'; g.textBaseline = 'middle';
    for (const [z, name, ends] of cols) if (ahead) ends[1].split(' ').forEach((s, i, a) => say(s, z + 0.0105, 0.5 + (i - (a.length - 1) / 2) * 0.16, 4)); else { say(ends[0], z, 0.24, 4.2); say(name, z, 0.62, 5.6); }
  };
  const slot = (g, w, h) => { g.fillStyle = '#24282c'; g.fillRect(0, 0, w, h); g.fillStyle = '#4b5157'; g.fillRect(w * 0.24, h * 0.07, w * 0.52, h * 0.86); g.fillStyle = '#030304'; g.fillRect(w * 0.31, h * 0.1, w * 0.38, h * 0.8); };
  // the fuel selector's plate: the pointer stands on the tank in use
  const fuel = { w: 260, h: 260, hz: 2, draw(g, S) {
    const at = (a, r) => [130 + r * Math.sin(a * DEG), 130 - r * Math.cos(a * DEG)], say = (s, a, r, size, col) => { g.fillStyle = col; g.font = `700 ${size}px ${FONT}`; g.fillText(s, ...at(a, r)); }, D = diesel(S);
    g.fillStyle = '#17191b'; g.fillRect(0, 0, 260, 260); g.textAlign = 'center'; g.textBaseline = 'middle'; g.strokeStyle = '#e8ebed'; g.lineWidth = 5; g.beginPath(); g.arc(130, 130, 82, (-90 - 50) * DEG, (-90 + 50) * DEG); g.stroke();
    for (const a of [-50, 50, 180]) { g.beginPath(); g.moveTo(...at(a, 74)); g.lineTo(...at(a, 90)); g.stroke(); }
    g.fillStyle = '#e8ebed'; g.font = `700 21px ${FONT}`; g.fillText('FUEL', 130, 24); say(D ? 'NORMAL' : 'LEFT', -76, 97, 17, '#e8ebed'); say(D ? 'EMERG' : 'RIGHT', 76, 97, 17, D ? '#ff5a46' : '#e8ebed'); say('OFF', 180, 108, 21, '#ff5a46');
  } };
  const stick = [ckStick({ up: 18, down: 16, ail: 16.5 }), ckStick({ up: 23, down: 15, ail: 16.5 })], CO = [[0, 0, 0.5]], CP = [[0, 0, 0.47]];

  COCKPITS['models/da40.json'] = {
    atlas: 1024,
    screens: [
      { id: 'pfd', uv: [56, 17, 456, 303], draw: ckGlass('g1000_pfd', 1075, 20), px: 1024 }, { id: 'mfd', uv: [568, 17, 968, 303], draw: ckGlass('g1000_mfd', 1075, 8), px: 1024 },
      { id: 'asi', uv: [64, 340, 224, 500], draw: 'asi', px: 384, dial: true }, { id: 'ai', uv: [230, 340, 390, 500], draw: 'ai', px: 384, dial: true }, { id: 'altm', uv: [396, 340, 556, 500], draw: 'altm', px: 384, dial: true },
      { id: 'compass', uv: [562, 340, 672, 415], draw: 'compass_s', px: 320, dial: true }, { id: 'flaplamps', uv: [230, 505, 310, 625], draw: 'da40_flap', px: 256, dial: true }, { id: 'fuel', uv: [320, 505, 450, 635], draw: fuel, px: 384, dial: true },
    ],
    parts: [
      { id: 'stick', pick: [[0.348, -0.023, -0.262, 0.401, 0.25, -0.239], [0.326, 0.222, -0.268, 0.375, 0.346, -0.23], [0.332, 0.334, -0.257, 0.347, 0.349, -0.243]], tris: 198, pivot: [0.388, -0.02, -0.25], also: CO,
        from: (S, P) => stick[+diesel(S)](S, P), range: [-1, 1], dof: ['rz', 'rx'], at: ([p, r]) => [(p > 0 ? 14 : 12) * p * DEG, 13 * r * DEG] },
      // three levers in one quadrant, aft 32° to forward 32°; the file has them at 10° aft, 14° and 22° forward. The diesel's one stands in the middle slot
      { id: 'throttle', pick: [[0.431, 0.119, -0.035, 0.459, 0.236, -0.026], [0.417, 0.231, -0.047, 0.448, 0.263, -0.015]], tris: 88, pivot: [0.455, 0.12, -0.0315], from: ckThr(), dof: ['rz'], at: (v) => [(22 - 64 * v) * DEG],
        tick({ pivot }, S) { pivot.position.z = diesel(S) ? 0 : -0.0315; } },
      { id: 'prop', pick: [[0.451, 0.119, -0.004, 0.487, 0.234, 0.005], [0.472, 0.23, -0.013, 0.499, 0.26, 0.013]], tris: 58, pivot: [0.455, 0.12, 0], from: (S) => S.eng?.[0]?.prop ?? 1, pace: 2, dof: ['rz'], at: (v) => [(45.7 - 64 * v) * DEG], tick({ pivot }, S) { pivot.visible = !diesel(S); } },
      { id: 'mixture', pick: [[0.451, 0.118, 0.027, 0.502, 0.23, 0.035], [0.489, 0.224, 0.018, 0.516, 0.254, 0.044]], tris: 58, pivot: [0.455, 0.12, 0.0315], from: (S) => S.eng?.[0]?.mix ?? 1, pace: 2, dof: ['rz'], at: (v) => [(53.8 - 64 * v) * DEG], tick({ pivot }, S) { pivot.visible = !diesel(S); } },
      { id: 'slots', pick: [[0.404, 0.176, -0.035, 0.506, 0.182, -0.028], [0.404, 0.176, 0.028, 0.506, 0.182, 0.035]], tris: 24, pivot: [0.455, 0.179, 0], tick({ pivot }, S) { pivot.visible = !diesel(S); } },
      { id: 'names', pivot: [0.455, 0.16, 0], make: (K) => [COLS, ONE].flatMap((cols) => [false, true].map((ahead) => { const p = ckLie(K.plate(0.098, ahead ? 0.03 : 0.036, names(cols, ahead), 6000), (ahead ? -17.8 : 32.5) * DEG); p.position.set(ahead ? 0.0341 : -0.0683, ahead ? 0.0144 : -0.002, 0); return p; })),
        tick({ made }, S) { made.forEach((m, i) => { m.visible = i > 1 === diesel(S); }); } },
      // the flap switch, 22° to each side of the middle, stands to the right of its three lamps
      { id: 'flaps', pick: [[0.699, 0.207, 0.173, 0.719, 0.215, 0.181], [0.689, 0.205, 0.166, 0.703, 0.217, 0.188]], tris: 76, pivot: [0.72, 0.211, 0.177], from: ckFlap, pace: 7, range: [0, 2], dof: ['rz', 'tz'], at: (v) => [(v - 1) * 24 * DEG, 0.03] },
      { id: 'slot', pivot: [0.718, 0.2105, 0.207], make: (K) => [K.plate(0.015, 0.032, slot, 8000)] },
      { id: 'selector', pick: [[0.096, 0.108, -0.007, 0.162, 0.132, 0.007]], tris: 44, pivot: [0.1195, 0.12, 0], from: () => 50, range: [0, 90], dof: ['ry'], at: (v) => [v * DEG] },
      // the pedals hang from the panel; the toe brake turns the pad, and the bar under it, about the end of the arm
      ...[['L', 0, -1], ['R', 0.14, 1]].flatMap(([s, z, way]) => [
        { id: 'pedal' + s, pick: [[0.898, -0.068, -0.313 + z, 0.942, 0.066, -0.298 + z]], tris: 20, pivot: [0.935, 0.065, -0.3055 + z], also: CP, from: ckPedal(29), range: [-1, 1], dof: ['rz'], at: (v) => [13 * way * v * DEG] },
        { id: 'brake' + s, on: 'pedal' + s, pick: [[0.884, -0.108, -0.346 + z, 0.926, -0.024, -0.264 + z], [0.866, -0.135, -0.345 + z, 0.892, -0.107, -0.265 + z]], tris: 88, pivot: [0.905, -0.066, -0.3055 + z], also: CP, from: ckBrake, pace: 4, dof: ['rz'], at: (v) => [-14 * v * DEG] },
      ]),
      // the trim wheel between the seats: 10° of it for a degree of elevator (ค่าประมาณ), rolled forward for nose down
      { id: 'trim', pick: [[0.205, 0.055, -0.013, 0.319, 0.167, 0.013]], tris: 144, pivot: [0.262, 0.111, 0], from: ckTrim, range: [-16, 23], dof: ['rz'], at: (v) => [v * 10 * DEG],
        make(K) { const rib = Array.from({ length: 40 }, (_, i) => { const g = K.box(0.0032, 0.0026, 0.0246, 0, 0.056, 0); g.rotateZ(i / 40 * 2 * Math.PI); return g; }); return [K.paint(K.merge(rib), DARK), K.paint(K.box(0.0036, 0.003, 0.025, 0, 0.0562, 0), WHITE)]; } },
      // the file lets the root of the wing through the side of the cabin, low beside the seats: a ledge 4 mm above it, as the lining runs over the spar's fittings (shape ค่าประมาณ)
      { id: 'ledges', inside: true, pivot: [0, 0, 0], also: [[0, 0, 0]], make: (K, copy) => { const side = copy ? 1 : -1; return [K.paint(K.merge(ckCover(K, [[-0.76, -0.11], [-0.6, -0.074], [-0.5, -0.059], [-0.4, -0.047], [-0.3, -0.037], [-0.1, -0.035], [0, -0.041], [0.1, -0.055], [0.2, -0.077], [0.3, -0.111], [0.36, -0.135]], -0.11, side * 0.457, side * 0.54)), LINING)]; } },
      // the floor of each footwell ends a centimetre short of the wall at its front corner: a carpet under it, where the ground shone through
      { id: 'footwells', inside: true, pivot: [0.942, -0.2148, 0], make: (K) => [K.paint(K.merge([-1, 1].map((side) => K.box(0.09, 0.004, 0.1, 0, 0, side * 0.245))), FLOOR)] },
    ],
    hot: [{ id: 'flaps', part: 'flaps', pad: 0.014 }, { id: 'thr', part: 'throttle' }, { id: 'trim', part: 'trim', axis: [-1, 0, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [10, -28, 36], levers: [40, -46, 42], left: [-85, -12, 62], right: [80, -12, 62] },
      tall: { panel: [2.2, -27.5, 22] },
      limits: { yaw: [-150, 150], pitch: [-72, 45], fov: [16, 78] },
    },
  };
}
