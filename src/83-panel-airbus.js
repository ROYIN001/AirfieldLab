// ── Screens of the Airbus flight deck ──
// Drawn with 81-panel-kit.js from panelState (S.bus and S.stick are its Airbus part) for the A320 family, and for the A330-300, which sits in
// the same cockpit here. What stands where, the colours of the marks and the words of the mode panel follow public descriptions of
// the type: Airbus, "PFD Speed Indications" (Smartcockpit; research 03-a320-a321.md [L28]) and the operating manual as the research quotes
// it (09-afcs-autoland.md [O24][O26][O30]); the rest is known from photographs (ค่าประมาณ).
// The drawing is ours. No airspeed figure stands beside the tape: the type has none, the yellow line on the scale is the reading.
//
// What the sim does not have is not lit: no flight plan beyond the approach, no managed descent, no failure pages. The modes shown are abModes().
// Colours in the type's way, within AC 25-11B: green what is engaged or normal, cyan what the crew sets or what is armed, magenta what the
// computers work out (managed speed, ILS), amber caution, red warning, yellow the aircraft's own marks.
const AB = { w: '#f4f6f8', g: '#22e83c', c: '#22dcf4', m: '#ff7df0', a: '#ffa41c', r: '#ff2d20', y: '#fff01e', tape: '#56626d', face: '#46545f', key: '#1c252b', lcd: '#ffb768', win: '#0a0d0f' };
const abPad = (v, n) => pkPad(Math.max(0, v), n), abTo = (v, step) => pkInt(Math.round(v / step) * step);
const abGnd = (S) => S.gnd;
const abDirect = (S) => !!S.bus && S.bus.law === 'DIRECT';

// Fixes of the approach flown, [name, east, north (m from the ARP), height ft]: intermediate, final approach point; the runway follows. AIP Thailand AD 2.24,
// AIRAC 29 OCT 2026, charts 299097 (21R), 299096 (21L), 299098 (03L), 299599 (03R), read in docs/research/05-airport-city/5a-aip.md
const AB_FIX = {
  '21R': [['BD111', 9823.6, 17937.0, 2600], ['RENIL', 5086.7, 9284.4, 1600]], '21L': [['BD111', 9823.6, 17937.0, 2600], ['LUGSO', 5427.1, 9085.0, 1600]],
  '03L': [['LURPO', -6656.8, -12154.6, 1900], ['BD310', -3989.4, -7280.9, 1100]], '03R': [['REMAT', -6058.4, -11868.4, 1900], ['BD320', -3388.1, -6996.3, 1100]],
};

// What the mode panel says about what the sim flies. LAND stands for both axes from 400 ft on an ILS that is held on both ("LAND mode automatically
// engages when the LOC and G/S modes are engaged, and the aircraft is below 400 ft RA" [O26]); the approach to 03R is a managed RNP approach, FINAL APP. With the
// levers pulled back the autothrust is off and leaves its column. In DIRECT nothing steers the rollout. cap: what the aircraft can land with [O28][O30]; an automatic landing keeps
// it down to the rollout, also after the levers are pulled back at 10 ft (what goes on under the alert height does not lower it any more; no public page found, so ค่าประมาณ). FLARE
// comes at 40 ft, THR IDLE at 30 ft and ROLL OUT stays to the end: https://docs.flybywiresim.com/pilots-corner/a32nx/a32nx-advanced-guides/flight-guidance/autoland/ (read 2026-12-24).
// Away from the runway: SRS and GA TRK, with no capability, and MAN TOGA (man) when the pilot has pushed the levers there himself
function abModes(S) {
  const M = S.modes, ils = S.nav.appr === 'ILS', ra = S.ra ?? 9999, at = M.at && !(S.bus && S.bus.lever === 0), o = { at, man: '', thr: !at ? '' : M.thr === 'RETARD' ? 'THR IDLE' : 'SPEED', vert: '', lat: '', both: '', vArm: '', lArm: '', cap: ['', ''], ap: M.ap !== 'AP' ? '' : ils ? 'AP1+2' : 'AP1' };
  if (M.lat === 'ROLLOUT') o.both = 'ROLL OUT';
  else if (M.lat === 'GA') { o.vert = 'SRS'; o.lat = 'GA TRK'; if (!at && S.bus && S.bus.rating === 'TOGA') o.man = 'TOGA'; }
  else if (M.vert === 'FLARE') o.both = 'FLARE';
  else if (M.lat === 'LOC' && M.vert === 'G/S' && ra < 400) o.both = 'LAND';
  else if (M.lat === 'LNAV' && M.vert === 'VPATH') o.both = 'FINAL APP';
  else { o.vert = M.vert; o.lat = M.lat; if (M.vert === 'V/S') o.vArm = ils ? 'G/S' : 'FINAL'; if (M.lat === 'HDG') o.lArm = ils ? 'LOC' : 'APP NAV'; }
  if (ils && (!abGnd(S) || M.ap === 'AP') && (o.both || (M.lat === 'LOC' && M.vert === 'G/S'))) o.cap = M.ap !== 'AP' ? ['CAT 1', ''] : M.at ? ['CAT 3', 'DUAL'] : ['CAT 2', ''];
  return o;
}
// the vertical speed on the 3° path at this ground speed, what V/S would be set to (to 100 fpm)
const abVs = (S) => -Math.round(S.gs * KT * Math.tan(FIELD.gs * DEG) / FT * 60 / 100) * 100;
// Limits of the speed scale: the lowest maximum now, and the marks of the speeds that are flown with the lever where it stands. Green dot belongs to the
// clean wing, S to the first detent, F to the next ones [L28]: the letters stand at the speeds the autothrust of the sim holds there (AC.levers)
function abSpeeds(S) {
  const V = S.spd, C = S.cfg, d = C.flaps && C.flaps[C.flap], out = { max: Math.min(V.vmo ?? 999, V.vfe ?? 999, C.gearPos > 0 ? V.vle ?? 999 : 999), next: V.vfeNext, mark: null };
  if (d && d.v != null && C.flap < C.land) out.mark = { k: C.flap === 0 ? 'O' : C.flap === 1 ? 'S' : 'F', v: d.v };
  return out;
}
// slat angle now, from the place of the flaps between two detents
function abSlat(C) { const F = C.flaps || []; let i = 1; while (i < F.length - 1 && F[i].f < C.f) i++; const a = F[i - 1], b = F[i]; return !a || !b ? 0 : lerp(a.slat || 0, b.slat || 0, clamp((C.f - a.f) / ((b.f - a.f) || 1), 0, 1)); }

