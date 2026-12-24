// ───────────────────────── Cb and TCU: towers with an anvil, rain and lightning, drawn ─────────────────────────
// Plan P7 (docs/research/04-weather.md §5.2, §7.2, §8.2). Which storms stand where comes from cloudScene; their body (cbBody), heaps (cbNoise) and lightning
// (cbFlash, CbFlashGate) from 13-clouds.js; this file draws them. three.js is used inside functions only.
//
// The storms are drawn first, into a small picture of their own (CbTowers.draw), and only when something in it changed: the camera, the size, the light or the
// lightning. One hull a cell (cbHull) holds the tower, the anvil and the rain, so only the pixels it covers cost anything. In it the line of sight is followed
// through the distance to the surface of the cloud (cbMap): long steps outside, short ones where the edge begins, and between two steps the edge counts as straight and
// its depth is worked out exactly. So few steps do, and there is no random shift that would crawl while the eye moves. The light is worked out once a pixel, at
// the mean depth of what the eye sees: how open that place is toward the sun over 170, 700 and 2,600 m and upward over 420 and 1,800 m, times the sunlight and the light
// of the sky at its height. So a top is still in the sun when the ground is not. Then the haze over the distance, as everywhere on the page, but darker where it stands in the shade of the
// storm itself (cbDim): 12 km off in 13 km of visibility hardly anything else of a storm comes through to the eye near the horizon.
// One full-screen sheet lays that picture on the page's, with the depth of the cloud; the layers (41-clouds.js) and the lights (60-lights.js) read it too.
//
// Readings of a texture for a pixel of the small picture (counted in the shader by test/cb.test.mjs; the haze's not counted):
//   a step         3 near a Cb (2 of the heaps, 1 of the anvil), 1 far from it; near a TCU 2, far from it 0; at most CB_N steps
//   the light      at most 14 near a Cb, 8 near a TCU, once
//   the rain       5
// and for a pixel of the page's 2, with the sky behind it where there is a storm; a layer reads the same 2 again.
//
// The numbers of the shape, the light and the rain in the shaders below are ค่าประมาณ, set by eye.
const CB_STEPS = { layers: { CB_N: 36 }, volume: { CB_N: 52 } };   // most steps along a line of sight
const CB_PIXELS = { layers: 0.35e6, volume: 0.9e6 };               // most pixels of the storms' own picture; at most half the width and height of the page's
const CB_LIT = 6, CB_LIT_TOP = 16000;                              // the light is worked out at so many heights, from the ground to here, m

// Bangkok's light on the foot of a storm at night; the lightning: light at its middle (page radiance) and how far across the tower it goes, in r_m (ค่าประมาณ)
const CB_CITY = [0.014, 0.0098, 0.0058], CB_FLASH = { light: 0.6, across: 0.45 };

