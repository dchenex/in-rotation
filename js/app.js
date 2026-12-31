// Starts the page, holds everything on screen in `state`, and connects the services to the screens.
// Screens never talk to a service themselves: they call one of the `actions` below.
import { createChecker } from './check.js';
import { GENRES, mergeCharts } from './rules/charts.js';
import { myRanking, playedToRelease, playsFor, yearsOffered } from './rules/past-years.js';
import { canCompare, scoreByName, scoreByPlace } from './rules/songs.js';
import { bestMatches } from './rules/releases.js';
import { count, localDate, normalize, threeMonths } from './rules/text.js';
import { VISIT_GAP_MS } from './rules/visits.js';
import { createApple } from './services/apple.js';
import { createDeezer } from './services/deezer.js';
import { createPlayer } from './services/player.js';
import { createSpotify } from './services/spotify.js';
import { createStatsfm } from './services/statsfm.js';
import { createStore } from './services/store.js';
import { renderAllReleases } from './ui/all-releases.js';
import { renderBestOf } from './ui/best-of.js';
import { renderComing } from './ui/coming.js';
import { focusKey, replaceContent } from './ui/dom.js';
import { renderSearch } from './ui/search.js';
import { renderSetup } from './ui/setup.js';
import { renderTurntable, updateTurntable } from './ui/turntable.js';
import { renderWall } from './ui/wall.js';

const DAY = 24 * 60 * 60 * 1000;
const STRIP = 40; // covers on the shelf under the turntable

const root = document.getElementById('app');
let storage = null;
try { storage = window.localStorage; } catch { /* blocked: the store remembers until the page closes */ }
const store = createStore(storage);
const statsfm = createStatsfm();
const appleTimes = store.cache('apple', 60 * 1000);
const apple = createApple({ recent: { get: () => appleTimes.get('times'), set: times => appleTimes.set('times', times) } });
const deezer = createDeezer();
const spotify = createSpotify({ saved: store.keep('spotify'), place: window.location, go: address => window.location.assign(address) });
const player = createPlayer({ spotify, onPhone: /Android|iPhone|iPad/.test(navigator.userAgent) });
const checker = createChecker({ statsfm, apple, store, onUpdate: onCheck });

const popularityCache = store.cache('song-popularity', DAY);
const albumCache = store.cache('album-songs', DAY); // names and lengths
const spotifyCache = store.cache('spotify-albums', DAY); // which Spotify song is which
const chartCache = store.cache('charts', DAY);
const playedCache = store.cache('played-albums', DAY);
const criticCache = store.cache('critics', 30 * DAY); // finished years don't change

const TABS = [{ id: 'mine', name: 'My artists' }, { id: 'coming', name: 'Coming up' }, { id: 'all', name: 'All new releases' }, { id: 'best', name: 'Best by year' }];

const state = {
  screen: store.settings.username ? 'shop' : 'setup', // or 'turntable'
  tab: 'mine',
  setup: { name: store.settings.username, looking: false, reason: null, canCancel: false },
  check: null,        // the latest news from the release check
  types: { mine: 'all', coming: 'all' }, // which type each of these tabs shows
  more: {},           // how many covers each shelf shows, once "Show more" is pressed
  specialOpen: false, // whether the reissues are showing
  open: null,         // the album on the turntable
  charts: { lists: new Map(), loading: false, missing: [] },
  genre: null,        // null means every genre
  best: { year: null, by: 'critics', critics: null, covers: null, played: null, problem: null },
  search: { text: '', status: 'short', releases: [], from: 'apple', back: 'mine' }, // `back` is the tab to return to
  spotifyFailed: false, // whether signing in to Spotify just went wrong
  undo: null,         // the artist just hidden, while the Undo message shows
  place: null,        // where you were before the turntable: { top, key }
};

const today = () => localDate(new Date());
const person = () => store.person(store.settings.username);

// --- Drawing ---

