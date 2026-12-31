# How to make the film again

You need Node 22, Microsoft Edge, ffmpeg and Python with nothing extra. From the repository root:

```bash
npm install && npm run build:demo
npx tsx promo/film/invoices.ts        # the invoices, the refusals, the code (data/)
cd promo/film && npm install
node office.mjs                       # films the Studio for the booking office
node still.mjs build/look poland:6.9  # single pictures to look at first
node make.mjs                         # film, sound, voice, join (FAST=1 uses the second graphics card)
```

| File | What it does |
|---|---|
| `WHY.md` | the idea, and what is real |
| `lines.mjs` | the words. Every scene gets its length from its sentences |
| `press.mjs` | the printing press: three inks, sprayed grain, paper |
| `props.mjs` | train, clock, lamps, people, barrier, type |
| `scenes.mjs`, `countries.mjs`, `second.mjs` | the sixteen scenes |
| `stage.html`, `stage.mjs`, `still.mjs`, `render.mjs` | the camera |
| `sound.mjs` | the tune, the five bands and every noise |
| `voice.mjs`, `voice/` | the two readings, the script, and how the sentences were found in them |
| `invoices.ts`, `data/` | the real files the film shows |
| `qr.mjs` | scans the code in a picture of the film |
| `research/` | the dates, with their sources |
| `post.md`, `thumbnail.jpg` | the post |

Fonts: Limelight, Jost and DM Mono, all under the Open Font License (`fonts/`). Inter comes from `assets/`.
