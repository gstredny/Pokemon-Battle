// Plays thousands of battles with the game's own rules and prints how often each
// Pokemon ends up on the winning side. 50 is dead even.
//   node dev/balance.cjs [battles] [place]      e.g. node dev/balance.cjs 40000 volcano
// Two kinds of player: one who picks good moves and swaps out of trouble, and a
// small kid who taps anything.
const { readFileSync } = require('node:fs');
const { join } = require('node:path');
const vm = require('node:vm');
const R = require('../battle-rules.js');
const { POKEDEX } = require('../pokedex.js');
const { monsterFromCard } = require('../card-rules.js');

const box = { window: {} };
vm.runInNewContext(readFileSync(join(__dirname, '../kid-monsters.js'), 'utf8') + '\n;window.cards = typeof KID_CARDS === "undefined" ? window.KID_CARDS : KID_CARDS;', box);
const KIDS = box.window.cards.map((card, i) => ({ ...monsterFromCard(card, 1000 + i), kid: true }));

// The same numbers every time, so a change in the results is a change in the game.
function dice(seed) {
  let a = seed >>> 0;
  return () => { a = a + 0x6D2B79F5 | 0; let t = Math.imul(a ^ a >>> 15, 1 | a); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
}

const best = (me, foe, place) => Math.max(...R.movesOf(me).filter(m => m.left > 0).map(m => R.damageOf(me, foe, m.move, { place }) * m.move.accuracy / 100));

// What a player who knows the game would do: { slot } or { swap }.
function wise(side, foe, place, random) {
  const me = side.team[side.on], moves = R.movesOf(me).filter(m => m.left > 0);
  if (random() < 0.12) return { slot: moves[Math.floor(random() * moves.length)].slot };
  const copy = moves.find(m => m.move.transform);
  if (copy) return copy;
  const mine = best(me, foe, place), theirs = best(foe, me, place);
  const bench = side.team.map((f, i) => i).filter(i => i !== side.on && side.team[i].hp > 0);
  if (!side.swapped && theirs >= me.hp * 0.7 && mine < foe.hp && random() < 0.5) {
    const good = bench.map(i => [best(side.team[i], foe, place) / foe.hp - best(foe, side.team[i], place) / side.team[i].hp, i]).sort((a, b) => b[0] - a[0])[0];
    if (good && good[0] > mine / foe.hp - theirs / me.hp + 0.35) return { swap: good[1] };
  }
  const heal = moves.find(m => m.move.heal || m.move.fullHeal);
  if (heal && me.hp < me.pokemon.hp * 0.45 && mine < foe.hp && theirs < me.pokemon.hp * 0.45) return heal;
  const spell = moves.find(m => !m.move.power && m.move.effect);
  if (spell && !foe.status && mine < foe.hp && random() < 0.5) return spell;
  const boost = moves.find(m => m.move.boostAtk);
  if (boost && me.boosts.atk < 2 && me.hp > me.pokemon.hp * 0.65 && random() < 0.4) return boost;
  const boom = m => m.move.selfDestruct && me.hp > me.pokemon.hp * 0.35;
  return moves.filter(m => m.move.power && !boom(m)).map(m => [Math.min(foe.hp * 1.15, R.damageOf(me, foe, m.move, { place })) * m.move.accuracy, m]).sort((a, b) => b[0] - a[0])[0]?.[1] || moves[0];
}
const anything = (side, foe, place, random) => { const moves = R.movesOf(side.team[side.on]).filter(m => m.left > 0); return moves[Math.floor(random() * moves.length)]; };

// Plays one battle; returns { winner: 1, 2 or 0, turns }.
function play(team1, team2, { place = 'stadium', think = wise, random = Math.random } = {}) {
  const sides = [team1, team2].map(t => ({ team: t.map(R.newFighter), on: 0, swapped: false }));
  let now = R.goesFirst(team1[0], team2[0], random) - 1;
  for (let turns = 1; turns <= 400; turns++, now ^= 1) {
    const mine = sides[now], theirs = sides[now ^ 1];
    const choice = think(mine, theirs.team[theirs.on], place, random);
    if ('swap' in choice) { mine.team[mine.on] = R.rested(mine.team[mine.on]); mine.on = choice.swap; mine.swapped = true; continue; }
    mine.swapped = false;
    const { me, foe } = R.takeTurn({ attacker: mine.team[mine.on], defender: theirs.team[theirs.on], slot: choice.slot, place, random });
    mine.team[mine.on] = me; theirs.team[theirs.on] = foe;
    const left = [mine, theirs].map(s => s.team.some(f => f.hp > 0));
    if (!left[0] || !left[1]) return { winner: left[0] ? now + 1 : left[1] ? 2 - now : 0, turns };
    // Next one out: whoever does best against the foe.
    [[mine, theirs], [theirs, mine]].forEach(([s, o]) => {
      if (s.team[s.on].hp > 0) return;
      const alive = s.team.map((f, i) => i).filter(i => s.team[i].hp > 0), f = o.team[o.on];
      s.on = think === anything || f.hp <= 0 ? alive[Math.floor(random() * alive.length)] : alive.map(i => [best(s.team[i], f, place) / f.hp - best(f, s.team[i], place) / s.team[i].hp, i]).sort((a, b) => b[0] - a[0])[0][1];
    });
  }
  return { winner: 0, turns: 400, endless: true };
}

// Random teams of three from everyone. Returns win rates and battle lengths.
function season({ battles = 20000, place, think = wise, seed = 7, pool = [...KIDS, ...POKEDEX] } = {}) {
  const random = dice(seed), tally = Object.fromEntries(pool.map(p => [p.name, [0, 0]])), lengths = [];
  const places = place ? [place] : Object.keys(R.PLACE_TYPES);
  let first = 0, endless = 0, draws = 0;
  for (let n = 0; n < battles; n++) {
    const bag = [...pool], teams = [[], []];
    for (let i = 0; i < 6; i++) teams[i % 2].push(bag.splice(Math.floor(random() * bag.length), 1)[0]);
    const { winner, turns, endless: stuck } = play(teams[0], teams[1], { place: places[n % places.length], think, random });
    lengths.push(turns);
    if (stuck) endless++;
    if (winner === 0) draws++;
    if (winner === 1) first++;
    teams.forEach((t, i) => t.forEach(p => { tally[p.name][1]++; if (winner === i + 1) tally[p.name][0]++; else if (!winner) tally[p.name][0] += 0.5; }));
  }
  lengths.sort((a, b) => a - b);
  const rates = Object.entries(tally).map(([name, [won, played]]) => [name, won / played * 100]).sort((a, b) => b[1] - a[1]);
  return { rates, player1: first / battles * 100, median: lengths[battles >> 1], long: lengths[Math.floor(battles * 0.95)], endless, draws: draws / battles * 100 };
}

module.exports = { season, play, dice, wise, anything, KIDS };

if (require.main === module) {
  const battles = Number(process.argv[2]) || 20000, place = process.argv[3];
  const kids = new Set(KIDS.map(k => k.name));
  for (const [who, think] of [['good players', wise], ['small kids tapping anything', anything]]) {
    const s = season({ battles, place, think });
    console.log(`\n${who}: player 1 wins ${s.player1.toFixed(1)}%, draws ${s.draws.toFixed(1)}%, usually ${s.median} turns (1 in 20 goes past ${s.long}), never ends ${s.endless}`);
    console.log(s.rates.map(([name, r]) => `${r.toFixed(0)} ${name}${kids.has(name) ? '*' : ''}`).join(', '));
  }
  console.log('\n* drawn by the kids');
}
