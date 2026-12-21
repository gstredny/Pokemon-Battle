// Turns a small pixel picture into something that looks solid and alive. Every
// time the animation shows a new frame, the graphics chip redraws it large:
//   1. smooth  - the blocky edges become clean curves, bands of flat colour
//                melt into each other, and black cartoon outlines take the
//                colour of the body beside them;
//   2. round   - each limb, between its outlines, is taken to bulge like a
//                cushion, which gives a height for every point;
//   3. relief  - those heights become a surface the light falls on, with the
//                grain of the animal's hide: fur, scales, feathers, rock...
// The picture itself, its poses and its colours all come from the game's own GIF.
import * as THREE from './vendor/three.min.js';

// What each one is covered in. `wet` 0-1 is how much it shines, `grain` how
// strong the hide's texture is, `fuzz` how much light catches its edges.
const HIDES = {
  fur: { cell: 0, wet: 0.12, grain: 1, fuzz: 0.55 },
  scales: { cell: 1, wet: 0.42, grain: 0.55, fuzz: 0.2 },
  rock: { cell: 2, wet: 0.08, grain: 1.2, fuzz: 0.1 },
  feathers: { cell: 3, wet: 0.2, grain: 0.9, fuzz: 0.45 },
  skin: { cell: 4, wet: 0.38, grain: 0.5, fuzz: 0.3 },
  slick: { cell: 4, wet: 0.72, grain: 0.3, fuzz: 0.35 },
};
const COVERED_IN = {
  fur: 'pikachu arcanine flareon jolteon tauros snorlax clefable gengar',
  scales: 'charizard gyarados dragonite nidoking',
  rock: 'golem rhydon',
  feathers: 'articuno moltres zapdos',
  skin: 'alakazam machamp mewtwo mew chansey venusaur aerodactyl exeggutor',
  slick: 'blastoise vaporeon lapras ditto scyther',
};
// Eyes, nostrils and mouths are little islands of black: solid, level, or beside
// the white of an eye or tooth. A drawn outline reaches the picture's edge, and a
// crease in the body is a thin curl. The islands are marked in each frame (their
// alpha drops from 255 to KEPT) so they stay black when the outlines go.
const KEPT = 200;
export function markFeatures({ width, height, frames }) {
  const seen = new Int32Array(width * height), queue = new Int32Array(width * height);
  let run = 0;
  for (const { pixels } of frames) {
    run++;
    let top = height, foot = 0;
    for (let i = 0; i < seen.length; i++) if (pixels[i * 4 + 3] > 127) { const y = i / width | 0; top = Math.min(top, y); foot = Math.max(foot, y); }
    const chest = top + (foot - top) * 0.55;   // below here a dark dash is a crease, unless it is by a white one (teeth)
    const black = i => pixels[i * 4 + 3] > 127 && Math.max(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]) < 56;
    for (let start = 0; start < seen.length; start++) {
      if (seen[start] === run || !black(start)) continue;
      let size = 1, outline = false, white = false, x0 = width, x1 = 0, y0 = height, y1 = 0;
      queue[0] = start; seen[start] = run;
      for (let at = 0; at < size; at++) {
        const x = queue[at] % width, y = queue[at] / width | 0;
        x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = y + dy, i = v * width + u;
          if (u < 0 || v < 0 || u >= width || v >= height || pixels[i * 4 + 3] < 128) { outline = true; continue; }
          if (Math.min(pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2]) > 236) white = true;
          if (seen[i] !== run && black(i)) { seen[i] = run; queue[size++] = i; }
        }
      }
      const wide = x1 - x0 + 1, tall = y1 - y0 + 1, full = size / (wide * tall);
      if (!outline && size <= 30 && ((white && full > 0.45) || (y0 < chest && (full > 0.7 || (tall <= 2 && wide <= 8))))) for (let at = 0; at < size; at++) pixels[queue[at] * 4 + 3] = KEPT;
    }
  }
}

const nameOf = url => String(url).split('/').pop().replace(/\.[a-z0-9]+$/i, '').toLowerCase();
export function hideOf(url) {
  const kind = Object.keys(COVERED_IN).find(k => COVERED_IN[k].split(' ').includes(nameOf(url)));
  return HIDES[kind || 'skin'];
}

