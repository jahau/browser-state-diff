# Architecture

```text
inspected page                 DevTools panel                       your disk
--------------                 --------------                       ---------
collector  -- JSON text -->    strict reader -> snapshot
(reads, removes                                 |  compare
 sensitive values)                              v
                               comparison -> report -> dialog -->   .md / .json
                               snapshot files  <---------------->   .snapshot.json
```

## Reading the page

The panel uses `chrome.devtools.inspectedWindow.eval`, which needs no permission and works only for
the tab that DevTools is open on. An extension with content scripts would need access to web sites.

`src/collector` is built to one string and runs in the top frame. DevTools cannot wait for a promise
in the page, and IndexedDB is asynchronous, so the collector puts its result under a random symbol on
`window`. The panel asks for it until it is there and deletes it. If the page is reloaded or its
origin changes meanwhile, the capture fails with an explanation.

For IndexedDB, the collector lists the databases, opens each one without a version, reads the
structure and the record counts in a read-only transaction, and closes it. If a listed database is
gone, the browser starts to create it. The collector then aborts that transaction, and the database
does not come into existence.

## Values

A stored string that is a JSON object or list becomes a tree, also when it is inside another JSON
string. Numbers are kept as text, because JavaScript numbers would round long ones. Objects are
sorted by key.

`src/core/privacy.ts` has two separate steps:

1. `redactSnapshot` removes sensitive values. It runs in the page and again on every opened file.
2. `sanitizeSnapshot` and `createReport` leave uncertain values out. They run when a file is made.

The comparison uses everything the panel has, so a report can say that a value changed without
telling what it was.

## Comparing

Two values are equal, different, or not compared. The last one is used when a side is hidden, over a
limit or unreadable. If an area could not be read completely, an entry that is missing from it counts
as not compared, not as removed.

## Tests

`tests/e2e` loads the built extension into Chromium and opens the panel in the real DevTools. The
Playwright API does not show DevTools windows, so `tests/e2e/devtools.ts` controls them over the
DevTools protocol. It uses a module of the DevTools front end to select the panel, which a new
version of Chromium may change.
