# Security and privacy

## What the extension can do

- **No permissions.** The manifest asks for none: no host access, no background script, no content
  script. Chrome lets a DevTools panel run code in the page that DevTools is open on, and that is
  the only access it has. Closing DevTools ends it.
- **Read only.** The extension has no function that writes, restores or deletes storage. While a
  capture runs, its result waits in the page under a random symbol, which is deleted right after.
- **No missing database is created.** Opening an IndexedDB database that does not exist would create
  it. The extension aborts that attempt, which leaves nothing behind. It closes every database at
  once if the page wants to upgrade it.
- **No network.** There is no code for requests, and the extension's Content-Security-Policy blocks
  them (`connect-src 'none'`). No telemetry, no update check.
- **One origin.** The browser gives the page's own storage only. Snapshots from two origins are
  compared only after you confirm it.

## Untrusted input

Everything from the page or a file is treated as hostile:

- The result of a capture and every opened file go through the same strict reader. Unknown fields,
  wrong types, too large files and too deep nesting are refused.
- Stored text is shown as text and never as HTML. Invisible characters and text direction marks are
  made visible. In Markdown reports, stored text is inside code marks that it cannot close.
- Sensitive values are removed again when a file is opened.

## What to keep in mind

- **Hiding is based on names and patterns** and can miss a secret. The rules are in
  [src/core/privacy.ts](src/core/privacy.ts).
- Uncertain values are visible in the panel. Mind your screen when you share it.
- Files contain the origin, the label you typed, key names, and database, store and index names.
- A page can lie about its own storage. A report is evidence about your own application, not about a
  hostile one.

## Reporting a problem

Please use [private vulnerability reporting](https://github.com/jahau/browser-state-diff/security/advisories/new)
instead of a public issue. If that page is not available, open an issue that asks for a contact and
leaves out the details.