const VERTEX = 'out vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';

const SMOOTH = /* glsl */`
  precision highp float;
  uniform sampler2D uPixels; uniform vec2 uSize;
  in vec2 vUv;
  layout(location = 0) out vec4 oColour;
  layout(location = 1) out vec4 oBody;       // the body's own colour, without its outlines (rgb times a)
  float ink(vec3 c) { return 1.0 - smoothstep(0.10, 0.26, max(c.r, max(c.g, c.b))); }
  float alike(vec3 a, vec3 b, float hue, float light) {
    vec3 d = a - b; float l = dot(d, vec3(0.333)); vec3 h = d - l;
    return exp(-dot(h, h) * hue - l * l * light);
  }
  void main() {
    vec2 p = vUv * uSize - 0.5, base = floor(p), f = p - base;
    vec3 c[16]; float w[16]; float solid = 0.0, all = 0.0;
    for (int i = 0; i < 16; i++) {
      vec2 o = vec2(float(i % 4), float(i / 4)) - 1.0, d = o - f;
      vec4 t = texture(uPixels, (base + o + 0.5) / uSize);
      float g = exp(-dot(d, d) * 1.15);
      c[i] = t.rgb; w[i] = g * step(0.5, t.a);
      solid += w[i]; all += g;
    }
    // The colour most of the neighbours agree on wins the spot: corners turn into curves.
    float best = -1.0; vec3 win = vec3(0.0);
    for (int i = 0; i < 16; i++) {
      if (w[i] <= 0.0) continue;
      float votes = 0.0;
      for (int j = 0; j < 16; j++) votes += w[j] * alike(c[i], c[j], 60.0, 60.0);
      votes *= 0.6 + w[i];
      if (votes > best) { best = votes; win = c[i]; }
    }
    // Then shades of that same colour blend, so bands of cartoon shading become soft light.
    vec3 sum = win * 0.001; float n = 0.001;
    for (int j = 0; j < 16; j++) {
      float k = w[j] * alike(win, c[j], 26.0, 7.0) * (1.0 - abs(ink(win) - ink(c[j])));
      sum += c[j] * k; n += k;
    }
    float here = step(0.45, solid / all), body = here * (1.0 - ink(win));
    oColour = vec4(sum / n, here);
    oBody = vec4(sum / n * body, body);
  }`;

const BLUR = /* glsl */`
  precision highp float;
  uniform sampler2D uMap; uniform vec2 uStep; in vec2 vUv; out vec4 oOut;
  void main() {
    vec4 c = texture(uMap, vUv) * 0.1964; float w[4] = float[4](0.1747, 0.1209, 0.0655, 0.0408);
    for (int i = 0; i < 4; i++) { vec2 o = uStep * float(i + 1); c += (texture(uMap, vUv + o) + texture(uMap, vUv - o)) * w[i]; }
    oOut = c;
  }`;

