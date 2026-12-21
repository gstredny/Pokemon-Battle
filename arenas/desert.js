// Desert Canyon: red sand between sandstone cliffs, built in Blender
// (dev/blender/places/desert.py; credits in desert/LICENSES.md). Added here:
// sand streaming low over the ground, dust hanging in the sun, and a tumbleweed
// that rolls by now and then.
import * as THREE from '../vendor/three.min.js';
import { photoPlace } from './photo-place.js';
import { drift } from './weather.js';

// A tumbleweed: a loose ball of bent twigs.
function tumbleweed() {
  const pts = [];
  for (let i = 0; i < 46; i++) {
    const a = new THREE.Vector3().randomDirection(), b = a.clone().applyAxisAngle(new THREE.Vector3().randomDirection(), 1.1);
    const mid = a.clone().add(b).normalize().multiplyScalar(1.12);
    [a, mid, mid, b].forEach(v => pts.push(v.x * 0.42, v.y * 0.42, v.z * 0.42));
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pts, 3));
  return new THREE.LineSegments(geo, new THREE.LineBasicMaterial({ color: '#6b4a24' }));
}

function wind({ scene }) {
  const updates = [
    drift(scene, { count: 420, box: [30, 1.3, 24], wind: [5.5, 0, 0.8], size: 0.06, color: '#e0a878', opacity: 0.5 }),
    drift(scene, { count: 130, box: [26, 7, 22], wind: [0.5, 0.05, 0.1], size: 0.05, color: '#ffe0b0', opacity: 0.45 }),
  ];
  const weed = tumbleweed();
  scene.add(weed);
  let wait = 3, x = 99, z = -9;
  return (dt, t) => {
    updates.forEach(u => u(dt, t));
    if (x > 24) {
      weed.visible = false;
      wait -= dt;
      if (wait <= 0) { wait = 9 + Math.random() * 8; x = -24; z = -8.5 - Math.random() * 5; weed.visible = true; }
      return;
    }
    x += dt * 4.4;
    weed.position.set(x, 0.45 + Math.abs(Math.sin(x * 0.9)) * 0.55, z + Math.sin(x * 0.3));
    weed.rotation.z -= dt * 8;
  };
}

export default photoPlace({
  id: 'desert', name: 'Desert Canyon', icon: '🏜️', blurb: 'Red sand between giant cliffs',
  css: 'linear-gradient(180deg, #1d4f9c 0%, #6fa6dc 34%, #e0a060 48%, #b8602c 70%, #7a3a1a 100%)',
  look: { sunStrength: 2.6, sunColor: '#ffe2b8', hemisphere: 0.3, sky: '#a8c8ff', ground: '#a0562c', environment: 0.9, ring: '#fff0d8', patchTint: ['#ffc490', 1.7], tint: { red_sand: ['#ffb070', 2.1], mesa_rock: ['#ffb080', 1.3], namaqualand_cliff_02: ['#ffc8a0', 1.7], namaqualand_cliff_01: ['#ffc8a0', 1.6] } },
  animate: wind,
});
