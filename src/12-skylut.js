// ───────────────────────── Sky, haze and daylight from one physical atmosphere (pure) ─────────────────────────
// Plan P6 (research round 4, docs/research/04-weather.md §6.8, §7.1, §7.4). Our own code, written from the text of
//   [H20] S. Hillaire, "A Scalable and Production Ready Sky and Atmosphere Rendering Technique", EGSR 2020, Computer
//         Graphics Forum 39(4), https://diglib.eg.org/bitstream/handle/10.1111/cgf14050/v39i4pp013-022.pdf
// (its formulas and constants; no code of its sample, of three.js or of another renderer was used). A ray march adds up
// single scattering and a table of multiple scattering Ψ. Functions marked [GLSL] have twins of the same name in 39-skylut.js, or of
// the name in the mark: [GLSL skyColUV].
//
// The paper's air is thin (haze 8.4e-6 /m); here the haze is the reported visibility, up to 7,000 times denser. test/lib/skymc.mjs
// holds a Monte Carlo reference of the same air; test/skylut.test.mjs prints how far the code below is from it at each
// visibility. Four things differ from the paper:
//   1. Ψ is solved with the light of every height, not with one number per height (skyPsiTable; eq. 9 of the paper).
//   2. Haze scatters mostly forward. The share f = g² of that light is counted as not scattered, the rest gets the first two
//      moments of the phase function (the delta-Eddington approximation, Joseph, Wiscombe and Weinman 1976, J. Atmos. Sci. 33,
//      2452, https://ntrs.nasa.gov/citations/19770033965). Light scattered once keeps its true phase function (Nakajima and
//      Tanaka 1988, J. Quant. Spectrosc. Radiat. Transf. 40, 51, https://cir.nii.ac.jp/crid/1360011142936021632).
//   3. The glow round the sun widens with the number of scatterings (skyGlowG), and is weaker below the sun (skyGlowLow).
//   4. Along the horizon, with the dark ground on one side, a part of the light turned forward is lost after all (skyLost), and
//      a part comes from the brighter sky above instead (skyUp).
//
// Units: metres and 1/m; angles as sines (mu, sunY = sine of the elevation); vectors in render axes, y up. "rel" radiance is per
// unit of sunlight outside the atmosphere (1/sr); skyPage and the functions after it use the page's radiance.
const SKYLUT = {
  R: 6360e3, top: 100e3,                             // [H20] §4: radius of the ground, height of the top (6,460 km)
  // Rayleigh scattering at the ground for red, green and blue, [H20] table 1. The paper names no wavelengths; the numbers are, to
  // 0.05 %, 1.24062e-6 / λ⁴ (λ in µm) at 680, 550 and 440 nm of E. Bruneton 2017 (https://ebruneton.github.io/precomputed_atmospheric_scattering/,
  // demo.cc and model.h). Their columns 0.0464 / 0.1085 / 0.2648 are 9–13 % above Bodhaine et al. 1999, table 3 (0.0410 / 0.0971 / 0.2426;
  // J. Atmos. Oceanic Technol. 16, 1854, https://reef.atmos.colostate.edu/~odell/at721/resources/rayleighOpticalDepth.pdf).
  bR: [5.802e-6, 13.558e-6, 33.1e-6], hR: 8000,
  // Ozone absorption at the middle of its layer, a tent 30 km wide at 25 km ([H20] §4). Green and blue from table 1. The table's
  // red (0.650) is the value at 680 nm, but a screen's red sits near 610 nm, where ozone absorbs most: with 0.650 dusk
  // comes out purple. 2.76 is the cross-section of Serdyuchenko et al. 2014 (243 K, https://doi.org/10.5194/amt-7-625-2014)
  // averaged over the sRGB red response and scaled as the green; the same average gives 1.78 and −0.08 for green and blue.
  // The green column is 320 DU; Bangkok's mean 1995–2024 is 264 DU (https://ozone.tmd.go.th/ORDB/ozone_comparison_2025.pdf).
  bO: [2.76e-6, 1.881e-6, 0.085e-6], oMid: 25e3, oHalf: 15e3,
  bMmin: 8.396e-6,                                   // the paper's haze (3.996 + 4.40, table 1): the least, reached at 136 km visibility
  // Haze and fog, in place of the paper's haze (g 0.8, the same in every colour): hazeShare, hazeSSA, hazeH and skyAir
  hazeNm: [620, 550, 460], hazeAE: 1.45, g: 0.66, gFog: 0.866, ssaHaze: 0.90, ssaFog: 1, HHaze: 1600, HMist: 700,
  glowK: 0.4, lowK: 0.4, lost: 0.4, upK: 0.18, upDeg: 10, upDeep: 0.12,    // skyGlowG, skyGlowLow, skyLost, skyUp: fitted to the Monte Carlo reference
  albedo: [0.09, 0.11, 0.06],                        // the ground under the sky: grass and concrete, as G_ALB in 40-sky.js (estimate)
  sunE: 19,                                          // the one free scale, page radiance per rel: noon keeps the exposure of the analytic sky
  // skyDay: light on open ground (rel; 1 is 128,000 lx) with the sun at 45°; 100 lx of other light (estimate); and 3.4 lx, the
  // end of civil twilight, sun at −6° (https://en.wikipedia.org/wiki/Lux)
  dayL: 0.6, lampL: 8e-4, duskL: 2.7e-5,
  sunR: 0.00465,                                     // angular radius of the sun's disc (rad)
  colW: 128, colH: 64, psiW: 64, psiH: 32,           // table sizes
};

