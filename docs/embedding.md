# Cognotik Interview — Embedding Guide

Cognotik Interview ships three host integration modes with zero external runtime dependencies and full multi-instance isolation.

## 1. Web Component (`<cognotik-interview>`)

```html
<script type="module" src="./src/component/cognotik-interview.js"></script>
<cognotik-interview id="widget" theme="dark" styles-base="./styles"></cognotik-interview>
<script type="module">
  const el = document.getElementById('widget');
  el.questionnaire = myQuestionnaire;
  el.addEventListener('interview-complete', (ev) => {
    console.log(ev.detail.response);
  });
</script>
```

### Attributes & Events

| Attribute / Event    | Type         | Description                                                                   |
| :------------------- | :----------- | :---------------------------------------------------------------------------- |
| `theme`              | attribute    | ThemeCAD theme name (`dark`, `light`, `nordic`, `emerald`, `solarized`, etc.) |
| `readonly`           | boolean attr | Locks inputs for review-only rendering                                        |
| `styles-base`        | attribute    | Relative path to `styles/` directory (default `../styles`)                    |
| `interview-ready`    | CustomEvent  | Fired after Shadow DOM mounts                                                 |
| `interview-change`   | CustomEvent  | Fired on every answer/comment change (`detail: { session, questionnaire }`)   |
| `interview-complete` | CustomEvent  | Fired on submission (`detail: { json, response, session, questionnaire }`)    |

## 2. Programmatic ES Module API

```js
import { mountInterview } from './src/component/cognotik-interview.js';

const handle = mountInterview(document.getElementById('container'), {
  questionnaire,
  theme: 'nordic',
  logLevel: 'warn',
  onChange: (session) => console.log('draft', session),
  onComplete: (json) => console.log('completed', json),
});

// Export or clean up anytime:
const md = handle.exportMarkdown({ adr: true });
handle.destroy();
```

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
