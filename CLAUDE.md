# In Rotation

A web page that shows Daniel new releases from the 1,000 artists they've played most, popular new
albums from anyone, and the best albums of past years, with song clips on a turntable. It is for
Daniel alone for now. The approved design is in `docs/superpowers/specs/`.

Daniel is learning app development. Explain the structure in plain words as you build.

## Commands

- `npm start` opens the app at http://localhost:4173
- `npm run build` copies the page's files to `dist/`, which is what Render publishes
- `npm test` checks the rules and the service readers, without the network
- `npm run smoke` clicks through the app in a real browser, with saved answers. Needs Playwright.

## What each file does

| File | Job |
| --- | --- |
| `server.js` | Serves the folder at port 4173 |
| `render.yaml` | Hosts `dist/` on Render as a static site, from `main` |
| `index.html`, `css/styles.css` | The empty page, and all styling |
| `js/app.js` | Holds state, connects services to screens |
| `js/check.js` | Runs one full release check |
| `js/rules/` | Pure rules, with no network or page: names and dates, release types, visits, charts, past years, song order |
| `js/services/` | One outside source each: stats.fm, Apple, Last.fm, browser storage, the clip player |
| `js/links.js` | AOTY and Spotify links, and the AOTY window |
| `js/ui/` | One screen each, plus `dom.js`, which builds elements safely |
| `data/critics.json` | Critics' top 10s |
| `tests/`, `tests/smoke/` | Unit tests with saved real answers, and browser tests |

## Rules to keep

- No framework, no build step, no runtime dependencies.
- The online copy is public files with no server, so nothing secret or personal goes in `index.html`, `css/`, `js/` or `data/`.
- A new top-level file or folder the page needs must be added to the `build` script.
- The port stays 4173, because the browser ties saved data to it.
- All stats.fm code lives in `js/services/statsfm.js`. It has no official interface and may change.
- Never fetch AOTY from code. Only open its pages in a window.
- The Last.fm key is entered in the page and kept in the browser. It never goes in code, tests or logs.
- Clips are streamed from Apple. Never download, save or cache audio.
- Show an iTunes badge linking to the album, and "provided courtesy of iTunes", beside clips.
- Text from outside goes on the page with `textContent`, never `innerHTML`.
- Dates are `YYYY-MM-DD` strings. Take the first 10 characters of Apple's dates; never pass them through `Date`.
- Apple allows about 20 lookups a minute. The queue in `js/services/apple.js` keeps to 18.
- An Apple album belongs to the artist row it follows in the answer, not to its own `artistName`.
- Every file starts with a short plain-words comment saying what it does and who uses it.
- Unit tests never touch the network. Services take `fetchFn` as an option.
