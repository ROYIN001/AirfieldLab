// ── Screens of the light aircraft and of the trainer ──
// Drawn with 81-panel-kit.js from panelState. The two-screen flight deck of the real types follows the layout such a deck has
// in the types' own handbooks (172S Nav III handbook §7, DA42 NG flight manual §7.13; the public pilot's guides as a reference for
// what stands where): attitude over the whole screen, tapes at both sides, HSI below, radios on top, engine strip at the left
// of the map. The drawing is ours, with no maker's name. What a pilot would set (radios, missed approach altitude,
// course) is set as for the approach flown; no knob works yet. Units a screen: w × h of its PANELS row.
//
// Rectangles: the 172's and the DA40's screens lie inside a bezel that is part of their picture; the trainer's upright
// screens and its two long strips have the shape of the glass on the model, not of their place in the picture.

// ── Two-screen deck ──
const GX = { w: 1024, h: 768, top: 56, soft: 740 };
const gxF = CIRCUIT_AIP.freq, gxHz = (f) => f.toFixed(f * 1000 % 10 ? 3 : 2);   // 118.1 → 118.10
// Radio boxes of both screens: NAV (standby, active, identifier), COM (active, standby). NAV1 the ILS of the runway in use, NAV2 the DVOR,
// COM1 tower and ground, COM2 arrival ATIS and delivery (AIP Thailand AD 2.18 and AD 2.19, from RWY_END, DVOR and CIRCUIT_AIP)
function gxRadios(g, S) {
  const ils = S.nav.appr === 'ILS', f = 22, box = (x) => pkBox(g, x, 0, 300, GX.top - 2, '#0a0d12', '#3d4753', 2);
  box(1); box(GX.w - 301);
  const nav = [['NAV1', ils ? '110.30' : '109.30', ils ? S.nav.freq + '0' : '110.30', ils ? S.nav.ident : ''], ['NAV2', '113.00', DVOR.freq + '0', DVOR.ident]];
  if (ils && S.nav.freq === '110.3') nav[0][1] = '109.30';
  nav.forEach(([k, sb, act, id], i) => { const y = 16 + i * 25; pkText(g, k, 7, y, 15, PK.white, 'l'); pkText(g, sb, 54, y, f, PK.white, 'l', { bold: false }); pkText(g, act, 160, y, f, !i && ils ? PK.green : PK.white, 'l'); pkText(g, id, 296, y, 15, PK.white, 'r'); });
  pkBox(g, 52, 4, 84, 23, null, PK.cyan, 2); gxSwap(g, 147, 16);
  const com = [['COM1', gxHz(gxF.twr), gxHz(gxF.gnd[0])], ['COM2', gxHz(gxF.atisArr), gxHz(gxF.del)]];
  com.forEach(([k, act, sb], i) => { const y = 16 + i * 25, x = GX.w - 298; pkText(g, act, x, y, f, i ? PK.white : PK.green, 'l'); pkText(g, sb, x + 118, y, f, PK.white, 'l', { bold: false }); pkText(g, k, GX.w - 7, y, 15, PK.white, 'r'); });
  pkBox(g, GX.w - 182, 4, 88, 23, null, PK.cyan, 2); gxSwap(g, GX.w - 195, 16);
}
// the two arrows between active and standby
function gxSwap(g, x, y) { for (const k of [-1, 1]) pkPoly(g, [x + k * 8, y, x + k * 2, y - 5, x + k * 2, y + 5], PK.cyan); pkLine(g, x - 4, y, x + 4, y, PK.cyan, 2.5); }
function gxSoft(g, keys, on = -1) {
  pkBox(g, 0, GX.soft, GX.w, GX.h - GX.soft, '#05070a'); const w = GX.w / 12;
  keys.forEach((k, i) => { if (i) pkLine(g, i * w, GX.soft + 4, i * w, GX.h, '#39424d', 2); if (i === on) pkBox(g, i * w + 2, GX.soft + 3, w - 4, GX.h - GX.soft - 3, '#c9d2da'); pkText(g, k, (i + 0.5) * w, GX.soft + 15, 16, i === on ? '#000' : PK.white); });
}
// a black label box; col the figure's
function gxBox(g, x, y, w, h, s, px, col, o = {}) { pkBox(g, x, y, w, h, o.bg || '#000', o.line === undefined ? '#6d7884' : o.line, 2); if (s) pkText(g, s, o.al === 'l' ? x + 8 : o.al === 'r' ? x + w - 8 : x + w / 2, y + h / 2, px, col, o.al || 'c'); }
// the bands of a speed scale from the type's arcs: low speed red below VS0, white, green, yellow to VNE, red above; a turbine's barber pole at VMO
function gxBands(V, w = 9) {
  const B = [], top = V.vne || V.vmo; if (V.white) { B.push({ a: 20, b: V.white[0], col: PK.red, w }); B.push({ a: V.white[0], b: V.white[1], col: PK.white, w }); }
  if (V.green) { B.push({ a: V.green[0], b: V.vno || top, col: PK.green, w: V.white ? w / 2 : w }); if (V.white && V.green[0] < V.white[1]) B.push({ a: V.white[1], b: V.vno || top, col: PK.green, w }); }
  if (V.vno && V.vne) B.push({ a: V.vno, b: V.vne, col: PK.yellow, w }); if (V.vne) B.push({ a: V.vne, b: 999, col: PK.red, w }); else if (V.vmo) B.push({ a: V.vmo, b: 999, col: PK.red, under: '#fff', hatch: true, w });
  return B;
}
const gxSpdCol = (S) => (S.warn.includes('VNE') || S.warn.includes('VMO') || S.warn.includes('STALL') ? PK.red : S.spd.vno && S.ias + Math.max(0, S.iasTrend) > S.spd.vne ? PK.yellow : S.warn.includes('VFE') || S.warn.includes('VLE') || S.warn.includes('VLO') ? PK.yellow : PK.white);
// what the warnings are called: [caption, colour, short]
const GX_WARN = { STALL: ['STALL', PK.red], VNE: ['OVERSPEED', PK.red], VMO: ['OVERSPEED', PK.red], GEAR: ['GEAR', PK.red], SINK: ['SINK RATE', PK.yellow], GS: ['GLIDESLOPE', PK.yellow], VFE: ['FLAP SPEED', PK.yellow], VLE: ['GEAR SPEED', PK.yellow], VLO: ['GEAR SPEED', PK.yellow], BANK: ['BANK ANGLE', PK.yellow] };
const gxWind = (S) => (S.wind.kt < 1 ? '---°' : `${pkHdg(S.wind.dirM)}°`);   // °M; a calm has no direction
const gxDur = (s) => `${pkPad(Math.floor(s / 60), 2)}:${pkPad(Math.floor(s % 60), 2)}`;

