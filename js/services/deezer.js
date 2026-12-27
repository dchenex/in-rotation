// Reads song popularity and album names from Deezer, a streaming service with a free public catalog. No key needed.
// Used by the turntable for songs Spotify has no score for, and by the search when Apple won't answer.
import { cleanTitle } from '../rules/releases.js';
import { normalize } from '../rules/text.js';

const BASE = 'https://api.deezer.com/';
const TIMEOUT_MS = 15000;
const COPIES = 3;         // how many copies of one album to look at
const UNCOUNTED = 100000; // the rank every song starts with, before Deezer has counted any plays

export class DeezerError extends Error {}

/**
 * Deezer doesn't let other pages read its plain answers. It offers them as a small script instead (JSONP).
 * The script runs in a hidden, locked frame that can't reach this page or what it saved. It can only pass the answer back.
 */
function askInFrame(path) {
  return new Promise((done, fail) => {
    const frame = document.createElement('iframe');
    frame.setAttribute('sandbox', 'allow-scripts');
    frame.hidden = true;
    const address = `${BASE}${path}&output=jsonp&callback=answer`.replaceAll('&', '&amp;').replaceAll('"', '&quot;');
    frame.srcdoc = `<script>const answer = data => parent.postMessage(data, '*');</script><script src="${address}" onerror="answer(null)"></script>`;
    const end = data => {
      clearTimeout(timer);
      window.removeEventListener('message', hear);
      frame.remove();
      if (data) done(data); else fail(new DeezerError('Deezer didn’t answer'));
    };
    const hear = event => { if (event.source === frame.contentWindow) end(event.data); };
    const timer = setTimeout(end, TIMEOUT_MS);
    window.addEventListener('message', hear);
    document.body.append(frame);
  });
}

export function createDeezer({ ask = askInFrame } = {}) {
  async function list(path, params) {
    const rows = (await ask(`${path}?${new URLSearchParams(params)}`))?.data;
    if (!Array.isArray(rows)) throw new DeezerError('Deezer gave an odd answer'); // or said it's too busy
    return rows;
  }

  const total = tracks => tracks.reduce((sum, track) => sum + (track.rank ?? 0), 0);

  return {
    /**
     * How popular each song on an album is on Deezer, from 0 to 100, as a list of { name, score, seconds }.
     * 0 means not counted yet. Empty when Deezer doesn't have the album.
     */
    async songPopularity({ title, artistName }) {
      const wanted = normalize(artistName);
      // A joint album can be under one of its artists here, so one name may be only part of the other.
      const sameArtist = name => name && (` ${wanted} `.includes(` ${name} `) || ` ${name} `.includes(` ${wanted} `));
      const albums = (await list('search/album', { q: `${artistName} ${title}`, limit: 25 }))
        .filter(album => normalize(cleanTitle(album.title ?? '')) === normalize(title) && sameArtist(normalize(album.artist?.name ?? '')));
      // Deezer counts each copy of an album apart, so use the one people play.
      const copies = await Promise.all(albums.slice(0, COPIES).map(album => list(`album/${album.id}/tracks`, { limit: 300 })));
      const [best = []] = copies.sort((a, b) => total(b) - total(a));
      return best.map(({ title: name, rank, duration }) => ({
        name: name ?? '', seconds: duration ?? 0,
        score: !rank || rank === UNCOUNTED ? 0 : Math.min(100, Math.max(1, Math.round(rank / 10000))),
      }));
    },

    /** The barcode number of an album from the search below, or null. Apple can look an album up by it. */
    async barcode(id) { return (await ask(`album/${id.replace('deezer-', '')}?`))?.upc || null; },

    /** Albums that match some words, best match first, in the app's own shape. Deezer leaves out the dates here. */
    async searchAlbums(text) {
      return (await list('search/album', { q: text, limit: 50 })).map(album => {
        const artistName = album.artist?.name ?? '', title = cleanTitle(album.title ?? '');
        const type = ['ep', 'single'].includes(album.record_type) ? album.record_type : 'album';
        return {
          id: `deezer-${album.id}`, seenKey: `${normalize(artistName)}|${normalize(title)}|${type}`, artistKey: null, artistName, title,
          date: '', type, special: false, trackCount: album.nb_tracks ?? 0, genre: '', explicit: Boolean(album.explicit_lyrics),
          cover: album.cover_xl ?? '', appleUrl: '', copyright: '', plays: 0, rank: null,
        };
      });
    },
  };
}
