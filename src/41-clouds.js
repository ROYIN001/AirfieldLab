// ───────────────────────── Clouds: the layers of a weather state, drawn ─────────────────────────
// Plan P7 (docs/research/04-weather.md §7.2, §7.5, §7.6, §8.2). What stands where comes from cloudScene, and the pattern, the shape and the light of a
// cloud from 13-clouds.js; this file draws it. three.js is used inside functions only.
//
// A layer is a slab between its base and its top. One mesh a layer, a flat drum of CLOUD_R round the eye: from below only its floor is drawn, from above
// only its roof, from inside every side of it. So each pixel is drawn once a layer, where its line of sight enters the cloud (or leaves it, from inside), and
// the depth test hides it behind what stands nearer. The shader works out both ends of the way through the slab and reads the pattern at the ends of CLD_N steps:
// on shells round the eye at fixed distances (shellS), with no random shift, so that neighbours in the picture read neighbouring places and nothing flickers. Between them the pattern is a smooth curve and the depth of cloud in it is worked
// out exactly in CLD_SUB parts, without another reading, so the steps do not show. The colour is that of the mean depth of what the eye sees, hazed over the distance to it.
//
// Readings of a texture for a pixel with cloud, a layer (the haze's and the sky's not counted: 4 with the physical sky, none at the low level):
//            pattern   wide sheets   fine heaps and light          sum      a pixel with no cloud
//   flat     1         1             3 of heaps, 2 of the pattern  7        2
//   layers   7         1             5                             13       8
//   volume   12        1             5                             18       13
// The 5: for a cumulus or altocumulus seen from below or from its own height 4 of heaps and 1 of the pattern, else as at the flat level.
// While there is a Cb or TCU, 2 more for its picture and one more look at the sky (cbPixel). It stands in the colour of a layer where it is nearer than the layer.
// At the start of the page, at every level: about 0.2 s of script for the pattern and its averages (cloudNoise, cloudMips; Node on a desktop, a phone takes longer), and 0.1 to 0.2 s for
// the heaps of a storm (cbNoise) before the first one is drawn.
// volume: what the high level draws until its ray marching is built (QUALITY_BUILT, 28-quality.js): the same layers in finer steps
const CLOUD_STEPS = { flat: { CLD_FLAT: '', CLD_N: 1, CLD_SUB: 6 }, layers: { CLD_N: 6, CLD_SUB: 3 }, volume: { CLD_N: 11, CLD_SUB: 2 } };
const CLOUD_R = 59.5e3;               // to the edge of the drawn ground (50-airfield.js)
const CLOUD_WAY_M = 3000;             // a level look through a layer is followed so far, not to its end
const CLOUD_STEP_BLUR = 0.7;          // width the pattern is averaged over, in steps: with less, the steps show as slices
const CLOUD_BLUR_M = 250;             // width over which the light evens out inside a cloud, m (ค่าประมาณ)
const CLOUD_FINE_M = 2900;            // width of the texture for the fine heaps, m (ค่าประมาณ)
const CLOUD_NEAR_M = 150;             // an aircraft in a layer, so near an eye outside it, is drawn as if the eye were in the layer too (frame)
const CLOUD_EDGE_M = 1.5;             // so near the base or the top the eye counts as inside: the near plane of the camera would cut the drum open

