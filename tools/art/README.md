# How the models and textures are made

Nothing here runs in the game. These Python scripts write the files in `assets/`.

You need `pip install bpy numpy scipy pillow` and the MakeHuman data packs (CC0) from the npm package `ara3d-data`. Set `MH_ASSETS` to its `assets` folder, and `ART_WORK` to a folder for files in between.

Run in this order:

1. `python3 garments.py shirt` and `python3 garments.py shorts`: cloth hung on the body.
2. `python3 assemble.py`: body, kit, socks and boots with one texture layout.
3. `python3 finish.py`: face shapes, the ten-year-old, two detail levels. Writes `players.bin`.
4. `python3 textures.py skins`, then `relief`, then `marks`: skin, folds, eyes, hairline. Then `finish.py` again. After every `finish.py`, run `python3 moods.py`: how each face breathes, blinks, strains and shouts. Writes `moods.bin`, which belongs to exactly this `players.bin`.
5. `python3 scene.py grass`: a tile of modelled grass blades.
6. `python3 fans.py draw 0 32`, then `python3 fans.py sheet`: the spectators, in real clothes. Takes a minute or two; ranges can run side by side.
7. `python3 backdrop.py picture.png`: the blurred stadium behind the menus, from a picture of `tools/dev/match.html` without its players.
8. `python3 motion.py`: how players stand, run, turn, stop, kick, jump and tumble, from recordings of real people in the CMU motion capture library (free to use with the credit in the main README). `MOCAP` is the folder of BVH files, named like `16_04.bvh` (a copy of the library in that form: github.com/una-dinosauria/cmu-mocap). The lists in the script say which recordings are used for what: running about, standing at ease, standing ready, and whole movements such as the jump for a header. Writes `motion.bin`, which `src/render/motion.js` plays. Check it with `tools/dev/run.html`.
9. `python3 moves.py`: goalkeepers' dives, penalty kicks and celebrations, played whole by `src/render/moves.js`. Writes `moves.bin`. `moves.npz` holds the turns of the bones, measured with SAM 3D Body from short stretches of match film; there are no pictures in it. To add a movement, add its measured turns there and a line at the end of the script saying what it is (`party`, `dive`, `pen` or `react`): the game picks from all there are.

Peter's face shape (`peter-face.npz`), hairline and face picture were measured from a photo, with his parent's permission. The photo itself is not in this repository. Delete `peter-face.npz` to go back to the sliders in `PETER`.

## Real players' looks

What each player looks like is data: one line per player in `data/faces/<league>.json`, with his hair style and colour, skin tone, beard, brows, eyes and face shape. No picture of anyone is in there, and none is needed to play. **To change a player, edit his line. To take his looks out, delete the line** and take him out of `by-hand.json` and `by-eye.json` too, so it doesn't come back; the game then makes up a look for him. Peter is not in these files.

Face shapes and long hair come from MakeHuman and its community hair packs (CC0). The players are game models: photos are only measured, never copied onto them.

1. `python3 faces.py`: the face sliders. Writes `faces.bin`.
2. `python3 hair.py`: long and tied hair, and where hair and beards grow. Writes `hair.bin`, `hair-*.webp`, `face-map.png`, `scalp-map.webp`.
3. `python3 mark.py`: where the 478 face landmarks sit on the model. Only needed again if the body changes. Writes `landmarks.npz`.
4. `python3 measure.py measured.json [team ...]`: face shape and colours from the photos in `photos/`. Set `MODELS` to a folder with MediaPipe's `face_landmarker.task` and a SegFormer face parsing model as `parse.onnx`. Don't commit `measured.json`.
5. Look at the photo and give the player a code in `by-eye.json` (the letters are explained in `looks.py`), or a full entry in `by-hand.json` for a star.
6. `python3 looks.py measured.json`: writes `data/faces/`.

Hair styles are in `STYLES` in `src/render/looks.js`. Check faces side by side with `tools/dev/faces.html?p=arsenal/Bukayo Saka,barcelona/Pedri`, and try other hair on them with `&as=quiff,curls`.

## Adverts in the shootout

`ads/ads.html` draws them and `ads/save.cjs` saves `assets/family-ads.webp`. Peter's picture is `photos/star/peter.webp`, used as it is: save again after changing it. Super Cooked Man is a picture of the game model in Cooked Flight. Lettering: Anton and Barlow Condensed, both under the SIL Open Font License (`fonts/OFL.txt`).
