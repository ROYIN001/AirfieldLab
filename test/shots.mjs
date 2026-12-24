// Screenshots of the built page in headless Chrome with SwiftShader WebGL2.
//   node test/shots.mjs <set> [views] [--dist <dir>] [--out <dir>] [--pin <three-pin.mjs>]
//   sets: ci (the small set CI runs on every pull request, with the tables and pixels of the sky as in sky), explore, train,
//         layout, phone, final,
//         vtbd [overview,terminal,...], vis (visibility by day and night), wx (weather scenes, pasted METAR, the
//         weather in the training setup, a flight in fog, phone width), quality (the three quality levels by day and night,
//         the frame meter in explore, in a flight and on a phone), sky (the physical sky: its tables on the GPU and the pixels
//         drawn from them against the functions of src/12-skylut.js, which fails the run, and the views by hour and
//         visibility), cockpit (38 images, about 8 min: the pilot's seat of every model by day, looking ahead, at the panel and at the
//         levers, and at night; the levers on their way after a clean start; a phone upright, on its side and in full screen),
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
const SETS = ['ci', 'explore', 'train', 'layout', 'phone', 'final', 'vtbd', 'vis', 'wx', 'quality', 'sky', 'cockpit', 'all'];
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

async function open(browser, vp, quality = 'balanced') {   // the old name of medium: a build from before plan P1 (the base of a pull request) knows only this one
  const ctx = await browser.newContext({ viewport: vp, deviceScaleFactor: 1, hasTouch: vp.width < 700, isMobile: false });
  await ctx.addInitScript((q) => { try { localStorage.setItem('afl-quality', q); } catch (e) {} }, quality);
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
    if (t === 'error') fail(s); else if (t === 'warning' && !/GPU stall|GL Driver Message/.test(s)) logs.push(s);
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
async function withPage(browser, vp, fn, quality) { const page = await open(browser, vp, quality); try { await fn(page); } finally { await page.context().close(); } }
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

// Clouds against the sky in their gaps, on the screen in 20 km at noon, 15:00 and 17:30 of 15 February, at the covers 'มาก' and 'ครึ้ม' of the slider:
// the spread of the lightness L* (CIE 1976) that the clouds add to or take from the dome behind them, from the 5th to the 95th of a hundred pixels.
// Seen low over the runway, where the sky is palest. CLOUD_TONE is ours (ค่าประมาณ), just under the least measured, 7.0 along 21R (medium at 15:00 and
// the small picture of high at 17:30, both 'มาก'); along 03L 14 to 22. Before skyBesideK (39-skylut.js) raised
// the contrast against a bright sky, 'มาก' gave about 4 along 21R at 15:00 and 2.5 at 17:30: a sky that looked empty all afternoon.
const CLOUD_TONE = 6.5;
async function cloudProbe(page, tag) {
  const { dirOf } = await import('./lib/skymc.mjs'), got = [];
  for (const [time, el, az] of [['12:00', 62, 173], ['15:00', 44.7, 236], ['17:30', 11.5, 254]]) got.push(...await ev(page, async ({ sun, views }) => {
    const THREE = await import('three'), { sky, camera, renderer } = __app, gl = renderer.getContext(), U = sky.cloudMat.uniforms.uCloud.value, was = [sky.visibility, sky.cloudCover, sky.state.sunDir, renderer.toneMappingExposure, U.z, U.w, renderer.getRenderTarget(), renderer.shadowMap.autoUpdate], cam = camera.clone(), s = new THREE.Scene();
    sky.setWeather({ visibility: 20000 }); sky.setSunDir(sun); renderer.toneMappingExposure = sky.state.exposure; renderer.shadowMap.autoUpdate = false; U.z = U.w = 0;
    const { x: w, y: h } = renderer.getDrawingBufferSize(new THREE.Vector2()), dome = new THREE.Mesh(sky.dome.geometry, sky.mat), clouds = new THREE.Mesh(sky.clouds.geometry, sky.cloudMat);
    dome.scale.setScalar(4000); dome.renderOrder = -1; clouds.rotation.x = -Math.PI / 2; clouds.position.y = 1700; dome.frustumCulled = clouds.frustumCulled = false;
    cam.clearViewOffset(); cam.position.set(0, 2, 0); cam.fov = 20; cam.aspect = w / h; cam.near = 1; cam.far = 1e5; cam.updateProjectionMatrix();
    const lin = (b) => { const v = b / 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; }, L = (d, i) => { const Y = 0.2126 * lin(d[i]) + 0.7152 * lin(d[i + 1]) + 0.0722 * lin(d[i + 2]); return Y > 0.008856 ? 116 * Math.cbrt(Y) - 16 : 903.3 * Y; };
    const draw = (...o) => { s.clear(); s.add(...o); renderer.setRenderTarget(null); renderer.render(s, cam); const d = new Uint8Array(w * h * 4); gl.readPixels(0, 0, w, h, gl.RGBA, gl.UNSIGNED_BYTE, d); return d; };
    const out = views.flatMap((f) => { cam.lookAt(f[0], f[1] + 2, f[2]); sky.lut.update(cam); const a = draw(dome); return [0.5, 0.68].map((cloud) => { sky.setWeather({ cloud }); const b = draw(dome, clouds), q = []; for (let i = 0; i < a.length; i += 4 * 7) q.push(L(b, i) - L(a, i)); q.sort((x, y) => x - y); return q[Math.floor(0.95 * q.length)] - q[Math.floor(0.05 * q.length)]; }); });
    s.clear(); [, , , renderer.toneMappingExposure, U.z, U.w] = was; renderer.setRenderTarget(was[6]); renderer.shadowMap.autoUpdate = was[7]; sky.setWeather({ visibility: was[0], cloud: was[1] }); sky.setSunDir(was[2]);
    return out;
  }, { sun: dirOf(el, az), views: [dirOf(12, 207), dirOf(12, 27)] }).then((q) => [0, 1].map((i) => [`${time} ${['มาก', 'ครึ้ม'][i]}`, q[i], q[i + 2]])));
  const msg = `${tag}, L* between cloud and gap along 21R / 03L: ${got.map(([what, ...x]) => `${what} ${x.map((x) => x.toFixed(1)).join(' / ')}`).join(', ')}`;
  if (got.every(([, ...x]) => x.every((x) => x > CLOUD_TONE))) logs.push(msg); else fail(msg);
}

async function skyChecks(page, tag) {
  if (await ev(page, () => !!__app.sky.lut)) { await skyTables(page, tag); await skyProbe(page, tag); await cloudProbe(page, tag); } else fail(`${tag}: the page drew the analytic sky`);
}

const SHOTS = {
  async ci(b) {
    await withPage(b, { width: 960, height: 600 }, async (page) => {
      // the shaders of the sky against its functions in this tree: not on the build of another one (--dist, the base of a pull request)
      if (!distArg) await skyChecks(page, 'medium');
      await shot(page, 'c1-overview.png');
      await ev(page, () => { __app.setView('runway', true); }); await shot(page, 'c2-runway.png');
      await ev(page, () => { __app.setMode('train'); __app.startFlight(); const f = __app.app.flight; while (f.ac.t < 92) f.tick(f.dt); __app.setTrainCam('chase'); });
      await shot(page, 'c3-train-chase.png');
      await ev(page, evening); await ev(page, () => { __app.setMode('explore'); __app.setView('approach', true); });
      await frames(page, 4); await shot(page, 'c4-night-approach.png');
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
      const lit = await ev(page, () => { const h = document.querySelector('#hud'), k = h.width / h.clientWidth, top = Math.min(...['#dock', '#looks'].map((q) => document.querySelector(q)).filter((x) => x && !x.hidden).map((x) => x.offsetTop)), x = h.clientWidth / 2 - 42, n = (y0, y1) => { const im = h.getContext('2d').getImageData(x * k, y0 * k, 84 * k, (y1 - y0) * k).data; let c = 0; for (let i = 3; i < im.length; i += 4) if (im[i] > 100) c++; return c; }; return [n(h.clientHeight * 0.6, top - 5), n(top - 5, h.clientHeight)]; });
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
    const seat = (o) => { const a = __app; a.app.lookSaid = true; a.app.train.pilot = 'man'; a.app.train.dist = 9260; a.app.train.start = o.start || 'land'; a.startFlight(); const f = a.app.flight; while (f.ac.t < 3) f.tick(f.dt); a.app.train.warp = 0; };
    const sit = async (page, id) => { await ev(page, async (id) => { const a = __app; a.setMode('train'); if (a.app.train.state !== 'setup') document.querySelector('#btnSetup').click(); if (!document.querySelector('#chkExp').checked) document.querySelector('#chkExp').click(); while (!a.TYPES[id]?.card) await new Promise((r) => setTimeout(r, 100)); a.setType(id); await a.ac3.dressed; await a.ac3.typeReady; }, id); };
    const look = async (page, id, name) => { if (!(await ev(page, (id) => { const L = __app.look; if (!L.preset(id)) return false; L.settle(); return true; }, id))) return void logs.push(`skip ${name}: no look ${id}`); await frames(page, 4); await shot(page, name); };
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
    }, 'medium');
    await withPage(b, { width: 390, height: 844 }, async (page) => { await sit(page, 'trainer'); await ev(page, seat, {}); for (const l of ['home', 'panel']) await look(page, l, `k-phone-${l}.png`); }, 'low');
    await withPage(b, { width: 844, height: 390 }, async (page) => { await sit(page, 'c172s'); await ev(page, seat, {}); await look(page, 'home', 'k-side.png'); await ev(page, () => document.querySelector('#btnFs').click()); await look(page, 'panel', 'k-side-full.png'); }, 'low');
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
