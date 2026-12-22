// Turns a small pixel picture into something that looks solid and alive.
// sprite-parts.js first takes each frame apart into true colours, painted
// shade, outlines and eyes. Then the graphics chip draws it large:
//   1. smooth  - every blocky border becomes a clean curve, and frames flow
//                into each other instead of jumping;
//   2. form    - each limb, between its outlines, is taken to bulge like a
//                cushion, which gives a height for every point;
//   3. relief  - the light: which way each point faces, the hollows light does
//                not reach, the shadow an arm throws on a belly, the grain of
//                the hide, wet eyes, and hair breaking the edge of the body.
// The picture itself, its poses and its colours all come from the game's own GIF.
import * as THREE from './vendor/three.min.js';

// What each one is covered in. `wet` 0-1 is how much it shines, `grain` how
// strong the hide's texture is, `fuzz` how much light catches its edges, `fray`
// how far hair or feathers break its outline.
const HIDES = {
  fur: { cell: 0, wet: 0.1, grain: 1, fuzz: 0.6, fray: 0.5 },
  scales: { cell: 1, wet: 0.42, grain: 0.6, fuzz: 0.15, fray: 0 },
  rock: { cell: 2, wet: 0.08, grain: 1.2, fuzz: 0.05, fray: 0.12 },
  feathers: { cell: 3, wet: 0.2, grain: 0.9, fuzz: 0.45, fray: 0.3 },
  skin: { cell: 4, wet: 0.36, grain: 0.5, fuzz: 0.3, fray: 0 },
  slick: { cell: 4, wet: 0.72, grain: 0.3, fuzz: 0.3, fray: 0 },
};
const COVERED_IN = {
  fur: 'pikachu arcanine flareon jolteon tauros snorlax clefable gengar',
  scales: 'charizard gyarados dragonite nidoking',
  rock: 'golem rhydon',
  feathers: 'articuno moltres zapdos',
  skin: 'alakazam machamp mewtwo mew chansey venusaur aerodactyl exeggutor',
  slick: 'blastoise vaporeon lapras ditto scyther',
};
export const nameOf = url => String(url).split('/').pop().replace(/\.[a-z0-9]+$/i, '').toLowerCase();
export function hideOf(url) {
  const kind = Object.keys(COVERED_IN).find(k => COVERED_IN[k].split(' ').includes(nameOf(url)));
  return HIDES[kind || 'skin'];
}

