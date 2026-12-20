# Implementation Plan: Cognotik Interview

_Targets: [idea.md](./idea.md) & [Cognotik Tools Standards](../../docs/standards.md)_  
_Stack: Static HTML5, CSS3 (ThemeCAD), Modular ES6 (`type="module"`), Offline-First PWA, Embeddable Web Component_  
_Target URL: `https://interview.cognotik.com/`_

---

## 1. Purpose, Vision & Core Loop

**Cognotik Interview** is a local-first, zero-backend interactive questionnaire, quiz, decision, and interview workbench designed around a tight **Agent → Human → Agent** loop:

1. **Produced by an Agent**: An AI agent (or human author) emits a structured questionnaire as JSON (`.interview.json`), Markdown (`.interview.md`), or a self-contained compressed URL hash link (`https://interview.cognotik.com/#q=...`).
2. **Filled out by a Human**: The user opens the link or pastes/drops the file on desktop or mobile—interacting via tap/click, keyboard, or hands-free **Text & Speech (TTS + STT)**—with real-time `localStorage` auto-save, per-question and per-option commenting, and accurate response timing.
3. **Consumed by the Agent**: On completion (or mid-session), the user copies or downloads a clean, deterministic **JSON** or **Markdown** response bundle containing selections, free-form answers, option-level caveats, timing telemetry, and computed scores/deviations, and hands it straight back to the agent.

### Supported Use Cases (Unified Mode Architecture)

Rather than building five separate apps, one declarative schema and engine adapts its UI chrome, scoring, and export templates across five first-class modes:

| Mode           | Use Case (`idea.md`)                               | Key Mechanics & UX Emphasis                                                                                                                                                       | Primary Export Output                                                                 |
| :------------- | :------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------ |
| **`intake`**   | Gather information from a user                     | Conditional branching (`showIf`), free-form + multi-select, per-option clarifications, unhurried progress                                                                         | Structured Q&A JSON + Markdown brief                                                  |
| **`prep`**     | Prepare a user for an interview                    | Spoken prompts (TTS), voice dictation answers (STT), suggested answer timer, optional self-review rubric/hints, full transcript                                                   | Interview transcript + timing + self-assessment for agent coaching                    |
| **`quiz`**     | Test / rehearse user knowledge                     | Per-question timing & optional hard time limits, answer keys, immediate or deferred grading, confidence/hesitation metrics (`answerChangeCount`)                                  | Graded scorecard + per-question timing breakdown                                      |
| **`poll`**     | "What type of flower are you?" entertainment polls | Weighted trait/archetype matrix across options, playful step-by-step flow, shareable result card                                                                                  | Archetype outcome + trait vector + shareable summary                                  |
| **`decision`** | Make technical decision(s)                         | Highlighted **Recommended** defaults (with rationale + optional "Blind Mode" to avoid anchoring), pros/cons per option, non-exclusive multi-select, per-option objections/caveats | Decision matrix + **ADR-ready Markdown** highlighting deviations from recommendations |

### Guiding Architectural Principles

- **Static & Zero-Backend**: Hosted on S3 + CloudFront. No server required for loading, saving, scoring, or exporting. All user data stays 100% local in the browser.
- **Zero-Build Modular ES6 Core**: Core engine (`src/core/`) is framework-free, DOM-free ES6 modules runnable in browsers and Node.js `>= 22` without a mandatory bundler for development (with lightweight production bundling for PWA cache-busting and the embeddable library).
- **Never Lose Work**: Every keystroke, selection, comment, and timer tick persists immediately to `localStorage` (with IndexedDB archival for session history) and recovers cleanly across refreshes, crashes, or offline trips.
- **Safe by Default**: All agent-supplied strings and Markdown are sanitized before rendering; zero `eval`, zero `new Function`, and strict DOM text/attribute whitelisting.
- **Mobile-First & Hands-Free**: Thumb-friendly controls, `100dvh` viewport handling, and resilient Web Speech API support for eyes-free / voice-driven sessions.
- **Dual-Mode Architecture**: Ships as both a standalone offline-capable **PWA** and an embeddable **`<cognotik-interview>` Web Component** / chromeless `embed.html` iframe.

---

## 2. System Architecture & Directory Layout

### 2.1 High-Level Data Flow

```mermaid
flowchart LR
    subgraph Agent["AI Agent / Author"]
        A1["Generate .interview.json\nor .interview.md\nor #q= URL"]
        A2["Consume .response.json\nor .response.md"]
    end

    subgraph App["Cognotik Interview (Browser / PWA)"]
        direction TB
        Ingest["Ingestion & Validator\n(URL Hash / Paste / File / Samples)"]
        Engine["Core Engine (DOM-free)\nState • Branching • Scoring • Timer"]
        Store["Persistence Layer\nlocalStorage + IndexedDB"]
        Speech["Speech Engine\nTTS (Chunked) + STT (Dictation/Cmds)"]
        UI["Adaptive UI / Web Component\nStep View • Overview • Comments"]
        Export["Exporters\nJSON • Markdown • ADR • Share URL"]

        Ingest --> Engine
        Engine <--> Store
        Engine <--> UI
        Speech <--> UI
        Engine --> Export
    end

    A1 -->|"URL / Paste / File"| Ingest
    Export -->|"Copy / Download / postMessage"| A2
```

### 2.2 Canonical Repository Layout

Compliant with [Cognotik Tools Standards](../../docs/standards.md) so the tool runs standalone and integrates cleanly as a Git submodule under `Tools/tools/interview/`:

