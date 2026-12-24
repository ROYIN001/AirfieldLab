// ───────────────────────── What the page says and shows around a flight (pure, no DOM) ─────────────────────────
// The small decisions of 90-app.js that need no page, so that test/flow.test.mjs can run them. The names of the pure files it uses
// (10-atmo.js, 15-geo.js, 20-flight.js, 23-levers.js, 24-panel.js) stand inside functions only.

// How far to scroll the window (px) so that a box from top to bottom (measured from the window's top) is in sight: not at
// all when it is, else its top to the window's top, also for a box taller than the window.
function viewScroll(top, bottom, winH) { return top >= 0 && bottom <= winH ? 0 : top; }

// Left edge (CSS px) of the 170 px ILS and PAPI widget in a view of w × h; thr: the throttle rail is on. In a wide, low view
// (a phone on its side) the rail reaches up beside it, so the widget stands left of the rail.
function ilsWidgetX(w, h, thr) { return w - (thr && w > 560 && h < 392 ? 252 : 182); }

// The pilot moved the lever (was → now) while the autothrottle holds the speed: the move does nothing.
function thrIgnored(f, was, now) { return f.pilot === 'man' && !!f.opts.assist && !!f.opts.autoThr && now !== was; }

// Whether the screen must stay on: a flight that runs (watched on the Autopilot too, minutes without a touch) and a replay.
function awake(mode, state, warp) { return mode === 'train' && (state === 'replay' || (state === 'fly' && warp > 0)); }

// The title beside the flight. ap: the Autopilot flies; off: the words for how it left the runway in this approach (off its
// side, past its end), which ends the evaluation (phase DONE) while the aircraft may still roll.
function flightTitle({ phase, rwy, ap, leaving, off }) {
  if (leaving) return 'go-around: ไต่ขึ้นตรงแนวทางวิ่ง';
  return { CIRCUIT: `วงจรฝึก ทางวิ่ง ${rwy}`, APP: `ร่อนเข้าหาทางวิ่ง ${rwy}`, FLARE: ap ? 'Flare: กำลังเชิดหัวก่อนแตะพื้น' : 'Flare: ดึงคันช้า ๆ ก่อนแตะพื้น', ROLLOUT: 'วิ่งบนทางวิ่งและเบรก', DONE: off || 'หยุดเรียบร้อย', STOP: 'หยุดเรียบร้อย', CRASH: 'เครื่องบินกระแทกพื้น' }[phase] || 'กำลังบิน';
}

// The message at the start of a replay, which begins 28 s before the touchdown or, without one, before the end. A crash
// records a touchdown too.
function replayText(f) {
  return f.crashed ? 'กำลังเล่นซ้ำช่วงท้ายก่อนกระแทกพื้น' : f.ev.td ? 'กำลังเล่นซ้ำตั้งแต่ 28 วินาทีก่อนแตะพื้น' : 'กำลังเล่นซ้ำ 28 วินาทีสุดท้ายของเที่ยวบิน';
}

// Where the guidance is, for a pilot who has just got the controls: the circles are drawn in the cockpit view only. C goes
// there from the chase camera only, so the key is named only then. Without the HUD the flight director of the panel leads, in a
// cockpit that works (cab); without one only the HUD does.
function cueTh(cam, touch, hud = true, cab = true) {
  if (cam !== 'cockpit') return `ดูวงกลมนำทางได้ที่กล้อง “ห้องนักบิน + HUD” ในแถบล่างของภาพ${cam === 'chase' && !touch ? ' (คีย์ C)' : ''}`;
  if (hud) return 'พาวงกลมเขียว (ทางที่เครื่องไป) ไปทับวงกลมชมพู';
  return cab ? `ปิด HUD อยู่ ดู flight director บนจอ PFD ที่ปุ่ม “แผงหน้าปัด”${touch ? '' : ' (คีย์ U)'} หรือเปิด HUD เพื่อดูวงกลมนำทาง` : 'ปิด HUD อยู่ เปิด HUD เพื่อดูวงกลมนำทาง';
}

// The camera at the start of a flight, and in its setup (man false). pick: what the viewer chose in this visit, any: last of
// all, man: last for a hand flight; null: nothing yet. A hand flight starts in the cockpit, where the circles are (the owner's
// choice of 2026-12-24), the others behind the aircraft.
function startCam(pick, man) { return (man ? pick.man : pick.any) || (man ? 'cockpit' : 'chase'); }

