// Draws the All new releases tab: genre buttons, then popular new albums from anyone.
// app.js works out the shelves and swaps the result onto the page.
import { chartShelves, GENRES } from '../rules/charts.js';
import { h } from './dom.js';
import { frame, pill, shelf, sortPicker } from './parts.js';

const names = list => new Intl.ListFormat('en').format(list);

export function renderAllReleases(state, actions) {
  const { genre, releases, sort, today, loading, loaded, total, missing } = state;
  const shown = (key, step) => state.more[key] ?? step;
  const key = name => `${name}-${genre ?? 'all'}`; // each genre remembers its own "Show more"
  const line = (name, title, list, options = {}) => {
    const step = options.small ? 14 : 10; // two full rows
    return list.length > 0 && shelf({ key: key(name), title, releases: list, shown: shown(key(name), step), onMore: () => actions.showMore(key(name), shown(key(name), step), step, list), onPick: actions.open, ...options });
  };
  const { week, popular, more } = chartShelves(releases, today);

  return frame(state, actions,
    h('div', {},
      h('p', {}, 'Popular new albums from Apple’s charts, not every release.'),
      h('div', { class: 'row pills', role: 'group', 'aria-label': 'Genre' },
        pill('All', genre === null, () => actions.pickGenre(null)),
        GENRES.map(({ id, name }) => pill(name, genre === id, () => actions.pickGenre(id))))),
    h('div', { class: 'row' }, sortPicker(state, actions)),
    loading && h('p', { role: 'status' }, `Loading Apple’s charts, ${loaded + missing.length} of ${total}…`),
    missing.length > 0 && h('div', { class: 'status' }, h('p', { class: 'notice' }, `${names(missing)} didn’t load. `,
      !loading && h('button', { class: 'button line', 'data-key': 'charts-again', onClick: actions.loadCharts }, 'Try again'))),
    !releases.length && !loading && h('p', { class: 'lead' }, 'Nothing here from the last 90 days'),
    sort === 'popular' ? line('top', 'Most popular', releases) : [
      line('week', 'Out this week', week),
      line('popular', 'Popular this season', popular),
      line('more', 'More from the last 90 days', more, { small: true, extra: release => release.genre })]);
}
