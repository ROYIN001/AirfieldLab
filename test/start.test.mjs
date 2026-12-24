// The start and the frame loop of the page when something goes wrong (no source: our own behaviour): the Thai stop
// message for each failure, the guard script of src/template.html that runs before the module (run here on a small fake
// DOM), the error loadData throws, the frame loop after program errors, and the wiring a Node test can only read (lost
// graphics context, drawing while scrolled away, fonts). Also the HUD's number format (exactly toLocaleString's
// output) and speed trend (the same within 6 % at 30, 60 and 144 frames a second). The browser behaviour is checked by
// hand.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { assemble, previewHtml } from '../build.mjs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const APP = read('src/90-app.js'), HUD = read('src/80-hud.js'), DATA = read('src/48-data.js'), TPL = read('src/template.html');
const { html } = assemble();
const GUARD = TPL.match(/<script>\n([\s\S]*?)<\/script>\n<script type="module">/)?.[1];
const between = (src, a, b) => { const i = src.indexOf(a), j = src.indexOf(b, i); assert.ok(i >= 0 && j > i, `"${a}" … "${b}"`); return src.slice(i, j); };

const { startErrorTh, loadData } = new Function('fetch', 'createImageBitmap', `${DATA}\nreturn { startErrorTh, loadData };`)(
  async (name) => (name === 'city.json' ? Promise.reject(new TypeError('Failed to fetch')) : { ok: false, status: 404 }), null);

test('startErrorTh: the file that failed, a page opened as a file, a text already in Thai, any other error', () => {
  const file = Object.assign(new Error('x'), { file: 'city.json', why: 'เชื่อมต่อไม่ได้' });
  assert.equal(startErrorTh(file), 'โหลดข้อมูลสนามบินไม่ครบ ตรวจอินเทอร์เน็ตแล้วโหลดหน้านี้ใหม่ (ไฟล์ city.json: เชื่อมต่อไม่ได้)');
  assert.equal(startErrorTh(file, 'file:'), 'เปิดไฟล์ index.html ตรง ๆ ไม่ได้ ต้องเปิดผ่านเว็บเซิร์ฟเวอร์ (วิธีอยู่ใน README)');
  assert.equal(startErrorTh(Object.assign(new Error('เปิด WebGL2 ไม่ได้'), { th: true })), 'เปิด WebGL2 ไม่ได้');
  assert.match(startErrorTh(new Error('boom')), /^เปิดฉาก 3 มิติไม่ได้ .*\(รายละเอียด: boom\)$/);
  assert.match(startErrorTh('text only'), /\(รายละเอียด: text only\)$/);
});

test('loadData names the failed file and why on the error', async () => {
  await assert.rejects(loadData(), (e) => e.file !== undefined && (e.why === 404 || e.why === 'เชื่อมต่อไม่ได้') && e.message.startsWith(`โหลด ${e.file} ไม่ได้`));
});

