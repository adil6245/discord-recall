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
| `js/views.js` | overview, timeline, habits, words, voice, activity |
| `js/views2.js` | people, conversation detail, servers, server detail, search |
| `js/views3.js` | a single day, a single month, the recap |
| `js/app.js` | landing page, loading flow, router |
| `tools/dev.js` | developer helper: `node tools/dev.js smoke`, `export <dir>`, `zip <file>` |

## Status

- [x] 1. Project set up, Chart.js vendored, git on branch `main`
- [x] 2. Zip/folder/demo sources, package parser, stats engine, demo generator
- [x] 3. App shell, landing page, loading flow, router, styles
- [x] 4. Views: overview, timeline, habits
- [x] 5. Views: people, person detail, servers, server detail
- [x] 6. Views: words and emoji, voice, activity and account
- [x] 7. Search and message browser
- [x] 8. Tested (see below)
- [x] 9. README
- [x] 10. Verified against a real package; published at https://github.com/adil6245/discord-recall
- [x] 11. Drill-down to a month, a day and an hour for messages and calls; call log; recap; yearly comparison,
      word of the year, top-spot timeline, longest sitting and break, busiest hours, attachment kinds, top games

Nothing is left open. Ideas that were deliberately not built: remembering the parsed data between visits
(IndexedDB), showing custom emoji and avatars from Discord's servers (would need network requests).

## What was tested

Format assumptions were checked against two open-source tools that parse real packages
(discord-data-package-explorer and dumpus-api): folder detection, `messages.json` / `messages.csv` fields,
`channel.json` recipients and guild, index labels, quoted activity timestamps, `join_voice_channel` /
`leave_voice_channel`, `analytics` vs `reporting` folders, the newer billing export for payments.
It was then run against a real personal package (about 0.9 GB zipped, with a 4 GB activity log). That run changed four things:
server channels are labelled `channel, server` in the index (older packages: `channel in server`); servers you have left
keep their name there as `Unknown channel, <server>`; most group chats carry no name or member list; and
`leave_voice_channel` states the session length itself, in milliseconds, which is now used in preference to pairing joins with leaves.

| Check | Result |
|---|---|
| Zip made by Python (deflate), stored zip, nested `package/` folder, old CSV layout without `c` prefix | identical results to the reference |
| Zip made by Windows PowerShell 5.1, PowerShell 7, Windows `tar` | identical |
| ZIP64: 70,000 entries, and a 4.5 GB archive with offsets past 4 GB | identical |
| Extracted folder (old and new layout), drag-and-dropped folder | pass |
| Edge cases: renamed top-level folders, no account folder, missing `channel.json`, missing index labels, malformed and empty message files, odd timestamps, HTML in messages | pass, HTML shown as text |
| Not a zip, empty zip, zip without messages | clear error on the landing page |
| Opened from disk (`file://`) in headless Chrome 159 and Edge 159, real zip through the file input, every screen in two time scopes | no errors |
| All 231 screen and scope combinations of the demo data (every conversation and server) | no errors, no broken values |
| Stress: 996,000 messages, 2,500 conversations, 1,025,000 activity events | loads in about 7 s; search across everything about 0.2 s |
| Skip button during the activity log | opens the app with the rest of the data |
| A real package, opened from disk in headless Chrome: every screen, every conversation, every server | loads in about 21 s, no errors, about 170 MB of memory |

## How to verify again

```
node tools/dev.js smoke
node --experimental-websocket tools/filetest.js "C:\Program Files\Google\Chrome\Application\chrome.exe" <some-package.zip>
```

The first prints a summary of the demo package (55,611 messages, 59 conversations, 7 servers, 405 voice sessions, 0 warnings).
The second opens `index.html` from disk in a headless browser, loads the zip and visits every screen.
