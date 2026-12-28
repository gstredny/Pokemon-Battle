// Puts clothes on the family's 3D models, and shows them in the dressing room.
// A model (dev/blender/build_person.py) carries every garment there is, as
// light and shade only. wear() shows the ones in an outfit (wardrobe.js), hides
// the skin under them, and dyes and prints the cloth while it is drawn.
import * as THREE from './vendor/three.min.js';
import { GLTFLoader } from './vendor/GLTFLoader.min.js';
import { halfJoints } from './half-joints.js';
import './wardrobe.js';

const { COLOURS, PRINTS, pieces } = window.Wardrobe;
// One letter per garment in the names of the skin under them (people.py LETTERS).
const LETTERS = { t: 'top_tee', l: 'top_long', j: 'top_jacket', d: 'top_dungarees', p: 'bottom_trousers', s: 'bottom_shorts', k: 'bottom_skirt' };
const ARM = /^(shoulder|elbow)[LR](Half)?$/;
const MOST_BONES = 32;
// Bright light washes the skin photos out nearly white. This takes them down to lightly tanned.
const TAN = '#ead0be';

// Prints are worked out from where a point of cloth lies on the body: `cloth` is
// inches of the way round and up the trunk or leg, or round and down the sleeve,
// in trunk heights, so every print fits everybody and runs across the seams.
const PRINTING = /* glsl */`
  varying vec3 vOnBody; varying float vSleeve;
  uniform vec3 uDye, uSecond, uThird; uniform int uPrint; uniform bool uShoe, uSkirt;
  uniform float uHip, uTall, uDeep, uGround; uniform vec2 uLeg; uniform vec3 uShoulder, uWrist;
  float fine;                                          // the size of a pixel on the cloth: edges are softened by that much
  float edge(float d) { return 1.0 - smoothstep(-fine, fine, d); }
  float starEdge(vec2 p, float r) {
    float half_ = 0.6283185, a = abs(mod(atan(p.x, p.y) + half_, 2.0 * half_) - half_), d = length(p);
    vec2 n = vec2(0.45 * sin(half_), 1.0 - 0.45 * cos(half_));
    return (d * cos(a) * n.x + d * sin(a) * n.y - r * n.x) / length(n);
  }
  float heartEdge(vec2 p, float r) {
    p = p / r; p.x = abs(p.x); p.y += 0.55;
    if (p.y + p.x > 1.0) return (sqrt(dot(p - vec2(0.25, 0.75), p - vec2(0.25, 0.75))) - 0.35355) * r;
    vec2 q = p - vec2(0.0, 1.0), k = p - 0.5 * max(p.x + p.y, 0.0);
    return sqrt(min(dot(q, q), dot(k, k))) * sign(p.x - p.y) * r;
  }
  float side(vec2 p, vec2 a, vec2 b) { vec2 e = normalize(b - a); return dot(p - a, vec2(e.y, -e.x)); }
  float boltEdge(vec2 p, float r) {                    // two long triangles, back to back
    p /= r;
    vec2 q = -p;
    return min(max(max(side(p, vec2(0.28, 1.0), vec2(-0.5, -0.14)), side(p, vec2(-0.5, -0.14), vec2(0.2, -0.14))), side(p, vec2(0.2, -0.14), vec2(0.28, 1.0))),
               max(max(side(q, vec2(0.28, 1.0), vec2(-0.5, -0.14)), side(q, vec2(-0.5, -0.14), vec2(0.2, -0.14))), side(q, vec2(0.2, -0.14), vec2(0.28, 1.0)))) * r;
  }
  // The place within a staggered repeat, and which repeat it is.
  vec3 repeat_(vec2 p, float s) {
    float row = floor(p.y / s); p.x += mod(row, 2.0) * s * 0.5; float col = floor(p.x / s);
    return vec3(p.x - (col + 0.5) * s, p.y - (row + 0.5) * s, mod(col + row * 2.0, 3.0));
  }
  vec3 rainbow(float k) {
    k = mod(floor(k), 6.0);
    return k < 1.0 ? vec3(1.0, 0.11, 0.19) : k < 2.0 ? vec3(1.0, 0.35, 0.06) : k < 3.0 ? vec3(1.0, 0.72, 0.1)
      : k < 4.0 ? vec3(0.13, 0.66, 0.22) : k < 5.0 ? vec3(0.08, 0.5, 1.0) : vec3(0.42, 0.24, 0.9);
  }
  vec3 printed() {
    vec3 at = vOnBody;
    fine = clamp(0.6 * length(fwidth(at)) / uTall, 1e-4, 0.05);
    if (uShoe) return mix(uDye, vec3(0.9), edge((at.y - uGround) / uTall - 0.055));          // white soles
    float up = (at.y - uHip) / uTall;
    bool sleeve = vSleeve > 0.5;
    vec3 way = uWrist - uShoulder; way.x *= sign(at.x);
    vec3 from = at - vec3(uShoulder.x * sign(at.x), uShoulder.yz);
    float down = dot(from, way) / dot(way, way);
    vec3 off = from - way * down;
    // Below the hips each leg is its own tube.
    bool leg = up < -0.08 && !uSkirt;
    float turn = sleeve ? atan(off.x * sign(at.x), off.z) * 0.09 : leg ? atan(at.x - sign(at.x) * uLeg.x, at.z - uLeg.y) * 0.17 : atan(at.x, at.z - uDeep) * 0.28;
    vec2 p = vec2(turn, sleeve ? -down * 1.05 : up);
    vec3 c = uDye;
    if (uPrint == 1) c = mix(uDye, uSecond, edge(abs(fract(p.y / 0.17) - 0.5) * 0.17 - 0.0425));
    if (uPrint == 2) { vec3 r = repeat_(p, 0.2); c = mix(c, r.z < 0.5 ? uThird : uSecond, edge(starEdge(r.xy, r.z < 0.5 ? 0.085 : 0.06))); }
    if (uPrint == 3) { vec3 r = repeat_(p, 0.155); c = mix(c, uSecond, edge(length(r.xy) - 0.04)); }
    if (uPrint == 4) { vec3 r = repeat_(p, 0.18); c = mix(c, r.z < 0.5 ? uThird : uSecond, edge(heartEdge(r.xy, 0.085))); }
    if (uPrint == 5) {
      vec3 r = repeat_(p, 0.2); float a = atan(r.x, r.y), d = length(r.xy);
      c = mix(c, r.z < 0.5 ? uThird : uSecond, edge(d - 0.085 * (0.62 + 0.38 * abs(cos(a * 2.5)))));
      c = mix(c, vec3(1.0, 0.58, 0.02), edge(d - 0.025));
    }
    if (uPrint == 6) { vec3 r = repeat_(p, 0.24); c = mix(c, r.z < 1.5 ? uSecond : uThird, edge(boltEdge(r.xy, 0.105))); }
    if (uPrint == 7) {
      vec3 r = repeat_(p, 0.235); vec2 q = r.xy;
      c = mix(c, vec3(1.0, 0.5, 0.14), edge(max(abs(q.x) - (q.y + 0.095) * 0.5, q.y - 0.005)));
      vec3 scoop = r.z < 0.5 ? vec3(1.0, 0.16, 0.38) : r.z < 1.5 ? vec3(1.0, 0.9, 0.68) : vec3(0.26, 0.09, 0.04);
      c = mix(c, scoop, edge(max(length(q - vec2(0.0, 0.025)) - 0.055, -q.y - 0.008)));
      c = mix(c, vec3(0.8, 0.02, 0.04), edge(length(q - vec2(0.0, 0.088)) - 0.017));
    }
    if (uPrint == 8) {
      if (sleeve) c = rainbow(down * 9.0);
      else if (leg) c = rainbow(-up * 6.5);
      else if (at.z > uDeep) {                              // one big rainbow across the chest
        float d = length(vec2(at.x / uTall, up - 0.36)), k = (0.36 - d) / 0.036;
        if (up > 0.36 && k > 0.0 && k < 6.0) c = rainbow(k);
      } else { vec3 r = repeat_(p, 0.2); c = mix(c, uSecond, edge(starEdge(r.xy, 0.07))); }
    }
    if (uPrint == 9) { vec2 q = 1.0 - 2.0 * vec2(edge(abs(fract(p.x / 0.2) - 0.5) * 0.2 - 0.05), edge(abs(fract(p.y / 0.2) - 0.5) * 0.2 - 0.05)); c = mix(c, uSecond, 0.5 + 0.5 * q.x * q.y); }
    return c;
  }`;