```text
tools/interview/
├── README.md                       # Developer & integrator README (architecture, API, tests)
├── COGNOTIK.md                     # End-user / portal README rendered on tools.cognotik.com
├── LICENSE                         # Apache-2.0
├── entry.json                      # Portal manifest sidecar (compiled into Tools/manifest.json)
├── logo.svg                        # 512x512 self-contained SVG emblem
├── theme.themecad.js               # ThemeCAD 13-theme OKLab palette definition
├── index.html                      # Standalone PWA entry point
├── embed.html                      # Chromeless iframe embed entry point
├── deploy.sh                       # Idempotent S3 + CloudFront deploy script
├── package.json                    # Scripts: dev, build, lint, format, test, check, theme:*
├── eslint.config.js                # ESLint 9 flat config (--max-warnings=0)
├── .stylelintrc.json               # Stylelint 16 standard config
├── .htmlhintrc                     # HTMLHint config
├── .prettierrc.json                # Prettier 3 config
├── public/
│   ├── manifest.webmanifest        # PWA manifest (icons, file_handlers, share_target)
│   ├── sw.js                       # Service Worker with build-time version & precache list
│   ├── favicon.svg                 # <= 7 primitives distilled icon
│   ├── favicon-32.png
│   ├── apple-touch-icon.png
│   ├── icon-192.png
│   ├── icon-512.png
│   └── maskable-512.png
├── styles/
│   ├── themes.css                  # Generated by ThemeCAD (15 canonical tokens, 13 themes)
│   ├── main.css                    # App shell, topbar, responsive layout, mobile action bar
│   ├── interview.css               # Question cards, options, comments, timers, results
│   └── modal.css                   # About modal, Load/Import modal, Shortcuts, Session drawer
├── src/
│   ├── main.js                     # PWA bootstrap, topbar wiring, SW registration, About modal
│   ├── core/                       # Zero-DOM, pure ES6 engine (100% unit-testable in Node)
│   │   ├── schema.js               # Schema v1.0 validator + structured diagnostics
│   │   ├── md-parser.js            # Optional .interview.md -> canonical JSON parser
│   │   ├── codec.js                # CompressionStream('deflate-raw') + Base64URL #q=/#r= codec
│   │   ├── hash.js                 # Deterministic SHA-256 questionnaire fingerprinting
│   │   ├── branching.js            # Declarative showIf predicate evaluator (no eval)
│   │   ├── timer.js                # Monotonic per-question & session timing state machine
│   │   ├── scoring.js              # Quiz grading, Poll trait/outcome matrix, Decision deviation analysis
│   │   ├── session.js              # Immutable/reactive session state reducer & undo history
│   │   ├── exporters.js            # Canonical JSON, Markdown, and ADR-Markdown serializers
│   │   ├── voice-commands.js       # Pure intent parser for spoken commands & option matching
│   │   └── logger.js               # Structured level-gated logger + bounded ring buffer + redaction
│   ├── platform/                   # Browser-side adapters (injectable/mockable for tests)
│   │   ├── storage.js              # Realtime localStorage + IndexedDB archival + cross-tab sync
│   │   ├── speech-tts.js           # Resilient SpeechSynthesis (chunking, iOS queue/voice fixes)
│   │   ├── speech-stt.js           # Resilient SpeechRecognition (gesture guard, Safari retry)
│   │   ├── markdown-render.js      # Safe sanitized Markdown renderer for prompts/context
│   │   └── pwa.js                  # SW registration, update toast, install prompt, file_handlers
│   ├── component/
│   │   ├── cognotik-interview.js   # <cognotik-interview> Web Component + mountInterview() API
│   │   └── embed-bridge.js         # Typed postMessage protocol for embed.html iframes
│   ├── ui/
│   │   ├── topbar.js               # Cognotik standard header, Theme switcher, Docs menu
│   │   ├── about-modal.js          # Standardized <dialog> About + Log Level + Copy Diagnostics
│   │   ├── loader-modal.js         # Paste JSON/MD, Drop file, Sample picker, URL generator
│   │   ├── session-drawer.js       # Saved sessions manager (resume, duplicate, export, delete)
│   │   ├── question-view.js        # Step-by-step & Overview question renderer + option cards
│   │   ├── comment-widget.js       # Inline per-option & per-question comment editor + mic trigger
│   │   ├── speech-bar.js           # Floating/docked voice controls (Read, Listen, Rate, Voice)
│   │   ├── timer-widget.js         # Live elapsed/countdown badge + pause control
│   │   └── results-view.js         # Mode-specific completion screen + one-click Copy/Export
│   └── samples/
│       ├── index.js                # Sample registry
│       ├── intake-project.json     # Mode: intake (Software Requirements Gathering)
│       ├── prep-sysdesign.json     # Mode: prep (Mock Technical Interview)
│       ├── quiz-web-perf.json      # Mode: quiz (Timed Knowledge Check)
│       ├── poll-flower.json        # Mode: poll ("What Type of Flower Are You?")
│       └── decision-db.json        # Mode: decision (Database Architecture ADR)
├── examples/
│   └── embed.html                  # Live third-party host embedding demo (multi-instance + themes)
├── docs/
│   ├── model.md                    # Formal domain model, timing & scoring semantics
│   ├── format.md                   # Complete .interview.json, .interview.md & response specs
│   ├── embedding.md                # Web Component, ESM API & iframe postMessage guide
│   ├── architecture.md             # Codebase map & module boundaries
│   └── onboarding.md               # Quickstart + machine-readable prompt template for AI agents
├── scripts/
│   ├── check.mjs                   # Fail-at-end local & CI quality gate
│   └── build.mjs                   # Production static build, SW cache-busting, lib bundle
├── tests/                          # Unit, property-based (fast-check), and contract tests
├── e2e/                            # @cognotik/e2e-demo-kit Playwright narrated demo suite
├── demo/                           # Generated demo/series/ & HyperFrames demo/demo.mp4
├── terraform/                      # S3 + CloudFront + ACM + Route53 (remote S3 state)
└── .github/workflows/ci.yml        # Push/PR validation pipeline
```

---

## 3. Data Model & Questionnaire Format (`schemaVersion: "1.0"`)

The questionnaire format is designed to be **trivial for an LLM agent to generate reliably** (flat, explicit keys, sensible defaults, minimal nesting) while supporting all five use cases.

### 3.1 Canonical `.interview.json` Schema

