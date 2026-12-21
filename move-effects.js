// What each move looks like. A move has a type (its colours and matter: fire,
// water, leaves...) and a style (how it travels: a stream, a beam, a bolt from
// the sky, a charge at the foe...). `moveStyle` picks the style from the move's
// name, so Thunder strikes from above and Quick Attack is a dash; a kid's own
// move gets one from the words in its name. `travel` plays the flight and
// resolves when it arrives; `impact` is what happens to the target.
// On a miss the caller passes a `b` past the target, so the attack flies by.
import * as THREE from './vendor/three.min.js';
import { beam, breaker, burst, charge, dirt, discard, dust, fly, glowSprite, lightning, mark, ring, rubble, slash, stone, stream, trail } from './effect-kit.js';

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const rand = (a, b) => a + Math.random() * (b - a);
const onGround = p => V(p.x, 0.05, p.z);

// core: the hottest colour; main; deep: what it cools to. cell: the speck's picture (particles.js).
export const LOOKS = {
  fire: { core: '#ffe08a', main: '#ff7a14', deep: '#8a1500', cell: 'flame', smoke: '#2e2420', mark: 'scorch' },
  water: { core: '#e8fbff', main: '#3fa9ff', deep: '#0a4fae', cell: 'drop', mark: 'wet' },
  electric: { core: '#ffffff', main: '#ffe23a', deep: '#ff9d00', cell: 'spark', mark: 'scorch' },
  grass: { core: '#e4ffb0', main: '#5dd84a', deep: '#1e7a2a', cell: 'leaf' },
  ice: { core: '#ffffff', main: '#8fe6ff', deep: '#3a9be0', cell: 'flake', mark: 'frost', rubble: '#a8e8ff' },
  psychic: { core: '#ffe0f4', main: '#ff5cb8', deep: '#8a2be2', cell: 'dot' },
  ghost: { core: '#d8c0ff', main: '#8a4dff', deep: '#2a0a55', cell: 'smoke', smoke: '#1c0f30' },
  dragon: { core: '#e0e8ff', main: '#6f6bff', deep: '#2a1fb0', cell: 'smoke' },
  fighting: { core: '#fff0d8', main: '#ff6a3a', deep: '#a01808', cell: 'spark', mark: 'crack', rubble: '#8a7a64' },
  normal: { core: '#ffffff', main: '#f2ead8', deep: '#a09480', cell: 'spark' },
  rock: { core: '#f0dcb8', main: '#b8966a', deep: '#5a4632', cell: 'dot', smoke: '#8a7a64', mark: 'crack', rubble: '#85745c' },
  ground: { core: '#e8c890', main: '#a87a48', deep: '#5a3a1e', cell: 'dot', smoke: '#b08a58', mark: 'crack', rubble: '#a07a48' },
  poison: { core: '#f4c8ff', main: '#b84ae0', deep: '#5a1080', cell: 'drop', mark: 'ooze' },
  flying: { core: '#ffffff', main: '#cfe4ff', deep: '#8fb0e0', cell: 'feather' },
  bug: { core: '#f4ffb0', main: '#b4e02a', deep: '#5a7a08', cell: 'dot' },
  fairy: { core: '#ffffff', main: '#ff9ad5', deep: '#d04a9a', cell: 'star' },
  steel: { core: '#ffffff', main: '#cfdcec', deep: '#7890a8', cell: 'spark' },
  dark: { core: '#b49ae8', main: '#5a38a0', deep: '#120820', cell: 'smoke', smoke: '#140c20' },
};
const lookOf = type => LOOKS[type] || LOOKS.normal;

