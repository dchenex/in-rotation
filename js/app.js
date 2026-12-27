// Starts the page, holds everything on screen in `state`, and connects the services to the screens.
// Screens never talk to a service themselves: they call one of the `actions` below.
import { createChecker } from './check.js';
import { GENRES, mergeCharts } from './rules/charts.js';
import { myRanking, playedToRelease, playsFor, yearsOffered } from './rules/past-years.js';
import { canCompare, scoreByName, scoreByPlace } from './rules/songs.js';
import { count, localDate, normalize, threeMonths } from './rules/text.js';
import { VISIT_GAP_MS } from './rules/visits.js';
import { createApple } from './services/apple.js';
import { createPlayer } from './services/player.js';
import { createStatsfm } from './services/statsfm.js';
import { createStore } from './services/store.js';
import { renderAllReleases } from './ui/all-releases.js';
import { renderBestOf } from './ui/best-of.js';
import { renderComing } from './ui/coming.js';
import { focusKey, replaceContent } from './ui/dom.js';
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
const audio = new Audio();
window.inRotationAudio = audio; // handy in the browser's console, and for the smoke tests
const player = createPlayer(audio);
const checker = createChecker({ statsfm, apple, store, onUpdate: onCheck });

const popularityCache = store.cache('popularity', DAY);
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
  const shared = { tab: state.tab, tabs: TABS, today: today(), more: state.more, undo: state.undo, sort: store.settings.sort };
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
    state.tab = tab;
    draw();
    window.scrollTo(0, 0);
    if (tab === 'all') loadCharts();
    if (tab === 'best') loadBest();
  },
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
  const at = shelf.findIndex(other => other.id === release.id);
  const from = Math.max(0, Math.min(at - STRIP / 2, shelf.length - STRIP));
  state.open = {
    release, fullShelf: shelf, shelf: shelf.slice(from, from + STRIP),
    line: typeof line === 'function' ? line(release) : line ?? playsLine(release), lineFor: line,
    load: 'loading', popularity: 'none', scores: new Map(),
    leaving: false, playing: null, clipFailed: false,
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

function loadSongs() {
  const { release } = state.open;
  updateOpen({ load: 'loading' });
  return forOpenAlbum(
    async () => {
      // An id can be missing or out of date, so fall back to looking for the names.
      const album = /^\d+$/.test(release.id) ? await apple.album(release.id) : null;
      if (album) return album;
      const mine = (person().get('artists', null)?.list ?? []).find(artist => normalize(artist.name) === normalize(release.artistName));
      const id = await apple.findAlbum(release.artistName, release.title, mine?.appleIds, release.id);
      return id ? apple.album(id) : null;
    },
    album => {
      const songs = album?.songs ?? [];
      updateOpen({
        load: 'ready', songs,
        appleUrl: album?.release.appleUrl || release.appleUrl, copyright: album?.release.copyright || release.copyright,
      });
      if (songs.length > 1) loadPopularity(album);
    },
    () => updateOpen({ load: 'failed' }),
  );
}

/**
 * Finds how popular each song is. stats.fm has Spotify's scores, but for few new albums,
 * so those go by Apple's list of the artist's songs instead. Gives { from, scores }.
 */
async function findPopularity({ release, artistId, songs }) {
  const saved = popularityCache.get(release.id);
  if (saved) return { from: saved.from, scores: new Map(saved.scores) };
  let from = 'statsfm', problem = null, scores = new Map();
  try { scores = scoreByName(songs, await statsfm.songPopularity(release)); } catch (error) { problem = error; }
  if (!canCompare(songs, scores) && artistId) {
    from = 'apple';
    scores = scoreByPlace(songs, await apple.artistSongs(artistId));
  }
  if (!canCompare(songs, scores)) {
    if (problem) throw problem; // stats.fm might have known
    from = 'none';
  }
  popularityCache.set(release.id, { from, scores: [...scores] });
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

player.onChange(({ songId, failed }) => { if (state.open) updateOpen({ playing: songId, clipFailed: failed }); });

/** Back through the browser's history, once: a second click must not leave the app. */
function leave() {
  if (state.open.leaving) return;
  state.open.leaving = true;
  history.back();
}

const tableActions = {
  back: leave,
  open: release => openAlbum(release, state.open.fullShelf, state.open.lineFor),
  play: song => player.toggle(song),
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
history.replaceState(null, '');
draw();
if (store.settings.username) {
  checker.start({ username: store.settings.username });
  loadCharts();
}
