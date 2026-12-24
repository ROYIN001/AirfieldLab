// The cockpit screens without a browser: the pure files with the drawing files behind them, evaluated as in the page (strict mode, one
// scope), and a stand-in for a 2D context that keeps what is drawn, in the units of the whole screen. For tests only.
import fs from 'node:fs';
import { PURE } from '../harness.mjs';

const at = (p) => new URL('../../' + p, import.meta.url), DRAW = fs.readdirSync(at('src/')).filter((f) => /^8[123]-panel-.*\.js$/.test(f)).sort();
export const CARDS = Object.fromEntries(fs.readdirSync(at('data/aircraft')).map((f) => [f.replace('.json', ''), JSON.parse(fs.readFileSync(at('data/aircraft/' + f), 'utf8'))]));
// a world of its own: AC, FIELD and the runway in use are not those of the harness. There is no document in Node: a name of the DOM at the top level of a file throws here
export const K = new Function('"use strict";\n' + PURE.concat(DRAW).map((f) => fs.readFileSync(at('src/' + f), 'utf8')).join('\n') + `
return { PANELS, PK, PK_BAND, PN_TYPE, PN_ENG, PN_RANGES, panelState, pnBugs, pnFixedN, Flight, setAircraft, setActiveRunway, SCENARIOS, FIELD, AC, RWY_END, RUNWAYS, DVOR, FT, KT, NM, DEG, RAD, G0, aWarnAt, magHeading, wrapPi, wrap360, eulerToQ, qToR, rwyToNED, CIRCUIT_AIP, CIRCUIT_TYPES,
  pkText, pkRoll, pkTape, pkVsi, pkRose, pkDev, pkCourse, pkBank, pkFD, pkAttitude, pkArcGauge, pkBarGauge, pkMap, pkWind, pkHdg, pkEase, pkStill, pkPanel, gnIas, gnFlapLit, gxBands,
  AB, ABP, AB_FIX, abModes, abMemo, abWarn, abSpeeds };`)();

