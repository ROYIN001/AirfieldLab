// What the page does around a flight: the small decisions of src/87-flow.js, run alone (they need no page), and the lines of
// src/90-app.js and src/template.html that use them, read as text. The numbers are the page's own layout, measured in the
// browser: no source. The cockpit view (looks, levers, warnings, the instruments of a replay) is run with the pure files, whose names it uses:
// the recorded moment against the panel state of the same flight live, step by step. Run: node --test test/flow.test.mjs
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { PURE } from './harness.mjs';
import { flyLevers } from './lib/lever_robot.mjs';

const read = (p) => fs.readFileSync(new URL('../src/' + p, import.meta.url), 'utf8');
const P = new Function(`'use strict';\n${read('87-flow.js')}\nreturn { viewScroll, ilsWidgetX, thrIgnored, awake, flightTitle, replayText, cueTh, startCam, cueEdge, hudSpeeds, LOOK_NAMES, LOOK_SIDES, LOOK_ACT, lookChips, lookTh, cabState, hudHere, hudTh, hudFade, lookFov, startConfig, cleanName, cleanHint, landLight };`)();
const S = new Function(`'use strict';\n${[...PURE, '87-flow.js'].map(read).join('\n')}\nreturn { KT, FT, NM, DEG, RAD, clamp, wrapPi, FIELD, AC, LEV, levAt, setAircraft, setActiveRunway, Flight, SCENARIOS, cleanRefused, panelState, LEV_TH, hudSpeeds, LEVER_ACT, AT_ON, leverNo, leverPlace, leverPull, leverClick, leverDrag, leverTip, leverView, cfgRow, cleanBrief, warnCall, panelReplay };`)();
const cards = Object.fromEntries(['trainer', 'c172s', 'da42ng', 'b737_800', 'a320ceo', 'atr72_600'].map((id) => [id, JSON.parse(fs.readFileSync(new URL(`../data/aircraft/${id}.json`, import.meta.url), 'utf8'))]));
const fly = (id, o = {}) => { S.setAircraft(cards[id]); S.setActiveRunway('21R'); return new S.Flight({ wind: S.SCENARIOS.calm, seed: 5, dist: 7408, pilot: 'man', ...o }); };
const APP = read('90-app.js').replace(/(^|\s)\/\/.*$/gm, '$1'), HTML = read('template.html');

test('viewScroll: nothing while the box is in sight, else its top to the top of the window', () => {
  assert.equal(P.viewScroll(138, 661, 844), 0); assert.equal(P.viewScroll(0, 844, 844), 0);
  assert.equal(P.viewScroll(-120, 400, 844), -120, 'above the window: back up');
  assert.equal(P.viewScroll(700, 900, 844), 700, 'below it: down');
  assert.equal(P.viewScroll(138, 468, 360), 138, 'a phone on its side'); assert.equal(P.viewScroll(20, 900, 360), 20, 'taller than the window: its top');
});

test('ilsWidgetX: at the right edge, and left of the throttle rail where a low view leaves no room above it', () => {
  assert.deepEqual([[740, 360, true], [740, 360, false], [844, 390, true], [390, 523, true], [908, 736, true]].map((a) => P.ilsWidgetX(...a)), [488, 558, 592, 208, 726]);
});

test('thrIgnored: only a lever moved by the pilot while the autothrottle flies', () => {
  const f = (pilot, assist, autoThr) => ({ pilot, opts: { assist, autoThr } });
  assert.equal(P.thrIgnored(f('man', true, true), 0.28, 0.29), true); assert.equal(P.thrIgnored(f('man', true, true), 0.28, 0.28), false);
  for (const x of [f('ap', true, true), f('man', false, true), f('man', true, false)]) assert.equal(P.thrIgnored(x, 0.28, 0.4), false);
});

test('awake: the screen stays on in a running flight and a replay, whoever flies', () => {
  const on = []; for (const mode of ['explore', 'train']) for (const state of ['setup', 'fly', 'replay', 'result']) for (const warp of [0, 1, 2]) if (P.awake(mode, state, warp)) on.push(`${mode} ${state} ${warp}`);
  assert.deepEqual(on, ['train fly 1', 'train fly 2', 'train replay 0', 'train replay 1', 'train replay 2']);
  assert.match(APP, /setInterval\(\(\) => keepAwake\(awake\(app\.mode, app\.train\.state, app\.train\.warp\)\), 1000\);/);
});

test('flightTitle: every phase of a Flight has one; off the runway it does not say the aircraft has stopped', () => {
  const T = (phase, o = {}) => P.flightTitle({ phase, rwy: '21R', ap: false, leaving: false, off: false, ...o });
  const src = read('20-flight.js'), body = src.slice(src.indexOf('\n  phase() {'), src.indexOf('\n  }', src.indexOf('\n  phase() {'))), phases = [...new Set([...body.matchAll(/'([A-Z]+)'/g)].map((m) => m[1]))];
  assert.ok(phases.includes('CIRCUIT') && phases.includes('CRASH') && phases.includes('DONE'), phases.join());
  for (const ph of phases) assert.notEqual(T(ph), 'กำลังบิน', ph); assert.equal(T('?'), 'กำลังบิน');
  assert.deepEqual([T('APP'), T('CIRCUIT'), T('ROLLOUT'), T('DONE')], ['ร่อนเข้าหาทางวิ่ง 21R', 'วงจรฝึก ทางวิ่ง 21R', 'วิ่งบนทางวิ่งและเบรก', 'หยุดเรียบร้อย']);
  assert.deepEqual([T('FLARE'), T('FLARE', { ap: true })], ['Flare: ดึงคันช้า ๆ ก่อนแตะพื้น', 'Flare: กำลังเชิดหัวก่อนแตะพื้น']);
  assert.equal(T('DONE', { off: 'เลยปลายทางวิ่ง (overrun)' }), 'เลยปลายทางวิ่ง (overrun)');
  assert.equal(T('CRASH', { off: 'ออกนอกทางวิ่ง' }), 'เครื่องบินกระแทกพื้น'); assert.equal(T('CIRCUIT', { leaving: true }), 'go-around: ไต่ขึ้นตรงแนวทางวิ่ง');
  assert.match(APP, /out = ph === 'DONE' && fl\.ev\.events\.find\(\(e\) => e\.k === 'excursion' && e\.t >= fl\.ev\.t0\);/, 'an excursion of this approach, not of one before it'); assert.match(APP, /flightTitle\(\{ phase: ph, rwy: FIELD\.rwy, ap: fl\.pilot === 'ap', leaving: fl\.leaving, off: out && eventTh\(out\) \}\)/);
});

