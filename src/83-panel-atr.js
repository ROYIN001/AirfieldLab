// ── Screens of the ATR 72-600 ──
// Five upright displays (flight, navigation, engines and warnings, systems, flight), the standby instrument, the display of the
// flight management keyboard and the lit faces of the panel, drawn with 81-panel-kit.js from panelState. All artwork is ours; no
// maker's name. Sources, for what stands where and in which colour (no picture and no text is taken from them):
//  - colours: our own estimate (ค่าประมาณ) from public photographs, inside FAA AC 25-11B (Electronic Flight Displays, faa.gov): green what works by itself,
//    cyan what the crew sets and modes that are armed, magenta what the flight management gives, yellow the aircraft's own references, amber malfunction, red at
//    once, white what stands still, light blue the panels on the glass. The type has a colour code of its own (EASA's evaluation of the ATR 42/72-600 names it as a
//    lesson, "Description of the Colour Code", app. 2: easa.europa.eu, 20130823 OEB ATR-600 Rev 3), but no public page found gives it
//  - engine limits and the marks of the torque dial: docs/research/03-airliners/01-atr72-600.md, 3.1.8.2 [R3][R15]; hydraulics: 3.1.8.4 [R16]
//    (blue 3,000 psi: flaps, steering; green: gear, brakes); no autothrottle and no autoland: 09-afcs-autoland.md, 3.9.7 [O33]
//  - the place of each item on the glass, the size of the scales and the marks of the flap and trim gauges are estimates (ค่าประมาณ) from public photographs
// The aeroplane flown here has two things the real one lacks: a throttle that holds the speed and an automatic landing. Whatever
// they do carries a boxed SIM in the mode row and a line on the engine display, so nobody takes it for the type's own.
{
  const W = 768, H = 1026, AC_REF = '#ffd400', VCP = '#7fb8ff', GRID = '#5b6673', FACE = '#6d7987', EDGE = '#45505c', KEY = '#14181c', INK = '#11161a';
  // the shape of the glass on the model: 0.152 m wide, 0.203 m high
  const txt = (g, s, x, y, px, col = PK.white, al = 'c', o) => pkText(g, s, x, y, px, col, al, o);
  const simTag = (g, x, y) => { pkBox(g, x - 24, y - 11, 48, 21, null, PK.white, 1.5); txt(g, 'SIM', x, y, 17); };   // done by this simulator, not by the type
  const over = (S) => S.warn.some((w) => w === 'VMO' || w === 'VFE' || w === 'VLE' || w === 'VLO');
  const engine = (S, e) => S.eng[e] || S.eng[0], gauge = (S, k) => S.gauges.find((q) => q.k === k);
  const wind = (S) => (S.wind.kt < 0.5 ? '000/00' : `${pkHdg(S.wind.dirM)}/${pkPad(S.wind.kt, 2)}`);
  // the speed not to pass now: of the flaps, of the gear while it is out or moving, of the airframe
  const topSpeed = (S) => Math.min(S.spd.vfe ?? Infinity, S.cfg.gearUp ? Infinity : S.spd.vle ?? Infinity, S.spd.vmo ?? Infinity);

  // ── The mode row ── what flies, in the type's words: speed, lateral and vertical, above what is armed. GA in both columns while the pilot goes around
  // (that it also stands in the lateral one is ค่าประมาณ: no public source found)
  const LAT = { LOC: 'LOC', LNAV: 'LNAV', NAV: 'LNAV', HDG: 'HDG HOLD', ROLLOUT: 'ROLLOUT', GA: 'GA' }, VERT = { 'G/S': 'GS', VPATH: 'VNAV', VNAV: 'VNAV', 'V/S': 'VS', FLARE: 'FLARE', GA: 'GA' }, OURS = new Set(['SPD', 'RETARD', 'FLARE', 'ROLLOUT', 'ASSIST']);
  function fma(g, S, x, y, w) {
    const M = S.modes, c = w / 3, cell = (i, s, row, col) => { if (!s) return; const X = x + c * (i + 0.5), Y = y + (row ? 60 : 25), own = OURS.has(s), long = own && s.length > 4; txt(g, s, own ? X - 25 : X, Y, long ? 20 : 25, col, 'c', { w: own ? 92 : 142 }); if (own) simTag(g, X + (long ? 49 : 32), Y); };
    pkBox(g, x, y, w, 80, null, PK.white, 2); for (const i of [1, 2]) pkLine(g, x + c * i, y, x + c * i, y + 80, PK.white, 2);
    cell(0, M.thr, 0, PK.green); cell(1, LAT[M.lat], 0, PK.green); cell(2, VERT[M.vert], 0, PK.green); cell(1, LAT[M.latArm], 1, PK.cyan); cell(2, VERT[M.vertArm], 1, PK.cyan);
    // who flies: the autopilot with the yaw damper, or the pilot after the director
    const Y = y + 98; if (M.ap === 'AP') { txt(g, 'AP', x + w / 2 - 34, Y, 24, PK.green); txt(g, 'YD', x + w / 2 + 34, Y, 24, PK.green); } else if (M.ap === 'ASSIST') { txt(g, 'ASSIST', x + w / 2 - 34, Y, 24, PK.green); simTag(g, x + w / 2 + 44, Y); }
    if (S.fd.on) txt(g, 'FD', x + 24, Y, 22, PK.green);
  }

  // ── Flight display ──
  const AX = 168, AY = 126, AW = 432, AH = 474, CX = AX + AW / 2, CY = AY + AH / 2, PPD = 10.4, RX = 384, RY = 842, RR = 150;
  pkPanel('t_pfd', W, H, 20, (g, S, mem) => {
    const V = S.spd, N = S.nav, ils = N.appr === 'ILS', src = ils ? PK.green : PK.magenta, t = S.t, stall = S.warn.includes('STALL');
    pkAttitude(g, AX, AY, AW, AH, CX, CY, PPD, S.pitch, S.roll, { keep: 190, sky: ['#1a5fc4', '#2f80dd'], ground: ['#8a5424', '#6b3d16'], ladder: { min: 17, max: 13, w10: 58, w5: 36, w2: 18, px: 22, lw: 2.5 } });
    g.save(); g.beginPath(); g.rect(AX, AY, AW, AH); g.clip();
    pkBank(g, CX, CY + 20, 198, S.roll, { turn: 'pointer', slip: S.slip, size: 15, alert: 45, ticks: [10, 20, 30, 60], ptr: AC_REF });
    if (S.fd.on) pkFD(g, CX, CY, PPD, S.fd.pitch - S.pitch, S.fd.roll - S.roll, { style: 'bars', len: 92, k: 5, lw: 5 });
    pkSymbol(g, CX, CY, 74, 'wings', AC_REF);
    // the beam: LOC along the foot, glide path at the right edge; the pointer shows where the beam is
    if (N.loc !== null || ils) {
      pkBox(g, CX - 128, AY + AH - 34, 256, 30, 'rgba(0,0,0,0.45)'); pkBox(g, AX + AW - 32, CY - 118, 28, 236, 'rgba(0,0,0,0.45)');
      pkDev(g, CX, AY + AH - 19, 112, false, N.loc === null ? null : -N.loc, { col: src, size: 12, dot: 5 }); pkDev(g, AX + AW - 18, CY, 102, true, N.gs === null ? null : -N.gs, { col: src, size: 12, dot: 5 });
      if (N.loc === null) txt(g, 'LOC', CX, AY + AH - 48, 20, PK.red); if (N.gs === null && ils && !(S.ra < 50)) txt(g, 'GS', AX + AW - 20, CY - 132, 20, PK.red);
    }
    if (S.ra !== null) { const r = S.ra < 10 ? Math.round(S.ra) : S.ra < 100 ? Math.round(S.ra / 2) * 2 : Math.round(S.ra / 10) * 10; txt(g, pkInt(r), CX, AY + AH - 62, 32, S.ra < 200 ? PK.amber : PK.green, 'c', { out: 5 }); }
    if (stall && Math.floor(t * 3) % 2 === 0) txt(g, 'STALL', CX, CY - 92, 40, PK.red, 'c', { out: 6 }); else { const w = S.warn.includes('SINK') ? 'SINK RATE' : S.warn.includes('GS') ? 'GLIDESLOPE' : S.warn.includes('BANK') ? 'BANK ANGLE' : ''; if (w) txt(g, w, CX, CY - 92, 30, PK.amber, 'c', { out: 6 }); }
    g.restore();

    // speed: stall band and the limit in force; flags: the manoeuvring speeds of flaps 0 and 15 (1.23 VSR), the reference speed; the bug is the speed held
    const lim = topSpeed(S), cy = CY, sc = stall || over(S) ? PK.red : PK.white, hb = [...V.bugs.map((b) => ({ k: `HB${b.k}`, v: b.v, col: PK.white })), { k: 'REF', v: V.ref, col: PK.green }];
    pkTape(g, 14, AY, 138, AH, S.ias, 5.4, { side: 'r', major: 10, minor: 10, label: (u) => (u % 20 ? null : pkInt(u)), px: 28, long: 16, min: 30, max: 340, bg: '#26303c',
      bands: [{ a: 0, b: V.vs, col: PK.red, w: 13 }, { a: V.vs, b: V.vsw, col: PK.red, under: '#fff', hatch: true, w: 13 }, ...(lim < Infinity ? [{ a: lim, b: 999, col: PK.red, under: '#000', hatch: true, w: 13 }] : [])],
      trend: { v: S.iasTrend / 6 * 10, at: 26, w: 4, col: AC_REF, head: true } });   // the speed in 10 s, as on the other airliners here (ค่าประมาณ: no public page of the type found)
    // the flags stand over the edge of the picture beside the tape
    for (const b of hb) { const y = cy - (b.v - S.ias) * 5.4; if (y < AY + 14 || y > AY + AH - 14) continue; pkLine(g, 140, y, 158, y, b.col, 4); txt(g, b.k, 170, y, 19, b.col, 'l', { out: 5 }); }
    { const y = clamp(cy - (V.cmd - S.ias) * 5.4, AY, AY + AH); pkPoly(g, [152, y, 166, y - 13, 166, y + 13], S.modes.at ? PK.magenta : PK.cyan, '#000', 1.5); }
    pkPoly(g, [8, cy - 34, 118, cy - 34, 118, cy - 12, 134, cy, 118, cy + 12, 118, cy + 34, 8, cy + 34], '#000', AC_REF, 3); pkRoll(g, 110, cy, Math.max(S.ias, 0), { px: 40, cw: 28, h: 60, n: 3, col: sc });
    txt(g, pkInt(V.cmd), 82, 104, 34, S.modes.at ? PK.magenta : PK.cyan); txt(g, 'KT', 134, 107, 17, PK.grey);

    // altitude and vertical speed
    const am = S.sel.min, low = am !== null && S.alt <= am && !(S.ra < 1);
    pkTape(g, 612, AY, 104, AH, S.alt, 0.62, { side: 'l', major: 100, minor: 100, label: (u) => pkInt(u), px: 23, long: 12, max: 30000, bg: '#26303c', bands: am === null ? [] : [{ a: am - 4, b: am + 4, col: PK.cyan, w: 70, at: 0 }] });
    { const y = clamp(cy - (S.sel.alt - S.alt) * 0.62, AY, AY + AH); g.save(); g.beginPath(); g.rect(600, AY, 40, AH); g.clip(); pkPoly(g, [612, y - 20, 602, y - 20, 602, y + 20, 612, y + 20, 612, y + 8, 606, y, 612, y - 8], PK.cyan); g.restore(); }
    const vy = (v) => cy - Math.sign(v) * table1([0, 500, 1000, 2000, 3000], [0, 62, 112, 166, 194], Math.min(Math.abs(v), 3000));
    pkStill(g, mem, 'vsi', 716, AY, 52, AH, (q) => { q.translate(-716, -AY); pkBox(q, 716, AY, 52, AH, '#141b24'); for (const v of [500, 1000, 2000, 3000]) for (const s of [-1, 1]) { pkLine(q, 716, vy(v * s), 726, vy(v * s), PK.white, 2.5); if (v >= 1000) txt(q, pkInt(v / 1000), 736, vy(v * s), 19); } });
    pkPoly(g, [622, cy - 30, 760, cy - 30, 760, cy + 30, 622, cy + 30, 622, cy + 11, 608, cy, 622, cy - 11], '#000', AC_REF, 3); pkRoll(g, 754, cy, S.alt, { px: 34, cw: 24, h: 52, n: 5, step: 20, lastPx: 29, col: low ? PK.amber : PK.white });
    txt(g, pkInt(S.sel.alt), 690, 104, 34, PK.cyan); txt(g, 'FT', 754, 107, 17, PK.grey);
    if (Math.abs(vy(S.vs) - cy) > 32) { const y = vy(S.vs), c = S.warn.includes('SINK') ? PK.amber : PK.green; pkLine(g, 751, cy + Math.sign(y - cy) * 31, 751, y, c, 6); pkPoly(g, [751, y, 743, y - Math.sign(y - cy) * 14, 759, y - Math.sign(y - cy) * 14], c); }
    if (Math.abs(S.vs) >= 100) txt(g, `${S.vs > 0 ? '+' : '−'}${pkInt(Math.round(Math.abs(S.vs) / 50) * 50)}`, 766, S.vs > 0 ? AY + 16 : AY + AH - 14, 21, PK.green, 'r');
    fma(g, S, 158, 8, 452);

    // ── compass ──
    txt(g, pkInt(S.qnh), 660, 622, 28, PK.cyan); txt(g, 'HPA', 716, 624, 18, PK.cyan); if (am !== null) { txt(g, 'MIN', 640, 654, 18, PK.cyan); txt(g, pkInt(am), 716, 653, 25, low && Math.floor(t * 2) % 2 ? PK.amber : PK.cyan, 'r'); }
    pkRose(g, RX, RY, RR, S.hdg, { ring: true, px: 25, small: 18, long: 15, short: 9 });
    pkBearing(g, RX, RY, RR - 44, S.hdg, N.vor.brg, { col: PK.green, double: true, gap: 72 });
    pkCourse(g, RX, RY, RR - 6, S.hdg, N.crs, N.loc, { col: src, w: 6, dot: 36, max: 2 });
    { const d = pkWrap(S.trk - S.hdg) * pkD; pkDisc(g, RX + Math.sin(d) * (RR - 6), RY - Math.cos(d) * (RR - 6), 6, null, PK.green, 3); }   // where it goes over the ground
    pkOwn(g, RX, RY, 26, 0, AC_REF); pkPoly(g, [RX, RY - RR + 4, RX - 11, RY - RR - 16, RX + 11, RY - RR - 16], AC_REF, '#000', 1.5);
    pkBox(g, RX - 48, RY - RR - 62, 96, 42, '#000', AC_REF, 3); txt(g, pkHdg(S.hdg), RX, RY - RR - 40, 34);
    // left: the aid flown, and how far; right: the wind; at the foot the station of the double needle
    txt(g, ils ? 'ILS' : 'RNP', 18, 640, 26, src, 'l'); txt(g, N.id, 82, 640, 26, src, 'l'); txt(g, `CRS ${pkHdg(N.crs)}°`, 18, 674, 23, src, 'l'); if (ils) { txt(g, `${N.ident} ${N.freq}`, 18, 706, 20, src, 'l'); if (N.dme !== null) txt(g, `DME ${N.dme.toFixed(1)}`, 18, 738, 23, src, 'l'); } else txt(g, `${N.dist.toFixed(1)} NM`, 18, 708, 23, src, 'l');
    txt(g, 'GS', 18, 938, 20, PK.white, 'l'); txt(g, pkInt(S.gs), 116, 938, 25, PK.green, 'r'); txt(g, 'TAS', 18, 970, 20, PK.white, 'l'); txt(g, pkInt(S.tas), 116, 970, 25, PK.green, 'r');
    if (S.wind.ok) { pkWind(g, 694, 740, 48, S.wind, { col: PK.green }); txt(g, wind(S), 754, 786, 23, PK.green, 'r'); }
    txt(g, 'VOR2', 754, 938, 22, PK.green, 'r'); txt(g, `${DVOR.ident} ${N.vor.dme.toFixed(1)}`, 754, 970, 23, PK.green, 'r');
  });

  // ── Navigation display ── heading up, the aircraft at the foot of the arc; under it the page of the radios (light blue: panels on the glass)
  const NX = 384, NY = 668, NR = 508;
  const arcPath = (g) => { g.beginPath(); g.moveTo(0, NY + 60); g.lineTo(0, NY - 330); g.arc(NX, NY, NR, -Math.PI / 2 - 52 * pkD, -Math.PI / 2 + 52 * pkD); g.lineTo(W, NY + 60); g.closePath(); };
  const fHz = (f) => f.toFixed(3);
  pkPanel('t_nd', W, H, 8, (g, S, mem) => {
    const N = S.nav, ils = N.appr === 'ILS', src = ils ? PK.green : PK.magenta, rng = S.map.rng, k = NR / rng;
    g.save(); arcPath(g); g.clip();
    for (const q of [0.25, 0.5, 0.75]) { g.save(); if (g.setLineDash) g.setLineDash([10, 10]); pkArc(g, NX, NY, NR * q, -80, 80, GRID, 2); g.restore(); }
    g.restore();
    pkMap(g, S, NX, NY, k, S.map.psi, { clip: arcPath, rings: [], own: false, labels: true, px: 23, course: src, vor: 13, vorCol: PK.cyan, path: PK.magenta });
    { const q = 0.5, s = rng * q; txt(g, s % 1 ? s.toFixed(1) : pkInt(s), NX - Math.sin(60 * pkD) * NR * q, NY - Math.cos(60 * pkD) * NR * q, 22, PK.cyan, 'c', { out: 6 }); }
    pkRose(g, NX, NY, NR, S.hdg, { ring: true, half: 50, out: true, px: 30, small: 21, long: 18, short: 10 }); txt(g, pkInt(rng), 40, NY - 300, 22, PK.cyan, 'l', { out: 6 });
    { const d = pkWrap(S.trk - S.hdg); if (Math.abs(d) < 48) { g.save(); g.translate(NX, NY); g.rotate(d * pkD); if (g.setLineDash) g.setLineDash([16, 14]); pkLine(g, 0, -60, 0, -NR + 14, PK.white, 1.5); g.restore(); pkDisc(g, NX + Math.sin(d * pkD) * (NR - 9), NY - Math.cos(d * pkD) * (NR - 9), 7, null, PK.green, 3); } }
    { const d = pkWrap(N.crs - S.hdg); if (Math.abs(d) < 50) { g.save(); g.translate(NX, NY); g.rotate(d * pkD); pkPoly(g, [0, -NR, 9, -NR - 15, -9, -NR - 15], src); g.restore(); } }
    pkOwn(g, NX, NY, 34, 0, AC_REF);
    pkBox(g, NX - 54, 92, 108, 44, '#000', AC_REF, 3); txt(g, pkHdg(S.hdg), NX, 114, 36); txt(g, 'HDG', NX - 30, 78, 20, PK.green); txt(g, 'MAG', NX + 30, 78, 20, PK.green);   // over the box, where no figure of the rose comes
    pkPoly(g, [NX, NY - NR + 2, NX - 11, NY - NR - 18, NX + 11, NY - NR - 18], AC_REF, '#000', 1.5);
    // speeds and wind at the left, the runway flown to at the right
    txt(g, 'GS', 14, 26, 22, PK.white, 'l'); txt(g, pkInt(S.gs), 110, 25, 28, PK.green, 'r'); txt(g, 'TAS', 130, 26, 22, PK.white, 'l'); txt(g, pkInt(S.tas), 240, 25, 28, PK.green, 'r');
    if (S.wind.ok) { txt(g, wind(S), 14, 62, 25, PK.green, 'l'); pkWind(g, 164, 64, 42, S.wind, { col: PK.green }); }
    txt(g, `RW${N.id}`, 754, 26, 30, src, 'r'); txt(g, `${pkHdg(N.brg)}°  ${N.dist.toFixed(1)} NM`, 754, 62, 25, PK.green, 'r'); if (S.gs > 40) { const s = N.dist / S.gs * 3600; txt(g, `${pkInt(Math.floor(s / 60))}:${pkPad(Math.floor(s % 60), 2)}`, 754, 96, 25, PK.green, 'r'); }
    // Tower and arrival ATIS on the two VHF sets, the approach aid and the DVOR on the two NAV sets (AIP Thailand AD 2.18, AD 2.19)
    pkStill(g, mem, 'vcp', 0, 768, W, H - 768, (q) => {
      pkLine(q, 0, 2, W, 2, VCP, 3); const f = CIRCUIT_AIP.freq, row = (x, y, a, b, c, col) => { pkBox(q, x, y, 366, 62, '#0c1420', VCP, 2); txt(q, a, x + 12, y + 20, 18, VCP, 'l'); txt(q, c, x + 12, y + 45, 19, PK.white, 'l'); txt(q, b, x + 352, y + 32, 38, col, 'r'); };
      row(12, 18, 'VHF1', fHz(f.twr), 'TOWER', PK.green); row(390, 18, 'VHF2', fHz(f.atisArr), 'ATIS', PK.green);
      row(12, 92, 'NAV1', ils ? `${N.freq}0` : (+DVOR.freq).toFixed(2), ils ? N.ident : DVOR.ident, PK.green); row(390, 92, 'NAV2', (+DVOR.freq).toFixed(2), DVOR.ident, PK.green);
    }, `${N.id}`);
    txt(g, 'UTC', 18, 968, 22, VCP, 'l'); txt(g, `${pkPad(S.time.utc, 2)}:${pkPad(S.time.m, 2)}:${pkPad(Math.floor(S.time.s), 2)}`, 74, 967, 31, PK.green, 'l'); txt(g, 'ET', 292, 968, 22, VCP, 'l'); txt(g, `${pkPad(Math.floor(S.time.el / 60), 2)}:${pkPad(Math.floor(S.time.el % 60), 2)}`, 332, 967, 31, PK.green, 'l');
    txt(g, `VOR2 ${DVOR.ident}`, 540, 953, 22, PK.green, 'l'); txt(g, `R${pkHdg(N.vor.radial)}  ${N.vor.dme.toFixed(1)} NM`, 540, 983, 24, PK.green, 'l');
  });

  // ── Engine and warning display ── the engines side by side, the captions between them; then fuel, flaps and trims, what is wrong and what is on
  const DIAL = [['trq', 'TQ', '%', 1], ['np', 'NP', '%', 1], ['itt', 'ITT', '°C', 0], ['ng', 'NH', '%', 1]], DX = [146, 622], DY = (i) => 92 + i * 146, A0 = -135, A1 = 105, DR = 72;
  const AT = (G, v) => (A0 + (A1 - A0) * pkPos(v, G.lo, G.hi)) * pkD;
  function ewdStill(g, S) {
    DIAL.forEach(([k, name, unit], i) => {
      const G = gauge(S, k), y = DY(i); if (!G) return; txt(g, name, 384, y - 14, 30, PK.white); txt(g, unit, 384, y + 18, 20, VCP);
      for (const x of DX) {
        pkArc(g, x, y, DR, A0, A1, PK.white, 2); for (const [a, b, c] of G.bands) pkArc(g, x, y, DR - 5, AT(G, a) / pkD, AT(G, b) / pkD, PK_BAND[c], 9);
        const mark = (v, r0, r1, col, lw) => { const a = AT(G, v), s = Math.sin(a), c = -Math.cos(a); pkLine(g, x + s * r0, y + c * r0, x + s * r1, y + c * r1, col, lw); };
        for (let v = G.lo, st = (G.hi - G.lo) / (k === 'itt' ? 10 : 6); v <= G.hi + 1e-6; v += st) mark(v, DR - 14, DR, PK.white, 2);
        // the torque dial: amber above the red mark of 100 %, a dashed red radial at 106.3 %, a red dot at 120 % (20 s)
        if (k === 'trq') { pkArc(g, x, y, DR - 5, AT(G, 100) / pkD, AT(G, 106.3) / pkD, PK.amber, 9); mark(100, DR - 14, DR + 8, PK.red, 4); g.save(); if (g.setLineDash) g.setLineDash([5, 4]); mark(106.3, DR - 24, DR + 8, PK.red, 3); g.restore(); const a = AT(G, 120); pkDisc(g, x + Math.sin(a) * (DR + 8), y - Math.cos(a) * (DR + 8), 5, PK.red); }
        pkBox(g, x - 14, y + 26, 112, 40, '#000', GRID, 2);
      }
      if (i) pkLine(g, 250, y - 74, 518, y - 74, '#26303c', 2);
    });
    [['FF', 'KG/H'], ['FU', 'KG'], ['FQ', 'KG']].forEach(([a, b], i) => { txt(g, a, 366, 632 + i * 33, 25, PK.white, 'r'); txt(g, b, 380, 633 + i * 33, 18, VCP, 'l'); });
    for (const y of [722, 886]) pkLine(g, 0, y, W, y, PK.grey, 2); pkLine(g, 330, 730, 330, 878, '#39424d', 2); pkLine(g, 452, 894, 452, 1020, PK.grey, 2);
    // flaps: the way of the trailing edge, and the detents of the lever
    txt(g, 'FLAPS', 20, 748, 24, PK.white, 'l'); for (const d of [0, 15, 30]) { const a = flA(d), p = Math.sin(a), q = -Math.cos(a); pkLine(g, FX + p * 96, FY + q * 96, FX + p * 110, FY + q * 110, PK.white, 3); txt(g, pkInt(d), FX + p * 132, FY + q * 128, 21, PK.white); }
    pkArc(g, FX, FY, 103, flA(0) / pkD, flA(30) / pkD, PK.white, 2); pkPoly(g, [FX - 62, FY - 2, FX - 32, FY - 11, FX, FY - 8, FX, FY + 8, FX - 48, FY + 6], '#39424d', PK.grey, 2);
    // trims: this simulator has one, of the elevator; the green band is where a take-off is trimmed (ค่าประมาณ)
    txt(g, 'TRIM', 350, 748, 24, PK.white, 'l'); for (const [n, x] of [['ROLL', 420], ['YAW', 560]]) { txt(g, n, x, 780, 19, PK.white); pkLine(g, x - 52, 818, x + 52, 818, PK.white, 2); for (const t of [-52, -26, 0, 26, 52]) pkLine(g, x + t, t ? 810 : 804, x + t, 818, PK.white, t ? 2 : 3); txt(g, 'L', x - 52, 846, 19); txt(g, 'R', x + 52, 846, 19); }
    txt(g, 'PITCH', 694, 748, 19, PK.white); pkLine(g, 668, trY(-8), 668, trY(8), PK.white, 2); for (let d = -8; d <= 8; d += 2) pkLine(g, 668, trY(d), d ? 676 : 684, trY(d), PK.white, d ? 2 : 3); pkBox(g, 660, trY(3), 7, trY(0) - trY(3), PK.green); txt(g, 'UP', 640, trY(7), 18); txt(g, 'DN', 640, trY(-7), 18);
  }
  const FX = 86, FY = 780, flA = (d) => (90 + d * 1.5) * pkD, trY = (d) => 818 - d * 7;
  // [warning of the panel state, words, red (at once) or amber]; the words after the condition, as short as the glass wants them
  const ALERT = [['STALL', 'STALL', 1], ['GEAR', 'LDG GEAR NOT DOWN', 1], ['VMO', 'OVERSPEED VMO', 1], ['VFE', 'OVERSPEED FLAPS', 1], ['VLE', 'OVERSPEED GEAR', 1], ['VLO', 'OVERSPEED GEAR MVT', 1], ['SINK', 'SINK RATE', 0], ['GS', 'GLIDESLOPE', 0], ['BANK', 'BANK ANGLE', 0]];
  pkPanel('t_ewd', W, H, 8, (g, S, mem) => {
    pkStill(g, mem, 'still', 0, 0, W, H, (q) => ewdStill(q, S)); const C = S.cfg, F = S.fuel, set = S.set;
    if (set) { pkBox(g, 342, 6, 84, 34, null, PK.green, 2); txt(g, set.mode, 384, 23, 26, PK.green); }
    DIAL.forEach(([k, , , dp], i) => {
      const G = gauge(S, k), y = DY(i); if (!G) return; DX.forEach((x, e) => {
        const v = engine(S, e)[k], z = pkZone(G, v), a = AT(G, v), hot = k === 'trq' && v > 100 ? (v > 106.3 ? PK.red : PK.amber) : z;
        if (k === 'trq' && set) { const b = AT(G, set.trq), s = Math.sin(b), c = -Math.cos(b); pkPoly(g, [x + s * DR, y + c * DR, x + s * (DR + 15) + c * 7, y + c * (DR + 15) - s * 7, x + s * (DR + 15) - c * 7, y + c * (DR + 15) + s * 7], PK.cyan); }   // the torque the power setting asks for
        g.save(); g.translate(x, y); g.rotate(a); pkPoly(g, [-3.5, 14, 3.5, 14, 2, -DR + 12, 0, -DR + 3, -2, -DR + 12], hot === PK.white ? PK.white : hot, '#000', 1); g.restore(); pkDisc(g, x, y, 7, '#39424d', PK.white, 1.5);
        txt(g, dp ? v.toFixed(1) : pkInt(v), x + 92, y + 46, 30, hot === PK.white ? PK.green : hot, 'r');
      });
    });
    [0, 1].forEach((e) => { const x = e ? 640 : 222, q = e ? F.r : F.l; txt(g, pkInt(Math.round(engine(S, e).ff / 5) * 5), x, 632, 27, PK.green, 'r'); txt(g, pkInt(F.used / 2), x, 665, 27, PK.green, 'r'); txt(g, pkInt(Math.round(q / 5) * 5), x, 698, 27, PK.green, 'r'); });
    // flaps: the pointer is where they are, the cyan mark where the lever sends them
    { const a = flA(C.flapDeg), go = C.flaps ? C.flaps[C.flap] : null, s = Math.sin(a), c = -Math.cos(a), col = S.warn.includes('VFE') ? PK.red : C.flapMoving ? PK.white : PK.green; if (go) { const b = flA(go.deg), p = Math.sin(b), q = -Math.cos(b); pkPoly(g, [FX + p * 95, FY + q * 95, FX + p * 79 - q * 8, FY + q * 79 + p * 8, FX + p * 79 + q * 8, FY + q * 79 - p * 8], PK.cyan); }
      pkLine(g, FX, FY, FX + s * 76, FY + c * 76, col, 8); txt(g, `${pkInt(C.flapDeg)}°`, 318, 856, 32, col, 'r'); }
    for (const x of [420, 560]) pkPoly(g, [x, 820, x - 9, 836, x + 9, 836], PK.green);
    { const y = trY(clamp(S.trim, -8, 8)); pkPoly(g, [686, y, 702, y - 9, 702, y + 9], PK.green); txt(g, `${Math.abs(S.trim).toFixed(1)}`, 756, y, 24, PK.green, 'r'); }
    const bad = ALERT.filter((a) => S.warn.includes(a[0])); bad.slice(0, 4).forEach(([, s, red], i) => txt(g, s, 14, 910 + i * 30, 25, red ? PK.red : PK.amber, 'l')); if (!bad.length) txt(g, 'NORMAL', 14, 910, 25, PK.green, 'l');
    const memo = []; if (S.modes.at) memo.push(['A/THR', 1]); if (S.modes.ap === 'AP') memo.push(['AUTOLAND', 1]); if (C.gearDown) memo.push(['LDG GEAR DN', 0]); else if (!C.gearUp) memo.push(['LDG GEAR MVT', 2]); if (S.brake > 0.05) memo.push(['BRAKES', 0]);
    memo.slice(0, 4).forEach(([s, k], i) => { const y = 910 + i * 30; txt(g, s, 466, y, 23, k === 2 ? PK.amber : PK.green, 'l'); if (k === 1) simTag(g, 466 + s.length * 13.9 + 36, y); });
  });

  // ── Systems page ── the electrical and hydraulic networks, the oil of both engines. A network here has no failures: a line is green while the
  // engine behind it turns fast enough to feed it, and what uses pressure lights up while it moves. 28 V and 115 V AC wild: 14 CFR 25 practice; 3,000 psi [R16]
  pkPanel('t_sys', W, H, 4, (g, S, mem) => {
    const C = S.cfg, on = [0, 1].map((e) => engine(S, e).ng > 61.5), ac = [0, 1].map((e) => engine(S, e).np > 66), c = (v) => (v ? PK.green : PK.amber);
    pkStill(g, mem, 'still', 0, 0, W, H, (q) => {
      for (const [y, s] of [[22, 'ELEC'], [404, 'HYD'], [704, 'ENG OIL']]) { pkBox(q, 0, y - 20, W, 40, '#0c1420'); txt(q, s, 384, y, 27, VCP); pkLine(q, 0, y + 20, W, y + 20, VCP, 2); }
      pkLine(q, 0, 900, W, 900, PK.grey, 2); for (const [x, y, s] of [[24, 932, 'SAT'], [24, 972, 'TAT'], [272, 932, 'ISA'], [272, 972, 'QNH'], [520, 932, 'FUEL'], [520, 972, 'LDG EL']]) txt(q, s, x, y, 22, PK.white, 'l');
      txt(q, 'PRESS', 384, 752, 22); txt(q, 'PSI', 384, 778, 17, VCP); txt(q, 'TEMP', 384, 832, 22); txt(q, '°C', 384, 858, 17, VCP); for (const [x, s] of [[190, 'BLUE'], [578, 'GREEN']]) { txt(q, s, x, 448, 24); txt(q, 'PSI', x - 62, 656, 17, VCP); }
    });
    const box = (x, y, w, s, on1, v) => { pkBox(g, x - w / 2, y - 22, w, 44, '#04120a', c(on1), 3); txt(g, s, x, y, 24, c(on1)); if (v) txt(g, v, x, y + 40, 21, PK.green); };
    [0, 1].forEach((e) => {
      const x = e ? 640 : 128, xi = e ? 456 : 312, E = engine(S, e);
      pkLine(g, x, 128, x, 196, c(on[e]), 4); pkLine(g, x, 240, x, 300, PK.green, 4); pkLine(g, xi, 128, xi, 196, c(ac[e]), 4);
      box(x, 88, 160, `DC GEN ${e + 1}`, on[e]); txt(g, `${pkInt(on[e] ? E.volts : 0)} V`, x + (e ? -94 : 94), 78, 20, c(on[e]), e ? 'r' : 'l'); txt(g, `${pkInt(on[e] ? E.amps : 0)} A`, x + (e ? -94 : 94), 102, 20, c(on[e]), e ? 'r' : 'l');
      box(x, 218, 160, `DC BUS ${e + 1}`, true); box(x, 322, 130, e ? 'MAIN BAT' : 'EMER BAT', true); box(xi, 218, 118, `ACW ${e + 1}`, ac[e]); pkBox(g, xi - 46, 128, 92, 34, '#000', c(ac[e]), 2); txt(g, ac[e] ? '115 V' : '0 V', xi, 145, 20, c(ac[e]));
    });
    pkLine(g, 128, 262, 640, 262, PK.green, 4); pkBox(g, 344, 247, 80, 30, '#000'); txt(g, 'TIE', 384, 262, 21, VCP);
    // pressure of both circuits and what draws on each
    const brk = S.brake > 0.05, use = [[['FLAPS', C.flapMoving], ['SPLR', false], ['STEER', S.ra !== null && S.ra < 1]], [['LDG GEAR', C.gearMoving], ['BRAKES', brk], ['', false]]];
    [190, 578].forEach((x, i) => {
      const live = ac[0] || ac[1], p = live ? 3000 : 0; pkBox(g, x - 40, 474, 44, 150, null, PK.white, 2); pkBox(g, x - 38, 622 - 146 * p / 3300, 40, 146 * p / 3300, live ? '#17803a' : PK.amber); txt(g, pkInt(p), x + 26, 655, 27, c(live), 'r');
      use[i].forEach(([s, act], j) => { if (!s) return; const y = 500 + j * 50; pkLine(g, x + 6, y, x + 34, y, act ? PK.green : GRID, act ? 5 : 3); pkBox(g, x + 34, y - 18, 138, 36, act ? '#0b3f1b' : '#0a0d12', act ? PK.green : GRID, 2); txt(g, s, x + 103, y, 21, act ? PK.white : PK.grey); });
    });
    [['oilp', 754], ['oilt', 834]].forEach(([k, y]) => [0, 1].forEach((e) => { const G = gauge(S, k), v = engine(S, e)[k]; if (!G) return; const z = pkZone(G, v); pkBarGauge(g, e ? 456 : 118, y + 12, 200, G, v, { t: 12, size: 11 }); txt(g, pkInt(v), e ? 744 : 24, y + 8, 27, z === PK.white ? PK.green : z, e ? 'r' : 'l'); }));
    const tat = (S.oat + 273.15) * (1 + 0.2 * S.mach * S.mach) - 273.15, isa = S.oat - (15 - 0.0019812 * S.alt), sg = (v) => `${v < 0 ? '−' : '+'}${pkInt(Math.abs(v))}`;
    for (const [x, y, s] of [[214, 932, `${sg(S.oat)}°C`], [214, 972, `${sg(tat)}°C`], [482, 932, `${sg(isa)}°C`], [482, 972, `${pkInt(S.qnh)} HPA`], [748, 932, `${pkInt(Math.round(S.fuel.total / 10) * 10)} KG`], [748, 972, `${pkInt(S.sel.elev)} FT`]]) txt(g, s, x, y, 25, PK.green, 'r');
  });

  // ── Standby instrument ── one small screen of its own: attitude, speed, altitude, pressure setting
  pkPanel('t_stby', 480, 474, 8, (g, S) => {
    const cy = 236; pkAttitude(g, 104, 44, 250, 384, 229, cy, 8.4, S.pitch, S.roll, { keep: 150, sky: '#2a78d8', ground: '#7c4a1f', ladder: { min: 17, max: 15, w10: 40, w5: 24, w2: 0, px: 20, lw: 2.5 } });
    g.save(); g.beginPath(); g.rect(104, 44, 250, 384); g.clip(); pkBank(g, 229, cy, 142, S.roll, { turn: 'pointer', slip: S.slip, size: 13, ptr: AC_REF, tri: [45], arc: false }); g.restore(); pkSymbol(g, 229, cy, 52, 'wings', AC_REF);
    pkTape(g, 6, 44, 98, 384, S.ias, 4.6, { side: 'r', major: 20, minor: 10, px: 24, long: 14, short: 8, min: 30, max: 340, bg: '#1b232d' }); pkPoly(g, [2, cy - 28, 90, cy - 28, 90, cy - 9, 101, cy, 90, cy + 9, 90, cy + 28, 2, cy + 28], '#000', PK.white, 2.5); pkRoll(g, 86, cy, Math.max(0, S.ias), { px: 34, cw: 25, h: 50, n: 3, col: over(S) ? PK.red : PK.white });
    pkTape(g, 354, 44, 120, 384, S.alt, 0.5, { side: 'l', major: 100, minor: 100, label: (u) => (u % 200 ? null : pkInt(u)), px: 22, long: 12, bg: '#1b232d' }); pkPoly(g, [366, cy - 28, 477, cy - 28, 477, cy + 28, 366, cy + 28, 366, cy + 9, 355, cy, 366, cy - 9], '#000', PK.white, 2.5); pkRoll(g, 473, cy, S.alt, { px: 28, cw: 19, h: 46, n: 5, step: 20, lastPx: 25 });
    txt(g, pkInt(S.qnh), 382, 22, 27, PK.cyan); txt(g, 'HPA', 442, 24, 18, PK.cyan); txt(g, `M ${S.mach.toFixed(2)}`, 48, 22, 22, PK.green); txt(g, pkInt(S.alt * 0.3048), 408, 451, 21, PK.green, 'r'); txt(g, 'M', 424, 452, 18, PK.green); txt(g, pkHdg(S.hdg), 229, 451, 24, PK.green);
  });

  // ── Display of the management keyboard on the pedestal ── the flight plan: what is behind, what comes next (magenta), the missed approach
  pkPanel('t_fms', 600, 392, 4, (g, S) => {
    const N = S.nav, R = S.map, time = (nm) => { if (!(S.gs > 40)) return ''; const m = nm / S.gs * 60, t = S.time.utc * 60 + S.time.m + S.time.s / 60 + m; return `${pkPad(Math.floor(t / 60) % 24, 2)}${pkPad(Math.floor(t) % 60, 2)}`; };
    txt(g, 'FLIGHT PLAN', 300, 24, 28, VCP); txt(g, '1/1', 586, 24, 20, PK.white, 'r'); for (const [x, s, al] of [[14, 'TO', 'l'], [300, 'CRS', 'c'], [420, 'NM', 'r'], [586, 'UTC', 'r']]) txt(g, s, x, 58, 19, PK.grey, al);
    const row = (i, a, crs, nm, col) => { const y = 94 + i * 50; txt(g, a, 14, y, 30, col, 'l'); if (crs !== null) txt(g, `${pkHdg(crs)}°`, 300, y, 28, col); if (nm !== null) { txt(g, nm.toFixed(1), 420, y, 28, col, 'r'); txt(g, time(nm), 586, y, 28, col, 'r'); } };
    row(0, `RW${N.id}`, N.brg, N.dist, PK.magenta); row(1, 'VTBD', null, null, PK.green); txt(g, `ELEV ${pkInt(S.sel.elev)} FT`, 586, 144, 24, PK.green, 'r'); row(2, `MISSED`, N.crs, null, PK.cyan); txt(g, `${pkInt(S.sel.alt)} FT`, 586, 194, 26, PK.cyan, 'r'); row(3, `${DVOR.ident} VOR`, N.vor.brg, N.vor.dme, PK.green);
    pkLine(g, 0, 278, 600, 278, GRID, 2); txt(g, 'APPR', 14, 306, 22, PK.grey, 'l'); txt(g, `${N.appr} ${N.id}`, 96, 305, 27, PK.green, 'l'); txt(g, 'VAPP', 330, 306, 22, PK.grey, 'l'); txt(g, `${pkInt(S.spd.app)} KT`, 586, 305, 27, PK.magenta, 'r');
    txt(g, 'WIND', 14, 352, 22, PK.grey, 'l'); txt(g, S.wind.ok ? wind(S) : '---/--', 96, 351, 27, PK.green, 'l'); txt(g, 'GS', 330, 352, 22, PK.grey, 'l'); txt(g, `${pkInt(S.gs)} KT`, 586, 351, 27, PK.green, 'r');
  });

  // ── Lit faces of the panel ── painted like the panel round them; lamps and light bars show what the sim does
  const plate = (g, x, y, w, h) => { pkBox(g, x, y, w, h, FACE); pkBox(g, x + 5, y + 5, w - 10, h - 10, null, EDGE, 5); }, face = { bg: FACE, dim: false };
  const slab = (g, x, y, w, h) => { g.fillStyle = '#2b323a'; g.fillRect(x - 3, y - 3, w + 6, h + 6); pkBox(g, x, y, w, h, KEY); };
  // Red for what must be answered at once, amber for what must be known: the lamps of the panel state's warnings
  const lampOf = (S) => [ALERT.some((a) => a[2] && S.warn.includes(a[0])), ALERT.some((a) => !a[2] && S.warn.includes(a[0]))];
  pkPanel('t_warn', 860, 258, 6, (g, S, mem) => {
    const [red, amb] = lampOf(S), flash = Math.floor(S.t * 3) % 2 === 0, cap = (x, a, b, on, col, off, ink) => { pkBox(g, x, 58, 172, 134, on ? col : off, '#2b323a', 4); if (on) { g.save(); g.globalAlpha = 0.25; pkBox(g, x + 4, 62, 164, 50, '#fff'); g.restore(); } txt(g, a, x + 86, b ? 108 : 125, 36, on ? '#fff' : ink, 'c', { w: 160 }); if (b) txt(g, b, x + 86, 146, 28, on ? '#fff' : ink, 'c', { w: 160 }); };
    pkStill(g, mem, 'still', 0, 0, 860, 258, (q) => { plate(q, 0, 0, 860, 258); }); cap(30, 'MASTER', 'WARN', red && flash, '#ff2418', '#2a0c0a', '#8a4038'); cap(236, 'MASTER', 'CAUT', amb && flash, '#ff9c00', '#2a1f08', '#8a6a2a'); cap(442, 'ATC', '', false, '', KEY, '#d5dbe0'); cap(648, 'CHRONO', '', false, '', KEY, '#d5dbe0');
  }, face);
  const triD = (g, x, y, s, col, line) => pkPoly(g, [x - s, y - s * 0.8, x + s, y - s * 0.8, x, y + s * 0.95], col, line, 4);
  pkPanel('t_gear', 380, 621, 5, (g, S, mem) => {
    const C = S.cfg, down = C.gearDown, move = !C.gearDown && !C.gearUp;
    pkStill(g, mem, 'still', 0, 0, 380, 621, (q) => { plate(q, 0, 0, 380, 621); txt(q, 'LDG GEAR', 190, 42, 32, INK); g.lineCap = 'butt'; pkBox(q, 158, 296, 66, 274, '#0c0d10', EDGE, 3); txt(q, 'UP', 300, 336, 34, INK); txt(q, 'DOWN', 300, 530, 34, INK, 'c', { w: 100 }); });
    // a green arrow for each leg down and locked, UNLK in red under it while it is neither down nor up
    for (const [x, y] of [[190, 104], [82, 176], [298, 176]]) { pkBox(g, x - 46, y - 38, 92, 104, '#0c1013', '#2b323a', 3); triD(g, x, y, 28, down ? '#27ff52' : '#12301a', down ? '#c8ffd2' : '#1d4427'); txt(g, 'UNLK', x, y + 48, 25, move ? '#ff3a2a' : '#4a1c18', 'c', { w: 80 }); }
  }, face);
  pkPanel('t_press', 420, 745, 4, (g, S, mem) => {
    pkStill(g, mem, 'still', 0, 0, 420, 745, (q) => {
      plate(q, 0, 0, 420, 745); pkBox(q, 24, 26, 372, 260, '#0c0d10', '#2b323a', 3); txt(q, 'AUTO PRESS', 210, 62, 30, '#e6eaee'); txt(q, 'LDG ELEVATION', 210, 254, 26, '#e6eaee'); pkBox(q, 74, 92, 272, 126, '#120504', '#39424d', 3);
      // altitude of the cabin in thousands of feet, differential at the inner scale: under 3,000 ft both stay at the bottom of theirs
      pkDisc(q, 210, 440, 118, '#0c0d10', '#39424d', 8); for (let i = 0; i <= 10; i++) { const a = (-135 + i * 27) * pkD, s = Math.sin(a), c = -Math.cos(a); pkLine(q, 210 + s * 92, 440 + c * 92, 210 + s * 110, 440 + c * 110, '#e6eaee', i % 5 ? 3 : 5); if (i % 2 === 0) txt(q, pkInt(i), 210 + s * 72, 440 + c * 72, 24, '#e6eaee'); } txt(q, 'CAB ALT', 210, 508, 20, '#e6eaee'); txt(q, 'X1000 FT', 210, 530, 15, '#98a4b2');
      for (const [x, s] of [[102, 'RATE'], [318, 'MAN']]) { pkDisc(q, x, 636, 44, KEY, '#2b323a', 5); pkLine(q, x, 636, x + (x < 200 ? -14 : 16), 602, '#fff', 6); txt(q, s, x, 706, 24, INK); }
    });
    txt(g, pkPad(Math.round(S.sel.elev / 10) * 10, 4), 210, 156, 88, '#ff4a34');   // set in steps of 10 ft (ค่าประมาณ)
    { const a = -135 + 27 * clamp(Math.min(S.alt, S.sel.elev + 300) / 1000, 0, 10); pkNeedle(g, 210, 440, a, 96, 10, '#fff', 18); pkDisc(g, 210, 440, 13, '#39424d'); }
  }, face);
  // The guidance panel has no windows: what is selected stands on the flight displays. A green bar beside a key says that its mode flies
  const KEYS = [['HDG', 85, 29, 41, 29], ['NAV', 133, 29, 41, 29], ['APP', 85, 73, 41, 29], ['BC', 133, 73, 41, 29], ['AP', 178.5, 54, 22, 22], ['YD', 230.5, 54, 22, 22], ['IAS', 257, 29, 41, 29], ['VS', 305, 29, 41, 29], ['ALT', 257, 73, 41, 29], ['VNAV', 305, 73, 41, 29]];
  pkPanel('t_fgcp', 1290, 390, 4, (g, S, mem) => {
    const M = S.modes, lit = { HDG: M.lat === 'HDG', NAV: M.lat === 'NAV' || M.lat === 'LNAV', APP: M.lat === 'LOC' || M.vert === 'G/S', AP: M.ap === 'AP', YD: M.ap === 'AP', VS: M.vert === 'V/S', VNAV: M.vert === 'VNAV' || M.vert === 'VPATH' };
    pkStill(g, mem, 'still', 0, 0, 1290, 390, (q) => {
      plate(q, 0, 0, 1290, 390); for (const [s, x, y] of [['CRS 1', 40, 15], ['HDG', 40, 69], ['CRS 2', 390, 15], ['ALT', 390, 69]]) { txt(q, s, x * 3, y * 3 + 2, 27, INK); pkDisc(q, x * 3, y * 3 + 72, 50, KEY, '#2b323a', 5); }
      txt(q, 'DN', 642, 56, 27, INK); txt(q, 'UP', 642, 336, 27, INK); pkBox(q, 612, 86, 62, 214, '#0c0d10', '#2b323a', 4); for (let y = 100; y < 296; y += 16) pkLine(q, 618, y, 668, y, '#4a555f', 4);
      for (const [s, x, y, w, h] of KEYS) { slab(q, x * 3, y * 3, w * 3, h * 3); txt(q, s, (x + w / 2) * 3, y * 3 + h * 1.5 + (h > 25 ? 8 : 6), 33, '#e6eaee', 'c', { w: w * 2.6 }); }
    });
    for (const [s, x, y, w] of KEYS) pkBox(g, x * 3 + 10, y * 3 + 8, w * 3 - 20, 9, lit[s] ? '#2dff56' : '#22302a');
  }, face);
}