```json
{
  "schemaVersion": "1.0",
  "id": "db-selection-2026",
  "title": "Primary Datastore Selection",
  "subtitle": "Architecture Decision Interview",
  "description": "Gather engineering constraints and select our primary transactional store.",
  "mode": "decision",
  "author": "Architecture Agent",
  "locale": "en-US",
  "estimatedMinutes": 5,
  "settings": {
    "navigation": "step",
    "allowModeSwitch": true,
    "allowSkip": true,
    "shuffleQuestions": false,
    "shuffleOptions": false,
    "showRecommendations": true,
    "allowBlindMode": true,
    "timing": {
      "enabled": true,
      "showTimer": true,
      "sessionLimitSec": null,
      "pauseOnBlur": true
    },
    "speech": {
      "autoRead": false,
      "readOptions": true,
      "voiceCommands": true
    },
    "scoring": {
      "showImmediateFeedback": false,
      "showResultsOnComplete": true
    }
  },
  "sections": [
    {
      "id": "workloads",
      "title": "Workload Characteristics",
      "description": "Define throughput, consistency, and operational constraints."
    }
  ],
  "questions": [
    {
      "id": "q1",
      "sectionId": "workloads",
      "type": "single",
      "prompt": "Which consistency model is required for order writes?",
      "context": "Consider peak flash-sale traffic (~15k writes/sec) and multi-region failover.",
      "speechPrompt": "Which consistency model is required for order writes?",
      "required": true,
      "allowOther": true,
      "otherPlaceholder": "Describe a hybrid consistency model...",
      "allowComment": true,
      "allowOptionComments": true,
      "suggestedTimeSec": 45,
      "timeLimitSec": null,
      "options": [
        {
          "id": "strong",
          "label": "Strong ACID (Serializable / Snapshot)",
          "description": "Zero overselling; slightly higher cross-region write latency.",
          "recommended": true,
          "recommendedReason": "Prevents inventory race conditions without custom saga compensation.",
          "pros": ["Simplifies billing logic", "Audit-friendly"],
          "cons": ["Cross-region write latency ~40-80ms"]
        },
        {
          "id": "eventual",
          "label": "Eventual Consistency + Idempotent Sagas",
          "description": "Maximum write availability; requires reconciliation jobs.",
          "pros": ["Low local write latency", "High partition tolerance"],
          "cons": ["Complex compensation workflows"]
        }
      ]
    },
    {
      "id": "q2",
      "sectionId": "workloads",
      "type": "multi",
      "prompt": "Which operational capabilities must be supported out of the box?",
      "required": false,
      "minSelect": 0,
      "maxSelect": 4,
      "allowOther": true,
      "allowComment": true,
      "allowOptionComments": true,
      "showIf": { "questionId": "q1", "operator": "notEmpty" },
      "options": [
        { "id": "pitr", "label": "Point-in-time recovery (PITR)", "recommended": true },
        { "id": "cdc", "label": "Change Data Capture (CDC) stream" },
        { "id": "vector", "label": "Native vector similarity search" },
        { "id": "none", "label": "None of the above", "exclusive": true }
      ]
    },
    {
      "id": "q3",
      "sectionId": "workloads",
      "type": "freeform",
      "prompt": "Are there regulatory or team-experience constraints not covered above?",
      "placeholder": "e.g., SOC2 residency in EU, team already runs Postgres on RDS...",
      "required": false,
      "multiline": true,
      "suggestedTimeSec": 60
    }
  ],
  "outcomes": []
}
```

### 3.2 Question Types & Option Semantics

| `type`                    | Behavior                                                                                                                                                                                                                                           | Key Fields                                         |
| :------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------- |
| **`single`**              | Mutually exclusive multiple choice (radio group). Supports optional `allowOther: true` free-form input as a selectable option.                                                                                                                     | `options[]`, `allowOther`, `recommended`           |
| **`multi`**               | Non-exclusive multiple choice (checkbox group). Supports `minSelect`, `maxSelect`, `allowOther`, and per-option `exclusive: true` (selecting an exclusive option such as "None of the above" clears all non-exclusive selections, and vice versa). | `options[]`, `minSelect`, `maxSelect`, `exclusive` |
| **`freeform`**            | Open-ended text or dictated response (`multiline` textarea or single-line input), with optional character/word guidance and voice dictation.                                                                                                       | `placeholder`, `multiline`, `maxLength`            |
| **`rating`** _(optional)_ | Discrete Likert / numeric scale (e.g., 1–5 with low/high labels) for confidence ratings or interview self-scoring.                                                                                                                                 | `min`, `max`, `minLabel`, `maxLabel`               |

### 3.3 Mode-Specific Extensions

- **Quiz (`mode: "quiz"`) & Interview Prep (`mode: "prep"`)**:
  - Question `answerKey`: `{ correctOptionIds?: string[], points?: number, explanation?: string, rubric?: string[] }`.
  - In `quiz` mode, `timeLimitSec` triggers a countdown bar and auto-marks `timedOut: true` (either auto-advancing or locking input, configurable via `onTimeout: "warn" | "lock" | "advance"`).
  - In `prep` mode, `rubric` points can be revealed _after_ the user submits/dictates their answer so they can self-grade before exporting to their coaching agent.
- **Entertainment Polls (`mode: "poll"`)**:
  - Option `weights`: `Record<string, number>` (e.g., `{ "sunflower": 3, "orchid": 1, "cactus": 0 }`).
  - Top-level `outcomes[]`: `{ id, title, subtitle, description, traits?: string[], badge?: string, accent?: string }`.
  - Scoring engine sums weights across answered questions, resolves ties deterministically (by highest single-question max contribution, then declaration order), and renders a rich shareable result card with percentage affinities.
- **Technical Decisions (`mode: "decision"`)**:
  - Options support `recommended: true`, `recommendedReason`, `pros[]`, and `cons[]`.
  - UI provides a **"Blind Mode"** toggle in the topbar/banner that temporarily hides `Recommended` badges so the human can evaluate options without anchoring bias, then reveals recommendations on review.
  - Export automatically summarizes every question where the human **accepted** vs. **deviated from** the agent's recommendation, along with their rationale/comments.

### 3.4 Declarative Conditional Branching (`showIf`)

To support dynamic follow-up questions safely without `eval`, `src/core/branching.js` evaluates a pure predicate AST:

- Leaf predicate: `{ questionId, operator, value? }` where `operator` is one of `"equals" | "notEquals" | "includes" | "excludes" | "isEmpty" | "notEmpty" | "matchesRegex"`.
- Combinators: `{ all: Predicate[] }`, `{ any: Predicate[] }`, `{ not: Predicate }`.
- Hidden questions are excluded from required-field validation, progress counts, and active scoring, while preserving any previously entered draft values if the user changes an earlier answer and toggles back.

