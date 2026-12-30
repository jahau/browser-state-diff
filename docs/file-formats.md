# File formats

Both files are JSON with two spaces of indentation, UTF-8 and a line break at the end. They have no
time and no browser version, and everything is sorted by name in code unit order, so the same state
gives the same bytes. The label is part of the file.

## Snapshot, version 1

`examples/planner/correct-migration.snapshot.json` is a complete example.

| Field | Contents |
| --- | --- |
| `format` | `browser-state-diff/snapshot` |
| `version` | `1` |
| `origin` | Such as `https://app.example` |
| `label` | Your text, up to 80 characters |
| `values` | `omitted` if uncertain values were left out, `included` if not |
| `localStorage`, `sessionStorage`, `indexedDB` | An area |

An **area** has `complete` (false if something could not be read), an optional `note` that says why,
and `entries`: a list of `{ "name", "value" }`. For `indexedDB`, an entry is a database, and its value
is an object with `version` and `stores`. A store has `keyPath`, `autoIncrement`, `records` (a count)
and `indexes`; an index has `keyPath`, `unique` and `multiEntry`.

A **value** has a `type`:

| `type` | Other fields |
| --- | --- |
| `object` | `members`: a list of `{ "name", "value" }` |
| `array` | `items`: a list of values |
| `encoded` | `value`: the object or list inside a string that contains JSON |
| `string` | `value` |
| `number` | `value`: the number as text, so that no digit is lost |
| `boolean` | `value` |
| `null` | |

Instead of these fields, a value can have `omitted` with the reason: `sensitive`, `uncertain`,
`too-long`, `too-deep`, `too-many` or `unreadable`.

Names in which something was hidden contain `[email]`, `[id]`, `[uuid]` or `[token]`. If that makes
two names equal, the second one gets ` #2`, in the order of the original names. Such entries can be
paired wrongly if keys were added or removed between the snapshots.

## Report, version 1

`examples/planner/regression.json` is a complete example.

| Field | Contents |
| --- | --- |
| `format` | `browser-state-diff/report` |
| `version` | `1` |
| `result` | `differences`, `same`, or `incomplete`: no difference was seen, but not everything was compared |
| `values` | `omitted` or `included` |
| `before`, `after` | `label` and `origin` of the snapshots |
| `areas` | For each area: `complete`, `notes`, `counts` per status, and `entries` |

`entries` has everything except unchanged entries: `name`, `status` (`added`, `removed`, `changed` or
`not-compared`), and `changes` with a `kind`, a `path` such as `reminders.minutesBefore` or
`items[0]["other key"]`, and the values `before` and `after`. Added and removed entries have `before`
or `after` directly.

## Changing a format

The version number grows when an older version of the extension could not read a new file correctly.
Version 1 snapshots must stay readable. The reader refuses files from a newer version, unknown fields
and everything over the limits in `src/core/limits.ts`.