// ── Primary flight display ──
// The attitude picture has straight sides and round ends: a circle of radius ABP.R cut at ABP.W to each side
const ABP = { x: 348, y: 400, R: 232, W: 178, ppd: 13, top: 196, bot: 604, vk: 408 / 84, hk: 408 / 1100 };
function abBall(g) { const a = Math.asin(ABP.W / ABP.R), { x, y, R } = ABP; g.beginPath(); g.arc(x, y, R, -Math.PI / 2 - a, -Math.PI / 2 + a); g.arc(x, y, R, Math.PI / 2 - a, Math.PI / 2 + a); g.closePath(); }
// a strip of the speed scale from y0 to y1: two colours in turn (barber pole) or one
function abPole(g, x, y0, y1, w, col, under, from) {
  if (y1 - y0 < 1) return; if (!under) { pkBox(g, x, y0, w, y1 - y0, col); return; }
  g.save(); g.beginPath(); g.rect(x, y0, w, y1 - y0); g.clip(); pkBox(g, x, y0, w, y1 - y0, under); const p = 20, up = from === y1 ? -1 : 1; for (let q = from; up > 0 ? q < y1 : q > y0; q += up * p) pkBox(g, x, up > 0 ? q : q - p / 2, w, p / 2, col); g.restore();
}
function abSpeedTape(g, S) {
  const { y: cy, top, bot, vk: k } = ABP, X = 104, V = S.spd, v = Math.max(30, S.ias), Y = (u) => cy - (u - v) * k, L = abSpeeds(S), in2 = (y) => clamp(y, top, bot), gnd = abGnd(S), direct = abDirect(S);
  pkTape(g, 6, top, X - 6, bot - top, v, k, { side: 'r', major: 20, minor: 10, px: 29, long: 15, short: 15, min: 30, max: 480, label: (u) => abPad(u, 3), bg: AB.tape, col: AB.w }); pkLine(g, X, top, X, Math.min(bot, Y(30)), AB.w, 3);
  g.save(); g.beginPath(); g.rect(0, top, 172, bot - top); g.clip();
  // too fast: red and black above the lowest limit; two amber bars where the flaps may go out one more detent
  abPole(g, X + 3, top, in2(Y(L.max)), 13, AB.r, '#000', in2(Y(L.max))); if (L.next && L.next < L.max) for (const d of [-4, 4]) pkLine(g, X + 2, Y(L.next) + d, X + 24, Y(L.next) + d, AB.a, 4);
  // too slow, in the air: VLS amber, then the protected range (alpha prot, where the stall warning of the sim stands) and alpha max, its 1-g stall
  if (!gnd && V.vs > 0) {
    const n = Math.sqrt(clamp(S.nz || 1, 0.8, 1.6)), prot = V.vsw * n, max = V.vs * n, vls = S.bus ? S.bus.vls : V.ref;
    if (!direct) { if (vls > prot) { pkLine(g, X, Y(vls), X + 14, Y(vls), AB.a, 3); pkLine(g, X + 13, Y(vls), X + 13, Y(prot), AB.a, 4); } abPole(g, X + 3, in2(Y(prot)), in2(Y(max)), 13, AB.a, '#000', in2(Y(prot))); abPole(g, X + 3, in2(Y(max)), bot, 13, AB.r); }
    else { pkLine(g, X, Y(vls), X + 14, Y(vls), AB.a, 3); pkLine(g, X + 13, Y(vls), X + 13, Y(prot), AB.a, 4); abPole(g, X + 3, in2(Y(prot)), bot, 13, AB.r, '#000', in2(Y(prot))); }
  }
  if (L.mark && !gnd) { const y = Y(L.mark.v); if (L.mark.k === 'O') pkDisc(g, X + 24, y, 8, null, AB.g, 4); else { pkLine(g, X, y, X + 14, y, AB.g, 4); pkText(g, L.mark.k, X + 44, y, 28, AB.g); } }
  g.restore();
  // the trend arrow ends at the speed in 10 s (docs.flybywiresim.com/pilots-corner/a32nx/a32nx-briefing/pfd/speedtape/, read 2026-12-24; S.iasTrend is that in 6 s)
  const far = S.iasTrend / 6 * 10; if (S.ias > 30 && Math.abs(far) > 2) { const e = clamp(Y(v + far), top, bot), up = e < cy ? 1 : -1, x = X - 26; pkLine(g, x, cy, x, e + up * 10, AB.y, 4); pkPoly(g, [x, e, x - 9, e + up * 16, x + 9, e + up * 16], AB.y); }
  // the target: magenta while the computers choose it, which is always the case here
  const t = V.cmd, y = Y(t); if (t == null) return; if (y < top) pkText(g, abPad(t, 3), 56, top - 24, 29, AB.m); else if (y > bot) pkText(g, abPad(t, 3), 56, bot + 24, 29, AB.m); else pkPoly(g, [X + 1, y, X + 30, y - 18, X + 30, y + 18], null, AB.m, 4);
  pkLine(g, 0, cy, X + 4, cy, AB.y, 5); pkPoly(g, [X - 1, cy, X + 22, cy - 9, X + 22, cy + 9], AB.y);
}
function abAltitude(g, S, mem) {
  const { y: cy, top, bot, hk: k } = ABP, x = 592, w = 80, v = S.alt, low = S.nav.appr && S.sel.min != null && v < S.sel.min && !abGnd(S) && S.modes.ap !== 'AP', col = low ? AB.a : AB.g;
  pkTape(g, x, top, w, bot - top, v, k, { side: 'r', major: 500, minor: 100, px: 27, long: 12, short: 12, label: (u) => (u < 0 ? '' : abPad(u / 100, 3)), bg: AB.tape, col: AB.w }); pkLine(g, x + w, top, x + w, bot, AB.w, 3);
  // the ground: a red ribbon that meets the window at touchdown
  if (S.ra !== null && S.ra < 570) { const y = cy + S.ra * k; if (y < bot) pkBox(g, x + w + 3, y, 11, bot - y, AB.r); }
  const s = S.sel.alt; if (s != null) { const y = cy - (s - v) * k; if (y < top) pkText(g, pkInt(s), x + w / 2 + 4, top - 24, 29, AB.c); else if (y > bot) pkText(g, pkInt(s), x + w / 2 + 4, bot + 24, 29, AB.c); else pkPoly(g, [x + w + 3, y - 44, x - 10, y - 44, x - 10, y - 12, x + 2, y, x - 10, y + 12, x - 10, y + 44, x + w + 3, y + 44], null, AB.c, 4, true); }
  pkPoly(g, [x - 8, cy - 25, x + w - 9, cy - 25, x + w - 9, cy - 38, x + w + 41, cy - 38, x + w + 41, cy + 38, x + w - 9, cy + 38, x + w - 9, cy + 25, x - 8, cy + 25], '#000', AB.y, 3.5);
  pkRoll(g, x + w + 37, cy, v, { px: 40, cw: 24, h: 44, step: 20, n: 5, lastPx: 29, lastH: 70, col });
  pkText(g, 'QNH', 604, 690, 27, AB.w, 'l'); pkText(g, pkInt(S.qnh), 660, 690, 30, AB.c, 'l');
}
function abVsi(g, S, mem) {
  const cy = ABP.y, H = 212, x = 742, vs = S.vs, at = (v) => cy - Math.sign(v) * table1([0, 500, 1000, 2000, 6000], [0, 0.25, 0.46, 0.72, 0.96], Math.min(6000, Math.abs(v))) * H, ra = S.ra ?? 9999;
  pkPoly(g, [x, cy - H, x + 26, cy - H, x + 54, cy - H * 0.55, x + 54, cy + H * 0.55, x + 26, cy + H, x, cy + H], AB.tape); pkLine(g, x - 1, cy, x + 14, cy, AB.y, 5);
  g.strokeStyle = AB.w; g.lineWidth = 3; g.beginPath(); for (const s of [-1, 1]) for (const [u, L] of [[500, 9], [1000, 14], [1500, 9], [2000, 14], [6000, 14]]) { g.moveTo(x + 12, at(u * s)); g.lineTo(x + 12 + L, at(u * s)); } g.stroke();
  for (const s of [-1, 1]) for (const u of [1000, 2000, 6000]) pkText(g, pkInt(u / 1000), x + 6, at(u * s), 20, AB.w);
  // amber: over 6,000 fpm, or a sink of 2,000 fpm under 2,500 ft and of 1,200 under 1,000 ft
  const col = Math.abs(vs) > 6000 || (ra < 1000 && vs < -1200) || (ra < 2500 && vs < -2000) ? AB.a : AB.g, Y = at(vs); g.save(); g.beginPath(); g.rect(x, cy - H, 58, 2 * H); g.clip(); pkLine(g, x + 110, cy, x + 14, Y, col, 5); g.restore();
  if (Math.abs(vs) >= 200) { const s = pkInt(Math.abs(vs) / 100), y = Y + (vs > 0 ? -19 : 19), W = s.length * 16 + 8; pkBox(g, x + 56 - W, y - 13, W, 26, '#000'); pkText(g, s, x + 52, y, 26, col, 'r'); }
}
function abHeading(g, S) {
  const cx = ABP.x, y = 706, h = 48, W = 178, k = 7.4, X = (d) => cx + pkWrap(d - S.hdg) * k; pkBox(g, cx - W, y, 2 * W, h, AB.tape); pkLine(g, cx - W, y, cx + W, y, AB.w, 3); for (const s of [-1, 1]) pkLine(g, cx + s * W, y, cx + s * W, y + h, AB.w, 2);
  g.save(); g.beginPath(); g.rect(cx - W, y - 40, 2 * W, h + 40); g.clip(); g.strokeStyle = AB.w; g.lineWidth = 3; g.beginPath(); for (let d = Math.ceil((S.hdg - 26) / 5) * 5; d <= S.hdg + 26; d += 5) { g.moveTo(X(d), y); g.lineTo(X(d), y + (d % 10 ? 8 : 14)); } g.stroke();
  for (let d = Math.ceil((S.hdg - 30) / 10) * 10; d <= S.hdg + 30; d += 10) { const q = ((d % 360) + 360) % 360; pkText(g, pkInt(q / 10), X(d), y + 30, q % 30 ? 22 : 29, AB.w); }
  if (S.nav.appr === 'ILS') { const x = X(S.nav.crs); pkLine(g, x, y - 28, x, y + h, AB.m, 4); pkLine(g, x - 10, y + 34, x + 10, y + 34, AB.m, 4); }
  if (S.modes.lat === 'HDG') { const x = X(S.nav.crs); pkPoly(g, [x, y, x - 13, y - 22, x + 13, y - 22], null, AB.c, 4); }
  const t = X(S.trk); pkPoly(g, [t, y + 1, t + 9, y + 14, t, y + 27, t - 9, y + 14], null, AB.g, 4); g.restore(); pkLine(g, cx, y - 14, cx, y + 26, AB.y, 6);
}
// a deviation scale: two dots each side of a yellow line and a magenta lozenge that stops, half in sight, at the end; on the RNP path a bar
function abDev(g, x, y, vert, v, brick) {
  const D = 52, P = (i) => (vert ? [x, y - i * D] : [x + i * D, y]); for (const i of [-2, -1, 1, 2]) pkDisc(g, ...P(i), 6, null, AB.w, 3); if (vert) pkLine(g, x - 14, y, x + 14, y, AB.y, 5); else pkLine(g, x, y - 14, x, y + 14, AB.y, 5); if (v == null) return;
  const [a, b] = P(clamp(v, -2.35, 2.35)); g.save(); g.beginPath(); if (vert) g.rect(x - 20, y - 2.3 * D, 40, 4.6 * D); else g.rect(x - 2.3 * D, y - 20, 4.6 * D, 40); g.clip();
  if (brick) pkBox(g, a - (vert ? 14 : 6), b - (vert ? 6 : 14), vert ? 28 : 12, vert ? 12 : 28, AB.m); else pkPoly(g, vert ? [a, b - 15, a + 10, b, a, b + 15, a - 10, b] : [a - 15, b, a, b - 10, a + 15, b, a, b + 10], null, AB.m, 4); g.restore();
}
// The mode panel: five columns, engaged on the first line, armed on the second, messages on the third. A mode that has just changed has a white frame for 10 s
const AB_COL = [0, 172, 344, 512, 664, 800];
function abFma(g, S, mem) {
  const m = abModes(S), y = [27, 62, 96], mid = (i, j = i) => (AB_COL[i] + AB_COL[j + 1]) / 2, box = mem.fma || (mem.fma = {});
  const put = (s, i, j, row, col, px = 28) => { if (s) pkText(g, s, mid(i, j), y[row], px, col, 'c'); }, eng = (key, s, i, j) => {
    const b = box[key]; if (!b || S.t < b.t0) box[key] = { s, t: -99, t0: S.t }; else if (b.s !== s) { b.s = s; b.t = S.t; } if (box[key].t0 > S.t) box[key].t0 = S.t; put(s, i, j, 0, AB.g); if (s && S.t - box[key].t < 10) pkBox(g, mid(i, j) - s.length * 8.8 - 7, y[0] - 18, s.length * 17.6 + 14, 35, null, AB.w, 3);
  };
  const usePitch = abDirect(S) && !abGnd(S); for (const i of [1, m.both ? 0 : 2, 3, 4]) if (i) pkLine(g, AB_COL[i], 6, AB_COL[i], i === 2 && usePitch ? 78 : 112, AB.w, 3);
  eng('thr', m.thr, 0, 0); if (m.man) { put('MAN', 0, 0, 0, AB.w); put(m.man, 0, 0, 1, AB.w); pkBox(g, mid(0) - 45, 8, 90, 72, null, AB.w, 3); } if (m.both) eng('both', m.both, 1, 2); else { eng('vert', m.vert === 'V/S' ? `V/S ${abVs(S) < 0 ? '-' : '+'}${Math.abs(abVs(S))}` : m.vert, 1, 1); eng('lat', m.lat, 2, 2); }
  put(m.vArm, 1, 1, 1, AB.c); put(m.lArm, 2, 2, 1, AB.c); if (usePitch) put('USE MAN PITCH TRIM', 1, 2, 2, AB.a, 26);
  put(m.cap[0], 3, 3, 0, AB.w); put(m.cap[1], 3, 3, 1, AB.w); if (S.sel.min != null && !abGnd(S)) { pkText(g, 'BARO', AB_COL[3] + 12, y[2], 26, AB.w, 'l'); pkText(g, pkInt(S.sel.min), AB_COL[4] - 10, y[2], 28, AB.c, 'r'); }
  put(m.ap, 4, 4, 0, AB.w); put('1 FD 2', 4, 4, 1, AB.w); put(m.at ? 'A/THR' : '', 4, 4, 2, AB.w);
}
pkPanel('a_pfd', 800, 800, 20, (g, S, mem) => {
  const { x: cx, y: cy, R, W, ppd } = ABP, N = S.nav, ils = N.appr === 'ILS', gnd = abGnd(S), direct = abDirect(S);
  g.save(); abBall(g); g.clip(); pkAttitude(g, cx - W, cy - R, 2 * W, 2 * R, cx, cy, ppd, S.pitch, S.roll, { sky: ['#1f6fd0', '#3f9be8'], ground: ['#8a5a22', '#6d4315'], keep: 168, line: 3, ladder: { min: 13, max: 12.4, w10: 54, w5: 27, w2: 13, px: 24, lw: 3 } });
  g.translate(cx, cy); g.rotate(-S.roll * pkD); const off = clamp(S.pitch * ppd, -168, 168);   // heading marks on the horizon, every 10°, and the limits of the pitch protection, +30° and −15°: amber crosses when it is lost
  g.strokeStyle = AB.w; g.lineWidth = 3; g.beginPath(); for (let d = Math.ceil((S.hdg - 26) / 10) * 10; d <= S.hdg + 26; d += 10) { const X = (d - S.hdg) * 7.4; g.moveTo(X, off); g.lineTo(X, off + 11); } g.stroke();
  for (const p of [30, -15]) { const Y = (S.pitch - p) * ppd; for (const k of [-1, 1]) { if (direct) { pkLine(g, k * 92 - 9, Y - 9, k * 92 + 9, Y + 9, AB.a, 4); pkLine(g, k * 92 - 9, Y + 9, k * 92 + 9, Y - 9, AB.a, 4); } else for (const d of [-5, 5]) pkLine(g, k * 92 - 14, Y + d, k * 92 + 14, Y + d, AB.g, 4); } } g.restore();
  // bank: white marks round the top, the yellow index at the sky, the slip bar under it; 67° is as far as the protection goes
  g.save(); g.translate(cx, cy); for (const a of [10, 20, 30, 45]) for (const k of [-1, 1]) { const s = Math.sin(a * k * pkD), c = -Math.cos(a * k * pkD); pkLine(g, s * R, c * R, s * (R + (a === 30 ? 22 : 12)), c * (R + (a === 30 ? 22 : 12)), AB.w, a % 30 && a !== 45 ? 6 : 3); }
  pkPoly(g, [0, -R - 1, 12, -R - 21, -12, -R - 21], AB.y); const E = W / Math.sin(67 * pkD); for (const k of [-1, 1]) { g.save(); g.rotate(k * 67 * pkD); if (direct) for (const d of [-8, 8]) pkLine(g, d, -E - 19, -d, -E - 4, AB.a, 4); else for (const d of [-5, 5]) pkLine(g, d, -E - 20, d, -E - 4, AB.g, 4); g.restore(); }
  g.rotate(-S.roll * pkD); pkPoly(g, [0, -R + 5, 15, -R + 30, -15, -R + 30], null, AB.y, 4); const q = S.slip * 32; pkPoly(g, [q - 18, -R + 35, q + 18, -R + 35, q + 23, -R + 47, q - 23, -R + 47], null, AB.y, 4); g.restore();
  if (S.fd.on) pkFD(g, cx, cy, ppd, S.fd.pitch - S.pitch, S.fd.roll - S.roll, { style: 'bars', col: AB.g, len: 92, k: 6, lw: 6 });
  pkSymbol(g, cx, cy, 84, 'wings', AB.y);
  if (S.ra !== null) { const ra = S.ra, s = ra > 50 ? Math.round(ra / 10) * 10 : ra > 10 ? Math.round(ra / 5) * 5 : Math.round(ra); pkText(g, pkInt(s), cx, cy + 204, ra < 400 ? 38 : 32, AB.g, 'c', { out: 6 }); }
  abSpeedTape(g, S); abAltitude(g, S, mem); abVsi(g, S, mem); abHeading(g, S);
  if (N.gs !== null) abDev(g, 557, cy, true, -N.gs, !ils); else if (!gnd) pkText(g, ils ? 'G/S' : 'V/DEV', 557, cy, 24, AB.r, 'c', { w: 46 });
  if (N.loc !== null) abDev(g, cx, 668, false, -N.loc, !ils); else pkText(g, ils ? 'LOC' : 'L/DEV', cx, 668, 26, AB.r);
  if (ils) { pkText(g, N.ident, 6, 690, 29, AB.m, 'l'); pkText(g, N.freq.padEnd(6, '0'), 6, 722, 29, AB.m, 'l'); if (N.dme !== null) { pkText(g, N.dme.toFixed(1), 6, 754, 29, AB.m, 'l'); pkText(g, 'NM', 78, 755, 22, AB.c, 'l'); } } else pkText(g, `RNAV${N.id}`, 6, 722, 27, AB.g, 'l');
  abFma(g, S, mem);
});