// The hide's own texture never changes, so it is drawn once.
const HIDE = /* glsl */`
  precision highp float;
  uniform vec2 uSize; uniform float uCell;
  in vec2 vUv; out vec4 oOut;                // rg: its slope, b: its height, a: broad blotches of shade
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
  // Fur: specks smeared along the way the coat lies, which drifts across the body.
  float fur(vec2 q) {
    float lie = 1.35 + (noise(q * 0.07) - 0.5) * 2.0, sum = 0.0;
    vec2 way = vec2(cos(lie), sin(lie));
    for (int i = -6; i <= 6; i++) { vec2 p = q + way * float(i) * 0.26; sum += noise(p * 4.6) * 0.7 + noise(p * 2.1 + 13.0) * 0.3; }
    return clamp((sum / 13.0 - 0.5) * 2.4 + 0.5, 0.0, 1.0);
  }
  float hide(vec2 q) {                       // q in the picture's own pixels
    if (uCell < 0.5) return fur(q);
    if (uCell < 1.5) {                       // scales: pebbles packed together, as on a lizard
      vec2 g = q * 0.62, i = floor(g), f = g - i; float near = 9.0;
      for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) { vec2 o = vec2(float(x), float(y)); near = min(near, distance(f, o + 0.2 + 0.6 * vec2(hash(i + o), hash(i + o + 31.7)))); }
      return clamp(1.05 - near * near * 1.5, 0.0, 1.0) * 0.75 + noise(q * 2.2) * 0.25;
    }
    if (uCell < 2.5) return noise(q * 0.55) * 0.5 + abs(noise(q * 1.2 + 4.0) - 0.5) * 0.7 + noise(q * 3.0) * 0.25;   // rock: chips and pits
    if (uCell < 3.5) { vec2 g = (q + (vec2(noise(q * 0.12), noise(q * 0.12 + 7.0)) - 0.5) * 8.0) * vec2(0.5, 0.34); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = fract(g) - vec2(0.5, 0.0); return clamp(1.0 - length(f * vec2(1.5, 0.8)), 0.0, 1.0) * 0.7 + noise(vec2(q.x * 5.0, q.y * 0.7)) * 0.3; }
    return noise(q * 1.7) * 0.55 + noise(q * 4.2) * 0.45;                                                                 // bare skin
  }
  void main() {
    vec2 q = vUv * uSize; float e = 0.16;
    vec2 slope = vec2(hide(q + vec2(e, 0)) - hide(q - vec2(e, 0)), hide(q + vec2(0, e)) - hide(q - vec2(0, e))) / (2.0 * e);
    oOut = vec4(slope * 0.25 + 0.5, hide(q), noise(q * 0.21 + 3.0));
  }`;

const RELIEF = /* glsl */`
  precision highp float;
  uniform sampler2D uPixels, uColour, uEdge, uNear, uFar, uHide; uniform vec2 uSize, uStep; uniform float uGrain;
  in vec2 vUv;
  layout(location = 0) out vec4 oColour;
  layout(location = 1) out vec4 oSurface;    // rg: surface direction, b: height, a: how much light reaches it
  float round_(float b, float edge) { float t = clamp((b - edge) / (1.0 - edge), 0.0, 1.0); return sqrt(t * (2.0 - t)); }
  float form(vec2 uv) {
    float limb = round_(texture(uNear, uv).a, 0.42), whole = round_(texture(uFar, uv).a, 0.36);
    return whole * 0.62 + limb * 0.38;
  }
  void main() {
    vec2 x = vec2(uStep.x, 0.0), y = vec2(0.0, uStep.y);
    vec4 hide = texture(uHide, vUv);
    vec2 slope = vec2(form(vUv + x) - form(vUv - x), form(vUv + y) - form(vUv - y)) / (2.0 * uStep * uSize);
    vec2 rough = (hide.rg - 0.5) * 4.0;
    vec3 n = normalize(vec3(-slope * 5.2 - rough * 0.34 * uGrain, 1.0));
    vec4 near = texture(uNear, vUv);
    float light = mix(0.5, 1.0, smoothstep(0.30, 0.95, near.a)) * (1.0 + (hide.b - 0.5) * 0.3 * uGrain) * (0.92 + 0.16 * hide.a);
    oSurface = vec4(n.xy * 0.5 + 0.5, form(vUv), clamp(light * 0.8, 0.0, 1.0));

    // Black cartoon outlines take the colour of the body beside them: the outer
    // one vanishes, creases between limbs stay as shade. Black next to white is
    // an eye or teeth, and a wide patch of black is really black: both stay.
    vec4 paint = texture(uColour, vUv);
    float edge = texture(uEdge, vUv).a, line = 1.0 - smoothstep(0.10, 0.30, max(paint.r, max(paint.g, paint.b)));
    vec3 body = near.rgb / max(near.a, 0.001);
    line *= smoothstep(0.03, 0.14, near.a) * (1.0 - smoothstep(0.72, 0.86, min(body.r, min(body.g, body.b))) * smoothstep(0.75, 0.95, edge));
    vec2 half_ = 0.4 / uSize;
    for (int i = 0; i < 4; i++) { float a = texture(uPixels, vUv + half_ * (vec2(float(i % 2), float(i / 2)) * 2.0 - 1.0)).a; if (a > 0.6 && a < 0.9) line = 0.0; }   // an eye
    float rim = 1.0 - smoothstep(0.70, 0.98, edge);
    if (paint.a < 0.5) paint.rgb = body;
    // Flat bands of light and dark paint of one colour melt into a gradient; two
    // different colours, like a belly against a flank, keep a clean border.
    float a0 = dot(paint.rgb, vec3(0.333)), b0 = dot(body, vec3(0.333));
    vec3 hueGap = paint.rgb / max(a0, 0.05) - body / max(b0, 0.05);
    paint.rgb = mix(paint.rgb, body, 0.8 * exp(-dot(hueGap, hueGap) * 5.0) * smoothstep(0.25, 0.5, near.a) * (1.0 - smoothstep(0.25, 0.5, abs(a0 - b0))) * (1.0 - line));
    oColour = vec4(mix(paint.rgb, body * mix(0.74, 0.92, rim), line), smoothstep(0.40, 0.56, edge));
  }`;

