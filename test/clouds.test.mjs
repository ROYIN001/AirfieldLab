// Clouds of a weather state as data, src/13-clouds.js (plan P7, research R4-11; docs/research/04-weather.md §2.5, §5.2, §7.2, §8.2).
// The reports are those printed in §3.2 and §10.5, read from the file; every other one here is invented. The cloud groups are
// read again from the text by a regex of this test, the lanes of the runways are tried with geometry of its own (the
// thresholds, not the runway table the module uses), and the shares of the sky are measured on the pattern the page draws.
// The picture itself is checked by the screenshot sets, not here.
// Run: node --test test/clouds.test.mjs (about 3 s)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
const { cloudBaseFt, cloudSeed, cloudDrift, cloudScene, cloudPack, cbFlash, cbOffAxis, cbUpper, CB, FLASH, CLOUD_LEN, CLOUD_LOOK, CLOUD_TILE, CLOUD_MAX,
  WX_COVER, WX_DEFAULT, WX_SCENES, QUALITY_BUILT, sceneState, climoState, readReport, wxEdit, lclM, hazeDepth, hazeH, morBeta, RWY_END, KT, FT, DEG } = M;
const read = (p) => fs.readFileSync(new URL('../' + p, import.meta.url), 'utf8');
const near = (got, exp, tol, what) => assert.ok(Math.abs(got - exp) <= tol, `${what}: ${got} (expect ${exp} ± ${tol})`);
const seq = (n, f) => Array.from({ length: n }, (_, i) => f(i));
function rngOf(a) { return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }   // mulberry32
const freeze = (o) => { if (o && typeof o === 'object') { Object.values(o).forEach(freeze); Object.freeze(o); } return o; };
const leaves = (o, path = '') => (o !== null && typeof o === 'object' ? Object.entries(o).flatMap(([k, v]) => leaves(v, `${path}.${k}`)) : [[path, o]]);
const LAYERS = ['clouds:layers'];

