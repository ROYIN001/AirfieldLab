// ───────────────────────── Sky dome, clouds, image-based light, sun and exposure ─────────────────────────

const SKY_GLSL = /* glsl */`
uniform vec3 uSun; uniform float uSunE; uniform float uSunFade; uniform vec3 uBR; uniform vec3 uBM;
uniform float uMieG; uniform float uGain; uniform float uDay; uniform float uTw;
vec3 skyRad(vec3 d) {
  float zen = acos(max(0.0, d.y));
  float inv = 1.0 / (cos(zen) + 0.15 * pow(93.885 - degrees(zen), -1.253));
  float sR = 8400.0 * inv, sM = 1250.0 * inv;
  float ct = dot(d, uSun);
  float rx = ct * 0.5 + 0.5;
  float rP = 0.05968310365946075 * (1.0 + rx * rx);
  float g2 = uMieG * uMieG;
  float mP = 0.07957747154594767 * ((1.0 - g2) / pow(1.0 - 2.0 * uMieG * ct + g2, 1.5));
  vec3 Fex = exp(-(uBR * sR + uBM * sM));
  vec3 ratio = (uBR * rP + uBM * mP) / (uBR + uBM);
  vec3 Lin = pow(max(uSunE * ratio * (1.0 - Fex), vec3(0.0)), vec3(1.5));
  float hm = clamp(pow(1.0 - uSun.y, 5.0), 0.0, 1.0);
  Lin *= 1.0 + (pow(max(uSunE * ratio * Fex, vec3(0.0)), vec3(0.5)) - 1.0) * hm;
  vec3 tex = (Lin + 0.1 * Fex) * 0.04 + vec3(0.0, 0.0003, 0.00075);
  return pow(tex, vec3(1.0 / (1.2 + 1.2 * uSunFade))) * uGain;
}
vec3 skyFull(vec3 dIn) {
  vec3 d = normalize(vec3(dIn.x, max(dIn.y, 0.0), dIn.z));
  vec3 L = skyRad(d);
  float dy = max(d.y, 0.0);
  float hb = 1.0 + 2.5 * pow(1.0 - dy, 3.0);
  vec2 sh = normalize(uSun.xz + 1e-5), dh = normalize(d.xz + 1e-5);
  float ca = max(0.0, dot(sh, dh));
  float glow = pow(ca, 4.0) * exp(-dy * 7.0);
  return L * uDay + (vec3(0.010, 0.022, 0.060) * hb + vec3(0.22, 0.09, 0.03) * glow) * uTw + vec3(0.0016, 0.0024, 0.0048);
}`;

