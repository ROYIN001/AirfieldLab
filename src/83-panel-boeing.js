// ── Screens of the 737-800 ──
// Drawn with 81-panel-kit.js from panelState (24-panel.js) and its S.b7. Six square display units on the real flight deck, each pilot's PFD outboard and
// ND inboard, the engine figures on the upper and the lower middle unit; the standby display, the clock, the mode control panel on the glareshield, the
// flap gauge with the leading edge lights, the gear lights, the FMC's display unit and the radios of the pedestal. What stands where, in which colour
// and with which logic follows what is written about the type in public, in our own drawing and words:
//  [BX1] study cards on the type's flight instruments, brainscape.com/flashcards/flight-instruments-displays-13706624 (read 2026-12-24): magenta for what the
//        mode control panel commands; red and black bars from the lowest of VMO, gear and flap placard up and from the stick shaker down; amber bars for the
//        manoeuvre speeds, the upper one the placard of the next normal flap setting (1, 5, 15, 30) until the landing flaps are out; green trend arrow, 10 s; white bug
//        at VREF + 20; radio altitude under 2,500 ft, in a white box for 10 s; landing altitude hatched amber; V/S in figures above 400 fpm; slip bar filled at full
//        deflection, amber from 35° of bank; ground speed, TAS and wind at the upper left of the ND, the next waypoint with time and distance at the upper right
//  [BX2] brainscape.com/flashcards/flight-inst-disp-11009385 (read 2026-12-24): white heading triangle on the compass, green line and pointer for a barometric minimum
//  [BX3] aviationhunt.com/b737-flap-lever-and-position-indicator (read 2026-12-24): gates at flaps 1 and 15, a flap gauge with a left and a right needle
//  [O19], [O20], [B28]: research round 3, docs/research/03-airliners/09-afcs-autoland.md and 02-b737-800.md: names of the modes, the flap manoeuvre speeds
//  [AC25] FAA AC 25-11B, the colours. The forms no source gives in numbers (angles of the dials, sizes, dashes) are drawn from photographs' general look: ค่าประมาณ.
// A display unit is 800 × 800 units here. The mode names are the type's words for what the sim does: SPD reads MCP SPD, LOC VOR/LOC, HDG HDG SEL.
const BX = { sky: '#1a7fd0', gnd: '#7b4c12', tape: '#3e4550', card: '#333a45', face: '#8e9290', edge: '#5d615f', dark: '#17191c', cx: 380, cy: 384, ppd: 9.6, lcd: '#fff3d8', cyan: '#35d3ea' };
const BX_MODE = { SPD: 'MCP SPD', RETARD: 'RETARD', LOC: 'VOR/LOC', LNAV: 'LNAV', HDG: 'HDG SEL', ROLLOUT: 'ROLLOUT', NAV: 'LNAV', 'G/S': 'G/S', VPATH: 'VNAV PTH', FLARE: 'FLARE', 'V/S': 'V/S', VNAV: 'VNAV PTH', GA: 'TO/GA' };
const bxMode = (m) => BX_MODE[m] || m || '';
const bxEng = (S, i) => { const e = S.eng[i] || S.eng[0] || {}; return { n1: e.n1 ?? 0, n2: e.n2 ?? 0, egt: e.egt ?? e.tgt ?? e.itt ?? 0, ff: e.ff ?? 0, oilp: e.oilp ?? 0, oilt: e.oilt ?? 0, oilq: e.oilq ?? 0, vib: e.vib ?? 0 }; };
// the box x, y, w, h with corners of the radius r as a path (arcs only: a canvas of any age draws them)
function bxRound(g, x, y, w, h, r) { g.beginPath(); g.arc(x + r, y + r, r, Math.PI, 1.5 * Math.PI); g.arc(x + w - r, y + r, r, 1.5 * Math.PI, 2 * Math.PI); g.arc(x + w - r, y + h - r, r, 0, 0.5 * Math.PI); g.arc(x + r, y + h - r, r, 0.5 * Math.PI, Math.PI); g.closePath(); }
// an altitude or a figure of thousands: the last three (or two) figures smaller, as the type writes them. Right edge at x
function bxThou(g, v, x, y, px, col) { const n = Math.round(v), s = pkInt(Math.abs(n)), a = s.slice(0, -3), b = s.slice(-3), q = px * 0.8, w = b.length * q * 0.602; pkText(g, b, x, y + px * 0.06, q, col, 'r'); if (a || n < 0) pkText(g, (n < 0 ? '−' : '') + a, x - w, y, px, col, 'r'); }
const bxNew = (mem, k, v, t) => { const m = mem[k]; if (!m || t < m.t) { mem[k] = { v, t: -99 }; return false; } if (m.v !== v) { m.v = v; m.t = t; } return t - m.t < 10; };   // changed in the last 10 s

