// Picks albums and checks the turntable: songs, clips, popularity, links and going back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, world, album, song, answer, failure } from './helpers.js';

const check = (name, w, run, options) => test(name, async () => {
  const app = await openPage(w, options);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const songs = [song(1, 'Alpha', 1), song(2, 'Bravo', 2), song(3, 'Charlie', 3, { previewUrl: undefined }), song(4, 'Delta', 4), song(5, 'Echo', 5), song(6, 'Foxtrot (feat. B)', 6)];
const small = (over = {}) => world({ songs: { 11: songs }, listeners: { Alpha: 100, Bravo: 1000, Foxtrot: 500 }, ...over });
const pick = (page, title) => page.getByRole('button', { name: `Artist 1, ${title}`, exact: true }).click();
const names = page => page.locator('.song .name').allTextContents();
const addKey = async (page, key) => { await page.getByLabel('Last.fm key').fill(key); await page.getByRole('button', { name: 'Save key' }).click(); };

check('shows the album, its details and its links', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('heading', { name: 'First Album' }).waitFor();
  await page.getByText('Dec 1, 2026, 3 songs, Pop').waitFor();
  await page.getByText('You’ve played Artist 1 1,470 times. Your #1.').waitFor();
  await page.getByText('℗ 2026 Some Label').waitFor();
  assert.match(await page.locator('.record img').getAttribute('src'), /mzstatic\.com\/11\//);
  assert.equal(await page.getByRole('link', { name: 'Spotify' }).getAttribute('href'), 'https://open.spotify.com/search/Artist%201%20First%20Album/albums');
  assert.equal(await page.getByRole('link', { name: 'Apple Music' }).getAttribute('href'), 'https://music.apple.com/us/album/11');
  assert.match(await page.getByRole('link', { name: 'AOTY ratings' }).getAttribute('href'), /albumoftheyear\.org\/search/);
  await page.getByText('provided courtesy of iTunes').waitFor();
  assert.equal(await page.getByRole('link', { name: /iTunes/ }).getAttribute('href'), 'https://music.apple.com/us/album/11');
});
check('songs start in album order, then go by popularity while a clip plays on', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Play Echo' }).click();
  assert.deepEqual(await names(page), ['Alpha', 'Bravo', 'Charlie', 'Delta', 'Echo']);
  assert.equal(await page.getByRole('link', { name: /free key/ }).getAttribute('href'), 'https://www.last.fm/api/account/create');
  await addKey(page, 'good');
  await page.getByText('Most popular first').waitFor();
  assert.deepEqual((await names(page)).slice(0, 3), ['Bravo', 'Foxtrot (feat. B)', 'Alpha']);
  await page.getByRole('button', { name: 'Stop Echo' }).waitFor();
  assert.equal(await page.locator('.bar i').first().evaluate(e => e.style.width), '100%');
  await page.getByRole('button', { name: 'Show all 6 songs' }).click();
  assert.equal((await names(page)).length, 6);
  await page.reload();
  await pick(page, 'First Album');
  await page.getByText('Most popular first').waitFor();
});
check('a wrong key says so and clips still work', small(), async page => {
  await pick(page, 'First Album');
  await addKey(page, 'wrong');
  await page.getByText(/Last\.fm didn’t accept that key/).waitFor();
  await page.getByRole('button', { name: 'Play Alpha' }).click();
  await page.getByRole('button', { name: 'Stop Alpha' }).waitFor();
  await addKey(page, 'good');
  await page.getByText('Most popular first').waitFor();
});
check('says when an album is too new to rank', small({ listeners: { Bravo: 99 } }), async page => {
  await pick(page, 'First Album');
  await addKey(page, 'good');
  await page.getByText(/too new to rank/i).waitFor();
  assert.equal((await names(page))[0], 'Alpha');
});
const motion = page => page.evaluate(() => ({ spin: getComputedStyle(document.querySelector('.grooves')).animationPlayState, name: getComputedStyle(document.querySelector('.grooves')).animationName, arm: getComputedStyle(document.querySelector('.arm')).transform }));
check('playing spins the record and moves the arm, one clip at a time', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Play Alpha' }).waitFor();
  const still = await motion(page);
  assert.equal(still.spin, 'paused');
  await page.evaluate(() => { window.deck = document.querySelector('.grooves'); });
  await page.getByRole('button', { name: 'Play Alpha' }).click();
  await page.getByRole('button', { name: 'Play Bravo' }).click();
  await page.getByText('Playing Bravo').waitFor();
  await page.waitForFunction(() => getComputedStyle(document.querySelector('.arm')).transform !== 'none');
  assert.equal((await motion(page)).spin, 'running');
  assert.equal(await page.getByRole('button', { name: /^Stop/ }).count(), 1);
  assert.ok(await page.evaluate(() => window.deck === document.querySelector('.grooves')), 'the record was not redrawn');
  await page.getByRole('button', { name: 'Stop Bravo' }).click();
  assert.equal((await motion(page)).spin, 'paused');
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
check('a song with no clip can’t be pressed', small(), async page => {
  await pick(page, 'First Album');
  assert.equal(await page.getByRole('button', { name: 'No clip for Charlie' }).isDisabled(), true);
});
check('an album Apple does not have keeps its links', small({ songs: { 11: () => answer({ results: [] }) } }), async page => {
  await pick(page, 'First Album');
  await page.getByText(/no clips/).waitFor();
  await page.getByRole('link', { name: 'AOTY ratings' }).waitFor();
  await page.getByRole('link', { name: 'Spotify' }).waitFor();
  assert.equal(await page.getByText('provided courtesy of iTunes').count(), 0);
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
    await pick(page, 'Second Album');
    await page.getByRole('button', { name: 'Play From B' }).waitFor();
    release();
    await page.waitForTimeout(300);
    assert.deepEqual(await names(page), ['From B']);
  });
}
{
  const w = small({ artists: Array.from({ length: 30 }, (_, i) => ({ id: i + 1, name: `N${i + 1}`, plays: 100 - i, albums: [album(i + 1, `Title ${i + 1}`)] })), songs: {} });
  check('going back stops the clip and finds your place, by button or browser', w, async (page, _, app) => {
    w.songs[18] = [song(1, 'Alpha', 1)];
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
      await page.getByRole('heading', { name: 'The last 90 days' }).waitFor();
      assert.equal(await page.evaluate(() => scrollY), before);
      assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Artist 1, Title 18');
      assert.equal(await page.evaluate(() => window.inRotationAudio.paused), true);
    }
  });
}
check('a double click on Back stays in the app', small(), async page => {
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Back to the wall' }).dblclick();
  await page.getByRole('heading', { name: 'The last 90 days' }).waitFor();
});
check('“Not my artist” hides them until shown again', small(), async (page, w, app) => {
  await app.done();
  await pick(page, 'First Album');
  await page.getByRole('button', { name: 'Not my artist' }).click();
  await page.getByText('Hidden artists').waitFor();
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
