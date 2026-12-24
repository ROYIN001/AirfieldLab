// ── Drawing kit of the cockpit screens: Canvas 2D only ──
// Every screen is a row of PANELS: { w, h, hz, draw(g, S, mem) }. draw() paints the whole screen in its own w × h units (the
// caller scales the context), S is panelState (24-panel.js), mem a private object of that screen. The helpers below take the
// context first and options last; they save and restore what they change, except pkFont, pkText, pkLine, pkPoly and pkBox, which leave the
// font, the alignment, the line width and the colours as they set them. Angles in degrees, clockwise on the picture, 0 up.
//
// Colours and forms follow the public guidance for electronic displays: FAA AC 25-11B (table 5: red warning, amber caution, white
// scales and present data, green engaged modes and normal ranges, magenta what comes from navigation and the command, cyan what
// the pilot sets, brown and blue ground and sky) and AC 23.1311-1C (tape: digits inside the pointer, higher numbers up, arcs
// beside the scale; attitude: sky and ground never both out of sight). All artwork is ours.
const PK = {
  white: '#ffffff', green: '#1de32a', magenta: '#ff4cff', cyan: '#2ce4f5', yellow: '#ffe21c', amber: '#ffae00', red: '#ff2b20', blue: '#3d8bff', grey: '#98a4b2', dim: '#5b6673',
  bg: '#000000', panel: '#141a22', tape: 'rgba(38,48,62,0.62)', sky: ['#0a3f9c', '#5aa2ee'], ground: ['#96622c', '#4a2d10'], orange: '#ff8a1c', land: '#0b0f0c', rwy: '#dfe5ea',
};
const PK_BAND = { g: PK.green, y: PK.yellow, r: PK.red, w: PK.white, a: PK.amber };
const PK_FACE = '"B612 Mono","B612",ui-monospace,"DejaVu Sans Mono",Menlo,Consolas,monospace';
const pkD = Math.PI / 180;
const pkFont = (px, bold = true) => `${bold ? 700 : 400} ${px}px ${PK_FACE}`;
// s in one colour, centred on y; al: 'l' | 'c' | 'r'; o.out: a dark outline of that width, for figures over a picture; o.w: squeezed into that width. The
// face gives a point and a colon a whole cell, which pulls a figure apart ("2. 8"): they take 0.6 of one here, centred by their ink, so such text goes out in pieces
let pkCell = null;
function pkText(g, s, x, y, px, col = PK.white, al = 'c', o = null) {
  g.font = pkFont(px, !o || o.bold !== false); g.textBaseline = 'middle'; y += px * 0.04;   // the figures sit a little high in the em box
  const run = (t, X) => { if (o && o.out) { g.lineWidth = o.out; g.strokeStyle = o.outCol || 'rgba(0,0,0,0.85)'; g.lineJoin = 'round'; if (o.w) g.strokeText(t, X, y, o.w); else g.strokeText(t, X, y); } g.fillStyle = col; if (o && o.w) g.fillText(t, X, y, o.w); else g.fillText(t, X, y); };
  if (!/[.:]/.test(s) || (o && o.w)) { g.textAlign = al === 'c' ? 'center' : al === 'r' ? 'right' : 'left'; run(s, x); return; }
  const on = pkFontOn(); if (!pkCell || pkCell.on !== on) { g.textAlign = 'left'; const ink = (t) => { const m = g.measureText(t), l = m.actualBoundingBoxLeft, r = m.actualBoundingBoxRight; return (Number.isFinite(l) && Number.isFinite(r) ? (r - l) / 2 : px * 0.31) / px; }; pkCell = { on, w: (g.measureText('0').width || px * 0.62) / px, '.': ink('.'), ':': ink(':') }; }
  const c = pkCell.w * px, dots = (s.match(/[.:]/g) || []).length, W = (s.length - dots * 0.4) * c; let X = x - (al === 'c' ? W / 2 : al === 'r' ? W : 0); g.textAlign = 'left';
  for (const t of s.split(/([.:])/)) { if (!t) continue; if (t === '.' || t === ':') { run(t, X + c * 0.3 - pkCell[t] * px); X += c * 0.6; } else { run(t, X); X += t.length * c; } }
}
function pkLine(g, x0, y0, x1, y1, col, lw = 2) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); }
// a polygon from [x, y, x, y, …]: filled when fill is given, outlined when line is; open: not closed
function pkPoly(g, p, fill, line, lw = 2, open = false) {
  g.beginPath(); g.moveTo(p[0], p[1]); for (let i = 2; i < p.length; i += 2) g.lineTo(p[i], p[i + 1]); if (!open) g.closePath();
  if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.lineJoin = 'miter'; g.stroke(); }
}
function pkBox(g, x, y, w, h, fill, line, lw = 2) { if (fill) { g.fillStyle = fill; g.fillRect(x, y, w, h); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.strokeRect(x, y, w, h); } }
function pkDisc(g, x, y, r, fill, line, lw = 2) { g.beginPath(); g.arc(x, y, r, 0, 2 * Math.PI); if (fill) { g.fillStyle = fill; g.fill(); } if (line) { g.strokeStyle = line; g.lineWidth = lw; g.stroke(); } }
// an arc from the angle a0 to a1 (degrees, 0 up, clockwise)
function pkArc(g, x, y, r, a0, a1, col, lw) { g.strokeStyle = col; g.lineWidth = lw; g.beginPath(); g.arc(x, y, r, (a0 - 90) * pkD, (a1 - 90) * pkD, a1 < a0); g.stroke(); }
const pkInt = (v) => String(Math.round(v) || 0);
const pkPad = (v, n) => String(Math.round(v) || 0).padStart(n, '0');
const pkHdg = (v) => pkPad(((Math.round(v) % 360) + 360) % 360 || 360, 3);   // 001 … 360, as a compass rose is read
const pkWrap = (d) => ((d + 540) % 360 + 360) % 360 - 180;
// a value that follows x with the lag tau (s) of a pointer or a card; t: S.t. It starts at x, and again when the clock goes back
function pkEase(mem, k, x, tau, t, wrap = false) {
  const m = mem[k]; if (!m || t < m.t || !Number.isFinite(m.v)) { mem[k] = { v: x, t }; return x; }
  const d = wrap ? pkWrap(x - m.v) : x - m.v; m.v += d * (1 - Math.exp(-(t - m.t) / tau)); m.t = t; return m.v;
}

