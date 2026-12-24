// The 737-800's own screens (src/83-panel-boeing.js, pnBoeing in src/24-panel.js) against the aircraft's state vector and its card: what the speed tape's bars
// say, flaps, slat lights and gear lights while they travel, the engines' figures, the mode line and the lit switches, the next waypoint. Drawn on the
// stand-in of test/lib/panel.mjs; test/panel.test.mjs already draws every screen for every type. The logic is cited in the head of the file under test
// (stick shaker and placard bars, slats 0-1 and 5-10); how the pictures look was judged by eye in a browser, not here.
// Run: node --test test/panel-boeing.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { K, CARDS, draw, fly } from './lib/panel.mjs';

const { PK, FT, KT, NM, RAD } = K, ID = 'b737_800', NOW = Date.UTC(2026, 11, 24, 9, 40, 12), LIT = '#7dff8a';
const near = (x, e, tol, what) => assert.ok(Math.abs(x - e) <= tol, `${what}: ${x} against ${e} ± ${tol}`);
const jet = (o = {}, end = '21R', t = 0) => fly(ID, { t, end, opt: o, o: { date: NOW } });
// a flight by hand, far out, gear and flaps up (the start 'clean' of this type has flaps 5): the levers are the test's
const clean = (assist = true) => { const F = jet({ dist: 16000, config: 'clean' }); F.fl.setPilot('man'); F.fl.opts.assist = assist; F.fl.setFlap(0); F.run(20); return F; };
const boxes = (g, f) => g.ops.filter((o) => o.box && f(o)).map((o) => ({ x: o.box[0], y: o.box[1], w: o.box[2], h: o.box[3], col: o.col }));
// the bars right of the speed tape, as speeds: red and black ones 11 wide, amber ones 5 wide
const tape = (S) => { const g = draw('b_pfd', S), v = Math.max(45, S.ias), at = (y) => v - (y - 384) / 4.4, of = (w, col) => boxes(g, (o) => o.k === 'fill' && o.box[0] >= 113 && o.box[0] < 122 && o.box[2] === w && o.col === col).map((b) => [at(b.y + b.h), at(b.y)]).sort((a, b) => a[0] - b[0]); return { g, red: of(11, '#000'), amber: of(5, PK.amber), lo: at(118 + 532), hi: at(118) }; };
const lamp = (g, name) => { const t = g.find(name), i = g.ops.indexOf(t); return g.ops.slice(0, i).filter((o) => o.k === 'fill' && o.box && t.x > o.box[0] && t.x < o.box[0] + o.box[2] && t.y > o.box[1] && t.y < o.box[1] + o.box[3]).pop().col; };

test('S.b7 is the card, the state vector and the runway in use, and no other type has it', () => {
  for (const end of ['21R', '03R']) {
    const F = jet({}, end, 2), B = F.S.b7, ac = F.fl.ac; near(B.alphaW, K.aWarnAt(ac.flaps) * RAD, 1e-9, 'shaker angle'); near(B.elev * FT, K.FIELD.elev, 1e-9, 'landing altitude'); assert.equal(B.lda, K.RWY_END[end].declared.lda); assert.equal(B.m, K.AC.m); near(B.add, F.fl.appr.Vapp - F.fl.appr.Vref, 1e-9, 'wind correction');
    near(B.ref[1].v, K.AC.Vref, 0.01, 'VREF 40 is the speed the card lands with'); assert.ok(B.ref[0].v > B.ref[1].v + 5 && B.ref[0].v < B.ref[1].v + 12, 'VREF 30 a little more: ' + B.ref[0].v);
    const g = draw('b_cdu', F.S); assert.ok(g.has(`40°  ${Math.round(B.ref[1].v)}KT`, { col: PK.green }) && g.has(`30°  ${Math.round(B.ref[0].v)}KT`, { col: PK.white }) && g.has((ac.m ?? K.AC.m / 1000).toFixed(1)));
  }
  for (const t of Object.keys(CARDS)) if (t !== ID) assert.equal(fly(t).S.b7, undefined, t);
});