// The haze of Bangkok, from daily means of the AERONET site Bangkok (13.67° N 100.61° E, version 3, level 2.0, 28 January 2019 to
// 16 November 2025). We thank S. Buntoung, the PI, and the staff for setting up and keeping the site. Version 3: Giles et al. 2019, Atmos.
// Meas. Tech. 12, 169, https://doi.org/10.5194/amt-12-169-2019; its inversions: Sinyuk et al. 2020, Atmos. Meas. Tech. 13, 3375,
// https://doi.org/10.5194/amt-13-3375-2020. The data: https://aeronet.gsfc.nasa.gov/cgi-bin/print_web_data_v3?site=Bangkok&year=2019&month=1&day=1
// &year2=2025&month2=12&day2=31&AOD20=1&AVG=20, and the inversions with print_web_data_inv_v3, product SSA or ASY and ALM20=1):
//   hazeAE   how much faster short waves are lost, extinction ∝ λ^−1.45: mean of the Ångström exponent 440–675 nm on the 109 days of
//            November–April with an optical depth over 0.7 at 500 nm (1.45; tenth to ninetieth percentile 1.29–1.61; 1.55 on all days)
//   ssaHaze  share of the light a particle scatters, not absorbs: 0.90 at 440 and at 675 nm (176 days), so without colour. The same
//            0.90 (0.895–0.915) in Eck et al., https://aeronet.gsfc.nasa.gov/THAILAND_AERONET.pdf
//   g        asymmetry 0.70 at 440 and 0.62 at 675 nm (261 days): 0.66 between them, for every colour (Henyey–Greenstein, skyPhaseM)
// hazeNm: with haze at 620 and 460 nm the red to green of sunlight after 1 to 5 air masses of a 20 km day is within 2 % of
// the spectrum weighed with the sRGB response (3 to 10 % off at the 680 and 440 nm of bR). Fog: droplets far larger than a wave take every
// colour alike and absorb none, g 0.866 (OPAC, Hess et al. 1998, table 2 and §3,
// https://www.cfa.harvard.edu/hitran/HITRAN2012/Aerosols/papers/hess_opac_1998.pdf). Fog is under 1 km (WMO); the haze is
// taken as dry from 5 km up and mixed between, an estimate (ค่าประมาณ).
const hazeShare = (visM) => smoothstep(1000, 5000, visM);      // 0 fog, 1 dry haze
const hazeSSA = (visM) => lerp(SKYLUT.ssaFog, SKYLUT.ssaHaze, hazeShare(visM));
// Height over which the haze thins to 1/e (m): the optical depth of the AERONET site (550 nm) over the extinction of the METAR
// visibility at Don Mueang in the same half hour (IEM archive, 2019–2025, 1,800 pairs under 10 km; an estimate, ค่าประมาณ, since the
// two stand 27 km apart). Medians 670 m at 1–3 km, 1,050 at 3–4.5, 990 at 4.5–5.5, 1,370 at 5.5–7, 1,720 at 7–8.5 and 1,750 m
// above: dense haze is a shallow layer. 1,600 m in clearer air. In steps of 100 m, so ten column tables at most. (The script
// that made the pairs is not kept.) The page's one haze height, SU.uHazeH: SkySystem.setWeather sets it for the haze and the lights
// at every quality level, the analytic sky's too, since the air is the same at each.
const hazeH = (visM) => 100 * Math.round(lerp(SKYLUT.HMist, SKYLUT.HHaze, smoothstep(2000, 8000, visM)) / 100);

// The air of a visibility: the coefficients the functions below read, and its tables (about 3 ms). The total green extinction at
// the ground is exactly morBeta(visM) = ln20 / V (04-weather.md §6.8): Rayleigh as above, and haze for the rest, thinning as
// exp(−h / H). At the ground, 1/m, by colour:
//   bMe haze extinction, bMs scattering, bMi the share 1 − f of it spread widely, bMt = bMe − f·bMs extinction of diffuse light
// veil: the share of an even sky's light that comes down through all the haze, 1 / (1 + ¾ (1 − g) τ) for haze that only
// scatters (two-stream approximation), times its absorption along the mean slant 1.66; for the late dusk of skyNight
function skyAir(visM, H = hazeH(visM)) {
  const { bR, bO, bMmin, hazeNm, hazeAE, gFog } = SKYLUT, w = hazeShare(visM), ssa = hazeSSA(visM), g = lerp(gFog, SKYLUT.g, w), f = g * g;
  const green = Math.max(bMmin, morBeta(visM) - bR[1]);
  const bMe = hazeNm.map((nm) => green * Math.pow(nm / 550, -hazeAE * w)), bMs = bMe.map((b) => b * ssa), sG = bMs[1] * H;
  const veil = Math.exp(-1.66 * (1 - ssa) * green * H) / (1 + 0.75 * (1 - g) * sG);
  const A = { visM, H, ssa, g, f, bR, bO, bMe, bMs, bMi: bMs.map((b) => b * (1 - f)), bMt: bMe.map((b, c) => b - f * bMs[c]), veil, lost: SKYLUT.lost * Math.exp(-green * H), col: skyColumns(H), psi: null, day: null };
  A.psi = skyPsiTable(A);
  return A;
}