### 3.5 Optional Markdown Input (`.interview.md`)

Because agents frequently emit Markdown directly in chat, `src/core/md-parser.js` supports a lightweight, unambiguous Markdown shorthand that compiles into the exact same canonical JSON model:

```markdown
---
title: Primary Datastore Selection
mode: decision
---

## q1: Which consistency model is required for order writes? [single, required, other]

> Consider peak flash-sale traffic (~15k writes/sec).

- ( ) Strong ACID [id:strong, recommended] -- Prevents inventory race conditions.
- ( ) Eventual Consistency [id:eventual]

## q2: Required operational capabilities? [multi, other]

- [ ] Point-in-time recovery [id:pitr, recommended]
- [ ] Change Data Capture [id:cdc]
- [ ] None of the above [id:none, exclusive]

## q3: Additional regulatory or team constraints? [freeform]
```

Parser diagnostics return exact `{ line, col, code, message, hint }` objects so malformed agent drafts can be inspected or fixed immediately.

---

## 4. Response Model, Timing Telemetry & Export Formats

### 4.1 Timing Telemetry Engine (`src/core/timer.js`)

Accurate timing is essential for `quiz` and `prep` modes and useful for diagnosing confusing questions in `intake` and `decision` modes.

- **Monotonic Clock**: Uses `performance.now()` deltas accumulated into `activeDurationMs` so system clock jumps or sleep/wake cycles never corrupt durations.
- **Visibility-Aware Pausing**: When `settings.timing.pauseOnBlur` is enabled, listening to `document.visibilitychange` and `window.blur`/`focus` automatically pauses the active question timer when the user switches tabs or locks their phone (while still recording wall-clock `firstViewedAt` and `lastModifiedAt`).
- **Per-Question Metrics**:
  - `firstViewedAt` / `lastModifiedAt` (ISO-8601 UTC)
  - `activeDurationMs` (total focused time on question)
  - `timeToFirstInputMs` (latency from first view to first selection/keystroke/utterance)
  - `visitCount` (how many times the user navigated to the question)
  - `answerChangeCount` (number of times the user changed their selection—signals hesitation or reconsideration)
  - `timedOut` (`boolean`) and `overSuggestedTime` (`boolean`)
- **Manual Pause**: Users can explicitly pause non-strict sessions (e.g., during `prep` or `intake`); strict `quiz` mode can optionally lock pause or record `pauseCount` / `pausedDurationMs`.

### 4.2 Canonical Response JSON (`.response.json`)

```json
{
  "schemaVersion": "1.0",
  "questionnaireId": "db-selection-2026",
  "questionnaireTitle": "Primary Datastore Selection",
  "questionnaireHash": "sha256:9f4b2c...",
  "mode": "decision",
  "sessionId": "sess_20261214_a1b2c3",
  "status": "completed",
  "startedAt": "2026-12-14T15:10:00.000Z",
  "completedAt": "2026-12-14T15:13:42.000Z",
  "timingSummary": {
    "totalActiveMs": 198400,
    "totalWallMs": 222000,
    "avgActiveMsPerQuestion": 66133,
    "timedOutCount": 0
  },
  "answers": [
    {
      "questionId": "q1",
      "prompt": "Which consistency model is required for order writes?",
      "type": "single",
      "skipped": false,
      "flagged": false,
      "selectedOptionIds": ["eventual"],
      "selectedLabels": ["Eventual Consistency + Idempotent Sagas"],
      "otherText": "",
      "freeformText": "",
      "questionComment": "We already have a battle-tested outbox worker in Go.",
      "optionComments": {
        "strong": "40-80ms cross-region RTT breaks our p99 checkout SLA.",
        "eventual": "Acceptable if inventory reservation uses a 5-minute TTL lease."
      },
      "inputMethod": "mixed",
      "timing": {
        "activeDurationMs": 74200,
        "timeToFirstInputMs": 18500,
        "visitCount": 2,
        "answerChangeCount": 1,
        "timedOut": false
      }
    }
  ],
  "evaluation": {
    "acceptedRecommendations": ["q2:pitr"],
    "deviations": [
      {
        "questionId": "q1",
        "recommendedOptionIds": ["strong"],
        "selectedOptionIds": ["eventual"],
        "rationale": "40-80ms cross-region RTT breaks our p99 checkout SLA."
      }
    ]
  }
}
```

> **Agent-First Design**: Including `prompt` and `selectedLabels` alongside IDs (controlled by an `includePrompts: true` default) makes the exported JSON and Markdown **self-contained**, so an agent in a fresh or compacted context window can consume the response without re-reading the original questionnaire.

### 4.3 Export Formats & Delivery Channels

1. **Canonical JSON (`.response.json`)**:
   - _Full Bundle_ (default): Includes question prompts, option labels, comments, timing, and evaluation.
   - _Compact JSON_: Minimal `{ questionId, selectedOptionIds, otherText, freeformText, questionComment, optionComments, timing }` for tight token budgets.
2. **Structured Markdown (`.response.md`)**:
   - YAML frontmatter (`questionnaire_id`, `mode`, `completed_at`, `total_active_sec`, `score`/`outcome`).
   - Executive Summary (for `decision`: table of Decisions & Deviations; for `quiz`: Score & Timing table; for `poll`: Winning Archetype & Trait Breakdown).
   - Per-question sections with clear `**Selected:**`, `**Other:**`, `**Comment:**`, nested `**Option Notes:**`, and subtle timing metadata (`⏱ 1m 14s · 1 change`).
   - **ADR Template Toggle** (in `decision` mode): Formats output as a ready-to-commit Architecture Decision Record (`Context`, `Decisions`, `Rejected Alternatives & Rationale`, `Consequences`).
3. **Delivery Actions**:
   - **Copy Markdown** / **Copy JSON** (one-click with confirmation toast).
   - **Download `.md` / `.json`** (deterministic filename `<id>-response-YYYYMMDD.md`).
   - **Web Share API** (`navigator.share` on mobile for sending directly to chat/email/notes).
   - **Shareable Response Link** (`#r=<compressed-payload>` for lightweight polls/quizzes).

