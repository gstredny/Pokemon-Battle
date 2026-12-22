# Both players' attacks on show; Pokemon stand still

Status: in progress

## Intent Contract

### Today the customer/user sees

> everything's on the left side. [...] this one only has one and it just swaps back and forth. I don't like that as far as user experience.

### After this change the customer/user should see

> keep whenever you first pick a Pokemon, they kind of like rotate side to side, and just whenever they go out there, just keep them stationary until they attack. They can move.

> before we could see both people's attacks. Like player 1's attack is on the left and player 2's are on the right, and they can see what attacks to use.

> Can you fix the buttons either center the text or something? There's a lot of dead space on the right, like next to waterfall, earthquake, and crunch.

### Smoke test (no code, just clicks)

Drafted by Claude for George to confirm:

1. Pick teams. The Pokemon you look at still moves on its stand.
2. Start a battle. Player 1's health and four attacks are on the left, player 2's on the right, and both stay there the whole time.
3. Whoever's turn it is glows gold. The other side is dimmed but you can still read it, and tapping it does nothing.
4. Wait without tapping. Neither Pokemon moves at all.
5. Tap an attack. That Pokemon moves, then goes back to standing still.
6. The attack names are big and in the middle of their buttons.
7. Sound and full screen are at the bottom middle during a battle.

### Out of scope for this contract

- The trainers still breathe, and the place itself (crowd, waves, snow) still moves.
- Publishing: going live is George's call.

## What was done

- "Keep [...] rotate side to side" is read as: leave the pick screen alone, change only the battle.
- `index.html`: a column per player at their own edge (`HudCard` over `MoveList`), the same in the flat battle. Corner buttons move to the bottom middle in a battle, since player 2's column is in their old place.
- `battle3d.js`: `insets` (left and right) instead of `insetLeft`, trainers 1.2 m further in so they stand between the columns, no camera drift. `sprite-card.js` `play()`: a Pokemon holds its first frame until `actor.acting`, then its own motion plays and eases back within half a second.
- `sw.js`: v43.

## Attempts (append only)

- 2026-12-22: Loops last up to 12 s, so letting one finish after an attack would keep a Pokemon moving through the other player's turn. It runs back or on, whichever is nearer, in 0.45 s.
- 2026-12-22: New `dev/screen-check.mjs`. Its first failures were its own: it tapped PLAY during the intro, looked before the Pokemon were out, timed in seconds where this computer draws in slow motion, and ran six full-detail 3D scenes at once.
- 2026-12-22: Controls, each red: the version before (no moves to tap on each side), all names at one size (12+ names do not fit), corner buttons left at the top (overlap), life always on ("drawn 17 and 17 different ways"), an attack that never ends ("not back as it stood").
- 2026-12-22: The flat battle first held its still picture on a canvas; `play-check --no3d` and `trouble-check gone` look for a canvas to spot the 3D battlefield and went red. The picture is now a plain image; those checks are unchanged.
- 2026-12-22: Georgie's own colour is gold, so his box looked lit on Dora's turn. A waiting player's border is grey: gold only means "your turn".
- 2026-12-22: Checks: unit tests 78 pass; `screen-check` all 7 parts; `play-check --no3d`, and in 3D at the Ocean (17 moves, before the border colour changed); `trouble-check` 5 of 5; `sound-check` all 3; `battle-edge-check`. Not checked: a real phone.
- 2026-12-22: George's phone showed the iPhone's Copy / Look Up menu over the pick screen ("this error comes up"), and the sound button on top of Georgie's third pick. No screen can be selected or long-pressed any more; on the pick screen the teams stay put clear of the corner and only the Pokemon scroll; on short phones the trainers clear it too (it covered Sabrina). `screen-check` parts `before` and `beforeSmall` look at every screen up to the battle. He also asked why he did not see the new version: it was waiting for his yes.