// ── Geometry on the round Earth [GLSL skyAlt skyHorizonMu skyTopDist skyGroundDist]: h height above the ground, mu sine of the ray's elevation, t distance along it.
// Written with h, not with the radius R + h, so that 32-bit floats keep the metres. ──
function skyAlt(h, mu, t) {                          // height at distance t
  const R = SKYLUT.R, k = h * (2 * R + h) + t * (2 * (R + h) * mu + t);
  return Math.max(0, k / (Math.sqrt(R * R + k) + R));
}
const skyHorizonMu = (h) => -Math.sqrt(h * (2 * SKYLUT.R + h)) / (SKYLUT.R + h);
function skyTopDist(h, mu) {                         // distance to the top of the atmosphere
  const b = (SKYLUT.R + h) * mu, c = (SKYLUT.top - h) * (2 * SKYLUT.R + SKYLUT.top + h), q = Math.sqrt(b * b + c);
  return b > 0 ? c / (q + b) : q - b;
}
function skyGroundDist(h, mu) {                      // distance to the ground, −1 when the ray misses it
  const b = (SKYLUT.R + h) * mu, c = h * (2 * SKYLUT.R + h), d = b * b - c;
  return mu < 0 && d >= 0 ? c / (Math.sqrt(d) - b) : -1;
}

// ── The air along a ray ──
const skyOzone = (h) => Math.max(0, 1 - Math.abs(h - SKYLUT.oMid) / SKYLUT.oHalf);            // [GLSL]
// Columns from height h out of the atmosphere: metres of ground-level air, ground-level haze and mid-layer ozone. The
// visibility is not in them, only the height H of the haze, so their table is made once for each of its steps, and the
// transmittance table of [H20] §5.2 is exp(−β · column) of its texels.
function skyColumn(h, mu, H, N = 40) {
  const tc = Math.max(0, -(SKYLUT.R + h) * mu), tE = skyTopDist(h, mu), out = [0, 0, 0];
  for (const L of tc > 0 ? [-tc, tE - tc] : [tE]) for (let i = 0; i < N; i++) {     // both ways from the lowest point
    const s = (i + 0.5) / N, dt = (Math.abs(L) * 2 * s) / N, a = skyAlt(h, mu, tc + L * s * s);
    out[0] += Math.exp(-a / SKYLUT.hR) * dt; out[1] += Math.exp(-a / H) * dt; out[2] += skyOzone(a) * dt;
  }
  return out;
}
// Table coordinates and back, 0 at the first texel's centre and 1 at the last's: finer toward the horizon and the ground
const skyColU = (h, mu) => { const m = skyHorizonMu(h); return Math.sqrt(clamp((mu - m) / (1 - m), 0, 1)); };   // [GLSL skyColUV]
const skyColV = (h) => Math.sqrt(clamp(h / SKYLUT.top, 0, 1));                                                    // [GLSL skyColUV]
const skyColMu = (h, u) => { const m = skyHorizonMu(h); return m + (1 - m) * u * u; };
const skyColAlt = (v) => SKYLUT.top * v * v;
const SKY_COL = new Map();                           // haze scale height → table
function skyColumns(H) {
  if (!SKY_COL.has(H)) {
    const W = SKYLUT.colW, N = SKYLUT.colH, d = new Float32Array(W * N * 4).fill(1);
    for (let j = 0; j < N; j++) for (let i = 0; i < W; i++) {
      const h = skyColAlt(j / (N - 1));
      d.set(skyColumn(h, skyColMu(h, i / (W - 1)), H), (j * W + i) * 4);
    }
    SKY_COL.set(H, { d, W, H: N });
  }
  return SKY_COL.get(H);
}
// Bilinear read of a table { d: RGBA floats, W, H } at u, v (in GLSL four texelFetch: 32-bit float textures have no linear
// filter without an extension) [GLSL]
function skyFetch(T, u, v, out) {                    // as many channels as out holds
  const x = u * (T.W - 1), y = v * (T.H - 1), i = Math.min(T.W - 2, Math.floor(x)), j = Math.min(T.H - 2, Math.floor(y));
  const fx = x - i, fy = y - j, a = (j * T.W + i) * 4, b = a + T.W * 4, d = T.d;
  for (let c = 0; c < out.length; c++) out[c] = (d[a + c] * (1 - fx) + d[a + 4 + c] * fx) * (1 - fy) + (d[b + c] * (1 - fx) + d[b + 4 + c] * fx) * fy;
  return out;
}
// exp(−β · column) with the haze extinction bM by colour: bMe for what is left of a beam, bMt with the light turned forward [GLSL]
function skyBeer(A, bM, col, out) {
  for (let c = 0; c < 3; c++) out[c] = Math.exp(-(A.bR[c] * col[0] + bM[c] * col[1] + A.bO[c] * col[2]));
  return out;
}
const skySunVis = (h, sunY) => smoothstep(-SKYLUT.sunR, SKYLUT.sunR, sunY - skyHorizonMu(h));    // the disc above the horizon, 0…1 [GLSL]

// The share of the light turned forward that never comes back, for a path of elevation sine mu (the view, or the sun's beam): 0
// high in the sky, where the sky beside is as bright and gives as much; along the horizon the dark ground lies on one side.
// A.lost: less in dense haze, which scatters it back. Fitted to the Monte Carlo reference.
const skyLost = (A, mu) => A.lost * (1 - smoothstep(0, 0.25, mu));                                 // [GLSL]
const skyMixB = (A, k) => A.bMt.map((b, c) => lerp(b, A.bMe[c], k));                               // extinction with the share k lost