// ── Layers and the registry ──
// An offscreen picture of w × h units painted once by paint(g), k pixels a unit; null where there is no canvas (tests)
function kitLayer(w, h, paint, k = 1) {
  const W = Math.max(1, Math.ceil(w * k)), H = Math.max(1, Math.ceil(h * k)); let c = null;
  if (typeof document !== 'undefined') { c = document.createElement('canvas'); c.width = W; c.height = H; } else if (typeof OffscreenCanvas !== 'undefined') c = new OffscreenCanvas(W, H);
  const g = c && c.getContext('2d'); if (!g) return null; g.scale(k, k); paint(g); return c;
}
// the web font arrives after the first pictures: a layer painted before is painted again
let pkFontIn = false;
const pkFontOn = () => pkFontIn || (pkFontIn = typeof document !== 'undefined' && document.fonts && document.fonts.check ? document.fonts.check('700 20px "B612 Mono"') : true);
// The still part of a screen: painted once per key, scale and font, then copied. sig: anything that changes what it shows (a string)
function pkStill(g, mem, key, x, y, w, h, paint, sig = '') {
  const T = g.getTransform ? g.getTransform() : null, k = T && T.a > 0 ? Math.min(3, Math.ceil(Math.hypot(T.a, T.b) * 8) / 8) : 1, id = `${sig}|${k}|${pkFontOn()}`; let L = mem[key];
  if (!L || L.id !== id) L = mem[key] = { id, c: kitLayer(w, h, paint, k) };
  if (L.c) g.drawImage(L.c, x, y, w, h); else { g.save(); g.translate(x, y); paint(g); g.restore(); }
}
const PANELS = {};
// Puts a screen in the registry: paint(g, S, mem) works on a cleared picture; its brightness (S.bright) is laid over it. dim false: a part of the panel lit by the room, not a lit screen
function pkPanel(id, w, h, hz, paint, { bg = PK.bg, dim = true } = {}) {
  PANELS[id] = { w, h, hz, draw(g, S, mem) {
    g.save(); g.fillStyle = bg; g.fillRect(0, 0, w, h); paint(g, S, mem);
    if (dim && S.bright < 0.995) { g.globalAlpha = 1; g.fillStyle = `rgba(0,0,0,${(1 - S.bright).toFixed(3)})`; g.fillRect(0, 0, w, h); } g.restore();
  } };
}