---

## 5. Agent ↔ Human Transport & Ingestion Flows

Because the site is 100% static, questionnaires enter the app through five zero-backend channels:

| Channel                                                  | Mechanism                                                                                                                         | Best For                                                            |
| :------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------ |
| **1. Compressed URL Hash (`#q=...`)**                    | `CompressionStream('deflate-raw')` + Base64URL (`src/core/codec.js`). Never hits server logs (fragment stays client-side).        | Agent gives human a single clickable link in chat, Slack, or email. |
| **2. Paste / Quick Import**                              | Modal accepts raw JSON or `.interview.md` pasted from an LLM response; auto-detects format and shows live validation diagnostics. | Large questionnaires (> 16 KB) or offline copy-paste workflows.     |
| **3. Drag-and-Drop / File Picker / PWA `file_handlers`** | Opens `.interview.json` or `.interview.md` locally; OS file association opens directly in installed PWA.                          | Local repo workflows and archived interview templates.              |
| **4. Built-in Sample Gallery**                           | Five curated built-in demos (one per mode) available offline from the landing screen and topbar.                                  | First-time orientation, testing, and E2E demos.                     |
| **5. Embed / `postMessage` API**                         | Host page passes questionnaire object directly to `<cognotik-interview>` or `embed.html`.                                         | Embedding inside `Markdown2`, IDE webviews, or agent UIs.           |

### URL Hash Payload Sizing & Guardrails

- Typical 10–15 question JSON (~5 KB) compresses via `deflate-raw` to ~1.6 KB → ~2.2 KB Base64URL, well within safe limits for all modern browsers and messaging apps.
- The built-in **"Share / Copy Link"** tool in the loader/authoring drawer measures the encoded URL length, warns if it exceeds `8,000` characters (recommending file/paste export instead), and provides a deterministic **Agent Prompt Snippet** (also in `docs/onboarding.md`) documenting the exact schema and URL encoding recipe (including a 10-line Node/Python snippet agents can run to mint `#q=...` links).

---

## 6. Bidirectional Text & Speech Architecture (`src/platform/speech-*.js`)

Text and Speech are treated as **co-equal input/output modalities** so users can seamlessly switch between tapping, typing, listening, and speaking mid-session.

### 6.1 Text-to-Speech Output (`speech-tts.js`)

- **What It Reads**: Question number & prompt, optional context summary, and (when `readOptions` is enabled) labeled options (`"Option A: Strong ACID. Recommended. Option B: Eventual Consistency."`).
- **Controls**: Play/Pause/Replay button on every question, persistent Speech Bar with **Auto-Read** toggle, **Read Options** toggle, **Speed** (`0.8×`, `1.0×`, `1.25×`, `1.5×`, `1.75×`), and **Voice Picker** (grouped by locale, persisted in `localStorage`).
- **Cross-Browser & Mobile Safari Mitigations**:
  1. **Silent Queue Bug**: Always invoke `window.speechSynthesis.cancel()` immediately before queuing a new utterance.
  2. **15-Second Cut-off**: Split long prompts/context into sentence chunks (≤ 140 characters) and chain utterances sequentially via `onend`, highlighting the active sentence in the UI.
  3. **Async Voice Loading**: Subscribe to `speechSynthesis.onvoiceschanged` with a fallback polling timeout (100ms / 500ms) so iOS/Chrome voice lists populate reliably.
  4. **Hardware Mute Awareness**: Display a non-intrusive one-time hint on iOS if playback starts silently (reminding users about the physical mute switch).

### 6.2 Speech-to-Text Input (`speech-stt.js`) & Voice Command Parser (`voice-commands.js`)

Two distinct STT modes:

1. **Field Dictation Mode** (scoped to a specific textarea: free-form answer, "Other" input, question comment, or option comment):
   - Streams live `interimResults` with muted styling and commits `final` segments inline.
   - Appends cleanly to existing text with smart spacing so users can mix typing and dictation.
2. **Hands-Free Voice Session Mode** (question-level microphone):
   - Runs `src/core/voice-commands.js` (pure, deterministic, unit-tested parser) against final transcripts:
     - **Option Selection**: `"option A"`, `"select 2"`, `"choose strong acid"`, `"pick recommended"`, `"deselect option B"`, `"none of the above"`. Uses normalized token overlap + phonetic/ordinal mapping (`"first"`, `"second"`, `"A"`–`"Z"`, `"1"`–`"9"`).
     - **Commenting**: `"comment: <text>"` / `"add note: <text>"` → appends to question comment; `"comment on option B: <text>"` → appends to option B's comment.
     - **Navigation & Playback**: `"next"`, `"previous"`, `"back"`, `"skip"`, `"repeat"`, `"read options"`, `"flag"`, `"pause"`, `"finish"`.
     - **Free-Form Fallback**: On `freeform` questions, any utterance not matching a reserved navigation command (prefixed or exact-match like `"next question"`) dictates directly into the answer box.
   - Displays a subtle live toast confirming what was recognized (`Recognized: Selected Option A · Undo`).

- **Cross-Browser & iOS Safari Mitigations**:
  1. **Feature Detection**: `const SR = window.SpeechRecognition || window.webkitSpeechRecognition`. If absent (e.g., Firefox Android), hide hands-free mic controls gracefully and show a one-line tooltip noting users can still use their OS keyboard microphone.
  2. **Synchronous User Gesture**: Always call `recognition.start()` synchronously inside the button's `click`/`pointerup` handler—never after an `await`.
  3. **Post-TTS Audio Session Bug (WebKit)**: Automatically cancel TTS before starting STT. If WebKit rejects `start()` immediately after TTS playback, wrap restart in an escalating backoff retry (`300ms` → `1000ms` → `2000ms`) and surface a clear tap-to-retry button if permissions or Siri/Dictation settings block capture.
  4. **Privacy Disclosure**: Explicitly note in the Speech Bar tooltip and About modal that browser-native `SpeechRecognition` may use the OS/browser's speech service (Apple/Google) depending on platform, whereas typed text never leaves the browser.