test('speed tape: the red bars begin at the lowest placard and end at the stick shaker, amber between them and the manoeuvre speeds', () => {
  const F = jet({}, '21R', 3), T = tape(F.S), L = F.S.cfg.flaps[F.S.cfg.flap]; assert.ok(F.S.cfg.gearDown && L.label === '40', 'landing configuration');
  near(T.red.at(-1)[0], L.vfe, 0.01, 'the red bar starts at the flap placard'); near(T.red[0][1], F.S.spd.vsw, 0.01, 'the lower one ends at the stick shaker'); near(T.amber[0][0], F.S.spd.vsw, 0.01, 'amber from there'); near(T.amber[0][1], F.S.spd.vsw * Math.sqrt(1.305), 0.01, 'to the speed that gives 1.3 g before the shaker'); assert.equal(T.amber.length, 1, 'no upper amber bar with the landing flaps out');
  assert.ok(F.S.spd.vsw < F.S.spd.ref - 5 && F.S.spd.vsw * Math.sqrt(1.305) < F.S.spd.cmd, 'an approach is flown clear of both');
  // clean: VMO, or the gear's placard once the lever is down, if the tape reaches as far; the flap in between has the placard of the next normal setting in amber
  let met = 0; for (const [gear, flap] of [[0, 0], [1, 0], [0, 1], [0, 3], [1, 5], [1, 7]]) {
    const Q = clean(); Q.fl.setGear(gear); Q.fl.setFlap(flap); Q.run(40); const s = Q.S, cap = [s.cfg.flaps[flap].vfe, s.spd.vmo ?? s.spd.vne, gear ? s.spd.vle : null].filter((x) => x > 0), top = Math.min(...cap), t = tape(s), n = `gear ${gear}, flaps ${s.cfg.flaps[flap].label}`;
    if (top < t.hi) { met++; near(t.red.at(-1)[0], top, 0.01, n); } else assert.ok(!t.red.some((b) => b[1] > s.ias), n + ': out of the tape');
    const next = s.cfg.flaps.find((d, i) => i > flap && ['1', '5', '15', '30'].includes(d.label)); if (flap && next && next.vfe < Math.min(top, t.hi)) near(t.amber.at(-1)[0], next.vfe, 0.01, n + ' amber'); if (!flap) assert.ok(!t.amber.some((b) => b[0] > s.ias), n + ': no amber above when clean');
  }
  assert.ok(met >= 3, 'placards in sight: ' + met);
  // on the ground the shaker says nothing
  const P = jet(); P.fl.ac.setParked(0, 0, 0); assert.ok(!tape(P.see()).red.some((b) => b[0] < 60) && !tape(P.S).amber.length);
});

test('speed tape: figures red outside the bars, the command and the reference are the flight\'s', () => {
  const F = jet({}, '21R', 3), g = draw('b_pfd', F.S); assert.ok(g.has(String(Math.round(F.fl.appr.target(Infinity))), { col: PK.magenta }), 'commanded speed'); assert.ok(g.has('REF', { col: PK.green }) || g.has(`REF ${Math.round(F.S.spd.ref)}`, { col: PK.green }));
  const digits = (S) => new Set(draw('b_pfd', S).texts.filter((t) => t.px === 37).map((t) => t.col)), s = { ...F.S }; assert.deepEqual([...digits(s)], [PK.white]); s.ias = F.S.spd.vfe + 3; assert.deepEqual([...digits(s)], [PK.red]); s.ias = F.S.spd.vsw - 2; assert.deepEqual([...digits(s)], [PK.red]);
  // the pitch limit marks stand where the shaker is: (warning angle − angle of attack) above the nose
  const o = draw('b_pfd', F.S).ops.filter((q) => q.k === 'stroke' && q.col === PK.amber && q.lw === 4 && q.path[0].length === 2 && Math.abs(q.path[0][0][1] - q.path[0][1][1]) < 1e-6); assert.equal(o.length, 2); near((384 - o[0].path[0][0][1]) / 9.6, K.aWarnAt(F.fl.ac.flaps) * RAD - F.fl.ac.air.alpha * RAD, 0.05, 'degrees to the shaker');
});

test('flaps and slats in transit: the needle is the angle of the surfaces, amber while the leading edge travels, green when it stands', () => {
  const F = clean(), seen = { amber: 0, green: 0 }; let g = draw('b_flap', F.S); assert.ok(lamp(g, 'LE FLAPS TRANSIT') !== PK.amber && lamp(g, 'LE FLAPS EXT') !== PK.green, 'both dark when up');
  const needle = (S) => { const q = draw('b_flap', S).ops.filter((o) => o.k === 'fill' && o.col === PK.white && o.path[0].length > 2 && !o.path[0].round && !o.box).pop().path[0], tip = q.reduce((a, p) => Math.hypot(p[0] - 160, p[1] - 176) > Math.hypot(a[0] - 160, a[1] - 176) ? p : a); return Math.atan2(tip[0] - 160, 176 - tip[1]) * RAD; };
  near(needle(F.S), -128, 4, 'needle at UP'); F.fl.setFlap(5); let last = -999;   // to 15: past both ranges in which the slats move
  for (let i = 0; i < 160 && (i < 4 || F.S.cfg.flapMoving); i++) {
    F.run(0.25); const d = F.S.cfg.flapDeg, S = F.S, a = needle(S); assert.ok(a >= last - 0.5, 'the needle only runs on'); last = a; if (Math.min(...[0, 1, 5, 10, 15].map((x) => Math.abs(d - x))) < 0.06 || !S.cfg.flapMoving) continue;
    g = draw('b_flap', S); const le = d < 1 || (d > 5 && d < 10), T = lamp(g, 'LE FLAPS TRANSIT') === PK.amber, E = lamp(g, 'LE FLAPS EXT') === PK.green; assert.equal(T, le, `amber at ${d.toFixed(2)}°`); assert.equal(E, !le, `green at ${d.toFixed(2)}°`); seen[T ? 'amber' : 'green']++;
  }
  F.run(3); assert.ok(seen.amber > 1 && seen.green > 1, JSON.stringify(seen)); near(F.S.cfg.flapDeg, 15, 0.2, 'at 15'); near(needle(F.S), 20, 3, 'needle at 15'); g = draw('b_flap', F.S); assert.ok(lamp(g, 'LE FLAPS EXT') === PK.green && lamp(g, 'LE FLAPS TRANSIT') !== PK.amber);
  for (const d of F.S.cfg.flaps) if (d.vfe) assert.ok(g.has(`${Math.round(d.vfe)}K`), 'placard of ' + d.label);
});

