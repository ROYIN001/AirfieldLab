// ───────────────────────── Physical sky on the GPU: look-up tables, sky dome, haze ─────────────────────────
// Plan P6 (docs/research/04-weather.md §6.8, §7.1, §7.4). The physics, its sources and the JavaScript twins of every GLSL
// function below are in 12-skylut.js ([H20] is Hillaire 2020); this file draws them. three.js is used inside functions only.
//
// Four tables, none of them read back by the page:
//   column table 128×64 (32-bit floats, from skyColumns)   when the height of the haze changes (hazeH). exp(−β · column) is the
//                                                          transmittance table of [H20] §5.2
//   Ψ table 64×32 (32-bit floats, from skyPsiTable)        when the visibility changes ([H20] §5.5)
//   sky view 200×100, 'mobile' 96×50 (half floats)         the sky round the camera ([H20] §5.3): when the sun or the visibility
//                                                          changes, or the camera climbs or sinks by more than SKY_VIEW_DH
//   haze atlas 32×32×32, 'mobile' 32×32×16 (half floats)   the colour of the haze in front of the camera at 32 or 16 distances
//                                                          ([H20] §5.4, aerial perspective): every frame in which the camera moved
// A second sky view from the ground feeds the image-based light. All hold page radiance, so no tone curve and no exposure.
// Everything is drawn by SkyLut.update (each frame) and SkyLut.captureView (before the image-based light is made again).
// The sizes: 'pc' at the high quality level, 'mobile' at the medium one (skyLut of QUALITY, 28-quality.js).
const SKY_SIZES = { pc: { view: [200, 100], slices: 32 }, mobile: { view: [96, 50], slices: 16 } };
const SKY_AP_W = 32;                                  // texels along each side of a slice of the haze atlas
// The haze atlas ends where the drawn ground does (a 120 km square, 50-airfield.js). Over the last stretch everything runs into the
// colour of the dome behind it (skyFog, skyPathT), so the edge of the ground shows no line.
const SKY_AP_M = 60e3, SKY_AP_FADE = [46e3, 59e3];
const SKY_VIEW_DH = (h) => Math.max(1, 0.005 * h);    // under half a percent of the haze above the camera
const SKY_KNEE = 0.5, SKY_SOFT = 0.3;                 // the soft shoulder of a bright sky, skyGlare (estimates, ค่าประมาณ)
const SKY_BESIDE = [0.4, 1.0, 1.6, 0.75];              // clouds against it, skyBesideK: from and to which exposed value of the sky, exponents (estimates)

const glf = (x) => { const s = x.toPrecision(9); return /[.e]/.test(s) ? s : s + '.0'; };
const glv = (a) => `vec3(${a.map(glf).join(', ')})`;

