# In Rotation

A web page that shows Daniel new releases from the 1,000 artists they've played most, popular new
albums from anyone, and the best albums of each year since 2015. Songs on the turntable play in Daniel's own Spotify app. It is for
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
| `js/rules/` | Pure rules, with no network or page: names and dates, release types, visits, charts, past years, song popularity, where songs sit on a record |
| `js/services/` | One outside source each: stats.fm, Apple, Deezer, Spotify, browser storage, and the player that steers Spotify |
| `js/links.js` | AOTY and Spotify links, and the AOTY window |
| `js/ui/` | One screen each, plus `dom.js`, which builds elements safely, and `parts.js` and `months.js`, which the screens share |
| `data/critics.json` | Critics' top 10s |
| `tests/`, `tests/smoke/` | Unit tests with saved real answers, and browser tests |

## Rules to keep

- No framework, no build step, no runtime dependencies.
- The online copy is public files with no server, so nothing secret or personal goes in `index.html`, `css/`, `js/` or `data/`.
- A new top-level file or folder the page needs must be added to the `build` script.
- The port stays 4173, because the browser ties saved data to it.
- All stats.fm code lives in `js/services/statsfm.js`. It has no official interface and may change.
- Never fetch AOTY from code. Only open its pages in a window.
- No keys or paid services. Last.fm needs a paid plan for a key, so song popularity comes from stats.fm. If Spotify is missing a score for any song on an album, the whole album uses Deezer, so its bars compare. Apple's order only gives stars, when neither has numbers. Never draw a bar from a guess.
- Deezer doesn't allow plain requests from other pages, only its script answers (JSONP). They run in a hidden sandboxed frame in `js/services/deezer.js`. Never load Deezer's script into the page itself.
- The search box looks through Apple's whole catalog. Apple often refuses searches, so Deezer is the backup, and the album is matched to Apple's copy by barcode.
- Songs stay in album order, all showing. Popularity only adds bars and stars.
- Critics' lists are copied by hand from a named source that was read and checked. Never fill a gap from memory.
- My artists, Coming up and All new releases put releases under a hanging sign for each month (`js/ui/months.js`). My artists and All new releases hold three months: this one and the two before. What's new since the last visit stays on top, under New arrivals.
- Albums stand on the walnut shelves. Singles and EPs are small 45s with title cards.
- My artists and All new releases open most popular first, with a Newest choice that the page remembers. On both, albums go by Apple's chart order. Releases that aren't on a chart follow, by the artist's Spotify popularity, from stats.fm. Releases that aren't out yet have their own tab, Coming up, which goes soonest first.
- The turntable (`js/ui/deck.js`) is modeled on a real player, a yellow Pro-Ject Debut EVO 2, at its real proportions. Lengths are millimeters on the real one. The needle lands where the playing song sits on the record.
- All songs play through Spotify, so they count toward Daniel's listening. No Apple clips, and no other source of sound.
- The page is a remote for Daniel's own Spotify app (`js/services/player.js`). Don't switch to Spotify's in-page player (Web Playback SDK) without checking that its songs reach the listening history. A developer reported that they don't.
- Spotify sign-in uses PKCE, with no client secret. The Client ID in `js/services/spotify.js` is public. The sign-in is saved only in the browser, and lasts six months at most.
- Spotify refuses `localhost` as a return address, so sign-in comes back to `127.0.0.1:4173` and the page passes it on to `localhost`.
- Only start music where Spotify is already on, or on the kind of device in use. Never on a TV nobody picked.
- Text from outside goes on the page with `textContent`, never `innerHTML`.
- Dates are `YYYY-MM-DD` strings. Take the first 10 characters of Apple's dates; never pass them through `Date`.
- Apple allows about 20 lookups a minute. The queue in `js/services/apple.js` keeps to 18. What's on screen goes before the release check, newest first, and leaving an album drops its requests. If Apple takes over three seconds, the album shows Deezer's songs and bars until Apple answers.
- Any message about something still loading ends in `dots()` from `js/ui/parts.js`.
- An Apple album belongs to the artist row it follows in the answer, not to its own `artistName`.
- Every file starts with a short plain-words comment saying what it does and who uses it.
- Unit tests never touch the network. Services take `fetchFn` as an option.
