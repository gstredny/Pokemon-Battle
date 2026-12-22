// The dressing room's choices, and that every one of them is really there on
// every one of the family's 3D models.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const Wardrobe = require('../wardrobe.js');

const { COLOURS, PRINTS, SLOTS, STARTING } = Wardrobe;
const ROOT = path.join(__dirname, '..');
const people = Object.keys(STARTING);

function materials(id) {
  const data = fs.readFileSync(path.join(ROOT, 'models', 'trainers', `${id}.glb`));
  const gltf = JSON.parse(data.subarray(20, 20 + data.readUInt32LE(12)));
  return new Set(gltf.meshes.flatMap(m => m.primitives.map(p => gltf.materials[p.material].name)));
}

test('everything on offer is on every model, and nothing on a model is out of reach', () => {
  const offered = new Set(SLOTS.flatMap(s => s.cuts.filter(c => c.id !== 'none').map(c => (s.id === 'shoes' ? 'shoes' : `${s.id}_${c.id}`))));
  for (const id of people) {
    const there = new Set([...materials(id)].filter(n => /^(cloth|under|trim) /.test(n)).map(n => n.split(' ')[1]));
    there.delete('socks');
    assert.deepEqual([...there].sort(), [...offered].sort(), id);
  }
});

test('skin is named only by garments that exist', () => {
  const page = fs.readFileSync(path.join(ROOT, 'dressing-room.js'), 'utf8');
  const letters = Object.fromEntries([...page.match(/const LETTERS = \{(.*?)\}/)[1].matchAll(/(\w): '(\w+)'/g)].map(m => [m[1], m[2]]));
  const builder = fs.readFileSync(path.join(ROOT, 'dev/blender/people.py'), 'utf8');
  const built = Object.fromEntries([...builder.match(/LETTERS = \{(.*?)\}/s)[1].matchAll(/'(\w+)': '(\w)'/g)].map(m => [m[2], m[1]]));
  assert.deepEqual(letters, built);
  for (const id of people) {
    const skins = [...materials(id)].filter(n => n.startsWith('skin'));
    assert.ok(skins.includes('skin') && skins.length > 1, `${id}: ${skins}`);
    for (const name of skins) for (const letter of (name.split(' ')[1] || '').replaceAll('|', '')) assert.ok(letters[letter], `${id}: ${name}`);
  }
});

test('what each person starts in is on offer, and nobody looks like anybody else', () => {
  for (const id of people) assert.deepEqual(Wardrobe.tidy(id, STARTING[id]), STARTING[id], id);
  assert.equal(new Set(people.map(id => JSON.stringify(STARTING[id]))).size, people.length);
});

test('whatever was saved comes back wearable', () => {
  const start = STARTING.dora;
  for (const junk of [null, undefined, 5, 'x', [], {}, { top: null }, { top: 'tee' }, { top: { cut: 'spacesuit', colour: 'toString', print: '__proto__' } }]) {
    assert.deepEqual(Wardrobe.tidy('dora', junk), start, JSON.stringify(junk));
  }
  const mine = Wardrobe.tidy('dora', { hat: { cut: 'crown', colour: 'red' } });
  assert.deepEqual(mine.hat, { cut: 'crown', colour: 'red' });
  assert.deepEqual(mine.top, start.top);
});

test('everybody always has a top and legs covered, whatever is picked', () => {
  let seed = 1;
  const random = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 2000; i++) {
    const outfit = Wardrobe.surprise(random), on = Wardrobe.pieces(outfit);
    assert.deepEqual(Wardrobe.tidy('george', outfit), outfit);
    const tops = [...on].filter(p => p.startsWith('top_')), bottoms = [...on].filter(p => p.startsWith('bottom_'));
    assert.equal(tops.length, 1);
    assert.equal(bottoms.length, tops[0] === 'top_dungarees' ? 0 : 1);
    assert.ok(on.has('shoes'));
    assert.equal(on.has('socks'), bottoms.length === 1 && bottoms[0] !== 'bottom_trousers');
  }
});

test('an outfit is kept, and a phone that keeps nothing still works', () => {
  const kept = {};
  globalThis.localStorage = { getItem: k => kept[k] ?? null, setItem: (k, v) => { kept[k] = v; } };
  try {
    assert.deepEqual(Wardrobe.saved('winnie'), { outfit: STARTING.winnie, picture: null });
    const outfit = { ...STARTING.winnie, hat: { cut: 'cap', colour: 'green' } };
    Wardrobe.save('winnie', outfit, 'data:image/png;base64,AAAA');
    assert.deepEqual(Wardrobe.saved('winnie'), { outfit, picture: 'data:image/png;base64,AAAA' });
    assert.deepEqual(Wardrobe.saved('dora').outfit, STARTING.dora);
    kept.outfits = '{"winnie":{"outfit":3,"picture":"javascript:x"}}';
    assert.deepEqual(Wardrobe.saved('winnie'), { outfit: STARTING.winnie, picture: null });
    for (const broken of ['{', 'null', '7', '[]']) { kept.outfits = broken; assert.deepEqual(Wardrobe.saved('winnie').outfit, STARTING.winnie); }
    globalThis.localStorage = { getItem() { throw new Error('blocked'); }, setItem() { throw new Error('full'); } };
    const warn = console.warn; console.warn = () => {};
    try { Wardrobe.save('winnie', outfit, null); } finally { console.warn = warn; }
    assert.deepEqual(Wardrobe.saved('winnie').outfit, STARTING.winnie);
  } finally { delete globalThis.localStorage; }
});

test('the prints drawn are the prints on offer', () => {
  const page = fs.readFileSync(path.join(ROOT, 'dressing-room.js'), 'utf8');
  const drawn = new Set([...page.matchAll(/uPrint == (\d+)/g)].map(m => +m[1]));
  assert.deepEqual([...drawn].sort((a, b) => a - b), PRINTS.map((_, i) => i).slice(1));
  assert.ok(Object.values(COLOURS).every(c => /^#[0-9a-f]{6}$/.test(c)));
});
