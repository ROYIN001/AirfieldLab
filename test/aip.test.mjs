// AIP Thailand AD 2 VTBD against the simulator (research round 5 §1, tests T-A01…T-A19, T-A21, T-A22, T-A24, T-A25;
// plan item A3; T-A20, T-A23, T-I01, T-I04, T-B04, T-B05 and the 21 JAN 2027 issue, plan item D4).
// test/fixtures/aip_vtbd_current.json holds the values published in the cycle it names (meta, AIRAC
// 29 OCT 2026, numbers only, © CAAT): this file checks that RWY_DATA in src/15-geo.js, the geometry derived from it and
// the AIP facts quoted in the Thai UI text still match it. A new AIRAC cycle updates the fixture first; a value that
// changed then fails here, and test/licenses.test.mjs (T-K05) asks for the new cycle in the footer and comments.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
const { RWY_END, RUNWAYS, llToNE, FT, DEG, setActiveRunway, gpHeight, ARP, MAGVAR, magHeading, brgText, THR_ELEV_SRC, WDI, WDI_POS } = M;
const NM = 1852;   // m, international nautical mile (ICAO Annex 5)

const AIP = JSON.parse(fs.readFileSync(new URL('./fixtures/aip_vtbd_current.json', import.meta.url), 'utf8')).aip_vtbd_current;
const ENDS = ['03L', '21R', '03R', '21L'];
const ILS = ENDS.filter((id) => AIP.ends[id].approach.kind === 'ILS');
const rwyOf = (id) => RUNWAYS.find((r) => r.ends.includes(id));
const rwyAIP = (id) => AIP.runways[rwyOf(id).id];
// (s, t) of a point in a runway end's frame: s along the landing direction from the threshold, t to the right
const st = (id, p) => { const E = RWY_END[id], dn = p[0] - E.thr[0], de = p[1] - E.thr[1]; return [dn * E.u[0] + de * E.u[1], dn * E.r[0] + de * E.r[1]]; };
const stLL = (id, o) => st(id, llToNE(o.lat, o.lon));
const near = (a, b, tol) => Math.abs(a - b) <= tol;
const fx = (v, n = 1) => v.toFixed(n);