// ── Attitude ──
// The sphere behind everything, in the box x, y, w, h about the centre cx, cy, ppd pixels a degree. o: { sky, ground (two colours each,
// from top to bottom, or one), ladder: { min, max: pitch lines within this many degrees of the aircraft symbol, w10, w5, w2 (half
// widths; w2 0: none), px, col }, line: width of the horizon, zenith: chevrons }. At extreme pitch the horizon stops at the edge, so
// that some sky or ground always shows (AC 25-11B, appendix A.2.1). top: units kept free of the ladder above the centre (bank scale).
function pkAttitude(g, x, y, w, h, cx, cy, ppd, pitch, roll, o = {}) {
  const sky = o.sky || PK.sky, gnd = o.ground || PK.ground, R = Math.hypot(w, h), lim = o.keep ?? h * 0.42, off = clamp(pitch * ppd, -lim, lim), L = o.ladder;
  g.save(); g.beginPath(); if (o.round) g.arc(cx, cy, o.round, 0, 2 * Math.PI); else g.rect(x, y, w, h); g.clip();
  g.translate(cx, cy); g.rotate(-roll * pkD);
  const fill = (c, y0, y1) => { if (typeof c === 'string') return c; const G = g.createLinearGradient(0, y0, 0, y1); G.addColorStop(0, c[0]); G.addColorStop(1, c[1]); return G; };
  g.fillStyle = fill(sky, off - h * 0.75, off); g.fillRect(-R, off - 3 * R, 2 * R, 3 * R); g.fillStyle = fill(gnd, off, off + h * 0.75); g.fillRect(-R, off, 2 * R, 3 * R);
  pkLine(g, -R, off, R, off, PK.white, o.line ?? 3);
  if (L) {
    const lo = Math.max(-90, Math.ceil((pitch - L.min) / 2.5) * 2.5), hi = Math.min(90, Math.floor((pitch + L.max) / 2.5) * 2.5), col = L.col || PK.white; g.strokeStyle = col; g.lineWidth = L.lw || 2.5; g.beginPath();
    for (let p = lo; p <= hi; p += 2.5) { if (!p) continue; const ten = p % 10 === 0, five = p % 5 === 0, W = ten ? L.w10 : five ? L.w5 : L.w2; if (!W) continue; const Y = (pitch - p) * ppd; g.moveTo(-W, Y); g.lineTo(W, Y); }
    g.stroke();
    if (L.px) for (let p = Math.ceil(lo / 10) * 10; p <= hi; p += 10) if (p) { const s = pkInt(Math.abs(p)), Y = (pitch - p) * ppd; pkText(g, s, -L.w10 - L.px * 0.35, Y, L.px, col, 'r'); pkText(g, s, L.w10 + L.px * 0.35, Y, L.px, col, 'l'); }
    // red chevrons point back to the horizon when it is far away
    for (const p of [35, 50, 65, 80, -25, -40, -55, -70]) { if (p < pitch - L.min || p > pitch + L.max) continue; const Y = (pitch - p) * ppd, s = p > 0 ? 1 : -1, W = L.w10 * 0.8, H = 5 * ppd; pkPoly(g, [-W, Y - s * H, 0, Y, W, Y - s * H, W * 0.62, Y - s * H, 0, Y - s * H * 0.38, -W * 0.62, Y - s * H], PK.red); }
  }
  g.restore();
}
// The bank scale over cx, cy at the radius r. turn 'scale': it turns with the horizon under a fixed pointer, as on the light
// aircraft's screens; 'pointer': the scale stands still and the pointer stays at the sky (jets, needle instruments). slip: −1 … 1, the bar
// or trapezoid under the pointer, one own width at 1 [on a real display one width is about one ball]. alert: bank from which the pointer turns amber
function pkBank(g, cx, cy, r, roll, o = {}) {
  const col = o.col || PK.white, lw = o.lw || 2.5, s = o.size || r * 0.075, fix = o.turn !== 'pointer', al = o.alert && Math.abs(roll) > o.alert, pc = al ? PK.amber : o.ptr || PK.white;
  g.save(); g.translate(cx, cy); g.save(); if (fix) g.rotate(-roll * pkD);
  if (o.arc !== false) pkArc(g, 0, 0, r, -60, 60, col, lw);
  g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
  for (const a of o.ticks || [10, 20, 30, 60]) for (const k of [-1, 1]) { const S = Math.sin(a * k * pkD), C = -Math.cos(a * k * pkD), L = a % 30 ? s : s * 1.9; g.moveTo(S * r, C * r); g.lineTo(S * (r + L), C * (r + L)); }
  g.stroke();
  for (const a of o.tri || [45]) for (const k of [-1, 1]) { g.save(); g.rotate(a * k * pkD); pkPoly(g, [0, -r, -s * 0.6, -r - s, s * 0.6, -r - s], null, col, lw * 0.8); g.restore(); }
  pkPoly(g, [0, -r, -s * 0.85, -r - s * 1.35, s * 0.85, -r - s * 1.35], fix || o.zero === 'full' ? col : null, col, lw); g.restore();
  if (!fix) g.rotate(-roll * pkD);
  const p = -r + 2, H = s * 1.35, W = s * 0.85, d = clamp(o.slip || 0, -1, 1) * W * 2.1;
  pkPoly(g, [0, p, W, p + H, -W, p + H], o.open ? null : pc, pc, lw);
  if (o.slip !== undefined) { const y0 = p + H + s * 0.22, e = s * 0.24; pkPoly(g, [d - W - e * 0.35, y0, d + W + e * 0.35, y0, d + W + e * 1.6, y0 + s * 0.52, d - W - e * 1.6, y0 + s * 0.52], o.open ? (Math.abs(o.slip) > 0.9 ? pc : null) : pc, pc, o.open ? lw : 1); }
  g.restore();
}
// Flight director about the symbol at cx, cy: fly the symbol to it. dp, dr: command less present pitch and roll, degrees. 'vbar': one
// magenta V that pitches and rolls; 'bars': a horizontal and a vertical bar, o.len long, o.k units a degree of roll
function pkFD(g, cx, cy, ppd, dp, dr, o = {}) {
  const col = o.col || PK.magenta, s = o.size || 100, y = -clamp(dp, -10, 10) * ppd; g.save(); g.translate(cx, cy);
  if (o.style === 'bars') { const L = o.len || 90, x = clamp(dr, -25, 25) * (o.k || ppd * 0.45), Y = clamp(y, -L, L), lw = o.lw || 5; pkLine(g, -L, Y, L, Y, col, lw); pkLine(g, clamp(x, -L, L), -L, clamp(x, -L, L), L, col, lw); }
  else { g.translate(0, y); g.rotate(clamp(dr, -30, 30) * pkD); for (const k of [-1, 1]) { pkPoly(g, [0, 0, k * s, s * 0.36, k * s, s * 0.47, k * s * 0.94, s * 0.52], col, '#3a003a', 1.5); pkPoly(g, [k * s, s * 0.36, k * s * 1.1, s * 0.47, k * s, s * 0.47], '#b41fb4', '#3a003a', 1.5); } }
  g.restore();
}
// The aircraft's own symbol, fixed on the glass. 'delta': the yellow wedge the V-bar nests on, with wing bars; 'wings': two black
// L-shaped wings with a white edge and a nose square (jets); 'line': a plain bar with a dot (needle instruments)
function pkSymbol(g, cx, cy, s, kind = 'delta', col = PK.yellow) {
  g.save(); g.translate(cx, cy);
  if (kind === 'delta') for (const k of [-1, 1]) {
    pkPoly(g, [0, 0, k * s * 0.92, s * 0.5, k * s * 0.46, s * 0.5], col, '#2a2200', 1.5); pkPoly(g, [0, 0, k * s * 0.46, s * 0.5, k * s * 0.3, s * 0.5], '#a98f00', '#2a2200', 1.5);
    pkPoly(g, [k * s * 1.75, -s * 0.055, k * s * 1.32, -s * 0.055, k * s * 1.24, 0, k * s * 1.75, 0], col); pkPoly(g, [k * s * 1.75, s * 0.055, k * s * 1.32, s * 0.055, k * s * 1.24, 0, k * s * 1.75, 0], '#a98f00');
  } else if (kind === 'wings') {
    for (const k of [-1, 1]) pkPoly(g, [k * s * 1.7, -s * 0.07, k * s * 0.62, -s * 0.07, k * s * 0.62, s * 0.36, k * s * 0.78, s * 0.36, k * s * 0.78, s * 0.09, k * s * 1.7, s * 0.09], '#000', col, 2.5);
    pkBox(g, -s * 0.075, -s * 0.075, s * 0.15, s * 0.15, '#000', col, 2.5);
  } else { for (const k of [-1, 1]) pkPoly(g, [k * s, -s * 0.05, k * s * 0.38, -s * 0.05, k * s * 0.22, s * 0.2, k * s * 0.13, s * 0.13, k * s * 0.3, s * 0.05, k * s, s * 0.05], col, '#1b0d00', 1.5); pkDisc(g, 0, 0, s * 0.075, col, '#1b0d00', 1.5); }
  g.restore();
}

