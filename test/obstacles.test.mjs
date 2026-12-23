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
// (e, n) of the five obstacles as the research gives them (5a-aip.md T-B01), in the order of the AIP table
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

// What drawDeclared of 50-airfield.js puts into the scene, run on a stand-in for three.js: every part as its material and
// its box [x0, y0, z0, x1, y1, z1] in render coordinates (x east, y up, z south). boxGeo and cylGeo are the page's own.
const drawn = (() => {
  class Geo {
    constructor(hx, h, hz) { this.b = [-hx, -h / 2, -hz, hx, h / 2, hz]; }
    translate(x, y, z) { this.b = this.b.map((v, i) => v + [x, y, z][i % 3]); return this; }
  }
  const THREE = { BoxGeometry: class extends Geo { constructor(w, h, d) { super(w / 2, h, d / 2); } }, CylinderGeometry: class extends Geo { constructor(rt, rb, h) { super(Math.max(rt, rb), h, Math.max(rt, rb)); } } };
  const fn = (file, name) => { const m = new RegExp(`\\nfunction ${name}\\([^\\n]*\\{\\n[\\s\\S]*?\\n\\}\\n`).exec(read(file)); assert.ok(m, `${name} in ${file}`); return m[0]; };
  const parts = [], mats = new Proxy({}, { get: (_, k) => k });
  new Function('THREE', 'B', 'M', `"use strict";\n${PURE}\n${fn('30-render.js', 'boxGeo')}${fn('30-render.js', 'cylGeo')}${fn('50-airfield.js', 'drawDeclared')}\ndrawDeclared(B, M);`)(THREE, { add: (mat, g) => parts.push({ mat, b: g.b }) }, mats);
  // each part belongs to the site it stands on
  const sites = [...S.OBSTACLES, { id: 'dvor', e: S.DVOR.e, n: S.DVOR.n }], by = Object.fromEntries(sites.map((o) => [o.id, []]));
  for (const p of parts) {
    const [x0, , z0, x1, , z1] = p.b, d = (o) => Math.hypot((x0 + x1) / 2 - o.e, -(z0 + z1) / 2 - o.n);
    const o = sites.reduce((a, c) => (d(c) < d(a) ? c : a));
    assert.ok(d(o) <= 30, `a ${p.mat} part ${d(o).toFixed(0)} m from ${o.id}`); by[o.id].push(p);
  }
  return by;
})();
const topOf = (ps) => Math.max(...ps.map((p) => p.b[4]));

test('T-H07 every obstacle is drawn: from the ground to HGT (−2 m, +0.1 m) at its published place, in the estimated size', () => {
  for (const o of S.OBSTACLES) {
    const ps = drawn[o.id], half = S.OBSTACLE_SIZE[o.type] / 2;
    assert.ok(topOf(ps) >= o.hgt - 2 && topOf(ps) <= o.hgt + 0.1, `${o.id}: top at ${topOf(ps)} m, HGT ${o.hgt} m`);
    let y = 0;                                       // no gap between the ground and the top
    for (const [y0, y1] of ps.map((p) => [p.b[1], p.b[4]]).sort((a, b) => a[0] - b[0])) { assert.ok(y0 <= y + 1e-6, `${o.id}: nothing between ${y} and ${y0} m`); y = Math.max(y, y1); }
    for (const p of ps.filter((p) => p.b[4] > 3.01)) {   // above the base of a mast
      near((p.b[0] + p.b[3]) / 2, o.e, 0.01, `${o.id} e`); near(-(p.b[2] + p.b[5]) / 2, o.n, 0.01, `${o.id} n`);
      assert.ok(Math.max(p.b[3] - p.b[0], p.b[5] - p.b[2]) / 2 <= half + 0.3, `${o.id}: no wider than OBSTACLE_SIZE`);
    }
    assert.equal(ps.some((p) => p.mat === 'red'), o.marked, `${o.id}: red and white bands only where the AIP says marked`);
  }
  assert.deepEqual([S.OBSTACLE_SIZE.mast, S.OBSTACLE_SIZE.building], [2.5, 30], 'research 5c 8.E7: a mast 2–3 m wide, a building 30 × 30 m');
  assert.match(read('17-siting.js'), /ค่าประมาณ[^\n]*\n(\/\/[^\n]*\n)*const OBSTACLE_SIZE/, 'labelled as estimates');
  const src = live('50-airfield.js'), call = src.indexOf('\n  drawDeclared(B, M);');
  assert.ok(call > 0 && src.indexOf('B.build(root);') > call, 'buildAirfield draws them');
});

