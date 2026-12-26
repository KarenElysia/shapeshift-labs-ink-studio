# Painted look tests

Real-time look tests drawn in the browser with WebGL2: the toolkit's splats painted as brush strokes.

```sh
node game/build.js
```

This writes one self-contained page for each look test to `game/dist/`:

- `street.html`: a street seen from behind a kid with a bat. Tap or press Space to hit back what flies in.
- `tennis.html`: a score attack on a court chalked on the street. Drag (or arrow keys) to move; tap (or Space) to swing, early pulls it left and late sends it right; hold and let go to charge, and a charged swing at a high ball is a jumping smash; flick (or Shift) to dash and dive for a far ball. Every return scores, more for a well-met, charged, diving or smashed one; returns in a row build a combo multiplier, and a full gauge sets off an 8-second fever that doubles it. Three misses end it; the best score stays in the browser. As the score climbs the rival hits fast, curving, lobbed and dropped shots, and serves bombs that go off on whoever holds them. Four eyes are chosen with the buttons or keys 1 to 4 (C goes on to the next). People walk the pavements (two with dogs), onlookers cheer a great shot, cars cross at the side street and bicycles turn into it.

Page options: `?fps=1` shows the frame rate, `?hour=dusk` starts in the evening, `?auto=0` turns off self-play, `?cam=2` starts with the second eye (tennis).

## Layout

- `engine/`: what any page can reuse. See [engine/README.md](engine/README.md).
- `town.js`: the painted street and its two palettes (day and dusk), with an optional side street. Each house is a group the renderer puts in order for the eye, so the street can be seen from any side.
- `life.js`: people, dogs, cars and bicycles going about the town.
- `kid.js`: the character spec, with its colours and what it holds as options.
- `street/`, `tennis/`: each look test's world and its loop.
