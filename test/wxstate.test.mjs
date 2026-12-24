// Weather state src/19-weather.js (plan items B10 and B11; research round 4, docs/research/04-weather.md §2, §3, §6.4, §6.8, §8,
// §9 `presets`, tests ATM-11, CLM-3, CLM-4, WND-1…WND-3, WND-10, VIS-4…VIS-7, CLD-1 and MET-1…MET-4, MET-7, MET-8 of §10).
// Expected values and tolerances are the research's unless a line says otherwise ("own pin" = measured on this code).
// The copied climate tables are compared with docs/research/data/vtbd-metar-climo.json and with the JSON block of §9, the
// scenes with its presets, the reports with those printed in §3.2 (read from the file; no other archive report is here,
// the rest are invented). Then the state itself (every key, ranges, the code rules of §3.3) for scenes, statistics, random days,
// pasted reports, edits and 3,000 seeded fuzz texts; the hand-over to the simulator (air, wind, varying wind, sky cover);
// calm-to-15 kt autolands of the four scenes; and the page: the panel of src/86-wxui.js on a small stand-in for the DOM, and
// the functions of src/90-app.js that use the state, cut out of the file and run on it.
// Run: node --test test/wxstate.test.mjs (about 12 s, most of it the autolands and about 160,000 random days)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M, AIRCRAFT_CARD } from './harness.mjs';
const { WX_NORMALS, WX_TS, WX_PM25, WX_HOURLY, WX_MONTHLY, WX_VIS_MEDIAN, WX_COVER, WX_VAR_TAU, WX_SCENES, WX_MONTH_TH, WX_DEFAULT,
  windOnRunway, runwayInUse, runwayWhy, hazeBeta, hazeMor, hazePm25, lclM, sceneState, climoState, metarState, readReport, parseMetar, metarRvrFor, metarGustSigmaKt,
  wxEdit, wxW20, wxCeilingFt, wxAir, wxWind, wxWindRange, wxWindVar, wxText, wxCodeTh, wxWindTh, wxWindCode, wxClock, wxVisTh, wxTimeTh, wxNotDrawn, wxError,
  Flight, Wind, SCENARIOS, RWY_END, setActiveRunway, relHumidity, airDensity, fieldPressure, densityAltitudeFt, FIELD, KT, FT } = M;
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const near = (got, exp, tol, what) => assert.ok(Math.abs(got - exp) <= tol, `${what}: ${got} (expect ${exp} ± ${tol})`);
const sum = (a) => a.reduce((x, y) => x + y, 0);
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function rngOf(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }   // mulberry32

const REPORT = read('docs/research/04-weather.md'), CLIMO = JSON.parse(read('docs/research/data/vtbd-metar-climo.json'));
const P9 = JSON.parse(REPORT.slice(REPORT.indexOf('## 9.')).match(/```json\n([\s\S]*?)\n```/)[1]);   // the parameter block of §9
const H21 = P9.site.rwyTrue_deg['21'];                                                             // 208.56° true (AIP)
const REF = Date.UTC(2025, 1, 3, 1, 0);   // the clock of the pasted reports of February 2025 (3 Feb, 08:00 in Bangkok)
const REF_SEP = Date.UTC(2024, 8, 2, 23, 0);
const paste = (t, ref = REF) => { const r = readReport(t, ref); assert.equal(r.error, null, `${t}: ${r.error}`); return r; };

// ── What every state must hold ──
const KEYS = Object.keys(sceneState('ts_sep_evening'));
const WX_CODE = /^(\+|-|VC)?(MI|BC|PR|DR|BL|SH|TS|FZ)?(DZ|RA|SN|SG|PL|GR|GS|UP|BR|FG|FU|VA|DU|SA|HZ|PO|SQ|FC|SS|DS)*$/;
const leaves = (o, path = '') => (o !== null && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => leaves(v, `${path}.${k}`)) : [[path, o]]);
function checkState(s, what = s.id) {
  const ok = (c, m) => assert.ok(c, `${what}: ${m} ${JSON.stringify(s).slice(0, 700)}`), within = (x, a, b, m) => ok(Number.isFinite(x) && x >= a && x <= b, `${m} ${x}`);
  assert.deepEqual(Object.keys(s), KEYS, `${what}: keys`);
  for (const [p, v] of leaves(s)) { ok(v !== undefined, `${p} undefined`); if (typeof v === 'number') ok(Number.isFinite(v), `${p} not finite`); }
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, `${what}: plain data`);
  within(s.month, 1, 12, 'month'); within(s.day, 1, 31, 'day'); within(s.localMin, 0, 1439, 'localMin'); ok(Number.isInteger(s.localMin), 'whole minute');
  within(s.qnh_hPa, 870, 1085, 'QNH'); within(s.oat_C, -60, 60, 'T'); within(s.dew_C, -60, s.oat_C, 'Td'); within(s.haze.rh, 0, 100, 'RH'); within(s.haze.pm25, 0, 1e5, 'PM2.5');
  within(s.wind.fromDeg, 0, 360, 'direction'); within(s.wind.kt, 0, 40, 'wind'); within(s.turbulence.W20kt, 0, 45, 'W20'); within(s.visibility_m, 50, 40000, 'visibility');
  if (s.wind.gustKt !== null) ok(s.wind.gustKt > s.wind.kt && s.wind.gustKt <= 60, 'gust');
  assert.deepEqual(s.turbulence.thermal, { wStar: 0, zi: 0 }); assert.deepEqual(s.hazards, { microburst: null });   // plans H4 and H1
  for (const c of [...s.wx, ...s.recent]) ok(WX_CODE.test(c) && c, `code ${c}`);
  // imc: ICAO Annex 2 §4.2 and AIP Thailand ENR 1.2 §2 (no VFR landing in a control zone under 5 km or a 1,500 ft ceiling)
  assert.equal(s.imc, s.visibility_m < 5000 || wxCeilingFt(s) < 1500, `${what}: imc`); assert.equal(M.wxImc(s), s.imc, `${what}: with the bases of the statistics the picture says the same`);
  assert.deepEqual({ ...wxW20(s), thermal: { wStar: 0, zi: 0 } }, s.turbulence, `${what}: turbulence follows from the state`);
  for (const r of wxText(s)) ok(r.key && r.label && typeof r.value === 'string' && r.value && !/undefined|null|NaN|Infinity|\[object/.test(r.value), `text ${JSON.stringify(r)}`);
  return s;
}
// §3.3: FG under 1,000 m, BR 1,000–5,000 m, HZ and FU at most 5,000 m, 5,000 m or less never without a cause (our own states only:
// a pasted report keeps the observer's codes)
function checkCodes(s, what) {
  const v = s.visibility_m, has = (c) => s.wx.includes(c), m = `${what}: ${v} m ${s.wx}`;
  if (has('FG')) assert.ok(v < 1000, m);
  if (has('BR')) assert.ok(v >= 1000 && v <= 5000, m);
  if (has('HZ') || has('FU')) assert.ok(v <= 5000, m);
  if (v < 5000) assert.ok(s.wx.length > 0, m);
}
// Many random days: the codes, Td ≤ T and still saturated air in fog of every one, all the rest of every tenth (for the run time)
const checkDays = (D, what) => D.forEach((s, i) => { checkCodes(s, what); assert.ok(s.dew_C <= s.oat_C, `${what}: Td ${s.dew_C} > T ${s.oat_C}`);
  if (s.wx.includes('FG')) assert.ok(s.wind.kt <= 5 && s.dew_C === s.oat_C, `${what}: fog with ${s.wind.kt} kt, ${s.oat_C}/${s.dew_C} °C`);
  if (!s.wx.length) assert.ok(s.dew_C < s.oat_C && s.visibility_m >= 6000, `${what}: ${s.oat_C}/${s.dew_C} °C, ${s.visibility_m} m and no weather code`);   // saturated air or 5,000 m has a cause
  assert.ok(s.dew_C <= 32, `${what}: Td ${s.dew_C} °C`);   // the hourly means stay under 25.5 °C; the first version drew up to 38
  if (i % 10 === 0) checkState(s, what);
});

test('19-weather.js is DOM-free and its top level needs nothing of the files after it (20-flight.js, 21-metar.js)', () => {
  const src = read('src/19-weather.js'); assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /\b(document|window|THREE|localStorage|innerHTML|fetch|Math\.random)\b/);
  assert.equal(typeof new Function(`"use strict";\n${['10-atmo', '15-geo', '17-siting', '18-keys'].map((f) => read(`src/${f}.js`)).join('\n')}\n${src}\nreturn climoState;`)(), 'function');
});

// ── Climate (§2, §9 `climo`, §10.6) ──
test('ATM-11 the year: rain 1,474.3 mm ± 0.05, 75.4 thunderstorm days ± 0.05, 1,480 thunderstorm hours', () => {
  near(sum(WX_NORMALS.precip_mm), 1474.3, 0.05, 'Σ precip mm'); near(sum(WX_TS.days), 75.4, 0.05, 'Σ TS days'); assert.equal(sum(WX_TS.hourCount), 1480);
});
test('the climate tables are those of §9 and of vtbd-metar-climo.json, number for number', () => {
  assert.deepEqual(WX_NORMALS, { tmax: P9.climo.tmax_C, tmin: P9.climo.tmin_C, precip_mm: P9.climo.precip_mm });
  assert.deepEqual(WX_TS, { days: P9.wx_iem_2016_2025.tsDays, hourCount: P9.wx_iem_2016_2025.tsHourOfDayCount_LT });
  assert.deepEqual(WX_PM25, P9.haze.pm25Monthly_ugm3);
  const h = CLIMO.hourly, mo = (f) => CLIMO.monthly.map(f);
  assert.deepEqual(mo((m) => m.month), seq(12, (i) => i + 1)); assert.ok(WX_MONTHLY.rose.every((m) => m.length === 12 && m.every((r) => r.length === 6)));
  assert.deepEqual(WX_HOURLY, { T: h.T_mean, Td: h.Td_mean, kt: h.wind_mean_kt, from: h.wind_vector_from_deg, steady: h.wind_vector_steadiness, low5: h.vis_lt5000_pct,
    br: h.BR_pct, hz: h.HZ_pct, ra: h.RA_pct, ts: h.TS_pct });
  const sectors = ['N', '030', '060', 'E', '120', '150', 'S', '210', '240', 'W', '300', '330'];
  assert.deepEqual(WX_MONTHLY, { tmax: mo((m) => m.Tmax_mean), tmaxP95: mo((m) => m.Tmax_p95), qnh: mo((m) => m.qnh_mean), qnhP05: mo((m) => m.qnh_p05), qnhP95: mo((m) => m.qnh_p95),
    calm: mo((m) => m.wind.calm_pct), vrb: mo((m) => m.wind.vrb_pct), head03: mo((m) => m.runway.headwind_on_03_pct), low5: mo((m) => m.vis.lt5000_pct),
    low3: mo((m) => m.vis.lt3000_pct), low1500: mo((m) => m.vis.lt1500_pct), low1000: mo((m) => m.vis.lt1000_pct), noCloud: mo((m) => m.cloud.no_cloud_reported_pct),
    base: mo((m) => m.cloud.lowest_base_ft.median), rose: mo((m) => sectors.map((s) => m.wind.rose12_pct[s])) });
  const v = CLIMO.vis_by_phenomenon_m;
  assert.deepEqual(WX_VIS_MEDIAN, { FG: v.FG.median, '+RA': v.plusRA.median, BR: v.BR.median, HZ: v.HZ.median, TS: v.TS.median, RA: v.RA.median });
});
test('CLM-3 the typical day picks the runway of the season: December RWY 03 (90.5 % headwind on 03), July RWY 21 (89.3 %)', () => {
  near(WX_MONTHLY.head03[11], 90.5, 0.05, 'December, headwind on 03 %'); near(100 - WX_MONTHLY.head03[6], 89.3, 0.05, 'July, headwind on 21 %');
  assert.equal(wxText(climoState(7, 0)).find((r) => r.key === 'rwyShare').value, 'RWY 03 10.7% · RWY 21 89.3% ของรายงานที่ลมมีทิศ');
  // the page's rule (03L only above 3 kt of headwind on it) at every hour of the two months
  for (let h = 0; h < 24; h++) assert.deepEqual([12, 7].map((m) => runwayInUse(climoState(m, h * 60).wind)), ['03L', '21R'], `${h} LT`);
});
test('CLM-4 January 07 LT, 10,000 random days: visibility < 5,000 m 20.2 ± 1.0 %; every day consistent', () => {
  const rng = rngOf(4), D = seq(10000, () => climoState(1, 7 * 60, { rng }));
  // one standard deviation of 10,000 draws is 0.4 %: this seed gives 21.0, 300,000 draws gave 20.17 (the table's hour is 20.19)
  near(D.filter((s) => s.visibility_m < 5000).length / 100, 20.2, 1.0, '% under 5,000 m');
  checkDays(D, 'January day');
});
test('random days keep the shares of the tables: low visibility, rain, thunderstorm by hour; calm, VRB and 03 headwind by month', () => {
  const N = 6000, rng = rngOf(11), sd4 = (p) => 4 * Math.sqrt(Math.max(p, 0.2) * (100 - p) / N);   // four standard deviations of a share of N
  for (const [mi, h] of [[8, 15], [4, 18], [9, 13], [11, 7], [1, 0]]) {
    const D = seq(N, () => climoState(mi + 1, h * 60 + 20, { rng })), share = (f) => 100 * D.filter(f).length / N, at = `month ${mi + 1}, ${h} LT`;
    const cmp = (name, f, exp) => near(share(f), exp, sd4(exp), `${at} ${name} %`);
    cmp('vis < 5,000 m', (s) => s.visibility_m < 5000, WX_HOURLY.low5[mi][h]);
    cmp('rain', (s) => s.wx.some((c) => c.includes('RA')), WX_HOURLY.ra[mi][h]);
    cmp('thunderstorm', (s) => s.wx.some((c) => c.includes('TS')), WX_HOURLY.ts[mi][h]);
    cmp('calm', (s) => s.wind.kt === 0, WX_MONTHLY.calm[mi]);
    cmp('VRB', (s) => s.wind.vrb, WX_MONTHLY.vrb[mi]);
    cmp('BR', (s) => s.wx.includes('BR'), WX_HOURLY.br[mi][h]);
    cmp('HZ', (s) => s.wx.includes('HZ'), WX_HOURLY.hz[mi][h]);
    // headwind on 03 among the winds with a direction (the JSON's definition); the 30° sectors are spread over 10° steps: ± 4
    const dir = D.filter((s) => s.wind.kt > 0 && !s.wind.vrb), on03 = (s) => windOnRunway(s.wind.fromDeg, 1, 28.56).head > 0;
    near(100 * dir.filter(on03).length / dir.length, WX_MONTHLY.head03[mi], 4, `${at} headwind on 03 %`);
    near(sum(D.map((s) => s.qnh_hPa)) / N, WX_MONTHLY.qnh[mi], 0.2, `${at} mean QNH`);
    checkDays(D, at);
  }
  assert.deepEqual(climoState(9, 900, { rng: rngOf(3) }), climoState(9, 900, { rng: rngOf(3) }), 'the same generator gives the same day');
});
test('random days over the whole year (300 for each month and hour): BR and HZ by month, crosswind of 10 and 15 kt or more, the mean wind of every hour', (t) => {
  const N = 300, rng = rngOf(12), sd4 = (p, n) => 4 * Math.sqrt(Math.max(p, 0.05) * (100 - p) / n); let x10 = 0, x15 = 0, worst = 0;
  for (let mi = 0; mi < 12; mi++) {
    const D = seq(24, (h) => seq(N, () => climoState(mi + 1, h * 60 + 15, { rng })));
    for (const [c, tab] of [['BR', WX_HOURLY.br], ['HZ', WX_HOURLY.hz]]) near(100 * D.flat().filter((s) => s.wx.includes(c)).length / (24 * N), sum(tab[mi]) / 24, sd4(sum(tab[mi]) / 24, 24 * N), `month ${mi + 1} ${c} %`);
    D.forEach((d, h) => { worst = Math.max(worst, Math.abs(sum(d.map((s) => s.wind.kt)) / N - WX_HOURLY.kt[mi][h])); });
    for (const s of D.flat()) if (!s.wind.vrb) { const x = Math.abs(windOnRunway(s.wind.fromDeg, s.wind.kt, 28.56).cross); if (x >= 10) x10++; if (x >= 15) x15++; }
    checkDays(D.flat(), `month ${mi + 1}`);
  }
  // the JSON's own shares of the reports, mean of the months: 1.70 and 0.095 %; a speed uniform in its class gave 3.4 and 0.55 (§2.6)
  const year = (k) => sum(CLIMO.monthly.map((m) => m.runway[k])) / 12, pct = (n) => 100 * n / (12 * 24 * N); t.diagnostic(`crosswind ≥ 10 kt ${pct(x10).toFixed(2)} %, ≥ 15 kt ${pct(x15).toFixed(3)} %, mean wind of an hour within ${worst.toFixed(2)} kt`);
  near(pct(x10), year('xw_mean_ge10_pct'), 0.3, 'crosswind ≥ 10 kt %'); near(pct(x15), year('xw_mean_ge15_pct'), 0.06, 'crosswind ≥ 15 kt %'); assert.ok(worst < 1.6, `mean wind of an hour ${worst} kt off the table`);   // own pins; one standard deviation of an hour's mean is about 0.2 kt
});
test('random rain cools the air to about its wet bulb, not to the dew point of a dry afternoon; April nights are not hot; + is heavy rain', () => {
  // January to March 15 LT: colder on average than the month's mean daily minimum (20.5, 22.2 and 24.5 °C) in the first version
  for (const m of [1, 2, 3]) { const rng = rngOf(m), R = seq(8000, () => climoState(m, 915, { rng })).filter((s) => s.wx.some((c) => c.includes('RA'))), T = sum(R.map((s) => s.oat_C)) / R.length;
    assert.ok(R.length > 50 && T >= WX_NORMALS.tmin[m - 1] && T < WX_HOURLY.T[m - 1][15], `month ${m}: ${R.length} rain days, mean ${T} °C`); }
  // the wet season keeps the 27/25 °C-like air of the rain reports of §3.2 ก
  const rng = rngOf(9), R = seq(4000, () => climoState(9, 1215, { rng })).filter((s) => s.wx.some((c) => c.includes('RA'))), mean = (f) => sum(R.map(f)) / R.length;
  near(mean((s) => s.oat_C), 27, 1, 'September rain T'); near(mean((s) => s.dew_C), 25, 1, 'September rain Td');
  for (const s of R) assert.equal(s.wx.some((c) => c.startsWith('+')), s.visibility_m < 3000, `${s.wx} ${s.visibility_m} m`); assert.ok(R.some((s) => s.wx[0].startsWith('-') && s.visibility_m >= 7000));
  // mist and fog on a hot afternoon (the first draws forced: low visibility, BR, then the fog class) cool the air too: Td was up to 38 °C
  for (const [head, code] of [[[0, 0, 0], 'BR'], [[0, 0, 0, , , , , 0.999999], 'FG']]) for (let i = 0; i < 200; i++) {
    const r = rngOf(i); let k = 0; const s = climoState(4, 855, { rng: () => head[k++] ?? r() }); if (code === 'BR' && s.wx.includes('FG')) continue;
    assert.ok(s.wx.includes(code) && s.dew_C <= 30 && s.oat_C <= 32, `April 14:15 ${s.wx} ${s.oat_C}/${s.dew_C} °C`);
  }
  const q = rngOf(3), A = seq(5000, () => climoState(4, 195, { rng: q })); assert.ok(A.filter((s) => s.oat_C >= 32).length / 50 < 2, 'April 03 LT: 32 °C or more under 2 % (hourly mean 28.4)');
});
test('the typical day: hourly means at hh:15, linear in between and round midnight, wind through north, sane at every month and hour', () => {
  const s = climoState(4, 15 * 60 + 15);
  near(s.oat_C, 34.5, 1e-9, 'April 15:15 T'); near(s.dew_C, 23.0, 1e-9, 'April 15:15 Td'); assert.equal(s.wind.kt, 8); assert.equal(s.qnh_hPa, 1008.8);
  // half way from 23:15 to 00:15 (26.4 and 25.9 °C in January), and just across midnight
  assert.equal(climoState(1, 23 * 60 + 45).oat_C, 26.2); near(climoState(1, 1439).oat_C, climoState(1, 0).oat_C, 0.1, 'no step at midnight');
  // January 18:15 LT is from 047°, 19:15 from 339°: half way through north, not through 193°
  const n = climoState(1, 18 * 60 + 45).wind.fromDeg; assert.ok(n >= 340 || n <= 50, `January 18:45 from ${n}°`);
  for (let m = 1; m <= 12; m++) for (let t = 0; t < 1440; t += 30) {
    const c = checkState(climoState(m, t), `typical day ${m} ${t}`); checkCodes(c, `typical day ${m} ${t}`);
    assert.ok(c.visibility_m >= 10000 && c.wx.length === 0 && c.clouds.length === 1 && !c.imc && c.id === 'climo' && c.label.includes(WX_MONTH_TH[m - 1]));
  }
  assert.deepEqual(climoState(1, 1440 + 60), climoState(1, 60), 'the minute wraps'); checkState(climoState(NaN, NaN), 'no month, no time');
});

