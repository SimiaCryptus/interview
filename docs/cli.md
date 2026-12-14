# Cognotik Interview — Node.js CLI Runner

**Cognotik Interview** ships as a **single-file, zero-dependency Node.js (`>= 22`) CLI script** (`cognotik-interview.mjs`) that embeds the complete interactive web app.

An AI agent or developer can invoke it with a question file (`.interview.json` or `.interview.md`), conduct the interview in the user's browser over a temporary `127.0.0.1` server, and receive the completed response directly on **`stdout`** and/or in an output file before the server terminates automatically.

## 1. Download & Install

Download the self-contained script directly from the hosted site (no `npm install` required):

```bash
curl -fsSL https://interview.cognotik.com/cognotik-interview.mjs -o cognotik-interview.mjs
chmod +x cognotik-interview.mjs
```

Or run directly from a repository checkout after `npm run build`:

```bash
node dist/cognotik-interview.mjs questions.json
```

## 2. Usage & Flags

```text
node cognotik-interview.mjs <file|-> [options]
```

| Flag                           | Default           | Description                                                                                    |
| :----------------------------- | :---------------- | :--------------------------------------------------------------------------------------------- |
| `<file>`                       | required          | Path to `.interview.json` or `.interview.md`, or `-` to read from `stdin`                      |
| `-o, --out <path>`             | —                 | Write the completed response to `<path>`                                                       |
| `-f, --format <fmt>`           | inferred / `json` | Output format: `json`, `compact`, `md`, or `adr` (inferred as `md` if `--out` ends with `.md`) |
| `--stdout` / `--no-stdout`     | on if no `--out`  | Control printing the response to `stdout` (pass `--stdout` alongside `-o` to write both)       |
| `-p, --port <number>`          | `0`               | Localhost port to bind (`0` selects an ephemeral free port)                                    |
| `--no-open`                    | `false`           | Do not auto-launch the browser; print the URL to `stderr`                                      |
| `--fresh`                      | `false`           | Ignore any previously saved browser draft for this questionnaire                               |
| `--timeout <sec>`              | none              | Exit with code `124` if the human does not submit within `<sec>` seconds                       |
| `-q, --quiet`                  | `false`           | Suppress non-error status messages on `stderr`                                                 |
| `-h, --help` / `-v, --version` | —                 | Print help or version and exit                                                                 |

## 3. Stdin / Stdout & Exit Code Contract

- **`stderr`**: All status logs, the local `http://127.0.0.1:<port>/` URL, and errors are written exclusively to `stderr`.
- **`stdout`**: Reserved strictly for the completed response payload (`json`, `compact`, `md`, or `adr`) so agents can capture it directly via pipes or command substitution.
- **Exit Codes**:
  - `0` — Interview completed and response written
  - `1` — Invalid arguments, unreadable input, or runtime error
  - `124` — Timed out waiting for submission (`--timeout`)
  - `130` — Interrupted (`SIGINT` / `SIGTERM`)

## 4. Examples

```bash
# 1. Run an interview and capture structured JSON on stdout
node cognotik-interview.mjs questions.json > response.json

# 2. Save an ADR Markdown file AND echo it to stdout for the calling agent
node cognotik-interview.mjs decision.interview.json -f adr -o docs/adr-001.md --stdout

# 3. Pipe a Markdown questionnaire directly from stdin
cat intake.interview.md | node cognotik-interview.mjs - -f md -o intake-response.md

# 4. Headless / remote-friendly mode (print URL without auto-opening browser)
node cognotik-interview.mjs quiz.json --no-open -p 4321 -o quiz-result.json
```

## Related Documentation

- [Agent Onboarding & Authoring Guide](./onboarding.md)
- [Question & Response Schema Specification](./format.md)
- [Domain Model, Timing & Scoring Semantics](./model.md)
- [Embedding Guide](./embedding.md)