// ── Primary flight display ──
// The speeds of the tape's bars: top { v } the lowest placard, amb the bottom of the amber bar over it, low the stick shaker, man the lowest speed with full
// manoeuvre capability: 1.3 g, a 40° bank, to the stick shaker (25° and 15° of overshoot [BX1])
function bxLimits(S) {
  const V = S.spd, F = S.cfg.flaps || [], up = S.cfg.gearUp && S.cfg.gear === 0, c = [V.vfe, V.vmo ?? V.vne, S.cfg.retract && !up ? V.vle : null].filter((v) => v > 0), top = c.length ? Math.min(...c) : null;
  const next = S.cfg.flap > 0 ? F.find((d, i) => i > S.cfg.flap && ['1', '5', '15', '30'].includes(d.label)) : null, amb = next && next.vfe && top && next.vfe < top ? next.vfe : null;
  return { top, amb, low: S.ra !== null && S.ra < 3 ? null : V.vsw, man: V.vsw * Math.sqrt(1.305) };
}
// the bugs beside the tape: the flap manoeuvre speeds of the setting flown and the ones on either side until the landing flaps are out, then Vref and the white one of VREF + 20
function bxBugs(S) {
  const V = S.spd, F = S.cfg.flaps || [], l = F[S.cfg.flap] ? F[S.cfg.flap].label : '', at = V.bugs.findIndex((b) => b.k === (l === '2' ? '1' : l === '10' ? '5' : l === '25' ? '15' : l)), out = [];
  if (S.cfg.flap < S.cfg.land - 1) V.bugs.forEach((b, i) => { if (at < 0 || Math.abs(i - at) <= 1) out.push({ k: b.k, v: b.v, col: PK.green }); });
  if (V.ref) { if (!out.some((b) => Math.abs(b.v - V.ref - 20) < 2)) out.push({ k: '', v: V.ref + 20, col: PK.white }); out.push({ k: 'REF', v: V.ref, col: PK.green }); }
  return out;
}
function bxSpeed(g, S) {
  const V = S.spd, L = bxLimits(S), v = Math.max(45, S.ias), k = 4.4, x = 26, w = 88, y = 118, h = 532, c = BX.cy, X = x + w, bar = (a, b) => ({ a, b, w: 11, at: -12, col: PK.red, under: '#000', hatch: true }), am = (a, b) => ({ a, b, w: 5, at: -6, col: PK.amber }), bands = [];
  if (L.top) bands.push(bar(L.top, 999)); if (L.amb) bands.push(am(L.amb, L.top)); if (L.low) bands.push(am(L.low, L.man), bar(0, L.low));
  pkTape(g, x, y, w, h, v, k, { side: 'r', major: 20, minor: 10, px: 25, long: 13, short: 13, min: 40, max: 420, bg: BX.tape, bands, over: 14, lw: 2.5 });
  g.save(); g.beginPath(); g.rect(x, y, w + 66, h); g.clip(); let off = false;
  for (const b of bxBugs(S)) { const yb = c - (b.v - v) * k; if (b.k === 'REF' && yb > y + h - 12) off = true; if (yb < y + 12 || yb > y + h - 12) continue; if (b.k) { pkLine(g, X, yb, X + 17, yb, b.col, 3); pkText(g, b.k, X + 21, yb, 21, b.col, 'l'); } else pkPoly(g, [X, yb, X + 13, yb - 7, X + 13, yb + 7], b.col); }
  if (off) pkText(g, `REF ${pkInt(V.ref)}`, X + 62, y + h - 16, 15, PK.green, 'r', { w: 58 });
  if (Math.abs(S.iasTrend) > 4) { const e = clamp(c - S.iasTrend / 6 * 10 * k, y + 2, y + h - 2), u = e < c ? 1 : -1; pkLine(g, X - 25, c, X - 25, e + u * 12, PK.green, 3); pkPoly(g, [X - 25, e, X - 33, e + u * 14, X - 17, e + u * 14], PK.green); }
  const ys = clamp(c - (V.cmd - v) * k, y, y + h); pkPoly(g, [X - 2, ys, X + 13, ys - 11, X + 36, ys - 11, X + 36, ys + 11, X + 13, ys + 11], null, PK.magenta, 3); g.restore();
  pkWindow(g, x - 12, c, 86, 62, 'r', { tip: 11, lw: 2.5 }); pkRoll(g, x + 71, c, v, { px: 37, cw: 24.5, h: 56, n: 3, col: L.top && S.ias > L.top || (L.low && S.ias < L.low) ? PK.red : PK.white });
  pkText(g, pkInt(V.cmd), x + w / 2 + 4, 96, 33, PK.magenta);
  if (S.mach >= 0.4) pkText(g, S.mach.toFixed(3).slice(1), x + w / 2, 678, 28, PK.white); else { pkText(g, 'GS', x + 2, 679, 20, PK.white, 'l'); pkText(g, pkInt(S.gs), x + 32, 678, 28, PK.white, 'l'); }
}
function bxAltitude(g, S, mem) {
  const v = S.alt, k = 0.62, x = 624, w = 92, y = 118, h = 532, c = BX.cy, Y = (u) => c - (u - v) * k, el = S.b7 ? S.b7.elev : null, sel = S.sel.alt, mn = S.sel.min;
  pkBox(g, x, y, w, h, BX.tape); g.save(); g.beginPath(); g.rect(x - 14, y, w + 14, h); g.clip();
  if (el !== null) {
    const a = Math.max(Y(el), y); if (a < y + h) { g.save(); g.beginPath(); g.rect(x, a, w, y + h - a); g.clip(); g.strokeStyle = PK.amber; g.lineWidth = 2; g.beginPath(); for (let i = -w; i < y + h - a; i += 15) { g.moveTo(x, a + i); g.lineTo(x + w, a + i + w); g.moveTo(x + w, a + i); g.lineTo(x, a + i + w); } g.stroke(); g.restore(); pkLine(g, x, a, x + w, a, PK.amber, 3); }
    for (const [p, q, col] of [[0, 500, PK.amber], [500, 1000, PK.white]]) pkBox(g, x - 7, Y(el + q), 4, (q - p) * k, col);   // how high over the landing altitude
  }
  g.strokeStyle = PK.white; g.lineWidth = 2.5; g.beginPath(); for (let u = Math.ceil((v - h / 2 / k) / 100) * 100; u < v + h / 2 / k; u += 100) { g.moveTo(x, Y(u)); g.lineTo(x + 13, Y(u)); } g.stroke();
  for (let u = Math.ceil((v - h / 2 / k - 50) / 200) * 200; u < v + h / 2 / k + 50; u += 200) { bxThou(g, u, x + w - 5, Y(u), 25, PK.white); if (u % 1000 === 0) for (const s of [-19, 19]) pkLine(g, x + 17, Y(u) + s, x + w, Y(u) + s, PK.white, 2.5); }
  if (mn) { const under = v < mn, q = under ? PK.amber : PK.green, ym = Y(mn); pkLine(g, x, ym, x + w, ym, q, 3); pkPoly(g, [x, ym, x - 13, ym - 9, x - 13, ym + 9], q); }
  const ys = clamp(Y(sel), y, y + h), b = [x + 10, ys - 27, x - 9, ys - 27, x - 9, ys - 9, x, ys, x - 9, ys + 9, x - 9, ys + 27, x + 10, ys + 27, x + 10, ys + 12, x + 2, ys, x + 10, ys - 12]; pkPoly(g, b, null, PK.magenta, 3); g.restore();
  pkWindow(g, x + 13, c, 90, 62, 'l', { tip: 11, lw: 2.5 }); pkRoll(g, x + w + 7, c, v, { px: 34, cw: 19, lastPx: 25, h: 54, lastH: 58, step: 20, n: 5 });
  if (v < 9990) { g.save(); g.beginPath(); g.rect(x + 16, c - 15, 14, 30); g.clip(); for (let i = -30; i < 32; i += 9) pkLine(g, x + 15, c + i + 14, x + 31, c + i - 4, PK.green, 3.5); g.restore(); }
  bxThou(g, sel, x + w - 2, 96, 33, PK.magenta); pkText(g, pkInt(S.qnh), x + 58, 678, 26, PK.green, 'r'); pkText(g, 'HPA', x + 65, 680, 20, PK.green, 'l');
  pkVsi(g, 738, 236, 56, 296, S.vs, { map: [[0, 0], [1000, 0.5], [2000, 0.76], [6000, 0.96]], marks: [1000, 2000, 6000], ticks: [500, 1500, 4000], px: 19, needle: true, pivot: 1.9, nw: 3.5, bg: BX.tape, lx: 0.32, from: 400, digits: (q) => pkInt(Math.round(Math.abs(q) / 50) * 50),
    shape: (X, y0, W, H) => [X, y0, X + W * 0.5, y0, X + W, y0 + H * 0.2, X + W, y0 + H * 0.8, X + W * 0.5, y0 + H, X, y0 + H, X, y0 + H * 0.62, X + W * 0.16, y0 + H * 0.57, X + W * 0.16, y0 + H * 0.43, X, y0 + H * 0.38] });
}
// The mode line: thrust, roll, pitch, engaged green over armed white, in a green box for 10 s after a change; under it who flies: CMD the Autopilot, FD the pilot
// with the bars. ASSIST holds the attitude the pilot leaves, which this type calls control wheel steering: CWS in yellow. In a go-around the pitch column reads
// TO/GA and the roll column is blank (brainscape.com/flashcards/14358013/packs/21679604, study cards, read 2026-12-24); the autothrottle here keeps the speed, so it stays MCP SPD
function bxModes(g, S, mem) {
  const M = S.modes, cols = [[bxMode(M.thr), ''], [M.lat === 'GA' ? '' : bxMode(M.lat), bxMode(M.latArm)], [bxMode(M.vert), bxMode(M.vertArm)]], x0 = 170, w = 140;
  for (const i of [1, 2]) pkLine(g, x0 + i * w, 8, x0 + i * w, 72, '#9aa3ad', 2);
  cols.forEach(([on, arm], i) => { const X = x0 + (i + 0.5) * w; if (on) { pkText(g, on, X, 25, 25, PK.green, 'c', { w: w - 10 }); if (bxNew(mem, 'fma' + i, on, S.t)) pkBox(g, X - w / 2 + 5, 9, w - 10, 32, null, PK.green, 2.5); } else bxNew(mem, 'fma' + i, on, S.t); if (arm) pkText(g, arm, X, 57, 21, PK.white, 'c', { w: w - 12 }); });
  const st = M.ap === 'AP' ? 'CMD' : S.fd.on ? 'FD' : '', q = bxNew(mem, 'st', M.ap, S.t); if (st) { pkText(g, st, BX.cx, 104, 36, PK.green); if (q) pkBox(g, BX.cx - 42, 84, 84, 40, null, PK.green, 2.5); }
  if (M.ap === 'ASSIST') { pkText(g, 'CWS R', BX.cx - 42, 146, 22, PK.yellow); pkText(g, 'CWS P', BX.cx + 48, 146, 22, PK.yellow); }
}
function bxAttitude(g, S, mem) {
  const { cx, cy, ppd } = BX, x = 176, y = 172, w = 408, h = 424, N = S.nav, air = S.ra === null || S.ra > 3;
  g.save(); bxRound(g, x, y, w, h, 34); g.clip();
  pkAttitude(g, x, y, w, h, cx, cy, ppd, S.pitch, S.roll, { sky: BX.sky, ground: BX.gnd, line: 3, ladder: { min: 17, max: 14.5, w10: 72, w5: 38, w2: 19, px: 21 } });
  pkBank(g, cx, cy, 180, S.roll, { turn: 'pointer', open: true, arc: false, ticks: [10, 20, 30, 45, 60], tri: [], zero: 'full', size: 13, slip: S.slip, alert: 35 });
  // the runway comes up to the aircraft symbol through the last 200 ft: with the localizer only
  if (N.loc !== null && S.ra !== null && air) { const up = clamp((200 - S.ra) / 200, 0, 1), Y = 540 - up * (540 - cy - 16), X = cx - clamp(N.loc, -2.5, 2.5) * 52; pkLine(g, X, Y + 16, X, 596, PK.magenta, 4); pkPoly(g, [X - 22, Y, X + 22, Y, X + 34, Y + 16, X - 34, Y + 16], '#0c5b14', PK.green, 3); }
  if (S.b7 && S.cfg.f > 0.01 && air) { const Y = cy - clamp(S.b7.alphaW - S.alpha, -10, 18) * ppd; for (const k of [-1, 1]) { pkLine(g, cx + k * 66, Y, cx + k * 122, Y, PK.amber, 4); for (const d of [80, 100, 120]) pkLine(g, cx + k * d, Y, cx + k * (d + 10), Y - 17, PK.amber, 4); } }   // where the stick shaker is
  if (S.fd.on) pkFD(g, cx, cy, ppd, S.fd.pitch - S.pitch, S.fd.roll - S.roll, { style: 'bars', len: 92, k: 4.4, lw: 6 });
  pkSymbol(g, cx, cy, 96, 'wings', PK.white);
  if (S.ra !== null) { const q = S.ra < 100 ? 2 : S.ra < 500 ? 10 : 20; pkText(g, pkInt(Math.round(S.ra / q) * q), cx, 574, 32, PK.white, 'c', { out: 4 }); if (bxNew(mem, 'ra', true, S.t)) pkBox(g, cx - 44, 556, 88, 36, null, PK.white, 3); } else bxNew(mem, 'ra', false, S.t);
  g.restore();
  // the approach aid, its distance, and where the deviations come from
  const ils = N.appr === 'ILS'; pkText(g, ils ? `${N.ident}/${pkHdg(N.crs)}°` : `RW${N.id}/${pkHdg(N.crs)}°`, 172, 104, 19, PK.white, 'l'); pkText(g, ils && N.dme !== null ? `DME ${N.dme.toFixed(1)}` : `${N.dist.toFixed(1)} NM`, 172, 128, 19, PK.white, 'l'); pkText(g, ils ? 'ILS' : 'LNAV/VNAV', 172, 152, 19, PK.white, 'l');
  if (N.loc !== null) pkDev(g, cx, 621, 120, false, -N.loc, { max: 2.4, n: 2, size: 11, dot: 5, col: PK.magenta }); if (N.gs !== null) pkDev(g, 602, cy, 120, true, -N.gs, { max: 2.4, n: 2, size: 11, dot: 5, col: PK.magenta });
  if (S.sel.min) { const q = S.alt < S.sel.min ? PK.amber : PK.green; pkText(g, 'BARO', 600, 652, 18, q, 'r'); pkText(g, pkInt(S.sel.min), 600, 677, 24, q, 'r'); }
  if (S.warn.includes('GS')) pkText(g, 'BELOW G/S', cx, 540, 24, PK.amber, 'c', { out: 4 }); if (S.warn.includes('SINK')) pkText(g, 'PULL UP', cx, 508, 30, PK.red, 'c', { out: 5 });
}
function bxCompass(g, S) {
  const cx = BX.cx, cy = 896, r = 216; g.save(); g.beginPath(); g.rect(150, 640, 460, 160); g.clip(); pkDisc(g, cx, cy, r, BX.card);
  pkRose(g, cx, cy, r, S.hdg, { half: 60, px: 25, small: 18, every: 10, letters: false, long: 13, short: 7, lw: 2.5 });
  const t = pkWrap(S.trk - S.hdg) * pkD, s = Math.sin(t), c = -Math.cos(t); pkLine(g, cx, cy, cx + s * r, cy + c * r, PK.white, 2.5); pkLine(g, cx + s * (r - 60) + c * 8, cy + c * (r - 60) - s * 8, cx + s * (r - 60) - c * 8, cy + c * (r - 60) + s * 8, PK.white, 2.5);
  g.save(); g.translate(cx, cy); g.rotate(clamp(pkWrap(S.nav.crs - S.hdg), -58, 58) * pkD); pkPoly(g, [0, -r, -9, -r - 10, -16, -r - 10, -16, -r + 9, 16, -r + 9, 16, -r - 10, 9, -r - 10], null, PK.magenta, 3); g.restore();
  pkPoly(g, [cx, cy - r + 1, cx - 13, cy - r - 21, cx + 13, cy - r - 21], '#000', PK.white, 3); g.restore();
  pkText(g, `${pkHdg(S.nav.crs)}H`, cx - 78, 784, 21, PK.magenta); pkText(g, 'MAG', cx + 78, 784, 20, PK.green);
}
pkPanel('b_pfd', 800, 800, 20, (g, S, mem) => { bxAttitude(g, S, mem); bxSpeed(g, S); bxAltitude(g, S, mem); bxCompass(g, S); bxModes(g, S, mem); });

