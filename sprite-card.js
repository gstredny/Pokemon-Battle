// A Pokemon's animated sprite standing inside the 3D scene: a card that turns
// to face the camera, lit by the place and casting a real shadow. Because it is
// in the scene, attacks fly in front of it and behind it like everything else.
// A GIF plays all its frames (gif-frames.js) and is rebuilt as a rounded, solid
// body with fur, scales or skin (sprite-relief.js). A kid's monster is a PNG:
// one frame, shown just as it was drawn, only shaded at its edges.
import * as THREE from './vendor/three.min.js';
import { decodeGif } from './gif-frames.js';
import { parts } from './sprite-parts.js';
import { hideOf, nameOf, Relief } from './sprite-relief.js';

const TINTS = { frozen: '#8fd4ff', burn: '#ffd0b8', poison: '#e6c4ff', sleep: '#c8cce0' };

const files = new Map();   // url -> Promise<{ width, height, frames }>

async function frames(url) {
  const bytes = await fetch(url).then(r => { if (!r.ok) throw new Error(`${url}: ${r.status}`); return r.arrayBuffer(); });
  if (/\.gif$/i.test(url)) { const gif = decodeGif(new Uint8Array(bytes)); gif.apart = parts(gif, nameOf(url)); return gif; }
  const bitmap = await createImageBitmap(new Blob([bytes]));
  const c = new OffscreenCanvas(bitmap.width, bitmap.height);
  const g = c.getContext('2d');
  g.drawImage(bitmap, 0, 0);
  return { width: bitmap.width, height: bitmap.height, frames: [{ pixels: g.getImageData(0, 0, bitmap.width, bitmap.height).data, delay: 1000 }] };
}

// The box of non-transparent pixels over every frame, so the Pokemon itself
// (not its padded canvas) is sized and stands on the ground.
function opaqueBox({ width, height, frames: all }) {
  let top = height, bottom = -1, left = width, right = -1;
  for (const { pixels } of all) {
    for (let i = 3; i < pixels.length; i += 4) {
      if (pixels[i] < 16) continue;
      const x = (i >> 2) % width, y = (i >> 2) / width | 0;
      if (y < top) top = y;
      if (y > bottom) bottom = y;
      if (x < left) left = x;
      if (x > right) right = x;
    }
  }
  return bottom < 0 ? { top: 0, bottom: height, left: 0, right: width } : { top, bottom: bottom + 1, left, right: right + 1 };
}

// Bending, breathing and the bulge of the body, worked out per corner of the card.
const MOVES = /* glsl */`
  #include <begin_vertex>
  float tall = transformed.y;
  #ifdef SOLID
    float bulge = texture2D(uSurface, uv).b;
    transformed.z += bulge * uDepth;
    transformed.x += transformed.x * bulge * uBreath;
    transformed.y += (tall - 0.35) * bulge * uBreath * 0.6;
  #endif
  transformed.x += uBend * tall * tall;
  transformed.y -= abs(uBend) * tall * tall * 0.25;`;

