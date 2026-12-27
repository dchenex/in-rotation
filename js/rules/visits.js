// Decides when a new visit starts, which releases are new in it, and which shelf each goes on.
// Used by the release check and the wall. Pure rules, no network or page.
import { byDate } from './releases.js';
import { addDays } from './text.js';

export const VISIT_GAP_MS = 6 * 60 * 60 * 1000;

/** Carries on the current visit, or starts the next one after six hours away. */
export function beginVisit(visit, now) {
  if (!visit) return { id: 1, lastUsed: now, previousEnd: null };
  if (now - visit.lastUsed < VISIT_GAP_MS) return { ...visit, lastUsed: now };
  return { id: visit.id + 1, lastUsed: now, previousEnd: visit.lastUsed };
}

/**
 * Notes the visit each release was first found in. An upcoming one counts again once it's out,
 * and so does a release with the same name as one from over half a year earlier.
 */
export function recordFound(found, releases, visitId, today) {
  const next = { ...found };
  for (const { seenKey, date } of releases) {
    const out = date <= today;
    const known = next[seenKey];
    const another = known && date > addDays(known.date, 180);
    if (!known || another || (out && !known.out)) next[seenKey] = { visit: visitId, out, date };
  }
  return next;
}

/** Sorts releases onto the wall's shelves, newest first. Upcoming ones go soonest first. `show` says which types are switched on. */
export function groupReleases(releases, found, visitId, today, show) {
  const groups = {
    fresh: [], earlier: [], coming: [],
    singles: { fresh: [], earlier: [] },
    special: { items: [], newCount: 0 },
    newCounts: { album: 0, ep: 0, single: 0 },
  };
  for (const release of [...releases].sort(byDate)) {
    const isNew = found[release.seenKey]?.visit === visitId;
    if (release.special) {
      groups.special.items.push(release);
      if (isNew) groups.special.newCount += 1;
      continue;
    }
    if (isNew) groups.newCounts[release.type] += 1;
    if (!show[release.type]) continue;
    if (release.date > today) groups.coming.push(release);
    else (release.type === 'album' ? groups : groups.singles)[isNew ? 'fresh' : 'earlier'].push(release);
  }
  groups.coming.sort((a, b) => a.date.localeCompare(b.date));
  return groups;
}