const STYLES = {
  dash: ['Quick Attack', 'Extreme Speed', 'Dragon Claw', 'Flare Blitz', 'Wild Charge', 'Superpower', 'Iron Tail', 'Drill Peck', 'Waterfall', 'Crunch', 'Dynamic Punch', 'Cross Chop', 'Megahorn', 'Outrage', 'Fire Punch', 'Body Slam', 'Seismic Toss', 'Iron Head', 'X-Scissor', 'Aerial Ace', 'Night Slash', 'Sky Attack', 'Struggle'],
  beam: ['Solar Beam', 'Ice Beam', 'Hydro Pump', 'Flash Cannon', 'Psystrike'],
  bolt: ['Thunder', 'Mega Shock', 'Thunder Squish', 'Thunder Spikes', 'Thunder Tweet'],
  orb: ['Shadow Ball', 'Aura Sphere', 'Focus Blast', 'Sludge Bomb', 'Moonblast', 'Lava Hug'],
  quake: ['Earthquake', 'Earth Power', 'Mud Quake'],
  wave: ['Surf', 'Sludge Wave', 'Sonic Wave', 'Heat Wave', 'Chilly Wave'],
  storm: ['Hurricane', 'Blizzard', 'Leaf Storm', 'Air Slash'],
  rockfall: ['Rock Slide', 'Stone Edge', 'Boulder Throw', 'Stealth Rock', 'Crystal Crash'],
  blast: ['Explosion'],
};
const NAMED = Object.fromEntries(Object.entries(STYLES).flatMap(([style, names]) => names.map(n => [n, style])));
const WORDS = [
  [/peck|kick|hug|dive|tail|slam|slap|swipe|whip|torpedo|tentacle|poke|flick|dash|hop|flap|grab|chomp|punch|bite|claw|bash|crash/i, 'dash'],
  [/quake/i, 'quake'], [/wave/i, 'wave'], [/storm|wind|gust/i, 'storm'], [/thunder|shock/i, 'bolt'], [/beam|cannon|ray/i, 'beam'], [/ball|bomb|sphere/i, 'orb'], [/boulder|rock/i, 'rockfall'],
];
export function moveStyle({ name = '' } = {}) {
  return NAMED[name] || WORDS.find(([words]) => words.test(name))?.[1] || 'stream';
}

// Things launched one after another from a to b.
async function volley(fx, a, b, count, gap, make, opts) {
  const flights = [];
  for (let i = 0; i < count; i++) {
    const obj = make(i);
    flights.push(fly(fx, obj, a, b.clone().add(V(rand(-0.3, 0.3), rand(-0.3, 0.3), rand(-0.3, 0.3))), opts).then(() => discard(obj)));
    await fx.timeline.wait(gap);
  }
  await flights[0];
}

const solid = (geo, color, extra = {}) => { const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color, roughness: 0.9, flatShading: true, ...extra })); m.castShadow = true; return m; };

// Water under pressure: a dense body, bright streaks round it and spray that hangs back.
function gush(fx, a, b, { duration, travel, arc = 0, wide = 1 }) {
  stream(fx, a, b, { duration, travel, rate: 150, spread: 0.12 * wide, arc, color: '#8fd0f8', end: '#3f98dc', size: 0.34 * wide, grow: 1.7, cell: 'smoke', pool: 'mix', strength: 0.85, spin: 4 });
  stream(fx, a, b, { duration, travel, rate: 170, spread: 0.3 * wide, arc, color: '#f4fcff', end: '#9fdcff', size: 0.42 * wide, grow: 1.4, cell: 'drop', pool: 'mix', strength: 0.95 });
  stream(fx, a, b, { duration, travel: travel * 1.25, rate: 46, spread: 0.75 * wide, arc: arc + 0.15, color: '#ffffff', end: '#cfeaf8', size: 0.28, grow: 3.6, cell: 'smoke', pool: 'mix', strength: 0.32, spin: 2 });
}

