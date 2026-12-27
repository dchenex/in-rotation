// Draws the My artists tab: the status line, new and earlier albums, singles and reissues.
// coming.js borrows the status line and the type picker.
// app.js calls it with everything it needs and swaps the result onto the page.
import { byDate, byPopularity, withoutHidden } from '../rules/releases.js';
import { groupReleases } from '../rules/visits.js';
import { addDays, count, localDate, shortDate } from '../rules/text.js';
import { h } from './dom.js';
import { problem } from './setup.js';
import { frame, picker, shelf, sortPicker } from './parts.js';

const TYPES = [['all', 'All'], ['album', 'Albums'], ['ep', 'EPs'], ['single', 'Singles']];
const NOUN = { all: 'album', album: 'album', ep: 'EP', single: 'single' };

export function statusLine(state, actions) {
  const { check, username, saving } = state;
  const { status, checked, total, unchecked, savedArtistsFrom } = check;
  const n = total.toLocaleString('en-US');
  const text = status === 'failed' ? 'Couldn’t check for new releases'
    : !total ? (status === 'done' ? 'stats.fm has no plays for this name yet' : 'Reading your artists from stats.fm…')
    : checked === total ? `Checked all ${n} artists` : `Checked ${checked.toLocaleString('en-US')} of ${n} artists`;
  return h('div', { class: 'status' },
    h('div', { class: 'row' },
      h('span', {}, h('strong', {}, username), ' ', h('button', { class: 'link', 'data-key': 'change', 'aria-label': 'Change username', onClick: actions.changeUser }, 'change')),
      h('span', { 'data-status': status }, text),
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
  const hiddenKeys = new Set(hidden.map(artist => artist.key));
  const releases = withoutHidden(check.releases, hiddenKeys);
  const groups = groupReleases(releases, check.found, check.visit.id, today, type, sort === 'new' ? byDate : byPopularity(artists, charting));
  const singles = type === 'ep' || type === 'single'; // they come in numbers, so they get smaller records
  const first = check.visit.previousEnd === null;
  const fresh = groups.singles.fresh, old = groups.singles.earlier;
  const shown = (key, start) => more[key] ?? start;
  const shelfOf = (key, list, options) => {
    const step = options.small ? 14 : 10; // two full rows
    return list.length > 0 && shelf({ key, releases: list, shown: shown(key, step), onMore: () => actions.showMore(key, shown(key, step), step, list), onPick: actions.open, ...options });
  };

  // Only say "nothing new" when every artist was checked and nothing new is waiting anywhere on the page.
  const nothingNew = check.status === 'done' && !first && !check.unchecked.length && !groups.anyNew;
  const newComing = first ? 0 : groups.coming.filter(release => check.found[release.seenKey]?.visit === check.visit.id).length;
  const since = shortDate(first ? addDays(today, -90) : localDate(new Date(check.visit.previousEnd)));
  const freshCounts = [groups.fresh.length && count(groups.fresh.length, `new ${NOUN[type]}`), fresh.length && count(fresh.length, 'new single or EP', 'new singles and EPs')].filter(Boolean);
  const { items, newCount } = groups.special;
  const specialCount = !first && newCount ? `${items.length}, ${newCount} new` : items.length;

  return frame(state, actions,
    statusLine(state, actions),
    h('div', { class: 'row' }, typePicker(type, groups.counts, actions), sortPicker(state, actions)),
    nothingNew ? h('p', { class: 'lead' }, 'Nothing new since your last visit')
      : freshCounts.length > 0 && h('p', {}, `${new Intl.ListFormat('en').format(freshCounts)} since ${since}${sort === 'new' ? ', newest first.' : singles ? '. The most popular artists on Spotify come first.' : '. Albums on Apple’s charts come first, then the most popular artists on Spotify.'}`),
    newComing > 0 && h('p', {}, h('button', { class: 'link', 'data-key': 'new-coming', onClick: () => actions.openTab('coming') }, count(newComing, 'new upcoming release'))),
    check.status === 'done' && type !== 'all' && !groups.counts[type] && h('p', { class: 'lead' }, `No ${typeName(type)} from the last 90 days`),
    shelfOf(`fresh-${type}-${sort}`, groups.fresh, { small: singles, title: first ? 'The last 90 days' : 'New arrivals' }),
    shelfOf(`earlier-${type}-${sort}`, groups.earlier, { small: true, title: 'Earlier' }),
    (fresh.length > 0 || old.length > 0) && h('section', {},
      h('h2', { class: 'sign' }, fresh.length && !first ? 'New singles and EPs' : 'Singles and EPs'),
      shelfOf('singles', fresh, { small: true }),
      shelfOf('old-singles', old, { small: true, label: fresh.length > 0 && 'Earlier' })),
    items.length > 0 && h('section', {},
      h('button', { class: 'button line', 'data-key': 'special', 'aria-expanded': String(specialOpen), onClick: actions.toggleSpecial }, `Reissues, live and remixes (${specialCount})`),
      specialOpen && shelfOf('special', items, { small: true, extra: release => check.found[release.seenKey]?.visit === check.visit.id && !first && 'New' })),
    (hidden.length > 0 || check.unmatched.length > 0) && h('footer', { class: 'small-print' },
      hidden.length > 0 && h('section', {}, h('h3', {}, 'Hidden artists'),
        h('ul', {}, hidden.map(artist => h('li', {}, artist.name, ' ', h('button', { class: 'link', 'data-key': `unhide-${artist.key}`, 'aria-label': `Show ${artist.name} again`, onClick: () => actions.unhide(artist.key) }, 'Show again'))))),
      check.unmatched.length > 0 && h('section', {}, h('h3', {}, 'Not in Apple’s catalog'), h('p', {}, check.unmatched.join(', ')))));
}
