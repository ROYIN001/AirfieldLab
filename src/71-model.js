// ───────────────────────── The drawn trainer's Blender model over the rig of 70-aircraft.js ─────────────────────────
// buildAircraft() returns the procedural trainer at once. This file then loads data/models/trainer.json (a GLB in
// base64, the artifact host serves no .glb) and puts its parts in place of the drawn ones: same axes (+X nose, +Y up,
// +Z right wing, origin at the CG), same api, so pose(), spin(), fit() and inCockpit() work on. If the file cannot be
// read, the procedural trainer stays and the page goes on.
// The model adds what the drawn one lacks: gear doors, a turning spinner, struts that give way on the ground and wheels
// that roll. Its shape is this project's own fictional aeroplane; only the card's numbers (span, area, length, wheels,
// eye, glide slope antenna) are matched. test/model.test.mjs checks them. The cockpit screens of a file are a fixed picture
// and its levers do not move; 84-cockpit.js makes both live for a file with a row in COCKPITS.
// The second half of the file does the same for the other types of the training pane: a type with a model of its own
// adds one row to TYPE_MODELS (72-model-….js and on), and the model stands in for the generic one while that type flies.

// pure: the few parts of glTF 2.0 that the Blender export uses → { json, accessor(i), image(i) }
function readGlb(buf) {
  const dv = new DataView(buf);
  if (dv.getUint32(0, true) !== 0x46546c67 || dv.getUint32(4, true) !== 2) throw new Error('model: not a GLB 2 file');
  const size = dv.getUint32(8, true); if (size > buf.byteLength) throw new Error('model: the GLB is cut short');
  let json = null, bin = 0;
  for (let o = 12; o < size;) {
    const len = dv.getUint32(o, true), type = dv.getUint32(o + 4, true);
    if (type === 0x4e4f534a) json = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, o + 8, len)));
    else if (type === 0x004e4942) bin = o + 8;
    o += 8 + len;
  }
  const SIZE = { SCALAR: 1, VEC2: 2, VEC3: 3, VEC4: 4 }, KIND = { 5121: Uint8Array, 5123: Uint16Array, 5125: Uint32Array, 5126: Float32Array };
  const view = (i) => json.bufferViews[i], at = (v) => bin + (v.byteOffset || 0);
  return {
    json,
    accessor(i) {
      const a = json.accessors[i], v = view(a.bufferView), T = KIND[a.componentType], size = SIZE[a.type];
      if (!T || !size || a.sparse || v.byteStride) throw new Error(`model: accessor ${i} has a form this reader does not know`);
      const from = at(v) + (a.byteOffset || 0), to = from + a.count * size * T.BYTES_PER_ELEMENT;
      if (to > at(v) + v.byteLength || to > buf.byteLength) throw new Error(`model: accessor ${i} runs past its data`);   // slice() would only cut it
      return { size, array: new T(buf.slice(from, to)) };
    },
    image(i) { const m = json.images[i], v = view(m.bufferView); return { name: m.name, type: m.mimeType, bytes: new Uint8Array(buf, at(v), v.byteLength) }; },
  };
}

// pure: how far the gear doors are open (0…1) with the gear at g (0 up … 1 down). The main doors open only while the
// legs move; the nose doors stay open with the leg down.
const doorStep = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
const gearDoors = (g) => ({ main: doorStep(0, 0.22, g) * (1 - doorStep(0.78, 1, g)), nose: doorStep(0, 0.25, g) });

// Every node fitModel() needs, checked before the drawn parts are taken away; the hinges are glTF axes (local x, y or z).
const MODEL_PARTS = ['fuselage', 'canopy', 'windscreen', 'wing', 'flapL', 'flapR', 'ailL', 'ailR', 'elev', 'rud', 'spinner', 'blades',
  'mainL', 'mainL_oleo', 'mainL_wheel', 'mainR', 'mainR_oleo', 'mainR_wheel', 'nose', 'steer', 'nose_oleo', 'nose_wheel',
  'jackL', 'jackL_rod', 'jackR', 'jackR_rod', 'doorMainL', 'doorMainR', 'doorNoseL', 'doorNoseR', 'pilotF', 'pilotR', 'DATUM_CONTACT_nose', 'DATUM_CONTACT_mainL', 'DATUM_CONTACT_mainR'];

