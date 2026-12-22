# Realistic battles

Status: in progress

## Intent Contract

### Today the customer/user sees

George's words, 2026-12-21:

> those people still look the same. Why don't they look more realistic? Like Aster 6.3 makes stuff way more realistic looking. Why can't we do that? Do we need like a graphics card or something to make it better?

And from the first request: "if the same Pokemon works and beats everyone every time, it's not fun."

### After this change the customer/user should see

> Can you explore and improve just the overall graphics capability and experience for this game so that it looks more realistic? Use the Blender MCP and any other graphic enhancement abilities we can do to make just the user experience better, even having newer arenas to play at, just to make this more like a real live Pokemon battle, making the actions more realistic, the impacts, look for any bugs in how the game is performed, making it more unpredictable and more like more fun, because like if the same Pokemon works and beats everyone every time, it's not fun. Like, it should change based on the Pokemon they're used. Obviously, some Pokemon are better and super effective against others, but just making it more realistic like the game and just improve the overall experience.

Then, setting what matters most:

> All right, but I care about the Pokemons looking more real than the people. The people need to look like the actual Ash Pokemon and, you know, whatever, all of those characters that already exist, just make those look more realistic. Same with the Pokemon. Same with the actions. Do you understand?

### Smoke test (no code, just clicks)

Drafted by Claude for George to confirm:

1. Open the game on the phone, turned sideways, and start a battle.
2. On "Where do you want to battle?", see a real picture of each of ten places, four of them new: Stadium, Frozen Peak, Desert Canyon, Haunted Ruins. Tap "Surprise me!" and see it pick one.
3. In the battle, the real Pokemon look like solid, lit animals (fur, scales, rock, feathers), not flat stickers. Pikachu is still clearly Pikachu.
4. Each move button shows how many are left, and "Super!", "Weak" or "No effect" against the Pokemon in front of you.
5. Use a fire, an electric and a water move. The health bar drops when the attack lands, not before.
6. Knock a Pokemon out. Its trainer is asked who's next.
7. Play three battles with the same three Pokemon against different teams. They should not win every time.

### Out of scope for this contract

- New or re-sculpted models of the show's characters or of Pokemon.
- 3D versions of the kids' drawings, and any change to their stats.
- Songs (sound effects only).
- Publishing: going live is George's call.

## Attempts (append only)

- 2026-12-21: Before: `node --test tests/*.test.js` 36 pass; `node dev/battle-edge-check.cjs` failed to start (Babel 8); `node dev/play-check.mjs --no3d` passed. 40,000 simulated battles under the old rules: Dragonite won 80%, Pikachu 31%, 0.5% of battles never ended.
- 2026-12-21: No Blender MCP server is connected to this session; Blender itself ran headless for the places and the family.
- 2026-12-21: Rules moved to `battle-rules.js`, real Pokemon to `pokedex.js`. 40,000 battles under the new rules, good players: real Pokemon 40% to 61%, player 1 wins 49.5%, none endless. Small kids tapping anything: 38% to 58%. Allymon (a kid's drawing) wins 30 to 32%; kids' stats were left alone.
- 2026-12-21: Controls: 15 broken rules each turned `tests/battle-rules.test.js` red; 9 breakages of the battle screen each turned `dev/battle-edge-check.cjs` red (one, poison after a win, only after the check was made to wait longer); a file taken off `assets.json` turned `tests/offline.test.js` red.
- 2026-12-21: Found on the live version too: the trainers' 3D models were never on the offline list. Fixed.
- 2026-12-21: The 3D play check passed once (Volcano, 23 moves), then failed at the swap when run next to other checks: it looked for a message shown for 0.8 s and the software renderer was too slow. The swap itself had worked. The check now records the message as it appears.
- 2026-12-22: George: still not real enough, the Pokemon most of all. Each sprite is now taken apart first (`sprite-parts.js`: outlines out, eyes followed from frame to frame, flames that glow) and rebuilt with folds, hollows and shadows (`sprite-relief.js`); feet stay on the ground. `node --test tests/*.test.js` 71 pass. Controls: 6 breakages of `sprite-parts.js` each turned `tests/sprite-parts.test.js` red. Not measured: frame rate on a real phone.
- 2026-12-22: Allymon's stats raised a little, at George's request.
- 2026-12-22: Last code review of the whole branch against the live version. Fixed: (1) a picture that failed to load once was never asked for again, so that Pokemon stayed invisible (live too); (2) Struggle did nothing to Ghosts, so two Gengars out of moves fought for ever (5,000 turns, no damage); (3) saving the game for offline play did not go on if the phone stopped it part way (live too); (4) moves could be tapped on a black screen when a place took over 6 seconds to download (live too): now the place's picture and a note stand in, the buttons wait, and after 60 seconds it falls back to 2D; (5) when the phone took the graphics chip away the battle stayed on a dead screen: now it is redrawn if the chip returns and falls back to 2D if not; (6) a frozen Pokemon kept moving, and turned muddy brown: it stands still under blue ice; (7) 3D that failed to load once was never tried again.
- 2026-12-22: Checks: `node --test tests/*.test.js` 73 pass; new `dev/trouble-check.mjs` 5 of 5, and red on every one of them against the version before; `dev/play-check.mjs` passed in Haunted Ruins and with `--no3d`; `dev/battle-edge-check.cjs` exit 0. Memory: shapes, pictures and heap identical after repeated rounds of 18 attacks and of switching.
- 2026-12-22: Looked at and left: Explosion that is dodged leaves its user standing (a lucky escape, on purpose). Phones whose graphics cannot draw half-float pictures: the places already need that on the live version. Not checked: a real phone's speed, graphics chip or Safari.
