// Picks albums and checks the turntable: songs, playing through Spotify, popularity, links and going back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { onSpotify, openPage, world, album, song, answer, failure } from './helpers.js';

const check = (name, w, run, options) => test(name, async () => {
  const app = await openPage(w, options);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const songs = [song(1, 'Alpha', 1), song(2, 'Bravo', 2), song(3, 'Charlie', 3), song(4, 'Delta', 4), song(5, 'Echo', 5), song(6, 'Foxtrot (feat. B)', 6)];
const small = (over = {}) => world({ songs: { 11: songs }, popularity: { Alpha: 40, Bravo: 80, Foxtrot: 60 }, spotify: onSpotify('First Album', ['Alpha', 'Bravo', 'Delta', 'Echo', 'Foxtrot']), ...over });
const pick = (page, title) => page.getByRole('button', { name: `Artist 1, ${title}`, exact: true }).click();
const names = page => page.locator('.song .name').allTextContents();

check('shows the album, its details and its links', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('heading', { name: 'First Album' }).waitFor();
  await page.getByText('Dec 1, 2026, 3 songs, Pop').waitFor();
  await page.getByText('You’ve played Artist 1 1,470 times. Your #1.').waitFor();
  await page.getByText('℗ 2026 Some Label').waitFor();
  await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
  assert.match(await page.locator('.record img').getAttribute('src'), /mzstatic\.com\/11\//);
  assert.equal(await page.getByRole('link', { name: 'Spotify' }).getAttribute('href'), 'https://open.spotify.com/album/al1');
  assert.match(await page.getByRole('link', { name: 'AOTY ratings' }).getAttribute('href'), /albumoftheyear\.org\/search/);
  assert.equal(await page.getByRole('link', { name: 'Apple Music' }).getAttribute('href'), 'https://music.apple.com/us/album/11');
});
const starred = page => page.locator('.song:has(.star) .name').evaluateAll(all => all.map(name => name.firstChild.data));
const inOrder = songs.map(one => one.trackName);
const shown = page => page.locator('.song .name').evaluateAll(all => all.map(name => name.firstChild.data));
check('songs keep album order, with bars and stars for popularity', small(), async page => {
  await pick(page, 'First Album');
  await page.getByText(/Spotify popularity score, from stats\.fm/).waitFor();
  assert.deepEqual(await shown(page), inOrder);
  assert.deepEqual(await starred(page), ['Alpha', 'Bravo', 'Foxtrot (feat. B)']);
  assert.deepEqual(await page.locator('.bar i').evaluateAll(all => all.map(e => e.style.width)), ['40%', '80%', '60%']);
  assert.equal(await page.getByLabel(/key/i).count(), 0);
});
check('when Spotify misses a song, every bar comes from Deezer', small({ deezer: { search: [{ id: 5, title: 'First Album', artist: { name: 'Artist 1' } }],
  tracks: { 5: ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo', 'Foxtrot'].map((title, i) => ({ title, rank: 200000 + i * 100000, duration: 185 })) } } }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/popular each song is on Deezer/).waitFor();
  assert.deepEqual(await page.locator('.bar i').evaluateAll(all => all.map(e => e.style.width)), ['20%', '30%', '40%', '50%', '60%', '70%']);
  assert.deepEqual(await starred(page), ['Delta', 'Echo', 'Foxtrot (feat. B)']);
  assert.equal(await page.locator('iframe').count(), 0, 'the frame that asked is gone');
});
check('a new album gets stars from Apple’s order, asked once a day', small({ popularity: { Alpha: 0 }, artistSongs: ['Old Hit', 'Echo', 'Alpha', 'Foxtrot', 'Delta'] }), async (page, w) => {
  await pick(page, 'First Album');
  await page.getByText(/the order Apple lists/).waitFor();
  assert.deepEqual(await shown(page), inOrder);
  assert.deepEqual(await starred(page), ['Alpha', 'Echo', 'Foxtrot (feat. B)']);
  assert.equal(await page.locator('.bar').count(), 0);
  w.asked.length = 0;
  await page.reload();
  await pick(page, 'First Album');
  await page.getByText(/the order Apple lists/).waitFor();
  assert.equal(w.asked.filter(url => url.includes('id=9000')).length, 0);
});
check('says when it is too early to tell', small({ popularity: {}, artistSongs: ['Old Hit', 'Bravo'] }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/no popularity scores for these songs/).waitFor();
  assert.deepEqual(await starred(page), []);
});
check('a long album shows every song', small({ songs: { 11: Array.from({ length: 25 }, (_, i) => song(i + 1, `S${i + 1}`, i + 1)) } }), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'S25 can’t play yet' }).waitFor();
  assert.equal((await names(page)).length, 25);
});
check('songs still play when popularity does not load', small({ popularity: 'down', deezer: 'down' }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/popularity didn’t load/).waitFor();
  await page.getByRole('button', { name: 'Play Alpha' }).click();
  await page.getByRole('button', { name: 'Stop Alpha' }).waitFor();
});
const motion = page => page.evaluate(() => ({ spin: getComputedStyle(document.querySelector('.label')).animationPlayState, name: getComputedStyle(document.querySelector('.label')).animationName, arm: getComputedStyle(document.querySelector('.arm')).transform }));
check('playing spins the record and moves the arm, one song at a time', small(), async (page, w) => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
  const still = await motion(page);
  assert.equal(still.spin, 'paused');
  await page.evaluate(() => { window.deck = document.querySelector('.label'); });
  await page.getByRole('button', { name: 'Play Alpha' }).click();
  await page.getByRole('button', { name: 'Play Bravo' }).click();
  await page.getByText('Playing Bravo in Spotify on My PC').waitFor();
  // Bravo is the second of six songs of one length, so it starts a sixth of the way in: 130 mm from the middle of a 148 mm record.
  await page.waitForFunction(() => {
    const box = one => document.querySelector(one).getBoundingClientRect(), middle = one => [box(one).x + box(one).width / 2, box(one).y + box(one).height / 2];
    const [x, y] = middle('.needle'), [hubX, hubY] = middle('.record');
    return Math.abs(Math.hypot(x - hubX, y - hubY) / (box('.record').width / 2) - 129 / 148) < .01;
  });
  assert.equal((await motion(page)).spin, 'running');
  assert.equal(await page.getByRole('button', { name: /^Stop/ }).count(), 1);
  assert.ok(await page.evaluate(() => window.deck === document.querySelector('.label')), 'the record was not redrawn');
  await page.getByRole('button', { name: 'Stop Bravo' }).click();
  assert.equal((await motion(page)).spin, 'paused');
  await page.waitForTimeout(100);
  assert.deepEqual(w.spotify.told.slice(-2), ['spotify:track:Bravo', 'pause']);
});
check('with reduced motion nothing moves', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
  const before = await motion(page);
  await page.getByRole('button', { name: 'Play Alpha' }).click();
  await page.getByText('Playing Alpha').waitFor();
  const after = await motion(page);
  assert.deepEqual([after.name, after.arm], ['none', before.arm]);
}, { context: { reducedMotion: 'reduce' } });
check('a song Spotify doesn’t have can’t be pressed', small(), async page => {
  await pick(page, 'First Album');
  assert.equal(await page.getByRole('button', { name: 'Charlie isn’t on Spotify' }).isDisabled(), true);
  await page.getByText(/gray button aren’t on Spotify/).waitFor();
});
check('an album Apple does not have keeps its links', small({ songs: { 11: () => answer({ results: [] }) } }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/doesn’t have the songs/).waitFor();
  await page.getByRole('link', { name: 'AOTY ratings' }).waitFor();
  await page.getByRole('link', { name: 'Spotify' }).waitFor();
  await page.getByRole('link', { name: 'Apple Music' }).waitFor();
});
check('an out-of-date Apple id falls back to a search', small({ songs: { 11: () => answer({ results: [] }), 77: [song(9, 'Found It', 1)] }, search: [album(77, 'First Album')] }), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Play Found It' }).waitFor();
});
{
  let release;
  const gate = new Promise(done => { release = done; });
  const w = small({ songs: { 11: async () => { await gate; return answer({ results: [album(11, 'First Album'), ...songs] }); }, 12: [song(20, 'From B', 1)] } });
  w.artists[0].albums = [album(11, 'First Album'), album(12, 'Second Album')];
  check('a late answer for album A never shows under album B', w, async page => {
    await pick(page, 'First Album');
    await page.getByText('Finding the songs').waitFor();
    assert.equal(await page.locator('.dots i').first().evaluate(one => getComputedStyle(one).animationName), 'dot');
    await pick(page, 'Second Album');
    await page.getByRole('button', { name: 'From B can’t play yet' }).waitFor();
    release();
    await page.waitForTimeout(300);
    assert.deepEqual(await names(page), ['From B']);
  });
}
{
  const w = small({ artists: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `N${i + 1}`, plays: 100 - i, albums: [album(i + 1, `Title ${i + 1}`)] })), songs: {} });
  check('going back stops the song and finds your place, by button or browser', w, async (page, _, app) => {
    w.songs[18] = [song(1, 'Alpha', 1)];
    w.spotify = onSpotify('Title 18', ['Alpha']);
    await app.done();
    await page.getByRole('button', { name: 'Show more' }).click();
    for (const back of [() => page.getByRole('button', { name: 'Back to the wall' }).click(), () => page.goBack()]) {
      await page.getByRole('button', { name: 'Artist 1, Title 18', exact: true }).scrollIntoViewIfNeeded();
      const before = await page.evaluate(() => scrollY);
      assert.ok(before > 0);
      await pick(page, 'Title 18');
      await page.getByRole('button', { name: 'Play Alpha' }).click();
      await page.getByText('Playing Alpha').waitFor();
      await back();
      await page.getByRole('heading', { name: 'December 2026' }).waitFor();
      assert.equal(await page.evaluate(() => scrollY), before);
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Artist 1, Title 18');
      assert.equal(await page.evaluate(() => document.querySelector('.playing')), null);
      await page.waitForTimeout(100);
      assert.equal(w.spotify.on, null);
    }
  });
}
check('a double click on Back stays in the app', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Back to the wall' }).dblclick();
  await page.getByRole('heading', { name: 'December 2026' }).waitFor();
});
check('“Not my artist” hides them until shown again', small(), async (page, w, app) => {
  await app.done();
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Not my artist' }).click();
  await page.getByText('Artist 1 is hidden.').waitFor();
  await page.getByRole('button', { name: 'Undo' }).click();
  await page.getByText('First Album').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Undo' }).count(), 0);
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Not my artist' }).press('Enter');
  await page.getByText('Hidden artists').waitFor();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Undo');
  await page.clock.runFor(16000);
  assert.equal(await page.getByRole('button', { name: 'Undo' }).count(), 0);
  assert.equal(await page.getByText('First Album').count(), 0);
  await page.reload(); await app.done();
  assert.equal(await page.getByText('First Album').count(), 0);
  await page.getByRole('button', { name: 'Show Artist 1 again' }).click();
  await page.getByText('First Album').waitFor();
});
{
  const w = small({ songs: { 11: () => failure } });
  check('if Apple does not answer, you can try again', w, async page => {
    await pick(page, 'First Album');
    await page.waitForTimeout(300); await page.clock.runFor(6000); await page.waitForTimeout(200); await page.clock.runFor(16000);
    await page.getByText(/Apple’s catalog isn’t answering/).waitFor();
    w.songs[11] = songs;
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
  });
}
{
  const w = small();
  w.artists[0].albums = [album(11, 'First Album', '2026-12-20'), ...Array.from({ length: 30 }, (_, i) => album(100 + i, `Next ${i}`, '2026-12-01'))];
  check('the mouse wheel rolls the bottom row, then the page', w, async (page, _, app) => {
    await app.done();
    await pick(page, 'First Album');
    await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
    const strip = page.locator('.strip');
    await strip.scrollIntoViewIfNeeded();
    const at = () => page.evaluate(() => ({ left: document.querySelector('.strip').scrollLeft, top: scrollY }));
    await strip.hover();
    const start = await at();
    await page.mouse.wheel(0, 300);
    await page.waitForFunction(left => document.querySelector('.strip').scrollLeft > left, start.left);
    assert.equal((await at()).top, start.top);
    await page.evaluate(() => { document.querySelector('.strip').scrollLeft = 0; });
    await page.mouse.wheel(0, -300);
    await page.waitForFunction(top => scrollY < top, start.top);
    assert.equal((await at()).left, 0);
  }, { context: { viewport: { width: 1280, height: 600 } } });
}
{
  let release;
  const gate = new Promise(done => { release = done; });
  const w = small({ songs: { 11: async () => { await gate; return answer({ results: [album(11, 'First Album'), ...songs] }); } },
    deezer: { search: [{ id: 5, title: 'First Album', artist: { name: 'Artist 1' } }], tracks: { 5: [{ title: 'Alpha', rank: 700000, duration: 185 }, { title: 'Bravo', rank: 300000, duration: 185 }] } } });
  check('when Apple is slow, Deezer’s songs show first, and the rest follows', w, async (page, _, app) => {
    await app.done();
    await pick(page, 'First Album');
    await page.waitForTimeout(200);
    await page.clock.runFor(3100);
    await page.getByText(/songs and bars are from Deezer for now\. Apple is slow/).waitFor();
    assert.deepEqual(await names(page), ['Alpha★', 'Bravo']);
    assert.equal(await page.locator('.bar').count(), 2);
    release();
    await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
    assert.equal(await page.getByText(/for now/).count(), 0);
  });
}
{
  const w = small();
  check('an album opened again is there at once, without asking Apple', w, async page => {
    for (let i = 0; i < 2; i++) {
      await pick(page, 'First Album');
      await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
      await page.getByRole('button', { name: 'Back to the wall' }).click();
    }
    assert.equal(w.asked.filter(url => url.includes('id=11&entity=song')).length, 1);
  });
}
const alpha = page => page.getByRole('button', { name: 'Play Alpha' });
check('connecting Spotify comes back with a clean address, and songs play', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Connect Spotify' }).click();
  await page.waitForURL(/127\.0\.0\.1:\d+\/$/);
  await pick(page, 'First Album');
  await alpha(page).click();
  await page.getByText('Playing Alpha in Spotify on My PC').waitFor();
}, { connected: false });
{
  const w = small();
  w.spotify.saysNo = true;
  check('saying no to Spotify offers another try', w, async page => {
    await pick(page, 'First Album');
    await page.getByRole('button', { name: 'Connect Spotify' }).click();
    await page.waitForURL(/127\.0\.0\.1:\d+\/$/);
    await pick(page, 'First Album');
    await page.getByText(/Spotify didn’t connect/).waitFor();
    await page.getByRole('button', { name: 'Try again' }).waitFor();
  }, { connected: false });
}
check('with Spotify closed, it says to open it, and a second press works', small(), async (page, w) => {
  const { devices } = w.spotify;
  w.spotify.devices = [{ id: 'tv', name: 'Living Room', type: 'TV', is_active: false }];
  await pick(page, 'First Album');
  await alpha(page).click();
  await page.getByText(/Open Spotify on this device/).waitFor();
  assert.equal(await page.getByRole('link', { name: 'Open Spotify' }).getAttribute('href'), 'spotify:album:al1');
  assert.deepEqual(w.spotify.told, []);
  w.spotify.devices = devices;
  await alpha(page).click();
  await page.getByText('Playing Alpha in Spotify').waitFor();
});
check('when Spotify moves to the next song, so does the record', small(), async (page, w) => {
  await pick(page, 'First Album');
  await alpha(page).click();
  await page.getByText('Playing Alpha in Spotify').waitFor();
  w.spotify.on = 'spotify:track:Bravo';
  await page.clock.runFor(10500);
  await page.getByText('Playing Bravo in Spotify').waitFor();
});
{
  const w = small();
  w.spotify.refuses = true;
  check('without Premium it says why nothing plays', w, async page => {
    await pick(page, 'First Album');
    await alpha(page).click();
    await page.getByText(/needs Spotify Premium/).waitFor();
  });
}
check('an album Spotify does not have says so', small({ spotify: onSpotify('Something Else', ['Alpha']) }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/Spotify doesn’t seem to have this one/).waitFor();
});
