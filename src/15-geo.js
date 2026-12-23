// ───────────────────────── Don Mueang (VTBD): geodesy and AIP runway data (pure) ─────────────────────────
// Local frame: origin at the aerodrome reference point (ARP), n north / e east in metres, ground at d = 0.
// Source: AIP Thailand AD 2 VTBD (CAAT, AIRAC 29 OCT 2026, AMDT 11/26) — AD 2.2, 2.10, 2.12–2.15, 2.19. Runway, lighting and
// ILS values are unchanged since AIRAC 14 MAY 2026, and AIRAC 26 NOV and 24 DEC 2026 change nothing for VTBD (research
// round 5 §1 and 5D). The ARP keeps the 14 MAY 2026 value 135451.74N 1003620.49E (elevation 2.65 m) because AMDT 11/26
// rounds it to 135452N 1003620E (3 m). test/aip.test.mjs checks RWY_DATA against test/fixtures/aip_vtbd_current.json.
// Due 21 JAN 2027 (AMDT 01/27, not in force yet): new surveyed threshold coordinates, elevations and slopes, in
// test/fixtures/aip_vtbd_2027-01-21.json, whose `switch` lists what moves with RWY_DATA (03R/21L then measures 8.6 m
// more than its declared length).

const dms = (d, m, s) => d + m / 60 + s / 3600;
// `pub` is the ARP as this cycle publishes it (AD 2.2, rounded to whole seconds, 3 m): for reference only, the origin
// of the local frame and FIELD.elev stay the 14 MAY 2026 values above.
const ARP = { lat: dms(13, 54, 51.74), lon: dms(100, 36, 20.49), elev: 2.65, pub: { lat: dms(13, 54, 52), lon: dms(100, 36, 20), elev: 3 } };
// Magnetic variation (AD 2.2: 0°43′ W (2025), annual change 0°2′ E), degrees, east positive. Runway designators,
// localizer courses and charts are magnetic; the physics and the geometry stay true. The published figure is used as
// it stands (WMM2025 at the ARP: -0.724° in 2025.0, research 05-airport-city/5a-aip.md T-A20).
const MAGVAR = { deg: -43 / 60, year: 2025, annual: 2 / 60, text: '0°43′W' };
const magHeading = (trueDeg) => wrap360(trueDeg - MAGVAR.deg);
// a bearing as pilots write it: three digits, 000 for north, `dec` decimals (a radial: radialText below)
const brgText = (deg, dec = 0) => { const k = 10 ** dec; return (Math.round(wrap360(deg) * k) % (360 * k) / k).toFixed(dec).padStart(dec ? 4 + dec : 3, '0'); };
const GEO = (() => {
  const a = 6378137, f = 1 / 298.257223563, e2 = f * (2 - f), p = ARP.lat * DEG, s2 = Math.sin(p) ** 2;
  return { M: a * (1 - e2) / Math.pow(1 - e2 * s2, 1.5), N: a / Math.sqrt(1 - e2 * s2), cosp: Math.cos(p) };
})();
function llToNE(lat, lon) { return [(lat - ARP.lat) * DEG * GEO.M, (lon - ARP.lon) * DEG * GEO.N * GEO.cosp]; }
function neToLL(n, e) { return [ARP.lat + n / GEO.M * RAD, ARP.lon + e / (GEO.N * GEO.cosp) * RAD]; }

