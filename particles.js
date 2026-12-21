// Every spark, flame, droplet, leaf and puff of smoke in a battle. The graphics
// chip works out each one's path from where, when and how fast it started, so
// hundreds at once cost two draws and almost no script time. Two pools share one
// sheet of little pictures: `add` for things that glow, `mix` for things that
// cover what is behind them (smoke, dust, leaves).
import * as THREE from './vendor/three.min.js';

export const GLOW_LAYER = 1;   // what glow.js blurs into a halo

const CELLS = ['dot', 'star', 'leaf', 'feather', 'smoke', 'spark', 'drop', 'flake'];
const CELL_PX = 128;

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
  if (name === 'smoke') {   // a lumpy cloud: many soft blobs, kept inside the cell
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4, d = (i % 7) / 7 * s * 0.26, r = s * (0.12 + (i % 5) * 0.025), x = mid + Math.cos(a) * d, y = mid + Math.sin(a) * d;
      const p = g.createRadialGradient(x, y, 0, x, y, r); p.addColorStop(0, 'rgba(255,255,255,0.3)'); p.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = p; g.fillRect(0, 0, s, s);
    }
  }
  if (name === 'spark') {   // a bright core with four thin rays
    g.fillStyle = soft([[0, 1], [0.12, 0.8], [0.4, 0.1], [1, 0]]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#fff';
    [[1, 0], [0, 1]].forEach(([x, y]) => { g.beginPath(); g.moveTo(mid - x * s * 0.48, mid - y * s * 0.48); g.lineTo(mid + y * s * 0.03, mid + x * s * 0.03); g.lineTo(mid + x * s * 0.48, mid + y * s * 0.48); g.lineTo(mid - y * s * 0.03, mid - x * s * 0.03); g.fill(); });
  }
  if (name === 'drop') {
    g.fillStyle = soft([[0, 0.55], [0.6, 0.75], [0.72, 1], [0.86, 0.1], [1, 0]]); g.fillRect(0, 0, s, s);
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(s * 0.38, s * 0.36, s * 0.08, s * 0.05, -0.7, 0, 7); g.fill();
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
  uniform float uTime, uScale;
  attribute vec3 aVel, aFrom, aTo;
  attribute vec4 aLife;    // born, life, gravity, drag
  attribute vec4 aLook;    // size at the start, size at the end, turn, spin
  attribute vec2 aCell;    // picture, strength
  varying vec4 vTint;
  varying vec3 vTurn;      // cos, sin, picture
  void main() {
    float age = uTime - aLife.x, k = age / aLife.y;
    if (k < 0.0 || k >= 1.0) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 0.0; vTint = vec4(0.0); vTurn = vec3(0.0); return; }
    float d = max(aLife.w, 0.001);
    vec3 p = position + aVel * (1.0 - exp(-d * age)) / d;
    p.y = max(p.y - 0.5 * aLife.z * age * age, 0.04);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    gl_PointSize = min(mix(aLook.x, aLook.y, k) * uScale * projectionMatrix[1][1] / -mv.z, 380.0);
    float a = aLook.z + aLook.w * age;
    vTurn = vec3(cos(a), sin(a), aCell.x);
    vTint = vec4(mix(aFrom, aTo, k), aCell.y * smoothstep(0.0, 0.06, k) * (1.0 - smoothstep(0.45, 1.0, k)));
  }`;
const FRAGMENT = /* glsl */`
  uniform sampler2D uSheet;
  varying vec4 vTint;
  varying vec3 vTurn;
  void main() {
    vec2 q = gl_PointCoord - 0.5;
    q = vec2(q.x * vTurn.x - q.y * vTurn.y, q.x * vTurn.y + q.y * vTurn.x);
    if (max(abs(q.x), abs(q.y)) > 0.49) discard;
    float a = texture2D(uSheet, vec2((vTurn.z + q.x + 0.5) / ${CELLS.length}.0, 0.5 - q.y)).a * vTint.a;
    if (a < 0.004) discard;
    gl_FragColor = vec4(vTint.rgb, a);
    #include <colorspace_fragment>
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
    this.uniforms = { uTime: { value: 0 }, uScale: { value: 400 }, uSheet: { value: map } };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({
      uniforms: this.uniforms, vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, depthWrite: false,
      blending: glows ? THREE.AdditiveBlending : THREE.NormalBlending,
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
