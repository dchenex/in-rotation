// Clicks through the setup screen and the My artists wall.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openPage, world, album, answer, HOUR } from './helpers.js';

const check = (name, w, run, options) => test(name, async () => {
  const app = await openPage(w, options);
  try { await run(app.page, w, app); } catch (error) { app.problems.length = 0; await app.close(); throw error; }
  await app.close();
});
const heading = (page, name) => page.getByRole('heading', { name, exact: true });

check('asks for a username once, then remembers it', world(), async (page, w, app) => {
  await app.done();
  await heading(page, 'December 2026').waitFor();
  await page.getByRole('button', { name: 'Artist 1, First Album' }).waitFor();
  await page.reload();
  await page.getByRole('button', { name: 'Artist 1, First Album' }).waitFor();
  assert.equal(await page.getByLabel('stats.fm username').count(), 0);
});
check('says when a name is unknown, private, or stats.fm is down', world({ user: 'missing' }), async (page, w) => {
  await page.getByText('stats.fm has no one called “dan”').waitFor();
  const again = page.getByRole('button', { name: 'Find new releases' });
  w.user = 'private'; await again.click();
  await page.getByText(/Settings, then Privacy, and turn on Profile and Top artists/).waitFor();
  w.user = 'down'; await again.click();
  await page.getByText(/stats\.fm isn’t answering/).waitFor();
  w.user = 'public'; await again.click();
  await heading(page, 'December 2026').waitFor();
});
check('the next visit has new arrivals, and earlier ones below', world(), async (page, w, app) => {
  await app.done();
  w.artists[0].albums.push(album(12, 'Second Album', '2026-12-26'), album(13, 'Coming Album', '2027-01-15'));
  await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T20:00:00Z') + 7 * HOUR));
  await page.reload();
  await app.done();
  const shelf = name => page.locator('section', { has: heading(page, name) });
  await shelf('New arrivals').getByText('Second Album').waitFor();
  assert.equal(await shelf('New arrivals').getByText('First Album').count(), 0);
  await shelf('December 2026').getByText('First Album').waitFor();
  assert.equal(await page.getByText('Coming Album').count(), 0);
});
check('titles with HTML characters show exactly as written', world({ artists: [{ id: 1, name: 'A', plays: 5, albums: [album(1, '<THIS IS FOR> WORLD TOUR FINALE'), album(2, '<img src=x onerror=alert(1)>')] }] }), async (page, w, app) => {
  await app.done();
  await page.getByText('<THIS IS FOR> WORLD TOUR FINALE', { exact: true }).waitFor();
  await page.getByText('<img src=x onerror=alert(1)>', { exact: true }).waitFor();
});
check('the type picker shows one type at a time, with counts, and starts on All', world({ artists: [{ id: 1, name: 'A', plays: 5, albums: [album(1, 'One - Single'), album(2, 'Two - Single'), album(3, 'Three - EP'), album(4, 'Four')] }] }), async (page, w, app) => {
  await app.done();
  const picker = page.getByRole('group', { name: 'Show' });
  const record = name => page.getByRole('button', { name: `Artist 1, ${name}`, exact: true });
  const on = () => picker.locator('[aria-pressed=true]').textContent();
  assert.deepEqual(await picker.getByRole('button').allTextContents(), ['All 4', 'Albums 1', 'EPs 1', 'Singles 2']);
  assert.equal(await on(), 'All 4');
  await picker.getByRole('button', { name: 'Singles' }).press('Enter');
  assert.equal(await on(), 'Singles 2');
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Singles 2');
  assert.deepEqual([await record('One').count(), await record('Three').count(), await record('Four').count()], [1, 0, 0]);
  await picker.getByRole('button', { name: 'All' }).click();
  await record('Four').waitFor();
});
check('says when a type has nothing', world(), async (page, w, app) => {
  await app.done();
  await page.getByRole('button', { name: /^EPs/ }).click();
  await page.getByText('No EPs from the last three months').waitFor();
});
check('each date is on a label centered on the shelf, off the cover', world(), async (page, w, app) => {
  await app.done();
  // Measured in one go, because the wall is redrawn when the charts arrive.
  const [cover, label, ledge] = await page.evaluate(() => ['.place .sleeve', '.place .holder', '.place .ledge'].map(one => document.querySelector(one).getBoundingClientRect().toJSON()));
  const middle = box => box.x + box.width / 2;
  assert.ok(Math.abs(middle(cover) - middle(label)) < 3, `${middle(cover)} and ${middle(label)}`);
  assert.ok(label.y >= ledge.y && label.y + label.height <= ledge.y + ledge.height);
  assert.ok(label.y >= cover.y + cover.height - 8);
});
check('reissues wait behind a closed button with counts', world({ artists: [{ id: 1, name: 'A', plays: 5, albums: [album(1, 'Old (Deluxe)')] }] }), async (page, w, app) => {
  await app.done();
  const button = page.getByRole('button', { name: /^Reissues, live and remixes/ });
  assert.equal(await button.textContent(), 'Reissues, live and remixes (1)');
  assert.equal(await page.getByText('Old (Deluxe)').count(), 0);
  await button.click();
  await page.getByText('Old (Deluxe)').waitFor();
  w.artists[0].albums.push(album(2, 'Older (Remastered)'));
  await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T20:00:00Z') + 7 * HOUR));
  await page.reload(); await app.done();
  assert.equal(await button.textContent(), 'Reissues, live and remixes (2, 1 new)');
});
check('Show more adds ten and keeps your place', world({ artists: Array.from({ length: 35 }, (_, i) => ({ id: i + 1, name: `N${i}`, plays: 100 - i, albums: [album(i + 1, `Title ${i + 1}`)] })) }), async (page, w, app) => {
  await app.done();
  const covers = page.getByRole('button', { name: /^Artist 1, Title/ });
  assert.equal(await covers.count(), 10);
  assert.equal(await covers.first().getAttribute('aria-label'), 'Artist 1, Title 1');
  const more = page.getByRole('button', { name: 'Show more' });
  await more.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  await more.press('Enter');
  assert.equal(await covers.count(), 20);
  assert.equal(await page.evaluate(() => scrollY), before);
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Show more');
  await more.press('Enter'); await more.press('Enter');
  assert.equal(await covers.count(), 35);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), 'Artist 1, Title 31');
});
check('a failed batch can be tried again', world({ lookupFails: ids => ids.includes('1'), artists: Array.from({ length: 101 }, (_, i) => ({ id: i + 1, name: `N${i}`, plays: 200 - i, albums: [album(i + 1, `Title ${i + 1}`)] })) }), async (page, w, app) => {
  await page.getByText('Title 101').waitFor();
  await page.clock.runFor(6000); await page.waitForTimeout(200); await page.clock.runFor(16000);
  await page.getByText('100 artists weren’t checked').waitFor();
  w.lookupFails = false;
  await page.getByRole('button', { name: 'Try again' }).click();
  await page.getByText('Title 1', { exact: true }).waitFor();
  assert.equal(await page.getByText(/weren’t checked/).count(), 0);
});
check('a saved wall stays up when stats.fm refuses', world(), async (page, w, app) => {
  await app.done();
  w.user = 'private';
  await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T20:00:00Z') + 2 * HOUR));
  await page.reload();
  await page.getByText(/“dan” is private/).waitFor();
  await page.getByText('First Album').waitFor();
  w.user = 'public';
  await page.getByRole('button', { name: 'Try again' }).click();
  await app.done();
  assert.equal(await page.getByText(/is private/).count(), 0);
});
check('Check again keeps the focus', world(), async (page, w, app) => {
  await app.done();
  await page.getByRole('button', { name: 'Check again' }).press('Enter');
  await app.done();
  assert.equal(await page.evaluate(() => document.activeElement.textContent), 'Check again');
});
check('a new upcoming album is not “nothing new”', world(), async (page, w, app) => {
  await app.done();
  w.artists[0].albums.push(album(13, 'Coming Album', '2027-01-15'));
  await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T20:00:00Z') + 7 * HOUR));
  await page.reload(); await app.done();
  assert.equal(await page.getByText('Nothing new since your last visit').count(), 0);
  await page.getByRole('button', { name: '1 new upcoming release' }).click();
  await page.getByText('Coming Album').waitFor();
});
check('says when nothing is new', world(), async (page, w, app) => {
  await app.done();
  await page.clock.setSystemTime(new Date(Date.parse('2026-12-26T20:00:00Z') + 7 * HOUR));
  await page.reload(); await app.done();
  await page.getByText('Nothing new since your last visit').waitFor();
  await page.getByText('First Album').waitFor();
});
check('says when the browser will not save', world(), async (page, w, app) => {
  await app.done();
  await page.getByText(/can’t remember this visit/).waitFor();
  await page.getByText('First Album').waitFor();
}, { init: () => { Object.defineProperty(window, 'localStorage', { get() { throw new Error('blocked'); } }); } });
check('changing the username keeps the two apart', world(), async (page, w, app) => {
  await app.done();
  await page.getByRole('button', { name: 'Change username' }).click();
  w.artists = [{ id: 2, name: 'Eve’s', plays: 5, albums: [album(22, 'Eve Album')] }];
  await page.getByLabel('stats.fm username').fill('eve');
  await page.getByRole('button', { name: 'Find new releases' }).click();
  await page.getByText('Eve Album').waitFor();
  assert.equal(await page.getByText('First Album').count(), 0);
});
check('lists artists Apple does not have', world({ artists: [{ id: 1, name: 'Artist 1', plays: 5, albums: [album(1, 'X')] }, { id: 2, name: 'Miss Buttons', plays: 1, noApple: true }] }), async (page, w, app) => {
  await app.done();
  await page.getByText('Miss Buttons').waitFor();
});
check('long titles stop at two lines, with the whole title on hover', world({ artists: [{ id: 1, name: 'A', plays: 5, albums: [album(1, 'A Very Long Title '.repeat(12).trim())] }] }), async (page, w, app) => {
  await app.done();
  const title = page.locator('.caption strong');
  // Measured in one step, because the page redraws when the charts land.
  const tall = await page.evaluate(() => document.querySelector('.caption strong').getBoundingClientRect().height);
  assert.ok(tall > 0 && tall < 42);
  assert.match(await title.getAttribute('title'), /^A Very Long Title.*Title$/);
});
check('starts with charting albums and the best known artists, can go newest first, and remembers the pick', world({ artists: [
  { id: 1, name: 'Small', plays: 99, popularity: 20, albums: [album(1, 'New Small', '2026-12-20')] },
  { id: 2, name: 'Big', plays: 5, popularity: 90, albums: [album(2, 'Old Big', '2026-11-01'), album(3, 'Mid Big', '2026-12-10')] },
  { id: 3, name: 'Charting', plays: 1, popularity: 1, albums: [album(4, 'On The Chart', '2026-10-20'), album(5, 'Low Oct', '2026-10-25'), album(6, 'Too Old', '2026-09-30')] }], charts: { 14: answer({ feed: { entry: [{ 'im:name': { label: 'On The Chart' }, 'im:artist': { label: 'Artist 1' }, id: { label: 'https://music.apple.com/us/album/4', attributes: { 'im:id': '4' } }, 'im:releaseDate': { label: '2026-10-20T00:00:00-07:00' } }] } }) } }), async (page, w, app) => {
  await app.done();
  const titles = () => page.locator('.caption strong').allTextContents();
  await page.locator('section', { has: heading(page, 'October 2026') }).locator('.place').first().getByText('On The Chart').waitFor(); // the charts can land after the check
  assert.deepEqual(await titles(), ['Mid Big', 'New Small', 'Old Big', 'On The Chart', 'Low Oct']);
  await page.getByRole('button', { name: 'Newest' }).click();
  assert.deepEqual(await titles(), ['New Small', 'Mid Big', 'Old Big', 'Low Oct', 'On The Chart']);
  await page.reload();
  await app.done();
  assert.deepEqual(await titles(), ['New Small', 'Mid Big', 'Old Big', 'Low Oct', 'On The Chart']);
});
check('albums stand on the shelf, and singles and EPs are 45s, under each month', world({ artists: [{ id: 1, name: 'A', plays: 5, albums: [album(1, 'Long One'), album(2, 'Short - Single', '2026-12-05'), album(3, 'Middling - EP', '2026-12-04'), album(4, 'Autumn', '2026-11-03')] }] }), async (page, w, app) => {
  await app.done();
  assert.deepEqual(await page.locator('.hanging .sign').allTextContents(), ['December 2026', 'November 2026']);
  const december = page.locator('section', { has: heading(page, 'December 2026') });
  assert.deepEqual(await december.locator('.caption strong').allTextContents(), ['Long One']);
  assert.deepEqual(await december.locator('.forty-five small').allTextContents(), ['Dec 5', 'EP, Dec 4']);
  await december.getByRole('button', { name: 'Artist 1, Short' }).click();
  await page.getByRole('heading', { name: 'Short' }).waitFor();
});