const CB_FRAG = /* glsl */`
layout(location = 0) out vec4 outColor; layout(location = 1) out vec4 outDist;
varying vec3 vWP;
uniform sampler3D uVol;
uniform vec4 uA, uB, uC;                              // celA, celB, celC of cloudPack
uniform vec4 uT[${CB_TOWERS}]; uniform vec2 uShear; uniform float uPix;     // cbBody; the angle of a pixel
uniform vec3 uSunH[${CB_LIT}], uAmbH[${CB_LIT}], uCity; uniform vec4 uFlash;
float gHeap, gAnvil, gUp;                             // the last place cbMap looked at: the heaps there, 0 in a fold … 1; how much of it is anvil, and m of anvil above
float smin(float a, float b, float k) { float h = max(k - abs(a - b), 0.0) / k; return min(a, b) - 0.25 * k * h * h; }
// Metres to the surface of the cloud (below 0 inside) at p, m from the middle of the cell and above the ground. soft: over how many metres the edge
// thickens; dens: extinction inside, 1/m. pix: width of a pixel there, m; 0 leaves the heaps out
float cbMap(vec3 p, float pix, out float soft, out float dens) {
  float H = uB.y - uB.x, h = clamp((p.y - uB.x) / H, 0.0, 1.0), R = uA.z, d = 1e9, wide = uB.w > 0.0 ? 1.0 + 0.22 * smoothstep(0.5, 0.95, h) : 1.0;
  vec3 q = p; q.xz -= uShear * h * h;
  for (int i = 0; i < ${CB_TOWERS}; i++) {
    vec4 T = uT[i]; float u = clamp((q.y - uB.x) / (T.w - uB.x), 0.0, 1.0), r = T.z * (1.0 - 0.15 * u) * wide;
    d = smin(d, length(vec3(q.x - T.x, q.y - clamp(q.y, uB.x, max(T.w - r, uB.x)), q.z - T.y)) - r, 0.12 * R);
  }
  float ice = uB.w > 0.0 ? smoothstep(0.5, 0.8, h) : 0.0;
  soft = 50.0; dens = 0.03;
  if (uB.w > 0.0) {                                   // the anvil: flat on top, thickest over the tower, thinner and thinner the way the upper wind blows, with threads along it
    float L0 = length(uC.xy), R0 = uB.w; vec2 w = uC.xy / L0, a = vec2(dot(p.xz, w), dot(p.xz, vec2(-w.y, w.x)));
    float n = textureLod(uCldTex, a / vec2(55000.0, 18000.0) + uA.w, 2.5).a - 0.5, e = length(vec2(a.x - L0, a.y * 1.25)) / R0 + 0.3 * n, far = clamp(length(p.xz - uShear) / (L0 + R0), 0.0, 1.0);
    float yt = uB.y - 700.0 - 300.0 * far * far, yb = yt - mix(uB.y - uB.z, 450.0, sqrt(far)) - 900.0 * n;
    float da = max(max(yb - p.y, p.y - yt), (e - 1.0) * R0 * 0.5);
    float k = smoothstep(-300.0, 700.0, d - da);      // how much of the place is the anvil's
    gUp = max(yt - p.y, 0.0); d = smin(d, da, 1200.0); soft = mix(mix(50.0, 160.0, ice), mix(140.0, 420.0, smoothstep(100.0, 700.0, yt - p.y)), k); dens = mix(mix(0.03, 0.012, ice), 0.004, k); gAnvil = k;
  } else gAnvil = 0.0;
  gHeap = 0.6; float foot = uB.x;                     // the base, a little ragged
  if (pix > 0.0 && d < 1800.0) {
    float n1 = smoothstep(0.3, 0.88, textureLod(uVol, p / (3.6 * R) + uA.w, log2(max(pix * 18.0 / R, 1.0))).r), n2 = smoothstep(0.2, 0.95, textureLod(uVol, vec3(p.x + 0.6 * p.y, p.y - 0.6 * p.x, p.z) / (0.6 * R), log2(max(pix * 107.0 / R, 1.0))).r);
    d += (mix(0.2, uB.w > 0.0 ? 0.3 : 0.34, smoothstep(0.05, 0.4, h)) * R * (1.0 - n1) + 0.095 * R * (1.0 - n2)) * mix(1.0, 0.45, ice); gHeap = 0.4 * n1 + 0.6 * n2; foot += 110.0 * (1.0 - n2);
  } else if (pix > 0.0) d += 0.1 * R; else d += 0.13 * R;
  // the sides of the foot thicken over some hundred metres, as rain and shreds hang round it: cut off sharp, it stood on the horizon as a grey card. The base itself stays where it is reported
  float low = 1.0 - smoothstep(200.0, 2200.0, p.y - uB.x), z = foot - p.y; soft = mix(soft, 700.0, low); dens = mix(dens, 0.005, low);
  return max(d, clamp(z, -25.0, 25.0) * (soft / 50.0 - 1.0) + z);
}
float cbMap(vec3 p, float pix) { float a, b; return cbMap(p, pix, a, b); }
vec2 cbTube(vec2 o, vec2 d, vec2 c, float r) {        // where a level line goes through a circle
  vec2 m = o - c; float a = max(dot(d, d), 1e-9), b = dot(m, d), k = b * b - a * (dot(m, m) - r * r); if (k <= 0.0) return vec2(1e9, -1e9);
  k = sqrt(k); return vec2(-b - k, -b + k) / a;
}
vec3 cbAt(vec3 a[${CB_LIT}], float y) { float x = clamp(y / ${(CB_LIT_TOP / (CB_LIT - 1)).toFixed(1)}, 0.0, ${(CB_LIT - 1.001).toFixed(3)}); int i = int(x); return mix(a[i], a[i + 1], x - float(i)); }
// The share of the light of the point v (from the eye) that comes through the haze
float cbPathT(vec3 v) {
  #ifdef USE_SKYLUT
  return skyPathT(cameraPosition.y, v).g;
  #else
  return exp(-hazeDepth(uBetaSky, cameraPosition.y, v) - pow(length(v) / 24000.0, 2.0));
  #endif
}
// The share of the way to the sun from p, o m across from the middle of the cell, that meets the anvil; l: m across for each m up toward the sun
float cbUnder(float y, vec2 o, vec2 l) { return uB.w > 0.0 ? 1.0 - smoothstep(0.5, 1.1, length(o + l * max(uB.z + 1200.0 - y, 0.0) - uC.xy) / uB.w) : 0.0; }
// How open the place p of the page is to the sun: 0 in the shade of the tower, half in that of the anvil, as cbSun has it for the ground (30-render.js)
float cbOpen(vec3 p) {
  vec2 o = p.xz - uA.xy, l = uSunW.xz / max(uSunW.y, 0.02);
  float y0 = max(uB.x - p.y, 0.0), y = clamp(-dot(o, l) / max(dot(l, l), 1e-4), y0, max(y0, uB.y - 0.3 * uA.z - p.y)), k = smoothstep(0.6, 1.1, length(o + l * y) / uA.z);
  return k * (1.0 - 0.5 * cbUnder(p.y, o, l));
}
// What a storm takes from the haze c before it: air in the shade of a tower does not shine, and that is what makes the rain and the foot of a storm dark from far off, where hardly any
// light of their own comes through. The way to the point s m off is cut into six, each part counts by its share of the haze that is seen, and dark is what stands in the shade of the
// storm or near it, where the storm fills half the sky. At most 0.36 of the light goes, the rest is that of the whole sky and so greyer than a low sun's (ค่าประมาณ); nothing at night
vec3 cbDim(vec3 c, vec3 d, float s, float mid) {
  float T = 1.0, a = 0.0, day = smoothstep(-0.02, 0.06, uSunW.y);
  for (int i = 0; i < 6; i++) {
    float t = s * (float(i) + 1.0) / 6.0, k = cbPathT(d * t); vec3 p = cameraPosition + d * (t - s / 12.0);
    a += (T - k) * (1.0 - cbOpen(p) * (0.5 + 0.5 * smoothstep(0.8, 2.2, length(p.xz - uA.xy) / uA.z))); T = k;
  }
  a *= 0.36 * mid * day / max(1.0 - T, 1e-3); return (1.0 - a) * mix(c, vec3(dot(c, vec3(0.2126, 0.7152, 0.0722))), 1.6 * a);
}
// The storm c before the sky, whose light is s. Low over the horizon the haze leaves a storm little contrast of its own, and the tone curve presses that little into the white of the sky.
// So it gets more, as a cloud of a layer does (skyBesideK, 39-skylut.js), the more the less it has: what is darker than the sky by the share k, for the rain and the foot, what is brighter
// a little. But a tower that a low sun lights from behind the eye is many times brighter than the sky, and was burnt to one white: there its brightness over the sky's grows more
// slowly. All of it is ค่าประมาณ
vec3 cbBeside(vec3 c, float s, float k) {
  float x = log(max(dot(c, vec3(0.2126, 0.7152, 0.0722)), 1e-6) / max(s, 1e-6)), low = (1.0 - smoothstep(0.1, 0.4, uSunW.y)) * smoothstep(-0.12, 0.0, uSunW.y), a = abs(x);
  return c * exp(x < 0.0 ? (3.2 - 1.9 * low) * k * max(x, -1.6) / (1.0 + 7.0 * a) : mix(3.0 * x / (1.0 + 12.0 * a) * smoothstep(0.1, 0.4, uSunW.y), -0.45 * min(x, 3.0), low));
}
void main() {
  vec3 d = normalize(vWP - cameraPosition), eye = cameraPosition, o = vec3(eye.x - uA.x, eye.y, eye.z - uA.y);
  float dy = abs(d.y) < 1e-6 ? 1e-6 : d.y, ground = d.y < 0.0 ? -eye.y / dy : 1e9;
  // the part of the line in the tower and in the anvil, each a drum
  vec2 y0 = (vec2(0.0, uB.y) - o.y) / dy, a = cbTube(o.xz, d.xz, vec2(0.0), uA.z * 1.4); a = vec2(max(a.x, min(y0.x, y0.y)), min(a.y, max(y0.x, y0.y)));
  if (uB.w > 0.0) { vec2 y1 = (uB.zy + vec2(-600.0, 0.0) - o.y) / dy, b = cbTube(o.xz, d.xz, uC.xy, uB.w * 1.2); b = vec2(max(b.x, min(y1.x, y1.y)), min(b.y, max(y1.x, y1.y))); if (b.x < b.y) a = a.x < a.y ? vec2(min(a.x, b.x), max(a.y, b.y)) : b; }
  a = vec2(max(a.x, 0.0), min(a.y, ground)); if (a.x >= a.y) discard;
  #ifdef USE_SKYLUT
  vec3 sky = skyDome(max(d.y, 0.004), skyAz(d));
  #else
  vec3 sky = hzFogColor(d);
  #endif
  float skyY = dot(sky, vec3(0.2126, 0.7152, 0.0722)), mid = 1.0 - 0.7 * smoothstep(0.25, 1.05, abs(o.x * d.z - o.z * d.x) / (length(d.xz) * uA.z));   // mid: 1 where the look goes through the middle of the cell, less toward its sides
  // ── the cloud: steps as long as the way to its surface, short ones inside; between two the edge is taken as straight and its depth worked out exactly
  float t = a.x, T = 1.0, e0 = 0.0, g0 = 0.0, s0 = t, at = 0.0;
  for (int i = 0; i < CB_N; i++) {
    float soft, dens, pix = uPix * t, m = cbMap(o + d * t, pix, soft, dens), w = soft + 1.6 * pix, e1 = 0.5 - m / w;
    if (i > 0 && max(e0, e1) > 0.0) {
      vec2 e = vec2(e0, e1), g = mix(0.5 * e * e, e - 0.5, step(1.0, e)) * step(0.0, e); float de = e1 - e0;
      float k = T * (1.0 - exp(-0.5 * (g0 + dens) * (t - s0) * (abs(de) > 1e-3 ? (g.y - g.x) / de : clamp(e0, 0.0, 1.0))));
      at += k * mix(s0, t, e0 < 0.0 ? 0.5 - 0.5 * e0 / de : 0.5); T -= k;
    }
    if (T < 0.02 || t >= a.y) break;
    e0 = e1; g0 = dens; s0 = t;
    float late = float(i) / float(CB_N); t = min(t + max(max(m > 0.5 * w ? 0.5 * m : 0.4 * w, 1.2 * pix), (a.y - t) * late * late * late / float(CB_N - i)), a.y);   // a line that runs along a tower would spend its steps there and miss the anvil behind: the last ones are longer
  }
  float alpha = 1.0 - T; at = alpha > 0.0 ? at / alpha : a.y; if (T < 0.03) { alpha = 1.0; T = 0.0; }
  vec3 col = vec3(0.0), L = uSunW;
  if (alpha > 0.002) {
    vec3 p = o + d * at; float pix = max(uPix * at, 1.0);
    cbMap(p, pix); float heap = smoothstep(0.2, 0.8, gHeap), veil = gAnvil, over = gUp;
    // toward the sun and straight up: how open the place is over a short, a middle and a long way
    vec3 s = vec3(cbMap(p + L * 170.0, pix) / 170.0, cbMap(p + L * 700.0, 60.0) / 700.0, cbMap(p + L * 2600.0, 0.0) / 2600.0);
    float ct = dot(d, L), back = smoothstep(-0.6, 0.5, ct), far = smoothstep(-0.9, 0.7, s.y) * smoothstep(-0.7, 0.4, s.z);
    float lit = mix(clamp(0.42 + 0.42 * s.x, 0.0, 1.0) * far, (0.18 + 0.82 * smoothstep(-1.5, 1.4, s.x)) * (0.16 + 0.84 * far), 1.0 - back);   // on the side toward the sun the walls of a dent light it: with no light in it a tower had black eyes
    float open = 0.5 * smoothstep(-1.0, 1.0, cbMap(p + vec3(0.0, 420.0, 0.0), pix) / 420.0) + 0.5 * smoothstep(-0.9, 0.6, cbMap(p + vec3(0.0, 1800.0, 0.0), 0.0) / 1800.0);
    // the anvil takes some of the sunlight of the lower tower; higher up more comes in from beside it
    vec3 sun = cbAt(uSunH, p.y) * (1.0 - 0.6 * cbUnder(p.y, p.xz, L.xz / max(L.y, 0.02)) * (1.0 - 0.7 * smoothstep(0.2, 0.7, (p.y - uB.x) / (uB.y - uB.x))) * (1.0 - veil)), amb = cbAt(uAmbH, p.y);
    float rim = (0.3 * pow(max(ct, 0.0), 8.0) + 1.4 * pow(max(ct, 0.0), 60.0)) * T * far;
    col = sun * ${cldF(CLOUD_LIT.face)} * (lit * (0.4 + 0.6 * heap) + rim + mix(0.015 + 0.045 * open, 0.9 * max(L.y, 0.25) / (1.0 + 0.0011 * over), veil)) + amb * mix(mix(0.12, 0.75, open), 0.7, veil) * (0.6 + 0.4 * heap) + uCity * exp(-(p.y - uB.x) / 2500.0) * (0.4 + 0.6 * (1.0 - open));
    col *= mix(mix(0.45, 0.25, back), 1.0, smoothstep(0.0, mix(1800.0, 2600.0, back), p.y - uB.x));   // the foot stands in the shade of all that is over it, most of all on the side away from the sun (back 1)
    vec3 f = p - uFlash.xyz; col += ${CB_FLASH_RGB} * uFlash.w * (0.35 + 0.65 * heap) / pow(1.0 + dot(f, f) / 4.0e6, 2.0);
    #ifdef USE_SKYLUT
    vec3 Tr = skyPathT(eye.y, d * at); col = cbBeside(cbDim(skyFog(d * at, Tr), d, at, mid) * (1.0 - Tr) + col * Tr, skyY, 1.0 - 0.9 * smoothstep(300.0, 3500.0, p.y - uB.x));
    #else
    col = cbBeside(mix(cbDim(sky, d, at, mid), col, cbPathT(d * at)), skyY, 1.0 - 0.9 * smoothstep(300.0, 3500.0, p.y - uB.x));
    #endif
  }
  // ── the rain: a curtain from the base to the ground, before the cloud where the line meets it first
  float ra = 0.0, rat = at; vec3 rc = vec3(0.0);
  if (uC.z > 0.5) {
    vec2 r = cbTube(o.xz, d.xz, uShear * -0.3, 0.85 * uA.z), y1 = (vec2(0.0, uB.x + 150.0) - o.y) / dy; r = vec2(max(max(r.x, min(y1.x, y1.y)), 0.0), min(min(r.y, max(y1.x, y1.y)), min(ground, alpha > 0.97 ? at : 1e9)));
    if (r.y > r.x) {
      float tau = 0.0, w = (r.y - r.x) / 5.0;
      for (int i = 0; i < 5; i++) {
        vec3 p = o + d * (r.x + (float(i) + 0.5) * w); vec2 x = p.xz + uShear * 0.3; float k = 1.0 - dot(x, x) / (0.7225 * uA.z * uA.z);
        tau += k * smoothstep(0.35, 0.85, textureLod(uCldTex, (p.xz + uA.xy + vec2(0.35, 0.2) * p.y) / 9000.0, 1.0).a + 0.45 * k) * w;
      }
      ra = 1.0 - exp(-0.0012 * tau); rat = r.x + 0.35 * (r.y - r.x); vec3 p = o + d * rat;
      rc = cbAt(uAmbH, p.y) * 0.12 + cbAt(uSunH, p.y) * (0.004 + 0.2 * smoothstep(0.5, 1.0, cbOpen(eye + d * r.x)) * (1.0 - smoothstep(0.08, 0.3, L.y))) + uCity * 0.6;   // a low sun behind the eye lights it; a high one stands over the cloud
      #ifdef USE_SKYLUT
      vec3 Tr = skyPathT(eye.y, d * rat); rc = cbBeside(cbDim(skyFog(d * rat, Tr), d, rat, mid) * (1.0 - Tr) + rc * Tr, skyY, 1.0);
      #else
      rc = cbBeside(mix(cbDim(sky, d, rat, mid), rc, cbPathT(d * rat)), skyY, 1.0);
      #endif
    }
  }
  float sum = ra + (1.0 - ra) * alpha; if (sum < 0.003) discard;
  float wr = rat < at ? ra : ra * (1.0 - alpha), wc = sum - wr;      // the nearer of the two lies over the other
  col = (rc * wr + col * wc) / sum; float dist = (rat * wr + at * wc) / sum;
  col *= uCbOn.w; outColor = vec4(sqrt(col / (1.0 + col)) * sum, sum); outDist = vec4(sqrt(min(dist / CB_FAR, 1.0)) * sum, 0.0, 0.0, sum);   // as cbRead takes them (30-render.js)
}`;