test('gear lights: dark up, red while it travels or the lever disagrees, green down and locked', () => {
  const F = clean(), lights = () => { const g = draw('b_gear', F.S), b = boxes(g, (o) => o.k === 'fill' && o.box[2] === 116); assert.equal(b.length, 6); return b.map((x) => (x.col === PK.red ? 'R' : x.col === PK.green ? 'G' : '-')).join(''); };
  F.fl.setGear(0); F.run(30); assert.equal(F.fl.ac.gearPos, 0); assert.equal(lights(), '------'); F.fl.setGear(1); F.run(3); assert.ok(F.fl.ac.gearPos > 0 && F.fl.ac.gearPos < 1); assert.equal(lights(), 'R-R-R-'); F.run(30); assert.equal(F.fl.ac.gearPos, 1); assert.equal(lights(), '-G-G-G');
  F.fl.setGear(0); F.run(2); assert.equal(lights(), 'R-R-R-', 'on its way up'); const g = draw('b_gear', F.S); for (const v of [F.S.spd.vlo, F.S.spd.vle]) assert.ok(g.has(`${Math.round(v)}K`), 'placard ' + v);
});

test('engines: the figures and the needles are the sim\'s, fuel in amber under 453 kg a side', () => {
  for (const thr of [0.05, 0.45, 1]) {
    const F = clean(); F.fl.opts.autoThr = false; F.fl.input.thr = thr; F.run(12); const S = F.S, g = draw('b_eicas', S), h = draw('b_eicas2', S); assert.equal(S.eng.length, 2);
    S.eng.forEach((e, i) => {
      const n = g.texts.filter((t) => t.t === e.n1.toFixed(1)), x = [160, 412][i]; assert.ok(n.some((t) => t.x > x && t.x < x + 130), `N1 ${i + 1} ${e.n1}`); assert.ok(g.has(String(Math.round(e.egt))) && g.has((e.ff / 1000).toFixed(2)) && h.has(e.n2.toFixed(1)) && h.has(String(Math.round(e.oilp))) && h.has(e.vib.toFixed(1)));
      // the N1 needle runs clockwise from 3 o'clock, 0 % at 90°, the red line of the type certificate (104 %) at 318°
      const l = g.ops.filter((o) => o.k === 'stroke' && o.lw === 4 && o.path[0].length === 2 && Math.hypot(o.path[0][0][0] - x, o.path[0][0][1] - 200) < 0.01).pop().path[0]; near((Math.atan2(l[1][0] - x, 200 - l[1][1]) * RAD + 360 - 90) % 360, 228 * e.n1 / 104, 0.6, 'N1 needle');
    });
    if (thr === 1) assert.ok(S.eng[0].n1 > 85 && S.eng[0].n1 <= 104); if (thr === 0.05) assert.ok(S.eng[0].n1 < 45); assert.ok(g.has('98.0', { col: PK.green }), 'the thrust limit');
  }
  const S = { ...jet().S }; S.fuel = { ...S.fuel, l: 440, r: 1000, total: 1440 }; let g = draw('b_eicas', S); assert.ok(g.has('LOW', { col: PK.amber }) && g.has('440', { col: PK.amber }) && g.has('IMBAL') && g.has('1000', { col: PK.white })); S.fuel = { ...S.fuel, l: 1000, total: 2000 }; g = draw('b_eicas', S); assert.ok(!g.has('LOW') && !g.has('IMBAL'));
});

