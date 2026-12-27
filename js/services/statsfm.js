// Reads listening history from stats.fm. The only file that knows how stats.fm works,
// because it has no official interface and could change. Used by the release check and Best of past years.

const BASE = 'https://api.stats.fm/api/v1/users/';
const PAGE = 500;
const TIMEOUT_MS = 30000;

/** reason is 'not-found', 'private' or 'down'. */
export class StatsfmError extends Error {
  constructor(reason) { super(`stats.fm: ${reason}`); this.reason = reason; }
}

export function createStatsfm({ fetchFn = (...args) => fetch(...args) } = {}) {
  async function ask(username, path = '') {
    let response;
    try {
      response = await fetchFn(BASE + encodeURIComponent(username.trim()) + path, { signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch { throw new StatsfmError('down'); }
    if (response.status === 404) throw new StatsfmError('not-found');
    if (response.status === 403) throw new StatsfmError('private');
    if (!response.ok) throw new StatsfmError('down');
    try { return await response.json(); } catch { throw new StatsfmError('down'); }
  }

  // stats.fm gives lists 500 at a time, so keep asking until a page comes back short.
  async function top(username, kind, most) {
    const items = [];
    for (let offset = 0; offset < most; offset += PAGE) {
      const page = (await ask(username, `/top/${kind}?range=lifetime&limit=${PAGE}&offset=${offset}`))?.items;
      if (!Array.isArray(page)) throw new StatsfmError('down');
      items.push(...page);
      if (page.length < PAGE) break;
    }
    return items;
  }

  const appleIds = thing => (thing.externalIds?.appleMusic ?? []).map(String);

  return {
    /** Does nothing if the profile can be read. Otherwise throws, saying why. */
    async checkUser(username) {
      const user = (await ask(username))?.item;
      if (!user) throw new StatsfmError('down');
      const { profile, topArtists } = user.privacySettings ?? {};
      if (profile === false || topArtists === false) throw new StatsfmError('private');
    },

    /** The 1,000 most played artists, most played first. */
    async topArtists(username) {
      return (await top(username, 'artists', 1000)).map(({ artist, streams, position }) => ({
        key: String(artist.id), name: artist.name, plays: streams ?? 0, rank: position, appleIds: appleIds(artist),
      }));
    },

    /** The 2,000 most played albums, most played first. */
    async topAlbums(username) {
      return (await top(username, 'albums', 2000)).map(({ album, streams }) => ({
        id: String(album.id), title: album.name, artistName: album.artists?.[0]?.name ?? '', plays: streams ?? 0,
        date: album.releaseDate == null ? '' : new Date(album.releaseDate).toISOString().slice(0, 10),
        cover: album.image ?? '', appleIds: appleIds(album), trackCount: album.totalTracks ?? 0,
      }));
    },
  };
}