// The storms' picture on the page's: once a pixel, behind everything nearer (its depth is that of the cloud). A layer of cloud takes them into its own colour
// where they stand before it (41-clouds.js), so it may be drawn first
const CB_LAY_FRAG = /* glsl */`
varying vec3 vRay; uniform vec4 uCam;                 // the axis of the camera; its projection
uniform vec2 uProj;
void main() {
  float dist; vec3 d = normalize(vRay); vec4 c = cbPixel(d, dist);
  // the glow of its lightning in the sky beside it: laid over a dark sky, by how much brighter it is
  if (uCbFl.w > 0.0) { vec3 g = cbGlow(d); float k = (1.0 - exp(-10.0 * g.b * toneMappingExposure)) * (1.0 - c.a), a = c.a + k; if (a > 0.003) c = vec4(c.rgb * c.a / a + g, a); if (dist < 1.0) dist = 5.0e4; }
  if (c.a < 0.003) discard;
  float z = max(dist * dot(d, uCam.xyz), 1.0); gl_FragDepth = clamp(0.5 + 0.5 * (uProj.y / z - uProj.x), 0.0, 1.0);
  gl_FragColor = c;
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_SKYLUT
  gl_FragColor.rgb += skyDither();
  #endif
}`;

const CB_VERT = /* glsl */`
uniform vec4 uA, uB, uC; varying vec3 vWP;
void main() {
  float y = position.y, r = y > 0.5 ? max(uB.w * 1.25, uA.z * 1.4) : uA.z * 1.4;
  vWP = vec3(uA.x + position.x * r + uC.x * y, uB.y * y, uA.y + position.z * r + uC.y * y);
  gl_Position = projectionMatrix * viewMatrix * vec4(vWP, 1.0);
}`;

