#!/usr/bin/env node
/**
 * TermSlim — Zero-dependency terminal output & build log compressor for AI coding agents.
 * Strips ANSI codes, spinner frames, passing test noise, vendor stack frames, and duplicate lines.
 *
 * Usage:
 *   npm test 2>&1 | node cli/termslim.mjs
 *   node cli/termslim.mjs build.log [--profile auto|jest|pytest|tsc|docker|git|generic] [--max-lines 200] [--stats] [--json]
 */

import fs from 'node:fs';
import { pathToFileURL } from 'node:url';

const ANSI_RE = /(?:\x1B\[[0-9;?]*[ -/]*[@-~]|\x1B\][^\x07\x1B]*(?:\x07|\x1B\\)|\x1B[@-Z\\-_])/g;

const VENDOR_FRAME_RE = /^\s*(?:at\s+.*(?:node_modules|node:internal|internal\/|webpack:\/\/\/node_modules)|File\s+"[^"]*(?:site-packages|dist-packages|\/lib\/python\d)[^"]*")/i;
const PASSING_TEST_RE = /^\s*(?:PASS\s+\S+|✓\s+|✔\s+|ok\s+\d+\s+-|\.{3,}|PASSED\s+|---\s+PASS:|test\s+\S+\s+\.\.\.\s+ok$)/;
const NOISE_LINE_RE = /^\s*(?:npm\s+(?:notice|http|timing)|added\s+\d+\s+packages?,\s+and\s+audited|found\s+0\s+vulnerabilities|Downloading\s+\S+|Using\s+cached\s+\S+|#\d+\s+(?:CACHED|DONE\s+\d|transferring\s+context|load\s+metadata|load\s+build\s+definition))/i;

export function estimateTokens(text) {
  if (!text) return 0;
  const parts = text.match(/(\s+|[A-Za-z]+(?:'[a-z]+)?|\d+|[^\s\w])/g) || [];
  let count = 0;
  for (const p of parts) {
    if (p.length > 7 && /^[A-Za-z]+$/.test(p)) {
      count += Math.ceil(p.length / 4);
    } else {
      count += 1;
    }
  }
  return count;
}

export function stripAnsiAndSpinners(raw) {
  const normalized = String(raw || '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const cleaned = [];
  for (const line of lines) {
    // Keep only the final overwritten frame when progress bars / spinners use carriage return (\r)
    const finalFrame = line.includes('\r') ? line.split('\r').filter(Boolean).pop() || '' : line;
    cleaned.push(finalFrame.replace(ANSI_RE, '').replace(/\s+$/, ''));
  }
  return cleaned.join('\n');
}

export function detectProfile(text) {
  if (/(?:FAIL|PASS)\s+\S+\.(?:test|spec)\.[jt]sx?|vitest|jest/i.test(text)) return 'jest';
  if (/===\s*(?:FAILURES|short test summary info)\s*===|pytest|Traceback \(most recent call last\):/i.test(text)) return 'pytest';
  if (/error TS\d{4}:|\d+:\d+\s+(?:error|warning)\s+\S+\s+\S+/i.test(text)) return 'tsc';
  if (/^#\d+\s+\[.+?\]|^Step\s+\d+\/\d+\s*:|npm\s+(?:notice|ERR!)/m.test(text)) return 'docker';
  if (/^diff --git\s+a\/.+?\s+b\//m.test(text)) return 'git';
  return 'generic';
}

export function slimTerminalOutput(raw, options = {}) {
  const opts = {
    profile: options.profile || 'auto',
    stripAnsi: options.stripAnsi !== false,
    collapsePassing: options.collapsePassing !== false,
    dedupeRepeats: options.dedupeRepeats !== false,
    trimVendorFrames: options.trimVendorFrames !== false,
    compactWhitespace: options.compactWhitespace !== false,
    maxLines: Number.isFinite(options.maxLines) && options.maxLines > 0 ? options.maxLines : 250
  };

  const source = String(raw || '');
  const step1 = opts.stripAnsi ? stripAnsiAndSpinners(source) : source.replace(/\r\n/g, '\n');
  const profile = opts.profile === 'auto' ? detectProfile(step1) : opts.profile;

  const inputLines = step1.split('\n');
  const out = [];
  let passedCollapsed = 0;
  let vendorCollapsed = 0;
  let noiseCollapsed = 0;
  let repeatLine = null;
  let repeatCount = 0;

  function flushRepeats() {
    if (repeatLine === null) return;
    if (repeatCount > 1) {
      out.push(`${repeatLine}  [x${repeatCount} identical lines]`);
    } else {
      out.push(repeatLine);
    }
    repeatLine = null;
    repeatCount = 0;
  }

  function flushVendor() {
    if (vendorCollapsed > 0) {
      out.push(`    ... [${vendorCollapsed} internal/vendor stack frame${vendorCollapsed === 1 ? '' : 's'} omitted]`);
      vendorCollapsed = 0;
    }
  }

  function flushPassed() {
    if (passedCollapsed > 0) {
      out.push(`[... ${passedCollapsed} passing test line${passedCollapsed === 1 ? '' : 's'} collapsed]`);
      passedCollapsed = 0;
    }
  }

  function flushNoise() {
    if (noiseCollapsed > 0) {
      out.push(`[... ${noiseCollapsed} build/cache boilerplate line${noiseCollapsed === 1 ? '' : 's'} omitted]`);
      noiseCollapsed = 0;
    }
  }

  for (const line of inputLines) {
    const trimmed = line.trim();

    // 1. Collapse passing test output
    if (opts.collapsePassing && (profile === 'jest' || profile === 'pytest' || profile === 'generic') && PASSING_TEST_RE.test(line)) {
      flushRepeats();
      flushVendor();
      flushNoise();
      passedCollapsed += 1;
      continue;
    }

    // 2. Collapse Docker / npm boilerplate progress lines
    if (opts.collapsePassing && (profile === 'docker' || profile === 'generic') && NOISE_LINE_RE.test(line)) {
      flushRepeats();
      flushVendor();
      flushPassed();
      noiseCollapsed += 1;
      continue;
    }

    // 3. Collapse vendor / internal stack frames
    if (opts.trimVendorFrames && VENDOR_FRAME_RE.test(line)) {
      flushRepeats();
      flushPassed();
      flushNoise();
      vendorCollapsed += 1;
      continue;
    }

    flushVendor();
    flushPassed();
    flushNoise();

    // 4. Compact consecutive blank lines
    if (opts.compactWhitespace && trimmed === '') {
      flushRepeats();
      if (out.length === 0 || out[out.length - 1] === '') continue;
      out.push('');
      continue;
    }

    // 5. Deduplicate consecutive identical lines
    if (opts.dedupeRepeats) {
      if (repeatLine === line) {
        repeatCount += 1;
        continue;
      }
      flushRepeats();
      repeatLine = line;
      repeatCount = 1;
    } else {
      out.push(line);
    }
  }

  flushRepeats();
  flushVendor();
  flushPassed();
  flushNoise();

  while (out.length && out[out.length - 1] === '') out.pop();

  // 6. Enforce max-lines budget keeping head + tail (errors usually appear at the end)
  let truncatedLines = 0;
  let finalLines = out;
  if (out.length > opts.maxLines) {
    const headCount = Math.max(10, Math.floor(opts.maxLines * 0.35));
    const tailCount = Math.max(10, opts.maxLines - headCount - 1);
    truncatedLines = out.length - headCount - tailCount;
    finalLines = [
      ...out.slice(0, headCount),
      `[... ${truncatedLines} middle lines omitted to stay within ${opts.maxLines}-line budget ...]`,
      ...out.slice(out.length - tailCount)
    ];
  }

  const output = finalLines.join('\n');
  const rawTokens = estimateTokens(source);
  const slimTokens = estimateTokens(output);
  const savedTokens = Math.max(0, rawTokens - slimTokens);
  const reductionPct = rawTokens > 0 ? Number(((savedTokens / rawTokens) * 100).toFixed(1)) : 0;

  return {
    output,
    profile,
    stats: {
      rawLines: inputLines.length,
      slimLines: finalLines.length,
      rawBytes: Buffer.byteLength(source, 'utf8'),
      slimBytes: Buffer.byteLength(output, 'utf8'),
      rawTokens,
      slimTokens,
      savedTokens,
      reductionPct,
      truncatedLines
    }
  };
}

function parseCliArgs(argv) {
  const opts = {
    file: null,
    profile: 'auto',
    maxLines: 250,
    stats: false,
    json: false,
    help: false,
    dedupeRepeats: true,
    trimVendorFrames: true,
    collapsePassing: true
  };

  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === '--help' || a === '-h') opts.help = true;
    else if (a === '--stats') opts.stats = true;
    else if (a === '--json') opts.json = true;
    else if (a === '--no-dedupe') opts.dedupeRepeats = false;
    else if (a === '--keep-vendor') opts.trimVendorFrames = false;
    else if (a === '--keep-passing') opts.collapsePassing = false;
    else if (a === '--profile' && argv[i + 1]) opts.profile = argv[++i];
    else if (a === '--max-lines' && argv[i + 1]) opts.maxLines = parseInt(argv[++i], 10);
    else if (!a.startsWith('-') && !opts.file) opts.file = a;
  }
  return opts;
}

function runCli() {
  const opts = parseCliArgs(process.argv.slice(2));
  if (opts.help) {
    process.stdout.write(
      'TermSlim — Terminal output & build log compressor for AI coding agents\n\n' +
      'Usage:\n' +
      '  npm test 2>&1 | node cli/termslim.mjs [options]\n' +
      '  node cli/termslim.mjs <logfile> [options]\n\n' +
      'Options:\n' +
      '  --profile <auto|jest|pytest|tsc|docker|git|generic>  Log parser profile (default: auto)\n' +
      '  --max-lines <n>                                       Line budget (default: 250)\n' +
      '  --keep-passing                                        Keep passing test/boilerplate lines\n' +
      '  --keep-vendor                                         Keep node_modules/site-packages frames\n' +
      '  --no-dedupe                                           Disable consecutive line deduplication\n' +
      '  --stats                                               Print token reduction summary to stderr\n' +
      '  --json                                                Output JSON with slimmed text and stats\n' +
      '  -h, --help                                            Show this help message\n'
    );
    process.exit(0);
  }

  let input;
  try {
    input = opts.file ? fs.readFileSync(opts.file, 'utf8') : fs.readFileSync(0, 'utf8');
  } catch (err) {
    process.stderr.write(`TermSlim: unable to read ${opts.file || 'stdin'} (${err.code || err.message}).\n`);
    process.exit(2);
  }

  const result = slimTerminalOutput(input, opts);

  if (opts.json) {
    process.stdout.write(JSON.stringify(result, null, 2) + '\n');
  } else {
    process.stdout.write(result.output + (result.output ? '\n' : ''));
    if (opts.stats) {
      const s = result.stats;
      process.stderr.write(
        `[TermSlim] profile=${result.profile} | lines ${s.rawLines}->${s.slimLines} | tokens ${s.rawTokens}->${s.slimTokens} (saved ${s.savedTokens}, -${s.reductionPct}%)\n`
      );
    }
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  runCli();
}