// ── Navigation display, ARC ──
// Heading up, the aircraft low in the picture, 10 NM to the arc (20 further out). The plan is the approach alone: its fixes, the runway
const ABN = { x: 400, y: 664, R: 496 };
function abPlan(S) {   // the way to go, from the aircraft's place abeam the centre line: fixes still ahead and the threshold
  const m = S.map, E = RWY_END[S.nav.id], back = (e, n) => (E.thr[1] - e) * E.u[1] + (E.thr[0] - n) * E.u[0], d = back(m.e, m.n), pts = (AB_FIX[S.nav.id] || []).filter((f) => back(f[1], f[2]) < d - 200).map(([id, e, n, h]) => ({ id, e, n, h }));
  pts.push({ id: `RW${S.nav.id}`, e: E.thr[1], n: E.thr[0] }); return { pts, from: { e: E.thr[1] - E.u[1] * d, n: E.thr[0] - E.u[0] * d }, past: d < 0 };
}
pkPanel('a_nd', 800, 800, 10, (g, S, mem) => {
  const { x: cx, y: cy, R } = ABN, N = S.nav, m = S.map, rng = Math.max(N.dist, 0) * 1.05 > 10 ? 20 : 10, k = R / rng, W = S.wind, hdg = S.hdg, half = 54, c = Math.cos(m.psi * pkD), s = Math.sin(m.psi * pkD), P = (e, n) => { const x = (e - m.e) / NM * k, y = (n - m.n) / NM * k; return [cx + x * c - y * s, cy - x * s - y * c]; };
  // range rings and their distances
  pkStill(g, mem, 'rings', 0, 0, 800, 800, (o) => {
    o.save(); o.setLineDash([16, 14]); for (const q of [0.25, 0.5, 0.75]) { const a = q === 0.25 ? 75 : 62; pkArc(o, cx, cy, R * q, -a, a, '#c9d0d6', 2.5); } o.restore();
    for (const q of [0.25, 0.5, 0.75]) for (const z of [-1, 1]) { const a = z * (q === 0.75 ? 58 : 65) * pkD; pkText(o, String(rng * q), cx + Math.sin(a) * R * q + z * 24, cy - Math.cos(a) * R * q + 14, 24, AB.c, 'c', { out: 6, outCol: '#000' }); }
  }, String(rng));
  // plan, runway, DVOR/DME
  g.save(); g.beginPath(); g.moveTo(cx, cy + 90); g.arc(cx, cy, R - 2, (-90 - half) * pkD, (-90 + half) * pkD); g.lineTo(800, 800); g.lineTo(0, 800); g.closePath(); g.clip();
  const plan = abPlan(S), E = RWY_END[N.id], rw = FIELD.rwyLen, w = 9, t = P(E.thr[1], E.thr[0]), o = P(E.thr[1] + E.u[1] * rw, E.thr[0] + E.u[0] * rw), L = Math.hypot(o[0] - t[0], o[1] - t[1]) || 1, nx = -(o[1] - t[1]) / L * w, ny = (o[0] - t[0]) / L * w;
  if (!plan.past && !abGnd(S)) { const path = [plan.from, ...plan.pts].flatMap((p) => P(p.e, p.n)); pkPoly(g, path, null, AB.g, 4, true); }
  for (const z of [-1, 1]) pkLine(g, t[0] + nx * z, t[1] + ny * z, o[0] + nx * z, o[1] + ny * z, AB.w, 4);
  plan.pts.forEach((p, i) => { const [x, y] = P(p.e, p.n), col = i ? AB.g : AB.w; pkPoly(g, [x, y - 11, x + 8, y, x, y + 11, x - 8, y], '#000', col, 3.5); pkText(g, p.id, x + 18, y - 12, 25, col, 'l', { out: 6, outCol: '#000' }); });
  { const [x, y] = P(DVOR.e, DVOR.n); pkDisc(g, x, y, 9, null, AB.c, 3); pkLine(g, x - 18, y, x + 18, y, AB.c, 3); pkLine(g, x, y - 18, x, y + 18, AB.c, 3); pkText(g, DVOR.ident, x - 22, y + 20, 23, AB.c, 'r', { out: 6, outCol: '#000' }); }
  g.restore();
  // the needle of VOR 1 behind the aircraft, broken in the middle
  g.save(); g.beginPath(); g.arc(cx, cy, R - 4, 0, 2 * Math.PI); g.clip(); pkBearing(g, cx, cy, R, hdg, N.vor.brg, { col: AB.w, lw: 3, gap: R * 0.62 }); g.restore();
  // the compass arc, the track, the yellow line ahead and the aircraft
  g.save(); g.beginPath(); g.rect(0, 88, 800, 712); g.clip(); pkRose(g, cx, cy, R, hdg, { half, ring: true, out: true, every: 10, letters: false, long: 20, short: 11, px: 32, small: 25, col: AB.w, lw: 3 });
  { const a = pkWrap(S.trk - hdg) * pkD, x = cx + Math.sin(a) * (R - 14), y = cy - Math.cos(a) * (R - 14); g.save(); g.translate(x, y); g.rotate(a); pkPoly(g, [0, -13, 9, 0, 0, 13, -9, 0], null, AB.g, 4); g.restore(); }
  if (S.modes.lat === 'HDG') { const a = pkWrap(N.crs - hdg) * pkD; g.save(); g.translate(cx, cy); g.rotate(a); pkPoly(g, [0, -R, -13, -R - 24, 13, -R - 24], null, AB.c, 4); g.restore(); } g.restore();
  pkLine(g, cx, cy - R - 16, cx, cy - R + 22, AB.y, 6); pkLine(g, cx, cy - 34, cx, cy + 44, AB.y, 6); pkLine(g, cx - 40, cy, cx + 40, cy, AB.y, 6); pkLine(g, cx - 15, cy + 38, cx + 15, cy + 38, AB.y, 6);
  // corners: speeds and wind, the next fix, the stations
  pkText(g, 'GS', 8, 26, 24, AB.w, 'l'); pkText(g, pkInt(S.gs), 46, 25, 30, AB.g, 'l'); pkText(g, 'TAS', 118, 26, 24, AB.w, 'l'); pkText(g, S.tas > 60 ? pkInt(S.tas) : '---', 172, 25, 30, AB.g, 'l');
  if (W.ok) { pkText(g, `${pkHdg(W.dir)}/${pkInt(W.kt)}`, 8, 62, 28, AB.g, 'l'); if (W.kt >= 2) { g.save(); g.translate(30, 104); g.rotate((W.rel + 180) * pkD); pkLine(g, 0, 20, 0, -20, AB.g, 3.5); pkPoly(g, [-8, -7, 0, -21, 8, -7], null, AB.g, 3.5, true); g.restore(); } } else pkText(g, '---/--', 8, 62, 28, AB.g, 'l');
  if (!plan.past) {
    const to = plan.pts[0], dn = to.n - m.n, de = to.e - m.e, dist = Math.hypot(dn, de) / NM, crs = magHeading(Math.atan2(de, dn) * RAD); pkText(g, to.id, 662, 26, 30, AB.w, 'r'); pkText(g, pkHdg(crs), 772, 26, 30, AB.g, 'r'); pkText(g, '°', 786, 24, 28, AB.c);
    pkText(g, dist < 10 ? dist.toFixed(1) : pkInt(dist), 744, 62, 30, AB.g, 'r'); pkText(g, 'NM', 752, 63, 22, AB.c, 'l'); if (S.gs > 40) { const e = (S.time.utc * 3600 + S.time.m * 60 + S.time.s + dist / S.gs * 3600) / 60; pkText(g, `${pkPad(Math.floor(e / 60) % 24, 2)}:${pkPad(Math.floor(e % 60), 2)}`, 792, 98, 28, AB.g, 'r'); }
  }
  pkText(g, `${N.appr === 'ILS' ? 'ILS' : 'RNAV'}${N.id}`, cx, 26, 28, AB.g);
  pkText(g, 'VOR1', 8, 710, 26, AB.w, 'l'); pkText(g, DVOR.ident, 8, 744, 28, AB.w, 'l'); pkText(g, N.vor.dme.toFixed(1), 8, 778, 28, AB.g, 'l'); pkText(g, 'NM', 84, 779, 22, AB.c, 'l');
  pkLine(g, 116, 742, 116, 706, AB.w, 3); pkPoly(g, [108, 718, 116, 704, 124, 718], null, AB.w, 3, true);
});

