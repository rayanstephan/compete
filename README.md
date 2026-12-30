# ComPete

A free soccer game that runs in the browser: nothing to install, no account. Pick any of 126 clubs, put Peter on the wing (or let him sit out and play the club’s real squad) and play the computer at 5, 7 or 11 a side, with fouls, cards, offside (11 a side) and substitutions. Or play arcade mode: three a side inside walls, with turbo, big tackles, overhead kicks and a ball that catches fire after three goals in a row. Or take turns at penalties or free kicks: you shoot, then you keep goal, against the computer or a friend. Or practise alone, with just a ball.

- **Laptop:** arrows or WASD to run, Shift to sprint, J pass, K or Space shoot, L through ball, I skill move. Hold any of them for more power and let go (`HOLD` in `sim/constants.js`). While holding Shoot, I curls it, L chips it and J fakes it.
- **iPad and phone:** left thumb runs (push further to sprint), buttons on the right.

## Run it

There is no build step. Serve the folder and open it: `npm start`, then http://localhost:8080. Tests: `npm test`.
GitHub Pages serves the `main` branch as it is.

## How it fits together

| Folder | Job | Rule |
|---|---|---|
| `src/sim/` | Rules, physics, computer players | Plain data and functions. Never touches the page, sound or graphics. Import only from `sim/index.js` |
| `src/render/` | Stadium, bodies, animation, camera | Reads the match, never changes it |
| `src/audio/` | Match sounds and commentary | Reacts to `match.events`. Recordings are in `data/sounds` and `data/voice` (a folder for each commentator) |
| `src/ui/`, `src/input/` | Screens, scoreboard, controls | Input produces one small object per step: `{ x, z, sprint, pass, through, shoot, skill }` |
| `src/net/`, `server/` | Playing with friends | Only names from a list, never typed text |
| `data/` | Leagues, teams, players, kits, looks, ratings | One line per player, easy to swap |
| `src/main.js` | Joins the parts and runs the clock | |

The match moves in fixed steps of 1/60 s: `step(match, [input, ...])`. The same seed and inputs give the same match.

### Where to work on each thing

