// Building blocks for the move effects in move-effects.js: sprays, streams,
// beams, lightning, marks on the ground, flying rubble. Particles come from
// particles.js; everything else here removes itself and frees its memory when
// it is done. `fx` is the toolkit battle3d.js hands over: scene, camera,
// timeline, effects (run every frame until they return false), particles.
import * as THREE from './vendor/three.min.js';
import { GLOW_LAYER } from './particles.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (a, b) => a + Math.random() * (b - a);

const textures = {};
function canvasTexture(key, size, draw) {
  if (!textures[key]) {
    const c = document.createElement('canvas');
    c.width = c.height = size;
    draw(c.getContext('2d'), size);
    textures[key] = new THREE.CanvasTexture(c);
    textures[key].colorSpace = THREE.SRGBColorSpace;
  }
  return textures[key];
}

const dot = () => canvasTexture('dot', 64, (g, s) => {
  const grad = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2);
  grad.addColorStop(0, 'rgba(255,255,255,1)');
  grad.addColorStop(0.35, 'rgba(255,255,255,0.8)');
  grad.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grad;
  g.fillRect(0, 0, s, s);
});

const star = () => canvasTexture('star', 64, (g, s) => {
  g.fillStyle = '#fff';
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? s * 0.18 : s * 0.48, a = -Math.PI / 2 + i * Math.PI / 5;
    g.lineTo(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r);
  }
  g.fill();
});

const glowing = obj => { obj.traverse(o => o.layers.enable(GLOW_LAYER)); return obj; };

// A glowing sprite that always faces the camera.
export function glowSprite(color, size, shape = 'dot') {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: shape === 'star' ? star() : dot(), color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.set(size, size, 1);
  return glowing(s);
}

// Remove an object and free what it owns (sprites share one geometry, so theirs stays).
export function discard(obj) {
  obj.parent?.remove(obj);
  obj.traverse(o => {
    if (!o.isSprite && !o.geometry?.userData.shared) o.geometry?.dispose();
    if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose());
  });
}

// Where something flying from `from` to `to` is at k (0..1), rising `arc` metres at the middle.
export function along(from, to, k, arc, out = V()) {
  out.lerpVectors(from, to, k);
  out.y += Math.sin(k * Math.PI) * arc;
  return out;
}

// Fly an object from `from` to `to` over `duration` seconds; `each(k, obj)` runs every frame.
export function fly(fx, obj, from, to, { duration = 0.45, arc = 0.6, ease = t => t, each } = {}) {
  fx.scene.add(obj);
  return fx.timeline.tween(duration, k => {
    along(from, to, k, arc, obj.position);
    each?.(k, obj);
  }, ease);
}

// Short-lived specks left behind something moving: `at()` gives the spot each frame.
export function trail(fx, at, { every = 0.012, spread = 0.1, rise = 0.4, pool = 'add', ...look } = {}) {
  let wait = 0, alive = true;
  fx.effects.push(dt => {
    for (wait -= dt; alive && wait <= 0; wait += every) {
      const p = at();
      fx.particles[pool].emit(V(p.x + rand(-spread, spread), p.y + rand(-spread, spread), p.z + rand(-spread, spread)), V(0, rise, 0), { life: 0.4, size: 0.35, ...look });
    }
    return alive;
  });
  return () => { alive = false; };
}

// A spray bursting from a point. `up` 0 sprays every way, 1 only upward.
export function burst(fx, at, { count = 24, speed = 3, up = 0.3, pool = 'add', spin = 0, life = 0.6, drag = 1.5, ...look } = {}) {
  const v = V();
  for (let i = 0; i < count; i++) {
    v.randomDirection();
    v.y = Math.abs(v.y) * up + v.y * (1 - up) + up * 0.4;
    v.multiplyScalar(speed * rand(0.35, 1.15));
    fx.particles[pool].emit(at, v, { life: life * rand(0.6, 1.1), drag, spin: spin * rand(-1, 1), ...look });
  }
}