test('the DVOR/DME is drawn at its AD 2.19 place: counterpoise, 48 antennas in a ring and one in the middle, a mast to DVOR.antH', () => {
  const ps = drawn.dvor, D = S.DVOR_SIZE, d = (p) => Math.hypot((p.b[0] + p.b[3]) / 2 - S.DVOR.e, -(p.b[2] + p.b[5]) / 2 - S.DVOR.n);
  assert.ok(ps.every((p) => d(p) + (p.b[3] - p.b[0]) / 2 <= D.dia / 2 + 0.01), 'inside the counterpoise');
  const wide = ps.filter((p) => Math.abs(p.b[3] - p.b[0] - D.dia) < 1e-6);
  assert.equal(wide.length, 1); near((wide[0].b[1] + wide[0].b[4]) / 2, D.h, 1e-6, 'the disc'); near(d(wide[0]), 0, 1e-6, 'centred on the station');
  const ant = ps.filter((p) => p.mat === 'orange').map(d);
  assert.deepEqual([ant.filter((r) => Math.abs(r - D.ring) < 1e-6).length, ant.filter((r) => r < 1e-6).length, ant.length], [D.n, 1, D.n + 1]);
  near(topOf(ps), S.DVOR.antH, 1, 'the DME antenna on top');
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
  // the AIP column is the elevation of the DME antenna (above mean sea level), so above ground it is less the field's
  near(M.DVOR.antH + M.ARP.elev, 16.58, 1e-9, 'antenna elevation of the 2021 issue');
});

const at = (dist, brgTrue, h = 0) => M.dvorReadout(M.DVOR.n + dist * Math.cos(brgTrue * M.DEG), M.DVOR.e + dist * Math.sin(brgTrue * M.DEG), h);
test('radial and DME: the magnetic bearing from the station and the slant range in NM', () => {
  for (const [brg, rad] of [[0, 0.72], [90, 90.72], [209, 209.72], [359.5, 0.22]]) near(at(5 * M.NM, brg).radial, rad, 0.01, `true ${brg}`);
  near(at(5 * M.NM, 40, M.DVOR.antH).dme, 5, 1e-9, 'level with the antenna');
  near(at(3000, 40, 4000 + M.DVOR.antH).dme, 5000 / M.NM, 1e-9, 'slant');
  near(at(0, 0, M.DVOR.antH + M.NM).dme, 1, 1e-9, 'overhead: the height');
});

test('a radial is written R-001 to R-360', () => {
  assert.deepEqual([0, 0.4, 359.5, 0.5, 23.2, 180, 359.4, -90].map(M.radialText), ['R-360', 'R-360', 'R-360', 'R-001', 'R-023', 'R-180', 'R-359', 'R-270']);
});

test('T-B06 T-B07 T-C20 the two VOR checkpoints of AD 2.8: TWY B (north) RDL 023 / 2.2 NM, TWY S RDL 012 / 0.6 NM', () => {
  // holding positions as the research placed them from OpenStreetMap (05-airport-city/5a-aip.md, T-B06 and T-B07: ±0.05 NM, ±2°)
  for (const [e, n, rdl, d] of [[640.4, 1442.8, 23, 2.2], [-779.8, -1233.0, 12, 0.6]]) {
    const r = M.dvorReadout(n, e, 0);
    near(r.dme, d, 0.05, 'DME NM'); near(r.radial, rdl, 2, 'radial');
  }
});

