// The physical sky, haze and daylight of src/12-skylut.js (plan P6; docs/research/04-weather.md §6.8, §7.1, §7.4): its
// constants against published values, its transmittance against Beer–Lambert, its light against a Monte Carlo reference
// (test/lib/skymc.mjs, test/fixtures/sky_reference.json) and against the analytic sky of 10-atmo.js, which it replaces.
// The sources of every constant are linked in 12-skylut.js. A tolerance with no source is our own (ค่าประมาณ).
// Run: node --test test/skylut.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
import { FIXTURE, HORIZON, VIEWS, beam, coefficients, dirOf, horizonDeg, irradiance, medium, radiance, rng } from './lib/skymc.mjs';

const { SKYLUT: K } = M, D = Math.PI / 180, C = [0, 1, 2], LN20 = Math.log(20), H = 1600;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);
const rel = (a, b, tol, msg) => assert.ok(Math.abs(a / b - 1) <= tol, `${msg}: ${a} vs ${b} (±${100 * tol} %)`);
const appSrc = fs.readFileSync(new URL('../src/90-app.js', import.meta.url), 'utf8');
const VIS = JSON.parse(appSrc.match(/const VIS = (\[[^\]]+\])/)[1]);
const REF = JSON.parse(fs.readFileSync(FIXTURE, 'utf8'));
const AIR = new Map(), air = (V) => { if (!AIR.has(V)) AIR.set(V, M.skyAir(V)); return AIR.get(V); };
const sunAt = (el) => dirOf(el, 0);                                     // the sun in the north; azimuths are from it
const spread = (L) => Math.max(...L) / Math.min(...L);
const scenes = M.WX_SCENES.map((s) => M.sceneState(s.id).visibility_m);

test('constants: Rayleigh optical depth, ozone column, and an absorbing haze that clears toward white fog', () => {
  // Bodhaine et al. 1999, table 3 (standard pressure, 360 ppm CO2): zenith optical depth at 680, 550 and 440 nm. The paper's values are
  // 9–13 % above them: they are 1.24062e-6/λ⁴ (E. Bruneton's number, 12-skylut.js), and an 8 km layer holds the whole column. Tolerance 14 %.
  for (const [c, nm, tau] of [[0, 680, 0.040963], [1, 550, 0.097069], [2, 440, 0.24261]]) {
    rel(K.bR[c], 1.24062e-6 / (nm / 1000) ** 4, 5e-4, `β_R at ${nm} nm`);
    rel(M.skyColumn(0, 1, H)[0] * K.bR[c], tau, 0.14, `τ_R at ${nm} nm`);
  }
  // The tent holds 15 km of its middle's ozone; at 550 nm (3.284e-21 cm², Serdyuchenko et al. 2014, 243 K; 1 DU = 2.6867e16 /cm²)
  // that is 320 DU, inside the 220–500 DU of the ozone layer, 21 % over Bangkok's mean of 264 DU (TMD, 1995–2024)
  const o3 = M.skyColumn(0, 1, H)[2];
  rel(o3, K.oHalf, 0.01, 'ozone column (m)');
  const DU = (o3 * K.bO[1]) / (3.284e-21 * 2.6867e16);
  near(DU, 320, 4, 'ozone (DU)'); rel(DU, 264, 0.25, 'against Bangkok');
  assert.equal(M.skyOzone(25e3), 1); assert.equal(M.skyOzone(10e3), 0); assert.equal(M.skyOzone(40e3), 0);
  assert.equal(M.hazeSSA(500), 1); assert.equal(M.hazeSSA(1000), 1); near(M.hazeSSA(5000), 0.9, 1e-12, 'haze'); near(M.hazeSSA(40000), 0.9, 1e-12, 'haze');
  for (let V = 100; V < 9000; V += 100) assert.ok(M.hazeSSA(V + 100) <= M.hazeSSA(V), `albedo falls with visibility at ${V} m`);
  // the phase functions hold all the light: their mean over the sphere is 1 / 4π, and the haze's mean cosine is g
  for (const [name, f] of [['Rayleigh', M.skyPhaseR], ['haze', (c) => M.skyPhaseM(c, K.g)], ['fog', (c) => M.skyPhaseM(c, K.gFog)], ['smooth part', (c) => M.skySmooth(c, K.g)], ['forward part', (c) => M.skyPeak(c, K.g)], ['wide glow', (c) => M.skyPhaseM(c, M.skyGlowG(K.g, 5))]]) {
    let s = 0; for (let i = 0; i < 20000; i++) s += f(-1 + (i + 0.5) / 10000) * (2 * Math.PI) / 10000;
    near(s, 1, 1e-4, `${name} phase function`);
  }
  for (const g of [K.g, K.gFog]) for (const c of [-1, -0.4, 0, 0.5, 0.9, 1]) near(g * g * M.skyPeak(c, g) + (1 - g * g) * M.skySmooth(c, g), M.skyPhaseM(c, g), 1e-9, `the two parts make the whole, g ${g}, cosine ${c}`);
  { let s = 0; for (let i = 0; i < 20000; i++) { const c = -1 + (i + 0.5) / 10000; s += (c * M.skyPhaseM(c, K.g) * 2 * Math.PI) / 10000; } near(s, K.g, 1e-4, 'mean cosine'); }
  // the glow widens with every scattering, down to a nearly even one
  assert.equal(M.skyGlowG(K.g, 0), K.g); near(M.skyGlowG(K.g, 2.5), K.g ** 2, 1e-12, 'a second scattering at x = 2.5'); assert.equal(M.skyGlowG(K.g, 1e3), 0.1);
  // and is weakest at the horizon and below, whole from the sun up
  assert.deepEqual([-0.1, 0, 0.25, 0.5, 0.8].map((dy) => M.skyGlowLow(dy, 0.5)), [K.lowK, K.lowK, K.lowK / 2, 0, 0]); assert.equal(M.skyGlowLow(0.1, -0.2), 0);
});

test('the haze by colour: fog takes all colours alike, haze more blue than red, as the spectrum of sunlight through it', () => {
  for (const V of [200, 500, 1000]) { assert.equal(M.hazeShare(V), 0); assert.ok(spread(air(V).bMe) < 1 + 1e-12, `fog of ${V} m`); assert.equal(air(V).g, K.gFog); }
  for (const V of [5000, 20000, 40000]) {
    const A = air(V); assert.equal(M.hazeShare(V), 1); near(A.g, K.g, 1e-12, 'g'); near(Math.log(A.bMe[2] / A.bMe[0]) / Math.log(K.hazeNm[0] / K.hazeNm[2]), K.hazeAE, 1e-9, 'Ångström exponent');
  }
  // Bangkok's AERONET site, level 2.0, 2019–2025 (12-skylut.js): exponent 1.29–1.61 (tenth to ninetieth percentile), asymmetry 0.62–0.70
  assert.ok(K.hazeAE > 1.29 && K.hazeAE < 1.61 && K.g > 0.62 && K.g < 0.70);
  // Red to green of sunlight after 1, 2 and 5 air masses of a 20 km day, against its spectrum (a black body of 5,778 K behind
  // Rayleigh air and haze) seen by the CIE 1931 observer (the fits of Wyman, Sloan and Shirley 2013, JCGT 2(2), 1) in linear sRGB
  const lobe = (x, m, a, b) => Math.exp(-0.5 * ((x - m) * (x < m ? a : b)) ** 2), A = air(20000);
  const rg = (am) => {
    let R = 0, G = 0;
    for (let l = 380; l <= 780; l += 2) {
      const S = (Math.exp(-am * (1.24062e-6 / (l / 1000) ** 4 * K.hR + A.bMe[1] * A.H * (l / 550) ** -K.hazeAE))) / (l ** 5 * (Math.exp(1.4388e7 / (l * 5778)) - 1));
      const X = 0.362 * lobe(l, 442, 0.0624, 0.0374) + 1.056 * lobe(l, 599.8, 0.0264, 0.0323) - 0.065 * lobe(l, 501.1, 0.049, 0.0382), Y = 0.821 * lobe(l, 568.8, 0.0213, 0.0247) + 0.286 * lobe(l, 530.9, 0.0613, 0.0322), Z = 1.217 * lobe(l, 437, 0.0845, 0.0278) + 0.681 * lobe(l, 459, 0.0385, 0.0725);
      R += S * (3.2406 * X - 1.5372 * Y - 0.4986 * Z); G += S * (-0.9689 * X + 1.8758 * Y + 0.0415 * Z);
    }
    return R / G;
  };
  for (const am of [1, 2, 5]) rel(Math.exp(-am * ((A.bR[0] - A.bR[1]) * K.hR + (A.bMe[0] - A.bMe[1]) * A.H)), rg(am) / rg(0), 0.025, `red to green after ${am} air masses`);
  // the height of the haze falls with the visibility, in steps of 100 m
  let was = 0; for (let V = 200; V <= 40000; V += 100) { const h = M.hazeH(V); assert.ok(h >= was && h % 100 === 0 && h >= 700 && h <= 1600, `V ${V}: ${h}`); was = h; }
  assert.deepEqual([500, 2000, 4000, 5000, 6000, 8000, 20000].map(M.hazeH), [700, 700, 900, 1200, 1400, 1600, 1600]);
});

test('the total green extinction at the ground is ln20 / V, for every step of VIS and every scene', () => {
  assert.ok(VIS.length >= 7 && scenes.length >= 4);
  for (const V of [...VIS, ...scenes, 50, 136000]) {
    const A = air(V);
    rel(A.bR[1] + A.bMe[1], LN20 / V, 1e-12, `V ${V} m`); assert.equal(A.H, M.hazeH(V), 'its height');
    for (const c of C) { near(A.bMs[c], A.bMe[c] * M.hazeSSA(V), 1e-15, 'scattering'); near(A.bMi[c] + A.f * A.bMs[c], A.bMs[c], 1e-15, 'share to all sides'); near(A.bMt[c] + A.f * A.bMs[c], A.bMe[c], 1e-15, 'extinction of diffuse light'); }
    assert.ok(A.bMe[0] <= A.bMe[1] && A.bMe[1] <= A.bMe[2]);
    // so the haze in front of an object at the visibility leaves 5 % of it, in green, on a level path at the ground
    near(M.skyPathT(A, 0, [V, 0, 0])[1], 0.05, 1e-9, `green left at ${V} m`);
    const T = M.skyPathT(A, 0, [0, 0, V]); assert.ok(T[0] >= 0.05 && T[2] <= 0.05, 'more blue is taken than red');
    if (V <= 40e3) assert.ok(M.lum(T) > 0.0499 && M.lum(T) < 0.061 && T[0] < 0.102, `luminance and red left at ${V} m: ${M.lum(T)}, ${T}`);
  }
  rel(M.skyAir(300e3).bMe[1], K.bMmin, 1e-12, 'never clearer than the paper\'s haze');
  near(M.skyPathT(air(5000), 300, [5700, -300, 0])[1], Math.exp(-M.hazeDepth(air(5000).bMe[1], 300, [5700, -300, 0], air(5000).H) - M.hazeDepth(K.bR[1], 300, [5700, -300, 0], 8000)), 1e-12, 'slanting');
});