const stage = new THREE.Scene(), view = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
quad.frustumCulled = false;
stage.add(quad);

export class Relief {
  constructor(renderer, texture, width, height, hide) {
    this.renderer = renderer;
    const k = Math.min(8, Math.max(3, Math.round(560 / Math.max(width, height))));
    const target = (div, extra) => new THREE.WebGLRenderTarget(Math.ceil(width * k / div), Math.ceil(height * k / div), { depthBuffer: false, ...extra });
    this.big = target(1, { count: 2 });
    this.edge = [target(2), target(2)];
    const fine = { type: THREE.HalfFloatType };   // heights in 256 steps would show as contour lines
    this.near = [target(2, fine), target(2, fine)];
    this.far = [target(4, fine), target(4, fine)];
    this.skin = target(1, fine);
    this.out = target(1, { count: 2 });
    this.out.textures.forEach(t => { t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter; });
    const size = new THREE.Vector2(width, height);
    const pass = (fragmentShader, uniforms) => new THREE.ShaderMaterial({ glslVersion: THREE.GLSL3, vertexShader: VERTEX, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false });
    this.smooth = pass(SMOOTH, { uPixels: { value: texture }, uSize: { value: size } });
    this.blur = pass(BLUR, { uMap: { value: null }, uStep: { value: new THREE.Vector2() } });
    // In the picture's own pixels: how far the blur steps to smooth the outline,
    // to round off a limb, and to round off the whole body.
    this.reach = [0.5, 0.42 + Math.max(width, height) * 0.006, Math.max(width, height) * 0.042].map(r => new THREE.Vector2(r / width, r / height));
    this.relief = pass(RELIEF, {
      uPixels: { value: texture }, uColour: { value: this.big.textures[0] }, uEdge: { value: this.edge[0].texture }, uNear: { value: this.near[0].texture }, uFar: { value: this.far[0].texture }, uSize: { value: size },
      uStep: { value: new THREE.Vector2(0.45 / width, 0.45 / height) }, uHide: { value: this.skin.texture }, uGrain: { value: hide.grain },
    });
    const once = pass(HIDE, { uSize: { value: size }, uCell: { value: hide.cell } });
    this.draw(once, this.skin);
    once.dispose();
    renderer.setRenderTarget(null);
  }

  get colour() { return this.out.textures[0]; }
  get surface() { return this.out.textures[1]; }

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

  // The picture has a new frame: redraw it.
  update() {
    this.draw(this.smooth, this.big);
    this.soften(this.edge, this.big.textures[0], this.reach[0]);
    this.soften(this.near, this.big.textures[1], this.reach[1]);
    this.soften(this.far, this.big.textures[0], this.reach[2]);
    this.draw(this.relief, this.out);
    this.renderer.setRenderTarget(null);
  }

  dispose() {
    [this.big, this.skin, this.out, ...this.edge, ...this.near, ...this.far].forEach(t => t.dispose());
    [this.smooth, this.blur, this.relief].forEach(m => m.dispose());
  }
}
