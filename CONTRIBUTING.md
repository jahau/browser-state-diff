# Contributing

You need Node.js 22.18 or newer.

```bash
npm ci
npm run lint
npm test                    # core and panel tests
npm run build               # the extension in dist/
npx playwright install --no-shell chromium
npm run test:e2e            # the built extension in real DevTools, without a window
npm run demo                # the demo application, http://127.0.0.1:4180
npm run package             # release/browser-state-diff-<version>.zip and SHA256SUMS
```

The browser tests need Playwright's Chromium, because installed Chrome no longer loads extensions
from the command line. They use the ports 4180, 4182 and 9341.

| Folder | Contents |
| --- | --- |
| `src/core` | Snapshot format, privacy rules, comparison and reports. No browser API. |
| `src/collector` | The code that reads the inspected page |
| `src/panel` | The DevTools panel |
| `examples/planner` | The demo application, a snapshot and reports |

## Rules

1. **Read only.** Nothing that changes the inspected page.
2. **No permissions and no network.** Tests and lint rules check both.
3. **When in doubt, leave it out.** A value goes into a file by default only if it is certainly
   harmless.
4. **Never call values equal that were not compared.**
5. **The same state gives the same bytes.** No time, no random values, no browser version in files.
6. **Saved snapshots keep opening.** If you change the format, follow
   [docs/file-formats.md](docs/file-formats.md).

After a change to a file format or the demo, run `UPDATE_EXAMPLES=1 npm run test:e2e` and review the
changes in `examples/planner`. `npm run demo:media` records the pictures in `docs/media` (needs
FFmpeg), `npm run demo:icons` draws the icons, and `npm run licenses` updates the licence notices.
