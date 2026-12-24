// ───────────────────────── Light inside a cockpit ─────────────────────────
// The sky's light reaches every surface of the page from all round. That is right outside; in a cockpit it makes a footwell
// as bright as the glareshield. So once per model, when it is loaded, this file works out how the light goes round inside:
// the walls round the pilot become voxels (glass left open), and light is swept through them along a fixed set of
// directions (discrete ordinates: each cell takes the radiance of the slice before it, so there is no noise and no ray to
// cast). Of each cell the mean radiance and its first moment stay, which is spherical harmonics L0 and L1 of the light that
// arrives (Ramamoorthi and Hanrahan 2001 for the step from radiance to irradiance).
// Three quantities, all of them per unit of the light they come from:
//   sky    the share of a sky equally bright all round that reaches a surface, light off the walls included
//   glow   the irradiance over π from displays of radiance 1, and their light off the walls
//   sun    the irradiance off the walls that direct sunlight of irradiance 1 strikes, for a set of directions of the sun
// A cell with a wall in it keeps what arrives from both sides, and L1 tells the two apart by the normal: so nothing has to be
// spread into the walls and no seam shows. The cockpit's materials then read these on the GPU (CABIN_PARS, CABIN_AMBIENT).
// The light of an outside view stays as it was: the shader's switch is on only while the camera is inside the box (lightCabin).
// The first part is pure (test/cabin.test.mjs); three.js stands inside functions of the second part only.

const CABIN = {
  cells: 38000,            // about; the cell grows with the cockpit: 5 to 6 cm in a light aircraft, 7 to 9 cm in an airliner
  cell: [0.05, 0.1],       // smallest and largest edge, m
  see: [3.2, 1.8, 2.25],   // glass, displays and walls further than this from the eye (ahead or aft, up or down, to a side) are not the cockpit's
  aft: 1.35, floor: 1.25, wall: [0.2, 0.3, 0.25],   // the box: at least so far aft of the eye and below it; beyond the glass ahead or aft, up, to a side
  albedo: 0.4,             // of the inside of a cockpit, for the bounces: between pale plastic (0.6) and dark trim (0.05), an estimate (ค่าประมาณ)
  solid: 1.6,              // a wall whose area in a cell is 1/solid of the cell's face stops all light: a wall that slants through two cells must not leak
  dirs: 96,                // for the light of the sky; with fewer, the light of each window falls apart into streaks on a plain wall
  sunMax: 0.5,             // full scale of the sun's light off the walls in the texture
  bend: 75, near: 2.6,     // cabinNormals: a corner's normal this far (degrees) off its face is a fault of the file, looked for so near to the eye, m
};
// n directions spread evenly over the sphere, each for an equal share of it: a Fibonacci lattice on one half (González 2010, Mathematical
// Geosciences 42, 49–64) and its mirror image, so that light from all round has no direction left over
function cabinDirs(n) {
  const out = []; for (let i = 0; i < n / 2; i++) { const y = (2 * i + 1) / n, r = Math.sqrt(1 - y * y), a = i * Math.PI * (3 - Math.sqrt(5)), d = [r * Math.cos(a), y, r * Math.sin(a)]; out.push([...d, 1 / n], [...d.map((v) => -v), 1 / n]); }
  return out;
}
// The directions of the sun the third quantity is worked out for (axes of the aircraft, toward the sun): the 26 neighbours of
// a cube, without those further below the horizon than a steep bank ever turns the sun
const CABIN_SUNS = [];
for (let x = -1; x <= 1; x++) for (let y = -1; y <= 1; y++) for (let z = -1; z <= 1; z++) {
  const l = Math.hypot(x, y, z); if (l && y / l > -0.6) CABIN_SUNS.push([x / l, y / l, z / l]);
}
// how much each of them counts for the direction s: smooth, adds up to 1, a sun on one of them leaves that one alone with nearly all
function cabinSunWeights(s) {
  let sum = 0; const w = CABIN_SUNS.map((d) => { const c = Math.max(0, s[0] * d[0] + s[1] * d[1] + s[2] * d[2] - 0.62) / 0.38, v = c * c * c; sum += v; return v; });
  return sum > 1e-9 ? w.map((v) => v / sum) : w;
}

// parts: [{ kind: 'wall' | 'glass' | 'screen', pos: Float32Array, idx }] in the axes of the model (+X nose, +Y up, +Z right)
// → the box { lo, h, n } of the cockpit round the eye, with one cell of border on every side for what comes in from outside
function cabinBox(parts, eye) {
  const lo = [...eye], hi = [...eye], G = CABIN;
  for (const p of parts) if (p.kind !== 'wall') for (let i = 0; i < p.pos.length; i += 3) {
    if ([0, 1, 2].some((k) => Math.abs(p.pos[i + k] - eye[k]) > G.see[k])) continue;
    for (let k = 0; k < 3; k++) { lo[k] = Math.min(lo[k], p.pos[i + k]); hi[k] = Math.max(hi[k], p.pos[i + k]); }
  }
  lo[0] = Math.min(lo[0] - G.wall[0], eye[0] - G.aft); lo[1] = eye[1] - G.floor; lo[2] -= G.wall[2]; hi[0] += G.wall[0]; hi[1] += G.wall[1]; hi[2] += G.wall[2];
  const size = hi.map((v, k) => v - lo[k]), h = Math.min(G.cell[1], Math.max(G.cell[0], Math.cbrt(size[0] * size[1] * size[2] / G.cells)));
  const n = size.map((v) => Math.ceil(v / h) + 2);
  return { lo: lo.map((v, k) => v - h - (n[k] * h - 2 * h - size[k]) / 2), h, n };
}