// The pink circle (x, y in a picture of w × h) where it is not whole in the picture, as on a phone held upright in a crosswind:
// the place of an arrow m inside the edge and the way it points (rad, clockwise from the right), else null. r: the circle's radius.
function cueEdge(x, y, w, h, r, m) {
  if (x >= r && x <= w - r && y >= r && y <= h - r) return null;
  const ex = Math.max(m, Math.min(w - m, x)), ey = Math.max(m, Math.min(h - m, y)); return { x: ex, y: ey, ang: Math.atan2(y - ey, x - ex) };
}

// The lines under the airspeed of the HUD, ap: the flight's Approach. Its approach speed stands there only while it is the speed to fly:
// on a leg of a circuit (leg) and with the flaps short of landing (Approach.leg) the speed of that moment is named SPD, as on the FMA.
function hudSpeeds(ap, leg) {
  const v = (x) => String(Math.round(x)), now = `SPD ${v(ap.cmd)}`;
  return leg ? [now] : [`${ap.label} ${v(ap.Vref)}${ap.Keep >= 0.5 ? '+' + v(ap.Keep) : ''}`, ap.leg ? now : `${ap.kind === 'airbus' ? 'VAPP' : 'Vapp'} ${v(ap.cmd)}`];
}

// ── the cockpit view: looking round, levers, HUD ──
// The looks a cockpit offers (look.presets of its row) that have a button on the picture, in this order. A type whose picture has no
// cockpit of its own looks to the sides at least.
const LOOK_NAMES = { home: 'มองตรงไป', panel: 'แผงหน้าปัด', ecam: 'จอเครื่องยนต์', levers: 'คันโยก', gear: 'คันล้อ', pedestal: 'แท่นกลาง', overhead: 'แผงเหนือศีรษะ', left: 'ซ้าย', right: 'ขวา' };
const LOOK_SIDES = { presets: { left: [-80, -6, 62], right: [80, -6, 62] } };
const lookChips = (presets) => Object.keys(LOOK_NAMES).filter((k) => presets[k]).map((k) => [k, LOOK_NAMES[k]]);
const LOOK_ACT = { ahead: 'home', panel: 'panel' };   // the keys and the buttons of a gamepad that turn the head to a look
// How to look round, said once a visit in one line (the setup's help has the rest). levers: those of the model itself can be worked
const lookTh = (touch, levers) => `${touch ? 'ลากนิ้วบนภาพ' : 'ลากเมาส์บนภาพ'}เพื่อหันมอง${levers ? ` · ${touch ? 'แตะ' : 'คลิก'}หรือลากคันในภาพได้` : ''}`;

// What is in the seat of the type flown: 'none' (its picture has no cockpit that works), 'wait' (the file of the model is on its way),
// 'ready', or 'lost' (it could not be loaded). has: such a file belongs to the type; ck: a cockpit is there; over: the loading has ended.
const cabState = (has, ck, over) => (ck ? 'ready' : !has ? 'none' : over ? 'lost' : 'wait');
// The HUD is drawn in a flight and on its result, not before it nor in a replay, so only there does its switch do anything
const hudHere = (state) => state === 'fly' || state === 'result';
// What the H key and the HUD button answer. on: the HUD now; seat: the pilot's view is shown; cab: cabState
const hudTh = (on, seat, cab) => (on ? 'เปิด HUD แล้ว' : 'ปิด HUD แล้ว') + (!seat ? ' (เห็นในกล้องห้องนักบิน)' : on ? '' : { ready: ' ความเร็วและความสูงอยู่ในแถบซ้ายบนและบนแผงหน้าปัด', wait: ' ความเร็วและความสูงอยู่ในแถบซ้ายบน กำลังโหลดห้องนักบิน' }[cab] || ' ความเร็วและความสูงอยู่ในแถบซ้ายบน');

// How much of the HUD is left while the pilot looks away (LookAround.away, 0…1): its boxes and scales go first, so that the panel can
// be read, then what is drawn on the world outside
const hudFade = (away) => ({ box: 1 - smoothstep(0, 0.55, away), sym: 1 - smoothstep(0.3, 1, away) });

// The lens of the cockpit view: as wide as the look asks, but in a narrow picture (a phone held upright) a look away from straight ahead
// opens it, at most 1.55 times, until it is about as wide as in a picture of 1.3 : 1, for which the looks at the panel are set.
const lookFov = (fov, away, aspect) => 2 * Math.atan(Math.tan(fov * DEG / 2) * lerp(1, clamp(1.3 / aspect, 1, 1.55), away)) * RAD;

