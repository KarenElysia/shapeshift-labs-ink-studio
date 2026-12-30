# Painted look tests

Real-time look tests drawn in the browser with WebGL2: the toolkit's splats painted as brush strokes.

```sh
node game/build.js
```

This writes one self-contained page for each look test to `game/dist/`:

- `street.html`: a street seen from behind a kid with a bat. Tap or press Space to hit back what flies in.
- The two tennis players are meshes, not splats: modelled by `assets/kid.py` with Blender as a Python module (`pip install bpy`, then `python game/assets/kid.py`), written to `assets/kid.mesh.js`, and drawn by `engine/actors.js` (cel shading, cast-in occlusion, ink line) on the same bones as before. `?aa=0` turns edge smoothing off.
- `tennis.html`: a score attack on a court chalked on the street. On a touch screen the left half moves and the right half swings, so a drag is never taken for a shot. Drag on the left (or arrow keys) to move, and burst mid-drag (or Shift) to dash and dive for a far ball. Tap on the right (or Space) to swing: early pulls it left, late sends it right. A flick swings at once and its way picks the shot (keys I, K, J, L); held a while first, the flicked shot is a stronger one: up a drive, fast and low, that gets a weak short reply; down a lob, a winner if the rival has come forward and otherwise answered with a floater to smash; left a slice that bends left and skids, so the reply comes late; right a topspin that bends right and kicks up, worth two on the combo. Holding still and letting go (or holding Space) is a charged plain swing; a charged swing at a high ball is a jumping smash. Every return scores, more for a well-met, charged, diving, smashed or driven one; returns in a row build a combo multiplier, and a full gauge sets off an 8-second fever that doubles it. Winning a point replays the three seconds before it, slow at the stroke, from low and close eyes (a tap skips it). A swung pop-funk tune of our own plays, busier in a fever and muffled in a replay, with its own BGM button. Three misses end it; the best score stays in the browser. As the score climbs the rival hits fast, curving, lobbed and dropped shots, and serves bombs that go off on whoever holds them. Three eyes, by the buttons or keys 1 to 3 (C goes on to the next): from high behind, just behind the player, and a watching eye that cuts between five shots as the play goes (circling high between points, over the rival's shoulder, low in front of the player, chasing a great shot, low side on in a long rally). Words and the score are set in M PLUS Rounded 1c on paper cards, and a card at the bottom right sums up the swings during a game. Four looks, by the button under the eyes or V (the choice stays in the browser): cel (flat fills in the palette, lines round everything that stands), poster (a pale, quiet town with what moves loud and thickly outlined), pixel (coarse pixels, the palette and ordered dither) and the brush strokes. The day goes round by itself, day to dusk to night, each fading into the next (the button moves it on). Small sounds are made in the browser for every hit, bounce, dash, charge, combo, fever, miss, point and bomb, with a button to turn them off. People walk the pavements (two with dogs), onlookers cheer a great shot, and the longer a combo runs the more of the town comes running to watch, filling rows behind the far end and then the pavements, hopping at every return and going home after a miss, cars cross at the side street and bicycles turn into it.

Page options: `?fps=1` shows the frame rate, `?hour=dusk` starts in the evening, `?auto=0` turns off self-play, `?cam=3` starts with the watching eye and `?look=cel`, `poster`, `pixel` or `brush` with a look (tennis).

## Layout

- `engine/`: what any page can reuse, including `sound.js` (sounds made with Web Audio, no files). See [engine/README.md](engine/README.md).
- `town.js`: the painted street and its two palettes (day and dusk), with an optional side street. Each house is a group the renderer puts in order for the eye, so the street can be seen from any side.
- `life.js`: people, dogs, cars and bicycles going about the town.
- `kid.js`: the character spec, with its colours and what it holds as options.
- `street/`, `tennis/`: each look test's world and its loop.