test('geometry on the round Earth: heights, ends of rays, and the table coordinates there and back', () => {
  const R = K.R;
  for (const h of [0, 2, 300, 8000, 60000]) for (const mu of [-1, -0.3, -0.05, 0, 0.002, 0.3, 1]) {
    const top = M.skyTopDist(h, mu), gd = M.skyGroundDist(h, mu), alt = (t) => Math.hypot((R + h) * mu + t, (R + h) * Math.sqrt(1 - mu * mu)) - R;
    near(alt(top), K.top, 1e-3, `the top from ${h} m, mu ${mu}`);
    if (gd >= 0) near(alt(gd), 0, 1e-3, 'the ground');
    if (h > 0) assert.equal(gd >= 0, mu <= M.skyHorizonMu(h), 'the ground is hit below the horizon only');
    for (const t of [0, 1000, 50000]) near(M.skyAlt(h, mu, t), Math.max(0, alt(t)), 1e-3, `height after ${t} m`);
  }
  for (let i = 0; i <= 20; i++) {
    const u = i / 20;
    near(M.skyColU(500, M.skyColMu(500, u)), u, 1e-9, 'column u'); near(M.skyColV(M.skyColAlt(u)), u, 1e-9, 'column v');
    near(M.skyPsiU(M.skyPsiSunY(u)), u, 1e-9, 'Ψ u'); near(M.skyPsiV(M.skyPsiAlt(u)), u, 1e-9, 'Ψ v');
    for (const h of [2, 300, 10000]) for (const v of [0, 0.2, 0.49, 0.51, 0.8, 1]) {
      const [dy, ca] = M.skyViewDir(h, u, v), q = M.skyViewUV(h, dy, ca);
      near(q[0], u, 1e-7, 'sky-view u'); near(q[1], v, 1e-7, 'sky-view v');
      assert.equal(dy > M.skyHorizonMu(h), v > 0.5, 'above the horizon');
    }
  }
});

test('transmittance to the sun: Beer–Lambert with the air mass of each layer, and of Kasten and Young 1989 for the air', () => {
  const ky = (z) => 1 / (Math.cos(z * D) + 0.50572 * (96.07995 - z) ** -1.6364);        // Appl. Opt. 28, 4735, https://doi.org/10.1364/AO.28.004735
  // The mass of a layer that thins as exp(−h / Hs) on a round Earth: Chapman's function, √(πX/2) · exp(x²) · erfc(x), X = R / Hs,
  // x = √(X/2) · cos z, here ∫₀^∞ exp(−t² − 2xt) dt; the ozone a thin shell at its middle
  const chapman = (z, Hs) => { const X = K.R / Hs, x = Math.sqrt(X / 2) * Math.cos(z * D); let s = 0; for (let i = 0; i < 40000; i++) { const t = (i + 0.5) / 5000; s += Math.exp(-t * t - 2 * x * t) / 5000; } return Math.sqrt(2 * X) * s; };
  const shell = (z) => 1 / Math.sqrt(1 - (Math.sin(z * D) * K.R / (K.R + K.oMid)) ** 2);
  for (const [z, tol] of [[0, 0.006], [60, 0.006], [85, 0.012]]) for (const V of [40000, 20000, 5000]) {
    const A = air(V), mu = Math.cos(z * D), T = M.skyBeer(A, A.bMe, M.skyFetch(A.col, M.skyColU(0, mu), M.skyColV(0), [0, 0, 0]), [0, 0, 0]);
    for (const c of C) rel(-Math.log(T[c]), A.bR[c] * K.hR * chapman(z, K.hR) + A.bMe[c] * A.H * chapman(z, A.H) + A.bO[c] * K.oHalf * shell(z), tol, `zenith distance ${z}°, V ${V}, channel ${c}`);
    rel(M.skyColumn(0, mu, H)[0] / K.hR, ky(z), 0.02, `air mass at ${z}°`);
  }
  // the sun near the horizon against the beam of the reference (its own code and table), where the haze is all: red, green and blue
  for (const [V, el] of [[40000, 2.5], [20000, 3.9], [20000, 2.5], [5000, 10], [5000, 3.9]]) {
    const A = air(V), y = Math.sin(el * D), k = M.skyScale(A, y), T = M.skySunLight(A, y);
    for (const c of C) rel(Math.log(T[c] / k[c]), Math.log(beam(medium(V, c), 0, y, true)), 0.004, `optical depth toward the sun at ${el}°, V ${V}, channel ${c}`);
  }
  // so a sun of 2.5° in a 20 km day is deep orange: over four times as much red as green, and twice as much of it as in grey haze
  { const y = Math.sin(2.5 * D), A = air(20000), T = M.skySunLight(A, y).map((x, c) => x / M.skyScale(A, y)[c]); assert.ok(T[0] > 4 * T[1] && T[1] > 20 * T[2], `${T}`); }
  // the table against the integral, and the integral against a finer one
  for (const [h, el] of [[0, 90], [0, 5], [0, 0.5], [300, 1], [1000, 30], [8000, 3], [8000, -1.5]]) {
    const mu = Math.sin(el * D), a = M.skyColumn(h, mu, H, 400), b = M.skyFetch(M.skyColumns(H), M.skyColU(h, mu), M.skyColV(h), [0, 0, 0]), A = air(20000);
    for (const c of C) near(M.skyBeer(A, A.bMe, b, [0, 0, 0])[c], M.skyBeer(A, A.bMe, a, [0, 0, 0])[c], 0.003, `table at ${h} m, ${el}°`);
  }
});

test('multiple scattering Ψ: finite, never negative, 0 with the sun far down, near the paper\'s eq. 9–10 in thin air', () => {
  for (const V of [50, 200, ...VIS, ...scenes]) {
    const { d } = air(V).psi;
    assert.ok(d.every((x) => Number.isFinite(x) && x >= 0), `V ${V}`);
  }
  assert.ok(M.skyPsi(air(20000), 0, Math.sin(-14.5 * D), [0, 0, 0]).every((x) => x < 1e-7));
  assert.equal(M.skyPsi(air(20000), 0, 0.5, [0, 0, 0, 0]).length, 4);
  // The paper's scalar form L_2nd / (1 − f_ms): f_ms is the row sum of the matrix, L_2nd its product with the beam's light. In air
  // with no haze to speak of and the sun at 60°, both agree within 12 % at every height below 8 km.
  const A = M.skyAir(136e3), N = K.psiH, { F, F1, G, Tg } = M.skyPsiMatrix(A), y = Math.sin(60 * D);
  const S = Array.from({ length: N }, (_, j) => { const h = M.skyPsiAlt(j / (N - 1)); return M.skyBeer(A, M.skyMixB(A, M.skyLost(A, y)), M.skyColumn(h, y, H), [0, 0, 0]).map((x) => x / (4 * Math.PI)); });
  for (let i = 0; i < N && M.skyPsiAlt(i / (N - 1)) < 8000; i++) for (const c of C) {
    let L = (Tg[c * N + i] * K.albedo[c] * 4 * y) * S[0][c], f = 0;
    for (let j = 0; j < N; j++) { const q = F[(c * N + i) * N + j]; L += (q + F1[(c * N + i) * N + j] * y) * S[j][c]; f += q; }
    assert.ok(f > 0 && f < 1 && G[c * N] > 0, 'a share of the light');
    rel(M.skyPsi(A, M.skyPsiAlt(i / (N - 1)), y, [0, 0, 0])[c], L / (1 - f), 0.12, `level ${i}, channel ${c}`);
  }
});

test('the reference: made with the coefficients in use, and a short run of it repeats an entry', () => {
  assert.deepEqual(REF.coefficients, coefficients(), 'coefficients changed: run node test/lib/skymc.mjs');
  const r = REF.sky.find((s) => s.V === 5000 && s.el === 60), rand = rng(11), sun = sunAt(60);
  rel(irradiance(medium(5000, 1), sun, 20000, rand), r.E[1], 0.04, 'irradiance at 5 km');
  rel(radiance(medium(5000, 1), 0, dirOf(...VIEWS(60).side30), sun, 20000, rand), r.L.side30[1], 0.06, 'a direction at 5 km');
});

test('the sky against the Monte Carlo reference: 40 km to 200 m, the sun from 60° to the horizon, thirteen directions and the irradiance', (t) => {
  // rms of ln(ours / reference), sun at 60° and 10°, then at 2.5° (and 0°); the worst direction; the irradiance. Measured + 5 to 15 %,
  // our own regression pins. The worst: red toward a sun of 2.5° in 3 and 1 km, two thirds of the reference; the sides of a fog of 1 km and
  // 500 m, 1.4 to 1.5 times too bright; overhead in 200 m three quarters, and the light on the ground. The reference has an error of its own
  // (se in the fixture): under 2.5 % for a value, but in 1 km and less under a low sun up to 4 % in red.
  const PIN = { 40000: [0.043, 0.085, 1.32, 1.06], 20000: [0.053, 0.072, 1.25, 1.035], 5000: [0.087, 0.086, 1.3, 1.1], 3000: [0.112, 0.175, 1.6, 1.1], 1000: [0.195, 0.185, 1.65, 1.14], 500: [0.175, 0.15, 1.5, 1.2], 200: [0.175, 0.185, 1.5, 1.36] }, by = {};
  for (const r of REF.sky) r.se.forEach((x, c) => assert.ok(x < (r.V <= 1000 && !c ? 0.045 : 0.026), `error of the reference, V ${r.V}, sun ${r.el}°, colour ${c}: ${x}`));
  for (const r of REF.sky) {
    const A = air(r.V), sun = sunAt(r.el), out = ((by[r.V] ??= [[], []])[r.el < 5 ? 1 : 0]);
    const cmp = (L, ref, tol, msg) => C.forEach((c) => { const x = Math.log(L[c] / ref[c]); out.push(x); assert.ok(Math.abs(x) < Math.log(tol), `${msg}: ${L[c]} vs ${ref[c]}`); });
    cmp(M.skyAmbient(A, sun, 12, 12, 30).E, r.E, PIN[r.V][3], `irradiance, V ${r.V}, sun ${r.el}°`);
    for (const [name, [e, az]] of Object.entries(VIEWS(r.el))) cmp(M.skyRadiance(A, 0, dirOf(e, az), sun), r.L[name], PIN[r.V][2], `${name}, V ${r.V}, sun ${r.el}°`);
  }
  for (const [V, two] of Object.entries(by)) two.forEach((a, i) => {
    const rms = Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length), worst = Math.exp(Math.max(...a.map(Math.abs)));
    t.diagnostic(`V ${V} m, ${i ? 'low' : 'high'} sun: rms ${rms.toFixed(3)} in ln radiance, worst ${worst.toFixed(2)}`);
    assert.ok(rms < PIN[V][i], `V ${V}, ${i ? 'low' : 'high'} sun: rms ${rms}`);
  });
});

