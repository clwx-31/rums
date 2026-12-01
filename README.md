# Rums

Practice tools for the 40 **PAS International Drum Rudiments**, plus **First Sticks**, a short
beginner course for a practice pad. Every rudiment has real notation, every physical stroke spelled
out, an animated pad showing which hand plays and how high, and synthesized sound, all driven by one
timing engine. There is also a standalone metronome and a daily practice queue.

It is a static site (plain HTML, CSS and JavaScript modules, no framework, no server, no accounts).

**Live site:** <https://clwx-31.github.io/rums/> (deployed from `main` by GitHub Actions).

## Using it

- **Find a rudiment:** open *Rudiments*, search by name, number or nickname (“24”, “buzz roll”,
  “7 stroke roll”), filter by family, suggested level, favorites or your own status, and sort by PAS
  order, name or suggested learning order. *Start Here* on the home page is a suggested beginner path.
- **Slow it down or step through it:** each lesson starts slow. Use the tempo slider, number box or
  ±1/±5 buttons; the label shows the beat unit (♩, or ♩. for 6/8 rudiments). *Previous / Next stroke*
  plays one stroke at a time, grace notes and both strokes of every double included. *Loop from / to*
  repeats whole groups. *Exploded (teaching)* spreads grace notes out and is labelled as not the real rhythm.
- **Click-only practice:** set *Sound* to *Click only*. The notation, strip and pad keep moving silently
  while you play.
- **Tempo trainer:** in a lesson’s *Practice options* or on the *Metronome* page, choose *Gradual ramp*
  (start, target, step, every N bars or phrase repeats) or *Open–close–open* (up to a peak and back).
  *Gap click* silences some bars while the beat keeps counting.
- **Fills, Grooves, and Pieces:** kit parts broken down bar by bar on a 16th-note grid that follows
  the music. It currently has the intro of *Everlong* (Foo Fighters): drums only, synthesized, with a
  ramp from 80 to the record's 158 BPM. The song's recording, guitar part and lyrics are not included.
- **Practice session:** queue rudiments with a tempo and a minutes or repeats goal, or load the beginner
  session. Each item starts with a one-bar count-in. Only time with the player running and the page
  visible counts.
- Keys: Space play/pause, Esc stop, ←/→ step, −/+ tempo (Shift for 5), L lead; T taps tempo on the
  metronome page. Shortcuts never fire while you type in a field or operate a focused control.

Progress (favorites, status, notes, comfortable tempo, player time) is stored only in this browser and
can be exported/imported as JSON on the Practice page. It is self-reported: Rums does not listen to your
playing and never scores accuracy.

## Development

Requires Node 22 or newer (CI uses the version in `.nvmrc`) and, for browser checks, Google Chrome or Chromium.

```sh
npm ci                 # installs the only dev dependency (TypeScript, for type checks)
npm run dev            # serve site/ at http://127.0.0.1:5173/
npm run typecheck      # tsc --checkJs over the musical model, engine, audio and store
npm test               # unit tests: PAS data, timing engine, store, notation, counting
npm run build          # validate data, write dist/ with a content-hashed asset folder
npm run preview        # serve dist/ under /rums/, the GitHub Pages path
npm run test:browser   # headless Chrome against dist/ under /rums/ (set CHROME=... if needed)
npm run check          # all of the above
npm run docs           # regenerate docs/content-verification.md (tests fail if it is stale)
```

`BASE_URL=https://example/rums/ npm run test:browser` runs the browser checks against a deployed site.

## How it fits together

- `site/js/data/rudiments.js`: the 40 entries. Patterns are a compact shorthand
  (`music/pattern.js`) parsed into a typed model of written events with integer ticks
  (960 per quarter), grace groups, tuplets, rests and ties. `music/compile.js` expands that into
  physical strokes (both strokes of measured doubles, buzz strokes, grace notes), with stable IDs that
  link notation glyphs, the stroke strip and the pad. `data/library.js` validates everything on load
  and the build refuses invalid data.
- `engine/plan.js` turns a phrase, loop range, count-in, click pattern, gap click and tempo program
  into events as a pure function of musical position. `engine/transport.js` is the single scheduler:
  a timer only wakes it; attack times come from a tick→seconds tempo map anchored at tempo changes, so
  nothing drifts. Events are planned about 1 s ahead for the animation and committed to audio about
  0.12 s ahead. Manual tempo changes start on the next beat after committed notes; trainer changes land
  on bar or phrase boundaries. Grace notes are scheduled with their main note a bounded number of
  milliseconds early (they never take metrical time).
- `audio/engine.js` owns the one `AudioContext`, the master/demonstration/click mixer and limiter, and
  a gain stage per run so Stop silences everything already queued. Output latency is compensated once,
  in `visualNow()`, which every animation uses.
- `ui/`: views (library, lesson, metronome, practice, First Sticks, help) and shared controls. The
  lesson player, metronome page, practice queue and the beginner tools all use the same transport.
- Hash routing (`#/rudiments/flam-tap`) works on any static host and survives refreshes. Old First
  Sticks links (`#r-flam`, `#grip`) redirect.
- `scripts/build.mjs` copies `site/` to `dist/` and puts JS, CSS and fonts in `assets-<hash>/`, so a new
  release never mixes with cached old modules. All paths are relative; the same build works at a
  domain root or under `/rums/`. No service worker.

## Publishing

`.github/workflows/pages.yml` runs on pushes to `main`, pull requests and manual dispatch: it installs
from the lockfile, type-checks, runs unit and headless-browser tests, builds, and (on `main` only)
uploads `dist/` and deploys it with `actions/deploy-pages` to the `github-pages` environment. Pull
requests are checked but never published. Pages is configured to deploy from GitHub Actions.

## Sources and credits

- Rudiment names, numbers and notation were checked against the
  [PAS International Drum Rudiments](https://pas.org/rudiments/) and its
  [official PDF](https://pas.org/wp-content/uploads/2024/04/pas-rudiments.pdf). The notation drawings,
  explanations, drills and kit examples are original to Rums; no PAS artwork is copied.
  See [docs/content-verification.md](docs/content-verification.md) for every entry and the
  interpretation decisions (meters, beat units, roll expansion, buzz pulse, grace timing).
- Technique background: Vic Firth’s multiple bounce roll material (hand pulse varies with tempo) and the
  PAS article on the naming of Lesson 25, both linked from the verification document.
- The *Everlong* intro guide is Rums' own description of the drum part, cross-checked against a
  beginner lesson (Beat Note), Drumeo (tempo) and several user-submitted drum tabs; sources are listed
  on its page. No transcription is copied.
- Sounds are synthesized in the browser by `site/js/audio/voices.js` (seeded noise and oscillators).
  No samples or recordings are used.
- Fonts (self-hosted in `site/fonts/`): Barlow and Barlow Condensed (© The Barlow Project Authors) and
  JetBrains Mono (© The JetBrains Mono Project Authors), all under the SIL Open Font License 1.1; the
  licence texts are next to the font files.

## Known limitations

- Automated checks run in headless Chrome only. Safari/iOS and Firefox have not been tested by the
  checks, and no check listens to the audio output; timing tests inspect scheduled event times.
- The buzz roll and drums are synthesized approximations.
- Browsers throttle hidden tabs, so playback pauses when the page is hidden instead of promising
  background timing.
