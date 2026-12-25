#!/usr/bin/env node
/**
 * Production static build script for Cognotik Interview.
 * - Assembles clean static bundle in dist/ (including docs.html & raw docs/*.md)
 * - Bundles single-file, zero-dependency downloadable Node.js CLI at dist/cognotik-interview.mjs
 * - Stamps deterministic CACHE_VERSION and PRECACHE_URLS into dist/sw.js
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync,
} from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const dist = path.join(root, 'dist');

rmSync(dist, { recursive: true, force: true });
mkdirSync(dist, { recursive: true });

const copyTargets = [
  'index.html',
  'docs.html',
  'embed.html',
  'logo.svg',
  'src',
  'styles',
  'public',
  'examples',
  'docs',
];

for (const target of copyTargets) {
  const from = path.join(root, target);
  if (existsSync(from)) {
    cpSync(from, path.join(dist, target), { recursive: true });
  }
}

// Mirror root favicon/manifest/robots/llms/agents/sw files so both `./sw.js`, `./robots.txt`, `./agents.txt`, and `./public/*` work
for (const pubFile of [
  'favicon.ico',
  'favicon.svg',
  'favicon-32.png',
  'apple-touch-icon.png',
  'manifest.webmanifest',
  'robots.txt',
  'llms.txt',
  'agents.txt',
]) {
  const srcPath = path.join(root, 'public', pubFile);
  if (existsSync(srcPath)) {
    cpSync(srcPath, path.join(dist, pubFile));
  }
}

// Generate static HTML entry redirects for docs/<slug>.html -> ../docs.html?doc=<slug>
const docsDir = path.join(dist, 'docs');
if (existsSync(docsDir)) {
  for (const name of readdirSync(docsDir)) {
    if (!name.endsWith('.md')) continue;
    const slug = name.slice(0, -3);
    const htmlRedirect = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta http-equiv="refresh" content="0; url=../docs.html?doc=${slug}" />
    <title>${slug} — Cognotik Interview Docs</title>
  </head>
  <body>
    <p>Redirecting to <a href="../docs.html?doc=${slug}">Cognotik Interview Docs (${slug})</a>…</p>
  </body>
</html>
`;
    writeFileSync(path.join(docsDir, `${slug}.html`), htmlRedirect, 'utf8');
  }
}

// Build single-file, zero-dependency downloadable CLI (dist/cognotik-interview.mjs)
function findEsbuild() {
  const candidates = [
    path.join(root, 'node_modules', '.bin', 'esbuild'),
    path.resolve(root, '../../node_modules/.bin/esbuild'),
  ];
  return candidates.find((p) => existsSync(p)) ?? null;
}

function buildStandaloneCli() {
  const cliTemplatePath = path.join(root, 'cli', 'cognotik-interview.mjs');
  if (!existsSync(cliTemplatePath)) return;
  const cliTemplate = readFileSync(cliTemplatePath, 'utf8');
  const esbuildBin = findEsbuild();

  let embeddedHtml = '';
  if (esbuildBin) {
    const bundledJs = execFileSync(
      esbuildBin,
      [
        path.join(root, 'src', 'main.js'),
        '--bundle',
        '--format=esm',
        '--minify',
        '--target=es2022',
      ],
      { encoding: 'utf8', maxBuffer: 10 * 1024 * 1024 }
    );
    const css = ['themes.css', 'main.css', 'interview.css']
      .map((f) => readFileSync(path.join(root, 'styles', f), 'utf8'))
      .join('\n');
    const faviconDataUri = `data:image/svg+xml;base64,${readFileSync(path.join(root, 'public', 'favicon.svg')).toString('base64')}`;
    const logoDataUri = `data:image/svg+xml;base64,${readFileSync(path.join(root, 'logo.svg')).toString('base64')}`;

    const rawIndex = readFileSync(path.join(root, 'index.html'), 'utf8');
    embeddedHtml = rawIndex
      .replace(/<link rel="stylesheet" href="\.\/styles\/themes\.css" \/>\s*/g, '')
      .replace(/<link rel="stylesheet" href="\.\/styles\/main\.css" \/>\s*/g, '')
      .replace(
        /<link rel="stylesheet" href="\.\/styles\/interview\.css" \/>/,
        () => `<style>\n${css}\n</style>`
      )
      .replace(/<link rel="manifest" href="\.\/public\/manifest\.webmanifest" \/>\s*/g, '')
      .replaceAll('./public/favicon.svg', faviconDataUri)
      .replaceAll('./logo.svg', logoDataUri)
      .replace(
        '<script type="module" src="./src/main.js"></script>',
        () =>
          `<script type="module">\n${bundledJs.replace(/<\/script>/gi, '<\\/script>')}\n</script>`
      );
  }

  const outCli = embeddedHtml
    ? cliTemplate.replace("'__EMBEDDED_APP_HTML__'", () => JSON.stringify(embeddedHtml))
    : cliTemplate;

  const outPath = path.join(dist, 'cognotik-interview.mjs');
  writeFileSync(outPath, outCli, 'utf8');
  chmodSync(outPath, 0o755);
  console.log(
    `Built standalone CLI dist/cognotik-interview.mjs (${Math.round(Buffer.byteLength(outCli) / 1024)} KB, embedded=${Boolean(embeddedHtml)})`
  );
}

