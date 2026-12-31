// Draws the turntable screen: the record player from deck.js, the album's songs, its links, and the shelf to pick from next.
// app.js draws it once per album, then calls updateTurntable, so the record isn't redrawn as it spins.
import { aotyLink, openBeside, spotifyLink } from '../links.js';
import { favorites } from '../rules/songs.js';
import { count, longDate } from '../rules/text.js';
import { deck, updateDeck } from './deck.js';
import { h, replaceContent, svg } from './dom.js';
import { cover, dots, ledge } from './parts.js';

const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const icon = shape => svg('svg', { 'aria-hidden': 'true', width: 14, height: 14, viewBox: '0 0 14 14' }, svg('path', { d: shape, fill: 'currentColor' }));
const PLAY = 'M3.5 1.5v11l9-5.5z', STOP = 'M2 2h10v10H2z';

function songRow(song, { playing, popularity, scores, spotify }, starred, actions) {
  const score = ['statsfm', 'deezer'].includes(popularity) ? scores.get(song.id) : undefined;
  const on = song.id === playing;
  const can = spotify.uris.has(song.id);
  const label = can ? `${on ? 'Stop' : 'Play'} ${song.name}` : ['ready', 'missing'].includes(spotify.status) ? `${song.name} isn’t on Spotify` : `${song.name} can’t play yet`;
  return h('li', { class: `song ${on ? 'on' : ''}` },
    h('button', { class: 'play', 'aria-label': label, 'data-key': `play-${song.id}`, disabled: !can, onClick: () => actions.play(song) }, h('span', {}, icon(on ? STOP : PLAY))),
    h('span', { class: 'name' }, song.name, starred.has(song.id) && h('span', { class: 'star', role: 'img', 'aria-label': 'Popular' }, '★')),
    score !== undefined && h('span', { class: 'bar', role: 'img', 'aria-label': `Popularity ${score} of 100` }, h('i', { style: `width:${Math.max(3, score)}%` })),
    h('span', { class: 'length' }, clock(song.seconds)));
}

/** Where the popularity marks come from, or why there are none. */
function popularityNote({ popularity, songs }) {
  if (songs.length < 2) return '';
  if (popularity === 'loading') return ['Finding the popular songs', dots()];
  if (popularity === 'down') return 'Song popularity didn’t load.';
  if (popularity === 'statsfm') return 'Bars show each song’s Spotify popularity score, from stats.fm. Stars mark the top songs.';
  if (popularity === 'deezer') return 'Bars show how popular each song is on Deezer, because Spotify doesn’t have a score for every song here yet. Stars mark the top songs.';
  if (popularity === 'apple') return 'This is too new for popularity scores, so there are no bars yet. Stars mark the popular songs, going by the order Apple lists the artist’s songs.';
  return 'There are no popularity scores for these songs yet, so there are no bars.';
}

/** What's happening while Apple hasn't given the songs. `wait` is null at first, then how long its limit still lasts. */
function slowNote({ wait, songs }) {
  if (wait === null) return 'Finding the songs';
  const why = wait > 0 ? `Apple only takes about 20 requests a minute, so this needs about ${Math.ceil(wait / 10000) * 10} more seconds`
    : 'Apple is slow to answer, so the songs can’t play yet';
  return songs.length ? `These songs and bars are from Deezer for now. ${why}` : why;
}

/** What stands between you and the music, if anything: signing in, the album, or the Spotify app. */
function spotifyNote({ spotify, signInFailed, problem, secret, playing, songs }, actions) {
  const button = (key, text, onClick) => h('button', { class: 'button white', 'data-key': key, onClick }, text);
  const note = (...inside) => h('p', { class: 'order', role: 'status' }, ...inside);
  const { status, album, uris } = spotify;
  if (status === 'setup') return note('Songs can’t play yet, because this app isn’t registered with Spotify.');
  if (status === 'off') return note(signInFailed && 'Spotify didn’t connect. ', 'Connect Spotify to play full songs. ', button('connect', signInFailed ? 'Try again' : 'Connect Spotify', actions.connect));
  if (status === 'finding') return note('Finding this on Spotify', dots());
  if (status === 'missing') return note('Spotify doesn’t seem to have this one, so it can’t play here.');
  if (status === 'refused' || problem === 'refused') return note('Spotify said no. This needs Spotify Premium, and your account on the app’s user list in Spotify’s developer dashboard.');
  if (status === 'failed') return note('Spotify isn’t answering. ', button('find-again', 'Try again', actions.findAgain));
  if (problem === 'no-device') return note('Open Spotify on this device, then press play again. ', h('a', { class: 'button white', href: album }, 'Open Spotify'));
  if (problem === 'busy') return note('Spotify is getting too many requests. Wait a minute, then try again.');
  if (problem) return note('Spotify isn’t answering. Try again in a moment.');
  if (playing && secret) return note('Spotify is in a private session, so this may not count toward your listening.');
  if (status === 'ready' && uris.size < songs.length) return note('Songs with a gray button aren’t on Spotify.');
  return null;
}

