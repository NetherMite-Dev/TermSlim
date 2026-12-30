import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import {
  stripAnsiAndSpinners,
  detectProfile,
  slimTerminalOutput,
  estimateTokens
} from '../cli/termslim.mjs';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');

test('strips ANSI CSI/OSC escape codes and carriage-return spinner frames', () => {
  const raw = '\x1b[32mBuilding...\x1b[0m\r\x1b[32mBuilt in 1.2s\x1b[0m\n\x1b[31mError: failed\x1b[0m';
  const cleaned = stripAnsiAndSpinners(raw);
  assert.equal(cleaned, 'Built in 1.2s\nError: failed');
});

test('auto-detects jest, pytest, tsc, docker, git, and generic profiles', () => {
  assert.equal(detectProfile('FAIL src/auth.test.ts\nPASS src/math.test.ts'), 'jest');
  assert.equal(detectProfile('=== FAILURES ===\nTraceback (most recent call last):'), 'pytest');
  assert.equal(detectProfile('src/app.ts(12,4): error TS2322: Type string is not assignable'), 'tsc');
  assert.equal(detectProfile('#4 [2/5] RUN npm ci\n#4 CACHED'), 'docker');
  assert.equal(detectProfile('diff --git a/src/a.js b/src/a.js\n@@ -1,2 +1,2 @@'), 'git');
  assert.equal(detectProfile('plain log line'), 'generic');
});

test('collapses passing tests, vendor stack frames, and consecutive duplicates while keeping failures', () => {
  const log = [
    '\x1b[32mPASS\x1b[0m src/a.test.ts',
    '\x1b[32mPASS\x1b[0m src/b.test.ts',
    '\x1b[32mPASS\x1b[0m src/c.test.ts',
    'FAIL src/billing.test.ts',
    '  Expected: 200',
    '  Received: 500',
    '    at chargeCard (src/billing.ts:44:11)',
    '    at processTicksAndRejections (node:internal/process/task_queues:95:5)',
    '    at runTest (node_modules/vitest/dist/runner.js:120:14)',
    '    at execute (node_modules/vitest/dist/worker.js:88:9)',
    'Warning: deprecated flag',
    'Warning: deprecated flag',
    'Warning: deprecated flag'
  ].join('\n');

  const res = slimTerminalOutput(log);
  assert.equal(res.profile, 'jest');
  assert.match(res.output, /3 passing test lines collapsed/);
  assert.match(res.output, /FAIL src\/billing\.test\.ts/);
  assert.match(res.output, /at chargeCard \(src\/billing\.ts:44:11\)/);
  assert.match(res.output, /3 internal\/vendor stack frames omitted/);
  assert.match(res.output, /Warning: deprecated flag  \[x3 identical lines\]/);
  assert.ok(res.stats.reductionPct > 0);
  assert.ok(res.stats.slimTokens < res.stats.rawTokens);
});

test('enforces maxLines budget keeping head and tail context', () => {
  const big = Array.from({ length: 120 }, (_, i) => `line-${i + 1}: event payload`).join('\n');
  const res = slimTerminalOutput(big, { maxLines: 30 });
  assert.ok(res.stats.slimLines <= 30);
  assert.ok(res.stats.truncatedLines > 0);
  assert.match(res.output, /line-1: event payload/);
  assert.match(res.output, /line-120: event payload/);
  assert.match(res.output, /middle lines omitted/);
});

test('CLI supports --help, stdin --json, and missing file exit code 2', () => {
  const helpOut = execFileSync(process.execPath, ['cli/termslim.mjs', '--help'], { cwd: ROOT, encoding: 'utf8' });
  assert.match(helpOut, /Usage:/);

  const sample = 'PASS src/a.test.ts\nPASS src/b.test.ts\nFAIL src/c.test.ts\n';
  const jsonOut = execFileSync(process.execPath, ['cli/termslim.mjs', '--json'], {
    cwd: ROOT,
    input: sample,
    encoding: 'utf8'
  });
  const parsed = JSON.parse(jsonOut);
  assert.equal(parsed.profile, 'jest');
  assert.match(parsed.output, /2 passing test lines collapsed/);
  assert.ok(estimateTokens(parsed.output) === parsed.stats.slimTokens);

  assert.throws(
    () => execFileSync(process.execPath, ['cli/termslim.mjs', '/tmp/does-not-exist-termslim.log'], { cwd: ROOT, stdio: 'pipe' }),
    (err) => err.status === 2
  );
});

test('index.html is 100% offline zero-CDN, has valid inline JS, and uses semantic CSS tokens', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.equal(/<(?:script[^>]+src|link[^>]+href)=["']https?:\/\//i.test(html), false, 'External CDN found');
  assert.equal(/transition\s*:\s*all/i.test(html), false, 'transition: all found');

  const styleMatch = html.match(/<style>([\s\S]*?)<\/style>/i);
  assert.ok(styleMatch, 'Missing inline <style>');
  const afterRoot = styleMatch[1].replace(/:root\s*\{[\s\S]*?\}/, '');
  const rawHex = afterRoot.match(/#[0-9a-fA-F]{3,8}\b/g) || [];
  assert.deepEqual(rawHex, [], `Hardcoded hex outside :root: ${rawHex.join(', ')}`);

  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/i);
  assert.ok(scriptMatch, 'Missing inline <script>');
  const tmp = path.join(os.tmpdir(), `termslim-html-check-${process.pid}.js`);
  try {
    fs.writeFileSync(tmp, scriptMatch[1], 'utf8');
    execFileSync(process.execPath, ['--check', tmp], { stdio: 'pipe' });
  } finally {
    try { fs.unlinkSync(tmp); } catch {}
  }
});