// A kid's picture: lit, but kept out of tone mapping with some of its own colour
// added back, so it stays as bright as the drawing; each texel is sampled flat
// and blended only across the one screen pixel at its edge, so it stays crisp.
// It is lit as if it bulged: near its outline the surface is taken to curve away.
// `uFlip` is -1 while the picture is mirrored.
function drawnMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ alphaTest: 0.5, roughness: 1, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0.35, toneMapped: false, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'uniform float uBend;\n' + shader.vertexShader.replace('#include <begin_vertex>', MOVES);
    shader.fragmentShader = 'uniform vec2 uSize;\nuniform float uFlip;\n' + shader.fragmentShader
      .replace('#include <normal_fragment_maps>', `
        #include <normal_fragment_maps>
        vec2 curve = vec2(0.0), shape = vec2(uSize.y / uSize.x, 1.0);
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 0.7854;
          vec2 way = vec2(cos(a), sin(a));
          curve -= way * (texture2D(map, vMapUv + way * shape * 0.028).a * 0.5 + texture2D(map, vMapUv + way * shape * 0.07).a * 0.35 + texture2D(map, vMapUv + way * shape * 0.13).a * 0.25);
        }
        normal = normalize(normal + vec3(curve.x * uFlip, curve.y, 0.0) * 0.42);`)
      .replace('#include <map_fragment>', `
        vec2 texel = vMapUv * uSize, seam = floor(texel + 0.5);
        texel = seam + clamp((texel - seam) / fwidth(texel), -0.5, 0.5);
        diffuseColor *= texture2D(map, texel / uSize);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance *= diffuseColor.rgb;');
  };
  return m;
}

// A Pokemon as a solid body, lit and toned like everything else in the place:
// the surface direction, height and shade come from its relief, and light
// catches the fuzz at its edges.
function solidMaterial(uniforms) {
  const m = new THREE.MeshStandardMaterial({ alphaTest: 0.5, roughness: 1, metalness: 0, emissive: '#ffffff', emissiveIntensity: 0.05, side: THREE.DoubleSide, shadowSide: THREE.DoubleSide });
  m.defines = { ...m.defines, SOLID: '' };
  m.alphaToCoverage = true;
  m.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = 'uniform sampler2D uSurface;\nuniform float uBend, uDepth, uBreath;\n' + shader.vertexShader.replace('#include <begin_vertex>', MOVES);
    shader.fragmentShader = 'uniform sampler2D uSurface, uMatter;\nuniform float uFlip, uSky, uFrost;\nvec4 surface, matter;\nvec3 fuzz;\n' + shader.fragmentShader
      .replace('#include <map_fragment>', `
        vec4 skin = texture2D(map, vMapUv);
        surface = texture2D(uSurface, vMapUv); matter = texture2D(uMatter, vMapUv);
        diffuseColor.rgb *= sRGBTransferEOTF(vec4(skin.rgb, 1.0)).rgb;
        // Frozen: its own colours show faintly through a coat of blue ice.
        float ice = uFrost * (1.0 - matter.b);
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.20, 0.52, 0.90) * (0.05 + pow(dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11)), 0.7)), ice * 0.72);
        diffuseColor.a *= skin.a;`)
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = roughness * mix(matter.r, 0.12, uFrost * 0.7);')
      .replace('#include <normal_fragment_maps>', `
        vec2 tilt = surface.rg * 2.0 - 1.0;
        vec3 across = normalize(vec3(normal.z, 0.0, -normal.x));
        normal = normalize(normal * sqrt(max(0.05, 1.0 - dot(tilt, tilt))) + across * tilt.x * uFlip + vec3(0.0, 1.0, 0.0) * tilt.y);
        fuzz = diffuseColor.rgb * pow(1.0 - clamp(normal.z, 0.0, 1.0), 2.0) * matter.a * 0.55 * (0.5 + 0.5 * normal.y);`)
      .replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = totalEmissiveRadiance * diffuseColor.rgb + fuzz + diffuseColor.rgb * matter.b * 1.6;')
      // Bellies and the undersides of chins see less of the sky.
      .replace('#include <aomap_fragment>', `
        float open = uSky * mix(0.45, 1.05, smoothstep(-0.75, 0.45, normal.y)) * surface.a, sun = mix(matter.g, 1.0, matter.b);
        reflectedLight.directDiffuse *= mix(vec3(sun), vec3(1.0), vec3(0.16, 0.07, 0.05)) * mix(1.0, surface.a, 0.5);   // a little light seeps red through skin
        reflectedLight.directSpecular *= sun;
        reflectedLight.indirectDiffuse *= open;
        reflectedLight.indirectSpecular *= open;`);
  };
  return m;
}

export class SpriteCard {
  static inBetweens = true;                  // battle3d.js turns this off on a slow phone
  // `renderer` rebuilds a GIF as a solid body; without one it stays a flat picture.
  static async load(url, renderer) {
    if (!files.has(url)) {
      // A phone can drop one request: ask once more, and never remember a failure.
      const got = frames(url).catch(() => new Promise(r => setTimeout(r, 700)).then(() => frames(url)));
      files.set(url, got);
      got.catch(() => files.delete(url));
    }
    return new SpriteCard(await files.get(url), /\.gif$/i.test(url) ? renderer : null, hideOf(url));
  }

  constructor(gif, renderer, hide) {
    this.gif = gif;
    this.box = opaqueBox(gif);
    this.canvas = document.createElement('canvas');
    this.canvas.width = gif.width;
    this.canvas.height = gif.height;
    this.ctx = this.canvas.getContext('2d');
    this.image = new ImageData(gif.width, gif.height);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.generateMipmaps = false;
    this.texture.minFilter = THREE.LinearFilter;
    this.moves = { uSize: { value: new THREE.Vector2(gif.width, gif.height) }, uFlip: { value: 1 }, uBend: { value: 0 }, uBreath: { value: 0 }, uDepth: { value: 0 }, uSurface: { value: null }, uMatter: { value: null }, uSky: { value: 1 }, uFrost: { value: 0 } };
    if (renderer) {
      this.relief = new Relief(renderer, gif.apart, gif.width, gif.height, hide);
      this.moves.uMatter.value = this.relief.matter;
      this.moves.uSurface.value = this.relief.surface;
      this.moves.uDepth.value = 0.24;
      this.material = solidMaterial(this.moves);
      this.material.map = this.relief.colour;
    } else {
      this.texture.colorSpace = THREE.SRGBColorSpace;
      this.material = drawnMaterial(this.moves);
      this.material.map = this.texture;
    }
    this.glow = this.material.emissiveIntensity;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, renderer ? 56 : 28, renderer ? 56 : 28).translate(0, 0.5, 0), this.material);
    this.mesh.castShadow = true;
    this.root = new THREE.Group();
    this.root.add(this.mesh);
    this.ends = gif.frames.reduce((a, f) => [...a, (a.at(-1) || 0) + f.delay], []);
    this.clock = 0;                          // where its own motion is, in ms; 0 is how it stands
    this.life = 0;                           // 0 standing still .. 1 moving
    this.wave = 0;
    this.shown = -1;
    this.paint(0);
  }

  paint(k) {
    this.image.data.set(this.gif.frames[k].pixels);
    this.ctx.putImageData(this.image, 0, 0);
    this.texture.needsUpdate = true;
    this.shown = k;
    this.fresh = true;
  }

  // A solid body is drawn anew for each frame of the animation and once more
  // halfway to the next, so it moves smoothly at twice the old rate.
  redraw(k, at, actor, camera) {
    const past = (at - (this.ends[k - 1] || 0)) / this.gif.frames[k].delay, half = SpriteCard.inBetweens && this.ends.length > 1 && past >= 0.5 ? 0.5 : 0;
    if (!this.fresh && half === this.half) return;
    this.sun ??= actor.scene.getObjectByProperty('isDirectionalLight', true);
    if (this.sun) {                          // where the sun is, seen from the card
      const turn = Math.atan2(camera.position.x - this.root.position.x, camera.position.z - this.root.position.z), { x, y, z } = this.sun.position.clone().sub(this.sun.target.position).normalize();
      this.relief.sun.set((x * Math.cos(turn) - z * Math.sin(turn)) * (actor.mirror ? -1 : 1), y, x * Math.sin(turn) + z * Math.cos(turn));
    }
    this.relief.update(k, (k + 1) % this.ends.length, half);
    this.half = half;
    this.fresh = false;
  }

  // The phone took the graphics chip away and gave it back empty.
  revive() { this.relief?.cover(); this.fresh = true; }

  // It stands perfectly still until it acts. Then its own motion plays from the
  // start, and runs quickly on or back, whichever is nearer, to how it stood.
  play(acting, ms) {
    const all = this.ends.at(-1);
    this.life = THREE.MathUtils.clamp(this.life + (acting ? ms : -ms) / 250, 0, 1);
    this.wave = this.life ? this.wave + ms : 0;
    if (acting) { this.clock = (this.clock + ms) % all; this.home = 0; return; }
    if (!this.clock) return;
    this.home ||= (this.clock < all / 2 ? -this.clock : all - this.clock) / 450;
    this.clock += this.home * ms;
    if (this.clock <= 0 || this.clock >= all) this.clock = this.home = 0;
  }

  // How far down the picture its feet are now, 0-1; null for flyers and pictures that do not move.
  foot() { return this.relief && !this.gif.apart.flies ? this.gif.apart(Math.max(0, this.shown)).foot / this.gif.height : null; }

  // Stand the card where the actor is: `worldH` metres for the whole canvas,
  // sunk by `drop` so the feet touch the ground, turned to the camera.
  follow(actor, camera, worldH, drop, dt) {
    const s = actor.scale;
    this.root.visible = actor.visible && s > 0.001;
    if (!this.root.visible) return;
    const frozen = actor.status === 'frozen';
    this.play(actor.acting, dt * 1000);
    const at = this.clock, k = this.ends.findIndex(end => at < end);
    if (k !== this.shown) this.paint(k);
    if (this.relief) this.redraw(k, at, actor, camera);
    // While it acts it breathes hard, and a picture that does not move by itself rocks with it.
    const alive = this.ends.length === 1 ? this.life : 0;
    const breath = 1 + alive * Math.sin(this.wave * 0.0062) * 0.018, sway = alive * Math.sin(this.wave * 0.0052) * 1.6;
    this.moves.uBreath.value = this.life * (0.5 - 0.5 * Math.cos(this.wave * 0.0054)) * 0.05;
    this.moves.uBend.value = (actor.mirror ? -1 : 1) * actor.bend + alive * Math.sin(this.wave * 0.0043) * 0.02;
    const w = worldH * this.gif.width / this.gif.height;
    this.root.position.copy(actor.pos).add(actor.offset);
    this.root.position.y += actor.rise - drop * s;
    this.root.rotation.set(0, Math.atan2(camera.position.x - this.root.position.x, camera.position.z - this.root.position.z) + actor.yaw, -THREE.MathUtils.degToRad(actor.rot + sway));
    this.mesh.scale.set(w * s * (actor.mirror ? -1 : 1) / (actor.squash * breath), worldH * s * actor.squash * breath, worldH * s);
    this.moves.uFlip.value = actor.mirror ? -1 : 1;
    this.moves.uSky.value = actor.scene.userData.skyOnFighters ?? 1;
    const bright = Number((/brightness\(([\d.]+)\)/.exec(actor.filter) || [])[1] || 1);
    this.material.emissiveIntensity = this.glow + (bright - 1) * 0.5;
    this.material.color.set(/sepia\(1\)/.test(actor.filter) ? '#ff7070' : /sepia/.test(actor.filter) ? '#ffc4b8' : (!frozen || !this.relief) && TINTS[actor.status] || '#ffffff');
    this.moves.uFrost.value = frozen ? 1 : 0;
    this.material.emissive.set(frozen ? '#bfe9ff' : '#ffffff');
    this.material.transparent = actor.opacity < 0.999;
    this.material.opacity = actor.opacity;
    this.material.alphaTest = 0.5 * Math.max(actor.opacity, 0.02);   // fade smoothly instead of vanishing at half
  }

  dispose() {
    this.gif.apart?.forget();
    this.root.parent?.remove(this.root);
    this.mesh.geometry.dispose();
    this.material.dispose();
    this.texture.dispose();
    this.relief?.dispose();
  }
}