async function modelMaterials(glb, M) {
  const tex = {};
  await Promise.all(glb.json.images.map(async (_, i) => {
    const { name, type, bytes } = glb.image(i);
    const bmp = await createImageBitmap(new Blob([bytes], { type }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const t = new THREE.Texture(bmp); t.flipY = false; t.wrapS = t.wrapT = THREE.ClampToEdgeWrapping;
    if (/color|cockpit/.test(name)) t.colorSpace = THREE.SRGBColorSpace;
    if (/palette/.test(name)) { t.magFilter = t.minFilter = THREE.NearestFilter; t.generateMipmaps = false; } else t.anisotropy = 8;
    t.needsUpdate = true; tex[name] = t;
  }));
  const lens = (hex) => stdMat({ color: lin(hex), emissive: lin(hex), emissiveIntensity: 0.35, roughness: 0.15 });
  return {
    AFL_paint: physMat({ map: tex.paint_color, roughnessMap: tex.paint_orm, metalnessMap: tex.paint_orm, roughness: 1, metalness: 1, normalMap: tex.paint_normal, normalScale: new THREE.Vector2(1, -1), clearcoat: 0.35, clearcoatMap: tex.paint_orm, clearcoatRoughness: 0.12 }),
    AFL_palette: stdMat({ map: tex.palette_color, roughnessMap: tex.palette_orm, metalnessMap: tex.palette_orm, roughness: 1, metalness: 1 }),
    AFL_display: stdMat({ color: lin(0x050506), roughness: 0.15, emissive: lin(0xffffff), emissiveMap: tex.cockpit, emissiveIntensity: 0.9 }),
    // printed on the panel, lit by the day where a display is its own light: dials, with a dim light at night (pose() below), and the words on a light panel, without
    AFL_placard: stdMat({ map: tex.cockpit, roughness: 0.55, emissive: lin(0xffffff), emissiveMap: tex.cockpit, emissiveIntensity: 0 }),
    AFL_label: stdMat({ map: tex.cockpit, roughness: 0.55 }),
    AFL_glass: M.glass, AFL_lens_white: M.lens, AFL_lens_red: lens(0xff2a1a), AFL_lens_green: lens(0x1aff66),
    // these two flash: the sprites of the rig are their light, so the glass itself never glows
    AFL_lens_beacon: stdMat({ color: lin(0xff2a1a), roughness: 0.15 }), AFL_lens_strobe: stdMat({ color: lin(0xf6f4ec), roughness: 0.15 }),
  };
}

// How strongly the displays of a file shine: by day, at night (32-cabin.js evens it out for the hour between, in the cockpit view)
const MODEL_GLOW = [0.9, 0.05];
// The cockpits that work: a row per model file, set by 84-cockpit-….js and on (how to write one: 84-cockpit.js). A file without a
// row keeps its fixed picture and its levers.
const COCKPITS = {};
const cockpitOf = (file, { byName, mats, cabin }, ac) => (COCKPITS[file] ? buildCockpit(COCKPITS[file], file, byName, mats, ac, cabin) : null);

// glTF nodes → three.js objects by name (the node tree is kept)
function modelTree(glb, mats, parts, title) {
  const { json } = glb, byName = {};
  const make = (i) => {
    const n = json.nodes[i], o = new THREE.Group(); o.name = n.name; byName[n.name] = o;
    if (n.translation) o.position.fromArray(n.translation);
    if (n.rotation) o.quaternion.fromArray(n.rotation);
    if (n.mesh !== undefined) for (const p of json.meshes[n.mesh].primitives) {
      const g = new THREE.BufferGeometry(), set = (k, i2) => { const a = glb.accessor(i2); g.setAttribute(k, new THREE.BufferAttribute(a.array, a.size)); };
      set('position', p.attributes.POSITION); set('normal', p.attributes.NORMAL); set('uv', p.attributes.TEXCOORD_0); g.setIndex(new THREE.BufferAttribute(glb.accessor(p.indices).array, 1));
      const name = json.materials[p.material].name, mat = mats[name];
      if (!mat) throw new Error(`model: no material for ${name}`);
      const m = new THREE.Mesh(g, mat), glass = name === 'AFL_glass'; m.castShadow = !glass; m.receiveShadow = true; if (glass) m.renderOrder = 5; o.add(m);
    }
    for (const c of n.children || []) o.add(make(c));
    return o;
  };
  const top = new THREE.Group(); top.name = title;
  for (const i of json.scenes[json.scene || 0].nodes) top.add(make(i));
  const lost = parts.filter((k) => !byName[k]);
  if (lost.length) throw new Error(`model: parts missing: ${lost.join(', ')}`);
  return { top, byName };
}

// the server's reply to a request for a model file → { top, byName, mats }
async function openModel(reply, M, parts, title) {
  if (!reply.ok) throw new Error(`${title}: ${reply.status}`);
  const bin = atob((await reply.json()).glb), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  const glb = readGlb(u.buffer), mats = await modelMaterials(glb, M);
  return lightCabin({ ...modelTree(glb, mats, parts, title), mats });   // the light inside its cockpit (32-cabin.js), worked out while the page runs on
}

// the light sprites of the rig, in the order of the LightSet in buildAircraft; a model marks its lamps with LT_ nodes
const MODEL_LAMPS = ['NAV_L', 'NAV_R', 'TAIL', 'STROBE_L', 'STROBE_R', 'BEACON_TOP', 'BEACON_BOT', 'LAND_L', 'LAND_R'];
// the reach of a propeller's blades from the hub (the hub's axis is local x)
function bladeReach(o) {
  let R = 0; o.traverse((m) => { const p = m.geometry && m.geometry.attributes.position; if (p) for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getY(i), p.getZ(i))); });
  return R;
}
// Retraction jacks: the body turns about its eye in the wing, the rod slides so that its end stays on the leg's lug.
function jackSet(N) {
  const jacks = ['L', 'R'].filter((k) => N['jack' + k] && N[`jack${k}_rod`]).map((k) => {
    const leg = N['main' + k], jack = N['jack' + k], rod = N[`jack${k}_rod`], r = rod.position.clone();
    return { leg, jack, rod, r, lug: jack.position.clone().add(r).sub(leg.position), eye: leg.position.clone().sub(jack.position) };
  });
  return () => {
    for (const { leg, jack, rod, r, lug, eye } of jacks) {
      const c = Math.cos(leg.rotation.x), s = Math.sin(leg.rotation.x), y = eye.y + lug.y * c - lug.z * s, z = eye.z + lug.y * s + lug.z * c, k = Math.hypot(y, z) / Math.hypot(r.y, r.z);
      jack.rotation.x = Math.atan2(z, y) - Math.atan2(r.z, r.y); rod.position.set(r.x, r.y * k, r.z * k);
    }
  };
}
// Wheels that roll with the way made since the last call, for wheels { wheel, r }; not over a jump (a new flight).
function rollSet(ac, wheels) {
  const last = new THREE.Vector3(NaN), v = new THREE.Vector3(), fwd = new THREE.Vector3();
  return (down) => {
    const way = fwd.set(1, 0, 0).applyQuaternion(ac.group.quaternion).dot(v.copy(ac.group.position).sub(last));
    if (down && Math.abs(way) < 5) for (const L of wheels) L.wheel.rotation.z = (L.wheel.rotation.z - way / L.r) % (2 * Math.PI);
    last.copy(ac.group.position);
  };
}