// ── Phase functions (1/sr; c = cosine of the angle to the sun) [GLSL skyPhaseR skyPhaseM skySmooth skyPeak] ──
// Rayleigh as [H20] §4. Haze: Henyey and Greenstein 1941 (https://doi.org/10.1086/144246), nearer to the mean phase function
// of the AERONET site than the paper's Cornette–Shanks function: at 30°, 60°, 90° and 120° from the sun 3.7, 0.87, 0.25 and 0.13 at 440 nm
// and 3.3, 0.99, 0.34 and 0.20 at 675 nm (mean 1), here 3.6, 0.83, 0.33 and 0.18.
const skyPhaseR = (c) => (3 / (16 * Math.PI)) * (1 + c * c);
const skyPhaseM = (c, g) => (1 - g * g) / (4 * Math.PI * Math.pow(1 + g * g - 2 * g * c, 1.5));
// Its forward part, the share f of the light, and the smooth rest: f · skyPeak(c, g) + (1 − f) · skySmooth(c, g) = skyPhaseM(c, g)
const skySmooth = (c, g) => (1 + ((3 * g) / (1 + g)) * c) / (4 * Math.PI);
function skyPeak(c, g) {
  const q = 1.5 * c * c - 0.5;
  return (skyPhaseM(c, g) - (1 + 3 * g * c + 5 * g * g * q) / (4 * Math.PI)) / (g * g) + (1 + 3 * c + 5 * q) / (4 * Math.PI);
}
// Light turned n times with asymmetry g has asymmetry gⁿ (exact for Henyey–Greenstein), so the forward part widens with the
// depth x of forward scattering it crossed (f · bMs · haze column, sun to eye). n = 1 + 0.4 x fits the reference; below 0.1
// nothing changes any more. [GLSL]
const skyGlowG = (g, x) => Math.max(0.1, Math.pow(g, 1 + SKYLUT.glowK * x));
// The glow below the sun came down through the haze on a longer, flatter way than the beam, so less of it is left: the share
// exp(−skyGlowLow · x), x the depth of forward scattering along the beam, least at the horizon and below it (dy, sunY: sines of the
// view's and the sun's elevation). Without it the horizon under a sun of 10° to 30° is 1.4 to 2 times too bright in 5 km to 500 m.
// Fitted to the reference. [GLSL]
const skyGlowLow = (dy, sunY) => SKYLUT.lowK * (1 - clamp(Math.max(dy, 0) / Math.max(sunY, 1e-3), 0, 1));