// ── Tapes ──
// Higher values up, the present one at the middle of the box. k: units a value; o: { major, minor, label(v) → text or null, px, side: 'l' | 'r'
// (the edge the ticks stand on), long, short, min, max, bg, bands: [{ a, b, col, w, at (distance from the edge s), hatch }], bugs: [{ v, k, col, bg }]
// (flags outside the edge), sel: { v, col } (the selected value's bug in the edge), trend: { v, col } (the value in 6 s) }
function pkTape(g, x, y, w, h, v, k, o) {
  const cy = y + h / 2, r = o.side === 'r', edge = r ? x + w : x, d = r ? -1 : 1, Y = (u) => cy - (u - v) * k, px = o.px || 24, top = v + h / 2 / k, bot = v - h / 2 / k, min = o.min ?? -Infinity, max = o.max ?? Infinity;
  if (o.bg !== null) pkBox(g, x, y, w, h, o.bg || PK.tape);
  g.save(); g.beginPath(); g.rect(x - (o.over || 0), y, w + 2 * (o.over || 0), h); g.clip();
  for (const b of o.bands || []) {
    const hi = Math.min(b.b, top), lo = Math.max(b.a, bot, min); if (!(hi > lo)) continue; const W = b.w || 8, X = edge + d * (b.at || 0) - (d < 0 ? W : 0), y0 = Y(hi), H = (hi - lo) * k;
    if (b.hatch) { g.save(); g.beginPath(); g.rect(X, y0, W, H); g.clip(); pkBox(g, X, y0, W, H, b.under || '#fff'); g.fillStyle = b.col; const p = W * 1.6; for (let q = Math.floor((y0 - Y(b.a)) / p) * p + Y(b.a) - p; q < y0 + H + p; q += p) { g.beginPath(); g.moveTo(X, q + W * 0.8); g.lineTo(X + W, q); g.lineTo(X + W, q + p / 2); g.lineTo(X, q + p / 2 + W * 0.8); g.fill(); } g.restore(); }
    else pkBox(g, X, y0, W, H, b.col);
  }
  const m = o.minor || o.major; g.strokeStyle = o.col || PK.white; g.lineWidth = o.lw || 2.5; g.beginPath();
  for (let i = Math.ceil(Math.max(bot, min) / m); i * m <= Math.min(top, max); i++) { const u = i * m, big = Math.abs(u / o.major - Math.round(u / o.major)) < 1e-6; g.moveTo(edge, Y(u)); g.lineTo(edge + d * (big ? o.long || 16 : o.short || 9), Y(u)); }
  g.stroke();
  for (let i = Math.ceil(Math.max(bot, min) / o.major - 0.6); i * o.major <= Math.min(top, max) + 0.6 * o.major; i++) { const u = i * o.major; if (u < min || u > max) continue; const s = o.label ? o.label(u) : pkInt(u); if (s) pkText(g, s, edge + d * ((o.long || 16) + px * 0.3), Y(u), px, o.col || PK.white, r ? 'r' : 'l'); }
  g.restore();
  if (o.trend && Math.abs(o.trend.v) * k > 3) { const e = clamp(Y(v + o.trend.v), y, y + h), X = edge + d * (o.trend.at ?? -5), up = e < cy ? 1 : -1; pkLine(g, X, cy, X, e, o.trend.col || PK.magenta, o.trend.w || 5); if (o.trend.head) pkPoly(g, [X, e, X - 6, e + up * 11, X + 6, e + up * 11], o.trend.col); }
  for (const b of o.bugs || []) { const yb = Y(b.v); if (yb < y + 6 || yb > y + h - 6) continue; const f = o.bugPx || px * 0.72, W = f * (0.66 * b.k.length + 0.55), H = f * 1.12, e = edge - d * (b.out || 0); if (b.out) pkLine(g, edge, yb, e, yb, b.col, 2); pkPoly(g, [e, yb, e - d * f * 0.42, yb - H / 2, e - d * (f * 0.42 + W), yb - H / 2, e - d * (f * 0.42 + W), yb + H / 2, e - d * f * 0.42, yb + H / 2], b.bg || '#000', b.col, 1.5); pkText(g, b.k, e - d * (f * 0.4 + W / 2), yb, f, b.col); }
  if (o.sel && o.sel.v != null) { const yb = clamp(Y(o.sel.v), y, y + h), a = o.sel.size || 14; g.save(); g.beginPath(); g.rect(x - a, y, w + 2 * a, h); g.clip(); pkPoly(g, [edge, yb - a * 1.4, edge + d * a, yb - a * 1.4, edge + d * a, yb - a * 0.6, edge + d * a * 0.35, yb, edge + d * a, yb + a * 0.6, edge + d * a, yb + a * 1.4, edge, yb + a * 1.4], o.sel.col || PK.cyan, '#003238', 1); g.restore(); }
}
// Rolling figures, the last wheel in steps of `step` (1: a speed; 20: an altitude, two figures wide). Right-aligned to x, centred on y;
// px the height of the figures, lastPx of the last wheel, cw the width of one figure, h, lastH the windows the wheels show through, n the figures in all,
// zeros: leading zeros kept from that place on (1000 → '0xxx')
function pkRoll(g, x, y, v, o) {
  const { px, cw, h } = o, step = o.step || 1, two = step > 1, n = o.n || 3, col = o.col || PK.white, neg = v < -step / 2, a = Math.abs(v), base = two ? 100 : 10, lw = two ? cw * 2 * (o.lastPx ? o.lastPx / px : 1) : cw, X0 = x - lw, lpx = o.lastPx || px, lh = o.lastH || h;
  g.save(); g.beginPath(); g.rect(X0 - 2, y - lh / 2, lw + 4, lh); g.clip();
  const p = a / step, f = Math.floor(p), m = base / step, gap = lpx * 1.04;
  for (let i = -2; i <= 3; i++) { const q = f + i; if (q < 0 && !neg && !two) continue; const d = ((q % m) + m) % m * step; pkText(g, two ? pkPad(d, 2) : pkInt(d), x - lw / 2, y - (q - p) * gap, lpx, col); }
  g.restore(); g.save(); g.beginPath(); g.rect(X0 - cw * n, y - h / 2, cw * n + 2, h); g.clip();
  for (let i = 0, U = base; i < n - (two ? 2 : 1); i++, U *= 10) {
    const w = Math.floor(a / U), turn = clamp((a - w * U - (U - step)) / step, 0, 1), xc = X0 - cw * (i + 0.5), keep = (o.zeros || 0) >= U, sh = (q) => (q === 0 && !keep ? '' : pkInt(q % 10));
    if (turn > 0) { pkText(g, sh(w + 1), xc, y - (1 - turn) * px * 1.04, px, col); pkText(g, sh(w), xc, y + turn * px * 1.04, px, col); } else pkText(g, sh(w), xc, y, px, col);
    if (neg && w === 0 && !keep) { pkText(g, '−', xc, y, px, col); break; }
  }
  g.restore();
}
// The window the wheels stand in: a black box with a pointer to the scale. side: the side of the pointer; lastW, lastH: the taller part of the last wheel
function pkWindow(g, x, y, w, h, side, o = {}) {
  const t = o.tip ?? 12, lw = o.lastW || 0, lh = o.lastH || h, y0 = y - h / 2, y1 = y + h / 2, Y0 = y - lh / 2, Y1 = y + lh / 2, xr = x + w, p = [x, y0, xr - lw, y0]; if (lw) p.push(xr - lw, Y0, xr, Y0); else p.push(xr, y0);
  if (side === 'r') p.push(xr, y - t * 0.8, xr + t, y, xr, y + t * 0.8); if (lw) p.push(xr, Y1, xr - lw, Y1, xr - lw, y1); else p.push(xr, y1); p.push(x, y1); if (side === 'l') p.push(x, y + t * 0.8, x - t, y, x, y - t * 0.8);
  pkPoly(g, p, o.bg || '#000', o.line || PK.white, o.lw || 2);
}
// Vertical speed beside the altitude tape. map: [[fpm, share of the half height]…] ascending (one line, or wider near zero as on the jets); marks: fpm
// of the ticks with a figure (in thousands), ticks: the others; needle: a line from the far edge's pivot (jets), else a flag with the figure
function pkVsi(g, x, y, w, h, vs, o = {}) {
  const map = o.map || [[0, 0], [2000, 0.92]], c = y + h / 2, top = map[map.length - 1][0], at = (v) => c - Math.sign(v) * table1(map.map((m) => m[0]), map.map((m) => m[1]), Math.min(Math.abs(v), top)) * h / 2, px = o.px || 18, col = o.colOf ? o.colOf(vs) : o.col || PK.white;
  if (o.bg !== null) pkPoly(g, o.shape ? o.shape(x, y, w, h) : [x, y, x + w, y, x + w, y + h, x, y + h], o.bg || PK.tape);
  g.strokeStyle = PK.white; g.lineWidth = 2; g.beginPath(); for (const [set, L] of [[o.marks || [1000, 2000], w * 0.24], [o.ticks || [500, 1500], w * 0.15]]) for (const u of set) for (const k of [-1, 1]) { g.moveTo(x, at(u * k)); g.lineTo(x + L, at(u * k)); } g.stroke();
  for (const u of o.marks || [1000, 2000]) for (const k of [-1, 1]) pkText(g, u % 1000 ? (u / 1000).toFixed(1).replace('0.', '.') : pkInt(u / 1000), x + w * (o.lx || 0.3), at(u * k), px, PK.white, 'l');
  const Y = at(vs);
  if (o.needle) { g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip(); pkLine(g, x + w * (o.pivot || 1.7), c, x + w * 0.24, Y, col, o.nw || 4); g.restore(); if (Math.abs(vs) >= (o.from ?? 400)) { const s = o.digits ? o.digits(vs) : pkInt(Math.abs(vs)); pkText(g, s, x + w, vs > 0 ? y - px * 0.75 : y + h + px * 0.75, px * 1.1, col, 'r'); } }
  else { const H = px * 1.45, W = o.flagW || w * 1.32, tip = H * 0.42; pkPoly(g, [x + 1, Y, x + tip, Y - H / 2, x + W, Y - H / 2, x + W, Y + H / 2, x + tip, Y + H / 2], '#000', PK.white, 1.5); if (Math.abs(vs) >= 100) pkText(g, pkInt(Math.round(vs / 50) * 50).replace('-', '−'), x + W - 4, Y, px, col, 'r'); }
}