const CB_FLASH_RGB = 'vec3(0.45, 0.62, 1.0)';   // the colour of lightning seen through cloud (ค่าประมาณ)
// How a cloud of the colour col looks in the picture before the sky behind it, for the physical sky; dy: sine of the height of the line of sight. A cloud has its
// contrast to the sky behind it (skyBesideK, 39-skylut.js). Before a sky that is not bright, and against the ground, it gets a shoulder of its own instead, or all of
// its lit side would be one white.
const CLOUD_LOOK_GLSL = /* glsl */`
#ifdef USE_SKYLUT
float skyOwnK(vec3 c) { float y = max(c.r, max(c.g, c.b)) * toneMappingExposure; return y > 0.55 ? (0.55 + 0.38 * log(1.0 + (y - 0.55) / 0.38)) / y : 1.0; }
vec3 cloudLook(vec3 col, vec3 sky, float dy) {
  col *= mix(skyOwnK(col), skyBesideK(col, sky), smoothstep(0.4, 1.0, max(sky.r, max(sky.g, sky.b)) * skyGlareK(sky) * toneMappingExposure) * smoothstep(-0.12, 0.0, dy));
  return col;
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
uniform vec3 uSunCol, uAmb, uCity;
float cldX(vec2 u, float wide, float lod) {
  float l = clamp(lod, 0.0, 8.99); int i = int(l);
  return mix(uS[i], uS[i + 1], l - float(i)) * (dot(textureLod(uCldTex, u, l).rba, uC.xyz) - 0.5 + uB.z * wide) - uA.x;
}
float cldWide(vec2 u, float lod) { return textureLod(uCldTex, CLD_TURN * u, max(${cldF(CLOUD_WIDE)}, lod - 2.0)).a - 0.5; }
float X[CLD_N + 1];                                   // x at the ends of the steps
#ifdef CLD_FLAT
// Where on the way the part t (0…1) of the steps ends, m from its start: even steps for an eye far off, w 0; the nearer the eye, the shorter the first ones
float cldAt(float t, float L, float w) { return L * t * (1.0 - w + w * t); }
#else
// The readings stand on shells round the eye at fixed distances, whatever the way through the slab: hung on its start they slid along the pattern from one row of the
// picture to the next, and a cloud seen level fell into plates and teeth. Between shell u and u + 1 lies 1 / SH_N of the way of a look that goes down or up through the
// layer (SH_N steps to a way), never more than 1 / SH_N of CLOUD_WAY_M; near an eye in or close to the layer the shells stand closer. shB: height of the layer over or under
// the eye in thicknesses; to shA m the distance grows by a factor, to shE m by the square, then evenly; shU: the shell where the way starts, shI the whole one under it
const float SH_W = ${cldF(CLOUD_WAY_M)}, SH_N = float(CLD_N - 1);
float shB, shA, shE, shU, shI;
float shellS(float u) { float a = SH_N * min(2.0 * shB - 0.5, 0.0), q = 0.5 + u / SH_N; return u >= 0.0 ? shE + u * SH_W / SH_N : u >= a ? SH_W * q * abs(q) : shA * exp((u - a) / (SH_N * shB)); }
float shellU(float s) { return s >= shE ? (s - shE) * SH_N / SH_W : s >= shA ? SH_N * (sqrt(s / SH_W) - 0.5) : SH_N * (min(2.0 * shB - 0.5, 0.0) + shB * log(max(s, 1e-3) / shA)); }
void shells(float y0) { shB = max(max(-y0, y0 - 1.0), 1e-3); shA = SH_W * shB * min(4.0 * shB, 1.0); shE = SH_W * max(shB, 0.25); }
#endif
// Walks the way through the slab: from s0 m on (at the flat level over L m), the height being y0 + dy · s in shares of the thickness, each step in CLD_SUB parts, with fine added to
// the pattern. Between the readings the pattern is a smooth curve through them (Catmull and Rom); in a part it and the height are
// straight lines, so the depth of cloud in it is worked out exactly, and what comes out has no steps in it.
// Returns the share of light stopped; at: the mean depth of what stops it, m from s0; hp, top, xp: height, top and x there
float cldWalk(float y0, float dy, float s0, float L, float w, float fine, out float at, out float hp, out float top, out float xp) {
  const int M = CLD_SUB;
  float H = uA.z - uA.y, T = 1.0, e0 = 0.0, x0 = 0.0, h0 = 0.0, q0 = 0.0, gb = H / ${cldF(CLOUD_BASE_SOFT)}; vec4 sum = vec4(0.0);
  for (int k = 0; k <= CLD_N * M; k++) {
    int i = min(k / M, CLD_N - 1); float f = float(k - i * M) / float(M), shown = 1.0;
    #ifdef CLD_FLAT
    float q1 = cldAt(float(k) / float(CLD_N * M), L, w);
    #else
    float u = shI + float(k) / float(M), q1 = max(shellS(u) - s0, 0.0); if (i == 0) f = max(u - shU, 0.0) / max(shI + 1.0 - shU, 1e-4);
    shown = clamp(shU + SH_N - u + 0.5 / float(M), 0.0, 1.0);   // the last step fades out: the way is SH_N shells long wherever it starts
    #endif
    float h1 = y0 + dy * (s0 + q1);
    float b = X[i], c1 = X[i + 1], ma = 0.5 * (c1 - X[max(i - 1, 0)]), mb = 0.5 * (X[min(i + 2, CLD_N)] - b);
    float x1 = b + f * (ma + f * (3.0 * (c1 - b) - 2.0 * ma - mb + f * (2.0 * (b - c1) + ma + mb))) + fine;
    float foot = uD.y > 0.0 ? ${cldF(CLOUD_FOOT)} / H * (1.0 - smoothstep(-1.5, 1.5, x1 + uA.x)) : 0.0, e1 = min((cloudTop(uA, uD, x1) - h1) * uB.w, (h1 - foot) * gb);
    if (k > 0 && max(e0, e1) > 0.0) {
      vec2 e = vec2(e0, e1), g = mix(0.5 * e * e, e - 0.5, step(1.0, e)) * step(0.0, e);   // the integral of the density, clamped to 0…1, over e
      float de = e1 - e0, tau = shown * uD.z * (q1 - q0) * (abs(de) > 1e-3 ? (g.y - g.x) / de : clamp(0.5 * (e0 + e1), 0.0, 1.0)) * clamp(0.5 * (x0 + x1) / ${cldF(CLOUD_WISP)}, 0.0, 1.0), a = T * (1.0 - exp(-tau));
      float in0 = e0 < 0.0 ? -e0 / de : 0.0, in1 = e1 < 0.0 ? e0 / -de : 1.0, c = in0 + (in1 - in0) * inversesqrt(4.0 + tau * tau);   // where in the part, by weight
      sum += a * vec4(mix(q0, q1, c), mix(h0, h1, c), cloudTop(uA, uD, mix(x0, x1, c)), mix(x0, x1, c)); T -= a;
    }
    e0 = e1; x0 = x1; h0 = h1; q0 = q1;
  }
  sum /= max(1.0 - T, 1e-5); at = sum.x; hp = sum.y; top = max(sum.z, hp); xp = sum.w - fine;
  return 1.0 - T;
}
// The top over a place for the light: cloudTop without its corner at the threshold, which would draw a line round every heap
float cldLitTop(float x) { return min((1.0 - exp(-uD.x * 0.25 * log(1.0 + exp(4.0 * clamp(x, -9.0, 9.0))))) * 1.25, 1.0) * (1.0 - uD.y * (1.0 - smoothstep(-1.5, 1.5, x + uA.x))); }
void main() {
  vec3 v = vWP - cameraPosition, d = normalize(v);
  if (uIn > 0.5 && vFace * d.y < 0.0) discard;        // from inside: only where the way leaves the layer
  float H = uA.z - uA.y, y0 = (cameraPosition.y - uA.y) / H, dy = d.y / H; if (abs(dy) < 1e-8) dy = 1e-8;    // heights in shares of the thickness
  float ea = -y0 / dy, eb = (1.0 - y0) / dy, s0 = max(min(ea, eb), 0.0), s1 = min(max(ea, eb), ${cldF(CLOUD_R)} / max(length(d.xz), 1e-3));
  if (s1 <= s0) discard;
  float L = min(s1 - s0, ${cldF(CLOUD_WAY_M)}), w = L / (L + 3.0 * s0), pix = min(min(length(dFdx(d)), length(dFdy(d))), 0.02), slant = pow(max(abs(d.y), 0.01), -0.7);
  // (pix, the angle of a pixel: the lesser of the two, for in the row where the roof or the floor meets the horizon the neighbour of a pixel lies behind the eye, and the greater one
  // gave the mean of the whole pattern there, a white line across the picture)
  // The averages to read: by the width of a pixel on the slab (longer along the sight, by a part of 1 / sine), and by the step
  float px = uA.w * ${cldF(CLOUD_NOISE.size)}, lod; vec2 o = cameraPosition.xz * uA.w + uB.xy;
  #ifdef CLD_FLAT
  // one reading, where the way is a quarter up the layer: a flat picture of the cloud, with the thickness and the light of a real one
  float sf = clamp((0.25 - y0) / dy, s0, s0 + L); lod = log2(max(1.0, px * pix * sf * slant)); vec2 u = o + d.xz * sf * uA.w;
  float wm = cldWide(u, lod), big = X[0] = X[1] = cldX(u, wm, lod);
  #else
  shells(y0); shU = shellU(s0); shI = floor(shU);
  float wm = cldWide(o + d.xz * shellS(shU + 0.4 * SH_N) * uA.w, log2(px * 0.2 * L)), big = -9.0, bw = 0.0, bs = 0.0;
  for (int i = 0; i <= CLD_N; i++) {                  // the first one where the way starts, so an underside near by keeps its outline
    float u = i == 0 ? shU : shI + float(i), s = shellS(u), l = log2(max(1.0, px * max(pix * s * slant, ${cldF(CLOUD_STEP_BLUR)} * (shellS(u + 0.5) - shellS(u - 0.5)))));
    X[i] = cldX(o + d.xz * s * uA.w, wm, l); big = max(big, X[i]);
    // the place on the way that lies deepest in the cloud, for its heaps (below). The first and the last count by the part of their step that is on the way, or the place would jump
    // where the way starts on another shell
    float h = y0 + dy * min(s, s1), q = (exp(5.0 * min(cloudTop(uA, uD, X[i] + 0.3) - h, 2.0 * h)) * step(-0.05, h) * step(h, 1.05) + 1e-5) * (i == 0 ? shI + 1.0 - shU : i == CLD_N ? shU - shI : 1.0); bw += q; bs += q * u;
  }
  bs = shellS(bs / bw); lod = log2(max(1.0, px * max(pix * bs * slant, ${cldF(CLOUD_STEP_BLUR)} * (shellS(shellU(bs) + 0.5) - shellS(shellU(bs) - 0.5)))));
  #endif
  if (big < -0.4) discard;
  // Fine heaps, 180 m across and less, on the edges and in the light: how high they are here, 0 … 1, and 70 m on toward the sun.
  float lf = ${cldF(+Math.log2(CLOUD_NOISE.size / CLOUD_FINE_M).toFixed(3))}, dn = smoothstep(0.05, 0.4, -d.y), fine, heap, heap1; vec2 of = cameraPosition.xz + uB.xy / uA.w, sh = normalize(uSunW.xz + 1e-5) * 70.0 / ${cldF(CLOUD_FINE_M)};
  #ifdef CLD_FLAT
  const bool body = false;
  #else
  // A cumulus seen from below or from its own height shows its side, so they lie on the body of the cloud: read where the way is deepest in it, the height laid along the
  // line of sight. That place moves with the eye, so they are read at the two places round it that stand 450 m apart on the ground and mixed: they stay where they are. (A look up
  // past 25 to 55 degrees takes the place itself: the two would turn about the point overhead.)
  bool body = y0 <= 1.0 && uD.y == 0.0;
  if (body) {
    float ln = max(length(d.xz), 1e-3), f = bs * ln, r0 = dot(cameraPosition.xz, d.xz) / ln, r = (r0 + f) / 450.0, k0 = floor(r), up1 = smoothstep(0.4, 0.8, abs(d.y)), f0 = mix(k0 * 450.0 - r0, f, up1), f1 = mix(k0 * 450.0 + 450.0 - r0, f, up1), l = lf + log2(pix * bs / max(abs(d.y), 0.35) + 1e-6);
    vec2 n = d.xz / ln, a = (of + n * (f0 - (y0 + dy * f0 / ln) * H * ln)) / ${cldF(CLOUD_FINE_M)}, b = (of + n * (f1 - (y0 + dy * f1 / ln) * H * ln)) / ${cldF(CLOUD_FINE_M)};
    heap = mix(textureLod(uCldTex, a, l).g, textureLod(uCldTex, b, l).g, r - k0); heap1 = mix(textureLod(uCldTex, a + sh, l).g, textureLod(uCldTex, b + sh, l).g, r - k0); fine = 0.5 * (heap - 0.5);
  }
  #endif
  // Else they are read where the way crosses one height of the layer (a quarter of the thickness off, from inside), so they stay where they are while the eye moves. A flat look
  // crosses many of them within one pixel: their mean is read, along the sight, and they fade out, or they would tear a cloud far off into a comb of dashes (as would their
  // light). It keeps the shape the pattern gives it. From below they are weaker than from above and fade out sooner, or a cloud falls into chips and its sides into strips.
  if (!body) {
    float sp = clamp(((d.y > 0.0 ? max(0.4, y0 + 0.25) : min(0.4, y0 - 0.25)) - y0) / dy, s0, s1);
    fine = (textureLod(uCldTex, (of + d.xz * sp) / ${cldF(CLOUD_FINE_M)}, lf + log2(pix * sp / max(abs(d.y), 0.01) + 1e-6)).g - 0.5) * (uD.y > 0.0 ? 0.4 : d.y > 0.0 ? 0.35 : 0.9) * smoothstep(0.03, d.y > 0.0 ? 0.5 : 0.22, abs(d.y));
  }
  float at, hp, top, x0, a = cldWalk(y0, dy, s0, L, w, fine, at, hp, top, x0);
  if (a < 0.004) discard;
  at += s0;
  vec3 p = d * at; float y = max(uSunW.y, 0.0), ls = max(lod, log2(px * ${cldF(CLOUD_BLUR_M)}));
  // Light wanders some hundred metres inside a cloud, so its thickness over a place counts as the average round it; that lights the edges and the heaps on
  // top and leaves the hollows between them dark. The fine heaps have a side to the sun and one away from it, by their height here and 70 m on toward the sun.
  // Looking down (dn) they count in full, and what lies low between them gets less light.
  float fa = (uD.y > 0.0 ? 0.4 : 0.9) * mix(0.4, 1.0, dn); vec2 up2 = o + p.xz * uA.w;
  if (!body) {
    float lev = smoothstep(0.0, 0.25, abs(d.y)), l = lf + log2(pix * at + 1e-6); vec2 u = (of + p.xz + vec2(0.6, -0.8) * hp * H * (1.0 - dn)) / ${cldF(CLOUD_FINE_M)};
    heap = mix(0.5, textureLod(uCldTex, u, l).g, lev); heap1 = mix(0.5, textureLod(uCldTex, u + sh, l).g, lev); x0 = cldX(up2, wm, ls);
  } else ls = lod;                                    // x0 is that of the readings on the way
  // and toward the sun: how much cloud stands over the way there, and does the top face the sun or lean away
  float ds = min(0.45 * H, 260.0) / max(uSunW.y, 0.3), dh = ds * length(uSunW.xz), tm = cldLitTop(x0), t0 = cldLitTop(x0 + fa * (heap - 0.5));
  float t1 = cldLitTop(cldX(up2 + uSunW.xz * ds * uA.w, wm, ls)), g = mix(1.0, 0.4, dn) * (t1 - tm) * H / max(dh, 1.0) + (cldLitTop(x0 + fa * (heap1 - 0.5)) - t0) * H / mix(300.0, 140.0, dn);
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
  vec3 col = uSunCol * shade * ${cldF(CLOUD_LIT.face)} * ((1.0 - k) * face + rim + k * max(${cldF(CLOUD_LIT.low)}, y) * ${cldF(CLOUD_LIT.through)} * Th)
    + uAmb * mix(1.0, ${cldF(CLOUD_LIT.amb[0])} + ${cldF(CLOUD_LIT.amb[1])} * Th, 1.0 - exp(-up / ${cldF(CLOUD_LIT.ambNear)}))
    + uCity * (0.35 + 0.65 * clamp(1.0 - hp, 0.0, 1.0));
  // the lightning of a Cb shines on the clouds round it
  if (uCbFl.w > 0.0) { vec3 f = cameraPosition + p - uCbFl.xyz; col += ${CB_FLASH_RGB} * uCbFl.w / pow(1.0 + dot(f, f) / 6.0e6, 2.0); }
  float below = smoothstep(-0.1, 0.1, y0 - hp);       // 1: seen from above
  col *= mix(1.0, 0.6, below * dn);                   // looked down on, the tops fill the picture: the eye takes less of their light, or they are one flat white (ค่าประมาณ)
  #ifdef USE_SKYLUT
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
  if (uCbOn.z > 0.5) { float far; vec4 cb = cbPixel(d, far); col = mix(col, cb.rgb, cb.a * smoothstep(-400.0, 400.0, at - far)); }   // a storm stands before this layer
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
          uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.3, 0.35, 0.4) }, uCity: { value: new THREE.Vector3() }, ...SU },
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
      SU.uCldA.value[i].set(S.z, L.base_m, L.base_m + L.thick_m, 1 / L.tile_m); SU.uCldB.value[i].set(0, 0, S.k, S.H / S.soft);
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

  // The light on each layer. at(h): { sun, amb } at h metres: sunlight across the beam and the irradiance of the sky; y: sine of the sun's height; night 0…1. From the top down:
  // what stands under another layer gets less sun and, in the share of the sky that is hidden, the light of its underside. `under`: the radiance of a layer's base.
  light(y, at, night) {
    let through = 1, open = 1, over = [0, 0, 0];
    for (let i = this.layers.length - 1; i >= 0; i--) {
      const { L, S, mat } = this.layers[i]; if (!L) continue;
      const { sun, amb } = at(L.base_m + L.thick_m), share = cloudShare(L.cover), u = mat.uniforms, U = this.layers[i];
      U.sun = sun.map((c) => c * through); U.amb = amb.map((c, k) => (c / Math.PI) * 0.95 * open + over[k] * (1 - open)); U.side = 1 - share;
      // Bangkok's light on the base (ค่าประมาณ): the more the lower, a good part of it gone at the height of middle clouds
      const city = night * (0.6 + 2.6 * Math.exp(-L.base_m / 700)); U.city = [0.0034 * city, 0.0024 * city, 0.0014 * city];
      const tau = S.sigma * S.H * (1 - 0.5 * S.relief) * (S.relief > 0 ? 1 : 0.7);
      U.under = cloudLight(U.sun, U.amb, Math.max(y, 0), tau, tau, U.side).map((c, k) => c + U.city[k]);
      u.uSunCol.value.set(...U.sun); u.uAmb.value.set(...U.amb); u.uCity.value.set(...U.city);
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
        const up = Math.max(cloudTop(o.S, x) - h, 0) * o.S.H * o.S.sigma, l = cloudLight(o.sun, o.amb, this.y, up, up, o.side); rho += r; c = c.map((a, k) => a + r * (l[k] + o.city[k]));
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