// ── Multiple scattering, [H20] §5.5: the table Ψ(sun, height) ──
// Sun −0.25…1 as a sine (Ψ is 0 below −14.5°): even steps of 0.45° below the horizon, where the light falls by a third or
// more per step, then wider ones; heights finer toward the ground (the paper's even 3 km steps would miss the haze).
const skyPsiU = (y) => 0.5 + 0.5 * (y < 0 ? Math.max(-1, 4 * y) : (Math.sqrt(0.0625 + 3 * Math.min(y, 1)) - 0.25) / 1.5);   // [GLSL skyPsiUV]
const skyPsiV = (h) => Math.cbrt(clamp(h / SKYLUT.top, 0, 1));                                                                // [GLSL skyPsiUV]
const skyPsiSunY = (u) => { const s = 2 * u - 1; return s < 0 ? s / 4 : s * (0.25 + 0.75 * s); };
const skyPsiAlt = (v) => SKYLUT.top * v * v * v;
const skyPsi = (A, h, sunY, out) => skyFetch(A.psi, skyPsiU(sunY), skyPsiV(h), out);                                          // out: 4 numbers
// How the diffuse light of N heights reaches one another. F[c, i, j]: light at height i, averaged over all directions, from an
// even glow of 1 at height j (eq. 7–8, with the glow of each height kept apart: their sum over j is the paper's f_ms). F1: the same
// from the smooth part of the haze's light of a beam straight down (its first moment only; × the sine of the sun's elevation).
// G[c, j], G1: the same falling on the ground (irradiance). Tg[c, i]: transmittance to the ground, averaged over all directions
// (0 where the ray misses it). X[i, j]: sideways light in green, from sideways light.
function skyPsiMatrix(A, N = SKYLUT.psiH, ND = 8, K = 24) {
  const F = new Float64Array(3 * N * N), F1 = new Float64Array(3 * N * N), G = new Float64Array(3 * N), G1 = new Float64Array(3 * N), Tg = new Float64Array(3 * N), X = new Float64Array(N * N);
  const T = [1, 1, 1], g3 = (3 * A.g) / (1 + A.g);
  for (let i = 0; i < N; i++) {
    const h = skyPsiAlt(i / (N - 1)), m = skyHorizonMu(h);
    for (let q = 0; q < 2 * ND; q++) {                 // directions above, then below the horizon, denser toward it; w = dω / 4π
      const up = q < ND, x = ((q % ND) + 0.5) / ND, span = up ? 1 - m : 1 + m, w = (span * x) / ND;
      const mu = up ? m + span * x * x : m - span * x * x, tE = up ? skyTopDist(h, mu) : skyGroundDist(h, mu);
      T.fill(1);
      for (let k = 0; k < K && tE > 0; k++) {
        const s0 = k / K, s1 = (k + 1) / K, sm = (k + 0.5) / K, dt = tE * (s1 * s1 - s0 * s0), a = skyAlt(h, mu, tE * sm * sm);
        const dR = Math.exp(-a / SKYLUT.hR), dM = Math.exp(-a / A.H), dO = skyOzone(a);
        const y = skyPsiV(a) * (N - 1), j = Math.min(N - 2, Math.floor(y)), p = y - j;
        for (let c = 0; c < 3; c++) {
          const ex = A.bR[c] * dR + A.bMt[c] * dM + A.bO[c] * dO, e = Math.exp(-ex * dt), t = (w * T[c] * (1 - e)) / ex;
          const v = t * (A.bR[c] * dR + A.bMi[c] * dM), v1 = t * A.bMi[c] * dM * g3 * mu, o = (c * N + i) * N + j;
          F[o] += v * (1 - p); F[o + 1] += v * p; F1[o] += v1 * (1 - p); F1[o + 1] += v1 * p; T[c] *= e;
          if (c === 1) { const vx = (t * A.bMi[1] * dM * g3 * (1 - mu * mu)) / 2; X[i * N + j] += vx * (1 - p); X[i * N + j + 1] += vx * p; }
          if (up && i === 0) { const u = 4 * Math.PI * mu, z = c * N + j; G[z] += u * v * (1 - p); G[z + 1] += u * v * p; G1[z] += u * v1 * (1 - p); G1[z + 1] += u * v1 * p; }
        }
      }
      if (!up) for (let c = 0; c < 3; c++) Tg[c * N + i] += w * T[c];
    }
  }
  return { F, F1, G, G1, Tg, X };
}
// Gauss–Jordan elimination of N rows [matrix | right-hand sides]
function skySolve(rows, N) {
  for (let i = 0; i < N; i++) {
    const p = rows[i], q = 1 / p[i], n = p.length;
    for (let k = i; k < n; k++) p[k] *= q;
    for (const r of rows) if (r !== p) { const f = r[i]; for (let k = i; k < n; k++) r[k] -= f * p[k]; }
  }
}
// Ψ: the diffuse light, averaged over all directions (rel, 1/sr). S is the beam spread over the sphere (S · p_u in eq. 6, the
// light turned forward still in it). F·S and the lit ground make the paper's L_2nd (eq. 5–6), and the series
// F·S + F²·S + … = (1 − F)⁻¹·F·S its Ψ (eq. 9–10), summed with the whole matrix, one per colour. The beam's own light also
// brings its first moment (F1). The fourth channel is how much more of the diffuse light the haze sends toward the sun's side of the
// sky, against Ψ (green; × the cosine of the azimuth in skyMarch): without it a low sun's haze is too even all round.
function skyPsiTable(A) {
  const W = SKYLUT.psiW, N = SKYLUT.psiH, d = new Float32Array(W * N * 4), { F, F1, G, G1, Tg, X } = skyPsiMatrix(A, N);
  const S = new Float64Array(3 * N * W), T = [0, 0, 0], col = [0, 0, 0], ys = Array.from({ length: W }, (_, s) => skyPsiSunY(s / (W - 1)));
  for (let s = 0; s < W; s++) {
    const y = ys[s], bS = skyMixB(A, skyLost(A, y));
    for (let i = 0; i < N; i++) {
      const h = skyPsiAlt(i / (N - 1)), k = skySunVis(h, y) / (4 * Math.PI);
      skyBeer(A, bS, skyFetch(A.col, skyColU(h, y), skyColV(h), col), T);
      for (let c = 0; c < 3; c++) S[(c * N + i) * W + s] = T[c] * k;
    }
  }
  for (let c = 0; c < 3; c++) {
    const rows = [];
    for (let i = 0; i < N; i++) {
      const r = new Float64Array(N + W), gr = (Tg[c * N + i] * SKYLUT.albedo[c]) / Math.PI;     // light from the ground per irradiance on it
      for (let j = 0; j < N; j++) {
        const f = F[(c * N + i) * N + j] + gr * G[c * N + j], f1 = F1[(c * N + i) * N + j] + gr * G1[c * N + j];
        r[j] = -f;
        for (let s = 0; s < W; s++) r[N + s] += (f + f1 * ys[s]) * S[(c * N + j) * W + s];
      }
      for (let s = 0; s < W; s++) r[N + s] += gr * 4 * Math.PI * S[c * N * W + s] * Math.max(0, ys[s]);
      r[i] += 1; rows.push(r);
    }
    skySolve(rows, N);
    for (let i = 0; i < N; i++) for (let s = 0; s < W; s++) d[(i * W + s) * 4 + c] = Math.max(0, rows[i][N + s]);
  }
  const rows = [];
  for (let i = 0; i < N; i++) {
    const r = new Float64Array(N + W);
    for (let j = 0; j < N; j++) { const x = X[i * N + j]; r[j] = -x; for (let s = 0; s < W; s++) r[N + s] += x * S[(N + j) * W + s] * Math.sqrt(1 - ys[s] * ys[s]); }
    r[i] += 1; rows.push(r);
  }
  skySolve(rows, N);
  for (let i = 0; i < N; i++) for (let s = 0; s < W; s++) { const o = (i * W + s) * 4; d[o + 3] = ((3 * A.g) / (1 + A.g)) * (rows[i][N + s] / Math.max(d[o + 1], 1e-20)); }
  return { d, W, H: N };
}

