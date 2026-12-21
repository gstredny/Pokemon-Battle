// Things that drift through a place's air: snow, blowing sand, dust, mist. All
// of it moves in the graphics chip (each speck's path is worked out from its
// start point and the clock), so a thousand flakes cost one draw and no script.
import * as THREE from '../vendor/three.min.js';

const DRIFT = /* glsl */`
  uniform float uTime, uSize, uScale;
  uniform vec3 uBox, uCentre, uWind;
  attribute vec4 aSeed;
  varying float vFade;
  void main() {
    vec3 p = position + uWind * uTime * (0.6 + aSeed.w * 0.8);
    p.x += sin(uTime * (0.4 + aSeed.x) + aSeed.y * 6.28) * 0.35;
    p.z += cos(uTime * (0.3 + aSeed.y) + aSeed.z * 6.28) * 0.35;
    p = mod(p, uBox) - uBox * vec3(0.5, 0.0, 0.5) + uCentre;
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = clamp(uSize * (0.5 + aSeed.z) * uScale * projectionMatrix[1][1] / -mv.z, 1.0, 64.0);
    // Fade out right in front of the lens, and at the top and bottom of the box.
    vFade = smoothstep(0.6, 2.5, -mv.z) * smoothstep(0.0, 0.08, p.y / uBox.y) * smoothstep(1.0, 0.85, p.y / uBox.y);
  }`;
const SPECK = /* glsl */`
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vFade;
  void main() {
    float d = length(gl_PointCoord - 0.5) * 2.0;
    gl_FragColor = vec4(uColor, uOpacity * vFade * smoothstep(1.0, 0.25, d));
    #include <colorspace_fragment>
  }`;

// `count` specks inside a box that wraps round, blown by `wind` (metres a second).
export function drift(scene, { count = 600, box = [30, 11, 26], centre = [0, 0, -4], wind = [0.3, -0.9, 0.1], size = 0.09, color = '#ffffff', opacity = 0.85, glow = false } = {}) {
  const geo = new THREE.BufferGeometry();
  const pos = new Float32Array(count * 3), seed = new Float32Array(count * 4);
  for (let i = 0; i < count; i++) {
    for (let k = 0; k < 3; k++) pos[i * 3 + k] = Math.random() * box[k];
    for (let k = 0; k < 4; k++) seed[i * 4 + k] = Math.random();
  }
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
  const uniforms = {
    uTime: { value: 0 }, uSize: { value: size }, uScale: { value: 400 }, uOpacity: { value: opacity },
    uBox: { value: new THREE.Vector3(...box) }, uCentre: { value: new THREE.Vector3(...centre) }, uWind: { value: new THREE.Vector3(...wind) },
    uColor: { value: new THREE.Color(color) },
  };
  const mat = new THREE.ShaderMaterial({ uniforms, vertexShader: DRIFT, fragmentShader: SPECK, transparent: true, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending });
  const points = new THREE.Points(geo, mat);
  points.frustumCulled = false;
  points.onBeforeRender = renderer => { uniforms.uScale.value = renderer.domElement.height / 2; };
  scene.add(points);
  return (dt, t) => { uniforms.uTime.value = t; };
}

let puff;
export function softDot() {
  if (puff) return puff;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d');
  const grad = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.4, 'rgba(255,255,255,0.45)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, 64, 64);
  puff = new THREE.CanvasTexture(c);
  puff.addEventListener('dispose', () => { puff = null; });   // the battlefield frees every texture when it closes
  return puff;
}

// Low banks of mist creeping over the ground: a few big soft pictures lying near it.
export function mist(scene, { count = 14, color = '#9fb4d8', opacity = 0.2, spread = 15, low = 0.35, clear = 5.5 } = {}) {
  const banks = Array.from({ length: count }, (_, i) => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color, transparent: true, depthWrite: false, opacity: 0 }));
    const a = Math.PI * (0.35 + 1.3 * (i + 0.5) / count), r = clear + Math.random() * (spread - clear);
    s.userData = { x: Math.sin(a) * r, z: Math.cos(a) * r - 2, w: 6 + Math.random() * 6, k: Math.random() * 6.28 };
    scene.add(s);
    return s;
  });
  return (dt, t) => banks.forEach(s => {
    const u = s.userData;
    s.position.set(u.x + Math.sin(t * 0.07 + u.k) * 2.4, low, u.z + Math.cos(t * 0.05 + u.k) * 1.2);
    s.scale.set(u.w, 1.5 + Math.sin(t * 0.2 + u.k) * 0.25, 1);
    s.material.opacity = opacity * (0.7 + 0.3 * Math.sin(t * 0.25 + u.k * 2));
  });
}
