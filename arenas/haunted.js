// Haunted Ruins: a moonlit courtyard of broken castle walls, built in Blender
// (dev/blender/places/haunted.py; credits in haunted/LICENSES.md). Added here:
// the lanterns flicker and light the stones, mist creeps along the ground, and
// little wisps float about, scattering when a hit shakes the place.
import * as THREE from '../vendor/three.min.js';
import { photoPlace } from './photo-place.js';
import { drift, mist, softDot } from './weather.js';

const glow = (color, size) => {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: softDot(), color, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
  s.scale.setScalar(size);
  return s;
};

function spirits({ scene, manifest }) {
  const lamps = manifest.lamps.map(([x, y, z], i) => {
    const halo = glow('#ffa040', 1.5);
    halo.position.set(x, y, z);
    scene.add(halo);
    // Two real lights are enough for the stones; the far lanterns only glow.
    const light = i < 2 ? new THREE.PointLight('#ff9a3c', 0, 13, 1.7) : null;
    if (light) { light.position.set(x * 0.94, y + 0.1, z + 0.5); scene.add(light); }
    return { halo, light, k: i * 1.9 };
  });
  const wisps = Array.from({ length: 9 }, (_, i) => {
    const g = new THREE.Group();
    const color = ['#7affd0', '#8ab4ff', '#c79aff'][i % 3];
    g.add(glow(color, 0.85), glow('#ffffff', 0.24));
    g.userData = { a: i / 9 * Math.PI * 2, r: 7.5 + (i % 4) * 1.7, k: i * 2.1, out: 0 };
    scene.add(g);
    return g;
  });
  const updates = [mist(scene, {}), drift(scene, { count: 90, wind: [0.15, 0.06, 0.05], size: 0.05, color: '#a8c8ff', opacity: 0.5, glow: true })];
  return (dt, t) => {
    updates.forEach(u => u(dt, t));
    lamps.forEach(({ halo, light, k }) => {
      const f = 0.8 + Math.sin(t * 9 + k) * 0.07 + Math.sin(t * 23 + k * 3) * 0.05 + (Math.random() < 0.02 ? -0.3 : 0);
      halo.material.opacity = f * 0.9;
      if (light) light.intensity = 26 * f;
    });
    const fright = scene.userData.shake || 0;
    wisps.forEach(w => {
      const u = w.userData;
      u.out = Math.max(u.out - dt * 0.8, fright);
      u.a += dt * (0.09 + u.out * 0.7);
      const r = u.r + u.out * 3;
      w.position.set(Math.sin(u.a) * r, 1.5 + Math.sin(t * 0.9 + u.k) * 0.6 + u.out * 1.5, Math.cos(u.a) * r * 0.75 - 4);
      w.children[0].material.opacity = 0.55 + Math.sin(t * 2.2 + u.k) * 0.25;
    });
  };
}

export default photoPlace({
  id: 'haunted', name: 'Haunted Ruins', icon: '👻', blurb: 'A moonlit castle full of wisps',
  css: 'radial-gradient(circle at 72% 20%, #f2f6ff 0%, #8ea6d8 9%, transparent 22%), linear-gradient(180deg, #0a1230 0%, #243a72 45%, #2a2440 62%, #14101e 100%)',
  look: { sunStrength: 1.5, sunColor: '#a9c4ff', hemisphere: 0.35, sky: '#6f8cd0', ground: '#241a2c', environment: 0.9, fogColor: '#2a3a66', skyTint: '#8ea4d8', ring: '#b48cff', ringOpacity: 0.3, tint: { dark_mud: '#9a90a8', castle_wall: '#9098b8' } },
  animate: spirits,
});
