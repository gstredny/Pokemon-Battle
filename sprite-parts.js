// Takes a cartoon sprite apart. A GIF's few colours hold four things at once:
// what colour the body really is, light and dark painted on as flat bands, the
// black outlines, and the eyes and mouth. Real skin has only the first and the
// last, and the battlefield brings its own light. So each frame becomes:
//   body  - rgb: the body's true colour with the outlines filled in, a: 255 solid,
//           200 burning, 0 nothing there
//   marks - r: an outline ran here (all the way for an eyelid), b: how light the artist painted it beside
//           its true colour (128 = the same, dark round an eye), a: 0. In an eye, a line-drawn
//           mouth or a grin, instead: rgb: its own colour, a: 255
// Plain arithmetic on arrays, so tests can run it without a browser.

const toLinear = v => { v /= 255; return v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
// Oklab: lightness, then two numbers for hue that match how eyes tell colours apart.
export function lab(r, g, b) {
  const R = toLinear(r), G = toLinear(g), B = toLinear(b);
  const l = Math.cbrt(0.4122214708 * R + 0.5363325363 * G + 0.0514459929 * B), m = Math.cbrt(0.2119034982 * R + 0.6806995451 * G + 0.1073969566 * B), s = Math.cbrt(0.0883024619 * R + 0.2817188376 * G + 0.6299787005 * B);
  return [0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s, 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s, 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s];
}

const INK = 56;            // a colour no channel of which is brighter than this is black

// Shadow shades the artist bent so far toward another hue that they look like a
// second paint: 'dark,dark>true colour'.
const SAME = {
  chansey: 'ada573,736b4a>e7debd ffffff>ffffff', charizard: 'ce5242,843118>ef8429 efb55a>efde7b', flareon: 'd64252,732118,a54252>f7734a c6a56b,debd8c>ffefa5',
  dragonite: 'de7339,9c5a4a,5a3921,f7bd5a>ef9c39 ad8c42,efbd8c>ffefbd', snorlax: 'e7c6ad,f7d6bd>f7e7bd a57352>634221 103942,73a5bd,528cad>315a7b',
  aerodactyl: 'adadd6,cecee7>9484a5 31186b>524273', clefable: 'ef9494,8c4a52>ffc6b5', gengar: '5a4a9c,4a294a>9473b5', nidoking: '5a296b,de94f7>a55294',
  mewtwo: '393952>ded6e7', mew: '5a2952>ffb5d6', pikachu: 'de9400>f7e752', arcanine: '634221,846b63>c6a573', tauros: '39394a,9c9cad>6b6b84',
};
// Colours that are fire. The ones after the bar are fire only right beside those before it.
const FIRE = { charizard: 'ffd610 f7a510 | e74210', moltres: 'd60808 ef6339 ffef63 ffa54a' };
// Black that is part of the animal, not a thick bit of outline.
const STRIPED = ['arcanine', 'machamp', 'zapdos'];
// Where the eyes are in the first frame (and a mouth drawn with bare lines, and
// Gengar's grin): left,top,right,bottom in the sprite's pixels. The later frames
// are searched for the same little picture, so the eyes are followed as it moves.
const FACES = {
  aerodactyl: '33,40,36,41', alakazam: '36,25,39,27 44,25,49,28', arcanine: '11,16,14,19', articuno: '30,31,33,33', blastoise: '24,13,28,16 14,15,15,18',
  chansey: '22,10,22,12 28,10,28,12 23,14,27,16', charizard: '9,49,12,51', clefable: '20,16,20,18 27,16,27,18 20,20,26,22', ditto: '16,10,16,10 23,11,23,11 15,13,24,14',
  dragonite: '24,17,27,21', exeggutor: '29,36,33,38 22,36,24,38 41,33,45,34 24,41,33,43', flareon: '11,32,15,35 4,32,5,34', gengar: '24,32,28,37 37,30,42,36 24,39,46,46',
  golem: '31,25,33,28 42,27,43,28', gyarados: '22,48,26,52 13,53,14,54', jolteon: '7,18,11,21 1,17,2,19', lapras: '16,15,20,18', machamp: '22,20,23,21 28,21,31,22',
  mew: '14,24,18,27', mewtwo: '28,16,32,19', moltres: '40,55,42,58', nidoking: '27,23,29,26', pikachu: '17,13,20,16 8,14,9,16', rhydon: '26,22,30,25', scyther: '16,29,18,32',
  snorlax: '26,23,30,24 37,22,43,23 30,26,39,29', tauros: '15,30,17,33', vaporeon: '26,19,28,22 19,20,19,22', venusaur: '16,46,19,50 42,45,46,50', zapdos: '37,17,41,19',
};
const FLIES = ['aerodactyl', 'articuno', 'moltres', 'zapdos', 'mew', 'gyarados'];

// Shades of one paint: the same hue, lighter and darker. Each colour of the
// sprite is given the true colour of its paint, the shade that covers most.
export function paints(gif, name = '') {
  const same = new Map((SAME[name] || '').split(' ').filter(Boolean).flatMap(set => { const [from, to] = set.split('>'); return from.split(',').map(c => [parseInt(c, 16), parseInt(to, 16)]); }));
  const fire = (FIRE[name] || '').split('|').map(set => set.split(' ').filter(Boolean).map(c => parseInt(c, 16)));
  const count = new Map();
  for (const { pixels } of gif.frames) for (let i = 0; i < pixels.length; i += 4) {
    if (pixels[i + 3] < 128) continue;
    const key = pixels[i] << 16 | pixels[i + 1] << 8 | pixels[i + 2];
    count.set(key, (count.get(key) || 0) + 1);
  }
  const colours = [...count].sort((a, b) => b[1] - a[1]).map(([key, n]) => {
    const rgb = [key >> 16, key >> 8 & 255, key & 255], [L, a, b] = lab(...rgb), chroma = Math.hypot(a, b);
    return { key, n, rgb, L, a, b, chroma, ink: Math.max(...rgb) < INK };
  });
  const families = [];
  for (const c of colours) {
    if (c.ink || same.has(c.key) || fire.flat().includes(c.key)) continue;
    let best = null, near = 1;
    for (const f of families) {
      const h = f[0], grey = Math.min(c.chroma, h.chroma) < 0.035, dL = Math.abs(c.L - h.L);
      // Greys go by lightness alone; colours by hue, which bends a little as a shade darkens.
      const turn = Math.acos(Math.min(1, (c.a * h.a + c.b * h.b) / Math.max(1e-6, c.chroma * h.chroma)));
      const gap = grey ? (Math.max(c.chroma, h.chroma) < 0.06 ? dL / 0.3 : 9) : turn / 0.42 + Math.abs(c.chroma / c.L - h.chroma / h.L) / 0.32 + dL / 0.75;
      if (gap < near) { near = gap; best = f; }
    }
    if (best) best.push(c); else families.push([c]);
  }
  for (const c of colours) {
    const home = same.has(c.key) && families.find(f => f.some(d => d.key === same.get(c.key)));
    if (home) home.push(c); else if (same.has(c.key)) families.push([c]);
  }
  const map = new Map();
  families.forEach((f, id) => {
    // The true colour leans to the lit shades: the dark ones are shadow.
    let n = 0; const sum = [0, 0, 0];
    f.forEach(c => { const w = c.n * c.L ** 3; n += w; c.rgb.forEach((v, i) => { sum[i] += v * w; }); });
    const rgb = sum.map(v => v / n), L = lab(...rgb)[0];
    f.forEach(c => map.set(c.key, { id, rgb, shade: Math.min(255, Math.round(128 * c.L / L)), L: c.L }));
  });
  colours.filter(c => c.ink).forEach(c => map.set(c.key, { id: -1, rgb: c.rgb, shade: 128, L: c.L }));
  colours.filter(c => fire.flat().includes(c.key)).forEach((c, i) => map.set(c.key, { id: 100 + i, rgb: c.rgb, shade: 128, L: c.L, fire: fire[0].includes(c.key) ? 2 : 1 }));
  return map;
}

// Returns a function that takes frame k apart, once, when it is first shown.
export function parts({ width, height, frames }, name = '') {
  const colours = paints({ frames }, name), size = width * height, seen = new Int32Array(size), queue = new Int32Array(size), done = [];
  const faces = (FACES[name] || '').split(' ').filter(Boolean).map(r => r.split(',').map(Number)), roam = FLIES.includes(name) ? 28 : 18;
  let run = 0;
  return Object.assign(k => (done[k] ??= apart(frames[k])), { width, height, flies: FLIES.includes(name), forget: () => { done.length = 0; } });

  function apart({ pixels }) {
    run++;
    const body = new Uint8Array(size * 4), marks = new Uint8Array(size * 4), id = new Int16Array(size).fill(-2), look = new Array(size);
    let top = height, foot = 0;   // rows
    for (let i = 0; i < size; i++) {
      if (pixels[i * 4 + 3] < 128) continue;
      look[i] = colours.get(pixels[i * 4] << 16 | pixels[i * 4 + 1] << 8 | pixels[i * 4 + 2]);
      id[i] = look[i].id;
      const y = i / width | 0; top = Math.min(top, y); foot = Math.max(foot, y);
    }
    const at = (x, y) => (x < 0 || y < 0 || x >= width || y >= height ? -2 : id[y * width + x]);

    // The eyes: whatever in there is not the skin round about.
    const face = new Uint8Array(size), [mx, my] = faces.length ? follow(pixels) : [0, 0];
    for (const [x0, y0, x1, y1] of faces) {
      const near = new Map();
      for (let y = y0 - 2; y <= y1 + 2; y++) for (let x = x0 - 2; x <= x1 + 2; x++) { const w = at(x + mx, y + my); if (w >= 0) near.set(w, (near.get(w) || 0) + 1); }
      const skin = [...near].sort((a, b) => b[1] - a[1])[0]?.[0];
      for (let y = y0 + my; y <= y1 + my; y++) for (let x = x0 + mx; x <= x1 + mx; x++) { const w = at(x, y); if (w !== -2 && w !== skin) face[y * width + x] = 1; }
    }

    // Black that is broad, like a tiger's stripe or a pair of trunks, is a marking.
    const broad = new Uint8Array(size), stripe = new Uint8Array(size);
    for (let y = 0; y < height - 1; y++) for (let x = 0; x < width - 1; x++) if (at(x, y) === -1 && at(x + 1, y) === -1 && at(x, y + 1) === -1 && at(x + 1, y + 1) === -1) [0, 1, width, width + 1].forEach(o => { broad[y * width + x + o] = 1; });
    run++;
    for (let start = 0; start < size; start++) {
      if (!broad[start] || seen[start] === run) continue;
      let n = 1; queue[0] = start; seen[start] = run;
      for (let k = 0; k < n; k++) for (const o of [1, -1, width, -width]) { const i = queue[k] + o; if (broad[i] && seen[i] !== run) { seen[i] = run; queue[n++] = i; } }
      if (n >= 9 && STRIPED.includes(name)) for (let k = 0; k < n; k++) stripe[queue[k]] = 1;
    }
    const line = new Uint8Array(size), L = i => look[i].L;
    for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
      const i = y * width + x;
      if (id[i] === -2 || face[i] || stripe[i] || look[i].fire) continue;
      if (id[i] === -1) { line[i] = 1; continue; }
      if (look[i].L > 0.62) continue;
      for (const [dx, dy] of [[1, 0], [0, 1], [1, 1], [1, -1]]) {
        const side = s => { for (let r = 1; r <= 2; r++) { const u = x + dx * s * r, v = y + dy * s * r, w = at(u, v); if (w === -2) return 1; if (w !== -1 && L(v * width + u) > L(i) + 0.14) return 2; } return 0; };
        const p = side(1), q = side(-1);
        if (p && q && p + q > 2) { line[i] = 1; break; }
      }
    }

    // Fill the lines in from the body on either side, a ring at a time.
    let left = [];
    // (An eye is filled in with skin too: it is set into the head, not cut out of it.)
    const own = new Int16Array(size).fill(-1), source = new Array(size);
    for (let i = 0; i < size; i++) { if (id[i] === -2) continue; if (line[i] || face[i]) left.push(i); else { own[i] = stripe[i] ? 99 : id[i]; source[i] = stripe[i] ? { ...look[i], id: 99 } : look[i]; } }
    for (let ring = 0; ring < 12 && left.length; ring++) {
      const next = [], now = [];
      for (const i of left) {
        const x = i % width, y = i / width | 0, votes = new Map();
        for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
          const u = x + dx, v = y + dy;
          if (at(u, v) === -2) continue;
          const j = v * width + u;
          if (own[j] < 0) continue;
          const seen_ = votes.get(own[j]) || { n: 0, look: source[j] };
          seen_.n += dx && dy ? 1 : 1.6; votes.set(own[j], seen_);
        }
        if (!votes.size) { next.push(i); continue; }
        now.push([i, [...votes.values()].sort((a, b) => b.n - a.n)[0].look]);
      }
      now.forEach(([i, l]) => { own[i] = l.id; source[i] = l; });
      if (!now.length) break;
      left = next;
    }
    const near = (x, y) => { for (let dy = -4; dy <= 4; dy++) for (let dx = -4; dx <= 4; dx++) if (at(x + dx, y + dy) >= 0 && look[(y + dy) * width + x + dx].fire === 2) return true; return false; };
    const lid = (x, y) => { for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) if (at(x + dx, y + dy) !== -2 && face[(y + dy) * width + x + dx]) return true; return false; };
    left.forEach(i => { source[i] = look[i]; });      // a wide patch of black is really black
    for (let i = 0; i < size; i++) {
      if (id[i] === -2) continue;
      const l = source[i];
      const burns = l.fire === 2 || (l.fire === 1 && near(i % width, i / width | 0));
      body.set([l.rgb[0], l.rgb[1], l.rgb[2], burns ? 200 : 255], i * 4);
      if (face[i]) marks.set([pixels[i * 4], pixels[i * 4 + 1], pixels[i * 4 + 2], 255], i * 4);
      else marks.set([!line[i] ? 0 : lid(i % width, i / width | 0) ? 255 : 165, 0, !line[i] ? l.shade : lid(i % width, i / width | 0) ? 16 : 128, 0], i * 4);
    }
    return { body, marks, top, foot: foot + 1 };
  }

  // How far the head has moved since the first frame: where its eyes match best.
  function follow(pixels) {
    const x0 = Math.min(...faces.map(f => f[0])) - 2, y0 = Math.min(...faces.map(f => f[1])) - 2, x1 = Math.max(...faces.map(f => f[2])) + 2, y1 = Math.max(...faces.map(f => f[3])) + 2, first = frames[0].pixels;
    let best = Infinity, move = [0, 0];
    for (let my = -roam; my <= roam; my++) for (let mx = -roam; mx <= roam; mx++) {
      let off = Math.hypot(mx, my) * 40;     // when in doubt, it has not gone far
      for (let y = y0; y <= y1 && off < best; y++) for (let x = x0; x <= x1; x++) {
        const u = x + mx, v = y + my, inside = u >= 0 && v >= 0 && u < width && v < height, i = (y * width + x) * 4, j = (v * width + u) * 4;
        if (!inside || pixels[j + 3] < 128) { if (first[i + 3] > 127) off += 300; continue; }
        off += first[i + 3] < 128 ? 300 : Math.abs(first[i] - pixels[j]) + Math.abs(first[i + 1] - pixels[j + 1]) + Math.abs(first[i + 2] - pixels[j + 2]);
      }
      if (off < best) { best = off; move = [mx, my]; }
    }
    return move;
  }
}
