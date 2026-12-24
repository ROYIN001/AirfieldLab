// ───────────────────────── Clouds: the layers of a weather state, drawn ─────────────────────────
// Plan P7 (docs/research/04-weather.md §7.2, §7.5, §7.6, §8.2). What stands where comes from cloudScene, and the pattern, the shape and the light of a
// cloud from 13-clouds.js; this file draws it. three.js is used inside functions only.
//
// A layer is a slab between its base and its top. One mesh a layer, a flat drum of CLOUD_R round the eye: from below only its floor is drawn, from above
// only its roof, from inside every side of it. So each pixel is drawn once a layer, where its line of sight enters the cloud (or leaves it, from inside), and
// the depth test hides it behind what stands nearer. The shader works out both ends of the way through the slab and reads the pattern at the ends of CLD_N steps:
// on shells round the eye at fixed distances (shellS), with no random shift, so that neighbours in the picture read neighbouring places and nothing flickers. Between them the pattern is a
// smooth curve and the depth of cloud in it is worked out exactly in CLD_SUB parts, without another reading, so the steps do not show. One reading more stands for the clouds beyond the last
// shell. The heaps move the surface of the cloud out by up to 100 m and in by less than half of that, or they cut holes (CLOUD_HEAP_M); added to the pattern itself, as they were at first, they made an upright
// pillar of every shred at the edge. The colour is that of the mean depth of what the eye sees, hazed over the distance to it. Besides the sun and the sky from above a cloud gets
// the light of the sky from the side of the sun (uWest, SkySystem.sideLight), which models it at dusk, and at night Bangkok's from below (uCity).
//
// Readings of a texture for a pixel with cloud, a layer (the haze's and the sky's not counted: 4 with the physical sky, none at the low level):
//            pattern   beyond   wide sheets   fine heaps   toward the sun   sum      a pixel with no cloud
//   flat     1         -        1             4            1                7        2
//   layers   6         1        1             4            1                13       8
//   volume   11        1        1             4            1                18       13
// While there is a Cb or TCU, 2 more for its picture and one more look at the sky (cbPixel). It stands in the colour of a layer where it is nearer than the layer.
// At the start of the page, at every level: about 0.2 s of script for the pattern and its averages (cloudNoise, cloudMips; Node on a desktop, a phone takes longer), and 0.1 to 0.2 s for
// the heaps of a storm (cbNoise) before the first one is drawn.
// volume: what the high level draws until its ray marching is built (QUALITY_BUILT, 28-quality.js): the same layers in finer steps
const CLOUD_STEPS = { flat: { CLD_FLAT: '', CLD_N: 1, CLD_SUB: 6 }, layers: { CLD_N: 5, CLD_SUB: 3, CLD_STEP: '600.0' }, volume: { CLD_N: 10, CLD_SUB: 2, CLD_STEP: '300.0' } };
const CLOUD_R = 59.5e3;               // to the edge of the drawn ground (50-airfield.js)
const CLOUD_WAY_M = 3000;             // at the flat level a level look through a layer is followed so far, not to its end
const CLOUD_RING_M = 5000;            // how far off the clouds stand that close a level look from within a layer (ค่าประมาณ)
const CLOUD_STEP_BLUR = 0.7;          // width the pattern is averaged over, in steps: with less, the steps show as slices
const CLOUD_BLUR_M = 250;             // width over which the light evens out inside a cloud, m (ค่าประมาณ)
const CLOUD_HEAP_M = 200;             // how far the heaps of a cumulus stand out of the hollows between them, m, at most 0.29 of its thickness; those of a sheet 78 m (ค่าประมาณ)
const CLOUD_ROOF_M = 20;              // over the last metres under the top of the slab every cloud ends, or a heap was cut off there and came and went with the eye passing it (ค่าประมาณ)
const CLOUD_MANY_M = 400;             // a look along the surface of a cloud passes one more heap in so many m, and sees the tallest of them (ค่าประมาณ)
const CLOUD_PLANE_M = 450;            // between the upright planes the fine heaps are read on, m (ค่าประมาณ)
const CLOUD_FINE_M = 2900;            // width of the texture for the fine heaps, m (ค่าประมาณ)
const CLOUD_CITY = [20e3 * Math.sin(200 * Math.PI / 180), -20e3 * Math.cos(200 * Math.PI / 180)];   // the middle of Bangkok from the ARP, east and south, m: about 20 km off on 200 degrees
const CLOUD_NEAR_M = 150;             // an aircraft in a layer, so near an eye outside it, is drawn as if the eye were in the layer too (frame)
const CLOUD_EDGE_M = 1.5;             // so near the base or the top the eye counts as inside: the near plane of the camera would cut the drum open

