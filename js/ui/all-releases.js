// Draws the All new releases tab: genre buttons, then popular new albums from anyone, by month.
// app.js works out the shelves and swaps the result onto the page.
import { GENRES } from '../rules/charts.js';
import { h } from './dom.js';
import { months } from './months.js';
import { dots, frame, pill, sortPicker } from './parts.js';

const names = list => new Intl.ListFormat('en').format(list);

export function renderAllReleases(state, actions) {
  const { genre, releases, sort, loading, loaded, total, missing } = state;
  // The charts give the most popular first. Albums from the same day keep that order.
  const ordered = sort === 'new' ? [...releases].sort((a, b) => b.date.localeCompare(a.date)) : releases;

  return frame(state, actions,
    h('div', {},
      h('p', {}, 'Popular new albums from Apple’s charts, not every release.'),
      h('div', { class: 'row pills', role: 'group', 'aria-label': 'Genre' },
        pill('All', genre === null, () => actions.pickGenre(null)),
        GENRES.map(({ id, name }) => pill(name, genre === id, () => actions.pickGenre(id))))),
    h('div', { class: 'row' }, sortPicker(state, actions)),
    loading && h('p', { role: 'status' }, `Loading Apple’s charts, ${loaded + missing.length} of ${total}`, dots()),
    missing.length > 0 && h('div', { class: 'status' }, h('p', { class: 'notice' }, `${names(missing)} didn’t load. `,
      !loading && h('button', { class: 'button line', 'data-key': 'charts-again', onClick: actions.loadCharts }, 'Try again'))),
    !releases.length && !loading && h('p', { class: 'lead' }, 'Nothing here from the last three months'),
    months(ordered, { key: `${genre ?? 'all'}-${sort}` }, state, actions));
}
