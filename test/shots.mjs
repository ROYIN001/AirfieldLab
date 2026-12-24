// Screenshots of the built page in headless Chrome with SwiftShader WebGL2.
//   node test/shots.mjs <set> [views] [--dist <dir>] [--out <dir>] [--pin <three-pin.mjs>]
//   sets: ci (the small set CI runs on every pull request, with the tables and pixels of the sky as in sky and the base of the
//         clouds as in cloud, and a click on the flap lever of the cockpit), explore, train, layout, phone, final,
//         vtbd [overview,terminal,...], vis (visibility by day and night), wx (weather scenes, pasted METAR, the
//         weather in the training setup, a flight in fog, phone width), quality (the three quality levels by day and night,
//         the frame meter in explore, in a flight and on a phone), sky (the physical sky: its tables on the GPU and the pixels
//         drawn from them against the functions of src/12-skylut.js, which fails the run, and the views by hour and
//         visibility), cloud (the clouds of a report: their base measured in the picture at every quality level, which fails
//         the run, then the scenes, a low layer from below, inside and above, a CB (how it stands out from the sky, foot and all, and what storms with no thunder change of the view of them), the
//         aircraft over the tops of a deck and a device without half floats),
//         cockpit (38 images, about 8 min: the pilot's seat of every model by day, looking ahead, at the panel and at the
//         levers, and at night; the levers on their way after a clean start; a phone upright, on its side and in full screen; then the flap lever
//         clicked and drawn with the mouse, the screens live, and no control over the picture on another one),
//         all (explore + train + phone)
// Builds the working tree into .cache/shots-dist unless --dist names a built page (for example a build of main, to
// compare before and after). PNGs go to shots/ unless --out says otherwise. three.js is served from
// .cache/three-<version> (test/lib/three-pin.mjs downloads it once and checks its SHA-256), so a run does not depend on
// the CDN; --pin adds the pin of another build (the base of a PR that changes three.js). Math.random is seeded, and the
// stream starts again at each flight the harness starts, so the training flights draw the same turbulence seed in
// every run and in both builds (three.js draws from it for each object it creates, a count a PR may change). The demo
// flight in explore, cloud drift and flashing lights follow the time since load, so they differ between runs.
// Chrome: Playwright's own Chromium, or SHOTS_CHROME=chrome for the installed Google Chrome, or a path to a
// Chrome binary. Playwright is not a dependency of the repo: it is found in node_modules/ or on NODE_PATH
// (CI runs `npm install --no-save playwright`).
// SwiftShader renders on the CPU: compare the images by eye, never time them (research plan B8, P1).
// Exits 1 when the page does not load, throws, logs an error, misses a file, or a shot fails.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { build } from '../build.mjs';
import { ensureThree, CACHE_DIR, cacheDir } from './lib/three-pin.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const { chromium } = createRequire(import.meta.url)('playwright');

const argv = process.argv.slice(2), opt = (k) => { const i = argv.indexOf(k); return i >= 0 ? argv.splice(i, 2)[1] : null; };
const distArg = opt('--dist'), outArg = opt('--out'), pinArg = opt('--pin');
const [set = 'explore', views] = argv;
const SETS = ['ci', 'explore', 'train', 'layout', 'phone', 'final', 'vtbd', 'vis', 'wx', 'quality', 'sky', 'cloud', 'cockpit', 'all'];
if (!SETS.includes(set)) { console.error(`unknown set "${set}"; sets: ${SETS.join(', ')}`); process.exit(2); }

const DIST = distArg ? path.resolve(distArg) : path.join(ROOT, '.cache/shots-dist');
if (!distArg) build({ out: DIST });
if (!fs.existsSync(path.join(DIST, 'index.html'))) { console.error(`no index.html in ${DIST}`); process.exit(2); }
const OUT = path.resolve(outArg || path.join(ROOT, 'shots'));
fs.mkdirSync(OUT, { recursive: true });
const THREE = await ensureThree(path.join(ROOT, CACHE_DIR));
if (pinArg) {
  const pin = await import(pathToFileURL(path.resolve(pinArg)).href);
  Object.assign(THREE, await pin.ensureThree(path.join(ROOT, cacheDir(pin.THREE_VERSION))));
}

const logs = [];
let failed = false;
const fail = (msg) => { failed = true; logs.push('FAIL ' + msg); };
const TYPES = { '.html': 'text/html', '.json': 'application/json', '.png': 'image/png', '.js': 'text/javascript' };