const CB_FLASH_RGB = 'vec3(0.45, 0.62, 1.0)';   // the colour of lightning seen through cloud (ค่าประมาณ)
// How a cloud of the colour col looks in the picture before the sky behind it, for the physical sky; dy: sine of the height of the line of sight. A cloud has its
// contrast to the sky behind it (skyBesideK, 39-skylut.js). Before a sky that is not bright, and against the ground, it gets a shoulder of its own instead, or all of
// its lit side would be one white.
const CLOUD_LOOK_GLSL = /* glsl */`
#ifdef USE_SKYLUT
float skyOwnK(vec3 c) { float y = max(c.r, max(c.g, c.b)) * toneMappingExposure; return y > 0.55 ? (0.55 + 0.38 * log(1.0 + (y - 0.55) / 0.38)) / y : 1.0; }
// How much of the strength of the colour c the tone curve leaves in the picture: it bleaches what is bright
float skyBleach(vec3 c) {
  #ifdef TONE_MAPPING
    vec3 t = toneMapping(c); float a = max(c.r, max(c.g, c.b)), b = max(t.r, max(t.g, t.b));
    return (1.0 - min(t.r, min(t.g, t.b)) / max(b, 1e-5) + 0.01) / (1.0 - min(c.r, min(c.g, c.b)) / max(a, 1e-5) + 0.01);
  #endif
  return 1.0;
}
vec3 cloudLook(vec3 col, vec3 sky, float dy) {
  float k = skyGlareK(sky), bright = smoothstep(0.4, 1.0, max(sky.r, max(sky.g, sky.b)) * k * toneMappingExposure) * smoothstep(-0.3, 0.0, dy);
  col *= mix(skyOwnK(col), skyBesideK(col, sky), bright);
  // The haze gives a grey underside the cream of the sky toward a low sun. The curve bleaches that sky to near white, but left the darker cloud all of its yellow: olive. So a cloud
  // keeps no more of its colour than the sky behind it does
  return mix(vec3(dot(col, vec3(0.2126, 0.7152, 0.0722))), col, mix(1.0, min(skyBleach(sky * k) / skyBleach(col), 1.0), bright));
}
#endif
// a Cb or TCU at this pixel (cbRead, 30-render.js), and how far off it is
vec4 cbPixel(vec3 d, out float dist) {
  vec4 c = cbRead(gl_FragCoord.xy * uCbOn.xy, dist); if (c.a < 0.003) return c;
  #ifdef USE_SKYLUT
  // the look of a layer (cloudLook) before the sky; but a tower crosses the horizon, and would change its colour there: so below it the sky of the horizon counts, and the
  // contrast is raised only from there up
  vec3 sky = skyDome(max(d.y, 0.004), skyAz(d)); float k = skyGlareK(sky);
  c.rgb *= mix(skyOwnK(c.rgb), mix(k, skyBesideK(c.rgb, sky), smoothstep(-0.03, 0.03, d.y)), smoothstep(0.4, 1.0, max(sky.r, max(sky.g, sky.b)) * k * toneMappingExposure) * smoothstep(-0.2, 0.0, d.y));
  #endif
  return c;
}
// The glow of a flash through cloud and haze: a storm far off at night stands behind the layers, and its lightning is seen as the light round its place in the sky. Half as bright
// 12° from it (ค่าประมาณ), so it never fills the picture; nothing by day
uniform vec4 uCbFl;
vec3 cbGlow(vec3 d) {
  vec3 f = uCbFl.xyz - cameraPosition;
  return ${CB_FLASH_RGB} * uCbFl.w * uNight * uNight * 0.16 * pow(max(dot(d, normalize(f + 1e-3)), 0.0), 30.0) / (1.0 + dot(f, f) / 1.0e8);
}`;

