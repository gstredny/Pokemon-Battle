// The real Pokemon: their types, health, strength and moves. index.html loads
// this as a plain script; the Node tests and dev/balance.cjs require it.
// Change a number here, then run `node dev/balance.cjs` to see who wins too much.
(function () {
  const POKEDEX = [
    // Electric
    { id: 25, name: 'Pikachu', type: 'electric', hp: 112, atk: 82, def: 62, spd: 110, img: 'pikachu.gif', cry: 'mouse',
      attacks: [
        { name: 'Thunder', power: 110, accuracy: 70, type: 'electric', effect: 'paralysis', effectChance: 30 },
        { name: 'Thunderbolt', power: 90, accuracy: 100, type: 'electric', effect: 'paralysis', effectChance: 10 },
        { name: 'Quick Attack', power: 40, accuracy: 100, type: 'normal', priority: true },
        { name: 'Thunder Wave', power: 0, accuracy: 90, type: 'electric', effect: 'paralysis', effectChance: 100 },
      ] },
    { id: 135, name: 'Jolteon', type: 'electric', hp: 112, atk: 86, def: 68, spd: 130, img: 'jolteon.gif', cry: 'canine',
      attacks: [
        { name: 'Thunder', power: 110, accuracy: 70, type: 'electric', effect: 'paralysis', effectChance: 30 },
        { name: 'Thunderbolt', power: 90, accuracy: 100, type: 'electric', effect: 'paralysis', effectChance: 10 },
        { name: 'Shadow Ball', power: 80, accuracy: 100, type: 'ghost' },
        { name: 'Pin Missile', power: 75, accuracy: 95, type: 'bug' },
      ] },
    { id: 145, name: 'Zapdos', type: 'electric', type2: 'flying', hp: 130, atk: 90, def: 85, spd: 100, img: 'zapdos.gif', cry: 'bird',
      attacks: [
        { name: 'Thunder', power: 110, accuracy: 70, type: 'electric', effect: 'paralysis', effectChance: 30 },
        { name: 'Drill Peck', power: 80, accuracy: 100, type: 'flying' },
        { name: 'Heat Wave', power: 95, accuracy: 90, type: 'fire', effect: 'burn', effectChance: 10 },
        { name: 'Roost', power: 0, accuracy: 100, type: 'flying', heal: 50 },
      ] },

    // Fire
    { id: 6, name: 'Charizard', type: 'fire', type2: 'flying', hp: 120, atk: 84, def: 78, spd: 100, img: 'charizard.gif', cry: 'dragon',
      attacks: [
        { name: 'Fire Blast', power: 110, accuracy: 85, type: 'fire', effect: 'burn', effectChance: 30 },
        { name: 'Flamethrower', power: 90, accuracy: 100, type: 'fire', effect: 'burn', effectChance: 10 },
        { name: 'Dragon Claw', power: 80, accuracy: 100, type: 'dragon' },
        { name: 'Air Slash', power: 75, accuracy: 95, type: 'flying' },
      ] },
    { id: 59, name: 'Arcanine', type: 'fire', hp: 130, atk: 110, def: 80, spd: 95, img: 'arcanine.gif', cry: 'canine',
      attacks: [
        { name: 'Flare Blitz', power: 120, accuracy: 100, type: 'fire', recoil: 33 },
        { name: 'Extreme Speed', power: 80, accuracy: 100, type: 'normal', priority: true },
        { name: 'Wild Charge', power: 90, accuracy: 100, type: 'electric', recoil: 25 },
        { name: 'Morning Sun', power: 0, accuracy: 100, type: 'normal', heal: 50 },
      ] },
    { id: 136, name: 'Flareon', type: 'fire', hp: 118, atk: 126, def: 70, spd: 65, img: 'flareon.gif', cry: 'canine',
      attacks: [
        { name: 'Flare Blitz', power: 120, accuracy: 100, type: 'fire', recoil: 33 },
        { name: 'Superpower', power: 120, accuracy: 100, type: 'fighting' },
        { name: 'Iron Tail', power: 100, accuracy: 75, type: 'steel' },
        { name: 'Quick Attack', power: 40, accuracy: 100, type: 'normal', priority: true },
      ] },
    { id: 146, name: 'Moltres', type: 'fire', type2: 'flying', hp: 125, atk: 96, def: 86, spd: 90, img: 'moltres.gif', cry: 'bird',
      attacks: [
        { name: 'Fire Blast', power: 110, accuracy: 85, type: 'fire', effect: 'burn', effectChance: 30 },
        { name: 'Hurricane', power: 110, accuracy: 70, type: 'flying' },
        { name: 'Solar Beam', power: 120, accuracy: 100, type: 'grass' },
        { name: 'Roost', power: 0, accuracy: 100, type: 'flying', heal: 50 },
      ] },

    // Water
    { id: 9, name: 'Blastoise', type: 'water', hp: 136, atk: 82, def: 98, spd: 78, img: 'blastoise.gif', cry: 'turtle',
      attacks: [
        { name: 'Hydro Pump', power: 110, accuracy: 80, type: 'water' },
        { name: 'Surf', power: 90, accuracy: 100, type: 'water' },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Flash Cannon', power: 80, accuracy: 100, type: 'steel' },
      ] },
    { id: 130, name: 'Gyarados', type: 'water', type2: 'flying', hp: 130, atk: 118, def: 79, spd: 81, img: 'gyarados.gif', cry: 'dragon',
      attacks: [
        { name: 'Waterfall', power: 80, accuracy: 100, type: 'water' },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Crunch', power: 80, accuracy: 100, type: 'dark' },
        { name: 'Dragon Dance', power: 0, accuracy: 100, type: 'dragon', boostAtk: true, boostSpd: true },
      ] },
    { id: 134, name: 'Vaporeon', type: 'water', hp: 200, atk: 70, def: 64, spd: 65, img: 'vaporeon.gif', cry: 'canine',
      attacks: [
        { name: 'Hydro Pump', power: 110, accuracy: 80, type: 'water' },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Shadow Ball', power: 80, accuracy: 100, type: 'ghost' },
        { name: 'Wish', power: 0, accuracy: 100, type: 'normal', heal: 50 },
      ] },
    { id: 131, name: 'Lapras', type: 'ice', type2: 'water', hp: 172, atk: 82, def: 78, spd: 60, img: 'lapras.gif', cry: 'whale',
      attacks: [
        { name: 'Blizzard', power: 110, accuracy: 70, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Surf', power: 90, accuracy: 100, type: 'water' },
        { name: 'Thunderbolt', power: 90, accuracy: 100, type: 'electric', effect: 'paralysis', effectChance: 10 },
        { name: 'Freeze-Dry', power: 70, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
      ] },
    { id: 144, name: 'Articuno', type: 'ice', type2: 'flying', hp: 130, atk: 85, def: 100, spd: 85, img: 'articuno.gif', cry: 'bird',
      attacks: [
        { name: 'Blizzard', power: 110, accuracy: 70, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Hurricane', power: 110, accuracy: 70, type: 'flying' },
        { name: 'Freeze-Dry', power: 70, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Roost', power: 0, accuracy: 100, type: 'flying', heal: 50 },
      ] },

    // Grass
    { id: 3, name: 'Venusaur', type: 'grass', type2: 'poison', hp: 130, atk: 82, def: 83, spd: 80, img: 'venusaur.gif', cry: 'frog',
      attacks: [
        { name: 'Solar Beam', power: 120, accuracy: 100, type: 'grass' },
        { name: 'Sludge Bomb', power: 90, accuracy: 100, type: 'poison', effect: 'poison', effectChance: 30 },
        { name: 'Sleep Powder', power: 0, accuracy: 75, type: 'grass', effect: 'sleep', effectChance: 100 },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
      ] },
    { id: 103, name: 'Exeggutor', type: 'grass', type2: 'psychic', hp: 135, atk: 95, def: 85, spd: 55, img: 'exeggutor.gif', cry: 'plant',
      attacks: [
        { name: 'Solar Beam', power: 120, accuracy: 100, type: 'grass' },
        { name: 'Psychic', power: 90, accuracy: 100, type: 'psychic' },
        { name: 'Sleep Powder', power: 0, accuracy: 75, type: 'grass', effect: 'sleep', effectChance: 100 },
        { name: 'Explosion', power: 250, accuracy: 100, type: 'normal', selfDestruct: true },
      ] },

    // Psychic
    { id: 65, name: 'Alakazam', type: 'psychic', hp: 104, atk: 92, def: 62, spd: 120, img: 'alakazam.gif', cry: 'psychic',
      attacks: [
        { name: 'Psychic', power: 90, accuracy: 100, type: 'psychic' },
        { name: 'Shadow Ball', power: 80, accuracy: 100, type: 'ghost' },
        { name: 'Focus Blast', power: 120, accuracy: 70, type: 'fighting' },
        { name: 'Recover', power: 0, accuracy: 100, type: 'psychic', heal: 50 },
      ] },
    { id: 150, name: 'Mewtwo', type: 'psychic', hp: 128, atk: 95, def: 80, spd: 130, img: 'mewtwo.gif', cry: 'psychic',
      attacks: [
        { name: 'Psystrike', power: 100, accuracy: 100, type: 'psychic' },
        { name: 'Aura Sphere', power: 80, accuracy: 100, type: 'fighting' },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Calm Mind', power: 0, accuracy: 100, type: 'psychic', boostAtk: true, boostDef: true },
      ] },
    { id: 151, name: 'Mew', type: 'psychic', hp: 128, atk: 92, def: 90, spd: 100, img: 'mew.gif', cry: 'fairy',
      attacks: [
        { name: 'Psychic', power: 90, accuracy: 100, type: 'psychic' },
        { name: 'Aura Sphere', power: 80, accuracy: 100, type: 'fighting' },
        { name: 'Fire Blast', power: 110, accuracy: 85, type: 'fire', effect: 'burn', effectChance: 30 },
        { name: 'Soft-Boiled', power: 0, accuracy: 100, type: 'normal', heal: 50 },
      ] },

    // Ghost
    { id: 94, name: 'Gengar', type: 'ghost', type2: 'poison', hp: 112, atk: 88, def: 70, spd: 110, img: 'gengar.gif', cry: 'ghost',
      attacks: [
        { name: 'Shadow Ball', power: 80, accuracy: 100, type: 'ghost' },
        { name: 'Sludge Wave', power: 95, accuracy: 100, type: 'poison', effect: 'poison', effectChance: 10 },
        { name: 'Hypnosis', power: 0, accuracy: 60, type: 'psychic', effect: 'sleep', effectChance: 100 },
        { name: 'Focus Blast', power: 120, accuracy: 70, type: 'fighting' },
      ] },

    // Fighting
    { id: 68, name: 'Machamp', type: 'fighting', hp: 130, atk: 130, def: 80, spd: 55, img: 'machamp.gif', cry: 'fighter',
      attacks: [
        { name: 'Dynamic Punch', power: 100, accuracy: 50, type: 'fighting' },
        { name: 'Cross Chop', power: 100, accuracy: 80, type: 'fighting', critBoost: true },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Bulk Up', power: 0, accuracy: 100, type: 'fighting', boostAtk: true, boostDef: true },
      ] },

    // Rock/Ground
    { id: 76, name: 'Golem', type: 'rock', type2: 'ground', hp: 120, atk: 108, def: 118, spd: 45, img: 'golem.gif', cry: 'rock',
      attacks: [
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Stone Edge', power: 100, accuracy: 80, type: 'rock', critBoost: true },
        { name: 'Explosion', power: 250, accuracy: 100, type: 'normal', selfDestruct: true },
        { name: 'Stealth Rock', power: 40, accuracy: 100, type: 'rock' },
      ] },
    { id: 112, name: 'Rhydon', type: 'ground', type2: 'rock', hp: 135, atk: 118, def: 104, spd: 40, img: 'rhydon.gif', cry: 'beast',
      attacks: [
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Stone Edge', power: 100, accuracy: 80, type: 'rock', critBoost: true },
        { name: 'Megahorn', power: 120, accuracy: 85, type: 'bug' },
        { name: 'Swords Dance', power: 0, accuracy: 100, type: 'normal', boostAtk: true, boostAtk2: true },
      ] },

    // Dragon
    { id: 149, name: 'Dragonite', type: 'dragon', type2: 'flying', hp: 126, atk: 102, def: 84, spd: 80, img: 'dragonite.gif', cry: 'dragon',
      attacks: [
        { name: 'Outrage', power: 120, accuracy: 100, type: 'dragon' },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Fire Punch', power: 75, accuracy: 100, type: 'fire', effect: 'burn', effectChance: 10 },
        { name: 'Dragon Dance', power: 0, accuracy: 100, type: 'dragon', boostAtk: true, boostSpd: true },
      ] },

    // Normal
    { id: 143, name: 'Snorlax', type: 'normal', hp: 200, atk: 104, def: 64, spd: 30, img: 'snorlax.gif', cry: 'beast',
      attacks: [
        { name: 'Body Slam', power: 85, accuracy: 100, type: 'normal', effect: 'paralysis', effectChance: 30 },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Crunch', power: 80, accuracy: 100, type: 'dark' },
        { name: 'Rest', power: 0, accuracy: 100, type: 'psychic', fullHeal: true, selfSleep: true },
      ] },
    { id: 113, name: 'Chansey', type: 'normal', hp: 250, atk: 70, def: 56, spd: 50, img: 'chansey.gif', cry: 'fairy',
      attacks: [
        { name: 'Seismic Toss', power: 60, accuracy: 100, type: 'fighting' },
        { name: 'Thunder Wave', power: 0, accuracy: 90, type: 'electric', effect: 'paralysis', effectChance: 100 },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Soft-Boiled', power: 0, accuracy: 100, type: 'normal', heal: 50 },
      ] },
    { id: 128, name: 'Tauros', type: 'normal', hp: 106, atk: 92, def: 86, spd: 110, img: 'tauros.gif', cry: 'beast',
      attacks: [
        { name: 'Body Slam', power: 85, accuracy: 100, type: 'normal', effect: 'paralysis', effectChance: 30 },
        { name: 'Earthquake', power: 100, accuracy: 100, type: 'ground' },
        { name: 'Rock Slide', power: 75, accuracy: 90, type: 'rock' },
        { name: 'Iron Head', power: 80, accuracy: 100, type: 'steel' },
      ] },

    // Fairy
    { id: 36, name: 'Clefable', type: 'fairy', hp: 145, atk: 80, def: 80, spd: 60, img: 'clefable.gif', cry: 'fairy',
      attacks: [
        { name: 'Moonblast', power: 95, accuracy: 100, type: 'fairy' },
        { name: 'Thunderbolt', power: 90, accuracy: 100, type: 'electric', effect: 'paralysis', effectChance: 10 },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice', effect: 'frozen', effectChance: 10 },
        { name: 'Soft-Boiled', power: 0, accuracy: 100, type: 'normal', heal: 50 },
      ] },

    // Bug
    { id: 123, name: 'Scyther', type: 'bug', type2: 'flying', hp: 114, atk: 112, def: 82, spd: 105, img: 'scyther.gif', cry: 'bug',
      attacks: [
        { name: 'X-Scissor', power: 80, accuracy: 100, type: 'bug' },
        { name: 'Aerial Ace', power: 60, accuracy: 100, type: 'flying' },
        { name: 'Night Slash', power: 70, accuracy: 100, type: 'dark', critBoost: true },
        { name: 'Swords Dance', power: 0, accuracy: 100, type: 'normal', boostAtk: true, boostAtk2: true },
      ] },

    // Rock/Flying
    { id: 142, name: 'Aerodactyl', type: 'rock', type2: 'flying', hp: 105, atk: 105, def: 65, spd: 130, img: 'aerodactyl.gif', cry: 'bird',
      attacks: [
        { name: 'Rock Slide', power: 75, accuracy: 90, type: 'rock' },
        { name: 'Sky Attack', power: 140, accuracy: 90, type: 'flying' },
        { name: 'Crunch', power: 80, accuracy: 100, type: 'dark' },
        { name: 'Iron Head', power: 80, accuracy: 100, type: 'steel' },
      ] },
    { id: 34, name: 'Nidoking', type: 'poison', type2: 'ground', hp: 98, atk: 102, def: 78, spd: 85, img: 'nidoking.gif', cry: 'beast',
      attacks: [
        { name: 'Earth Power', power: 90, accuracy: 100, type: 'ground' },
        { name: 'Sludge Bomb', power: 90, accuracy: 100, type: 'poison' },
        { name: 'Thunderbolt', power: 90, accuracy: 100, type: 'electric' },
        { name: 'Ice Beam', power: 90, accuracy: 100, type: 'ice' },
      ] },
    { id: 132, name: 'Ditto', type: 'normal', hp: 215, atk: 48, def: 48, spd: 48, img: 'ditto.gif', cry: 'beast',
      attacks: [
        { name: 'Transform', power: 0, accuracy: 100, type: 'normal', transform: true },
        { name: 'Struggle', power: 50, accuracy: 100, type: 'normal' },
      ] },
  ];

  if (typeof module !== 'undefined' && module.exports) module.exports = { POKEDEX };
  else window.POKEDEX = POKEDEX;
})();