test('the mode line and the control panel say what the sim flies, and the windows are dark or lit with it', () => {
  const lit = (S) => { const g = draw('b_mcp', S), b = boxes(g, (o) => o.k === 'fill' && o.col === LIT && o.al === 1), f = (x, y) => ({ 302: 'N1', 372: 'SPEED', 605: y < 100 ? 'VNAV' : 'LVL CHG', 690: 'HDG SEL', 918: y < 100 ? 'LNAV' : 'VOR LOC', 1003: 'APP', 1290: y < 100 ? 'V/S' : 'ALT HLD', 1599: y < 90 ? 'CMD A' : 'CWS A', 1667: y < 90 ? 'CMD B' : 'CWS B' })[Math.round(x)]; return b.map((q) => f(q.x + 21, q.y)).sort(); };
  const F = jet({}, '21R', 12); assert.deepEqual([F.S.modes.lat, F.S.modes.vert, F.S.modes.thr, F.S.modes.ap], ['LOC', 'G/S', 'SPD', 'AP']); assert.deepEqual(lit(F.S), ['APP', 'CMD A', 'CMD B', 'SPEED']); let g = draw('b_pfd', F.S); for (const t of ['MCP SPD', 'VOR/LOC', 'G/S', 'CMD']) assert.ok(g.has(t, { col: PK.green }), t); assert.ok(!draw('b_mcp', F.S).has(/^[+−]\d+$/), 'no vertical speed in its window'); assert.ok(draw('b_mcp', F.S).has(String(Math.round(F.S.spd.cmd))));
  // 03R has no ILS: the path of the RNP approach
  const R = jet({}, '03R', 12); assert.deepEqual(lit(R.S), ['CMD A', 'LNAV', 'SPEED', 'VNAV']); g = draw('b_pfd', R.S); assert.ok(g.has('LNAV', { col: PK.green }) && g.has('VNAV PTH', { col: PK.green }) && g.has('LNAV/VNAV'));
  // by hand: ASSIST keeps the attitude (control wheel steering, yellow), DIRECT has only the bars
  const M = clean(); assert.ok(lit(M.S).includes('CWS A') && !lit(M.S).some((k) => /CMD/.test(k))); g = draw('b_pfd', M.S); assert.ok(g.has('CWS R', { col: PK.yellow }) && !g.has('CMD')); const N = clean(false); assert.ok(!lit(N.S).some((k) => /C(MD|WS)/.test(k))); assert.ok(!draw('b_pfd', N.S).has('CWS R'));
  // down to the runway: FLARE with the throttles closing, ROLLOUT after it
  const seen = new Set(), L = jet({ dist: 2600 }); for (let i = 0; i < 400 && !(L.fl.ac.air.onGround && L.S.gs < 90); i++) { L.run(0.25); for (const t of draw('b_pfd', L.S).texts) if (['FLARE', 'RETARD', 'ROLLOUT'].includes(t.t)) seen.add(t.t); } assert.deepEqual([...seen].sort(), ['FLARE', 'RETARD', 'ROLLOUT']);
  assert.equal(L.S.b7.sb, 2, 'the ground spoilers are out, the speed brake lever at UP'); assert.equal(F.S.b7.sb, 1, 'armed on the approach'); assert.equal(M.S.b7.sb, 0, 'down with the gear up');
});

test('navigation display: track up, and distance and time to the threshold as they come from the state vector', () => {
  const F = jet({ wind: K.SCENARIOS.xr }, '21R', 6), S = F.S, x = F.fl.ac.x, E = K.RWY_END['21R'], d = Math.hypot(x[0] - E.thr[0], x[1] - E.thr[1]), V = [x[3], x[4]], gs = Math.hypot(V[0], V[1]), g = draw('b_nd', S);
  assert.ok(g.has(String(Math.round(gs / KT))) && g.has('RW21R', { col: PK.magenta }) && g.has((d / NM).toFixed(1))); const trk = Math.round(K.wrap360(Math.atan2(V[1], V[0]) * RAD + 43 / 60)); assert.ok(g.has(String(trk).padStart(3, '0')), 'magnetic track ' + trk);
  const eta = new Date(NOW + F.fl.ac.t * 1000 + d / gs * 1000), t = g.find(/Z$/).t, m = +t.slice(0, 2) * 60 + parseFloat(t.slice(2)); near(m, eta.getUTCHours() * 60 + eta.getUTCMinutes() + eta.getUTCSeconds() / 60, 0.12, 'time at the threshold');
  // the threshold is straight up when it is flown at, however the nose points
  const w = g.texts.filter((q) => q.t === 'RW21R').find((q) => q.px === 22), rel = Math.atan2(E.thr[1] - x[1], E.thr[0] - x[0]) - Math.atan2(V[1], V[0]); near(Math.atan2(w.x - 22 - 400, 690 - (w.y - 14)) * RAD, rel * RAD, 0.3, 'bearing of the threshold'); assert.ok(Math.abs(S.hdg - S.trk) > 2, 'with a crab');
});