function makeSkyMaterial(capture) {
  return new THREE.ShaderMaterial({
    name: capture ? 'sky-capture' : 'sky',
    side: THREE.BackSide, depthWrite: false, depthTest: false, fog: false, toneMapped: true,
    uniforms: Object.assign({
      uSun: { value: new THREE.Vector3(0, 1, 0) }, uSunE: { value: 1000 }, uSunFade: { value: 1 },
      uBR: { value: new THREE.Vector3() }, uBM: { value: new THREE.Vector3() }, uMieG: { value: SKY.mieG }, uGain: { value: SKY.gain },
      uDay: { value: 1 }, uTw: { value: 0 }, uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uStars: { value: 0 },
      uGround: { value: new THREE.Vector3(0.02, 0.02, 0.015) }, uCityDir: { value: new THREE.Vector2(0, 1) },
    }, SU),
    vertexShader: /* glsl */`varying vec3 vDir; void main(){ vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: GLSL_PRELUDE + SKY_GLSL + /* glsl */`
      varying vec3 vDir; uniform vec3 uSunCol; uniform float uStars; uniform vec3 uGround; uniform vec2 uCityDir;
      void main() {
        vec3 d = normalize(vDir);
        vec3 col;
        ${capture ? `
        if (d.y >= 0.0) col = skyFull(d); else col = mix(hzFogColor(d), uGround, smoothstep(0.0, -0.2, d.y));
        ` : `
        col = skyFull(d);
        col = mix(col, hzFogColor(d), exp(-max(d.y, 0.0) * 22.0) * 0.5);
        if (d.y < 0.0) col = hzFogColor(d);
        float cs = dot(d, uSun);
        float vis = smoothstep(-0.012, 0.004, d.y);
        col += uSunCol * (smoothstep(0.99997, 0.999985, cs) * 24.0 + pow(max(cs, 0.0), 900.0) * 0.5 + pow(max(cs, 0.0), 40.0) * 0.025) * vis;
        if (uStars > 0.01 && d.y > 0.0) {
          vec3 sd = d * 430.0; vec3 cell = floor(sd);
          ivec2 hc = ivec2(int(cell.x) + int(cell.z) * 977, int(cell.y) * 131 + int(cell.z) * 31);
          float h = hash2i(hc);
          if (h > 0.9955) {
            vec3 sp = cell + 0.5;
            float dist = length(sd - sp);
            float tw = 0.75 + 0.25 * sin(uTime * (2.0 + h * 9.0) + h * 400.0);
            float mag = pow(hash2i(hc + 17), 3.0);
            col += vec3(0.9, 0.95, 1.0) * smoothstep(0.42, 0.0, dist) * uStars * (0.02 + 0.25 * mag) * tw * smoothstep(0.0, 0.12, d.y);
          }
        }
        vec2 dh = normalize(d.xz + 1e-5);
        col += uNight * vec3(0.009, 0.005, 0.002) * pow(max(dot(dh, uCityDir), 0.0), 3.0) * exp(-max(d.y, 0.0) * 18.0);
        `}
        // haze beyond the sky model's own (skyHazeBeta), from the camera height out of the atmosphere along d; on screen
        // also below the horizon line, where the dome shows the fog colour with the sun's disc and glow (and the city's)
        ${capture ? 'if (d.y > 0.0) ' : ''}col = mix(hzFogColor(d), col, exp(-hazeDepthUp(uBetaSky, cameraPosition.y, d.y)));
        gl_FragColor = vec4(col, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
}

// lut: the clouds under the physical sky (SkyLut, 39-skylut.js), else null
function makeCloudMaterial(lut = null) {
  return new THREE.ShaderMaterial({
    name: 'clouds', transparent: true, depthWrite: false, side: THREE.DoubleSide, fog: false, defines: lut ? { USE_SKYLUT: '' } : {},
    uniforms: Object.assign({ uSunCol: { value: new THREE.Vector3(1, 1, 1) }, uAmb: { value: new THREE.Vector3(0.3, 0.35, 0.4) } }, SU),
    vertexShader: /* glsl */`varying vec3 vWP; void main(){ vec4 w = modelMatrix * vec4(position, 1.0); vWP = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: GLSL_PRELUDE + (lut ? SKY_READ_GLSL() : '') + /* glsl */`
      varying vec3 vWP; uniform vec3 uSunCol; uniform vec3 uAmb;
      void main() {
        float d = cloudDensity(vWP.xz);
        if (d < 0.01) discard;
        vec3 v = vWP - cameraPosition; float dist = length(v);
        #ifdef USE_SKYLUT
        // Estimates (ค่าประมาณ). The layer is flat, but it stands for clouds with a height: what lies h metres above it on the line of sight is drawn
        // where that line meets the layer, h · v.xz / v.y nearer to an eye below. So the way up to the sun runs over the layer toward the sun and
        // toward the eye, and the tops come out white and the undersides grey from every side, not only with the sun behind the eye.
        float q = max(length(v.xz), 1.0);
        vec2 up = uSunW.xz / max(uSunW.y, 0.12) - v.xz / q * clamp(q / v.y, -4.0, 4.0);
        float shade = cloudDensity(vWP.xz + up * 60.0) * 0.6 + cloudDensity(vWP.xz + up * 160.0) * 0.4;      // the cloud above, 60 and 160 m up
        // The shaded middle gets its sunlight through the top, by the sine of the sun's height, tops, edges and sides the whole beam. The haze between
        // a cloud and an eye below it, near the cloud, stands in the cloud's shadow (under a closed layer uSkyShut has that already).
        float below = step(vWP.y, cameraPosition.y), light = mix(1.0, 0.35, shade) * mix(1.0, max(0.3, uSunW.y), d * shade);
        vec3 col = uSunCol * light * 0.26 + uAmb * mix(1.0, 0.6, d) + uNight * vec3(0.004, 0.0025, 0.0012), T = skyPathT(cameraPosition.y, v), F = skyFog(v, T);
        F *= 1.0 - T * (0.55 * shade * (1.0 - below) * smoothstep(-0.02, 0.06, uSunW.y) * (1.0 - uSkyShut.w));
        col = F + (col - F) * T;
        col *= skyBesideK(col, skyDome(v.y / dist, skyAz(v)));
        float a = 0.96 * smoothstep(0.1, 0.7, d);      // half opaque at the density 0.4 as below, so that WX_COVER holds, with firmer edges
        #else
        vec2 toSun = uSunW.xz / max(uSunW.y, 0.12);
        float ds = cloudDensity(vWP.xz + toSun * 220.0);
        float ds2 = cloudDensity(vWP.xz + toSun * 520.0);
        float light = mix(1.0, 0.35, ds * 0.6 + ds2 * 0.4);
        vec3 col = uSunCol * light * 0.26 * smoothstep(-0.05, 0.25, uSunW.y) + uAmb * mix(1.0, 0.6, d) + uNight * vec3(0.004, 0.0025, 0.0012);
        float fog = 1.0 - exp(-pow(dist / 24000.0, 2.0));
        col = mix(col, hzFogColor(normalize(v)), fog);
        col = mix(col, hzFogColor(normalize(v)), 1.0 - exp(-hazeDepth(uBetaSky, cameraPosition.y, v)));
        float a = clamp(d * 1.25, 0.0, 0.96);
        #endif
        a *= 1.0 - smoothstep(24000.0, 37000.0, dist);
        gl_FragColor = vec4(col, a);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #ifdef USE_SKYLUT
        gl_FragColor.rgb += skyDither();
        #endif
      }`,
  });
}

// Albedo of the ground in the image-based light (the capture's lower hemisphere): grass and concrete, an estimate.
const G_ALB = [0.09, 0.11, 0.06];
// The fog palette at azimuth az (radians, north through east), as hzFogColor() reads it in GLSL_PRELUDE (30-render.js).
function hzFogAt(az) {
  const P = SU.uFogHz.value, a = ((az / (2 * Math.PI)) % 1 + 1) % 1 * 16, i = Math.floor(a) % 16, f = a - Math.floor(a);
  const p = P[i], q = P[(i + 1) % 16];
  return [p.x + (q.x - p.x) * f, p.y + (q.y - p.y) * f, p.z + (q.z - p.z) * f];
}

// The sky, its light and the clouds. opts is a row of QUALITY (28-quality.js); sky and skyLut are read. sky: 'lut' draws the
// physical sky of 39-skylut.js, and its aerial perspective with it (skyLut: the size of its tables, 'pc' or 'mobile'),
// 'analytic' the sky above; a device that cannot draw into half floats gets the analytic one too (this.lut is then null).
class SkySystem {
  constructor(renderer, scene, { sky = 'lut', skyLut = 'pc' } = {}) {
    this.renderer = renderer; this.scene = scene;
    this.lut = sky === 'lut' && SkyLut.works(renderer) ? new SkyLut(renderer, skyLut) : null;
    const geo = new THREE.SphereGeometry(1, 64, 32);
    this.mat = this.lut ? this.lut.skyMaterial(false) : makeSkyMaterial(false);
    this.dome = new THREE.Mesh(geo, this.mat);
    this.dome.scale.setScalar(4000); this.dome.renderOrder = -100; this.dome.frustumCulled = false;
    scene.add(this.dome);
    this.capMat = this.lut ? this.lut.skyMaterial(true) : makeSkyMaterial(true);
    this.capScene = new THREE.Scene();
    const cap = new THREE.Mesh(geo, this.capMat); cap.scale.setScalar(100); this.capScene.add(cap);
    this.pmrem = new THREE.PMREMGenerator(renderer);
    this.envRT = null; this.envKey = '';
    this.cloudMat = makeCloudMaterial(this.lut);
    this.clouds = new THREE.Mesh(new THREE.PlaneGeometry(76000, 76000), this.cloudMat);
    this.clouds.rotation.x = -Math.PI / 2; this.clouds.renderOrder = 10; this.clouds.frustumCulled = false;
    scene.add(this.clouds);
    this.sun = new THREE.DirectionalLight(0xffffff, 1);
    this.sun.castShadow = true;
    this.sun.shadow.bias = -0.00035; this.sun.shadow.normalBias = 0.04; this.sun.shadow.radius = 2.5;
    scene.add(this.sun, this.sun.target);
    this.state = { sunDir: [0, 1, 0], sunCol: [1, 1, 1], ambUp: [0.3, 0.3, 0.3], exposure: 0.6, night: 0, day: 1, lightsOn: 0 };
    this.cloudCover = 0.3; this.visibility = 20000;
    // a lost context takes the map of the image-based light with it: there is nothing left to dispose of, and updateEnv makes a new one
    renderer.domElement.addEventListener('webglcontextrestored', () => { this.envRT = null; this.envDirty = true; });
    // FogExp2 switches three.js fog on; the patched fog chunk (30-render.js) reads its density as β (1/m), linear in distance
    scene.fog = new THREE.FogExp2(0x9aa8b8, morBeta(this.visibility));
  }

  setTime(date) {
    const sp = sunPosition(date, FIELD.lat, FIELD.lon);
    this.sunPos = sp;
    const sun = dirFromElevAz(sp.elev, sp.az);
    this.setSunDir(sun);
  }

  setSunDir(sun) {
    const st = this.state;
    st.sunDir = sun;
    const zc = clamp(sun[1], -1, 1);
    const sunE = 1000 * Math.max(0, 1 - Math.exp(-((1.6110731556870734 - Math.acos(zc)) / 1.5)));
    const sunfade = 1 - clamp(1 - Math.exp(zc), 0, 1);
    const rc = SKY.ray - (1 - sunfade);
    const c = 0.2 * SKY.turb * 10e-18;
    const bR = TOTAL_RAYLEIGH.map((v) => v * rc), bM = MIE_CONST.map((v) => 0.434 * c * v * SKY.mie);
    const day = smoothstep(-0.12, -0.035, sun[1]);
    const tw = smoothstep(-0.30, -0.02, sun[1]) * (1 - smoothstep(-0.02, 0.07, sun[1]));
    // the physical sky: sunlight and sky light from one atmosphere, haze included (skyLights, 12-skylut.js)
    const P = this.lut ? this.lut.light(sun, this.visibility) : null;
    const sc = P ? P.sunCol : sunColor(sun[1]);
    st.sunCol = sc;
    st.night = 1 - smoothstep(-0.11, 0.07, sun[1]);
    st.day = smoothstep(0.0, 0.17, sun[1]);
    this.mat.uniforms.uStars.value = smoothstep(-0.05, -0.2, sun[1]);
    if (!P) for (const m of [this.mat, this.capMat]) {
      const u = m.uniforms;
      u.uSun.value.set(sun[0], sun[1], sun[2]); u.uSunE.value = sunE; u.uSunFade.value = sunfade;
      u.uBR.value.set(...bR); u.uBM.value.set(...bM); u.uDay.value = day; u.uTw.value = tw;
      u.uSunCol.value.set(sc[0], sc[1], sc[2]);
    }
    SU.uSunW.value.set(sun[0], sun[1], sun[2]);
    SU.uNight.value = st.night;
    // irradiance and exposure
    const amb = P ? P.ambUp : skyIrradianceUp(sun);
    st.ambUp = amb;
    const L = lum(sc) * Math.max(sun[1], 0) + lum(amb);
    st.exposure = clamp(0.5 * Math.pow(15 / Math.max(L, 1e-5), 0.36), 0.3, 7);
    // sun light
    const m = Math.max(sc[0], sc[1], sc[2], 1e-6);
    this.sun.color.setRGB(sc[0] / m, sc[1] / m, sc[2] / m);
    this.sunMax = m;
    // clouds
    const ca = P ? P.cloudAmb : amb;
    this.cloudMat.uniforms.uSunCol.value.set(...(P ? P.cloudSun : sc));
    this.cloudMat.uniforms.uAmb.value.set(ca[0] / Math.PI * 0.95, ca[1] / Math.PI * 0.95, ca[2] / Math.PI * 0.95);
    this.updateFogPalette();
    this.applySunHaze();
    this.envDirty = true;
  }

  // The direction of Bangkok's glow, and the colours of the analytic sky's fog by azimuth (hzFogColor); the haze of the physical
  // sky is skyFog (39-skylut.js)
  updateFogPalette() {
    const sun = this.state.sunDir, e = 2.0 * DEG;
    const city = 200 * DEG, night = this.state.night;
    this.mat.uniforms.uCityDir.value.set(Math.sin(city), -Math.cos(city));
    if (this.lut) return;
    for (let i = 0; i < 16; i++) {
      const az = i * 22.5 * DEG;
      const d = [Math.sin(az) * Math.cos(e), Math.sin(e), -Math.cos(az) * Math.cos(e)];
      const L = skyFull(d, sun);
      const cg = Math.pow(Math.max(0, Math.cos(az - city)), 3) * night;
      SU.uFogHz.value[i].set(L[0] * 0.97 + 0.008 * cg, L[1] * 0.98 + 0.0045 * cg, L[2] + 0.0018 * cg);
    }
  }

  // relight: false when setTime follows at once and makes the light of the new air itself
  setWeather({ cloud = this.cloudCover, visibility = this.visibility, relight = true } = {}) {
    this.cloudCover = cloud; this.visibility = visibility;
    SU.uCloud.value.x = cloud;
    // visibility is MOR: β = ln20 / V at the ground (research round 4 §6.8), for the fog, the lights and the sky
    SU.uBeta.value = this.scene.fog.density = morBeta(visibility);
    SU.uBetaSky.value = skyHazeBeta(visibility);
    // the denser the haze, the shallower, at every quality level: the haze, the lights and the sunlight all read this one height
    SU.uHazeH.value = hazeH(visibility);
    if (relight && this.lut && this.lut.visM !== visibility) this.setSunDir(this.state.sunDir);   // in the physical sky the haze changes all the light
    this.applySunHaze();
    this.envDirty = true;
  }

  // Direct sunlight crosses the same extra haze as the sun disc in the sky dome, from the ground up (its shadows and the
  // cloud shadows fade with it). The ground in the image-based light (the capture below the horizon) is lit by that
  // sunlight and by the sky the capture shows through the haze, so in fog the undersides of the aircraft and the eaves
  // no longer see a sunlit ground. At 20 and 40 km neither changes. Needs the fog palette of the current sun.
  // The light of the physical sky (this.lut) has crossed all of the haze already: nothing is left to take away.
  applySunHaze() {
    const st = this.state, s = st.sunDir, sc = st.sunCol, H = SU.uHazeH.value, beta = this.lut ? 0 : skyHazeBeta(this.visibility);
    const T = this.lut ? 1 : sunHazeT(this.visibility, s[1], H);
    if (this.lut) {   // the underside of a closed layer, as the cloud shader draws it (d and shade 1)
      const { uSunCol: { value: c }, uAmb: { value: a } } = this.cloudMat.uniforms, k = 0.35 * 0.26 * Math.max(0.3, s[1]);
      this.lut.shut(this.cloudCover, s[1], [c.x * k + a.x * 0.6, c.y * k + a.y * 0.6, c.z * k + a.z * 0.6], st.ambUp);
    }
    this.sun.intensity = (this.sunMax || 0) * T;
    const sky = beta > 0 ? skyIrradianceUp(s, beta, H, hzFogAt) : st.ambUp;
    const gr = [0, 1, 2].map((k) => (G_ALB[k] * (sc[k] * Math.max(s[1], 0) * T + sky[k])) / Math.PI);
    this.capMat.uniforms.uGround.value.set(...gr);
  }

  updateEnv(force = false) {
    const now = performance.now();
    if (!force && (!this.envDirty || now - (this.lastEnv || 0) < 250)) return;
    this.envDirty = false; this.lastEnv = now;
    if (this.lut) this.lut.captureView();
    const rt = this.pmrem.fromScene(this.capScene, 0, 0.1, 1000);
    if (this.envRT) this.envRT.dispose();
    this.envRT = rt; this.scene.environment = rt.texture;
  }

  // The tables of the physical sky, once a frame after the camera has its place (nothing for the analytic sky). With the dome
  // they are what the frame meter times as `sky`; the table of the image-based light (updateEnv) is drawn only when the light
  // changes, and is not timed.
  updateLuts(camera) { if (this.lut) this.lut.update(camera); }

  // per frame: follow the camera, place the shadow box around the focus, drift the clouds. close: the box of a cockpit
  // (cabinShadow, 32-cabin.js), which is shallow, so that its bias can be millimetres
  frame(camera, focus, shadowR, t, close = null) {
    this.dome.position.copy(camera.position);
    this.clouds.position.set(camera.position.x, SU.uCloudAlt.value, camera.position.z);
    SU.uCloud.value.z = t * 4.2; SU.uCloud.value.w = t * 1.3;
    const s = this.state.sunDir, L = this.sun;
    const sh = L.shadow, cam = sh.camera;
    const R = shadowR, near = close ? 4000 - close.depth : 1, far = close ? 4000 + close.depth : 8000;
    if (cam.right !== R || cam.far !== far) { cam.left = -R; cam.right = R; cam.top = R; cam.bottom = -R; cam.near = near; cam.far = far; cam.updateProjectionMatrix(); }
    if (close) { const px = 2 * R / sh.mapSize.x; sh.bias = -(0.002 + 0.5 * px) / (far - near); sh.normalBias = 0.001 + 2.3 * px; sh.radius = close.radius; } else { sh.bias = -0.00035; sh.normalBias = 0.04; sh.radius = 2.5; }
    // snap the focus to shadow texels to keep edges steady while the camera moves
    const sunV = new THREE.Vector3(s[0], Math.max(s[1], 0.05), s[2]).normalize();
    const up = Math.abs(sunV.y) > 0.99 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const xA = new THREE.Vector3().crossVectors(up, sunV).normalize(), yA = new THREE.Vector3().crossVectors(sunV, xA);
    const tex = (2 * R) / sh.mapSize.x;
    const fx = Math.round(focus.dot(xA) / tex) * tex, fy = Math.round(focus.dot(yA) / tex) * tex, fz = focus.dot(sunV);
    const f = new THREE.Vector3().addScaledVector(xA, fx).addScaledVector(yA, fy).addScaledVector(sunV, fz);
    L.target.position.copy(f); L.position.copy(f).addScaledVector(sunV, 4000);
    L.target.updateMatrixWorld();
  }
}