test('replayText: after a landing, a crash (which records a touchdown too) and a flight that never touched', () => {
  assert.deepEqual([P.replayText({ crashed: false, ev: { td: {} } }), P.replayText({ crashed: true, ev: { td: {} } }), P.replayText({ crashed: true, ev: { td: null } }), P.replayText({ crashed: false, ev: { td: null } })],
    ['กำลังเล่นซ้ำตั้งแต่ 28 วินาทีก่อนแตะพื้น', 'กำลังเล่นซ้ำช่วงท้ายก่อนกระแทกพื้น', 'กำลังเล่นซ้ำช่วงท้ายก่อนกระแทกพื้น', 'กำลังเล่นซ้ำ 28 วินาทีสุดท้ายของเที่ยวบิน']);
  assert.match(APP, /app\.replayT = Math\.max\(0, \(f\.ev\.td \? f\.ev\.td\.t : f\.ac\.t\) - 28\)/, 'the 28 s of the text');
});

test('cueTh: the circles where they are drawn, the C key only from the chase camera and never on a touch screen', () => {
  assert.equal(P.cueTh('cockpit', false), 'พาวงกลมเขียว (ทางที่เครื่องไป) ไปทับวงกลมชมพู'); assert.equal(P.cueTh('cockpit', true), P.cueTh('cockpit', false));
  assert.match(P.cueTh('chase', false), /“ห้องนักบิน \+ HUD” ในแถบล่างของภาพ \(คีย์ C\)$/); for (const a of [['chase', true], ['tower', false], ['side', true]]) assert.match(P.cueTh(...a), /ในแถบล่างของภาพ$/, a.join());
  assert.ok(APP.includes("['cockpit', 'ห้องนักบิน + HUD']"), 'the name on the camera button');
  assert.doesNotMatch(APP, /ถอนคัน|วงกลมสีชมพู/); assert.match(APP, /const cueNow = \(\) => cueTh\(app\.trainCam, isTouch, app\.hud, !!ac3\.cockpit\);/);
  // the HUD is off: the panel leads, with the key on a keyboard only; where no cockpit works there is only the HUD
  assert.match(P.cueTh('cockpit', false, false), /flight director บนจอ PFD ที่ปุ่ม “แผงหน้าปัด” \(คีย์ U\)/); assert.match(P.cueTh('cockpit', true, false), /flight director/); assert.doesNotMatch(P.cueTh('cockpit', true, false), /คีย์/);
  for (const touch of [false, true]) { const t = P.cueTh('cockpit', touch, false, false); assert.doesNotMatch(t, /PFD|แผงหน้าปัด/); assert.match(t, /เปิด HUD/); }
});

test('hudSpeeds: the approach speed stands under its name only while it is the speed to fly', () => {
  const T = (f) => S.hudSpeeds(f.appr, !!f.run && !f.run.final), run = (f, s) => { for (const t = f.ac.t + s; f.ac.t < t;) f.tick(f.dt); };
  // the approach speed changes with the levers of a clean start: by its flaps, until the landing flaps are out
  for (const [id, app, name] of [['b737_800', 'Vapp', 'Vref'], ['a320ceo', 'VAPP', 'VLS'], ['trainer', 'Vapp', 'Vref']]) {
    const f = fly(id, { config: 'clean' }), last = Math.round(f.appr.Vapp + f.appr.extra); f.tick(f.dt);
    assert.ok(f.appr.cmd > last + 5, `${id}: ${f.appr.cmd}`); assert.deepEqual(T(f), [`${name} ${Math.round(f.appr.Vref)}`, `SPD ${Math.round(f.appr.cmd)}`], id);
    f.setFlap(S.AC.levers.land); run(f, 60); assert.equal(f.appr.leg, null); assert.equal(T(f)[1], `${app} ${Math.round(f.appr.cmd)}`, id);
  }
  let f = fly('trainer'); f.tick(f.dt); assert.deepEqual(T(f), ['Vref 88', 'Vapp 95']); f = fly('trainer', { autoThr: false, gust: 12 }); f.tick(f.dt); assert.match(T(f)[0], /^Vref 88\+6$/);
  assert.deepEqual(S.hudSpeeds({ leg: { kias: 90 }, cmd: 90.4 }, true), ['SPD 90'], 'on a leg of a circuit there is no approach speed yet');
  assert.match(read('80-hud.js'), /fmt\(ias\), hudSpeeds\(ap, leg\)\);/);
});