// The walls and displays in the cells of a box: solid 0…1 (how much of the light a cell stops), shut (1 a wall is in the cell, 2 only
// glass), nrm the wall's normals added up by area (cell faces; an outer skin and a lining in one cell count as one wall, so each normal is turned to the side of the sum), scr the same of the displays, lit its length. A generator, as all the long work here is.
function* cabinVoxels(parts, { lo, h, n }) {
  const N = n[0] * n[1] * n[2], area = new Float32Array(N), shut = new Uint8Array(N), nrm = new Float32Array(3 * N), scr = new Float32Array(3 * N), [nx, ny, nz] = n;
  for (const { kind, pos, idx } of parts) for (let t = 0; t < idx.length; t += 3) {
    if (t % 6000 === 5997) yield;
    const a = idx[t] * 3, b = idx[t + 1] * 3, c = idx[t + 2] * 3;
    const ax = (pos[a] - lo[0]) / h, ay = (pos[a + 1] - lo[1]) / h, az = (pos[a + 2] - lo[2]) / h, bx = (pos[b] - lo[0]) / h, by = (pos[b + 1] - lo[1]) / h, bz = (pos[b + 2] - lo[2]) / h, cx = (pos[c] - lo[0]) / h, cy = (pos[c + 1] - lo[1]) / h, cz = (pos[c + 2] - lo[2]) / h;
    if (Math.max(ax, bx, cx) <= 0 || Math.max(ay, by, cy) <= 0 || Math.max(az, bz, cz) <= 0 || Math.min(ax, bx, cx) >= nx || Math.min(ay, by, cy) >= ny || Math.min(az, bz, cz) >= nz) continue;
    const ux = bx - ax, uy = by - ay, uz = bz - az, vx = cx - ax, vy = cy - ay, vz = cz - az, gx = uy * vz - uz * vy, gy = uz * vx - ux * vz, gz = ux * vy - uy * vx;
    // points at most a third of a cell apart, each for an equal share of the triangle's area (half the cross product)
    const m = Math.max(1, Math.ceil(3 * Math.max(Math.hypot(ux, uy, uz), Math.hypot(vx, vy, vz), Math.hypot(ux - vx, uy - vy, uz - vz)))), k = 1 / (m * m), g = Math.hypot(gx, gy, gz) * k / 2;
    for (let i = 0; i < m; i++) for (let j = 0; j < 2 * (m - i) - 1; j++) {
      const s = (i + (j & 1 ? 2 : 1) / 3) / m, r = ((j >> 1) + (j & 1 ? 2 : 1) / 3) / m;
      const x = Math.floor(ax + ux * s + vx * r), y = Math.floor(ay + uy * s + vy * r), z = Math.floor(az + uz * s + vz * r);
      if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) continue;
      const q = x + nx * (y + ny * z);
      if (kind === 'glass') { if (!shut[q]) shut[q] = 2; continue; }
      const o = 3 * q, to = kind === 'screen' ? scr : nrm, w = kind === 'wall' && nrm[o] * gx + nrm[o + 1] * gy + nrm[o + 2] * gz < 0 ? -k / 2 : k / 2;
      shut[q] = 1; area[q] += g; to[o] += gx * w; to[o + 1] += gy * w; to[o + 2] += gz * w;
    }
  }
  const solid = area; for (let q = 0; q < N; q++) solid[q] = Math.min(1, area[q] * CABIN.solid);
  const lit = new Float32Array(N); for (let q = 0; q < N; q++) { const l = Math.hypot(scr[3 * q], scr[3 * q + 1], scr[3 * q + 2]); if (l > 0.02) lit[q] = l; }
  return { solid, shut, nrm, scr, lit };
}

// Which cells of a box's border the sky comes in by: not those under the skin, where the box ends inside the fuselage (the tail of a
// light aircraft, the nose behind an airliner's panel). within: shut of the box's own cells. On coarse cells in a wide box round the cockpit, with glass as a wall too, all
// that is joined face by face to the corners of that box is outside. A border cell is shut when one that is neither outside nor wall is next to it.
function* cabinOpen(parts, box, eye, within) {
  const h = 0.16, R = [5.5, 3, 3], wide = { lo: eye.map((v, k) => v - R[k]), h, n: R.map((v) => Math.ceil(2 * v / h)) }, [nx, ny, nz] = wide.n, { shut } = yield* cabinVoxels(parts, wide), out = new Uint8Array(nx * ny * nz), list = [];
  const add = (x, y, z) => { if (x < 0 || y < 0 || z < 0 || x >= nx || y >= ny || z >= nz) return; const q = x + nx * (y + ny * z); if (!shut[q] && !out[q]) { out[q] = 1; list.push(q); } };
  for (const x of [0, nx - 1]) for (const y of [0, ny - 1]) for (const z of [0, nz - 1]) add(x, y, z);
  while (list.length) { const q = list.pop(), x = q % nx, y = Math.floor(q / nx) % ny, z = Math.floor(q / nx / ny); add(x + 1, y, z); add(x - 1, y, z); add(x, y + 1, z); add(x, y - 1, z); add(x, y, z + 1); add(x, y, z - 1); }
  const inner = (p, r) => { const c = p.map((v, k) => Math.floor((v - wide.lo[k]) / h)); for (let x = -r; x <= r; x++) for (let y = -r; y <= r; y++) for (let z = -r; z <= r; z++) { const i = c[0] + x, j = c[1] + y, k = c[2] + z, q = i + nx * (j + ny * k); if (i >= 0 && j >= 0 && k >= 0 && i < nx && j < ny && k < nz && !shut[q] && !out[q]) return true; } return false; };
  const { lo, n } = box, open = new Uint8Array(n[0] * n[1] * n[2]), sealed = inner(eye, 1);   // a cockpit with a hole in its hull: then only the aft side counts as shut
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) if (x === 0 || y === 0 || z === 0 || x === n[0] - 1 || y === n[1] - 1 || z === n[2] - 1)
    open[x + n[0] * (y + n[1] * z)] = (sealed ? inner([x, y, z].map((v, k) => lo[k] + (v + 0.5) * box.h), 1) : x === 0) ? 0 : 1;
  // the cells the pilot's own air fills (1, joined face by face to the eye's) and the glass round it (2)
  const [ax, ay, az] = n, room = new Uint8Array(ax * ay * az), go = [], wideOut = (x, y, z) => { const c = [x, y, z].map((v, k) => Math.floor((lo[k] + (v + 0.5) * box.h - wide.lo[k]) / h)); return out[c[0] + nx * (c[1] + ny * c[2])]; };
  const fill = (x, y, z) => { if (x < 1 || y < 1 || z < 1 || x > ax - 2 || y > ay - 2 || z > az - 2) return; const q = x + ax * (y + ay * z); if (room[q]) return; if (within[q] === 2) room[q] = 2; else if (!within[q] && !wideOut(x, y, z)) { room[q] = 1; go.push(q); } };
  fill(...eye.map((v, k) => Math.floor((v - lo[k]) / box.h)));
  while (go.length) { const q = go.pop(), x = q % ax, y = Math.floor(q / ax) % ay, z = Math.floor(q / ax / ay); fill(x + 1, y, z); fill(x - 1, y, z); fill(x, y + 1, z); fill(x, y - 1, z); fill(x, y, z + 1); fill(x, y, z - 1); }
  return { open, sealed, room };
}