const CLOUD_FRAG = /* glsl */`
varying vec3 vWP; varying float vFace;
uniform vec4 uA, uB, uC, uD; uniform float uS[10];    // the layer, as uCldA to uCldD (30-render.js), and norm at each step of the averages
uniform float uIn, uFogged;                           // 1: the eye is inside; 1: the layer is the top of a fog
uniform vec3 uSunCol, uAmb, uWest, uCity;            // sunlight, sky light, its share from the side of the sun, Bangkok's light
float cldX(vec2 u, float wide, float lod) {
  float l = clamp(lod, 0.0, 8.99); int i = int(l);
  return mix(uS[i], uS[i + 1], l - float(i)) * (dot(textureLod(uCldTex, u, l).rba, uC.xyz) - 0.5 + uB.z * wide) - uA.x;
}
float cldWide(vec2 u, float lod) { return textureLod(uCldTex, CLD_TURN * u, max(${cldF(CLOUD_WIDE)}, lod - 2.0)).a - 0.5; }
// The foot of a cloud's edge is thin, and so is a small shred: thickness there comes from what stands over it (ค่าประมาณ)
float cldThin(float x) { return smoothstep(0.0, ${cldF(CLOUD_WISP)}, x); }
// How deep in the cloud, as cloudIn and as a share of the depth its edge thickens over, with the heaps on it. Outside the body the depth counts for more, or a heap stood free over it
float cldIn(float x, float h, float fine) { float i = cloudIn(uA, uD, x, h) * uB.w; return min(i, 2.4 * i) + fine; }
float X[CLD_N + 1];                                   // x at the ends of the steps
// x at the part f of step i: a smooth curve through the readings (Catmull and Rom)
float cldCurve(int i, float f) {
  float b = X[i], c = X[i + 1], ma = 0.5 * (c - X[max(i - 1, 0)]), mb = 0.5 * (X[min(i + 2, CLD_N)] - b);
  return b + f * (ma + f * (3.0 * (c - b) - 2.0 * ma - mb + f * (2.0 * (b - c) + ma + mb)));
}
#ifdef CLD_FLAT
// Where on the way the part t (0…1) of the steps ends, m from its start: even steps for an eye far off, w 0; the nearer the eye, the shorter the first ones
float cldAt(float t, float L, float w) { return L * t * (1.0 - w + w * t); }
#else
// The readings stand on shells round the eye at fixed distances, whatever the way through the slab: hung on its start they slid along the pattern from one row of the
// picture to the next, and a cloud seen level fell into plates and teeth. Between shell u and u + 1 lies 1 / SH_N of the way of a look that goes down or up through the
// layer (SH_N steps to a way), never more than CLD_STEP m; near an eye in or close to the layer the shells stand closer. shB: height of the layer over or under
// the eye in thicknesses; to shA m the distance grows by a factor, to shE m by the square, then evenly; shU: the shell where the way starts, shI the whole one under it
const float SH_N = float(CLD_N - 1), SH_W = SH_N * CLD_STEP;
float shB, shA, shE, shU, shI;
float shellS(float u) { float a = SH_N * min(2.0 * shB - 0.5, 0.0), q = 0.5 + u / SH_N; return u >= 0.0 ? shE + u * SH_W / SH_N : u >= a ? SH_W * q * abs(q) : shA * exp((u - a) / (SH_N * shB)); }
float shellU(float s) { return s >= shE ? (s - shE) * SH_N / SH_W : s >= shA ? SH_N * (sqrt(s / SH_W) - 0.5) : SH_N * (min(2.0 * shB - 0.5, 0.0) + shB * log(max(s, 1e-3) / shA)); }
void shells(float y0) { shB = max(max(-y0, y0 - 1.0), 1e-3); shA = SH_W * shB * min(4.0 * shB, 1.0); shE = SH_W * max(shB, 0.25); }
// The clouds of the layer beyond the last shell, for an eye in it, over it or close under it, from one more reading: FX the pattern there, FS how far off, m, FH the height of the line of
// sight there, FW 0 where there is none, FP how much of it is left. A level look from within a broken layer ends on the clouds that stand on a ring of CLOUD_RING_M round the eye
float FX = -9.0, FS = 0.0, FH = 0.0, FW = 0.0, FP = 1.0;
// LOOSE: 1 for such a look within a broken layer. Its ring goes through the pattern with the eye, so clouds grew, split and went on the horizon within seconds, white and sharp. They stand for
// all that lies kilometres on, so they are drawn as soft shapes without a foot, in the haze of a longer way (ค่าประมาณ). FA: their share of what the pixel shows
float LOOSE = 0.0, FA = 0.0;
// From just over the tops a line of sight close under the horizon meets the layer kilometres off and sinks a few metres into it on its whole way. Only the highest heads reach it there, and
// they stood as a white line on the horizon, clear of the deck: so such a line passes over to the clouds beyond (WG: the part of the way that counts)
float WG = 1.0;
#endif
// Walks the way through the slab: from s0 m on (at the flat level over L m), the height being y0 + dy · s in shares of the thickness, each step in CLD_SUB parts, with the surface moved out by fine
// (a share of the depth over which the edge thickens). Between the readings the pattern is a smooth curve through them (cldCurve); in a part it and the height are
// straight lines, so the depth of cloud in it is worked out exactly, and what comes out has no steps in it.
// Returns the share of light stopped; at: the mean depth of what stops it, m from s0; hp, top, xp: height, top and x there
float cldWalk(float y0, float dy, float s0, float L, float w, float fine, out float at, out float hp, out float top, out float xp) {
  const int M = CLD_SUB;
  float H = uA.z - uA.y, T = 1.0, e0 = 0.0, x0 = 0.0, h0 = 0.0, q0 = 0.0, gb = H / ${cldF(CLOUD_BASE_SOFT)}; vec4 sum = vec4(0.0);
  #ifndef CLD_FLAT
  // What stands in the base between two shells is met by the reading at the base alone, and hung under the cloud as a loose slab a few metres deep: so far off, where the way rises
  // by much in a step, the base thickens over more metres (ค่าประมาณ)
  gb = H / (${cldF(CLOUD_BASE_SOFT)} + min(0.5 * (shellS(shU + 0.5) - shellS(shU - 0.5)) * abs(dy) * H, 30.0));
  #endif
  for (int k = 0; k <= CLD_N * M; k++) {
    int i = min(k / M, CLD_N - 1); float f = float(k - i * M) / float(M), shown = 1.0;
    #ifdef CLD_FLAT
    float q1 = cldAt(float(k) / float(CLD_N * M), L, w);
    #else
    float u = shI + float(k) / float(M), q1 = max(shellS(u) - s0, 0.0); if (i == 0) f = max(u - shU, 0.0) / max(shI + 1.0 - shU, 1e-4);
    shown = WG * clamp(shU + SH_N - u + 0.5 / float(M), 0.0, 1.0);   // the last step fades out: the way is SH_N shells long wherever it starts
    #endif
    float h1 = y0 + dy * (s0 + q1);
    float x1 = cldCurve(i, f), foot = uD.y > 0.0 ? ${cldF(CLOUD_FOOT)} / H * (1.0 - smoothstep(-1.5, 1.5, x1 + uA.x)) : 0.0, e1 = min(cldIn(x1, h1, fine), min((h1 - foot) * gb, (1.0 - h1) * H / ${cldF(CLOUD_ROOF_M)}));
    if (k > 0 && max(e0, e1) > 0.0) {
      vec2 e = vec2(e0, e1), g = mix(0.5 * e * e, e - 0.5, step(1.0, e)) * step(0.0, e);   // the integral of the density, clamped to 0…1, over e
      float de = e1 - e0, tau = shown * uD.z * (q1 - q0) * (abs(de) > 1e-3 ? (g.y - g.x) / de : clamp(0.5 * (e0 + e1), 0.0, 1.0)) * cldThin(0.5 * (x0 + x1)), a = T * (1.0 - exp(-tau));
      float in0 = e0 < 0.0 ? -e0 / de : 0.0, in1 = e1 < 0.0 ? e0 / -de : 1.0, c = in0 + (in1 - in0) * inversesqrt(4.0 + tau * tau);   // where in the part, by weight
      sum += a * vec4(mix(q0, q1, c), mix(h0, h1, c), cloudTop(uA, uD, mix(x0, x1, c)), mix(x0, x1, c)); T -= a;
    }
    e0 = e1; x0 = x1; h0 = h1; q0 = q1;
  }
  #ifndef CLD_FLAT
  if (FW > 0.0) {
    float tau = FW * uD.z * 600.0 * clamp(min(cldIn(FX, FH, fine), (1.0 - FH) * H / ${cldF(CLOUD_ROOF_M)}), 0.0, 1.0) * cldThin(FX), a = T * (1.0 - exp(-tau)) * smoothstep(0.0, mix(60.0, 260.0, LOOSE) / H, FH) * FP, t = cloudTop(uA, uD, FX);
    sum += a * vec4(FS - s0, mix(FH, max(FH, t), max(smoothstep(1.0, 1.3, y0), clamp(FS / ${cldF(CLOUD_RING_M)} - 1.0, 0.0, 1.0) * step(dy, 0.0))), t, FX); T -= a; FA = a;    // from above it is the top that is seen, and lit
  }
  #endif
  #ifndef CLD_FLAT
  FA /= max(1.0 - T, 1e-5);
  #endif
  sum /= max(1.0 - T, 1e-5); at = sum.x; hp = sum.y; top = max(sum.z, hp); xp = sum.w;
  return 1.0 - T;
}
// The top over a place for the light: cloudTop without its corner at the threshold, which would draw a line round every heap
float cldLitTop(float x) { return min(1.0 - exp(-uD.x * 0.25 * log(1.0 + exp(4.0 * clamp(x, -9.0, 9.0)))), 1.0) * (1.0 - uD.y * (1.0 - smoothstep(-1.5, 1.5, x + uA.x))); }
// The heaps, two sizes in one reading: fine ones (g) on others of 360 m (r), without which the outline of a cloud some km off was that of a loaf. They stand on a plane across the axis e, k planes on from the place s m off (below); here 1: at the place itself; sh: m further on
float cldHeap(vec2 of, vec3 d, float s, float y0, float dy, vec2 e, float k, float here, vec2 sh, float l) {
  float c = dot(d.xz, e); s += (1.0 - here) * k * ${cldF(CLOUD_PLANE_M)} / (abs(c) < 0.05 ? 0.05 : c);
  vec2 t = textureLod(uCldTex, (of + d.xz * s + sh + mix(e * sign(c), d.xz, here) * (y0 + dy * s) * (uA.z - uA.y)) / ${cldF(CLOUD_FINE_M)}, l).gr - 0.5;
  return clamp(0.5 + 0.7 * t.x + 1.5 * t.y, 0.0, 1.0);
}
void main() {
  // Smoothing the edges, the card draws the row where the roof or the floor meets the horizon for a part of each pixel, by the point of the plane in its middle; past the horizon that point lies
  // behind the eye, and the cloud at the eye's back stood there as a bright row across the picture. The other way is the look through the middle again
  vec3 v = vWP - cameraPosition, d = normalize(v); bool back = (viewMatrix * vec4(v, 0.0)).z > 0.0; if (back) d = -d;
  if (uIn > 0.5 && !back && vFace * d.y < 0.0) discard;        // from inside: only where the way leaves the layer
  float H = uA.z - uA.y, y0 = (cameraPosition.y - uA.y) / H, dy = d.y / H; if (abs(dy) < 1e-8) dy = 1e-8;    // heights in shares of the thickness
  float ea = -y0 / dy, eb = (1.0 - y0) / dy, s0 = max(min(ea, eb), 0.0), s1 = min(max(ea, eb), ${cldF(CLOUD_R)} / max(length(d.xz), 1e-3));
  if (s1 <= s0) discard;
  float L, w, pix = min(min(length(dFdx(d)), length(dFdy(d))), 0.02), slant = pow(max(abs(d.y), 0.01), -0.7);
  // (pix, the angle of a pixel: the lesser of the two, for in the row where the roof or the floor meets the horizon the neighbour of a pixel lies behind the eye, and the greater one
  // gave the mean of the whole pattern there, a white line across the picture)
  // The averages to read: by the width of a pixel on the slab (longer along the sight, by a part of 1 / sine), and by the step
  float px = uA.w * ${cldF(CLOUD_NOISE.size)}, lod; vec2 o = cameraPosition.xz * uA.w + uB.xy;
  #ifdef CLD_FLAT
  float many = 1.0; L = min(s1 - s0, ${cldF(CLOUD_WAY_M)}); w = L / (L + 3.0 * s0);
  // one reading, where the way is a quarter up the layer: a flat picture of the cloud, with the thickness and the light of a real one
  float sf = clamp(abs((0.25 - y0) / dy), s0, s0 + L); lod = log2(max(1.0, px * pix * sf * slant)); vec2 u = o + d.xz * sf * uA.w;
  float wm = cldWide(u, lod), big = X[0] = X[1] = cldX(u, wm, lod);
  #else
  WG = dy < 0.0 ? 1.0 - smoothstep(0.0, 2.0, (y0 - 1.0) * H) * (1.0 - smoothstep(8.0, 35.0, -d.y * SH_W)) : 1.0;
  shells(y0); shU = shellU(s0); shI = floor(shU); L = min(s1 - s0, SH_W); w = 0.0;
  float wm = cldWide(o + d.xz * shellS(shU + 0.4 * SH_N) * uA.w, log2(px * 0.2 * L)), big = -9.0, bw = 0.0, bs = 0.0, nb = -9.0, many = 1.0, first = shI + 1.0 - shU;
  // the first reading where the way starts, so an underside near by keeps its outline; half way between two shells of a wider average (as at a shell where it stands on one, or a line showed there)
  for (int i = 0; i <= CLD_N; i++) {
    float u = i == 0 ? shU : shI + float(i), s = shellS(u), l = log2(max(1.0, px * max(pix * s * slant, (${cldF(CLOUD_STEP_BLUR)} + (i == 0 ? 2.0 * first * (1.0 - first) : 0.0)) * (shellS(u + 0.5) - shellS(u - 0.5)))));
    X[i] = cldX(o + d.xz * s * uA.w, wm, l); big = max(big, X[i]);
  }
  // The place on the way that lies deepest in the cloud, for its heaps (below): the mean of half steps, weighed by depth. A half step counts by its part that is on the way, or the place
  // would jump where the way starts on another shell. nb: the depth there; many: over how many heaps the way goes near the surface
  for (int k = 0; k <= 2 * CLD_N; k++) {
    int i = min(k / 2, CLD_N - 1); float f = 0.5 * float(k - 2 * i), u = i == 0 ? shU + f * first : shI + float(i) + f, s = shellS(u), h = y0 + dy * min(s, s1); if (h < -0.05 || h > 1.05) continue;
    float x = cldCurve(i, f), e = cloudTop(uA, uD, x) - h, part = k == 0 ? 0.25 * first : k == 1 ? 0.5 * first : k == 2 ? 0.25 + 0.25 * first : 0.5 * clamp(2.0 * (shU + SH_N - u) + 0.5, 0.0, 1.0);
    float q = (exp(5.0 * min(cloudTop(uA, uD, x + 0.3) - h, 2.0 * h)) + 1e-5) * part; bw += q; bs += q * u; nb = max(nb, e);
    many += part * smoothstep(-0.12, 0.04, e) * (shellS(u + 0.5) - shellS(u - 0.5)) / ${cldF(CLOUD_MANY_M)};
  }
  bs = bw > 0.0 ? shellS(bs / bw) : s0; many = min(many, 1.3);
  // the clouds beyond the last shell (FX): on a ring that leans back, away from the eye, as the eye climbs over the layer, and ends on a level
  // From just over or under the tops, looking down, the level of the tops: a look along a deck passed over them and ended in the sky, with the line of the farthest deck on the horizon over it
  float lean = smoothstep(1.05, 1.7, y0), lid = dy < 0.0 ? mix(mix(1.0, uD.y > 0.0 ? 0.55 : 0.8, smoothstep(0.94, 1.0, y0) * (1.0 - smoothstep(-0.2, 0.2, uA.x))), 0.35, lean) : 1.0; FS = (y0 * 6000.0 * lean + ${cldF(CLOUD_RING_M)}) / max(1.0 - dy * 6000.0 * lean, 1e-3); FH = y0 + dy * FS;
  if (FH > lid) { FS = (lid - y0) / dy; FH = lid; }
  // and scattered clouds pale toward the horizon, where each is a line of single pixels (ค่าประมาณ)
  FW = smoothstep(0.95, 1.2, FS / (s0 + L)) * step(FS, s1) * smoothstep(-0.2, -0.05, y0); FP = 1.0 - 0.85 * smoothstep(12000.0, 30000.0, FS) * smoothstep(-0.2, 0.2, uA.x);
  if (FW > 0.0) {
    LOOSE = smoothstep(-2.0, -1.2, uA.x) * (1.0 - lean);
    FX = cldX(o + d.xz * FS * uA.w, wm, log2(max(1.0, px * max(pix * FS * slant, mix(120.0, 500.0, LOOSE))))) + 0.25 * (1.0 - lean); big = max(big, FX);
    bs = mix(FS, bs, WG * smoothstep(${cldF(-0.7 * CLOUD_HEAP_M)}, ${cldF(-0.3 * CLOUD_HEAP_M)}, nb * H));    // nothing nearer, not even a heap: the place is there
  }
  lod = log2(max(1.0, px * max(pix * bs * slant, ${cldF(CLOUD_STEP_BLUR)} * (shellS(shellU(bs) + 0.5) - shellS(shellU(bs) - 0.5)))));
  #endif
  if (big < -0.4) discard;
  // Heaps, 360 m across and less, on the outside of the cloud and in the light: how high they are here, 0 … 1, and 70 m on toward the sun. They lie on the body of the cloud, where the
  // way is deepest in it (bs). That place moves with the eye and runs along the sight from one row of the picture to the next, so they are read on upright planes that stand still in
  // the cloud, one every ${CLOUD_PLANE_M} m across the axis (east or north) the look goes along more: on the two round the place, mixed. The height on a plane is laid out along the axis, away from the
  // eye. Near the diagonal two of the four readings change over to the planes of the other axis. A look down on the tops takes the place itself, which stands still there.
  #ifdef CLD_FLAT
  float bs = sf;
  #endif
  float lf = ${cldF(+Math.log2(CLOUD_NOISE.size / CLOUD_FINE_M).toFixed(3))}, dn = smoothstep(0.05, 0.4, -d.y), l = lf + log2(pix * bs / max(abs(d.y), 0.35) + 1e-6), hm = (uD.y > 0.0 ? 78.0 : min(${cldF(CLOUD_HEAP_M)}, 0.29 * H)) * uB.w;
  float ax = (d.x * d.x - d.z * d.z) / max(dot(d.xz, d.xz), 1e-6), two = max(0.5 - 2.5 * abs(ax), 0.0), here = max(smoothstep(0.15, 0.4, -d.y) * smoothstep(1.0, 1.3, y0), smoothstep(0.7, 0.95, abs(d.y)));
  vec2 of = cameraPosition.xz + uB.xy / uA.w, sh = normalize(uSunW.xz + 1e-5) * 70.0, e1 = ax > 0.0 ? vec2(1.0, 0.0) : vec2(0.0, 1.0), e2 = two > 0.0 ? e1.yx : e1, r = (of + d.xz * bs) / ${cldF(CLOUD_PLANE_M)};
  if (two > 0.0) sh = vec2(0.0);
  float r1 = dot(r, e1), r2 = dot(r, e2);
  float h0 = cldHeap(of, d, bs, y0, dy, e1, floor(r1) - r1, here, vec2(0.0), l), h1 = cldHeap(of, d, bs, y0, dy, e1, floor(r1) - r1 + 1.0, here, vec2(0.0), l);
  float h2 = cldHeap(of, d, bs, y0, dy, e2, floor(r2) - r2, here, sh, l), h3 = cldHeap(of, d, bs, y0, dy, e2, floor(r2) - r2 + 1.0, here, sh, l);
  // the tallest of n heaps: of n even values the greatest is spread as the n-th root of one
  float heap = mix(h0, h1, fract(r1)), heap1 = mix(h2, h3, fract(r2));
  if (two > 0.0) heap1 = heap = mix(heap, heap1, two); else heap1 = mix(heap, heap1, smoothstep(0.2, 0.4, abs(ax)));
  float fine = pow(heap, 1.0 / many) - 0.5; fine *= fine < 0.0 ? 0.45 * hm : hm; float at, hp, top, x0, a = cldWalk(y0, dy, s0, L, w, fine, at, hp, top, x0);
  if (a < 0.004) discard;
  at += s0;
  vec3 p = d * at; float y = max(uSunW.y, 0.0), ls = max(lod, log2(px * ${cldF(CLOUD_BLUR_M)}));
  // Light wanders some hundred metres inside a cloud, so its thickness over a place counts as the average round it; that lights the edges and the heaps on
  // top and leaves the hollows between them dark. The fine heaps have a side to the sun and one away from it, by their height here and 70 m on toward the sun.
  // Looking down (dn) they count in full, and what lies low between them gets less light.
  float fa = 0.433 * mix(0.6, 1.0, dn); vec2 up2 = o + p.xz * uA.w; ls = lod;
  // and toward the sun: how much cloud stands over the way there, and does the top face the sun or lean away. With the sun over 69 degrees up the two places are close together, and what the reading
  // there (t1) and the curve of the walk here (tm) differ by for other reasons counted for a steep slope, dark blotches and bright veins on the deck: so dh has a least
  float ds = min(0.45 * H, 260.0) / max(uSunW.y, 0.3), dh = ds * max(length(uSunW.xz), 0.35), tm = cldLitTop(x0), t0 = cldLitTop(x0 + fa * (heap - 0.5));
  float t1 = cldLitTop(cldX(up2 + uSunW.xz * ds * uA.w, wm, ls)), g = mix(1.0, 1.3, dn) * (t1 - tm) * H / max(dh, 1.0) + (cldLitTop(x0 + fa * (heap1 - 0.5)) - t0) * H / mix(300.0, 140.0, dn);
  float up = max(mix(top, t0, mix(0.85, 0.4, dn)) - hp, 0.0), to = mix(up, max(t1 - hp - 0.25 * ds * uSunW.y / H, 0.0), mix(0.5, 0.25, dn)) * H * uD.z;
  up *= H * uD.z * mix(1.0, 0.6 + 0.8 * heap, uD.y > 0.0 ? 0.45 : 1.0);     // the hollows of the heaps get less light
  // the side to a low sun and the one away from it differ less than their slopes say, and pass into each other: cut off at a least and a most, they stood on the cloud as
  // white and grey chips
  float lit = (uSunW.y / max(uSunW.y, 0.2) - g * length(uSunW.xz) / max(uSunW.y, mix(0.55, 0.25, dn))) / sqrt(1.0 + g * g), face = (mix(0.45, 0.35, dn) + mix(0.75, 0.95, dn) * heap) * (0.3 + smoothstep(-0.4, 1.75, lit));
  // cloudLight, 13-clouds.js
  float side = 1.0 - uD.w, Th = 1.0 / (1.0 + ${cldF(CLOUD_LIT.deep)} * up * (1.0 - 0.45 * side)), k = 1.0 - exp(-to / ${cldF(CLOUD_LIT.near)});
  float shade = 1.0;                                  // what a Cb leaves of the sun here
  // thin cloud before the sun shines: water drops send most of the light on forward (ค่าประมาณ)
  float ct = max(dot(d, uSunW), 0.0), rim = (0.3 * pow(ct, 8.0) + 1.4 * pow(ct, 60.0)) * exp(-0.35 * (up + to)) * step(0.0, uSunW.y);
  if (uCbN > 0.5) shade = cbSun(cameraPosition + p);
  // The sky is brighter on the side of the sun, by far when it is low or just set: what faces that side gets more light, what faces away less. A wall seen from the side faces the eye,
  // and its heaps have a side of their own
  vec2 az = normalize(uSunW.xz + 1e-5); float wall = smoothstep(0.02, 0.3, hp) * (1.0 - dn), west = clamp(-wall * dot(d.xz, az) - 0.7 * g / sqrt(1.0 + g * g), -1.0, 1.0);
  vec3 side3 = max(uWest * west, -0.75 * uAmb) * mix(0.35, 1.0, exp(-0.05 * up));
  // Bangkok's light comes from below (ค่าประมาณ): brightest on the base, little of it left at the top, less on thin cloud, which lets it through, and more toward the middle of the city
  float mid = length(cameraPosition.xz + p.xz - vec2(${CLOUD_CITY.map((x) => cldF(Math.round(x))).join(', ')})) / 1.0e4, thick = (top * H + max(fine, 0.0) / uB.w) * uD.z;   // a heap that juts out of a thin edge is no thin cloud
  side3 += uCity * (0.7 + 1.5 / (1.0 + mid * mid)) * exp(-1.8 * clamp(hp, 0.0, 1.0)) * (0.75 + 0.5 * heap) * (1.2 - 0.6 / (1.0 + 0.2 * thick));
  vec3 col = uSunCol * shade * ${cldF(CLOUD_LIT.face)} * ((1.0 - k) * face + rim + k * max(${cldF(CLOUD_LIT.low)}, y) * ${cldF(CLOUD_LIT.through)} * Th)
    + uAmb * mix(1.0, ${cldF(CLOUD_LIT.amb[0])} + ${cldF(CLOUD_LIT.amb[1])} * Th, 1.0 - exp(-up / ${cldF(CLOUD_LIT.ambNear)}))
    + side3;
  // the lightning of a Cb shines on the clouds round it
  if (uCbFl.w > 0.0) { vec3 f = cameraPosition + p - uCbFl.xyz; col += ${CB_FLASH_RGB} * uCbFl.w / pow(1.0 + dot(f, f) / 6.0e6, 2.0); }
  float below = smoothstep(-0.1, 0.1, y0 - hp);       // 1: seen from above
  // and what lies low between the heads has less of the sky, and the light they leave it (ค่าประมาณ)
  col *= mix(1.0, 0.6 * (0.62 + 0.5 * smoothstep(0.25, 0.95, hp)), below * dn);                   // looked down on, the tops fill the picture: the eye takes less of their light, or they are one flat white (ค่าประมาณ)
  #ifdef USE_SKYLUT
  #ifndef CLD_FLAT
  p *= 1.0 + 1.2 * LOOSE * FA;                         // from here on for the haze alone
  #endif
  vec3 Tr = skyPathT(cameraPosition.y, p), F = skyFog(p, Tr);
  // the haze between a cloud and an eye below it, near the cloud, stands in the cloud's shadow (under a closed layer uSkyShut has that already)
  F *= 1.0 - Tr * (0.55 * k * (1.0 - below) * smoothstep(-0.02, 0.06, uSunW.y) * (1.0 - uSkyShut.w));
  vec3 sky = skyDome(d.y, skyAz(d));
  col = mix(F + (col - F) * Tr, sky, uFogged * (1.0 - below));
  col = cloudLook(col, sky, d.y);
  #else
  vec3 F = hzFogColor(d);
  col = mix(col, F, max(1.0 - exp(-hazeDepth(uBetaSky, cameraPosition.y, p) - pow(at / 24000.0, 2.0)), uFogged * (1.0 - below)));
  #endif
  if (uCbFl.w > 0.0) col += cbGlow(d) * (0.6 + 0.4 * Th);
  if (uCbOn.z > 0.5) { float far; vec4 cb = cbPixel(d, far); col = mix(col, cb.rgb, cb.a * smoothstep(-mix(400.0, 5000.0, smoothstep(1000.0, 5000.0, at)), 400.0, at - far)); }
  // (a storm stands before this layer; and what is itself some km off and a few km before the storm fades into it, for the air between stands in its shade too (ค่าประมาณ): clear of it, it cut the
  // dark foot into scraps. A cloud near the eye, or round it, hides the storm)
  gl_FragColor = vec4(col, min(1.0, 1.02 * a) * (1.0 - smoothstep(48000.0, 58000.0, at * length(d.xz))));
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  #ifdef USE_SKYLUT
  gl_FragColor.rgb += skyDither();
  #endif
}`;

