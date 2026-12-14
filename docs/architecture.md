# Cognotik Interview — Architecture Overview

Cognotik Interview follows a strict three-layer separation:

1. **Core Engine (`src/core/`)**: Pure ES6 modules with zero DOM or browser globals. Runs identically in browsers and Node.js `>= 22`. Contains `schema.js`, `md-parser.js`, `codec.js`, `hash.js`, `branching.js`, `timer.js`, `scoring.js`, `session.js`, `exporters.js`, `voice-commands.js`, and `logger.js`.
2. **Platform Adapters (`src/platform/`)**: Injectable browser integrations for `localStorage`/IndexedDB (`storage.js`), resilient `SpeechSynthesis` (`speech-tts.js`), resilient `SpeechRecognition` (`speech-stt.js`), sanitized Markdown DOM rendering (`markdown-render.js`), and PWA lifecycle (`pwa.js`).
3. **UI & Embed Layer (`src/ui/`, `src/component/`, `src/main.js`)**:
   - `interview-runner.js` is a self-contained, multi-instance-safe UI controller that powers both the standalone PWA (`index.html`) and the Shadow DOM `<cognotik-interview>` Web Component / `embed.html` iframe.
   - `modals.js` implements accessible `<dialog>` modals (About, Loader/Import, Sessions, Question Map, Shortcuts).

## Build Output

Running `npm run build` (`scripts/build.mjs`) assembles a zero-dependency static bundle in `dist/` and stamps a deterministic SHA-256 `CACHE_VERSION` and `PRECACHE_URLS` manifest into `dist/sw.js`.