// The plain way each type attacks: what comes out of the Pokemon and flies across.
const STREAMS = {
  fire(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.6, travel: 0.42, rate: 34, spread: 0.7, color: '#3a2c26', end: '#141010', size: 0.5, grow: 3.4, cell: 'smoke', pool: 'mix', strength: 0.55, spin: 1.5 });
    stream(fx, a, b, { duration: 0.6, travel: 0.36, rate: 110, spread: 0.55 * p, color: '#ff8a1c', end: '#c02a00', size: 0.42 * p, grow: 4.6, cell: 'flame', spin: 2.5 });
    stream(fx, a, b, { duration: 0.6, travel: 0.32, rate: 70, spread: 0.25, color: '#fff6d0', end: '#ffa024', size: 0.3 * p, grow: 3.2, cell: 'flame', spin: 3 });
    stream(fx, a, b, { duration: 0.6, travel: 0.4, rate: 40, spread: 0.9, color: '#ffd070', end: '#ff5a00', size: 0.07, grow: 0.4, cell: 'dot' });
    return fx.timeline.wait(0.36);
  },
  water(fx, a, b, p) {
    gush(fx, a, b, { duration: 0.55, travel: 0.38, arc: 0.12, wide: 0.75 * p });
    return fx.timeline.wait(0.38);
  },
  async electric(fx, a, b, p) {
    burst(fx, a, { color: '#ffe23a', count: 14, speed: 4, life: 0.3, size: 0.3, cell: 'spark', spin: 9 });
    lightning(fx, a, b, { duration: 0.42, width: 0.09 * p });
    lightning(fx, a, b, { duration: 0.34, width: 0.05 * p, color: '#ffb020', forks: 1 });
    await fx.timeline.wait(0.12);
  },
  grass(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.42, rate: 80, spread: 0.55 * p, arc: 0.18, color: '#8aea5a', end: '#2a8a30', size: 0.34, grow: 1, cell: 'leaf', spin: 14, pool: 'mix' });
    stream(fx, a, b, { duration: 0.5, travel: 0.42, rate: 40, spread: 0.4, arc: 0.18, color: '#c8ff8a', size: 0.16 });
    return fx.timeline.wait(0.42);
  },
  async ice(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.4, rate: 90, spread: 0.6, color: '#e8fbff', end: '#6fc8f0', size: 0.22, grow: 1.4, cell: 'flake', spin: 5 });
    const shard = () => { const m = solid(new THREE.OctahedronGeometry(0.17 * p), '#bff4ff', { emissive: '#3aa9d8', emissiveIntensity: 0.6, roughness: 0.1 }); m.scale.set(0.55, 2.4, 0.55); return m; };
    await volley(fx, a, b, 7, 0.045, shard, { duration: 0.32, arc: 0.25, each: (k, m) => { m.lookAt(b); m.rotateX(Math.PI / 2); } });
  },
  async psychic(fx, a, b) {
    for (let i = 0; i < 6; i++) {
      ring(fx, V().lerpVectors(a, b, 0.12 + i * 0.17), { color: i % 2 ? '#ff5cb8' : '#b05cff', from: 0.25, to: 1.5, duration: 0.5, flat: false, width: 0.12 });
      await fx.timeline.wait(0.055);
    }
  },
  async ghost(fx, a, b, p) { await orb(fx, 'ghost', a, b, p); },
  async dragon(fx, a, b, p) {
    const head = glowSprite('#9a8cff', 1.1 * p);
    const stops = [0, Math.PI].map(turn => {
      let k = 0;
      return trail(fx, () => { k += 0.11; return head.position.clone().add(V(Math.sin(k * 3 + turn) * 0.42, Math.cos(k * 3 + turn) * 0.42, 0)); }, { color: turn ? '#ff7ad8' : '#5b8cff', end: '#2a1fb0', size: 0.55 * p, grow: 0.3, life: 0.45, every: 0.006, rise: 0 });
    });
    await fly(fx, head, a, b, { duration: 0.48, arc: 0.7 });
    stops.forEach(s => s());
    discard(head);
  },
  async normal(fx, a, b, p) {
    const s = glowSprite('#ffffff', 0.9 * p, 'star');
    const stop = trail(fx, () => s.position, { color: '#fff6dc', size: 0.4, cell: 'star', rise: 0 });
    await fly(fx, s, a, b, { duration: 0.3, arc: 0.3, each: (k, sp) => { sp.material.rotation = k * 9; } });
    stop();
    discard(s);
  },
  async rock(fx, a, b, p) {
    await volley(fx, a, b, 5, 0.07, () => stone('#a08c72', rand(0.2, 0.42) * p), { duration: 0.46, arc: 1.2, each: (k, m) => { m.rotation.x += 0.2; m.rotation.z += 0.15; } });
  },
  ground(fx, a, b, p) { return quake(fx, 'ground', a, b, p * 0.7); },
  poison(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.45, rate: 85, spread: 0.45, arc: 0.3, color: '#e08aff', end: '#6a1a90', size: 0.32 * p, grow: 1.2, cell: 'drop', pool: 'mix' });
    stream(fx, a, b, { duration: 0.5, travel: 0.45, rate: 40, spread: 0.3, arc: 0.3, color: '#b84ae0', size: 0.4, grow: 1.6, cell: 'smoke' });
    return fx.timeline.wait(0.45);
  },
  async flying(fx, a, b, p) {
    for (let i = 0; i < 4; i++) {
      const blade = new THREE.Mesh(new THREE.TorusGeometry(0.62 * p, 0.05, 5, 26, Math.PI * 0.8), new THREE.MeshBasicMaterial({ color: '#e8f4ff', transparent: true, opacity: 0.9, depthWrite: false }));
      fly(fx, blade, a, b, { duration: 0.3, arc: rand(-0.2, 0.5), each: (k, m) => { m.rotation.z += 0.5; m.material.opacity = 0.9 - k * 0.5; } }).then(() => discard(blade));
      await fx.timeline.wait(0.05);
    }
    stream(fx, a, b, { duration: 0.25, travel: 0.34, rate: 60, spread: 0.7, color: '#ffffff', size: 0.34, cell: 'feather', spin: 8, pool: 'mix' });
    await fx.timeline.wait(0.12);
  },
  bug(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.46, rate: 110, spread: 0.8 * p, arc: 0.12, color: '#e8ff7a', end: '#7aa010', size: 0.2, grow: 1.1 });
    stream(fx, a, b, { duration: 0.4, travel: 0.34, rate: 40, spread: 0.2, color: '#f4ffb0', size: 0.3, grow: 0.3, cell: 'spark' });
    return fx.timeline.wait(0.4);
  },
  fairy(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.45, rate: 75, spread: 0.6 * p, arc: 0.22, color: '#ffffff', end: '#ff6ac0', size: 0.36, grow: 0.7, cell: 'star', spin: 7 });
    stream(fx, a, b, { duration: 0.5, travel: 0.45, rate: 60, spread: 0.4, arc: 0.22, color: '#ff9ad5', size: 0.2 });
    return fx.timeline.wait(0.45);
  },
  async steel(fx, a, b, p) {
    const shard = () => solid(new THREE.TetrahedronGeometry(0.26 * p), '#eef4fa', { metalness: 0.7, roughness: 0.2, emissive: '#8aa0b8', emissiveIntensity: 0.4 });
    await volley(fx, a, b, 7, 0.045, shard, { duration: 0.3, arc: 0.25, each: (k, m) => { m.rotation.x += 0.4; m.rotation.y += 0.3; } });
  },
  dark(fx, a, b, p) {
    stream(fx, a, b, { duration: 0.5, travel: 0.38, rate: 60, spread: 0.6, color: '#2a1840', end: '#0a0414', size: 0.5 * p, grow: 2.6, cell: 'smoke', pool: 'mix', strength: 0.8, spin: 3 });
    stream(fx, a, b, { duration: 0.5, travel: 0.36, rate: 50, spread: 0.3, color: '#a07aff', end: '#3a1a7a', size: 0.26 });
    return fx.timeline.wait(0.38);
  },
};
STREAMS.fighting = STREAMS.normal;

