// ───────────────────────── The two Diamond DA42s' own models ─────────────────────────
// Rows for the loader of 71-model.js. The DA42 NG and the DA42 with the TAE 125 have the same airframe and legs, so they
// share this row; each has its own file, for its own cowls, propellers, panel and paint. The nose leg folds forward over two
// long doors that stay open with the leg down; the main legs fold inward and trail their wheels on an arm with a damper.
const DA42_ROW = {
  parts: ['blades1', 'blades2', 'H_steer', 'nose_oleo', 'mainL_arm', 'mainR_arm', 'dampL', 'dampL_rod', 'dampR', 'dampR_rod', 'doorNoseL', 'doorNoseR', 'DATUM_PILOT_EYE'],
  fold: { nose: -89, main: 84.5 }, doorDeg: { nose: 84 },
  doors: (g) => ({ main: 0, nose: doorStep(0, 0.12, g) }),   // they open ahead of the leg and shut after it
  extra(N) {
    // the nose strut leans forward, so it slides further than its wheel rises (its rest is 0, its lean the turn of H_steer about z)
    N.nose_oleo.position.y /= 1 - 2 * N.H_steer.quaternion.z ** 2;
    // the damper's body turns on the leg, its rod on the arm, and both keep to one line
    for (const s of ['L', 'R']) {
      const arm = N[`main${s}_arm`], top = N['damp' + s], rod = N[`damp${s}_rod`], a = arm.rotation.z, x = arm.position.x - top.position.x, y = arm.position.y - top.position.y, b = rod.position;
      const t = Math.atan2(y + b.x * Math.sin(a) + b.y * Math.cos(a), x + b.x * Math.cos(a) - b.y * Math.sin(a)) - Math.atan2(y + b.y, x + b.x);
      top.rotation.z = t; rod.rotation.z = t - a;
    }
  },
  // The card's eye is an estimate that lies ahead of the seat and above the canopy of the real outline. In the cockpit
  // view the drawn model moves so that the seated pilot's eye is where the camera is; the light sprites and the points
  // where the wheels touch the ground stay.
  inCockpit(N, on) {
    const seat = N.DATUM_PILOT_EYE.position, eye = N.DATUM_EYE.position, k = on ? 1 : 0;
    N.DATUM_EYE.parent.parent.position.set(k * (eye.x - seat.x), k * (eye.y - seat.y), k * (eye.z - seat.z));
  },
};
TYPE_MODELS.push(
  { file: 'models/da42ng.json', types: ['da42ng'], ...DA42_ROW },
  { file: 'models/da42_tae125.json', types: ['da42_tae125'], ...DA42_ROW },
);
