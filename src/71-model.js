// ───────────────────────── The drawn trainer's Blender model over the rig of 70-aircraft.js ─────────────────────────
// buildAircraft() returns the procedural trainer at once. This file then loads data/models/trainer.json (a GLB in
// base64, the artifact host serves no .glb) and puts its parts in place of the drawn ones: same axes (+X nose, +Y up,
// +Z right wing, origin at the CG), same api, so pose(), spin(), fit() and inCockpit() work on. If the file cannot be
// read, the procedural trainer stays and the page goes on.
// The model adds what the drawn one lacks: gear doors, a turning spinner, struts that give way on the ground and wheels
// that roll. Its shape is this project's own fictional aeroplane; only the card's numbers (span, area, length, wheels,
// eye, glide slope antenna) are matched. test/model.test.mjs checks them. The cockpit screens are a fixed picture, not
// live readings.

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
    AFL_glass: M.glass, AFL_lens_white: M.lens, AFL_lens_red: lens(0xff2a1a), AFL_lens_green: lens(0x1aff66),
    // these two flash: the sprites of the rig are their light, so the glass itself never glows
    AFL_lens_beacon: stdMat({ color: lin(0xff2a1a), roughness: 0.15 }), AFL_lens_strobe: stdMat({ color: lin(0xf6f4ec), roughness: 0.15 }),
  };
}

// glTF nodes → three.js objects by name (the node tree is kept)
function modelTree(glb, mats) {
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
  const top = new THREE.Group(); top.name = 'trainer-model';
  for (const i of json.scenes[json.scene || 0].nodes) top.add(make(i));
  const lost = MODEL_PARTS.filter((k) => !byName[k]);
  if (lost.length) throw new Error(`model: parts missing: ${lost.join(', ')}`);
  return { top, byName };
}

// Hands the model's parts to the rig: the objects pose(), spin() and inCockpit() already turn are swapped or refilled.
// Everything that can fail comes first and touches only the model, so an error leaves the drawn trainer whole.
function fitModel(ac, top, N, screen) {
  const { root, surf, gear, blades, disc, helmets } = ac, drawn = root.children.filter((o) => o !== disc && o.name !== 'nacelles'), shapes = [];
  for (const o of drawn) o.traverse((m) => m.geometry && shapes.push(m.geometry));
  // the rig turns every hinge about local z; the rudder's node has its hinge along y, so a pair of quarter turns bridges it
  const hinge = N.rud.parent, q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), -Math.PI / 2), frame = new THREE.Group(), pivot = new THREE.Group();
  frame.quaternion.copy(q); hinge.add(frame); frame.add(pivot); N.rud.quaternion.copy(q).invert(); pivot.add(N.rud);
  let R = 0; N.blades.traverse((o) => { const p = o.geometry && o.geometry.attributes.position; if (p) for (let i = 0; i < p.count; i++) R = Math.max(R, Math.hypot(p.getY(i), p.getZ(i))); });
  const hub = N.blades.position.clone(), blur = R / disc.geometry.parameters.radius;
  // light sprites where the model has its lamps (the order of the LightSet in buildAircraft)
  const LT = ['NAV_L', 'NAV_R', 'TAIL', 'STROBE_L', 'STROBE_R', 'BEACON_TOP', 'BEACON_BOT', 'LAND_L', 'LAND_R'], pos = ac.lights.geometry.attributes.position;
  const lamps = pos.count === LT.length && LT.every((k) => N['LT_' + k]);

  const pose = ac.pose, spin = ac.spin, last = new THREE.Vector3(NaN), v = new THREE.Vector3(), fwd = new THREE.Vector3();
  // touch: the bottom of the tyre with the strut long (the card's wheel points, as DATUM_ nodes of the file)
  const legs = Object.entries({ nose: [0.22, 0.215], mainL: [0.25, 0.29], mainR: [0.25, 0.29] }).map(([k, [stroke, r]]) => (
    { oleo: N[k + '_oleo'], wheel: N[k + '_wheel'], y: N[k + '_oleo'].position.y, stroke, r, touch: N['DATUM_CONTACT_' + k].position }));
  // retraction jacks: the body turns about its eye in the wing, the rod slides so that its end stays on the leg's lug
  const jacks = ['L', 'R'].map((k) => {
    const leg = N['main' + k], jack = N['jack' + k], rod = N[`jack${k}_rod`], r = rod.position.clone();
    return { leg, jack, rod, r, lug: jack.position.clone().add(r).sub(leg.position), eye: leg.position.clone().sub(jack.position) };
  });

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
    for (const { leg, jack, rod, r, lug, eye } of jacks) {
      const c = Math.cos(leg.rotation.x), s = Math.sin(leg.rotation.x), y = eye.y + lug.y * c - lug.z * s, z = eye.z + lug.y * s + lug.z * c, k = Math.hypot(y, z) / Math.hypot(r.y, r.z);
      jack.rotation.x = Math.atan2(z, y) - Math.atan2(r.z, r.y); rod.position.set(r.x, r.y * k, r.z * k);
    }
    // struts: a wheel on the ground (y = 0) pushes its strut in, and the wheels roll with the way made
    ac.group.updateMatrix(); let down = false;
    for (const L of legs) {
      const push = g < 1 ? 0 : clamp(-v.copy(L.touch).add(ac.body.position).applyMatrix4(ac.group.matrix).y, 0, L.stroke);
      L.oleo.position.y = L.y + push; down ||= push > 0;
    }
    const way = fwd.set(1, 0, 0).applyQuaternion(ac.group.quaternion).dot(v.copy(ac.group.position).sub(last));
    if (down && Math.abs(way) < 5) for (const L of legs) L.wheel.rotation.z = (L.wheel.rotation.z - way / L.r) % (2 * Math.PI);   // not over a jump (a new flight)
    last.copy(ac.group.position);
    screen.emissiveIntensity = lerp(0.9, 0.05, ac.lightMat.uniforms.uNightF.value);
  };
  // on a fitted twin the spinner is the nose cone and stands still
  ac.spin = (rad, running) => { spin(rad, running); N.spinner.rotation.x = ac.spec && ac.spec.engines.length > 1 ? 0 : rad; };
  ac.model = top;
  for (const g of shapes) g.dispose();
}

async function dressTrainer(ac) {
  try {
    const r = await fetch('models/trainer.json', FETCH_OPTS);
    if (!r.ok) throw new Error(`models/trainer.json: ${r.status}`);
    const bin = atob((await r.json()).glb), u = new Uint8Array(bin.length); for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
    const glb = readGlb(u.buffer), mats = await modelMaterials(glb, ac.M), { top, byName } = modelTree(glb, mats);
    fitModel(ac, top, byName, mats.AFL_display);
  } catch (e) { console.warn('trainer model not loaded, the procedural one stays', e); }
  return ac;
}

// 90-app.js calls buildAircraft(); from here on it also starts the model's loading (ac.dressed resolves when it is in)
buildAircraft = ((draw) => () => { const ac = draw(); ac.dressed = dressTrainer(ac); return ac; })(buildAircraft);
