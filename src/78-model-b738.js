// ───────────────────────── The Boeing 737-800's own model ─────────────────────────
// A row for the loader of 71-model.js. The main legs fold inward and have no wheel doors, as on the real aircraft: the
// outer wheels close their own wells. The nose leg folds forward between two doors that stay open with the leg down.
// Flaps, elevator and slats are more parts than the loader turns: the row sets the rest by them.
const B738_LINKS = [['nose', 0.41, 0.702], ['mainL', 0.36, 0.585], ['mainR', 0.36, 0.585]];   // torque links: the leg, the length of each link, the distance between their ends with the strut out (m)
const B738_BRACE = { x: -1.011, y: -0.78 };   // the drag strut's lug on the nose leg from its eye on the airframe, gear down (m): where the file has its rod
const B738_SLAT = (flaps) => (18 * doorStep(0, 0.1, flaps) + 8 * doorStep(0.27, 0.4, flaps)) * Math.PI / 180;   // slats: extended with flaps 1 to 5 (0.1 to 0.27 in the card's flapMap), fully out from flaps 10 (0.4); the way between is an estimate
TYPE_MODELS.push({
  file: 'models/b738.json', types: ['b737_800'],
  parts: ['blades1', 'blades2', 'flapL_in', 'flapR_in', 'elevL', 'elevR', 'slatL', 'slatR', 'nose_oleo', 'mainL_oleo', 'mainR_oleo', 'jackL', 'jackL_rod', 'jackR', 'jackR_rod', 'braceN', 'braceN_rod',
    ...B738_LINKS.flatMap(([k]) => [`${k}_lnk1`, `${k}_lnk2`]), 'doorNoseL', 'doorNoseR', 'pilotR', 'DATUM_PILOT_EYE'],
  viewScale: 2.2, fan: true, fold: { nose: -90, main: 90 }, doorDeg: { nose: 88 },
  doors: (g) => ({ main: 0, nose: doorStep(0, 0.08, g) }),   // they open ahead of the leg and shut after it
  extra(N, { flaps = 0 }) {
    N.elevL.rotation.z = N.elevR.rotation.z = N.elev.rotation.z;
    N.flapL_in.rotation.z = N.flapL.rotation.z; N.flapR_in.rotation.z = N.flapR.rotation.z;
    N.slatL.rotation.z = N.slatR.rotation.z = -B738_SLAT(flaps);
    // both links keep their length while the strut gives way: the upper one turns on the leg, the lower one on the piston
    for (const [k, len, out] of B738_LINKS) {
      const a = N[k + '_lnk1'], b = N[k + '_lnk2'], half = (d) => Math.acos(Math.min(1, d / 2 / len)), t = half(a.position.y - N[k + '_oleo'].position.y - b.position.y) - half(out);
      a.rotation.z = -t; b.rotation.z = t;
    }
    // the drag strut: its body turns towards the lug on the nose leg, its rod slides along it
    const leg = N.nose, body = N.braceN, rod = N.braceN_rod.position, r = B738_BRACE, c = Math.cos(leg.rotation.z), s = Math.sin(leg.rotation.z);
    const dx = leg.position.x - body.position.x, dy = leg.position.y - body.position.y, lx = r.x - dx, ly = r.y - dy, x = dx + lx * c - ly * s, y = dy + lx * s + ly * c, k = Math.hypot(x, y) / Math.hypot(r.x, r.y);
    body.rotation.z = Math.atan2(y, x) - Math.atan2(r.y, r.x); rod.x = r.x * k; rod.y = r.y * k;
  },
  // The card's eye is an estimate that lies 0.16 m below the eye of the pilot who sits in the model. In the cockpit view
  // the drawn model moves so that the seated pilot's eye is where the camera is; the light sprites and the points where
  // the wheels touch the ground stay.
  inCockpit(N, on) {
    const seat = N.DATUM_PILOT_EYE.position, eye = N.DATUM_EYE.position, k = on ? 1 : 0;
    N.DATUM_EYE.parent.parent.position.set(k * (eye.x - seat.x), k * (eye.y - seat.y), k * (eye.z - seat.z));
  },
});