// Specks pouring from `from` to `to` for `duration` seconds, as fire, water or sand does.
// They fan out by `spread` metres by the time they land.
export function stream(fx, from, to, { duration = 0.5, travel = 0.32, rate = 150, spread = 0.35, arc = 0, pool = 'add', ...look } = {}) {
  let due = 0;
  const v = V(), g = arc * 8 / (travel * travel);   // an arc that starts and ends on the line
  const pour = fx.timeline.tween(duration, () => {});
  let left = duration;
  fx.effects.push(dt => {
    left -= dt;
    for (due += Math.min(dt, 0.05) * rate; due >= 1; due--) {
      const t = travel * rand(0.9, 1.15);
      v.set(to.x + rand(-spread, spread), to.y + rand(-spread, spread), to.z + rand(-spread, spread)).sub(from).divideScalar(t);
      v.y += 0.5 * g * t;
      fx.particles[pool].emit(from, v, { life: t * 1.15, gravity: g, ...look });
    }
    return left > 0;
  });
  return pour;
}

// Light gathering into a point before an attack leaves it.
export function charge(fx, at, color, { time = 0.28, radius = 1.1, count = 22, cell = 'dot' } = {}) {
  const from = V(), v = V();
  for (let i = 0; i < count; i++) {
    from.randomDirection().multiplyScalar(radius * rand(0.7, 1.2));
    v.copy(from).multiplyScalar(-1 / time);
    fx.particles.add.emit(from.add(at), v, { color, size: 0.12, grow: 2.2, life: time * rand(0.75, 1), delay: rand(0, time * 0.35), cell });
  }
  const orb = glowSprite(color, 0.01);
  orb.position.copy(at);
  fx.scene.add(orb);
  return fx.timeline.tween(time, k => { orb.scale.setScalar(0.1 + k * 0.9); orb.material.opacity = k; }).then(() => discard(orb));
}

// A flat ring on the ground (or facing the camera) that grows and fades.
export function ring(fx, at, { color = '#fff', from = 0.3, to = 2.5, duration = 0.5, flat = true, width = 0.18, strength = 1 } = {}) {
  const wave = canvasTexture(`ring-${width}`, 256, (g, s) => {
    const p = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2), edge = 1 - width;
    [[0, 0], [edge * 0.7, 0.03], [edge, 0.28], [0.95, 0.9], [1, 0]].forEach(([k, o]) => p.addColorStop(k, `rgba(255,255,255,${o})`));
    g.fillStyle = p;
    g.fillRect(0, 0, s, s);
  });
  const mesh = glowing(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: wave, color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, depthTest: flat, side: THREE.DoubleSide })));
  mesh.position.copy(at);
  if (flat) mesh.rotation.x = -Math.PI / 2;
  else mesh.lookAt(fx.camera.position);
  mesh.renderOrder = 4;
  fx.scene.add(mesh);
  return fx.timeline.tween(duration, k => {
    mesh.scale.setScalar(from + (to - from) * (1 - (1 - k) * (1 - k)));
    mesh.material.opacity = strength * 0.8 * (1 - k) * (1 - k);
  }).then(() => discard(mesh));
}

// Dust thrown outward along the ground.
export function dust(fx, at, { color = '#c8b89c', count = 16, speed = 2.6, size = 0.7 } = {}) {
  for (let i = 0; i < count; i++) {
    const a = i / count * Math.PI * 2 + rand(-0.2, 0.2), s = speed * rand(0.6, 1.2);
    fx.particles.mix.emit(V(at.x, 0.12, at.z), V(Math.cos(a) * s, rand(0.2, 0.9), Math.sin(a) * s), { color, size, grow: 2.4, life: rand(0.6, 1.1), drag: 2.6, cell: 'smoke', spin: rand(-1, 1), strength: 0.5 });
  }
}