// Reporting points for light aircraft with their published radial / DME from BKK and coordinates (AIP Thailand AD 2
// VTBD, VFR entry and exit procedures, AIRAC 29 OCT 2026, © CAAT; numbers only). A selection of civil landmarks that
// agree, not the whole table: of its 38 rows with coordinates 25 are inside this band, and the others are rougher in the
// AIP itself (worst radial of a civil landmark 11.7°, of all rows 17.6°; worst DME 1.8 NM), so they are no oracle.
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

// a hotspot card as the page shows it: the text and the facts of its line evaluated with the page's own data
const APP = read('90-app.js');
const spotText = (id) => {
  const line = APP.split('\n').find((l) => l.startsWith(`  { id: '${id}',`)) ?? '', m = /, t: (`.*`), f: (.*) \},$/.exec(line);
  assert.ok(m, `the ${id} card builds its text from the data`);
  const helpers = [/\nfunction compass\(e, n\) .*\n/, /\nconst OBST_SPOT = .*\n/, /\nconst obstKm = .*\n/].map((re) => re.exec(APP)[0]).join('');
  return new Function(`"use strict";\n${PURE}\n${helpers}\nreturn [${m[1]}, (${m[2]}).join(' | ')];`)();
};

test('the two hotspot cards state what the data gives, and call the estimates estimates', () => {
  const [ot, of] = spotText('obst'), [dt, df] = spotText('dvor');
  assert.equal(of, 'เสา 70 ม. | เสา 61 ม. | อาคาร 78 ม. | อาคาร 87 ม. | อาคาร 50 ม.');
  assert.ok(ot.includes('5 รายการ') && ot.includes('ในภาพคือเสาวิทยุ 61 ม. ทางตะวันออกของจุดอ้างอิงสนามบิน 1.5 กม. ที่เหลือห่าง 4.6 ถึง 6.4 กม.'), ot);
  assert.ok(ot.endsWith('รูปทรง ความกว้าง และชนิดของไฟเป็นค่าประมาณ'), ot);
  // the station is not between the runways: research T-A18, 324.7 m before THR 03L and 209.4 m right of its centre line
  const E = M.RWY_END['03L'], dn = M.DVOR.n - E.thr[0], de = M.DVOR.e - E.thr[1];
  near(dn * E.u[0] + de * E.u[1], -324.7, 1, 'T-A18 s'); near(dn * E.r[0] + de * E.r[1], 209.4, 1, 'T-A18 t');
  assert.ok(dt.includes('อยู่ก่อนถึงหัวทางวิ่ง 03L 325 ม. ห่างแนวกลางไปทางขวา 209 ม.'), dt);
  assert.ok(dt.includes('radial เป็นค่าประมาณ') && dt.includes('declination'), 'the station declination is not published');
  assert.equal(df, '117.7 MHz | CH 124X | H24');
});