// The hull as the pilot sees it. Between two cells the GPU mixes, and in a corner one of the two is the hull's or lies outside, with the light of the open sky: a
// bright rim along every edge. So the cells of the hull, and those behind it, are no brighter than the mean of the pilot's air next to them, two cells deep.
// room as cabinOpen gives it, shut 0 where nothing is → a function that does so to moments
function cabinHull([nx, ny, nz], room, shut) {
  const seen = room.slice(), todo = [], N = [];
  for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) if (a || b || c) N.push(a + nx * (b + ny * c));
  for (let pass = 0; pass < 2; pass++) {
    const now = [];
    for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
      const q = x + nx * (y + ny * z); if (seen[q] || (shut[q] && !N.some((d) => !room[q + d] && !shut[q + d]))) continue;   // a seat or a glareshield has the pilot's air on both sides and keeps both
      const by = N.filter((d) => seen[q + d] === 1).map((d) => 4 * (q + d)); if (by.length) now.push([4 * q, by]);
    }
    for (const [q] of now) seen[q / 4] = 1; todo.push(...now);
  }
  return (M) => { for (const [q, by] of todo) { const m = [0, 0, 0, 0]; for (const p of by) for (let k = 0; k < 4; k++) m[k] += M[p + k] / by.length; if (M[q] > m[0]) M.set(m, q); } return M; };
}

// One sweep: the radiance that arrives in every cell from the direction d (toward where it comes from), added with weight w to the
// moments M (4 a cell: mean, then 2 × mean of radiance × direction, so that M0 + M·n is the irradiance over π at a normal n).
// solid stops light. F (5 a cell): the wall's normal and what the wall sends out on the normal's side and on the other, as radiance; edge on it sends nothing, or a flat wall would light itself. G (2 a cell, or null) gets the irradiance over π of the two sides,
// each from its own half of the directions: the moments alone would let light that grazes a wall through it. The border cells are walls that
// send `sky` where open is 1. Each cell reads the slice before it, between its four nearest cells: a beam widens a little on its way, as from a sky it does.
function cabinSweep([nx, ny, nz], solid, F, open, sky, [dx, dy, dz], w, M, G) {
  const d = [dx, dy, dz], stride = [1, nx, nx * ny], N = [nx, ny, nz], a = Math.abs(dx) >= Math.abs(dy) && Math.abs(dx) >= Math.abs(dz) ? 0 : Math.abs(dy) >= Math.abs(dz) ? 1 : 2;
  const b = a === 0 ? 1 : 0, c = a === 2 ? 1 : 2, up = d[a] > 0 ? 1 : -1, sb = d[b] / Math.abs(d[a]), sc = d[c] / Math.abs(d[a]), nb = N[b], nc = N[c], Sa = stride[a], Sb = stride[b], Sc = stride[c];
  const fb = sb < 0 ? -1 : 0, fc = sc < 0 ? -1 : 0, tb = sb - fb, tc = sc - fc, w00 = (1 - tb) * (1 - tc), w10 = tb * (1 - tc), w01 = (1 - tb) * tc, w11 = tb * tc, o = fb + nb * fc, before = up * Sa + fb * Sb + fc * Sc;
  const wx = 2 * w * dx, wy = 2 * w * dy, wz = 2 * w * dz, last = N[a] - 1; let was = new Float32Array(nb * nc), now = new Float32Array(nb * nc);
  // what the border cells of slice i send inward: the whole slice, or its rim
  const edge = (F, i, all) => { for (let v = 0; v < nc; v++) for (let u = 0; u < nb; u += all || v === 0 || v === nc - 1 ? 1 : nb - 1) F[u + nb * v] = sky * open[i * Sa + u * Sb + v * Sc]; };
  edge(was, up > 0 ? last : 0, true);
  for (let j = 1, i = up > 0 ? last - 1 : 1; j < last; i -= up, j++) {
    edge(now, i, false);
    for (let v = 1; v < nc - 1; v++) {
      const end = v * nb + nb - 1; let k = v * nb + 1, p = k + o, q = i * Sa + v * Sc + Sb, l0 = was[p], l1 = was[p + nb];
      for (; k < end; k++, p++, q += Sb) {
        const r0 = was[p + 1], r1 = was[p + nb + 1], s = solid[q], m = 4 * q, I = w00 * l0 + w10 * r0 + w01 * l1 + w11 * r1;
        if (s === 0) now[k] = I;
        else {
          const g = 5 * q, c = F[g] * dx + F[g + 1] * dy + F[g + 2] * dz; now[k] = I * (1 - s) + s * (c < 0 ? F[g + 3] : F[g + 4]) * Math.min(1, 2.5 * Math.abs(c));
          if (G) {   // on a wall falls what comes out of the open cells before it: its own neighbours in the wall shine past it, not on it, least of all on its back
            const t = q + before, a00 = w00 * (1 - solid[t]), a10 = w10 * (1 - solid[t + Sb]), a01 = w01 * (1 - solid[t + Sc]), a11 = w11 * (1 - solid[t + Sb + Sc]), sum = a00 + a10 + a01 + a11;
            const J = sum > 0.02 ? (a00 * l0 + a10 * r0 + a01 * l1 + a11 * r1) / sum : 0;
            if (c > 0) G[2 * q] += 4 * w * c * J; else G[2 * q + 1] -= 4 * w * c * J;
          }
        }
        if (I !== 0) { M[m] += w * I; M[m + 1] += wx * I; M[m + 2] += wy * I; M[m + 3] += wz * I; }
        l0 = r0; l1 = r1;
      }
    }
    const t = was; was = now; now = t;
  }
}

