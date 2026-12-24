// ───────────────────────── The cockpit that works: live screens, moving levers, places to click ─────────────────────────
// A model file has its cockpit as one fixed picture on the screens and levers that are part of a big mesh. buildCockpit() takes
// both apart once, when the model is loaded, and never touches the file: every screen of the row gets a mesh and a canvas of its
// own, and every lever, stick and wheel leaves the big mesh and hangs on a pivot. Nothing here decides what a lever does; the
// page asks hit() what was clicked, moves the lever of the Flight, and update() makes the drawn lever follow.
//
// HOW TO ADD A COCKPIT (one file 84-cockpit-<type>.js):
//   COCKPITS['models/x.json'] = { node, atlas, screens, parts, hot, look };      (COCKPITS is in 71-model.js, which runs first)
// Places are metres in the axes of the node's mesh (+x nose, +y up, +z right wing); node: the node that holds the cockpit,
// 'fuselage' if not given. A screen or a part may name another node.
//   atlas    side of the file's cockpit image in pixels; the uv rectangles below are pixels of it, y down as in the picture.
//   screens  { id, uv: [x0, y0, x1, y1], draw, px, pad, dial, mat }
//            draw: a name in PANELS (81-panel-kit.js) or a drawer { w, h, hz, draw(ctx, S, mem) } of the row's own; px: width of its
//            canvas at the quality high (QUALITY.panel scales it). The rectangle may lie inside a larger face: the face is cut, the
//            rest keeps the picture. It is the lit part of the screen, without bezel and labels. The drawing keeps its proportions
//            on the real face (black at the sides if they differ). pad: pixels cut away beyond the rectangle and filled with the
//            drawing's edge, for a round dial whose face is a little larger. dial: a printed instrument, lit by the day and only
//            faintly by itself. round: a round dial on a square face, whose corners would stand out over the bezel: they are left away. mat: 'AFL_placard' where the face is of that material. With no drawer the fixed picture stays.
//   parts    { id, pick: [box, …], tris, pivot: [x, y, z], dof: ['rz', …], from(S, P), at(v), pace, range, on, also, make, tick }
//            pick: boxes [x0, y0, z0, x1, y1, z1]; a connected piece of the mesh wholly inside one of them belongs to the part.
//            tris: how many triangles that must be, so that a changed file loses the part (one warning) and fails its test and
//            never moves the wrong piece. Find both with a list of the mesh's connected pieces and their boxes.
//            from: what the part follows, from the panel state S (24-panel.js) and the surfaces P of the last pose; a number or
//            several; null or NaN: stay. pace: how fast a hand moves it, in units of that number per second (none: at once).
//            at(v): the value on its way (an array if from gives several) → one figure for each entry of dof: 'rx ry rz' radians about the axes through the pivot
//            (as three.js applies them, z first), 'tx ty tz' metres. Without it the value itself. The file's own pose is 0.
//            range: least and greatest value ([0, 1] if not given). on: another part this one rides on. also: [[x, y, z], …] the same
//            piece again at these offsets, for the other pilot. make(K, pivot): adds what the model lacks (see ckKit); such a part
//            needs no pick. tick(o, S, P, dt): anything else a part shows, o = { pivot, meshes, made }; P.glow is how strongly a screen
//            of the file shines at this hour (0.9 by day, 0.05 at night), the measure for a lamp. inside: true for a part that is there in the
//            cockpit view only: a cover over what the file lets into the cabin, which would come out through the skin. outside: true for one that is
//            there in the other views only: the back and the headrest of the pilot's own seat, which stand where the eye goes when he looks back.
//   hot      { id, part: id | [ids], box, pad, axis, turn }   a place to click: the box round the part (grown by pad, 1.2 cm), or box
//            [x0 … z1] where there is no part. axis: the direction in which the value grows, for a part that turns on the spot.
//   look     { presets: { home, panel, left, right, … : [yaw, pitch, fov, lean] }, tall: { panel: [yaw, pitch, width] }, limits: { yaw, pitch, fov } }
//            for LookAround (26-look.js says what they are).
// Then list the row in test/cockpit.test.mjs: it opens the file, checks every pick and rectangle and moves every part.

