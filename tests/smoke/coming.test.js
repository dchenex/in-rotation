// Opens the Coming up tab, with releases that aren't out yet.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, world, album } from './helpers.js';

const check = (name, w, run) => test(name, async () => {
  const app = await openPage(w);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const coming = () => world({ artists: [{ id: 1, name: 'Artist 1', plays: 1470, albums: [album(1, 'Out Now'), album(2, 'Later', '2027-02-05'), album(3, 'Sooner - Single', '2027-01-08'), album(4, 'Middle', '2027-01-15')] }] });
const open = page => page.getByRole('button', { name: 'Coming up', exact: true }).click();
const titles = page => page.locator('.caption strong, .title-card strong').allTextContents();

check('holds everything not out yet, soonest first, with its own counts', coming(), async (page, w, app) => {
  await app.done();
  assert.deepEqual(await titles(page), ['Out Now']);
  await open(page);
  assert.deepEqual(await titles(page), ['Middle', 'Sooner', 'Later']);
  const picker = page.getByRole('group', { name: 'Show' });
  assert.deepEqual(await picker.getByRole('button').allTextContents(), ['All 3', 'Albums 2', 'EPs 0', 'Singles 1']);
  await picker.getByRole('button', { name: 'Albums' }).click();
  assert.deepEqual(await titles(page), ['Middle', 'Later']);
  await picker.getByRole('button', { name: 'EPs' }).click();
  await page.getByText('No EPs coming up').waitFor();
  await page.getByRole('button', { name: 'My artists' }).click();
  assert.deepEqual(await titles(page), ['Out Now'], 'each tab keeps its own pick');
});
check('an album opens, and Back returns to Coming up', coming(), async (page, w, app) => {
  await app.done(); await open(page);
  await page.getByRole('button', { name: 'Artist 1, Middle' }).click();
  await page.getByRole('button', { name: 'Not my artist' }).waitFor();
  assert.equal(await page.locator('.strip .cover').count(), 3);
  await page.goBack();
  assert.deepEqual(await titles(page), ['Middle', 'Sooner', 'Later']);
});
check('says when nothing is coming up', world(), async (page, w, app) => {
  await app.done(); await open(page);
  await page.getByText('Nothing coming up right now').waitFor();
});
