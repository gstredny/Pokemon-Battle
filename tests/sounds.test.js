// The game's sounds are real recordings: every one it may ask for exists, every
// file is used, and each kind of attack has something to say.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { attackSounds, voice, FILES, TYPES } = require('../sounds.js');

const ROOT = path.join(__dirname, '..');
const read = file => fs.readFileSync(path.join(ROOT, file), 'utf8');
const have = fs.readdirSync(path.join(ROOT, 'sounds')).filter(f => f.endsWith('.mp3')).map(f => f.slice(0, -4));
const STYLES = ['stream', ...[...read('move-effects.js').match(/const STYLES = \{([\s\S]*?)\n\};/)[1].matchAll(/^ {2}(\w+):/gm)].map(m => m[1])];

test('every sound the game loads is there, and every file is one it uses', () => {
  const places = [...read('index.html').match(/const SCENES = \[([\s\S]*?)\n\];/)[1].matchAll(/id: '(\w+)'/g)].map(m => `place-${m[1]}`);
  assert.equal(places.length, 10);
  assert.deepEqual([...FILES, ...places].filter(f => !have.includes(f)), []);
  assert.deepEqual(have.filter(f => ![...FILES, ...places].includes(f)), []);
});

test('every Pokemon, the kids\' too, has a voice', () => {
  require('../kid-monsters.js');
  const { POKEDEX } = require('../pokedex.js');
  const all = [...POKEDEX, ...globalThis.KID_CARDS];
  assert.ok(all.length >= 50);
  assert.deepEqual(all.filter(p => !have.includes(`cry-${p.cry}`)).map(p => p.name), []);
  // A kid can be given any voice card-rules.js allows.
  const allowed = [...read('card-rules.js').match(/const CRIES = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  assert.deepEqual(allowed.filter(cry => !FILES.includes(`cry-${cry}`)), []);
});

test('each type in each style can be heard setting off and landing', () => {
  const typesInGame = [...read('card-rules.js').match(/const TYPES = \[(.*?)\]/)[1].matchAll(/'(\w+)'/g)].map(m => m[1]);
  assert.deepEqual([...TYPES].sort(), typesInGame.sort());
  assert.ok(STYLES.length >= 10, STYLES.join());
  for (const type of TYPES) for (const style of [undefined, ...STYLES]) {
    const leave = attackSounds('leave', type, style), land = attackSounds('land', type, style);
    assert.ok(leave.length, `${type} ${style} sets off in silence`);
    // A body blow has only its thump ('hit'), played by the game on top of these.
    if (!['normal', 'fighting'].includes(type)) assert.ok(land.length, `${type} ${style} lands in silence`);
    for (const [name, volume] of [...leave, ...land]) {
      assert.ok(FILES.includes(name), `${type} ${style}: ${name} is not loaded`);
      assert.ok(volume > 0 && volume <= 1, `${name} at ${volume}`);
    }
  }
});

test('two Pokemon with the same kind of voice sound different, and always like themselves', () => {
  const zapdos = { name: 'Zapdos', hp: 130 }, moltres = { name: 'Moltres', hp: 125 };
  assert.notEqual(voice(zapdos), voice(moltres));
  assert.equal(voice(zapdos), voice({ ...zapdos }));
  assert.ok(voice({ name: 'A', hp: 250 }) < voice({ name: 'A', hp: 100 }));
  for (const hp of [1, 100, 250, 999]) assert.ok(voice({ name: 'x', hp }) > 0.7 && voice({ name: 'x', hp }) < 1.25);
});

test('nothing in the game makes a sound by computer, or loops one', () => {
  for (const file of ['index.html', 'sounds.js', 'battle3d.js', 'effect-kit.js', 'move-effects.js']) {
    assert.doesNotMatch(read(file), /createOscillator|createBuffer\(|Music\.play|\.loop = true/, file);
  }
});
