// Opens the All new releases tab, with pretend charts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, world, answer, failure } from './helpers.js';

const check = (name, w, run) => test(name, async () => {
  const app = await openPage(w);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const entry = (id, name, date, artist = 'Someone') => ({ 'im:name': { label: name }, 'im:artist': { label: artist }, 'im:image': [{ label: 'https://is1-ssl.mzstatic.com/x/170x170bb.png' }], 'im:itemCount': { label: '9' },
  id: { label: `https://music.apple.com/us/album/${id}`, attributes: { 'im:id': String(id) } }, category: { attributes: { label: 'Jazz' } }, 'im:releaseDate': { label: `${date}T00:00:00-07:00` } });
const chart = (...list) => answer({ feed: { entry: list } });
const charts = () => ({ all: chart(entry(101, 'Big One', '2026-12-24'), entry(102, 'Autumn', '2026-11-01', 'Artist 1')), 11: chart(entry(103, 'Cool Jazz', '2026-12-02'), entry(102, 'Autumn', '2026-11-01', 'Artist 1')) });
const chartCalls = w => w.asked.filter(url => url.includes('/rss/')).length;
const open = page => page.getByRole('button', { name: 'All new releases' }).click();
const newest = page => page.getByRole('button', { name: 'Newest' }).click();

check('loads once a day', world({ charts: charts() }), async (page, w, app) => {
  await app.done();
  await open(page); await newest(page);
  const week = page.locator('section', { has: page.getByRole('heading', { name: 'December 2026' }) });
  await week.getByText('Big One').waitFor();
  await page.getByText('Popular new albums from Apple’s charts, not every release.').waitFor();
  // Albums show as soon as the first chart is in, so wait for all sixteen before counting.
  await page.getByText(/^Loading Apple’s charts/).waitFor({ state: 'detached' });
  assert.equal(chartCalls(w), 16);
  await page.getByRole('button', { name: 'My artists' }).click();
  await page.getByText('First Album').waitFor();
  await page.reload(); await app.done();
  await open(page);
  await page.getByText('Big One').waitFor();
  assert.equal(chartCalls(w), 16);
});
check('a genre shows only its own chart, in its order', world({ charts: charts() }), async (page, w, app) => {
  await app.done(); await open(page);
  await page.getByText('Big One').waitFor();
  await page.getByRole('button', { name: 'Jazz', exact: true }).click();
  assert.equal(await page.getByText('Big One').count(), 0);
  assert.deepEqual(await page.locator('.caption strong').allTextContents(), ['Cool Jazz', 'Autumn']);
});
check('albums open on the turntable, with plays for your own artists', world({ charts: charts(), songs: {} }), async (page, w, app) => {
  await app.done(); await open(page);
  await page.getByRole('button', { name: 'Artist 1, Autumn' }).click();
  await page.getByText('You’ve played Artist 1 1,470 times. Your #1.').waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not my artist' }).count(), 0);
  await page.goBack();
  await page.getByRole('heading', { name: 'December 2026' }).waitFor();
  await page.getByRole('button', { name: 'Someone, Big One' }).click();
  await page.getByRole('heading', { name: 'Big One' }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Not my artist' }).count(), 0);
});
check('a chart that fails is named, and only it is asked again', world({ charts: { ...charts(), 11: failure } }), async (page, w, app) => {
  await app.done(); await open(page);
  await page.waitForTimeout(500); await page.clock.runFor(6000); await page.waitForTimeout(300); await page.clock.runFor(16000);
  await page.getByText(/Jazz didn’t load/).waitFor();
  await page.getByText('Big One').waitFor();
  w.charts[11] = charts()[11]; w.asked.length = 0;
  await page.getByRole('button', { name: 'My artists' }).click();
  await open(page);
  await page.getByText('Cool Jazz').waitFor();
  assert.equal(chartCalls(w), 1);
});
check('starts in the charts’ own order, month by month', world({ charts: { all: chart(entry(102, 'Autumn', '2026-11-01'), entry(101, 'Big One', '2026-12-24')), 11: chart(entry(103, 'Cool Jazz', '2026-12-25')) } }), async (page, w, app) => {
  await app.done(); await open(page);
  await page.getByText(/^Loading Apple’s charts/).waitFor({ state: 'detached' });
  assert.deepEqual(await page.locator('.caption strong').allTextContents(), ['Big One', 'Cool Jazz', 'Autumn']);
  await newest(page);
  assert.deepEqual(await page.locator('.caption strong').allTextContents(), ['Cool Jazz', 'Big One', 'Autumn']);
});
