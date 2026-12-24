# Where the sounds come from

All of them were shortened, filtered or mixed by `tools/voice/sounds.py` and `tools/voice/boom.py`. To use another recording, replace the mp3 and keep its name. `crowd.mp3` repeats from 0.5 s to 24.5 s, and `kicks.mp3` holds five kicks of 0.25 s each (`src/audio/sound.js`).

| File | Recording | By | Licence |
|---|---|---|---|
| `crowd` | [Soccer Stadium 07](https://freesound.org/people/Sandermotions/sounds/494353/) | Sandermotions | CC0 |
| `crowd`, `goal-1` | [Football Crowd - Reaction To Goal](https://freesound.org/people/D.jones/sounds/528799/) | D.jones | CC0 |
| `goal-2` | [Football Crowd - Goal Cheer - Southampton Vs Hull at Saint Mary's Stadium](https://freesound.org/people/Quistard/sounds/237679/) | Quistard | [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/) |
| `goal-3` | [Football-crowd-GOAL](https://freesound.org/people/paulw2k/sounds/196461/) | paulw2k | [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/) |
| `eruption` | The recordings of `goal-1`, `goal-2`, `goal-3` and `cheer`, layered by `tools/voice/boom.py` | D.jones, Quistard, paulw2k, Dan_AudioFile | CC0, CC BY 3.0, CC BY 4.0 |
| `boom` | Made in code by `tools/voice/boom.py` | | |
| `ooh-1` | [Football Crowd - Near Miss ooh](https://freesound.org/people/Quistard/sounds/237683/) | Quistard | CC BY 3.0 |
| `ooh-2`, `applause` | [Football Crowd - Near miss ooh 2](https://freesound.org/people/Quistard/sounds/237684/) | Quistard | CC BY 3.0 |
| `cheer` | [Football-match_Cheering_Large-crowd_Ambience](https://freesound.org/people/Dan_AudioFile/sounds/654085/) | Dan_AudioFile | CC BY 4.0 |
| `kicks` | [Soccer Ball Kick](https://freesound.org/people/bittermelonheart/sounds/555042/) | bittermelonheart | CC0 |
| `kicks` | [Soccer Kick](https://freesound.org/people/musita182/sounds/261267/) | musita182 | CC0 |
| `kicks` | [soccer.shot and goal](https://freesound.org/people/Zabuhailo/sounds/166110/) | Zabuhailo | CC BY 4.0 |
| `whistle-1` to `3` | [referee-whistle](https://freesound.org/people/Pablo-F/sounds/90743/) | Pablo-F | CC BY 3.0 |
| `post` | "Oculus Audio Pack 01" (`METLImpt_MetalHitSurface_OS_03`), from [Meta Open Sound](https://github.com/facebookincubator/Meta-open-sound) | Oculus VR, LLC | CC BY 4.0 |
| `post`, `net` | `metal-hammer-hit-1`, `fast-cloth-swish` and `bright-cloth-swish` from [SoundKit](https://github.com/soundza/soundkit) | Soundza | CC0 |
| `chant` | Made: clapping in code, shouts from many layered [Kokoro](https://github.com/hexgrad/kokoro) voices | | Kokoro: Apache 2.0 |

The commentary in `data/voice` is two AI voices: `british` is Kokoro's `bm_george` (Apache 2.0), and `northern` was invented from a description with [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) (Apache 2.0). Neither is a copy of a real commentator.