const VERTEX = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const SMOOTH = /* glsl */`
  precision highp float;
  uniform sampler2D uBody, uMarks, uBody2, uMarks2; uniform vec2 uSize; uniform float uMix;
  in vec2 vUv;
  layout(location = 0) out vec4 oColour;     // the body's true colour, a: how much of the spot it covers
  layout(location = 1) out vec4 oMarks;      // outline, eye, painted shade, fire
  layout(location = 2) out vec4 oEye;        // the eye's own colour, a: the body between its outlines
  vec3 c[6]; float w[6]; int n = 0;
  float all_ = 0.0, seen = 0.0, solid = 0.0, line = 0.0, shade = 0.0, shaded = 0.0, face = 0.0, tightAll = 0.0, thinAll = 0.0, limb = 0.0, fire = 0.0; vec3 iris = vec3(0.0);
  void gather(sampler2D body, sampler2D marks, float share) {
    vec2 p = vec2(vUv.x, 1.0 - vUv.y) * uSize - 0.5, base = floor(p), f = p - base;
    for (int y = -2; y <= 3; y++) for (int x = -2; x <= 3; x++) {
      vec2 o = vec2(float(x), float(y)), d = o - f, at = base + o;
      float r2 = dot(d, d);
      if (r2 > 6.0) continue;
      float g = exp(-r2 * 0.5) * (1.0 - r2 / 6.0) * share, tight = exp(-r2 * 1.9) * share, thin = exp(-r2 * 1.3) * share;
      all_ += g; tightAll += tight; thinAll += thin;
      if (at.x < 0.0 || at.y < 0.0 || at.x >= uSize.x || at.y >= uSize.y) continue;
      vec4 b = texelFetch(body, ivec2(at), 0);
      if (b.a < 0.5) continue;
      vec4 m = texelFetch(marks, ivec2(at), 0);
      solid += g; fire += g * step(b.a, 0.9);
      if (m.a > 0.5) { float k = tight * mix(2.4, 1.0, smoothstep(0.15, 0.6, max(m.r, max(m.g, m.b)))); face += tight; seen += k; iris += m.rgb * k; limb += tight; }   // a pupil one pixel wide must not drown in the white
      else { line += thin * m.r; shade += g * m.b; shaded += g; limb += tight * (1.0 - m.r); }
      if (min(b.r, min(b.g, b.b)) > 0.74) g *= 1.25;   // claws and teeth are small and hard: they hold their own
      for (int j = 0; j < 6; j++) {          // tally the paints round here
        if (j == n) { c[j] = b.rgb; w[j] = g; n++; break; }
        if (distance(c[j], b.rgb) < 0.02) { w[j] += g; break; }
      }
    }
  }
  void main() {
    gather(uBody, uMarks, 1.0 - uMix);
    if (uMix > 0.0) gather(uBody2, uMarks2, uMix);
    // The paint with the most of it nearby wins the spot, so corners turn into curves;
    // right on the border the two mix, by less than a pixel of the old picture.
    int a = 0, b = -1;
    for (int j = 1; j < n; j++) if (w[j] > w[a]) a = j;
    for (int j = 0; j < n; j++) if (j != a && (b < 0 || w[j] > w[b])) b = j;
    vec3 paint = n > 0 ? c[a] : vec3(0.0);
    if (n > 1) paint = mix(c[b], c[a], smoothstep(0.36, 0.64, w[a] / (w[a] + w[b])));
    if (fire > solid * 0.5) { vec3 sum = vec3(0.0); float all = 0.0; for (int j = 0; j < n; j++) { sum += c[j] * w[j]; all += w[j]; } paint = sum / all; }   // flames have no borders
    float s = max(solid, 1e-4);
    oColour = vec4(paint, solid / all_);
    oMarks = vec4(line / thinAll, face / tightAll, shaded > 0.0 ? shade / shaded : 0.5, fire / s);
    oEye = vec4(iris / max(seen, 1e-4), limb / tightAll);
  }`;

const BLUR = /* glsl */`
  precision highp float;
  uniform sampler2D uMap; uniform vec2 uStep; in vec2 vUv; out vec4 oOut;
  void main() {
    vec4 c = texture(uMap, vUv) * 0.1964; float w[4] = float[4](0.1747, 0.1209, 0.0655, 0.0408);
    for (int i = 0; i < 4; i++) { vec2 o = uStep * float(i + 1); c += (texture(uMap, vUv + o) + texture(uMap, vUv - o)) * w[i]; }
    oOut = c;
  }`;

// How far each point stands out: the whole body swells, and each limb on it.
const FORM = /* glsl */`
  precision highp float;
  uniform sampler2D uNear, uFar, uShade; in vec2 vUv; out vec4 oOut;
  float round_(float b, float edge) { float t = clamp((b - edge) / (1.0 - edge), 0.0, 1.0); return sqrt(t * (2.0 - t)); }
  void main() {
    float limb = round_(texture(uNear, vUv).a, 0.34), whole = round_(texture(uFar, vUv).a, 0.34);
    oOut = vec4(whole * 0.58 + limb * 0.42, limb, texture(uShade, vUv).b, 1.0);
  }`;