// A solid shaft of light or water from `from` to `to`, a bright core in a wider coloured sleeve.
export function beam(fx, from, to, { color, core = '#ffffff', width = 0.3, duration = 0.55, wobble = 0.12 } = {}) {
  const way = V().subVectors(to, from), len = way.length();
  const g = new THREE.Group();
  g.position.copy(from);
  g.quaternion.setFromUnitVectors(V(0, 1, 0), way.normalize());
  [[1, color, 0.5], [0.62, color, 0.7], [0.3, core, 1]].forEach(([r, c, o]) => {
    const tube = new THREE.Mesh(new THREE.CylinderGeometry(width * r, width * r * 0.7, 1, 14, 1, true).translate(0, 0.5, 0), new THREE.MeshBasicMaterial({ color: c, transparent: true, opacity: o, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    tube.userData.o = o;
    g.add(tube);
  });
  glowing(g);
  fx.scene.add(g);
  const reach = 0.12;   // seconds for the front of the beam to arrive
  const done = fx.timeline.tween(duration, (k, t) => {
    const grow = Math.min(t / reach, 1), fade = k > 0.75 ? (1 - k) / 0.25 : 1;
    const w = (1 + Math.sin(t * 70) * wobble + Math.sin(t * 113) * wobble * 0.6) * (0.35 + 0.65 * fade);
    g.scale.set(w, len * grow, w);
    g.children.forEach(m => { m.material.opacity = m.userData.o * fade; });
  }).then(() => discard(g));
  return { landed: fx.timeline.wait(reach), done };
}

// Lightning: a hair-thin white channel inside a faint coloured sheath, crooked at
// every scale, with branches that fork off and thin out. It flickers: the path is
// redrawn a few times and the light drops between strokes.
export function lightning(fx, a, b, { duration = 0.35, color = '#ffe95a', width = 0.1, jag = 0.5, forks = 2 } = {}) {
  const n = 32, limbs = 1 + forks * 2;
  const ribbon = (tint, opacity) => {
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(limbs * n * 18), 3).setUsage(THREE.DynamicDrawUsage));
    const m = glowing(new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color: tint, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    m.frustumCulled = false;
    m.userData = { opacity };
    m.renderOrder = 7;
    fx.scene.add(m);
    return m;
  };
  const core = ribbon('#ffffff', 1), sheath = ribbon(color, 0.3);
  const side = V(), eye = V();
  // Halve the line again and again, each time knocking the middle a little off it.
  const path = (from, to, j) => {
    let line = [from.clone(), to.clone()];
    for (let off = j; line.length <= n; off *= 0.54) line = line.flatMap((p, i) => i ? [V().lerpVectors(line[i - 1], p, rand(0.4, 0.6)).add(V(rand(-off, off), rand(-off, off) * 0.6, rand(-off, off))), p] : [p]);
    return line;
  };
  const lay = (points, w, limb) => {
    const edge = points.map((p, i) => {
      side.subVectors(points[Math.min(i + 1, n)], points[Math.max(i - 1, 0)]).cross(eye.copy(fx.camera.position).sub(p)).normalize();
      return side.clone().multiplyScalar(limb ? 1 - i / n : 1 - i / n * 0.35);
    });
    [[core, w * 0.24], [sheath, w * 1.15]].forEach(([m, wide]) => {
      const out = m.geometry.attributes.position;
      for (let i = 0; i < n; i++) {
        const c = (at, s) => [points[at].x + edge[at].x * wide * s, points[at].y + edge[at].y * wide * s, points[at].z + edge[at].z * wide * s];
        out.array.set([...c(i, -1), ...c(i, 1), ...c(i + 1, 1), ...c(i, -1), ...c(i + 1, 1), ...c(i + 1, -1)], (limb * n + i) * 18);
      }
      out.needsUpdate = true;
    });
  };
  let next = -1;
  return fx.timeline.tween(duration, (k, t) => {
    if (t >= next) {
      next = t + rand(0.04, 0.075);
      const main = path(a, b, jag * 0.55), long = a.distanceTo(b);
      lay(main, width, 0);
      for (let f = 1; f < limbs; f++) {
        const from = main[3 + Math.floor(Math.random() * (n * 0.7))];
        const tip = V().subVectors(b, a).normalize().multiplyScalar(long * rand(0.12, 0.3)).add(from).add(V(rand(-1, 1), rand(-0.4, 0.4), rand(-0.6, 0.6)).multiplyScalar(long * 0.16));
        lay(path(from, tip, jag * 0.25), width * 0.55, f);
      }
    }
    const lit = (Math.random() < 0.2 ? 0.3 : 1) * (1 - k * k);
    [core, sheath].forEach(m => { m.material.opacity = m.userData.opacity * lit; });
  }).then(() => { discard(core); discard(sheath); });
}

// Marks a hit leaves on the ground, fading after a few seconds.
const MARKS = {
  scorch: ['#120a06', (g, s) => { for (let i = 0; i < 70; i++) { const a = rand(0, 6.28), r = s * 0.4 * Math.sqrt(Math.random()), z = s * rand(0.03, 0.13); const p = g.createRadialGradient(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, 0, s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, z); p.addColorStop(0, `rgba(255,255,255,${0.32 * (1 - r / s * 1.9)})`); p.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = p; g.fillRect(0, 0, s, s); } }],
  crack: ['#150e08', (g, s) => {
    g.strokeStyle = '#fff'; g.lineCap = 'round';
    for (let i = 0; i < 11; i++) {
      let a = i / 11 * 6.28 + rand(-0.2, 0.2), x = s / 2, y = s / 2; const reach = rand(0.28, 0.46) * s;
      for (let d = 0; d < reach;) { const step = s * rand(0.03, 0.07); g.lineWidth = Math.max(1, 7 * (1 - d / reach)); g.beginPath(); g.moveTo(x, y); a += rand(-0.45, 0.45); x += Math.cos(a) * step; y += Math.sin(a) * step; g.lineTo(x, y); g.stroke(); d += step; }
    }
  }],
  wet: ['#0b2032', (g, s) => { const p = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s / 2); p.addColorStop(0, 'rgba(255,255,255,0.75)'); p.addColorStop(0.55, 'rgba(255,255,255,0.6)'); p.addColorStop(0.75, 'rgba(255,255,255,0.12)'); p.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = p; g.fillRect(0, 0, s, s); for (let i = 0; i < 24; i++) { const a = rand(0, 6.28), r = s * rand(0.32, 0.46); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, s * rand(0.006, 0.022), 0, 7); g.fill(); } }],
  frost: ['#dff6ff', (g, s) => { const p = g.createRadialGradient(s / 2, s / 2, 0, s / 2, s / 2, s * 0.42); p.addColorStop(0, 'rgba(255,255,255,0.8)'); p.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = p; g.fillRect(0, 0, s, s); g.strokeStyle = 'rgba(255,255,255,0.85)'; for (let i = 0; i < 40; i++) { const a = rand(0, 6.28), r0 = s * rand(0.05, 0.25), r1 = r0 + s * rand(0.08, 0.2); g.lineWidth = rand(1, 3.5); g.beginPath(); g.moveTo(s / 2 + Math.cos(a) * r0, s / 2 + Math.sin(a) * r0); g.lineTo(s / 2 + Math.cos(a + 0.06) * r1, s / 2 + Math.sin(a + 0.06) * r1); g.stroke(); } }],
  ooze: ['#5a1a7a', (g, s) => { g.fillStyle = '#fff'; for (let i = 0; i < 26; i++) { const a = rand(0, 6.28), r = s * 0.38 * Math.random(); g.beginPath(); g.arc(s / 2 + Math.cos(a) * r, s / 2 + Math.sin(a) * r, s * rand(0.02, 0.12) * (1.1 - r / s), 0, 7); g.fill(); } }],
};
export function mark(fx, at, kind, size = 1.6, hold = 5) {
  const [color, paint] = MARKS[kind];
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), new THREE.MeshBasicMaterial({ map: canvasTexture(`mark-${kind}`, 256, paint), color, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 }));
  mesh.rotation.set(-Math.PI / 2, 0, Math.random() * 6.28);
  mesh.position.set(at.x, 0.022 + Math.random() * 0.004, at.z);
  mesh.renderOrder = 1;
  fx.scene.add(mesh);
  fx.timeline.tween(hold, (k, t) => {
    mesh.scale.setScalar(size * Math.min(1, 0.6 + t * 4));
    mesh.material.opacity = 0.85 * Math.min(1, t * 12) * (k > 0.6 ? (1 - k) / 0.4 : 1);
  }).then(() => discard(mesh));
}

