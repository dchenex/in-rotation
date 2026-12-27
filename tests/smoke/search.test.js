// Types in the search box and checks what comes back, and the way back.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, world, album, song, answer, failure } from './helpers.js';

const check = (name, w, run) => test(name, async () => {
  const app = await openPage(w);
  try { await app.done(); await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const box = page => page.getByRole('searchbox', { name: 'Search any album' });
const type = async (page, text) => { await box(page).pressSequentially(text); await page.clock.runFor(500); };
const kidA = album(70, 'Kid A', '2000-10-02', { artistName: 'Radiohead' }), creep = album(71, 'Creep - Single', '1992-09-21', { artistName: 'Radiohead' });
const searches = w => w.asked.filter(url => url.includes('itunes.apple.com/search'));

check('finds any album, opens it, and comes back to the results', world({ search: [kidA, creep], songs: { 70: [song(1, 'Idioteque', 1)] } }), async (page, w) => {
  await type(page, 'radiohead');
  await page.getByRole('heading', { name: 'Search results' }).waitFor();
  await page.getByText('1 album, 1 single or EP').waitFor();
  assert.equal(await page.locator('.card').first().textContent(), '2000');
  assert.equal(searches(w).length, 1, 'asked once, after the typing stopped');
  assert.ok(await box(page).evaluate(one => one === document.activeElement), 'still in the box');
  await page.getByRole('button', { name: 'Radiohead, Kid A' }).click();
  await page.getByRole('button', { name: 'Idioteque isn’t on Spotify' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not my artist' }).count(), 0);
  await page.getByRole('button', { name: 'Back to the wall' }).click();
  await page.getByRole('heading', { name: 'Search results' }).waitFor();
  assert.equal(await box(page).inputValue(), 'radiohead');
});
check('clearing the box goes back to the tab you were on', world({ search: [kidA] }), async page => {
  await page.getByRole('button', { name: 'Coming up' }).click();
  await type(page, 'kid a');
  await page.getByRole('heading', { name: 'Search results' }).waitFor();
  await box(page).fill('');
  assert.equal(await page.locator('.tab[aria-current]').textContent(), 'Coming up');
});
check('picking a tab empties the box', world({ search: [kidA] }), async page => {
  await type(page, 'kid a');
  await page.getByRole('heading', { name: 'Search results' }).waitFor();
  await page.getByRole('button', { name: 'My artists' }).click();
  await page.getByRole('heading', { name: 'December 2026' }).waitFor();
  assert.equal(await box(page).inputValue(), '');
});
check('typing in the middle keeps the cursor there', world({ search: [kidA] }), async page => {
  await type(page, 'kd a');
  await page.getByText('Kid A').waitFor();
  await box(page).evaluate(one => one.setSelectionRange(1, 1));
  await page.keyboard.type('ii');
  assert.equal(await box(page).inputValue(), 'kiid a');
});
check('says so when nothing matches', world(), async page => {
  await type(page, 'zzzz');
  await page.getByText('No albums found for “zzzz”').waitFor();
});
{
  let release;
  const gate = new Promise(done => { release = done; });
  check('a slow answer to an older search never replaces a newer one', world({ search: async term => { if (term === 'old') { await gate; return answer({ results: [creep] }); } return answer({ results: [kidA] }); } }), async page => {
    await type(page, 'old');
    await box(page).fill('new');
    await page.clock.runFor(500);
    await page.getByText('Kid A').waitFor();
    release();
    await page.waitForTimeout(300);
    assert.equal(await page.getByText('Creep').count(), 0);
  });
}
{
  const w = world({ search: () => failure, deezer: { search: [{ id: 5, title: 'Kid A', nb_tracks: 10, record_type: 'album', artist: { name: 'Radiohead' }, cover_xl: 'https://is1-ssl.mzstatic.com/x.jpg' }], tracks: {}, upc: '123' }, songs: { 70: [song(1, 'Idioteque', 1)] }, albums: [kidA] });
  check('when Apple refuses, Deezer answers, and Apple’s copy still opens', w, async page => {
    await type(page, 'kid a');
    await page.getByText(/these come from Deezer/).waitFor();
    await page.getByRole('button', { name: 'Radiohead, Kid A' }).click();
    await page.getByRole('button', { name: 'Idioteque isn’t on Spotify' }).waitFor();
    assert.equal(searches(w).length, 1, 'found by its barcode, without another search');
  });
  check('when Apple misses a new album, Deezer’s copy shows', world({ search: [creep], deezer: { search: [{ id: 5, title: 'Kid A', record_type: 'album', artist: { name: 'Radiohead' } }], tracks: {} } }), async page => {
    await type(page, 'kid a');
    await page.getByRole('button', { name: 'Radiohead, Kid A' }).waitFor();
  });
  check('when neither answers, you can try again', world({ search: () => failure, deezer: 'down' }), async (page, w2) => {
    await type(page, 'kid a');
    await page.getByText(/search isn’t answering/).waitFor();
    w2.search = [kidA];
    await page.getByRole('button', { name: 'Try again' }).click();
    await page.getByText('Radiohead').waitFor();
  });
}
