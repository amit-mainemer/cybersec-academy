# Module kickoff videos

Every module gets a ~2½ minute narrated kickoff video: a real, documented incident that shows why the
module matters, then a tour of its lessons. One slide per two narrated sentences, local neural TTS
(Kokoro), and English subtitles timed per line. Videos play at the top of each module page; the roadmap
shows a ▶ chip with the length.

```
scripts/<moduleId>.json   narration — 16 scenes, exactly 2 sentences each; optional "say" pronunciation overrides
slides/<moduleId>.html    one <section class="slide t-THEME"> (1920×1080) per scene, same order
slides/base.css           dark "field manual" themes (t-ops, t-alert, t-amber, t-blue, t-violet), headline card,
                          labels, stats, terminal panels — matched to the site's look
slides/sprites.svg        flat illustration kit (people, devices, icons + hacker, terminal, browser, bug, chip, …)
slides/fonts/             Archivo + JetBrains Mono, same as the site
build.py                  renders slides → voices each line → times subtitles → assembles the MP4
render-slides.mjs         headless-Chrome renderer (serves the slides folder over local HTTP)
contact-sheet.sh          tiles rendered slides 8 per sheet for quick review
sync-videos.mjs           regenerates src/data/videos.js from public/videos/
```

Output lands in `public/videos/<moduleId>.{mp4,vtt,jpg}`. After building, run
`node tools/video/sync-videos.mjs` so the site picks it up.

## Setup

`.models` (Kokoro model files) and `.venv` (Python 3.12 with `kokoro-onnx` and `soundfile`) are git-ignored.
On this machine they are symlinks to an existing install. To set them up from scratch on macOS:

```sh
brew install ffmpeg espeak-ng uv
uv venv -p 3.12 tools/video/.venv
uv pip install -p tools/video/.venv/bin/python kokoro-onnx soundfile
mkdir -p tools/video/.models && cd tools/video/.models
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/kokoro-v1.0.onnx
curl -LO https://github.com/thewh1teagle/kokoro-onnx/releases/download/model-files-v1.0/voices-v1.0.bin
```

Google Chrome must be installed (override its path with `CHROME=`).

## Workflow

```sh
node tools/video/render-slides.mjs tools/video/slides/m01-linux.html /tmp/slides 1   # preview slides
tools/video/contact-sheet.sh /tmp/slides                                             # → sheet-N.png
tools/video/.venv/bin/python tools/video/build.py m01-linux                          # full build (~1–2 min)
node tools/video/sync-videos.mjs
```

Timing comes from the audio: ~350 words over 16 scenes ≈ 2:30. If a word is mispronounced, add
`"say": { "<line index>": "phonetic spelling" }` to the scene — the subtitle keeps the original text.
Builds share a two-slot lock, so several can be started at once.

Incidents are told from public, well-documented reporting only; no invented numbers or quotes.