// ── pure: geometry ──
const CK_SNAP = 1e4;   // corners closer than 0.1 mm are one corner: the exporter splits them for normals and uv
const CK_ON = 1e-6;    // a corner this near to the edge of a screen's rectangle is on it (uv)

// The connected pieces of a mesh: positions P (x, y, z …) and indices I → { of: the piece of each triangle, n, tris, lo, hi }
function ckPieces(P, I) {
  const nv = P.length / 3, nt = I.length / 3, id = new Int32Array(nv), up = new Int32Array(nv), grid = new Int32Array(P.length);
  for (let i = 0; i < P.length; i++) grid[i] = Math.round(P[i] * CK_SNAP);
  let size = 1024; while (size < nv * 2) size *= 2;
  const slot = new Int32Array(size).fill(-1);   // open addressing: the first vertex at each place
  for (let v = 0; v < nv; v++) {
    const x = grid[v * 3], y = grid[v * 3 + 1], z = grid[v * 3 + 2]; let h = (Math.imul(x, 73856093) ^ Math.imul(y, 19349663) ^ Math.imul(z, 83492791)) & (size - 1), w;
    while ((w = slot[h]) >= 0 && !(grid[w * 3] === x && grid[w * 3 + 1] === y && grid[w * 3 + 2] === z)) h = (h + 1) & (size - 1);
    if (w < 0) slot[h] = w = v; id[v] = w; up[v] = v;
  }
  const root = (v) => { while (up[v] !== v) v = up[v] = up[up[v]]; return v; };
  for (let t = 0; t < nt * 3; t += 3) { const a = root(id[I[t]]), b = root(id[I[t + 1]]); up[b] = a; up[root(id[I[t + 2]])] = a; }
  const name = new Int32Array(nv).fill(-1), of = new Int32Array(nt); let n = 0;
  for (let t = 0; t < nt; t++) { const r = root(id[I[t * 3]]); if (name[r] < 0) name[r] = n++; of[t] = name[r]; }
  const tris = new Int32Array(n), lo = new Float64Array(n * 3).fill(Infinity), hi = new Float64Array(n * 3).fill(-Infinity);
  for (let t = 0; t < nt; t++) { const c = of[t]; tris[c]++; for (let k = 0; k < 3; k++) for (let j = 0; j < 3; j++) { const p = P[I[t * 3 + k] * 3 + j]; if (p < lo[c * 3 + j]) lo[c * 3 + j] = p; if (p > hi[c * 3 + j]) hi[c * 3 + j] = p; } }
  return { of, n, tris, lo, hi };
}
// the pieces wholly inside one of the boxes [x0, y0, z0, x1, y1, z1]
function ckPick({ n, lo, hi }, boxes) {
  const out = []; for (let c = 0; c < n; c++) if (boxes.some((b) => [0, 1, 2].every((k) => lo[c * 3 + k] >= b[k] - 1e-4 && hi[c * 3 + k] <= b[k + 3] + 1e-4))) out.push(c);
  return out;
}
// Cuts a soup of triangles (corners [x, y, z, nx, ny, nz, u, v], three to a triangle) along a rectangle of uv → { in, out }, both
// soups with the places, normals and uv of the cut worked out along the edges
// round: along the circle (a polygon of 32 sides) in the rectangle instead
function ckCut(soup, [u0, v0, u1, v1], round = false) {
  const sides = round ? Array.from({ length: 32 }, (_, i) => { const a = i / 16 * Math.PI, w = (u1 - u0) / 2, h = (v1 - v0) / 2; return (c) => Math.min(w, h) * (1 - (c[6] - u0 - w) / w * Math.cos(a) - (c[7] - v0 - h) / h * Math.sin(a)); })
    : [(c) => c[6] - u0, (c) => u1 - c[6], (c) => c[7] - v0, (c) => v1 - c[7]], inn = [], out = [];
  const fan = (poly, to) => { for (let i = 2; i < poly.length; i++) to.push(poly[0], poly[i - 1], poly[i]); };
  for (let t = 0; t < soup.length; t += 3) {
    let poly = soup.slice(t, t + 3);
    for (const d of sides) {
      if (poly.every((c) => d(c) >= -CK_ON)) continue;
      if (poly.every((c) => d(c) <= CK_ON)) { fan(poly, out); poly = []; break; }
      const a = [], b = [];
      poly.forEach((p, i) => {
        const q = poly[(i + 1) % poly.length], dp = d(p), dq = d(q); if (dp >= -CK_ON) a.push(p); if (dp <= CK_ON) b.push(p);   // a corner on the line belongs to both
        if ((dp > CK_ON && dq < -CK_ON) || (dp < -CK_ON && dq > CK_ON)) { const s = dp / (dp - dq), m = p.map((x, k) => x + (q[k] - x) * s); a.push(m); b.push(m); }
      });
      fan(b, out); poly = a;
    }
    if (poly.length > 2) fan(poly, inn);
  }
  return { in: inn, out };
}
// Width over height of the face a rectangle of uv lies on, in metres: how far one step of u and one of v go on it
function ckAspect(soup, [u0, v0, u1, v1]) {
  let best = null, area = 0;
  for (let t = 0; t < soup.length; t += 3) { const [a, b, c] = soup.slice(t, t + 3), D = Math.abs((b[6] - a[6]) * (c[7] - a[7]) - (c[6] - a[6]) * (b[7] - a[7])); if (D > area) { area = D; best = [a, b, c]; } }
  if (!best) return (u1 - u0) / (v1 - v0);
  const [a, b, c] = best, bu = b[6] - a[6], bv = b[7] - a[7], cu = c[6] - a[6], cv = c[7] - a[7], D = bu * cv - cu * bv;
  const len = (s, t) => Math.hypot(...[0, 1, 2].map((k) => s * (b[k] - a[k]) + t * (c[k] - a[k])));
  return len(cv / D, -bv / D) * (u1 - u0) / (len(-cu / D, bu / D) * (v1 - v0));
}
// where a point c of a part stands about its pivot with the figures f in the freedoms dof (three.js: about z, then y, then x)
function ckMoved(dof, f, c) {
  const r = { rx: 0, ry: 0, rz: 0, tx: 0, ty: 0, tz: 0 }; dof.forEach((k, i) => { r[k] += f[i]; }); let [x, y, z] = c;
  [x, y] = [x * Math.cos(r.rz) - y * Math.sin(r.rz), x * Math.sin(r.rz) + y * Math.cos(r.rz)]; [z, x] = [z * Math.cos(r.ry) - x * Math.sin(r.ry), z * Math.sin(r.ry) + x * Math.cos(r.ry)]; [y, z] = [y * Math.cos(r.rx) - z * Math.sin(r.rx), y * Math.sin(r.rx) + z * Math.cos(r.rx)];
  return [x + r.tx, y + r.ty, z + r.tz];
}
// One step of a hand on a lever: from v toward `to`, no faster than pace per second, slower near the end, never past it
const ckHand = (v, to, pace, dt) => { const d = to - v; return Math.abs(d) < 1e-4 ? to : v + Math.sign(d) * Math.min(Math.abs(d), pace * dt * clamp(Math.abs(d) * 4, 0.25, 1)); };

