// Draws the My artists tab: the status line, new albums, earlier and upcoming ones, singles and reissues.
// app.js calls it with everything it needs and swaps the result onto the page.
import { withoutHidden } from '../rules/releases.js';
import { groupReleases } from '../rules/visits.js';
import { addDays, count, localDate, shortDate } from '../rules/text.js';
import { h } from './dom.js';
import { problem } from './setup.js';
import { frame, pill, rack, shelf } from './parts.js';

const TYPES = [['album', 'Albums'], ['ep', 'EPs'], ['single', 'Singles']];

function statusLine(state, actions) {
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

export function renderWall(state, actions) {
  const { check, show, hidden, today, more, specialOpen } = state;
  const hiddenKeys = new Set(hidden.map(artist => artist.key));
  const releases = withoutHidden(check.releases, hiddenKeys);
  const groups = groupReleases(releases, check.found, check.visit.id, today, show);
  const first = check.visit.previousEnd === null;
  const fresh = groups.singles.fresh, old = groups.singles.earlier;
  const shown = (key, start) => more[key] ?? start;
  const shelfOf = (key, list, options) => {
    const step = options.small ? 14 : 10; // two full rows
    return list.length > 0 && shelf({ key, releases: list, shown: shown(key, step), onMore: () => actions.showMore(key, shown(key, step), step, list), onPick: actions.open, ...options });
  };
  const rackOf = (key, list, label) => list.length > 0 && rack({ key, label, releases: list, shown: shown(key, 14), onMore: () => actions.showMore(key, shown(key, 14), 28, list), onPick: actions.open });

  // Only say "nothing new" when every artist was checked and nothing new is waiting anywhere on the page.
  const anyNew = groups.special.newCount + groups.newCounts.album + groups.newCounts.ep + groups.newCounts.single > 0;
  const nothingNew = check.status === 'done' && !first && !check.unchecked.length && !anyNew;
  const newComing = first ? 0 : groups.coming.filter(release => check.found[release.seenKey]?.visit === check.visit.id).length;
  const since = shortDate(first ? addDays(today, -90) : localDate(new Date(check.visit.previousEnd)));
  const freshCounts = [groups.fresh.length && count(groups.fresh.length, 'new album'), fresh.length && count(fresh.length, 'new single or EP', 'new singles and EPs'), newComing && count(newComing, 'new upcoming release')].filter(Boolean);
  const { items, newCount } = groups.special;
  const specialCount = !first && newCount ? `${items.length}, ${newCount} new` : items.length;

  return frame(state, actions,
    statusLine(state, actions),
    h('div', { class: 'row', role: 'group', 'aria-label': 'Show' }, TYPES.map(([type, name]) => {
      const n = groups.newCounts[type];
      return pill(n && !(first && show[type]) ? `${name} (${n} new)` : name, show[type], () => actions.toggleType(type), `type-${type}`);
    })),
    nothingNew ? h('p', { class: 'lead' }, 'Nothing new since your last visit')
      : freshCounts.length > 0 && h('p', {}, `${new Intl.ListFormat('en').format(freshCounts)} since ${since}, most played artists first.`),
    shelfOf('fresh', groups.fresh, { title: first ? 'The last 90 days' : 'New arrivals' }),
    (groups.coming.length > 0 || groups.earlier.length > 0) && h('section', {},
      h('h2', { class: 'sign' }, groups.earlier.length ? 'Earlier and coming up' : 'Coming up'),
      shelfOf('coming', groups.coming, { small: true, label: groups.earlier.length > 0 && 'Coming up', tone: () => 'blue' }),
      shelfOf('earlier', groups.earlier, { small: true, label: groups.coming.length > 0 && 'Earlier', tone: () => 'yellow' })),
    (fresh.length > 0 || old.length > 0) && h('section', {},
      h('h2', { class: 'sign' }, fresh.length && !first ? 'New singles and EPs' : 'Singles and EPs'),
      rackOf('singles', fresh),
      rackOf('old-singles', old, fresh.length > 0 && 'Earlier')),
    items.length > 0 && h('section', {},
      h('button', { class: 'button line', 'data-key': 'special', 'aria-expanded': String(specialOpen), onClick: actions.toggleSpecial }, `Reissues, live and remixes (${specialCount})`),
      specialOpen && shelfOf('special', items, { small: true, tone: release => check.found[release.seenKey]?.visit === check.visit.id && !first ? 'red' : 'yellow' })),
    (hidden.length > 0 || check.unmatched.length > 0) && h('footer', { class: 'small-print' },
      hidden.length > 0 && h('section', {}, h('h3', {}, 'Hidden artists'),
        h('ul', {}, hidden.map(artist => h('li', {}, artist.name, ' ', h('button', { class: 'link', 'data-key': `unhide-${artist.key}`, 'aria-label': `Show ${artist.name} again`, onClick: () => actions.unhide(artist.key) }, 'Show again'))))),
      check.unmatched.length > 0 && h('section', {}, h('h3', {}, 'Not in Apple’s catalog'), h('p', {}, check.unmatched.join(', ')))));
}