// ── Compass, course and deviation ──
// A compass rose about cx, cy with hdg at the top. o: { px, small, col, half: degrees shown each side (180 = the whole rose), out: ticks outside the
// circle (arc displays), every: figures each 30 or 10°, long, short, letters: N E S W, up: 'hdg' or the track }
function pkRose(g, cx, cy, r, hdg, o = {}) {
  const col = o.col || PK.white, half = o.half || 180, L = o.long || r * 0.11, S = o.short || L * 0.6, d = o.out ? 1 : -1, px = o.px || r * 0.17, every = o.every || 30, ff = Math.ceil((hdg - half) / 5) * 5;
  g.save(); g.translate(cx, cy); if (o.ring) pkArc(g, 0, 0, r, -half, half, col, o.lw || 2.5); g.strokeStyle = col; g.lineWidth = o.lw || 2.5; g.beginPath();
  for (let a = ff; a <= hdg + half && a < ff + 360; a += 5) { const t = (a - hdg) * pkD, s = Math.sin(t), c = -Math.cos(t), e = r + d * (a % 10 ? S : L); g.moveTo(s * r, c * r); g.lineTo(s * e, c * e); }
  g.stroke();
  for (let a = Math.ceil((hdg - half) / every) * every; a <= hdg + half && a < Math.ceil((hdg - half) / every) * every + 360; a += every) {
    const q = ((a % 360) + 360) % 360, big = q % 30 === 0, s = o.letters !== false && q % 90 === 0 ? 'NESW'[q / 90] : pkInt(q / 10), z = big ? px : o.small || px * 0.75; g.save(); g.rotate((a - hdg) * pkD); pkText(g, s, 0, -(r + d * (L + z * 0.68)), z, col); g.restore();
  }
  g.restore();
}
// A deviation scale of ±max dots about cx, cy, len its half length, with what: 'diamond', 'bar' or 'circle' at v dots (null: no pointer, no signal; past
// the end it stands there, hollow). The caller gives the sign: v is where the pointer goes (+ right, + up)
function pkDev(g, cx, cy, len, vert, v, o = {}) {
  const max = o.max || 2.5, n = o.n || 2, s = o.size || 11, dot = o.dot || 5; g.save(); g.translate(cx, cy);
  for (let i = -n; i <= n; i++) if (i) { const p = i / max * len; pkDisc(g, vert ? 0 : p, vert ? -p : 0, dot, null, o.scale || PK.white, 2); }
  if (vert) pkLine(g, -s, 0, s, 0, o.zero || PK.white, 2.5); else pkLine(g, 0, -s, 0, s, o.zero || PK.white, 2.5);
  if (v !== null && v !== undefined) { const over = Math.abs(v) > max, p = clamp(v / max, -1, 1) * len, X = vert ? 0 : p, Y = vert ? -p : 0, col = o.col || PK.green, q = o.shape || 'diamond', f = over && q !== 'bar' ? null : col;
    if (q === 'diamond') pkPoly(g, vert ? [X, Y - s, X + s * 0.8, Y, X, Y + s, X - s * 0.8, Y] : [X - s, Y, X, Y - s * 0.8, X + s, Y, X, Y + s * 0.8], f, col, 2.5); else if (q === 'circle') pkDisc(g, X, Y, s * 0.8, f, col, 2.5); else if (vert) pkBox(g, -s * 1.3, Y - 3, s * 2.6, 6, col); else pkBox(g, X - 3, -s * 1.3, 6, s * 2.6, col); }
  g.restore();
}
// The course needle of an HSI about cx, cy (hdg up): arrow head and tail at the course crs, the middle part slides with the deviation dev (dots,
// + aircraft to the right: the bar goes left; null: no signal, no bar), dots of the scale across. dual: two lines (LOC on some displays)
function pkCourse(g, cx, cy, r, hdg, crs, dev, o = {}) {
  const col = o.col || PK.green, w = o.w || 6, m = r * 0.46, D = o.dot || r * 0.17, max = o.max || 2; g.save(); g.translate(cx, cy); g.rotate((crs - hdg) * pkD);
  for (const i of [-2, -1, 1, 2]) pkDisc(g, i * D, 0, r * 0.035, null, PK.white, 2);
  const a = r * 0.1; pkPoly(g, [0, -r * 0.97, a, -r * 0.8, w / 2, -r * 0.8, w / 2, -m, -w / 2, -m, -w / 2, -r * 0.8, -a, -r * 0.8], col); pkBox(g, -w / 2, m, w, r * 0.5, col);
  if (dev !== null && dev !== undefined) { const x = -clamp(dev, -max * 1.2, max * 1.2) * D; pkBox(g, x - w / 2, -m + 3, w, 2 * m - 6, col); }
  if (o.to !== undefined && o.to !== null) { const s = o.to ? -1 : 1; pkPoly(g, [r * 0.0 - a * 0.9, s * r * 0.24, a * 0.9, s * r * 0.24, 0, s * r * 0.24 + s * a * 1.3], PK.white); }
  g.restore();
}
// A bearing pointer (hdg up): a thin (single) or double needle with an arrow to the station
function pkBearing(g, cx, cy, r, hdg, brg, o = {}) {
  const col = o.col || PK.cyan, lw = o.lw || 2.5, m = o.gap ?? r * 0.42; g.save(); g.translate(cx, cy); g.rotate((brg - hdg) * pkD);
  for (const s of [-1, 1]) if (o.double) { pkLine(g, -5, s * m, -5, s * r * 0.9, col, lw); pkLine(g, 5, s * m, 5, s * r * 0.9, col, lw); } else pkLine(g, 0, s * m, 0, s * r * 0.95, col, lw);
  pkPoly(g, [-r * 0.07, -r * 0.72, 0, -r * 0.86, r * 0.07, -r * 0.72], null, col, lw, true); g.restore();
}

