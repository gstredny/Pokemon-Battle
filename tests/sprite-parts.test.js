// Every Pokemon's picture is taken apart into true colours, folds and eyes
// before it is drawn as a solid body (sprite-parts.js). These read the real GIFs.
const test = require('node:test');
const assert = require('node:assert');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');
const gifs = fs.readdirSync(root).filter(f => f.endsWith('.gif')).map(f => f.slice(0, -4));
const load = async name => {
  const [{ decodeGif }, { parts }] = await Promise.all([import('../gif-frames.js'), import('../sprite-parts.js')]);
  const gif = decodeGif(new Uint8Array(fs.readFileSync(path.join(root, name + '.gif'))));
  return { gif, at: parts(gif, name) };
};
const pixels = ({ body, marks }) => Array.from({ length: body.length / 4 }, (_, i) => ({ rgb: [...body.slice(i * 4, i * 4 + 3)], solid: body[i * 4 + 3], line: marks[i * 4], eye: marks[i * 4 + 3], own: [...marks.slice(i * 4, i * 4 + 3)] })).filter(p => p.solid);
const isBlack = p => Math.max(...p.rgb) < 56;

test('all thirty keep their shape, and their feet are where the picture ends', async () => {
  assert.strictEqual(gifs.length, 30);
  for (const name of gifs) {
    const { gif, at } = await load(name);
    for (const k of [0, gif.frames.length >> 1, gif.frames.length - 1]) {
      const alpha = gif.frames[k].pixels.filter((_, i) => i % 4 === 3), { body, foot, top } = at(k);
      alpha.forEach((a, i) => assert.strictEqual(body[i * 4 + 3] > 0, a > 127, `${name} frame ${k} pixel ${i}`));
      const rows = [...alpha].map((a, i) => (a > 127 ? Math.floor(i / gif.width) : -1)).filter(y => y >= 0);
      assert.strictEqual(foot, Math.max(...rows) + 1, `${name}'s feet`);
      assert.strictEqual(top, Math.min(...rows), `${name}'s top`);
    }
  }
});

test('the black outlines are gone, but black that belongs to the animal stays', async () => {
  const black = async name => pixels((await load(name)).at(0)).filter(isBlack).length;
  for (const name of ['charizard', 'blastoise', 'snorlax', 'venusaur', 'dragonite']) assert.strictEqual(await black(name), 0, name);
  for (const name of ['arcanine', 'machamp', 'zapdos']) assert.ok(await black(name) > 20, `${name} lost its black`);
});

test('every Pokemon has eyes in the first frame', async () => {
  for (const name of gifs) assert.ok(pixels((await load(name)).at(0)).filter(p => p.eye).length >= 3, name);
});

test('the eyes are followed as the animation moves', async () => {
  for (const name of ['pikachu', 'charizard', 'lapras', 'arcanine', 'blastoise']) {
    const { gif, at } = await load(name);
    const lost = gif.frames.map((_, k) => pixels(at(k)).filter(p => p.eye)).filter(eye => !eye.some(p => Math.min(...p.own) > 180) || !eye.some(p => Math.max(...p.own) < 90)).length;
    assert.ok(lost <= gif.frames.length * 0.1, `${name}: no eye in ${lost} of ${gif.frames.length} frames`);
  }
});

test('flames burn, and only flames', async () => {
  for (const name of gifs) {
    const { gif, at } = await load(name), burning = gif.frames.filter((_, k) => pixels(at(k)).some(p => p.solid === 200)).length;
    assert.strictEqual(burning, ['charizard', 'moltres'].includes(name) ? gif.frames.length : 0, name);
  }
});
