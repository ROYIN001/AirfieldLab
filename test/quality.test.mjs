// Quality levels and the frame meter (plan item P1; research R4-14, docs/research/04-weather.md §7.6):
// src/28-quality.js, src/87-meter.js and their wiring in the page.
// The level table is compared with the table of §7.6, read from the report, and with the numbers the page used before the
// plan item (own pins: medium = the old `balanced`, high = the old `high`; the sky is plan P6's). Then the stored choice, the statistics on
// worked numbers, the GPU timer on a stand-in for WebGL2 that breaks when a rule of the timer extension is broken, the
// words of the overlay and of the report, the real city and trees at the low level, every line of the code that looks at
// the level, the overlay on a small stand-in for the DOM, and the HUD's localizer scale above it. No time of a real frame is
// tested or quoted here: CI draws on the CPU, which says nothing about a graphics card.
// Run: node --test test/quality.test.mjs (about 1 s, most of it the siting rules on the real city)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { M } from './harness.mjs';
import { readGray } from './lib/png.mjs';
const { QUALITY, QUALITY_BUILT, SKY_PLAIN, qualityKey, runwayGap, thinCity, thinTrees, METER_N, METER_SKIP_MS, METER_RUN_MS, METER_PARTS, METER_LABELS,
  MeterStats, MeterSet, GPU_POOL, GpuMeter, meterFigures, meterCells, meterReport, RUNWAYS } = M;