async function open(browser, vp, quality = 'balanced', init = null) {   // the old name of medium: a build from before plan P1 (the base of a pull request) knows only this one
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 700, isMobile: false });
  await ctx.addInitScript((q) => { try { localStorage.setItem('afl-quality', q); } catch (e) {} }, quality);
  if (init) await ctx.addInitScript(init);
  // a seeded generator (mulberry32) in place of Math.random, the same sequence in every run; __shotsSeed() starts it again
  await ctx.addInitScript(() => {
    const SEED = 20261122;
    let a = SEED;
    window.__shotsSeed = () => { a = SEED; };
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  });
  // a three.js file this harness has not pinned would hang the page's module load until the timeout: stop at once
  let stop; const stopped = new Promise((_, rej) => { stop = rej; }); stopped.catch(() => {});
  await ctx.route('**/*', (route) => {
    const u = route.request().url();
    if (THREE[u]) return route.fulfill({ status: 200, contentType: 'text/javascript', body: fs.readFileSync(THREE[u]) });
    if (u.startsWith('https://cdn.jsdelivr.net/npm/three@')) {
      const msg = `three.js file not pinned: ${u} (for another three.js version pass --pin with that build's test/lib/three-pin.mjs)`;
      fail(msg); stop(new Error(msg)); return route.abort();
    }
    if (u.startsWith('http://vtbd.test/')) {
      const rel = decodeURIComponent(u.slice(17).split(/[?#]/)[0] || 'index.html'), f = path.resolve(DIST, rel);
      if (f.startsWith(DIST + path.sep) && fs.existsSync(f)) return route.fulfill({ status: 200, contentType: TYPES[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
      fail('404 ' + rel); return route.fulfill({ status: 404, body: '' });
    }
    if (u.includes('fonts.googleapis.com')) return route.fulfill({ status: 200, contentType: 'text/css', body: '' });
    logs.push('BLOCKED ' + u); return route.abort();
  });
  const page = await ctx.newPage();
  page.on('console', (m) => {
    const t = m.type(), s = `[${t}] ${m.text().slice(0, 400)}`;
    if (t === 'error') fail(s); else if (t === 'warning' && !/GPU stall|GL Driver Message/.test(s) && !logs.includes(s)) logs.push(s);   // each warning once
  });
  page.on('pageerror', (e) => fail('[pageerror] ' + e.message));
  const t0 = Date.now();
  await page.goto('http://vtbd.test/index.html');
  await Promise.race([stopped, page.waitForFunction(() => document.querySelector('#loading')?.classList.contains('done') || document.querySelector('#loadMsg')?.classList.contains('err'), null, { timeout: 240000 })]);
  const err = await page.evaluate(() => document.querySelector('#loadMsg')?.classList.contains('err') ? document.querySelector('#loadMsg').textContent : '');
  if (err) throw new Error('the page did not load: ' + err);
  // every flight the harness starts draws its seed from the start of the stream
  await page.evaluate(() => { const go = __app.startFlight; __app.startFlight = (...a) => { __shotsSeed(); return go(...a); }; });
  logs.push(`loaded ${vp.width}x${vp.height} in ${((Date.now() - t0) / 1000).toFixed(1)} s`);
  return page;
}
const frames = (page, n = 2) => page.evaluate((n) => new Promise((r) => { let k = 0; const f = () => (++k >= n ? r() : requestAnimationFrame(f)); requestAnimationFrame(f); }), n);
async function shot(page, name, full = false) {
  const t0 = Date.now();
  await frames(page, 3);
  await page.screenshot({ path: path.join(OUT, name), fullPage: full, timeout: 180000 });
  logs.push(`shot ${name} (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
const ev = (page, fn, arg) => page.evaluate(fn, arg);
// one page per viewport; its context is closed afterwards so an idle page does not keep rendering on the CPU
async function withPage(browser, vp, fn, quality, init) { const page = await open(browser, vp, quality, init); try { await fn(page); } finally { await page.context().close(); } }
const evening = () => { const a = __app; const lp = a.localParts(a.app.date); a.app.date = a.makeDate(lp.y, lp.m, lp.d, 19 * 60 + 40); a.applyTime(); };
// picks the visibility whose label the panel shows (e.g. '5 กม.'), so one script drives builds with different choices;
// false if this build does not offer it
const setVis = (label) => {
  const a = __app, el = document.querySelector('#inVis'), was = a.app.visIdx;
  for (let i = +el.min; i <= +el.max; i++) {
    a.app.visIdx = i; a.applyWeather();
    if (document.querySelector('#outVis').textContent === label) { el.value = i; return true; }
  }
  a.app.visIdx = was; a.applyWeather();
  return false;
};
async function visShot(page, label, name) {
  if (await ev(page, setVis, label)) { await frames(page, 4); await shot(page, name); } else logs.push(`skip ${name}: no ${label} in this build`);
}

// The tables of the physical sky as the GPU drew them (src/39-skylut.js), read back and held against the JavaScript twins of its
// GLSL (src/12-skylut.js) at sample points of the sky view, of the sky view of the image-based light and of the haze atlas.
// SKY_TOL is ours: half floats keep 0.05 %; measured 0.80 % at most, in the glow round the sun, where 32-bit floats round the angle.
const SKY_TOL = 0.012;
async function skyTables(page, tag) {
  const { M } = await import('./harness.mjs'), { dirOf } = await import('./lib/skymc.mjs');
  const half = (x) => { const e = (x >> 10) & 31, m = (x & 1023) / 1024; return (x & 0x8000 ? -1 : 1) * (e === 31 ? (m ? NaN : Infinity) : e ? 2 ** (e - 15) * (1 + m) : 2 ** -14 * m); };
  // [visibility, sun's elevation and azimuth, eye, point looked at]
  for (const [V, el, az, p, t] of [[20000, 62, 160, [0, 300, 0], [3000, 200, -2000]], [40000, 3, 250, [0, 900, 0], [-3000, 0, 1500]], [5000, 25, 100, [0, 12, 0], [900, 60, 300]], [500, 60, 160, [0, 60, 0], [900, 0, 300]], [20000, -6, 250, [0, 6000, 0], [-3000, 5000, 500]]]) {
    const sun = dirOf(el, az);
    const g = await ev(page, ({ V, sun, p, t }) => {
      const { sky, camera, renderer } = __app, lut = sky.lut, cam = camera.clone(), was = [sky.visibility, sky.state.sunDir];
      sky.setWeather({ visibility: V }); sky.setSunDir(sun);
      const night = lut.U.uSkyCity.value; lut.U.uSkyCity.value = 0;       // the city glow is not in 12-skylut.js
      cam.position.set(...p); cam.lookAt(...t); cam.fov = 50; cam.aspect = 1.6; cam.updateProjectionMatrix();
      const target = renderer.getRenderTarget(); lut.update(cam); lut.captureView();
      const read = (rt) => { const d = new Uint16Array(rt.width * rt.height * 4); renderer.readRenderTargetPixels(rt, 0, 0, rt.width, rt.height, d); return { w: rt.width, h: rt.height, d: Array.from(d) }; };
      const out = { view: read(lut.view), cap: read(lut.capView), atlas: read(lut.atlas), rays: [lut.U.uRay0, lut.U.uRayX, lut.U.uRayY].map((u) => u.value.toArray()), clean: renderer.getRenderTarget() === target && renderer.autoClear };
      lut.U.uSkyCity.value = night; sky.setWeather({ visibility: was[0] }); sky.setSunDir(was[1]);
      return out;
    }, { V, sun, p, t });
    const A = M.skyAir(V), L = M.skyLights(A, sun), q = Math.hypot(sun[0], sun[2]), H = [p[1], 2], worst = [0, 0, 0];
    const cmp = (i, T, x, y, want) => want.forEach((w, c) => { const e = Math.abs(half(T.d[(y * T.w + x) * 4 + c]) / w - 1); worst[i] = e >= worst[i] || e !== e ? e : worst[i]; });
    for (const [i, T] of [g.view, g.cap].entries()) for (let y = 0; y < T.h; y += 3) for (let x = 0; x < T.w; x += 7) {
      const [dy, ca] = M.skyViewDir(H[i], x / (T.w - 1), y / (T.h - 1)), sa = Math.sqrt(1 - ca * ca), m = Math.sqrt(1 - dy * dy) / q;
      cmp(i, T, x, y, M.skyViewTexel(A, H[i], [m * (sun[0] * ca - sun[2] * sa), dy, m * (sun[2] * ca + sun[0] * sa)], sun));
    }
    const W = g.atlas.h, N = g.atlas.w / W;
    for (let k = 0; k < N; k++) for (const x of [0, 9, 20, 31]) for (const y of [0, 7, 16, 23, 31]) {
      const r = k / (N - 1), v = [0, 1, 2].map((c) => g.rays[0][c] + g.rays[1][c] * ((2 * x) / (W - 1) - 1) + g.rays[2][c] * ((2 * y) / (W - 1) - 1)), d = v.map((z) => z / Math.hypot(...v));
      const n = M.skyNight(A, H[0], d, sun);
      cmp(2, g.atlas, k * W + x, y, M.skyFogColor(A, H[0], d, sun, Math.max(10, 60e3 * r * r), null, 4 + Math.floor(12 * r)).map((z, c) => z * L.scale[c] + n[c]));
    }
    const msg = `${tag}, ${V} m, sun ${el}°: worst difference ${worst.map((e) => (100 * e).toFixed(2) + ' %').join(', ')} (sky view, capture, haze)`;
    if (worst.every((e) => e < SKY_TOL) && g.clean) logs.push(msg); else fail(msg + (g.clean ? '' : '; the renderer was not left as it was'));
  }
}
// What the page's own shaders make of those tables, on pixels, toward the sun and away from it: the dome, and a black and a bright
// shell round the camera at a third of the visibility, half way between two slices of the haze atlas, with the haze that every hazed
// material has; into floats, and on the screen, where the haze lies over the picture after the tone curve and before the sRGB encode.
// The rays come from the camera's place and axes, worked here, not from the shaders' numbers.
// PROBE_TOL is ours: measured 1.7 % (the sun's disc), 0.05, 0.7 and 2.4 % at most (steps of the tables, and of the 8 bits on the screen).
const PROBE_TOL = { dome: 0.025, transmittance: 0.002, haze: 0.012, screen: 0.035 };
async function skyProbe(page, tag) {
  const { M } = await import('./harness.mjs'), { dirOf } = await import('./lib/skymc.mjs');
  const sun = dirOf(4, 200), eye = 2, FOV = 50, cross = (a, b) => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
  for (const [side, az] of [['toward', 200], ['away from', 330]]) {
    const f = dirOf(4, az), r = [Math.cos((az * Math.PI) / 180), 0, Math.sin((az * Math.PI) / 180)], u = cross(r, f);
    const g = await ev(page, async ({ sun, eye, f, FOV }) => {
      const THREE = await import('three'), { sky, scene, camera, renderer } = __app, lut = sky.lut, cam = camera.clone(), was = [sky.visibility, sky.state.sunDir, renderer.toneMappingExposure], last = lut.U.uSkyAPn.value.w, k = Math.floor(0.17 * last), D = [k, k + 0.5, k + 1].map((k) => 60e3 * (k / last) ** 2), V = 3 * D[1];
      sky.setSunDir(sun); sky.setWeather({ visibility: V });               // in this order: the new visibility brings its own light
      const night = lut.U.uSkyCity.value; lut.U.uSkyCity.value = 0;
      const { x: w, y: h } = renderer.getDrawingBufferSize(new THREE.Vector2()), rt = new THREE.WebGLRenderTarget(w, h, { type: THREE.FloatType }), s = new THREE.Scene(); s.fog = scene.fog;
      cam.clearViewOffset(); cam.position.set(0, eye, 0); cam.lookAt(...f.map((x, i) => x + (i === 1 ? eye : 0))); cam.fov = FOV; cam.aspect = w / h; cam.near = 1; cam.far = 1e4; cam.updateProjectionMatrix(); lut.update(cam);
      let hook; scene.traverse((o) => { const m = o.material; if (!hook && m?.defines && 'USE_HZFOG' in m.defines && /^std/.test(m.customProgramCacheKey())) hook = m.onBeforeCompile; });      // enhance() of 30-render.js
      const ball = new THREE.SphereGeometry(1, 128, 96), mat = new THREE.MeshBasicMaterial({ side: THREE.BackSide }); mat.defines = { USE_HZFOG: '' }; mat.onBeforeCompile = hook; mat.customProgramCacheKey = () => 'probe';
      const plain = new THREE.MeshBasicMaterial({ side: THREE.BackSide, fog: false }), dome = new THREE.Mesh(sky.dome.geometry, sky.mat), shell = new THREE.Mesh(ball, mat); shell.position.copy(cam.position); dome.position.copy(cam.position); dome.scale.setScalar(4000); shell.frustumCulled = dome.frustumCulled = false;
      const pts = [0, 1, 2, 3, 4].flatMap((i) => [0, 1, 2, 3].map((j) => [Math.round((w * (4 + 5.75 * i)) / 31), Math.round((h * (14 + 5 * j)) / 31)])).concat([[w / 2, h / 2], [w / 2, 9]]);      // near the texels of the atlas, from 2° up; the middle; the ground of the dome (not the last half degree above it, where the coarse rows of the table are up to 5 % off from 2 m, under the page's own ground)
      const gl = renderer.getContext(), draw = (o, screen) => { s.clear(); s.add(o); renderer.setRenderTarget(screen ? null : rt); renderer.render(s, cam); return pts.map(([x, y]) => { const d = screen ? new Uint8Array(4) : new Float32Array(4); if (screen) gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, d); else renderer.readRenderTargetPixels(rt, x, y, 1, 1, d); return [...d].slice(0, 3); }); };
      const ball2 = (c, dist, m = mat) => { m.color.setRGB(c, c, c); shell.material = m; shell.scale.setScalar(dist); return shell; }, target = renderer.getRenderTarget(), auto = renderer.shadowMap.autoUpdate; renderer.shadowMap.autoUpdate = false;
      renderer.toneMappingExposure = sky.state.exposure;
      const out = { V, D, w, h, pts, steps: [k, k + 1].map((k) => 4 + Math.floor((12 * k) / last)), sky: draw(dome), black: draw(ball2(0, D[1])), white: draw(ball2(1000, D[1])), screen: [draw(ball2(0, D[1]), true), draw(ball2(1, D[1]), true), draw(ball2(1, D[1], plain), true)] };
      renderer.setRenderTarget(target); renderer.shadowMap.autoUpdate = auto; rt.dispose(); ball.dispose(); mat.dispose(); plain.dispose();
      lut.U.uSkyCity.value = night; sky.setWeather({ visibility: was[0] }); sky.setSunDir(was[1]); renderer.toneMappingExposure = was[2];
      return out;
    }, { sun, eye, f, FOV });
    const A = M.skyAir(g.V), { scale, ground } = M.skyLights(A, sun), t = Math.tan((FOV * Math.PI) / 360), worst = { dome: 0, transmittance: 0, haze: 0, screen: 0 };
    const off = (k, a, b, noise = 0) => { const e = Math.max(0, Math.abs(a - b) - noise) / b; worst[k] = e >= worst[k] || e !== e ? e : worst[k]; }, dec = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
    g.pts.forEach(([x, y], i) => {
      const px = ((2 * (x + 0.5)) / g.w - 1) * t * (g.w / g.h), py = ((2 * (y + 0.5)) / g.h - 1) * t, v = [0, 1, 2].map((c) => f[c] + r[c] * px + u[c] * py), d = v.map((c) => c / Math.hypot(...v)), T = M.skyPathT(A, eye, d.map((c) => c * g.D[1]));
      const S = M.skyViewTexel(A, eye, d, sun), n = M.skyNight(A, eye, d, sun), F = [0, 1].map((i) => M.skyFogColor(A, eye, d, sun, g.D[2 * i], null, g.steps[i]));      // the two slices of the atlas round it
      const disc = Math.acos(Math.min(1, d[0] * sun[0] + d[1] * sun[1] + d[2] * sun[2])) < 0.004 ? M.skySunLight(A, d[1], eye).map((c) => c / (Math.PI * M.SKYLUT.sunR ** 2)) : [0, 0, 0];
      for (let c = 0; c < 3; c++) {
        off('dome', g.sky[i][c], S[3] * S[c] + (1 - S[3]) * ground[c] * scale[c] + disc[c], 0.5 / 255);      // skyDither
        if (d[1] < 0) continue;
        off('transmittance', (g.white[i][c] - g.black[i][c]) / 1000, T[c]);
        off('haze', g.black[i][c], (1 - T[c]) * ((((F[0][c] + F[1][c]) / 2) * scale[c] + n[c]) * T[c] + S[c] * (1 - T[c])), 0.5 / 255);
        off('screen', (dec(g.screen[1][i][c]) - dec(g.screen[0][i][c])) / dec(g.screen[2][i][c]), T[c]);
      }
    });
    const msg = `${tag}, pixels ${side} a sun of 4° in ${Math.round(g.V)} m: worst difference ${Object.entries(worst).map(([k, e]) => `${k} ${(100 * e).toFixed(2)} %`).join(', ')}`;
    if (Object.entries(worst).every(([k, e]) => e < PROBE_TOL[k])) logs.push(msg); else fail(msg);
  }
}

// Clouds against the sky in their gaps, on the screen in 20 km at noon, 15:00 and 17:30 of 15 February, for the steps FEW, SCT and BKN of the
// slider: the spread of the lightness L* (CIE 1976) that the clouds add to or take from the sky behind them, from the 5th to the 95th of
// a hundred pixels, 2 to 32 degrees up in eight directions. A view counts when clouds hide 20 to 80 % of it; the worst of those is printed and held.
// With fewer clouds (a row of far ones along the horizon) the spread from the 5th to the 95th pixel is mostly that of the empty sky.
// CLOUD_TONE is ours (ค่าประมาณ). A sky whose clouds are nearer than about 5 to it looks empty (test/shots.mjs before plan P7: 2.5 to 4).
const CLOUD_TONE = 7;
async function cloudProbe(page, tag) {
  const { dirOf } = await import('./lib/skymc.mjs'), got = [], names = ['FEW', 'SCT', 'BKN'];
  for (const [time, el, az] of [['12:00', 62, 173], ['15:00', 44.7, 236], ['17:30', 11.5, 254]]) got.push(...await ev(page, async ({ sun, views }) => {
    const THREE = await import('three'), { app, sky, scene, camera, renderer, cloudScene } = __app, gl = renderer.getContext(), was = [sky.visibility, sky.state.sunDir, renderer.toneMappingExposure, renderer.getRenderTarget(), renderer.shadowMap.autoUpdate], port = renderer.getViewport(new THREE.Vector4()), cam = camera.clone(), s = new THREE.Scene();
    const w = 320, h = 200, dome = new THREE.Mesh(sky.dome.geometry, sky.mat), C = sky.clouds; dome.scale.setScalar(4000); dome.renderOrder = -1; dome.frustumCulled = false; s.add(dome, C.group);
    renderer.shadowMap.autoUpdate = false; renderer.setRenderTarget(null); const r = renderer.getPixelRatio(); renderer.setViewport(0, 0, w / r, h / r);
    cam.clearViewOffset(); cam.position.set(0, 2, 0); cam.fov = 30; cam.aspect = w / h; cam.near = 1; cam.far = 1e5; cam.updateProjectionMatrix();
    const lin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (d, i) => { const Y = 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
    const draw = (on) => { C.group.visible = on; renderer.render(s, cam); const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const out = ['FEW', 'SCT', 'BKN'].map((cover) => {
      sky.setWeather({ clouds: cloudScene(null, { cover }), visibility: 20000 }); sky.setSunDir(sun); renderer.toneMappingExposure = sky.state.exposure; const all = [];
      for (const f of views) {
        cam.lookAt(f[0], f[1] + 2, f[2]); sky.lut.update(cam); C.frame(cam, new THREE.Vector3(), 0); const a = draw(false), b = draw(true), q = []; let n = 0;
        for (let i = 0; i < a.length; i += 4 * 7) { const x = L(b, i) - L(a, i); q.push(x); n += Math.abs(a[i] - b[i]) + Math.abs(a[i + 1] - b[i + 1]) + Math.abs(a[i + 2] - b[i + 2]) > 5; }
        n /= q.length; q.sort((x, y) => x - y); if (n > 0.2 && n < 0.8) all.push(q[Math.floor(0.95 * q.length)] - q[Math.floor(0.05 * q.length)]);
      }
      return [all.length, Math.min(...all)];
    });
    scene.add(C.group); C.group.visible = true; renderer.toneMappingExposure = was[2]; renderer.setViewport(port); renderer.setRenderTarget(was[3]); renderer.shadowMap.autoUpdate = was[4]; sky.setWeather({ clouds: app.clouds, visibility: was[0] }); sky.setSunDir(was[1]);
    return out;
  }, { sun: dirOf(el, az), views: [0, 1, 2, 3, 4, 5, 6, 7].map((i) => dirOf(17, 27 + 45 * i)) }).then((q) => q.map((x, i) => [`${time} ${names[i]}`, ...x])));
  const msg = `${tag}, least L* between cloud and gap (views counted of 8): ${got.map(([what, n, x]) => `${what} ${n ? x.toFixed(1) : '–'} (${n})`).join(', ')}`;
  if (got.every(([, n, x]) => !n || x > CLOUD_TONE) && got.filter(([, n]) => n > 1).length > 6) logs.push(msg); else fail(msg);
}

// The height of the clouds in the picture. A report goes into the paste box of the page; a level eye stands 30 m over the middle of the field, inside a bright wall that
// stands round it 6 km off, with no haze on it; the wall shows up to where a cloud over it begins. So the angle at which it goes from sight in a column of the picture
// is the height of the base there: eye + 6 km × tangent. A cloud whose edge lies before the wall hides it higher up, so with gaps between the clouds the base is where
// most of the columns agree (within 100 ft). Every reported base has to be found within BASE_TOL of the report (plan P7: ± 100 ft), in at least 12 columns, and in four of five
// under a closed layer. A base that the report does not give is that of the rule chosen: 2,000 ft or 125 m for each °C of T − Td (04-weather.md §2.5).
const BASE_TOL = 100;
async function cloudBase(page, tag, cases) {
  for (const [sky, want, rule = 'metar'] of cases) for (const base of want) {
    const closed = /OVC|VV/.test(sky) && want.length === 1;
    const { ft, columns } = await ev(page, async ({ sky, rule, base, looks }) => {
      const THREE = await import('three'), a = __app, { app, scene, renderer } = a, $ = (s) => document.querySelector('#wxExplore ' + s), box = $('textarea');
      $(`[data-base="${rule}"]`).click(); box.value = `VTBD 100500Z 21008KT ${sky} 31/23 Q1009`; box.closest('details').querySelector('button').click();
      if (!app.wxs) throw new Error('the page did not take the report ' + sky);
      const D = 6000, eye = 30, wall = new THREE.Mesh(new THREE.CylinderGeometry(D, D, 9000, 256, 1, true), new THREE.MeshBasicMaterial({ color: 0xff00ff, side: THREE.BackSide, fog: false, toneMapped: false })); wall.position.y = 4400; scene.add(wall);
      const cam = a.camera.clone(), gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, t = Math.max(0.12, (1.3 * base * 0.3048) / D), was = [renderer.toneMappingExposure, renderer.shadowMap.autoUpdate], out = { ft: [], columns: 0 };
      cam.clearViewOffset(); cam.near = 0.5; cam.far = 80000; cam.fov = (2 * Math.atan(t) * 180) / Math.PI; cam.aspect = w / h; cam.updateProjectionMatrix(); cam.position.set(0, eye, 0);
      renderer.toneMappingExposure = a.sky.state.exposure; renderer.shadowMap.autoUpdate = false;
      for (let k = 0; k < looks; k++) {
        const az = (30 + 90 * k) * Math.PI / 180; cam.lookAt(Math.sin(az) * 1000, eye, -Math.cos(az) * 1000); cam.updateMatrixWorld();
        a.sky.frame(cam, new THREE.Vector3(), 200, 0, new THREE.Vector3()); a.sky.updateLuts(cam); a.sky.clouds.draw(cam, 0); renderer.render(scene, cam);
        const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d);
        const seen = (x, y) => { const i = 4 * (y * w + x); return (Math.min(d[i], d[i + 2]) - d[i + 1]) / 255 > 0.5; };      // magenta by half and more
        for (let x = 2; x < w; x += 4) {
          const at = (y) => (eye + (D * ((2 * y) / h - 1) * t) / Math.hypot(1, ((2 * (x + 0.5)) / w - 1) * t * (w / h))) / 0.3048; if (at(h) < base + 300) continue;      // the wall leaves the picture before the base
          out.columns++; for (let y = h >> 1; y + 1 < h; y++) if (seen(x, y) && !seen(x, y + 1)) out.ft.push(at(y + 1));
        }
      }
      scene.remove(wall); wall.geometry.dispose(); wall.material.dispose(); [renderer.toneMappingExposure, renderer.shadowMap.autoUpdate] = was;
      return out;
    }, { sky, rule, base, looks: closed ? 1 : 4 });
    const near = ft.filter((x) => Math.abs(x - base) < 500).sort((a, b) => a - b);
    let best = [];      // the most columns within 100 ft of each other
    for (let i = 0, j = 0; i < near.length; i++) { while (near[i] - near[j] > 100) j++; if (i - j + 1 > best.length) best = near.slice(j, i + 1); }
    const got = best.length ? best[best.length >> 1] : NaN, msg = `${tag}, ${sky}${rule === 'lcl' ? ' (LCL)' : ''}: base ${Math.round(got)} ft in the picture, ${base} ft wanted (${best.length} of ${columns} columns)`;
    if (Math.abs(got - base) <= BASE_TOL && best.length >= (closed ? 0.8 * columns : 12)) logs.push(msg); else fail(msg);
  }
  await ev(page, () => { document.querySelector('#wxExplore [data-base="metar"]').click(); __app.setWeather(null); });
}
const CB_FAR = +fs.readFileSync(path.join(ROOT, 'src/30-render.js'), 'utf8').match(/const float CB_FAR = ([\d.]+);/)?.[1];
const LCL_FT = Math.round((125 * 8) / 0.3048), BASES = [['9999 OVC008', [800]], ['9999 OVC020', [2000]], ['9999 OVC080', [8000]], ['0800 FG VV004', [400]], ['9999 FEW018 SCT040 BKN080', [1800, 4000, 8000]], ['6000 FEW010 SCT030 BKN060', [1000, 3000, 6000]], ['9999 OVC///', [2000]], ['9999 OVC///', [LCL_FT], 'lcl']];

// The aircraft on its way down into a closed deck, in the chase view: while there is no cloud round it or the eye it has to stay in the picture. The least share of
// its pixels that still change the picture with the clouds drawn (before the layer was drawn behind it: 2 %). In the same pictures no row may stand out from the rows two over and
// two under it in a third of its pixels: the clouds near the horizon once had such lines across the whole picture
async function chaseShown(page, tag) {
  const got = await ev(page, () => {
    const a = __app, { app, sky, renderer, scene, camera, ac3 } = a, gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, out = [];
    a.setMode('train'); app.train.dist = 9260; a.startFlight(); app.train.warp = 0; const f = app.flight, { base_m, thick_m } = app.clouds.layers[0], top = base_m + thick_m;
    const draw = (on, craft) => { sky.clouds.group.visible = on; ac3.group.visible = craft; renderer.render(scene, camera); const d = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; }, off = (p, q, i) => Math.abs(p[i] - q[i]) + Math.abs(p[i + 1] - q[i + 1]) + Math.abs(p[i + 2] - q[i + 2]) > 30;
    return (async () => {
      for (let y = top + 1; y > top - 9; y -= 1.5) {
        while (f.ac.air.h > y && f.ac.t < 300) f.tick(f.dt);
        a.setTrainCam('tower'); a.setTrainCam('chase'); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); renderer.toneMappingExposure = sky.state.exposure; sky.updateLuts(camera);
        const p = draw(true, true), q = draw(true, false), r = draw(false, true), s = draw(false, false); let all = 0, on = 0; for (let i = 0; i < p.length; i += 4) if (off(r, s, i)) { all++; on += off(p, q, i); }
        let lines = 0; const g = (x, k) => q[4 * (k * w + x) + 1]; for (let k = 3; k < h - 3; k++) { let n = 0; for (let x = 0; x < w; x += 4) { const a = g(x, k) - g(x, k + 2), c = g(x, k) - g(x, k - 2); n += a * c > 0 && Math.min(Math.abs(a), Math.abs(c)) >= 6; } lines += n > (0.3 * w) / 4; }
        if (sky.clouds.veil(20) > 0.95) out.push([Math.round(ac3.group.position.y - top), on / all, lines]);
      }
      sky.clouds.group.visible = ac3.group.visible = true; a.setMode('explore'); return out;
    })();
  });
  const least = Math.min(...got.map((g) => g[1])), msg = `${tag}, the aircraft over the lower tops of a closed deck, chase view: at least ${Math.round(100 * least)} % of it in the picture (${got.length} heights, ${got[0]?.[0]} to ${got.at(-1)?.[0]} m from the highest top), ${got.filter((g) => g[2]).length} with a line across it`;
  if (got.length >= 4 && least > 0.4 && got.every((g) => !g[2])) logs.push(msg); else fail(msg);
}
// The distance of a storm as the page's shaders read it, where a picture can be drawn in half floats and where only in bytes: the middle of its pixels within a third of
// the distance of the cell (a storm at 1 m stands before the houses, the layers and the lights)
const NO_HALF = () => { const P = WebGL2RenderingContext.prototype, get = P.getExtension, sup = P.getSupportedExtensions, bad = /EXT_color_buffer_(half_)?float/; P.getExtension = function (n) { return bad.test(n) ? null : get.call(this, n); }; P.getSupportedExtensions = function () { return sup.call(this).filter((n) => !bad.test(n)); }; };
async function stormFar(page, tag, far) {
  const [got, want, bytes] = await ev(page, async (far) => {
    const THREE = await import('three'), a = __app, T = a.sky.clouds.cb.target, half = T.texture.type === THREE.HalfFloatType, d = new (half ? Uint16Array : Uint8Array)(T.width * T.height * 4), D = [], v = (x) => (half ? THREE.DataUtils.fromHalfFloat(x) : x / 255);
    a.renderer.readRenderTargetPixels(T, 0, 0, T.width, T.height, d, undefined, 1); for (let i = 0; i < d.length; i += 4) if (v(d[i + 3]) > 0.9) D.push((v(d[i]) / v(d[i + 3])) ** 2 * far);
    return [D.sort((p, q) => p - q)[D.length >> 1] ?? NaN, a.app.clouds.cells[0].dist_m, !half];
  }, far);
  const msg = `${tag}: the storm ${Math.round(want)} m off is drawn ${Math.round(got)} m off${bytes ? ' (bytes)' : ''}`; if (Math.abs(got / want - 1) < 0.33) logs.push(msg); else fail(msg);
}

// A storm by day, 11 km off with nothing before it, `off` degrees round from the sun: its tower against the sky beside it, in L*, by the picture with it and without it; the middle
// of a strip up its axis, at each of `at` (a share of the picture's height, or metres over the ground). Its anvil blows away from the sun and shades none of it
const stormStrip = (page, off, at) => ev(page, async ([off, at]) => {
  const a = __app, { app, sky, renderer, scene, camera, controls, ac3 } = a, gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, cl = structuredClone(app.clouds), c = cl.cells[0], az = ((sky.sunPos.az + off) * Math.PI) / 180;
  Object.assign(c, { dist_m: 11000, e: 11000 * Math.sin(az), n: 11000 * Math.cos(az) }); const lean = Math.hypot(...c.anvil.lean), sun = (sky.sunPos.az * Math.PI) / 180; c.anvil.lean = [-lean * Math.sin(sun), -lean * Math.cos(sun)]; cl.layers = []; cl.cells = [c]; ac3.group.visible = false;
  a.setView('runway', true); controls.enableDamping = false; controls.maxPolarAngle = Math.PI; camera.position.set(0, 40, 0); controls.target.set(c.e, 3340, -c.n); camera.fov = 62; camera.updateProjectionMatrix();
  const lin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (d, i) => { const Y = 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
  const draw = async (cells) => { sky.setWeather({ clouds: { ...cl, cells }, visibility: app.wxs.visibility_m }); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); renderer.toneMappingExposure = sky.state.exposure; sky.updateLuts(camera); sky.clouds.draw(camera, 0); renderer.render(scene, camera); const d = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
  const p = await draw([c]), q = await draw([]), up = (m) => camera.position.clone().set(c.e, m, -c.n).project(camera).y * 0.5 + 0.5, out = [];
  for (const k of at) { const y = Math.round(h * (k > 1 ? up(k) : k)), s = []; for (let x = Math.round(0.45 * w); x < 0.55 * w; x++) { const i = 4 * (y * w + x); s.push(L(p, i) - L(q, i)); } out.push(s.sort((a, b) => a - b)[s.length >> 1]); }
  ac3.group.visible = true; return out;
}, [off, at]);
// Before the sun's side of the sky it stands as far from it as the clouds of a layer have to (CLOUD_TONE; it was a pale ghost, 2 to 5). On every side the rain and the foot of the cloud
// are darker than the horizon, so that base and ground hang together and the tower stands on no pale band (the rain was 3 to 4 darker; STORM_FOOT is ours, ค่าประมาณ)
const STORM_FOOT = 6;
async function stormSeen(page, tag) {
  const got = await stormStrip(page, 0, [0, 1, 2, 3, 4, 5, 6, 7].map((k) => 0.41 + 0.07 * k)), f = (a) => a.map((x) => x.toFixed(1)).join(', ');
  const msg = `${tag}, a storm before the sun's side of the sky at noon, L* from foot to top: ${f(got)}`; if (got.every((x) => Math.abs(x) > CLOUD_TONE)) logs.push(msg); else fail(msg);
  for (const [name, off] of [['toward the sun', 0], ['across', 90], ['away from it', 180]]) {
    const foot = await stormStrip(page, off, [150, 300, 750]), m = `${tag}, the foot of a storm at noon ${name}, L* of the rain at 150 and 300 m and of the cloud over its base: ${f(foot)}`; if (foot.every((x) => x < -STORM_FOOT)) logs.push(m); else fail(m);
  }
}
// What a storm that no thunder brings near changes of the view "storm" by more than 3 L*, at noon in 13 km of visibility: a CB under a closed layer, a CB and a TCU alone. The few
// clouds of the storm's own group are left out: one of them may pass before it at any time. Measured on 2026-12-24 in the wide picture of this window: 6.7, 11.3 and 3.8 %;
// 0.8, 6.9 and 0.1 % while they stood 20 to 30 km off. The limits are no goal: a storm that fills the view is as wrong
async function stormShare(page, report, tag) {
  for (const [clouds, least] of [['FEW018CB BKN080', 5], ['FEW018CB', 9], ['FEW020TCU', 1.2]]) {
    await report(page, `21008KT 9999 ${clouds} 31/24 Q1009`, 720);
    const [got, km] = await ev(page, async () => {
      const a = __app, { sky, renderer, scene, camera, ac3 } = a, wait = () => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); a.setWeather({ ...a.app.wxs, visibility_m: 13000 }); a.setView('storm', true); await wait(); ac3.group.visible = false;
      const gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, cb = sky.clouds.cb, cells = cb.cells, few = sky.clouds.layers[0].mesh, lin = Float64Array.from({ length: 256 }, (_, b) => (b / 255 <= 0.04045 ? b / 255 / 12.92 : ((b / 255 + 0.055) / 1.055) ** 2.4)), L = (d, i) => { const Y = 0.2126 * lin[d[i]] + 0.7152 * lin[d[i + 1]] + 0.0722 * lin[d[i + 2]]; return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
      few.visible = false; const [p, q] = [cells, []].map((c) => { cb.set(c); renderer.toneMappingExposure = sky.state.exposure; sky.updateLuts(camera); sky.clouds.draw(camera, 0); renderer.render(scene, camera); const d = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; }); cb.set(cells); few.visible = ac3.group.visible = true;
      let n = 0; for (let i = 0; i < p.length; i += 4) n += Math.abs(L(p, i) - L(q, i)) > 3; return [(400 * n) / p.length, cells[0].dist_m / 1000];
    });
    const msg = `${tag}, ${clouds} at noon in 13 km: the storm, ${km.toFixed(1)} km off, changes ${got.toFixed(1)} % of the view of it`; if (got > least && got < 60) logs.push(msg); else fail(msg);
  }
}
// The storm of the evening scene stands 12 km off behind two layers and the haze, in the dark: its lightning has to show, from the button that looks at the storm and from the approach, and may
// not fill the picture. The share of the pixels that a flash at its brightest changes by more than 8 levels (it was 0.1 %)
async function flashSeen(page, tag) {
  for (const v of ['storm', 'approach']) {
    const got = await ev(page, async (v) => {
      __app.setView(v, true); await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))); const { sky, renderer, scene, camera } = __app, gate = sky.clouds.cb.gate, gl = renderer.getContext(), w = gl.drawingBufferWidth, h = gl.drawingBufferHeight, out = [];
      for (const k of [0, 1]) { gate.at = () => ({ k, x: 0.2, y: 0.35 }); sky.updateLuts(camera); sky.clouds.draw(camera); renderer.render(scene, camera); const d = new Uint8Array(4 * w * h); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); out.push(d); }
      delete gate.at; let n = 0; for (let i = 0; i < out[0].length; i += 4) n += Math.max(...[0, 1, 2].map((k) => Math.abs(out[0][i + k] - out[1][i + k]))) > 8; return n / (w * h);
    }, v);
    const msg = `${tag}, a flash of the storm of the evening scene lights ${(100 * got).toFixed(1)} % of the view ${v}`; if (got > 0.02 && got < 0.5) logs.push(msg); else fail(msg);
  }
}

async function skyChecks(page, tag) {
  if (await ev(page, () => !!__app.sky.lut)) { await skyTables(page, tag); await skyProbe(page, tag); await cloudProbe(page, tag); } else fail(`${tag}: the page drew the analytic sky`);
}

// The levers and the screens of the pilot's seat, joined up by the page (plan of the live cockpit): with the mouse of the browser the flap
// lever of the trainer is clicked one detent down and then drawn to the landing flaps, and the screens change while the flight runs
async function seatWorks(page, tag, draw = true) {   // draw: false in the set of every pull request, to save time
  const t0 = Date.now(); await page.setViewportSize({ width: 700, height: 480 });   // a small picture: the software renderer takes its time for every step of the mouse
  const was = await ev(page, async () => { const a = __app; a.setMode('train'); if (a.app.train.state !== 'setup') document.querySelector('#btnSetup').click(); a.setType('trainer'); await a.ac3.dressed; Object.assign(a.app.train, { pilot: 'man', start: 'clean', dist: 9260, warp: 0 }); a.app.lookSaid = a.app.cueSaid = true; a.startFlight(); a.setTrainCam('cockpit'); a.app.train.warp = 0; return a.ac3.cockpit ? a.app.flight.lever.flap : null; });
  if (was === null) return void fail(`${tag}: the trainer has no working cockpit`);
  // where the page itself finds the lever in the picture (__app.leverAt), pressed on the side that means one detent further down
  const find = async (side) => { await frames(page, 2); return ev(page, (side) => { const a = __app, r = document.querySelector('#gl').getBoundingClientRect(), on = []; for (let y = 8; y < r.height; y += 14) for (let x = 8; x < r.width; x += 14) { const g = a.leverAt(x, y); if (g && g.id === 'flaps' && (!side || g.side === side) && document.elementFromPoint(r.left + x, r.top + y)?.id === 'gl') on.push([r.left + x, r.top + y]); } const way = a.ac3.cockpit.travel('flaps', a.camera, r.width, r.height); return on.length ? { at: on[on.length >> 1], n: on.length, way } : null; }, side); };
  const lever = () => ev(page, () => [__app.app.flight.lever.flap, __app.app.flight.ac.cmd.flaps]);
  await frames(page, 2);   // the first frame of a new flight looks ahead again, and on a slow machine it comes late
  await ev(page, () => { const L = __app.look; L.preset('levers'); L.settle(); });
  const a = await find(1); if (!a) return void fail(`${tag}: no flap lever to click in the look at the levers`);
  await page.mouse.click(...a.at); await frames(page, 2); const clicked = await lever(); if (clicked[0] !== was + 1 || !(clicked[1] > 0)) fail(`${tag}: a click on the flap lever left it at detent ${clicked[0]} (from ${was})`);
  let drawn = null; if (draw) {
    const b = await find(0); if (!b || !b.way) return void fail(`${tag}: no flap lever to draw`);
    await page.mouse.move(...b.at); await page.mouse.down(); await page.mouse.move(b.at[0] + b.way.x * 1.1, b.at[1] + b.way.y * 1.1); await page.mouse.up(); await frames(page, 2);
    drawn = await lever(); if (drawn[1] !== 1) fail(`${tag}: the flap lever drawn to its end stands at detent ${drawn[0]}`);
  }
  const sums = () => ev(page, () => __app.ac3.cockpit.screens.map((s) => { const c = Object.assign(document.createElement('canvas'), { width: 128, height: 128 }).getContext('2d', { willReadFrequently: true }); c.drawImage(s.ctx.canvas, 0, 0, 128, 128); const d = c.getImageData(0, 0, 128, 128).data; let h = 0; for (let i = 0; i < d.length; i += 4) h = (h * 31 + d[i] * 3 + d[i + 1] * 5 + d[i + 2]) | 0; return h; }));
  await ev(page, () => { __app.look.preset('panel'); __app.look.settle(); __app.app.train.warp = 1; }); await frames(page, 2); const s0 = await sums(), f0 = await ev(page, () => __app.app.flight.ac.t); await frames(page, 4); const s1 = await sums(), f1 = await ev(page, () => __app.app.flight.ac.t), live = s0.filter((v, i) => v !== s1[i]).length;
  if (!live) fail(`${tag}: none of the ${s0.length} screens changed in ${(f1 - f0).toFixed(1)} s of flight`);
  await ev(page, () => { __app.app.train.warp = 0; }); logs.push(`${tag}: flap lever ${was} → ${clicked[0]} by a click${drawn ? ` → ${drawn[0]} drawn` : ''}, ${live} of ${s0.length} screens live (${((Date.now() - t0) / 1000).toFixed(1)} s)`);
}
// What stands over the picture in the pilot's seat has its own place: no box of one group lies on another's, nor outside the picture
async function seatPlaces(page, tag) {
  const bad = await ev(page, () => {
    const V = document.querySelector('#viewport').getBoundingClientRect(), L = document.querySelector('#looks').getBoundingClientRect(), B = [], add = (n, e, clip) => { if (!e || !e.checkVisibility({ visibilityProperty: true })) return; const r = e.getBoundingClientRect(), x0 = clip ? Math.max(r.left, L.left) : r.left, x1 = clip ? Math.min(r.right, L.right) : r.right; if (x1 - x0 > 4) B.push([n, x0, r.top, x1, r.bottom]); }, out = [];
    for (const q of ['#levers', '#instr', '#circ', '#thrRail', '#btnTrimUp', '#btnTrimDn', '#dock', '#fma', '.vp-actions', '#viewName', '#stick']) add(q, document.querySelector(q)); for (const b of document.querySelectorAll('#looks button')) add('looks', b, true);
    B.forEach((b, i) => { if (b[1] < V.left - 1 || b[3] > V.right + 1 || b[2] < V.top - 1 || b[4] > V.bottom + 1) out.push(`${b[0]} runs out of the picture`); for (const c of B.slice(i + 1)) if (b[0] !== c[0] && Math.min(b[3], c[3]) - Math.max(b[1], c[1]) > 1 && Math.min(b[4], c[4]) - Math.max(b[2], c[2]) > 1) out.push(`${b[0]} on ${c[0]}`); });
    return [...new Set(out)];
  });
  if (bad.length) fail(`${tag}: ${bad.join(', ')}`);
}

const SHOTS = {
  async ci(b) {
    await withPage(b, { width: 960, height: 600 }, async (page) => {
      // the shaders of the sky against its functions in this tree: not on the build of another one (--dist, the base of a pull request)
      if (!distArg) await skyChecks(page, 'medium');
      if (!distArg) await cloudBase(page, 'medium', [['9999 OVC008', [800]], ['9999 FEW018 SCT040 BKN080', [1800]]]);
      await shot(page, 'c1-overview.png');
      await ev(page, () => { __app.setView('runway', true); }); await shot(page, 'c2-runway.png');
      await ev(page, () => { __app.setMode('train'); __app.startFlight(); const f = __app.app.flight; while (f.ac.t < 92) f.tick(f.dt); __app.setTrainCam('chase'); });
      await shot(page, 'c3-train-chase.png');
      await ev(page, evening); await ev(page, () => { __app.setMode('explore'); __app.setView('approach', true); });
      await frames(page, 4); await shot(page, 'c4-night-approach.png');
      if (!distArg) await seatWorks(page, 'medium', false);
    });
    await withPage(b, { width: 390, height: 844 }, async (page) => { await shot(page, 'c5-phone.png'); });
  },
  // visibility (MOR) by day and at night; the choices below 5 km exist only from plan B9 on
  async vis(b) {
    await withPage(b, { width: 960, height: 600 }, async (page) => {
      await ev(page, () => __app.setView('runway', true));
      for (const [label, name] of [['20 กม.', 'v1-runway-20km'], ['5 กม.', 'v2-runway-5km'], ['3 กม.', 'v3-runway-3km'], ['500 ม.', 'v4-runway-500m']]) await visShot(page, label, name + '.png');
      await ev(page, () => __app.setView('overview', true)); await visShot(page, '10 กม.', 'v5-overview-10km.png');
      await ev(page, () => { __app.setMode('train'); __app.startFlight(); const f = __app.app.flight; while (f.ac.t < 92) f.tick(f.dt); __app.setTrainCam('chase'); });
      await visShot(page, '1.5 กม.', 'v6-chase-1500m.png');
      await ev(page, evening); await ev(page, () => { __app.setMode('explore'); __app.setView('approach', true); });
      await visShot(page, '5 กม.', 'v7-night-approach-5km.png'); await visShot(page, '500 ม.', 'v8-night-approach-500m.png');
    });
  },
  // the weather panel (plans B10, B11) through its own buttons: the scenes, a METAR printed in 04-weather.md §3.2. The clicks
  // are made in the page: Playwright's own waits for still frames, which the software renderer may not give it in 30 s
  async wx(b) {
    const tap = (page, sel) => ev(page, (s) => document.querySelector(s).click(), sel), card = (page, host, id) => tap(page, `#${host} [data-scene="${id}"]`), show = (page, sel, block = 'start') => ev(page, ([s, block]) => document.querySelector(s).scrollIntoView({ block }), [sel, block]);
    await withPage(b, { width: 1366, height: 900 }, async (page) => {
      for (const [i, id, view] of [[1, 'cool_jan_morning_haze', 'overview'], [2, 'fog_feb_dawn', 'runway'], [3, 'ts_sep_evening', 'approach'], [4, 'hot_apr_afternoon', 'overview']]) {
        await card(page, 'wxExplore', id); await ev(page, (v) => __app.setView(v, true), view); await show(page, '#wxExplore');
        await frames(page, 6); await shot(page, `w${i}-${id}.png`);
      }
      await tap(page, '#wxExplore summary');
      await page.fill('#wxExplore textarea', 'VTBD 010500Z VRB05G16KT 9999 FEW020 33/23 Q1007 NOSIG'); await tap(page, '#wxExplore details button');
      await show(page, '#wxExplore textarea'); await frames(page, 6); await shot(page, 'w5-metar.png');
      await ev(page, () => __app.setMode('train')); await card(page, 'wxTrain', 'fog_feb_dawn');
      await show(page, '#wxTrain'); await shot(page, 'w6-train-weather.png'); await show(page, '#brief', 'end'); await shot(page, 'w7-train-brief.png');
      // 1 km before the threshold, where the RVR of the report (400 m) still hides the runway
      await ev(page, () => { __app.startFlight(); const f = __app.app.flight; while (f.ac.air.s < -1000 && f.ac.t < 300) f.tick(f.dt); __app.app.train.warp = 0; document.querySelector('#toast').style.visibility = 'hidden'; __app.setTrainCam('cockpit'); });   // held still, without the message of the pause
      await frames(page, 6); await shot(page, 'w8-fog-cockpit-1km.png');
      await ev(page, () => { const f = __app.app.flight; while (f.ac.air.s < -350 && f.ac.t < 300) f.tick(f.dt); }); await frames(page, 6); await shot(page, 'w9-fog-cockpit-350m.png');
    });
    await withPage(b, { width: 390, height: 844 }, async (page) => {
      await card(page, 'wxExplore', 'ts_sep_evening'); await tap(page, '#wxExplore summary'); await frames(page, 4); await shot(page, 'w10-phone-explore.png', true);
      await ev(page, () => __app.setMode('train')); await shot(page, 'w11-phone-train.png', true);
    });
  },
  // the physical sky (plan P6): its tables, then the same three views at four hours and two visibilities, fog, and dusk at −4°. On
  // 15 February the sun stands at 4° at 07:00, 62° at 12:00, 2.4° at 18:10 and −4° at 18:36.
  async sky(b) {
    const at = (page, min, view) => ev(page, ([min, view]) => { const a = __app; a.app.date = a.makeDate(2026, 1, 15, min); a.applyTime(); a.setView(view, true); }, [min, view]);
    const settle = (page) => ev(page, () => { __app.renderer.toneMappingExposure = __app.sky.state.exposure; });    // the eye's slow change done at once
    await withPage(b, { width: 960, height: 600 }, async (page) => {
      if (await ev(page, () => 'lut' in __app.sky)) await skyChecks(page, 'medium'); else logs.push('skip the tables: this build has none');
      const VIEWS = ['overview', 'approach', 'runway'], go = async (label, min, views, name) => {
        if (!(await ev(page, setVis, label))) { logs.push(`skip ${name}: no ${label} in this build`); return; }
        for (const v of views) { await at(page, min, v); await frames(page, 2); await settle(page); await shot(page, `s-${name}-${v}.png`); }
      };
      for (const [label, km] of [['20 กม.', '20km'], ['5 กม.', '5km']]) for (const [min, h] of [[420, '0700'], [720, '1200'], [1090, '1810'], [1260, '2100']]) await go(label, min, VIEWS, `${km}-${h}`);
      await go('500 ม.', 720, ['runway'], '500m-1200'); await go('500 ม.', 1260, ['approach'], '500m-2100');
      await go('20 กม.', 1116, VIEWS, '20km-dusk');
    });
    await withPage(b, { width: 640, height: 400 }, async (page) => { if (await ev(page, () => 'lut' in __app.sky)) await skyChecks(page, 'high'); }, 'high');
  },
  // the clouds of a report (plan P7): their base measured in the picture at every level, then what a trainee sees
  async cloud(b) {
    const has = (page) => ev(page, () => !!__app.controls && !!document.querySelector('[data-base]')), settle = (page) => ev(page, () => { __app.renderer.toneMappingExposure = __app.sky.state.exposure; });
    const size = { width: 960, height: 600 }, snap = async (page, name) => { await frames(page, 4); await settle(page); await shot(page, name + '.png'); };
    const scene = (page, id) => ev(page, (id) => document.querySelector(`#wxExplore [data-scene="${id}"]`).click(), id), view = (page, v) => ev(page, (v) => __app.setView(v, true), v);
    const report = (page, text, min) => ev(page, ([text, min]) => { const a = __app; a.setWeather(a.readReport('VTBD 150500Z ' + text).state); if (min != null) { a.app.date = a.makeDate(2026, 1, 15, min); a.applyTime(); } }, [text, min]);
    const stand = (page, p, t, fov = 50) => ev(page, ([p, t, fov]) => { const { camera, controls } = __app; __app.setView('runway', true); controls.maxPolarAngle = Math.PI; camera.position.set(...p); controls.target.set(...t); camera.fov = fov; camera.updateProjectionMatrix(); }, [p, t, fov]);
    // the cockpit on the way down through `ft` of height, the aircraft held there
    const cockpit = (page, ft) => ev(page, (ft) => { const a = __app; a.setMode('train'); a.app.train.dist = 9260; a.startFlight(); const f = a.app.flight; while (f.ac.air.h > ft * 0.3048 && f.ac.t < 300) f.tick(f.dt); a.app.train.warp = 0; a.setTrainCam('cockpit'); }, ft);
    const back = (page) => ev(page, () => { __app.setMode('explore'); });
    let ok = true;
    for (const q of ['low', 'high', 'medium']) await withPage(b, size, async (page) => {
      if (!(ok = await has(page))) { if (q === 'low') logs.push('skip the bases: this build has no cloud layers of a report'); return; }
      await cloudBase(page, q, q === 'low' ? BASES.map(([sky, [low], rule]) => [sky, [low], rule]) : q === 'high' ? BASES.slice(3, 5) : BASES);
      if (q === 'medium') return;
      await snap(page, `k-${q}-default`);
      await report(page, '21008KT 9999 FEW018 SCT040 BKN080 31/23 Q1009', 720); await view(page, 'runway'); await snap(page, `k-${q}-3layers`);
      await report(page, '21008KT 9999 TS FEW018CB SCT030 31/24 Q1009', 720); await view(page, 'approach'); await snap(page, `k-${q}-cb`);
    }, q);
    if (!ok) return;
    await withPage(b, size, async (page) => {
      for (const v of ['overview', 'approach', 'runway']) { await view(page, v); await snap(page, `k1-default-${v}`); }
      for (const [i, id] of ['cool_jan_morning_haze', 'fog_feb_dawn', 'ts_sep_evening', 'hot_apr_afternoon'].entries()) {
        await scene(page, id); for (const v of ['overview', 'approach']) { await view(page, v); await snap(page, `k${i + 2}-${id}-${v}`); }
        await cockpit(page, 1000); await snap(page, `k${i + 2}-${id}-cockpit-1000ft`); await back(page);
      }
      await report(page, '21008KT 9999 OVC008 27/25 Q1009', 720);
      for (const [name, y] of [['below', 60], ['in', 300], ['above', 900]]) { await stand(page, [0, y, 1500], [0, y - 60, -1500], 60); await snap(page, `k6-ovc008-${name}`); }
      await cockpit(page, 780); await snap(page, 'k6-ovc008-cockpit-780ft'); await back(page); if (!distArg) await chaseShown(page, 'medium');
      await report(page, '21008KT 9999 FEW018 SCT040 BKN080 31/23 Q1009', 720);
      for (const v of ['overview', 'approach', 'runway']) { await view(page, v); await snap(page, `k7-3layers-${v}`); }
      // toward the storm, from 60 m up: noon, a sun of 4 degrees, night, and night in a flash
      for (const [name, min] of [['noon', 720], ['dusk', 1080], ['night', 1260]]) {
        await report(page, '21008KT 9999 VCTS FEW018CB FEW040 31/24 Q1009', min);
        const c = await ev(page, () => __app.app.clouds.cells[0]); if (!c) { fail('no CB in the scene of FEW018CB'); break; }
        await stand(page, [0, 60, 0], [c.e, 0.4 * c.top_m, -c.n], 60); await snap(page, `k8-cb-${name}`); if (name === 'noon' && !distArg) await stormFar(page, 'medium', CB_FAR);
      }
      await ev(page, () => { const g = __app.sky.clouds.cb.gate; g.at = () => ({ k: 0.8, x: 0.2, y: 0.45 }); }); await snap(page, 'k8-cb-night-flash');
      if (!distArg) { await ev(page, () => { delete __app.sky.clouds.cb.gate.at; }); await report(page, '21008KT 9999 VCTS FEW018CB 31/24 Q1009', 720); await stormSeen(page, 'medium'); await stormShare(page, report, 'medium'); await scene(page, 'ts_sep_evening'); await flashSeen(page, 'medium'); }
    });
    // a device that draws into no half floats: the analytic sky, and the storms in bytes
    if (!distArg) await withPage(b, size, async (page) => {
      if (await ev(page, () => !!__app.sky.lut)) return fail('the physical sky without half floats');
      await report(page, '21008KT 9999 VCTS FEW018CB FEW040 31/24 Q1009', 720); const c = await ev(page, () => __app.app.clouds.cells[0]); await stand(page, [0, 60, 0], [c.e, 0.4 * c.top_m, -c.n], 60); await snap(page, 'k9-bytes-cb'); await stormFar(page, 'no half floats', CB_FAR);
    }, 'medium', NO_HALF);
  },
  // plan P1: each quality level at the same views by day and at night, then the frame meter where space is short. The meter's
  // own numbers are SwiftShader's, so they say nothing about a real machine: these images are for the layout
  async quality(b) {
    const { QUALITY_BUILT } = (await import('./harness.mjs')).M;
    for (const q of ['low', 'medium', 'high']) await withPage(b, { width: 960, height: 600 }, async (page) => {
      const c = await ev(page, () => ({ q: __app.app.q, sky: 'lut' in __app.sky ? (__app.sky.lut ? 'lut' : 'analytic') : undefined, buildings: __app.city.bldCount, trees: __app.city.trees, parked: __app.city.parked.length, triangles: __app.renderer.info.render.triangles }));
      logs.push(JSON.stringify(c));
      if (c.sky && !QUALITY_BUILT[q].includes('sky:' + c.sky)) fail(`${q}: the page drew the ${c.sky} sky`);
      await shot(page, `q1-${q}-day.png`);
      await ev(page, evening); await frames(page, 6); await shot(page, `q2-${q}-night.png`);
      await ev(page, () => __app.setView('terminal', true)); await frames(page, 4); await shot(page, `q3-${q}-night-terminal.png`);
    }, q);
    // desktop Chrome reports GPU times, so the browser of this set does too (GPU_ARGS); phones do not, so there the page gets none
    const noGpuTime = () => { const P = WebGL2RenderingContext.prototype, get = P.getExtension; P.getExtension = function (n) { return n === 'EXT_disjoint_timer_query_webgl2' ? null : get.call(this, n); }; };
    const meterOn = () => document.querySelector('#chkMeter').click(), report = () => document.querySelector('.meter button').click();
    const fly = (cam) => { const a = __app; a.setMode('train'); a.app.train.pilot = 'man'; a.startFlight(); const f = a.app.flight; while (f.ac.t < 40) f.tick(f.dt); a.app.train.warp = 0; a.setTrainCam(cam); };
    // a picture small enough for the software renderer to stay under the meter's 1 s per frame, then the report by itself
    const measure = async (page, name) => { await ev(page, report); await page.waitForSelector('.mrep', { timeout: 120000 }); await shot(page, name); };
    await withPage(b, { width: 1366, height: 820 }, async (page) => {
      await ev(page, () => { __app.selectSpot('papi', true); document.querySelector('#btnShot').hidden = false; document.querySelector('#segQ').scrollIntoView({ block: 'center' }); });
      await ev(page, meterOn); await frames(page, 24); await shot(page, 'q4-meter-explore.png');
      const got = await ev(page, () => Object.fromEntries([...document.querySelectorAll('.meter [data-k]')].map((c) => [c.dataset.k, c.querySelector('b').textContent])));
      for (const k of ['frame', 'script', 'gpu', 'weather']) if (!/^\d/.test(got[k] ?? '')) fail(`the meter shows no ${k}: ${JSON.stringify(got)}`);
      await ev(page, fly, 'cockpit'); await frames(page, 6); await shot(page, 'q5-meter-cockpit.png');
      await ev(page, () => __app.setTrainCam('chase')); await frames(page, 6); await shot(page, 'q6-meter-chase.png');
    });
    // 390 × 664: what the browser's own bars leave of a phone 844 px high, so the picture is 412 px high and the room is short
    await withPage(b, { width: 390, height: 664 }, async (page) => {
      await ev(page, noGpuTime); await ev(page, meterOn); await ev(page, () => __app.selectSpot('papi', true)); await frames(page, 8); await shot(page, 'q7-phone-explore.png');
      await measure(page, 'q8-phone-report.png');
      await ev(page, () => document.querySelector('.mrep .ghost').click()); await ev(page, fly, 'cockpit'); await frames(page, 6); await shot(page, 'q9-phone-cockpit.png');
      // the HUD's localizer scale stands clear above the camera buttons, which the meter has moved up, and the looks over them (hudLocY in 80-hud.js)
      const lit = await ev(page, () => { const h = document.querySelector('#hud'), k = h.width / h.clientWidth, top = Math.min(...['#dock', '#looks'].map((q) => document.querySelector(q)).filter((x) => x && !x.hidden).map((x) => x.offsetTop)), x = h.clientWidth / 2 - 42, n = (y0, y1) => { const im = h.getContext('2d').getImageData(x * k, y0 * k, 84 * k, (y1 - y0) * k).data; let c = 0; for (let i = 3; i < im.length; i += 4) if (im[i] > 100) c++; return c; }; return [n(h.clientHeight * 0.6, top), n(top, h.clientHeight)]; });
      if (!(lit[0] > 60) || lit[1]) fail(`the localizer scale is not above the camera buttons (lit pixels above and on them: ${lit})`);
      await ev(page, () => document.querySelector('#btnFs').click()); await frames(page, 6); await shot(page, 'q10-phone-full.png');
    }, 'low');
    await withPage(b, { width: 844, height: 390 }, async (page) => {
      await ev(page, noGpuTime); await ev(page, meterOn); await ev(page, () => { document.querySelector('#btnFs').click(); __app.selectSpot('papi', true); }); await frames(page, 8); await shot(page, 'q11-landscape-explore.png');
      await measure(page, 'q12-landscape-report.png');
      await ev(page, () => document.querySelector('.mrep .ghost').click()); await ev(page, fly, 'cockpit'); await frames(page, 6); await shot(page, 'q13-landscape-cockpit.png');
      await ev(page, () => __app.setTrainCam('chase')); await frames(page, 6); await shot(page, 'q14-landscape-chase.png');
    }, 'low');
  },
  async cockpit(b) {
    const seat = (o) => { const a = __app; a.app.lookSaid = true; a.app.train.pilot = 'man'; a.app.train.dist = 9260; a.app.train.start = o.start || 'land'; Object.assign(a.app.train, { assist: !o.direct, autoThr: !o.direct, scene: o.scene || 'straight' }); a.startFlight(); const f = a.app.flight; while (f.ac.t < 3) f.tick(f.dt); a.app.train.warp = 0; };
    const sit = async (page, id) => { await ev(page, async (id) => { const a = __app; a.setMode('train'); if (a.app.train.state !== 'setup') document.querySelector('#btnSetup').click(); if (!document.querySelector('#chkExp').checked) document.querySelector('#chkExp').click(); while (!a.TYPES[id]?.card) await new Promise((r) => setTimeout(r, 100)); a.setType(id); await a.ac3.dressed; await a.ac3.typeReady; }, id); };
    const look = async (page, id, name) => { if (!(await ev(page, (id) => { const L = __app.look; if (!L.preset(id)) return false; L.settle(); return true; }, id))) return void logs.push(`skip ${name}: no look ${id}`); await frames(page, 4); await shot(page, name); };
    // the controls over the picture: with and without the helps, on the way in and in a circuit
    const places = async (page, tag) => { if (distArg) return; for (const o of [{}, { direct: true }, { scene: 'east' }, { scene: 'east', direct: true }]) { await ev(page, seat, o); await ev(page, () => { __app.setTrainCam('cockpit'); document.querySelector('#toast').classList.remove('on'); }); await frames(page, 4); await page.waitForTimeout(250); await seatPlaces(page, `${tag} ${JSON.stringify(o)}`); } };
    const hour = (h) => { const a = __app, d = a.localParts(a.app.date); a.app.date = a.makeDate(d.y, d.m, d.d, h * 60); a.applyTime(true); };
    await withPage(b, { width: 1280, height: 720 }, async (page) => {
      for (const id of ['trainer', 'c172s', 'da40_180', 'da42ng', 'atr72_600', 'b737_800', 'a320ceo', 'a320neo']) {
        await sit(page, id); await ev(page, hour, 10); await ev(page, seat, {}); if (!(await ev(page, () => !!__app.ac3.cockpit))) logs.push(`${id}: no working cockpit yet`);
        for (const l of ['home', 'panel', 'levers']) await look(page, l, `k-${id}-${l}.png`);
        await ev(page, hour, 20); await look(page, 'panel', `k-${id}-night.png`);
      }
      // the gear and the flaps on their way, from outside and on the panel
      await sit(page, 'trainer'); await ev(page, hour, 10); await ev(page, seat, { start: 'clean' });
      const moving = await ev(page, () => { const f = __app.app.flight; f.setGear(1); f.setFlap(1); const t = f.ac.t + 1.5; while (f.ac.t < t) f.tick(f.dt); const c = f.config(); return [c.gearMoving, c.flapMoving, f.ac.gearPos, c.flapDeg]; });
      if (!moving[0] || !moving[1]) fail(`the levers are not on their way after 1.5 s: ${moving}`);
      await look(page, 'panel', 'k-transit-panel.png'); await ev(page, () => __app.setTrainCam('chase')); await frames(page, 4); await shot(page, 'k-transit-chase.png');
      await places(page, '1280x720'); if (!distArg) await seatWorks(page, 'cockpit');
    }, 'medium');
    await withPage(b, { width: 390, height: 844 }, async (page) => { await sit(page, 'trainer'); await ev(page, seat, {}); for (const l of ['home', 'panel']) await look(page, l, `k-phone-${l}.png`); await places(page, '390x844'); }, 'low');
    await withPage(b, { width: 844, height: 390 }, async (page) => { await sit(page, 'c172s'); await ev(page, seat, {}); await look(page, 'home', 'k-side.png'); await sit(page, 'trainer'); await places(page, '844x390'); await sit(page, 'c172s'); await ev(page, seat, {}); await ev(page, () => document.querySelector('#btnFs').click()); await look(page, 'panel', 'k-side-full.png'); }, 'low');
  },
  async vtbd(b) {
    await withPage(b, { width: 1100, height: 680 }, async (page) => {
      const info = await ev(page, () => ({ n: __app.renderer.info.render.triangles, calls: __app.renderer.info.render.calls }));
      logs.push('render info ' + JSON.stringify(info));
      for (const v of (views || 'overview,terminal,runway,golf,rail').split(',')) { await ev(page, (v) => __app.setView(v, true), v); await shot(page, 'v-' + v + '.png'); }
    });
  },
  async explore(b) {
    await withPage(b, { width: 1366, height: 820 }, async (page) => {
      await shot(page, 'e1-overview.png');
      await ev(page, () => __app.setView('runway', true)); await shot(page, 'e2-runway.png');
      await ev(page, () => { __app.setView('apron', true); }); await shot(page, 'e3-apron.png');
      await ev(page, () => { __app.setView('papi', true); __app.selectSpot('papi'); }); await shot(page, 'e4-papi.png');
      await ev(page, evening); await ev(page, () => { __app.selectSpot(null); __app.setView('approach', true); });
      await frames(page, 4); await shot(page, 'e5-night-approach.png');
      await ev(page, () => __app.setView('overview', true)); await shot(page, 'e6-night-overview.png');
      await ev(page, () => __app.setView('terminal', true)); await shot(page, 'e7-night-terminal.png');
    });
  },
  async train(b) {
    await withPage(b, { width: 1100, height: 680 }, async (page) => {
      await ev(page, () => __app.setMode('train')); await shot(page, 't1-setup.png');
      await ev(page, () => { __app.startFlight(); const f = __app.app.flight; while (f.ac.t < 92) f.tick(f.dt); });
      await shot(page, 't2-chase.png');
      await ev(page, () => __app.setTrainCam('cockpit')); await shot(page, 't3-cockpit.png');
      await ev(page, () => { const f = __app.app.flight; while (!f.ev.td && f.ac.t < 200) f.tick(f.dt); for (let i = 0; i < 120; i++) f.tick(f.dt); __app.setTrainCam('side'); });
      await shot(page, 't4-side-td.png');
      await ev(page, () => { const f = __app.app.flight; while (f.finishedAt == null && f.ac.t < 260) f.tick(f.dt); for (let i = 0; i < 240 * 3; i++) f.tick(f.dt); __app.setTrainCam('chase'); });
      await frames(page, 6); await shot(page, 't5-result.png');
      await ev(page, evening); await ev(page, () => { const a = __app; a.startFlight(); const f = a.app.flight; while (f.ac.t < 100) f.tick(f.dt); a.setTrainCam('chase'); });
      await frames(page, 4); await shot(page, 't6-night-chase.png');
      await ev(page, () => __app.setTrainCam('cockpit')); await shot(page, 't7-night-cockpit.png');
    });
  },
  async layout(b) {
    const manual = () => { const a = __app; a.setMode('train'); a.app.train.pilot = 'man'; a.startFlight(); const f = a.app.flight; while (f.ac.t < 40) f.tick(f.dt); };
    await withPage(b, { width: 1366, height: 820 }, async (page) => { await ev(page, manual); await shot(page, 'l1-desktop-manual.png'); });
    await withPage(b, { width: 390, height: 844 }, async (page) => {
      await ev(page, manual); await shot(page, 'l2-phone-manual.png');
      await ev(page, () => { const a = __app; a.setMode('explore'); a.selectSpot('papi', true); });
      await frames(page, 8); await shot(page, 'l3-phone-papi.png');
    });
  },
  async final(b) {
    await withPage(b, { width: 1100, height: 680 }, async (page) => {
      await shot(page, 'f1-overview.png');
      await ev(page, evening); await ev(page, () => __app.setView('approach', true));
      await frames(page, 8); await shot(page, 'f2-night-approach.png');
      await ev(page, () => { __app.setView('terminal', true); }); await frames(page, 3); await shot(page, 'f3-night-terminal.png');
      await ev(page, () => { const a = __app; a.setMode('train'); a.startFlight(); const f = a.app.flight; while (f.ac.t < 100) f.tick(f.dt); a.setTrainCam('chase'); });
      await frames(page, 6); await shot(page, 'f4-night-chase.png');
    });
    await SHOTS.phone(b);
  },
  async phone(b) {
    await withPage(b, { width: 390, height: 844 }, async (page) => {
      await shot(page, 'p1-explore.png', true);
      await ev(page, () => { __app.setMode('train'); }); await shot(page, 'p2-train-setup.png', true);
      await ev(page, () => { __app.app.train.pilot = 'man'; __app.startFlight(); const f = __app.app.flight; while (f.ac.t < 30) f.tick(f.dt); });
      await shot(page, 'p3-train-fly.png');
    });
  },
  async all(b) { await SHOTS.explore(b); await SHOTS.train(b); await SHOTS.phone(b); },
};

const ch = process.env.SHOTS_CHROME;
// the software renderer has the GPU timer of desktop Chrome only as a developer extension; the page asks for it when the meter is on
const GPU_ARGS = set === 'quality' ? ['--enable-webgl-developer-extensions'] : [];
const browser = await chromium.launch({
  ...(ch === 'chrome' ? { channel: 'chrome' } : ch ? { executablePath: ch } : {}),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--enable-webgl', ...GPU_ARGS],
});
const t0 = Date.now();
try { await SHOTS[set](browser); } catch (e) { fail('harness: ' + e.message.split('\n')[0]); }
await browser.close();
logs.push(`set ${set}: ${((Date.now() - t0) / 1000).toFixed(0)} s, images in ${path.relative(ROOT, OUT) || '.'}`);
console.log(logs.join('\n'));
process.exit(failed ? 1 : 0);