test('a sun height the constants were not fitted to: 18°, from 20 km to 1.5 km', (t) => {
  // rms of ln(ours / reference), the worst direction, the irradiance; measured + about 15 %
  const PIN = { 20000: [0.05, 1.15, 1.045], 5000: [0.096, 1.32, 1.05], 1500: [0.18, 1.5, 1.055] };
  for (const r of REF.held) {
    const A = air(r.V), sun = sunAt(r.el), [rms, worst, light] = PIN[r.V], off = (L, ref) => C.map((c) => Math.abs(Math.log(L[c] / ref[c])));
    const a = Object.entries(VIEWS(r.el)).map(([name, [e, az]]) => [name, off(M.skyRadiance(A, 0, dirOf(e, az), sun), r.L[name])]), all = a.flatMap(([, x]) => x), q = Math.sqrt(all.reduce((s, x) => s + x * x, 0) / all.length);
    const E = off(M.skyAmbient(A, sun, 12, 12, 30).E, r.E);
    t.diagnostic(`V ${r.V} m: rms ${q.toFixed(3)}, worst ${a.map(([n, x]) => [n, Math.exp(Math.max(...x))]).sort((x, y) => y[1] - x[1]).slice(0, 3).map(([n, x]) => `${n} ${x.toFixed(2)}`).join(', ')}, irradiance ${Math.exp(Math.max(...E)).toFixed(3)}`);
    assert.ok(q < rms && Math.exp(Math.max(...all)) < worst && Math.exp(Math.max(...E)) < light, `V ${r.V}: rms ${q}, worst ${Math.exp(Math.max(...all))}, irradiance ${Math.exp(Math.max(...E))}`);
  }
});

test('the haze in front of objects: long and short slanting paths against the reference, over a black ground', (t) => {
  // as skyFog draws it: the colour of the near haze going over to that of the sky view behind, times what the haze takes away
  const was = K.albedo, dark = {}, by = {}; K.albedo = [0, 0, 0];
  try { for (const p of REF.paths) dark[p.V] ??= M.skyAir(p.V); } finally { K.albedo = was; }
  for (const p of REF.paths) {
    const A = dark[p.V], d = dirOf(...p.view), sun = sunAt(p.el), s = M.skyGroundDist(p.h, d[1]), T = M.skyPathT(A, p.h, d.map((x) => x * s)), L = M.skyFogColor(A, p.h, d, sun, s, M.skyLook(A, p.h, d, sun).L);
    const [lo, hi] = p.el > 30 ? [0.9, 1.18] : p.el > 5 ? [0.84, 1.17] : [0.78, 1.14];
    for (const c of C) { const q = (L[c] * (1 - T[c])) / p.L[c]; (by[p.el] ??= []).push(q); assert.ok(q > lo && q < hi, `path of ${Math.round(s)} m, V ${p.V}, sun ${p.el}°, view ${p.view}, channel ${c}: ${q} of the reference`); }
  }
  for (const [el, a] of Object.entries(by)) t.diagnostic(`sun ${el}°: ${Math.min(...a).toFixed(2)} to ${Math.max(...a).toFixed(2)} of the reference`);
});

test('the horizon from 820 m: the sky-view table on both sides of it against the reference', (t) => {
  let worst = 1;
  for (const r of REF.horizon) {
    const A = air(r.V), sun = sunAt(r.el), { scale, ground } = M.skyLights(A, sun);
    const ours = HORIZON.map((e) => { const [x, y, z, a] = M.skyViewTexel(A, r.h, dirOf(e, r.az), sun); return [x, y, z].map((v, c) => (v * a) / scale[c] + (1 - a) * ground[c]); });
    const ref = r.L, lum = (L) => M.lum(L), msg = `V ${r.V}, sun ${r.el}°, azimuth ${r.az}°`;
    HORIZON.forEach((e, i) => { const q = lum(ours[i]) / lum(ref[i]); worst = Math.max(worst, q, 1 / q); assert.ok(q > 0.9 && q < 1.1, `${msg}, view ${e}°: ${q}`); });
    // from 1° above to 1.5° and 3° below the light falls as in the reference (before each part of the haze closed with its own
    // transmittance, it fell twice as far: a dark band under the horizon)
    for (const i of [2, 3]) rel(lum(ours[i]) / lum(ours[1]), lum(ref[i]) / lum(ref[1]), 0.12, `${msg}, ${HORIZON[i]}° against 1°`);
  }
  t.diagnostic(`worst ratio to the reference ${worst.toFixed(2)}`);
  // What stays under a low sun is real: the haze over the horizon is darker than the sky higher up, in the reference too, since
  // the light has to come down through it. Ours is not darker than that.
  for (const V of [20000, 5000]) { const r = REF.sky.find((x) => x.V === V && x.el === 2.5), f = (n) => M.lum(M.skyRadiance(air(V), 0, dirOf(...VIEWS(2.5)[n]), sunAt(2.5))); assert.ok(M.lum(r.L.low90) < 0.75 * M.lum(r.L.side15)); rel(f('low90') / f('side15'), M.lum(r.L.low90) / M.lum(r.L.side15), 0.12, `1° against 15° at the side, V ${V}`); }
});

// luminance of the sky-view table (rel) along dirOf(e, az), the ground behind the haze included
const seen = (V, h, e, az, el) => { const A = air(V), sun = sunAt(el), { scale, ground } = M.skyLights(A, sun), [x, y, z, a] = M.skyViewTexel(A, h, dirOf(e, az), sun); return M.lum([x, y, z].map((v, c) => (v * a) / scale[c] + (1 - a) * ground[c])); };
const rms = (a) => Math.sqrt(a.reduce((s, x) => s + x * x, 0) / a.length);

test('no line at the horizon under a low sun: half a degree and a tenth of one above and below it, from 170 m, as in the reference', (t) => {
  // With the haze only as far as the ground in skyUp the light fell at the horizon by 2 to 25 % in 20 km and to 44 % in 40 km, up to 1.7
  // times as far as in the reference: a dark line across the approach view.
  const off = [];
  for (const r of REF.edge.filter((x) => x.h === 170)) {
    const ours = r.from.map((a) => seen(r.V, r.h, horizonDeg(r.h) + a, r.az, r.el)), ref = r.L.map((L) => M.lum(L)), msg = `V ${r.V}, sun ${r.el}°, azimuth ${r.az}°`;
    off.push(...ours.map((x, i) => Math.log(x / ref[i])));
    t.diagnostic(`${msg}: below / above the horizon ${(ours[2] / ours[1]).toFixed(3)}, reference ${(ref[2] / ref[1]).toFixed(3)} (its error ${Math.max(...r.se)})`);
    rel(ours[2] / ours[1], ref[2] / ref[1], 0.07, `${msg}: the step`); rel(ours[3] / ours[0], ref[3] / ref[0], 0.15, `${msg}: half a degree below against above`);
  }
  t.diagnostic(`rms ${rms(off).toFixed(3)} in ln luminance`); assert.ok(rms(off) < 0.09 && Math.max(...off.map(Math.abs)) < Math.log(1.2), `${rms(off)}, ${off}`);
  // close to it on both sides, at every sun and all round: from 10 km down the haze hides it
  for (const [V, tol] of [[40000, 0.13], [20000, 0.02], [10000, 0.01], [5000, 0.01]]) for (const el of [60, 10, 2.5, 0, -4]) for (const az of [0, 20, 90, 134, 180]) {
    const e = horizonDeg(170), q = seen(V, 170, e - 0.02, az, el) / seen(V, 170, e + 0.02, az, el); assert.ok(q > 1 - tol && q < 1.01, `V ${V}, sun ${el}°, azimuth ${az}°: ${q}`);
  }
});

test('dusk, sun at −4.85°: the sky near the ground against the reference, and no dark foot under a bright belt in dense haze', (t) => {
  // the belt: without the dusk part of skyUp the sky 10° up was 1.6 times as far above that at 2° in 2 km as in the reference, 1.3 times in 5 km
  const PIN = { 20000: 0.21, 5000: 0.16, 2000: 0.17 };
  for (const V of [20000, 5000, 2000]) {
    const off = [];
    for (const r of REF.dusk.filter((x) => x.V === V)) {
      const ours = r.e.map((e) => M.lum(M.skyRadiance(air(V), 2, dirOf(e, r.az), sunAt(r.el)))), ref = r.L.map((L) => M.lum(L)); off.push(...ours.map((x, i) => Math.log(x / ref[i])));
      const k = [r.e.indexOf(10), r.e.indexOf(2)], q = [ours, ref].map((L) => L[k[0]] / L[k[1]]);
      t.diagnostic(`V ${V}, azimuth ${r.az}°: ${ours.map((x, i) => (x / ref[i]).toFixed(2)).join(' ')} of the reference at ${r.e.join(', ')}°; 10° against 2° ${q.map((x) => x.toFixed(2)).join(', reference ')} (its error ${Math.max(...r.se)})`);
      if (V <= 5000) rel(q[0], q[1], 0.16, `V ${V}, azimuth ${r.az}°: 10° against 2°`);
    }
    t.diagnostic(`V ${V}: rms ${rms(off).toFixed(3)}`); assert.ok(rms(off) < PIN[V], `V ${V}: ${rms(off)}`);
  }
});

test('dusk away from the sun, at −4.85° and −6°: the physics with the analytic dusk of skyNight against the reference', (t) => {
  // The physics alone has 0.8 to 0.6 of the reference opposite the sun at −4.85° and half of it at −6°. With an analytic dusk that came in
  // from −4.5° on the page had 0.69 and 0.78 at −4.85° in 40 km, and a bright band along the horizon opposite the sun that is not there.
  for (const r of REF.late) {
    const A = air(r.V), sun = sunAt(r.el), k = M.skyScale(A, sun[1]), q = r.e.map((e, i) => M.lum(M.skyPage(A, 2, dirOf(e, r.az), sun)) / M.lum(r.L[i].map((x, c) => x * k[c] + [0.0016, 0.0024, 0.0048][c])));
    t.diagnostic(`V ${r.V}, sun ${r.el}°, azimuth ${r.az}°: ${q.map((x) => x.toFixed(2)).join(' ')} of the reference at ${r.e.join(', ')}° (its error ${Math.max(...r.se)})`);
    // a day that fades a little later than it should is seen by nobody, a sky that is too dark now and lightens again is
    for (const x of q) assert.ok(x > 0.8 && x < (r.el < -5 ? 1.6 : 1.25), `V ${r.V}, sun ${r.el}°, azimuth ${r.az}°: ${q}`);
  }
});

