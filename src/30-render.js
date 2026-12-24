// ───────────────────────── Render core: frames, noise, shader patches, materials ─────────────────────────
// Render space: +X east, +Y up, +Z south (three.js y-up). NED (n,e,d) → (e, −d, −n).

const ned2w = (n, e, d, out = new THREE.Vector3()) => out.set(e, -d, -n);
// Active landing-runway frame in render space (follows setActiveRunway): origin at the landing threshold,
// U along the landing direction, R to the pilot's right.
const RW = { O: new THREE.Vector3(), U: new THREE.Vector3(), R: new THREE.Vector3() };
function syncRW() {
  RW.O.set(THR03[1], 0, -THR03[0]); RW.U.set(RWY_U[1], 0, -RWY_U[0]); RW.R.set(RWY_R[1], 0, -RWY_R[0]);
  RWY_YAW = yawFor(FIELD.rwyHdg);
}
function rw(s, t, y = 0, out = new THREE.Vector3()) { return out.copy(RW.O).addScaledVector(RW.U, s).addScaledVector(RW.R, t).setY(y); }
const yawFor = (hdgDeg) => (90 - hdgDeg) * DEG;          // rotation.y that points local +X at a true heading
let RWY_YAW = 0;
syncRW();
globalThis.__onRwy = () => syncRW();
// world position from local north/east metres
const W3 = (e, n, y = 0, out = new THREE.Vector3()) => out.set(e, y, -n);