// Hands the model's parts to the rig: the objects pose(), spin() and inCockpit() already turn are swapped or refilled.
// Everything that can fail comes first and touches only the model, so an error leaves the drawn trainer whole.
function fitModel(ac, top, N, screen, cockpit) {
  const { root, surf, gear, blades, disc, helmets } = ac, drawn = root.children.filter((o) => o !== disc && o.name !== 'nacelles'), shapes = [];
  for (const o of drawn) o.traverse((m) => m.geometry && shapes.push(m.geometry));
  // the rig turns every hinge about local z; the rudder's node has its hinge along y, so a pair of quarter turns bridges it
  const hinge = N.rud.parent, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), frame = new THREE.Group(), pivot = new THREE.Group();
  frame.quaternion.copy(q); hinge.add(frame); frame.add(pivot); N.rud.quaternion.copy(q).invert(); pivot.add(N.rud);
  const hub = N.blades.position.clone(), blur = bladeReach(N.blades) / disc.geometry.parameters.radius;
  const LT = MODEL_LAMPS, pos = ac.lights.geometry.attributes.position;   // light sprites where the model has its lamps
  const lamps = pos.count === LT.length && LT.every((k) => N['LT_' + k]);

  const pose = ac.pose, spin = ac.spin, v = new THREE.Vector3();
  // touch: the bottom of the tyre with the strut long (the card's wheel points, as DATUM_ nodes of the file)
  const legs = Object.entries({ nose: [0.22, 0.215], mainL: [0.25, 0.29], mainR: [0.25, 0.29] }).map(([k, [stroke, r]]) => (
    { oleo: N[k + '_oleo'], wheel: N[k + '_wheel'], y: N[k + '_oleo'].position.y, stroke, r, touch: N['DATUM_CONTACT_' + k].position }));
  const jacks = jackSet(N), roll = rollSet(ac, legs);

  // from here on the drawn parts give way
  for (const o of drawn) root.remove(o);
  blades.clear();
  Object.assign(surf, { ailL: N.ailL, ailR: N.ailR, flapL: N.flapL, flapR: N.flapR, elev: N.elev, rud: pivot });
  Object.assign(gear, { mainL: N.mainL, mainR: N.mainR, nose: N.nose, steer: N.steer });
  [N.pilotF, N.pilotR].forEach((o, i) => { o.visible = helmets[i].visible; helmets[i] = o; });   // the pilot is hidden if the view is the cockpit's now
  // propeller: the rig's own group (it hides when the engine runs) takes the blades, the blur disc their place and size
  blades.position.copy(hub); N.blades.position.set(0, 0, 0); blades.add(N.blades);
  disc.position.set(hub.x + 0.01, hub.y, hub.z); disc.scale.setScalar(blur);
  root.add(top, blades);
  if (lamps) { LT.forEach((k, i) => { const p = N['LT_' + k].position; pos.setXYZ(i, p.x, p.y, p.z); }); pos.needsUpdate = true; }
  ac.land.position.set(3.7, -0.55, 0);   // ahead of the nose: a light with no shadow would shine on the back of the intake
  ac.pose = (state) => {
    pose(state);
    const g = ac.spec && !ac.spec.retract ? 1 : state.gearPos ?? 1, d = gearDoors(g), dm = d.main * 88 * DEG, dn = d.nose * 86 * DEG;
    N.doorMainL.rotation.x = -dm; N.doorMainR.rotation.x = dm; N.doorNoseL.rotation.x = dn; N.doorNoseR.rotation.x = -dn;
    jacks();
    // struts: a wheel on the ground (y = 0) pushes its strut in, and the wheels roll with the way made
    ac.group.updateMatrix(); let down = false;
    for (const L of legs) {
      const push = g < 1 ? 0 : clamp(-v.copy(L.touch).add(ac.body.position).applyMatrix4(ac.group.matrix).y, 0, L.stroke);
      L.oleo.position.y = L.y + push; down ||= push > 0;
    }
    roll(down);
    screen.emissiveIntensity = lerp(...MODEL_GLOW, ac.lightMat.uniforms.uNightF.value);
    if (cockpit) cockpit.pose(state);
  };
  // on a fitted twin the spinner is the nose cone and stands still
  ac.spin = (rad, running) => { spin(rad, running); N.spinner.rotation.x = ac.spec && ac.spec.engines.length > 1 ? 0 : rad; };
  ac.model = top; ac.modelCockpit = cockpit;
  for (const g of shapes) g.dispose();
}