- **Looks:** `render/body.js` (`makePlayerMesh` says what a replacement must return), `hair.js`, `atlas.js` (skin, face and kit paint), `motion.js` (standing, running, kicking, tackling, headers and the tumble after a foul, all from recordings of real people in `assets/motion.bin`), `anim.js` (which movement a player gets, how the body leans, and the hand-made dives, slides and tricks, on `gait.js`), `stadium.js`. `view.js` steadies what the match gives it: a body turns slower than the match turns a player, and the computer's players are shown on the run they are making, never more than a step from where the match has them. Check bodies at `tools/dev/bodies.html?view=line`, `face`, `back` or `poses`, movements at `tools/dev/motion.html?v=1.5,4,8` or `?act=shot,pass,tackle&v=5,4,3`, one player running a set path at `tools/dev/run.html?path=mix`, and any moment of a match at `tools/dev/match.html?t=9` (with `&film`, `film(seconds, side, player)` in the console steps the match on and looks from beside the ball or one player).
- **Skin, faces and picture:** `render/skin.js` (pores, sweat, soft light, shirts that crease), `render/moods.js` (breathing, blinking, straining and joy, from `assets/moods.bin`), `render/film.js` (the television camera: softness, blur when it pans, grain, colour; turned off by itself on slow devices). Look at faces with `tools/dev/faces.html?p=barcelona/Pedri&mood=0:0:0:1` (breath:blink:strain:joy) and at a match without the camera with `tools/dev/match.html?raw`.
- **Stadium:** `render/stadium.js` (pitch, goals, boards, big screens, dugouts, sky), `render/stands.js` (seats, stairs, doorways, boxes, roof, floodlights; their light is worked out once, not live), `render/crowd.js` (the fans, one draw call). The fans' pictures come from `tools/art/fans.py`. Check any corner with `tools/dev/match.html?cam=x,y,z,tx,ty,tz&fov=50`.
- **Title page tricks:** `render/tricks.js` lists when and with what Peter touches the ball, and the poses around it; `render/showroom.js` has the light and camera. After a change open `tools/dev/tricks.html`: it measures the gap between ball and body.
- **Models and textures in `assets/`:** made by the scripts in `tools/art/`, see the README there.
- **Gameplay:** all tuning numbers are in `sim/constants.js`. After a change run `node tools/sim-report.mjs 10 5 medium` and `node tools/bot-report.mjs easy`, then `medium` and `hard`: a simple stand-in player should win easily, usually, and seldom. Add `4` or `11` after the number of matches for other formats.
- **Commentary:** `audio/commentary.js` decides what to say for each event. To change the words or how a name sounds, see `tools/voice/README.md`.
- **Online play:** `net/games.js` (host and guests), `net/friends.js` (the connection), `server/` (the relay, with its own README). The host's device runs `step` and sends the whole match state as changes, 20 times a second. Guests play ahead on their own copy and slide into line. For that, everything in the match must stay plain data, and all chance must go through `rnd(m)`.
- **Shootout with friends:** `net/shootout-games.js`, for the Penalties and Free kicks choices in a room. A guest in goal plays ahead of the host, so a dive counts at the moment they made it; when shooting they follow the host closely. People on a side take turns (`seatShootout` in `sim/shootout.js`). A kick waits up to 15 seconds for someone who dropped out (`WAIT`), then the computer plays for them, and is taken for you after `PATIENCE` seconds.
- **Sharing:** `ui/share.js` (the Share and Invite buttons). It sends only the link, with the room code in it, because apps on iPhone and iPad differ in how they treat words and a link together. The picture and words that chat apps show for a link are the `og:` lines in `index.html` and `assets/share.jpg`.
- **Match camera:** `render/field-view.js` works out the view down the field, high behind your team's attack and looking up the field; `downField` in `render/view.js` moves the camera there. It never turns while the ball is in play, so the controls never turn over under a thumb; it changes ends with the teams at half-time. A goal at your own end is shown from the side. Matches start in the side view; the camera button in a match or Settings switches, and each device remembers its choice (`camera` in the options in `main.js`). `turned` in `input/input.js` makes up on the controls up the screen: the match itself always counts +x as right, seen from the side, online too. See it with `tools/dev/match.html?down`.
- **Like a real match:** how much players walk, jog and sprint was set against tracked players in real matches; the numbers are `CALM` in `sim/constants.js` (not used in arcade). The side view is a long lens from high in the stand, like on TV: `SIDE_FOV` and `TILT` in `render/view.js`. `render/officials.js` draws the referee and, from 7 a side, a linesman: they are only pictures, the match doesn't know them. `render/lamp-shadows.js` adds the faint extra shadows of the other floodlights. The adverts are `ADS`, the grass colours and mowing `TURF` and `MOW` in `render/stadium.js`.
- **Free camera:** opened from the pause menu, not in online matches. `render/freecam.js` moves it and keeps it out of the grass, players, stands and roof, `ui/freecam.js` reads touch, keys and mouse. The stand behind the match camera is built only then (`fourthSide` in `render/stadium.js`).
- **Replay:** also in the pause menu. `render/tape.js` keeps the last 30 seconds as drawn (bones, ball, camera, effects) and plays them back, `ui/replay.js` has the controls. A new effect that must show in replays needs a line there.
- **Rules:** fouls, cards, offside, free kicks, penalties and substitutions are in `sim/rules.js`. How strict the referee is: `REF` in `sim/constants.js`. Where players may stand at each restart: `legalSpot` in `sim/rules.js`. Lining up a free kick or penalty: `SETKICK` in `sim/constants.js`, spins in `sim/spins.js`, the goalkeeper in `sim/duel.js`, controls in `src/match-kicks.js`.
- **Arcade mode:** format 4. Numbers are in `ARCADE` in `sim/constants.js`, walls and fire in `render/arcade.js`.
- **Ridiculous Mode:** off unless someone turns it on (New match, Shootout or the online room); the computer has no powers. `sim/powers.js` says what sets each power off, `sim/flights.js` holds the paths, `render/powers.js` the looks, `power` in `audio/sound.js` the sounds. With it off, a match must play out exactly as before (`tests/powers.test.mjs`). The screens name the powers but don't explain the mode, on purpose.
- **Goal explosions:** `render/blast.js`, which any mode can use (its first lines say how). `explode` in `render/view.js` picks the colours and size, `goalBlast` in `audio/sound.js` plays the boom and the roar. In arcade `render/goal-sign.js` adds the scorer's name and the team's badge. Keep the light to one rise and fade: no flickering.
- **Crosses:** when the Cross button shows, who runs into the box and where the ball drops are in `sim/cross.js`, all numbers in `CROSS` in `sim/constants.js`.
- **Shootout (penalties and free kicks):** the rules, keepers and all difficulty numbers are in `sim/shootout.js`, the two cameras and the marks in `render/kick-view.js` and aiming and diving in `src/kick-controls.js` (both shared with matches), reading a drawn shot in `input/swipe.js`, the spins (curl, dip, float, knuckleball) in `sim/spins.js`, the strength and spin choices on screen in `ui/kickpanel.js`, calling a kick off before it is struck in `canCallOff` (one for the shootout, one for matches in `sim/duel.js`), flow in `src/shootout.js`, screens in `ui/shootout.js`, words in `audio/shootout-talk.js`. After a change to `LEVELS` run `node tools/shootout-report.mjs`: a stand-in player should win nearly always, about half the time, and about one in five.
- **Adverts in the shootout:** `render/family-ads.js` puts Mary Jam and Cooked Flight on the screens round the pitch, higher than usual behind the goals. The picture is `assets/family-ads.webp`; change `tools/art/ads/ads.html` and run `save.cjs` beside it. Matches keep their own adverts.
- **Practice:** a normal match with one player and `m.practice` set, so moves and shots are the match's own. What differs is in `sim/practice.js` (new balls, passes that go where you point, the boards that return them), the flow in `src/practice.js`, the screen and the list of moves in `ui/practice.js`. A new move or button needs a row in `MOVES` there.
- **Practice drills:** `FEEDS` in `sim/practice.js` says where a teammate stands and how the ball comes for headers, bicycle kicks and volleys. Free kicks and penalties are the shootout with `practice: true`: only you kick and it never ends. The row of drills is `DRILLS` in `ui/practice.js`.
- **Bicycle kicks:** outside arcade they need your back to goal, a high ball from a teammate and Shoot (`BICYCLE` in `sim/constants.js`, `bicycle` and `ride` in `sim/actions.js`). The ball is not held in the air, so someone else can get to it first. Shoot may still be held down when a high ball arrives.
- **Shooting help:** `HELP` in `sim/constants.js`. Check it with `node tools/shot-report.mjs`.

