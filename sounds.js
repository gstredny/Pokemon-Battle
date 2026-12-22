// Every sound in the game: real recordings (CC0; credits in sounds/LICENSES.md,
// built by dev/sounds/build_sounds.py). Nothing here is made by the computer and
// nothing loops: a sound plays once, when something happens. They all go through
// the AudioContext in music.js, so the mute button silences them.
//   Sounds.play('miss')                one sound; { volume, rate, late } if wanted
//   Sounds.leave('fire', 'beam')       an attack setting off (type, style from move-effects.js)
//   Sounds.land('fire', 'beam')        that attack arriving
//   Sounds.hit({ effect, crit })       the blow on the body, on top of `land`
//   Sounds.cry(pokemon)                its voice; { rate } lower for a faint
//   Sounds.warm()                      loads the battle's sounds before they are needed
(function () {
  // Sounds with several recordings (hit-1.mp3, hit-2.mp3...), so a battle doesn't repeat itself.
  const TAKES = { hit: 3, 'hit-big': 2, miss: 2 };

  // What a move sounds like as it sets off and as it lands. The style says how it
  // travels, so a Thunder cracks from the sky and a Rock Slide rumbles down
  // whatever its type; otherwise the type decides. [sound, volume]
  const RUSH = [['rush', 0.8]];
  const LEAVE_STYLE = {
    dash: type => [...RUSH, ...(BY_BODY.has(type) ? [] : [[`move-${type}`, 0.45]])],
    quake: () => [['quake', 1]],
    rockfall: () => [['rockfall', 1]],
    storm: type => [['gust', 0.9], ...(BY_BODY.has(type) || type === 'flying' ? [] : [[`move-${type}`, 0.6]])],
    blast: () => RUSH,
  };
  const LAND_STYLE = {
    bolt: () => [['thunder', 1]],
    rockfall: () => [['land-rock', 1]],
    blast: () => [['explosion', 1]],
  };
  const LEAVE_TYPE = { normal: 'rush', fighting: 'rush', rock: 'rockfall', ground: 'quake' };
  const LAND_TYPE = { normal: null, fighting: null };   // just the blow itself
  // Types whose moves are the Pokemon's own body: a charge needs no second sound.
  const BY_BODY = new Set(['normal', 'fighting', 'rock', 'ground']);

  const attackSounds = (when, type, style) => {
    const special = (when === 'leave' ? LEAVE_STYLE : LAND_STYLE)[style];
    if (special) return special(type);
    const names = when === 'leave' ? LEAVE_TYPE : LAND_TYPE;
    const name = type in names ? names[type] : `${when === 'leave' ? 'move' : 'land'}-${type}`;
    return name ? [[name, 0.9]] : [];
  };

  // Big, sturdy Pokemon sound deeper and small ones higher, so two with the same
  // kind of voice can be told apart. Always the same for the same Pokemon.
  const voice = ({ name = '', hp = 120 }) => {
    let code = 0;
    for (const c of name) code = (code * 31 + c.charCodeAt(0)) % 997;
    return Math.min(1.15, Math.max(0.78, 1.12 - (hp - 100) * 0.0025)) * (0.94 + code / 997 * 0.12);
  };

  // Every file, in the order a battle is likely to want them.
  const TYPES = ['normal', 'fire', 'water', 'electric', 'grass', 'ice', 'fighting', 'flying', 'psychic', 'ghost', 'dragon', 'poison', 'fairy', 'dark', 'steel', 'bug', 'rock', 'ground'];
  const takes = name => (TAKES[name] ? Array.from({ length: TAKES[name] }, (_, i) => `${name}-${i + 1}`) : [name]);
  const FILES = [...new Set([
    ...['tap', 'vs', 'thunder', 'land-rock', 'throw', 'ball-open', 'rush', 'hit', 'hit-big', 'miss'].flatMap(takes),
    ...TYPES.flatMap(type => ['leave', 'land'].flatMap(when => attackSounds(when, type).map(([name]) => name))),
    'gust', 'quake', 'rockfall', 'explosion', 'faint', 'woah', 'heal', 'boost', 'recall', 'cheer',
    ...['mouse', 'dragon', 'canine', 'bird', 'beast', 'ghost', 'fairy', 'whale', 'rock', 'plant', 'psychic', 'frog', 'fighter', 'turtle', 'bug'].map(cry => `cry-${cry}`),
  ])];

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = { attackSounds, voice, FILES, TYPES };
    return;
  }

  const buffers = new Map();   // name -> AudioBuffer, or a Promise while it loads
  const lastTake = {}, lastTime = {};
  const folder = new URL('sounds/', document.currentScript.src).href;   // beside this file, from any page

  const load = name => {
    if (buffers.has(name)) return buffers.get(name);
    const loading = fetch(`${folder}${name}.mp3`)
      .then(r => { if (!r.ok) throw new Error(`${name}: ${r.status}`); return r.arrayBuffer(); })
      .then(bytes => new Promise((ok, fail) => Music.context().decodeAudioData(bytes, ok, fail)))
      .then(buffer => { buffers.set(name, buffer); return buffer; },
            err => { console.warn('Sounds:', err.message || err); buffers.delete(name); return null; });   // the next play tries again
    buffers.set(name, loading);
    return loading;
  };

  // Everything meets in one limiter, so a crowded moment is full instead of crackling.
  let mix = null;
  const output = () => {
    const ctx = Music.context();
    if (mix) return mix;
    mix = ctx.createDynamicsCompressor();
    mix.threshold.value = -9;
    mix.knee.value = 6;
    mix.ratio.value = 12;
    mix.attack.value = 0.002;
    mix.release.value = 0.15;
    mix.connect(ctx.destination);
    return mix;
  };

  const start = (buffer, volume, rate) => {
    const ctx = Music.context();
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.playbackRate.value = rate;
    const gain = ctx.createGain();
    gain.gain.value = volume;
    source.connect(gain);
    gain.connect(output());
    source.onended = () => gain.disconnect();
    source.start();
  };

  // `late`: how many seconds after its moment a sound that is still loading may come. After that it is left out.
  const play = (name, { volume = 0.8, rate = 1, late = 0.25 } = {}) => {
    if (Music.muted) return;
    const now = performance.now() / 1000;
    if (now - (lastTime[name] ?? -1) < 0.05) return;   // two at once (a double faint) is only louder
    lastTime[name] = now;
    let file = name;
    if (TAKES[name]) {
      const last = lastTake[name] ?? -1;
      const take = last < 0 ? Math.floor(Math.random() * TAKES[name]) : (last + 1 + Math.floor(Math.random() * (TAKES[name] - 1))) % TAKES[name];
      lastTake[name] = take;
      file = `${name}-${take + 1}`;
    }
    const pitch = rate * (0.95 + Math.random() * 0.1);
    const buffer = load(file);
    if (buffer instanceof AudioBuffer) return start(buffer, volume, pitch);
    buffer.then(ready => { if (ready && !Music.muted && performance.now() / 1000 - now < late) start(ready, volume, pitch); });
  };

  const all = sounds => sounds.forEach(([name, volume]) => play(name, { volume }));
  const leave = (type, style) => all(attackSounds('leave', type, style));
  const land = (type, style) => all(attackSounds('land', type, style));

  const hit = ({ effect = 1, crit = false } = {}) => {
    if (effect > 1 || crit) play('hit-big', { volume: 1 });
    else play('hit', { volume: effect < 1 ? 0.4 : 0.8 });
    if (crit) play('woah', { volume: 0.6 });   // the kids watching can't believe it
  };

  const cry = (pokemon, { rate = 1, volume = 0.7 } = {}) => play(`cry-${pokemon.cry}`, { volume, rate: rate * voice(pokemon), late: 0.8 });

  // One after another, the ones every battle needs first, so a slow phone
  // still has its connection for the game.
  let warming = null;
  const warm = () => warming ??= (async () => { for (const name of FILES) await load(name); })();

  window.Sounds = { play, leave, land, hit, cry, warm, load };
})();
