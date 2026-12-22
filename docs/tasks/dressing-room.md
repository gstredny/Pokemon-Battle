# The family pick their own clothes

Status: in progress

## Intent Contract

### Today the customer/user sees

> it's too plain

### After this change the customer/user should see

> make Georgie Dora and our characters funner clothes like the other characters more unique

> Can you make it to where the characters can pick their clothes so they can make their own character?

### Smoke test (no code, just clicks)

Drafted by Claude for George to confirm:

1. On "Choose Your Trainer!" George, Lauren, Georgie, Dora and Winnie each have their own bright outfit.
2. Tap Georgie, then the pink "Dress up!" button.
3. Tap a top, a pattern, a colour, a hat, something for the back. Each one goes on straight away. Drag to turn around.
4. Tap "Surprise!" for a random outfit, "Start over" for the usual one.
5. Tap "Wear it!". The little picture on the card has the new clothes on.
6. Play a battle: the new clothes are on there too.
7. Close the game and open it again: still wearing them.

### Out of scope for this contract

- Clothes for Ash, Misty and the other show trainers.
- Changing faces, hair, skin or names, or adding brand-new people.
- Sharing outfits between phones: each phone remembers its own.

## Notes

- Every design is original; bodies and cloth are MakeHuman's, all CC0. Every top and bottom covers the trunk: the build stops if one does not.
- `dev/dress-check.mjs` taps everything on two phone sizes and follows an outfit into a battle.
- Not tried on a real phone.
