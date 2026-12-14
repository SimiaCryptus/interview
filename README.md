# Cognotik Interview

**Local-first, zero-backend interactive questionnaire, quiz, decision, and voice interview workbench built for Agent → Human → Agent workflows.**

Live App: [https://interview.cognotik.com/](https://interview.cognotik.com/) · License: Apache-2.0

## Overview

Cognotik Interview turns agent-generated `.interview.json`, `.interview.md`, or compressed `#q=` URL hash payloads into a mobile-friendly, offline-capable interactive experience with:

- **Five Unified Modes**: `intake`, `prep` (mock interview), `quiz` (timed & graded), `poll` (weighted archetypes), and `decision` (recommended defaults, Blind Mode, pros/cons, ADR export).
- **Rich Question Mechanics**: Single-choice, non-exclusive multi-choice (with `exclusive` "None of the above" and `minSelect`/`maxSelect`), free-form / "Other", rating scales, and declarative `showIf` branching.
- **Per-Option & Per-Question Comments**: Attach caveats, objections, or rationale to individual options or whole questions.
- **Text & Speech (TTS + STT)**: Chunked `SpeechSynthesis` read-aloud and `SpeechRecognition` field dictation + hands-free voice commands.
- **Monotonic Timing Telemetry**: Per-question active duration (paused on tab blur), time-to-first-input, visit counts, and answer-change counts.
- **Real-Time Persistence**: Debounced + unload-flushed `localStorage` auto-save with IndexedDB archival and cross-tab sync.
- **Agent-Ready Exports**: Self-contained JSON (full or compact), structured Markdown, ADR-template Markdown, and `#r=` shareable response links.
- **Dual-Mode Distribution**: Standalone offline PWA + embeddable `<cognotik-interview>` Web Component and chromeless `embed.html` iframe.

## Quickstart

Requires **Node.js >= 22**.

```bash
npm run dev           # Serve locally at http://localhost:4173
npm test              # Run unit tests (node --test)
npm run test:coverage # Run unit tests with V8 coverage thresholds
npm run build         # Build static PWA + stamped Service Worker into dist/
npm run check         # Run full quality gate (format, lint, test, build, theme)
```

## Library Usage

```html
<script type="module" src="./src/component/cognotik-interview.js"></script>
<cognotik-interview id="my-interview" theme="dark"></cognotik-interview>
```

```js
import { mountInterview } from '@cognotik/interview';
const handle = mountInterview(document.getElementById('host'), {
  questionnaire,
  onComplete: (json) => console.log(json),
});
```

## Documentation

- [End-User Guide (COGNOTIK.md)](./COGNOTIK.md)
- [Node.js CLI Runner (docs/cli.md)](./docs/cli.md)
- [Domain Model & Timing Semantics (docs/model.md)](./docs/model.md)
- [File & Response Format Specification (docs/format.md)](./docs/format.md)
- [Embedding Guide (docs/embedding.md)](./docs/embedding.md)
- [Architecture Overview (docs/architecture.md)](./docs/architecture.md)
- [Agent Onboarding & Prompt Template (docs/onboarding.md)](./docs/onboarding.md)
- [Contributing (CONTRIBUTING.md)](./CONTRIBUTING.md)