// lightness on the screen, L* (CIE 1976) of page radiance L under the exposure x: the soft shoulder of the sky, then ACESFilmicToneMapping of three.js
const shoulder = (y) => (y > 0.5 ? 0.5 + 0.3 * Math.log(1 + (y - 0.5) / 0.3) : y);
const lstar = (L, x) => {
  const m = Math.max(...L) * x, k = (shoulder(m) / m) * (x / 0.6), mul = (A, v) => A.map((r) => r[0] * v[0] + r[1] * v[1] + r[2] * v[2]);
  const f = mul([[0.59719, 0.35458, 0.04823], [0.076, 0.90834, 0.01566], [0.0284, 0.13383, 0.83777]], L.map((c) => c * k)).map((v) => (v * (v + 0.0245786) - 0.000090537) / (v * (0.983729 * v + 0.432951) + 0.238081));
  const Y = M.lum(mul([[1.60475, -0.53108, -0.07367], [-0.10208, 1.10813, -0.00605], [-0.00327, -0.07276, 1.07602]], f).map((c) => Math.min(1, Math.max(0, c)))); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y;
};
const exposureOf = (L, el) => Math.min(7, Math.max(0.3, 0.5 * (15 / Math.max(M.lum(L.ambUp) + M.lum(L.sunCol) * Math.max(Math.sin(el * D), 0), 1e-5)) ** 0.36));

test('dusk on the screen: no part of the sky grows darker and then lighter again as the sun goes down', (t) => {
  // opposite the sun the sky 5° up was darkest at −5.5° and 7 L* (20 km) to 15 L* (40 km) lighter at −8°, ten minutes later. Over the
  // set sun in very clear air the glow gains a little against an exposure that opens (83 to 87 L*)
  assert.match(LUT_SRC, /SKY_KNEE = 0\.5, SKY_SOFT = 0\.3;/);
  for (const V of [40000, 20000, 10000, 5000]) for (const [e, az, most] of [[5, 180, 1.5], [20, 180, 1.5], [45, 180, 1.5], [5, 90, 1.5], [20, 90, 1.5], [80, 0, 1.5], [20, 0, 1.5], [5, 0, V > 20000 ? 5 : 1.5]]) {
    let low = Infinity, rise = 0;
    for (let el = 0; el >= -16; el -= 0.5) { const A = air(V), L = M.skyLights(A, sunAt(el)), l = lstar(M.skyPage(A, 2, dirOf(e, az), sunAt(el)), exposureOf(L, el)); low = Math.min(low, l); rise = Math.max(rise, l - low); }
    if (rise > 0.5) t.diagnostic(`V ${V}, view ${e}°/${az}°: ${rise.toFixed(1)} L* lighter again`);
    assert.ok(rise < most, `V ${V}, view ${e}°/${az}°: ${rise} L* lighter again`);
  }
});

test('dusk from high up: the haze far below the horizon against the reference, with no edge in it', (t) => {
  // with the second ray of skyLook 10° above the view itself, an edge of 38 % stood where that ray met the horizon, 10° below it from 12 km
  // over 5 km haze (the last one) the share of skyUp goes by the thin haze at the eye: with that at the ground the first two are 1.5 and 1.35
  for (const r of REF.edge.filter((x) => x.h > 1000)) {
    const e = r.from.map((a) => horizonDeg(r.h) + a), q = e.map((x, i) => seen(r.V, r.h, x, r.az, r.el) / M.lum(r.L[i]));
    t.diagnostic(`from ${r.h} m: ${q.map((x) => x.toFixed(2)).join(' ')} of the reference at ${r.from.join(', ')}° from the horizon`);
    assert.ok(rms(q.map(Math.log)) < 0.21, `from ${r.h} m: ${q}`);
    let was = null; for (let a = -0.25; a > -30; a -= 0.25) { const x = seen(r.V, r.h, horizonDeg(r.h) + a, r.az, r.el); if (was) assert.ok(Math.abs(Math.log(x / was)) < 0.065, `from ${r.h} m, ${a}°: ${was} to ${x}`); was = x; }
  }
});

test('colours: blue zenith at noon, red to orange toward a setting sun, a darker zenith at −6° than at 0°', () => {
  const page = (V, d, el) => M.skyPage(air(V), 2, d, sunAt(el)), up = [0, 1, 0];
  const noon = page(40000, dirOf(60, 180), 85);
  assert.ok(noon[2] > 1.4 * noon[1] && noon[1] > 1.3 * noon[0], `noon: ${noon}`);
  for (const V of [40000, 20000]) { const z = page(V, up, 60); assert.ok(z[2] > z[1] && z[1] > z[0], `zenith at V ${V}: ${z}`); }
  for (const el of [0, 1, 3]) { const s = page(40000, dirOf(el + 1, 0), el); assert.ok(s[0] > 1.3 * s[1] && s[1] > 1.3 * s[2], `toward the sun at ${el}°: ${s}`); }
  // dusk is blue, not purple: ozone takes the red (with the paper's red, 0.650e-6, red is above green here)
  for (const V of [40000, 20000]) for (const el of [0, -2, -4]) { const E = M.skyIrradiance(air(V), sunAt(el)); assert.ok(E[0] < E[1] && E[1] < E[2], `light at ${el}°, V ${V}: ${E}`); }
  for (const V of [40000, 20000, 5000, 500]) {
    const z0 = page(V, up, 0), z6 = page(V, up, -6), z12 = page(V, up, -12), z18 = page(V, up, -18);
    for (const c of C) assert.ok(z0[c] > z6[c] && z6[c] > z12[c] && z12[c] > z18[c], `zenith at 0, −6, −12, −18°, V ${V}: ${z0[c]} ${z6[c]} ${z12[c]} ${z18[c]}`);
  }
});

test('fog of 500 m is white-grey: every horizon direction and the light under it nearly without colour', () => {
  // The droplets take no colour out, but the air above them scatters blue away on the way of the sun: the reference itself has 1.07
  // and 1.16 between the colours of the light on the ground and 1.11 to 1.20 along the horizon with the sun at 60° and 10°, and toward
  // a sun of 30° 1.19 (100,000 photons)
  const ref = REF.sky.filter((r) => r.V === 500 && r.el >= 10), refE = Math.max(...ref.map((r) => spread(r.E)));
  const round = (V, el) => [0, 45, 90, 135, 180].map((az) => M.skyPage(air(V), 2, dirOf(2, az), sunAt(el)));
  for (const el of [30, 60, 85]) {
    const { ambUp, sunCol, scale } = M.skyLights(air(500), sunAt(el)), near = [0, 90, 180].map((az) => M.skyFogColor(air(500), 2, dirOf(0, az), sunAt(el), 200).map((x, c) => x * scale[c]));
    assert.ok(spread(ambUp) < refE, `irradiance at ${el}°: ${ambUp}, reference ${refE}`);
    for (const h of [...round(500, el), ...near]) assert.ok(spread(h) < 1.19, `horizon, or haze over 200 m, at ${el}°: ${h}`);
    assert.ok(M.lum(sunCol) * Math.sin(el * D) < (el > 45 ? 0.02 : 5e-4) * M.lum(ambUp), 'next to no direct sun: a shadow is under 2 % darker');
  }
  // All round the compass a fog of 200 m is even. One of 500 m, a layer of 700 m, still shows where the sun is: twice as bright on
  // its side in the reference with the sun at 60°; ours no more than that, and even with the sun overhead
  const uneven = (V, el) => spread(round(V, el).map(M.lum));
  const refU = (V, el) => { const { L } = REF.sky.find((r) => r.V === V && r.el === el); return spread(['low0', 'low45', 'low90', 'low180'].map((n) => M.lum(L[n]))); };
  assert.ok(uneven(500, 85) < 1.1); for (const el of [60, 10]) { assert.ok(uneven(200, el) < 1.2, `200 m, ${el}°`); assert.ok(uneven(500, el) < refU(500, el), `500 m, ${el}°: ${uneven(500, el)}, reference ${refU(500, el)}`); }
});

test('irradiance of the sky: positive, falling with the sun; direct sunlight as well, to nothing below the horizon', () => {
  for (const V of [40000, 20000, 10000, 5000, 1500, 500, 200]) {
    let E = null, S = null, G = null, low = Infinity;
    for (const el of [85, 60, 45, 30, 20, 10, 5, 3, 1, 0, -1, -2, -3, -4, -5, -5.5, -6, -6.5, -7, -7.5, -8, -9, -10, -12, -14, -16, -18]) {     // no dip where skyNight takes over
      const y = Math.sin(el * D), e = M.lum(M.skyIrradiance(air(V), sunAt(el))), day = M.skyDay(air(V), y), s = M.lum(day.T), all = e + M.lum(M.skySunLight(air(V), y)) * Math.max(y, 0);
      assert.ok(e > 0 && s >= 0, `V ${V}, ${el}°`);
      // the sky's own light falls; on the page the light on the ground does (skyDay lifts it under a low sun, in clear air by up to a tenth more than the sky fades)
      if (E && el < 45) assert.ok(M.lum(day.E) < E, `sky at V ${V}, ${el}°: ${M.lum(day.E)} after ${E}`);
      if (G !== null) assert.ok(all < G, `light on the ground at V ${V}, ${el}°: ${all} after ${G}`);
      if (el < 45) assert.ok(e < 1.12 * low, `sky on the page at V ${V}, ${el}°: ${e} after ${low}`);
      if (S !== null) assert.ok(s <= S, `sun at V ${V}, ${el}°`);
      E = M.lum(day.E); S = s; G = all; low = Math.min(low, e);
    }
    assert.equal(M.lum(M.skySunLight(air(V), Math.sin(-1 * D))), 0);
    // through dusk no part of the sky lights up again by more than a tenth
    for (const [e, az] of [[0.3, 0], [5, 0], [15, 0], [0.3, 90], [30, 90], [90, 0]]) {
      let low = Infinity;
      for (let el = 0; el >= -18; el -= 0.5) { const l = M.lum(M.skyPage(air(V), 2, dirOf(e, az), sunAt(el))); assert.ok(l < 1.1 * low, `V ${V}, view ${e}°/${az}°, sun ${el}°: ${l} after ${low}`); low = Math.min(low, l); }
    }
  }
});

test('no NaN and nothing negative: sun −90° to 90°, visibility 50 m to 40 km, any view', () => {
  const ok = (a, msg) => assert.ok(a.every((x) => Number.isFinite(x) && x >= 0), `${msg}: ${a}`);
  for (const V of [50, 100, 200, ...VIS]) for (let el = -90; el <= 90; el += 7.5) {
    const A = air(V), sun = dirOf(el, 40), L = M.skyLights(A, sun), msg = `V ${V}, sun ${el}°`;
    ok([...L.scale, ...L.sunCol, ...L.ambUp, ...L.ground], msg);
    for (const h of [0, 2, 300, 12000]) for (const d of [[0, 1, 0], [0, -1, 0], [1, 0, 0], sun, sun.map((x) => -x)]) {
      ok(M.skyPage(A, h, d, sun, L.ground, 10), `${msg}, from ${h} m along ${d}`);
      ok(M.skyFogColor(A, h, d, sun, 0.5, [1, 1, 1], 6), `${msg}, haze over half a metre`);
    }
  }
});