### The choosing screens, photos and music

- `ui/pick.js` and `css/pick.css` are the match-up, clubs and players screens. `ui/kit.js` dresses any part of a screen in a club's shirt colours and stripes.
- Player photos are real, free to publish, and used only on those screens: see `tools/photos/README.md` before adding one. `ui/portraits.js` draws everyone else from the game's own bodies.
- The menu music is made by `python3 tools/make-music.py` and played by `audio/music.js`, apart from the match sounds.

### Change a name, number, kit or badge

Edit the team in `data/leagues/<league>.json`. Club logos are `logos/<team id>.webp` (see `logos/SOURCES.md`). Without a file, the game draws a made-up badge. On screens use `badge(team, size)` from `ui/badge.js`, on a canvas `badgeImage(team)`. A new league needs a file there and a line in `data/index.json`. Ratings and looks of well-known players are in `data/ratings.json` and `data/looks.json`.

## Credits

Sounds and voice: see `data/sounds/CREDITS.md`. Squads and most kit colours: Wikipedia contributors, CC BY-SA 4.0 (see `data/LICENSE.md`). 3D: three.js, MIT. Bodies, skin and long hair: made from MakeHuman data and community packs, CC0. Real players' looks: `data/faces`, one line per player; delete a line to take that player's looks out (see `tools/art/README.md`). Spectators: MakeHuman clothes, hair and skin, CC0. Sky and concrete photos: Poly Haven, CC0. Movement: the data used in this project was obtained from mocap.cs.cmu.edu; the database was created with funding from NSF EIA-0196217. Dives, penalty kicks and celebrations: body movements measured from match film with SAM 3D Body (Meta, SAM License); no pictures are kept. Player photos: Wikimedia Commons, each under the licence in `data/photos/` (see `photos/LICENSE.md`). Lettering: Sofia Sans, SIL Open Font Licence (`fonts/OFL.txt`). Club logos belong to their clubs and are not free to reuse (see `logos/SOURCES.md`). Not connected to any club, league or player.