// ── One ray: [H20] eq. 1, 3 and 11, each step integrated exactly for an even step (as the paper asks for eq. 8) [GLSL] ──
// From height h, tMax metres along a ray with vertical component dy; ct = cosine of its angle to the sun. L: light scattered
// into the ray (rel, 1/sr); T: transmittance with the full extinction; C: the colour of that light, L over the share of the way
// that has closed, taken for the glow and the rest apart. The forward part of
// the haze's light (the glow) is dimmed by the full extinction. The rest (Rayleigh, the smooth part and Ψ) depends on what becomes
// of the light turned forward, and lost is the share of it that never comes back: skyLost for the sky; 1 in front of an object
// (near), so bMe dims it, which keeps the contrast of the MOR. The haze's own share is then raised with it, so that a level
// path in even light ends in the same light, but not on the way down to the dark ground.
function skyMarch(A, h, dy, sunY, ct, tMax, near, N = 30) {
  const L = [0, 0, 0], D = [0, 0, 0], T = [1, 1, 1], Td = [1, 1, 1], col = [0, 0, 0], B = [0, 0, 0], P = [0, 0, 0, 0];
  const { bMe, bMs, bMt, bMi, f } = A, pR = skyPhaseR(ct), pS = skySmooth(ct, A.g);
  const bT = near ? bMe : skyMixB(A, skyLost(A, dy)), bI = bMi.map((b, c) => b * (near ? lerp(1, bMe[c] / bMt[c], smoothstep(-0.1, 0.05, dy)) : 1));
  const side = (ct - dy * sunY) / Math.sqrt(Math.max(1e-9, 1 - sunY * sunY));                                // the ray toward the sun's azimuth
  const low = skyGlowLow(dy, sunY); let xv = 0;        // xv: haze column crossed so far
  for (let k = 0; k < N; k++) {                        // steps grow with the distance: t = tMax · s²
    const s0 = k / N, s1 = (k + 1) / N, sm = (k + 0.5) / N, t = tMax * sm * sm, dt = tMax * (s1 * s1 - s0 * s0);
    const a = skyAlt(h, dy, t), sy = ((SKYLUT.R + h) * sunY + t * ct) / (SKYLUT.R + a), vis = skySunVis(a, sy);     // the sun from there
    const dR = Math.exp(-a / SKYLUT.hR), dM = Math.exp(-a / A.H), dO = skyOzone(a);
    skyBeer(A, skyMixB(A, skyLost(A, sy)), skyFetch(A.col, skyColU(a, sy), skyColV(a), col), B); skyPsi(A, a, sy, P);
    const x = f * bMs[1], pM = f * Math.exp(-low * x * col[1]) * skyPeak(ct, skyGlowG(A.g, x * (col[1] + xv + 0.5 * dM * dt)));
    xv += dM * dt;
    for (let c = 0; c < 3; c++) {
      const r = A.bR[c] * dR, i = bI[c] * dM, ex = r + bMe[c] * dM + A.bO[c] * dO, exd = r + bT[c] * dM + A.bO[c] * dO;
      const e = Math.exp(-ex * dt), ed = Math.exp(-exd * dt);
      L[c] += (T[c] * vis * B[c] * bMs[c] * dM * pM * (1 - e)) / ex;
      D[c] += (Td[c] * Math.max(0, vis * B[c] * (r * pR + i * pS) + P[c] * (r + i * (1 + P[3] * side))) * (1 - ed)) / exd;
      T[c] *= e; Td[c] *= ed;
    }
  }
  return { L: L.map((x, c) => x + D[c]), T, C: L.map((x, c) => x / Math.max(1 - T[c], 1e-6) + D[c] / Math.max(1 - Td[c], 1e-6)) };
}
// Haze turns light by some 10° to 40° at a time, so near the horizon, with the dark ground below, a view gets a share of its light from
// the sky above it: under a low sun that sky is several times brighter, and yellower toward the sun. The share is upK behind a deep haze.
// It goes by all the haze along the ray, as if no ground ended it (with the haze up to the ground, the share and the picture jump at the
// horizon), and fades below the horizon. With the sun under −2° no sunlight reaches the haze, all its light comes down from the glow
// above, and in dense haze (at the eye) the share grows to twice as much. Fitted to the Monte Carlo reference. [GLSL]
function skyUp(A, h, dy, sunY) {
  const x = A.f * A.bMs[1] * skyFetch(A.col, skyColU(h, dy), skyColV(h), [0, 0])[1];
  const dusk = smoothstep(1.5e-4, 6e-4, A.bMe[1] * Math.exp(-h / A.H)) * (1 - smoothstep(-0.09, -0.035, sunY));
  return SKYLUT.upK * (1 + dusk) * (1 - Math.exp(-0.5 * x)) * (1 - smoothstep(0.2, 0.6, dy)) * Math.exp(-Math.max(0, skyHorizonMu(h) - dy) / SKYLUT.upDeep);
}
// The sky from height h along the unit vector d, without the sun's disc (rel): L above the horizon; below it the ray ends on the
// round Earth's ground, and L is the colour of the haze before it (skyMarch's C) and T what the haze lets through. The share skyUp
// of L is that of the ray upDeg above d, or above the horizon for a view below it. [GLSL]
function skyLook(A, h, d, sun, N = 30) {
  const ray = (d) => { const gd = skyGroundDist(h, d[1]), m = skyMarch(A, h, d[1], sun[1], clamp(v3dot(d, sun), -1, 1), gd < 0 ? skyTopDist(h, d[1]) : gd, false, N); return { ...m, L: gd < 0 ? m.L : m.C, open: gd < 0 }; };
  const m = ray(d), w = skyUp(A, h, d[1], sun[1]);
  if (w > 0) {
    const y = Math.max(d[1], skyHorizonMu(h)), q = Math.sqrt(1 - y * y), c = Math.cos(SKYLUT.upDeg * DEG), s = Math.sin(SKYLUT.upDeg * DEG), k = (q * c - y * s) / Math.max(Math.hypot(d[0], d[2]), 1e-4);
    const u = ray([d[0] * k, y * c + q * s, d[2] * k]);
    m.L = m.L.map((x, i) => lerp(x, u.L[i], w));
  }
  return m;
}
// Its radiance, with that of the ground (rel) behind the haze
function skyRadiance(A, h, d, sun, ground = [0, 0, 0], N = 30) {
  const { L, T, open } = skyLook(A, h, d, sun, N);
  return open ? L : L.map((x, c) => x * (1 - T[c]) + T[c] * ground[c]);
}

