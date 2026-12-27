# In Rotation Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Build a web page that shows Daniel new releases from their 1,000 most-played artists, popular new albums from anyone, and the best albums of past years, with song clips on a turntable.

**Architecture:** Static page made of plain JavaScript modules, opened through a tiny local server. Rule files are pure functions with no network or page access. Service files each talk to one outside source. Screen files draw from one state object. Everything saved stays in the browser.

**Tech Stack:** HTML, CSS, JavaScript modules, Node 22 (`node --test` and the local server), Playwright for smoke tests only.

**Spec:** `docs/superpowers/specs/2026-12-26-in-rotation-design.md`. Look: `docs/mockup/chosen-look.dc.html` (inline styles in this file are the exact colors, sizes and layout; its `/_blob/` images don't load outside Claude).

## Global Constraints

- No framework, no build step, no runtime dependencies. `package.json` has `"type": "module"` and no `dependencies`.
- Runs at `http://localhost:4173` in a desktop browser. The port is fixed because the browser ties saved data to it.
- All stats.fm code lives in `js/services/statsfm.js`.
- Never fetch AOTY. Only open its pages in a window.
- The Last.fm key is entered in the page and kept in the browser. It never appears in code, tests or logs.
- Clips are streamed from Apple's address. Never download, save or cache audio.
- Beside clips: an iTunes badge linking to the album's `collectionViewUrl`, and the words "provided courtesy of iTunes".
- Colors: cobalt `#1c3fd0`, dark cobalt `#142f9e`, yellow `#ffd23e`, red `#d8321c`, ink `#14162a`, board `#f3f3ee`, pegboard dots `#d5d5cd`.
- Fonts: Shrikhand for the app name, shelf signs and date stickers. Archivo for everything else.
- All text from outside goes on the page with `textContent`, never `innerHTML`.
- Dates are `YYYY-MM-DD` strings in local time. Take the first 10 characters of Apple dates; never pass them through `Date`.
- Every file starts with a two- or three-line comment in plain words saying what it does and who uses it. Daniel is learning app development.
- Unit tests never touch the network. Services take `fetchFn` as an option.

## Review Focus

1. **Titles holding HTML characters**, such as TWICE's real title `<THIS IS FOR> WORLD TOUR FINALE`: shown exactly as written. Test in Task 8.
2. **Opening album B while album A's songs are still loading:** B's songs stay, and A's late answer is ignored. Test in Task 10.
3. **Saved data that is full, blocked or damaged:** the page still works and says it can't remember things. Test in Task 4.
4. **Evening in Los Angeles, when it is already tomorrow in UTC:** an album due tomorrow stays under Coming up. Test in Task 2.
5. **Changing the username during a check:** results from the old name never appear or get saved under the new one. Test in Task 7.

## Decisions the spec left open

- **One release, two artists:** a joint release goes to whichever of Daniel's artists has more plays.
- **Shelves:** 10 releases first, and "Show more" adds 10. The singles rack starts with 14 and adds 28.
- **Songs Last.fm can't match:** ranked songs come first, unmatched ones follow in album order with no bar. If none match, the list stays in album order.
- **Chart requests** use the RSS address, so they don't count toward the 18-a-minute limit on Apple's lookup address.
- **First visit heading:** "The last 90 days".
- **Changing the username** starts a separate memory, so going back to the old name finds it as it was.

## File Structure

| File | Job |
| --- | --- |
| `server.js` | Serves the folder at port 4173 |
| `index.html`, `css/styles.css` | The empty page, and all styling |
| `js/app.js` | Holds state, connects services to screens |
| `js/check.js` | Runs one full release check |
| `js/rules/text.js` | Dates and name matching |
| `js/rules/releases.js` | Release type, reissues, duplicates, window, grouping |
| `js/rules/visits.js` | Visits and what counts as new |
| `js/rules/charts.js` | Merges the genre charts |
| `js/rules/past-years.js` | Ranks a past year |
| `js/rules/songs.js` | Orders songs by popularity |
| `js/services/store.js` | Browser storage |
| `js/services/statsfm.js`, `apple.js`, `lastfm.js` | One outside source each |
| `js/services/player.js` | Plays one clip at a time |
| `js/links.js` | AOTY and Spotify links, and the AOTY window |
| `js/ui/dom.js` | Builds elements safely |
| `js/ui/setup.js`, `wall.js`, `turntable.js`, `all-releases.js`, `best-of.js` | One screen each |
| `data/critics.json` | Critics' top 10s |
| `tests/*.test.js`, `tests/fixtures/`, `tests/smoke/` | Unit tests, saved real answers, browser tests |

## Shared types

```js
/** @typedef {{key:string, name:string, plays:number, rank:number, appleIds:string[]}} Artist
 *  key is the stats.fm artist id as text. */
/** @typedef {{id:string, seenKey:string, artistKey:string|null, artistName:string, title:string,
 *  date:string, type:'album'|'ep'|'single', special:boolean, trackCount:number, genre:string,
 *  explicit:boolean, cover:string, appleUrl:string, copyright:string, plays:number, rank:number|null}} Release
 *  id is Apple's album id, or "statsfm-<id>" when Apple has none. special means reissue, live, remix or DJ mix. */
/** @typedef {{id:string, name:string, artistName:string, number:number, disc:number, seconds:number,
 *  previewUrl:string|null}} Song */
```

---

### Task 1: A page that opens

**Files:**
- Create: `package.json`, `server.js`, `index.html`, `css/styles.css`, `js/app.js`, `CLAUDE.md`, `.gitignore`
- Test: `tests/server.test.js`

**Interfaces:**
- Produces: `createServer(rootDir: string): http.Server` from `server.js`; scripts `npm start`, `npm test` (`node --test "tests/*.test.js"`), `npm run smoke` (`node --test "tests/smoke/*.test.js"`).

- [ ] **Step 1: Write the failing test**

```js
test('serves the page and its scripts with the right types', async () => {
  assert.equal((await get('/')).headers.get('content-type'), 'text/html; charset=utf-8');
  assert.equal((await get('/js/app.js')).headers.get('content-type'), 'text/javascript; charset=utf-8');
});
test('refuses missing files and paths outside the folder', async () => {
  assert.equal((await get('/nope.js')).status, 404);
  assert.equal((await rawGet('/../../etc/passwd')).status, 404); // sent with http.request so the path isn't tidied
  assert.equal((await get('/.git/config')).status, 404);
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, `createServer` not found.
- [ ] **Step 3: Implement `createServer`.** Listen on `127.0.0.1` only. When run directly, listen on 4173 and print the address. If the port is taken, say "In Rotation may already be running. Open http://localhost:4173".
- [ ] **Step 4: Write `index.html`** with the Google Fonts link from the mock-up, `<div id="app">`, and `js/app.js` as a module. Put the colors in `:root` variables in `styles.css`, plus the mock-up's focus outline and reduced-motion rule. `app.js` draws the "In Rotation" header.
- [ ] **Step 5: Write `CLAUDE.md`:** what the app is, the three commands, the file table above, the Global Constraints, and "explain the structure in plain words as you build".
- [ ] **Step 6: Run** `npm test`. Expected: PASS. Run `npm start` and confirm the header shows.
- [ ] **Step 7: Commit** `add the page shell and local server`

### Task 2: Release rules

**Files:**
- Create: `js/rules/text.js`, `js/rules/releases.js`
- Test: `tests/releases.test.js`

**Interfaces:**
- Produces, `text.js`: `localDate(now: Date): string`, `addDays(date: string, days: number): string`, `normalize(text: string): string` (lower case, accents removed, `&` becomes `and`, punctuation and extra spaces removed)
- Produces, `releases.js`: `releaseType(name): 'album'|'ep'|'single'`, `cleanTitle(name): string`, `isSpecial(title): boolean`, `toRelease(appleAlbum: object, artist: Artist|null): Release`, `mergeDuplicates(releases: Release[]): Release[]`, `windowStart(today: string, previousVisitEnd: string|null): string`, `byPlays(a: Release, b: Release): number`

- [ ] **Step 1: Write the failing tests**

```js
test('the local day decides the date', () => {           // run with TZ=America/Los_Angeles
  assert.equal(localDate(new Date('2026-12-27T02:00:00Z')), '2026-12-26');
});
test('normalize', () => {
  assert.equal(normalize('Beyoncé  & JAY-Z!'), 'beyonce and jay z');
});
test('type comes from the end of the name', () => {
  assert.equal(releaseType('Tom and Jerry - Single'), 'single');
  assert.equal(releaseType('Blue - EP'), 'ep');
  assert.equal(releaseType('Dream Fatigue'), 'album');
  assert.equal(cleanTitle('Tom and Jerry - Single'), 'Tom and Jerry');
});
for (const title of ['Stoney (10 Year Anniversary)', 'Christmas in the City (Deluxe)', 'Live From The Great Divide',
  'the eternal sunshine tour live', 'The Divine Feminine Live', 'ODYSSEY (Remixes)', 'Head Trip (DJ Mix)',
  'Abbey Road (Remastered)', 'Supercycle (Live)'])
  test(`special: ${title}`, () => assert.equal(isSpecial(title), true));
for (const title of ['Dream Fatigue', 'Live Forever', 'Long Live', 'Alive', 'Olive', 'How to Live'])
  test(`not special: ${title}`, () => assert.equal(isSpecial(title), false));
test('clean and explicit copies merge, keeping explicit', () => {
  const merged = mergeDuplicates([make({ id: '1', explicit: false }), make({ id: '2', explicit: true })]);
  assert.deepEqual(merged.map(r => r.id), ['2']);
});
test('same title on another date stays separate', () => { /* two dates in, two out */ });
test('one album under two artists goes to the one with more plays', () => {
  const merged = mergeDuplicates([make({ id: '1', artistKey: 'b', plays: 5 }), make({ id: '1', artistKey: 'a', plays: 90 })]);
  assert.deepEqual(merged.map(r => r.artistKey), ['a']);
});
test('the window is 90 days, stretches to the last visit, and stops at a year', () => {
  assert.equal(windowStart('2026-12-26', null), '2026-09-27');
  assert.equal(windowStart('2026-12-26', '2026-12-20'), '2026-09-27');
  assert.equal(windowStart('2026-12-26', '2026-06-01'), '2026-06-01');
  assert.equal(windowStart('2026-12-26', '2024-01-01'), '2025-12-26');
});
test('Apple dates are not shifted', () => {
  assert.equal(toRelease({ ...apple, releaseDate: '2027-02-19T08:00:00Z' }, artist).date, '2027-02-19');
});
```

- [ ] **Step 2: Run** `npm test`. Expected: FAIL, modules not found.
- [ ] **Step 3: Implement both files.** `isSpecial` rules: the words anniversary, deluxe, expanded, reissue, remaster(ed), remix(es/ed) or "DJ mix" anywhere; "live" in brackets; "live" followed by at, from, in or on; or a title ending in "live", except "long live" and "to live". `seenKey` is `normalize(artistName)|normalize(title)|type`. `mergeDuplicates` matches on the same `id`, or the same `seenKey` and date. `cover` is `artworkUrl100` with `100x100` replaced by `600x600`. `explicit` is `collectionExplicitness === 'explicit'`.
- [ ] **Step 4: Run** `TZ=America/Los_Angeles npm test`, then `TZ=UTC npm test` with the first test skipped when TZ isn't Los Angeles. Expected: PASS both times.
- [ ] **Step 5: Commit** `add release rules`

### Task 3: Visits and what counts as new

**Files:**
- Create: `js/rules/visits.js`
- Test: `tests/visits.test.js`

**Interfaces:**
- Consumes: `Release`, `byPlays`
- Produces: `VISIT_GAP_MS = 6 * 60 * 60 * 1000`; `beginVisit(visit: Visit|null, now: number): Visit` where `Visit = {id: number, lastUsed: number, previousEnd: number|null}`; `recordFound(found: Found, releases: Release[], visitId: number, today: string): Found` where `Found = {[seenKey]: {visit: number, out: boolean}}`; `groupReleases(releases, found, visitId, today, show: {album, ep, single: boolean}): {fresh, earlier, coming, singles: {fresh, earlier}, special: {items, newCount}, newCounts: {album, ep, single}}`

- [ ] **Step 1: Write the failing tests**

```js
test('a visit lasts until six hours without use', () => {
  const first = beginVisit(null, T);
  assert.deepEqual(first, { id: 1, lastUsed: T, previousEnd: null });
  assert.equal(beginVisit(first, T + 5.9 * HOUR).id, 1);
  assert.deepEqual(beginVisit(first, T + 6 * HOUR), { id: 2, lastUsed: T + 6 * HOUR, previousEnd: T });
});
test('an album is new only in the visit that found it', () => {
  let found = recordFound({}, [album], 1, TODAY);
  found = recordFound(found, [album], 2, TODAY);
  assert.equal(found[album.seenKey].visit, 1);
});
test('an upcoming album becomes new again once it is out', () => {
  let found = recordFound({}, [{ ...album, date: '2026-12-30' }], 1, '2026-12-26');
  found = recordFound(found, [{ ...album, date: '2026-12-30' }], 2, '2026-12-30');
  assert.deepEqual(found[album.seenKey], { visit: 2, out: true });
});
```

Also assert, one test each: `recordFound` returns a new object; future dates go to `coming`, soonest first; every other group sorts by plays, highest first; EPs and singles go to `singles`; a special release of any type goes only to `special`; a type switched off leaves the groups but still counts in `newCounts`; switching it on puts older ones in `earlier`.

- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Upcoming EPs and singles go to `coming` too.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `add visit and newness rules`

### Task 4: Saving in the browser

**Files:**
- Create: `js/services/store.js`
- Test: `tests/store.test.js`

**Interfaces:**
- Produces: `createStore(storage: Storage): {settings, saveSettings(patch), person(username): PersonStore, working(): boolean}`. `settings` is `{username, lastfmKey, show: {album, ep, single}}` with all three shown by default. `PersonStore` has `get(name, fallback)` and `set(name, value)` for `visit`, `found`, `hidden`, `artists`, `results`, `artistIds`. `cache(name, maxAgeMs): {get(key), set(key, value)}` covers song counts and charts.

- [ ] **Step 1: Write the failing tests:** settings survive a second `createStore` on the same storage; two usernames never share data, and the name ignores upper and lower case; a damaged value (`"{oops"`) returns the fallback; when `setItem` throws, values still work until the page closes and `working()` is `false`; when reading `storage` throws, the same; `cache` returns `null` once `maxAgeMs` has passed.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement** with every key starting `in-rotation:`. When storage is full, drop the caches and try once more before giving up.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `save settings and history in the browser`

### Task 5: Reading stats.fm

**Files:**
- Create: `js/services/statsfm.js`, `tests/fixtures/statsfm-artists.json`, `tests/fixtures/statsfm-albums.json`
- Test: `tests/statsfm.test.js`

**Interfaces:**
- Produces: `createStatsfm({fetchFn}): {checkUser(username), topArtists(username): Promise<Artist[]>, topAlbums(username): Promise<PlayedAlbum[]>}`; `PlayedAlbum = {id, title, artistName, plays, date, cover, appleIds: string[], trackCount}`; `StatsfmError` with `reason: 'not-found'|'private'|'down'`

- [ ] **Step 1: Save fixtures:** the first 10 items of each real answer for `dchenex`, keeping only the fields used. No profile image.

  Addresses, from `https://api.stats.fm/api/v1`: `/users/{name}`, `/users/{name}/top/artists?range=lifetime&limit=500&offset=0` (then 500), `/users/{name}/top/albums?range=lifetime&limit=500&offset=0` (then 500, 1000, 1500).
- [ ] **Step 2: Write the failing tests:** artists map to `{key: '23626', name: 'John Mayer', plays: 4834, rank: 1, appleIds: ['79888910', '472054']}`; a missing `externalIds` or `appleMusic` gives `[]`; a short first page stops the paging; status 404 gives `not-found`; `privacySettings.profile` or `.topArtists` false gives `private`; status 500, a network failure and a non-JSON answer give `down`; the username is encoded in the address; album dates come from the `releaseDate` milliseconds read as UTC (1471651200000 is `2016-08-20`).
- [ ] **Step 3: Run** `npm test`. Expected: FAIL.
- [ ] **Step 4: Implement.**
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `read listening history from stats.fm`

### Task 6: Reading Apple's catalog

**Files:**
- Create: `js/services/apple.js`, `tests/fixtures/apple-albums.json`, `tests/fixtures/apple-songs.json`
- Test: `tests/apple.test.js`

**Interfaces:**
- Consumes: `Artist`, `Release`, `Song`, `toRelease`, `normalize`
- Produces: `createApple({fetchFn, sleep, now}): {releasesFor(artists: Artist[], since: string): Promise<Release[]>, findArtist(name): Promise<string|null>, album(id): Promise<{release: Release, songs: Song[]}|null>, albumsById(ids): Promise<Release[]>, findAlbum(artistName, title): Promise<string|null>}`; `AppleError`

- [ ] **Step 1: Save fixtures** from `https://itunes.apple.com/lookup?id={ids}&entity=album&limit=10&sort=recent` for Rex Orange County and Dominic Fike, and `lookup?id=6806315557&entity=song&limit=200`.
- [ ] **Step 2: Write the failing tests:**
  - A release belongs to the artist entry it follows in the answer, even when its own `artistName` is a joint one.
  - Releases dated before `since` are dropped, and a newer one after an old one is kept.
  - An artist whose 10 results are all on or after `since` is asked for again alone with `limit=200`.
  - Songs drop the album row, sort by disc then number, turn `trackTimeMillis` into seconds, and give `previewUrl: null` when missing.
  - `findArtist` returns the first result whose normalized name is equal, else `null`. `findAlbum` needs both names equal after `normalize` and `cleanTitle`.
  - No more than 18 requests start in any 60 seconds, and no more than 3 run at once.
  - A waiting `album()` request goes ahead of waiting check requests.
  - Status 403, status 429, a network failure and a non-JSON answer are each tried again after 5 seconds, then 15, then throw `AppleError`.
- [ ] **Step 3: Run** `npm test`. Expected: FAIL.
- [ ] **Step 4: Implement.** One queue inside `createApple` covers every lookup and search. Tests pass a fake `sleep` and `now`, so none of them wait.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `read releases and songs from Apple's catalog`

### Task 7: The release check

**Files:**
- Create: `js/check.js`
- Test: `tests/check.test.js`

**Interfaces:**
- Consumes: `createStatsfm`, `createApple`, `PersonStore`, `beginVisit`, `recordFound`, `windowStart`, `mergeDuplicates`
- Produces: `createChecker({statsfm, apple, store, now, onUpdate}): {start({username, force}): Promise<void>, retry(): Promise<void>, stop()}`. `onUpdate` receives `CheckState = {status: 'running'|'done'|'failed', checked: number, total: number, releases: Release[], found: Found, visit: Visit, unchecked: Artist[], unmatched: string[], savedArtistsFrom: number|null, error: StatsfmError|null}`.

- [ ] **Step 1: Write the failing tests**, using fake services:
  - 250 Apple IDs go out as three batches, most-played first. An artist's IDs stay in one batch, so a batch may hold slightly fewer than 100.
  - `onUpdate` fires after each batch with the releases so far.
  - Artists with no Apple ID are searched by name after every batch, and the answer is saved in `artistIds`: a match for good, a miss for 30 days. Misses are listed in `unmatched`.
  - A failed batch leaves its artists in `unchecked`, the rest still arrive, and `retry()` asks only for those.
  - An album from an artist checked for the first time in visit 2 counts as new in visit 2.
  - stats.fm down with a saved artist list: the check runs and `savedArtistsFrom` holds the save time. With none, `status` is `failed`.
  - `not-found` and `private` never use the saved list.
  - Results under an hour old are reused without requests, unless `force`, or `unchecked` isn't empty.
  - A second `start` for the same name while one runs joins it.
  - `start` with another name stops the first. Late answers for the old name never reach `onUpdate` or that name's saved data.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** `start` calls `beginVisit` first, so "Check again" on a page left open overnight begins a new visit. `app.js` also updates `lastUsed` when the page is hidden. Save `found` and `results` after every batch, so closing the page midway loses nothing.
- [ ] **Step 4: Run** `npm test`. Expected: PASS.
- [ ] **Step 5: Commit** `run the full release check`

### Task 8: The wall

**Files:**
- Create: `js/ui/dom.js`, `js/ui/setup.js`, `js/ui/wall.js`, `tests/smoke/helpers.js`, `tests/smoke/wall.test.js`
- Modify: `js/app.js`, `css/styles.css`

**Interfaces:**
- Consumes: `createChecker`, `groupReleases`, `createStore`
- Produces: `h(tag, props, ...children): HTMLElement` (text children use `textContent`); `replaceContent(root, node)`, which keeps the scroll position and returns focus to the element with the same `data-key`; `cover(release, {size, sticker, onPick}): HTMLElement`; `shelf({title, releases, first, step, onPick}): HTMLElement`; `renderWall(state, actions): HTMLElement`; `openPage(routes): Promise<{page, close}>` for smoke tests, which starts the server and answers every outside address from fixtures, failing the test on any address not listed.

- [ ] **Step 1: Write the failing smoke tests:**
  - First run asks for a stats.fm username. After it, the wall shows and a reload doesn't ask again.
  - An unknown name says "stats.fm has no one called …". A private one says how to make it public: stats.fm, Settings, Privacy, turn on Profile and Top artists.
  - The first visit has one group headed "The last 90 days". The next visit has "New arrivals" and "Earlier and coming up".
  - A release titled `<THIS IS FOR> WORLD TOUR FINALE` shows exactly that text.
  - Turning Singles off hides them, shows "Singles (2 new)" and survives a reload.
  - The reissues button is closed at first and shows its count, with the new count when there is one.
  - "Show more" adds 10 releases and keeps focus and scroll.
  - A failed batch shows "100 artists weren't checked" with a "Try again" button.
  - With nothing new, the page says "Nothing new since your last visit" above the earlier albums.
  - When saving is blocked, a line says the page can't remember this visit.
- [ ] **Step 2: Run** `npm run smoke`. Expected: FAIL. If Playwright is missing, `helpers.js` says "Run: npm install --no-save playwright && npx playwright install chromium".
- [ ] **Step 3: Implement from the mock-up:** cobalt header with folder tabs, pegboard background, shelves, date stickers, yellow singles rack, reissues button. Above the shelves put the username with "change", "Checked 600 of 1,000 artists", "Check again", and the three switches. At the bottom put the "Hidden artists" list with "Show again" buttons, and the unmatched artist names. The other two tabs are hidden until Tasks 11 and 12.
- [ ] **Step 4: Run** `npm test && npm run smoke`. Expected: PASS. Compare a 1280 by 900 screenshot with the mock-up.
- [ ] **Step 5: Commit** `show releases on the record shop wall`

### Task 9: Songs, popularity and clips

**Files:**
- Create: `js/services/lastfm.js`, `js/services/player.js`, `js/rules/songs.js`, `js/links.js`
- Test: `tests/songs.test.js`, `tests/lastfm.test.js`, `tests/player.test.js`, `tests/links.test.js`

**Interfaces:**
- Produces: `createLastfm({fetchFn, cache}): {listeners(songs: Song[], key: string): Promise<Map<string, number>>}`, throwing `LastfmError` with `reason: 'bad-key'|'down'`; `rankSongs(songs, counts): {songs: (Song & {share: number|null})[], ranked: boolean, tooNew: boolean}` where `share` is 0 to 1 of the top song; `createPlayer(audio: HTMLAudioElement): {toggle(song), stop(), onChange(fn)}` reporting `{songId: string|null, failed: boolean}`; `spotifyLink(release)`, `aotyLink(release)`, `aotyYearLink(year)`, `openBeside(url)`

- [ ] **Step 1: Write the failing tests**

```js
test('most listened songs come first, unmatched ones last in album order', () => {
  const r = rankSongs(songs('a', 'b', 'c', 'd'), new Map([['b', 50], ['c', 200]]));
  assert.deepEqual(r.songs.map(s => [s.id, s.share]), [['c', 1], ['b', 0.25], ['a', null], ['d', null]]);
});
test('under 100 listeners is too new to rank', () => {
  const r = rankSongs(songs('a', 'b'), new Map([['b', 99]]));
  assert.deepEqual([r.tooNew, r.ranked, r.songs[0].id], [true, false, 'a']);
});
test('exactly 100 listeners is ranked', () => { /* tooNew false, 'b' first */ });
```

  Also: with no counts the order is unchanged and `tooNew` is false. Last.fm strips "(feat. …)" and "[feat. …]" from names, sends `autocorrect=1`, runs 5 requests at a time, reads `track.listeners` as a number, treats error 6 as unmatched, error 10 as `bad-key` and all requests failing as `down`, and uses counts under a day old. The player stops the first clip when a second starts, stops when the same one is pressed, resets at the end of a clip, reports `failed` when a clip won't load, and ignores songs with no clip. Links encode `&`, `?` and quotes.
- [ ] **Step 2: Run** `npm test`. Expected: FAIL.
- [ ] **Step 3: Implement.** Last.fm address: `https://ws.audioscrobbler.com/2.0/?method=track.getInfo&format=json`. Spotify link: `https://open.spotify.com/search/{artist title}/albums`. `openBeside` opens a window named `aoty` on the right half of the screen, clears its `opener`, and falls back to a new tab if the browser blocks it.
- [ ] **Step 4: Confirm the AOTY address.** Ask Daniel to click `https://www.albumoftheyear.org/search/?q=brat` and a year list link in their own browser. Don't fetch either from code. Put the confirmed forms in `links.js`.
- [ ] **Step 5: Run** `npm test`. Expected: PASS.
- [ ] **Step 6: Commit** `rank songs, play clips and link out`

### Task 10: The turntable

**Files:**
- Create: `js/ui/turntable.js`, `tests/smoke/turntable.test.js`
- Modify: `js/app.js`, `css/styles.css`

**Interfaces:**
- Consumes: `apple.album`, `createLastfm`, `rankSongs`, `createPlayer`, `links.js`
- Produces: `openAlbum(release: Release, shelf: Release[], line?: string)` in `app.js`, used by all three tabs; `renderTurntable(state, actions): HTMLElement`

- [ ] **Step 1: Write the failing smoke tests:**
  - Picking a cover shows the turntable with the cover as the label, the details line, "You've played … times. Your #…" and the copyright line.
  - Songs show at once in album order, then reorder with bars when Last.fm answers, while a playing song keeps playing.
  - With no Last.fm key, a line offers to add one, with a link to `https://www.last.fm/api/account/create`. A wrong key says so and leaves the clips working.
  - An album under 100 listeners says "too new to rank".
  - Playing sets the record spinning and moves the arm. With reduced motion, neither moves.
  - A song with no clip has a disabled button. An album Apple doesn't have says "no clips" and keeps the AOTY and Spotify links.
  - Opening A, then B before A answers, shows only B's songs.
  - The iTunes badge, its album link and "provided courtesy of iTunes" show whenever there are clips.
  - "Back to the wall" stops the clip and returns to the same scroll position with the picked cover focused. The browser's Back button does the same.
  - "Not my artist" returns to the wall without that artist, and "Show again" brings them back. It doesn't show when `artistKey` is `null`.
  - If Apple doesn't answer, the page says so with a "Try again" button.
- [ ] **Step 2: Run** `npm run smoke`. Expected: FAIL.
- [ ] **Step 3: Implement from the mock-up's turntable view.** Show 5 songs first, with "Show all 12 songs". Compare the album id when each answer arrives, and drop answers for another album.
- [ ] **Step 4: Run** `npm test && npm run smoke`. Expected: PASS. Compare a screenshot with the mock-up.
- [ ] **Step 5: Commit** `open albums on the turntable`

### Task 11: All new releases tab

**Files:**
- Create: `js/rules/charts.js`, `js/ui/all-releases.js`, `tests/fixtures/chart-hiphop.json`, `tests/smoke/all-releases.test.js`
- Modify: `js/services/apple.js`, `js/app.js`, `css/styles.css`
- Test: `tests/charts.test.js`

**Interfaces:**
- Consumes: `Artist`, `openAlbum`, `shelf`, the store's `cache`
- Produces: `GENRES: {id: number, name: string}[]`; `apple.chart(genreId: number|null): Promise<Release[]>`; `mergeCharts({overall: Release[], genres: Map<number, Release[]>}, today, artists): Release[]`; `chartShelves(releases, today): {week, popular, more}`

- [ ] **Step 1: Write the failing tests:**
  - A chart entry maps to a `Release` with id `6849331106`, title "Money In The Bank, Pt. 6", artist "Lloyd Banks", date `2026-12-18`, 17 songs, and its 170-pixel cover address resized to 600. A chart with one entry, where Apple sends an object and not a list, still works. A chart with none gives `[]`.
  - Merging keeps the overall chart's order, then sorts the rest by best genre position, with ties broken by newer date then title.
  - Albums over 90 days old, future ones, EPs, singles and `special` titles are left out.
  - An album by one of Daniel's artists carries their `artistKey`, plays and rank, matched on `normalize(name)`. Others have `artistKey: null`.
  - `week` is the last 7 days including today, `popular` is the next 10 in order, `more` is the rest. No album is in two.
- [ ] **Step 2: Write the failing smoke tests:** no chart request goes out before the tab is opened; reopening it the same day sends none; picking Jazz shows only Jazz in that chart's order; if one chart fails the rest show and the line names the missing genre; the page says "Popular new albums from Apple's charts, not every release."
- [ ] **Step 3: Run** `npm test && npm run smoke`. Expected: FAIL.
- [ ] **Step 4: Implement.** Address: `https://itunes.apple.com/us/rss/topalbums/limit=200/genre={id}/explicit=true/json`, without the genre part for the overall chart. Four at a time. Genres: Pop 14, Hip-Hop 18, Alternative 20, Rock 21, Electronic 7, R&B 15, Country 6, Jazz 11, Dance 17, Latin 12, K-Pop 51, Metal 1153, Singer/Songwriter 10, Classical 5, Soundtrack 16. Failed charts aren't cached, so the next opening tries only those.
- [ ] **Step 5: Run** `npm test && npm run smoke`. Expected: PASS.
- [ ] **Step 6: Commit** `add the all new releases tab`

### Task 12: Best of past years tab

**Files:**
- Create: `data/critics.json`, `js/rules/past-years.js`, `js/ui/best-of.js`, `tests/smoke/best-of.test.js`
- Modify: `js/app.js`, `css/styles.css`
- Test: `tests/past-years.test.js`, `tests/critics-data.test.js`

**Interfaces:**
- Consumes: `statsfm.topAlbums`, `apple.albumsById`, `apple.findAlbum`, `openAlbum`
- Produces: `yearsOffered(today): number[]` (last year down to 2015); `myRanking(albums: PlayedAlbum[], year): PlayedAlbum[]` (top 10); `playsFor(albums: PlayedAlbum[], artistName, title): number`; `playedToRelease(album: PlayedAlbum): Release`, using the first Apple id or `statsfm-<id>`. `critics.json` is `{poll, years: {"2024": {source: url, albums: [{rank, artist, title, appleId: string|null}]}}}`.

- [ ] **Step 1: Write the failing data test:** years are exactly 2018 to 2024; each has ranks 1 to 10 once and an `https` source; every `appleId` is digits or `null`; no id repeats within a year.
- [ ] **Step 2: Fill `critics.json`.** Take 2018 to 2021 from yearendlists.com's Uproxx Music Critics Poll pages, and compare with Uproxx's own pages where they still exist. Use these for the rest, in rank order:
  - **2024:** Charli xcx, BRAT; Kendrick Lamar, GNX; Doechii, Alligator Bites Never Heal; MJ Lenderman, Manning Fireworks; Waxahatchee, Tigers Blood; Beyoncé, COWBOY CARTER; Tyler, The Creator, CHROMAKOPIA; Cindy Lee, Diamond Jubilee (`null`); The Cure, Songs Of A Lost World; Sabrina Carpenter, Short n' Sweet
  - **2023:** boygenius, the record; Olivia Rodrigo, GUTS; Wednesday, Rat Saw God; Sufjan Stevens, Javelin; Caroline Polachek, Desire, I Want to Turn Into You; SZA, SOS; Mitski, The Land Is Inhospitable and So Are We; billy woods & Kenny Segal, Maps; Kelela, Raven; Lana Del Rey, Did you know that there's a tunnel under Ocean Blvd
  - **2022:** Beyoncé, RENAISSANCE; Big Thief, Dragon New Warm Mountain I Believe In You; Kendrick Lamar, Mr. Morale & The Big Steppers; The Weeknd, Dawn FM; Wet Leg, Wet Leg; Alvvays, Blue Rev; Alex G, God Save the Animals; ROSALÍA, MOTOMAMI; Bad Bunny, Un Verano Sin Ti; Ethel Cain, Preacher's Daughter

  Find each Apple id once by hand or with a throwaway script, and check that artist and title match.
- [ ] **Step 3: Write the failing rule tests:** `yearsOffered('2026-12-26')` starts at 2025 and ends at 2015; `myRanking` keeps only that year, adds up plays for the same normalized artist and title, sorts by plays and returns at most 10; `playsFor` returns 0 when there is no match.
- [ ] **Step 4: Write the failing smoke tests:** the tab opens on last year; 2025 opens on My ranking and says no 2025 critics' list was found; 2024 offers both; No. 1 is large and 2 to 10 are rows; picking one opens the turntable with "No. 3 in the 2024 critics poll" and that year's ten on the shelf; an out-of-date Apple id falls back to a search by artist and title; Diamond Jubilee shows a plain cover and "no clips"; the poll is credited with a link to its source; an "AOTY's 2024 list" link shows.
- [ ] **Step 5: Run** `npm test && npm run smoke`. Expected: FAIL on the new tests, PASS on the data test.
- [ ] **Step 6: Implement.** Albums load the first time the tab opens and are kept for a day. If stats.fm is down, the critics' lists still work.
- [ ] **Step 7: Run** `npm test && npm run smoke`. Expected: PASS.
- [ ] **Step 8: Commit** `add the best of past years tab`

### Task 13: Try it for real

**Files:**
- Modify: `README.md`, and any file a real run shows to be wrong

- [ ] **Step 1: Run the whole app** with the username `dchenex` and no fake answers. Check: all 1,000 artists finish; Rex Orange County's "Dream Fatigue" (6 Nov 2026) shows if it is still inside 90 days; a clip plays; all three tabs load.
- [ ] **Step 2: Time it.** The first albums should show within 15 seconds and the 11 batches finish within 60. If not, report the numbers before changing batch sizes.
- [ ] **Step 3: Read Last.fm's API terms** at `https://www.last.fm/api/tos` in a browser. Add any credit they ask for beside the popularity bars.
- [ ] **Step 4: Write `README.md`** for Daniel: install Node 22, `npm start`, open the address, get a Last.fm key, what each folder does, and how to add a critics' year.
- [ ] **Step 5: Run** `npm test && npm run smoke`. Expected: PASS.
- [ ] **Step 6: Commit** `document how to run In Rotation`