// The hide's own texture never changes, so it is drawn once.
const HIDE = /* glsl */`
  precision highp float;
  uniform vec2 uSize; uniform float uCell;
  in vec2 vUv; out vec4 oOut;                // rg: its slope, b: its height, a: broad blotches of shade
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
  // Fur: specks smeared along the way the coat lies, which drifts across the
  // body; fine hairs, gathered into locks.
  float fur(vec2 q) {
    float lie = 1.45 + (noise(q * 0.09) - 0.5) * 2.6 + (noise(q * 0.34 + 40.0) - 0.5) * 1.1, sum = 0.0, lock = 0.0;
    vec2 way = vec2(cos(lie), sin(lie));
    for (int i = -7; i <= 7; i++) { vec2 p = q + way * float(i) * 0.2; sum += noise(p * 7.5); lock += noise(p * 2.0 + 13.0); }
    return clamp((sum / 15.0 - 0.5) * 2.6 + (lock / 15.0 - 0.5) * 1.5 + 0.5, 0.0, 1.0);
  }
  float cells(vec2 g) {
    vec2 i = floor(g), f = g - i; float near = 9.0, next = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); float d = distance(f, o + 0.15 + 0.7 * vec2(hash(i + o), hash(i + o + 31.7))); if (d < near) { next = near; near = d; } else next = min(next, d); }
    return smoothstep(0.02, 0.34, next - near);
  }
  float hide(vec2 q) {                       // q in the picture's own pixels
    if (uCell < 0.5) return fur(q);
    if (uCell < 1.5) { vec2 warp = vec2(noise(q * 0.3), noise(q * 0.3 + 9.0)) * 1.6; float big = mix(1.05, 1.7, noise(q * 0.06 + 2.0)); return cells((q + warp) * big) * 0.62 + noise(q * 4.0) * 0.2 + noise(q * 0.8) * 0.18; }   // scales: uneven plates, larger here, finer there
    if (uCell < 2.5) return noise(q * 0.55) * 0.34 + abs(noise(q * 1.1 + 4.0) - 0.5) * 0.7 + abs(noise(q * 2.7 + 7.0) - 0.5) * 0.4 + noise(q * 6.0) * 0.16;   // rock: chips and pits
    if (uCell < 3.5) { vec2 g = (q + (vec2(noise(q * 0.12), noise(q * 0.12 + 7.0)) - 0.5) * 8.0) * vec2(0.62, 0.34); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = fract(g) - vec2(0.5, 0.0); return clamp(1.0 - length(f * vec2(1.5, 0.8)), 0.0, 1.0) * 0.22 + fur(q * vec2(0.8, 0.62)) * 0.78; }
    return noise(q * 1.4) * 0.35 + noise(q * 3.6) * 0.35 + noise(q * 8.0) * 0.3;                                          // bare skin: pores
  }
  void main() {
    vec2 q = vUv * uSize; float e = 0.1;
    vec2 slope = vec2(hide(q + vec2(e, 0)) - hide(q - vec2(e, 0)), hide(q + vec2(0, e)) - hide(q - vec2(0, e))) / (2.0 * e);
    oOut = vec4(slope * 0.2 + 0.5, hide(q), noise(q * 0.13 + 3.0) * 0.6 + noise(q * 0.45 + 8.0) * 0.4);
  }`;