// The flood light of the panel: a strip over the pilot's displays, as wide as they are → its two ends
function cabinLamp(parts, eye) {
  const T = []; for (const p of parts) if (p.kind === 'screen') for (let i = 0; i < p.pos.length; i += 3) if (p.pos[i] > eye[0] + 0.2 && p.pos[i] < eye[0] + 1.3 && p.pos[i + 1] < eye[1]) T.push([p.pos[i], p.pos[i + 1], p.pos[i + 2]]);
  if (!T.length) return [[eye[0] + 0.5, eye[1] - 0.2, eye[2] - 0.2], [eye[0] + 0.5, eye[1] - 0.2, eye[2] + 0.2]];
  const y = Math.max(...T.map((q) => q[1])), x = Math.min(...T.filter((q) => q[1] > y - 0.15).map((q) => q[0])) - 0.12, z = T.map((q) => q[2]);
  return [[x, y + 0.05, Math.min(...z)], [x, y + 0.05, Math.max(...z)]];
}

// normals added up by area → what cabinSweep takes, nothing sent yet
function cabinFaces(nrm) {
  const F = new Float32Array(nrm.length / 3 * 5); for (let g = 0, j = 0; j < nrm.length; g += 5, j += 3) { const l = Math.hypot(nrm[j], nrm[j + 1], nrm[j + 2]) || 1; for (let k = 0; k < 3; k++) F[g + k] = nrm[j + k] / l; }
  return F;
}
// What the walls send back of the light G that falls on their two sides: the share rho, evened out with the cells round each of the same wall. A
// wall that slants through the cells is cut into full ones and slivers, and each would send its own.
function cabinSend([nx, ny, nz], solid, F, G, rho) {
  for (let z = 1; z < nz - 1; z++) for (let y = 1; y < ny - 1; y++) for (let x = 1; x < nx - 1; x++) {
    const q = x + nx * (y + ny * z), f = 5 * q; if (solid[q] === 0) continue;
    let front = 0, back = 0, sum = 0;
    for (let c = -1; c <= 1; c++) for (let b = -1; b <= 1; b++) for (let a = -1; a <= 1; a++) {
      const p = q + a + nx * (b + ny * c), s = solid[p]; if (s === 0) continue;
      const g = 5 * p, d = F[f] * F[g] + F[f + 1] * F[g + 1] + F[f + 2] * F[g + 2], t = d < 0 ? 1 : 0; if (p !== q && Math.abs(d) < 0.7) continue;
      front += s * G[2 * p + t]; back += s * G[2 * p + 1 - t]; sum += s;
    }
    F[f + 3] = rho * front / sum; F[f + 4] = rho * back / sum;
  }
}
// The light that comes in (sky from the open border, or what F sends by itself) along dirs, then once off the walls along few; what they send on
// after that is taken as a third of the same again → the moments M
function* cabinRun(n, solid, F, open, sky, dirs, few) {
  const M = new Float32Array(4 * solid.length), G = new Float32Array(2 * solid.length);
  for (const d of dirs) { cabinSweep(n, solid, F, open, sky, d, d[3], M, G); yield; }
  cabinSend(n, solid, F, G, 1.35 * CABIN.albedo); yield;
  for (const d of few) { cabinSweep(n, solid, F, open, 0, d, d[3], M, null); yield; }
  return M;
}
// Works the light out: parts and eye as above. A generator, so that a page can stop between two sweeps; the value it returns:
// { lo, h, n, data: Uint8Array RGBA of the sky's light, sealed, low: { lo, h, n, glow, set(k) } }: low is the grid of the cockpit's own light, glow its bytes for the
// displays; set is a generator too and gives those of the sun at CABIN_SUNS[k]: a flight needs a few of them, so each is made when the sun comes near it.
function* cabinSolve(parts, eye) {
  const box = cabinBox(parts, eye), V = yield* cabinVoxels(parts, box); yield;
  const { open, sealed, room } = yield* cabinOpen(parts, box, eye, V.shut); yield;
  const F = cabinFaces(V.nrm.map((v, j) => (V.lit[Math.floor(j / 3)] ? V.scr[j] : v)));
  const hull = cabinHull(box.n, room, V.shut); yield;
  const data = cabinPack(hull(yield* cabinRun(box.n, V.solid, F, open, 1, cabinDirs(CABIN.dirs), cabinDirs(24))), 1); yield;
  return { ...box, data, sealed, low: yield* cabinLow(box, V, open, room) };
}
// Four moments a cell → bytes: the mean as its square root (dark corners need the steps), L1 as a share of the mean, −1…1. The share never
// goes past 1 by much (all light from one side: 1), and between two cells the product of the two runs smoothly.
function cabinPack(M, full) {
  const out = new Uint8Array(M.length);
  for (let q = 0; q < M.length; q += 4) {
    const m = Math.max(M[q] / full, 0), k = m > 1e-6 ? 1 / (M[q] * 2) : 0;
    out[q + 3] = Math.round(255 * Math.sqrt(Math.min(1, m)));
    for (let j = 1; j < 4; j++) out[q + j - 1] = Math.round(127.5 + 127.5 * Math.max(-1, Math.min(1, M[q + j] * k)));
  }
  return out;
}
// The light of the displays and the sun's light off the walls, on cells of twice the edge: both are soft, and an eighth of the cells leaves time for many directions.
function* cabinLow({ lo, h, n }, V, open, room) {
  const m = n.map((v) => Math.ceil((v - 2) / 2) + 2), N = m[0] * m[1] * m[2], solid = new Float32Array(N), nrm = new Float32Array(3 * N), scr = new Float32Array(3 * N), edge = new Uint8Array(N), air = new Uint8Array(N), few = cabinDirs(24), lit = [];
  for (let z = 0; z < n[2]; z++) for (let y = 0; y < n[1]; y++) for (let x = 0; x < n[0]; x++) {
    const to = [x, y, z].map((v, k) => (v === 0 ? 0 : v >= n[k] - 1 ? m[k] - 1 : 1 + ((v - 1) >> 1))), q = x + n[0] * (y + n[1] * z), p = to[0] + m[0] * (to[1] + m[1] * to[2]);
    const a = 3 * p, b = 3 * q, w = nrm[a] * V.nrm[b] + nrm[a + 1] * V.nrm[b + 1] + nrm[a + 2] * V.nrm[b + 2] < 0 ? -1 : 1;
    solid[p] += V.solid[q] / 4; for (let k = 0; k < 3; k++) { nrm[a + k] += w * V.nrm[b + k]; scr[a + k] += V.scr[b + k] / 4; } if (open[q]) edge[p] = 1; if (room[q] && air[p] !== 1) air[p] = room[q];
  }
  for (let p = 0; p < N; p++) { solid[p] = Math.min(1, solid[p]); if (Math.hypot(scr[3 * p], scr[3 * p + 1], scr[3 * p + 2]) > 0.02) lit.push(p); }
  const F = cabinFaces(nrm), S = cabinFaces(scr), B = F.slice(); yield;
  // the displays shine from their front side, by the share of the cell's face they fill. Seen from a metre off they are small, so many directions, or
  // their light falls in spots; of those only the ones that some display shines along
  for (const p of lit) { for (let k = 0; k < 3; k++) B[5 * p + k] = S[5 * p + k]; B[5 * p + 3] = Math.min(1, Math.hypot(scr[3 * p], scr[3 * p + 1], scr[3 * p + 2])); }
  const along = cabinDirs(2 * CABIN.dirs).filter((d) => lit.some((p) => S[5 * p] * d[0] + S[5 * p + 1] * d[1] + S[5 * p + 2] * d[2] < -0.05));
  const hull = cabinHull(m, air, solid), glow = cabinPack(hull(yield* cabinRun(m, solid, B, edge, 0, along, few)), 1);
  // the sun: one sweep of the beam, whose light a wall sends back to the side it came from (Lambert), and that light once through the cockpit
  const set = function* (k) {
    const s = CABIN_SUNS[k], B = F.slice(), G = new Float32Array(2 * N), L = new Float32Array(4 * N);
    cabinSweep(m, solid, B, edge, 1, s, 1 / 4, L, G); L.fill(0);   // weight 1/4: G is then the irradiance of a beam of irradiance 1
    cabinSend(m, solid, B, G, CABIN.albedo);
    yield;
    for (const d of few) { cabinSweep(m, solid, B, edge, 0, d, d[3], L, null); yield; }
    return cabinPack(hull(L), CABIN.sunMax);
  };
  return { lo: lo.map((v) => v - h), h: 2 * h, n: m, glow, set };
}