test('the guard script: a classic ES5 script before the module, no on* attribute in the page, the badge rule before <noscript>', () => {
  assert.ok(GUARD, 'the guard script stands directly before the module script');
  new Function(GUARD);
  assert.doesNotMatch(GUARD, /=>|\?\.|`|\b(const|let)\s/);
  assert.doesNotMatch(TPL, /<[^>]*\son[a-z]+\s*=/i);
  const p = previewHtml(html, 1), css = p.indexOf('.pv {');
  assert.ok(css > p.indexOf('<style>') && css < p.indexOf('</style>') && css < p.indexOf('<noscript><style>'), 'badge rule in the main style block');
});

// the guard run on stand-ins for the elements it names; timers are kept and fired by hand
function guard({ supports = true, sheet = null } = {}) {
  const el = (over = {}) => {
    const cls = new Set();
    return { textContent: '', className: '', hidden: false, inert: false, classList: { add: (c) => cls.add(c), remove: (c) => cls.delete(c), contains: (c) => cls.has(c) }, ...over };
  };
  const els = { loading: el(), loadMsg: el({ textContent: 'กำลังโหลด' }), loadSlow: el({ hidden: true }), loadBtn: el({ hidden: true }), modes: el(), panel: el(), fonts: el({ sheet, media: 'print' }) };
  const timers = new Map(), on = {}, log = { reload: 0 }; let id = 0;
  const window = { HTMLScriptElement: { supports: () => supports }, addEventListener: (k, f) => { on[k] = f; } };
  new Function('window', 'document', 'location', 'setTimeout', 'clearTimeout', '__stop', `${GUARD}`)(
    window, { getElementById: (i) => els[i] }, { reload: () => log.reload++ }, (f, ms) => { timers.set(++id, { f, ms }); return id; }, (i) => timers.delete(i), (t) => window.__stop(t));
  const fire = () => { for (const [i, t] of [...timers]) { timers.delete(i); t.f(); } };
  return { els, window, timers, fire, log, error: (target, message = 'm') => on.error({ target, message }) };
}

test('guard: tabs and panel inert until the first frame; the slow note after 25 s; the button reloads', () => {
  const g = guard(), { els, window: w } = g;
  assert.deepEqual([els.modes.inert, els.panel.inert, els.loadSlow.hidden, els.loadBtn.hidden], [true, true, true, true]);
  assert.deepEqual([...g.timers.values()].map((t) => t.ms), [25000]);
  w.__step('45%'); assert.equal(els.loadMsg.textContent, '45%'); assert.equal(g.timers.size, 1, 'the timer starts again, once');
  g.fire(); assert.deepEqual([els.loadSlow.hidden, els.loadBtn.hidden], [false, false]);
  els.loadBtn.onclick(); assert.equal(g.log.reload, 1);
  w.__ready(); assert.deepEqual([els.modes.inert, els.panel.inert, els.loading.classList.contains('done'), els.loadSlow.hidden, els.loadBtn.hidden, g.timers.size], [false, false, true, true, true, 0]);
});

test('guard: the first stop wins, keeps the panel inert at the start, and __resume takes a later one away', () => {
  const g = guard(), { els, window: w } = g;
  w.__stop('หนึ่ง'); w.__stop('สอง'); w.__step('50%'); w.__ready();
  assert.deepEqual([els.loadMsg.textContent, els.loadMsg.className, els.loadBtn.hidden, els.panel.inert, els.loading.classList.contains('done')], ['หนึ่ง', 'err', false, true, false]);
  const h = guard(); h.window.__ready(); h.window.__stop('การ์ดจอ');
  assert.deepEqual([h.els.loading.classList.contains('done'), h.els.panel.inert], [false, false]);
  h.window.__resume(); assert.deepEqual([h.els.loading.classList.contains('done'), h.els.loadMsg.textContent, h.els.loadBtn.hidden], [true, '', true]);
  h.window.__stop('อีกครั้ง'); assert.equal(h.els.loadMsg.textContent, 'อีกครั้ง');
});

test('guard: script errors before the first frame say what to do; a failed preload or font does not, nor one after the start', () => {
  const said = (opt, target, message) => { const g = guard(opt); g.error(target, message); return g.els.loadMsg.className ? g.els.loadMsg.textContent : null; };
  const module = { tagName: 'SCRIPT', type: 'module' };
  assert.match(said({}, module), /cdn\.jsdelivr\.net/);
  assert.match(said({ supports: false }, module), /^เบราว์เซอร์นี้เก่าเกินไป/);
  assert.match(said({}, {}, 'bad thing'), /\(รายละเอียด: bad thing\)$/);
  assert.equal(said({}, { tagName: 'LINK' }), null); assert.equal(said({}, { tagName: 'SCRIPT', type: '' }), null, 'a script that is not ours');
  const g = guard(); g.window.__ready(); g.error({}, 'later'); assert.equal(g.els.loadMsg.className, '');
});

test('guard: an error of another script does not stop a page whose module runs, and the module\'s own failure is the one shown', () => {
  const at = (g) => [g.els.loadMsg.textContent, g.els.loadMsg.className, g.els.panel.inert, g.els.loading.classList.contains('done')];
  let g = guard(); g.error({}, 'theirs'); assert.equal(g.els.loadMsg.className, 'err'); g.error({}, 'again'); assert.match(g.els.loadMsg.textContent, /theirs\)$/);
  g.window.__step('45%'); assert.deepEqual([...at(g), g.els.loadBtn.hidden, g.timers.size], ['45%', '', true, false, true, 1]);
  g.error({}, 'theirs'); assert.equal(g.els.loadMsg.textContent, '45%', 'the module runs: not its error');
  g = guard(); g.error({}, 'theirs'); g.window.__ready(); assert.deepEqual(at(g), ['', '', false, true]);
  g = guard(); g.error({}, 'theirs'); g.window.__stop('การ์ดเสีย'); g.window.__step('60%'); g.window.__ready(); assert.deepEqual(at(g), ['การ์ดเสีย', 'err', true, false]);
});

test('a trainer card that cannot be used: its own message, which no other browser would help', () => {
  const src = between(APP, 'throw Object.assign(new Error(`ข้อมูลเครื่องบินใน aircraft/trainer.json', '\n'), boom = (e) => { try { new Function('e', src)(e); } catch (x) { return startErrorTh(x); } };
  assert.equal(boom({ path: 'gear.legacy' }), 'ข้อมูลเครื่องบินใน aircraft/trainer.json ใช้ไม่ได้ (ค่าที่ขาดหรือผิดรูปแบบ: gear.legacy) ลองโหลดหน้านี้ใหม่');
});

test('the date box shows the scene\'s date again when it is left empty or half typed', () => {
  assert.match(APP, /\$\('#inDate'\)\.onblur = \(e\) => \{ if \(!readDateBox\(e\.target\.value\)\) applyTime\(\); \};/);
});

test('fonts do not hold the page: the sheet is media="print" until it has arrived', () => {
  assert.match(TPL, /<link id="fonts" href="https:\/\/fonts\.googleapis\.com\/[^"]+" rel="stylesheet" media="print">/);
  assert.equal(guard({ sheet: {} }).els.fonts.media, 'all');
  const g = guard(); assert.equal(g.els.fonts.media, 'print'); g.els.fonts.onload(); assert.equal(g.els.fonts.media, 'all');
});

// frame() alone, with stand-ins for what it calls
function loop(draw) {
  const calls = { raf: 0, draw: 0, stop: [], paused: 0, log: [] }, state = { lost: false };
  const src = between(APP, '  function frame(now) {', '  function drawFrame(now) {');
  const frame = new Function('requestAnimationFrame', 'drawFrame', 'stopFlight', 'window', 'console', 'state', `let bad = 0; ${src.replace('lost ||', 'state.lost ||')}\nreturn frame;`)(
    () => calls.raf++, () => { calls.draw++; draw(calls.draw); }, () => calls.paused++, { __stop: (t) => calls.stop.push(t) }, { error: (e) => calls.log.push(e) }, state);
  return { calls, state, run: (n) => { for (let i = 0; i < n; i++) frame(i); } };
}
test('the frame loop: a single bad frame is logged and passed over; 30 in a row stop the flight with one message', () => {
  const one = loop((n) => { if (n === 3) throw new Error('once'); });
  one.run(100); assert.deepEqual([one.calls.draw, one.calls.log.length, one.calls.stop.length], [100, 1, 0]);
  const all = loop(() => { throw new Error('boom'); });
  all.run(100); assert.deepEqual([all.calls.raf, all.calls.draw, all.calls.log.length, all.calls.stop.length, all.calls.paused], [100, 30, 1, 1, 1]);
  assert.match(all.calls.stop[0], /^หน้านี้หยุดทำงาน.*\(รายละเอียด: boom\)$/);
  const gone = loop(() => {}); gone.state.lost = true; gone.run(10); assert.deepEqual([gone.calls.raf, gone.calls.draw], [10, 0]);
});

test('a lost graphics context pauses the flight; a restored one draws the land-use maps and the light map again', () => {
  assert.match(APP, /canvas\.addEventListener\('webglcontextlost', \(\) => \{ lost = true; stopFlight\(\); window\.__stop\(/);
  const restored = APP.match(/canvas\.addEventListener\('webglcontextrestored',[^\n]*/)[0];
  for (const call of ['stopFlight()', 'field.rebake()', 'sky.updateEnv(true)', 'window.__resume()']) assert.ok(restored.includes(call), call);
  assert.match(read('src/50-airfield.js'), /out\.rebake = \(\) => \{ bakeLand\(.*rtI\); bakeLand\(.*rtO\); \};/);
});

test('the picture is not drawn out of sight, the light map follows the time in frame(), and the same panel text is not written again', () => {
  assert.match(APP, /new IntersectionObserver\(\(l\) => \{[^\n]*seen = l\[l\.length - 1\]\.isIntersecting;[^\n]*\}\)\.observe\(viewport\);/);
  assert.match(APP, /const draw = seen \|\| firstFrame;/); assert.match(APP, /if \(draw\) \{[^\n]*renderer\.render\(scene, camera\);/);
  assert.doesNotMatch(between(APP, '  function applyTime() {', '\n  }\n'), /updateEnv\(/);
  assert.match(APP, /\n\s*sky\.updateEnv\(\);/);
  const setText = new Function(`${APP.match(/const setText = [^\n]*/)[0]}\nreturn setText;`)();
  let writes = 0, t = 'a'; const el = { get textContent() { return t; }, set textContent(v) { t = v; writes++; } };
  setText(el, 'a'); setText(el, 'b'); setText(el, 'b'); assert.deepEqual([t, writes], ['b', 1]);
});

test('fmt keeps one formatter per number of decimals and writes what toLocaleString wrote', () => {
  const fmt = new Function(`${between(HUD, 'const FMT = []', 'const trendStep')}\nreturn fmt;`)();
  for (let d = 0; d <= 2; d++) for (const v of [0, -0, 0.5, 1.005, -1234.567, 9999.5, 1e6 + 0.25, 1e21]) assert.equal(fmt(v, d), v.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }), `${v} ${d}`);
  for (const v of [NaN, Infinity, null, undefined, '3']) assert.equal(fmt(v), '—');
});

test('the speed trend is the same at any frame rate and stays while paused', () => {
  const trendStep = new Function('lerp', `${HUD.match(/const trendStep = [^\n]*/)[0]}\nreturn trendStep;`)((a, b, t) => a + (b - a) * t);
  // +1 kt/s for 3 s: how far the slow copy lags, times 10 as on the HUD
  const line = (hz) => { let p = 0, v = 0; for (let i = 1; i <= 3 * hz; i++) { v = i / hz; p = trendStep(p, v, 1 / hz); } return (v - p) * 10; };
  for (const hz of [30, 144]) assert.ok(Math.abs(line(hz) / line(60) - 1) < 0.06, `${hz} Hz: ${line(hz)} against ${line(60)}`);
  assert.equal(trendStep(80, 90, 0), 80);
  assert.equal(trendStep(80, 90, -5), 80, 'a clock that restarts does not throw the line');
});