// A report as a frozen state, an hour after it was issued, in the given month of 2025
function paste(text, month = 9) {
  const [, d, h, m] = /(\d\d)(\d\d)(\d\d)Z/.exec(text), r = readReport(text, Date.UTC(2025, month - 1, +d, +h + 1, +m));
  assert.equal(r.error, null, `${text}: ${r.error}`); return freeze(r.state);
}
const wx = (rest, month) => paste(`VTBD 150700Z 21008KT ${rest} 30/25 Q1008`, month);
// Every report printed in the two sections of the research, each once
const REPORT = read('docs/research/04-weather.md'), part = (a, b) => REPORT.slice(REPORT.indexOf(a), REPORT.indexOf(b));
const PRINTED = [...new Set((part('### 3.2', '### 3.3') + part('### 10.5', '### 10.6')).match(/VTBD \d{6}Z [^`\n]+/g).map((t) => t.trim()))].filter((t) => !/\d{4}\/\d{4}/.test(t));

// ── What every scene must hold ──
const EIGHTHS = { FEW: 1.5, SCT: 3, BKN: 6, OVC: 8 };
// metres from a point to the vertical plane through the extended centre line of a runway end, and the angle at the ARP between
// the point and the way in to, or out of, that end
const aside = (E, e, n) => { const o = RWY_END[E.opp], du = [o.thr[0] - E.thr[0], o.thr[1] - E.thr[1]], L = Math.hypot(...du); return Math.abs((n - E.thr[0]) * du[1] - (e - E.thr[1]) * du[0]) / L; };
const ENDS = ['21R', '21L', '03L', '03R'].map((id) => ({ ...RWY_END[id], id, opp: { '21R': '03L', '03L': '21R', '21L': '03R', '03R': '21L' }[id] }));
function checkScene(state, opts, what = JSON.stringify(state?.clouds ?? opts)) {
  const s = cloudScene(state, opts), all = [...s.layers, ...s.rest.layers], cells = [...s.cells, ...s.rest.cells];
  assert.deepEqual(cloudScene(state, opts), s, `${what}: the same state, the same scene`);
  assert.deepEqual(JSON.parse(JSON.stringify(s)), s, `${what}: plain data`);
  for (const [p, v] of leaves(s)) assert.ok(typeof v === 'number' ? Number.isFinite(v) : v !== undefined, `${what}: ${p} = ${v}`);
  assert.ok(s.layers.length <= CLOUD_MAX && cells.length <= CLOUD_MAX, what);
  all.sort((a, b) => a.base_m - b.base_m).forEach((l, i) => {
    assert.ok(['st', 'cu', 'ac'].includes(l.kind) && l.thick_m > 0 && l.base_m >= 0 && l.tile_m >= CLOUD_TILE[0] && l.tile_m <= CLOUD_TILE[1], `${what}: ${JSON.stringify(l)}`);
    if (i) assert.ok(all[i - 1].base_m + all[i - 1].thick_m < l.base_m, `${what}: layers overlap`);
  });
  for (const list of [s.layers, s.rest.layers]) assert.deepEqual(list, [...list].sort((a, b) => a.base_m - b.base_m), `${what}: low to high`);
  for (const c of cells) {
    near(Math.hypot(c.e, c.n), c.dist_m, 1e-6, `${what}: distance`);
    for (const E of ENDS) {   // 16 m and 0.05°: the module takes the two runways as parallel, and they differ by 0.03° (16 m at 30 km)
      assert.ok(aside(E, c.e, c.n) - c.r_m >= 2500 - 16, `${what}: ${aside(E, c.e, c.n) - c.r_m} m from the centre line of ${E.id}`);
      const deg = Math.acos((c.n * E.u[0] + c.e * E.u[1]) / c.dist_m) / DEG; assert.ok(deg >= 30 - 0.05 && deg <= 150 + 0.05, `${what}: ${deg}° off the axis of ${E.id}`);
    }
    assert.ok(c.top_m - c.base_m >= (c.type === 'CB' ? 5000 : 2000) - 1e-6 && c.top_m <= 18000 && c.r_m > 0 && c.seed >= 0 && c.seed < 1, `${what}: ${JSON.stringify(c)}`);
    if (c.type === 'TCU') assert.ok(c.anvil === null && !c.rain && !c.flash, what);
    else assert.ok(c.anvil.base_m > c.base_m && c.anvil.base_m < c.top_m && c.anvil.r_m > c.r_m && c.rain, what);
  }
  cells.forEach((a, i) => cells.slice(i + 1).forEach((b) => assert.ok(Math.hypot(a.e - b.e, a.n - b.n) > a.r_m + b.r_m, `${what}: two towers in one place`)));
  assert.ok(cells.filter((c) => c.flash).length <= 1, `${what}: one storm flashes`);
  return s;
}
// The groups of the report itself: [amount, feet, type], low to high
const groups = (text) => [...text.split(/ (?:TEMPO|BECMG|NOSIG)/)[0].matchAll(/ (FEW|SCT|BKN|OVC|VV)(\d{3})(CB|TCU)?/g)].map(([, a, h, t]) => [a === 'VV' ? 'OVC' : a, h * 100, t ?? null]).sort((a, b) => a[1] - b[1]);
const drawn = (l) => [l.amt, l.base_m / FT, l.cb];
function checkBases(s, want, what) {
  const all = [...s.layers, ...s.rest.layers].sort((a, b) => a.base_m - b.base_m); assert.equal(all.length, want.length, `${what}: layers`);
  all.forEach((l, i) => { const [amt, ft, cb, est = false] = want[i]; assert.deepEqual([l.amt, l.cb, l.cover, l.amtEst, l.baseEst], [amt, cb, WX_COVER[amt], false, est], what); near(l.base_m / FT, ft, 1e-9, `${what}: base ft (the plan asks for ± 100)`); });
}

test('13-clouds.js is DOM-free, draws no random number of its own and needs only 10-atmo.js at its top level', () => {
  const src = read('src/13-clouds.js'); assert.doesNotMatch(src.replace(/\/\/.*$/gm, ''), /\b(document|window|THREE|localStorage|innerHTML|fetch|Math\.random|Date|performance)\b/);
  assert.equal(typeof new Function(`"use strict";\n${read('src/10-atmo.js')}\n${src}\nreturn cloudScene;`)(), 'function');
});

// ── The base where none is reported ──
test('fallback base: 2,000 / 2,500 / 3,000 ft by T − Td at its limits (§2.5), the LCL rule, and which one is in use', () => {
  const P9 = JSON.parse(REPORT.slice(REPORT.indexOf('## 9.')).match(/```json\n([\s\S]*?)\n```/)[1]), T = JSON.stringify(P9).match(/"metarBaseFt_bySpread_DERIVED":\{"lt12C":(\d+),"12to14C":(\d+),"ge15C":(\d+)/).slice(1).map(Number);
  const at = (d, rule) => cloudBaseFt(20 + d, 20, rule);
  assert.deepEqual([[-3, 0, 8.2, 11.99], [12, 13, 14, 14.99], [15, 16, 30]].map((r) => r.map((d) => at(d))), [[T[0], T[0], T[0], T[0]], [T[1], T[1], T[1], T[1]], [T[2], T[2], T[2]]]);
  near(at(8, 'lcl'), 1000 / FT, 1e-9, 'LCL 125 m per °C'); near(at(8.2, 'lcl') * FT, lclM(28.2, 20), 1e-9, 'lclM'); assert.deepEqual([at(0, 'lcl'), at(-5, 'lcl')], [100, 100]);
  const s = wx('9999 SCT///'), l = cloudScene(s).layers[0]; near(l.base_m, 2000 * FT, 1e-9, 'T − Td 5 °C'); near(cloudScene(s, { rule: 'lcl' }).layers[0].base_m, 625, 1e-9, 'LCL'); assert.deepEqual([l.amt, l.baseEst, l.amtEst], ['SCT', true, false]);
  assert.deepEqual(cloudScene(wx('9999 SCT040'), { rule: 'lcl' }).layers.map(drawn), [['SCT', 4000, null]], 'a reported base stays');
});

// ── Reports, scenes, days ──
test('every report printed in §3.2 and §10.5: each layer at its reported base, amount and place in the order', (t) => {
  assert.equal(PRINTED.length, 14, PRINTED.join('\n'));
  for (const text of PRINTED) {
    const s = checkScene(paste(text), {}, text), want = groups(text); checkBases(s, want, text); assert.equal(s.layers.length, Math.min(want.length, 3), text);
    t.diagnostic(`${text.slice(0, 60)}… → ${s.layers.map((l) => `${l.amt} ${l.base_m / FT} ft ${l.kind}`).join(', ') || 'clear'}${s.rest.layers.length ? ` (not drawn: ${s.rest.layers.map((l) => l.amt + l.base_m / FT + l.cb)})` : ''}; ${s.cells.map((c) => `${c.type}${c.flash ? ' TS' : ''} ${(c.dist_m / 1000).toFixed(1)} km ${c.brg_deg.toFixed(0)}°`).join(', ') || 'no cell'}`);
  }
});
test('the four scenes, the typical day of every month and hour, and 6,000 random days', () => {
  const rng = rngOf(3), of = (s) => s.clouds.map((c) => [c.amt, c.est === true ? cloudBaseFt(s.oat_C, s.dew_C) : c.base_ft, c.type, !!c.est]).sort((a, b) => a[1] - b[1]);
  const S = [...WX_SCENES.map((s) => sceneState(s.id)), ...seq(288, (i) => climoState(1 + (i % 12), (i % 24) * 60 + 7)), ...seq(6000, (i) => climoState(1 + (i % 12), (i * 37) % 1440, { rng }))].map(freeze);
  let storms = 0; for (const s of S) { const c = checkScene(s, {}); checkBases(c, of(s), s.id); storms += c.cells.length > 0; }
  assert.ok(storms > 40, `${storms} days with a cell`);
  assert.deepEqual(WX_SCENES.map((s) => { const c = cloudScene(sceneState(s.id)); return [s.id, c.layers.map((l) => l.kind).join(' '), c.cells.map((x) => x.type).join(' ')]; }),
    [['cool_jan_morning_haze', '', ''], ['fog_feb_dawn', 'st', ''], ['ts_sep_evening', 'cu cu ac', 'CB'], ['hot_apr_afternoon', 'cu', '']]);
  // a base of the statistics is marked (est) in the days and the scene that have one, never in a report; the rule of the viewer replaces it, and only it: what a random
  // rain, storm or fog day stands for ('fixed') stays, but is an estimate too
  const marked = (s) => s.clouds.map((c) => c.est === true); assert.deepEqual(WX_SCENES.map((s) => marked(sceneState(s.id)).includes(true)), [false, false, false, true]); assert.ok(S.some((s) => s.source === 'climo' && marked(s)[0]));
  const lcl = (s) => lclM(s.oat_C, s.dew_C) / FT; for (const s of S) M.cloudReported(s, 'lcl').forEach((c, i) => { const w = s.clouds[i]; if (!w) return; if (w.est === true) near(c.base_ft, lcl(s), 1e-9, `${s.id}: LCL`); else assert.equal(c.base_ft, w.base_ft); assert.equal(c.baseEst, !!w.est); });
  assert.ok(S.filter((s) => s.id === 'climo-day').every((s) => s.clouds.every((c) => c.est)), 'no base of a day that nobody observed passes for a reported one'); assert.ok(S.some((s) => s.clouds.some((c) => c.est === 'fixed' && c.type === 'CB')));
  const far = S.find((s) => s.clouds.some((c) => c.base_ft === 8000)); assert.equal(cloudScene(far).layers.at(-1).kind, 'ac', 'BKN 8,000 ft is no low cloud');
});
test('a base that no report gives: the statistics or the LCL as chosen, on every way to it; a base of a report stays', () => {
  const at = (s, rule) => cloudScene(s, { rule }).layers.map((l) => [l.amt, Math.round(l.base_m / FT), l.baseEst]), L = Math.round(125 * 8 / FT);
  const r = wx('9999 FEW018 SCT///'); assert.deepEqual([at(r, 'metar'), at(r, 'lcl')], [[['FEW', 1800, false], ['SCT', 2000, true]], [['FEW', 1800, false], ['SCT', Math.round(125 * 5 / FT), true]]], '30/25 °C');
  // the slider: a cloud under no report is an estimate, one that takes the base of the report's own cloud is not
  const none = wxEdit(paste('VTBD 150700Z 21008KT 9999 NSC 31/23 Q1008'), { cloud: 'BKN' }), own = wxEdit(paste('VTBD 150700Z 21008KT 9999 FEW018 31/23 Q1008'), { cloud: 'BKN' }), dark = wxEdit(paste('VTBD 150700Z 21008KT 9999 FEW/// 31/23 Q1008'), { cloud: 'BKN' });
  assert.deepEqual([none, own, dark].map((s) => at(s, 'lcl')), [[['BKN', L, true]], [['BKN', 1800, false]], [['BKN', L, true]]]); assert.equal(at(none, 'metar')[0][2], true); assert.deepEqual(at(own, 'metar'), at(own, 'lcl'));
  // very dry air puts the LCL over the middle clouds: it stays a low cloud, as thick as one
  const dry = cloudScene(paste('VTBD 150700Z 21008KT 9999 SCT/// 40/12 Q1008'), { rule: 'lcl' }).layers[0]; assert.ok(dry.base_m / FT > 6500 && dry.kind === 'cu' && dry.thick_m === CLOUD_LOOK.cu.thick, JSON.stringify(dry));
  assert.equal(cloudScene(paste('VTBD 150700Z 21008KT 9999 SCT090 40/12 Q1008')).layers[0].kind, 'ac');
});
test('missing and odd groups: ///, VV///, VV001, no cloud, one base twice, five layers', () => {
  const of = (g, month) => { const s = checkScene(wx(g, month), {}, g); return s.layers.map((l) => [...drawn(l), l.amtEst, l.baseEst]); };
  assert.deepEqual(of('9999 //////CB').map(([a, f, ...x]) => [a, Math.round(f), ...x]), [['FEW', 1800, 'CB', true, true]]);
  assert.deepEqual(of('9999 ///030').map(([a, f, ...x]) => [a, Math.round(f), ...x]), [['FEW', 3000, null, true, false]]);
  assert.deepEqual(of('0150 FG VV///').map(([a, f, ...x]) => [a, Math.round(f), ...x]), [['OVC', 100, null, false, true]]); assert.equal(cloudScene(wx('0150 FG VV///')).layers[0].kind, 'st');
  assert.deepEqual(of('0150 FG VV003').map(([a, f, ...x]) => [a, Math.round(f), ...x]), [['OVC', 300, null, false, false]]);
  for (const g of ['9999 NSC', 'CAVOK', '9999 SKC']) assert.deepEqual(of(g), [], g);
  assert.deepEqual(of('9999 FEW020CB SCT020 BKN080').map(([a, f, c]) => [a, Math.round(f), c]), [['SCT', 2000, 'CB'], ['BKN', 8000, null]], 'one base, one layer: the larger amount, the CB kept');
  const five = checkScene(wx('9999 FEW008 SCT018CB BKN030 SCT050 BKN080'), {});
  assert.deepEqual([five.layers.map((l) => Math.round(l.base_m / FT)), five.rest.layers.map((l) => Math.round(l.base_m / FT)), five.cells.length], [[800, 1800, 3000], [5000, 8000], 2]);
  // the storm evening of §3.2: what lies over the ceiling goes before a CB layer near the field; under it the CB layer goes before one that hides no less
  const left = (g) => checkScene(wx(g), {}).rest.layers.map((l) => l.amt + Math.round(l.base_m / FT) + (l.cb ?? ''));
  assert.deepEqual(['FEW008 SCT018CB BKN040 BKN070', 'FEW007 FEW018CB SCT040 BKN080', 'FEW010 SCT020 BKN025CB BKN080', 'FEW010 FEW020CB FEW030 FEW040', 'FEW010 SCT020TCU SCT040 BKN080'].map((g) => left('9999 ' + g).join()), ['BKN7000', 'FEW1800CB', 'BKN8000', 'FEW2000CB', 'SCT2000TCU']);
  // seeded groups of every form the decoder reads
  const rng = rngOf(8), one = (a) => a[Math.floor(rng() * a.length)];
  for (let i = 0; i < 1500; i++) { const g = seq(Math.floor(rng() * 6), () => one(['FEW', 'SCT', 'BKN', 'OVC', '///']) + one(['///', '000', '001', '009', '010', '064', '065', '120', '300', String(Math.floor(rng() * 200)).padStart(3, '0')]) + one(['', '', 'CB', 'TCU', '///']));
    checkScene(wx(`${one(['9999', '3000 TSRA', '6000 VCTS', '4000 +SHRA', '0200 FG'])} ${rng() < 0.1 ? 'VV' + one(['///', '000', '002']) : g.join(' ') || 'NSC'}`, 1 + Math.floor(rng() * 12)), rng() < 0.5 ? {} : { rule: 'lcl' }); }
});
test('kind, thickness and grain: inside the ranges of the cloud atlas, and a layer never reaches the next one', () => {
  const kinds = (g) => cloudScene(wx(g)).layers.map((l) => l.kind);
  assert.deepEqual([kinds('9999 SCT009'), kinds('9999 SCT010'), kinds('9999 SCT064'), kinds('9999 SCT065'), kinds('9999 BKN030'), kinds('9999 OVC064'), kinds('9999 BKN080'), kinds('9999 BKN030CB')].flat(), ['st', 'cu', 'cu', 'ac', 'st', 'st', 'ac', 'cu']);
  const L = CLOUD_LOOK; assert.ok(L.st.thick >= 10 && L.st.thick < 1000 && L.sc.thick >= 500 && L.sc.thick <= 1000 && L.cu.thick >= 100 && L.cu.thick <= 2000 && L.ac.thick < 500);   // WMO-No. 407, II.5.2
  const s = cloudScene(wx('9999 FEW020 SCT030')); near(s.layers[0].thick_m, 0.9 * 1000 * FT, 1e-9, 'held under the next base'); near(s.layers[1].thick_m, L.cu.thick, 1e-9, 'free above');
  // the texture is as wide on the sky as makes its clouds the size of the kind, inside 4 to 12 km
  assert.deepEqual(['9999 SCT020', '9999 BKN030', '9999 BKN080', '9999 FEW020'].map((g) => Math.round(cloudScene(wx(g)).layers[0].tile_m)), [L.cu.cell / CLOUD_LEN.cu.SCT, L.sc.cell / CLOUD_LEN.st.BKN, CLOUD_TILE[0], CLOUD_TILE[1]].map(Math.round));
  // two layers of one amount start at other places of the pattern, inside its period of ten widths
  const [a, b] = cloudScene(wx('9999 SCT020 SCT040')).layers; assert.ok(Math.hypot(a.off[0] - b.off[0], a.off[1] - b.off[1]) > 0.05 * a.tile_m); for (const l of [a, b]) assert.ok(l.off.every((x) => x >= 0 && x < 10 * l.tile_m));
});

// ── The pattern the layers are drawn with ──
const NOISE = M.cloudNoise(), MIPS = M.cloudMips(NOISE), glsl = (f, name) => { const t = read(f); const i = t.indexOf(name); return t.slice(i, t.indexOf('`;', i)).replace(/\$\{cldF\((CLOUD_\w+)(?: ([*/]+) (\w+))?\)\}/g, (_, n, op, k) => { const b = M[k] ?? +k, x = op === '/' ? M[n] / b : op === '**' ? M[n] ** b : op === '*' ? M[n] * b : M[n]; return Number.isInteger(x) ? x.toFixed(1) : String(x); }); };
// x where a line straight up is half blocked, the edge of the cloud (cloudShape sets it on the threshold of the cover)
const edgeOf = (S, l) => M.cloudZ(l.cover) - S.z;
test('cover: the share of the sky each layer hides on its own pattern, and the length of its clouds, kind by kind (own tolerances)', (t) => {
  const N = 260, layers = ['9999 FEW008 SCT030 BKN080', '9999 FEW020 BKN030', '9999 SCT009 FEW070', '9999 BKN009 SCT070', '9999 SCT020 BKN040CB', '9999 OVC012', '9999 OVC070'].flatMap((g) => cloudScene(wx(g)).layers), seen = new Set();
  for (const l of layers) {
    const S = M.cloudShape(l, MIPS), x0 = edgeOf(S, l), at = (u, v) => M.cloudAt(S, NOISE, MIPS.wide, [u, v]), what = `${l.amt} ${l.kind}`; seen.add(what);
    // points over 40 widths each way: the wide second reading has a period of its own, so one width is not the whole pattern
    let k = 0; for (let b = 0; b < N; b++) for (let a = 0; a < N; a++) k += at(a * 40 / N + 0.013 * b, b * 40 / N + 0.017 * a) >= x0;
    near(k / N / N, EIGHTHS[l.amt] / 8, 0.012, `${what}: its own share, not the sum with the layers under it`); assert.equal(+M.cloudShare(l.cover).toFixed(2), +(EIGHTHS[l.amt] / 8).toFixed(2));
    if (l.amt === 'OVC') continue;
    // the length of cloud a line meets, averaged over the cloudy part of the line: 150 lines each way, a step of 1/250 width
    const way = (f) => { let run = 0, sq = 0, len = 0; for (let b = 0; b < 150; b++) for (let a = 0; a <= 2500; a++) { if (a < 2500 && f(a / 250, 0.0123 + b * 0.26) >= x0) run++; else { sq += run * run; len += run; run = 0; } } return sq / len / 250; };
    const got = [way(at), way((u, v) => at(v, u))], want = CLOUD_LEN[l.kind][l.amt]; t.diagnostic(`${what}: ${got.map((x) => x.toFixed(3)).join(' and ')} widths, ${Math.round(want * l.tile_m)} m`); near((got[0] + got[1]) / 2, want, 0.08 * want, `${what}: texture widths of cloud in one go`);
  }
  assert.ok(seen.size >= 10, [...seen].join(', '));
  // a slider's own cover hides what it hid with the pattern before plan P7: the same share between the named amounts
  for (const [c, f] of [[0.32, 0.015], [0.5, 0.19], [0.68, 0.62], [1.05, 1]]) near(M.cloudShare(c), f, 0.01, `slider ${c}`); assert.equal(M.cloudShare(0), 0);
});
test('a distant cloud keeps its share: the averages of the texture are spread out again to a normal distribution', () => {
  const l = cloudScene(wx('9999 SCT020')).layers[0], S = M.cloudShape(l, MIPS); assert.equal(S.norm.length, 10); assert.ok(S.norm.every((x, i) => Number.isFinite(x) && (!i || x >= S.norm[i - 1])), 'the smoother, the more');
  // the four fields as made: r, b, a normal, mean 0 and spread 1; g even over 0…1
  for (const c of [0, 1, 2, 3]) {
    let m = 0, v = 0; const n = NOISE.length / 4; for (let i = c; i < NOISE.length; i += 4) m += NOISE[i] / 255; m /= n; for (let i = c; i < NOISE.length; i += 4) v += (NOISE[i] / 255 - m) ** 2;
    const sd = Math.sqrt(v / n); near(m, 0.5, 0.004, `mean of ${'rgba'[c]}`); near(c === 1 ? sd : sd * 2 * M.CLOUD_NOISE.z, c === 1 ? Math.sqrt(1 / 12) : 1, 0.01, `spread of ${'rgba'[c]}`);
  }
});
test('the shape: half blocked straight up at the edge, a base where the report has it, no ground seen 100 ft above it (04-weather.md §7.2)', () => {
  for (const g of ['9999 FEW020', '9999 SCT008', '9999 BKN012', '9999 OVC008', '9999 SCT100', '9999 OVC100']) {
    const l = cloudScene(wx(g)).layers[0], S = M.cloudShape(l, MIPS), H = S.H, tau = (x, a, b) => { let t = 0; for (let i = 0; i < 400; i++) t += M.cloudRho(S, x, (a + (b - a) * (i + 0.5) / 400) / H); return t * S.sigma * (b - a) / 400; };
    near(Math.exp(-tau(edgeOf(S, l), 0, H)), 0.5, 0.01, `${g}: straight up at the edge`); assert.equal(tau(3, -50, 0), 0, `${g}: nothing under the base`); assert.equal(tau(3, H, H + 50), 0, 'nothing over the top');
    for (const x of [1.5, 2.5]) { assert.ok(M.cloudRho(S, x, (M.CLOUD_FOOT + M.CLOUD_BASE_SOFT + 0.01) / H) >= 0.999, `${g}: full cloud 27 m up`); assert.ok(Math.exp(-tau(x, 0, 100 * FT) / Math.sin(3 * DEG)) < 0.001, `${g}: the runway at 3 degrees down`); }
    // a shred of a heap at the edge is a low bank, not a pillar 200 m tall: its side is no steeper than 4 to 1, and thin at the foot
    if (l.kind !== 'st') for (const x of [0.05, 0.1, 0.2]) assert.ok(M.cloudTop(S, x) * H < 4 * x * M.CLOUD_SIDE, `${g}: ${x} inside the edge the top is at ${(M.cloudTop(S, x) * H).toFixed(0)} m`); assert.ok(Math.exp(-tau(0.1, 0, H)) > 0.5, `${g}: a thin foot`);
    near(M.cloudIn(S, 3, 0.5), (M.cloudTop(S, 3) - 0.5) * H, 0.2 * H, 'the depth: straight up on the flat of a top'); assert.ok(M.cloudIn(S, 0.1, 0) < 0.65 * M.cloudTop(S, 0.1) * H, 'sideways on a side');
    for (let x = -1, w = -Infinity; x < 4; x += 0.1) { const y = M.cloudTop(S, x); assert.ok(y >= Math.min(w, 1) - 1e-12 && y <= 1.0001, `${g}: the thicker the pattern, the higher the top`); w = y; }
  }
});
test('the light of a cloud: dark bases under thick cloud, sunlit edges, more through a broken layer than a closed one, dark at night', () => {
  const sun = [10, 9, 8], amb = [1, 1.4, 2], L = (y, up, to, side) => M.cloudLight(sun, amb, y, up, to, side)[1];
  assert.ok(L(0.8, 0, 0, 1) > 2 * L(0.8, 20, 20, 1) && L(0.8, 5, 5, 1) > L(0.8, 30, 30, 1)); assert.ok(L(0.8, 20, 20, 1) > L(0.8, 20, 20, 0)); assert.ok(L(0.8, 20, 20, 0) > L(0.2, 20, 20, 0) - 1e-12);
  assert.deepEqual(M.cloudLight([0, 0, 0], [0, 0, 0], 0, 5, 5, 0), [0, 0, 0]); near(M.cloudThrough(20, 0), 1 / (1 + 0.75 * 0.15 * 20), 1e-12, 'the two-stream result, g 0.85');
});
test('the shaders draw this pattern, this shape and this light', () => {
  // the GLSL twins, their numbers filled in; when a line here changes, the function of the same name in 13-clouds.js changes with it
  const G = glsl('src/30-render.js', 'const CLOUD_GLSL'), F = glsl('src/41-clouds.js', 'const CLOUD_FRAG');
  for (const t of [`return (x > 0.0 ? ${M.CLOUD_DOME_K} * (sqrt(1.0 - exp(-D.x * x) + ${M.CLOUD_DOME ** 2}) - ${M.CLOUD_DOME}) : ${M.CLOUD_DOME_0} * D.x * x) * (1.0 - D.y * (1.0 - smoothstep(-1.5, 1.5, x + A.x)));`,
    `s = H * ${M.CLOUD_DOME_0 / M.CLOUD_SIDE} * D.x * exp(-1.5 * D.x * max(x, 0.0)); return (cloudTop(A, D, x) - h) * H / sqrt(1.0 + s * s);`, `foot = D.y > 0.0 ? ${M.CLOUD_FOOT.toFixed(1)} / H * (1.0 - smoothstep(-1.5, 1.5, x + A.x)) : 0.0;`,
    `return clamp(min(cloudIn(A, D, x, h) * B.w, (h - foot) * H / ${M.CLOUD_BASE_SOFT.toFixed(1)}), 0.0, 1.0) * smoothstep(0.0, ${M.CLOUD_WISP}, x);`,
    'return C.w * (dot(textureLod(uCldTex, u, lod).rba, C.xyz) - 0.5 + B.z * (textureLod(uCldTex, CLD_TURN * u, max(3.0, lod - 2.0)).a - 0.5)) - A.x;']) assert.ok(G.includes(t), t);
  const [c, s] = M.CLOUD_NOISE.turn, m = M.CLOUD_NOISE.macro; assert.ok(read('src/30-render.js').includes('const mat2 CLD_TURN = mat2(${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[0])}, ${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[1])}, ${cldF(-CLOUD_NOISE.macro * CLOUD_NOISE.turn[1])}, ${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[0])});')); near(c * c + s * s, 1, 1e-12, 'a turn'); assert.ok(m > 0.1 && m < 0.5);
  assert.equal(M.CLOUD_WIDE, 3); assert.ok(F.includes('(dot(textureLod(uCldTex, u, l).rba, uC.xyz) - 0.5 + uB.z * wide) - uA.x;'));
  assert.ok(F.includes(`q0 = 0.0, gb = H / ${M.CLOUD_BASE_SOFT.toFixed(1)};`) && F.includes(`float cldThin(float x) { return smoothstep(0.0, ${M.CLOUD_WISP}, x); }`), 'the walk through the slab'); assert.ok(F.includes(`gb = H / (${M.CLOUD_BASE_SOFT.toFixed(1)} + min(0.5 * (shellS(shU + 0.5) - shellS(shU - 0.5)) * abs(dy) * H, 30.0));`), 'far off the base thickens over up to 30 m more');
  assert.ok(F.includes('bool back = (viewMatrix * vec4(v, 0.0)).z > 0.0; if (back) d = -d;') && F.includes('if (uIn > 0.5 && !back && vFace * d.y < 0.0) discard;'), 'a pixel half on the edge of the layer at the horizon looks forward, not at the cloud behind the eye');
  const roof = read('src/41-clouds.js'); assert.match(roof, /const CLOUD_ROOF_M = 20;/); for (const h of ['h1', 'FH']) assert.ok(roof.includes(`(1.0 - ${h}) * H / \${cldF(CLOUD_ROOF_M)}`), 'and every cloud ends under the top of the slab, heaps and the clouds beyond the last shell too: none stands cut off over an eye in it'); assert.doesNotMatch(F, /hash|random|uTime/, 'nothing in it changes from frame to frame but the place of the pattern');
});

// ── Cb and TCU ──
test('cells: how many, how far for TS, VCTS, a CB without thunder and a TCU, how high, and which side the anvil leans', (t) => {
  const cells = (g, m) => checkScene(wx(g, m), {}, g).cells, n = (g) => cells(g).map((c) => c.type + (c.flash ? '!' : '')).join(' ');
  assert.deepEqual(['9999 FEW020', '9999 FEW020CB', '9999 SCT020CB', '9999 BKN020CB', '9999 SCT020TCU', '9999 FEW020CB SCT025TCU', '4000 SHRA FEW018CB', '4000 TSRA FEW018CB SCT040', '9999 VCTS SCT020TCU', '3000 TSRA SCT040', '9999 RETS FEW020', '3000 SHRA SCT020'].map(n),
    ['', 'CB', 'CB CB', 'CB CB CB', 'TCU TCU', 'CB TCU TCU', 'CB', 'CB!', 'CB! CB', 'CB!', '', '']);
  const none = cells('3000 TSRA SCT040')[0]; assert.ok(none.baseEst); near(none.base_m, 1800 * FT, 1e-9, 'thunder without a CB in the report'); near(cells('9999 VCTS SCT020TCU')[0].base_m, 2000 * FT, 1e-9, 'its TCU has become one');
  // over 400 times of the year: distances from the ARP, tops, sizes, the lean; the bearings use the whole free arc
  const min = (a) => Math.min(...a), max = (a) => Math.max(...a), at = (g, i) => paste(`VTBD ${String(1 + (i % 28)).padStart(2, '0')}${String(i % 24).padStart(2, '0')}00Z 21008KT ${g} ${24 + (i % 11)}/22 Q10${String(4 + (i % 9)).padStart(2, '0')}`, 1 + (i % 12));
  const many = (g) => seq(400, (i) => { const s = at(g, i); return checkScene(s, {}, g).cells.map((c) => ({ ...c, month: s.month })); });
  const ts = many('4000 TSRA BKN018CB'), vc = many('9999 VCTS FEW018CB'), far = many('9999 SCT018CB BKN020TCU');
  assert.ok(ts.every((c) => c[0].dist_m <= 8000 && c[0].flash && c.slice(1).every((x) => x.dist_m >= 11500 && !x.flash)), 'TS: one within 8 km, the others well outside');
  assert.ok(vc.every(([c]) => c.dist_m - c.r_m >= 8000 && c.dist_m <= 16000 && c.flash), 'VCTS: 8 to 16 km, the whole tower beyond 8');
  // no thunder: round the 15 km of an observer (a CB), and never at the field. Near enough to be seen, and still farther off on average than the storms with thunder
  assert.ok(far.flat().every((c) => !c.flash && (c.type === 'CB' ? c.dist_m >= 11500 && c.dist_m <= 15500 : c.dist_m >= 9000 && c.dist_m <= 12000)));
  const mean = (a) => a.reduce((x, c) => x + c.dist_m, 0) / a.length / 1000, T = ts.map((c) => c[0]), V = vc.map((c) => c[0]), B = far.flat().filter((c) => c.type === 'CB'), U = far.flat().filter((c) => c.type === 'TCU');
  t.diagnostic(`mean distance, km: TS ${mean(T).toFixed(1)}, VCTS ${mean(V).toFixed(1)}, CB without thunder ${mean(B).toFixed(1)}, TCU ${mean(U).toFixed(1)}`); assert.ok(mean(B) > mean(V) && mean(V) > mean(T) && mean(U) > (mean(T) + mean(V)) / 2);
  for (const c of [...ts, ...vc].map((x) => x[0])) { const E = c.month >= 5 && c.month <= 10 ? -1 : 1; assert.equal(Math.sign(c.anvil.lean[0]), E); assert.equal(Math.sign(c.e * RWY_END['21R'].u[0] - c.n * RWY_END['21R'].u[1]), Math.sign(E * RWY_END['21R'].u[0]), 'it stands on the side of the runways the upper wind blows to'); }
  const toField = (a) => a.filter((c) => c.anvil.lean[0] * c.e + c.anvil.lean[1] * c.n < 0).length / a.length; assert.ok(toField(T) < 0.01 && toField(V) < 0.3, `anvils that lean toward the field: TS ${toField(T)}, VCTS ${toField(V)}`);
  const tall = [...ts, ...vc].flat(), cu = far.flat().filter((c) => c.type === 'TCU'); assert.ok(min(tall.map((c) => c.top_m)) >= 11000 && max(tall.map((c) => c.top_m)) <= 15000 && min(cu.map((c) => c.top_m)) >= 4500 && max(cu.map((c) => c.top_m)) <= 6500);
  const off = vc.map(([c]) => ((c.brg_deg - RWY_END['21R'].hdg + 720) % 180)); assert.ok(min(off) < 60 && max(off) > 120, `bearings ${min(off)}…${max(off)}° off the axis`);
  // a tower near the field needs more than the 30°: the lane is a strip of 2.5 km either side of the further centre line
  near(cbOffAxis(1e6, 4000), 30, 1e-9, 'far away'); assert.ok(cbOffAxis(7500, 4500) > 75 && cbOffAxis(7500, 4500) < 90); assert.deepEqual([4, 5, 10, 11].map((m) => [cbUpper(m, 0), cbUpper(m, 1)]), [[90, 50], [270, 230], [270, 230], [90, 50]], 'the upper wind: to the west and south-west in the monsoon, else to the east and north-east');
  // at 9 km visibility the top of the furthest and lowest Cb still keeps over a third of its light through the haze of the page, and in 10 km that of a TCU a quarter
  const through = (V, d, top) => Math.exp(-hazeDepth(morBeta(V), 2, [d, top, 0], hazeH(V))); assert.ok(through(9000, CB.far[1], CB.top.CB[0]) > 0.35, `${through(9000, CB.far[1], CB.top.CB[0])}`); assert.ok(through(10000, CB.tcu[1], CB.top.TCU[0]) > 0.25, `${through(10000, CB.tcu[1], CB.top.TCU[0])}`);
  // the anvil is seen from the side more often than end on: the angle between the way it leans and the line of sight from the field (0 or 180° looks like the cap of a mushroom)
  const side = [...T, ...V, ...B].map((c) => Math.abs((c.anvil.lean[0] * c.n - c.anvil.lean[1] * c.e) / Math.hypot(...c.anvil.lean) / c.dist_m)), share = side.filter((x) => x > 0.5).length / side.length; t.diagnostic(`anvils more than 30° off the line of sight: ${(100 * share).toFixed(0)} %`); assert.ok(share > 0.45);
});
test('no tower and no rain over the field, or over the circuit of any type, in still air or in 25 kt from any side', (t) => {
  const card = (id) => JSON.parse(read(`data/aircraft/${id}.json`)), path = [], seen = { n: 0 };
  try {   // the circuits of every type and end; in wind the turns and the downwind stand farther out
    for (const id of Object.keys(M.CIRCUIT_TYPES)) { M.setAircraft(card(id)); for (const end of ['21L', '03R', '03L', '21R']) for (const w of [null, ...[0, 90, 180, 270].map((rel) => ({ fromDeg: Math.round(RWY_END[end].hdg + rel) % 360, kt: 25 }))]) {
      let o = {}; if (w) { const a = new M.Aircraft(); a.wind = new M.Wind({ ...w, seed: 5 }); o = M.circuitAir(a, card(id), id); } const c = M.circuitFor(end, id, o); path.push(...M.circuitPoints(c, 250).map((p) => [p.e, p.n])); } }
  } finally { M.setAircraft(card('trainer')); }
  for (const E of ENDS) for (let i = 0; i <= 10; i++) path.push([E.thr[1] + E.u[1] * 350 * i, E.thr[0] + E.u[0] * 350 * i]);
  assert.ok(path.length > 5000); const reach = Math.max(...path.map((p) => Math.hypot(...p)));
  const least = {}; for (const [k, g] of [['TS', '4000 TSRA BKN018CB'], ['VCTS', '9999 VCTS FEW018CB'], ['CB', '9999 BKN018CB'], ['TCU', '9999 BKN020TCU']]) for (let i = 0; i < 336; i++) {
    const s = paste(`VTBD ${String(1 + (i % 28)).padStart(2, '0')}${String(i % 24).padStart(2, '0')}00Z 21008KT ${g} 30/24 Q10${String(4 + (i % 9)).padStart(2, '0')}`, 1 + (i % 12));
    for (const [j, c] of cloudScene(s).cells.entries()) { const key = k === 'TS' && j ? 'CB' : k; seen.n++; least[key] ??= Infinity; if (c.dist_m - c.r_m - reach > least[key]) continue; for (const [e, n] of path) least[key] = Math.min(least[key], Math.hypot(e - c.e, n - c.n) - c.r_m); }
  }
  t.diagnostic(`from the edge of the nearest tower to a path or a runway, m: ${Object.entries(least).map(([k, v]) => `${k} ${v.toFixed(0)}`).join(', ')}`); assert.ok(seen.n > 2500 && least.TS > 50 && Math.min(least.VCTS, least.CB, least.TCU) > 700);
});
test('one state, one picture: the sliders leave the storms and the pattern where they are, another report moves them', () => {
  const s = paste('VTBD 011430Z 25015KT 9000 4000S -RA FEW007 FEW018CB SCT040 BKN080 27/25 Q1006'), a = cloudScene(s), before = JSON.stringify(s);
  const w = cloudScene(wxEdit(s, { wind: { fromDeg: 90, kt: 5 } })), v = cloudScene(wxEdit(s, { visibility_m: 20000 }));
  assert.deepEqual(w.cells, a.cells); assert.deepEqual(v, a); assert.deepEqual(w.layers.map((l) => l.off), a.layers.map((l) => l.off)); assert.notDeepEqual(w.layers[0].drift, a.layers[0].drift);
  assert.equal(JSON.stringify(s), before);
  // the cloud slider moves the layer over the field, never a storm: at each step, one after another, the towers of the report stand where they stood, with their lightning
  for (const g of ['-RA FEW007 FEW018CB SCT040 BKN080', 'VCTS FEW018CB', 'TS SCT020 BKN025CB', 'VCTS NSC', 'TSRA SCT040', 'SCT020CB BKN020', 'FEW018TCU BKN///CB']) for (const steps of [[null], ['FEW'], ['SCT'], ['BKN'], ['OVC'], ['OVC', null, 'SCT']]) {
    const r = paste(`VTBD 011430Z 25015KT 9000 ${g} 27/25 Q1006`), e = steps.reduce((x, cloud) => wxEdit(x, { cloud }), r), c = checkScene(e, {}, `${g} ${steps}`);
    assert.ok(c.cells.length > 0, g); assert.deepEqual(c.cells, cloudScene(r).cells, `${g} ${steps}`); assert.deepEqual(c.layers.map((l) => [l.amt, l.cb]), steps.at(-1) ? [[steps.at(-1), null]] : [], g);
  }
  const b = cloudScene(paste('VTBD 011500Z 25015KT 9000 4000S -RA FEW007 FEW018CB SCT040 BKN080 27/25 Q1006')); assert.notEqual(b.seed, a.seed); assert.notDeepEqual(b.cells, a.cells); assert.equal(cloudSeed(null), 1);
});

test('lightning: with thunder now, or in the TREND of the report, and only in a CB; a storm still to come stands where it would without the TREND', () => {
  const first = (g) => cloudScene(paste(`VTBD 011400Z 23015KT 9000 ${g}`)).cells.map((c) => [c.type, c.flash]);
  assert.deepEqual(first('FEW018CB SCT040 27/25 Q1006 TEMPO TL1450 4000 TSRA'), [['CB', true]]); assert.deepEqual(first('FEW018CB SCT040 27/25 Q1006 TEMPO TL1450 4000 RA'), [['CB', false]]); assert.deepEqual(first('FEW018CB SCT040 27/25 Q1006 NOSIG'), [['CB', false]]);
  assert.deepEqual(first('VCTS FEW018CB 27/25 Q1006'), [['CB', true]]); assert.deepEqual(first('FEW018TCU 27/25 Q1006 TEMPO TSRA'), [['TCU', false]]); assert.deepEqual(first('SCT040 27/25 Q1006 TEMPO TSRA'), []);
  const a = cloudScene(sceneState('ts_sep_evening')).cells[0], b = cloudScene({ ...sceneState('ts_sep_evening'), trend: [] }).cells[0]; assert.deepEqual({ ...a, flash: false }, b, 'the same storm in the same place');
});

// ── The default day, the quality levels, the drift ──
test('default day: one layer at the fallback base of its air, the slider kept as it is, no cell', () => {
  for (const [c, amt] of [[0.32, 'FEW'], [0.5, 'FEW'], [0.68, 'BKN'], [1.05, 'OVC']]) { const { layers: [l, more], cells } = checkScene(null, { cover: c }); assert.deepEqual([l.cover, l.amt, l.baseEst, l.drift, more, cells], [c, amt, true, [0, 0], undefined, []]); near(l.base_m, 2000 * FT, 1e-9, 'WX_DEFAULT, T − Td 8.2 °C'); }
  for (const c of [0, null, undefined, NaN, 'none']) assert.deepEqual(cloudScene(null, { cover: c }).layers, []); assert.deepEqual(cloudScene(null).layers, []);
  assert.equal(cloudScene(null, { cover: 'BKN' }).layers[0].cover, WX_COVER.BKN); near(cloudScene(null, { cover: 'SCT', oatC: 38, dewC: 22 }).layers[0].base_m, 3000 * FT, 1e-9, '16 °C'); for (const k of ['FEW', 'SCT', 'BKN', 'OVC']) assert.equal(cloudScene(null, { cover: k }).layers[0].amt, k, 'a step of the slider'); near(cloudScene(null, { cover: 'SCT', rule: 'lcl' }).layers[0].base_m, lclM(WX_DEFAULT.oatC, WX_DEFAULT.dewC), 1e-9, 'LCL');
});
test('quality: low draws the lowest layer only and names the rest, the levels with layers draw up to three and the cells', () => {
  const s = paste('VTBD 011430Z 25015KT 9000 -RA FEW007 FEW018CB SCT040 BKN080 27/25 Q1006'), sum = (x) => [x.layers.length, x.cells.length, x.rest.layers.length, x.rest.cells.length], full = checkScene(s, { features: LAYERS });
  assert.ok(QUALITY_BUILT.low.includes('clouds:flat'), 'low'); const low = checkScene(s, { features: QUALITY_BUILT.low }); assert.deepEqual(sum(low), [1, 0, 3, 1]); near(low.layers[0].base_m, 700 * FT, 1e-9, 'at its true base');
  assert.deepEqual(sum(full), [3, 1, 1, 0]); assert.deepEqual(cloudScene(s), full); assert.deepEqual(cloudScene(s, { features: ['sky:lut', 'clouds:volume'] }), full);
  for (const q of ['medium', 'high']) assert.deepEqual(cloudScene(s, { features: QUALITY_BUILT[q] }), QUALITY_BUILT[q].some((f) => f === 'clouds:layers' || f === 'clouds:volume') ? full : low, `${q} draws what QUALITY_BUILT says`);
});
test('drift: away from where the wind comes from, by the log law at the middle of the layer; calm air stands', () => {
  const s = paste('VTBD 011400Z 23015KT 9000 FEW004 SCT040 27/25 Q1006'), [a, b] = cloudScene(s).layers, law = (h) => Math.log(h / 0.05) / Math.log(10 / 0.05), dir = (d) => (Math.atan2(d[0], d[1]) / DEG + 360) % 360;
  near(dir(a.drift), 50, 1e-9, 'towards'); near(Math.hypot(...a.drift), law(a.base_m + a.thick_m / 2) * 15 * KT, 1e-9, 'm/s at 222 m'); near(Math.hypot(...b.drift), law(300) * 15 * KT, 1e-9, 'constant above 300 m'); assert.ok(Math.hypot(...a.drift) < Math.hypot(...b.drift));
  assert.deepEqual(cloudScene(paste('VTBD 011400Z 00000KT 9000 FEW004 27/25 Q1006')).layers[0].drift, [0, 0]); assert.deepEqual([cloudDrift(null, 600), cloudDrift({ fromDeg: 90, kt: 0 }, 600)], [[0, 0], [0, 0]]);
  near(dir(cloudScene(null, { cover: 0.5, wind: { fromDeg: 30, kt: 10 } }).layers[0].drift), 210, 1e-9, 'the default day takes the wind of the page');
});
test('as flat arrays (cloudPack): twelve numbers each, render axes, empty slots zero', () => {
  const s = cloudScene(paste('VTBD 011430Z 25015KT 9000 -RA FEW007 SCT018CB SCT040 BKN080 27/25 Q1006')), p = cloudPack(s), [l, , h] = s.layers, c = s.cells[1];
  assert.deepEqual(Object.keys(p), ['layA', 'layB', 'kind', 'celA', 'celB', 'celC']); for (const [k, v] of Object.entries(p)) { assert.equal(v.length, k === 'kind' ? 3 : 12, k); assert.ok(v.every((x) => Number.isFinite(x) && !Object.is(x, -0)), k); }
  assert.deepEqual(p.layA.slice(0, 4), [l.cover, l.base_m, l.base_m + l.thick_m, 1 / l.tile_m]); assert.deepEqual(p.layB.slice(8), [h.drift[0], -h.drift[1], h.off[0], -h.off[1]]); assert.deepEqual(p.kind, [0, 1, 2]);
  assert.deepEqual(p.celA.slice(4), [c.e, -c.n, c.r_m, c.seed, 0, 0, 0, 0]); assert.deepEqual(p.celB.slice(4, 8), [c.base_m, c.top_m, c.anvil.base_m, c.anvil.r_m]); assert.deepEqual(p.celC.slice(4, 8), [c.anvil.lean[0], 0 - c.anvil.lean[1], 1, 0]);
  assert.deepEqual(cloudPack(cloudScene(null)), { layA: Array(12).fill(0), layB: Array(12).fill(0), kind: [0, 0, 0], celA: Array(12).fill(0), celB: Array(12).fill(0), celC: Array(12).fill(0) });
  const t = cloudPack(cloudScene(wx('4000 TSRA FEW020TCU'))); assert.equal(t.celC[3], 1); assert.deepEqual(cloudPack(cloudScene(wx('9999 FEW020TCU'))).celB.slice(2, 4), [0, 0], 'a TCU has no anvil');
});

// ── Lightning ──
test('lightning: never more than three flashes in any one second (WCAG 2.3.1), ten minutes of twenty storms', (t) => {
  const HZ = 500, N = 600 * HZ; let events = 0, longest = 0, most = 0, total = 0, gap = Infinity;
  for (let q = 0; q < 20; q++) {
    // a flash = the light rises by a tenth of its range or more and falls again; `lit` holds the moments it starts to rise
    const seed = q < 10 ? q : cloudSeed(climoState(1 + (q % 12), 60 * q)), lit = []; let lo = 0, hi = 0, up = false, from = -9, last = -9;
    for (let i = 0; i <= N; i++) {
      const { k, x, y } = cbFlash(i / HZ, seed); if (!(k >= 0 && k <= 1 && Math.abs(x) <= 1 && y >= 0 && y <= 1)) assert.fail(`${k} ${x} ${y}`);
      if (up) { hi = Math.max(hi, k); if (k <= hi - 0.1) { up = false; lo = k; } } else { lo = Math.min(lo, k); if (k >= lo + 0.1) { up = true; hi = k; lit.push(i / HZ); } }
      if (k > 0) { if (i / HZ - last > 0.3) { if (last > 0) gap = Math.min(gap, i / HZ - last); longest = Math.max(longest, last - from); total += Math.max(0, last - from); from = i / HZ; events++; } last = i / HZ; }
    }
    lit.forEach((a, i) => { most = Math.max(most, lit.slice(i).filter((b) => b - a <= 1).length); });
  }
  t.diagnostic(`${(events / 200).toFixed(1)} flashes a minute, mean ${(total / events).toFixed(2)} s, longest ${longest.toFixed(2)} s, at most ${most} pulses in a second, dark at least ${gap.toFixed(2)} s between two`);
  assert.equal(most, 3); assert.ok(gap >= 1, `gap ${gap}`); assert.ok(events / 200 > 1 && events / 200 < 10, 'the 1 to 10 a minute of small storms'); near(total / events, 0.3, 0.05, 's, near the 0.27 s of LIS'); assert.ok(longest <= 0.53);
});
test('lightning: a pure function of time and seed, seen at 20 frames a second, off with reduced motion', () => {
  const at = (t, s = 5, still) => cbFlash(t, s, still), T = seq(12000, (i) => i / 20);   // ten minutes at 20 frames a second
  assert.deepEqual(T.map((t) => at(t)), [...T].reverse().map((t) => at(t)).reverse(), 'the order of the calls does not matter'); assert.ok(T.every((t) => at(t, 5, true).k === 0)); assert.ok(T.some((t) => at(t).k !== at(t, 6).k));
  // every slot that holds a flash shows full light in at least one frame
  let slots = 0; for (let i = 0; i < 60; i++) { const fine = seq(5000, (j) => at((i + j / 5000) * FLASH.slot).k); if (!fine.some((k) => k > 0)) continue; slots++; assert.equal(Math.max(...seq(201, (j) => at((i + j / 200 - 1e-9) * FLASH.slot).k)), 1, `slot ${i}`); }
  assert.ok(slots > 25 && slots < 55, `${slots} of 60 slots`); for (const t of [NaN, Infinity, -3.2, 1e9]) assert.ok(Number.isFinite(at(t).k));
});
