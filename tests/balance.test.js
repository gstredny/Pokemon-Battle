// Thousands of battles with fixed dice: nobody wins every time, the match-up
// matters more than the name, and every battle ends.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { season, play, dice, wise, anything } = require('../dev/balance.cjs');
const { POKEDEX } = require('../pokedex.js');

const official = new Set(POKEDEX.map(p => p.name));

for (const [who, think] of [['good players', wise], ['small kids tapping anything', anything]]) {
  test(`${who}: no Pokemon is a sure winner or a sure loser`, () => {
    const s = season({ battles: 12000, think });
    const off = s.rates.filter(([name, rate]) => official.has(name) && (rate > 64 || rate < 35));
    assert.deepEqual(off, []);
    assert.ok(Math.abs(s.player1 + s.draws / 2 - 50) < 2.5, `player 1 wins ${s.player1.toFixed(1)}%`);
    assert.equal(s.endless, 0);
    assert.ok(s.median >= 10 && s.median <= 30, `a battle takes ${s.median} turns`);
  });
}

test('the right type usually beats the wrong one, but not always', () => {
  const named = name => POKEDEX.find(p => p.name === name);
  const wins = (a, b) => { const random = dice(3); let n = 0; for (let i = 0; i < 1500; i++) if (play([named(a)], [named(b)], { random }).winner === 1) n++; return n / 15; };
  for (const [a, b] of [['Blastoise', 'Charizard'], ['Zapdos', 'Gyarados'], ['Venusaur', 'Rhydon'], ['Moltres', 'Venusaur'], ['Lapras', 'Dragonite'], ['Machamp', 'Snorlax'], ['Golem', 'Zapdos']]) {
    const rate = wins(a, b);
    assert.ok(rate > 60 && rate < 99.5, `${a} beats ${b} ${rate.toFixed(0)}% of the time`);
  }
});
