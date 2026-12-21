// Every spark, flame, droplet, leaf and puff of smoke in a battle. The graphics
// chip works out each one's path from where, when and how fast it started, so
// hundreds at once cost two draws and almost no script time. Two pools share one
// sheet of little pictures: `add` for things that glow, `mix` for things that
// cover what is behind them (smoke, dust, leaves).
import * as THREE from './vendor/three.min.js';

export const GLOW_LAYER = 1;   // what glow.js blurs into a halo

const CELLS = ['dot', 'star', 'leaf', 'feather', 'smoke', 'spark', 'drop', 'flake', 'flame'];
const CELL_PX = 128;

// Smoke and fire: churned noise inside a round edge. Fire is torn into tongues.
function billow(g, s, torn) {
  const pic = g.createImageData(s, s);
  const hash = (x, y) => { const n = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return n - Math.floor(n); };
  const noise = (x, y) => {
    const i = Math.floor(x), j = Math.floor(y), u = x - i, v = y - j, a = u * u * (3 - 2 * u), b = v * v * (3 - 2 * v);
    return (hash(i, j) * (1 - a) + hash(i + 1, j) * a) * (1 - b) + (hash(i, j + 1) * (1 - a) + hash(i + 1, j + 1) * a) * b;
  };
  const churn = (x, y) => noise(x, y) * 0.5 + noise(x * 2.1 + 5, y * 2.1) * 0.27 + noise(x * 4.3, y * 4.3 + 9) * 0.15 + noise(x * 8.7, y * 8.7) * 0.08;
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const u = x / s * 2 - 1, v = y / s * 2 - 1, warp = churn(x / s * 3 + 20, y / s * 3) - 0.5;
    const n = torn ? 1 - Math.abs(churn(x / s * 3.4 + warp * 2.2, y / s * 2.4 + warp) - 0.5) * 3.2 : churn(x / s * 4 + warp * 1.5, y / s * 4);
    const edge = 1 - Math.hypot(u + warp * 0.7, v + warp * 0.5) * 1.12, a = Math.max(0, Math.min(1, edge * (torn ? 0.95 : 1.05) + (n - 0.5) * 0.8)) * Math.max(0, Math.min(1, (1 - Math.hypot(u, v)) * 5));
    pic.data.set([255, 255, 255, a * 255], (y * s + x) * 4);
  }
  g.putImageData(pic, g.getTransform().e, 0);
}