// ── Objects in the haze ──
// Transmittance from height h0 along the world vector v (m) in the flat world of the scene, by colour: hazeDepth for the haze
// and for the air. On a level path at the ground green is exactly exp(−ln20 · s / V), so 5 % is left at the visibility (5.5 % of
// the luminance, 8 % of the red, 2 % of the blue in dry haze). The airfield lights keep the green alone (hazeDepth with the same
// height of the haze, 60-lights.js), so a light is seen as far, and a PAPI has the same colours, at every quality level. [GLSL]
const skyPathT = (A, h0, v) => { const m = hazeDepth(1, h0, v, A.H), r = hazeDepth(1, h0, v, SKYLUT.hR); return A.bR.map((b, c) => Math.exp(-(A.bMe[c] * m + b * r))); };
// The colour of the haze in front of an object at distance dist along d (rel): pixel = object · T + colour · (1 − T).
// As the haze closes (T → 0) it goes over to `behind`, the sky itself along d, or at the horizon when d points at the ground,
// so that a far object ends in the sky it stands before. Down to a black ground from 300 m to 8 km the light is 0.94–1.14 of the
// reference with the sun at 60°, 0.88–1.16 at 6° and 0.82–1.10 at 2.5°. [GLSL skyFog]
function skyFogColor(A, h, d, sun, dist, behind = null, N = 30) {
  const { C, T } = skyMarch(A, h, d[1], sun[1], clamp(v3dot(d, sun), -1, 1), dist, true, N);
  return behind ? C.map((x, c) => lerp(x, behind[c], 1 - T[c])) : C;
}

// ── The sky-view table, [H20] §5.3: v = 0.5 at the horizon of height h, denser toward it on both sides, 1 straight up, 0
// straight down; u = angle from the sun's azimuth, 0…π (both halves of the sky are alike) ──
function skyViewUV(h, dy, cosAz) {                   // [GLSL]
  const lh = Math.asin(skyHorizonMu(h)), l = Math.asin(clamp(dy, -1, 1)) - lh;
  const s = Math.sqrt(Math.abs(l) / (Math.PI / 2 - Math.sign(l) * lh));
  return [Math.acos(clamp(cosAz, -1, 1)) / Math.PI, 0.5 + 0.5 * Math.sign(l) * s];
}
function skyViewDir(h, u, v) {                       // [dy, cosAz] [GLSL SKY_VIEW_PASS]
  const lh = Math.asin(skyHorizonMu(h)), s = 2 * v - 1;
  return [Math.sin(lh + Math.sign(s) * s * s * (Math.PI / 2 - Math.sign(s) * lh)), Math.cos(u * Math.PI)];
}

