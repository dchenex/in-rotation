# In Rotation design

**Changed on 26 December 2026, after Daniel tried the beta.** These replace what the sections below say:

- My artists and All new releases open with the most popular first, because newest first buried the bigger releases. A “Newest” choice sorts by date, and the page remembers the pick. Both go by Apple’s charts. On My artists, releases that aren’t on a chart follow, by how popular the artist is on Spotify, which stats.fm gives with the artist list. Coming up is soonest first.
- Releases stand under a hanging sign for each month, newest month first, and soonest first on Coming up. My artists and All new releases hold three months: this one and the two before. That replaces the 90 days below. After the first visit, what’s new since the last one goes on top, under “New arrivals”.
- Singles and EPs are small 45s with a jukebox title card, so they look nothing like the albums.
- A search box in the header finds any album ever released, from Apple’s catalog, with Deezer as the backup.
- Every song gets a popularity bar: Spotify’s score from stats.fm, or Deezer’s for the whole album when Spotify is missing any. An album’s first day can have neither.
- An album shows all its songs, in album order. Popularity adds a bar (Spotify’s score, from stats.fm) and stars (the top songs). It no longer sorts them.
- The third tab is now “Best by year” and includes this year. Critics’ lists cover 2015 on: Pazz & Jop to 2017, Uproxx to 2024, then Metacritic’s average scores.
- One Apple link per album: the iTunes badge when there are clips, otherwise Apple Music.
- Last.fm is gone, because its keys now need a paid plan. When stats.fm has no scores, which is usual for new albums, the stars go by the order Apple lists the artist’s songs.

