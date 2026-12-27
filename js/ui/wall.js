// Draws the My artists tab: the status line, what's new, a set of shelves for each month, and reissues.
// coming.js borrows the status line and the type picker.
// app.js calls it with everything it needs and swaps the result onto the page.
import { byDate, byPopularity, withoutHidden } from '../rules/releases.js';
import { groupReleases } from '../rules/visits.js';
import { count, localDate, shortDate, threeMonths } from '../rules/text.js';
import { h } from './dom.js';
import { months, signed } from './months.js';
import { problem } from './setup.js';
import { dots, frame, picker, shelf, sortPicker } from './parts.js';

const TYPES = [['all', 'All'], ['album', 'Albums'], ['ep', 'EPs'], ['single', 'Singles']];
const NOUNS = { all: ['new single or EP', 'new singles and EPs'], ep: ['new EP'], single: ['new single'] };

export function statusLine(state, actions) {
  const { check, username, saving } = state;
  const { status, checked, total, unchecked, savedArtistsFrom } = check;
  const n = total.toLocaleString('en-US');
  const text = status === 'failed' ? 'Couldn’t check for new releases'
    : !total ? (status === 'done' ? 'stats.fm has no plays for this name yet' : 'Reading your artists from stats.fm')
    : checked === total ? `Checked all ${n} artists` : `Checked ${checked.toLocaleString('en-US')} of ${n} artists`;
  return h('div', { class: 'status' },
    h('div', { class: 'row' },
      h('span', {}, h('strong', {}, username), ' ', h('button', { class: 'link', 'data-key': 'change', 'aria-label': 'Change username', onClick: actions.changeUser }, 'change')),
      h('span', { 'data-status': status }, text, status === 'running' && dots()),
      status === 'running' && total > 0 && h('progress', { max: total, value: checked, 'aria-label': 'Artists checked' }),
      h('button', { class: 'button line', 'data-key': 'again', 'aria-disabled': status === 'running' ? 'true' : null, onClick: actions.checkAgain }, 'Check again')),
    status === 'failed' && h('p', { class: 'notice' }, problem(check.error.reason, username), ' ',
      h('button', { class: 'button line', 'data-key': 'again-failed', onClick: actions.checkAgain }, 'Try again')),
    status === 'done' && unchecked.length > 0 && h('p', { class: 'notice' },
      `${count(unchecked.length, 'artist')} ${unchecked.length === 1 ? 'wasn’t' : 'weren’t'} checked, because Apple’s catalog didn’t answer. `,
      h('button', { class: 'button line', 'data-key': 'retry', onClick: actions.retry }, 'Try again')),
    savedArtistsFrom && h('p', { class: 'notice' }, `stats.fm isn’t answering, so this uses your artist list from ${shortDate(localDate(new Date(savedArtistsFrom)))}.`),
    !saving && h('p', { class: 'notice' }, 'This browser won’t let the page save anything, so it can’t remember this visit.'));
}

/** One choice at a time: All, Albums, EPs or Singles, each with its count. */
export const typePicker = (type, counts, actions) => picker('Show', TYPES.map(([id, name]) => ({ id, name, count: counts[id] })), type, actions.pickType);

export const typeName = type => TYPES.find(([id]) => id === type)[1];

export function renderWall(state, actions) {
  const { check, type, hidden, today, more, specialOpen, artists, charting, sort } = state;
  const { visit } = check;
  const first = visit.previousEnd === null;
  const isNew = release => check.found[release.seenKey]?.visit === visit.id;
  // Three months, plus anything new from before them after a long time away.
  const start = threeMonths(today);
  const releases = withoutHidden(check.releases, new Set(hidden.map(artist => artist.key)))
    .filter(release => release.date >= start || (!first && isNew(release)));
  const groups = groupReleases(releases, check.found, visit.id, today, type, sort === 'new' ? byDate : byPopularity(artists, charting));
  const { fresh, earlier, special: { items, newCount } } = groups;

  // Only say "nothing new" when every artist was checked and nothing new is waiting anywhere on the page.
  const nothingNew = check.status === 'done' && !first && !check.unchecked.length && !groups.anyNew;
  const newComing = first ? 0 : groups.coming.filter(isNew).length;
  const since = shortDate(first ? start : localDate(new Date(visit.previousEnd)));
  const albums = fresh.filter(release => release.type === 'album').length, singles = fresh.length - albums;
  const freshCounts = [albums && count(albums, 'new album'), singles && count(singles, ...(NOUNS[type] ?? NOUNS.all))].filter(Boolean);
  const order = sort === 'new' ? 'the newest' : type === 'ep' || type === 'single' ? 'the most popular artists on Spotify'
    : 'albums on Apple’s charts, then the most popular artists on Spotify';
  const specialCount = !first && newCount ? `${items.length}, ${newCount} new` : items.length;
  const specialShown = more.special ?? 14;
  const key = `${type}-${sort}`;

  return frame(state, actions,
    statusLine(state, actions),
    h('div', { class: 'row' }, typePicker(type, groups.counts, actions), sortPicker(state, actions)),
    nothingNew ? h('p', { class: 'lead' }, 'Nothing new since your last visit')
      : freshCounts.length > 0 && h('p', {}, `${new Intl.ListFormat('en').format(freshCounts)} since ${since}. ${first ? 'Each month starts' : 'Each sign starts'} with ${order}.`),
    newComing > 0 && h('p', {}, h('button', { class: 'link', 'data-key': 'new-coming', onClick: () => actions.openTab('coming') }, count(newComing, 'new upcoming release'))),
    check.status === 'done' && type !== 'all' && !groups.counts[type] && h('p', { class: 'lead' }, `No ${typeName(type)} from the last three months`),
    // On a first visit everything is new, so the months say more than one big "New arrivals".
    !first && signed('New arrivals', fresh, { key: `fresh-${key}` }, state, actions),
    months(first ? fresh : earlier, { key }, state, actions),
    items.length > 0 && h('section', {},
      h('button', { class: 'button line', 'data-key': 'special', 'aria-expanded': String(specialOpen), onClick: actions.toggleSpecial }, `Reissues, live and remixes (${specialCount})`),
      specialOpen && shelf({ key: 'special', releases: items, shown: specialShown, small: true, onPick: actions.open, extra: release => !first && isNew(release) && 'New', onMore: () => actions.showMore('special', specialShown, 14, items) })),
    (hidden.length > 0 || check.unmatched.length > 0) && h('footer', { class: 'small-print' },
      hidden.length > 0 && h('section', {}, h('h3', {}, 'Hidden artists'),
        h('ul', {}, hidden.map(artist => h('li', {}, artist.name, ' ', h('button', { class: 'link', 'data-key': `unhide-${artist.key}`, 'aria-label': `Show ${artist.name} again`, onClick: () => actions.unhide(artist.key) }, 'Show again'))))),
      check.unmatched.length > 0 && h('section', {}, h('h3', {}, 'Not in Apple’s catalog'), h('p', {}, check.unmatched.join(', ')))));
}
