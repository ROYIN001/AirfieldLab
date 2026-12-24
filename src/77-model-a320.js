// ───────────────────────── The Airbus A320's own models: CFM56 engines, and LEAP engines ─────────────────────────
// Two rows for the loader of 71-model.js, with one rig. Both legs lean: the main one aft, folding inward on a hinge that
// leans with it, the nose one forward. Slats, a second pair of flaps, the right half of the elevator, the side stays, the
// torque links, the rear nose doors and the landing lights have nodes of their own and are set in extra().
{
  // lengths in metres; stay: its eye in the wing and on the leg (outboard, up from the hinge, in the leg's plane) and its
  // two halves; links: distance between their eyes on the long leg, length of one link. Travels are estimates.
  const FOLD = { nose: -92, main: 80.5 }, STAY = { a: [-1.2, -0.23], b: [-0.15, -1.6], up: 0.82, down: 0.91 }, LINKS = { main: [0.4247, 0.3676], nose: [0.4119, 0.3163] };
  const FLAP = { aft: 0.36, down: 0.1 }, SLAT = { fore: 0.3, down: 0.2, deg: 24 }, REAR_DOOR = 96, LAMP = 86, TUCK = 0.17, RAD = Math.PI / 180;
  const legAt = (g) => Math.min(1, Math.max(0, (g - 0.1) / 0.8));   // 0 up … 1 down: the legs wait for open doors, and the doors for legs that are down
  const cosLean = (q) => 1 - 2 * q.z ** 2;   // of a node leaned about z
  // moves o by x ahead and y up of the aircraft, whatever way its hinge points
  const slide = (o, x, y) => { const q = o.parent.quaternion; o.position.set(x, y, 0).applyQuaternion({ x: -q.x, y: -q.y, z: -q.z, w: q.w }); };
  // the side stay with its leg turned in by f: the angles of its upper half in the wing and of its lower half on the leg
  const stay = (f) => {
    const { a, b, up, down } = STAY, c = Math.cos(f), s = Math.sin(f), y = b[0] * c + b[1] * s, z = b[1] * c - b[0] * s, dy = y - a[0], dz = z - a[1], d = Math.hypot(dy, dz);
    const t = Math.atan2(dz, dy) - Math.acos(Math.min(1, Math.max(-1, (up * up + d * d - down * down) / (2 * up * d))));
    return [t, Math.atan2(a[1] + up * Math.sin(t) - z, a[0] + up * Math.cos(t) - y) + f];
  };
  const straight = stay(0);

  const rig = {
    parts: ['blades1', 'blades2', 'elevR', 'flapLi', 'flapRi', 'slatL', 'slatR', 'slatLi', 'slatRi', 'doorMainL', 'doorMainR', 'doorNoseL', 'doorNoseR', 'doorAftL', 'doorAftR', 'landLtL', 'landLtR', 'DATUM_PILOT_EYE',
      'nose_oleo', 'mainL_oleo', 'mainR_oleo', 'linkN_U', 'linkN_D', 'linkL_U', 'linkL_D', 'linkR_U', 'linkR_D', 'stayL_U', 'stayL_D', 'stayR_U', 'stayR_D', 'H_nose', 'H_mainL', 'H_mainR'],
    viewScale: 2.2, fan: true, fold: FOLD, doorDeg: { main: 90, nose: 96 },
    // the belly doors and the front nose doors are open only while the legs pass
    doors: (g) => { const n = doorStep(0, 0.1, g) * (1 - doorStep(0.9, 1, g)); return { main: n, nose: n }; },
    extra(N, state, g) {
      const flaps = state.flaps || 0, turn = N.flapL.rotation.z, back = -FLAP.aft * Math.min(1, 1.9 * flaps), out = doorStep(0, 0.25, flaps), rear = REAR_DOOR * RAD * doorStep(0, 0.1, g);
      N.elevR.rotation.z = N.elev.rotation.z; N.doorAftL.rotation.x = rear; N.doorAftR.rotation.x = -rear;
      const leg = legAt(g), f = (1 - leg) * FOLD.main * RAD, now = stay(f); N.mainR.rotation.x = f; N.mainL.rotation.x = -f; N.nose.rotation.z = (leg - 1) * FOLD.nose * RAD;
      for (const [s, side] of [['L', 1], ['R', -1]]) {
        for (const k of ['', 'i']) {   // flaps slide out first and turn as they go; slats come out with the first notch
          const flap = N[`flap${s}${k}`], slat = N[`slat${s}${k}`];
          flap.rotation.z = turn; slide(flap, back, -FLAP.down * flaps); slat.rotation.z = -SLAT.deg * RAD * out; slide(slat, SLAT.fore * out, -SLAT.down * out);
        }
        N[`landLt${s}`].rotation.z = (1 - g) * LAMP * RAD;
        const U = N[`stay${s}_U`], D = N[`stay${s}_D`]; U.rotation.x = side * (now[0] - straight[0]); D.rotation.x = side * (now[1] - straight[1]); U.visible = D.visible = leg >= 0.1;
      }
      // A leaning strut slides further than its wheel rises (its rest is 0). The card hangs the main wheels higher than the
      // real leg does, so the leg slides out by the difference while it folds, and the wheels reach their place in the belly.
      const tuck = TUCK * doorStep(0, 0.3, 1 - leg);
      for (const [k, link, set, way] of [['nose', 'linkN', LINKS.nose, -1], ['mainL', 'linkL', LINKS.main, 1], ['mainR', 'linkR', LINKS.main, 1]]) {
        const o = N[k + '_oleo'], c = o.position.y / cosLean(N['H_' + k].quaternion) - (k === 'nose' ? 0 : tuck), h = set[0] / 2; o.position.y = c;
        const t = way * (Math.acos(Math.min(1, Math.max(-1, (h - c / 2) / set[1]))) - Math.acos(h / set[1])); N[link + '_U'].rotation.z = t; N[link + '_D'].rotation.z = -t;
      }
    },
    // The card's eye is an estimate and lies at the roof of the real outline. In the cockpit view the drawn model moves so
    // that the seated pilot's eye is where the camera is; the light sprites and the wheel points stay.
    inCockpit(N, on) {
      const seat = N.DATUM_PILOT_EYE.position, eye = N.DATUM_EYE.position, k = on ? 1 : 0;
      N.DATUM_EYE.parent.parent.position.set(k * (eye.x - seat.x), k * (eye.y - seat.y), k * (eye.z - seat.z));
    },
  };
  TYPE_MODELS.push({ file: 'models/a320ceo.json', types: ['a320ceo'], ...rig }, { file: 'models/a320neo.json', types: ['a320neo'], ...rig });
}