// ───────────────────────── On the GPU ─────────────────────────
// Added to a lit material of a cockpit. cabM takes a point of the view to the model's axes; the sample is taken CABIN.lift cells off the
// surface along its normal, out of the cells the wall itself fills. Outside the box, and on every view from outside, nothing changes.
const CABIN_LOOK = {
  lift: 1.2,                            // cells: less, and a wall that slants through the cells shows them as smudges; more, and the dark in corners goes
  // The eye in a cockpit is used to the dark of it, the picture's one exposure to the light outside: of a share v of the sky w = (v + [2])^[1]
  // is drawn as [0] w / (1 + [3] w), so 0.16 (a high wing) counts as 1, a dark corner as 0.3, an open canopy as 1.5 (ค่าประมาณ, by eye)
  eye: [4.6, 0.55, 0.012, 2],
  // By night nothing outside is brighter than the cockpit's own lamps, so there the share counts nearly as it is
  night: [1.3, 0.85, 0.004, 0],
  grey: 0.55,                           // of the sky's colour that goes: half of that light has been off the ground or the walls (ค่าประมาณ)
  // Black plastic and carpet send back about 5 % of the light, no part of a cockpit nothing; the models' darkest swatches have under 1 % (ค่าประมาณ)
  black: 0.05,
  grain: [0.12, 0.00004],               // the grain moulded into its plastic: noise that repeats after 0.12 m (2 mm a grain), 0.04 mm deep (ค่าประมาณ)
  screen: [0.06, 0.075, 0.09],          // mean colour of a lit display (linear), over the drawn screens of the models
  screenGain: 26,                       // of the displays' glow at night, against the same exposure (ค่าประมาณ, by eye)
  flood: [1, 0.62, 0.33], floodE: 0.4,  // the flood light under the glareshield: about 3,000 K, and its strength (ค่าประมาณ, by eye)
  floor: 0.09,                          // of it, what the small lamps under the panel give the consoles, the pedals and the floor (ค่าประมาณ, by eye)
  // The lamps of the night are set for the exposure a dark night has, the greatest of SkySystem. While it is getting dark the exposure is not there yet
  // (2.6 at 18:15, 3.4 when the sky's `night` reaches 1), so they shine as much more as is missing, or the cockpit would be darker at dusk than by night
  dark: 7,
  // The cover glass of a display is coated: a quarter of what bare glass sends back (4 %), so that a low sun leaves the figures readable (ค่าประมาณ)
  glass: 0.25,
};
const CABIN_UNIFORMS = { uCabBright: { value: 1 } };   // the pilot's knob for the flood light at night, 0…2, one for all models; the glow follows the displays' own brightness
const CABIN_PARS = /* glsl */`
uniform highp sampler3D uCabVol; uniform highp sampler3D uCabLow;
uniform mat4 uCabM; uniform vec4 uCabLo; uniform vec4 uCabN; uniform vec4 uCabLowLo; uniform vec3 uCabLowN;
uniform vec4 uCabEye; uniform vec3 uCabScreen; uniform vec3 uCabFlood; uniform vec3 uCabLampA; uniform vec3 uCabLampB; uniform float uCabEmit;
vec4 cabSky, cabGlow, cabBeam; vec3 cabP, cabNrm; float cabIn = 0.0;
float cabE(vec4 t, vec3 n) { return max(0.0, t.a * t.a * (1.0 + 2.0 * dot(t.rgb * 2.0 - 1.0, n))); }   // irradiance over pi at a normal n
float cabR(vec4 t, vec3 d) { return max(0.0, t.a * t.a * (1.0 + 3.0 * dot(t.rgb * 2.0 - 1.0, d))); }   // radiance from a direction d
void cabRead(vec3 viewPos, vec3 nrm) {
  if (uCabN.w < 0.5) return;
  cabP = (uCabM * vec4(viewPos, 1.0)).xyz; cabNrm = mat3(uCabM) * nrm;
  vec3 at = (cabP - uCabLo.xyz) / uCabLo.w, e = min(at, uCabN.xyz - at);
  // where the box ends inside the fuselage its last light goes on: up to a ceiling over it, down to the floor, aft to the bulkhead, and ahead under the panel to the end of the footwell
  float ahead = (uCabN.x - at.x) * uCabLo.w + 1.2 * smoothstep(0.0, -0.1, cabP.y - uCabLampA.y);
  cabIn = smoothstep(1.0, 2.0, min(ahead / uCabLo.w, e.z)) * smoothstep(-2.6, -2.2, at.x * uCabLo.w);
  if (cabIn <= 0.0) return;
  vec3 c = clamp(at + cabNrm * ${CABIN_LOOK.lift.toFixed(2)}, vec3(1.5), uCabN.xyz - 1.5), l = clamp((uCabLo.xyz + c * uCabLo.w - uCabLowLo.xyz) / uCabLowLo.w, vec3(1.5), uCabLowN - 1.5) / uCabLowN; l.z *= 0.5;
  cabSky = texture(uCabVol, c / uCabN.xyz); cabBeam = texture(uCabLow, l); cabGlow = texture(uCabLow, l + vec3(0.0, 0.0, 0.5));
}
float cabEye(float v) { float w = pow(v + uCabEye.z, uCabEye.y); return mix(1.0, uCabEye.x * w / (1.0 + uCabEye.w * w), cabIn); }
vec3 cabTone(vec3 c) { return mix(c, vec3(1.03, 1.0, 0.95) * dot(c, vec3(0.2126, 0.7152, 0.0722)), cabIn * ${CABIN_LOOK.grey.toFixed(2)}); }
// a lamp of the airfield comes in by the windows only; the aircraft's own landing light, nearer than 30 m, not at all: it shines ahead from outside and casts
// no shadow, so in the cockpit view it would come through the skin of the nose on to the lining there, ahead of the box too
float cabLamp(vec3 dir, float far) { if (uCabN.w > 0.5 && far < 30.0) return 0.0; return cabIn > 0.0 ? mix(1.0, min(1.0, cabR(cabSky, mat3(uCabM) * dir)), cabIn) : 1.0; }
`;
// plastic, cloth and carpet close to: no dead black, a little uneven, with a grain that the texture's own mipmaps take away further off
const CABIN_GRAIN = /* glsl */`
if (cabIn > 0.0) {
  float cabK = cabIn * (1.0 - metalnessFactor); vec3 cabA = abs(cabNrm);
  vec2 cabUv = cabA.y > max(cabA.x, cabA.z) ? cabP.xz : cabA.x > cabA.z ? cabP.zy : cabP.xy;
  float cabG = texture2D(uNoise, cabUv / ${CABIN_LOOK.grain[0].toFixed(3)}).b - 0.5, cabW = texture2D(uNoise, cabUv / 1.3).r - 0.5;
  diffuseColor.rgb = diffuseColor.rgb * (1.0 + cabK * (0.10 * cabW + 0.08 * cabG)) + cabK * ${CABIN_LOOK.black.toFixed(3)} * exp(-24.0 * dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722)));
  roughnessFactor = clamp(roughnessFactor + cabK * (0.16 * cabW + 0.10 * cabG), 0.05, 1.0);
  vec3 cabX = dFdx(vViewPosition), cabY = dFdy(vViewPosition), cabR1 = cross(cabY, normal), cabR2 = cross(normal, cabX); float cabDet = dot(cabX, cabR1), cabH = cabG * cabK * ${CABIN_LOOK.grain[1].toFixed(6)};
  normal = normalize(abs(cabDet) * normal - sign(cabDet) * (dFdx(cabH) * cabR1 + dFdy(cabH) * cabR2) + 1e-12);
}
`;
const CABIN_AMBIENT = /* glsl */`
if (cabIn > 0.0) {
  vec3 cabD = mat3(uCabM) * reflect(-geometryViewDir, geometryNormal);
  float cabV = cabEye(cabE(cabSky, cabNrm)), cabS = cabEye(cabR(cabSky, cabD));
  irradiance = cabTone(irradiance) * cabV; iblIrradiance = cabTone(iblIrradiance) * cabV; radiance = cabTone(radiance) * cabS;
  #if NUM_DIR_LIGHTS > 0
    vec3 cabL = directionalLights[0].color * cloudShadowW(cameraPosition) * cabIn * ${CABIN.sunMax.toFixed(2)};
    irradiance += cabL * cabE(cabBeam, cabNrm); radiance += cabL * cabR(cabBeam, cabD) * RECIPROCAL_PI;
  #endif
  irradiance += PI * cabIn * uCabScreen * cabE(cabGlow, cabNrm); radiance += cabIn * uCabScreen * cabR(cabGlow, cabD);
  // the flood light: a strip along the glareshield that shines down and forward, on the panel
  vec3 lab = uCabLampB - uCabLampA, l = uCabLampA + lab * clamp(dot(cabP - uCabLampA, lab) / dot(lab, lab), 0.0, 1.0) - cabP; float l2 = dot(l, l); l *= inversesqrt(l2 + 1e-6);
  irradiance += cabIn * uCabFlood * max(0.0, dot(cabNrm, l)) * max(0.0, dot(l, vec3(-0.45, 0.89, 0.0))) * 0.03 / (l2 + 0.03) * (1.0 - smoothstep(0.3, 0.8, sqrt(l2)));
  // the lamps under the panel: a soft light from above and aft on all that lies lower than the displays, less further away
  irradiance += cabIn * uCabFlood * ${CABIN_LOOK.floor.toFixed(3)} * smoothstep(0.12, 0.45, uCabLampA.y - cabP.y) * (0.6 + 0.4 * dot(cabNrm, vec3(-0.45, 0.89, 0.0))) * (1.0 - smoothstep(0.9, 2.0, sqrt(l2)));
}
`;
// kind: '' | 'grain' plastic, cloth and carpet | 'glass' the cover of a display
const CABIN_GLASS = /* glsl */`{ float cabC = mix(1.0, ${CABIN_LOOK.glass.toFixed(2)}, cabIn); material.specularColor *= cabC; material.specularColorBlended *= cabC; material.specularF90 *= cabC; }\n`;
const cabinFrag = (kind) => (f) => {
  const begin = THREE.ShaderChunk.lights_fragment_begin, spot = 'getSpotLightInfo( spotLight, geometryPosition, directLight );';
  if (!begin.includes(spot) || !f.includes('#include <lights_fragment_end>')) console.warn('lights chunk changed; cockpit light off');
  return f.replace('#include <common>', '#include <common>\n' + CABIN_PARS)
    .replace('#include <lights_physical_fragment>', 'cabRead(-vViewPosition, normal);\nif (cabIn > 0.0) totalEmissiveRadiance *= mix(1.0, uCabEmit, cabIn);\n' + (kind === 'grain' ? CABIN_GRAIN : '') + '#include <lights_physical_fragment>\n' + (kind === 'glass' ? CABIN_GLASS : ''))
    .replace('#include <lights_fragment_begin>', begin.replace(spot, spot + '\n\t\tdirectLight.color *= cabLamp( directLight.direction, distance( spotLight.position, geometryPosition ) );'))
    .replace('#include <lights_fragment_end>', CABIN_AMBIENT + '#include <lights_fragment_end>');
};

