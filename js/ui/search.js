// Draws the search results, which take the place of a tab while there's something in the search box.
// The box itself is in the header, in parts.js. app.js does the looking up.
import { h } from './dom.js';
import { signed } from './months.js';
import { dots, frame } from './parts.js';

const year = date => date.slice(0, 4);

export function renderSearch(state, actions) {
  const { search: { text, status, releases, from } } = state;
  return frame(state, actions,
    status === 'loading' && h('p', { role: 'status' }, 'Searching', dots()),
    status === 'short' && h('p', { role: 'status' }, 'Keep typing an artist or album'),
    status === 'failed' && h('div', { class: 'status', role: 'status' }, h('p', { class: 'notice' }, 'The search isn’t answering. ',
      h('button', { class: 'button line', 'data-key': 'search-again', onClick: actions.searchAgain }, 'Try again'))),
    status === 'ready' && !releases.length && h('p', { class: 'lead', role: 'status' }, `No albums found for “${text.trim()}”`),
    status === 'ready' && from === 'deezer' && h('p', {}, 'Apple’s search came up empty, so these come from Deezer, without their years.'),
    status === 'ready' && signed('Search results', releases, { key: `search-${text}`, dated: year }, state, actions));
}
