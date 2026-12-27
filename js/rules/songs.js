// Puts an album's songs in order of popularity. Used by the turntable. Pure rules, no network or page.

const ENOUGH = 100; // fewer listeners than this and the order means little

/** `counts` holds listeners per song id. Songs without a count follow, in album order. */
export function rankSongs(songs, counts) {
  const top = Math.max(0, ...songs.map(song => counts.get(song.id) ?? 0));
  const known = songs.some(song => counts.has(song.id));
  const ranked = known && top >= ENOUGH;
  const shared = songs.map(song => ({ ...song, share: ranked && counts.has(song.id) ? counts.get(song.id) / top : null }));
  if (ranked) shared.sort((a, b) => (b.share ?? -1) - (a.share ?? -1));
  return { songs: shared, ranked, tooNew: known && !ranked };
}