// ── tileable fbm noise (4 channels, different base frequencies) used by every procedural surface ──
function makeNoiseTexture(size = 256) {
  const data = new Uint8Array(size * size * 4);
  const rand = makeRng(1234);
  const chans = [{ f: 4, oct: 5 }, { f: 16, oct: 4 }, { f: 64, oct: 2 }, { f: 8, oct: 4 }];
  const acc = new Float32Array(size * size);
  for (let c = 0; c < 4; c++) {
    acc.fill(0);
    let amp = 1;
    for (let o = 0; o < chans[c].oct; o++) {
      const F = chans[c].f << o; if (F > size) break;
      const lat = new Float32Array(F * F); for (let i = 0; i < F * F; i++) lat[i] = rand();
      for (let y = 0; y < size; y++) {
        const gy = (y * F) / size, y0 = Math.floor(gy), fy = gy - y0, sy = fy * fy * (3 - 2 * fy), y1 = (y0 + 1) % F;
        for (let x = 0; x < size; x++) {
          const gx = (x * F) / size, x0 = Math.floor(gx), fx = gx - x0, sx = fx * fx * (3 - 2 * fx), x1 = (x0 + 1) % F;
          const v = lerp(lerp(lat[y0 * F + x0], lat[y0 * F + x1], sx), lerp(lat[y1 * F + x0], lat[y1 * F + x1], sx), sy);
          acc[y * size + x] += v * amp;
        }
      }
      amp *= 0.5;
    }
    let mn = 1e9, mx = -1e9; for (let i = 0; i < acc.length; i++) { mn = Math.min(mn, acc[i]); mx = Math.max(mx, acc[i]); }
    for (let i = 0; i < acc.length; i++) data[i * 4 + c] = Math.round(((acc[i] - mn) / (mx - mn)) * 255);
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter; tex.minFilter = THREE.LinearMipmapLinearFilter; tex.generateMipmaps = true;
  tex.needsUpdate = true;
  return tex;
}

// integer hash shared by GLSL and JS (pcg2d), so trees and houses land where the shader draws villages
function pcg2d(x, y) {
  let vx = (x >>> 0), vy = (y >>> 0);
  vx = (Math.imul(vx, 1664525) + 1013904223) >>> 0; vy = (Math.imul(vy, 1664525) + 1013904223) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0; vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0; vy = (vy ^ (vy >>> 16)) >>> 0;
  vx = (vx + Math.imul(vy, 1664525)) >>> 0; vy = (vy + Math.imul(vx, 1664525)) >>> 0;
  vx = (vx ^ (vx >>> 16)) >>> 0;
  return vx / 4294967296;
}
// ── shared uniforms and the GLSL prelude every enhanced material gets ──
const CLOUD_PARTS = ['uCldA', 'uCldB', 'uCldC', 'uCldD', 'uCbA', 'uCbB', 'uCbC'];
const SU = {
  uNoise: { value: null },
  uFogHz: { value: Array.from({ length: 16 }, () => new THREE.Vector3(0.5, 0.6, 0.7)) },
  uHazeH: { value: 1600 },                                    // height over which the haze thins to 1/e, m (SkySystem.setWeather)
  uBeta: { value: morBeta(SKY_VIS_M) },        // extinction at the ground (1/m) from the visibility (SkySystem.setWeather)
  uBetaSky: { value: 0 },                      // the part of it the sky dome and clouds do not already show (skyHazeBeta)
  uSunW: { value: new THREE.Vector3(0, 1, 0) },
  // the cloud layers, the lowest first (CloudSystem, 41-clouds.js), and the Cb and TCU (CbTowers, 42-cb.js: celA to celC of cloudPack): CLOUD_MAX vectors of each of CLOUD_PARTS,
  // one array for the shaders (uCld, joined below), as three.js sends every array again to every material that reads it
  uCldTex: { value: null }, uCldN: { value: new THREE.Vector2(0, 0) }, uCld: { value: [] },
  ...Object.fromEntries(CLOUD_PARTS.map((k) => [k, { value: Array.from({ length: CLOUD_MAX }, () => new THREE.Vector4()) }])),
  uCldIn: { value: new THREE.Vector4(0, 0, 0, 0) }, uCldInC: { value: new THREE.Vector3() },
  // how many Cb and TCU; the picture drawn of them (CLOUD_GLSL); the lightning now: place, m, and light
  uCbN: { value: 0 }, uCbTex: { value: null }, uCbDist: { value: null }, uCbOn: { value: new THREE.Vector4(1, 1, 0, 1) }, uCbFl: { value: new THREE.Vector4(0, 0, 0, 0) },
  uTime: { value: 0 },
  uNight: { value: 0 },
};
SU.uCld.value = CLOUD_PARTS.flatMap((k) => SU[k].value);     // the same vectors
// Haze optical depth from height h0 along the world vector v, and out of the atmosphere along a direction with vertical
// component dy: the GLSL twins of hazeDepth() and hazeDepthUp() in 10-atmo.js.
const HAZE_GLSL = /* glsl */`
uniform float uHazeH;
float hazeDepth(float beta, float h0, vec3 v) {
  float k = v.y / uHazeH;
  float m = abs(k) < 1e-3 ? 1.0 - k / 2.0 + k * k / 6.0 : (1.0 - exp(-k)) / k;
  return beta * length(v) * exp(-max(h0, 0.0) / uHazeH) * m;
}
float hazeDepthUp(float beta, float h0, float dy) {
  return beta * uHazeH * exp(-max(h0, 0.0) / uHazeH) / max(dy, 0.02);
}
`;
// The cloud layers (13-clouds.js, 41-clouds.js) for everything that is not a cloud: their shadows and what they hide.
//   uCldA  threshold · base m · top m · 1 / width of the texture      uCldB  the pattern's place now (x, z, in widths) · k · density per m inside the cloud
//   uCldC  shares of r, b, a · norm[0]                                 uCldD  grow · relief · sigma · share of the sky it hides
//   uCldN  layers in use · how many of them, from the lowest, draw their shadow
const cldF = (x) => (Number.isInteger(x) ? x.toFixed(1) : String(x));
const CLOUD_GLSL = /* glsl */`
uniform sampler2D uCldTex; uniform vec2 uCldN; uniform vec4 uCld[${CLOUD_PARTS.length * CLOUD_MAX}];
${CLOUD_PARTS.map((k, i) => `#define ${k}(i) uCld[${i * CLOUD_MAX} + (i)]`).join('\n')}
const mat2 CLD_TURN = mat2(${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[0])}, ${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[1])}, ${cldF(-CLOUD_NOISE.macro * CLOUD_NOISE.turn[1])}, ${cldF(CLOUD_NOISE.macro * CLOUD_NOISE.turn[0])});
// cloudTop, cloudIn and cloudRho, 13-clouds.js: the top over a point, how deep the height h (a share of the thickness) lies inside the cloud, m, and the density there
float cloudTop(vec4 A, vec4 D, float x) {
  return (x > 0.0 ? ${cldF(CLOUD_DOME_K)} * (sqrt(1.0 - exp(-D.x * x) + ${cldF(CLOUD_DOME ** 2)}) - ${cldF(CLOUD_DOME)}) : ${cldF(CLOUD_DOME_0)} * D.x * x) * (1.0 - D.y * (1.0 - smoothstep(-1.5, 1.5, x + A.x)));
}
float cloudIn(vec4 A, vec4 D, float x, float h) { float H = A.z - A.y, s = H * ${cldF(CLOUD_DOME_0 / CLOUD_SIDE)} * D.x * exp(-1.5 * D.x * max(x, 0.0)); return (cloudTop(A, D, x) - h) * H / sqrt(1.0 + s * s); }
float cloudRho(vec4 A, vec4 B, vec4 D, float x, float h) {
  float H = A.z - A.y, foot = D.y > 0.0 ? ${cldF(CLOUD_FOOT)} / H * (1.0 - smoothstep(-1.5, 1.5, x + A.x)) : 0.0;
  return clamp(min(cloudIn(A, D, x, h) * B.w, (h - foot) * H / ${cldF(CLOUD_BASE_SOFT)}), 0.0, 1.0) * smoothstep(0.0, ${cldF(CLOUD_WISP)}, x);
}
// How far the pattern is over the threshold at the place u (widths of the texture), from the averages over 2^lod texels
float cloudX(vec4 A, vec4 B, vec4 C, vec2 u, float lod) {
  return C.w * (dot(textureLod(uCldTex, u, lod).rba, C.xyz) - 0.5 + B.z * (textureLod(uCldTex, CLD_TURN * u, max(${cldF(CLOUD_WIDE)}, lod - 2.0)).a - 0.5)) - A.x;
}
// The share of the light from the place p that the clouds let through to the eye: for the lights, which are drawn over everything and know no depth
float cloudClear(vec3 p, vec3 eye) {
  float t = 0.0; vec3 v = p - eye; float r = length(v);
  for (int i = 0; i < ${CLOUD_MAX}; i++) {
    vec4 A = uCldA(i), B = uCldB(i), C = uCldC(i), D = uCldD(i);
    if (float(i) >= uCldN.x || max(p.y, eye.y) <= A.y || min(p.y, eye.y) >= A.z) continue;
    float a = 0.0, b = 1.0;                             // the part of the way inside the layer
    if (abs(v.y) > 1e-3) { float m = (A.y - eye.y) / v.y, n = (A.z - eye.y) / v.y; a = clamp(min(m, n), 0.0, 1.0); b = clamp(max(m, n), 0.0, 1.0); }
    // averages as wide as the steps, so that a cloud between two of them counts. A wide one is flatter than C.w, the norm of the finest, allows for: on a look within 9 degrees of level
    // through FEW or SCT up to half of the lights behind the clouds of the picture still show
    float lod = clamp(log2(${cldF(0.0875 * CLOUD_NOISE.size)} * (b - a) * r * A.w + 1e-6), 1.0, 5.0);
    for (int j = 0; j < 8; j++) {
      vec3 q = eye + v * mix(a, b, (float(j) + 0.5) / 8.0);
      t += 0.125 * (b - a) * r * D.z * cloudRho(A, B, D, cloudX(A, B, C, q.xz * A.w + B.xy, lod), (q.y - A.y) / (A.z - A.y));
    }
  }
  return exp(-t);
}
// The towers of Cb and TCU stand in a picture of their own, made before the page's (42-cb.js): uCbOn is 1 / size of the page's picture, 1 when there is one and
// its gain. The light c of a storm is kept as sqrt(x / (1 + x)), x = gain · c, times its share a, so that bytes will do, and its distance as
// sqrt(distance / CB_FAR) times a, for the same reason (at 14 km a byte then holds 260 m, less than the 600 m over which a storm passes behind a thing). At uv: light, share, and dist, m
const float CB_FAR = 80000.0;
uniform sampler2D uCbTex, uCbDist; uniform vec4 uCbOn;
vec4 cbRead(vec2 uv, out float dist) {
  vec4 c = textureLod(uCbTex, uv, 0.0), e = textureLod(uCbDist, uv, 0.0); vec3 q = c.rgb / max(c.a, 1e-4); q *= q; dist = e.r / max(e.a, 1e-4); dist *= dist * CB_FAR;
  return vec4(q / (max(1.0 - q, 1e-3) * uCbOn.w), c.a);
}
// What they leave of a light r m off that is drawn at the place clip
float cbClear(vec4 clip, float r) {
  if (uCbOn.z < 0.5 || clip.w <= 0.0) return 1.0;
  float q, a = cbRead(clip.xy / clip.w * 0.5 + 0.5, q).a; return 1.0 - a * smoothstep(-300.0, 300.0, r - q);
}
`;
const GLSL_PRELUDE = /* glsl */`
uniform sampler2D uNoise;
uniform vec3 uFogHz[16];
uniform float uBetaSky;
${HAZE_GLSL}
uniform vec3 uSunW;
${CLOUD_GLSL}
uniform float uTime;
uniform float uNight;
uniform vec4 uCldIn; uniform vec3 uCldInC;            // the layer round the camera: base, top, extinction there (0: none); its colour
vec3 hzFogColor(vec3 d) {
  float a = fract(atan(d.x, -d.z) * 0.15915494 + 1.0) * 16.0;
  int i0 = int(floor(a)); int i1 = (i0 + 1) - 16 * ((i0 + 1) / 16);
  return mix(uFogHz[i0], uFogHz[i1], fract(a));
}
uniform float uCbN;
// What the Cb and TCU leave of the sunlight at p: how near the way to the sun comes to the middle of a tower between its base and its top, and to that of its
// anvil. A tower takes 0.9 of the beam, an anvil 0.65 (ค่าประมาณ)
float cbSun(vec3 p) {
  float k = 1.0;
  for (int i = 0; i < ${CLOUD_MAX}; i++) {
    if (float(i) >= uCbN || p.y > uCbB(i).y) continue;
    vec4 A = uCbA(i), B = uCbB(i); vec2 o = p.xz - A.xy, l = uSunW.xz / max(uSunW.y, 0.02);      // l: m across for each m up
    float y0 = max(B.x - p.y, 0.0), y1 = B.y - 0.3 * A.z - p.y, y = clamp(-dot(o, l) / max(dot(l, l), 1e-4), y0, max(y0, y1));
    k *= 1.0 - 0.9 * (1.0 - smoothstep(0.6, 1.0, length(o + l * y) / A.z));
    if (B.w > 0.0) k *= 1.0 - 0.65 * (1.0 - smoothstep(0.5, 1.1, length(o + l * max(B.z + 1200.0 - p.y, 0.0) - uCbC(i).xy) / B.w));
  }
  return k;
}
// What the clouds leave of the sunlight at wp: along the beam, where it goes through the lower part of each layer. The lowest two draw their pattern on the
// ground, a third dims the sun as a whole (SkySystem.applySunHaze). A thick cloud takes 0.82 of the beam (ค่าประมาณ).
float cloudShadowW(vec3 wp) {
  float k = 1.0;
  if (uSunW.y < 0.02) return k;
  for (int i = 0; i < 2; i++) {
    if (float(i) >= uCldN.y) break;
    vec4 A = uCldA(i), B = uCldB(i), C = uCldC(i);
    vec2 u = (wp.xz + uSunW.xz * (max(mix(A.y, A.z, 0.25) - wp.y, 0.0) / max(uSunW.y, 0.08))) * A.w + B.xy;
    float x = C.w * (dot(texture2D(uCldTex, u).rba, C.xyz) - 0.5 + B.z * (texture2D(uCldTex, CLD_TURN * u, 2.0).a - 0.5)) - A.x;
    k *= 1.0 - 0.82 * smoothstep(-0.1, 0.5, x) * (1.0 - smoothstep(A.y, A.z, wp.y));
  }
  return uCbN > 0.5 ? k * cbSun(wp) : k;
}
uint pcg2d(uvec2 v) {
  v = v * 1664525u + 1013904223u; v.x += v.y * 1664525u; v.y += v.x * 1664525u;
  v = v ^ (v >> 16u); v.x += v.y * 1664525u; v.y += v.x * 1664525u; v = v ^ (v >> 16u);
  return v.x;
}
float hash2i(ivec2 c) { return float(pcg2d(uvec2(c + 4096))) / 4294967296.0; }
`;

// For the physical sky (SkyLut, 39-skylut.js), which draws its own haze: glsl is what it adds to the prelude of every hazed
// material ('' with the analytic sky), encode three.js's sRGB encode without the haze that patchShaderChunks puts before it.
const SKY_PRELUDE = { glsl: '', encode: '' };

function patchShaderChunks() {
  const C = THREE.ShaderChunk;
  if (C.__airfieldPatched) return; C.__airfieldPatched = true;
  // Fog is MOR haze (research round 4 §6.8, §7.4): Beer–Lambert on the distance to the camera (vFogW, not the depth
  // along the view axis), with fogDensity = β = ln20 / V (SkySystem.setWeather) and the extinction thinning with height.
  // three.js runs tonemapping_fragment, colorspace_fragment and then fog_fragment, so the haze goes in front of the
  // sRGB encode instead: mixed in display-linear light, a black object at the reported visibility keeps exactly 5%
  // luminance contrast on screen whatever the tone curve (mixed after the encode it kept about 10%). The haze colour is
  // linear radiance, as in the sky dome, so it is tone-mapped first and full fog matches the sky at the horizon.
  const depth = 'vFogDepth = - mvPosition.z;';
  if (!C.fog_vertex.includes(depth)) console.warn('fog chunk changed; fog uses view depth');
  C.fog_vertex = C.fog_vertex.replace(depth, 'vFogDepth = length( mvPosition.xyz );');
  C.fog_pars_vertex += '\n#ifdef USE_HZFOG\nvarying vec3 vFogW;\n#endif';
  C.fog_vertex += '\n#ifdef USE_HZFOG\nvFogW = ( vec4( mvPosition.xyz, 0.0 ) * viewMatrix ).xyz;\n#endif';
  C.fog_pars_fragment += '\n#ifdef USE_HZFOG\nvarying vec3 vFogW;\n#endif';
  // Inside a cloud (CloudSystem.frame): what stands in the same layer as the eye goes into it, over a few tens of metres. The layer itself is drawn behind
  // it, where the eye's way leaves the cloud, so nothing else would hide it. The same for an aircraft that has gone into the layer a little before the eye: then only
  // the part of the way that lies in the layer counts.
  C.colorspace_fragment = `#if defined( USE_FOG ) && defined( USE_HZFOG )
  if ( uCldIn.z > 0.0 ) {
    vec3 cldC = uCldInC; float cldY = cameraPosition.y + vFogW.y, cldE = clamp( cameraPosition.y, uCldIn.x, uCldIn.y );
    float cldL = length( vFogW ) * ( cldE == cameraPosition.y ? 1.0 : ( cldY - cldE ) / ( abs( vFogW.y ) < 1e-3 ? 1e-3 : vFogW.y ) );
    #ifdef TONE_MAPPING
      cldC = toneMapping( cldC );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, cldC, ( 1.0 - exp( - uCldIn.z * max( cldL, 0.0 ) ) ) * step( uCldIn.x, cldY ) * step( cldY, uCldIn.y ) );
  }
