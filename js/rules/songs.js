// Works out how popular an album's songs are. Used by the turntable. Pure rules, no network or page.
import { normalize } from './text.js';

const ENOUGH = 3; // with fewer songs known than this, the order means little

/** "Tyrants (feat. Omar Apollo)" and "TYRANTS" are the same song. */
const plain = name => normalize(name.replace(/\s*[([](feat\.|ft\.|featuring|with)\s[^)\]]*[)\]]/gi, ''));

/**
 * Matches `counted`, a list of { name, score }, to the album's songs. Gives a Map of song id to score. A score of 0 means unknown.
 * With `seconds` too, a song spelled differently still matches by its place on the album, if it's as long.
 */
export function scoreByName(songs, counted) {
  const best = new Map();
  for (const { name, score } of counted) best.set(plain(name), Math.max(best.get(plain(name)) ?? 0, score));
  const inPlace = (song, i) => counted.length === songs.length && Math.abs(counted[i].seconds - song.seconds) <= 3 ? counted[i].score : 0;
  return new Map(songs.map((song, i) => [song.id, best.get(plain(song.name)) ?? inPlace(song, i)]).filter(([, score]) => score > 0));
}

/** The same, from a plain list of names with the most popular first. */
export function scoreByPlace(songs, names) {
  return scoreByName(songs, names.map((name, place) => ({ name, score: names.length - place })));
}

/** Whether enough songs have a score to compare them. Otherwise one lucky match would look like the hit. */
export function canCompare(songs, scores) {
  const known = songs.filter(song => scores.has(song.id)).length;
  return songs.length > 1 && known >= Math.min(ENOUGH, songs.length);
}

/** The ids of the three most popular songs, or of the top one when the album has under six. */
export function favorites(songs, scores) {
  const best = songs.filter(song => scores.has(song.id)).sort((a, b) => scores.get(b.id) - scores.get(a.id));
  return new Set(best.slice(0, songs.length < 6 ? 1 : 3).map(song => song.id));
}