// ── Navigation display, map mode ──
// Track up on the expanded rose, the aircraft low on the picture. The active leg is the final approach from 10 NM; the runway with its dashed centre line
// 14.2 NM long at both ends (est.). Trend vector: where the aircraft will be in 30, 60 and 90 s in the present turn; one dash up to 10 NM of range, two at 20
const BX_RNG = [5, 10, 20, 40, 80, 160];
pkPanel('b_nd', 800, 800, 10, (g, S, mem) => {
  const cx = 400, cy = 690, r = 528, rng = BX_RNG.find((v) => v >= S.map.rng) || 160, k = r / rng, up = S.trk - S.hdg + S.map.psi, C = Math.cos(up * pkD), Z = Math.sin(up * pkD), U = k / NM, P = (e, n) => { const x = e - S.map.e, y = n - S.map.n; return [cx + (x * C - y * Z) * U, cy - (x * Z + y * C) * U]; };
  const N = S.nav, E = RWY_END[N.id], on = (d, t = 0) => P(E.thr[1] - E.u[1] * d + E.r[1] * t, E.thr[0] - E.u[0] * d + E.r[0] * t), seg = (a, b, col, lw) => pkLine(g, a[0], a[1], b[0], b[1], col, lw);
  g.save(); g.beginPath(); g.arc(cx, cy, r - 1, -Math.PI, 0); g.lineTo(800, 800); g.lineTo(0, 800); g.closePath(); g.clip();
  for (const q of [0.25, 0.5, 0.75]) pkArc(g, cx, cy, r * q, -90, 90, '#4a525c', 1.5);
  const L = S.map.path, half = E.wid ? E.wid / 2 : 30, W = Math.max(half, 5 / U), len = FIELD.rwyLen; g.save(); g.setLineDash([15, 11]); seg(on(0), on(14.2 * NM), PK.white, 2); seg(on(-len), on(-len - 14.2 * NM), PK.white, 2); g.restore();
  if (L && L.length > 1) { g.beginPath(); L.forEach((p, i) => { const q = P(p.e, p.n); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.strokeStyle = PK.magenta; g.lineWidth = 3.5; g.lineJoin = 'round'; g.stroke(); } else seg(on(0), on(10 * NM), PK.magenta, 3.5);
  for (const s of [-1, 1]) seg(on(0, s * W), on(-len, s * W), PK.white, 4); seg(on(0, -W), on(0, W), PK.white, 3); seg(on(-len, -W), on(-len, W), PK.white, 3);
  const th = on(0), v = P(DVOR.e, DVOR.n), z = 13; pkPoly(g, [v[0] - z, v[1], v[0] - z / 2, v[1] - z * 0.87, v[0] + z / 2, v[1] - z * 0.87, v[0] + z, v[1], v[0] + z / 2, v[1] + z * 0.87, v[0] - z / 2, v[1] + z * 0.87], null, PK.green, 2.5); { const l = Math.abs(v[1] - th[1]) < 42 ? -1 : 1; pkText(g, DVOR.ident, v[0] + 20 * l, v[1] - 12, 21, PK.green, l < 0 ? 'r' : 'l', { out: 4 }); }
  { const s = 14; pkPoly(g, [th[0], th[1] - s, th[0] + s * 0.28, th[1] - s * 0.28, th[0] + s, th[1], th[0] + s * 0.28, th[1] + s * 0.28, th[0], th[1] + s, th[0] - s * 0.28, th[1] + s * 0.28, th[0] - s, th[1], th[0] - s * 0.28, th[1] - s * 0.28], '#000', PK.magenta, 2.5); pkText(g, `RW${N.id}`, th[0] + 22, th[1] + 14, 22, PK.magenta, 'l', { out: 4 }); }
  // the bearing to the DVOR, double pointer of the second receiver; where the altitude set will be reached; the selected heading
  g.save(); g.translate(cx, cy); g.rotate((N.vor.brg - S.trk) * pkD); for (const s of [-5, 5]) pkLine(g, s, -r + 4, s, -r + 74, PK.green, 2.5); pkPoly(g, [-12, -r + 34, 0, -r + 14, 12, -r + 34], null, PK.green, 2.5, true); g.restore();
  const dh = S.sel.alt - S.alt, ar = Math.abs(S.vs) > 300 && dh * S.vs > 0 ? dh / S.vs / 60 * S.gs : 0; if (ar > 0.2 && ar < rng) { g.save(); g.setLineDash([14, 8]); pkArc(g, cx, cy, ar * k, -18, 18, PK.green, 3); g.restore(); }
  g.save(); g.translate(cx, cy); g.rotate(pkWrap(N.crs - S.trk) * pkD); g.save(); g.setLineDash([12, 12]); pkLine(g, 0, -30, 0, -r, PK.magenta, 2); g.restore(); g.restore();
  // the trend vector turns with the present rate of turn
  { const n = rng <= 10 ? 1 : rng <= 20 ? 2 : 3, w = Math.abs(S.turn) < 0.12 ? 0 : S.turn * pkD, V = S.gs / 3600 * k; g.save(); g.setLineDash([]); g.strokeStyle = PK.white; g.lineWidth = 2.5; for (let i = 0; i < n; i++) { g.beginPath(); for (let j = 0; j <= 8; j++) { const t = i * 30 + 3 + j / 8 * 27, X = w ? V / w * (1 - Math.cos(w * t)) : 0, Y = w ? V / w * Math.sin(w * t) : V * t; if (Math.abs(w * t) > 3) break; if (j) g.lineTo(cx + X, cy - Y); else g.moveTo(cx + X, cy - Y); } if (S.gs > 60) g.stroke(); } g.restore(); }
  g.restore();
  g.save(); g.beginPath(); g.rect(0, 100, 800, 560); g.clip(); pkRose(g, cx, cy, r, S.trk, { half: 58, ring: true, px: 27, small: 20, every: 10, letters: false, long: 16, short: 9, lw: 2.5 });
  g.translate(cx, cy); g.save(); g.rotate(clamp(pkWrap(N.crs - S.trk), -57, 57) * pkD); pkPoly(g, [0, -r, -11, -r - 13, -20, -r - 13, -20, -r + 2, 20, -r + 2, 20, -r - 13, 11, -r - 13], null, PK.magenta, 3); g.restore();
  g.save(); g.rotate(pkWrap(S.hdg - S.trk) * pkD); pkPoly(g, [0, -r + 1, -11, -r - 18, 11, -r - 18], '#000', PK.white, 3); g.restore(); g.restore();
  pkLine(g, cx, 138, cx, 162, PK.white, 3); pkBox(g, cx - 40, 96, 80, 42, '#000', PK.white, 3); pkText(g, pkHdg(S.trk), cx, 117, 33, PK.white); pkText(g, 'TRK', cx - 72, 118, 23, PK.green); pkText(g, 'MAG', cx + 74, 118, 23, PK.green);
  pkText(g, String(rng / 2), cx - 9, cy - r / 2 - 14, 20, PK.white, 'r', { out: 4 });
  pkPoly(g, [cx, cy, cx - 18, cy + 52, cx + 18, cy + 52], null, PK.white, 3);
  // ground speed, true airspeed and wind; the active waypoint
  pkText(g, 'GS', 14, 25, 19, PK.white, 'l'); pkText(g, pkInt(S.gs), 44, 24, 28, PK.white, 'l'); pkText(g, 'TAS', 112, 25, 19, PK.white, 'l'); pkText(g, pkInt(S.tas), 154, 24, 28, PK.white, 'l');
  const wi = S.wind, ok = wi.ok && wi.kt >= 1; pkText(g, ok ? `${pkHdg(wi.dir)}°/${pkInt(wi.kt)}` : '---°/---', 14, 58, 24, PK.white, 'l'); if (ok && wi.kt >= 3) pkWind(g, 40, 100, 44, { ...wi, rel: wi.rel - pkWrap(S.trk - S.hdg) });
  const s = S.time, sec = S.gs > 30 ? N.dist / S.gs * 3600 : null, T = sec === null ? null : ((s.utc * 60 + s.m + s.s / 60 + sec / 60) % 1440 + 1440) % 1440, td = T === null ? 0 : Math.floor(T * 10 + 1e-6) / 10;
  pkText(g, `RW${N.id}`, 786, 24, 28, PK.magenta, 'r'); pkText(g, T === null ? '----.-Z' : `${pkPad(Math.floor(td / 60), 2)}${pkPad(Math.floor(td % 60), 2)}.${Math.floor(td * 10 + 1e-6) % 10}Z`, 786, 57, 26, PK.white, 'r'); pkText(g, N.dist < 100 ? N.dist.toFixed(1) : pkInt(N.dist), 744, 90, 28, PK.white, 'r'); pkText(g, 'NM', 786, 91, 20, PK.white, 'r');
  // the tuned stations at the feet: the approach's own on the left, the DVOR on the right
  if (N.appr === 'ILS') { pkText(g, 'ILS 1', 14, 712, 21, PK.green, 'l'); pkText(g, N.ident, 14, 740, 21, PK.green, 'l'); pkText(g, `DME ${N.dme === null ? '---' : N.dme.toFixed(1)}`, 14, 768, 21, PK.green, 'l'); }
  pkText(g, 'VOR 2', 786, 712, 21, PK.green, 'r'); pkText(g, DVOR.ident, 786, 740, 21, PK.green, 'r'); pkText(g, `DME ${N.vor.dme.toFixed(1)}`, 786, 768, 21, PK.green, 'r');
});

// ── Engine displays ──
// The upper unit has what the thrust is set by and the fuel, the lower one the core and the oil. A dial starts at 3 o'clock and runs clockwise round the
// figure's box in its upper right; the part passed is shaded. Limits: the gauges of panelState (EASA type certificate data, docs/research/03-airliners/06-jet-engines.md)
const BX_G = (S, k) => S.gauges.find((q) => q.k === k) || null, bxRed = (G, d) => { const b = G && G.bands.find((q) => q[2] === 'r' && q[0] > G.lo); return b ? b[0] : d; };
// the scale of a dial: a0 its start, a1 the angle of its red line (degrees, 0 up); red, amb in its unit; num: [step, divided by]
const bxDial = (red, o = {}) => ({ red, a0: 90, a1: 318, ...o, at(v) { return this.a0 + (this.a1 - this.a0) * clamp(v / this.red, 0, 1.06); } });
function bxDialFace(g, x, y, r, D) {
  pkArc(g, x, y, r, D.a0, D.at(D.red), PK.white, 3); if (D.amb) pkArc(g, x, y, r - 1, D.at(D.amb), D.at(D.red), PK.amber, 5); if (D.num) for (let v = 0, i = 0; v <= D.red; v += D.num[0] / 2, i++) { const t = D.at(v) * pkD, s = Math.sin(t), c = -Math.cos(t), big = !(i % 2); pkLine(g, x + s * r, y + c * r, x + s * (r - (big ? 13 : 8)), y + c * (r - (big ? 13 : 8)), PK.white, 2.5); if (big) pkText(g, pkInt(v / D.num[1]), x + s * (r - 27), y + c * (r - 27), 21, PK.white); }
  const t = D.at(D.red) * pkD, s = Math.sin(t), c = -Math.cos(t); pkLine(g, x + s * (r - 4), y + c * (r - 4), x + s * (r + 15), y + c * (r + 15), PK.red, 5);
}
function bxDialNow(g, x, y, r, D, v, text, o = {}) {
  const t = D.at(v), col = v > D.red ? PK.red : D.amb && v > D.amb ? PK.amber : PK.white; g.save(); g.globalAlpha = 0.42; g.fillStyle = '#6f7a86'; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r - 2, (D.a0 - 90) * pkD, (t - 90) * pkD); g.closePath(); g.fill(); g.restore();
  if (o.bug != null) { g.save(); g.translate(x, y); g.rotate(D.at(o.bug) * pkD); pkPoly(g, [0, -r - 1, -7, -r - 15, 7, -r - 15], PK.green); g.restore(); }
  const s = Math.sin(t * pkD), c = -Math.cos(t * pkD); pkLine(g, x, y, x + s * (r - 1), y + c * (r - 1), col, 4); if (text === null) return;
  const px = o.px || 33, w = o.w || px * 3.1, X = x + (o.dx ?? r * 0.1), Y = y - (o.dy ?? r * 0.42); pkBox(g, X, Y - px * 0.66, w, px * 1.32, '#000', col === PK.white ? PK.white : col, 2.5); pkText(g, text, X + w - 7, Y, px, col, 'r');
}
const bxN1 = (S) => bxDial(bxRed(BX_G(S, 'n1'), 104), { num: [20, 10] }), bxEgt = (S) => { const G = BX_G(S, 'egt') || BX_G(S, 'tgt'), y = G && G.bands.find((b) => b[2] === 'y'); return bxDial(bxRed(G, 950), { amb: y ? y[0] : 925 }); };
const bxKg = (v) => pkInt(Math.round(v / 10) * 10);
// a tank: an arc from 7 round to 5 o'clock, filled as the fuel is
function bxTank(g, x, y, r, name, v, cap, low) { const a0 = -140, q = clamp(v / Math.max(cap, 1), 0, 1), c = low ? PK.amber : PK.white; pkArc(g, x, y, r, a0, 140, '#6f7a86', 3); if (q > 0.004) pkArc(g, x, y, r, a0, a0 + 280 * q, c, 9); pkText(g, bxKg(v), x, y + 2, 25, c); pkText(g, name, x, y - 27, 17, BX.cyan); if (low) pkText(g, 'LOW', x, y + 30, 19, PK.amber); }
pkPanel('b_eicas', 800, 800, 8, (g, S, mem) => {
  const X = [160, 412], D = bxN1(S), T = bxEgt(S), lim = S.b7 ? S.b7.n1 : 98, tat = S.oat + (S.oat + 273.15) * 0.2 * S.mach ** 2;
  pkStill(g, mem, 'face', 36, 78, 500, 494, (q) => { q.translate(-36, -78); for (const x of X) { bxDialFace(q, x, 200, 104, D); bxDialFace(q, x, 452, 96, T); } pkText(q, 'N1', 286, 252, 23, BX.cyan); pkText(q, 'EGT', 286, 498, 23, BX.cyan); }, S.type);   // no larger than the dials: copying it is most of the work
  pkText(g, 'FF', 286, 612, 23, BX.cyan); pkText(g, 'FUEL', 672, 424, 21, BX.cyan); pkText(g, 'KG', 672, 772, 20, BX.cyan); pkLine(g, 548, 20, 548, 780, '#3a424c', 2);
  pkText(g, 'TAT', 18, 28, 20, BX.cyan, 'l'); pkText(g, `${tat < 0 ? '−' : '+'}${pkInt(Math.abs(tat))}°C`, 64, 27, 25, PK.white, 'l'); pkText(g, 'G/A', 286, 27, 27, PK.green);   // the thrust limit of an approach is the go-around's
  X.forEach((x, i) => {
    const e = bxEng(S, i); pkText(g, lim.toFixed(1), x + 100, 72, 25, PK.green, 'r');
    bxDialNow(g, x, 200, 104, D, e.n1, e.n1.toFixed(1), { bug: lim, px: 37, w: 112, dx: 6 }); bxDialNow(g, x, 452, 96, T, e.egt, pkInt(e.egt), { px: 33, w: 86, dx: 10 });
    pkBox(g, x - 48, 590, 96, 44, null, PK.white, 2.5); pkText(g, (e.ff / 1000).toFixed(2), x + 40, 612, 32, PK.white, 'r');
  });
  const F = S.fuel, cap = F.cap, kg = F.unit === 'kg', low = (v) => kg && v < 453, dif = Math.abs(F.l - F.r) > 453;   // under 453 kg a side LOW, that much between them IMBAL (published limits of the type)
  bxTank(g, 672, 500, 50, 'CTR', 0, 13066, false); bxTank(g, 612, 640, 54, '1', F.l, cap, low(F.l)); bxTank(g, 732, 640, 54, '2', F.r, cap, low(F.r)); if (dif) pkText(g, 'IMBAL', F.l < F.r ? 612 : 732, 710, 20, PK.amber); pkText(g, bxKg(F.total), 672, 740, 30, PK.white);
});
pkPanel('b_eicas2', 800, 800, 6, (g, S, mem) => {
  const X = [220, 580], Dn = bxDial(bxRed(BX_G(S, 'n2'), 105), { num: [20, 10] }), Dp = bxDial(100, { a0: 90, a1: 330 }), Dt = bxDial(155, { a0: 90, a1: 318, amb: 140 }), Dv = bxDial(5, { a0: 90, a1: 330 }), rows = [[132, 98, 'N2'], [342, 62, 'OIL PRESS'], [494, 62, 'OIL TEMP'], [620, 0, 'OIL QTY %'], [714, 62, 'VIB']];
  pkStill(g, mem, 'face', 0, 0, 800, 800, (q) => { for (const x of X) { bxDialFace(q, x, 132, 98, Dn); for (const [y, D] of [[342, Dp], [494, Dt], [714, Dv]]) { pkArc(q, x, y, 62, D.a0, D.a1, PK.white, 3); if (D === Dt) { pkArc(q, x, y, 61, D.at(140), D.at(155), PK.amber, 5); } }
    pkArc(q, x, 342, 61, 90, Dp.at(13), PK.amber, 5); } for (const [y, , n] of rows) pkText(q, n, 400, y + (n === 'N2' ? 52 : 0), n === 'N2' ? 23 : 20, BX.cyan); }, S.type);
  X.forEach((x, i) => {
    const e = bxEng(S, i); bxDialNow(g, x, 132, 98, Dn, e.n2, e.n2.toFixed(1), { px: 35, w: 106, dx: 6 });
    bxDialNow(g, x, 342, 62, Dp, e.oilp, pkInt(e.oilp), { px: 26, w: 60, dx: 6, dy: 24 }); bxDialNow(g, x, 494, 62, Dt, e.oilt, pkInt(e.oilt), { px: 26, w: 60, dx: 6, dy: 24 }); bxDialNow(g, x, 714, 62, Dv, e.vib, e.vib.toFixed(1), { px: 26, w: 60, dx: 6, dy: 24 });
    pkText(g, pkInt(e.oilq / 20 * 100), x + 30, 620, 30, PK.white, 'r');   // a full tank taken as 20 quarts (ค่าประมาณ)
  });
});

// ── Glareshield and main panel ──
// Parts of the panel lit by the room: a plate in the panel's grey with a dark edge, dark glass windows, captions engraved in white
function bxPlate(g, x, y, w, h, screws = true) { pkBox(g, x, y, w, h, BX.face, BX.edge, 3); if (screws) for (const [a, b] of [[10, 10], [w - 10, 10], [10, h - 10], [w - 10, h - 10]]) { pkDisc(g, x + a, y + b, 4, '#6d716f', '#4d514f', 1.5); } }
const bxGlass = (g, x, y, w, h) => { pkBox(g, x - 3, y - 3, w + 6, h + 6, '#55595a'); pkBox(g, x, y, w, h, '#0a0a0b'); };
// The mode control panel. The windows show what is commanded: the approach's course, speed and heading along the runway (the sim has no heading selector: ค่าประมาณ), the
// altitude of the missed approach; the V/S window is dark unless that mode flies. A switch has a bar that is lit while its mode flies. On the real panel APP goes dark once both beams
// are captured, because it can no longer be deselected [O19]; it stays lit here while localizer and glide path are flown, so that the trainee sees what flies. CMD A and B
// both: an automatic landing needs the two channels [O20]
pkPanel('b_mcp', 1956, 200, 6, (g, S, mem) => {
  const M = S.modes, V = S.spd, win = [[178, 'COURSE', 116], [489, 'IAS/MACH', 124], [800, 'HEADING', 116], [1156, 'ALTITUDE', 168], [1467, 'VERT SPEED', 156], [1778, 'COURSE', 116]], ap = M.ap === 'AP', cws = M.ap === 'ASSIST', app = M.lat === 'LOC' && M.vert === 'G/S' || M.vert === 'FLARE' || M.lat === 'ROLLOUT', vs = M.vert === 'V/S';
  const keys = [['N1', 302, 60, false], ['SPEED', 372, 60, M.thr === 'SPD'], ['VNAV', 605, 60, M.vert === 'VNAV' || M.vert === 'VPATH'], ['LVL CHG', 605, 149, false], ['HDG SEL', 690, 149, M.lat === 'HDG'], ['LNAV', 918, 60, M.lat === 'LNAV' || M.lat === 'NAV'], ['VOR LOC', 918, 149, M.lat === 'LOC' && !app], ['APP', 1003, 149, app], ['ALT HLD', 1290, 149, false], ['V/S', 1290, 60, vs],
    ['CMD A', 1599, 48, ap], ['CMD B', 1667, 48, ap && app], ['CWS A', 1599, 104, cws], ['CWS B', 1667, 104, false]];
  pkStill(g, mem, 'face', 0, 0, 1956, 200, (q) => {
    pkBox(q, 0, 0, 1956, 200, BX.face); for (const x of [250, 417, 732, 868, 1062, 1250, 1335, 1558, 1708]) pkLine(q, x, 8, x, 192, '#767a78', 2);
    for (const [x, n, w] of win) { pkText(q, n, x, 16, 19, PK.white); bxGlass(q, x - w / 2, 32, w, 54); pkDisc(q, x, 149, 34, '#5d615f'); }
    pkText(q, 'A/T ARM', 302, 122, 16, PK.white); pkText(q, 'OFF', 302, 188, 13, PK.white); pkText(q, 'A/P ENGAGE', 1633, 12, 14, PK.white); pkBox(q, 1567, 142, 132, 40, '#17191b', '#4d514f', 3); pkText(q, 'DISENGAGE', 1633, 162, 18, PK.white); for (const x of [62, 1894]) { pkText(q, 'F/D', x, 88, 18, PK.white); pkText(q, 'OFF', x, 188, 13, PK.white); pkText(q, 'MA', x, 30, 14, PK.white); }
  });
  const dig = (x, t, w) => pkText(g, t, x + w / 2 - 9, 60, 46, BX.lcd, 'r');
  dig(178, pkHdg(S.nav.crs), 116); dig(489, pkInt(V.cmd), 124); dig(800, pkHdg(S.nav.crs), 116); dig(1156, pkInt(S.sel.alt), 168); if (vs) dig(1467, `${S.vs < 0 ? '−' : '+'}${pkInt(Math.abs(Math.round(S.vs / 50) * 50))}`, 156); dig(1778, pkHdg(S.nav.crs), 116);
  for (const [n, x, y, on] of keys) { const w = 62, h = 46; pkBox(g, x - w / 2, y - h / 2, w, h, '#23262a', '#4d514f', 2.5); const L = n.split(' '); if (L.length > 1 && !/^C/.test(n)) L.forEach((t, i) => pkText(g, t, x, y - 11 + i * 15, 14, PK.white)); else pkText(g, n, x, y - 6, n.length > 4 ? 15 : 18, PK.white, 'c', { w: w - 6 }); pkBox(g, x - 21, y + 14, 42, 6, on ? '#7dff8a' : '#3a3f45'); if (on) { g.save(); g.globalAlpha = 0.25; pkBox(g, x - 26, y + 9, 52, 16, '#7dff8a'); g.restore(); } }
  // the toggles: autothrottle armed, both flight directors; the lamps beside them
  const tog = (x, y, on) => { pkDisc(g, x, y, 13, '#3c4043', '#222', 2); const d = on ? -15 : 15; pkLine(g, x, y, x, y + d, '#d8dbd9', 11); pkDisc(g, x, y + d, 7.5, '#f1f3f1'); }; tog(302, 158, M.at); pkLamp(g, 356, 122, 6, M.at, PK.green); for (const x of [62, 1894]) { tog(x, 142, S.fd.on); pkLamp(g, x, 54, 9, S.fd.on && x < 900, PK.green); }
}, { bg: BX.face, dim: false });
// The flap gauge: a needle for each wing, together here; the lights of the leading edge: amber while the flaps and slats are between their positions, green when they stand
// where the lever has them. They travel between UP and 1 (slats and Krueger flaps out) and between 5 and 10 (slats to full). Then the placard of flap speeds
const BX_FLAP = [[0, 1, 2, 5, 10, 15, 25, 30, 40], [-128, -98, -74, -42, -10, 20, 62, 92, 126]];
const bxLe = (S) => { const d = S.cfg.flapDeg, run = S.cfg.flapMoving && ((d > 0.02 && d < 0.98) || (d > 5.05 && d < 9.95)); return { transit: run, ext: !run && d >= 0.98 }; };
pkPanel('b_flap', 320, 764, 12, (g, S, mem) => {
  const x = 160, y = 176, r = 122, A = (d) => table1(BX_FLAP[0], BX_FLAP[1], d), L = bxLe(S), F = S.cfg.flaps || [];
  pkStill(g, mem, 'face', 0, 0, 320, 764, (q) => {
    bxPlate(q, 2, 2, 316, 760); pkText(q, 'FLAPS', x, 26, 24, PK.white); pkDisc(q, x, y, r + 8, '#2b2e30'); pkDisc(q, x, y, r, '#0c0d0e'); pkArc(q, x, y, r - 8, BX_FLAP[1][0], BX_FLAP[1][8], PK.white, 3);
    BX_FLAP[0].forEach((d) => { const a = A(d) * pkD, s = Math.sin(a), c = -Math.cos(a); pkLine(q, x + s * (r - 20), y + c * (r - 20), x + s * (r - 8), y + c * (r - 8), PK.white, 4); pkText(q, d ? pkInt(d) : 'UP', x + s * (r - 38), y + c * (r - 38), 24, PK.white); });
    pkBox(q, 26, 490, 268, 252, '#dfe2df', '#444', 2); pkText(q, 'FLAPS LIMIT (IAS)', x, 512, 20, '#111', 'c', { w: 240 }); F.filter((d) => d.vfe).slice(0, 8).forEach((d, i) => { pkText(q, d.label, 110, 542 + i * 26, 23, '#111', 'r', { w: 70 }); pkText(q, `${pkInt(d.vfe)}K`, 236, 542 + i * 26, 23, '#111', 'r'); });
  }, S.type);
  const a = A(clamp(S.cfg.flapDeg, 0, 40)); pkNeedle(g, x, y, a, r - 14, 13, '#c9cdca', 24); pkNeedle(g, x, y, a, r - 14, 8, PK.white, 24); pkDisc(g, x, y, 15, '#33373a', '#000', 2); pkText(g, 'L', x - 20, y + 32, 15, '#9aa3a8'); pkText(g, 'R', x + 20, y + 32, 15, '#9aa3a8');
  pkAnn(g, 34, 326, 252, 66, 'LE FLAPS TRANSIT', L.transit, PK.amber, 24); pkAnn(g, 34, 404, 252, 66, 'LE FLAPS EXT', L.ext, PK.green, 26);
}, { bg: BX.face, dim: false });
// The gear lever's place: its gate UP, OFF, DN with the gear speeds, and under it a red and a green light for each leg: green down and locked, red on its way or not
// where the lever is, all dark when up with the lever up. (On the real panel the lights stand above the lever; the model has the room below it.) The lever comes out at 80, 80 … 400
const bxGear = (S) => { const G = S.cfg, dn = G.gear > 0; return { green: !!G.gearDown, red: dn ? !G.gearDown : !G.gearUp }; };
pkPanel('b_gear', 360, 840, 8, (g, S, mem) => {
  const L = bxGear(S), V = S.spd; pkStill(g, mem, 'face', 0, 0, 360, 840, (q) => {
    bxPlate(q, 2, 2, 356, 836); pkBox(q, 58, 44, 44, 392, '#0b0c0d', '#4d514f', 4); for (const [t, y] of [['UP', 84], ['OFF', 232], ['DN', 392]]) { pkLine(q, 104, y, 126, y, PK.white, 5); pkText(q, t, 136, y, 32, PK.white, 'l'); }
    pkBox(q, 212, 120, 134, 230, '#dfe2df', '#444', 2); [['LANDING', 140], ['GEAR', 162], ['LIMIT(IAS)', 184], ['OPERATE', 220], ['EXTENDED', 288]].forEach(([t, y]) => pkText(q, t, 279, y, 18, '#111', 'c', { w: 122 })); pkText(q, V.vlo ? `${pkInt(V.vlo)}K` : '--', 279, 246, 26, '#111'); pkText(q, V.vle ? `${pkInt(V.vle)}K` : '--', 279, 314, 26, '#111');
  }, S.type);
  for (const [x, y, n] of [[122, 484, 'NOSE'], [16, 650, 'LEFT'], [228, 650, 'RIGHT']]) [[L.red, PK.red], [L.green, PK.green]].forEach(([on, col], i) => { const Y = y + i * 76; pkBox(g, x, Y, 116, 68, on ? col : '#1a1310', on ? '#ffffff' : '#3b4044', 3); const c = on ? (i ? '#04240a' : '#fff') : i ? '#2f5a36' : '#6b3430'; pkText(g, n, x + 58, Y + 22, 25, c); pkText(g, 'GEAR', x + 58, Y + 47, 23, c); });
}, { bg: BX.face, dim: false });

// ── Standby display and clock ──
// The integrated standby display: attitude, speed and altitude from its own sensors, the deviations of the approach (APP), heading at the foot
pkPanel('b_stby', 400, 400, 15, (g, S, mem) => {
  const cx = 192, cy = 196, x = 78, y = 44, w = 228, h = 304, N = S.nav;
  pkAttitude(g, x, y, w, h, cx, cy, 6, S.pitch, S.roll, { sky: BX.sky, ground: BX.gnd, line: 2.5, ladder: { min: 20, max: 14, w10: 34, w5: 20, w2: 10, px: 15, lw: 2 } });
  g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); pkBank(g, cx, cy, 112, S.roll, { turn: 'pointer', arc: false, ticks: [10, 20, 30, 45, 60], tri: [], zero: 'full', size: 9, lw: 2 }); pkSymbol(g, cx, cy, 42, 'wings', PK.white); g.restore();
  pkTape(g, 0, y, x, h, Math.max(30, S.ias), 2.7, { side: 'r', major: 20, minor: 10, px: 18, long: 10, short: 6, min: 30, bg: BX.tape, lw: 2 }); pkWindow(g, 2, cy, 58, 40, 'r', { tip: 9 }); pkRoll(g, 57, cy, Math.max(30, S.ias), { px: 26, cw: 17, h: 36, n: 3 });
  pkTape(g, x + w, y, 400 - x - w, h, S.alt, 0.34, { side: 'l', major: 200, minor: 100, px: 16, long: 9, short: 6, bg: BX.tape, lw: 2, label: (u) => pkInt(u) }); pkWindow(g, x + w + 12, cy, 80, 40, 'l', { tip: 9 }); pkRoll(g, 395, cy, S.alt, { px: 22, cw: 14, lastPx: 18, h: 36, lastH: 38, step: 20, n: 5 });
  pkText(g, 'APP', 12, 20, 18, PK.green, 'l'); pkText(g, `${pkInt(S.qnh)} HPA`, cx, 20, 23, PK.green); if (S.mach > 0.4) pkText(g, S.mach.toFixed(2).slice(1), 390, 20, 20, PK.white, 'r');
  if (N.loc !== null) pkDev(g, cx, 332, 80, false, -N.loc, { max: 2.4, n: 2, size: 9, dot: 3.5, col: PK.magenta }); if (N.gs !== null) pkDev(g, 292, cy, 80, true, -N.gs, { max: 2.4, n: 2, size: 9, dot: 3.5, col: PK.magenta });
  const y0 = 352; pkBox(g, x, y0, w, 48, BX.tape); g.save(); g.beginPath(); g.rect(x, y0, w, 48); g.clip(); for (let a = Math.ceil((S.hdg - 26) / 5) * 5; a <= S.hdg + 26; a += 5) { const X = cx + (a - S.hdg) * 4.6; pkLine(g, X, y0, X, y0 + (a % 10 ? 6 : 11), PK.white, 2); if (a % 10 === 0) pkText(g, pkInt((((a % 360) + 360) % 360) / 10), X, y0 + 25, 19, PK.white); } g.restore(); pkPoly(g, [cx, y0 + 1, cx - 8, y0 - 11, cx + 8, y0 - 11], PK.white);
});
// The clock: UTC in the upper window, the time since the start of the flight in the lower one, the seconds round the edge
pkPanel('b_clock', 400, 400, 4, (g, S, mem) => {
  const T = S.time, el = Math.max(0, Math.floor(T.el)), s = Math.floor(T.s) % 60;
  pkStill(g, mem, 'face', 0, 0, 400, 400, (q) => { pkBox(q, 0, 0, 400, 400, '#25282b'); pkDisc(q, 200, 200, 186, '#101214', '#4d5154', 4); for (let i = 0; i < 60; i++) { const a = i * 6 * pkD, S1 = Math.sin(a), C = -Math.cos(a); pkLine(q, 200 + S1 * 172, 200 + C * 172, 200 + S1 * (i % 5 ? 178 : 160), 200 + C * (i % 5 ? 178 : 160), PK.white, i % 5 ? 2 : 4); } pkText(q, 'TIME', 126, 96, 18, PK.white); pkText(q, 'UTC', 268, 96, 18, PK.white); pkText(q, 'ET', 200, 306, 18, PK.white); bxGlass(q, 84, 114, 232, 74); bxGlass(q, 84, 214, 232, 74); });
  pkText(g, `${pkPad(T.utc, 2)}:${pkPad(T.m, 2)}`, 200, 152, 62, BX.lcd); pkText(g, `${pkPad(Math.floor(el / 60) % 100, 2)}:${pkPad(el % 60, 2)}`, 200, 252, 62, BX.lcd);
  const a = s * 6 * pkD; pkDisc(g, 200 + Math.sin(a) * 148, 200 - Math.cos(a) * 148, 6, PK.amber);
}, { bg: '#25282b', dim: false });