// ── What every hazed surface, the clouds and the dome read: the sky-view table, the transmittance to a point and the colour of
// the haze in front of it ──
const SKY_READ_GLSL = () => /* glsl */`
const float SKY_PI = 3.141592653589793;
uniform vec3 uSkyHaze;                                // extinction of the haze at the ground by colour, 1/m (bMe)
uniform sampler2D uSkyView; uniform vec4 uSkyViewN;   // the sky view; its width and height in texels, the eye's height (m), horizon (rad)
uniform sampler2D uSkyAP; uniform vec4 uSkyAPn;       // the haze atlas; 1 / picture size in pixels, slices, slices − 1
uniform vec2 uSunAz; uniform vec2 uCityDir; uniform float uSkyCity; uniform vec3 uSkyGround;   // the ground's radiance, for the dome
uniform vec4 uSkyShut;                                // the light under a closed cloud layer (page radiance), and how far the clouds have closed (skyClosed)
const vec3 SKY_BR = ${glv(SKYLUT.bR)};
vec2 skyViewUV(float lh, float dy, float cosAz) {
  float l = asin(clamp(dy, -1.0, 1.0)) - lh;
  return vec2(acos(clamp(cosAz, -1.0, 1.0)) / SKY_PI, 0.5 + 0.5 * sign(l) * sqrt(abs(l) / (0.5 * SKY_PI - sign(l) * lh)));
}
// The glow of Bangkok, south of the field, on the haze at night (an estimate, ค่าประมาณ): between the two of the analytic sky, 0.009 /
// 0.005 / 0.002 above and 0.013 / 0.007 / 0.003 at the horizon, where its fog palette adds a glow of its own
vec3 skyCity(float dy, vec2 az) { return uSkyCity * vec3(0.011, 0.006, 0.0024) * pow(max(dot(az, uCityDir), 0.0), 3.0) * exp(-max(dy, 0.0) * 18.0); }
vec3 skyShut(vec3 c) { return mix(c, uSkyShut.rgb, uSkyShut.w); }
// The sky-view table along a direction of elevation sine dy; az = its unit azimuth. Above the horizon the sky, without disc and
// stars (a = 1); below it the haze over the round Earth's ground, as the colour it has where it closes, and its share a
vec4 skyView(float dy, vec2 az) {
  vec2 p = skyViewUV(uSkyViewN.w, dy, dot(az, uSunAz)) * (uSkyViewN.xy - 1.0) + 0.5;
  float m = 0.5 * uSkyViewN.y;                        // the horizon lies between two rows: no blending across it
  p.y = p.y > m ? max(p.y, m + 0.5) : min(p.y, m - 0.5);
  vec4 s = textureLod(uSkyView, p / uSkyViewN.xy, 0.0);
  return vec4(skyShut(s.rgb) + skyCity(dy, az), s.a);
}
vec3 skyDome(float dy, vec2 az) { vec4 s = skyView(dy, az); return mix(uSkyGround, s.rgb, s.a); }
vec2 skyAz(vec3 v) { return v.xz / max(length(v.xz), 1e-6); }
float skyPathM(float h0, vec3 v, float H) {           // metres of ground-level air on the way (hazeDepth with extinction 1)
  float k = v.y / H, m = abs(k) < 1e-3 ? 1.0 - k / 2.0 + k * k / 6.0 : (1.0 - exp(-k)) / k;
  return length(v) * exp(-max(h0, 0.0) / H) * m;
}
vec3 skyPathT(float h0, vec3 v) {
  vec3 T = exp(-(uSkyHaze * skyPathM(h0, v, uHazeH) + SKY_BR * skyPathM(h0, v, ${glf(SKYLUT.hR)})));
  return T * (1.0 - smoothstep(${glf(SKY_AP_FADE[0])}, ${glf(SKY_AP_FADE[1])}, length(v)));
}
// The haze in front of the point v (from the eye, at this pixel) with the transmittance T: skyFogColor. The atlas gives it for
// thin haze; as it closes, the sky behind takes over, read here and not from the coarse atlas, so that a far object ends in
// exactly the colour of the dome beside it. Where the ground ends it is the dome, below the horizon too.
vec3 skyFog(vec3 v, vec3 T) {
  float r = length(v), s = sqrt(min(r / ${glf(SKY_AP_M)}, 1.0)) * uSkyAPn.w, k = min(floor(s), uSkyAPn.w - 1.0), dy = v.y / r;
  vec2 p = clamp(gl_FragCoord.xy * uSkyAPn.xy, 0.0, 1.0) * ${glf(SKY_AP_W - 1)} + 0.5, q = vec2(1.0 / (${glf(SKY_AP_W)} * uSkyAPn.z), ${glf(1 / SKY_AP_W)}), az = skyAz(v);
  vec3 c = mix(textureLod(uSkyAP, (p + vec2(k * ${glf(SKY_AP_W)}, 0.0)) * q, 0.0).rgb, textureLod(uSkyAP, (p + vec2((k + 1.0) * ${glf(SKY_AP_W)}, 0.0)) * q, 0.0).rgb, s - k);
  vec4 S = skyView(dy, az);
  c = mix(skyShut(c), S.rgb, 1.0 - T);
  return r > ${glf(SKY_AP_FADE[0])} ? mix(c, mix(uSkyGround, S.rgb, S.a), smoothstep(${glf(SKY_AP_FADE[0])}, ${glf(SKY_AP_FADE[1])}, r)) : c;
}
// The sky round a low sun is many times brighter than the rest of the picture. An eye adapts to it part by part; one exposure for
// the whole picture burns it to white over some 60°. So before the tone curve the sky, the haze and the disc, and nothing else,
// get a soft shoulder: from the exposed value ${SKY_KNEE} up (over that of the noon horizon) it grows with the logarithm only. The
// value is that of the brightest colour, not the luminance: the red of a low sun is 2 to 5 times its luminance, and alone at
// the white end of the tone curve, with green still rising, it turned an orange sky lemon yellow
float skyGlareK(vec3 c) {
  #ifdef TONE_MAPPING
    float y = max(c.r, max(c.g, c.b)) * toneMappingExposure, k = ${glf(SKY_KNEE)}, s = ${glf(SKY_SOFT)};
    if (y > k) return (k + s * log(1.0 + (y - k) / s)) / y;
  #endif
  return 1.0;
}
vec3 skyGlare(vec3 c) { return c * skyGlareK(c); }
// The same for a cloud of the colour c seen against the sky behind it. An eye that has adapted to that sky judges the cloud by its contrast to it, so
// the cloud gets the shoulder of the sky, not one of its own. And where the sky is bright, the flat end of the tone curve would press the two into one
// white (toward the afternoon sun 3 L* were left between them), so there the contrast is raised first by about what the curve takes: more for
// a cloud brighter than its sky, which has little room left under white, than for a darker one; but less the more colour it has (its least over
// its greatest colour), or the peach clouds of a low sun would bleach to white. Estimates (ค่าประมาณ), set by eye and by the lightness between
// cloud and gap (cloudProbe, test/shots.mjs); before a sky darker than ${SKY_BESIDE[0]} (exposed) a cloud stays as it is.
float skyBesideK(vec3 c, vec3 sky) {
  float k = skyGlareK(sky);
  #ifdef TONE_MAPPING
    const vec3 Y = vec3(0.2126, 0.7152, 0.0722);
    float r = max(dot(c, Y), 1e-6) / max(dot(sky, Y), 1e-6);
    k *= pow(r, (r > 1.0 ? ${glf(SKY_BESIDE[2])} * min(c.r, min(c.g, c.b)) / max(c.r, max(c.g, max(c.b, 1e-6))) : ${glf(SKY_BESIDE[3])}) * smoothstep(${glf(SKY_BESIDE[0])}, ${glf(SKY_BESIDE[1])}, max(sky.r, max(sky.g, sky.b)) * k * toneMappingExposure));
  #endif
  return k;
}
// half a step of an 8-bit screen, spread as interleaved gradient noise (J. Jimenez, SIGGRAPH 2014), so that twilight
// and fog show no bands
vec3 skyDither() { return vec3((fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5) / 255.0); }
`;
// The haze of 30-render.js (patchShaderChunks) with the colours above: the same place (display-linear light, before the sRGB
// encode, the haze tone-mapped first), so a black object at the visibility keeps its 5 % in green. The transmittance has a
// colour now: the air and the haze take more blue than red.
const SKY_FOG_CHUNK = `#if defined( USE_FOG ) && defined( USE_HZFOG ) && defined( FOG_EXP2 )
{
  vec3 fogT = skyPathT( cameraPosition.y, vFogW ), fogC = skyFog( vFogW, fogT );
  #ifdef TONE_MAPPING
    fogC = toneMapping( skyGlare( fogC ) );
  #endif
  gl_FragColor.rgb = fogC + ( gl_FragColor.rgb - fogC ) * fogT;
}
#endif
`;
const SKY_MIRROR_CHUNK = '\n#if defined( USE_HZFOG ) && defined( RE_IndirectSpecular )\n  reflectedLight.indirectSpecular = skyGlare( reflectedLight.indirectSpecular );\n#endif\n';
const SKY_FOG_DITHER = '\n#if defined( USE_FOG ) && defined( USE_HZFOG )\n  gl_FragColor.rgb += skyDither();\n#endif\n';