pkPanel('g1000_pfd', GX.w, GX.h, 20, (g, S, mem) => {
  const cx = 512, cy = 262, ppd = 7.2, H = 312, y0 = cy - H / 2, V = S.spd, N = S.nav, ils = N.appr === 'ILS', src = ils ? PK.green : PK.magenta, t = S.t;
  const pitch = S.pitch, roll = S.roll;
  pkAttitude(g, 0, GX.top, GX.w, GX.soft - GX.top, cx, cy, ppd, pitch, roll, { keep: 190, ladder: { min: 17.4, max: 15.5, w10: 62, w5: 40, w2: 17, px: 21, lw: 2.5 } });
  pkBank(g, cx, cy, 172, roll, { slip: S.slip, size: 14, alert: 45, tri: [45], ptr: PK.white });
  pkSymbol(g, cx, cy, 100); if (S.fd.on) pkFD(g, cx, cy, ppd, S.fd.pitch - pitch, S.fd.roll - roll, { size: 100 });
  // airspeed
  pkTape(g, 174, y0, 92, H, S.ias, 5.2, { side: 'r', major: 10, minor: 5, px: 24, long: 18, short: 11, min: 20, max: 360, bands: gxBands(V), bugs: V.bugs.concat([{ k: 'REF', v: V.app }]).map((b) => ({ k: b.k, v: b.v, col: b.k === 'REF' ? PK.green : PK.cyan, out: b.k === 'REF' ? 27 : 0 })), bugPx: 17, trend: { v: S.iasTrend, at: 4, w: 5 }, sel: { v: V.cmd, col: PK.cyan, size: 12 } });
  const sc = gxSpdCol(S); gxBox(g, 174, y0 - 32, 92, 30, `${pkInt(V.cmd)}KT`, 22, PK.cyan);
  pkWindow(g, 166, cy, 82, 42, 'r', { lastW: 27, lastH: 74, tip: 13 }); if (S.ias >= 20) pkRoll(g, 244, cy, S.ias, { px: 36, cw: 25, h: 40, lastH: 70, n: 3, col: sc }); else pkText(g, '---', 207, cy, 32, PK.white);
  gxBox(g, 166, y0 + H + 2, 108, 30, '', 0); pkText(g, 'TAS', 172, y0 + H + 17, 16, PK.white, 'l'); pkText(g, `${pkInt(S.tas)}KT`, 268, y0 + H + 17, 21, PK.white, 'r');
  // altitude
  pkTape(g, 758, y0, 104, H, S.alt, 0.52, { side: 'l', major: 100, minor: 20, px: 23, long: 18, short: 10, trend: { v: S.vs / 10, at: -5, w: 5 }, sel: { v: S.sel.alt, col: PK.cyan, size: 13 }, label: (v) => pkInt(v).replace('-', '−') });
  gxBox(g, 758, y0 - 32, 104, 30, pkInt(S.sel.alt), 23, PK.cyan); const low = S.sel.min !== null && S.alt < S.sel.min && S.ra > 0;
  pkWindow(g, 766, cy, 96, 40, 'l', { lastW: 34, lastH: 72, tip: 12 }); pkRoll(g, 860, cy, S.alt, { px: 30, lastPx: 23, cw: 20.5, h: 38, lastH: 68, step: 20, n: 5, col: low ? PK.yellow : PK.white });
  gxBox(g, 758, y0 + H + 2, 124, 30, `${pkInt(S.qnh)}HPA`, 22, PK.cyan);
  pkVsi(g, 864, cy - 128, 42, 256, S.vs, { map: [[0, 0], [2000, 0.92]], marks: [1000, 2000], ticks: [500, 1500], px: 18, flagW: 74 });
  if (S.sel.min !== null) { gxBox(g, 690, 492, 130, 44, '', 0); pkText(g, 'BARO', 697, 505, 14, PK.white, 'l'); pkText(g, 'MIN', 697, 523, 14, PK.white, 'l'); pkText(g, `${S.sel.min}FT`, 814, 514, 22, low ? PK.yellow : PK.cyan, 'r'); }
  // glide path scale beside the altitude: a green diamond for the ILS, magenta for the RNP path
  if (N.gs !== null) { pkBox(g, 726, cy - 112, 28, 224, PK.tape); pkBox(g, 726, cy - 138, 28, 26, '#000'); pkText(g, ils ? 'G' : 'V', 740, cy - 125, 20, src); pkDev(g, 740, cy, 100, true, -N.gs, { col: src, max: 2.4, n: 2, size: 12 }); }
  else { pkBox(g, 726, cy - 138, 28, 26, '#000'); pkText(g, ils ? 'G' : 'V', 740, cy - 125, 20, PK.dim); }
  // HSI
  const hx = 512, hy = 590, r = 132, hdg = pkEase(mem, 'h', S.hdg, 0.06, t, true); g.save(); g.globalAlpha = 0.58; pkDisc(g, hx, hy, r + 24, '#05080c'); g.restore();
  pkRose(g, hx, hy, r, hdg, { px: 24, small: 24, long: 15, short: 9, ring: true }); for (const a of [45, 90, 135, 180, 225, 270, 315]) { const s = Math.sin(a * pkD), c = -Math.cos(a * pkD); pkLine(g, hx + s * (r + 4), hy + c * (r + 4), hx + s * (r + 15), hy + c * (r + 15), PK.white, 2.5); }
  // turn rate: marks at half and standard rate (3°/s: 18° ahead in 6 s), the vector where the nose will be in 6 s
  pkArc(g, hx, hy, r + 10, -30, 30, PK.grey, 2); for (const a of [-18, -9, 9, 18]) { const s = Math.sin(a * pkD), c = -Math.cos(a * pkD); pkLine(g, hx + s * (r + 5), hy + c * (r + 5), hx + s * (r + 17), hy + c * (r + 17), PK.white, 2.5); }
  if (Math.abs(S.turn) > 0.15) pkArc(g, hx, hy, r + 11, 0, clamp(S.turn * 6, -26, 26), PK.magenta, 6);
  pkBearing(g, hx, hy, r, hdg, N.vor.brg, { gap: 58 }); pkCourse(g, hx, hy, r, hdg, N.crs, N.loc, { col: src, w: 6 });
  if (!N.valid) { pkText(g, 'NAV', hx, hy - 40, 17, PK.red, 'c', { out: 4 }); }
  const trk = (S.trk - hdg) * pkD; pkPoly(g, [hx + Math.sin(trk) * r, hy - Math.cos(trk) * r, hx + Math.sin(trk + 0.045) * (r - 11), hy - Math.cos(trk + 0.045) * (r - 11), hx + Math.sin(trk) * (r - 22), hy - Math.cos(trk) * (r - 22), hx + Math.sin(trk - 0.045) * (r - 11), hy - Math.cos(trk - 0.045) * (r - 11)], PK.magenta);
  pkText(g, ils ? 'LOC1' : 'GPS', hx - 52, hy - 34, 17, src, 'c', { out: 4 }); pkText(g, gxPhase(S), hx + 52, hy - 34, 17, src, 'c', { out: 4 }); pkOwn(g, hx, hy, 15);
  pkPoly(g, [hx, hy - r - 1, hx - 11, hy - r - 18, hx + 11, hy - r - 18], PK.white, '#000', 1.5); gxBox(g, hx - 38, hy - r - 48, 76, 30, `${pkHdg(S.hdg)}°`, 24, PK.white, { line: PK.white });
  gxBox(g, hx + 118, hy - r - 38, 106, 26, '', 0, PK.white, { line: null }); pkText(g, 'CRS', hx + 124, hy - r - 25, 15, PK.white, 'l'); pkText(g, `${pkHdg(N.crs)}°`, hx + 218, hy - r - 25, 20, src, 'r');
  gxBox(g, hx - 224, hy - r - 38, 106, 26, '', 0, PK.white, { line: null }); pkText(g, 'TRK', hx - 218, hy - r - 25, 15, PK.white, 'l'); pkText(g, `${pkHdg(S.trk)}°`, hx - 124, hy - r - 25, 20, PK.magenta, 'r');
  // lower left: wind, DME, bearing pointer, temperature
  gxBox(g, 176, 494, 128, 58, '', 0); if (S.wind.ok) { pkWind(g, 204, 523, 44, S.wind); pkText(g, gxWind(S), 296, 510, 20, PK.white, 'r'); pkText(g, `${pkInt(S.wind.kt)}KT`, 296, 536, 20, PK.white, 'r'); } else { pkText(g, 'NO WIND', 240, 514, 16, PK.white); pkText(g, 'DATA', 240, 534, 16, PK.white); }
  gxBox(g, 176, 560, 164, 56, '', 0); pkText(g, 'DME', 184, 574, 15, PK.white, 'l'); pkText(g, ils ? N.ident : '---', 332, 574, 16, PK.white, 'r'); pkText(g, ils ? N.freq + '0' : '---', 184, 600, 19, PK.white, 'l', { bold: false }); pkText(g, N.dme === null ? '--.-NM' : `${N.dme.toFixed(1)}NM`, 332, 600, 20, PK.cyan, 'r');
  gxBox(g, 176, 624, 164, 56, '', 0); pkText(g, `VOR2 ${DVOR.ident}`, 184, 638, 15, PK.white, 'l'); gxNeedleIcon(g, 312, 638); pkText(g, `${pkHdg(N.vor.brg)}°`, 184, 664, 19, PK.white, 'l', { bold: false }); pkText(g, `${N.vor.dme.toFixed(1)}NM`, 332, 664, 20, PK.cyan, 'r');
  gxBox(g, 0, 708, 150, 30, '', 0); pkText(g, 'OAT', 8, 723, 16, PK.white, 'l'); pkText(g, `${pkInt(S.oat)}°C`, 142, 723, 21, PK.white, 'r');
  gxBox(g, 812, 708, 212, 30, '', 0); pkText(g, 'LCL', 820, 723, 16, PK.white, 'l'); pkText(g, `${pkPad(S.time.h, 2)}:${pkPad(S.time.m, 2)}:${pkPad(Math.floor(S.time.s), 2)}`, 1016, 723, 22, PK.white, 'r');
  // warnings: those of the aircraft in the window at the right, the terrain system's beside the HSI
  const A = S.warn.filter((k) => GX_WARN[k]), air = A.filter((k) => k !== 'SINK' && k !== 'GS' && k !== 'BANK'), ter = A.filter((k) => k === 'SINK' || k === 'GS' || k === 'BANK'), seen = new Set();
  let i = 0; for (const k of air) { const [s, c] = GX_WARN[k]; if (seen.has(s)) continue; seen.add(s); if (!i) pkBox(g, 848, 546, 170, 24, '#000', '#6d7884'), pkText(g, 'ANNUNCIATIONS', 933, 558, 15, PK.white); pkBox(g, 848, 572 + i * 31, 170, 29, c === PK.red && t % 1 < 0.5 ? c : '#000', c, 2); pkText(g, s, 933, 587 + i * 31, 20, c === PK.red && t % 1 < 0.5 ? '#fff' : c); i++; }
  if (ter.length) { const [s, c] = GX_WARN[ter[0]]; gxBox(g, 176, 456, 164, 30, s, 20, '#000', { bg: c, line: '#000' }); }
  if (S.warn.includes('STALL')) { pkBox(g, cx - 82, cy + 92, 164, 42, t % 0.5 < 0.3 ? PK.red : '#5a0000', '#fff', 3); pkText(g, 'STALL', cx, cy + 113, 34, '#fff'); }
  // top line: the leg to the runway, and who flies what
  gxRadios(g, S); pkBox(g, 303, 0, 418, 27, '#0a0d12', '#3d4753', 2); pkBox(g, 303, 27, 418, 27, '#0a0d12', '#3d4753', 2);
  pkPoly(g, [312, 10, 326, 10, 326, 6, 335, 14, 326, 22, 326, 18, 312, 18], PK.magenta); pkText(g, `RW${N.id}`, 342, 14, 19, PK.magenta, 'l'); pkText(g, 'DIS', 430, 14, 14, PK.white, 'l'); pkText(g, `${N.dist.toFixed(1)}NM`, 552, 14, 19, PK.magenta, 'r'); pkText(g, 'BRG', 584, 14, 14, PK.white, 'l'); pkText(g, `${pkHdg(N.brg)}°`, 676, 14, 19, PK.magenta, 'r');
  gxModes(g, S); gxSoft(g, ['', 'INSET', '', 'PFD', 'OBS', 'CDI', 'DME', 'XPDR', 'IDENT', 'TMR/REF', 'NRST', 'ALERTS'], 6);
});
// what the localizer display is good for: terminal area, approach, or the visual circuit's legs
function gxPhase(S) { return S.modes.lat === 'NAV' ? 'VFR' : S.nav.valid ? 'APR' : 'TERM'; }
function gxNeedleIcon(g, x, y) { pkLine(g, x - 14, y, x + 14, y, PK.cyan, 2.5); pkPoly(g, [x + 5, y - 5, x + 14, y, x + 5, y + 5], null, PK.cyan, 2.5, true); }
// The mode line: armed roll mode (white) and engaged (green) | autopilot | engaged pitch mode, armed (white) | autothrottle
function gxModes(g, S) {
  const M = S.modes, y = 41, ap = M.ap === 'AP'; pkText(g, M.latArm === 'ROLLOUT' ? '' : M.latArm, 336, y, 17, PK.white, 'c', { w: 58 }); pkText(g, M.lat, 402, y, 19, PK.green, 'c', { w: 66 }); pkLine(g, 440, 30, 440, 52, PK.white, 2);
  pkText(g, ap ? 'AP' : M.ap === 'ASSIST' ? 'FD' : 'MAN', 474, y, 19, ap ? PK.green : PK.white); if (S.fd.on && ap) pkPoly(g, [500, y - 5, 505, y + 5, 495, y + 5], PK.green); pkLine(g, 510, 30, 510, 52, PK.white, 2);
  pkText(g, M.vert, 548, y, 19, PK.green, 'c', { w: 64 }); pkText(g, M.vertArm === 'FLARE' ? '' : M.vertArm, 606, y, 17, PK.white, 'c', { w: 50 }); pkLine(g, 636, 30, 636, 52, PK.white, 2); pkText(g, M.thr ? `A/T ${M.thr === 'RETARD' ? 'IDLE' : M.thr}` : 'MAN THR', 679, y, 16, M.thr ? PK.green : PK.white, 'c', { w: 80 });
}

