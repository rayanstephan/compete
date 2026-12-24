# How the models and textures are made

Nothing here runs in the game. These Python scripts write the files in `assets/`.

You need `pip install bpy numpy scipy pillow` and the MakeHuman data packs (CC0) from the npm package `ara3d-data`. Set `MH_ASSETS` to its `assets` folder, and `ART_WORK` to a folder for files in between.

Run in this order:

1. `python3 garments.py shirt` and `python3 garments.py shorts`: cloth hung on the body.
2. `python3 assemble.py`: body, kit, socks and boots with one texture layout.
3. `python3 finish.py`: face shapes, the ten-year-old, two detail levels. Writes `players.bin`.
4. `python3 textures.py skins`, then `relief`, then `marks`: skin, folds, eyes, hairline. Then `finish.py` again.
5. `python3 scene.py grass`: a tile of modelled grass blades.
6. `python3 fans.py draw 0 32`, then `python3 fans.py sheet`: the spectators, in real clothes. Takes a minute or two; ranges can run side by side.
7. `python3 backdrop.py picture.png`: the blurred stadium behind the menus, from a picture of `tools/dev/match.html` without its players.
8. `python3 motion.py`: how players stand, run, turn, stop, kick, jump and tumble, from recordings of real people in the CMU motion capture library (free to use with the credit in the main README). `MOCAP` is the folder of BVH files, named like `16_04.bvh` (a copy of the library in that form: github.com/una-dinosauria/cmu-mocap). The lists in the script say which recordings are used for what: running about, standing at ease, standing ready, and whole movements such as the jump for a header. Writes `motion.bin`, which `src/render/motion.js` plays. Check it with `tools/dev/run.html`.

Peter's face shape (`peter-face.npz`), hairline and face picture were measured from a photo, with his parent's permission. The photo itself is not in this repository. Delete `peter-face.npz` to go back to the sliders in `PETER`.
