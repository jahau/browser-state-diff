# Browser State Diff

[![CI](https://github.com/jahau/browser-state-diff/actions/workflows/ci.yml/badge.svg)](https://github.com/jahau/browser-state-diff/actions/workflows/ci.yml)
[![Release](https://img.shields.io/github/v/release/jahau/browser-state-diff)](https://github.com/jahau/browser-state-diff/releases)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

A DevTools panel for Chrome that shows what a new version of your web application did to the data
it keeps in the browser. Take a snapshot of localStorage, sessionStorage and the structure of
IndexedDB, run your migration, take another one, and see every key that was added, removed or
changed. Export the result as a report for a pull request.

It only reads. It has no permissions, sends nothing anywhere, and leaves stored values out of files
unless you include them.

![Finding a bug in a storage migration](docs/media/demo.gif)

## Install

The extension is not in an extension store. It needs Chrome 120 or newer. Other Chromium browsers
should work, but only Chromium is tested.

1. Download `browser-state-diff-<version>.zip` from the
   [releases page](https://github.com/jahau/browser-state-diff/releases) and unpack it, or build it
   yourself with [Node.js](https://nodejs.org) 22.18 or newer:

   ```bash
   git clone https://github.com/jahau/browser-state-diff.git
   cd browser-state-diff
   npm ci
   npm run build      # the extension is in dist/
   ```

2. Open `chrome://extensions`, turn on **Developer mode**, choose **Load unpacked** and select the
   unpacked folder (or `dist`).
3. Open DevTools on your page (F12) and choose the **State Diff** tab. It may be behind the **»**
   button. If DevTools was already open, close it and open it again.

## Test a migration

1. Open your application with data from the old version. Press **Capture** under **Before**.
2. Load the new version, so that its migration runs. Press **Capture** under **After**.
3. Read the comparison, and press **Export report…** for a Markdown or JSON file.

To test for regressions, compare two results instead: capture the storage after a migration that you
know is correct, save it with **Save…**, and open that file under **Before** the next time.

![The comparison in DevTools](docs/media/details.png)

| Status | Meaning |
| --- | --- |
| Added, Removed, Changed | A key, or a value inside its JSON, is different. The path tells where. |
| Not compared | No difference was seen, but a value was hidden or could not be read. Check it yourself. |
| Unchanged | Everything is equal. The order of keys and the spaces in JSON do not count. |

### Try the demo

`npm run demo` serves Larkspur Planner, a made-up application, at <http://127.0.0.1:4180>. Its
release 2 moves tasks from localStorage to IndexedDB. One of its two update buttons has a bug: it
turns a number into text, forgets a setting, skips an index and loses a task. The
[snapshot](examples/planner/correct-migration.snapshot.json) of the correct migration and the
[report](examples/planner/regression.md) about the bug are in [examples/planner](examples/planner).

## Privacy

Every value belongs to one of three groups:

| Group | Examples | On screen | In files |
| --- | --- | --- | --- |
| Sensitive | keys like `authToken`, `password`, `sessionId`; text with a JWT, an email address, a card number or a long random string | hidden | never |
| Uncertain | names, titles, dates, larger numbers, all other text | shown | only if you tick **Include stored values** |
| Harmless | `true`, `null`, whole numbers up to 9999, `dark`, `en-GB`, `2.10.3` | shown | yes |

- Sensitive values are removed inside the page, before the panel gets them. Email addresses, IDs and
  tokens in key names become `[email]`, `[id]`, `[uuid]` or `[token]`.
- Cookies are never read. IndexedDB records are counted, not read.
- The export dialog shows the file before you save it (the first 20,000 characters of a long one).
  The choice to include values is asked every time.
- Snapshots live in the panel's memory and disappear when you close DevTools.

**The rules are guesses based on names and patterns.** They can miss a secret with an ordinary name,
such as a PIN stored under `x7`. Files always contain the origin, key names and the names of
databases, stores and indexes. Read a report before you share it. More in [SECURITY.md](SECURITY.md).

![The export dialog shows what the file will contain](docs/media/export.png)

## Limits

- Only the top page is read, not frames from other origins. Pages without an origin of their own,
  such as `chrome://` and `file://` pages, cannot be captured.
- For IndexedDB you see versions, stores, key paths, indexes and the number of records. A changed
  value inside a record is not noticed.
- Lists are compared by position, so an item added at the start changes every item after it.
- A hidden value that changed is reported as "not compared", not as changed.
- A snapshot saved without values can prove only part of a comparison. Include the values if you
  want a full comparison later, and keep that file private.
- Cache Storage, cookies and service workers are not covered.
- Limits per snapshot: 2,000 keys per area, 1 million characters per value, 4 million characters and
  50,000 values in all, and 32 levels of nested JSON. What is over a limit is marked, not dropped
  silently.

Files have a documented, versioned format, and the same state always gives the same bytes:
[docs/file-formats.md](docs/file-formats.md). How it works:
[docs/architecture.md](docs/architecture.md).

## Development

See [CONTRIBUTING.md](CONTRIBUTING.md).

## License

[MIT](LICENSE). The built extension contains React; see
[THIRD-PARTY-NOTICES.txt](THIRD-PARTY-NOTICES.txt) and [docs/license-review.md](docs/license-review.md).