// ── Engine and warning display ──
const abCy = (g, x, y, r, a0, a1, lo, hi, v, o) => {   // one round scale: white line, red end, amber mark, needle, boxed figure
  const A = (u) => a0 + (a1 - a0) * clamp((u - lo) / (hi - lo), 0, 1), at = (u, q) => { const t = A(u) * pkD; return [x + Math.sin(t) * q, y - Math.cos(t) * q]; }, over = v > o.red, col = over ? AB.r : o.amber && v > o.amber ? AB.a : AB.g;
  if (o.mark != null) pkLine(g, ...at(o.mark, r - 4), ...at(o.mark, r + 13), AB.a, 6); if (o.cmd != null) { const p = at(o.cmd, r + 13); pkDisc(g, p[0], p[1], 8, null, AB.c, 4); }
  pkLine(g, x, y, ...at(v, r + 6), col, 5); pkText(g, o.s, x + o.bx, y + o.by, o.px, col, 'r');
};
const abFace = (g, x, y, r, a0, a1, red, W, H, bx, by) => { pkArc(g, x, y, r, a0, red, AB.w, 3); pkArc(g, x, y, r - 4, red, a1, AB.r, 9); pkBox(g, x + bx - W + 6, y + by - H / 2, W, H, null, '#8d979f', 2.5); };
// what the lower part says: { left, right } of { s, col, ul }; warnings first, then the landing memo (from 2,000 ft, or with the gear out)
function abMemo(S) {
  const L = [], R = [], C = S.cfg, w = S.warn, V = S.spd, gnd = abGnd(S), ra = S.ra ?? 9999, U = S.bus || {}, dots = (a, b, n = 18) => a + '.'.repeat(Math.max(1, n - a.length - b.length)) + b;
  if (w.includes('VMO')) L.push({ s: 'OVERSPEED', col: AB.r, ul: true }, { s: ' ' + dots('-VMO/MMO', `${pkInt(V.vmo)}/${(V.mmo || 0).toFixed(2).slice(1)}`), col: AB.r });
  else if (w.includes('VLE') || w.includes('VLO')) L.push({ s: 'OVERSPEED', col: AB.r, ul: true }, { s: ' ' + dots(w.includes('VLO') ? '-VLO' : '-VLE', pkInt(w.includes('VLO') && C.gear === 0 && V.vloUp ? V.vloUp : w.includes('VLO') ? V.vlo : V.vle)), col: AB.r });
  else if (w.includes('VFE')) L.push({ s: 'OVERSPEED', col: AB.r, ul: true }, { s: ' ' + dots('-VFE', pkInt(V.vfe)), col: AB.r });
  if (w.includes('GEAR')) L.push({ s: 'L/G GEAR NOT DOWN', col: AB.r, ul: true });
  if (abDirect(S)) L.push({ s: 'F/CTL DIRECT LAW', col: AB.a, ul: true }, { s: ' (PROT LOST)', col: AB.a });
  if (!gnd && (ra < 2000 || C.gearDown)) {
    const F = C.flaps && C.flaps[C.land], set = C.flap === C.land && !C.flapMoving, done = (ok, a, b) => ({ s: (ok ? `${a} ${b}` : dots(a, b, 17)), col: ok ? AB.g : AB.c }), M = [done(C.gearDown, 'LDG GEAR', 'DN'), { s: 'SIGNS ON', col: AB.g }, { s: 'CABIN READY', col: AB.g }, done(U.spl !== '' || !S.bus, 'SPLRS', 'ARM'), done(set, 'FLAPS', F ? F.name : 'FULL')];
    M.forEach((x, i) => L.push({ ...x, s: (i ? '    ' : 'LDG ') + x.s, head: !i }));
  } else L.push({ s: 'SEAT BELTS', col: AB.g }, { s: 'NO SMOKING', col: AB.g });
  if ((!gnd && ra < 800) || (gnd && S.ias > 80)) R.push({ s: 'LDG INHIB', col: AB.m });
  if (U.spl === 'ARM') R.push({ s: 'GND SPLRS', col: AB.g }, { s: 'ARMED', col: AB.g }); if (U.abrk && !gnd) R.push({ s: `AUTO BRK ${U.abrk}`, col: AB.g }); if (S.light) R.push({ s: 'LDG LT', col: AB.g });
  return { left: L.slice(0, 7), right: R.slice(0, 7) };
}
// The top 50 units stay empty: in the model the glareshield hides them from the pilot's eye
const ABE = { x: [148, 432], mid: 290, n1: [142, 82], egt: [286, 60] };
pkPanel('a_ewd', 800, 800, 10, (g, S, mem) => {
  const E = S.eng, G = S.gauges || [], of = (k) => G.find((q) => q.k === k), tgt = !!of('tgt'), n1 = of('n1') || { lo: 0, hi: 110, bands: [[104, 110, 'r']] }, eg = of(tgt ? 'tgt' : 'egt') || { lo: 0, hi: 1045, bands: [[950, 1045, 'r']] }, red = (q) => (q.bands.find((b) => b[2] === 'r') || [q.hi])[0], two = E.length > 1, n3 = E[0].n3 !== undefined, U = S.bus, rows = n3 ? [350, 383, 416] : [357, 408];
  const A1 = (u) => -125 + 205 * u / n1.hi, A2 = (u) => -90 + 180 * (u - eg.lo) / (eg.hi - eg.lo), max = U ? U.n1max : 100;
  pkStill(g, mem, 'face', 0, 0, 800, 800, (q) => {
    for (const x of ABE.x.slice(0, two ? 2 : 1)) { abFace(q, x, ABE.n1[0], ABE.n1[1], -125, 80, A1(red(n1)), 92, 38, 88, 34); abFace(q, x, ABE.egt[0], ABE.egt[1], -90, 90, A2(red(eg)), 78, 38, 74, 22); for (const u of [50, 100]) { const t = A1(u) * pkD; const s = Math.sin(t), c = Math.cos(t), [cy, r] = ABE.n1; pkLine(q, x + s * r, cy - c * r, x + s * (r - 10), cy - c * (r - 10), AB.w, 3); pkText(q, pkInt(u / 10), x + s * (r - 24), cy - c * (r - 24), 21, AB.w); } }
    const c = ABE.mid, lab = (s, u, y) => { pkText(q, s, c, y, 28, AB.w); if (u) pkText(q, u, c, y + 26, 22, AB.c); }; lab('N1', '%', 132); lab(tgt ? 'TGT' : 'EGT', '°C', 262); if (n3) { pkText(q, 'N2', c, rows[0], 26, AB.w); pkText(q, 'N3', c, rows[1], 26, AB.w); } else pkText(q, 'N2', c, rows[0], 27, AB.w); pkText(q, 'FF', c - 26, rows.at(-1), 27, AB.w); pkText(q, 'KG/H', c + 22, rows.at(-1) + 1, 20, AB.c);
    pkText(q, 'FOB', 690, 206, 28, AB.w); pkText(q, 'KG', 752, 240, 22, AB.c); pkLine(q, 10, 446, 500, 446, AB.w, 4); pkLine(q, 545, 446, 790, 446, AB.w, 4); pkLine(q, 522, 466, 522, 790, AB.w, 4);
  }, `${two}|${n3}|${red(n1)}|${red(eg)}|${tgt}`);
  E.slice(0, 2).forEach((e, i) => {
    const x = ABE.x[i]; abCy(g, x, ABE.n1[0], ABE.n1[1], -125, 80, n1.lo, n1.hi, e.n1 ?? e.ng ?? 0, { red: red(n1), mark: max, cmd: U ? U.n1c : null, s: (e.n1 ?? e.ng ?? 0).toFixed(1), bx: 88, by: 34, px: 32 });
    const T = e.tgt ?? e.egt ?? e.itt ?? 0, mct = (eg.bands.find((b) => b[2] === 'y') || [eg.hi])[0]; abCy(g, x, ABE.egt[0], ABE.egt[1], -90, 90, eg.lo, eg.hi, T, { red: red(eg), amber: mct, mark: mct, s: pkInt(T), bx: 74, by: 22, px: 31 });
    const fx = x + 66; pkText(g, (e.n2 ?? 0).toFixed(1), fx, rows[0], 31, AB.g, 'r'); if (n3) pkText(g, e.n3.toFixed(1), fx, rows[1], 31, AB.g, 'r'); pkText(g, abTo(e.ff, 20), fx, rows.at(-1), 31, AB.g, 'r');
  });
  if (E.every((e) => e.thr < 0.06)) pkText(g, 'IDLE', ABE.mid, 80, 28, AB.g);
  if (U) { pkText(g, U.rating, 690, 78, 36, AB.c); pkText(g, U.n1lim.toFixed(1), 716, 122, 33, AB.g, 'r'); pkText(g, '%', 734, 123, 24, AB.c); } pkText(g, abTo(S.fuel.total, 20), 728, 239, 32, AB.g, 'r');
  abFlaps(g, S, 676, 326);
  const M = abMemo(S); M.left.forEach((l, i) => { const y = 486 + 44 * i; if (l.head) { pkText(g, 'LDG', 14, y, 29, l.col, 'l'); pkLine(g, 14, y + 17, 66, y + 17, AB.g, 3); pkText(g, l.s.slice(4), 14 + 17.9 * 4, y, 29, l.col, 'l', { w: 440 }); return; } const x = 14 + 17.9 * (l.s.length - l.s.trimStart().length); pkText(g, l.s.trimStart(), x, y, 29, l.col, 'l', { w: 505 - x }); if (l.ul) pkLine(g, x, y + 17, x + 17.4 * l.s.split(' ')[0].length, y + 17, l.col, 3); });
  M.right.forEach((l, i) => pkText(g, l.s, 542, 486 + 44 * i, 29, l.col, 'l', { w: 250 }));
});
// The picture of slats and flaps: a dot for each place, a green mark for where they are, the detent below it (cyan on the way). With everything in, only the wing
function abFlaps(g, S, x, y) {
  const C = S.cfg, F = C.flaps || [], slat = abSlat(C), sMax = Math.max(1, ...F.map((d) => d.slat || 0)), fMax = Math.max(1, ...F.map((d) => d.deg || 0)), out = C.flap > 0 || C.f > 0.001 || C.flapMoving, s1 = Math.max(slat / sMax, 0), f1 = C.flapDeg / fMax, move = C.flapMoving, at = (side, u) => (side < 0 ? [x - 34 - 66 * u, y + 2 + 36 * u] : [x + 38 + 62 * u, y + 2 + 40 * u]);
  pkPoly(g, [x - 24, y - 14, x + 26, y - 14, x + 26, y + 2, x - 34, y + 6], '#8f9aa4', AB.w, 2); if (!out) return;
  const uniq = (k, m) => [...new Set(F.map((d) => (d[k] || 0) / m))].filter((u) => u > 0); for (const u of uniq('slat', sMax)) pkDisc(g, ...at(-1, u), 4.5, AB.w); for (const u of uniq('deg', fMax)) pkDisc(g, ...at(1, u), 4.5, AB.w);
  const a = at(-1, 0), b = at(-1, s1), c = at(1, 0), d = at(1, f1); if (s1 > 0.03) pkPoly(g, [a[0], a[1] - 9, a[0], a[1] + 3, b[0] - 5, b[1] + 6, b[0] + 4, b[1] - 9], '#12a52a', AB.g, 2.5); if (f1 > 0.03) pkPoly(g, [c[0], c[1] - 9, c[0], c[1] + 3, d[0] + 5, d[1] + 6, d[0] - 4, d[1] - 9], '#12a52a', AB.g, 2.5);
  pkText(g, 'S', x - 96, y - 6, 26, AB.w); pkText(g, 'F', x + 98, y - 6, 26, AB.w); pkText(g, 'FLAP', x, y + 40, 26, move ? AB.c : AB.w); pkText(g, F[C.flap] ? F[C.flap].name : '', x, y + 76, 34, move ? AB.c : AB.g);
}