// PAPI (ICAO Annex 14 §5.3.5, 3° setting): four units on the left of each landing threshold, the inner one 15 m outside
// the runway edge and 9 m apart, light centre PAPI_GEOM.h above the ground (the light sprites in 60-lights.js use it).
// Settings from the inner unit outward: 3°30′, 3°10′, 2°50′, 2°30′. How far past the threshold they stand is
// RWY_END[id].papi, one of three sitings (below and setPapiSiting in 20-flight.js).
const PAPI_GEOM = { h: 0.64, off: [15, 24, 33, 42], ang: [3.5, 3 + 10 / 60, 2 + 50 / 60, 2.5] };
// AIP AD 2.14 publishes MEHT but not the PAPI distance, so the distance is an estimate (ค่าประมาณ) solved from MEHT in
// the same geometry the sim draws and colours: an eye on the centre line at MEHT over the threshold sees the 2°50′ unit
// (33 m outside the edge, light at h) at the angle `ang`. Which angle is a siting choice (research round 3,
// docs/research/03-airliners/05-airport-geometry.md §3.5.8, conflicts 2 and 3, task R3-7; setPapiSiting in 20-flight.js):
//   aip (default) 2°50′, the angle of unit B itself: the eye sits on the lower edge of the on-slope signal. DGAC/STAC,
//     Guide technique PAPI (Jan 2017) §5.4.4: "(θ-10') est l'angle de calage de l'unité B" [D24].
//   tc 2°48′ = B − 2′: Transport Canada, AC 302-009 Precision Approach Path Indicator Harmonization with Instrument
//     Landing System, Issue 01 (29 Oct 2010), https://tc.canada.ca/sites/default/files/migrated/ac_302_009.pdf [D23]:
//     "D = (EWH + WTH)/tan(M)", "the angle M is B minus 2 minutes of arc"; its worked example, 20 m / tan M = 408.9 m,
//     reproduces only with 2°48′. The PAPI stands 4.6 to 5.2 m farther from the threshold than with 2°50′. This is
//     the research's conflict 2 (which angle sets the distance from MEHT). Research test T-D-07 is a separate check:
//     the distance fixed and the lower edge of the on-slope moved from 2°50′ to 2°48′ (test/papi.test.mjs P-11).
//   ils (the PAPI's 3° line on the trainer's eye path) needs the aircraft, so it is solved in 20-flight.js.
const PAPI_MEHT_ANG = { aip: 2 + 50 / 60, tc: 2 + 48 / 60 };
function papiFromMEHT(ft, w, ang = PAPI_GEOM.ang[2]) {
  const r = (ft * FT - PAPI_GEOM.h) / Math.tan(ang * DEG), t = w / 2 + PAPI_GEOM.off[2];
  return Math.round(Math.sqrt(r * r - t * t) * 10) / 10;
}

// thrElev (m above mean sea level) is the surveyed value of AIRAC 14 MAY 2026: AMDT 11/26 rounds THR 03R to 1 m (from
// 1.49) and THR 21L to 1.9 (from 1.92). The issue of 21 JAN 2027 gives decimals 1.5 (03L), 1.3 (21R), 1 (03R, still
// rounded) and 1.9 m (21L): 2.0 of 03L and 21R was 0.5 and 0.7 m high. Physics stays on the flat ground (FIELD.elev).
// `declared` TORA/TODA/ASDA/LDA in metres (AD 2.13). `gp` and `dme` are the antenna coordinates of AD 2.19 (the DME of
// 21R and 21L stands with the glide path, that of 03L with the localizer).
const THR_ELEV_SRC = 'AIP รอบ 14 พ.ค. 2026';   // the issue the page names beside thrElev
const RWY_DATA = [
  {
    id: '03L/21R', w: 60, cl: true, conc: [217, 122],
    ends: [
      { id: '03L', thr: [dms(13, 53, 49.24), dms(100, 35, 45.38)], thrElev: 2.0, declared: { tora: 3700, toda: 3850, asda: 3700, lda: 3700 }, als: 'SALS420', tdz: false, mehtFt: 71.85,
        appr: { kind: 'ILS', ident: 'IBKD', freq: '109.7', cat: 'I', loc: [dms(13, 55, 43.8), dms(100, 36, 49.7)], gp: [dms(13, 53, 56.4), dms(100, 35, 54.0)], dme: [dms(13, 55, 44.8), dms(100, 36, 47.5)], rdhFt: 55 } },
      { id: '21R', thr: [dms(13, 55, 34.87), dms(100, 36, 44.62)], thrElev: 2.0, declared: { tora: 3700, toda: 3850, asda: 3700, lda: 3700 }, als: 'CAT2', tdz: true, mehtFt: 65.42,
        appr: { kind: 'ILS', ident: 'IBKK', freq: '109.3', cat: 'II', loc: [dms(13, 53, 40.6), dms(100, 35, 40.6)], gp: [dms(13, 55, 23.4), dms(100, 36, 42.8)], dme: [dms(13, 55, 23.4), dms(100, 36, 42.8)], rdhFt: 54 } },
    ],
  },
  {
    id: '03R/21L', w: 45, cl: false, conc: [0, 0],
    ends: [
      { id: '03R', thr: [dms(13, 53, 58.45), dms(100, 36, 5.50)], thrElev: 1.49, declared: { tora: 3500, toda: 3650, asda: 3500, lda: 3500 }, als: 'SALS300', tdz: false, mehtFt: 63.35,
        appr: { kind: 'RNP', ident: 'RNP 03R', tchFt: 50 } },   // AD 2.24 chart RNAV/RNP RWY 03R: VPA 3.00°, TCH 50 ft
      { id: '21L', thr: [dms(13, 55, 28.33), dms(100, 36, 55.97)], thrElev: 1.92, declared: { tora: 3500, toda: 3650, asda: 3500, lda: 3150 }, disp: 350, als: 'CAT1', tdz: false, mehtFt: 63.81,
        appr: { kind: 'ILS', ident: 'IDMG', freq: '110.3', cat: 'I', loc: [dms(13, 53, 51.8), dms(100, 36, 1.8)], gp: [dms(13, 55, 21.2), dms(100, 36, 47.4)], dme: [dms(13, 55, 21.2), dms(100, 36, 47.4)], rdhFt: 53 } },
    ],
  },
];

