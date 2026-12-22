const { test } = require('node:test');
const assert = require('node:assert/strict');
const R = require('../battle-rules.js');
const { POKEDEX } = require('../pokedex.js');

const named = name => POKEDEX.find(p => p.name === name);
const fighter = (name, over = {}) => ({ ...R.newFighter(named(name)), ...over });
const slotOf = (f, move) => { const i = f.pokemon.attacks.findIndex(a => a.name === move); assert.ok(i >= 0, `${f.pokemon.name} has ${move}`); return i; };
// Dice that always roll the same: 0 makes every chance come true, 0.999 none (but a sure hit still hits).
const turn = (attacker, move, defender, { roll = 0.5, place } = {}) => R.takeTurn({ attacker, defender, slot: slotOf(attacker, move), place, random: typeof roll === 'function' ? roll : () => roll });

test('poison and burn hurt their owner at the end of its own turn, whatever it does', () => {
  for (const status of ['poison', 'burn']) {
    for (const move of ['Recover', 'Psychic']) {
      const { me, ailment } = turn(fighter('Alakazam', { status, hp: 50 }), move, fighter('Mew'));
      assert.equal(ailment.status, status);
      assert.ok(ailment.damage > 0);
      assert.ok(me.hp < 50 + named('Alakazam').hp / 2);
    }
    // ...and not when it is the one being attacked.
    const { foe } = turn(fighter('Mew'), 'Soft-Boiled', fighter('Alakazam', { status, hp: 50 }));
    assert.equal(foe.hp, 50);
  }
});

test('a missed attack still leaves its poisoned user hurting', () => {
  const { result, ailment } = turn(fighter('Pikachu', { status: 'poison' }), 'Thunder', fighter('Mew'), { roll: 0.95 });
  assert.equal(result, 'miss');
  assert.ok(ailment.damage > 0);
});

test('ice never holds a Pokemon for more than two turns, and it cannot be refrozen at once', () => {
  let f = fighter('Snorlax', { status: 'frozen' }), t, lost = 0;
  while ((t = turn(f, 'Crunch', fighter('Mew'), { roll: 0.9 })).lost) { f = t.me; lost++; assert.ok(lost < 9, 'frozen for ever'); }
  assert.equal(lost, 2);
  assert.equal(t.recovered, 'thawed');
  const again = turn(fighter('Lapras'), 'Freeze-Dry', t.me, { roll: 0 });
  assert.equal(again.result, 'hit');
  assert.equal(again.foe.status, null);
  // The same blow does freeze one that was not just thawed.
  assert.equal(turn(fighter('Lapras'), 'Freeze-Dry', fighter('Snorlax'), { roll: 0 }).foe.status, 'frozen');
});

test('fire melts ice', () => {
  const { foe, melted } = turn(fighter('Charizard'), 'Flamethrower', fighter('Snorlax', { status: 'frozen' }), { roll: 0.5 });
  assert.equal(foe.status, null);
  assert.ok(melted);
});

test('some types never catch some ailments', () => {
  const caught = (a, move, d) => turn(fighter(a), move, fighter(d), { roll: 0 }).foe.status;
  assert.equal(caught('Charizard', 'Fire Blast', 'Arcanine'), null);
  assert.equal(caught('Venusaur', 'Sludge Bomb', 'Gengar'), null);
  assert.equal(caught('Chansey', 'Thunder Wave', 'Pikachu'), null);
  assert.equal(caught('Chansey', 'Ice Beam', 'Lapras'), null);
  assert.equal(caught('Chansey', 'Thunder Wave', 'Snorlax'), 'paralysis');
});

test('paralysis halves speed, so its owner is easier to outrun', () => {
  assert.equal(R.speedOf(fighter('Jolteon', { status: 'paralysis' })), named('Jolteon').spd / 2);
});

test('called back, a Pokemon loses its boosts but keeps its wounds', () => {
  const f = R.rested(fighter('Dragonite', { hp: 40, status: 'burn', boosts: { atk: 3, def: 1, spd: 2 } }));
  assert.deepEqual(f.boosts, { atk: 0, def: 0, spd: 0 });
  assert.equal(f.hp, 40);
  assert.equal(f.status, 'burn');
});

test('moves run out: bigger ones sooner, and Struggle is always there at the end', () => {
  const blast = R.usesFor({ power: 110 }), jab = R.usesFor({ power: 40 });
  assert.ok(blast < jab);
  let f = fighter('Pikachu');
  const slot = slotOf(f, 'Thunder');
  f = turn(f, 'Thunder', fighter('Snorlax')).me;
  assert.equal(R.movesOf(f)[slot].left, blast - 1);
  const [only, ...rest] = R.movesOf({ ...f, uses: [0, 0, 0, 0] });
  assert.equal(only.move.name, 'Struggle');
  assert.equal(rest.length, 0);
  const s = R.takeTurn({ attacker: { ...f, uses: [0, 0, 0, 0] }, defender: fighter('Snorlax'), slot: only.slot, random: () => 0.5 });
  assert.ok(s.damage > 0 && s.recoil > 0);
});

