// ───────────────────────── The ATR 72-600's own model ─────────────────────────
// A row for the loader of 71-model.js. The nose leg folds forward: its two short rear doors stay open with the leg down, the
// two long front ones open only while it moves. The main legs fold inward into the fairing below the fuselage; the twin wheels
// trail on an arm with a shock absorber and lie open in the belly, as on the real one. With a main leg down, the lid of its
// opening stands out over the tyres and a small flap stands up above it.
TYPE_MODELS.push({
  file: 'models/atr72_600.json', types: ['atr72_600'],
  parts: ['blades1', 'blades2', 'nose_oleo', 'mainL_arm', 'mainR_arm', 'dampL', 'dampL_rod', 'dampR', 'dampR_rod', 'actL', 'actL_rod', 'actR', 'actR_rod',
    'doorNoseL', 'doorNoseR', 'doorNoseFL', 'doorNoseFR', 'doorMainL', 'doorMainR', 'doorTopL', 'doorTopR', 'DATUM_PILOT_EYE'],
  viewScale: 1.5, fold: { nose: -105, main: 86 }, doorDeg: { nose: 88, main: -120 },
  doors: (g) => { const open = doorStep(0, 0.12, g); return { main: open, nose: open }; },   // open ahead of the leg, shut after it
  extra(N, state, g) {
    const front = doorStep(0, 0.12, g) * (1 - doorStep(0.88, 1, g)) * 88 * DEG; N.doorNoseFL.rotation.x = front; N.doorNoseFR.rotation.x = -front;
    const flap = doorStep(0, 0.12, g) * 168 * DEG; N.doorTopL.rotation.x = flap; N.doorTopR.rotation.x = -flap;
    // an estimate: the nose strut is drawn in while the leg folds, so that the tyres pass the front end of the bay
    N.nose_oleo.position.y += 0.18 * (1 - doorStep(0.35, 0.75, g));
    for (const s of ['L', 'R']) {
      // the shock absorber's body turns on the leg, its rod on the arm, and both keep to one line
      const arm = N[`main${s}_arm`], top = N['damp' + s], rod = N[`damp${s}_rod`], a = arm.rotation.z, x = arm.position.x - top.position.x, y = arm.position.y - top.position.y, b = rod.position;
      const t = Math.atan2(y + b.x * Math.sin(a) + b.y * Math.cos(a), x + b.x * Math.cos(a) - b.y * Math.sin(a)) - Math.atan2(y + b.y, x + b.x);
      top.rotation.z = t; rod.rotation.z = t - a;
      // so do the retraction strut's body, hinged in the wheel well, and its rod on the leg
      const leg = N['main' + s], act = N['act' + s], pull = N[`act${s}_rod`], f = leg.rotation.x, p = pull.position, h = leg.position.y - act.position.y, w = leg.position.z - act.position.z;
      const r = Math.atan2(w + p.y * Math.sin(f) + p.z * Math.cos(f), h + p.y * Math.cos(f) - p.z * Math.sin(f)) - Math.atan2(w + p.z, h + p.y);
      act.rotation.x = r; pull.rotation.x = r - f;
    }
  },
  // The card's eye is an estimate that lies inside the nose of the real outline, under the foot of the windscreen. In the cockpit
  // view the drawn model moves so that the seated pilot's eye is where the camera is; the light sprites and the wheel points stay.
  inCockpit(N, on) {
    const seat = N.DATUM_PILOT_EYE.position, eye = N.DATUM_EYE.position, k = on ? 1 : 0;
    N.DATUM_EYE.parent.parent.position.set(k * (eye.x - seat.x), k * (eye.y - seat.y), k * (eye.z - seat.z));
  },
});
