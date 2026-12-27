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

/** One entry per release. Keeps the explicit copy, under whichever artist you play most. */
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
    const owner = release.plays > other.plays ? release : other;
    kept[place] = { ...copy, artistKey: owner.artistKey, plays: owner.plays, rank: owner.rank };
  }
  return kept;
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