// ── System display ──
// WHEEL while the gear is out or on its way, else the cruise page, as the type changes them by itself; the data at the foot are always there
function abWheel(g, S, big) {
  const C = S.cfg, U = S.bus || {}, T = U.brkT ?? 45, open = C.gearMoving; pkText(g, 'WHEEL', 16, 34, 34, AB.w, 'l'); pkLine(g, 16, 55, 124, 55, AB.w, 4);
  const n = big ? 6 : 5; for (const s of [-1, 1]) for (let i = 0; i < n; i++) { const x = 400 + s * (62 + i * 44), y = 104; if (S.spoilers > 0.05) { pkLine(g, x, y, x, y - 34, AB.g, 4); pkPoly(g, [x - 9, y - 24, x, y - 38, x + 9, y - 24], null, AB.g, 4, true); } pkLine(g, x - 13, y, x + 13, y, AB.g, 5); }
  // legs: two green triangles down and locked, red on the way or not locked, none when up; doors: a green line shut, amber open
  for (const [x, y, w] of [[400, 178, 44], [148, 236, 62], [652, 236, 62]]) {
    for (const s of [-1, 1]) if (open) pkPoly(g, [x + s * w, y - 14, x + s * w, y + 30], null, AB.a, 6, true); else pkLine(g, x + s * w, y - 14, x + s * 8, y - 14, AB.g, 5);
    if (!C.gearUp) for (const s of [-1, 1]) pkPoly(g, [x + s * 21 - 16, y + 2, x + s * 21 + 16, y + 2, x + s * 21, y + 34], C.gearDown ? '#0c5a18' : '#6b0c08', C.gearDown ? AB.g : AB.r, 4); if (!C.gearDown && C.gearUp) pkText(g, 'UP', x, y + 18, 26, AB.g);
  }
  const wheel = (x, y, no) => { for (const s of [-1, 1]) pkArc(g, x, y, 47, s < 0 ? -42 : 138, s < 0 ? 42 : 222, T > 300 ? AB.a : AB.w, 4); pkText(g, abTo(T, 5), x, y - 14, 28, T > 300 ? AB.a : AB.g); pkText(g, pkInt(no), x, y + 18, 26, AB.w); };
  const rows = big ? [380, 496] : [420]; rows.forEach((y, r) => { [[88, 1], [208, 2], [592, 3], [712, 4]].forEach(([x, q]) => wheel(x, y, q + 4 * r)); }); const yc = rows[0]; pkText(g, '°C', 400, yc - 14, 25, AB.c); pkText(g, 'REL', 400, yc + 18, 25, AB.c); for (const s of [-1, 1]) { pkLine(g, 400 + s * 30, yc - 14, 400 + s * 118, yc - 14, AB.w, 2); pkLine(g, 400 + s * 34, yc + 18, 400 + s * 118, yc + 18, AB.w, 2); }
  if (U.abrk) { const y = big ? 598 : 560; pkText(g, 'AUTO BRK', 400, y, 28, AB.g); pkText(g, U.abrk, 400, y + 34, 28, AB.g); }
}
// The cabin stands at the height of the field from here on, so the pressure over it is that of the air column in between (0.53 psi for 1,000 ft); oil and vibration as panelState has them
function abCruise(g, S) {
  const E = S.eng, F = S.fuel, y = [96, 134, 206, 262, 306], c = 400, two = E.length > 1, lab = (s, X, Y, col = AB.w, px = 27, al = 'c') => pkText(g, s, X, Y, px, col, al), val = (i, s, Y) => lab(s, i ? 560 : 240, Y, AB.g, 31), dp = Math.max(0, S.alt - 9) * 0.000527;
  lab('CRUISE', 16, 34, AB.w, 34, 'l'); pkLine(g, 16, 55, 146, 55, AB.w, 4); lab('ENG', 16, 100, AB.w, 27, 'l');
  lab('F.USED', c, y[0]); lab('KG', c, y[1], AB.c, 22); lab('OIL', c, y[2] - 8); lab('QT', c, y[2] + 20, AB.c, 22); lab('VIB N1', c, y[3]); lab('VIB N2', c, y[4]);
  E.slice(0, 2).forEach((e, i) => { const s = i ? 1 : -1; val(i, abTo((F.used || 0) / (two ? 2 : 1), 10), y[0] + 18); val(i, (e.oilq ?? 0).toFixed(1), y[2]); val(i, (e.vib ?? 0).toFixed(1), y[3]); val(i, ((e.vib ?? 0) * 0.6).toFixed(1), y[4]); for (const Y of [y[0] + 18, y[2]]) pkLine(g, c + s * 62, Y, c + s * 104, Y + 8, AB.w, 3); });
  pkLine(g, 16, 346, 784, 346, AB.w, 3); lab('AIR', 16, 382, AB.w, 27, 'l'); lab('LDG ELEV', 240, 382); lab('AUTO', 356, 382, AB.g); lab('10', 460, 382, AB.g, 31, 'r'); lab('FT', 476, 383, AB.c, 22, 'l');
  lab('ΔP', 90, 452); lab(dp.toFixed(1), 190, 451, AB.g, 31, 'r'); lab('PSI', 204, 453, AB.c, 22, 'l'); lab('CAB V/S', 560, 432); lab('0', 700, 431, AB.g, 31, 'r'); lab('FT/MIN', 712, 433, AB.c, 20, 'l'); lab('CAB ALT', 560, 486); lab('0', 700, 485, AB.g, 31, 'r'); lab('FT', 712, 487, AB.c, 22, 'l');
  for (const [s, x, t] of [['CKPT', 120, 23], ['FWD', 280, 24], ['AFT', 440, 24]]) { lab(s, x, 570); lab(pkInt(t), x, 610, AB.g, 31); } lab('°C', 540, 610, AB.c, 24);
}
pkPanel('a_sd', 800, 800, 4, (g, S) => {
  const C = S.cfg, t = S.time, sg = (v) => `${v < 0 ? '-' : '+'}${Math.abs(Math.round(v))}`, tat = S.bus ? S.bus.tat : S.oat, big = S.type === 'a330_300'; if (C.gearPos > 0.001 || C.gear) abWheel(g, S, big); else abCruise(g, S);
  pkLine(g, 0, 678, 800, 678, AB.w, 4); pkLine(g, 262, 678, 262, 800, AB.w, 4); pkLine(g, 520, 678, 520, 800, AB.w, 4);
  for (const [s, v, y] of [['TAT', tat, 712], ['SAT', S.oat, 754]]) { pkText(g, s, 14, y, 29, AB.w, 'l'); pkText(g, sg(v), 158, y, 31, AB.g, 'r'); pkText(g, '°C', 172, y, 25, AB.c, 'l'); }
  pkText(g, pkPad(t.utc, 2), 344, 732, 33, AB.g, 'r'); pkText(g, 'H', 391, 733, 27, AB.c); pkText(g, pkPad(t.m, 2), 436, 732, 33, AB.g, 'l');
  pkText(g, 'GW', 536, 732, 29, AB.w, 'l'); if (S.bus) pkText(g, abTo(S.bus.gw, 100), 738, 731, 31, AB.g, 'r'); pkText(g, 'KG', 748, 733, 23, AB.c, 'l');
});

