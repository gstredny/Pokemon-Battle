# Pokemon Battle

A two-player Pokemon battle game that installs on a phone like a real app.
Two kids share one phone. After a short intro, each picks a trainer,
they take turns picking Pokemon until each has three, pick where to battle,
then take turns fighting.
The battle plays out in 3D: the trainers throw their pokeballs, the Pokemon
come out at their real Pokedex sizes, and every attack, hit and faint is
animated. A phone that cannot draw 3D gets the classic 2D battle instead.

## Play it

**On a phone:** open the site, then use the browser's "Add to Home Screen"
option. It then launches full-screen with no address bar, and works with no
internet connection.

**On a computer:**

```
python3 -m http.server 8777 --directory .
```

Then open http://localhost:8777/index.html

## Adding a kid's monster

1. Print the card: open `monster-card.html` (or
   https://gstredny.github.io/Pokemon-Battle/monster-card.html) and press Print.
2. The kid draws a monster in the big box. Ask "What's its name?" and "What can
   it do?" and write down what they say.
3. Photograph the card, flat and in good light. AirDrop it to the Mac and save
   it in `monsters/cards/`. That folder stays out of git.
4. Ask Claude: "add the monster in monsters/cards/<file>, made by <nickname>".
   The nickname shows on the public website. Claude picks the type, stats and
   powers to match what the kid said, cuts out the drawing, tests it, and pushes.

Tools, set up once:

```
python3 -m venv .venv
.venv/bin/pip install pillow
```

Cut out a drawing (an iPhone photo that arrives as `.HEIC` needs converting first):

```
sips -s format jpeg monsters/cards/card.heic --out monsters/cards/card.jpg
.venv/bin/python tools/cutout.py grid monsters/cards/card.jpg /tmp/grid.jpg
.venv/bin/python tools/cutout.py cut monsters/cards/card.jpg LEFT TOP RIGHT BOTTOM monsters/<slug>.png
```

The 3D battle shows the picture itself, the same way it shows real Pokemon.

A finished picture (from an art app, with a background) goes through the Mac's
"lift the subject" feature instead:

```
swift tools/lift-subject.swift ~/Downloads/MONSTER.png /tmp/lifted.png
.venv/bin/python tools/cutout.py fit /tmp/lifted.png monsters/<slug>.png
```

Tests:

```
node --test tests/*.test.js
.venv/bin/python -m unittest discover -s tests -p 'test_*.py'
```

## How it is built

The game lives in `index.html`: the React components and the styles. The real
Pokemon live in `pokedex.js`, kids' monsters in `kid-monsters.js`, and everything
that decides a turn in `battle-rules.js`. The 3D battlefield lives in
`battle3d.js` (arenas, trainers, pokeballs, effects) on top of Three.js in
`vendor/`. There is no build step and nothing to install. Edit, save, reload.

React and the JSX compiler load from a CDN. `sw.js` saves the whole game in the
background so it works offline. When online, it always loads the newest files
first, so a new version shows the next time the game opens.

| File | What it is |
|---|---|
| `index.html` | The game: screens and the HUD over the battlefield. |
| `pokedex.js` | The 30 real Pokemon: types, stats and moves. |
| `battle-rules.js` | What a turn does: damage, types, dodges, illness, moves running out, who goes first. The game, the tests and `dev/balance.cjs` all use this one file. |
| `battle3d.js` | The 3D battlefield. `dev/README.md` covers working on it. |
| `sprite-card.js`, `gif-frames.js` | A Pokemon's animated sprite in the 3D scene. |
| `sprite-parts.js` | Takes a real Pokemon's sprite apart: true colours, painted shade, outlines, eyes and flames. |
| `sprite-relief.js` | Builds those parts up into a rounded, lit body with fur, scales, rock, feathers or skin. |
| `trainer-cloth.js`, `half-joints.js` | Cloth, skin and hair on the show trainers; joints that bend without pinching. |
| `wardrobe.js`, `dressing-room.js` | What the family can wear, and the dressing room that puts it on them. Each phone remembers its own outfits. |
| `particles.js`, `glow.js` | Fire, smoke, dust and sparks; the glow around bright things. |
| `arenas/` | The ten places. `arenas/thumbs/` holds their pictures for the picker. |
| `move-effects.js`, `effect-kit.js` | Each move type's 3D effect, and the pieces they are made of. |
| `models/` | The trainers' 3D models and the props, built in Blender. |
| `vendor/` | Three.js, which draws the 3D. |
| `sw.js` | Caches the game for offline play. |
| `assets.json` | The list of files `sw.js` caches. |
| `manifest.json` | Makes it installable as a phone app. |
| `*.gif` | Pokemon sprites. |
| `*.png` | Trainer sprites and app icons. |
| `monster-card.html` | The printable card kids draw on. |
| `kid-monsters.js` | Every kid's monster. |
| `music.js` | The songs, written as notes, and their player. No song plays for now (sound effects only); it also holds the mute switch every sound shares. |
| `sounds.js`, `sounds/` | Every sound, all real CC0 recordings: a voice for each Pokemon, attacks setting off and landing, blows, balls, the crowd. Nothing is made by the computer and nothing loops; a place is heard for five seconds as the battle opens. Built by `python3 dev/sounds/build_sounds.py`; credits in `sounds/LICENSES.md`. |
| `card-rules.js` | Turns a kid's monster into stats and moves. |
| `monsters/` | Cut-out drawings of kid monsters. |
| `tools/cutout.py` | Cuts a drawing out of a card photo. |

## Who wins

`node dev/balance.cjs` plays 40,000 battles with fixed dice and prints how often
each Pokemon wins, for good players and for small kids tapping anything. Run it
after changing `pokedex.js`, `battle-rules.js` or a kid's card. The tests fail if a
real Pokemon wins more than 64% or less than 35% of its battles.

## After you change anything

Bump `CACHE_VERSION` in `sw.js` (for example `v8` to `v9`). That clears the
offline copy on phones and saves the new one.

If you add or rename any file the game loads, put it in `assets.json` too
(`node --test tests/offline.test.js` checks).

To check a change end to end, `node dev/play-check.mjs` plays a whole battle in
a headless browser (see the top of that file for the one-time setup).