// ── The other screen: engines at the left, the map of Don Mueang ──
// The engine strip of the type, from panelState's gauges: arcs for what the pilot sets power by (rpm; manifold pressure and rpm; load and rpm), bars for
// the rest, both engines of a twin side by side on one scale
const GX_ARCS = { rpm: 1, map: 1, load: 1 }, gxCol = (G, v) => { const b = G.bands.find((q) => v >= q[0] && v <= q[1]); return b && b[2] === 'r' ? PK.red : b && b[2] === 'y' ? PK.yellow : PK.white; };
function gxEngine(g, S, w) {
  const E = S.eng, two = E.length > 1, arcs = S.gauges.filter((G) => GX_ARCS[G.k]), bars = S.gauges.filter((G) => !GX_ARCS[G.k]), fig = (G, v) => (G.dp ? v.toFixed(G.dp) : G.k === 'rpm' || G.k === 'egt' ? pkInt(Math.round(v / 10) * 10) : pkInt(v));
  pkBox(g, 0, GX.top, w, GX.soft - GX.top, '#070a0e'); pkLine(g, w, GX.top, w, GX.soft, '#3d4753', 3); let y = GX.top + 4;
  for (const G of arcs) {
    if (two) { E.forEach((e, i) => { const x = w * (i ? 0.75 : 0.25), r = 37; pkArcGauge(g, x, y + 62, r, -125, 125, G, e[G.k], { w: 7, digits: fig(G, e[G.k]), dy: 27, px: 21 }); }); pkText(g, G.unit ? `${G.label} ${G.unit}` : G.label, w / 2, y + 12, 16, PK.cyan); y += 112; }
    else { const x = w / 2, r = 54; pkArcGauge(g, x, y + 76, r, -120, 120, G, E[0][G.k], { w: 9, digits: fig(G, E[0][G.k]), dy: 37, px: 28 }); pkText(g, G.unit ? `${G.label} ${G.unit}` : G.label, x, y + 12, 16, PK.cyan); y += 134; }
  }
  const U = S.fuel, qty = { k: 'fuel', label: 'FUEL QTY', unit: 'GAL', lo: 0, hi: U.cap, dp: 0, bands: [[0, U.cap * 0.05, 'r'], [U.cap * 0.05, U.cap * 0.18, 'y'], [U.cap * 0.18, U.cap, 'g']] }, rows = bars.length + 1, left = GX.soft - 52 - y, dy = Math.min(66, left / rows);
  for (const G of bars.concat(qty)) {
    const f = G.k === 'fuel', v = f ? [U.l, U.r] : E.map((e) => e[G.k]), t = `${G.label} ${G.unit}`; pkText(g, t, 8, y + 12, 15, PK.cyan, 'l', { w: v.length > 1 ? w - 16 : w * 0.62 });
    if (v.length > 1) { if (!f) { pkText(g, fig(G, v[0]), 8, y + 38, 18, gxCol(G, v[0]), 'l'); pkText(g, fig(G, v[1]), w - 8, y + 38, 18, gxCol(G, v[1]), 'r'); } pkBarGauge(g, f ? 14 : 62, y + 40, f ? w - 28 : w - 124, G, v, { t: 7, size: 8 }); }
    else { pkText(g, fig(G, v[0]), w - 8, y + 12, 19, gxCol(G, v[0]), 'r'); pkBarGauge(g, 14, y + 38, w - 28, G, v[0], { t: 7, size: 9 }); }
    y += dy;
  }
  const e = E[0], yb = GX.soft - 46; pkLine(g, 8, yb, w - 8, yb, '#39424d', 2); pkText(g, 'VOLTS', 8, yb + 14, 15, PK.cyan, 'l'); pkText(g, e.volts.toFixed(1), w - 8, yb + 14, 18, PK.white, 'r'); pkText(g, 'AMPS', 8, yb + 34, 15, PK.cyan, 'l'); pkText(g, two ? `${e.amps}  ${E[1].amps}` : `+${e.amps}`, w - 8, yb + 34, 18, PK.white, 'r');
}
pkPanel('g1000_mfd', GX.w, GX.h, 8, (g, S, mem) => {
  const L = 178, x0 = L + 2, w = GX.w - x0, h = GX.soft - GX.top, cx = x0 + w / 2, cy = GX.top + h * 0.6, N = S.nav, k = 300 / S.map.rng, up = pkEase(mem, 'up', S.map.psi, 0.3, S.t, true), ils = N.appr === 'ILS', hd = pkWrap(S.hdg - S.map.psi);
  pkBox(g, x0, GX.top, w, h, '#060a08'); g.save(); g.beginPath(); g.rect(x0, GX.top, w, h); g.clip();
  pkMap(g, S, cx, cy, k, up, { rings: [S.map.rng / 2], ring: '#46515d', px: 21, vor: 12, size: 21, minW: 7, own: false });
  pkRose(g, cx, cy, 300, up + hd, { px: 22, long: 14, short: 8, ring: true, col: '#c4ccd4', lw: 2 }); pkOwn(g, cx, cy, 21, S.map.psi - up);
  // the track line, a minute ahead
  const T = pkWrap(S.trk - S.hdg) * pkD, d = S.gs / 60 * k; pkLine(g, cx, cy - 24, cx + Math.sin(T) * (d + 24), cy - Math.cos(T) * (d + 24), PK.cyan, 2.5); g.restore();
  gxBox(g, cx - 38, cy - 300 - 44, 76, 28, `${pkHdg(S.hdg)}°`, 21, PK.white); gxBox(g, GX.w - 150, GX.top + 6, 144, 26, 'HEADING UP', 17, PK.cyan);
  gxBox(g, GX.w - 92, GX.soft - 34, 86, 28, `${S.map.rng}NM`, 21, PK.cyan); pkText(g, `${S.map.rng / 2}NM`, cx + 150 * 0.71, cy - 150 * 0.71, 17, '#c4ccd4', 'c', { out: 5 });
  gxBox(g, x0 + 6, GX.top + 6, 118, 64, '', 0); if (S.wind.ok) { pkWind(g, x0 + 32, GX.top + 38, 44, S.wind); pkText(g, gxWind(S), x0 + 116, GX.top + 24, 19, PK.white, 'r'); pkText(g, `${pkInt(S.wind.kt)}KT`, x0 + 116, GX.top + 50, 19, PK.white, 'r'); } else pkText(g, 'WIND ---', x0 + 65, GX.top + 38, 17);
  gxBox(g, x0 + 6, GX.soft - 98, 236, 92, '', 0); pkText(g, `${ils ? 'ILS' : 'RNP'} ${N.id}`, x0 + 14, GX.soft - 83, 18, ils ? PK.green : PK.magenta, 'l'); pkText(g, ils ? N.ident : 'GPS', x0 + 234, GX.soft - 83, 18, PK.white, 'r');
  pkText(g, 'THR', x0 + 14, GX.soft - 56, 16, PK.cyan, 'l'); pkText(g, `${N.dist.toFixed(1)}NM`, x0 + 234, GX.soft - 56, 19, PK.white, 'r'); pkText(g, `VOR ${DVOR.ident}`, x0 + 14, GX.soft - 29, 16, PK.cyan, 'l'); pkText(g, `${radialText(N.vor.radial)} ${N.vor.dme.toFixed(1)}NM`, x0 + 234, GX.soft - 29, 17, PK.white, 'r');
  gxEngine(g, S, L); gxRadios(g, S); pkBox(g, 303, 0, 418, 27, '#0a0d12', '#3d4753', 2); pkBox(g, 303, 27, 418, 27, '#0a0d12', '#3d4753', 2);
  const ete = S.gs > 20 ? N.dist / S.gs * 3600 : null; [['GS', `${pkInt(S.gs)}KT`], ['DTK', `${pkHdg(N.crs)}°`], ['TRK', `${pkHdg(S.trk)}°`], ['ETE', ete === null || ete > 5999 ? '--:--' : gxDur(ete)]].forEach(([a, b], i) => { const x = 308 + i * 104; pkText(g, a, x, 14, 14, PK.white, 'l'); pkText(g, b, x + 92, 14, 17, PK.magenta, 'r'); });
  pkText(g, 'MAP - NAVIGATION MAP', 512, 41, 18, PK.cyan); gxSoft(g, ['ENGINE', '', '', 'MAP', '', '', '', '', '', 'DCLTR', 'SHW CHRT', 'CHKLIST'], 3);
});