test('the haze in front of an object: as the march gives it close by, the sky behind it once it has closed, no step between', () => {
  for (const V of [40000, 20000, 5000, 500]) for (const el of [60, 10, 3]) for (const [e, az] of [[0.05, 0], [0.05, 90], [8, 180], [40, 60]]) {
    const A = air(V), sun = sunAt(el), d = dirOf(e, az), S = M.skyRadiance(A, 2, d, sun), msg = `V ${V}, sun ${el}°, view ${e}°/${az}°`;
    const at = (s) => M.skyFogColor(A, 2, d, sun, s, S), T = M.skyMarch(A, 2, d[1], sun[1], d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2], 20, true);
    for (const c of C) rel(at(20)[c], T.L[c] / (1 - T.T[c]), 0.2, `${msg}, at 20 m`);
    if (e < 1) for (const c of C) rel(at(M.skyTopDist(2, d[1]))[c], S[c], 1e-3, `${msg}, far`);
    let was = null;
    for (let s = 50; s < 60e3; s *= 1.25) { const x = M.lum(at(s)); if (was) assert.ok(Math.abs(Math.log(x / was)) < 0.09, `${msg}: ${was} to ${x} at ${Math.round(s)} m`); was = x; }
  }
});

test('the light against the analytic sky: exposure as today at noon in clear air, nightfall and night as before', (t) => {
  const exposure = (L) => Math.min(7, Math.max(0.3, 0.5 * (15 / Math.max(L, 1e-5)) ** 0.36));
  assert.match(fs.readFileSync(new URL('../src/40-sky.js', import.meta.url), 'utf8'), /clamp\(0\.5 \* Math\.pow\(15 \/ Math\.max\(L, 1e-5\), 0\.36\), 0\.3, 7\)/, 'the page\'s exposure formula');
  const level = (sun, amb, el) => M.lum(sun) * Math.max(Math.sin(el * D), 0) + M.lum(amb);
  const old = (el) => level(M.sunColor(Math.sin(el * D)), M.skyIrradianceUp(sunAt(el)), el);
  const now = (V, el) => { const l = M.skyLights(air(V), sunAt(el)); return level(l.sunCol, l.ambUp, el); };
  for (const el of [45, 60, 75, 85]) for (const V of [40000, 20000]) rel(exposure(now(V, el)), exposure(old(el)), 0.015, `exposure, sun ${el}°, V ${V}`);
  // from −8° on 4 % lower than with the bright band of the analytic dusk all round: opposite the sun there is none (skyNight), and the
  // reference has yet less light there
  for (let el = -4; el >= -10; el--) { const q = now(20000, el) / old(el); assert.ok(q < 1.15 && q > (el > -8 ? 0.85 : 0.81), `light level at nightfall, ${el}°: × ${q}`); }
  for (const V of [40000, 5000, 500]) rel(now(V, -4), old(-4), 0.2, `light level at −4°, V ${V}`);
  // Under the light of a sun at 45° a picture's brightness, exposure × light, follows the cube root of the light (skyDay): with a sun
  // of 2.5° a white sheet on the ground is drawn at over a fifth of its noon brightness; without the rule it would be under a tenth,
  // the analytic sky has an eighth
  const ground = (V, el) => { const y = Math.sin(el * D), d = M.skyDay(air(V), y); return M.lum(d.E) + M.lum(d.T) * Math.max(y, 0); }, drawn = (l) => exposure(l) * l;
  for (const V of [40000, 20000, 5000, 1000, 200]) for (const el of [20, 10, 5, 2.5, 0]) {
    assert.ok(ground(V, el) < K.dayL); rel(drawn(now(V, el)) / drawn(K.dayL * K.sunE), Math.cbrt(ground(V, el) / K.dayL), 0.02, `brightness, V ${V}, sun ${el}°`);
  }
  for (const V of [20000, 5000]) {
    const q = drawn(now(V, 2.5)) / drawn(now(V, 85)), plain = drawn(ground(V, 2.5) * K.sunE) / drawn(now(V, 85));
    assert.ok(q > 0.2 && q < 0.26 && plain < 0.1, `V ${V}: ${q}, plain ${plain}`); near(drawn(old(2.5)) / drawn(old(85)), 0.122, 0.005, 'analytic');
  }
  // our own regression pins (± 1.5 %): the exposure at each sun height, by visibility
  const EL = [-8, -4, 0, 3, 10, 30, 60, 85], PINS = {
    40000: [3.67, 2.22, 1.28, 1.03, 0.773, 0.593, 0.502, 0.475], 20000: [3.77, 2.27, 1.31, 1.05, 0.795, 0.601, 0.507, 0.479],
    5000: [4.09, 2.39, 1.39, 1.12, 0.850, 0.630, 0.532, 0.497], 500: [4.26, 2.44, 1.42, 1.14, 0.869, 0.647, 0.554, 0.516],
  };
  t.diagnostic(`exposure of the analytic sky at ${EL.join(', ')}°: ${EL.map((el) => exposure(old(el)).toFixed(2)).join(' ')}`);
  for (const [V, p] of Object.entries(PINS)) EL.forEach((el, i) => rel(exposure(now(+V, el)), p[i], 0.015, `exposure at ${el}°, V ${V}`));
  // and a hazier day is never much the brighter one
  for (const el of [-15, ...EL]) {
    let low = Infinity;
    for (const V of [40000, 20000, 10000, 5000, 2000, 500]) { const l = now(V, el); assert.ok(l < 1.15 * low, `light level at ${el}°, V ${V}: ${l} after ${low}`); low = Math.min(low, l); }
  }
  // night: the analytic sky's floor, whatever the visibility
  for (const el of [-18, -25, -40]) for (const V of [40000, 500]) for (const d of [[0, 1, 0], dirOf(2, 0), dirOf(2, 180), dirOf(30, 90)]) {
    const a = M.skyPage(air(V), 2, d, sunAt(el)), b = M.skyFull(d, sunAt(el));
    for (const c of C) rel(a[c], b[c], 0.01, `night sky at ${el}°, V ${V}, along ${d}, channel ${c}`);
  }
  // the late dusk as in the analytic sky, once above the haze
  for (const d of [[0, 1, 0], dirOf(10, 0), dirOf(30, 90)]) C.forEach((c) => rel(M.skyNight({ ...air(40000), veil: 1 }, 20000, d, sunAt(-13))[c], M.skyFull(d, sunAt(-13))[c], 0.01, `late dusk along ${d}`));
});

test('the sun goes down evenly through sunset, at every quality level: the refraction of the NOAA solar calculator to its last branch', () => {
  // without the branch below -0.575° the refraction, 0.57° there, went out in one step: the sun fell 0.8° in a minute and the evening with
  // it. The sun itself sinks 0.22° to 0.25° in a minute; the refraction adds to that at most as much again, for a moment
  for (const [y, m, d] of [[2026, 1, 15], [2026, 5, 21], [2026, 11, 21]]) for (const step of [60, 10]) {
    let was = null, least = Infinity, most = 0;
    for (let t = Date.UTC(y, m, d, 10); t < Date.UTC(y, m, d, 13); t += step * 1e3) { const { elev } = M.sunPosition(new Date(t), M.FIELD.lat, M.FIELD.lon); if (was !== null) { least = Math.min(least, (was - elev) * 60 / step); most = Math.max(most, (was - elev) * 60 / step); } was = elev; }
    assert.ok(least > 0.17 && most < (step > 10 ? 0.38 : 0.51), `${y}-${m + 1}-${d}, every ${step} s: ${least}° to ${most}° in a minute`);
  }
  // what is added to the true height: 34.5′ at -0.575° on both sides of it, -20.772″ / tan(h) below
  const cubic = 1735 - 0.575 * (-518.2 - 0.575 * (103.4 - 0.575 * (-12.79 - 0.575 * 0.711))); rel(-20.772 / Math.tan(-0.575 * D), cubic, 0.001, 'where the two meet'); near(cubic / 60, 34.5, 0.1, 'arc minutes');
});

test('after sunset the picture goes out evenly: the eye takes half an hour to get used to less than the end of civil twilight', () => {
  // the brightness on the screen, exposure × light, of the glow over the set sun and of the zenith. Raised without an end (skyDay) the
  // glow stayed as bright from −4° to −12° and went out within the next two degrees.
  near(K.duskL * 128e3, 3.4, 0.1, 'the light where it stops (lx)');
  const drawn = (V, d, el) => { const A = air(V), l = M.skyLights(A, sunAt(el)), L = M.lum(l.ambUp) + M.lum(l.sunCol) * Math.max(Math.sin(el * D), 0); return Math.min(7, Math.max(0.3, 0.5 * (15 / Math.max(L, 1e-5)) ** 0.36)) * M.lum(M.skyPage(A, 2, d, sunAt(el))); };
  for (const V of [40000, 20000, 5000, 1000]) for (const [e, az] of [[5, 0], [30, 90], [90, 0]]) {
    const at = (el) => drawn(V, dirOf(e, az), el), msg = `V ${V}, view ${e}°/${az}°`;
    for (let el = -6; el > -18; el--) { const q = at(el - 1) / at(el); assert.ok(q < 1.02 && q > 0.6, `${msg}: from ${el}° to ${el - 1}° × ${q}`); }
    assert.ok(at(-10) < (e < 30 ? 0.5 : 0.85) * at(-6), `${msg}: ${at(-10)} at −10°, ${at(-6)} at −6°`);
  }
});

test('the white of a low sun: the bluer light under it is taken for white, the light of a high sun and of nightfall is not touched', () => {
  const light = (V, el) => { const { E, T, k } = M.skyDay(air(V), Math.sin(el * D)), W = E.map((x, c) => x + T[c] * Math.max(Math.sin(el * D), 0)); return { W, k, page: W.map((x, c) => x * k[c]), L: M.lum(W) }; };
  for (const V of [40000, 20000, 5000, 500]) {
    for (const el of [85, 60, 45, 20, 15]) assert.ok(spread(light(V, el).k) === 1, `one scale for all colours at ${el}°, V ${V}`);
    for (const el of [2.5, 1, 0]) {
      const { W, page } = light(V, el); assert.ok(W[2] / W[0] > 1.3 && page[0] < page[2], `the light is blue and stays on that side: ${W}, ${page}`);
      assert.ok(page[2] / page[0] - 1 < (el ? 0.1 : 0.15) * (W[2] / W[0] - 1), `white at ${el}°, V ${V}: ${page}, light ${W}`);
    }
    for (let el = 60; el > -12; el -= 0.5) { const a = light(V, el), b = light(V, el - 0.5); assert.ok(Math.abs(Math.log((b.k[2] / b.k[0]) / (a.k[2] / a.k[0]))) < 0.12, `no jump at ${el}°, V ${V}`); }
    const q = light(V, -4); assert.ok(q.page[2] / q.page[0] > 2, `nightfall stays blue, V ${V}: ${q.page}`);
    rel(light(V, -8).k[2] / light(V, -8).k[0], 1, 0.01, 'and after it nothing is changed');
  }
  // the share taken, against the degree of adaptation of CIECAM02 (LA = a fifth of the luminance of white, 128,000 lx outside the air)
  const { L } = light(5000, 2.5), LA = (L * 128e3) / Math.PI / 5;
  near(L / (L + K.lampL), 1 - Math.exp(-(LA + 42) / 92) / 3.6, 0.02, `share at ${Math.round(L * 128e3)} lx`);
});