#endif
` + C.colorspace_fragment;
  SKY_PRELUDE.encode = C.colorspace_fragment;
  C.colorspace_fragment = `#if defined( USE_FOG ) && defined( USE_HZFOG ) && defined( FOG_EXP2 )
  {
    vec3 fogC = hzFogColor( normalize( vFogW ) );
    #ifdef TONE_MAPPING
      fogC = toneMapping( fogC );
    #endif
    gl_FragColor.rgb = mix( gl_FragColor.rgb, fogC, 1.0 - exp( - hazeDepth( fogDensity, cameraPosition.y, vFogW ) ) );
  }
#endif
` + C.colorspace_fragment;
  // three.js's own fog, left for a material without the haze (none in the page today), linear in the distance
  C.fog_fragment = `#if defined( USE_FOG ) && !( defined( USE_HZFOG ) && defined( FOG_EXP2 ) )
  #ifdef FOG_EXP2
    float fogFactor = 1.0 - exp( - fogDensity * vFogDepth );
  #else
    float fogFactor = smoothstep( fogNear, fogFar, vFogDepth );
  #endif
  gl_FragColor.rgb = mix( gl_FragColor.rgb, fogColor, fogFactor );
#endif`;
  const key = 'getDirectionalLightInfo( directionalLight, directLight );';
  if (!C.lights_fragment_begin.includes(key)) console.warn('lights chunk changed; cloud shadows off');
  C.lights_fragment_begin = C.lights_fragment_begin.replace(key, key + `
		#ifdef USE_CLOUDSHADOW
		directLight.color *= cloudShadowW( cameraPosition + ( vec4( geometryPosition, 0.0 ) * viewMatrix ).xyz );
		#endif`);
}

