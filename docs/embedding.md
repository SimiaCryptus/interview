# Cognotik Interview — Embedding Guide

Cognotik Interview ships as a self-contained, zero-dependency browser library with full multi-instance isolation and Shadow DOM styling, plus a chromeless iframe option.

## 1. Single-File Bundled JS Library (Recommended)

`npm run build` emits two self-contained bundles with all styles embedded inline (no `styles-base` attribute or extra CSS links required):

- **`dist/cognotik-interview.esm.js`** — ES module (`https://interview.cognotik.com/cognotik-interview.esm.js`)
- **`dist/cognotik-interview.iife.js`** — Classic `<script>` bundle exposing `window.CognotikInterview` (works offline and on `file://` URLs with no local server)

### Declarative Web Component (`<cognotik-interview>`)

Embed a quiz or questionnaire directly in HTML with an inline `<script type="application/json">` (or `type="text/markdown"`) payload, or load one via `src="..."`:

```html
<script type="module" src="https://interview.cognotik.com/cognotik-interview.esm.js"></script>

<cognotik-interview id="quiz" theme="dark">
  <script type="application/json">
    {
      "schemaVersion": "1.0",
      "title": "Quick Check",
      "mode": "quiz",
      "questions": [
        {
          "id": "q1",
          "type": "single",
          "prompt": "Which protocol does HTTPS run over?",
          "required": true,
          "options": [
            { "id": "tls", "label": "TLS" },
            { "id": "ftp", "label": "FTP" }
          ],
          "answerKey": { "correctOptionIds": ["tls"], "points": 1 }
        }
      ]
    }
  </script>
</cognotik-interview>
```

Or assign `.questionnaire` programmatically:

```html
<script type="module" src="https://interview.cognotik.com/cognotik-interview.esm.js"></script>
<cognotik-interview id="widget" theme="dark"></cognotik-interview>
<script type="module">
  const el = document.getElementById('widget');
  el.questionnaire = myQuestionnaire;
  el.addEventListener('interview-complete', (ev) => {
    console.log(ev.detail.response);
  });
</script>
```

### Attributes & Events

| Attribute / Event    | Type         | Description                                                                                    |
| :------------------- | :----------- | :--------------------------------------------------------------------------------------------- |
| `theme`              | attribute    | ThemeCAD theme name (`dark`, `light`, `nordic`, `emerald`, `solarized`, etc.)                  |
| `readonly`           | boolean attr | Locks inputs for review-only rendering                                                         |
| `src`                | attribute    | URL of a `.interview.json` or `.interview.md` file to fetch and load                           |
| `styles-base`        | attribute    | Optional path to `styles/` directory (only needed in unbundled dev mode or to override styles) |
| `interview-ready`    | CustomEvent  | Fired after Shadow DOM mounts                                                                  |
| `interview-change`   | CustomEvent  | Fired on every answer/comment change (`detail: { session, questionnaire }`)                    |
| `interview-complete` | CustomEvent  | Fired on submission (`detail: { json, response, session, questionnaire }`)                     |

## 2. Programmatic ES Module / Global API

```js
import { mountInterview } from 'https://interview.cognotik.com/cognotik-interview.esm.js';

const handle = mountInterview(document.getElementById('container'), {
  questionnaire,
  theme: 'nordic',
  shadow: true, // optional Shadow DOM style isolation
  logLevel: 'warn',
  onChange: (session) => console.log('draft', session),
  onComplete: (json) => console.log('completed', json),
});

// Export or clean up anytime:
const md = handle.exportMarkdown({ adr: true });
handle.destroy();
```

With the IIFE bundle (`<script src="cognotik-interview.iife.js"></script>`), call `window.CognotikInterview.mountInterview(...)` or use `<cognotik-interview>` directly.

## 3. Chromeless Iframe (`embed.html`)

```html
<iframe
  id="iv-frame"
  src="https://interview.cognotik.com/embed.html?theme=dark"
  sandbox="allow-scripts allow-same-origin"
  style="width:100%; height:640px; border:0;"
></iframe>
```

### `postMessage` Protocol

- **Iframe → Host**: `{ type: 'interview:ready' }`, `{ type: 'interview:change', session }`, `{ type: 'interview:complete', json, response, session }`
- **Host → Iframe**: `{ type: 'interview:load', questionnaire, session? }`, `{ type: 'interview:theme', theme }`

## 4. Live Demo

Open [examples/embed.html](../examples/embed.html) to see two isolated `<cognotik-interview>` instances running side-by-side on a plain HTML host page with live theme switching.
