// Builds the links to Spotify and Album of the Year (AOTY), and opens AOTY beside the app.
// Used by the turntable and Best by year. AOTY's pages are only ever opened, never read.

const words = ({ artistName, title }) => `${artistName} ${title}`;

/** `found` is the album's Spotify address, such as spotify:album:1234, once it's known. Until then the link is a search. */
export const spotifyLink = (release, found) => found ? `https://open.spotify.com/album/${encodeURIComponent(found.split(':').at(-1))}`
  : `https://open.spotify.com/search/${encodeURIComponent(words(release))}/albums`;
export const aotyLink = release => `https://www.albumoftheyear.org/search/?q=${encodeURIComponent(words(release))}`;
export const aotyYearLink = year => `https://www.albumoftheyear.org/list/summary/${year}/`;

let beside = null; // the AOTY window, reused for the next album

/** Opens a page on the right half of the screen, or in a new tab if the browser won't allow that. */
export function openBeside(url) {
  if (beside && !beside.closed) {
    beside.location.href = url;
    beside.focus();
    return;
  }
  const { availWidth, availHeight, availLeft = 0, availTop = 0 } = window.screen;
  const width = Math.floor(availWidth / 2);
  beside = window.open('', '', `popup,width=${width},height=${availHeight},left=${availLeft + availWidth - width},top=${availTop}`);
  if (!beside) {
    window.open(url, '_blank', 'noopener');
    return;
  }
  beside.opener = null; // so AOTY's page can't reach back into this one
  beside.location.href = url;
}
