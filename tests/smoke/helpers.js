// Opens the app in a real browser for the smoke tests, with a pretend internet:
// every outside address is answered here, and an address nobody planned for fails the test.
import { createRequire } from 'node:module';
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
/** Thirty silent seconds, so a clip stays on while a test looks around. */
const CLIP = (() => {
  const size = 8000 * 30, wav = Buffer.alloc(44 + size, 128);
  wav.write('RIFF', 0); wav.writeUInt32LE(36 + size, 4); wav.write('WAVEfmt ', 8); wav.writeUInt32LE(16, 16);
  wav.writeUInt16LE(1, 20); wav.writeUInt16LE(1, 22); wav.writeUInt32LE(8000, 24); wav.writeUInt32LE(8000, 28);
  wav.writeUInt16LE(1, 32); wav.writeUInt16LE(8, 34); wav.write('data', 36); wav.writeUInt32LE(size, 40);
  return wav;
})();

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
  trackTimeMillis: 185000, previewUrl: `https://audio-ssl.itunes.apple.com/${id}.m4a`, ...over,
});

/**
 * A small pretend world. `artists` is a list of { id, name, plays, albums }, most played first.
 * Everything can be changed while a test runs.
 */
export function world(over = {}) {
  return {
    user: 'public', artists: [{ id: 1, name: 'Artist 1', plays: 1470, albums: [album(11, 'First Album')] }],
    songs: {}, albums: [], popularity: {}, artistSongs: [], charts: {}, playedAlbums: [], search: [], deezer: { search: [], tracks: {} }, lookupFails: false, asked: [], ...over,
  };
}

async function respond(w, url) {
  const { hostname, pathname, searchParams: q } = url;
  if (hostname === 'fonts.googleapis.com') return { status: 200, contentType: 'text/css', body: '' };
  if (hostname.endsWith('mzstatic.com')) return { status: 200, contentType: 'image/png', body: PIXEL };
  if (hostname === 'audio-ssl.itunes.apple.com') return { status: 200, contentType: 'audio/wav', body: CLIP };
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
export async function openPage(w, { username = 'dan', init, context: more } = {}) {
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
    if (url.href.startsWith(home)) return route.continue();
    w.asked.push(url.href);
    const reply = await respond(w, url);
    if (!reply) { problems.push(`unplanned address: ${url.href}`); return route.abort(); }
    return route.fulfill(reply).catch(() => {});
  });
  await page.clock.install({ time: NOW });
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
