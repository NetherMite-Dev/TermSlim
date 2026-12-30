# TermSlim

[![GitHub Stars](https://img.shields.io/github/stars/NetherMite-Dev/TermSlim?style=for-the-badge&color=06b6d4)](https://github.com/NetherMite-Dev/TermSlim/stargazers)
[![Live App](https://img.shields.io/badge/Live_Demo-GitHub_Pages-06b6d4?style=for-the-badge&logo=githubpages)](https://nethermite-dev.github.io/TermSlim/)
[![Zero Dependencies](https://img.shields.io/badge/Zero_Dependencies-Offline_HTML_%2B_Node_CLI-10b981?style=for-the-badge)](https://github.com/NetherMite-Dev/TermSlim)
[![License: MIT](https://img.shields.io/badge/License-MIT-64748b?style=for-the-badge)](LICENSE)

> Offline terminal output and build log compressor for AI coding agents. Strip ANSI escape codes, spinner frames, passing test noise, vendor stack frames, and duplicate warnings before they eat your context window.

## Why it exists

Running `npm test`, `pytest`, `tsc`, or `docker build` inside Claude Code, Cursor, Gemini CLI, or Codex routinely dumps thousands of wasted tokens into context—ANSI color codes, carriage-return progress bars, passing test lines, and deep `node_modules` or `site-packages` stack frames. **TermSlim** trims logs locally in your terminal or browser while keeping failing assertions, user-code file/line frames, and error summaries intact.

```mermaid
flowchart LR
    A[Raw Terminal / CI Output] --> B[Strip ANSI & Spinner Frames]
    B --> C[Auto-Detect Profile]
    C --> D[Collapse Passing & Cache Noise]
    D --> E[Trim Vendor Stack Frames]
    E --> F[Deduplicate Repeats & Budget Lines]
    F --> G[Agent-Ready Slim Output + Token Stats]
```

## Supported profiles

| Profile | What it keeps | What it collapses |
| --- | --- | --- |
| `jest` / `vitest` | `FAIL` suites, assertion diffs, user-code stack frames, summary counts | `PASS` lines, `node_modules` / `node:internal` frames, repeated warnings |
| `pytest` | `FAILURES`, `AssertionError`, user test tracebacks, short summary | `PASSED` lines, `site-packages` / `_pytest` / `pluggy` frames |
| `tsc` / `eslint` | Unique compiler errors, file/line pointers, error totals | Consecutive duplicate diagnostics and excess blank lines |
| `docker` / `npm` | Build failures, non-zero exit lines, unresolved module errors | `#N CACHED`, `DONE`, `transferring context`, `npm notice` / `http` lines |
| `git` / `generic` | Diffs, error lines, head + tail context within line budget | ANSI codes, `\r` spinner frames, consecutive duplicates |

## Quick start

### 1. Zero-dependency Node.js CLI (Node 18.18+)

```bash
# Pipe any test or build command directly
npm test 2>&1 | node cli/termslim.mjs --stats

# Compress a saved CI log with a 150-line budget
node cli/termslim.mjs ci-build.log --max-lines 150 --stats

# Machine-readable JSON output with before/after token metrics
pytest 2>&1 | node cli/termslim.mjs --profile pytest --json
```

### 2. Offline browser workbench (zero build, zero CDN)

Open `index.html` directly in any browser (or serve locally):

```bash
git clone https://github.com/NetherMite-Dev/TermSlim.git
cd TermSlim
python3 -m http.server 8080
```

## Tests

```bash
npm run check
npm test
```

## AI agent skill

Copy [`SKILL.md`](SKILL.md) into your coding agent's skills directory to apply the same terminal compression rules automatically before pasting or summarizing large logs.

## License

MIT © 2026 [NetherMite-Dev](https://github.com/NetherMite-Dev)