// ── Needle instruments ──
// The still face of a round instrument in a 400 × 400 picture: black dial in a dark ring, the marks by paint(g)
function gnFace(g, mem, key, sig, paint) { pkStill(g, mem, key, 0, 0, 400, 400, (q) => { pkBox(q, 0, 0, 400, 400, '#050607'); pkDisc(q, 200, 200, 197, '#1a1d21', '#33383e', 3); pkDisc(q, 200, 200, 184, '#0a0b0d'); q.save(); q.translate(200, 200); paint(q); q.restore(); }, sig); }
function gnTick(g, a, r0, r1, lw, col = PK.white) { const s = Math.sin(a * pkD), c = -Math.cos(a * pkD); pkLine(g, s * r0, c * r0, s * r1, c * r1, col, lw); }
const gnAt = (a, r) => [Math.sin(a * pkD) * r, -Math.cos(a * pkD) * r];
// Airspeed: the scale is wider at low speed, as an indicator driven by the dynamic pressure is; arcs and radials of the type (14 CFR 23.1545 before 2017: white flap
// arc, green, yellow, red radial at VNE; on a twin a red radial at VMCA and a blue one at VYSE)
const gnIas = (hi) => (v) => (v <= 40 ? 0.75 * Math.max(0, v) : 30 + 300 * ((Math.min(v, hi) - 40) / (hi - 40)) ** 0.92);
pkPanel('asi', 400, 400, 15, (g, S, mem) => {
  const V = S.spd, top = V.vne || V.vmo, hi = Math.ceil((top + 15) / 20) * 20, A = gnIas(hi), step = hi > 260 ? 40 : 20;
  gnFace(g, mem, 'face', `${S.type}|${V.white}|${V.green}`, (q) => {
    if (V.green) pkArc(q, 0, 0, 172, A(V.green[0]), A(V.vno || top), PK.green, 14); if (V.vno && V.vne) pkArc(q, 0, 0, 172, A(V.vno), A(V.vne), PK.yellow, 14); if (V.white) pkArc(q, 0, 0, 158, A(V.white[0]), A(V.white[1]), PK.white, 9);
    for (let v = 40; v <= hi; v += step / 4) { const big = v % step === 0; gnTick(q, A(v), 180, big ? 146 : v % (step / 2) ? 164 : 152, big ? 5 : 3); if (big) pkText(q, pkInt(v), ...gnAt(A(v), 118), 34); }
    gnTick(q, A(top), 182, 140, 8, PK.red); if (V.vmca) gnTick(q, A(V.vmca), 182, 146, 7, PK.red); if (V.vyse) gnTick(q, A(V.vyse), 182, 146, 7, PK.blue); pkText(q, 'KNOTS', 0, 62, 22); pkText(q, 'IAS', 0, -48, 24);
  });
  pkNeedle(g, 200, 200, A(pkEase(mem, 'v', S.ias, 0.18, S.t)), 160, 13, PK.white, 44); pkDisc(g, 200, 200, 17, '#22262b', '#000', 2);
});
pkPanel('ai', 400, 400, 25, (g, S, mem) => {
  const r = pkEase(mem, 'r', S.roll, 0.05, S.t, true), p = pkEase(mem, 'p', S.pitch, 0.05, S.t);
  pkBox(g, 0, 0, 400, 400, '#050607'); pkDisc(g, 200, 200, 197, '#1a1d21', '#33383e', 3);
  pkAttitude(g, 0, 0, 400, 400, 200, 200, 4.6, p, r, { round: 158, keep: 118, line: 5, ladder: { min: 22, max: 19, w10: 50, w5: 28, w2: 0, px: 22, lw: 3.5 } });
  g.save(); g.lineWidth = 27; g.strokeStyle = '#0d0f12'; g.beginPath(); g.arc(200, 200, 171.5, 0, 2 * Math.PI); g.stroke(); g.restore();
  g.save(); g.translate(200, 200); for (const [a, L, w] of [[0, 25, 6], [10, 14, 4], [20, 14, 4], [30, 25, 5], [60, 25, 5], [90, 25, 5]]) for (const k of a ? [-1, 1] : [1]) gnTick(g, a * k, 158, 158 + L, w); g.rotate(-r * pkD); pkPoly(g, [0, -157, 13, -132, -13, -132], PK.orange, '#1b0d00', 1.5); g.restore();
  pkSymbol(g, 200, 200, 104, 'line', PK.orange);
}, { });
// Altimeter with three hands: hundreds (long), thousands (short, broad), ten thousands (a triangle at the rim). The hatched flag shows under 10,000 ft
pkPanel('altm', 400, 400, 15, (g, S, mem) => {
  const h = pkEase(mem, 'h', S.alt, 0.15, S.t);
  gnFace(g, mem, 'face', '', (q) => { for (let i = 0; i < 50; i++) gnTick(q, i * 7.2, 180, i % 5 ? 164 : 148, i % 5 ? 3 : 6); for (let i = 0; i < 10; i++) pkText(q, pkInt(i), ...gnAt(i * 36, 122), 42); pkText(q, 'ALT', -52, -34, 22); pkText(q, '100 FEET', 0, -66, 17); });
  g.save(); g.beginPath(); g.arc(200, 262, 24, 0, 2 * Math.PI); g.clip(); pkBox(g, 170, 236, 60, 52, '#0a0b0d'); if (h < 10000) { g.save(); g.translate(200, 262); g.rotate(-40 * pkD); for (let i = -3; i < 4; i++) pkBox(g, -40, i * 13, 80, 6.5, PK.white); g.restore(); } g.restore();
  pkBox(g, 232, 182, 88, 36, '#000', '#7a838d', 3); pkText(g, pkInt(S.qnh), 276, 200, 28); pkText(g, 'hPa', 276, 230, 15);
  g.save(); g.translate(200, 200); g.rotate(h / 100000 * 360 * pkD); pkPoly(g, [0, -152, 15, -180, -15, -180], PK.white, '#000', 1.5); pkBox(g, -2, -152, 4, 152, PK.white); g.restore();
  pkNeedle(g, 200, 200, h / 10000 * 360, 96, 15, PK.white, 26, 'arrow'); pkNeedle(g, 200, 200, h / 1000 * 360, 158, 12, PK.white, 46); pkDisc(g, 200, 200, 15, '#22262b', '#000', 2);
});
// The magnetic compass: the card floats with its figures on the far side of the glass, so they run the other way: larger headings stand at the LEFT of the
// lubber line. deg: how many show; it follows the turn a little late
function gnCompass(g, S, mem, x, y, w, h, deg, px) {
  const c = pkEase(mem, 'c', S.hdg, 0.7, S.t, true), k = w / deg, m = x + w / 2; g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); pkBox(g, x, y, w, h, '#0b0c0e');
  for (let a = Math.ceil((c - deg / 2 - 8) / 5) * 5; a <= c + deg / 2 + 8; a += 5) { const X = m - (a - c) * k, big = a % 10 === 0, q = ((a % 360) + 360) % 360; pkLine(g, X, y + h * 0.95, X, y + h * (big ? 0.6 : 0.74), PK.white, px * 0.09); if (a % 30 === 0) pkText(g, q % 90 ? pkInt(q / 10) : 'NESW'[q / 90], X, y + h * 0.3, px); }
  const G = g.createLinearGradient(x, 0, x + w, 0); G.addColorStop(0, 'rgba(0,0,0,0.75)'); G.addColorStop(0.2, 'rgba(0,0,0,0)'); G.addColorStop(0.8, 'rgba(0,0,0,0)'); G.addColorStop(1, 'rgba(0,0,0,0.75)'); pkBox(g, x, y, w, h, G); pkLine(g, m, y, m, y + h, PK.orange, px * 0.1); g.restore();
}
pkPanel('compass', 320, 140, 15, (g, S, mem) => gnCompass(g, S, mem, 0, 0, 320, 140, 74, 46));
pkPanel('compass_s', 220, 150, 15, (g, S, mem) => gnCompass(g, S, mem, 0, 0, 220, 150, 66, 40));
pkPanel('compass_d', 400, 400, 15, (g, S, mem) => { gnFace(g, mem, 'face', '', () => {}); gnCompass(g, S, mem, 36, 124, 328, 152, 74, 54); pkBox(g, 36, 124, 328, 152, null, '#7a838d', 4); });
// directional gyro: the card turns under a fixed aeroplane
pkPanel('hi', 400, 400, 15, (g, S, mem) => {
  gnFace(g, mem, 'face', '', () => {}); pkRose(g, 200, 200, 176, pkEase(mem, 'h', S.hdg, 0.12, S.t, true), { px: 38, small: 38, long: 27, short: 16, lw: 4 });
  for (const a of [0, 45, 90, 135, 180, 225, 270, 315]) { g.save(); g.translate(200, 200); g.rotate(a * pkD); pkPoly(g, [0, -176, -7, -192, 7, -192], a ? '#c9d0d6' : PK.orange); g.restore(); } pkOwn(g, 200, 204, 62, 0, PK.orange);
});
// clock: universal time large, local time and the time since the flight began below
pkPanel('clock', 320, 200, 4, (g, S) => {
  const T = S.time, f = (h) => `${pkPad(h, 2)}:${pkPad(T.m, 2)}`; pkBox(g, 6, 6, 308, 188, '#0c1210', '#39424a', 4); const c = '#ff5a3c';
  pkText(g, 'UTC', 24, 32, 20, PK.grey, 'l'); pkText(g, f(T.utc), 24, 78, 62, c, 'l'); pkText(g, pkPad(Math.floor(T.s), 2), 296, 86, 38, c, 'r'); pkText(g, 'LT', 24, 132, 20, PK.grey, 'l'); pkText(g, f(T.h), 24, 164, 34, c, 'l'); pkText(g, 'ET', 300, 132, 20, PK.grey, 'r'); pkText(g, gxDur(T.el), 300, 164, 34, c, 'r');
});