// A ball of the type's energy that swells, flies and drags a tail.
async function orb(fx, type, a, b, p) {
  const l = lookOf(type);
  const ball = new THREE.Group();
  ball.add(new THREE.Mesh(new THREE.SphereGeometry(0.26 * p, 18, 14), new THREE.MeshBasicMaterial({ color: type === 'ghost' || type === 'dark' ? '#1a0a30' : l.main })), glowSprite(l.main, 1.5 * p), glowSprite(l.core, 0.65 * p));
  const stop = trail(fx, () => ball.position, { color: l.main, end: l.deep, size: 0.55 * p, grow: 0.2, life: 0.45, every: 0.008, rise: 0.3, cell: l.cell === 'smoke' || l.cell === 'flame' ? l.cell : 'dot', spread: 0.16 });
  await fly(fx, ball, a, b, { duration: 0.46, arc: 0.35, ease: t => t * t * 0.6 + t * 0.4, each: k => { ball.position.x += Math.sin(k * 16) * 0.1; ball.children[1].material.rotation += 0.2; ball.scale.setScalar(1 + Math.sin(k * 40) * 0.08); } });
  stop();
  discard(ball);
}

// The ground heaves and splits in a line toward the target: slabs of it are
// shoved up and fall back, throwing dirt.
async function quake(fx, type, a, b, p) {
  const l = lookOf(type), n = 8, across = V().subVectors(b, a).setY(0).normalize().applyAxisAngle(V(0, 1, 0), Math.PI / 2);
  for (let i = 1; i <= n; i++) {
    const mid = V().lerpVectors(a, b, i / n).setY(0), tall = (0.55 + i * 0.09) * p;
    for (const way of i % 2 ? [-1, 1] : [1, -1]) {
      const slab = stone(l.rubble || '#8a6a48'), at = mid.clone().addScaledVector(across, way * rand(0.12, 0.34)), h = tall * rand(0.7, 1.15), fat = rand(0.24, 0.42) * p, lean = way * rand(0.2, 0.55);
      slab.rotation.set(lean * across.z, rand(0, 6), -lean * across.x, 'YXZ');
      fx.scene.add(slab);
      fx.timeline.tween(rand(0.7, 0.95), k => {
        const up = k < 0.16 ? Math.sin(k / 0.16 * Math.PI / 2) : 1 - Math.pow((k - 0.16) / 0.84, 2);
        slab.scale.set(fat, h, fat * 0.7);
        slab.position.set(at.x, h * (up * 0.95 - 0.92), at.z);
      }).then(() => discard(slab));
    }
    dirt(fx, mid, { color: l.deep, dust: l.smoke || '#b08a58', count: 12, speed: 3.6 * p });
    if (i % 3 === 0) { mark(fx, mid, 'crack', 0.9 * p, 4); rubble(fx, mid, { color: l.rubble || '#8a7a64', count: 4, speed: 3.4, size: 0.12 }); }
    fx.shake(0.45 * p);
    await fx.timeline.wait(0.045);
  }
}