// every coordinate, angle, size and colour must be a number or a colour a canvas takes; save and restore must pair
const COLOR = /^(#[0-9a-f]{3}([0-9a-f]{3})?|rgba?\([\d., ]+\))$/i;
export class Ink {
  constructor() { this.ops = []; this.st = []; this.m = [1, 0, 0, 1, 0, 0]; this.s = { fillStyle: '#000', strokeStyle: '#000', lineWidth: 1, globalAlpha: 1, font: '10px x', textAlign: 'start', textBaseline: 'alphabetic', clips: 0, lineJoin: 'miter' }; this.p = []; this.grad = 0; this.canvas = { width: 1, height: 1 }; }
  num(...v) { for (const x of v) if (typeof x !== 'number' || !Number.isFinite(x)) throw new Error('not a finite number: ' + JSON.stringify(v)); }
  at(x, y) { const m = this.m; return [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]]; }
  save() { this.st.push([this.m.slice(), { ...this.s }]); }
  restore() { if (!this.st.length) throw new Error('restore without save'); [this.m, this.s] = this.st.pop(); }
  translate(x, y) { this.num(x, y); [this.m[4], this.m[5]] = this.at(x, y); }
  rotate(a) { this.num(a); const [A, B, C, D] = this.m, c = Math.cos(a), s = Math.sin(a); this.m[0] = A * c + C * s; this.m[1] = B * c + D * s; this.m[2] = C * c - A * s; this.m[3] = D * c - B * s; }
  scale(x, y) { this.num(x, y); this.m[0] *= x; this.m[1] *= x; this.m[2] *= y; this.m[3] *= y; }
  setLineDash(a) { this.num(...a); }
  beginPath() { this.p = []; }
  moveTo(x, y) { this.num(x, y); this.p.push([this.at(x, y)]); }
  lineTo(x, y) { this.num(x, y); if (!this.p.length) this.p.push([]); this.p[this.p.length - 1].push(this.at(x, y)); }
  rect(x, y, w, h) { this.num(x, y, w, h); this.p.push([this.at(x, y), this.at(x + w, y), this.at(x + w, y + h), this.at(x, y + h)]); }
  arc(x, y, r, a0, a1, ccw = false) { this.num(x, y, r, a0, a1); if (r < 0) throw new Error('a circle of negative radius'); let d = a1 - a0; if (Math.abs(d) >= 2 * Math.PI) d = Math.sign(d) * 2 * Math.PI; else if (ccw && d > 0) d -= 2 * Math.PI; else if (!ccw && d < 0) d += 2 * Math.PI; const P = []; for (let i = 0; i <= 24; i++) P.push(this.at(x + r * Math.cos(a0 + d * i / 24), y + r * Math.sin(a0 + d * i / 24))); P.round = { c: this.at(x, y), r, a0, a1 }; this.p.push(P); }
  closePath() {}
  clip() { this.s.clips++; }
  paint(k, col, more) { if (typeof col === 'string' ? !COLOR.test(col) : !col.stops) throw new Error('not a colour: ' + col); this.num(this.s.globalAlpha, this.s.lineWidth); this.ops.push({ k, col, al: this.s.globalAlpha, clips: this.s.clips, ...more }); }
  fill() { this.paint('fill', this.s.fillStyle, { path: this.p }); }
  stroke() { this.paint('stroke', this.s.strokeStyle, { path: this.p, lw: this.s.lineWidth }); }
  fillRect(x, y, w, h) { this.num(x, y, w, h); this.paint('fill', this.s.fillStyle, { path: [[this.at(x, y), this.at(x + w, y), this.at(x + w, y + h), this.at(x, y + h)]], box: [...this.at(x, y), w, h] }); }
  strokeRect(x, y, w, h) { this.num(x, y, w, h); this.paint('stroke', this.s.strokeStyle, { path: [[this.at(x, y), this.at(x + w, y), this.at(x + w, y + h), this.at(x, y + h)]], lw: this.s.lineWidth, box: [...this.at(x, y), w, h] }); }
  measureText(t) { const w = 0.602 * this.px() * t.length; return { width: w, actualBoundingBoxLeft: -w * 0.35, actualBoundingBoxRight: w * 0.65 }; }
  px() { const m = /([\d.]+)px/.exec(this.s.font); this.num(+m[1]); return +m[1]; }
  strokeText() {}
  // pieces of one figure ("109", ".", "30") that stand one after the other are put together again
  fillText(t, x, y, max = Infinity) {
    this.num(x, y); if (typeof t !== 'string') throw new Error('text is ' + typeof t); if (/NaN|undefined|null|Infinity/.test(t)) throw new Error('text ' + t); if (!t) return;
    const px = this.px(), w = Math.min(max, 0.602 * px * t.length), [X, Y] = this.at(x, y), al = this.s.textAlign, x0 = al === 'left' ? X : al === 'right' ? X - w : X - w / 2, L = this.ops[this.ops.length - 1], a = Math.atan2(this.m[1], this.m[0]);
    if (L && L.k === 'text' && L.al0 === 'left' && al === 'left' && Math.abs(L.y - Y) < 0.01 && L.col === this.s.fillStyle && L.px === px && (/[.:]$/.test(L.t) || /^[.:]$/.test(t)) && X >= L.x0 && X - L.x1 < px * 0.6) { L.t += t; L.x1 = Math.max(L.x1, x0 + w * (t.length === 1 ? 0.6 : 1)); return; }
    this.paint('text', this.s.fillStyle, { t, x: X, y: Y, px, a, x0, x1: x0 + w, al0: al });
  }
  createLinearGradient(...v) { this.num(...v); this.grad++; return { stops: [], addColorStop(o, c) { if (!(o >= 0 && o <= 1) || !COLOR.test(c)) throw new Error('colour stop ' + o + ' ' + c); this.stops.push([o, c]); } }; }
  createRadialGradient(...v) { return this.createLinearGradient(...v); }
  drawImage() { throw new Error('no picture to copy in this test'); }
}
for (const k of ['fillStyle', 'strokeStyle', 'lineWidth', 'globalAlpha', 'font', 'textAlign', 'textBaseline', 'lineJoin']) Object.defineProperty(Ink.prototype, k, { set(v) { this.s[k] = v; }, get() { return this.s[k]; } });

// a screen drawn on a fresh stand-in; mem: its memory, for a second picture
export function draw(id, S, mem = {}) {
  const g = new Ink(); K.PANELS[id].draw(g, S, mem); if (g.st.length) throw new Error(`${id}: ${g.st.length} save without restore`);
  g.texts = g.ops.filter((o) => o.k === 'text'); g.has = (t, o = {}) => g.texts.some((q) => (t instanceof RegExp ? t.test(q.t) : q.t === t) && (!o.col || q.col === o.col)); g.find = (t) => g.texts.find((q) => (t instanceof RegExp ? t.test(q.t) : q.t === t)); return g;
}
// a flight of a type and its panelState, stepped t seconds with the state read at the screens' own pace
export function fly(type, { t = 0, end = '21R', opt = {}, o = {} } = {}) {
  K.setAircraft(CARDS[type]); K.setActiveRunway(end); const fl = new K.Flight({ seed: 5, dist: 5500, wind: K.SCENARIOS.calm, ...opt }), O = { type, card: CARDS[type], ...o }; let S = K.panelState(fl, O);
  const run = (s) => { for (let i = 1; i <= Math.round(s * 240); i++) { fl.tick(1 / 240); if (i % 12 === 0) S = K.panelState(fl, O); } return S = K.panelState(fl, O); }; run(t);
  return { fl, run, get S() { return S; }, O, see: () => (S = K.panelState(fl, O)) };
}
// the aircraft put at another attitude where it is (degrees), the instruments' lags at rest
export function pose(F, phi, theta, psi = F.fl.ac.air.psi * K.RAD) {
  const ac = F.fl.ac, q = K.eulerToQ(phi * K.DEG, theta * K.DEG, psi * K.DEG); for (let i = 0; i < 4; i++) ac.x[6 + i] = q[i]; ac.updateAir(0); return F;
}
