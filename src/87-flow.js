// ───────────────────────── What the page says and shows around a flight (pure, no DOM) ─────────────────────────
// The small decisions of 90-app.js that need no page, so that test/flow.test.mjs can run them.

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
// there from the chase camera only, so the key is named only then.
function cueTh(cam, touch) { return cam === 'cockpit' ? 'พาวงกลมเขียว (ทางที่เครื่องไป) ไปทับวงกลมชมพู' : `ดูวงกลมนำทางได้ที่กล้อง “ห้องนักบิน + HUD” ในแถบล่างของภาพ${cam === 'chase' && !touch ? ' (คีย์ C)' : ''}`; }