// ── The physics: twins of the functions of the same names in 12-skylut.js, which explains them ──
const SKYLUT_GLSL = () => /* glsl */`
const float SKY_R = ${glf(SKYLUT.R)}, SKY_TOP = ${glf(SKYLUT.top)}, SKY_HR = ${glf(SKYLUT.hR)}, SUN_R = ${glf(SKYLUT.sunR)};
const vec3 SKY_BO = ${glv(SKYLUT.bO)};
uniform sampler2D uSkyCol, uSkyPsi;
uniform vec3 uSkySun; uniform vec4 uSkyK;             // toward the sun; page radiance per rel by colour (skyScale), veil
uniform vec3 uSkyHazeT, uSkyHazeP;                    // extinction of diffuse light by the haze, by colour (bMt); its ssa, g and lost
float skyAlt(float h, float mu, float t) {
  float k = h * (2.0 * SKY_R + h) + t * (2.0 * (SKY_R + h) * mu + t);
  return max(0.0, k / (sqrt(SKY_R * SKY_R + k) + SKY_R));
}
float skyHorizonMu(float h) { return -sqrt(h * (2.0 * SKY_R + h)) / (SKY_R + h); }
float skyTopDist(float h, float mu) {
  float b = (SKY_R + h) * mu, c = (SKY_TOP - h) * (2.0 * SKY_R + SKY_TOP + h), q = sqrt(b * b + c);
  return b > 0.0 ? c / (q + b) : q - b;
}
float skyGroundDist(float h, float mu) {
  float b = (SKY_R + h) * mu, c = h * (2.0 * SKY_R + h), d = b * b - c;
  return mu < 0.0 && d >= 0.0 ? c / (sqrt(d) - b) : -1.0;
}
float skyOzone(float h) { return max(0.0, 1.0 - abs(h - ${glf(SKYLUT.oMid)}) / ${glf(SKYLUT.oHalf)}); }
vec2 skyColUV(float h, float mu) {
  float m = skyHorizonMu(h);
  return sqrt(clamp(vec2((mu - m) / (1.0 - m), h / SKY_TOP), 0.0, 1.0));
}
vec2 skyPsiUV(float h, float y) {
  return vec2(0.5 + 0.5 * (y < 0.0 ? max(-1.0, 4.0 * y) : (sqrt(0.0625 + 3.0 * min(y, 1.0)) - 0.25) / 1.5), pow(clamp(h / SKY_TOP, 0.0, 1.0), 1.0 / 3.0));
}
vec4 skyFetch(sampler2D t, vec2 uv) {
  ivec2 n = textureSize(t, 0); vec2 p = uv * vec2(n - 1); ivec2 i = min(ivec2(p), n - 2); vec2 f = p - vec2(i);
  return mix(mix(texelFetch(t, i, 0), texelFetch(t, i + ivec2(1, 0), 0), f.x), mix(texelFetch(t, i + ivec2(0, 1), 0), texelFetch(t, i + ivec2(1, 1), 0), f.x), f.y);
}
vec3 skyBeer(vec3 bM, vec3 col) { return exp(-(SKY_BR * col.x + bM * col.y + SKY_BO * col.z)); }
float skySunVis(float h, float sunY) { return smoothstep(-SUN_R, SUN_R, sunY - skyHorizonMu(h)); }
float skyPhaseR(float c) { return 0.0596831036594608 * (1.0 + c * c); }
float skyPhaseM(float c, float g) { return 0.0795774715459477 * (1.0 - g * g) / pow(1.0 + g * g - 2.0 * g * c, 1.5); }
float skySmooth(float c, float g) { return 0.0795774715459477 * (1.0 + 3.0 * g / (1.0 + g) * c); }
float skyPeak(float c, float g) {
  float q = 1.5 * c * c - 0.5;
  return (skyPhaseM(c, g) - 0.0795774715459477 * (1.0 + 3.0 * g * c + 5.0 * g * g * q)) / (g * g) + 0.0795774715459477 * (1.0 + 3.0 * c + 5.0 * q);
}
float skyGlowG(float g, float x) { return max(0.1, pow(g, 1.0 + ${glf(SKYLUT.glowK)} * x)); }
float skyGlowLow(float dy, float sunY) { return ${glf(SKYLUT.lowK)} * (1.0 - clamp(max(dy, 0.0) / max(sunY, 1e-3), 0.0, 1.0)); }
float skyLost(float mu) { return uSkyHazeP.z * (1.0 - smoothstep(0.0, 0.25, mu)); }
void skyMarch(float h, float dy, float ct, float tMax, bool near, int N, out vec3 L, out vec3 T, out vec3 C) {
  float g = uSkyHazeP.y, f = g * g, pR = skyPhaseR(ct), pS = skySmooth(ct, g), side = (ct - dy * uSkySun.y) / sqrt(max(1e-9, 1.0 - uSkySun.y * uSkySun.y));
  float x1 = f * uSkyHaze.g * uSkyHazeP.x, low = skyGlowLow(dy, uSkySun.y), xv = 0.0, s0 = 0.0;
  vec3 bMs = uSkyHaze * uSkyHazeP.x, bT = near ? uSkyHaze : mix(uSkyHazeT, uSkyHaze, skyLost(dy)), bI = bMs * (1.0 - f);
  if (near) bI *= mix(vec3(1.0), uSkyHaze / uSkyHazeT, smoothstep(-0.1, 0.05, dy));
  vec3 Td = vec3(1.0), D = vec3(0.0); L = vec3(0.0); T = vec3(1.0);
  for (int k = 0; k < N; k++) {
    float s1 = float(k + 1) / float(N), sm = (float(k) + 0.5) / float(N), t = tMax * sm * sm, dt = tMax * (s1 * s1 - s0 * s0); s0 = s1;
    float a = skyAlt(h, dy, t), sy = ((SKY_R + h) * uSkySun.y + t * ct) / (SKY_R + a), vis = skySunVis(a, sy);
    float dR = exp(-a / SKY_HR), dM = exp(-a / uHazeH);
    vec3 col = skyFetch(uSkyCol, skyColUV(a, sy)).rgb, B = skyBeer(mix(uSkyHazeT, uSkyHaze, skyLost(sy)), col) * vis; vec4 P = skyFetch(uSkyPsi, skyPsiUV(a, sy));
    float pM = f * exp(-low * x1 * col.y) * skyPeak(ct, skyGlowG(g, x1 * (col.y + xv + 0.5 * dM * dt)));
    xv += dM * dt;
    vec3 r = SKY_BR * dR, o = SKY_BO * skyOzone(a), i = bI * dM, ex = r + uSkyHaze * dM + o, exd = r + bT * dM + o, e = exp(-ex * dt), ed = exp(-exd * dt);
    L += T * B * bMs * (dM * pM) * (1.0 - e) / ex;
    D += Td * max(vec3(0.0), B * (r * pR + i * pS) + P.rgb * (r + i * (1.0 + P.a * side))) * (1.0 - ed) / exd;
    T *= e; Td *= ed;
  }
  C = L / max(1.0 - T, 1e-6) + D / max(1.0 - Td, 1e-6); L += D;
}
vec3 skyNight(float h, vec3 d) {                      // page radiance
  float sy = uSkySun.y, late = (1.0 - smoothstep(-0.14, -0.058, sy)) * smoothstep(-0.30, -0.02, sy), dy = max(d.y, 0.0);
  float far = exp(-uSkyHazeT.g * skyFetch(uSkyCol, skyColUV(h, d.y)).y), az = dot(uSkySun.xz, d.xz) / max(length(uSkySun.xz) * length(d.xz), 1e-9);
  float v = late * uSkyK.w * (1.0 + 2.5 * pow(1.0 - dy, 3.0) * far * smoothstep(-1.0, 0.0, az)), glow = late * far * pow(max(0.0, az), 4.0) * exp(-dy * 7.0);
  return vec3(0.0016, 0.0024, 0.0048) + vec3(0.010, 0.022, 0.060) * v + vec3(0.22, 0.09, 0.03) * glow;
}
`;