test('fixture: AIP cycle, units and the published values the tests below read', () => {
  assert.match(AIP.meta.airac_effective, /^\d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(Object.keys(AIP.ends).sort(), [...ENDS].sort());
  for (const id of ENDS) {
    const E = AIP.ends[id];
    assert.ok(Number.isFinite(E.thr.lat) && Number.isFinite(E.thr.lon) && Number.isFinite(E.papi.meht_ft), id);
    assert.ok(Number.isFinite(E.declared.tora) && Number.isFinite(E.declared.lda), id);
  }
});

test('RWY_DATA matches the fixture: thresholds, widths, MEHT, ILS idents, frequencies, LOC and GP positions, RDH', () => {
  for (const id of ENDS) {
    const E = RWY_END[id], A = AIP.ends[id], a = E.appr, R = rwyAIP(id);
    const [n, e] = llToNE(A.thr.lat, A.thr.lon);   // fixture lat/lon carry 8 decimals (≈ 1 mm)
    assert.ok(near(E.thr[0], n, 0.01) && near(E.thr[1], e, 0.01), `${id} threshold off by ${fx(Math.hypot(E.thr[0] - n, E.thr[1] - e), 3)} m`);
    assert.equal(E.w, R.wid_m, `${id} width`);
    assert.equal(E.disp, A.disp_m, `${id} displaced threshold`);
    assert.ok(near(E.meht, A.papi.meht_ft * FT, 1e-9), `${id} MEHT ${fx(E.meht / FT, 2)} ft, AIP ${A.papi.meht_ft} ft`);
    assert.equal(a.kind, A.approach.kind, `${id} approach kind`);
    if (a.kind === 'ILS') {
      const P = A.approach;
      assert.equal(a.ident, P.ident, `${id} ident`);
      assert.equal(a.cat, P.cat, `${id} ILS category`);
      assert.equal(Number(a.freq), P.loc_mhz, `${id} LOC frequency`);
      assert.equal(a.rdhFt, P.rdh_ft, `${id} RDH`);
      const loc = llToNE(...a.loc), L = llToNE(P.loc.lat, P.loc.lon);
      assert.ok(Math.hypot(loc[0] - L[0], loc[1] - L[1]) < 0.01, `${id} LOC antenna position`);
      if (a.gp) {
        const g = llToNE(...a.gp), G = llToNE(P.gp.lat, P.gp.lon);
        assert.ok(Math.hypot(g[0] - G[0], g[1] - G[1]) < 0.01, `${id} GP antenna position`);
      }
    } else {
      assert.equal(a.tchFt, A.approach.tch_ft, `${id} RNP TCH (AD 2.24 chart; AD 2.19 lists no ILS)`);
    }
  }
});

test('RWY_DATA matches the fixture: approach lights, TDZ lights, centre line lights, concrete runway ends', () => {
  for (const id of ENDS) {
    const E = RWY_END[id], A = AIP.ends[id];
    const m = /^(SALS|CAT)(\d+)$/.exec(E.als);
    assert.ok(m, `${id} ALS code ${E.als}`);
    if (m[1] === 'SALS') assert.ok(A.als.type.startsWith('SALS') && A.als.len_m === Number(m[2]), `${id} ${E.als} vs AIP ${A.als.type} ${A.als.len_m} m`);
    else assert.ok(A.als.type === 'CAT ' + 'I'.repeat(Number(m[2])) && A.als.len_m === 900, `${id} ${E.als} vs AIP ${A.als.type} ${A.als.len_m} m`);
    assert.equal(E.tdz, A.tdz_lgt_m > 0, `${id} TDZ lights (AIP ${A.tdz_lgt_m} m)`);
  }
  for (const R of RUNWAYS) {
    const A = AIP.runways[R.id];
    assert.equal(R.cl, A.rcl !== 'NIL', `${R.id} centre line lights`);
    const c = /concrete (\d+) m from THR 03L end and (\d+) m from THR 21R end/.exec(A.surface);
    assert.deepEqual(R.conc, c ? [Number(c[1]), Number(c[2])] : [0, 0], `${R.id} concrete ends`);
  }
});

test('T-A01 T-A02 runway lengths from the threshold coordinates match AD 2.12 (±3 m)', () => {
  for (const R of RUNWAYS) {
    const L = AIP.runways[R.id].len_m;
    assert.ok(near(R.len, L, 3), `${R.id} ${fx(R.len)} m, AIP ${L} m`);
  }
});

test('T-A03 T-A04 landing distance available on each end matches the declared LDA (±3 m); 21L displaced 350 m', () => {
  for (const id of ENDS) assert.ok(near(RWY_END[id].lda, AIP.ends[id].declared.lda, 3), `${id} LDA ${fx(RWY_END[id].lda)} m, AIP ${AIP.ends[id].declared.lda} m`);
  assert.equal(RWY_END['21L'].disp, 350);
});

test('T-A05 declared distances: TODA − TORA = the 150 m clearway, ASDA = TORA, TORA = runway length', () => {
  for (const id of ENDS) {
    const D = AIP.ends[id].declared, R = rwyAIP(id), k = rwyOf(id).ends.indexOf(id);
    assert.equal(D.toda - D.tora, R.cwy_m[k], `${id} TODA ${D.toda} − TORA ${D.tora}`);
    assert.equal(D.asda, D.tora, `${id} ASDA`);
    assert.equal(D.tora, R.len_m, `${id} TORA`);
  }
});

test('T-A06 the 3° glide path crosses each threshold at the published RDH (03R: the TCH of its RNP chart) ±0.01 m', () => {
  try {
    for (const id of ENDS) {
      const P = AIP.ends[id].approach, ft = P.kind === 'ILS' ? P.rdh_ft : P.tch_ft;
      assert.equal(P.kind === 'ILS' ? P.gp_deg : P.vpa_deg, 3, `${id} published path angle (the sim flies 3° on every end)`);
      setActiveRunway(id);
      assert.ok(near(gpHeight(0), ft * FT, 0.01), `${id} gp(0) ${fx(gpHeight(0), 3)} m, AIP ${ft} ft`);
    }
  } finally { setActiveRunway('21R'); }
});

test('T-A07 PAPI distance solved from the AIP MEHT in the drawn geometry (PR #5 values 424.9/384.8/373.1/376.0 m)', () => {
  // estimate: AD 2.14 publishes MEHT but no distance; light 0.64 m high, 2°50′ unit 33 m outside the edge (PAPI_GEOM)
  const G = M.PAPI_GEOM;
  for (const [id, d] of [['03L', 424.9], ['21R', 384.8], ['03R', 373.1], ['21L', 376.0]]) {
    const E = RWY_END[id], eye = G.h + Math.hypot(E.papi, E.w / 2 + G.off[2]) * Math.tan(G.ang[2] * DEG);
    assert.ok(near(E.papi, d, 0.1), `${id} PAPI ${E.papi} m (expect ${d})`);
    assert.ok(near(eye, AIP.ends[id].papi.meht_ft * FT, 0.01), `${id} eye at MEHT ${fx(eye, 3)} m vs ${fx(AIP.ends[id].papi.meht_ft * FT, 3)} m`);
  }
});

test('T-A08 the PAPI stands beyond the ILS glide-path origin on every ILS end', () => {
  for (const id of ILS) {
    const E = RWY_END[id];
    assert.ok(E.papi > E.aim, `${id} PAPI ${E.papi} m, GP origin ${fx(E.aim)} m`);
  }
});

test('T-A09 T-A10 true bearings from the coordinates: 03L/21R within 0.5° of 029°/209°, 03R/21L 28.75° (published 028°)', () => {
  for (const id of ['03L', '21R']) assert.ok(near(RWY_END[id].hdg, AIP.ends[id].true_brg_pub, 0.5), `${id} ${fx(RWY_END[id].hdg, 3)}°`);
  // AD 2.12 rounds 03R/21L to 028°/208°, 0.74° off its own coordinates; the sim follows the coordinates
  for (const id of ['03R', '21L']) assert.ok(near(RWY_END[id].hdg, AIP.ends[id].true_brg_from_coords, 0.05), `${id} ${fx(RWY_END[id].hdg, 3)}°`);
  assert.ok(!near(RWY_END['03R'].hdg, AIP.ends['03R'].true_brg_pub, 0.5), '03R must not be forced to the rounded 028°');
});

test('T-A11 the ARP (origin) is on the 03L/21R centre line, 1,510 m from THR 21R (AD 2.2) ±3 m', () => {
  const [s, t] = st('21R', [0, 0]);
  assert.ok(near(s, 1510, 3) && near(t, 0, 3), `s ${fx(s)} m, t ${fx(t)} m`);
});

test('T-A12 the ARP published in this cycle (rounded to whole seconds) is 8.0 m north and 14.7 m west of the origin', () => {
  const P = AIP.arp.published_current, [n, e] = llToNE(P.lat, P.lon);
  assert.ok(Math.hypot(n, e) <= 22 && near(n, 8.0, 0.2) && near(e, -14.7, 0.2), `n ${fx(n, 2)} m, e ${fx(e, 2)} m`);
  assert.ok(near(n, P.en[1], 0.2) && near(e, P.en[0], 0.2), 'fixture [e, n]');
});

test('T-A13 T-A16 localizers beyond the far threshold: 21R 300 m (±5), 21L between the published 225 m and the coordinates', () => {
  const v21R = RWY_END['21R'].locDist - RWY_END['21R'].lda, v21L = RWY_END['21L'].locDist - RWY_END['21L'].lda;
  assert.ok(near(v21R, AIP.ends['21R'].approach.pub_loc_from_opp_thr_m, 5), `21R ${fx(v21R)} m`);
  assert.ok(near(st('21R', llToNE(...RWY_END['21R'].appr.loc))[1], 0, 3), '21R LOC on the centre line');
  assert.ok(v21L >= 222 && v21L <= 236, `21L ${fx(v21L)} m (AIP text 225 m, coordinates 232.6 m)`);
});

test('T-A14 T-A15 GP/DME 21R and 21L from AD 2.19 coordinates: 333 ±4 / 320 ±5 m in, 120 m off the centre line, between the runways', () => {
  for (const [id, side, tolS] of [['21R', -1, 4], ['21L', 1, 5]]) {   // along-track tolerances of 5a-aip.md T-A14 and T-A15
    const P = AIP.ends[id].approach, [s, t] = stLL(id, P.gp);
    assert.ok(near(s, P.pub_gp_from_thr_m, tolS) && near(Math.abs(t), P.pub_gp_offset_m, 3) && Math.sign(t) === side, `${id} GP s ${fx(s)} m, t ${fx(t)} m`);
  }
});

test('T-A17 GP 03L sits abeam the glide-path origin of its 55 ft RDH (±5 m), 121.2 m off the centre line', () => {
  const E = RWY_END['03L'], [, t] = stLL('03L', AIP.ends['03L'].approach.gp);
  assert.ok(near(E.gpAntenna, E.aim, 5) && near(Math.abs(t), 121.2, 3), `GP ${fx(E.gpAntenna)} m, origin ${fx(E.aim)} m, t ${fx(t)} m`);
});

test('T-A18 DVOR/DME BKK: n −2,306.2 m, e −1,026.4 m; 324.7 m before THR 03L, 209.4 m right of the centre line (±1 m)', () => {
  const V = AIP.navaids['DVOR/DME BKK'], [n, e] = llToNE(V.lat, V.lon), [s, t] = stLL('03L', V);
  assert.ok(near(n, -2306.2, 1) && near(e, -1026.4, 1) && near(s, -324.7, 1) && near(t, 209.4, 1), `n ${fx(n)} e ${fx(e)} s ${fx(s)} t ${fx(t)}`);
});

test('T-A19 DME channels pair with the published VHF frequencies (47 CFR § 87.475, research [A17], as ICAO Annex 10)', () => {
  // X channels in 0.1 MHz steps: 108.00–112.20 MHz → 17X–59X, 112.30–117.90 MHz → 70X–126X (Y channels sit 0.05 MHz up)
  const ch = (f) => (f <= 112.25 ? Math.round(17 + 10 * (f - 108.0)) : Math.round(70 + 10 * (f - 112.3))) + 'X';
  const pairs = ILS.map((id) => [id, AIP.ends[id].approach.loc_mhz, AIP.ends[id].approach.dme_ch]);
  pairs.push(['BKK', AIP.navaids['DVOR/DME BKK'].vor_mhz, AIP.navaids['DVOR/DME BKK'].dme_ch]);
  for (const [id, f, c] of pairs) assert.equal(ch(f), c, `${id} ${f} MHz`);
  assert.deepEqual(pairs.map((p) => p[2]), ['34X', '30X', '40X', '124X']);
});

test('T-A21 runway centre lines 390–398 m apart (393.7 m at THR 03R): no simultaneous parallel approaches', () => {
  const [a, b] = RUNWAYS, q = [b.p0[0] - a.p0[0], b.p0[1] - a.p0[1]], sep = q[0] * a.r[0] + q[1] * a.r[1];
  assert.ok(sep >= 390 && sep <= 398, `${fx(sep)} m`);
});

test('T-A22 threshold elevations: metres agree with feet (±0.2 m), except 03R in this cycle (1.0 m vs 5 ft)', () => {
  // AMDT 11/26 rounds THR 03R to 1.0 m but keeps 5 ft (1.52 m); the research keeps the 14 MAY 2026 value 1.49 m
  for (const id of ENDS) {
    const A = AIP.ends[id], m = id === '03R' ? A.thr_elev_m_20260514 : A.thr_elev_m;
    assert.ok(near(m, A.thr_elev_ft * FT, 0.2), `${id} ${m} m vs ${A.thr_elev_ft} ft`);
  }
  const A = AIP.ends['03R'];
  assert.ok(!near(A.thr_elev_m, A.thr_elev_ft * FT, 0.2), `03R published ${A.thr_elev_m} m now agrees with ${A.thr_elev_ft} ft: drop the 14 MAY value`);
});

test('T-A24 the 61 m radio mast (AD 2.10) is outside the 03R/21L strip: 886 m right of the centre line', () => {
  const mast = AIP.obstacles_ad2_10.find((o) => o.type === 'radio mast' && o.hgt_m === 61), [s, t] = stLL('03R', mast);
  const half = AIP.runways['03R/21L'].strip_m[1] / 2;
  assert.ok(Math.abs(t) > half && near(s, 2398.2, 1) && near(t, 886.2, 1), `s ${fx(s)} m, t ${fx(t)} m (strip half width ${half} m)`);
});

test('T-A25 ATZ radius 5 NM = 9,260 m around the published ARP', () => {
  assert.equal(AIP.atz.radius_nm * NM, AIP.atz.radius_m);
  assert.equal(AIP.atz.radius_m, 9260);
  assert.equal(AIP.atz.centre, AIP.arp.published_current.dms);
});

// ── plan item D4: the AIP values RWY_DATA now carries (research round 5 §1, §2; 05-airport-city/5a-aip.md) ──
const read = (p) => fs.readFileSync(new URL(p, import.meta.url), 'utf8');
// the elevation RWY_DATA holds: the 14 MAY 2026 decimals where the fixture still has them (the issue in force rounds them)
const thrElevOf = (id) => AIP.ends[id].thr_elev_m_20260514 ?? AIP.ends[id].thr_elev_m;

test('T-A05 T-A22 RWY_DATA declared distances and threshold elevations (the surveyed values of 14 MAY 2026)', () => {
  for (const id of ENDS) {
    const E = RWY_END[id], A = AIP.ends[id];
    assert.deepEqual(E.declared, { tora: A.declared.tora, toda: A.declared.toda, asda: A.declared.asda, lda: A.declared.lda }, `${id} declared distances`);
    assert.equal(E.thrElev, thrElevOf(id), `${id} threshold elevation`);
    assert.ok(near(E.declared.lda, E.lda, 3), `${id} LDA ${E.declared.lda} against the geometry ${fx(E.lda)} m`);
  }
});

test('RWY_DATA: GP and DME coordinates of every ILS as AD 2.19, and ARP.pub as AD 2.2', () => {
  for (const id of ILS) {
    const a = RWY_END[id].appr, P = AIP.ends[id].approach;
    for (const k of ['gp', 'dme']) {
      assert.ok(a[k], `${id} ${k}`);
      const q = llToNE(...a[k]), r = llToNE(P[k].lat, P[k].lon);
      assert.ok(Math.hypot(q[0] - r[0], q[1] - r[1]) < 0.01, `${id} ${k} position`);
    }
  }
  const p = AIP.arp.published_current;
  assert.ok(near(ARP.pub.lat, p.lat, 1e-8) && near(ARP.pub.lon, p.lon, 1e-8), 'ARP.pub coordinates');
  assert.equal(ARP.pub.elev, AIP.elevation.current_m);
  assert.equal(ARP.elev, AIP.elevation.precise_20260514_m, 'the origin and FIELD.elev keep the 14 MAY 2026 value');
});

test('T-A14 T-A15 the glide-path masts stand at the AIP GP coordinates (within 2 m), from E.appr.gp and no constant', () => {
  for (const id of ILS) {
    const E = RWY_END[id], P = AIP.ends[id].approach, [s, t] = stLL(id, P.gp);
    assert.ok(near(E.gpST[0], s, 2) && near(E.gpST[1], t, 2), `${id} mast at s ${fx(E.gpST[0])} t ${fx(E.gpST[1])}, AIP s ${fx(s)} t ${fx(t)}`);
    assert.ok(near(E.gpST[0], E.gpAntenna, 1e-9), `${id} gpAntenna`);
  }
  for (const id of ENDS) if (!ILS.includes(id)) assert.equal(RWY_END[id].gpST, null, `${id} has no ILS`);
  const src = read('../src/50-airfield.js');
  assert.match(src, /const \[gpS, gpT\] = E\.gpST;/, '50-airfield.js takes the mast from the AIP coordinates');
  assert.doesNotMatch(src, /'21R': 333|side \* 120/, 'the 333/320 m and 120 m constants are gone');
  const app = read('../src/90-app.js');
  assert.doesNotMatch(app, /RE\('21R', 333|, -120, /, 'the hotspot and camera follow the mast');
});

test('T-A20 MAGVAR: 0°43′W (2025) as AD 2.2, within 0.05° of WMM2025 at the ARP; magnetic = true + variation west', () => {
  const pub = /^(\d+) (\d+) ([EW]) \((\d{4})\)$/.exec(AIP.magvar.pub_text);
  assert.equal(MAGVAR.year, Number(pub[4]));
  assert.ok(near(MAGVAR.deg, AIP.magvar.pub_deg, 1e-4), `${MAGVAR.deg} vs ${AIP.magvar.pub_deg}`);
  assert.ok(near(MAGVAR.annual, AIP.magvar.annual_change_deg_per_yr, 1e-3), 'annual change');
  assert.equal(MAGVAR.text, `${pub[1]}°${pub[2]}′${pub[3]}`);
  assert.ok(Math.abs(AIP.magvar.wmm2025_deg['2025.0'] - MAGVAR.deg) <= 0.05);
  // variation west: the magnetic bearing is the larger one
  assert.ok(near(magHeading(100), 100 + 43 / 60, 1e-9));
  assert.ok(near(magHeading(359.9), 359.9 + 43 / 60 - 360, 1e-9));
  // magnetic courses of the four ends, from the coordinates' true bearings; they agree with the runway designators
  for (const [id, c] of [['03L', 29], ['21R', 209], ['03R', 29], ['21L', 209]]) {
    assert.equal(Math.round(magHeading(RWY_END[id].hdg)), c, `${id} magnetic course`);
    assert.equal(Math.round(magHeading(RWY_END[id].hdg) / 10), Number(id.slice(0, 2)), `${id} designator`);
  }
});

test('the training HUD and strip read the magnetic heading (°M), the wind stays true (°T)', () => {
  const hud = read('../src/80-hud.js'), app = read('../src/90-app.js'), tpl = read('../src/template.html');
  assert.match(hud, /const hdg = magHeading\(a\.psi \* RAD\);/);
  assert.match(hud, /HDG °M/);
  assert.match(app, /\$\('#iHdg'\)\.textContent = [^\n]*magHeading\(a\.psi \* RAD\)/);
  assert.match(tpl, /title="[^"]*แม่เหล็ก[^"]*"><small>HDG °M<\/small><b id="iHdg">/);
  assert.match(tpl, /<small>ลม °T<\/small>/);
  // the brief: magnetic runway course, threshold elevation with the issue it comes from, declared distances
  const brief = /\$\('#brief'\)\.innerHTML = (\[\[.*\])\n/.exec(app)?.[1] ?? '', cells = /const rwyCells = (\[[\s\S]*?\]\]);\n/.exec(app)?.[1] ?? '';
  assert.match(brief, /, \.\.\.rwyCells\]$/, 'the brief shows the runway cells');
  assert.match(brief, /\['ลมผิวพื้น \(ทิศจริง\)', windTxt\(sc\)\]/, 'the brief marks the wind as true');
  const D = { tora: 1, toda: 2, asda: 3, lda: 4 }, shown = new Function('FIELD', 'E', 'D', 'FT', 'fmt', 'magHeading', 'brgText', 'THR_ELEV_SRC', `return ${cells};`)(
    { rwy: '03R', rwyHdg: 28.744 }, { thrElev: 1.49 }, D, FT, (x) => String(Math.round(x)), magHeading, brgText, THR_ELEV_SRC).map(([k, v]) => `${k}: ${v}`);
  assert.deepEqual(shown, ['ทางวิ่ง (course): 03R · 029°M', `ความสูงหัวทางวิ่ง (${THR_ELEV_SRC}): 1.5 ม. (5 ft) · ฉากใช้พื้นราบ`,
    'ระยะประกาศ (declared distances) ตาม AIP: TORA 1 · TODA 2 · ASDA 3 · LDA 4 ม.']);
  // every other wind direction on the page is marked true as well: the scenario cards and the slider of the explore pane
  // (windTxt writes them, for the brief too: the fixed winds here, a weather state's own through wxWindCode, tested in wxstate)
  assert.match(app, /const windTxt = \(sc\) => \(!sc\.kt \? 'สงบ' : sc\.code \?\? `\$\{String\(windFrom\(sc\)\)\.padStart\(3, '0'\)\}°T\/\$\{sc\.kt\}`\);/);
  assert.match(app, /<em>\$\{windTxt\(sc\)\}\$\{sc\.kt \? ' kt' : ''\}<\/em>/);
  assert.match(app, /\$\('#outWdir'\)\.textContent = `[^`]*°T`/);
  assert.match(tpl, /<output id="outWdir">\d{3}°T</);
  assert.deepEqual([0, 0.4, 29.43, 359.6, -90].map((d) => brgText(d)), ['000', '000', '029', '000', '270']);
  assert.deepEqual([0, 28.715, 359.96].map((d) => brgText(d, 1)), ['000.0', '028.7', '000.0']);
});

// a hotspot card as the page shows it: the template literals of its line evaluated with the page's own data
const spotText = (id) => {
  const line = read('../src/90-app.js').split('\n').find((l) => l.startsWith(`  { id: '${id}',`)) ?? '', m = /, t: (`[^`]*`), f: (\[.*\]) \},$/.exec(line);
  assert.ok(m, `the ${id} card builds its text from the data`);
  return new Function('RWY_END', 'MAGVAR', 'magHeading', 'brgText', 'THR_ELEV_SRC', 'WDI', `return [${m[1]}, ...${m[2]}].join(' | ');`)(RWY_END, MAGVAR, magHeading, brgText, THR_ELEV_SRC, WDI);
};

test('the D4 facts in the Thai UI text follow the data: bearings, MAG VAR, threshold elevation, wind cones', () => {
  const rwy = spotText('rwyL'), thr = spotText('thr'), sock = spotText('sock');
  assert.ok(rwy.includes(`ทิศจริง ${brgText(RWY_END['03L'].hdg, 1)}° และ ${brgText(RWY_END['21R'].hdg, 1)}° (คำนวณ`), rwy);
  assert.ok(rwy.includes('ทิศจริง 028.7° และ 208.7°') && rwy.includes('ทิศแม่เหล็ก 029.4° และ 209.4° (MAG VAR 0°43′W ตาม AIP ปี 2025)'), rwy);
  assert.ok(thr.includes('เลข 21 ที่มาจากทิศแม่เหล็กราว 209°'), thr);
  assert.ok(thr.includes(`ความสูงหัวทางวิ่งนี้คือ ${thrElevOf('21R').toFixed(1)} ม. เหนือระดับน้ำทะเล (${THR_ELEV_SRC})`), thr);
  if (AIP.ends['21R'].thr_elev_m_20260514 !== undefined) assert.equal(THR_ELEV_SRC, 'AIP รอบ 14 พ.ค. 2026', 'the page names the issue the elevations come from');
  assert.ok(sock.includes('ห่างหัวทางวิ่ง 21R 375 ม. และห่างแนวกลาง 179 ม.') && sock.includes('ซ้ายของหัวทางวิ่ง 21L ห่างแนวกลาง 158 ม.') && sock.endsWith('| 375 ม. จาก THR 21R | กางเต็ม ≈ 15 kt'), sock);
  // the page script types no variation of its own, and the tooltip of the strip quotes MAGVAR
  assert.doesNotMatch(read('../src/90-app.js').replace(/\/\/ .*$/gm, ''), /MAG VAR \d|\d°\d+′[EW]/);
  const tip = `ทิศจริง ${MAGVAR.deg < 0 ? '+' : '−'} ${Math.abs(MAGVAR.deg).toFixed(1)}° (MAG VAR ${MAGVAR.text}, AIP ${MAGVAR.year})`;
  assert.deepEqual(read('../src/template.html').match(/ทิศจริง [+−] [^"]*/g), [tip]);
});

test('T-A23 AD 2.10 obstacle coordinates of this cycle are within 1.6 m of those of 14 MAY 2026', () => {
  const ll = (dms) => dms.split(' ').map((p) => { const m = /^(\d{2,3})(\d{2})(\d{2}(?:\.\d+)?)[NE]$/.exec(p); return +m[1] + +m[2] / 60 + +m[3] / 3600; });
  assert.equal(AIP.obstacles_ad2_10.length, 5);
  for (const o of AIP.obstacles_ad2_10) {
    const a = llToNE(...ll(o.dms)), b = llToNE(...ll(o.dms_20260514)), d = Math.hypot(a[0] - b[0], a[1] - b[1]);
    assert.ok(d <= 1.6, `${o.dms}: ${fx(d, 2)} m`);
  }
});

test('T-I01 llToNE of the four published thresholds gives the research points (±0.5 m)', () => {
  for (const [id, n, e] of [['03L', -1920.8, -1054.0], ['21R', 1325.5, 724.4], ['03R', -1637.8, -450.0], ['21L', 1124.5, 1065.1]]) {
    const T = AIP.ends[id].thr, q = llToNE(T.lat, T.lon);
    assert.ok(near(q[0], n, 0.5) && near(q[1], e, 0.5), `${id} [${fx(q[0])}, ${fx(q[1])}]`);
    assert.ok(near(RWY_END[id].thr[0], n, 0.5) && near(RWY_END[id].thr[1], e, 0.5), `${id} RWY_END`);
  }
});

test('T-I04 the flat ground (FIELD.elev) is within 1.2 m of every threshold elevation', () => {
  assert.equal(M.FIELD.elev, ARP.elev);
  for (const id of ENDS) assert.ok(Math.abs(RWY_END[id].thrElev - M.FIELD.elev) <= 1.2, `${id} ${RWY_END[id].thrElev} m`);
});

test('T-B04 WDI 1: 375 m in from THR 21R and 179 m left of its centre line (AD 2.15), at (701.2, 910.6)', () => {
  assert.equal(WDI[0].end, '21R');
  const [e, n] = WDI_POS[0], [s, t] = st('21R', [n, e]);
  assert.ok(near(e, 701.2, 1) && near(n, 910.6, 1), `e ${fx(e)} n ${fx(n)}`);
  assert.ok(near(s, 375, 1) && near(t, -179, 1), `s ${fx(s)} t ${fx(t)}`);
});

test('T-B05 WDI 2: left of THR 21L, 158 m off the centre line, abeam the threshold (OD-WDI: s = 0), at (1203.7, 1048.5)', () => {
  assert.equal(WDI[1].end, '21L');
  const [e, n] = WDI_POS[1], [s, t] = st('21L', [n, e]);
  assert.ok(near(t, -158, 1) && near(s, 0, 1), `s ${fx(s)} t ${fx(t)}`);
  assert.ok(near(e, 1203.7, 1) && near(n, 1048.5, 1), `e ${fx(e)} n ${fx(n)}`);
  assert.match(read('../src/50-airfield.js'), /WDI_POS/, '50-airfield.js draws the wind cones there');
});

// ── the issue of 21 JAN 2027 (AIRAC AIP AMDT 01/27): published, not yet in force, so RWY_DATA does not move ──
const NEXT = JSON.parse(read('./fixtures/aip_vtbd_2027-01-21.json')).aip_vtbd_next;

test('21 JAN 2027: listed in next_issues as changing VTBD, with its sections and the overlay fixture', () => {
  const rec = AIP.meta.next_issues.find((x) => x.effective === NEXT.effective);
  assert.ok(rec, 'the 21 JAN 2027 issue is recorded');
  assert.equal(rec.fixture, 'test/fixtures/aip_vtbd_2027-01-21.json');
  for (const s of NEXT.sections) assert.ok(rec.vtbd_changes.includes(s), `vtbd_changes names ${s}`);
  assert.ok(!/^\s*none\b/i.test(rec.vtbd_changes));
  assert.ok(AIP.meta.airac_effective < NEXT.effective, 'RWY_DATA stays on the issue in force: switch on that date');
  for (const id of ENDS) assert.ok(NEXT.changes.ends[id].thr.dms !== AIP.ends[id].thr.dms, `${id} has new coordinates`);
});

// measured 2026-12-23: m, degrees (positive = longer, clockwise)
const MOVE = { '03L': 1.52, '21R': 1.37, '03R': 8.93, '21L': 0.86 }, DLEN = [-0.14, 8.04], DBRG = [-0.0041, -0.024];

test('21 JAN 2027: how far the thresholds, runway lengths, bearings and elevations move (input of the switch)', () => {
  const geo = (ends) => {
    const p = Object.fromEntries(ENDS.map((id) => [id, llToNE(ends[id].thr.lat, ends[id].thr.lon)]));
    const out = { p };
    for (const [a, b] of [['03L', '21R'], ['03R', '21L']]) {
      const dn = p[b][0] - p[a][0], de = p[b][1] - p[a][1];
      out[a] = { len: Math.hypot(dn, de), brg: Math.atan2(de, dn) / DEG };
    }
    return out;
  };
  for (const id of ENDS) {   // lat/lon are the dms of the same entry
    const t = NEXT.changes.ends[id].thr;
    const dms = t.dms.split(' ').map((x) => { const m = /^(\d{2,3})(\d{2})(\d{2}\.\d+)[NE]$/.exec(x); return +m[1] + +m[2] / 60 + +m[3] / 3600; });
    assert.ok(near(dms[0], t.lat, 1e-8) && near(dms[1], t.lon, 1e-8), `${id} lat/lon of ${t.dms}`);
  }
  const now = geo(AIP.ends), next = geo(NEXT.changes.ends);
  const move = Object.fromEntries(ENDS.map((id) => [id, +Math.hypot(next.p[id][0] - now.p[id][0], next.p[id][1] - now.p[id][1]).toFixed(2)]));
  const dLen = ['03L', '03R'].map((r) => +(next[r].len - now[r].len).toFixed(2)), dBrg = ['03L', '03R'].map((r) => +(next[r].brg - now[r].brg).toFixed(4));
  const dElev = ENDS.map((id) => +(NEXT.changes.ends[id].thr_elev_m - thrElevOf(id)).toFixed(2));
  assert.deepEqual(move, MOVE, 'threshold movements, m');
  assert.deepEqual(dLen, DLEN, 'change of runway length (03L/21R, 03R/21L), m');
  assert.deepEqual(dBrg, DBRG, 'change of true bearing, deg');
  assert.deepEqual(dElev, [-0.5, -0.7, -0.49, -0.02], 'threshold elevation against the values in RWY_DATA, m (ends 03L, 21R, 03R, 21L)');
  // Against the declared distances, which that issue does not change: 03R/21L comes out 8.6 m longer than its declared
  // 3,500 m (and THR 21L to THR 03R than the LDA of 3,150 m), outside the ±3 m of T-A01…T-A04 (today +0.5 m)
  assert.ok(ENDS.every((id) => NEXT.changes.ends[id].declared === undefined));
  const over = (g) => [['03L', '03L', '21R'], ['03R', '03R', '21L']].map(([k, a, b]) => +(g[k].len + AIP.ends[a].disp_m + AIP.ends[b].disp_m - AIP.ends[a].declared.tora).toFixed(1));
  assert.deepEqual([over(now), over(next)], [[1.5, 0.5], [1.4, 8.6]], 'pavement by the coordinates less the declared TORA (03L/21R, 03R/21L), m');
  assert.equal(+(next['03R'].len - AIP.ends['21L'].declared.lda).toFixed(1), 8.6, '21L landing distance less the declared LDA, m');
});

// The AIP facts quoted in the Thai UI text. Each quote is resolved to its runway end, ident or service and compared with
// that one value (a value that is merely published somewhere else in the AIP does not pass), every quote of a kind is
// checked (not just one copy), and each kind must be found at least as often as the UI quotes it today.
test('the AIP facts quoted in the Thai UI text match the fixture (ILS ident, category and frequency, other frequencies, MEHT, RDH, runway sizes, 21L displacement and LDA, approach light lengths)', () => {
  const app = fs.readFileSync(new URL('../src/90-app.js', import.meta.url), 'utf8');
  const tpl = fs.readFileSync(new URL('../src/template.html', import.meta.url), 'utf8');
  const byIdent = Object.fromEntries(ILS.map((id) => [AIP.ends[id].approach.ident, id]));
  const SERVICE = { 'หอ': 'TWR', 'ภาคพื้น': 'GND', TWR: 'TWR', GND: 'GND', DEL: 'DEL', ATIS: 'ATIS' };
  const uniq = (a) => [...new Set(a)];
  const identsIn = (l) => uniq([...l.matchAll(/\b(I[A-Z]{3})\b/g)].map((m) => m[1]).filter((x) => x in byIdent));
  const endsIn = (l) => uniq([...l.matchAll(/\b(\d\d[LR])\b/g)].map((m) => m[1]).filter((x) => x in AIP.ends));
  const sizeOf = (rwy) => `${AIP.runways[rwy].len_m}×${AIP.runways[rwy].wid_m}`;
  const n = (s) => Number(s.replace(/,/g, ''));
  const count = {};
  const seen = (k) => { count[k] = (count[k] || 0) + 1; };
  app.split('\n').forEach((l, i) => {
    const at = `src/90-app.js:${i + 1}`, ends = endsIn(l), idents = identsIn(l);
    // the runway end a quote at index i is about: the only end the line names, else the last one named before it
    const endAt = (i, what) => {
      const id = ends.length === 1 ? ends[0] : [...l.slice(0, i).matchAll(/\b(\d\d[LR])\b/g)].map((m) => m[1]).filter((x) => x in AIP.ends).pop();
      assert.ok(id, `${at}: cannot tell which runway end the ${what} belongs to (${ends.join(', ') || 'none named'})`); return id;
    };
    // "IBKK 109.3": an ILS ident and its LOC frequency, with or without "MHz"
    for (const m of l.matchAll(/\b(I[A-Z]{3}) (\d{3}\.\d{1,2})\b/g)) {
      assert.ok(m[1] in byIdent, `${at}: ${m[1]} is not an ILS of VTBD`);
      assert.equal(Number(m[2]), AIP.ends[byIdent[m[1]]].approach.loc_mhz, `${at}: ${m[0]}`); seen('ident freq');
    }
    // every "x MHz": the label before it says whose frequency it is
    for (const m of l.matchAll(/([^\s'"(\[]+) (\d{3}\.\d{1,2}) MHz/g)) {
      const f = Number(m[2]), label = m[1];
      if (label in byIdent) continue;                                         // checked above
      if (label === 'GP') assert.equal(f, AIP.ends[endAt(m.index, 'GP frequency')].approach.gp_mhz, `${at}: ${m[0]}`);
      else if (label in SERVICE) assert.ok(AIP.comms_ad2_18[SERVICE[label]].includes(f), `${at}: ${m[0]} is not a ${SERVICE[label]} frequency in AD 2.18`);
      else { assert.equal(idents.length, 1, `${at}: "${m[0]}" names no service or ident`); assert.equal(f, AIP.ends[byIdent[idents[0]]].approach.loc_mhz, `${at}: ${m[0]}`); }
      seen('MHz');
    }
    // "ILS CAT II · IBKK", "ILS CAT II ทาง 21R", "ทาง 21L มี ILS CAT I", or a lone "ILS CAT II" on a line about one ident
    for (const m of l.matchAll(/ILS CAT (I{1,3})\b/g)) {
      const after = l.slice(m.index + m[0].length), before = l.slice(0, m.index);
      const id = after.match(/^ · (I[A-Z]{3})/)?.[1] ? byIdent[after.match(/^ · (I[A-Z]{3})/)[1]]
        : after.match(/^ ทาง (\d\d[LR])/)?.[1] ?? before.match(/ทาง (\d\d[LR]) มี $/)?.[1]
        ?? (idents.length === 1 ? byIdent[idents[0]] : undefined);
      assert.ok(id, `${at}: cannot tell which runway "${m[0]}" is about`);
      assert.equal(m[1], AIP.ends[id].approach.cat, `${at}: ${m[0]} (${id})`); seen('ILS CAT');
    }
    // MEHT: every number quoted after "MEHT" has the form "MEHT 65.42 ft (21R)"
    const mehtQuotes = [...l.matchAll(/MEHT\s*\d/g)].length, meht = [...l.matchAll(/MEHT (\d+(?:\.\d+)?) ft \((\d\d[LR])\)/g)];
    assert.equal(meht.length, mehtQuotes, `${at}: write MEHT as "MEHT <ft> ft (<runway end>)"`);
    for (const m of meht) { assert.equal(Number(m[1]), AIP.ends[m[2]].papi.meht_ft, `${at}: ${m[0]}`); seen('MEHT'); }
    // RDH: "RDH 54 ft" and "(RDH) 54 ฟุต" on a line about one runway end
    for (const m of l.matchAll(/RDH\)? (\d+) (?:ft|ฟุต)/g)) { assert.equal(Number(m[1]), AIP.ends[endAt(m.index, 'RDH')].approach.rdh_ft, `${at}: ${m[0]}`); seen('RDH'); }
    // runway sizes: "3,700 × 60 ม." and "ยาว 3,700 ม. กว้าง 60 ม.", checked against the runway the line is about when it
    // names one runway (else against either runway: the pair must still be a published length and width)
    const rwys = uniq(ends.map((id) => rwyOf(id).id));
    for (const m of [...l.matchAll(/(\d,\d{3}) × (\d+) ม\./g), ...l.matchAll(/ยาว (\d,\d{3}) ม\. กว้าง (\d+) ม\./g)]) {
      const got = `${n(m[1])}×${m[2]}`;
      if (rwys.length === 1) assert.equal(got, sizeOf(rwys[0]), `${at}: ${m[0]} (${rwys[0]})`);
      else assert.ok(Object.keys(AIP.runways).some((r) => sizeOf(r) === got), `${at}: ${m[0]} is neither runway`);
      seen('size');
    }
    for (const m of l.matchAll(/(?:เลื่อน|อยู่ลึกจากปลายผิวทาง) (\d+) ม\./g)) { assert.equal(n(m[1]), AIP.ends[endAt(m.index, 'displacement')].disp_m, `${at}: ${m[0]}`); seen('disp'); }
    for (const m of l.matchAll(/ระยะลงจอด (\d,\d{3}) ม\./g)) { assert.equal(n(m[1]), AIP.ends[endAt(m.index, 'LDA')].declared.lda, `${at}: ${m[0]}`); seen('LDA'); }
    for (const m of l.matchAll(/ไฟนำร่อน(?:ยาว)? (\d+) ม\./g)) { assert.equal(n(m[1]), AIP.ends[endAt(m.index, 'approach light length')].als.len_m, `${at}: ${m[0]}`); seen('ALS'); }
  });
  // what the UI quotes today (src/90-app.js, 2026-11-25): fewer matches means a quote changed form and left the check
  const floor = { 'ident freq': 4, MHz: 4, 'ILS CAT': 7, MEHT: 1, RDH: 2, size: 7, disp: 3, LDA: 3, ALS: 2 };
  for (const [k, v] of Object.entries(floor)) assert.ok((count[k] || 0) >= v, `${k}: ${count[k] || 0} quotes found, expected at least ${v}`);
  for (const id of ['03L/21R', '03R/21L']) assert.ok(tpl.includes(`${id} ยาว ${AIP.runways[id].len_m.toLocaleString('en-US')} ม.`), `${id} length in the welcome text`);
});
