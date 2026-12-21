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