// The sky-view table: page radiance of skyViewTexel through skyLook, u the angle from the sun's azimuth, v the elevation
// (skyViewDir)
const SKY_VIEW_PASS = /* glsl */`
float skyUp(float h, float dy) {
  float x = uSkyHazeP.y * uSkyHazeP.y * uSkyHaze.g * uSkyHazeP.x * skyFetch(uSkyCol, skyColUV(h, dy)).y;
  float dusk = smoothstep(1.5e-4, 6e-4, uSkyHaze.g * exp(-h / uHazeH)) * (1.0 - smoothstep(-0.09, -0.035, uSkySun.y));
  return ${glf(SKYLUT.upK)} * (1.0 + dusk) * (1.0 - exp(-0.5 * x)) * (1.0 - smoothstep(0.2, 0.6, dy)) * exp(-max(0.0, skyHorizonMu(h) - dy) / ${glf(SKYLUT.upDeep)});
}
bool skyRay(float h, vec3 d, out vec3 L, out vec3 T) {     // true: the ray leaves the atmosphere
  float gd = skyGroundDist(h, d.y); vec3 C;
  skyMarch(h, d.y, clamp(dot(d, uSkySun), -1.0, 1.0), gd < 0.0 ? skyTopDist(h, d.y) : gd, false, SKY_N, L, T, C);
  if (gd >= 0.0) L = C;
  return gd < 0.0;
}
bool skyLook(float h, vec3 d, out vec3 L, out vec3 T) {
  bool open = skyRay(h, d, L, T); float w = skyUp(h, d.y);
  if (w > 0.0) {
    const float c = ${glf(Math.cos(SKYLUT.upDeg * DEG))}, s = ${glf(Math.sin(SKYLUT.upDeg * DEG))};
    float y = max(d.y, skyHorizonMu(h)), q = sqrt(1.0 - y * y), k = (q * c - y * s) / max(length(d.xz), 1e-4); vec3 L1, T1;
    skyRay(h, vec3(d.x * k, y * c + q * s, d.z * k), L1, T1);
    L = mix(L, L1, w);
  }
  return open;
}
void main() {
  vec2 uv = (gl_FragCoord.xy - 0.5) / (uSkyViewN.xy - 1.0);
  float h = uSkyViewN.z, lh = uSkyViewN.w, s = 2.0 * uv.y - 1.0, dy = sin(lh + sign(s) * s * s * (0.5 * SKY_PI - sign(s) * lh));
  float ca = cos(uv.x * SKY_PI), sa = sin(uv.x * SKY_PI), q = sqrt(max(0.0, 1.0 - dy * dy));
  vec3 d = vec3(q * (uSunAz.x * ca - uSunAz.y * sa), dy, q * (uSunAz.y * ca + uSunAz.x * sa)), L, T;
  bool open = skyLook(h, d, L, T);
  gl_FragColor = vec4(L * uSkyK.rgb + skyNight(h, d), open ? 1.0 : 1.0 - T.g);
}`;
// The haze atlas: one slice beside the other, each the whole picture, the k-th at SKY_AP_M · (k / (slices − 1))² metres; the
// colour of skyFogColor (without the sky behind, which skyFog adds) on the page's scale, with the night sky and the city glow
const SKY_AP_PASS = /* glsl */`
uniform vec3 uRay0, uRayX, uRayY;                     // the ray through the middle of the picture and to its edges (not unit)
void main() {
  float k = floor(gl_FragCoord.x / ${glf(SKY_AP_W)}), r = k / uSkyAPn.w, h = uSkyViewN.z;
  vec2 p = 2.0 * (vec2(gl_FragCoord.x - k * ${glf(SKY_AP_W)}, gl_FragCoord.y) - 0.5) / ${glf(SKY_AP_W - 1)} - 1.0;
  vec3 d = normalize(uRay0 + uRayX * p.x + uRayY * p.y), L, T, C;
  skyMarch(h, d.y, clamp(dot(d, uSkySun), -1.0, 1.0), max(10.0, ${glf(SKY_AP_M)} * r * r), true, 4 + int(12.0 * r), L, T, C);
  gl_FragColor = vec4(C * uSkyK.rgb + skyNight(h, d) + skyCity(d.y, skyAz(d)), 1.0);
}`;

