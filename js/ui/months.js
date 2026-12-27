// Lays releases out under hanging signs: one for each month, with albums on walnut and singles and EPs as 45s.
// Used by the My artists, Coming up and All new releases tabs, and the search.
import { byMonth } from '../rules/releases.js';
import { count, monthName } from '../rules/text.js';
import { h } from './dom.js';
import { fortyFives, hangingSign, shelf } from './parts.js';

const isAlbum = release => release.type === 'album';
/** Albums, then the rest: the order they stand in under a sign. */
const asPlaced = releases => [...releases.filter(isAlbum), ...releases.filter(release => !isAlbum(release))];

/**
 * One sign with everything under it. `key` keeps its "Show more" apart from the others.
 * `row` is what stands under the turntable when one is picked: the whole tab, or just this sign.
 */
export function signed(title, releases, { key, extra, dated, row = asPlaced(releases) }, { more }, actions) {
  const albums = releases.filter(isAlbum), singles = releases.filter(release => !isAlbum(release));
  const part = (draw, name, list, start, step, options) => {
    const id = `${key}-${name}`, shown = more[id] ?? start;
    return list.length > 0 && draw({ key: id, releases: list, shown, extra, dated, onPick: release => actions.open(release, row), onMore: () => actions.showMore(id, shown, step, list), ...options });
  };
  const note = [albums.length && count(albums.length, 'album'), singles.length && count(singles.length, 'single or EP', 'singles and EPs')].filter(Boolean).join(', ');
  return releases.length > 0 && h('section', { class: 'signed' },
    hangingSign(title, note),
    part(shelf, 'albums', albums, 10, 10),
    part(fortyFives, 'singles', singles, 12, 24, { label: albums.length > 0 && 'Singles and EPs' }));
}

/** A sign for each month. `soonest` puts the nearest month first, for what isn't out yet. */
export function months(releases, { key, soonest, extra }, state, actions) {
  const list = byMonth(releases, soonest);
  const row = list.flatMap(one => asPlaced(one.releases));
  return list.map(one => signed(monthName(one.month), one.releases, { key: `${one.month}-${key}`, extra, row }, state, actions));
}
