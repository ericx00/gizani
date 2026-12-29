# Gizani

**In the dark.** A web game played on a black screen, by sound alone.

The lights go out across a Nairobi night market, and your little sister lets go of
your hand. Put on headphones, close your eyes, and find her by following her humming.

Entry for the ElevenLabs Chroma Awards (Game: Experimental & Open Format).

## Play

Headphones on. The screen stays black on purpose.

| Action | Keyboard | Touch / mouse |
|---|---|---|
| Turn | Left / Right arrows, or A / D | Drag sideways |
| Walk | Hold Up arrow or W | Press and hold |
| Clap and listen for echoes (5 per level) | Space or C | Double-tap |
| Listen closely (market goes quiet, you can't walk) | Hold Shift | |
| Pause | Escape | |
| Subtitles | S | Toggle on the title screen |

When you find her, the lights come back on and the game replays your walk from above.

## Run it

```bash
npm install
npm run dev      # local server
npm test         # game logic tests
npm run build    # static site in dist/
```

For recording the trailer, open the game with `?spectator=1` (or press M) to show a
split screen: black on the left, the live map on the right. Add `&subtitles=1` to show captions.

## How it works

- `src/game/`: the market, movement, collisions, the handcart, claps and echoes. Pure
  TypeScript with tests, no browser needed.
- `src/audio/engine.ts`: 3D sound with the Web Audio API (HRTF panning), reverb, and
  muffling when a stall stands between you and a sound.
- `src/audio/synth.ts`: placeholder sounds made in code until the ElevenLabs files are
  in. See [docs/SOUNDS.md](docs/SOUNDS.md) for the list and how to swap them.
- `src/ui/map.ts`: the top-down map used for the reveal and the spectator view.

No sound is generated while you play: everything ships as files, so the game costs
nothing to run and no API key is ever in the browser.

## Accessibility

Built so a blind player and a sighted player play the same game. Menus are real
buttons, every event is announced to screen readers, and subtitles are available.

**Status:** in development.