test('startCam: a hand flight starts in the cockpit (the owner\'s choice), until the viewer picks another camera for one', () => {
  const C = (any, man, hand) => P.startCam({ any, man }, hand);
  assert.equal(C(null, null, true), 'cockpit'); assert.equal(C(null, null, false), 'chase', 'the Autopilot, and the picture of the setup');
  assert.equal(C('tower', null, true), 'cockpit', 'picked while the Autopilot flew: not for a hand flight'); assert.equal(C('tower', null, false), 'tower');
  assert.equal(C('side', 'chase', true), 'chase'); assert.equal(C('chase', 'chase', false), 'chase');
  assert.match(APP, /camPick: \{ any: null, man: null \}/, 'nothing is picked when the page opens');
  // the page: every pick goes through pickCam, and the cameras the page turns to by itself (start, setup, replay) through setTrainCam
  assert.match(APP, /else pickCam\(id\); \};/); assert.match(APP, /if \(act === 'cam'\) \{[^\n]*pickCam\(order\[/); assert.equal((APP.match(/pickCam\(/g) || []).length, 3);
  // run as it stands: what is picked over a replay or a result, or while the Autopilot flies, is not for the next flight by hand, and the orbit camera is no pick
  const pick = (state, pilot, ...ids) => { const app = { camPick: { any: null, man: null }, train: { state }, flight: { pilot } }, set = [], f = new Function('app', 'setTrainCam', `${APP.match(/function pickCam\(id\) \{[^]*?\n  \}/)[0]}\nreturn pickCam;`)(app, (id) => set.push(id)); ids.forEach((id) => f(id)); assert.deepEqual(set, ids); return [app.camPick.any, app.camPick.man]; };
  assert.deepEqual([pick('setup', 'man', 'side'), pick('fly', 'man', 'chase', 'free'), pick('fly', 'ap', 'tower'), pick('replay', 'man', 'tower'), pick('result', 'man', 'side')], [['side', 'side'], ['chase', 'chase'], ['tower', null], ['tower', null], ['side', null]]);
  assert.doesNotMatch(APP.match(/\$\('#btnTake'\)\.onclick = [^\n]*/)[0], /setTrainCam\(|pickCam\(|startCam\(/, 'taking over keeps the camera'); assert.match(APP, /chase\.init = false; app\.camWas = null;\n/, 'a camera set after a replay is not turned back by the next one');
  assert.match(APP, /const man = app\.flight\.pilot === 'man'; setTrainCam\(startCam\(app\.camPick, man\)\);/, 'a circuit is flown by hand whatever the setup says');
  assert.equal((APP.match(/previewFlight\(\); setTrainCam\(startCam\(app\.camPick, false\)\);/g) || []).length, 2, 'back in the setup the aircraft is in the picture again');
  assert.match(APP, /if \(man && !\(app\.trainCam === 'cockpit' && app\.cueSaid\) && [^\n]*app\.cueSaid \|\|= app\.trainCam === 'cockpit'; \}/);
});

test('cueEdge: an arrow at the edge, that way, once the pink circle is not whole in the picture', () => {
  const E = (x, y) => { const e = P.cueEdge(x, y, 390, 844, 5, 14); return e && [e.x, e.y, Math.round(e.ang * 180 / Math.PI)]; };
  assert.equal(E(195, 400), null); assert.equal(E(5, 400), null); assert.equal(E(385, 839), null, 'whole, at the very edge');
  assert.deepEqual(E(-110, 420), [14, 420, 180]); assert.deepEqual(E(4, 420), [14, 420, 180]); assert.deepEqual(E(500, 420), [376, 420, 0]);
  assert.deepEqual(E(195, 900), [195, 830, 90], 'below'); assert.deepEqual(E(195, -40), [195, 14, -90], 'above'); assert.deepEqual(E(390 - 14 + 50, 844 - 14 + 50), [376, 830, 45]);
  assert.match(read('80-hud.js'), /const off = gq && cueEdge\(gq\[0\], gq\[1\], w, h, 5 \* dpr, 14 \* dpr\);/);
  assert.match(HTML, /@media \(orientation: landscape\) and \(max-height: 480px\) \{ \.stick small \{ top: auto; bottom: 14px; \} \}/, 'the tilt label stands inside the circle, off the speeds of the HUD');
});

test('the page: a flight stays in sight, a result comes out of full screen first, and Escape has one handler', () => {
  assert.match(APP, /const intoSight = \(el\) => \{ const r = el\.getBoundingClientRect\(\); window\.scrollBy\(0, viewScroll\(r\.top, r\.bottom, innerHeight\)\); \};/);
  assert.match(APP, /showTrainPane\('fly'\); intoSight\(viewport\);/); assert.match(APP, /intoSight\(viewport\); toast\(replayText\(f\)\);/); assert.match(APP, /b\.onclick = \(\) => \{ selectSpot\(sp\.id, true\); intoSight\(viewport\); \}; \$\('#spotList'\)/);
  assert.match(APP, /if \(toMan\) intoSight\(viewport\); toast\(toMan/, 'the button that hands the aircraft over stands in the panel'); assert.match(APP, /gateRows\(\$\('#gatesR'\), f, false\);\s*intoSight\(\$\('#trResult \.ph'\)\); focus\(\);/);
  // before the debrief chart is measured, and at the end of a replay
  assert.match(APP, /function showResult\(\) \{\s*setFs\(false\);/); assert.match(APP, /app\.train\.state = 'result'; replayOver\(\); if \(isFs\(\)\) \{ setFs\(false\);/);
  assert.match(APP, /\$\('\.topbar'\)\.inert = \$\('#panel'\)\.inert = on;/, 'nothing behind the picture takes the keyboard');
  assert.equal((APP.match(/'Escape'/g) || []).length, 1); assert.match(APP, /if \(e\.key !== 'Escape' \|\| \/\^\(input\|select\|textarea\)\$\/i\.test\(e\.target\.tagName\)\) return; if \(app\.mode === 'explore' && app\.spot\) closeSpot\(\); else if \(isFs\(\)\) setFs\(false\);/);
  assert.match(APP, /selectSpot\(null\); if \(sp\) \(isFs\(\) \? \$\('#btnFs'\) : sp\.li\)\.focus\(\{ preventScroll: true \}\); \};/, 'a card closes, and the keyboard goes to what is not behind the picture');
  assert.match(APP, /return \(\) => \{ if \(move\) \$\(PANE_HEAD\[which\]\)\.focus\(\{ preventScroll: true \}\); \}; \}/);
  assert.doesNotMatch(HTML + APP, /rotate-hint|ออกจากเต็มจอ/);
});

test('the page: the open tab, a change of who flies, a lever the autothrottle holds, the messages', () => {
  assert.match(APP, /\$\('#tabExplore'\)\.onclick = \(\) => \{ if \(app\.mode !== 'explore'\) setMode\('explore'\); \};\s*\$\('#tabTrain'\)\.onclick = \(\) => \{ if \(app\.mode !== 'train'\) setMode\('train'\); \};/);
  for (const re of [/app\.train\.pilot = b\.dataset\.p; refreshSetup\(\); previewFlight\(\);/, /\$\('#chkAt'\)\.checked = false; \} refreshSetup\(\); previewFlight\(\);/, /app\.train\.autoThr = e\.target\.checked; refreshSetup\(\); previewFlight\(\);/]) assert.match(APP, re, 'the picture of the setup shows who will fly');
  assert.match(APP, /if \(!app\.train\.said && app\.train\.warp && thrIgnored\(app\.flight, I\.thr, r\.thr\)\) \{ app\.train\.said = true; toast\(/); assert.match(APP, /app\.train\.said = false;/);
  assert.match(APP, /for \(const q of \['#trLive', '#trResult', '#dock', '\.vp-actions', '#levers', '#looks'\]\) \$\(q\)\.addEventListener\('click', \(e\) => \{ const on = document\.activeElement; if \(e\.detail > 0 && on && e\.currentTarget\.contains\(on\)\) on\.blur\(\); \}\);/);
  assert.match(APP, /flying: app\.mode === 'train' && \(st === 'fly' \|\| \(st === 'replay' && e\.code === 'Space'\)\)/, 'Space does not scroll the picture away in a replay either');
  assert.match(APP, /\$\('#btnPause'\)\.textContent = app\.train\.warp \? 'พัก' : 'บินต่อ';/); assert.match(APP, /for \(const b of dock\.children\) b\.setAttribute\('aria-pressed', String\(b\.dataset\.id === now\)\); return;/);
  for (const id of ['callout', 'toast']) assert.match(HTML, new RegExp(`id="${id}" role="status"`)); assert.match(HTML, /id="card" aria-live="polite"/);
  const z = (re) => +HTML.match(re)[1]; assert.ok(z(/\.toast \{ z-index: (\d+);/) > z(/\.ov \{[^}]*z-index: (\d+);/), 'a message lies over the instrument strip');
  assert.match(HTML, /<span><i style="background:var\(--accent\)"><\/i>แนวร่อน 3°<\/span>/, 'the chart: 03R has no ILS');
});

test('a phone on its side: a finger can still move the page beside a picture that fills the window, never through a control', () => {
  const css = HTML.slice(HTML.indexOf('<style>'), HTML.indexOf('</style>')), low = css.slice(css.indexOf('@media (max-width: 1000px) and (max-height: 480px) {'));
  assert.match(low, /^[^\n]*\n\s*\.viewport \{ min-height: min\(330px, calc\(100svh - 44px\)\); \}/, 'explore and the cockpit view turn with the finger, so a strip of the page stays in sight');
  assert.match(low, /\.app\[data-mode="train"\] \.viewport:not\(\.fs\):not\(\[data-cam="free"\], \[data-cam="cockpit"\]\) > canvas \{ touch-action: pan-y !important; \}/, 'a drag up or down in the cockpit view turns the head: the browser must not take it for the page');
  assert.match(css, /\.viewport \{[^}]*touch-action: none;/); assert.match(css, /\.ctl \{[^}]*touch-action: none;/);
});

test('the instrument strip: off the HUD airspeed in a low cockpit view, and no wider past the threshold', () => {
  assert.match(HTML, /@media \(max-width: 1000px\) and \(max-height: 720px\), \(max-height: 480px\) \{ \.viewport\.manual\[data-cam="cockpit"\]:not\(\.fs\) \.instr \.vor \{ display: none; \} \}/);
  assert.match(APP, /past \? `\$\{fmt\(a\.s\)\} ม\.` :/); assert.match(APP, /setText\(\$\('#iDist'\)\.previousElementSibling, past \? 'เลย THR' : 'ถึง THR'\);/);
  assert.match(APP, /function callout\([^\n]*setText\(c, txt\);/, 'a warning held for seconds is read once');
  assert.ok(APP.includes('runwayWhy(app.wxs ? app.wxs.wind : app.wind)'), 'a report hands over its wind, VRB included');
});

test('the looks: the presets a cockpit has, in one order, each with a name; to the sides at least; the hint in the words of the device', () => {
  assert.deepEqual(P.lookChips({ right: 1, panel: 1, home: 1, tower: 1 }), [['home', 'มองตรงไป'], ['panel', 'แผงหน้าปัด'], ['right', 'ขวา']]); assert.deepEqual(Object.keys(P.LOOK_SIDES.presets), ['left', 'right']);
  for (const f of fs.readdirSync(new URL('../src/', import.meta.url)).filter((f) => f.startsWith('84-cockpit-'))) for (const [, k] of read(f).match(/presets: \{([^}]*)\}/)[1].matchAll(/(\w+): \[/g)) assert.ok(P.LOOK_NAMES[k], `${f}: the look ${k} has no button`);
  assert.match(P.lookTh(false, true), /^ลากเมาส์.*คลิกหรือลากคัน/); assert.match(P.lookTh(true, false), /^ลากนิ้ว/); assert.doesNotMatch(P.lookTh(true, false), /เมาส์|คลิก|คัน/);
  for (const t of [P.lookTh(false, true), P.lookTh(true, true)]) assert.ok(t.length <= 60, `one line beside the levers: ${t}`);
  assert.doesNotMatch(APP + HTML + JSON.stringify(P.LOOK_NAMES), /มองหน้า/, 'that is to look somebody in the face');
  assert.ok(Object.values(P.LOOK_ACT).every((id) => P.LOOK_NAMES[id])); assert.match(APP, /if \(LOOK_ACT\[act\] && inSeat\(\)\) lookTo\(LOOK_ACT\[act\]\);/); assert.match(APP, /toast\(lookTh\(isTouch, !!ac3\.cockpit\), 7000\)/); assert.ok(APP.includes("if (!app.lookSaid && app.train.state === 'fly' && cabNow() !== 'wait'"), 'not in a replay, where the levers it offers do not answer');
});

test('hudFade: whole looking ahead, the boxes gone before the symbols, nothing left looking away', () => {
  assert.deepEqual([P.hudFade.length, ...[0, 1].map((a) => Object.values(new Function(`${read('10-atmo.js')}\n${read('87-flow.js')}\nreturn hudFade;`)()(a)))], [1, [1, 1], [0, 0]]);
  const F = new Function(`${read('10-atmo.js')}\n${read('87-flow.js')}\nreturn { hudFade, lookFov };`)(); for (let a = 0.05; a < 1; a += 0.05) assert.ok(F.hudFade(a).box <= F.hudFade(a).sym, String(a)); assert.equal(F.hudFade(0.55).box, 0);
  // the lens: as asked in a wide picture and straight ahead; wider in a narrow one, and never past its limit
  for (const [aspect, away, fov] of [[1.6, 1, 46], [0.75, 0, 46], [1.3, 1, 46]]) assert.ok(Math.abs(F.lookFov(46, away, aspect) - fov) < 1e-9); assert.ok(F.lookFov(46, 1, 1) > 55 && F.lookFov(46, 1, 1) < 60); assert.equal(F.lookFov(46, 1, 0.5), F.lookFov(46, 1, 0.3));
});

test('leverDrag: along the way the lever has in the picture, over at least 40 px; downward where it has none', () => {
  const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-9, `${a} ${b}`);
  near(S.leverDrag({ x: 0, y: 120 }, 0.25, 0, 60), 0.75); near(S.leverDrag({ x: 0, y: 120 }, 0.25, 90, 0), 0.25); near(S.leverDrag({ x: -100, y: 0 }, 0.5, 20, 7), 0.3); near(S.leverDrag({ x: 12, y: 0 }, 0, 30, 0), 0.75);
  near(S.leverDrag(null, 0.2, 0, 20), 0.7); near(S.leverDrag({ x: 1, y: -2 }, 0.2, 0, 20), 0.7); assert.equal(S.leverDrag({ x: 0, y: 50 }, 0.9, 0, 400), 1); assert.equal(S.leverDrag({ x: 0, y: 50 }, 0.1, 0, -400), 0);
});

test('the lever buttons and the live row: every detent has a name, what moves is told, a fixed gear has no button', () => {
  const V = (f) => S.leverView(S.AC.levers, f.config(), f.ac.flaps), row = (f, low) => S.cfgRow(S.AC.levers, f.config(), f.ac.flaps, low).slice(1).join('|'), run = (f, s) => { for (const t = f.ac.t + s; f.ac.t < t;) f.tick(f.dt); };
  let f = fly('trainer'); assert.deepEqual([V(f).name, V(f).sub, V(f).lever, V(f).at, V(f).gear, V(f).gearTh, V(f).gearDo, V(f).down], ['LDG', '40°', 1, 1, 'down', 'ล้อลง', 'เก็บล้อ', 'แฟลปกางสุดแล้ว']); assert.equal(row(f, true), 'ok|ครบ');
  f = fly('trainer', { config: 'clean' }); assert.deepEqual([V(f).lever, V(f).at, V(f).gear, V(f).gearTh, V(f).gearDo, V(f).up], [0, 0, 'up', 'ล้อเก็บ', 'กางล้อ', 'แฟลปเก็บสุดแล้ว']); assert.match(row(f, false), /^\|ล้อยังเก็บอยู่ · แฟลป /); assert.match(row(f, true), /^bad\|/);
  f.toggleGear(); f.flapStep(1); run(f, 1); assert.deepEqual([V(f).gear, V(f).gearTh, V(f).gearDo], ['move', 'กำลังกาง', 'เก็บล้อ']); assert.match(V(f).sub, /^\d+° ▼$/); assert.ok(V(f).at > 0 && V(f).at < V(f).lever); assert.match(row(f, true), /^bad\|ล้อกำลังกาง · แฟลป /);
  run(f, 20); f.flapStep(-1); f.toggleGear(); run(f, 0.5); assert.match(V(f).sub, / ▲$/); assert.equal(V(f).gearTh, 'กำลังเก็บ');
  f = fly('c172s'); assert.equal(V(f).gear, null); assert.equal(row(f, true), 'ok|ครบ'); assert.equal(S.cfgRow(S.AC.levers, f.config(), 1, true)[0], 'แฟลปลงจอด');
  const L = S.AC.levers; assert.equal(S.leverTip('flaps', -1, L, 3, 1), 'คันแฟลป 30°: คลิกเพื่อเก็บเป็น 20°'); assert.match(S.leverTip('flaps', 1, L, 3, 1), /กางสุดแล้ว/); assert.equal(S.leverTip('gear', 1, L, 0, 0), S.LEV_TH.fixed); assert.match(S.leverTip('gear', 1, { gear: { retract: true } }, 0, 0), /กางล้อ$/); assert.match(S.leverTip('trim', -1, L, 0, 0), /หัวลง$/); assert.equal(S.leverTip('mixture', 1, L, 0, 0), '');
});

test('the levers of the cockpit: a hand on one moves the flight, or a sentence says why not', () => {
  let f = fly('trainer', { config: 'clean' }); const land = S.AC.levers.land, no = (id, state = 'fly') => S.leverNo(id, state, f);
  assert.deepEqual(['flaps', 'gear', 'trim', 'thr'].map((id) => no(id)), ['', '', 'ระบบช่วยบังคับปรับ trim ให้อยู่แล้ว', S.AT_ON], 'ASSIST with the autothrottle, as the page starts');
  f.opts.autoThr = false; assert.equal(no('thr'), ''); f.opts.assist = false; assert.equal(no('trim'), '');
  assert.match(no('flaps', 'setup'), /กดเริ่มบินก่อน/); assert.match(no('gear', 'replay'), /เล่นซ้ำ/); assert.equal(no('thr', 'result'), S.LEV_TH.over);
  // drawn: the lever goes to the nearest detent, and says nothing while it stands there; the throttle follows the hand
  assert.deepEqual(['flaps', 'gear', 'thr', 'trim'].map((id) => S.leverPlace(id, f, 0.3)), [0, 0, 0.3, undefined]);
  assert.equal(S.leverPull('flaps', 0.4 / land, f), null); assert.equal(S.leverPull('flaps', 1 / land, f).ok, true); assert.equal(f.lever.flap, 1); assert.equal(S.leverPlace('flaps', f, 0), 1 / land); assert.equal(S.leverPull('flaps', 1, f).ok, true); assert.equal(f.lever.flap, land);
  assert.equal(S.leverPull('gear', 0.3, f), null); assert.equal(S.leverPull('gear', 0.7, f).ok, true); assert.equal(f.lever.gear, 1); assert.deepEqual(S.leverPull('thr', 0.62, f), { ok: true, thr: 0.62 });
  // clicked: a detent up or down, the gear the other way, a tenth of the throttle, never past an end
  assert.equal(S.leverClick('flaps', -1, f, 0).ok, true); assert.equal(f.lever.flap, land - 1); S.leverClick('gear', 1, f, 0); assert.equal(f.lever.gear, 0); assert.equal(S.leverClick('thr', 1, f, 0.95).thr, 1); assert.ok(Math.abs(S.leverClick('thr', -1, f, 0.5).thr - 0.4) < 1e-9);
  // the buttons and the keys
  S.LEVER_ACT.flapDn(f); assert.equal(f.lever.flap, land); S.LEVER_ACT.flapUp(f); assert.equal(f.lever.flap, land - 1); S.LEVER_ACT.gear(f); assert.equal(f.lever.gear, 1);
  f = fly('trainer', { pilot: 'ap' }); assert.ok(['flaps', 'gear', 'trim', 'thr'].every((id) => no(id)), 'the Autopilot flies'); assert.equal(S.leverPull('flaps', 0, f).ok, false); assert.equal(f.lever.flap, land);
  f = fly('c172s'); assert.equal(S.leverClick('gear', 1, f, 0).ok, false); assert.equal(f.lever.gear, 1);
  // the page: the instruments and levers of the seat in every frame, the drag, the click, the buttons and what the mouse is told
  assert.match(APP, /if \(inSeat\(\)\) \{\s*const o = \{[^\n]*\n\s*if \(fl && ac3\.cockpit\) ac3\.cockpit\.update\(recF \? panelReplay\(fl, recF, o\) : panelState\(fl, o\), dt\);/);
  assert.match(APP, /const no = leverNo\(g\.id, app\.train\.state, app\.flight\);/); assert.match(APP, /grip\.v = leverPlace\(g\.id, app\.flight, app\.input\.thr\);/);
  assert.match(APP, /const r = leverPull\(G\.id, leverDrag\(G\.way, G\.v, dx, dy\), app\.flight\); if \(r && !say\(r\)\) G\.no = true;/); assert.match(APP, /say\(leverClick\(G\.id, G\.side, app\.flight, app\.input\.thr\)\);/);
  assert.match(APP, /const say = \(r\) => \{ if \(r\.thr !== undefined\) app\.input\.thr = r\.thr; else/); assert.match(APP, /leverNo\(id, app\.train\.state, f\) \|\| leverTip\(/, 'the label beside the mouse does not promise what is refused');
  assert.match(APP, /if \(LEVER_ACT\[act\] && app\.train\.state === 'fly'\) say\(LEVER_ACT\[act\]\(app\.flight\)\);/); assert.match(APP, /\[\['#btnFlapUp', 'flapUp'\], \['#btnFlapDn', 'flapDn'\], \['#btnGear', 'gear'\]\]\) \$\(id\)\.onclick = \(\) => doAction\(act\);/);
});

test('the seat: whether its cockpit works, is on its way or could not be loaded; the HUD switch answers only where a HUD is drawn', () => {
  const ck = {}; assert.deepEqual([P.cabState(true, ck, false), P.cabState(true, null, false), P.cabState(true, null, true), P.cabState(false, null, true)], ['ready', 'wait', 'lost', 'none']);
  assert.deepEqual(['setup', 'fly', 'result', 'replay'].map(P.hudHere), [false, true, true, false]);
  assert.equal(P.hudTh(true, true, 'ready'), 'เปิด HUD แล้ว'); assert.match(P.hudTh(false, true, 'ready'), /แผงหน้าปัด/); for (const c of ['none', 'wait', 'lost']) assert.doesNotMatch(P.hudTh(false, true, c), /แผงหน้าปัด/, c); assert.match(P.hudTh(false, false, 'ready'), /เห็นในกล้องห้องนักบิน/);
  assert.match(APP, /if \(act === 'hud' && hudHere\(app\.train\.state\)\) \{/); assert.match(APP, /\$\('#btnHud'\)\.hidden = !hudHere\(app\.train\.state\);/);
  // with the HUD off the strip has its speed, V/S and heading, whether the cockpit works or not; every visit starts with the HUD
  assert.match(APP, /viewport\.classList\.toggle\('nohud', !app\.hud\);/); assert.match(APP, /hud: true, landing: true,/); assert.doesNotMatch(APP, /afl-hud/);
  assert.match(HTML, /\.viewport\.manual\.nohud\[data-cam="cockpit"\] \.instr div:is\(:nth-child\(1\), :nth-child\(3\), :nth-child\(4\)\) \{ display: block; \}/); assert.match(HTML, /\.viewport\.auto:not\(\.nohud\)\[data-cam="cockpit"\] \.instr div:is/);
  assert.match(APP, /\$\('#cabEst'\)\.textContent = PN_NOTE_TH;/); assert.match(APP, /\$\('#cabEst'\)\.hidden = !ac3\.cockpit;/, 'the estimates of the screens are named beside the flight');
});

test('the landing light: only at night, off by its switch, dimmed once the flight has ended', () => {
  assert.deepEqual([P.landLight(true, 1, false), P.landLight(true, 0, false), P.landLight(false, 1, false), P.landLight(true, 0.5, true)], [5200, 0, 0, 520]);
  assert.match(APP, /ac3\.land\.intensity = landLight\(app\.mode !== 'train' \|\| app\.landing, night, !fl \|\| fl\.ev\.done\);/);
});

test('a clean start: chosen, by hand and not refused; the words follow the gear of the type and do not say how the flaps stand', () => {
  assert.deepEqual([P.startConfig('clean', 'man', ''), P.startConfig('clean', 'man', 'why'), P.startConfig('clean', 'ap', ''), P.startConfig('land', 'man', '')], ['clean', 'land', 'land', 'land']);
  assert.match(P.cleanName(true), /ล้อ/); assert.doesNotMatch(P.cleanName(false) + P.cleanHint(false), /ล้อ/); assert.match(P.cleanHint(true), /ล้อ/); for (const r of [true, false]) assert.doesNotMatch(P.cleanName(r), /ยังไม่กาง/, 'an airliner starts with some flaps out');
  assert.ok(HTML.includes(`data-start="clean">${P.cleanName(true)}</button>`));
  assert.match(APP, /cleanRefused\(app\.train\.dist, !!circ, \{ imc: imcNow\(\) \}\);/, 'in IMC the first gate stands higher'); assert.equal((APP.match(/cleanRefused\(/g) || []).length, 1);
  assert.match(APP, /const cleanOn = \(circ\) => startConfig\(app\.train\.start, app\.train\.pilot, cleanNo\(circ\)\) === 'clean';/); assert.match(APP, /config: cleanOn\(circ\) \? 'clean' : 'land' \}/);
});

test('a clean start in the brief: what the flight starts with, by when and in which order, with the limits of the card', () => {
  let f = fly('b737_800', { config: 'clean' }), B = S.cleanBrief(f, 'KCAS', 500); assert.match(B.start, /^ล้อเก็บ · แฟลป \S+ · 1\d\d KCAS$/); assert.equal(B.by, 'ก่อน 500 ft (ราว 1.4 NM จากหัวทางวิ่ง)');
  assert.match(B.todo, /^กางล้อ ≤ 270 → แฟลป .*→ แฟลป 30 ≤ \d+ → แฟลป 40 ≤ \d+ KCAS$|^กางล้อ ≤ 270 → แฟลป .* KCAS$/);
  f = fly('c172s', { config: 'clean' }); B = S.cleanBrief(f, 'KIAS', 1000); assert.doesNotMatch(B.start + B.todo, /ล้อ/); assert.match(B.by, /^ก่อน 1,000 ft \(ราว 3\.0 NM/); assert.match(B.todo, /^แฟลป 10° ≤ 110 → แฟลป 20° ≤ 85 → แฟลป 30° ≤ 85 KIAS$/);
});

test('warnCall: the worst thing first, one short word; a gear on its way is not called high up', () => {
  const f = (o = {}, h = 100) => ({ ev: { stallHorn: false, ...o.ev }, run: null, ac: { air: { onGround: false, h, hWheel: h, vs: -3.5, gsDots: 0, s: -2000, ...o.air } } });
  assert.equal(S.warnCall(f(), [], 1), ''); assert.equal(S.warnCall(f({ ev: { stallHorn: true }, air: { vs: -9 } }), ['gear'], 0), 'STALL'); assert.equal(S.warnCall(f({ air: { vs: -9 } }), ['gear'], 0), 'SINK RATE');
  assert.equal(S.warnCall(f(), ['gear', 'vfe'], 0), 'GEAR'); assert.equal(S.warnCall(f({}, 250), ['gear', 'vfe'], 1), 'FLAP SPEED'); assert.equal(S.warnCall(f({}, 250), ['gear'], 0), 'GEAR'); assert.equal(S.warnCall(f(), ['vlo'], 1), 'GEAR SPEED'); assert.equal(S.warnCall(f(), ['vle'], 1), 'GEAR SPEED');
  assert.equal(S.warnCall(f({ air: { gsDots: -2 } }), [], 1), 'GLIDESLOPE'); assert.equal(S.warnCall({ ...f({ air: { gsDots: -2 } }), run: { final: false } }, [], 1), '', 'not on the legs of a circuit');
});

test('panelReplay: the instruments and levers of a recorded moment read what they read in flight', () => {
  for (const id of Object.keys(cards)) {
    const card = cards[id], f = fly(id, { config: 'clean', wind: S.SCENARIOS.head, dist: 9260 }), live = []; let next = 1;
    flyLevers(S, f, { hook: (x) => { if (x.ac.t >= next) { next += 7; live.push([x.ac.t, JSON.parse(JSON.stringify(S.panelState(x, { type: id, card })))]); } } });
    assert.ok(live.length > 10 && f.ev.td, id); const n = {}, q = (k, a, b, tol) => { n[k] = Math.max(n[k] ?? 0, Math.abs(a - b) / tol); };
    for (const [t, L] of live) {
      if (f.ev.td && Math.abs(t - f.ev.td.t) < 1) continue;   // the sample stands up to 0.05 s beside it: at the touchdown that is much
      const R = S.panelReplay(f, f.rec.at(t), { type: id, card });
      q('pitch', L.pitch, R.pitch, 0.5); q('roll', L.roll, R.roll, 1); q('ias', L.ias, R.ias, 1); q('gs', L.gs, R.gs, 1); q('alt', L.alt, R.alt, 5); q('ra', L.ra, R.ra, 5); q('vs', L.vs, R.vs, 90); q('hdg', S.wrapPi((L.hdg - R.hdg) * S.DEG), 0, S.DEG); q('trk', S.wrapPi((L.trk - R.trk) * S.DEG), 0, 1.5 * S.DEG);
      if (L.nav.gsOk) { q('loc', L.nav.loc, R.nav.loc, 0.05); q('gsd', L.nav.gs, R.nav.gs, 0.05); } q('flapDeg', L.cfg.flapDeg, R.cfg.flapDeg, 0.5); q('gearPos', L.cfg.gearPos, R.cfg.gearPos, 0.02); q('thr', L.eng[0].thr, R.eng[0].thr, 0.05); q('cmd', L.spd.cmd, R.spd.cmd, 0.5); q('trim', L.trim, R.trim, 0.05);
      assert.deepEqual([R.cfg.flap, R.cfg.gear, R.fd.on], [L.cfg.flap, L.cfg.gear, false], `${id} ${t.toFixed(1)}`);
    }
    for (const [k, v] of Object.entries(n)) assert.ok(v <= 1, `${id}: ${k} ${v.toFixed(2)} of its tolerance`);
  }
});
test('the cockpit is told what the landing light is switched to', () => { assert.match(APP, /const o = \{ type: flownType, [^}]*light: app\.landing \};\n\s*if \(fl && ac3\.cockpit\) ac3\.cockpit\.update\(recF \? panelReplay\(fl, recF, o\) : panelState\(fl, o\), dt\);/); });
test('panelReplay: who flew, the mode line, trim, commanded speed, stick, spoilers and fuel are those of the moment, not of the end of the flight', () => {
  // the Autopilot with the levers in the pilot's hand, taken over at 250 ft; given back to it at 60 ft on some types, else landed by hand with the last flap stage late
  for (const [id, back, assist] of [['trainer', false, true], ['c172s', false, false], ['a320ceo', false, true], ['a320ceo', true, true], ['b737_800', false, true], ['atr72_600', true, false]]) {
    const card = cards[id], f = fly(id, { dist: 3000, pilot: 'ap' }), live = [], o = { type: id, card };
    for (let i = 0; i < 240 * 200 && f.ac.air.gs > 20; i++) {
      const a = f.ac.air, h = a.hWheel / S.FT; if (f.pilot === 'ap' && h < 250 && h > 240) { f.setPilot('man'); Object.assign(f.opts, { assist, autoThr: assist }); } if (back && f.pilot === 'man' && h < 100) f.setPilot('ap');
      if (f.pilot === 'man') Object.assign(f.input, { x: 0.15 * Math.sin(3 * f.ac.t) - a.phi, y: a.onGround ? 0 : S.clamp(((h < 40 ? -0.8 : -3) * S.DEG - a.gamma) * 6 - a.q, -0.7, 0.7), rud: a.onGround ? 0 : 0.06, thr: h < 30 ? 0 : 0.2, brake: a.onGround ? 0.4 : 0 });
      const k = f.rec.f.length; f.tick(1 / 240); if (i % 10 === 0 || f.rec.f.length > k) S.panelState(f, o); if (f.rec.f.length > k) live.push([f.ac.t, JSON.parse(JSON.stringify(S.panelState(f, o)))]);
    }
    assert.ok(live.length > 60 && f.ac.air.onGround, `${id}: ${f.crashed} ${live.length} ${f.ac.t.toFixed(0)} s, ${f.ac.air.hWheel.toFixed(1)} m`); const whos = new Set(), pick = (P) => JSON.stringify([P.modes, P.stick, P.bus && [P.bus.law, P.bus.spl, P.bus.lever > 0.02, P.bus.abrk], P.b7 && [P.b7.sb, P.b7.add], P.gnd, P.spd.app]), n = {}, q = (k, a, b, tol) => { n[k] = Math.max(n[k] ?? 0, Math.abs(a - b) / tol); };
    for (const [t, L] of live) { if (t < f.ac.t - 60) continue; const R = S.panelReplay(f, f.rec.at(t), o); whos.add(L.modes.ap); assert.equal(pick(R), pick(L), `${id} ${t.toFixed(1)} s, ${L.ra.toFixed(0)} ft`); q('cmd', L.spd.cmd, R.spd.cmd, 0.01); if (L.modes.ap !== 'AP') q('trim', L.trim, R.trim, 0.01); q('fuel', L.fuel.used, R.fuel.used, 0.01 * f.ac.t / 3600 * L.eng[0].ff * L.eng.length + 0.02); }
    assert.deepEqual([...whos].sort(), ['AP', assist ? 'ASSIST' : 'MAN'], id); for (const [k, v] of Object.entries(n)) assert.ok(v <= 1, `${id}: ${k} ${v.toFixed(2)} of its tolerance`);
  }
});
