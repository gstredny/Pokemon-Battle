// The cartoon trainers' models are plain colours. This gives those colours a
// material while drawing: cloth hangs in creases and has a weave, skin is warm
// where light grazes it, hair is made of strands. It is worked out from where
// each point sits on the model at rest, so it moves with the body. Trainers
// that already have photographed skin and clothes are left alone.
import * as THREE from './vendor/three.min.js';

const NOISE = /* glsl */`
  varying vec3 vRest;
  uniform vec3 uSkin, uHair;
  float hash3(vec3 p) { p = fract(p * 0.3183 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float noise3(vec3 x) {
    vec3 i = floor(x), f = fract(x); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(hash3(i), hash3(i + vec3(1, 0, 0)), f.x), mix(hash3(i + vec3(0, 1, 0)), hash3(i + vec3(1, 1, 0)), f.x), f.y),
               mix(mix(hash3(i + vec3(0, 0, 1)), hash3(i + vec3(1, 0, 1)), f.x), mix(hash3(i + vec3(0, 1, 1)), hash3(i + 1.0), f.x), f.y), f.z);
  }
  vec3 bumped(vec3 n, float h) {
    vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition), a = cross(py, n), b = cross(n, px);
    float d = dot(px, a);
    return normalize(abs(d) * n - sign(d) * (dFdx(h) * a + dFdy(h) * b));
  }
  float skinness, hairness, crease, strand;`;

export function dressTrainer(model, look) {
  const near = (hex, value) => ({ value: new THREE.Color(hex ?? value) });
  model.traverse(o => {
    if (!o.isMesh || o.material.map || !o.material.vertexColors) return;
    const uniforms = { uSkin: near(look.skin, '#f3c99a'), uHair: near(look.hair, '#222222') };
    o.material.onBeforeCompile = shader => {
      Object.assign(shader.uniforms, uniforms);
      shader.vertexShader = 'varying vec3 vRest;\n' + shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\nvRest = position;');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n' + NOISE)
        .replace('#include <color_fragment>', `
          #include <color_fragment>
          vec3 plain = diffuseColor.rgb;
          skinness = 1.0 - smoothstep(0.03, 0.10, distance(plain, uSkin));
          hairness = (1.0 - smoothstep(0.02, 0.07, distance(plain, uHair))) * step(1.2, vRest.y);
          vec3 hang = vRest * vec3(10.0, 9.0, 10.0) + (noise3(vRest * 7.0) - 0.5) * 3.0;   // folds run slantwise, not in rings
          hang.y += (vRest.x + vRest.z) * 14.0;
          crease = 1.0 - abs(noise3(hang) - 0.5) * 1.5 - abs(noise3(hang * 2.1 + 5.0) - 0.5) * 0.5;
          strand = noise3(vRest * vec3(95.0, 9.0, 95.0)) * 0.6 + noise3(vRest * vec3(210.0, 14.0, 210.0)) * 0.4;
          float weave = sin(vRest.x * 900.0) * sin(vRest.y * 900.0) * 0.04;
          vec3 cloth = plain * (0.6 + 0.4 * crease + weave);
          vec3 flesh = plain * vec3(0.84, 0.74, 0.70) * (0.94 + 0.12 * noise3(vRest * 60.0));
          vec3 locks = plain * (0.35 + 1.1 * strand) + 0.012 * strand;
          diffuseColor.rgb = mix(mix(cloth, flesh, skinness), locks, hairness);`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(mix(0.95, 0.52, skinness), 0.42, hairness);')
        .replace('#include <normal_fragment_maps>', `
          #include <normal_fragment_maps>
          normal = bumped(normal, mix(crease * 0.011 * (1.0 - skinness), strand * 0.006, hairness));`)
        .replace('#include <emissivemap_fragment>', `
          #include <emissivemap_fragment>
          totalEmissiveRadiance += skinness * plain * vec3(0.16, 0.035, 0.02) * pow(1.0 - abs(normal.z), 2.0);`);
    };
    o.material.needsUpdate = true;
  });
}