test('sunlight and sky light at the height of the clouds, above most of a dense haze', () => {
  // from 3 km visibility under a sun of 5°: against the beam of the reference (its own integral) at both heights
  const V = 3000, A = air(V), y = Math.sin(5 * D), up = M.skySunLight(A, y, 1700), down = M.skySunLight(A, y);
  for (const c of C) rel(Math.log(up[c] / down[c]), Math.log(beam(medium(V, c), 1700, y, true) / beam(medium(V, c), 0, y, true)), 0.004, `channel ${c}`);
  assert.ok(up[1] > 1e3 * down[1], `${up} above ${down}`);
  // and the sky up there is that of clear air: bluer
  const a = M.skyIrradiance(A, sunAt(5), 12, 12, 20, 1700), b = M.skyIrradiance(A, sunAt(5)); assert.ok(a[2] / a[0] > 1.3 * (b[2] / b[0]), `${a} above ${b}`);
});

test('cost of a change: a new visibility and a new sun direction, each far under 30 ms', (t) => {
  const median = (f) => { const a = []; for (let i = 0; i < 9; i++) { const t0 = performance.now(); f(i); a.push(performance.now() - t0); } return a.sort((x, y) => x - y)[4]; };
  const vis = median((i) => M.skyAir(6000 + 1000 * i)), sun = median((i) => M.skyLights(air(20000), sunAt(20 + i)));
  t.diagnostic(`visibility ${vis.toFixed(1)} ms, sun ${sun.toFixed(1)} ms (median of 9; the column table, made once, comes on top)`);
  assert.ok(vis < 30 && sun < 30, `${vis} ms, ${sun} ms`);
});

// ── src/39-skylut.js on a stand-in for three.js: which table is drawn when, and what it leaves behind ──
const NOISE = M.cloudNoise(), MIPS = M.cloudMips(NOISE);   // the pattern of the clouds, made once (0.3 s)
const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8'), LUT_SRC = read('39-skylut.js');
function gpu({ ext = ['EXT_color_buffer_float'], complete = true, lost = false } = {}) {
  class V {
    constructor(...a) { this.set(...a); }
    set(...a) { ['x', 'y', 'z', 'w'].forEach((k, i) => { this[k] = a[i] ?? 0; }); return this; }
    setScalar(x) { return this.set(x, x, x); }
    applyMatrix3({ elements: m }) { const { x, y, z } = this; return this.set(...[0, 1, 2].map((i) => m[i] * x + m[i + 3] * y + m[i + 6] * z)); }
  }
  class Mat { constructor() { this.elements = new Array(16).fill(0); } copy(m) { this.elements = [...m.elements]; return this; } equals(m) { return this.elements.every((x, i) => x === m.elements[i]); } setFromMatrix4({ elements: m }) { this.elements = [0, 1, 2, 4, 5, 6, 8, 9, 10].map((i) => m[i]); return this; } }
  class Obj { constructor(a = {}) { Object.assign(this, a); } add() {} }
  class RT { constructor(w, h) { this.width = w; this.height = h; this.texture = {}; } dispose() { this.gone = true; } }
  class Geo extends Obj { setAttribute() {} setIndex() {} setDrawRange() {} }
  class Tex { constructor(data, w, h) { this.image = { data, width: w, height: h }; this.uploads = 0; } set needsUpdate(v) { this.uploads += v; } }
  class Mesh { constructor(g, m) { Object.assign(this, { geometry: g, material: m, position: new V(), rotation: {}, scale: new V() }); } }
  class Sun { constructor() { this.color = { setRGB: (...c) => { this.rgb = c; } }; this.shadow = {}; this.target = {}; } }
  class PMREM { fromScene() { drawn.push({ name: 'environment' }); return new RT(1, 1); } }
  const THREE = { Vector2: V, Vector3: V, Vector4: V, Matrix3: Mat, Matrix4: Mat, Scene: Obj, Camera: Obj, Group: Obj, BufferGeometry: Geo, Float32BufferAttribute: Obj, PlaneGeometry: Obj, SphereGeometry: Obj, FogExp2: Obj, ShaderMaterial: Obj, WebGLRenderTarget: RT, DataTexture: Tex, ShaderChunk: { colorspace_fragment: 'analytic', lights_fragment_end: 'lights;' }, Mesh, DirectionalLight: Sun, PMREMGenerator: PMREM };
  const SU = { uHazeH: { value: H }, uNight: { value: 0 }, uCldTex: {}, uCldN: { value: new V() }, uCldIn: { value: new V() }, uCldInC: { value: new V() }, uCbN: { value: 0 }, uCbOn: { value: new V() }, uCbFl: { value: new V() }, uCbTex: {}, uCbDist: {}, ...Object.fromEntries(['uCldA', 'uCldB', 'uCldC', 'uCldD'].map((k) => [k, { value: [new V(), new V(), new V()] }])), uFogHz: { value: Array.from({ length: 16 }, () => new V()) }, uBeta: { value: 0 }, uBetaSky: { value: 0 }, uSunW: { value: new V() } }, PRE = { glsl: '', encode: '/*encode*/' }, drawn = [], on = {};
  const gl = { FRAMEBUFFER: 1, FRAMEBUFFER_COMPLETE: 2, isContextLost: () => lost, checkFramebufferStatus: () => (complete ? 2 : 3) };
  const renderer = {
    autoClear: true, xr: { enabled: true }, shadowMap: { autoUpdate: true }, rt: 'screen', at: [0, 0], domElement: { addEventListener: (k, f) => { const was = on[k]; on[k] = () => { was?.(); f(); }; } }, extensions: { has: (x) => ext.includes(x) },
    getContext: () => gl, getRenderTarget() { return this.rt; }, getActiveCubeFace() { return this.at[0]; }, getActiveMipmapLevel() { return this.at[1]; }, getDrawingBufferSize: (v) => v.set(800, 500),
    setRenderTarget(rt, face = 0, mip = 0) { this.rt = rt; this.at = [face, mip]; }, render(s, c) { drawn.push({ rt: this.rt, name: lut.quad.material.name, clean: !this.autoClear && !this.xr.enabled && !this.shadowMap.autoUpdate }); },
  };
  const { SkyLut, SKY_VIEW_DH, SkySystem } = new Function('THREE', 'SU', 'SKY_PRELUDE', 'HAZE_GLSL', 'GLSL_PRELUDE', 'FIELD', 'cldF', 'NOISE', 'MIPS', `'use strict'; ${['10-atmo.js', '12-skylut.js', '13-clouds.js', '39-skylut.js', '40-sky.js', '41-clouds.js', '42-cb.js'].map(read).join('\n')}\ncloudNoise = () => NOISE; cloudMips = () => MIPS;\nreturn { SkyLut, SKY_VIEW_DH, SkySystem };`)(THREE, SU, PRE, '', '', M.FIELD, String, NOISE, MIPS);
  let lut = null; const works = SkyLut.works(renderer);
  const make = (size) => (lut = new SkyLut(renderer, size)), system = (q) => { const s = new SkySystem(renderer, new Obj(), q); lut = s.lut; return s; };
  return { THREE, SU, PRE, renderer, drawn, on, make, system, works, SKY_VIEW_DH, take: () => drawn.splice(0).map((d) => d.name) };
}
// a camera at height y looking along elevation e and azimuth az, 50° high and 1.6 times as wide: right, up, back, as three.js keeps them
const FOV = Math.tan(25 * D), cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const axes = (e, az) => { const f = dirOf(e, az), r = [Math.cos(az * D), 0, Math.sin(az * D)]; return [r, cross(r, f), f]; };
const cam = (y = 2, az = 0, e = 0) => { const [r, u, f] = axes(e, az); return { position: { x: 0, y, z: 0 }, updateMatrixWorld() {}, matrixWorld: { elements: [...r, 0, ...u, 0, ...f.map((x) => -x), 0, 0, y, 0, 1] }, projectionMatrixInverse: { elements: [1.6 * FOV, 0, 0, 0, 0, FOV, 0, 0, 0, 0, 0, -1, 0, 0, -1, 1] } }; };

test('the tables on the GPU: drawn when the sun, the haze or the camera changes, and at no other time', () => {
  const g = gpu(), lut = g.make('mobile'), sun = sunAt(30);
  assert.deepEqual([lut.view.width, lut.view.height, lut.atlas.width, lut.atlas.height], [96, 50, 512, 32]);
  lut.light(sun, 20000); assert.deepEqual(g.take(), [], 'light() draws nothing itself');
  assert.deepEqual([lut.col.uploads, lut.psi.uploads], [1, 1]);
  const step = (c, want, msg) => { lut.update(c); assert.deepEqual(g.take(), want, msg); };
  step(cam(), ['sky-view', 'sky-haze'], 'the first frame');
  step(cam(), [], 'the camera at rest');
  step(cam(2, 1), ['sky-haze'], 'the camera turned');
  step(cam(2.9, 1), ['sky-haze'], 'under a metre up'); step(cam(3.1, 1), ['sky-view', 'sky-haze'], 'over a metre up');
  step(cam(1000), ['sky-view', 'sky-haze'], 'high up'); step(cam(1004), ['sky-haze'], '0.4 % of the height'); step(cam(1006), ['sky-view', 'sky-haze'], '0.6 % of the height');
  lut.light(sunAt(31), 20000); step(cam(1006), ['sky-view', 'sky-haze'], 'another sun');
  assert.deepEqual([lut.col.uploads, lut.psi.uploads], [1, 1], 'the haze is the same');
  lut.light(sunAt(31), 5000); step(cam(1006), ['sky-view', 'sky-haze'], 'another visibility');
  assert.deepEqual([lut.col.uploads, lut.psi.uploads], [2, 2], 'Ψ with the visibility, the columns with the height of the haze');
  const h = g.SU.uSkyHaze.value, ht = lut.U.uSkyHazeT.value, hp = lut.U.uSkyHazeP.value, sk = lut.U.uSkyK.value, A = air(5000);
  assert.deepEqual([h.x, h.y, h.z], A.bMe); assert.deepEqual([ht.x, ht.y, ht.z], A.bMt); assert.deepEqual([hp.x, hp.y, hp.z], [A.ssa, A.g, A.lost]);
  assert.deepEqual([sk.x, sk.y, sk.z, sk.w], [...M.skyScale(A, Math.sin(31 * D)), A.veil]);
  lut.light(sunAt(31), 5100); assert.equal(M.hazeH(5100), A.H); assert.deepEqual([lut.col.uploads, lut.psi.uploads], [2, 3], 'the same height: Ψ alone'); step(cam(1006), ['sky-view', 'sky-haze'], 'and drawn again');
  lut.captureView(); assert.deepEqual(g.take(), ['sky-view-capture']);
  const c = lut.capU.uSkyViewN.value; assert.deepEqual([c.x, c.y, c.z], [96, 50, 2]); near(c.w, Math.asin(M.skyHorizonMu(2)), 1e-15, 'the horizon seen from the height of the capture');
  g.on.webglcontextrestored(); step(cam(1006), ['sky-view', 'sky-haze'], 'after a lost context');
  // below the ground (the camera never is, but a wrong start would be) and far above, the height stays inside the air
  for (const y of [-5, 0, 2e5]) { lut.update(cam(y)); const n = g.SU.uSkyViewN.value; assert.ok(n.z >= 1 && n.z <= 9e4 && Number.isFinite(n.w)); }
});

