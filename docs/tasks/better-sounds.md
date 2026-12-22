# Better sounds

Status: in progress

## Intent Contract

### Today the customer/user sees

George's words, 2026-12-22: the sounds are "lame computer ones", and there is "annoying constant sound".

### After this change the customer/user should see

> What about better sound effects and noise? I don't want lame computer ones though, or annoying constant sound.

### Smoke test (no code, just clicks)

Drafted by Claude for George to confirm:

1. Open the game on the phone with the sound up. Tap a few Pokemon while choosing: each has its own real voice (Pikachu squeaks, Charizard roars, Lapras sings, Gengar hoots).
2. Start a battle at the Ocean. You hear waves for about five seconds, then it goes quiet.
3. Wait without tapping anything. It stays silent.
4. Use different moves. Each sounds like what it is as it goes, and again as it lands: fire bursts, water splashes, thunder cracks, rocks crash.
5. Hit with a super effective move: it lands harder. On a critical hit you hear kids go "woah!".
6. Knock a Pokemon out: its voice sinks and it thumps down. Win, and a crowd cheers.
7. Tap the speaker button. Everything goes silent.

### Out of scope for this contract

- Songs.
- The show's or the games' own sounds and cries: only free (CC0) recordings.
- Publishing: going live is George's call.

## What was done

- About 690 lines of computer-made sounds are gone from `index.html`: every Pokemon cry, the button, versus, heal, boost, super effective, critical and win sounds, and the beeps that stood in while a recording was still loading.
- The constant sound was each place's 24-second loop under the whole battle. It is now heard once, for five seconds.
- 78 recordings, 1.46 MB (before: 35, 2.4 MB). `sounds.js` picks them by the move's type and by how it travels.

## Attempts (append only)

- 2026-12-22: Claude cannot hear. Each recording was chosen by its description, tags and ratings on Freesound, its spectrogram and its measured level. Rejected as computer-made after reading their pages: 320521 (sword, from a DX7 emulation), 398274 (electricity, FL Studio), 687924 (drum), 191718 (drum roll), 878238 (click), 856169 (ghost, AI), 18654 (gong). Rejected for children: 234044 (its whisper is from a horror story) and 204966. 563685 (griffin) is remixed from stock sounds of unknown origin. The old ghost sound copied a TV show's and is gone.
- 2026-12-22: The old fire and dark sounds were nearly all bass: 23 and 19 dB of them is lost on a phone's speaker. `build_sounds.py` now levels every sound by what a phone can play.
- 2026-12-22: Kenney's download link had gone stale. Nothing comes from there any more, so the build needs only Freesound.
- 2026-12-22: One place recording had only partly downloaded; the build stopped on it. All 75 sources were then checked against the size on the server.
- 2026-12-22: New `dev/sound-check.mjs` plays the game, notes each sound and records the speaker. It first said "not silent" three times; each time the check was wrong (the recorder starts late, it skips silences, and ffmpeg measured the whole tape instead of the cut), and the log agreed the game was quiet.
- 2026-12-22: Controls: the version before goes red ("56 computer-made sounds"); a looping place, one single blow and a mute button that does nothing each turn it red. `tests/sounds.test.js` went red on a real gap: a wind-style move by a Normal, Fighting, Rock or Ground monster asked for a sound that does not exist. Fixed.
- 2026-12-22: Checks: `node --test tests/*.test.js` 78 pass; `dev/sound-check.mjs` passed (flat battle, 3D battle, muted: silent at -91 dB while waiting for a player, loudest -1.3 dB); `dev/play-check.mjs` passed at the Ocean and with `--no3d`; `dev/trouble-check.mjs` 5 of 5; `dev/battle-edge-check.cjs` 9 pass; the showcase plays without errors. Not checked: how any of it sounds to a person, a real phone's speaker, Safari.
