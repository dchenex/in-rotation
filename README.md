# In Rotation

**Open the app: <https://in-rotation.onrender.com/>**

A web page that shows you new albums, EPs and singles from the 1,000 artists you've played most.
More tabs show what’s coming up from your artists, popular new albums from anyone, and the best albums of each year since 2015. Pick any
album to put it on the turntable, hear its songs, and open it in Spotify, Apple Music or
Album of the Year (AOTY).

This is a beta for one person, in a desktop browser. It runs on your computer, or online on Render.

## Open it

The quickest way is the live page above: type your stats.fm username and you're in. To run it on your
own computer instead:

1. Install [Node.js](https://nodejs.org) 22 or newer. It runs the small server that hands the page to your browser.
2. In a terminal, go to this folder and type `npm start`.
3. Open <http://localhost:4173>.
4. Type your stats.fm username. Your profile has to be public there, with Profile and Top artists
   turned on under Settings, then Privacy.

To stop it, press Control and C in the terminal. There is nothing else to install.

The first albums show in about 10 seconds. All 1,000 artists take about a minute, plus two more
minutes the first time to find the few that stats.fm has no Apple ID for.

## Put it online

It's live at <https://in-rotation.onrender.com/>. [Render](https://render.com) hosts it as a free
static site, which means it hands out the page's files and nothing else. `render.yaml` holds the
settings. Every change merged to `main` goes online by itself. To set it up again from scratch:

1. Open <https://render.com/deploy?repo=https://github.com/dchenex/in-rotation> and sign in.
   The repo is private, so Render asks for access to it on GitHub.
2. Approve the site it lists, `in-rotation`. Render shows the web address when it's done.

Two things to know:

- **Anyone with the address can open it.** They see the empty first screen, not your username or
  albums, because those are saved only in your browser.
- **The online copy starts fresh.** Browsers keep each address's data apart, so type your username
  again there. Hidden artists and "new" marks don't carry over from your computer.

## Play songs

Songs play in your own Spotify app, and this page works like its remote. That way they count as your
listening. You need Spotify Premium, and Spotify open on the device you're using.

1. Put an album on the turntable and press **Connect Spotify**. Spotify asks you to agree, once every six months.
2. Press play on a song. Spotify carries on through the album, and the needle follows.

- **Where it plays:** wherever Spotify is already playing, or else on this computer or phone.
- **Going back to the wall** or picking another album stops the music.
- **A gray button** means Spotify doesn't have that song.

The app has to be registered with Spotify first. In the [developer dashboard](https://developer.spotify.com/dashboard),
create an app with the redirect URIs `https://in-rotation.onrender.com/` and `http://127.0.0.1:4173/`. Then put its
Client ID in `js/services/spotify.js`. The client secret isn't needed, so keep it out of the code.

## Popular songs

An album's songs stay in album order. Stars mark the ones people play most, the top three or just the
top one on a short release. There's nothing to sign up for.

- **Bars** are Spotify's popularity score, from 0 to 100, as stats.fm has it. It's a score for how much
  a song is played compared with others, not a number of plays. Spotify doesn't share play counts.
- **New albums** often have songs with no Spotify score yet. Then the whole album uses Deezer's instead, so
  every bar on the page compares. Deezer is another streaming service. The line above the songs says which one you see.
- **In its first day or so** an album may have no numbers anywhere, so there are no bars. If Apple lists enough of the
  songs, stars go by its order. Apple doesn't say how it picks that order, so treat those as a good guess.

## Search

The box at the top finds any album, not only new ones. It looks in Apple's catalog, and if Apple refuses or
misses it, in Deezer's. Clear the box, or pick a tab, to go back.

## Good to know

- **What's new:** an album is new during the visit that first finds it. A new visit starts once
  you've been away for six hours, so reloading doesn't lose anything.
- **What it remembers** stays in this browser, so another browser or computer starts fresh.
- **Not my artist:** stats.fm sometimes mixes up two artists with one name. That button hides the
  wrong one. Press Undo right after, or use "Hidden artists" at the bottom of the page any time later.
- **Song ratings** stay on AOTY's own page. The button opens it beside the app.

## How it's put together

Each file does one job and starts with a short note saying what that is.

| Folder or file | What it does |
| --- | --- |
| `server.js` | Hands the files to your browser, on your own computer |
| `render.yaml` | Tells Render how to put the page online |
| `index.html`, `css/` | The empty page, and how everything looks |
| `js/app.js` | The middle of it all: keeps track of what's on screen, and connects the parts below |
| `js/check.js` | Runs a release check from start to finish |
| `js/rules/` | Decisions, such as "is this a reissue?" or "is this new?" No internet, no page, so they are easy to test |
| `js/services/` | Talking to the outside: stats.fm, Apple, Deezer, Spotify, the player that steers it, and the browser's storage |
| `js/ui/` | Drawing each screen |
| `data/critics.json` | The critics' top 10s |
| `tests/` | Checks that everything still works |

When you open the page, `app.js` asks `check.js` for a check. That asks `services/statsfm.js` for your
artists and `services/apple.js` for their albums. The files in `rules/` decide what's new, and
`ui/wall.js` draws it.

## Test it

- `npm test` checks the rules and the services. It takes a few seconds and needs no internet.
- `npm run smoke` clicks through the app in a hidden browser. The first time, run
  `npm install --no-save playwright && npx playwright install chromium`.

## Add a critics' year

The lists come from the Village Voice's Pazz & Jop poll (2015 to 2017), the Uproxx Music Critics Poll
(2018 to 2024), and Metacritic's average review scores (2025 on, because no Uproxx poll turned up).
A poll and an average can favor different albums, so the page says which one it's showing.

Open `data/critics.json` and copy a whole year. Change the year, its `name` and `source` address, and
the ten albums. `kind` is `vote` for a poll or `scores` for average scores, which also need an `asOf` date. `appleId` is the number at the end of the album's address on music.apple.com, or `null` if
Apple doesn't have it. Then run `npm test`, which says if anything is missing.