// ── The panels round the screens: glareshield, gear and brakes, clock, radios, pedestal ──
// Faces of the panel itself, in the grey of the model, with their windows and lights: lit by the room, so nothing dims them (dim: false)
const abKey = (g, x, y, w, h, s, o = {}) => { pkBox(g, x, y, w, h, AB.key, o.line || '#0e1316', o.lw || 2.5); if (s) pkText(g, s, x + w / 2, y + h * (o.ty ?? 0.66), o.px || 17, o.col || '#e7ebee', 'c', { w: w * 0.92 }); if (o.bar !== undefined) for (const i of [-1, 0, 1]) pkBox(g, x + w / 2 + i * w * 0.2 - w * 0.075, y + h * 0.17, w * 0.15, h * 0.13, o.bar ? '#3dff5a' : '#2a3338'); };
const abKnobMark = (g, x, y, r, list, px) => list.forEach(([s, a]) => { pkText(g, s, x + Math.sin(a * pkD) * r * 1.15, y - Math.cos(a * pkD) * r, px, '#e7ebee'); });
// The autopilot panel. A window shows a figure only for what the crew selects; what the computers manage has dashes and a dot. The altitude is always a figure: the missed approach's
pkPanel('a_fcu', 1174, 184, 5, (g, S, mem) => {
  const m = abModes(S), M = S.modes, X = [165, 398, 728, 985], hdg = M.lat === 'HDG', vs = M.vert === 'V/S', y = 53, px = 41;
  pkStill(g, mem, 'face', 0, 0, 1174, 184, (q) => { pkBox(q, 0, 0, 1174, 184, AB.face); pkBox(q, 66, 10, 1042, 66, AB.win, '#20282e', 3); for (const [s, x] of [['SPD', X[0]], ['HDG', X[1]], ['LAT', X[1] + 62], ['ALT', X[2] - 40], ['LVL/CH', X[2] + 46], ['V/S', X[3]]]) pkText(q, s, x, 23, 17, '#c9d1d6'); pkText(q, 'HDG  V/S', 562, 34, 16, '#c9d1d6'); });
  const fig = (s, x, dot) => { pkText(g, s, x, y, px, AB.lcd); if (dot) pkDisc(g, x + s.length * 12.6 + 16, y + 1, 7, AB.lcd); };
  fig('---', X[0], true); fig(hdg ? pkHdg(S.nav.crs) : '---', X[1], !hdg); fig(abPad(S.sel.alt || 0, 5), X[2], !vs); fig(vs ? `${abVs(S) < 0 ? '−' : '+'}${pkPad(Math.abs(abVs(S)), 4)}` : '-----', X[3], false);
  const on = M.ap === 'AP', app = m.both === 'LAND' || m.both === 'FLARE' || m.both === 'FINAL APP' || m.vert === 'G/S' || m.vArm !== '';
  abKey(g, 252, 104, 58, 46, 'LOC', { bar: false }); abKey(g, 500, 84, 58, 44, 'AP1', { bar: on }); abKey(g, 566, 84, 58, 44, 'AP2', { bar: m.ap === 'AP1+2' }); abKey(g, 531, 134, 62, 44, 'A/THR', { bar: m.at }); abKey(g, 826, 104, 62, 46, 'EXPED', { bar: false }); abKey(g, 1062, 104, 58, 46, 'APPR', { bar: app });
}, { dim: false });
// Baro setting and the choices of the navigation display: rose or arc, range
pkPanel('a_baro', 525, 184, 4, (g, S, mem) => {
  pkStill(g, mem, 'face', 0, 0, 525, 184, (q) => { pkBox(q, 0, 0, 525, 184, AB.face); pkBox(q, 22, 12, 108, 54, AB.win, '#20282e', 3); pkText(q, 'QNH', 54, 24, 15, '#c9d1d6'); ['CSTR', 'WPT', 'VOR.D', 'NDB', 'ARPT'].forEach((s, i) => abKey(q, 163 + 66 * i, 14, 54, 36, s, { px: 15, bar: s === 'VOR.D', ty: 0.68 })); pkText(q, 'BARO', 76, 170, 17, '#e7ebee'); abKnobMark(q, 235, 108, 44, [['LS', -70], ['VOR', -36], ['NAV', 0], ['ARC', 36], ['PLAN', 72]], 13); abKnobMark(q, 404, 108, 44, [['10', -75], ['20', -45], ['40', -15], ['80', 15], ['160', 45], ['320', 75]], 13); });
  pkText(g, pkInt(S.qnh), 77, 47, 32, AB.lcd);
}, { dim: false });
// Master warning, flashing, for what the warning display has in red; caution for amber, 5 s long; the autoland light when the automatic landing leaves its
// path under 200 ft: a quarter of a dot off the localizer, one off the glide path down to 100 ft (FCOM as quoted in 09-afcs-autoland.md; limits est)
function abWarn(S) {
  const w = S.warn, ra = S.ra ?? 9999, N = S.nav, air = !abGnd(S); return { red: ['VMO', 'VFE', 'VLE', 'VLO', 'GEAR', 'STALL'].some((k) => w.includes(k)), amber: abDirect(S) && air, land: S.modes.ap === 'AP' && N.appr === 'ILS' && air && ra < 200 && ((ra > 15 && Math.abs(N.loc ?? 9) > 0.25) || (ra > 100 && Math.abs(N.gs ?? 9) > 1)) };
}
pkPanel('a_warn', 620, 184, 6, (g, S, mem) => {
  const W = abWarn(S), lit = Math.floor(S.t * 3) % 2 === 0; if (!W.amber || S.t < mem.t0) mem.t0 = S.t;
  const caut = W.amber && S.t - (mem.t0 ??= S.t) < 5; pkBox(g, 0, 0, 620, 184, AB.face);   // the crew has read it and pressed it out
  for (const [x, a, b, on, col] of [[86, 'MASTER', 'WARN', W.red && lit, AB.r], [196, 'MASTER', 'CAUT', caut, AB.a], [396, 'AUTO', 'LAND', W.land && lit, AB.r]]) { pkBox(g, x, 54, 76, 76, on ? col : '#12171a', '#dfe4e8', 4); for (const [s, y] of [[a, 80], [b, 105]]) pkText(g, s, x + 38, y, 18, on ? (col === AB.r ? '#ffffff' : '#000000') : '#59423a', 'c', { w: 68 }); }
}, { dim: false });
// The gear lights: a green triangle for a leg that is locked down, UNLK in red while it is on its way or not where the lever is; the automatic brake: ON armed, DECEL at work
pkPanel('a_gear', 532, 532, 5, (g, S, mem) => {
  const C = S.cfg, U = S.bus || {}, up = C.gearUp, down = C.gearDown; pkStill(g, mem, 'face', 0, 0, 532, 532, (q) => { pkBox(q, 0, 0, 532, 532, AB.face); pkText(q, 'LDG GEAR', 266, 46, 40, '#eef1f3'); pkText(q, 'AUTO BRK', 266, 246, 36, '#eef1f3'); ['LO', 'MED', 'MAX'].forEach((s, i) => pkText(q, s, 116 + 149 * i, 290, 32, '#eef1f3')); pkText(q, 'A/SKID & N/W STRG', 215, 466, 29, '#eef1f3'); pkText(q, 'ON', 440, 466, 32, '#eef1f3'); });
  for (let i = 0; i < 3; i++) {
    const x = 60 + 149 * i, a = !down && !up; pkBox(g, x, 84, 112, 118, '#11171b', '#0b0f12', 4); pkText(g, 'UNLK', x + 56, 110, 34, a ? '#ff3a2a' : '#33241f'); pkPoly(g, [x + 24, 136, x + 88, 136, x + 56, 188], null, down ? '#3dff5a' : '#1d2b21', 8);
    const on = i === 0 && U.abrk === 'LO'; pkBox(g, x, 316, 112, 92, '#11171b', '#0b0f12', 4); pkText(g, 'DECEL', x + 56, 341, 30, on && U.decel ? '#3dff5a' : '#1d2b21'); pkText(g, 'ON', x + 56, 383, 34, on ? '#3fb7ff' : '#1a2630');
  }
}, { dim: false });
// Standby instrument: attitude between a speed and an altitude scale, on its own sensors: no guidance, no limits
pkPanel('a_isis', 532, 532, 10, (g, S) => {
  const cy = 262, v = Math.max(30, S.ias), ppd = 9.6; pkAttitude(g, 116, 62, 290, 400, 261, cy, ppd, S.pitch, S.roll, { sky: ['#1f6fd0', '#3f9be8'], ground: ['#8a5a22', '#6d4315'], keep: 150, line: 3, ladder: { min: 15, max: 11, w10: 46, w5: 24, w2: 12, px: 25, lw: 3 } });
  pkBank(g, 261, cy, 178, S.roll, { turn: 'pointer', arc: false, ticks: [10, 20, 30, 60], tri: [45], size: 13, slip: S.slip, ptr: AB.y, zero: 'full', col: AB.w });
  for (const k of [-1, 1]) pkPoly(g, [261 + k * 100, cy - 6, 261 + k * 46, cy - 6, 261 + k * 46, cy + 22, 261 + k * 56, cy + 22, 261 + k * 56, cy + 6, 261 + k * 100, cy + 6], '#000', AB.y, 3); pkBox(g, 254, cy - 7, 14, 14, '#000', AB.y, 3);
  pkTape(g, 4, 62, 112, 400, v, 3.6, { side: 'r', major: 20, minor: 10, px: 32, long: 16, short: 10, min: 30, max: 480, bg: '#1b2126', col: AB.w }); pkTape(g, 406, 62, 122, 400, S.alt, 0.34, { side: 'l', major: 500, minor: 100, px: 27, long: 14, short: 10, bg: '#1b2126', col: AB.w });
  pkLine(g, 96, cy, 118, cy, AB.y, 6); pkPoly(g, [118, cy, 138, cy - 11, 138, cy + 11], AB.y); pkBox(g, 402, cy - 27, 128, 54, '#000', AB.y, 3.5); pkRoll(g, 526, cy, S.alt, { px: 36, cw: 22, h: 44, step: 20, n: 5, lastPx: 27, lastH: 50, col: AB.g });
  pkText(g, `M.${pkPad(S.mach * 100, 2)}`, 58, 498, 29, S.mach > 0.1 ? AB.g : '#000000'); pkText(g, pkInt(S.qnh), 250, 498, 34, AB.c, 'c'); pkText(g, 'hPa', 330, 500, 24, AB.c);
  pkPoly(g, [0, 0, 532, 0, 532, 532, 0, 532], null, '#2a3036', 10);
});
// The clock: UTC in the middle, seconds beside it, the time of this flight below
pkPanel('a_clock', 532, 532, 4, (g, S, mem) => {
  const t = S.time, el = Math.max(0, Math.floor(t.el)), led = '#ffe3b0'; pkStill(g, mem, 'face', 0, 0, 532, 532, (q) => { pkBox(q, 0, 0, 532, 532, AB.face); pkDisc(q, 266, 266, 236, '#0c1013', '#14191d', 8); for (let i = 0; i < 60; i++) { const a = i * 6 * pkD; pkLine(q, 266 + Math.sin(a) * 226, 266 - Math.cos(a) * 226, 266 + Math.sin(a) * (i % 5 ? 214 : 202), 266 - Math.cos(a) * (i % 5 ? 214 : 202), '#d9dfe3', i % 5 ? 3 : 5); } for (const [y, s, w] of [[112, 'CHR', 170], [222, 'UTC', 300], [352, 'ET', 190]]) { pkBox(q, 266 - w / 2, y, w, s === 'UTC' ? 88 : 72, '#000', '#39424a', 3); pkText(q, s, 266, y - 15, 24, '#d9dfe3'); } });
  pkText(g, '00', 266, 149, 50, led); pkText(g, `${pkPad(t.utc, 2)}:${pkPad(t.m, 2)}`, 226, 267, 66, led); pkText(g, pkPad(Math.floor(t.s), 2), 374, 273, 40, led); pkText(g, `${pkPad(Math.floor(el / 3600), 2)}:${pkPad(Math.floor(el / 60) % 60, 2)}`, 266, 389, 50, led);
}, { dim: false });
// A radio panel: tower in use, ground next (AIP AD 2.18)
pkPanel('a_rmp', 532, 631, 4, (g, S, mem) => {
  const f = CIRCUIT_AIP.freq, w = (x, s, v) => { pkText(g, s, x, 34, 26, '#eef1f3'); pkBox(g, x - 106, 54, 212, 130, AB.win, '#20282e', 4); pkText(g, v.toFixed(3), x, 121, 50, AB.lcd, 'c', { w: 194 }); };
  pkStill(g, mem, 'face', 0, 0, 532, 631, (q) => { pkBox(q, 0, 0, 532, 631, AB.face); [['VHF1', 102, 290], ['VHF2', 266, 290], ['VHF3', 430, 290], ['HF1', 102, 414], ['HF2', 266, 414], ['AM', 430, 414]].forEach(([s, x, y]) => { abKey(q, x - 52, y - 38, 104, 76, s, { px: 32, ty: 0.62 }); }); pkBox(q, 82, 260, 40, 9, '#3dff5a'); pkText(q, 'RADIO', 266, 560, 34, '#eef1f3'); });
  w(134, 'ACTIVE', f.twr); w(398, 'STBY/CRS', f.gnd[0]);
}, { dim: false });
// The flight computer's approach page: what the crew has put in and the speeds that follow from it
pkPanel('a_mcdu', 640, 500, 4, (g, S) => {
  const V = S.spd, N = S.nav, U = S.bus, C = S.cfg, F = C.flaps || [], x1 = 18, x2 = 622, y = (i) => 78 + 60 * i, big = 33, sm = 24, lab = (s, i, r) => pkText(g, s, r ? x2 : x1 + 14, y(i) - 26, sm, AB.w, r ? 'r' : 'l'), val = (s, i, r, col = AB.c) => pkText(g, s, r ? x2 : x1, y(i), big, col, r ? 'r' : 'l'), tw = U && U.twr;
  pkText(g, 'APPR', 320, 24, big, AB.g); lab('QNH', 0); val(pkInt(S.qnh), 0); lab('TEMP', 1); val(`${pkInt(S.oat)}°`, 1); lab('MAG WIND', 2); val(tw ? `${pkHdg(tw.dirM)}°/${pkPad(tw.kt, 3)}` : '', 2); lab('TRANS ALT', 3); val('11000', 3); lab('VAPP', 4); val(pkInt(V.app), 4);
  // the speeds of the flap detents, as the tape marks them
  [['FLP RETR', 'F', F[2]], ['SLT RETR', 'S', F[1]], ['CLEAN', 'O', F[0]]].forEach(([s, k, d], i) => { pkText(g, s, 270, y(i), sm, AB.w, 'c'); pkText(g, `${k}=${d && d.v != null ? pkInt(d.v) : ''}`, 402, y(i), big, AB.g); });
  lab('FINAL', 0, true); val(`${N.appr === 'ILS' ? 'ILS' : 'RNV'}${N.id}`, 0, true, AB.g); lab('BARO', 1, true); val(S.sel.min == null ? '' : pkInt(S.sel.min), 1, true); lab('LDG CONF', 2, true); val(F[C.land] ? F[C.land].name : '', 3, true); lab('VLS', 4, true); val(pkInt(V.ref), 4, true, AB.g);
  pkText(g, 'PREV', x1 + 14, 412, sm, AB.w, 'l'); pkText(g, '<PHASE', x1, 440, big, AB.w, 'l'); pkText(g, 'NEXT', x2, 412, sm, AB.w, 'r'); pkText(g, 'PHASE>', x2, 440, big, AB.w, 'r');
}, { bg: '#04080d' });
// The pedestal behind the thrust levers, 2 units to the millimetre as the levers of the model need it (84-cockpit-a320.js): x to the right, y aft from its front edge
const ABD = { flap: 170, spd: -170, f0: 13.751, step: 0.0275, sb: 0.11, front: 13.841 };
pkPanel('a_ped', 1000, 820, 4, (g, S, mem) => {
  pkStill(g, mem, 'face', 0, 0, 1000, 820, (q) => {
    const X = (z) => 500 + 2 * z, Y = (x) => (ABD.front - x) * 2000, tx = (s, x, y, px = 26, al = 'c') => pkText(q, s, x, y, px, '#e7ebee', al), slot = (z, len) => { pkBox(q, X(z) - 13, Y(ABD.f0) - 22, 26, len * 2000 + 44, '#05070a', '#232c32', 4); }; pkBox(q, 0, 0, 1000, 820, AB.face); pkLine(q, 20, 560, 980, 560, '#28323a', 5);
    slot(ABD.flap, 4 * ABD.step); slot(ABD.spd, ABD.sb); tx('FLAPS', X(ABD.flap), 84, 30); tx('SPEED BRK', X(ABD.spd), 84, 30); tx('ENG', 500, 60, 28); tx('MASTER', 500, 94, 28);
    ['0', '1', '2', '3', 'FULL'].forEach((s, i) => { const y = Y(ABD.f0 - i * ABD.step); for (const k of [-1, 1]) { tx(s, X(ABD.flap) + k * (i === 4 ? 74 : 62), y, i === 4 ? 27 : 32); pkLine(q, X(ABD.flap) + k * 16, y, X(ABD.flap) + k * 34, y, '#e7ebee', 4); } });
    [['RET', 0], ['1/2', 0.5], ['FULL', 1]].forEach(([s, u]) => { const y = Y(ABD.f0 - u * ABD.sb); for (const k of [-1, 1]) { tx(s, X(ABD.spd) + k * 74, y, 26); pkLine(q, X(ABD.spd) + k * 16, y, X(ABD.spd) + k * 34, y, '#e7ebee', 4); } }); tx('GND SPLRS ARMED', X(ABD.spd), 446, 20);
    for (const [k, n] of [[-1, 1], [1, 2]]) { tx('ON', X(k * 62), 138, 22); tx('OFF', X(k * 62), 236, 22); tx(pkInt(n), X(k * 62), 284, 34); } tx('ENG MODE', 500, 444, 26); tx('NORM', 500, 318, 21); tx('CRANK', 432, 344, 19); tx('IGN', 566, 344, 19); tx('RUD TRIM', 220, 602, 28); pkBox(q, 80, 634, 280, 122, AB.win, '#20282e', 4); tx('PARK BRK', 720, 602, 28); tx('ON', 800, 690, 24); tx('OFF', 720, 760, 24);
  });
  pkText(g, 'L 0.0', 220, 696, 62, AB.lcd);
}, { dim: false });
