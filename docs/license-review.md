# Dependency and licence review

Reviewed for v0.1.0 on 2026-12-30. Browser State Diff is MIT-licensed. Versions are locked in
`package-lock.json`, and CI runs `npm run licenses -- --check`, which fails if a dependency has a
licence that is not on the list in `scripts/licenses.ts` or if the notices are out of date.

## In the built extension

| Package | Version | Licence |
| --- | --- | --- |
| react | 19.3.1 | MIT |
| react-dom | 19.3.1 | MIT |
| scheduler (used by react-dom) | 0.28.0 | MIT |

Their licence texts are in `THIRD-PARTY-NOTICES.txt`, which is also in the ZIP.

## Development only

The other 244 packages in the lock file are used for building and testing and are not part of the
extension. Their licences are MIT, Apache-2.0, ISC, BSD-2-Clause, BSD-3-Clause, BlueOak-1.0.0,
CC-BY-4.0 (caniuse-lite, browser data) and MPL-2.0 (lightningcss, which processes the CSS). The
copyleft of MPL-2.0 covers changes to lightningcss itself, not its output.

## Demo and pictures

The demo application, its data, the icon and the pictures were made for this repository and are
covered by its MIT licence. The names, the email address and the "token" in the demo are invented.
The pictures show the DevTools of Chromium.