const RELIEF = /* glsl */`
  precision highp float;
  uniform sampler2D uColour, uMarks, uEye, uForm, uDeep, uHide; uniform vec2 uSize, uFoot; uniform vec3 uSun; uniform float uGrain, uWet, uFuzz, uFray, uBulge;
  in vec2 vUv;
  layout(location = 0) out vec4 oColour;
  layout(location = 1) out vec4 oSurface;    // rg: surface direction, b: height, a: how open it is to the sky
  layout(location = 2) out vec4 oMatter;     // how rough, how much sun reaches it, how hot it burns, how downy
  void main() {
    vec2 px = 1.0 / uSize, x = vec2(px.x * 0.4, 0.0), y = vec2(0.0, px.y * 0.4);
    vec4 paint = texture(uColour, vUv), marks = texture(uMarks, vUv), hide = texture(uHide, vUv), form = texture(uForm, vUv);
    float eye = smoothstep(0.20, 0.40, marks.g), fire = (1.0 - eye) * smoothstep(0.35, 0.65, marks.a);
    float plain = (1.0 - eye) * (1.0 - fire);

    vec2 slope = vec2(texture(uForm, vUv + x).r - texture(uForm, vUv - x).r, texture(uForm, vUv + y).r - texture(uForm, vUv - y).r) / 0.8 * uBulge;
    vec2 bump = vec2(texture(uMarks, vUv + x).g - texture(uMarks, vUv - x).g, texture(uMarks, vUv + y).g - texture(uMarks, vUv - y).g) * 0.9;   // an eye is a small wet dome
    vec2 groove = vec2(texture(uMarks, vUv + x).r - texture(uMarks, vUv - x).r, texture(uMarks, vUv + y).r - texture(uMarks, vUv - y).r) * -0.65 * plain * smoothstep(0.78, 0.96, paint.a);
    vec2 rough = (hide.rg - 0.5) * 5.0 * 0.16 * uGrain * plain;
    vec3 n = normalize(vec3(-slope * mix(1.0, 0.55, eye) - rough - bump - groove, 1.0));

    // Hollows and folds: lower than what is around them.
    float deep = texture(uDeep, vUv).r, hollow = clamp((deep - form.r) * 2.2, 0.0, 1.0), crease = smoothstep(0.24, 0.56, marks.r) * smoothstep(0.78, 0.96, paint.a);   // a fold, not the edge of the body
    float open = (1.0 - 0.55 * hollow) * (1.0 - 0.35 * crease * plain);

    // Walk toward the sun: anything standing higher on the way throws its shadow here.
    vec2 way = normalize(uSun.xy + 1e-4); float climb = max(uSun.z, 0.3) / max(length(uSun.xy), 0.15) / uBulge, lit = 1.0;
    for (int i = 1; i <= 12; i++) { float t = float(i) * (0.5 + 0.12 * float(i)); lit = min(lit, 1.0 - smoothstep(0.02, 0.16, texture(uForm, vUv + way * t * px).r - form.r - climb * t)); }

    // Colour: no hide is one flat paint. It is blotched, darker along the back of
    // each hair or scale, dusty near the ground, and less gaudy than a cartoon.
    float shade = clamp(form.b * 2.0, 0.35, 1.35), up = clamp((vUv.y - uFoot.x) / max(uFoot.y - uFoot.x, 0.01), 0.0, 1.0);
    vec3 c = paint.rgb;
    float grey = dot(c, vec3(0.3, 0.59, 0.11));
    c = mix(vec3(grey), c, 0.94 + 0.06 * hide.a);
    c = pow(max(c, 0.001), vec3(1.0 + (1.0 - shade) * 1.3)) * mix(1.0, shade, 0.7);     // shadows on a living thing go deeper in colour, not grey
    c *= (0.86 + 0.28 * hide.a) * (1.0 + (hide.b - 0.5) * 0.42 * uGrain);
    c *= mix(vec3(0.86, 0.82, 0.78), vec3(1.0), smoothstep(0.0, 0.22, up));
    c = mix(c, c * c * vec3(0.62, 0.52, 0.50), crease * 0.6);
    c = mix(c, paint.rgb * (0.9 + 0.2 * hide.b), fire);
    vec3 look = texture(uEye, vUv).rgb;
    look = mix(look * look * 0.75, look, smoothstep(0.50, 0.85, dot(look, vec3(0.3, 0.59, 0.11))));                  // pupils and irises are deep, the white is white
    c = mix(c, look * 0.94 + 0.02, eye);

    float cover = paint.a + (hide.b - 0.5) * uFray * (0.35 + 0.65 * fire + 0.65 * plain) * smoothstep(0.1, 0.4, paint.a);
    oColour = vec4(clamp(c, 0.0, 1.0), smoothstep(0.40, 0.54, cover));
    oSurface = vec4(n.xy * 0.5 + 0.5, form.r, open);
    oMatter = vec4(mix(clamp(1.0 - uWet * 0.8 + (hide.b - 0.5) * -0.25 + crease * 0.1, 0.12, 1.0), 0.07, eye), lit, fire, uFuzz * plain);
  }`;

const stage = new THREE.Scene(), view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
stage.add(quad);