// A drag on a lever: from place t (0…1 of its way) by dx, dy px along the way it has on the screen (cockpit.travel; null or seen end
// on: downward). A way shorter than 40 px is taken as 40, or a finger could not set it.
function leverDrag(way, t, dx, dy) {
  const len = way ? Math.hypot(way.x, way.y) : 0, [ux, uy] = len > 6 ? [way.x / len, way.y / len] : [0, 1];
  return clamp(t + (dx * ux + dy * uy) / Math.max(len, 40), 0, 1);
}
// The keys and buttons of the levers, and what the Flight answers: { ok, th }
const LEVER_ACT = { flapDn: (f) => f.flapStep(1), flapUp: (f) => f.flapStep(-1), gear: (f) => f.toggleGear() };
// Why a hand on this lever of the cockpit moves nothing now, '' when it does. state: of the training. The flaps and the gear answer
// for themselves when they are moved (Flight.setFlap, setGear)
const AT_ON = 'คันเร่งอัตโนมัติถือความเร็วอยู่ ถ้าจะเร่งเอง ให้ปิดในหน้าตั้งค่าก่อนบิน';
function leverNo(id, state, f) {
  if (state !== 'fly') return { setup: 'กดเริ่มบินก่อน จึงใช้คันในห้องนักบินได้', replay: 'กำลังเล่นซ้ำ คันขยับตามที่บินไว้' }[state] || LEV_TH.over;
  if (id === 'flaps' || id === 'gear') return f.leverNo();
  if (f.pilot === 'ap') return 'ออโต้ไพลอตบินอยู่ รับช่วงบังคับเองก่อน';
  return !f.opts.assist ? '' : id === 'trim' ? 'ระบบช่วยบังคับปรับ trim ให้อยู่แล้ว' : id === 'thr' && f.opts.autoThr ? AT_ON : '';
}
// Where a lever stands on its way (0…1); undefined: it is held, not drawn (trim)
const leverPlace = (id, f, thr) => ({ flaps: f.lever.flap / AC.levers.land, gear: f.lever.gear, thr })[id];
// A lever drawn to v (leverDrag). The throttle follows the hand: { thr }; flaps and gear go to the nearest detent, with the answer of the
// Flight, { ok, th }; null: it stands there already
function leverPull(id, v, f) {
  if (id === 'thr') return { ok: true, thr: v };
  const flaps = id === 'flaps', to = Math.round(v * (flaps ? AC.levers.land : 1));
  return to === (flaps ? f.lever.flap : f.lever.gear) ? null : flaps ? f.setFlap(to) : f.setGear(to);
}
// A lever clicked on that side (cockpit.hit): a detent, the other way for the gear, a tenth of the throttle
const leverClick = (id, side, f, thr) => (id === 'thr' ? { ok: true, thr: clamp(thr + 0.1 * side, 0, 1) } : id === 'flaps' ? f.flapStep(side) : f.toggleGear());
// What a lever of the cockpit does when it is clicked on that side, for the label beside the mouse
function leverTip(id, side, L, i, gear) {
  if (id === 'gear') return L.gear.retract ? `คันล้อ: คลิกเพื่อ${gear ? 'เก็บ' : 'กาง'}ล้อ` : LEV_TH.fixed;
  if (id === 'thr') return 'คันเร่ง: ลากเพื่อปรับกำลัง';
  if (id === 'trim') return `trim: กดค้างเพื่อให้${side > 0 ? 'หัวขึ้น' : 'หัวลง'}`;
  if (id !== 'flaps') return '';
  const to = L.flaps[i + side]; return `คันแฟลป ${L.flaps[i].label}: ${to ? `คลิกเพื่อ${side > 0 ? 'กาง' : 'เก็บ'}เป็น ${to.label}` : side > 0 ? 'กางสุดแล้ว' : 'เก็บสุดแล้ว'}`;
}
// The landing light of the aircraft (cd), at night only. on: its switch, which explore does not have; done: the flight has ended (dimmed)
const landLight = (on, night, done) => (on ? 5200 * night * (done ? 0.2 : 1) : 0);
// The lever buttons on the picture. L: AC.levers, c: Flight.config(), f: the flaps now → { name, sub: degrees and which way they go,
// lever and at: the lever and the flaps along its gate (0…1, a step per detent), up, down: what the buttons do; gear: 'down' locked,
// 'move', 'up' (null: fixed), gearTh, gearDo }
function leverView(L, c, f) {
  const F = L.flaps, k = levPiece(L, f), at = (k && k - 1 + (f - F[k - 1].f) / (F[k].f - F[k - 1].f)) / L.land, lever = c.flap / L.land, next = F[c.flap + 1], back = F[c.flap - 1];
  const gear = !L.gear.retract ? null : c.gearMoving || (c.gear && !c.gearLocked) ? 'move' : c.gearLocked ? 'down' : 'up';
  return { name: F[c.flap].label, sub: `${Math.round(c.flapDeg)}°${c.flapMoving ? (lever > at ? ' ▼' : ' ▲') : ''}`, lever, at, up: back ? `เก็บแฟลปเป็น ${back.label}` : 'แฟลปเก็บสุดแล้ว', down: next ? `กางแฟลปเป็น ${next.label}` : 'แฟลปกางสุดแล้ว',
    gear, gearTh: gear && { down: 'ล้อลง', up: 'ล้อเก็บ', move: c.gear ? 'กำลังกาง' : 'กำลังเก็บ' }[gear], gearDo: c.gear ? 'เก็บล้อ' : 'กางล้อ' };
}
// The row of the gear and flaps in the live criteria: what is still missing; no fault yet high above the first gate
function cfgRow(L, c, f, low) {
  const g = !L.gear.retract || c.gearLocked, fl = f > 0.95, miss = [!g && (c.gear ? 'ล้อกำลังกาง' : 'ล้อยังเก็บอยู่'), !fl && (c.flapMoving && c.flap === L.land ? 'แฟลปกำลังกาง' : `แฟลป ${L.flaps[c.flap].label}`)].filter(Boolean);
  return [L.gear.retract ? 'ล้อลงและแฟลปลงจอด' : 'แฟลปลงจอด', miss.length ? (low ? 'bad' : '') : 'ok', miss.join(' · ') || 'ครบ'];
}
// How the flight starts (Flight's config): clean where the pilot chose it, flies by hand and cleanRefused has no objection (no: its reason)
const startConfig = (pick, pilot, no) => (pick === 'clean' && pilot === 'man' && !no ? 'clean' : 'land');
// The button of that start and what it means, by whether the gear comes up: some types have flaps out already, so it says what the pilot does
const cleanName = (retract) => `ตั้งเอง: ${retract ? 'กางล้อและแฟลปเอง' : 'กางแฟลปเอง'}`;
const cleanHint = (retract) => `ตั้งเองคือบินเองและ${retract ? 'กางล้อกับแฟลปเอง' : 'กางแฟลปเอง'}ระหว่างร่อน ให้ครบก่อนถึงจุดตรวจ`;
// What a flight that starts clean asks of the pilot. f: such a Flight; unit: of the HUD's speed; gate: ft of the first gate
function cleanBrief(f, unit, gate) {
  const L = AC.levers, G = L.gear, i = f.lever.flap, nm = (gate * FT / Math.tan(FIELD.gs * DEG) - FIELD.aim) / NM, kt = (v) => Math.round(v);
  return { start: `${G.retract ? 'ล้อเก็บ · ' : ''}แฟลป ${L.flaps[i].label} · ${kt(f.ac.kias())} ${unit}`, by: `ก่อน ${gate.toLocaleString('en-US')} ft (ราว ${nm.toFixed(1)} NM จากหัวทางวิ่ง)`,
    todo: [G.retract && `กางล้อ${G.vloDn === null ? '' : ` ≤ ${kt(G.vloDn)}`}`, ...L.flaps.slice(i + 1).map((d) => `แฟลป ${d.label}${d.vfe === null ? '' : ` ≤ ${kt(d.vfe)}`}`)].filter(Boolean).join(' → ') + ` ${unit}` };
}

