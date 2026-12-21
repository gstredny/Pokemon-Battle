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

const RELIEF = /* glsl */`
  precision highp float;
  uniform sampler2D uColour, uEdge, uNear, uFar; uniform vec2 uSize, uStep; uniform float uCell, uGrain;
  in vec2 vUv;
  layout(location = 0) out vec4 oColour;
  layout(location = 1) out vec4 oSurface;    // rg: surface direction, b: height, a: how much light reaches it
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + 1.0), f.x), f.y); }
  float round_(float b, float edge) { float t = clamp((b - edge) / (1.0 - edge), 0.0, 1.0); return sqrt(t * (2.0 - t)); }
  float form(vec2 uv) {
    float limb = round_(texture(uNear, uv).a, 0.42), whole = round_(texture(uFar, uv).a, 0.36);
    return whole * 0.62 + limb * 0.38;
  }
  float hide(vec2 q) {                       // q in the picture's own pixels
    if (uCell < 0.5) {                       // fur: short strands lying downward, parting here and there
      float lie = (noise(q * 0.16) - 0.5) * 2.6;
      vec2 s = vec2(q.x * cos(lie) + q.y * sin(lie), q.y * cos(lie) - q.x * sin(lie));
      return noise(vec2(s.x * 3.4, s.y * 0.75)) * 0.65 + noise(vec2(s.x * 7.0, s.y * 1.3) + 9.0) * 0.35;
    }
    if (uCell < 1.5) {                       // scales: overlapping rounded rows
      vec2 g = (q + (vec2(noise(q * 0.13), noise(q * 0.13 + 7.0)) - 0.5) * 9.0) * vec2(0.5, 0.66); g.x += 0.5 * mod(floor(g.y), 2.0);
      vec2 f = fract(g) - vec2(0.5, 0.15);
      return clamp(1.15 - length(f * vec2(1.1, 0.95)) * 1.25, 0.0, 1.0) * 0.6 + noise(q * 1.6) * 0.4;
    }
    if (uCell < 2.5) return noise(q * 0.55) * 0.5 + abs(noise(q * 1.2 + 4.0) - 0.5) * 0.7 + noise(q * 3.0) * 0.25;   // rock: chips and pits
    if (uCell < 3.5) { vec2 g = (q + (vec2(noise(q * 0.12), noise(q * 0.12 + 7.0)) - 0.5) * 8.0) * vec2(0.5, 0.34); g.x += 0.5 * mod(floor(g.y), 2.0); vec2 f = fract(g) - vec2(0.5, 0.0); return clamp(1.0 - length(f * vec2(1.5, 0.8)), 0.0, 1.0) * 0.7 + noise(vec2(q.x * 5.0, q.y * 0.7)) * 0.3; }
    return noise(q * 1.7) * 0.55 + noise(q * 4.2) * 0.45;                                                                 // bare skin
  }
  void main() {
    vec2 x = vec2(uStep.x, 0.0), y = vec2(0.0, uStep.y), q = vUv * uSize;
    vec2 slope = vec2(form(vUv + x) - form(vUv - x), form(vUv + y) - form(vUv - y)) / (2.0 * uStep * uSize);
    float e = 0.16;
    vec2 rough = vec2(hide(q + vec2(e, 0)) - hide(q - vec2(e, 0)), hide(q + vec2(0, e)) - hide(q - vec2(0, e))) / (2.0 * e);
    vec3 n = normalize(vec3(-slope * 5.2 - rough * 0.34 * uGrain, 1.0));
    vec4 near = texture(uNear, vUv);
    float light = mix(0.5, 1.0, smoothstep(0.30, 0.95, near.a)) * (1.0 + (hide(q) - 0.5) * 0.3 * uGrain) * (0.92 + 0.16 * noise(q * 0.21 + 3.0));
    oSurface = vec4(n.xy * 0.5 + 0.5, form(vUv), clamp(light * 0.8, 0.0, 1.0));

    // Black cartoon outlines take the colour of the body beside them: the outer
    // one vanishes, creases between limbs stay as shade. Black next to white is
    // an eye or teeth, and a wide patch of black is really black: both stay.
    vec4 paint = texture(uColour, vUv);
    float edge = texture(uEdge, vUv).a, line = 1.0 - smoothstep(0.10, 0.30, max(paint.r, max(paint.g, paint.b)));
    vec3 body = near.rgb / max(near.a, 0.001);
    line *= smoothstep(0.03, 0.14, near.a) * (1.0 - smoothstep(0.72, 0.86, min(body.r, min(body.g, body.b))) * smoothstep(0.75, 0.95, edge));
    float rim = 1.0 - smoothstep(0.70, 0.98, edge);
    if (paint.a < 0.5) paint.rgb = body;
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
      uColour: { value: this.big.textures[0] }, uEdge: { value: this.edge[0].texture }, uNear: { value: this.near[0].texture }, uFar: { value: this.far[0].texture }, uSize: { value: size },
      uStep: { value: new THREE.Vector2(0.45 / width, 0.45 / height) }, uCell: { value: hide.cell }, uGrain: { value: hide.grain },
    });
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
    [this.big, this.out, ...this.edge, ...this.near, ...this.far].forEach(t => t.dispose());
    [this.smooth, this.blur, this.relief].forEach(m => m.dispose());
  }
}