// ── what the levers of the rows follow (S: panel state, P: surfaces of the last pose) ──
// Functions and not constants: the rows' files stand before this one in the page ('-' sorts before '.') and call them as they load.
function ckFlap(S) { return S.cfg?.flap; }
function ckGear(S) { return S.cfg?.gear; }
function ckThr(i = 0) { return (S) => (S.eng?.[i] ?? S.eng?.[0])?.thr; }
function ckTrim(S) { return S.trim; }
function ckBrake(S) { return S.brake; }
// the stick or wheel, pitch (+ pulled) and roll (+ right) −1…1, and the pedals (+ right one forward): from the pilot's hands where the
// state has them (S.stick, for sidesticks), else back from the surfaces, whose stops the row gives in degrees
function ckStick({ up, down, ail }) { return (S, P) => (S.stick ? [S.stick.y, S.stick.x] : [-P.de / ((P.de < 0 ? up : down) * DEG), P.da / (ail * DEG)]); }
function ckPedal(rud) { return (S, P) => (S.stick ? S.stick.rud : -P.dr / (rud * DEG)); }

// ── parts a model lacks, made here with three.js ──
// paint(geometry, [u, v]) gives it a colour of the model's own palette, so it is lit as the rest; lamp(colour) is a small lens of
// its own (a mesh named 'lamp') that tick() can light; plate(w, h, paint2d) a printed face of w × h metres that looks aft, screen(…) a display of that size
const ckScreenMat = (t) => stdMat({ color: lin(0x050506), roughness: 0.15, emissive: lin(0xffffff), emissiveMap: t, emissiveIntensity: 0.9 });
const ckKit = (mats, lit) => {
  const mesh = (g, m) => { const o = new THREE.Mesh(g, m); o.castShadow = true; o.receiveShadow = true; return o; };
  return {
    box: boxGeo, cyl: cylGeo, mesh, merge: (list) => mergeGeometries(list, false),
    paint(g, [u, v]) { const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, u, v); return mesh(g, mats.AFL_palette); },
    lamp(hex, g) { const m = lit(stdMat({ color: lin(0x0b0c0d), roughness: 0.25, emissive: lin(hex), emissiveIntensity: 0 })), o = mesh(g, m); o.name = 'lamp'; o.castShadow = false; return o; },
    plate(w, h, draw, px = 4000) {
      const t = canvasTex(Math.round(w * px), Math.round(h * px), draw), o = mesh(new THREE.PlaneGeometry(w, h), lit(stdMat({ map: t, roughness: 0.55, emissive: lin(0xffffff), emissiveMap: t, emissiveIntensity: 0 })));
      o.rotation.y = -Math.PI / 2; o.castShadow = false; return o;
    },
    screen(w, h, draw, px = 4000) { const o = this.plate(w, h, draw, px), t = o.material.emissiveMap; o.material = lit(ckScreenMat(t), 'glass'); return o; },
  };
};

