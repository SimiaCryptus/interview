# Contributing to Cognotik Interview

## Prerequisites

- Node.js `>= 22.0.0`

## Local Workflow

```bash
npm run dev           # Serve locally
npm test              # Run unit tests
npm run test:coverage # Run unit tests with V8 coverage thresholds
npm run check         # Run full quality gate (format, lint, css, html, md, test, build, theme)
```

## Conventions

- Keep `src/core/` 100% DOM-free and pure ES6 so it runs identically in browsers and Node.js.
- Never use `eval`, `new Function`, or unsanitized `innerHTML`.
- Use the structured logger (`src/core/logger.js`) instead of raw `console.*`.
- Run `npm run check` before opening a pull request.