// Broken stone: a few lumps with flat, uneven faces, and a grain to cover them.
let lumps;
const grain = () => canvasTexture('grain', 256, (g, s) => {
  g.fillStyle = '#b8b8b8'; g.fillRect(0, 0, s, s);
  for (let i = 0; i < 2600; i++) { const l = rand(70, 255) | 0, r = rand(0.6, i % 40 ? 4 : 16); g.fillStyle = `rgba(${l},${l},${l},${i % 40 ? 0.3 : 0.12})`; g.beginPath(); g.ellipse(rand(0, s), rand(0, s), r, r * rand(0.4, 1), rand(0, 3), 0, 7); g.fill(); }
});
export function stoneShape() {
  lumps ??= [0, 1, 2, 3, 4].map(() => {
    const geo = new THREE.IcosahedronGeometry(1, 2), at = geo.attributes.position, p = V();
    // Cut it with random planes: every point beyond a plane is pressed back onto it.
    const cuts = Array.from({ length: 11 }, () => ({ n: V().randomDirection(), d: rand(0.52, 0.86) }));
    for (let i = 0; i < at.count; i++) {
      p.fromBufferAttribute(at, i);
      for (const { n, d } of cuts) { const over = p.dot(n) - d; if (over > 0) p.addScaledVector(n, -over); }
      const rough = 1 + 0.05 * Math.sin(p.x * 13 + p.y * 7) * Math.sin(p.z * 11 - p.y * 5);
      at.setXYZ(i, p.x * rough, p.y * rough, p.z * rough);
    }
    geo.computeVertexNormals();
    geo.userData.shared = true;
    return geo;
  });
  return lumps[Math.floor(Math.random() * lumps.length)];
}
export function stone(color, size = 1) {
  const m = new THREE.Mesh(stoneShape(), new THREE.MeshStandardMaterial({ color, map: grain(), bumpMap: grain(), bumpScale: 2.5, roughness: 0.95, flatShading: true }));
  m.scale.setScalar(size);
  m.rotation.set(rand(0, 6), rand(0, 6), rand(0, 6));
  m.castShadow = true;
  return m;
}