async function dressTrainer(ac) {
  try {
    const model = await openModel(await fetch('models/trainer.json', FETCH_OPTS), ac.M, MODEL_PARTS, 'trainer-model'), cockpit = cockpitOf('models/trainer.json', model, ac);
    ac.aside(() => fitModel(ac, model.top, model.byName, model.mats.AFL_display, cockpit));
  } catch (e) { console.warn('trainer model not loaded, the procedural one stays', e); }
  return ac;
}

// ───────────────────────── Models of the other types ─────────────────────────
// One row per model, added by 72-model-….js and on: { file: 'models/x.json', types: [card ids it stands for] } and, where
// the type needs them, parts: more nodes the model must have; fold: { nose, main } the degrees the legs turn to come up
// (the nose leg aft, negative forward; the main legs inward); doors(g) → { main, nose } 0…1 with doorDeg: { main, nose };
// extra(N, state, g, ac) at the end of every pose; inCockpit(N, on) after it in every frame, with false and in the cockpit
// view once more with true, so it sets and never adds; viewScale: how many times the trainer's room the outside cameras
// give the model while it is shown (1 without it): chase and free stand further back, tower and side take a wider lens;
// fan: true for fans in a duct, whose blades stay in sight where a propeller becomes a blurred disc, and turn at
// FAN_PACE of the spinner's speed: at the full one a ring of equal blades seems to stand or to turn back. A model is in
// the axes of the page with its origin at the card's CG and its wheels at the card's wheel points (legs long), so it
// stands without the lift of the generic one.
const TYPE_MODELS = [];
const FAN_PACE = 0.06;
const typeModel = (id) => TYPE_MODELS.find((r) => r.types.includes(id)) || null;
// Types without a model of their own whose pilot sits in another's cockpit, in the cockpit view only. That the A320's flight deck
// stands for the A321's and the A330's is this project's choice (ค่าประมาณ): the same general layout, different in detail.
const COCKPIT_GUESTS = { a321ceo: 'models/a320ceo.json', a321neo: 'models/a320ceo.json', a330_300: 'models/a320ceo.json' };