test('Struggle hurts anyone, so two Ghosts out of moves still finish their battle', () => {
  const spent = f => ({ ...f, uses: f.uses.map(() => 0) });
  let me = spent(fighter('Gengar')), foe = spent(fighter('Gengar')), turns = 0;
  while (me.hp > 0 && foe.hp > 0) {
    assert.ok(turns++ < 200, 'they fight for ever');
    const t = R.takeTurn({ attacker: me, defender: foe, slot: R.movesOf(me)[0].slot, random: () => 0.5 });
    assert.equal(t.result, 'hit');
    [me, foe] = [t.foe, t.me];
  }
  assert.equal(R.effectOn(R.STRUGGLE, named('Gengar')), 1);
  assert.equal(R.effectOn({ name: 'Tackle', type: 'normal', power: 40 }, named('Gengar')), 0);   // only Struggle
});

test('both of a Pokemon\'s types count', () => {
  assert.equal(R.effectiveness('electric', named('Gyarados')), 3);   // water and flying: weak twice, held to 3
  assert.equal(R.effectiveness('ground', named('Charizard')), 0);    // it flies
  assert.equal(R.effectiveness('grass', named('Charizard')), 0.25);
});

test('its own type and the right place make a move stronger', () => {
  const hit = (name, move, place) => { const f = fighter(name); return R.damageOf(f, fighter('Tauros'), f.pokemon.attacks[slotOf(f, move)], { place }); };
  assert.ok(hit('Blastoise', 'Surf') > hit('Blastoise', 'Ice Beam') * 1.4);
  assert.ok(hit('Blastoise', 'Surf', 'ocean') > hit('Blastoise', 'Surf', 'stadium') * 1.15);
});

test('no effect means no damage and no recoil', () => {
  const { result, damage, recoil, foe } = turn(fighter('Arcanine'), 'Extreme Speed', fighter('Gengar'));
  assert.equal(result, 'none');
  assert.equal(damage + recoil, 0);
  assert.equal(foe.hp, named('Gengar').hp);
});

test('a Pokemon can hang on to a knockout blow once, and only once', () => {
  const once = turn(fighter('Mewtwo'), 'Psystrike', fighter('Pikachu', { hp: 5 }), { roll: 0.05 });
  assert.ok(once.hungOn);
  assert.equal(once.foe.hp, 1);
  const twice = turn(fighter('Mewtwo'), 'Psystrike', { ...once.foe, hp: 5 }, { roll: 0.05 });
  assert.equal(twice.foe.hp, 0);
});

test('Transform takes the foe\'s shape, types and moves but not its health', () => {
  const { me } = turn(fighter('Ditto'), 'Transform', fighter('Charizard'));
  assert.equal(me.pokemon.img, 'charizard.gif');
  assert.deepEqual(R.typesOf(me.pokemon), ['fire', 'flying']);
  assert.equal(me.hp, named('Ditto').hp);
  assert.deepEqual(me.uses, me.pokemon.attacks.map(R.usesFor));
});

test('the quicker Pokemon opens the battle, whichever player it belongs to', () => {
  assert.equal(R.goesFirst(named('Jolteon'), named('Snorlax')), 1);
  assert.equal(R.goesFirst(named('Snorlax'), named('Jolteon')), 2);
  assert.equal(R.goesFirst(named('Snorlax'), named('Snorlax'), () => 0.9), 2);
});

test('a turn never changes the fighters it was given', () => {
  const a = fighter('Dragonite'), d = fighter('Lapras'), was = JSON.stringify([a, d]);
  turn(a, 'Dragon Dance', d); turn(a, 'Outrage', d);
  assert.equal(JSON.stringify([a, d]), was);
});

test('every type and every place in the game has its rules', () => {
  const types = Object.keys(R.TYPE_CHART);
  for (const p of POKEDEX) {
    R.typesOf(p).forEach(t => assert.ok(types.includes(t), `${p.name}: ${t}`));
    p.attacks.forEach(a => assert.ok(types.includes(a.type), `${a.name}: ${a.type}`));
  }
  const html = require('node:fs').readFileSync(require('node:path').join(__dirname, '../index.html'), 'utf8');
  const places = [...html.slice(html.indexOf('const SCENES = ['), html.indexOf('];', html.indexOf('const SCENES = ['))).matchAll(/id: '(\w+)'/g)].map(m => m[1]);
  assert.ok(places.length >= 10);
  assert.deepEqual([...places].sort(), Object.keys(R.PLACE_TYPES).sort());
});
