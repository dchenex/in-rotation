// Draws the turntable: the record, the album's songs, its links, and the shelf to pick from next.
// app.js draws it once per album, then calls updateTurntable, so the record isn't redrawn as it spins.
import { aotyLink, openBeside, spotifyLink } from '../links.js';
import { favorites } from '../rules/songs.js';
import { count, longDate } from '../rules/text.js';
import { h, replaceContent, svg } from './dom.js';
import { cover, dots, ledge, picture } from './parts.js';

const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const icon = shape => svg('svg', { 'aria-hidden': 'true', width: 14, height: 14, viewBox: '0 0 14 14' }, svg('path', { d: shape, fill: 'currentColor' }));
const PLAY = 'M3.5 1.5v11l9-5.5z', STOP = 'M2 2h10v10H2z';

function songRow(song, { playing, popularity, scores }, starred, actions) {
  const score = ['statsfm', 'deezer'].includes(popularity) ? scores.get(song.id) : undefined;
  const on = song.id === playing;
  const label = !song.previewUrl ? `No clip for ${song.name}` : `${on ? 'Stop' : 'Play'} ${song.name}`;
  return h('li', { class: `song ${on ? 'on' : ''}` },
    h('button', { class: 'play', 'aria-label': label, 'data-key': `play-${song.id}`, disabled: !song.previewUrl, onClick: () => actions.play(song) }, h('span', {}, icon(on ? STOP : PLAY))),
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
  const why = wait > 0 ? `Apple only takes about 20 requests a minute, so the clips need about ${Math.ceil(wait / 10000) * 10} more seconds`
    : 'Apple is slow to answer, so the clips aren’t here yet';
  return songs.length ? `These songs and bars are from Deezer for now. ${why}` : why;
}

function songPart(state, actions) {
  const { load, songs, scores, popularity, playing, clipFailed, release, today } = state;
  // Until Apple answers there are no clips, but Deezer may have given the names and bars.
  const early = songs.length > 0 && h('ol', { class: 'songs' }, songs.map(song => songRow(song, state, favorites(songs, scores), actions)));
  if (load === 'loading') return [h('p', { class: 'order', role: 'status' }, slowNote(state), dots()), early].filter(Boolean);
  if (load === 'failed') return [h('p', { class: 'order', role: 'status' }, 'Apple’s catalog isn’t answering. ', h('button', { class: 'button white', 'data-key': 'load-again', onClick: actions.loadAgain }, 'Try again')), early].filter(Boolean);
  if (!songs.length) return [h('p', { role: 'status' }, release.date > today ? 'This isn’t out yet, so there are no clips.' : 'Apple’s catalog doesn’t have the songs, so there are no clips.')];
  const starred = ['statsfm', 'deezer', 'apple'].includes(popularity) ? favorites(songs, scores) : new Set();
  const link = state.appleUrl;
  return [
    h('p', { class: 'order' }, popularityNote(state)),
    clipFailed && h('p', { role: 'status' }, 'That clip wouldn’t play. Try another song.'),
    h('ol', { class: 'songs' }, songs.map(song => songRow(song, state, starred, actions))),
    songs.some(song => song.previewUrl) && h('p', { class: 'courtesy' },
      link && h('a', { class: 'itunes', href: link, target: '_blank', rel: 'noopener' }, 'Get it on iTunes'), ' Clips provided courtesy of iTunes'),
  ].filter(Boolean);
}

function nowText({ load, songs, playing, release, today }) {
  const song = songs.find(one => one.id === playing);
  if (song) return `Playing ${song.name}`;
  if (load !== 'ready') return '';
  const clips = songs.filter(one => one.previewUrl).length;
  if (!clips) return '';
  return release.date > today ? `${count(clips, 'song is', 'songs are')} out early` : 'Pick a song to hear it';
}

/** Draws the parts that change while an album is open. */
export function updateTurntable(root, state, actions) {
  replaceContent(root.querySelector('[data-part=songs]'), ...songPart(state, actions));
  root.querySelector('.deck').classList.toggle('playing', Boolean(state.playing));
  root.querySelector('[data-part=now]').textContent = nowText(state);
  root.querySelector('[data-part=copyright]').textContent = state.copyright;
  const apple = root.querySelector('[data-part=apple]');
  // With clips showing, the iTunes badge beside them is the Apple link, so one is enough.
  apple.hidden = !state.appleUrl || state.load === 'loading' || state.songs.some(song => song.previewUrl);
  apple.href = state.appleUrl || '#';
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

const deck = release => h('div', { class: 'deck' },
  h('div', { class: 'platter' }),
  h('div', { class: 'record' }, h('div', { class: 'grooves' }, picture(release.cover, 600, `${release.title} cover`), h('span', { class: 'hole' }))),
  h('div', { class: 'pivot', 'aria-hidden': 'true' }),
  svg('svg', { class: 'arm', 'aria-hidden': 'true', viewBox: '0 0 60 300' },
    svg('circle', { cx: 30, cy: 15, r: 15, fill: '#fff' }),
    svg('path', { d: 'M30 15V235L16 268', stroke: '#fff', 'stroke-width': 7, fill: 'none', 'stroke-linejoin': 'round' }),
    svg('path', { d: 'M20 256l-20 34 14 8 18-35z', fill: '#d8321c' })),
  h('div', { class: 'knob', 'aria-hidden': 'true' }));

/** state: { release, shelf, line, load, songs, scores, popularity, playing, clipFailed, appleUrl, copyright, today } */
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
          h('a', { ...outside, href: spotifyLink(release) }, 'Spotify'),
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