// A solid that holds a cell: from a ring round its foot to a ring round its anvil, and so is the rain. Unit ring points; the vertex shader puts them round the cell
function cbHull(n = 24) {
  const pos = [], idx = []; for (let i = 0; i < n; i++) { const a = (2 * Math.PI * i) / n; pos.push(Math.cos(a), 0, Math.sin(a), Math.cos(a), 1, Math.sin(a)); const p = 2 * i, q = (2 * i + 2) % (2 * n); idx.push(p, p + 1, q, q, p + 1, q + 1); }
  for (let i = 1; i < n - 1; i++) idx.push(0, 2 * i, 2 * i + 2, 1, 2 * i + 3, 2 * i + 1);
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setIndex(idx); return g;
}

class CbTowers {
  // group: where the picture of the storms is laid on the page's (CloudSystem.cells)
  constructor(renderer, group, { look, lut }) {
    this.renderer = renderer; this.look = look; this.lut = lut; this.cells = []; this.target = null; this.key = ''; this.gate = new CbFlashGate(); this.apn = new THREE.Vector4();
    this.calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;   // read at every picture: it may change while the page is open
    this.lay = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.ShaderMaterial({
      name: 'cb', transparent: true, depthWrite: false, fog: false, defines: lut ? { USE_SKYLUT: '' } : {},
      uniforms: { uInv: { value: new THREE.Matrix4() }, uCam: { value: new THREE.Vector4() }, uProj: { value: new THREE.Vector2() }, ...SU },
      vertexShader: 'uniform mat4 uInv; varying vec3 vRay; void main() { vRay = (uInv * vec4(position.xy, 0.0, 1.0)).xyz; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: GLSL_PRELUDE + (lut ? SKY_READ_GLSL() : '') + CLOUD_LOOK_GLSL + CB_LAY_FRAG,
    }));
    this.lay.frustumCulled = false; this.lay.visible = false; this.lay.renderOrder = 1; group.add(this.lay);
    // a lost context takes their picture with it: there is nothing left to dispose of, and draw() makes and draws a new one before the next picture of the page
    renderer.domElement.addEventListener('webglcontextrestored', () => { this.key = ''; this.target = null; });
  }
  make() {   // the parts only a storm needs, made with the first one
    const S = CB_NOISE, vol = new THREE.Data3DTexture(cbNoise(), S, S, S), v4 = () => ({ value: new THREE.Vector4() }), v3s = () => ({ value: Array.from({ length: CB_LIT }, () => new THREE.Vector3()) });
    vol.format = THREE.RedFormat; vol.wrapS = vol.wrapT = vol.wrapR = THREE.RepeatWrapping; vol.magFilter = THREE.LinearFilter; vol.minFilter = THREE.LinearMipmapLinearFilter; vol.generateMipmaps = true; vol.unpackAlignment = 1; vol.needsUpdate = true;
    const geo = cbHull(), own = this.own = { uVol: { value: vol }, uPix: { value: 1e-3 }, uSunH: v3s(), uAmbH: v3s(), uCity: { value: new THREE.Vector3() }, ...(this.lut ? { uSkyAPn: { value: this.apn } } : {}) };
    this.scene = new THREE.Scene();
    this.hulls = Array.from({ length: CLOUD_MAX }, (_, i) => {
      const mat = new THREE.ShaderMaterial({
        name: 'cb-march', glslVersion: THREE.GLSL3, side: THREE.BackSide, transparent: true, depthTest: false, depthWrite: false, fog: false, toneMapped: false,
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendEquation: THREE.AddEquation, defines: { ...CB_STEPS[this.look], ...(this.lut ? { USE_SKYLUT: '' } : {}) },
        uniforms: { ...SU, ...own, uA: { value: SU.uCbA.value[i] }, uB: { value: SU.uCbB.value[i] }, uC: { value: SU.uCbC.value[i] }, uT: { value: Array.from({ length: CB_TOWERS }, () => new THREE.Vector4()) }, uShear: { value: new THREE.Vector2() }, uFlash: v4() },
        vertexShader: CB_VERT, fragmentShader: GLSL_PRELUDE + (this.lut ? SKY_READ_GLSL() : '') + CB_FRAG,
      });
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; this.scene.add(mesh); return { mesh, u: mat.uniforms };
    });
  }
  set(cells) {
    this.cells = cells; this.key = ''; this.lay.visible = cells.length > 0; SU.uCbN.value = cells.length;
    if (!cells.length) { SU.uCbOn.value.z = 0; SU.uCbFl.value.w = 0; SU.uCbTex.value = SU.uCbDist.value = null; this.target?.dispose(); this.target = null; return; }
    if (!this.hulls) this.make();
    const P = cloudPack({ layers: [], cells });
    this.hulls.forEach((h, i) => {
      const c = cells[i]; h.mesh.visible = !!c; ['A', 'B', 'C'].forEach((k) => SU['uCb' + k].value[i].set(...P['cel' + k].slice(4 * i, 4 * i + 4)));
      h.u.uFlash.value.set(0, 0, 0, 0); if (!c) return;
      h.body = cbBody(c); h.body.t.forEach((t, k) => h.u.uT.value[k].set(...t)); h.u.uShear.value.set(...h.body.shear);
    });
  }
  // The light on the storms at every height, as CloudSystem.light has it; night: 0…1
  light(at, night) {
    if (!this.cells.length) return;
    const L = Array.from({ length: CB_LIT }, (_, i) => at((i * CB_LIT_TOP) / (CB_LIT - 1))), lum = (c) => 0.2126 * c[0] + 0.7152 * c[1] + 0.0722 * c[2];
    // Once the sun has left the ground its light up there is a red with a hard lower edge, and a tower looks like fire on a grey column. The eye sees less of it through all the light
    // the cloud scatters inside itself: the edge is spread over the heights beside it, and the colour goes two fifths of the way to its own grey (both ค่าประมาณ)
    const dusk = 1 - Math.min(1, lum(L[0].sun) / Math.max(0.05 * lum(L[CB_LIT - 1].sun), 1e-9));
    let most = 0; this.key = '';
    for (let i = 0; i < CB_LIT; i++) {
      const a = L[i].amb.map((c) => (c / Math.PI) * 0.95), near = L[i].sun.map((c, k) => c + 0.25 * dusk * (L[Math.max(i - 1, 0)].sun[k] + L[Math.min(i + 1, CB_LIT - 1)].sun[k] - 2 * c)), g = lum(near), sun = near.map((c) => c + 0.4 * dusk * (g - c));
      this.own.uSunH.value[i].set(...sun); this.own.uAmbH.value[i].set(...a); most = Math.max(most, ...sun.map((c, k) => c * CLOUD_LIT.face + a[k]));
    }
    this.own.uCity.value.set(...CB_CITY.map((c) => c * night)); this.gain = 1 / Math.max(most, 0.02);
  }
  // The lightning at `now` (s, the clock on the wall, so no time warp of the flight reaches it): how bright, and where, m from the middle of its cell
  flash(now) {
    const i = this.cells.findIndex((c) => c.flash), c = this.cells[i], f = this.gate.at(now, c ? c.seed * 4294967296 : null, !!this.calm?.matches);
    if (!c) return [-1, 0, 0, 0, 0];
    const a = c.brg_deg * DEG, h = f.y, x = f.x * CB_FLASH.across * c.r_m, [sx, sz] = this.hulls[i].body.shear;   // across the line of sight from the field
    return [i, x * Math.cos(a) + sx * h * h, c.base_m + h * (c.top_m - c.base_m), x * Math.sin(a) + sz * h * h, f.k * CB_FLASH.light];
  }
  // Before the picture, after the camera has its place and the tables of the sky are drawn. Nothing is drawn again while nothing has changed
  draw(camera, now = performance.now() / 1000) {
    if (!this.cells.length) return;
    camera.updateMatrixWorld();   // as SkyLut.update does: with the analytic sky nothing else has, and the camera goes on while no picture is drawn
    const r = this.renderer, s = r.getDrawingBufferSize(new THREE.Vector2()), k = Math.min(0.5, Math.sqrt(CB_PIXELS[this.look] / (s.x * s.y))), w = Math.max(1, Math.round(s.x * k)), h = Math.max(1, Math.round(s.y * k));
    const p = camera.projectionMatrix.elements, m = camera.matrixWorld.elements, [n, ...fl] = this.flash(now), key = [s.x, s.y, w, h, ...p, ...m, ...fl].join();
    if (key === this.key) return;
    this.key = key;
    const u = this.lay.material.uniforms; u.uInv.value.copy(camera.matrixWorld).setPosition(0, 0, 0).multiply(camera.projectionMatrixInverse); u.uCam.value.set(-m[8], -m[9], -m[10], 0); u.uProj.value.set(p[10], p[14]);
    if (!this.target || this.target.width !== w || this.target.height !== h) {
      this.target?.dispose();
      this.target = new THREE.WebGLRenderTarget(w, h, { count: 2, type: this.lut ? THREE.HalfFloatType : THREE.UnsignedByteType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
      [SU.uCbTex.value, SU.uCbDist.value] = this.target.textures;
    }
    SU.uCbOn.value.set(1 / s.x, 1 / s.y, 1, this.gain ?? 1); this.own.uPix.value = 2 / (p[5] * h);
    if (this.lut) { const a = SU.uSkyAPn.value; this.apn.set(1 / w, 1 / h, a.z, a.w); }
    this.hulls.forEach((o, i) => { const c = this.cells[i]; if (!c) return; o.u.uFlash.value.set(...(i === n ? fl : [0, 0, 0, 0])); o.mesh.renderOrder = -Math.hypot(c.e - camera.position.x, -c.n - camera.position.z); });
    const c = this.cells[n]; SU.uCbFl.value.set(...(c ? [c.e + fl[0], fl[1], fl[2] - c.n, fl[3]] : [0, 0, 0, 0]));   // for the layers
    const was = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), { autoClear } = r, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate, alpha = r.getClearAlpha(), col = r.getClearColor(new THREE.Color());
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false; r.setClearColor(0, 0);
    r.setRenderTarget(this.target); r.clear(true, false, false); r.render(this.scene, camera);
    r.setClearColor(col, alpha); r.setRenderTarget(was, face, mip); r.autoClear = autoClear; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  }
}