Approved by Daniel on 26 December 2026. Copy of the [design doc](https://claude.ai/artifact/HiGBLHhWs7y5YRazbnoqj5).

In Rotation is a web page that shows Daniel the new albums, EPs and singles from the 1,000 artists they’ve played most, including ones they haven’t played in years. Two more tabs show popular new albums from any artist and the best albums of past years. Daniel can hear an album’s most popular songs on the page, open it in Spotify, and read its reviews and song ratings on Album of the Year (AOTY).

## What it’s for

Daniel wants more detail than Spotify’s Release Radar, and coverage of older favorites as well as current ones. The first version is for Daniel alone. Opening it to other people is set aside for now.

**Goals**

- Opening the page answers one question: what have my artists put out since I last looked?
- The most-played artists come first, and results appear as they’re found.
- Older favorites count, because the artist list comes from Daniel’s full history on stats.fm.
- Daniel can judge the sound of an album in about a minute, by hearing its most popular songs.

**Left out of the first version**

- Spotify sign-in and saving albums to the Spotify library
- AOTY ratings inside In Rotation (see Song ratings from AOTY)
- Alerts, or any checking while the page is closed
- Accounts, and syncing between devices

**It has failed if** it misses an album by one of the top 1,000 artists that Apple’s catalog lists, or if real new albums get buried under reissues and singles. Matching Release Radar song for song is not a goal.

## What Daniel sees

The page looks like a record shop: a wall of covers to browse, then a big turntable to listen at. Daniel chose this “Wall, then the turntable” look on 26 December 2026. The [mock-up](https://claude.ai/artifact/LT5jW8Jm7D7xGXeszZAnZc) shows it on the page called “Chosen look”. Daniel is happy with its colors and turntable.

**The wall**

- Records lean on walnut shelves, each a flat card sleeve with the vinyl peeking out. The date is on a paper card in a brass frame, centered on the shelf edge, so nothing covers the art. Daniel asked for this on 27 December 2026.
- Below them, a smaller shelf holds earlier albums. Releases that aren’t out yet have their own tab, “Coming up”, soonest first, with the same type picker. Daniel asked for the tab on 27 December 2026.
- A closed button opens the reissues, live albums and remixes.
- Each shelf starts with a few rows, most-played artists first, and a “Show more” button. This keeps a full first visit readable.
- The top of the page has the username with a “change” link, the check’s progress, the “Check again” button and one picker: All, Albums, EPs or Singles.

**The turntable**

- Picking an album, EP or single replaces the wall with a big turntable. The cover becomes the record’s label.
- The turntable is a simplified drawing of a real one, the Pro-Ject Debut EVO 2 in yellow, at its real proportions. Daniel chose it on 27 December 2026 from a [mock-up](https://claude.ai/artifact/CCTgk74EN8MWVpo4M5PJU2) of three real players, because the first turntable “needs to represent something real”.
- Beside it are the songs, with play buttons and popularity bars, and the AOTY, Spotify and Apple Music links. The iTunes badge and credit sit with the songs.
- Thin rings on the record separate the songs. Playing a clip spins the record and moves the arm to that song. Both stay still when the device asks for reduced motion.
- The other albums stay on a shelf below, and “Back to the wall” returns to the same spot.

**The style:** cobalt blue, white pegboard, yellow and red. The app name and shelf signs use the Shrikhand font, which Daniel picked for now. Everything else uses Archivo. Both are free on Google Fonts.

**The rules behind it**

- **Order:** each group is sorted by how often Daniel has played the artist. Coming up is sorted by date.
- **Details:** the wall shows the cover, artist, title and date. The turntable adds track count, genre, explicit mark, Daniel’s play count, the artist’s rank, the copyright line and “Not my artist”.
- **EPs and singles show by default,** under the albums in each group and on their own shelves. Of about 890 releases found in the 90-day test, 645 were singles, so mixing them in would bury the albums. The picker shows one type at a time, with a count for each, and starts on All at every visit.
- **Reissues, live albums, remixes and DJ mixes** sit in a closed group at the bottom, picked out by words in the title such as “Anniversary”, “Deluxe” or “Live”. This is a best guess, so nothing is ever removed, only moved.
- **“Not my artist”** on an album hides that artist. stats.fm sometimes ties two artists with the same name together: the test showed an album by a different Lawrence. A small “Hidden artists” list undoes it.
- **First visit:** there is no last visit yet, so everything from the last 90 days appears as one group.
- **Nothing new:** the page says so and shows the earlier albums.

## All new releases tab

A second tab shows popular new albums from any artist, whether or not Daniel listens to them. Daniel asked for the tab on 26 December 2026. Its layout and source below are proposals.

- **Tabs:** “My artists”, “Coming up”, “All new releases” and “Best by year” sit at the top of the page like folder tabs. The page opens on My artists.
- **Layout:** genre buttons, then a set of shelves for each month.
- **Turntable:** albums open on the same turntable. It shows Daniel’s play count when the artist is in their top 1,000.
- **Source:** Apple’s public album charts, one for each of 15 genres plus the overall chart, merged and limited to the last 90 days. A test of the 15 genre charts found 186 different albums released since 10 October 2026.
- **Order:** albums on the overall chart come first, in chart order. The rest follow by their best position on any genre chart. Picking a genre uses that genre’s own order.
- **When it loads:** only when Daniel opens the tab, and at most once a day, because it takes 16 requests.
- **Limit:** it finds new albums popular enough to chart, not every release, and it has no upcoming albums or singles. The tab says so in one line.
- **If some charts fail to load:** show the rest and name the missing genres.

## Best of past years tab

A third tab ranks the best albums of an earlier year. Daniel asked for it, with rankings, on 26 December 2026. The two rankings and the layout below are proposals.

- **Layout:** pick a year, then one of two top 10 lists. No. 1 is large and 2 to 10 are rows. Picking an album opens the turntable, with that year’s list on the shelf below.
- **Critics’ ranking:** the Uproxx Music Critics Poll, a yearly vote by music critics. Top 10s were found for 2018 to 2024, and none for 2025. The 2023 and 2024 lists come from Uproxx’s own pages. Earlier years come from yearendlists.com, a secondary source, so check them against Uproxx where possible.
- **My ranking:** the albums released that year that Daniel has played most, from stats.fm. Their top 2,000 albums include roughly 64 to 125 for each year from 2015 to 2025. This list works for 2025 too.
- **Years offered:** 2015 to last year. A year with no critics’ list opens on My ranking and says why.
- **How it is stored:** finished years don’t change, so the critics’ lists ship as a small file in the app, with Apple’s album IDs and a credit to the poll. Adding a year means adding to that file.
- **AOTY:** its yearly lists are linked, not copied, because it blocks automated reading.
- **Albums that don’t match:** some Apple IDs on stats.fm are out of date, so look those up by artist and title. If Apple doesn’t have the album, the turntable says “no clips” and keeps the other links. Cindy Lee’s Diamond Jubilee is one example.

## Hearing an album

Opening an album lists its songs with the most popular first. Each song has a play button for Apple’s 30-second clip, and starting one stops any other.

- **Changed 2026-12-27:** songs now play in full through Daniel’s own Spotify app, so they count as listening. Apple’s clips and the iTunes badge are gone, and the notes on clips here are history.
- **Clips:** Apple’s catalog listed a clip for all 27 songs on the two albums tested. Apple’s rules say clips must be streamed and not saved, and shown beside an iTunes badge with the words “provided courtesy of iTunes”. They also say clips are for promoting Apple’s store. That suits a private page better than a public one, so check again before sharing the app.
- **Popularity:** Last.fm gives the number of listeners for each song. It needs a free key that Daniel creates once and pastes into the page. The key stays in the browser and never goes in the code.
- **When it loads:** only when Daniel opens an album, because Last.fm needs one request per song. Counts are kept for a day.
- **Brand-new albums:** few people will have played them, so the order can be unreliable for the first days. If the album’s top song has fewer than 100 listeners, the page says “too new to rank” and lists the songs in album order.
- **Limits:** if Last.fm can’t match a song or doesn’t answer, songs stay in album order and can still be played.

## Song ratings from AOTY

The “AOTY ratings” button opens the album on AOTY in a window beside In Rotation, so Daniel can read the song ratings while listening. The ratings stay on AOTY’s page.

Daniel chose this on 26 December 2026 over a browser add-on that copies ratings, and over asking AOTY for access. AOTY has no official way for apps to get its song ratings, and it blocks automated reading. In Rotation won’t try to get around that block.

## Approaches considered

| Approach | Good | Not so good |
| --- | --- | --- |
| **stats.fm artists, Apple’s catalog, links to Spotify (recommended)** | 1,000 artists take about 11 requests. No sign-in, no server, no private keys. | The Spotify link opens a search, so there is one extra tap. |
| stats.fm artists, Spotify’s catalog | Links go straight to the album. | Spotify returns albums one artist at a time, so 1,000 artists means at least 1,000 requests. |
| Spotify sign-in for everything | Can save albums to the library. | Spotify doesn’t share full listening history, so older favorites are weaker. It has the same 1,000-request problem. |

The first is recommended even with only Daniel using it, because it finds releases far faster. Spotify sign-in is the natural second version: it would only need to look up the few albums on screen, to link to them directly and save them. The rest of this design assumes the first approach, and approving the design approves that choice.

## How it works

1. The page asks for a stats.fm username once and remembers it. It then reads the top 1,000 artists, in two requests of 500.
2. It sends their Apple artist IDs to Apple’s catalog, 100 at a time, most-played first, three requests at once.
3. It keeps albums released in the last 90 days or due in future, merges duplicates, and adds them to the page as each batch arrives.
4. Artists with no Apple ID (35 of 1,000) are looked up by exact name last. Any still not found are listed at the bottom.
5. It saves each release it found, with the visit it was first found in.

**What counts as new:** an album is new if the page first found it during the current visit. That is safer than comparing release dates with the last visit, because an album can reach the catalog after its release date. An upcoming album counts as new again on the first visit after it comes out.

**What counts as a visit:** a new visit starts when the page is opened six or more hours after it was last used. Reloading or pressing “Check again” sooner keeps the same visit, so new albums don’t disappear before Daniel has read them.

**Hidden releases count too:** reissues, and types the picker isn’t showing, are tracked the same way. The closed group shows how many are new.

**After a long break:** the 90 days stretch back to the last visit, up to one year, so a long gap doesn’t lose albums.

**What is saved:** username, Last.fm key, switches, hidden artists, releases already found, and the last results. It all stays in the browser, so a phone and a laptop each keep their own “new” list. Results are reused for an hour, with a “Check again” button.

## When something goes wrong

- **Username not found, or profile private:** say which, and how to make the profile public on stats.fm.
- **stats.fm is down:** use the saved artist list and say how old it is.
- **Apple refuses or slows down:** Apple’s guide is about 20 requests a minute. Wait, retry twice, then show what was found and how many artists weren’t checked, with a retry button. Albums from unchecked artists still count as new next time.

## What the tests showed

These were run on 26 December 2026 against Daniel’s real profile.

- stats.fm, Apple’s catalog, Apple’s clips and Last.fm all allow a web page to read them directly, so no server is needed.
- Apple accepted 50, 100 and 200 artist IDs in one request. A batch of 100 took 6 to 9 seconds.
- 965 of the top 1,000 artists have an Apple ID, and 72 have more than one. Use every ID.
- Apple’s “most recent” order isn’t strict, so filter by date. The test asked for 10 releases per artist; if all 10 fall inside the 90 days, ask again for more.
- Clean and explicit versions arrive as separate albums. Merge those with the same artist, title and date, and keep the explicit one.

**Still to check while building:** how Apple’s clips sound and start in the page, how well Last.fm matches song names once there is a key, Last.fm’s terms, and the exact address of an AOTY search page.

## Building it

- Plain HTML, CSS and JavaScript with no framework, split into small files: reading stats.fm, reading Apple, reading Last.fm, playing clips, sorting releases, saving, and drawing the page. Daniel is learning app development, so each part gets a short explanation.
- Automated tests cover the sorting rules: new or already seen, merging duplicates, spotting reissues, the 90-day limit, merging the genre charts, and ranking a past year. They use saved real responses.
- It runs on Daniel’s computer first, in a desktop browser. A phone version and choosing where to host it wait until it works.
- Artwork sits beside a link to the album on Apple Music, which Apple’s terms ask for.
- stats.fm has no official public interface, so it could change without notice. All stats.fm code stays in one file.
- The look follows the mock-up. Spacing, small details and exact wording are left to the builder.
