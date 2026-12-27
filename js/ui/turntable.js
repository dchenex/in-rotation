// Draws the turntable: the record, the album's songs, its links, and the shelf to pick from next.
// app.js draws it once per album, then calls updateTurntable, so the record isn't redrawn as it spins.
import { aotyLink, openBeside, spotifyLink } from '../links.js';
import { count, longDate } from '../rules/text.js';
import { h, replaceContent, svg } from './dom.js';
import { cover, picture } from './parts.js';

const FIRST_SONGS = 5;
const clock = seconds => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;
const icon = shape => svg('svg', { 'aria-hidden': 'true', width: 14, height: 14, viewBox: '0 0 14 14' }, svg('path', { d: shape, fill: 'currentColor' }));
const PLAY = 'M3.5 1.5v11l9-5.5z', STOP = 'M2 2h10v10H2z';

function songRow(song, playing, actions) {
  const on = song.id === playing;
  const label = !song.previewUrl ? `No clip for ${song.name}` : `${on ? 'Stop' : 'Play'} ${song.name}`;
  return h('li', { class: `song ${on ? 'on' : ''}` },
    h('button', { class: 'play', 'aria-label': label, 'data-key': `play-${song.id}`, disabled: !song.previewUrl, onClick: () => actions.play(song) }, h('span', {}, icon(on ? STOP : PLAY))),
    h('span', { class: 'name' }, song.name),
    song.share !== null && h('span', { class: 'bar', role: 'img', 'aria-label': `${Math.round(song.share * 100)}% as many listeners as the top song` }, h('i', { style: `width:${Math.max(3, Math.round(song.share * 100))}%` })),
    h('span', { class: 'length' }, clock(song.seconds)));
}

const keyForm = (actions, text) => h('form', { class: 'key', onSubmit: event => { event.preventDefault(); actions.saveKey(new FormData(event.target).get('key').trim()); } },
  h('p', {}, text, ' ', h('a', { href: 'https://www.last.fm/api/account/create', target: '_blank', rel: 'noopener' }, 'Get a free key from Last.fm'), ', then paste it here.'),
  h('div', { class: 'row' },
    h('label', { for: 'lastfm-key' }, 'Last.fm key'),
    h('input', { id: 'lastfm-key', name: 'key', 'data-key': 'lastfm-key', required: true, autocomplete: 'off', spellcheck: 'false' }),
    h('button', { class: 'button yellow', 'data-key': 'save-key' }, 'Save key')));

/** What to say about the order of the songs. */
function orderNote({ popularity, ranking }, actions) {
  if (popularity === 'no-key') return keyForm(actions, 'To see the most popular songs first, add a key.');
  if (popularity === 'bad-key') return keyForm(actions, 'Last.fm didn’t accept that key.');
  if (popularity === 'loading') return h('p', {}, 'In album order while Last.fm counts listeners…');
  if (popularity === 'down') return h('p', {}, 'In album order, because Last.fm isn’t answering.');
  const credit = h('a', { href: 'https://www.last.fm', target: '_blank', rel: 'noopener' }, 'Last.fm');
  if (ranking.tooNew) return h('p', {}, 'Too new to rank, so these are in album order. Listener counts from ', credit, '.');
  if (ranking.ranked) return h('p', {}, 'Most popular first, by listeners on ', credit, '.');
  return h('p', {}, 'In album order, because ', credit, ' doesn’t know these songs.');
}

function songPart(state, actions) {
  const { load, ranking, playing, clipFailed, showAll, release, today } = state;
  if (load === 'loading') return [h('p', { role: 'status' }, 'Finding the songs…')];
  if (load === 'failed') return [h('p', { role: 'status' }, 'Apple’s catalog isn’t answering. ', h('button', { class: 'button white', 'data-key': 'load-again', onClick: actions.loadAgain }, 'Try again'))];
  const { songs } = ranking;
  if (!songs.length) return [h('p', { role: 'status' }, release.date > today ? 'This isn’t out yet, so there are no clips.' : 'Apple’s catalog doesn’t have the songs, so there are no clips.')];
  const visible = showAll ? songs : songs.slice(0, FIRST_SONGS);
  // Keep the song that's on in sight when the order changes.
  const on = songs.find(song => song.id === playing);
  if (on && !visible.includes(on)) visible.push(on);
  const link = state.appleUrl;
  return [
    h('div', { class: 'order' }, orderNote(state, actions)),
    clipFailed && h('p', { role: 'status' }, 'That clip wouldn’t play. Try another song.'),
    h('ol', { class: 'songs' }, visible.map(song => songRow(song, playing, actions))),
    songs.length > FIRST_SONGS && h('button', { class: 'link more', 'data-key': 'all-songs', onClick: actions.toggleAll }, showAll ? 'Show fewer' : `Show all ${songs.length} songs`),
    songs.some(song => song.previewUrl) && h('p', { class: 'courtesy' },
      link && h('a', { class: 'itunes', href: link, target: '_blank', rel: 'noopener' }, 'Get it on iTunes'), ' Clips provided courtesy of iTunes'),
  ].filter(Boolean);
}

function nowText({ load, ranking, playing, release, today }) {
  const song = ranking.songs.find(one => one.id === playing);
  if (song) return `Playing ${song.name}`;
  if (load !== 'ready') return '';
  const clips = ranking.songs.filter(one => one.previewUrl).length;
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
  apple.hidden = !state.appleUrl;
  apple.href = state.appleUrl || '#';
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

/** state: { release, shelf, line, load, ranking, popularity, playing, clipFailed, showAll, appleUrl, copyright, today } */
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
          release.artistKey && h('button', { class: 'link', 'data-key': 'not-mine', onClick: actions.hideArtist }, 'Not my artist')),
        h('p', { class: 'courtesy', 'data-part': 'copyright' }))),
    h('section', { 'aria-label': 'Next on the shelf', class: 'next' },
      h('div', { class: 'strip', 'data-strip': 'next' }, shelf.map(other => {
        const button = cover(other, { size: 'mini', onPick: () => actions.open(other) });
        if (other.id === release.id) button.setAttribute('aria-current', 'true');
        return button;
      })),
      h('div', { class: 'wood' })));
  updateTurntable(root, state, actions);
  return root;
}