const ROOT = new URL('../', import.meta.url), read = (p) => fs.readFileSync(new URL(p, ROOT), 'utf8');
const strip = (t) => t.replace(/\/\*(?! glsl \*\/)[\s\S]*?\*\//g, '').replace(/(^|\s)\/\/.*$/gm, '$1'), code = (p) => strip(read(p));
const near = (got, exp, tol, what) => assert.ok(Math.abs(got - exp) <= tol, `${what}: ${got} (expect ${exp} ± ${tol})`);
const LEVELS = ['low', 'medium', 'high'];

// ── The table ──
test('the levels against the table of §7.6: every feature and budget, the section quoted', () => {
  const doc = read('docs/research/04-weather.md'), at = doc.indexOf('### 7.6 '), sec = doc.slice(at, doc.indexOf('\n---', at));
  const rows = sec.split('\n').filter((l) => l.startsWith('|')).map((l) => l.split('|').slice(1, -1).map((c) => c.trim()));
  assert.deepEqual(rows[0], ['ระดับ', 'ท้องฟ้า', 'เมฆ', 'ฝน', 'หมอก', 'งบโดยประมาณ (ค่าประมาณ)']);
  assert.deepEqual(rows.slice(2), [
    ['ต่ำ (มือถือ)', 'ปัจจุบัน', '2D 1 ชั้น', 'เส้นฝน 2k', 'Beer–Lambert', '≤ 1 ms'],
    ['กลาง', 'Hillaire LUT (มือถือ)', '2D หลายชั้น + Cb impostor', '8k + หยดบนกระจก', '+ aerial perspective', '1–3 ms'],
    ['สูง', 'Hillaire LUT (PC)', 'ปริมาตร 1/4 ความละเอียด + temporal', '20k + ทางวิ่งสะท้อน', '+ light shaft', '3–6 ms'],
  ], 'the section this table was made from has changed');
  // each cell of the section, as the fields that say it (a "+" row keeps what the row above it has)
  const weather = ({ sky, skyLut, aerial, clouds, rain, drops, wetReflect, shafts, budgetMs }) => ({ sky, skyLut, aerial, clouds, rain, drops, wetReflect, shafts, budgetMs });
  assert.deepEqual(LEVELS.map((k) => weather(QUALITY[k])), [
    { sky: 'analytic', skyLut: null, aerial: false, clouds: 'flat', rain: 2000, drops: false, wetReflect: false, shafts: false, budgetMs: 1 },
    { sky: 'lut', skyLut: 'mobile', aerial: true, clouds: 'layers', rain: 8000, drops: true, wetReflect: false, shafts: false, budgetMs: 3 },
    { sky: 'lut', skyLut: 'pc', aerial: true, clouds: 'volume', rain: 20000, drops: true, wetReflect: true, shafts: true, budgetMs: 6 },
  ]);
  for (const [k, row] of LEVELS.map((k, i) => [k, rows[i + 2]])) {
    assert.ok(row[0].startsWith(QUALITY[k].name), `${k} is ${QUALITY[k].name}`);
    assert.equal(QUALITY[k].budgetMs, +row[5].match(/(\d+) ms$/)[1], `${k}: the upper end of the budget`);
    assert.equal(QUALITY[k].rain, +row[3].match(/(\d+)k/)[1] * 1000, `${k}: rain streaks`);
  }
  assert.match(sec, /เป้า 60 fps = 16\.7 ms ต่อเฟรม/);
});
test('but for the sky, medium draws what `balanced` drew before the plan item and high what `high` drew; low goes no higher than medium', () => {
  const now = ({ pr, shadow, bake, trees, city, floods }) => ({ pr, shadow, bake: { ...bake }, trees, city, floods });
  assert.deepEqual(LEVELS.map((k) => QUALITY[k].panel), [0.5, 0.75, 1], 'the canvases of the cockpit screens, drawn at every level');
  assert.deepEqual(now(QUALITY.medium), { pr: 1.25, shadow: 2048, bake: { inner: 0.5, outer: 0.6 }, trees: 1, city: Infinity, floods: 4 });
  assert.deepEqual(now(QUALITY.high), { pr: 2, shadow: 4096, bake: { inner: 1, outer: 1 }, trees: 1, city: Infinity, floods: 4 });
  assert.deepEqual(now(QUALITY.low), { pr: 1, shadow: 1024, bake: { inner: 0.5, outer: 0.6 }, trees: 0.5, city: 1500, floods: 2 });
  const sharp = (q) => [q.pr, q.shadow, q.bake.inner, q.bake.outer, q.trees, q.city, q.floods, q.panel, q.rain, q.budgetMs];
  for (const [a, b] of [['low', 'medium'], ['medium', 'high']]) sharp(QUALITY[a]).forEach((v, i) => assert.ok(v <= sharp(QUALITY[b])[i], `${a} ≤ ${b}, field ${i}`));
});
test('the table: worst level first, every level the same fields, frozen; the words of a level name only what it draws now', () => {
  assert.deepEqual(Object.keys(QUALITY), LEVELS); assert.deepEqual(LEVELS.map((k) => QUALITY[k].name), ['ต่ำ', 'กลาง', 'สูง']);
  assert.ok(Object.isFrozen(QUALITY) && Object.isFrozen(QUALITY_BUILT)); assert.deepEqual(Object.keys(QUALITY_BUILT), LEVELS);
  for (const k of LEVELS) {
    const q = QUALITY[k]; assert.deepEqual(Object.keys(q), Object.keys(QUALITY.high), k); assert.ok(Object.isFrozen(q) && Object.isFrozen(q.bake) && Object.isFrozen(QUALITY_BUILT[k]), k);
    assert.ok(/[ก-๙]/.test(q.hint) && q.hint.length <= 105 && !q.hint.includes('\n'), `${k}: one short Thai line`);
  }
  // the features drawn today: a plan item that draws another (P6, P7, P8) moves this pin with it, after looking at the picture
  assert.deepEqual(QUALITY_BUILT, { low: ['sky:analytic', 'clouds:flat'], medium: ['sky:lut', 'aerial', 'clouds:layers'], high: ['sky:lut', 'aerial', 'clouds:layers'] });
  const pane = read('src/template.html').match(/id="segQ">[\s\S]*?<\/label>/)[0];
  for (const k of LEVELS) {
    // `field:value`, a value this level or a lower one has in the table (high draws the cloud layers of medium until its ray marching is built), or `field`, one it has
    for (const b of QUALITY_BUILT[k]) { const [f, v] = b.split(':'); assert.ok(v ? LEVELS.slice(0, LEVELS.indexOf(k) + 1).some((l) => QUALITY[l][f] === v) : QUALITY[k][f], `${k}: ${b}`); }
    const built = (f) => QUALITY_BUILT[k].some((b) => b.split(':')[0] === f);
    for (const [f, re] of [['sky', /ท้องฟ้า|บรรยากาศ/], ['clouds', /เมฆ/], ['rain', /ฝน/], ['drops', /หยด/], ['aerial', /หมอก|aerial/], ['wetReflect', /สะท้อน|เปียก/], ['shafts', /ลำแสง/]]) if (!built(f)) assert.doesNotMatch(QUALITY[k].hint + pane, re, `${k}: ${f} is not drawn yet`);
    // the sky of the table is the one drawn, its haze comes with it, and the hint says which of the two it is
    assert.ok(QUALITY_BUILT[k].includes('sky:' + QUALITY[k].sky), k); assert.equal(QUALITY[k].aerial, QUALITY[k].sky === 'lut', k); assert.equal(QUALITY_BUILT[k].includes('aerial'), QUALITY[k].aerial, k);
    assert.match(QUALITY[k].hint, QUALITY[k].sky === 'lut' ? /ท้องฟ้าสมจริงขึ้น/ : /ท้องฟ้าแบบง่าย/, k);
    // and which clouds: one layer and no CB, or the layers of a report and its CB; nothing of a volume, which no level draws
    const flat = QUALITY_BUILT[k].includes('clouds:flat'); assert.match(QUALITY[k].hint, flat ? /เมฆชั้นเดียว ไม่มี CB/ : /เมฆหลายชั้น.*และ.*CB/, k); assert.doesNotMatch(QUALITY[k].hint, /ปริมาตร|volum|3 มิติ|สามมิติ/i, k);
  }
});
test('qualityKey: a level as stored, `balanced` as medium, anything else the default of the device', () => {
  for (const touch of [true, false]) {
    for (const k of LEVELS) assert.equal(qualityKey(k, touch), k);
    assert.equal(qualityKey('balanced', touch), 'medium');
    for (const junk of [null, undefined, '', 'junk', 'High', 'low ', '__proto__', 'constructor', 'toString', 'hasOwnProperty', 0, 1, {}, ['low'], NaN]) assert.equal(qualityKey(junk, touch), touch ? 'medium' : 'high', String(junk));
  }
});

// ── The statistics ──
test('MeterStats: median, 95th percentile and mean on worked numbers, the ring, and what does not count', () => {
  const of = (list, n) => { const s = new MeterStats(n); for (const v of list) s.push(v); return s.read(); };
  assert.equal(new MeterStats().read(), null);
  assert.deepEqual(of([7]), { n: 1, med: 7, p95: 7, mean: 7 });
  assert.deepEqual(of([40, 10, 30, 20]), { n: 4, med: 25, p95: 40, mean: 25 }, 'even count: the mean of the two middle ones; 95 % of 4 is the 4th');
  assert.deepEqual(of([100, 9, 13]), { n: 3, med: 13, p95: 100, mean: 122 / 3 }, 'by value, not by text');
  assert.deepEqual(of(Array.from({ length: 100 }, (_, i) => 100 - i)), { n: 100, med: 50.5, p95: 95, mean: 50.5 }, '1 to 100: nearest rank 95');
  assert.deepEqual(of(Array.from({ length: 20 }, (_, i) => i + 1)), { n: 20, med: 10.5, p95: 19, mean: 10.5 });
  assert.deepEqual(of([1, 2, 3, 4, 5, 6], 4), { n: 4, med: 4.5, p95: 6, mean: 4.5 }, 'the ring keeps the last four');
  assert.equal(METER_N, 600); assert.equal(METER_SKIP_MS, 1000); assert.equal(METER_RUN_MS, 10000);
  const s = new MeterStats(); for (let i = 0; i < 700; i++) s.push(i < 100 ? 900 : 16); assert.deepEqual(s.read(), { n: 600, med: 16, p95: 16, mean: 16 });
  // a frame over a second is a hidden tab; a clock that runs backwards and no number are not samples
  const t = new MeterStats(); assert.deepEqual([1000, 1000.1, 60000, -1, NaN, Infinity, undefined, 0].map((v) => t.push(v)), [true, false, false, false, false, false, false, true]);
  assert.deepEqual(t.read(), { n: 2, med: 500, p95: 1000, mean: 500 });
  const kept = t.read(); assert.equal(t.read(), kept, 'sorted once per sample'); t.push(1); assert.equal(t.read().n, 3); t.reset(); assert.equal(t.read(), null);
});

// ── The GPU timer ──
// Stand-in for WebGL2 with the timer extension. It throws where a browser would raise INVALID_OPERATION: a second query
// while one runs, an end without a begin, anything on a deleted query. It also throws on what a browser allows but the meter
// must not do: reading a result that is not there (it waits for the GPU), or using a query again while its result is under
// way (it is lost). A result is there `late` frames after its query ended (tick() is a frame).
const EXT = { TIME_ELAPSED_EXT: 0x88BF, GPU_DISJOINT_EXT: 0x8FBB, QUERY_COUNTER_BITS_EXT: 0x8864 };
class StubGL {
  constructor({ ext = true, bits = 64, late = 2 } = {}) { Object.assign(this, { QUERY_RESULT: 0x8866, QUERY_RESULT_AVAILABLE: 0x8867, ext, bits, late, now: 0, lost: false, disjoint: false, active: null, alive: new Set(), log: [], most: 0, ns: 1e6 }); }
  hit(name) { this.log.push(name); }
  tick() { this.now++; }
  isContextLost() { this.hit('isContextLost'); return this.lost; }
  getExtension(n) { this.hit('getExtension'); return n === 'EXT_disjoint_timer_query_webgl2' && this.ext ? EXT : null; }
  getQuery(t, p) { this.hit('getQuery'); assert.deepEqual([t, p], [EXT.TIME_ELAPSED_EXT, EXT.QUERY_COUNTER_BITS_EXT]); return this.bits; }
  getParameter(p) { this.hit('getParameter'); assert.equal(p, EXT.GPU_DISJOINT_EXT); const d = this.disjoint; this.disjoint = false; return d; }
  use(q) { assert.ok(!this.lost, 'a call on a lost context'); assert.ok(this.alive.has(q), 'a deleted query'); }
  createQuery() { this.hit('createQuery'); assert.ok(!this.lost); const q = { state: 'new' }; this.alive.add(q); this.most = Math.max(this.most, this.alive.size); return q; }
  deleteQuery(q) { this.hit('deleteQuery'); this.use(q); this.alive.delete(q); }
  beginQuery(t, q) { this.hit('beginQuery'); this.use(q); assert.equal(t, EXT.TIME_ELAPSED_EXT); assert.equal(this.active, null, 'one TIME_ELAPSED query at a time'); assert.ok(q.state !== 'ended' || this.now >= q.at, 'its result is still under way'); q.state = 'active'; this.active = q; }
  endQuery(t) { this.hit('endQuery'); assert.equal(t, EXT.TIME_ELAPSED_EXT); assert.ok(this.active, 'no query runs'); Object.assign(this.active, { state: 'ended', at: this.now + this.late, ns: this.ns }); this.active = null; }
  getQueryParameter(q, p) {
    this.hit(p === this.QUERY_RESULT ? 'result' : 'available'); this.use(q); assert.equal(q.state, 'ended');
    const ready = this.now >= q.at; if (p === this.QUERY_RESULT_AVAILABLE) return ready;
    assert.equal(p, this.QUERY_RESULT); assert.ok(ready, 'reading a result that is not there waits for the GPU'); q.state = 'read'; return q.ns;
  }
}
// a frame as the page draws it: the tables of the sky, then the picture with the dome and the clouds inside it, each taking its
// own GPU time (the sky 1.5 ms + 0.5 ms in two places); draws: [label, ns] in the order drawn
const DRAWS = [['sky', 15e5], ['sky', 5e5], ['clouds', 5e5]];
function drawn(gl, m, draws = DRAWS) {
  m.frame(); gl.tick();
  const timed = m.label;
  m.begin('frame'); for (const [p, ns] of draws) { gl.ns = ns; m.begin(p); m.end(p); } gl.ns = 9e6; m.end('frame'); m.close();
  return timed;
}
const rig = (o) => { const gl = new StubGL(o), got = [], m = new GpuMeter(gl, (label, ms) => got.push([label, ms])); return { gl, got, m }; };
test('GpuMeter: one label a frame in turn, one query at a time, the two draws of the sky added up, results some frames later in milliseconds', () => {
  const { gl, got, m } = rig(); m.start(); assert.ok(m.supported);
  assert.deepEqual(METER_LABELS, ['frame', 'sky', 'clouds']);
  assert.deepEqual(Array.from({ length: 7 }, () => drawn(gl, m)), ['frame', 'sky', 'clouds', 'frame', 'sky', 'clouds', 'frame']);
  assert.equal(gl.log.filter((c) => c === 'beginQuery').length, 9, 'one query a frame, two in the two frames of the sky'); assert.equal(gl.active, null);
  for (let i = 0; i < 293; i++) drawn(gl, m);
  assert.deepEqual(got.slice(0, 4), [['frame', 9], ['sky', 2], ['clouds', 0.5], ['frame', 9]], 'one result for the sky, its tables and its dome');
  assert.ok(got.length >= 296 && got.length < 300, `${got.length} results of 300 frames`); assert.ok(gl.most <= 5, `queries are used again: ${gl.most} made`);
});
test('GpuMeter: the sum of a part waits for its last draw, and a sum that lacks one is no result', () => {
  // the tables' result is there three frames before the dome's
  const { gl, got, m } = rig({ late: 1 }); m.start(); m.frame(); gl.tick(); m.close(); m.frame(); assert.equal(m.label, 'sky');
  m.begin('sky'); gl.ns = 15e5; m.end('sky'); gl.late = 4; m.begin('sky'); gl.ns = 5e5; m.end('sky'); m.close(); gl.late = 1;
  for (let i = 0; i < 3; i++) { gl.tick(); m.frame(); m.close(); assert.deepEqual(got, [], 'the first query alone'); }
  gl.tick(); m.frame(); assert.deepEqual(got, [['sky', 2]]);
  // one query object left when the turn of the sky comes: the tables would be timed and the dome not
  const p = rig({ late: 1e9 }); p.m.start(); p.m.pending = Array.from({ length: GPU_POOL - 1 }, () => { const q = p.gl.createQuery(); q.state = 'ended'; q.at = 1e9; return { q, sum: { label: null, n: 1, ms: 0 } }; });
  p.m.turn = 0; assert.equal(drawn(p.gl, p.m), 'sky'); assert.equal(p.gl.most, GPU_POOL); assert.equal(p.gl.log.filter((c) => c === 'beginQuery').length, 1);
  for (const w of p.m.pending) w.q.at = 0; p.m.frame(); assert.deepEqual([p.got, p.m.pending.length], [[], 0]);
});
test('GpuMeter: what is drawn between two frames (the PNG button) is not timed', () => {
  const { gl, m } = rig(); m.start(); for (let i = 0; i < 4; i++) drawn(gl, m);
  for (let i = 0; i < 3; i++) { drawn(gl, m, []); const n = gl.log.length; for (const l of METER_LABELS) { m.begin(l); m.end(l); } assert.equal(gl.log.length, n, METER_LABELS[i]); }
});
test('GpuMeter: late results are never waited for, and the pool has a cap', () => {
  const { gl, got, m } = rig({ late: 1e9 }); m.start();
  for (let i = 0; i < 100; i++) drawn(gl, m);   // the stand-in throws if a result is read before it is there
  assert.equal(got.length, 0); assert.equal(gl.most, GPU_POOL); assert.equal(gl.log.filter((c) => c === 'beginQuery').length, GPU_POOL, 'no new query while the pool is out');
  // one check a frame, not one per query waiting
  const n = gl.log.length; m.frame(); assert.ok(gl.log.slice(n).filter((c) => c === 'available').length === 1);
  for (const p of m.pending) p.q.at = 0;
  drawn(gl, m); assert.deepEqual(got.map(([l]) => l), Array.from({ length: GPU_POOL / 4 }, () => METER_LABELS).flat(), 'all that is there is read');   // four queries a turn: frame, sky twice, clouds
  for (let i = 0; i < 5; i++) drawn(gl, m); assert.equal(gl.most, GPU_POOL);
});
test('GpuMeter: a mark from the driver (GPU_DISJOINT) drops everything under way, one from before the start nothing', () => {
  const { gl, got, m } = rig(); gl.disjoint = true; m.start(); assert.equal(gl.disjoint, false, 'the old mark is read away');
  for (let i = 0; i < 6; i++) drawn(gl, m); const n = got.length; assert.ok(n >= 3);
  gl.disjoint = true; const under = m.pending.length; assert.ok(under >= 2); m.frame();
  assert.equal(got.length, n, 'no result of a query the mark covers'); assert.equal(m.pending.length, 0); assert.equal(gl.alive.size, m.free.length, 'their queries are deleted');
  for (let i = 0; i < 6; i++) drawn(gl, m); assert.ok(got.length > n, 'and it goes on');
});
test('GpuMeter: a lost context, and the extension asked for again when it is back', () => {
  const { gl, got, m } = rig(); m.start(); for (let i = 0; i < 6; i++) drawn(gl, m);
  const lose = () => { gl.lost = true; gl.alive.clear(); gl.active = null; }, asked = () => gl.log.filter((c) => c === 'getExtension').length;
  lose(); for (let i = 0; i < 5; i++) drawn(gl, m); assert.deepEqual([m.supported, m.pending.length, m.free.length], [false, 0, 0], 'the queries died with it');
  const n = got.length; assert.equal(asked(), 1); gl.lost = false; for (let i = 0; i < 6; i++) drawn(gl, m);
  assert.equal(asked(), 2, 'once, not every frame'); assert.ok(m.supported && got.length > n);
  // lost in the middle of a frame, then switched off, or switched on while it is lost
  m.frame(); m.begin(m.label); lose(); m.stop(); gl.lost = true; m.start(); assert.ok(!m.supported); gl.lost = false; const k = got.length; for (let i = 0; i < 6; i++) drawn(gl, m); assert.ok(got.length > k);
});
test('GpuMeter: a context lost and back between two frames (a hidden tab draws none) starts clean too', () => {
  const { gl, got, m } = rig(); m.start(); for (let i = 0; i < 6; i++) drawn(gl, m); assert.ok(m.pending.length > 0);
  // the page's lost event comes while no frame runs; when the next frame looks, the context is there again and the old queries are dead
  gl.lost = true; gl.alive.clear(); gl.log.length = 0; m.lose(); gl.lost = false; assert.deepEqual(gl.log, [], 'no call to the lost context');
  const n = got.length; for (let i = 0; i < 30; i++) drawn(gl, m);   // the stand-in throws on a dead query
  assert.equal(gl.log.filter((c) => c === 'getExtension').length, 1); assert.ok(got.length >= n + 26 && gl.most <= 5, `${got.length - n} results of 30 frames`);
  m.stop(); gl.log.length = 0; m.lose(); for (let i = 0; i < 5; i++) drawn(gl, m); assert.deepEqual(gl.log, [], 'and off it stays off');
});
test('GpuMeter: off means no call to WebGL at all, and stopping leaves no query behind', () => {
  const { gl, got, m } = rig(); for (let i = 0; i < 10; i++) drawn(gl, m); m.drop(); m.stop(); assert.deepEqual(gl.log, [], 'never started');
  m.start(); for (let i = 0; i < 4; i++) drawn(gl, m); m.stop(); assert.equal(gl.alive.size, 0);
  m.start(); m.frame(); m.begin('frame'); assert.ok(gl.active); m.stop(); assert.deepEqual([gl.active, gl.alive.size], [null, 0], 'in the middle of a query');
  gl.log.length = 0; const n = got.length; for (let i = 0; i < 10; i++) drawn(gl, m); assert.deepEqual([gl.log, got.length], [[], n]);
});
test('GpuMeter: without the extension, or with a counter of no bits, it only says so', () => {
  for (const o of [{ ext: false }, { bits: 0 }]) {
    const { gl, got, m } = rig(o); m.start(); for (let i = 0; i < 10; i++) drawn(gl, m); assert.equal(m.supported, false);
    assert.deepEqual([got.length, gl.most], [0, 0]); assert.ok(gl.log.slice(3).every((c) => c === 'isContextLost'), 'and asks for it once'); m.stop();
  }
});
test('GpuMeter: a part not drawn leaves its frame without a query, a new scene drops what is under way', () => {
  const { gl, got, m } = rig(); m.start();
  for (let i = 0; i < 9; i++) drawn(gl, m, [['sky', 5e5]]);
  assert.ok(got.length >= 4 && got.every(([l, ms]) => l !== 'clouds' && ms === { frame: 9, sky: 0.5 }[l])); assert.equal(gl.log.filter((c) => c === 'beginQuery').length, 6);
  m.end('sky'); m.end('frame');   // an end without its begin is ignored
  const n = got.length, under = m.pending.length; assert.ok(under > 0); m.drop(); gl.tick(); gl.tick(); gl.tick(); m.frame(); assert.equal(got.length, n, 'of the scene before'); assert.equal(m.pending.length, 0);
  for (let i = 0; i < 6; i++) drawn(gl, m); assert.ok(got.length > n);
});

// ── The words ──
const DESK = { level: 'medium', w: 1920, h: 1080, pr: 1.25 };
function setOf({ frame = 16.7, script = 3, gpu = 8, sky = 1.2, clouds = 0.7, n = 600 } = {}) {
  const s = new MeterSet(3000); const fill = (st, v) => { if (v != null) for (let i = 0; i < n; i++) st.push(v); };
  fill(s.frame, frame); fill(s.script, script); fill(s.gpu.get('frame'), gpu); fill(s.gpu.get('sky'), sky); fill(s.gpu.get('clouds'), clouds); return s;
}
const AT = { place: 'สำรวจ · ภาพรวมสนาม', gpuName: 'ANGLE (Test GPU)', seconds: 10.02 };
const cell = (f, k) => meterCells(f).find((c) => c.k === k);
test('the figures: fps from the mean frame, the weather time is sky plus clouds against the budget of the level', () => {
  assert.deepEqual(METER_PARTS, { sky: 'ท้องฟ้า', clouds: 'เมฆ' });
  const f = meterFigures(setOf(), DESK, true); assert.equal(f.fps, 60); assert.equal(f.slow, false, '16.7 ms is 60 fps'); near(f.weather, 1.9, 1e-12, 'weather'); assert.equal(f.budget, 3);
  for (const k of LEVELS) assert.equal(meterFigures(setOf(), { ...DESK, level: k }, true).budget, QUALITY[k].budgetMs);
  assert.deepEqual([16.6, 16.8, 17.4, 17.6, 33.3, 8.3].map((ms) => meterFigures(setOf({ frame: ms }), DESK, true).slow), [false, false, false, true, true, false], 'a 60 Hz screen is not slow');
  // a 60 Hz screen: a frame that misses its slot takes two. 132 frames of one refresh and 114 of two are 246 frames in
  // 6 s, 41 a second, while the median frame still has 16.7 ms; one slow frame in 30 is 58, not slow
  const missed = (one, two) => { const m = new MeterSet(3000); for (let i = 0; i < one + two; i++) m.frame.push((i < one ? 1000 : 2000) / 60); return meterFigures(m, DESK, true); };
  const half = missed(132, 114); assert.equal(half.fps, 41); assert.equal(half.slow, true); near(half.frame.med, 16.7, 0.05, 'median'); near(half.frame.p95, 33.3, 0.05, 'p95');
  assert.deepEqual([missed(145, 5).fps, missed(145, 5).slow], [58, false]); assert.deepEqual([missed(135, 15).fps, missed(135, 15).slow], [55, true]);
  const none = meterFigures(new MeterSet(), DESK, true); assert.deepEqual([none.fps, none.slow, none.weather, none.frame], [null, false, null, null]);
  assert.equal(meterFigures(setOf(), DESK, false).weather, null, 'no GPU time is not 0 ms');
});
test('the overlay cells: every number asked for, a warning over the budget or under 60 fps, no GPU figure without the timer', () => {
  const text = (f) => meterCells(f).map((c) => [c.label, c.text, c.unit].filter(Boolean).join(' ')).join(' | ');
  assert.equal(text(meterFigures(setOf(), DESK, true)), 'ระดับ กลาง | 60 fps | 16.7 ms p95 16.7 | สคริปต์ 3.0 | GPU 8.0 | ท้องฟ้า+เมฆ 1.9 งบ ~3 ms | 1920×1080');
  assert.equal(text(meterFigures(setOf(), { ...DESK, level: 'low' }, false)), 'ระดับ ต่ำ | 60 fps | 16.7 ms p95 16.7 | สคริปต์ 3.0 | GPU ไม่มีข้อมูล | 1920×1080');
  const slow = meterFigures(setOf({ frame: 40, sky: 4 }), DESK, true); assert.deepEqual([cell(slow, 'fps').state, cell(slow, 'weather').state], ['bad', 'bad']);
  const good = meterFigures(setOf(), DESK, true); assert.deepEqual([cell(good, 'fps').state, cell(good, 'weather').state], ['', '']);
  assert.equal(text(meterFigures(new MeterSet(), DESK, true)), 'ระดับ กลาง | — fps | — ms p95 — | สคริปต์ — | GPU — | ท้องฟ้า+เมฆ — งบ ~3 ms | 1920×1080', 'before the first frame');
});
test('the report: Thai plain text, the verdict first, units on every time, no word left unexplained', () => {
  assert.equal(meterReport(meterFigures(setOf(), DESK, true), AT), [
    'รายงานความลื่น Airfield Lab ดอนเมือง',
    'ผล: ภาพลื่น เฉลี่ย 60 fps',
    'ผล: ท้องฟ้าและเมฆอยู่ในงบเวลา GPU (ใช้ 1.9 ms จากงบ 3 ms ซึ่งเป็นค่าประมาณ)',
    'ระดับคุณภาพ: กลาง',
    'ขนาดภาพ: 1920×1080 พิกเซล (pixel ratio 1.25 คือละเอียด 1.25 เท่าของขนาดบนหน้าเว็บ)',
    'การ์ดจอ (GPU): ANGLE (Test GPU)',
    'มุมมอง: สำรวจ · ภาพรวมสนาม',
    'ช่วงที่วัด: 10.0 วินาที · 600 เฟรม',
    'เวลาต่อเฟรม: ค่ากลาง 16.7 ms · 95% ของเฟรมไม่เกิน 16.7 ms · เฉลี่ย 16.7 ms (60 fps)',
    'เวลาสคริปต์ต่อเฟรม (ส่วนที่ CPU คำนวณ): ค่ากลาง 3.0 ms · 95% ของเฟรมไม่เกิน 3.0 ms',
    'เวลา GPU ทั้งเฟรม: ค่ากลาง 8.0 ms · 95% ของเฟรมไม่เกิน 8.0 ms',
    'เวลา GPU ท้องฟ้า: ค่ากลาง 1.2 ms · 95% ของเฟรมไม่เกิน 1.2 ms',
    'เวลา GPU เมฆ: ค่ากลาง 0.7 ms · 95% ของเฟรมไม่เกิน 0.7 ms',
  ].join('\n'));
});
test('the report: over the budget, slow, on the lowest level, no GPU time, nothing measured', () => {
  const rep = (o, where = DESK, gpuOk = true, at = AT) => meterReport(meterFigures(setOf(o), where, gpuOk), at);
  assert.match(rep({ sky: 2.5, clouds: 0.6 }), /ผล: ท้องฟ้าและเมฆเกินงบเวลา GPU \(ใช้ 3\.1 ms จากงบ 3 ms ซึ่งเป็นค่าประมาณ\) แต่ภาพยังลื่น ใช้ระดับนี้ต่อได้\n/); assert.match(rep({ sky: 2.4, clouds: 0.6 }), /อยู่ในงบเวลา GPU \(ใช้ 3\.0 ms[^\n]*ค่าประมาณ\)\n/, 'the budget itself is inside it');
  assert.match(rep({ frame: 40, sky: 4 }), /ลองลดระดับคุณภาพ[^\n]*\nผล: ท้องฟ้าและเมฆเกินงบ[^\n]*ค่าประมาณ\)\n/, 'over and slow: no leave to stay on this level');
  assert.match(rep({ frame: 33.3 }), /ผล: ช้ากว่า 60 fps \(เฉลี่ย 30 fps\) ลองลดระดับคุณภาพที่ "การแสดงผล" ในหน้าสำรวจสนามบิน\n/); assert.match(rep({ frame: 33.3 }), /เฉลี่ย 33\.3 ms \(30 fps\)\n/);
  // the advice names the tab and the heading the level buttons are under
  const html = read('src/template.html'), pane = html.slice(html.indexOf('id="paneExplore"'), html.indexOf('id="segQ"')); assert.match(html, /id="tabExplore"[^>]*>สำรวจสนามบิน</); assert.equal([...pane.matchAll(/<h2>([^<]+)<\/h2>/g)].at(-1)[1], 'การแสดงผล');
  assert.match(rep({ frame: 33.3 }, { ...DESK, level: 'low' }), /ผล: ช้ากว่า 60 fps \(เฉลี่ย 30 fps\) ทั้งที่อยู่ระดับต่ำสุดแล้ว\n/, 'no level under it to try');
  const none = rep({}, { ...DESK, level: 'low', pr: 1 }, false, { ...AT, gpuName: '' });
  assert.match(none, /ผล: เทียบกับงบเวลา GPU ไม่ได้ เพราะเบราว์เซอร์นี้ไม่บอกเวลา GPU/); assert.match(none, /ผล: ภาพลื่น เฉลี่ย 60 fps\n/); assert.match(none, /การ์ดจอ \(GPU\): เบราว์เซอร์ไม่บอกชื่อ\n/); assert.match(none, /pixel ratio 1 คือ/);
  assert.doesNotMatch(none, /เวลา GPU (ทั้งเฟรม|ท้องฟ้า|เมฆ)|อยู่ในงบ|เกินงบ/, 'no verdict without a measurement');
  assert.match(rep({ sky: null, clouds: null }), /ผล: เทียบกับงบเวลา GPU ไม่ได้ เพราะยังไม่ได้เวลา GPU ลองวัดใหม่\n[\s\S]*เวลา GPU เมฆ: วัดไม่ได้$/);
  // a device that cannot draw the sky of its level: the report says so beside the level, else nothing
  assert.match(rep({}, DESK, true, { ...AT, note: SKY_PLAIN }), /\nระดับคุณภาพ: กลาง \(เครื่องนี้แสดงท้องฟ้าได้แค่แบบง่าย\)\n/); assert.match(rep({}, DESK, true, { ...AT, note: '' }), /\nระดับคุณภาพ: กลาง\n/);
  const empty = meterReport(meterFigures(new MeterSet(), DESK, true), AT); assert.match(empty, /ผล: วัดความลื่นไม่ได้ แต่ละเฟรมใช้เวลานานกว่า 1 วินาที/); assert.match(empty, /· 0 เฟรม\nเวลาต่อเฟรม: วัดไม่ได้\n/);
  for (const r of [rep({}), none, empty, rep({ sky: null })]) assert.doesNotMatch(r, /NaN|undefined|null|Infinity|\[object|[<>]|\bp95\b/, r);
  // it names the parts that are timed, no more: rain and the rest of the weather come with the plan item that draws them
  for (const r of [rep({}), rep({ sky: 9 })]) assert.doesNotMatch(r, /สภาพอากาศ|ฝน|หมอก/);
});

// ── The low level on the real data ──
const S = new Function(`"use strict";\n${['10-atmo.js', '15-geo.js', '17-siting.js', '20-flight.js', '28-quality.js', '48-data.js'].map((f) => read('src/' + f)).join('\n')}
return { LAND, STATIONS, stationSites, mappedSite, siteBuildings, placeTrees, makeRng, decodeBuildings, thinCity, thinTrees, QUALITY };`)();
test('runwayGap: metres to the pavement, 0 on it', () => {
  for (const R of RUNWAYS) {
    const at = (s, t) => { const n = R.p0[0] + R.u[0] * s + R.r[0] * t, e = R.p0[1] + R.u[1] * s + R.r[1] * t; return runwayGap(e, n); };
    for (const [s, t] of [[0.01, 0], [R.len / 2, R.w / 2 - 0.01], [R.len / 2, 0.01 - R.w / 2], [R.len - 0.01, 0]]) assert.equal(at(s, t), 0, `${R.id}: on it`);
  }
  // off the end of the longer runway, and to its outer side: the other runway is further away
  const R = RUNWAYS[0], other = RUNWAYS[1], side = Math.sign((R.p0[0] - other.p0[0]) * R.r[0] + (R.p0[1] - other.p0[1]) * R.r[1]);
  const at = (s, t) => runwayGap(R.p0[1] + R.u[1] * s + R.r[1] * t, R.p0[0] + R.u[0] * s + R.r[0] * t);
  near(at(R.len / 2, side * (R.w / 2 + 1500)), 1500, 1e-6, 'abeam'); near(at(R.len / 2, side * (R.w / 2 + 3)), 3, 1e-6, 'beside it'); near(at(-30, side * (R.w / 2 + 40)), 50, 1e-6, 'off the corner: 30, 40, 50');
});
test('low on the real city: its buildings and trees are part of medium\'s, chosen without a random draw', () => {
  const af = JSON.parse(read('data/vtbd_af.json')), city = JSON.parse(read('data/city.json')), land = readGray(fs.readFileSync(new URL('data/land_in.png', ROOT)));
  const src = read('src/55-city.js'), VIADUCT = new Function('return ' + /\nconst VIADUCT = (\{[\s\S]*?\n\});/.exec(src)[1])(), raw = Buffer.from(city.bld, 'base64');
  // the steps of buildCity (test/siting.test.mjs holds the page to them): every level but high thins the same way first
  const site = S.mappedSite(af, land.data, S.LAND.in, Object.keys(VIADUCT).map((k) => [af[k], VIADUCT[k].w]), S.stationSites(af));
  const all = S.decodeBuildings(raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)), list = all.filter((b, i) => Math.hypot(b.e * 0.9, b.n * 0.55) < 2200 || i % 3 === 0);
  const { kept } = S.siteBuildings(site, list), was = JSON.stringify(kept.slice(0, 50));
  assert.equal(S.thinCity(kept, S.QUALITY.medium.city), kept, 'medium: the list itself'); assert.equal(S.thinCity(kept, S.QUALITY.high.city), kept);
  const low = S.thinCity(kept, S.QUALITY.low.city), have = new Set(kept);
  assert.deepEqual([kept.length, low.length], [54772, 16829], 'own pin'); assert.ok(low.every((b) => have.has(b))); assert.equal(JSON.stringify(kept.slice(0, 50)), was);
  // everything near the field stays, nothing far from it does, and between the two the city thins out instead of ending on a line
  const share = (a, b) => { const inBand = (l) => l.filter((x) => { const g = runwayGap(x.e, x.n); return g >= a && g < b; }).length; return inBand(low) / inBand(kept); };
  assert.equal(share(0, 1125), 1); assert.equal(share(1875.001, 1e9), 0); near(share(1125, 1312), 0.875, 0.04, 'the nearest quarter of the edge'); near(share(1313, 1500), 0.625, 0.05, 'the second'); near(share(1500, 1687), 0.375, 0.05, 'the third'); near(share(1688, 1875), 0.125, 0.04, 'the last');
  // trees: placeTrees knows only `high` and the rest, so low and medium place the same trees and leave the random stream alike
  const place = (q) => { const rnd = S.makeRng(7), t = S.placeTrees(land.data, S.LAND.in, q, rnd, site); return { t, next: [rnd(), rnd(), rnd()] }; }, A = place('medium'), B = place('low');
  assert.deepEqual(B, A); assert.deepEqual(place('balanced'), A);
  const half = S.thinTrees(A.t, S.QUALITY.low.trees); assert.deepEqual(S.thinTrees(A.t, 1), { broad: A.t.broad, palm: A.t.palm });
  for (const k of ['broad', 'palm']) { const s = new Set(A.t[k]); assert.ok(half[k].every((x) => s.has(x)), k); assert.equal(half[k].length, Math.floor(A.t[k].length / 2), k); }
});
test('thinCity and thinTrees draw no random number, and thinTrees spreads the share over the list', () => {
  assert.doesNotMatch(code('src/28-quality.js'), /\brnd\b|Math\.random|makeRng/);
  const t = { broad: Array.from({ length: 10 }, (_, i) => i), palm: [1, 2, 3], dropped: { ols: 1 } };
  assert.deepEqual(thinTrees(t, 0.5), { broad: [1, 3, 5, 7, 9], palm: [2] }); assert.deepEqual(thinTrees(t, 0), { broad: [], palm: [] });
  assert.equal(thinTrees({ broad: Array(1000).fill(0), palm: [] }, 0.3).broad.length, 300);
  assert.deepEqual(thinCity([], 1500), []);
});