// Derived geometry per runway and per landing direction.
const RUNWAYS = RWY_DATA.map((r) => {
  const [A, B] = r.ends;
  const tA = llToNE(...A.thr), tB = llToNE(...B.thr);
  const dn = tB[0] - tA[0], de = tB[1] - tA[1], L = Math.hypot(dn, de), u = [dn / L, de / L];
  const dispA = A.disp || 0, dispB = B.disp || 0;
  // physical pavement ends (s measured from the low end along u)
  const p0 = [tA[0] - u[0] * dispA, tA[1] - u[1] * dispA], len = L + dispA + dispB;
  return { id: r.id, w: r.w, cl: r.cl, conc: r.conc, p0, u, r: [-u[1], u[0]], len, hdg: wrap360(Math.atan2(u[1], u[0]) * RAD), ends: [A.id, B.id], sThr: [dispA, dispA + L] };
});

const RWY_END = {};
RWY_DATA.forEach((r, ri) => r.ends.forEach((E, k) => {
  const R = RUNWAYS[ri];
  const sgn = k === 0 ? 1 : -1;
  const u = [R.u[0] * sgn, R.u[1] * sgn];
  const thr = llToNE(...E.thr);
  const far = k === 0 ? [R.p0[0] + R.u[0] * R.len, R.p0[1] + R.u[1] * R.len] : R.p0.slice();
  const lda = Math.hypot(far[0] - thr[0], far[1] - thr[1]);
  const along = (p) => (p[0] - thr[0]) * u[0] + (p[1] - thr[1]) * u[1];
  const a = E.appr;
  let aim, locDist;
  if (a.kind === 'ILS') {
    aim = (a.rdhFt * FT) / Math.tan(3 * DEG);
    locDist = along(llToNE(...a.loc));
  } else {
    aim = (a.tchFt * FT) / Math.tan(3 * DEG);
    locDist = lda + 300;   // virtual lateral reference for the RNP final segment
  }
  // PAPI distance from the threshold: `papi` is the one in use (setPapiSiting in 20-flight.js sets it and adds `ils`),
  // `papiSites` holds each siting
  const papiSites = { aip: papiFromMEHT(E.mehtFt, R.w, PAPI_MEHT_ANG.aip), tc: papiFromMEHT(E.mehtFt, R.w, PAPI_MEHT_ANG.tc) };
  // the glide-path antenna in the runway end's frame (s past the threshold, t right of the centre line): the mast
  const gp = a.gp ? llToNE(...a.gp) : null;
  const gpST = gp ? [along(gp), (gp[0] - thr[0]) * -u[1] + (gp[1] - thr[1]) * u[0]] : null;
  RWY_END[E.id] = {
    thrElev: E.thrElev, declared: E.declared, gpST,
    id: E.id, rwy: R, ri, k, u, r: [-u[1], u[0]], thr, far, lda, w: R.w, hdg: wrap360(Math.atan2(u[1], u[0]) * RAD),
    disp: E.disp || 0, als: E.als, tdz: E.tdz, papi: papiSites.aip, papiSites, meht: E.mehtFt * FT, appr: a, aim, locDist,
    gpAntenna: gpST ? gpST[0] : null,
  };
}));

