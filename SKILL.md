---
name: termslim-log-compressor
description: Compresses noisy terminal output, test runs (Jest, Vitest, Pytest), TypeScript/ESLint diagnostics, and Docker/npm CI logs before feeding them into an AI coding agent context window. Use whenever a command produces long logs, ANSI escape codes, passing test clutter, or deep vendor stack traces.
---
# TermSlim Log Compressor

A portable agent skill paired with [TermSlim](https://github.com/NetherMite-Dev/TermSlim) (MIT License) for trimming noisy command output while preserving every actionable failure signal.

## When to Use

- Before pasting `npm test`, `vitest`, `jest`, `pytest`, `tsc`, `eslint`, or `docker build` logs into an LLM prompt.
- When a CI failure log exceeds 100 lines and hides the real error under passing tests, cache boilerplate, or `node_modules` / `site-packages` frames.
- When piping terminal output through `cli/termslim.mjs` to save context tokens.

## Compression Rules (Apply in Order)

1. **Strip ANSI and spinner frames:** Remove ANSI CSI/OSC escape sequences and keep only the final overwritten segment on lines containing carriage returns (`\r`).
2. **Collapse passing test noise:** Replace consecutive passing lines (`PASS ...`, `PASSED ...`, `✓ ...`, `--- PASS:`) with a single count marker (`[... N passing test lines collapsed]`).
3. **Collapse build/cache boilerplate:** Replace Docker/npm cache lines (`#N CACHED`, `DONE`, `transferring context`, `npm notice`, `npm http`) with a single count marker.
4. **Trim vendor stack frames:** Replace consecutive `node_modules`, `node:internal`, or Python `site-packages` frames with `[N internal/vendor stack frames omitted]`. Keep 100% of user-code frames.
5. **Deduplicate consecutive repeats:** Collapse identical adjacent lines into `<line> [xN identical lines]`.
6. **Enforce a line budget:** If output still exceeds the target budget (default 250 lines), keep the first 35% (command header/context) and last 65% (final error summary) with an explicit omission marker in the middle.

## CLI Usage

```bash
npm test 2>&1 | node cli/termslim.mjs --stats
node cli/termslim.mjs build.log --max-lines 150 --json
```