// ── From the physics to the page ──
// The light of a sun height on open ground (rel; kept for the last one asked): E the sky's irradiance, N that of skyNight (page), T
// what is left of the sunlight, k the page's radiance per rel, by colour. Two things the eye does to the light of a low sun are in k:
//   brightness  the page's exposure, 0.5 (15 / L)^0.36 (SkySystem.setSunDir), follows the light only in part, so a picture's brightness
//               would go as L^0.64. The light falls 40-fold from noon to a sun of 2.5°, and a hazy 07:00 came out as dark as nightfall.
//               The eye's brightness goes as the cube root of the light (Stevens' power law, exponent 0.33 for a 5° target in the
//               dark, https://en.wikipedia.org/wiki/Stevens%27s_power_law; that it holds for a whole daylit scene is an estimate). So
//               under dayL, the light of a sun at 45°, the light is raised until the picture follows that; above, it is the plain
//               sunE. By duskL it stops: an eye takes half an hour to get used to less, and without a stop the glow over the set sun
//               stays as bright until −12° and then goes out within two degrees (ค่าประมาณ).
//   white       under a sun below 5° the light on the ground is the sky's and bluer than sunlight (blue 1.4 times red at 2.5°), and the
//               eye takes the light it stands in for white (von Kries; the share D of CIECAM02 is 0.94 at 1,500 lx,
//               https://en.wikipedia.org/wiki/CIECAM02). So each colour is divided by that light's, to the power D = L / (L + lampL): 0.94
//               there too, and little at nightfall, when lamps and the screen itself set the white (an estimate, ค่าประมาณ). The
//               light of a higher sun is near white or yellower and stays as it is.
function skyDay(A, sunY) {
  if (A.day?.y !== sunY) {
    const sun = [0, sunY, -Math.sqrt(Math.max(0, 1 - sunY * sunY))], { E, N } = skyAmbient(A, sun);
    const T = skyBeer(A, A.bMe, skyFetch(A.col, skyColU(0, sunY), skyColV(0), [0, 0, 0]), [0, 0, 0]).map((x) => x * skySunVis(0, sunY));
    const W = E.map((x, c) => x + T[c] * Math.max(sunY, 0)), L = Math.max(lum(W), 1e-9), D = W[2] > W[0] ? L / (L + SKYLUT.lampL) : 0;
    const k = SKYLUT.sunE * Math.pow(Math.max(1, SKYLUT.dayL / Math.max(L, SKYLUT.duskL)), 1 - 1 / 3 / 0.64);
    A.day = { y: sunY, E, N, T, k: W.map((x) => k * Math.pow(x / L, -D)) };
  }
  return A.day;
}
const skyScale = (A, sunY) => skyDay(A, sunY).k;       // page radiance per rel, by colour (a uniform in GLSL)
// Page radiance of the night sky (the floor of skyFull) and of its analytic late dusk, which comes in from −3.3° to −8°, as the
// light of the physics runs out, and is gone at −17.5°. Away from the sun the physics runs out early: it has three quarters of the
// reference's light at −4.85° and half of it at −6° (5° to 20° up, 20 and 40 km), so a later start left that sky darkest at −5.5° and
// brighter again at −8°. The haze dims it: the even part by A.veil, the bright band along the horizon and the glow over the sun, far
// behind it, by the haze along the view from height h. Opposite the sun there is no band: that is the shadow of the Earth, and in the
// reference the sky is no brighter there than higher up. Without the city glow, which the page adds. [GLSL]
function skyNight(A, h, d, sun) {
  const sy = sun[1], late = smoothstep(-0.058, -0.14, sy) * smoothstep(-0.30, -0.02, sy), dy = Math.max(d[1], 0);
  const far = Math.exp(-A.bMt[1] * skyFetch(A.col, skyColU(h, d[1]), skyColV(h), [0, 0, 0])[1]);
  const az = (sun[0] * d[0] + sun[2] * d[2]) / Math.max(Math.hypot(sun[0], sun[2]) * Math.hypot(d[0], d[2]), 1e-9);      // cosine of the azimuth from the sun
  const v = late * A.veil * (1 + 2.5 * Math.pow(1 - dy, 3) * far * smoothstep(-1, 0, az)), glow = late * far * Math.pow(Math.max(0, az), 4) * Math.exp(-dy * 7);
  return [0.0016 + 0.010 * v + 0.22 * glow, 0.0024 + 0.022 * v + 0.09 * glow, 0.0048 + 0.060 * v + 0.03 * glow];
}
// The sky as the page draws it (page radiance), without disc, stars and city glow; ground as in skyRadiance
function skyPage(A, h, d, sun, ground, N) {
  const k = skyScale(A, sun[1]), n = skyNight(A, h, d, sun);
  return skyRadiance(A, h, d, sun, ground, N).map((x, c) => x * k[c] + n[c]);
}
// What the sky-view table of the page holds along d, [r, g, b, a]: above the horizon the sky of skyPage (a = 1), below it the
// colour of the haze in front of the round Earth's ground and the share a of it; the ground shows through with 1 − a. From 170 m under
// a low sun the light steps down at the horizon by 1–2 % in a 20 km day and by 3–13 % in 40 km; the reference has 2 % and 10 %.
// [GLSL SKY_VIEW_PASS]
function skyViewTexel(A, h, d, sun, N = 30) {
  const k = skyScale(A, sun[1]), n = skyNight(A, h, d, sun), { L, T, open } = skyLook(A, h, d, sun, N);
  return [...L.map((x, c) => x * k[c] + n[c]), open ? 1 : 1 - T[1]];
}
// Direct sunlight at height h (page irradiance across the beam), as sunColor: for the sun lamp, the clouds and the disc
function skySunLight(A, sunY, h = 0) {
  const T = skyBeer(A, A.bMe, skyFetch(A.col, skyColU(h, sunY), skyColV(h), [0, 0, 0]), [0, 0, 0]), k = skyScale(A, sunY), vis = skySunVis(h, sunY);
  return T.map((x, c) => x * k[c] * vis);
}
// Irradiance on an up-facing surface at height h from the sky: equal shares of the cosine-weighted dome, over half the azimuths.
// E the light of the physics (rel), N that of the night (page)
function skyAmbient(A, sun, NE = 12, NA = 12, N = 20, h = 0) {
  const E = [0, 0, 0], night = [0, 0, 0], az0 = Math.atan2(sun[0], -sun[2]), w = Math.PI / (NE * NA);
  for (let j = 0; j < NE; j++) for (let i = 0; i < NA; i++) {
    const y2 = (j + 0.5) / NE, q = Math.sqrt(1 - y2), az = az0 + ((i + 0.5) / NA) * Math.PI, d = [q * Math.sin(az), Math.sqrt(y2), -q * Math.cos(az)];
    const L = skyRadiance(A, h, d, sun, undefined, N), n = skyNight(A, h, d, sun);
    for (let c = 0; c < 3; c++) { E[c] += L[c] * w; night[c] += n[c] * w; }
  }
  return { E, N: night };
}
// The same in the page's light, as skyIrradianceUp
function skyIrradiance(A, sun, ...at) {
  const { E, N } = at.length ? skyAmbient(A, sun, ...at) : skyDay(A, sun[1]), k = skyScale(A, sun[1]);
  return E.map((x, c) => x * k[c] + N[c]);
}
// How far the clouds have closed above the haze, 0…1 (estimates, ค่าประมาณ): an overcast (WX_COVER.OVC, 19-weather.js) and nothing thinner,
// while the sun lights the sky. No sunbeam reaches the haze under it, so that haze takes the light of the cloud's underside and the
// sun's disc is gone (skyShut, 39-skylut.js); without this an overcast late in the day stood before a clear golden horizon, and rain in
// 2 to 3 km before a cream glow. It goes out toward fog, from 1,500 m down to 800 m: fog is white already, and with a vertical visibility
// the "cloud" is the fog itself. The height it reaches up to is the base of the layer (SkyLut.shut).
const skyClosed = (cover, visM, sunY) => smoothstep(0.75, 1, cover) * smoothstep(800, 1500, visM) * smoothstep(-0.16, -0.1, sunY);
// Everything SkySystem needs for a sun direction in the air A (about 2 ms): the sunlight and the sky's irradiance (page), the
// ground's radiance under them (rel, for skyRadiance), and the scale from rel to page radiance.
function skyLights(A, sun) {
  const scale = skyScale(A, sun[1]), sunCol = skySunLight(A, sun[1]), ambUp = skyIrradiance(A, sun);
  const ground = SKYLUT.albedo.map((a, c) => (a * (sunCol[c] * Math.max(sun[1], 0) + ambUp[c])) / (Math.PI * scale[c]));
  return { scale, sunCol, ambUp, ground };
}