// ── Pedestal ──
// The FMC's display unit on its approach reference page: the mass flown, Vref of both landing flap settings (the aircraft card's table), the runway in use with its length
// (AIP Thailand AD 2.13) and ILS, and the wind added to Vref. White figures, green what is chosen, captions small
pkPanel('b_cdu', 552, 400, 4, (g, S, mem) => {
  const B = S.b7 || { ref: [], lda: 0, m: 0, add: 0 }, N = S.nav, ils = N.appr === 'ILS', cap = (t, y, r) => pkText(g, t, r ? 540 : 12, y, 17, PK.white, r ? 'r' : 'l', { bold: false }), big = (t, y, r, c = PK.white) => pkText(g, t, r ? 540 : 12, y, 27, c, r ? 'r' : 'l');
  pkText(g, 'APPROACH REF', 276, 22, 27, PK.white); pkText(g, '1/1', 540, 22, 18, PK.white, 'r');
  cap('GROSS WT', 58); big((B.m / 1000).toFixed(1), 84); cap('FLAPS   VREF', 58, 1); B.ref.forEach((q, i) => big(`${q.k}°  ${pkInt(q.v)}KT`, 84 + i * 56, 1, Math.abs(q.v - S.spd.ref) < 0.6 ? PK.green : PK.white));
  cap(`VTBD${N.id}`, 170); big(`${pkInt(B.lda / FT)}FT ${pkInt(B.lda)}M`, 196); if (ils) { cap(`ILS ${N.id}/CRS`, 226); big(`${N.freq}/${N.ident} ${pkHdg(N.crs)}°`, 252); } else { cap(`RNP ${N.id}/CRS`, 226); big(`RW${N.id} ${pkHdg(N.crs)}°`, 252); }
  cap('WIND CORR', 226, 1); big(`${B.add < 0 ? '−' : '+'}${pkPad(Math.abs(B.add), 2)}KT`, 252, 1); pkText(g, '-'.repeat(24), 276, 308, 22, PK.white, 'c', { bold: false }); big('<INDEX', 340); big('THRUST LIM>', 340, 1); pkText(g, '[', 12, 380, 24, PK.white, 'l'); pkText(g, ']', 540, 380, 24, PK.white, 'r');
});
// The panels behind the levers: fire handles, radios, transponder, audio, trim. Set as for the approach flown: the ILS and the DVOR, tower and ground, ATIS (AIP Thailand AD 2.18,
// AD 2.19); code 2000 is what is set without an instruction (ICAO Doc 8168, Vol III). No knob works
pkPanel('b_ped', 900, 720, 4, (g, S, mem) => {
  const N = S.nav, F = CIRCUIT_AIP.freq, f = (v) => (+v).toFixed(2), ils = N.appr === 'ILS' ? f(N.freq) : '110.30';
  pkStill(g, mem, 'all', 0, 0, 900, 720, (q) => {
    const knob = (x, y, r = 15) => { pkDisc(q, x, y, r, '#17191b', '#3c4042', 3); pkLine(q, x, y - r + 3, x, y - r * 0.3, '#c9ccca', 3); }, lcd = (x, y, w, t) => { bxGlass(q, x, y, w, 40); pkText(q, t, x + w / 2, y + 21, 30, '#ffb54a'); };
    const radio = (x, y, n, a, b) => { bxPlate(q, x, y, 290, 128); lcd(x + 18, y + 14, 112, a); lcd(x + 160, y + 14, 112, b); pkText(q, n, x + 145, y + 78, 17, PK.white); pkText(q, 'ACTIVE', x + 74, y + 66, 13, PK.white); pkText(q, 'STANDBY', x + 216, y + 66, 13, PK.white); pkBox(q, x + 128, y + 92, 34, 24, '#e6e7e2', '#333', 2); pkText(q, 'TFR', x + 145, y + 104, 13, '#111'); knob(x + 42, y + 98, 17); knob(x + 236, y + 98, 21); };
    pkBox(q, 0, 0, 900, 720, BX.face); bxPlate(q, 4, 4, 892, 126); ['1', 'APU', '2'].forEach((t, i) => { const x = 200 + i * 250; pkBox(q, x - 66, 34, 132, 62, '#7c1512', '#2a0806', 4); pkBox(q, x - 58, 40, 116, 18, '#96211c'); pkText(q, t, x, 70, 34, '#f3e6e4'); }); pkText(q, 'FIRE CONTROL', 450, 112, 16, PK.white); for (const x of [70, 830]) pkDisc(q, x, 64, 17, '#1b1d1f', '#c9ccca', 3);
    radio(4, 134, 'NAV 1', ils, f(DVOR.freq)); radio(606, 134, 'NAV 2', f(DVOR.freq), ils); radio(4, 266, 'COMM 1', f(F.twr), f(F.gnd[0])); radio(606, 266, 'COMM 2', f(F.atisArr), f(F.twr));
    bxPlate(q, 298, 134, 304, 128); bxGlass(q, 380, 150, 140, 44); pkText(q, '2000', 450, 173, 36, '#ffb54a'); pkText(q, 'XPDR', 450, 208, 17, PK.white); pkText(q, 'TA/RA', 560, 160, 15, PK.white); knob(334, 226, 19); knob(450, 236, 14); knob(560, 222, 23);
    bxPlate(q, 298, 266, 304, 128); pkText(q, 'WEATHER RADAR', 450, 288, 16, PK.white); ['TEST', 'WX', 'WX+T', 'MAP'].forEach((t, i) => { pkBox(q, 318 + i * 68, 306, 60, 30, '#e6e7e2', '#333', 2); pkText(q, t, 348 + i * 68, 321, 14, '#111'); }); knob(370, 366, 17); knob(530, 366, 17);
    for (const x of [4, 606]) { bxPlate(q, x, 398, 290, 164); pkText(q, 'MIC SELECTOR', x + 145, 416, 15, PK.white); ['VHF 1', 'VHF 2', 'HF 1', 'FLT', 'SVC', 'PA'].forEach((t, i) => { const a = i === (x > 500 ? 1 : 0); pkBox(q, x + 14 + i * 45, 428, 38, 30, a ? '#d9ffe0' : '#e6e7e2', '#333', 2); pkText(q, t, x + 33 + i * 45, 443, 12, '#111', 'c', { w: 34 }); knob(x + 33 + i * 45, 482, 13); knob(x + 33 + i * 45, 528, 13); }); }
    bxPlate(q, 298, 398, 304, 164); pkText(q, 'CARGO FIRE', 450, 416, 16, PK.white); [['FWD', 'ARMED'], ['AFT', 'ARMED'], ['DISCH', '']].forEach(([a, b], i) => { const x = 316 + i * 94; pkBox(q, x, 436, 80, 56, i === 2 ? '#2a0d0b' : '#17191b', '#4d514f', 4); pkText(q, a, x + 40, b ? 455 : 464, 18, '#8d938f'); if (b) pkText(q, b, x + 40, 476, 14, '#4c5a50'); }); knob(376, 530, 17); knob(524, 530, 17); pkText(q, 'TEST', 450, 530, 14, PK.white);
    bxPlate(q, 4, 566, 290, 150); pkText(q, 'FLOOD', 86, 590, 16, PK.white); pkText(q, 'PANEL', 212, 590, 16, PK.white); knob(86, 640, 26); knob(212, 640, 26); bxPlate(q, 606, 566, 290, 150); pkText(q, 'FLT DK DOOR', 751, 590, 16, PK.white); knob(751, 646, 28); pkText(q, 'AUTO', 751, 694, 13, PK.white);
    bxPlate(q, 298, 566, 304, 150); bxGlass(q, 372, 580, 156, 40); pkLine(q, 386, 606, 514, 606, PK.white, 2); for (let i = -3; i <= 3; i++) pkLine(q, 450 + i * 20, 606, 450 + i * 20, i ? 598 : 592, PK.white, 2); pkPoly(q, [450, 606, 443, 590, 457, 590], PK.white); pkText(q, 'RUDDER TRIM', 450, 634, 15, PK.white); knob(450, 676, 28); pkText(q, 'LEFT', 382, 676, 14, PK.white); pkText(q, 'RIGHT', 520, 676, 14, PK.white);
  }, `${N.id}`);
}, { bg: BX.face, dim: false });
// The overhead panel, five columns over the row of the start and light switches, as on the type; every switch stands as in flight, the figures are set for the approach. Nothing on it works.
// The picture of the file lies head down on its face, so this one is drawn the other way up
pkPanel('b_ovh', 900, 950, 4, (g, S, mem) => {
  pkStill(g, mem, 'all', 0, 0, 900, 950, (q) => {
    q.translate(0, 950); q.scale(1, -1); pkBox(q, 0, 0, 900, 950, BX.face);
    const sw = (x, y, t = '', up = true) => { pkDisc(q, x, y, 9, '#3c4043', '#222', 2); pkLine(q, x, y, x, y + (up ? -13 : 13), '#d8dbd9', 8); if (t) pkText(q, t, x, y + 26, 11, PK.white); }, knob = (x, y, t = '', a = 0, r = 16) => { pkDisc(q, x, y, r, '#17191b', '#3c4042', 3); const s = Math.sin(a * pkD), c = -Math.cos(a * pkD); pkLine(q, x, y, x + s * (r - 3), y + c * (r - 3), '#e2e5e3', 4); if (t) pkText(q, t, x, y + r + 11, 11, PK.white); };
    const ann = (x, y, t, on = '', w = 50) => { pkBox(q, x, y, w, 22, on || '#1a1510', '#3b4044', 2); pkText(q, t, x + w / 2, y + 12, 10, on ? '#04240a' : '#5d5230', 'c', { w: w - 4 }); }, lcd = (x, y, w, t) => { bxGlass(q, x, y, w, 30); pkText(q, t, x + w - 6, y + 16, 23, BX.lcd, 'r'); };
    const P = (x, y, w, h, t, f) => { bxPlate(q, x, y, w, h, false); if (t) pkText(q, t, x + w / 2, y + 13, 13, PK.white); q.save(); q.translate(x, y); f(w, h); q.restore(); }, row = (n, x0, dx, f) => { for (let i = 0; i < n; i++) f(x0 + i * dx, i); };
    P(4, 4, 176, 250, 'FLT CONTROL', () => { row(2, 50, 76, (x, i) => { sw(x, 54, 'AB'[i]); ann(x - 25, 90, 'LOW PRESS'); sw(x, 146, 'SPOILER ' + 'AB'[i]); }); sw(50, 214, 'YAW DAMPER'); ann(101, 200, 'YAW DAMPER'); });
    P(4, 258, 176, 176, 'INSTRUMENT SWITCHING', () => { ['VHF NAV', 'IRS', 'FMC'].forEach((t, i) => knob(34 + i * 54, 54, t)); knob(50, 126, 'SOURCE'); knob(126, 126, 'CONTROL'); });
    P(4, 438, 176, 352, 'FUEL', () => { row(2, 38, 100, (x) => { ann(x - 25, 28, 'VALVE CLOSED'); ann(x - 25, 56, 'FILTER BYP'); }); knob(88, 122, 'CROSSFEED', 90, 20); row(2, 62, 52, (x) => { ann(x - 25, 176, 'LOW PRESS'); sw(x, 220, '', false); }); pkText(q, 'CTR PUMPS', 88, 248, 12, PK.white); row(4, 24, 43, (x, i) => { ann(x - 19, 266, 'LOW PRESS', '', 38); sw(x, 310, i % 2 ? 'AFT' : 'FWD'); }); });
    P(184, 4, 176, 250, 'ELECTRICAL', () => { lcd(14, 28, 66, '28'); lcd(96, 28, 66, '400'); pkText(q, 'DC VOLTS', 47, 70, 11, PK.white); pkText(q, 'CPS FREQ', 129, 70, 11, PK.white); lcd(14, 86, 66, '18'); lcd(96, 86, 66, '115'); pkText(q, 'DC AMPS', 47, 128, 11, PK.white); pkText(q, 'AC VOLTS', 129, 128, 11, PK.white); knob(47, 176, 'BAT'); knob(129, 176, 'GEN 1'); sw(88, 222, 'BAT'); });
    P(184, 258, 176, 176, 'STANDBY POWER', () => { row(2, 46, 84, (x) => { ann(x - 25, 30, 'DRIVE'); sw(x, 84, 'DISCONNECT'); }); knob(88, 142, 'AUTO', -40); });
    P(184, 438, 176, 352, 'BUS TRANSFER', () => { sw(88, 48, 'GRD PWR', false); sw(88, 104, 'AUTO'); row(2, 38, 100, (x) => { ann(x - 25, 134, 'XFR BUS OFF'); ann(x - 25, 162, 'SOURCE OFF'); ann(x - 25, 190, 'GEN OFF'); sw(x, 246, ''); }); pkText(q, 'GEN 1', 38, 278, 12, PK.white); pkText(q, 'GEN 2', 138, 278, 12, PK.white); row(2, 70, 36, (x) => sw(x, 246, '', false)); pkText(q, 'APU GEN', 88, 300, 12, PK.white); });
    P(364, 4, 172, 250, 'EQUIP COOLING', () => { sw(50, 54, 'SUPPLY'); sw(122, 54, 'EXHAUST'); pkText(q, 'EMER EXIT LIGHTS', 86, 108, 12, PK.white); sw(86, 144, 'ARMED'); row(2, 50, 72, (x, i) => { sw(x, 208, i ? 'BELTS' : 'NO SMK'); }); });
    P(364, 258, 172, 176, 'CALL', () => { row(2, 50, 72, (x, i) => { pkBox(q, x - 22, 36, 44, 30, '#e6e7e2', '#333', 2); pkText(q, i ? 'GRD' : 'ATTEND', x, 51, 11, '#111', 'c', { w: 40 }); }); knob(50, 124, 'WIPER L', -40, 18); knob(122, 124, 'WIPER R', -40, 18); });
    P(364, 438, 172, 352, 'APU', () => { pkDisc(q, 86, 92, 50, '#101214', '#4d5154', 4); pkArc(q, 86, 92, 40, -130, 130, PK.white, 3); pkArc(q, 86, 92, 38, 80, 130, PK.red, 5); pkNeedle(q, 86, 92, -130, 34, 6, PK.white, 8); pkText(q, 'EGT', 86, 116, 13, PK.white); ann(12, 164, 'LOW OIL'); ann(110, 164, 'FAULT'); ann(61, 164, 'OVERSPEED'); knob(86, 232, 'OFF  ON  START', -45, 22); pkText(q, 'CIRCUIT BREAKER', 86, 300, 12, PK.white); knob(86, 324, '', 60, 13); });
    P(540, 4, 176, 250, 'WINDOW HEAT', () => { row(4, 28, 40, (x, i) => { ann(x - 18, 28, 'ON', '#7dff8a', 36); sw(x, 78, ['SIDE', 'FWD', 'FWD', 'SIDE'][i]); }); pkText(q, 'PROBE HEAT', 88, 130, 12, PK.white); row(2, 50, 76, (x, i) => { ann(x - 25, 146, 'PITOT'); sw(x, 200, 'AB'[i]); }); });
    P(540, 258, 176, 176, 'ANTI-ICE', () => { sw(34, 80, 'WING', false); sw(88, 80, 'ENG 1', false); sw(142, 80, 'ENG 2', false); row(3, 9, 54, (x) => ann(x, 30, 'VALVE OPEN')); pkText(q, 'OFF', 88, 130, 12, PK.white); });
    P(540, 438, 176, 352, 'HYD PUMPS', () => { row(4, 24, 43, (x, i) => { ann(x - 19, 34, 'LOW PRESS', '', 38); sw(x, 92, ['ENG1', 'ELEC2', 'ELEC1', 'ENG2'][i]); }); pkText(q, 'DOORS', 88, 156, 13, PK.white); ['FWD ENTRY', 'FWD SVC', 'L WING', 'R WING', 'FWD CARGO', 'AFT CARGO', 'AFT ENTRY', 'AFT SVC'].forEach((t, i) => ann(26 + (i % 2) * 74, 172 + (i >> 1) * 30, t)); pkText(q, 'VOICE RECORDER', 88, 312, 12, PK.white); pkDisc(q, 60, 334, 8, '#17191b', '#c9ccca', 2); pkBox(q, 100, 326, 34, 18, '#e6e7e2', '#333', 2); });
    P(720, 4, 176, 250, 'AIR TEMP', () => { knob(136, 54, 'SUPPLY'); pkDisc(q, 58, 70, 36, '#101214', '#4d5154', 4); pkArc(q, 58, 70, 28, -130, 130, PK.white, 3); pkNeedle(q, 58, 70, -20, 24, 5, PK.white, 6); row(3, 34, 54, (x, i) => knob(x, 176, ['CONT', 'FWD', 'AFT'][i])); });
    P(720, 258, 176, 246, 'AIR CONDITIONING', () => { pkDisc(q, 88, 70, 40, '#101214', '#4d5154', 4); pkArc(q, 88, 70, 31, -130, 130, PK.white, 3); pkNeedle(q, 88, 70, 10, 27, 5, PK.white, 6); pkText(q, 'DUCT PRESS', 88, 122, 11, PK.white); sw(34, 160, 'L PACK'); sw(142, 160, 'R PACK'); knob(88, 158, 'ISOL', 0, 14); row(3, 34, 54, (x, i) => sw(x, 214, ['BLEED 1', 'APU', 'BLEED 2'][i], i !== 1)); });
    P(720, 508, 176, 282, 'PRESSURIZATION', () => { row(3, 9, 54, (x, i) => ann(x, 30, ['AUTO FAIL', 'OFF SCHED', 'MANUAL'][i])); lcd(60, 74, 96, '5000'); pkText(q, 'FLT', 30, 82, 12, PK.white); pkText(q, 'ALT', 30, 98, 12, PK.white); lcd(60, 126, 96, '0'); pkText(q, 'LAND', 30, 134, 12, PK.white); pkText(q, 'ALT', 30, 150, 12, PK.white); knob(50, 212, 'AUTO', -40, 20); sw(130, 212, 'VALVE'); pkText(q, 'CABIN ALT', 88, 260, 12, PK.white); });
    P(4, 794, 892, 152, '', () => { ['RETR L', 'RETR R', 'FIX L', 'FIX R', 'TURNOFF', 'TAXI'].forEach((t, i) => sw(36 + i * 52, 66, t)); pkText(q, 'LANDING LIGHTS', 114, 22, 13, PK.white); knob(376, 66, 'APU START', -45, 20); pkText(q, 'ENGINE START', 556, 22, 13, PK.white); knob(474, 74, '1  CONT', 40, 26); knob(638, 74, '2  CONT', 40, 26); sw(556, 74, 'IGNITION'); ['LOGO', 'POSITION', 'STROBE', 'WING', 'WELL'].forEach((t, i) => sw(706 + i * 40, 66, i % 2 ? '' : t)); pkText(q, 'POSITION', 746, 110, 11, PK.white); pkText(q, 'WING', 826, 110, 11, PK.white); });
  });
}, { bg: BX.face, dim: false });
