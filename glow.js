// The halo round everything that shines in a battle: attacks are drawn a second
// time, small and on their own, blurred, and added over the finished picture.
// Skipped whenever nothing is shining, so a waiting battlefield costs nothing.
import * as THREE from './vendor/three.min.js';
import { GLOW_LAYER } from './particles.js';

const FULL = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }';
const BLUR = /* glsl */`
  uniform sampler2D uMap; uniform vec2 uStep; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(uMap, vUv).rgb * 0.2270;
    c += (texture2D(uMap, vUv + uStep * 1.3846).rgb + texture2D(uMap, vUv - uStep * 1.3846).rgb) * 0.3162;
    c += (texture2D(uMap, vUv + uStep * 3.2308).rgb + texture2D(uMap, vUv - uStep * 3.2308).rgb) * 0.0703;
    gl_FragColor = vec4(c, 1.0);
  }`;
const LAY = /* glsl */`
  uniform sampler2D uNear, uFar; uniform float uStrength; varying vec2 vUv;
  void main() {
    vec3 c = (texture2D(uNear, vUv).rgb * 0.32 + texture2D(uFar, vUv).rgb * 0.42) * uStrength;
    gl_FragColor = vec4(1.0 - exp(-c), 1.0);   // rolls off, so a big flash never becomes a flat white block
  }`;

export class Glow {
  constructor(renderer) {
    this.renderer = renderer;
    this.enabled = true;
    const target = () => new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, depthBuffer: false });
    this.near = [target(), target()];
    this.far = [target(), target()];
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2));
    this.quad.frustumCulled = false;
    this.stage = new THREE.Scene();
    this.stage.add(this.quad);
    const pass = (fragmentShader, uniforms, extra = {}) => new THREE.ShaderMaterial({ vertexShader: FULL, fragmentShader, uniforms, depthTest: false, depthWrite: false, toneMapped: false, ...extra });
    this.blur = pass(BLUR, { uMap: { value: null }, uStep: { value: new THREE.Vector2() } });
    this.lay = pass(LAY, { uNear: { value: null }, uFar: { value: null }, uStrength: { value: 1 } }, { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcColorFactor, transparent: true });
  }

  resize(w, h) {
    this.near.forEach(t => t.setSize(Math.max(1, w >> 2), Math.max(1, h >> 2)));
    this.far.forEach(t => t.setSize(Math.max(1, w >> 4), Math.max(1, h >> 4)));
  }

  draw(material, target) {
    this.quad.material = material;
    this.renderer.setRenderTarget(target);
    this.renderer.render(this.stage, this.camera);
  }

  smooth([a, b], from = a) {
    const { uMap, uStep } = this.blur.uniforms;
    uMap.value = from.texture; uStep.value.set(1 / a.width, 0); this.draw(this.blur, b);
    uMap.value = b.texture; uStep.value.set(0, 1 / a.height); this.draw(this.blur, a);
  }

  // After the scene itself has been drawn to the screen.
  render(scene, camera, strength = 1) {
    if (!this.enabled) return;
    const r = this.renderer, layers = camera.layers.mask, back = scene.background, shadows = r.shadowMap.autoUpdate;
    scene.background = null;
    r.shadowMap.autoUpdate = false;        // the shadows were just drawn for the scene itself
    camera.layers.set(GLOW_LAYER);
    r.setRenderTarget(this.near[0]);
    r.setClearColor(0x000000, 1);
    r.clear();
    r.render(scene, camera);
    camera.layers.mask = layers;
    scene.background = back;
    r.shadowMap.autoUpdate = shadows;
    this.smooth(this.near);
    this.smooth(this.far, this.near[0]);
    this.lay.uniforms.uNear.value = this.near[0].texture;
    this.lay.uniforms.uFar.value = this.far[0].texture;
    this.lay.uniforms.uStrength.value = strength;
    const auto = r.autoClear;
    r.autoClear = false;
    this.draw(this.lay, null);
    r.autoClear = auto;
  }

  dispose() {
    [...this.near, ...this.far].forEach(t => t.dispose());
    this.blur.dispose(); this.lay.dispose(); this.quad.geometry.dispose();
  }
}
