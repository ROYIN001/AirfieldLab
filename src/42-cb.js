// ───────────────────────── Cb and TCU: towers with an anvil, rain and lightning, drawn ─────────────────────────
// Plan P7 (docs/research/04-weather.md §5.2, §7.2, §8.2). Which storms stand where comes from cloudScene; their body (cbBody), heaps (cbNoise) and lightning
// (cbFlash, CbFlashGate) from 13-clouds.js; this file draws them. three.js is used inside functions only.
//
// The storms are drawn first, into a small picture of their own (CbTowers.draw), and only when something in it changed: the camera, the size, the light or the
// lightning. One hull a cell (cbHull) holds the tower, the anvil and the rain, so only the pixels it covers cost anything. In it the line of sight is followed
// through the distance to the surface of the cloud (cbMap): long steps outside, short ones where the edge begins, and between two steps the edge counts as straight and
// its depth is worked out exactly. So few steps do, and there is no random shift that would crawl while the eye moves. The light is worked out once a pixel, at
// the mean depth of what the eye sees: how open that place is toward the sun over 170, 700 and 2,600 m and upward over 420 and 1,800 m, times the sunlight and the light
// of the sky at its height. So a top is still in the sun when the ground is not. Then the haze over the distance, as everywhere on the page.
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
  float H = uB.y - uB.x, h = clamp((p.y - uB.x) / H, 0.0, 1.0), R = uA.z, d = 1e9, wide = uB.w > 0.0 ? 1.0 + 0.5 * smoothstep(0.25, 1.0, h) : 1.0;
  vec3 q = p; q.xz -= uShear * h * h;
  for (int i = 0; i < ${CB_TOWERS}; i++) {
    vec4 T = uT[i]; float u = clamp((q.y - uB.x) / (T.w - uB.x), 0.0, 1.0), r = T.z * (1.0 - 0.15 * u) * wide;
    d = smin(d, length(vec3(q.x - T.x, q.y - clamp(q.y, uB.x, max(T.w - r, uB.x)), q.z - T.y)) - r, 0.12 * R);
  }
  float ice = uB.w > 0.0 ? smoothstep(0.5, 0.8, h) : 0.0;
  soft = 50.0; dens = 0.03;
  if (uB.w > 0.0) {                                   // the anvil: a disc that thins outward, its underside rising
    vec2 a = p.xz - uC.xy, w = normalize(uC.xy); float n = textureLod(uCldTex, vec2(dot(p.xz, w) / 45000.0 + uA.w, dot(p.xz, vec2(-w.y, w.x)) / 24000.0), 1.0).a - 0.5, e = length(a) / uB.w + n * 0.45;   // drawn out along the upper wind
    float yb = mix(uB.z - 1500.0, uB.y - 500.0, clamp(e, 0.0, 1.0)) - 900.0 * n, yt = uB.y - 350.0 - 500.0 * e * e;
    float da = max(max(yb - p.y, p.y - yt), (e - 1.0) * uB.w * 0.5);
    float k = smoothstep(-300.0, 900.0, d - da);      // how much of the place is the anvil's
    gUp = max(yt - p.y, 0.0); d = smin(d, da, 2600.0); soft = mix(mix(50.0, 160.0, ice), 420.0, k); dens = mix(mix(0.03, 0.012, ice), 0.004, k); gAnvil = k;
  } else gAnvil = 0.0;
  gHeap = 0.6; float foot = uB.x;                     // the base, a little ragged
  if (pix > 0.0 && d < 1800.0) {
    float n1 = smoothstep(0.3, 0.88, textureLod(uVol, p / (3.6 * R) + uA.w, log2(max(pix * 18.0 / R, 1.0))).r), n2 = smoothstep(0.2, 0.95, textureLod(uVol, vec3(p.x + 0.6 * p.y, p.y - 0.6 * p.x, p.z) / (0.6 * R), log2(max(pix * 107.0 / R, 1.0))).r);
    d += (mix(0.25, uB.w > 0.0 ? 0.37 : 0.34, smoothstep(0.05, 0.4, h)) * R * (1.0 - n1) + 0.095 * R * (1.0 - n2)) * mix(1.0, 0.45, ice); gHeap = 0.4 * n1 + 0.6 * n2; foot += 110.0 * (1.0 - n2);
  } else if (pix > 0.0) d += 0.1 * R; else d += 0.13 * R;
  return max(d, foot - p.y);
}
float cbMap(vec3 p, float pix) { float a, b; return cbMap(p, pix, a, b); }
vec2 cbTube(vec2 o, vec2 d, vec2 c, float r) {        // where a level line goes through a circle
  vec2 m = o - c; float a = max(dot(d, d), 1e-9), b = dot(m, d), k = b * b - a * (dot(m, m) - r * r); if (k <= 0.0) return vec2(1e9, -1e9);
  k = sqrt(k); return vec2(-b - k, -b + k) / a;
}
vec3 cbAt(vec3 a[${CB_LIT}], float y) { float x = clamp(y / ${(CB_LIT_TOP / (CB_LIT - 1)).toFixed(1)}, 0.0, ${(CB_LIT - 1.001).toFixed(3)}); int i = int(x); return mix(a[i], a[i + 1], x - float(i)); }
void main() {
  vec3 d = normalize(vWP - cameraPosition), eye = cameraPosition, o = vec3(eye.x - uA.x, eye.y, eye.z - uA.y);
  float dy = abs(d.y) < 1e-6 ? 1e-6 : d.y, ground = d.y < 0.0 ? -eye.y / dy : 1e9;
  // the part of the line in the tower and in the anvil, each a drum
  vec2 y0 = (vec2(0.0, uB.y) - o.y) / dy, a = cbTube(o.xz, d.xz, vec2(0.0), uA.z * 1.4); a = vec2(max(a.x, min(y0.x, y0.y)), min(a.y, max(y0.x, y0.y)));
  if (uB.w > 0.0) { vec2 y1 = (uB.zy + vec2(-600.0, 0.0) - o.y) / dy, b = cbTube(o.xz, d.xz, uC.xy, uB.w * 1.2); b = vec2(max(b.x, min(y1.x, y1.y)), min(b.y, max(y1.x, y1.y))); if (b.x < b.y) a = a.x < a.y ? vec2(min(a.x, b.x), max(a.y, b.y)) : b; }
  a = vec2(max(a.x, 0.0), min(a.y, ground)); if (a.x >= a.y) discard;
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
    t = min(t + max(m > 0.5 * w ? 0.5 * m : 0.4 * w, 1.2 * pix), a.y);
  }
  float alpha = 1.0 - T; at = alpha > 0.0 ? at / alpha : a.y; if (T < 0.03) { alpha = 1.0; T = 0.0; }
  vec3 col = vec3(0.0), L = uSunW;
  if (alpha > 0.002) {
    vec3 p = o + d * at; float pix = max(uPix * at, 1.0);
    cbMap(p, pix); float heap = smoothstep(0.2, 0.8, gHeap), veil = gAnvil, over = gUp;
    // toward the sun and straight up: how open the place is over a short, a middle and a long way
    vec3 s = vec3(cbMap(p + L * 170.0, pix) / 170.0, cbMap(p + L * 700.0, 60.0) / 700.0, cbMap(p + L * 2600.0, 0.0) / 2600.0);
    float far = smoothstep(-0.9, 0.7, s.y) * smoothstep(-0.7, 0.4, s.z), lit = clamp(0.42 + 0.42 * s.x, 0.0, 1.0) * far;
    float open = 0.5 * smoothstep(-1.0, 1.0, cbMap(p + vec3(0.0, 420.0, 0.0), pix) / 420.0) + 0.5 * smoothstep(-0.9, 0.6, cbMap(p + vec3(0.0, 1800.0, 0.0), 0.0) / 1800.0);
    vec3 sun = cbAt(uSunH, p.y), amb = cbAt(uAmbH, p.y);
    float ct = dot(d, L), back = smoothstep(-0.6, 0.5, ct), rim = (0.3 * pow(max(ct, 0.0), 8.0) + 1.4 * pow(max(ct, 0.0), 60.0)) * T * far;
    col = sun * ${cldF(CLOUD_LIT.face)} * (lit * (0.4 + 0.6 * heap) + rim + mix(0.015 + 0.045 * open, 0.9 * max(L.y, 0.25) / (1.0 + 0.0011 * over), veil)) + amb * mix(mix(0.12, 0.75, open), 0.7, veil) * (0.6 + 0.4 * heap) + uCity * exp(-(p.y - uB.x) / 2500.0) * (0.4 + 0.6 * (1.0 - open));
    col *= mix(mix(0.6, 0.3, back), 1.0, smoothstep(0.0, mix(1800.0, 2600.0, back), p.y - uB.x));   // the foot stands in the shade of all that is over it, most of all on the side away from the sun (back 1)
    vec3 f = p - uFlash.xyz; col += ${CB_FLASH_RGB} * uFlash.w * (0.35 + 0.65 * heap) / pow(1.0 + dot(f, f) / 4.0e6, 2.0);
    #ifdef USE_SKYLUT
    vec3 Tr = skyPathT(eye.y, d * at); col = skyFog(d * at, Tr) * (1.0 - 0.6 * back * Tr) * (1.0 - Tr) + col * Tr;   // toward the sun the haze before it stands in its shade
    #else
    col = mix(hzFogColor(d), col, exp(-hazeDepth(uBetaSky, eye.y, d * at) - pow(at / 24000.0, 2.0)));
    #endif
  }
  // ── the rain: a curtain from the base to the ground, before the cloud where the line meets it first
  float ra = 0.0, rat = at; vec3 rc = vec3(0.0);
  if (uC.z > 0.5) {
    vec2 r = cbTube(o.xz, d.xz, uShear * -0.3, 0.75 * uA.z), y1 = (vec2(0.0, uB.x + 150.0) - o.y) / dy; r = vec2(max(max(r.x, min(y1.x, y1.y)), 0.0), min(min(r.y, max(y1.x, y1.y)), min(ground, alpha > 0.5 ? at : 1e9)));
    if (r.y > r.x) {
      float tau = 0.0, w = (r.y - r.x) / 5.0;
      for (int i = 0; i < 5; i++) {
        vec3 p = o + d * (r.x + (float(i) + 0.5) * w); vec2 x = p.xz + uShear * 0.3; float k = 1.0 - dot(x, x) / (0.5625 * uA.z * uA.z);
        tau += max(k, 0.0) * smoothstep(0.35, 0.75, textureLod(uCldTex, (p.xz + uA.xy + vec2(0.35, 0.2) * p.y) / 9000.0, 1.0).a + 0.35 * k) * w;
      }
      ra = 1.0 - exp(-0.005 * tau); rat = r.x + 0.35 * (r.y - r.x); vec3 p = o + d * rat;
      rc = cbAt(uAmbH, p.y) * 0.12 + cbAt(uSunH, p.y) * 0.004 + uCity * 0.6;
      #ifdef USE_SKYLUT
      vec3 Tr = skyPathT(eye.y, d * rat); rc = skyFog(d * rat, Tr) * (1.0 - 0.6 * Tr) * (1.0 - Tr) + rc * Tr;      // the haze near the rain stands in the shade of the storm
      #else
      rc = mix(hzFogColor(d), rc, exp(-hazeDepth(uBetaSky, eye.y, d * rat) - pow(rat / 24000.0, 2.0)));
      #endif
    }
  }
  float sum = ra + (1.0 - ra) * alpha; if (sum < 0.003) discard;
  col = (rc * ra + col * (1.0 - ra) * alpha) / sum; float dist = (rat * ra + at * (1.0 - ra) * alpha) / sum;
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