// The most screens drawn anew in one frame, so that a slow device never draws them all at once
const CK_REDRAWS = 2;
const ckDrawer = (d) => (typeof d === 'object' ? d : typeof PANELS === 'undefined' ? null : PANELS[d]) || null;
// S before there is a flight
const CK_IDLE = Object.freeze({ cfg: null, eng: null });

// row: of COCKPITS; N: the model's nodes by name; mats: its materials; ac: the rig (ac.quality: the level of QUALITY, high if not set);
// cabin: what gives a material the light inside this cockpit (cabin.light of 32-cabin.js: the material and its kind, 'glass' for a display), if the model has one.
// → the cockpit, or null when nothing could be made of the row. An error leaves the model as it was loaded
function buildCockpit(row, file, N, mats, ac, cabin) {
  try { return ckBuild(row, file, N, mats, ac, cabin ? (m, kind) => cabin.light(m, kind) : (m) => m); } catch (e) { console.warn(`${file}: the cockpit stays as it is in the file`, e); return null; }
}
function ckBuild(row, file, N, mats, ac, lit) {
  const home = row.node || 'fuselage', lost = [], said = (what) => lost.push(what);
  const meshOf = (node, mat) => N[node || home]?.children.find((o) => o.geometry && o.material === mats[mat]) || null;
  const kit = ckKit(mats, lit), parts = new Map(), hots = [], screens = [];

  // ── parts: first what each takes, then the cut, so that every piece leaves its mesh once ──
  const cuts = new Map(), plans = [];   // mesh → { P, I, pieces, take: the part of each piece, −1 none }
  const cutOf = (mesh) => { if (!cuts.has(mesh)) { const g = mesh.geometry, P = g.attributes.position.array, I = g.index.array, pieces = ckPieces(P, I); cuts.set(mesh, { P, I, pieces, take: new Int32Array(pieces.n).fill(-1) }); } return cuts.get(mesh); };
  for (const spec of row.parts || []) {
    const mesh = spec.pick && meshOf(spec.node, spec.mat || 'AFL_palette');
    if (spec.pick && !mesh) { said(spec.id); continue; }
    [[0, 0, 0], ...(spec.also || [])].forEach((d, copy) => {
      const plan = { spec, mesh, copy, pivot: spec.pivot.map((v, k) => v + d[k]), node: N[spec.node || home], n: plans.length };
      if (spec.pick) {
        const c = cutOf(mesh), got = ckPick(c.pieces, spec.pick.map((b) => b.map((v, k) => v + d[k % 3]))).filter((i) => c.take[i] < 0), tris = got.reduce((s, i) => s + c.pieces.tris[i], 0);
        if (tris !== spec.tris) { said(`${spec.id}${copy ? ` (${copy + 1})` : ''}: ${tris} triangles, not ${spec.tris}`); return; }
        for (const i of got) c.take[i] = plan.n;
      }
      plans.push(plan);
    });
  }
  const geoOf = new Map();   // plan → the geometry it takes
  for (const [mesh, c] of cuts) {
    const { attributes } = mesh.geometry, src = ['position', 'normal', 'uv'].map((k) => attributes[k].array), left = [], idx = new Map(), Kind = c.I.constructor;
    for (let t = 0; t < c.pieces.of.length; t++) { const k = c.take[c.pieces.of[t]], at = [c.I[t * 3], c.I[t * 3 + 1], c.I[t * 3 + 2]]; if (k < 0) left.push(...at); else { if (!idx.has(k)) idx.set(k, []); idx.get(k).push(...at); } }
    if (!idx.size) continue;
    for (const [k, list] of idx) {
      const at = new Map(), out = [[], [], []], ix = list.map((v) => { let w = at.get(v); if (w === undefined) { at.set(v, w = at.size); src.forEach((a, j) => { const s = j === 2 ? 2 : 3; for (let q = 0; q < s; q++) out[j].push(a[v * s + q] - (j ? 0 : plans[k].pivot[q])); }); } return w; });
      const g = new THREE.BufferGeometry(); ['position', 'normal', 'uv'].forEach((name, j) => g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(out[j]), j === 2 ? 2 : 3))); g.setIndex(new THREE.BufferAttribute(new Uint16Array(ix), 1)); geoOf.set(plans[k], g);
    }
    mesh.geometry.setIndex(new THREE.BufferAttribute(new Kind(left), 1));
  }
  for (const plan of plans) {
    const { spec, copy, node, pivot, mesh } = plan, base = spec.on ? parts.get(spec.on)?.o[copy] : null, geo = geoOf.get(plan);
    if (spec.on && !base) { said(spec.id); if (geo) { const o = new THREE.Mesh(geo, mesh.material); o.position.set(...pivot); node.add(o); } continue; }   // its carrier is not there: it stays where it was
    const g = new THREE.Group(), at = base ? pivot.map((v, k) => v - base.at[k]) : pivot; g.name = `ck_${spec.id}`; g.position.set(...at); g.visible = !spec.inside; (base ? base.pivot : node).add(g);
    const o = { pivot: g, at: pivot, rest: at, node, meshes: [], made: [] };
    if (geo) { const m = new THREE.Mesh(geo, mesh.material); m.castShadow = mesh.castShadow; m.receiveShadow = mesh.receiveShadow; g.add(m); o.meshes.push(m); }
    if (spec.make) { for (const m of spec.make(kit, copy)) { g.add(m); o.made.push(m); } }
    if (!parts.has(spec.id)) parts.set(spec.id, { spec, o: [], v: null, f: null, range: spec.range || [0, 1], dof: spec.dof || [], at: (v) => [].concat(spec.at ? spec.at(v) : v) });
    parts.get(spec.id).o.push(o);
  }

  // ── screens ──
  const faces = new Map(), at = (a, s, i) => Array.from(a.array.subarray(i * s, i * s + s));
  const soupOf = (mesh) => { if (!faces.has(mesh)) { const { position, normal, uv } = mesh.geometry.attributes; faces.set(mesh, { rest: Array.from(mesh.geometry.index.array, (i) => [...at(position, 3, i), ...at(normal, 3, i), ...at(uv, 2, i)]), cut: 0 }); } return faces.get(mesh); };
  const geoFrom = (soup) => { const g = new THREE.BufferGeometry(), get = (from, n) => new THREE.BufferAttribute(Float32Array.from(soup.flatMap((c) => c.slice(from, from + n))), n); g.setAttribute('position', get(0, 3)); g.setAttribute('normal', get(3, 3)); g.setAttribute('uv', get(6, 2)); g.setIndex(new THREE.BufferAttribute(Uint16Array.from(soup, (_, i) => i), 1)); return g; };
  for (const spec of row.screens || []) {
    const drawer = ckDrawer(spec.draw), mesh = meshOf(spec.node, spec.mat || 'AFL_display'); if (!drawer) continue;   // no drawer for it (yet): the picture stays
    if (!mesh) { said(spec.id); continue; }
    const face = soupOf(mesh), uv = spec.uv.map((v) => v / row.atlas), p = (spec.pad || 0) / row.atlas, cut = ckCut(face.rest, [uv[0] - p, uv[1] - p, uv[2] + p, uv[3] + p]);
    if (!cut.in.length) { said(spec.id); continue; }
    if (spec.round) cut.in = ckCut(cut.in, uv, true).in;
    face.rest = cut.out; face.cut++;
    const o = new THREE.Mesh(geoFrom(cut.in), mesh.material); o.name = `ck_${spec.id}`; o.castShadow = false; o.receiveShadow = true; N[spec.node || home].add(o);
    screens.push({ spec, drawer, o, uv, base: mesh.material, aspect: ckAspect(cut.in, uv), mem: {}, late: Infinity, ctx: null, tex: null, mat: null, off: false });
  }
  for (const [mesh, f] of faces) if (f.cut) { mesh.geometry.dispose(); if (f.rest.length) mesh.geometry = geoFrom(f.rest); else mesh.visible = false; }

  // ── places to click: boxes that are never drawn but answer a ray, riding on their part ──
  const unseen = new THREE.MeshBasicMaterial({ color: 0xffffff });
  const boxAt = (lo, hi, to, hot) => { const b = new THREE.Mesh(new THREE.BoxGeometry(...lo.map((v, k) => hi[k] - v)), unseen); b.position.set(...lo.map((v, k) => (v + hi[k]) / 2)); b.visible = false; b.userData.hot = hot; to.add(b); hot.boxes.push(b); return b; };
  for (const spec of row.hot || []) {
    const pad = spec.pad ?? 0.012, hot = { spec, parts: [].concat(spec.part || []).map((id) => parts.get(id)).filter(Boolean), boxes: [], node: N[spec.node || home] };
    if (spec.box) boxAt(spec.box.slice(0, 3), spec.box.slice(3), hot.node, hot);
    else for (const p of hot.parts) for (const o of p.o) {
      const list = o.meshes.length ? o.meshes : o.made, lo = [Infinity, Infinity, Infinity], hi = [-Infinity, -Infinity, -Infinity];
      for (const m of list) { const a = m.geometry.attributes.position.array, q = [m.position.x, m.position.y, m.position.z]; for (let i = 0; i < a.length; i++) { const v = a[i] + q[i % 3]; lo[i % 3] = Math.min(lo[i % 3], v); hi[i % 3] = Math.max(hi[i % 3], v); } }
      o.mid = lo.map((v, k) => (v + hi[k]) / 2); boxAt(lo.map((v) => v - pad), hi.map((v) => v + pad), o.pivot, hot); for (const m of list) m.userData.hot = hot;
    }
    if (!hot.boxes.length) { said(`hot ${spec.id}`); continue; } hots.push(hot);
  }
  if (lost.length) console.warn(`${file}: the file does not match its cockpit row, left as they are: ${lost.join('; ')}`);
  if (!parts.size && !screens.length) return null;

  // ── every frame ── (after a lost WebGL context three.js sends the canvases up again by itself: tried with WEBGL_lose_context)
  const P = { de: 0, da: 0, dr: 0, flaps: 0, gearPos: 1, steer: 0, glow: 0.9 }, boxes = hots.flatMap((h) => h.boxes), solid = hots.flatMap((h) => h.parts.flatMap((p) => p.o.flatMap((o) => [...o.meshes, ...o.made]))), v3 = new THREE.Vector3();
  const place = (p, f) => { for (const { pivot: g, rest } of p.o) { const q = { rx: 0, ry: 0, rz: 0, tx: rest[0], ty: rest[1], tz: rest[2] }; p.dof.forEach((k, i) => { q[k] += f[i]; }); g.position.set(q.tx, q.ty, q.tz); g.rotation.x = q.rx; g.rotation.y = q.ry; g.rotation.z = q.rz; } };
  function move(p, S, dt) {
    const { spec } = p, raw = spec.from && spec.from(S, P), to = raw == null ? [] : [].concat(raw);
    if (to.length && to.every(Number.isFinite)) {
      const [lo, hi] = p.range, want = to.map((x) => clamp(x, lo, hi)), v = !p.v || !spec.pace ? want : want.map((x, i) => ckHand(p.v[i], x, spec.pace, dt));
      if (!p.v || v.some((x, i) => x !== p.v[i])) { p.v = v; place(p, p.at(v.length > 1 ? v : v[0])); }
    }
    if (spec.tick) for (const o of p.o) spec.tick(o, S, P, dt);
  }
  function paint(s, S) {
    const { drawer: D, spec } = s;
    if (!s.ctx) {
      const w = Math.max(64, Math.round((spec.px || 512) * QUALITY[ac.quality || 'high'].panel)), h = Math.max(16, Math.round(w / s.aspect)), c = document.createElement('canvas'); c.width = w; c.height = h; s.ctx = c.getContext('2d');
      const t = s.tex = new THREE.CanvasTexture(c), [u0, v0, u1, v1] = s.uv; t.flipY = false; t.colorSpace = THREE.SRGBColorSpace; t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 8;
      t.repeat.set(1 / (u1 - u0), 1 / (v1 - v0)); t.offset.set(-u0 / (u1 - u0), -v0 / (v1 - v0));   // the face keeps the uv of the file: its rectangle becomes 0…1
      s.k = Math.min(w / D.w, h / D.h); s.x = (w - D.w * s.k) / 2; s.y = (h - D.h * s.k) / 2;
    }
    const { ctx } = s, { width, height } = ctx.canvas;
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.globalAlpha = 1; ctx.fillStyle = '#000'; ctx.fillRect(0, 0, width, height);
    ctx.save(); ctx.setTransform(s.k, 0, 0, s.k, s.x, s.y); ctx.beginPath(); ctx.rect(0, 0, D.w, D.h); ctx.clip();
    try { D.draw(ctx, S, s.mem); } catch (e) { s.off = true; console.warn(`${file}: ${spec.id} stopped`, e); }
    ctx.restore(); s.late = 0;
    if (s.off && !s.mat) return;   // it never drew anything: the picture of the file stays
    s.tex.needsUpdate = true;
    if (!s.mat) {
      s.mat = spec.dial || s.base.map ? lit(stdMat({ map: s.tex, roughness: 0.5, emissive: lin(0xffffff), emissiveMap: s.tex, emissiveIntensity: 0 })) : lit(ckScreenMat(s.tex), 'glass');
      s.mat.name = spec.dial || s.base.map ? 'AFL_placard' : 'AFL_display'; s.o.material = s.mat; dim(s);
    }
  }
  // As bright as the picture of the file is at this hour (pose() of 71-model.js dims it, 0.9 by day and 0.05 at night). A printed dial
  // has daylight for the day and small lamps of its own for the night: 0.09 and 0.02, estimates by eye
  const dim = (s) => { const e = s.base.emissiveIntensity; if (s.mat) s.mat.emissiveIntensity = s.spec.dial && !s.base.map ? 0.016 + 0.08 * e : e; };

  const only = (k) => [...parts.values()].filter((p) => p.spec[k]).flatMap((p) => p.o), covers = only('inside'), own = only('outside');
  const cockpit = {
    row, parts, screens, hots, look: row.look || null, lost,
    inside(on) { for (const o of covers) o.pivot.visible = on; for (const o of own) o.pivot.visible = !on; },   // whether the picture is taken from the pilot's seat
    pose(state) { for (const k of Object.keys(P)) if (Number.isFinite(state[k])) P[k] = state[k]; if (mats.AFL_display) P.glow = mats.AFL_display.emissiveIntensity; for (const s of screens) dim(s); },
    // Once per frame while the pilot's view is shown. S: the panel state, null before there is one; dt: seconds of the clock on the wall
    update(S, dt) {
      const st = S || CK_IDLE; for (const p of parts.values()) move(p, st, dt);
      if (!S) return;
      const due = []; for (const s of screens) if (!s.off) { s.late += dt; if (s.late * s.drawer.hz >= 1 || !s.tex) due.push(s); }
      due.sort((a, b) => b.late * b.drawer.hz - a.late * a.drawer.hz);   // the one most overdue first, so none is left out
      due.forEach((s, i) => { if (i < CK_REDRAWS || !s.tex) paint(s, S); });   // the very first time all of them, or the old picture would be seen
    },
    // What the ray of a THREE.Raycaster meets → { id, part, side, point } or null. side: +1 where the value of the lever grows (flaps
    // further out, gear down, more power, nose up), −1 on the other side of its knob
    hit(ray) {
      const near = ray.intersectObjects(boxes, false)[0]; if (!near) return null;
      const own = ray.intersectObjects(solid, false)[0], got = own || near, { spec } = got.object.userData.hot || near.object.userData.hot, hot = hots.find((h) => h.spec === spec), p = hot.parts.find((q) => q.o.some((o) => o.pivot === got.object.parent)) || hot.parts[0];
      return { id: spec.id, part: p ? p.spec.id : null, side: side(hot, p, got), point: got.point.clone() };
    },
    // The way of a lever on the screen, in pixels of a picture of w × h: { x, y, range } from the least value to the greatest, for a drag;
    // null for what has no way of its own: a wheel, a bare box
    travel(id, camera, w, h) {
      const spot = hots.find((x) => x.spec.id === id), p = spot?.parts[0]; if (!p || spot.spec.axis) return null;
      const [a, b] = p.range.map((v) => { const o = p.o[0], c = ckMoved(p.dof, p.at(v), o.mid); return o.node.localToWorld(v3.set(...c.map((x, k) => x + o.at[k]))).clone().project(camera); });
      return { x: (b.x - a.x) * w / 2, y: -(b.y - a.y) * h / 2, range: p.range };
    },
    // Lights the parts of a place to click; null: none
    hover(id) {
      if (id === shown) return; shown = id;
      for (const h of hots) for (const p of h.parts) for (const o of p.o) {
        if (h.spec.id !== id) { if (o.glow) for (const m of o.glow) m.visible = false; continue; }
        o.glow ||= [...o.meshes, ...o.made].map((m) => { const g = new THREE.Mesh(m.geometry, glow); g.position.copy(m.position); g.quaternion.copy(m.quaternion); g.scale.copy(m.scale); o.pivot.add(g); return g; });
        for (const m of o.glow) m.visible = true;
      }
    },
  };
  let shown = null; const glow = new THREE.MeshBasicMaterial({ color: 0xffb347, transparent: true, opacity: 0.5, depthWrite: false, toneMapped: false, fog: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -2 });
  function side(hot, p, got) {
    let dir = hot.spec.axis, o = p && (p.o.find((q) => q.pivot === got.object.parent) || p.o[0]); const from = o ? ckMoved(p.dof, p.at(p.v ? (p.v.length > 1 ? p.v : p.v[0]) : p.range[0]), o.mid).map((v, k) => v + o.at[k]) : null, pt = hot.node.worldToLocal(got.point.clone());
    if (!dir && p) { const v = p.v ? p.v[0] : p.range[0], one = p.range[1] - p.range[0] > 1 ? 1 : (p.range[1] - p.range[0]) / 2, a = ckMoved(p.dof, p.at(Math.max(p.range[0], v - one)), o.mid), b = ckMoved(p.dof, p.at(Math.min(p.range[1], v + one)), o.mid); dir = b.map((x, k) => x - a[k]); }
    if (!dir) return 1; const mid = from || [hot.boxes[0].position.x, hot.boxes[0].position.y, hot.boxes[0].position.z];
    return (pt.x - mid[0]) * dir[0] + (pt.y - mid[1]) * dir[1] + (pt.z - mid[2]) * dir[2] >= 0 ? 1 : -1;
  }
  return cockpit;
}
