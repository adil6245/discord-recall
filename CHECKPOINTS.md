# Checkpoints

Progress log for **Recall**, a local, one-click explorer for a Discord data package.
If work stops part-way, read this file first: it says what is done, what is next and how to verify.

## How the app is put together

- `index.html` opens directly from disk (double-click). No server, no build step, no install.
- Plain classic `<script>` files (no ES modules, because modules do not load from `file://`).
  Everything hangs off one global, `window.DR`.
- `vendor/chart.umd.min.js` is Chart.js 4.4.7, stored locally so the app works offline.

| File | Purpose |
|---|---|
| `js/util.js` | escaping, number/date formatting, timestamp parsing, yield helper, stop words |
| `js/source.js` | reads a `.zip` in place (own zip reader, ZIP64 aware), an extracted folder, or in-memory demo files |
| `js/parser.js` | finds the package's parts by structure, parses messages (JSON and CSV), account, servers, activity log, voice sessions |
| `js/stats.js` | all aggregates: all-time scope, one scope per year, on-demand scopes per person/server, voice |
| `js/demo.js` | generates a fake package in the real file formats (also used for testing) |
| `js/charts.js` | Chart.js wrappers, heatmaps |
| `js/ui.js` | shared UI pieces (tiles, ranked lists, tooltips, count-up, message rendering) |
| `js/views.js` | every screen |
| `js/app.js` | landing page, loading flow, router |
| `tools/dev.js` | developer helper: `node tools/dev.js smoke`, `export <dir>`, `zip <file>` |

## Status

- [x] 1. Project set up, Chart.js vendored, git on branch `main`
- [x] 2. Zip/folder/demo sources, package parser, stats engine, demo generator. Verified with `node tools/dev.js smoke`
- [ ] 3. App shell, landing page, loading flow, router, styles
- [ ] 4. Views: overview, timeline, habits
- [ ] 5. Views: people, person detail, servers, server detail
- [ ] 6. Views: words and emoji, voice, activity and account
- [ ] 7. Search and message browser
- [ ] 8. Browser test with real zip files (deflate, ZIP64, Windows-made zip, old CSV layout)
- [ ] 9. Final fixes, README

## How to verify

```
node tools/dev.js smoke
```

prints a summary of the demo package (about 55,000 messages, 59 conversations, 7 servers, 405 voice sessions, 0 warnings).