function songPart(state, actions) {
  const { load, songs, scores, popularity, release, today } = state;
  // Until Apple answers nothing can play, but Deezer may have given the names and bars.
  const early = songs.length > 0 && h('ol', { class: 'songs' }, songs.map(song => songRow(song, state, favorites(songs, scores), actions)));
  if (load === 'loading') return [h('p', { class: 'order', role: 'status' }, slowNote(state), dots()), early].filter(Boolean);
  if (load === 'failed') return [h('p', { class: 'order', role: 'status' }, 'Apple’s catalog isn’t answering. ', h('button', { class: 'button white', 'data-key': 'load-again', onClick: actions.loadAgain }, 'Try again')), early].filter(Boolean);
  if (!songs.length) return [h('p', { role: 'status' }, release.date > today ? 'This isn’t out yet, so there are no songs.' : 'Apple’s catalog doesn’t have the songs, so they can’t play here.')];
  const starred = ['statsfm', 'deezer', 'apple'].includes(popularity) ? favorites(songs, scores) : new Set();
  return [
    h('p', { class: 'order' }, popularityNote(state)),
    spotifyNote(state, actions),
    h('ol', { class: 'songs' }, songs.map(song => songRow(song, state, starred, actions))),
  ].filter(Boolean);
}

function nowText({ load, songs, playing, device, spotify, release, today }) {
  const song = songs.find(one => one.id === playing);
  if (song) return `Playing ${song.name}${device && ` in Spotify on ${device}`}`;
  if (load !== 'ready') return '';
  if (!spotify.uris.size) return '';
  return release.date > today ? `${count(spotify.uris.size, 'song is', 'songs are')} out early` : 'Pick a song to hear it';
}

/** Draws the parts that change while an album is open. */
export function updateTurntable(root, state, actions) {
  replaceContent(root.querySelector('[data-part=songs]'), ...songPart(state, actions));
  updateDeck(root, state);
  root.querySelector('[data-part=now]').textContent = nowText(state);
  root.querySelector('[data-part=copyright]').textContent = state.copyright;
  const apple = root.querySelector('[data-part=apple]');
  apple.hidden = !state.appleUrl || state.load === 'loading';
  apple.href = state.appleUrl || '#';
  root.querySelector('[data-part=spotify]').href = spotifyLink(state.release, state.spotify.album);
}

/** Turns the mouse wheel into sideways scrolling. At either end, the page scrolls as usual. */
function rollSideways(event) {
  const strip = event.currentTarget;
  if (event.ctrlKey || event.shiftKey || Math.abs(event.deltaX) > Math.abs(event.deltaY)) return; // zooming, or already sideways
  const step = event.deltaY * (event.deltaMode === 0 ? 1 : 32); // some browsers count lines, not pixels
  const room = step < 0 ? strip.scrollLeft : strip.scrollWidth - strip.clientWidth - strip.scrollLeft;
  if (room < 1) return;
  event.preventDefault();
  strip.scrollLeft += step;
}

/** state: { release, shelf, line, load, songs, scores, popularity, spotify, signInFailed, playing, device, secret, problem, appleUrl, copyright, today } */
export function renderTurntable(state, actions) {
  const { release, shelf, line } = state;
  const details = [longDate(release.date), release.trackCount && count(release.trackCount, 'song'), release.genre, release.type === 'ep' && 'EP', release.type === 'single' && 'Single', release.explicit && 'Explicit'].filter(Boolean).join(', ');
  const outside = { class: 'button white', target: '_blank', rel: 'noopener' };
  const root = h('div', { class: 'listening' },
    h('header', { class: 'top' },
      h('h1', { class: 'logo' }, 'In Rotation'),
      h('button', { class: 'button white', 'data-key': 'back', onClick: actions.back }, 'Back to the wall')),
    h('main', {},
      h('section', { 'aria-label': 'Turntable', class: 'turntable' }, deck(release), h('p', { 'data-part': 'now', class: 'now', role: 'status' })),
      h('section', { 'aria-label': 'Album', class: 'album' },
        h('h2', {}, release.title),
        h('p', { class: 'by' }, release.artistName),
        h('p', {}, details, line && h('br'), line),
        h('div', { 'data-part': 'songs' }),
        h('div', { class: 'row links' },
          h('a', { ...outside, href: aotyLink(release), onClick: event => { event.preventDefault(); openBeside(event.currentTarget.href); } }, 'AOTY ratings'),
          h('a', { ...outside, 'data-part': 'spotify', href: spotifyLink(release) }, 'Spotify'),
          h('a', { ...outside, 'data-part': 'apple' }, 'Apple Music'),
          state.canHide && h('button', { class: 'link', 'data-key': 'not-mine', onClick: actions.hideArtist }, 'Not my artist')),
        h('p', { class: 'courtesy', 'data-part': 'copyright' }))),
    h('section', { 'aria-label': 'Next on the shelf', class: 'next' },
      h('div', { class: 'strip', 'data-strip': 'next', onWheel: rollSideways }, shelf.map(other => {
        const button = cover(other, { size: 'mini', onPick: () => actions.open(other) });
        if (other.id === release.id) button.setAttribute('aria-current', 'true');
        return button;
      })),
      ledge()));
  updateTurntable(root, state, actions);
  return root;
}
