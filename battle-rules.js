// How a turn of battle works, with nothing about how it looks. index.html plays
// what these functions decide; the tests and dev/balance.cjs use the same ones.
//
// A fighter is one Pokemon in a battle:
//   { pokemon, hp, status, stuck, safe, boosts: { atk, def, spd }, uses: [per move], hungOn }
// `stuck` counts turns lost to sleep or ice. `safe` counts the turns after waking
// or thawing when it cannot be put to sleep or frozen again.
(function () {
  const TYPE_CHART = {
    normal: { rock: 0.5, ghost: 0, steel: 0.5 },
    fire: { fire: 0.5, water: 0.5, grass: 2, ice: 2, bug: 2, rock: 0.5, dragon: 0.5, steel: 2 },
    water: { fire: 2, water: 0.5, grass: 0.5, ground: 2, rock: 2, dragon: 0.5 },
    grass: { fire: 0.5, water: 2, grass: 0.5, poison: 0.5, ground: 2, flying: 0.5, bug: 0.5, rock: 2, dragon: 0.5, steel: 0.5 },
    electric: { water: 2, grass: 0.5, electric: 0.5, ground: 0, flying: 2, dragon: 0.5 },
    ice: { fire: 0.5, water: 0.5, grass: 2, ice: 0.5, ground: 2, flying: 2, dragon: 2, steel: 0.5 },
    fighting: { normal: 2, ice: 2, poison: 0.5, flying: 0.5, psychic: 0.5, bug: 0.5, rock: 2, ghost: 0, dark: 2, steel: 2, fairy: 0.5 },
    poison: { grass: 2, poison: 0.5, ground: 0.5, rock: 0.5, ghost: 0.5, steel: 0, fairy: 2 },
    ground: { fire: 2, grass: 0.5, electric: 2, poison: 2, flying: 0, bug: 0.5, rock: 2, steel: 2 },
    flying: { grass: 2, electric: 0.5, fighting: 2, bug: 2, rock: 0.5, steel: 0.5 },
    psychic: { fighting: 2, poison: 2, psychic: 0.5, dark: 0, steel: 0.5 },
    bug: { fire: 0.5, grass: 2, fighting: 0.5, poison: 0.5, flying: 0.5, psychic: 2, ghost: 0.5, dark: 2, steel: 0.5, fairy: 0.5 },
    rock: { fire: 2, ice: 2, fighting: 0.5, ground: 0.5, flying: 2, bug: 2, steel: 0.5 },
    ghost: { normal: 0, psychic: 2, ghost: 2, dark: 0.5 },
    dragon: { dragon: 2, steel: 0.5, fairy: 0 },
    dark: { fighting: 0.5, psychic: 2, ghost: 2, dark: 0.5, fairy: 0.5 },
    steel: { fire: 0.5, water: 0.5, electric: 0.5, ice: 2, rock: 2, steel: 0.5, fairy: 2 },
    fairy: { fire: 0.5, fighting: 2, poison: 0.5, dragon: 2, dark: 2, steel: 0.5 },
  };

  // Each place gives its own kinds of moves a lift. The Stadium favours nobody.
  const PLACE_LIFT = 1.2;
  const PLACE_TYPES = {
    jungle: ['grass', 'bug'], ocean: ['water'], mountains: ['flying', 'fighting'], cave: ['psychic', 'fairy'],
    volcano: ['fire', 'dragon'], city: ['electric', 'steel', 'normal'], snow: ['ice'], desert: ['ground', 'rock'],
    haunted: ['ghost', 'dark', 'poison'], stadium: [],
  };

  // Who cannot catch what.
  const IMMUNE = { burn: ['fire'], frozen: ['ice'], paralysis: ['electric'], poison: ['poison', 'steel'], sleep: [] };

  const OWN_TYPE = 1.5;            // a fire Pokemon's fire move hits harder
  const MOST_EFFECTIVE = 3;        // weak on both of its types: a huge hit, but not always a one-hit knockout
  const MAX_BOOST = 3;
  const HANG_ON = 0.12;            // chance to survive a knockout blow with 1 health, once a battle
  const STRUGGLE = { name: 'Struggle', power: 40, accuracy: 100, type: 'normal', recoil: 25, struggle: true };

  const typesOf = p => [p.type, p.type2].filter(Boolean);
  const effectiveness = (moveType, pokemon) =>
    Math.min(MOST_EFFECTIVE, typesOf(pokemon).reduce((k, type) => k * (TYPE_CHART[moveType]?.[type] ?? 1), 1));
  // How well a move works on a Pokemon. Struggle works on anyone: were Ghosts safe
  // from it, two of them out of moves would fight for ever.
  const effectOn = (move, pokemon) => (move.struggle ? 1 : effectiveness(move.type, pokemon));
  const placeLift = (moveType, place) => (PLACE_TYPES[place]?.includes(moveType) ? PLACE_LIFT : 1);
  const boosted = (stat, steps) => stat * (1 + steps * 0.4);

  // The bigger the move, the fewer times it can be used in a battle.
  function usesFor(move) {
    if (move.struggle) return Infinity;
    if (move.heal || move.fullHeal || move.selfDestruct) return 2;
    if (!move.power) return 3;
    if (move.power >= 110) return 3;
    if (move.power >= 80) return 5;
    return move.power >= 50 ? 8 : 12;
  }

  const newFighter = pokemon => ({
    pokemon, hp: pokemon.hp, status: null, stuck: 0, safe: 0, hungOn: false,
    boosts: { atk: 0, def: 0, spd: 0 }, uses: pokemon.attacks.map(usesFor),
  });
  const copy = f => ({ ...f, boosts: { ...f.boosts }, uses: [...f.uses] });

  // Called back: what it had built up is gone. Its health, illness and used moves stay.
  const rested = f => ({ ...copy(f), boosts: { atk: 0, def: 0, spd: 0 } });

  // The moves it can still make, as [{ move, slot, left }]; Struggle when all are used up.
  function movesOf(f) {
    const all = f.pokemon.attacks.map((move, slot) => ({ move, slot, left: f.uses[slot] }));
    return all.some(m => m.left > 0) ? all : [{ move: STRUGGLE, slot: -1, left: Infinity }];
  }

  const speedOf = f => boosted(f.pokemon.spd, f.boosts.spd) * (f.status === 'paralysis' ? 0.5 : 1);

  // A faster Pokemon sometimes dodges: 1% for every 4 points of speed over the
  // attacker, up to 25%. A slower one never does.
  const dodgeChance = (defender, attacker) => Math.min(25, Math.max(0, (speedOf(defender) - speedOf(attacker)) / 4));

  // The quicker of the two that open the battle goes first; a tie is a coin toss.
  const goesFirst = (one, two, random = Math.random) => (one.spd === two.spd ? (random() < 0.5 ? 1 : 2) : one.spd > two.spd ? 1 : 2);

  function damageOf(me, foe, move, { place, crit = false, roll = 1 } = {}) {
    const kind = effectOn(move, foe.pokemon);
    if (kind === 0) return 0;
    const guard = crit ? Math.min(0, foe.boosts.def) : foe.boosts.def;   // a critical hit goes straight through a raised guard
    const base = 20 * move.power * boosted(me.pokemon.atk, me.boosts.atk) / boosted(foe.pokemon.def, guard) / 50 + 2;
    const own = typesOf(me.pokemon).includes(move.type) ? OWN_TYPE : 1;
    return Math.max(1, Math.floor(base * kind * own * placeLift(move.type, place) * (crit ? 1.5 : 1) * (me.status === 'burn' ? 0.7 : 1) * roll));
  }

  const canCatch = (f, status) => !f.status && !typesOf(f.pokemon).some(t => IMMUNE[status].includes(t)) && !(f.safe > 0 && (status === 'sleep' || status === 'frozen'));

  // One whole turn. Says everything that happens, and hands back both fighters as
  // they are afterwards (`me`, `foe`); the ones passed in are left alone.
  //   lost        'sleep' | 'frozen' | 'paralysis' when it never gets to move
  //   recovered   'woke' | 'thawed' when it shakes that off first
  //   kind        'attack' | 'status' | 'heal' | 'boost' | 'transform'
  //   result      'hit' | 'miss' | 'dodge' | 'none' (no effect on that type)
  //   damage, effect (0 to 3), crit, hungOn, recoil, drained, healed, raised, caught, melted
  //   ailment     { status, damage } it suffers from at the end of its own turn
  function takeTurn({ attacker, defender, slot, place, random = Math.random }) {
    const me = copy(attacker), foe = copy(defender);
    const out = { me, foe, move: null, lost: null, recovered: null, kind: null, result: 'hit', damage: 0, effect: 1, crit: false, hungOn: false, recoil: 0, drained: 0, healed: 0, raised: [], caught: null, melted: false, ailment: null };
    const chance = percent => random() * 100 < percent;
    const done = () => {
      if (me.safe > 0) me.safe--;
      if (me.hp > 0 && (me.status === 'burn' || me.status === 'poison')) {
        const damage = Math.min(me.hp, Math.max(1, Math.floor(me.pokemon.hp / (me.status === 'burn' ? 14 : 10))));
        me.hp -= damage;
        out.ailment = { status: me.status, damage };
      }
      return out;
    };

    if (me.status === 'sleep' || me.status === 'frozen') {
      me.stuck++;
      // Asleep for one or two turns; ice gives way a third of the time and never holds past two.
      const free = me.stuck > 2 || (me.status === 'sleep' ? me.stuck === 2 && chance(50) : chance(33));
      if (!free) { out.lost = me.status; return done(); }
      out.recovered = me.status === 'sleep' ? 'woke' : 'thawed';
      me.status = null; me.stuck = 0; me.safe = 3;
    }
    if (me.status === 'paralysis' && chance(25)) { out.lost = 'paralysis'; return done(); }

    const move = slot < 0 ? STRUGGLE : me.pokemon.attacks[slot];
    out.move = move;
    if (slot >= 0) me.uses[slot]--;

    if (move.heal || move.fullHeal) {
      out.kind = 'heal';
      out.healed = Math.min(me.pokemon.hp - me.hp, move.fullHeal ? me.pokemon.hp : Math.floor(me.pokemon.hp * move.heal / 100));
      me.hp += out.healed;
      if (move.selfSleep) { me.status = 'sleep'; me.stuck = 0; }
      return done();
    }
    if (move.boostAtk || move.boostDef || move.boostSpd) {
      out.kind = 'boost';
      [['atk', move.boostAtk, move.boostAtk2 ? 2 : 1], ['def', move.boostDef, 1], ['spd', move.boostSpd, 1]].forEach(([stat, on, by]) => {
        if (!on || me.boosts[stat] >= MAX_BOOST) return;
        me.boosts[stat] = Math.min(MAX_BOOST, me.boosts[stat] + by);
        out.raised.push(stat);
      });
      return done();
    }
    if (move.transform) {
      out.kind = 'transform';
      const { type, type2, atk, def, spd, img, attacks } = foe.pokemon;
      me.pokemon = { ...me.pokemon, type, type2, atk, def, spd, img, attacks: attacks.map(a => ({ ...a })), transformed: true, originalName: me.pokemon.originalName || me.pokemon.name };
      me.uses = me.pokemon.attacks.map(usesFor);
      return done();
    }

    out.kind = move.power ? 'attack' : 'status';
    out.effect = effectOn(move, foe.pokemon);
    if (!chance(move.accuracy)) { out.result = 'miss'; return done(); }
    if (!move.priority && chance(dodgeChance(foe, me))) { out.result = 'dodge'; return done(); }
    if (out.effect === 0) { out.result = 'none'; if (move.selfDestruct) me.hp = 0; return done(); }

    if (move.power) {
      out.crit = chance(move.critBoost ? 25 : 8);
      out.damage = damageOf(me, foe, move, { place, crit: out.crit, roll: 0.85 + random() * 0.25 });
      if (out.damage >= foe.hp && foe.hp > 1 && !foe.hungOn && random() < HANG_ON) { out.hungOn = foe.hungOn = true; out.damage = foe.hp - 1; }
      out.damage = Math.min(out.damage, foe.hp);
      foe.hp -= out.damage;
      if (move.recoil) { out.recoil = Math.min(me.hp, Math.max(1, Math.floor(out.damage * move.recoil / 100))); me.hp -= out.recoil; }
      if (move.drainHP) { out.drained = Math.min(me.pokemon.hp - me.hp, Math.floor(out.damage / 2)); me.hp += out.drained; }
      if (move.selfDestruct) me.hp = 0;
      if (foe.status === 'frozen' && move.type === 'fire') { foe.status = null; foe.stuck = 0; out.melted = true; }
    }
    if (move.effect && foe.hp > 0 && !out.melted && (!move.power || chance(move.effectChance))) {
      if (canCatch(foe, move.effect)) { foe.status = out.caught = move.effect; foe.stuck = 0; }
      else if (!move.power) out.result = 'none';
    }
    return done();
  }

  const BattleRules = { TYPE_CHART, PLACE_TYPES, STRUGGLE, MAX_BOOST, typesOf, effectiveness, effectOn, placeLift, usesFor, newFighter, rested, movesOf, speedOf, dodgeChance, goesFirst, damageOf, takeTurn };
  if (typeof module !== 'undefined' && module.exports) module.exports = BattleRules;
  else window.BattleRules = BattleRules;
})();
