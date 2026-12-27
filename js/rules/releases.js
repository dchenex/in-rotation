// Decides what each release is: album, EP or single, a reissue or not, a duplicate or not.
// Used by the Apple reader, the release check and the charts. Pure rules, no network or page.
import { addDays, normalize } from './text.js';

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
 * One entry per release. Keeps the explicit copy, under whichever artist you play most.
 * `owners` lists every one of your artists on it, so hiding one doesn't hide the other's album.
 */
export function mergeDuplicates(releases) {
  const kept = [];
  const places = new Map();
  for (const release of releases) {
    const names = [`id:${release.id}`, `name:${release.seenKey}|${release.date}`];
    const place = names.map(n => places.get(n)).find(p => p !== undefined) ?? kept.length;
    names.forEach(n => places.set(n, place));
    const other = kept[place];
    if (!other) { kept[place] = release; continue; }
    const copy = release.explicit && !other.explicit ? release : other;
    const owners = new Map([...ownersOf(other), ...ownersOf(release)].map(owner => [owner.artistKey, owner]));
    kept[place] = ownedBy(copy, [...owners.values()].sort((x, y) => y.plays - x.plays));
  }
  return kept;
}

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

/** How far back to look: 90 days, or to your last visit if that was longer ago, up to a year. */
export function windowStart(today, previousVisitEnd) {
  const usual = addDays(today, -90);
  if (!previousVisitEnd || previousVisitEnd >= usual) return usual;
  const furthest = addDays(today, -365);
  return previousVisitEnd < furthest ? furthest : previousVisitEnd;
}

/** Sort order: the artists you play most first, then the newest. */
export function byPlays(a, b) {
  return b.plays - a.plays || b.date.localeCompare(a.date);
}