// ── Wind, haze, cloud base (§10.2, §10.4) ──
test('WND-1…WND-3 wind on RWY 21 (208.56°): 240/15, 240/25, 300/11 (± 0.01 kt)', () => {
  assert.equal(H21, 208.56); near(RWY_END['21R'].hdg, H21, 0.5, 'the page: 208.72° from the AIP threshold coordinates (test/aip.test.mjs), 0.16° away');
  for (const [d, k, head, cross] of [[240, 15, 12.80, 7.82], [240, 25, 21.33, 13.04], [300, 11, -0.28, 11.00]]) {
    const w = windOnRunway(d, k, H21); near(w.head, head, 0.01, `${d}/${k} head`); near(w.cross, cross, 0.01, `${d}/${k} cross`);
  }
});
test('runwayInUse: the page rule, 03L above 3 kt of headwind on it, else 21R (calm, tailwind and crosswind too)', () => {
  const h = RWY_END['03L'].hdg;
  assert.equal(runwayInUse({ fromDeg: h, kt: 3 }), '21R'); assert.equal(runwayInUse({ fromDeg: h, kt: 3.01 }), '03L'); assert.equal(runwayInUse({ fromDeg: 0, kt: 0 }), '21R');
  assert.equal(runwayInUse({ fromDeg: h + 90, kt: 30 }), '21R'); assert.equal(runwayInUse({ fromDeg: h + 180, kt: 30 }), '21R');
});
test('runwayWhy: the runway in use with the wind along it, never one fixed compass word', () => {
  const at = (fromDeg, kt) => runwayWhy({ fromDeg, kt });
  assert.deepEqual([at(40, 9), at(320, 25), at(0, 0), at(40, 3), at(120, 20)], ['03L · ลมปะทะหน้า 9 kt', '03L · ลมปะทะหน้า 9 kt', '21R · ลมสงบ', '21R · ลมส่งท้าย 3 kt (เล็กน้อย ยังใช้ได้)', '21R · ลมขวาง 20 kt']);
  // a wind in m/s is not whole knots; a VRB one has no direction, only the one the simulator starts from
  const of = (g) => runwayWhy(readReport(`VTBD 020700Z ${g} 9999 FEW020 32/20 Q1010`).state.wind);
  assert.deepEqual([of('12003MPS'), of('VRB05KT'), of('VRB03KT'), of('00000KT')], ['21R · ลมขวาง 6 kt', '03L · ลมทิศไม่แน่นอน 5 kt', '21R · ลมทิศไม่แน่นอน 3 kt', '21R · ลมสงบ']);
});
test('VIS-4…VIS-7 haze: β and MOR from PM2.5 and RH, RH held at 95 %, and back', () => {
  near(hazeBeta(50, 70) * 1e6, 293.73, 0.1, 'VIS-4 β Mm⁻¹'); near(hazeMor(50, 70) / 1000, 10.199, 0.01, 'VIS-4 MOR km');
  near(hazeBeta(60, 85) * 1e6, 490.88, 0.1, 'VIS-5 β Mm⁻¹'); near(hazeMor(60, 85) / 1000, 6.103, 0.01, 'VIS-5 MOR km');
  assert.equal(hazeMor(50, 99), hazeMor(50, 95)); near(hazeMor(50, 99) / 1000, 4.257, 0.01, 'VIS-6 MOR km');
  near(hazePm25(5000, 80), 84.9, 0.2, 'VIS-7 PM2.5 µg/m³');
  for (const [pm, rh] of [[5, 30], [40, 64], [200, 93]]) near(hazePm25(hazeMor(pm, rh), rh), pm, 1e-9, 'inverse');
  assert.equal(hazePm25(1e6, 50), 0, 'clearer than clean air: no dust, not a negative one');
});
test('CLD-1 LCL 125 m/°C: 35.8/24.2 °C 1,450 m and 33/23 °C 1,250 m (± 1 m); never below the ground', () => {
  near(lclM(35.8, 24.2), 1450, 1, 'LCL m'); near(lclM(33, 23), 1250, 1, 'LCL m'); assert.equal(lclM(20, 21), 0);
});

// ── The four scenes (§9 `presets`) ──
test('the scenes are the presets of §9 (microburst_training waits for plan H1, the thermal for H4)', () => {
  assert.deepEqual([...WX_SCENES.map((s) => s.id), 'microburst_training'].sort(), P9.presets.map((p) => p.id).sort());
  for (const p of P9.presets.filter((x) => x.id !== 'microburst_training')) {
    const s = checkState(sceneState(p.id)), lay = (c) => ({ amt: c.amt, base_ft: c.base_ft, type: c.type ?? null });
    checkCodes(s, p.id);
    assert.deepEqual([s.id, s.source, s.month, s.oat_C, s.dew_C, s.qnh_hPa, s.wind.fromDeg, s.wind.kt, s.visibility_m], [p.id, 'scene', p.month, p.oat_C, p.dew_C, p.qnh_hPa, p.wind.fromDeg, p.wind.kt, p.visibility_m]);
    assert.deepEqual(s.wx, p.wx ?? []); assert.deepEqual(s.clouds.map(lay), p.clouds.map(lay)); assert.deepEqual(s.filled, []); assert.equal(s.edited, false);
    assert.equal(Math.floor(s.localMin / 60), p.localHour, `${p.id} hour`);
    if (p.pm25) assert.equal(s.haze.pm25, p.pm25);
    if (p.rvr_m) assert.equal(metarRvrFor(s, '21R').m, p.rvr_m);
    if (p.trend) assert.equal(`${s.trend[0].kind} ${s.trend[0].visibility_m} ${s.trend[0].wx.join(' ')}`, p.trend);
    assert.notEqual(sceneState(p.id).wind, s.wind, 'each call gives its own object');
  }
  assert.throws(() => sceneState('microburst_training'), /no scene/);
});
test('the fog and September scenes are the reports of §3.2 at their own minute; the others stand on day 15', () => {
  for (const c of WX_SCENES.filter((x) => x.report)) assert.ok(REPORT.includes(c.report), `${c.id}: its report is printed in the research`);
  const fog = sceneState('fog_feb_dawn'), sep = sceneState('ts_sep_evening');
  assert.deepEqual([fog.issued, fog.day, fog.localMin], ['2025-02-02T23:30:00.000Z', 3, 6 * 60 + 30]);    // 022330Z = 3 Feb 06:30 LT
  assert.deepEqual([sep.issued, sep.day, sep.localMin], ['2024-09-01T14:00:00.000Z', 1, 21 * 60]);        // 011400Z = 1 Sep 21:00 LT
  assert.deepEqual(['cool_jan_morning_haze', 'hot_apr_afternoon'].map((i) => sceneState(i).day), [15, 15]);
  // §8.1 is this September report: rain 1 mm/h (§6.7), RWYCC 5, RH 89 %, W20 15 kt, PM2.5 18
  assert.deepEqual([sep.rain_mmh, sep.runway.rwycc, Math.round(sep.haze.rh), sep.turbulence.W20kt, Math.round(sep.haze.pm25)], [1, 5, 89, 15, 18]);
  assert.equal(runwayInUse(sep.wind), '21R', '§13 item 5: ts_sep_evening picks RWY 21');
  assert.deepEqual(WX_SCENES.map((c) => [c.id, sceneState(c.id).imc]), [['cool_jan_morning_haze', true], ['fog_feb_dawn', true], ['ts_sep_evening', false], ['hot_apr_afternoon', false]]);
});
test('hot_apr_afternoon: density altitude 2,902 ± 5 ft (ATM-5) from the air handed to the flight', () => {
  const a = wxAir(sceneState('hot_apr_afternoon'));
  assert.deepEqual(a, { oatC: 35.8, qnh: 1008.8, dewC: 24.2 });
  near(densityAltitudeFt(airDensity(fieldPressure(a.qnh, P9.site.elev_m), a.oatC, a.dewC)), 2902, 5, 'DA ft');
});

// ── Turbulence by regime (§6.4, ค่าประมาณ) ──
test('W20: storm 30, reported gust from σu, hot afternoon 15, still night min(U10, 5), else max(U10, 5)', () => {
  const w = (t, ref) => paste(t, ref).state.turbulence, B = P9.turbulence.byRegime_W20_kt_ESTIMATE;
  assert.equal(B.convective, 15); assert.deepEqual(B.nearTS, [30, 45]);
  for (const t of ['-TSRA', 'VCTS', 'TS']) assert.deepEqual([w(`VTBD 021500Z 24006KT 8000 ${t} FEW018CB 27/25 Q1008`).W20kt, w(`VTBD 021500Z 24006KT 8000 ${t} FEW018CB 27/25 Q1008`).regime], [B.nearTS[0], 'ts']);
  // MET-4: σu 3.67 kt is the MIL-F-8785C σu at 10 m of a W20 of 19.4 kt: fed back through the page's Wind
  const g = paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG', REF_SEP).state;
  assert.equal(g.turbulence.regime, 'gust'); near(metarGustSigmaKt(g), 11 / 3, 1e-9, 'σu kt'); near(Wind.lowAlt(10 / FT, g.turbulence.W20kt).su / KT, 11 / 3, 1e-9, 'σu of the W20, kt');
  assert.equal(w('VTBD 022000Z 04003KT 9999 FEW020 24/20 Q1012').W20kt, 3, '03 LT, 3 kt'); assert.equal(w('VTBD 022000Z 04008KT 9999 FEW020 24/20 Q1012').W20kt, 8, '03 LT, 8 kt');
  assert.equal(w('VTBD 020300Z 00000KT 9999 FEW020 27/20 Q1012').W20kt, 5, '10 LT, calm: daytime max(U10, 5)'); assert.equal(w('VTBD 020300Z 11003KT 0500 FG 23/23 Q1010').W20kt, 3, '10 LT, fog in 3 kt: a still layer');
  // the table's fog row is calm air; with 12 or 25 kt there is no still layer, and the visibility slider moves nothing
  assert.deepEqual(w('VTBD 022330Z 11012KT 0500 FG 23/23 Q1010'), { W20kt: 12, regime: 'mechanical', thermal: { wStar: 0, zi: 0 } });
  const windy = wxEdit(sceneState('fog_feb_dawn'), { wind: { kt: 25 } }); assert.deepEqual([500, 1500, 500].map((v) => wxEdit(windy, { visibility_m: v }).turbulence.W20kt), [25, 25, 25]);
  assert.deepEqual(['0959', '1000'].map((z) => w(`VTBD 02${z}Z 00000KT 9999 FEW020 34/23 Q1008`).W20kt), [15, 5], 'the convective hours end at 17:00 LT');
  assert.equal(w('VTBD 020700Z 00000KT 9999 FEW020 34/23 Q1008').W20kt, 15, '14 LT, 34 °C, no ceiling'); assert.equal(w('VTBD 020700Z 00000KT 9999 BKN020 34/23 Q1008').W20kt, 5, 'under a ceiling');
  assert.equal(w('VTBD 020700Z 18005G59KT 9999 34/23 Q1008').W20kt, 45, 'severe at most');
});
test('WND-10 hot_apr_afternoon with no mean wind still has turbulence (σw > 0), in a Flight too', () => {
  const s = wxEdit(sceneState('hot_apr_afternoon'), { wind: { kt: 0 } });
  assert.equal(s.wind.kt, 0); assert.equal(s.turbulence.W20kt, 15); assert.ok(Wind.lowAlt(100, s.turbulence.W20kt).sw > 0);
  const f = new Flight({ wind: wxWind(s), ...wxAir(s), seed: 5 }); let up = 0;
  for (let i = 0; i < 2400; i++) { f.tick(f.dt); up = Math.max(up, Math.abs(f.ac.wind.g[2])); }
  assert.equal(f.W20, 15); assert.ok(up > 0.3, `largest vertical gust in 10 s ${up} m/s`);
});