// ── Flap, trim and gear indicators ──
// The lamp of each flap detent [LT2 §7.8: UP green, the others white; while the flaps travel the lamps of both ends of the way are lit]. Returns the detents lit
function gnFlapLit(C) { const F = C.flaps; if (!C.flapMoving) { let k = 0; F.forEach((d, i) => { if (Math.abs(d.deg - C.flapDeg) < Math.abs(F[k].deg - C.flapDeg)) k = i; }); return [k]; } let i = 0; while (i < F.length - 2 && F[i + 1].deg <= C.flapDeg) i++; return [i, i + 1]; }
// 172: the pointer at the left of the scale stands at the flaps' own position, not the lever's
pkPanel('c172_flap', 112, 262, 15, (g, S) => {
  const F = S.cfg.flaps, top = F[F.length - 1].deg || 30, Y = (d) => 26 + d / top * 210; pkBox(g, 0, 0, 112, 262, '#121417');
  for (const d of F) { pkText(g, d.deg ? pkInt(d.deg) : 'UP', 82, Y(d.deg), 27); pkLine(g, 38, Y(d.deg), 56, Y(d.deg), PK.white, 4); } pkLine(g, 38, Y(0), 38, Y(top), '#5b6673', 2); const y = Y(S.cfg.flapDeg); pkPoly(g, [36, y, 8, y - 11, 8, y + 11], PK.white, '#000', 1.5);
}, { dim: true });
// elevator trim: nose down at the top, the take-off mark in the middle
pkPanel('c172_trim', 64, 262, 15, (g, S) => { pkBox(g, 0, 0, 64, 262, '#0b0c0e'); for (let i = -5; i <= 5; i++) pkLine(g, 10, 131 + i * 22, i % 5 ? 32 : 46, 131 + i * 22, PK.white, i % 5 ? 2.5 : 4); const y = 131 + S.trimN * 110; pkPoly(g, [36, y, 60, y - 9, 60, y + 9], PK.white, '#000', 1.5); });
pkPanel('da40_flap', 160, 225, 15, (g, S) => {
  const on = gnFlapLit(S.cfg); pkBox(g, 0, 0, 160, 225, '#23282c'); pkText(g, 'FLAPS', 80, 20, 26, '#d7dce0'); S.cfg.flaps.forEach((d, i) => { const y = 66 + i * 58; pkLamp(g, 30, y, 13, on.includes(i), i ? '#f6f8ff' : '#38ff6a'); pkText(g, d.name, 150, y, 26, '#d7dce0', 'r'); });
});
// DA42: three green lamps for legs down and locked, the red one for a gear that is neither up nor down and locked [LT2 §2.13 and §7.8]; beside them the flap lamps.
// The panel round them is the aircraft's own light grey
const GN_GREY = '#b4b8ba', GN_INK = '#1c2126';
function gnGearLamps(g, S, x, y, d, r, names) {
  const C = S.cfg, down = C.gearLocked && C.gearPos > 0.5, un = !C.gearLocked, L = [[0, -d * 0.82, 'NOSE'], [-d, d * 0.42, 'LEFT'], [d, d * 0.42, 'RIGHT']];
  for (const [a, b, n] of L) { pkLamp(g, x + a, y + b, r, down, '#25f05a'); if (names) pkText(g, n, x + a, y + b + r * 1.95, r * 0.85, GN_INK); } return un;
}
pkPanel('ga_flapgear', 778, 232, 15, (g, S) => {
  const C = S.cfg, un = gnGearLamps(g, S, 389, 103, 39, 16, false), on = gnFlapLit(C); pkText(g, 'LANDING GEAR', 156, 17, 25, GN_INK); pkAnn(g, 339, 2, 100, 30, 'UNSAFE', un, PK.red, 21); pkText(g, 'UP', 258, 76, 23, GN_INK); pkText(g, 'DOWN', 258, 193, 23, GN_INK);
  pkText(g, 'FLAPS', 622, 17, 25, GN_INK); C.flaps.forEach((d, i) => { const y = 66 + i * 64; pkLamp(g, 758, y, 11, on.includes(i), i ? '#ffffff' : '#25f05a'); pkText(g, d.name, 738, y, 23, GN_INK, 'r'); });
}, { bg: GN_GREY, dim: false });
pkPanel('da42_gear', 200, 150, 15, (g, S) => { const un = gnGearLamps(g, S, 128, 72, 34, 13, true); pkLamp(g, 34, 98, 13, un, PK.red); pkText(g, 'UNSAFE', 36, 124, 13, GN_INK); }, { bg: GN_GREY, dim: false });
pkPanel('da42_flap', 130, 170, 15, (g, S) => { const on = gnFlapLit(S.cfg); S.cfg.flaps.forEach((d, i) => { const y = 32 + i * 52; pkLamp(g, 32, y, 13, on.includes(i), i ? '#ffffff' : '#25f05a'); pkText(g, d.name, 60, y, 22, GN_INK, 'l'); }); }, { bg: GN_GREY, dim: false });