// In the cockpit's shadow map (cabinShadow; outside views have their own, wider one) a skin throws its shadow with both faces. three.js draws the far face of
// a skin only, so that inside a nose with one skin the sun shone through its top.
const cabinCast = (renderer, o, camera, shadowCamera, geometry, depth) => { if (shadowCamera.right < 10) depth.side = THREE.DoubleSide; };

// The nodes that hold a cockpit's lining
const CABIN_LINING = new Set(['fuselage', 'cabin']);
// Nodes that move, or that the cockpit view hides: they take the light, but they are no walls of the volume.
const CABIN_LOOSE = /^(pilot|yoke|stick|lever|blades|spinner|disc|nose|main|steer|jack|link|stay|damp|act|door[A-Z]|flap|ail|elev|rud|slat|eng|land|brace)/;

// Some files have triangles in the lining whose corners carry the normal of a face far from their own (beside a bend that was smoothed over): lit from the wrong
// side they stand in the cockpit as white patches. Each corner more than CABIN.bend off its face gets a vertex of its own with the face's normal, on
// triangles whose middle is within CABIN.near of the eye e (in the mesh's axes). attrs: { name: { array, size } }, position and normal among them → { attrs, index }, null when nothing is wrong
function cabinNormals(attrs, index, e) {
  const P = attrs.position.array, N = attrs.normal.array, bad = [], lim = Math.cos(CABIN.bend * DEG);
  for (let t = 0; t < index.length; t += 3) {
    const [a, b, c] = [3 * index[t], 3 * index[t + 1], 3 * index[t + 2]]; if (Math.hypot(...[0, 1, 2].map((k) => (P[a + k] + P[b + k] + P[c + k]) / 3 - e[k])) > CABIN.near) continue;
    const u = [0, 1, 2].map((k) => P[b + k] - P[a + k]), v = [0, 1, 2].map((k) => P[c + k] - P[a + k]), g = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]], l = Math.hypot(...g); if (l < 1e-9) continue;
    [a, b, c].forEach((q, k) => { if (N[q] * g[0] + N[q + 1] * g[1] + N[q + 2] * g[2] < lim * l) bad.push([t + k, g.map((x) => x / l)]); });
  }
  if (!bad.length) return null;
  const n = P.length / 3, out = {}, ix = n + bad.length > 65535 ? Uint32Array.from(index) : index.slice();
  for (const [k, { array, size }] of Object.entries(attrs)) { const a = out[k] = { array: new array.constructor(array.length + bad.length * size), size }; a.array.set(array); bad.forEach(([t, g], i) => a.array.set(k === 'normal' ? g : array.subarray(index[t] * size, (index[t] + 1) * size), (n + i) * size)); }
  bad.forEach(([t], i) => { ix[t] = n + i; }); return { attrs: out, index: ix };
}

