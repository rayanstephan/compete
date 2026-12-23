# ComPete

A free soccer game that runs in the browser: nothing to install, no account. Pick any of 126 clubs, put Peter on the wing and play the computer at 5, 7 or 11 a side.

- **Laptop:** arrows or WASD to run, Shift to sprint, J pass, K or Space shoot (hold for power), L through ball, I skill move.
- **iPad and phone:** left thumb runs (push further to sprint), buttons on the right.

## Run it

There is no build step. Serve the folder and open it: `npm start`, then http://localhost:8080. Tests: `npm test`.
GitHub Pages serves the `main` branch as it is.

## How it fits together

| Folder | Job | Rule |
|---|---|---|
| `src/sim/` | Rules, physics, computer players | Plain data and functions. Never touches the page, sound or graphics. Import only from `sim/index.js` |
| `src/render/` | Stadium, bodies, animation, camera | Reads the match, never changes it |
| `src/audio/` | Match sounds and commentary | Reacts to `match.events`. Recordings are in `data/sounds` and `data/voice` |
| `src/ui/`, `src/input/` | Screens, scoreboard, controls | Input produces one small object per step: `{ x, z, sprint, pass, through, shoot, skill }` |
| `data/` | Leagues, teams, players, kits, looks, ratings | One line per player, easy to swap |
| `src/main.js` | Joins the parts and runs the clock | |

The match moves in fixed steps of 1/60 s: `step(match, [input, ...])`. The same seed and inputs give the same match.

### Where to work on each thing

- **Looks:** `render/body.js` (`makePlayerMesh` says what a replacement must return), `atlas.js`, `anim.js`, `stadium.js`. Check bodies up close at `tools/dev/bodies.html?view=line`, `face`, `back` or `poses`.
- **Gameplay:** all tuning numbers are in `sim/constants.js`. After a change run `node tools/sim-report.mjs 10 5 medium` and `node tools/bot-report.mjs easy`, then `medium` and `hard`: a simple stand-in player should win easily, usually, and seldom.
- **Commentary:** `audio/commentary.js` decides what to say for each event. To change the words or how a name sounds, see `tools/voice/README.md`.
- **Online play:** `createMatch({ humans: [{ team: 0 }, { team: 1 }] })` already takes several people, computer players fill the rest. The host runs `step` with everyone's input and sends the state. Goes in `src/net/`.
- **Arcade mode:** add a format in `sim/constants.js` and `formations.js`.

### Change a name, number, kit or badge

Edit the team in `data/leagues/<league>.json`. For a badge, add `"badge": "badges/my-badge.svg"` to the team. A new league needs a file there and a line in `data/index.json`. Ratings and looks of well-known players are in `data/ratings.json` and `data/looks.json`.

## Credits

Sounds and voice: see `data/sounds/CREDITS.md`. Squads and most kit colours: Wikipedia contributors, CC BY-SA 4.0 (see `data/LICENSE.md`). 3D: three.js, MIT. Not connected to any club, league or player.