// The drum: floor and roof in rings that widen from the eye out (a triangle of 60 km a few metres off would shake), and the wall. y 0 the base, 1 the top.
function cloudDrum() {
  const pos = [], face = [], idx = [], ring = [0, 6, 25, 100, 400, 1600, 6500, 25e3, CLOUD_R], n = 48, at = (r, y, i) => [r * Math.cos((2 * Math.PI * i) / n), y, r * Math.sin((2 * Math.PI * i) / n)];
  const strip = (A, B, f) => { const o = pos.length / 3; for (let i = 0; i <= n; i++) { pos.push(...A(i), ...B(i)); face.push(f, f); if (i < n) { const a = o + 2 * i; idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3); } } };
  const parts = [];
  for (const [y, f] of [[0, -1], [1, 1]]) { const from = idx.length; for (let k = 1; k < ring.length; k++) strip((i) => at(ring[k - 1], y, i), (i) => at(ring[k], y, i), f); parts.push([from, idx.length - from]); }
  strip((i) => at(CLOUD_R, 0, i), (i) => at(CLOUD_R, 1, i), 0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); g.setAttribute('aFace', new THREE.Float32BufferAttribute(face, 1)); g.setIndex(idx);
  return { g, floor: parts[0], roof: parts[1], all: [0, idx.length] };
}

