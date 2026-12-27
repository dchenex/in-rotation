// Opens the Best by year tab, with a pretend listening history.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { openPage, world, album, song } from './helpers.js';

const critics = JSON.parse(readFileSync(new URL('../../data/critics.json', import.meta.url)));
const top2024 = critics.years['2024'].albums;
const check = (name, w, run) => test(name, async () => {
  const app = await openPage(w);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const item = (id, name, artist, year, streams) => ({ streams, album: { id, name, image: 'https://i.scdn.co/none', totalTracks: 9, releaseDate: Date.UTC(year, 5, 1), artists: [{ id: 1, name: artist }], externalIds: { appleMusic: [String(id)] } } });
const listening = () => world({
  playedAlbums: [item(501, 'Loved', 'Artist 1', 2026, 90), item(502, 'Liked', 'Artist 1', 2026, 40), item(503, 'BRAT', 'Charli xcx', 2024, 123)].map(i => ({ ...i, album: { ...i.album, image: 'https://is1-ssl.mzstatic.com/z/768x768bb.jpg' } })),
  albums: top2024.filter(a => a.appleId).map(a => album(Number(a.appleId), a.title, '2024-06-07', { artistName: a.artist })),
});
const open = async (page, app) => { await app.done(); await page.getByRole('button', { name: 'Best by year' }).click(); };

check('opens on this year’s critics’ ranking, with your own a click away', listening(), async (page, w, app) => {
  await app.done();
  assert.equal(w.asked.filter(u => u.includes('/top/albums')).length, 0);
  await page.getByRole('button', { name: 'Best by year' }).click();
  await page.getByRole('heading', { name: 'Critics’ best albums of 2026' }).waitFor();
  await page.getByText(/average score in critics’ reviews\. Scores as of Dec 21, 2026/).waitFor();
  await page.getByRole('button', { name: 'My ranking' }).click();
  await page.getByRole('heading', { name: 'Your most played albums from 2026' }).waitFor();
  await page.getByText(/came out in 2026 so far/).waitFor();
  assert.ok((await page.getByRole('button', { name: 'Artist 1, Loved' }).boundingBox()).width > 300);
  await page.locator('.ranked').getByText('Liked').waitFor();
  await page.getByText('40 plays').waitFor();
});
check('2024 has both rankings, with credit and an AOTY link', listening(), async (page, w, app) => {
  await open(page, app);
  await page.getByRole('button', { name: '2024', exact: true }).click();
  await page.getByRole('heading', { name: 'Critics’ best albums of 2024' }).waitFor();
  assert.equal(await page.locator('.ranked > *').count(), 9);
  await page.getByText('You’ve played it 123 times.').waitFor();
  assert.equal(await page.getByRole('link', { name: /Uproxx Music Critics Poll/ }).getAttribute('href'), critics.years['2024'].source);
  assert.match(await page.getByRole('link', { name: 'AOTY’s 2024 list' }).getAttribute('href'), /2024/);
  await page.getByRole('button', { name: '2023', exact: true }).click();
  assert.equal(w.asked.filter(u => u.includes('/lookup?id=') && !u.includes('entity=')).length, 1, 'one request covers every year');
  await page.getByRole('button', { name: '2024', exact: true }).click();
  await page.getByRole('button', { name: 'My ranking' }).click();
  await page.getByRole('heading', { name: 'Your most played albums from 2024' }).waitFor();
  await page.getByRole('button', { name: 'Charli xcx, BRAT' }).waitFor();
});
check('a pick goes on the turntable with its place and that year’s ten', listening(), async (page, w, app) => {
  const third = top2024[2];
  w.songs[third.appleId] = [song(1, 'Alpha', 1)];
  await open(page, app);
  await page.getByRole('button', { name: '2024', exact: true }).click();
  await page.getByRole('button', { name: `${third.artist}, ${third.title}` }).click();
  await page.getByText('No. 3 in the critics’ 2024 ranking.').waitFor();
  await page.getByRole('button', { name: 'Alpha isn’t on Spotify' }).waitFor();
  assert.equal(await page.locator('.strip button').count(), 10);
  await page.getByRole('button', { name: 'Charli xcx, BRAT' }).click();
  await page.getByText('No. 1 in the critics’ 2024 ranking. You’ve played it 123 times.').waitFor();
  await page.goBack();
  await page.getByRole('heading', { name: 'Critics’ best albums of 2024' }).waitFor();
});
check('Diamond Jubilee has a plain cover and no songs', listening(), async (page, w, app) => {
  await open(page, app);
  await page.getByRole('button', { name: '2024', exact: true }).click();
  const pick = page.getByRole('button', { name: 'Cindy Lee, Diamond Jubilee' });
  assert.equal(await pick.locator('img').count(), 0);
  await pick.click();
  await page.getByText(/doesn’t have the songs/).waitFor();
  await page.getByRole('link', { name: 'AOTY ratings' }).waitFor();
});
{
  const w = listening();
  check('critics’ lists work when stats.fm is down', w, async (page, _, app) => {
    await app.done();
    w.user = 'down';
    await page.getByRole('button', { name: 'Best by year' }).click();
    await page.getByText(/stats\.fm isn’t answering/).waitFor();
    await page.getByRole('button', { name: '2024', exact: true }).click();
    await page.getByRole('button', { name: 'Charli xcx, BRAT' }).waitFor();
  });
}
