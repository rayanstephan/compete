# Recording the commentary

These scripts make the British commentator, the default. The Northern English one, a choice in Settings, has its own scripts in `northern`. Both have the same lines, so a new line or squad has to be recorded for both.

The game plays recordings and never makes speech itself. These scripts make them, so they are only needed when words, names or squads change.

| To change | Edit | Then run |
|---|---|---|
| What the commentator says | `script.json` | `record.py lines` |
| How a name sounds | `names.json` | `record.py <team-id>` |
| A squad | `data/leagues/*.json` | `record.py <team-id>` |
| The crowd, kicks and whistle | `sounds.py` | `sounds.py <folder of recordings>` |

The lines are saved in eight small files (`parts.py`), with the takes of each kind spread over them. If one does not load on somebody's device, the commentator uses the others.

`npm test` says which club is missing a recording. When a line's kind is new, call it from `src/audio/commentary.js`.

## Set up

Python 3.10 or later and ffmpeg.

    pip install kokoro-onnx pyworld scipy "setuptools<80" "misaki[en]"
    pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl

Put `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) in `tools/voice/model`.
All clubs take about 45 minutes on four cores. One club takes about a minute. Finished clips stay in `tools/voice/cache`, so later runs only record what changed.

`sounds.py` needs a folder with the recordings in `data/sounds/CREDITS.md`. Name the Freesound ones by number, such as `528799-hq.mp3`, and keep the other names.

## How names are spoken

`names.json` wins. Otherwise `voice.py` guesses the language from the spelling, first name and league, and turns it into the sounds an English commentator would use.
