// Talks to Spotify: signs you in, finds an album's songs, and tells your own Spotify app what to play.
// Used by the player and the turntable. The music comes from your Spotify app, never from this page, so it counts as your listening.
import { cleanTitle } from '../rules/releases.js';
import { matchTracks } from '../rules/songs.js';
import { normalize } from '../rules/text.js';

// Names this app to Spotify. It isn't a secret: Spotify shows it in the address of its sign-in page.
export const CLIENT_ID = '189a4fdad4ce485bb2d5180ae2571171';

const ACCOUNTS = 'https://accounts.spotify.com/';
const API = 'https://api.spotify.com/v1/';
const SCOPES = 'user-read-playback-state user-modify-playback-state'; // see what's playing, and press play and pause
const TIMEOUT_MS = 15000;
const COPIES = 3; // how many copies of one album to look at

/** reason is 'off' (sign in again), 'refused', 'no-device', 'busy' or 'down'. */
export class SpotifyError extends Error {
  constructor(reason) { super(`Spotify: ${reason}`); this.reason = reason; }
}

const base64url = bytes => btoa(String.fromCharCode(...bytes)).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
const randomText = () => base64url(crypto.getRandomValues(new Uint8Array(48)));

/** Where Spotify sends you back to. It refuses the word "localhost", but takes the number that means the same. */
export const returnAddress = ({ protocol, hostname, port }) =>
  `${protocol}//${hostname === 'localhost' ? '127.0.0.1' : hostname}${port ? `:${port}` : ''}/`;

/**
 * `saved` keeps the sign-in in this browser: { get, set }. `place` is the page's address, and `go` opens another one.
 * Signing in uses PKCE: the page makes up a secret, shows Spotify a scrambled copy first, and the real one after.
 * Only the page that started can finish, so no password or app secret is ever here.
 */
