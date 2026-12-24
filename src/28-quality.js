// ───────────────────────── Quality levels and the frame meter (pure parts; no DOM, no three.js) ─────────────────────────
// Plan item P1, research R4-14, docs/research/04-weather.md §7.6 "ระดับคุณภาพและงบเวลา". The overlay is in 87-meter.js.

// One row per level, worst first. The page uses pr, shadow, bake, trees, city, floods, panel, sky and skyLut today; from `clouds` on
// the fields are the weather features of §7.6 for the plan items that draw them (QUALITY_BUILT says which exist).
//   pr       cap of the pixel ratio (WebGL canvas only; the HUD canvas stays sharp)
//   shadow   side of the sun's shadow map, texels
//   bake     scale of the land-use textures (50-airfield.js): inner 2.5 m map, outer 8 m map
//   trees    share of the placed trees that is drawn (thinTrees)
//   city     generated city buildings are drawn up to about this many metres from a runway (thinCity)
//   panel    scale of the canvases of the cockpit's live screens (84-cockpit.js)
//   floods   apron flood lights that light the ground at night (the masts are drawn at every level)
//   sky      'analytic' (10-atmo.js, 40-sky.js) or 'lut' (Hillaire 2020: 12-skylut.js, 39-skylut.js); skyLut: which LUT
//            sizes of §7.1, 'mobile' (sky view 96×50, aerial perspective 32²×16) or 'pc' (200×100, 32³); aerial: aerial
//            perspective in the haze, which comes with the 'lut' sky and is no switch of its own
//   clouds   'flat' one 2D layer; 'layers' several, with the Cb and TCU ray marched in a small picture of their own (42-cb.js); 'volume' the same in finer steps
//            until the layers too are ray marched, at a quarter of the resolution
//   rain     streaks around the camera; drops: on the cockpit glass; wetReflect: runway reflections; shafts: light shafts
//   budgetMs most GPU time per frame for those weather features (§7.6, ค่าประมาณ; the frame has 16.7 ms at 60 fps)
// But for the sky and the haze (plan P6), `medium` draws exactly what `balanced` drew before plan P1, and `high` what `high`
// drew: the density of the trees and of the far city behind that difference stays in placeTrees (17-siting.js) and buildCity
// (55-city.js), whose random stream test/siting.test.mjs pins. `low` thins medium's further. No level takes away what a
// trainee needs: runways and their markings, every airfield light, PAPI, windsocks, taxiways, the terminal, mapped buildings,
// viaducts, stations, the HUD; and at every level an object at the reported visibility keeps the 5 % contrast of the MOR.
const QUALITY = Object.freeze({
  low: Object.freeze({
    name: 'ต่ำ', hint: 'ภาพหยาบลง ท้องฟ้าแบบง่าย เมฆชั้นเดียว ไม่มี CB ลดต้นไม้ เมืองไกล และไฟลานจอด · สำหรับเครื่องที่ภาพกระตุก',
    pr: 1, shadow: 1024, bake: Object.freeze({ inner: 0.5, outer: 0.6 }), trees: 0.5, city: 1500, floods: 2, panel: 0.5,
    sky: 'analytic', skyLut: null, aerial: false, clouds: 'flat', rain: 2000, drops: false, wetReflect: false, shafts: false, budgetMs: 1,
  }),
  medium: Object.freeze({
    name: 'กลาง', hint: 'ภาพและเงาคมปานกลาง ท้องฟ้าสมจริงขึ้น เมฆหลายชั้นมีความหนา และเมฆ CB · เหมาะกับมือถือ',
    pr: 1.25, shadow: 2048, bake: Object.freeze({ inner: 0.5, outer: 0.6 }), trees: 1, city: Infinity, floods: 4, panel: 0.75,
    sky: 'lut', skyLut: 'mobile', aerial: true, clouds: 'layers', rain: 8000, drops: true, wetReflect: false, shafts: false, budgetMs: 3,
  }),
  high: Object.freeze({
    name: 'สูง', hint: 'ภาพและเงาคมสุด ท้องฟ้าสมจริงขึ้น เมฆหลายชั้นและ CB ต้นไม้และเมืองแน่นขึ้น · สำหรับคอมพิวเตอร์ที่มีการ์ดจอ',
    pr: 2, shadow: 4096, bake: Object.freeze({ inner: 1, outer: 1 }), trees: 1, city: Infinity, floods: 4, panel: 1,
    sky: 'lut', skyLut: 'pc', aerial: true, clouds: 'volume', rain: 20000, drops: true, wetReflect: true, shafts: true, budgetMs: 6,
  }),
});
// The weather features each level draws now, as `field:value` ('sky:lut') or `field` ('aerial'). A later item (P7 clouds, P8
// rain and wet runway) adds its own; the UI and the documents may name no other.
const QUALITY_BUILT = Object.freeze({
  low: Object.freeze(['sky:analytic', 'clouds:flat']),
  medium: Object.freeze(['sky:lut', 'aerial', 'clouds:layers']),
  high: Object.freeze(['sky:lut', 'aerial', 'clouds:layers']),
});
// A device that cannot draw into half floats (SkyLut.works, 39-skylut.js) gets low's sky and haze at every level. The hint of
// its level and the meter's report then say so.
const SKY_PLAIN = 'เครื่องนี้แสดงท้องฟ้าได้แค่แบบง่าย';

