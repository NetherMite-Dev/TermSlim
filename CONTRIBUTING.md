# Contributing to TermSlim

Contributions are welcome!

## Local checks

```bash
npm run check
npm test
```

## Guidelines

- Keep `index.html` 100% offline with inline CSS/JS and zero external CDN links.
- Keep `cli/termslim.mjs` zero-dependency (Node.js built-ins only).
- Add unit tests in `tests/termslim.test.mjs` for any new log profile or compression rule.
