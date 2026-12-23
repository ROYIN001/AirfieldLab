// The declared obstacles of AIP AD 2.10 and the DVOR/DME BKK of AD 2.19 (plan item D5, research round 5 P1-6):
// positions and heights against test/fixtures/aip_vtbd_current.json, what the scene draws for them, the ground kept
// clear around them, the radial and DME readout, and the page's wiring. Their red lights are in lights.test.mjs.
// Run: node --test test/obstacles.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';

const read = (f) => fs.readFileSync(new URL('../src/' + f, import.meta.url), 'utf8');
const live = (f) => read(f).replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1');
const PURE = ['10-atmo.js', '15-geo.js', '17-siting.js', '48-data.js'].map(read).join('\n');
const S = new Function(`"use strict";\n${PURE}\nreturn { OBSTACLES, DVOR, OBSTACLE_SIZE, DVOR_SIZE, obstacleBox, SiteIndex, mappedSite, buildingProblem, TREE, TREE_SCALE, LAND, llToNE, FT, NM };`)();
const AIP = JSON.parse(fs.readFileSync(new URL('./fixtures/aip_vtbd_current.json', import.meta.url), 'utf8')).aip_vtbd_current;
const near = (a, b, tol, msg) => assert.ok(Math.abs(a - b) <= tol, `${msg}: ${a} vs ${b} (±${tol})`);
// (e, n) of the five obstacles as research 5b and 5c give them, in the order of the AIP table
const EN = [[-4484.8, -3191.3], [1480.3, 38.7], [-4770.0, -2235.5], [-4124.5, -4884.7], [1636.4, 4282.9]];

test('T-B01 T-H02 the AD 2.10 obstacles stand at the coordinates of this cycle (±0.2 m)', () => {
  assert.equal(M.OBSTACLES.length, 5);
  M.OBSTACLES.forEach((o, i) => {
    const F = AIP.obstacles_ad2_10[i], [n, e] = M.llToNE(F.lat, F.lon);
    near(o.e, EN[i][0], 0.2, `${o.id} e`); near(o.n, EN[i][1], 0.2, `${o.id} n`);
    near(o.e, e, 0.2, `${o.id} e from the fixture`); near(o.n, n, 0.2, `${o.id} n from the fixture`);
  });
});

test('T-B02 obstacle heights (HGT, above ground), kind, lighting and marking as AD 2.10', () => {
  assert.deepEqual(M.OBSTACLES.map((o) => o.hgt), [70, 61, 78, 87, 50]);
  assert.deepEqual(M.OBSTACLES.map((o) => Math.round(o.hgt / M.FT)), [230, 200, 256, 285, 164]);
  M.OBSTACLES.forEach((o, i) => {
    const F = AIP.obstacles_ad2_10[i];
    assert.deepEqual([o.type === 'mast' ? 'radio mast' : o.type, o.hgt, o.marked, true], [F.type, F.hgt_m, F.marked, F.lgt], o.id);
  });
});

test('T-H01 llToNE of the obstacle coordinates of 14 MAY 2026 (±0.2 m)', () => {
  for (const [ll, ne] of [[[13.8855167, 100.5641917], [-3192.5, -4485.1]], [[13.9530806, 100.6208444], [4282.6, 1637.6]]]) {
    const [n, e] = M.llToNE(...ll); near(n, ne[0], 0.2, 'n'); near(e, ne[1], 0.2, 'e');
  }
});

test('T-H12 the 87 m building beside the 03L approach: s −4,076 m, 1,269 m west, glide path 230.4 m, 143 m above its top', () => {
  const E = M.RWY_END['03L'], o = M.OBSTACLES[3], dn = o.n - E.thr[0], de = o.e - E.thr[1];
  const s = dn * E.u[0] + de * E.u[1], t = dn * E.r[0] + de * E.r[1], h = E.appr.rdhFt * M.FT - s * Math.tan(3 * M.DEG);
  near(s, -4076, 5, 's'); near(t, -1269, 5, 't (west of the centre line)'); near(h, 230.4, 1, 'glide path'); near(h - o.hgt, 143, 1.5, 'above the top');
});

test('T-H07 every obstacle is in the scene: a generic shape within 30 m of it, at least HGT − 2 m tall; sizes are estimates', () => {
  for (const o of S.OBSTACLES) {
    const b = S.obstacleBox(o);
    assert.ok(Math.hypot(b.e - o.e, b.n - o.n) <= 30 && b.h >= o.hgt - 2 && b.h <= o.hgt, `${o.id}: ${JSON.stringify(b)}`);
  }
  assert.deepEqual([S.OBSTACLE_SIZE.mast, S.OBSTACLE_SIZE.building], [2.5, 30], 'research 5c 8.E7: a mast 2–3 m wide, a building 30 × 30 m');
  const src = live('50-airfield.js');
  assert.ok(src.includes('for (const o of OBSTACLES) {') && src.includes('const b = obstacleBox(o);'), 'drawn from the list and the boxes tested here');
  assert.ok(/ค่าประมาณ/.test(/.*\nconst OBSTACLE_SIZE/.exec(read('17-siting.js'))[0]) || /ค่าประมาณ[^\n]*\n(\/\/[^\n]*\n)*const OBSTACLE_SIZE/.test(read('17-siting.js')), 'labelled as estimates');
});

