// The Stadium: a night match in a bowl of fans, built in Blender
// (dev/blender/places/stadium.py; credits in stadium/LICENSES.md). Added here:
// the crowd bounces, does the wave and leaps when a hit lands; cameras flash in
// the stands; light beams hang under the floodlights; the boards scroll; and
// the big screen shows who is fighting.
import * as THREE from '../vendor/three.min.js';
import { photoPlace } from './photo-place.js';
import { drift, softDot } from './weather.js';

// The fans move in the graphics chip: each one's place in the stands sets its beat.
function crowd(root) {
  const uniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  const seen = new Set();
  root.traverse(o => {
    if (!o.isInstancedMesh || !o.name.startsWith('crowd')) return;
    o.frustumCulled = false;
    o.receiveShadow = false;
    if (seen.has(o.material)) return;
    seen.add(o.material);
    o.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'uniform float uTime, uCheer;\n' + shader.vertexShader.replace('#include <begin_vertex>', `
        #include <begin_vertex>
        #ifdef USE_INSTANCING
          vec3 seat = instanceMatrix[3].xyz;
          float beat = fract(sin(dot(seat.xz, vec2(12.9898, 78.233))) * 43758.5453);
          float hop = abs(sin(uTime * (1.6 + beat * 1.6 + uCheer * 5.0) + beat * 6.28)) * (0.05 + uCheer * 0.42);
          float wave = pow(max(0.0, sin(atan(seat.x, -seat.z) * 1.5 - uTime * 0.9)), 14.0) * 0.5;
          transformed.y += hop + wave;
        #endif`);
      // The lights are on the field: the stands sit in the dark, rows further up darker still.
      shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', `
        #include <color_fragment>
        diffuseColor.rgb = mix(vec3(dot(diffuseColor.rgb, vec3(0.3, 0.6, 0.1))), diffuseColor.rgb, 0.5) * vec3(0.2, 0.23, 0.32);`);
    };
    o.material.needsUpdate = true;
  });
  return uniforms;
}

function boards(root) {
  const c = document.createElement('canvas');
  c.width = 1024; c.height = 128;
  const g = c.getContext('2d');
  const bands = [['#0b2a6b', '#ffe14a', 'BATTLE  NIGHT'], ['#7a0f2a', '#ffffff', '★  GO!  GO!  GO!  ★']];
  bands.forEach(([back, ink, words], i) => {
    g.fillStyle = back;
    g.fillRect(i * 512, 0, 512, 128);
    g.fillStyle = ink;
    g.font = 'bold 58px sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(words, i * 512 + 256, 68, 480);
  });
  const map = new THREE.CanvasTexture(c);
  map.flipY = false;   // the model's pictures are stored top row first
  map.colorSpace = THREE.SRGBColorSpace;
  map.wrapS = THREE.RepeatWrapping;
  map.repeat.set(0.5, 1);
  const o = root.getObjectByName('led_boards');
  if (o) o.material = new THREE.MeshBasicMaterial({ map, side: THREE.DoubleSide, toneMapped: false });
  return map;
}

// The big screen: both fighters' own pictures (battle3d.js hands them over in
// scene.userData.fighters) between the light bars, redrawn a few times a second.
function bigScreen(root) {
  const c = document.createElement('canvas');
  c.width = 512; c.height = 224;
  const g = c.getContext('2d');
  const map = new THREE.CanvasTexture(c);
  map.flipY = false;
  map.colorSpace = THREE.SRGBColorSpace;
  const o = root.getObjectByName('big_screen');
  // Hung lower and closer than it was built, so all of it is in the picture.
  ['big_screen', 'screen_frame'].map(n => root.getObjectByName(n)).forEach(m => { if (m) { m.scale.multiplyScalar(0.7); m.position.y -= 1.9; } });
  if (o) o.material = new THREE.MeshBasicMaterial({ map, toneMapped: false });
  return (t, fighters = {}, cheer = 0) => {
    const back = g.createLinearGradient(0, 0, 512, 224);
    back.addColorStop(0, '#12307a'); back.addColorStop(0.5, '#0a1024'); back.addColorStop(1, '#7a1a30');
    g.fillStyle = back;
    g.fillRect(0, 0, 512, 224);
    g.globalAlpha = 0.16;
    g.fillStyle = '#fff';
    for (let i = 0; i < 6; i++) { const x = (i * 110 + t * 60) % 660 - 80; g.beginPath(); g.moveTo(x, 0); g.lineTo(x + 34, 0); g.lineTo(x - 46, 224); g.lineTo(x - 80, 224); g.fill(); }
    g.globalAlpha = 1;
    g.imageSmoothingEnabled = false;
    [[1, 128, -1], [2, 384, 1]].forEach(([side, x, flip]) => {
      const f = fighters[side];
      if (!f) return;
      const { left, top, right, bottom } = f.box, w = right - left, h = bottom - top, k = Math.min(190 / w, 180 / h);
      g.save();
      g.translate(x, 112 + Math.sin(t * 3 + side) * 3);
      g.scale(flip * k, k);
      g.drawImage(f.canvas, left, top, w, h, -w / 2, -h / 2, w, h);
      g.restore();
    });
    g.font = `bold ${Math.round(54 + cheer * 26)}px sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineWidth = 8;
    g.strokeStyle = '#000';
    g.strokeText('VS', 256, 112);
    g.fillStyle = '#ffd700';
    g.fillText('VS', 256, 112);
    map.needsUpdate = true;
  };
}

function matchNight({ scene, root, manifest }) {
  const fans = crowd(root);
  const led = boards(root);
  const screen = bigScreen(root);
  const updates = [drift(scene, { count: 120, wind: [0.2, -0.12, 0.1], size: 0.05, color: '#fff4d8', opacity: 0.4, glow: true })];

  // A beam and a halo under each floodlight.
  const beamMap = (() => {
    const c = document.createElement('canvas');
    c.width = 4; c.height = 64;
    const g = c.getContext('2d'), grad = g.createLinearGradient(0, 0, 0, 64);
    grad.addColorStop(0, 'rgba(255,255,255,0.55)'); grad.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = grad;
    g.fillRect(0, 0, 4, 64);
    return new THREE.CanvasTexture(c);
  })();
  const beams = manifest.lamps.map(([x, y, z]) => {
    const from = new THREE.Vector3(x, y, z), to = new THREE.Vector3(x * 0.12, 0, z * 0.12 - 3);
    const len = from.distanceTo(to);
    const cone = new THREE.Mesh(new THREE.CylinderGeometry(1.8, 8.5, len, 20, 1, true), new THREE.MeshBasicMaterial({ map: beamMap, color: '#dfe9ff', transparent: true, opacity: 0.16, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, fog: false }));
    cone.position.copy(from).lerp(to, 0.5);
    cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), from.clone().sub(to).normalize());
    const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#eef4ff', transparent: true, opacity: 0.85, depthWrite: false, blending: THREE.AdditiveBlending, fog: false }));
    halo.scale.setScalar(13);
    halo.position.copy(from);
    scene.add(cone, halo);
    return cone;
  });

  // Camera flashes twinkling in the stands; more of them when something big happens.
  const flashes = Array.from({ length: 10 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
    scene.add(s);
    return s;
  });
  let cheer = 0, redraw = 0;
  return (dt, t) => {
    updates.forEach(u => u(dt, t));
    cheer = Math.max(cheer - dt * 0.45, Math.min(1, scene.userData.shake || 0));
    fans.uTime.value = t;
    fans.uCheer.value = cheer;
    led.offset.x = (t * 0.05) % 1;
    beams.forEach((b, i) => { b.material.opacity = 0.14 + Math.sin(t * 0.7 + i) * 0.03; });
    redraw -= dt;
    if (redraw <= 0) { redraw = 0.12; screen(t, scene.userData.fighters, cheer); }
    flashes.forEach(s => {
      s.material.opacity = Math.max(0, s.material.opacity - dt * 7);
      if (Math.random() < dt * (0.12 + cheer * 3)) {
        const a = Math.PI * (0.6 + Math.random() * 0.8), out = Math.random() * 12;
        s.position.set(Math.sin(a) * (20 + out), 2 + out * 0.6, -3 + Math.cos(a) * (16 + out));
        s.scale.setScalar(0.9 + Math.random());
        s.material.opacity = 1;
      }
    });
  };
}

export default photoPlace({
  id: 'stadium', name: 'Stadium', icon: '🏟️', blurb: 'A night match with a roaring crowd',
  css: 'radial-gradient(circle at 14% 8%, #ffffff 0%, transparent 16%), radial-gradient(circle at 86% 8%, #ffffff 0%, transparent 16%), linear-gradient(180deg, #0a1230 0%, #1c2c66 38%, #3a4a86 52%, #2f8a3a 62%, #1c5a24 100%)',
  look: { sunFrom: [-0.45, 0.8, 0.5], sunStrength: 2.6, sunColor: '#f4f7ff', hemisphere: 1.0, sky: '#b8c8ff', ground: '#2a4a2a', environment: 1.4, ring: '#ffffff', ringOpacity: 0.7, patchTint: ['#2f62c8', 1.7], tint: { pitch_light: '#9fd070', pitch_dark: '#6fa850' } },
  animate: matchNight,
});
