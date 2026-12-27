// Works out where each song sits on the record, and how far the arm swings to reach it. Used by the turntable.
// Pure rules, no network or page. Every length is a millimeter on the real player, a Pro-Ject Debut EVO 2.

/** The deck is `width` by `depth`. The record turns around `hub`. The arm turns around `pivot`, and its needle is `reach` away. */
export const PLAYER = { width: 415, depth: 320, hub: [165, 160], pivot: [347, 78], reach: 218.5, record: 148 };

// Songs run from the outside in, as on any record.
const OUTSIDE = 143, INSIDE = 64;

/** How far from the middle each song starts. A song's band is as wide as the song is long. */
export function songStarts(songs) {
  const lengths = songs.map(song => Math.max(1, song.seconds || 0));
  const total = lengths.reduce((sum, seconds) => sum + seconds, 0);
  let played = 0;
  return lengths.map(seconds => {
    const start = OUTSIDE - (OUTSIDE - INSIDE) * played / total;
    played += seconds;
    return start;
  });
}

/** The rings to draw between songs, from the inside out. Very short songs share one, so rings never touch. */
export function rings(songs) {
  if (!songs.length) return [];
  const apart = [INSIDE];
  for (const start of songStarts(songs).reverse()) if (start - apart.at(-1) >= 2.4) apart.push(start);
  return apart;
}

/** Degrees the arm turns from pointing straight at you until its needle is `far` from the record's middle. */
export function armAngle(far, { hub, pivot, reach } = PLAYER) {
  const across = pivot[0] - hub[0], down = hub[1] - pivot[1], apart = Math.hypot(across, down);
  const toMiddle = Math.atan2(across, down);
  const short = Math.acos((reach ** 2 + apart ** 2 - far ** 2) / (2 * reach * apart));
  return (toMiddle - short) * 180 / Math.PI;
}
