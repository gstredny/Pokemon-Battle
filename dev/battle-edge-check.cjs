// Exercise the real battle callbacks without a browser when graphics are unavailable:
// what the game does on screen with what battle-rules.js decides.
// Requires the @babel/standalone package used by dev/play-check.mjs.
//   node dev/battle-edge-check.cjs
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const babel = require('@babel/standalone');
const BattleRules = require('../battle-rules.js');
const { POKEDEX } = require('../pokedex.js');

const html = readFileSync(process.env.BATTLE_HTML || join(__dirname, '../index.html'), 'utf8');
const script = html.split('<script type="text/babel">')[1].split('</script>')[0];
const names = [...script.split('function PokemonBattle() {')[1].split('const scene3dRef')[0]
  .matchAll(/const \[(\w+), \w+\] = useState/g)].map(match => match[1]);
const hook = script.replace('if (showVS) return', 'window.doAttackForCheck = doAttack; window.onVSForCheck = onVSComplete; if (showVS) return');
assert.notEqual(hook, script, 'the check could not reach doAttack');
const compiled = babel.transform(hook + '\nwindow.PokemonBattleForCheck = PokemonBattle;', { presets: [['react', { runtime: 'classic' }]] }).code;

const named = name => { const p = POKEDEX.find(q => q.name === name); assert.ok(p, name); return p; };
const settle = () => new Promise(resolve => setImmediate(resolve));

// `us` and `them` are [Pokemon name, health now, anything else about it] for each of the three.
function battle(us, them, { turn = 1, roll = 0.5, scene3d = null } = {}) {
  const states = [], calls = {}, timers = [];
  let cursor = 0, now = 0;
  const React = {
    Fragment: 'fragment', createElement: () => ({}),
    useState(initial) {
      const index = cursor++;
      if (!(index in states)) states[index] = typeof initial === 'function' ? initial() : initial;
      return [states[index], value => {
        states[index] = typeof value === 'function' ? value(states[index]) : value;
        calls[names[index]] = (calls[names[index]] || 0) + 1;
      }];
    },
    useRef: value => ({ current: value }), useEffect: () => {},
  };
  const errors = [];
  const math = Object.create(Math);
  math.random = () => 0.5;
  const window = { innerWidth: 844, innerHeight: 390 };
  // The page's own dice are fixed too, so every check plays out one way.
  const rules = { ...BattleRules, takeTurn: options => BattleRules.takeTurn({ ...options, random: () => roll }), goesFirst: (a, b) => BattleRules.goesFirst(a, b, () => 0.5) };
  const context = vm.createContext({
    React, window, Math: math, Date, console: { ...console, error: e => errors.push(e) }, Promise,
    KID_CARDS: [], POKEDEX, BattleRules: rules, Music: { muted: true }, Sounds: new Proxy({}, { get: () => () => {} }),
    document: { getElementById: () => ({}) },
    ReactDOM: { createRoot: () => ({ render() {} }) },
    setTimeout: (fn, delay) => { timers.push({ at: now + delay, fn }); },
    clearTimeout: () => {},
  });
  vm.runInContext(compiled, context);
  const render = () => { cursor = 0; window.PokemonBattleForCheck(); };
  render(); // establish the component's initial state
  const set = (name, value) => { assert.ok(names.includes(name), `the game has no "${name}"`); states[names.indexOf(name)] = value; };
  const get = name => { assert.ok(names.includes(name), `the game has no "${name}"`); return states[names.indexOf(name)]; };
  const side = team => team.map(([name, hp, over]) => ({ ...BattleRules.newFighter(named(name)), hp, ...over }));
  set('phase', 'battle'); set('turn', turn);
  set('trainer1', { name: 'Ash', color: '#fff' }); set('trainer2', { name: 'Misty', color: '#fff' });
  set('player1Team', us.map(([n]) => named(n))); set('player2Team', them.map(([n]) => named(n)));
  set('player1Side', side(us)); set('player2Side', side(them));
  set('scene', { id: 'stadium' });
  if (scene3d) { set('scene3d', scene3d); set('use3D', true); }
  render();
  return {
    get, set, calls, errors, render, window,
    attack(move) {
      const f = get(`player${turn}Side`)[get(`player${turn}Active`)];
      const slot = f.pokemon.attacks.findIndex(a => a.name === move);
      assert.ok(slot >= 0, move);
      window.doAttackForCheck(slot);
    },
    async advance(target) {
      for (await settle(); timers.some(timer => timer.at <= target); await settle()) {
        timers.sort((a, b) => a.at - b.at);
        const timer = timers.shift();
        now = timer.at;
        timer.fn();
      }
      now = target;
    },
  };
}
const gone = [['Mew', 0], ['Mew', 0]];