// The level of a viewer: the stored choice, `balanced` (the name of medium before plan P1) as medium, and for anything
// else the default of the device, as before: medium on touch devices, high otherwise.
function qualityKey(stored, touch) {
  if (stored === 'balanced') return 'medium';
  return typeof stored === 'string' && Object.hasOwn(QUALITY, stored) ? stored : touch ? 'medium' : 'high';
}

// metres from (e, n) to the nearest runway pavement (0 on it)
function runwayGap(e, n) {
  let g = Infinity;
  for (const R of RUNWAYS) {
    const dn = n - R.p0[0], de = e - R.p0[1], s = dn * R.u[0] + de * R.u[1], t = dn * R.r[0] + de * R.r[1];
    g = Math.min(g, Math.hypot(Math.max(-s, 0, s - R.len), Math.max(Math.abs(t) - R.w / 2, 0)));
  }
  return g;
}
// The generated buildings a level draws, from those the siting rules kept. It runs after the rules, so every tree meets
// the same buildings at every level and low's trees and buildings are part of medium's. Each building has its own limit
// between 0.75 and 1.25 × city, by its place in the list (steps of the golden ratio, so no random draw): with one limit
// the city ends along a straight line, seen from the air as the side of a box.
const thinCity = (list, city) => (city === Infinity ? list : list.filter((b, i) => runwayGap(b.e, b.n) <= city * (0.75 + 0.5 * ((i * 0.6180339887) % 1))));
// The share of the trees a level draws, spread evenly over the order they were placed in: no random draw, so the stream
// (and the parked aircraft after it) stays the same.
const thinTrees = (trees, share) => {
  const some = (a) => (share >= 1 ? a : a.filter((_, i) => Math.floor((i + 1) * share) > Math.floor(i * share)));
  return { broad: some(trees.broad), palm: some(trees.palm) };
};

// ── the meter: statistics ──
const METER_N = 600;           // samples kept: 10 s at 60 fps
const METER_SKIP_MS = 1000;    // a longer frame is a hidden tab or a stop, not a slow picture
const METER_RUN_MS = 10000;    // length of a measurement
const MS_60FPS = 1000 / 60;
// Slower than 60 fps: the mean frame is over 5 % longer than 1/60 s (a 60 Hz screen gives 16.6 to 16.8 ms, which is not
// slow). The mean, not the median: a frame that misses its slot on a 60 Hz screen takes two, 33.3 ms, so while under half
// of them miss it the median says 16.7 ms and the machine draws only 40 to 60 frames a second.
const METER_SLOW = 1.05;

class MeterStats {   // ring buffer of times in ms
  constructor(n = METER_N) { this.a = new Float64Array(n); this.reset(); }
  reset() { this.count = 0; this.i = 0; this.memo = null; }
  push(ms) {
    if (!(ms >= 0 && ms <= METER_SKIP_MS)) return false;   // NaN too
    this.a[this.i] = ms; this.i = (this.i + 1) % this.a.length; this.count = Math.min(this.count + 1, this.a.length); this.memo = null;
    return true;
  }
  // { n, med, p95, mean } or null without samples: med is the middle value (mean of the two middle ones for an even count),
  // p95 the smallest sample that at least 95 % of the samples do not exceed (nearest rank)
  read() {
    const n = this.count; if (!n) return null;
    if (!this.memo) {
      const s = this.a.slice(0, n).sort(), h = n >> 1;
      this.memo = { n, med: n % 2 ? s[h] : (s[h - 1] + s[h]) / 2, p95: s[Math.ceil(0.95 * n) - 1], mean: s.reduce((a, b) => a + b, 0) / n };
    }
    return this.memo;
  }
}