test('the camera of the obstacle hotspot shows the 61 m mast and its pin: beside the card in landscape, above it in portrait', () => {
  const line = /\n  obst: (\{.*\}),/.exec(APP)[1], spot = /\nconst OBST_SPOT = .*\n/.exec(APP)[0];
  // [x, y] in the view, −1…1 (right, up), of a point at height y above the mast's foot
  const seen = (aspect, h) => {
    const V = new Function('portrait', `"use strict";\n${PURE}\n${spot}\nreturn ${line};`)(() => aspect < 1), sub = (a, b) => a.map((v, i) => v - b[i]), dot = (a, b) => a.reduce((s, v, i) => s + v * b[i], 0);
    const unit = (a) => a.map((v) => v / Math.hypot(...a)), P = V.p(), f = unit(sub(V.t(), P)), r = unit([f[1], -f[0], 0]);
    const up = [r[1] * f[2], -r[0] * f[2], r[0] * f[1] - r[1] * f[0]], q = sub([M.OBSTACLES[1].e, M.OBSTACLES[1].n, h], P), k = dot(q, f) * Math.tan(V.fov / 2 * M.DEG);
    return [dot(q, r) / k / aspect, dot(q, up) / k];
  };
  for (const [w, h] of [[390, 523], [360, 397], [390, 844]]) {   // phones: the card fills the lower part
    const top = seen(w / h, 64), foot = seen(w / h, 0);
    assert.ok(top[0] < 0.6 && foot[0] > 0 && foot[1] > -0.05, `${w}×${h}: ${top} ${foot}`);
    assert.ok((1 - top[1]) / 2 * h > 34 && (top[0] + 1) / 2 * w > 192 + 13, `${w}×${h}: the pin has its 30 px at the top, right of the view's name`);
  }
  for (const [w, h] of [[844, 330], [1024, 480], [1060, 840]]) {   // the card is 380 px wide at the left
    const x = (seen(w / h, 64)[0] + 1) / 2 * w;
    assert.ok(x > 392 + 40 && x < w - 40, `${w}×${h}: mast at x ${x.toFixed(0)}`);
  }
});

test('the training strip shows the radial and DME, the hotspots open a camera that exists, the footers name AD 2.10', () => {
  const app = live('90-app.js'), tpl = read('template.html');
  assert.ok(/title="สถานี DVOR\/DME BKK 117\.7 MHz[^"]*ค่าประมาณ[^"]*"><small>DVOR BKK [^<]*ค่าประมาณ[^<]*<\/small><b id="iVor">/.test(tpl), 'the strip calls the radial an estimate');
  assert.ok(app.includes('const vor = dvorReadout(fl.ac.x[0], fl.ac.x[1], -fl.ac.x[2]);') && app.includes("$('#iVor').textContent = `${radialText(vor.radial)} · DME ${vor.dme.toFixed(1)} NM`;"));
  const presets = [.../\nconst PRESETS = \{\n([\s\S]*?)\n\};/.exec(app)[1].matchAll(/^ {2}(\w+): \{ name:/gm)].map((m) => m[1]);
  const spots = [...app.matchAll(/^ {2}\{ id: '(\w+)', .*?, v: '(\w+)',/gm)];
  assert.ok(presets.length >= 18 && spots.length >= 20 && ['obst', 'dvor'].every((id) => spots.some((m) => m[1] === id)), `${presets.length} cameras, ${spots.length} hotspots`);
  for (const [, id, v] of spots) assert.ok(presets.includes(v), `${id}: no camera "${v}"`);
  const foot = [...tpl.matchAll(/<p class="foot">(.*?)<\/p>/g)].map((m) => m[1]).filter((t) => t.includes('aip.caat.or.th'));
  assert.equal(foot.length, 2, 'the footers of both panes credit the AIP');
  for (const t of foot) assert.ok(t.includes('สิ่งกีดขวาง (AD 2.10)'), t.slice(0, 80));
});

test('small screens: a card never grows past the top of the view, and the strip is two rows in a low landscape view', () => {
  const css = read('template.html');
  // .card stands 64 px above the bottom; with 76 px off its height the title and the close button stay in the view
  assert.match(css, /\.card \{[^}]*bottom: 64px;[^}]*max-height: calc\(100% - 76px\); display: flex; flex-direction: column;/);
  assert.match(css, /\.card p \{[^}]*overflow-y: auto;/);
  const low = css.lastIndexOf('@media (orientation: landscape) and (max-height: 480px)');
  assert.ok(low > css.indexOf('.instr { grid-template-columns: repeat(3, auto); bottom: 60px; }'), 'after the narrow-screen rules');
  assert.match(css.slice(low), /^[^\n]*\n\s*\.instr \{ grid-template-columns: repeat\(4, auto\); \} \.instr \.vor \{ grid-column: span 2; \}/);
});
