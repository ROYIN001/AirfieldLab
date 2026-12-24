// ───────────────────────── The flight deck of the A320 family (rows of COCKPITS, how-to in 84-cockpit.js) ─────────────────────────
// One cockpit for the A320ceo and the A320neo, whose files hold the same pieces, and for the A321s and the A330-300, which sit in it
// (77-model-a320.js). The screens are those of 83-panel-airbus.js. The way the controls work follows the type's manuals as the research quotes them
// (09-afcs-autoland.md, 08-fbw-laws.md §3.8) and public descriptions of the flight deck; travels and wheel turns without a source are estimates (ค่าประมาณ):
// - The sidesticks are not joined and nothing moves them but a hand: only the captain's moves here, with the pilot's stick, and not with the Autopilot.
// - The thrust levers stand in the CL gate while the autothrust flies; the engines follow without them. Pulled back at RETARD.
// - The flap lever has five gates and is lifted from one to the next. It stands on the picture a_ped, which has the marks at the same places.
// - The speed brake lever is pulled up to arm the ground spoilers, and stays there when they come out.
// - The trim wheels turn with the stabilizer, by themselves in normal law.
{
  const WHITE = [0.0625, 0.9375], GREY = [0.3125, 0.6875], FO = [[0, 0, 1.0595]];   // places in the model's palette; from the captain's pedals to the co-pilot's
  // angle of the thrust levers over their quadrant, degrees, from S.bus.lever: idle 0, CL 25 (0.8), MCT 35 (0.9), TOGA 45 (1) (09-afcs-autoland.md §3.9.6); the file has them in CL
  const TLA = (v) => (v < 0.8 ? 25 * v / 0.8 : 25 + 100 * (v - 0.8));
  const SLOPE = 0.0268;   // the pedestal rises forward: metres up for each metre ahead
  // a wheel's own marks show that it turns: ribs round the rim and one white bar
  const rim = (K) => { const rib = Array.from({ length: 48 }, (_, i) => { const g = K.box(0.0025, 0.002, 0.0206, 0, 0.1178, 0); g.rotateZ(i / 48 * 2 * Math.PI); return g; }), bar = [0, 1, 2].map((i) => { const g = K.box(0.01, 0.0024, 0.021, 0, 0.1178, 0); g.rotateZ(i / 3 * 2 * Math.PI); return g; }); return [K.paint(K.merge(rib), GREY), K.paint(K.merge(bar), WHITE)]; };
  // The lower display (system pages) stands so low in the file that the pedestal hides it from both seats, while the real one is seen under the upper display. So
  // a second one lies on the front of the pedestal, over the radio panel the file has between the two computers' keyboards: 14 cm square, 22° up, in a low frame
  const LOWER = { tilt: 22 * DEG, size: 0.142, hz: 4 };
  const lower = {
    id: 'lower', pivot: [14.33, 1.271, 0], make(K) {
      const f = K.box(0.164, 0.05, 0.158, 0, -0.0252, 0), a = (Math.PI / 2 - LOWER.tilt) / 2, s = Math.sin(a) * Math.SQRT1_2, c = Math.cos(a) * Math.SQRT1_2; f.rotateZ(LOWER.tilt); let ctx = null;
      const p = K.screen(LOWER.size, LOWER.size, (g) => { g.fillStyle = '#000000'; g.fillRect(0, 0, 9999, 9999); ctx = g; }, 3600); p.quaternion.set(-s, -c, -s, c); p.userData.ctx = ctx; return [p, K.paint(f, [0.0625, 0.5625])];
    },
    tick(o, S, P, dt) {
      const [p] = o.made, { ctx } = p.userData, m = p.material; m.emissiveIntensity = P.glow; o.late = (o.late ?? 1) + dt; if (!ctx || !S.spd || o.late * LOWER.hz < 1) return;
      const D = PANELS.a_sd, k = ctx.canvas.width / D.w; o.late = 0; ctx.setTransform(k, 0, 0, k, 0, 0); D.draw(ctx, S, o.mem ||= {}); m.emissiveMap.needsUpdate = true;
    },
  };
  const row = () => ({
    atlas: 1024,
    screens: [
      { id: 'pfd', uv: [0, 0, 256, 256], draw: 'a_pfd', px: 1024 }, { id: 'nd', uv: [256, 0, 512, 256], draw: 'a_nd', px: 1024 }, { id: 'ewd', uv: [512, 0, 768, 256], draw: 'a_ewd', px: 800 }, { id: 'sd', uv: [768, 0, 1024, 256], draw: 'a_sd', px: 256 },
      { id: 'isis', uv: [204.8, 256, 337.9, 389.1], draw: 'a_isis', px: 512 }, { id: 'mcdu', uv: [26, 267, 179, 377], draw: 'a_mcdu', px: 512 }, { id: 'fcu', uv: [471, 256, 1024, 348.2], draw: 'a_fcu', px: 1024, dial: true }, { id: 'gearlt', uv: [337.9, 256, 471, 389.1], draw: 'a_gear', px: 512, dial: true },
      { id: 'warn', uv: [747.5, 348.2, 1024, 440.3], draw: 'a_warn', px: 384, dial: true }, { id: 'baro', uv: [471, 348.2, 747.5, 440.3], draw: 'a_baro', px: 512, dial: true }, { id: 'clock', uv: [204.8, 389.1, 337.9, 522.2], draw: 'a_clock', px: 384, dial: true },
      { id: 'rmp', uv: [337.9, 389.1, 471, 522.2], draw: 'a_rmp', px: 256, dial: true }, { id: 'ped', uv: [747.5, 573.4, 1024, 849.9], draw: 'a_ped', px: 768, dial: true },
    ],
    parts: [
      { id: 'seatback', outside: true, pick: [[13.581, 1.096, -0.761, 13.858, 1.884, -0.299]], tris: 304, pivot: [13.72, 1.5, -0.53] },   // the pilot's own: the eye goes where they stand when he looks back
      // 16° fore and aft, 20° to each side (08-fbw-laws.md)
      { id: 'stick', pick: [[14.17, 1.27, -1.01, 14.23, 1.415, -0.95]], tris: 132, pivot: [14.196, 1.25, -0.985], from: ckStick({ up: 30, down: 17, ail: 25 }), range: [-1, 1], dof: ['rz', 'rx'], at: ([p, r]) => [16 * p * DEG, 20 * r * DEG] },
      { id: 'thr', pick: [[13.98, 1.17, -0.06, 14.09, 1.36, -0.004], [13.98, 1.17, 0.004, 14.09, 1.36, 0.06]], tris: 216, pivot: [13.923, 1.034, 0], from: (S) => (S.bus ? S.bus.lever : ckThr()(S)), pace: 1.6, dof: ['rz'], at: (v) => [(25 - TLA(v)) * DEG] },
      { id: 'flaps', pick: [[13.735, 1.19, 0.145, 13.767, 1.29, 0.195]], tris: 88, pivot: [13.751, 1.206, 0.17], from: ckFlap, pace: 5, range: [0, 4], dof: ['tx', 'ty'], at: (v) => [-0.0275 * v, -0.0275 * SLOPE * v + 0.007 * Math.sin(Math.PI * v) ** 2] },
      // a white band on the stem comes out of the slot when it is pulled up
      { id: 'spdbrk', pick: [[13.75, 1.19, -0.195, 13.782, 1.29, -0.145]], tris: 88, pivot: [13.766, 1.2065, -0.17], from: (S) => (S.bus ? +(S.bus.spl !== '') : null), pace: 4, dof: ['ty'], at: (v) => [0.016 * v], make: (K) => [K.paint(K.box(0.0128, 0.009, 0.0128, 0, -0.007, 0), WHITE)] },
      { id: 'gear', pick: [[14.42, 1.285, 0.205, 14.502, 1.352, 0.245]], tris: 104, pivot: [14.496, 1.295, 0.225], from: ckGear, pace: 3, dof: ['rz', 'tx'], at: (v) => [54 * v * DEG, -0.008 * Math.sin(Math.PI * v)] },
      // the pedals of both pilots are joined; the arms slide, the plates tip with the brakes (the automatic brake does not move them)
      ...[['L', -0.69, -0.58, -1], ['R', -0.48, -0.37, 1]].flatMap(([s, z0, z1, way]) => [
        { id: 'pedal' + s, pick: [[14.83, 0.88, z0, 14.94, 1, z1]], tris: 24, pivot: [14.9, 0.94, (z0 + z1) / 2], also: FO, from: ckPedal(25), range: [-1, 1], dof: ['tx'], at: (v) => [0.045 * way * v] },
        { id: 'brake' + s, on: 'pedal' + s, pick: [[14.79, 0.845, z0, 14.86, 0.985, z1]], tris: 44, pivot: [14.8, 0.855, (z0 + z1) / 2], also: FO, from: (S) => (S.stick ? S.stick.brake : ckBrake(S)), pace: 4, dof: ['rz'], at: (v) => [-14 * v * DEG] },
      ]),
      // rolled aft for nose up; 16° of wheel for a degree of stabilizer
      { id: 'trim', pick: [[13.88, 1.04, -0.105, 14.122, 1.286, -0.08]], tris: 128, pivot: [14.001, 1.165, -0.093], also: [[0, 0, 0.186]], from: (S) => (S.bus ? S.bus.ths : ckTrim(S)), range: [-15, 15], dof: ['rz'], at: (v) => [v * 16 * DEG], make: rim },
      lower,
    ],
    hot: [{ id: 'flaps', part: 'flaps', pad: 0.02 }, { id: 'gear', part: 'gear', pad: 0.02 }, { id: 'thr', part: 'thr', pad: 0.014 }, { id: 'trim', part: 'trim', axis: [-1, 0, 0] }],
    look: {
      presets: { home: [0, 0, 58], panel: [-1, -37, 29], ecam: [43, -35, 26], levers: [84, -56, 48, [0, 0, 0.1]], gear: [45, -28, 32], left: [-84, -10, 62], right: [66, -14, 62], overhead: [78, 48, 62] },
      tall: { panel: [-10, -35.7, 18.5] },
      limits: { yaw: [-150, 140], pitch: [-74, 72], fov: [16, 78] },
    },
  });
  for (const f of ['a320ceo', 'a320neo']) COCKPITS[`models/${f}.json`] = row();
}
