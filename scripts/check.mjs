#!/usr/bin/env node
/**
 * Fail-at-end local & CI quality gate for Cognotik Interview.
 *
 *   node scripts/check.mjs                  # run all gates
 *   node scripts/check.mjs --only lint,test # subset
 *   node scripts/check.mjs --skip theme     # skip specific gate(s)
 */
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const localBin = path.join(root, 'node_modules', '.bin');
const parentBin = path.resolve(root, '../../node_modules/.bin');
const parentNodeModules = path.resolve(root, '../../node_modules');

const { values: args } = parseArgs({
  options: {
    only: { type: 'string' },
    skip: { type: 'string' },
    'fail-fast': { type: 'boolean', default: false },
  },
});

const ALL_STEPS = [
  { name: 'format', cmd: 'npm run format:check', fix: 'npm run format' },
  { name: 'lint', cmd: 'npm run lint', fix: 'npm run lint:fix' },
  { name: 'lint:css', cmd: 'npm run lint:css', fix: 'npm run lint:css:fix' },
  { name: 'lint:html', cmd: 'npm run lint:html' },
  { name: 'lint:md', cmd: 'npm run lint:md' },
  { name: 'typecheck', cmd: 'npm run typecheck' },
  { name: 'test', cmd: 'npm run test:coverage' },
  { name: 'build', cmd: 'npm run build' },
  { name: 'theme', cmd: 'npm run theme:check' },
];

const parseList = (val) =>
  val
    ? val
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];

const only = parseList(args.only);
const skip = parseList(args.skip);
const steps = ALL_STEPS.filter(
  (s) => (only.length === 0 || only.includes(s.name)) && !skip.includes(s.name)
);

function childEnv() {
  const env = { ...process.env };
  const pathKey = Object.keys(env).find((k) => k.toLowerCase() === 'path') ?? 'PATH';
  env[pathKey] = `${localBin}${path.delimiter}${parentBin}${path.delimiter}${env[pathKey] ?? ''}`;
  env.NODE_PATH = env.NODE_PATH
    ? `${parentNodeModules}${path.delimiter}${env.NODE_PATH}`
    : parentNodeModules;
  return env;
}

function runStep(step) {
  return new Promise((resolve) => {
    const start = performance.now();
    const child = spawn(step.cmd, {
      cwd: root,
      shell: true,
      env: childEnv(),
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    child.stdout.on('data', (buf) => process.stdout.write(buf));
    child.stderr.on('data', (buf) => process.stderr.write(buf));
    child.on('close', (code) => {
      resolve({
        name: step.name,
        cmd: step.cmd,
        fix: step.fix ?? null,
        status: code === 0 ? 'pass' : 'fail',
        code: code ?? 1,
        durationMs: Math.round(performance.now() - start),
      });
    });
  });
}

const results = [];
for (const step of steps) {
  console.log(`\n==> [${step.name}] ${step.cmd}`);
  const res = await runStep(step);
  results.push(res);
  if (args['fail-fast'] && res.status === 'fail') break;
}

const reportsDir = path.join(root, 'reports');
mkdirSync(reportsDir, { recursive: true });
writeFileSync(
  path.join(reportsDir, 'check-summary.json'),
  JSON.stringify({ generatedAt: new Date().toISOString(), results }, null, 2) + '\n',
  'utf8'
);

console.log('\n=== Check Summary ===');
for (const r of results) {
  const badge = r.status === 'pass' ? 'PASS' : 'FAIL';
  const sec = (r.durationMs / 1000).toFixed(2);
  console.log(`  ${badge.padEnd(5)} ${r.name.padEnd(12)} (${sec}s)`);
}

if (process.env.GITHUB_STEP_SUMMARY) {
  const lines = [
    '## Cognotik Interview Quality Gate',
    '',
    '| Gate | Status | Duration |',
    '| :--- | :---: | ---: |',
    ...results.map(
      (r) =>
        `| \`${r.name}\` | ${r.status === 'pass' ? 'PASS' : 'FAIL'} | ${(r.durationMs / 1000).toFixed(2)}s |`
    ),
    '',
  ];
  appendFileSync(process.env.GITHUB_STEP_SUMMARY, lines.join('\n'), 'utf8');
}

const failed = results.filter((r) => r.status === 'fail');
if (failed.length > 0) {
  if (process.env.GITHUB_ACTIONS === 'true') {
    for (const f of failed) {
      console.log(`::error::Quality gate "${f.name}" failed (exit ${f.code})`);
    }
  }
  process.exit(1);
}
