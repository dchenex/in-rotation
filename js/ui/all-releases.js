// Draws the All new releases tab: genre buttons, then popular new albums from anyone.
// app.js works out the shelves and swaps the result onto the page.
import { GENRES } from '../rules/charts.js';
import { shortDate } from '../rules/text.js';
import { h } from './dom.js';
import { cover, frame, moreButton, pill, shelf } from './parts.js';

const names = list => new Intl.ListFormat('en').format(list);

export function renderAllReleases(state, actions) {
  const { genre, shelves: { week, popular, more }, loading, loaded, total, missing } = state;
  const shown = (key, step) => state.more[key] ?? step;
  const key = name => `${name}-${genre ?? 'all'}`; // each genre remembers its own "Show more"
  const grow = (name, step, list) => () => actions.showMore(key(name), shown(key(name), step), step, list);
  const line = (name, title, list) => list.length > 0 && shelf({
    key: key(name), title, releases: list, shown: shown(key(name), 10), onMore: grow(name, 10, list), onPick: actions.open,
  });
  const nothing = !week.length && !popular.length;

  return frame(state, actions,
    h('div', {},
      h('p', {}, 'Popular new albums from Apple’s charts, not every release.'),
      h('div', { class: 'row pills', role: 'group', 'aria-label': 'Genre' },
        pill('All', genre === null, () => actions.pickGenre(null)),
        GENRES.map(({ id, name }) => pill(name, genre === id, () => actions.pickGenre(id))))),
    loading && h('p', { role: 'status' }, `Loading Apple’s charts, ${loaded + missing.length} of ${total}…`),
    missing.length > 0 && h('div', { class: 'status' }, h('p', { class: 'notice' }, `${names(missing)} didn’t load. `,
      !loading && h('button', { class: 'button line', 'data-key': 'charts-again', onClick: actions.loadCharts }, 'Try again'))),
    nothing && !loading && h('p', { class: 'lead' }, 'Nothing here from the last 90 days'),
    line('week', 'Out this week', week),
    line('popular', 'Popular this season', popular),
    more.length > 0 && h('section', {},
      h('h2', { class: 'sign' }, 'More from the last 90 days'),
      h('div', { class: 'rack wide' }, more.slice(0, shown(key('more'), 14)).map(release => h('div', {},
        cover(release, { size: 'small', onPick: () => actions.open(release, more) }),
        h('div', { class: 'caption' }, h('strong', {}, release.title), release.artistName, h('span', {}, `${shortDate(release.date)}, ${release.genre}`))))),
      moreButton(key('more'), shown(key('more'), 14), more.length, grow('more', 14, more))));
}
