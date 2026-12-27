// Opens the app in a real browser for the smoke tests, with a pretend internet:
// every outside address is answered here, and an address nobody planned for fails the test.
import { createRequire } from 'node:module';
import { readFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { createServer } from '../../server.js';

let chromium;
try {
  ({ chromium } = createRequire(import.meta.url)('playwright'));
} catch {
  throw new Error('Playwright is missing. Run: npm install --no-save playwright && npx playwright install chromium');
}

export const NOW = new Date('2026-12-26T20:00:00Z'); // noon in Los Angeles
export const HOUR = 3600000;

const PIXEL = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==', 'base64');
const json = body => ({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(body) });
export const answer = json;
export const failure = { status: 503, headers: { 'access-control-allow-origin': '*' }, body: 'busy' };

/** An Apple album row. */
export const album = (id, name, date = '2026-12-01', over = {}) => ({
  wrapperType: 'collection', collectionId: id, collectionName: name, artistName: 'Artist 1', releaseDate: `${date}T08:00:00Z`,
  trackCount: 3, primaryGenreName: 'Pop', collectionExplicitness: 'notExplicit', artworkUrl100: `https://is1-ssl.mzstatic.com/${id}/100x100bb.jpg`,
  collectionViewUrl: `https://music.apple.com/us/album/${id}`, copyright: '℗ 2026 Some Label', ...over,
});
export const song = (id, name, number, over = {}) => ({
  wrapperType: 'track', kind: 'song', trackId: id, trackName: name, artistId: 9000, artistName: 'Artist 1', discNumber: 1, trackNumber: number,
  trackTimeMillis: 185000, ...over,
});

/**
 * A small pretend world. `artists` is a list of { id, name, plays, albums }, most played first.
 * Everything can be changed while a test runs.
 */
export function world(over = {}) {
  return {
    user: 'public', artists: [{ id: 1, name: 'Artist 1', plays: 1470, albums: [album(11, 'First Album')] }],
    songs: {}, albums: [], popularity: {}, artistSongs: [], charts: {}, playedAlbums: [], search: [], deezer: { search: [], tracks: {} }, lookupFails: false, spotify: onSpotify('First Album', []), asked: [], ...over,
  };
}

/** What the pretend Spotify has of an album: the songs named, and a computer with Spotify open. */
export const onSpotify = (title, names, over = {}) => ({
  albums: [{ id: 'al1', uri: 'spotify:album:al1', name: title, total_tracks: names.length, artists: [{ name: 'Artist 1' }] }],
  tracks: names.map((name, i) => ({ uri: `spotify:track:${name}`, name, duration_ms: 185000, disc_number: 1, track_number: i + 1 })),
  devices: [{ id: 'pc', name: 'My PC', type: 'Computer', is_active: false }], on: null, told: [], ...over,
});

function respondSpotify(s, { pathname }, request) {
  const headers = { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' };
  if (request.method() === 'OPTIONS') return { status: 204, headers };
  if (pathname === '/api/token') return json({ access_token: 'pass', refresh_token: 'again', expires_in: 3600 });
  if (pathname === '/v1/search') return s.down ? failure : json({ albums: { items: s.albums } });
  if (pathname.endsWith('/tracks')) return json({ items: s.tracks, next: null });
  if (pathname === '/v1/me/player/devices') return json({ devices: s.devices });
  if (pathname === '/v1/me/player') return s.on ? json({ is_playing: true, item: s.tracks.find(track => track.uri === s.on) }) : { status: 204, headers };
  if (s.refuses) return { status: 403, headers, body: '{}' };
  if (pathname === '/v1/me/player/play') { s.on = request.postDataJSON().offset.uri; s.told.push(s.on); }
  if (pathname === '/v1/me/player/pause') { s.on = null; s.told.push('pause'); }
  return { status: 204, headers };
}

async function respond(w, url, request) {
  const { hostname, pathname, searchParams: q } = url;
  if (hostname === 'fonts.googleapis.com') return { status: 200, contentType: 'text/css', body: '' };
  if (hostname.endsWith('mzstatic.com')) return { status: 200, contentType: 'image/png', body: PIXEL };
  if (hostname === 'accounts.spotify.com' && pathname === '/authorize') { // you say yes at once
    const back = new URL(q.get('redirect_uri'));
    back.search = new URLSearchParams(w.spotify.saysNo ? { error: 'access_denied', state: q.get('state') } : { code: 'code', state: q.get('state') });
    return { status: 302, headers: { location: back.href } };
  }
  if (hostname === 'accounts.spotify.com' || hostname === 'api.spotify.com') return respondSpotify(w.spotify, url, request);
  if (hostname === 'api.stats.fm') {
    if (w.user === 'down') return failure;
    if (w.user === 'missing') return { ...failure, status: 404 };
    // stats.fm's search gives every album in this world under its Apple id. `popularity` is a score per song name.
    if (pathname.endsWith('/search')) return w.popularity === 'down' ? failure : json({ items: { albums: w.artists.flatMap(a => a.albums ?? []).map(a => ({ id: a.collectionId, name: a.collectionName, externalIds: { appleMusic: [String(a.collectionId)] } })) } });
    if (pathname.endsWith('/tracks')) return json({ items: Object.entries(w.popularity).map(([name, spotifyPopularity]) => ({ name, spotifyPopularity })) });
    if (pathname.endsWith('/top/artists')) return json({ items: w.artists.map((a, i) => ({ position: i + 1, streams: a.plays, artist: { id: a.id, name: a.name, spotifyPopularity: a.popularity, externalIds: { appleMusic: a.noApple ? [] : [String(a.id)] } } })) });
    if (pathname.endsWith('/top/albums')) return json({ items: q.get('offset') === '0' ? w.playedAlbums : [] });
    return json({ item: { privacySettings: { profile: w.user !== 'private', topArtists: true } } });
  }
  if (hostname === 'api.deezer.com') { // it answers with a script
    if (w.deezer === 'down') return failure;
    if (/^\/album\/\d+$/.test(pathname)) return { status: 200, contentType: 'text/javascript', body: `${q.get('callback')}(${JSON.stringify({ upc: w.deezer.upc })})` };
    const data = pathname === '/search/album' ? w.deezer.search : w.deezer.tracks[pathname.split('/')[2]];
    return { status: 200, contentType: 'text/javascript', body: `${q.get('callback')}(${JSON.stringify({ data })})` };
  }
  if (hostname === 'itunes.apple.com') {
    if (pathname.includes('/rss/')) return w.charts[pathname.match(/genre=(\d+)/)?.[1] ?? 'all'] ?? json({ feed: {} });
    if (pathname === '/search') return typeof w.search === 'function' ? w.search(q.get('term')) : json({ results: w.search });
    if (q.has('upc')) return json({ results: q.get('upc') === '123' ? w.albums : [] });
    const ids = q.get('id').split(',');
    if (q.get('entity') === 'song') {
      if (ids[0] === '9000') return json({ results: w.artistSongs.map((trackName, i) => ({ kind: 'song', trackId: i, trackName })) });
      const songs = w.songs[ids[0]];
      if (typeof songs === 'function') return songs();
      const row = [...w.artists.flatMap(a => a.albums ?? []), ...w.albums, ...(typeof w.search === 'function' ? [] : w.search)].find(a => String(a.collectionId) === ids[0]);
      return json({ results: row ? [row, ...(songs ?? [])] : [] });
    }
    if (q.get('entity') === 'album') {
      if (typeof w.lookupFails === 'function' ? w.lookupFails(ids) : w.lookupFails) return failure;
      return json({ results: w.artists.filter(a => ids.includes(String(a.id))).flatMap(a => [{ wrapperType: 'artist', artistId: a.id }, ...(a.albums ?? [])]) });
    }
    return json({ results: w.albums.filter(a => ids.includes(String(a.collectionId))) });
  }
  return null;
}

/** Opens the page. Call `close` at the end: it fails the test if the page asked for anything unplanned. */
export async function openPage(w, { username = 'dan', init, connected = true, context: more } = {}) {
  const server = createServer(fileURLToPath(new URL('../..', import.meta.url)));
  await new Promise(done => server.listen(0, '127.0.0.1', done));
  const home = `http://127.0.0.1:${server.address().port}/`;
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 1280, height: 900 }, timezoneId: 'America/Los_Angeles', ...more });
  const page = await context.newPage();
  page.setDefaultTimeout(5000);
  const problems = [];
  page.on('pageerror', error => problems.push(`page error: ${error.message}`));
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.pathname === '/js/services/spotify.js') { // the tests pretend the app is registered
      const code = await readFile(new URL('../../js/services/spotify.js', import.meta.url), 'utf8');
      return route.fulfill({ contentType: 'text/javascript', body: code.replace(/CLIENT_ID = '.*?'/, "CLIENT_ID = 'tests'") });
    }
    if (url.href.startsWith(home)) return route.continue();
    w.asked.push(url.href);
    const reply = await respond(w, url, route.request());
    if (!reply) { problems.push(`unplanned address: ${url.href}`); return route.abort(); }
    return route.fulfill(reply).catch(() => {});
  });
  await page.clock.install({ time: NOW });
  if (connected) await page.addInitScript(until => window === window.top && localStorage.setItem('in-rotation:spotify', JSON.stringify({ access: 'pass', refresh: 'again', until })), NOW.getTime() + HOUR);
  if (init) await page.addInitScript(init);
  await page.goto(home);
  if (username) {
    await page.getByLabel('stats.fm username').fill(username);
    await page.getByRole('button', { name: 'Find new releases' }).click();
  }
  return {
    page, context, problems,
    /** Waits until the check has finished. */
    done: () => page.getByText(/^Checked (all|\d+ of)/).and(page.locator('[data-status=done]')).waitFor(),
    async close() {
      await browser.close();
      await new Promise(done => server.close(done));
      if (problems.length) throw new Error(problems.join('\n'));
    },
  };
}