const TRAVEL = {
  stream: (fx, type, a, b, p) => (STREAMS[type] || STREAMS.normal)(fx, a, b, p),
  orb,
  quake,
  async beam(fx, type, a, b, p) {
    const l = lookOf(type);
    if (type === 'water') {
      await charge(fx, a, l.main, { time: 0.22, count: 14 });
      fx.shake(0.45);
      gush(fx, a, b, { duration: 0.6, travel: 0.24, wide: 1.7 * p });
      beam(fx, a, b, { color: l.main, core: l.core, width: 0.17 * p, duration: 0.6, wobble: 0.25 });
      return fx.timeline.wait(0.24);
    }
    await charge(fx, a, l.main, { time: 0.3, count: 26 });
    fx.shake(0.35);
    const { landed } = beam(fx, a, b, { color: l.main, core: l.core, width: 0.34 * p, duration: 0.62 });
    stream(fx, a, b, { duration: 0.5, travel: 0.3, rate: 80, spread: 0.45, color: l.core, end: l.main, size: 0.22, grow: 1.2, cell: l.cell === 'leaf' ? 'dot' : l.cell });
    await landed;
  },
  // Clouds of light gather overhead, then it comes straight down.
  async bolt(fx, type, a, b, p) {
    const l = lookOf(type), top = V(b.x + 0.5, 9, b.z - 0.5);
    charge(fx, a, l.main, { time: 0.25 });
    for (let i = 0; i < 12; i++) fx.particles.add.emit(V(b.x + rand(-1.4, 1.4), rand(4.6, 6), b.z + rand(-1, 1)), V(rand(-0.4, 0.4), 0, 0), { color: l.main, end: l.deep, size: 0.9, grow: 1.6, life: 0.5, cell: 'smoke', strength: 0.5 });
    await fx.timeline.wait(0.28);
    lightning(fx, top, b, { duration: 0.4, width: 0.17 * p, jag: 1.3, color: l.main, forks: 3 });
    fx.timeline.wait(0.09).then(() => lightning(fx, V(b.x - 1, 9, b.z), b, { duration: 0.3, width: 0.09 * p, jag: 1.4, color: l.deep }));
    await fx.timeline.wait(0.04);
  },
  // A wave of water, sludge or slush breaks over the target. Heat and sound have
  // no wall: a front of flames, or rings of pressed air.
  async wave(fx, type, a, b, p) {
    const l = lookOf(type), way = V().subVectors(b, a).setY(0).normalize(), side = V(-way.z, 0, way.x);
    const start = onGround(a).addScaledVector(way, 0.2), end = onGround(b).addScaledVector(way, 0.7), at = V();
    const wet = ['water', 'poison', 'ice', 'ground', 'grass'].includes(type), hot = type === 'fire';
    if (!wet && !hot) { await STREAMS.psychic(fx, a, b); return; }
    const wall = wet && breaker({ ...(type === 'water' ? { deep: '#0f4f78', main: '#4aa6cc' } : { deep: l.deep, main: l.main }), foam: type === 'poison' ? '#e6b0f6' : '#ffffff' });
    if (wall) { wall.rotation.y = Math.atan2(way.x, way.z); fx.scene.add(wall); }
    const roll = fx.timeline.tween(0.66, k => {
      at.lerpVectors(start, end, k);
      const up = Math.sin(Math.min(k * 1.15, 1) * Math.PI * 0.6) * (k > 0.78 ? 1 - (k - 0.78) / 0.22 * 0.75 : 1);
      if (wall) {
        wall.position.copy(at);
        wall.scale.set(0.75 + up * 0.35, 0.25 + up * 1.75 * p, 0.6 + up * 0.7);
        wall.material.opacity = 0.86 * (k > 0.78 ? (1 - k) / 0.22 : 1);
      }
      for (let i = 0; i < 5; i++) {
        const s = rand(-1.8, 1.8), near = 1 - Math.abs(s) / 2.6, tall = (0.25 + up * 1.75 * p) * near;
        const q = at.clone().addScaledVector(side, s).addScaledVector(way, rand(0.1, 0.6));
        const v = way.clone().multiplyScalar(rand(2, 5)).setY(rand(0.4, 2.6));
        if (hot) fx.particles.add.emit(q.setY(rand(0.1, tall)), v, { color: l.main, end: l.deep, size: rand(0.4, 0.8), grow: 2, life: 0.55, gravity: -3, cell: 'flame', spin: 2, strength: 0.7 });
        else {
          fx.particles.mix.emit(q.setY(tall * rand(0.8, 1)), v, { color: l.core, end: l.main, size: rand(0.2, 0.42), grow: 1.1, life: 0.6, gravity: 9, cell: l.cell });
          if (i < 3) fx.particles.mix.emit(q.setY(i ? tall * 0.9 : 0.15), v.multiplyScalar(0.5), { color: '#ffffff', end: l.core, size: 0.35, grow: 2.6, life: 0.6, gravity: 2, cell: 'smoke', spin: 2, strength: 0.4 });
        }
      }
    });
    if (wall) roll.then(() => discard(wall));
    await fx.timeline.wait(0.5);
  },
  // A whirlwind of the type's matter closes round the target.
  async storm(fx, type, a, b, p) {
    const l = lookOf(type), at = onGround(a), start = onGround(a), end = onGround(b);
    const pool = fx.particles[['ice', 'electric', 'fire'].includes(type) ? 'add' : 'mix'];
    let spinning = 0;
    fx.effects.push(dt => {
      spinning += dt;
      const k = Math.min(spinning / 0.5, 1);
      at.lerpVectors(start, end, k);
      for (let i = 0; i < 6; i++) {
        const h = Math.random() ** 0.8 * 3.4, r = (0.35 + h * 0.36) * p, turn = spinning * 13 + i * 1.05 + h;
        const q = V(at.x + Math.cos(turn) * r, h, at.z + Math.sin(turn) * r);
        pool.emit(q, V(-Math.sin(turn) * 5, 1.2, Math.cos(turn) * 5), { color: i % 2 ? l.core : l.main, end: l.deep, size: rand(0.2, 0.45), life: 0.35, cell: i % 3 ? l.cell : 'smoke', spin: 9, strength: 0.8 });
      }
      return spinning < 0.95;
    });
    await fx.timeline.wait(0.52);
  },
  // Boulders drop out of the sky.
  async rockfall(fx, type, a, b, p) {
    const l = lookOf(type), n = 6;
    dust(fx, a, { color: l.smoke || '#8a7a64', count: 8, speed: 1.5 });
    for (let i = 0; i < n; i++) {
      const land = V(b.x + rand(-0.9, 0.9), 0.3, b.z + rand(-0.6, 0.6));
      const boulder = stone(l.rubble || '#94826a', rand(0.36, 0.68) * p);
      fly(fx, boulder, V(land.x - 1.2, 7.5, land.z - 0.8), land, { duration: 0.34, arc: 0, ease: t => t * t, each: (k, m) => { m.rotation.x += 0.17; m.rotation.y += 0.12; } }).then(() => {
        discard(boulder);
        dirt(fx, land, { color: l.deep, dust: l.smoke || '#8a7a64', count: 12, speed: 3.4 });
        rubble(fx, land, { color: l.rubble || '#85745c', count: 4, speed: 3, size: 0.11 });
        fx.shake(0.6 * p);
      });
      await fx.timeline.wait(0.065);
    }
    await fx.timeline.wait(0.06);
  },
  // Everything goes white at the attacker's own feet and rolls outward.
  async blast(fx, type, a, b) {
    await charge(fx, a, '#ffd080', { time: 0.5, radius: 2.2, count: 60 });
    fx.flash(a, '#fff0c0', 7, 0.8);
    fx.shake(2.2);
    burst(fx, a, { color: '#ffc050', end: '#8a1500', count: 80, speed: 9, life: 0.95, size: 0.8, grow: 2.8, cell: 'flame', spin: 2 });
    burst(fx, a, { color: '#3a2e28', end: '#1a1614', count: 40, speed: 5, life: 1.5, size: 0.9, grow: 3, cell: 'smoke', pool: 'mix', strength: 0.75, gravity: -0.6 });
    ring(fx, onGround(a), { color: '#ffe0a0', to: 9, duration: 0.7, width: 0.12 });
    rubble(fx, a, { count: 22, speed: 6.5, size: 0.2 });
    mark(fx, a, 'scorch', 2.8, 8);
    await fx.timeline.wait(0.16);
  },
};

