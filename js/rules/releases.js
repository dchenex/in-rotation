// Decides what each release is: album, EP or single, a reissue or not, a duplicate or not.
// Used by the Apple reader, the release check and the charts. Pure rules, no network or page.
import { addDays, normalize, threeMonths } from './text.js';

const ENDING = / - (single|ep)$/i;

/** Apple marks singles and EPs only by the end of the name. */
export function releaseType(name) {
  const match = name.trim().match(ENDING);
  return match ? match[1].toLowerCase() : 'album';
}

export function cleanTitle(name) {
  return name.trim().replace(ENDING, '').trim();
}

/** A best guess, from words in the title, at reissues, live albums, remixes and DJ mixes. */
export function isSpecial(title) {
  if (/\b(anniversary|deluxe|expanded|reissue|remaster(ed)?|remix(es|ed)?|dj mix)\b/i.test(title)) return true;
  if (/[([][^)\]]*\blive\b[^)\]]*[)\]]/i.test(title)) return true;
  if (/\blive (at|from|in|on)\b/i.test(title)) return true;
  return /\blive$/i.test(title.trim()) && !/\b(long|to) live$/i.test(title.trim());
}

/** Turns one of Apple's album rows into the shape the rest of the app uses. */
export function toRelease(appleAlbum, artist) {
  const name = appleAlbum.collectionName ?? '';
  const title = cleanTitle(name);
  const type = releaseType(name);
  const artistName = appleAlbum.artistName ?? '';
  return {
    id: String(appleAlbum.collectionId),
    seenKey: `${normalize(artistName)}|${normalize(title)}|${type}`,
    artistKey: artist?.key ?? null,
    artistName,
    title,
    date: (appleAlbum.releaseDate ?? '').slice(0, 10),
    type,
    special: isSpecial(title),
    trackCount: appleAlbum.trackCount ?? 0,
    genre: appleAlbum.primaryGenreName ?? '',
    explicit: appleAlbum.collectionExplicitness === 'explicit',
    cover: (appleAlbum.artworkUrl100 ?? '').replace('100x100', '600x600'),
    appleUrl: appleAlbum.collectionViewUrl ?? '',
    copyright: appleAlbum.copyright ?? '',
    plays: artist?.plays ?? 0,
    rank: artist?.rank ?? null,
  };
}

/**
 * One entry per release. Apple can list one twice under different ids, even with dates a few days apart.
 * Keeps the explicit copy, or the one Apple listed first, under whichever artist you play most.
 * `owners` lists every one of your artists on it, so hiding one doesn't hide the other's album.
 */
export function mergeDuplicates(releases) {
  const kept = [];
  const byId = new Map(), byName = new Map(); // places in `kept`
  for (const release of releases) {
    const sameName = byName.get(release.seenKey) ?? [];
    const place = byId.get(release.id) ?? sameName.find(at => closeDates(kept[at].date, release.date)) ?? kept.length;
    byId.set(release.id, place);
    if (!sameName.includes(place)) byName.set(release.seenKey, [...sameName, place]);
    const other = kept[place];
    if (!other) { kept[place] = release; continue; }
    const better = release.explicit !== other.explicit ? release.explicit
      : release.date !== other.date && Number(release.id) < Number(other.id); // Apple's ids count up
    const copy = better ? release : other;
    const owners = new Map([...ownersOf(other), ...ownersOf(release)].map(owner => [owner.artistKey, owner]));
    kept[place] = ownedBy(copy, [...owners.values()].sort((x, y) => y.plays - x.plays));
  }
  return kept;
}

/** Within 30 days of each other. Further apart, it's more likely a different release with the same name. */
const closeDates = (a, b) => addDays(a < b ? a : b, 30) >= (a < b ? b : a);

const ownersOf = release => release.owners ?? [{ artistKey: release.artistKey, plays: release.plays, rank: release.rank }];
const ownedBy = (release, owners) => ({ ...release, ...owners[0], owners });

/** Leaves out hidden artists. A joint release stays while one of its artists isn't hidden. */
export function withoutHidden(releases, hiddenKeys) {
  return releases.flatMap(release => {
    const owners = ownersOf(release);
    const left = owners.filter(owner => !hiddenKeys.has(owner.artistKey));
    if (!left.length) return [];
    return left.length === owners.length ? [release] : [ownedBy(release, left)];
  });
}

/** Search results with the ones that hold every word you typed first, and how many those are. */
export function bestMatches(text, releases) {
  const words = normalize(text).split(' ');
  const holds = ({ artistName, title }) => { const name = normalize(`${artistName} ${title}`); return words.every(word => name.includes(word)); };
  const exact = releases.filter(holds);
  return { releases: [...exact, ...releases.filter(release => !holds(release))], exact: exact.length };
}

/** How far back to look: this month and the two before, or to your last visit if that was longer ago, up to a year. */
export function windowStart(today, previousVisitEnd) {
  const usual = threeMonths(today);
  if (!previousVisitEnd || previousVisitEnd >= usual) return usual;
  const furthest = addDays(today, -365);
  return previousVisitEnd < furthest ? furthest : previousVisitEnd;
}

/** Sort order: the newest first, then the artists you play most. */
export function byDate(a, b) {
  return b.date.localeCompare(a.date) || b.plays - a.plays;
}

/** Sort order: the artists you play most first, then the newest. */
export function byPlays(a, b) {
  return b.plays - a.plays || b.date.localeCompare(a.date);
}

/**
 * Sort order: albums on Apple's charts first, then the artists the most people listen to, then the newest.
 * Most new releases aren't on a chart and have no play counts yet, so the artist's popularity stands in.
 * `artists` is your list from stats.fm, and `charting` the charts' albums, most popular first.
 */
export function byPopularity(artists, charting = []) {
  const scores = new Map(artists.map(artist => [artist.key, artist.popularity ?? 0]));
  const score = release => Math.max(...ownersOf(release).map(owner => scores.get(owner.artistKey) ?? 0));
  // The chart may hold another copy of an album, so match by name too.
  const places = new Map(charting.flatMap((release, place) => [[release.id, place], [release.seenKey, place]]));
  const place = release => places.get(release.id) ?? places.get(release.seenKey) ?? charting.length;
  return (a, b) => place(a) - place(b) || score(b) - score(a) || byDate(a, b);
}

/** Splits releases into months, newest month first unless `soonest`. Inside a month the order stays as it was. */
export function byMonth(releases, soonest = false) {
  const months = new Map();
  for (const release of releases) {
    const month = release.date.slice(0, 7);
    months.set(month, [...(months.get(month) ?? []), release]);
  }
  const list = [...months].map(([month, inside]) => ({ month, releases: inside })).sort((a, b) => a.month.localeCompare(b.month));
  return soonest ? list : list.reverse();
}
