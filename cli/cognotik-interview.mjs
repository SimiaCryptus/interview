#!/usr/bin/env node
/**
 * Cognotik Interview CLI — Standalone, zero-dependency Node.js (>= 22) runner.
 *
 * Launches a temporary local HTTP server to conduct an interactive interview
 * in the user's browser, then writes the completed response to a file and/or
 * stdout and terminates cleanly.
 *
 * Usage:
 *   node cognotik-interview.mjs <questions.json|questions.md|-> [options]
 */
import { spawn } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const VERSION = '1.0.0';
// Replaced at build time by scripts/build.mjs with a single-file self-contained HTML bundle.
const EMBEDDED_APP_HTML = '__EMBEDDED_APP_HTML__';

const HELP_TEXT = `Cognotik Interview CLI v${VERSION}

Conduct an interactive browser interview from an agent-generated question file,
then output the human's completed response to a file and/or stdout and exit.

Usage:
  node cognotik-interview.mjs <file|-> [options]

Arguments:
  <file>                 Path to .interview.json or .interview.md (use "-" for stdin)

Options:
  -o, --out <path>       Write the completed response to <path>
  -f, --format <fmt>     Output format: json | compact | md | adr
                         (default: inferred from --out extension, or "json")
      --stdout           Print response to stdout (default: on if --out is omitted)
      --no-stdout        Suppress stdout output
  -p, --port <number>    Localhost port to bind (default: 0 = random free port)
      --no-open          Do not auto-open the browser; print URL to stderr
      --fresh            Ignore any previous browser draft and start fresh
      --timeout <sec>    Abort with exit code 124 if not completed within <sec> seconds
  -q, --quiet            Suppress non-error status messages on stderr
  -v, --version          Print version and exit
  -h, --help             Show this help message

Exit Codes:
  0    Interview completed and response written
  1    Invalid arguments, missing input, or runtime error
  124  Timed out waiting for completion
  130  Interrupted (SIGINT / SIGTERM)

Examples:
  node cognotik-interview.mjs questions.json
  node cognotik-interview.mjs questions.md -o response.md --stdout
  cat questions.json | node cognotik-interview.mjs - -f adr -o decision-adr.md
`;

const { values: opts, positionals } = parseArgs({
  allowPositionals: true,
  options: {
    out: { type: 'string', short: 'o' },
    format: { type: 'string', short: 'f' },
    stdout: { type: 'boolean' },
    'no-stdout': { type: 'boolean', default: false },
    port: { type: 'string', short: 'p', default: '0' },
    'no-open': { type: 'boolean', default: false },
    fresh: { type: 'boolean', default: false },
    timeout: { type: 'string' },
    quiet: { type: 'boolean', short: 'q', default: false },
    version: { type: 'boolean', short: 'v', default: false },
    help: { type: 'boolean', short: 'h', default: false },
  },
});

if (opts.help) {
  process.stdout.write(HELP_TEXT);
  process.exit(0);
}

if (opts.version) {
  process.stdout.write(`${VERSION}\n`);
  process.exit(0);
}

const log = (msg) => {
  if (!opts.quiet) process.stderr.write(`[cognotik-interview] ${msg}\n`);
};

const fail = (msg, code = 1) => {
  process.stderr.write(`[cognotik-interview] ERROR: ${msg}\n`);
  process.exit(code);
};

async function readStdin() {
  const chunks = [];
  for await (const chunk of process.stdin) {
    chunks.push(typeof chunk === 'string' ? Buffer.from(chunk) : chunk);
  }
  return Buffer.concat(chunks).toString('utf8');
}

const inputArg = positionals[0];
if (!inputArg) {
  fail('Missing question file argument. Pass a path or "-" for stdin (use --help for usage).');
}

let rawQuestionText = '';
try {
  rawQuestionText =
    inputArg === '-' ? await readStdin() : readFileSync(path.resolve(inputArg), 'utf8');
} catch (err) {
  fail(`Could not read input "${inputArg}": ${err instanceof Error ? err.message : String(err)}`);
}

if (!rawQuestionText.trim()) {
  fail('Input questionnaire is empty.');
}

const inferredFormat = opts.out?.toLowerCase().endsWith('.md') ? 'md' : 'json';
const format = (opts.format || inferredFormat).toLowerCase();
if (!['json', 'compact', 'md', 'adr'].includes(format)) {
  fail(`Invalid --format "${format}". Expected one of: json, compact, md, adr.`);
}

const writeStdout = opts['no-stdout'] ? false : opts.stdout !== undefined ? opts.stdout : !opts.out;
const port = Number(opts.port);
if (!Number.isInteger(port) || port < 0 || port > 65535) {
  fail(`Invalid --port "${opts.port}".`);
}

const timeoutSec = opts.timeout ? Number(opts.timeout) : 0;
if (opts.timeout && (!Number.isFinite(timeoutSec) || timeoutSec <= 0)) {
  fail(`Invalid --timeout "${opts.timeout}".`);
}

