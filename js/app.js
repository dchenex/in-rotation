// Starts the page, holds everything on screen in `state`, and connects the services to the screens.
// Screens never talk to a service themselves: they call one of the `actions` below.
import { createChecker } from './check.js';
import { rankSongs } from './rules/songs.js';
import { count, localDate } from './rules/text.js';
import { VISIT_GAP_MS } from './rules/visits.js';
import { createApple } from './services/apple.js';
import { createLastfm } from './services/lastfm.js';
import { createPlayer } from './services/player.js';
import { createStatsfm } from './services/statsfm.js';
import { createStore } from './services/store.js';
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
const apple = createApple();
const lastfm = createLastfm({ cache: store.cache('listeners', DAY) });
const audio = new Audio();
window.inRotationAudio = audio; // handy in the browser's console, and for the smoke tests
const player = createPlayer(audio);
const checker = createChecker({ statsfm, apple, store, onUpdate: onCheck });

const TABS = [{ id: 'mine', name: 'My artists' }];

const state = {
  screen: store.settings.username ? 'shop' : 'setup', // or 'turntable'
  tab: 'mine',
  setup: { name: store.settings.username, looking: false, reason: null, canCancel: false },
  check: null,        // the latest news from the release check
  more: {},           // how many covers each shelf shows, once "Show more" is pressed
  specialOpen: false, // whether the reissues are showing
  open: null,         // the album on the turntable
  place: null,        // where you were before the turntable: { top, key }
};

const today = () => localDate(new Date());
const person = () => store.person(store.settings.username);

// --- Drawing ---

function draw() {
  if (state.screen === 'setup') { replaceContent(root, renderSetup(state.setup, setupActions)); return; }
  if (state.screen === 'turntable') return; // it draws itself, so the record keeps spinning
  if (!state.check) return;
  const shared = { tab: state.tab, tabs: TABS, today: today(), more: state.more };
  replaceContent(root, renderWall({
    ...shared, check: state.check, username: store.settings.username, show: store.settings.show,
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
  if (check.status === 'failed') {
    leaveTurntable();
    state.screen = 'setup';
    state.setup = { ...setup, looking: false, reason: check.error.reason ?? 'down' };
    draw();
    return;
  }
  if (setup.looking) {
    // The name works once there are artists for it. Until then, stay on the first screen.
    if (!check.total && check.status !== 'done') return;
    if (setup.name.toLowerCase() !== store.settings.username.toLowerCase()) Object.assign(state, { more: {}, specialOpen: false });
    store.saveSettings({ username: setup.name });
    state.screen = 'shop';
    state.setup = { ...setup, looking: false, reason: null };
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
  openTab() {},
  open: openFromShop,
  changeUser() {
    state.screen = 'setup';
    state.setup = { name: store.settings.username, looking: false, reason: null, canCancel: true };
    draw();
    focusKey(root, 'username');
  },
  checkAgain() { checker.start({ username: store.settings.username, force: true }); },
  retry() { checker.retry(); },
  toggleType(type) {
    const { show } = store.settings;
    store.saveSettings({ show: { ...show, [type]: !show[type] } });
    draw();
  },
  toggleSpecial() { state.specialOpen = !state.specialOpen; draw(); },
  showMore(key, shown, step, list) {
    state.more[key] = shown + step;
    draw();
    // When the button has gone, carry on from the first cover it added.
    if (state.more[key] >= list.length) focusKey(root, `cover-${list[shown].id}`);
  },
  unhide(key) {
    person().set('hidden', person().get('hidden', []).filter(artist => artist.key !== key));
    draw();
  },
};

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
    load: 'loading', ranking: rankSongs([], new Map()), popularity: 'no-key',
    playing: null, clipFailed: false, showAll: false, songs: [],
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
      const id = await apple.findAlbum(release.artistName, release.title);
      return id ? apple.album(id) : null;
    },
    album => {
      const songs = album?.songs ?? [];
      updateOpen({
        load: 'ready', songs, ranking: rankSongs(songs, new Map()),
        appleUrl: album?.release.appleUrl || release.appleUrl, copyright: album?.release.copyright || release.copyright,
      });
      if (songs.length) loadPopularity();
    },
    () => updateOpen({ load: 'failed' }),
  );
}

function loadPopularity() {
  const { songs } = state.open;
  const { lastfmKey } = store.settings;
  if (!lastfmKey) { updateOpen({ popularity: 'no-key' }); return; }
  updateOpen({ popularity: 'loading' });
  forOpenAlbum(
    () => lastfm.listeners(songs, lastfmKey),
    counts => updateOpen({ popularity: 'ready', ranking: rankSongs(songs, counts) }),
    error => updateOpen({ popularity: error.reason ?? 'down' }),
  );
}

player.onChange(({ songId, failed }) => { if (state.open) updateOpen({ playing: songId, clipFailed: failed }); });

const tableActions = {
  back: () => history.back(),
  open: release => openAlbum(release, state.open.fullShelf, state.open.lineFor),
  play: song => player.toggle(song),
  toggleAll: () => updateOpen({ showAll: !state.open.showAll }),
  loadAgain: () => loadSongs(),
  saveKey(key) {
    if (!key) return;
    store.saveSettings({ lastfmKey: key });
    loadPopularity();
  },
  hideArtist() {
    const { artistKey, artistName } = state.open.release;
    const hidden = person().get('hidden', []).filter(artist => artist.key !== artistKey);
    person().set('hidden', [...hidden, { key: artistKey, name: artistFor(artistKey)?.name ?? artistName }]);
    history.back();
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
  focusKey(root, state.place.key);
});

// --- Start ---

history.scrollRestoration = 'manual';
history.replaceState(null, '');
draw();
if (store.settings.username) checker.start({ username: store.settings.username });