// What is timed on the GPU: all that a frame draws (`frame`: the tables of the sky, the shadows, the picture) and the weather
// parts, whose sum is held against budgetMs. `sky` is the tables of the physical sky and the dome; what reading them for the
// haze costs is part of the shader of the ground and of every other surface, so it is in `frame` only. A later plan item adds
// its part here and brackets its draws with begin(label) / end(label).
const METER_PARTS = { sky: 'ท้องฟ้า', clouds: 'เมฆ' };
const METER_LABELS = ['frame', ...Object.keys(METER_PARTS)];

class MeterSet {   // the statistics of one scene
  constructor(n = METER_N) { this.n = n; this.reset(); }
  reset() { this.frame = new MeterStats(this.n); this.script = new MeterStats(this.n); this.gpu = new Map(METER_LABELS.map((l) => [l, new MeterStats(this.n)])); }
  addGpu(label, ms) { this.gpu.get(label)?.push(ms); }
}

// ── the meter: GPU time ──
// EXT_disjoint_timer_query_webgl2 (Khronos registry, extension 33; source text
// https://github.com/KhronosGroup/WebGL/blob/main/extensions/EXT_disjoint_timer_query_webgl2/extension.xml).
// Who exposes it, read in the browsers' own source on 2026-12-23:
//   Chromium (Chrome, Edge): yes on computers, no on Android: entry 256 of
//     https://github.com/chromium/chromium/blob/main/gpu/config/gpu_driver_bug_list.json (enable_webgl_timer_query_extensions,
//     exception android), used by third_party/blink/renderer/modules/webgl/webgl2_rendering_context.cc
//   Firefox: only with the preference webgl.enable-privileged-extensions, off by default (dom/canvas/WebGLExtensions.cpp,
//     modules/libpref/init/StaticPrefList.yaml in https://github.com/mozilla-firefox/firefox)
//   Safari: only with the developer setting "WebGL Timer Queries", off by default (WebGLTimerQueriesEnabled in
//     https://github.com/WebKit/WebKit/blob/main/Source/WTF/Scripts/Preferences/UnifiedWebPreferences.yaml)
// So phones show no GPU time; the frame and script times work everywhere.
//
// Only one TIME_ELAPSED query can run at a time, and on a tiled GPU a query inside a render pass may split the pass and add
// to what it measures. So one label is timed per frame, in turn: `frame` in one, `sky` in the next, `clouds` in the next.
// A part that draws in two places has two queries in its frame, one after the other, and their sum is its one result: the sky
// draws its tables before the picture and the dome inside it. So its median and 95th percentile are those of the whole part.
// Results arrive some frames later and are only polled, never waited for. While off, no call reaches gl.
const GPU_POOL = 24;   // most query objects alive (three labels, up to five queries a frame for the clouds, results a few frames late)
class GpuMeter {
  constructor(gl, onResult, labels = METER_LABELS) {
    this.gl = gl; this.onResult = onResult; this.labels = labels;
    this.on = false; this.ext = null; this.turn = -1; this.label = null; this.sum = null; this.active = null; this.pending = []; this.free = [];
  }
  get supported() { return !!this.ext; }
  start() {
    if (this.on) return;
    this.on = true; this.turn = -1; this.lost = this.gl.isContextLost();
    if (!this.lost) this.open();
  }
  stop() {
    if (!this.on) return;
    this.on = false;
    if (!this.gl.isContextLost()) {
      if (this.active) { this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.gl.deleteQuery(this.active.q); }
      for (const q of [...this.pending.map((p) => p.q), ...this.free]) this.gl.deleteQuery(q);
    }
    this.forget();
  }
  // The page's `webglcontextlost` event. frame() sees a loss by itself only when a frame is drawn while it lasts: in a
  // hidden tab none is, and after the restore every old query would raise an error and hold its place in the pool.
  lose() { this.forget(); this.lost = true; }
  // the results still under way belong to a scene that is gone
  drop() { for (const p of this.pending) p.sum.label = null; }
  // forgets every query without a gl call: they died with the context, or stop() has deleted them
  forget() { this.active = this.label = this.ext = null; this.pending = []; this.free = []; }
  open() {
    const gl = this.gl, ext = gl.getExtension('EXT_disjoint_timer_query_webgl2');
    // 0 counter bits: the extension is there but the driver counts nothing
    if (!ext || !(gl.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT) > 0)) { this.ext = null; return; }
    this.ext = ext; gl.getParameter(ext.GPU_DISJOINT_EXT);   // reading clears an old disjoint mark
  }
  // Once at the start of a frame, before anything is drawn: collects results and picks the label of this frame.
  frame() {
    this.close();
    if (!this.on) return;
    if (this.gl.isContextLost()) { this.lose(); return; }
    if (this.lost) { this.lost = false; this.open(); }   // restored: the extension must be asked for again
    if (!this.ext) return;
    this.poll();
    this.turn = (this.turn + 1) % this.labels.length;
    if (this.pending.length < GPU_POOL) this.sum = { label: this.label = this.labels[this.turn], n: 0, ms: 0 };   // n: its queries with no result yet
  }
  // After the last draw of the frame: what is drawn between two frames (the PNG button) is not timed.
  close() { this.label = null; }
  poll() {
    const { gl, ext, pending } = this;
    let n = 0;
    while (n < pending.length && gl.getQueryParameter(pending[n].q, gl.QUERY_RESULT_AVAILABLE)) n++;
    if (!n) return;
    // set when the GPU's clock jumped (another program, a change of clock rate) since it was last read: every query
    // under way is then worthless. It stays set until read, so it is read only when a result is there to be judged.
    if (gl.getParameter(ext.GPU_DISJOINT_EXT)) { for (const p of pending) gl.deleteQuery(p.q); this.pending = []; return; }
    for (const { q, sum } of pending.splice(0, n)) {
      if (sum.label) sum.ms += gl.getQueryParameter(q, gl.QUERY_RESULT) / 1e6;   // ns → ms
      this.free.push(q);
      if (--sum.n === 0 && sum.label) this.onResult(sum.label, sum.ms);   // its frame is over, so no query of it is still to come
    }
  }
  begin(label) {
    if (label !== this.label || this.active) return;
    const q = this.free.pop() ?? (this.pending.length < GPU_POOL ? this.gl.createQuery() : null);
    if (!q) { this.label = this.sum.label = null; return; }   // none left: a sum without one of its draws would be too low
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, q); this.sum.n++; this.active = { label, q, sum: this.sum };
  }
  end(label) {
    if (!this.active || this.active.label !== label) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT); this.pending.push(this.active); this.active = null;
  }
}

