// Merges Apple's genre charts into one list of popular new albums, and sorts it onto shelves.
// Used by the All new releases tab. Pure rules, no network or page.
import { mergeDuplicates } from './releases.js';
import { addDays, normalize } from './text.js';

/** The numbers are Apple's own ids for its genres. */
export const GENRES = [
  { id: 14, name: 'Pop' }, { id: 18, name: 'Hip-Hop' }, { id: 20, name: 'Alternative' }, { id: 21, name: 'Rock' },
  { id: 7, name: 'Electronic' }, { id: 15, name: 'R&B' }, { id: 6, name: 'Country' }, { id: 11, name: 'Jazz' },
  { id: 17, name: 'Dance' }, { id: 12, name: 'Latin' }, { id: 51, name: 'K-Pop' }, { id: 1153, name: 'Metal' },
  { id: 10, name: 'Singer/Songwriter' }, { id: 5, name: 'Classical' }, { id: 16, name: 'Soundtrack' },
];

/** The overall chart in its own order, then everything else by its best place on any genre chart. */
export function mergeCharts({ overall, genres }, today, artists) {
  const since = addDays(today, -90);
  const wanted = release => release.type === 'album' && !release.special && release.date >= since && release.date <= today;

  const best = new Map(); // id -> { release, place }
  for (const chart of genres.values()) {
    chart.forEach((release, place) => {
      if (!best.has(release.id) || place < best.get(release.id).place) best.set(release.id, { release, place });
    });
  }
  const rest = [...best.values()].sort((a, b) =>
    a.place - b.place || b.release.date.localeCompare(a.release.date) || a.release.title.localeCompare(b.release.title));

  const yours = new Map();
  for (const artist of artists) {
    const name = normalize(artist.name);
    if (!yours.has(name)) yours.set(name, artist); // the list is most played first
  }
  return mergeDuplicates([...overall, ...rest.map(one => one.release)].filter(wanted)).map(release => {
    const artist = yours.get(normalize(release.artistName));
    return artist ? { ...release, artistKey: artist.key, plays: artist.plays, rank: artist.rank } : release;
  });
}

/** The last 7 days, then the ten most popular of the rest, then everything left. Each is newest first. */
export function chartShelves(releases, today) {
  const weekStart = addDays(today, -6);
  const older = releases.filter(release => release.date < weekStart);
  // Albums from the same day stay in order of popularity.
  const newest = list => list.sort((a, b) => b.date.localeCompare(a.date));
  return { week: newest(releases.filter(release => release.date >= weekStart)), popular: newest(older.slice(0, 10)), more: newest(older.slice(10)) };
}