// ── Gauges, lamps and needle instruments ──
const pkPos = (v, lo, hi) => clamp((v - lo) / (hi - lo), 0, 1);
// The colour of a figure by the bands of its gauge: white in the green, yellow, red past a limit. A figure that stands on its limit is still
// allowed: an engine governed at its red-line speed is not over it
const pkZone = (G, v, white = PK.white) => { const has = (c, on) => G.bands.some((b) => b[2] === c && (v > b[0] || (on && v === b[0]) || b[0] <= G.lo) && (v < b[1] || (on && v === b[1]) || b[1] >= G.hi)); return has('r') ? PK.red : has('y', true) ? PK.yellow : white; };
// An arc gauge from a0 to a1: the ring, its bands (gauges of panelState), the pointer and the figure. G: { lo, hi, bands }; o: { w: ring width, ptr: 'needle' | 'tri' |
// 'fill', digits: text or null, dx, dy, px, major: ticks each, mark: { v, col } (a target) }
function pkArcGauge(g, x, y, r, a0, a1, G, v, o = {}) {
  const A = (q) => a0 + (a1 - a0) * pkPos(q, G.lo, G.hi), w = o.w || r * 0.13, warn = pkZone(G, v), c = o.col || warn;
  g.save(); pkArc(g, x, y, r, a0, a1, o.ring || PK.white, 2); for (const b of G.bands) pkArc(g, x, y, r - w / 2, A(b[0]), A(b[1]), PK_BAND[b[2]], w);
  if (o.major) for (let u = Math.ceil(G.lo / o.major) * o.major; u <= G.hi + 1e-9; u += o.major) { const t = A(u) * pkD, s = Math.sin(t), k = -Math.cos(t); pkLine(g, x + s * r, y + k * r, x + s * (r - w * 1.3), y + k * (r - w * 1.3), PK.white, 2); if (o.nums) pkText(g, o.nums(u), x + s * (r - w * 1.4 - o.npx * 0.75), y + k * (r - w * 1.4 - o.npx * 0.75), o.npx, PK.white); }
  if (o.mark && o.mark.v != null) { const t = A(o.mark.v) * pkD, s = Math.sin(t), k = -Math.cos(t); pkLine(g, x + s * (r - w), y + k * (r - w), x + s * (r + w * 0.9), y + k * (r + w * 0.9), o.mark.col || PK.cyan, 4); }
  const t = A(v); if (o.ptr === 'fill') { g.globalAlpha = 0.35; g.fillStyle = PK.white; g.beginPath(); g.moveTo(x, y); g.arc(x, y, r - w, (a0 - 90) * pkD, (t - 90) * pkD); g.closePath(); g.fill(); g.globalAlpha = 1; }
  g.translate(x, y); g.rotate(t * pkD); if (o.ptr === 'tri') pkPoly(g, [0, -r + w * 0.4, r * 0.085, -r + w + r * 0.2, -r * 0.085, -r + w + r * 0.2], c, '#000', 1.5); else pkPoly(g, [-r * 0.035, r * 0.1, r * 0.035, r * 0.1, r * 0.028, -r + w * 0.9, 0, -r + w * 0.3, -r * 0.028, -r + w * 0.9], c, '#000', 1); g.restore();
  if (o.digits != null) pkText(g, o.digits, x + (o.dx || 0), y + (o.dy ?? r * 0.42), o.px || r * 0.36, pkZone(G, v, o.dcol || PK.white), o.al || 'c');
}
// A bar gauge along x with its bands; vals: one pointer, or [left, right] of a twin (letters on the pointers), up on the bar and under it
function pkBarGauge(g, x, y, w, G, vals, o = {}) {
  const t = o.t || 7, X = (v) => x + w * pkPos(v, G.lo, G.hi), s = o.size || 9; pkLine(g, x, y, x + w, y, PK.white, 2); pkLine(g, x, y - t, x, y + t, PK.white, 2); pkLine(g, x + w, y - t, x + w, y + t, PK.white, 2);
  for (const b of G.bands) pkBox(g, X(b[0]), y - t / 2, Math.max(1, X(b[1]) - X(b[0])), t, PK_BAND[b[2]]);
  const L = Array.isArray(vals) ? vals : [vals]; L.forEach((v, i) => { const col = pkZone(G, v), k = L.length > 1 && i ? -1 : 1, x0 = X(v); pkPoly(g, [x0, y - k * t * 0.3, x0 - s * 0.75, y - k * (t * 0.3 + s * 1.15), x0 - s * 0.75, y - k * (t * 0.3 + s * 2), x0 + s * 0.75, y - k * (t * 0.3 + s * 2), x0 + s * 0.75, y - k * (t * 0.3 + s * 1.15)], col, '#000', 1); if (L.length > 1) pkText(g, 'LR'[i], x0, y - k * (t * 0.3 + s * 1.45), s * 1.25, '#000'); });
}
// A caption that lights up: off it is a dark window with the caption just readable
function pkAnn(g, x, y, w, h, text, on, col = PK.red, px = h * 0.46) {
  pkBox(g, x, y, w, h, on ? col : '#15181c', on ? '#fff' : '#2c3138', 2); if (!on) { pkText(g, text, x + w / 2, y + h / 2, px, '#4a525b', 'c', { w: w * 0.9 }); return; }
  g.save(); g.globalAlpha = 0.28; g.fillStyle = '#fff'; g.fillRect(x + 2, y + 2, w - 4, h * 0.4); g.restore(); pkText(g, text, x + w / 2, y + h / 2, px, col === PK.red ? '#fff' : '#000', 'c', { w: w * 0.9 });
}
// A round lamp in its ring: lit with a halo, or a dark lens of the same colour
function pkLamp(g, x, y, r, on, col, ring = '#0c0e10') {
  pkDisc(g, x, y, r * 1.28, ring, '#5d646c', r * 0.12); if (on) { const G = g.createRadialGradient(x, y, 0, x, y, r * 2.1); G.addColorStop(0, col); G.addColorStop(0.42, col); G.addColorStop(1, 'rgba(0,0,0,0)'); g.save(); g.globalAlpha = 0.45; pkDisc(g, x, y, r * 2.1, G); g.restore(); }
  pkDisc(g, x, y, r, on ? col : '#111'); if (!on) { g.save(); g.globalAlpha = 0.22; pkDisc(g, x, y, r, col); g.restore(); } g.save(); g.globalAlpha = on ? 0.75 : 0.18; pkDisc(g, x - r * 0.28, y - r * 0.32, r * 0.3, '#fff'); g.restore();
}
// A pointer of a needle instrument at the angle a: len long, tail behind the hub; w its width; tip: 'point', 'arrow' (short hand) or 'line'
function pkNeedle(g, x, y, a, len, w, col = PK.white, tail = 0, tip = 'point') {
  g.save(); g.translate(x, y); g.rotate(a * pkD); g.shadowColor = 'rgba(0,0,0,0.7)'; g.shadowBlur = w * 0.8; g.shadowOffsetY = w * 0.4;
  if (tip === 'arrow') pkPoly(g, [-w * 0.3, tail, w * 0.3, tail, w * 0.42, -len * 0.45, w, -len * 0.72, 0, -len, -w, -len * 0.72, -w * 0.42, -len * 0.45], col); else if (tip === 'line') pkBox(g, -w / 2, -len, w, len + tail, col); else pkPoly(g, [-w * 0.42, tail, w * 0.42, tail, w * 0.5, -len + w * 1.6, 0, -len, -w * 0.5, -len + w * 1.6], col);
  g.restore();
}
// The wind as the displays show it: an arrow the way it blows on a heading-up picture, with speed (and direction) beside. No wind known: dashes
function pkWind(g, x, y, s, W, o = {}) {
  const col = o.col || PK.white; if (!W.ok) { pkText(g, o.none || '---', x, y, o.px || s * 0.6, col); return; }
  g.save(); g.translate(x, y); g.rotate((W.rel + 180) * pkD); if (W.kt >= 1) { pkLine(g, 0, s * 0.5, 0, -s * 0.3, col, s * 0.09); pkPoly(g, [0, -s * 0.55, s * 0.2, -s * 0.18, -s * 0.2, -s * 0.18], col); } g.restore();
}

