# Player photos

The team and player screens show real photos, all from Wikimedia Commons and all under a licence that allows publishing them (CC0, public domain, CC BY or CC BY-SA). The match itself never uses them.

- `photos/<team>/<player>.webp`: the player cut out of the original picture, 360 by 480, eyes always at the same height.
- `data/photos/<team>.json`: `{ "Player name": [file, author, licence, Commons file name] }`. The credits screen is built from this, so an image never goes in without its line here.
- Players without a line get a portrait of their in-game body, drawn on the device (`src/ui/portraits.js`).

To add photos: put the originals in a folder as `<team>~<player>.jpg` (or .webp, .png), cut out the backgrounds, then crop:

    npm i --prefix /tmp/cut @imgly/background-removal-node      # used only here, not part of the game
    node tools/photos/cutout.mjs /tmp/cut originals cutouts
    python3 tools/photos/crop.py list.json originals cutouts    # needs opencv, onnxruntime, pillow and mtcnn-onnxruntime

`list.json` is `{ team: { "Player name": { file, by, licence } } }`. Look at the contact sheet it writes: the check for the right player is the name in the file's title, description or categories on Commons, so leave out any picture where the name appears in none of them.
`photos/star/peter.webp` is Peter's own photo, added at his parent's request: only him, no background, no metadata. It is not free to reuse. Never add a photo of anyone else who is not a listed player.