// Nodes every type's model needs. Hinges are glTF axes: flaps, ailerons and the elevator turn about local z (toward the
// right wing), the rudder and the steering about local y, the main legs about x, the nose leg about z, propellers about x.
// Used when they are there: canopy, windscreen, pilotR, <leg>_oleo (slides up), <leg>_arm (turns about z), jackL/R with
// jackL/R_rod, doorMainL/R, doorNoseL/R, LT_ lamps. blades and spinner are blades1, spinner1, blades2 … with more engines.
const TYPE_PARTS = ['fuselage', 'wing', 'flapL', 'flapR', 'ailL', 'ailR', 'elev', 'rud', 'mainL', 'mainL_wheel', 'mainR', 'mainR_wheel', 'nose', 'steer', 'nose_wheel',
  'pilotF', 'DATUM_EYE', 'DATUM_GSANT', 'DATUM_CONTACT_nose', 'DATUM_CONTACT_mainL', 'DATUM_CONTACT_mainR'];

// pure: the turn that lifts the end of a leg by `push`: a to the side and b up from the hinge (b < 0), its length kept.
// Counted from the a axis to the b axis, as a turn about z counts from x to y
const legTurn = (a, b, push) => Math.sign(a) * (Math.asin(Math.min(1, (b + push) / Math.hypot(a, b))) - Math.atan2(b, Math.abs(a)));