export class Relief {
  // `at(k)` is frame k taken apart (sprite-parts.js).
  constructor(renderer, at, width, height, hide) {
    Object.assign(this, { renderer, at });
    const k = Math.min(10, Math.max(4, Math.round(500 / Math.max(width, height)))), long = Math.max(width, height);
    const target = (div, extra) => new THREE.WebGLRenderTarget(Math.ceil(width * k / div), Math.ceil(height * k / div), { depthBuffer: false, ...extra });
    const fine = { type: THREE.HalfFloatType };   // heights in 256 steps would show as contour lines
    this.big = target(1, { count: 3 });
    this.near = [target(2, fine), target(2, fine)];
    this.shade = [target(2), target(2)];
    this.far = [target(4, fine), target(4, fine)];
    this.form = target(2, fine);
    this.deep = [target(4, fine), target(4, fine)];
    this.skin = target(1, fine);
    this.out = target(1, { count: 3 });
    this.out.textures.forEach(t => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; t.anisotropy = 4; });
    const size = new THREE.Vector2(width, height), raw = () => { const t = new THREE.DataTexture(new Uint8Array(width * height * 4), width, height); t.needsUpdate = true; return t; };
    this.frames = [[raw(), raw()], [raw(), raw()]];
    this.holds = [-1, -1];
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.smooth = pass(SMOOTH, { uBody: { value: null }, uMarks: { value: null }, uBody2: { value: null }, uMarks2: { value: null }, uMix: { value: 0 }, uSize: { value: size } });
    this.blur = pass(BLUR, { uMap: { value: null }, uStep: { value: new THREE.Vector2() } });
    this.shape = pass(FORM, { uNear: { value: this.near[0].texture }, uFar: { value: this.far[0].texture }, uShade: { value: this.shade[0].texture } });
    // In the picture's own pixels: how far the blur steps to round off a limb,
    // the whole body, and to find the hollows between them.
    this.reach = [0.46 + long * 0.006, long * 0.042, long * 0.018].map(r => new THREE.Vector2(r / width, r / height));
    this.sun = new THREE.Vector3(-0.4, 0.7, 0.6);
    this.relief = pass(RELIEF, {
      uColour: { value: this.big.textures[0] }, uMarks: { value: this.big.textures[1] }, uEye: { value: this.big.textures[2] }, uForm: { value: this.form.texture }, uDeep: { value: this.deep[0].texture }, uHide: { value: this.skin.texture },
      uSize: { value: size }, uFoot: { value: new THREE.Vector2(0, 1) }, uSun: { value: this.sun }, uGrain: { value: hide.grain }, uWet: { value: hide.wet }, uFuzz: { value: hide.fuzz }, uFray: { value: hide.fray }, uBulge: { value: long * 0.11 },
    });
    this.cover = () => {
      const once = pass(HIDE, { uSize: { value: size }, uCell: { value: hide.cell } });
      this.draw(once, this.skin);
      once.dispose();
      renderer.setRenderTarget(null);
    };
    this.cover();
  }

  get colour() { return this.out.textures[0]; }
  get surface() { return this.out.textures[1]; }
  get matter() { return this.out.textures[2]; }

  draw(material, target) {
    quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(stage, view);
  }

  soften([a, b], from, reach) {
    const { uMap, uStep } = this.blur.uniforms;
    uMap.value = from; uStep.value.set(reach.x, 0); this.draw(this.blur, b);
    uMap.value = b.texture; uStep.value.set(0, reach.y); this.draw(this.blur, a);
  }

  // Puts frame k on the chip and says which pair of pictures holds it.
  load(k, keep) {
    let slot = this.holds.indexOf(k);
    if (slot < 0) {
      slot = keep === 0 ? 1 : 0;
      const { body, marks } = this.at(k), [b, m] = this.frames[slot];
      b.image.data.set(body); m.image.data.set(marks);
      b.needsUpdate = m.needsUpdate = true;
      this.holds[slot] = k;
    }
    return slot;
  }

  // Redraw it `mix` of the way from frame k to the next.
  update(k, next = k, mix = 0) {
    const a = this.load(k, this.holds.indexOf(next)), b = mix > 0 ? this.load(next, a) : a, u = this.smooth.uniforms;
    [u.uBody.value, u.uMarks.value] = this.frames[a];
    [u.uBody2.value, u.uMarks2.value] = this.frames[b];
    u.uMix.value = mix;
    const { top, foot } = this.at(k), h = this.at.height;
    this.relief.uniforms.uFoot.value.set(1 - foot / h, 1 - top / h);
    this.draw(this.smooth, this.big);
    this.soften(this.near, this.big.textures[2], this.reach[0]);
    this.soften(this.shade, this.big.textures[1], this.reach[0]);
    this.soften(this.far, this.big.textures[0], this.reach[1]);
    this.draw(this.shape, this.form);
    this.soften(this.deep, this.form.texture, this.reach[2]);
    this.draw(this.relief, this.out);
    this.renderer.setRenderTarget(null);
  }

  dispose() {
    [this.big, this.skin, this.form, this.out, ...this.near, ...this.shade, ...this.far, ...this.deep, ...this.frames.flat()].forEach(t => t.dispose());
    [this.smooth, this.blur, this.shape, this.relief].forEach(m => m.dispose());
  }
}