// Wind cones (AD 2.15): WDI 1 is 375 m in from THR 21R and 179 m from its centre line; WDI 2 is left of THR 21L, 158 m
// from the centre line. No along-runway distance is published for WDI 2: abeam the threshold (s = 0, owner decision
// OD-WDI, as the text reads). Positions [e, n].
const WDI = [{ end: '21R', s: 375, left: 179 }, { end: '21L', s: 0, left: 158 }];
const WDI_POS = WDI.map(({ end, s, left }) => {
  const E = RWY_END[end];
  return [E.thr[1] + E.u[1] * s - E.r[1] * left, E.thr[0] + E.u[0] * s - E.r[0] * left];
});

// Obstacles of AIP AD 2.10 (circling areas and the aerodrome; the approach and take-off areas are NIL), AIRAC 29 OCT
// 2026: the published position, the height above ground `hgt` (m) and the marking; all five are lighted. No name, owner
// or use is given. What the scene draws there is generic (OBSTACLE_SIZE in 17-siting.js).
const OBSTACLES = [
  ['mast70', 'mast', 70, true, dms(13, 53, 7.9), dms(100, 33, 51.1)],
  ['mast61', 'mast', 61, true, dms(13, 54, 53.0), dms(100, 37, 9.8)],
  ['bld78', 'building', 78, true, dms(13, 53, 39.0), dms(100, 33, 41.6)],
  ['bld87', 'building', 87, false, dms(13, 52, 12.8), dms(100, 34, 3.1)],
  ['bld50', 'building', 50, false, dms(13, 57, 11.1), dms(100, 37, 15.0)],
].map(([id, type, hgt, marked, lat, lon]) => { const [n, e] = llToNE(lat, lon); return { id, type, hgt, marked, e, n }; });

// DVOR/DME BKK (AD 2.19). `antH` is the DME antenna above ground: the AIP gives its elevation above mean sea level, 0 m in
// this cycle (not usable) and 16.58 m in the 2021 issue (research round 5, 5a-aip.md), less the field's elevation here:
// 13.9 m, an estimate (ค่าประมาณ).
const DVOR = (() => {
  const [n, e] = llToNE(dms(13, 53, 36.7), dms(100, 35, 46.3));
  return { ident: 'BKK', freq: '117.7', ch: '124X', antH: 16.58 - ARP.elev, e, n };
})();
// What a receiver shows at (n, e), h metres above ground: the radial (magnetic bearing FROM the station, degrees) and
// the DME distance (slant range, NM). AD 2.19 gives no declination for the station: MAGVAR is used, so the radial is an
// estimate (ค่าประมาณ), up to 1.7° more than the AIP's own at the two VOR checkpoints of AD 2.8.
// ENR 4.1 (eAIP of 26 NOV 2026, checked 2026-12-23) gives none either: no VAR for BKK.
function dvorReadout(n, e, h = 0) {
  const dn = n - DVOR.n, de = e - DVOR.e;
  return { radial: magHeading(Math.atan2(de, dn) * RAD), dme: Math.hypot(dn, de, h - DVOR.antH) / NM };
}
const radialText = (deg) => `R-${brgText(deg).replace('000', '360')}`;   // radials run from R-001 to R-360