// ── The page: the choice over a reload, and the screen's own pixel ratio ──
test('the choice of a level outlives the reload where the browser keeps nothing for the page', () => {
  const APP = code('src/90-app.js'), get = APP.match(/q: (qualityKey\(store\.get[^\n]*isTouch\)),/)[1], press = APP.match(/b\.onclick = \(\) => \{ (if \(b\.dataset\.q === app\.q\) return; [^\n]*) toast\(/)[1];
  const page = (kept) => {
    const box = {}, store = { get: (k, d) => (kept && k in box ? box[k] : d), set: (k, v) => { if (kept) box[k] = v; } }, location = { h: '', get hash() { return this.h; }, replace(v) { this.h = v; } };   // replace: no step more for the Back button
    const open = () => new Function('qualityKey', 'store', 'location', 'isTouch', `return ${get};`)(qualityKey, store, location, false);
    return { location, box, open, pick: (q) => new Function('b', 'app', 'store', 'location', press)({ dataset: { q } }, { q: open() }, store, location) };
  };
  for (const kept of [true, false]) { const p = page(kept); assert.equal(p.open(), 'high'); for (const q of LEVELS) { p.pick(q); assert.equal(p.open(), q, `${kept} ${q}`); } assert.equal(p.location.hash, kept ? '' : '#q=high', 'the address is used only then'); }
  const p = page(false); for (const h of ['#q=junk', '#q=', '#x', '#q=low&x', '#q=__proto__']) { p.location.h = h; assert.equal(p.open(), 'high', h); }
  const r = page(true); r.location.h = '#q=low'; assert.equal(r.open(), 'low'); r.box['afl-quality'] = 'medium'; assert.equal(r.open(), 'medium', 'a kept choice comes first');
});
test('the picture follows the pixel ratio of the screen: a zoom, a move to a sharper screen, never above the level\'s cap', () => {
  const APP = code('src/90-app.js'), body = APP.match(/function resize\(\) \{([\s\S]*?)\n  \}/)[1], each = APP.match(/\n    (if \(\(window\.devicePixelRatio[^\n]*resize\(\);)/)[1];
  assert.ok(APP.indexOf(each) > APP.indexOf('function drawFrame(now) {') && APP.indexOf(each) < APP.indexOf("meter.begin('frame')"), 'asked in every frame, before the picture is drawn');
  for (const k of LEVELS) {
    const window = { devicePixelRatio: 1 }, seen = [], hud = {}, renderer = { pr: 1, getPixelRatio() { return this.pr; }, setPixelRatio(v) { this.pr = v; seen.push(v); }, setSize() {} };
    const frame = new Function('window', 'viewport', 'renderer', 'camera', 'hud', 'Q', `let dpr = 1, W = 1, H = 1, ratio = 1; function resize() {${body}\n} resize(); return () => { ${each} };`)(window, { getBoundingClientRect: () => ({ width: 900.4, height: 500 }) }, renderer, { updateProjectionMatrix() {} }, hud, QUALITY[k]);
    const cap = QUALITY[k].pr; frame(); frame(); assert.deepEqual(seen, [], k);
    for (const d of [2, 2, 1.1, 3, 1]) { window.devicePixelRatio = d; frame(); assert.equal(renderer.pr, Math.min(d, cap), `${k} ${d}`); assert.equal(hud.width, 900 * Math.min(d, 2)); }
    assert.equal(seen.length, cap === 1 ? 0 : 4, `${k}: set only when it changes (${seen})`);
  }
});

// ── Where the page looks at the level ──
// Every line of the code (comments aside) that does, also one that takes Q apart or hands it on ('Q' in quotes is the
// group of a METAR, <kbd>Q</kbd> and Q/E the keys; the Q of 22-circuit.js is its own table of rules). None of them touches the runways, their markings, a light, the PAPI,
// the approach light stands, windsocks, taxiways, the terminal, the mapped buildings, viaducts, stations or the HUD. A
// plan item that adds a line adds it here, after checking the same.
test('nothing a trainee needs depends on the level: every use of it in the code', () => {
  const uses = fs.readdirSync(new URL('src/', ROOT)).filter((f) => f.endsWith('.js') && f !== '28-quality.js').sort()
    .flatMap((f) => code('src/' + f).split('\n').filter((l) => /\bquality\b|\bQUALITY|\bapp\.q\b|afl-quality/.test(l) || (f !== '22-circuit.js' && /\bQ\b(?!'|<\/kbd>|\/E)/.test(l))).map((l) => `${f} ${l.trim()}`));
  const known = [
    ['17-siting.js', /^function placeTrees\(cls, L, quality, rnd, site\) \{$/],
    ['17-siting.js', /^const step = quality === 'high' \? 13 : 17, rMax = quality === 'high' \? 4200 : 3000;$/],        // trees
    ['50-airfield.js', /^function buildAirfield\(scene, renderer, data, quality\) \{$/],
    ['50-airfield.js', /^const bake = QUALITY\[quality\]\.bake;$/],                                                   // sharpness of the grass and the city ground
    ['55-city.js', /^function buildCity\(scene, data, field, quality\) \{$/],
    ['55-city.js', /^if \(quality !== 'high'\) list = list\.filter\(/],                                                 // generated buildings
    ['55-city.js', /^list = thinCity\(list, QUALITY\[quality\]\.city\);$/],
    ['55-city.js', /^blds\.castShadow = quality === 'high';/], ['55-city.js', /^roofs\.count = hi; roofs\.castShadow = quality === 'high';/],
    ['55-city.js', /^const trees = placeTrees\(cls, LAND\.in, quality, rnd, site\);$/],
    ['55-city.js', /^const drawn = thinTrees\(trees, QUALITY\[quality\]\.trees\);$/],
    ['87-meter.js', /budget|level/],
    ['84-cockpit.js', /^const w = Math\.max\(64, Math\.round\(\(spec\.px \|\| 512\) \* QUALITY\[ac\.quality \|\| 'high'\]\.panel\)\), /],          // sharpness of the cockpit's live screens
    ['90-app.js', /^mode: 'explore', q: qualityKey\(store\.get\('afl-quality', null\) \?\? \/\^#q=\(\\w\+\)\$\/\.exec\(location\.hash\)\?\.\[1\], isTouch\),$/],
    ['90-app.js', /^const Q = QUALITY\[app\.q\];$/],
    ['90-app.js', /^const sky = new SkySystem\(renderer, scene, Q\), skyPlain = Q\.sky === 'lut' && !sky\.lut;$/],        // the sky and the colour of the haze, not the visibility
    ['90-app.js', /^ratio = window\.devicePixelRatio \|\| 1; const pr = Math\.min\(ratio, Q\.pr\); if \(pr !== renderer\.getPixelRatio\(\)\) renderer\.setPixelRatio\(pr\);$/],
    ['90-app.js', /^sky\.sun\.shadow\.mapSize\.set\(Q\.shadow, Q\.shadow\);$/],
    ['90-app.js', /^const field = buildAirfield\(scene, renderer, data, app\.q\);$/],
    ['90-app.js', /^const city = buildCity\(scene, data, field, app\.q\);$/],
    ['90-app.js', /^const floods = field\.masts\.slice\([^\n]*Q\.floods \/ 2\)\)\.slice\(0, Q\.floods\)\.map\(/],          // light on the apron, not the masts
    ['90-app.js', /^const ac3 = buildAircraft\(\); scene\.add\(ac3\.group\); ac3\.quality = app\.q;$/],                                  // for the screens above
    ['90-app.js', /^b\.setAttribute\('aria-pressed', String\(b\.dataset\.q === app\.q\)\);$/],
    ['90-app.js', /^b\.title = QUALITY\[b\.dataset\.q\]\.hint;$/],
    ['90-app.js', /^b\.onclick = \(\) => \{ if \(b\.dataset\.q === app\.q\) return; store\.set\('afl-quality', b\.dataset\.q\); if \(store\.get\('afl-quality', null\) !== b\.dataset\.q\) location\.replace\('#q=' \+ b\.dataset\.q\);/],
    ['90-app.js', /^\$\('#qHint'\)\.textContent = Q\.hint \+ \(skyPlain \? ` · แต่\$\{SKY_PLAIN\}` : ''\);$/],
    ['90-app.js', /^const cloudNow = \(rule = app\.cloudBase\) => cloudScene\(app\.wxs, \{ [^}]*features: QUALITY_BUILT\[app\.q\] \}\);$/],              // how many cloud layers are drawn: low the lowest (04-weather.md §7.6)
    ['90-app.js', /^const wxApi = \{ [^\n]*features: QUALITY_BUILT\[app\.q\], clouds: cloudNow,/],                              // and the words of the weather panel say which
    ['90-app.js', /^renderer, meshes: \{ sky: sky\.dome, clouds: sky\.clouds\.meshes \}, level: app\.q,/],
  ];
  const free = uses.filter((u) => !known.some(([f, re]) => u.startsWith(f + ' ') && re.test(u.slice(f.length + 1)))); assert.deepEqual(free, [], 'a use of the quality level this test does not know');
  for (const [f, re] of known) if (f !== '87-meter.js') assert.equal(uses.filter((u) => u.startsWith(f + ' ') && re.test(u.slice(f.length + 1))).length, 1, `${f}: ${re}`);
  // what the level table says is what is drawn: the city is thinned after the siting rules and before it is counted and
  // drawn, the thinned trees are the ones drawn and counted, and each land-use map has its own scale
  const CITY = code('src/55-city.js'), at = ['= siteBuildings(site, list));', 'list = thinCity(list, QUALITY[quality].city);', 'const n = list.length;', 'new THREE.InstancedMesh(box, mats.inst, n)'].map((t) => { assert.equal(CITY.split(t).length, 2, t); return CITY.indexOf(t); });
  assert.deepEqual([...at].sort((a, b) => a - b), at, 'the order in buildCity'); assert.match(CITY.slice(at[0], at[1]), /^= siteBuildings\(site, list\)\);\s*$/);
  assert.match(CITY, /for \(const \[geo, arr\] of \[\[geos\.broad, drawn\.broad\], \[geos\.palm, drawn\.palm\]\]\)/); assert.match(CITY, /out\.trees = drawn\.broad\.length \+ drawn\.palm\.length; out\.bldCount = n;/);
  const FIELD_JS = code('src/50-airfield.js'); assert.match(FIELD_JS, /const clI = classTexture\(data\.landIn\), clO = classTexture\(data\.landOut\);\s*const rtI = bakeLand\(renderer, clI, LAND\.in, bake\.inner\), rtO = bakeLand\(renderer, clO, LAND\.out, bake\.outer\);\s*out\.rebake = \(\) => \{ bakeLand\(renderer, clI, LAND\.in, bake\.inner, rtI\); bakeLand\(renderer, clO, LAND\.out, bake\.outer, rtO\); \};/, 'again at the same scale after a lost context'); assert.equal(FIELD_JS.split('bakeLand(').length, 6, 'its definition and these four');
  // SkySystem reads the sky and the size of its tables from the row, by their names in the table; both sizes exist
  const SKY = code('src/40-sky.js'), sizes = code('src/39-skylut.js').match(/const SKY_SIZES = \{ (\w+): \{[^}]*\}, (\w+): \{[^}]*\} \};/).slice(1);
  assert.match(SKY, /constructor\(renderer, scene, \{ sky = 'lut', skyLut = 'pc', clouds = 'layers' \} = \{\}\) \{/); assert.match(SKY, /this\.lut = sky === 'lut' && SkyLut\.works\(renderer\) \? new SkyLut\(renderer, skyLut\) : null;/);
  for (const k of LEVELS) assert.ok(QUALITY[k].sky === 'lut' ? sizes.includes(QUALITY[k].skyLut) : QUALITY[k].skyLut === null, k);
  // the airfield's lights and the HUD are built with no level at all
  for (const f of ['60-lights.js', '80-hud.js', '70-aircraft.js', '40-sky.js']) assert.ok(!uses.some((u) => u.startsWith(f)), f);
  // the lamps of the masts are drawn at every level: only the lights on the ground follow Q.floods, and the middle two are among the four
  const pick = (n, k) => Array.from({ length: n }, (_, i) => i).slice(Math.max(0, Math.floor(n / 2) - k / 2)).slice(0, k);
  assert.match(code('src/90-app.js'), /field\.masts\.slice\(Math\.max\(0, Math\.floor\(field\.masts\.length \/ 2\) - Q\.floods \/ 2\)\)\.slice\(0, Q\.floods\)/);
  for (const n of [4, 5, 8, 9, 20]) { assert.deepEqual(pick(n, 4), Array.from({ length: n }, (_, i) => i).slice(Math.max(0, Math.floor(n / 2) - 2)).slice(0, 4), 'as before'); assert.ok(pick(n, 2).every((i) => pick(n, 4).includes(i))); }
});

// ── The overlay on a stand-in for the DOM (innerHTML and the like are missing on purpose) ──
class El {
  constructor(tag = 'div') { Object.assign(this, { tag, className: '', dataset: {}, attrs: {}, kids: [], text: '', parent: null, on: {}, clientWidth: 900, cls: new Set() }); this.classList = { toggle: (c, v) => (v ? this.cls.add(c) : this.cls.delete(c)), contains: (c) => this.cls.has(c), add: (...c) => c.forEach((x) => this.cls.add(x)), remove: (...c) => c.forEach((x) => this.cls.delete(x)) }; }
  set textContent(t) { this.kids = []; this.text = String(t); }
  get textContent() { return this.text + this.kids.map((k) => k.textContent).join(' '); }
  append(...k) { for (const c of k) { assert.ok(c instanceof El, 'elements only'); c.remove(); c.parent = this; this.kids.push(c); } }
  replaceChildren(...k) { this.kids = []; this.text = ''; this.append(...k); }
  remove() { if (this.parent) this.parent.kids.splice(this.parent.kids.indexOf(this), 1); this.parent = null; }
  setAttribute(k, v) { this.attrs[k] = v; }
  addEventListener(k, f) { this.on[k] = f; }
  focus() { El.focused = this; }
  select() { this.selected = true; }
  all(f) { return this.kids.flatMap((k) => [...(f(k) ? [k] : []), ...k.all(f)]); }
}
const names = Object.keys(M), vals = Object.values(M);
// one page: a fake clock, a stand-in renderer and GPU, both check boxes; at(ms) draws a frame whose code runs for `script` ms.
// As in a browser, the frame's time stamp is a few ms older than the clock when its code starts (LATE).
const LATE = 5;
function page({ stored, gl = new StubGL(), clipboard = true, copy = true } = {}) {
  const P = { t: 0, view: 'overview', fly: false, toasts: [], saved: [], clip: null, store: new Map(stored == null ? [] : [['afl-meter', stored]]), gl, boxes: [new El('input'), new El('input')], viewport: new El(), canvas: Object.assign(new El('canvas'), { width: 1600, height: 900 }), scene: [16, 20000] }; El.focused = null;
  const document = Object.assign(new El(), { hidden: false, createElement: (t) => new El(t), execCommand: () => copy });
  const navigator = clipboard ? { clipboard: { writeText: async (t) => { if (clipboard === 'blocked') throw new Error('NotAllowedError'); P.clip = t; } } } : {};
  // what three.js gives every mesh: empty hooks on the prototype
  class Mesh { onBeforeRender() {} onAfterRender() {} } P.meshes = { sky: new Mesh(), clouds: [new Mesh(), new Mesh(), new Mesh()] };   // a mesh a cloud layer
  const getExt = gl.getExtension.bind(gl), getPar = gl.getParameter.bind(gl); gl.RENDERER = 0x1F01;
  gl.getExtension = (n) => (n === 'WEBGL_debug_renderer_info' ? { UNMASKED_RENDERER_WEBGL: 0x9246 } : getExt(n)); gl.getParameter = (p) => (p === 0x9246 ? 'Test GPU' : getPar(p));
  const mount = new Function('document', 'navigator', 'performance', ...names, `'use strict'; ${read('src/86-wxui.js')}\n${read('src/87-meter.js')}\nreturn mountMeter;`)(document, navigator, { now: () => P.t }, ...vals);
  P.m = mount(P.viewport, {
    renderer: { getContext: () => gl, domElement: P.canvas, getPixelRatio: () => 1.25 }, meshes: P.meshes, level: 'medium', boxes: P.boxes,
    store: { get: (k, d) => P.store.get(k) ?? d, set: (k, v) => { P.saved.push([k, v]); P.store.set(k, v); } }, key: () => [P.view, ...P.scene], place: () => `สำรวจ · ${P.view}`, flying: () => P.fly, toast: (t) => P.toasts.push(t),
  });
  P.at = (ms, script = 3) => {
    P.t += ms; const t0 = P.t, ns = gl.ns; P.m.frame(t0 - LATE); gl.tick(); P.m.begin('frame');
    gl.ns = ns / 2; P.m.begin('sky'); P.m.end('sky');   // half of the sky's time in its tables, half in the dome
    for (const k of ['sky', 'clouds']) { const list = [P.meshes[k]].flat(); gl.ns /= list.length; for (const m of list) { m.onBeforeRender(); m.onAfterRender(); } gl.ns = ns; }   // the cloud layers share one time
    P.m.end('frame'); P.t = t0 + script; P.m.done(); P.t = t0;
  };
  P.run = (n, ms = 16, script) => { for (let i = 0; i < n; i++) P.at(ms, script); };
  P.click = (on, i = 0) => { P.boxes[i].checked = on; P.boxes[i].onchange({ target: P.boxes[i] }); };
  P.bar = () => P.viewport.kids.find((e) => e.className === 'ov meter'); P.card = () => P.viewport.kids.find((e) => e.className === 'ov mrep'); P.go = () => P.bar().all((e) => e.tag === 'button')[0];
  P.cell = (k) => P.bar().all((e) => e.dataset.k === k)[0]?.textContent; P.text = () => P.card().all((e) => e.tag === 'textarea')[0]; P.btn = (t) => P.card().all((e) => e.tag === 'button' && e.textContent === t)[0];
  P.hide = (h) => { document.hidden = h; document.on.visibilitychange(); }; P.key = (key) => { let kept = false; document.on.keydown({ key, stopPropagation: () => { kept = true; } }); return kept; };
  P.lose = () => { gl.lost = true; gl.alive.clear(); gl.active = null; P.canvas.on.webglcontextlost(); }; P.restore = () => { gl.lost = false; P.canvas.on.webglcontextrestored(); };
  return P;
}
test('the overlay: off by default with no cost, on from either pane, kept per viewer, gone again without a trace', () => {
  const P = page(); assert.deepEqual(P.boxes.map((b) => b.checked), [false, false]); P.run(50);
  assert.deepEqual([P.gl.log, P.viewport.kids, P.saved], [[], [], []], 'off: no call to WebGL, nothing on the picture, nothing saved'); assert.ok(!Object.hasOwn(P.meshes.sky, 'onBeforeRender'));
  P.click(true, 1); assert.deepEqual(P.boxes.map((b) => b.checked), [true, true], 'one switch in two places'); assert.deepEqual(P.saved, [['afl-meter', '1']]); assert.ok(P.viewport.cls.has('metered'));
  P.run(200); assert.match(P.cell('level'), /กลาง/); assert.match(P.cell('frame'), /16\.0 ms/); assert.match(P.cell('script'), /3\.0/); assert.match(P.cell('gpu'), /1\.0/); assert.match(P.cell('weather'), /2\.0 งบ ~3 ms/); assert.equal(P.cell('size').trim(), '1600×900'); assert.match(P.cell('fps'), /6[23]/);
  P.gl.log.length = 0; for (const m of Object.values(P.meshes).flat()) { m.onBeforeRender(); m.onAfterRender(); } assert.deepEqual(P.gl.log, [], 'the PNG button draws between two frames: not timed');
  P.click(false); assert.deepEqual([P.viewport.kids.length, P.viewport.cls.has('metered'), P.boxes[1].checked, P.gl.alive.size], [0, false, false, 0]); assert.ok(!Object.hasOwn(P.meshes.sky, 'onBeforeRender') && P.meshes.clouds.every((m) => !Object.hasOwn(m, 'onAfterRender')), 'the hooks of three.js are back');
  P.gl.log.length = 0; P.run(20); assert.deepEqual(P.gl.log, []);
  assert.ok(page({ stored: '1' }).bar(), 'on again at the next visit'); for (const v of ['0', 'junk', '']) assert.ok(!page({ stored: v }).bar(), v); assert.deepEqual(page({ stored: '1' }).saved, [], 'loading saves nothing');
});
test('the overlay: a new view starts the figures again, a frame across a hidden tab does not count', () => {
  const P = page({ stored: '1' }); P.run(60, 50); assert.match(P.cell('frame'), /50\.0 ms/);
  P.view = 'runway'; P.run(60, 10); assert.match(P.cell('frame'), /10\.0 ms p95 10\.0/, 'nothing of the view before');
  P.view = 'tower'; P.run(3, 100); P.hide(true); P.t += 700; P.hide(false); P.run(8, 100); assert.match(P.cell('frame'), /100\.0 ms p95 100\.0/, 'the 700 ms the tab was hidden');
});
test('the overlay: two lines when the cells need them, then without the picture size; a digit less does not take it back', () => {
  const P = page({ stored: '1' }), has = (c) => P.viewport.cls.has(c), cells = P.bar().kids[0]; let lines = 1;   // the lines the cells take at this width
  Object.defineProperties(cells, { clientHeight: { get: () => Math.min(16 * lines, has('m2') ? 34 : 20) }, scrollHeight: { get: () => 16 * (lines - (lines > 2 && has('tight') ? 1 : 0)) } });
  const at = (n, w = P.viewport.clientWidth) => { lines = n; P.viewport.clientWidth = w; P.run(40); return [has('m2'), has('tight')]; };
  assert.deepEqual(at(1), [false, false]); assert.deepEqual(at(2), [true, false]); assert.deepEqual(at(1), [true, false], 'the buttons above it stay where they are'); assert.deepEqual(at(3), [true, true]);
  assert.deepEqual(at(1, 1200), [false, false], 'another width: from the start'); assert.deepEqual(at(3, 320), [true, true]);
});
test('the overlay: a lost WebGL context draws empty frames, which do not count, and all starts again when it is back', () => {
  const P = page({ stored: '1' }); P.run(60, 50); P.go().onclick(); P.run(100, 50); P.lose(); P.gl.log.length = 0; P.run(400, 16); assert.deepEqual(P.gl.log, [], 'nothing is asked of a dead context'); assert.equal(P.card(), undefined);
  P.restore(); P.run(100, 50); assert.match(P.toasts.at(-1), /เริ่มนับ 10 วินาทีใหม่/); assert.match(P.cell('frame'), /50\.0 ms p95 50\.0/, 'none of the empty 16 ms frames'); assert.match(P.cell('gpu'), /1\.0/);
  P.run(110, 50); assert.match(P.text().value, /ช่วงที่วัด: 10\.0 วินาที · 20\d เฟรม/); assert.match(P.text().value, /เวลา GPU ท้องฟ้า: ค่ากลาง 1\.0 ms/);
  // lost and back while the tab is hidden, so with no frame between (the stand-in throws on a query of the dead context)
  P.hide(true); P.lose(); P.restore(); P.t += 5000; P.hide(false); P.run(60, 20); assert.match(P.cell('frame'), /20\.0 ms p95 20\.0/); assert.match(P.cell('gpu'), /1\.0/);
  P.click(false); P.gl.log.length = 0; P.lose(); P.restore(); assert.deepEqual([P.gl.log, P.viewport.kids.length], [[], 0], 'nothing while it is off');
});
test('the measurement: 10 s of frames, then the report in a read-only box with the copy button', async () => {
  const P = page({ stored: '1' }); P.run(100, 40); assert.equal(P.go().textContent, 'วัด 10 วินาที'); P.go().onclick(); assert.equal(P.go().textContent, 'หยุดวัด · 10', 'what a press does now');
  P.run(400, 20); assert.match(P.go().textContent, /^หยุดวัด · [23]$/); assert.equal(P.card(), undefined); P.run(110, 20);
  const box = P.text(); assert.equal(box.readOnly, true); assert.match(box.value, /เวลาต่อเฟรม: ค่ากลาง 20\.0 ms · 95% ของเฟรมไม่เกิน 20\.0 ms · เฉลี่ย 20\.0 ms \(50 fps\)/, 'the frames before the press do not count'); assert.match(box.value, /ช่วงที่วัด: 10\.0 วินาที · 50\d เฟรม/); assert.match(box.value, /การ์ดจอ \(GPU\): Test GPU/); assert.match(box.value, /มุมมอง: สำรวจ · overview/); assert.match(box.value, /ช้ากว่า 60 fps \(เฉลี่ย 50 fps\) ลองลดระดับคุณภาพ/); assert.equal(El.focused, null, 'it opened by itself: the focus stays where it was'); assert.match(P.toasts.at(-1), /^วัดความลื่นเสร็จแล้ว$/, 'and the status line says so');
  assert.match(box.value, /เวลาสคริปต์ต่อเฟรม \([^)]*\): ค่ากลาง 3\.0 ms[^\n]*\nเวลา GPU ทั้งเฟรม: ค่ากลาง 1\.0 ms[^\n]*\nเวลา GPU ท้องฟ้า: ค่ากลาง 1\.0 ms[^\n]*\nเวลา GPU เมฆ: ค่ากลาง 1\.0 ms/);
  await P.btn('คัดลอก').onclick(); assert.equal(P.clip, box.value); assert.match(P.card().textContent, /คัดลอกแล้ว/);
  P.btn('ปิด').onclick(); assert.equal(P.card(), undefined); assert.equal(P.go().textContent, 'วัด 10 วินาที', 'ready for the next one');
  P.go().onclick(); P.go().onclick(); P.run(700, 20); assert.equal(P.card(), undefined, 'a second press stops it'); assert.equal(P.go().textContent, 'วัด 10 วินาที');
});
test('the measurement: switched off it is given up, and an open report goes with the overlay or with the next measurement', () => {
  const P = page({ stored: '1' }); P.at(16); P.go().onclick(); P.run(100); P.click(false); P.click(true); P.run(700); assert.equal(P.card(), undefined, 'it does not go on by itself'); assert.equal(P.go().textContent, 'วัด 10 วินาที');
  P.go().onclick(); P.run(640); assert.ok(P.card()); P.go().onclick(); assert.equal(P.card(), undefined, 'the old report'); P.run(640); assert.ok(P.card());
  P.click(false); assert.deepEqual(P.viewport.kids, [], 'nothing left on the picture');
  P.click(true); P.fly = true; P.go().onclick(); P.run(640); assert.equal(P.go().textContent, 'ดูรายงาน'); P.click(false); P.click(true); assert.equal(P.go().textContent, 'วัด 10 วินาที', 'a report not opened is gone too');
});
test('the measurement: a flight that starts under an open report puts it back behind the button', () => {
  const P = page({ stored: '1' }); P.at(16); P.go().onclick(); P.run(640); const text = P.text().value; P.view = 'setup'; P.run(5); assert.ok(P.card(), 'before the flight it stays');
  P.fly = true; P.run(1); assert.equal(P.card(), undefined); assert.equal(P.go().textContent, 'ดูรายงาน'); P.run(100); P.go().onclick(); assert.equal(P.text().value, text); P.run(100); assert.ok(P.card(), 'opened in the flight, it stays');
  P.btn('ปิด').onclick(); P.fly = false; P.run(5); P.fly = true; P.run(100); assert.equal(P.go().textContent, 'วัด 10 วินาที', 'a report that was closed does not come back');
});
test('the measurement: where the clipboard is blocked the text is selected and the page says what to press', async () => {
  for (const clipboard of ['blocked', false]) for (const copy of [true, false]) {
    const P = page({ stored: '1', clipboard, copy }); P.at(16); P.go().onclick(); P.run(640); await P.btn('คัดลอก').onclick();
    assert.equal(P.clip, null); assert.ok(P.text().selected); assert.equal(El.focused, copy ? P.btn('คัดลอก') : P.text(), copy ? 'copied: out of the text box, whose keys do not fly' : 'to be copied by hand'); assert.match(P.card().textContent, copy ? /คัดลอกแล้ว/ : /คัดลอกให้ไม่ได้.*Ctrl\+C/);
  }
});
test('the measurement: a change of view, time or weather starts it again, a hidden tab ends it with a word, and in a flight the report waits for a press', () => {
  const P = page({ stored: '1' }); P.at(16); P.go().onclick(); P.run(500, 16); P.view = 'runway'; P.run(500, 16); assert.equal(P.card(), undefined); assert.match(P.toasts[0], /เริ่มนับ 10 วินาทีใหม่/); P.run(140, 16); assert.match(P.text().value, /มุมมอง: สำรวจ · runway/); assert.match(P.text().value, /ช่วงที่วัด: 10\.0 วินาที/);
  P.btn('ปิด').onclick(); P.go().onclick(); P.run(400); P.scene[1] = 500; P.run(500); assert.equal(P.card(), undefined, 'another visibility'); assert.equal(P.toasts.at(-1), 'ภาพเปลี่ยนระหว่างวัด เริ่มนับ 10 วินาทีใหม่'); P.run(140); assert.match(P.text().value, /ช่วงที่วัด: 10\.0 วินาที/);
  P.btn('ปิด').onclick(); P.go().onclick(); P.run(100); let said = P.toasts.length; P.hide(true); assert.equal(P.toasts.length, said, 'nobody sees it yet'); P.hide(false); assert.equal(P.toasts.at(-1), 'หยุดวัดแล้วเพราะออกจากหน้านี้ กดวัดใหม่ได้'); P.run(700); assert.equal(P.card(), undefined); assert.equal(P.go().textContent, 'วัด 10 วินาที');
  said = P.toasts.length; P.hide(true); P.hide(false); assert.equal(P.toasts.length, said, 'nothing was measured: no word');
  P.fly = true; P.go().onclick(); P.run(640); assert.equal(P.card(), undefined, 'nothing opens over the picture while flying'); assert.match(P.toasts.at(-1), /ดูรายงาน/); assert.equal(P.go().textContent, 'ดูรายงาน'); P.go().onclick(); assert.match(P.text().value, /รายงานความลื่น/); assert.equal(El.focused, P.btn('คัดลอก'));
  P.key('a'); assert.ok(P.card()); assert.ok(P.key('Escape'), 'this Escape is the report\'s: full screen stays'); assert.equal(P.card(), undefined); assert.ok(!P.key('Escape'), 'the next one is the page\'s');
  P.fly = false; P.go().onclick(); P.run(640); assert.ok(P.card()); P.key('Escape'); assert.equal(P.card(), undefined, 'also when it opened by itself and the focus is elsewhere');
  // a machine so slow that every frame takes over a second still gets an answer
  const Q = page({ stored: '1' }); Q.at(16); Q.go().onclick(); Q.run(40, 1500); assert.match(Q.text().value, /แต่ละเฟรมใช้เวลานานกว่า 1 วินาที/);
});
test('the measurement: GPU results still under way from before the press or from the view before do not count', () => {
  // 900 ms a frame: four results a label in 10 s, so p95 is the largest of them
  const P = page({ stored: '1' }), p95 = () => [...P.text().value.matchAll(/^เวลา GPU [^\n]*ไม่เกิน (\S+) ms/gm)].map((m) => m[1]);
  P.gl.ns = 77e6; P.run(6, 900); P.go().onclick(); P.gl.ns = 1e6; P.run(12, 900); assert.deepEqual(p95(), ['1.0', '1.0', '1.0'], 'before the press'); P.btn('ปิด').onclick();
  P.go().onclick(); P.gl.ns = 77e6; P.run(6, 900); P.view = 'runway'; P.gl.ns = 1e6; P.run(14, 900); assert.deepEqual(p95(), ['1.0', '1.0', '1.0'], 'the view before');
});
test('the overlay without GPU times: the frame and script times stay, the report says why', () => {
  const P = page({ stored: '1', gl: new StubGL({ ext: false }) }); P.run(60); assert.match(P.cell('gpu'), /ไม่มีข้อมูล/); assert.equal(P.cell('weather'), undefined); assert.match(P.cell('script'), /3\.0/);
  P.go().onclick(); P.run(640); assert.match(P.text().value, /เบราว์เซอร์นี้ไม่บอกเวลา GPU/); assert.match(P.text().value, /เวลาสคริปต์ต่อเฟรม \([^)]*\): ค่ากลาง 3\.0 ms/);
});

// ── The page ──
test('the page wiring: three level buttons with their hint, the meter around the whole frame, two check boxes, text only', () => {
  const APP = code('src/90-app.js'), METER = code('src/87-meter.js'), html = read('src/template.html'), PURE = code('src/28-quality.js');
  const seg = html.match(/<div class="seg" id="segQ">([\s\S]*?)<\/div>/)[1]; assert.deepEqual([...seg.matchAll(/<button type="button" data-q="(\w+)">([^<]*)<\/button>/g)].map((m) => [m[1], m[2]]), LEVELS.map((k) => [k, QUALITY[k].name]));
  assert.ok(html.indexOf('id="segQ"') < html.indexOf('<p class="hint" id="qHint"></p>'), 'the hint line under the buttons');
  assert.doesNotMatch(APP + html, /balanced/, 'the old name lives in qualityKey only'); assert.doesNotMatch(APP, /const QUALITY\b/);
  // both panes have the switch, in the training pane outside the parts for setup, flight and result, so it is there in all three
  for (const id of ['chkMeter', 'chkMeterT']) { assert.equal(html.split(`id="${id}"`).length, 2, id); assert.match(html, new RegExp(`<label class="toggle"><input type="checkbox" id="${id}">แสดงตัววัดความลื่น \\(แถบล่างสุดของภาพ\\)</label>\\s*<p class="hint">[^<]*p95 คือ[^<]*งบเวลา GPU เป็นค่าประมาณ</p>`), 'where the numbers are (the picture is far above on a phone) and what they mean'); }
  const train = html.slice(html.indexOf('id="paneTrain"')), before = train.slice(0, train.indexOf('id="chkMeterT"')).replace(/<!--[\s\S]*?-->/g, '');
  assert.ok(html.indexOf('id="chkMeter"') < html.indexOf('id="paneTrain"')); assert.equal(before.slice(before.indexOf('>') + 1).split(/<div\b/).length, before.slice(before.indexOf('>') + 1).split('</div>').length, 'not inside a part of the pane');
  assert.match(APP, /const meter = mountMeter\(viewport, \{\s*renderer, meshes: \{ sky: sky\.dome, clouds: sky\.clouds\.meshes \}, level: app\.q, note: skyPlain \? SKY_PLAIN : '', boxes: \[\$\('#chkMeter'\), \$\('#chkMeterT'\)\], store, toast,/);
  // the figures start again with the mode, the view, the state of the training, its camera and the size of the picture
  // and with what the report states of the scene and what the sky and the clouds cost: time, visibility, cloud, weather
  const key = new Function('app', 'canvas', `return (${APP.match(/\n\s*key: (\(\) => \[[^\n]*\]),\n/)[1]})();`), wxs = {};
  const scene = (o = {}, t = {}, c = {}) => key({ mode: 'train', view: 'overview', trainCam: 'chase', date: new Date(1e12), visIdx: 5, cloudIdx: 1, cloudBase: 'metar', wxs, flight: wxs, looks: 0, ...o, train: { state: 'fly', warp: 1, ...t } }, { width: 800, height: 600, ...c });
  const same = (a, b) => a.length === b.length && a.every((v, i) => v === b[i]); assert.ok(same(scene(), scene()), 'the same scene');
  for (const c of [[{ mode: 'explore' }], [{ view: 'runway' }], [{ trainCam: 'cockpit' }], [{ date: new Date(1e12 + 6e4) }], [{ visIdx: 0 }], [{ cloudIdx: 3 }], [{ cloudBase: 'lcl' }], [{ wxs: {} }], [{ wxs: null }], [{ flight: {} }], [{ looks: 1 }], [{}, { state: 'result' }], [{}, { warp: 0 }], [{}, {}, { width: 801 }], [{}, {}, { height: 601 }]]) assert.ok(!same(scene(), scene(...c)), JSON.stringify(c));
  assert.match(APP, /flying: \(\) => app\.mode === 'train' && app\.train\.state === 'fly',/);
  // the flight keys work with the focus in the report's read-only text, not in a box one types in
  const typing = new Function('tg', `return !!(${APP.match(/const tg = e\.target;\s*if \((.*)\) return;/)[1]});`), box = (tagName, o = {}) => typing({ tagName, ...o });
  assert.deepEqual([box('TEXTAREA', { readOnly: true }), box('BUTTON'), box('BODY'), box('INPUT', { type: 'checkbox', readOnly: false }), box('TEXTAREA', { readOnly: false }), box('SELECT'), box('INPUT', { type: 'range', readOnly: false })], [false, false, false, false, true, true, true]);
  // under the other overlays, so its button's larger touch area takes no tap meant for a camera button; its messages are read out
  const z = (sel) => +html.match(new RegExp(`\\n\\${sel} \\{[^}]*z-index: (\\d+);`))[1]; assert.ok(z('.meter') < z('.ov')); assert.ok(html.indexOf('\n.ov {') < html.indexOf('\n.meter {'), 'and the later rule wins'); assert.match(html, /id="toast" role="status"/);
  const frame = APP.slice(APP.indexOf('  function frame(now) {'), APP.indexOf('\n  requestAnimationFrame(frame);\n  window.__app'));
  // only the frames that are drawn: on a phone the picture may be scrolled out of sight, and the figures start again when it comes back
  assert.match(frame, /\n {2}function drawFrame\(now\) \{\n\s*const draw = seen \|\| firstFrame; if \(draw\) meter\.frame\(now\);\n/, 'first thing in the frame'); assert.match(frame, /if \(draw\) meter\.done\(\);\n {2}\}$/, 'last thing');
  assert.match(APP, /new IntersectionObserver\(\(l\) => \{ const was = seen; seen = l\[l\.length - 1\]\.isIntersecting; if \(seen && !was\) app\.looks\+\+; \}\)\.observe\(viewport\);/);
  assert.equal(frame.split('renderer.render(').length, 2, 'one render a frame'); assert.equal(frame.split('updateLuts(').length, 2);
  // the tables of the sky count for the sky and, with the picture, for the whole frame; the camera does not move after them
  assert.match(frame, /if \(draw\) \{\s*meter\.begin\('frame'\);\s*meter\.begin\('sky'\); sky\.updateLuts\(camera\); meter\.end\('sky'\);\s*meter\.begin\('clouds'\); sky\.clouds\.draw\(camera\); meter\.end\('clouds'\);\s*renderer\.render\(scene, camera\); meter\.end\('frame'\);\s*\}/);
  assert.doesNotMatch(METER, /innerHTML|outerHTML|insertAdjacentHTML|document\.write|createContextualFragment|\beval\b/); assert.doesNotMatch(METER + PURE, /fetch\(|XMLHttpRequest|sendBeacon|WebSocket|EventSource|new Image/, 'nothing is sent anywhere');
  assert.doesNotMatch(PURE, /\bdocument\b|\bwindow\b|\bTHREE\b|localStorage/, 'pure');
  // the later plan items name their part once: METER_PARTS and a mesh with the same key
  assert.deepEqual(METER_LABELS, ['frame', ...Object.keys(METER_PARTS)]);
});
// ── The HUD above the bar ──
test('the HUD: the localizer scale stays above the camera buttons, which the meter moves up, and where it was when there is room', () => {
  const src = ['10-atmo.js', '15-geo.js', '18-keys.js', '19-eval.js', '19-weather.js', '20-flight.js', '23-levers.js', '80-hud.js', '87-flow.js'].map((f) => read('src/' + f)).join('\n');
  // nothing of the outside world is in view of this camera, so only the instruments are drawn; ctx keeps the circles
  class Vector3 { set() { return this; } copy() { return this; } addScaledVector() { return this; } normalize() { return this; } length() { return 0; } project() { this.x = this.y = 0; this.z = 2; return this; } }
  const H = new Function('THREE', `"use strict";\n${src}\nconst W3 = () => new THREE.Vector3(), rw = W3;\nreturn { drawHUD, setAircraft, Flight };`)({ Vector3 }); H.setAircraft(JSON.parse(read('data/aircraft/trainer.json')));
  const fl = new H.Flight({ dist: 5500, seed: 5 });
  const scale = (w, h, dpr, dock, sill) => {   // the localizer scale: the row of circles beside the middle of the picture, CSS px
    const c = []; const ctx = new Proxy({ arc: (x, y) => c.push([x, y]), measureText: (t) => ({ width: 8 * dpr * t.length }) }, { get: (t, k) => t[k] ?? (() => {}), set: () => true }); H.drawHUD(ctx, w * dpr, h * dpr, dpr, { position: {} }, fl, null, dock === undefined ? undefined : dock * dpr, sill && { sill: sill * dpr });
    const row = c.filter(([x]) => Math.abs(x - w * dpr / 2) < 40 * dpr); assert.equal(row.length, 4); assert.ok(row.every(([, y]) => y === row[0][1])); return row[0][1] / dpr;
  };
  near(scale(960, 600, 1, 544), 492, 1e-9, 'a desktop: 0.82 of the height'); near(scale(960, 600, 1), 492, 1e-9, 'no buttons');
  for (const dpr of [1, 2]) near(scale(390, 412, dpr, 330), 318, 1e-9, 'a phone held upright, the meter on two lines: 12 px above the buttons, a diamond of 6');
  for (const dpr of [1, 2]) { near(scale(900, 600, dpr, 544, 440), 428, 1e-9, 'a drawn cockpit: just above its panel'); near(scale(900, 600, dpr, 544, 330), 356, 1e-9, 'a panel that begins at the runway: on the cover over the instruments'); }
  assert.match(code('src/90-app.js'), /drawHUD\(hctx, hud\.width, hud\.height, dpr, camera, fl, [^\n]*, hudFloor\(\) \* dpr, \{ \.\.\.left, sill: hudSill\(\) \* dpr \}\);/);
  assert.match(code('src/90-app.js'), /return Math\.min\(\$\('#dock'\)\.offsetTop, top > H \/ 2 \? top : H\); \};/, 'over the camera buttons, and over the row of looks where it stands on them');
});
test('the screenshot set: the three levels and the meter', () => {
  const s = code('test/shots.mjs'); for (const set of ['quality', 'sky']) assert.match(s, new RegExp(`const SETS = \\[[^\\]]*'${set}'`)); assert.match(s, /for \(const q of \['low', 'medium', 'high'\]\)/);
  assert.match(s, /const GPU_ARGS = set === 'quality' \? \['--enable-webgl-developer-extensions'\] : \[\];/, 'the other sets keep their browser');
});