---

## 7. Real-Time Persistence & Offline-First PWA

### 7.1 Never-Lose-Work Storage Layer (`src/platform/storage.js`)

- **Write Strategy**:
  - Every state mutation (selection, keystroke in free-form/comment, flag, navigation) marks the session dirty and flushes to `localStorage` within **150ms** (debounced) AND synchronously on `visibilitychange` (hidden), `pagehide`, and `beforeunload`.
  - Key namespace:
    - `interview:prefs` — theme, speech settings, preferred layout (`step` vs `all`), log level.
    - `interview:index` — compact metadata array of all sessions (`sessionId`, `questionnaireId`, `questionnaireHash`, `title`, `mode`, `status`, `progress`, `updatedAt`).
    - `interview:session:<sessionId>` — full working state (answers, comments, timing, questionnaire copy if loaded via paste/URL).
- **IndexedDB Archival & Quota Protection**:
  - Completed sessions and large questionnaire snapshots (> 100 KB) are mirrored to IndexedDB (`cognotik-interview-db`).
  - If `localStorage.setItem` throws `QuotaExceededError`, the storage manager automatically evicts the oldest _completed_ sessions from `localStorage` (retaining them in IndexedDB) and retries without losing the active draft.
- **Cross-Tab Safety**:
  - Uses `BroadcastChannel('cognotik-interview-sync')` (with `window.addEventListener('storage', ...)` fallback) to detect concurrent edits to the same `sessionId` in another tab and offer a non-destructive reload/fork banner.
- **Draft Recovery**:
  - Re-opening the same `#q=...` URL or file checks `interview:index` by `questionnaireHash`. If an in-progress draft exists, it resumes automatically (with a subtle banner: _"Resumed draft from 2m ago · Start Fresh"_).

### 7.2 PWA Standards (`public/manifest.webmanifest` & `public/sw.js`)

- **Manifest**:
  - `name: "Cognotik Interview"`, `short_name: "Interview"`, `display: "standalone"`, `theme_color: "#0a0d14"`, `background_color: "#0a0d14"`.
  - Full icon set: `icon-192.png`, `icon-512.png`, `maskable-512.png` (80% safe zone).
  - `file_handlers` accepting `.interview.json` (`application/vnd.cognotik.interview+json`, `application/json`) and `.interview.md` (`text/markdown`), wired via `window.launchQueue.setConsumer(...)`.
  - `launch_handler: { "client_mode": "focus-existing" }`.
  - `share_target` accepting shared text/URLs so mobile users can share an agent's JSON/Markdown snippet directly into the PWA.
- **Service Worker (`sw.js`)**:
  - Precaches the app shell (`index.html`, styles, JS bundles, icons, built-in samples).
  - Build script (`scripts/build.mjs`) stamps a deterministic `CACHE_VERSION` hash and precache manifest automatically.
  - Cleans up old caches on `activate`; shows an unobtrusive _"Update ready — Reload"_ banner when a new SW enters `waiting` state (never force-reloading mid-answer).
  - Disabled / no-op when running inside `embed.html` or local dev server.

---

## 8. UX, Visual Identity, Comments & Mobile Ergonomics

### 8.1 Standard Cognotik Chrome & Theming

- **Topbar (`<header class="topbar">`)**:
  - Left: `favicon.svg` emblem + **Interview** title, subtle `Cognotik Tools ↗` back-link (`https://tools.cognotik.com`), **Load / Import** button, **Sessions** drawer button (with count badge).
  - Right: **Layout toggle** (Step / All), **Speech toggle**, **ThemeCAD 13-theme switcher**, **Docs `<details>` menu** (Getting Started, Format Spec, Agent Prompt Guide, Embedding, Shortcuts), **Install App** button (hidden until `beforeinstallprompt`), **About** button (`?`).
- **About Modal (`<dialog>`)**:
  - Logo, version/commit SHA, Apache-2.0 license, standard links (Portal, Companion Page, GitHub, Issues, Docs, Demo Series), clear Local-First Privacy statement (noting optional OS speech service), live **Log Level** selector, and **Copy Diagnostics** button.
- **ThemeCAD (`theme.themecad.js`)**:
  - Uses the canonical 15 OKLab tokens and 13 themes (7 dark, 6 light) verified with `themecad.mjs solve --strict`, respecting `prefers-color-scheme` and `[data-theme="..."]`.
- **Visual Identity (`logo.svg` & `favicon.svg`)**:
  - Crisp dialogue/checklist/waveform emblem with high contrast on `#0a0d14` and `#f6f8fa`, distilled to ≤ 7 primitives for `favicon.svg`.

### 8.2 Question Cards, Recommendations & Commenting Ergonomics

- **Option Cards**:
  - Full-width tappable cards (min-height `52px`) with clear radio (circle) vs. checkbox (rounded square) affordances and keyboard shortcut badges (`A`, `B`, `C`... or `1`, `2`, `3`...).
  - **Recommended Badge**: Subtle accent pill `★ Recommended` with optional expandable rationale line (`recommendedReason`). In `decision` mode, a **Blind Mode** toggle hides these pills until review.
  - **Pros / Cons**: Compact two-column green/amber chips when present in `decision` mode.
  - **"Other" Free-Form Option**: Selecting "Other" reveals an inline auto-focused input (with mic dictation button) right inside the option card.
- **Per-Option & Per-Question Comments**:
  - Each option card has a quiet trailing comment icon (`💬`, turning highlighted with a dot badge when a comment exists). Tapping it expands a compact inline note input attached specifically to that option (e.g., _"Why I'm rejecting Option A"_ or _"Caveat if we pick Option B"_).
  - Each question has an expandable **"Add question note / context"** footer (always one tap or `C` key away) with its own dictation button.
- **Mobile-First Bottom Action Bar**:
  - Fixed within thumb reach (`padding-bottom: env(safe-area-inset-bottom)`):
    - `[← Prev]` · `[🎙 Speak / 🔊 Read]` · `[Question 3 / 10 ▲]` (opens Question Map sheet) · `[Next → / Review]`
  - Uses `100dvh` so the action bar sits cleanly above mobile virtual keyboards without obscuring the active comment/free-form input.