test('the numbers the shaders read: the sun, its azimuth, the ground, the picture, and the rays of the camera', () => {
  const g = gpu(), lut = g.make('mobile'), sun = dirOf(20, 250), v = (u) => [u.value.x, u.value.y, u.value.z]; lut.light(sun, 8000); lut.update(cam(300, 130, -8));
  const A = air(8000), L = M.skyLights(A, sun), U = lut.U, n = g.SU.uSkyAPn.value, q = Math.hypot(sun[0], sun[2]);
  assert.deepEqual(v(U.uSkySun), sun); assert.deepEqual([U.uSunAz.value.x, U.uSunAz.value.y], [sun[0] / q, sun[2] / q]); C.forEach((c) => near(v(U.uSkyGround)[c], L.ground[c] * L.scale[c], 1e-12, 'the ground'));
  assert.deepEqual([n.x, n.y, n.z, n.w], [1 / 800, 1 / 500, 16, 15]);
  const [r, u, f] = axes(-8, 130);                      // the ray through a point of the picture (−1…1), from the camera's own axes
  for (const [x, y] of [[0, 0], [1, 0], [0, 1], [-1, 0.5]]) C.forEach((c) => near(v(U.uRay0)[c] + x * v(U.uRayX)[c] + y * v(U.uRayY)[c], f[c] + x * 1.6 * FOV * r[c] + y * FOV * u[c], 1e-12, `ray through ${x}, ${y}`));
  for (const k of ['uSkySun', 'uSunAz', 'uSkyGround', 'uSkyK', 'uSkyHaze', 'uSkyHazeT', 'uSkyHazeP', 'uHazeH']) assert.equal(lut.capU[k], U[k], `${k} of the image-based light's sky`);
});

const skyOf = (g) => { const r = M.readReport(`VTBD 010500Z 21008KT 9999 ${g} 31/23 Q1009`, Date.UTC(2026, 1, 1, 6)); assert.equal(r.error, null); return M.cloudScene(r.state); };
test('SkySystem on the tables: sunlight, sky light, clouds and stars from one air, made again once for a change', () => {
  const g = gpu(), sky = g.system({ sky: 'lut', skyLut: 'mobile' }), light = sky.lut.light, b = sunAt(5), few = skyOf('FEW020 SCT100'); let made = 0; sky.setWeather({ clouds: few }); sky.lut.light = function (...a) { made++; return light.apply(this, a); };
  const check = (V, sun, msg) => {
    // the clouds: each layer takes the light at the height of its top; the upper one nothing else
    const top = few.layers[1].base_m + few.layers[1].thick_m, u = sky.clouds.layers[1].mat.uniforms;
    const A = air(V), L = M.skyLights(A, sun), m = Math.max(...L.sunCol), y = Math.max(sun[1], 0), amb = M.skyIrradiance(A, sun, 6, 6, 16, top), at = M.skySunLight(A, sun[1], top), v = (q) => [q.x, q.y, q.z];
    rel(sky.sun.intensity, m, 1e-12, `${msg}: the sunlight, with no second haze on it`); C.forEach((c) => {
      near(sky.sun.rgb[c], L.sunCol[c] / m, 1e-12, 'its colour'); near(sky.state.ambUp[c], L.ambUp[c], 1e-12, 'the light of the sky');
      near(v(u.uSunCol.value)[c], at[c], 1e-12, 'sunlight on the clouds'); near(v(u.uAmb.value)[c], (amb[c] / Math.PI) * 0.95, 1e-12, 'sky light on the clouds');
      near(v(sky.capMat.uniforms.uGround.value)[c], (K.albedo[c] * (L.sunCol[c] * y + L.ambUp[c])) / Math.PI, 1e-12, 'the ground of the image-based light');
    });
    rel(sky.state.exposure, 0.5 * (15 / (M.lum(L.sunCol) * y + M.lum(L.ambUp))) ** 0.36, 1e-12, `${msg}: exposure`); assert.equal(g.SU.uHazeH.value, A.H, `${msg}: height of the haze`);
  };
  sky.setSunDir(b); check(20000, b, '20 km'); assert.equal(sky.mat.uniforms.uStars.value, 0, 'no stars by day');
  sky.setWeather({ visibility: 3000 }); check(3000, b, '3 km'); assert.equal(made, 2, 'a new visibility makes the light once');
  sky.setWeather({ visibility: 3000 }); sky.setWeather({ clouds: few }); assert.equal(made, 2, 'the same air');
  assert.deepEqual(g.take(), []); sky.updateEnv(true); assert.deepEqual(g.take(), ['sky-view-capture', 'environment'], 'the sky of the image-based light is drawn before it is used');
  sky.updateLuts(cam()); assert.deepEqual(g.take(), ['sky-view', 'sky-haze']);
  // a scene brings a visibility and an hour: setTime follows at once, so setWeather leaves the light to it (90-app.js, test/wxstate.test.mjs)
  made = 0; const day = new Date(Date.UTC(2026, 1, 2, 3)); sky.setWeather({ visibility: 500, relight: false }); assert.equal(made, 0); sky.setTime(day); assert.equal(made, 1, 'one light for a scene'); check(500, sky.state.sunDir, 'the fog of the scene');
  assert.match(appSrc, /const clock = \(state && !edit\) \|\| back;\s*applyWeather\(!clock\); if \(clock\) applyTime\(\); else refreshWx\(\);/); assert.match(appSrc, /\n  applyWeather\(false\); applyTime\(\);\n/, 'and at the start of the page');
  // a report whose closed layer is not the lowest, on a page that has drawn one layer so far: the haze under it is asked for before that layer has any light
  { const s = gpu().system({ sky: 'lut', skyLut: 'mobile' }); s.setWeather({ clouds: skyOf('FEW020'), visibility: 20000 }); s.setSunDir(b); for (const g of ['BKN006 OVC020', 'FEW010 SCT030 OVC080']) { s.setWeather({ clouds: skyOf(g), visibility: 4000, relight: false }); s.setTime(day); assert.ok(s.clouds.closed.under.every((x) => x > 0), g); } }
  // a lost context takes the map of the image-based light too, with either sky
  for (const kind of ['lut', 'analytic']) { const h = gpu(), s = h.system({ sky: kind, skyLut: 'mobile' }); s.setSunDir(b); s.updateEnv(true); h.take(); s.updateEnv(true); h.take(); assert.equal(s.envDirty, false); h.on.webglcontextrestored(); assert.equal(s.envDirty, true, kind); s.lastEnv = -1e9; s.updateEnv(); assert.deepEqual(h.take(), kind === 'lut' ? ['sky-view-capture', 'environment'] : ['environment'], `${kind}: made again`); }
  sky.setSunDir(sunAt(-14)); assert.equal(sky.mat.uniforms.uStars.value, 1, 'stars at night'); assert.match(sky.mat.fragmentShader, /uStars \* \(0\.02/);
});

test('a closed overcast: the haze under it takes the even grey of the clouds, and the sun\'s disc is gone; no other cover does that', () => {
  const { FEW, SCT, BKN, OVC } = M.WX_COVER; assert.match(appSrc, /const CLOUD_AMT = \[null, 'FEW', 'SCT', 'BKN', 'OVC'\],/, 'the steps of the slider are these');
  for (const c of [0, FEW, SCT, BKN]) assert.equal(M.skyClosed(c, 20000, 0.5), 0, `cover ${c}`);
  assert.equal(M.skyClosed(OVC, 20000, 0.5), 1); assert.equal(M.skyClosed(OVC, 6000, 0), 1, 'at sunset too');
  // rain or haze in 1.5 km and more stands under the layer (it once faded from 5 km down, and rain in 2 to 3 km had a cream glow toward the sun)
  for (const v of [1500, 2000, 3000]) assert.equal(M.skyClosed(OVC, v, 0.2), 1, `an overcast over ${v} m`); assert.ok(M.skyClosed(OVC, 1100, 0.5) > 0.2 && M.skyClosed(OVC, 1100, 0.5) < 0.8);
  for (const v of [800, 500]) assert.equal(M.skyClosed(OVC, v, 0.5), 0, 'fog has its own white'); assert.equal(M.skyClosed(OVC, 20000, Math.sin(-10 * D)), 0, 'at night the clouds are as dark as the sky');
  const g = gpu(), sky = g.system({ sky: 'lut', skyLut: 'mobile' }), U = () => g.SU.uSkyShut.value, cap = sky.lut.capU.uSkyShut.value;
  for (const el of [60, 10, 1, -3]) {
    sky.setWeather({ clouds: skyOf('OVC020'), visibility: 20000 }); sky.setSunDir(sunAt(el)); sky.updateLuts(cam());
    // the light of the layer's own underside (cloudLight, 13-clouds.js; its twin in the cloud shader is held in test/clouds.test.mjs)
    C.forEach((c) => near([U().x, U().y, U().z][c], sky.clouds.layers[0].under[c], 1e-12, `the underside of the clouds, sun ${el}°`)); assert.equal(U().w, 1);
    assert.deepEqual([cap.x, cap.y, cap.z, cap.w].map((x) => +x.toPrecision(9)), [...Array(3).fill(M.lum(sky.state.ambUp) / Math.PI), 1].map((x) => +x.toPrecision(9)), 'the image-based light keeps its strength');
    const base = 2000 * 0.3048; sky.updateLuts(cam(base + 70)); assert.ok(U().w < 0.01); sky.updateLuts(cam(3000)); assert.equal(U().w, 0, 'above the clouds the sky is clear'); sky.updateLuts(cam(base - 70)); assert.equal(U().w, 1);
    sky.setWeather({ clouds: skyOf('BKN020') }); assert.equal(U().w, 0); near(cap.w, 0.8 * 0.75, 0.002, 'a broken layer greys the image-based light by its share of the sky'); sky.setWeather({ clouds: skyOf('NSC') }); assert.equal(cap.w, 0);
  }
  assert.match(sky.mat.fragmentShader, /uSkyK\.rgb \* \(1\.0 - uSkyShut\.w\)/, 'the disc');
});

test('clouds against the sky: contrast raised only before a bright sky, never turned round, and nothing at all where cloud and sky are one', () => {
  // twin of skyBesideK (39-skylut.js) on the exposed value y of the sky, its shoulder aside, and the ratio r of cloud to sky; the numbers and the formula from the source
  const src = LUT_SRC, [y0, y1, white, dark] = JSON.parse(src.match(/const SKY_BESIDE = (\[[^\]]+\])/)[1]), ss = (a, b, x) => { const t = Math.min(1, Math.max(0, (x - a) / (b - a))); return t * t * (3 - 2 * t); };
  assert.ok(src.includes('k *= pow(r, (r > 1.0 ? ${glf(SKY_BESIDE[2])} * min(c.r, min(c.g, c.b)) / max(c.r, max(c.g, max(c.b, 1e-6))) : ${glf(SKY_BESIDE[3])}) * smoothstep(${glf(SKY_BESIDE[0])}, ${glf(SKY_BESIDE[1])},'), 'a white cloud gets the whole exponent, a coloured one less');
  const out = (r, y, grey = 1) => r * Math.pow(r, (r > 1 ? white * grey : dark) * ss(y0, y1, y));
  for (const y of [0.05, 0.3, 0.4]) for (const r of [0.2, 0.9, 3]) assert.equal(out(r, y), r, 'dusk, night and a deep blue sky: the clouds as they are');
  for (const y of [0.5, 0.8, 1.1]) { assert.equal(out(1, y), 1); let was = 0; for (let r = 0.1; r < 5; r += 0.1) { const x = out(r, y); assert.ok(x > was && (r > 1.0001 ? x > r : r < 0.9999 ? x < r : true)); was = x; } }
  assert.ok(out(2, 1, 0.5) < out(2, 1) && out(2, 1, 0) === 2, 'the peach clouds of a low sun do not bleach');
  const K = read('41-clouds.js'); assert.match(K, /vec3 sky = skyDome\(d\.y, skyAz\(d\)\);/); assert.match(K, /bright = smoothstep\(0\.4, 1\.0, [^;]*;\s*col \*= mix\(skyOwnK\(col\), skyBesideK\(col, sky\), bright\);/, 'before a bright sky; before a dark one and the ground a shoulder of its own');
  // and no more of its colour left by the tone curve than that sky keeps, or a grey underside toward a low sun is olive (cloudLook)
  assert.match(K, /return mix\(vec3\(dot\(col, vec3\(0\.2126, 0\.7152, 0\.0722\)\)\), col, mix\(1\.0, min\(skyBleach\(sky \* k\) \/ skyBleach\(col\), 1\.0\), bright\)\);/); assert.match(K, /col = cloudLook\(col, sky, d\.y\);/);
});

test('the side light on the clouds: half of what a wall facing the sun gets more of the sky than one facing away; red at sunset, next to nothing at night', () => {
  for (const kind of ['lut', 'analytic']) {
    const sky = gpu().system({ sky: kind, skyLut: 'pc' }), sunOf = (el, az) => { const e = el * Math.PI / 180, z = az * Math.PI / 180; return [Math.cos(e) * Math.sin(z), Math.sin(e), -Math.cos(e) * Math.cos(z)]; };
    for (const [el, az] of [[40, 200], [8, 250], [0, 246], [-3, 246]]) {
      const z = az * Math.PI / 180, sun = sunOf(el, az); sky.setSunDir(sun); const got = sky.sideLight(sun);
      // the same, over the whole dome in fine steps: the light on a wall that faces the sun less that on one that faces away, by the cosine to each
      const NE = 24, NA = 48, W = [0, 0, 0], a = [Math.sin(z), -Math.cos(z)];
      for (let j = 0; j < NE; j++) for (let i = 0; i < NA; i++) { const y = (j + 0.5) / NE, r = Math.sqrt(1 - y * y), p = ((i + 0.5) / NA) * 2 * Math.PI, d = [r * Math.sin(p), y, -r * Math.cos(p)], L = sky.lut ? M.skyPage(sky.lut.air, 1000, d, sun, undefined, 16) : M.skyFull(d, sun); for (let k = 0; k < 3; k++) W[k] += (L[k] * (d[0] * a[0] + d[2] * a[1]) * 2 * Math.PI) / (NE * NA); }
      const want = W.map((w) => w / (2 * Math.PI)), top = Math.max(...want); for (let k = 0; k < 3; k++) near(got[k], want[k], 0.15 * top, `${kind}, sun ${el}°, channel ${k}`);
      if (el === 0) assert.ok(got[0] / got[2] > 2 * sky.state.ambUp[0] / sky.state.ambUp[2], `${kind}: redder than the light from above`);
    }
    sky.setSunDir(sunOf(-20, 246)); assert.ok(sky.sideLight(sunOf(-20, 246)).every((x, k) => Math.abs(x) < 0.12 * (sky.state.ambUp[k] / Math.PI) + 1e-4), `${kind}: ${sky.sideLight(sunOf(-20, 246))}, ${sky.state.ambUp}`);
  }
  const K = read('40-sky.js'); assert.match(K, /this\.lut \? \(h\) => \(\{ \.\.\.this\.lut\.lightAt\(s, h\), west \}\) : [^\n]* amb: this\.state\.ambUp, west \}\)/, 'with both skies');
});

