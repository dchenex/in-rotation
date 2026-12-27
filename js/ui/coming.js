// Draws the Coming up tab: what your artists have announced but not released yet, soonest first.
// app.js calls it with the same things as the My artists tab, and swaps the result onto the page.
import { withoutHidden } from '../rules/releases.js';
import { groupReleases } from '../rules/visits.js';
import { h } from './dom.js';
import { frame, shelf } from './parts.js';
import { statusLine, typeName, typePicker } from './wall.js';

const NAMES = { ep: 'EP', single: 'Single' };

export function renderComing(state, actions) {
  const { check, type, hidden, today, more } = state;
  const releases = withoutHidden(check.releases, new Set(hidden.map(artist => artist.key)));
  const { coming, comingCounts } = groupReleases(releases, check.found, check.visit.id, today, type);
  const isNew = release => check.visit.previousEnd !== null && check.found[release.seenKey]?.visit === check.visit.id;
  const key = `coming-${type}`, step = 10; // two full rows
  const shown = more[key] ?? step;
  return frame(state, actions,
    statusLine(state, actions),
    typePicker(type, comingCounts, actions),
    coming.length > 0 && shelf({
      key, title: 'Coming up', releases: coming, shown, onPick: actions.open,
      onMore: () => actions.showMore(key, shown, step, coming),
      extra: release => [isNew(release) && 'New', type === 'all' && NAMES[release.type]].filter(Boolean).join(', '),
    }),
    check.status === 'done' && !coming.length && h('p', { class: 'lead' }, type === 'all' ? 'Nothing coming up right now' : `No ${typeName(type)} coming up`));
}