- **Keyboard Shortcuts** (when focus is not inside a text input):
  - `1`–`9` / `A`–`I`: Toggle/select option
  - `→` or `Enter`: Next question
  - `←`: Previous question
  - `C`: Open/focus question comment
  - `R`: Read question aloud (TTS)
  - `M`: Toggle voice input (STT)
  - `F`: Flag question for review
  - `P`: Pause/resume timer
  - `?`: Open keyboard shortcuts overlay

---

## 9. Dual-Mode Embeddability (`src/component/` & `embed.html`)

Following `Tools/docs/standards.md` §5.2:

1. **Web Component (`<cognotik-interview>`)**:
   - Idempotent `defineInterviewElement()` helper.
   - Shadow DOM with CSS custom property pass-through (`--color-*` ThemeCAD tokens) so host themes synchronize seamlessly without style leakage.
   - Attributes: `src`, `theme`, `mode`, `navigation`, `readonly`.
   - Properties: `.questionnaire`, `.response`.
   - CustomEvents: `interview-ready`, `interview-change`, `interview-complete`, `interview-export`.
2. **Programmatic ES Module API**:
   - `import { mountInterview } from './cognotik-interview.mjs';`
   - `const handle = mountInterview(el, { questionnaire, initialResponse, theme, logLevel, onChange, onComplete });`
   - Handle methods: `{ update(opts), getResponse(), exportJson(opts), exportMarkdown(opts), setTheme(theme), destroy() }`.
   - Zero global pollution; multiple independent instances on one page isolate timers, speech handles, and storage namespaces (`storageKey` option, defaulting to in-memory in embed mode unless opted in).
3. **Chromeless Iframe (`embed.html`)**:
   - Strips topbar/marketing chrome for embedding in `Markdown2` or external docs.
   - Typed `postMessage` handshake (`interview:ready` → `interview:load` → `interview:change` / `interview:complete`), strict origin checking, no implicit network fetches.
4. **Live Embedding Demo (`examples/embed.html`)**:
   - Plain third-party HTML page mounting two independent instances side-by-side (e.g., a quick Decision widget + a Flower Poll), with host theme switching and live JSON/Markdown output preview.

---

## 10. Logging, Diagnostics & Security

### 10.1 Structured Logger (`src/core/logger.js`)

Modeled on `tools/git-untangle/gitscope/src/logger.ts`:

- Levels: `"silent" | "error" | "warn" | "info" | "debug"`.
- Priority: programmatic `{ logLevel }` → `?log=debug` / `?debug` → `localStorage['interview-log-level']` → default (`"info"` in PWA, `"warn"` in embed library).
- Scoped loggers: `createLogger('storage')`, `createLogger('speech')`, `createLogger('codec')`, `createLogger('timer')`, etc., prefixed `[interview:<scope>]`.
- Bounded ring buffer (250 entries) + `buildDiagnosticsReport()` wired to the About modal.
- **Privacy-First Redaction**: User free-form answers, comments, and dictated transcripts are **never** logged at `info`/`warn`/`error` levels and are automatically scrubbed/redacted from `buildDiagnosticsReport()`.

### 10.2 Security Guardrails

- **Untrusted Agent Input**: Questionnaires loaded from `#q=...` or pasted text are treated as untrusted data.
  - Strict JSON schema validation with size limits (max 500 questions, max 50 options/question, max 2 MB payload, max branching AST depth 8).
  - Safe Markdown renderer (`markdown-render.js`) allows only a strict subset (headings, bold/italic, inline code, fenced code blocks, lists, blockquotes, `https://` links with `rel="noopener noreferrer"`) and escapes all raw HTML—no `innerHTML` with unsanitized strings, no `javascript:` URLs, no inline event handlers.
  - Zero `eval`, `new Function`, or dynamic script loading.

---

## 11. Testing, Quality Gates, E2E Demos & Deployment

### 11.1 Automated Testing Strategy

| Layer                        | Runner & Tools                                                | Coverage & Targets                                                                                                                                                                                                             |
| :--------------------------- | :------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Core Unit Tests**          | Vitest (`@vitest/coverage-v8`)                                | **≥ 85% coverage** (lines/branches/functions/statements) on `src/core/`: schema validator, Markdown parser, branching evaluator, timer state machine, quiz/poll/decision scoring, JSON/MD/ADR exporters, voice command parser. |
| **Property / Fuzz Tests**    | `fast-check`                                                  | Round-trip invariants for `codec.js` (`deflate-raw` + Base64URL), schema validation resilience on arbitrary inputs, exporter determinism.                                                                                      |
| **Platform / Adapter Tests** | Vitest + fake timers / mocked `localStorage` & Web Speech API | Debounced + unload persistence, quota eviction, TTS sentence chunking, Safari STT retry backoff.                                                                                                                               |
| **Browser E2E & A11y**       | Playwright + `@axe-core/playwright`                           | All 5 modes end-to-end, mobile viewport (`390×844`), reload draft recovery, offline PWA boot, `examples/embed.html` multi-instance smoke test, zero console errors, zero critical axe violations.                              |

### 11.2 Quality Gate & CI/CD

- **`scripts/check.mjs`** (fail-at-end): Runs `format:check` (Prettier), `lint` (ESLint `--max-warnings=0`), `lint:css` (Stylelint), `lint:html` (HTMLHint), `lint:md` (markdownlint), `test:coverage`, `build`, and `theme:check` (`themecad.mjs inspect --strict`), writing `reports/check-summary.json` and GitHub Step Summary.
- **`.github/workflows/ci.yml`**: Triggers on `push` to `main` and `pull_request`, least-privilege `contents: read`, concurrency cancellation, runs full check + fast Playwright smoke (`DEMO_VIDEO=0`).

### 11.3 E2E Narrated Demo Series & Main Video

Aligned with [e2e-demo-standard.md](../../docs/e2e-demo-standard.md) using `@cognotik/e2e-demo-kit`:

