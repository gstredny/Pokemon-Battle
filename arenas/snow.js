// Frozen Peak: a frozen lake under white ridges at sunrise, built in Blender
// (dev/blender/places/snow.py; credits in snow/LICENSES.md). Added here: snow
// falling on two layers of wind, the ice crystals' cold glow, and glints that
// wink on the snow.
import * as THREE from '../vendor/three.min.js';
import { photoPlace } from './photo-place.js';
import { drift, softDot } from './weather.js';

function snowfall({ scene, root }) {
  const crystals = [];
  root.traverse(o => { if (o.isMesh && o.name.startsWith('icespike') && !crystals.includes(o.material)) crystals.push(o.material); });
  const base = crystals.map(m => m.emissiveIntensity);
  const updates = [
    drift(scene, { count: 850, wind: [0.7, -1.0, 0.15], size: 0.075, opacity: 0.9 }),
    drift(scene, { count: 160, wind: [1.4, -0.7, 0.3], size: 0.05, box: [16, 7, 12], centre: [0, 0, 2], opacity: 0.55 }),
  ];
  const glints = Array.from({ length: 16 }, () => {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color: '#ffffff', transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
    s.userData.k = Math.random() * 20;
    scene.add(s);
    return s;
  });
  return (dt, t) => {
    updates.forEach(u => u(dt, t));
    crystals.forEach((m, i) => { m.emissiveIntensity = base[i] * (0.8 + Math.sin(t * 1.1 + i * 2) * 0.35); });
    glints.forEach(s => {
      const k = (t * 0.6 + s.userData.k) % 3;
      if (k < s.userData.last) { const a = Math.random() * 6.28, r = 3 + Math.random() * 10; s.position.set(Math.sin(a) * r, 0.05, Math.cos(a) * r - 3); }
      s.userData.last = k;
      const f = k < 0.5 ? Math.sin(k / 0.5 * Math.PI) : 0;
      s.material.opacity = f;
      s.scale.setScalar(0.05 + f * 0.22);
    });
  };
}

export default photoPlace({
  id: 'snow', name: 'Frozen Peak', icon: '🏔️', blurb: 'Snow falling on a frozen mountain lake',
  css: 'linear-gradient(180deg, #6fa3d8 0%, #f3d9b8 40%, #e8f2ff 52%, #a9cbe8 72%, #6f9cc4 100%)',
  look: { sunStrength: 2.0, sunColor: '#ffe3bd', hemisphere: 0.35, sky: '#cfe2ff', ground: '#8aa6c8', environment: 0.85, ring: '#5fb8f0', ringOpacity: 0.35, patchTint: ['#cfe4ff', 2.3], tint: { snow: ['#eef4ff', 1.15] } },
  animate: snowfall,
});