function draw() {
  if (state.screen === 'setup') { replaceContent(root, renderSetup(state.setup, setupActions)); return; }
  if (state.screen === 'turntable') return; // it draws itself, so the record keeps spinning
  if (!state.check) return;
  const shared = { tab: state.tab, tabs: TABS, today: today(), more: state.more, undo: state.undo, sort: store.settings.sort, search: state.search };
  if (state.tab === 'search') { replaceContent(root, renderSearch(shared, shopActions)); return; }
  if (state.tab === 'all') { replaceContent(root, renderAllReleases({ ...shared, ...chartView() }, shopActions)); return; }
  if (state.tab === 'best') { replaceContent(root, renderBestOf({ ...shared, ...bestView() }, shopActions)); return; }
  const artists = person().get('artists', null)?.list ?? [];
  const render = state.tab === 'coming' ? renderComing : renderWall;
  replaceContent(root, render({
    ...shared, check: state.check, username: store.settings.username, type: state.types[state.tab], artists, charting: charting(),
    hidden: person().get('hidden', []), saving: store.working(), specialOpen: state.specialOpen,
  }, shopActions));
}

// --- The username, and the release check ---

const setupActions = {
  submit(name) {
    if (!name) return;
    state.setup = { ...state.setup, name, looking: true, reason: null };
    draw();
    checker.start({ username: name });
  },
  cancel() {
    const { username } = store.settings;
    state.screen = 'shop';
    state.setup = { ...state.setup, name: username, looking: false, reason: null };
    checker.start({ username }); // joins the check if it's still running
    draw();
  },
};

/** Hears every step of a check. */
function onCheck(check) {
  const { setup } = state;
  // A new name that fails goes back to the first screen. A name with saved releases keeps its wall, with a note.
  if (check.status === 'failed' && (setup.looking || !person().get('results', null))) {
    leaveTurntable();
    state.screen = 'setup';
    state.setup = { ...setup, looking: false, reason: check.error.reason ?? 'down' };
    draw();
    return;
  }
  if (setup.looking) {
    // The name works once there are artists for it. Until then, stay on the first screen.
    if (!check.total && check.status !== 'done') return;
    if (setup.name.toLowerCase() !== store.settings.username.toLowerCase()) {
      clearUndo();
      clearSearch();
      Object.assign(state, { more: {}, specialOpen: false, tab: 'mine' });
      state.best.played = null;
    }
    store.saveSettings({ username: setup.name });
    state.screen = 'shop';
    state.setup = { ...setup, looking: false, reason: null };
    loadCharts();
  }
  state.check = check;
  draw();
}