// Plays the flight of a move that is thrown, not run in with; resolves when it lands.
export const travel = (fx, type, style, a, b, power = 1) => (TRAVEL[style] || TRAVEL.stream)(fx, type, a, b, power);

// How hard the camera shakes when a type lands (1 is a normal hit).
export const SHAKE = { rock: 1.5, ground: 1.7, fighting: 1.4, dragon: 1.3, electric: 1.15, steel: 1.2 };

// The hit itself: a flash of the type's colours, its own finishing touch, a mark
// on the ground and rubble if it is that kind of blow. `power` about 0.5 to 1.8.
export function impact(fx, type, at, { power = 1, style = 'stream', big = false } = {}) {
  const l = lookOf(type), low = onGround(at), n = k => Math.round(k * power * (big ? 1.4 : 1));
  const glowCell = l.cell === 'leaf' || l.cell === 'feather' || l.cell === 'drop' ? 'dot' : l.cell;
  const earth = type === 'rock' || type === 'ground';   // stone and dirt fly; they do not shine
  burst(fx, at, { color: l.core, end: l.main, count: n(earth ? 6 : 18), speed: 6 * power, life: 0.35, size: 0.34, grow: 0.3, cell: 'spark', spin: 6 });
  if (earth) dirt(fx, low, { color: l.deep, dust: l.smoke, count: n(36), speed: 5.5 * power });
  else burst(fx, at, { color: l.main, end: l.deep, count: n(type === 'water' ? 6 : 24), speed: 3.6 * power, life: 0.6, size: 0.42, grow: 1.5, cell: glowCell, spin: 4 });
  if (!earth) ring(fx, at, { color: l.main, to: 2.2 * power, flat: false, duration: 0.32, width: 0.1 });
  if (style === 'dash') { slash(fx, at, { color: l.core, count: big ? 4 : 3, size: 1.1 + power * 0.35 }); dust(fx, low, { count: n(12) }); }
  if (big) ring(fx, low, { color: l.core, to: 4.6 * power, duration: 0.55, width: 0.08, strength: 0.8 });
  if (l.mark) mark(fx, low, l.mark, (l.mark === 'crack' ? 1.5 : 1.25) * Math.min(1.5, power));
  if (l.rubble) rubble(fx, low, { color: l.rubble, count: n(9), speed: 3.6 * power, size: type === 'ice' ? 0.1 : 0.14, shiny: type === 'ice' });
  if (l.smoke) burst(fx, at, { color: l.smoke, count: n(10), speed: 1.8, life: 1.1, size: 0.6, grow: 2.6, gravity: -0.8, cell: 'smoke', pool: 'mix', strength: 0.55, spin: 1 });

  if (type === 'fire') {
    burst(fx, at, { color: '#ff9a28', end: '#8a1500', count: n(24), speed: 2.2, up: 0.9, life: 0.9, size: 0.6, grow: 2.2, gravity: -3, cell: 'flame', spin: 2, strength: 0.8 });
    burst(fx, at, { color: '#ffd070', end: '#ff4a00', count: n(26), speed: 5, up: 0.8, life: 1.1, size: 0.07, grow: 0.5, gravity: 3, drag: 1.2 });
  }
  if (type === 'water') { burst(fx, at, { color: '#ffffff', end: '#8fd0f8', count: n(54), speed: 6, up: 0.8, life: 0.8, size: 0.4, grow: 0.7, gravity: 12, drag: 0.4, cell: 'drop', pool: 'mix' }); burst(fx, at, { color: '#ffffff', end: '#cfeaf8', count: n(16), speed: 2.6, life: 0.7, size: 0.5, grow: 2.6, gravity: 1, cell: 'smoke', pool: 'mix', strength: 0.45, spin: 2 }); ring(fx, low, { color: '#8fd4ff', to: 3 * power, duration: 0.6 }); }
  if (type === 'electric') for (let i = 0; i < 3; i++) lightning(fx, at, V(at.x + rand(-1.6, 1.6), rand(0, 2.8), at.z + rand(-1, 1)), { duration: 0.32, width: 0.05, jag: 0.4, forks: 1 });
  if (type === 'grass') burst(fx, at, { color: '#7ae05a', end: '#2a7a2a', count: n(22), speed: 3.4, life: 1.2, size: 0.34, grow: 0.9, gravity: 2, drag: 2, cell: 'leaf', spin: 10, pool: 'mix' });
  if (type === 'flying') burst(fx, at, { color: '#ffffff', end: '#c8d8f0', count: n(14), speed: 3, life: 1.4, size: 0.36, grow: 1, gravity: 1, drag: 2.4, cell: 'feather', spin: 5, pool: 'mix' });
  if (type === 'poison') burst(fx, at, { color: '#e08aff', end: '#6a1a90', count: n(26), speed: 3.8, up: 0.7, life: 0.9, size: 0.26, grow: 1.1, gravity: 8, drag: 0.6, cell: 'drop', pool: 'mix' });
  if (type === 'psychic') [0, 0.08, 0.16].forEach(t => fx.timeline.wait(t).then(() => ring(fx, at, { color: t ? '#b05cff' : '#ff5cb8', to: 2.8 * power, flat: false, duration: 0.5, width: 0.08 })));
  if (type === 'ghost' || type === 'dark') burst(fx, at, { color: l.main, end: l.deep, count: n(20), speed: 1.6, life: 1.2, size: 0.6, grow: 1.8, gravity: -2, cell: 'smoke', spin: 2 });
}

