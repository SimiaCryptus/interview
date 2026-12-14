# Agent Onboarding & Authoring Guide

This guide is designed for **AI agents** generating questionnaires for humans to complete in **Cognotik Interview** (`https://interview.cognotik.com/`).

## Documentation Map

- **[Question & Response Schema (`format.md`)](./format.md)** — Complete v1.0 JSON schema, `.interview.md` shorthand, option flags (`recommended`, `exclusive`, `allowOther`, `pros`/`cons`, `weights`), `showIf` branching AST, and security limits.
- **[Node.js CLI Runner (`cli.md`)](./cli.md)** — Downloadable single-file CLI (`cognotik-interview.mjs`) that launches a temporary local server, waits for the human's answers, writes to file and/or `stdout`, and exits.
- **[Domain Model & Timing (`model.md`)](./model.md)** — Session state machine, monotonic timing semantics, and deterministic quiz/poll/decision scoring rules.
- **[Embedding Guide (`embedding.md`)](./embedding.md)** — `<cognotik-interview>` Web Component, `mountInterview()` API, and chromeless `embed.html` iframe `postMessage` protocol.
- **[Architecture Overview (`architecture.md`)](./architecture.md)** — Zero-DOM core engine, platform adapters, and build outputs.

---

## 1. Recommended Agent Workflow: Local Node.js CLI

When running with local shell access (Node.js `>= 22`), use the standalone, zero-dependency CLI script so the human never has to copy-paste responses manually:

```bash
# Download once (self-contained single file; works offline afterward)
curl -fsSL https://interview.cognotik.com/cognotik-interview.mjs -o cognotik-interview.mjs

# Launch a temporary localhost server, open the browser, and block until submitted:
node cognotik-interview.mjs questions.interview.json -o response.json --stdout
```

- Pass `-` instead of a filename to stream questions over `stdin`.
- Pass `-f md` or `-f adr` for Markdown / Architecture Decision Record output, or `-f compact` for token-efficient JSON.
- All status messages and the `http://127.0.0.1:<port>/` URL are printed to **`stderr`**; **`stdout`** contains only the completed response.
- See [Node.js CLI Runner (`cli.md`)](./cli.md) for all flags (`--no-open`, `--timeout`, `--fresh`, `--port`, exit codes).

---

## 2. Web / Chat Workflow: Clickable `#q=` Link

When you cannot run a local server (e.g., web chat or remote async handoff), mint a self-contained compressed URL hash link (`deflate-raw` + Base64URL):

```js
import { deflateRawSync } from 'node:zlib';

function makeInterviewUrl(questionnaire, base = 'https://interview.cognotik.com/') {
  const compressed = deflateRawSync(Buffer.from(JSON.stringify(questionnaire), 'utf8'));
  const b64url = compressed
    .toString('base64')
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
  return `${base}#q=${b64url}`;
}
```

Ask the human to open the link, complete the interview, and click **Copy for Agent** (Markdown or JSON) on the completion screen.

---

## 3. Authoring Questions Quickly

Choose the `mode` that matches your goal (full schema in [format.md](./format.md)):

- **`intake`** — Gather requirements, preferences, or context (supports conditional `showIf` follow-ups).
- **`decision`** — Walk through technical trade-offs (mark preferred choices with `"recommended": true`, `"recommendedReason"`, `"pros"`, and `"cons"`; supports Blind Mode and ADR Markdown export).
- **`quiz`** — Test or rehearse knowledge with `answerKey.correctOptionIds`, `points`, `explanation`, and optional `timeLimitSec`.
- **`prep`** — Run a mock interview with `type: "guided"` freeform questions (expected `requirements[]`, `tips[]`, `strategies[]`, no multiple choices), `suggestedTimeSec`, optional `answerKey.rubric[]`, and voice dictation/read-aloud.
- **`poll`** — Entertainment/personality poll with `outcomes[]` and per-option `weights`.

---

## 4. Consuming the Human's Response

Every exported response (whether returned via CLI `stdout`/`--out` or copied from the web app) is self-contained:

- Original question prompts & selected option labels (no external lookup required even after context compaction)
- Per-question comments (`questionComment`) and per-option caveats (`optionComments`)
- Monotonic active response timing (`activeDurationMs`, `timeToFirstInputMs`, `answerChangeCount`, `timedOut`)
- Computed quiz score, poll outcome, or decision `deviations` from your recommendations