function buildEmbedLibraries() {
  const esbuildBin = findEsbuild();
  if (!esbuildBin) return;

  const entryPath = path.join(root, 'src', 'component', 'cognotik-interview.js');
  if (!existsSync(entryPath)) return;

  const css = ['themes.css', 'main.css', 'interview.css']
    .map((f) => readFileSync(path.join(root, 'styles', f), 'utf8'))
    .join('\n');

  const targets = [
    {
      file: 'cognotik-interview.esm.js',
      args: [entryPath, '--bundle', '--format=esm', '--minify', '--target=es2022'],
    },
    {
      file: 'cognotik-interview.iife.js',
      args: [
        entryPath,
        '--bundle',
        '--format=iife',
        '--global-name=CognotikInterview',
        '--minify',
        '--target=es2022',
      ],
    },
  ];

  for (const target of targets) {
    const rawBundle = execFileSync(esbuildBin, target.args, {
      encoding: 'utf8',
      maxBuffer: 10 * 1024 * 1024,
    });
    const outBundle = rawBundle.replace(/(['"])__EMBEDDED_STYLES__\1/, () => JSON.stringify(css));
    const outPath = path.join(dist, target.file);
    writeFileSync(outPath, outBundle, 'utf8');
    console.log(
      `Built embeddable JS library dist/${target.file} (${Math.round(Buffer.byteLength(outBundle) / 1024)} KB)`
    );
  }
}

buildStandaloneCli();
buildEmbedLibraries();

// Walk dist/ to compute deterministic cache hash and precache list
/** @type {string[]} */
const precacheUrls = ['./', './index.html', './docs.html'];
const hasher = createHash('sha256');

/** @param {string} dir */
function walk(dir) {
  for (const name of readdirSync(dir).sort()) {
    const full = path.join(dir, name);
    const st = statSync(full);
    if (st.isDirectory()) {
      walk(full);
    } else {
      const rel = path.relative(dist, full).replace(/\\/g, '/');
      if (
        rel === 'sw.js' ||
        rel === 'public/sw.js' ||
        rel === 'cognotik-interview.mjs' ||
        rel === 'cognotik-interview.esm.js' ||
        rel === 'cognotik-interview.iife.js'
      )
        continue;
      hasher.update(rel);
      hasher.update(readFileSync(full));
      if (
        rel.endsWith('.html') ||
        rel.endsWith('.css') ||
        rel.endsWith('.js') ||
        rel.endsWith('.svg') ||
        rel.endsWith('.png') ||
        rel.endsWith('.webmanifest') ||
        rel.endsWith('.md')
      ) {
        if (!rel.startsWith('examples/')) {
          precacheUrls.push(`./${rel}`);
        }
      }
    }
  }
}

walk(dist);
const cacheVersion = hasher.digest('hex').slice(0, 12);

const swTemplate = readFileSync(path.join(root, 'public', 'sw.js'), 'utf8');
const swStamped = swTemplate
  .replace('__CACHE_VERSION__', cacheVersion)
  .replace('__PRECACHE_URLS__', JSON.stringify(Array.from(new Set(precacheUrls)), null, 2));

writeFileSync(path.join(dist, 'sw.js'), swStamped, 'utf8');
writeFileSync(path.join(dist, 'public', 'sw.js'), swStamped, 'utf8');

console.log(`Built dist/ (${precacheUrls.length} precached assets, sw cache=${cacheVersion})`);