const linear = hex => new THREE.Color(hex);
// What goes with a colour: a print's main and second colours.
function partners(colour) {
  const pale = colour === 'white' || colour === 'yellow';
  return [linear(pale ? COLOURS.red : '#ffffff'), linear(colour === 'red' ? COLOURS.yellow : colour === 'yellow' ? COLOURS.blue : COLOURS.yellow)];
}

function clothMaterial(material, model) {
  const cloth = material.clone();
  if (cloth.map) cloth.map.colorSpace = THREE.NoColorSpace;     // light and shade, not a colour
  cloth.uniforms_ = {
    uDye: { value: new THREE.Color() }, uSecond: { value: new THREE.Color() }, uThird: { value: new THREE.Color() },
    uPrint: { value: 0 }, uShoe: { value: false }, uSkirt: { value: false }, ...model.userData.measures,
  };
  cloth.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, cloth.uniforms_);
    shader.vertexShader = `varying vec3 vOnBody; varying float vSleeve; uniform float uArm[${MOST_BONES}];\n` + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      vOnBody = position;
      vSleeve = 0.0;
      for (int i = 0; i < 4; i++) vSleeve += skinWeight[i] * uArm[int(skinIndex[i])];`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\n' + PRINTING)
      .replace('#include <map_fragment>', `
        float fold = 1.0;
        #ifdef USE_MAP
          fold = texture2D(map, vMapUv).r / 0.6;           // 0.6 is flat cloth (build_person.py NEUTRAL)
        #endif
        diffuseColor.rgb = printed() * pow(fold, 2.2);`);
  };
  cloth.customProgramCacheKey = () => 'dressing-room';
  return cloth;
}

// The first two squares of the trimmings' palette are the colour the player picks, and a darker one.
function trimmed(material) {
  const trim = material.clone(), canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const g = canvas.getContext('2d');
  g.drawImage(material.map.image, 0, 0, 64, 64);
  const map = new THREE.CanvasTexture(canvas);
  map.flipY = material.map.flipY;
  map.colorSpace = THREE.SRGBColorSpace;
  map.generateMipmaps = false;
  map.minFilter = map.magFilter = THREE.NearestFilter;
  trim.map = map;
  trim.paint = colour => {
    const dark = '#' + new THREE.Color(colour).multiplyScalar(0.5).getHexString();
    [colour, dark].forEach((c, i) => { g.fillStyle = c; g.fillRect(i * 8, 0, 8, 8); });
    map.needsUpdate = true;
  };
  return trim;
}

// Gets a freshly loaded model ready to be dressed. False if it has no wardrobe (the show trainers).
function prepare(model) {
  if (model.userData.pieces) return true;
  const meshes = [];
  model.traverse(o => { if (o.isMesh) meshes.push(o); });
  if (!meshes.some(o => o.material.name.startsWith('cloth '))) return false;
  model.updateMatrixWorld(true);
  const place = name => model.worldToLocal(model.getObjectByName(name).getWorldPosition(new THREE.Vector3()));
  const hips = place('hips'), neck = place('head'), shoulder = place('shoulderR'), hand = place('hand'), body = meshes.find(o => o.isSkinnedMesh);
  shoulder.x = Math.abs(shoulder.x); hand.x = Math.abs(hand.x);
  const arm = body.skeleton.bones.map(b => (ARM.test(b.name) ? 1 : 0));
  if (arm.length > MOST_BONES) throw new Error(`${arm.length} joints, room for ${MOST_BONES}`);
  // The middle of the trunk and of a leg, front to back: a print goes evenly round it.
  const middle = name => {
    const { geometry } = meshes.find(o => o.material.name === name);
    geometry.computeBoundingBox();
    return (geometry.boundingBox.min.z + geometry.boundingBox.max.z) / 2;
  };
  model.userData.measures = {
    uHip: { value: hips.y }, uTall: { value: neck.y - hips.y }, uDeep: { value: middle('cloth top_tee') }, uGround: { value: 0 },
    uLeg: { value: new THREE.Vector2(Math.abs(place('kneeR').x), middle('cloth bottom_trousers')) },
    uShoulder: { value: shoulder }, uWrist: { value: hand }, uArm: { value: [...arm, ...Array(MOST_BONES - arm.length).fill(0)] },
  };
  model.userData.pieces = meshes.map(mesh => {
    const [kind, name] = mesh.material.name.split(' ');
    if (kind === 'cloth' || kind === 'under') mesh.material = clothMaterial(mesh.material, model);
    if (kind === 'trim') mesh.material = trimmed(mesh.material);
    if (kind === 'skin') mesh.material.color.set(TAN);
    return { mesh, kind, name };
  });
  return true;
}

// Puts an outfit on a model. Models without a wardrobe are left as they are.
export function wear(model, outfit) {
  if (!prepare(model)) return;
  const on = pieces(outfit);
  for (const { mesh, kind, name } of model.userData.pieces) {
    if (kind === 'skin') {
      // 'skin tl|p' hides once a t or l garment and a p garment are both worn.
      mesh.visible = !name || !name.split('|').every(any => [...any].some(letter => on.has(LETTERS[letter])));
      continue;
    }
    if (kind !== 'cloth' && kind !== 'under' && kind !== 'trim') continue;      // hair, eyes...
    mesh.visible = on.has(name);
    const slot = name.split('_')[0], worn = outfit[slot] || outfit.shoes;
    if (kind === 'trim') { mesh.material.paint(COLOURS[worn.colour]); continue; }
    const u = mesh.material.uniforms_, [second, third] = partners(worn.colour);
    // Under a jacket or dungarees: a striped shirt. Socks are white.
    const shirt = kind === 'under' && slot === 'top';
    u.uDye.value.set(shirt || name === 'socks' ? '#f6f4ee' : COLOURS[worn.colour]);
    u.uSecond.value.copy(shirt ? linear(COLOURS[worn.colour === 'white' ? 'red' : worn.colour]) : second);
    u.uThird.value.copy(third);
    u.uPrint.value = shirt ? 1 : kind === 'cloth' && worn.print ? PRINTS.findIndex(p => p.id === worn.print) : 0;
    u.uShoe.value = name === 'shoes';
    u.uSkirt.value = name === 'bottom_skirt';
  }
}

const load = url => new Promise((done, failed) => new GLTFLoader().load(url, done, undefined, failed));

// The person on a turntable, in `box`. Resolves once they are standing there dressed, to
// { wear(outfit), face(behind), showing(), picture(), dispose() }; picture() is a small portrait as a data URL.
export async function dressingRoom(box, id, outfit) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: false });
  let gone = false, raf = 0;
  const dispose = () => {
    gone = true;
    cancelAnimationFrame(raf);
    removeEventListener('resize', fit);
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  };
  const scene = new THREE.Scene(), camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50), stand = new THREE.Group();
  const fit = () => {
    const w = box.clientWidth, h = box.clientHeight;
    if (!w || !h) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(w, h);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
  };
  try {
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.15;
    renderer.domElement.style.cssText = 'display:block;touch-action:none';
    scene.add(new THREE.HemisphereLight('#e8efff', '#8a7f78', 1.7), stand);
    for (const [colour, power, ...at] of [['#fff4e0', 2.6, 3, 5, 5], ['#ffffff', 1.1, -3, 2, 4], ['#9ec5ff', 1.6, -2, 4, -5]]) {
      const lamp = new THREE.DirectionalLight(colour, power);
      lamp.position.set(...at);
      scene.add(lamp);
    }
    const gltf = await load(new URL(`models/trainers/${id}.glb`, import.meta.url).href);
    if (gone) return null;
    const model = gltf.scene, bend = halfJoints(model);
    wear(model, outfit);
    model.traverse(o => {
      o.frustumCulled = false;
      if (o.isMesh && o.material.alphaTest > 0) o.material.alphaToCoverage = true;
    });
    stand.add(model);
    const tall = model.worldToLocal(model.getObjectByName('head').getWorldPosition(new THREE.Vector3())).y / 0.86;
    const mixer = new THREE.AnimationMixer(model);
    const clip = name => mixer.clipAction(THREE.AnimationClip.findByName(gltf.animations, name));
    clip('Idle').play();
    // Room above for balloons and hats, whatever is on: nobody jumps in size as they change.
    const frame = (near, height, turn) => {
      camera.position.set(0, tall * (height + 0.05), tall * near);
      camera.lookAt(0, tall * height, 0);
      stand.rotation.y = turn;
    };
    const FRONT = 0.35, BACK = Math.PI + 0.45;
    let turn = FRONT, goal = FRONT, last = performance.now(), held = null, spin = 0;
    const canvas = renderer.domElement;
    canvas.addEventListener('pointerdown', e => { held = e.clientX; canvas.setPointerCapture(e.pointerId); });
    canvas.addEventListener('pointermove', e => { if (held !== null) { goal = turn += (e.clientX - held) * 0.012; held = e.clientX; } });
    ['pointerup', 'pointercancel'].forEach(name => canvas.addEventListener(name, () => { held = null; }));
    const draw = () => {
      raf = requestAnimationFrame(draw);
      const now = performance.now(), dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      spin = Math.max(0, spin - dt * 1.6);
      turn += (goal - turn) * Math.min(1, dt * 7);
      mixer.update(dt);
      bend();
      frame(2.5, 0.6, turn + spin * spin * Math.PI * 2);
      renderer.render(scene, camera);
    };
    fit();
    box.appendChild(canvas);
    addEventListener('resize', fit);
    draw();
    return {
      wear(next) { wear(model, next); spin = spin || 1; },          // a twirl to show it off
      face(behind) { goal = behind ? BACK : FRONT; },
      showing: () => model.userData.pieces.filter(p => p.mesh.visible && p.name && p.kind !== 'skin').map(p => p.name),
      // Knees up, standing as they stand: on the cards it is thumbnail-sized.
      picture(near = 1.6, height = 0.7, from = FRONT) {
        const size = camera.aspect;
        mixer.setTime(0);
        bend();
        renderer.setPixelRatio(1);
        renderer.setSize(144, 144, false);
        camera.aspect = 1;
        camera.updateProjectionMatrix();
        frame(near, height, from);
        renderer.render(scene, camera);
        const url = canvas.toDataURL('image/png');
        camera.aspect = size;
        fit();
        return url;
      },
      dispose,
    };
  } catch (err) {
    dispose();
    throw err;
  }
}
