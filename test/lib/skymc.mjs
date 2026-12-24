// Monte Carlo reference for the sky of src/12-skylut.js (plan P6): photons traced backwards from the eye through the round
// Earth's air (Rayleigh, height 8 km), haze (Henyey–Greenstein phase function) and ozone over a Lambert ground, with the sun's
// unscattered beam added at every collision. Nothing is approximated, so it holds at the horizon and for a low sun too; it shares
// only the coefficients (SKYLUT, hazeShare, hazeSSA, hazeH) with the page, no code. Each colour is one wave length: no spectrum.
//   node test/lib/skymc.mjs      rewrites test/fixtures/sky_reference.json (4 threads, about 8 min)
// test/skylut.test.mjs compares the page's sky with that table, and one entry of the table with a short run.
import fs from 'node:fs';
import os from 'node:os';
import { fileURLToPath } from 'node:url';
import { Worker, isMainThread, parentPort, workerData } from 'node:worker_threads';
import { M } from '../harness.mjs';

const D = Math.PI / 180, LN20 = Math.log(20), { R, top: TOP, hR: HR, oMid: OM, oHalf: OH } = M.SKYLUT;
export const FIXTURE = new URL('../fixtures/sky_reference.json', import.meta.url);
export const coefficients = () => { const { bR, hR, bO, oMid, oHalf, hazeNm, hazeAE, g, gFog, ssaHaze, ssaFog, HHaze, HMist, albedo } = M.SKYLUT; return { bR, hR, bO, oMid, oHalf, hazeNm, hazeAE, g, gFog, ssaHaze, ssaFog, HHaze, HMist, albedo }; };
export function rng(seed) {                          // mulberry32
  let s = seed | 0;
  return () => { s = (s + 0x6D2B79F5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const ozone = (h) => Math.max(0, 1 - Math.abs(h - OM) / OH);

// One colour's air at visibility V: extinction at the ground of the air r and of the haze m, ozone o, albedo of the haze w, asymmetry g
export function medium(V, c, { albedo = M.SKYLUT.albedo[c] } = {}) {
  const k = coefficients(), s = M.hazeShare(V);
  const m = (LN20 / V - k.bR[1]) * (k.hazeNm[c] / 550) ** (-k.hazeAE * s);
  return { r: k.bR[c], m, o: k.bO[c], w: M.hazeSSA(V), g: k.gFog + (k.g - k.gFog) * s, H: M.hazeH(V), albedo };
}
// Metres of ground-level air, ground-level haze and mid-layer ozone from height h (m) out of the atmosphere along a ray whose sine
// of the elevation is mu
export function column(H, h, mu, N = 300) {
  const q = R + h, b = q * mu, end = -b + Math.sqrt(b * b + (R + TOP) ** 2 - q * q), low = Math.max(0, -b), out = [0, 0, 0];
  for (const L of low > 0 ? [-low, end - low] : [end]) for (let k = 0; k < N; k++) {           // both ways from the lowest point
    const s = (k + 0.5) / N, t = low + L * s ** 3, dt = (Math.abs(L) * 3 * s * s) / N, z = Math.sqrt(q * q + t * t + 2 * b * t) - R;
    out[0] += Math.exp(-z / HR) * dt; out[1] += Math.exp(-z / H) * dt; out[2] += ozone(z) * dt;
  }
  return out;
}
// Their logarithms as a table, each entry made when it is first read: a short run touches a few hundred of the 80,000
const NH = 200, NU = 400, COLS = new Map();
const horizon = (h) => -Math.sqrt(Math.max(0, 1 - (R / (R + h)) ** 2));
function entry(H, d, j, i) {
  const a = (j * NU + i) * 3;
  if (d[a] !== d[a]) { const h = TOP * (j / (NH - 1)) ** 3, m = horizon(h); d.set(column(H, h, m + (1 - m) * (i / (NU - 1)) ** 3).map((x) => Math.log(x + 1e-9)), a); }
  return a;
}
const taken = (A, col) => Math.exp(-(A.r * col[0] + A.m * col[1] + A.o * col[2]));
// What is left of the sun's beam at height h, mu the sine of its elevation there; `exact` without the table
export function beam(A, h, mu, exact = false) {
  const m = horizon(h); if (mu < m) return 0;
  if (exact) return taken(A, column(A.H, h, mu, 2000));
  if (!COLS.has(A.H)) COLS.set(A.H, new Float64Array(NH * NU * 3).fill(NaN));
  const d = COLS.get(A.H), y = Math.cbrt(Math.min(1, h / TOP)) * (NH - 1), x = Math.cbrt((mu - m) / (1 - m)) * (NU - 1), j = Math.min(NH - 2, y | 0), i = Math.min(NU - 2, x | 0), fy = y - j, fx = x - i;
  const a = entry(A.H, d, j, i), a1 = entry(A.H, d, j, i + 1), b = entry(A.H, d, j + 1, i), b1 = entry(A.H, d, j + 1, i + 1);
  return taken(A, [0, 1, 2].map((c) => Math.exp((d[a + c] * (1 - fx) + d[a1 + c] * fx) * (1 - fy) + (d[b + c] * (1 - fx) + d[b1 + c] * fx) * fy)));
}
// The unit vector at the angle acos(c) from u, turned by p about it
function turn([x, y, z], c, p) {
  const e = Math.abs(y) < 0.9 ? [0, 1, 0] : [1, 0, 0]; let a = [y * e[2] - z * e[1], z * e[0] - x * e[2], x * e[1] - y * e[0]];
  const l = Math.hypot(...a), s = Math.sqrt(Math.max(0, 1 - c * c)); a = a.map((q) => q / l);
  const b = [y * a[2] - z * a[1], z * a[0] - x * a[2], x * a[1] - y * a[0]], cp = s * Math.cos(p), sp = s * Math.sin(p);
  return [x * c + a[0] * cp + b[0] * sp, y * c + a[1] * cp + b[1] * sp, z * c + a[2] * cp + b[2] * sp];
}
// Radiance (per unit of sunlight outside the atmosphere, 1/sr) seen from height h0 along the unit vector d, y up
export function radiance(A, h0, d, sun, n, rand) {
  const { r, m, o, w, g, H, albedo } = A, g2 = g * g, dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  const pM = (c) => (1 - g2) / (4 * Math.PI * (1 + g2 - 2 * g * c) ** 1.5), pR = (c) => (3 / (16 * Math.PI)) * (1 + c * c);
  const ext = (h) => r * Math.exp(-h / HR) + m * Math.exp(-h / H) + o * ozone(h);
  let sum = 0;
  for (let i = 0; i < n; i++) {
    let p = [0, R + h0, 0], v = d, W = 1;                  // place (from the Earth's centre), direction, weight
    for (;;) {
      // to the next collision (1), the ground (2) or out (0), in stretches with one bound of the extinction each (Woodcock)
      let end = -1, h = 0;
      while (end < 0) {
        const q = Math.hypot(...p), mu = dot(p, v) / q, b = q * mu; h = Math.max(0, q - R);
        if (h >= TOP - 1 && mu > 0) { end = 0; break; }
        const at = (t) => Math.max(0, Math.sqrt(q * q + t * t + 2 * b * t) - R), hit = b * b - (q * q - R * R), ground = mu < 0 && hit >= 0 ? Math.max(0, -b - Math.sqrt(hit)) : Infinity;
        const L = Math.min(ground, Math.max(300, 0.5 * h + 800) / Math.max(0.15, Math.abs(mu))), h1 = at(L);
        const lo = mu < 0 && -b < L ? at(-b) : Math.min(h, h1), hi = Math.max(h, h1), most = r * Math.exp(-lo / HR) + m * Math.exp(-lo / H) + (lo < OM + OH && hi > OM - OH ? o : 0) + 1e-12;
        let t = 0;
        for (;;) { t -= Math.log(1 - rand()) / most; if (t >= L) { t = L; if (L === ground) end = 2; break; } const a = at(t); if (rand() * most < ext(a)) { end = 1; h = a; break; } }
        p = [p[0] + v[0] * t, p[1] + v[1] * t, p[2] + v[2] * t];
      }
      if (!end) break;
      const q = Math.hypot(...p), up = p.map((x) => x / q), sy = dot(up, sun);
      if (end === 2) {                                     // the ground: sunlit, then on in a cosine-weighted direction
        p = up.map((x) => x * R); if (sy > 0) sum += (W * albedo * beam(A, 0, sy) * sy) / Math.PI;
        W *= albedo; if (W < 1e-4) break;
        v = turn(up, Math.sqrt(1 - rand()), 2 * Math.PI * rand()); continue;
      }
      const sR = r * Math.exp(-h / HR), eM = m * Math.exp(-h / H), sc = sR + w * eM, air = sR / sc, c = dot(v, sun);
      W *= sc / (sR + eM + o * ozone(h)); sum += W * (air * pR(c) + (1 - air) * pM(c)) * beam(A, h, sy);
      if (W < 0.02) { if (rand() < 0.5) break; W *= 2; }
      let mu;                                              // the new direction: Rayleigh, by rejection, or Henyey–Greenstein
      if (rand() < air) do mu = 2 * rand() - 1; while (2 * rand() > 1 + mu * mu);
      else { const s = (1 - g2) / (1 - g + 2 * g * rand()); mu = (1 + g2 - s * s) / (2 * g); }
      v = turn(v, mu, 2 * Math.PI * rand());
    }
  }
  return sum / n;
}
// Diffuse irradiance on an up-facing surface at the ground
export function irradiance(A, sun, n, rand) {
  let s = 0;
  for (let i = 0; i < n; i++) s += radiance(A, 0, turn([0, 1, 0], Math.sqrt(1 - rand()), 2 * Math.PI * rand()), sun, 1, rand);
  return (s * Math.PI) / n;
}

// Directions: elevation and azimuth from the sun (degrees); the sun stands in the north (−z)
export const dirOf = (el, az) => [Math.cos(el * D) * Math.sin(az * D), Math.sin(el * D), -Math.cos(el * D) * Math.cos(az * D)];
export const VIEWS = (el) => ({ low0: [1, 0], low45: [1, 45], low90: [1, 90], low180: [1, 180], sunward: [5, 0], side: [5, 90], away: [5, 180], side15: [15, 90], side30: [30, 90], zenith: [89.9, 0], sun0: [el + 0.5, 0], sun10: [el + 10, 0], sun30: [el + 30, 0] });
export const HORIZON = [3, 1, -1.5, -3, -6];             // elevations of the fixture's horizon entries (degrees)
export const horizonDeg = (h) => Math.asin(horizon(h)) / D;

// The entries of the fixture: what is asked, and the photons a value takes; four times as many in dense haze under a low sun, where a
// few photons carry most of the light
const JOBS = [];
for (const V of [40000, 20000, 5000, 3000, 1000, 500, 200]) for (const el of [60, 10, 2.5]) JOBS.push({ kind: 'sky', V, el, n: V <= 1000 && el < 60 ? 160000 : 40000 });
for (const V of [20000, 5000]) JOBS.push({ kind: 'sky', V, el: 0, n: 80000 });
// light scattered in front of a black ground: height, view elevation and azimuth
for (const V of [40000, 20000, 5000]) for (const [h, e, az] of [[300, -2, 90], [300, -10, 180], [1500, -5, 90], [8000, -10, 180]]) JOBS.push({ kind: 'paths', V, el: 60, h, view: [e, az], n: 40000 });
// the horizon as the overview sees it, from 820 m, two views above it and three on the lit ground
for (const V of [20000, 5000]) for (const el of [2.5, 14, 60]) for (const az of [90, 180]) JOBS.push({ kind: 'horizon', V, el, h: 820, az, n: 40000 });
// the haze in front of the ground under a low sun, across its azimuth, toward it and away from it
for (const V of [20000, 5000]) for (const [h, e, az] of [[300, -2, 90], [300, -10, 180], [1500, -5, 90], [820, -8, 0]]) JOBS.push({ kind: 'paths', V, el: 2.5, h, view: [e, az], n: 40000 });
// sun heights that no constant of 12-skylut.js was fitted to: the sky at 18°, the haze toward a sun of 6°
for (const V of [20000, 5000, 1500]) JOBS.push({ kind: 'held', V, el: 18, n: 40000 });
for (const V of [20000, 5000]) for (const [h, e, az] of [[820, -4, 0], [820, -8, 0], [300, -3, 0]]) JOBS.push({ kind: 'paths', V, el: 6, h, view: [e, az], n: 40000 });
// close to the horizon on both sides, as the approach view sees it, from 170 m; and far below it from high up at dusk (from: degrees above it)
for (const V of [40000, 20000]) for (const el of [2.5, -4]) for (const az of [20, 134]) JOBS.push({ kind: 'edge', V, el, h: 170, az, from: [0.5, 0.1, -0.1, -0.5], n: el < 0 ? 1200000 : 320000 });
for (const [V, h] of [[20000, 2000], [20000, 12000], [5000, 2000]]) JOBS.push({ kind: 'edge', V, el: -4, h, az: 10, from: [0.3, -3, -6, -8, -9.5, -12], n: 240000 });
// dusk: views by elevation e
for (const V of [20000, 5000, 2000]) for (const az of [20, 90]) JOBS.push({ kind: 'dusk', V, el: -4.85, az, e: [0.5, 2, 6, 10, 15, 30], n: 480000 });
// and later, away from the sun, where the page adds an analytic dusk to the physics (skyNight)
for (const V of [40000, 20000]) for (const el of [-4.85, -6]) for (const az of [90, 180]) JOBS.push({ kind: 'late', V, el, az, e: [5, 20, 45], n: 480000 });
// se: relative standard error of a value of the entry, by colour (rms over its values, from 16 parts of the photons each)
function run({ kind, n, ...o }, seed) {
  const B = 16, rand = rng(seed), var2 = [[], [], []], sun = dirOf(o.el, 0);
  const rgb = (n, f) => [0, 1, 2].map((c) => {
    const a = Array.from({ length: B }, () => f(c, n / B)), m = a.reduce((x, y) => x + y) / B;
    var2[c].push(a.reduce((x, y) => x + (y / m - 1) ** 2, 0) / (B * (B - 1))); return +m.toPrecision(4);
  });
  const see = (h, e, az, more) => rgb(n, (c, n) => radiance(medium(o.V, c, more), h, dirOf(e, az), sun, n, rand)), out = { ...o };
  if (kind === 'sky' || kind === 'held') { out.E = rgb(2 * n, (c, n) => irradiance(medium(o.V, c), sun, n, rand)); out.L = Object.fromEntries(Object.entries(VIEWS(o.el)).map(([k, [e, az]]) => [k, see(0, e, az)])); }
  else if (kind === 'paths') out.L = see(o.h, ...o.view, { albedo: 0 });
  else if (kind === 'edge') out.L = o.from.map((a) => see(o.h, horizonDeg(o.h) + a, o.az));
  else if (kind === 'dusk' || kind === 'late') out.L = o.e.map((e) => see(2, e, o.az));
  else out.L = HORIZON.map((e) => see(o.h, e, o.az));
  out.se = var2.map((v) => +Math.sqrt(v.reduce((x, y) => x + y) / v.length).toPrecision(2));
  return out;
}
if (!isMainThread && workerData?.skymc) parentPort.on('message', (i) => parentPort.postMessage([i, run(JOBS[i], 5 + i)]));
else if (process.argv[1] && fs.realpathSync(process.argv[1]) === fs.realpathSync(fileURLToPath(import.meta.url))) {
  const out = [], order = JOBS.map((_, i) => i).sort((a, b) => JOBS[a].V - JOBS[b].V);     // the thick fog, which takes longest, first
  await Promise.all(Array.from({ length: Math.min(4, os.availableParallelism()) }, () => new Promise((done, fail) => {
    const w = new Worker(new URL(import.meta.url), { workerData: { skymc: true } }), next = () => (order.length ? w.postMessage(order.shift()) : w.terminate().then(done));
    w.on('error', fail); w.on('message', ([i, r]) => { out[i] = r; console.log(JOBS[i].kind, r.V, r.el); next(); }); next();
  })));
  const list = (kind) => out.filter((_, i) => JOBS[i].kind === kind).map((o) => '    ' + JSON.stringify(o)).join(',\n');
  fs.writeFileSync(FIXTURE, `{\n  "made_by": "node test/lib/skymc.mjs",\n  "unit": "radiance and irradiance per unit of sunlight outside the atmosphere, red green blue; se: relative standard error of a value of the entry, by colour",\n  "coefficients": ${JSON.stringify(coefficients())},\n${['sky', 'held', 'paths', 'horizon', 'edge', 'dusk', 'late'].map((k) => `  "${k}": [\n${list(k)}\n  ]`).join(',\n')}\n}\n`);
}
