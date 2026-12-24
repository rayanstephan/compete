# Recording the commentary

The game plays recordings and never makes speech itself. These scripts make them, so they are only needed when words, names or squads change.

| To change | Edit | Then run |
|---|---|---|
| What the commentator says | `script.json` | `record.py lines` |
| How a name sounds | `names.json` | `record.py <team-id>` |
| A squad | `data/leagues/*.json` | `record.py <team-id>` |
| The crowd, kicks and whistle | `sounds.py` | `sounds.py <folder of recordings>` |

A club without a recording still gets commentary, only without the names of the club and its players. `npm test` says which club is missing a recording. When a line's kind is new, call it from `src/audio/commentary.js`.

## The voice

`commentator.flac` is the commentator: an invented voice that [Qwen3-TTS](https://github.com/QwenLM/Qwen3-TTS) made from a description ("rich, rough, masculine mid-low voice with a strong Northern English accent"). It is not a copy of a real person. The recorder speaks every line in that voice. A new voice needs a new `commentator.flac`, its words in `SAMPLE_WORDS` in `voice.py`, and everything recorded again.

Pitch and speed are never changed afterwards, because that is what made the first commentator sound odd.

## Set up

Python 3.12, ffmpeg and about 12 GB of memory. The models (about 7 GB) come from Hugging Face the first time.

    pip install qwen-tts faster-whisper pyworld scipy soundfile kokoro-onnx "misaki[en]"
    pip install https://github.com/explosion/spacy-models/releases/download/en_core_web_sm-3.8.0/en_core_web_sm-3.8.0-py3-none-any.whl

Finished clips stay in `tools/voice/cache`, so a run can stop and go on later, and only what changed is recorded.

`sounds.py` needs a folder with the recordings in `data/sounds/CREDITS.md`. Name the Freesound ones by number, such as `528799-hq.mp3`, and keep the other names. Its chant also needs `pip install "setuptools<80"`, and `kokoro-v1.0.onnx` and `voices-v1.0.bin` from the [kokoro-onnx releases](https://github.com/thewh1teagle/kokoro-onnx/releases/tag/model-files-v1.0) in `tools/voice/model`.

## How a recording is checked

Speech recognition listens to every clip: to the words of a line, and to the sounds of a name. A doubtful clip is made again, up to four times, and the best one is kept. For a name, every second try is spelled the way an English reader would write it. The run ends with a list of what still sounds doubtful.

The sounds a name should have are in `names.json`. Otherwise `voice.py` guesses the language from the spelling, first name and league. For a team that the voice reads wrongly, put the spelling to use in `spoken` in `names.json`.