// A loaded type model beside the generic one in ac.body: show(spec), hide(), pose(state), spin(rad, running), inCockpit(on)
function typeRig(ac, row, model) {
  const { top, byName: N, mats } = model;
  const props = N.blades ? [''] : ['1', '2', '3', '4'].filter((k) => N['blades' + k]);
  if (!props.length || props.some((k) => !N['spinner' + k])) throw new Error(`${row.file}: parts missing: blades, spinner`);
  const v = new THREE.Vector3(), inTop = (o) => { const p = o.position.clone(); for (let q = o.parent; q && q !== top; q = q.parent) p.applyQuaternion(q.quaternion).add(q.position); return p; };
  const discs = props.map((k) => {
    const hub = inTop(N['blades' + k]), d = new THREE.Mesh(ac.disc.geometry, ac.discMat);
    d.name = 'disc' + k; d.rotation.y = Math.PI / 2; d.position.set(hub.x + 0.01, hub.y, hub.z); d.scale.setScalar(bladeReach(N['blades' + k]) / ac.disc.geometry.parameters.radius); d.renderOrder = 6; return d;
  });
  // a leg gives way by its oleo if it has one, else by its trailing arm, else by turning about its own hinge (a spring leg)
  const legs = ['nose', 'mainL', 'mainR'].map((k) => {
    const touch = N['DATUM_CONTACT_' + k].position, oleo = N[k + '_oleo'], arm = oleo ? null : N[k + '_arm'], wheel = N[k + '_wheel'], at = touch.clone().sub(inTop(arm || N[k]));
    return { k, touch, oleo, arm, wheel, at, y: oleo && oleo.position.y, r: inTop(wheel).y - touch.y };
  });
  const jacks = jackSet(N), roll = rollSet(ac, legs), fold = { nose: 90, main: 90, ...row.fold }, doorDeg = { nose: 90, main: 90, ...row.doorDeg };
  const pos = ac.lights.geometry.attributes.position, lamp = ac.lights.geometry.attributes.aP;
  const front = N.LT_LAND ? inTop(N.LT_LAND) : N.LT_LAND_L && N.LT_LAND_R ? inTop(N.LT_LAND_L).add(inTop(N.LT_LAND_R)).multiplyScalar(0.5) : null;
  let spec = null, was = null;
  const cockpit = cockpitOf(row.file, model, ac);
  const flap = (o, a) => { if (o) o.rotation.x = a; };
  top.visible = false; top.add(...discs); ac.body.add(top);

  const rig = {
    top, N, cockpit,
    show(s) {
      spec = s; was = { pos: pos.array.slice(), lamp: lamp.array.slice(), land: ac.land.position.clone() }; top.visible = true; ac.root.visible = false; ac.body.position.y = 0;
      // the sprites go to this model's lamps; one it does not have gives no light
      MODEL_LAMPS.forEach((k, i) => { const n = N['LT_' + k]; if (n) { const p = inTop(n); pos.setXYZ(i, p.x, p.y, p.z); } else lamp.array[i * 4] = 0; });
      pos.needsUpdate = lamp.needsUpdate = true; if (front) ac.land.position.copy(front);
    },
    hide() {   // the caller's fit() sees to the generic model's height
      spec = null; top.visible = false; ac.root.visible = true;
      pos.array.set(was.pos); lamp.array.set(was.lamp); pos.needsUpdate = lamp.needsUpdate = true; ac.land.position.copy(was.land);
    },
    pose(state) {
      const { de = 0, da = 0, dr = 0, flaps = 0, steer = 0 } = state, g = spec.retract ? state.gearPos ?? 1 : 1, fd = flaps * spec.flapDeg * DEG;
      N.ailR.rotation.z = -da; N.ailL.rotation.z = da; N.flapR.rotation.z = N.flapL.rotation.z = fd; N.elev.rotation.z = de; N.rud.rotation.y = -dr; N.steer.rotation.y = -steer;
      const up = (1 - g) * DEG; N.mainR.rotation.x = up * fold.main; N.mainL.rotation.x = -up * fold.main; N.nose.rotation.z = -up * fold.nose;
      if (row.doors) { const d = row.doors(g), m = d.main * doorDeg.main * DEG, n = d.nose * doorDeg.nose * DEG; flap(N.doorMainL, -m); flap(N.doorMainR, m); flap(N.doorNoseL, n); flap(N.doorNoseR, -n); }
      jacks();
      // the ground is y = 0 of the world: a wheel point under it by up to the card's stroke pushes its leg in
      ac.group.updateMatrix(); let down = false;
      for (const L of legs) {
        const push = g < 1 ? 0 : clamp(-v.copy(L.touch).applyMatrix4(ac.group.matrix).y, 0, L.k === 'nose' ? spec.stroke.nose : spec.stroke.main);
        if (L.oleo) L.oleo.position.y = L.y + push;
        else if (L.arm) L.arm.rotation.z = legTurn(L.at.x, L.at.y, push);
        else if (push > 0) { if (L.k === 'nose') N.nose.rotation.z = legTurn(L.at.x, L.at.y, push); else N[L.k].rotation.x = -legTurn(L.at.z, L.at.y, push); }
        down ||= push > 0;
      }
      roll(down);
      if (mats.AFL_display) mats.AFL_display.emissiveIntensity = lerp(...MODEL_GLOW, ac.lightMat.uniforms.uNightF.value);
      if (mats.AFL_placard) mats.AFL_placard.emissiveIntensity = lerp(0, 0.015, ac.lightMat.uniforms.uNightF.value);
      if (row.extra) row.extra(N, state, g, ac);
      if (cockpit) cockpit.pose(state);
    },
    spin(rad, running) { props.forEach((k, i) => { const blur = running && !row.fan; N['spinner' + k].rotation.x = rad; N['blades' + k].rotation.x = row.fan ? rad * FAN_PACE : rad; N['blades' + k].visible = !blur; discs[i].visible = blur; }); },
    inCockpit(on) { ac.root.visible = false; N.pilotF.visible = !on; if (row.inCockpit) row.inCockpit(N, on); },
    // For a type that borrows only this cockpit (COCKPIT_GUESTS): the model is there in the cockpit view alone, with its pilot's eye at
    // the eye of that type's card (FRD); outside, the generic model stays as fit() left it, lamps and all
    lend(s) { spec = s; top.visible = false; },
    guest(on, eye) { top.visible = on; N.pilotF.visible = !on; if (on) { const seat = inTop(N.DATUM_PILOT_EYE); top.position.set(eye[0] - seat.x, -eye[2] - seat.y - spec.lift, eye[1] - seat.z); } },
  };
  return rig;
}