const cliConfigScript = `<script>window.__INTERVIEW_CLI__ = ${JSON.stringify({
  questionnaireUrl: '/api/questionnaire',
  submitUrl: '/api/submit',
  format,
  fresh: Boolean(opts.fresh),
})};</script>`;

function hasEmbeddedBundle() {
  return !EMBEDDED_APP_HTML.startsWith('__EMBEDDED_APP_') && EMBEDDED_APP_HTML.includes('<html');
}

const scriptDir = path.dirname(fileURLToPath(import.meta.url));
const fallbackDistDir = path.resolve(scriptDir, '..', 'dist');

const MIME_MAP = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
};

function openBrowser(url) {
  const cmd =
    process.platform === 'darwin'
      ? ['open', [url]]
      : process.platform === 'win32'
        ? ['cmd', ['/c', 'start', '', url]]
        : ['xdg-open', [url]];
  try {
    const child = spawn(/** @type {string} */ (cmd[0]), /** @type {string[]} */ (cmd[1]), {
      detached: true,
      stdio: 'ignore',
    });
    child.unref();
  } catch {
    // Non-fatal: URL is always printed on stderr
  }
}

function selectOutput(body) {
  if (format === 'compact')
    return body.compactJson || JSON.stringify(body.response, null, 2) + '\n';
  if (format === 'md') return body.markdown || '';
  if (format === 'adr') return body.adrMarkdown || body.markdown || '';
  return body.json || JSON.stringify(body.response, null, 2) + '\n';
}

let completed = false;
/** @type {ReturnType<typeof setTimeout> | null} */
let timeoutHandle = null;

const server = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');

  if (req.method === 'GET' && url.pathname === '/api/questionnaire') {
    res.writeHead(200, {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(rawQuestionText);
    return;
  }

  if (req.method === 'POST' && url.pathname === '/api/submit') {
    const chunks = [];
    let bytes = 0;
    req.on('data', (chunk) => {
      bytes += chunk.length;
      if (bytes <= 10 * 1024 * 1024) chunks.push(chunk);
    });
    req.on('end', () => {
      try {
        const body = JSON.parse(Buffer.concat(chunks).toString('utf8'));
        const output = selectOutput(body);
        if (opts.out) {
          writeFileSync(path.resolve(opts.out), output, 'utf8');
          log(`Saved ${format} response to ${path.resolve(opts.out)}`);
        }
        if (writeStdout) {
          process.stdout.write(output);
        }
        res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: true }));
        completed = true;
        if (timeoutHandle) clearTimeout(timeoutHandle);
        setTimeout(() => {
          server.close(() => process.exit(0));
        }, 80);
      } catch (err) {
        res.writeHead(400, { 'Content-Type': 'application/json; charset=utf-8' });
        res.end(JSON.stringify({ ok: false, error: String(err) }));
      }
    });
    return;
  }

  if (req.method === 'GET' && (url.pathname === '/' || url.pathname === '/index.html')) {
    let html = '';
    if (hasEmbeddedBundle()) {
      html = EMBEDDED_APP_HTML;
    } else if (existsSync(path.join(fallbackDistDir, 'index.html'))) {
      html = readFileSync(path.join(fallbackDistDir, 'index.html'), 'utf8');
    } else {
      res.writeHead(500, { 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Cognotik Interview app bundle not found. Run npm run build first.');
      return;
    }
    const injected = html.replace('</head>', `${cliConfigScript}\n</head>`);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' });
    res.end(injected);
    return;
  }

  // Fallback static file serving when running from repo checkout without embedded bundle
  if (req.method === 'GET' && !hasEmbeddedBundle() && existsSync(fallbackDistDir)) {
    const rel = url.pathname.replace(/^\/+/, '');
    const resolved = path.resolve(fallbackDistDir, rel);
    if (resolved.startsWith(fallbackDistDir) && existsSync(resolved)) {
      const ext = path.extname(resolved).toLowerCase();
      res.writeHead(200, { 'Content-Type': MIME_MAP[ext] || 'application/octet-stream' });
      res.end(readFileSync(resolved));
      return;
    }
  }

  res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

const shutdown = () => {
  if (completed) return;
  log('Interrupted before interview completion.');
  server.close(() => process.exit(130));
  setTimeout(() => process.exit(130), 200).unref();
};

process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);

server.listen(port, '127.0.0.1', () => {
  const addr = server.address();
  const actualPort = typeof addr === 'object' && addr ? addr.port : port;
  const appUrl = `http://127.0.0.1:${actualPort}/`;
  log(`Interview server listening at ${appUrl}`);
  log('Waiting for response submission (Ctrl+C to cancel)...');
  if (!opts['no-open']) {
    openBrowser(appUrl);
  }
  if (timeoutSec > 0) {
    timeoutHandle = setTimeout(() => {
      if (!completed) {
        server.close(() => fail(`Timed out after ${timeoutSec}s waiting for response.`, 124));
      }
    }, timeoutSec * 1000);
  }
});