// Runs a generator to its end in slices of 5 ms, so that the page goes on; where frames take long, a slice is a quarter of the time since the last one.
const cabinSlices = (work) => new Promise((done, fail) => {
  let last = performance.now();
  const step = () => {
    try { const t = performance.now(), ms = clamp((t - last) / 4, 5, 60); let r; do r = work.next(); while (!r.done && performance.now() - t < ms); last = t; if (r.done) done(r.value); else setTimeout(step); } catch (err) { fail(err); }
  };
  setTimeout(step);
});

// Hook of openModel() in 71-model.js: gives a model's palette, display and printed materials the light of its cockpit, and works that light
// out in slices of a few ms while the page runs on (until then the cockpit looks as it did). model: { top, byName, mats }, top not yet in the scene.
// Adds model.cabin: { light(mat, kind) gives another material of the cockpit the same light (kind: cabinFrag), display the material whose emissiveIntensity drives the glow,
// ready a promise, on whether the last picture was taken inside }.
function lightCabin(model) {
  const { top, byName, mats } = model, seat = byName.DATUM_PILOT_EYE || byName.DATUM_EYE, v3 = () => new THREE.Vector3(), v4 = () => new THREE.Vector4();
  const U = { uCabVol: { value: null }, uCabLow: { value: null }, uCabM: { value: new THREE.Matrix4() }, uCabLo: { value: v4() }, uCabN: { value: v4() }, uCabLowLo: { value: v4() }, uCabLowN: { value: v3() }, uCabEye: { value: new THREE.Vector4(...CABIN_LOOK.eye) },
    uCabScreen: { value: v3() }, uCabFlood: { value: v3() }, uCabLampA: { value: v3() }, uCabLampB: { value: v3() }, uCabEmit: { value: 1 } };
  const cab = { on: false, display: mats.AFL_display, box: null, uniforms: U }, inv = new THREE.Matrix4(), sun = v3(), was = v3(), p = v3(), sets = []; let solved = null, frame = -1, eye = null;
  const tex = (data, [w, h, d]) => { const t = new THREE.Data3DTexture(data, w, h, d); t.format = THREE.RGBAFormat; t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; return t; };
  const update = (renderer, scene, camera) => {
    if (!cab.box || (frame === renderer.info.render.frame && eye === camera)) return;
    frame = renderer.info.render.frame; eye = camera;
    inv.copy(top.matrixWorld).invert(); U.uCabM.value.multiplyMatrices(inv, camera.matrixWorld); p.setFromMatrixPosition(U.uCabM.value);
    const { lo, h, n } = cab.box; cab.on = [p.x, p.y, p.z].every((v, k) => v > lo[k] + h && v < lo[k] + (n[k] - 1) * h); U.uCabN.value.w = cab.on ? 1 : 0;
    if (!cab.on) return;
    const night = SU.uNight.value, bright = CABIN_UNIFORMS.uCabBright.value, L = CABIN_LOOK; U.uCabEye.value.set(...L.eye.map((v, k) => lerp(v, L.night[k], night)));
    // what the lamps of the night lack at this exposure; the displays have their day's strength as well, so for them it is the way between the two (MODEL_GLOW, 71-model.js)
    const [day, late] = MODEL_GLOW, lack = Math.max(1, L.dark / Math.max(renderer.toneMappingExposure, 0.1)), emit = U.uCabEmit.value = lerp(day, late * lack, night) / lerp(day, late, night);
    const g = cab.display ? cab.display.emissiveIntensity * emit * lerp(1, L.screenGain, night ** 3) : 0, f = L.floodE * night * lack * bright;
    U.uCabScreen.value.set(...L.screen).multiplyScalar(g); U.uCabFlood.value.set(...L.flood).multiplyScalar(f * Math.PI);
    sun.copy(SU.uSunW.value).transformDirection(inv);
    if (sun.dot(was) < 0.99999) {   // turned by more than a quarter of a degree, or a set is new (then `was` is 0): the sun's light off the walls for its new place
      was.copy(sun); const out = U.uCabLow.value.image.data, use = []; let sum = 0;
      cabinSunWeights([sun.x, sun.y, sun.z]).forEach((k, i) => { if (k <= 0) return; if (sets[i]) { use.push([k, sets[i]]); sum += k; } else if (sets[i] === undefined) { sets[i] = null; cabinSlices(solved.low.set(i)).then((v) => { sets[i] = v; was.set(0, 0, 0); }); } });
      for (let q = 0; q < out.length / 2; q++) { let s = 0; for (const [k, set] of use) s += k * set[q]; out[q] = s / (sum || 1) + 0.5; }
      U.uCabLow.value.needsUpdate = true;
    }
  };
  cab.light = (mat, kind = '') => { enhance(mat, { key: 'cabin' + kind, frag: cabinFrag(kind), uniforms: U }); mat.onBeforeRender = update; return mat; };
  for (const [k, kind] of [['AFL_palette', 'grain'], ['AFL_display', 'glass'], ['AFL_placard', ''], ['AFL_label', '']]) if (mats[k]) cab.light(mats[k], kind);
  // the triangles as they stand now, in the model's own axes; taken here and not in the slices, because buildCockpit (84-cockpit.js) cuts the displays out of them right after this
  top.updateMatrixWorld(true); const list = [], e = p.setFromMatrixPosition(seat.matrixWorld).toArray();
  const name = new Map(Object.entries(mats).map(([k, m]) => [m, k]));
  top.traverse((o) => {
    if (o.isMesh) o.onBeforeShadow = cabinCast;
    const k = o.isMesh ? name.get(o.material) || '' : 'AFL_lens'; if (/lens/.test(k)) return;
    for (let q = o; q && q !== top; q = q.parent) if (CABIN_LOOSE.test(q.name)) return;
    if (k === 'AFL_palette' && CABIN_LINING.has(o.parent.name)) {   // its node stands at the model's origin, not turned
      const g = o.geometry, fix = cabinNormals(Object.fromEntries(Object.entries(g.attributes).map(([n, a]) => [n, { array: a.array, size: a.itemSize }])), g.index.array, e);
      if (fix) { for (const [n, a] of Object.entries(fix.attrs)) g.setAttribute(n, new THREE.BufferAttribute(a.array, a.size)); g.setIndex(new THREE.BufferAttribute(fix.index, 1)); }
    }
    list.push({ kind: k === 'AFL_glass' ? 'glass' : k === 'AFL_display' ? 'screen' : 'wall', a: o.geometry.attributes.position, idx: o.geometry.index.array, m: o.matrixWorld.clone() });
  });
  const work = (function* () {
    const parts = [], at = new THREE.Vector3();
    for (const { kind, a, idx, m } of list) { const pos = new Float32Array(a.count * 3); for (let i = 0; i < a.count; i++) at.fromBufferAttribute(a, i).applyMatrix4(m).toArray(pos, 3 * i); parts.push({ kind, pos, idx }); yield; }
    return { ...yield* cabinSolve(parts, e), lamp: cabinLamp(parts, e) };
  })();
  cab.ready = cabinSlices(work).then((r) => {
    const { lo, h, n, data, low: S, lamp } = solved = r, own = new Uint8Array(2 * S.glow.length); own.set(S.glow, S.glow.length);   // the sun's light off the walls, and behind it along z the displays'
    U.uCabVol.value = tex(data, n); U.uCabLow.value = tex(own, [S.n[0], S.n[1], 2 * S.n[2]]);
    U.uCabLo.value.set(...lo, h); U.uCabN.value.set(...n, 0); U.uCabLowLo.value.set(...S.lo, S.h); U.uCabLowN.value.set(...S.n); U.uCabLampA.value.set(...lamp[0]); U.uCabLampB.value.set(...lamp[1]);
    cab.box = { lo, h, n };
  }).catch((err) => console.warn('cockpit light not made, it stays as it was', err)).then(() => cab);
  cab.shadow = () => (cab.box ? { focus: top.localToWorld(new THREE.Vector3(...cab.box.lo.map((v, k) => v + cab.box.n[k] * cab.box.h / 2))), ...CABIN_SHADOW } : null);
  top.userData.cabin = cab; model.cabin = cab; return model;
}

// The sun's shadow map in the cockpit view. Round the ground under the aircraft, as outside views have it, it holds no part of an aircraft in
// flight, and its bias of 2.8 m lets the light through every roof. So in a cockpit it closes in on that: R m to each side of the cockpit's
// middle, depth m toward the sun and away. A texel is then 1.8 mm at 4096, 3.5 at 2048 and 7 at 1024 (the sun's own half shadow is 9 mm wide a
// metre behind an edge). The biases follow the texel: a point is lifted off its surface by as much as the filter reaches to the side.
const CABIN_SHADOW = { R: 3.6, depth: 45, radius: 1.6 };
// for SkySystem.frame(camera, focus, R, t, ac, close): of the cockpit shown now, null when none is
const cabinShadow = (ac) => { let c = null; ac.group.traverseVisible((o) => { c = c || (o.userData.cabin || null); }); return c && c.shadow(); };
