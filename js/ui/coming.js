// Draws the Coming up tab: what your artists have announced but not released yet, by month, soonest first.
// app.js calls it with the same things as the My artists tab, and swaps the result onto the page.
import { withoutHidden } from '../rules/releases.js';
import { groupReleases } from '../rules/visits.js';
import { h } from './dom.js';
import { months } from './months.js';
import { frame } from './parts.js';
import { statusLine, typeName, typePicker } from './wall.js';

export function renderComing(state, actions) {
  const { check, type, hidden, today } = state;
  const releases = withoutHidden(check.releases, new Set(hidden.map(artist => artist.key)));
  const { coming, comingCounts } = groupReleases(releases, check.found, check.visit.id, today, type);
  const isNew = release => check.visit.previousEnd !== null && check.found[release.seenKey]?.visit === check.visit.id;
  return frame(state, actions,
    statusLine(state, actions),
    typePicker(type, comingCounts, actions),
    months(coming, { key: `coming-${type}`, soonest: true, extra: release => isNew(release) && 'New' }, state, actions),
    check.status === 'done' && !coming.length && h('p', { class: 'lead' }, type === 'all' ? 'Nothing coming up right now' : `No ${typeName(type)} coming up`));
}
