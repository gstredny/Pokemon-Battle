// What the family can wear, and what each of them starts out in. The players
// pick from this in the dressing room (index.html); dressing-room.js puts it on
// the 3D models, whose pieces carry the same names (dev/blender/people.py).
//
// An outfit is { top: { cut, print, colour }, bottom: {...}, shoes: { colour },
// hat: { cut, colour }, neck: {...}, back: {...} }.
(function (root) {
  const COLOURS = {
    red: '#e5252f', orange: '#ff8a1f', yellow: '#ffc91f', green: '#23a955', teal: '#14b3b8',
    blue: '#2f6fe4', purple: '#8a4fd8', pink: '#ff6fae', white: '#f6f4ee', black: '#24252e',
  };
  const PRINTS = [
    { id: 'plain', name: 'Plain', icon: '🎨' },
    { id: 'stripes', name: 'Stripes', icon: '🦓' },
    { id: 'stars', name: 'Stars', icon: '⭐' },
    { id: 'spots', name: 'Spots', icon: '🔴' },
    { id: 'hearts', name: 'Hearts', icon: '❤️' },
    { id: 'flowers', name: 'Flowers', icon: '🌼' },
    { id: 'lightning', name: 'Lightning', icon: '⚡' },
    { id: 'icecream', name: 'Ice cream', icon: '🍦' },
    { id: 'rainbow', name: 'Rainbow', icon: '🌈' },
    { id: 'checks', name: 'Checkers', icon: '🏁' },
  ];
  // The tabs of the dressing room. `covers`: wearing this cut leaves no room for another slot.
  const SLOTS = [
    { id: 'top', name: 'Tops', icon: '👕', prints: true, cuts: [
      { id: 'tee', name: 'T-shirt', icon: '👕' }, { id: 'long', name: 'Sweater', icon: '🧶' },
      { id: 'jacket', name: 'Jacket', icon: '🧥' }, { id: 'dungarees', name: 'Overalls', icon: '🧑‍🌾', covers: 'bottom' }] },
    { id: 'bottom', name: 'Bottoms', icon: '👖', prints: true, cuts: [
      { id: 'trousers', name: 'Pants', icon: '👖' }, { id: 'shorts', name: 'Shorts', icon: '🩳' }, { id: 'skirt', name: 'Skirt', icon: '👗' }] },
    { id: 'shoes', name: 'Shoes', icon: '👟', cuts: [{ id: 'sneakers', name: 'Sneakers', icon: '👟' }] },
    { id: 'hat', name: 'Hats', icon: '🧢', cuts: [
      { id: 'none', name: 'None', icon: '🚫' }, { id: 'cap', name: 'Cap', icon: '🧢' }, { id: 'crown', name: 'Crown', icon: '👑' },
      { id: 'unicorn', name: 'Unicorn', icon: '🦄', fixed: true }, { id: 'bow', name: 'Bow', icon: '🎀' }, { id: 'goggles', name: 'Goggles', icon: '🥽' },
      { id: 'flowers', name: 'Flowers', icon: '🌸', fixed: true }, { id: 'straw', name: 'Sun hat', icon: '👒' }] },
    { id: 'neck', name: 'Neck', icon: '🧣', cuts: [
      { id: 'none', name: 'None', icon: '🚫' }, { id: 'scarf', name: 'Scarf', icon: '🧣' }, { id: 'garland', name: 'Flowers', icon: '🌺', fixed: true },
      { id: 'medal', name: 'Medal', icon: '🏅' }, { id: 'beads', name: 'Beads', icon: '📿' }] },
    { id: 'back', name: 'Back', icon: '🦸', cuts: [
      { id: 'none', name: 'None', icon: '🚫' }, { id: 'cape', name: 'Cape', icon: '🦸' }, { id: 'wings', name: 'Wings', icon: '🦋' },
      { id: 'balloons', name: 'Balloons', icon: '🎈' }, { id: 'tail', name: 'Rainbow tail', icon: '🌈', fixed: true }] },
  ];

  const wear = (cut, colour, print) => (print ? { cut, colour, print } : { cut, colour });
  const STARTING = {
    george: { top: wear('tee', 'teal', 'icecream'), bottom: wear('shorts', 'white', 'plain'), shoes: wear('sneakers', 'red'), hat: wear('straw', 'red'), neck: wear('garland', 'red'), back: wear('none', 'red') },
    lauren: { top: wear('jacket', 'green', 'flowers'), bottom: wear('trousers', 'white', 'plain'), shoes: wear('sneakers', 'pink'), hat: wear('flowers', 'pink'), neck: wear('beads', 'yellow'), back: wear('none', 'pink') },
    georgie: { top: wear('jacket', 'yellow', 'stars'), bottom: wear('trousers', 'black', 'lightning'), shoes: wear('sneakers', 'red'), hat: wear('goggles', 'red'), neck: wear('scarf', 'red'), back: wear('none', 'red') },
    dora: { top: wear('tee', 'purple', 'rainbow'), bottom: wear('skirt', 'pink', 'stars'), shoes: wear('sneakers', 'yellow'), hat: wear('unicorn', 'white'), neck: wear('none', 'pink'), back: wear('tail', 'pink') },
    winnie: { top: wear('dungarees', 'blue', 'spots'), bottom: wear('trousers', 'blue', 'plain'), shoes: wear('sneakers', 'yellow'), hat: wear('bow', 'red'), neck: wear('none', 'red'), back: wear('balloons', 'red') },
  };
  const KEY = 'outfits';

  // A whole, wearable outfit from whatever was saved: anything missing or no longer on offer
  // falls back to what this person starts in.
  function tidy(id, saved) {
    const out = {};
    for (const slot of SLOTS) {
      const usual = STARTING[id][slot.id], picked = (saved && typeof saved === 'object' && saved[slot.id]) || {};
      out[slot.id] = {
        cut: slot.cuts.some(c => c.id === picked.cut) ? picked.cut : usual.cut,
        colour: Object.hasOwn(COLOURS, picked.colour) ? picked.colour : usual.colour,
        ...(slot.prints && { print: PRINTS.some(p => p.id === picked.print) ? picked.print : usual.print }),
      };
    }
    return out;
  }

  // The model's pieces to show for an outfit, by name.
  function pieces(outfit) {
    const all = new Set(['shoes', 'socks']);
    const covered = SLOTS.flatMap(slot => slot.cuts.filter(c => c.covers && outfit[slot.id].cut === c.id).map(c => c.covers));
    for (const slot of SLOTS) {
      if (slot.id !== 'shoes' && !covered.includes(slot.id) && outfit[slot.id].cut !== 'none') all.add(`${slot.id}_${outfit[slot.id].cut}`);
    }
    if (all.has('bottom_trousers') || all.has('top_dungarees')) all.delete('socks');       // long trousers hide them
    return all;
  }

  function surprise(random = Math.random) {
    const any = list => list[Math.floor(random() * list.length)];
    const out = {};
    for (const slot of SLOTS) {
      out[slot.id] = { cut: any(slot.cuts).id, colour: any(Object.keys(COLOURS)), ...(slot.prints && { print: any(PRINTS).id }) };
    }
    return out;
  }

  // What each person wore last, and the little picture of them in it, kept on this phone.
  // With storage full or turned off the clothes still go on; they are just forgotten later.
  function read() {
    try { const all = JSON.parse(localStorage.getItem(KEY)); return all && typeof all === 'object' ? all : {}; } catch (e) { return {}; }
  }
  const has = id => Object.hasOwn(STARTING, id);
  function saved(id) {
    const mine = read()[id], picture = mine?.picture;
    return { outfit: tidy(id, mine?.outfit), picture: typeof picture === 'string' && picture.startsWith('data:image/') ? picture : null };
  }
  function save(id, outfit, picture) {
    try { localStorage.setItem(KEY, JSON.stringify({ ...read(), [id]: { outfit, picture } })); } catch (e) { console.warn('The outfit could not be saved:', e); }
  }

  const Wardrobe = { COLOURS, PRINTS, SLOTS, STARTING, tidy, pieces, surprise, has, saved, save };
  if (typeof module !== 'undefined' && module.exports) module.exports = Wardrobe;
  else root.Wardrobe = Wardrobe;
})(typeof window !== 'undefined' ? window : globalThis);
