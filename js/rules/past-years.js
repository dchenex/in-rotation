// Ranks the albums of an earlier year by how much you've played them.
// Used by the Best of past years tab. Pure rules, no network or page.
import { cleanTitle, isSpecial, releaseType } from './releases.js';
import { normalize } from './text.js';

const FIRST_YEAR = 2015;
const nameOf = (artistName, title) => `${normalize(artistName)}|${normalize(cleanTitle(title))}`;

/** Last year first, back to 2015. */
export function yearsOffered(today) {
  const last = Number(today.slice(0, 4)) - 1;
  return Array.from({ length: Math.max(0, last - FIRST_YEAR + 1) }, (_, i) => last - i);
}

/** Your ten most played albums from that year. stats.fm can list one album twice, so add those up. */
export function myRanking(albums, year) {
  const byName = new Map();
  for (const album of [...albums].sort((a, b) => b.plays - a.plays)) {
    if (!album.date.startsWith(String(year))) continue;
    const name = nameOf(album.artistName, album.title);
    const other = byName.get(name);
    byName.set(name, other ? { ...other, plays: other.plays + album.plays } : album);
  }
  return [...byName.values()].sort((a, b) => b.plays - a.plays).slice(0, 10);
}

/** Your plays of one album. stats.fm names only the first artist of a joint album, so that's enough. */
export function playsFor(albums, artistName, title) {
  const artist = `${normalize(artistName)} `, name = normalize(cleanTitle(title));
  return albums
    .filter(album => normalize(cleanTitle(album.title)) === name && artist.startsWith(`${normalize(album.artistName)} `))
    .reduce((sum, album) => sum + album.plays, 0);
}

/** The shape the turntable needs. It looks up the songs, and searches by name if the id is out of date. */
export function playedToRelease(album) {
  const title = cleanTitle(album.title), type = releaseType(album.title);
  return {
    id: album.appleIds[0] ?? `statsfm-${album.id}`, seenKey: `${normalize(album.artistName)}|${normalize(title)}|${type}`,
    artistKey: null, artistName: album.artistName, title, date: album.date, type, special: isSpecial(title),
    trackCount: album.trackCount, genre: '', explicit: false, cover: album.cover, appleUrl: '', copyright: '', plays: album.plays, rank: null,
  };
}