// ── Moving map ──
// Don Mueang as the page has it: RUNWAYS and RWY_END (AIP AD 2.12), extended centre lines with a mark each NM, DVOR/DME BKK, range rings and the circuit
// of the flight. cx, cy: the aircraft's place on the picture, k: units a NM, up: the degrees true that point up. o: { rings: [NM…], col…, clip: { x, y, w, h } or a function that
// makes the path, own: false (the caller draws the symbol), ils: the feather of the approach flown, labels, px }. Returns the projection (e, n) → [x, y]
function pkMap(g, S, cx, cy, k, up, o = {}) {
  const m = S.map, c = Math.cos(up * pkD), s = Math.sin(up * pkD), U = k / NM, px = o.px || 18, P = (e, n) => { const x = e - m.e, y = n - m.n; return [cx + (x * c - y * s) * U, cy - (x * s + y * c) * U]; };
  g.save(); if (o.clip) { g.beginPath(); if (typeof o.clip === 'function') o.clip(g); else g.rect(o.clip.x, o.clip.y, o.clip.w, o.clip.h); g.clip(); }
  if (o.rings) for (const q of o.rings) { pkDisc(g, cx, cy, q * k, null, o.ring || PK.dim, 1.5); }
  // the approach in use: the centre line out to 10 NM, a dash each NM, and the localizer's feather
  const E = RWY_END[S.nav.id], far = (d, t = 0) => P(E.thr[1] - E.u[1] * d * NM + E.r[1] * t, E.thr[0] - E.u[0] * d * NM + E.r[0] * t), ils = S.nav.appr === 'ILS', nav = o.course || (ils ? PK.green : PK.magenta), th = far(0);
  if (o.ils !== false && ils) { const a = far(7, -0.13 * NM * 1.6), b = far(7, 0.13 * NM * 1.6), q = far(6.6); g.save(); g.globalAlpha = 0.5; pkPoly(g, [th[0], th[1], a[0], a[1], q[0], q[1]], '#0d5f16', nav, 1); pkPoly(g, [th[0], th[1], q[0], q[1], b[0], b[1]], null, nav, 1); g.restore(); }
  const e10 = far(10); g.save(); if (g.setLineDash) g.setLineDash(ils ? [14, 8] : []); pkLine(g, th[0], th[1], e10[0], e10[1], nav, 2.5); g.restore();
  g.strokeStyle = nav; g.lineWidth = 2; g.beginPath(); for (let d = 1; d <= 10; d++) { const w = d % 5 ? 0.07 : 0.14, a = far(d, -w * NM), b = far(d, w * NM); g.moveTo(...a); g.lineTo(...b); } g.stroke();
  if (m.path && m.path.length > 1) { g.beginPath(); m.path.forEach((p, i) => { const q = P(p.e, p.n); if (i) g.lineTo(q[0], q[1]); else g.moveTo(q[0], q[1]); }); g.strokeStyle = o.path || PK.magenta; g.lineWidth = o.pathW || 4; g.lineJoin = 'round'; g.stroke(); }
  for (const R of RUNWAYS) { const a = P(R.p0[1], R.p0[0]), b = P(R.p0[1] + R.u[1] * R.len, R.p0[0] + R.u[0] * R.len), w = Math.max(o.minW || 5, R.w * U); pkLine(g, a[0], a[1], b[0], b[1], o.rwyEdge || '#6d7680', w + 3); pkLine(g, a[0], a[1], b[0], b[1], o.rwy || PK.rwy, w); }
  if (o.labels !== false) for (const id in RWY_END) { const R = RWY_END[id], d = -px * 1.1 / U, t = (id[2] === 'L' ? -1 : 1) * px * 0.75 / U, q = P(R.thr[1] + R.u[1] * d + R.r[1] * t, R.thr[0] + R.u[0] * d + R.r[0] * t), on = id === S.nav.id; if (on || k > 90) pkText(g, id, q[0], q[1], px * (on ? 1 : 0.8), on ? PK.white : PK.grey, 'c', { out: 4 }); }
  const v = P(DVOR.e, DVOR.n), z = o.vor || 11, vc = o.vorCol || PK.green; pkPoly(g, [v[0] - z, v[1], v[0] - z / 2, v[1] - z * 0.87, v[0] + z / 2, v[1] - z * 0.87, v[0] + z, v[1], v[0] + z / 2, v[1] + z * 0.87, v[0] - z / 2, v[1] + z * 0.87], null, vc, 2.5); pkDisc(g, v[0], v[1], 2.5, vc);
  // its name on the far side from the runways, whose own names stand at their ends close by
  if (o.labels !== false) { const c = P(0, 0), L = Math.hypot(v[0] - c[0], v[1] - c[1]) || 1, d = z + px * 1.35; pkText(g, DVOR.ident, v[0] + (v[0] - c[0]) / L * d, v[1] + (v[1] - c[1]) / L * d, px * 0.85, vc, 'c', { out: 4 }); }
  if (o.own !== false) pkOwn(g, cx, cy, o.size || 17, m.psi - up, o.ownCol || PK.white);
  g.restore(); return P;
}
// the aircraft on a map, nose to the angle a
function pkOwn(g, x, y, s, a = 0, col = PK.white) {
  g.save(); g.translate(x, y); g.rotate(a * pkD); pkPoly(g, [0, -s, s * 0.13, -s * 0.7, s * 0.14, -s * 0.28, s, s * 0.12, s, s * 0.3, s * 0.14, s * 0.12, s * 0.1, s * 0.62, s * 0.4, s * 0.84, s * 0.4, s, 0, s * 0.88, -s * 0.4, s, -s * 0.4, s * 0.84, -s * 0.1, s * 0.62, -s * 0.14, s * 0.12, -s, s * 0.3, -s, s * 0.12, -s * 0.14, -s * 0.28, -s * 0.13, -s * 0.7], col, '#000', 1.5); g.restore();
}