// ── the meter: figures and words ──
// The figures of a MeterSet. where: { level, w, h, pr } (level key, drawing buffer in pixels, pixel ratio); gpuOk: this browser
// reports GPU time. fps: frames drawn over the time they took. weather: the medians of the weather parts added up, null while
// no part has a result.
function meterFigures(set, where, gpuOk) {
  const frame = set.frame.read(), parts = Object.keys(METER_PARTS).map((k) => ({ k, name: METER_PARTS[k], t: gpuOk ? set.gpu.get(k).read() : null }));
  const got = parts.filter((p) => p.t);
  return {
    ...where, name: QUALITY[where.level].name, budget: QUALITY[where.level].budgetMs, gpuOk,
    fps: frame && frame.mean > 0 ? Math.round(1000 / frame.mean) : null, slow: !!frame && frame.mean > MS_60FPS * METER_SLOW,
    frame, script: set.script.read(), gpu: gpuOk ? set.gpu.get('frame').read() : null, parts,
    weather: got.length ? got.reduce((s, p) => s + p.t.med, 0) : null,
  };
}
const msText = (v) => (Number.isFinite(v) ? v.toFixed(1) : '—');
// The cells of the overlay: { k, label, text, unit, state }, state 'bad' over the weather budget or slower than 60 fps.
function meterCells(f) {
  return [
    { k: 'level', label: 'ระดับ', text: f.name },
    { k: 'fps', label: '', text: f.fps == null ? '—' : String(f.fps), unit: 'fps', state: f.slow ? 'bad' : '' },
    { k: 'frame', label: '', text: `${msText(f.frame?.med)} ms`, unit: `p95 ${msText(f.frame?.p95)}` },
    { k: 'script', label: 'สคริปต์', text: msText(f.script?.med) },
    ...(f.gpuOk ? [
      { k: 'gpu', label: 'GPU', text: msText(f.gpu?.med) },
      { k: 'weather', label: Object.values(METER_PARTS).join('+'), text: msText(f.weather), unit: `งบ ~${f.budget} ms`, state: f.weather > f.budget ? 'bad' : '' },
    ] : [{ k: 'gpu', label: 'GPU', text: 'ไม่มีข้อมูล' }]),
    { k: 'size', label: '', text: `${f.w}×${f.h}` },
  ];
}
// The report of a measurement as plain text, for a reader who is no programmer: the verdict first, smoothness before the
// budget. It names the parts that are timed (METER_PARTS), no more. at: { place (view or flight), gpuName, seconds, note (what
// to add to the level: SKY_PLAIN, or nothing) }.
function meterReport(f, at) {
  const line = (t) => (t ? `ค่ากลาง ${msText(t.med)} ms · 95% ของเฟรมไม่เกิน ${msText(t.p95)} ms` : 'วัดไม่ได้');
  const smooth = !f.frame ? 'วัดความลื่นไม่ได้ แต่ละเฟรมใช้เวลานานกว่า 1 วินาที'
    : !f.slow ? `ภาพลื่น เฉลี่ย ${f.fps} fps`
    : `ช้ากว่า 60 fps (เฉลี่ย ${f.fps} fps) ${f.level === 'low' ? 'ทั้งที่อยู่ระดับต่ำสุดแล้ว' : 'ลองลดระดับคุณภาพที่ "การแสดงผล" ในหน้าสำรวจสนามบิน'}`;
  const names = f.parts.map((p) => p.name), over = f.weather > f.budget;
  const verdict = !f.gpuOk ? 'เทียบกับงบเวลา GPU ไม่ได้ เพราะเบราว์เซอร์นี้ไม่บอกเวลา GPU (Chrome และ Edge บนคอมพิวเตอร์บอกได้)'
    : f.weather == null ? 'เทียบกับงบเวลา GPU ไม่ได้ เพราะยังไม่ได้เวลา GPU ลองวัดใหม่'
    : `${names.slice(0, -1).join(' ')}และ${names.at(-1)}${over ? 'เกินงบ' : 'อยู่ในงบ'}เวลา GPU (ใช้ ${msText(f.weather)} ms จากงบ ${f.budget} ms ซึ่งเป็นค่าประมาณ)${over && f.frame && !f.slow ? ' แต่ภาพยังลื่น ใช้ระดับนี้ต่อได้' : ''}`;
  return [
    'รายงานความลื่น Airfield Lab ดอนเมือง',
    `ผล: ${smooth}`,
    `ผล: ${verdict}`,
    `ระดับคุณภาพ: ${f.name}${at.note ? ` (${at.note})` : ''}`,
    `ขนาดภาพ: ${f.w}×${f.h} พิกเซล (pixel ratio ${+f.pr.toFixed(2)} คือละเอียด ${+f.pr.toFixed(2)} เท่าของขนาดบนหน้าเว็บ)`,
    `การ์ดจอ (GPU): ${at.gpuName || 'เบราว์เซอร์ไม่บอกชื่อ'}`,
    `มุมมอง: ${at.place}`,
    `ช่วงที่วัด: ${at.seconds.toFixed(1)} วินาที · ${f.frame ? f.frame.n : 0} เฟรม`,
    `เวลาต่อเฟรม: ${line(f.frame)}${f.fps == null ? '' : ` · เฉลี่ย ${msText(f.frame.mean)} ms (${f.fps} fps)`}`,
    `เวลาสคริปต์ต่อเฟรม (ส่วนที่ CPU คำนวณ): ${line(f.script)}`,
    ...(f.gpuOk ? [`เวลา GPU ทั้งเฟรม: ${line(f.gpu)}`, ...f.parts.map((p) => `เวลา GPU ${p.name}: ${line(p.t)}`)] : []),
  ].join('\n');
}