// A dizzy ring of stars circling over a fainted Pokemon's head.
export function dizzy(fx, at, duration = 1.2) {
  const stars = [0, 1, 2, 3].map(() => { const s = glowSprite('#ffe066', 0.35, 'star'); fx.scene.add(s); return s; });
  return fx.timeline.tween(duration, k => {
    stars.forEach((s, i) => {
      const a = k * Math.PI * 4 + i * Math.PI / 2;
      s.position.set(at.x + Math.cos(a) * 0.6, at.y + Math.sin(k * Math.PI * 2) * 0.1, at.z + Math.sin(a) * 0.6);
      s.material.opacity = k < 0.8 ? 1 : (1 - k) / 0.2;
      s.material.rotation = a;
    });
  }).then(() => stars.forEach(discard));
}

// What a hurt or sleeping Pokemon gives off for as long as it lasts. Called a
// few times a second with its middle point, its height and the seconds gone by.
export function ailment(fx, status, at, tall) {
  const near = (w = 0.5) => V(at.x + rand(-w, w) * tall * 0.5, at.y + rand(-0.4, 0.4) * tall, at.z + 0.15);
  if (status === 'burn') { fx.particles.add.emit(near(), V(0, 1.3, 0), { color: '#ffb03a', end: '#a01c00', size: 0.34, grow: 1.3, life: 0.6, cell: 'flame', spin: 3 }); if (Math.random() < 0.3) fx.particles.mix.emit(near(), V(0, 1.2, 0), { color: '#3a302c', size: 0.3, grow: 2.4, life: 1, cell: 'smoke', strength: 0.35 }); }
  if (status === 'poison') fx.particles.mix.emit(near(), V(rand(-0.2, 0.2), 0.8, 0), { color: '#d070ff', end: '#7a20a8', size: rand(0.12, 0.26), grow: 1.3, life: 0.9, cell: 'drop' });
  if (status === 'paralysis' && Math.random() < 0.35) { const p = near(0.6); lightning(fx, p, V(p.x + rand(-0.6, 0.6), p.y + rand(-0.5, 0.5), p.z), { duration: 0.14, width: 0.03, jag: 0.25, forks: 0 }); }
  if (status === 'frozen' && Math.random() < 0.6) fx.particles.add.emit(near(0.6), V(0, -0.25, 0), { color: '#e8fbff', end: '#8fd8ff', size: 0.2, grow: 0.4, life: 1, cell: 'flake', spin: 1 });
}