class SkyLut {
  // Half-float render targets are an extension in WebGL2 (EXT_color_buffer_float or EXT_color_buffer_half_float); ask the
  // driver for a real one, so that a device that lists it and cannot do it gets the analytic sky.
  static works(renderer) {
    const gl = renderer.getContext(), x = renderer.extensions;
    if (gl.isContextLost() || !(x.has('EXT_color_buffer_float') || x.has('EXT_color_buffer_half_float'))) return false;
    const rt = SkyLut.target(4, 4), was = renderer.getRenderTarget();
    renderer.setRenderTarget(rt);
    const ok = gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE;
    renderer.setRenderTarget(was); rt.dispose();
    return ok;
  }
  static target(w, h) {
    return new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, format: THREE.RGBAFormat, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter, depthBuffer: false, generateMipmaps: false });
  }

  constructor(renderer, size = 'pc') {
    const S = SKY_SIZES[size] ?? SKY_SIZES.pc, v3 = () => ({ value: new THREE.Vector3() });
    this.renderer = renderer;
    this.view = SkyLut.target(...S.view); this.capView = SkyLut.target(...SKY_SIZES.mobile.view);
    this.atlas = SkyLut.target(SKY_AP_W * S.slices, SKY_AP_W);
    const tex = (w, h) => new THREE.DataTexture(new Float32Array(w * h * 4), w, h, THREE.RGBAFormat, THREE.FloatType);
    this.col = tex(SKYLUT.colW, SKYLUT.colH); this.psi = tex(SKYLUT.psiW, SKYLUT.psiH);
    // what SKY_READ_GLSL reads: with the shared uniforms, before the first material compiles
    Object.assign(SU, {
      uSkyHaze: v3(), uSkyAP: { value: this.atlas.texture }, uSkyAPn: { value: new THREE.Vector4(1, 1, S.slices, S.slices - 1) },
      uSkyView: { value: this.view.texture }, uSkyViewN: { value: new THREE.Vector4(...S.view, 2, 0) },
      uSunAz: { value: new THREE.Vector2(0, 1) }, uCityDir: { value: new THREE.Vector2(0, 1) }, uSkyCity: SU.uNight, uSkyGround: v3(), uSkyShut: { value: new THREE.Vector4(0, 0, 0, 0) },
    });
    this.U = Object.assign({
      uSkyCol: { value: this.col }, uSkyPsi: { value: this.psi }, uSkySun: v3(), uSkyK: { value: new THREE.Vector4() }, uSkyHazeT: v3(), uSkyHazeP: v3(),
      uRay0: v3(), uRayX: v3(), uRayY: v3(),
    }, SU);
    this.capU = Object.assign({}, this.U, { uSkyView: { value: this.capView.texture }, uSkyViewN: { value: new THREE.Vector4(...SKY_SIZES.mobile.view, 2, Math.asin(skyHorizonMu(2))) }, uSkyShut: { value: new THREE.Vector4(0, 0, 0, 0) } });
    const pass = (name, body, uniforms) => new THREE.ShaderMaterial({
      name, uniforms, depthTest: false, depthWrite: false, toneMapped: false, defines: { SKY_N: 30 },
      vertexShader: 'void main() { gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: HAZE_GLSL + SKY_READ_GLSL() + SKYLUT_GLSL() + body,
    });
    this.viewMat = pass('sky-view', SKY_VIEW_PASS, this.U); this.capMat = pass('sky-view-capture', SKY_VIEW_PASS, this.capU); this.apMat = pass('sky-haze', SKY_AP_PASS, this.U);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.viewMat); this.quad.frustumCulled = false;
    this.scene = new THREE.Scene(); this.scene.add(this.quad); this.cam = new THREE.Camera();
    // the haze of every enhanced material (30-render.js) comes from the atlas, in place of the analytic one: chosen here once,
    // before the first material compiles, so no shader carries both
    SKY_PRELUDE.glsl = SKY_READ_GLSL();
    THREE.ShaderChunk.colorspace_fragment = SKY_FOG_CHUNK + SKY_PRELUDE.encode + SKY_FOG_DITHER;
    // and what a surface mirrors gets the shoulder of the sky it shows: without it a pond under a low sun was whiter than the sky
    THREE.ShaderChunk.lights_fragment_end += SKY_MIRROR_CHUNK;
    this.visM = this.closed = 0; this.closedM = 1; this.viewH = -1; this.stale = true;                       // the visibility, height and camera the tables stand for
    this.m = new THREE.Matrix4(); this.p = new THREE.Matrix4(); this.rot = new THREE.Matrix3(); this.size = new THREE.Vector2();
    // a lost context takes the tables with it: three.js uploads its textures again, update() draws the sky view and the haze again,
    // and SkySystem the sky of the image-based light
    renderer.domElement.addEventListener('webglcontextrestored', () => { this.viewH = -1; this.stale = true; });
  }

  // The light of a sun direction at a visibility (skyLights), for SkySystem.setSunDir. The shaders thin the haze with SU.uHazeH, which SkySystem.setWeather sets to the height skyAir takes (hazeH).
  // About 3 ms, 3 ms more for a new visibility and 15 ms once for each of up to ten
  // column tables (JavaScript in Node; a phone takes several times as long).
  light(sun, visM) {
    const U = this.U;
    if (visM !== this.visM) {
      const A = this.air = skyAir(visM); this.visM = visM;
      if (this.col.image.data !== A.col.d) { this.col.image.data = A.col.d; this.col.needsUpdate = true; }
      this.psi.image.data = A.psi.d; this.psi.needsUpdate = true;
      SU.uSkyHaze.value.set(...A.bMe); U.uSkyHazeT.value.set(...A.bMt); U.uSkyHazeP.value.set(A.ssa, A.g, A.lost);
    }
    const A = this.air, L = skyLights(A, sun), q = Math.hypot(sun[0], sun[2]);
    U.uSkySun.value.set(...sun); U.uSkyK.value.set(...L.scale, A.veil); U.uSkyGround.value.set(...L.ground.map((x, c) => x * L.scale[c]));
    if (q > 1e-6) U.uSunAz.value.set(sun[0] / q, sun[2] / q);
    this.viewH = -1; this.stale = true;
    return L;
  }
  // The sunlight and the sky's light h metres up, for a layer of clouds (about 1 ms); after light()
  lightAt(sun, h) { return { sun: skySunLight(this.air, sun[1], h), amb: skyIrradiance(this.air, sun, 6, 6, 16, h) }; }

  // Under a closed cloud layer (layer, of cloudScene, or null; skyClosed) haze and horizon take the light of its underside, under: one even grey, so that the
  // clouds run into it without a line. The image-based light (up, the irradiance of the sky) turns as grey in the share of the sky that any clouds hide, but keeps
  // its strength: the exposure of the page knows nothing of clouds.
  shut(layer, sunY, under, up, hidden = 0) {
    const s = this.closed = layer ? skyClosed(layer.cover, this.visM, sunY) : 0, g = lum(up) / Math.PI;
    this.closedM = layer ? layer.base_m : 1; SU.uSkyShut.value.set(...under, s); this.capU.uSkyShut.value.set(g, g, g, Math.max(s, 0.8 * hidden));
  }

  // One table drawn; every state of the renderer it touches is put back, since the PNG button and the capture of the
  // image-based light draw outside the frame loop.
  draw(mat, rt) {
    const r = this.renderer, was = r.getRenderTarget(), face = r.getActiveCubeFace(), mip = r.getActiveMipmapLevel(), { autoClear } = r, xr = r.xr.enabled, sh = r.shadowMap.autoUpdate;
    r.autoClear = false; r.xr.enabled = false; r.shadowMap.autoUpdate = false;
    this.quad.material = mat;
    r.setRenderTarget(rt); r.render(this.scene, this.cam);
    r.setRenderTarget(was, face, mip); r.autoClear = autoClear; r.xr.enabled = xr; r.shadowMap.autoUpdate = sh;
  }

  // Each frame, after the camera has its place: the sky view when the sun, the haze or the camera's height changed, the haze
  // atlas when the camera did.
  update(camera) {
    const U = this.U, h = clamp(camera.position.y, 1, 0.9 * SKYLUT.top), n = U.uSkyViewN.value, r = this.renderer;
    SU.uSkyShut.value.w = this.closed * (1 - smoothstep(0.9, 1.1, h / this.closedM));      // from above the clouds the sky is clear
    if (Math.abs(h - this.viewH) > SKY_VIEW_DH(h) || this.viewH < 0) {
      n.z = this.viewH = h; n.w = Math.asin(skyHorizonMu(h));
      this.draw(this.viewMat, this.view); this.stale = true;
    }
    camera.updateMatrixWorld();
    const s = r.getDrawingBufferSize(this.size), m = camera.matrixWorld, p = camera.projectionMatrixInverse;
    SU.uSkyAPn.value.x = 1 / s.x; SU.uSkyAPn.value.y = 1 / s.y;
    if (!this.stale && this.m.equals(m) && this.p.equals(p)) return;
    this.m.copy(m); this.p.copy(p); this.stale = false;
    const R = this.rot.setFromMatrix4(m), q = p.elements;       // camera axes: x right, y up, z back
    U.uRay0.value.set(q[12], q[13], -1).applyMatrix3(R); U.uRayX.value.set(q[0], 0, 0).applyMatrix3(R); U.uRayY.value.set(0, q[5], 0).applyMatrix3(R);
    this.draw(this.apMat, this.atlas);
  }
  captureView() { this.draw(this.capMat, this.capView); }

  // ── The dome and the sky of the image-based light (SkySystem's own two, on the tables) ──
  skyMaterial(capture) {
    return new THREE.ShaderMaterial({
      name: capture ? 'sky-capture' : 'sky', side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
      uniforms: Object.assign({ uStars: { value: 0 }, uGround: { value: new THREE.Vector3(0.02, 0.02, 0.015) } }, capture ? this.capU : this.U),
      vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: GLSL_PRELUDE + SKY_READ_GLSL() + SKYLUT_GLSL() + /* glsl */`
        varying vec3 vDir; uniform float uStars; uniform vec3 uGround;
        void main() {
          vec3 d = normalize(vDir);
          ${capture ? /* glsl */`
          vec3 col = skyView(max(d.y, 0.0), skyAz(d)).rgb;
          if (d.y < 0.0) col = mix(col, uGround, 1.0 - smoothstep(-0.2, 0.0, d.y));
          ` : /* glsl */`
          vec3 sky = skyDome(d.y, skyAz(d)), col = skyGlare(sky);
          float h = uSkyViewN.z, a = distance(d, uSkySun) / SUN_R, up = d.y - skyHorizonMu(h);
          if (up > 0.0 && (a < 1.3 || uStars > 0.01)) {
            vec3 T = skyBeer(uSkyHaze, skyFetch(uSkyCol, skyColUV(h, d.y)).rgb);
            // the sun's disc: the sunlight left by the air, spread over the disc, and the sky before it as one light under one
            // shoulder. With a shoulder each, the pale sky on top bleached the orange sun of a hazy evening
            col = mix(skyGlare(sky + T * uSkyK.rgb * (1.0 - uSkyShut.w) / (SKY_PI * SUN_R * SUN_R)), col, smoothstep(0.9, 1.1, a));
            if (uStars > 0.01) {
              vec3 sd = d * 430.0, cell = floor(sd);
              ivec2 hc = ivec2(int(cell.x) + int(cell.z) * 977, int(cell.y) * 131 + int(cell.z) * 31);
              float n = hash2i(hc);
              if (n > 0.9955) {
                float tw = 0.75 + 0.25 * sin(uTime * (2.0 + n * 9.0) + n * 400.0), mag = pow(hash2i(hc + 17), 3.0);
                col += T * vec3(0.9, 0.95, 1.0) * (1.0 - smoothstep(0.0, 0.42, length(sd - cell - 0.5))) * uStars * (0.02 + 0.25 * mag) * tw * smoothstep(0.0, 0.12, d.y);
              }
            }
          }
          `}
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          ${capture ? '' : 'gl_FragColor.rgb += skyDither();'}
        }`,
    });
  }
}