// ── METARs (§3.2, §10.5) ──
const PRINTED = [...new Set(REPORT.slice(REPORT.indexOf('### 3.2'), REPORT.indexOf('### 3.3')).match(/VTBD \d{6}Z \w+KT [^`\n]*/g))].filter((t) => !/\d{4}\/\d{4}/.test(t));
test('MET-1 fog: 500 m, RVR 21 = 400 m for both 21 runways only, FG, T = Td; the BECMG group stays out of the current state', () => {
  const { state: s, warnings } = paste('VTBD 022330Z 11003KT 0500 R21/0400N FG SCT003 23/23 Q1010 BECMG TL0030 1500 BR');
  checkState(s); assert.deepEqual(warnings, []);
  assert.deepEqual([s.wind.fromDeg, s.wind.kt, s.visibility_m, s.wx, s.qnh_hPa, s.haze.rh, s.imc], [110, 3, 500, ['FG'], 1010, 100, true]);
  assert.deepEqual(s.clouds, [{ amt: 'SCT', base_ft: 300, type: null }]);
  assert.deepEqual(['21R', '21L', '03L'].map((r) => metarRvrFor(s, r)?.m ?? null), [400, 400, null]);
  assert.deepEqual(s.trend.map((b) => [b.kind, b.until, b.visibility_m, b.wx]), [['BECMG', 30, 1500, ['BR']]]);
  assert.deepEqual([s.month, s.day, s.localMin], [2, 3, 390]);   // 06:30 in Bangkok, the next day
});
test('MET-2 the directional minimum 4000S is kept beside the prevailing 9,000 m; four layers, CB at 1,800 ft', () => {
  const s = checkState(paste('VTBD 011430Z 25015KT 9000 4000S -RA FEW007 FEW018CB SCT040 BKN080 27/25 Q1006 TEMPO TL1530 3000 TSRA', REF_SEP).state);
  assert.deepEqual([s.visibility_m, s.visMin, s.wx, s.rain_mmh, s.clouds.length], [9000, { m: 4000, dir: 'S' }, ['-RA'], 1, 4]);
  assert.deepEqual(s.clouds[1], { amt: 'FEW', base_ft: 1800, type: 'CB' }); assert.equal(wxCeilingFt(s), 8000); assert.equal(s.imc, false);
  assert.ok(!s.wx.includes('TSRA') && s.turbulence.regime !== 'ts', 'the storm of the TEMPO is not here yet');
  assert.match(wxText(s).find((r) => r.key === 'vis').value, /9 กม\. · ทิศใต้ 4,000 ม\./);
});
test('MET-3 RETS: a wet runway (RWYCC 5) and no storm; 360V080', () => {
  const t = 'VTBD 011630Z 05006KT 360V080 9000 -RA FEW007 FEW020CB SCT035 BKN080 25/24 Q1009 RETS NOSIG', s = checkState(paste(t, REF_SEP).state);
  assert.deepEqual([s.wind.varFrom, s.wind.varTo, s.recent, s.runway.wet, s.turbulence.regime], [360, 80, ['TS'], true, 'mechanical']);
  const dry = checkState(paste(t.replace(' -RA', ''), REF_SEP).state);
  assert.deepEqual([dry.rain_mmh, dry.runway], [0, { wet: true, rwycc: 5, cause: 'recent', waterDepth_mm: null }]);
});
test('MET-4 VRB05G16KT: no direction reported, so the usual one of the hour is the centre; gust 16, additive 11 kt', () => {
  const s = checkState(paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG', REF_SEP).state);
  assert.deepEqual([s.wind.vrb, s.wind.kt, s.wind.gustKt, s.wind.fromDeg], [true, 5, 16, climoState(9, 12 * 60).wind.fromDeg]);
  assert.equal(wxWind(s).gust, 11); assert.deepEqual(s.filled, [], 'VRB is a report, not a gap'); near(s.haze.rh, 55.8, 0.05, 'RH of §3.2 ค');
  assert.ok(s.visibility_m >= 10000 && s.visibility_m <= 40000, '9999 is 10 km or more');
});
test('MET-7 VV001: the ceiling is 100 ft and the sky is hidden; MET-8 two RVR groups, one per runway end', () => {
  const a = checkState(paste('VTBD 020000Z 11005KT 0150 R21/0175N FG VV001 22/22 Q1010 BECMG TL0100 0550 FG').state);
  assert.deepEqual([a.visibility_m, a.vv_ft, wxCeilingFt(a), metarRvrFor(a, '21R').m, M.cloudReported(a).at(-1).amt], [150, 100, 100, 175, 'OVC']);
  const x = checkState(paste('VTBD 020000Z 11005KT 0150 FG VV/// 22/22 Q1010').state); assert.deepEqual([x.vv_ft, wxCeilingFt(x), x.imc, M.cloudReported(x).at(-1).amt], [0, 0, true, 'OVC'], 'VV///: hidden sky of unknown depth');
  const b = checkState(paste('VTBD 130030Z 11005KT 0800 R21/0650 R03/1800 FG SCT010 24/24 Q1012 TEMPO 0500 FG').state);
  assert.deepEqual([b.visibility_m, metarRvrFor(b, '21R').m, metarRvrFor(b, '03L').m, metarRvrFor(b, '03R').m], [800, 650, 1800, 1800]);
});
test('every METAR printed in §3.2 gives a full state with nothing filled and no warning, at its own Thai time', () => {
  assert.equal(PRINTED.length, 12);
  for (const t of PRINTED) {
    const { state: s, warnings } = paste(t, / Q10(09|10) (BECMG|TEMPO)/.test(t) ? REF : REF_SEP), [, d, h, m] = t.match(/(\d\d)(\d\d)(\d\d)Z/);
    checkState(s, t); assert.deepEqual([s.filled, warnings, s.raw], [[], [], t]);
    assert.equal(s.localMin, ((+h + 7) % 24) * 60 + +m, t); assert.equal(s.day, +d + (+h >= 17 ? 1 : 0), t);
  }
});
test('month end and year end: 312330Z of December read on 1 January is 06:30 on 1 January in Bangkok', () => {
  const s = paste('METAR VTBD 312330Z 04006KT 9999 FEW030 22/17 Q1014 NOSIG', Date.UTC(2026, 0, 1, 0, 10)).state;
  assert.deepEqual([s.issued, s.month, s.day, s.localMin], ['2025-12-31T23:30:00.000Z', 1, 1, 390]);
});
test('missing groups come from the statistics of the month and hour and are named in Thai', () => {
  const C = climoState(2, 390), { state: s, warnings } = paste('VTBD 022330Z ///08KT //// // ////// 25/22 Q////');
  checkState(s); assert.deepEqual([...s.filled].sort(), ['qnh', 'visibility', 'wind']);
  assert.deepEqual([s.wind.fromDeg, s.wind.kt, s.qnh_hPa, s.visibility_m], [C.wind.fromDeg, 8, C.qnh_hPa, C.visibility_m]);
  assert.ok(warnings.length === 2 && ['ลม', 'QNH', 'ทัศนวิสัย'].every((w) => warnings[0].includes(w)), warnings[0]);
  // '//' is weather not observed, not no weather: said, and the row does not claim the opposite; a scene with none does
  assert.equal(warnings[1], 'สถานีไม่ได้รายงานลักษณะอากาศ (//)'); assert.deepEqual([s, sceneState('hot_apr_afternoon')].map((x) => wxText(x).find((r) => r.key === 'wx').value), ['ไม่มีรหัสอากาศ', 'ไม่มีปรากฏการณ์']);
  const only = checkState(paste('VTBD 022330Z 09010KT').state);
  assert.deepEqual([...only.filled].sort(), ['clouds', 'dew', 'qnh', 'temperature', 'visibility']);
  assert.deepEqual([only.oat_C, only.dew_C, only.clouds], [C.oat_C, C.dew_C, C.clouds]);
  // no visibility: the lowest RVR, else the median of the phenomenon (vis_by_phenomenon_m), else the statistics
  const vis = (g) => paste(`VTBD 022330Z 09003KT ${g} 23/23 Q1010`).state.visibility_m;
  assert.deepEqual(['R21/0400 FG', 'FG', 'BR', '+TSRA', '-RA', 'VCFG'].map(vis), [400, WX_VIS_MEDIAN.FG, WX_VIS_MEDIAN.BR, WX_VIS_MEDIAN['+RA'], WX_VIS_MEDIAN.RA, C.visibility_m]);
  // an RVR in its place is not a statistic, and says so; 'more than 2,000 m' gives no visibility
  const r4 = paste('VTBD 022330Z 09003KT //// R21/0400 FG 23/23 Q1010'); assert.deepEqual(r4.state.filled, []); assert.ok(r4.warnings.includes('ไม่มีทัศนวิสัยในรายงาน ใช้ RVR แทนทัศนวิสัย'), r4.warnings.join('|'));
  const p2 = paste('VTBD 230430Z 23010KT //// R21/P2000 28/18 Q1012'); assert.deepEqual([p2.state.visibility_m >= 10000, p2.state.imc, p2.state.filled.includes('visibility')], [true, false, true]); assert.ok(!p2.warnings.some((w) => /RVR/.test(w)));
  // a lone dew point above the month's temperature pulls the temperature up with it: never Td > T
  const d = checkState(paste('VTBD 022330Z 09003KT 8000 ///30 Q1010').state); assert.deepEqual([d.oat_C, d.dew_C], [30, 30]);
});
test('9999, CAVOK, P6SM and 5SM; CAVOK has no cloud; numbers outside the limits are held or replaced, and said', () => {
  const v = (t) => checkState(paste(`VTBD 020700Z ${t}`).state);
  const pm = hazeMor(WX_PM25[1], relHumidity(32, 20));   // the haze model at the February PM2.5
  for (const g of ['9999', 'CAVOK']) near(v(`13006KT ${g} 32/20 Q1010`).visibility_m, Math.max(10000, Math.min(40000, pm)), 1, g);
  assert.ok(v('13006KT P6SM 32/20 Q1010').visibility_m >= 9656); assert.equal(v('13006KT 5SM HZ 32/20 A2992').visibility_m, 8047);
  assert.deepEqual([v('13006KT CAVOK 32/20 Q1010').clouds, v('13006KT CAVOK 32/20 Q1010').filled], [[], []]);
  const w = paste('VTBD 020700Z 13085G99KT 0000 90/20 Q1500'), s = checkState(w.state);
  assert.deepEqual([s.wind.kt, s.wind.gustKt, s.visibility_m], [40, 60, 50]); assert.deepEqual([...s.filled].sort(), ['clouds', 'qnh', 'temperature']);
  for (const re of [/^ลม 85 kt .* 40 kt$/, /^ลมกระโชก 99 kt .* 60 kt$/, /^ทัศนวิสัย 0 ม\. .* 50 ม\.$/]) assert.ok(w.warnings.some((x) => re.test(x)), `${re}: ${w.warnings.join('|')}`);
  const hi = paste('VTBD 020700Z 13005KT 9000 NSC 20/25 Q1010'); assert.deepEqual([hi.state.oat_C, hi.state.dew_C], [20, 20]); assert.deepEqual(hi.warnings, ['จุดน้ำค้าง 25 °C สูงกว่าอุณหภูมิ ใช้เท่ากับอุณหภูมิ']);
  assert.deepEqual(paste('VTBD 020700Z 13005KT P0SM NSC 32/20 Q1010').warnings, [], 'more than 0 SM is not 50 m');
  assert.ok(paste('VTBD 020700Z 13005KT 9999 NSC 32/20 Q1010 WS ALL RWY').warnings.some((x) => /wind shear ทุกทางวิ่ง/.test(x)));
});
test('BR, HZ, FU carry the PM2.5 that gives the reported visibility; a clear report and fog the month\'s mean', () => {
  const s = paste('VTBD 020100Z 09003KT 4000 HZ NSC 26/20 Q1012').state; near(hazeMor(s.haze.pm25, s.haze.rh), 4000, 1e-6, 'MOR m');
  for (const t of ['9999 NSC 26/20', '0500 FG 23/23', '3000 RA OVC020 26/25']) assert.equal(paste(`VTBD 020100Z 09003KT ${t} Q1012`).state.haze.pm25, WX_PM25[1], t);
});
test('readReport: TAF, NIL, junk and nothing each get their own Thai message, never a state', () => {
  const taf = REPORT.slice(REPORT.indexOf('TAF VTBD 160500Z')).split('```')[0], no = (t) => { const r = readReport(t, REF); assert.equal(r.state, null, String(t)); return r.error; };
  assert.equal(no(taf), wxError('taf')); assert.equal(no(taf.replace('TAF ', '')), wxError('taf'), 'a TAF without its first word');
  assert.equal(no('METAR VTBD 020000Z NIL='), wxError('nil'));
  for (const t of ['', '  \n ', '\u200B', null, undefined, 42, {}]) assert.equal(no(t), wxError('empty'));
  for (const t of ['สวัสดี', 'hello world', '<img src=x onerror=alert(1)>', '===', 'VTBD 020000Z', 'VTBD 020000Z ///// //// ///// Q////']) assert.equal(no(t), wxError('none'), t);
  // a year, a telephone number, a date and an elevation read as a visibility or a temperature, but no wind and no issue time stand with them
  for (const t of ['Bangkok weather 23 Dec 2026', 'โทร 1155', 'นัด 23/12 เวลา 1400', 'ICAO code VTBD elevation 0009 ft']) assert.equal(no(t), wxError('none'), t);
  assert.equal(paste('VTBD 020000Z 4000 BR 24/22').state.visibility_m, 4000, 'a header with some groups missing is still a report');
  assert.equal(new Set(['empty', 'taf', 'nil', 'none'].map(wxError)).size, 4);
  for (const k of ['empty', 'taf', 'nil', 'none']) assert.match(wxError(k), /[\u0E00-\u0E7F]/);
  assert.throws(() => metarState(parseMetar('VTBD 020000Z NIL'), { refMs: REF }), /NIL/);
});
test('readReport: several reports, wrapped lines, headers, a TAF beside them, another aerodrome, unknown groups', () => {
  const old = 'METAR VTBD 022300Z 10005KT 0800 R21/0500D FG FEW005 24/23 Q1009 BECMG TL2400 3000 BR', now = 'METAR VTBD 022330Z 11003KT 0500 R21/0400N FG SCT003 23/23 Q1010 BECMG TL0030 1500 BR';
  for (const t of [`${now}\n${old}`, `${old}\n${now}`, `${old}=\n${now}=`, `${old} ${now}`]) {
    const r = paste(t); assert.deepEqual([r.count, r.state.visibility_m, r.warnings.length], [2, 500, 1]); assert.match(r.warnings[0], /2 ฉบับ/);
  }
  assert.equal(paste(now.replace(' FG', '\n  FG')).state.visibility_m, 500, 'a wrapped line'); assert.equal(paste(now.toLowerCase()).state.visibility_m, 500);
  assert.deepEqual(paste('VTBD 020700Z 13006KT 5000 –RA BKN030 30/24 Q1010').state.wx, ['-RA'], 'a dash from a phone keyboard');
  const cor = paste(`${now}\n${now.replace('METAR VTBD', 'METAR COR VTBD').replace('0500 R21', '0600 R21')}`); assert.equal(cor.state.visibility_m, 600, 'the correction wins');
  const nil = paste(`METAR VTBD 030000Z NIL=\n${now}=`); assert.equal(nil.state.visibility_m, 500, 'a NIL report is passed over');
  const both = paste(`${now}\nTAF VTBD 022300Z 0300/0406 10005KT 6000 FEW020 BECMG 0302/0304 18008KT`); assert.deepEqual([both.count, both.state.visibility_m], [1, 500]); assert.ok(both.warnings.some((w) => /TAF/.test(w)));
  const far = paste('VTBS 022330Z 11003KT 9999 FEW020 25/22 Q1010 NOSIG'); assert.equal(far.state.station, 'VTBS'); assert.ok(far.warnings.some((w) => /VTBS/.test(w)));
  // Don Mueang's own report is used when it stands beside another aerodrome's, also a newer one
  const own = 'VTBD 022330Z 05006KT 6000 HZ FEW020 25/22 Q1010'; for (const t of [`VTBS 022330Z 02010KT 9999 FEW020 25/22 Q1011\n${own}`, `${own}\nVTBS 030000Z 02010KT 9999 FEW020 25/22 Q1011`]) {
    const r = paste(t); assert.deepEqual([r.state.station, r.state.wind.kt, r.count], ['VTBD', 6, 2]); assert.deepEqual(r.warnings, ['พบ 2 ฉบับ ใช้ฉบับล่าสุดของ VTBD']); }
  assert.equal(paste('SPECI VTBD 022330Z 11003KT 0500 FG 23/23 Q1010').state.label, 'SPECI VTBD'); assert.equal(far.state.label, 'METAR VTBS');
  const odd = paste('VTBD 022330Z 11003KT 9999 ZZTOP FEW020 25/22 Q1010 <B>X</B> NOSIG'); assert.ok(odd.warnings.some((w) => /ZZTOP/.test(w)), odd.warnings.join('|'));
  assert.equal(paste('11003KT 9999 25/22 Q1010').state.issued, null); assert.ok(paste('11003KT 9999 25/22 Q1010').warnings.some((w) => /เวลา/.test(w)), 'no issue time: said');
});
test('readReport: a report copied with quotes, brackets, a colon or as lines of a CSV file keeps its station, time and QNH', () => {
  const m = 'VTBD 011400Z 23015KT 9000 -RA FEW018CB SCT040 BKN080 27/25 Q1006', plain = paste(m, REF_SEP).state;
  for (const [t, odd] of [[`"${m}"`, 0], [`“METAR ${m}”`, 0], [`(${m}).`, 0], [`ล่าสุด:${m}`, 1], [`ล่าสุด${m}`, 1], [`<pre>${m}`, 1]]) {
    const r = paste(t, REF_SEP); assert.deepEqual({ ...r.state, raw: '' }, { ...plain, raw: '' }, t); assert.equal(r.warnings.length, odd, `${t}: ${r.warnings.join('|')}`);
  }
  // the layout of the IEM archive, both reports printed in §3.2: the newer one is used, at its own time
  const r = paste('station,valid,metar\nVTBD,2024-09-01 13:30,VTBD 011330Z 20011KT 9999 FEW020CB SCT040 30/25 Q1006 NOSIG\nVTBD,2024-09-01 14:00,' + m, REF_SEP);
  assert.deepEqual([r.count, r.state.wind.fromDeg, r.state.wind.kt, r.state.wx, r.state.localMin, r.state.qnh_hPa], [2, 230, 15, ['-RA'], 21 * 60, 1006]);
});
test('readReport on 3,000 seeded random texts: never throws; every state finite, in range and flyable', () => {
  const r = rngOf(2026), pick = (a) => a[Math.floor(r() * a.length)], n = (a, b) => a + Math.floor(r() * (b - a + 1)), z = (x, k) => String(x).padStart(k, '0');
  const G = [() => `${z(n(0, 37) * 10, 3)}${z(n(0, 99), 2)}KT`, () => `VRB${z(n(0, 60), 2)}G${z(n(0, 99), 2)}KT`, () => `${z(n(0, 36) * 10, 3)}${z(n(0, 30), 2)}G${z(n(20, 80), 2)}MPS`, () => `${z(n(0, 36) * 10, 3)}V${z(n(0, 36) * 10, 3)}`,
    () => z(n(0, 9999), 4), () => pick(['9999', 'CAVOK', '////', 'P6SM', '1/4SM', '0000', 'NSC', 'NCD', 'SKC']), () => `${z(n(0, 99) * 100, 4)}${pick(['N', 'SW', 'E'])}`, () => `R${pick(['21', '03', '21R', '03L'])}/${pick(['P', 'M', ''])}${z(n(0, 2000), 4)}${pick(['U', 'D', 'N', '', 'V1200D'])}`,
    () => pick(['-RA', '+TSRA', 'VCTS', 'BR', 'FG', 'HZ', 'FU', 'MIFG', 'VCFG', 'BLDU', 'SQ', '+FC', 'SHRA', 'FZFG', '//', 'DZ', 'GR']), () => `${pick(['FEW', 'SCT', 'BKN', 'OVC', '///'])}${pick([z(n(0, 250), 3), '///'])}${pick(['', 'CB', 'TCU', '///'])}`, () => `VV${pick(['///', z(n(0, 20), 3)])}`,
    () => `${pick(['', 'M'])}${z(n(0, 99), 2)}/${pick(['', 'M'])}${z(n(0, 99), 2)}`, () => `//${pick(['/12', '///'])}`, () => `${pick(['Q', 'A'])}${pick([z(n(0, 9999), 4), '////', z(n(990, 1030), 4), z(n(2900, 3050), 4)])}`, () => pick(['RETS', 'RERA', 'WS R21R', 'WS ALL RWY', 'NOSIG', 'RMK A B', 'NIL', 'AUTO', 'COR', '=']),
    () => `${pick(['TEMPO', 'BECMG'])} ${pick(['TL0030', 'FM2400 TL2430', 'AT1200', ''])} ${pick(['3000 TSRA', 'NSW', 'VRB20G40KT', 'CAVOK', 'BKN005', ''])}`, () => seq(n(1, 9), () => String.fromCharCode(n(33, 126))).join(''), () => pick(['ก', '\n', '\u0000', '9'.repeat(40), 'constructor', '__proto__'])];
  let states = 0, k = 0;
  for (let i = 0; i < 3000; i++) {
    const head = pick(['VTBD ', 'METAR VTBD ', 'SPECI KJFK ', 'TAF VTBD ', '']) + pick([`${z(n(0, 32), 2)}${z(n(0, 25), 2)}${z(n(0, 61), 2)}Z `, '020000Z ', '020000Z ', '']);
    const t = head + seq(n(0, 12), () => pick(G)()).join(' '), ref = pick([REF, REF_SEP, Date.UTC(2024, 1, 29, 23, 59), 0]);
    let out; assert.doesNotThrow(() => { out = readReport(t, ref); }, t);
    assert.ok(out.state === null ? typeof out.error === 'string' : out.error === null, t);
    if (!out.state) continue;
    states++; checkState(out.state, t); assert.ok(out.warnings.every((w) => typeof w === 'string' && !/undefined|NaN|\[object/.test(w)), t);
    if (states % 60 === 0 && k++ < 30) {   // a few of them flown for 1 s
      const f = new Flight({ wind: wxWind(out.state), ...wxAir(out.state), seed: 5 }); wxWindVar(f, out.state, 5); for (let j = 0; j < 240; j++) f.tick(f.dt);
      assert.ok([...f.ac.x].every(Number.isFinite), `flight: ${t}`);
    }
  }
  assert.ok(states > 1000, `${states} states of 3,000 texts`);
});

// ── Thai text ──
test('wxCodeTh: every weather code the decoder takes (WMO table 4678) reads in Thai only', () => {
  for (const [c, th] of Object.entries({ RA: 'ฝน', '-RA': 'ฝนเบา', '+RA': 'ฝนหนัก', TS: 'พายุฟ้าคะนอง', TSRA: 'พายุฟ้าคะนองมีฝน', SHRA: 'ฝนซู่', BR: 'หมอกน้ำค้าง', FG: 'หมอก', HZ: 'ฟ้าหลัว', FU: 'ควัน', DZ: 'ฝนละออง', VCTS: 'พายุฟ้าคะนองบริเวณใกล้เคียง' })) assert.equal(wxCodeTh(c), th, c);
  const D = ['', 'MI', 'BC', 'PR', 'DR', 'BL', 'SH', 'TS', 'FZ'], PH = ['', 'DZ', 'RA', 'SN', 'SG', 'PL', 'GR', 'GS', 'UP', 'BR', 'FG', 'FU', 'VA', 'DU', 'SA', 'HZ', 'PO', 'SQ', 'FC', 'SS', 'DS', 'RASN', 'GRRA'], seen = new Map();
  for (const i of ['', '-', '+', 'VC']) for (const d of D) for (const p of PH) {
    const c = i + d + p; if (!c || !parseMetar(`VTBD 020000Z ${c} NSC`).wx.length) continue;
    const t = wxCodeTh(c); assert.match(t, /^[\u0E00-\u0E7F]+$/, `${c}: ${t}`); assert.ok(!seen.has(t), `${c} and ${seen.get(t)} read the same: ${t}`); seen.set(t, c);
  }
  assert.ok(seen.size > 90, `${seen.size} codes`); assert.equal(wxCodeTh('XX'), 'XX', 'a code outside the table is shown as it is');
});
test('the rows of each source, and what is not drawn yet only when the state holds it', () => {
  const row = (s, k) => wxText(s).find((r) => r.key === k)?.value ?? '', no = (id) => wxNotDrawn(sceneState(id));
  const sep = sceneState('ts_sep_evening'), clear = paste('VTBD 020700Z 13006KT CAVOK 32/20 Q1010 NOSIG').state;
  for (const [k, re] of [['time', /1 กันยายน 21:00 น\./], ['wind', /^230°T 15 kt$/], ['cloud', /^เล็กน้อย \(FEW\) 1,800 ft CB · บางส่วน \(SCT\) 4,000 ft · มาก \(BKN\) 8,000 ft$/], ['trend', /TEMPO.*21:50 น\..*4,000 ม\..*TSRA/], ['runway', /RWYCC 5.*ค่าประมาณ/], ['turb', /^เล็กน้อย · .*\(ค่าประมาณ\)$/], ['source', /METAR จริงของดอนเมือง/]]) assert.match(row(sep, k), re, k);
  assert.match(row(sceneState('fog_feb_dawn'), 'rvr'), /^21 = 400 ม\./); assert.equal(row(sceneState('fog_feb_dawn'), 'rules'), 'IMC (ทัศนวิสัยต่ำกว่า 5 กม.)'); assert.equal(row(sep, 'rules'), 'VMC');
  assert.match(row(climoState(9, 900), 'source'), /Iowa Environmental Mesonet.*WMO 1991–2020 สถานี 48456.*CC BY 4\.0/); assert.match(row(clear, 'source'), /รายงานที่วางเอง.*2 กุมภาพันธ์ 2025 14:00 น\./);
  assert.equal(no('ts_sep_evening'), 'ซิมยังไม่จำลอง: ฝนและหยาดน้ำฟ้า (มีแต่ม่านฝนใต้ CB) · การเบรกบนทางวิ่งเปียก · แนวโน้ม TREND (แสดงเป็นข้อความและฟ้าแลบของ CB)'); for (const id of ['hot_apr_afternoon', 'cool_jan_morning_haze']) assert.equal(no(id), '', id); assert.equal(wxNotDrawn(clear), '');
  // MET-7 without its TREND: the fog top; drizzle, snow, a storm nearby, showers nearby and a CB each named
  const nd = (g) => wxNotDrawn(paste(`VTBD 020000Z 11005KT ${g} 22/22 Q1010`).state); assert.equal(nd('0150 R21/0175N FG VV001'), 'ซิมยังไม่จำลอง: ความสูงยอดหมอก');
  assert.match(nd('5000 -DZ NSC'), /หยาดน้ำฟ้า.*เบรก/); assert.equal(nd('3000 SN NSC'), 'ซิมยังไม่จำลอง: ฝนและหยาดน้ำฟ้า'); assert.equal(nd('9999 VCSH NSC'), 'ซิมยังไม่จำลอง: ฝนและหยาดน้ำฟ้า');
  for (const g of ['9999 VCTS NSC', '9999 FEW018CB', '9999 FEW018TCU SCT040 BKN080']) assert.equal(nd(g), '', `${g}: the clouds of a report are in the picture (plan P7)`);
  assert.deepEqual([500, 4999, 5000, 40000].map(wxVisTh), ['500 ม.', '4,999 ม.', '5 กม.', '40 กม.']); assert.deepEqual([wxTimeTh(sep), wxTimeTh(climoState(9, 1260))], ['1 กันยายน 21:00 น.', 'กันยายน 21:00 น.']);
  assert.equal(wxWindTh(climoState(1, 0)), wxWind(climoState(1, 0)).label);
  // each number to its own source: the scenes, and the storm days, which are a count of METARs, not a WMO normal (§2.2, §2.3, §2.5)
  assert.deepEqual(['fog_feb_dawn', 'ts_sep_evening', 'hot_apr_afternoon'].map((i) => row(sceneState(i), 'source').split('ฉากตัวอย่าง · ')[1]), ['METAR จริงของดอนเมือง 3 ก.พ. 2025 06:30 น.', 'METAR จริงของดอนเมือง 1 ก.ย. 2024 21:00 น.',
    'อุณหภูมิ ค่าปกติเดือนเมษายน (WMO 1991–2020 สถานี 48456) · ฐานเมฆ มัธยฐาน METAR 2016–2025 · จุดน้ำค้าง ลม และทัศนวิสัยเป็นค่าประมาณ']);
  assert.match(row(climoState(4, 900), 'normal'), /สูงสุด\/ต่ำสุดเฉลี่ย 35\.8\/26\.7 °C · ฝน 91\.7 มม\. · พายุฟ้าคะนอง \(TS\/VCTS, METAR 2016–2025\) 6\.7 วัน.* · ฐานเมฆต่ำสุด \(มัธยฐานของเดือน\) [23],\d00 ft$/);
  // the bases a random rain, storm or fog day stands for are estimates, and the row says so, under both rules; one air has one base "of the statistics", whatever gave no base
  const rng = rngOf(5), days = [...seq(3000, () => climoState(9, 1080, { rng })), ...seq(3000, () => climoState(1, 420, { rng }))], sky = (s, rule) => M.wxSkyTh(s, rule);
  const storm = days.find((s) => s.clouds.some((c) => c.type)), rain = days.find((s) => s.clouds.length === 2), mist = days.find((s) => s.clouds[0]?.base_ft === 300); assert.ok(storm && rain && mist);
  for (const rule of ['metar', 'lcl']) { assert.equal(sky(storm, rule), 'เล็กน้อย (FEW) 1,800 ft (ค่าประมาณ) CB · บางส่วน (SCT) 4,000 ft (ค่าประมาณ) · มาก (BKN) 8,000 ft (ค่าประมาณ)'); assert.equal(sky(mist, rule), 'บางส่วน (SCT) 300 ft (ค่าประมาณ)'); assert.match(sky(rain, rule), / · มาก \(BKN\) 8,000 ft \(ค่าประมาณ\)$/); }
  const dec = Date.UTC(2026, 11, 24, 6), ft = (s) => s && M.cloudScene(s).layers.map((l) => Math.round(l.base_m / 0.3048)), air = 'VTBD 240500Z 04008KT 9999';
  assert.deepEqual([paste(`${air} SCT/// 31/23 Q1012`, dec).state, wxEdit(paste(`${air} NSC 31/23 Q1012`, dec).state, { cloud: 'SCT' }), paste(`${air} 31/23 Q1012`, dec).state].map(ft), [[2000], [2000], [2000]]);
  // a METAR has no month or year: the date it is given is said to be the nearest that fits
  assert.match(row(clear, 'source'), /ออก 2 กุมภาพันธ์ 2025 14:00 น\. \(เวลาไทย\) · รายงานบอกเพียงวันที่และเวลา เดือนและปีเป็นค่าที่ใกล้ปัจจุบันที่สุด/); assert.ok(!/เดือนและปี/.test(row(sep, 'source')));
  // RVR of a runway, with its 'more than' and 'less than' on either value
  assert.equal(wxText(sceneState('fog_feb_dawn')).find((r) => r.key === 'rvr').label, 'RVR ทางวิ่ง');
  const rvr = (g) => row(paste(`VTBD 020000Z 11005KT 0800 ${g} FG 22/22 Q1010`).state, 'rvr');
  assert.deepEqual(['R21/0600VP2000D', 'R21/M0050V0300', 'R03/P2000N', 'R21/M0050'].map(rvr), ['21 = 600–มากกว่า 2,000 ม. (กำลังแย่ลง)', '21 = ต่ำกว่า 50–300 ม.', '03 = มากกว่า 2,000 ม. (คงที่)', '21 = ต่ำกว่า 50 ม.']);
  // VRB: where the direction comes from, and how far it wanders
  const vrb = paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG', Date.UTC(2026, 11, 1, 6)).state; assert.equal(vrb.wind.fromDeg, climoState(12, 720).wind.fromDeg);
  assert.equal(row(vrb, 'vrb'), `แกว่ง ±90° รอบ ${String(vrb.wind.fromDeg).padStart(3, '0')}° (ทิศเฉลี่ยของเดือนและเวลานี้ ค่าประมาณ)`); assert.equal(row(sep, 'vrb'), ''); assert.equal(row(wxEdit(vrb, { wind: { kt: 0 } }), 'vrb'), '');
  // MIL-F-8785C: light 15, moderate 30, severe 45 kt
  assert.deepEqual(['23015KT 9999', '23030KT 9999', '18005G59KT 9999'].map((w) => row(paste(`VTBD 021400Z ${w} NSC 28/23 Q1008`).state, 'turb').split(' ')[0]), ['เล็กน้อย', 'ปานกลาง', 'รุนแรง']);
  assert.equal(wxWindTh(paste('VTBD 020700Z 00000KT CAVOK 32/20 Q1010').state), 'ลมสงบ');
});

// ── The sliders ──
test('VMC or IMC by the clouds in the picture: no hour of any month draws a ceiling under 1,500 ft beside VMC, whatever the slider and the rule', () => {
  let low = 0; const rules = (s, rule) => wxText(s, { rule }).find((r) => r.key === 'rules').value;
  for (let m = 1; m <= 12; m++) for (let h = 0; h < 24; h++) for (const cloud of ['BKN', 'OVC']) for (const rule of ['metar', 'lcl']) {
    const s = wxEdit(climoState(m, h * 60), { cloud }), base = M.cloudScene(s, { rule }).layers[0].base_m / 0.3048, imc = base < 1500; low += imc;
    assert.equal(M.wxImc(s, rule), imc, `${m}/${h}: ${base} ft`); assert.equal(rules(s, rule), imc ? 'IMC (เพดานเมฆที่เป็นค่าประมาณต่ำกว่า 1,500 ft)' : 'VMC (เพดานเมฆเป็นค่าประมาณ)'); assert.equal(s.imc, false, 'the state itself keeps no estimate');
  }
  assert.equal(low, 2 * 78, 'month-hours of an LCL under 1,500 ft, two amounts each');
  assert.equal(rules(wxEdit(climoState(9, 420), { cloud: 'SCT' }), 'lcl'), 'VMC', 'no ceiling, no IMC'); assert.equal(rules(paste('VTBD 010500Z 21008KT 9999 BKN014 31/23 Q1009').state, 'lcl'), 'IMC (เพดานเมฆต่ำกว่า 1,500 ft)');
});
test('the cloud slider and a storm: never a word of no cloud while a CB stands, at any step', () => {
  const row = (s, k) => wxText(s, { features: M.QUALITY_BUILT.medium }).find((r) => r.key === k)?.value ?? '';
  for (const g of ['VCTS NSC', 'TS SCT020 BKN025CB', '-RA FEW018CB SCT040 BKN080', '////// VCTS']) for (const cloud of [null, 'FEW', 'SCT', 'BKN', 'OVC']) {
    const s = checkState(wxEdit(paste(`VTBD 011430Z 25015KT 9000 ${g} 27/25 Q1006`).state, { cloud }), g); assert.ok(M.cloudScene(s).cells.length); assert.match(row(s, 'cloud'), /CB/, g); assert.doesNotMatch(row(s, 'cloud'), /ไม่มีเมฆ/); assert.match(row(s, 'cb'), /^CB ทางทิศ/);
  }
  assert.equal(row(wxEdit(sceneState('ts_sep_evening'), { cloud: null }), 'cloud'), 'ไม่มีชั้นเมฆ · ห่างสนามออกไปยังมี เล็กน้อย (FEW) 1,800 ft CB'); assert.equal(row(paste('VTBD 010500Z 21008KT 9999 VCTS NSC 31/23 Q1009').state, 'cloud'), 'ไม่มีชั้นเมฆ · มี CB ตามรหัส VCTS');
  assert.equal(row(paste('VTBD 010500Z 21008KT 9999 NSC 31/23 Q1009').state, 'cloud'), 'ไม่มีเมฆที่ต้องรายงาน');
});
test('wxEdit: wind, visibility and cloud each replaced alone; W20, imc and the codes follow; the first state is untouched', () => {
  const s = paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG', REF_SEP).state, keep = structuredClone(s);
  const w = checkState(wxEdit(s, { wind: { fromDeg: 30, kt: 20 } })); assert.deepEqual(w.wind, { fromDeg: 30, kt: 20, gustKt: null, varFrom: null, varTo: null, vrb: false });
  assert.deepEqual([w.turbulence.W20kt, w.edited, w.visibility_m, runwayInUse(w.wind)], [20, true, s.visibility_m, '03L']);
  const fog = checkState(wxEdit(s, { visibility_m: 500 })); assert.deepEqual([fog.imc, fog.wind, fog.clouds], [true, s.wind, s.clouds]);
  for (const id of WX_SCENES.map((c) => c.id)) for (const v of [500, 800, 1000, 1500, 3000, 5000, 8000, 10000, 20000, 40000]) { const e = checkState(wxEdit(sceneState(id), { visibility_m: v }), `${id} ${v}`); checkCodes(e, `${id} ${v}`); assert.equal(e.visibility_m, v); }
  assert.deepEqual(wxEdit(sceneState('fog_feb_dawn'), { visibility_m: 20000 }).rvr, [], 'a new visibility drops the RVR');
  // what the viewer sets no longer comes from the statistics; the rest still does
  const gaps = paste('METAR VTBD 230430Z 9999 28/18').state, set = (p) => wxEdit(gaps, p).filled; assert.deepEqual(gaps.filled, ['wind', 'clouds', 'qnh']);
  assert.deepEqual([set({ wind: { fromDeg: 200, kt: 12 } }), set({ cloud: null }), set({ visibility_m: 5000 }), wxEdit(paste('VTBD 230430Z 23010KT //// NSC 28/18 Q1010').state, { visibility_m: 5000 }).filled], [['clouds', 'qnh'], ['wind', 'qnh'], gaps.filled, []]);
  // a hidden sky (VV) gives way to the cloud slider; freezing fog clears with the visibility, and no code stands twice
  const vv = wxEdit(paste('VTBD 020000Z 11005KT 0150 FG VV001 22/22 Q1010').state, { cloud: null }); assert.deepEqual([vv.vv_ft, M.cloudReported(vv)], [null, []]);
  assert.deepEqual([3000, 5000, 8000].map((v) => wxEdit(paste('EGLL 020000Z 11005KT 0500 FZFG M01/M01 Q1010').state, { visibility_m: v }).wx), [['BR'], ['BR'], []]); assert.deepEqual(wxEdit(paste('VTBD 020000Z 11005KT 0500 FG BR 22/22 Q1010').state, { visibility_m: 3000 }).wx, ['BR']);
  assert.deepEqual(['SCT', 'OVC', null].map((c) => checkState(wxEdit(s, { cloud: c })).clouds), [[{ amt: 'SCT', base_ft: 2000, type: null }], [{ amt: 'OVC', base_ft: 2000, type: null }], []]);
  assert.deepEqual(s, keep, 'not mutated');
});

// ── To the simulator ──
test('no weather chosen: the air is WX_DEFAULT and the four wind scenarios fly as before, bit for bit', () => {
  assert.deepEqual(wxAir(null), { ...WX_DEFAULT }); assert.notEqual(wxAir(null), WX_DEFAULT);
  for (const k of ['calm', 'head', 'xr', 'xl']) {
    const a = new Flight({ wind: SCENARIOS[k], seed: 5 }), b = new Flight({ wind: SCENARIOS[k], ...wxAir(null), seed: 5 });
    for (let i = 0; i < 2400; i++) { a.tick(a.dt); b.tick(b.dt); }
    assert.deepEqual([...b.ac.x], [...a.ac.x], k); assert.deepEqual(b.ac.wind.g, a.ac.wind.g, k);
  }
});
test('wxWind and wxAir reach the flight: wind, W20, gust additive, QNH, temperature and dew point', () => {
  const s = paste('VTBD 020700Z 21012G24KT 9999 FEW020 33/23 Q1007 NOSIG').state, f = new Flight({ wind: wxWind(s), ...wxAir(s), seed: 5 });
  assert.deepEqual([f.ac.wind.fromDeg, f.ac.wind.kt, f.W20, f.qnh, f.oatC, f.dewC], [210, 12, s.turbulence.W20kt, 1007, 33, 23]); assert.equal(f.appr.gust, 12);
  assert.equal(wxWind(sceneState('ts_sep_evening')).gust, 0);
});
test('sky cover: the numbers of the four amounts hide 1.5/8, 3/8, 6/8 and 8/8 of the sky straight up', () => {
  // by the formula of the pattern's threshold; counted on the pattern itself, kind by kind, in test/clouds.test.mjs
  for (const [a, f] of [['FEW', 1.5 / 8], ['SCT', 3 / 8], ['BKN', 6 / 8], ['OVC', 1]]) near(M.cloudShare(WX_COVER[a]), f, 0.002, `${a} share of the sky`);
});
test('varying wind: the range of nnnVnnn and VRB, through north, whichever side the mean is on', () => {
  const R = (w) => wxWindRange({ wind: { fromDeg: 0, kt: 6, varFrom: null, varTo: null, vrb: false, ...w } });
  assert.deepEqual(R({ fromDeg: 50, varFrom: 360, varTo: 80 }), { mid: 50, lo: -50, hi: 30 }); assert.deepEqual(R({ fromDeg: 350, varFrom: 310, varTo: 20 }), { mid: 350, lo: -40, hi: 30 });
  assert.equal(R({ fromDeg: 200, varFrom: 310, varTo: 20 }), null, 'a mean outside its own range: the report contradicts itself, the wind stays steady at the mean');
  // four such reports flown: the wind holds the direction the flight was trimmed for (it jumped to the middle of the range, 95 → 57 kt in the first step of the first one)
  for (const g of ['21015KT 300V030', '36010KT 010V350', '02008KT 060V340', '20005KT 210V290']) {
    const s = paste(`VTBD 020700Z ${g} CAVOK 32/20 Q1010`).state, f = new Flight({ wind: wxWind(s), ...wxAir(s), seed: 5 }), v = f.ac.air.ias; wxWindVar(f, s, 5); f.tick(f.dt); f.tick(f.dt);
    assert.equal(f.ac.wind.fromDeg, s.wind.fromDeg, g); near(f.ac.air.ias, v, 0.5, `${g}: IAS m/s`);
  }
  assert.deepEqual(R({ fromDeg: 120, vrb: true }), { mid: 120, lo: -90, hi: 90 }); assert.equal(R({}), null); assert.equal(R({ kt: 0, vrb: true }), null, 'no wind, no direction');
});
test('wxWindVar: stays in 360V080 and uses it, crosses north, time constant 45 s, the same at 60 and 144 Hz, Dryden sequence unchanged', () => {
  const s = paste('VTBD 011630Z 05006KT 360V080 9000 -RA FEW007 FEW020CB SCT035 BKN080 25/24 Q1009 RETS NOSIG', REF_SEP).state, mk = (v = true, seed = 5) => { const f = new Flight({ wind: wxWind(s), ...wxAir(s), seed: 5 }); if (v) assert.equal(wxWindVar(f, s, seed), true); return f; };
  assert.ok(WX_VAR_TAU >= 30 && WX_VAR_TAU <= 60, '§8.2'); const f = mk(); assert.equal(f.ac.wind.fromDeg, 50, 'starts on the reported direction, for which it is trimmed');
  // the direction alone for 6 hours: only wind.update runs, a flight step each
  const D = [], W = f.ac.wind; for (let i = 0; i < 6 * 3600 * 4; i++) { W.update(0.25, 100, 45, 0); D.push(((W.fromDeg + 180) % 360) - 180); }
  const lo = Math.min(...D), hi = Math.max(...D), mean = sum(D) / D.length, lag = 180, x = D.map((d) => d - mean);   // 180 × 0.25 s = 45 s
  assert.ok(lo >= -1e-9 && hi <= 80 + 1e-9, `${lo}…${hi}°`); assert.ok(lo < 5 && hi > 75, `uses the range: ${lo}…${hi}°`);
  const ac = sum(x.slice(lag).map((v, i) => v * x[i])) / (x.length - lag) / (sum(x.map((v) => v * v)) / x.length); near(ac, Math.exp(-1), 0.1, 'autocorrelation after 45 s');
  // 310V020 through north
  const n = { ...s, wind: { ...s.wind, fromDeg: 350, varFrom: 310, varTo: 20 } }, g = new Flight({ wind: wxWind(n), ...wxAir(n), seed: 5 }); wxWindVar(g, n, 2); let above = 0, below = 0;
  for (let i = 0; i < 20000; i++) { g.ac.wind.update(0.25, 100, 45, 0); const d = g.ac.wind.fromDeg; assert.ok(d >= 310 - 1e-9 || d <= 20 + 1e-9, `${d}°`); if (d >= 310) above++; else below++; }
  assert.ok(above > 1000 && below > 1000, 'both sides of north');
  // frame rate: 10 s through advance() at 60 and 144 Hz
  const at = (hz) => { const q = mk(); for (let i = 1; i <= 10 * hz; i++) q.advance(1 / hz); while (q.ac.t < 10 - 1e-9) q.tick(q.dt); return q; }, a = at(60), b = at(144);
  near(a.ac.t, b.ac.t, 1e-9, 't'); assert.equal(a.ac.wind.fromDeg, b.ac.wind.fromDeg); assert.deepEqual([...a.ac.x], [...b.ac.x]);
  // the generator of the turbulence is not touched: the same draws with the steady wind (the filter steps with TAS, so it is fed by hand)
  const p = mk(), q = mk(false); for (let i = 0; i < 5000; i++) { p.ac.wind.update(1 / 240, 100, 45, 0); q.ac.wind.update(1 / 240, 100, 45, 0); }
  assert.deepEqual(p.ac.wind.g, q.ac.wind.g); assert.notEqual(p.ac.wind.fromDeg, q.ac.wind.fromDeg);
  const st = new Flight({ wind: wxWind(sceneState('ts_sep_evening')) }), u = st.ac.wind.update; assert.equal(wxWindVar(st, sceneState('ts_sep_evening')), false); assert.equal(st.ac.wind.update, u, 'a steady wind is left alone');
});

// ── Autoland of the four scenes, the trainer on the runway in use ──
// Own pins. Measured over seeds 1–40 (W20 3, 3, 15, 15 kt), no crash and no near-stall event: cool_jan 100 (335–352 m past
// the threshold), fog 99–100 (333–350 m), ts_sep 89–100 (median 97, 298–360 m), hot_apr 85–100 (median 99, 288–365 m).
// Seed 5 is pinned (score floor just under the measured one, touchdown ± 10 m), seeds 1–3 have a floor.
const LAND = { cool_jan_morning_haze: { floor: 97, td: 339, rest: 97 }, fog_feb_dawn: { floor: 97, td: 341, rest: 97 }, ts_sep_evening: { floor: 90, td: 341, rest: 91 }, hot_apr_afternoon: { floor: 94, td: 322, rest: 89 } };
for (const [id, L] of Object.entries(LAND)) {
  test(`${id}: autoland on the runway in use, seed 5 ≥ ${L.floor} at ${L.td} ± 10 m, seeds 1–3 ≥ ${L.rest}, no crash, no event`, (t) => {
    const s = sceneState(id), rwy = runwayInUse(s.wind); assert.equal(rwy, '21R'); setActiveRunway(rwy);
    for (const seed of [5, 1, 2, 3]) {
      const f = new Flight({ wind: wxWind(s), ...wxAir(s), pilot: 'ap', seed }); let p = null;
      while (f.ac.t < 260 && !f.ev.done && !f.crashed) { f.tick(f.dt); if (!p && f.ev.td) p = [f.ac.x[0], f.ac.x[1]]; }
      const E = RWY_END[rwy], d = p ? [p[0] - E.thr[0], p[1] - E.thr[1]] : [NaN, NaN], along = d[0] * E.u[0] + d[1] * E.u[1], side = d[0] * E.r[0] + d[1] * E.r[1], what = `${id} seed ${seed}`;
      assert.ok(!f.crashed && f.ev.td?.onRunway, `${what}: crashed ${f.crashed}`); assert.deepEqual(f.ev.events.map((e) => e.k), [], what);
      const { total } = f.ev.score(); t.diagnostic(`${what}: ${total} at ${along.toFixed(1)} m, ${side.toFixed(1)} m off the centre line, W20 ${f.W20} kt`);
      assert.ok(total >= (seed === 5 ? L.floor : L.rest), `${what}: score ${total}`); assert.ok(Math.abs(side) < 5, `${what}: ${side} m off the centre line`);
      if (seed === 5) near(along, L.td, 10, `${what} touchdown m`); else assert.ok(along >= 260 && along <= 400, `${what}: touchdown ${along} m`);
    }
  });
}

// ── What a flight and its evaluation take from a state (plans D3 and C5) ──
const FLY = (f, until = (g) => g.ev.done || g.crashed) => { while (f.ac.t < 300 && !until(f)) f.tick(f.dt); return f; };
const withCard = (id, fn) => { M.setAircraft(JSON.parse(read(`data/aircraft/${id}.json`))); try { return fn(); } finally { M.setAircraft(CARD); setActiveRunway('21R'); } };
test('a reported gust counts once in the turbulence and once in the speeds: 15G27 is W20 21.2 kt, 6 kt more on the speed band, and with the throttle in hand on its lower limit and on the Vapp shown too, 12 kt on the 737\'s and the ATR\'s own rules', () => {
  const s = paste('VTBD 010500Z 20015G27KT 9999 FEW020 31/23 Q1007', Date.UTC(2026, 5, 1, 6)).state, o = { wind: wxWind(s), ...wxAir(s), seed: 5 }, hand = { pilot: 'man', assist: false, autoThr: false };
  setActiveRunway('21R'); near(s.turbulence.W20kt, 4 / (0.1 / (0.177 + 0.000823 * 32.81) ** 0.4), 0.01, 'W20 from σu = (27 − 15)/3 at 10 m (MIL-F-8785C)');
  const band = (p) => { const f = new Flight({ ...o, ...p }); assert.deepEqual([f.appr.gust, f.W20], [12, s.turbulence.W20kt]); return [f.appr.cmd, ...f.ev.speedBand(200)].map((v) => +(v - M.AC.Vapp).toFixed(6)); };
  assert.deepEqual([band({}), band({ pilot: 'man' }), band(hand)], [[0, -5, 16], [0, -5, 16], [6, 1, 16]], 'the speed shown and the band, against the card\'s Vapp');
  // the trainer's Autopilot flies the card's speeds: with and without the reported gust the same flight in the same turbulence
  const a = FLY(new Flight(o)), b = FLY(new Flight({ ...o, gust: 0 })); assert.deepEqual([...a.ac.x], [...b.ac.x]); assert.ok(!a.crashed && a.ev.gates.g500.ok && a.ev.gates.g300.ok, JSON.stringify(a.ev.gates));
  // the 737 by hand: Vref + half the headwind + the gust, at most VFE − 5, the gust kept to the touchdown; the ATR: the gust over a third of the headwind
  const V = (id, p, gust) => withCard(id, () => new Flight({ ...o, ...p, ...(gust === undefined ? null : { gust }) }).appr);
  const j = V('b737_800', hand); near(j.Vapp, Math.min(j.Vref + j.hwTower / 2 + 12, 162 - 5), 0.1, '737'); assert.equal(j.keep, 12); near(V('b737_800', hand, 0).Vapp, j.Vref + j.hwTower / 2, 0.1, '737 without the gust');
  const t = V('atr72_600', {}); near(t.Vapp - t.Vref, 12, 0.01, 'ATR'); near(V('atr72_600', {}, 0).Vapp - t.Vref, t.hwTower / 3, 0.01, 'ATR without the gust');
});
test('IMC adds the 1,000 ft gate to a training flight and nothing to how it flies: the Autopilot passes all three from 3 nm in the two IMC scenes; from 2 nm it starts under the first, and so do most airliners from 3 nm: the brief says which', () => {
  assert.deepEqual(WX_SCENES.map((c) => sceneState(c.id).imc), [true, true, false, false]); setActiveRunway('21R');
  for (const id of ['cool_jan_morning_haze', 'fog_feb_dawn']) {
    const s = sceneState(id), o = { wind: wxWind(s), ...wxAir(s), seed: 5, dist: 5556 }, f = FLY(new Flight({ ...o, imc: s.imc })), g = FLY(new Flight(o));
    assert.deepEqual(Object.entries(f.ev.gates).map(([k, G]) => [k, G.ok]), [['g1000', true], ['g500', true], ['g300', true]], id); assert.deepEqual(f.ev.gateFt, [1000, 500, 300]); assert.deepEqual(g.ev.gateFt, [500, 300]); assert.deepEqual([...f.ac.x], [...g.ac.x]); assert.deepEqual(f.ev.score(), g.ev.score());
    const n = FLY(new Flight({ ...o, dist: 3704, imc: true }), (q) => q.ev.gates.g500); assert.ok(!n.ev.gates.g1000 && n.ev.ra0 < 730 && n.ev.gates.g500, `${id} from 2 nm: ${n.ev.ra0} ft`);
  }
  // the brief takes the start height of the flight the page would start (startFt): it promises the gate where the flight comes to it, and only there
  const s = sceneState('fog_feb_dawn'), R = pageRig(), T = R.app.train, said = {}; R.app.mode = 'train'; R.setWeather(s);
  try {
    for (const id of ['trainer', 'c172s', 'da40d', 'a320ceo', 'a320neo', 'a321ceo', 'a321neo', 'b737_800', 'a330_300', 'atr72_600']) for (const [dist, pilot] of [[5556, 'ap'], [5556, 'man'], [3704, 'man'], [7408, 'ap']]) {
      M.setAircraft(JSON.parse(read(`data/aircraft/${id}.json`))); setActiveRunway('21R'); T.type = id; T.dist = dist; T.pilot = pilot; T.assist = T.autoThr = true;
      const el = new El(), foot = new El(); foot.append(new El('small')); el.append(new El(), foot); UI.wxBrief(el, R.app.wxs, '21R', true, R.startFt());
      const t = el.kids.at(-2).kids[1].textContent, f = FLY(R.newTraining(), (g) => g.ev.gates.g1000 || g.ac.air.hWheel / FT < 950 || g.ac.t > 60);
      assert.equal(/เพิ่มจุดตรวจความเสถียรที่ 1,000 ft$/.test(t), !!f.ev.gates.g1000, `${id} ${dist} m ${pilot}, ${f.ev.ra0} ft: ${t}`); if (!f.ev.gates.g1000) assert.match(t, /1,000 ft จะไม่ได้ตรวจ .* 4 NM$/); (said[`${dist} ${pilot}`] ??= []).push(!!f.ev.gates.g1000);
    }
    assert.deepEqual([said['5556 man'], said['3704 man'], said['7408 ap']].map((x) => [...new Set(x)]), [[true], [false], [true]]); assert.deepEqual(said['5556 ap'], [true, true, true, false, false, false, false, false, false, true]);
  } finally { M.setAircraft(CARD); setActiveRunway('21R'); }
});
test('a wind that wanders is judged as it blows: each sample keeps the crosswind of its moment for the aileron rule, a steady one the reported', () => {
  setActiveRunway('21R'); const s = paste('VTBD 010500Z 21015KT 120V300 9999 FEW020 31/23 Q1007', Date.UTC(2026, 5, 1, 6)).state, f = new Flight({ wind: wxWind(s), ...wxAir(s) }), dirs = [], hdg = RWY_END['21R'].hdg;
  assert.equal(f.windVaries, false); assert.equal(wxWindVar(f, s, 5), true); assert.equal(f.windVaries, true);
  while (f.ac.t < 60) { const n = f.rec.f.length; f.tick(f.dt); if (f.rec.f.length > n) dirs.push(f.ac.wind.fromDeg); }
  const S = f.ev.series(); assert.equal(S.length, dirs.length); S.forEach((x, i) => near(x.xw, 15 * Math.sin((dirs[i] - hdg) * Math.PI / 180), 1e-9, 'kt')); assert.ok(Math.min(...S.map((x) => x.xw)) < -5 && Math.max(...S.map((x) => x.xw)) > 0, 'from both sides');
  const q = new Flight({ wind: wxWind(sceneState('ts_sep_evening')) }); assert.equal(wxWindVar(q, sceneState('ts_sep_evening')), false); FLY(q, (g) => g.ac.t > 1);
  assert.ok(q.rec.f.every((x) => !('xw' in x))); near(q.ev.series()[3].xw, 15 * Math.sin((230 - hdg) * Math.PI / 180), 0.01, 'the reported one');
});

// ── The page ──
// A stand-in for the few DOM members the panel uses. innerHTML and the like are missing on purpose: setting text is the only way in.
class El {
  constructor(tag = 'div') { Object.assign(this, { tag, className: '', dataset: {}, style: {}, attrs: {}, kids: [], text: '', parent: null }); }
  set textContent(t) { this.kids = []; this.text = String(t); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(' '); }
  get children() { return this.kids; }
  get firstElementChild() { return this.kids[0] ?? null; }
  get lastChild() { return this.kids.at(-1) ?? null; }
  get lastElementChild() { return this.kids.at(-1) ?? null; }
  append(...k) { for (const c of k) { assert.ok(c instanceof El, 'elements only'); c.parent = this; this.kids.push(c); } }
  appendChild(c) { this.append(c); }
  replaceChildren(...k) { this.kids = []; this.text = ''; this.append(...k); }
  before(c) { c.parent = this.parent; this.parent.kids.splice(this.parent.kids.indexOf(this), 0, c); }
  setAttribute(k, v) { this.attrs[k] = v; }
  all(f) { return this.kids.flatMap((k) => [...(f(k) ? [k] : []), ...k.all(f)]); }
}
const CARD = JSON.parse(fs.readFileSync(AIRCRAFT_CARD, 'utf8'));
const CARDS = Object.fromEntries(['trainer', 'c172s', 'da40d', 'a320ceo'].map((id) => [id, { card: JSON.parse(read(`data/aircraft/${id}.json`)) }]));
const DOC = { createElement: (t) => new El(t) }, names = Object.keys(M), vals = Object.values(M), code = (f) => read(f).replace(/^\s*\/\/.*$/gm, '');
const UI = new Function('document', ...names, `'use strict'; ${read('src/86-wxui.js')}\nreturn { WX_METAR_URL, mountWeather, wxBrief };`)(DOC, ...vals);
function panel(clock = { month: 12, min: 870 }, open = false, level = 'medium', look = null) {
  const host = new El(), P = { level, base: 'metar', still: false, slider: 'FEW', host, state: null, clock, refuse: false, sets: [] };
  const api = { features: M.QUALITY_BUILT[P.level], base: () => P.base, setBase: (rule) => { P.base = rule; P.ui.refresh(); }, still: () => P.still, clouds: (rule = P.base) => M.cloudScene(P.state, { cover: P.slider, ...WX_DEFAULT, rule, features: api.features }),
    state: () => P.state, set: (s) => { P.sets.push(s); if (P.refuse) return false; P.state = s; if (s) P.clock = { month: s.month, min: s.localMin }; P.ui?.refresh(); return true; }, clock: () => P.clock, runway: () => (P.state ? runwayInUse(P.state.wind) : '03L') };
  P.ui = UI.mountWeather(host, api, { open, look }); P.ui.refresh();
  P.btn = (t) => host.all((e) => e.tag === 'button' && e.textContent.includes(t))[0]; P.tag = (t) => host.all((e) => e.tag === t); P.cls = (c) => host.all((e) => e.className === c)[0];
  P.paste = (t) => { P.tag('textarea')[0].value = t; P.btn('ใช้ METAR นี้').onclick(); return { err: P.cls('err').textContent, note: P.cls('note').kids.map((k) => k.textContent) }; };
  P.row = (label) => { const k = P.tag('dl')[0].kids, i = k.findIndex((e) => e.tag === 'dt' && e.textContent === label); return i < 0 ? null : k[i + 1].textContent; };
  P.pressed = () => P.cls('cards').kids.filter((b) => b.attrs['aria-pressed'] === 'true').map((b) => b.dataset.scene);
  return P;
}
test('the panel: the default day and the four scenes as cards, the state in use in words, what is not drawn always in sight', () => {
  const P = panel({ month: 12, min: 870 }, true), [paste1, now] = P.tag('details');
  assert.deepEqual(P.cls('cards').kids.map((b) => b.dataset.scene), ['', ...WX_SCENES.map((c) => c.id)]); assert.deepEqual(P.pressed(), ['']); assert.equal(now.open, true); assert.ok(!paste1.open);
  assert.match(now.textContent, /วันทั่วไป.*31 °C.*22\.8 °C.*1009 hPa.*ค่าประมาณ/s);
  for (const { id } of WX_SCENES) {
    P.cls('cards').kids.find((b) => b.dataset.scene === id).onclick(); const s = sceneState(id), dd = P.tag('dd').map((e) => e.textContent), text = P.host.textContent;
    assert.deepEqual(P.state, s); assert.deepEqual(P.pressed(), [id]); assert.ok(P.cls('cards').textContent.includes(WX_MONTH_TH[s.month - 1]), `${id}: month on the cards`);
    for (const r of wxText(s, { features: M.QUALITY_BUILT.medium })) assert.ok(r.key === 'source' ? text.includes(`แหล่งข้อมูล: ${r.value}`) : dd.includes(r.value), `${id}: ${r.key}`);
    assert.equal(P.row('ทางวิ่งที่แนะนำ'), '21R'); assert.ok(!text.includes('ตามลม'), 'downwind, to a pilot'); assert.equal(P.host.lastElementChild.textContent, wxNotDrawn(s, M.QUALITY_BUILT.medium), 'outside the details, so it stays in sight when they are closed');
  }
  // the wind of the default day is the slider's in explore, the wind card's in the training setup: the card's words hold in both
  assert.match(P.cls('cards').kids[0].textContent, /ทัศนวิสัยและเมฆตามแถบเลื่อนในหน้าสำรวจ · ลมตามที่เลือกไว้$/);
  P.paste('VTBD 020700Z 04010KT CAVOK 32/20 Q1010'); assert.equal(P.row('ทางวิ่งที่แนะนำ'), '03L');
  P.cls('cards').kids[0].onclick(); assert.equal(P.state, null); assert.equal(P.tag('dd').length, 0);
  const t = P.tag('button'); assert.ok(t.length === 10 && t.every((b) => b.type === 'button'), 'no submit buttons');
  // the pane with a free camera has a button that turns it to the storm, only while there is one
  let looked = 0; const X = panel(undefined, false, 'medium', () => { looked++; }), b = X.tag('button').at(-1); assert.equal(X.tag('button').length, 11); assert.equal(b.hidden, true);
  X.paste('VTBD 010500Z 21008KT 9999 VCTS NSC 31/23 Q1009'); assert.deepEqual([b.hidden, b.textContent], [false, 'หันกล้องไปทาง CB ในฉาก']); b.onclick(); assert.equal(looked, 1); X.paste('VTBD 010500Z 21008KT 9999 FEW018TCU 31/23 Q1009'); assert.equal(b.textContent, 'หันกล้องไปทาง TCU ในฉาก'); X.cls('cards').kids[0].onclick(); assert.equal(b.hidden, true);
});
test('the panel: statistics of the month shown at the scene clock; a picked month holds until it is used', () => {
  const P = panel({ month: 9, min: 1260 }), sel = P.tag('select')[0]; assert.equal(sel.value, '9'); assert.equal(P.cls('readout').textContent, 'เวลา 21:00 น.');
  P.btn('ค่าเฉลี่ย').onclick(); assert.deepEqual(P.state, climoState(9, 1260));
  sel.value = '12'; sel.onchange(); P.clock = { month: 9, min: 600 }; P.ui.refresh(); assert.equal(sel.value, '12', 'moving the clock keeps the pick');
  P.btn('สุ่มหนึ่งวัน').onclick(); checkState(P.state, 'random day'); assert.deepEqual([P.state.id, P.state.month], ['climo-day', 12]);
  P.clock = { month: 3, min: 600 }; P.ui.refresh(); assert.equal(sel.value, '3', 'then it follows the clock again');
});
test('the panel: a scene clock moved away from the time of the weather is said', () => {
  const P = panel(), at = (c) => { P.clock = c; P.ui.refresh(); return P.row('วันและเวลา'); }; P.cls('cards').kids.find((b) => b.dataset.scene === 'fog_feb_dawn').onclick();
  assert.equal(P.row('วันและเวลา'), '3 กุมภาพันธ์ 06:30 น.');
  assert.equal(at({ month: 2, min: 780 }), '3 กุมภาพันธ์ 06:30 น. · ฉากอยู่ที่ 13:00 น.'); assert.equal(at({ month: 8, min: 390 }), '3 กุมภาพันธ์ 06:30 น. · ฉากอยู่ที่ สิงหาคม 06:30 น.'); assert.equal(at({ month: 2, min: 390 }), '3 กุมภาพันธ์ 06:30 น.');
  assert.deepEqual(P.state, sceneState('fog_feb_dawn'), 'the weather is not worked again');
});
test('the panel: a pasted report is used and its warnings shown; junk, TAF, NIL and markup never change the weather or become markup', () => {
  const P = panel(), good = 'METAR VTBD 011400Z 23015KT 9000 -RA FEW018CB SCT040 BKN080 27/25 Q1006';
  let r = P.paste(good + ' ZZTOP'); assert.equal(r.err, ''); assert.equal(P.state.source, 'metar'); assert.match(r.note[0], /^ใช้รายงานนี้แล้ว: 1 .* 21:00 น\. \(เวลาไทย\)$/); assert.ok(r.note.some((w) => w.includes('ZZTOP')));
  assert.equal(P.cls('raw').textContent, P.state.raw); assert.deepEqual(P.pressed(), []);
  const kept = P.state;
  for (const [t, re] of [['hello', /METAR/], ['', /METAR/], ['TAF VTBD 160500Z 1606/1712 21008KT 9999 FEW020', /TAF/], ['VTBD 010500Z NIL=', /NIL/], ['<img src=x onerror=alert(1)><script>alert(2)</script>', /METAR/]]) {
    r = P.paste(t); assert.match(r.err, re, t); assert.deepEqual(r.note, [], t); assert.equal(P.state, kept, t);
  }
  // a report with markup in it is read; the markup stays text (the stand-in has no HTML, and the page uses none: next test)
  r = P.paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 <img/src=x/onerror=alert(1)> NOSIG'); assert.equal(r.err, ''); assert.ok(r.note.some((w) => /<IMG/i.test(w))); assert.equal(P.tag('img').length + P.tag('IMG').length, 0);
  // refused by the page (a flight is running): nothing is claimed
  P.refuse = true; const was = P.state; r = P.paste(good); assert.deepEqual([r.err, r.note], ['', []]); assert.equal(P.state, was); P.refuse = false;
  // its warnings go when another weather takes its place
  P.paste(good); P.cls('cards').kids[1].onclick(); assert.equal(P.cls('note').kids.length, 0);
  // and so does the error of a refused text, not before: the clock alone does not clear it
  P.paste('hello'); P.ui.refresh(); assert.notEqual(P.cls('err').textContent, ''); P.cls('cards').kids[2].onclick(); assert.equal(P.cls('err').textContent, '');
});
test('the panel: the base of clouds that no report gives, as chosen, in numbers, and what a level or a device that wants less motion leaves out', () => {
  const P = panel(), of = (e, c) => e.all((k) => k.className === c)[0], box = P.cls('base'), [stat, lcl] = of(box, 'seg').kids, says = () => of(box, 'hint').textContent, press = () => [stat, lcl].map((b) => b.attrs['aria-pressed']), rows = () => [P.row('เมฆ'), P.host.lastElementChild.textContent];
  assert.equal(of(box, 'lbl').textContent, 'ฐานเมฆเมื่อไม่มีรายงาน'); assert.deepEqual([stat, lcl].map((b) => [b.textContent, b.dataset.base]), [['สถิติสนาม', 'metar'], ['คำนวณจากอุณหภูมิ (LCL)', 'lcl']]); assert.equal(of(box, 'seg').attrs['aria-label'], 'ฐานเมฆเมื่อไม่มีรายงาน');
  // the default day: 2,000 ft of the statistics or 125 m × 8.2 °C = 1,025 m = 3,363 ft
  assert.deepEqual(press(), ['true', 'false']); assert.equal(says(), 'ตอนนี้ชั้นเมฆ FEW มีฐานราว 2,000 ft · ถ้าใช้อีกแบบได้ราว 3,400 ft (ค่าประมาณ)');
  lcl.onclick(); assert.deepEqual(press(), ['false', 'true']); assert.equal(says(), 'ตอนนี้ชั้นเมฆ FEW มีฐานราว 3,400 ft · ถ้าใช้อีกแบบได้ราว 2,000 ft (ค่าประมาณ)'); P.slider = null; P.ui.refresh(); assert.match(says(), /ไม่มีเมฆ ตัวเลือกนี้จึงไม่มีผล$/);
  P.paste('VTBD 010500Z 21008KT 9999 VCTS NSC 31/23 Q1009'); assert.match(says(), /มีเพียงเมฆ CB\/TCU ตัวเลือกนี้จึงไม่มีผล$/, 'a storm with no layer');
  // a report with every base: no estimate in its row, and the choice says that it changes nothing; `///` and the April scene take the base of the choice, labelled
  P.paste('VTBD 010500Z 21008KT 9999 FEW018 SCT040 BKN080 31/23 Q1009'); assert.equal(rows()[0], 'เล็กน้อย (FEW) 1,800 ft · บางส่วน (SCT) 4,000 ft · มาก (BKN) 8,000 ft'); assert.match(says(), /ฐานเมฆครบแล้ว ตัวเลือกนี้จึงไม่มีผล$/);
  for (const g of ['9999 //////CB', '0150 FG VV///', '9999 FEW020 SCT///CB']) { P.paste(`VTBD 010500Z 21008KT ${g} 31/31 Q1009`); assert.equal(says(), 'ฐานเมฆที่ไม่มีในรายงานของอากาศนี้เป็นค่าประมาณคงที่ ตัวเลือกนี้จึงไม่มีผล', g); }
  P.paste('VTBD 010500Z 21008KT 9999 FEW018 BKN/// 31/23 Q1009'); assert.equal(rows()[0], 'เล็กน้อย (FEW) 1,800 ft · มาก (BKN) ไม่ทราบฐาน (ฉากใช้ 3,300 ft ค่าประมาณ)'); assert.equal(P.row('VMC/IMC'), 'VMC (เพดานเมฆเป็นค่าประมาณ)'); stat.onclick(); assert.equal(rows()[0], 'เล็กน้อย (FEW) 1,800 ft · มาก (BKN) ไม่ทราบฐาน (ฉากใช้ 2,000 ft ค่าประมาณ)');
  P.cls('cards').kids.at(-1).onclick(); assert.equal(P.state.id, 'hot_apr_afternoon'); assert.equal(rows()[0], 'เล็กน้อย (FEW) 2,000 ft (ฐานเป็นค่าประมาณจากสถิติสนาม)'); assert.doesNotMatch(P.host.textContent, /คำนวณจากอุณหภูมิ \(LCL\) ตามที่เลือก/);
  lcl.onclick(); assert.match(rows()[0], /^เล็กน้อย \(FEW\) \d,\d00 ft \(ฐานเป็นค่าประมาณจาก LCL\)$/); assert.match(P.host.textContent, /แหล่งข้อมูล: [^]*ฐานเมฆในฉากคำนวณจากอุณหภูมิ \(LCL\) ตามที่เลือก/, 'the source of the scene is no longer that of its base'); stat.onclick();
  // the storm in words (its place is an estimate), and the lightning a still device does not show
  const storm = 'VTBD 011400Z 23015KT 9000 VCTS FEW018CB SCT040 BKN080 OVC120 27/25 Q1006', L = (level) => { const X = panel(undefined, false, level); X.paste(storm); return [X.row('CB/TCU ในฉาก'), X.host.lastElementChild.textContent]; };
  P.paste(storm); const [, left] = rows(); assert.match(P.row('CB/TCU ในฉาก'), /^CB ทางทิศ\S+ ห่างราว [\d.]+ กม\. ยอดราว \d\d,000 ft.*ค่าประมาณ/); assert.equal(left, 'ฉากวาดเมฆได้ 3 ชั้น จึงไม่มี: เต็มฟ้า (OVC) 12,000 ft', 'over the ceiling'); P.still = true; P.ui.refresh(); assert.equal(rows()[1].split('\n')[1], 'ไม่มีฟ้าแลบ เพราะเครื่องนี้ตั้งให้ลดการเคลื่อนไหว'); P.still = false;
  P.paste('VTBD 011400Z 23015KT 9999 FEW007 FEW018CB SCT040 BKN080 27/25 Q1006'); assert.equal(rows()[1], 'วาดเป็นหอเมฆ ไม่ได้วาดเป็นชั้นเหนือสนาม: เล็กน้อย (FEW) 1,800 ft CB', 'a CB layer is not left out without a word'); P.paste('VTBD 011400Z 23015KT 9999 FEW007 FEW018 SCT040 BKN080 27/25 Q1006'); assert.equal(rows()[1], 'ฉากวาดเมฆได้ 3 ชั้น จึงไม่มี: เล็กน้อย (FEW) 1,800 ft'); assert.equal(L('high')[1], 'ฉากวาดเมฆได้ 3 ชั้น จึงไม่มี: เต็มฟ้า (OVC) 12,000 ft'); assert.deepEqual(L('low'), [null, 'คุณภาพระดับต่ำวาดเฉพาะเมฆชั้นล่างสุด จึงไม่มี: บางส่วน (SCT) 4,000 ft · มาก (BKN) 8,000 ft · เต็มฟ้า (OVC) 12,000 ft · เมฆ CB และฟ้าแลบ']);
});
test('the briefing: visibility, RVR of the runway chosen, weather and cloud before a footnote that names the source', () => {
  const brief = (s, rwy, own, startFt = 1005, rule) => { const el = new El(), foot = new El(); foot.append(new El('small')); el.append(new El(), foot); UI.wxBrief(el, s, rwy, own, startFt, rule); return [el.kids.slice(1, -1).map((d) => d.kids.map((k) => k.textContent)), foot.textContent]; };
  const s = paste('VTBD 022330Z 11003KT 0500 R21/0400N FG SCT003 23/23 Q1010 BECMG TL0030 1500 BR').state;
  const [cells, foot] = brief(s, '21R', true); assert.deepEqual(cells.map((c) => c[0]), ['ทัศนวิสัย', 'RVR ทาง 21R', 'อากาศ', 'เมฆ', 'VMC/IMC']); assert.equal(cells[0][1], '500 ม.'); assert.match(cells[1][1], /^400 ม\./); assert.match(cells[2][1], /FG/);
  assert.ok(foot.startsWith(s.label) && foot.includes('รายงานที่วางเอง') && !foot.includes('ตัวเลือกลม'));
  const cloud = (rule) => brief(sceneState('hot_apr_afternoon'), '21R', true, undefined, rule)[0].find((c) => c[0] === 'เมฆ'); assert.deepEqual(cloud(undefined), ['เมฆ', 'เล็กน้อย (FEW) 2,000 ft (ฐานเป็นค่าประมาณจากสถิติสนาม)']); assert.match(cloud('lcl')[1], /จาก LCL\)$/, 'the base of the choice');
  // 9999 is a lower bound: what the scene draws is said to be an estimate; long words take a row of their own
  const nine = paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG').state; assert.equal(brief(nine, '21R', true)[0][0][1], `ตั้งแต่ 10 กม. (ฉากใช้ ${wxVisTh(nine.visibility_m)} ค่าประมาณ)`);
  // only a report's own lower bound reads so: also after its wind was edited, never when the visibility is missing or edited
  const visOf = (x) => brief(x, '21R', true)[0][0][1]; assert.equal(visOf(wxEdit(nine, { wind: { fromDeg: 200, kt: 12 } })), visOf(nine));
  for (const x of [paste('VTBD 230430Z 23010KT //// FEW020 28/18 Q1012').state, wxEdit(nine, { visibility_m: 20000 }), paste('KJFK 230430Z 23010KT 10SM FEW020 28/18 A2992').state]) assert.equal(visOf(x), wxVisTh(x.visibility_m));
  const cols = (t) => { const el = new El(), foot = new El(); foot.append(new El('small')); el.append(new El(), foot); UI.wxBrief(el, paste(t).state, '21R', true); return el.kids.slice(1, 3).map((d) => d.style.gridColumn); };
  assert.deepEqual([cols('VTBD 022330Z 11003KT 0500 R21/0400N FG 23/23 Q1010'), cols('VTBD 022330Z 11003KT 0900 0500S R21/0400N FG 23/23 Q1010')], [['span 1', 'span 2'], ['1 / -1', '1 / -1']]);
  const [c3, f3] = brief(s, '03L', false); assert.deepEqual(c3.map((c) => c[0]), ['ทัศนวิสัย', 'อากาศ', 'เมฆ', 'VMC/IMC'], 'no RVR reported for 03L');
  // IMC names its causes and the gate the Evaluator adds; VMC neither
  assert.equal(cells[4][1], 'IMC (ทัศนวิสัยต่ำกว่า 5 กม.) · เพิ่มจุดตรวจความเสถียรที่ 1,000 ft');
  assert.equal(brief(s, '21R', true, 999)[0].at(-1)[1], 'IMC (ทัศนวิสัยต่ำกว่า 5 กม.) · จุดตรวจความเสถียรที่ 1,000 ft จะไม่ได้ตรวจ เพราะเที่ยวนี้เริ่มต่ำกว่านั้น ถ้าต้องการให้เริ่มที่ 4 NM');
  assert.equal(brief(sceneState('ts_sep_evening'), '21R', true)[0].at(-1)[1], 'VMC'); assert.match(f3, /ลมมาจากตัวเลือกลม ไม่ใช่ลมของสภาพอากาศนี้$/);
});
test('wxWindCode, and the wording of an edited state and of a BECMG period', () => {
  assert.deepEqual(wxWindCode(sceneState('ts_sep_evening')), ['230°T', '15']); assert.deepEqual(wxWindCode(paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG').state), ['VRB', '5G16']);
  const e = wxEdit(sceneState('fog_feb_dawn'), { visibility_m: 1500 }), e2 = wxEdit(e, { cloud: null }); assert.ok(e.label.endsWith(' (ปรับเอง)')); assert.equal(e2.label, e.label, 'said once'); assert.equal(e2.id, 'fog_feb_dawn');
  const tr = wxText(paste('VTBD 022330Z 11003KT 0500 R21/0400N FG SCT003 23/23 Q1010 BECMG TL0030 1500 BR').state).find((r) => r.key === 'trend').value; assert.match(tr, /ภายใน 07:30 น\./, 'BECMG TL: complete by then (ICAO Annex 3)');
  const trend = (g) => wxText(paste(`VTBD 020700Z 13006KT 4000 BR BKN010 24/22 Q1008 ${g}`).state).find((r) => r.key === 'trend').value;
  assert.equal(trend('BECMG NSC'), 'BECMG เปลี่ยนเป็น: ไม่มีเมฆสำคัญ (NSC)'); assert.equal(trend('BECMG TL1000 9999 NSC'), 'BECMG เปลี่ยนเป็น ภายใน 17:00 น.: ทัศนวิสัย ตั้งแต่ 10 กม. · ไม่มีเมฆสำคัญ (NSC)'); assert.equal(trend('BECMG CAVOK'), 'BECMG เปลี่ยนเป็น: CAVOK');
});

// The functions of 90-app.js that use the state, cut out between the marks below and run on stand-ins for the sky and the controls.
const cut = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i && src.indexOf(a, i + 1) < 0, `90-app.js: "${a}" … "${b}"`); return src.slice(i, j); };
function pageRig() {
  const A = read('src/90-app.js'), els = {}, $ = (q) => (els[q] ??= new El()), calls = { sky: null, env: 0, rwy: [], preview: 0, view: [] };
  const parts = [read('src/87-flow.js').match(/const startConfig = [^\n]*/)[0], cut(A, 'const TZ', 'const makeDate') + cut(A, 'const makeDate', '\n'), cut(A, 'const inUse', '\n'), cut(A, 'const OVERVIEW_M', '\n}\n') + '\n}\n', cut(A, 'const VIS = ', '\n'), cut(A, 'const CLOUD_AMT = ', 'async function main'),
    "const app = { mode: 'explore', q: 'medium', view: 'overview', wind: { fromDeg: 40, kt: 9 }, visIdx: 5, cloudIdx: 1, cloudBase: 'metar', wx: { ...WX_DEFAULT }, wxs: null, demo: {}, train: { state: 'setup', scn: 'xr', rwy: '03L', dist: 5556, pilot: 'ap', assist: true, autoThr: true, type: 'trainer', scene: 'straight', level: 'ppl' } }; app.date = makeDate(2026, 11, 23, 1000);",
    cut(A, '  // visibility (MOR, m) and cloud cover now', '  // ── camera handling ──'), cut(A, "  $('#inWdir').oninput", '  // the weather panel of each pane'),
    cut(A, '  const circuitPick = ', '  for (const d of ['), cut(A, '  function writeScenes(circ)', '  // the brief of the circuit the flight will fly'),
    cut(A, '  const scnKeys', '  function buildScnCards'), cut(A, '  function buildScnCards', '  buildScnCards();\n').replace('function buildScnCards', 'function windCards'), 'let demoFirst = true;', cut(A, '  function newDemo()', '  function previewFlight()')];
  const sky = { state: { night: 0 }, setWeather: ({ relight, ...w }) => { calls.sky = w; calls.light = (calls.light ?? 0) + relight; } }, spy = (k) => () => { calls[k] = (calls[k] ?? 0) + 1; };
  const R = new Function('$', 'document', 'setView', 'sky', 'LIGHTS_DAY_VIS_M', 'applyTime', 'buildScnCards', 'refreshSetup', 'previewFlight', 'setActiveRunway', 'keepOverview', 'TYPES', 'fmt', ...names.filter((n) => n !== 'setActiveRunway'),
    `'use strict'; ${parts.join('\n')}\nreturn { startFt, pickRunway, app, setWeather, applyWeather, visNow, cloudNow, lightsOnF, scnOf, windTxt, flightOpts, newTraining, newDemo, localParts, wxPanels, windCards, circuitDef, circuitWhy, fitRunway, writeScenes, overviewY };`)(
    $, DOC, (v) => { R.app.view = v; calls.view.push(v); }, sky, 8046.72, spy('env'), spy('cards'), spy('setup'), spy('preview'), (r) => { calls.rwy.push(r); setActiveRunway(r); }, spy('over'), CARDS, (x) => x.toLocaleString('en-US'), ...names.filter((n) => n !== 'setActiveRunway').map((n) => M[n]));
  R.wxPanels.push({ refresh: spy('panels') }); R.applyWeather();
  for (const s of ['straight', 'east', 'west']) { const b = new El(); b.dataset.s = s; b.append(new El()); $('#sceneList').append(b); }
  for (const r of ['21R', '21L', '03L', '03R']) { const b = new El(); b.dataset.r = r; $('#rwyList').append(b); }
  const out = () => ['#outWdir', '#outWkt', '#outVis', '#outCloud', '#roRwy'].map((q) => $(q).textContent), pos = () => ['#inWdir', '#inWkt', '#inVis', '#inCloud'].map((q) => +$(q).value);
  return { ...R, $, calls, out, pos, slide: (q, v) => $(q).oninput({ target: { value: String(v) } }), cards: () => { els['#scnList'] = new El(); R.windCards(); return Object.fromEntries($('#scnList').kids.map((b) => [b.dataset.k, b.innerHTML])); }, clock: () => { const l = R.localParts(R.app.date); return [l.m + 1, l.d, l.min]; } };
}
test('the date box: a year typed digit by digit is left alone, a Buddhist year is its CE year', () => {
  const read1 = new Function(`${read('src/90-app.js').match(/const readDateBox = [^\n]*/)[0]}\nreturn readDateBox;`)();
  assert.deepEqual(['2027-03-15', '2570-03-15', '2569-05-20', '2571-02-29'].map(read1), [[2027, 3, 15], [2027, 3, 15], [2026, 5, 20], [2028, 2, 29]]);
  for (const v of ['', '0002-03-15', '0202-03-15', '1907-03-15', '2100-01-01']) assert.equal(read1(v), null, v);
});

test('the page: a state sets sky, lights, wind, runway, air, clock and training wind; the default day gives everything back', () => {
  const R = pageRig(), { app } = R, T = app.train, LAYERS = M.QUALITY_BUILT.medium; setActiveRunway('03L');
  assert.deepEqual([R.calls.sky, R.out(), R.pos(), R.lightsOnF()], [{ clouds: M.cloudScene(null, { cover: 'FEW', ...WX_DEFAULT, wind: app.wind, features: LAYERS }), visibility: 20000 }, ['040°T', '9 kt', '20 กม.', 'เล็กน้อย (FEW)', '03L · ลมปะทะหน้า 9 kt'], [40, 9, 5, 1], 0]);
  R.slide('#inWkt', 11); R.slide('#inCloud', 2); const before = JSON.stringify([app.wind, app.wx, app.visIdx, app.cloudIdx, T, R.out(), R.pos(), R.calls.sky, R.flightOpts().wind]), date = app.date;
  const EXP = { cool_jan_morning_haze: [['060°T', '3 kt', '4,000 ม.', 'ไม่มี'], [60, 3, 3, 0], 1], fog_feb_dawn: [['110°T', '3 kt', '500 ม.', 'บางส่วน (SCT)'], [110, 3, 0, 2], 1], ts_sep_evening: [['230°T', '15 kt', '9 กม.', 'มาก (BKN)'], [230, 15, 4, 3], 0], hot_apr_afternoon: [['180°T', '8 kt', '10 กม.', 'เล็กน้อย (FEW)'], [180, 8, 4, 1], 0] };
  for (const [id, [out, pos, lights]] of Object.entries(EXP)) {
    const s = sceneState(id); app.demo = {}; R.calls.env = R.calls.light = 0; assert.equal(R.setWeather(s), true);
    assert.deepEqual([R.out().slice(0, 4), R.pos(), R.lightsOnF()], [out, pos, lights], id); assert.deepEqual(R.calls.sky, { clouds: M.cloudScene(s, { features: LAYERS }), visibility: s.visibility_m }, 'the clouds of the report'); assert.equal(app.clouds, R.calls.sky.clouds);
    assert.deepEqual([app.wind, app.wx, T.scn, T.rwy, R.clock(), app.demo], [{ fromDeg: s.wind.fromDeg, kt: s.wind.kt }, wxAir(s), 'wx', '21R', [s.month, s.day, s.localMin], null]); assert.deepEqual([R.calls.env, R.calls.light], [1, 0], 'the sun moves once, and the light is made with it, not before it too');
    // a screen reader hears what is printed beside each slider, not its step number
    for (const [i, o] of [['#inWdir', '#outWdir'], ['#inWkt', '#outWkt'], ['#inVis', '#outVis'], ['#inCloud', '#outCloud']]) assert.equal(R.$(i).attrs['aria-valuetext'], R.$(o).textContent, `${id} ${i}`);
  }
  R.calls.env = R.calls.light = 0; assert.equal(R.setWeather(null), true); assert.equal(app.date, date, 'the date and hour from before the first scene'); assert.deepEqual([R.calls.env, R.calls.light], [1, 0]); assert.equal(JSON.stringify([app.wind, app.wx, app.visIdx, app.cloudIdx, T, R.out(), R.pos(), R.calls.sky, R.flightOpts().wind]), before); assert.equal(R.scnOf(T.scn), SCENARIOS.xr);
  // a training wind or a runway chosen under the scene is the viewer's own, and stays
  R.setWeather(sceneState('fog_feb_dawn')); T.scn = 'head'; T.rwy = '03R'; R.setWeather(null); assert.deepEqual([T.scn, T.rwy], ['head', '03R']);
  // and so is a clock moved under it (the handlers of the time and the date make a new Date)
  R.setWeather(sceneState('fog_feb_dawn')); const moved = app.date = new Date(+app.date + 3600e3); R.calls.env = 0; R.setWeather(null); assert.equal(app.date, moved); assert.equal(R.calls.env, 0);
});
test('the page: under 2 km the view goes from high up or far out to the runway, and the approach view follows the runway in use', () => {
  const R = pageRig(), { app } = R, V = (view, f) => { app.view = view; R.calls.view.length = 0; f(); return [app.view, ...R.calls.view]; }, fog = () => R.setWeather(sceneState('fog_feb_dawn'));
  assert.deepEqual(V('overview', fog), ['runway', 'runway']); assert.deepEqual(V('approach', fog), ['runway', 'runway']); assert.deepEqual(V('terminal', fog), ['terminal'], 'a view near the ground stays');
  assert.deepEqual(V('overview', () => R.slide('#inVis', 0)), ['overview'], 'a slider never takes the view away'); R.setWeather(null);
  // the default day uses 03L, the scenes 21R: there and back, by a slider too; no move while the runway stays
  assert.deepEqual(V('approach', () => R.setWeather(sceneState('ts_sep_evening'))), ['approach', 'approach']); assert.deepEqual(V('approach', () => R.setWeather(sceneState('hot_apr_afternoon'))), ['approach']);
  assert.deepEqual(V('approach', () => R.slide('#inWdir', 40)), ['approach', 'approach']); assert.deepEqual(V('approach', () => R.setWeather(null)), ['approach']); assert.deepEqual(V('overview', () => R.setWeather(sceneState('ts_sep_evening'))), ['overview']);
  // a closed layer so low that nothing of the field shows from above does the same; under a higher one the overview goes down, over a few low clouds it stays
  assert.deepEqual(V('overview', () => R.setWeather(paste('VTBD 020700Z 21006KT 9999 OVC004 25/24 Q1008').state)), ['runway', 'runway']); R.calls.over = 0; assert.deepEqual(V('overview', () => R.setWeather(paste('VTBD 020700Z 21006KT 9999 OVC008 25/24 Q1008').state)), ['overview']); assert.equal(R.calls.over, 1, 'to its new height');
  R.slide('#inCloud', 1); assert.equal(R.calls.over, 2); R.setWeather(null); R.slide('#inCloud', 4); assert.equal(R.calls.over, 4, 'by the slider of the default day too'); R.slide('#inCloud', 1);
  const y = (g) => R.overviewY(M.cloudScene(paste(`VTBD 020700Z 21006KT 9999 ${g} 25/24 Q1008`).state)), m = (ft) => Math.max(120, ft * 0.3048 - 150);
  assert.deepEqual(['NSC', 'FEW020', 'OVC008', 'SCT040', 'BKN003', 'FEW003', 'FEW003 BKN012', 'BKN012 OVC030'].map(y), [820, m(2000), 120, 820, 0, 820, m(1200), m(1200)]); assert.deepEqual(['OVC006', 'OVC009', 'OVC010'].map(y), [120, m(900), m(1000)], 'never lower than 120 m, nor nearer to the base than 50 m'); assert.equal(R.overviewY(M.cloudScene(null, { cover: 'FEW' })), m(2000), 'the default day has a real FEW layer now, so its overview stands under it'); assert.equal(R.overviewY(undefined), 820);
  // the viewer's own wind on the default day: the sliders do the same, once, and leave another view alone
  R.setWeather(null); assert.deepEqual(V('approach', () => R.slide('#inWdir', 210)), ['approach', 'approach']); app.demo = {}; assert.deepEqual(V('approach', () => R.slide('#inWdir', 220)), ['approach']); assert.ok(app.demo, 'same runway: the demo flight goes on');
  assert.deepEqual(V('runway', () => R.slide('#inWdir', 40)), ['runway']); assert.equal(app.demo, null); app.mode = 'train'; assert.deepEqual(V('approach', () => R.slide('#inWdir', 210)), ['approach'], 'not under a training flight'); app.mode = 'explore'; R.slide('#inWdir', 40);
  // from the training setup the camera stays with the flight; explore opens on the view chosen here
  app.mode = 'train'; assert.deepEqual(V('overview', fog), ['runway']);
});
test('the page: a change of the clouds never shuts the camera of explore off from the field; one the viewer took over them stays', () => {
  const A = read('src/90-app.js'), F = new Function(...names, `'use strict'; ${cut(A, 'const OVERVIEW_M', '// the Thai point of the compass')}\nreturn { overviewY, cloudView, stormView };`)(...vals);
  const C = (g) => M.cloudScene(paste(`VTBD 020700Z 21006KT 9999 ${g} 25/24 Q1008`).state), day = (cover) => M.cloudScene(null, { cover }), few = day('FEW'), y0 = F.overviewY(few);
  // the untouched overview goes to its new height, or to the runway where there is no overview; a slider or the base rule as well as a new report
  assert.deepEqual([[y0, false, day('OVC')], [820, false, few], [y0, false, C('OVC003')], [820, false, C('OVC003')], [y0, false, C('OVC008')]].map(([y, own, now]) => F.cloudView('overview', y, own, now, few)), [null, 'overview', 'runway', 'runway', 'overview']);
  // dragged up to 942 m, then the slider: back under the layer; a few clouds hide little; a camera under the base, or over the layer before, is left alone
  assert.deepEqual(['SCT', 'BKN', 'OVC', 'FEW', null].map((c) => F.cloudView('overview', 942, true, day(c), few)), ['overview', 'overview', 'overview', null, null]);
  assert.deepEqual([F.cloudView('overview', 500, true, day('OVC'), few), F.cloudView('overview', 942, true, day('OVC'), day('BKN')), F.cloudView('terminal', 160, false, C('OVC003'), few), F.cloudView('terminal', 160, false, C('OVC010'), few), F.cloudView('runway', 11, false, C('OVC001'), few)], [null, null, 'runway', null, null]);
  // the storm: the camera follows it, and leaves when it has gone; from the far side of the field, looking at it and up
  const s = C('FEW018CB SCT040'), t = M.cloudScene(paste('VTBD 030700Z 21006KT 9999 FEW020TCU 25/24 Q1008').state); assert.deepEqual([F.cloudView('storm', 60, false, s, s), F.cloudView('storm', 60, false, t, s), F.cloudView('storm', 60, false, few, s), F.cloudView('storm', 60, true, C('OVC003'), s)], [null, 'storm', 'overview', 'runway']);
  const { p, t: at } = F.stormView(s.cells), c = s.cells[0]; near(Math.atan2(at[0] - p[0], at[1] - p[1]), Math.atan2(c.e, c.n), 1e-9, 'towards it'); near(Math.hypot(p[0], p[1]), 900, 1e-6, 'm'); assert.ok(at[2] > p[2] && p[2] === 60);
  // the storm in the picture: 7 degrees of ground (12 on a phone, 13 on its side, whose buttons lie there) under the horizon, and over it the top of the tower; of its anvil at least the far half, and mostly half of the near one (74 degrees do not hold one that comes overhead)
  let whole = 0, all = 0; for (let d = 1; d < 28; d++) for (const g of ['FEW018CB', 'FEW020TCU', 'TSRA FEW018CB']) for (const low of [undefined, 12, 13]) {
    const [k] = M.cloudScene(paste(`VTBD ${String(d).padStart(2, '0')}0700Z 21006KT 9999 ${g} 31/24 Q1008`).state).cells, { p: a, t: b, fov } = F.stormView([k], low), mid = (Math.atan2(b[2] - a[2], Math.hypot(b[0] - a[0], b[1] - a[1])) * 180) / Math.PI;
    near(fov / 2 - mid, low ?? 7, 1e-6, 'degrees of ground'); assert.ok(fov >= 46 && fov <= 74, `${fov}`); const top = (Math.atan2(k.top_m - 60, k.dist_m + 900) * 180) / Math.PI; assert.ok(mid + fov / 2 > top, `${g}: the top of the tower at ${top.toFixed(0)} degrees`); if (!k.anvil) { assert.ok(fov < 60, 'a TCU fills more of a narrower picture'); continue; }
    const lean = (k.anvil.lean[0] * k.e + k.anvil.lean[1] * k.n) / k.dist_m, el = (r) => (Math.atan2(k.top_m, k.dist_m + 900 + lean - r * k.anvil.r_m) * 180) / Math.PI; assert.ok(mid + fov / 2 > el(0), `${g}: the middle of the anvil`); if (!low) { all++; whole += mid + fov / 2 > el(0.5); }
  }
  assert.ok(whole > 0.85 * all, `${whole} of ${all} with half of its near side`);
  // the page gives a phone its degrees by the shape of the picture, and on its side the horizon stands over the buttons at the widest angle: the picture is 296 to 330 px high there, and they end 56 px over its foot
  const lowOf = (w, h) => new Function('$', `${cut(A, 'const portrait = ', 'const PRESETS')}\nreturn stormLow();`)(() => ({ clientWidth: w, clientHeight: h })); assert.deepEqual([[1366, 840], [390, 523], [390, 412], [844, 330], [844, 390], [400, 400]].map((a) => lowOf(...a)), [7, 12, 12, 13, 13, 13]);
  assert.ok(A.includes('t: () => stormView(app.clouds.cells, stormLow()).t, get fov() { return stormView(app.clouds.cells, stormLow()).fov; }')); for (const h of [296, 316, 330, 390]) { const y = (h / 2) * (1 - Math.tan((37 - 13) * Math.PI / 180) / Math.tan(37 * Math.PI / 180)); assert.ok(y > 60, `${h} px: the horizon ${y.toFixed(0)} px over the foot of the picture`); }
  // where the page asks
  assert.match(A, /const own = !placed \|\| \(!tween\.on && camera\.position\.distanceTo\(placed\) > 1\), to = cloudView\(app\.view, tween\.on \? placed\.y : camera\.position\.y, own, app\.clouds, cloudsWere\);/); assert.match(A, /cloudsWere = app\.clouds; app\.clouds = cloudNow\(\);/);
  assert.match(A, /mountWeather\(\$\('#wxExplore'\), wxApi, \{ open: [^}]*look: lookAtStorm \}/); assert.ok(!/mountWeather\(\$\('#wxTrain'\), wxApi, /.test(A));
  // the panel's button to a storm that no thunder brings near: it says where the storm is, since clouds and haze often hide it
  const done = [], look = new Function('app', 'setView', 'selectSpot', 'intoSight', 'viewport', 'toast', 'wxNum', `${cut(A, '  function lookAtStorm() {', '  wxPanels.push(mountWeather')}\nreturn lookAtStorm;`)({ clouds: s }, (v) => done.push(v), () => {}, () => {}, null, (t) => done.push(t), (x) => String(Math.round(x))); look();
  assert.equal(done[0], 'storm'); assert.match(done[1], new RegExp(`^CB อยู่กลางภาพ ห่างราว ${Math.round(s.cells[0].dist_m / 1000)} กม\\. \\(ค่าประมาณ\\) · ถ้ามองไม่เห็น `));
});
test('the page: the default day opens with the usual few clouds, and says so before the script runs', () => {
  const A = read('src/90-app.js'), amt = new Function('wxAmtTh', `${A.match(/const CLOUD_AMT = [^\n]*/)[0]}\nreturn CLOUD_AMT;`)(M.wxAmtTh), idx = +A.match(/visIdx: 5, cloudIdx: (\d),/)[1];
  assert.equal(amt[idx], 'FEW'); assert.ok(read('src/template.html').includes(`<output id="outCloud">${M.wxAmtTh('FEW')}</output>`));
});
test('the page: a cloud whose amount no report gives: the slider stands at the amount drawn and says that it is not known', () => {
  const R = pageRig(), at = (g) => { R.setWeather(paste(`VTBD 010000Z 25005KT 6000 ${g} 27/24 Q1008`).state); assert.equal(R.$('#inCloud').attrs['aria-valuetext'], R.out()[3]); return [R.pos()[3], R.out()[3]]; };
  assert.deepEqual(['///020', '//////CB', 'FEW018 ///080', 'SCT020', 'NSC', 'VCTS NSC'].map(at), [[1, 'ไม่ทราบปริมาณ (ฉากใช้ FEW)'], [1, 'ไม่ทราบปริมาณ (ฉากใช้ FEW)'], [1, 'เล็กน้อย (FEW)'], [2, 'บางส่วน (SCT)'], [0, 'ไม่มี'], [0, 'มีแต่ CB/TCU']]);
});
test('the page: a low overcast of the LCL is IMC for the circuit and the gates of the flight, as in the brief', () => {
  const R = pageRig(), { app } = R, T = app.train; app.mode = 'train'; T.scene = 'east';
  try {
    M.setAircraft(CARDS.trainer.card); R.setWeather(wxEdit(climoState(10, 420), { cloud: 'OVC' })); assert.equal(R.circuitWhy(), null); assert.deepEqual([R.flightOpts().imc, !!R.flightOpts().circuit], [false, true]);
    app.cloudBase = 'lcl'; R.applyWeather(); assert.ok(app.clouds.layers[0].base_m < 250, `${app.clouds.layers[0].base_m} m`); assert.equal(R.circuitWhy(), M.CIRCUIT_IMC); assert.deepEqual([R.flightOpts().imc, R.flightOpts().circuit], [true, false]); assert.deepEqual(R.newTraining().ev.gateFt, [1000, 500, 300]);
    const el = new El(), foot = new El(); foot.append(new El('small')); el.append(new El(), foot); UI.wxBrief(el, app.wxs, '21R', true, 1005, 'lcl'); assert.match(el.textContent, /IMC \(เพดานเมฆที่เป็นค่าประมาณต่ำกว่า 1,500 ft\) · เพิ่มจุดตรวจความเสถียรที่ 1,000 ft/);
  } finally { M.setAircraft(CARD); setActiveRunway('21R'); }
});
test('the page: the wind cards: headwind or tailwind in words, and for VRB the most that can come across', () => {
  const R = pageRig(); setActiveRunway('21R'); assert.deepEqual(Object.keys(R.cards()), ['calm', 'head', 'xr', 'xl'], 'no weather, no fifth card');
  R.setWeather(sceneState('ts_sep_evening')); assert.match(R.cards().wx, /^<b>ลมตามสภาพอากาศ<\/b><em>230°T\/15 kt<\/em><span>ลมปะทะหน้า 14 kt · ลมขวาง 5 kt · ปั่นป่วนเล็กน้อย<\/span>$/);
  R.setWeather(sceneState('cool_jan_morning_haze')); assert.match(R.cards().wx, /<span>ลมส่งท้าย 3 kt · ลมขวาง 2 kt/);
  R.setWeather(paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG').state); assert.match(R.cards().wx, /<em>VRB\/5G16 kt<\/em><span>ลมขวางได้ถึง 5 kt · ปั่นป่วนเล็กน้อย · ทิศแปรปรวน<\/span>$/); assert.doesNotMatch(R.cards().wx, /ลมปะทะหน้า|ลมส่งท้าย/);
  R.setWeather(null); setActiveRunway('03L');
});
test('the page: a slider edits the state in use and leaves the viewer\'s own values, the clock and the training wind alone', () => {
  const R = pageRig(), { app } = R; R.setWeather(sceneState('ts_sep_evening')); const clock = R.clock(); app.train.scn = 'xl'; app.demo = {};
  for (const [i, amt] of [[1, 'FEW'], [2, 'SCT'], [3, 'BKN'], [4, 'OVC']]) { R.slide('#inCloud', i); assert.deepEqual([app.wxs.clouds.map((c) => c.amt), R.pos()[3], R.out()[3]], [[amt], i, `${M.WX_AMT_TH[amt]} (${amt})`], 'a step is the amount it names'); }
  R.calls.panels = R.calls.light = R.calls.env = 0; R.slide('#inVis', 3); assert.deepEqual([R.calls.panels, R.calls.light, R.calls.env], [1, 1, 0], 'the panels follow an edit, and so does the light, with the sun where it is'); R.slide('#inCloud', 0); assert.ok(app.demo, 'same runway: the demo flight goes on'); R.slide('#inWdir', 40);
  assert.deepEqual([R.out(), R.pos(), app.demo], [['040°T', '15 kt', '5 กม.', 'มีแต่ CB/TCU', '03L · ลมปะทะหน้า 15 kt'], [40, 15, 3, 0], null]); assert.deepEqual([app.wxs.id, app.wxs.edited, app.wxs.visibility_m, app.wxs.clouds], ['ts_sep_evening', true, 5000, []]);
  assert.deepEqual([app.visIdx, app.cloudIdx, R.clock(), app.train.scn, app.train.rwy], [5, 1, clock, 'xl', '03L']);
  assert.deepEqual(['#inWdir', '#inWkt', '#inVis', '#inCloud'].map((q) => R.$(q).attrs['aria-valuetext']), R.out().slice(0, 4), 'after a slider too');
  R.setWeather(null); assert.deepEqual(app.wind, { fromDeg: 40, kt: 9 }, 'the viewer\'s wind was never written');
});
test('the page: never under a running training flight; a METAR sets its own date; a changing wind reaches both flights', () => {
  const R = pageRig(), { app } = R, T = app.train; app.mode = 'train';
  for (const st of ['fly', 'result']) { T.state = st; assert.equal(R.setWeather(sceneState('fog_feb_dawn')), false); assert.equal(app.wxs, null); }
  T.state = 'setup'; R.calls.preview = R.calls.cards = 0; const s = paste('VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG', Date.UTC(2026, 5, 1, 6)).state;
  assert.equal(R.setWeather(s), true); assert.deepEqual([R.calls.preview, R.calls.rwy.at(-1), R.clock()], [1, T.rwy, [6, 1, 720]], 'the preview flight is rebuilt on the runway in use'); assert.equal(R.calls.cards, 1, 'and the wind list gains its card');
  assert.deepEqual(R.out().slice(0, 2), ['VRB', '5G16 kt']); assert.equal(R.windTxt(R.scnOf('wx')), 'VRB/5G16'); assert.equal(R.windTxt(SCENARIOS.calm), 'สงบ'); assert.equal(R.windTxt({ rel: 0, kt: 10 }), `${String(M.windFrom({ rel: 0, kt: 10 })).padStart(3, '0')}°T/10`);
  const o = R.flightOpts(); assert.deepEqual([o.wind.fromDeg, o.wind.kt, o.wind.gust, o.wind.W20, o.oatC, o.qnh, o.dewC], [s.wind.fromDeg, 5, 11, s.turbulence.W20kt, 33, 1007, 23]);
  for (const f of [R.newTraining(), R.newDemo()]) { const d0 = f.ac.wind.fromDeg; for (let i = 0; i < 240 * 20; i++) f.tick(f.dt); assert.notEqual(f.ac.wind.fromDeg, d0, 'VRB wanders'); assert.deepEqual([f.W20, f.appr.gust], [s.turbulence.W20kt, 11]); }
  T.scn = 'head'; const h = R.newTraining(); for (let i = 0; i < 240; i++) h.tick(h.dt); assert.equal(h.ac.wind.fromDeg, M.windFrom(SCENARIOS.head), 'a fixed scenario keeps its steady wind'); assert.equal(h.oatC, 33);
  app.wxs = null; T.scn = 'wx'; assert.equal(R.setWeather(null), true);   // nothing in use: nothing to do
});
test('the page: a circuit in a weather state: the end that lands with the wind, refused in IMC and in too much wind with the reason, back by itself after it, and the options of its flight', () => {
  const R = pageRig(), { app } = R, T = app.train, REFM = Date.UTC(2026, 5, 1, 6); app.mode = 'train';
  const type = (id) => { T.type = id; M.setAircraft(CARDS[id].card); }, pick = (scene, rwy) => { T.scene = scene; T.rwy = rwy ?? T.rwy; R.fitRunway(); };
  const scenes = () => { R.writeScenes(R.circuitDef()); return { off: $('#sceneList').kids.map((b) => !!b.disabled), on: $('#sceneList').kids.map((b) => b.attrs['aria-pressed'] === 'true'), why: $('#sceneList').kids[1].lastChild.textContent, txt: $('#sceneTxt').hidden ? null : $('#sceneTxt').textContent, dist: !$('#distBlk').hidden, rwy: $('#rwyList').kids.filter((b) => !b.disabled).map((b) => b.dataset.r) }; }, { $ } = R;
  try {
    // the default day: as before, the first end of the circuit, whatever the wind
    pick('east', '03L'); assert.equal(T.rwy, '21L'); assert.equal(R.flightOpts().imc, false); assert.equal(R.flightOpts().circuit.type, 'trainer'); assert.deepEqual(scenes(), { off: [false, false, false], on: [false, true, false], why: 'ฝั่งตะวันออกของสนาม · เริ่มกลาง downwind ที่ 1,000 ft', txt: $('#sceneTxt').textContent, dist: false, rwy: ['21L', '03R'] });
    // a VMC state: 21 with a southerly, 03 with a north-easterly, on the ends of the circuit chosen; a slider's edit too
    R.setWeather(sceneState('ts_sep_evening')); assert.deepEqual([T.rwy, FIELD.rwy, R.flightOpts().imc], ['21L', '21L', false]);
    R.slide('#inWdir', 50); assert.equal(T.rwy, '03R'); let f = R.newTraining(); assert.deepEqual([f.run.c.end.id, f.run.c.def.id, f.ac.wind.fromDeg, f.ac.wind.kt, f.oatC, f.W20], ['03R', 'east', 50, 15, 27, 15]);
    R.slide('#inWdir', 230); assert.equal(T.rwy, '21L'); pick('west'); assert.equal(T.rwy, '21R'); R.slide('#inWdir', 50); assert.equal(T.rwy, '03L'); T.rwy = '21R'; R.slide('#inWkt', 12); assert.equal(T.rwy, '21R', 'the viewer\'s own choice of an end stays');
    // IMC, by a scene or by the visibility slider: straight in from there on, the gate at 1,000 ft, the choice remembered and said
    pick('east'); R.setWeather(sceneState('fog_feb_dawn')); assert.equal(R.circuitDef(), null); assert.equal(T.scene, 'east'); assert.deepEqual([T.rwy, R.flightOpts().circuit, R.flightOpts().imc], ['21R', false, true]); f = R.newTraining(); assert.deepEqual([f.run, f.ev.gateFt], [null, [1000, 500, 300]]);
    let S = scenes(); assert.deepEqual([S.off, S.on, S.why, S.dist, S.rwy.length], [[false, true, true], [true, false, false], M.CIRCUIT_IMC, true, 4]); assert.match(S.txt, /^เลือกวงจรฝึก 21L\/03R ไว้ แต่บินวงจรในอากาศนี้ไม่ได้ เที่ยวนี้จึงร่อนตรงแทน/); assert.doesNotMatch(S.txt, /ลมปั่นป่วน/);
    T.scn = 'xl'; assert.equal(R.flightOpts().imc, true, 'one of the four fixed winds flies in the state\'s visibility too'); T.scn = 'wx';
    R.slide('#inVis', 3); assert.equal(app.wxs.visibility_m, 5000); assert.equal(app.wxs.imc, false); assert.deepEqual([R.circuitDef().id, T.rwy, R.flightOpts().circuit.type, R.flightOpts().imc], ['east', '21L', 'trainer', false], 'back with 5 km');
    S = scenes(); assert.deepEqual([S.off, S.on], [[false, false, false], [false, true, false]]); R.slide('#inVis', 2); assert.equal(R.flightOpts().circuit, false); pick('straight'); assert.equal(scenes().txt, null, 'nothing held once straight in is the choice'); T.scene = 'east';
    // too much wind for the type: refused with the wind and the crab; with a fixed wind of the list, or another type, it is back
    const gale = paste('VTBD 010500Z 21032KT 9999 FEW020 31/23 Q1009', REFM).state; type('da40d'); R.setWeather(gale); S = scenes(); assert.match(S.why, /^ลมแรงเกินไปสำหรับวงจรของแบบนี้: ราว 51 kt ที่ความสูงวงจร ต้องหันหัวแก้ลมเกิน 45° \(ค่าประมาณ\)$/); assert.match(S.txt, /ร่อนตรงแทน .* · ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง/); assert.deepEqual([S.off, T.rwy, R.flightOpts().circuit], [[false, true, true], '21R', false]); assert.equal(R.newTraining().run, null);
    R.cards(); $('#scnList').kids.find((b) => b.dataset.k === 'head').onclick(); assert.deepEqual([T.scn, R.circuitDef().id, T.rwy, FIELD.rwy], ['head', 'east', '21L', '21L']); assert.equal(R.newTraining().run.c.end.id, '21L'); T.scn = 'wx'; type('c172s'); assert.equal(R.circuitWhy(), null); R.fitRunway(); assert.equal(R.newTraining().run.c.type, 'c172s');
    // refused for the wind, straight in: a runway picked by hand stays when the weather is edited; one a circuit chose follows the wind
    type('da40d'); R.setWeather(gale); assert.equal(T.rwy, '21R'); R.pickRunway('21L'); R.slide('#inCloud', 2); assert.deepEqual([T.rwy, R.circuitDef()], ['21L', null]); R.slide('#inWdir', 30); assert.equal(T.rwy, '21L');
    type('trainer'); R.setWeather(gale); assert.equal(T.rwy, '21L'); type('da40d'); R.fitRunway(); assert.deepEqual([T.rwy, R.circuitDef()], ['21L', null]); R.slide('#inWdir', 30); assert.equal(T.rwy, '03L');
    // the wind cards are built again when a circuit comes back: the keyboard stays on its card
    let on = null; DOC.activeElement = { closest: (q) => q === '#scnList', dataset: { k: 'head' } }; El.prototype.focus = function () { on = this.dataset.k; }; R.cards(); assert.equal(on, 'head'); on = null; DOC.activeElement = { closest: () => null }; R.cards(); assert.equal(on, null); delete DOC.activeElement; delete El.prototype.focus;
    // the danger of that wind is said straight in as well, with no circuit picked; the reason stands on one card only
    T.scene = 'straight'; S = scenes(); assert.match(S.txt, /^ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง/); assert.equal($('#sceneTxt').className, 'hint alert'); assert.equal($('#sceneList').kids[2].lastChild.textContent, 'บินไม่ได้ตอนนี้ ด้วยเหตุผลเดียวกัน'); T.scene = 'east';
    // … for every type, by the wind alone: also where its circuit could be flown (then beside the circuit's own text), or where another reason refuses one
    type('a320ceo'); S = scenes(); assert.deepEqual([S.why, S.off], [M.CIRCUIT_NONE, [false, true, true]]); assert.match(S.txt, /^ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง/);
    const windy = (wind, id, scene = 'straight') => { type(id); T.scene = scene; R.setWeather(paste(`VTBD 010500Z ${wind}KT 9999 FEW020 31/23 Q1009`, REFM).state); S = scenes(); assert.equal($('#sceneTxt').className === 'hint alert', /ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง .*\(ค่าประมาณ/.test(S.txt ?? '')); return $('#sceneTxt').className === 'hint alert'; };
    for (const id of ['trainer', 'c172s']) { assert.ok(windy('21030G50', id), id); assert.equal(R.circuitWhy(), null, `${id}: the crab limit of a circuit does not refuse it`); }
    assert.ok(windy('30030G45', 'c172s')); assert.ok(windy('21025G45', 'da40d')); assert.ok(windy('30030G45', 'c172s', 'east')); assert.match(S.txt, /^บิน downwind .* · ลมปั่นป่วน/);
    assert.ok(!windy('21018G30', 'da40d')); assert.ok(!windy('21029', 'c172s')); assert.ok(windy('21030', 'c172s')); type('c172s'); R.setWeather(sceneState('fog_feb_dawn')); assert.equal(scenes().txt, null);
    R.setWeather(paste('VTBD 010500Z 21035G50KT 1500 +RA OVC010 25/24 Q1005', REFM).state); T.scene = 'east'; S = scenes(); assert.equal(S.why, M.CIRCUIT_IMC); assert.match(S.txt, /ร่อนตรงแทน .* · ลมปั่นป่วนขนาดนี้ลงจอดเสี่ยง/, 'in IMC too');
    T.scene = 'straight'; for (const k of Object.keys(SCENARIOS)) { T.scn = k; assert.equal(scenes().txt, null, k); } T.scn = 'wx'; T.scene = 'east'; type('a320ceo'); R.setWeather(gale);
    // the default day again: the runway and the wind from before, and the circuit on the ends it has
    type('trainer'); R.fitRunway(); R.setWeather(null); assert.deepEqual([T.scene, T.rwy, T.scn, R.flightOpts().imc], ['east', '21L', 'xr', false]);
    for (const id of ['trainer', 'c172s', 'da40d']) for (const k of Object.keys(SCENARIOS)) { type(id); T.scn = k; assert.equal(R.circuitWhy(), null); }
  } finally { M.setAircraft(CARD); setActiveRunway('21R'); }
});
test('the page wiring: both hosts, no HTML from the panel, keys typed in the box, credits, and the last places that use the state', () => {
  const APP = code('src/90-app.js'), UISRC = code('src/86-wxui.js'), html = read('src/template.html');
  for (const id of ['wxExplore', 'wxTrain']) { assert.equal(html.split(`id="${id}"`).length, 2, id); assert.ok(APP.includes(`mountWeather($('#${id}'), wxApi`), id); }
  assert.doesNotMatch(UISRC, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|\beval\b|fetch\(/);
  assert.match(APP, /if \(app\.wxs\) wxBrief\(\$\('#brief'\), app\.wxs, app\.train\.rwy, app\.train\.scn === 'wx', imcNow\(\) && startFt\(\), app\.cloudBase\);/);
  // the choice of the base: read safely, saved, drawn at once, in the briefing of the training setup too
  const stored = APP.match(/cloudBase: (store\.get\('afl-cloudbase'[^,]*, 'metar'\) === 'lcl' \? 'lcl' : 'metar'),/)[1]; assert.deepEqual(['lcl', 'metar', 'junk', null, 1].map((v) => new Function('store', `return ${stored}`)({ get: () => v })), ['lcl', 'metar', 'metar', 'metar', 'metar']);
  const did = [], set = new Function('app', 'store', 'applyWeather', 'refreshWx', 'keepOverview', 'fitRunway', 'refreshSetup', 'previewFlight', `return ${APP.match(/setBase: (\(rule\) => \{.*?\}) \};/)[1]}`), W = { mode: 'explore' }, go = set(W, { set: (...a) => did.push(a.join()) }, ...['draw', 'words', 'view', 'runway', 'setup', 'flight'].map((k) => () => did.push(k)));
  go('lcl'); assert.deepEqual([W.cloudBase, did.splice(0)], ['lcl', ['afl-cloudbase,lcl', 'draw', 'words', 'view']]); W.mode = 'train'; go('metar'); assert.deepEqual([W.cloudBase, did], ['metar', ['afl-cloudbase,metar', 'draw', 'words', 'view', 'runway', 'setup', 'flight']], 'a flight of the setup is made again under the new rule: it may be IMC now');
  assert.match(html, /id="inCloud" min="0" max="4" step="1"><output id="outCloud">เล็กน้อย \(FEW\)<\/output>/);
  assert.match(APP, /for \(const k of app\.wxs \? \['wx', \.\.\.scnKeys\] : scnKeys\)/); assert.match(APP, /\$\('#scSub'\)\.textContent = `[^`]*scnOf\(app\.train\.scn\)\.label/);
  // nothing of a pasted report goes through innerHTML: the wind card's words are the panel's own, its wind only numbers and VRB
  for (const m of APP.matchAll(/innerHTML = [^\n]*/g)) assert.doesNotMatch(m[0], /app\.wxs|\.raw\b|\.warnings/, m[0].slice(0, 90));
  assert.match(APP, /if \(m === 'explore' && FIELD\.rwy !== inUse\(\)\) app\.demo = null;/, 'the demo flight does not go on in the frame of the training runway');
  // letters typed in the box are not flight keys: the page's own rule for text fields
  assert.match(APP, /if \(tg && \(\/\^\(select\|textarea\)\$\/i\.test\(tg\.tagName\)[^\n]*\) return;/, '90-app.js leaves the keys of a text box alone');
  // the real flight takes the wandering wind too; both wind lists are built with the state's card; the panels follow the clock, 1–12
  assert.match(APP, /function startFlight\(\) \{[^}]*app\.flight = newTraining\(\);/); assert.match(APP, /else \{ useType\(app\.train\.type\); fitRunway\(\);/);
  assert.match(cut(APP, '  function applyTime() {', '\n  }\n'), /refreshWx\(\);$/); assert.match(APP, /clock: \(\) => \{ const lp = localParts\(app\.date\); return \{ month: lp\.m \+ 1, min: lp\.min \}; \}, runway: \(\) => inUse\(\)/);
  // the briefing's air is the state's, its wind the one chosen; the result names the weather
  assert.match(APP, /const sc = scnOf\(app\.train\.scn\), wx = app\.wx,/); assert.match(APP, /\['ลมผิวพื้น \(ทิศจริง\)', windTxt\(sc\)\]/); assert.match(APP, /\$\('#scSub'\)\.textContent = `[^`]*app\.wxs \? app\.wxs\.label/);
  assert.match(html, /\.wx textarea::placeholder \{ color: var\(--muted\); opacity: 1; \}/, 'the example in the box is readable (the browser\'s own grey is under 4.5:1 there)');
  // credits: METAR statistics, PM2.5 and its licence, and the WMO normals as NCEI asks (04-weather.md §2.1, §11)
  for (const re of [/mesonet\.agron\.iastate\.edu/, /href="https:\/\/mdpi\.com\/1660-4601\/17\/19\/7298"[^>]*>Fold et al\. 2020</, /creativecommons\.org\/licenses\/by\/4\.0/, /สถานี 48456 \(<a href="https:\/\/ncei\.noaa\.gov\/archive\/accession\/0253808"[^>]*>WMO Member Nations 2023, NOAA NCEI</]) assert.equal([...html.matchAll(/<p class="foot">.*<\/p>/g)].filter((m) => re.test(m[0])).length, 2, `credit in the footer of both panes: ${re}`);
  const u = new URL(UI.WX_METAR_URL); assert.deepEqual([u.protocol, u.host, u.pathname, u.searchParams.get('ids')], ['https:', 'aviationweather.gov', '/api/data/metar', 'VTBD']);
});