function draw(name, g, s) {
  const mid = s / 2;
  const soft = stops => { const r = g.createRadialGradient(mid, mid, 0, mid, mid, mid); stops.forEach(([k, a]) => r.addColorStop(k, `rgba(255,255,255,${a})`)); return r; };
  g.fillStyle = g.strokeStyle = '#fff';
  if (name === 'dot') { g.fillStyle = soft([[0, 1], [0.3, 0.75], [1, 0]]); g.fillRect(0, 0, s, s); }
  if (name === 'star') {
    g.beginPath();
    for (let i = 0; i < 10; i++) { const r = i % 2 ? s * 0.17 : s * 0.46, a = -Math.PI / 2 + i * Math.PI / 5; g.lineTo(mid + Math.cos(a) * r, mid + Math.sin(a) * r); }
    g.fill();
  }
  if (name === 'leaf') {
    g.beginPath(); g.moveTo(mid, s * 0.05); g.quadraticCurveTo(s * 0.95, mid, mid, s * 0.95); g.quadraticCurveTo(s * 0.05, mid, mid, s * 0.05); g.fill();
    g.strokeStyle = 'rgba(0,0,0,0.35)'; g.lineWidth = 4; g.beginPath(); g.moveTo(mid, s * 0.1); g.lineTo(mid, s * 0.9); g.stroke();
  }
  if (name === 'feather') { g.beginPath(); g.ellipse(mid, mid, s * 0.13, s * 0.45, 0, 0, 7); g.fill(); }
  if (name === 'smoke' || name === 'flame') { billow(g, s, name === 'flame'); return; }
  if (name === 'spark') {   // a bright core with four thin rays
    g.fillStyle = soft([[0, 1], [0.12, 0.8], [0.4, 0.1], [1, 0]]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#fff';
    [[1, 0], [0, 1]].forEach(([x, y]) => { g.beginPath(); g.moveTo(mid - x * s * 0.48, mid - y * s * 0.48); g.lineTo(mid + y * s * 0.03, mid + x * s * 0.03); g.lineTo(mid + x * s * 0.48, mid + y * s * 0.48); g.lineTo(mid - y * s * 0.03, mid - x * s * 0.03); g.fill(); });
  }
  if (name === 'drop') {
    // A streak of water, as the eye sees a drop go by; it is turned the way it flies.
    g.save(); g.translate(mid, mid); g.scale(0.3, 1); g.translate(-mid, -mid);
    g.fillStyle = soft([[0, 1], [0.35, 0.85], [0.7, 0.3], [1, 0]]); g.fillRect(0, 0, s, s); g.restore();
  }
  if (name === 'flake') {
    g.lineWidth = 5; g.lineCap = 'round';
    for (let i = 0; i < 6; i++) {
      g.save(); g.translate(mid, mid); g.rotate(i * Math.PI / 3); g.beginPath(); g.moveTo(0, 0); g.lineTo(0, -s * 0.44);
      g.moveTo(0, -s * 0.26); g.lineTo(s * 0.1, -s * 0.36); g.moveTo(0, -s * 0.26); g.lineTo(-s * 0.1, -s * 0.36); g.stroke(); g.restore();
    }
  }
}

function sheet() {
  const c = document.createElement('canvas');
  c.width = CELL_PX * CELLS.length; c.height = CELL_PX;
  const g = c.getContext('2d');
  CELLS.forEach((name, i) => { g.save(); g.beginPath(); g.rect(i * CELL_PX, 0, CELL_PX, CELL_PX); g.clip(); g.translate(i * CELL_PX, 0); draw(name, g, CELL_PX); g.restore(); });
  return new THREE.CanvasTexture(c);
}

const VERTEX = /* glsl */`
  #define DROP ${CELLS.indexOf('drop')}.0
  uniform float uTime, uScale;
  attribute vec3 aVel, aFrom, aTo;
  attribute vec4 aLife;    // born, life, gravity, drag
  attribute vec4 aLook;    // size at the start, size at the end, turn, spin
  attribute vec2 aCell;    // picture, strength
  varying vec4 vTint;
  varying vec3 vTurn;      // cos, sin, picture
  varying float vWorn;     // how far along its life it is, 0 to 1
  void main() {
    float age = uTime - aLife.x, k = age / aLife.y;
    if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vTint = vec4(0.0); vTurn = vec3(0.0); vWorn = 1.0; return; }
    float d = max(aLife.w, 0.001);
    vec3 p = position + aVel * (1.0 - exp(-d * age)) / d;
    p.y = max(p.y - 0.5 * aLife.z * age * age, 0.04);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(mix(aLook.x, aLook.y, k) * uScale * projectionMatrix[1][1] / -mv.z, 380.0);
    float a = aLook.z + aLook.w * age;
    if (aCell.x == DROP) {   // drops point the way they are going on the screen
      vec3 v = aVel * exp(-d * age) - vec3(0.0, aLife.z * age, 0.0);
      vec4 ahead = projectionMatrix * viewMatrix * vec4(p + v * 0.02, 1.0);
      vec2 way = ahead.xy / ahead.w - gl_Position.xy / gl_Position.w;
      way.x *= projectionMatrix[1][1] / projectionMatrix[0][0];
      a = length(way) > 0.0004 ? atan(way.x, way.y) : 0.0;
    }
    vWorn = k;
    vTurn = vec3(cos(a), sin(a), aCell.x);
    vTint = vec4(mix(aFrom, aTo, k), aCell.y * smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.45, 1.0, k)));
  }`;
const FRAGMENT = /* glsl */`
  uniform sampler2D uSheet;
  uniform float uGlows;
  varying vec4 vTint;
  varying vec3 vTurn;
  varying float vWorn;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x);
    if (max(abs(q.x), abs(q.y)) > 0.49) discard;
    float a = texture2D(uSheet, vec2((vTurn.z + q.x + 0.5) / ${CELLS.length}.0, 0.5 - q.y)).a;
    bool cloud = vTurn.z == ${CELLS.indexOf('smoke')}.0 || vTurn.z == ${CELLS.indexOf('flame')}.0;
    if (cloud) a = smoothstep(vWorn * 0.6, vWorn * 0.6 + 0.75, a);   // it tears apart as it cools, rather than just fading
    a *= vTint.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint.rgb, a);
    #include <colorspace_fragment>
    // What glows adds light but also covers a little, so a hundred flames in one
    // spot stay the colour of flame and never pile up into plain white.
    if (uGlows > 0.5) gl_FragColor = vec4(gl_FragColor.rgb * a, a * 0.72);
  }`;

const FIELDS = { position: 3, aVel: 3, aFrom: 3, aTo: 3, aLife: 4, aLook: 4, aCell: 2 };
const tmp = new THREE.Color();

class Pool {
  constructor(scene, map, clock, max, glows) {
    this.max = max;
    this.next = 0;
    this.clock = clock;
    this.busyUntil = 0;
    const geo = new THREE.BufferGeometry();
    this.at = {};
    for (const [name, size] of Object.entries(FIELDS)) {
      const a = new THREE.BufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
      geo.setAttribute(name, a);
      this.at[name] = a;
    }
    this.at.aLife.array.fill(-1);
    this.uniforms = { uTime: { value: 0 }, uScale: { value: 400 }, uSheet: { value: map }, uGlows: { value: glows ? 1 : 0 } };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      ...(glows ? { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } : { blending: THREE.NormalBlending }),
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = glows ? 6 : 5;
    if (glows) this.points.layers.enable(GLOW_LAYER);
    scene.add(this.points);
  }

  emit(p, v, { color = '#fff', end = color, size = 0.3, grow = 0.4, life = 0.6, gravity = 0, drag = 0, cell = 'dot', turn = Math.random() * 6.28, spin = 0, strength = 1, delay = 0 }) {
    const i = this.next, { position, aVel, aFrom, aTo, aLife, aLook, aCell } = this.at;
    this.next = (i + 1) % this.max;
    position.setXYZ(i, p.x, p.y, p.z);
    aVel.setXYZ(i, v.x, v.y, v.z);
    tmp.set(color); aFrom.setXYZ(i, tmp.r, tmp.g, tmp.b);
    tmp.set(end); aTo.setXYZ(i, tmp.r, tmp.g, tmp.b);
    aLife.setXYZW(i, this.clock.t + delay, life, gravity, drag);
    aLook.setXYZW(i, size, size * grow, turn, spin);
    aCell.setXY(i, Math.max(0, CELLS.indexOf(cell)), strength);
    this.dirty = true;
    this.busyUntil = Math.max(this.busyUntil, this.clock.t + delay + life);
  }

  update(scale) {
    this.uniforms.uTime.value = this.clock.t;
    this.uniforms.uScale.value = scale;
    this.points.visible = this.busyUntil > this.clock.t;
    if (this.dirty) { Object.values(this.at).forEach(a => { a.needsUpdate = true; }); this.dirty = false; }
  }
}

export class Particles {
  constructor(scene) {
    this.t = 0;
    const map = sheet();
    this.add = new Pool(scene, map, this, 1100, true);
    this.mix = new Pool(scene, map, this, 600, false);
  }
  get glowing() { return this.add.points.visible; }
  update(dt, pixelHeight) {
    this.t += dt;
    this.add.update(pixelHeight / 2);
    this.mix.update(pixelHeight / 2);
  }
}