export function createSpotify({ saved, place, go, clientId = CLIENT_ID, fetchFn = (...args) => fetch(...args), now = Date.now }) {
  let renewing = null;

  async function send(url, options) {
    try {
      return await fetchFn(url, { ...options, signal: AbortSignal.timeout(TIMEOUT_MS) });
    } catch { throw new SpotifyError('down'); }
  }

  /** Swaps a code, or an old sign-in, for a pass that lasts an hour. */
  async function getPass(fields, old = {}) {
    const reply = await send(`${ACCOUNTS}api/token`, { method: 'POST', body: new URLSearchParams({ client_id: clientId, ...fields }) });
    const answer = await reply.json().catch(() => ({}));
    if (answer.error === 'invalid_grant') { saved.set(null); throw new SpotifyError('off'); }
    if (!reply.ok || !answer.access_token) throw new SpotifyError(reply.status === 429 ? 'busy' : 'down');
    const pass = { access: answer.access_token, refresh: answer.refresh_token ?? old.refresh, until: now() + answer.expires_in * 1000 };
    saved.set(pass);
    return pass;
  }

  async function pass(refused) {
    const kept = saved.get();
    if (!kept?.refresh) throw new SpotifyError('off');
    if (kept.access !== refused && kept.until - now() > 60000) return kept.access;
    // Each renewal can use up the old sign-in, so two requests must share one.
    renewing ??= getPass({ grant_type: 'refresh_token', refresh_token: kept.refresh }, kept).finally(() => { renewing = null; });
    return (await renewing).access;
  }

  async function ask(path, { method = 'GET', body } = {}) {
    const go = access => send(API + path, {
      method, headers: { authorization: `Bearer ${access}`, ...(body && { 'content-type': 'application/json' }) }, body: body && JSON.stringify(body),
    });
    const access = await pass();
    let reply = await go(access);
    if (reply.status === 401) reply = await go(await pass(access));
    if (reply.status === 401) { saved.set(null); throw new SpotifyError('off'); }
    if (reply.status === 403) throw new SpotifyError('refused');
    if (reply.status === 404) throw new SpotifyError('no-device');
    if (reply.status === 429) throw new SpotifyError('busy');
    if (!reply.ok) throw new SpotifyError('down');
    if (method !== 'GET' || reply.status === 204) return null;
    try { return await reply.json(); } catch { throw new SpotifyError('down'); }
  }

  async function tracksOf(id) {
    const all = [];
    for (let more = true; more;) {
      const page = await ask(`albums/${id}/tracks?limit=50&offset=${all.length}`);
      if (!Array.isArray(page?.items)) throw new SpotifyError('down');
      all.push(...page.items);
      more = Boolean(page.next) && page.items.length > 0;
    }
    return all.filter(track => track.is_playable !== false).map(track => ({
      uri: track.uri, name: track.name ?? '', seconds: Math.round((track.duration_ms ?? 0) / 1000),
      disc: track.disc_number ?? 1, number: track.track_number ?? 0, explicit: Boolean(track.explicit),
    }));
  }

  return {
    /** False until this app is registered with Spotify and its ID is filled in above. */
    ready: () => Boolean(clientId),
    connected: () => Boolean(clientId && saved.get()?.refresh),

    /** Leaves for Spotify's sign-in page. */
    async connect() {
      const secret = randomText(), state = randomText();
      const scrambled = base64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(secret))));
      saved.set({ secret, state });
      go(`${ACCOUNTS}authorize?${new URLSearchParams({
        client_id: clientId, response_type: 'code', redirect_uri: returnAddress(place), scope: SCOPES,
        state, code_challenge_method: 'S256', code_challenge: scrambled,
      })}`);
    },

    /** Reads what Spotify added to the address when it sent you back. Gives 'none', 'moved', 'connected' or 'failed'. */
    async finishConnecting() {
      const given = new URLSearchParams(place.search);
      if (!given.has('state') || !(given.has('code') || given.has('error'))) return 'none';
      const started = saved.get();
      if (!started?.secret && place.hostname === '127.0.0.1') {
        // You started at localhost, and what the page saved is there.
        go(`${place.protocol}//localhost${place.port ? `:${place.port}` : ''}/${place.search}`);
        return 'moved';
      }
      if (!started?.secret || started.state !== given.get('state')) return this.connected() ? 'none' : 'failed';
      saved.set(null);
      if (!given.has('code')) return 'failed';
      try {
        await getPass({ grant_type: 'authorization_code', code: given.get('code'), redirect_uri: returnAddress(place), code_verifier: started.secret });
        return 'connected';
      } catch { return 'failed'; }
    },

    /**
     * Finds an album on Spotify and matches its songs to `songs`. Gives { album, uris }, where `uris` lists [song id, Spotify's address].
     * Null when Spotify doesn't have it.
     */
    async findAlbum({ title, artistName, explicit }, songs) {
      const found = (await ask(`search?${new URLSearchParams({ q: `${title} ${artistName}`.slice(0, 250), type: 'album', limit: 10 })}`))?.albums?.items;
      if (!Array.isArray(found)) throw new SpotifyError('down');
      const wanted = normalize(artistName), same = normalize(cleanTitle(title));
      const sameArtist = name => name && (` ${wanted} `.includes(` ${name} `) || ` ${name} `.includes(` ${wanted} `));
      const apart = album => Math.abs((album.total_tracks ?? 0) - songs.length);
      const copies = found.filter(album => album && normalize(cleanTitle(album.name ?? '')) === same && album.artists?.some(artist => sameArtist(normalize(artist.name ?? ''))))
        .sort((a, b) => apart(a) - apart(b)).slice(0, COPIES);
      let best = null;
      for (const { uri, id } of copies) {
        const tracks = await tracksOf(id);
        const uris = matchTracks(songs, tracks);
        // The most songs wins. Between equals, the clean or explicit copy that this one is.
        const score = uris.length + (tracks.some(track => track.explicit) === Boolean(explicit) ? .5 : 0);
        if (uris.length && score > (best?.score ?? 0)) best = { album: uri, uris, score };
      }
      return best && { album: best.album, uris: best.uris };
    },

    /** The places your Spotify is open: { id, name, type, active, private }. */
    async devices() {
      return ((await ask('me/player/devices'))?.devices ?? []).filter(one => one.id && !one.is_restricted)
        .map(one => ({ id: one.id, name: one.name ?? '', type: (one.type ?? '').toLowerCase(), active: Boolean(one.is_active), private: Boolean(one.is_private_session) }));
    },

    /** Starts an album at one of its songs. Spotify carries on with the next songs by itself. */
    play: (deviceId, album, uri) => ask(`me/player/play?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT', body: { context_uri: album, offset: { uri }, position_ms: 0 } }),
    pause: deviceId => ask(`me/player/pause?device_id=${encodeURIComponent(deviceId)}`, { method: 'PUT' }),

    /** The song that's on, as { uri, name }, or null when it's quiet. */
    async nowPlaying() {
      const answer = await ask('me/player');
      return answer?.is_playing && answer.item ? { uri: answer.item.linked_from?.uri ?? answer.item.uri, name: answer.item.name ?? '' } : null;
    },
  };
}