// ── The trainer's glass ──
// An own design for the fictional trainer, in the manner of today's military-style trainer cockpits: three upright screens, a small standby one, a lamp row
// and a radio strip; the same pictures stand in the rear cockpit. Mode line on top: thrust | roll | pitch | who flies; engaged green, armed white below it
const TX = { w: 640, h: 780 };
pkPanel('tr_pfd', TX.w, TX.h, 20, (g, S, mem) => {
  const cx = 320, cy = 252, ppd = 8.4, y0 = 88, H = 328, V = S.spd, N = S.nav, M = S.modes, ils = N.appr === 'ILS', src = ils ? PK.green : PK.magenta, sc = gxSpdCol(S);
  pkAttitude(g, 0, 56, 640, 390, cx, cy, ppd, S.pitch, S.roll, { keep: 160, ladder: { min: 15, max: 13, w10: 58, w5: 34, w2: 15, px: 22, lw: 3 } });
  pkBank(g, cx, cy, 158, S.roll, { slip: S.slip, size: 13, alert: 60, turn: 'pointer', ptr: PK.yellow, zero: 'full' }); pkSymbol(g, cx, cy, 74, 'wings', PK.yellow); if (S.fd.on) pkFD(g, cx, cy, ppd, S.fd.pitch - S.pitch, S.fd.roll - S.roll, { style: 'bars', len: 78, lw: 4.5 });
  pkTape(g, 10, y0, 96, H, S.ias, 4.1, { side: 'r', major: 20, minor: 10, px: 26, long: 18, short: 11, min: 0, max: 400, bands: gxBands(V, 10), bugs: V.bugs.map((b) => ({ ...b, col: PK.cyan })).concat({ k: 'REF', v: V.app, col: PK.green, out: 0 }), bugPx: 18, trend: { v: S.iasTrend, at: 4, w: 5 }, sel: { v: V.cmd, col: PK.magenta, size: 13 } });
  pkWindow(g, 4, cy, 86, 46, 'r', { lastW: 29, lastH: 80, tip: 13 }); pkRoll(g, 87, cy, Math.max(0, S.ias), { px: 39, cw: 26.5, h: 44, lastH: 76, n: 3, col: sc });
  pkTape(g, 498, y0, 92, H, S.alt, 0.52, { side: 'l', major: 100, minor: 20, px: 24, long: 14, short: 9, trend: { v: S.vs / 10, at: -5, w: 5 }, sel: { v: S.sel.alt, col: PK.cyan, size: 13 }, label: (v) => pkInt(v).replace('-', '−') });
  pkWindow(g, 500, cy, 92, 44, 'l', { lastW: 34, lastH: 76, tip: 11 }); pkRoll(g, 590, cy, S.alt, { px: 29, lastPx: 23, cw: 19.5, h: 42, lastH: 72, step: 20, n: 5 });
  pkVsi(g, 594, cy - 118, 44, 236, S.vs, { map: [[0, 0], [1000, 0.42], [2000, 0.68], [6000, 0.95]], marks: [1000, 2000, 6000], ticks: [500], px: 19, lx: 0.4, needle: true, pivot: 1.4, nw: 5, digits: (v) => pkInt(Math.round(Math.abs(v) / 50) * 50) });
  gxBox(g, 10, 58, 96, 28, pkInt(V.cmd), 24, PK.magenta, { line: null }); gxBox(g, 498, 58, 92, 28, pkInt(S.sel.alt), 23, PK.cyan, { line: null }); gxBox(g, 498, y0 + H + 2, 140, 30, `${pkInt(S.qnh)}HPA`, 23, PK.cyan, { line: null });
  gxBox(g, 10, y0 + H + 2, 96, 30, '', 0, 0, { line: null }); pkText(g, 'GS', 16, y0 + H + 17, 17, PK.white, 'l'); pkText(g, pkInt(S.gs), 100, y0 + H + 17, 24, PK.magenta, 'r');
  // radio height under the horizon, and the ILS scales
  if (S.ra !== null && S.ra < 1000) { const r = S.ra < 100 ? Math.round(S.ra / 5) * 5 : Math.round(S.ra / 10) * 10; pkText(g, `RA ${r}`, cx, cy + 146, 27, S.sel.min !== null && S.alt < S.sel.min ? PK.amber : PK.white, 'c', { out: 5 }); }
  if (N.gs !== null) { pkBox(g, 464, cy - 104, 26, 208, PK.tape); pkDev(g, 477, cy, 94, true, -N.gs, { col: src, max: 2.4, size: 12 }); } if (N.loc !== null) { pkBox(g, cx - 104, 420, 208, 26, PK.tape); pkDev(g, cx, 433, 94, false, -N.loc, { col: src, max: 2.4, size: 12 }); }
  // mode line
  pkBox(g, 0, 0, 640, 54, '#080b0f'); [[M.thr || 'MAN', ''], [M.lat, M.latArm], [M.vert, M.vertArm], [M.ap === 'AP' ? 'A/P' : M.ap, '']].forEach(([a, b], i) => { const x = 80 + i * 160; if (i) pkLine(g, i * 160, 6, i * 160, 48, '#4b5663', 2); pkText(g, a, x, b || i === 1 || i === 2 ? 17 : 27, 25, a === 'MAN' ? PK.white : i === 3 && M.ap !== 'AP' ? PK.cyan : PK.green); if (b) pkText(g, b, x, 41, 19, PK.white); });
  // compass
  const hy = 636, r = 132, hdg = pkEase(mem, 'h', S.hdg, 0.06, S.t, true); pkBox(g, 0, 448, 640, 332, '#05070a'); pkRose(g, cx, hy, r, hdg, { px: 25, small: 25, long: 15, short: 9, ring: true });
  pkBearing(g, cx, hy, r, hdg, N.vor.brg, { gap: 60 }); pkCourse(g, cx, hy, r, hdg, N.crs, N.loc, { col: src, w: 6 }); pkPoly(g, [cx, hy - r - 1, cx - 11, hy - r - 18, cx + 11, hy - r - 18], PK.yellow); pkOwn(g, cx, hy, 16);
  if (Math.abs(S.turn) > 0.15) pkArc(g, cx, hy, r + 8, 0, clamp(S.turn * 6, -30, 30), PK.magenta, 6); for (const a of [-18, 18]) { const s = Math.sin(a * pkD), c = -Math.cos(a * pkD); pkLine(g, cx + s * (r + 3), hy + c * (r + 3), cx + s * (r + 16), hy + c * (r + 16), PK.white, 3); }
  gxBox(g, cx - 40, hy - r - 48, 80, 30, `${pkHdg(S.hdg)}°`, 25, PK.white, { line: PK.white });
  const put = (k, v, x, y, col = PK.white) => { pkText(g, k, x, y, 16, PK.grey, 'l'); pkText(g, v, x, y + 24, 23, col, 'l'); };
  put(ils ? `ILS ${N.id}` : `RNP ${N.id}`, ils ? N.ident : 'GPS', 14, 474, src); put('FREQ', ils ? `${N.freq}0` : '---', 14, 530); put('DME', N.dme === null ? '--.-' : N.dme.toFixed(1), 14, 586); put('CRS', `${pkHdg(N.crs)}°`, 14, 642, src);
  put('α', `${S.alpha.toFixed(1)}°`, 14, 714, S.warn.includes('STALL') ? PK.red : PK.white); put('G', S.nz.toFixed(1), 110, 714);
  pkText(g, 'WIND', 626, 474, 16, PK.grey, 'r'); pkWind(g, 500, 494, 46, S.wind, { none: '' }); pkText(g, S.wind.ok ? `${gxWind(S)}/${pkInt(S.wind.kt)}` : '---°/--', 626, 498, 22, PK.white, 'r'); pkText(g, 'BKK', 626, 540, 16, PK.cyan, 'r'); pkText(g, `${N.vor.dme.toFixed(1)}NM`, 626, 564, 23, PK.white, 'r'); pkText(g, 'OAT', 626, 606, 16, PK.grey, 'r'); pkText(g, `${pkInt(S.oat)}°C`, 626, 630, 23, PK.white, 'r');
  pkText(g, 'TIME', 626, 714, 16, PK.grey, 'r'); pkText(g, `${pkPad(S.time.h, 2)}:${pkPad(S.time.m, 2)}:${pkPad(Math.floor(S.time.s), 2)}`, 626, 738, 23, PK.white, 'r');
  // the worst warning across the attitude, the others in the lamp row
  const w = S.warn.find((k) => GX_WARN[k] && GX_WARN[k][1] === PK.red) || S.warn.find((k) => GX_WARN[k]); if (w) { const [s, c] = GX_WARN[w], W = s.length * 23 + 30, on = c !== PK.red || S.t % 0.5 < 0.32; pkBox(g, cx - W / 2, 338, W, 40, on ? c : '#000', '#fff', 2); pkText(g, s, cx, 358, 32, c === PK.red ? '#fff' : '#000'); }
});
pkPanel('tr_nav', 640, 810, 10, (g, S, mem) => {
  const cx = 320, cy = 612, r = 436, N = S.nav, ils = N.appr === 'ILS', src = ils ? PK.green : PK.magenta, hdg = pkEase(mem, 'h', S.hdg, 0.08, S.t, true), up = S.map.psi + pkWrap(hdg - S.hdg), k = r / S.map.rng, R = (d) => `${+d.toFixed(2)}`;
  g.save(); g.beginPath(); g.rect(0, 92, 640, 604); g.clip(); pkMap(g, S, cx, cy, k, up, { rings: [S.map.rng / 4, S.map.rng / 2, S.map.rng * 0.75], ring: '#3f4a56', px: 24, vor: 14, minW: 8, own: false, clip: (q) => { q.arc(cx, cy, r, 0, 2 * Math.PI); } });
  pkRose(g, cx, cy, r, hdg, { half: 50, px: 28, small: 28, every: 10, out: true, letters: false, long: 18, short: 11, ring: true }); const T = pkWrap(S.trk - hdg) * pkD; pkLine(g, cx, cy - 30, cx + Math.sin(T) * r, cy - Math.cos(T) * r, PK.cyan, 2.5);
  for (const q of [0.25, 0.5, 0.75]) pkText(g, R(S.map.rng * q), cx - Math.sin(38 * pkD) * r * q, cy - Math.cos(38 * pkD) * r * q, 18, PK.grey, 'c', { out: 5 }); pkOwn(g, cx, cy, 25, 0, PK.yellow); g.restore();
  pkPoly(g, [cx, cy - r - 2, cx - 11, cy - r - 20, cx + 11, cy - r - 20], PK.yellow); gxBox(g, cx - 42, 92, 84, 34, `${pkHdg(S.hdg)}°`, 27, PK.white, { line: PK.white });
  pkBox(g, 0, 0, 640, 86, '#080b0f'); pkText(g, 'GS', 14, 22, 17, PK.grey, 'l'); pkText(g, pkInt(S.gs), 44, 22, 26, PK.magenta, 'l'); pkText(g, 'TAS', 118, 22, 17, PK.grey, 'l'); pkText(g, pkInt(S.tas), 162, 22, 26, PK.white, 'l');
  pkWind(g, 34, 60, 42, S.wind, { none: '' }); pkText(g, S.wind.ok ? `${gxWind(S)}/${pkInt(S.wind.kt)}` : '---°/--', 66, 60, 24, PK.white, 'l'); pkText(g, ils ? `ILS ${N.id}` : `RNP ${N.id}`, 626, 22, 25, src, 'r'); pkText(g, ils ? `${N.ident} ${N.freq}0` : 'GPS', 626, 60, 22, PK.white, 'r'); pkText(g, `RNG ${R(S.map.rng)}`, 320, 60, 22, PK.cyan);
  pkBox(g, 0, 700, 640, 110, '#080b0f'); const ete = S.gs > 20 ? N.dist / S.gs * 3600 : null;
  [['THR', `${N.dist.toFixed(1)}`], ['BRG', `${pkHdg(N.brg)}°`], ['ETE', ete === null || ete > 5999 ? '--:--' : gxDur(ete)], ['DME', N.dme === null ? '--.-' : N.dme.toFixed(1)], ['VOR', DVOR.ident], ['RAD', radialText(N.vor.radial)], ['DME', N.vor.dme.toFixed(1)], ['TRK', `${pkHdg(S.trk)}°`]].forEach(([a, b], i) => { const x = 14 + (i % 4) * 158, y = 726 + Math.floor(i / 4) * 52; pkText(g, a, x, y, 17, i > 3 && i < 7 ? PK.cyan : PK.grey, 'l'); pkText(g, b, x + 140, y, 25, PK.white, 'r'); });
});
pkPanel('tr_eng', TX.w, TX.h, 10, (g, S) => {
  const e = S.eng[0], G = Object.fromEntries(S.gauges.map((q) => [q.k, q])), put = (k, x, y, r, major, nums) => { const q = G[k]; pkArcGauge(g, x, y, r, -130, 100, q, e[k], { w: r * 0.13, major, nums, npx: r * 0.17, digits: null }); gxBox(g, x + r * 0.08, y + r * 0.2, r * 1.0, r * 0.42, q.dp ? e[k].toFixed(q.dp) : pkInt(k === 'np' ? Math.round(e[k] / 10) * 10 : e[k]), r * 0.31, gxCol(q, e[k])); pkText(g, q.unit ? `${q.label} ${q.unit}` : q.label, x + r * 0.55, y + r * 0.86, r * 0.21, PK.cyan); };
  put('trq', 160, 138, 116, 20, pkInt); put('itt', 480, 138, 116, 100, (v) => (v % 200 ? '' : pkInt(v / 100))); put('ng', 160, 366, 92, 20, pkInt); put('np', 480, 366, 92, 500, (v) => (v % 1000 ? '' : pkInt(v / 1000)));
  pkLine(g, 14, 470, 626, 470, '#39424d', 2); const U = S.fuel, row = (q, v, x, y, t) => { pkText(g, `${q.label} ${q.unit}`, x, y, 18, PK.cyan, 'l'); pkText(g, t, x + 280, y, 25, gxCol(q, v), 'r'); pkBarGauge(g, x, y + 32, 280, q, v, { t: 9, size: 10 }); };
  row(G.oilp, e.oilp, 20, 494, pkInt(e.oilp)); row(G.oilt, e.oilt, 340, 494, pkInt(e.oilt)); row(G.ff, e.ff, 20, 562, pkInt(e.ff)); const fq = { label: 'FUEL', unit: 'KG', lo: 0, hi: U.cap, bands: [[0, 25, 'r'], [25, 50, 'y'], [50, U.cap, 'g']] }; pkText(g, 'FUEL KG', 340, 562, 18, PK.cyan, 'l'); pkText(g, pkInt(U.total), 620, 562, 25, PK.white, 'r'); pkBarGauge(g, 340, 594, 280, fq, [U.l, U.r], { t: 9, size: 10 });
  // configuration: the legs, the flaps on their arc, the trim
  pkLine(g, 14, 632, 626, 632, '#39424d', 2); const C = S.cfg, down = C.gearLocked && C.gearPos > 0.5, up = C.gearLocked && C.gearPos < 0.5; pkText(g, 'GEAR', 110, 652, 18, PK.cyan);
  for (const [x, y] of [[110, 688], [58, 738], [162, 738]]) { pkBox(g, x - 24, y - 20, 48, 40, down ? '#0c7a26' : up ? '#0b0d10' : '#a80f08', down ? PK.green : up ? '#4b5663' : PK.red, 3); pkText(g, down ? 'DN' : up ? 'UP' : '', x, y, 22, up ? PK.grey : '#fff'); if (!down && !up) for (let i = -1; i < 2; i++) pkLine(g, x + i * 14 - 6, y + 14, x + i * 14 + 6, y - 14, '#fff', 3); }
  const top = C.flaps[C.flaps.length - 1].deg || 40, fx = 258, fy = 676, A = (d) => 90 + 56 * d / top, gp = (d, r) => [fx + Math.sin(A(d) * pkD) * r, fy - Math.cos(A(d) * pkD) * r]; pkText(g, 'FLAPS', 330, 652, 18, PK.cyan); pkArc(g, fx, fy, 84, 90, 146, PK.white, 3);
  for (const d of C.flaps) { pkLine(g, ...gp(d.deg, 78), ...gp(d.deg, 94), PK.white, 3); pkText(g, d.name, ...gp(d.deg, 114), 17, PK.white); } const mv = C.flapMoving ? PK.cyan : PK.green, t = gp(C.flapDeg, 74); pkLine(g, fx, fy, t[0], t[1], mv, 9); pkDisc(g, fx, fy, 6, mv);
  pkText(g, 'TRIM', 540, 652, 18, PK.cyan); pkLine(g, 512, 676, 512, 764, PK.white, 3); for (const y of [676, 698, 720, 742, 764]) pkLine(g, 502, y, 512, y, PK.white, 3); const ty = 720 + S.trimN * 44; pkPoly(g, [516, ty, 534, ty - 10, 534, ty + 10], PK.green); pkText(g, `${Math.abs(S.trim).toFixed(1)}°`, 624, 712, 24, PK.white, 'r'); pkText(g, S.trim > 0.05 ? 'NU' : S.trim < -0.05 ? 'ND' : '', 624, 742, 20, PK.white, 'r');
});
pkPanel('tr_stby', 256, 256, 20, (g, S) => {
  pkAttitude(g, 0, 0, 256, 256, 128, 118, 4.4, S.pitch, S.roll, { keep: 84, ladder: { min: 13, max: 12, w10: 30, w5: 18, w2: 0, px: 14, lw: 2 } }); pkBank(g, 128, 118, 82, S.roll, { slip: S.slip, size: 8, turn: 'pointer', ptr: PK.yellow, zero: 'full' }); pkSymbol(g, 128, 118, 40, 'wings', PK.yellow);
  pkBox(g, 0, 98, 62, 40, '#000', PK.white, 2); pkText(g, S.ias < 20 ? '--' : pkInt(S.ias), 31, 118, 29, gxSpdCol(S)); pkBox(g, 184, 98, 72, 40, '#000', PK.white, 2); pkText(g, pkInt(Math.round(S.alt / 10) * 10).replace('-', '−'), 220, 118, 25, PK.white, 'c', { w: 66 });
  pkBox(g, 0, 220, 256, 36, '#000'); pkText(g, `${pkHdg(S.hdg)}°`, 8, 239, 24, PK.white, 'l'); pkText(g, `${pkInt(S.qnh)}hPa`, 250, 239, 20, PK.cyan, 'r');
});
// Six captions, red ones first: what the aircraft warns of and this simulator knows. An unlit window keeps its caption readable
pkPanel('tr_ann', 770, 100, 8, (g, S) => {
  const has = (...k) => k.some((q) => S.warn.includes(q)), blink = S.t % 0.5 < 0.32; [['STALL', has('STALL') && blink, PK.red], ['GEAR', has('GEAR') && blink, PK.red], ['OVSPD', has('VNE', 'VMO') && blink, PK.red], ['FLAP', has('VFE'), PK.amber], ['SINK', has('SINK'), PK.amber], ['G/S', has('GS'), PK.amber]].forEach(([s, on, c], i) => pkAnn(g, 6 + i * 127, 8, 121, 84, s, on, c, 34));
});
// the radio strip: tower and the localizer (or the DVOR where there is none)
pkPanel('tr_lcd', 536, 100, 2, (g, S) => { const c = '#42f59b'; pkBox(g, 0, 0, 536, 100, '#04140d', '#1c2b24', 4); pkText(g, 'COM', 22, 24, 16, '#1f8f5b', 'l'); pkText(g, gxHz(gxF.twr), 22, 62, 46, c, 'l'); pkText(g, S.nav.freq ? S.nav.ident : DVOR.ident, 290, 24, 16, '#1f8f5b', 'l'); pkText(g, `${S.nav.freq || DVOR.freq}0`, 290, 62, 46, c, 'l'); });