// Lets a type fly under its own model. A model is loaded when its type is first chosen and then kept; until it is in, and
// if it cannot be read (one warning, and the next choice of the type tries again), the generic model stands there as
// before. ac.typeReady resolves when the type chosen last has its model, or has failed to get it. The types do not wait for
// the trainer's model: whichever file arrives first shows first. ac.aside(change) is for that late change to the generic
// rig: the type's model steps aside and comes back on the new state (lamps, landing light).
function dressTypes(ac) {
  const { pose, spin, fit, inCockpit } = ac, rigs = new Map(); let now = null, host = null, wanted = null;   // host: the model whose cockpit the type shown borrows
  const load = async (row) => {
    try { rigs.set(row, typeRig(ac, row, await openModel(await fetch(row.file, FETCH_OPTS), ac.M, [...TYPE_PARTS, ...(row.parts || [])], row.file))); }
    catch (e) { console.warn(`${row.file} not loaded, the generic model stays`, e); }
  };
  const loading = new Map(), get = (row) => { if (!loading.has(row)) loading.set(row, load(row).finally(() => loading.delete(row))); return loading.get(row); };
  ac.viewScale = 1;   // the room the outside cameras of 90-app.js give the model shown
  const show = (row, spec) => { now = rigs.get(row) || null; if (now) { now.show(spec); ac.viewScale = row.viewScale || 1; } };
  ac.aside = (change) => { if (now) now.hide(); try { change(); } finally { if (now) now.show(wanted); } };
  ac.pose = (state) => { pose(state); if (now || host) (now || host).pose(state); };
  ac.spin = (rad, running) => { spin(rad, running); if (now) now.spin(rad, running); };
  ac.inCockpit = (on) => { inCockpit(on); if (now) now.inCockpit(on); else if (host) host.guest(on, AC.eye); ac.cockpit?.inside(on); };
  // the live cockpit of the model shown (84-cockpit.js), null when it has none
  Object.defineProperty(ac, 'cockpit', { get: () => (now || host ? (now || host).cockpit : wanted ? null : ac.modelCockpit || null) });
  ac.fit = (spec) => {
    if (now) { now.hide(); now = null; ac.viewScale = 1; } if (host) { host.top.visible = false; host.top.position.set(0, 0, 0); host = null; }
    const out = fit(spec), own = spec && typeModel(spec.id), row = own || (spec && TYPE_MODELS.find((r) => r.file === COCKPIT_GUESTS[spec.id])) || null; wanted = spec; ac.typeReady = Promise.resolve(ac);
    const enter = () => { if (own) show(row, spec); else if (rigs.has(row)) (host = rigs.get(row)).lend(spec); };
    if (row && rigs.has(row)) enter();
    else if (row) ac.typeReady = get(row).then(() => { if (wanted === spec && !now && !host) enter(); return ac; });
    return out;
  };
  return ac;
}

// 90-app.js calls buildAircraft(); from here on it also starts the models' loading (ac.dressed resolves when the
// trainer's is in; a type's model is asked for when the type is chosen, ac.typeReady)
buildAircraft = ((draw) => () => { const ac = dressTypes(draw()); ac.dressed = dressTrainer(ac); return ac; })(buildAircraft);
