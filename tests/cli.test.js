import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';
import { SAMPLE_DECISION } from '../src/samples/index.js';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const builtCli = path.join(root, 'dist', 'cognotik-interview.mjs');

describe('standalone downloadable CLI (cognotik-interview.mjs)', () => {
  it('launches temporary server, serves embedded app + questionnaire, accepts POST /api/submit, writes file & stdout, and exits 0', async () => {
    if (!existsSync(builtCli)) {
      execFileSync(process.execPath, [path.join(root, 'scripts', 'build.mjs')], { cwd: root });
    }
    assert.ok(existsSync(builtCli), 'dist/cognotik-interview.mjs should exist after build');

    const tmpDir = mkdtempSync(path.join(os.tmpdir(), 'interview-cli-test-'));
    const qFile = path.join(tmpDir, 'questions.interview.json');
    const outFile = path.join(tmpDir, 'response.md');
    writeFileSync(qFile, JSON.stringify(SAMPLE_DECISION, null, 2), 'utf8');

    try {
      const child = spawn(
        process.execPath,
        [builtCli, qFile, '--no-open', '-p', '0', '-f', 'md', '-o', outFile, '--stdout'],
        { stdio: ['ignore', 'pipe', 'pipe'] }
      );

      let stdout = '';
      let stderr = '';
      child.stdout.on('data', (chunk) => {
        stdout += chunk.toString('utf8');
      });

      const serverUrl = await new Promise((resolve, reject) => {
        const timer = setTimeout(
          () => reject(new Error(`CLI timed out starting. stderr=${stderr}`)),
          8000
        );
        child.stderr.on('data', (chunk) => {
          stderr += chunk.toString('utf8');
          const m = stderr.match(/http:\/\/127\.0\.0\.1:\d+\//);
          if (m) {
            clearTimeout(timer);
            resolve(m[0]);
          }
        });
        child.on('error', reject);
        child.on('exit', (code) => {
          clearTimeout(timer);
          reject(new Error(`CLI exited prematurely with code ${code}: ${stderr}`));
        });
      });

      // 1. Verify root HTML has embedded bundle & CLI bridge injected
      const htmlRes = await fetch(serverUrl);
      assert.equal(htmlRes.status, 200);
      const html = await htmlRes.text();
      assert.match(html, /window\.__INTERVIEW_CLI__/);
      assert.match(html, /Cognotik Interview/);

      // 2. Verify /api/questionnaire serves exact question file
      const qRes = await fetch(`${serverUrl}api/questionnaire`);
      assert.equal(qRes.status, 200);
      const qLoaded = JSON.parse(await qRes.text());
      assert.equal(qLoaded.id, SAMPLE_DECISION.id);

      // 3. Submit response to /api/submit and wait for clean exit 0
      const exitPromise = new Promise((resolve) => child.on('close', resolve));
      const submitRes = await fetch(`${serverUrl}api/submit`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          json: '{"ok":true}\n',
          markdown: '# Decision Response\n\n- Selected: Strong ACID\n',
        }),
      });
      assert.equal(submitRes.status, 200);

      const exitCode = await exitPromise;
      assert.equal(exitCode, 0);
      assert.equal(stdout, '# Decision Response\n\n- Selected: Strong ACID\n');
      assert.equal(readFileSync(outFile, 'utf8'), stdout);
    } finally {
      rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