// The clouds of the scene. SkySystem (40-sky.js) owns it and gives it the scene (set), the light (light) and the frame (frame).
class CloudSystem {
  // look: `clouds` of QUALITY (28-quality.js); lut: the physical sky, else null
  constructor(scene, { look = 'layers', lut = null, renderer = null } = {}) {
    this.look = look; this.data = cloudNoise(); this.mips = cloudMips(this.data);
    const S = CLOUD_NOISE.size, tex = new THREE.DataTexture(this.data, S, S, THREE.RGBAFormat);
    tex.wrapS = tex.wrapT = THREE.RepeatWrapping; tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true; tex.needsUpdate = true;
    SU.uCldTex.value = tex;
    this.group = new THREE.Group(); this.group.name = 'clouds'; scene.add(this.group);
    const drum = cloudDrum(), v4 = (k, i) => ({ value: SU[k].value[i] });
    this.layers = Array.from({ length: look === 'flat' ? 1 : CLOUD_MAX }, (_, i) => {
      const mat = new THREE.ShaderMaterial({
        name: 'clouds', transparent: true, depthWrite: false, side: THREE.DoubleSide, forceSinglePass: true, fog: false, defines: { ...CLOUD_STEPS[look], ...(lut ? { USE_SKYLUT: '' } : {}) },
        uniforms: { uA: v4('uCldA', i), uB: v4('uCldB', i), uC: v4('uCldC', i), uD: v4('uCldD', i), uS: { value: new Array(10).fill(1) }, uIn: { value: 0 }, uFogged: { value: 0 },
          uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.3, 0.35, 0.4) }, uWest: { value: new THREE.Vector3() }, uCity: { value: new THREE.Vector3() }, ...SU },
        vertexShader: 'attribute float aFace; varying vec3 vWP; varying float vFace; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; vFace = aFace; gl_Position = projectionMatrix * viewMatrix * w; }',
        fragmentShader: GLSL_PRELUDE + (lut ? SKY_READ_GLSL() : '') + CLOUD_LOOK_GLSL + CLOUD_FRAG,
      });
      const geo = new THREE.BufferGeometry(); geo.index = drum.g.index; geo.attributes = drum.g.attributes;
      const mesh = new THREE.Mesh(geo, mat); mesh.frustumCulled = false; mesh.visible = false; this.group.add(mesh);
      return { mesh, mat, geo, L: null, S: null, under: [0, 0, 0] };   // under: read once before the first light on a scene that brings its own hour (SkySystem.setWeather)
    });
    this.drum = drum;
    // The towers of Cb and TCU, with their rain and lightning, stand in here (42-cb.js), drawn before the layers: updateCells is called with the scene and
    // with every change of light
    this.cells = new THREE.Group(); this.cells.name = 'cb'; this.group.add(this.cells);
    this.cb = renderer && look !== 'flat' ? new CbTowers(renderer, this.cells, { look, lut }) : null;
    this.scene = { layers: [], cells: [], rest: { layers: [], cells: [] }, seed: 1 };
  }
  // the meshes the frame meter times as `clouds` (28-quality.js)
  get meshes() { return [...this.layers.map((l) => l.mesh), ...(this.cb ? [this.cb.lay] : [])]; }

  // A new scene (cloudScene, 13-clouds.js); visM: a layer over fog is the fog itself, and white all through (as skyClosed, 12-skylut.js)
  set(scene, visM) {
    this.scene = scene;
    this.layers.forEach((o, i) => {
      const L = o.L = scene.layers[i] ?? null, u = o.mat.uniforms; o.mesh.visible = !!L;
      if (!L) { SU.uCldA.value[i].set(9, 0, 1, 1); SU.uCldD.value[i].set(1, 0, 0, 0); return; }
      const S = o.S = cloudShape(L, this.mips);
      SU.uCldA.value[i].set(S.z, L.base_m, L.base_m + L.thick_m, 1 / L.tile_m); SU.uCldB.value[i].set(0, 0, S.k, 1 / S.soft);
      SU.uCldC.value[i].set(...S.ch, S.norm[0]); SU.uCldD.value[i].set(S.grow, S.relief, S.sigma, cloudShare(L.cover));
      u.uS.value = S.norm; u.uFogged.value = L.amt === 'OVC' && L.base_m < 300 ? 1 - smoothstep(800, 1500, visM) : 0;
    });
    const n = Math.min(scene.layers.length, this.layers.length);
    SU.uCldN.value.set(n, Math.min(n, 2));
    this.updateCells(scene.cells);
  }
  // The share of the sky all layers hide together (they stand at random over each other), and how much of the sun the layers without a shadow of their own take
  get hidden() { return 1 - this.layers.reduce((k, o) => k * (o.L ? 1 - cloudShare(o.L.cover) : 1), 1); }
  get dim() { return this.layers.slice(2).reduce((k, o) => k * (o.L ? 1 - 0.82 * cloudShare(o.L.cover) : 1), 1); }

  // The light on each layer. at(h): { sun, amb, west } at h metres: sunlight across the beam, the irradiance of the sky and half of what a wall that faces the sun gets more of it than
  // one that faces away (radiance); y: sine of the sun's height; night 0…1. From the top down:
  // what stands under another layer gets less sun and, in the share of the sky that is hidden, the light of its underside. `under`: the radiance of a layer's base.
  light(y, at, night) {
    let through = 1, open = 1, over = [0, 0, 0];
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const { L, S, mat } = this.layers[i]; if (!L) continue;
      const { sun, amb, west = [0, 0, 0] } = at(L.base_m + L.thick_m), share = cloudShare(L.cover), u = mat.uniforms, U = this.layers[i];
      U.sun = sun.map((c) => c * through); U.amb = amb.map((c, k) => (c / Math.PI) * 0.95 * open + over[k] * (1 - open)); U.side = 1 - share; U.west = west.map((c) => c * open);
      // Bangkok's light on the base (ค่าประมาณ): the more the lower, a good part of it gone at the height of middle clouds
      const city = night * (0.6 + 2.6 * Math.exp(-L.base_m / 700)); U.city = [0.0062 * city, 0.0050 * city, 0.0037 * city];
      const tau = S.sigma * S.H * (1 - 0.5 * S.relief) * (S.relief > 0 ? 1 : 0.7);
      U.under = cloudLight(U.sun, U.amb, Math.max(y, 0), tau, tau, U.side).map((c, k) => c + U.city[k]);
      u.uSunCol.value.set(...U.sun); u.uAmb.value.set(...U.amb); u.uWest.value.set(...U.west); u.uCity.value.set(...U.city);
      over = over.map((c, k) => c * (1 - share) + U.under[k] * share); open *= 1 - share; through *= 1 - 0.82 * share;
    }
    this.y = Math.max(y, 0);
    this.updateCells(this.scene.cells);
    // the part of a tower under a layer has its shade
    this.cb?.light((h) => { const l = at(h), k = this.layers.reduce((a, o) => a * (o.L && h < o.L.base_m ? 1 - 0.82 * cloudShare(o.L.cover) : 1), 1); return { sun: l.sun.map((c) => c * k), amb: l.amb }; }, night);
  }
  // The lowest closed layer (OVC): its underside is the horizon and the light of the haze below it (SkyLut.shut)
  get closed() { return this.layers.find((o) => o.L && o.L.amt === 'OVC') ?? null; }

  // Where the pattern of a layer stands at t seconds: [x, z] of the ground point under the eye, in widths of the texture
  place(o, x, z, t) { const { off, drift, tile_m } = o.L; return [(x + off[0] - drift[0] * t) / tile_m, (z - off[1] + drift[1] * t) / tile_m]; }

  // Each frame, after the camera has its place. ac: place of the aircraft drawn. Its glass and propeller are see-through too and are drawn 5th and 6th: a layer
  // behind it goes first (2 to 4), one between the eye and it, or round it, after it (10 to 12); of several layers the farther one first.
  // A layer is drawn with the depth of its near face, a plane at the height of its highest top, and most tops are lower. So an aircraft that goes into the layer a
  // little before the eye would be hidden in the clear air over them: the layer is then drawn as from inside, behind the aircraft, and what cloud there is between the two hides it as
  // it does from inside (uCldIn).
  frame(camera, ac, t) {
    const eye = camera.position, y = eye.y, acY = ac.y, near = Math.hypot(ac.x - eye.x, ac.y - y, ac.z - eye.z) < CLOUD_NEAR_M, list = this.layers.filter((o) => o.L), far = (o) => Math.max(o.L.base_m - y, y - o.L.base_m - o.L.thick_m, 0);
    [...list].sort((a, b) => far(b) - far(a)).forEach((o, i) => {
      const lo = o.L.base_m, hi = lo + o.L.thick_m, inside = (y > lo - CLOUD_EDGE_M && y < hi + CLOUD_EDGE_M) || (near && acY > lo && acY < hi), between = inside ? acY <= lo || acY >= hi : y < lo ? acY > lo : acY < hi;
      o.mesh.renderOrder = (between ? 10 : 2) + i; o.mesh.position.set(eye.x, lo, eye.z); o.mesh.scale.set(1, hi - lo, 1);
      o.geo.setDrawRange(...(inside ? this.drum.all : y < lo ? this.drum.floor : this.drum.roof)); o.mat.uniforms.uIn.value = +inside;
    });
    SU.uCldIn.value.z = 0;
    this.layers.forEach((o, i) => {
      if (!o.L) return;
      const [u, v] = this.place(o, 0, 0, t), B = SU.uCldB.value[i]; B.x = u; B.y = v;
      // the cloud round the eye and, with an aircraft near, the mean of it and the cloud round the aircraft: no step where either goes in or out
      const lo = o.L.base_m, hi = lo + o.L.thick_m, at = near ? [eye, ac] : [eye]; let rho = 0, c = [0, 0, 0];
      for (const p of at) {
        if (p.y <= lo || p.y >= hi) continue;
        const h = (p.y - lo) / o.S.H, x = cloudAt(o.S, this.data, this.mips.wide, this.place(o, p.x, p.z, t)), r = cloudRho(o.S, x, h) / at.length; if (r <= 0) continue;
        const up = Math.max(cloudTop(o.S, x) - h, 0) * o.S.H * o.S.sigma, l = cloudLight(o.sun, o.amb, this.y, up, up, o.side); rho += r; c = c.map((a, k) => a + r * (l[k] + o.city[k] * Math.exp(-1.8 * h)));
      }
      if (rho > 0) { SU.uCldIn.value.set(lo, hi, rho * o.S.sigma, 0); SU.uCldInC.value.set(...c.map((a) => a / rho)); }
    });
  }

  // What the cloud round the eye leaves of a thing d metres off (1 outside a cloud), for the few materials without haze
  veil(d) { return Math.exp(-SU.uCldIn.value.z * d); }

  // The Cb and TCU (cells of cloudScene) go to the drawing of 42-cb.js; with no renderer, or at the level of one flat layer, there is none
  updateCells(cells) { this.cells.visible = cells.length > 0; if (this.cb && this.cb.cells !== cells) this.cb.set(cells); }
  // before the picture, once the camera has its place and the sky its tables (SkySystem.updateLuts); timed as `clouds`
  draw(camera, now) { this.cb?.draw(camera, now); }
}