(async () => {
  const poisoned = battle([['Pikachu', 100, { status: 'poison' }], ...gone], [['Mew', 120], ...gone]);
  poisoned.attack('Quick Attack');
  await poisoned.advance(499);
  assert.equal(poisoned.get('player2Side')[0].hp, 120, 'no damage before the attack lands');
  await poisoned.advance(520);
  const mew = poisoned.get('player2Side')[0].hp;
  assert.ok(mew < 120, 'damage once it lands');
  assert.equal(poisoned.get('player1Side')[0].hp, 100, 'the poison waits until the end of the turn');
  await poisoned.advance(4000);
  assert.equal(poisoned.get('player1Side')[0].hp, 100 - Math.floor(named('Pikachu').hp / 10));
  assert.equal(poisoned.get('player2Side')[0].hp, mew);
  assert.equal(poisoned.get('turn'), 2);
  assert.equal(poisoned.get('animating'), false);
  console.log('PASS: the hit lands, then the poison hurts whoever has it, then the turn passes');

  const explosion = battle([['Golem', 1], ...gone], [['Mew', 1, { hungOn: true }], ...gone]);
  explosion.attack('Explosion');
  await explosion.advance(4000);
  assert.equal(explosion.get('winner'), 0);
  assert.equal(explosion.get('phase'), 'gameover');
  assert.equal(explosion.calls.winner, 1);
  console.log('PASS: explosion knocks out both last Pokemon for one draw');

  const recoil = battle([['Arcanine', 1], ...gone], [['Mew', 1, { hungOn: true }], ...gone]);
  recoil.attack('Flare Blitz');
  await recoil.advance(4000);
  assert.equal(recoil.get('winner'), 0);
  assert.equal(recoil.calls.winner, 1);
  console.log('PASS: recoil knocks out both last Pokemon for one draw');

  const won = battle([['Mewtwo', 5, { status: 'poison' }], ...gone], [['Pikachu', 1, { hungOn: true }], ...gone]);
  won.attack('Psystrike');
  await won.advance(9000);   // long enough for the poison to have acted
  assert.equal(won.get('winner'), 1);
  assert.equal(won.calls.winner, 1);
  console.log('PASS: poison cannot take back a battle that is already won');

  const choice = battle([['Mewtwo', 100], ...gone], [['Pikachu', 1, { hungOn: true }], ['Lapras', 90], ['Snorlax', 80]]);
  choice.attack('Psystrike');
  await choice.advance(9000);
  assert.equal(choice.get('choosing')?.player, 2, 'the loser of the Pokemon is asked');
  assert.equal(choice.get('turn'), 1, 'and the battle waits');
  choice.get('choosing').pick(2);
  await choice.advance(10000);
  assert.equal(choice.get('player2Active'), 2);
  assert.equal(choice.get('choosing'), null);
  assert.equal(choice.get('turn'), 2);
  console.log('PASS: after a knockout the trainer chooses who comes out next');

  const last = battle([['Mewtwo', 100], ...gone], [['Pikachu', 1, { hungOn: true }], ['Lapras', 0], ['Snorlax', 80]]);
  last.attack('Psystrike');
  await last.advance(9000);
  assert.equal(last.get('player2Active'), 2);
  assert.equal(last.get('choosing'), null);
  console.log('PASS: with only one left, it comes out by itself');

  // In 3D the health waits for the animation, however long that takes.
  let land;
  const hits = [];
  const flying = battle([['Charizard', 100], ...gone], [['Mew', 120], ...gone], { scene3d: { attack: (...a) => { hits.push(a); return new Promise(resolve => { land = resolve; }); }, hit: side => hits.push(['hit', side]), anchor: () => null, award() {} } });
  flying.attack('Flamethrower');
  await flying.advance(2000);
  assert.equal(flying.get('player2Side')[0].hp, 120, 'still in the air');
  assert.equal(hits[0][4].name, 'Flamethrower');
  land();
  await flying.advance(2010);
  assert.ok(flying.get('player2Side')[0].hp < 120);
  assert.deepEqual(hits[1], ['hit', 2]);
  console.log('PASS: in 3D the damage waits for the attack to arrive');

  const stuck = battle([['Charizard', 100], ...gone], [['Mew', 120], ...gone], { scene3d: { attack: () => new Promise(() => {}), hit() {}, anchor: () => null } });
  stuck.attack('Flamethrower');
  await stuck.advance(9000);
  assert.equal(stuck.get('turn'), 2);
  const broken = battle([['Charizard', 100], ...gone], [['Mew', 120], ...gone], { scene3d: { attack: () => { throw new Error('no graphics'); }, hit() {}, anchor: () => null } });
  broken.attack('Flamethrower');
  await broken.advance(9000);
  assert.equal(broken.get('turn'), 2);
  assert.equal(broken.get('animating'), false);
  assert.equal(broken.errors.length, 1);
  console.log('PASS: an animation that never ends, or breaks, does not freeze the battle');

  const opening = battle([['Snorlax', 200], ...gone], [['Jolteon', 100], ...gone]);
  opening.window.onVSForCheck();
  assert.equal(opening.get('turn'), 2);
  assert.match(opening.get('message'), /Jolteon is quicker: Misty goes first/);
  console.log('PASS: the quicker Pokemon opens the battle');

  for (const fine of [poisoned, explosion, recoil, won, choice, last, flying, stuck, opening]) assert.deepEqual(fine.errors, []);
})().catch(err => { console.error(err); process.exit(1); });