// Earth thrown up by a blow: a dark spray of dirt and a cloud that hangs.
export function dirt(fx, at, { color = '#6b4a2c', dust: haze = '#b08a58', count = 24, speed = 4 } = {}) {
  burst(fx, V(at.x, 0.15, at.z), { color, count, speed, up: 0.9, life: 0.7, size: 0.1, grow: 0.8, gravity: 13, drag: 0.4, pool: 'mix' });
  burst(fx, V(at.x, 0.25, at.z), { color: haze, count: Math.round(count * 0.5), speed: speed * 0.5, up: 0.7, life: 1.2, size: 0.55, grow: 3, gravity: 0.4, drag: 2.4, cell: 'smoke', spin: 1, pool: 'mix', strength: 0.6 });
}

// Foam as it lies on moving water: a torn net, pulled out in the direction it runs.
const froth = () => canvasTexture('froth', 256, (g, s) => {
  const pic = g.createImageData(s, s), n = 26, spots = Array.from({ length: n }, () => [rand(0, s), rand(0, s)]);
  for (let y = 0; y < s; y++) for (let x = 0; x < s; x++) {
    const wx = x + 9 * Math.sin(y * 0.09) + 4 * Math.sin(y * 0.31 + x * 0.05), wy = y + 7 * Math.sin(x * 0.08);
    let near = 1e9, next = 1e9;
    for (const [px, py] of spots) {
      let dx = Math.abs(wx - px) % s, dy = Math.abs(wy - py) % s;
      dx = Math.min(dx, s - dx); dy = Math.min(dy, s - dy) * 0.5;
      const d = Math.hypot(dx, dy);
      if (d < near) { next = near; near = d; } else if (d < next) next = d;
    }
    const line = Math.max(0, 1 - (next - near) / 7), patch = 0.5 + 0.5 * Math.sin(x * 0.05 + 2) * Math.sin(y * 0.04), l = 255 * line * line * patch;
    pic.data.set([l, l, l, 255], (y * s + x) * 4);
  }
  g.putImageData(pic, 0, 0);
});

// A breaking wave: a glassy back, a lip that curls over and foam along the top.
// It faces +z, is about 4 m across and 1 m high, and stands on y = 0.
export function breaker({ deep, main, foam, opacity = 0.86 }) {
  const across = 44, around = 22, geo = new THREE.PlaneGeometry(1, 1, across, around), at = geo.attributes.position, tint = new Float32Array(at.count * 4);
  const c = new THREE.Color(), low = new THREE.Color(deep), mid = new THREE.Color(main), top = new THREE.Color(foam);
  // The outline from the side, from the back foot over the crest to the tip of the lip.
  const side = new THREE.CatmullRomCurve3([V(0, 0, -1.5), V(0, 0.2, -0.9), V(0, 0.62, -0.42), V(0, 0.96, -0.02), V(0, 1.02, 0.3), V(0, 0.86, 0.52), V(0, 0.68, 0.56)]);
  const bumps = Array.from({ length: 5 }, () => [rand(2, 9), rand(0, 6), rand(0.02, 0.07)]);
  for (let j = 0, i = 0; j <= around; j++) for (let k = 0; k <= across; k++, i++) {
    const u = j / around, x = k / across * 2 - 1, p = side.getPoint(u), edge = Math.pow(Math.cos(x * Math.PI / 2), 0.55);
    const ragged = bumps.reduce((sum, [f, o, h]) => sum + Math.sin(x * f + o + u * 3) * h, 0);
    at.setXYZ(i, x * 2 + ragged * 0.4, Math.max(0, p.y * (0.25 + 0.75 * edge) * (1 + ragged)), p.z * (0.5 + 0.5 * edge) + ragged * u * 1.6 - (1 - edge) * 0.7);
    const white = THREE.MathUtils.smoothstep(u + ragged * 1.5 + rand(-0.06, 0.06), 0.62, 0.9);
    c.copy(low).lerp(mid, Math.min(1, u * 1.7)).lerp(top, white);
    // It thins out to nothing at the back and at both ends, so it has no cut edge.
    const solid = Math.min(1, u * 4.5) * Math.min(1, (1 - Math.abs(x)) * 5);
    tint.set([c.r, c.g, c.b, solid * (0.72 + 0.28 * white)], i * 4);
  }
  geo.setAttribute('color', new THREE.BufferAttribute(tint, 4));
  geo.computeVertexNormals();
  const mesh = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, transparent: true, opacity, roughness: 0.12, side: THREE.DoubleSide, depthWrite: false, bumpMap: froth(), bumpScale: 5, emissive: foam, emissiveMap: froth(), emissiveIntensity: 0.55 }));
  mesh.renderOrder = 4;
  return mesh;
}