test('the ground around an obstacle and the DVOR is kept clear of generated buildings and trees; mapped things stay', () => {
  const empty = { cbld: [], bld: [], hall: [], pier: [], apron: [], tw: [], water: [] };
  const site = S.mappedSite(empty, new Uint8Array(S.LAND.in.w * S.LAND.in.h), S.LAND.in, []);
  assert.deepEqual(site.n, { building: 5, navaid: 1 });
  const house = (e, n) => ({ e, n, w: 8, d: 8, h: 6, yaw: 0 });
  for (const o of S.OBSTACLES) {
    assert.equal(S.buildingProblem(site, house(o.e, o.n)), 'building', `${o.id}: no generated building through it`);
    assert.equal(S.buildingProblem(site, house(o.e + S.obstacleBox(o).len / 2 + 30, o.n)), null, `${o.id}: 30 m beside it`);
  }
  const { e, n } = S.DVOR, R = S.DVOR_SIZE.clear, crown = S.TREE.broad.crown;
  assert.equal(S.buildingProblem(site, house(e + R - 2, n)), 'navaid');
  assert.equal(S.buildingProblem(site, house(e + R + 6, n)), null);
  assert.equal(site.hit(e + R + crown - 0.5, n, crown), 'navaid', 'a whole crown outside the cleared circle');
  assert.equal(site.hit(e, n - R - crown - 1, crown), null);
  assert.equal(site.hit(e, n, crown), 'navaid');
});

test('DVOR/DME BKK stands where AD 2.19 puts it, on 117.7 MHz CH 124X', () => {
  const V = AIP.navaids['DVOR/DME BKK'], [n, e] = M.llToNE(V.lat, V.lon);
  near(M.DVOR.n, n, 0.2, 'n'); near(M.DVOR.e, e, 0.2, 'e');
  assert.deepEqual([M.DVOR.ident, +M.DVOR.freq, M.DVOR.ch], ['BKK', V.vor_mhz, V.dme_ch]);
});

const at = (dist, brgTrue, h = 0) => M.dvorReadout(M.DVOR.n + dist * Math.cos(brgTrue * M.DEG), M.DVOR.e + dist * Math.sin(brgTrue * M.DEG), h);
test('radial and DME: the magnetic bearing from the station and the slant range in NM', () => {
  for (const [brg, rad] of [[0, 0.72], [90, 90.72], [209, 209.72], [359.5, 0.22]]) near(at(5 * M.NM, brg).radial, rad, 0.01, `true ${brg}`);
  near(at(5 * M.NM, 40, M.DVOR.antH).dme, 5, 1e-9, 'level with the antenna');
  near(at(3000, 40, 4000 + M.DVOR.antH).dme, 5000 / M.NM, 1e-9, 'slant');
  near(at(0, 0, M.DVOR.antH + M.NM).dme, 1, 1e-9, 'overhead: the height');
});

test('T-B06 T-C20 the two VOR checkpoints of AD 2.8: TWY B (north) RDL 023 / 2.2 NM, TWY S RDL 012 / 0.6 NM', () => {
  // holding positions as the research placed them from OpenStreetMap (05-airport-city/5c-city.md, VOR checkpoint)
  for (const [e, n, rdl, d] of [[640.4, 1442.8, 23, 2.2], [-779.8, -1233.0, 12, 0.6]]) {
    const r = M.dvorReadout(n, e, 0);
    near(r.dme, d, 0.05, 'DME NM'); near(r.radial, rdl, 2.5, 'radial');
  }
});

// Reporting points for light aircraft with their published radial / DME from BKK and coordinates (AIP Thailand AD 2
// VTBD, VFR entry and exit procedures, AIRAC 29 OCT 2026, © CAAT; numbers only). A sample of the civil landmarks; the
// published figures are whole degrees and 0.1 NM, and a few rows of the table are rougher than that (up to 4° and
// 1.8 NM at PRATUNAM PHRA IN), so they are no oracle there.
test('radial and DME agree with the published figures of the AD 2 reporting points (±1.5°, ±0.15 NM)', () => {
  const P = [
    ['AYUTTHAYA', 359, 27.5, [14, 21, 8], [100, 34, 53]], ['BANG BUA THONG', 286, 10.8, [13, 56, 30], [100, 25, 7]],
    ['BANG KHU WAT', 313, 7.3, [13, 58, 37], [100, 30, 10]], ['KOH KRET', 280, 6.5, [13, 54, 41], [100, 29, 3]],
    ['KOH LAN', 170, 59.5, [12, 54, 53], [100, 46, 49]], ['KOH SICHANG', 165, 47.4, [13, 7, 45], [100, 48, 40]],
    ['SAMUT SAKHON', 222, 28.4, [13, 32, 17], [100, 16, 20]], ['PATHUMTHANI', 338, 8.6, [14, 1, 33], [100, 32, 25]],
  ];
  const dms = ([d, m, s]) => d + m / 60 + s / 3600;
  for (const [name, rad, dme, lat, lon] of P) {
    const [n, e] = M.llToNE(dms(lat), dms(lon)), r = M.dvorReadout(n, e, 0);
    near(((r.radial - rad + 540) % 360) - 180, 0, 1.5, `${name} radial`); near(r.dme, dme, 0.15, `${name} DME`);
  }
});

test('the training strip shows the radial and DME, and explore has the two hotspots, their facts from the data', () => {
  const app = live('90-app.js'), tpl = read('template.html');
  assert.ok(/<small>สถานี DVOR BKK[^<]*<\/small><b id="iVor">/.test(tpl), 'a Thai label');
  assert.ok(app.includes('const vor = dvorReadout(fl.ac.x[0], fl.ac.x[1], -fl.ac.x[2]);') && app.includes("$('#iVor').textContent = `R-${brgText(vor.radial)} · DME ${vor.dme.toFixed(1)} NM`;"));
  assert.ok(/id: 'obst'/.test(app) && /id: 'dvor'/.test(app) && app.includes('OBSTACLES.map') && app.includes('DVOR.freq'), 'hotspots built from the data');
  assert.ok(/AD 2\.10/.test(tpl), 'the footer names the obstacle table');
});