// The word called over the picture for what is wrong now, the worst first ('' for nothing), in the order of a ground proximity
// warning: sink rate, gear, speed limits, glide path. A gear on its way down is not called above the last height it must be locked at.
function warnCall(f, warn, gearDown) {
  const a = f.ac.air, low = !a.onGround && a.h < 300, leg = f.run && !f.run.final;
  if (f.ev.stallHorn) return 'STALL';
  if (low && a.vs / FT * 60 < -1200) return 'SINK RATE';
  if (warn.includes('gear') && (!gearDown || a.hWheel < LEV.warnFt * FT)) return 'GEAR';
  if (warn.includes('vfe')) return 'FLAP SPEED';
  if (warn.includes('vlo') || warn.includes('vle')) return 'GEAR SPEED';
  return low && a.h > 15 && a.gsDots < -1.6 && a.s < 0 && !leg ? 'GLIDESLOPE' : '';
}

// ── the instruments of a replay ──
// panelState (24-panel.js) reads a Flight; a replay has only the samples of its Recorder. panelReplay puts a sample p
// (Recorder.at) into a stand-in with the shape of that flight and reads that, so every screen and lever shows the recorded moment.
// Recorded: attitude, speed, height, vertical speed, deviations, throttle, flaps, gear, levers, brake, stall horn, leg, who flew and in which mode, the
// commanded speed, the trim, the pilot's hands and feet, the ground spoilers. Worked out from the samples: the way over the ground, the turn and (panelState)
// the fuel burnt until then. Not recorded: gusts, load factor, the flight director (off).
const REPLAY = new WeakMap();
function panelReplay(fl, p, o) {
  let R = REPLAY.get(fl);
  if (!R) {
    const ac = Object.create(fl.ac); Object.assign(ac, { air: {}, cmd: {}, x: new Float64Array(13), kias: () => ac.air.kias });
    const run = fl.run && Object.create(fl.run, { at: { value: { i: 8 }, writable: true } });
    R = Object.create(fl, { ac: { value: ac }, run: { value: run }, lever: { value: {} }, laws: { value: {} }, ap: { value: { out: null } }, ev: { value: {} }, pilot: { value: 'ap', writable: true }, opts: { value: {} }, input: { value: {} }, leaving: { value: false, writable: true }, appr: { value: Object.create(fl.appr, { cmd: { value: 0, writable: true } }) }, cue: { value: () => ({ phiCmd: ac.air.phi, gammaCmd: ac.air.gamma }) }, crashed: { value: false } }); REPLAY.set(fl, R);
  }
  const { ac } = R, a = ac.air, L = AC.levers, h = 0.1, A = fl.rec.at(p.t - h), B = fl.rec.at(p.t + h), dt = Math.max(B.t - A.t, 1e-3), psi = (q) => qToEuler(q)[2];
  const vn = (B.n - A.n) / dt, ve = (B.e - A.e) / dt, vs = p.vs * FT / 60, turn = wrapPi(psi(B.q) - psi(A.q)) / dt, at = ac.atm(p.h), onGround = p.wow > 0;
  ac.t = p.t; ac.x.set([p.n, p.e, p.d, vn, ve, -vs, ...p.q]);
  for (const [k, s] of [['flaps', 'fl'], ['gearPos', 'gr'], ['thr', 'thr'], ['brake', 'brake'], ['de', 'de'], ['da', 'da'], ['dr', 'dr']]) ac[k] = p[s];
  ac.cmd.flaps = p.fc; ac.cmd.gear = p.gc; ac.spOut = p.sp === 2; ac.spArm = p.sp === 1; ac.spoil = ac.spOut ? 1 : 0;
  Object.assign(a, { kias: p.ias, h: p.h, hWheel: p.hw, vs, onGround, rho: at.rho, V: iasToCas(AC.kias, p.fl, p.ias) * KT * Math.sqrt(RHO0 / at.rho), gs: p.gs * KT, s: p.s, t: p.tl, antS: p.s + AC.gsAnt[0], locDots: p.locd, gsDots: p.gsd,
    phi: p.phi * DEG, theta: p.theta * DEG, psi: psi(p.q), beta: p.beta * DEG, wind: ac.wind.mean(Math.max(p.h, 1)), nz: 1 });
  a.track = p.gs > 5 ? Math.atan2(ve, vn) : a.psi; a.gamma = Math.atan2(vs, Math.max(a.gs, 1)); a.alpha = onGround ? a.theta : a.theta - a.gamma;
  a.q = turn * Math.sin(a.phi) * Math.cos(a.theta); a.r = turn * Math.cos(a.phi) * Math.cos(a.theta); a.ny = onGround ? 0 : at.rho * a.V * a.V * AC.S * (AC.CYb * a.beta + AC.CYdr * p.dr) / (2 * AC.m * G0);
  R.lever.flap = levNear(L, p.fc); R.lever.gear = p.gc ? 1 : 0; R.ev.stallHorn = !!p.horn; R.laws.trimDe = p.tde;
  R.pilot = p.mode === 'MAN' ? 'man' : 'ap'; R.ap.mode = p.mode; R.opts.assist = !!(p.who & 1); R.opts.autoThr = !!(p.who & 2); R.leaving = !!(p.who & 4); R.appr.setAt(R.pilot === 'ap' || R.opts.autoThr); R.appr.cmd = p.vc;
  R.input.x = p.sx; R.input.y = p.sy; R.input.rud = p.sr; R.input.brake = p.sb; if (R.run) R.run.at.i = p.lg;
  const S = panelState(R, o); S.fd.on = false; return S;
}