// Chunks of rock or ice thrown up by a hit: they tumble, bounce and sink away.
export function rubble(fx, at, { color = '#85745c', count = 12, speed = 4, size = 0.16, shiny = false } = {}) {
  const mesh = new THREE.InstancedMesh(shiny ? new THREE.DodecahedronGeometry(1, 0) : stoneShape(), new THREE.MeshStandardMaterial({ color, map: shiny ? null : grain(), roughness: shiny ? 0.12 : 0.95, flatShading: true, emissive: shiny ? color : '#000000', emissiveIntensity: 0.25 }), count);
  mesh.castShadow = true;
  mesh.frustumCulled = false;
  const bits = Array.from({ length: count }, () => {
    const a = rand(0, 6.28), s = speed * rand(0.35, 1);
    return { p: V(at.x + rand(-0.3, 0.3), 0.1, at.z + rand(-0.3, 0.3)), v: V(Math.cos(a) * s * 0.7, rand(0.6, 1.2) * speed, Math.sin(a) * s * 0.7), turn: new THREE.Euler(rand(0, 6), rand(0, 6), 0), w: rand(-9, 9), s: size * rand(0.5, 1.4) };
  });
  const m = new THREE.Matrix4(), q = new THREE.Quaternion(), scale = V();
  let age = 0;
  fx.scene.add(mesh);
  fx.effects.push(dt => {
    age += dt;
    const shrink = Math.min(1, Math.max(0, (1.9 - age) / 0.5));
    bits.forEach((b, i) => {
      b.v.y -= 15 * dt;
      b.p.addScaledVector(b.v, dt);
      if (b.p.y < b.s * 0.6) { b.p.y = b.s * 0.6; b.v.set(b.v.x * 0.55, Math.abs(b.v.y) > 1 ? -b.v.y * 0.38 : 0, b.v.z * 0.55); b.w *= 0.5; }
      b.turn.x += b.w * dt; b.turn.z += b.w * 0.7 * dt;
      mesh.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.turn), scale.setScalar(b.s * shrink)));
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (age < 1.9) return true;
    discard(mesh);
    mesh.dispose();
    return false;
  });
}

// The bright arcs a claw, fin or blade cuts through the air, facing the camera.
export function slash(fx, at, { color = '#fff', count = 3, size = 1.3, duration = 0.24 } = {}) {
  for (let i = 0; i < count; i++) {
    const arc = glowing(new THREE.Mesh(new THREE.RingGeometry(0.9, 1, 28, 1, 0, 2.1), new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
    arc.position.copy(at).add(V((i - (count - 1) / 2) * 0.3, 0, 0));
    arc.lookAt(fx.camera.position);
    arc.renderOrder = 7;
    const lean = -0.6 + rand(-0.1, 0.1);
    arc.visible = false;
    fx.scene.add(arc);
    fx.timeline.wait(i * 0.035).then(() => {
      arc.visible = true;
      return fx.timeline.tween(duration, k => {
        arc.rotateZ(0);
        arc.scale.set(size * (0.7 + k * 0.5), size * (0.7 + k * 0.5), 1);
        arc.material.opacity = 1 - k * k;
        arc.geometry.setDrawRange(0, Math.ceil(Math.min(1, k * 3) * 28) * 6);
      });
    }).then(() => discard(arc));
    arc.rotateZ(lean);
  }
}
