# Browser storage comparison

**Differences found.**

- Before: `Correct migration` from `http://127.0.0.1:4180`
- After: `Migration with a bug` from `http://127.0.0.1:4180`
- Stored values are left out, except simple settings such as `true`, `42` and `dark`.

| Area | Added | Removed | Changed | Not compared | Unchanged |
| --- | ---: | ---: | ---: | ---: | ---: |
| localStorage | 0 | 0 | 1 | 2 | 1 |
| sessionStorage | 0 | 0 | 0 | 0 | 1 |
| IndexedDB structure | 0 | 0 | 1 | 0 | 0 |

## localStorage

### Not compared: `planner.authToken`

- value not compared: sensitive, not collected

### Not compared: `planner.draft:[email]`

- value not compared: sensitive, not collected

### Changed: `planner.settings`

- `reminders.minutesBefore` changed: `15` → `"15"`
- `weekStart` removed: `text (value left out)`

## IndexedDB structure

### Changed: `planner`

- `stores.tasks.indexes.byDue` removed: `object with 3 keys`
- `stores.tasks.records` changed: `4` → `3`