// Every lit material goes through here: horizon-coloured haze, cloud shadows, optional shader edits.
function enhance(mat, { key = 'std', frag = null, vert = null, uniforms = null, cloud = true } = {}) {
  mat.defines = Object.assign({}, mat.defines, { USE_HZFOG: '' }, cloud ? { USE_CLOUDSHADOW: '' } : {});
  mat.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, SU, uniforms || {});
    sh.fragmentShader = GLSL_PRELUDE + SKY_PRELUDE.glsl + sh.fragmentShader;
    if (vert) sh.vertexShader = vert(sh.vertexShader);
    if (frag) sh.fragmentShader = frag(sh.fragmentShader);
  };
  mat.customProgramCacheKey = () => key + (cloud ? '+c' : '');
  return mat;
}
const stdMat = (p, o) => enhance(new THREE.MeshStandardMaterial(p), o);
const physMat = (p, o) => enhance(new THREE.MeshPhysicalMaterial(p), o);
const basicMat = (p, o) => enhance(new THREE.MeshBasicMaterial(p), Object.assign({ cloud: false }, o));

// world position varying for procedural surfaces
const VERT_WPOS = (v) => v.replace('#include <common>', '#include <common>\nvarying vec3 vWP;')
  .replace('#include <project_vertex>', '#include <project_vertex>\nvWP = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
const FRAG_WPOS = (f) => f.replace('#include <common>', '#include <common>\nvarying vec3 vWP;');

// colour helpers (linear)
const lin = (hex) => new THREE.Color(hex);

// geometry helpers
const ni = (g) => (g.index ? g.toNonIndexed() : g);
function boxGeo(w, h, d, x = 0, y = 0, z = 0, ry = 0) {
  const g = new THREE.BoxGeometry(w, h, d); if (ry) g.rotateY(ry); g.translate(x, y, z); return g;
}
function cylGeo(rt, rb, h, seg, x = 0, y = 0, z = 0, open = false) {
  const g = new THREE.CylinderGeometry(rt, rb, h, seg, 1, open); g.translate(x, y, z); return g;
}
function place(g, pos, yaw = 0) { g.rotateY(yaw); g.translate(pos.x, pos.y, pos.z); return g; }

// collects geometries per material and merges them into a handful of meshes
class Batch {
  constructor() { this.parts = new Map(); }
  add(mat, geo) {
    if (!this.parts.has(mat)) this.parts.set(mat, []);
    const g = ni(geo);
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    this.parts.get(mat).push(g);
  }
  build(parent, { cast = true, receive = true } = {}) {
    const out = [];
    for (const [mat, list] of this.parts) {
      const g = mergeGeometries(list, false);
      g.computeBoundingSphere();
      const m = new THREE.Mesh(g, mat); m.castShadow = cast; m.receiveShadow = receive;
      parent.add(m); out.push(m);
    }
    return out;
  }
}

// small canvas → texture helper
function canvasTex(w, h, draw, { srgb = true, mip = true } = {}) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.generateMipmaps = mip; t.minFilter = mip ? THREE.LinearMipmapLinearFilter : THREE.LinearFilter;
  t.anisotropy = 8;
  return t;
}