/** Notes that you're still here. After six quiet hours it doesn't, so the next check starts a new visit. */
function stillHere() {
  if (!store.settings.username) return;
  const visit = person().get('visit', null);
  if (visit && Date.now() - visit.lastUsed < VISIT_GAP_MS) person().set('visit', { ...visit, lastUsed: Date.now() });
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') stillHere(); });
document.addEventListener('click', stillHere);

const shopActions = {
  openTab(tab) {
    clearSearch();
    state.tab = tab;
    draw();
    window.scrollTo(0, 0);
    if (tab === 'all') loadCharts();
    if (tab === 'best') loadBest();
  },
  search,
  searchAgain() { runSearch(); },
  pickGenre(id) { state.genre = id; draw(); },
  loadCharts,
  pickYear(year) { state.best.year = year; draw(); },
  pickRanking(by) { state.best.by = by; draw(); },
  loadBest,
  open: openFromShop,
  changeUser() {
    state.screen = 'setup';
    state.setup = { name: store.settings.username, looking: false, reason: null, canCancel: true };
    draw();
    focusKey(root, 'username');
  },
  checkAgain() { checker.start({ username: store.settings.username, force: true }); },
  retry() { checker.retry(); focusKey(root, 'again'); },
  pickType(type) { state.types[state.tab] = type; draw(); },
  pickSort(sort) { store.saveSettings({ sort }); draw(); },
  toggleSpecial() { state.specialOpen = !state.specialOpen; draw(); },
  showMore(key, shown, step, list) {
    state.more[key] = shown + step;
    draw();
    // When the button has gone, carry on from the first cover it added.
    if (state.more[key] >= list.length) focusKey(root, `cover-${list[shown].id}`);
  },
  unhide(key) {
    clearUndo();
    person().set('hidden', person().get('hidden', []).filter(artist => artist.key !== key));
    draw();
  },
};

// --- The search box ---

const TYPING_MS = 450; // wait for a pause, so half a word isn't looked up
const found = new Map(); // what this page has already looked up
let typingTimer = null;

function clearSearch() {
  clearTimeout(typingTimer);
  state.search.text = '';
  const box = root.querySelector('[data-key=search]');
  if (box) box.value = ''; // drawing the page again keeps what's in the box
}

/** Hears every letter. `now` means Enter was pressed. An empty box goes back to the tab you were on. */
function search(text, now = false) {
  clearTimeout(typingTimer);
  if (!text.trim()) {
    state.search.text = '';
    if (state.tab === 'search') state.tab = state.search.back;
    draw();
    return;
  }
  if (state.tab !== 'search') {
    state.search.back = state.tab;
    state.tab = 'search';
    window.scrollTo(0, 0);
  }
  const short = text.trim().length < 2;
  Object.assign(state.search, { text, status: short ? 'short' : 'loading' });
  draw();
  if (short) return;
  if (now) runSearch(); else typingTimer = setTimeout(runSearch, TYPING_MS);
}

/**
 * Asks Apple, whose catalog has the songs. Apple often refuses a search, or misses a new album. If nothing it gives
 * holds every word, Deezer is asked too, and the turntable then looks for Apple's copy of the album you pick.
 */
async function findAlbums(words) {
  const ask = async (service, from) => {
    try { return { ...bestMatches(words, await service.searchAlbums(words)), from }; } catch { return null; }
  };
  const first = await ask(apple, 'apple');
  if (first?.exact) return first;
  const second = await ask(deezer, 'deezer');
  if (second?.exact) return second;
  // Perhaps a spelling mistake, so close matches will do.
  const answer = [first, second].find(one => one?.releases.length) ?? first ?? second;
  if (!answer) throw new Error('neither answered');
  return answer;
}

async function runSearch() {
  const { text } = state.search;
  const words = text.trim().toLowerCase();
  state.search.status = 'loading';
  if (state.tab === 'search') draw();
  let news;
  try {
    const { releases, from } = found.get(words) ?? await findAlbums(words);
    found.set(words, { releases, from });
    news = { releases, from, status: 'ready' };
  } catch { news = { status: 'failed' }; }
  if (state.search.text !== text) return; // something newer is in the box
  Object.assign(state.search, news);
  if (state.tab === 'search') draw();
}

// --- Undoing "Not my artist" ---

const UNDO_MS = 15000;
let undoTimer = null;

function clearUndo() {
  clearTimeout(undoTimer);
  state.undo = null;
}

/** Shows the Undo message for a while. The Hidden artists list still works after it goes. */
function offerUndo(artist) {
  clearUndo();
  state.undo = artist;
  undoTimer = setTimeout(() => { clearUndo(); draw(); }, UNDO_MS);
}

// --- Apple's charts, for All new releases and for what's popular on My artists ---

const CHARTS = [{ id: null, name: 'The overall chart' }, ...GENRES];

/** Loads the charts that aren't already here from today, four at a time. */
async function loadCharts() {
  const { charts } = state;
  if (charts.loading) return;
  charts.lists = new Map();
  charts.missing = [];
  const queue = [];
  for (const chart of CHARTS) {
    const saved = chartCache.get(chart.id ?? 'all');
    if (saved) charts.lists.set(chart.id, saved);
    else queue.push(chart);
  }
  charts.loading = queue.length > 0;
  draw();
  const since = threeMonths(today());
  await Promise.all(Array.from({ length: 4 }, async () => {
    while (queue.length) {
      const chart = queue.shift();
      try {
        const list = (await apple.chart(chart.id)).filter(release => release.date >= since);
        chartCache.set(chart.id ?? 'all', list);
        charts.lists.set(chart.id, list);
      } catch { charts.missing.push(chart.name); }
      if (state.tab === 'all') draw();
    }
  }));
  if (!charts.loading) return;
  charts.loading = false;
  if (state.tab === 'all' || state.tab === 'mine') draw();
}

/** Every chart merged, most popular first. Empty until all are in, so My artists reshuffles only once. */
function charting() {
  const { lists, loading } = state.charts;
  if (loading) return [];
  return mergeCharts({ overall: lists.get(null) ?? [], genres: new Map([...lists].filter(([id]) => id !== null)) }, today(), []);
}

function chartView() {
  const { charts, genre } = state;
  const hidden = new Set(person().get('hidden', []).map(artist => artist.key));
  const artists = (person().get('artists', null)?.list ?? []).filter(artist => !hidden.has(artist.key));
  const overall = charts.lists.get(genre) ?? [];
  const genres = genre === null ? new Map([...charts.lists].filter(([id]) => id !== null)) : new Map();
  return {
    genre, loading: charts.loading, loaded: charts.lists.size, total: CHARTS.length, missing: charts.missing,
    releases: mergeCharts({ overall, genres }, today(), artists),
  };
}

// --- Best by year ---

async function loadBest() {
  const { best } = state;
  best.problem = null;
  if (!best.critics) {
    try {
      best.critics = await (await fetch('data/critics.json')).json();
    } catch { best.critics = { years: {} }; }
  }
  // Open on the newest year that has both rankings, so early January doesn't open on an empty one.
  const years = yearsOffered(today());
  best.year ??= years.find(year => best.critics.years[year]) ?? years[0];
  if (state.tab === 'best') draw();
  loadCovers();
  const { username } = store.settings;
  if (best.played) return;
  try {
    let played = playedCache.get(username.toLowerCase());
    if (!played) {
      played = (await statsfm.topAlbums(username)).filter(album => album.date >= '2015');
      playedCache.set(username.toLowerCase(), played);
    }
    if (username === store.settings.username) best.played = played;
  } catch (error) {
    if (username === store.settings.username) best.problem = error.reason ?? 'down';
  }
  if (state.tab === 'best') draw();
}

/** The critics' file holds only names and ids, so the covers and dates come from Apple, in one request for every year. */
async function loadCovers() {
  const { best } = state;
  if (best.covers || !best.critics) return;
  best.covers = new Map();
  const ids = Object.values(best.critics.years).flatMap(({ albums }) => albums.map(album => album.appleId)).filter(Boolean);
  const key = ids.join(); // a year added to the file makes this a new list
  try {
    let releases = criticCache.get('albums');
    if (releases?.key !== key) {
      releases = { key, list: await apple.albumsById(ids) };
      criticCache.set('albums', releases);
    }
    best.covers = new Map(releases.list.map(release => [release.id, release]));
  } catch { best.covers = null; } // the lists still show, with plain covers
  if (state.tab === 'best') draw();
}

function bestView() {
  const { year, critics, covers, played, problem } = state.best;
  const list = critics?.years[year] ?? null;
  const by = list ? state.best.by : 'mine';
  const playedText = plays => `You’ve played it ${count(plays, 'time')}.`;
  let ranked = [];
  if (by === 'critics') {
    ranked = list.albums.map(({ rank, artist, title, appleId }) => {
      const plays = played ? playsFor(played, artist, title) : 0;
      const blank = playedToRelease({ id: `critics-${year}-${rank}`, appleIds: appleId ? [appleId] : [], artistName: artist, title, plays, date: '', cover: '', trackCount: 0 });
      return {
        release: { ...blank, ...covers?.get(appleId), artistName: artist, title }, rank, plays,
        note: plays ? playedText(plays) : played ? 'It’s not among your 2,000 most played albums.' : '',
      };
    });
  } else if (played) {
    ranked = myRanking(played, year).map((album, i) => ({ release: playedToRelease(album), rank: i + 1, plays: album.plays, note: playedText(album.plays) }));
  }
  const place = by === 'critics' ? `in the critics’ ${year} ranking` : `of your ${year} albums`;
  const line = release => {
    const one = ranked.find(item => item.release.id === release.id);
    return one ? `No. ${one.rank} ${place}. ${one.note}`.trim() : '';
  };
  return { year, years: yearsOffered(today()), by, list, ready: Boolean(critics), played, problem, ranked, line };
}

// --- The turntable ---

const artistFor = key => person().get('artists', null)?.list.find(artist => artist.key === key);

/** "You've played Rex Orange County 1,470 times. Your #26." */
function playsLine(release) {
  if (!release.artistKey) return '';
  const name = artistFor(release.artistKey)?.name ?? release.artistName;
  return `You’ve played ${name} ${count(release.plays, 'time')}. Your #${release.rank}.`;
}

function openFromShop(release, shelf, line) {
  state.place = { top: window.scrollY, key: `cover-${release.id}` };
  // One step in the browser's history, so its Back button returns to the wall.
  if (state.screen !== 'turntable') history.pushState({ turntable: true }, '');
  state.screen = 'turntable';
  openAlbum(release, shelf, line);
}

/** Puts an album on the turntable. `line` says something about it, such as its place in a list. */
export function openAlbum(release, shelf, line) {
  player.stop();
  apple.leaveAlbum();
  const at = shelf.findIndex(other => other.id === release.id);
  const from = Math.max(0, Math.min(at - STRIP / 2, shelf.length - STRIP));
  state.open = {
    release, fullShelf: shelf, shelf: shelf.slice(from, from + STRIP),
    line: typeof line === 'function' ? line(release) : line ?? playsLine(release), lineFor: line,
    load: 'loading', wait: null, popularity: 'none', scores: new Map(),
    leaving: false, playing: null, device: '', secret: false, problem: null,
    spotify: { status: 'waiting', album: null, uris: new Map() }, signInFailed: state.spotifyFailed,
    // Charts match your artists by name alone, so hiding from there could hide the wrong one.
    canHide: ['mine', 'coming'].includes(state.tab) && Boolean(release.artistKey), songs: [],
    appleUrl: release.appleUrl, copyright: release.copyright, today: today(),
  };
  replaceContent(root, renderTurntable(state.open, tableActions));
  window.scrollTo(0, 0);
  focusKey(root, 'back');
  const strip = root.querySelector('.strip'), current = strip.querySelector('[aria-current]');
  if (current) strip.scrollLeft = current.offsetLeft - strip.offsetLeft - (strip.clientWidth - current.clientWidth) / 2;
  loadSongs();
}

function updateOpen(patch) {
  Object.assign(state.open, patch);
  updateTurntable(root, state.open, tableActions);
}

/** Runs `work`, then uses its answer only if the same album is still on the turntable. */
async function forOpenAlbum(work, use, failed) {
  const { open } = state;
  try {
    const answer = await work();
    if (state.open === open) use(answer);
  } catch (error) {
    if (state.open === open) failed(error);
  }
}

/** An album with its songs, from Apple. */
async function findSongs(release) {
  // An id can be missing or out of date, so fall back to looking for the names.
  const barcode = release.id.startsWith('deezer-') ? await deezer.barcode(release.id).catch(() => null) : null;
  const known = barcode ? await apple.findBarcode(barcode, release.title) : release.id;
  const album = /^\d+$/.test(known ?? '') ? await apple.album(known) : null;
  if (album) return album;
  const mine = (person().get('artists', null)?.list ?? []).find(artist => normalize(artist.name) === normalize(release.artistName));
  const id = await apple.findAlbum(release.artistName, release.title, mine?.appleIds, release.id);
  return id ? apple.album(id) : null;
}

const SLOW_MS = 3000;

/** While Apple keeps an album waiting, says why, and shows the songs and bars from Deezer. */
async function whileSlow(open) {
  const pause = ms => new Promise(done => setTimeout(done, ms));
  const waiting = () => state.open === open && open.load === 'loading';
  await pause(SLOW_MS);
  if (!waiting()) return;
  updateOpen({ wait: apple.wait() });
  if (!open.songs.length) deezer.songPopularity(open.release).then(list => {
    const songs = list.map(({ name, seconds }, i) => ({ id: `early-${i}`, name, seconds }));
    if (waiting()) updateOpen({ songs, scores: scoreByName(songs, list), popularity: 'deezer' });
  }).catch(() => {}); // Apple may still answer
  while (waiting()) {
    await pause(5000);
    if (waiting()) updateOpen({ wait: apple.wait() });
  }
}

function loadSongs() {
  const { release } = state.open;
  updateOpen({ load: 'loading', wait: null });
  whileSlow(state.open);
  return forOpenAlbum(
    async () => {
      const saved = albumCache.get(release.id);
      if (saved) return saved;
      const album = await findSongs(release);
      if (album?.songs.length && release.date <= today()) albumCache.set(release.id, album); // before it's out, more songs may come
      return album;
    },
    album => {
      const songs = album?.songs ?? [];
      updateOpen({
        load: 'ready', songs, popularity: 'none', scores: new Map(),
        appleUrl: album?.release.appleUrl || release.appleUrl, copyright: album?.release.copyright || release.copyright,
      });
      if (songs.length) loadSpotify(release, songs);
      if (songs.length > 1) loadPopularity(album);
    },
    () => updateOpen({ load: 'failed' }),
  );
}

/**
 * Finds how popular each song is. stats.fm has Spotify's scores, but not for every song on new albums.
 * Then Deezer's count for the whole album is used instead, so the bars on one album always compare.
 * On its first day an album has neither, and goes by Apple's list of the artist's songs. Gives { from, scores }.
 */
async function findPopularity({ release, artistId, songs }) {
  const saved = popularityCache.get(release.id);
  if (saved) return { from: saved.from, scores: new Map(saved.scores) };
  let from = 'statsfm', problem = null, scores = new Map();
  try { scores = scoreByName(songs, await statsfm.songPopularity(release)); } catch (error) { problem = error; }
  if (scores.size < songs.length) {
    try {
      const counted = scoreByName(songs, await deezer.songPopularity(release));
      if (counted.size > scores.size) { from = 'deezer'; scores = counted; }
    } catch (error) { problem = error; }
  }
  if (!canCompare(songs, scores) && artistId) {
    from = 'apple';
    scores = scoreByPlace(songs, await apple.artistSongs(artistId));
  }
  // A source that didn't answer may do better next time, so what's here isn't kept for the day.
  const partial = problem && scores.size < songs.length;
  if (!canCompare(songs, scores)) {
    if (problem) throw problem; // one of them might have known
    from = 'none';
  }
  if (!partial) popularityCache.set(release.id, { from, scores: [...scores] });
  return { from, scores };
}

function loadPopularity(album) {
  updateOpen({ popularity: 'loading' });
  forOpenAlbum(
    () => findPopularity(album),
    ({ from, scores }) => updateOpen({ popularity: from, scores }),
    () => updateOpen({ popularity: 'down' }),
  );
}

/** Finds the album on Spotify, so its songs can play. */
function loadSpotify(release, songs) {
  const say = (status, found) => updateOpen({ spotify: { status, album: found?.album ?? null, uris: new Map(found?.uris) } });
  if (!spotify.ready()) return say('setup');
  if (!spotify.connected()) return say('off');
  say('finding');
  return forOpenAlbum(
    async () => {
      const saved = spotifyCache.get(release.id);
      if (saved) return saved;
      const found = await spotify.findAlbum(release, songs);
      if (found?.uris.length === songs.length) spotifyCache.set(release.id, found); // Spotify may add the rest later
      return found;
    },
    found => say(found ? 'ready' : 'missing', found),
    error => say(['off', 'refused'].includes(error.reason) ? error.reason : 'failed'),
  );
}

player.onChange(({ songId, device, secret, problem }) => {
  if (!state.open) return;
  updateOpen({ playing: songId, device, secret, problem });
  if (problem === 'off') loadSpotify(state.open.release, state.open.songs); // the sign-in ran out, so offer it again
});

/** Back through the browser's history, once: a second click must not leave the app. */
function leave() {
  if (state.open.leaving) return;
  state.open.leaving = true;
  history.back();
}

const tableActions = {
  back: leave,
  open: release => openAlbum(release, state.open.fullShelf, state.open.lineFor),
  play: song => player.toggle(song, { ...state.open.spotify, songs: state.open.songs }),
  connect: () => spotify.connect(),
  findAgain: () => loadSpotify(state.open.release, state.open.songs),
  loadAgain: () => loadSongs(),
  hideArtist() {
    const { artistKey, artistName } = state.open.release;
    const hidden = person().get('hidden', []).filter(artist => artist.key !== artistKey);
    const artist = { key: artistKey, name: artistFor(artistKey)?.name ?? artistName };
    person().set('hidden', [...hidden, artist]);
    offerUndo(artist);
    state.place.key = 'undo';
    leave();
  },
};

function leaveTurntable() {
  player.stop();
  apple.leaveAlbum();
  state.open = null;
}

window.addEventListener('popstate', () => {
  if (state.screen !== 'turntable') return;
  leaveTurntable();
  state.screen = 'shop';
  draw();
  window.scrollTo(0, state.place.top);
  if (!focusKey(root, state.place.key)) focusKey(root, `tab-${state.tab}`);
});

// --- Start ---

history.scrollRestoration = 'manual';
// Coming back from Spotify's sign-in, the address holds a one-time code. Use it, then clear it away.
const signIn = await spotify.finishConnecting();
state.spotifyFailed = signIn === 'failed';
history.replaceState(null, '', signIn === 'moved' ? undefined : window.location.pathname);
draw();
if (store.settings.username) {
  checker.start({ username: store.settings.username });
  loadCharts();
}