- **Episode 1 — Technical Decision & ADR Export**: Loading an agent-generated architecture interview, toggling Blind Mode, adding per-option caveats, deviating from a recommendation, exporting ADR Markdown.
- **Episode 2 — Timed Knowledge Quiz & Review**: Answering timed questions, observing live timing/hesitation metrics, reviewing graded explanations and scorecard.
- **Episode 3 — Voice-Driven Interview Prep**: Demonstrating TTS read-aloud, spoken dictation & voice commands, and rubric self-assessment.
- **Episode 4 — Entertainment Poll & Shareable Link**: Completing "What Type of Flower Are You?", viewing the archetype result card, and minting a `#q=` shareable URL.
- **Main Showcase Video**: HyperFrames composition (`demo/main-video/`) rendering `demo/demo.mp4` (1920×1080 @ 30fps).

### 11.4 Portal Integration & Deployment

- **`entry.json`**: `id: "interview"`, `title: "Cognotik Interview"`, `href: "https://interview.cognotik.com/"`, `readme: "COGNOTIK.md"`, `thumbnail: "logo.svg"`, `icon: "IV"`, `tags: ["interview", "questionnaire", "quiz", "speech", "decisions", "agent", "pwa"]`, `license: "Apache-2.0"`.
- **`terraform/`**: Static S3 bucket + CloudFront distribution + ACM cert + Route53 record for `interview.cognotik.com`, storing remote state in `cognotik-terraform-state` (`interview.cognotik.com/terraform.tfstate`).
- **`deploy.sh`**: Builds production bundle, syncs to S3 with immutable cache headers for hashed assets and `no-cache` for `index.html`/`sw.js`, invalidates CloudFront, and registers in root `Tools/deploy-all.sh`.

---

## 12. Phased Implementation Roadmap

### Phase 1 — Core Engine, Schema & Persistence Foundation

- Scaffold repository (`package.json`, linters, `scripts/check.mjs`, `theme.themecad.js`, `logo.svg`, favicons).
- Implement `src/core/`: `schema.js`, `md-parser.js`, `codec.js`, `hash.js`, `branching.js`, `timer.js`, `scoring.js`, `session.js`, `exporters.js`, `voice-commands.js`, `logger.js`.
- Implement `src/platform/storage.js` (`localStorage` + IndexedDB + cross-tab sync).
- Write all 5 curated sample questionnaires (`src/samples/`).
- Achieve ≥ 85% unit + `fast-check` property test coverage on `src/core/`.

### Phase 2 — Mobile-First Interactive UI, Comments & Exporters

- Build `index.html`, `styles/`, standard Cognotik topbar, and About `<dialog>` modal.
- Implement Step-by-Step and Overview views (`question-view.js`), radio/checkbox/exclusive/other/freeform controls, Recommended badges + Blind Mode, inline per-option & per-question comments (`comment-widget.js`), and live timer (`timer-widget.js`).
- Build Loader/Import modal (Paste JSON/MD, Drop file, Samples, `#q=` Link generator) and Session History drawer.
- Build mode-specific Results views (`results-view.js`) with one-click Copy/Download JSON, Markdown, and ADR export.

### Phase 3 — Bidirectional Text & Speech Engine

- Implement `speech-tts.js` (sentence chunking, `cancel()`-before-`speak()`, async voice loading, highlight sync) and `speech-stt.js` (field dictation, hands-free command mode, synchronous gesture start, Safari audio-session retry).
- Wire `speech-bar.js` and inline dictation buttons on free-form and comment fields.
- Verify mobile ergonomics and graceful degradation across Chrome, Safari/WebKit, and Firefox.

### Phase 4 — PWA, Embeddable Library & Documentation

- Wire `public/manifest.webmanifest` (`file_handlers`, `share_target`) and build-versioned `public/sw.js` with update toast and offline indicator.
- Build `<cognotik-interview>` Web Component, `mountInterview()` API, chromeless `embed.html`, and live `examples/embed.html` demo.
- Author complete documentation: `README.md`, `COGNOTIK.md`, `docs/model.md`, `docs/format.md`, `docs/embedding.md`, `docs/architecture.md`, `docs/onboarding.md` (with copy-pasteable Agent Authoring Prompt & URL-encoding recipe).

### Phase 5 — Verification, Narrated Demos & Production Deployment

- Add Playwright functional + accessibility (`axe-core`) + offline PWA + embed smoke tests.
- Author `@cognotik/e2e-demo-kit` 4-episode narrated demo series and HyperFrames `demo/main-video/`.
- Configure `terraform/`, `deploy.sh`, `.github/workflows/ci.yml`, `entry.json`, and integrate into root `Tools/` (`deploy-all.sh`, `manifest:build`, `build:seo:prod`).

---

## 13. Key Risks & Mitigations

| Risk                                                                                      | Impact                                                     | Mitigation                                                                                                                                                                                                         |
| :---------------------------------------------------------------------------------------- | :--------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **iOS Safari Web Speech API quirks** (post-TTS STT failure, 15s TTS cutoff, silent queue) | Broken voice experience on iPhones                         | Chunk TTS into ≤ 140-char sentences; always `cancel()` before `speak()`; bind `recognition.start()` synchronously to tap handlers; escalating retry wrapper after TTS; graceful fallback to OS keyboard dictation. |
| **URL hash length limits** on large agent-generated interviews                            | Truncated `#q=` links in chat apps or browsers             | Use `deflate-raw` + Base64URL; warn above 8,000 chars and offer `.interview.json`/`.interview.md` file or clipboard paste as first-class alternatives.                                                             |
| **`localStorage` 5 MB quota** with many saved sessions                                    | Silent write failures or lost work                         | Mirror completed/large sessions to IndexedDB; catch `QuotaExceededError` and evict oldest completed sessions from `localStorage` automatically.                                                                    |
| **XSS via agent-supplied prompts or options**                                             | Script execution on `interview.cognotik.com` or host pages | Strict schema validation, zero `eval`, sanitized Markdown renderer with raw HTML escaping and `https://`-only links; Shadow DOM isolation in embed mode.                                                           |
| **Timer inflation when user switches tabs or locks phone**                                | Skewed quiz/prep timing telemetry                          | Use monotonic `performance.now()` deltas paused automatically on `document.visibilitychange` (`hidden`) and `window.blur`, tracking `activeDurationMs` separately from wall-clock elapsed time.                    |