test('the shaders: no smoothstep with its edges the wrong way round (undefined in GLSL ES 3.00 §8.3), and a mirrored sky under the shoulder of the sky', () => {
  for (const src of [LUT_SRC, read('41-clouds.js'), read('42-cb.js'), read('30-render.js'), read('60-lights.js')]) {
    const calls = [...src.matchAll(/smoothstep\((-?[\d.]+), (-?[\d.]+),/g)]; assert.ok(calls.length); for (const m of calls) assert.ok(+m[1] < +m[2], m[0]);
  }
  const g = gpu(); g.system({ sky: 'analytic' }); assert.equal(g.THREE.ShaderChunk.lights_fragment_end, 'lights;', 'the analytic sky has no shoulder');
  g.system({ sky: 'lut', skyLut: 'pc' }); assert.match(g.THREE.ShaderChunk.lights_fragment_end, /^lights;[\s\S]*USE_HZFOG[\s\S]*reflectedLight\.indirectSpecular = skyGlare\( reflectedLight\.indirectSpecular \);/);
});

test('the height of the haze follows the visibility at every quality level, so a light is seen as far; 1,600 m on clear days', () => {
  for (const q of ['low', 'medium', 'high']) {
    const g = gpu(), sky = g.system(M.QUALITY[q]); assert.equal(!!sky.lut, q !== 'low', q); sky.setSunDir(sunAt(30));
    for (const V of [500, 2000, 4000, 5000, 6000, 8000, 20000, 40000]) { sky.setWeather({ visibility: V }); assert.equal(g.SU.uHazeH.value, M.hazeH(V), `${q}, ${V} m`); }
    assert.equal(g.SU.uHazeH.value, H);
  }
  // one place sets it, and the lights read it (60-lights.js, held in test/visibility.test.mjs)
  assert.equal(fs.readdirSync(new URL('../src/', import.meta.url)).flatMap((f) => read(f).match(/uHazeH\.value\s*=[^=]/g) ?? []).length, 1);
});

test('every function marked [GLSL] has its twin in 39-skylut.js, by its own name or by the one in the mark', () => {
  const lines = read('12-skylut.js').split('\n'), twins = new Set([...LUT_SRC.matchAll(/^(?:float|vec[234]|bool|void) (sky\w+)\(|^const (SKY_\w+_PASS) =/gm)].map((m) => m[1] ?? m[2])), from = lines.findIndex((l) => l.startsWith('const SKYLUT')), own = /(?:const|function) (sky\w+)/, seen = [];
  lines.forEach((l, i) => {
    if (i < from) return;
    for (const m of l.matchAll(/\[GLSL([^\]]*)\]/g)) {
      // the names in the mark, or else the function on its line, or the next one below
      const names = m[1].trim() ? m[1].trim().split(/\s+/) : [(l.match(own) ?? lines.slice(i + 1).find((x) => !x.startsWith('//')).match(own))[1]]; seen.push(...names);
      for (const n of names) assert.ok(twins.has(n), `line ${i + 1}: no ${n} in 39-skylut.js`);
    }
  });
  assert.ok(new Set(seen).size >= 24, `${seen}`);
});

test('the source of the haze is credited at the foot of both panes', () => {
  const foot = [...read('template.html').matchAll(/<p class="foot">.*<\/p>/g)].map((m) => m[0]);
  assert.equal(foot.filter((f) => /<a href="https:\/\/aeronet\.gsfc\.nasa\.gov"[^>]*>AERONET<\/a> Bangkok \(PI S\. Buntoung\)/.test(f)).length, 2);
});

test('the renderer is left as it was after every table, also when another target is being drawn', () => {
  const g = gpu(), lut = g.make('pc'), r = g.renderer; r.at = [3, 1]; lut.light(sunAt(10), 20000); lut.update(cam()); lut.captureView();
  assert.ok(g.drawn.length === 3 && g.drawn.every((d) => d.clean), 'no clearing, no shadow pass, no headset while a table is drawn');
  assert.deepEqual([r.rt, r.at, r.autoClear, r.xr.enabled, r.shadowMap.autoUpdate], ['screen', [3, 1], true, true, true]);
});

test('a device that cannot draw into half floats gets the analytic sky; the choice is made once, before any shader compiles', () => {
  assert.equal(gpu().works, true); assert.equal(gpu({ ext: ['EXT_color_buffer_half_float'] }).works, true);
  assert.equal(gpu({ ext: [] }).works, false); assert.equal(gpu({ complete: false }).works, false); assert.equal(gpu({ lost: true }).works, false);
  const app = read('90-app.js');
  for (const [device, sky, lut] of [[{}, 'lut', true], [{ ext: [] }, 'lut', false], [{ complete: false }, 'lut', false], [{}, 'analytic', false]]) assert.equal(!!gpu(device).system({ sky, skyLut: 'pc' }).lut, lut, `${JSON.stringify(device)}, ${sky}`);
  // before the tables exist nothing is patched: the analytic haze of 30-render.js stays in the chunk
  const g = gpu(); assert.equal(g.PRE.glsl, ''); assert.equal(g.THREE.ShaderChunk.colorspace_fragment, 'analytic');
  g.make('pc'); const chunk = g.THREE.ShaderChunk.colorspace_fragment;
  assert.ok(g.PRE.glsl.includes('vec3 skyFog(') && chunk.includes('/*encode*/') && !chunk.includes('analytic'), 'one haze, not both');
  // the haze goes over the picture in display-linear light, tone-mapped first, before the sRGB encode, and weighs by T alone,
  // so that a black object at the visibility keeps its 5 %
  assert.match(chunk, /fogC = toneMapping\( skyGlare\( fogC \) \);[\s\S]*gl_FragColor\.rgb = fogC \+ \( gl_FragColor\.rgb - fogC \) \* fogT;[\s\S]*\/\*encode\*\/[\s\S]*skyDither/);
  const at = app.indexOf('new SkySystem(renderer, scene, Q)'); assert.ok(at > 0 && at < app.indexOf('renderer.render('), 'the sky before the first picture');
  // once a frame, after the camera has its place and before the picture
  const u = app.indexOf('sky.updateLuts(camera)', app.indexOf('function drawFrame(')); assert.ok(app.indexOf('sky.updateEnv();') < u && u < app.indexOf('renderer.render(scene, camera)', u), 'in the frame loop');
});
